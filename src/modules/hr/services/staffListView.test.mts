import assert from "node:assert/strict";
import {
  EMPTY_STAFF_FILTERS, STAFF_COLUMNS, buildStaffRow, cellText, columnWidths, compareStaff, currentContractTypes,
  employeesOnLeave, filterStaff, formatSalary, formatStaffDate, hasActiveFilters, parseFlexibleDate, staffPageButtons,
  staffPageWindow, staffStatusOf, visibleColumns,
  type CardLike, type StaffRow,
} from "./staffListView.ts";

const TODAY = "2026-12-20";

// ---------- التواريخ ----------
assert.equal(parseFlexibleDate("2024-03-01"), "2024-03-01");
assert.equal(parseFlexibleDate("2024/3/1"), "2024-03-01");
assert.equal(parseFlexibleDate("01/03/2024"), "2024-03-01");
assert.equal(parseFlexibleDate("1-3-2024"), "2024-03-01");
assert.equal(parseFlexibleDate("٠١/٠٣/٢٠٢٤"), "2024-03-01");
assert.equal(parseFlexibleDate("2024-03-01T10:00:00"), "2024-03-01");
assert.equal(parseFlexibleDate("31/02/2024"), null, "تاريخ غير موجود");
assert.equal(parseFlexibleDate("استقالة"), null);
assert.equal(parseFlexibleDate(""), null);
assert.equal(formatStaffDate("2024-03-01"), "01/03/2024");
assert.equal(formatStaffDate("15/6/2023"), "15/06/2023");
assert.equal(formatStaffDate(""), "—");
assert.equal(formatStaffDate("قريباً"), "قريباً", "نص غير مفهوم يُعرض كما كُتب");

// ---------- الحالة ----------
const st = (active: boolean, workEnd: string, onLeaveToday: boolean) => staffStatusOf({ active, workEnd, onLeaveToday }, TODAY);
assert.equal(st(true, "", false), "active");
assert.equal(st(false, "", false), "suspended");
assert.equal(st(true, "", true), "leave");
assert.equal(st(true, "2026-12-20", false), "left", "تاريخ الانتهاء اليوم = ترك العمل");
assert.equal(st(true, "2026-12-01", true), "left", "ترك العمل أقوى من الإجازة");
assert.equal(st(false, "2026-01-01", false), "left", "ترك العمل أقوى من الإيقاف");
assert.equal(st(true, "2027-01-01", false), "active", "تاريخ انتهاء مستقبلي = ما زال يعمل");
assert.equal(st(true, "نص غير مفهوم", false), "active", "نص غير تاريخي لا يُعتبر ترك عمل");
assert.equal(st(false, "", true), "suspended", "الموقوف لا يصير «إجازة»");
// الموظف في إجازة لا يُحسب تاركاً للعمل ولا موقوفاً
assert.notEqual(st(true, "", true), "left");
assert.notEqual(st(true, "", true), "suspended");

// ---------- العقود ----------
const ct = (employeeId: string, over: Partial<Parameters<typeof currentContractTypes>[0][number]> = {}) => ({
  employeeId, state: "approved", startDate: "2025-01-01", endDate: null as string | null, termination: null as { date: string } | null, typeName: "دائم", ...over,
});
const types = currentContractTypes([
  ct("a"),
  ct("b", { state: "draft" }),
  ct("c", { startDate: "2027-01-01" }),
  ct("d", { endDate: "2026-06-30" }),
  ct("e", { endDate: "2027-06-30", typeName: "مؤقت" }),
  ct("f", { termination: { date: "2026-10-01" } }),
  ct("g", { typeName: "قديم", startDate: "2024-01-01" }), ct("g", { typeName: "الأحدث", startDate: "2026-01-01" }),
  ct("h", { typeName: "  " }),
], TODAY);
assert.equal(types.get("a"), "دائم");
assert.equal(types.has("b"), false, "مسودة");
assert.equal(types.has("c"), false, "لم يبدأ");
assert.equal(types.has("d"), false, "منتهي");
assert.equal(types.get("e"), "مؤقت");
assert.equal(types.has("f"), false, "مُنهى");
assert.equal(types.get("g"), "الأحدث");
assert.equal(types.has("h"), false);

