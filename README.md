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

- لا يوجد Backend حقيقي أو قاعدة بيانات — التوثيق (Auth) بالكامل Mock ويُخزَّن فقط في `sessionStorage` أثناء الجلسة.
- كل بيانات الـ Dashboard (Cards + Charts) بيانات وهمية في `src/modules/dashboard/data/mockData.ts`.
- لا توجد استدعاءات API خارجية في أي مكان بالمشروع.

## تشغيل الـ Backend بـ Docker Compose

```bash
cp .env.example .env     # ملف الجذر (بجوار docker-compose.yml) — Compose يقرأ .env من هنا فقط
# عدّل القيم التجريبية داخل .env بقيم قوية وحقيقية
docker compose config    # تحقق من الإعدادات والمتغيرات الإلزامية
docker compose up --build
```

- المتغيرات الإلزامية: `POSTGRES_PASSWORD` و`SESSION_SECRET` و`TENANT_DB_ENCRYPTION_KEY` (الأخيران 32 حرفاً على الأقل). `CORS_ORIGINS` اختياري.
- كلمة سر PostgreSQL تُدمج داخل رابط الاتصال، فاستخدم حروفاً وأرقاماً و`-_.~` فقط.
- **لا تشارك ملف `.env` ولا ترفعه إلى Git** (مُتجاهَل في `.gitignore`)؛ الملف المُرفوع هو `.env.example` فقط.
- ملف `backend/.env.example` مخصّص لتشغيل الـ backend خارج Docker (`cd backend && npm start`)، وCompose لا يقرأ `backend/.env`.

