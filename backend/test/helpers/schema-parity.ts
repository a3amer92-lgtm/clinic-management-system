import { readFileSync } from 'node:fs';
import { parseSchema, sqlDefault, sqlType, type SchemaDef } from '../../tools/prisma-schema-parser.js';
import { schemaToSql } from '../../tools/schema-to-sql.js';
import { withClient } from './test-db.js';

/** Prisma's own parsed model of the schema, as embedded in the generated client (internal API, version-pinned). */
export interface RuntimeDataModel {
  models: Record<string, { dbName: string | null; fields: { name: string; kind: string; type: string; dbName?: string | null }[] }>;
}

export interface ParityOptions {
  schemaPath: string;
  runtimeModel: RuntimeDataModel;
  url: string;
  /** Tables that legitimately exist but are not Prisma models (e.g. migration bookkeeping). Format: "schema.table" or "table". */
  ignoreTables?: string[];
  /** Index names that exist in the database on purpose but cannot be expressed in schema.prisma (partial indexes). */
  allowedExtraIndexes?: string[];
}

const ACTION_CODE: Record<string, string> = { Restrict: 'r', Cascade: 'c', SetNull: 'n', NoAction: 'a' };

/**
 * Compares a live database with schema.prisma.
 *  - Table/column NAMES come from Prisma's own runtime data model (authoritative) AND the text parser (must agree).
 *  - Types, nullability, defaults, PK/unique/plain indexes (names + columns), foreign keys (columns, targets, ON DELETE)
 *    and enum values come from the text parser (a stand-in, NOT Prisma's engine).
 * This is NOT `prisma migrate diff`; that check stays Not Verified until the real schema engine is available.
 */
