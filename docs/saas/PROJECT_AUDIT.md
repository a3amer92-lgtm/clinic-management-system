# PROJECT_AUDIT.md — Phase 1 Repository Audit

Audit date: 2026-12-21. Scope: the uploaded archive `clinic-management-system-updated (1).zip`, extracted unmodified and committed as the Git baseline (`fbc415d`). No source file was modified during the audit; only files under `docs/saas/` were added.

## 1. What the repository is

A **frontend-only** Arabic/RTL clinic management application. There is **no backend, no database, and no network API** (the README says so explicitly and the only `fetch(` calls are the ZK bridge client `zkClient.ts` and the static demo-backup file loader `demoBackup.ts`). All data lives in browser `localStorage`; the login session lives in `sessionStorage`.

| Item | Value |
|---|---|
| Stack | React 19.2, TypeScript ~6.0.2, Vite 8, Tailwind CSS 4, react-router-dom 7, recharts 3, write-excel-file, vite-plugin-pwa |
| Source size | 275 `.ts/.tsx/.mts` files under `src/` |
| Tests | 48 `*.test.mts` files, run with `node --import tsx --test` (no component/E2E tests) |
| CI | `.github/workflows/deploy.yml` — build + deploy to GitHub Pages (Node 20). It does **not** run tests or lint |
| Extra service | `zk-bridge/` — small Node service that talks to ZKTeco fingerprint devices over the LAN |
| Git | The archive contained **no `.git`**. A baseline repo was initialised during this audit (see `IMPLEMENTATION_PROGRESS.md`) |

### Size by module (TS/TSX/MTS)

| Module | Files | Lines | State |
|---|---:|---:|---|
| `modules/hr` | 163 | 28,405 | **Real, large, rule-heavy** (employees, attendance, leaves, advances, contracts, payroll) |
| `modules/settings` | 34 | 3,507 | Real (users, permission groups, org structure, master data, services catalog, contracts, backup) |
| `shared` | 41 | 3,403 | Layout, navigation, UI, contexts (services catalog, contracts, today bookings) |
| `modules/reception` | 29 | 2,806 | Real UI, but **in-memory mock state, not persisted** |
| `modules/reports` | 6 | 525 | One real report (attendance & movements) |
| `modules/dashboard` | 6 | 481 | Mock data only |
| `auth` | 4 | 260 | Demo/local auth |
| `modules/cashier, crm, inventory, laboratory, operations` | 3 each | 26 each | **Placeholders** ("under development") |
| `_deprecated` | 20 | 1,257 | Old reception code, kept for reference |

## 2. Baseline health (commands actually executed)

Environment: Node v22.24.0, npm 10.9.9 (CI uses Node 20 — version drift to resolve).

| Command | Result |
|---|---|
| `npm ci` | exit 0 |
| `npm run build` (`tsc -b && vite build`) | **exit 0** (warning: main chunk 1.75 MB, >500 kB) |
| `npm test` | **exit 0 — runner reported 70 passed, 0 failed** |
| `npm run lint` (oxlint) | exit 0 — **0 errors, 67 warnings** |
| `npm run typecheck:test` | **exit 2 — 14 TypeScript errors, all pre-existing in `*.test.mts` files** (e.g. `EmployeePayroll.totalEarnings` is `number \| null` but test helpers expect `number`; `EmployeeCardData` has no `name` in `userAccountsStore.test.mts`). The tests still run because `tsx` does not type-check |

The 14 test typing errors are a **pre-existing defect**, not caused by this work. They are recorded as a risk, not fixed (fixing them is outside Phase 1 and would modify existing files).

## 3. Existing features (what actually works today)

Everything below runs in the browser against `localStorage`.

**Authentication / users** — `src/auth/*`, `settings/services/userAccountsStore.ts`, `permissionGroupsStore.ts`
- Two hard-coded demo accounts in `AuthContext.tsx`: `admin/admin123` and `hr/hr123` (full access).
- Real accounts are stored **inside the employee card** (`loginUser`, `userPasswordHash` = PBKDF2-SHA256 100k iterations, legacy plaintext `loginPassword` upgraded on first login). There is no separate users table.
- Authorization = "permission groups" whose members are **screen route paths**; a user's access = union of their groups' screens, recomputed on each navigation. There are **no action-level permissions** (no create/update/delete/approve keys). Authorization is purely a route guard in `ProtectedRoute.tsx`.
- Branch access: `userBranchIds`, `userMainBranchId` on the card, validated by `loginReadiness`/`canAccessBranch`; `maxDiscount` per user. **Nothing in reception/HR data is tagged by branch**, so branch access is currently a login-time check only.
- Audit log: local, capped at 500 entries.

**Reception** — `modules/reception`
- Patients (file number), doctors (seeded constant list in `shared/data/doctors.ts`; doctors added at runtime are in-memory only), appointments, clinic receptions (visit code, daily queue number, status flow `new→received→waiting→withDoctor→completed/cancelled`), surgery receptions (8-state flow), patient search.
- Visit billing (`billing.ts`): service lines (price × qty − discount + VAT), contract snapshot splitting patient/contract share, append-only cash payments. Pure functions with tests.
- **State is held in React `useState` seeded from `data/mockData.ts`; it is not saved anywhere.** A page refresh loses all reception data.
- Numbering (`numbering.ts`): file number = smallest unused positive integer; visit code = max+1; queue number = same-day count+1. These are race-prone once multiple users write concurrently.

