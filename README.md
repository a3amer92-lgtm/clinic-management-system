# Clinic Management System — الهيكل الأساسي

هيكل واجهة/تنقل كامل لنظام إدارة عيادات ومراكز طبية ومستشفيات. هذه المرحلة تغطي **UI + Navigation + Routing** فقط — بدون أي Business Logic أو ربط API حقيقي، تمامًا كما هو مطلوب.

## التشغيل

```bash
npm install
npm run dev
```

ثم افتح الرابط الذي يظهر في الطرفية (عادة `http://localhost:5173`).

بيانات الدخول التجريبية:

```
Username: admin
Password: admin123
```

## Stack

- **React 19 + TypeScript + Vite**
- **react-router-dom** — كل الشاشات لها Routes حقيقية وقابلة للتنقل (وللمشاركة كرابط مباشر)
- **Tailwind CSS v4** (عبر `@tailwindcss/postcss`)
- **lucide-react** للأيقونات، **recharts** للرسوم البيانية في الـ Dashboard
- خط **Tajawal** لدعم عربي احترافي، والتصميم بالكامل RTL

## البنية المعمارية (Modular)

```
src/
  auth/                 # تسجيل الدخول + حالة الجلسة (Mock فقط)
    AuthContext.tsx
    LoginPage.tsx
    ProtectedRoute.tsx

  shared/
    data/navigation.ts   # المصدر الوحيد لبيانات الـ Sidebar وكل الـ Routes
    types/navigation.ts
    components/          # Sidebar, Header, UnderDevelopment
    layouts/AppLayout.tsx
    utils/buildModuleRoutes.tsx   # يولّد Routes تلقائيًا من بيانات الموديول

  modules/
    dashboard/           # الموديول الوحيد المنفّذ فعليًا (بيانات Mock فقط)
      pages/DashboardPage.tsx
      components/StatCard.tsx
      data/mockData.ts

    settings/  reception/  laboratory/  operations/  inventory/
    crm/  hr/  cashier/  reports/
      routes.tsx          # Routes الموديول (مولّدة من shared/data/navigation.ts)
      pages/               # الصفحات الحقيقية تُضاف هنا لاحقًا
      components/          # مكوّنات الموديول لاحقًا
      types/index.ts        # أنواع بيانات الموديول لاحقًا
      services/index.ts     # طبقة الـ API المستقبلية
```

## كيف تضيف شاشة جديدة

1. افتح `src/shared/data/navigation.ts`.
2. أضف الشاشة (أو submenu) داخل `screens` الخاصة بالموديول المطلوب.
3. هذا كل شيء — الشاشة ستظهر تلقائيًا في الـ Sidebar، وسيكون لها Route فعلي، وستعرض شاشة **"هذه الشاشة تحت التطوير"** حتى تُستبدل بصفحة حقيقية.

## كيف تنفّذ شاشة فعليًا لاحقًا

داخل `src/modules/<module>/routes.tsx`، تم توليد الـ Routes تلقائيًا من `buildModuleRoutes`. لتفعيل شاشة حقيقية:

1. أنشئ صفحتها في `src/modules/<module>/pages/`.
2. في `routes.tsx`، استبدل الـ `<Route>` الخاص بهذه الشاشة بعنصر يستخدم صفحتك الجديدة بدلاً من `UnderDevelopment` (أو أضف Route صريح فوق الـ Routes المولّدة تلقائيًا، فهو يطابق أولاً).

بقية الشاشات في نفس الموديول تبقى كما هي بدون أي تأثير.

## ملاحظات مهمة

- الواجهة غير متصلة بالـ Backend بعد (مجلد `backend/` موجود، والربط في Phase 10) — التوثيق (Auth) في الواجهة بالكامل Mock ويُخزَّن فقط في `sessionStorage` أثناء الجلسة.
- كل بيانات الـ Dashboard (Cards + Charts) بيانات وهمية في `src/modules/dashboard/data/mockData.ts`.
- لا توجد استدعاءات API خارجية في أي مكان بالمشروع.

## تشغيل الـ Backend بـ Docker Compose

```bash
cp .env.example .env     # ملف الجذر (بجوار docker-compose.yml) — Compose يقرأ .env من هنا فقط
# عدّل القيم التجريبية داخل .env بقيم قوية وحقيقية
docker compose config    # تحقق من الإعدادات والمتغيرات الإلزامية
docker compose up --build
# إنشاء أول مدير للمنصة (مرة واحدة):
#   docker compose exec -e PLATFORM_ADMIN_EMAIL=... -e PLATFORM_ADMIN_PASSWORD=... backend node dist/cli/platform-seed.js
```

- المتغيرات الإلزامية: `POSTGRES_PASSWORD` و`PLATFORM_MIGRATOR_PASSWORD` و`PLATFORM_API_PASSWORD` و`TENANT_PROVISIONER_PASSWORD` و`SESSION_SECRET` (32 حرفاً على الأقل) و`TENANT_DB_ENCRYPTION_KEY` (ناتج `openssl rand -base64 32`). `CORS_ORIGINS` اختياري.
- كلمات سر قاعدة البيانات تُدمج داخل روابط الاتصال، فاستخدم حروفاً وأرقاماً و`-_.~` فقط.
- **تم التحقق من Docker Compose بتاريخ 2026-12-23** في مشروع معزول (`clinic-phase5-verify`): PostgreSQL وRedis والـ backend بحالة سليمة، ونجحت الـ migrations، وتم التحقق من فصل الأدوار وقيود `CONNECT`، وتجهيز منشأة حتى `activated`. Phase 5 مكتملة (التنفيذ والتحقق المعزول) وPhase 6 لم تبدأ. **هذا لا يعني الجاهزية للإنتاج**: قاعدة بياناتك الحالية لم يتم الوصول إليها أو تعديلها أو تقويتها (انظر `docs/saas/NEXT_STEPS.md`).
- **لا تشارك ملف `.env` ولا ترفعه إلى Git** (مُتجاهَل في `.gitignore`)؛ الملف المُرفوع هو `.env.example` فقط.
- ملف `backend/.env.example` مخصّص لتشغيل الـ backend خارج Docker (`cd backend && npm start`)، وCompose لا يقرأ `backend/.env`.


### تجهيز المنشآت (Phase 5)
- التفاصيل: `docs/saas/TENANT_PROVISIONING.md`.
- لا يعمل أي service بحساب superuser؛ الحساب `clinic_admin` للتهيئة والصيانة اليدوية فقط.
- سكربت `docker/postgres-init` يعمل فقط عند إنشاء قاعدة البيانات لأول مرة، **ولا تشغّله يدوياً على قاعدة موجودة**.
- قاعدة بيانات موجودة مسبقاً: خذ نسخة احتياطية وتأكد من إمكانية استرجاعها، ثم اتبع `docs/saas/DATABASE_HARDENING.md` كاملاً (ينشئ الأدوار `clinic_migrator` و`clinic_api` و`clinic_provisioner`).
