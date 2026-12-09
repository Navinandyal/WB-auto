@echo off
setlocal EnableExtensions DisableDelayedExpansion
echo GreetSync - Starting Render deployment and APK build
cd /d "%~dp0"
if errorlevel 1 goto folder_error
if not exist "%~dp0tools\launch-production.ps1" goto missing_launcher
if not exist "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" goto missing_powershell
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\launch-production.ps1" %*
set "GREETSYNC_EXIT=%ERRORLEVEL%"
if "%GREETSYNC_EXIT%"=="0" goto success
echo [ERROR] Setup stopped with exit code %GREETSYNC_EXIT%. Read the error and log path above.
goto done
:success
echo [SUCCESS] Setup finished.
goto done
:folder_error
echo [ERROR] Cannot open the project folder.
set "GREETSYNC_EXIT=1"
goto done
:missing_launcher
echo [ERROR] tools\launch-production.ps1 is missing. Extract the complete project ZIP.
set "GREETSYNC_EXIT=1"
goto done
:missing_powershell
echo [ERROR] Windows PowerShell is missing from its standard Windows location.
set "GREETSYNC_EXIT=1"
:done
if not defined GREETSYNC_NO_PAUSE pause
endlocal & exit /b %GREETSYNC_EXIT%
