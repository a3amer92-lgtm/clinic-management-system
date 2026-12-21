@echo off
chcp 65001 >nul
rem تشغيل النظام + خدمة البصمة (zk-bridge) بضغطة واحدة.
rem يعمل من أي مكان: يستخدم مجلد هذا الملف كمسار للمشروع.
set "ROOT=%~dp0"

rem تثبيت الحزم تلقائياً أول مرة فقط
if not exist "%ROOT%node_modules" (
  echo Installing system packages...
  pushd "%ROOT%" && call npm install && popd
)
if not exist "%ROOT%zk-bridge\node_modules" (
  echo Installing zk-bridge packages...
  pushd "%ROOT%zk-bridge" && call npm install && popd
)

start "Clinic System" powershell -NoExit -Command "Set-Location -LiteralPath '%ROOT%'; npm run dev"
start "ZK Bridge" powershell -NoExit -Command "Set-Location -LiteralPath '%ROOT%zk-bridge'; npm start"

rem فتح النظام في المتصفح بعد ثوانٍ لحين اكتمال التشغيل
timeout /t 6 /nobreak >nul
start "" "http://localhost:5173/clinic-management-system/"
