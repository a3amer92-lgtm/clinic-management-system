# Clinic SaaS backend

NestJS 12 (ESM-only) · TypeScript 6.0.2 · Node >= 22. Phase 2 = foundation only: config, logging, validation, error handling, Swagger, health. No database yet (Phase 3).

```bash
cp .env.example .env     # local only
npm ci
npm run build && npm start          # http://localhost:3000/health , /docs (non-production)
npm test                            # unit tests (node:test, compiled with tsc)
npm run test:e2e                    # boots the real app pipeline with supertest
npm run typecheck
```

Notes
- Nest 12 packages are ESM-only, so the backend is `"type": "module"` with `.js` suffixes on relative imports. Tests are compiled by `tsc` (`dist-test/`) and run with `node --test` because esbuild-style transpilers do not emit the decorator metadata Nest's DI needs.
- Versions are pinned exactly in `package.json`. Prisma is intentionally not installed yet: its npm `latest` tag pointed to a release candidate on 2026-12-21; Phase 3 pins the newest stable line after verification.
- Production refuses to start unless `SESSION_SECRET` and `TENANT_DB_ENCRYPTION_KEY` (>= 32 chars) are set; Swagger is off in production unless `SWAGGER_ENABLED=true`.
- Docker Compose uses the **root** `.env` (copy `../.env.example`), not `backend/.env`; `backend/.env.example` is for running the backend directly with Node.
