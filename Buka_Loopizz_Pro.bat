@echo off
title Loopizz Pro v3.0 - Direct Portable Launcher
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto NO_NODE

echo.
echo [Loopizz Pro] Menjalankan launcher portable...
echo Jangan tutup jendela CMD ini selama aplikasi Loopizz Pro dibuka.
echo.

node "%~dp0launch-portable.cjs"
if errorlevel 1 goto RUN_ERROR
goto END

:NO_NODE
echo.
echo [ERROR] Node.js tidak ditemukan di komputer ini.
echo Install Node.js LTS dari https://nodejs.org lalu coba buka lagi.
echo.
pause
exit /b 1

:RUN_ERROR
echo.
echo [ERROR] Aplikasi berhenti atau gagal dibuka. Lihat pesan error di atas.
echo.
pause
exit /b 1

:END
pause
