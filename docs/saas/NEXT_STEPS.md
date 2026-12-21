# NEXT_STEPS.md

**Current phase:** 1 complete → start **Phase 2 — Backend foundation**.
**Repository state:** baseline commit `fbc415d` (unmodified upload) + docs commit. Re-check `git status` and re-run `npm ci && npm run build && npm test` before continuing; do not assume the previous session's results.

## Exact tasks for Phase 2
1. Create `backend/` (NestJS, TypeScript strict). Choose and **pin exact stable versions** after `npm view` checks — Prisma: use the newest *stable* line (not the `latest` tag, which currently points to an RC); confirm NestJS ↔ Prisma ↔ Node 22 compatibility by actually building.
2. Config module with schema-validated env (`DATABASE_URL_PLATFORM`, `TENANT_DB_ENCRYPTION_KEY`, `SESSION_SECRET`, `REDIS_URL`, `CORS_ORIGINS`, …) + `.env.example` (no secrets committed).
3. pino logger with redaction (`password`, `authorization`, `cookie`, `*.databaseUrl`), request-id middleware.
4. Global `ValidationPipe` (whitelist + forbidNonWhitelisted), global exception filter (no stack/SQL/credentials in responses), helmet, CORS allow-list, throttler.
5. Swagger at `/docs`, `GET /health`.
6. `Dockerfile` (multi-stage) and `docker-compose.yml` (postgres, redis, backend).
7. Tests: unit test for the exception filter (no leakage) and config validation; e2e test booting the app and hitting `/health`.
8. Gate: `npm run build`, `npm test`, `tsc --noEmit` in `backend/`; record results in `IMPLEMENTATION_PROGRESS.md`.

## Commands to continue
```bash
git status && git log --oneline
npm ci && npm run build && npm test          # frontend baseline (expect 70 pass; 14 known test typing errors in typecheck:test)
mkdir backend && cd backend                   # Phase 2 starts here
```
Optional for Phase 3 (PostgreSQL in the sandbox): `apt-get update && apt-get install -y postgresql redis-server`.

## Owner decisions that unblock later phases
Q1 permission-action matrix (before Phase 8) · Q4 ZK bridge push model · Q5 requirements for inventory/cashier/CRM/lab/operations · Q6 payment gateway · Q-DB1…Q-DB4.
