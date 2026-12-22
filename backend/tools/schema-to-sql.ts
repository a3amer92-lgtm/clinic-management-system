import { readFileSync } from 'node:fs';
import { parseSchema, sqlDefault, sqlType, type SchemaDef } from './prisma-schema-parser.js';

const ACTION = { Restrict: 'RESTRICT', Cascade: 'CASCADE', SetNull: 'SET NULL', NoAction: 'NO ACTION' } as const;

/** Prisma-style DDL (enums, tables, unique/plain indexes, foreign keys) for a parsed schema. Same naming as Prisma Migrate. */
export function schemaToSql(schema: SchemaDef): string {
  const out: string[] = [];
  for (const [name, values] of Object.entries(schema.enums)) out.push(`-- CreateEnum\nCREATE TYPE "${name}" AS ENUM (${values.map((v) => `'${v}'`).join(', ')});\n`);
  const uniq: [string, string[]][] = [];
  const idx: [string, string[]][] = [];
  const fks: string[] = [];
  for (const m of schema.models) {
    const cols = m.fields.filter((f) => !f.isRelation).map((f) => `    "${f.column}" ${sqlType(f, schema.enums)}${f.optional ? '' : ' NOT NULL'}${sqlDefault(f, schema.enums)}`);
    cols.push(`    CONSTRAINT "${m.table}_pkey" PRIMARY KEY (${m.pk.map((c) => `"${c}"`).join(', ')})`);
    out.push(`-- CreateTable\nCREATE TABLE "${m.table}" (\n${cols.join(',\n')}\n);\n`);
    for (const u of m.uniques) uniq.push([m.table, u]);
    for (const i of m.indexes) idx.push([m.table, i]);
    for (const fk of m.fks) {
      fks.push(`-- AddForeignKey\nALTER TABLE "${m.table}" ADD CONSTRAINT "${m.table}_${fk.column}_fkey" FOREIGN KEY ("${fk.column}") REFERENCES "${fk.refTable}"("${fk.refColumn}") ON DELETE ${ACTION[fk.onDelete]} ON UPDATE CASCADE;\n`);
    }
  }
  for (const [t, c] of uniq) out.push(`-- CreateIndex\nCREATE UNIQUE INDEX "${t}_${c.join('_')}_key" ON "${t}"(${c.map((x) => `"${x}"`).join(', ')});\n`);
  for (const [t, c] of idx) out.push(`-- CreateIndex\nCREATE INDEX "${t}_${c.join('_')}_idx" ON "${t}"(${c.map((x) => `"${x}"`).join(', ')});\n`);
  out.push(...fks);
  return out.join('\n');
}

export const HANDWRITTEN_MARKER = '-- >>> HAND-AUTHORED ADDITIONS (not generated from schema.prisma) <<<';

// CLI: node dist-test/tools/schema-to-sql.js prisma/tenant/schema.prisma
if (process.argv[1]?.endsWith('schema-to-sql.js') && process.argv[2]) {
  process.stdout.write(schemaToSql(parseSchema(readFileSync(process.argv[2], 'utf8'))));
}
