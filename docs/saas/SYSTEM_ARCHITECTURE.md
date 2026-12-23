# SYSTEM_ARCHITECTURE.md  *(proposed design — validated and refined phase by phase)*

## 1. Context

```
Browser (React SPA) ──HTTPS──► API (NestJS) ──► Platform DB (PostgreSQL, "platform")
                                   │
                                   ├──► Tenant DB A  (PostgreSQL, "tenant_<id>")
                                   ├──► Tenant DB B
                                   └──► Redis (BullMQ queues, rate-limit counters, session revocation list)
On-premises: zk-bridge ──HTTPS (device token)──► API /attendance/ingest
```

One NestJS deployable (modular monolith) at first. Platform and tenant code are separate Nest modules with **no shared Prisma client**. Workers (BullMQ) run in the same codebase and may be split into a second process later.

## 2. Decisions (from the approved master prompt) and added defaults

| Topic | Decision | Source |
|---|---|---|
| Tenancy | Database-per-tenant, one central platform DB | mandatory |
| Stack | NestJS, TypeScript, PostgreSQL, Prisma, REST + OpenAPI, Docker/Compose, Redis + BullMQ when needed | mandatory |
| Versions | Pinned exactly in `backend/package.json` (Phase 2, built and tested): NestJS 12.7.3 (**ESM-only → backend is ESM**), TypeScript 6.0.2, Node ≥ 22. Prisma pinned in Phase 3 (npm `latest` was an RC). PostgreSQL 16, Redis 7 targeted | verified in Phase 2 |
| Prisma layout | Two schema projects: `prisma/platform/schema.prisma` (generates `@prisma/platform-client`) and `prisma/tenant/schema.prisma` (generates `@prisma/tenant-client`), each with its own migrations folder | default |
| Session model | Server-side sessions: opaque random token in an **httpOnly, Secure, SameSite=Lax cookie**, stored hashed in the tenant DB (`sessions`) with absolute + idle expiry; CSRF double-submit token for state-changing requests. No JWT in `localStorage` | default (needed to satisfy "secure sessions", "logout", revocation) |
| Password hashing | Argon2id (bcrypt fallback if native build is a problem) | default |
| IDs | UUIDv7 where Prisma/DB support allows, otherwise UUIDv4; human numbers (file no., visit code, contract no.) come from counters, never from ids | default |
| Money | `NUMERIC(14,2)`, round-half-up matching `round2` | default |
| Time | `timestamptz` in UTC; business dates (`date`) for payroll month, reception date | default |
| Soft delete | Business records are never hard-deleted when the frontend currently forbids it (cards, approved contracts, payroll runs, payments) | preserve behaviour |
| Language | UI text is Arabic and stays in the frontend; API returns codes + messages in Arabic where the frontend already shows them | default |

## 3. Request pipeline

1. **Rate limit** (IP + route; stricter on `/auth/*`).
2. **Authentication guard:** read session cookie → look up `sessions` in the *tenant* DB. The tenant is not known yet at this point, so the cookie carries a signed, opaque **tenant slug claim** together with the session token; the claim is only a *hint to find the right DB*, and the session row inside that DB is the proof. A forged slug can at most point at another tenant's DB where the token will not exist. (The login endpoint resolves the tenant from the organisation code entered on the login form.)
3. **Tenant guard:** load the tenant record from the platform DB (cached, short TTL), require status `active`/`trial`/`grace`; reject `suspended`/`expired`/`provisioning`/`failed`.
4. **Connection resolution:** obtain the tenant's Prisma client from the **TenantConnectionManager** (bounded LRU pool, see below) and attach it to the request context via `AsyncLocalStorage` — never via a module-level variable.
5. **Subscription guard:** plan validity, grace period, feature flags (`@RequireFeature('payroll')`), limits (users, branches) on create endpoints.
6. **Permission guard:** `@RequirePermission('patients.create')` checked against the user's effective permissions.
7. **Branch guard:** for branch-scoped resources, requested/target `branchId` must be in the user's allowed branches (or the user has all-branches access). List endpoints are filtered server-side.
8. **Validation** (class-validator, whitelist + forbid unknown), handler, **audit interceptor** for mutations, uniform error filter (no stack traces, no SQL, no credentials).

## 4. TenantConnectionManager (Phase 6)

- Holds an LRU map `tenantId → PrismaClient` with a hard cap (e.g. 50 clients) and a per-client connection pool limit (e.g. 3–5 connections), so total connections stay below PostgreSQL `max_connections`. Evicted clients are `$disconnect()`-ed after in-flight requests drain.
- Connection strings are built from `tenant_database_connections` (credentials encrypted at rest with an application key held outside the DB, e.g. env/secret manager). Credentials never appear in logs, errors or API responses.
- Concurrent first-use of the same tenant is de-duplicated with a per-tenant promise (single flight).
- Isolation test (mandatory): fire interleaved requests for tenants A and B with `Promise.all`, each writing a marker; assert each marker appears only in its own DB.
- For hundreds of tenants a PgBouncer layer is the planned scale step; documented, not built now.

## 5. Provisioning workflow (Phase 5)

*As implemented (2026-12-23): tenant migrations run through `TenantMigrator`, not `prisma migrate deploy`; retries and recovery are described in `TENANT_PROVISIONING.md`, which prevails over this proposal.*

State machine in `tenant_provisioning_jobs`: `pending → db_created → migrated → seeded → admin_created → activated` (or `failed`, resumable). Every step is idempotent (check-then-act, `CREATE DATABASE` guarded, `prisma migrate deploy` is idempotent, seed uses upserts with natural keys). The tenant stays `provisioning` until the last step commits; a failed job leaves the tenant non-active and is retried by BullMQ with backoff or manually from platform admin. A database created for a failed job is reused on retry or dropped by an explicit cleanup action — never silently.

## 6. Subscriptions (Phase 9)

Central tables only. Status machine: `trialing → active → past_due (grace) → suspended → expired/cancelled`. Enforcement lives in a guard + a limits service reading a cached plan snapshot per tenant. Payments go through a `PaymentProvider` interface (`createCharge`, `confirm`, `refund`, `webhook verify`); the first implementation is `ManualProvider` (offline/bank transfer recorded by a platform admin). SaaS billing tables are entirely separate from tenant `visit_payments`/cashier.

## 7. Security baseline

Helmet, strict CORS allow-list, cookie flags above, CSRF token, class-validator whitelist, Prisma parameterised queries (raw SQL only via tagged templates), output encoding left to React (no `dangerouslySetInnerHTML` usage to be introduced), upload allow-list by magic bytes + size cap + storage outside web root (Phase 11+), per-route throttling, account lockout/backoff, audit log for auth, permission, payroll and money events, secrets only from env/secret store, pino logging with redaction (`password`, `authorization`, `cookie`, `databaseUrl`).

## 8. Backup & recovery (Phase 14)

Per-tenant `pg_dump` (custom format) on a schedule + WAL archiving for point-in-time recovery; platform DB backed up separately; restore drill scripted and tested on a scratch instance. Nothing is claimed until the restore has actually been executed.

## 9. Repository layout

*As implemented: Prisma clients are generated into `backend/src/generated/{platform,tenant}`; Compose also has a one-shot `migrate` service.*

```
/ (existing frontend: src/, public/, zk-bridge/ …  — unchanged)
backend/                 NestJS app (Phase 2+)
  src/core/ platform/ modules/ …   (as in the master prompt)
  prisma/platform/  prisma/tenant/
  test/
docs/saas/               these documents
docker-compose.yml       postgres, redis, backend (Phase 2)
```
