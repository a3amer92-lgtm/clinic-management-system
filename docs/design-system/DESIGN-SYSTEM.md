# Clinic Management System — دليل Design System (المرحلة 1)

المصدر الوحيد للقيم: `src/styles/design-tokens.css` (مُستورد من `src/index.css`).
مرجع القياس: شاشة «مواعيد الشيفتات» عند 1920×1080 / Zoom 100%.

> المرجعان البصريان المعتمدان: شاشة «مواعيد الشيفتات» (جدول مدمج) وشاشة «حضور الموظفين» (جدول عادي). خط رأس الجدول معتمد 12px (قرار نهائي).

## 1) المقاسات المعتمدة

### Typography
| العنصر | التوكن | القيمة | الوزن |
|---|---|---|---|
| Page Title | `--ui-font-size-page-title` | 22px | 600 |
| Section Title | `--ui-font-size-section-title` | 16px | 600 |
| Subsection Title | `--ui-font-size-subsection-title` | 14px | 600 |
| Body Text | `--ui-font-size-body` | 14px | 400 |
| Input / Select / Button Text | `--ui-font-size-control` | 13px | 400 / 500 للأزرار |
| Table Header | `--ui-font-size-table-header` | 12px | 600 |
| Table Cell | `--ui-font-size-table-cell` | 13px | 400 |
| Helper Text | `--ui-font-size-helper` | 12px | 400 |
| Caption (أدنى حد) | `--ui-font-size-caption` | 11px | 500 |


### Form Elements
| العنصر | التوكن | القيمة |
|---|---|---|
| Input / Select / Date / Search / Dropdown | `--ui-input-height` (+ نظائرها) | 36px |
| Button | `--ui-button-height` | 36px |
| Button صغير / كبير | `-sm` / `-lg` | 32px / 40px |
| حقل داخل خلية جدول | `--ui-inline-field-height` | 28px |
| Padding أفقي للحقول | `--ui-control-padding-x` | 12px |

### Layout
| العنصر | التوكن | القيمة |
|---|---|---|
| Page Padding | `--ui-page-padding-x` | 24px (16px تحت 1024px) |
| Card Padding | `--ui-card-padding` | 16px (12px مدمج) |
| Section Gap | `--ui-section-gap` | 12px |
| Component Gap | `--ui-component-gap` | 8px |
| Header Height | `--ui-app-header-height` | 56px |
| Toolbar Height | `--ui-toolbar-height` | 48px |
| Radius حقل/زر | `--ui-radius-md` | 8px |
| Radius كرت/جدول | `--ui-radius-lg` | 12px |
| Radius نافذة | `--ui-radius-xl` | 16px |

### Tables
| العنصر | التوكن | القيمة |
|---|---|---|
| Header Height | `--ui-table-header-height` | 32px |
| Row Height | `--ui-table-row-height` | 36px |
| Cell Padding | `--ui-table-cell-padding-x / -y` | 8px / 2px |
| الفصل بين الصفوف | `--ui-table-row-gap` | 0 (خط 1px) |
| كثافة عادية: ارتفاع الصف | `--ui-table-row-height-comfortable` | 40px (مرجع: حضور الموظفين) |
| كثافة عادية: ارتفاع الرأس | `--ui-table-header-height-comfortable` | 38px |

كثافتان للجداول: **مدمجة** (صف 36 / رأس 32) للجداول الصغيرة مثل الشيفتات، و**عادية** (صف 40 / رأس 38) لجداول البيانات الطويلة مثل الحضور والتقارير.

### Icons
| الاستخدام | التوكن | القيمة |
|---|---|---|
| قياسي / داخل زر / قائمة علوية | `--ui-icon-size` | 16px |
| الشريط الجانبي | `--ui-icon-size-nav-lg` | 20px |
| سمك الخط | `--ui-icon-stroke` | 1.75 |

### Spacing Scale (وحدة 4px)
`--ui-space-1..8` = 4 / 8 / 12 / 16 / 20 / 24 / 32 (مع 0). لا تُستخدم قيم خارج هذا المقياس (مثل 10px أو 14px).

### Breakpoints
640 / 768 / 1024 / 1280 / 1536 (= بادئات Tailwind `sm md lg xl 2xl`). مرجع الاختبار 1920.

## 2) طريقة الاستخدام

Tailwind v4 (الأسلوب المعتمد في المشروع):
```tsx
<input className="h-(--ui-input-height) rounded-(--ui-radius-md) px-(--ui-control-padding-x) text-(length:--ui-font-size-control)" />
<tr className="h-(--ui-table-row-height)">
```
CSS عادي:
```css
.my-card { padding: var(--ui-card-padding); border-radius: var(--ui-radius-lg); }
```
الألوان: استخدم `--ui-color-*` في CSS الجديد؛ في Tailwind تبقى الكلاسات الحالية (`bg-primary-700`…) كما هي لأن التوكنز الدلالية مبنية فوقها.

## 3) قواعد ملزمة للشاشات الجديدة
1. لا قيم px حرة للخطوط أو الارتفاعات (`text-[11px]` ممنوع) — استخدم التوكن.
2. لا `transform: scale` ولا `zoom` ولا `vw` للخطوط.
3. لا `clamp` للخطوط أو ارتفاع الحقول؛ يجوز لتوزيع المساحة فقط.
4. لا نسخة جديدة من Button / Input / Select / Card / Modal — استخدم `src/shared/ui`.
5. أي breakpoint مخصص (مثل `min-[1500px]`) يحتاج مبرراً وظيفياً مكتوباً.
6. دعم RTL: استخدم الخصائص المنطقية (`ms-`, `me-`, `ps-`, `pe-`, `start`, `end`).
7. تغيير أي قيمة يتم في `design-tokens.css` فقط.
