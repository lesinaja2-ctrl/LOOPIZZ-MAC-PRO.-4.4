import React, { useState, useEffect, useRef } from 'react';
import {
  Disc3,
  Download,
  Film,
  Music,
  FileText,
  FolderOpen,
  Copy,
  Check,
  Send,
  ArrowRight,
  ClipboardPaste,
  Search,
  AlertCircle,
  Loader2,
  RefreshCw,
  ListMusic,
  Scissors,
} from 'lucide-react';
import { AudioTrack } from '../types';
import { deriveFolderPath, openLocalFolder } from '../utils/openFolder';

export interface SunoTrackInfo {
  songId: string;
  sourceUrl: string;
  title: string;
  author: string;
  handle: string;
  modelVersion: string;
  durationSec: number;
  coverUrl: string;
  audioUrl: string;
  videoUrl: string;
  stylePrompt: string;
  descriptionPrompt: string;
  lyrics: string;
  createdAt: string;
}

export interface SunoDownloadRecord {
  id: string;
  jobId: string;
  songId: string;
  title: string;
  author: string;
  downloadType: 'video' | 'music' | 'lyrics';
  format: 'mp4' | 'mp3' | 'wav' | 'txt';
  filename: string;
  outputPath: string;
  outputFolder: string;
  fileSizeBytes: number;
  durationSec: number;
  coverUrl?: string;
  descriptionPrompt?: string;
  stylePrompt?: string;
  sourceUrl?: string;
  downloadedAt: string;
}

interface SunoDownloaderPanelProps {
  defaultOutputFolder?: string;
  workspaceAudioCount: number;
  onSendAudioToWorkspace: (track: AudioTrack) => void;
  onOpenWorkspaceAudio: () => void;
  downloadHistory?: SunoDownloadRecord[];
  onAddDownloadRecord?: (item: SunoDownloadRecord) => void;
  onOpenUnifiedDownloads?: () => void;
  totalUnifiedDownloads?: number;
}

