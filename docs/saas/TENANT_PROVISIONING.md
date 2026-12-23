# TENANT_PROVISIONING.md — Phase 5

## 1. Architecture
`POST /platform/tenants` (platform admin) → one platform transaction (tenant + job + history + audit) → BullMQ → worker → `ProvisioningRunner` → tenant database → activation.

- The **central database is the only source of truth**. Redis only dispatches: a queue job holds the job id and is removed when it ends.
- HTTP requests never create databases and never use `TENANT_DB_ADMIN_URL`.
- The worker runs inside the API process (`PROVISIONING_WORKER_ENABLED=false` to disable). It is started by `main.ts`, not by CLI tools.
- Code: `backend/src/provisioning/`, `backend/src/tenant-database/`, `backend/src/platform/tenants/`.

## 2. State machine (`tenant_provisioning_jobs`)

`pending → db_created → migrated → seeded → admin_created → activated`, or `failed`.

| Step (target state) | Work | Why repeating it is safe |
|---|---|---|
| `db_created` | generate names/passwords, **store them encrypted first**, then create roles, database, privileges | `ensure()` creates only what is missing, re-applies passwords and privileges, never drops, refuses a database owned by another role |
| `migrated` | `TenantMigrator`, then verify no pending migration and required tables, constraints, triggers, functions | checksummed, per-migration transaction |
| `seeded` | permission catalogue, system administrator role, first branch, organisation profile (app role, one transaction) | skip-if-present |
| `admin_created` | initial administrator: all branches, must change password (one transaction) | skip-if-username-exists |
| `activated` | verify the data, then **one platform transaction**: tenant `active`, job `activated`, password hash removed | atomic |

- `state` = last committed step (`completed_step`), except when `failed`; `failed_step` names the step that did not complete.
- The tenant stays `provisioning` until activation. A CHECK constraint (`NOT VALID`) also forbids `trial/active/grace` without `provisioned_at`.
- Exclusivity: PostgreSQL session advisory lock per job (freed automatically if the process dies) plus a `version` check on every write. **Needs a direct connection or session-mode pooling** to the platform database; transaction-mode PgBouncer breaks it.
- History: `tenant_provisioning_events`, append-only.

## 3. Background jobs
- Queue `tenant-provisioning`; BullMQ job id = database job id, so a waiting, delayed or active job is never duplicated.
- Automatic retry: exponential backoff, `PROVISIONING_MAX_ATTEMPTS`; attempts are counted in the database, so a crash loop also ends in `failed`.
- Reconciler (at start and every `PROVISIONING_RECONCILE_MS`): re-enqueues open jobs whose retry time has come. Covers Redis being down or flushed, and crashed workers.
- A job held by a killed worker is released by BullMQ after its lock expires (tens of seconds).
- Timeouts: every tenant/admin SQL statement is bounded by `PROVISIONING_STATEMENT_TIMEOUT_MS`; `PROVISIONING_JOB_TIMEOUT_MS` is checked **between** steps (a cooperative deadline, not a hard kill).
- Redis must use `maxmemory-policy noeviction`.

## 4. Credential encryption
- AES-256-GCM. Key: base64 of exactly 32 bytes (`openssl rand -base64 32`).
- Envelope `v1.<keyId>.<nonce>.<tag>.<ciphertext>`; random 96-bit nonce per encryption; tenant id and purpose (`owner`/`app`) are authenticated, so ciphertexts cannot be swapped between rows or columns.
- Columns: `db_user`/`password_enc` (app), `owner_user`/`owner_password_enc` (owner).
- Rotation: set the new key in `TENANT_DB_ENCRYPTION_KEY`, the old one in `TENANT_DB_ENCRYPTION_KEYS_PREVIOUS`. **Existing rows are not re-encrypted** (no command yet), so keep the old key configured.
- **Losing the key loses access to every tenant database credential.**
- PostgreSQL receives SCRAM-SHA-256 verifiers, never plaintext role passwords.

