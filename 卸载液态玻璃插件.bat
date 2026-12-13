@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
echo 正在卸载 Liquid Glass for WPS ...
powershell -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0plugin\install-wps.ps1" -Uninstall
echo.
pause
