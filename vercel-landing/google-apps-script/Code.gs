/**
 * Google Apps Script — Database Order Loopizz Pro (Google Sheet + Google Drive)
 * 
 * Cara Pasang:
 * 1. Buat Google Sheet baru di Google Drive Anda (misal nama: "Database Order Loopizz Pro").
 * 2. Klik menu Ekstensi -> Apps Script.
 * 3. Hapus semua isi Code.gs bawaan, lalu tempel seluruh kode ini dan tekan Simpan (Ctrl+S).
 * 4. Klik "Terapkan" (Deploy) -> "Deployment baru" (New deployment).
 * 5. Pilih Jenis: "Aplikasi Web" (Web app).
 *    - Jalankan sebagai (Execute as): "Saya" (Me)
 *    - Yang memiliki akses (Who has access): "Siapa saja" (Anyone)
 * 6. Klik "Terapkan" (Deploy), izinkan akses Google Sheets & Drive, lalu salin URL Web App (/exec).
 * 7. Tempel URL tersebut ke Environment Variable Vercel dengan nama: GOOGLE_SHEET_WEBHOOK_URL
 */

const SHEET_NAME = 'Pesanan Loopizz Pro';
const DRIVE_FOLDER_NAME = 'Loopizz Pro - Bukti Pembayaran';
// Opsional: isi token yang sama dengan CHECKOUT_SECRET_TOKEN di Vercel jika ingin verifikasi tambahan
const EXPECTED_SECRET_TOKEN = '';

function getOrCreateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    const headers = [
      'Tanggal (WIB)',
      'Order ID',
      'Nama Pembeli',
      'Email Penerima',
      'Nomor WhatsApp',
      'Nomor HWID',
      'Produk',
      'Nominal',
      'Bukti Pembayaran (Drive Link)',
      'Nama File Bukti',
      'Status Verifikasi',
      'Catatan',
    ];
    sheet.appendRow(headers);
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#09090B');
    headerRange.setFontColor('#F59E0B');
    sheet.setFrozenRows(1);
    sheet.autoResizeColumns(1, headers.length);
  }
  return sheet;
}

function getOrCreateProofFolder() {
  const folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(DRIVE_FOLDER_NAME);
}

function saveProofToDrive(base64Data, filename, mimeType, orderId) {
  if (!base64Data) return '';
  const bytes = Utilities.base64Decode(base64Data);
  const safeName = (orderId ? orderId + '_' : '') + (filename || 'bukti_bayar.jpg');
  const blob = Utilities.newBlob(bytes, mimeType || 'image/jpeg', safeName);
  const folder = getOrCreateProofFolder();
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return file.getUrl();
}

function doGet() {
  return ContentService.createTextOutput(
    JSON.stringify({
      ok: true,
      service: 'Loopizz Pro Checkout Google Sheet Database',
      sheet: SHEET_NAME,
    })
  ).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const data = JSON.parse(rawBody);

    if (EXPECTED_SECRET_TOKEN && data.secretToken !== EXPECTED_SECRET_TOKEN) {
      return ContentService.createTextOutput(
        JSON.stringify({ ok: false, error: 'Unauthorized secret token.' })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    const sheet = getOrCreateSheet();
    let driveUrl = '';
    if (data.buktiPembayaranBase64) {
      driveUrl = saveProofToDrive(
        data.buktiPembayaranBase64,
        data.buktiFilename,
        data.buktiMimeType,
        data.orderId
      );
    }

    const rowValues = [
      data.timestampWib || Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss') + ' WIB',
      data.orderId || '',
      data.nama || '',
      data.email || '',
      "'" + String(data.whatsapp || ''),
      data.hwid || '',
      data.produk || 'Loopizz Pro v3.0 — Lisensi Resmi',
      data.nominalFormatted || 'Rp 100.000',
      driveUrl || '(Tidak ada link Drive)',
      data.buktiFilename || '',
      'Menunggu Verifikasi',
      data.catatan || '',
    ];

    sheet.appendRow(rowValues);
    const lastRow = sheet.getLastRow();

    return ContentService.createTextOutput(
      JSON.stringify({
        ok: true,
        rowNumber: lastRow,
        driveUrl: driveUrl,
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({
        ok: false,
        error: String(err && err.message ? err.message : err),
      })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}
