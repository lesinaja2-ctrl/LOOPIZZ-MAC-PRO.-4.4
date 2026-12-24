@echo off
title Loopizz Pro - Admin Panel Penjual (Terpisah)
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto NO_NODE

echo.
echo [Loopizz Admin Panel] Menjalankan panel khusus penjual...
echo Browser akan otomatis membuka http://127.0.0.1:3099
echo PENTING: JANGAN tutup jendela ini selama Admin Panel digunakan!
echo PERINGATAN: JANGAN bagikan file ini atau folder admin-panel ke pembeli!
echo.

node "%~dp0admin-panel\admin-server.cjs"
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
echo [ERROR] Admin Panel gagal dibuka. Lihat pesan error di atas.
echo.
pause
exit /b 1

:END
pause
