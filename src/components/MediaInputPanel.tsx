import React, { useRef } from 'react';
import { Video, Image as ImageIcon, Volume2, VolumeX, Gauge, Trash2, ArrowUp, ArrowDown, Plus, Sparkles, Film, Upload, Loader2, RotateCcw, X } from 'lucide-react';
import { MediaItem, IntroMediaItem } from '../types';
import { getLocalFilePath } from '../utils/filePath';
import { cancelVideoPreviewLoad, probeBrowserVideoAndEnsureProxy, requestServerVideoPreviewProxy } from '../utils/videoProxy';

interface MediaInputPanelProps {
  mediaItems: MediaItem[];
  activeMediaIndex: number;
  onSelectMedia: (index: number) => void;
  onAddMedia: (item: MediaItem) => void;
  onUpdateMedia: (id: string, updates: Partial<MediaItem>) => void;
  onRemoveMedia: (id: string) => void;
  onReorderMedia: (fromIndex: number, toIndex: number) => void;
  onBulkMute?: (isMuted: boolean) => void;
  onBulkVolume?: (volume: number) => void;
  onBulkSpeed?: (speed: number) => void;
  introMedia: IntroMediaItem | null;
  onSetIntroMedia: (item: IntroMediaItem | null) => void;
  onUpdateIntroMedia: (updates: Partial<IntroMediaItem>) => void;
  isIntroPreviewSelected?: boolean;
  onSelectIntroPreview?: () => void;
  introSeamlessTransition?: boolean;
  introCrossfadeDuration?: number;
  onUpdateIntroTransition?: (updates: { introSeamlessTransition?: boolean; introCrossfadeDuration?: number }) => void;
}

