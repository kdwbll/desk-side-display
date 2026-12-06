@echo off
setlocal
pushd "%~dp0"
set "DOTNET_CLI_TELEMETRY_OPTOUT=1"
if exist "%~dp0DeskSideDisplay.exe" (
    "%~dp0DeskSideDisplay.exe" --open-control
) else (
    powershell.exe -NoProfile -Command "try { $shown = [Threading.EventWaitHandle]::OpenExisting('Local\DeskSideDisplay-8766-desktop-Show'); try { if ($shown.Set()) { exit 0 } } finally { $shown.Dispose() } } catch [Threading.WaitHandleCannotBeOpenedException] {} ; exit 1"
    if not errorlevel 1 goto done
    dotnet build --nologo
    if errorlevel 1 goto failed
    dotnet "bin\Debug\net9.0-windows10.0.19041.0\DeskSideDisplay.dll" --open-control
)
if errorlevel 1 goto failed
:done
popd
exit /b 0

:failed
pause
popd
exit /b 1
