# DATABASE_SCHEMA.md  *(proposed; derived from the actual frontend entities — will be finalised as Prisma schema in Phases 3–4 and re-checked in 11–13)*

Legend: PK = primary key, FK = foreign key, UQ = unique, `★` = snapshot/immutable after creation. Columns listed are the ones that carry rules; routine columns (`created_at`, `updated_at`) are omitted.

# A. Platform database

> **Implemented in Phase 3** as `backend/prisma/platform/schema.prisma` + migration `20261221000000_init`. Differences from the proposal below: added `platform_sessions`; `subscription_plans` has no `plan_id` self reference; audit FKs are RESTRICT; partial unique indexes, CHECK constraints and append-only triggers are in the migration SQL.
> **Added in Phase 5** (migration `20261222000000_tenant_provisioning`): owner credential columns on `tenant_database_connections`, progress and locking columns on `tenant_provisioning_jobs`, table `tenant_provisioning_events`, and a CHECK that live tenants have `provisioned_at`. `schema.prisma` and the migrations are authoritative.

| Table | Key columns / constraints |
|---|---|
| `tenants` | id PK; `slug` UQ (login "organisation code"); `name`; `status` enum(`provisioning`,`trial`,`active`,`grace`,`suspended`,`expired`,`failed`); `country`, `timezone`, `locale`; `owner_email`; `provisioned_at`; `schema_version` |
| `tenant_database_connections` | id; `tenant_id` FK UQ; `host`, `port`, `database_name` UQ, `db_user`, `password_enc` (encrypted, key outside DB), `pool_max` |
| `subscription_plans` | id; `code` UQ; `name`; `interval` enum(month,year); `price` numeric(14,2); `currency`; `trial_days`; `max_users`; `max_branches`; `is_active` |
| `plan_features` | `plan_id` FK; `feature_key` (e.g. `hr`, `payroll`, `inventory`, `cashier`, `lab`); `limit_value` nullable; UQ(plan_id, feature_key) |
| `subscriptions` | id; `tenant_id` FK; `plan_id` FK; `status`; `period_start`, `period_end`; `trial_ends_at`; `grace_ends_at`; `cancel_at_period_end`; `pending_plan_id` (downgrade at renewal); partial UQ one live subscription per tenant |
| `subscription_events` | id; `subscription_id` FK; `type` (created, trial_started, activated, renewed, upgraded, downgraded, past_due, suspended, expired, cancelled); `payload jsonb`; append-only |
| `subscription_invoices` | id; `subscription_id`; `number` UQ; `amount`, `currency`; `period_start/end`; `status`(draft,open,paid,void) |
| `subscription_payments` | id; `invoice_id` FK; `provider`; `provider_ref` UQ(provider, provider_ref); `amount`; `status`; `paid_at`; idempotency key |
| `platform_users` / `platform_roles` / `platform_permissions` (+ join tables) | platform admins, separate from tenant users; own login; Argon2id; MFA planned |
| `tenant_provisioning_jobs` | id; `tenant_id`; `state` (see architecture); `attempt`; `last_error` (sanitised); `started_at`, `finished_at`; UQ(tenant_id) where state not terminal |
| `platform_audit_logs` | id; `actor_id`; `action`; `tenant_id` nullable; `detail jsonb`; append-only |

# B. Tenant database

## B1. Identity, access, organisation

> **Implemented in Phase 4** (see `TENANT_DATABASE_DESIGN.md`): `branches, users, user_branch_access, roles, permissions, role_permissions, user_roles, role_screens, sessions, password_reset_tokens, audit_logs, settings, document_counters`. Differences from the proposal: no `departments/job_titles/units/rooms/governorates/areas/nationalities` (organisation master data arrive with their consumers, Phase 10–12); `users.main_branch_id` is NOT NULL; `role_screens` and `is_system` added; counters are keyed by `(key, branch_id)` with a global partial index.
| Table | Notes |
|---|---|
| `branches` | id; `code` UQ; `name`; `active`. (from `clinic.org.branches.v1` / master "branches") |
| `departments` | `code_norm` UQ, `name_norm` UQ; `branch_id` FK; `active` |
| `job_titles`, `units`, `rooms`, `governorates`, `areas`(FK governorate; UQ(governorate_id,name_norm)), `nationalities` | code/name uniqueness on normalised columns; deletion blocked while referenced (FK `RESTRICT`) |
| `users` | id; `username_norm` UQ; `password_hash`; `employee_id` FK nullable UQ; `role_label`; `max_discount numeric(5,2) CHECK 0..100`; `main_branch_id` FK; `all_branches bool`; `login_allowed bool`; `active bool`; `last_login_at`; `failed_attempts`, `locked_until`; `must_change_password` |
| `user_branch_access` | `user_id`, `branch_id`; PK both; CHECK main branch ∈ access unless `all_branches` (enforced in service + constraint trigger) |
| `roles` | = today's permission groups; `name_norm` UQ |
| `permissions` | catalogue of keys `<resource>.<action>` (seeded; includes `patients.read/create/update/delete`, `appointments.*`, `payroll.read/create/approve`, `advances.approve`, …) |
| `role_permissions`, `user_roles` | join tables; effective permissions = union |
| `role_screens` | optional bridge keeping today's screen-path grants so the existing sidebar/route guard keeps working during migration |
| `sessions` | id; `user_id`; `token_hash` UQ; `expires_at`, `idle_expires_at`; `ip`, `user_agent`; `revoked_at` |
| `password_reset_tokens` | `token_hash`; `expires_at`; `used_at` |
| `audit_logs` | id; `at`; `actor_user_id`; `action`; `entity`, `entity_id`; `branch_id`; `detail jsonb`; append-only (REVOKE UPDATE/DELETE) |
| `settings` | `key` UQ; `value jsonb`; used for org/system/printing/working-hours/appointment settings |
| `document_counters` | `key`, `branch_id`; PK both; `last_value bigint` |

