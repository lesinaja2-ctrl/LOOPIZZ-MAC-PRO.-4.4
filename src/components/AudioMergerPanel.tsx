import React, { useEffect, useRef, useState } from 'react';
import { openLocalFolder } from '../utils/openFolder';
import {
  Music,
  Upload,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Play,
  Pause,
  FolderOpen,
  Download,
  Sliders,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Layers,
  XCircle,
  Volume2,
  Send,
} from 'lucide-react';
import { AudioTrack } from '../types';
import { formatSecondsToTime } from '../utils/timeFormat';
import { getLocalFilePath } from '../utils/filePath';

interface MergeTrackItem {
  id: string;
  name: string;
  url: string;
  localPath?: string;
  file?: File;
  duration: number;
  volume: number;
}

interface AudioMergerPanelProps {
  workspaceAudioTracks: AudioTrack[];
  defaultOutputFolder?: string;
  onSendMergedToWorkspace?: (track: AudioTrack) => void;
}

export const AudioMergerPanel: React.FC<AudioMergerPanelProps> = ({
  workspaceAudioTracks,
  defaultOutputFolder = '',
  onSendMergedToWorkspace,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const pollRef = useRef<NodeJS.Timeout | null>(null);

  const [tracks, setTracks] = useState<MergeTrackItem[]>([]);
  const [previewPlayingId, setPreviewPlayingId] = useState<string | null>(null);

  const [outputFilename, setOutputFilename] = useState('Loopizz_Merged_Audio');
  const [outputFormat, setOutputFormat] = useState<'mp3' | 'm4a' | 'wav' | 'flac'>('mp3');
  const [audioBitrate, setAudioBitrate] = useState<'320k' | '256k' | '192k'>('320k');
  const [transitionMode, setTransitionMode] = useState<'gapless' | 'crossfade' | 'gap'>('gapless');
  const [crossfadeSec, setCrossfadeSec] = useState<number>(2);
  const [gapSec, setGapSec] = useState<number>(1);
  const [normalizeVolume, setNormalizeVolume] = useState<boolean>(true);
  const [outputFolder, setOutputFolder] = useState<string>(defaultOutputFolder || '');
  const [exactOutputPath, setExactOutputPath] = useState<string>('');

  const [isMerging, setIsMerging] = useState(false);
  const [mergeProgress, setMergeProgress] = useState(0);
  const [mergeSpeed, setMergeSpeed] = useState('-');
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [completedJobId, setCompletedJobId] = useState<string | null>(null);
  const [completedOutputPath, setCompletedOutputPath] = useState<string | null>(null);
  const [completedSizeMB, setCompletedSizeMB] = useState<string | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [mergeLogs, setMergeLogs] = useState<string[]>([]);
  const [noticeText, setNoticeText] = useState<string | null>(null);
  const [iframeBlockedNotice, setIframeBlockedNotice] = useState<boolean>(false);
  const browserDirHandleRef = useRef<any>(null);

  useEffect(() => {
    if (defaultOutputFolder && !outputFolder && !exactOutputPath) {
      setOutputFolder(defaultOutputFolder);
    }
  }, [defaultOutputFolder, outputFolder, exactOutputPath]);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      if (previewAudioRef.current) {
        try {
          previewAudioRef.current.pause();
        } catch {}
      }
    };
  }, []);

  const totalRawDuration = tracks.reduce((sum, t) => sum + (t.duration || 0), 0);
  const estimatedFinalDuration = (() => {
    if (tracks.length <= 1) return totalRawDuration;
    if (transitionMode === 'crossfade') {
      const overlapCount = tracks.length - 1;
      return Math.max(1, totalRawDuration - overlapCount * Math.min(crossfadeSec, 4));
    }
    if (transitionMode === 'gap') {
      return totalRawDuration + (tracks.length - 1) * gapSec;
    }
    return totalRawDuration;
  })();

  const handleUploadFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setNoticeText(null);
    setMergeError(null);

    Array.from(files).forEach((file) => {
      const url = URL.createObjectURL(file);
      const localPath = getLocalFilePath(file);
      const baseItem: MergeTrackItem = {
        id: `mrg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name.replace(/\.[^/.]+$/, ''),
        url,
        localPath,
        file,
        duration: 180,
        volume: 1.0,
      };

      let resolved = false;
      const probe = new Audio();
      probe.src = url;
      probe.onloadedmetadata = () => {
        if (resolved) return;
        resolved = true;
        baseItem.duration = Math.max(1, Math.round(probe.duration) || 180);
        setTracks((prev) => [...prev, baseItem]);
      };
      probe.onerror = () => {
        if (resolved) return;
        resolved = true;
        setTracks((prev) => [...prev, baseItem]);
      };
    });

    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleImportFromWorkspace = () => {
    if (workspaceAudioTracks.length === 0) {
      setNoticeText('Belum ada audio musik di Studio Workspace untuk diimpor.');
      return;
    }
    const existingIds = new Set(tracks.map((t) => t.id));
    const imported: MergeTrackItem[] = workspaceAudioTracks
      .filter((w) => !existingIds.has(`ws_${w.id}`))
      .map((w) => ({
        id: `ws_${w.id}`,
        name: w.name,
        url: w.url,
        localPath: w.localPath,
        file: w.file,
        duration: w.duration || 180,
        volume: typeof w.volume === 'number' ? w.volume : 1.0,
      }));
    if (imported.length === 0) {
      setNoticeText('Semua lagu dari Workspace sudah ada di daftar Merger.');
      return;
    }
    setTracks((prev) => [...prev, ...imported]);
    setNoticeText(`${imported.length} lagu berhasil diimpor dari Studio Workspace.`);
  };

  const handleTogglePreview = (item: MergeTrackItem) => {
    if (!previewAudioRef.current) {
      previewAudioRef.current = new Audio();
    }
    const player = previewAudioRef.current;

    if (previewPlayingId === item.id) {
      player.pause();
      setPreviewPlayingId(null);
      return;
    }

    player.src = item.url;
    player.volume = Math.min(1, item.volume);
    player.onended = () => setPreviewPlayingId(null);
    player.play().catch(() => {});
    setPreviewPlayingId(item.id);
  };

  const handleMoveTrack = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= tracks.length) return;
    const copy = [...tracks];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setTracks(copy);
  };

  const handleRemoveTrack = (id: string) => {
    if (previewPlayingId === id && previewAudioRef.current) {
      previewAudioRef.current.pause();
      setPreviewPlayingId(null);
    }
    setTracks((prev) => prev.filter((t) => t.id !== id));
  };

  const handleChooseSavePath = async () => {
    setMergeError(null);
    setIframeBlockedNotice(false);
    try {
      const desktopApi = (window as any).loopizzDesktop;
      if (desktopApi && typeof desktopApi.selectFolderDialog === 'function') {
        const data = await desktopApi.selectFolderDialog({
          currentFolder: outputFolder,
          purpose: 'audio',
        });
        if (data?.success && data.folderPath) {
          setOutputFolder(data.folderPath);
          setExactOutputPath('');
          setNoticeText(`Folder simpan dipilih: ${data.folderPath}`);
        }
        return;
      }

      const res = await fetch('/api/system/select-folder-dialog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentFolder: outputFolder,
          purpose: 'audio',
        }),
      });
      const data = await res.json();
      if (data?.success && data.folderPath) {
        setOutputFolder(data.folderPath);
        setExactOutputPath('');
        setNoticeText(`Folder simpan dipilih: ${data.folderPath}`);
        return;
      }

      if (data?.headless) {
        if (typeof (window as any).showDirectoryPicker === 'function') {
          try {
            const dirHandle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
            if (dirHandle?.name) {
              browserDirHandleRef.current = dirHandle;
              setOutputFolder(dirHandle.name);
              setExactOutputPath('');
              setNoticeText(`Folder Explorer dipilih: ${dirHandle.name}`);
            }
          } catch (err: any) {
            if (err?.name === 'SecurityError' || err?.name === 'NotAllowedError') {
              setIframeBlockedNotice(true);
            }
          }
          return;
        }
        if (typeof (window as any).showSaveFilePicker === 'function') {
          const safeName = (outputFilename || 'Loopizz_Merged_Audio').replace(/[<>:"/\\|?*]+/g, '_');
          try {
            const handle = await (window as any).showSaveFilePicker({
              suggestedName: `${safeName}.${outputFormat}`,
              types: [
                {
                  description: 'Audio File',
                  accept: { 'audio/*': ['.mp3', '.m4a', '.wav', '.flac'] },
                },
              ],
            });
            if (handle?.name) {
              setOutputFilename(handle.name.replace(/\.[^.]+$/, ''));
              setNoticeText(`Lokasi file tujuan diatur ke "${handle.name}".`);
            }
          } catch (err: any) {
            if (err?.name === 'SecurityError' || err?.name === 'NotAllowedError') {
              setIframeBlockedNotice(true);
            }
          }
          return;
        }
        setIframeBlockedNotice(true);
      }
    } catch {
      // User canceled dialog
    }
  };

  const stageFileIfNeeded = async (file?: File, existingPath?: string, name?: string): Promise<string | undefined> => {
    if (existingPath) return existingPath;
    if (!file) return undefined;
    const resp = await fetch('/api/ffmpeg/stage-file', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'x-filename': encodeURIComponent(file.name || name || 'audio.bin'),
      },
      body: file,
    });
    const data = await resp.json();
    if (data.success && data.localPath) return data.localPath;
    return undefined;
  };

  const handleStartMerge = async () => {
    setMergeError(null);
    setNoticeText(null);

    if (tracks.length < 2) {
      setMergeError('Tambahkan minimal 2 file audio untuk digabungkan menjadi satu file.');
      return;
    }

    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      setPreviewPlayingId(null);
    }

    setIsMerging(true);
    setMergeProgress(2);
    setMergeSpeed('-');
    setCompletedJobId(null);
    setCompletedOutputPath(null);
    setCompletedSizeMB(null);
    setMergeLogs(['[PREPARE] Menyiapkan & menyelaraskan semua file audio...']);

    try {
      const preparedTracks = await Promise.all(
        tracks.map(async (t) => ({
          id: t.id,
          name: t.name,
          duration: t.duration,
          volume: t.volume,
          localPath: await stageFileIfNeeded(t.file, t.localPath, t.name),
        }))
      );

      const missing = preparedTracks.find((t) => !t.localPath);
      if (missing) {
        setIsMerging(false);
        setMergeError(`File "${missing.name}" belum tersedia di disk lokal. Coba upload ulang file tersebut.`);
        return;
      }

      const startResp = await fetch('/api/audio/merge-start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tracks: preparedTracks,
          outputFormat,
          audioBitrate,
          transitionMode,
          crossfadeSec,
          gapSec,
          normalizeVolume,
          outputFolder,
          outputFilename,
          exactOutputPath,
        }),
      });
      const startData = await startResp.json();
      if (!startData?.success || !startData.jobId) {
        setIsMerging(false);
        setMergeError(startData?.error || 'Gagal memulai proses Audio Merger.');
        return;
      }

      const jId = startData.jobId;
      setActiveJobId(jId);

      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = setInterval(async () => {
        try {
          const stResp = await fetch(`/api/audio/merge-status/${encodeURIComponent(jId)}`);
          const st = await stResp.json();
          if (!st?.success) return;

          setMergeProgress(st.progress || 0);
          setMergeSpeed(st.speed || '-');
          if (Array.isArray(st.logs)) setMergeLogs(st.logs);

          if (st.status === 'completed') {
            if (pollRef.current) clearInterval(pollRef.current);
            setIsMerging(false);
            setMergeProgress(100);
            setCompletedJobId(jId);
            setCompletedOutputPath(st.outputPath || startData.outputPath);
            if (st.fileSize) {
              setCompletedSizeMB((st.fileSize / (1024 * 1024)).toFixed(2));
            }
          } else if (st.status === 'error' || st.status === 'canceled') {
            if (pollRef.current) clearInterval(pollRef.current);
            setIsMerging(false);
            if (st.status === 'error') {
              setMergeError(st.error || 'FFmpeg Audio Merger berhenti karena error.');
            }
          }
        } catch {}
      }, 600);
    } catch (err: any) {
      setIsMerging(false);
      setMergeError(err?.message || 'Terjadi kesalahan saat menggabungkan audio.');
    }
  };

  const handleCancelMerge = async () => {
    if (!activeJobId) return;
    try {
      await fetch(`/api/audio/merge-cancel/${encodeURIComponent(activeJobId)}`, { method: 'POST' });
    } catch {}
    if (pollRef.current) clearInterval(pollRef.current);
    setIsMerging(false);
    setNoticeText('Proses merger audio dibatalkan.');
  };

  const handleOpenOutputFolder = async () => {
    const targetPath = completedOutputPath || exactOutputPath || outputFolder;
    if (!targetPath) return;
    const dir = targetPath.includes('.') ? targetPath.replace(/[\\/][^\\/]+$/, '') : targetPath;
    await openLocalFolder(dir, completedOutputPath || exactOutputPath);
  };

  const handleSendToWorkspace = () => {
    if (!completedJobId || !onSendMergedToWorkspace) return;
    const downloadUrl = `/api/audio/merge-download/${encodeURIComponent(completedJobId)}`;
    const newTrack: AudioTrack = {
      id: `merged_${Date.now()}`,
      name: outputFilename || 'Loopizz_Merged_Audio',
      url: downloadUrl,
      localPath: completedOutputPath || undefined,
      duration: Math.max(1, Math.round(estimatedFinalDuration)),
      volume: 1.0,
      isMuted: false,
      order: workspaceAudioTracks.length,
    };
    onSendMergedToWorkspace(newTrack);
    setNoticeText(`"${newTrack.name}.${outputFormat}" berhasil dikirim ke Audio & Sound FX di Studio Workspace!`);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 lg:px-6 py-4 flex flex-col gap-5">
      {/* Header Bar */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 lg:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500/20 to-amber-500/20 border border-cyan-500/30 flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h1 className="text-base lg:text-lg font-extrabold text-white tracking-tight">
              Audio Merger Studio
            </h1>
            <p className="text-xs text-neutral-400">
              Gabungkan beberapa lagu/musik menjadi satu file audio mulus (Gapless, Crossfade, atau Jeda Hening) via FFmpeg.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            multiple
            onChange={handleUploadFiles}
            className="hidden"
          />
          <button
            onClick={handleImportFromWorkspace}
            className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold rounded-xl border border-neutral-700 transition-colors"
            title="Impor daftar lagu yang sudah ada di Studio Workspace"
          >
            <Plus className="w-3.5 h-3.5 text-cyan-400" />
            <span>Impor Workspace ({workspaceAudioTracks.length})</span>
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-cyan-500 hover:bg-cyan-400 text-neutral-950 text-xs font-extrabold rounded-xl transition-colors shadow-lg shadow-cyan-500/20"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Tambah File Audio</span>
          </button>
        </div>
      </div>

      {/* Main 2-Column Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Audio Track Sequence List (7 cols) */}
        <div className="lg:col-span-7 bg-neutral-900 border border-neutral-800 rounded-2xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
            <div className="flex items-center gap-2">
              <Music className="w-4 h-4 text-amber-400" />
              <span className="text-sm font-bold text-white">Daftar Lagu yang Akan Digabung ({tracks.length})</span>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="text-neutral-400 font-mono">
                Estimasi Output: <strong className="text-cyan-300">{formatSecondsToTime(estimatedFinalDuration)}</strong>
              </span>
              {tracks.length > 0 && (
                <button
                  onClick={() => {
                    if (previewAudioRef.current) previewAudioRef.current.pause();
                    setPreviewPlayingId(null);
                    setTracks([]);
                  }}
                  className="text-xs text-red-400 hover:text-red-300 font-semibold"
                >
                  Hapus Semua
                </button>
              )}
            </div>
          </div>

          {tracks.length === 0 ? (
            <div className="py-12 px-4 text-center border border-dashed border-neutral-800 rounded-xl flex flex-col items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-neutral-950 border border-neutral-800 flex items-center justify-center">
                <Music className="w-6 h-6 text-neutral-500" />
              </div>
              <div className="max-w-sm">
                <p className="text-sm font-semibold text-neutral-200">Belum ada lagu di daftar Merger</p>
                <p className="text-xs text-neutral-500 mt-1">
                  Klik &ldquo;Tambah File Audio&rdquo; untuk memilih MP3/WAV/M4A/FLAC dari komputer atau impor dari Studio Workspace.
                </p>
              </div>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-semibold rounded-xl border border-neutral-700 transition-colors"
              >
                Pilih Lagu dari Komputer
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2 max-h-[500px] overflow-y-auto pr-1">
              {tracks.map((trk, idx) => {
                const isPlayingRow = previewPlayingId === trk.id;
                return (
                  <div
                    key={trk.id}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border transition-all ${
                      isPlayingRow
                        ? 'bg-cyan-500/10 border-cyan-500/40'
                        : 'bg-neutral-950/70 border-neutral-800 hover:border-neutral-700'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-neutral-900 border border-neutral-800 text-[11px] font-mono font-bold text-amber-400 flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <button
                        onClick={() => handleTogglePreview(trk)}
                        className="w-8 h-8 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-white flex items-center justify-center shrink-0 transition-colors"
                        title={isPlayingRow ? 'Pause Preview' : 'Dengar Lagu'}
                      >
                        {isPlayingRow ? (
                          <Pause className="w-3.5 h-3.5 text-cyan-400" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-amber-400 ml-0.5" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{trk.name}</div>
                        <div className="text-[11px] text-neutral-400 font-mono">
                          Durasi: {formatSecondsToTime(trk.duration)} · Vol {Math.round(trk.volume * 100)}%
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                      <div className="flex items-center gap-1.5 bg-neutral-900 px-2 py-1 rounded-lg border border-neutral-800">
                        <Volume2 className="w-3.5 h-3.5 text-neutral-400" />
                        <input
                          type="range"
                          min="0.2"
                          max="1.5"
                          step="0.05"
                          value={trk.volume}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            setTracks((prev) => prev.map((x) => (x.id === trk.id ? { ...x, volume: val } : x)));
                            if (previewPlayingId === trk.id && previewAudioRef.current) {
                              previewAudioRef.current.volume = Math.min(1, val);
                            }
                          }}
                          className="w-16 accent-cyan-400"
                          title="Volume track"
                        />
                      </div>

                      <button
                        onClick={() => handleMoveTrack(idx, -1)}
                        disabled={idx === 0}
                        className="p-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 disabled:opacity-30 border border-neutral-800"
                        title="Geser ke Atas"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleMoveTrack(idx, 1)}
                        disabled={idx === tracks.length - 1}
                        className="p-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 disabled:opacity-30 border border-neutral-800"
                        title="Geser ke Bawah"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleRemoveTrack(trk.id)}
                        className="p-1.5 rounded-lg bg-neutral-900 hover:bg-red-500/20 text-neutral-400 hover:text-red-400 border border-neutral-800"
                        title="Hapus dari daftar"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Merge Settings & Output Progress (5 cols) */}
        <div className="lg:col-span-5 bg-neutral-900 border border-neutral-800 rounded-2xl p-4 flex flex-col gap-4">
          <div className="flex items-center gap-2 border-b border-neutral-800 pb-3">
            <Sliders className="w-4 h-4 text-cyan-400" />
            <span className="text-sm font-bold text-white">Pengaturan Penggabungan & Output</span>
          </div>

          {/* Transition Mode */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-neutral-300">Mode Sambungan Antar Lagu</label>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-neutral-950 border border-neutral-800 rounded-xl">
              <button
                type="button"
                onClick={() => setTransitionMode('gapless')}
                className={`py-2 px-2 text-xs font-semibold rounded-lg transition-all ${
                  transitionMode === 'gapless'
                    ? 'bg-cyan-500 text-neutral-950'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Gapless
              </button>
              <button
                type="button"
                onClick={() => setTransitionMode('crossfade')}
                className={`py-2 px-2 text-xs font-semibold rounded-lg transition-all ${
                  transitionMode === 'crossfade'
                    ? 'bg-cyan-500 text-neutral-950'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Crossfade
              </button>
              <button
                type="button"
                onClick={() => setTransitionMode('gap')}
                className={`py-2 px-2 text-xs font-semibold rounded-lg transition-all ${
                  transitionMode === 'gap'
                    ? 'bg-cyan-500 text-neutral-950'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Jeda Hening
              </button>
            </div>
          </div>

          {transitionMode === 'crossfade' && (
            <div className="flex flex-col gap-1 bg-neutral-950/70 p-3 rounded-xl border border-neutral-800">
              <div className="flex justify-between text-xs">
                <span className="text-neutral-300 font-medium">Durasi Crossfade</span>
                <span className="text-cyan-400 font-mono font-bold">{crossfadeSec.toFixed(1)} detik</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="6.0"
                step="0.5"
                value={crossfadeSec}
                onChange={(e) => setCrossfadeSec(parseFloat(e.target.value))}
                className="w-full accent-cyan-400"
              />
            </div>
          )}

          {transitionMode === 'gap' && (
            <div className="flex flex-col gap-1 bg-neutral-950/70 p-3 rounded-xl border border-neutral-800">
              <div className="flex justify-between text-xs">
                <span className="text-neutral-300 font-medium">Durasi Jeda Hening Antar Lagu</span>
                <span className="text-cyan-400 font-mono font-bold">{gapSec.toFixed(1)} detik</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="5.0"
                step="0.5"
                value={gapSec}
                onChange={(e) => setGapSec(parseFloat(e.target.value))}
                className="w-full accent-cyan-400"
              />
            </div>
          )}

          {/* Output Name, Format & Bitrate */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-neutral-300">Nama File Hasil</label>
              <input
                type="text"
                value={outputFilename}
                onChange={(e) => {
                  setOutputFilename(e.target.value);
                  setExactOutputPath('');
                }}
                placeholder="Loopizz_Merged_Audio"
                className="px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-neutral-300">Format</label>
                <select
                  value={outputFormat}
                  onChange={(e) => {
                    setOutputFormat(e.target.value as any);
                    setExactOutputPath('');
                  }}
                  className="px-2.5 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white focus:outline-none focus:border-cyan-500"
                >
                  <option value="mp3">MP3</option>
                  <option value="m4a">M4A (AAC)</option>
                  <option value="wav">WAV (Lossless)</option>
                  <option value="flac">FLAC (Lossless)</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-neutral-300">Bitrate</label>
                <select
                  value={audioBitrate}
                  disabled={outputFormat === 'wav' || outputFormat === 'flac'}
                  onChange={(e) => setAudioBitrate(e.target.value as any)}
                  className="px-2.5 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white disabled:opacity-40 focus:outline-none focus:border-cyan-500"
                >
                  <option value="320k">320 kbps</option>
                  <option value="256k">256 kbps</option>
                  <option value="192k">192 kbps</option>
                </select>
              </div>
            </div>
          </div>

          {/* Normalize Volume Toggle */}
          <label className="flex items-center justify-between gap-3 p-3 bg-neutral-950/70 border border-neutral-800 rounded-xl cursor-pointer">
            <div>
              <div className="text-xs font-bold text-white">Normalisasi Volume & Limiter</div>
              <div className="text-[11px] text-neutral-400">Menyamakan keras-pelannya lagu agar konsisten & bebas clipping.</div>
            </div>
            <input
              type="checkbox"
              checked={normalizeVolume}
              onChange={(e) => setNormalizeVolume(e.target.checked)}
              className="w-4 h-4 accent-cyan-400 rounded"
            />
          </label>

          {/* Save Location Folder Picker */}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-neutral-300">Lokasi Simpan Folder Output</span>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={exactOutputPath || outputFolder}
                onChange={(e) => {
                  setExactOutputPath('');
                  setOutputFolder(e.target.value);
                }}
                placeholder="Folder Music/Loopizz_Audio_Merges"
                className="flex-1 px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded-xl text-[11px] text-neutral-200 font-mono focus:outline-none focus:border-cyan-500"
              />
              <button
                type="button"
                onClick={handleChooseSavePath}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-bold text-xs rounded-xl transition-colors shrink-0 shadow-sm cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Pilih Lokasi Simpan</span>
              </button>
            </div>
            <div className="px-2.5 py-1 bg-neutral-950/70 border border-neutral-800/80 rounded-lg text-[10px] text-neutral-400 font-mono truncate">
              Output: <span className="text-neutral-200">{exactOutputPath || `${outputFolder || 'Music/Loopizz_Audio_Merges'}/${outputFilename || 'Loopizz_Merged_Audio'}.${outputFormat}`}</span>
            </div>
            {iframeBlockedNotice && (
              <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded-lg flex flex-wrap items-center justify-between gap-2 text-[10px] text-amber-200">
                <span>
                  Browser preview dalam iframe memblokir popup File Explorer. Buka aplikasi di tab baru agar tombol <strong>Pilih Lokasi Simpan</strong> membuka Explorer komputer.
                </span>
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold rounded transition-colors shrink-0"
                >
                  <span>Buka Tab Baru</span>
                </a>
              </div>
            )}
          </div>

          {noticeText && (
            <div className="p-2.5 bg-cyan-500/10 border border-cyan-500/30 rounded-xl text-xs text-cyan-300">
              {noticeText}
            </div>
          )}

          {mergeError && (
            <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{mergeError}</span>
            </div>
          )}

          {/* Action / Progress */}
          {!isMerging ? (
            <button
              type="button"
              onClick={handleStartMerge}
              disabled={tracks.length < 2}
              className="w-full py-3 bg-gradient-to-r from-cyan-400 to-amber-400 hover:from-cyan-300 hover:to-amber-300 disabled:opacity-40 text-neutral-950 font-extrabold text-sm rounded-xl transition-all shadow-lg shadow-cyan-500/15 flex items-center justify-center gap-2"
            >
              <Layers className="w-4 h-4" />
              <span>Gabungkan {tracks.length} Lagu Menjadi 1 File ({outputFormat.toUpperCase()})</span>
            </button>
          ) : (
            <div className="p-3.5 bg-neutral-950 border border-cyan-500/30 rounded-xl flex flex-col gap-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-cyan-300 flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Menggabungkan audio ({mergeProgress}%)</span>
                </span>
                <span className="font-mono text-neutral-400">Speed: {mergeSpeed}</span>
              </div>
              <div className="w-full h-2 bg-neutral-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-amber-400 transition-all duration-300"
                  style={{ width: `${mergeProgress}%` }}
                />
              </div>
              <button
                type="button"
                onClick={handleCancelMerge}
                className="self-end flex items-center gap-1 text-xs text-red-400 hover:text-red-300 font-semibold"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Batalkan</span>
              </button>
            </div>
          )}

          {/* Completed Output Actions */}
          {completedJobId && completedOutputPath && (
            <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex flex-col gap-3">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-emerald-300">
                    Audio Merger Selesai! {completedSizeMB ? `(${completedSizeMB} MB)` : ''}
                  </div>
                  <div className="text-[11px] text-neutral-300 font-mono truncate mt-0.5">
                    {completedOutputPath}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const fileName = `${outputFilename || 'Loopizz_Merged_Audio'}.${outputFormat}`;
                    const dlUrl = `/api/audio/merge-download/${encodeURIComponent(completedJobId)}`;
                    if (browserDirHandleRef.current) {
                      try {
                        const resp = await fetch(dlUrl);
                        if (resp.ok && resp.body) {
                          const fh = await browserDirHandleRef.current.getFileHandle(fileName, { create: true });
                          const writable = await fh.createWritable();
                          await resp.body.pipeTo(writable);
                          setNoticeText(`Audio berhasil disimpan ke folder "${browserDirHandleRef.current.name}/${fileName}"!`);
                          return;
                        }
                      } catch {}
                    }
                    const a = document.createElement('a');
                    a.href = dlUrl;
                    a.download = fileName;
                    a.click();
                  }}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-bold text-xs rounded-lg transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh File</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenOutputFolder}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 bg-neutral-800 hover:bg-neutral-700 text-white font-semibold text-xs rounded-lg border border-neutral-700 transition-colors"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                  <span>Buka Folder</span>
                </button>
                {onSendMergedToWorkspace && (
                  <button
                    type="button"
                    onClick={handleSendToWorkspace}
                    className="flex items-center justify-center gap-1.5 py-2 px-3 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 font-semibold text-xs rounded-lg border border-cyan-500/35 transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Ke Workspace</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Compact Engine Log */}
          {mergeLogs.length > 0 && (
            <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-2.5 max-h-28 overflow-y-auto font-mono text-[10px] text-neutral-400 space-y-0.5">
              {mergeLogs.slice(-8).map((l, i) => (
                <div key={i} className="truncate">{l}</div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
