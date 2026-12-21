import assert from "node:assert/strict";
import { nextFileNumber, nextVisitNo, visitNoOf } from "./numbering.ts";

// محاكاة مطابقة لمنطق ReceptionDataContext باستخدام نفس دوال numbering.ts
function makeStore(seedPatients: any[] = [], seedVisits: any[] = []) {
  const st = { patients: [...seedPatients], visits: [...seedVisits], t: 0 };
  const ensure = (name: string, phone: string) => {
    const ex = st.patients.find((p) => p.phone === phone && p.fullName === name);
    if (ex) return ex;
    const p = { id: `np${++st.t}`, fileNumber: nextFileNumber(st.patients), fullName: name, phone };
    st.patients = [p, ...st.patients]; return p;
  };
  const addVisit = (name: string, phone: string) => {
    const p = ensure(name, phone);
    const v = { id: `v${++st.t}`, patientId: p.id, fileNumber: p.fileNumber, visitCode: nextVisitNo(st.visits), createdAt: new Date(2026, 10, 22, 8, st.t).toISOString() };
    st.visits = [v, ...st.visits]; return { p, v };
  };
  return { st, addVisit };
}
const allUnique = (xs: string[]) => new Set(xs).size === xs.length;

{
  const { st, addVisit } = makeStore();
  const a1 = addVisit("أ", "01000000001"); assert.equal(a1.p.fileNumber, "1"); assert.equal(a1.v.visitCode, "1");
  const a2 = addVisit("أ", "01000000001"); assert.equal(a2.p.fileNumber, "1"); assert.equal(a2.v.visitCode, "2");
  const b1 = addVisit("ب", "01000000002"); assert.equal(b1.p.fileNumber, "2"); assert.equal(b1.v.visitCode, "3");
  const b2 = addVisit("ب", "01000000002"); assert.equal(b2.v.visitCode, "4");
  const a3 = addVisit("أ", "01000000001"); assert.equal(a3.v.visitCode, "5"); assert.equal(a3.p.fileNumber, "1");
  assert.equal(visitNoOf(a1.v, st.visits), "1");   // الزيارة الأولى تبقى 1
  assert.ok(allUnique(st.visits.map((v) => v.visitCode)));
  assert.ok(allUnique(st.patients.map((p) => p.fileNumber)));
  const before = st.visits.length; nextVisitNo(st.visits); assert.equal(st.visits.length, before); // العرض لا ينشئ زيارة
  console.log("✔ تسلسل عام بدون تكرار + ثبات رقم الملف");
}
{
  const seedP = [1,2,3,4,5,6].map((i) => ({ id: `p${i}`, fileNumber: `1000${i}`, fullName: `قديم ${i}`, phone: `0100000010${i}` }));
  const seedV = [1,2,3,4].map((i) => ({ id: `cr${i}`, patientId: `p${i}`, fileNumber: `1000${i}`, createdAt: `2026-11-22T07:0${i}:00` }));
  const { st, addVisit } = makeStore(seedP, seedV);
  assert.deepEqual(seedV.map((v) => visitNoOf(v, st.visits)), ["1","2","3","4"]);
  const n = addVisit("جديد", "01099999999"); assert.equal(n.v.visitCode, "5"); assert.equal(n.p.fileNumber, "1");
  addVisit("قديم 1", "01000000101");
  assert.deepEqual(seedV.map((v) => visitNoOf(v, st.visits)), ["1","2","3","4"]);   // القديمة لا تتغير
  const codes = st.visits.map((v) => visitNoOf(v, st.visits)); assert.ok(allUnique(codes));
  console.log("✔ التوافق مع السجلات القديمة بدون تكرار");
}
{
  const { st, addVisit } = makeStore();
  const r = [addVisit("س","01011111111"), addVisit("س","01011111111"), addVisit("ص","01022222222"), addVisit("ص","01022222222")];
  assert.ok(allUnique(st.visits.map((v) => v.visitCode))); assert.ok(r[0].p.fileNumber !== r[2].p.fileNumber);
  console.log("✔ لا تكرار عند التسجيل المتتالي السريع");
}
