/**
 * Minimal reader for the subset of Prisma schema syntax used in this repository.
 * It is NOT Prisma's parser: it exists so SQL can be generated and cross-checked while the Prisma schema
 * engine binary is unavailable. Unknown constructs throw instead of being silently skipped.
 */
export interface FieldDef {
  name: string; type: string; optional: boolean; list: boolean; attrs: string; column: string; isRelation: boolean;
}
export interface FkDef { column: string; refTable: string; refColumn: string; onDelete: 'Restrict' | 'Cascade' | 'SetNull' | 'NoAction'; }
export interface ModelDef {
  name: string; table: string; fields: FieldDef[]; pk: string[]; uniques: string[][]; indexes: string[][]; fks: FkDef[];
}
export interface SchemaDef { enums: Record<string, string[]>; models: ModelDef[] }

const mapOf = (attrs: string): string | undefined => /@map\("(\w+)"\)/.exec(attrs)?.[1];

export function parseSchema(text: string): SchemaDef {
  text = text.replace(/\r\n?/g, '\n');
  const enums: Record<string, string[]> = {};
  for (const m of text.matchAll(/^enum (\w+) \{\n([\s\S]*?)\n\}/gm)) {
    enums[m[1]!] = m[2]!.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//'));
  }
  const raw = [...text.matchAll(/^model (\w+) \{\n([\s\S]*?)\n\}/gm)].map((m) => ({ name: m[1]!, body: m[2]! }));
  const tableOf: Record<string, string> = {};
  for (const r of raw) {
    const t = /@@map\("(\w+)"\)/.exec(r.body)?.[1];
    if (!t) throw new Error(`model ${r.name} has no @@map`);
    tableOf[r.name] = t;
  }
  const models: ModelDef[] = raw.map(({ name, body }) => {
    const fields: FieldDef[] = [];
    for (const line0 of body.split('\n')) {
      const line = line0.trim();
      if (!line || line.startsWith('//') || line.startsWith('@@')) continue;
      const m = /^(\w+)\s+(\w+)(\?|\[\])?\s*(.*)$/.exec(line);
      if (!m) throw new Error(`unparsable line in ${name}: ${line}`);
      const [, fname, type, suffix, rest] = m;
      const attrs = rest!.replace(/\s*\/\/.*$/, '');
      fields.push({ name: fname!, type: type!, optional: suffix === '?', list: suffix === '[]', attrs, column: mapOf(attrs) ?? fname!, isRelation: type! in tableOf });
    }
    const colOf = (f: string): string => {
      const fd = fields.find((x) => x.name === f);
      if (!fd) throw new Error(`unknown field ${f} in ${name}`);
      return fd.column;
    };
    const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean).map(colOf);
    const pk = fields.filter((f) => /@id\b/.test(f.attrs)).map((f) => f.column);
    for (const m of body.matchAll(/@@id\(\[([^\]]*)\]\)/g)) pk.push(...list(m[1]!));
    const uniques = fields.filter((f) => /@unique\b/.test(f.attrs)).map((f) => [f.column]);
    for (const m of body.matchAll(/@@unique\(\[([^\]]*)\]\)/g)) uniques.push(list(m[1]!));
    const indexes = [...body.matchAll(/@@index\(\[([^\]]*)\]\)/g)].map((m) => list(m[1]!));
    const fks: FkDef[] = [];
    for (const f of fields.filter((x) => x.isRelation && !x.list)) {
      const rel = /@relation\((?:"\w+",\s*)?fields: \[(\w+)\], references: \[(\w+)\](?:, onDelete: (\w+))?\)/.exec(f.attrs);
      if (!rel) continue;
      const target = models_target(f.type);
      fks.push({ column: colOf(rel[1]!), refTable: tableOf[target]!, refColumn: refColumn(raw, target, rel[2]!), onDelete: (rel[3] as FkDef['onDelete'] | undefined) ?? (fields.find((x) => x.name === rel[1])!.optional ? 'SetNull' : 'Restrict') });
    }
    return { name, table: tableOf[name]!, fields, pk, uniques, indexes, fks };
  });
  return { enums, models };
}
const models_target = (t: string) => t;
function refColumn(raw: { name: string; body: string }[], model: string, field: string): string {
  const body = raw.find((r) => r.name === model)!.body;
  const line = body.split('\n').map((l) => l.trim()).find((l) => l.startsWith(field + ' '))!;
  return mapOf(line) ?? field;
}

export function sqlType(f: FieldDef, enums: Record<string, string[]>): string {
  if (f.type in enums) return `"${f.type}"`;
  const db = /@db\.(\w+)(?:\(([^)]*)\))?/.exec(f.attrs);
  if (db) {
    const [, kind, arg] = db;
    const a = arg?.replace(/\s/g, '');
    switch (kind) {
      case 'Uuid': return 'UUID';
      case 'VarChar': return `VARCHAR(${a})`;
      case 'Char': return `CHAR(${a})`;
      case 'Timestamptz': return `TIMESTAMPTZ(${a})`;
      case 'Decimal': return `DECIMAL(${a})`;
      case 'Date': return 'DATE';
      default: throw new Error(`unsupported native type @db.${kind}`);
    }
  }
  const base: Record<string, string> = { String: 'TEXT', Int: 'INTEGER', BigInt: 'BIGINT', Boolean: 'BOOLEAN', Json: 'JSONB', DateTime: 'TIMESTAMP(3)', Decimal: 'DECIMAL(65,30)' };
  const r = base[f.type];
  if (!r) throw new Error(`unsupported type ${f.type}`);
  return r;
}

export function sqlDefault(f: FieldDef, enums: Record<string, string[]>): string {
  const m = /@default\(((?:[^()]|\([^)]*\))*)\)/.exec(f.attrs);
  if (!m) return '';
  const v = m[1]!.trim();
  if (v === 'now()') return ' DEFAULT CURRENT_TIMESTAMP';
  if (/^uuid\(\d*\)$/.test(v)) return ''; // generated by the client, no database default
  if (/^"(.*)"$/.test(v)) return ` DEFAULT '${v.slice(1, -1).replace(/'/g, "''")}'`;
  if (/^-?\d+(\.\d+)?$/.test(v) || v === 'true' || v === 'false') return ` DEFAULT ${v}`;
  if (f.type in enums && enums[f.type]!.includes(v)) return ` DEFAULT '${v}'`;
  throw new Error(`unsupported default ${v} on ${f.name}`);
}