// ---------- الإجازات ----------
const lv = employeesOnLeave([
  { employeeId: "a", from: "2026-12-19", to: "2026-12-21" },
  { employeeId: "b", from: "2026-12-21", to: "2026-12-25" },
  { employeeId: "c", from: "2026-12-01", to: "2026-12-19" },
  { employeeId: "d", from: "2026-12-20", to: "" },
  { employeeId: "e", from: "", to: "" },
], TODAY);
assert.deepEqual([...lv].sort(), ["a", "d"]);

// ---------- بناء الصفوف ----------
const card = (o: Partial<CardLike> = {}): CardLike => ({
  code: "EMP-001", section: "الاستقبال", jobTitle: "موظف استقبال", workStart: "2023-06-15", workEnd: "", active: true,
  insuranceStart: "", insuranceNumber: "", salaryAmount: "12,500.00", ...o,
});
const input = (id: string, name: string, c: CardLike | null, extra = {}) => ({ id, name, zkCode: `zk${id}`, card: c, contractType: "", onLeaveToday: false, ...extra });

const full = buildStaffRow(input("1", "أحمد محمد عامر", card({ insuranceNumber: "123" }), { contractType: "دائم" }), TODAY);
assert.deepEqual([full.code, full.department, full.jobTitle, full.hireDate, full.insurance, full.contractType, full.status, full.salary],
  ["EMP-001", "الاستقبال", "موظف استقبال", "15/06/2023", "insured", "دائم", "active", 12500]);

const noCard = buildStaffRow(input("2", "بلا كارت", null), TODAY);
assert.equal(noCard.code, "zk2", "الكود من كود البصمة إن لم يوجد كارت");
assert.equal(noCard.hasCard, false);
assert.equal(noCard.insurance, "unknown");
assert.equal(noCard.salary, null);
assert.equal(noCard.status, "active");
assert.equal(noCard.hireDate, "—");
assert.equal(cellText(noCard, "salary"), "—");
assert.equal(cellText(noCard, "department"), "—");
assert.equal(cellText(noCard, "contractType"), "—");

assert.equal(buildStaffRow(input("3", "x", card()), TODAY).insurance, "uninsured");
assert.equal(buildStaffRow(input("3", "x", card({ insuranceStart: "2024-01-01" })), TODAY).insurance, "insured");
assert.equal(buildStaffRow(input("4", "x", card({ salaryAmount: "0.00" })), TODAY).salary, null, "راتب صفري = غير مسجَّل");
assert.equal(buildStaffRow(input("4", "x", card({ salaryAmount: "١٥٬٠٠٠" })), TODAY).salary, null, "نص غير رقمي لا يُخمَّن");
assert.equal(buildStaffRow(input("5", "x", card({ code: "  " })), TODAY).code, "zk5", "كود الكارت الفارغ يرجع لكود البصمة");

// ---------- الفلاتر (AND) والتبويبات ----------
const mk = (id: string, name: string, dept: string, job: string, status: StaffRow["status"], code = `EMP-${id}`): StaffRow =>
  ({ id, code, name, nameKey: name, jobTitle: job, department: dept, hireDate: "—", insurance: "unknown", contractType: "", status, salary: null, hasCard: true });
