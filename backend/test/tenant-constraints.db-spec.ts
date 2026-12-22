import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import pg from 'pg';
import { addBranch, addUser, provisionTenantDb, tx, withPg, type ProvisionedTenantDb } from './helpers/tenant-env.js';

const rejects = (p: Promise<unknown>, re: RegExp) => assert.rejects(p, re);
const count = async (c: pg.Client, sql: string, params: unknown[] = []) => (await c.query(sql, params)).rows[0].n as number;

describe('tenant constraints and relationships (application role, real PostgreSQL)', () => {
  let T: ProvisionedTenantDb;
  let c: pg.Client;
  let b1: string, b2: string, b3: string;
  before(async () => {
    T = await provisionTenantDb();
    c = new pg.Client({ connectionString: T.appUrl });
    await c.connect();
    b1 = await addBranch(c, 'B1', 'Cairo'); b2 = await addBranch(c, 'B2', 'Giza'); b3 = await addBranch(c, 'B3', 'Alex');
  });
  after(async () => { await c.end(); await T.drop(); });

  it('branches: a tenant can have several branches; code and name are unique after normalisation; no whitespace in codes', async () => {
    assert.equal(await count(c, 'select count(*)::int n from branches'), 3);
    await rejects(addBranch(c, 'B1', 'Other name'), /branches_code_norm_key/);
    await rejects(addBranch(c, 'B9', 'Cairo'), /branches_name_norm_key/);
    await rejects(c.query("INSERT INTO branches (id, code, code_norm, name, name_norm, updated_at) VALUES (gen_random_uuid(), 'A B', 'a b', 'N', 'n', now())"), /branches_code_chk/);
    await rejects(c.query("INSERT INTO branches (id, code, code_norm, name, name_norm, updated_at) VALUES (gen_random_uuid(), 'ZZ', '', 'N2', 'n2', now())"), /branches_code_chk/);
  });

  it('users: unique username (case-insensitive via username_norm), username format, discount range', async () => {
    await tx(c, () => addUser(c, 'Dr.Ali', b1));
    await rejects(tx(c, () => addUser(c, 'dr.ali', b1)), /users_username_norm_key/);
    await rejects(c.query("INSERT INTO users (id, username, username_norm, display_name, password_hash, main_branch_id, updated_at) VALUES (gen_random_uuid(), 'has space', 'has space', 'x', 'h', $1, now())", [b1]), /users_username_chk/);
    await rejects(c.query("INSERT INTO users (id, username, username_norm, display_name, password_hash, main_branch_id, updated_at) VALUES (gen_random_uuid(), 'Mixed', 'wrongnorm', 'x', 'h', $1, now())", [b1]), /users_username_chk/);
    await rejects(tx(c, () => addUser(c, 'greedy', b1, { maxDiscount: 100.01 })), /users_max_discount_chk|out of range|numeric field overflow/);
    await rejects(tx(c, () => addUser(c, 'neg', b1, { maxDiscount: -1 })), /users_max_discount_chk/);
    await tx(c, () => addUser(c, 'maxed', b1, { maxDiscount: 100 }));
    await rejects(c.query("INSERT INTO users (id, username, username_norm, display_name, password_hash, main_branch_id, updated_at) VALUES (gen_random_uuid(), 'nobranch', 'nobranch', 'x', 'h', gen_random_uuid(), now())"), /users_main_branch_id_fkey/);
  });

  it('branch access: single branch, multiple branches and all branches are all representable', async () => {
    const single = await tx(c, () => addUser(c, 'single', b1));
    const multi = await tx(c, () => addUser(c, 'multi', b1, { access: [b1, b2, b3] }));
    const all = await tx(c, () => addUser(c, 'all', b1, { allBranches: true }));
    const n = (id: string) => count(c, 'select count(*)::int n from user_branch_access where user_id = $1', [id]);
    assert.deepEqual([await n(single), await n(multi), await n(all)], [1, 3, 0]);
    assert.equal(await count(c, 'select count(*)::int n from users where id = $1 and all_branches', [all]), 1);
  });

  it('a user must be able to access its main branch unless all_branches is set (enforced at COMMIT)', async () => {
    await rejects(tx(c, () => addUser(c, 'orphan', b1, { access: [] })), /must have access to its main branch/);
    await rejects(tx(c, () => addUser(c, 'wrongbranch', b1, { access: [b2] })), /must have access to its main branch/);
    assert.equal(await count(c, "select count(*)::int n from users where username in ('orphan','wrongbranch')"), 0);
    // write order inside the transaction does not matter
    await tx(c, async () => {
      const id = (await c.query("INSERT INTO users (id, username, username_norm, display_name, password_hash, main_branch_id, updated_at) VALUES (gen_random_uuid(), 'late', 'late', 'x', 'h', $1, now()) RETURNING id", [b2])).rows[0].id;
      await c.query('INSERT INTO user_branch_access (user_id, branch_id) VALUES ($1, $2)', [id, b2]);
    });
    const multi = (await c.query("select id from users where username='multi'")).rows[0].id;
    await rejects(tx(c, () => c.query('DELETE FROM user_branch_access WHERE user_id = $1 AND branch_id = $2', [multi, b1])), /must have access to its main branch/);
    await tx(c, () => c.query('DELETE FROM user_branch_access WHERE user_id = $1 AND branch_id = $2', [multi, b3])); // a non-main branch can be removed
    await rejects(tx(c, () => c.query('UPDATE users SET main_branch_id = $2 WHERE id = $1', [multi, b3])), /must have access to its main branch/);
    await tx(c, () => c.query('UPDATE users SET main_branch_id = $2 WHERE id = $1', [multi, b2])); // b2 is in its access list
    const all = (await c.query("select id from users where username='all'")).rows[0].id;
    await rejects(tx(c, () => c.query('UPDATE users SET all_branches = false WHERE id = $1', [all])), /must have access to its main branch/);
  });

  it('referential integrity: branches in use cannot be deleted; deleting a user removes its links; users with history cannot be deleted', async () => {
    await rejects(c.query('DELETE FROM branches WHERE id = $1', [b1]), /users_main_branch_id_fkey|user_branch_access_branch_id_fkey/);
    const u = await tx(c, () => addUser(c, 'temp', b3));
    await tx(c, async () => {
      await c.query("INSERT INTO sessions (id, user_id, token_hash, expires_at, idle_expires_at) VALUES (gen_random_uuid(), $1, repeat('a', 64), now() + interval '1 day', now() + interval '1 hour')", [u]);
      await c.query("INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES (gen_random_uuid(), $1, repeat('b', 64), now() + interval '1 hour')", [u]);
    });
    await tx(c, () => c.query('DELETE FROM users WHERE id = $1', [u]));
    for (const t of ['user_branch_access', 'sessions', 'password_reset_tokens']) assert.equal(await count(c, `select count(*)::int n from ${t} where user_id = $1`, [u]), 0, t);
    const v = await tx(c, () => addUser(c, 'acted', b3));
    await c.query("INSERT INTO audit_logs (id, actor_user_id, action) VALUES (gen_random_uuid(), $1, 'user.login')", [v]);
    await rejects(tx(c, () => c.query('DELETE FROM users WHERE id = $1', [v])), /audit_logs_actor_user_id_fkey/);
  });

  it('sessions: token hash unique, expiry must be after creation', async () => {
    const u = (await c.query("select id from users where username='single'")).rows[0].id;
    const ins = (hash: string, exp = "now() + interval '1 day'") => c.query(`INSERT INTO sessions (id, user_id, token_hash, expires_at, idle_expires_at) VALUES (gen_random_uuid(), $1, $2, ${exp}, now() + interval '1 hour')`, [u, hash]);
    await ins('c'.repeat(64));
    await rejects(ins('c'.repeat(64)), /sessions_token_hash_key/);
    await rejects(ins('d'.repeat(64), "now() - interval '1 day'"), /sessions_expiry_chk/);
  });

  it('roles and permissions: key format, unique names, cascade from role, restrict on permission/role in use, system roles protected', async () => {
    const perm = async (key: string) => (await c.query('INSERT INTO permissions (id, key) VALUES (gen_random_uuid(), $1) RETURNING id', [key])).rows[0].id as string;
    const pRead = await perm('patients.read');
    const pCreate = await perm('patients.create');
    await perm('payroll.approve');
    for (const bad of ['patients', 'Patients.read', 'patients.', '.read', 'patients read', '1patients.read']) await rejects(perm(bad), /permissions_key_chk/);
    await rejects(perm('patients.read'), /permissions_key_key/);

    const role = async (name: string, system = false) => (await c.query('INSERT INTO roles (id, name, name_norm, is_system, updated_at) VALUES (gen_random_uuid(), $1, $3, $2, now()) RETURNING id', [name, system, name.toLowerCase()])).rows[0].id as string;
    const reception = await role('Reception');
    await rejects(role('RECEPTION'), /roles_name_norm_key/);
    await c.query('INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2), ($1, $3)', [reception, pRead, pCreate]);
    await rejects(c.query('INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2)', [reception, pRead]), /role_permissions_pkey/);
    await c.query("INSERT INTO role_screens (role_id, screen_path) VALUES ($1, '/reception')", [reception]);
    await rejects(c.query("INSERT INTO role_screens (role_id, screen_path) VALUES ($1, 'reception')", [reception]), /role_screens_path_chk/);

    const u = (await c.query("select id from users where username='single'")).rows[0].id;
    await c.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [u, reception]);
    await rejects(c.query('DELETE FROM roles WHERE id = $1', [reception]), /user_roles_role_id_fkey/); // role in use
    await rejects(c.query('DELETE FROM permissions WHERE id = $1', [pRead]), /role_permissions_permission_id_fkey/);
    await c.query('DELETE FROM user_roles WHERE role_id = $1', [reception]);
    await c.query('DELETE FROM roles WHERE id = $1', [reception]);
    assert.equal(await count(c, 'select count(*)::int n from role_permissions where role_id = $1', [reception]), 0); // cascaded
    assert.equal(await count(c, 'select count(*)::int n from role_screens where role_id = $1', [reception]), 0);

    const admin = await role('Administrators', true);
    await rejects(c.query('DELETE FROM roles WHERE id = $1', [admin]), /system role .* cannot be deleted/);
    await rejects(c.query("UPDATE roles SET name = 'X', name_norm = 'x' WHERE id = $1", [admin]), /cannot be renamed/);
    await rejects(c.query('UPDATE roles SET is_system = false WHERE id = $1', [admin]), /cannot be renamed or un-flagged/);
    await c.query("UPDATE roles SET description = 'Full access' WHERE id = $1", [admin]); // other fields remain editable
  });

  it('audit log is append-only for the application role; settings accept JSON and track the editor', async () => {
    const id = (await c.query("INSERT INTO audit_logs (id, action, entity, entity_id, detail) VALUES (gen_random_uuid(), 'branch.create', 'branch', $1, '{\"a\":1}') RETURNING id", [b1])).rows[0].id;
    await rejects(c.query("UPDATE audit_logs SET action = 'x' WHERE id = $1", [id]), /audit_logs is append-only/);
    await rejects(c.query('DELETE FROM audit_logs WHERE id = $1', [id]), /audit_logs is append-only/);
    await rejects(c.query("INSERT INTO audit_logs (id, action) VALUES (gen_random_uuid(), '   ')"), /audit_logs_action_chk/);
    await rejects(c.query('INSERT INTO audit_logs (id, action, branch_id) VALUES (gen_random_uuid(), \'x\', gen_random_uuid())'), /audit_logs_branch_id_fkey/);
    const u = (await c.query("select id from users where username='single'")).rows[0].id;
    await c.query("INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('org.profile', '{\"name\":\"x\"}', $1, now())", [u]);
    await rejects(c.query("INSERT INTO settings (key, value, updated_at) VALUES ('Bad Key', '1', now())"), /settings_key_chk/);
    await rejects(c.query("INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('org.x', '1', gen_random_uuid(), now())"), /settings_updated_by_fkey/);
  });
});

