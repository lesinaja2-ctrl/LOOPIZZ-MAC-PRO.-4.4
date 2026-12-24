import React from 'react';
import { Activity, Palette, Layout, Zap, Waves } from 'lucide-react';
import { SpectrumConfig, SpectrumStyle, SpectrumPosition } from '../types';

interface SpectrumSettingsProps {
  config: SpectrumConfig;
  onChange: (updated: Partial<SpectrumConfig>) => void;
}

export const SpectrumSettings: React.FC<SpectrumSettingsProps> = ({ config, onChange }) => {
  const renderMode = config.renderMode || 'fast_loop';
  const styles: { id: SpectrumStyle; label: string; desc: string; category: string }[] = [
    // Linear & Bars
    { id: 'bars', label: 'Classic Solid Bars', desc: 'Batang spektrum tegak klasik', category: 'Batang & Equalizer' },
    { id: 'mirror_bars', label: 'Mirror Bars (Dual)', desc: 'Batang simetris atas & bawah', category: 'Batang & Equalizer' },
    { id: 'block_equalizer', label: 'Block Equalizer (Hi-Fi)', desc: 'Segmen balok stereo vintage', category: 'Batang & Equalizer' },
    { id: 'digital_vu', label: 'Digital LED VU Meter', desc: 'Lampu LED multi-warna sinyal VU', category: 'Batang & Equalizer' },
    { id: 'frequency_dots', label: 'Frequency Beads/Dots', desc: 'Titik/bola melayang di puncak beat', category: 'Batang & Equalizer' },

    // Waves & Lines
    { id: 'neon_wave', label: 'Fluid Neon Wave', desc: 'Gelombang audio neon cair lembut', category: 'Gelombang & Garis' },
    { id: 'double_wave', label: 'Dual Phase Wave', desc: 'Dua gelombang kontras fase audio', category: 'Gelombang & Garis' },
    { id: 'glowing_line', label: 'Glowing Laser Line', desc: 'Garis laser bersinar pekat tajam', category: 'Gelombang & Garis' },

    // Radial & Circular
    { id: 'radial_circle', label: 'Radial Circle 360°', desc: 'Lingkaran frekuensi melingkar 360°', category: 'Radial & Geometri' },
    { id: 'radial_bars', label: 'Radial Starburst Bars', desc: 'Ledakan batang bintang keluar', category: 'Radial & Geometri' },
    { id: 'radial_flower', label: 'Radial Mandala Flower', desc: 'Kelopak mandala berdenyut beat', category: 'Radial & Geometri' },
    { id: 'ring_waveform', label: 'Ripple Wave Rings', desc: 'Cincin riak gelombang kejut suara', category: 'Radial & Geometri' },
    { id: 'cyber_poly', label: 'Cyber Prism Polygon', desc: 'Poligon futuristik bereaksi bass', category: 'Radial & Geometri' },
    { id: 'particles_fountain', label: 'Audio Particle Fountain', desc: 'Air mancur partikel terbang beat', category: 'Radial & Geometri' },
  ];

  const positions: { id: SpectrumPosition; label: string }[] = [
    { id: 'bottom', label: 'Bawah Layar' },
    { id: 'center', label: 'Tengah Layar' },
    { id: 'top', label: 'Atas Layar' },
    { id: 'custom', label: 'Koordinat Bebas' },
  ];

  const colorSchemes = [
    { id: 'cyan_purple', label: 'Cyan & Purple', c1: '#06b6d4', c2: '#a855f7' },
    { id: 'sunset_fire', label: 'Sunset Fire', c1: '#f97316', c2: '#ef4444' },
    { id: 'emerald_gold', label: 'Emerald Gold', c1: '#10b981', c2: '#eab308' },
    { id: 'electric_blue', label: 'Electric Blue', c1: '#38bdf8', c2: '#6366f1' },
    { id: 'monochrome_white', label: 'Pure Minimalist', c1: '#ffffff', c2: '#94a3b8' },
    { id: 'custom', label: 'Custom Hex', c1: config.customColor1, c2: config.customColor2 },
  ];

  return (
    <div className="flex flex-col gap-3 p-3.5 bg-neutral-900 border border-neutral-800 rounded-xl">
      {/* Enable Toggle Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-neutral-800 rounded-md text-amber-400">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-semibold text-neutral-100">4c. Fitur Spektrum Audio (14 Pilihan Gaya)</h3>
            <p className="text-[10px] text-neutral-400">Visualizer modern ringan &amp; tajam dengan efek glow</p>
          </div>
        </div>

        <button
          onClick={() => onChange({ enabled: !config.enabled })}
          className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
            config.enabled
              ? 'bg-amber-500 text-neutral-950 shadow-sm'
              : 'bg-neutral-800 text-neutral-400 hover:text-white'
          }`}
        >
          {config.enabled ? 'SPEKTRUM AKTIF' : 'SPEKTRUM NONAKTIF'}
        </button>
      </div>

      {config.enabled && (
        <div className="flex flex-col gap-3 pt-2 border-t border-neutral-800">
          {/* 0. Render Engine Mode Selector */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold text-neutral-300">
              Mode Render Spektrum:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onChange({ renderMode: 'fast_loop' })}
                className={`p-2 rounded-lg border text-left transition-all ${
                  renderMode === 'fast_loop'
                    ? 'bg-emerald-950/50 border-emerald-500/80 shadow-sm'
                    : 'bg-neutral-950/40 border-neutral-800 hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <Zap className={`w-3.5 h-3.5 shrink-0 ${renderMode === 'fast_loop' ? 'text-emerald-400' : 'text-neutral-400'}`} />
                  <span className={`text-xs font-semibold ${renderMode === 'fast_loop' ? 'text-emerald-300' : 'text-neutral-200'}`}>
                    Modern Ringan · -c:v copy (Direkomendasikan)
                  </span>
                </div>
                <span className="block text-[10px] text-neutral-400 mt-0.5 leading-snug">
                  Pre-Bake 1 siklus RGBA anti-alias lalu Stream Copy. Visual modern &amp; render video berjam-jam sangat cepat.
                </span>
              </button>

              <button
                type="button"
                onClick={() => onChange({ renderMode: 'audio_reactive' })}
                className={`p-2 rounded-lg border text-left transition-all ${
                  renderMode === 'audio_reactive'
                    ? 'bg-amber-950/40 border-amber-500/80 shadow-sm'
                    : 'bg-neutral-950/40 border-neutral-800 hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <Waves className={`w-3.5 h-3.5 shrink-0 ${renderMode === 'audio_reactive' ? 'text-amber-400' : 'text-neutral-400'}`} />
                  <span className={`text-xs font-semibold ${renderMode === 'audio_reactive' ? 'text-amber-300' : 'text-neutral-200'}`}>
                    FFT Audio Asli · Reaktif 1:1 (Berat)
                  </span>
                </div>
                <span className="block text-[10px] text-neutral-400 mt-0.5 leading-snug">
                  Analisis frekuensi audio FFmpeg tiap frame. Akurat per nada, tetapi memperlambat proses render durasi panjang.
                </span>
              </button>
            </div>
          </div>

          {/* 1. Style Selection Grid (14 Styles) */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold text-neutral-300">
                Pilih Gaya Spektrum ({styles.length} Varian):
              </label>
              <span className="text-[10px] text-amber-400 font-mono">
                Aktif: {styles.find(s => s.id === config.style)?.label}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-[210px] overflow-y-auto pr-1">
              {styles.map((s) => {
                const isSelected = config.style === s.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => onChange({ style: s.id })}
                    className={`p-2 rounded-lg border text-left transition-all ${
                      isSelected
                        ? 'bg-neutral-800 border-amber-500/80 shadow-sm'
                        : 'bg-neutral-950/40 border-neutral-800 hover:border-neutral-700'
                    }`}
                  >
                    <span className={`block text-xs font-semibold truncate ${isSelected ? 'text-amber-300' : 'text-neutral-200'}`}>
                      {s.label}
                    </span>
                    <span className="block text-[10px] text-neutral-500 truncate">{s.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Color Scheme & Position (Compact 2-Cols) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 border-t border-neutral-800/60">
            {/* Color Palette */}
            <div className="flex flex-col gap-1.5">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-300">
                <Palette className="w-3.5 h-3.5 text-amber-400" />
                <span>Palet Warna:</span>
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {colorSchemes.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => onChange({ colorScheme: c.id as any })}
                    className={`p-1.5 rounded-lg border flex items-center justify-between text-[11px] ${
                      config.colorScheme === c.id
                        ? 'bg-neutral-800 border-amber-500/80 text-white font-medium'
                        : 'bg-neutral-950/40 border-neutral-800 text-neutral-400'
                    }`}
                  >
                    <span className="truncate mr-1">{c.label}</span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.c1 }} />
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.c2 }} />
                    </div>
                  </button>
                ))}
              </div>

              {config.colorScheme === 'custom' && (
                <div className="flex items-center gap-3 pt-1 text-[11px] text-neutral-300">
                  <div className="flex items-center gap-1.5">
                    <span>Warna 1:</span>
                    <input
                      type="color"
                      value={config.customColor1}
                      onChange={(e) => onChange({ customColor1: e.target.value })}
                      className="w-6 h-6 rounded border border-neutral-700 bg-transparent cursor-pointer"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span>Warna 2:</span>
                    <input
                      type="color"
                      value={config.customColor2}
                      onChange={(e) => onChange({ customColor2: e.target.value })}
                      className="w-6 h-6 rounded border border-neutral-700 bg-transparent cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Position */}
            <div className="flex flex-col gap-1.5">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-300">
                <Layout className="w-3.5 h-3.5 text-amber-400" />
                <span>Posisi Spektrum:</span>
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {positions.map((pos) => (
                  <button
                    key={pos.id}
                    onClick={() => onChange({ position: pos.id })}
                    className={`py-1 px-2 rounded-lg border text-xs font-medium transition-all ${
                      config.position === pos.id
                        ? 'bg-neutral-800 border-amber-500 text-white'
                        : 'bg-neutral-950/40 border-neutral-800 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>

              {config.position === 'custom' && (
                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <span className="text-neutral-400">X:</span>
                    <input
                      type="range"
                      min={10}
                      max={90}
                      value={config.customX}
                      onChange={(e) => onChange({ customX: parseInt(e.target.value) })}
                      className="w-full h-1 bg-neutral-800 rounded accent-amber-500"
                    />
                    <span className="font-mono text-neutral-300">{config.customX}%</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-neutral-400">Y:</span>
                    <input
                      type="range"
                      min={10}
                      max={90}
                      value={config.customY}
                      onChange={(e) => onChange({ customY: parseInt(e.target.value) })}
                      className="w-full h-1 bg-neutral-800 rounded accent-amber-500"
                    />
                    <span className="font-mono text-neutral-300">{config.customY}%</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3. Sliders Fine-Tuning */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1.5 border-t border-neutral-800 text-xs">
            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-[10px] text-neutral-400">
                <span>Jumlah Band:</span>
                <span className="font-mono text-white">{config.bandsCount}</span>
              </div>
              <input
                type="range"
                min={16}
                max={128}
                step={16}
                value={config.bandsCount}
                onChange={(e) => onChange({ bandsCount: parseInt(e.target.value) })}
                className="w-full h-1 bg-neutral-800 rounded accent-amber-500"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-[10px] text-neutral-400">
                <span>Ketebalan:</span>
                <span className="font-mono text-white">{config.barWidth}px</span>
              </div>
              <input
                type="range"
                min={2}
                max={20}
                step={1}
                value={config.barWidth}
                onChange={(e) => onChange({ barWidth: parseInt(e.target.value) })}
                className="w-full h-1 bg-neutral-800 rounded accent-amber-500"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-[10px] text-neutral-400">
                <span>Glow Cahaya:</span>
                <span className="font-mono text-white">{config.glowIntensity}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={25}
                step={1}
                value={config.glowIntensity}
                onChange={(e) => onChange({ glowIntensity: parseInt(e.target.value) })}
                className="w-full h-1 bg-neutral-800 rounded accent-amber-500"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-[10px] text-neutral-400">
                <span>Sensitivitas:</span>
                <span className="font-mono text-white">{config.sensitivity}x</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.5}
                step={0.1}
                value={config.sensitivity}
                onChange={(e) => onChange({ sensitivity: parseFloat(e.target.value) })}
                className="w-full h-1 bg-neutral-800 rounded accent-amber-500"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
