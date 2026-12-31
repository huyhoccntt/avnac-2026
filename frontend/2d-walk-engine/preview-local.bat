@echo off
setlocal
set "CHARACTER_ID=%~1"
if "%CHARACTER_ID%"=="" set "CHARACTER_ID=tieu_dat"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0preview-local.ps1" -CharacterId "%CHARACTER_ID%"
