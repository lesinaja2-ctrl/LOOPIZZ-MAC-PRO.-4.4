export const config = {
  api: {
    bodyParser: {
      sizeLimit: '5mb',
    },
  },
};

const WHATSAPP_ADMIN_INTL = '6285641231020';
const PRODUCT_NAME = 'Loopizz Pro v3.0 — Lisensi Resmi';
const PRODUCT_PRICE = 100000;

function formatWibTimestamp(date = new Date()): string {
  try {
    return (
      new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(date) + ' WIB'
    );
  } catch {
    return date.toISOString();
  }
}

function generateOrderId(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `LPZ-${y}${m}${d}-${rand}`;
}

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method tidak diizinkan.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const nama = String(body.nama || '').trim();
    const email = String(body.email || '').trim();
    const whatsapp = String(body.whatsapp || '').trim();
    const hwid = String(body.hwid || '').trim().toUpperCase();
    const catatan = String(body.catatan || '').trim();
    const buktiPembayaranBase64 = String(body.buktiPembayaranBase64 || '').trim();
    const buktiFilename = String(body.buktiFilename || 'bukti_qris.jpg').trim().slice(0, 120);
    const buktiMimeType = String(body.buktiMimeType || 'image/jpeg').trim();

    if (nama.length < 2) {
      return res.status(400).json({ success: false, error: 'Nama lengkap wajib diisi (minimal 2 karakter).' });
    }
    const waDigits = whatsapp.replace(/\D/g, '');
    if (waDigits.length < 9 || waDigits.length > 15) {
      return res.status(400).json({ success: false, error: 'Nomor WhatsApp tidak valid.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, error: 'Alamat email tidak valid.' });
    }
    if (hwid.length < 4) {
      return res.status(400).json({
        success: false,
        error: 'Nomor HWID wajib diisi. Buka Loopizz Pro 3.0.0.exe lalu salin HWID Anda.',
      });
    }
    if (!buktiPembayaranBase64) {
      return res.status(400).json({ success: false, error: 'Bukti pembayaran QRIS wajib diunggah.' });
    }

    const orderId = generateOrderId();
    const timestampWib = formatWibTimestamp();
    const envObj: Record<string, string | undefined> =
      typeof (globalThis as any).process !== 'undefined' && (globalThis as any).process?.env
        ? (globalThis as any).process.env
        : {};
    const webhookUrl = String(envObj.GOOGLE_SHEET_WEBHOOK_URL || '').trim();
    const secretToken = String(envObj.CHECKOUT_SECRET_TOKEN || '').trim();

    let savedToGoogleSheet = false;
    let driveProofUrl = '';
    let sheetNote = '';

    if (webhookUrl) {
      try {
        const gsResponse = await fetch(webhookUrl, {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            secretToken,
            timestampWib,
            orderId,
            nama,
            email,
            whatsapp,
            hwid,
            produk: PRODUCT_NAME,
            nominal: PRODUCT_PRICE,
            nominalFormatted: 'Rp 100.000',
            catatan,
            buktiPembayaranBase64,
            buktiFilename,
            buktiMimeType,
            sourceUrl: String(body.sourceUrl || ''),
          }),
        });
        const gsText = await gsResponse.text();
        let gsJson: any = {};
        try {
          gsJson = JSON.parse(gsText);
        } catch {}

        if (gsResponse.ok && gsJson?.ok !== false) {
          savedToGoogleSheet = true;
          driveProofUrl = String(gsJson.driveUrl || '');
        } else {
          sheetNote = gsJson?.error || `Google Sheet merespons HTTP ${gsResponse.status}.`;
        }
      } catch (gsErr: any) {
        sheetNote = gsErr?.message || 'Gagal menghubungi webhook Google Sheet.';
      }
    } else {
      sheetNote =
        'Environment variable GOOGLE_SHEET_WEBHOOK_URL belum diisi di Vercel Settings. Order tetap dibuat agar pembeli dapat langsung konfirmasi ke WhatsApp.';
    }

    const waLines = [
      'Halo Admin Loopizz Pro, saya sudah melakukan pembayaran QRIS.',
      '',
      `Order ID: ${orderId}`,
      `Produk: ${PRODUCT_NAME}`,
      'Nominal: Rp 100.000',
      `Nama: ${nama}`,
      `No. WhatsApp: ${whatsapp}`,
      `Email: ${email}`,
      `Nomor HWID: ${hwid}`,
      driveProofUrl
        ? `Bukti Bayar (Google Drive): ${driveProofUrl}`
        : 'Bukti Pembayaran: Sudah diupload di halaman checkout.',
      catatan ? `Catatan: ${catatan}` : '',
      '',
      'Mohon bantu verifikasi dan kirimkan Kode Lisensi Loopizz Pro ke nomor WhatsApp saya. Terima kasih.',
    ].filter(Boolean);

    const whatsappUrl = `https://wa.me/${WHATSAPP_ADMIN_INTL}?text=${encodeURIComponent(waLines.join('\n'))}`;

    return res.status(200).json({
      success: true,
      orderId,
      timestampWib,
      savedToGoogleSheet,
      driveProofUrl,
      sheetNote,
      whatsappUrl,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || 'Terjadi kesalahan saat memproses checkout.',
    });
  }
}