describe('document counters (safe numbering)', () => {
  let T: ProvisionedTenantDb;
  let pool: pg.Pool;
  let branch: string, branch2: string;
  before(async () => {
    T = await provisionTenantDb();
    pool = new pg.Pool({ connectionString: T.appUrl, max: 10 });
    branch = await withPg(T.appUrl, (c) => addBranch(c, 'N1'));
    branch2 = await withPg(T.appUrl, (c) => addBranch(c, 'N2'));
  });
  after(async () => { await pool.end(); await T.drop(); });

  const next = async (key: string, b: string | null = null, q: { query: pg.Pool['query'] } = pool) => Number((await q.query('select next_document_number($1::text, $2::uuid) n', [key, b])).rows[0].n);

  it('issues 1, 2, 3 … per key; branch counters and the global counter are independent', async () => {
    assert.deepEqual([await next('file.number'), await next('file.number'), await next('file.number')], [1, 2, 3]);
    assert.equal(await next('visit.code', branch), 1);
    assert.equal(await next('visit.code', branch), 2);
    assert.equal(await next('visit.code', branch2), 1);
    assert.equal(await next('visit.code'), 1); // global counter for the same key, separate from branch counters
    const rows = await pool.query('select count(*)::int n from document_counters');
    assert.equal(rows.rows[0].n, 4); // file.number, visit.code@B1, visit.code@B2, visit.code(global)
  });

  it('50 concurrent requests on 10 connections produce exactly 1..50 with no duplicates (global and per-branch)', async () => {
    for (const b of [null, branch]) {
      const key = b ? 'invoice.no' : 'contract.no';
      const nums = await Promise.all(Array.from({ length: 50 }, () => next(key, b)));
      assert.equal(new Set(nums).size, 50);
      assert.deepEqual([...nums].sort((x, y) => x - y), Array.from({ length: 50 }, (_, i) => i + 1));
    }
  });

  it('a rolled-back transaction gives its number back (gap-free), a committed one keeps it', async () => {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      assert.equal(await next('adv.seq', null, c), 1);
      await c.query('ROLLBACK');
      assert.equal(await next('adv.seq'), 1);
      await c.query('BEGIN');
      assert.equal(await next('adv.seq', null, c), 2);
      await c.query('COMMIT');
      assert.equal(await next('adv.seq'), 3);
    } finally { c.release(); }
  });

  it('bump_document_counter_to raises a counter for imports but never lowers it', async () => {
    assert.equal(Number((await pool.query("select bump_document_counter_to('file.legacy', 10000) n")).rows[0].n), 10000);
    assert.equal(await next('file.legacy'), 10001);
    assert.equal(Number((await pool.query("select bump_document_counter_to('file.legacy', 5) n")).rows[0].n), 10001);
    assert.equal(await next('file.legacy'), 10002);
  });

  it('rejects malformed counter keys and direct negative values', async () => {
    await assert.rejects(pool.query("select next_document_number('Bad Key', NULL)"), /document_counters_chk/);
    await assert.rejects(pool.query("update document_counters set last_value = -1 where key = 'file.number'"), /document_counters_chk/);
  });
});
