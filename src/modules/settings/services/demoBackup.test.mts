import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyDemoBackup, demoBackupUrl, hasUserData, parseDemoBackup } from "./demoBackup.ts";

const mem = new Map<string, string>();
const storage = {
  get length() { return mem.size; },
  key: (i: number) => [...mem.keys()][i] ?? null,
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};

const text = readFileSync(new URL("../../../../public/demo-backup/clinic-demo-backup.json", import.meta.url), "utf8");
const demo = parseDemoBackup(JSON.parse(text));

// ما تكتبه الشاشات الفارغة لا يُعد بيانات.
mem.set("theme", "dark");
mem.set("clinic.contracts.v1", "[]");
mem.set("clinic.servicesCatalog.v1", JSON.stringify({ services: [], categories: [] }));
assert.equal(hasUserData(storage), false);

applyDemoBackup(demo, storage);
assert.equal(hasUserData(storage), true);
assert.equal(mem.get("theme"), "dark");
for (const [k, v] of Object.entries(demo.data)) assert.deepEqual(JSON.parse(mem.get(k)!), v);

// فشل الكتابة لا يضيّع البيانات الحالية.
const before = new Map(mem);
let writes = 0;
assert.throws(() => applyDemoBackup(demo, { ...storage, get length() { return mem.size; }, setItem: (k, v) => { if (++writes === 3) throw new Error("quota"); mem.set(k, v); } }));
assert.deepEqual(mem, before);

// سلامة النشر: لا كلمات مرور ولا عناوين شبكة داخلية.
assert.doesNotMatch(text, /"(loginPassword|loginUser|nationalId|mobile|bankAccount|email)": "[^"]/);
assert.doesNotMatch(text, /\b(192\.168|10\.\d+|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+/);

assert.throws(() => parseDemoBackup({ ...demo, data: {} }));
assert.throws(() => parseDemoBackup({ ...demo, data: { "clinic.hr.employees.v1": {} } }));
assert.equal(demoBackupUrl("/clinic-management-system/"), "/clinic-management-system/demo-backup/clinic-demo-backup.json");

console.log("demoBackup: all tests passed");