export async function schemaParityProblems(o: ParityOptions): Promise<string[]> {
  const problems: string[] = [];
  const schema: SchemaDef = parseSchema(readFileSync(o.schemaPath, 'utf8'));

  // 1. Prisma-authoritative column names vs parser column names
  const prismaCols = new Map<string, Set<string>>();
  for (const m of Object.values(o.runtimeModel.models)) {
    prismaCols.set(m.dbName!, new Set(m.fields.filter((f) => f.kind !== 'object').map((f) => f.dbName ?? f.name)));
  }
  for (const m of schema.models) {
    const parsed = new Set(m.fields.filter((f) => !f.isRelation).map((f) => f.column));
    const prisma = prismaCols.get(m.table);
    if (!prisma) { problems.push(`table ${m.table}: not in Prisma's runtime model`); continue; }
    for (const c of parsed) if (!prisma.has(c)) problems.push(`${m.table}.${c}: parser has it, Prisma runtime model does not`);
    for (const c of prisma) if (!parsed.has(c)) problems.push(`${m.table}.${c}: Prisma runtime model has it, parser does not`);
  }
  if (prismaCols.size !== schema.models.length) problems.push(`model count differs: Prisma ${prismaCols.size} vs parser ${schema.models.length}`);

  await withClient(o.url, async (c) => {
    const ignore = new Set(o.ignoreTables ?? []);
    // 2. tables + columns
    const colRows = (await c.query(`
      select table_name, column_name, is_nullable, data_type, udt_name, character_maximum_length, numeric_precision, numeric_scale, datetime_precision, column_default
      from information_schema.columns where table_schema = 'public'`)).rows as Record<string, any>[];
    const dbTables = new Map<string, Map<string, Record<string, any>>>();
    for (const r of colRows) {
      if (!dbTables.has(r.table_name)) dbTables.set(r.table_name, new Map());
      dbTables.get(r.table_name)!.set(r.column_name, r);
    }
    for (const t of dbTables.keys()) if (!ignore.has(t) && !schema.models.some((m) => m.table === t)) problems.push(`database has unexpected table ${t}`);
    for (const m of schema.models) {
      const cols = dbTables.get(m.table);
      if (!cols) { problems.push(`missing table ${m.table}`); continue; }
      const expected = m.fields.filter((f) => !f.isRelation);
      for (const f of expected) {
        const r = cols.get(f.column);
        const id = `${m.table}.${f.column}`;
        if (!r) { problems.push(`${id}: column missing in database`); continue; }
        if ((r.is_nullable === 'YES') !== f.optional) problems.push(`${id}: nullable=${r.is_nullable === 'YES'} but schema optional=${f.optional}`);
        const t = sqlType(f, schema.enums);
        let m2: RegExpExecArray | null;
        if (f.type in schema.enums) { if (r.udt_name !== f.type) problems.push(`${id}: enum ${r.udt_name} != ${f.type}`); }
        else if (t === 'UUID') { if (r.data_type !== 'uuid') problems.push(`${id}: type ${r.data_type} != uuid`); }
        else if ((m2 = /^VARCHAR\((\d+)\)$/.exec(t))) { if (r.data_type !== 'character varying' || r.character_maximum_length !== Number(m2[1])) problems.push(`${id}: ${r.data_type}(${r.character_maximum_length}) != ${t}`); }
        else if ((m2 = /^CHAR\((\d+)\)$/.exec(t))) { if (r.data_type !== 'character' || r.character_maximum_length !== Number(m2[1])) problems.push(`${id}: ${r.data_type}(${r.character_maximum_length}) != ${t}`); }
        else if ((m2 = /^TIMESTAMPTZ\((\d+)\)$/.exec(t))) { if (r.data_type !== 'timestamp with time zone' || r.datetime_precision !== Number(m2[1])) problems.push(`${id}: ${r.data_type}(${r.datetime_precision}) != ${t}`); }
        else if ((m2 = /^DECIMAL\((\d+),(\d+)\)$/.exec(t))) { if (r.data_type !== 'numeric' || r.numeric_precision !== Number(m2[1]) || r.numeric_scale !== Number(m2[2])) problems.push(`${id}: numeric(${r.numeric_precision},${r.numeric_scale}) != ${t}`); }
        else {
          const simple: Record<string, string> = { TEXT: 'text', INTEGER: 'integer', BIGINT: 'bigint', BOOLEAN: 'boolean', JSONB: 'jsonb', DATE: 'date', 'TIMESTAMP(3)': 'timestamp without time zone' };
          if (r.data_type !== simple[t]) problems.push(`${id}: type ${r.data_type} != ${t}`);
        }
        const wantsDefault = sqlDefault(f, schema.enums) !== '';
        if (wantsDefault !== (r.column_default !== null)) problems.push(`${id}: default present=${r.column_default !== null}, schema says ${wantsDefault}`);
      }
      const expectedNames = new Set(expected.map((f) => f.column));
      for (const name of cols.keys()) if (!expectedNames.has(name)) problems.push(`${m.table}.${name}: extra column in database`);
    }

    // 3. indexes (primary, unique, plain) by name + columns + uniqueness
    const idxRows = (await c.query(`
      select t.relname as tbl, i.relname as idx, ix.indisunique as uniq, ix.indisprimary as prim, pg_get_expr(ix.indpred, ix.indrelid) as pred,
             array(select a.attname::text from unnest(ix.indkey) with ordinality k(attnum, ord) join pg_attribute a on a.attrelid = t.oid and a.attnum = k.attnum order by k.ord) as cols
      from pg_index ix join pg_class t on t.oid = ix.indrelid join pg_class i on i.oid = ix.indexrelid join pg_namespace n on n.oid = t.relnamespace
      where n.nspname = 'public'`)).rows as { tbl: string; idx: string; uniq: boolean; prim: boolean; pred: string | null; cols: string[] }[];
    const dbIdx = new Map(idxRows.map((r) => [r.idx, r]));
    const expectIdx: { name: string; table: string; cols: string[]; unique: boolean; primary: boolean }[] = [];
    for (const m of schema.models) {
      expectIdx.push({ name: `${m.table}_pkey`, table: m.table, cols: m.pk, unique: true, primary: true });
      for (const u of m.uniques) expectIdx.push({ name: `${m.table}_${u.join('_')}_key`, table: m.table, cols: u, unique: true, primary: false });
      for (const i of m.indexes) expectIdx.push({ name: `${m.table}_${i.join('_')}_idx`, table: m.table, cols: i, unique: false, primary: false });
    }
    for (const e of expectIdx) {
      const r = dbIdx.get(e.name);
      if (!r) { problems.push(`index ${e.name}: missing`); continue; }
      if (r.tbl !== e.table || r.cols.join(',') !== e.cols.join(',') || r.uniq !== e.unique || r.prim !== e.primary || r.pred) problems.push(`index ${e.name}: definition differs (${r.tbl}(${r.cols}) unique=${r.uniq} primary=${r.prim} pred=${r.pred})`);
    }
    const expectedIdxNames = new Set(expectIdx.map((e) => e.name));
    const allowed = new Set(o.allowedExtraIndexes ?? []);
    for (const r of idxRows) if (!ignore.has(r.tbl) && !expectedIdxNames.has(r.idx) && !allowed.has(r.idx)) problems.push(`unexpected index ${r.idx} on ${r.tbl}`);
    for (const a of allowed) if (!dbIdx.has(a)) problems.push(`allowed extra index ${a} not present`);

    // 4. foreign keys
    const fkRows = (await c.query(`
      select con.conname, t.relname as tbl, rt.relname as ref_tbl, con.confdeltype, con.confupdtype,
             array(select a.attname::text from unnest(con.conkey) k join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k) as cols,
             array(select a.attname::text from unnest(con.confkey) k join pg_attribute a on a.attrelid = con.confrelid and a.attnum = k) as ref_cols
      from pg_constraint con join pg_class t on t.oid = con.conrelid join pg_class rt on rt.oid = con.confrelid join pg_namespace n on n.oid = t.relnamespace
      where con.contype = 'f' and n.nspname = 'public'`)).rows as { conname: string; tbl: string; ref_tbl: string; confdeltype: string; confupdtype: string; cols: string[]; ref_cols: string[] }[];
    const dbFk = new Map(fkRows.map((r) => [r.conname, r]));
    const expectedFk = new Set<string>();
    for (const m of schema.models) for (const fk of m.fks) {
      const name = `${m.table}_${fk.column}_fkey`;
      expectedFk.add(name);
      const r = dbFk.get(name);
      if (!r) { problems.push(`foreign key ${name}: missing`); continue; }
      if (r.tbl !== m.table || r.cols.join() !== fk.column || r.ref_tbl !== fk.refTable || r.ref_cols.join() !== fk.refColumn) problems.push(`foreign key ${name}: columns/target differ`);
      if (r.confdeltype !== ACTION_CODE[fk.onDelete]) problems.push(`foreign key ${name}: ON DELETE code ${r.confdeltype} != ${fk.onDelete}`);
      if (r.confupdtype !== 'c') problems.push(`foreign key ${name}: ON UPDATE code ${r.confupdtype} != CASCADE`);
    }
    for (const r of fkRows) if (!expectedFk.has(r.conname) && !ignore.has(r.tbl)) problems.push(`unexpected foreign key ${r.conname}`);

    // 5. enums
    const enumRows = (await c.query(`select t.typname, array_agg(e.enumlabel::text order by e.enumsortorder) as vals from pg_type t join pg_enum e on e.enumtypid = t.oid group by t.typname`)).rows as { typname: string; vals: string[] }[];
    const dbEnums = new Map(enumRows.map((r) => [r.typname, r.vals]));
    for (const [name, vals] of Object.entries(schema.enums)) if ((dbEnums.get(name) ?? []).join() !== vals.join()) problems.push(`enum ${name}: ${dbEnums.get(name)?.join('|')} != ${vals.join('|')}`);
  });
  return problems;
}

/** The generated part of a migration (before the hand-authored marker) must equal the generator's output for schema.prisma. */
export function generatedSectionDiffers(schemaPath: string, migrationSql: string): boolean {
  const gen = schemaToSql(parseSchema(readFileSync(schemaPath, 'utf8'))).trim();
  const cut = migrationSql.search(/^-- -{20,}\n-- Hand-authored additions|^-- >>> HAND-AUTHORED ADDITIONS/m);
  if (cut < 0) throw new Error('migration has no hand-authored marker');
  return migrationSql.slice(0, cut).trim() !== gen;
}
