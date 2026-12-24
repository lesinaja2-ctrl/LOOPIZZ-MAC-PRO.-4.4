import React, { useState } from 'react';
import { ListOrdered, Copy, Check, Eye, EyeOff, Disc, Radio, Palette, Layout, Move, Sparkles, Sliders } from 'lucide-react';
import { AudioTrack, TimestampConfig, TimestampOverlayStyle } from '../types';
import { computeTrackTimestamps, generateYouTubeChaptersText } from '../utils/timeFormat';

interface TimestampManagerProps {
  audioTracks: AudioTrack[];
  config: TimestampConfig;
  onChangeConfig: (updated: Partial<TimestampConfig>) => void;
  onUpdateTrackTitle: (id: string, newTitle: string) => void;
}

export const TimestampManager: React.FC<TimestampManagerProps> = ({
  audioTracks,
  config,
  onChangeConfig,
  onUpdateTrackTitle,
}) => {
  const [copied, setCopied] = useState(false);

  const timestamps = computeTrackTimestamps(audioTracks);
  const chaptersText = generateYouTubeChaptersText(timestamps);

  const handleCopy = () => {
    navigator.clipboard.writeText(chaptersText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const overlayStyles: { id: TimestampOverlayStyle; label: string; desc: string; icon: string }[] = [
    { id: 'glass_badge', label: 'Glass Badge Pill', desc: 'Pill kaca modern dengan equalizer aktif', icon: '🎛️' },
    { id: 'retro_vinyl', label: 'Retro Vinyl Record', desc: 'Piringan hitam berputar & label vintage', icon: '💿' },
    { id: 'cyber_hud', label: 'Cyberpunk HUD', desc: 'Bingkai neon futuristik dengan indikator beat', icon: '⚡' },
    { id: 'lower_third', label: 'Lower Third Banner', desc: 'Banner siaran broadcast di bawah', icon: '📺' },
    { id: 'header_ticker', label: 'Header Ticker Bar', desc: 'Bar ramping minimalis di atas video', icon: '🔝' },
    { id: 'sidebar_tracklist', label: 'Sidebar Tracklist', desc: 'Daftar vertikal lagu dengan highlight aktif', icon: '📜' },
  ];

  const positions = [
    { id: 'bottom_left', label: 'Kiri Bawah' },
    { id: 'bottom_right', label: 'Kanan Bawah' },
    { id: 'top_left', label: 'Kiri Atas' },
    { id: 'top_right', label: 'Kanan Atas' },
    { id: 'bottom_center', label: 'Tengah Bawah' },
  ];

  return (
    <div className="flex flex-col gap-3.5 p-3.5 bg-neutral-900 border border-neutral-800 rounded-xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-neutral-800 rounded-md text-amber-400">
            <ListOrdered className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-semibold text-neutral-100">4b. Fitur Timestamp & Tracklist Overlay</h3>
            <p className="text-[10px] text-neutral-400">
              Atur gaya visual, ukuran font, opasitas background & geser posisi langsung di preview
            </p>
          </div>
        </div>

        <button
          onClick={() => onChangeConfig({ enabled: !config.enabled })}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
            config.enabled
              ? 'bg-amber-500 text-neutral-950 shadow-sm'
              : 'bg-neutral-800 text-neutral-400 hover:text-white'
          }`}
        >
          {config.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span>{config.enabled ? 'OVERLAY AKTIF' : 'OVERLAY OFF'}</span>
        </button>
      </div>

      {config.enabled && (
        <div className="flex flex-col gap-3 pt-2 border-t border-neutral-800">
          {/* Interactive Mouse Drag & Resize Notice Banner */}
          <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-lg text-[11px] text-amber-300 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Move className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>Atur Langsung di Preview:</strong> Drag kotak timestamp untuk pindah posisi, atau <strong>tarik sudut kanan-bawah kotak</strong> untuk mengatur ukurannya langsung dengan mouse!
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {config.widthScale !== undefined && Math.abs(config.widthScale - 1.0) > 0.01 && (
                <button
                  onClick={() => onChangeConfig({ widthScale: 1.0 })}
                  className="text-[10px] text-neutral-400 hover:text-white underline"
                >
                  Reset Ukuran
                </button>
              )}
              {config.position === 'custom' && (
                <button
                  onClick={() => onChangeConfig({ position: 'bottom_left', customX: 3, customY: 88 })}
                  className="text-[10px] text-neutral-400 hover:text-white underline"
                >
                  Reset Posisi
                </button>
              )}
            </div>
          </div>

          {/* 1. Mode Selector: Single Song vs Full Tracklist */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold text-neutral-300">
              Pilih Mode Tampilan di Video:
            </label>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                onClick={() => onChangeConfig({ mode: 'single' })}
                className={`p-2 rounded-lg border text-left transition-all ${
                  config.mode === 'single'
                    ? 'bg-neutral-800 border-amber-500/80 text-white shadow-sm'
                    : 'bg-neutral-950/40 border-neutral-800 text-neutral-400 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                  <Radio className="w-3.5 h-3.5" />
                  <span>Single Lagu (Now Playing)</span>
                </div>
                <span className="text-[10px] text-neutral-500 block mt-0.5">
                  Menampilkan judul lagu yang sedang berputar saja
                </span>
              </button>

              <button
                onClick={() => onChangeConfig({ mode: 'full' })}
                className={`p-2 rounded-lg border text-left transition-all ${
                  config.mode === 'full'
                    ? 'bg-neutral-800 border-amber-500/80 text-white shadow-sm'
                    : 'bg-neutral-950/40 border-neutral-800 text-neutral-400 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                  <Disc className="w-3.5 h-3.5" />
                  <span>Full Tracklist Kompilasi</span>
                </div>
                <span className="text-[10px] text-neutral-500 block mt-0.5">
                  Menampilkan daftar seluruh lagu & highlight lagu aktif
                </span>
              </button>
            </div>
          </div>

          {/* 2. Visual Style Gallery */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold text-neutral-300">
              Pilihan Gaya Visual Badge:
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {overlayStyles.map((st) => {
                const isSelected = config.style === st.id;
                return (
                  <button
                    key={st.id}
                    onClick={() => onChangeConfig({ style: st.id })}
                    className={`p-2 rounded-lg border text-left transition-all ${
                      isSelected
                        ? 'bg-neutral-800 border-amber-500/80 shadow-sm'
                        : 'bg-neutral-950/40 border-neutral-800 hover:border-neutral-700'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm">{st.icon}</span>
                      <span className={`text-xs font-semibold truncate ${isSelected ? 'text-amber-300' : 'text-neutral-200'}`}>
                        {st.label}
                      </span>
                    </div>
                    <span className="block text-[10px] text-neutral-500 truncate mt-0.5">{st.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Ukuran Bidang, Ukuran Font & Opasitas Background */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1 border-t border-neutral-800/60">
            {/* Box Size / Width Scale */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-neutral-300 font-semibold">Ukuran Bidang Timestamp:</span>
                <span className="font-mono text-amber-300 text-[11px]">
                  {Math.round((config.widthScale ?? 1.0) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.55}
                max={2.2}
                step={0.05}
                value={config.widthScale ?? 1.0}
                onChange={(e) => onChangeConfig({ widthScale: parseFloat(e.target.value) })}
                className="w-full h-1 bg-neutral-800 rounded accent-amber-500 cursor-pointer"
              />
              <span className="text-[10px] text-neutral-500">Atau tarik sudut kotak langsung di layar preview</span>
            </div>

            {/* Font Size */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-neutral-300 font-semibold">Ukuran Font Teks:</span>
                <span className="font-mono text-white text-[11px]">{config.fontSize || 13}px</span>
              </div>
              <input
                type="range"
                min={10}
                max={28}
                step={1}
                value={config.fontSize || 13}
                onChange={(e) => onChangeConfig({ fontSize: parseInt(e.target.value) })}
                className="w-full h-1 bg-neutral-800 rounded accent-amber-500 cursor-pointer"
              />
              <span className="text-[10px] text-neutral-500">Menyesuaikan ukuran teks judul & timestamp</span>
            </div>

            {/* Background-Only Opacity */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-neutral-300 font-semibold">Opasitas Background:</span>
                <span className="font-mono text-white text-[11px]">
                  {Math.round((config.bgOpacity !== undefined ? config.bgOpacity : 0.85) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.0}
                max={1.0}
                step={0.05}
                value={config.bgOpacity !== undefined ? config.bgOpacity : 0.85}
                onChange={(e) => onChangeConfig({ bgOpacity: parseFloat(e.target.value) })}
                className="w-full h-1 bg-neutral-800 rounded accent-amber-500 cursor-pointer"
              />
              <span className="text-[10px] text-neutral-500">Hanya transparansi kotak, teks tetap tajam 100%</span>
            </div>
          </div>

          {/* 4. Position Presets & Accent Color */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 border-t border-neutral-800/60">
            {/* Position Presets */}
            <div className="flex flex-col gap-1">
              <label className="flex items-center gap-1 text-[11px] font-semibold text-neutral-300">
                <Layout className="w-3.5 h-3.5 text-amber-400" />
                <span>Posisi Preset (atau Drag di Preview):</span>
              </label>
              <div className="grid grid-cols-3 gap-1 text-xs">
                {positions.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => onChangeConfig({ position: p.id as any })}
                    className={`py-1 px-1.5 rounded-lg border text-[11px] font-medium transition-all truncate ${
                      config.position === p.id
                        ? 'bg-neutral-800 border-amber-500 text-white'
                        : 'bg-neutral-950/40 border-neutral-800 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Accent Color */}
            <div className="flex flex-col gap-1">
              <label className="flex items-center gap-1 text-[11px] font-semibold text-neutral-300">
                <Palette className="w-3.5 h-3.5 text-amber-400" />
                <span>Warna Aksen / Highlight:</span>
              </label>
              <div className="flex items-center gap-2 pt-0.5">
                <input
                  type="color"
                  value={config.accentColor || '#38bdf8'}
                  onChange={(e) => onChangeConfig({ accentColor: e.target.value })}
                  className="w-7 h-7 rounded border border-neutral-700 bg-transparent cursor-pointer shrink-0"
                />
                <input
                  type="text"
                  value={config.accentColor || '#38bdf8'}
                  onChange={(e) => onChangeConfig({ accentColor: e.target.value })}
                  className="px-2 py-1 bg-neutral-950 border border-neutral-800 rounded font-mono text-xs text-white uppercase w-24"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tracklist Timestamps Table & Copy for YouTube */}
      <div className="flex flex-col gap-2 pt-2 border-t border-neutral-800">
        <div className="flex items-center justify-between text-xs">
          <span className="text-neutral-400 font-medium">
            Daftar {timestamps.length} Track & Estimasi Waktu Mulai:
          </span>
          <button
            onClick={handleCopy}
            className="flex items-center gap-1 px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white rounded border border-neutral-700 text-[11px] transition-colors"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Tersalin!' : 'Copy Timestamps YouTube'}</span>
          </button>
        </div>

        <div className="flex flex-col border border-neutral-800 rounded-lg overflow-hidden max-h-[140px] overflow-y-auto">
          {timestamps.length === 0 ? (
            <div className="p-3 text-center text-[11px] text-neutral-500">
              Belum ada lagu. Upload file musik di panel kiri untuk menghasilkan timestamps.
            </div>
          ) : (
            timestamps.map((t, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between px-2.5 py-1.5 bg-neutral-950/40 border-b border-neutral-800/60 last:border-b-0 text-[11px]"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="font-mono text-amber-400 font-bold min-w-[46px] shrink-0 tabular-nums">
                    {t.startFormatted}
                  </span>
                  <span className="font-mono text-neutral-500 shrink-0">-</span>
                  <input
                    type="text"
                    value={t.title}
                    onChange={(e) => onUpdateTrackTitle(audioTracks[idx].id, e.target.value)}
                    className="bg-transparent text-neutral-200 truncate focus:outline-none border-b border-transparent focus:border-neutral-700 w-full"
                  />
                </div>
                <span className="font-mono text-[10px] text-neutral-500 shrink-0">
                  {t.durationSec}s
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
