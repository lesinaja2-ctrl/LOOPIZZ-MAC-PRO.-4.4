import React, { useState, useRef, useMemo } from 'react';
import {
  Check,
  Download,
  Upload,
  AlertCircle,
  CheckCircle2,
  MessageCircle,
  ArrowRight,
  Copy,
  Trash2,
  Loader2,
  ShieldCheck,
  Film,
  Music,
  TrendingUp,
  Layers,
  BookOpen,
  Sliders,
  Database,
  Cpu,
  Disc3,
  Youtube,
  FileImage,
  KeyRound,
  ClipboardCopy,
} from 'lucide-react';
const defaultHeroStudioImg = '/images/hero_loopizz_studio.jpg';
const defaultOverstemAudioImg = '/images/showcase_overstem_audio.jpg';
const defaultMurotalCinemaImg = '/images/showcase_murotal_cinema.jpg';

// Isi link download file .RAR Loopizz Pro di sini (atau atur via Environment Variable VITE_DOWNLOAD_URL di Vercel)
const DEFAULT_DOWNLOAD_URL = '';

export interface SalesLandingPageProps {
  checkoutEndpoint?: string;
  qrisImageSrc?: string;
  logoImageSrc?: string;
  heroImageSrc?: string;
  overstemImageSrc?: string;
  murotalImageSrc?: string;
  downloadUrl?: string;
}

type FeatureCategory = 'semua' | 'video' | 'audio' | 'riset';

interface FeatureModuleItem {
  num: string;
  title: string;
  category: Exclude<FeatureCategory, 'semua'>;
  categoryLabel: string;
  summary: string;
  highlights: string[];
  icon: React.ReactNode;
}

const FEATURE_MODULES: FeatureModuleItem[] = [
  {
    num: '01',
    title: 'Workspace Studio Video Looping 4K',
    category: 'video',
    categoryLabel: 'Video Studio',
    summary:
      'Susun ratusan klip video atau gambar latar menjadi kompilasi 1 hingga 10+ jam dengan intro terpisah dan visual reaktif.',
    highlights: [
      'Video/Gambar Intro terpisah dengan pengaturan kapan musik utama mulai masuk',
      'Audio Mixer multi-track plus Sound FX ambient (hujan, ombak, api unggun, kafe)',
      'Spectrum Visualizer realtime (Bar, Wave, Circular), efek partikel, teks overlay & logo',
    ],
    icon: <Film className="w-4 h-4 text-amber-400" />,
  },
  {
    num: '02',
    title: 'Studio Murotal Al-Qur’an Otomatis',
    category: 'video',
    categoryLabel: 'Murotal & Subtitle',
    summary:
      'Produksi video murotal lengkap teks Arab, terjemahan resmi Kemenag/internasional, dan sinkronisasi ayat otomatis.',
    highlights: [
      'Katalog lengkap 114 Surah Al-Qur’an & 40+ edisi terjemahan resmi siap pakai',
      'Sinkronisasi subtitle otomatis ke audio qori berbasis acoustic & Whisper align',
      'Export super cepat: render video+audio terpisah lalu gabung Softsub (.srt) atau Hardsub GPU',
    ],
    icon: <BookOpen className="w-4 h-4 text-amber-400" />,
  },
  {
    num: '03',
    title: 'Overstem Anti-Fingerprint Siap Suno',
    category: 'audio',
    categoryLabel: 'Stem & DSP Audio',
    summary:
      'Olah audio referensi menjadi file siap cover Suno hanya dalam hitungan detik tanpa memblokir proses kerja.',
    highlights: [
      'Ambil audio YouTube cepat (~1–2 detik) dengan cache sesi otomatis & upload lokal',
      'Mode Turbo DSP Split-Phase G1 Pro 1-pass (±5–10 detik) atau AI Demucs 4-Stem',
      'Kontrol Key Transpose, Tempo Stretch, Vocal Formant, RVC & Studio Lirik BOM anti-deteksi',
    ],
    icon: <Layers className="w-4 h-4 text-amber-400" />,
  },
  {
    num: '04',
    title: 'Buat Lagu AI (Suno V6 & Cover Remix)',
    category: 'audio',
    categoryLabel: 'AI Song Maker',
    summary:
      'Hasilkan lagu orisinal maupun aransemen cover/remix langsung dari satu ruang kerja terintegrasi.',
    highlights: [
      'Mendukung mesin terbaru Suno V6, V6 Wild, V6 Mini, V5.5, V5, V4.5+, V4 hingga V3.5',
      'Kirim hasil Overstem atau Mastering 1-klik ke mode Buat Cover beserta lirik & style tags',
      'Dilengkapi Silabifikasi lirik otomatis, Remaster 5 preset, dan editor tempo/pitch cepat',
    ],
    icon: <Music className="w-4 h-4 text-amber-400" />,
  },
  {
    num: '05',
    title: 'Mastering 10-Band EQ & Audio Cutter',
    category: 'audio',
    categoryLabel: 'Audio Mastering',
    summary:
      'Perbaiki karakter suara dengan equalizer 10 pita frekuensi dan pemotong audio visual yang akurat.',
    highlights: [
      '10-Band Equalizer (31 Hz – 16 kHz), kontrol Stereo Width & 12 preset mastering studio',
      'Editor timeline waveform interaktif untuk cut, trim, copy-paste, dan susun ulang segmen',
      'Deteksi jeda hening otomatis dan ekspor potongan audio langsung ke List Download',
    ],
    icon: <Sliders className="w-4 h-4 text-amber-400" />,
  },
  {
    num: '06',
    title: 'Merger Audio Multi-Track Berkualitas Tinggi',
    category: 'audio',
    categoryLabel: 'Audio Merger',
    summary:
      'Gabungkan puluhan trek audio menjadi satu rangkaian kompilasi panjang yang mulus tanpa putus mendadak.',
    highlights: [
      '3 mode transisi: Gapless (tanpa jeda), Crossfade halus antar lagu, atau jeda hening terukur',
      'Normalisasi volume otomatis agar seluruh lagu terdengar seimbang di telinga pendengar',
      'Export langsung ke format MP3, M4A, WAV, atau FLAC hingga bitrate 320 kbps',
    ],
    icon: <Layers className="w-4 h-4 text-amber-400" />,
  },
  {
    num: '07',
    title: 'Riset YouTube Realtime & Niche Finder',
    category: 'riset',
    categoryLabel: 'Market Research',
    summary:
      'Temukan lagu, niche faceless, dan video potensial lintas negara sebelum mulai memproduksi konten.',
    highlights: [
      'Pantau Trending 50 Video, Live Terbaru, Niche Finder, dan filter channel subscriber terkecil',
      'Penyempurnaan kata kunci otomatis & Auto-Translate ID ke EN saat riset target luar negeri',
      'Analisa strategi AI, ekstrak transkrip, unduh MP4/MP3, serta kirim 1-klik ke Overstem',
    ],
    icon: <TrendingUp className="w-4 h-4 text-amber-400" />,
  },
  {
    num: '08',
    title: 'Smart Metadata Kamera & ID3 Lagu',
    category: 'riset',
    categoryLabel: 'Metadata Engine',
    summary:
      'Lengkapi setiap video hasil render dan file audio dengan identitas metadata unik yang rapi dan otentik.',
    highlights: [
      'Bank metadata kamera sinema (Sony FX3, Canon R5 C, RED, Blackmagic, DJI) + koordinat GPS',
      'Suntik otomatis ke video output tanpa pengulangan agar setiap file tetap unik',
      'Inspeksi & ganti massal tag ID3 lagu (Title, Artist, ISRC, Copyright, Encoder)',
    ],
    icon: <Database className="w-4 h-4 text-amber-400" />,
  },
  {
    num: '09',
    title: 'Direct FFmpeg Engine Ter-Bundle di .EXE',
    category: 'video',
    categoryLabel: 'High-Speed Render',
    summary:
      'Tidak perlu repot menginstal atau mengatur PATH FFmpeg secara manual—langsung jalan sejak dibuka.',
    highlights: [
      'Binary FFmpeg & FFprobe sudah tertanam di dalam aplikasi desktop Windows (.exe)',
      'Mode Stream Copy (-c:v copy) hemat CPU untuk merender video durasi panjang hingga 4K 60fps',
      'Dukungan akselerasi GPU NVIDIA NVENC, Intel QSV, AMD AMF, log realtime & buka folder otomatis',
    ],
    icon: <Cpu className="w-4 h-4 text-amber-400" />,
  },
  {
    num: '10',
    title: 'Suno Downloader & List Download Terpadu',
    category: 'riset',
    categoryLabel: 'Asset Manager',
    summary:
      'Simpan musik hasil generate beserta lirik dan videonya, lalu kelola semua aset unduhan dalam satu layar.',
    highlights: [
      'Download MP4, audio MP3/WAV, dan teks lirik beserta style prompt langsung dari tautan Suno',
      'Satukan semua hasil unduhan Suno, Riset YT, dan Audio Cutter dalam satu pemutar lokal',
      'Kirim aset audio ke Workspace video atau Audio Studio Overstem tanpa mencari folder manual',
    ],
    icon: <Disc3 className="w-4 h-4 text-amber-400" />,
  },
  {
    num: '11',
    title: 'Upload YouTube OAuth, AI Thumbnail & Vault',
    category: 'riset',
    categoryLabel: 'Publish & Security',
    summary:
      'Siapkan paket publikasi YouTube lengkap dengan judul SEO, chapter timestamp, dan thumbnail siap unggah.',
    highlights: [
      'Generator Judul, Deskripsi, Chapter Timestamp otomatis & Tag SEO berbasis AI',
      'AI Thumbnail Builder resolusi HD 1280×720 bawaan yang siap simpan ke PNG',
      'Multi-API Key Vault terenkripsi AES-256-GCM (HWID-locked) dengan rotasi otomatis',
    ],
    icon: <Youtube className="w-4 h-4 text-amber-400" />,
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Riset & Ambil Referensi',
    desc: 'Cari topik musik atau konten trending lintas negara lewat Riset YT, lalu tarik audio referensi dalam hitungan detik.',
  },
  {
    step: '02',
    title: 'Olah Audio & Buat Musik AI',
    desc: 'Proses vokal di Overstem, buat lagu atau cover Suno V6, potong dengan Cutter, dan rapikan di Mastering 10-Band EQ.',
  },
  {
    step: '03',
    title: 'Render Video Looping / Murotal',
    desc: 'Gabungkan video latar, spectrum visualizer, efek hujan/partikel, atau subtitle Al-Qur’an langsung via FFmpeg ter-bundle.',
  },
  {
    step: '04',
    title: 'Lengkapi Metadata & Tayangkan',
    desc: 'Suntik metadata unik, buat thumbnail 1280×720 dan deskripsi chapter otomatis, lalu publikasikan langsung ke YouTube.',
  },
];

