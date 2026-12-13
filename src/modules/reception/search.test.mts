import assert from "node:assert/strict";
import { findVisitsByCode, nextVisitNo, visitNoOf } from "./numbering.ts";

const visits: any[] = [];
const add = (patientId: string, name: string) => {
  const v = { id: `v${visits.length + 1}`, patientId, patientName: name, visitCode: nextVisitNo(visits), createdAt: new Date(2026, 10, 22, 8, visits.length).toISOString() };
  visits.unshift(v); return v;
};
const a1 = add("pA", "مريض أ"), a2 = add("pA", "مريض أ"), b1 = add("pB", "مريض ب"), a3 = add("pA", "مريض أ");

// كود الزيارة يفتح الزيارة المحددة وليس أي زيارة للمريض
assert.deepEqual(findVisitsByCode("2", visits).map((v) => v.id), [a2.id]);
assert.deepEqual(findVisitsByCode("3", visits).map((v) => v.id), [b1.id]);
assert.equal(findVisitsByCode("4", visits)[0].patientId, "pA");
assert.equal(findVisitsByCode("4", visits)[0].id, a3.id);
// صفر بادئ، وكود غير موجود، ومدخل فارغ
assert.deepEqual(findVisitsByCode("003", visits).map((v) => v.id), [b1.id]);
assert.deepEqual(findVisitsByCode("99", visits), []);
assert.deepEqual(findVisitsByCode("", visits), []);
// زيارتان لنفس المريض: كل واحدة بكودها المستقل
assert.notEqual(visitNoOf(a1, visits), visitNoOf(a2, visits));
assert.equal(findVisitsByCode(visitNoOf(a1, visits), visits)[0].id, a1.id);
// سجل قديم بلا كود يُعثر عليه بترتيبه المحسوب
const legacy: any[] = [{ id: "L1", createdAt: "2026-11-22T07:00:00" }, { id: "L2", createdAt: "2026-11-22T07:05:00" }];
assert.equal(findVisitsByCode("2", legacy)[0].id, "L2");
console.log("✔ اختبارات البحث بكود الزيارة نجحت");
