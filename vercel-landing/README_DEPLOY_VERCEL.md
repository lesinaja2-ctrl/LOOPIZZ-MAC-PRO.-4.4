# Panduan Deploy Landing Page Loopizz Pro ke Vercel + Database Google Sheet

Folder `vercel-landing` ini sudah disiapkan lengkap dan terpisah dari source desktop `.exe`, sehingga build di Vercel berjalan cepat dan ringan.

---

## Langkah 1: Siapkan Database Google Sheet & Google Drive (Gratis)

1. Buka [Google Sheets](https://sheets.google.com) dan buat spreadsheet baru, misalnya beri nama **`Database Order Loopizz Pro`**.
2. Pada spreadsheet tersebut, klik menu **Ekstensi → Apps Script**.
3. Hapus kode default di `Code.gs`, lalu salin-tempel seluruh isi file **`google-apps-script/Code.gs`** dari folder ini.
4. Tekan **Simpan (Ctrl + S)**.
5. Klik tombol biru **Terapkan (Deploy) → Deployment baru (New deployment)**.
6. Klik ikon roda gigi di samping *Pilih jenis* → pilih **Aplikasi Web (Web app)**:
   - **Deskripsi**: `Loopizz Pro Checkout DB`
   - **Jalankan sebagai (Execute as)**: `Saya (Me)`
   - **Yang memiliki akses (Who has access)**: `Siapa saja (Anyone)`
7. Klik **Terapkan (Deploy)** dan berikan izin akses ke Google Sheets & Google Drive Anda.
8. Salin **URL Aplikasi Web** yang berakhiran `/exec` (contoh: `https://script.google.com/macros/s/AKfycb.../exec`).

> Setiap ada pembeli mengirim form checkout & bukti QRIS, Apps Script ini otomatis menyimpan gambar bukti transfer ke folder Google Drive `Loopizz Pro - Bukti Pembayaran` dan mencatat baris pesanan beserta link gambarnya di tab `Pesanan Loopizz Pro`.

---

## Langkah 2: Deploy ke Vercel

### Opsi A — Lewat Dashboard Vercel (GitHub / Git)
1. Upload proyek ini ke repository GitHub Anda.
2. Buka [vercel.com](https://vercel.com) → **Add New Project** → pilih repository Anda.
3. Pada bagian **Root Directory**, klik **Edit** dan pilih folder:
   ```
   vercel-landing
   ```
4. Buka bagian **Environment Variables**, tambahkan variabel baru:
   - **Name**: `GOOGLE_SHEET_WEBHOOK_URL`
   - **Value**: *(tempel URL `/exec` dari Langkah 1)*
   - Tambahkan juga (opsional tapi disarankan):
     - **Name**: `VITE_DOWNLOAD_URL`
     - **Value**: *(tempel link Google Drive / MediaFire tempat file `.rar` Loopizz Pro 3.0.0 diunduh untuk Langkah 1 Cara Pembelian)*
5. Klik **Deploy** dan tunggu ±15 detik sampai live.

### Opsi B — Lewat Vercel CLI (Langsung dari Terminal)
```bash
cd vercel-landing
npm install
npx vercel
npx vercel env add GOOGLE_SHEET_WEBHOOK_URL production
npx vercel env add VITE_DOWNLOAD_URL production
npx vercel --prod
```

---

## Langkah 3: Uji Coba Alur Pembeli
1. Buka URL Vercel Anda yang siap dibagikan ke calon pembeli.
2. Pada bagian **Cara Pembelian**, pembeli mengikuti 5 langkah: download Loopizz Pro, ekstrak `.rar` & buka `Loopizz Pro 3.0.0.exe`, salin **HWID**, lalu masuk ke formulir Checkout.
3. Pembeli scan **QRIS Rp 100.000**, mengisi **Nama**, **Nomor WhatsApp**, **Alamat Email**, **Nomor HWID**, dan upload bukti pembayaran.
4. Klik **Kirim Pesanan & Bukti Bayar (Rp 100.000)**.
5. Cek Google Sheet Anda (kolom termasuk **Nomor HWID** dan link bukti di Google Drive otomatis masuk), lalu admin mengirim Kode Lisensi ke WhatsApp pembeli.

