@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0"
if errorlevel 1 exit /b 1
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\run-chrome.ps1" %*
set "GREETSYNC_EXIT=%ERRORLEVEL%"
if not "%GREETSYNC_EXIT%"=="0" pause
exit /b %GREETSYNC_EXIT%