## B2. Reception, patients, services, finance of visits
| Table | Notes |
|---|---|
| `patients` | id; `file_number` UQ; `full_name`; `phone`; `national_id` (indexed, not unique — frontend allows blank); `gender`; plus optional demographics from reception form (`whatsapp`, `dob`, `religion`, `nationality_id`, `governorate_id`, `area_id`, `address`); `branch_id` (registration branch) |
| `doctors` | id; `name`; `specialty`; `employee_id` FK nullable; `active` |
| `visit_types`, `price_categories`, `patient_contracts` (name UQ ci; `share_type` percent\|value; `share_value`; CHECK ranges) |
| `medical_services` | `code` UQ; `name`; `specialty`; `category`; `base_price`; `vat_pct`; `price_nature` fixed\|open; `is_consultation`; `egs_code`; `active`; `service_category_prices(service_id, price_category_id, price)` |
| `appointments` | patient FK nullable (walk-in name/phone retained); `doctor_id`; `date`, `time`; `visit_type_id`; `branch_id`; `status`; UQ(doctor_id, date, time) where active (only if the existing UI enforces it — **to confirm in Phase 11**) |
| `visits` (clinic receptions) | id; `visit_code` (UQ); `queue_no` + `reception_date` UQ(branch_id, reception_date, queue_no); `patient_id`; `doctor_id`; `status` enum; `contract_terms ★ jsonb`; `price_category_id`; `invoice_no`, `invoice_date`; `entered_at ★`, `registered_by ★`; `branch_id` |
| `visit_service_lines` | `visit_id`; `service_id`; snapshot ★ `code,name,price,vat_pct,price_nature`; `qty`; `discount`; CHECK `qty>0`, `discount>=0` |
| `visit_payments` | append-only; `visit_id`; `amount > 0`; `at`; `by_user_id`; `method` (only cash today) |
| `surgery_receptions` | per the existing 8-state enum; branch-scoped |

## B3. HR
| Table | Notes |
|---|---|
| `employees` | id; `zk_code` UQ; `name`; `classification`; `is_doctor`; `branch_id`; `active`; hire/leave dates; personal and job fields from the card (`mobile`, `national_id`, `birth_date`, `qualification`, `address`, `job_title_id`, `department_id`, `unit_id`, `direct_manager_id`, insurance fields…). **Cards cannot be deleted** → FK `RESTRICT`, deactivate only |
| `employee_salary_terms` | `employee_id` PK/FK; `salary_system_id`; `basis`; `salary_amount`; `hourly_rate`; `shift_values/rates`; `monthly_work_days`; `daily_work_hours`; factors; balances (`normal_leave_balance`, `forced_leave_balance`, `sick_days`) |
| `employee_card_lines`, `employee_item_values` | the dynamic `lines`/`itemValues` of the card (basic-salary line synchronised with `salary_amount`) |
| `employee_profiles`, `hiring_document_types`, `employee_documents` | files stored outside DB; metadata only |
| `shift_systems`, `shift_system_days` (day 0=Sat…6=Fri; `check_in`, `check_out`, `checkout_next_day` derived), `employee_shift_assignments(employee_id, shift_id, days int[])` |
| `attendance_devices`, `attendance_records` | UQ(`dedupe_key`); `employee_id` nullable (unmatched codes kept); `punch` enum(in,out,unknown); `punch_raw`; `note`; **no `is_demo` rows in production** |
| `leave_types`, `leave_systems`, `leave_requests` | status stored as the exact Arabic strings (check constraint list); `days`, `balance_before/after` stored as entered |
| `permission_systems`, `permission_requests` | monthly ledger derived |
| `late_systems`, `late_system_rules` |
| `official_holidays` (+ payroll factors) |
| `movement_types`, `payroll_movements` | status check list; `employee_id`, `type`, `event_date`, `unit`, `unit_type`, `amount` |
| `advances`, `advance_installments`(≤60 per advance), `advance_payments` (append-only), `advance_requests` | derived status in a view/function, not a column; `seq` from counter |
| `contract_policies`, `worker_contracts` (`contract_number` UQ; snapshot columns ★; `revision`), `worker_contract_events` (append-only, stores previous copy) |
| `salary_systems`, `payroll_settings` (versioned), `payroll_item_defs` |
| `payroll_runs` | `year`, `month` UQ; `stage` enum; `approval_type`; `approval jsonb ★`; `settings_snapshot jsonb ★`; `totals jsonb ★`; `sent_*`, `disbursement_*`, `closed_*`; trigger-protected |
| `payroll_run_employees` | `run_id`; `employee_id`; `calc jsonb ★` (full `EmployeePayroll` snapshot); `net numeric` |
| `payroll_run_events` | append-only history |

## B4. Phase 13 domains (no existing logic — designed only when requirements are supplied)
`inventory_*` (items, categories, units, suppliers, stock by branch, movements, stocktakes), `cashier_*` (vaults, shifts, receipts, payments, expenses, revenues, transfers, journal entries), `crm_*`, `lab_*`, `operations_*`. Not designed here to avoid inventing requirements (audit risk R7).

## Open schema questions
Q-DB1 file-number semantics (reuse vs monotonic); Q-DB2 whether appointments forbid double-booking; Q-DB3 whether `national_id` must be unique; Q-DB4 legacy status strings kept as-is vs mapped to enums (default: keep exact strings for backward compatibility with imports).
