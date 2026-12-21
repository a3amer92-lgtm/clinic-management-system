# IMPLEMENTATION_PLAN.md

Follows the mandatory phase order of the master prompt (Part 12). Each phase ends with the **completion gate**: build, applicable tests, Prisma validate, migrations applied, TypeScript clean, integration verified, security review, docs and `IMPLEMENTATION_PROGRESS.md` updated. A check that cannot run is recorded **Blocked / Not Verified**, never "passed".

## Environment facts (checked 2026-12-21, sandbox)
| Item | Status |
|---|---|
| Node 22.24 / npm 10.9 | available |
| npm registry reachable | yes. `@nestjs/core` dist-tag `latest` = 12.7.3. **`prisma` dist-tag `latest` = `8.0.0-rc.45` (a release candidate)**; previous stable line = `7.10.1`. Pin an exact **stable** Prisma and verify NestJS/Prisma compatibility in Phase 2 — do not follow the `latest` tag blindly |
| Docker | **not available** in the sandbox → `docker-compose.yml` can be written but not executed here |
| PostgreSQL / Redis | not installed; `apt-get install -s postgresql redis-server` (after `apt-get update`) resolves PostgreSQL 16.16 → installable locally in the sandbox for Phases 3–9 integration tests (not yet installed). Docker-based verification must be done on the owner's machine |

## Phases

| # | Phase | Main deliverables | Key verification | Depends on |
|---|---|---|---|---|
| 1 | Repository audit | the 7 audit/design docs, progress files, Git baseline | baseline build/test/lint recorded | — |
| 2 | Backend foundation | `backend/` NestJS (TS strict), config validation, pino logging with redaction, global validation + exception filter, Swagger, Dockerfile, compose, health endpoint | `npm run build`, unit tests, app boots, `/health` + `/docs` respond | 1 |
| 3 | Platform DB | Prisma platform schema + migration, tenants/plans/features CRUD (platform admin), platform-user login | `prisma validate`, `migrate deploy` on a real PostgreSQL, connectivity test | 2 + PostgreSQL |
| 4 | Tenant DB | Prisma tenant schema (B1–B3 core first: identity/org/settings/counters), migration strategy, "create database + apply migrations" service | create two DBs, prove independence | 3 |
| 5 | Provisioning | registration endpoint, BullMQ job, state machine, idempotent steps, retry/recovery | failure injected at every step; tenant never `active` unless complete | 4 + Redis |
| 6 | Connection manager | LRU pool, AsyncLocalStorage context, single-flight, credential decryption | interleaved concurrent requests tenants A/B; no leakage (security test 7) | 5 |
| 7 | Authentication | login/logout, sessions, Argon2id, reset, change password, activation, throttling, CSRF | security tests: brute force, session fixation/expiry, cookie flags | 6 |
| 8 | Authorization & branches | roles, permission keys, branch access, guards, `/me` | tests: tenant isolation (1,2), branch isolation (3) | 7 + **Q1** |
| 9 | Subscriptions | plans, trial, renewal, upgrade/downgrade, grace, limits, feature guard, `PaymentProvider` + Manual provider | test 4 (expired subscription restrictions) + limits | 8 |
| 10 | First integration | `src/api` client, auth + branches + users screens on the API behind flags, legacy still works | frontend build/tests unchanged; manual login flow; e2e login test | 8 (9 for gating) |
| 11 | Reception & patients | patients, doctors, appointments, visits, queue, services catalogue, patient contracts, visit billing (server recompute) | `billing.test` golden master; test 5 (parallel number generation) | 10 |
| 12 | HR & payroll | employees/cards split, attendance ingest + bridge push, shifts, leaves, permissions, late, movements, advances, contracts, payroll engine + immutable runs, import of legacy backup | all 41 HR test suites replicated as backend golden tests; differential payroll test | 11 |
| 13 | Remaining modules | settings leftovers, reports; inventory, cashier, CRM, lab, operations **only after requirements are supplied** | per-module tests | 12 + **Q5** |
| 14 | Production readiness | security & performance tests, per-tenant backup + **executed** restore drill, monitoring, deployment docs | restore verified on scratch DB; load test numbers recorded | 13 |

## Cross-cutting rules
- Small, logically grouped commits; baseline commit `fbc415d` is the untouched upload.
- No existing frontend file is modified before Phase 10; there, changes are additive (new `src/api/`, flags) and each migrated screen is verified by `npm run build` + `npm test`.
- Money/rounding rules per `EXISTING_BUSINESS_LOGIC.md` §9.
- Every phase updates `IMPLEMENTATION_PROGRESS.md` and `NEXT_STEPS.md`.

## Decisions awaiting the owner
Q1 permission-action matrix (needed by Phase 8) · Q2 advance approval as permission · Q3 data retention policy (Phase 14) · Q4 ZK bridge push model (Phase 12) · Q5 requirements for inventory/cashier/CRM/lab/operations (Phase 13) · Q6 payment gateway (Phase 9 uses a manual provider until chosen) · Q-DB1…Q-DB4 (see `DATABASE_SCHEMA.md`).
