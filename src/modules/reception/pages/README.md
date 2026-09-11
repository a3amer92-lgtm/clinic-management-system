Real page components for the Reception module. Implemented screens:
استقبال العيادات (`ClinicReceptionPage`), استقبال العمليات
(`SurgeryReceptionPage`), حجز موعد (`AppointmentBookPage`), البحث عن مريض
(`PatientSearchPage`) — see `../routes.tsx` and
`../../../shared/data/navigation.ts` for the current, live screen set.

Full appointment management (the booked-appointments list) lives in the
`settings` module at `src/modules/settings/pages/AppointmentManagementPage.tsx`
(`/settings/appointments/list`), not here. Queue management, a standalone
Patient File screen, and full patient management were dropped from
Reception; the legacy pages for those live in `src/_deprecated/reception/`
for reference only and are excluded from the build.
