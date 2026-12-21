# FRONTEND_BACKEND_INTEGRATION_MAP.md

Maps every persistence seam in the current frontend to its future backend resource. Paths are relative to `src/`. "Sync" means the store API is synchronous today, so replacing it with HTTP needs a cache/query layer (see §3).

## 1. localStorage keys → backend resources

| Key | Owner file | Future tenant table(s) | Phase |
|---|---|---|---|
| `clinic.hr.employees.v1` | `modules/hr/services/employeeDirectory.ts` | `employees` | 12 |
| `clinic.hr.employeeCards.v1` | `employeeCardStore.ts` (+ read directly by `userAccountsStore`, `payrollItemsStore`, `salaryMigration`) | `employees` (HR fields), `employee_salary_terms`, `employee_card_lines`; account fields → `users` | 8/12 |
| `clinic.hr.employeeProfiles.v1` | `employeeProfileStore.ts` | `employee_profiles` | 12 |
| `clinic.hr.hiringDocuments.v1` | `hiringDocumentsStore.ts` | `hiring_document_types` / `employee_documents` | 12 |
| `clinic.hr.shifts.v1` | `shiftsStore.ts` | `shift_systems`, `shift_system_days` | 12 |
| `clinic.hr.attendance.v1`, `…attendance.conn.v1` | `attendanceRecords.ts`, `EmployeeAttendancePage.tsx` | `attendance_records` (unique dedupe key), `attendance_devices` | 12 |
| `clinic.hr.leaves.v1`, `leaveTypes`, `leaveSystems` | `leavesStore.ts`, `leaveTypesStore.ts`, `leaveSystemsStore.ts` | `leave_requests`, `leave_types`, `leave_systems` | 12 |
| `clinic.hr.permissionRequests.v1`, `permissionSystems`, `permissionSystem` | `permissionRequestsStore.ts`, `permissionSystemsStore.ts` | `permission_requests`, `permission_systems` | 12 |
| `clinic.hr.lateSystems.v1` | `lateSystemsStore.ts` | `late_systems`, `late_system_rules` | 12 |
| `clinic.hr.movements.v1`, `movementTypes.v1` | `movementsStore.ts`, `movementTypesStore.ts` | `payroll_movements`, `movement_types` | 12 |
| `clinic.hr.officialHolidays.v1` | `officialHolidaysStore.ts` | `official_holidays` | 12 |
| `clinic.hr.advances.v1`, `advanceRequests.v1` | `advancesStore.ts`, `advanceRequestsStore.ts` | `advances`, `advance_installments`, `advance_payments`, `advance_requests` | 12 |
| `clinic.hr.workerContracts.v1`, `…Log.v1`, `contractPolicy.v1`, `contractNumbers.v1` | `workerContractsStore.ts`, `contractPolicyStore.ts` | `worker_contracts`, `worker_contract_events`, `contract_policies`, `document_counters` | 12 |
| `clinic.hr.salarySystems.v1` (+ `.legacy.v1`) | `salarySystemsStore.ts`, `salaryMigration.ts` | `salary_systems` | 12 |
| `clinic.hr.payrollSettings.v1`, `payrollItems.v1` | `payrollSettingsStore.ts`, `payrollItemsStore.ts` | `payroll_settings`, `payroll_item_defs` | 12 |
| `clinic.hr.payrollRuns.v1` | `payrollRunsStore.ts` | `payroll_runs`, `payroll_run_employees`, `payroll_run_events` | 12 |
| `clinic.org.branches.v1`, `departments.v1`, `jobTitles.v1`, `units.v1`, `rooms.v1` | `settings/services/organizationStore.ts`, `masterDataStore.ts` | `branches`, `departments`, `job_titles`, `units`, `rooms` | 10/12 |
| `clinic.master.governorates.v1`, `areas.v1`, `nationalities.v1` | `masterDataStore.ts` | `governorates`, `areas`, `nationalities` | 10 |
| `clinic.users.permissionGroups.v1`, `clinic.users.audit.v1` | `permissionGroupsStore.ts` | `roles`, `role_permissions`, `user_roles`, `audit_logs` | 8 |
| `clinic.seq.<table>.v1` | `settings/services/codeSequence.ts` | `document_counters` (row-locked) | 4/10 |
| `clinic.servicesCatalog.v1` | `shared/context/ServicesCatalogContext.tsx` | `medical_services`, `price_categories`, `service_category_prices` | 11 |
| `clinic.contracts.v1` | `shared/context/ContractsContext.tsx` | `patient_contracts` | 11 |
| *(no key — in-memory only)* patients, appointments, clinic/surgery receptions, doctors | `modules/reception/context/ReceptionDataContext.tsx` | `patients`, `doctors`, `appointments`, `visits`, `visit_service_lines`, `visit_payments`, `surgery_receptions` | 11 |
| `cms.session` (sessionStorage) | `auth/AuthContext.tsx` | **removed** → httpOnly cookie session | 7/10 |
| `cms.advances.viewerEmployee`, `cms.ui.*`, `clinic.hr.payroll.showSummary`, `clinic.hr.attendanceDetails.showSummary`, `cms.pwaInstallDismissed`, `cms.demoOffer.dismissed`, `theme` | various pages | **stay client-side** (UI preferences only) | — |

