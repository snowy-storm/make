@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "F:\Cursor\snowind-make\scripts\start-dev-make.ps1"
if errorlevel 1 (
  echo.
  echo [dev-make] start failed. See the messages above.
  pause
)
