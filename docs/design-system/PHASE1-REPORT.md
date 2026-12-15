# تقرير المرحلة الأولى — تحليل Design System

## 1) هيكل التصميم الحالي
| البند | النتيجة |
|---|---|
| الواجهة | React 19 + TypeScript + Vite 8، Router v7، Recharts، lucide-react، PWA |
| التنسيق | Tailwind CSS v4 (`@tailwindcss/postcss`) + ملفا CSS محليان |
| ملفات CSS | `src/index.css` (عام) • `reception/pages/clinicReception.css` (≈42KB) • `hr/pages/EmployeeCardPage.css` |
| الخطوط | IBM Plex Sans + IBM Plex Sans Arabic، الاتجاه RTL على `<html>` |
| الألوان | أساسي `#2554C7` عبر `--color-primary-50..950` في `@theme` + رمادي Slate |
| الوضع الليلي | كلاس `.dark` + قواعد `!important` عامة في `index.css` |
| مكونات مشتركة | `src/shared/ui`: Button, Input, Select, Textarea, Card, Modal, SearchableSelect, Badge, Toolbar, ThemeToggle |
| تنقل ونوافذ | `shared/components` (Header, TopNav, Sidebar, CascadingMenu, MobileNavDrawer, WindowsMenu) + `shared/windows` |
| توكنز قائمة | كتلة `--font-size-*` في `index.css` (14px لمعظم العناصر) + `--text-xs: 13px` |
| Responsive | بادئات Tailwind الافتراضية + قيم مخصّصة |

## 2) المشكلات والاختلافات
**أ) الخطوط**
- ملف `index.css` يعرّف 14px للجداول والحقول، بينما شاشة الشيفتات تتجاوزه بـ `text-[13px]` و`text-[11px]`. نصوص `text-[11px]` وحدها 37 استخداماً، و`text-[10px]` 3 استخدامات.
- `clinicReception.css` يستخدم أحجاماً نصفية (12.5px و14.5px و10.5px) وأحجاماً 26/32px لا مقابل لها في بقية النظام.
- أكثر الملفات استخداماً لأحجام px حرة: AttendanceMovementsReportPage (7) • AttendanceDetailsPage (7) • EmployeesListPage (6) • ShiftsPage (4) • TopNav (3).

**ب) رؤوس الجداول (3+ أنماط)**
- الشيفتات: خلفية slate-50، نص 11px رمادي.
- `ledgerStyles.thClass` (الخصومات/الإجازات): خلفية `blue-900` ونص أبيض غامق `py-3`.
- نمط عام `py-2 font-semibold` (34 استخداماً) و`px-3 py-2.5` (10) و`px-2 py-1.5 font-bold` (4).
- ارتفاع الصف: 36px في الشيفتات، وحشو `py-2.5` (≈41px) في ledger، و`py-1` في EmployeesListPage.

**ج) الحقول والأزرار**
- Button الافتراضي 40px (sm 32 / lg 48)، وInput/Select الافتراضي 40px، بينما حقول HR ledger 36px وحقول الجداول 28px.
- `clinicReception.css` يستخدم ارتفاعات 28 / 30 / 34 / 36 / 40 / 46px.
- Toolbar: زر 32px مع نص يظهر فقط عند ≥1500px.

**د) الاستدارة والحشو**
- `rounded-xl` (140) و`rounded-lg` (63) و`rounded-2xl` (63) و`rounded-md` (14) — الأزرار والحقول 12px بينما حقول ledger 8px والكروت 16px والجداول 12px.
- حشو Card الافتراضي 20px (`p-5`) بينما الاستخدام الفعلي الأكثر `p-4` (39) و`p-3` (15).
- فجوات: `gap-2` (132) و`gap-3` (90) و`gap-4` (54) و`gap-1.5` (40) — لا مقياس واضح.

**هـ) أنظمة موازية**
- `clinicReception.css` له متغيراته الخاصة (`--blue --ink --line --bg --muted --danger …`) ونسخة داكنة مستقلة؛ لونه الأساسي نفس `#2554C7` لكنه معرَّف مرة ثانية.
- `EmployeeCardPage.css` ملف مستقل لشاشة بطاقة الموظف.
- مكوّنان مكرّران: `Modal` (`shared/ui` و`reception/components`) و`SearchableSelect` (`shared/ui` و`reports/components`).
- مجلد `_deprecated/reception` ما زال داخل `src` ويحوي عناوين وجداول بتنسيقات قديمة.

