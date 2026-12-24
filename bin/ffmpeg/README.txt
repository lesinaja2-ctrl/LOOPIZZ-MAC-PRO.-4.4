Loopizz Pro - Bundled FFmpeg & FFprobe
======================================

Secara otomatis, paket `ffmpeg-static` dan `ffprobe-static` sudah ikut ter-bundle
ke dalam build `Loopizz Pro` (`portable.exe` maupun `setup.exe`) melalui konfigurasi
`asarUnpack` di `package.json`. Pembeli TIDAK perlu menginstall FFmpeg secara manual.

Opsional (Override Manual):
Jika suatu saat Anda ingin memakai build FFmpeg kustom (misalnya Gyan.dev Full Build),
cukup letakkan file `ffmpeg.exe` dan `ffprobe.exe` di dalam folder ini (`bin/ffmpeg/`),
lalu jalankan `npm run dist:win`. Aplikasi akan otomatis memprioritaskan binary di folder ini.
