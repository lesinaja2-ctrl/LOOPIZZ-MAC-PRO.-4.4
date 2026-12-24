import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Layers,
  Upload,
  Link2,
  Music,
  Mic2,
  Drum,
  Guitar,
  Sparkles,
  Sliders,
  Download,
  FileText,
  Copy,
  Check,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Volume2,
  Send,
  Wand2,
  Disc3,
  Scissors,
  RefreshCw,
  FileAudio,
  Youtube,
  ChevronDown,
  ChevronUp,
  Key,
  Eye,
  EyeOff,
  Activity,
  ExternalLink,
  Shield,
  SlidersHorizontal,
  Radio,
  Headphones,
  ShieldCheck,
  Trash2,
  X,
  Zap,
  Cpu,
} from 'lucide-react';
import type { AudioTrack } from '../types';
import type { YouTubeDownloadHistoryItem } from './YouTubeResearchPanel';
import { syllabifyLyrics } from '../utils/syllabify';
import { parseApiKeyList, appendApiKeysToPool } from '../utils/hwidKeyVault';

export interface IncomingOverstemYoutubePayload {
  id: string;
  url: string;
  title: string;
  durationSec?: number;
}

interface OverstemPanelProps {
  youtubeCookie: string;
  ytDownloads: YouTubeDownloadHistoryItem[];
  customGeminiApiKey: string;
  onUpdateCustomGeminiApiKey: (key: string) => void;
  onOpenQuickApiModal?: () => void;
  incomingYoutubeLink: IncomingOverstemYoutubePayload | null;
  onConsumeIncomingYoutubeLink: () => void;
  workspaceAudioCount: number;
  onSendAudioToWorkspace: (track: AudioTrack) => void;
  onOpenWorkspaceAudio: () => void;
  onSendAudioToMastering?: (track: AudioTrack) => void;
  onSendToSongMakerCover?: (payload: {
    localPath: string;
    filename: string;
    streamUrl: string;
    durationSec?: number;
  }) => void;
}

interface OverstemAudioAsset {
  id?: string;
  label?: string;
  token: string;
  localPath: string;
  filename: string;
  fileSize: number;
  durationSec: number;
  streamUrl: string;
  downloadUrl: string;
}

interface OverstemEnginesInfo {
  ffmpegAvailable: boolean;
  pythonAvailable: boolean;
  demucsAvailable: boolean;
  demucsMode: string;
  rvcAvailable: boolean;
  rvcMode: string;
  ytDlpAvailable: boolean;
}

type OverstemSubTab = 'audio_studio' | 'studio_lirik' | 'master_stems';
type VocalProcessingMode = 'original_harmonic_0st' | 'default_stereo';
type PhasePolarityMode = 'split_drums_mid' | 'invert_lr_full' | 'invert_lr_side' | 'normal_stereo';
type DspCloakingId =
  | 'clean_studio'
  | 'acoustic_dither'
  | 'phase_invert_drum'
  | 'harmonic_formant'
  | 'vocal_doubler_chorus'
  | 'extreme_cloak';

interface AntiFingerprintPreset {
  id: string;
  label: string;
  vocalMode: VocalProcessingMode;
  musicVolume: number;
  vocalVolume: number;
  keyTranspose: number;
  tempoStretch: number;
  dspCloaking: DspCloakingId;
  phasePolarityMode?: PhasePolarityMode;
  introTrimSec: number;
  vocalFormant: number;
}

const ANTI_FINGERPRINT_PRESETS: AntiFingerprintPreset[] = [
  {
    id: 'suno_rekomendasi_all',
    label: 'Suno Rekomendasi All',
    vocalMode: 'default_stereo',
    musicVolume: 0.10,
    vocalVolume: 1.0,
    keyTranspose: 1.5,
    tempoStretch: 1.065,
    dspCloaking: 'extreme_cloak',
    phasePolarityMode: 'split_drums_mid',
    introTrimSec: 6,
    vocalFormant: 1.0,
  },
  {
    id: 'st12_lagu_sulit',
    label: 'ST12 & Lagu Sulit (+1.5st, 16s Intro)',
    vocalMode: 'original_harmonic_0st',
    musicVolume: 1.0,
    vocalVolume: 1.05,
    keyTranspose: 1.5,
    tempoStretch: 1.065,
    dspCloaking: 'vocal_doubler_chorus',
    introTrimSec: 16,
    vocalFormant: 1.06,
  },
  {
    id: 'st12_vocal_doubler',
    label: 'ST12 Vocal Doubler & Cloak (+1st, 16s Intro)',
    vocalMode: 'original_harmonic_0st',
    musicVolume: 1.0,
    vocalVolume: 1.05,
    keyTranspose: 1.0,
    tempoStretch: 1.048,
    dspCloaking: 'vocal_doubler_chorus',
    introTrimSec: 16,
    vocalFormant: 1.06,
  },
  {
    id: 'suno_pop_microshift',
    label: 'Rekomendasi Suno Pop (+0.5st MicroShift)',
    vocalMode: 'default_stereo',
    musicVolume: 1.0,
    vocalVolume: 1.0,
    keyTranspose: 0.5,
    tempoStretch: 1.035,
    dspCloaking: 'acoustic_dither',
    introTrimSec: 4,
    vocalFormant: 1.0,
  },
  {
    id: 'ekstrem_bypass',
    label: 'Ekstrem Bypass (+2st Shift & Doubler)',
    vocalMode: 'original_harmonic_0st',
    musicVolume: 1.0,
    vocalVolume: 1.05,
    keyTranspose: 2.0,
    tempoStretch: 1.065,
    dspCloaking: 'extreme_cloak',
    introTrimSec: 16,
    vocalFormant: 0.92,
  },
  {
    id: 'vokal_jernih_phase',
    label: 'Vokal Jernih & Phase Invert',
    vocalMode: 'original_harmonic_0st',
    musicVolume: 0.95,
    vocalVolume: 1.1,
    keyTranspose: 0.5,
    tempoStretch: 1.035,
    dspCloaking: 'phase_invert_drum',
    introTrimSec: 0,
    vocalFormant: 1.0,
  },
  {
    id: 'studio_utuh',
    label: 'Studio Utuh (0:00 & 1.000x)',
    vocalMode: 'default_stereo',
    musicVolume: 1.0,
    vocalVolume: 1.0,
    keyTranspose: 0,
    tempoStretch: 1.0,
    dspCloaking: 'clean_studio',
    introTrimSec: 0,
    vocalFormant: 1.0,
  },
];

const KEY_TRANSPOSE_OPTIONS: Array<{ value: number; label: string }> = [
  { value: -2.0, label: '-2st' },
  { value: -1.5, label: '-1.5st' },
  { value: -1.0, label: '-1st' },
  { value: -0.5, label: '-0.5st' },
  { value: 0, label: 'Original (0st)' },
  { value: 0.5, label: '+0.5st' },
  { value: 1.0, label: '+1st' },
  { value: 1.5, label: '+1.5st' },
  { value: 2.0, label: '+2st' },
];

const TEMPO_STRETCH_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 1.0, label: 'Tempo Asli 1.000x' },
  { value: 1.035, label: '1.035x (Halus)' },
  { value: 1.048, label: '1.048x (Standar Rekomendasi)' },
  { value: 1.065, label: '1.065x (Anti-Hash/ST12)' },
];

const DSP_CLOAKING_OPTIONS: Array<{ id: DspCloakingId; label: string; desc: string }> = [
  { id: 'clean_studio', label: 'Clean Studio Mix', desc: 'Bersih tanpa pewarnaan efek tambahan' },
  { id: 'acoustic_dither', label: 'Acoustic Dither Cloak (-34dB)', desc: 'Lapisan pink dither akustik halus -34dB' },
  { id: 'phase_invert_drum', label: 'Phase Invert & Drum Retune', desc: 'Inversi fase + retune punch drum' },
  { id: 'harmonic_formant', label: 'Resintesis Harmonik + Formant', desc: 'Pergeseran harmonik & karakter formant' },
  { id: 'vocal_doubler_chorus', label: 'Vocal Doubler & Chorus (Anti Biometrik)', desc: 'Doubler stereo Haas + chorus anti-sidik vokal' },
  { id: 'extreme_cloak', label: 'Extreme Cloak (G1 Pro Transparent)', desc: '4-stage allpass phase dispersion jernih + anti-hash maksimal tanpa distorsi' },
];

const PHASE_POLARITY_OPTIONS: Array<{ id: PhasePolarityMode; label: string; desc: string }> = [
  {
    id: 'split_drums_mid',
    label: 'Split-Phase G1 Pro (Drum Mid + Vokal/Musik L=-R)',
    desc: 'Drum tetap Mid (L=+R), Vokal+Melodi+Bass jernih 180° (L=-R) — mono scanner hanya mendengar ketukan drum',
  },
  {
    id: 'invert_lr_full',
    label: 'Polaritas 180° Penuh (L = -R) · Anti-Mono',
    desc: 'Pembalikan fase 180° seluruh audio (L = -R) untuk eliminasi sinyal mono penuh',
  },
  {
    id: 'invert_lr_side',
    label: 'Polaritas 180° (L = -R) · Side OOPS',
    desc: 'Hilangkan tengah mono asli + pembalikan fase 180° kanal L = -R',
  },
  {
    id: 'normal_stereo',
    label: 'Stereo Normal (Nonaktif)',
    desc: 'Tanpa pembalikan polaritas L = -R',
  },
];

const VOCAL_FORMANT_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 1.0, label: 'Formant Asli 1.00' },
  { value: 1.12, label: '1.12 (Lebih Cerah / Ringan)' },
  { value: 1.06, label: '1.06 (Sedikit Cerah)' },
  { value: 0.96, label: '0.96 (Sedikit Hangat)' },
  { value: 0.92, label: '0.92 (Lebih Berat / Dalam)' },
  { value: 0.9, label: '0.90 (Dalam)' },
  { value: 0.88, label: '0.88 (Sangat Dalam)' },
];

const GENRE_PRESETS = [
  'Pop Akustik',
  'Jazz Saxophone',
  'Balada Violin & Piano',
  'R&B Soul',
  'Lo-Fi Chill',
  'Indie Pop',
  'Dangdut Koplo',
  'Rock Alternatif',
  'Folk Nusantara',
  'Synthwave',
  'Bossa Nova',
  'Sinematik Orkestra',
];

const MOOD_PRESETS = [
  'Romantis & Hangat',
  'Melankolis & Sendu',
  'Tenang & Nostalgia',
  'Semangat & Optimis',
  'Malam Hujan Santai',
  'Sinematik & Epik',
  'Ceria & Groove',
  'Reflektif & Puitis',
];

