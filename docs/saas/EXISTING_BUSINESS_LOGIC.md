# EXISTING_BUSINESS_LOGIC.md — Rules that must be preserved

This is a catalogue of the business rules found in the frontend. Each is **authoritative today** and becomes a backend responsibility. Source file, rule, and the existing test that pins it are listed so Phase 11–12 can port them by golden-master testing (same inputs → same outputs). Nothing here is invented; where a rule is unclear it is marked **"read the source before porting"**.

## 1. Authentication and access (`auth/`, `settings/services/userAccountsStore.ts`, `permissionGroupsStore.ts`)
- Username matching is case-insensitive and trimmed; reserved names `admin`, `hr` cannot be used for real accounts.
- Usernames are unique across all employee cards; no whitespace; password ≥ 4 chars (weak — backend must raise this); confirmation must match; `maxDiscount` ∈ [0,100].
- Password hash: `pbkdf2$<iterations>$<salt b64>$<hash b64>` PBKDF2-SHA256, 100,000 iterations, 16-byte salt. Legacy plaintext `loginPassword` (non-empty) takes precedence and is upgraded to a hash on first successful login. **Backend must not carry this forward**; migrate by forcing a reset (hashes created in the browser can be verified once and re-hashed with Argon2id/bcrypt if the user logs in, otherwise reset).
- Login readiness: a main branch is required, must be active and inside the allowed branches; at least one allowed branch must be active. `loginAllowed=false`, `active=false`, or an unconfigured account blocks login.
- Access = union of the user's groups' screen paths, recomputed on every navigation; `/`, `/workspace` always allowed; a path is allowed if equal to, or under, a granted screen path.
- Deleting a group requires explicit confirmation if it has members; members are detached, never deleted.
- User creation is all-or-nothing (snapshot + rollback of affected keys) → backend: one DB transaction.
- Audit actions logged: `user.create`, `login.ok/fail/denied`, `group.create/rename/screens/addUser/removeUser/delete`.

## 2. Reception (`modules/reception`)
- **File number** (`nextFileNumber`): smallest unused positive integer; existing numbers such as `10001` never change or get reused. *Backend: per-tenant counter; "smallest unused" semantics must be kept or an explicit decision recorded.*
- **Visit code** (`nextVisitNo`): global sequence = max existing + 1; legacy records without a code are numbered by creation order. Codes never repeat. (Search treats `05` as `5`.)
- **Queue number**: number of visits on the same reception date + 1.
- A patient is created implicitly on first reception if no patient with the same phone **and** full name exists.
- **Visit billing** (`billing.ts`, tests in `billing.test.mts`), all rounded to 2 decimals:
  `gross = price × qty`, `discount = min(line discount, gross)`, `net = gross − discount`, `vat = net × vat% / 100`, `due = net + vat`.
  Contract split: percent → `patientShare = due × clamp(pct,0,100)/100`; value → `min(due, value)` per line; `contractShare = due − patientShare` always. `remaining = max(0, Σ patientShare − Σ payments)`. Payments are append-only cash entries `{amount, at, by}`.
- Services on a visit are a **snapshot** (name, price, VAT, nature) of the catalogue at add time; open-price services are the only ones whose price can be edited at reception. The contract terms are also snapshotted on the visit (absent ⇒ cash patient, 100%).
- Status flows: clinic `new→received→waiting→withDoctor→completed|cancelled`; surgery `scheduled→arrived→preparing→readyForSurgery→inOperatingRoom→completed→dischargedFromOperations|cancelled`.
- Registration also records `enteredAt`, `registeredBy`, `registeredByUsername`, immutable afterwards.

## 3. HR master rules
- **Employee directory:** ZK code is unique and required; name required; IDs `emp_<time>` made collision-safe. Shift assignments are validated (`validateAssignments`) against shift systems. Legacy single `shiftId` migrates to `shiftAssignments`.
- **Employee cards:** account fields live on the card; cards cannot be deleted (`employeeCardNoDelete.test`); a "basic salary line" is kept in sync with `salaryAmount` (`withBasicSalaryLine`, `syncBasicLineOnLoad`); hourly/minute rates derive from salary × working days × daily hours (`salaryCalc.ts`).
- **Master data:** codes unique (normalised: Arabic digits→Latin, diacritics stripped, أإآ→ا, ى→ي, ة→ه); names unique (areas unique per governorate); cannot delete a governorate with areas, a branch with departments, or a job title used by employees. Auto-codes come from monotonic counters that never reuse a deleted code (`codeSequence.ts`, guarded by Web Locks → backend: DB sequence/row lock).
- **Attendance:** device records de-duplicated by `deviceId|id:<deviceRecordId>` or `deviceId|zkCode|recordTime`; merge never overwrites existing rows or notes; punch type is never guessed (`unknown` stays unknown); `parseAttendanceText` accepts attlog.dat-style lines.

