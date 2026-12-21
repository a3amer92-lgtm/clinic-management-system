import assert from "node:assert/strict";
import { entryDateOf, formatEntryDateTime, registeredByOf } from "./registration.ts";

// تنسيق التاريخ والوقت (توقيت محلي، 12 ساعة)
assert.equal(formatEntryDateTime(new Date(2026, 10, 22, 22, 35).toISOString()), "2026/11/22 - 10:35 PM");
assert.equal(formatEntryDateTime(new Date(2026, 10, 3, 0, 5).toISOString()), "2026/11/03 - 12:05 AM");
assert.equal(formatEntryDateTime(new Date(2026, 10, 3, 12, 0).toISOString()), "2026/11/03 - 12:00 PM");
assert.equal(formatEntryDateTime("bad"), "");

// محاكاة ختم السجل كما في addClinicReception (enteredAt + registeredBy من المستخدم الحالي لحظة التسجيل)
let clock = new Date(2026, 10, 22, 10, 0);
const store: any[] = [];
const register = (patient: string, user: { name: string; username: string }) => {
  const enteredAt = clock.toISOString();
  const r = { id: `r${store.length + 1}`, patient, receptionDate: "2026-11-22", receptionTime: "10:00", createdAt: enteredAt,
    enteredAt, registeredBy: user.name, registeredByUsername: user.username, status: "new" };
  store.unshift(r); clock = new Date(clock.getTime() + 15 * 60_000); return r;
};
const A = { name: "مدير النظام", username: "admin" }, B = { name: "موظفة الاستقبال", username: "rec2" };

const v1 = register("مريض 1", A);                        // 1) مريض جديد
assert.equal(entryDateOf(v1), "2026/11/22 - 10:00 AM"); assert.equal(registeredByOf(v1), "مدير النظام");
const snap = JSON.stringify(v1);
store.forEach((r) => { r.status = "waiting"; });          // 2) تعديل الحالة/فتح الملف لا يغيّر القيم
assert.equal(entryDateOf(v1), "2026/11/22 - 10:00 AM"); assert.equal(registeredByOf(v1), "مدير النظام");
assert.equal(JSON.parse(snap).enteredAt, v1.enteredAt);
const v2 = register("مريض 1", A);                        // 3) زيارة جديدة لنفس المريض = وقت جديد
assert.notEqual(v2.enteredAt, v1.enteredAt); assert.equal(entryDateOf(v2), "2026/11/22 - 10:15 AM");
const v3 = register("مريض 1", B);                        // 4) مستخدم آخر
assert.equal(registeredByOf(v3), "موظفة الاستقبال"); assert.equal(registeredByOf(v1), "مدير النظام"); assert.equal(registeredByOf(v2), "مدير النظام");
// 5) سجل قديم بلا بيانات تسجيل: يُعرض تاريخه الأصلي بدون أخطاء، والمستخدم «—»
const legacy = { receptionDate: "2026-11-22", receptionTime: "09:00" } as any;
assert.equal(entryDateOf(legacy), "2026/11/22 - 09:00 AM"); assert.equal(registeredByOf(legacy), "—");
console.log("✔ جميع اختبارات تاريخ الدخول والمستخدم المسجل نجحت");