const WHATSAPP_ADMIN_DISPLAY = '085641231020';
const WHATSAPP_ADMIN_INTL = '6285641231020';
const PRODUCT_PRICE = 100000;
const PRODUCT_NAME = 'Loopizz Pro v3.0 — Lisensi Resmi';

function formatRupiah(val: number): string {
  return `Rp ${val.toLocaleString('id-ID')}`;
}

function normalizeWhatsappNumber(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

async function compressProofFileToDataUrl(
  file: File
): Promise<{ base64: string; mimeType: string; filename: string; previewUrl: string }> {
  if (!file.type.startsWith('image/')) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        resolve({
          base64,
          mimeType: file.type || 'application/octet-stream',
          filename: file.name,
          previewUrl: result,
        });
      };
      reader.onerror = () => reject(new Error('Gagal membaca file bukti pembayaran.'));
      reader.readAsDataURL(file);
    });
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca gambar bukti pembayaran.'));
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => {
        const base64 = rawDataUrl.includes(',') ? rawDataUrl.split(',')[1] : rawDataUrl;
        resolve({
          base64,
          mimeType: file.type || 'image/jpeg',
          filename: file.name,
          previewUrl: rawDataUrl,
        });
      };
      img.onload = () => {
        const maxSide = 1400;
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        if (width > maxSide || height > maxSide) {
          const ratio = Math.min(maxSide / width, maxSide / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const base64 = rawDataUrl.includes(',') ? rawDataUrl.split(',')[1] : rawDataUrl;
          resolve({
            base64,
            mimeType: file.type || 'image/jpeg',
            filename: file.name,
            previewUrl: rawDataUrl,
          });
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const base64 = jpegDataUrl.split(',')[1] || '';
        const cleanBaseName = file.name.replace(/\.[^.]+$/, '') || 'bukti_bayar';
        resolve({
          base64,
          mimeType: 'image/jpeg',
          filename: `${cleanBaseName}.jpg`,
          previewUrl: jpegDataUrl,
        });
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export const SalesLandingPage: React.FC<SalesLandingPageProps> = ({
  checkoutEndpoint = '/api/checkout',
  qrisImageSrc = '/images/qris_loopizz.jpeg',
  logoImageSrc = '/images/logo_loopizz.png',
  heroImageSrc = defaultHeroStudioImg,
  overstemImageSrc = defaultOverstemAudioImg,
  murotalImageSrc = defaultMurotalCinemaImg,
  downloadUrl,
}) => {
  const resolvedDownloadUrl = String(
    downloadUrl ||
      (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_DOWNLOAD_URL) ||
      DEFAULT_DOWNLOAD_URL ||
      ''
  ).trim();

  const [activeCategory, setActiveCategory] = useState<FeatureCategory>('semua');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [overstemImgFailed, setOverstemImgFailed] = useState(false);
  const [murotalImgFailed, setMurotalImgFailed] = useState(false);
  const [qrisImgFailed, setQrisImgFailed] = useState(false);

  // Checkout state
  const [nama, setNama] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [hwid, setHwid] = useState('');
  const [catatan, setCatatan] = useState('');
  const [proofFile, setProofFile] = useState<{
    filename: string;
    mimeType: string;
    base64: string;
    previewUrl: string;
    originalSize: number;
  } | null>(null);
  const [isDraggingProof, setIsDraggingProof] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedWaText, setCopiedWaText] = useState(false);

  const [submittedOrder, setSubmittedOrder] = useState<{
    orderId: string;
    nama: string;
    email: string;
    whatsapp: string;
    hwid: string;
    nominal: number;
    savedToGoogleSheet: boolean;
    sheetNote?: string;
    driveProofUrl?: string;
    whatsappUrl: string;
    whatsappMessage: string;
    timestampWib: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredModules = useMemo(() => {
    if (activeCategory === 'semua') return FEATURE_MODULES;
    return FEATURE_MODULES.filter((m) => m.category === activeCategory);
  }, [activeCategory]);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSelectProofFile = async (file: File | undefined | null) => {
    if (!file) return;
    setFormError(null);
    const maxRawBytes = 10 * 1024 * 1024; // 10 MB input limit before compression
    if (file.size > maxRawBytes) {
      setFormError('Ukuran file bukti pembayaran terlalu besar (maksimal 10 MB).');
      return;
    }
    if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
      setFormError('Format bukti pembayaran harus berupa gambar (JPG, PNG, WEBP) atau PDF.');
      return;
    }
    try {
      const processed = await compressProofFileToDataUrl(file);
      setProofFile({
        filename: processed.filename,
        mimeType: processed.mimeType,
        base64: processed.base64,
        previewUrl: processed.previewUrl,
        originalSize: file.size,
      });
    } catch (err: any) {
      setFormError(err?.message || 'Gagal memproses file bukti pembayaran.');
    }
  };

  const buildWhatsappConfirmMessage = (params: {
    orderId: string;
    nama: string;
    email: string;
    whatsapp: string;
    hwid: string;
    driveProofUrl?: string;
  }) => {
    const lines = [
      'Halo Admin Loopizz Pro, saya sudah melakukan pembayaran QRIS.',
      '',
      `Order ID: ${params.orderId}`,
      `Produk: ${PRODUCT_NAME}`,
      `Nominal: ${formatRupiah(PRODUCT_PRICE)}`,
      `Nama: ${params.nama}`,
      `No. WhatsApp: ${params.whatsapp}`,
      `Email: ${params.email}`,
      `Nomor HWID: ${params.hwid}`,
      params.driveProofUrl ? `Bukti Bayar: ${params.driveProofUrl}` : 'Bukti Pembayaran: Sudah diupload di halaman checkout.',
      '',
      'Mohon bantu verifikasi dan kirimkan Kode Lisensi Loopizz Pro ke nomor WhatsApp saya. Terima kasih.',
    ];
    return lines.join('\n');
  };

  const handleSubmitCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanNama = nama.trim();
    const cleanEmail = email.trim();
    const cleanWa = whatsapp.trim();
    const cleanHwid = hwid.trim().toUpperCase();

    if (cleanNama.length < 2) {
      setFormError('Masukkan nama lengkap Anda (minimal 2 karakter).');
      return;
    }
    const normalizedDigits = normalizeWhatsappNumber(cleanWa);
    if (normalizedDigits.length < 9 || normalizedDigits.length > 15) {
      setFormError('Nomor WhatsApp tidak valid. Masukkan nomor aktif seperti 0812xxxxxxxx.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Format email tidak valid.');
      return;
    }
    if (cleanHwid.length < 4) {
      setFormError('Nomor HWID wajib diisi. Buka Loopizz Pro 3.0.0.exe lalu salin HWID Anda.');
      return;
    }
    if (!proofFile || !proofFile.base64) {
      setFormError('Unggah bukti pembayaran QRIS terlebih dahulu sebelum mengirim pesanan.');
      return;
    }

    setIsSubmitting(true);
    try {
      const resp = await fetch(checkoutEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nama: cleanNama,
          email: cleanEmail,
          whatsapp: cleanWa,
          whatsappNormalized: normalizedDigits,
          hwid: cleanHwid,
          produk: PRODUCT_NAME,
          nominal: PRODUCT_PRICE,
          catatan: catatan.trim(),
          buktiPembayaranBase64: proofFile.base64,
          buktiFilename: proofFile.filename,
          buktiMimeType: proofFile.mimeType,
          sourceUrl: typeof window !== 'undefined' ? window.location.href : '',
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || 'Gagal menyimpan data pesanan. Silakan periksa koneksi Anda dan coba lagi.');
      }

      const orderId = String(data.orderId || `LPZ-${Date.now()}`);
      const waMsg = buildWhatsappConfirmMessage({
        orderId,
        nama: cleanNama,
        email: cleanEmail,
        whatsapp: cleanWa,
        hwid: cleanHwid,
        driveProofUrl: data.driveProofUrl || '',
      });
      const waUrl =
        data.whatsappUrl ||
        `https://wa.me/${WHATSAPP_ADMIN_INTL}?text=${encodeURIComponent(waMsg)}`;

      setSubmittedOrder({
        orderId,
        nama: cleanNama,
        email: cleanEmail,
        whatsapp: cleanWa,
        hwid: cleanHwid,
        nominal: PRODUCT_PRICE,
        savedToGoogleSheet: Boolean(data.savedToGoogleSheet),
        sheetNote: data.sheetNote || '',
        driveProofUrl: data.driveProofUrl || '',
        whatsappUrl: waUrl,
        whatsappMessage: waMsg,
        timestampWib: data.timestampWib || new Date().toLocaleString('id-ID'),
      });
    } catch (err: any) {
      setFormError(err?.message || 'Terjadi kendala saat mengirim pesanan.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyWhatsappText = () => {
    if (!submittedOrder?.whatsappMessage) return;
    navigator.clipboard?.writeText(submittedOrder.whatsappMessage).catch(() => {});
    setCopiedWaText(true);
    setTimeout(() => setCopiedWaText(false), 2000);
  };

  const handleResetNewOrder = () => {
    setSubmittedOrder(null);
    setNama('');
    setEmail('');
    setWhatsapp('');
    setHwid('');
    setCatatan('');
    setProofFile(null);
    setFormError(null);
  };

  return (
    <div
      className="min-h-screen bg-[#09090B] text-zinc-100 antialiased"
      style={{ fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif" }}
    >
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-[#09090B]/90 backdrop-blur-md">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-8">
          {/* Zone 1: Single clean wordmark */}
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
            style={{ fontFamily: "'Outfit', 'Plus Jakarta Sans', sans-serif" }}
          >
            Loopizz Pro
          </a>

          {/* Zone 2: 4 single-line text nav links */}
          <nav
            aria-label="Navigasi Halaman"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-400"
          >
            <button
              type="button"
              onClick={() => scrollToSection('fitur')}
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Fitur
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('alur-kerja')}
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Alur Kerja
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('cara-beli')}
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Cara Pembelian
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('harga')}
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Harga
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('checkout')}
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Checkout
            </button>
          </nav>

          {/* Zone 3: 1 Primary CTA */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => scrollToSection('checkout')}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs sm:text-sm rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              Beli Rp 100.000
            </button>
          </div>
        </div>
      </header>

      {/* SECTION 1: HERO PROPOSITION */}
      <main id="top">
        <section className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            {/* Left Copy Column */}
            <div className="lg:col-span-6 flex flex-col justify-center gap-5">
              <div className="text-xs font-medium text-zinc-400 tracking-wide">
                <span>Aplikasi Desktop Windows 64-bit</span>
                <span aria-hidden="true" className="mx-2 text-zinc-600">·</span>
                <span>FFmpeg Ter-bundle</span>
                <span aria-hidden="true" className="mx-2 text-zinc-600">·</span>
                <span>Sekali Bayar</span>
              </div>

              <h1
                className="font-bold tracking-tight text-white leading-[1.12] max-w-2xl"
                style={{
                  fontFamily: "'Outfit', 'Plus Jakarta Sans', sans-serif",
                  fontSize: 'clamp(2.15rem, 3.8vw, 3.4rem)',
                  textWrap: 'balance',
                }}
              >
                Satu Studio Desktop untuk Produksi Video Looping, Musik AI &amp; Konten Murotal.
              </h1>

              <p className="text-sm sm:text-base text-zinc-300 leading-relaxed max-w-xl">
                Hentikan kebiasaan membuka 7 aplikasi berbeda setiap kali memproduksi konten YouTube.
                Loopizz Pro menyatukan riset video trending, pemrosesan audio siap Suno, pembuatan lagu
                AI Suno V6, studio murotal Al-Qur’an otomatis, mastering 10-band EQ, hingga render video
                panjang 4K langsung ke dalam satu ruang kerja cepat.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => scrollToSection('checkout')}
                  className="px-6 py-3 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-sm rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  <span>Pesan Sekarang — Rp 100.000</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('fitur')}
                  className="px-5 py-3 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 font-semibold text-sm rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Lihat 11 Fitur Lengkap
                </button>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-zinc-400">
                <span className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Tanpa install FFmpeg manual</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Render lokal penuh di PC Windows</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Aktivasi cepat via WhatsApp</span>
                </span>
              </div>
            </div>

            {/* Right Dominant Focal Visual (16:9 / Full-Stretch Desktop Showcase) */}
            <div className="lg:col-span-6 flex">
              <div className="relative w-full min-h-[280px] lg:min-h-[420px] rounded-xl overflow-hidden border border-zinc-800 bg-zinc-900">
                {!heroImgFailed ? (
                  <img
                    src={heroImageSrc}
                    alt="Ruang kerja produksi video looping dan audio studio Loopizz Pro"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full lg:h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full min-h-[320px] bg-gradient-to-br from-zinc-900 via-zinc-950 to-amber-950/30 flex flex-col items-center justify-center p-8 text-center">
                    <img
                      src={logoImageSrc}
                      alt="Logo Loopizz Pro"
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-xl mb-4 object-cover"
                    />
                    <p className="text-sm font-semibold text-white">Loopizz Pro v3.0 Studio</p>
                    <p className="text-xs text-zinc-400 mt-1">All-in-One Creator Workstation</p>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent pointer-events-none" />
                <div className="absolute bottom-0 inset-x-0 p-5 flex items-end justify-between gap-4">
                  <div>
                    <div className="text-xs text-amber-400 font-semibold">
                      11 Modul Terpadu · Zero Setup
                    </div>
                    <p className="text-sm font-semibold text-white mt-0.5">
                      Riset YouTube, Overstem, Suno V6, Murotal &amp; Render FFmpeg dalam satu aplikasi.
                    </p>
                  </div>
                  <img
                    src={logoImageSrc}
                    alt="Logo Loopizz Pro"
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-lg object-cover border border-zinc-700/80 shrink-0 hidden sm:block"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 4-Column Quantitative Proof Strip Below Hero */}
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 border-t border-b border-zinc-800 divide-y lg:divide-y-0 lg:divide-x divide-zinc-800">
            <div className="py-5 pr-4 lg:px-6 first:pl-0">
              <div className="text-2xl font-bold text-white font-mono tabular-nums">11 Modul</div>
              <div className="text-xs text-zinc-400 mt-1">
                Alat produksi riset, audio AI, murotal, hingga upload YouTube
              </div>
            </div>
            <div className="py-5 pl-4 lg:px-6">
              <div className="text-2xl font-bold text-white font-mono tabular-nums">~1,7 Detik</div>
              <div className="text-xs text-zinc-400 mt-1">
                Kecepatan tarik audio referensi &amp; proses Turbo DSP 1-Pass
              </div>
            </div>
            <div className="py-5 pr-4 lg:px-6">
              <div className="text-2xl font-bold text-white font-mono tabular-nums">4K 60fps</div>
              <div className="text-xs text-zinc-400 mt-1">
                Render video looping 1–10+ jam mode Stream Copy &amp; akselerasi GPU
              </div>
            </div>
            <div className="py-5 pl-4 lg:px-6 last:pr-0">
              <div className="text-2xl font-bold text-amber-400 font-mono tabular-nums">Rp 100.000</div>
              <div className="text-xs text-zinc-400 mt-1">
                Harga khusus promo sekali bayar tanpa biaya langganan bulanan
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: CORE SHOWCASE & 11 COMPLETE CAPABILITIES */}
        <section id="fitur" className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 border-t border-zinc-900">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
            <div className="max-w-2xl">
              <div className="text-xs font-semibold text-amber-400 tracking-wide">
                Kemampuan Studio Terlengkap
              </div>
              <h2
                className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1.5"
                style={{ fontFamily: "'Outfit', 'Plus Jakarta Sans', sans-serif", textWrap: 'balance' }}
              >
                Semua Alat Produksi Konten YouTube &amp; Musik AI dalam Satu Aplikasi Ringan.
              </h2>
            </div>

            {/* Interactive Category Filter Segmented Bar */}
            <div
              role="tablist"
              aria-label="Filter Kategori Fitur"
              className="flex flex-wrap items-center gap-1 p-1 bg-zinc-900 border border-zinc-800 rounded-lg shrink-0"
            >
              {[
                { id: 'semua' as const, label: 'Semua (11)' },
                { id: 'video' as const, label: 'Video & Murotal' },
                { id: 'audio' as const, label: 'Musik & Audio AI' },
                { id: 'riset' as const, label: 'Riset & Publikasi' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveCategory(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    activeCategory === tab.id
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Asymmetric Marquee Showcase Row (Two 4:3 Visual Deep-Dives) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-10">
            <article className="lg:col-span-6 bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden flex flex-col">
              <div className="aspect-[4/3] w-full overflow-hidden bg-zinc-900">
                {!overstemImgFailed ? (
                  <img
                    src={overstemImageSrc}
                    alt="Perangkat audio studio untuk Overstem dan Suno V6"
                    referrerPolicy="no-referrer"
                    onError={() => setOverstemImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-zinc-900 to-zinc-950 flex items-center justify-center p-6">
                    <Music className="w-10 h-10 text-amber-400" />
                  </div>
                )}
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <div className="text-xs text-zinc-400">
                    <span>Overstem Turbo DSP</span>
                    <span aria-hidden="true" className="mx-2 text-zinc-600">·</span>
                    <span>Suno V6 Engine</span>
                  </div>
                  <h3 className="text-lg font-bold text-white mt-1.5">
                    Dari Link YouTube ke Audio Siap Cover Suno dalam Hitungan Detik
                  </h3>
                  <p className="text-sm text-zinc-400 mt-2 leading-relaxed">
                    Ambil audio referensi langsung dari Riset YT atau tempel tautan YouTube, proses dengan
                    Split-Phase G1 Pro dan preset Suno Rekomendasi All, lalu kirim beserta lirik anti-deteksi
                    ke mesin lagu AI Suno V6 tanpa pindah folder manual.
                  </p>
                </div>
              </div>
            </article>

            <article className="lg:col-span-6 bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden flex flex-col">
              <div className="aspect-[4/3] w-full overflow-hidden bg-zinc-900">
                {!murotalImgFailed ? (
                  <img
                    src={murotalImageSrc}
                    alt="Latar sinematik visual partikel emas untuk video looping dan murotal"
                    referrerPolicy="no-referrer"
                    onError={() => setMurotalImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-zinc-900 to-zinc-950 flex items-center justify-center p-6">
                    <Film className="w-10 h-10 text-amber-400" />
                  </div>
                )}
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <div className="text-xs text-zinc-400">
                    <span>Murotal Studio</span>
                    <span aria-hidden="true" className="mx-2 text-zinc-600">·</span>
                    <span>Video Looping 4K</span>
                  </div>
                  <h3 className="text-lg font-bold text-white mt-1.5">
                    Video Musik 10 Jam &amp; Murotal Al-Qur’an Lengkap dengan Subtitle Terpisah
                  </h3>
                  <p className="text-sm text-zinc-400 mt-2 leading-relaxed">
                    Pilih 114 surah Al-Qur’an lengkap terjemahan resmi, sinkronkan otomatis dengan audio qori,
                    lalu render cepat video looping latar bersama softsub (.srt) atau hardsub GPU sekaligus.
                  </p>
                </div>
              </div>
            </article>
          </div>

          {/* Complete 11-Module Capabilities Grid (Clean Editorial Numbering, Single Elevation) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredModules.map((mod) => (
              <div
                key={mod.num}
                className="bg-[#111114] border border-zinc-800/90 rounded-xl p-5 sm:p-6 flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs text-zinc-400">
                    <span className="font-mono font-bold text-amber-400 tabular-nums">{mod.num}.</span>
                    <span aria-hidden="true" className="text-zinc-600">/</span>
                    <span>{mod.categoryLabel}</span>
                  </div>
                  {mod.icon}
                </div>

                <div>
                  <h3 className="text-base font-bold text-white">{mod.title}</h3>
                  <p className="text-xs sm:text-sm text-zinc-400 mt-1.5 leading-relaxed">{mod.summary}</p>
                </div>

                <ul className="space-y-2 pt-2 border-t border-zinc-800/70 text-xs text-zinc-300">
                  {mod.highlights.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 3: ALUR KERJA & KESIAPAN PERANGKAT */}
        <section id="alur-kerja" className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 border-t border-zinc-900">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5">
              <div className="text-xs font-semibold text-amber-400 tracking-wide">
                Alur Produksi 1-Klik
              </div>
              <h2
                className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1.5"
                style={{ fontFamily: "'Outfit', 'Plus Jakarta Sans', sans-serif", textWrap: 'balance' }}
              >
                Dari Ide Konten Hingga File Siap Upload YouTube Tanpa Pindah Folder.
              </h2>
              <p className="text-sm text-zinc-400 mt-3 leading-relaxed">
                Cocok untuk kreator channel lofi, sholawat, relaksasi hujan, musik AI Suno, video murotal
                Al-Qur’an, serta tim produksi banyak channel faceless.
              </p>

              <div className="mt-6 p-5 bg-[#111114] border border-zinc-800 rounded-xl space-y-2.5 text-xs text-zinc-300">
                <div className="font-bold text-white text-sm">Spesifikasi Komputer Windows</div>
                <div className="flex justify-between gap-3 py-1 border-b border-zinc-800/70">
                  <span className="text-zinc-400">Sistem Operasi</span>
                  <span className="font-medium text-white">Windows 10 / 11 (64-bit)</span>
                </div>
                <div className="flex justify-between gap-3 py-1 border-b border-zinc-800/70">
                  <span className="text-zinc-400">Prosesor &amp; RAM</span>
                  <span className="font-medium text-white">4-Core CPU · Min. 8 GB RAM</span>
                </div>
                <div className="flex justify-between gap-3 py-1">
                  <span className="text-zinc-400">FFmpeg &amp; FFprobe</span>
                  <span className="font-medium text-amber-400">Sudah Ter-bundle (Tinggal Pakai)</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {WORKFLOW_STEPS.map((w) => (
                <div
                  key={w.step}
                  className="bg-[#111114] border border-zinc-800 rounded-xl p-5 flex flex-col gap-2"
                >
                  <div className="font-mono text-sm font-bold text-amber-400 tabular-nums">{w.step}.</div>
                  <h3 className="text-base font-bold text-white">{w.title}</h3>
                  <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">{w.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 4: HARGA PENAWARAN KHUSUS */}
        <section id="harga" className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 border-t border-zinc-900">
          <div className="bg-[#111114] border border-zinc-800 rounded-xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="text-xs font-semibold text-amber-400 tracking-wide">
                Penawaran Akses Penuh · Tanpa Biaya Bulanan
              </div>
              <h2
                className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
                style={{ fontFamily: "'Outfit', 'Plus Jakarta Sans', sans-serif", textWrap: 'balance' }}
              >
                Miliki Seluruh 11 Modul Loopizz Pro v3.0 Hanya Rp 100.000 Sekali Bayar.
              </h2>
              <p className="text-sm text-zinc-400 leading-relaxed max-w-2xl">
                Dapatkan aplikasi desktop Windows siap pakai (.exe) lengkap dengan mesin FFmpeg tertanam,
                panduan pemakaian lengkap, serta bantuan aktivasi kunci lisensi langsung melalui WhatsApp.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 text-xs text-zinc-200">
                {[
                  'Aplikasi Desktop Windows (.exe Installer & Portable)',
                  'Akses penuh ke seluruh 11 modul studio v3.0',
                  'FFmpeg & FFprobe sudah termasuk di dalam paket',
                  'Overstem Turbo DSP + Support Demucs & Suno V6',
                  'Studio Murotal 114 Surah + Ekspor Softsub & Hardsub',
                  'Dukungan aktivasi & tanya jawab via WhatsApp',
                ].map((benefit, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>{benefit}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 bg-zinc-950 border border-zinc-800 rounded-xl p-6 flex flex-col gap-4">
              <div className="text-xs text-zinc-400">
                <span>Paket Lisensi Resmi</span>
                <span aria-hidden="true" className="mx-2 text-zinc-600">·</span>
                <span>Aktivasi HWID</span>
              </div>
              <div className="flex items-baseline gap-3">
                <span className="text-4xl font-bold text-white font-mono tabular-nums">Rp 100.000</span>
                <span className="text-sm text-zinc-500 line-through font-mono tabular-nums">Rp 250.000</span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Pembayaran instan melalui Scan QRIS dari aplikasi bank atau dompet digital mana saja. Unggah
                bukti transfer di form checkout di bawah untuk verifikasi cepat.
              </p>
              <button
                type="button"
                onClick={() => scrollToSection('checkout')}
                className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-sm rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <span>Lanjut ke Pembayaran QRIS</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* SECTION 5: CARA PEMBELIAN & AKTIVASI LISENSI */}
        <section id="cara-beli" className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 border-t border-zinc-900">
          <div className="max-w-2xl mb-8">
            <div className="text-xs font-semibold text-amber-400 tracking-wide">
              Panduan Pembelian Resmi
            </div>
            <h2
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1.5"
              style={{ fontFamily: "'Outfit', 'Plus Jakarta Sans', sans-serif", textWrap: 'balance' }}
            >
              Cara Pembelian Loopizz Pro 3.0.0
            </h2>
            <p className="text-sm text-zinc-400 mt-2 leading-relaxed">
              Ikuti 5 langkah mudah di bawah ini agar Anda mendapatkan Nomor HWID dari aplikasi sebelum
              mengisi formulir checkout.
            </p>
          </div>

          <div className="bg-[#111114] border border-zinc-800 rounded-xl divide-y divide-zinc-800/80">
            <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-4">
                <span className="font-mono text-sm font-bold text-amber-400 tabular-nums shrink-0 mt-0.5">
                  01.
                </span>
                <div>
                  <div className="text-sm sm:text-base font-semibold text-white">
                    Download Loopizz Pro disini ({' '}
                    {resolvedDownloadUrl ? (
                      <a
                        href={resolvedDownloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-amber-400 hover:text-amber-300 underline underline-offset-4"
                      >
                        Klik Link Download Loopizz Pro
                      </a>
                    ) : (
                      <span className="font-mono text-amber-400">&nbsp;&nbsp;&nbsp;</span>
                    )}{' '}
                    )
                  </div>
                  <p className="text-xs text-zinc-400 mt-1">
                    Unduh file arsip aplikasi Loopizz Pro (.rar) terlebih dahulu ke komputer Windows Anda.
                  </p>
                </div>
              </div>

              {resolvedDownloadUrl && (
                <a
                  href={resolvedDownloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Loopizz Pro</span>
                </a>
              )}
            </div>

            <div className="p-5 sm:p-6 flex items-start gap-4">
              <span className="font-mono text-sm font-bold text-amber-400 tabular-nums shrink-0 mt-0.5">
                02.
              </span>
              <div>
                <div className="text-sm sm:text-base font-semibold text-white">
                  Ekstrak Rar dan buka{' '}
                  <span className="font-mono text-amber-300">Loopizz Pro 3.0.0.exe</span>
                </div>
                <p className="text-xs text-zinc-400 mt-1">
                  Ekstrak seluruh isi file .rar menggunakan WinRAR/7-Zip, lalu jalankan{' '}
                  <span className="font-mono text-zinc-200">Loopizz Pro 3.0.0.exe</span>.
                </p>
              </div>
            </div>

            <div className="p-5 sm:p-6 flex items-start gap-4">
              <span className="font-mono text-sm font-bold text-amber-400 tabular-nums shrink-0 mt-0.5">
                03.
              </span>
              <div>
                <div className="text-sm sm:text-base font-semibold text-white flex items-center gap-2 flex-wrap">
                  <span>Salin HWID</span>
                  <ClipboardCopy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                </div>
                <p className="text-xs text-zinc-400 mt-1">
                  Pada layar aktivasi yang tampil di aplikasi, salin kode Hardware ID (HWID) perangkat Anda.
                </p>
              </div>
            </div>

            <div className="p-5 sm:p-6 flex items-start gap-4">
              <span className="font-mono text-sm font-bold text-amber-400 tabular-nums shrink-0 mt-0.5">
                04.
              </span>
              <div>
                <div className="text-sm sm:text-base font-semibold text-white">
                  Silahkan Buat Pembelian di Formulir Checkout: Tulis Nama, Nomor WhatsApp, Alamat Email,
                  Nomor HWID dan Upload Bukti Pembayaran, lalu Kirim Pesanan
                </div>
                <p className="text-xs text-zinc-400 mt-1">
                  Pastikan Nomor HWID dan bukti transfer QRIS Rp 100.000 sudah benar sebelum menekan tombol kirim.
                </p>
              </div>
            </div>

            <div className="p-5 sm:p-6 flex items-start gap-4">
              <span className="font-mono text-sm font-bold text-amber-400 tabular-nums shrink-0 mt-0.5">
                05.
              </span>
              <div>
                <div className="text-sm sm:text-base font-semibold text-white">
                  Admin akan memproses pembelian dan mengirim Kode Lisensi ke Nomor WhatsApp Anda
                </div>
                <p className="text-xs text-zinc-400 mt-1">
                  Setelah pembayaran terverifikasi, kode lisensi resmi khusus HWID Anda langsung dikirimkan ke
                  WhatsApp Anda.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 6: HALAMAN CHECKOUT + SCAN QRIS + UPLOAD BUKTI + GOOGLE SHEET */}
        <section id="checkout" className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-8 pb-16 border-t border-zinc-900">
          <div className="max-w-2xl mb-8">
            <div className="text-xs font-semibold text-amber-400 tracking-wide">
              Checkout &amp; Konfirmasi Pembayaran
            </div>
            <h2
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1.5"
              style={{ fontFamily: "'Outfit', 'Plus Jakarta Sans', sans-serif", textWrap: 'balance' }}
            >
              Selesaikan Pembayaran QRIS Rp 100.000 &amp; Unggah Bukti Transfer.
            </h2>
            <p className="text-sm text-zinc-400 mt-2 leading-relaxed">
              Lengkapi formulir checkout beserta Nomor HWID Anda di bawah ini, lakukan scan kode QRIS,
              lalu unggah bukti pembayaran dan klik Kirim Pesanan.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* LEFT 5 COLS: QRIS SCAN PAYMENT CARD */}
            <div className="lg:col-span-5 bg-[#111114] border border-zinc-800 rounded-xl p-6 flex flex-col gap-5">
              <div className="flex items-center justify-between gap-2 pb-4 border-b border-zinc-800">
                <div>
                  <div className="text-sm font-bold text-white">Pembayaran Scan QRIS</div>
                  <div className="text-xs text-zinc-400 mt-0.5">Mendukung semua e-wallet &amp; m-banking</div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-zinc-400">Total Bayar</div>
                  <div className="text-lg font-bold text-amber-400 font-mono tabular-nums">
                    {formatRupiah(PRODUCT_PRICE)}
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl p-4 flex flex-col items-center justify-center border border-zinc-700">
                {!qrisImgFailed ? (
                  <img
                    src={qrisImageSrc}
                    alt="QRIS Pembayaran Resmi Loopizz Pro Rp 100.000"
                    referrerPolicy="no-referrer"
                    onError={() => setQrisImgFailed(true)}
                    className="w-full max-w-[290px] aspect-square object-contain rounded"
                  />
                ) : (
                  <div className="w-full max-w-[290px] aspect-square bg-zinc-100 rounded flex flex-col items-center justify-center text-center p-4 text-zinc-700">
                    <AlertCircle className="w-8 h-8 text-amber-600 mb-2" />
                    <p className="text-xs font-semibold">Gambar QRIS gagal dimuat.</p>
                    <p className="text-[11px] mt-1">Hubungi WhatsApp {WHATSAPP_ADMIN_DISPLAY} untuk kirim ulang QRIS.</p>
                  </div>
                )}
              </div>

              <a
                href={qrisImageSrc}
                download="QRIS_Loopizz_Pro_100rb.jpeg"
                className="w-full py-2.5 px-4 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Download className="w-4 h-4 text-amber-400" />
                <span>Simpan / Download Gambar QRIS</span>
              </a>

              <div className="space-y-2 text-xs text-zinc-400 pt-1">
                <div className="font-semibold text-zinc-200">Cara Bayar Cepat:</div>
                <p>1. Buka GoPay, OVO, DANA, ShopeePay, BCA/BRI/Mandiri/BNI Mobile, atau LinkAja.</p>
                <p>
                  2. Scan kode QRIS di atas (atau upload gambar QRIS dari galeri HP) lalu masukkan nominal{' '}
                  <strong className="text-white font-mono tabular-nums">Rp 100.000</strong>.
                </p>
                <p>3. Screenshot bukti berhasil transfer lalu unggah pada formulir di samping.</p>
              </div>
            </div>

            {/* RIGHT 7 COLS: CHECKOUT FORM & UPLOAD BUKTI PEMBAYARAN */}
            <div className="lg:col-span-7 bg-[#111114] border border-zinc-800 rounded-xl p-6 sm:p-7">
              {submittedOrder ? (
                <div className="flex flex-col gap-5">
                  <div className="flex items-start gap-3 pb-4 border-b border-zinc-800">
                    <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <h3 className="text-lg font-bold text-white">
                        Pesanan &amp; Bukti Pembayaran Berhasil Dikirim
                      </h3>
                      <p className="text-xs sm:text-sm text-zinc-400 mt-1">
                        {submittedOrder.savedToGoogleSheet
                          ? 'Data pesanan Anda sudah tercatat otomatis di database Google Sheet. Klik tombol di bawah untuk langsung mengonfirmasi via WhatsApp admin.'
                          : 'Pesanan Anda telah dibuat. Klik tombol di bawah ini untuk langsung mengirimkan konfirmasi pesanan ke WhatsApp admin 085641231020.'}
                      </p>
                    </div>
                  </div>

                  <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-2.5 text-xs">
                    <div className="flex justify-between gap-4 py-1 border-b border-zinc-900">
                      <span className="text-zinc-400">Order ID</span>
                      <span className="font-mono font-bold text-amber-400 tabular-nums">
                        {submittedOrder.orderId}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4 py-1 border-b border-zinc-900">
                      <span className="text-zinc-400">Waktu Pengajuan</span>
                      <span className="text-zinc-200 tabular-nums">{submittedOrder.timestampWib}</span>
                    </div>
                    <div className="flex justify-between gap-4 py-1 border-b border-zinc-900">
                      <span className="text-zinc-400">Nama Pembeli</span>
                      <span className="font-semibold text-white">{submittedOrder.nama}</span>
                    </div>
                    <div className="flex justify-between gap-4 py-1 border-b border-zinc-900">
                      <span className="text-zinc-400">Email Penerima</span>
                      <span className="text-zinc-200">{submittedOrder.email}</span>
                    </div>
                    <div className="flex justify-between gap-4 py-1 border-b border-zinc-900">
                      <span className="text-zinc-400">Nomor WhatsApp</span>
                      <span className="font-mono text-zinc-200 tabular-nums">{submittedOrder.whatsapp}</span>
                    </div>
                    <div className="flex justify-between gap-4 py-1 border-b border-zinc-900">
                      <span className="text-zinc-400">Nomor HWID</span>
                      <span className="font-mono font-semibold text-amber-300 tabular-nums">
                        {submittedOrder.hwid}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4 py-1">
                      <span className="text-zinc-400">Total Pembayaran</span>
                      <span className="font-mono font-bold text-white tabular-nums">
                        {formatRupiah(submittedOrder.nominal)}
                      </span>
                    </div>
                  </div>

                  {submittedOrder.sheetNote && !submittedOrder.savedToGoogleSheet && (
                    <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-lg text-xs text-amber-200 leading-relaxed">
                      <strong>Info Admin:</strong> {submittedOrder.sheetNote}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-3">
                    <a
                      href={submittedOrder.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 py-3.5 px-5 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-sm rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Konfirmasi ke WhatsApp ({WHATSAPP_ADMIN_DISPLAY})</span>
                    </a>

                    <button
                      type="button"
                      onClick={handleCopyWhatsappText}
                      className="py-3.5 px-4 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {copiedWaText ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                      <span>{copiedWaText ? 'Teks Disalin' : 'Salin Format WA'}</span>
                    </button>
                  </div>

                  <div className="pt-2 flex items-center justify-between text-xs text-zinc-500">
                    <span>Ingin membuat pesanan untuk perangkat lain?</span>
                    <button
                      type="button"
                      onClick={handleResetNewOrder}
                      className="text-zinc-300 hover:text-white underline underline-offset-4 font-medium"
                    >
                      Buat Pesanan Baru
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitCheckout} className="flex flex-col gap-4" noValidate>
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-zinc-800">
                    <h3 className="text-base font-bold text-white">Formulir Checkout Pembeli</h3>
                    <span className="text-xs text-zinc-400 font-mono tabular-nums">
                      {PRODUCT_NAME}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="co-nama" className="text-xs font-semibold text-zinc-200">
                        Nama Lengkap
                      </label>
                      <input
                        id="co-nama"
                        type="text"
                        required
                        value={nama}
                        onChange={(e) => setNama(e.target.value)}
                        placeholder="Contoh: Budi Santoso"
                        className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="co-wa" className="text-xs font-semibold text-zinc-200">
                        Nomor WhatsApp Aktif
                      </label>
                      <input
                        id="co-wa"
                        type="tel"
                        required
                        value={whatsapp}
                        onChange={(e) => setWhatsapp(e.target.value)}
                        placeholder="Contoh: 081234567890"
                        className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-white font-mono placeholder-zinc-600 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="co-email" className="text-xs font-semibold text-zinc-200">
                        Alamat Email
                      </label>
                      <input
                        id="co-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="nama@gmail.com"
                        className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="co-hwid"
                        className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Nomor HWID</span>
                      </label>
                      <input
                        id="co-hwid"
                        type="text"
                        required
                        value={hwid}
                        onChange={(e) => setHwid(e.target.value.toUpperCase())}
                        placeholder="Tempel HWID dari Loopizz Pro 3.0.0.exe"
                        className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-white font-mono uppercase placeholder-zinc-600 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>

                  {/* Upload Bukti Pembayaran */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-zinc-200">
                      Upload Bukti Pembayaran QRIS (JPG, PNG, WEBP, atau PDF)
                    </label>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,application/pdf"
                      className="hidden"
                      onChange={(e) => handleSelectProofFile(e.target.files?.[0])}
                    />

                    {!proofFile ? (
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => fileInputRef.current?.click()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            fileInputRef.current?.click();
                          }
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsDraggingProof(true);
                        }}
                        onDragLeave={() => setIsDraggingProof(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setIsDraggingProof(false);
                          handleSelectProofFile(e.dataTransfer.files?.[0]);
                        }}
                        className={`p-6 rounded-xl border border-dashed text-center cursor-pointer transition-colors flex flex-col items-center justify-center gap-2 ${
                          isDraggingProof
                            ? 'bg-amber-500/10 border-amber-400 text-amber-200'
                            : 'bg-zinc-950 border-zinc-700 hover:border-amber-400/70 text-zinc-300'
                        }`}
                      >
                        <Upload className="w-6 h-6 text-amber-400" />
                        <div className="text-xs font-semibold text-white">
                          Klik atau tarik file screenshot bukti transfer QRIS ke sini
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          Otomatis dioptimalkan agar upload cepat ke Google Sheet
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 bg-zinc-950 border border-zinc-700 rounded-xl flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {proofFile.mimeType.startsWith('image/') ? (
                            <img
                              src={proofFile.previewUrl}
                              alt="Pratinjau bukti pembayaran QRIS"
                              referrerPolicy="no-referrer"
                              className="w-14 h-14 rounded-lg object-cover border border-zinc-700 shrink-0"
                            />
                          ) : (
                            <div className="w-14 h-14 rounded-lg bg-zinc-900 border border-zinc-700 flex items-center justify-center shrink-0">
                              <FileImage className="w-6 h-6 text-amber-400" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">
                              {proofFile.filename}
                            </div>
                            <div className="text-[11px] text-emerald-400 font-mono tabular-nums mt-0.5">
                              Siap dikirim · {Math.max(1, Math.round(proofFile.originalSize / 1024))} KB
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-medium rounded-lg"
                          >
                            Ganti
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setProofFile(null);
                              if (fileInputRef.current) fileInputRef.current.value = '';
                            }}
                            aria-label="Hapus bukti pembayaran"
                            className="p-1.5 bg-zinc-900 hover:bg-red-500/15 border border-zinc-700 text-zinc-400 hover:text-red-300 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="co-catatan" className="text-xs font-semibold text-zinc-200">
                      Catatan Tambahan (Opsional)
                    </label>
                    <input
                      id="co-catatan"
                      type="text"
                      value={catatan}
                      onChange={(e) => setCatatan(e.target.value)}
                      placeholder="Contoh: Transfer dari rekening BCA a.n. Budi"
                      className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  {formError && (
                    <div
                      role="alert"
                      className="p-3 bg-red-500/10 border border-red-500/35 rounded-lg text-xs text-red-300 flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <div className="pt-2 flex flex-col gap-3">
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full py-3.5 px-5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-sm rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap tabular-nums"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Menyimpan Pesanan ke Google Sheet...</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-4 h-4" />
                          <span>Kirim Pesanan &amp; Bukti Bayar (Rp 100.000)</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* QUIET FOOTER */}
      <footer className="border-t border-zinc-900 bg-[#09090B]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-zinc-500">
          <div>
            <span className="font-semibold text-zinc-300">Loopizz Pro</span>
            <span aria-hidden="true" className="mx-2 text-zinc-700">·</span>
            <span>Studio Video Looping, Musik AI Suno V6 &amp; Konten Murotal Windows</span>
          </div>

          <div className="flex items-center gap-5 flex-wrap">
            <a
              href={`https://wa.me/${WHATSAPP_ADMIN_INTL}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-zinc-200 transition-colors font-mono tabular-nums"
            >
              WhatsApp: {WHATSAPP_ADMIN_DISPLAY}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