export const MediaInputPanel: React.FC<MediaInputPanelProps> = ({
  mediaItems,
  activeMediaIndex,
  onSelectMedia,
  onAddMedia,
  onUpdateMedia,
  onRemoveMedia,
  onReorderMedia,
  onBulkMute,
  onBulkVolume,
  onBulkSpeed,
  introMedia,
  onSetIntroMedia,
  onUpdateIntroMedia,
  isIntroPreviewSelected = false,
  onSelectIntroPreview,
  introSeamlessTransition = true,
  introCrossfadeDuration = 1.5,
  onUpdateIntroTransition,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const introInputRef = useRef<HTMLInputElement | null>(null);

  // Intro File Upload Handler (Single Video or Image, never looped)
  const handleIntroFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isVideo = file.type.startsWith('video') || /\.(mp4|mkv|mov|avi|webm|ts|flv|hevc|h265)$/i.test(file.name);
    const nonBrowserExt = /\.(mkv|avi|flv|ts|m2ts|wmv|hevc|h265|mxf)$/i.test(file.name);
    const url = URL.createObjectURL(file);
    const localPath = getLocalFilePath(file);
    const introId = `intro_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;

    const newIntro: IntroMediaItem = {
      id: introId,
      name: file.name,
      type: isVideo ? 'video' : 'image',
      url,
      localPath,
      file,
      duration: isVideo ? 10 : 5,
      isMuted: false,
      speed: 1.0,
      proxyStatus: isVideo && nonBrowserExt ? 'converting' : 'none',
    };

    onSetIntroMedia(newIntro);

    if (isVideo) {
      probeBrowserVideoAndEnsureProxy({
        mediaKey: introId,
        file,
        blobUrl: url,
        localPath,
        fallbackDuration: 10,
        onPatch: (updates) => onUpdateIntroMedia(updates),
      });
    }

    if (introInputRef.current) introInputRef.current.value = '';
  };

  // File Upload Handler (Main Looping Video or Image)
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    Array.from(files).forEach((file, idx) => {
      const isVideo = file.type.startsWith('video') || /\.(mp4|mkv|mov|avi|webm|ts|flv|hevc|h265)$/i.test(file.name);
      const nonBrowserExt = /\.(mkv|avi|flv|ts|m2ts|wmv|hevc|h265|mxf)$/i.test(file.name);
      const url = URL.createObjectURL(file);
      const localPath = getLocalFilePath(file);
      const itemId = `media_${Date.now()}_${idx}_${Math.random().toString(36).substr(2, 4)}`;

      const newItem: MediaItem = {
        id: itemId,
        name: file.name,
        type: isVideo ? 'video' : 'image',
        url,
        localPath,
        file,
        duration: isVideo ? 15 : 8, // default fallback duration
        isMuted: false,
        volume: 1.0,
        speed: 1.0,
        order: mediaItems.length + idx,
        proxyStatus: isVideo && nonBrowserExt ? 'converting' : 'none',
      };

      onAddMedia(newItem);

      if (isVideo) {
        probeBrowserVideoAndEnsureProxy({
          mediaKey: itemId,
          file,
          blobUrl: url,
          localPath,
          fallbackDuration: 15,
          onPatch: (updates) => onUpdateMedia(itemId, updates),
        });
      }
    });

    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const videoItems = mediaItems.filter((m) => m.type === 'video');
  const allVideosMuted = videoItems.length > 0 && videoItems.every((m) => m.isMuted);

  const handleToggleBulkMute = () => {
    const nextState = !allVideosMuted;
    if (onBulkMute) {
      onBulkMute(nextState);
    } else {
      mediaItems.forEach((m) => {
        if (m.type === 'video') onUpdateMedia(m.id, { isMuted: nextState });
      });
    }
  };

  const handleApplyBulkSpeed = (speed: number) => {
    if (onBulkSpeed) {
      onBulkSpeed(speed);
    } else {
      mediaItems.forEach((m) => {
        onUpdateMedia(m.id, { speed });
      });
    }
  };

  const handleApplyBulkVolume = (volume: number) => {
    const safeVol = Math.max(0, Math.min(2, volume));
    if (onBulkVolume) {
      onBulkVolume(safeVol);
    } else {
      mediaItems.forEach((m) => {
        if (m.type === 'video') {
          onUpdateMedia(m.id, { volume: safeVol, isMuted: safeVol <= 0 });
        }
      });
    }
  };

  return (
    <div className="flex flex-col gap-3 p-4 bg-neutral-900 border border-neutral-800 rounded-xl">
      {/* Standalone Intro Upload Section (1x di Awal, Tanpa Loop) */}
      <div className="p-3 bg-neutral-950/75 border border-cyan-500/25 rounded-xl flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 bg-cyan-500/15 border border-cyan-500/30 rounded-md text-cyan-400 shrink-0">
              <Film className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h4 className="text-xs font-semibold text-neutral-100 truncate">
                  Video / Gambar Intro (Opsional)
                </h4>
                <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-[9px] font-bold text-cyan-300 uppercase tracking-wider shrink-0">
                  Putar 1x di Awal · Tanpa Loop
                </span>
              </div>
              <p className="text-[10px] text-neutral-400">
                Tayang berdiri sendiri di depan sebelum media looping utama dimulai.
              </p>
            </div>
          </div>

          <input
            ref={introInputRef}
            type="file"
            accept="video/*,image/*"
            className="hidden"
            onChange={handleIntroFileChange}
          />

          <button
            type="button"
            onClick={() => introInputRef.current?.click()}
            className="flex items-center gap-1.5 px-2.5 py-1.5 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/35 text-[11px] font-semibold rounded-lg transition-colors shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{introMedia ? 'Ganti Intro' : 'Upload Intro'}</span>
          </button>
        </div>

        {introMedia ? (
          <div
            onClick={() => onSelectIntroPreview?.()}
            className={`p-2.5 rounded-lg border transition-all cursor-pointer flex flex-col gap-2 ${
              isIntroPreviewSelected
                ? 'bg-neutral-800/90 border-cyan-400/60 shadow-sm'
                : 'bg-neutral-900/80 border-neutral-800 hover:border-cyan-500/40'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-1.5 bg-cyan-500/15 rounded text-cyan-300 shrink-0">
                  {introMedia.type === 'video' ? <Video className="w-3.5 h-3.5" /> : <ImageIcon className="w-3.5 h-3.5" />}
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-xs font-medium text-neutral-100 truncate">{introMedia.name}</span>
                  <span className="text-[10px] text-neutral-400 tabular-nums">
                    INTRO {introMedia.type.toUpperCase()} ·{' '}
                    {Math.abs((introMedia.speed || 1) - 1) > 0.01 ? (
                      <span className="text-cyan-300 font-mono">
                        Asli {introMedia.duration}s &rarr; {Number((introMedia.duration / (introMedia.speed || 1)).toFixed(1))}s (@{introMedia.speed}x)
                      </span>
                    ) : (
                      `${introMedia.duration}s`
                    )}
                    {' · '}
                    <span className="text-cyan-400 font-semibold">1x di Depan (Non-Loop)</span>
                    {introMedia.proxyStatus === 'converting' && (
                      <span className="ml-1.5 inline-flex items-center gap-1.5 text-amber-300 font-medium">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>{introMedia.proxyStatusText || 'Membaca stream langsung...'}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            cancelVideoPreviewLoad(introMedia.id);
                            onUpdateIntroMedia({
                              proxyStatus: 'failed',
                              proxyStatusText: undefined,
                              proxyError: 'Dibatalkan — file asli tetap siap dirender.',
                            });
                          }}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border border-neutral-700 text-[10px]"
                          title="Batalkan baca preview dan langsung render saja"
                        >
                          <X className="w-2.5 h-2.5" />
                          <span>Batal</span>
                        </button>
                      </span>
                    )}
                    {introMedia.proxyStatus === 'ready' && (
                      <span className="ml-1.5 text-emerald-400 font-medium">
                        · Direct {(introMedia.videoCodec || 'H.265').toUpperCase()} (Tanpa Konversi)
                      </span>
                    )}
                    {introMedia.proxyStatus === 'failed' && (
                      <span className="ml-1.5 inline-flex items-center gap-1.5 text-amber-400/90" title={introMedia.proxyError || ''}>
                        <span>· Render tetap normal</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void requestServerVideoPreviewProxy({
                              mediaKey: introMedia.id,
                              file: introMedia.file,
                              fileName: introMedia.name,
                              localPath: introMedia.localPath,
                              forceTranscode: true,
                              onPatch: (updates) => onUpdateIntroMedia(updates),
                            });
                          }}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 text-[10px] font-medium"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          <span>Coba Lagi</span>
                        </button>
                      </span>
                    )}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  cancelVideoPreviewLoad(introMedia.id);
                  onSetIntroMedia(null);
                }}
                className="p-1 text-neutral-500 hover:text-red-400 transition-colors shrink-0"
                title="Hapus Video/Gambar Intro"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-neutral-800/70 text-[11px]" onClick={(e) => e.stopPropagation()}>
              {introMedia.type === 'video' ? (
                <button
                  type="button"
                  onClick={() => onUpdateIntroMedia({ isMuted: !introMedia.isMuted })}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    introMedia.isMuted
                      ? 'bg-red-500/10 text-red-400 border border-red-500/30'
                      : 'bg-neutral-800 text-neutral-200 hover:text-white'
                  }`}
                >
                  {introMedia.isMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                  <span>{introMedia.isMuted ? 'Audio Intro Dimatikan' : 'Audio Intro Aktif'}</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5 text-[11px] text-neutral-300">
                  <span>Durasi Tampil Intro:</span>
                  <input
                    type="number"
                    min={1}
                    max={300}
                    value={introMedia.duration}
                    onChange={(e) => onUpdateIntroMedia({ duration: Math.max(1, parseInt(e.target.value, 10) || 5) })}
                    className="w-14 px-1.5 py-0.5 bg-neutral-950 border border-neutral-700 rounded text-center font-mono text-white text-[11px]"
                  />
                  <span>detik</span>
                </div>
              )}

              {introMedia.type === 'video' && (
                <div className="flex items-center gap-1.5 text-[11px]">
                  <Gauge className="w-3 h-3 text-cyan-400" />
                  <span className="text-neutral-400">Speed:</span>
                  <select
                    value={String(Number(introMedia.speed || 1))}
                    onChange={(e) => onUpdateIntroMedia({ speed: parseFloat(e.target.value) })}
                    className="bg-neutral-950 border border-neutral-700 text-neutral-200 text-[11px] rounded px-1.5 py-0.5 focus:outline-none focus:border-cyan-500 font-mono"
                  >
                    <option value="0.25">0.25x</option>
                    <option value="0.5">0.5x</option>
                    <option value="0.75">0.75x</option>
                    <option value="1">1.0x (Normal)</option>
                    <option value="1.25">1.25x</option>
                    <option value="1.5">1.5x</option>
                    <option value="2">2.0x</option>
                    <option value="4">4.0x</option>
                  </select>
                </div>
              )}
            </div>

            {onUpdateIntroTransition && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-neutral-800/70 text-[11px]"
                onClick={(e) => e.stopPropagation()}
              >
                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(introSeamlessTransition)}
                    onChange={(e) => onUpdateIntroTransition({ introSeamlessTransition: e.target.checked })}
                    className="rounded bg-neutral-800 border-neutral-700 text-cyan-400 focus:ring-0"
                  />
                  <span className={introSeamlessTransition ? 'text-cyan-200 font-medium' : 'text-neutral-400'}>
                    Seamless Transisi Intro &rarr; Video Utama
                  </span>
                </label>

                {introSeamlessTransition && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-neutral-400">Crossfade:</span>
                    <select
                      value={String(Number(introCrossfadeDuration || 1.5))}
                      onChange={(e) =>
                        onUpdateIntroTransition({ introCrossfadeDuration: parseFloat(e.target.value) || 1.5 })
                      }
                      className="bg-neutral-950 border border-neutral-700 text-cyan-300 text-[11px] rounded px-1.5 py-0.5 focus:outline-none focus:border-cyan-500 font-mono"
                    >
                      <option value="0.5">0.5 detik</option>
                      <option value="1">1.0 detik</option>
                      <option value="1.5">1.5 detik</option>
                      <option value="2">2.0 detik</option>
                      <option value="3">3.0 detik</option>
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => introInputRef.current?.click()}
            className="py-2.5 px-3 text-center text-[11px] text-neutral-400 hover:text-cyan-200 border border-dashed border-neutral-700 hover:border-cyan-500/40 rounded-lg transition-colors"
          >
            Klik <strong>Upload Intro</strong> untuk menambahkan video atau gambar intro 1x di awal (tanpa loop)
          </button>
        )}
      </div>

      {/* Main Looping Media Section Header */}
      <div className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-neutral-800 rounded-md text-amber-400">
            <Video className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-neutral-100">1. Input Video & Gambar (Auto Loop)</h3>
            <p className="text-[11px] text-neutral-400">Semua media utama otomatis di-looping hingga durasi target</p>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="video/*,image/*"
          multiple
          className="hidden"
          onChange={handleFileChange}
        />

        <button
          onClick={() => fileInputRef.current?.click()}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-xs font-medium rounded-lg border border-neutral-700 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Upload File Lokal</span>
        </button>
      </div>

      {/* Bulk Controls Toolbar (Mute Massal & Speed Massal) */}
      {mediaItems.length > 0 && (
        <div className="p-2.5 bg-neutral-950/70 border border-amber-500/20 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-neutral-300 font-semibold text-[11px]">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Aksi Massal ({mediaItems.length} media):</span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Tombol Mute / Unmute Massal */}
            <button
              onClick={handleToggleBulkMute}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-all whitespace-nowrap ${
                allVideosMuted
                  ? 'bg-red-500/20 text-red-300 border border-red-500/40 hover:bg-red-500/30'
                  : 'bg-neutral-800 text-neutral-200 border border-neutral-700 hover:bg-neutral-700'
              }`}
              title="Aktifkan atau matikan suara semua video sekaligus"
            >
              {allVideosMuted ? <VolumeX className="w-3.5 h-3.5 text-red-400" /> : <Volume2 className="w-3.5 h-3.5 text-neutral-400" />}
              <span>{allVideosMuted ? 'Unmute Semua Audio' : 'Matikan Semua Audio'}</span>
            </button>

            {/* Slider Volume Massal (khusus jika ada video) */}
            {videoItems.length > 0 && (
              <div
                className="flex items-center gap-1.5 bg-neutral-900 border border-neutral-700 rounded px-2 py-0.5"
                title="Atur volume audio semua video sekaligus (0% - 200%)"
              >
                <Volume2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="text-[11px] text-neutral-400 font-medium">Vol:</span>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={allVideosMuted ? 0 : Number(videoItems[0]?.volume ?? 1)}
                  onChange={(e) => handleApplyBulkVolume(parseFloat(e.target.value))}
                  className="w-16 h-1 bg-neutral-800 rounded appearance-none accent-amber-500 cursor-pointer"
                />
                <span className="text-[10px] font-mono text-amber-300 w-8 text-right tabular-nums">
                  {Math.round((allVideosMuted ? 0 : Number(videoItems[0]?.volume ?? 1)) * 100)}%
                </span>
              </div>
            )}

            {/* Selector Speed Massal */}
            <div className="flex items-center gap-1.5 bg-neutral-900 border border-neutral-700 rounded px-2 py-0.5">
              <Gauge className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-[11px] text-neutral-400 font-medium">Speed Massal:</span>
              <select
                value={String(Number(mediaItems[0]?.speed || 1))}
                onChange={(e) => handleApplyBulkSpeed(parseFloat(e.target.value))}
                className="bg-transparent text-amber-300 text-[11px] font-mono font-bold focus:outline-none cursor-pointer"
                title="Terapkan kecepatan playback ini ke semua video/gambar"
              >
                <option value="0.25" className="bg-neutral-900 text-white">0.25x (Super Slow)</option>
                <option value="0.5" className="bg-neutral-900 text-white">0.5x (Slow-mo)</option>
                <option value="0.75" className="bg-neutral-900 text-white">0.75x</option>
                <option value="1" className="bg-neutral-900 text-white">1.0x (Normal)</option>
                <option value="1.25" className="bg-neutral-900 text-white">1.25x</option>
                <option value="1.5" className="bg-neutral-900 text-white">1.5x (Fast)</option>
                <option value="2" className="bg-neutral-900 text-white">2.0x (Double)</option>
                <option value="4" className="bg-neutral-900 text-white">4.0x (Timelapse)</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Media Item List */}
      <div className="flex flex-col gap-2 max-h-[300px] overflow-y-auto pr-1">
        {mediaItems.length === 0 ? (
          <div className="py-8 text-center text-xs text-neutral-500 border border-dashed border-neutral-800 rounded-lg flex flex-col items-center justify-center gap-1">
            <Video className="w-6 h-6 text-neutral-700" />
            <span>Belum ada video atau gambar. Silakan klik tombol <strong>Upload File Lokal</strong> di atas.</span>
          </div>
        ) : (
          mediaItems.map((item, idx) => {
            const isActive = !isIntroPreviewSelected && idx === activeMediaIndex;
            return (
              <div
                key={item.id}
                onClick={() => onSelectMedia(idx)}
                className={`p-3 rounded-lg border transition-all cursor-pointer flex flex-col gap-2.5 ${
                  isActive
                    ? 'bg-neutral-800/90 border-amber-500/50 shadow-sm'
                    : 'bg-neutral-950/50 border-neutral-800 hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-1.5 bg-neutral-800 rounded text-neutral-300 shrink-0">
                      {item.type === 'video' ? <Video className="w-3.5 h-3.5" /> : <ImageIcon className="w-3.5 h-3.5" />}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-xs font-medium text-neutral-200 truncate">{item.name}</span>
                      <span className="text-[11px] text-neutral-500 tabular-nums">
                        {item.type.toUpperCase()} ·{' '}
                        {Math.abs((item.speed || 1) - 1) > 0.01 ? (
                          <span className="text-amber-300 font-mono">
                            Asli {item.duration}s &rarr; {Number((item.duration / (item.speed || 1)).toFixed(1))}s (@{item.speed}x)
                          </span>
                        ) : (
                          `${item.duration}s`
                        )}
                        {' · '}
                        <span className="text-cyan-400 font-medium">Auto Loop</span>
                        {item.proxyStatus === 'converting' && (
                          <span className="ml-1.5 inline-flex items-center gap-1.5 text-amber-300 font-medium">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>{item.proxyStatusText || 'Membaca stream langsung...'}</span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                cancelVideoPreviewLoad(item.id);
                                onUpdateMedia(item.id, {
                                  proxyStatus: 'failed',
                                  proxyStatusText: undefined,
                                  proxyError: 'Dibatalkan — file asli tetap siap dirender.',
                                });
                              }}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border border-neutral-700 text-[10px]"
                              title="Batalkan baca preview dan langsung render saja"
                            >
                              <X className="w-2.5 h-2.5" />
                              <span>Batal</span>
                            </button>
                          </span>
                        )}
                        {item.proxyStatus === 'ready' && (
                          <span className="ml-1.5 text-emerald-400 font-medium">
                            · Direct {(item.videoCodec || 'H.265').toUpperCase()} (Tanpa Konversi)
                          </span>
                        )}
                        {item.proxyStatus === 'failed' && (
                          <span className="ml-1.5 inline-flex items-center gap-1.5 text-amber-400/90" title={item.proxyError || ''}>
                            <span>· Render tetap normal</span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void requestServerVideoPreviewProxy({
                                  mediaKey: item.id,
                                  file: item.file,
                                  fileName: item.name,
                                  localPath: item.localPath,
                                  forceTranscode: true,
                                  onPatch: (updates) => onUpdateMedia(item.id, updates),
                                });
                              }}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 text-[10px] font-medium"
                            >
                              <RotateCcw className="w-2.5 h-2.5" />
                              <span>Coba Lagi</span>
                            </button>
                          </span>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    {/* Move Up */}
                    <button
                      disabled={idx === 0}
                      onClick={() => onReorderMedia(idx, idx - 1)}
                      className="p-1 text-neutral-500 hover:text-neutral-300 disabled:opacity-30 disabled:pointer-events-none"
                      title="Pindahkan ke atas"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    {/* Move Down */}
                    <button
                      disabled={idx === mediaItems.length - 1}
                      onClick={() => onReorderMedia(idx, idx + 1)}
                      className="p-1 text-neutral-500 hover:text-neutral-300 disabled:opacity-30 disabled:pointer-events-none"
                      title="Pindahkan ke bawah"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    {/* Remove */}
                    <button
                      onClick={() => {
                        cancelVideoPreviewLoad(item.id);
                        onRemoveMedia(item.id);
                      }}
                      className="p-1 text-neutral-500 hover:text-red-400 transition-colors"
                      title="Hapus Media"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Sub-controls: Mute/Unmute & Playback Speed */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-neutral-800/60 text-xs" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Mute toggle + Volume slider for video, or duration for image */}
                    {item.type === 'video' ? (
                      <>
                        <button
                          onClick={() => onUpdateMedia(item.id, { isMuted: !item.isMuted })}
                          className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                            item.isMuted
                              ? 'bg-red-500/10 text-red-400 border border-red-500/30'
                              : 'bg-neutral-800 text-neutral-300 hover:text-white'
                          }`}
                        >
                          {item.isMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                          <span>{item.isMuted ? 'Audio Dimatikan' : 'Audio Aktif'}</span>
                        </button>
                        <div className="flex items-center gap-1.5 bg-neutral-900/90 border border-neutral-800 rounded px-2 py-1">
                          <span className="text-[10px] text-neutral-400">Vol</span>
                          <input
                            type="range"
                            min={0}
                            max={2}
                            step={0.05}
                            value={item.isMuted ? 0 : (typeof item.volume === 'number' ? item.volume : 1.0)}
                            onChange={(e) => {
                              const nextVol = parseFloat(e.target.value);
                              onUpdateMedia(item.id, {
                                volume: nextVol,
                                isMuted: nextVol <= 0.005,
                              });
                            }}
                            className="w-16 sm:w-20 accent-amber-500 cursor-pointer h-1"
                            title="Atur volume audio video (0% - 200%)"
                          />
                          <span className="text-[10px] font-mono text-amber-400 min-w-[2.4rem] text-right">
                            {Math.round((item.isMuted ? 0 : Number(item.volume ?? 1)) * 100)}%
                          </span>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center gap-1.5 text-[11px] text-neutral-400">
                        <span>Durasi:</span>
                        <input
                          type="number"
                          min={2}
                          max={60}
                          value={item.duration}
                          onChange={(e) => onUpdateMedia(item.id, { duration: Math.max(2, parseInt(e.target.value) || 5) })}
                          className="w-12 px-1.5 py-0.5 bg-neutral-900 border border-neutral-700 rounded text-center font-mono text-white text-[11px]"
                        />
                        <span>dtk</span>
                      </div>
                    )}
                  </div>

                  {/* Playback speed selector */}
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <Gauge className="w-3 h-3 text-neutral-400" />
                    <span className="text-neutral-400">Speed:</span>
                    <select
                      value={String(Number(item.speed || 1))}
                      onChange={(e) => onUpdateMedia(item.id, { speed: parseFloat(e.target.value) })}
                      className="bg-neutral-900 border border-neutral-700 text-neutral-200 text-[11px] rounded px-1.5 py-0.5 focus:outline-none focus:border-amber-500 font-mono"
                    >
                      <option value="0.25">0.25x</option>
                      <option value="0.5">0.5x</option>
                      <option value="0.75">0.75x</option>
                      <option value="1">1.0x (Normal)</option>
                      <option value="1.25">1.25x</option>
                      <option value="1.5">1.5x</option>
                      <option value="2">2.0x</option>
                      <option value="4">4.0x</option>
                    </select>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