## 5. Failure, retry and recovery
| Situation | What to do |
|---|---|
| attempt failed, attempts left | nothing; retried automatically |
| `failed` | fix the cause, then `POST /platform/tenants/:id/provisioning/retry`; resumes after the last committed step |
| give up on a failed one and remove its database | `npm run provisioning:cleanup -- --tenant <slug> --confirm <slug>` |

Cleanup records the reset before dropping anything, so a crash or concurrent retry leaves a resumable job. A superuser `TENANT_DB_ADMIN_URL` is refused (`ADMIN_IS_SUPERUSER`). Database privileges of existing servers: `DATABASE_HARDENING.md`.

It needs a built backend (`npm run build`) and the same environment as the API. Back up the tenant database first if anything in it might matter.

Cleanup is destructive, CLI only, and refused unless the job is `failed`, the tenant was never activated, and the tenant database holds at most one user. Ordinary retries never drop anything. After cleanup the tenant record and history remain; a retry starts from `pending`.

`lastError` is `<step>: <CODE>` only (PostgreSQL SQLSTATE, Node errno, Prisma or application code). The server log has a secret-scrubbed message for the same attempt.

| Code | Meaning |
|---|---|
| `ECONNREFUSED`, `ENOTFOUND` | database server unreachable |
| `PG_42501` | provisioning role lacks a privilege |
| `KEY_INVALID`, `KEY_UNKNOWN`, `AUTH_FAILED` | encryption key missing, changed or ciphertext altered |
| `PG_57014`, `TIMEOUT` | statement or job timeout |
| `ATTEMPTS_EXHAUSTED` | earlier attempts died without recording a result |

## 6. API (platform session cookie)
| Method and path | Permission | Notes |
|---|---|---|
| `POST /platform/tenants` | `platform.tenants.write` | with `registration` → provisioned; without → record only (previous behaviour). 409 duplicate slug, 503 not configured |
| `POST /platform/tenants/:id/provisioning` | write | body = `registration`; for a record-only tenant. 202 |
| `GET /platform/tenants/:id/provisioning` | read | job and full history |
| `POST /platform/tenants/:id/provisioning/retry` | write | 202; 409 unless `failed` |
| `GET /platform/provisioning-jobs?state=&incomplete=true&page=&pageSize=` | read | includes planned database name |

```json
{ "slug": "nile-clinic", "name": "Nile Clinic", "ownerEmail": "owner@nile.test",
  "registration": { "branch": { "code": "MAIN", "name": "Main branch" },
                    "admin": { "username": "admin", "displayName": "Administrator", "password": "<temporary, 12-128 chars>" } } }
```
Slug is trimmed and lower-cased. There is **no public self-service registration**: it would let anonymous callers create databases and needs its own decision (email verification, rate limits, approval).

## 7. Environment
In production `DATABASE_URL_PLATFORM` must be the unprivileged API role; migrations use `DATABASE_URL_PLATFORM_MIGRATE` (`DATABASE_HARDENING.md`).

`DATABASE_URL_PLATFORM`, `TENANT_DB_ADMIN_URL` (CREATEDB + CREATEROLE, not superuser; its `sslmode`, `sslrootcert`, `sslcert` and `sslkey` are reused for tenant connections), `REDIS_URL`, `TENANT_DB_ENCRYPTION_KEY`, optional `TENANT_DB_ENCRYPTION_KEYS_PREVIOUS` and `PROVISIONING_*` (see `backend/.env.example`).

## 8. Testing
`npm run test:db` needs PostgreSQL 16 (role with CREATEDB + CREATEROLE) **and Redis** (`TEST_REDIS_URL`, default `redis://127.0.0.1:6379`). Phase 5 files: `test/provisioning.db-spec.ts`, `test/provisioning-queue.db-spec.ts` (includes a SIGKILLed worker; slow). Unit tests: `src/provisioning/*.spec.ts`. Set `TEST_SUPERUSER_URL` to also run the superuser-refusal test (otherwise it is reported as skipped).

## 9. Open points
- Default roles: only the system administrator. Others, and the final permission keys, need decision **Q1**; the current catalogue is provisional.
- Activation sets `active` with no subscription (Phase 9).
- Platform seeding and frontend screens are unchanged.
