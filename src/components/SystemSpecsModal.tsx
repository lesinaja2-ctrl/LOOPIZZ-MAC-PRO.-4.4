import React, { useEffect, useState } from 'react';
import {
  X,
  Cpu,
  HardDrive,
  MemoryStick,
  Monitor,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Zap,
  ShieldCheck,
  BookOpen,
  ExternalLink,
  Download,
  Copy,
  Check,
  Terminal,
  ArrowRight,
  Film,
} from 'lucide-react';

interface SpecCheckItem {
  id: string;
  label: string;
  detected: string;
  minimum: string;
  recommended: string;
  memadai: boolean;
  critical: boolean;
  isOptimalGpu?: boolean;
  note: string;
}

interface SystemSpecsResponse {
  success: boolean;
  checkedAt?: string;
  overallMemadai?: boolean;
  passedCount?: number;
  totalCount?: number;
  summaryMessage?: string;
  checks?: SpecCheckItem[];
  error?: string;
}

interface SystemSpecsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSpecsEvaluated?: (passed: boolean) => void;
}

export const SystemSpecsModal: React.FC<SystemSpecsModalProps> = ({
  isOpen,
  onClose,
  onSpecsEvaluated,
}) => {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<SystemSpecsResponse | null>(null);
  const [activeView, setActiveView] = useState<'specs' | 'guide'>('specs');
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [installingHevc, setInstallingHevc] = useState(false);
  const [hevcMsg, setHevcMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const runInstallHevc = async () => {
    setInstallingHevc(true);
    setHevcMsg(null);
    try {
      const res = await fetch('/api/system/install-hevc', { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (json.success) {
        setHevcMsg({ ok: true, text: json.message || 'HEVC Windows Extension diproses.' });
        await runScan();
      } else {
        setHevcMsg({ ok: false, text: json.error || 'Gagal memasang HEVC Extension Windows.' });
      }
    } catch (err: any) {
      setHevcMsg({ ok: false, text: err?.message || 'Koneksi gagal.' });
    } finally {
      setInstallingHevc(false);
    }
  };

  const runScan = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/system/specs');
      const json: SystemSpecsResponse = await res.json();
      setData(json);
      if (json.success && typeof json.overallMemadai === 'boolean') {
        onSpecsEvaluated?.(json.overallMemadai);
      }
    } catch (err: any) {
      setData({
        success: false,
        error: err?.message || 'Gagal membaca spesifikasi komputer.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setActiveView('specs');
      runScan();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const copyCommand = (id: string, text: string) => {
    try {
      navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {}
      document.body.removeChild(ta);
    }
    setCopiedCmd(id);
    setTimeout(() => setCopiedCmd((prev) => (prev === id ? null : prev)), 2000);
  };

  const getIcon = (id: string) => {
    switch (id) {
      case 'cpu':
        return <Cpu className="w-4 h-4 text-amber-400" />;
      case 'ram':
        return <MemoryStick className="w-4 h-4 text-cyan-400" />;
      case 'disk':
        return <HardDrive className="w-4 h-4 text-emerald-400" />;
      case 'ffmpeg':
        return <Zap className="w-4 h-4 text-amber-300" />;
      case 'gpu':
        return <Monitor className="w-4 h-4 text-purple-400" />;
      case 'hevc_native':
        return <Film className="w-4 h-4 text-cyan-300" />;
      default:
        return <ShieldCheck className="w-4 h-4 text-sky-400" />;
    }
  };

  const failedCriticalChecks = (data?.checks || []).filter((c) => !c.memadai);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-neutral-800 bg-neutral-950/60">
          <div className="flex items-center gap-2.5">
            <div
              className={`p-2 rounded-lg border ${
                data?.overallMemadai === false
                  ? 'bg-red-500/15 border-red-500/35 text-red-400'
                  : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
              }`}
            >
              {data?.overallMemadai === false ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <Cpu className="w-5 h-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                {data?.overallMemadai === true
                  ? 'Siap Digunakan — Spesifikasi & Engine Memadai'
                  : data?.overallMemadai === false
                  ? 'Belum Bisa Digunakan — Periksa Alasan & Panduan Install'
                  : 'Status Kesiapan Sistem & Panduan Install'}
              </h2>
              <p className="text-[11px] text-neutral-400">
                Pengecekan FFmpeg, CPU, RAM, Disk, serta panduan install Loopizz Pro
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={runScan}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 text-xs font-semibold text-neutral-200 rounded-lg border border-neutral-700 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-400' : ''}`} />
              <span>{loading ? 'Memindai...' : 'Cek Ulang'}</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-lg transition-colors"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Switcher: Status vs Panduan Install */}
        <div className="px-5 pt-3 pb-2 border-b border-neutral-800/80 bg-neutral-950/40 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveView('specs')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeView === 'specs'
                ? 'bg-neutral-800 text-white border border-neutral-700'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
            }`}
          >
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            <span>Status &amp; Alasan Kesiapan</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('guide')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeView === 'guide'
                ? 'bg-amber-500 text-neutral-950'
                : 'text-amber-300 hover:text-amber-200 bg-amber-500/10 border border-amber-500/30'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Panduan Install &amp; Download FFmpeg</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex flex-col gap-4">
          {activeView === 'specs' ? (
            <>
              {loading && !data ? (
                <div className="py-10 text-center text-xs text-neutral-400">
                  Sedang membaca spesifikasi perangkat keras komputer &amp; FFmpeg...
                </div>
              ) : data?.error ? (
                <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl flex items-center gap-3 text-xs text-red-300">
                  <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
                  <span>{data.error}</span>
                </div>
              ) : data?.checks ? (
                <>
                  {/* Main Readiness Banner + Reasons + Direct CTA to Guide */}
                  <div
                    className={`p-4 rounded-xl border flex flex-col gap-3 ${
                      data.overallMemadai
                        ? 'bg-emerald-500/10 border-emerald-500/40'
                        : 'bg-red-500/10 border-red-500/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {data.overallMemadai ? (
                          <CheckCircle2 className="w-7 h-7 text-emerald-400 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-7 h-7 text-red-400 shrink-0" />
                        )}
                        <div>
                          <div className="text-sm font-extrabold text-white">
                            {data.overallMemadai
                              ? 'Siap Digunakan — Semua Kebutuhan Utama Terpenuhi'
                              : 'Belum Bisa Digunakan — Periksa Alasan Berikut'}
                          </div>
                          <p className="text-xs text-neutral-300 mt-0.5">{data.summaryMessage}</p>
                        </div>
                      </div>

                      <span className="text-xs font-mono font-bold text-neutral-200 tabular-nums">
                        {data.passedCount}/{data.totalCount} Komponen Memadai
                      </span>
                    </div>

                    {!data.overallMemadai && failedCriticalChecks.length > 0 && (
                      <div className="pt-2.5 border-t border-red-500/25 flex flex-col gap-2">
                        <div className="text-xs font-bold text-red-200">
                          Alasan Belum Bisa Digunakan:
                        </div>
                        <ul className="space-y-1 text-xs text-red-100">
                          {failedCriticalChecks.map((item) => (
                            <li key={item.id} className="flex items-start gap-2">
                              <span className="text-red-400 font-bold">•</span>
                              <span>
                                <strong>{item.label}:</strong> {item.detected} — {item.note}
                              </span>
                            </li>
                          ))}
                        </ul>
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => setActiveView('guide')}
                            className="inline-flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-xs rounded-lg transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Buka Panduan Install &amp; Download FFmpeg</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Hardware Check Cards */}
                  <div className="flex flex-col gap-2.5">
                    {data.checks.map((item) => (
                      <div
                        key={item.id}
                        className={`p-3.5 rounded-xl border transition-all flex flex-col gap-2 ${
                          item.memadai
                            ? 'bg-neutral-950/70 border-emerald-500/25'
                            : 'bg-red-500/5 border-red-500/40'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {getIcon(item.id)}
                            <span className="text-xs font-bold text-white">{item.label}</span>
                          </div>

                          <span
                            className={`text-[11px] font-bold ${
                              item.memadai ? 'text-emerald-300' : 'text-red-300'
                            }`}
                          >
                            {item.memadai ? 'MEMADAI' : 'BELUM MEMADAI'}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px] pt-1 border-t border-neutral-800/70">
                          <div>
                            <span className="text-neutral-500 block text-[10px]">Terdeteksi di PC Anda:</span>
                            <span className="font-mono font-semibold text-neutral-100 break-words">{item.detected}</span>
                          </div>
                          <div>
                            <span className="text-neutral-500 block text-[10px]">Syarat Minimum:</span>
                            <span className="text-neutral-300">{item.minimum}</span>
                          </div>
                          <div>
                            <span className="text-neutral-500 block text-[10px]">Rekomendasi Optimal:</span>
                            <span className="text-cyan-300">{item.recommended}</span>
                          </div>
                        </div>

                        <div className="text-[10px] text-neutral-400 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className={item.memadai ? 'text-emerald-400 font-semibold' : 'text-red-300 font-semibold'}>
                              Catatan:{' '}
                            </span>
                            <span>{item.note}</span>
                          </div>
                          {item.id === 'ffmpeg' && !item.memadai && (
                            <button
                              type="button"
                              onClick={() => setActiveView('guide')}
                              className="text-amber-400 hover:text-amber-300 font-bold underline"
                            >
                              Download &amp; Cara Install FFmpeg &rarr;
                            </button>
                          )}
                          {item.id === 'hevc_native' && !item.memadai && (
                            <button
                              type="button"
                              disabled={installingHevc}
                              onClick={runInstallHevc}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-neutral-950 font-bold text-[10px] transition-colors"
                            >
                              <Download className="w-3 h-3" />
                              <span>{installingHevc ? 'Memasang HEVC...' : 'Aktifkan HEVC Native Windows'}</span>
                            </button>
                          )}
                        </div>
                        {item.id === 'hevc_native' && hevcMsg && (
                          <div className={`text-[10px] px-2.5 py-1.5 rounded border ${hevcMsg.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200' : 'bg-amber-500/10 border-amber-500/30 text-amber-200'}`}>
                            {hevcMsg.text}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              ) : null}

              {/* Minimum Requirements Reference Guide */}
              <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl text-[11px] text-neutral-300 flex flex-col gap-1.5">
                <span className="font-bold text-amber-300">Ringkasan Spesifikasi Minimum Loopizz Pro:</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-neutral-400">
                  <span>• <strong className="text-neutral-200">OS:</strong> Windows 10/11 64-bit, macOS 12+, Linux 64-bit</span>
                  <span>• <strong className="text-neutral-200">CPU:</strong> Min 4 Core (Disarankan 6–8 Core i5/Ryzen 5)</span>
                  <span>• <strong className="text-neutral-200">RAM:</strong> Min 8 GB (16 GB+ disarankan untuk 4K &amp; efek)</span>
                  <span>• <strong className="text-neutral-200">Storage:</strong> Min 5 GB ruang bebas (SSD disarankan)</span>
                  <span>• <strong className="text-neutral-200">Engine:</strong> FFmpeg terinstall di sistem PC</span>
                  <span>• <strong className="text-neutral-200">GPU:</strong> Terintegrasi (Stream Copy) / GTX-RTX NVENC (Cepat)</span>
                </div>
              </div>
            </>
          ) : (
            /* ========================================================= */
            /* TAB 2: PANDUAN INSTALL LOOPIZZ PRO PORTABLE & FFMPEG      */
            /* ========================================================= */
            <div className="flex flex-col gap-4 text-xs text-neutral-200">
              {/* Clarification Box: FFmpeg vs Gyan.FFmpeg */}
              <div className="p-3.5 bg-cyan-500/10 border border-cyan-500/35 rounded-xl flex flex-col gap-1.5">
                <div className="font-bold text-cyan-200 text-xs">
                  Penting: Apa beda FFmpeg &amp; Gyan.FFmpeg? Apakah wajib keduanya?
                </div>
                <p className="text-[11px] text-neutral-200 leading-relaxed">
                  <strong>Tidak wajib keduanya — cukup install SALAH SATU saja.</strong>{' '}
                  <strong>FFmpeg</strong> adalah nama mesin videonya, sedangkan <strong>Gyan.FFmpeg</strong> adalah paket file siap pakai resmi untuk Windows (yang direkomendasikan di situs ffmpeg.org). Jika Anda sudah memasang Gyan.FFmpeg, berarti FFmpeg sudah terpasang lengkap di PC Anda.
                </p>
              </div>

              {/* Section 1: Simplified FFmpeg Download & Install */}
              <div className="p-4 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-3.5">
                <div className="flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-400 shrink-0" />
                  <h3 className="text-sm font-bold text-white">
                    1. Cara Pasang FFmpeg di Windows (Pilih Salah Satu Cara)
                  </h3>
                </div>

                {/* Cara 1: Otomatis via Winget */}
                <div className="p-3.5 bg-neutral-900 border border-neutral-800 rounded-xl flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5" />
                      <span>Cara 1 — Otomatis Lewat CMD / PowerShell (Paling Mudah)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => copyCommand('winget', 'winget install Gyan.FFmpeg')}
                      className="flex items-center gap-1 px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 rounded text-[11px] font-semibold border border-neutral-700"
                    >
                      {copiedCmd === 'winget' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedCmd === 'winget' ? 'Tersalin!' : 'Salin Perintah'}</span>
                    </button>
                  </div>
                  <code className="px-3 py-2 bg-black/70 border border-neutral-800 rounded-lg font-mono text-emerald-300 text-[11px] select-all">
                    winget install Gyan.FFmpeg
                  </code>
                  <p className="text-[11px] text-neutral-400">
                    Buka <strong>Command Prompt (CMD)</strong> atau <strong>PowerShell</strong> di Windows, tempel perintah di atas lalu tekan Enter. Setelah selesai, tutup &amp; buka ulang Loopizz Pro Portable atau klik <strong>Cek Ulang</strong>.
                  </p>
                </div>

                {/* Cara 2: Download Manual ZIP */}
                <div className="p-3.5 bg-neutral-900 border border-neutral-800 rounded-xl flex flex-col gap-2.5">
                  <div className="font-bold text-white">
                    Cara 2 — Download Manual File ZIP (Jika Cara 1 Gagal)
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <a
                      href="https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-bold text-xs rounded-lg transition-colors"
                    >
                      <Download className="w-4 h-4 shrink-0" />
                      <span>Download FFmpeg Windows (.zip)</span>
                    </a>

                    <a
                      href="https://www.gyan.dev/ffmpeg/builds/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-cyan-300 border border-neutral-700 rounded-lg text-[11px] font-semibold transition-colors"
                    >
                      <span>Halaman Resmi Gyan.dev</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  </div>

                  <ol className="text-[11px] text-neutral-300 leading-relaxed space-y-1 list-decimal list-inside">
                    <li>Unduh file <strong>ffmpeg-release-essentials.zip</strong> lewat tombol hijau di atas, lalu ekstrak.</li>
                    <li>
                      Pindahkan folder hasil ekstrak ke <code className="px-1.5 py-0.5 bg-black/60 rounded text-amber-300">C:\ffmpeg</code> sehingga di dalamnya terdapat file <code className="px-1.5 py-0.5 bg-black/60 rounded text-amber-300">C:\ffmpeg\bin\ffmpeg.exe</code>.
                    </li>
                    <li>Klik <strong>Cek Ulang Status Sistem Sekarang</strong> di bawah untuk memastikan status berubah menjadi <strong>Siap Digunakan</strong>.</li>
                  </ol>
                </div>
              </div>

              {/* Section 2: Cara Menjalankan Loopizz Pro Portable (.exe) */}
              <div className="p-4 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-2.5">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-cyan-400 shrink-0" />
                  <h3 className="text-sm font-bold text-white">
                    2. Cara Menjalankan Loopizz Pro Portable (.exe)
                  </h3>
                </div>

                <ol className="text-[11px] text-neutral-300 leading-relaxed space-y-1.5 list-decimal list-inside">
                  <li>
                    Simpan file <strong>Loopizz Pro Portable (.exe)</strong> di folder pilihan Anda (contoh: <code className="px-1.5 py-0.5 bg-neutral-900 rounded text-amber-300">D:\Loopizz Pro\</code>) — <strong>langsung pakai tanpa perlu install</strong>.
                  </li>
                  <li>
                    Pastikan <strong>FFmpeg</strong> sudah terpasang di PC Anda melalui <strong>Cara 1</strong> atau <strong>Cara 2</strong> di atas.
                  </li>
                  <li>
                    Klik 2x file <strong>Loopizz Pro Portable (.exe)</strong>, masukkan <strong>Kunci Lisensi</strong> untuk mengaktifkan aplikasi, lalu cek pojok kanan atas hingga status bertuliskan <strong className="text-emerald-300">Siap Digunakan</strong>.
                  </li>
                </ol>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveView('specs');
                    runScan();
                  }}
                  className="flex items-center gap-2 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-bold text-xs rounded-lg transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span>Cek Ulang Status Sistem Sekarang</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

