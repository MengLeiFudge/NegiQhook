@echo off
setlocal EnableExtensions
cd /d "%~dp0"
call qq_start.bat %*
exit /b %ERRORLEVEL%
