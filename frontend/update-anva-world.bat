@echo off
set NO_COLOR=1
set CI=true
cd /d "%~dp0"

echo [1/4] Dang keo code moi tu GitHub...
git pull
if errorlevel 1 goto :error

echo.
echo [2/4] Dang kiem tra va cai dat thu vien...
call npm install --legacy-peer-deps > npm.log 2>&1
if errorlevel 1 (
    type npm.log
    goto :error
)

echo.
echo [3/4] Dang build lai du an...
call npm run build > build.log 2>&1
if errorlevel 1 (
    type build.log
    goto :error
)

echo.
echo [4/4] Dang khoi dong lai server tren PM2...
call pm2 restart anva-world >nul 2>&1
if errorlevel 1 goto :error

echo.
echo === CAP NHAT THANH CONG ===
echo Server anva-world da duoc khoi dong lai.
pause
exit /b 0

:error
echo.
echo [LOI] Qua trinh cap nhat bi dung lai do co loi o buoc tren.
pause
exit /b 1