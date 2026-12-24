import React, { useEffect, useMemo, useRef, useState } from 'react';
import { downloadAuthenticatedMedia } from '../utils/authenticatedDownload';
import {
  Subtitles,
  PenLine,
  Sparkles,
  Download,
  Settings,
  History,
  Trash2,
  Play,
  Pause,
  RotateCcw,
  Plus,
  Scissors,
  Undo2,
  X,
  Check,
  Eye,
  EyeOff,
  FolderOpen,
  Loader2,
  BookOpen,
  AlertCircle,
  ExternalLink,
  Repeat,
  AudioWaveform,
  Sliders,
  Languages,
  Search,
  Image as ImageIcon,
  Upload,
  Move,
  Maximize2,
  Power,
  Lock,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  AudioTrack,
  LogoOverlayConfig,
  MurotalAnimationStyle,
  MurotalAspectRatio,
  MurotalAudioEffectPreset,
  MurotalCue,
  MurotalDividerStyle,
  MurotalRenderHistoryItem,
  MurotalStyleConfig,
} from '../types';
import {
  OFFICIAL_QURAN_TRANSLATIONS,
  QURAN_SURAHS,
  getTranslationEditionMeta,
} from '../utils/quranCatalog';
import {
  DEFAULT_MUROTAL_STYLE,
  MUROTAL_DIVIDER_STYLES,
  drawMurotalDivider,
} from '../utils/murotalCanvas';
import {
  MUROTAL_AUDIO_CATEGORIES,
  MUROTAL_AUDIO_PRESETS,
  MurotalAudioPresetCategory,
  getMurotalAudioPreset,
} from '../utils/murotalAudioEffects';
import { getEffectiveTrackDuration } from '../utils/timeFormat';
import { openLocalFolder } from '../utils/openFolder';
import { getLocalFilePath } from '../utils/filePath';

const HF_TOKEN_STORAGE_KEY = 'loopizz_murotal_hf_token_v1';

interface MurotalWorkspacePanelProps {
  isMurotalActive: boolean;
  onToggleMurotalActive: () => void;
  audioTracks: AudioTrack[];
  isPlaying: boolean;
  currentTime: number;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  onUpdateAudioTrack: (id: string, updates: Partial<AudioTrack>) => void;
  selectedSurah: number;
  onChangeSelectedSurah: (surah: number) => void;
  ayahStart: number;
  onChangeAyahStart: (ayah: number) => void;
  ayahEnd: number;
  onChangeAyahEnd: (ayah: number) => void;
  includeBasmala: boolean;
  onChangeIncludeBasmala: (val: boolean) => void;
  edition: string;
  onChangeEdition: (edition: string) => void;
  subtitleEnabled: boolean;
  onChangeSubtitleEnabled: (enabled: boolean) => void;
  subtitleMode: 'hardsub' | 'softsub';
  onChangeSubtitleMode: (mode: 'hardsub' | 'softsub') => void;
  cues: MurotalCue[];
  onChangeCues: React.Dispatch<React.SetStateAction<MurotalCue[]>>;
  cueHistoryStack: MurotalCue[][];
  onChangeCueHistoryStack: React.Dispatch<React.SetStateAction<MurotalCue[][]>>;
  styleConfig: MurotalStyleConfig;
  onChangeStyleConfig: React.Dispatch<React.SetStateAction<MurotalStyleConfig>>;
  logoConfig: LogoOverlayConfig;
  onChangeLogoConfig: (updates: Partial<LogoOverlayConfig>) => void;
  onRemoveLogo: () => void;
  renderHistory: MurotalRenderHistoryItem[];
  onChangeRenderHistory: React.Dispatch<React.SetStateAction<MurotalRenderHistoryItem[]>>;
  onClearProject: () => void;
}

interface TimelineAudioSlot {
  track: AudioTrack;
  globalStart: number;
  globalEnd: number;
  effDur: number;
  trimStart: number;
  trimEnd: number;
  speed: number;
}

function formatMmSs(sec: number, withDecimals = false): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (withDecimals) {
    return `${String(mins).padStart(2, '0')}:${secs.toFixed(2).padStart(5, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(Math.floor(secs)).padStart(2, '0')}`;
}

function isRtlText(text: string): boolean {
  return /[\u0600-\u06FF\u0590-\u05FF\u0750-\u077F\u0780-\u07BF\u08A0-\u08FF]/.test(String(text || ''));
}

function DividerStylePreview({
  styleId,
  color,
}: {
  styleId: MurotalDividerStyle;
  color: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    if (styleId === 'none') {
      ctx.fillStyle = '#525252';
      ctx.font = '11px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Tanpa Garis Pembatas', c.width / 2, c.height / 2);
      return;
    }
    drawMurotalDivider(ctx, c.width / 2, c.height / 2, c.width * 0.78, color, styleId, 0.85);
  }, [styleId, color]);

  return <canvas ref={canvasRef} width={220} height={32} className="w-full h-8" />;
}

