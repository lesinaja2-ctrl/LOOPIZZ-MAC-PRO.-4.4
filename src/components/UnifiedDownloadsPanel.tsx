import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ListMusic,
  Disc3,
  TrendingUp,
  Scissors,
  Send,
  Check,
  FolderOpen,
  Download,
  Trash2,
  Play,
  Pause,
  Film,
  Music,
  FileText,
  ArrowRight,
  Search,
  Loader2,
  Wand2,
  Clock,
  Plus,
  X,
  AlertCircle,
  CheckCircle2,
  Youtube,
} from 'lucide-react';
import { AudioCutOutputItem, AudioTrack } from '../types';
import { SunoDownloadRecord } from './SunoDownloaderPanel';
import { YouTubeDownloadHistoryItem } from './YouTubeResearchPanel';
import { deriveFolderPath, openLocalFolder } from '../utils/openFolder';

interface UnifiedDownloadsPanelProps {
  sunoDownloads: SunoDownloadRecord[];
  ytDownloads: YouTubeDownloadHistoryItem[];
  cutDownloads: AudioCutOutputItem[];
  onRemoveSunoDownload: (id: string) => void;
  onRemoveYtDownload: (id: string) => void;
  onRemoveCutDownload: (id: string) => void;
  onAddCutDownloads: (items: AudioCutOutputItem[]) => void;
  onClearAllDownloads: () => void;
  youtubeCookie?: string;
  workspaceAudioCount: number;
  onSendAudioToWorkspace: (track: AudioTrack) => void;
  onOpenWorkspaceAudio: () => void;
}

interface UnifiedRow {
  uid: string;
  origId: string;
  source: 'suno' | 'youtube' | 'cut';
  title: string;
  subtitle: string;
  format: string;
  kind: 'audio' | 'video' | 'lyrics';
  filename: string;
  outputPath: string;
  outputFolder: string;
  fileSizeBytes: number;
  durationSec: number;
  downloadedAt: string;
  thumbnail?: string;
  videoId?: string;
  jobId?: string;
  parentTitle?: string;
}

interface CutSegmentRow {
  id: string;
  title: string;
  startInput: string;
  endInput: string;
  startSec: number;
  endSec: number;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  if (!s) return '00:00';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function parseClockInput(raw: string): number {
  const clean = String(raw || '').trim();
  if (!clean) return 0;
  if (/^\d+(\.\d+)?$/.test(clean)) return Math.max(0, parseFloat(clean));
  const parts = clean.split(':').map((n) => parseFloat(n));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return Math.max(0, parts[0] * 3600 + parts[1] * 60 + parts[2]);
  if (parts.length === 2) return Math.max(0, parts[0] * 60 + parts[1]);
  return Math.max(0, parts[0] || 0);
}

function parseTimestampLinesClient(rawText: string, totalDurationSec: number): CutSegmentRow[] {
  const lines = String(rawText || '').split(/\r?\n/);
  const rows: Array<{ startSec: number; endSec: number | null; title: string }> = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const rangeMatch = line.match(/(\d{1,2}:\d{2}(?::\d{2})?)\s*[-–~to]+\s*(\d{1,2}:\d{2}(?::\d{2})?)/i);
    if (rangeMatch) {
      const sSec = parseClockInput(rangeMatch[1]);
      const eSec = parseClockInput(rangeMatch[2]);
      if (eSec > sSec) {
        let title = line
          .replace(rangeMatch[0], '')
          .replace(/^[\s\d.)\-–[\]()•:]+/, '')
          .replace(/[\s\-–[\]():]+$/, '')
          .trim();
        if (!title) title = `Lagu ${String(rows.length + 1).padStart(2, '0')}`;
        rows.push({ startSec: sSec, endSec: eSec, title });
        continue;
      }
    }

    const singleMatch = line.match(/\b(\d{1,2}:\d{2}(?::\d{2})?)\b/);
    if (singleMatch) {
      const sSec = parseClockInput(singleMatch[1]);
      let title = line
        .replace(singleMatch[0], '')
        .replace(/^[\s\d.)\-–[\]()•:]+/, '')
        .replace(/[\s\-–[\]():]+$/, '')
        .trim();
      if (!title) title = `Lagu ${String(rows.length + 1).padStart(2, '0')}`;
      rows.push({ startSec: sSec, endSec: null, title });
    }
  }

  rows.sort((a, b) => a.startSec - b.startSec);

  return rows.map((row, idx) => {
    const nextStart = idx < rows.length - 1 ? rows[idx + 1].startSec : null;
    const endSec =
      row.endSec !== null
        ? row.endSec
        : nextStart !== null && nextStart > row.startSec
        ? nextStart
        : totalDurationSec > row.startSec
        ? totalDurationSec
        : row.startSec + 180;
    return {
      id: `seg_${Date.now()}_${idx}`,
      title: row.title,
      startSec: row.startSec,
      endSec: Math.max(row.startSec + 1, endSec),
      startInput: formatClock(row.startSec),
      endInput: formatClock(Math.max(row.startSec + 1, endSec)),
    };
  });
}