**و) Responsive**
- نقاط كسر مخصّصة خارج Tailwind: 900 / 1100 / 1439 / 1500 / 1679 / 2200px (CSS وTailwind معاً)، وقواعد `max-height` (800 / 1100) في شاشة الاستقبال.
- `WelcomePage` تعتمد `clamp` مع `dvh`/`vw` لأحجام الصور والفجوات؛ و`clinicReception.css` يستخدم `clamp` لارتفاع اللوحات. لا يوجد `transform: scale` أو `zoom` في المشروع.

**ز) أخرى**
- `index.html` يضبط `theme-color` على `#0f766e` (أخضر) ولا يطابق اللون الأساسي.
- القيم الحالية لا تضمن أن 1920px تعطي نفس مقاسات الشاشات الأصغر في الشاشات التي تستعمل `min-[1500px]` لتغيير ظهور النص.

## 3) ما تم إنشاؤه / تعديله
| الملف | الحالة |
|---|---|
| `src/styles/design-tokens.css` | **جديد** — كل التوكنز (`--ui-*`) |
| `src/index.css` | **تعديل سطر واحد**: `@import "./styles/design-tokens.css";` |
| `docs/design-system/DESIGN-SYSTEM.md` | جديد — المقاسات وطريقة الاستخدام |
| `docs/design-system/PHASE1-REPORT.md` | جديد — هذا التقرير |

لم يُعدَّل أي مكوّن أو شاشة أو CSS آخر، ولم تُحذف أي قيمة قديمة.

## 4) التحقق
- `tsc -b` بلا أخطاء • `vite build` ينجح • `npm test`: 16/16 • `oxlint`: 0 أخطاء (47 تحذيراً كانت موجودة مسبقاً).
- مقارنة CSS الناتج قبل/بعد: الفرق الوحيد متغيرات `--ui-*` الجديدة (لا قاعدة تنسيق ولا قيمة قديمة تغيّرت) → لا تغيّر بصري.
- لم أشغّل المتصفح لمقارنة لقطات الشاشة.
- التداخل المقصود: التوكنز القديمة `--font-size-*` في `index.css` باقية لأن قيمها (14px) تختلف عن القيم المرجعية (13/12px)، وتغييرها الآن سيغيّر كل الشاشات. تُحوَّل إلى مرادفات للتوكنز الجديدة في المرحلة 2 وتُحذف بعد الترحيل.

## 5) شاشات المرحلة الثانية (مقترحة بالأولوية)
1. **المكوّنات المشتركة**: Button, Input, Select, Textarea, Card, Modal (+ دمج النسخة المكررة في reception), SearchableSelect (+ المكرر في reports), Badge, Toolbar.
2. **التنقل**: Header, TopNav, Sidebar, CascadingMenu, MobileNavDrawer, WindowsMenu.
3. **HR**: ShiftsPage (المرجع — ربط بالتوكنز فقط), EmployeesListPage, DeductionsAdditionsPage, LeavesPage, LeaveSystemsPage, PermissionSystemsPage, EmployeeAttendancePage, AttendanceDetailsPage, EmployeeProfilePage (+ ProfileTabs/ProfileUi), EmployeeCardPage (+CSS), AddEmployeePage، والنوافذ: BulkShiftModal, CopyScheduleModal, LeaveFormDialog, MovementFormDialog, MovementTypesDialog, RowContextMenu, ledgerStyles.
4. **الاستقبال**: ClinicReceptionPage + `clinicReception.css`, SurgeryReceptionPage, AppointmentBookPage, PatientSearchPage, PatientSearch, ServicesTabs, AppointmentForm.
5. **الإعدادات**: DepartmentsPage, MasterDataPage, ServicesCatalogPage, ContractsSettingsPage, SalarySystemsPage, DoctorsSettingsPage, VisitTypesSettingsPage, WorkingHoursSettingsPage, AppointmentManagementPage, AppointmentSettingsPage, BackupSettingsPage.
6. **أخرى**: AttendanceMovementsReportPage, DashboardPage (+ StatCard/MiniStatCard), WelcomePage, LoginPage.
7. **تنظيف**: مجلد `_deprecated`، و`theme-color` في `index.html`.

## 6) قرارات أحتاج تأكيدك عليها قبل المرحلة 2
- رأس الجدول 12px أم 11px (مطابقة حرفية للشيفتات).
- ارتفاع الحقول والأزرار 36px (بدل 40px الحالي في المكونات المشتركة).
- هل تبقى شاشة الاستقبال بمتغيراتها الخاصة أم تُدمج في النظام المركزي.