## 2. Integration seams (files that change, in order)

1. `auth/AuthContext.tsx`, `auth/useAccess.ts`, `auth/ProtectedRoute.tsx` — replace demo accounts and local verification with `/auth/login`, `/auth/me`, `/auth/logout`; the `/me` payload carries permission keys, branches, subscription status. Route guard stays as UX only (server enforces).
2. `modules/settings/services/userAccountsStore.ts`, `permissionGroupsStore.ts`, `usersListStore.ts` — become API clients; password hashing, usernames and audit move server-side.
3. `modules/settings/services/masterDataStore.ts`, `organizationStore.ts`, `codeSequence.ts` — branches first (Phase 10), then the rest.
4. `modules/reception/context/ReceptionDataContext.tsx` — replace in-memory state with API-backed state; keep `billing.ts` as UI-side preview, with the server recomputing.
5. HR stores (largest set) — one store at a time, calculations in `payrollCalc.ts` etc. mirrored server-side.
6. `shared/context/ServicesCatalogContext.tsx`, `ContractsContext.tsx` — API-backed.
7. `modules/settings/services/demoBackup.ts` and `BackupSettingsPage.tsx` — replaced by server-side backup/restore + a one-time **import** tool for legacy browser backups.
8. `modules/hr/services/zkClient.ts` + `zk-bridge/` — bridge keeps polling devices on-premises and **pushes** to `POST /attendance/ingest` with a device token (decision Q4).

## 3. Strategy for the sync → async change

- Add `src/api/` (typed fetch client, error model, CSRF header, auth refresh) and a small query layer (TanStack Query recommended; adds a dependency — to be confirmed in Phase 10).
- Keep each store's **exported function names** where possible; introduce `…Async` variants and migrate screens one at a time behind a feature flag per module (`VITE_API_MODULES=auth,branches,users`). Screens not yet migrated keep using localStorage, so the app stays runnable at every step.
- Types: generate from the backend OpenAPI (Swagger) into `src/api/generated/` so the DTOs cannot drift from the server.
- Never send `tenantId`/database identifiers from the client; the tenant comes from the authenticated session only.

## 4. Existing tests that become contract tests

`userAccountsStore.test`, `organizationStore.test`, `demoBackup.test`, `numbering.test`, `billing.test`, `registration.test`, and all 41 `modules/hr/services/*.test.mts` files. Their inputs/expected outputs are reused as backend golden-master tests (`EXISTING_BUSINESS_LOGIC.md` §9).
