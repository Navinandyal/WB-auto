@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\admin-recovery.ps1"
set "GREETSYNC_RESULT=%ERRORLEVEL%"
pause
endlocal & exit /b %GREETSYNC_RESULT%