const rows: StaffRow[] = [
  { ...mk("001", "أحمد محمد عامر", "تقنية المعلومات", "مسؤول أنظمة", "active"), nameKey: "احمد محمد عامر" },
  { ...mk("002", "محمد علي حسن", "الاستقبال", "موظف استقبال", "leave"), nameKey: "محمد علي حسن" },
  { ...mk("003", "محمود السيد أحمد", "الحسابات", "محاسب", "suspended"), nameKey: "محمود السيد احمد" },
  { ...mk("004", "سارة محمد إبراهيم", "التمريض", "ممرض", "left"), nameKey: "سارة محمد ابراهيم" },
  { ...mk("005", "علي محمود عبد الله", "الاستقبال", "موظف استقبال", "active"), nameKey: "علي محمود عبد الله" },
];
const ids = (l: StaffRow[]) => l.map((r) => r.id);
assert.equal(filterStaff(rows, EMPTY_STAFF_FILTERS).length, 5);
assert.deepEqual(ids(filterStaff(rows, { ...EMPTY_STAFF_FILTERS, code: "emp-00" })), ["001", "002", "003", "004", "005"], "بحث جزئي بالكود بلا حساسية للحالة");
assert.deepEqual(ids(filterStaff(rows, { ...EMPTY_STAFF_FILTERS, code: "003" })), ["003"]);
assert.deepEqual(ids(filterStaff(rows, { ...EMPTY_STAFF_FILTERS, name: "محمد" })), ["001", "002", "004"], "بحث جزئي بالاسم");
assert.deepEqual(ids(filterStaff(rows, { ...EMPTY_STAFF_FILTERS, name: "احمد" })), ["001", "003"], "تطبيع الهمزة: احمد = أحمد");
assert.deepEqual(ids(filterStaff(rows, { ...EMPTY_STAFF_FILTERS, department: "الاستقبال" })), ["002", "005"]);
assert.deepEqual(ids(filterStaff(rows, { ...EMPTY_STAFF_FILTERS, department: "الاستقبال", name: "محمود" })), ["005"], "AND بين الفلاتر");
assert.deepEqual(ids(filterStaff(rows, { code: "emp", name: "محمد", department: "الاستقبال", jobTitle: "موظف استقبال" })), ["002"]);
assert.deepEqual(ids(filterStaff(rows, { ...EMPTY_STAFF_FILTERS, department: "الاستقبال", jobTitle: "محاسب" })), [], "AND يعطي لا شيء");
assert.equal(hasActiveFilters(EMPTY_STAFF_FILTERS), false);
assert.equal(hasActiveFilters({ ...EMPTY_STAFF_FILTERS, code: " " }), false);
assert.equal(hasActiveFilters({ ...EMPTY_STAFF_FILTERS, jobTitle: "محاسب" }), true);


// ---------- الترتيب ----------
assert.deepEqual([mk("x", "ب", "", "", "active", "EMP-10"), mk("y", "أ", "", "", "active", "EMP-2")].sort(compareStaff).map((r) => r.code), ["EMP-2", "EMP-10"]);

// ---------- الأعمدة ----------
assert.deepEqual(STAFF_COLUMNS.map((c) => c.label), ["الكود", "الاسم", "المسمى الوظيفي", "القسم", "تاريخ التعيين", "التأمين", "نوع التعاقد", "الحالة", "الراتب"], "الترتيب المطلوب تماماً");
assert.equal(visibleColumns(true).length, 9);
assert.equal(visibleColumns(false).length, 8);
assert.equal(visibleColumns(false).some((c) => c.id === "salary"), false, "إخفاء الراتب يحذف العمود كاملاً");
for (const show of [true, false]) {
  const w = columnWidths(show);
  assert.ok(Math.abs(w.reduce((a, c) => a + c.percent, 0) - 100) < 0.6, `مجموع العروض ≈ 100% (الراتب ${show})`);
}
assert.ok(columnWidths(false)[1].percent > columnWidths(true)[1].percent, "الأعمدة المتبقية تتسع عند إخفاء الراتب");

// ---------- الراتب ----------
assert.equal(formatSalary(15000), "15,000");
assert.equal(formatSalary(12500.5), "12,500.5");
assert.equal(formatSalary(1234.567), "1,234.57");
assert.equal(formatSalary(null), "—");

// ---------- الترقيم ----------
assert.deepEqual(staffPageWindow(125, 1, 10), { page: 1, pages: 13, start: 0, end: 10 });
assert.deepEqual(staffPageWindow(125, 13, 10), { page: 13, pages: 13, start: 120, end: 125 });
assert.deepEqual(staffPageWindow(125, 99, 10), { page: 13, pages: 13, start: 120, end: 125 }, "صفحة خارج المدى تُقيَّد");
assert.deepEqual(staffPageWindow(0, 1, 10), { page: 1, pages: 1, start: 0, end: 0 });
assert.deepEqual(staffPageButtons(1, 3), [1, 2, 3]);
assert.deepEqual(staffPageButtons(1, 13), [1, 2, null, 13]);
assert.deepEqual(staffPageButtons(7, 13), [1, null, 6, 7, 8, null, 13]);

console.log("staffListView: OK");
