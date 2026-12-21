# Archived — legacy Reception screens (pre-restructure)

This folder holds Reception pages/components from **before** the module was
narrowed down to:

1. استقبال العيادات (clinic reception)
2. استقبال العمليات (surgery reception)
3. حجز المواعيد (book appointment)
4. البحث عن مريض (patient search)

They are **not imported from any route or navigation entry** — see
`src/modules/reception/routes.tsx` and `src/shared/data/navigation.ts` for
the current, live screen set. They reference an older `ReceptionDataValue`
shape (`waitingQueue`, `todaysAppointmentsList`, `selectedPatientId`, a full
Patient File, full Appointment management, etc.) that no longer exists in
`src/modules/reception/context/ReceptionDataContext.tsx` — that
responsibility moved to the `settings` module
(`src/modules/settings/pages/AppointmentManagementPage.tsx`), and the
standalone Patient File screen was dropped entirely.

They're excluded from the TypeScript build (see the `exclude` entry in
`tsconfig.app.json`) and are not bundled by Vite. Kept here for reference /
in case any of this UI is salvaged later — delete the folder (and the
`tsconfig.app.json` exclude entry) once it's confirmed nobody needs it.