const HISTORY_STORAGE_KEY = 'loopizz_suno_download_history_v1';
const LAST_FOLDER_STORAGE_KEY = 'loopizz_suno_last_folder_v1';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDurationClock(sec: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  if (!s) return '-';
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export const SunoDownloaderPanel: React.FC<SunoDownloaderPanelProps> = ({
  defaultOutputFolder = '',
  workspaceAudioCount,
  onSendAudioToWorkspace,
  onOpenWorkspaceAudio,
  downloadHistory,
  onAddDownloadRecord,
  onOpenUnifiedDownloads,
  totalUnifiedDownloads,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [isFetchingInfo, setIsFetchingInfo] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [songInfo, setSongInfo] = useState<SunoTrackInfo | null>(null);
  const [coverBroken, setCoverBroken] = useState(false);
  const [audioPlayError, setAudioPlayError] = useState<string | null>(null);

  const [musicFormat, setMusicFormat] = useState<'mp3' | 'wav'>('mp3');
  const [choosingType, setChoosingType] = useState<'video' | 'music' | 'lyrics' | null>(null);
  const [lastSaveFolder, setLastSaveFolder] = useState<string>(() => {
    try {
      return localStorage.getItem(LAST_FOLDER_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const [activeJob, setActiveJob] = useState<{
    jobId: string;
    downloadType: 'video' | 'music' | 'lyrics';
    format: string;
    status: string;
    progress: number;
    filename: string;
    outputPath: string;
    outputFolder: string;
    fileSizeBytes: number;
    durationSec: number;
    error: string | null;
    autoBrowserDownload?: boolean;
  } | null>(null);

  const [localHistory, setLocalHistory] = useState<SunoDownloadRecord[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const activeHistory = downloadHistory ?? localHistory;

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const [workspaceNotice, setWorkspaceNotice] = useState<string | null>(null);
  const [folderError, setFolderError] = useState<string | null>(null);
  const recordedJobsRef = useRef<Set<string>>(new Set());
  const saveDialogAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      if (lastSaveFolder) localStorage.setItem(LAST_FOLDER_STORAGE_KEY, lastSaveFolder);
    } catch {}
  }, [lastSaveFolder]);

  useEffect(() => {
    if (downloadHistory !== undefined) return;
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(localHistory));
    } catch {}
  }, [downloadHistory, localHistory]);

  // Poll active Suno download job
  useEffect(() => {
    if (!activeJob?.jobId) return;
    if (activeJob.status === 'completed' || activeJob.status === 'error') return;

    let cancelled = false;
    const pollStatus = async () => {
      if (cancelled) return;
      try {
        const resp = await fetch(`/api/suno/download-status/${encodeURIComponent(activeJob.jobId)}`);
        const data = await resp.json();
        if (!data?.success || !data.job || cancelled) return;
        const j = data.job;

        setActiveJob((prev) =>
          prev
            ? {
                ...prev,
                status: j.status,
                progress: j.status === 'error' ? prev.progress : Math.max(prev.progress, j.progress ?? prev.progress),
                filename: j.filename || prev.filename,
                outputPath: j.outputPath || prev.outputPath,
                outputFolder: j.outputFolder || prev.outputFolder,
                fileSizeBytes: j.fileSizeBytes || prev.fileSizeBytes,
                durationSec: j.durationSec || prev.durationSec,
                error: j.error || null,
              }
            : null
        );

        if (j.status === 'completed' && !recordedJobsRef.current.has(j.jobId)) {
          recordedJobsRef.current.add(j.jobId);
          const newRecord: SunoDownloadRecord = {
            id: `suno_hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            jobId: j.jobId,
            songId: j.songId || '',
            title: j.title || 'Suno Track',
            author: j.author || 'Suno Creator',
            downloadType: j.downloadType || 'music',
            format: j.format || 'mp3',
            filename: j.filename || '',
            outputPath: j.outputPath || '',
            outputFolder: j.outputFolder || '',
            fileSizeBytes: j.fileSizeBytes || 0,
            durationSec: j.durationSec || 0,
            coverUrl: j.coverUrl || '',
            descriptionPrompt: j.descriptionPrompt || '',
            stylePrompt: j.stylePrompt || '',
            sourceUrl: j.sourceUrl || '',
            downloadedAt: new Date().toISOString(),
          };
          if (onAddDownloadRecord) {
            onAddDownloadRecord(newRecord);
          } else {
            setLocalHistory((prev) => [newRecord, ...prev]);
          }

          if (activeJob.autoBrowserDownload) {
            fetch(`/api/suno/download-file/${encodeURIComponent(j.jobId)}`)
              .then((res) => (res.ok ? res.blob() : null))
              .then((blob) => {
                if (!blob) return;
                const blobUrl = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = blobUrl;
                link.download = j.filename || `${j.title || 'suno_track'}.${j.format || 'mp3'}`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                setTimeout(() => URL.revokeObjectURL(blobUrl), 8000);
              })
              .catch(() => {});
          }
        }
      } catch {}
    };

    pollStatus();
    const timer = setInterval(pollStatus, 250);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeJob?.jobId, activeJob?.status, activeJob?.autoBrowserDownload]);

  const handleCopy = (key: string, text: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1600);
  };

  const handlePasteUrl = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrlInput(text.trim());
        setFetchError(null);
      }
    } catch {
      setFetchError('Izin clipboard browser ditolak. Tempel link secara manual dengan Ctrl+V.');
    }
  };

  const handleFetchSongInfo = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = urlInput.trim();
    if (!cleaned) {
      setFetchError('Masukkan link lagu Suno terlebih dahulu.');
      return;
    }

    setIsFetchingInfo(true);
    setFetchError(null);
    setCoverBroken(false);
    setAudioPlayError(null);

    try {
      const resp = await fetch('/api/suno/info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleaned }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success || !data.info) {
        throw new Error(data?.error || 'Gagal memuat metadata lagu Suno.');
      }
      setSongInfo(data.info);
    } catch (err: any) {
      setFetchError(err?.message || 'Gagal membaca tautan Suno.');
    } finally {
      setIsFetchingInfo(false);
    }
  };

  const handleOpenFolder = async (folderPath: string, filePath?: string) => {
    setFolderError(null);
    const res = await openLocalFolder(folderPath, filePath);
    if (!res.success) {
      setFolderError(res.error || 'Gagal membuka folder penyimpanan di Explorer.');
    }
  };

  const handleStartDownload = async (
    downloadType: 'video' | 'music' | 'lyrics',
    overrideAudioFmt?: 'mp3' | 'wav'
  ) => {
    if (!songInfo) return;
    const chosenFmt = overrideAudioFmt || musicFormat;
    const extLabel =
      downloadType === 'video' ? 'mp4' : downloadType === 'lyrics' ? 'txt' : chosenFmt;

    // Langsung tampilkan indikator status agar tombol terasa responsif seketika
    setChoosingType(downloadType);
    setActiveJob({
      jobId: '',
      downloadType,
      format: extLabel,
      status: 'preparing',
      progress: 4,
      filename: `${songInfo.title}.${extLabel}`,
      outputPath: '',
      outputFolder: lastSaveFolder || defaultOutputFolder || '',
      fileSizeBytes: 0,
      durationSec: songInfo.durationSec || 0,
      error: null,
    });

    // 1. Buka dialog Explorer (Electron IPC langsung bila di .exe, atau HTTP dengan timeout fallback di browser)
    let customOutputPath = '';
    let autoBrowserDownload = false;

    try {
      const desktopBridge = (window as any).loopizzDesktop;
      const dialogPayload = {
        title: songInfo.title,
        extension: extLabel,
        initialFolder: lastSaveFolder || defaultOutputFolder || '',
      };

      let dlgData: any = null;
      if (desktopBridge && typeof desktopBridge.sunoSaveDialog === 'function') {
        dlgData = await desktopBridge.sunoSaveDialog(dialogPayload);
      } else {
        const controller = new AbortController();
        saveDialogAbortRef.current = controller;
        const timeoutId = window.setTimeout(() => controller.abort(), 20000);
        try {
          const dlgResp = await fetch('/api/suno/save-dialog', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(dialogPayload),
            signal: controller.signal,
          });
          if (dlgResp.ok) {
            dlgData = await dlgResp.json();
          } else {
            dlgData = { success: false, headless: true };
          }
        } catch (abortOrNetErr: any) {
          if (abortOrNetErr?.name === 'AbortError') {
            dlgData = { success: false, headless: true };
          } else {
            dlgData = { success: false, headless: true };
          }
        } finally {
          window.clearTimeout(timeoutId);
          if (saveDialogAbortRef.current === controller) {
            saveDialogAbortRef.current = null;
          }
        }
      }

      if (dlgData?.canceled) {
        setChoosingType(null);
        setActiveJob(null);
        return;
      }

      if (dlgData?.success && dlgData.filePath) {
        customOutputPath = dlgData.filePath;
        if (dlgData.folderPath) {
          setLastSaveFolder(dlgData.folderPath);
        }
      } else if (dlgData?.headless || !dlgData) {
        autoBrowserDownload = true;
      } else if (dlgData?.error) {
        autoBrowserDownload = true;
      }
    } catch {
      autoBrowserDownload = true;
    } finally {
      setChoosingType(null);
    }

    setActiveJob({
      jobId: '',
      downloadType,
      format: extLabel,
      status: 'preparing',
      progress: 8,
      filename: '',
      outputPath: customOutputPath,
      outputFolder: lastSaveFolder || defaultOutputFolder || '',
      fileSizeBytes: 0,
      durationSec: songInfo.durationSec || 0,
      error: null,
      autoBrowserDownload,
    });

    try {
      const resp = await fetch('/api/suno/download-start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          songInfo,
          url: songInfo.sourceUrl || urlInput.trim(),
          downloadType,
          audioFormat: chosenFmt,
          outputFolder: lastSaveFolder || defaultOutputFolder || '',
          customOutputPath,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success || !data.jobId) {
        throw new Error(data?.error || 'Gagal memulai proses unduhan.');
      }

      setActiveJob({
        jobId: data.jobId,
        downloadType,
        format: data.job?.format || extLabel,
        status: data.job?.status || 'downloading',
        progress: data.job?.progress || 10,
        filename: data.job?.filename || '',
        outputPath: data.job?.outputPath || customOutputPath,
        outputFolder: data.job?.outputFolder || lastSaveFolder || '',
        fileSizeBytes: data.job?.fileSizeBytes || 0,
        durationSec: data.job?.durationSec || songInfo.durationSec || 0,
        error: null,
        autoBrowserDownload,
      });
    } catch (err: any) {
      setActiveJob((prev) =>
        prev
          ? {
              ...prev,
              status: 'error',
              error: err?.message || 'Gagal mengunduh file dari Suno.',
            }
          : null
      );
    }
  };

  const handleSendToWorkspaceAudio = (params: {
    idKey: string;
    title: string;
    author?: string;
    filename: string;
    outputPath: string;
    durationSec?: number;
  }) => {
    if (!params.outputPath) return;
    const streamUrl = `/api/suno/stream-local?filePath=${encodeURIComponent(params.outputPath)}`;
    const cleanName = (params.title || params.filename || 'Suno Audio').replace(
      /\.(mp3|wav|mp4|m4a)$/i,
      ''
    );
    const estDur = params.durationSec && params.durationSec > 0 ? Math.round(params.durationSec) : 180;

    const track: AudioTrack = {
      id: `suno_audio_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      artist: params.author || 'Suno AI',
      url: streamUrl,
      localPath: params.outputPath,
      duration: estDur,
      volume: 1.0,
      isMuted: false,
      order: workspaceAudioCount,
    };

    onSendAudioToWorkspace(track);
    setSentIds((prev) => ({ ...prev, [params.idKey]: true }));
    setWorkspaceNotice(`"${cleanName}" berhasil ditambahkan ke Workspace (Audio).`);
    setTimeout(() => {
      setWorkspaceNotice((curr) => (curr?.includes(cleanName) ? null : curr));
    }, 5500);
  };

  const latestSunoItem = activeHistory[0] || null;

  const isDownloadingActive =
    Boolean(choosingType) ||
    (Boolean(activeJob) && activeJob?.status !== 'completed' && activeJob?.status !== 'error');

  return (
    <div className="max-w-[1600px] w-full mx-auto px-4 lg:px-6 py-4 flex flex-col gap-5 pb-16">
      {/* Header Suno DL */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 lg:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2.5">
            <Disc3 className="w-5 h-5 text-fuchsia-400 shrink-0" />
            <h1 className="text-lg font-bold text-white tracking-tight">Suno Downloader</h1>
          </div>
          <p className="text-xs text-neutral-400 max-w-3xl">
            Tempel link lagu Suno untuk melihat deskripsi/prompt &amp; lirik lengkap, pilih folder tujuan di Explorer saat unduh Video (MP4), Musik (MP3 / WAV), atau Lirik (TXT), dan kirim langsung ke Workspace Audio.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenUnifiedDownloads && (
            <button
              type="button"
              onClick={onOpenUnifiedDownloads}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/35 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <ListMusic className="w-3.5 h-3.5 text-cyan-400" />
              <span>List Download ({totalUnifiedDownloads ?? activeHistory.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenWorkspaceAudio}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Music className="w-3.5 h-3.5 text-amber-400" />
            <span>Workspace Audio ({workspaceAudioCount})</span>
            <ArrowRight className="w-3.5 h-3.5 text-neutral-400" />
          </button>
        </div>
      </div>

      {folderError && (
        <div className="bg-red-500/10 border border-red-500/40 rounded-xl px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-red-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{folderError}</span>
          </div>
          <button
            type="button"
            onClick={() => setFolderError(null)}
            className="text-[11px] font-semibold text-red-200 hover:underline"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Workspace Sent Confirmation Banner */}
      {workspaceNotice && (
        <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-emerald-200 font-medium">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{workspaceNotice}</span>
          </div>
          <button
            type="button"
            onClick={onOpenWorkspaceAudio}
            className="flex items-center gap-1.5 px-3 py-1 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-bold rounded-lg transition-colors whitespace-nowrap"
          >
            <span>Lihat di Workspace Audio</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Input URL Suno */}
      <form
        onSubmit={handleFetchSongInfo}
        className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 flex flex-col gap-3"
      >
        <label className="text-xs font-semibold text-neutral-200">
          Masukkan Link Lagu Suno
        </label>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="flex-1 flex items-center gap-2 bg-neutral-950 border border-neutral-800 focus-within:border-fuchsia-500/70 rounded-lg px-3 py-2">
            <Search className="w-4 h-4 text-neutral-500 shrink-0" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                if (fetchError) setFetchError(null);
              }}
              placeholder="Contoh: https://suno.com/song/... atau https://suno.com/s/..."
              className="flex-1 bg-transparent text-sm text-white placeholder-neutral-500 outline-none min-w-0"
            />
            {urlInput && (
              <button
                type="button"
                onClick={() => setUrlInput('')}
                className="text-[11px] text-neutral-400 hover:text-white px-1.5 py-0.5 rounded bg-neutral-800"
              >
                Hapus
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePasteUrl}
              className="flex items-center gap-1.5 px-3.5 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <ClipboardPaste className="w-4 h-4 text-fuchsia-400" />
              <span>Tempel</span>
            </button>

            <button
              type="submit"
              disabled={isFetchingInfo}
              className="flex items-center gap-2 px-5 py-2.5 bg-fuchsia-500 hover:bg-fuchsia-400 disabled:opacity-60 text-neutral-950 rounded-lg text-xs font-bold transition-colors whitespace-nowrap"
            >
              {isFetchingInfo ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Mengambil Info...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  <span>Ambil Info &amp; Siapkan</span>
                </>
              )}
            </button>
          </div>
        </div>

        {fetchError && (
          <div className="flex items-start gap-2 text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2.5">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{fetchError}</span>
          </div>
        )}
      </form>

      {/* Detail Lagu, Prompt/Deskripsi Lengkap, Lirik & 3 Pilihan Download */}
      {songInfo && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* Kolom Kiri: Info Lagu + Deskripsi/Prompt + Lirik */}
          <div className="xl:col-span-7 bg-neutral-900 border border-neutral-800 rounded-xl p-4 lg:p-5 flex flex-col gap-4">
            {/* Header Lagu */}
            <div className="flex flex-col sm:flex-row gap-4 items-start">
              <div className="w-24 h-24 rounded-xl bg-neutral-950 border border-neutral-800 overflow-hidden shrink-0 flex items-center justify-center">
                {songInfo.coverUrl && !coverBroken ? (
                  <img
                    src={songInfo.coverUrl}
                    alt={songInfo.title}
                    referrerPolicy="no-referrer"
                    onError={() => setCoverBroken(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Disc3 className="w-9 h-9 text-fuchsia-400/70" />
                )}
              </div>

              <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                <h2 className="text-base font-bold text-white leading-snug break-words">
                  {songInfo.title}
                </h2>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-400">
                  <span>
                    Kreator: <strong className="text-neutral-200">{songInfo.author}</strong>
                    {songInfo.handle ? ` (${songInfo.handle})` : ''}
                  </span>
                  <span className="tabular-nums">
                    Durasi: <strong className="text-neutral-200">{formatDurationClock(songInfo.durationSec)}</strong>
                  </span>
                  {songInfo.modelVersion && (
                    <span>
                      Model: <strong className="text-fuchsia-300">{songInfo.modelVersion}</strong>
                    </span>
                  )}
                </div>

                {(songInfo.audioUrl || songInfo.songId || songInfo.videoUrl) && (
                  <div className="pt-1.5 flex flex-col gap-1">
                    <audio
                      key={`${songInfo.songId}_${songInfo.audioUrl}`}
                      controls
                      preload="metadata"
                      src={`/api/suno/stream-remote?url=${encodeURIComponent(songInfo.audioUrl || '')}&songId=${encodeURIComponent(songInfo.songId || '')}&videoUrl=${encodeURIComponent(songInfo.videoUrl || '')}`}
                      onCanPlay={() => setAudioPlayError(null)}
                      onError={() =>
                        setAudioPlayError('Stream audio langsung sedang dibatasi CDN. Anda tetap bisa mendownload MP3/WAV di panel kanan.')
                      }
                      className="w-full h-9 rounded-lg"
                    />
                    {audioPlayError && (
                      <span className="text-[11px] text-amber-300">{audioPlayError}</span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Deskripsi Lengkap & Style Prompt */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3.5 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-fuchsia-300">
                    Deskripsi / Prompt Utama
                  </span>
                  {songInfo.descriptionPrompt && (
                    <button
                      type="button"
                      onClick={() => handleCopy('desc', songInfo.descriptionPrompt)}
                      className="flex items-center gap-1 text-[11px] text-neutral-400 hover:text-white transition-colors"
                    >
                      {copiedKey === 'desc' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400">Disalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Salin</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                <p className="text-xs text-neutral-300 leading-relaxed whitespace-pre-wrap break-words max-h-36 overflow-y-auto">
                  {songInfo.descriptionPrompt || 'Tidak ada deskripsi prompt terpisah pada lagu ini (Custom Mode).'}
                </p>
              </div>

              <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3.5 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-cyan-300">
                    Style of Music / Genre Prompt
                  </span>
                  {songInfo.stylePrompt && (
                    <button
                      type="button"
                      onClick={() => handleCopy('style', songInfo.stylePrompt)}
                      className="flex items-center gap-1 text-[11px] text-neutral-400 hover:text-white transition-colors"
                    >
                      {copiedKey === 'style' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400">Disalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Salin</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                <p className="text-xs text-neutral-300 leading-relaxed whitespace-pre-wrap break-words max-h-36 overflow-y-auto">
                  {songInfo.stylePrompt || 'Tidak ada tag style musik tercatat.'}
                </p>
              </div>
            </div>

            {/* Lirik Lengkap */}
            <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3.5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-300">Lirik Lengkap Lagu</span>
                {songInfo.lyrics && (
                  <button
                    type="button"
                    onClick={() => handleCopy('lyrics', songInfo.lyrics)}
                    className="flex items-center gap-1 text-[11px] text-neutral-400 hover:text-white transition-colors"
                  >
                    {copiedKey === 'lyrics' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400">Lirik Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin Lirik</span>
                      </>
                    )}
                  </button>
                )}
              </div>
              <pre className="text-xs text-neutral-200 font-sans leading-relaxed whitespace-pre-wrap break-words max-h-60 overflow-y-auto pr-1">
                {songInfo.lyrics || '(Lagu instrumental atau lirik belum dipublikasikan oleh pembuatnya)'}
              </pre>
            </div>
          </div>

          {/* Kolom Kanan: 3 Pilihan Download + Progress */}
          <div className="xl:col-span-5 bg-neutral-900 border border-neutral-800 rounded-xl p-4 lg:p-5 flex flex-col gap-4">
            <div>
              <h3 className="text-sm font-bold text-white">Pilih Format Download</h3>
              <p className="text-xs text-neutral-400 mt-0.5">
                Klik tombol download untuk memilih folder &amp; menyimpan dengan judul lagu.
              </p>
            </div>

            {/* Active Job Progress Panel — tampil tepat di atas agar langsung terlihat saat klik */}
            {activeJob && (
              <div className="bg-neutral-950 border border-neutral-700 rounded-xl p-3.5 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-neutral-200 flex items-center gap-2 min-w-0">
                    {activeJob.status !== 'completed' && activeJob.status !== 'error' && (
                      <Loader2 className="w-3.5 h-3.5 text-fuchsia-400 animate-spin shrink-0" />
                    )}
                    <span className="truncate">
                      {choosingType
                        ? 'Membuka Explorer penyimpanan...'
                        : activeJob.status === 'completed'
                        ? `Unduhan ${activeJob.format.toUpperCase()} Selesai`
                        : activeJob.status === 'error'
                        ? 'Gagal Mengunduh'
                        : `Mengunduh ${activeJob.format.toUpperCase()}...`}
                    </span>
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {choosingType && saveDialogAbortRef.current && (
                      <button
                        type="button"
                        onClick={() => saveDialogAbortRef.current?.abort()}
                        className="px-2 py-0.5 rounded bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-500/40 text-[10px] font-semibold text-fuchsia-300 transition-colors whitespace-nowrap"
                      >
                        Simpan Langsung
                      </button>
                    )}
                    <span className="font-mono font-bold text-fuchsia-400 tabular-nums">
                      {activeJob.progress}%
                    </span>
                  </div>
                </div>

                <div className="w-full h-2 bg-neutral-900 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      activeJob.status === 'error'
                        ? 'bg-red-500'
                        : activeJob.status === 'completed'
                        ? 'bg-emerald-500'
                        : 'bg-fuchsia-500'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(4, activeJob.progress))}%` }}
                  />
                </div>

                {activeJob.error && (
                  <p className="text-[11px] text-red-400 leading-snug">{activeJob.error}</p>
                )}

                {activeJob.status === 'completed' && (
                  <div className="flex flex-col gap-2 pt-1">
                    <div className="text-[11px] text-neutral-400 font-mono truncate">
                      {activeJob.filename || activeJob.outputPath}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {activeJob.jobId && (
                        <a
                          href={`/api/suno/download-file/${encodeURIComponent(activeJob.jobId)}`}
                          download={activeJob.filename || `${songInfo.title}.${activeJob.format}`}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-fuchsia-500 hover:bg-fuchsia-400 text-neutral-950 rounded-lg text-xs font-bold transition-colors whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Simpan File ({activeJob.format.toUpperCase()})</span>
                        </a>
                      )}

                      {(activeJob.format === 'mp3' || activeJob.format === 'wav') && (
                        <button
                          type="button"
                          onClick={() =>
                            handleSendToWorkspaceAudio({
                              idKey: `job_${activeJob.jobId}`,
                              title: songInfo.title,
                              author: songInfo.author,
                              filename: activeJob.filename,
                              outputPath: activeJob.outputPath,
                              durationSec: activeJob.durationSec,
                            })
                          }
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                            sentIds[`job_${activeJob.jobId}`]
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'bg-emerald-500 hover:bg-emerald-400 text-neutral-950'
                          }`}
                        >
                          {sentIds[`job_${activeJob.jobId}`] ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Sudah di Workspace</span>
                            </>
                          ) : (
                            <>
                              <Send className="w-3.5 h-3.5" />
                              <span>Kirim ke Workspace (Audio)</span>
                            </>
                          )}
                        </button>
                      )}

                      {(activeJob.outputFolder || activeJob.outputPath) && !activeJob.autoBrowserDownload && (
                        <button
                          type="button"
                          onClick={() =>
                            handleOpenFolder(
                              deriveFolderPath(activeJob.outputFolder, activeJob.outputPath),
                              activeJob.outputPath
                            )
                          }
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
                        >
                          <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                          <span>Buka Folder</span>
                        </button>
                      )}

                      {onOpenUnifiedDownloads && (
                        <button
                          type="button"
                          onClick={onOpenUnifiedDownloads}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/35 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
                        >
                          <ListMusic className="w-3.5 h-3.5" />
                          <span>Lihat di List Download</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col gap-3">
              {/* Pilihan 1: Download Video MP4 */}
              <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0">
                    <Film className="w-5 h-5 text-sky-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white">Video (.MP4)</div>
                    <div className="text-[11px] text-neutral-400 truncate">
                      Video resmi Suno / Cover + Audio HD
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isDownloadingActive}
                  onClick={() => handleStartDownload('video')}
                  className="flex items-center gap-1.5 px-4 py-2 bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-neutral-950 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                >
                  {(choosingType === 'video' || (activeJob?.downloadType === 'video' && isDownloadingActive)) ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Memproses...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Video</span>
                    </>
                  )}
                </button>
              </div>

              {/* Pilihan 2: Download Musik (MP3 / WAV) */}
              <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3.5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-fuchsia-500/15 border border-fuchsia-500/30 flex items-center justify-center shrink-0">
                      <Music className="w-5 h-5 text-fuchsia-400" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">Musik (MP3 / WAV)</div>
                      <div className="text-[11px] text-neutral-400 truncate">
                        Bisa langsung dikirim ke Workspace Audio
                      </div>
                    </div>
                  </div>

                  {/* Selector MP3 / WAV */}
                  <div className="flex items-center bg-neutral-900 border border-neutral-800 rounded-lg p-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setMusicFormat('mp3')}
                      className={`px-3 py-1 rounded-md text-[11px] font-bold transition-colors ${
                        musicFormat === 'mp3'
                          ? 'bg-fuchsia-500 text-neutral-950'
                          : 'text-neutral-300 hover:text-white'
                      }`}
                    >
                      MP3
                    </button>
                    <button
                      type="button"
                      onClick={() => setMusicFormat('wav')}
                      className={`px-3 py-1 rounded-md text-[11px] font-bold transition-colors ${
                        musicFormat === 'wav'
                          ? 'bg-fuchsia-500 text-neutral-950'
                          : 'text-neutral-300 hover:text-white'
                      }`}
                    >
                      WAV
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-neutral-800/80">
                  <span className="text-[11px] text-neutral-400">
                    {musicFormat === 'wav'
                      ? 'Uncompressed WAV PCM 44.1kHz 16-bit'
                      : 'Audio MP3 Kualitas Tinggi'}
                  </span>
                  <button
                    type="button"
                    disabled={isDownloadingActive}
                    onClick={() => handleStartDownload('music', musicFormat)}
                    className="flex items-center gap-1.5 px-4 py-2 bg-fuchsia-500 hover:bg-fuchsia-400 disabled:opacity-50 text-neutral-950 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                  >
                    {(choosingType === 'music' || (activeJob?.downloadType === 'music' && isDownloadingActive)) ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Memproses...</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>Download {musicFormat.toUpperCase()}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Pilihan 3: Download Lirik (.TXT) */}
              <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5 text-amber-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white">Lirik &amp; Prompt (.TXT)</div>
                    <div className="text-[11px] text-neutral-400 truncate">
                      Berisi judul, prompt deskripsi, style &amp; lirik
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isDownloadingActive}
                  onClick={() => handleStartDownload('lyrics')}
                  className="flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-neutral-950 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                >
                  {(choosingType === 'lyrics' || (activeJob?.downloadType === 'lyrics' && isDownloadingActive)) ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Memproses...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Lirik</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Kartu Pintasan ke Menu Terpadu List Download & Cut Audio */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 lg:p-5 flex flex-col gap-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
              <ListMusic className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white flex flex-wrap items-center gap-2">
                <span>Daftar Download Terpadu (Suno AI &amp; Riset YT)</span>
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                  {totalUnifiedDownloads ?? activeHistory.length} File · {activeHistory.length} Suno
                </span>
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                Semua hasil download Suno dan Riset YT kini digabung dalam satu menu <strong>List Download</strong> lengkap dengan pemutar audio, Buka Folder, kirim ke Workspace Audio, dan <strong>Cut Audio Panjang per Lagu</strong>.
              </p>
            </div>
          </div>

          {onOpenUnifiedDownloads && (
            <button
              type="button"
              onClick={onOpenUnifiedDownloads}
              className="flex items-center gap-2 px-4 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-neutral-950 rounded-xl text-xs font-extrabold transition-colors whitespace-nowrap shrink-0"
            >
              <Scissors className="w-4 h-4" />
              <span>Buka Menu List Download &amp; Cut Audio</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>

        {latestSunoItem && (
          <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-fuchsia-500/15 border border-fuchsia-500/30 text-fuchsia-400 flex items-center justify-center shrink-0">
                {latestSunoItem.downloadType === 'video' ? (
                  <Film className="w-4 h-4 text-sky-400" />
                ) : latestSunoItem.downloadType === 'lyrics' ? (
                  <FileText className="w-4 h-4 text-amber-400" />
                ) : (
                  <Music className="w-4 h-4 text-fuchsia-400" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-fuchsia-300">
                  Unduhan Suno Terakhir
                </div>
                <div className="text-xs font-bold text-white truncate">
                  {latestSunoItem.title}{' '}
                  <span className="text-[10px] font-mono text-neutral-400 uppercase">
                    ({latestSunoItem.format} · {formatBytes(latestSunoItem.fileSizeBytes)})
                  </span>
                </div>
                <div className="text-[11px] font-mono text-neutral-500 truncate">
                  {latestSunoItem.outputPath || latestSunoItem.filename}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {(latestSunoItem.format === 'mp3' || latestSunoItem.format === 'wav') && latestSunoItem.outputPath && (
                <button
                  type="button"
                  onClick={() =>
                    handleSendToWorkspaceAudio({
                      idKey: latestSunoItem.id,
                      title: latestSunoItem.title,
                      author: latestSunoItem.author,
                      filename: latestSunoItem.filename,
                      outputPath: latestSunoItem.outputPath,
                      durationSec: latestSunoItem.durationSec,
                    })
                  }
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 rounded-lg text-xs font-bold transition-colors whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Kirim ke Workspace</span>
                </button>
              )}

              {(latestSunoItem.outputFolder || latestSunoItem.outputPath) && (
                <button
                  type="button"
                  onClick={() =>
                    handleOpenFolder(
                      deriveFolderPath(latestSunoItem.outputFolder, latestSunoItem.outputPath),
                      latestSunoItem.outputPath
                    )
                  }
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                  <span>Buka Folder</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
