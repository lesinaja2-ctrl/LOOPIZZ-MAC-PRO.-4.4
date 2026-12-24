import React, { useState } from 'react';
import { Mic2, Zap, ExternalLink, RefreshCw, Trash2, Plus, Key } from 'lucide-react';
import { AutoLyricsConfig, LyricLine, AudioTrack } from '../types';
import { parseApiKeyList } from '../utils/hwidKeyVault';

interface AutoLyricsPanelProps {
  lyricsConfig: AutoLyricsConfig;
  onChangeLyricsConfig: (updated: Partial<AutoLyricsConfig>) => void;
  activeTrack: AudioTrack | null;
  onOpenQuickApiModal?: () => void;
}

export const AutoLyricsPanel: React.FC<AutoLyricsPanelProps> = ({
  lyricsConfig,
  onChangeLyricsConfig,
  activeTrack,
  onOpenQuickApiModal,
}) => {
  const [newLineText, setNewLineText] = useState('');
  const [newLineStart, setNewLineStart] = useState(0);
  const [newLineEnd, setNewLineEnd] = useState(6);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleGenerateLyricsWithGroq = async () => {
    onChangeLyricsConfig({ isGenerating: true });
    setStatusMessage('Menghubungkan ke Groq API / AI Transcriber...');

    try {
      const response = await fetch('/api/groq/generate-lyrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          groqApiKey: lyricsConfig.groqApiKey,
          trackName: activeTrack?.name || 'Ambient Music',
          artist: activeTrack?.artist || 'Producer',
          durationSec: activeTrack?.duration || 180,
        }),
      });

      const data = await response.json();
      if (data.success && Array.isArray(data.lines) && data.lines.length > 0) {
        const formattedLines: LyricLine[] = data.lines.map((l: any, i: number) => ({
          id: `line_${Date.now()}_${i}`,
          startSec: l.startSec || i * 8,
          endSec: l.endSec || (i + 1) * 8 - 1,
          text: l.text || '',
        }));

        onChangeLyricsConfig({
          lines: formattedLines,
          enabled: true,
          isGenerating: false,
        });
        setStatusMessage(`Sukses! ${formattedLines.length} baris lirik otomatis tersinkron via ${data.provider || 'Groq AI'}`);
      } else {
        onChangeLyricsConfig({ isGenerating: false });
        setStatusMessage('Gagal menghasilkan lirik. Coba lagi atau masukkan lirik manual.');
      }
    } catch (e: any) {
      console.error('Error generating lyrics:', e);
      onChangeLyricsConfig({ isGenerating: false });
      setStatusMessage('Terjadi kesalahan jaringan.');
    }
  };

  const handleAddManualLine = () => {
    if (!newLineText.trim()) return;
    const newLine: LyricLine = {
      id: `line_${Date.now()}`,
      startSec: newLineStart,
      endSec: newLineEnd,
      text: newLineText.trim(),
    };
    onChangeLyricsConfig({
      lines: [...lyricsConfig.lines, newLine],
      enabled: true,
    });
    setNewLineText('');
    setNewLineStart(newLineEnd);
    setNewLineEnd(newLineEnd + 6);
  };

  const handleRemoveLine = (id: string) => {
    onChangeLyricsConfig({
      lines: lyricsConfig.lines.filter((l) => l.id !== id),
    });
  };

  const displayStyles = [
    { id: 'karaoke_glow', label: 'Karaoke Glow', desc: 'Teks bercahaya neon berdenyut' },
    { id: 'center_cinema', label: 'Cinema Subtitle', desc: 'Subtitle film layar lebar di tengah' },
    { id: 'minimal_subtitle', label: 'Minimalist Clean', desc: 'Teks bersih tanpa efek berlebih' },
    { id: 'retro_typewriter', label: 'Typewriter Vintage', desc: 'Gaya mesin tik lo-fi aesthetic' },
  ];

  return (
    <div className="flex flex-col gap-3.5 p-3.5 bg-neutral-900 border border-neutral-800 rounded-xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-neutral-800 rounded-md text-amber-400">
            <Mic2 className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-semibold text-neutral-100">7. Fitur Auto Lirik & Subtitle (Groq AI)</h3>
            <p className="text-[10px] text-neutral-400">
              Sinkronisasi lirik otomatis per detik menggunakan Groq Whisper & Llama
            </p>
          </div>
        </div>

        <button
          onClick={() => onChangeLyricsConfig({ enabled: !lyricsConfig.enabled })}
          className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
            lyricsConfig.enabled
              ? 'bg-amber-500 text-neutral-950 shadow-sm'
              : 'bg-neutral-800 text-neutral-400 hover:text-white'
          }`}
        >
          {lyricsConfig.enabled ? 'LIRIK AKTIF' : 'LIRIK OFF'}
        </button>
      </div>

      {/* Groq API Key Input Card */}
      <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-lg flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-orange-400">
            <Zap className="w-3.5 h-3.5" />
            <span>Groq API Key (Auto Transkrip Cepat)</span>
            {(() => {
              const groqKeys = parseApiKeyList(lyricsConfig.groqApiKey);
              return groqKeys.length > 0 ? (
                <span className="px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-500/35 text-[10px] font-bold text-orange-300">
                  {groqKeys.length} Key{groqKeys.length > 1 ? ' · Rotasi' : ''}
                </span>
              ) : null;
            })()}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {onOpenQuickApiModal && (
              <button
                type="button"
                onClick={onOpenQuickApiModal}
                className="flex items-center gap-1 px-2.5 py-1 bg-orange-500/15 hover:bg-orange-500/25 text-orange-200 border border-orange-500/40 rounded-lg text-[11px] font-bold transition-colors"
                title="Tambahkan 1 atau banyak API Key Groq sekaligus (otomatis masuk ke Pengaturan)"
              >
                <Key className="w-3 h-3" />
                <span>+ Tambahkan API Key Groq</span>
              </button>
            )}
            <a
              href="https://console.groq.com/keys"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 text-[11px] text-orange-400 hover:text-orange-300 underline"
            >
              <span>Dapatkan Key Gratis</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="password"
            value={parseApiKeyList(lyricsConfig.groqApiKey).length > 1 ? '' : lyricsConfig.groqApiKey}
            onChange={(e) => onChangeLyricsConfig({ groqApiKey: e.target.value })}
            readOnly={parseApiKeyList(lyricsConfig.groqApiKey).length > 1}
            onClick={() => {
              if (parseApiKeyList(lyricsConfig.groqApiKey).length > 1 && onOpenQuickApiModal) {
                onOpenQuickApiModal();
              }
            }}
            placeholder={
              parseApiKeyList(lyricsConfig.groqApiKey).length > 1
                ? `${parseApiKeyList(lyricsConfig.groqApiKey).length} API Key Groq aktif (klik '+ Tambahkan API Key Groq' untuk kelola)`
                : 'gsk_... (Tempel API Key Groq atau klik + Tambahkan API Key Groq)'
            }
            className="flex-1 px-2.5 py-1.5 bg-neutral-900 border border-neutral-800 rounded-lg text-white font-mono text-[11px] focus:outline-none focus:border-orange-500"
          />

          <button
            disabled={lyricsConfig.isGenerating}
            onClick={handleGenerateLyricsWithGroq}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-semibold text-xs rounded-lg transition-colors shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${lyricsConfig.isGenerating ? 'animate-spin' : ''}`} />
            <span>{lyricsConfig.isGenerating ? 'Memproses...' : 'Generate Auto Lirik'}</span>
          </button>
        </div>

        {statusMessage && (
          <span className="text-[11px] text-emerald-400 font-medium">{statusMessage}</span>
        )}
      </div>

      {lyricsConfig.enabled && (
        <div className="flex flex-col gap-3 pt-2 border-t border-neutral-800">
          {/* Display Style & Font Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="flex flex-col gap-1">
              <span className="text-neutral-400 font-semibold text-[11px]">Gaya Tampilan Lirik:</span>
              <select
                value={lyricsConfig.displayStyle}
                onChange={(e) => onChangeLyricsConfig({ displayStyle: e.target.value as any })}
                className="bg-neutral-950 border border-neutral-800 text-neutral-200 rounded-lg px-2 py-1 text-xs"
              >
                {displayStyles.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-[11px] text-neutral-400">
                <span className="font-semibold text-neutral-300">Ukuran Font:</span>
                <span className="font-mono text-white">{lyricsConfig.fontSize}px</span>
              </div>
              <input
                type="range"
                min={16}
                max={48}
                value={lyricsConfig.fontSize}
                onChange={(e) => onChangeLyricsConfig({ fontSize: parseInt(e.target.value) })}
                className="w-full h-1 bg-neutral-800 rounded accent-amber-500 cursor-pointer"
              />
            </div>
          </div>

          {/* Color & Screen Position */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-neutral-400 text-[11px]">Warna Teks Lirik:</span>
              <input
                type="color"
                value={lyricsConfig.activeColor}
                onChange={(e) => onChangeLyricsConfig({ activeColor: e.target.value })}
                className="w-6 h-6 rounded border border-neutral-700 bg-transparent cursor-pointer"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-neutral-400 text-[11px]">Posisi:</span>
              <select
                value={lyricsConfig.position}
                onChange={(e) => onChangeLyricsConfig({ position: e.target.value as any })}
                className="bg-neutral-950 border border-neutral-800 text-neutral-200 rounded px-2 py-0.5 text-xs"
              >
                <option value="bottom">Bawah Layar</option>
                <option value="center">Tengah Layar</option>
                <option value="top">Atas Layar</option>
              </select>
            </div>
          </div>

          {/* Manual Line Add */}
          <div className="flex items-center gap-2 pt-1 border-t border-neutral-800">
            <input
              type="text"
              value={newLineText}
              onChange={(e) => setNewLineText(e.target.value)}
              placeholder="Tulis baris lirik manual..."
              className="flex-1 px-2.5 py-1 bg-neutral-950 border border-neutral-800 rounded text-xs text-white placeholder-neutral-500"
            />
            <div className="flex items-center gap-1 text-[11px] font-mono text-neutral-400">
              <input
                type="number"
                min={0}
                value={newLineStart}
                onChange={(e) => setNewLineStart(parseInt(e.target.value) || 0)}
                className="w-10 px-1 py-0.5 bg-neutral-950 border border-neutral-700 rounded text-center text-white"
              />
              <span>-</span>
              <input
                type="number"
                min={1}
                value={newLineEnd}
                onChange={(e) => setNewLineEnd(parseInt(e.target.value) || 1)}
                className="w-10 px-1 py-0.5 bg-neutral-950 border border-neutral-700 rounded text-center text-white"
              />
              <span>dtk</span>
            </div>
            <button
              onClick={handleAddManualLine}
              className="px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-medium rounded border border-neutral-700"
            >
              + Baris
            </button>
          </div>

          {/* Lines Table */}
          <div className="flex flex-col border border-neutral-800 rounded-lg max-h-[160px] overflow-y-auto">
            {lyricsConfig.lines.length === 0 ? (
              <div className="p-3 text-center text-[11px] text-neutral-500">
                Belum ada baris lirik. Klik tombol "Generate Auto Lirik" atau masukkan baris di atas.
              </div>
            ) : (
              lyricsConfig.lines.map((line) => (
                <div
                  key={line.id}
                  className="flex items-center justify-between px-2.5 py-1.5 bg-neutral-950/40 border-b border-neutral-800/60 last:border-b-0 text-[11px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-amber-400 font-bold shrink-0">
                      {line.startSec}s-{line.endSec}s:
                    </span>
                    <span className="text-neutral-200 truncate">{line.text}</span>
                  </div>

                  <button
                    onClick={() => handleRemoveLine(line.id)}
                    className="p-1 text-neutral-500 hover:text-red-400 transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