export const MurotalWorkspacePanel: React.FC<MurotalWorkspacePanelProps> = ({
  isMurotalActive,
  onToggleMurotalActive,
  audioTracks,
  isPlaying,
  currentTime,
  onTogglePlay,
  onSeek,
  onUpdateAudioTrack,
  selectedSurah,
  onChangeSelectedSurah,
  ayahStart,
  onChangeAyahStart,
  ayahEnd,
  onChangeAyahEnd,
  includeBasmala,
  onChangeIncludeBasmala,
  edition,
  onChangeEdition,
  subtitleEnabled,
  onChangeSubtitleEnabled,
  subtitleMode,
  onChangeSubtitleMode,
  cues,
  onChangeCues,
  cueHistoryStack,
  onChangeCueHistoryStack,
  styleConfig,
  onChangeStyleConfig,
  logoConfig,
  onChangeLogoConfig,
  onRemoveLogo,
  renderHistory,
  onChangeRenderHistory,
  onClearProject,
}) => {
  // Aligner & Translation UI state
  const [followPlayback, setFollowPlayback] = useState<boolean>(false);
  const [isSubtitleCollapsed, setIsSubtitleCollapsed] = useState<boolean>(false);
  const [alignStatus, setAlignStatus] = useState<string>('');
  const [isAligning, setIsAligning] = useState<boolean>(false);
  const [isApplyingTranslation, setIsApplyingTranslation] = useState<boolean>(false);
  const [alignError, setAlignError] = useState<string | null>(null);
  const [alignWarning, setAlignWarning] = useState<string | null>(null);

  // Modals (Surah, Terjemah, Manual, Gaya, Efek Audio, Logo, Pengaturan HF Token, Daftar Riwayat)
  const [showSurahModal, setShowSurahModal] = useState<boolean>(false);
  const [showTerjemahModal, setShowTerjemahModal] = useState<boolean>(false);
  const [terjemahSearch, setTerjemahSearch] = useState<string>('');
  const [terjemahLangFilter, setTerjemahLangFilter] = useState<string>('all');
  const [terjemahDraftId, setTerjemahDraftId] = useState<string>(edition);
  const [showManualModal, setShowManualModal] = useState<boolean>(false);
  const [showGayaModal, setShowGayaModal] = useState<boolean>(false);
  const [showAudioFxModal, setShowAudioFxModal] = useState<boolean>(false);
  const [showLogoModal, setShowLogoModal] = useState<boolean>(false);
  const [logoUploadError, setLogoUploadError] = useState<string | null>(null);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);
  const [audioFxCategory, setAudioFxCategory] = useState<'all' | MurotalAudioPresetCategory>('all');
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);
  const [showHistoryModal, setShowHistoryModal] = useState<boolean>(false);
  const [showClearConfirm, setShowClearConfirm] = useState<boolean>(false);

  // Manual Editor state
  const [manualBulkText, setManualBulkText] = useState<string>('');
  const [manualNewArabic, setManualNewArabic] = useState<string>('');
  const [manualNewTranslation, setManualNewTranslation] = useState<string>('');
  const [manualNewStart, setManualNewStart] = useState<string>('0');
  const [manualNewEnd, setManualNewEnd] = useState<string>('5');

  // Hugging Face Token (saved ONLY in browser localStorage)
  const [hfToken, setHfToken] = useState<string>(() => {
    try {
      return localStorage.getItem(HF_TOKEN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [hfTokenDraft, setHfTokenDraft] = useState<string>(() => {
    try {
      return localStorage.getItem(HF_TOKEN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [showHfToken, setShowHfToken] = useState<boolean>(false);
  const [hfSavedNotice, setHfSavedNotice] = useState<string | null>(null);

  const cueCardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const selectedSurahMeta = useMemo(
    () => QURAN_SURAHS.find((s) => s.number === selectedSurah) || QURAN_SURAHS[35],
    [selectedSurah]
  );

  const activeTranslationMeta = useMemo(
    () => getTranslationEditionMeta(edition),
    [edition]
  );

  // Unmuted Workspace audio tracks timeline
  const activeAudioTracks = useMemo(
    () => audioTracks.filter((t) => !t.isMuted && Boolean(t.url)),
    [audioTracks]
  );

  const audioSlots = useMemo<TimelineAudioSlot[]>(() => {
    let cursor = 0;
    return activeAudioTracks.map((track) => {
      const rawDur = Math.max(0.5, Number(track.duration) || 60);
      const trimStart = Math.max(0, Number(track.trimStartSec || 0));
      const trimEnd =
        track.trimEndSec && Number(track.trimEndSec) > trimStart
          ? Math.min(rawDur, Number(track.trimEndSec))
          : rawDur;
      const speed = Math.max(0.25, Math.min(4.0, Number(track.speed) || 1));
      const effDur = getEffectiveTrackDuration(track);
      const slot: TimelineAudioSlot = {
        track,
        globalStart: cursor,
        globalEnd: cursor + effDur,
        effDur,
        trimStart,
        trimEnd,
        speed,
      };
      cursor += effDur;
      return slot;
    });
  }, [activeAudioTracks]);

  const totalAudioDur = useMemo(
    () => (audioSlots.length > 0 ? audioSlots[audioSlots.length - 1].globalEnd : 0),
    [audioSlots]
  );

  // Update ayahEnd when surah changes
  const handleSelectSurah = (num: number) => {
    const meta = QURAN_SURAHS.find((s) => s.number === num);
    onChangeSelectedSurah(num);
    onChangeAyahStart(1);
    onChangeAyahEnd(meta ? meta.ayahs : 7);
  };

  const totalDuration = useMemo(() => {
    if (totalAudioDur > 0) return totalAudioDur;
    if (cues.length > 0) return Math.max(10, cues[cues.length - 1].endSec);
    return 60;
  }, [totalAudioDur, cues]);

  // Active cue synchronized with Workspace playhead
  const activeCueIndex = useMemo(() => {
    if (cues.length === 0) return -1;
    const exact = cues.findIndex((c) => currentTime >= c.startSec && currentTime < c.endSec);
    if (exact >= 0) return exact;
    if (!isPlaying && currentTime <= 0.05) return 0;
    return -1;
  }, [cues, currentTime, isPlaying]);

  const activeCue = activeCueIndex >= 0 ? cues[activeCueIndex] : null;

  // Auto-scroll cue list when "Ikuti" is ON
  useEffect(() => {
    if (!followPlayback || !activeCue) return;
    const el = cueCardRefs.current[activeCue.id];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [followPlayback, activeCue?.id]);

  const activeAudioPresetMeta = useMemo(
    () => getMurotalAudioPreset(styleConfig.audioEffectPreset),
    [styleConfig.audioEffectPreset]
  );

  const handleSelectAudioEffectPreset = (presetId: MurotalAudioEffectPreset) => {
    const spec = getMurotalAudioPreset(presetId);
    onChangeStyleConfig((prev) => ({
      ...prev,
      audioEffectPreset: presetId,
      audioEffectEnabled: presetId !== 'original',
      audioReverbMix: spec.defaultReverbMix,
      audioClarity: spec.defaultClarity,
      audioWarmth: spec.defaultWarmth,
      audioStereoWidth: spec.defaultStereoWidth,
    }));
  };

  // Unique languages in alphabetical order (Achinese .. Zulu) for Terjemah picker
  const allTranslationLanguages = useMemo(() => {
    const set = new Set<string>();
    for (const item of OFFICIAL_QURAN_TRANSLATIONS) {
      set.add(item.language);
    }
    return Array.from(set);
  }, []);

  const filteredTranslations = useMemo(() => {
    const q = terjemahSearch.trim().toLowerCase();
    return OFFICIAL_QURAN_TRANSLATIONS.filter((item) => {
      if (terjemahLangFilter !== 'all' && item.language !== terjemahLangFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.language.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [terjemahSearch, terjemahLangFilter]);

  const groupedTranslations = useMemo(() => {
    const groups: Array<{ language: string; items: typeof filteredTranslations }> = [];
    const map = new Map<string, typeof filteredTranslations>();
    for (const item of filteredTranslations) {
      let arr = map.get(item.language);
      if (!arr) {
        arr = [];
        map.set(item.language, arr);
        groups.push({ language: item.language, items: arr });
      }
      arr.push(item);
    }
    return groups;
  }, [filteredTranslations]);

  // Helper: Stage browser File to local server disk path when not running Electron direct path
  const stageFileIfNeeded = async (file?: File, existingPath?: string, name?: string): Promise<string | undefined> => {
    if (existingPath) return existingPath;
    if (!file) return undefined;
    const resp = await fetch('/api/ffmpeg/stage-file', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'x-filename': encodeURIComponent(file.name || name || 'murotal.bin'),
      },
      body: file,
    });
    const data = await resp.json();
    return data?.success && data?.localPath ? data.localPath : undefined;
  };

  // Push snapshot for Undo
  const pushCueUndo = (snapshot: MurotalCue[]) => {
    onChangeCueHistoryStack((prev) => [...prev.slice(-19), snapshot]);
  };

  const handleUndoCues = () => {
    if (cueHistoryStack.length === 0) return;
    const previous = cueHistoryStack[cueHistoryStack.length - 1];
    onChangeCueHistoryStack((prev) => prev.slice(0, -1));
    onChangeCues(previous);
  };

  // Auto Align Subtitles using ALL active Workspace Audio tracks (Arabic + Translation via Official Quran API + Hugging Face Whisper / Audio Waqaf)
  const runSubtitleAligner = async (
    overrideSurah?: number,
    overrideStart?: number,
    overrideEnd?: number,
    overrideEdition?: string
  ) => {
    setIsAligning(true);
    setAlignError(null);
    setAlignWarning(null);
    const tStart = performance.now();

    try {
      const stagedTracksPayload: Array<{
        localPath: string;
        trimStartSec: number;
        trimEndSec?: number;
        speed: number;
        duration: number;
      }> = [];

      for (const slot of audioSlots) {
        let lp = slot.track.localPath;
        if (!lp && slot.track.file) {
          lp = await stageFileIfNeeded(slot.track.file, slot.track.localPath, slot.track.name);
          if (lp) {
            onUpdateAudioTrack(slot.track.id, { localPath: lp });
          }
        }
        if (lp) {
          stagedTracksPayload.push({
            localPath: lp,
            trimStartSec: slot.trimStart,
            trimEndSec: slot.trimEnd,
            speed: slot.speed,
            duration: slot.track.duration || slot.effDur,
          });
        }
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (hfToken.trim()) {
        headers['x-hf-token'] = hfToken.trim();
      }

      const resp = await fetch('/api/murotal/align', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          audioTracks: stagedTracksPayload,
          audioLocalPath: stagedTracksPayload[0]?.localPath || '',
          audioDurationSec: totalAudioDur || 0,
          surahNumber: overrideSurah ?? selectedSurah,
          ayahStart: overrideStart ?? ayahStart,
          ayahEnd: overrideEnd ?? ayahEnd,
          includeBasmala,
          edition: overrideEdition ?? edition,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Gagal menyinkronkan subtitle Al-Qur\'an.');
      }

      if (cues.length > 0) pushCueUndo(cues);
      onChangeCues(data.cues || []);
      onChangeSubtitleEnabled(true);
      const elapsedSec = ((performance.now() - tStart) / 1000).toFixed(1);
      setAlignStatus(
        `Selesai: ${(data.cues || []).length} cue · Terjemah ${data.editionLabel} (${(data.cues || []).length}/${(data.cues || []).length}) · ${data.alignMethod} · ${elapsedSec}s`
      );
      if (data.hfWarning) {
        setAlignWarning(data.hfWarning);
      }
      setShowSurahModal(false);
    } catch (err: any) {
      setAlignError(err?.message || 'Gagal menjalankan aligner subtitle.');
    } finally {
      setIsAligning(false);
    }
  };

  // Apply an Official (non-AI) Translation cleanly onto existing cues OR fetch & generate cues
  const handleApplyOfficialTranslation = async (
    chosenEditionId: string,
    mode: 'update_cues' | 'realign' | 'save_only'
  ) => {
    onChangeEdition(chosenEditionId);
    const meta = getTranslationEditionMeta(chosenEditionId);

    if (mode === 'save_only') {
      setAlignStatus(`Bahasa Terjemah Resmi dipilih: ${meta.label}`);
      setShowTerjemahModal(false);
      return;
    }

    if (mode === 'realign' || cues.length === 0) {
      setShowTerjemahModal(false);
      await runSubtitleAligner(selectedSurah, ayahStart, ayahEnd, chosenEditionId);
      return;
    }

    // Fast non-AI official translation replacement preserving existing timestamps & Arabic cues
    setIsApplyingTranslation(true);
    setAlignError(null);
    try {
      const resp = await fetch(
        `/api/murotal/quran/surah/${selectedSurah}?edition=${encodeURIComponent(chosenEditionId)}`
      );
      const data = await resp.json();
      if (!resp.ok || !data.success || !Array.isArray(data.ayahs)) {
        throw new Error(data.error || 'Gagal mengambil teks terjemahan resmi.');
      }

      const ayahTranslationMap = new Map<number, string>();
      for (const a of data.ayahs) {
        ayahTranslationMap.set(Number(a.numberInSurah), String(a.translation || '').trim());
      }
      const basmalaText = String(data.basmalaTranslation || ayahTranslationMap.get(1) || '').trim();

      let updatedCount = 0;
      const prevSnapshot = cues;
      const nextCues = cues.map((cue) => {
        const lbl = String(cue.label || '').trim();
        if (/^basmala/i.test(lbl) && basmalaText) {
          updatedCount++;
          return { ...cue, translation: basmalaText };
        }
        const m = lbl.match(/^(\d+)\s*:\s*(\d+)/);
        if (m) {
          const cueSurah = parseInt(m[1], 10);
          const cueAyah = parseInt(m[2], 10);
          if (cueSurah === selectedSurah && ayahTranslationMap.has(cueAyah)) {
            updatedCount++;
            return { ...cue, translation: ayahTranslationMap.get(cueAyah) || cue.translation };
          }
        }
        return cue;
      });

      if (updatedCount > 0) {
        pushCueUndo(prevSnapshot);
        onChangeCues(nextCues);
        onChangeSubtitleEnabled(true);
        setAlignStatus(
          `Terjemah resmi diterapkan: ${meta.label} (${updatedCount}/${cues.length} cue)`
        );
      } else {
        // Cues appear to come from another surah or manual labels; run aligner if user expects selected surah
        await runSubtitleAligner(selectedSurah, ayahStart, ayahEnd, chosenEditionId);
      }
      setShowTerjemahModal(false);
    } catch (err: any) {
      setAlignError(err?.message || 'Gagal memuat terjemahan resmi.');
    } finally {
      setIsApplyingTranslation(false);
    }
  };

  // Toggle Subtitle ON/OFF button
  const handleToggleSubtitleButton = () => {
    if (subtitleEnabled) {
      onChangeSubtitleEnabled(false);
      return;
    }
    onChangeSubtitleEnabled(true);
    if (cues.length === 0) {
      runSubtitleAligner();
    }
  };

  // Cue editing helpers
  const handleUpdateCue = (id: string, updates: Partial<MurotalCue>) => {
    onChangeCues((prev) => prev.map((c) => (c.id === id ? { ...c, ...updates } : c)));
  };

  const handleDeleteCue = (id: string) => {
    pushCueUndo(cues);
    onChangeCues((prev) => prev.filter((c) => c.id !== id));
  };

  const handleSplitCue = (id: string) => {
    const idx = cues.findIndex((c) => c.id === id);
    if (idx < 0) return;
    const orig = cues[idx];
    const midTime = Number(((orig.startSec + orig.endSec) / 2).toFixed(2));
    if (midTime <= orig.startSec + 0.2 || midTime >= orig.endSec - 0.2) return;

    const arWords = orig.arabic.trim().split(/\s+/);
    const arMid = Math.max(1, Math.ceil(arWords.length / 2));
    const trWords = orig.translation.trim().split(/\s+/);
    const trMid = Math.max(1, Math.ceil(trWords.length / 2));

    const firstHalf: MurotalCue = {
      ...orig,
      endSec: midTime,
      arabic: arWords.length > 1 ? arWords.slice(0, arMid).join(' ') : orig.arabic,
      translation: trWords.length > 1 ? trWords.slice(0, trMid).join(' ') : orig.translation,
    };
    const secondHalf: MurotalCue = {
      id: `mcue_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: `${orig.label}b`,
      startSec: midTime,
      endSec: orig.endSec,
      arabic: arWords.length > 1 ? arWords.slice(arMid).join(' ') : orig.arabic,
      translation: trWords.length > 1 ? trWords.slice(trMid).join(' ') : orig.translation,
    };

    pushCueUndo(cues);
    const next = [...cues];
    next.splice(idx, 1, firstHalf, secondHalf);
    onChangeCues(next);
  };

  const handleAddManualCue = () => {
    const startVal = Math.max(0, parseFloat(manualNewStart) || 0);
    const endVal = Math.max(startVal + 1, parseFloat(manualNewEnd) || startVal + 5);
    if (!manualNewArabic.trim() && !manualNewTranslation.trim()) return;

    pushCueUndo(cues);
    const newCue: MurotalCue = {
      id: `mcue_man_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      label: `Manual #${cues.length + 1}`,
      startSec: Number(startVal.toFixed(2)),
      endSec: Number(endVal.toFixed(2)),
      arabic: manualNewArabic.trim(),
      translation: manualNewTranslation.trim(),
    };
    onChangeCues((prev) => [...prev, newCue].sort((a, b) => a.startSec - b.startSec));
    onChangeSubtitleEnabled(true);
    setManualNewArabic('');
    setManualNewTranslation('');
    setManualNewStart(String(endVal));
    setManualNewEnd(String(endVal + 5));
  };

  const handleApplyBulkManualTranslations = () => {
    const lines = manualBulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    pushCueUndo(cues);
    if (cues.length > 0) {
      onChangeCues((prev) =>
        prev.map((c, idx) => (lines[idx] !== undefined ? { ...c, translation: lines[idx] } : c))
      );
    } else {
      const durPerLine = Math.max(3, totalDuration / lines.length);
      const generated: MurotalCue[] = lines.map((line, idx) => ({
        id: `mcue_man_${Date.now()}_${idx}`,
        label: `Manual ${idx + 1}`,
        startSec: Number((idx * durPerLine).toFixed(2)),
        endSec: Number(((idx + 1) * durPerLine).toFixed(2)),
        arabic: '',
        translation: line,
      }));
      onChangeCues(generated);
    }
    onChangeSubtitleEnabled(true);
    setShowManualModal(false);
  };

  // Save Hugging Face Token to browser localStorage only
  const handleSaveHfToken = () => {
    const trimmed = hfTokenDraft.trim();
    try {
      if (trimmed) {
        localStorage.setItem(HF_TOKEN_STORAGE_KEY, trimmed);
      } else {
        localStorage.removeItem(HF_TOKEN_STORAGE_KEY);
      }
    } catch {}
    setHfToken(trimmed);
    setHfSavedNotice(
      trimmed
        ? 'Token Hugging Face tersimpan di browser ini saja.'
        : 'Token Hugging Face dihapus dari browser ini.'
    );
    setTimeout(() => setHfSavedNotice(null), 3000);
  };

  // Murotal Logo upload helpers
  const handleLogoFileSelected = (file: File | undefined) => {
    if (!file) return;
    setLogoUploadError(null);
    const isImage =
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name);
    if (!isImage) {
      setLogoUploadError('Format file harus berupa gambar (PNG, JPG, WebP, GIF, atau SVG).');
      return;
    }
    if (logoConfig.url && logoConfig.url.startsWith('blob:')) {
      try { URL.revokeObjectURL(logoConfig.url); } catch {}
    }
    const url = URL.createObjectURL(file);
    const localPath = getLocalFilePath(file);
    const img = new Image();
    img.onload = () => {
      const ratio =
        img.naturalWidth > 0 && img.naturalHeight > 0
          ? img.naturalWidth / img.naturalHeight
          : 1;
      onChangeLogoConfig({
        enabled: true,
        name: file.name,
        url,
        localPath,
        file,
        aspectRatio: ratio,
      });
    };
    img.onerror = () => {
      onChangeLogoConfig({
        enabled: true,
        name: file.name,
        url,
        localPath,
        file,
        aspectRatio: 1,
      });
    };
    img.src = url;
  };

  const handleLogoInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    handleLogoFileSelected(file);
    if (logoFileInputRef.current) logoFileInputRef.current.value = '';
  };

  const handleLogoDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    handleLogoFileSelected(file);
  };

  const logoSnapPresets = [
    {
      label: 'Kiri Atas',
      apply: () => onChangeLogoConfig({ x: 3, y: 4 }),
    },
    {
      label: 'Kanan Atas',
      apply: () =>
        onChangeLogoConfig({
          x: Math.max(2, Math.round(97 - logoConfig.widthPercent)),
          y: 4,
        }),
    },
    {
      label: 'Kiri Bawah',
      apply: () => {
        const estHeightPct = (logoConfig.widthPercent * (16 / 9)) / Math.max(0.2, logoConfig.aspectRatio || 1);
        onChangeLogoConfig({
          x: 3,
          y: Math.max(4, Math.min(92, Math.round(96 - estHeightPct))),
        });
      },
    },
    {
      label: 'Kanan Bawah',
      apply: () => {
        const estHeightPct = (logoConfig.widthPercent * (16 / 9)) / Math.max(0.2, logoConfig.aspectRatio || 1);
        onChangeLogoConfig({
          x: Math.max(2, Math.round(97 - logoConfig.widthPercent)),
          y: Math.max(4, Math.min(92, Math.round(96 - estHeightPct))),
        });
      },
    },
    {
      label: 'Tengah',
      apply: () => {
        const estHeightPct = (logoConfig.widthPercent * (16 / 9)) / Math.max(0.2, logoConfig.aspectRatio || 1);
        onChangeLogoConfig({
          x: Math.max(2, Math.round(50 - logoConfig.widthPercent / 2)),
          y: Math.max(2, Math.round(50 - estHeightPct / 2)),
        });
      },
    },
  ];

  const primaryAudioName =
    audioSlots.length === 0
      ? null
      : audioSlots.length === 1
      ? audioSlots[0].track.name
      : `${audioSlots[0].track.name} (+${audioSlots.length - 1} lainnya)`;

  return (
    <div className="flex flex-col gap-3 w-full">
      {/* =================================================================== */}
      {/* TOP MUROTAL STUDIO HEADER BAR (Uses Workspace Preview & Inputs)     */}
      {/* =================================================================== */}
      <div
        className={`bg-neutral-900 border rounded-xl px-4 py-3 flex flex-col gap-2.5 shadow-lg transition-colors ${
          isMurotalActive ? 'border-emerald-500/45' : 'border-neutral-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-extrabold text-amber-400 tracking-tight">
                Murotal Studio
              </span>
              <span className="text-neutral-600">·</span>
              <span className="text-xs font-semibold text-neutral-200">
                {selectedSurahMeta.name} ({selectedSurahMeta.arabicName})
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/25 truncate max-w-[210px]">
                {activeTranslationMeta.language} — {activeTranslationMeta.author}
              </span>
            </div>
            <p className="text-[11px] text-neutral-400 mt-0.5 truncate">
              {!isMurotalActive
                ? 'Mode Murotal sedang OFF. Klik "Aktifkan Murotal" untuk memakai fitur Murotal.'
                : alignStatus ||
                  (audioSlots.length > 0
                    ? `Audio Workspace: ${primaryAudioName} (${formatMmSs(totalAudioDur)}) · ${cues.length} cue`
                    : 'Tampilan & audio mengikuti Preview Workspace sebelah kiri secara real-time.')}
            </p>
          </div>

          {/* MASTER ON/OFF TOGGLE BUTTON: Aktifkan Murotal */}
          <button
            type="button"
            onClick={onToggleMurotalActive}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-all shrink-0 shadow-md ${
              isMurotalActive
                ? 'bg-emerald-500 hover:bg-emerald-400 text-neutral-950 border-emerald-300 shadow-emerald-500/25'
                : 'bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border-neutral-700 hover:border-amber-500/50'
            }`}
            title="ON: Aktifkan semua fitur Murotal & nonaktifkan Spektrum, Timestamp, Teks Video, Logo, Efek & Loop, dan Auto Lirik | OFF: Kembali ke mode Looping biasa"
          >
            <Power className="w-3.5 h-3.5" />
            <span>Aktifkan Murotal: {isMurotalActive ? 'ON' : 'OFF'}</span>
          </button>
        </div>

        {!isMurotalActive && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-200">
            <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>
              Semua fitur Murotal sedang nonaktif. Klik <strong className="text-white">Aktifkan Murotal</strong> di kanan atas untuk mengaktifkan Murotal (otomatis menonaktifkan Spektrum, Timestamp, Teks Video, Logo, Efek &amp; Loop, dan Auto Lirik).
            </span>
          </div>
        )}

        {/* Action Toolbar Buttons */}
        <div
          className={`flex flex-wrap items-center gap-1.5 transition-opacity ${
            isMurotalActive ? '' : 'opacity-45 pointer-events-none select-none'
          }`}
          aria-disabled={!isMurotalActive}
        >
          {/* 1. Qur'an (Surah & Ayat Picker) */}
          <button
            type="button"
            disabled={!isMurotalActive}
            onClick={() => setShowSurahModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/35 transition-colors"
            title="Pilih Surah & Rentang Ayat Al-Qur'an"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Qur&apos;an</span>
          </button>

          {/* 2. Terjemah (Official Non-AI Multi-Language Translations) */}
          <button
            type="button"
            disabled={!isMurotalActive}
            onClick={() => {
              setTerjemahDraftId(edition);
              setShowTerjemahModal(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 transition-colors"
            title="Tambahkan terjemahan resmi (non-AI) untuk audio murotal Arab dalam berbagai bahasa"
          >
            <Languages className="w-3.5 h-3.5" />
            <span>Terjemah</span>
          </button>

          {/* 3. Subtitle (On/Off) */}
          <button
            type="button"
            onClick={handleToggleSubtitleButton}
            disabled={!isMurotalActive || isAligning}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              subtitleEnabled
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/45 hover:bg-emerald-500/25'
                : 'bg-neutral-950 text-neutral-400 border-neutral-700 hover:text-white hover:bg-neutral-800'
            }`}
            title="ON: Tampilkan subtitle Arab & terjemahan di Preview Workspace | OFF: Sembunyikan subtitle"
          >
            {isAligning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Subtitles className="w-3.5 h-3.5" />
            )}
            <span>Subtitle: {subtitleEnabled ? 'ON' : 'OFF'}</span>
          </button>

          {/* 3b. Mode Render Subtitle: Hardsub (Nempel Permanen ASS Turbo) vs Softsub (Hybrid Stream Copy) */}
          {subtitleEnabled && (
            <div
              className="inline-flex items-center p-0.5 rounded-full bg-neutral-950 border border-neutral-700 text-[11px] font-semibold"
              title="Pilih Hardsub (teks nempel permanen di video via ASS Turbo HD) atau Softsub (Hybrid Stream Copy + CC & .srt)"
            >
              <button
                type="button"
                disabled={!isMurotalActive}
                onClick={() => onChangeSubtitleMode('hardsub')}
                className={`px-2.5 py-1 rounded-full transition-colors ${
                  subtitleMode !== 'softsub'
                    ? 'bg-amber-500 text-neutral-950 font-bold'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Hardsub (Nempel)
              </button>
              <button
                type="button"
                disabled={!isMurotalActive}
                onClick={() => onChangeSubtitleMode('softsub')}
                className={`px-2.5 py-1 rounded-full transition-colors ${
                  subtitleMode === 'softsub'
                    ? 'bg-cyan-500 text-neutral-950 font-bold'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Softsub (Copy)
              </button>
            </div>
          )}

          {/* 4. Manual */}
          <button
            type="button"
            disabled={!isMurotalActive}
            onClick={() => {
              setManualBulkText(cues.map((c) => c.translation).join('\n'));
              setManualNewStart(
                cues.length > 0 ? String(Number(cues[cues.length - 1].endSec.toFixed(1))) : '0'
              );
              setManualNewEnd(
                cues.length > 0 ? String(Number((cues[cues.length - 1].endSec + 5).toFixed(1))) : '5'
              );
              setShowManualModal(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 transition-colors"
            title="Tulis atau edit terjemahan & teks Arab secara manual"
          >
            <PenLine className="w-3.5 h-3.5" />
            <span>Manual</span>
          </button>

          {/* 5. Gaya */}
          <button
            type="button"
            disabled={!isMurotalActive}
            onClick={() => setShowGayaModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 transition-colors"
            title="Atur gaya garis pembatas antara subtitle Arab dan terjemahan"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Gaya</span>
          </button>

          {/* 6. Efek Audio Murotal (Gema Masjid, Merdu, Jernih, 3D) */}
          <button
            type="button"
            disabled={!isMurotalActive}
            onClick={() => setShowAudioFxModal(true)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              styleConfig.audioEffectEnabled && styleConfig.audioEffectPreset !== 'original'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/45 hover:bg-emerald-500/25'
                : 'bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border-neutral-700'
            }`}
            title="Efek Audio Murotal: 18 pilihan gema masjid, merdu, jernih, studio, & 3D"
          >
            <AudioWaveform className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              Efek Audio
              {styleConfig.audioEffectEnabled && styleConfig.audioEffectPreset !== 'original'
                ? ` · ${activeAudioPresetMeta.shortName}`
                : ''}
            </span>
          </button>

          {/* 7. Logo Murotal (Upload Logo + Setting Posisi & Ukuran) */}
          <button
            type="button"
            disabled={!isMurotalActive}
            onClick={() => setShowLogoModal(true)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              logoConfig.enabled && logoConfig.url
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/45 hover:bg-amber-500/25'
                : 'bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border-neutral-700'
            }`}
            title="Upload logo channel/watermark Murotal dan atur posisi serta ukurannya"
          >
            <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
            <span>Logo{logoConfig.enabled && logoConfig.url ? ' ✓' : ''}</span>
          </button>

          {/* 8. Pengaturan (Hugging Face Token) */}
          <button
            type="button"
            disabled={!isMurotalActive}
            onClick={() => {
              setHfTokenDraft(hfToken);
              setShowSettingsModal(true);
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              hfToken
                ? 'bg-neutral-950 text-emerald-300 border-emerald-500/40 hover:bg-neutral-800'
                : 'bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border-neutral-700'
            }`}
            title="Pengaturan Token Hugging Face untuk Subtitle Aligner"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Pengaturan{hfToken ? ' ✓' : ''}</span>
          </button>

          {/* 9. Daftar (Riwayat Render Projek) */}
          <button
            type="button"
            disabled={!isMurotalActive}
            onClick={() => setShowHistoryModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 transition-colors"
            title="Daftar riwayat render projek Murotal"
          >
            <History className="w-3.5 h-3.5" />
            <span>Daftar{renderHistory.length > 0 ? ` (${renderHistory.length})` : ''}</span>
          </button>

          {/* 10. Hapus Project */}
          <button
            type="button"
            disabled={!isMurotalActive}
            onClick={() => setShowClearConfirm(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/35 transition-colors"
            title="Hapus & bersihkan project saat ini"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Hapus Project</span>
          </button>
        </div>
      </div>

      {/* Main Murotal Body Wrapper (disabled when Aktifkan Murotal is OFF) */}
      <div
        className={`flex flex-col gap-3 transition-opacity ${
          isMurotalActive ? '' : 'opacity-45 pointer-events-none select-none grayscale-[30%]'
        }`}
        aria-disabled={!isMurotalActive}
      >
      {/* Status Alerts */}
      {alignError && (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{alignError}</span>
          </div>
          <button type="button" onClick={() => setAlignError(null)} className="text-red-300/70 hover:text-red-200">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {alignWarning && (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
          <span>{alignWarning}</span>
          <button type="button" onClick={() => setAlignWarning(null)} className="text-amber-300/70 hover:text-amber-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* PENGATURAN TAMPILAN: ARAB, TERJEMAH, GARIS (Langsung di samping Preview) */}
      {/* ================================================================= */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-3 flex flex-col gap-2.5 shadow-lg">
        {/* Top Settings Row: Surah/Audio label, Rasio, Animasi, WBW, Reset */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSurahModal(true)}
              className="text-[11px] font-mono text-neutral-300 hover:text-amber-300 truncate max-w-[155px]"
              title="Klik untuk ganti Surah & rentang ayat"
            >
              {primaryAudioName || `${String(selectedSurah).padStart(3, '0')}-${selectedSurahMeta.name.toLowerCase()}.mp3`} ▾
            </button>

            <label className="flex items-center gap-1 text-neutral-400">
              <span>Rasio</span>
              <select
                value={styleConfig.aspectRatio}
                onChange={(e) =>
                  onChangeStyleConfig((prev) => ({
                    ...prev,
                    aspectRatio: e.target.value as MurotalAspectRatio,
                  }))
                }
                className="bg-neutral-950 border border-neutral-700 rounded-md px-1.5 py-0.5 text-xs text-neutral-100 focus:outline-none focus:border-amber-500"
              >
                <option value="16:9">16:9</option>
                <option value="9:16">9:16</option>
                <option value="1:1">1:1</option>
                <option value="4:5">4:5</option>
              </select>
            </label>

            <label className="flex items-center gap-1 text-neutral-400">
              <span>Animasi</span>
              <select
                value={styleConfig.animation}
                onChange={(e) =>
                  onChangeStyleConfig((prev) => ({
                    ...prev,
                    animation: e.target.value as MurotalAnimationStyle,
                  }))
                }
                className="bg-neutral-950 border border-neutral-700 rounded-md px-1.5 py-0.5 text-xs text-neutral-100 focus:outline-none focus:border-amber-500"
              >
                <option value="fade">Fade</option>
                <option value="slide_up">Slide Up</option>
                <option value="zoom_soft">Zoom Soft</option>
                <option value="none">Tanpa Animasi</option>
              </select>
            </label>

            {/* WBW (Word-by-Word highlight) */}
            <div className="flex items-center gap-1 text-neutral-400">
              <button
                type="button"
                onClick={() =>
                  onChangeStyleConfig((prev) => ({ ...prev, wbwEnabled: !prev.wbwEnabled }))
                }
                className={`px-1.5 py-0.5 rounded text-[11px] font-semibold border transition-colors ${
                  styleConfig.wbwEnabled
                    ? 'bg-lime-500/20 text-lime-300 border-lime-500/40'
                    : 'bg-neutral-950 text-neutral-400 border-neutral-700 hover:text-neutral-200'
                }`}
                title="Aktifkan/nonaktifkan highlight kata per kata (Word-by-Word)"
              >
                WBW
              </button>
              <input
                type="color"
                value={styleConfig.wbwBaseColor}
                onChange={(e) =>
                  onChangeStyleConfig((prev) => ({ ...prev, wbwBaseColor: e.target.value }))
                }
                className="w-5 h-5 rounded border border-neutral-700 bg-transparent cursor-pointer"
                title="Warna dasar kata WBW"
              />
              <input
                type="color"
                value={styleConfig.wbwHighlightColor}
                onChange={(e) =>
                  onChangeStyleConfig((prev) => ({ ...prev, wbwHighlightColor: e.target.value }))
                }
                className="w-5 h-5 rounded border border-neutral-700 bg-transparent cursor-pointer"
                title="Warna sorotan kata aktif WBW"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => onChangeStyleConfig(DEFAULT_MUROTAL_STYLE)}
            className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-neutral-950 hover:bg-neutral-800 border border-neutral-700 text-[11px] text-neutral-300 hover:text-white transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        </div>

        {/* ARAB & TERJEMAH Cards Side-by-Side (Compact so Preview stays in view) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {/* ARAB Box */}
          <div className="p-2.5 rounded-xl bg-neutral-950/80 border border-amber-500/40 flex flex-col gap-1.5">
            <div className="text-[11px] font-bold tracking-wider text-amber-400 uppercase">
              ARAB
            </div>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={styleConfig.arabicColor}
                onChange={(e) =>
                  onChangeStyleConfig((prev) => ({ ...prev, arabicColor: e.target.value }))
                }
                className="w-7 h-6 rounded border border-neutral-700 bg-transparent cursor-pointer shrink-0"
                title="Warna Teks Arab"
              />
              <select
                value={styleConfig.arabicFont}
                onChange={(e) =>
                  onChangeStyleConfig((prev) => ({ ...prev, arabicFont: e.target.value }))
                }
                className="flex-1 bg-neutral-900 border border-neutral-700 rounded-lg px-2 py-1 text-xs text-neutral-100 focus:outline-none focus:border-amber-500"
              >
                <option value="Amiri">Amiri</option>
                <option value="Scheherazade New">Scheherazade New</option>
                <option value="Noto Naskh Arabic">Noto Naskh Arabic</option>
                <option value="serif">Traditional Arabic Serif</option>
              </select>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-neutral-400 w-11 shrink-0 text-[11px]">Ukuran</span>
              <input
                type="range"
                min={20}
                max={140}
                step={1}
                value={styleConfig.arabicSize}
                onChange={(e) =>
                  onChangeStyleConfig((prev) => ({ ...prev, arabicSize: Number(e.target.value) }))
                }
                className="flex-1 accent-amber-400 cursor-pointer"
              />
              <span className="font-mono text-neutral-200 w-9 text-right text-[11px]">
                {styleConfig.arabicSize}%
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-neutral-400 w-11 shrink-0 text-[11px]">Posisi</span>
              <input
                type="range"
                min={5}
                max={95}
                step={1}
                value={styleConfig.arabicPosY}
                onChange={(e) =>
                  onChangeStyleConfig((prev) => ({ ...prev, arabicPosY: Number(e.target.value) }))
                }
                className="flex-1 accent-amber-400 cursor-pointer"
              />
              <span className="font-mono text-neutral-200 w-9 text-right text-[11px]">
                {styleConfig.arabicPosY}%
              </span>
            </div>
          </div>

          {/* TERJEMAH Box */}
          <div className="p-2.5 rounded-xl bg-neutral-950/80 border border-amber-500/40 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-wider text-amber-400 uppercase">
                TERJEMAH
              </span>
              <button
                type="button"
                onClick={() => {
                  setTerjemahDraftId(edition);
                  setShowTerjemahModal(true);
                }}
                className="text-[10px] text-cyan-300 hover:text-cyan-200 underline truncate max-w-[130px]"
                title="Ganti bahasa terjemahan resmi"
              >
                {activeTranslationMeta.language}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={styleConfig.translationColor}
                onChange={(e) =>
                  onChangeStyleConfig((prev) => ({ ...prev, translationColor: e.target.value }))
                }
                className="w-7 h-6 rounded border border-neutral-700 bg-transparent cursor-pointer shrink-0"
                title="Warna Teks Terjemahan"
              />
              <select
                value={styleConfig.translationFont}
                onChange={(e) =>
                  onChangeStyleConfig((prev) => ({ ...prev, translationFont: e.target.value }))
                }
                className="flex-1 bg-neutral-900 border border-neutral-700 rounded-lg px-2 py-1 text-xs text-neutral-100 focus:outline-none focus:border-amber-500"
              >
                <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                <option value="Segoe UI">Segoe UI</option>
                <option value="Amiri">Amiri Serif</option>
                <option value="Georgia">Georgia</option>
                <option value="JetBrains Mono">JetBrains Mono</option>
              </select>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-neutral-400 w-11 shrink-0 text-[11px]">Ukuran</span>
              <input
                type="range"
                min={20}
                max={140}
                step={1}
                value={styleConfig.translationSize}
                onChange={(e) =>
                  onChangeStyleConfig((prev) => ({
                    ...prev,
                    translationSize: Number(e.target.value),
                  }))
                }
                className="flex-1 accent-amber-400 cursor-pointer"
              />
              <span className="font-mono text-neutral-200 w-9 text-right text-[11px]">
                {styleConfig.translationSize}%
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-neutral-400 w-11 shrink-0 text-[11px]">Posisi</span>
              <input
                type="range"
                min={5}
                max={95}
                step={1}
                value={styleConfig.translationPosY}
                onChange={(e) =>
                  onChangeStyleConfig((prev) => ({
                    ...prev,
                    translationPosY: Number(e.target.value),
                  }))
                }
                className="flex-1 accent-amber-400 cursor-pointer"
              />
              <span className="font-mono text-neutral-200 w-9 text-right text-[11px]">
                {styleConfig.translationPosY}%
              </span>
            </div>
          </div>
        </div>

        {/* GARIS Box (Compact 2-Column Sliders) */}
        <div className="p-2.5 rounded-xl bg-neutral-950/80 border border-amber-500/40 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold tracking-wider text-amber-400 uppercase">
                GARIS
              </span>
              <input
                type="color"
                value={styleConfig.dividerColor}
                onChange={(e) =>
                  onChangeStyleConfig((prev) => ({ ...prev, dividerColor: e.target.value }))
                }
                className="w-6 h-5 rounded border border-neutral-700 bg-transparent cursor-pointer"
                title="Warna Garis Pembatas"
              />
              <button
                type="button"
                onClick={() => setShowGayaModal(true)}
                className="text-[11px] text-amber-300/90 hover:text-amber-200 underline"
              >
                {MUROTAL_DIVIDER_STYLES.find((d) => d.id === styleConfig.dividerStyle)?.name ||
                  'Ornamen Klasik Emas'}
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                onChangeStyleConfig((prev) => ({ ...prev, dividerEnabled: !prev.dividerEnabled }))
              }
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors ${
                styleConfig.dividerEnabled
                  ? 'bg-red-500/10 hover:bg-red-500/20 text-red-300 border-red-500/35'
                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/40'
              }`}
            >
              {styleConfig.dividerEnabled ? 'Hapus garis' : 'Tampilkan garis'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-neutral-400 w-11 shrink-0 text-[11px]">Ukuran</span>
              <input
                type="range"
                min={10}
                max={100}
                step={1}
                disabled={!styleConfig.dividerEnabled}
                value={styleConfig.dividerSize}
                onChange={(e) =>
                  onChangeStyleConfig((prev) => ({ ...prev, dividerSize: Number(e.target.value) }))
                }
                className="flex-1 accent-amber-400 cursor-pointer disabled:opacity-40"
              />
              <span className="font-mono text-neutral-200 w-9 text-right text-[11px]">
                {styleConfig.dividerSize}%
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-neutral-400 w-11 shrink-0 text-[11px]">Posisi</span>
              <input
                type="range"
                min={5}
                max={95}
                step={1}
                disabled={!styleConfig.dividerEnabled}
                value={styleConfig.dividerPosY}
                onChange={(e) =>
                  onChangeStyleConfig((prev) => ({ ...prev, dividerPosY: Number(e.target.value) }))
                }
                className="flex-1 accent-amber-400 cursor-pointer disabled:opacity-40"
              />
              <span className="font-mono text-neutral-200 w-9 text-right text-[11px]">
                {styleConfig.dividerPosY}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* SUBTITLE CUE LIST (Compact & Collapsible, Synced with Preview)      */}
      {/* =================================================================== */}
      <div className="bg-neutral-900 border border-amber-500/30 rounded-xl flex flex-col overflow-hidden shadow-xl max-h-[260px]">
        <div className="px-4 py-2 border-b border-neutral-800 bg-neutral-950/60 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold text-neutral-100 uppercase tracking-wider">Subtitle</h3>
            <button
              type="button"
              onClick={() => runSubtitleAligner()}
              disabled={isAligning}
              className="flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 transition-colors disabled:opacity-50"
              title="Jalankan ulang Aligner Subtitle Arab & Terjemahan dari Audio Workspace"
            >
              {isAligning ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Sparkles className="w-3 h-3" />
              )}
              <span>{isAligning ? 'Menyinkronkan...' : 'Sinkronkan'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-neutral-400 text-[11px]">Ikuti</span>
            <button
              type="button"
              onClick={() => setFollowPlayback((p) => !p)}
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border transition-colors ${
                followPlayback
                  ? 'bg-amber-400 text-neutral-950 border-amber-300'
                  : 'bg-neutral-900 text-neutral-300 border-neutral-700 hover:text-white'
              }`}
            >
              {followPlayback ? 'On' : 'Off'}
            </button>
            <span className="font-mono text-[11px] text-neutral-400">{cues.length} cue</span>
            <button
              type="button"
              onClick={() => setIsSubtitleCollapsed((p) => !p)}
              className="flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-[10px] font-semibold"
              title={isSubtitleCollapsed ? 'Tampilkan daftar cue subtitle' : 'Ciutkan daftar cue subtitle'}
            >
              {isSubtitleCollapsed ? (
                <>
                  <ChevronDown className="w-3 h-3" />
                  <span>Buka</span>
                </>
              ) : (
                <>
                  <ChevronUp className="w-3 h-3" />
                  <span>Ciutkan</span>
                </>
              )}
            </button>
          </div>
        </div>

        {!isSubtitleCollapsed && (
          <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-2 min-h-[100px]">
            {cues.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-4 px-3 gap-2">
                <div>
                  <p className="text-xs font-semibold text-neutral-200">
                    Belum ada cue Subtitle Murotal
                  </p>
                  <p className="text-[11px] text-neutral-400 mt-0.5 max-w-sm">
                    Masukkan Audio Murotal di panel <strong className="text-cyan-300">Audio &amp; Sound FX</strong> sebelah kiri, pilih bahasa di menu <strong className="text-cyan-300">Terjemah</strong>, lalu klik <strong className="text-amber-300">Sinkronkan</strong>.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => runSubtitleAligner()}
                    disabled={isAligning}
                    className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold transition-colors"
                  >
                    {isAligning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>Generate Subtitle {selectedSurahMeta.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowManualModal(true)}
                    className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tulis Manual</span>
                  </button>
                </div>
              </div>
            ) : (
              cues.map((cue) => {
                const isActive = activeCue?.id === cue.id;
                const rtlTrans = isRtlText(cue.translation);
                return (
                  <div
                    key={cue.id}
                    ref={(el) => {
                      cueCardRefs.current[cue.id] = el;
                    }}
                    className={`p-2.5 rounded-xl border transition-all flex flex-col gap-1.5 ${
                      isActive
                        ? 'bg-neutral-950 border-amber-400/70 shadow-md shadow-amber-500/10'
                        : 'bg-neutral-950/70 border-neutral-800 hover:border-neutral-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSeek(cue.startSec)}
                        className="flex items-center gap-2 text-left group"
                        title="Klik untuk lompat Preview Workspace ke cue ini"
                      >
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/35">
                          {cue.label}
                        </span>
                        <span className="font-mono text-xs text-neutral-400 group-hover:text-amber-300">
                          {formatMmSs(cue.startSec)} – {formatMmSs(cue.endSec)}
                        </span>
                      </button>

                      <div className="flex items-center gap-1 text-[10px] font-mono text-neutral-400">
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          value={cue.startSec}
                          onChange={(e) =>
                            handleUpdateCue(cue.id, { startSec: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="w-14 bg-neutral-900 border border-neutral-800 rounded px-1.5 py-0.5 text-center text-neutral-200 focus:outline-none focus:border-amber-500"
                          title="Detik mulai"
                        />
                        <span>–</span>
                        <input
                          type="number"
                          step="0.5"
                          min={0.5}
                          value={cue.endSec}
                          onChange={(e) =>
                            handleUpdateCue(cue.id, {
                              endSec: Math.max(cue.startSec + 0.3, Number(e.target.value) || cue.startSec + 1),
                            })
                          }
                          className="w-14 bg-neutral-900 border border-neutral-800 rounded px-1.5 py-0.5 text-center text-neutral-200 focus:outline-none focus:border-amber-500"
                          title="Detik selesai"
                        />
                      </div>
                    </div>

                    <textarea
                      dir="rtl"
                      rows={1}
                      value={cue.arabic}
                      onChange={(e) => handleUpdateCue(cue.id, { arabic: e.target.value })}
                      placeholder="Tulis teks Arab ayat..."
                      className="w-full bg-neutral-900 border border-neutral-800 focus:border-amber-500/60 rounded-lg px-2.5 py-1 text-base leading-relaxed text-white text-right font-[Amiri,serif] focus:outline-none resize-y"
                    />

                    <textarea
                      dir={rtlTrans ? 'rtl' : 'ltr'}
                      rows={1}
                      value={cue.translation}
                      onChange={(e) => handleUpdateCue(cue.id, { translation: e.target.value })}
                      placeholder="Tulis terjemahan manual di sini..."
                      className={`w-full bg-neutral-900 border border-neutral-800 focus:border-amber-500/60 rounded-lg px-2.5 py-1 text-xs leading-relaxed text-neutral-200 focus:outline-none resize-y ${
                        rtlTrans ? 'text-right' : 'text-left'
                      }`}
                    />

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSplitCue(cue.id)}
                          className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-[11px] font-medium text-neutral-200 transition-colors"
                          title="Pecah cue ini menjadi 2 bagian"
                        >
                          <Scissors className="w-3 h-3" />
                          <span>Split</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleUndoCues}
                          disabled={cueHistoryStack.length === 0}
                          className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-neutral-900 hover:bg-neutral-800 disabled:opacity-40 border border-neutral-700 text-[11px] font-medium text-neutral-300 transition-colors"
                          title="Batalkan perubahan terakhir"
                        >
                          <Undo2 className="w-3 h-3" />
                          <span>Undo</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteCue(cue.id)}
                        className="px-2.5 py-0.5 rounded-full bg-neutral-900 hover:bg-red-500/20 border border-neutral-700 hover:border-red-500/40 text-[11px] font-medium text-neutral-300 hover:text-red-300 transition-colors"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* FITUR SEAMLESS LOOP VIDEO & EFEK AUDIO MUROTAL                    */}
      {/* ================================================================= */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-3 flex flex-col gap-2.5 shadow-lg">
        {/* FITUR SEAMLESS LOOP VIDEO */}
        <div className="p-3 rounded-xl bg-neutral-950/80 border border-amber-500/40 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-neutral-900 border border-neutral-800 rounded-md text-amber-400">
                <Repeat className="w-3.5 h-3.5" />
              </div>
              <div>
                <h4 className="text-[11px] font-bold tracking-wider text-amber-400 uppercase">
                  Fitur Seamless (Mode Murotal)
                </h4>
                <p className="text-[10px] text-neutral-400">
                  Crossfade ujung-ke-awal video latar &amp; audio agar looping Murotal 100% mulus tidak patah
                </p>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                styleConfig.seamlessTransition
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-neutral-900 text-neutral-500 border-neutral-800'
              }`}
            >
              {styleConfig.seamlessTransition
                ? `ON · ${styleConfig.crossfadeDuration.toFixed(1)}s`
                : 'OFF'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <label className="flex items-center gap-2 cursor-pointer px-2.5 py-1.5 rounded-lg bg-neutral-900/70 border border-neutral-800 hover:border-amber-500/40 transition-colors">
              <input
                type="checkbox"
                checked={styleConfig.seamlessTransition}
                onChange={(e) =>
                  onChangeStyleConfig((prev) => ({
                    ...prev,
                    seamlessTransition: e.target.checked,
                  }))
                }
                className="rounded bg-neutral-800 border-neutral-700 text-amber-500 focus:ring-0"
              />
              <span className="text-neutral-200 text-[11px] font-medium">
                Video Seamless Crossfade
              </span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer px-2.5 py-1.5 rounded-lg bg-neutral-900/70 border border-neutral-800 hover:border-amber-500/40 transition-colors">
              <input
                type="checkbox"
                checked={styleConfig.audioZeroClick}
                onChange={(e) =>
                  onChangeStyleConfig((prev) => ({
                    ...prev,
                    audioZeroClick: e.target.checked,
                  }))
                }
                className="rounded bg-neutral-800 border-neutral-700 text-amber-500 focus:ring-0"
              />
              <span className="text-neutral-200 text-[11px] font-medium">
                Audio Zero-Click (Halus Awal/Akhir)
              </span>
            </label>
          </div>

          <div className="flex items-center gap-2 text-xs pt-0.5">
            <span className="text-neutral-400 text-[11px] shrink-0">
              Durasi Crossfade Loop
            </span>
            <input
              type="range"
              min={0.5}
              max={4.0}
              step={0.5}
              disabled={!styleConfig.seamlessTransition}
              value={styleConfig.crossfadeDuration}
              onChange={(e) =>
                onChangeStyleConfig((prev) => ({
                  ...prev,
                  crossfadeDuration: parseFloat(e.target.value),
                }))
              }
              className="flex-1 accent-amber-400 cursor-pointer disabled:opacity-40"
            />
            <span className="font-mono text-neutral-100 w-16 text-right text-[11px]">
              {styleConfig.crossfadeDuration.toFixed(1)} detik
            </span>
          </div>
        </div>

        {/* EFEK AUDIO MUROTAL QUICK CARD (Gema Masjid, Merdu, Jernih, 3D) */}
        <div className="p-3 rounded-xl bg-neutral-950/80 border border-emerald-500/40 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-neutral-900 border border-neutral-800 rounded-md text-emerald-400">
                <AudioWaveform className="w-3.5 h-3.5" />
              </div>
              <div>
                <h4 className="text-[11px] font-bold tracking-wider text-emerald-400 uppercase">
                  Efek Audio Murotal (18 Preset)
                </h4>
                <p className="text-[10px] text-neutral-400">
                  Buat suara murotal bergema megah (Masjid Nabawi/Haram), merdu, syahdu, &amp; super jernih
                </p>
              </div>
            </div>
            <label className="flex items-center gap-1.5 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={styleConfig.audioEffectEnabled && styleConfig.audioEffectPreset !== 'original'}
                onChange={(e) => {
                  const nextOn = e.target.checked;
                  onChangeStyleConfig((prev) => ({
                    ...prev,
                    audioEffectEnabled: nextOn,
                    audioEffectPreset:
                      nextOn && prev.audioEffectPreset === 'original'
                        ? 'masjid_nabawi'
                        : prev.audioEffectPreset,
                  }));
                }}
                className="rounded bg-neutral-800 border-neutral-700 text-emerald-500 focus:ring-0"
              />
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                  styleConfig.audioEffectEnabled && styleConfig.audioEffectPreset !== 'original'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : 'bg-neutral-900 text-neutral-500 border-neutral-800'
                }`}
              >
                {styleConfig.audioEffectEnabled && styleConfig.audioEffectPreset !== 'original'
                  ? 'ON'
                  : 'OFF'}
              </span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={styleConfig.audioEffectEnabled ? styleConfig.audioEffectPreset : 'original'}
              onChange={(e) =>
                handleSelectAudioEffectPreset(e.target.value as MurotalAudioEffectPreset)
              }
              className="flex-1 min-w-[200px] bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs text-neutral-100 focus:border-emerald-500/60 focus:outline-none"
            >
              {MUROTAL_AUDIO_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.categoryLabel} — {p.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setShowAudioFxModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 text-[11px] font-semibold transition-colors shrink-0"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Pilih &amp; Atur Detail</span>
            </button>
          </div>

          {styleConfig.audioEffectEnabled && styleConfig.audioEffectPreset !== 'original' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 pt-1 border-t border-neutral-800/80 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-neutral-400 text-[11px] w-16 shrink-0">Gema</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={styleConfig.audioReverbMix}
                  onChange={(e) =>
                    onChangeStyleConfig((prev) => ({
                      ...prev,
                      audioReverbMix: Number(e.target.value),
                    }))
                  }
                  className="flex-1 accent-emerald-400 cursor-pointer"
                />
                <span className="font-mono text-neutral-200 w-9 text-right text-[11px]">
                  {styleConfig.audioReverbMix}%
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-neutral-400 text-[11px] w-16 shrink-0">Jernih</span>
                <input
                  type="range"
                  min={-6}
                  max={8}
                  step={0.5}
                  value={styleConfig.audioClarity}
                  onChange={(e) =>
                    onChangeStyleConfig((prev) => ({
                      ...prev,
                      audioClarity: Number(e.target.value),
                    }))
                  }
                  className="flex-1 accent-emerald-400 cursor-pointer"
                />
                <span className="font-mono text-neutral-200 w-11 text-right text-[11px]">
                  {styleConfig.audioClarity >= 0 ? `+${styleConfig.audioClarity}` : styleConfig.audioClarity}dB
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
      </div>

      {/* =================================================================== */}
      {/* MODAL: LOGO VIDEO MUROTAL (UPLOAD + POSISI + UKURAN)               */}
      {/* =================================================================== */}
      {showLogoModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 bg-neutral-950/70">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-400">
                  <ImageIcon className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Logo Video Murotal</h3>
                  <p className="text-[11px] text-neutral-400">
                    Upload logo channel/watermark lalu atur posisi &amp; ukurannya
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {logoConfig.url && (
                  <button
                    type="button"
                    onClick={() => onChangeLogoConfig({ enabled: !logoConfig.enabled })}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                      logoConfig.enabled
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
                        : 'bg-neutral-800 text-neutral-400 border-neutral-700 hover:text-neutral-200'
                    }`}
                  >
                    {logoConfig.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    <span>{logoConfig.enabled ? 'Aktif' : 'Sembunyi'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowLogoModal(false)}
                  className="text-neutral-400 hover:text-white p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <input
              ref={logoFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
              onChange={handleLogoInputChange}
              className="hidden"
            />

            <div className="p-5 overflow-y-auto flex flex-col gap-3.5 text-xs">
              {logoUploadError && (
                <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                  {logoUploadError}
                </div>
              )}

              {!logoConfig.url ? (
                <div
                  onClick={() => logoFileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleLogoDrop}
                  className="flex flex-col items-center justify-center gap-2 p-7 rounded-xl border-2 border-dashed border-neutral-700 hover:border-amber-500/70 bg-neutral-950/70 hover:bg-neutral-950 cursor-pointer transition-all text-center"
                >
                  <div className="p-3 rounded-full bg-amber-500/10 text-amber-400">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-neutral-200">
                      Klik atau seret file Logo Murotal ke sini
                    </p>
                    <p className="text-[11px] text-neutral-500 mt-0.5">
                      Mendukung PNG transparan (disarankan), JPG, WebP, GIF, SVG
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3.5">
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-neutral-950 border border-neutral-800">
                    <div className="w-14 h-14 rounded-lg border border-neutral-700 bg-neutral-900 bg-[radial-gradient(#404040_1px,transparent_1px)] [background-size:8px_8px] flex items-center justify-center overflow-hidden shrink-0 p-1">
                      <img
                        src={logoConfig.url}
                        alt={logoConfig.name}
                        className="max-w-full max-h-full object-contain"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-neutral-100 truncate">{logoConfig.name}</p>
                      <p className="text-[11px] text-amber-400 flex items-center gap-1 mt-0.5">
                        <Move className="w-3 h-3 shrink-0" />
                        <span>Bisa juga digeser &amp; ubah ukuran langsung di layar preview</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => logoFileInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-medium transition-colors"
                      >
                        Ganti
                      </button>
                      <button
                        type="button"
                        onClick={onRemoveLogo}
                        className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 transition-colors"
                        title="Hapus logo Murotal"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Quick Position Presets */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-neutral-400">
                        Posisi Cepat (atau atur slider X / Y)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeLogoConfig({ x: 82, y: 4, widthPercent: 14, opacity: 0.92 })
                        }
                        className="flex items-center gap-1 text-[10px] text-neutral-400 hover:text-amber-400 transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {logoSnapPresets.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={preset.apply}
                          className="px-1.5 py-1.5 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-[10px] font-medium text-neutral-300 hover:text-white transition-colors text-center"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Size, Opacity & Position Sliders */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-neutral-300 font-medium flex items-center gap-1">
                          <Maximize2 className="w-3 h-3 text-amber-400" />
                          Ukuran Logo
                        </span>
                        <span className="font-mono text-amber-400 font-semibold">
                          {Math.round(logoConfig.widthPercent)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={4}
                        max={55}
                        step={1}
                        value={logoConfig.widthPercent}
                        onChange={(e) => onChangeLogoConfig({ widthPercent: Number(e.target.value) })}
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-neutral-300 font-medium">Opasitas</span>
                        <span className="font-mono text-amber-400 font-semibold">
                          {Math.round(logoConfig.opacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={1.0}
                        step={0.02}
                        value={logoConfig.opacity}
                        onChange={(e) => onChangeLogoConfig({ opacity: Number(e.target.value) })}
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-neutral-400">Posisi Horizontal (X)</span>
                        <span className="font-mono text-neutral-300">{Math.round(logoConfig.x)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={95}
                        step={1}
                        value={logoConfig.x}
                        onChange={(e) => onChangeLogoConfig({ x: Number(e.target.value) })}
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-neutral-400">Posisi Vertikal (Y)</span>
                        <span className="font-mono text-neutral-300">{Math.round(logoConfig.y)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={95}
                        step={1}
                        value={logoConfig.y}
                        onChange={(e) => onChangeLogoConfig({ y: Number(e.target.value) })}
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-neutral-800 bg-neutral-950/40">
              <button
                type="button"
                onClick={() => setShowLogoModal(false)}
                className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: TERJEMAH RESMI AL-QUR'AN (NON-AI, MULTI-BAHASA LENGKAP)      */}
      {/* =================================================================== */}
      {showTerjemahModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-3xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 bg-neutral-950/70">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-cyan-500/15 border border-cyan-500/35 text-cyan-300">
                  <Languages className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Terjemah Resmi Al-Qur&apos;an (Non-AI · {OFFICIAL_QURAN_TRANSLATIONS.length} Edisi)
                  </h3>
                  <p className="text-[11px] text-neutral-400">
                    Pilih terjemahan resmi dari Qur&apos;an publikasi sah (bukan AI) untuk audio murotal Arab Anda
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowTerjemahModal(false)}
                className="text-neutral-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search & Language Filter Controls */}
            <div className="px-5 py-3 border-b border-neutral-800 bg-neutral-950/40 flex flex-col gap-2.5">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={terjemahSearch}
                    onChange={(e) => setTerjemahSearch(e.target.value)}
                    placeholder="Cari bahasa atau nama penerjemah (misal: Indonesian, Achinese, English, Turkish, Tafseer...)"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-xl pl-9 pr-8 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                  />
                  {terjemahSearch && (
                    <button
                      type="button"
                      onClick={() => setTerjemahSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <select
                  value={terjemahLangFilter}
                  onChange={(e) => setTerjemahLangFilter(e.target.value)}
                  className="bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400 sm:w-52"
                >
                  <option value="all">Semua Bahasa ({allTranslationLanguages.length})</option>
                  {allTranslationLanguages.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {['all', 'Indonesian', 'English', 'Arabic', 'Malay', 'Javanese', 'Turkish', 'Urdu', 'French', 'German'].map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setTerjemahLangFilter(lang)}
                    className={`px-2.5 py-0.5 rounded-full border font-medium transition-colors ${
                      terjemahLangFilter === lang
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                        : 'bg-neutral-900 text-neutral-400 border-neutral-800 hover:text-white'
                    }`}
                  >
                    {lang === 'all' ? 'Semua' : lang}
                  </button>
                ))}
              </div>
            </div>

            {/* Translations Directory Grouped by Language */}
            <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-3 text-xs">
              {groupedTranslations.length === 0 ? (
                <div className="py-12 text-center text-neutral-500">
                  Tidak ada terjemahan yang cocok dengan kata kunci &ldquo;{terjemahSearch}&rdquo;.
                </div>
              ) : (
                groupedTranslations.map((grp) => (
                  <div key={grp.language} className="flex flex-col gap-1.5">
                    <div className="sticky top-0 z-10 px-2.5 py-1 bg-neutral-900/95 backdrop-blur-sm border-b border-neutral-800 flex items-center justify-between">
                      <span className="font-bold text-amber-400 text-[11px] uppercase tracking-wider">
                        {grp.language}
                      </span>
                      <span className="text-[10px] text-neutral-500 font-mono">
                        {grp.items.length} edisi
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 px-1">
                      {grp.items.map((item) => {
                        const isSelected = terjemahDraftId === item.id;
                        const isCurrentlyActive = edition === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setTerjemahDraftId(item.id)}
                            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left transition-all ${
                              isSelected
                                ? 'bg-cyan-500/15 border-cyan-400 text-white shadow-sm'
                                : 'bg-neutral-950/75 border-neutral-800 hover:border-neutral-600 text-neutral-200'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold truncate">{item.author}</div>
                              <div className="text-[10px] text-neutral-400 flex items-center gap-1.5">
                                <span>{item.language}</span>
                                {item.direction === 'rtl' && (
                                  <span className="px-1 rounded bg-neutral-800 text-amber-300 font-mono">RTL</span>
                                )}
                                {isCurrentlyActive && (
                                  <span className="text-emerald-400 font-semibold">· Aktif</span>
                                )}
                              </div>
                            </div>
                            {isSelected && <Check className="w-4 h-4 text-cyan-300 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer Actions */}
            <div className="px-5 py-3.5 border-t border-neutral-800 bg-neutral-950/60 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-[11px] text-neutral-300 truncate max-w-xs sm:max-w-sm">
                Terpilih:{' '}
                <strong className="text-cyan-300">
                  {getTranslationEditionMeta(terjemahDraftId).label}
                </strong>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowTerjemahModal(false)}
                  className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={isApplyingTranslation || isAligning}
                  onClick={() => handleApplyOfficialTranslation(terjemahDraftId, 'save_only')}
                  className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-cyan-300 border border-cyan-500/35 font-semibold disabled:opacity-50"
                >
                  Simpan Pilihan Bahasa
                </button>
                <button
                  type="button"
                  disabled={isApplyingTranslation || isAligning}
                  onClick={() =>
                    handleApplyOfficialTranslation(
                      terjemahDraftId,
                      cues.length > 0 ? 'update_cues' : 'realign'
                    )
                  }
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-bold disabled:opacity-50"
                >
                  {isApplyingTranslation || isAligning ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {cues.length > 0
                      ? 'Terapkan ke Subtitle Aktif'
                      : 'Terapkan & Muat Subtitle'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: QUR'AN SURAH & AYAH RANGE PICKER                             */}
      {/* =================================================================== */}
      {showSurahModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 bg-neutral-950/60">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-bold text-white">Pilih Surah &amp; Terjemahan Al-Qur&apos;an</h3>
              </div>
              <button type="button" onClick={() => setShowSurahModal(false)} className="text-neutral-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 flex flex-col gap-3.5 text-xs">
              <div className="flex flex-col gap-1.5">
                <label className="font-semibold text-neutral-300">Surah (1–114)</label>
                <select
                  value={selectedSurah}
                  onChange={(e) => handleSelectSurah(Number(e.target.value))}
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-amber-500"
                >
                  {QURAN_SURAHS.map((s) => (
                    <option key={s.number} value={s.number}>
                      {String(s.number).padStart(3, '0')}. {s.name} ({s.arabicName}) — {s.ayahs} ayat
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="font-semibold text-neutral-300">Ayat Mulai</label>
                  <input
                    type="number"
                    min={1}
                    max={selectedSurahMeta.ayahs}
                    value={ayahStart}
                    onChange={(e) => onChangeAyahStart(Math.max(1, Math.min(selectedSurahMeta.ayahs, Number(e.target.value) || 1)))}
                    className="w-full bg-neutral-950 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="font-semibold text-neutral-300">Ayat Akhir (maks {selectedSurahMeta.ayahs})</label>
                  <input
                    type="number"
                    min={ayahStart}
                    max={selectedSurahMeta.ayahs}
                    value={ayahEnd}
                    onChange={(e) => onChangeAyahEnd(Math.max(ayahStart, Math.min(selectedSurahMeta.ayahs, Number(e.target.value) || selectedSurahMeta.ayahs)))}
                    className="w-full bg-neutral-950 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-neutral-300">Edisi Terjemahan Resmi</label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSurahModal(false);
                      setTerjemahDraftId(edition);
                      setShowTerjemahModal(true);
                    }}
                    className="text-[11px] text-cyan-300 hover:text-cyan-200 underline"
                  >
                    Buka Pencarian Bahasa &rarr;
                  </button>
                </div>
                <select
                  value={edition}
                  onChange={(e) => onChangeEdition(e.target.value)}
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-amber-500"
                >
                  <option value="id.indonesian">Indonesian — Kemenag RI (Indonesian Islamic Affairs Ministry)</option>
                  <option value="id.muntakhab">Indonesian — Quraish Shihab (Muntakhab)</option>
                  <option value="en.sahih">English — Sahih International</option>
                  <option value="en.asad">English — Muhammad Asad</option>
                  {OFFICIAL_QURAN_TRANSLATIONS.map((ed) => (
                    <option key={ed.id} value={ed.id}>
                      {ed.label}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2 text-neutral-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeBasmala}
                  onChange={(e) => onChangeIncludeBasmala(e.target.checked)}
                  className="accent-amber-400"
                />
                <span>Sertakan Basmala di awal (untuk Surah selain Al-Fatihah &amp; At-Taubah)</span>
              </label>
            </div>
            <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-neutral-800 bg-neutral-950/40">
              <button
                type="button"
                onClick={() => setShowSurahModal(false)}
                className="px-3.5 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => runSubtitleAligner(selectedSurah, ayahStart, ayahEnd)}
                disabled={isAligning}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold"
              >
                {isAligning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>Muat &amp; Sinkronkan Subtitle</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: MANUAL TERJEMAHAN & TAMBAH CUE                               */}
      {/* =================================================================== */}
      {showManualModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 bg-neutral-950/60">
              <div className="flex items-center gap-2">
                <PenLine className="w-4 h-4 text-amber-400" />
                <div>
                  <h3 className="text-sm font-bold text-white">Editor Terjemahan &amp; Subtitle Manual</h3>
                  <p className="text-[11px] text-neutral-400">
                    Tambah cue baru atau tulis/tempel daftar terjemahan manual per baris
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setShowManualModal(false)} className="text-neutral-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex flex-col gap-4 text-xs">
              {/* Tambah 1 Cue Manual */}
              <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800 flex flex-col gap-2.5">
                <span className="font-bold text-amber-400 uppercase text-[11px]">
                  Tambah 1 Cue Baru (Arab &amp; Terjemahan Manual)
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-neutral-400">Mulai (detik)</span>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      value={manualNewStart}
                      onChange={(e) => setManualNewStart(e.target.value)}
                      className="bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-neutral-400">Selesai (detik)</span>
                    <input
                      type="number"
                      step="0.5"
                      min={0.5}
                      value={manualNewEnd}
                      onChange={(e) => setManualNewEnd(e.target.value)}
                      className="bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                    />
                  </label>
                </div>
                <textarea
                  dir="rtl"
                  rows={2}
                  value={manualNewArabic}
                  onChange={(e) => setManualNewArabic(e.target.value)}
                  placeholder="Teks Arab (opsional), misal: بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ"
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-base text-white text-right font-[Amiri,serif] focus:outline-none focus:border-amber-500"
                />
                <textarea
                  rows={2}
                  value={manualNewTranslation}
                  onChange={(e) => setManualNewTranslation(e.target.value)}
                  placeholder="Tulis terjemahan manual di sini..."
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleAddManualCue}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambahkan Cue</span>
                  </button>
                </div>
              </div>

              {/* Bulk Paste / Edit Terjemahan Manual */}
              <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-amber-400 uppercase text-[11px]">
                    Tulis / Tempel Terjemahan Massal (1 Baris = 1 Cue)
                  </span>
                  <span className="text-[11px] text-neutral-400">
                    {cues.length > 0
                      ? `Mengisi ${cues.length} cue yang ada`
                      : 'Otomatis membuat cue baru dari tiap baris'}
                  </span>
                </div>
                <textarea
                  rows={7}
                  value={manualBulkText}
                  onChange={(e) => setManualBulkText(e.target.value)}
                  placeholder={'Dengan nama Allah Yang Maha Pengasih, Maha Penyayang\nYa Sin\nDemi Al-Qur\'an yang penuh hikmah...'}
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-neutral-100 leading-relaxed focus:outline-none focus:border-amber-500"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowManualModal(false)}
                    className="px-3.5 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold"
                  >
                    Tutup
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyBulkManualTranslations}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-bold"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Terapkan Terjemahan Manual</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: GAYA GARIS PEMBATAS ARAB & TERJEMAHAN                        */}
      {/* =================================================================== */}
      {showGayaModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 bg-neutral-950/60">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <div>
                  <h3 className="text-sm font-bold text-white">Gaya Garis Pembatas Arab &amp; Terjemahan</h3>
                  <p className="text-[11px] text-neutral-400">
                    Pilih ornamen garis pembatas, warna emas/cahaya, dan kecerahan latar video
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setShowGayaModal(false)} className="text-neutral-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex flex-col gap-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {MUROTAL_DIVIDER_STYLES.map((item) => {
                  const selected = styleConfig.dividerStyle === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        onChangeStyleConfig((prev) => ({
                          ...prev,
                          dividerStyle: item.id,
                          dividerEnabled: item.id !== 'none',
                        }))
                      }
                      className={`p-3 rounded-xl border text-left transition-all flex flex-col gap-1.5 ${
                        selected
                          ? 'bg-amber-500/10 border-amber-400 shadow-md'
                          : 'bg-neutral-950 border-neutral-800 hover:border-neutral-700'
                      }`}
                    >
                      <div className="w-full rounded-lg bg-black/90 px-2 py-1 border border-neutral-800/80">
                        <DividerStylePreview styleId={item.id} color={styleConfig.dividerColor} />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-neutral-100">{item.name}</span>
                        {selected && <Check className="w-3.5 h-3.5 text-amber-400" />}
                      </div>
                      <p className="text-[10px] text-neutral-400 leading-snug">{item.description}</p>
                    </button>
                  );
                })}
              </div>

              <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-neutral-300">Warna Garis Pembatas</span>
                  <div className="flex items-center gap-1.5">
                    {[
                      { hex: '#e6c36a', cls: 'bg-[#e6c36a]' },
                      { hex: '#fbbf24', cls: 'bg-amber-400' },
                      { hex: '#ffffff', cls: 'bg-white' },
                      { hex: '#38bdf8', cls: 'bg-sky-400' },
                      { hex: '#34d399', cls: 'bg-emerald-400' },
                      { hex: '#f472b6', cls: 'bg-pink-400' },
                    ].map((clr) => (
                      <button
                        key={clr.hex}
                        type="button"
                        onClick={() => onChangeStyleConfig((prev) => ({ ...prev, dividerColor: clr.hex }))}
                        className={`w-6 h-6 rounded-full border-2 ${clr.cls} ${
                          styleConfig.dividerColor.toLowerCase() === clr.hex
                            ? 'border-white scale-110'
                            : 'border-neutral-700'
                        }`}
                        title={clr.hex}
                      />
                    ))}
                    <input
                      type="color"
                      value={styleConfig.dividerColor}
                      onChange={(e) =>
                        onChangeStyleConfig((prev) => ({ ...prev, dividerColor: e.target.value }))
                      }
                      className="w-7 h-6 rounded border border-neutral-700 bg-transparent cursor-pointer"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-neutral-400 shrink-0">Gelapkan Video Latar</span>
                  <input
                    type="range"
                    min={0}
                    max={0.8}
                    step={0.05}
                    value={styleConfig.videoDimOpacity}
                    onChange={(e) =>
                      onChangeStyleConfig((prev) => ({ ...prev, videoDimOpacity: Number(e.target.value) }))
                    }
                    className="flex-1 accent-amber-400 cursor-pointer"
                  />
                  <span className="font-mono text-neutral-200 w-10 text-right">
                    {Math.round(styleConfig.videoDimOpacity * 100)}%
                  </span>
                </div>
              </div>
            </div>

            <div className="flex justify-end px-5 py-3 border-t border-neutral-800 bg-neutral-950/40">
              <button
                type="button"
                onClick={() => setShowGayaModal(false)}
                className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: PENGATURAN HUGGING FACE TOKEN                                */}
      {/* =================================================================== */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 bg-neutral-950/60">
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-bold text-white">Pengaturan Murotal Aligner</h3>
              </div>
              <button type="button" onClick={() => setShowSettingsModal(false)} className="text-neutral-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex flex-col gap-3.5 text-xs">
              <div className="flex flex-col gap-1.5">
                <label className="font-semibold text-neutral-200">Token Hugging Face</label>
                <div className="relative flex items-center">
                  <input
                    type={showHfToken ? 'text' : 'password'}
                    value={hfTokenDraft}
                    onChange={(e) => setHfTokenDraft(e.target.value)}
                    placeholder="hf_xxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                    className="w-full bg-neutral-950 border border-neutral-700 rounded-xl pl-3 pr-10 py-2.5 font-mono text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowHfToken((s) => !s)}
                    className="absolute right-2.5 text-neutral-400 hover:text-white"
                    title={showHfToken ? 'Sembunyikan token' : 'Tampilkan token'}
                  >
                    {showHfToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-neutral-950 border border-amber-500/25 text-[11px] text-neutral-300 leading-relaxed flex flex-col gap-1.5">
                <p>
                  Token Hugging Face dipakai saat menyinkronkan subtitle dengan Whisper AI. Disimpan di browser ini saja. Buat token gratis di{' '}
                  <a
                    href="https://huggingface.co/settings/tokens"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-amber-400 hover:text-amber-300 underline inline-flex items-center gap-0.5 font-semibold"
                  >
                    huggingface.co/settings/tokens
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  .
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="font-semibold text-neutral-300">Terjemahan Default</label>
                <select
                  value={edition}
                  onChange={(e) => onChangeEdition(e.target.value)}
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                >
                  <option value="id.indonesian">Indonesian — Kemenag RI (Indonesian Islamic Affairs Ministry)</option>
                  <option value="id.muntakhab">Indonesian — Quraish Shihab (Muntakhab)</option>
                  <option value="en.sahih">English — Sahih International</option>
                  <option value="en.asad">English — Muhammad Asad</option>
                  {OFFICIAL_QURAN_TRANSLATIONS.map((ed) => (
                    <option key={ed.id} value={ed.id}>
                      {ed.label}
                    </option>
                  ))}
                </select>
              </div>

              {hfSavedNotice && (
                <div className="px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px]">
                  {hfSavedNotice}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between px-5 py-3.5 border-t border-neutral-800 bg-neutral-950/40">
              <button
                type="button"
                onClick={() => {
                  setHfTokenDraft('');
                  try { localStorage.removeItem(HF_TOKEN_STORAGE_KEY); } catch {}
                  setHfToken('');
                  setHfSavedNotice('Token dihapus dari browser.');
                }}
                className="text-xs text-red-400 hover:text-red-300 font-semibold"
              >
                Hapus Token
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="px-3.5 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={handleSaveHfToken}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Simpan Token</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: DAFTAR RIWAYAT RENDER PROJEK                                 */}
      {/* =================================================================== */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 bg-neutral-950/60">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-amber-400" />
                <div>
                  <h3 className="text-sm font-bold text-white">Daftar Riwayat Render Projek Murotal</h3>
                  <p className="text-[11px] text-neutral-400">
                    {renderHistory.length} projek tersimpan di browser ini
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setShowHistoryModal(false)} className="text-neutral-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-2.5 text-xs">
              {renderHistory.length === 0 ? (
                <div className="py-12 text-center text-neutral-500">
                  Belum ada riwayat render projek Murotal. Gunakan tombol <strong className="text-amber-300">Buka Panel Render</strong> di Workspace untuk mulai merender video.
                </div>
              ) : (
                renderHistory.map((item) => {
                  const dlHref = item.jobId?.startsWith('murotal_')
                    ? `/api/murotal/download/${item.jobId}`
                    : `/api/ffmpeg/download/${item.jobId}`;
                  return (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-white truncate">{item.projectName}</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            {item.surahLabel}
                          </span>
                          <span className="text-[10px] text-neutral-400 font-mono">
                            {item.aspectRatio} · {item.resolutionLabel} · {formatMmSs(item.durationSec)}
                          </span>
                        </div>
                        <p className="font-mono text-[10px] text-neutral-500 truncate mt-1">
                          {item.outputPath}
                        </p>
                        <p className="text-[10px] text-neutral-500 mt-0.5">
                          {new Date(item.renderedAt).toLocaleString('id-ID')} · {item.cueCount} cue
                          {item.fileSizeMB ? ` · ${item.fileSizeMB} MB` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openLocalFolder('', item.outputPath)}
                          className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 flex items-center gap-1"
                          title="Buka lokasi folder file"
                        >
                          <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                          <span>Folder</span>
                        </button>
                        {item.jobId && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const extMatch = /\.([a-z0-9]{2,5})$/i.exec(item.outputPath || '');
                                const ext = extMatch ? extMatch[1].toLowerCase() : 'mp4';
                                const baseName = (item.projectName || 'Murotal_Output').replace(/\.[a-z0-9]{2,5}$/i, '');
                                await downloadAuthenticatedMedia(dlHref, `${baseName}.${ext}`);
                              } catch (err: any) {
                                setAlignError(err?.message || 'Gagal mengunduh file video dari server.');
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 flex items-center gap-1"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Unduh</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onChangeRenderHistory((prev) => prev.filter((r) => r.id !== item.id))
                          }
                          className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400"
                          title="Hapus dari daftar"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between px-5 py-3 border-t border-neutral-800 bg-neutral-950/40">
              {renderHistory.length > 0 ? (
                <button
                  type="button"
                  onClick={() => onChangeRenderHistory([])}
                  className="text-xs text-red-400 hover:text-red-300 font-semibold"
                >
                  Bersihkan Semua Riwayat
                </button>
              ) : (
                <div />
              )}
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="px-4 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: EFEK AUDIO MUROTAL (18 PRESET GEMA, MERDU, JERNIH, 3D)       */}
      {/* =================================================================== */}
      {showAudioFxModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-4xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-neutral-800 bg-neutral-950/70">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400">
                  <AudioWaveform className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Efek Audio Murotal — 18 Pilihan Gema, Merdu &amp; Jernih
                  </h3>
                  <p className="text-[11px] text-neutral-400">
                    Dengar langsung secara real-time saat audio diputar &amp; otomatis ikut dirender di Workspace
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {audioSlots.length > 0 && (
                  <button
                    type="button"
                    onClick={onTogglePlay}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                      isPlaying
                        ? 'bg-amber-400 text-neutral-950 hover:bg-amber-300'
                        : 'bg-emerald-500 text-neutral-950 hover:bg-emerald-400'
                    }`}
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{isPlaying ? 'Jeda Preview' : 'Coba Dengar'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowAudioFxModal(false)}
                  className="text-neutral-400 hover:text-white p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="px-5 py-3 border-b border-neutral-800 bg-neutral-950/40 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {MUROTAL_AUDIO_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setAudioFxCategory(cat.id)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                      audioFxCategory === cat.id
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                        : 'bg-neutral-900 text-neutral-400 border-neutral-800 hover:text-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => handleSelectAudioEffectPreset('original')}
                className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[11px] font-semibold"
              >
                Matikan Efek (Original)
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {MUROTAL_AUDIO_PRESETS.filter(
                  (p) => audioFxCategory === 'all' || p.category === audioFxCategory
                ).map((preset) => {
                  const isActive =
                    preset.id === 'original'
                      ? !styleConfig.audioEffectEnabled || styleConfig.audioEffectPreset === 'original'
                      : styleConfig.audioEffectEnabled && styleConfig.audioEffectPreset === preset.id;

                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectAudioEffectPreset(preset.id)}
                      className={`text-left p-3 rounded-xl border transition-all flex flex-col gap-1.5 ${
                        isActive
                          ? 'bg-emerald-500/15 border-emerald-400 shadow-lg shadow-emerald-500/10'
                          : 'bg-neutral-950/80 border-neutral-800 hover:border-neutral-600'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`text-xs font-bold leading-snug ${
                            isActive ? 'text-emerald-300' : 'text-neutral-100'
                          }`}
                        >
                          {preset.name}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide shrink-0 ${
                            isActive
                              ? 'bg-emerald-500 text-neutral-950'
                              : 'bg-neutral-800 text-neutral-400'
                          }`}
                        >
                          {preset.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-400 leading-relaxed">
                        {preset.description}
                      </p>
                      <div className="flex items-center gap-2 pt-1 text-[10px] font-mono text-neutral-500">
                        <span>Gema {preset.defaultReverbMix}%</span>
                        <span>·</span>
                        <span>
                          Jernih {preset.defaultClarity >= 0 ? `+${preset.defaultClarity}` : preset.defaultClarity}dB
                        </span>
                        <span>·</span>
                        <span>Stereo {preset.defaultStereoWidth}%</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                      Pengaturan Halus Efek Audio
                    </h4>
                    <p className="text-[11px] text-neutral-400">
                      Preset aktif:{' '}
                      <strong className="text-white">
                        {styleConfig.audioEffectEnabled && styleConfig.audioEffectPreset !== 'original'
                          ? activeAudioPresetMeta.name
                          : 'Original (Tanpa Efek)'}
                      </strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectAudioEffectPreset(styleConfig.audioEffectPreset)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-[11px] text-neutral-300"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Preset</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-neutral-300">Intensitas Gema (Reverb / Echo)</span>
                      <span className="font-mono text-emerald-300">{styleConfig.audioReverbMix}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      disabled={!styleConfig.audioEffectEnabled || styleConfig.audioEffectPreset === 'original'}
                      value={styleConfig.audioReverbMix}
                      onChange={(e) =>
                        onChangeStyleConfig((prev) => ({
                          ...prev,
                          audioReverbMix: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-emerald-400 cursor-pointer disabled:opacity-40"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-neutral-300">Kejernihan Vokal (Clarity / Air)</span>
                      <span className="font-mono text-emerald-300">
                        {styleConfig.audioClarity >= 0 ? `+${styleConfig.audioClarity}` : styleConfig.audioClarity} dB
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-6}
                      max={8}
                      step={0.5}
                      disabled={!styleConfig.audioEffectEnabled || styleConfig.audioEffectPreset === 'original'}
                      value={styleConfig.audioClarity}
                      onChange={(e) =>
                        onChangeStyleConfig((prev) => ({
                          ...prev,
                          audioClarity: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-emerald-400 cursor-pointer disabled:opacity-40"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-neutral-300">Kehangatan Suara (Warmth / Bass)</span>
                      <span className="font-mono text-amber-300">
                        {styleConfig.audioWarmth >= 0 ? `+${styleConfig.audioWarmth}` : styleConfig.audioWarmth} dB
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-6}
                      max={8}
                      step={0.5}
                      disabled={!styleConfig.audioEffectEnabled || styleConfig.audioEffectPreset === 'original'}
                      value={styleConfig.audioWarmth}
                      onChange={(e) =>
                        onChangeStyleConfig((prev) => ({
                          ...prev,
                          audioWarmth: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-amber-400 cursor-pointer disabled:opacity-40"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-neutral-300">Lebar Ruang Stereo (3D Ambience)</span>
                      <span className="font-mono text-cyan-300">{styleConfig.audioStereoWidth}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      disabled={!styleConfig.audioEffectEnabled || styleConfig.audioEffectPreset === 'original'}
                      value={styleConfig.audioStereoWidth}
                      onChange={(e) =>
                        onChangeStyleConfig((prev) => ({
                          ...prev,
                          audioStereoWidth: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-cyan-400 cursor-pointer disabled:opacity-40"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-neutral-800 bg-neutral-950/60 flex items-center justify-between gap-3">
              <span className="text-[11px] text-neutral-400">
                {audioSlots.length > 0
                  ? 'Efek langsung terdengar saat diputar & diterapkan penuh saat Render.'
                  : 'Tambahkan Audio Murotal di Workspace terlebih dahulu untuk mencoba preview langsung.'}
              </span>
              <button
                type="button"
                onClick={() => setShowAudioFxModal(false)}
                className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-bold"
              >
                Selesai &amp; Terapkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Clear Murotal Project Modal */}
      {showClearConfirm && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Hapus Project Murotal?</h3>
              <button type="button" onClick={() => setShowClearConfirm(false)} className="text-neutral-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="p-5 text-xs text-neutral-300 leading-relaxed">
              Media, audio murotal, logo murotal, dan daftar cue subtitle saat ini akan dihapus. Token Hugging Face dan Daftar riwayat render Anda tetap tersimpan aman.
            </p>
            <div className="flex justify-end gap-2 px-5 py-3 border-t border-neutral-800 bg-neutral-950/40">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="px-3.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setAlignStatus('');
                  setAlignError(null);
                  setAlignWarning(null);
                  onClearProject();
                  setShowClearConfirm(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-red-500 hover:bg-red-400 text-white text-xs font-bold"
              >
                Ya, Hapus Project
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