export const UnifiedDownloadsPanel: React.FC<UnifiedDownloadsPanelProps> = ({
  sunoDownloads,
  ytDownloads,
  cutDownloads,
  onRemoveSunoDownload,
  onRemoveYtDownload,
  onRemoveCutDownload,
  onAddCutDownloads,
  onClearAllDownloads,
  youtubeCookie = '',
  workspaceAudioCount,
  onSendAudioToWorkspace,
  onOpenWorkspaceAudio,
}) => {
  const [sourceFilter, setSourceFilter] = useState<'all' | 'suno' | 'youtube' | 'cut'>('all');
  const [kindFilter, setKindFilter] = useState<'all' | 'audio' | 'video' | 'lyrics'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Audio inline preview player
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingUid, setPlayingUid] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
    };
  }, []);

  // Audio Cutter Modal state
  const [cutModalItem, setCutModalItem] = useState<UnifiedRow | null>(null);
  const [cutMode, setCutMode] = useState<'timestamp' | 'silence' | 'interval'>('timestamp');
  const [probedDuration, setProbedDuration] = useState<number>(0);
  const [isProbing, setIsProbing] = useState(false);
  const [timestampRawText, setTimestampRawText] = useState('');
  const [isFetchingYtTs, setIsFetchingYtTs] = useState(false);
  const [isDetectingSilence, setIsDetectingSilence] = useState(false);
  const [silenceNoiseDb, setSilenceNoiseDb] = useState<number>(-36);
  const [minSilenceSec, setMinSilenceSec] = useState<number>(1.1);
  const [minTrackSec, setMinTrackSec] = useState<number>(40);
  const [intervalMinutes, setIntervalMinutes] = useState<string>('3');
  const [intervalSeconds, setIntervalSeconds] = useState<string>('0');
  const [targetFormat, setTargetFormat] = useState<'same' | 'mp3' | 'm4a' | 'wav'>('same');
  const [segments, setSegments] = useState<CutSegmentRow[]>([]);
  const [cutJobId, setCutJobId] = useState<string | null>(null);
  const [cutJobState, setCutJobState] = useState<{
    status: string;
    progress: number;
    completedCount: number;
    totalCount: number;
    currentTrackTitle: string;
    outputs: AudioCutOutputItem[];
    error: string | null;
  } | null>(null);
  const [cutError, setCutError] = useState<string | null>(null);
  const recordedCutJobsRef = useRef<Set<string>>(new Set());

  const unifiedRows = useMemo<UnifiedRow[]>(() => {
    const sunoRows: UnifiedRow[] = sunoDownloads.map((item) => {
      const fmt = String(item.format || 'mp3').toLowerCase();
      const kind: 'audio' | 'video' | 'lyrics' =
        item.downloadType === 'video' || fmt === 'mp4'
          ? 'video'
          : item.downloadType === 'lyrics' || fmt === 'txt'
          ? 'lyrics'
          : 'audio';
      return {
        uid: `suno:${item.id}`,
        origId: item.id,
        source: 'suno',
        title: item.title || item.filename || 'Suno Track',
        subtitle: item.author || 'Suno AI',
        format: fmt,
        kind,
        filename: item.filename || '',
        outputPath: item.outputPath || '',
        outputFolder: deriveFolderPath(item.outputFolder, item.outputPath),
        fileSizeBytes: item.fileSizeBytes || 0,
        durationSec: item.durationSec || 0,
        downloadedAt: item.downloadedAt || '',
        thumbnail: item.coverUrl || undefined,
        jobId: item.jobId,
      };
    });

    const ytRows: UnifiedRow[] = ytDownloads.map((item) => {
      const fmt = String(item.format || 'mp3').toLowerCase();
      return {
        uid: `yt:${item.id}`,
        origId: item.id,
        source: 'youtube',
        title: item.title || item.filename || 'YouTube Media',
        subtitle: item.channelTitle || 'YouTube',
        format: fmt,
        kind: fmt === 'mp4' ? 'video' : 'audio',
        filename: item.filename || '',
        outputPath: item.outputPath || '',
        outputFolder: deriveFolderPath(item.outputFolder, item.outputPath),
        fileSizeBytes: item.fileSizeBytes || 0,
        durationSec: item.durationSec || 0,
        downloadedAt: item.downloadedAt || '',
        thumbnail: item.thumbnail || undefined,
        videoId: item.videoId,
        jobId: item.jobId,
      };
    });

    const cutRows: UnifiedRow[] = cutDownloads.map((item) => ({
      uid: `cut:${item.id}`,
      origId: item.id,
      source: 'cut',
      title: item.title || item.filename || 'Cut Track',
      subtitle: item.parentTitle ? `Cut dari: ${item.parentTitle}` : item.author || 'Audio Cut',
      format: String(item.format || 'mp3').toLowerCase(),
      kind: 'audio',
      filename: item.filename || '',
      outputPath: item.outputPath || '',
      outputFolder: deriveFolderPath(item.outputFolder, item.outputPath),
      fileSizeBytes: item.fileSizeBytes || 0,
      durationSec: item.durationSec || 0,
      downloadedAt: item.downloadedAt || '',
      thumbnail: item.thumbnail || undefined,
      parentTitle: item.parentTitle,
    }));

    return [...cutRows, ...sunoRows, ...ytRows].sort((a, b) => {
      const ta = a.downloadedAt ? new Date(a.downloadedAt).getTime() : 0;
      const tb = b.downloadedAt ? new Date(b.downloadedAt).getTime() : 0;
      return tb - ta;
    });
  }, [sunoDownloads, ytDownloads, cutDownloads]);

  const filteredRows = useMemo(() => {
    return unifiedRows.filter((row) => {
      if (sourceFilter !== 'all' && row.source !== sourceFilter) return false;
      if (kindFilter !== 'all' && row.kind !== kindFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          row.title.toLowerCase().includes(q) ||
          row.subtitle.toLowerCase().includes(q) ||
          row.filename.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [unifiedRows, sourceFilter, kindFilter, searchQuery]);

  const handleOpenFolder = async (row: { outputFolder?: string; outputPath?: string }) => {
    const res = await openLocalFolder(row.outputFolder, row.outputPath);
    if (!res.success) {
      setNotice({
        type: 'error',
        text: res.error || 'Folder gagal dibuka.',
      });
    }
  };

  const handleTogglePlay = (row: UnifiedRow) => {
    if (!row.outputPath || row.kind === 'lyrics') return;
    if (playingUid === row.uid) {
      audioRef.current?.pause();
      setPlayingUid(null);
      return;
    }

    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.onended = () => setPlayingUid(null);
      audioRef.current.onerror = () => {
        setPlayingUid(null);
        setNotice({ type: 'error', text: `File audio tidak bisa diputar (${row.filename}).` });
      };
    }

    const srcUrl = `/api/audio-cut/stream-local?filePath=${encodeURIComponent(row.outputPath)}`;
    audioRef.current.src = srcUrl;
    audioRef.current.play().then(
      () => setPlayingUid(row.uid),
      () => {
        setPlayingUid(null);
        setNotice({ type: 'error', text: `File lokal tidak ditemukan atau rusak: ${row.filename}` });
      }
    );
  };

  const handleSendRowToWorkspace = (row: UnifiedRow) => {
    if (!row.outputPath && !row.jobId) return;
    const streamUrl = row.outputPath
      ? `/api/audio-cut/stream-local?filePath=${encodeURIComponent(row.outputPath)}`
      : row.source === 'youtube' && row.jobId
      ? `/api/yt-research/download-file/${encodeURIComponent(row.jobId)}`
      : row.jobId
      ? `/api/suno/download-file/${encodeURIComponent(row.jobId)}`
      : '';

    if (!streamUrl) return;
    const cleanName = (row.title || row.filename || 'Audio').replace(/\.(mp4|mp3|wav|m4a|aac|flac|ogg)$/i, '');
    const estDur = row.durationSec && row.durationSec > 0 ? Math.round(row.durationSec) : 180;

    const track: AudioTrack = {
      id: `dl_audio_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      artist: row.subtitle || undefined,
      url: streamUrl,
      localPath: row.outputPath || undefined,
      duration: estDur,
      volume: 1.0,
      isMuted: false,
      order: workspaceAudioCount,
    };

    onSendAudioToWorkspace(track);
    setSentIds((prev) => ({ ...prev, [row.uid]: true }));
    setNotice({ type: 'success', text: `"${cleanName}" berhasil masuk ke Workspace Audio.` });
  };

  const handleDeleteRow = (row: UnifiedRow) => {
    if (playingUid === row.uid) {
      audioRef.current?.pause();
      setPlayingUid(null);
    }
    if (row.source === 'suno') onRemoveSunoDownload(row.origId);
    else if (row.source === 'youtube') onRemoveYtDownload(row.origId);
    else onRemoveCutDownload(row.origId);
  };

  // Open Audio Cutter Modal
  const handleOpenCutModal = async (row: UnifiedRow) => {
    if (!row.outputPath) {
      setNotice({
        type: 'error',
        text: 'Cut Audio membutuhkan file lokal di komputer. Unduh langsung ke folder lokal terlebih dahulu.',
      });
      return;
    }

    setCutModalItem(row);
    setCutMode('timestamp');
    setProbedDuration(row.durationSec || 0);
    setTimestampRawText('');
    setSegments([]);
    setCutJobId(null);
    setCutJobState(null);
    setCutError(null);
    setTargetFormat(row.format === 'mp4' ? 'mp3' : 'same');
    setIsProbing(true);

    try {
      const resp = await fetch('/api/audio-cut/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: row.outputPath }),
      });
      const data = await resp.json();
      if (data?.success && data.durationSec > 0) {
        setProbedDuration(Math.round(data.durationSec));
      } else if (!resp.ok || !data?.success) {
        setCutError(data?.error || 'File lokal tidak ditemukan di disk.');
      }
    } catch (err: any) {
      setCutError(err?.message || 'Gagal membaca informasi durasi audio.');
    } finally {
      setIsProbing(false);
    }
  };

  const handleFetchYtTimestamps = async () => {
    if (!cutModalItem?.videoId) return;
    setIsFetchingYtTs(true);
    setCutError(null);
    try {
      const resp = await fetch('/api/audio-cut/yt-timestamps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId: cutModalItem.videoId, youtubeCookie }),
      });
      const data = await resp.json();
      if (!data?.success || !Array.isArray(data.segments) || data.segments.length === 0) {
        setCutError(data?.error || 'Timestamp YouTube tidak ditemukan pada video ini.');
        return;
      }
      if (data.rawText) setTimestampRawText(data.rawText);
      setSegments(
        data.segments.map((s: any, idx: number) => ({
          id: s.id || `yt_seg_${idx}`,
          title: s.title || `Lagu ${idx + 1}`,
          startSec: Number(s.startSec || 0),
          endSec: Number(s.endSec || 0),
          startInput: formatClock(Number(s.startSec || 0)),
          endInput: formatClock(Number(s.endSec || 0)),
        }))
      );
    } catch (err: any) {
      setCutError(err?.message || 'Gagal mengambil timestamp YouTube.');
    } finally {
      setIsFetchingYtTs(false);
    }
  };

  const handleParseTimestampText = () => {
    setCutError(null);
    const parsed = parseTimestampLinesClient(timestampRawText, probedDuration);
    if (parsed.length === 0) {
      setCutError('Format timestamp tidak terbaca. Contoh: 00:00 Judul Lagu 1 (satu baris per lagu).');
      return;
    }
    setSegments(parsed);
  };

  const handleDetectSilenceAuto = async () => {
    if (!cutModalItem?.outputPath) return;
    setIsDetectingSilence(true);
    setCutError(null);
    try {
      const resp = await fetch('/api/audio-cut/detect-silence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filePath: cutModalItem.outputPath,
          noiseDb: silenceNoiseDb,
          minSilenceSec,
          minTrackSec,
        }),
      });
      const data = await resp.json();
      if (!data?.success || !Array.isArray(data.segments)) {
        setCutError(data?.error || 'Gagal mendeteksi jeda lagu secara otomatis.');
        return;
      }
      if (data.durationSec > 0) setProbedDuration(Math.round(data.durationSec));
      setSegments(
        data.segments.map((s: any, idx: number) => ({
          id: s.id || `sil_${idx}`,
          title: s.title || `Lagu ${String(idx + 1).padStart(2, '0')}`,
          startSec: Number(s.startSec || 0),
          endSec: Number(s.endSec || 0),
          startInput: formatClock(Number(s.startSec || 0)),
          endInput: formatClock(Number(s.endSec || 0)),
        }))
      );
    } catch (err: any) {
      setCutError(err?.message || 'Gagal memindai audio dengan FFmpeg.');
    } finally {
      setIsDetectingSilence(false);
    }
  };

  const handleGenerateIntervalSegments = (customMinutes?: number, customSeconds?: number) => {
    setCutError(null);
    const mins = customMinutes !== undefined ? customMinutes : parseInt(intervalMinutes || '0', 10) || 0;
    const secs = customSeconds !== undefined ? customSeconds : parseInt(intervalSeconds || '0', 10) || 0;
    const chunkDur = mins * 60 + secs;
    if (chunkDur < 10) {
      setCutError('Durasi per lagu minimal 10 detik.');
      return;
    }
    const total = Math.max(chunkDur, probedDuration || 0);
    if (!total) {
      setCutError('Durasi total audio belum diketahui.');
      return;
    }
    const baseClean = (cutModalItem?.title || 'Lagu').slice(0, 40);
    const generated: CutSegmentRow[] = [];
    let cursor = 0;
    let idx = 1;
    while (cursor < total - 2 && idx <= 200) {
      const end = Math.min(total, cursor + chunkDur);
      if (end - cursor < 5 && generated.length > 0) {
        generated[generated.length - 1].endSec = total;
        generated[generated.length - 1].endInput = formatClock(total);
        break;
      }
      generated.push({
        id: `int_${Date.now()}_${idx}`,
        title: `${baseClean} - Part ${String(idx).padStart(2, '0')}`,
        startSec: cursor,
        endSec: end,
        startInput: formatClock(cursor),
        endInput: formatClock(end),
      });
      cursor = end;
      idx++;
    }
    setSegments(generated);
  };

  const handleAddBlankSegment = () => {
    const lastEnd = segments.length > 0 ? segments[segments.length - 1].endSec : 0;
    const nextEnd = probedDuration > lastEnd ? Math.min(probedDuration, lastEnd + 180) : lastEnd + 180;
    setSegments((prev) => [
      ...prev,
      {
        id: `manual_${Date.now()}`,
        title: `Lagu ${String(prev.length + 1).padStart(2, '0')}`,
        startSec: lastEnd,
        endSec: nextEnd,
        startInput: formatClock(lastEnd),
        endInput: formatClock(nextEnd),
      },
    ]);
  };

  const handleUpdateSegmentField = (
    id: string,
    field: 'title' | 'startInput' | 'endInput',
    value: string
  ) => {
    setSegments((prev) =>
      prev.map((seg) => {
        if (seg.id !== id) return seg;
        if (field === 'title') return { ...seg, title: value };
        if (field === 'startInput') {
          return { ...seg, startInput: value, startSec: parseClockInput(value) };
        }
        return { ...seg, endInput: value, endSec: parseClockInput(value) };
      })
    );
  };

  const handleStartCutting = async () => {
    if (!cutModalItem?.outputPath) return;
    const normalized = segments
      .map((s) => ({
        title: s.title.trim() || 'Lagu',
        startSec: parseClockInput(s.startInput),
        endSec: parseClockInput(s.endInput),
      }))
      .filter((s) => s.endSec > s.startSec + 0.5);

    if (normalized.length === 0) {
      setCutError('Tambahkan minimal 1 segmen dengan waktu Selesai lebih besar dari Mulai.');
      return;
    }

    setCutError(null);
    try {
      const resp = await fetch('/api/audio-cut/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filePath: cutModalItem.outputPath,
          outputFolder: cutModalItem.outputFolder,
          baseTitle: cutModalItem.title,
          segments: normalized,
          targetFormat,
          parentMeta: {
            author: cutModalItem.subtitle,
            thumbnail: cutModalItem.thumbnail || '',
          },
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success || !data.jobId) {
        throw new Error(data?.error || 'Gagal memulai proses pemotongan audio.');
      }
      setCutJobId(data.jobId);
      setCutJobState({
        status: data.job?.status || 'cutting',
        progress: data.job?.progress || 5,
        completedCount: 0,
        totalCount: normalized.length,
        currentTrackTitle: normalized[0].title,
        outputs: [],
        error: null,
      });
    } catch (err: any) {
      setCutError(err?.message || 'Gagal menjalankan FFmpeg Cutter.');
    }
  };

  // Poll cut job progress
  useEffect(() => {
    if (!cutJobId) return;
    if (cutJobState?.status === 'completed' || cutJobState?.status === 'error' || cutJobState?.status === 'canceled') {
      return;
    }

    let cancelled = false;
    const poll = async () => {
      if (cancelled) return;
      try {
        const resp = await fetch(`/api/audio-cut/status/${encodeURIComponent(cutJobId)}`);
        const data = await resp.json();
        if (!data?.success || !data.job || cancelled) return;
        const j = data.job;
        setCutJobState({
          status: j.status,
          progress: j.progress ?? 0,
          completedCount: j.completedCount ?? 0,
          totalCount: j.totalCount ?? 0,
          currentTrackTitle: j.currentTrackTitle || '',
          outputs: Array.isArray(j.outputs) ? j.outputs : [],
          error: j.error || null,
        });

        if (j.status === 'completed' && !recordedCutJobsRef.current.has(cutJobId)) {
          recordedCutJobsRef.current.add(cutJobId);
          if (Array.isArray(j.outputs) && j.outputs.length > 0) {
            onAddCutDownloads(j.outputs);
            setNotice({
              type: 'success',
              text: `${j.outputs.length} lagu hasil cut berhasil disimpan ke folder yang sama dan masuk ke List Download.`,
            });
          }
        }
      } catch {}
    };

    poll();
    const timer = setInterval(poll, 350);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [cutJobId, cutJobState?.status, onAddCutDownloads]);

  const handleSendAllCutToWorkspace = () => {
    if (!cutJobState?.outputs?.length) return;
    cutJobState.outputs.forEach((out, i) => {
      const track: AudioTrack = {
        id: `cut_ws_${Date.now()}_${i}`,
        name: out.title,
        artist: out.author || undefined,
        url: `/api/audio-cut/stream-local?filePath=${encodeURIComponent(out.outputPath)}`,
        localPath: out.outputPath,
        duration: out.durationSec || 180,
        volume: 1.0,
        isMuted: false,
        order: workspaceAudioCount + i,
      };
      onSendAudioToWorkspace(track);
    });
    setNotice({
      type: 'success',
      text: `${cutJobState.outputs.length} lagu hasil cut berhasil dikirim ke Workspace Audio.`,
    });
  };

  return (
    <div className="max-w-[1600px] w-full mx-auto px-4 lg:px-6 py-4 flex flex-col gap-4 pb-16">
      {/* Header Bar */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 lg:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2.5">
            <ListMusic className="w-5 h-5 text-cyan-400 shrink-0" />
            <h1 className="text-lg font-bold text-white tracking-tight">
              List Download Terpadu (Suno AI &amp; Riset YouTube)
            </h1>
          </div>
          <p className="text-xs text-neutral-400 max-w-3xl">
            Semua file unduhan dari Suno DL dan Riset YouTube berkumpul di sini. Putar audio, pecah audio durasi panjang per lagu dengan Cut Audio (Timestamp / Deteksi Jeda Otomatis), buka folder penyimpanan, atau kirim langsung ke Workspace Audio.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
          <button
            type="button"
            onClick={onOpenWorkspaceAudio}
            className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 border border-neutral-700 rounded-lg font-semibold transition-colors whitespace-nowrap"
          >
            <span>Buka Workspace Audio ({workspaceAudioCount})</span>
            <ArrowRight className="w-3.5 h-3.5 text-emerald-400" />
          </button>

          {unifiedRows.length > 0 && (
            <button
              type="button"
              onClick={onClearAllDownloads}
              className="flex items-center gap-1.5 px-3 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30 rounded-lg font-semibold transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Bersihkan Daftar</span>
            </button>
          )}
        </div>
      </div>

      {/* Notice Banner */}
      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
            notice.type === 'error'
              ? 'bg-red-500/10 border-red-500/30 text-red-200'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <div className="flex items-center gap-2">
            {notice.type === 'success' && (
              <button
                type="button"
                onClick={onOpenWorkspaceAudio}
                className="px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-bold rounded-md text-[11px] flex items-center gap-1"
              >
                <span>Lihat Workspace</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="p-1 text-neutral-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Filters & Search Toolbar */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Source Filter Tabs */}
          <div className="flex items-center gap-1 p-1 bg-neutral-950 border border-neutral-800 rounded-lg text-xs">
            {(
              [
                { id: 'all', label: `Semua (${unifiedRows.length})` },
                { id: 'suno', label: `Suno AI (${sunoDownloads.length})` },
                { id: 'youtube', label: `Riset YT (${ytDownloads.length})` },
                { id: 'cut', label: `Hasil Cut (${cutDownloads.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSourceFilter(tab.id)}
                className={`px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap tabular-nums ${
                  sourceFilter === tab.id
                    ? 'bg-cyan-500 text-neutral-950'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Kind Filter Tabs */}
          <div className="flex items-center gap-1 p-1 bg-neutral-950 border border-neutral-800 rounded-lg text-xs">
            {(
              [
                { id: 'all', label: 'Semua Tipe' },
                { id: 'audio', label: 'Audio' },
                { id: 'video', label: 'Video' },
                { id: 'lyrics', label: 'Lirik' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setKindFilter(tab.id)}
                className={`px-2.5 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                  kindFilter === tab.id
                    ? 'bg-neutral-800 text-white'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari judul lagu atau file..."
            className="w-full pl-9 pr-3 py-1.5 bg-neutral-950 border border-neutral-800 focus:border-cyan-500/60 rounded-lg text-xs text-white placeholder-neutral-500 outline-none"
          />
        </div>
      </div>

      {/* Unified Download List */}
      {filteredRows.length === 0 ? (
        <div className="bg-neutral-900 border border-dashed border-neutral-800 rounded-xl py-14 px-4 text-center flex flex-col items-center gap-2.5">
          <ListMusic className="w-9 h-9 text-neutral-600" />
          <h3 className="text-sm font-bold text-white">
            {unifiedRows.length === 0
              ? 'Belum Ada File di List Download'
              : 'Tidak Ada Item yang Cocok dengan Filter'}
          </h3>
          <p className="text-xs text-neutral-400 max-w-md">
            Unduh lagu/video dari menu <strong>Riset YT</strong> atau <strong>Suno DL</strong>. Semua hasil unduhan otomatis terkumpul di sini dalam satu daftar terpadu.
          </p>
        </div>
      ) : (
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl divide-y divide-neutral-800 overflow-hidden">
          {filteredRows.map((row) => {
            const isSent = Boolean(sentIds[row.uid]);
            const isPlayingThis = playingUid === row.uid;
            const canCut =
              Boolean(row.outputPath) &&
              row.kind !== 'lyrics' &&
              ['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'mp4'].includes(row.format);
            const isLongAudio = row.durationSec >= 240;

            return (
              <div
                key={row.uid}
                className="p-3.5 lg:px-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3 hover:bg-neutral-950/60 transition-colors"
              >
                {/* Left: Cover/Icon + Unboxed Clean Metadata */}
                <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                  {row.thumbnail ? (
                    <img
                      src={row.thumbnail}
                      alt={row.title}
                      referrerPolicy="no-referrer"
                      className="w-16 h-11 object-cover rounded-lg border border-neutral-800 shrink-0 bg-neutral-950"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-lg bg-neutral-950 border border-neutral-800 flex items-center justify-center shrink-0">
                      {row.source === 'cut' ? (
                        <Scissors className="w-4 h-4 text-amber-400" />
                      ) : row.kind === 'video' ? (
                        <Film className="w-4 h-4 text-sky-400" />
                      ) : row.kind === 'lyrics' ? (
                        <FileText className="w-4 h-4 text-amber-400" />
                      ) : row.source === 'suno' ? (
                        <Disc3 className="w-4 h-4 text-fuchsia-400" />
                      ) : (
                        <Music className="w-4 h-4 text-emerald-400" />
                      )}
                    </div>
                  )}

                  <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                    <div className="text-xs sm:text-[13px] font-bold text-white truncate">
                      {row.title}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-neutral-400 tabular-nums">
                      <span
                        className={`font-semibold ${
                          row.source === 'suno'
                            ? 'text-fuchsia-300'
                            : row.source === 'cut'
                            ? 'text-amber-300'
                            : 'text-emerald-300'
                        }`}
                      >
                        {row.source === 'suno'
                          ? 'Suno AI'
                          : row.source === 'cut'
                          ? 'Hasil Cut'
                          : 'Riset YT'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono uppercase text-neutral-200">{row.format}</span>
                      {row.durationSec > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{formatClock(row.durationSec)}</span>
                        </>
                      )}
                      {row.fileSizeBytes > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{formatBytes(row.fileSizeBytes)}</span>
                        </>
                      )}
                      {row.subtitle && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate max-w-[260px]">{row.subtitle}</span>
                        </>
                      )}
                    </div>
                    <div
                      className="text-[10px] font-mono text-neutral-500 truncate"
                      title={row.outputPath || row.filename}
                    >
                      {row.outputPath || row.filename || '-'}
                    </div>
                  </div>
                </div>

                {/* Right: Action Buttons */}
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {row.outputPath && row.kind !== 'lyrics' && (
                    <button
                      type="button"
                      onClick={() => handleTogglePlay(row)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                        isPlayingThis
                          ? 'bg-cyan-500 text-neutral-950 border-cyan-400'
                          : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border-neutral-700'
                      }`}
                      title={isPlayingThis ? 'Hentikan preview' : 'Putar audio'}
                    >
                      {isPlayingThis ? (
                        <Pause className="w-3.5 h-3.5" />
                      ) : (
                        <Play className="w-3.5 h-3.5 text-cyan-400" />
                      )}
                      <span>{isPlayingThis ? 'Stop' : 'Play'}</span>
                    </button>
                  )}

                  {canCut && (
                    <button
                      type="button"
                      onClick={() => handleOpenCutModal(row)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                        isLongAudio
                          ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-500/40'
                          : 'bg-neutral-800 hover:bg-neutral-700 text-amber-300 border-neutral-700'
                      }`}
                      title="Pecah audio panjang menjadi lagu per bagian sesuai timestamp"
                    >
                      <Scissors className="w-3.5 h-3.5 text-amber-400" />
                      <span>Cut Audio</span>
                    </button>
                  )}

                  {row.kind !== 'lyrics' && (row.outputPath || row.jobId) && (
                    <button
                      type="button"
                      onClick={() => handleSendRowToWorkspace(row)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                        isSent
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-emerald-500 hover:bg-emerald-400 text-neutral-950'
                      }`}
                    >
                      {isSent ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Masuk Workspace</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>Kirim ke Workspace (Audio)</span>
                        </>
                      )}
                    </button>
                  )}

                  {(row.outputFolder || row.outputPath) && (
                    <button
                      type="button"
                      onClick={() => handleOpenFolder(row)}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                      <span>Buka Folder</span>
                    </button>
                  )}

                  {row.outputPath && (
                    <a
                      href={
                        row.kind === 'lyrics'
                          ? `/api/suno/stream-local?filePath=${encodeURIComponent(row.outputPath)}&download=1`
                          : `/api/audio-cut/stream-local?filePath=${encodeURIComponent(row.outputPath)}&download=1`
                      }
                      download={row.filename || `${row.title}.${row.format}`}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 text-sky-400" />
                      <span>Simpan</span>
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDeleteRow(row)}
                    className="p-1.5 text-neutral-500 hover:text-red-400 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-lg transition-colors"
                    title="Hapus dari daftar (file di disk tetap aman)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: CUT AUDIO PANJANG PER LAGU (TIMESTAMP / AUTO SILENCE / DURATION) */}
      {/* ================================================================= */}
      {cutModalItem && (
        <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-4xl bg-neutral-900 border border-neutral-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-neutral-800 bg-neutral-950/70 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Scissors className="w-4 h-4 text-amber-400 shrink-0" />
                  <h3 className="text-sm font-bold text-white truncate">
                    Cut Audio Panjang per Lagu
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-400 mt-0.5 tabular-nums">
                  <span className="truncate max-w-md text-neutral-200 font-medium">
                    {cutModalItem.title}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono uppercase">{cutModalItem.format}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">
                    Durasi:{' '}
                    {isProbing
                      ? 'Membaca...'
                      : probedDuration > 0
                      ? formatClock(probedDuration)
                      : '-'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCutModalItem(null)}
                className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto flex flex-col gap-4 text-xs">
              {/* Target Folder Notice */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-[11px]">
                <span className="text-neutral-400 truncate">
                  Folder Output (sama dengan file asli):{' '}
                  <strong className="font-mono text-neutral-200">{cutModalItem.outputFolder}</strong>
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <label className="text-neutral-400">Format Cut:</label>
                  <select
                    value={targetFormat}
                    onChange={(e) => setTargetFormat(e.target.value as any)}
                    className="bg-neutral-900 border border-neutral-700 rounded px-2 py-1 text-[11px] text-white outline-none"
                  >
                    {cutModalItem.format !== 'mp4' && (
                      <option value="same">Sama dengan Asli (.{cutModalItem.format.toUpperCase()}) — Super Cepat</option>
                    )}
                    <option value="mp3">MP3 (320 kbps)</option>
                    <option value="m4a">M4A (AAC 256 kbps)</option>
                    <option value="wav">WAV (PCM Lossless)</option>
                  </select>
                </div>
              </div>

              {/* 3 Mode Tabs */}
              <div className="flex flex-wrap items-center gap-1.5 p-1 bg-neutral-950 border border-neutral-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => setCutMode('timestamp')}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-semibold transition-colors whitespace-nowrap ${
                    cutMode === 'timestamp'
                      ? 'bg-amber-500 text-neutral-950'
                      : 'text-neutral-300 hover:text-white hover:bg-neutral-800'
                  }`}
                >
                  <ListMusic className="w-3.5 h-3.5" />
                  <span>1. Paste Timestamp / Deskripsi</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCutMode('silence')}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-semibold transition-colors whitespace-nowrap ${
                    cutMode === 'silence'
                      ? 'bg-amber-500 text-neutral-950'
                      : 'text-neutral-300 hover:text-white hover:bg-neutral-800'
                  }`}
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>2. Auto Deteksi Jeda Antar Lagu</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCutMode('interval')}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-semibold transition-colors whitespace-nowrap ${
                    cutMode === 'interval'
                      ? 'bg-amber-500 text-neutral-950'
                      : 'text-neutral-300 hover:text-white hover:bg-neutral-800'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>3. Potong Rata per Durasi</span>
                </button>
              </div>

              {/* Mode 1: Paste Timestamp */}
              {cutMode === 'timestamp' && (
                <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3.5 flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-[11px] font-semibold text-neutral-300">
                      Tempel Daftar Timestamp (format YouTube Tracklist / Chapter):
                    </label>
                    {cutModalItem.videoId && (
                      <button
                        type="button"
                        disabled={isFetchingYtTs}
                        onClick={handleFetchYtTimestamps}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/35 rounded-lg text-[11px] font-semibold transition-colors disabled:opacity-50"
                      >
                        {isFetchingYtTs ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Youtube className="w-3.5 h-3.5 text-red-400" />
                        )}
                        <span>Ambil Timestamp Asli YouTube</span>
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={5}
                    value={timestampRawText}
                    onChange={(e) => setTimestampRawText(e.target.value)}
                    placeholder={`Contoh format:\n00:00 Midnight Rain\n03:24 Neon Coffee Shop\n07:05 Late Night Focus\n10:42 Velvet Breeze`}
                    className="w-full p-3 bg-neutral-900 border border-neutral-800 focus:border-amber-500/60 rounded-lg font-mono text-xs text-white placeholder-neutral-600 outline-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-neutral-500">
                      Mendukung format <code className="text-neutral-300">MM:SS Judul</code>,{' '}
                      <code className="text-neutral-300">HH:MM:SS Judul</code>, atau rentang{' '}
                      <code className="text-neutral-300">00:00 - 03:24 Judul</code>.
                    </span>
                    <button
                      type="button"
                      onClick={handleParseTimestampText}
                      className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold rounded-lg transition-colors whitespace-nowrap"
                    >
                      Baca Timestamp ke Tabel
                    </button>
                  </div>
                </div>
              )}

              {/* Mode 2: Auto Silence Detect */}
              {cutMode === 'silence' && (
                <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3.5 flex flex-col gap-3">
                  <p className="text-[11px] text-neutral-400">
                    FFmpeg akan memindai seluruh file audio untuk mencari jeda sunyi antar lagu secara otomatis, lalu menyusun daftar potongan ke tabel di bawah.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-neutral-300 font-semibold">
                        Sensitivitas Sunyi (dB)
                      </label>
                      <select
                        value={silenceNoiseDb}
                        onChange={(e) => setSilenceNoiseDb(Number(e.target.value))}
                        className="bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white outline-none"
                      >
                        <option value={-30}>-30 dB (Peka · Lagu Ber-fade)</option>
                        <option value={-36}>-36 dB (Standar Direkomendasikan)</option>
                        <option value={-45}>-45 dB (Jeda Sangat Hening)</option>
                      </select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-neutral-300 font-semibold">
                        Durasi Jeda Minimal (detik)
                      </label>
                      <input
                        type="number"
                        step="0.2"
                        min="0.4"
                        max="5"
                        value={minSilenceSec}
                        onChange={(e) => setMinSilenceSec(Number(e.target.value) || 1.0)}
                        className="bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white font-mono outline-none"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-neutral-300 font-semibold">
                        Min Durasi per Lagu (detik)
                      </label>
                      <input
                        type="number"
                        min="15"
                        max="600"
                        value={minTrackSec}
                        onChange={(e) => setMinTrackSec(Number(e.target.value) || 40)}
                        className="bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white font-mono outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isDetectingSilence}
                      onClick={handleDetectSilenceAuto}
                      className="flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-neutral-950 font-bold rounded-lg transition-colors"
                    >
                      {isDetectingSilence ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5" />
                      )}
                      <span>{isDetectingSilence ? 'Memindai Jeda Lagu...' : 'Deteksi Jeda Otomatis Sekarang'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Mode 3: Fixed Interval */}
              {cutMode === 'interval' && (
                <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3.5 flex flex-col gap-3">
                  <p className="text-[11px] text-neutral-400">
                    Pecah audio panjang secara otomatis setiap durasi tertentu (misal tiap 3 menit atau 3 menit 30 detik per lagu).
                  </p>
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-neutral-300 font-semibold">Menit</label>
                      <input
                        type="number"
                        min="0"
                        max="60"
                        value={intervalMinutes}
                        onChange={(e) => setIntervalMinutes(e.target.value)}
                        className="w-20 bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white font-mono outline-none"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-neutral-300 font-semibold">Detik</label>
                      <input
                        type="number"
                        min="0"
                        max="59"
                        value={intervalSeconds}
                        onChange={(e) => setIntervalSeconds(e.target.value)}
                        className="w-20 bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white font-mono outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleGenerateIntervalSegments()}
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold rounded-lg transition-colors"
                    >
                      Buat Daftar Potongan
                    </button>

                    <div className="flex items-center gap-1.5 ml-auto">
                      {[
                        { label: '2m 30s', m: 2, s: 30 },
                        { label: '3 Menit', m: 3, s: 0 },
                        { label: '3m 30s', m: 3, s: 30 },
                        { label: '4 Menit', m: 4, s: 0 },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setIntervalMinutes(String(preset.m));
                            setIntervalSeconds(String(preset.s));
                            handleGenerateIntervalSegments(preset.m, preset.s);
                          }}
                          className="px-2.5 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800 rounded-lg text-[11px] font-mono"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Segment Preview & Editor Table */}
              <div className="border border-neutral-800 rounded-xl bg-neutral-950 overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-neutral-800 flex items-center justify-between gap-2">
                  <span className="font-bold text-neutral-200 tabular-nums">
                    Daftar Lagu yang Akan Dipotong ({segments.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleAddBlankSegment}
                    className="flex items-center gap-1 px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-md text-[11px] font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Baris</span>
                  </button>
                </div>

                {segments.length === 0 ? (
                  <div className="py-8 text-center text-neutral-500 text-xs">
                    Belum ada daftar potongan. Gunakan salah satu cara di atas (Paste Timestamp, Auto Deteksi Jeda, atau Potong Rata) atau klik Tambah Baris.
                  </div>
                ) : (
                  <div className="max-h-60 overflow-y-auto divide-y divide-neutral-800/80">
                    {segments.map((seg, idx) => {
                      const sSec = parseClockInput(seg.startInput);
                      const eSec = parseClockInput(seg.endInput);
                      const dur = Math.max(0, eSec - sSec);
                      return (
                        <div
                          key={seg.id}
                          className="px-3 py-2 grid grid-cols-12 items-center gap-2 hover:bg-neutral-900/60"
                        >
                          <span className="col-span-1 font-mono text-[11px] text-neutral-500 tabular-nums">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <input
                            type="text"
                            value={seg.title}
                            onChange={(e) => handleUpdateSegmentField(seg.id, 'title', e.target.value)}
                            className="col-span-5 bg-neutral-900 border border-neutral-800 focus:border-amber-500/60 rounded px-2.5 py-1 text-xs text-white outline-none"
                            placeholder="Judul lagu"
                          />
                          <input
                            type="text"
                            value={seg.startInput}
                            onChange={(e) => handleUpdateSegmentField(seg.id, 'startInput', e.target.value)}
                            className="col-span-2 bg-neutral-900 border border-neutral-800 focus:border-amber-500/60 rounded px-2 py-1 font-mono text-xs text-white text-center outline-none tabular-nums"
                            placeholder="00:00"
                          />
                          <input
                            type="text"
                            value={seg.endInput}
                            onChange={(e) => handleUpdateSegmentField(seg.id, 'endInput', e.target.value)}
                            className="col-span-2 bg-neutral-900 border border-neutral-800 focus:border-amber-500/60 rounded px-2 py-1 font-mono text-xs text-white text-center outline-none tabular-nums"
                            placeholder="03:30"
                          />
                          <span className="col-span-1 font-mono text-[11px] text-neutral-400 text-right tabular-nums">
                            {formatClock(dur)}
                          </span>
                          <div className="col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => setSegments((prev) => prev.filter((x) => x.id !== seg.id))}
                              className="p-1 text-neutral-500 hover:text-red-400 rounded"
                              title="Hapus baris"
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

              {cutError && (
                <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{cutError}</span>
                </div>
              )}

              {/* Cut Progress & Completed Summary */}
              {cutJobState && (
                <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-neutral-200">
                      {cutJobState.status === 'completed'
                        ? `Selesai! ${cutJobState.outputs.length} lagu berhasil dipotong.`
                        : cutJobState.status === 'error'
                        ? 'Gagal memotong audio'
                        : `Memotong (${cutJobState.completedCount}/${cutJobState.totalCount}): ${cutJobState.currentTrackTitle}`}
                    </span>
                    <span className="font-mono font-bold text-amber-400 tabular-nums">
                      {cutJobState.progress}%
                    </span>
                  </div>
                  <div className="w-full h-2 bg-neutral-900 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        cutJobState.status === 'error'
                          ? 'bg-red-500'
                          : cutJobState.status === 'completed'
                          ? 'bg-emerald-500'
                          : 'bg-amber-500'
                      }`}
                      style={{ width: `${cutJobState.progress}%` }}
                    />
                  </div>
                  {cutJobState.error && (
                    <div className="text-[11px] text-red-300">{cutJobState.error}</div>
                  )}
                  {cutJobState.status === 'completed' && cutJobState.outputs.length > 0 && (
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleOpenFolder(cutModalItem)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg font-semibold"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                        <span>Buka Folder Hasil</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSendAllCutToWorkspace}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-bold rounded-lg"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Kirim Semua ke Workspace ({cutJobState.outputs.length})</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 border-t border-neutral-800 bg-neutral-950/70 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setCutModalItem(null)}
                className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg text-xs font-semibold"
              >
                Tutup
              </button>

              <button
                type="button"
                disabled={
                  segments.length === 0 ||
                  cutJobState?.status === 'cutting'
                }
                onClick={handleStartCutting}
                className="flex items-center gap-2 px-5 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-neutral-950 rounded-lg text-xs font-extrabold transition-colors"
              >
                {cutJobState?.status === 'cutting' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Sedang Memotong...</span>
                  </>
                ) : (
                  <>
                    <Scissors className="w-4 h-4" />
                    <span>Mulai Cut Audio ({segments.length} Lagu)</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