## 4. Leaves, permissions, late, movements
- Leave statuses: `طلب, إلغاء, رفض, موافقة, تمت بالفعل, قيد المراجعة`; `isApproved` = `موافقة` or `تمت بالفعل`. Stored status strings **must not change** (labels are display-only). Balances/days are stored as entered; the store does not recompute them (opening-balance rules in `leaveOpeningBalance.ts`).
- Permission requests: monthly free-hour ledger; hours beyond the free balance are deducted (`permissionCalc.ts`, `permissionLedger.ts`; tests present).
- Late/early-leave deduction: `calcLate` against the employee's current late system, then shift = units × shift value, minutes = (units × hourly rate)/60 (`lateSystemsStore.ts`, `lateDeduction.ts`).
- Movements (additions/deductions) have statuses `طلب, إلغاء, رفض, موافقة, تم بالفعل`; only approved ones enter payroll; each is referenced by id in the payroll line to prevent double counting.
- Official holidays have payroll factors (`officialHolidaysPayroll.test`).

## 5. Advances (`advancesStore.ts`, `advanceRequestsStore.ts`, `advanceRequestPermissions.ts`)
- Installments store only the required amount; `paid`, `remaining` and status (`pending|disbursed|due|closed`) are **always derived** from the append-only payment log. Max 60 installments. `seq` is monotonic and never reused after deletion.
- Advance requests: approval is exclusive to the HR role; approving creates the advance (`requestId` link). Finance link in `advanceRequestFinance.ts`. *Read the source before porting.*

## 6. Worker contracts (`workerContractsStore.ts`, `contractPolicyStore.ts`)
- States `draft→pending→approved→terminated`; "expired" and "renewed" are derived from dates/links.
- Each contract keeps a **snapshot** of the policy (type name, clauses, policy revision) and of employee data; later policy changes are not retroactive.
- Every edit/approve/renew/terminate appends to an operations log together with the pre-change copy; only drafts can be hard-deleted.
- Numbering via `issueContractNumber` from policy-defined format and counter (`clinic.hr.contractNumbers.v1`). *Backend: counter row-locked inside the transaction.*

## 7. Payroll (`payrollCalc.ts`, `payrollSettingsStore.ts`, `payrollItemsStore.ts`, `payrollRunsStore.ts`) — highest-risk logic
- Governing rule: **no invented financial rules**; any missing policy/data becomes a `PayrollIssue` and sets the employee's status `eligible | review | ineligible`, never a silent zero.
- Formulas (from the file header): basic = card `salaryAmount` (single source); monthly day value = salary ÷ calendar days **or** ÷ card monthly work days (policy); absence/leave deduction by basis (monthly: days × day value; hourly: hours × rate; shift: shifts × shift value); late/early = `calcLate` then shift or minute conversion; overtime from attendance = minutes/60 × hourly rate × factor; overtime from movements = approved sum × factor; **net = basic + earnings − deductions**.
- Custom pay items are defined per `payrollItemsStore` (earning/deduction determined by the item's type property, not its name); a snapshot of the item definition is stored in the payroll line.
- Not-configured domains (insurance, tax, advances) are flagged as unavailable, not computed (`NOT_CONFIGURED_LABELS`).
- **Approved runs are immutable snapshots**: no edit/delete API; only the stage moves (`approved→pending_disbursement→disbursed→closed`) with an append-only `history`; one run per (year, month); regular approval requires all employees eligible (`approvalBlockers`); exceptional approval needs a reason + acknowledgement and must carry an explicit manual amount (with source and reason) for anyone without a computable/positive net; "sent for disbursement" ≠ "paid" (recording the actual disbursement is separate: date, method, reference).
- Rounding is `round2` (half-up with epsilon) throughout; totals use `summarizePayroll`.

## 8. Settings-derived rules
- Services catalogue: code unique, VAT %, price nature fixed/open, per-price-category price (absent ⇒ base price); inactive services are hidden from selection.
- Contract (patient-contract) validation: unique case-insensitive name; value ≥ 0; percent ≤ 100.
- Backup/restore: only keys with prefix `clinic.` are included; restore validates shape per key (`demoBackup.hasValidShape`).

## 9. Porting policy
1. For each calculation module, copy the existing test cases as backend unit tests **before** implementation.
2. Prefer sharing the pure TypeScript function between frontend and backend (e.g. a workspace package) over re-implementing it; if re-implemented, add a differential test that runs both on generated inputs.
3. Money is stored as `NUMERIC(14,2)`; rounding functions replicate `round2` exactly; never use floats for persisted money.