**HR** — `modules/hr` (the core of the product)
- Employee directory (ZK code, shift assignments, doctor flag), employee card (103 fields: personal, job, salary, shifts, leave/permission/late systems, insurance, account fields), employee profile, hiring documents.
- Shifts/attendance systems, fingerprint attendance via `zk-bridge` (dedupe key per device record), attendance details (day statuses), staff list, KPIs.
- Leaves (statuses `طلب/إلغاء/رفض/موافقة/تمت بالفعل/قيد المراجعة`), leave types/systems, official holidays, permission (إذن) requests with monthly free-hour ledger.
- Movements ("الخصومات والإضافات") with configurable types.
- Advances: installments, append-only payments, derived status; advance *requests* with HR-only approval.
- Worker contracts: state machine `draft→pending→approved→terminated`, policy-driven numbering (`issueContractNumber`), per-contract snapshot, operation log, no hard delete.
- Payroll: settings, salary systems, configurable pay items ("بنود المرتبات"), a pure calculation engine (`payrollCalc.ts`, 708 lines), and **approved payroll runs stored as immutable snapshots** with stage flow `approved→pending_disbursement→disbursed→closed`, one run per (year, month).

**Settings** — master data (governorates, areas, nationalities, job titles, units, branches, rooms), departments, doctors, visit types, appointment settings and management, working hours, services catalog with price categories and VAT, patient-contract terms, backup/restore of all `clinic.*` keys, and a downloadable demo dataset (`public/demo-backup/clinic-demo-backup.json`).

**Reports / dashboard** — one real report (attendance & movements); the dashboard uses mock data.

**Not implemented (UI placeholders only):** laboratory, operations (theatre scheduling), inventory, CRM, cashier (vaults, receipts, expenses, revenues), reports beyond attendance, and any real notifications/printing settings screens.

## 4. Missing features relative to the master prompt

Everything platform-side is missing: tenants, subscriptions, central DB, provisioning, API, server-side auth/sessions, RBAC with action permissions, branch-scoped data, audit that cannot be tampered with, backups, file uploads, real-time/concurrency control. Domain-wise, the master prompt lists *Visits, Queues, Medical services, Financial transactions, Inventory, Cashier* as tenant tables; only visits/queues/services exist in the UI today, and **inventory and cashier have no existing business logic to preserve** (they must be designed from requirements that do not yet exist — see risk R7).

## 5. Technical risks

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| R1 | **Business rules live in the frontend** (payroll engine, leave/permission/late calculations, billing, numbering, contract policy). Porting to a backend risks silent behaviour changes | High | Phase 12 ports by *golden-master testing*: reuse the existing `*.test.mts` cases and run identical inputs through the backend implementation; never "simplify" formulas |
| R2 | **Employee card is a 103-field JSON blob** mixing HR data, salary data and login credentials | High (security + modelling) | Split into `employees`, `employee_salary_terms`, `user_accounts` tables; credentials never leave the server |
| R3 | **Authorization is screen-path based** with no action keys | High | Needs a business decision on the action matrix (see §7, Q1) before Phase 8 |
| R4 | Reception data is **not persisted** and not branch-tagged | Medium | Branch becomes a required column from day one; no legacy data to migrate for reception |
| R5 | Existing user data exists only in each customer's browser (`clinic.*` keys, backup JSON) | Medium | Phase 12/13 needs an *import* tool that validates a backup JSON and loads it into one tenant |
| R6 | ZK fingerprint bridge reaches devices on a **LAN**; a cloud backend cannot | Medium | Keep the bridge on-premises and make it push records to the authenticated API (decision Q4) |
| R7 | Inventory, cashier, CRM, lab, operations have no logic or specs | Medium | Treated as new design work in Phase 13; requirements must come from the owner (§7, Q5) — they will not be invented |
| R8 | 14 pre-existing TS errors in tests; CI runs neither tests nor lint; Node 20 (CI) vs 22 (local) | Low | Record now; fix in a dedicated, separately-reviewed change |
| R9 | Numbers generated client-side (`Date.now()` ids, max+1 codes) | Medium | Server-side sequences/counters with row locks; concurrency test mandatory (security scenario #5) |
| R10 | 1.75 MB single JS bundle | Low | Route-level code splitting; out of scope until Phase 10+ |

## 6. Dependencies and integration points

- Frontend ⇄ backend seams are the `localStorage` store modules (listed with exact keys in `FRONTEND_BACKEND_INTEGRATION_MAP.md`) and `AuthContext`/`useAccess`/`ProtectedRoute`. Most stores are **synchronous** (`listX()` returns data immediately); a network API is asynchronous, so integration needs a caching/query layer rather than a one-line swap. This is the single biggest frontend effort and is called out in the plan.
- Pure calculation modules (`payrollCalc`, `salaryCalc`, `permissionCalc`, `lateSystemsStore.calcLate`, `billing`, `employeeSchedule`, `shiftDistribution`, `attendanceDetails`) are the specification for backend logic.

## 7. Open business questions (non-blocking for Phases 2–9)

1. **Action-level permissions:** which actions (read/create/update/delete/approve) should each existing screen/group map to? Recommended: keep groups as roles and derive permission keys `<resource>.<action>` from a reviewed matrix.
2. **Roles beyond groups:** the HR-only advance-request approval is hard-coded to a role string; confirm it becomes a permission (`advances.approve`).
3. **Data retention / legal** for salary and patient data per country (Egypt-style data, Arabic UI) — affects backup retention and audit policy.
4. **ZK bridge in SaaS:** confirm the push-from-premises model.
5. **Inventory/Cashier/CRM/Lab/Operations requirements** — owner must supply them before Phase 13.
6. **Payment gateway** for subscriptions is unapproved; a provider-abstraction with a "manual/offline" provider will be built first (as the prompt requires).

None of these block Phases 2–9. Q1 must be answered before Phase 8 completes.
