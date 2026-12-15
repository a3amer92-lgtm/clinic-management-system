import assert from "node:assert/strict";

// تخزين وهمي (مثل بقية اختبارات المشروع)
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: () => null, length: 0,
} as Storage;

const { formatTime12, parseTimeInput, periodOf, sanitizeTimeTyping } = await import("./timeFormat.ts");
const { SHIFT_COLOR_KEYS, ensureShiftColors, nextShiftColor } = await import("./shiftPalette.ts");
const { listShifts, newShiftSystem, saveShifts } = await import("./shiftsStore.ts");
const { shiftTone } = await import("../components/shiftColors.ts");
const { endsNextDay } = await import("./shiftTime.ts");

// ── 1) عرض 12 ساعة والتخزين 24 ساعة ──
assert.equal(formatTime12("18:00"), "06:00 PM");
assert.equal(formatTime12("00:00"), "12:00 AM");
assert.equal(formatTime12("12:00"), "12:00 PM");
assert.equal(formatTime12("09:05"), "09:05 AM");
assert.equal(formatTime12(""), "");

// ── 2) الإدخال اليدوي ──
const ok: [string, string][] = [
  ["06:00 PM", "18:00"], ["6:00pm", "18:00"], ["6:30 AM", "06:30"], ["12:00 AM", "00:00"], ["12:00 PM", "12:00"],
  ["12:30 AM", "00:30"], ["11:59 PM", "23:59"], ["18:00", "18:00"], ["00:30", "00:30"], ["23:45", "23:45"],
  ["6 PM", "18:00"], ["0600 PM", "18:00"], ["630 am", "06:30"], ["٠٦:٠٠ م", "18:00"], ["٠٦:٣٠ ص", "06:30"], ["6:00 P", "18:00"],
];
for (const [inp, out] of ok) assert.equal(parseTimeInput(inp, "AM"), out, inp);
const bad = ["25:00", "13:00 PM", "00:30 AM", "0:30 PM", "12:60", "6:7", "abc", "6:00 XM", "::", "99", "1:2:3"];
for (const b of bad) assert.equal(parseTimeInput(b, "AM"), null, `invalid: ${b}`);
assert.equal(parseTimeInput("", "PM"), "", "فارغ = يوم بلا شيفت");
// بلا AM/PM تُستعمل الفترة الحالية للحقل
assert.equal(parseTimeInput("7:30", "PM"), "19:30");
assert.equal(parseTimeInput("7:30", "AM"), "07:30");
assert.equal(parseTimeInput("12:15", "PM"), "12:15");
assert.equal(parseTimeInput("12:15", "AM"), "00:15");
assert.equal(periodOf("17:00"), "PM");
assert.equal(periodOf("08:00"), "AM");
// تنقية الكتابة: حروف غير مسموحة تُحذف
assert.equal(sanitizeTimeTyping("6x:0@0 pm"), "6:00 PM");
assert.equal(sanitizeTimeTyping("1234567890123"), "123456789");
// الدورة الكاملة: كتابة ← تخزين 24 ساعة ← عرض ← نفس القيمة
for (const [, out] of ok) assert.equal(parseTimeInput(formatTime12(out), "AM"), out);

// شيفت يبدأ مساءً وينتهي صباحاً (إدخال يدوي) ← اليوم التالي تلقائياً؛ وشيفت صباحي ← نفس اليوم
assert.equal(endsNextDay(parseTimeInput("10:00 PM", "AM")!, parseTimeInput("06:00 AM", "AM")!), true);
assert.equal(endsNextDay(parseTimeInput("08:00 AM", "AM")!, parseTimeInput("05:00 PM", "AM")!), false);

// ── 3) الألوان: تلقائية ومستقلة عن الأسماء ──
const a = newShiftSystem("جديد", []);
assert.ok((SHIFT_COLOR_KEYS as readonly string[]).includes(a.color!));
const b = newShiftSystem("جديد", [a]);
assert.notEqual(b.color, a.color, "نظام جديد بلون غير مستخدم");
const c = newShiftSystem("جديد", [a, b]);
assert.equal(new Set([a.color, b.color, c.color]).size, 3);
// بعد استهلاك كل الألوان يعاد استخدام أقلها استخداماً
const many = SHIFT_COLOR_KEYS.map((k) => ({ ...a, id: k, color: k }));
assert.equal(nextShiftColor(many.map((s) => s.color)), SHIFT_COLOR_KEYS[0]);
assert.equal(nextShiftColor([...many.map((s) => s.color), SHIFT_COLOR_KEYS[0]]), SHIFT_COLOR_KEYS[1]);
// نفس الاسم لا يعني نفس اللون
const same = [{ ...a, id: "1", name: "الصباحية", color: undefined }, { ...a, id: "2", name: "الصباحية", color: undefined }];
const colored = ensureShiftColors(same);
assert.notEqual(colored[0].color, colored[1].color);
// اللون الموجود لا يتغير، وغير الملوَّن يأخذ أول لون غير مستخدم
const mixed = ensureShiftColors([{ ...a, id: "1", color: "sky" }, { ...a, id: "2", color: undefined }, { ...a, id: "3", color: undefined }]);
assert.equal(mixed[0].color, "sky");
assert.deepEqual([mixed[1].color, mixed[2].color], ["amber", "emerald"]);
assert.equal(ensureShiftColors(many), many, "لا تغيير = نفس المصفوفة");

// ── 4) المخزن: بيانات قديمة بلا لون تُلوَّن وتُحفظ، والأوقات تبقى كما هي ──
const legacyDays = [0, 1].map((d) => ({ day: d, shiftName: "السهر", checkIn: "22:00", checkOut: "06:00", checkOutNextDay: false, autoOvertime: false, overtimeFactor: 1 }));
mem.set("clinic.hr.shifts.v1", JSON.stringify([
  { id: "x", name: "ليلي", approved: true, autoDirection: false, days: legacyDays },
  { id: "y", name: "ليلي", approved: false, autoDirection: true, days: legacyDays },
]));
const loaded = listShifts();
assert.equal(loaded.length, 2);
assert.notEqual(loaded[0].color, loaded[1].color);
assert.equal(loaded[0].days[0].checkIn, "22:00");
assert.equal(loaded[0].days[0].checkOut, "06:00", "صيغة تخزين الوقت لم تتغير");
assert.equal(loaded[0].days[0].checkOutNextDay, true);
saveShifts(loaded);
const again = listShifts();
assert.deepEqual(again.map((s) => s.color), loaded.map((s) => s.color), "اللون ثابت بين القراءات");
assert.equal(again[1].approved, false);
assert.equal(again[1].autoDirection, true);

// ── 5) النغمة: اللون المخزَّن هو المعتمد في كل الشاشات (لا الاسم) ──
const t1 = shiftTone({ name: "الصباحية", days: [], color: "rose" }, 0);
const t2 = shiftTone({ name: "ليلي", days: [], color: "rose" }, 3);
assert.equal(t1.dot, t2.dot);
assert.ok(t1.row && t1.rowSel);
assert.notEqual(shiftTone({ name: "الصباحية", days: [], color: "sky" }, 0).dot, t1.dot);
// بلا لون محفوظ: السلوك القديم كما هو (صباحي = أزرق)
assert.match(shiftTone({ name: "الصباحية", days: [] }, 0).dot, /blue/);

console.log("shiftUi tests: OK");
