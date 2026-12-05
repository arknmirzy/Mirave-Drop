@echo off
title Mirave Drop Server
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js tidak ditemukan. Silakan install Node.js LTS dari https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [INFO] Menginstall dependensi...
  call npm install
)

set PORT=3030
echo ======================================================
echo   MIRAVE DROP - INSTANT LAN FILE ^& CLIPBOARD TRANSFER
echo ======================================================
echo   Jika HP tidak bisa terhubung, izinkan Node.js pada
echo   Windows Defender Firewall (Private Network).
echo ======================================================

start "" cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:%PORT%"
node server.js
pause
