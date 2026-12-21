import assert from "node:assert/strict";
const C = await import("./permissionCalc.ts");
const sys = (name: string) => ({ id: "x", name, monthlyCount: 0 });

// رصيد الشهر من اسم النظام (الأنظمة المبدئية)
assert.equal(C.monthlyAllowanceHours(sys("إذن واحد شهرياً لمدة ساعتين")), 2);
assert.equal(C.monthlyAllowanceHours(sys("إذن واحد شهرياً لمدة 4 ساعات")), 4);
assert.equal(C.monthlyAllowanceHours(sys("إذن واحد شهرياً لمدة 6 ساعات")), 6);
assert.equal(C.monthlyAllowanceHours(sys("إذنان شهرياً مدة الإذن ساعة واحدة")), 2);
assert.equal(C.monthlyAllowanceHours(sys("4 أذونات شهرياً مدة الإذن ساعة واحدة")), 4);
assert.equal(C.monthlyAllowanceHours(sys("إذنان شهرياً مدة الإذن ساعتين")), 4);
assert.equal(C.monthlyAllowanceHours(sys("لا يوجد")), 0);
assert.equal(C.monthlyAllowanceHours(sys("نظام مخصص")), null);
assert.equal(C.monthlyAllowanceHours(undefined), null);

// نظام له «عدد ساعات الإذن الواحد» رقمياً: الرصيد = العدد × الساعات (بلا قراءة للاسم)، وتغيّر الاسم لا يغيّره
const hs = (name: string, monthlyCount: number, permissionHours: number) => ({ id: "x", name, monthlyCount, permissionHours });
assert.equal(C.monthlyAllowanceHours(hs("نظام مخصص", 4, 1)), 4);
assert.equal(C.monthlyAllowanceHours(hs("نظام مخصص", 4, 2)), 8);
assert.equal(C.monthlyAllowanceHours(hs("إذن واحد شهرياً لمدة ساعتين", 4, 4)), 16); // القيمة الرقمية تتقدم على الاسم
assert.equal(C.monthlyAllowanceHours(hs("نظام مخصص", 3, 0.5)), 1.5);
assert.equal(C.monthlyAllowanceHours(hs("نظام مخصص", 0, 2)), 0);
// مثال الطلب: إذنان × ساعة + إذن × ساعتين + إذن × 4 ساعات = 8 ساعات
assert.equal(2 * 1 + 1 * 2 + 1 * 4, 8);

// الساعات بين وقتين
assert.equal(C.hoursBetween("18:00", "20:00"), 2);
assert.equal(C.hoursBetween("22:00", "01:30"), 3.5);
assert.equal(C.hoursBetween("10:00", "10:00"), null);
assert.equal(C.hoursBetween("", "10:00"), null);

const rec = (o: Record<string, unknown>) => ({ id: "r", enteredAt: "", enteredBy: "", permissionType: "إذن", permissionDate: "2026-11-05", employeeId: "e1", shift: "", timeFrom: "", timeTo: "", hours: 1, deduction: 0, balanceBefore: 0, balanceAfter: 0, notes: "", status: "تم بالفعل", ...o }) as any;
const base = { type: "إذن", employeeId: "e1", date: "2026-11-20", hours: 2, system: sys("إذنان شهرياً مدة الإذن ساعتين"), hourlyRate: 10, existing: [] as any[] };

// داخل الرصيد: لا خصم
let r: any = C.calcPermission(base); assert.deepEqual([r.balanceBefore, r.balanceAfter, r.deduction], [4, 2, 0]);
// الأذونات السابقة في نفس الشهر تستهلك الرصيد، وأذونات شهر آخر أو موظف آخر أو ملغاة لا تستهلكه
r = C.calcPermission({ ...base, existing: [rec({ hours: 1.5 }), rec({ permissionDate: "2026-10-30", hours: 3 }), rec({ employeeId: "e2", hours: 3 }), rec({ hours: 2, status: "ملغي" }), rec({ permissionType: "مأمورية", hours: 3 })] });
assert.deepEqual([r.balanceBefore, r.balanceAfter, r.deduction], [2.5, 0.5, 0]);
// تجاوز الرصيد: يُخصم الزائد فقط بقيمة الساعة
r = C.calcPermission({ ...base, hours: 3, existing: [rec({ hours: 2.5 })] }); assert.deepEqual([r.balanceBefore, r.balanceAfter, r.deduction, r.excess], [1.5, 0, 15, 1.5]);
// قيمة الساعة غير مسجلة مع وجود زيادة = خطأ، وبلا زيادة لا تُطلب
r = C.calcPermission({ ...base, hours: 5, hourlyRate: null }); assert.equal(r.ok, false);
r = C.calcPermission({ ...base, hours: 1, hourlyRate: null }); assert.equal(r.ok, true);
// بلا نظام: كل الساعات خصم
r = C.calcPermission({ ...base, system: undefined, hours: 2 }); assert.deepEqual([r.balanceBefore, r.balanceAfter, r.deduction], [0, 0, 20]); assert.ok(r.note);
// المأمورية: لا استهلاك ولا خصم
r = C.calcPermission({ ...base, type: "مأمورية", hours: 6 }); assert.deepEqual([r.balanceBefore, r.balanceAfter, r.deduction], [4, 4, 0]);
console.log("permissionCalc ok");
