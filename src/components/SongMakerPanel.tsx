import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Music,
  Mic,
  Piano,
  Upload,
  Sparkles,
  Download,
  Sliders,
  Send,
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Settings,
  Key,
  Disc3,
  Trash2,
  X,
  Plus,
  Search,
  Wand2,
  ExternalLink,
  Info,
  Volume2,
  FileText,
  ChevronDown,
  ChevronUp,
  Check,
  Radio,
  Gauge,
  Scissors,
  RotateCcw,
  Edit3,
} from 'lucide-react';
import { AudioTrack } from '../types';
import { parseApiKeyList } from '../utils/hwidKeyVault';
import { syllabifyLyrics } from '../utils/syllabify';

export interface IncomingCoverAudioPayload {
  id: string;
  localPath: string;
  filename: string;
  streamUrl: string;
  durationSec: number;
  vocalRemoved?: boolean;
}

interface SongMakerPanelProps {
  kieAiApiKey: string;
  openRouterApiKey: string;
  openRouterModel: string;
  onOpenSettings: () => void;
  onOpenQuickApiModal?: () => void;
  workspaceAudioCount: number;
  onSendAudioToWorkspace: (track: AudioTrack) => void;
  onOpenWorkspaceAudio: () => void;
  onSendAudioToMastering: (track: AudioTrack) => void;
  availableWorkspaceTracks?: AudioTrack[];
  incomingCoverAudio?: IncomingCoverAudioPayload | null;
  onConsumeIncomingCover?: () => void;
}

interface GeneratedTrackItem {
  id: string;
  title: string;
  audioUrl: string;
  streamAudioUrl: string;
  imageUrl: string;
  prompt: string;
  tags: string;
  duration: number;
  modelName: string;
  localPath?: string;
  localStreamUrl?: string;
  localDownloadUrl?: string;
  localFilename?: string;
  remastered?: {
    localPath: string;
    outputFilename: string;
    streamUrl: string;
    downloadUrl: string;
    preset: string;
    format: string;
    durationSec: number;
  };
  editedSpeed?: {
    localPath: string;
    outputFilename: string;
    streamUrl: string;
    downloadUrl: string;
    speed: number;
    preservePitch: boolean;
    format: string;
    durationSec: number;
  };
}

interface SongGenerationJob {
  taskId: string;
  mode: 'generate' | 'cover';
  title: string;
  style: string;
  instrumental: boolean;
  vocalGender: string;
  model: string;
  sourceFilename?: string;
  status: string;
  isDone: boolean;
  isFailed: boolean;
  errorMessage?: string;
  createdAt: number;
  tracks: GeneratedTrackItem[];
}

const HISTORY_STORAGE_KEY = 'loopizz_songmaker_history_v1';

const SUNO_MODELS = [
  { id: 'V6', label: 'Suno V6 (Terbaru · Kualitas Studio & Kontrol Produser)' },
  { id: 'V6_WILD', label: 'Suno V6 Wild (Terbaru · Aransemen & Kreativitas Maksimal)' },
  { id: 'V6_MINI', label: 'Suno V6 Mini (Terbaru · Cepat & Hemat Kredit)' },
  { id: 'V5_5', label: 'Suno V5.5 (Vokal Ultra-Ekspresif · Stereo Jernih)' },
  { id: 'V5', label: 'Suno V5 (Super Realistis & Stabil)' },
  { id: 'V4_5PLUS', label: 'Suno V4.5+ (Kualitas Audio Ekstra)' },
  { id: 'V4_5', label: 'Suno V4.5 (Klasik · Kaya & Stabil)' },
  { id: 'V4', label: 'Suno V4 (Vokal Jernih Klasik)' },
  { id: 'V3_5', label: 'Suno V3.5 (Ringan & Hemat Kredit)' },
];

const REMASTER_PRESETS = [
  { id: 'studio_clear', label: 'Studio Clear (Seimbang & Jernih)' },
  { id: 'warm_analog', label: 'Warm Analog (Hangat & Tebal)' },
  { id: 'radio_punch', label: 'Radio Punch (Kuat & Broadcast)' },
  { id: 'bass_boost', label: 'Bass Boost (Sub Bass Nendang)' },
  { id: 'crystal_vocal', label: 'Crystal Vocal (Vokal Tajam & Bersih)' },
];

const GENRE_GROUPS: { category: string; genres: string[] }[] = [
  {
    category: 'Pop & Nusantara',
    genres: [
      'Pop',
      'Indonesian Pop',
      'Pop Ballad',
      'Indie Pop',
      'Acoustic Pop',
      'Dangdut',
      'Dangdut Koplo',
      'Campursari',
      'Keroncong',
      'Pop Melayu',
      'Sholawat Modern',
      'Qasidah Acoustic',
    ],
  },
  {
    category: 'Chill, Lo-Fi & Electronic',
    genres: [
      'Lo-Fi Hip Hop',
      'Chillhop',
      'EDM',
      'House',
      'Deep House',
      'Tropical House',
      'Synthwave',
      'Future Bass',
      'Ambient',
      'Phonk',
      'Dubstep',
      'Drum and Bass',
    ],
  },
  {
    category: 'Rock, Metal & Alternative',
    genres: [
      'Pop Rock',
      'Alternative Rock',
      'Indie Rock',
      'Soft Rock',
      'Classic Rock',
      'Punk Rock',
      'Hard Rock',
      'Heavy Metal',
      'Shoegaze',
      'Grunge',
    ],
  },
  {
    category: 'R&B, Soul, Jazz & Hip-Hop',
    genres: [
      'R&B',
      'Neo-Soul',
      'Soul',
      'Smooth Jazz',
      'Bossa Nova',
      'Blues',
      'Funk',
      'Hip-Hop',
      'Trap',
      'Rap',
    ],
  },
  {
    category: 'Acoustic, Global & Cinematic',
    genres: [
      'Acoustic Folk',
      'Fingerstyle Guitar',
      'Piano Solo',
      'Orchestral',
      'Cinematic Epic',
      'Classical',
      'Reggae',
      'Ska',
      'Country',
      'K-Pop',
      'J-Pop',
      'City Pop',
      'Gospel',
    ],
  },
];

const LYRICS_SECTION_TAGS = [
  '[Intro]',
  '[Verse 1]',
  '[Pre-Chorus]',
  '[Chorus]',
  '[Verse 2]',
  '[Bridge]',
  '[Guitar Solo]',
  '[Drop]',
  '[Outro]',
];

const formatDuration = (sec?: number) => {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '--:--';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
};

const formatJobStatusLabel = (status: string) => {
  const s = String(status || 'PENDING').toUpperCase();
  if (s === 'PENDING' || s === 'QUEUED') return 'Dalam Antrian Kie.ai...';
  if (s === 'TEXT_SUCCESS') return 'Lirik & Aransemen Siap · Merender 2 Lagu...';
  if (s === 'FIRST_SUCCESS') return 'Lagu #1 Selesai · Merender Lagu #2...';
  if (s === 'SUCCESS') return 'Selesai (2 Lagu Siap)';
  if (s.includes('FAIL') || s.includes('ERROR')) return `Gagal (${s})`;
  return `Memproses (${s})...`;
};

