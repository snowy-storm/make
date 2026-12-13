@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "F:\Cursor\snowind-make\scripts\start-prod-make.ps1"
if errorlevel 1 (
  echo.
  echo [prod-make] start failed. See the messages above.
  pause
)