function formatDuration(sec?: number): string {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function formatBytes(bytes?: number): string {
  const b = Number(bytes) || 0;
  if (b <= 0) return '0 KB';
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / 1024).toFixed(0)} KB`;
}

/**
 * Injects invisible Unicode Byte Order Mark (\uFEFF, UTF-8 EF BB BF) anti-detection
 * characters into lyric words while preserving structural tags like [Verse 1], [Chorus].
 */
function injectBomAntiDetection(rawLyrics: string): { result: string; bomCount: number } {
  const BOM = '\uFEFF';
  const cleaned = rawLyrics.replace(/\uFEFF/g, '');
  let bomCount = 0;

  const lines = cleaned.split(/\r?\n/);
  const transformedLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    if (/^\[[^\]]+\]$/.test(trimmed)) return line;

    const segments = line.split(/(\[[^\]]+\])/g);
    const outSegments = segments.map((seg) => {
      if (!seg || /^\[[^\]]+\]$/.test(seg)) return seg;
      return seg.replace(/[A-Za-zÀ-ÖØ-öø-ÿ]{2,}/g, (word) => {
        if (word.length <= 2) {
          bomCount += 1;
          return `${word[0]}${BOM}${word.slice(1)}`;
        }
        let out = '';
        for (let i = 0; i < word.length; i++) {
          out += word[i];
          if (i < word.length - 1 && (i + 1) % 2 === 0) {
            out += BOM;
            bomCount += 1;
          }
        }
        return out;
      });
    });

    bomCount += 1;
    return BOM + outSegments.join('');
  });

  return { result: transformedLines.join('\n'), bomCount };
}

async function pollOverstemJob(
  jobId: string,
  onProgress: (pct: number, text: string) => void,
  isAborted?: () => boolean
): Promise<any> {
  while (true) {
    if (isAborted?.()) {
      throw new Error('Proses dibatalkan.');
    }
    const resp = await fetch(`/api/overstem/job-status/${encodeURIComponent(jobId)}`);
    const data = await resp.json();
    if (!resp.ok || !data?.success || !data?.job) {
      throw new Error(data?.error || 'Gagal membaca status proses Overstem.');
    }
    const job = data.job;
    onProgress(Number(job.progress || 0), String(job.statusText || ''));
    if (job.status === 'completed') {
      return job.result;
    }
    if (job.status === 'cancelled') {
      const cancelErr: any = new Error(job.error || 'Proses dibatalkan oleh pengguna.');
      cancelErr.cancelled = true;
      throw cancelErr;
    }
    if (job.status === 'error') {
      throw new Error(job.error || 'Terjadi kesalahan saat memproses Overstem.');
    }
    await new Promise((r) => setTimeout(r, 240));
  }
}

export const OverstemPanel: React.FC<OverstemPanelProps> = ({
  youtubeCookie,
  ytDownloads,
  customGeminiApiKey,
  onUpdateCustomGeminiApiKey,
  onOpenQuickApiModal,
  incomingYoutubeLink,
  onConsumeIncomingYoutubeLink,
  workspaceAudioCount,
  onSendAudioToWorkspace,
  onOpenWorkspaceAudio,
  onSendAudioToMastering,
  onSendToSongMakerCover,
}) => {
  // Active Overstem Sub-Menu (Menu 1: Audio Studio | Menu 2: Studio Lirik | Menu 3: Master Stems)
  const [activeSubTab, setActiveSubTab] = useState<OverstemSubTab>('audio_studio');

  // Engine readiness
  const [engines, setEngines] = useState<OverstemEnginesInfo | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean>(false);

  // Shared Audio Source (Riset YT / YouTube Link / Upload MP3)
  const [sourceMode, setSourceMode] = useState<'youtube' | 'riset_yt' | 'upload'>('youtube');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [incomingNotice, setIncomingNotice] = useState<string | null>(null);
  const [isFetchingYoutube, setIsFetchingYoutube] = useState(false);
  const [fetchProgressPct, setFetchProgressPct] = useState(0);
  const [fetchStatusText, setFetchStatusText] = useState('');
  const [fetchJobId, setFetchJobId] = useState<string | null>(null);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [sourceAudio, setSourceAudio] = useState<{
    title: string;
    localPath: string;
    filename: string;
    streamUrl: string;
    durationSec: number;
    fileSize: number;
    origin: 'youtube' | 'riset_yt' | 'upload';
  } | null>(null);
  const [sourceError, setSourceError] = useState<string | null>(null);

  // =========================================================================
  // MENU 1: AUDIO STUDIO (Pemrosesan Audio Vokal Asli Anti-Fingerprint)
  // =========================================================================
  const [selectedPresetId, setSelectedPresetId] = useState<string>('suno_rekomendasi_all');
  const [engineMode, setEngineMode] = useState<'fast_dsp' | 'demucs'>('fast_dsp');
  const [vocalMode, setVocalMode] = useState<VocalProcessingMode>('default_stereo');
  const [musicVolume, setMusicVolume] = useState<number>(0.10);
  const [vocalVolume, setVocalVolume] = useState<number>(1.0);
  const [keyTranspose, setKeyTranspose] = useState<number>(1.5);
  const [tempoStretch, setTempoStretch] = useState<number>(1.065);
  const [dspCloaking, setDspCloaking] = useState<DspCloakingId>('extreme_cloak');
  const [phasePolarityMode, setPhasePolarityMode] = useState<PhasePolarityMode>('split_drums_mid');
  const [introTrimSec, setIntroTrimSec] = useState<number>(6);
  const [vocalFormant, setVocalFormant] = useState<number>(1.0);
  const [isProcessingStudio, setIsProcessingStudio] = useState(false);
  const [studioProgressPct, setStudioProgressPct] = useState(0);
  const [studioStatusText, setStudioStatusText] = useState('');
  const [studioJobId, setStudioJobId] = useState<string | null>(null);
  const [studioError, setStudioError] = useState<string | null>(null);
  const [studioOutput, setStudioOutput] = useState<
    (OverstemAudioAsset & {
      bitrate: string;
      presetLabel: string;
      vocalMode: string;
      phasePolarityMode?: string;
      phasePolarityLabel?: string;
      usedSeparatedStems: boolean;
      separationEngine?: string;
      separationNote?: string;
      resynthesisMode?: string;
      appliedSettings: {
        musicVolume: number;
        vocalVolume: number;
        keyTranspose: number;
        tempoStretch: number;
        dspCloaking: string;
        phasePolarityMode?: string;
        introTrimSec: number;
        vocalFormant: number;
        bitrateKbps?: number;
      };
    }) | null
  >(null);

  // =========================================================================
  // MENU 2: STUDIO LIRIK (Gemini API Key + Ambil Lirik + Inject BOM Anti-Deteksi)
  // =========================================================================
  const geminiKeyList = useMemo(() => parseApiKeyList(customGeminiApiKey), [customGeminiApiKey]);
  const [geminiKeyDraft, setGeminiKeyDraft] = useState<string>(() =>
    parseApiKeyList(customGeminiApiKey).length <= 1 ? parseApiKeyList(customGeminiApiKey)[0] || '' : ''
  );
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [geminiSaveNotice, setGeminiSaveNotice] = useState<string | null>(null);
  const [geminiCheckState, setGeminiCheckState] = useState<{
    checking: boolean;
    active: boolean | null;
    message: string;
  }>({ checking: false, active: null, message: '' });

  const isGeminiReady = geminiConfigured || geminiKeyList.length > 0 || geminiKeyDraft.trim().length >= 6;

  useEffect(() => {
    if (geminiKeyList.length <= 1) {
      setGeminiKeyDraft(geminiKeyList[0] || '');
    } else {
      setGeminiKeyDraft('');
    }
  }, [customGeminiApiKey, geminiKeyList]);

  const [originalLyrics, setOriginalLyrics] = useState('');
  const [injectedLyrics, setInjectedLyrics] = useState('');
  const [injectedBomCount, setInjectedBomCount] = useState(0);
  const [lyricsLangHint, setLyricsLangHint] = useState('auto');
  const [transcribeTarget, setTranscribeTarget] = useState<'source' | 'vocals'>('source');
  const [isTranscribingLyrics, setIsTranscribingLyrics] = useState(false);
  const [showAiComposer, setShowAiComposer] = useState(false);
  const [lyricsTheme, setLyricsTheme] = useState('');
  const [lyricsGenre, setLyricsGenre] = useState('Pop Akustik');
  const [lyricsMood, setLyricsMood] = useState('Romantis & Hangat');
  const [lyricsLanguage, setLyricsLanguage] = useState('Bahasa Indonesia');
  const [isGeneratingLyrics, setIsGeneratingLyrics] = useState(false);
  const [lyricsError, setLyricsError] = useState<string | null>(null);
  const [lyricsStatus, setLyricsStatus] = useState<string | null>(null);
  const [copiedOriginal, setCopiedOriginal] = useState(false);
  const [copiedInjected, setCopiedInjected] = useState(false);

  // =========================================================================
  // MENU 3: MASTER STEMS (4 Stems: Vokal, Bass, Drum, Melodi + Mixing + Karaoke + Optional RVC)
  // =========================================================================
  const [isSeparating, setIsSeparating] = useState(false);
  const [separateProgressPct, setSeparateProgressPct] = useState(0);
  const [separateStatusText, setSeparateStatusText] = useState('');
  const [separateJobId, setSeparateJobId] = useState<string | null>(null);
  const [separateError, setSeparateError] = useState<string | null>(null);
  const [separateNote, setSeparateNote] = useState<string | null>(null);
  const [separateEngine, setSeparateEngine] = useState<string>('');
  const [stems, setStems] = useState<{
    vocals: OverstemAudioAsset;
    drums: OverstemAudioAsset;
    bass: OverstemAudioAsset;
    other: OverstemAudioAsset;
  } | null>(null);

  const [mixConfig, setMixConfig] = useState<
    Record<'vocals' | 'bass' | 'drums' | 'other' | 'rvc', { enabled: boolean; volume: number }>
  >({
    vocals: { enabled: true, volume: 1.0 },
    bass: { enabled: true, volume: 1.0 },
    drums: { enabled: true, volume: 1.0 },
    other: { enabled: true, volume: 1.0 },
    rvc: { enabled: false, volume: 1.05 },
  });
  const [exportOutputName, setExportOutputName] = useState('Overstem_Mix');
  const [mixPhaseInvertLR, setMixPhaseInvertLR] = useState<boolean>(false);
  const [isMixingExport, setIsMixingExport] = useState(false);
  const [isRenderingKaraoke, setIsRenderingKaraoke] = useState(false);
  const [mixError, setMixError] = useState<string | null>(null);
  const [mixedOutput, setMixedOutput] = useState<
    (OverstemAudioAsset & {
      bitrate: string;
      mixedTrackLabels: string[];
      isKaraoke?: boolean;
      phaseInvertLR?: boolean;
    }) | null
  >(null);

  // Optional RVC Vocal -> Instrument Drawer (preserved inside Master Stems)
  const [showRvcDrawer, setShowRvcDrawer] = useState(false);
  const [rvcInstrument, setRvcInstrument] = useState<'saxophone' | 'violin'>('saxophone');
  const [semitone, setSemitone] = useState<number>(0);
  const [indexStrength, setIndexStrength] = useState<number>(0.75);
  const [consonantProtect, setConsonantProtect] = useState<number>(0.33);
  const [customModelPath, setCustomModelPath] = useState('');
  const [customIndexPath, setCustomIndexPath] = useState('');
  const [isConvertingRvc, setIsConvertingRvc] = useState(false);
  const [rvcError, setRvcError] = useState<string | null>(null);
  const [rvcNote, setRvcNote] = useState<string | null>(null);
  const [rvcResult, setRvcResult] = useState<
    (OverstemAudioAsset & { instrument: 'saxophone' | 'violin'; semitone: number }) | null
  >(null);

  const [sentNotice, setSentNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const youtubeInputRef = useRef<HTMLInputElement | null>(null);

  // Filter Riset YT downloaded MP3 / audio files
  const risetAudioItems = useMemo(
    () =>
      ytDownloads.filter(
        (d) =>
          (d.format === 'mp3' || d.format === 'm4a') &&
          Boolean(d.outputPath && d.outputPath.trim())
      ),
    [ytDownloads]
  );

  // Load Overstem engine capabilities on mount
  useEffect(() => {
    fetch('/api/overstem/engines')
      .then((r) => r.json())
      .then((data) => {
        if (data?.success) {
          setEngines(data.engines || null);
          setGeminiConfigured(Boolean(data.geminiConfigured));
        }
      })
      .catch(() => {});
  }, []);

  // Receive YouTube URL handoff from Riset YT "Overstem" button
  useEffect(() => {
    if (!incomingYoutubeLink?.url) return;
    setActiveSubTab('audio_studio');
    setSourceMode('youtube');
    setYoutubeUrl(incomingYoutubeLink.url);
    const cleanTitle = incomingYoutubeLink.title || 'Lagu YouTube';
    setExportOutputName(
      `${cleanTitle.replace(/[^a-zA-Z0-9_\-\s]/g, '').trim().replace(/\s+/g, '_').slice(0, 40) || 'Overstem'}_Mix`
    );
    setIncomingNotice(
      `Link YouTube dari Riset YT berhasil masuk: "${cleanTitle}"${
        incomingYoutubeLink.durationSec ? ` (${formatDuration(incomingYoutubeLink.durationSec)})` : ''
      }. Klik "Ambil Audio MP3" untuk memuat lagu.`
    );
    setSourceError(null);
    onConsumeIncomingYoutubeLink();
    setTimeout(() => {
      youtubeInputRef.current?.focus();
    }, 100);
  }, [incomingYoutubeLink, onConsumeIncomingYoutubeLink]);

  // Apply Anti-Fingerprint Preset
  const handleSelectPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const preset = ANTI_FINGERPRINT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setVocalMode(preset.vocalMode);
    setMusicVolume(preset.musicVolume);
    setVocalVolume(preset.vocalVolume);
    setKeyTranspose(preset.keyTranspose);
    setTempoStretch(preset.tempoStretch);
    setDspCloaking(preset.dspCloaking);
    if (preset.phasePolarityMode) {
      setPhasePolarityMode(preset.phasePolarityMode);
    }
    setIntroTrimSec(preset.introTrimSec);
    setVocalFormant(preset.vocalFormant);
  };

  // Shared reset when loading new source audio
  const resetPerTrackOutputs = () => {
    setStems(null);
    setRvcResult(null);
    setMixedOutput(null);
    setStudioOutput(null);
    setSeparateError(null);
    setSeparateNote(null);
    setStudioError(null);
    setMixError(null);
  };

  // Cancel helper for any Overstem background job
  const handleCancelOverstemJob = async (jobId: string | null) => {
    if (!jobId) return;
    try {
      await fetch(`/api/overstem/job-cancel/${encodeURIComponent(jobId)}`, { method: 'POST' });
    } catch {}
  };

  // 1A. Fetch Audio from YouTube link (non-blocking job + instant cache reuse)
  const handleFetchYoutubeAudio = async () => {
    const cleanUrl = youtubeUrl.trim();
    if (!cleanUrl) {
      setSourceError('Tempel link YouTube terlebih dahulu (atau klik tombol Overstem dari menu Riset YT).');
      return;
    }
    setIsFetchingYoutube(true);
    setFetchProgressPct(4);
    setFetchStatusText('Menghubungkan ke YouTube...');
    setFetchJobId(null);
    setSourceError(null);
    setIncomingNotice(null);
    resetPerTrackOutputs();

    try {
      const startResp = await fetch('/api/overstem/fetch-youtube-start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: cleanUrl,
          youtubeCookie: youtubeCookie || '',
        }),
      });
      const startData = await startResp.json();
      if (!startResp.ok || !startData?.success || !startData?.jobId) {
        throw new Error(startData?.error || 'Gagal memulai proses ambil audio YouTube.');
      }
      setFetchJobId(startData.jobId);
      const data = await pollOverstemJob(startData.jobId, (pct, text) => {
        setFetchProgressPct(pct);
        if (text) setFetchStatusText(text);
      });
      if (!data?.success) {
        throw new Error(data?.error || 'Gagal mengambil audio dari YouTube.');
      }
      const cleanName = (data.title || data.filename || 'YouTube_Audio')
        .replace(/[^a-zA-Z0-9_\-\s]/g, '')
        .trim()
        .replace(/\s+/g, '_')
        .slice(0, 42);
      setExportOutputName(`${cleanName || 'Overstem'}_Mix`);
      setSourceAudio({
        title: data.title || data.filename,
        localPath: data.localPath,
        filename: data.filename,
        streamUrl: data.streamUrl,
        durationSec: data.durationSec || 0,
        fileSize: data.fileSize || 0,
        origin: 'youtube',
      });
    } catch (err: any) {
      if (!err?.cancelled) {
        setSourceError(err?.message || 'Gagal mengunduh audio YouTube.');
      }
    } finally {
      setIsFetchingYoutube(false);
      setFetchJobId(null);
      setFetchProgressPct(0);
      setFetchStatusText('');
    }
  };

  // 1B. Select MP3 from Riset YT download history
  const handleSelectRisetAudio = (item: YouTubeDownloadHistoryItem) => {
    setSourceError(null);
    setIncomingNotice(null);
    resetPerTrackOutputs();
    const safeBase = (item.title || item.filename || 'RisetYT')
      .replace(/[^a-zA-Z0-9_\-\s]/g, '')
      .trim()
      .replace(/\s+/g, '_')
      .slice(0, 42);
    setExportOutputName(`${safeBase || 'Overstem'}_Mix`);
    setSourceAudio({
      title: item.title || item.filename,
      localPath: item.outputPath,
      filename: item.filename,
      streamUrl: item.jobId ? `/api/youtube/download-file/${encodeURIComponent(item.jobId)}` : '',
      durationSec: item.durationSec || 0,
      fileSize: item.fileSizeBytes || 0,
      origin: 'riset_yt',
    });
  };

  // 1C. Upload local MP3/WAV/M4A file
  const handleUploadLocalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingFile(true);
    setSourceError(null);
    setIncomingNotice(null);
    resetPerTrackOutputs();

    try {
      const electronPath = (file as any).path;
      let stagedPath = '';
      if (electronPath && typeof electronPath === 'string') {
        stagedPath = electronPath;
      } else {
        const resp = await fetch('/api/ffmpeg/stage-file', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'x-filename': encodeURIComponent(file.name),
          },
          body: file,
        });
        const data = await resp.json();
        if (!resp.ok || !data?.success || !data?.localPath) {
          throw new Error(data?.error || 'Gagal mengunggah file audio ke server lokal.');
        }
        stagedPath = data.localPath;
      }

      const blobUrl = URL.createObjectURL(file);
      const baseTitle = file.name.replace(/\.[^.]+$/, '');
      setExportOutputName(
        `${baseTitle.replace(/[^a-zA-Z0-9_\-\s]/g, '').trim().replace(/\s+/g, '_').slice(0, 42) || 'Overstem'}_Mix`
      );
      setSourceAudio({
        title: baseTitle,
        localPath: stagedPath,
        filename: file.name,
        streamUrl: blobUrl,
        durationSec: 0,
        fileSize: file.size,
        origin: 'upload',
      });
    } catch (err: any) {
      setSourceError(err?.message || 'Gagal membaca file audio yang diunggah.');
    } finally {
      setIsUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // =========================================================================
  // MENU 1 ACTION: Proses Audio (Siap Suno) — Non-blocking Job + Real-Time Progress
  // =========================================================================
  const handleProcessAudioStudio = async () => {
    if (!sourceAudio?.localPath) {
      setStudioError('Muat audio terlebih dahulu (dari Riset YT, Link YouTube, atau Upload MP3).');
      return;
    }
    setIsProcessingStudio(true);
    setStudioProgressPct(4);
    setStudioStatusText(
      engineMode === 'demucs' && !stems
        ? 'Menyiapkan pemisahan AI Demucs 4-Stem...'
        : 'Menyiapkan resintesis cepat Audio Studio...'
    );
    setStudioJobId(null);
    setStudioError(null);
    setStudioOutput(null);

    try {
      const activePreset = ANTI_FINGERPRINT_PRESETS.find((p) => p.id === selectedPresetId);
      const effectiveMode: 'fast_dsp' | 'demucs' =
        engineMode === 'demucs' && (engines?.demucsAvailable || Boolean(stems)) ? 'demucs' : 'fast_dsp';
      const startResp = await fetch('/api/overstem/audio-studio/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          localPath: sourceAudio.localPath,
          originalFilename: sourceAudio.filename,
          vocalStemPath: stems?.vocals?.localPath || '',
          drumsStemPath: stems?.drums?.localPath || '',
          bassStemPath: stems?.bass?.localPath || '',
          otherStemPath: stems?.other?.localPath || '',
          musicStemPaths: stems
            ? [stems.drums.localPath, stems.bass.localPath, stems.other.localPath]
            : [],
          cachedSeparationEngine: separateEngine || '',
          engineMode: effectiveMode,
          presetLabel: activePreset?.label || 'Custom',
          vocalMode,
          musicVolume,
          vocalVolume,
          keyTranspose,
          tempoStretch,
          dspCloaking,
          phasePolarityMode,
          introTrimSec,
          vocalFormant,
          targetBitrateKbps: 160,
          outputName: sourceAudio.title || 'Audio_Studio',
        }),
      });
      const startData = await startResp.json();
      if (!startResp.ok || !startData?.success || !startData?.jobId) {
        throw new Error(startData?.error || 'Gagal memulai pemrosesan Audio Studio Anti-Fingerprint.');
      }
      setStudioJobId(startData.jobId);
      const data = await pollOverstemJob(startData.jobId, (pct, text) => {
        setStudioProgressPct(pct);
        if (text) setStudioStatusText(text);
      });
      if (!data?.success) {
        throw new Error(data?.error || 'Gagal memproses Audio Studio Anti-Fingerprint.');
      }
      if (data.stems) {
        setStems(data.stems);
        setSeparateEngine(data.separationEngine || 'demucs');
        setSeparateNote(data.separationNote || null);
        setTranscribeTarget('vocals');
      }
      setStudioOutput(data);
    } catch (err: any) {
      if (!err?.cancelled) {
        setStudioError(err?.message || 'Terjadi kesalahan saat memproses Audio Studio.');
      }
    } finally {
      setIsProcessingStudio(false);
      setStudioJobId(null);
      setStudioProgressPct(0);
      setStudioStatusText('');
    }
  };

  // =========================================================================
  // MENU 2 ACTIONS: Gemini Key Vault + Ambil Lirik + Inject BOM + Copy/Download
  // =========================================================================
  const resolveAndPersistGeminiKey = (): string => {
    const trimmedDraft = geminiKeyDraft.trim();
    if (geminiKeyList.length <= 1) {
      if (trimmedDraft && trimmedDraft !== (geminiKeyList[0] || '')) {
        onUpdateCustomGeminiApiKey(trimmedDraft);
        return trimmedDraft;
      }
      return trimmedDraft || customGeminiApiKey;
    }
    if (trimmedDraft) {
      const merged = appendApiKeysToPool(customGeminiApiKey, trimmedDraft).merged;
      onUpdateCustomGeminiApiKey(merged);
      setGeminiKeyDraft('');
      return merged;
    }
    return customGeminiApiKey;
  };

  const handleSaveInlineGeminiKey = () => {
    const trimmedDraft = geminiKeyDraft.trim();
    if (geminiKeyList.length <= 1) {
      onUpdateCustomGeminiApiKey(trimmedDraft);
      setGeminiSaveNotice(
        trimmedDraft
          ? 'API Key Gemini tersimpan ke lokal drive & otomatis masuk ke Pengaturan!'
          : 'API Key Gemini dikosongkan.'
      );
    } else if (trimmedDraft) {
      const { merged, addedCount } = appendApiKeysToPool(customGeminiApiKey, trimmedDraft);
      onUpdateCustomGeminiApiKey(merged);
      setGeminiKeyDraft('');
      setGeminiSaveNotice(
        addedCount > 0
          ? `+${addedCount} API Key Gemini ditambahkan ke lokal drive & daftar rotasi!`
          : 'API Key tersebut sudah ada di daftar.'
      );
    }
    setGeminiCheckState({ checking: false, active: null, message: '' });
    setTimeout(() => setGeminiSaveNotice(null), 3200);
  };

  const handleCheckInlineGeminiKey = async () => {
    const effective = resolveAndPersistGeminiKey();
    setGeminiCheckState({ checking: true, active: null, message: 'Memeriksa API Key Gemini...' });
    try {
      const resp = await fetch('/api/settings/check-api-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'gemini', apiKey: effective }),
      });
      const data = await resp.json();
      setGeminiCheckState({
        checking: false,
        active: Boolean(data?.active),
        message: data?.message || (data?.active ? 'API Key Gemini Aktif!' : 'API Key Gemini tidak valid.'),
      });
    } catch (err: any) {
      setGeminiCheckState({
        checking: false,
        active: false,
        message: err?.message || 'Gagal memeriksa API Key Gemini.',
      });
    }
  };

  const handleFetchLyricsFromAudio = async () => {
    const targetPath =
      transcribeTarget === 'vocals' && stems?.vocals?.localPath
        ? stems.vocals.localPath
        : sourceAudio?.localPath || '';
    if (!targetPath) {
      setLyricsError('Muat lagu terlebih dahulu di Menu 1 (Audio Studio) atau unggah MP3 agar bisa diambil liriknya.');
      return;
    }

    const effectiveGeminiKey = resolveAndPersistGeminiKey();

    setIsTranscribingLyrics(true);
    setLyricsError(null);
    setLyricsStatus(null);

    try {
      const resp = await fetch('/api/overstem/lyrics/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          localPath: targetPath,
          languageHint: lyricsLangHint,
          customGeminiApiKey: effectiveGeminiKey,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || 'Gagal mengambil lirik dari audio.');
      }
      setOriginalLyrics(data.lyrics || '');
      setLyricsStatus(
        `Lirik asli berhasil diambil (${data.model || 'Gemini AI'}). Silakan edit jika perlu, lalu klik "Inject Lirik".`
      );
    } catch (err: any) {
      setLyricsError(err?.message || 'Gagal mengambil lirik dengan Gemini.');
    } finally {
      setIsTranscribingLyrics(false);
    }
  };

  const handleGenerateNewLyrics = async () => {
    if (!lyricsTheme.trim()) {
      setLyricsError('Masukkan tema atau cerita lagu terlebih dahulu.');
      return;
    }
    const effectiveGeminiKey = resolveAndPersistGeminiKey();

    setIsGeneratingLyrics(true);
    setLyricsError(null);
    setLyricsStatus(null);

    try {
      const resp = await fetch('/api/overstem/lyrics/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          theme: lyricsTheme.trim(),
          genre: lyricsGenre,
          mood: lyricsMood,
          language: lyricsLanguage,
          customGeminiApiKey: effectiveGeminiKey,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || 'Gagal membuat lirik baru.');
      }
      setOriginalLyrics(data.lyrics || '');
      setLyricsStatus(`Lirik baru berhasil dibuat (${lyricsGenre} · ${lyricsMood}).`);
    } catch (err: any) {
      setLyricsError(err?.message || 'Gagal membuat lirik dengan Gemini.');
    } finally {
      setIsGeneratingLyrics(false);
    }
  };

  const handleInjectBomLyrics = () => {
    if (!originalLyrics.trim()) {
      setLyricsError('Bidang Lirik Asli masih kosong. Klik "Ambil Lirik" atau ketik/tempel lirik terlebih dahulu.');
      return;
    }
    setLyricsError(null);
    const { result, bomCount } = injectBomAntiDetection(originalLyrics);
    setInjectedLyrics(result);
    setInjectedBomCount(bomCount);
    setLyricsStatus(
      `Injeksi Byte Order Mark (BOM \\uFEFF) selesai: ${bomCount} karakter anti-deteksi disisipkan. Siap disalin ke Suno!`
    );
  };

  const handleClearAllLyrics = () => {
    setOriginalLyrics('');
    setInjectedLyrics('');
    setInjectedBomCount(0);
    setLyricsError(null);
    setLyricsStatus(null);
    setCopiedOriginal(false);
    setCopiedInjected(false);
  };

  const handleCopyText = (text: string, target: 'original' | 'injected') => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    if (target === 'original') {
      setCopiedOriginal(true);
      setTimeout(() => setCopiedOriginal(false), 1800);
    } else {
      setCopiedInjected(true);
      setTimeout(() => setCopiedInjected(false), 1800);
    }
  };

  const handleDownloadTxt = (text: string, suffix: string) => {
    if (!text.trim()) return;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const baseName = (sourceAudio?.title || exportOutputName || 'lirik_overstem')
      .replace(/[^a-zA-Z0-9_\-]/g, '_')
      .slice(0, 50);
    a.download = `${baseName}_${suffix}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // =========================================================================
  // MENU 3 ACTIONS: Separate 4 Stems + Mixing + Render Karaoke + Optional RVC
  // =========================================================================
  const runSeparateStems = async (): Promise<{
    vocals: OverstemAudioAsset;
    drums: OverstemAudioAsset;
    bass: OverstemAudioAsset;
    other: OverstemAudioAsset;
  } | null> => {
    if (!sourceAudio?.localPath) {
      setSeparateError('Muat audio MP3 terlebih dahulu (dari Riset YT, Link YouTube, atau Upload MP3).');
      return null;
    }
    setIsSeparating(true);
    setSeparateProgressPct(5);
    setSeparateStatusText('Memulai pemisahan 4 stems...');
    setSeparateJobId(null);
    setSeparateError(null);
    setSeparateNote(null);
    setRvcResult(null);
    setMixedOutput(null);

    try {
      const startResp = await fetch('/api/overstem/separate-start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          localPath: sourceAudio.localPath,
          originalFilename: sourceAudio.filename,
        }),
      });
      const startData = await startResp.json();
      if (!startResp.ok || !startData?.success || !startData?.jobId) {
        throw new Error(startData?.error || 'Gagal memulai pemisahan stem audio.');
      }
      setSeparateJobId(startData.jobId);
      const data = await pollOverstemJob(startData.jobId, (pct, text) => {
        setSeparateProgressPct(pct);
        if (text) setSeparateStatusText(text);
      });
      if (!data?.success || !data?.stems) {
        throw new Error(data?.error || 'Gagal memisahkan stem audio.');
      }
      setStems(data.stems);
      setSeparateEngine(data.engine || '');
      setSeparateNote(data.engineNote || null);
      setTranscribeTarget('vocals');
      setMixConfig({
        vocals: { enabled: true, volume: 1.0 },
        bass: { enabled: true, volume: 1.0 },
        drums: { enabled: true, volume: 1.0 },
        other: { enabled: true, volume: 1.0 },
        rvc: { enabled: false, volume: 1.05 },
      });
      return data.stems;
    } catch (err: any) {
      if (!err?.cancelled) {
        setSeparateError(err?.message || 'Gagal menjalankan pemisahan 4 stem.');
      }
      return null;
    } finally {
      setIsSeparating(false);
      setSeparateJobId(null);
      setSeparateProgressPct(0);
      setSeparateStatusText('');
    }
  };

  const handleConvertVocalRvc = async () => {
    const vocalPath = stems?.vocals?.localPath || sourceAudio?.localPath || '';
    if (!vocalPath) {
      setRvcError('Pisahkan stem atau muat file audio terlebih dahulu sebelum konversi RVC.');
      return;
    }
    setIsConvertingRvc(true);
    setRvcError(null);
    setRvcNote(null);

    try {
      const resp = await fetch('/api/overstem/rvc-convert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          localPath: vocalPath,
          instrument: rvcInstrument,
          semitone,
          indexStrength,
          consonantProtect,
          customModelPath: customModelPath.trim(),
          customIndexPath: customIndexPath.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || 'Gagal mengonversi vokal menjadi instrumen.');
      }
      setRvcResult({
        token: data.token,
        localPath: data.localPath,
        filename: data.filename,
        fileSize: data.fileSize,
        durationSec: data.durationSec,
        streamUrl: data.streamUrl,
        downloadUrl: data.downloadUrl,
        instrument: data.instrument || rvcInstrument,
        semitone: data.semitone ?? semitone,
      });
      setRvcNote(data.engineNote || null);
      setMixConfig((prev) => ({
        ...prev,
        vocals: { ...prev.vocals, enabled: false },
        rvc: { enabled: true, volume: 1.05 },
      }));
    } catch (err: any) {
      setRvcError(err?.message || 'Konversi RVC gagal dijalankan.');
    } finally {
      setIsConvertingRvc(false);
    }
  };

  const availableMixTracks = useMemo(() => {
    const list: Array<{
      key: 'vocals' | 'bass' | 'drums' | 'other' | 'rvc';
      label: string;
      badge: string;
      accent: string;
      asset: OverstemAudioAsset | null;
    }> = [
      {
        key: 'vocals',
        label: 'Vokal',
        badge: 'VOKAL',
        accent: 'text-pink-300',
        asset: stems?.vocals || null,
      },
      {
        key: 'bass',
        label: 'Bass',
        badge: 'BASS',
        accent: 'text-cyan-300',
        asset: stems?.bass || null,
      },
      {
        key: 'drums',
        label: 'Drum',
        badge: 'DRUM',
        accent: 'text-orange-300',
        asset: stems?.drums || null,
      },
      {
        key: 'other',
        label: 'Melodi (Other)',
        badge: 'MELODI',
        accent: 'text-emerald-300',
        asset: stems?.other || null,
      },
      ...(rvcResult
        ? [
            {
              key: 'rvc' as const,
              label: `Instrumen RVC (${rvcResult.instrument === 'violin' ? 'Violin' : 'Saxophone'} ${
                rvcResult.semitone >= 0 ? `+${rvcResult.semitone}` : rvcResult.semitone
              } st)`,
              badge: 'RVC',
              accent: 'text-amber-300',
              asset: rvcResult,
            },
          ]
        : []),
    ];
    return list;
  }, [stems, rvcResult]);

  const checkedMixCount = useMemo(
    () => availableMixTracks.filter((t) => t.asset && mixConfig[t.key].enabled).length,
    [availableMixTracks, mixConfig]
  );

  const handleMixAndExportMp3 = async () => {
    const selectedTracks = availableMixTracks
      .filter((t) => t.asset && mixConfig[t.key].enabled)
      .map((t) => ({
        id: t.key,
        label: t.label,
        localPath: t.asset!.localPath,
        volume: mixConfig[t.key].volume,
        enabled: true,
      }));

    if (selectedTracks.length === 0) {
      setMixError('Pisahkan 4 stems lalu centang minimal 1 trek untuk dirender.');
      return;
    }

    setIsMixingExport(true);
    setMixError(null);
    setSentNotice(null);

    try {
      const resp = await fetch('/api/overstem/mix-export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tracks: selectedTracks,
          outputName: exportOutputName.trim() || 'Overstem_Mix',
          phaseInvertLR: mixPhaseInvertLR,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || 'Gagal mencampur dan merender audio MP3 320k.');
      }
      setMixedOutput({ ...data, isKaraoke: false });
    } catch (err: any) {
      setMixError(err?.message || 'Gagal melakukan render mixing.');
    } finally {
      setIsMixingExport(false);
    }
  };

  // Quick-Access: Render Karaoke (Tanpa Vokal — otomatis Bass + Drum + Melodi)
  const handleQuickRenderKaraoke = async () => {
    if (!sourceAudio?.localPath && !stems) {
      setMixError('Muat lagu terlebih dahulu di Menu 1 (Audio Studio) atau unggah MP3 untuk Render Karaoke.');
      return;
    }

    setIsRenderingKaraoke(true);
    setMixError(null);
    setSentNotice(null);

    try {
      let currentStems = stems;
      if (!currentStems) {
        currentStems = await runSeparateStems();
        if (!currentStems) {
          throw new Error('Gagal memisahkan stem untuk membuat versi Karaoke.');
        }
      }

      // Sync mixer toggles to Karaoke preset (Vokal OFF, Bass + Drum + Melodi ON)
      setMixConfig((prev) => ({
        ...prev,
        vocals: { ...prev.vocals, enabled: false },
        bass: { ...prev.bass, enabled: true },
        drums: { ...prev.drums, enabled: true },
        other: { ...prev.other, enabled: true },
      }));

      const karaokeTracks = [
        { id: 'bass', label: 'Bass', localPath: currentStems.bass.localPath, volume: mixConfig.bass.volume, enabled: true },
        { id: 'drums', label: 'Drum', localPath: currentStems.drums.localPath, volume: mixConfig.drums.volume, enabled: true },
        { id: 'other', label: 'Melodi (Other)', localPath: currentStems.other.localPath, volume: mixConfig.other.volume, enabled: true },
      ];

      const baseName = (sourceAudio?.title || exportOutputName || 'Overstem')
        .replace(/[^a-zA-Z0-9_\-\s]/g, '')
        .trim()
        .replace(/\s+/g, '_')
        .slice(0, 40);

      const resp = await fetch('/api/overstem/mix-export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tracks: karaokeTracks,
          outputName: `${baseName || 'Overstem'}_Karaoke_NoVocal`,
          phaseInvertLR: mixPhaseInvertLR,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || 'Gagal merender audio Karaoke.');
      }
      setMixedOutput({ ...data, isKaraoke: true });
    } catch (err: any) {
      setMixError(err?.message || 'Gagal merender Karaoke (Tanpa Vokal).');
    } finally {
      setIsRenderingKaraoke(false);
    }
  };

  // Helper: Send any rendered Overstem MP3 to Workspace / Mastering / Song Maker Cover
  const buildWorkspaceTrackFromAsset = (asset: OverstemAudioAsset): AudioTrack => ({
    id: `overstem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: asset.filename.replace(/\.[^.]+$/, ''),
    url: asset.streamUrl,
    localPath: asset.localPath,
    duration: Math.max(1, Math.round(asset.durationSec || 180)),
    volume: 1.0,
    isMuted: false,
    order: workspaceAudioCount,
  });

  const handleSendAsset = (asset: OverstemAudioAsset, dest: 'cover' | 'mastering' | 'workspace') => {
    if (dest === 'cover' && onSendToSongMakerCover) {
      onSendToSongMakerCover({
        localPath: asset.localPath,
        filename: asset.filename,
        streamUrl: asset.streamUrl,
        durationSec: asset.durationSec,
      });
      return;
    }
    const track = buildWorkspaceTrackFromAsset(asset);
    if (dest === 'mastering' && onSendAudioToMastering) {
      onSendAudioToMastering(track);
      return;
    }
    onSendAudioToWorkspace(track);
    setSentNotice(`"${asset.filename}" ditambahkan ke Audio Workspace!`);
    setTimeout(() => setSentNotice(null), 3500);
  };

  return (
    <div className="max-w-[1600px] w-full mx-auto px-4 lg:px-6 py-4 flex flex-col gap-5 pb-16">
      {/* Hidden Global Audio File Picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg,.aac"
        onChange={handleUploadLocalFile}
        className="hidden"
      />

      {/* Top Studio Header + 3 Sub-Menu Tabs */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 lg:p-5 flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500 to-teal-400 flex items-center justify-center text-neutral-950 shadow-md">
                <Layers className="w-4 h-4" />
              </div>
              <h1 className="text-lg font-extrabold text-white tracking-tight">Overstem Studio</h1>
              <span className="px-2 py-0.5 rounded-md bg-violet-500/15 border border-violet-500/35 text-violet-300 text-[10px] font-bold uppercase tracking-wider">
                Audio Studio · Studio Lirik · Master Stems
              </span>
            </div>
            <p className="text-xs text-neutral-400 max-w-3xl">
              Pemrosesan audio vokal asli anti-fingerprint siap Suno, pengambilan &amp; injeksi BOM lirik anti-deteksi (Gemini AI), serta pemisahan 4 stems, mixing, dan render karaoke cepat.
            </p>
          </div>

          {/* Engine Readiness Strip */}
          <div className="flex flex-wrap items-center gap-2 text-[11px] shrink-0">
            <div className="px-2.5 py-1.5 rounded-lg bg-neutral-950 border border-neutral-800 flex items-center gap-1.5 text-neutral-300">
              <span className={`w-2 h-2 rounded-full ${engines?.ffmpegAvailable !== false ? 'bg-emerald-400' : 'bg-red-400'}`} />
              <span>
                DSP:{' '}
                <strong className="text-white">
                  {engines?.ffmpegAvailable !== false ? 'FFmpeg Aktif' : 'Belum Ada'}
                </strong>
              </span>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-neutral-950 border border-neutral-800 flex items-center gap-1.5 text-neutral-300">
              <span className={`w-2 h-2 rounded-full ${engines?.demucsAvailable ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              <span>
                Stems:{' '}
                <strong className="text-white">
                  {engines?.demucsAvailable ? 'Demucs AI' : '4-Stem Engine'}
                </strong>
              </span>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-neutral-950 border border-neutral-800 flex items-center gap-1.5 text-neutral-300">
              <span className={`w-2 h-2 rounded-full ${isGeminiReady ? 'bg-emerald-400' : 'bg-red-400'}`} />
              <span>
                Gemini:{' '}
                <strong className="text-white">
                  {isGeminiReady
                    ? geminiKeyList.length > 1
                      ? `Siap (${geminiKeyList.length} Key)`
                      : 'Siap'
                    : 'Isi API Key'}
                </strong>
              </span>
            </div>
          </div>
        </div>

        {/* 3 Main Sub-Menu Navigation Tabs */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-2 border-t border-neutral-800">
          <button
            type="button"
            onClick={() => setActiveSubTab('audio_studio')}
            className={`p-3 rounded-xl border text-left transition-all flex items-center gap-3 ${
              activeSubTab === 'audio_studio'
                ? 'bg-violet-500/15 border-violet-400 text-white shadow-lg shadow-violet-500/10'
                : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200 hover:border-neutral-700'
            }`}
          >
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                activeSubTab === 'audio_studio'
                  ? 'bg-violet-500 text-neutral-950'
                  : 'bg-neutral-900 text-violet-400 border border-neutral-800'
              }`}
            >
              <Shield className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold flex items-center gap-1.5">
                <span className="font-mono text-[10px] opacity-75">MENU 1</span>
                <span>Audio Studio</span>
              </div>
              <div className="text-[11px] text-neutral-400 truncate">
                Pemrosesan audio vokal asli anti-fingerprint (Siap Suno)
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('studio_lirik')}
            className={`p-3 rounded-xl border text-left transition-all flex items-center gap-3 ${
              activeSubTab === 'studio_lirik'
                ? 'bg-cyan-500/15 border-cyan-400 text-white shadow-lg shadow-cyan-500/10'
                : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200 hover:border-neutral-700'
            }`}
          >
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                activeSubTab === 'studio_lirik'
                  ? 'bg-cyan-500 text-neutral-950'
                  : 'bg-neutral-900 text-cyan-400 border border-neutral-800'
              }`}
            >
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold flex items-center gap-1.5">
                <span className="font-mono text-[10px] opacity-75">MENU 2</span>
                <span>Studio Lirik</span>
              </div>
              <div className="text-[11px] text-neutral-400 truncate">
                Ambil lirik (Gemini) &amp; injeksi Byte Order Mark anti-deteksi
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('master_stems')}
            className={`p-3 rounded-xl border text-left transition-all flex items-center gap-3 ${
              activeSubTab === 'master_stems'
                ? 'bg-emerald-500/15 border-emerald-400 text-white shadow-lg shadow-emerald-500/10'
                : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200 hover:border-neutral-700'
            }`}
          >
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                activeSubTab === 'master_stems'
                  ? 'bg-emerald-500 text-neutral-950'
                  : 'bg-neutral-900 text-emerald-400 border border-neutral-800'
              }`}
            >
              <Sliders className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold flex items-center gap-1.5">
                <span className="font-mono text-[10px] opacity-75">MENU 3</span>
                <span>Master Stems</span>
              </div>
              <div className="text-[11px] text-neutral-400 truncate">
                Pisah 4 Stems (Vokal, Bass, Drum, Melodi), Mixing &amp; Karaoke
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Incoming YouTube Link Banner from Riset YT */}
      {incomingNotice && (
        <div className="p-3.5 bg-violet-500/15 border border-violet-400/40 rounded-xl text-xs text-violet-200 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <Youtube className="w-4 h-4 text-violet-300 shrink-0" />
            <span>{incomingNotice}</span>
          </div>
          <button
            type="button"
            onClick={handleFetchYoutubeAudio}
            disabled={isFetchingYoutube}
            className="px-3 py-1.5 bg-violet-500 hover:bg-violet-400 text-neutral-950 font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            {isFetchingYoutube ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>Ambil Audio Sekarang</span>
          </button>
        </div>
      )}

      {/* Compact Active Source Strip when in Menu 2 or Menu 3 */}
      {activeSubTab !== 'audio_studio' && (
        <div className="px-4 py-2.5 bg-neutral-900 border border-neutral-800 rounded-xl flex items-center justify-between gap-3 flex-wrap text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <Music className="w-4 h-4 text-violet-400 shrink-0" />
            {sourceAudio ? (
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <span className="text-neutral-400">Lagu Aktif:</span>
                <strong className="text-white truncate max-w-[320px]">{sourceAudio.title}</strong>
                {sourceAudio.durationSec > 0 && (
                  <span className="font-mono text-[11px] text-neutral-400">
                    ({formatDuration(sourceAudio.durationSec)})
                  </span>
                )}
              </div>
            ) : (
              <span className="text-amber-300">
                Belum ada lagu dimuat. Muat dari Menu 1 (Audio Studio) atau unggah MP3 langsung di sini.
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploadingFile}
              className="px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-200 rounded-lg text-[11px] font-bold flex items-center gap-1.5"
            >
              {isUploadingFile ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
              <span>{sourceAudio ? 'Ganti MP3' : 'Upload MP3'}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('audio_studio')}
              className="px-2.5 py-1 bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/35 text-violet-200 rounded-lg text-[11px] font-bold"
            >
              Link YT / Riset YT
            </button>
          </div>
        </div>
      )}

      {sentNotice && (
        <div className="px-4 py-2.5 bg-emerald-500/15 border border-emerald-500/35 rounded-xl text-xs text-emerald-300 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {sentNotice}
          </span>
          <button
            type="button"
            onClick={onOpenWorkspaceAudio}
            className="px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 rounded-lg font-bold text-[11px]"
          >
            Buka Workspace Audio
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MENU 1: AUDIO STUDIO (Pemrosesan Audio Vokal Asli Anti-Fingerprint)   */}
      {/* ===================================================================== */}
      {activeSubTab === 'audio_studio' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* LEFT 5 COLS: (a) Sumber Audio + Preview + Hasil Proses */}
          <div className="xl:col-span-5 flex flex-col gap-5">
            {/* (a) Ambil Link Riset YT / Tempel Link YouTube / Upload MP3 */}
            <section className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 lg:p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2 border-b border-neutral-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-md bg-violet-500/20 border border-violet-400/40 text-violet-300 font-mono font-extrabold text-xs flex items-center justify-center">
                    a
                  </span>
                  <div>
                    <h2 className="text-sm font-bold text-white">Sumber Audio Lagu</h2>
                    <p className="text-[11px] text-neutral-400">
                      Ambil dari Riset YT, tempel link YouTube, atau upload MP3 lokal.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setSourceMode('youtube')}
                  className={`px-2.5 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    sourceMode === 'youtube'
                      ? 'bg-violet-500/20 border-violet-400 text-violet-200'
                      : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Link YouTube</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode('riset_yt')}
                  className={`px-2.5 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    sourceMode === 'riset_yt'
                      ? 'bg-violet-500/20 border-violet-400 text-violet-200'
                      : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  <FileAudio className="w-3.5 h-3.5" />
                  <span>Riset YT ({risetAudioItems.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode('upload')}
                  className={`px-2.5 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    sourceMode === 'upload'
                      ? 'bg-violet-500/20 border-violet-400 text-violet-200'
                      : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload MP3</span>
                </button>
              </div>

              {sourceMode === 'youtube' && (
                <div className="flex flex-col gap-2">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      ref={youtubeInputRef}
                      type="text"
                      value={youtubeUrl}
                      onChange={(e) => setYoutubeUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleFetchYoutubeAudio();
                      }}
                      placeholder="https://www.youtube.com/watch?v=... (atau dari tombol Overstem di Riset YT)"
                      className="flex-1 px-3 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-violet-400"
                    />
                    <button
                      type="button"
                      disabled={isFetchingYoutube}
                      onClick={handleFetchYoutubeAudio}
                      className="px-3.5 py-2 bg-violet-500 hover:bg-violet-400 disabled:opacity-50 text-neutral-950 font-extrabold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      {isFetchingYoutube ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>{fetchProgressPct > 0 ? `${fetchProgressPct}%` : 'Mengambil...'}</span>
                        </>
                      ) : (
                        <>
                          <Download className="w-3.5 h-3.5" />
                          <span>Ambil Audio</span>
                        </>
                      )}
                    </button>
                  </div>

                  {isFetchingYoutube && (
                    <div className="p-2.5 bg-neutral-950 border border-violet-500/30 rounded-lg flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-violet-200 font-medium truncate">
                          {fetchStatusText || 'Mengunduh stream audio YouTube...'}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-bold text-violet-300 tabular-nums">
                            {fetchProgressPct}%
                          </span>
                          {fetchJobId && (
                            <button
                              type="button"
                              onClick={() => handleCancelOverstemJob(fetchJobId)}
                              className="px-1.5 py-0.5 rounded bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 text-[10px] font-bold flex items-center gap-0.5"
                            >
                              <X className="w-3 h-3" />
                              <span>Batal</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="w-full h-1.5 bg-neutral-900 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-violet-500 to-cyan-400 transition-all duration-200"
                          style={{ width: `${Math.max(4, Math.min(100, fetchProgressPct))}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {sourceMode === 'riset_yt' && (
                <div className="flex flex-col gap-2">
                  {risetAudioItems.length === 0 ? (
                    <div className="p-4 rounded-lg bg-neutral-950 border border-dashed border-neutral-800 text-center text-xs text-neutral-400">
                      Belum ada file MP3 hasil unduhan dari menu <strong className="text-neutral-200">Riset YT</strong>.
                      Unduh MP3 di Riset YT atau klik tombol <strong className="text-violet-300">Overstem</strong> pada video musik &lt; 10 menit.
                    </div>
                  ) : (
                    <div className="max-h-48 overflow-y-auto flex flex-col gap-1.5 pr-1">
                      {risetAudioItems.map((item) => {
                        const isSelected = sourceAudio?.localPath === item.outputPath;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectRisetAudio(item)}
                            className={`w-full text-left px-3 py-2 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                              isSelected
                                ? 'bg-violet-500/15 border-violet-400 text-white'
                                : 'bg-neutral-950 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">{item.title || item.filename}</div>
                              <div className="text-[10px] text-neutral-500 font-mono truncate">
                                {item.format.toUpperCase()} · {formatDuration(item.durationSec)} · {formatBytes(item.fileSizeBytes)}
                              </div>
                            </div>
                            <span className="text-[10px] px-2 py-0.5 rounded bg-neutral-800 text-violet-300 font-bold shrink-0">
                              {isSelected ? 'Aktif' : 'Pilih'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {sourceMode === 'upload' && (
                <button
                  type="button"
                  disabled={isUploadingFile}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-6 px-4 rounded-xl bg-neutral-950 hover:bg-neutral-900 border border-dashed border-neutral-700 hover:border-violet-400/60 transition-colors flex flex-col items-center justify-center gap-2 text-xs text-neutral-300"
                >
                  {isUploadingFile ? (
                    <>
                      <Loader2 className="w-6 h-6 text-violet-400 animate-spin" />
                      <span>Mengunggah audio ke staging lokal...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-6 h-6 text-violet-400" />
                      <span className="font-bold text-white">Klik untuk Upload File MP3 / WAV / M4A</span>
                      <span className="text-[11px] text-neutral-500">
                        Langsung dipakai di Audio Studio, Studio Lirik &amp; Master Stems
                      </span>
                    </>
                  )}
                </button>
              )}

              {sourceError && (
                <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-xs text-red-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{sourceError}</span>
                </div>
              )}

              {sourceAudio && (
                <div className="p-3 bg-neutral-950 border border-violet-500/30 rounded-xl flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                        <Music className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                        <span className="truncate">{sourceAudio.title}</span>
                      </div>
                      <div className="text-[10px] text-neutral-400 font-mono">
                        {sourceAudio.filename}
                        {sourceAudio.durationSec > 0 ? ` · ${formatDuration(sourceAudio.durationSec)}` : ''}
                        {sourceAudio.fileSize > 0 ? ` · ${formatBytes(sourceAudio.fileSize)}` : ''}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold shrink-0">
                      Siap Diproses
                    </span>
                  </div>
                  {sourceAudio.streamUrl && (
                    <audio key={sourceAudio.streamUrl} controls src={sourceAudio.streamUrl} className="w-full h-9" />
                  )}
                </div>
              )}
            </section>

            {/* Hasil Output Audio Studio (Siap Suno) */}
            {studioOutput && (
              <section className="bg-emerald-500/10 border border-emerald-500/35 rounded-xl p-4 lg:p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Audio Siap Cover Suno ({studioOutput.bitrate})</span>
                  </div>
                  <a
                    href={studioOutput.downloadUrl}
                    download={studioOutput.filename}
                    className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-extrabold text-xs rounded-lg flex items-center gap-1.5 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download MP3</span>
                  </a>
                </div>

                <div className="text-[11px] text-neutral-300 font-mono truncate">
                  {studioOutput.filename} · {formatDuration(studioOutput.durationSec)} ·{' '}
                  {formatBytes(studioOutput.fileSize)}
                </div>

                <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                  <span className="px-2 py-0.5 rounded bg-violet-500/20 border border-violet-400/40 text-violet-200 font-bold">
                    {studioOutput.separationEngine === 'demucs'
                      ? 'Stem AI Demucs'
                      : studioOutput.separationEngine === 'cached_stems'
                      ? '4-Stem Demucs (Cache)'
                      : 'Turbo DSP Split-Phase G1 Pro'}{' '}
                    + Resintesis Stereo Ekstrem
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 font-bold">
                    MP3 {studioOutput.bitrate || '160 kbps'}
                  </span>
                  {(studioOutput.phasePolarityMode || studioOutput.appliedSettings.phasePolarityMode) !== 'normal_stereo' && (
                    <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 font-bold">
                      {(studioOutput.phasePolarityMode || studioOutput.appliedSettings.phasePolarityMode) === 'split_drums_mid'
                        ? 'Split-Phase G1 Pro (Drum Mid · Vokal/Musik L=-R)'
                        : '180° Polaritas (L = -R · Anti-Mono)'}
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded bg-neutral-950/80 border border-emerald-500/30 text-emerald-200">
                    Key: {studioOutput.appliedSettings.keyTranspose >= 0 ? `+${studioOutput.appliedSettings.keyTranspose}` : studioOutput.appliedSettings.keyTranspose}st
                  </span>
                  <span className="px-2 py-0.5 rounded bg-neutral-950/80 border border-emerald-500/30 text-emerald-200">
                    Tempo: {studioOutput.appliedSettings.tempoStretch.toFixed(3)}x
                  </span>
                  <span className="px-2 py-0.5 rounded bg-neutral-950/80 border border-emerald-500/30 text-emerald-200">
                    Trim: {studioOutput.appliedSettings.introTrimSec}s
                  </span>
                  <span className="px-2 py-0.5 rounded bg-neutral-950/80 border border-emerald-500/30 text-emerald-200">
                    Formant: {studioOutput.appliedSettings.vocalFormant.toFixed(2)}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-neutral-950/80 border border-emerald-500/30 text-emerald-200">
                    Metadata Stripped
                  </span>
                </div>

                <audio key={studioOutput.token || studioOutput.streamUrl} controls src={studioOutput.streamUrl} className="w-full h-10" />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  {onSendToSongMakerCover && (
                    <button
                      type="button"
                      onClick={() => handleSendAsset(studioOutput, 'cover')}
                      className="px-2.5 py-2 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1"
                    >
                      <Send className="w-3 h-3" />
                      <span>Kirim ke Buat Cover</span>
                    </button>
                  )}
                  {onSendAudioToMastering && (
                    <button
                      type="button"
                      onClick={() => handleSendAsset(studioOutput, 'mastering')}
                      className="px-2.5 py-2 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1"
                    >
                      <Sliders className="w-3 h-3" />
                      <span>Kirim ke Mastering</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSendAsset(studioOutput, 'workspace')}
                    className="px-2.5 py-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1"
                  >
                    <Music className="w-3 h-3" />
                    <span>Ke Workspace</span>
                  </button>
                </div>
              </section>
            )}
          </div>

          {/* RIGHT 7 COLS: (b)-(j) Kontrol Pemrosesan Audio Vokal Asli Anti-Fingerprint */}
          <div className="xl:col-span-7 flex flex-col gap-5">
            <section className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 lg:p-5 flex flex-col gap-5">
              <div className="flex items-center justify-between gap-2 border-b border-neutral-800 pb-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-violet-500/20 border border-violet-400/40 text-violet-300 flex items-center justify-center">
                    <SlidersHorizontal className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white">
                      Audio Studio — Pemrosesan Audio Vokal Asli Anti-Fingerprint
                    </h2>
                    <p className="text-[11px] text-neutral-400">
                      Atur preset anti-fingerprint, mode vokal, transpose, tempo stretch, DSP cloaking, intro trim &amp; formant.
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold">
                  {stems
                    ? '4 Stems Siap · Cache Instan (160 kbps)'
                    : engineMode === 'demucs' && engines?.demucsAvailable
                    ? 'AI Demucs 4-Stem · Presisi (160 kbps)'
                    : 'Turbo DSP 1-Pass · ±5–10 dtk (160 kbps)'}
                </span>
              </div>

              {/* Engine Speed & Quality Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setEngineMode('fast_dsp')}
                  className={`p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 ${
                    engineMode === 'fast_dsp'
                      ? 'bg-emerald-500/15 border-emerald-400 text-white'
                      : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:border-neutral-700'
                  }`}
                >
                  <Zap
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      engineMode === 'fast_dsp' ? 'text-emerald-300' : 'text-neutral-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold flex items-center gap-1.5 flex-wrap">
                      <span>Turbo DSP (Cepat ±5–10 dtk)</span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-mono">
                        REKOMENDASI
                      </span>
                    </div>
                    <div className="text-[10px] text-neutral-400 mt-0.5 leading-snug">
                      Langsung Split-Phase G1 Pro 1-Pass multi-thread tanpa tunggu pemisahan Demucs
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (engines?.demucsAvailable || stems) {
                      setEngineMode('demucs');
                    }
                  }}
                  disabled={!engines?.demucsAvailable && !stems}
                  className={`p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 disabled:opacity-50 disabled:cursor-not-allowed ${
                    engineMode === 'demucs'
                      ? 'bg-violet-500/15 border-violet-400 text-white'
                      : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:border-neutral-700'
                  }`}
                >
                  <Cpu
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      engineMode === 'demucs' ? 'text-violet-300' : 'text-neutral-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold flex items-center gap-1.5 flex-wrap">
                      <span>AI Demucs 4-Stem</span>
                      <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 text-[9px] font-mono">
                        {stems
                          ? 'CACHE SIAP'
                          : engines?.demucsAvailable
                          ? '1–3 MNT'
                          : 'TIDAK TERINSTAL'}
                      </span>
                    </div>
                    <div className="text-[10px] text-neutral-400 mt-0.5 leading-snug">
                      {stems
                        ? 'Pakai 4-stem hasil pemisahan yang sudah tersimpan secara instan'
                        : engines?.demucsAvailable
                        ? 'Pisahkan vokal/drum AI penuh lalu resintesis (otomatis disimpan di cache)'
                        : 'Python Demucs belum terinstal di PC ini — otomatis memakai Turbo DSP'}
                    </div>
                  </div>
                </button>
              </div>

              {/* (b) Preset Anti Fingerprint Dropdown */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-neutral-200 flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 font-mono text-[10px]">b</span>
                  <span>Preset Anti-Fingerprint</span>
                </label>
                <select
                  value={selectedPresetId}
                  onChange={(e) => handleSelectPreset(e.target.value)}
                  className="w-full px-3 py-2.5 bg-neutral-950 border border-violet-500/40 rounded-lg text-xs font-semibold text-white focus:outline-none focus:border-violet-400"
                >
                  {ANTI_FINGERPRINT_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* (c) Pilih Tombol Mode Vokal */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-bold text-neutral-200 flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 font-mono text-[10px]">c</span>
                  <span>Mode Pemrosesan Vokal</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setVocalMode('original_harmonic_0st')}
                    className={`p-3 rounded-xl border text-left transition-all flex items-center gap-2.5 ${
                      vocalMode === 'original_harmonic_0st'
                        ? 'bg-violet-500/15 border-violet-400 text-white'
                        : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:border-neutral-700'
                    }`}
                  >
                    <Mic2
                      className={`w-4 h-4 shrink-0 ${
                        vocalMode === 'original_harmonic_0st' ? 'text-violet-300' : 'text-neutral-500'
                      }`}
                    />
                    <div>
                      <div className="text-xs font-extrabold">Vokal Asli (Harmonik 0ST)</div>
                      <div className="text-[10px] text-neutral-400">
                        Pertahankan kejernihan harmonik vokal asli &amp; pisah fokus vokal/musik
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVocalMode('default_stereo')}
                    className={`p-3 rounded-xl border text-left transition-all flex items-center gap-2.5 ${
                      vocalMode === 'default_stereo'
                        ? 'bg-violet-500/15 border-violet-400 text-white'
                        : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:border-neutral-700'
                    }`}
                  >
                    <Headphones
                      className={`w-4 h-4 shrink-0 ${
                        vocalMode === 'default_stereo' ? 'text-violet-300' : 'text-neutral-500'
                      }`}
                    />
                    <div>
                      <div className="text-xs font-extrabold">Mode Default (Standar Stereo)</div>
                      <div className="text-[10px] text-neutral-400">
                        Pemrosesan full-mix stereo terpadu &amp; kohesif
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* (d) Volume Musik & Volume Vokal */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-bold text-neutral-200 flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 font-mono text-[10px]">d</span>
                      <span>Volume Musik</span>
                    </label>
                    <span className="font-mono font-bold text-violet-300 tabular-nums">
                      {Math.round(musicVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={musicVolume}
                    onChange={(e) => setMusicVolume(Number(e.target.value))}
                    className="w-full accent-violet-400"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-bold text-neutral-200">Volume Vokal</label>
                    <span className="font-mono font-bold text-pink-300 tabular-nums">
                      {Math.round(vocalVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={vocalVolume}
                    onChange={(e) => setVocalVolume(Number(e.target.value))}
                    className="w-full accent-pink-400"
                  />
                </div>
              </div>

              {/* (e) Key Transpose (-2st hingga +2st, Original 0st) */}
              <div className="flex flex-col gap-2 p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-bold text-neutral-200 flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 font-mono text-[10px]">e</span>
                    <span>Key Transpose (-2st hingga +2st)</span>
                  </label>
                  <span className="font-mono font-bold text-amber-300 tabular-nums">
                    {keyTranspose === 0 ? 'Original (0st)' : `${keyTranspose > 0 ? '+' : ''}${keyTranspose}st`}
                  </span>
                </div>
                <input
                  type="range"
                  min={-2}
                  max={2}
                  step={0.5}
                  value={keyTranspose}
                  onChange={(e) => setKeyTranspose(Number(e.target.value))}
                  className="w-full accent-amber-400"
                />
                <div className="flex flex-wrap gap-1.5">
                  {KEY_TRANSPOSE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setKeyTranspose(opt.value)}
                      className={`px-2 py-1 rounded-md text-[10px] font-mono font-bold border transition-colors ${
                        keyTranspose === opt.value
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* (f) Tempo Stretch & (i) Vocal Formant */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-neutral-200 flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 font-mono text-[10px]">f</span>
                    <span>Tempo Stretch</span>
                  </label>
                  <select
                    value={tempoStretch}
                    onChange={(e) => setTempoStretch(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-xs text-white focus:outline-none focus:border-violet-400"
                  >
                    {TEMPO_STRETCH_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-neutral-200 flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 font-mono text-[10px]">i</span>
                    <span>Vocal Formant</span>
                  </label>
                  <select
                    value={vocalFormant}
                    onChange={(e) => setVocalFormant(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-xs text-white focus:outline-none focus:border-violet-400"
                  >
                    {VOCAL_FORMANT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* (g) DSP Cloaking */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-bold text-neutral-200 flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 font-mono text-[10px]">g</span>
                  <span>DSP Cloaking</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {DSP_CLOAKING_OPTIONS.map((cloak) => (
                    <button
                      key={cloak.id}
                      type="button"
                      onClick={() => setDspCloaking(cloak.id)}
                      className={`p-2.5 rounded-xl border text-left transition-all ${
                        dspCloaking === cloak.id
                          ? 'bg-teal-500/15 border-teal-400 text-white'
                          : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:border-neutral-700'
                      }`}
                    >
                      <div className="text-[11px] font-bold leading-snug">{cloak.label}</div>
                      <div className="text-[10px] text-neutral-500 mt-0.5 leading-snug">{cloak.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Pembalikan Polaritas Fase 180° (L = -R) Anti-Mono */}
              <div className="flex flex-col gap-2 p-3.5 bg-neutral-950 border border-cyan-500/30 rounded-xl">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-xs font-bold text-cyan-200 flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Pembalikan Polaritas Fase 180° (L = -R · Eliminasi Mono)</span>
                  </label>
                  <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-300 font-mono text-[10px] font-bold">
                    {phasePolarityMode === 'normal_stereo'
                      ? 'OFF'
                      : phasePolarityMode === 'split_drums_mid'
                      ? 'G1 PRO SPLIT-PHASE AKTIF'
                      : 'L = -R AKTIF'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {PHASE_POLARITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPhasePolarityMode(opt.id)}
                      className={`p-2.5 rounded-lg border text-left transition-all ${
                        phasePolarityMode === opt.id
                          ? 'bg-cyan-500/15 border-cyan-400 text-white'
                          : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:border-neutral-700'
                      }`}
                    >
                      <div className="text-[11px] font-bold leading-snug">{opt.label}</div>
                      <div className="text-[10px] text-neutral-500 mt-0.5 leading-snug">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* (h) Intro Trim (0 - 16 detik) */}
              <div className="flex flex-col gap-2 p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-bold text-neutral-200 flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 font-mono text-[10px]">h</span>
                    <span>Intro Trim (0 – 16 Detik)</span>
                  </label>
                  <span className="font-mono font-bold text-teal-300 tabular-nums">
                    {introTrimSec} detik
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={16}
                  step={1}
                  value={introTrimSec}
                  onChange={(e) => setIntroTrimSec(Number(e.target.value))}
                  className="w-full accent-teal-400"
                />
                <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-neutral-500">
                  {[0, 4, 8, 12, 16].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setIntroTrimSec(sec)}
                      className={`px-2 py-0.5 rounded border ${
                        introTrimSec === sec
                          ? 'bg-teal-500/20 border-teal-400 text-teal-200 font-bold'
                          : 'bg-neutral-900 border-neutral-800 hover:text-white'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              {studioError && (
                <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-xs text-red-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{studioError}</span>
                </div>
              )}

              {isProcessingStudio && (
                <div className="p-3 bg-neutral-950 border border-violet-500/35 rounded-xl flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-violet-200 font-semibold truncate">
                      {studioStatusText || 'Memproses Audio Siap Suno...'}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-bold text-teal-300 tabular-nums">
                        {studioProgressPct}%
                      </span>
                      {studioJobId && (
                        <button
                          type="button"
                          onClick={() => handleCancelOverstemJob(studioJobId)}
                          className="px-2 py-0.5 rounded bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 text-[10px] font-bold flex items-center gap-1"
                        >
                          <X className="w-3 h-3" />
                          <span>Batal</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="w-full h-2 bg-neutral-900 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-violet-500 to-teal-400 transition-all duration-200"
                      style={{ width: `${Math.max(4, Math.min(100, studioProgressPct))}%` }}
                    />
                  </div>
                </div>
              )}

              {/* (j) Proses Audio (Siap Suno) */}
              <button
                type="button"
                disabled={isProcessingStudio || !sourceAudio}
                onClick={handleProcessAudioStudio}
                className="w-full py-3.5 bg-gradient-to-r from-violet-500 to-teal-400 hover:from-violet-400 hover:to-teal-300 disabled:opacity-50 text-neutral-950 font-extrabold text-sm rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-violet-500/15"
              >
                {isProcessingStudio ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      {studioProgressPct > 0
                        ? `Memproses Audio Siap Suno... ${studioProgressPct}%`
                        : 'Memproses Audio Siap Suno (160 kbps)...'}
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Proses Audio (Siap Suno) · Ekstrem Anti-Fingerprint (160 kbps)</span>
                  </>
                )}
              </button>
            </section>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MENU 2: STUDIO LIRIK (Gemini Key + Ambil Lirik + Inject BOM)          */}
      {/* ===================================================================== */}
      {activeSubTab === 'studio_lirik' && (
        <div className="flex flex-col gap-5">
          {/* (a) Input API Key Gemini + Link ke API Key Gemini (Tersimpan Lokal Drive) */}
          <section className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 lg:p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-md bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 font-mono font-extrabold text-xs flex items-center justify-center">
                  a
                </span>
                <Key className="w-4 h-4 text-cyan-400" />
                <h2 className="text-sm font-bold text-white">API Key Gemini AI (Tersimpan di Lokal Drive)</h2>
                {geminiKeyList.length > 0 && (
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold">
                    {geminiKeyList.length} Key Tersimpan
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {onOpenQuickApiModal && (
                  <button
                    type="button"
                    onClick={onOpenQuickApiModal}
                    className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-xs font-bold transition-colors"
                  >
                    + Kelola Multi-Key
                  </button>
                )}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-cyan-500/40 text-cyan-300 text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <span>Dapatkan API Key Gemini</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <input
                  type={showGeminiKey ? 'text' : 'password'}
                  value={geminiKeyDraft}
                  onChange={(e) => setGeminiKeyDraft(e.target.value)}
                  placeholder={
                    geminiKeyList.length > 1
                      ? `${geminiKeyList.length} API Key Gemini aktif di lokal drive (tambah key cadangan di sini...)`
                      : 'Tempel API Key Gemini Anda (AIzaSy...) lalu klik Simpan'
                  }
                  className="w-full pl-3 pr-9 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-xs text-white font-mono placeholder-neutral-500 focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="button"
                  onClick={() => setShowGeminiKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white"
                  title={showGeminiKey ? 'Sembunyikan' : 'Lihat Key'}
                >
                  {showGeminiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleSaveInlineGeminiKey}
                  className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-extrabold text-xs rounded-lg transition-colors"
                >
                  Simpan Lokal
                </button>
                <button
                  type="button"
                  disabled={geminiCheckState.checking}
                  onClick={handleCheckInlineGeminiKey}
                  className="px-3.5 py-2 bg-neutral-950 hover:bg-neutral-800 border border-cyan-500/35 text-cyan-300 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5 disabled:opacity-50"
                >
                  {geminiCheckState.checking ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Activity className="w-3.5 h-3.5" />
                  )}
                  <span>Cek Key</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] text-neutral-500">
              <span>
                API Key otomatis disimpan ke file brankas terenkripsi di lokal drive PC Anda &amp; tersinkron dengan menu{' '}
                <strong className="text-neutral-300">Pengaturan</strong>.
              </span>
              {geminiSaveNotice && (
                <span className="text-emerald-400 font-semibold flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  {geminiSaveNotice}
                </span>
              )}
            </div>

            {geminiCheckState.message && (
              <div
                className={`px-3 py-2 rounded-lg border text-xs flex items-center gap-2 ${
                  geminiCheckState.checking
                    ? 'bg-neutral-950 border-neutral-700 text-neutral-300'
                    : geminiCheckState.active
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-red-500/10 border-red-500/30 text-red-300'
                }`}
              >
                {geminiCheckState.checking ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : geminiCheckState.active ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                )}
                <span>{geminiCheckState.message}</span>
              </div>
            )}
          </section>

          {/* Action Toolbar: (b) Ambil Lirik & (c) Inject Lirik BOM */}
          <section className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 lg:p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800 pb-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={transcribeTarget}
                  onChange={(e) => setTranscribeTarget(e.target.value as 'source' | 'vocals')}
                  className="px-2.5 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-xs text-neutral-200 focus:outline-none"
                >
                  <option value="source">Sumber: Audio MP3 Utama</option>
                  <option value="vocals" disabled={!stems?.vocals}>
                    Sumber: Stem Vokal (Lebih Bersih)
                  </option>
                </select>
                <select
                  value={lyricsLangHint}
                  onChange={(e) => setLyricsLangHint(e.target.value)}
                  className="px-2.5 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-xs text-neutral-200 focus:outline-none"
                >
                  <option value="auto">Bahasa: Otomatis</option>
                  <option value="Bahasa Indonesia">Bahasa Indonesia</option>
                  <option value="English">English</option>
                  <option value="Bahasa Jawa">Bahasa Jawa</option>
                  <option value="Japanese">Japanese</option>
                  <option value="Korean">Korean</option>
                </select>
                <button
                  type="button"
                  disabled={isTranscribingLyrics || !sourceAudio}
                  onClick={handleFetchLyricsFromAudio}
                  className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-neutral-950 font-extrabold text-xs rounded-lg transition-colors flex items-center gap-1.5"
                >
                  {isTranscribingLyrics ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Mengambil Lirik...</span>
                    </>
                  ) : (
                    <>
                      <FileText className="w-3.5 h-3.5" />
                      <span>Ambil Lirik</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAiComposer((v) => !v)}
                  className="px-3 py-2 bg-neutral-950 hover:bg-neutral-800 border border-neutral-700 text-neutral-300 text-xs font-bold rounded-lg flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Buat Lirik Baru (AI)</span>
                  {showAiComposer ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>

                <button
                  type="button"
                  disabled={!originalLyrics && !injectedLyrics}
                  onClick={handleClearAllLyrics}
                  className="px-3 py-2 bg-red-500/15 hover:bg-red-500/25 disabled:opacity-40 border border-red-500/35 text-red-300 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5"
                  title="Hapus semua teks di bidang Lirik Asli dan Hasil Lirik Anti-Deteksi"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Lirik</span>
                </button>

                <button
                  type="button"
                  disabled={!originalLyrics.trim()}
                  onClick={handleInjectBomLyrics}
                  className="px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-40 text-neutral-950 font-extrabold text-xs rounded-lg transition-all flex items-center gap-1.5 shadow-md shadow-amber-500/15"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Inject Lirik (BOM Anti-Deteksi)</span>
                </button>
              </div>
            </div>

            {/* Optional AI Composer Drawer (preserved) */}
            {showAiComposer && (
              <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-3">
                <div className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Generator Lirik Baru (Gemini AI)</span>
                </div>
                <input
                  type="text"
                  value={lyricsTheme}
                  onChange={(e) => setLyricsTheme(e.target.value)}
                  placeholder="Tema / cerita lagu (mis: Rindu hujan sore di kota tua)"
                  className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-cyan-400"
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={lyricsGenre}
                    onChange={(e) => setLyricsGenre(e.target.value)}
                    className="px-2.5 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-xs text-neutral-200 focus:outline-none"
                  >
                    {GENRE_PRESETS.map((g) => (
                      <option key={g} value={g}>
                        Genre: {g}
                      </option>
                    ))}
                  </select>
                  <select
                    value={lyricsMood}
                    onChange={(e) => setLyricsMood(e.target.value)}
                    className="px-2.5 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-xs text-neutral-200 focus:outline-none"
                  >
                    {MOOD_PRESETS.map((m) => (
                      <option key={m} value={m}>
                        Suasana: {m}
                      </option>
                    ))}
                  </select>
                  <select
                    value={lyricsLanguage}
                    onChange={(e) => setLyricsLanguage(e.target.value)}
                    className="px-2.5 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-xs text-neutral-200 focus:outline-none"
                  >
                    <option value="Bahasa Indonesia">Bahasa Indonesia</option>
                    <option value="English">English</option>
                    <option value="Bahasa Jawa">Bahasa Jawa</option>
                    <option value="Campuran Indonesia & Inggris">Campuran ID + EN</option>
                  </select>
                </div>
                <button
                  type="button"
                  disabled={isGeneratingLyrics}
                  onClick={handleGenerateNewLyrics}
                  className="self-end px-4 py-2 bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-bold text-xs rounded-lg flex items-center gap-1.5"
                >
                  {isGeneratingLyrics ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  <span>Generate ke Lirik Asli</span>
                </button>
              </div>
            )}

            {lyricsError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-xs text-red-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{lyricsError}</span>
              </div>
            )}
            {lyricsStatus && (
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-xs text-emerald-300 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{lyricsStatus}</span>
              </div>
            )}

            {/* Side-by-Side 2-Column Lyrics Workspace: Left (Lirik Asli) | Right (Hasil Inject BOM Anti-Deteksi) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* LEFT: Lirik Asli (Editable) */}
              <div className="flex flex-col gap-2 bg-neutral-950 border border-neutral-800 rounded-xl p-3.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-mono text-[10px] font-bold">
                      b
                    </span>
                    <span className="text-xs font-extrabold text-white">Lirik Asli (Bisa Diedit)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {originalLyrics.trim() && (
                      <>
                        <button
                          type="button"
                          onClick={() => setOriginalLyrics((prev) => syllabifyLyrics(prev))}
                          className="px-2 py-1 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-300 rounded text-[10px] font-bold"
                          title="Penggal suku kata lirik asli"
                        >
                          Silabifikasi
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyText(originalLyrics, 'original')}
                          className="px-2 py-1 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-300 rounded text-[10px] font-bold flex items-center gap-1"
                        >
                          {copiedOriginal ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedOriginal ? 'Disalin' : 'Salin'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadTxt(originalLyrics, 'lirik_asli')}
                          className="px-2 py-1 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-300 rounded text-[10px] font-bold flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" />
                          <span>.txt</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <textarea
                  rows={16}
                  value={originalLyrics}
                  onChange={(e) => setOriginalLyrics(e.target.value)}
                  placeholder="Klik 'Ambil Lirik' untuk mengekstrak lirik otomatis dari lagu aktif, atau ketik/tempel lirik asli di sini..."
                  className="w-full p-3 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-neutral-100 placeholder-neutral-600 focus:outline-none focus:border-cyan-400 leading-relaxed font-mono resize-y"
                />
                <div className="flex items-center justify-between text-[10px] text-neutral-500 font-mono">
                  <span>{originalLyrics.length} karakter</span>
                  <span>Tag [Verse]/[Chorus] otomatis dipertahankan saat Inject</span>
                </div>
              </div>

              {/* RIGHT: Hasil Lirik Anti-Deteksi BOM (Editable & Copyable) */}
              <div className="flex flex-col gap-2 bg-neutral-950 border border-amber-500/30 rounded-xl p-3.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px] font-bold">
                      c
                    </span>
                    <span className="text-xs font-extrabold text-amber-200">
                      Hasil Lirik Anti-Deteksi (BOM)
                    </span>
                    {injectedBomCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-mono font-bold">
                        +{injectedBomCount} BOM
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!injectedLyrics.trim()}
                      onClick={() => handleCopyText(injectedLyrics, 'injected')}
                      className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-neutral-950 rounded text-[11px] font-extrabold flex items-center gap-1 transition-colors"
                    >
                      {copiedInjected ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedInjected ? 'Tersalin!' : 'Salin Hasil'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!injectedLyrics.trim()}
                      onClick={() => handleDownloadTxt(injectedLyrics, 'lirik_bom_antideteksi')}
                      className="px-2 py-1 bg-neutral-900 hover:bg-neutral-800 disabled:opacity-40 border border-amber-500/35 text-amber-200 rounded text-[10px] font-bold flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      <span>.txt</span>
                    </button>
                  </div>
                </div>

                <textarea
                  rows={16}
                  value={injectedLyrics}
                  onChange={(e) => setInjectedLyrics(e.target.value)}
                  placeholder="Klik 'Inject Lirik (BOM Anti-Deteksi)' agar lirik yang sudah disisipi Byte Order Mark (\uFEFF) tampil di sini. Bidang ini bisa diedit & disalin langsung ke Suno..."
                  className="w-full p-3 bg-neutral-900 border border-amber-500/25 rounded-lg text-xs text-amber-50 placeholder-neutral-600 focus:outline-none focus:border-amber-400 leading-relaxed font-mono resize-y"
                />
                <div className="flex items-center justify-between text-[10px] text-neutral-500 font-mono">
                  <span>
                    {injectedLyrics.length} total char ({(injectedLyrics.match(/\uFEFF/g) || []).length} UTF-8 BOM aktif)
                  </span>
                  <span className="text-amber-300/80">Bisa diedit &amp; langsung disalin</span>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MENU 3: MASTER STEMS (4 Stems, Mixing, Render Karaoke & Optional RVC) */}
      {/* ===================================================================== */}
      {activeSubTab === 'master_stems' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* LEFT 7 COLS: Pemisahan 4 Stems (Vokal, Bass, Drum, Melodi/Other) */}
          <div className="xl:col-span-7 flex flex-col gap-5">
            <section className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 lg:p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-3 flex-wrap border-b border-neutral-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center">
                    <Scissors className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white">Master Stems — Pisahkan 4 Stems</h2>
                    <p className="text-[11px] text-neutral-400">
                      Pisahkan lagu menjadi Vokal, Bass, Drum, dan Melodi (Other) secara terpisah.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isSeparating || !sourceAudio}
                  onClick={() => runSeparateStems()}
                  className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-neutral-950 font-extrabold text-xs rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  {isSeparating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{separateProgressPct > 0 ? `Memisahkan ${separateProgressPct}%` : 'Memisahkan 4 Stems...'}</span>
                    </>
                  ) : (
                    <>
                      <Scissors className="w-4 h-4" />
                      <span>{stems ? 'Pisah Ulang 4 Stems' : 'Pisahkan 4 Stems'}</span>
                    </>
                  )}
                </button>
              </div>

              {isSeparating && (
                <div className="p-3 bg-neutral-950 border border-emerald-500/30 rounded-xl flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-emerald-200 font-semibold truncate">
                      {separateStatusText || 'Memisahkan 4 stems (Vokal, Bass, Drum, Melodi)...'}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-bold text-emerald-300 tabular-nums">
                        {separateProgressPct}%
                      </span>
                      {separateJobId && (
                        <button
                          type="button"
                          onClick={() => handleCancelOverstemJob(separateJobId)}
                          className="px-2 py-0.5 rounded bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 text-[10px] font-bold flex items-center gap-1"
                        >
                          <X className="w-3 h-3" />
                          <span>Batal</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="w-full h-1.5 bg-neutral-900 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-200"
                      style={{ width: `${Math.max(4, Math.min(100, separateProgressPct))}%` }}
                    />
                  </div>
                </div>
              )}

              {separateError && (
                <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-xs text-red-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{separateError}</span>
                </div>
              )}

              {separateNote && (
                <div className="p-3 bg-sky-500/10 border border-sky-500/30 rounded-lg text-[11px] text-sky-200 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                  <span>{separateNote}</span>
                </div>
              )}

              {!stems ? (
                <div className="p-8 rounded-xl bg-neutral-950 border border-dashed border-neutral-800 text-center flex flex-col items-center gap-2 text-xs text-neutral-400">
                  <Layers className="w-7 h-7 text-emerald-400/70" />
                  <span className="font-bold text-neutral-200">4 Stems Belum Dipisahkan</span>
                  <span>
                    Klik <strong className="text-emerald-300">Pisahkan 4 Stems</strong> untuk menghasilkan trek Vokal, Bass, Drum, dan Melodi (Other) terpisah, atau langsung klik{' '}
                    <strong className="text-amber-300">Render Karaoke</strong> di panel kanan.
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    { key: 'vocals', label: 'Vokal', icon: Mic2, color: 'text-pink-400', border: 'border-pink-500/30', asset: stems.vocals },
                    { key: 'bass', label: 'Bass', icon: Radio, color: 'text-cyan-400', border: 'border-cyan-500/30', asset: stems.bass },
                    { key: 'drums', label: 'Drum', icon: Drum, color: 'text-orange-400', border: 'border-orange-500/30', asset: stems.drums },
                    { key: 'other', label: 'Melodi (Other)', icon: Guitar, color: 'text-emerald-400', border: 'border-emerald-500/30', asset: stems.other },
                  ].map((s) => {
                    const Icon = s.icon;
                    return (
                      <div
                        key={s.key}
                        className={`p-3 bg-neutral-950 border ${s.border} rounded-xl flex flex-col gap-2`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Icon className={`w-4 h-4 shrink-0 ${s.color}`} />
                            <span className="text-xs font-bold text-white truncate">{s.label}</span>
                          </div>
                          <a
                            href={s.asset.downloadUrl}
                            download={s.asset.filename}
                            className="px-2 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 rounded text-[10px] font-bold flex items-center gap-1 shrink-0"
                          >
                            <Download className="w-3 h-3" />
                            <span>WAV</span>
                          </a>
                        </div>
                        <audio key={s.asset.token || s.asset.streamUrl} controls src={s.asset.streamUrl} className="w-full h-8" />
                        <div className="text-[10px] text-neutral-500 font-mono flex items-center justify-between">
                          <span>{formatDuration(s.asset.durationSec)}</span>
                          <span>
                            {separateEngine === 'demucs' ? 'Demucs AI' : '4-Stem'} · {formatBytes(s.asset.fileSize)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Optional Collapsible Drawer: Konversi Vokal -> Saxophone / Violin (RVC) preserved */}
            <section className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 flex flex-col gap-3">
              <button
                type="button"
                onClick={() => setShowRvcDrawer((v) => !v)}
                className="w-full flex items-center justify-between text-left"
              >
                <div className="flex items-center gap-2">
                  <Wand2 className="w-4 h-4 text-amber-400" />
                  <span className="text-xs font-bold text-neutral-200">
                    Opsional: Konversi Vokal ke Instrumen Saxophone / Violin (RVC)
                  </span>
                </div>
                {showRvcDrawer ? (
                  <ChevronUp className="w-4 h-4 text-neutral-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-neutral-400" />
                )}
              </button>

              {showRvcDrawer && (
                <div className="pt-3 border-t border-neutral-800 flex flex-col gap-4">
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setRvcInstrument('saxophone')}
                      className={`p-2.5 rounded-lg border text-left text-xs font-bold ${
                        rvcInstrument === 'saxophone'
                          ? 'bg-amber-500/15 border-amber-400 text-amber-200'
                          : 'bg-neutral-950 border-neutral-800 text-neutral-400'
                      }`}
                    >
                      Saxophone (RVC)
                    </button>
                    <button
                      type="button"
                      onClick={() => setRvcInstrument('violin')}
                      className={`p-2.5 rounded-lg border text-left text-xs font-bold ${
                        rvcInstrument === 'violin'
                          ? 'bg-amber-500/15 border-amber-400 text-amber-200'
                          : 'bg-neutral-950 border-neutral-800 text-neutral-400'
                      }`}
                    >
                      Violin (RVC)
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 bg-neutral-950 border border-neutral-800 rounded-xl text-xs">
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between">
                        <span className="text-neutral-300 font-semibold">Nada (Semitone)</span>
                        <span className="font-mono text-amber-300">{semitone > 0 ? `+${semitone}` : semitone} st</span>
                      </div>
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={1}
                        value={semitone}
                        onChange={(e) => setSemitone(Number(e.target.value))}
                        className="w-full accent-amber-400"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between">
                        <span className="text-neutral-300 font-semibold">Kekuatan Index</span>
                        <span className="font-mono text-amber-300">{indexStrength.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={indexStrength}
                        onChange={(e) => setIndexStrength(Number(e.target.value))}
                        className="w-full accent-amber-400"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between">
                        <span className="text-neutral-300 font-semibold">Proteksi Konsonan</span>
                        <span className="font-mono text-amber-300">{consonantProtect.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={0.5}
                        step={0.01}
                        value={consonantProtect}
                        onChange={(e) => setConsonantProtect(Number(e.target.value))}
                        className="w-full accent-amber-400"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={customModelPath}
                      onChange={(e) => setCustomModelPath(e.target.value)}
                      placeholder="Opsional Path Model .pth/.onnx (PC Windows)"
                      className="px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-xs text-white placeholder-neutral-600"
                    />
                    <input
                      type="text"
                      value={customIndexPath}
                      onChange={(e) => setCustomIndexPath(e.target.value)}
                      placeholder="Opsional Path Index .index (PC Windows)"
                      className="px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-xs text-white placeholder-neutral-600"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={isConvertingRvc || (!stems?.vocals && !sourceAudio)}
                    onClick={handleConvertVocalRvc}
                    className="self-end px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-neutral-950 font-extrabold text-xs rounded-lg flex items-center gap-1.5"
                  >
                    {isConvertingRvc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                    <span>Konversi Vokal → {rvcInstrument === 'violin' ? 'Violin' : 'Saxophone'}</span>
                  </button>

                  {rvcError && (
                    <div className="p-2.5 bg-red-500/10 border border-red-500/30 rounded text-xs text-red-300">
                      {rvcError}
                    </div>
                  )}
                  {rvcResult && (
                    <div className="p-3 bg-amber-500/10 border border-amber-500/35 rounded-xl flex flex-col gap-2">
                      <div className="flex items-center justify-between text-xs font-bold text-amber-200">
                        <span>Hasil RVC ({rvcResult.instrument}) — otomatis masuk daftar Mixing</span>
                        <a
                          href={rvcResult.downloadUrl}
                          download={rvcResult.filename}
                          className="px-2 py-0.5 bg-neutral-900 border border-amber-500/40 rounded text-[10px]"
                        >
                          Unduh WAV
                        </a>
                      </div>
                      {rvcNote && <p className="text-[11px] text-amber-100/80">{rvcNote}</p>}
                      <audio key={rvcResult.token || rvcResult.streamUrl} controls src={rvcResult.streamUrl} className="w-full h-8" />
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* RIGHT 5 COLS: Mixing, Render Audio Mixing & Akses Cepat Render Karaoke */}
          <div className="xl:col-span-5 flex flex-col gap-5">
            <section className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 lg:p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2 border-b border-neutral-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center">
                    <Sliders className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white">Mixing &amp; Render Karaoke</h2>
                    <p className="text-[11px] text-neutral-400">
                      Centang trek yang ingin dicampur, atur volume, lalu render MP3 320k atau Karaoke cepat.
                    </p>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold">
                  MP3 320k
                </span>
              </div>

              {/* Quick-Access Render Karaoke Banner */}
              <div className="p-3.5 bg-gradient-to-r from-amber-500/15 to-rose-500/10 border border-amber-500/35 rounded-xl flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold text-amber-200 flex items-center gap-1.5">
                      <Disc3 className="w-4 h-4 text-amber-400" />
                      <span>Akses Cepat: Render Karaoke (Tanpa Vokal)</span>
                    </div>
                    <p className="text-[11px] text-neutral-300 mt-0.5">
                      Otomatis merender Bass + Drum + Melodi (Other) tanpa Vokal dalam 1 klik.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isRenderingKaraoke || isSeparating || (!sourceAudio && !stems)}
                  onClick={handleQuickRenderKaraoke}
                  className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-neutral-950 font-extrabold text-xs rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  {isRenderingKaraoke ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memisahkan &amp; Merender Karaoke (Tanpa Vokal)...</span>
                    </>
                  ) : (
                    <>
                      <Music className="w-4 h-4" />
                      <span>Render Karaoke (Tanpa Vokal)</span>
                    </>
                  )}
                </button>
              </div>

              {/* Track Mix Checklist & Volume Sliders */}
              <div className="flex flex-col gap-2">
                {availableMixTracks.map((tr) => {
                  const cfg = mixConfig[tr.key];
                  const isReady = Boolean(tr.asset);
                  return (
                    <div
                      key={tr.key}
                      className={`p-3 rounded-xl border transition-colors ${
                        isReady && cfg.enabled
                          ? 'bg-neutral-950 border-emerald-500/35'
                          : 'bg-neutral-950/60 border-neutral-800/80 opacity-70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2.5 cursor-pointer select-none min-w-0">
                          <input
                            type="checkbox"
                            disabled={!isReady}
                            checked={isReady && cfg.enabled}
                            onChange={(e) =>
                              setMixConfig((prev) => ({
                                ...prev,
                                [tr.key]: { ...prev[tr.key], enabled: e.target.checked },
                              }))
                            }
                            className="w-4 h-4 accent-emerald-500 rounded"
                          />
                          <span className={`text-[10px] font-mono font-bold ${tr.accent}`}>{tr.badge}</span>
                          <span className="text-xs font-semibold text-neutral-200 truncate">{tr.label}</span>
                        </label>

                        <span className="text-[11px] font-mono font-bold text-neutral-300 tabular-nums shrink-0 flex items-center gap-1">
                          <Volume2 className="w-3 h-3 text-neutral-500" />
                          {Math.round(cfg.volume * 100)}%
                        </span>
                      </div>

                      <div className="mt-2 flex items-center gap-2">
                        <input
                          type="range"
                          disabled={!isReady || !cfg.enabled}
                          min={0}
                          max={2}
                          step={0.05}
                          value={cfg.volume}
                          onChange={(e) =>
                            setMixConfig((prev) => ({
                              ...prev,
                              [tr.key]: { ...prev[tr.key], volume: Number(e.target.value) },
                            }))
                          }
                          className="w-full accent-emerald-400 disabled:opacity-40"
                        />
                        <button
                          type="button"
                          disabled={!isReady}
                          onClick={() =>
                            setMixConfig((prev) => ({
                              ...prev,
                              [tr.key]: { ...prev[tr.key], volume: 1.0 },
                            }))
                          }
                          className="text-[10px] font-mono text-neutral-500 hover:text-white shrink-0"
                          title="Reset volume 100%"
                        >
                          <RefreshCw className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Output Filename & Render Mixing Button */}
              <div className="flex flex-col gap-2.5 pt-1">
                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-neutral-950 border border-neutral-800 hover:border-cyan-500/40 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={mixPhaseInvertLR}
                    onChange={(e) => setMixPhaseInvertLR(e.target.checked)}
                    className="w-4 h-4 accent-cyan-400 rounded shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-cyan-200">
                      Pembalikan Polaritas Fase 180° (L = -R · Hilangkan Sinyal Mono)
                    </div>
                    <div className="text-[10px] text-neutral-500">
                      Membalik fase kanal kiri &amp; kanan 180° sehingga sinyal mono tereliminasi (-∞ dB)
                    </div>
                  </div>
                </label>

                <label className="text-[11px] font-semibold text-neutral-300">
                  Nama File Output Mixing (.mp3 320k):
                </label>
                <input
                  type="text"
                  value={exportOutputName}
                  onChange={(e) => setExportOutputName(e.target.value)}
                  placeholder="Overstem_Mix"
                  className="w-full px-3 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-emerald-400"
                />

                <button
                  type="button"
                  disabled={isMixingExport || checkedMixCount === 0}
                  onClick={handleMixAndExportMp3}
                  className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-neutral-950 font-extrabold text-xs rounded-xl transition-colors flex items-center justify-center gap-2"
                >
                  {isMixingExport ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Merender Audio Mixing MP3 320k...</span>
                    </>
                  ) : (
                    <>
                      <Sliders className="w-4 h-4" />
                      <span>Render Audio Mixing ({checkedMixCount} Trek · MP3 320k)</span>
                    </>
                  )}
                </button>
              </div>

              {mixError && (
                <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-xs text-red-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{mixError}</span>
                </div>
              )}

              {/* Rendered Mixing / Karaoke Result */}
              {mixedOutput && (
                <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/35 rounded-xl flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-xs font-extrabold text-emerald-200 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>
                        {mixedOutput.isKaraoke
                          ? `Karaoke Siap (${mixedOutput.bitrate} · Tanpa Vokal)`
                          : `Hasil Mixing Siap (${mixedOutput.bitrate})`}
                      </span>
                    </div>
                    <a
                      href={mixedOutput.downloadUrl}
                      download={mixedOutput.filename}
                      className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-extrabold text-xs rounded-lg flex items-center gap-1.5 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download MP3</span>
                    </a>
                  </div>

                  <div className="text-[11px] text-neutral-300 font-mono truncate">
                    {mixedOutput.filename} · {formatDuration(mixedOutput.durationSec)} ·{' '}
                    {formatBytes(mixedOutput.fileSize)}
                  </div>
                  <div className="text-[10px] text-emerald-200/80">
                    Trek tercampur: {mixedOutput.mixedTrackLabels.join(' + ')}
                  </div>

                  <audio key={mixedOutput.token || mixedOutput.streamUrl} controls src={mixedOutput.streamUrl} className="w-full h-9" />

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    {onSendToSongMakerCover && (
                      <button
                        type="button"
                        onClick={() => handleSendAsset(mixedOutput, 'cover')}
                        className="px-2.5 py-2 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1"
                      >
                        <Send className="w-3 h-3" />
                        <span>Buat Cover</span>
                      </button>
                    )}
                    {onSendAudioToMastering && (
                      <button
                        type="button"
                        onClick={() => handleSendAsset(mixedOutput, 'mastering')}
                        className="px-2.5 py-2 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1"
                      >
                        <Sliders className="w-3 h-3" />
                        <span>Mastering</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleSendAsset(mixedOutput, 'workspace')}
                      className="px-2.5 py-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1"
                    >
                      <Music className="w-3 h-3" />
                      <span>Workspace</span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
