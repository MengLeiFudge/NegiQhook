@echo off
setlocal EnableExtensions
cd /d "%~dp0"

rem Stops the owning launcher, the headless QQ and its protocol endpoint.
rem Missing PID files are recovered using the exact private QQ executable path
rem and endpoint script/profile. No global taskkill by image name is used.

node scripts\headless_stop.js --profile "%~dp0qqclient\headless" %*
set "QQ_STOP_EXIT=%ERRORLEVEL%"
echo.
if not "%QQ_STOP_EXIT%"=="0" (
  echo  Stop failed with exit code %QQ_STOP_EXIT%. The error is above.
  if not defined NEGIQ_NO_PAUSE pause
)
exit /b %QQ_STOP_EXIT%
