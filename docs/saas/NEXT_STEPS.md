# NEXT_STEPS.md

**Current phase:** 2 complete → start **Phase 3 — Central platform database**.
**Repository:** commits `fbc415d` (untouched upload), docs commit, then Phase 2 commit. Re-run `git status`, `cd backend && npm ci && npm run build && npm test && npm run test:e2e` before continuing — do not assume prior results.

## Phase 3 tasks
1. Install PostgreSQL 16 (+ Redis 7) in the sandbox: `apt-get update && apt-get install -y postgresql redis-server`; start them; create role/db `clinic_platform`. If impossible, mark DB checks **Blocked**.
2. Add Prisma at the newest **stable** version (check `npm view prisma dist-tags`; `latest` was an RC on 2026-12-21; `prev` = 7.10.1). Verify it works with ESM + Node 22 by building.
3. `backend/prisma/platform/schema.prisma` for the tables in `DATABASE_SCHEMA.md` §A (tenants, tenant_database_connections, subscription_plans, plan_features, subscriptions, subscription_events, subscription_invoices, subscription_payments, platform_users/roles/permissions, tenant_provisioning_jobs, platform_audit_logs); first migration; `prisma validate` and `migrate deploy` against the real DB.
4. `PlatformPrismaService` (single client, lifecycle hooks) and a readiness endpoint `/health/ready` that checks the DB.
5. Platform admin module: plans + tenants CRUD behind a platform-user login (Argon2id) — keep tenant operational data out.
6. Tests: connectivity, unique/FK constraints, append-only tables, e2e for platform endpoints. Gate and update `IMPLEMENTATION_PROGRESS.md`.

## Owner decisions still open
Q1 permission-action matrix (before Phase 8) · Q4 ZK bridge push model · Q5 requirements for inventory/cashier/CRM/lab/operations · Q6 payment gateway · Q-DB1…Q-DB4. Also: on a machine with Docker run `cp .env.example .env`, edit the values, then `docker compose config` and `docker compose up --build`, and report the results (both are **Not Verified** — Docker was unavailable in the authoring sandbox).

Optional follow-up (needs approval, touches backend validation): reject `replace_with_*` placeholder secrets in production.