export const SongMakerPanel: React.FC<SongMakerPanelProps> = ({
  kieAiApiKey,
  openRouterApiKey,
  openRouterModel,
  onOpenSettings,
  onOpenQuickApiModal,
  workspaceAudioCount,
  onSendAudioToWorkspace,
  onOpenWorkspaceAudio,
  onSendAudioToMastering,
  availableWorkspaceTracks = [],
  incomingCoverAudio,
  onConsumeIncomingCover,
}) => {
  const [subTab, setSubTab] = useState<'generate' | 'cover'>('generate');

  // Shared Song / Cover Controls
  const [songType, setSongType] = useState<'vocal' | 'instrumental'>('vocal');
  const [vocalGender, setVocalGender] = useState<'m' | 'f' | ''>('f');
  const [model, setModel] = useState<string>('V6');
  const [title, setTitle] = useState<string>('');
  const [lyrics, setLyrics] = useState<string>('');
  const [preSyllabifyLyrics, setPreSyllabifyLyrics] = useState<string | null>(null);
  const [syllabifyFeedback, setSyllabifyFeedback] = useState<string>('');
  const [selectedGenres, setSelectedGenres] = useState<string[]>(['Indonesian Pop', 'Acoustic Pop']);
  const [genreSearch, setGenreSearch] = useState<string>('');
  const [customStyleDesc, setCustomStyleDesc] = useState<string>(
    'warm studio production, emotional melody, clean stereo mix, 95 BPM'
  );
  const [negativeTags, setNegativeTags] = useState<string>('');

  // Cover Source Audio State
  const coverFileInputRef = useRef<HTMLInputElement | null>(null);
  const coverAudioPreviewRef = useRef<HTMLAudioElement | null>(null);
  const [coverSource, setCoverSource] = useState<{
    localPath: string;
    filename: string;
    streamUrl: string;
    downloadUrl?: string;
    durationSec: number;
    originalLocalPath?: string;
    originalFilename?: string;
    originalStreamUrl?: string;
    originalDurationSec?: number;
    appliedSpeed?: number;
    fromAudioPrep?: boolean;
    vocalRemoved?: boolean;
  } | null>(null);
  const [isStagingCover, setIsStagingCover] = useState(false);

  // Inline Speed Edit state for Cover Source Audio (0.5x - 3.0x)
  const [isCoverSpeedOpen, setIsCoverSpeedOpen] = useState(false);
  const [coverSpeedValue, setCoverSpeedValue] = useState<number>(1.0);
  const [coverPreservePitch, setCoverPreservePitch] = useState<boolean>(true);
  const [coverSpeedFormat, setCoverSpeedFormat] = useState<'mp3' | 'wav'>('mp3');
  const [isApplyingCoverSpeed, setIsApplyingCoverSpeed] = useState(false);

  // Credits & Setup Guide
  const [creditInfo, setCreditInfo] = useState<{
    loading: boolean;
    active: boolean | null;
    credits: number | null;
    message: string;
  }>({ loading: false, active: null, credits: null, message: '' });
  const [showSetupGuide, setShowSetupGuide] = useState(!kieAiApiKey);

  // AI Lyrics Helper
  const [isGeneratingAiLyrics, setIsGeneratingAiLyrics] = useState(false);
  const [aiLyricsHint, setAiLyricsHint] = useState('');

  // Submission & History State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [actionToast, setActionToast] = useState('');

  const [jobs, setJobs] = useState<SongGenerationJob[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  // Per-track UI state (Remaster drawer, Speed Edit drawer, busy state, lyrics preview)
  const [openRemasterTrackId, setOpenRemasterTrackId] = useState<string | null>(null);
  const [remasterPreset, setRemasterPreset] = useState<string>('studio_clear');
  const [remasterFormat, setRemasterFormat] = useState<'mp3' | 'wav'>('mp3');
  const [openSpeedTrackId, setOpenSpeedTrackId] = useState<string | null>(null);
  const [trackSpeedValue, setTrackSpeedValue] = useState<number>(1.0);
  const [trackPreservePitch, setTrackPreservePitch] = useState<boolean>(true);
  const [trackSpeedFormat, setTrackSpeedFormat] = useState<'mp3' | 'wav'>('mp3');
  const [busyTrackKey, setBusyTrackKey] = useState<string | null>(null);
  const [expandedLyricsTrackId, setExpandedLyricsTrackId] = useState<string | null>(null);

  // Sync live playbackRate preview on cover source <audio> when Edit Speed drawer is open
  useEffect(() => {
    const el = coverAudioPreviewRef.current;
    if (!el) return;
    if (isCoverSpeedOpen && Math.abs((coverSource?.appliedSpeed || 1.0) - coverSpeedValue) > 0.01) {
      try {
        el.playbackRate = Math.max(0.5, Math.min(3.0, coverSpeedValue / (coverSource?.appliedSpeed || 1.0)));
      } catch {}
    } else {
      try {
        el.playbackRate = 1.0;
      } catch {}
    }
  }, [isCoverSpeedOpen, coverSpeedValue, coverSource?.appliedSpeed]);

  // Persist job history
  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(jobs.slice(0, 30)));
    } catch {}
  }, [jobs]);

  // Receive incoming audio sent from Audio & Lirik / Mastering ("Buat Cover" button)
  useEffect(() => {
    if (!incomingCoverAudio || !incomingCoverAudio.localPath) return;
    setSubTab('cover');
    setCoverSource({
      localPath: incomingCoverAudio.localPath,
      filename: incomingCoverAudio.filename,
      streamUrl: incomingCoverAudio.streamUrl,
      durationSec: incomingCoverAudio.durationSec || 0,
      originalLocalPath: incomingCoverAudio.localPath,
      originalFilename: incomingCoverAudio.filename,
      originalStreamUrl: incomingCoverAudio.streamUrl,
      originalDurationSec: incomingCoverAudio.durationSec || 0,
      appliedSpeed: 1.0,
      fromAudioPrep: true,
      vocalRemoved: incomingCoverAudio.vocalRemoved,
    });
    setCoverSpeedValue(1.0);
    setIsCoverSpeedOpen(false);
    if (!title.trim()) {
      const baseTitle = incomingCoverAudio.filename
        .replace(/\.[^/.]+$/, '')
        .replace(/_clean|_instrumental|_vocal_removed|_mastered/gi, '')
        .replace(/[_-]+/g, ' ')
        .trim()
        .slice(0, 60);
      if (baseTitle) setTitle(`${baseTitle} (Cover)`);
    }
    setFormError('');
    setActionToast('Audio sumber siap digunakan di Buat Cover!');
    setTimeout(() => setActionToast(''), 4000);
    if (onConsumeIncomingCover) {
      onConsumeIncomingCover();
    }
  }, [incomingCoverAudio, onConsumeIncomingCover]);

  // Combined style string preview
  const combinedStylePrompt = useMemo(() => {
    const parts = [...selectedGenres];
    const custom = customStyleDesc.trim();
    if (custom) parts.push(custom);
    return parts.join(', ').slice(0, 1000);
  }, [selectedGenres, customStyleDesc]);

  // Filter genres by search query
  const filteredGenreGroups = useMemo(() => {
    const q = genreSearch.trim().toLowerCase();
    if (!q) return GENRE_GROUPS;
    return GENRE_GROUPS.map((g) => ({
      ...g,
      genres: g.genres.filter((item) => item.toLowerCase().includes(q)),
    })).filter((g) => g.genres.length > 0);
  }, [genreSearch]);

  // Poll pending jobs every 4.5 seconds
  const pendingTaskIdsKey = useMemo(
    () =>
      jobs
        .filter((j) => !j.isDone && !j.isFailed)
        .map((j) => j.taskId)
        .join(','),
    [jobs]
  );

  useEffect(() => {
    if (!pendingTaskIdsKey) return;
    const taskIds = pendingTaskIdsKey.split(',').filter(Boolean);
    let cancelled = false;

    const pollOnce = async () => {
      for (const taskId of taskIds) {
        if (cancelled) return;
        try {
          const resp = await fetch('/api/song-maker/status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ taskId, kieAiApiKey }),
          });
          const data = await resp.json();
          if (!cancelled && data?.success) {
            setJobs((prev) =>
              prev.map((job) => {
                if (job.taskId !== taskId) return job;
                // Merge tracks while preserving any local cached/remastered fields
                const mergedTracks: GeneratedTrackItem[] = Array.isArray(data.tracks)
                  ? data.tracks.map((incoming: GeneratedTrackItem) => {
                      const existing = job.tracks.find((et) => et.id === incoming.id);
                      return existing
                        ? {
                            ...incoming,
                            localPath: existing.localPath,
                            localStreamUrl: existing.localStreamUrl,
                            localDownloadUrl: existing.localDownloadUrl,
                            localFilename: existing.localFilename,
                            remastered: existing.remastered,
                            editedSpeed: existing.editedSpeed,
                          }
                        : incoming;
                    })
                  : job.tracks;
                return {
                  ...job,
                  status: data.status || job.status,
                  isDone: Boolean(data.isDone),
                  isFailed: Boolean(data.isFailed),
                  errorMessage: data.errorMessage || '',
                  tracks: mergedTracks.length > 0 ? mergedTracks : job.tracks,
                };
              })
            );
          }
        } catch {
          // Ignore transient poll errors; next tick will retry
        }
      }
    };

    const timer = setInterval(pollOnce, 4500);
    pollOnce();
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [pendingTaskIdsKey, kieAiApiKey]);

  const handleCheckCredits = async () => {
    setCreditInfo({ loading: true, active: null, credits: null, message: 'Memeriksa sisa kredit Kie.ai...' });
    try {
      const resp = await fetch('/api/song-maker/credits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kieAiApiKey }),
      });
      const data = await resp.json();
      setCreditInfo({
        loading: false,
        active: Boolean(data?.active),
        credits: typeof data?.credits === 'number' ? data.credits : null,
        message: data?.message || (data?.active ? 'API Key Kie.ai Aktif' : 'API Key Kie.ai belum aktif'),
      });
    } catch (err: unknown) {
      setCreditInfo({
        loading: false,
        active: false,
        credits: null,
        message: err instanceof Error ? err.message : 'Gagal menghubungi server Kie.ai.',
      });
    }
  };

  const toggleGenre = (genre: string) => {
    setSelectedGenres((prev) =>
      prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre]
    );
  };

  const insertLyricsTag = (tag: string) => {
    setLyrics((prev) => {
      const trimmedEnd = prev.replace(/\s+$/, '');
      if (!trimmedEnd) return `${tag}\n`;
      return `${trimmedEnd}\n\n${tag}\n`;
    });
  };

  const handleSyllabifyLyrics = () => {
    if (!lyrics.trim()) {
      setSyllabifyFeedback('Tulis atau tempel lirik terlebih dahulu sebelum silabifikasi.');
      setTimeout(() => setSyllabifyFeedback(''), 3000);
      return;
    }
    const next = syllabifyLyrics(lyrics);
    if (next === lyrics) {
      setSyllabifyFeedback('Lirik sudah dalam format suku kata (tidak ada kata baru yang dipenggal).');
      setTimeout(() => setSyllabifyFeedback(''), 3500);
      return;
    }
    if (preSyllabifyLyrics === null) {
      setPreSyllabifyLyrics(lyrics);
    }
    setLyrics(next);
    setSyllabifyFeedback('Lirik berhasil disilabifikasi per suku kata! Klik "Asli" untuk membatalkan.');
    setActionToast('Lirik berhasil disilabifikasi (dipenggal per suku kata)!');
    setTimeout(() => setActionToast(''), 3000);
    setTimeout(() => setSyllabifyFeedback(''), 4000);
  };

  const handleUndoSyllabify = () => {
    if (preSyllabifyLyrics === null) return;
    setLyrics(preSyllabifyLyrics);
    setPreSyllabifyLyrics(null);
    setSyllabifyFeedback('Lirik dikembalikan ke teks asli.');
    setTimeout(() => setSyllabifyFeedback(''), 2500);
  };

  const handleStageCoverAudio = async (file: File | null) => {
    if (!file) return;
    setFormError('');
    setIsStagingCover(true);
    try {
      let localPath = '';
      const electronApi = (window as unknown as { electronAPI?: { getFilePath?: (f: File) => string } }).electronAPI;
      if (electronApi?.getFilePath) {
        try {
          localPath = electronApi.getFilePath(file) || '';
        } catch {
          localPath = '';
        }
      }
      if (!localPath && typeof (file as unknown as { path?: string }).path === 'string') {
        localPath = (file as unknown as { path?: string }).path || '';
      }

      if (!localPath) {
        const stageResp = await fetch(`/api/ffmpeg/stage-file?filename=${encodeURIComponent(file.name)}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-Filename': encodeURIComponent(file.name),
          },
          body: file,
        });
        const stageData = await stageResp.json();
        if (!stageResp.ok || !stageData?.success || !stageData?.localPath) {
          throw new Error(stageData?.error || 'Gagal menyiapkan file audio untuk cover.');
        }
        localPath = stageData.localPath;
      }

      const previewUrl = URL.createObjectURL(file);
      let durationSec = 0;
      try {
        const inspectResp = await fetch('/api/metadata/inspect-audio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ localPath }),
        });
        const inspectData = await inspectResp.json();
        if (inspectData?.audioInfo?.durationSec) {
          durationSec = inspectData.audioInfo.durationSec;
        }
      } catch {}

      setCoverSource({
        localPath,
        filename: file.name,
        streamUrl: previewUrl,
        durationSec,
        originalLocalPath: localPath,
        originalFilename: file.name,
        originalStreamUrl: previewUrl,
        originalDurationSec: durationSec,
        appliedSpeed: 1.0,
        fromAudioPrep: false,
      });
      setCoverSpeedValue(1.0);
      setIsCoverSpeedOpen(false);

      if (!title.trim()) {
        const cleanTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 60);
        if (cleanTitle) setTitle(`${cleanTitle} (Cover)`);
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Gagal membaca file audio sumber.');
    } finally {
      setIsStagingCover(false);
    }
  };

  const handleLoadWorkspaceTrackForCover = async (track: AudioTrack) => {
    setFormError('');
    setIsStagingCover(true);
    try {
      let localPath = track.localPath || '';
      const rawFilename = /\.(mp3|wav|m4a|flac|ogg|aac)$/i.test(track.name)
        ? track.name
        : `${track.name}.mp3`;

      if (!localPath) {
        let blobToStage: Blob | null = track.file || null;
        if (!blobToStage && track.url) {
          const resp = await fetch(track.url);
          if (resp.ok) blobToStage = await resp.blob();
        }
        if (!blobToStage) {
          throw new Error('File audio tidak dapat dibaca. Silakan unggah file audio langsung dari komputer.');
        }
        const stageResp = await fetch(`/api/ffmpeg/stage-file?filename=${encodeURIComponent(rawFilename)}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-Filename': encodeURIComponent(rawFilename),
          },
          body: blobToStage,
        });
        const stageData = await stageResp.json();
        if (!stageResp.ok || !stageData?.success || !stageData?.localPath) {
          throw new Error(stageData?.error || 'Gagal menyiapkan lagu dari Mastering/Workspace.');
        }
        localPath = stageData.localPath;
      }

      setCoverSource({
        localPath,
        filename: rawFilename,
        streamUrl: track.url,
        durationSec: track.duration || 0,
        originalLocalPath: localPath,
        originalFilename: rawFilename,
        originalStreamUrl: track.url,
        originalDurationSec: track.duration || 0,
        appliedSpeed: 1.0,
        fromAudioPrep: false,
      });
      setCoverSpeedValue(1.0);
      setIsCoverSpeedOpen(false);
      if (!title.trim()) {
        setTitle(`${track.name.replace(/\.[^/.]+$/, '')} (Cover)`.slice(0, 80));
      }
      setActionToast(`Lagu "${track.name}" dimuat sebagai sumber Buat Cover!`);
      setTimeout(() => setActionToast(''), 3200);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Gagal memuat lagu dari Workspace/Mastering.');
    } finally {
      setIsStagingCover(false);
    }
  };

  const handleApplyCoverSpeed = async () => {
    if (!coverSource) return;
    setFormError('');
    setIsApplyingCoverSpeed(true);
    try {
      const sourcePath = coverSource.originalLocalPath || coverSource.localPath;
      const sourceName = coverSource.originalFilename || coverSource.filename;
      const resp = await fetch('/api/song-maker/edit-speed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          localPath: sourcePath,
          originalFilename: sourceName,
          speed: coverSpeedValue,
          preservePitch: coverPreservePitch,
          outputFormat: coverSpeedFormat,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success || !data?.localPath) {
        throw new Error(data?.error || 'Gagal mengubah kecepatan lagu sumber.');
      }

      setCoverSource((prev) =>
        prev
          ? {
              ...prev,
              localPath: data.localPath,
              filename: data.outputFilename,
              streamUrl: data.streamUrl,
              downloadUrl: data.downloadUrl,
              durationSec: data.durationSec || prev.durationSec,
              appliedSpeed: data.speed || coverSpeedValue,
            }
          : prev
      );
      setActionToast(`Kecepatan audio sumber diubah menjadi ${Number(data.speed || coverSpeedValue).toFixed(2)}x!`);
      setTimeout(() => setActionToast(''), 3500);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Gagal memproses kecepatan lagu.');
    } finally {
      setIsApplyingCoverSpeed(false);
    }
  };

  const handleResetCoverSpeed = () => {
    if (!coverSource || !coverSource.originalLocalPath) return;
    setCoverSource((prev) =>
      prev
        ? {
            ...prev,
            localPath: prev.originalLocalPath || prev.localPath,
            filename: prev.originalFilename || prev.filename,
            streamUrl: prev.originalStreamUrl || prev.streamUrl,
            downloadUrl: undefined,
            durationSec: prev.originalDurationSec ?? prev.durationSec,
            appliedSpeed: 1.0,
          }
        : prev
    );
    setCoverSpeedValue(1.0);
    setActionToast('Kecepatan audio sumber dikembalikan ke 1.00x (Asli).');
    setTimeout(() => setActionToast(''), 2800);
  };

  const handleQuickAiLyrics = async () => {
    setFormError('');
    setIsGeneratingAiLyrics(true);
    try {
      const resp = await fetch('/api/studio/generate-original-lyrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          theme: aiLyricsHint.trim() || title.trim() || 'Cerita hangat tentang harapan baru dan perjalanan hidup',
          genre: selectedGenres.join(', ') || 'Pop',
          mood: customStyleDesc.trim() || 'Emosional, hangat, catchy',
          language: 'Bahasa Indonesia',
          structure: 'Intro - Verse 1 - Pre-Chorus - Chorus - Verse 2 - Bridge - Chorus - Outro',
          vocalStyle: vocalGender === 'm' ? 'Male Vocal' : vocalGender === 'f' ? 'Female Vocal' : 'Balanced Vocal',
          openRouterApiKey,
          openRouterModel,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success || !data?.data?.lyrics) {
        throw new Error(data?.error || 'Gagal membuat lirik otomatis.');
      }
      if (!title.trim() && data.data.title) {
        setTitle(String(data.data.title).slice(0, 80));
      }
      setLyrics(String(data.data.lyrics));
      setSongType('vocal');
      setActionToast('Lirik orisinal berhasil dibuat!');
      setTimeout(() => setActionToast(''), 3000);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Gagal membuat lirik AI.');
    } finally {
      setIsGeneratingAiLyrics(false);
    }
  };

  const handleSubmitGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanTitle = title.trim();
    const isInstrumental = songType === 'instrumental';
    if (!cleanTitle) {
      setFormError('Judul lagu wajib diisi terlebih dahulu.');
      return;
    }
    if (!combinedStylePrompt) {
      setFormError('Pilih minimal 1 genre atau tulis deskripsi musik terlebih dahulu.');
      return;
    }
    if (subTab === 'generate' && !isInstrumental && !lyrics.trim()) {
      setFormError('Untuk tipe Vocal, isi lirik lagu terlebih dahulu (atau ganti ke tipe Instrumental).');
      return;
    }
    if (subTab === 'cover' && !coverSource?.localPath) {
      setFormError('Untuk Buat Cover, unggah file audio sumber terlebih dahulu (atau kirim dari menu Overstem / Mastering).');
      return;
    }

    setIsSubmitting(true);
    try {
      const endpoint = subTab === 'cover' ? '/api/song-maker/cover' : '/api/song-maker/generate';
      const payload: Record<string, unknown> = {
        kieAiApiKey,
        title: cleanTitle,
        lyrics: isInstrumental ? '' : lyrics.trim(),
        style: combinedStylePrompt,
        instrumental: isInstrumental,
        vocalGender: isInstrumental ? '' : vocalGender,
        model,
        negativeTags: negativeTags.trim(),
      };
      if (subTab === 'cover' && coverSource) {
        payload.localPath = coverSource.localPath;
        payload.originalFilename = coverSource.filename;
      }

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success || !data?.taskId) {
        throw new Error(data?.error || 'Permintaan generate gagal. Periksa API Key & sisa kredit Kie.ai Anda.');
      }

      const newJob: SongGenerationJob = {
        taskId: String(data.taskId),
        mode: subTab,
        title: cleanTitle,
        style: combinedStylePrompt,
        instrumental: isInstrumental,
        vocalGender: isInstrumental ? '' : vocalGender,
        model: data.model || model,
        sourceFilename: subTab === 'cover' ? coverSource?.filename : undefined,
        status: 'PENDING',
        isDone: false,
        isFailed: false,
        createdAt: Date.now(),
        tracks: [],
      };
      setJobs((prev) => [newJob, ...prev].slice(0, 30));
      setActionToast(
        subTab === 'cover'
          ? 'Permintaan Buat Cover dikirim! AI sedang meracik 2 versi aransemen cover...'
          : 'Permintaan Buat Lagu dikirim! AI sedang membuat 2 lagu untuk Anda...'
      );
      setTimeout(() => setActionToast(''), 4500);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Gagal memulai proses generate lagu.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Ensure a generated track is cached locally on disk so it can be downloaded, remastered, or sent to Mastering/Workspace/Cover
  const ensureTrackLocal = async (
    jobTaskId: string,
    track: GeneratedTrackItem
  ): Promise<{ localPath: string; outputFilename: string; streamUrl: string; downloadUrl: string; durationSec: number }> => {
    if (track.localPath && track.localStreamUrl && track.localDownloadUrl) {
      return {
        localPath: track.localPath,
        outputFilename: track.localFilename || `${track.title}.mp3`,
        streamUrl: track.localStreamUrl,
        downloadUrl: track.localDownloadUrl,
        durationSec: track.duration || 0,
      };
    }

    const resp = await fetch('/api/song-maker/download-local', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioUrl: track.audioUrl || track.streamAudioUrl,
        title: track.title,
        trackId: track.id,
      }),
    });
    const data = await resp.json();
    if (!resp.ok || !data?.success || !data?.localPath) {
      throw new Error(data?.error || 'Gagal mengunduh audio ke penyimpanan lokal.');
    }

    setJobs((prev) =>
      prev.map((job) => {
        if (job.taskId !== jobTaskId) return job;
        return {
          ...job,
          tracks: job.tracks.map((t) =>
            t.id === track.id
              ? {
                  ...t,
                  localPath: data.localPath,
                  localStreamUrl: data.streamUrl,
                  localDownloadUrl: data.downloadUrl,
                  localFilename: data.outputFilename,
                  duration: data.durationSec || t.duration,
                }
              : t
          ),
        };
      })
    );

    return {
      localPath: data.localPath,
      outputFilename: data.outputFilename,
      streamUrl: data.streamUrl,
      downloadUrl: data.downloadUrl,
      durationSec: data.durationSec || track.duration || 0,
    };
  };

  const triggerVerifiedBlobDownload = async (downloadUrl: string, filename: string, fmt = 'mp3') => {
    const resp = await fetch(downloadUrl);
    if (!resp.ok) throw new Error(`Gagal mengunduh file audio (HTTP ${resp.status}).`);
    const buf = await resp.arrayBuffer();
    if (!buf || buf.byteLength < 512) throw new Error('File audio kosong atau belum tersedia.');
    const mime = fmt === 'wav' ? 'audio/wav' : 'audio/mpeg';
    const blobUrl = URL.createObjectURL(new Blob([buf], { type: mime }));
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
  };

  const handleDownloadTrack = async (jobTaskId: string, track: GeneratedTrackItem, useRemaster = false) => {
    const key = `${track.id}_${useRemaster ? 'dl_rm' : 'dl'}`;
    setBusyTrackKey(key);
    setFormError('');
    try {
      if (useRemaster && track.remastered) {
        await triggerVerifiedBlobDownload(
          track.remastered.downloadUrl,
          track.remastered.outputFilename,
          track.remastered.format
        );
      } else {
        const local = await ensureTrackLocal(jobTaskId, track);
        await triggerVerifiedBlobDownload(local.downloadUrl, local.outputFilename, 'mp3');
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Gagal mengunduh lagu.');
    } finally {
      setBusyTrackKey(null);
    }
  };

  const handleRemasterTrack = async (jobTaskId: string, track: GeneratedTrackItem) => {
    const key = `${track.id}_remaster`;
    setBusyTrackKey(key);
    setFormError('');
    try {
      const local = await ensureTrackLocal(jobTaskId, track);
      const resp = await fetch('/api/song-maker/remaster', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          localPath: local.localPath,
          originalFilename: local.outputFilename,
          preset: remasterPreset,
          outputFormat: remasterFormat,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || 'Gagal melakukan remastering lagu.');
      }

      setJobs((prev) =>
        prev.map((job) => {
          if (job.taskId !== jobTaskId) return job;
          return {
            ...job,
            tracks: job.tracks.map((t) =>
              t.id === track.id
                ? {
                    ...t,
                    remastered: {
                      localPath: data.localPath,
                      outputFilename: data.outputFilename,
                      streamUrl: data.streamUrl,
                      downloadUrl: data.downloadUrl,
                      preset: data.preset || remasterPreset,
                      format: data.format || remasterFormat,
                      durationSec: data.durationSec || t.duration || 0,
                    },
                  }
                : t
            ),
          };
        })
      );
      setActionToast(`Remastering "${track.title}" selesai!`);
      setTimeout(() => setActionToast(''), 3500);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Gagal remastering audio.');
    } finally {
      setBusyTrackKey(null);
    }
  };

  const handleEditTrackSpeed = async (jobTaskId: string, track: GeneratedTrackItem) => {
    const key = `${track.id}_speed`;
    setBusyTrackKey(key);
    setFormError('');
    try {
      const local = await ensureTrackLocal(jobTaskId, track);
      const resp = await fetch('/api/song-maker/edit-speed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          localPath: local.localPath,
          originalFilename: local.outputFilename,
          speed: trackSpeedValue,
          preservePitch: trackPreservePitch,
          outputFormat: trackSpeedFormat,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || 'Gagal mengubah kecepatan lagu.');
      }

      setJobs((prev) =>
        prev.map((job) => {
          if (job.taskId !== jobTaskId) return job;
          return {
            ...job,
            tracks: job.tracks.map((t) =>
              t.id === track.id
                ? {
                    ...t,
                    editedSpeed: {
                      localPath: data.localPath,
                      outputFilename: data.outputFilename,
                      streamUrl: data.streamUrl,
                      downloadUrl: data.downloadUrl,
                      speed: data.speed || trackSpeedValue,
                      preservePitch: Boolean(data.preservePitch),
                      format: data.format || trackSpeedFormat,
                      durationSec: data.durationSec || t.duration || 0,
                    },
                  }
                : t
            ),
          };
        })
      );
      setActionToast(`Edit kecepatan "${track.title}" (${Number(data.speed || trackSpeedValue).toFixed(2)}x) selesai!`);
      setTimeout(() => setActionToast(''), 3500);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Gagal mengubah kecepatan audio.');
    } finally {
      setBusyTrackKey(null);
    }
  };

  const handleDownloadEditedSpeedTrack = async (track: GeneratedTrackItem) => {
    if (!track.editedSpeed) return;
    const key = `${track.id}_dl_spd`;
    setBusyTrackKey(key);
    setFormError('');
    try {
      await triggerVerifiedBlobDownload(
        track.editedSpeed.downloadUrl,
        track.editedSpeed.outputFilename,
        track.editedSpeed.format
      );
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Gagal mengunduh hasil edit kecepatan.');
    } finally {
      setBusyTrackKey(null);
    }
  };

  const handleSendTrackToEditor = async (
    jobTaskId: string,
    track: GeneratedTrackItem,
    target: 'mastering' | 'workspace' | 'cover',
    variant: 'original' | 'remaster' | 'speed' = 'original'
  ) => {
    const key = `${track.id}_${target}_${variant}`;
    setBusyTrackKey(key);
    setFormError('');
    try {
      let localPath = '';
      let streamUrl = '';
      let filename = '';
      let durationSec = track.duration || 0;

      if (variant === 'remaster' && track.remastered) {
        localPath = track.remastered.localPath;
        streamUrl = track.remastered.streamUrl;
        filename = track.remastered.outputFilename;
        durationSec = track.remastered.durationSec || durationSec;
      } else if (variant === 'speed' && track.editedSpeed) {
        localPath = track.editedSpeed.localPath;
        streamUrl = track.editedSpeed.streamUrl;
        filename = track.editedSpeed.outputFilename;
        durationSec = track.editedSpeed.durationSec || durationSec;
      } else {
        const local = await ensureTrackLocal(jobTaskId, track);
        localPath = local.localPath;
        streamUrl = local.streamUrl;
        filename = local.outputFilename;
        durationSec = local.durationSec || durationSec;
      }

      if (target === 'cover') {
        setSubTab('cover');
        setCoverSource({
          localPath,
          filename,
          streamUrl,
          durationSec,
          originalLocalPath: localPath,
          originalFilename: filename,
          originalStreamUrl: streamUrl,
          originalDurationSec: durationSec,
          appliedSpeed: 1.0,
          fromAudioPrep: false,
        });
        setCoverSpeedValue(1.0);
        setIsCoverSpeedOpen(false);
        setTitle(`${track.title} (Remix Cover)`.slice(0, 80));
        setActionToast(`"${track.title}" dimuat sebagai lagu sumber di Buat Cover!`);
        setTimeout(() => setActionToast(''), 3500);
        return;
      }

      const suffix =
        variant === 'remaster'
          ? ' [Remaster]'
          : variant === 'speed' && track.editedSpeed
          ? ` [${track.editedSpeed.speed}x]`
          : '';
      const audioTrack: AudioTrack = {
        id: `songai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: `${track.title}${suffix}`,
        url: streamUrl,
        localPath,
        duration: durationSec,
        volume: 1.0,
        isMuted: false,
        order: workspaceAudioCount,
      };

      if (target === 'mastering') {
        onSendAudioToMastering(audioTrack);
      } else {
        onSendAudioToWorkspace(audioTrack);
        onOpenWorkspaceAudio();
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Gagal memuat lagu ke editor.');
    } finally {
      setBusyTrackKey(null);
    }
  };

  const activeJobCount = jobs.filter((j) => !j.isDone && !j.isFailed).length;

  return (
    <div className="max-w-[1660px] mx-auto px-3.5 sm:px-5 py-3 space-y-4">
      {/* Top Studio Header Bar */}
      <div className="bg-neutral-900/95 border border-neutral-800 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-gradient-to-br from-rose-500/25 to-orange-500/20 border border-rose-500/35 text-rose-300 shrink-0">
            <Music className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                AI Song Studio — Buat Lagu &amp; Buat Cover
              </h1>
              <span className="px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/35 text-[10px] font-bold text-rose-300">
                2 Lagu per Generate
              </span>
            </div>
            <p className="text-xs text-neutral-400 mt-0.5">
              Buat lagu baru dari lirik &amp; multi-genre atau aransemen ulang (Cover) lagu Anda seperti Suno, lengkap dengan Remastering &amp; Edit Mastering 10-Band EQ.
            </p>
          </div>
        </div>

        {/* Mode Switcher + Kie.ai Key & Credits */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 bg-neutral-950 border border-neutral-800 rounded-xl">
            <button
              type="button"
              onClick={() => setSubTab('generate')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                subTab === 'generate'
                  ? 'bg-gradient-to-r from-rose-500 to-orange-500 text-white shadow-md shadow-rose-500/25'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Buat Lagu</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('cover')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                subTab === 'cover'
                  ? 'bg-gradient-to-r from-fuchsia-500 to-rose-500 text-white shadow-md shadow-fuchsia-500/25'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Disc3 className="w-3.5 h-3.5" />
              <span>Buat Cover</span>
              {coverSource && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" title="Audio sumber siap" />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={handleCheckCredits}
            disabled={creditInfo.loading}
            className="px-3 py-2 rounded-xl bg-neutral-950 hover:bg-neutral-800 border border-neutral-700 text-xs font-semibold text-neutral-200 flex items-center gap-1.5 transition-colors disabled:opacity-60"
            title="Cek status API Key & sisa kredit Kie.ai"
          >
            {creditInfo.loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-400" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
            )}
            <span>
              {creditInfo.credits !== null ? `Kredit: ${creditInfo.credits}` : 'Cek Kredit'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenQuickApiModal || onOpenSettings}
            className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors ${
              parseApiKeyList(kieAiApiKey).length > 0
                ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/20'
                : 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25 animate-pulse'
            }`}
            title="Tambahkan 1 atau banyak API Key Kie.ai (dan OpenRouter untuk Bantu Lirik AI) — otomatis masuk ke Pengaturan"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>
              {(() => {
                const kieCount = parseApiKeyList(kieAiApiKey).length;
                return kieCount > 0
                  ? `Tambahkan API Key (${kieCount} Kie.ai${kieCount > 1 ? ' · Rotasi' : ''})`
                  : 'Tambahkan API Key Kie.ai';
              })()}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowSetupGuide((p) => !p)}
            className="px-2.5 py-2 rounded-xl bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-xs font-semibold text-neutral-300 flex items-center gap-1 transition-colors"
            title="Panduan persiapan API Key gratis Kie.ai"
          >
            <Info className="w-3.5 h-3.5 text-sky-400" />
            <span className="hidden sm:inline">Panduan</span>
          </button>
        </div>
      </div>

      {/* Credit check feedback banner */}
      {creditInfo.message && (
        <div
          className={`px-3.5 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            creditInfo.active
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
              : 'bg-amber-500/10 border-amber-500/35 text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {creditInfo.active ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span>{creditInfo.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setCreditInfo((p) => ({ ...p, message: '' }))}
            className="text-neutral-400 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Collapsible Setup Guide */}
      {showSetupGuide && (
        <div className="bg-neutral-900/90 border border-sky-500/30 rounded-2xl p-4 text-xs space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-sky-300">
              <Info className="w-4 h-4 shrink-0" />
              <span>Apa saja yang perlu disiapkan? (Gratis Mulai Coba via Kie.ai Suno API)</span>
            </div>
            <button
              type="button"
              onClick={() => setShowSetupGuide(false)}
              className="text-neutral-400 hover:text-white p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <ol className="list-decimal list-inside space-y-1.5 text-neutral-300 leading-relaxed">
            <li>
              Daftar akun gratis di{' '}
              <a
                href="https://kie.ai/api-key"
                target="_blank"
                rel="noreferrer"
                className="text-rose-300 hover:text-rose-200 underline font-semibold inline-flex items-center gap-0.5"
              >
                kie.ai/api-key <ExternalLink className="w-3 h-3" />
              </a>{' '}
              — pengguna baru mendapat <strong>kredit gratis</strong> untuk mencoba engine Suno (V3.5, V4, V4.5, V4.5+, V5, V5.5, V6).
            </li>
            <li>
              Salin API Key dari dashboard Kie.ai, lalu klik tombol <strong>Atur Kie.ai Key</strong> (atau menu{' '}
              <strong>Pengaturan</strong>) &rarr; tempel API Key &rarr; klik <strong>Cek</strong> &rarr; <strong>Simpan Pengaturan</strong>.
            </li>
            <li>
              Setiap 1x klik <strong>Generate</strong> otomatis menghasilkan <strong>2 lagu berbeda</strong>. Untuk{' '}
              <strong>Buat Cover</strong>, Anda bisa unggah audio langsung atau kirim hasil bersihkan metadata / remove lirik dari menu <strong>Audio &amp; Lirik</strong>.
            </li>
            <li>
              Semua lagu hasil generate bisa langsung di-<strong>Remaster</strong> (Studio Clear / Warm Analog / Radio Punch / Bass Boost / Crystal Vocal) dan di-<strong>Edit di Mastering (EQ 10-Band)</strong> atau <strong>Workspace</strong> tanpa biaya kredit tambahan.
            </li>
          </ol>
        </div>
      )}

      {/* Action Toast */}
      {actionToast && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{actionToast}</span>
        </div>
      )}

      {/* Main 2-Column Studio Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* ============================================================ */}
        {/* LEFT COLUMN (5 COLS): CREATION / COVER FORM                  */}
        {/* ============================================================ */}
        <form
          onSubmit={handleSubmitGenerate}
          className="xl:col-span-5 bg-neutral-900/95 border border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-4"
        >
          {/* Cover Audio Source Box (only in Buat Cover mode) */}
          {subTab === 'cover' && (
            <div className="p-3.5 rounded-xl bg-fuchsia-950/20 border border-fuchsia-500/35 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-fuchsia-200 flex items-center gap-1.5">
                  <Upload className="w-4 h-4 text-fuchsia-400" />
                  Audio Sumber untuk Dicover / Aransemen Ulang
                </span>
                {coverSource && (
                  <button
                    type="button"
                    onClick={() => setCoverSource(null)}
                    className="text-[11px] text-neutral-400 hover:text-red-300 flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" /> Ganti File
                  </button>
                )}
              </div>

              {!coverSource ? (
                <div className="space-y-2.5">
                  <div
                    onClick={() => coverFileInputRef.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const file = e.dataTransfer.files?.[0];
                      if (file) handleStageCoverAudio(file);
                    }}
                    className="border-2 border-dashed border-fuchsia-500/40 hover:border-fuchsia-400 rounded-xl p-5 text-center cursor-pointer bg-neutral-950/70 transition-colors"
                  >
                    <input
                      ref={coverFileInputRef}
                      type="file"
                      accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg,.aac"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        handleStageCoverAudio(f);
                        e.target.value = '';
                      }}
                    />
                    {isStagingCover ? (
                      <div className="flex flex-col items-center gap-2 text-fuchsia-300 text-xs">
                        <Loader2 className="w-6 h-6 animate-spin" />
                        <span>Menyiapkan file audio sumber...</span>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-1.5">
                        <Upload className="w-6 h-6 text-fuchsia-400" />
                        <span className="text-xs font-bold text-white">
                          Klik atau Seret Lagu Langsung ke Sini (MP3, WAV, M4A, FLAC)
                        </span>
                        <span className="text-[11px] text-neutral-400">
                          Unggah langsung dari perangkat Anda, atau kirim dari menu <strong>Audio &amp; Lirik</strong> / <strong>Mastering</strong>.
                        </span>
                      </div>
                    )}
                  </div>

                  {availableWorkspaceTracks.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-neutral-950/80 border border-neutral-800 space-y-1.5">
                      <div className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
                        Atau Pilih Cepat dari Daftar Audio Mastering / Workspace:
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                        {availableWorkspaceTracks.map((tr) => (
                          <button
                            key={tr.id}
                            type="button"
                            disabled={isStagingCover}
                            onClick={() => handleLoadWorkspaceTrackForCover(tr)}
                            className="px-2 py-1 rounded-lg bg-neutral-900 hover:bg-fuchsia-500/20 border border-neutral-700 hover:border-fuchsia-500/50 text-[11px] text-neutral-200 hover:text-fuchsia-200 font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                          >
                            <Music className="w-3 h-3 text-fuchsia-400 shrink-0" />
                            <span className="truncate max-w-[180px]">{tr.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate" title={coverSource.filename}>
                        {coverSource.filename}
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap mt-1">
                        {coverSource.durationSec > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-neutral-800 text-[10px] font-mono text-neutral-300">
                            {formatDuration(coverSource.durationSec)}
                          </span>
                        )}
                        {coverSource.appliedSpeed && Math.abs(coverSource.appliedSpeed - 1.0) > 0.01 && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-[10px] font-mono font-bold text-sky-300">
                            Kecepatan: {coverSource.appliedSpeed.toFixed(2)}x
                          </span>
                        )}
                        {coverSource.fromAudioPrep && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-bold text-emerald-300">
                            Dari Audio &amp; Lirik / Mastering
                          </span>
                        )}
                        {coverSource.vocalRemoved && (
                          <span className="px-1.5 py-0.5 rounded bg-fuchsia-500/15 border border-fuchsia-500/35 text-[10px] font-bold text-fuchsia-300">
                            Lirik Removed
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Tombol Edit Kecepatan Lagu Sumber */}
                    <button
                      type="button"
                      onClick={() => setIsCoverSpeedOpen((p) => !p)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 shrink-0 transition-colors ${
                        isCoverSpeedOpen
                          ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                          : 'bg-sky-500/10 hover:bg-sky-500/20 border-sky-500/35 text-sky-300'
                      }`}
                      title="Edit kecepatan lagu sumber (0.5x – 3.0x)"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  </div>

                  {coverSource.streamUrl && (
                    <audio
                      ref={coverAudioPreviewRef}
                      controls
                      src={coverSource.streamUrl}
                      className="w-full h-8"
                    />
                  )}

                  {/* Inline Edit Kecepatan Lagu Sumber (0.5x – 3.0x) */}
                  {isCoverSpeedOpen && (
                    <div className="p-3 rounded-xl bg-sky-950/25 border border-sky-500/35 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-sky-200 flex items-center gap-1.5">
                          <Gauge className="w-3.5 h-3.5 text-sky-400" />
                          <span>Edit Kecepatan Lagu (0.50x – 3.00x)</span>
                        </span>
                        <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-500/40 text-xs font-mono font-extrabold text-sky-200">
                          {coverSpeedValue.toFixed(2)}x
                        </span>
                      </div>

                      <input
                        type="range"
                        min={0.5}
                        max={3.0}
                        step={0.05}
                        value={coverSpeedValue}
                        onChange={(e) => setCoverSpeedValue(parseFloat(e.target.value))}
                        className="w-full accent-sky-400 cursor-pointer"
                      />

                      <div className="flex flex-wrap gap-1">
                        {[0.5, 0.75, 0.9, 1.0, 1.15, 1.25, 1.5, 2.0, 2.5, 3.0].map((presetSpd) => (
                          <button
                            key={presetSpd}
                            type="button"
                            onClick={() => setCoverSpeedValue(presetSpd)}
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border transition-colors ${
                              Math.abs(coverSpeedValue - presetSpd) < 0.01
                                ? 'bg-sky-500 text-neutral-950 border-sky-300'
                                : 'bg-neutral-900 text-neutral-300 border-neutral-700 hover:border-sky-400'
                            }`}
                          >
                            {presetSpd}x
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <label className="flex items-center gap-1.5 text-[11px] text-neutral-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={coverPreservePitch}
                            onChange={(e) => setCoverPreservePitch(e.target.checked)}
                            className="accent-sky-400"
                          />
                          <span>Pertahankan Nada (Pitch Natural)</span>
                        </label>

                        <select
                          value={coverSpeedFormat}
                          onChange={(e) => setCoverSpeedFormat(e.target.value as 'mp3' | 'wav')}
                          className="px-2 py-1 bg-neutral-950 border border-neutral-700 rounded-lg text-[11px] text-white"
                        >
                          <option value="mp3">MP3 320k</option>
                          <option value="wav">WAV 16-bit</option>
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          disabled={isApplyingCoverSpeed}
                          onClick={handleApplyCoverSpeed}
                          className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-neutral-950 font-extrabold text-[11px] flex items-center gap-1.5 transition-colors"
                        >
                          {isApplyingCoverSpeed ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Memproses Kecepatan...</span>
                            </>
                          ) : (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Terapkan Kecepatan ({coverSpeedValue.toFixed(2)}x)</span>
                            </>
                          )}
                        </button>

                        {coverSource.downloadUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              triggerVerifiedBlobDownload(
                                coverSource.downloadUrl!,
                                coverSource.filename,
                                coverSpeedFormat
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-bold text-[11px] flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" />
                            <span>Download</span>
                          </button>
                        )}

                        {coverSource.appliedSpeed && Math.abs(coverSource.appliedSpeed - 1.0) > 0.01 && (
                          <button
                            type="button"
                            onClick={handleResetCoverSpeed}
                            className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold text-[11px] flex items-center gap-1"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset Asli</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Row 1: Tipe Lagu (Vocal / Instrumental) & Vocal Gender */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-neutral-300">Tipe Lagu</label>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-neutral-950 border border-neutral-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => setSongType('vocal')}
                  className={`py-2 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                    songType === 'vocal'
                      ? 'bg-rose-500/20 text-rose-200 border border-rose-500/50'
                      : 'text-neutral-400 hover:text-white border border-transparent'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>Vocal</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSongType('instrumental')}
                  className={`py-2 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                    songType === 'instrumental'
                      ? 'bg-amber-500/20 text-amber-200 border border-amber-500/50'
                      : 'text-neutral-400 hover:text-white border border-transparent'
                  }`}
                >
                  <Piano className="w-3.5 h-3.5" />
                  <span>Instrumental</span>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-neutral-300">
                Vocal Gender {songType === 'instrumental' && <span className="text-neutral-500">(Off)</span>}
              </label>
              <div
                className={`grid grid-cols-3 gap-1 p-1 bg-neutral-950 border border-neutral-800 rounded-xl ${
                  songType === 'instrumental' ? 'opacity-40 pointer-events-none' : ''
                }`}
              >
                {[
                  { id: 'm' as const, label: 'Male' },
                  { id: 'f' as const, label: 'Female' },
                  { id: '' as const, label: 'Auto' },
                ].map((opt) => (
                  <button
                    key={opt.id || 'auto'}
                    type="button"
                    onClick={() => setVocalGender(opt.id)}
                    className={`py-2 px-2 rounded-lg text-xs font-bold transition-all ${
                      vocalGender === opt.id
                        ? 'bg-sky-500/20 text-sky-200 border border-sky-500/50'
                        : 'text-neutral-400 hover:text-white border border-transparent'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Row 2: Title & Model */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-7 space-y-1.5">
              <label className="text-[11px] font-bold text-neutral-300 flex items-center justify-between">
                <span>Judul Lagu (Title)</span>
                <span className="text-[10px] font-mono text-neutral-500">{title.length}/80</span>
              </label>
              <input
                type="text"
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Senja di Ujung Kota"
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-700 focus:border-rose-500 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-5 space-y-1.5">
              <label className="text-[11px] font-bold text-neutral-300">Model Engine</label>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full px-2.5 py-2 bg-neutral-950 border border-neutral-700 focus:border-rose-500 rounded-xl text-xs text-neutral-100 focus:outline-none"
              >
                {SUNO_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Row 3: Lyrics Input (when Vocal) */}
          {songType === 'vocal' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-[11px] font-bold text-neutral-300 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-rose-400" />
                  <span>
                    Lirik Lagu {subTab === 'cover' ? '(Opsional — kosongkan untuk ikuti melodi asli)' : '(Wajib untuk Vocal)'}
                  </span>
                </label>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {preSyllabifyLyrics !== null && (
                    <button
                      type="button"
                      onClick={handleUndoSyllabify}
                      className="px-2 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-600 text-neutral-200 text-[10px] font-bold flex items-center gap-1 transition-colors"
                      title="Kembalikan lirik sebelum disilabifikasi"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Asli</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!lyrics.trim()}
                    onClick={handleSyllabifyLyrics}
                    className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-violet-500 to-fuchsia-500 hover:from-violet-400 hover:to-fuchsia-400 disabled:opacity-40 text-white text-[11px] font-extrabold flex items-center gap-1 shadow-sm shadow-fuchsia-500/25 transition-all"
                    title="Penggal setiap suku kata pada lirik (contoh: cinta → cin-ta, rindu → rin-du, ketika → ke-ti-ka)"
                  >
                    <Scissors className="w-3 h-3" />
                    <span>Silabifikasi</span>
                  </button>
                  <span className="text-[10px] font-mono text-neutral-500">{lyrics.length}/5000</span>
                  {lyrics && (
                    <button
                      type="button"
                      onClick={() => {
                        setLyrics('');
                        setPreSyllabifyLyrics(null);
                        setSyllabifyFeedback('');
                      }}
                      className="text-[10px] text-neutral-400 hover:text-red-300 px-1.5 py-0.5 rounded bg-neutral-800"
                    >
                      Hapus
                    </button>
                  )}
                </div>
              </div>

              {syllabifyFeedback && (
                <div className="px-2.5 py-1.5 rounded-lg bg-violet-500/15 border border-violet-500/35 text-violet-200 text-[11px] font-medium flex items-center gap-1.5">
                  <Scissors className="w-3 h-3 text-fuchsia-300 shrink-0" />
                  <span>{syllabifyFeedback}</span>
                </div>
              )}

              {/* Quick Section Tags */}
              <div className="flex flex-wrap gap-1">
                {LYRICS_SECTION_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => insertLyricsTag(tag)}
                    className="px-2 py-0.5 rounded-md bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-[10px] font-mono text-neutral-300 hover:text-rose-300 transition-colors"
                  >
                    +{tag}
                  </button>
                ))}
              </div>

              <textarea
                rows={6}
                maxLength={5000}
                value={lyrics}
                onChange={(e) => {
                  setLyrics(e.target.value);
                  if (preSyllabifyLyrics !== null) setPreSyllabifyLyrics(null);
                  if (syllabifyFeedback) setSyllabifyFeedback('');
                }}
                placeholder={'[Verse 1]\nLangit senja perlahan meredup di jendela...\n\n[Chorus]\nLangkah baru menanti di ujung malam...'}
                className="w-full px-3 py-2.5 bg-neutral-950 border border-neutral-700 focus:border-rose-500 rounded-xl text-xs text-white placeholder-neutral-600 focus:outline-none leading-relaxed font-sans"
              />

              {/* Quick AI Lyrics Assistant Row */}
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={aiLyricsHint}
                  onChange={(e) => setAiLyricsHint(e.target.value)}
                  placeholder="Tema singkat untuk bantu tulis lirik AI (opsional)..."
                  className="flex-1 min-w-0 px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 focus:border-indigo-500 rounded-lg text-[11px] text-neutral-200 placeholder-neutral-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={isGeneratingAiLyrics}
                  onClick={handleQuickAiLyrics}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/35 text-indigo-200 text-[11px] font-bold flex items-center gap-1 shrink-0 transition-colors disabled:opacity-50"
                >
                  {isGeneratingAiLyrics ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5" />
                  )}
                  <span>Bantu Lirik AI</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-center gap-2">
              <Piano className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Mode <strong>Instrumental</strong> aktif — AI akan membuat musik murni tanpa vokal sesuai genre &amp; deskripsi musik di bawah.
              </span>
            </div>
          )}

          {/* Row 4: Multi-Select Genre Picker (> 1 Genre) */}
          <div className="space-y-2.5 pt-1 border-t border-neutral-800">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-[11px] font-bold text-neutral-200">
                Pilih Genre Musik <span className="text-rose-400">(Bisa pilih lebih dari 1 genre)</span>
              </label>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono text-neutral-400">
                  {selectedGenres.length} dipilih
                </span>
                {selectedGenres.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedGenres([])}
                    className="text-[10px] text-neutral-400 hover:text-red-300 underline"
                  >
                    Reset Genre
                  </button>
                )}
              </div>
            </div>

            {/* Selected Genre Summary Chips */}
            {selectedGenres.length > 0 && (
              <div className="flex flex-wrap gap-1.5 p-2 rounded-xl bg-neutral-950 border border-rose-500/30">
                {selectedGenres.map((g) => (
                  <button
                    key={`sel_${g}`}
                    type="button"
                    onClick={() => toggleGenre(g)}
                    className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/45 text-rose-200 text-[11px] font-bold flex items-center gap-1 hover:bg-rose-500/30 transition-colors"
                  >
                    <span>{g}</span>
                    <X className="w-3 h-3" />
                  </button>
                ))}
              </div>
            )}

            {/* Genre Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={genreSearch}
                onChange={(e) => setGenreSearch(e.target.value)}
                placeholder="Cari genre (misal: Koplo, Lo-Fi, Jazz, Rock, Acoustic, EDM...)"
                className="w-full pl-8 pr-3 py-1.5 bg-neutral-950 border border-neutral-800 focus:border-rose-500 rounded-lg text-[11px] text-neutral-200 placeholder-neutral-500 focus:outline-none"
              />
            </div>

            {/* Categorized Multi-Select Genre Grid */}
            <div className="max-h-48 overflow-y-auto pr-1 space-y-2.5 bg-neutral-950/70 border border-neutral-800 rounded-xl p-2.5">
              {filteredGenreGroups.map((group) => (
                <div key={group.category} className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                    {group.category}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {group.genres.map((genre) => {
                      const active = selectedGenres.includes(genre);
                      return (
                        <button
                          key={genre}
                          type="button"
                          onClick={() => toggleGenre(genre)}
                          className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all flex items-center gap-1 ${
                            active
                              ? 'bg-rose-500 text-white border-rose-400 shadow-sm'
                              : 'bg-neutral-900 text-neutral-300 border-neutral-800 hover:border-neutral-600 hover:text-white'
                          }`}
                        >
                          {active ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3 opacity-60" />}
                          <span>{genre}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Row 5: Deskripsi Musik & Negative Tags */}
          <div className="space-y-2.5">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-neutral-300">
                Deskripsi Musik Tambahan (Mood, Instrumen, Tempo, Nuansa)
              </label>
              <textarea
                rows={2}
                value={customStyleDesc}
                onChange={(e) => setCustomStyleDesc(e.target.value)}
                placeholder="Contoh: acoustic guitar fingerpicking, soft warm piano, emotional chorus, 92 BPM, studio reverb"
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-700 focus:border-rose-500 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-neutral-400">
                Gaya yang Dihindari / Negative Tags (Opsional)
              </label>
              <input
                type="text"
                value={negativeTags}
                onChange={(e) => setNegativeTags(e.target.value)}
                placeholder="Contoh: heavy distortion, screaming, autotune heavy"
                className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 focus:border-rose-500 rounded-lg text-[11px] text-neutral-200 placeholder-neutral-600 focus:outline-none"
              />
            </div>

            {/* Live Style Prompt Preview */}
            <div className="px-2.5 py-2 rounded-lg bg-neutral-950 border border-neutral-800 text-[10px] text-neutral-400">
              <span className="font-bold text-neutral-300">Style Terkirim ke AI: </span>
              <span className="font-mono text-rose-300">{combinedStylePrompt || '(belum diisi)'}</span>
            </div>
          </div>

          {/* Error Alert */}
          {formError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 text-red-200 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* Generate CTA Button */}
          <button
            type="submit"
            disabled={isSubmitting || isStagingCover}
            className={`w-full py-3 px-4 rounded-xl font-extrabold text-sm text-white flex items-center justify-center gap-2 shadow-lg transition-all disabled:opacity-50 ${
              subTab === 'cover'
                ? 'bg-gradient-to-r from-fuchsia-500 to-rose-500 hover:from-fuchsia-400 hover:to-rose-400 shadow-fuchsia-500/25'
                : 'bg-gradient-to-r from-rose-500 to-orange-500 hover:from-rose-400 hover:to-orange-400 shadow-rose-500/25'
            }`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{subTab === 'cover' ? 'Mengunggah Audio & Memulai Cover...' : 'Mengirim ke Suno AI...'}</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>
                  {subTab === 'cover' ? 'Generate 2 Cover Lagu AI' : 'Generate 2 Lagu AI'}
                </span>
              </>
            )}
          </button>
        </form>

        {/* ============================================================ */}
        {/* RIGHT COLUMN (7 COLS): LIVE QUEUE & GENERATED 2-SONG LIBRARY */}
        {/* ============================================================ */}
        <div className="xl:col-span-7 space-y-4">
          <div className="bg-neutral-900/95 border border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-rose-400" />
                <h2 className="text-sm font-extrabold text-white">
                  Hasil Lagu AI ({jobs.reduce((acc, j) => acc + j.tracks.length, 0)} Lagu · {jobs.length} Sesi)
                </h2>
                {activeJobCount > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-[10px] font-bold text-amber-300 flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    {activeJobCount} Sedang Diproses
                  </span>
                )}
              </div>

              {jobs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setJobs([])}
                  className="text-[11px] font-semibold text-neutral-400 hover:text-red-300 flex items-center gap-1 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Bersihkan Riwayat</span>
                </button>
              )}
            </div>

            {jobs.length === 0 ? (
              <div className="py-12 px-4 text-center bg-neutral-950/60 border border-dashed border-neutral-800 rounded-2xl space-y-2">
                <Music className="w-10 h-10 text-neutral-700 mx-auto" />
                <div className="text-sm font-bold text-neutral-300">Belum ada lagu yang digenerate</div>
                <p className="text-xs text-neutral-500 max-w-md mx-auto">
                  Isi Judul, Lirik, dan pilih satu atau lebih Genre di panel kiri, lalu klik <strong>Generate 2 Lagu AI</strong>. Setiap proses otomatis menghasilkan 2 variasi lagu yang langsung bisa diputar, diremaster, atau diedit di Mastering &amp; Workspace.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {jobs.map((job) => (
                  <div
                    key={job.taskId}
                    className={`rounded-2xl border p-4 space-y-3 ${
                      job.isFailed
                        ? 'bg-red-950/15 border-red-500/35'
                        : job.isDone
                        ? 'bg-neutral-950/80 border-neutral-800'
                        : 'bg-neutral-950/80 border-amber-500/40'
                    }`}
                  >
                    {/* Job Header */}
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                              job.mode === 'cover'
                                ? 'bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/35'
                                : 'bg-rose-500/20 text-rose-300 border border-rose-500/35'
                            }`}
                          >
                            {job.mode === 'cover' ? 'Cover AI' : 'Lagu Baru'}
                          </span>
                          <span className="text-sm font-extrabold text-white truncate">{job.title}</span>
                          <span className="px-1.5 py-0.5 rounded bg-neutral-800 text-[10px] font-mono text-neutral-300">
                            {job.model}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-neutral-800 text-[10px] font-semibold text-neutral-300">
                            {job.instrumental
                              ? 'Instrumental'
                              : job.vocalGender === 'm'
                              ? 'Vocal Male'
                              : job.vocalGender === 'f'
                              ? 'Vocal Female'
                              : 'Vocal Auto'}
                          </span>
                        </div>
                        <div className="text-[11px] text-neutral-400 truncate max-w-2xl" title={job.style}>
                          Style: {job.style}
                        </div>
                        {job.sourceFilename && (
                          <div className="text-[10px] text-fuchsia-300 font-mono">
                            Sumber Cover: {job.sourceFilename}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 ${
                            job.isFailed
                              ? 'bg-red-500/15 text-red-300 border border-red-500/35'
                              : job.isDone
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                              : 'bg-amber-500/15 text-amber-300 border border-amber-500/35'
                          }`}
                        >
                          {!job.isDone && !job.isFailed && <Loader2 className="w-3 h-3 animate-spin" />}
                          {job.isDone && <CheckCircle2 className="w-3 h-3" />}
                          {job.isFailed && <AlertTriangle className="w-3 h-3" />}
                          <span>{formatJobStatusLabel(job.status)}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setJobs((prev) => prev.filter((j) => j.taskId !== job.taskId))}
                          className="p-1 text-neutral-500 hover:text-red-400 rounded transition-colors"
                          title="Hapus sesi ini dari riwayat"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {job.isFailed && job.errorMessage && (
                      <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                        {job.errorMessage}
                      </div>
                    )}

                    {/* Pending Skeleton when tracks not yet returned */}
                    {!job.isFailed && job.tracks.length === 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {[1, 2].map((num) => (
                          <div
                            key={num}
                            className="p-3.5 rounded-xl bg-neutral-900/80 border border-neutral-800 flex items-center gap-3 animate-pulse"
                          >
                            <div className="w-12 h-12 rounded-xl bg-neutral-800 flex items-center justify-center shrink-0">
                              <Loader2 className="w-5 h-5 text-amber-400 animate-spin" />
                            </div>
                            <div className="space-y-1.5 flex-1">
                              <div className="text-xs font-bold text-neutral-300">
                                Merender Lagu Versi #{num}...
                              </div>
                              <div className="text-[11px] text-neutral-500">
                                Estimasi 30–90 detik. Anda boleh berpindah tab, proses tetap berjalan.
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Generated Tracks (Usually 2 Versions per Generate) */}
                    {job.tracks.length > 0 && (
                      <div className="grid grid-cols-1 gap-3">
                        {job.tracks.map((track, idx) => {
                          const playUrl = track.localStreamUrl || track.streamAudioUrl || track.audioUrl;
                          const isRemasterOpen = openRemasterTrackId === track.id;
                          const isSpeedOpen = openSpeedTrackId === track.id;
                          const isLyricsOpen = expandedLyricsTrackId === track.id;

                          return (
                            <div
                              key={track.id}
                              className="p-3.5 rounded-xl bg-neutral-900/90 border border-neutral-800 space-y-3"
                            >
                              <div className="flex items-start gap-3">
                                {track.imageUrl ? (
                                  <img
                                    src={track.imageUrl}
                                    alt={track.title}
                                    className="w-14 h-14 rounded-xl object-cover border border-neutral-700 shrink-0"
                                  />
                                ) : (
                                  <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-rose-500/20 to-orange-500/20 border border-rose-500/30 flex items-center justify-center shrink-0">
                                    <Music className="w-6 h-6 text-rose-300" />
                                  </div>
                                )}

                                <div className="flex-1 min-w-0 space-y-1">
                                  <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-extrabold shrink-0">
                                        Lagu #{idx + 1}
                                      </span>
                                      <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                                        {track.title}
                                      </span>
                                    </div>
                                    <span className="text-[11px] font-mono text-neutral-400 shrink-0">
                                      {formatDuration(track.duration)}
                                    </span>
                                  </div>
                                  {track.tags && (
                                    <div className="text-[11px] text-neutral-400 truncate">{track.tags}</div>
                                  )}
                                  {playUrl ? (
                                    <audio controls src={playUrl} className="w-full h-8 mt-1" />
                                  ) : (
                                    <div className="text-[11px] text-amber-300 flex items-center gap-1.5 pt-1">
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      <span>Menyiapkan stream audio...</span>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Action Toolbar per Generated Song */}
                              {playUrl && (
                                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-neutral-800/80">
                                  <button
                                    type="button"
                                    disabled={busyTrackKey !== null}
                                    onClick={() => handleDownloadTrack(job.taskId, track, false)}
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-neutral-950 font-extrabold text-[11px] flex items-center gap-1 transition-colors"
                                  >
                                    {busyTrackKey === `${track.id}_dl` ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Download className="w-3.5 h-3.5" />
                                    )}
                                    <span>Download MP3</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenSpeedTrackId(isSpeedOpen ? null : track.id);
                                      if (!isSpeedOpen) {
                                        setTrackSpeedValue(track.editedSpeed?.speed || 1.0);
                                        setOpenRemasterTrackId(null);
                                      }
                                    }}
                                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition-colors ${
                                      isSpeedOpen
                                        ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                                        : 'bg-sky-500/10 hover:bg-sky-500/20 border-sky-500/35 text-sky-300'
                                    }`}
                                    title="Edit kecepatan lagu (0.5x – 3.0x)"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>Edit Kecepatan</span>
                                    {isSpeedOpen ? (
                                      <ChevronUp className="w-3 h-3" />
                                    ) : (
                                      <ChevronDown className="w-3 h-3" />
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenRemasterTrackId(isRemasterOpen ? null : track.id);
                                      if (!isRemasterOpen) setOpenSpeedTrackId(null);
                                    }}
                                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition-colors ${
                                      isRemasterOpen
                                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                                        : 'bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/35 text-amber-300'
                                    }`}
                                  >
                                    <Sparkles className="w-3.5 h-3.5" />
                                    <span>Remastering</span>
                                    {isRemasterOpen ? (
                                      <ChevronUp className="w-3 h-3" />
                                    ) : (
                                      <ChevronDown className="w-3 h-3" />
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    disabled={busyTrackKey !== null}
                                    onClick={() => handleSendTrackToEditor(job.taskId, track, 'mastering', 'original')}
                                    className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 font-bold text-[11px] flex items-center gap-1 transition-colors disabled:opacity-50"
                                  >
                                    {busyTrackKey === `${track.id}_mastering_original` ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Sliders className="w-3.5 h-3.5" />
                                    )}
                                    <span>Edit di Mastering</span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={busyTrackKey !== null}
                                    onClick={() => handleSendTrackToEditor(job.taskId, track, 'workspace', 'original')}
                                    className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-100 font-bold text-[11px] flex items-center gap-1 transition-colors disabled:opacity-50"
                                  >
                                    {busyTrackKey === `${track.id}_workspace_original` ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Send className="w-3.5 h-3.5 text-amber-400" />
                                    )}
                                    <span>Edit di Workspace</span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={busyTrackKey !== null}
                                    onClick={() => handleSendTrackToEditor(job.taskId, track, 'cover', 'original')}
                                    className="px-2.5 py-1.5 rounded-lg bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-500/35 text-fuchsia-200 font-bold text-[11px] flex items-center gap-1 transition-colors disabled:opacity-50"
                                  >
                                    {busyTrackKey === `${track.id}_cover_original` ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Disc3 className="w-3.5 h-3.5" />
                                    )}
                                    <span>Buat Cover Ulang</span>
                                  </button>

                                  {track.prompt && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedLyricsTrackId(isLyricsOpen ? null : track.id)
                                      }
                                      className="px-2 py-1.5 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 text-[11px] font-semibold flex items-center gap-1"
                                    >
                                      <FileText className="w-3 h-3" />
                                      <span>{isLyricsOpen ? 'Tutup Lirik' : 'Lirik'}</span>
                                    </button>
                                  )}
                                </div>
                              )}

                              {/* Collapsible Lyrics View */}
                              {isLyricsOpen && track.prompt && (
                                <pre className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 text-[11px] text-neutral-300 whitespace-pre-wrap font-sans max-h-48 overflow-y-auto">
                                  {track.prompt}
                                </pre>
                              )}

                              {/* Inline Edit Speed Drawer per Generated Song (0.50x - 3.00x) */}
                              {isSpeedOpen && (
                                <div className="p-3.5 rounded-xl bg-sky-950/20 border border-sky-500/35 space-y-3">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="text-xs font-extrabold text-sky-200 flex items-center gap-1.5">
                                      <Gauge className="w-4 h-4 text-sky-400" />
                                      <span>Edit Kecepatan Lagu (0.50x – 3.00x · Gratis Tanpa Kredit)</span>
                                    </div>
                                    <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-500/40 text-xs font-mono font-extrabold text-sky-200">
                                      {trackSpeedValue.toFixed(2)}x
                                    </span>
                                  </div>

                                  <input
                                    type="range"
                                    min={0.5}
                                    max={3.0}
                                    step={0.05}
                                    value={trackSpeedValue}
                                    onChange={(e) => setTrackSpeedValue(parseFloat(e.target.value))}
                                    className="w-full accent-sky-400 cursor-pointer"
                                  />

                                  <div className="flex flex-wrap gap-1">
                                    {[0.5, 0.75, 0.9, 1.0, 1.15, 1.25, 1.5, 2.0, 2.5, 3.0].map((presetSpd) => (
                                      <button
                                        key={presetSpd}
                                        type="button"
                                        onClick={() => setTrackSpeedValue(presetSpd)}
                                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border transition-colors ${
                                          Math.abs(trackSpeedValue - presetSpd) < 0.01
                                            ? 'bg-sky-500 text-neutral-950 border-sky-300'
                                            : 'bg-neutral-900 text-neutral-300 border-neutral-700 hover:border-sky-400'
                                        }`}
                                      >
                                        {presetSpd}x
                                      </button>
                                    ))}
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                                    <label className="sm:col-span-5 flex items-center gap-1.5 text-[11px] text-neutral-300 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={trackPreservePitch}
                                        onChange={(e) => setTrackPreservePitch(e.target.checked)}
                                        className="accent-sky-400"
                                      />
                                      <span>Pertahankan Nada (Pitch Natural)</span>
                                    </label>

                                    <div className="sm:col-span-3">
                                      <select
                                        value={trackSpeedFormat}
                                        onChange={(e) => setTrackSpeedFormat(e.target.value as 'mp3' | 'wav')}
                                        className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-xs text-white focus:outline-none"
                                      >
                                        <option value="mp3">MP3 320k</option>
                                        <option value="wav">WAV 16-bit</option>
                                      </select>
                                    </div>

                                    <div className="sm:col-span-4">
                                      <button
                                        type="button"
                                        disabled={busyTrackKey !== null}
                                        onClick={() => handleEditTrackSpeed(job.taskId, track)}
                                        className="w-full py-1.5 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-neutral-950 font-extrabold text-xs flex items-center justify-center gap-1.5 transition-colors"
                                      >
                                        {busyTrackKey === `${track.id}_speed` ? (
                                          <>
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            <span>Memproses...</span>
                                          </>
                                        ) : (
                                          <>
                                            <Gauge className="w-3.5 h-3.5" />
                                            <span>Terapkan {trackSpeedValue.toFixed(2)}x</span>
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  </div>

                                  {track.editedSpeed && (
                                    <div className="p-3 rounded-xl bg-neutral-950 border border-sky-500/35 space-y-2">
                                      <div className="flex items-center justify-between gap-2 text-[11px]">
                                        <span className="font-bold text-sky-300 flex items-center gap-1.5">
                                          <Volume2 className="w-3.5 h-3.5" />
                                          Hasil Edit Kecepatan ({track.editedSpeed.speed.toFixed(2)}x · {track.editedSpeed.format.toUpperCase()})
                                        </span>
                                        <span className="font-mono text-neutral-400">
                                          {formatDuration(track.editedSpeed.durationSec)}
                                        </span>
                                      </div>
                                      <audio controls src={track.editedSpeed.streamUrl} className="w-full h-8" />
                                      <div className="flex flex-wrap gap-1.5 pt-1">
                                        <button
                                          type="button"
                                          disabled={busyTrackKey !== null}
                                          onClick={() => handleDownloadEditedSpeedTrack(track)}
                                          className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-extrabold text-[11px] flex items-center gap-1"
                                        >
                                          <Download className="w-3 h-3" />
                                          <span>Download Hasil Edit</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={busyTrackKey !== null}
                                          onClick={() => handleSendTrackToEditor(job.taskId, track, 'mastering', 'speed')}
                                          className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 font-bold text-[11px] flex items-center gap-1"
                                        >
                                          <Sliders className="w-3 h-3" />
                                          <span>Edit di Mastering</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={busyTrackKey !== null}
                                          onClick={() => handleSendTrackToEditor(job.taskId, track, 'cover', 'speed')}
                                          className="px-2.5 py-1 rounded-lg bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-500/35 text-fuchsia-200 font-bold text-[11px] flex items-center gap-1"
                                        >
                                          <Disc3 className="w-3 h-3" />
                                          <span>Jadikan Sumber Cover</span>
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Inline Remastering Studio Drawer */}
                              {isRemasterOpen && (
                                <div className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/35 space-y-3">
                                  <div className="text-xs font-extrabold text-amber-200 flex items-center gap-1.5">
                                    <Sparkles className="w-4 h-4 text-amber-400" />
                                    <span>Remastering Instan (FFmpeg Studio DSP · Gratis Tanpa Kredit)</span>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                                    <div className="sm:col-span-6 space-y-1">
                                      <label className="text-[10px] font-bold text-neutral-400">
                                        Karakter Remastering
                                      </label>
                                      <select
                                        value={remasterPreset}
                                        onChange={(e) => setRemasterPreset(e.target.value)}
                                        className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-xs text-white focus:outline-none"
                                      >
                                        {REMASTER_PRESETS.map((p) => (
                                          <option key={p.id} value={p.id}>
                                            {p.label}
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    <div className="sm:col-span-3 space-y-1">
                                      <label className="text-[10px] font-bold text-neutral-400">Format</label>
                                      <select
                                        value={remasterFormat}
                                        onChange={(e) => setRemasterFormat(e.target.value as 'mp3' | 'wav')}
                                        className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-xs text-white focus:outline-none"
                                      >
                                        <option value="mp3">MP3 320k</option>
                                        <option value="wav">WAV 16-bit</option>
                                      </select>
                                    </div>

                                    <div className="sm:col-span-3">
                                      <button
                                        type="button"
                                        disabled={busyTrackKey !== null}
                                        onClick={() => handleRemasterTrack(job.taskId, track)}
                                        className="w-full py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-neutral-950 font-extrabold text-xs flex items-center justify-center gap-1.5 transition-colors"
                                      >
                                        {busyTrackKey === `${track.id}_remaster` ? (
                                          <>
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            <span>Proses...</span>
                                          </>
                                        ) : (
                                          <>
                                            <Sparkles className="w-3.5 h-3.5" />
                                            <span>Remaster</span>
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  </div>

                                  {track.remastered && (
                                    <div className="p-3 rounded-xl bg-neutral-950 border border-emerald-500/35 space-y-2">
                                      <div className="flex items-center justify-between gap-2 text-[11px]">
                                        <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                                          <Volume2 className="w-3.5 h-3.5" />
                                          Hasil Remaster ({track.remastered.preset} · {track.remastered.format.toUpperCase()})
                                        </span>
                                        <span className="font-mono text-neutral-400">
                                          {formatDuration(track.remastered.durationSec)}
                                        </span>
                                      </div>
                                      <audio controls src={track.remastered.streamUrl} className="w-full h-8" />
                                      <div className="flex flex-wrap gap-1.5 pt-1">
                                        <button
                                          type="button"
                                          disabled={busyTrackKey !== null}
                                          onClick={() => handleDownloadTrack(job.taskId, track, true)}
                                          className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-extrabold text-[11px] flex items-center gap-1"
                                        >
                                          <Download className="w-3 h-3" />
                                          <span>Download Remaster</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={busyTrackKey !== null}
                                          onClick={() =>
                                            handleSendTrackToEditor(job.taskId, track, 'mastering', 'remaster')
                                          }
                                          className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 font-bold text-[11px] flex items-center gap-1"
                                        >
                                          <Sliders className="w-3 h-3" />
                                          <span>Edit di Mastering</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={busyTrackKey !== null}
                                          onClick={() =>
                                            handleSendTrackToEditor(job.taskId, track, 'workspace', 'remaster')
                                          }
                                          className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-white font-bold text-[11px] flex items-center gap-1"
                                        >
                                          <Send className="w-3 h-3 text-amber-400" />
                                          <span>Kirim ke Workspace</span>
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
