import React, { useState } from 'react';
import { Type, Plus, Trash2, Clock, Move, Sparkles } from 'lucide-react';
import { TextOverlay, TextPosition, TextAnimation } from '../types';

interface TextOverlaySettingsProps {
  textOverlays: TextOverlay[];
  onAddTextOverlay: (item: TextOverlay) => void;
  onUpdateTextOverlay: (id: string, updates: Partial<TextOverlay>) => void;
  onRemoveTextOverlay: (id: string) => void;
}

export const TextOverlaySettings: React.FC<TextOverlaySettingsProps> = ({
  textOverlays,
  onAddTextOverlay,
  onUpdateTextOverlay,
  onRemoveTextOverlay,
}) => {
  const [newText, setNewText] = useState('Relaxing Ambient Beats · CineLoop');

  const handleAddNew = () => {
    if (!newText.trim()) return;

    const newItem: TextOverlay = {
      id: `text_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      text: newText.trim(),
      startSec: 0,
      durationSec: 10,
      position: 'bottom_center',
      customX: 50,
      customY: 85,
      fontFamily: 'Plus Jakarta Sans',
      fontSize: 24,
      color: '#ffffff',
      backgroundColor: 'rgba(15, 23, 42, 0.75)',
      hasBackground: true,
      animation: 'fade',
      opacity: 1.0,
    };

    onAddTextOverlay(newItem);
    setNewText('');
  };

  const positions: { id: TextPosition; label: string }[] = [
    { id: 'bottom_center', label: 'Bawah Tengah' },
    { id: 'bottom_left', label: 'Bawah Kiri' },
    { id: 'top_center', label: 'Atas Tengah' },
    { id: 'top_left', label: 'Atas Kiri' },
    { id: 'center', label: 'Tengah Layar' },
  ];

  const fonts = [
    { id: 'Plus Jakarta Sans', label: 'Sans Modern (Plus Jakarta)' },
    { id: 'JetBrains Mono', label: 'Monospace Studio (JetBrains)' },
    { id: 'serif', label: 'Editorial Serif' },
  ];

  const animations: { id: TextAnimation; label: string }[] = [
    { id: 'fade', label: 'Fade In / Out' },
    { id: 'typewriter', label: 'Mesin Tik (Typewriter)' },
    { id: 'slide_up', label: 'Slide Up' },
    { id: 'none', label: 'Static (Tanpa Animasi)' },
  ];

  return (
    <div className="flex flex-col gap-3 p-4 bg-neutral-900 border border-neutral-800 rounded-xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-neutral-800 rounded-md text-amber-400">
            <Type className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-neutral-100">4d. Fitur Teks on Video (Subtitles & Watermarks)</h3>
            <p className="text-[11px] text-neutral-400">Atur waktu muncul, durasi detik, posisi layar, dan font</p>
          </div>
        </div>
      </div>

      {/* Input Form for New Text */}
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          placeholder="Tulis teks atau judul overlay di sini..."
          className="flex-1 px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-500"
          onKeyDown={(e) => e.key === 'Enter' && handleAddNew()}
        />
        <button
          onClick={handleAddNew}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-xs font-medium rounded-lg border border-neutral-700 transition-colors shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Tambah Teks</span>
        </button>
      </div>

      {/* List of Text Overlays */}
      <div className="flex flex-col gap-2.5 max-h-[320px] overflow-y-auto pr-1">
        {textOverlays.length === 0 ? (
          <div className="py-6 text-center text-xs text-neutral-500 border border-dashed border-neutral-800 rounded-lg">
            Belum ada teks overlay. Masukkan teks di atas untuk menampilkan judul lagu, credit, atau watermark di video.
          </div>
        ) : (
          textOverlays.map((item, idx) => (
            <div
              key={item.id}
              className="p-3 bg-neutral-950/60 border border-neutral-800 rounded-lg flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={item.text}
                  onChange={(e) => onUpdateTextOverlay(item.id, { text: e.target.value })}
                  className="bg-transparent font-semibold text-xs text-amber-300 focus:outline-none flex-1 border-b border-transparent focus:border-neutral-700"
                />
                <button
                  onClick={() => onRemoveTextOverlay(item.id)}
                  className="p-1 text-neutral-500 hover:text-red-400 transition-colors"
                  title="Hapus Teks"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Timing Controls (Start second & Duration) */}
              <div className="grid grid-cols-2 gap-3 text-xs text-neutral-400">
                <div className="flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                  <span>Mulai:</span>
                  <input
                    type="number"
                    min={0}
                    value={item.startSec}
                    onChange={(e) => onUpdateTextOverlay(item.id, { startSec: Math.max(0, parseInt(e.target.value) || 0) })}
                    className="w-14 px-1.5 py-0.5 bg-neutral-900 border border-neutral-700 rounded text-center font-mono text-white text-[11px]"
                  />
                  <span>detik</span>
                </div>

                <div className="flex items-center gap-2">
                  <span>Durasi:</span>
                  <input
                    type="number"
                    min={1}
                    value={item.durationSec}
                    onChange={(e) => onUpdateTextOverlay(item.id, { durationSec: Math.max(1, parseInt(e.target.value) || 5) })}
                    className="w-14 px-1.5 py-0.5 bg-neutral-900 border border-neutral-700 rounded text-center font-mono text-white text-[11px]"
                  />
                  <span>detik</span>
                </div>
              </div>

              {/* Layout & Font Controls */}
              <div className="grid grid-cols-3 gap-2 text-xs">
                {/* Posisi */}
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-neutral-500">Posisi:</span>
                  <select
                    value={item.position}
                    onChange={(e) => onUpdateTextOverlay(item.id, { position: e.target.value as any })}
                    className="bg-neutral-900 border border-neutral-700 text-neutral-200 text-[11px] rounded px-1.5 py-1 focus:outline-none"
                  >
                    {positions.map((p) => (
                      <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                  </select>
                </div>

                {/* Font Family */}
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-neutral-500">Font:</span>
                  <select
                    value={item.fontFamily}
                    onChange={(e) => onUpdateTextOverlay(item.id, { fontFamily: e.target.value })}
                    className="bg-neutral-900 border border-neutral-700 text-neutral-200 text-[11px] rounded px-1.5 py-1 focus:outline-none"
                  >
                    {fonts.map((f) => (
                      <option key={f.id} value={f.id}>{f.label}</option>
                    ))}
                  </select>
                </div>

                {/* Animasi */}
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-neutral-500">Animasi:</span>
                  <select
                    value={item.animation}
                    onChange={(e) => onUpdateTextOverlay(item.id, { animation: e.target.value as any })}
                    className="bg-neutral-900 border border-neutral-700 text-neutral-200 text-[11px] rounded px-1.5 py-1 focus:outline-none"
                  >
                    {animations.map((a) => (
                      <option key={a.id} value={a.id}>{a.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Size, Color & Background Checkbox */}
              <div className="flex items-center justify-between gap-3 pt-1 border-t border-neutral-800/60 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-neutral-500 text-[11px]">Ukuran:</span>
                  <input
                    type="range"
                    min={14}
                    max={64}
                    value={item.fontSize}
                    onChange={(e) => onUpdateTextOverlay(item.id, { fontSize: parseInt(e.target.value) })}
                    className="w-20 h-1 bg-neutral-800 rounded accent-amber-500"
                  />
                  <span className="font-mono text-[11px] text-white">{item.fontSize}px</span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-neutral-500 text-[11px]">Warna:</span>
                  <input
                    type="color"
                    value={item.color}
                    onChange={(e) => onUpdateTextOverlay(item.id, { color: e.target.value })}
                    className="w-6 h-6 rounded border border-neutral-700 bg-transparent cursor-pointer"
                  />
                </div>

                <label className="flex items-center gap-1.5 text-[11px] text-neutral-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={item.hasBackground}
                    onChange={(e) => onUpdateTextOverlay(item.id, { hasBackground: e.target.checked })}
                    className="rounded bg-neutral-800 border-neutral-700 text-amber-500 focus:ring-0"
                  />
                  <span>Kotak Latar</span>
                </label>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
