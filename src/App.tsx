import React, { useState, useEffect, useRef, useCallback } from 'react';
import { TopBar, MainAppTab } from './components/TopBar';
import { CanvasPreview } from './components/CanvasPreview';
import { MediaInputPanel } from './components/MediaInputPanel';
import { AudioMixerPanel } from './components/AudioMixerPanel';
import { SpectrumSettings } from './components/SpectrumSettings';
import { TextOverlaySettings } from './components/TextOverlaySettings';
import { LogoOverlaySettings } from './components/LogoOverlaySettings';
import { VideoEffectsSettings } from './components/VideoEffectsSettings';
import { TimestampManager } from './components/TimestampManager';
import { AutoLyricsPanel } from './components/AutoLyricsPanel';
import { SmartMetadataPanel } from './components/SmartMetadataPanel';
import { MasteringPanel } from './components/MasteringPanel';
import { AudioMergerPanel } from './components/AudioMergerPanel';
import { LicenseModal } from './components/LicenseModal';
import { RenderPanel } from './components/RenderPanel';
import { YouTubeUploadModal } from './components/YouTubeUploadModal';
import { SettingsModal } from './components/SettingsModal';
import { ApiKeyQuickAddModal } from './components/ApiKeyQuickAddModal';
import type { ApiKeyProviderId } from './components/MultiApiKeyEditor';
import { SystemSpecsModal } from './components/SystemSpecsModal';
import { YouTubeResearchPanel, YouTubeDownloadHistoryItem } from './components/YouTubeResearchPanel';
import { SunoDownloaderPanel, SunoDownloadRecord } from './components/SunoDownloaderPanel';
import { UnifiedDownloadsPanel } from './components/UnifiedDownloadsPanel';
import { OverstemPanel, IncomingOverstemYoutubePayload } from './components/OverstemPanel';
import { SongMakerPanel, IncomingCoverAudioPayload } from './components/SongMakerPanel';
import { MurotalWorkspacePanel } from './components/MurotalWorkspacePanel';
import { requestServerVideoPreviewProxy } from './utils/videoProxy';

import { 
  MediaItem, 
  IntroMediaItem,
  IntroAudioStartMode,
  AudioTrack, 
  AudioMasteringConfig,
  SoundFxItem, 
  SpectrumConfig, 
  TextOverlay, 
  LogoOverlayConfig,
  VideoEffectsConfig, 
  TimestampConfig,
  AutoLyricsConfig,
  RenderConfig, 
  SmartMetadataItem,
  LicenseInfo,
  AppTheme,
  AudioCutOutputItem,
  MurotalCue,
  MurotalRenderHistoryItem,
  MurotalStyleConfig,
} from './types';
import { studioAudio } from './utils/audioEngine';
import { computeTrackTimestamps, getEffectiveTrackDuration } from './utils/timeFormat';
import { DEFAULT_MUROTAL_STYLE } from './utils/murotalCanvas';
import { QURAN_SURAHS, detectSurahFromFilename } from './utils/quranCatalog';
import {
  loadSavedLicense,
  saveLicense,
  evaluateLicenseExpiry,
  isTrialTier,
  isLifetimeTier,
  activateLicenseWithServer,
  clearSavedLicense,
  getLicenseTierLabel,
} from './utils/licenseManager';
import {
  loadHwidApiVault,
  saveHwidApiVault,
  readBrowserEncryptedVault,
  normalizeOpenRouterModel,
  StoredYtOAuthCreds,
} from './utils/hwidKeyVault';
import {
  Video,
  Music,
  Activity,
  ListOrdered,
  Type,
  Image as ImageIcon,
  Wand2,
  Mic2,
  PlayCircle,
  Lock,
  Copy,
  Check,
  Key,
  ShieldAlert,
  ShieldCheck,
  Clock,
  Mail,
  X,
  FilePlus2,
  BookOpen,
} from 'lucide-react';

export default function App() {
  // Theme state
  const [theme, setTheme] = useState<AppTheme>('dark_studio');
  const [activeTab, setActiveTab] = useState<MainAppTab>('workspace');
  // License & HWID Security State (initialized first so API Key Vault binds directly to HWID)
  const [licenseInfo, setLicenseInfo] = useState<LicenseInfo>(() => loadSavedLicense());
  const [lockEmailInput, setLockEmailInput] = useState(() => loadSavedLicense().email || '');
  const [lockKeyInput, setLockKeyInput] = useState('');
  const [lockError, setLockError] = useState<string | null>(null);
  const [lockCopied, setLockCopied] = useState(false);
  const [isUnlocking, setIsUnlocking] = useState(false);

  // HWID-Bound Encrypted API Key Vault States (OpenRouter, YouTube, Gemini, Groq, Cookie, OAuth)
  const [vaultEncryptionInfo, setVaultEncryptionInfo] = useState<string>('AES-256-GCM (HWID-Locked)');
  const [openRouterApiKey, setOpenRouterApiKey] = useState<string>(
    () => readBrowserEncryptedVault(licenseInfo.hwid)?.openRouterApiKey || ''
  );
  const [openRouterModel, setOpenRouterModel] = useState<string>(
    () => normalizeOpenRouterModel(readBrowserEncryptedVault(licenseInfo.hwid)?.openRouterModel)
  );
  const [youtubeApiKey, setYoutubeApiKey] = useState<string>(
    () => readBrowserEncryptedVault(licenseInfo.hwid)?.youtubeApiKey || ''
  );
  const [customGeminiApiKey, setCustomGeminiApiKey] = useState<string>(
    () => readBrowserEncryptedVault(licenseInfo.hwid)?.customGeminiApiKey || ''
  );
  const [youtubeCookie, setYoutubeCookie] = useState<string>(
    () => readBrowserEncryptedVault(licenseInfo.hwid)?.youtubeCookie || ''
  );
  const [ytOauthCreds, setYtOauthCreds] = useState<StoredYtOAuthCreds | null>(
    () => readBrowserEncryptedVault(licenseInfo.hwid)?.ytOauthCreds || null
  );
  const [kieAiApiKey, setKieAiApiKey] = useState<string>(
    () => readBrowserEncryptedVault(licenseInfo.hwid)?.kieAiApiKey || ''
  );
  const [incomingCoverAudio, setIncomingCoverAudio] = useState<IncomingCoverAudioPayload | null>(null);
  const [incomingOverstemYoutube, setIncomingOverstemYoutube] = useState<IncomingOverstemYoutubePayload | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [quickApiModal, setQuickApiModal] = useState<{
    title: string;
    subtitle?: string;
    providers: ApiKeyProviderId[];
  } | null>(null);
  const [isYouTubeOpen, setIsYouTubeOpen] = useState(false);
  const [isLicenseOpen, setIsLicenseOpen] = useState(false);
  const [isSpecsOpen, setIsSpecsOpen] = useState(false);
  const [specsPassed, setSpecsPassed] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const probeSpecs = (attempt = 0) => {
      fetch('/api/system/specs')
        .then((r) => r.json())
        .then((d) => {
          if (cancelled) return;
          if (d?.success && typeof d.overallMemadai === 'boolean') {
            setSpecsPassed(d.overallMemadai);
            if (!d.overallMemadai && attempt < 2) {
              timer = setTimeout(() => probeSpecs(attempt + 1), 2000);
            }
          } else if (attempt < 2) {
            timer = setTimeout(() => probeSpecs(attempt + 1), 1500);
          }
        })
        .catch(() => {
          if (!cancelled && attempt < 3) {
            timer = setTimeout(() => probeSpecs(attempt + 1), 1500);
          }
        });
    };
    probeSpecs(0);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, []);

  // Load & decrypt all API keys bound to this machine's Hardware ID on startup
  useEffect(() => {
    if (!licenseInfo.hwid) return;
    let cancelled = false;
    loadHwidApiVault(licenseInfo.hwid).then(({ vault, encryption }) => {
      if (cancelled) return;
      setVaultEncryptionInfo(encryption);
      if (vault.openRouterApiKey) setOpenRouterApiKey(vault.openRouterApiKey);
      if (vault.openRouterModel) setOpenRouterModel(normalizeOpenRouterModel(vault.openRouterModel));
      if (vault.youtubeApiKey) setYoutubeApiKey(vault.youtubeApiKey);
      if (vault.customGeminiApiKey) setCustomGeminiApiKey(vault.customGeminiApiKey);
      if (vault.youtubeCookie) setYoutubeCookie(vault.youtubeCookie);
      if (vault.ytOauthCreds) setYtOauthCreds(vault.ytOauthCreds);
      if (vault.kieAiApiKey) setKieAiApiKey(vault.kieAiApiKey);
      if (vault.groqApiKey) {
        setLyricsConfig((prev) => ({ ...prev, groqApiKey: vault.groqApiKey }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [licenseInfo.hwid]);

  // Smart Metadata State (Saved in LocalStorage)
  const [injectMetadata, setInjectMetadata] = useState<boolean>(true);
  const [metadataList, setMetadataList] = useState<SmartMetadataItem[]>(() => {
    try {
      const saved = localStorage.getItem('loopizz_smart_metadata');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });

  // Sync metadataList to LocalStorage
  useEffect(() => {
    try {
      localStorage.setItem('loopizz_smart_metadata', JSON.stringify(metadataList));
    } catch (e) {}
  }, [metadataList]);

  // Unified Download History States (Suno DL + Riset YT + Hasil Cut Audio)
  const [sunoDownloads, setSunoDownloads] = useState<SunoDownloadRecord[]>(() => {
    try {
      const raw = localStorage.getItem('loopizz_suno_download_history_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [ytDownloads, setYtDownloads] = useState<YouTubeDownloadHistoryItem[]>(() => {
    try {
      const raw = localStorage.getItem('loopizz_yt_download_history_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [cutDownloads, setCutDownloads] = useState<AudioCutOutputItem[]>(() => {
    try {
      const raw = localStorage.getItem('loopizz_cut_download_history_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem('loopizz_suno_download_history_v1', JSON.stringify(sunoDownloads));
    } catch {}
  }, [sunoDownloads]);

  useEffect(() => {
    try {
      localStorage.setItem('loopizz_yt_download_history_v1', JSON.stringify(ytDownloads));
    } catch {}
  }, [ytDownloads]);

  useEffect(() => {
    try {
      localStorage.setItem('loopizz_cut_download_history_v1', JSON.stringify(cutDownloads));
    } catch {}
  }, [cutDownloads]);

  const handleAddSunoDownload = useCallback((newItem: SunoDownloadRecord) => {
    setSunoDownloads((prev) => {
      const filtered = prev.filter(
        (it) => it.jobId !== newItem.jobId && (!newItem.outputPath || it.outputPath !== newItem.outputPath)
      );
      return [newItem, ...filtered].slice(0, 200);
    });
  }, []);

  const handleAddYtDownload = useCallback((newItem: YouTubeDownloadHistoryItem) => {
    setYtDownloads((prev) => {
      const filtered = prev.filter(
        (it) => it.jobId !== newItem.jobId && (!newItem.outputPath || it.outputPath !== newItem.outputPath)
      );
      return [newItem, ...filtered].slice(0, 200);
    });
  }, []);

  const handleUpdateYtDownload = useCallback((jobId: string, updates: Partial<YouTubeDownloadHistoryItem>) => {
    setYtDownloads((prev) =>
      prev.map((item) => (item.jobId === jobId ? { ...item, ...updates } : item))
    );
  }, []);

  const handleAddCutDownloads = useCallback((items: AudioCutOutputItem[]) => {
    if (!Array.isArray(items) || items.length === 0) return;
    setCutDownloads((prev) => {
      const newPaths = new Set(items.map((x) => x.outputPath).filter(Boolean));
      const filtered = prev.filter((it) => !it.outputPath || !newPaths.has(it.outputPath));
      return [...items, ...filtered].slice(0, 400);
    });
  }, []);

  const totalUnifiedDownloads = sunoDownloads.length + ytDownloads.length + cutDownloads.length;

  // Inspector Tab in workspace (Right column)
  const [inspectorTab, setInspectorTab] = useState<'spectrum' | 'timestamps' | 'murotal' | 'text' | 'logo' | 'effects' | 'lyrics'>('spectrum');

  // Left column drawer tab (Media vs Audio Inputs)
  const [inputDrawerTab, setInputDrawerTab] = useState<'media' | 'audio'>('media');

  // Media Items State (Clean slate on startup per user request)
  const [introMedia, setIntroMedia] = useState<IntroMediaItem | null>(null);
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const [activeMediaIndex, setActiveMediaIndex] = useState(0);
  const [audioStartMode, setAudioStartMode] = useState<IntroAudioStartMode>('from_start');
  const [sfxStartMode, setSfxStartMode] = useState<IntroAudioStartMode>('from_start');
  const [introElapsedSec, setIntroElapsedSec] = useState(0);
  const [introCompleted, setIntroCompleted] = useState(false);

  // Audio Tracks State (Clean slate on startup per user request)
  const [audioTracks, setAudioTracks] = useState<AudioTrack[]>([]);
  const [currentAudioIndex, setCurrentAudioIndex] = useState(0);

  // Sound FX State
  const [soundFxList, setSoundFxList] = useState<SoundFxItem[]>([
    { id: 'sfx_rain', name: 'Suara Hujan (Rain)', type: 'rain', volume: 0.6, isMuted: true, isSynthesized: true },
    { id: 'sfx_campfire', name: 'Api Unggun (Campfire)', type: 'campfire', volume: 0.5, isMuted: true, isSynthesized: true },
    { id: 'sfx_waves', name: 'Ombak Pantai (Ocean)', type: 'waves', volume: 0.5, isMuted: true, isSynthesized: true },
    { id: 'sfx_vinyl', name: 'Vinyl Crackle (Lofi Vintage)', type: 'vinyl_crackle', volume: 0.4, isMuted: true, isSynthesized: true },
    { id: 'sfx_stream', name: 'Aliran Sungai (Stream)', type: 'stream', volume: 0.5, isMuted: true, isSynthesized: true },
  ]);

  // Spectrum Config State (14 Styles supported)
  const [spectrumConfig, setSpectrumConfig] = useState<SpectrumConfig>({
    enabled: true,
    renderMode: 'fast_loop',
    style: 'bars',
    position: 'bottom',
    customX: 50,
    customY: 82,
    bandsCount: 48,
    barWidth: 8,
    barGap: 3,
    barRadius: 4,
    heightScale: 1.0,
    colorScheme: 'cyan_purple',
    customColor1: '#06b6d4',
    customColor2: '#a855f7',
    glowIntensity: 10,
    sensitivity: 1.2,
  });

  // Timestamp & Tracklist Overlay Config (Single & Full mode with 6 styles)
  const [timestampConfig, setTimestampConfig] = useState<TimestampConfig>({
    enabled: true,
    mode: 'single',
    style: 'glass_badge',
    position: 'bottom_left',
    fontSize: 14,
    widthScale: 1.0,
    bgOpacity: 0.85,
    accentColor: '#38bdf8',
    showTimeRemaining: true,
  });

  // Auto Lyrics Config State (Groq API, hydrated from HWID-locked encrypted vault)
  const [lyricsConfig, setLyricsConfig] = useState<AutoLyricsConfig>({
    enabled: false,
    groqApiKey: readBrowserEncryptedVault(licenseInfo.hwid)?.groqApiKey || '',
    lines: [],
    displayStyle: 'karaoke_glow',
    fontSize: 24,
    activeColor: '#f59e0b',
    inactiveColor: '#94a3b8',
    position: 'bottom',
    isGenerating: false,
  });

  // Text Overlays State (Clean slate on startup per user request)
  const [textOverlays, setTextOverlays] = useState<TextOverlay[]>([]);

  // Logo Overlay State (Workspace Watermark / Channel Logo)
  const [logoConfig, setLogoConfig] = useState<LogoOverlayConfig>({
    enabled: false,
    name: '',
    url: '',
    x: 82,
    y: 4,
    widthPercent: 14,
    opacity: 0.92,
    aspectRatio: 1,
  });

  const handleRemoveLogo = () => {
    if (logoConfig.url && logoConfig.url.startsWith('blob:')) {
      try { URL.revokeObjectURL(logoConfig.url); } catch {}
    }
    setLogoConfig({
      enabled: false,
      name: '',
      url: '',
      localPath: undefined,
      file: undefined,
      x: 82,
      y: 4,
      widthPercent: 14,
      opacity: 0.92,
      aspectRatio: 1,
    });
  };

  // Video Effects State
  const [effectsConfig, setEffectsConfig] = useState<VideoEffectsConfig>({
    seamlessTransition: true,
    crossfadeDuration: 1.5,
    introSeamlessTransition: true,
    introCrossfadeDuration: 1.5,
    audioCrossfade: true,
    loopMode: 'loop_forward',
    particleType: 'rain',
    particleDensity: 2,
    particleSpeed: 1.0,
    beatReactiveZoom: true,
    beatZoomIntensity: 1.06,
    beatGlow: true,
    filterStyle: 'warm_lofi',
    vignette: true,
    grainIntensity: 0.05,
  });

  // Render Config State
  const [renderConfig, setRenderConfig] = useState<RenderConfig>({
    durationMode: 'audio_length',
    customHours: 1,
    customMinutes: 0,
    customSeconds: 0,
    outputFolder: '',
    outputFilename: 'Loopizz_Pro_Output',
    containerFormat: 'mp4',
    resolutionPreset: '1080p',
    fps: 30,
    useStreamCopyIfPossible: true,
    hardwareAcceleration: 'auto',
    videoBitrate: '12M',
    audioBitrate: '320k',
    crf: 19,
    preset: 'superfast',
    compressionMode: 'visually_lossless',
    keyframeIntervalSec: 2,
    h264Profile: 'auto',
    frameRateMode: 'auto',
    bFrames: 'auto',
    audioSampleRate: 48000,
    pixelColorStandard: 'sdr_yuv420p_bt709',
  });

  // Audio Mastering Config State (10-Band Equalizer, Stereo Pad, Pan, Gain, Limiter)
  const [masteringConfig, setMasteringConfig] = useState<AudioMasteringConfig>({
    enabled: false,
    preset: 'flat',
    eq31: 0,
    eq62: 0,
    eq125: 0,
    eq250: 0,
    eq500: 0,
    eq1000: 0,
    eq2000: 0,
    eq4000: 0,
    eq8000: 0,
    eq16000: 0,
    stereoWidth: 1.0,
    stereoPan: 0,
    masterGainDb: 0,
    limiterEnabled: true,
  });

  // Sync mastering config to real-time Web Audio engine
  useEffect(() => {
    studioAudio.applyMasteringConfig(masteringConfig);
  }, [masteringConfig]);

  // Unified Murotal Studio State (shares Media, Audio, & Render with Workspace)
  const [murotalActive, setMurotalActive] = useState<boolean>(false);
  const [murotalSelectedSurah, setMurotalSelectedSurah] = useState<number>(36);
  const [murotalAyahStart, setMurotalAyahStart] = useState<number>(1);
  const [murotalAyahEnd, setMurotalAyahEnd] = useState<number>(83);
  const [murotalIncludeBasmala, setMurotalIncludeBasmala] = useState<boolean>(true);
  const [murotalEdition, setMurotalEdition] = useState<string>('id.indonesian');
  const [murotalSubtitleEnabled, setMurotalSubtitleEnabled] = useState<boolean>(false);
  const [murotalSubtitleMode, setMurotalSubtitleMode] = useState<'hardsub' | 'softsub'>(() => {
    try {
      const saved = localStorage.getItem('loopizz_murotal_subtitle_mode_v1');
      if (saved === 'softsub' || saved === 'hardsub') return saved;
    } catch {}
    return 'hardsub';
  });
  useEffect(() => {
    try {
      localStorage.setItem('loopizz_murotal_subtitle_mode_v1', murotalSubtitleMode);
    } catch {}
  }, [murotalSubtitleMode]);
  const [murotalCues, setMurotalCues] = useState<MurotalCue[]>([]);
  const [murotalCueHistory, setMurotalCueHistory] = useState<MurotalCue[][]>([]);
  const [murotalStyleConfig, setMurotalStyleConfig] = useState<MurotalStyleConfig>(DEFAULT_MUROTAL_STYLE);
  const [murotalLogoConfig, setMurotalLogoConfig] = useState<LogoOverlayConfig>({
    enabled: false,
    name: '',
    url: '',
    x: 82,
    y: 4,
    widthPercent: 14,
    opacity: 0.92,
    aspectRatio: 1,
  });
  const [murotalRenderHistory, setMurotalRenderHistory] = useState<MurotalRenderHistoryItem[]>(() => {
    try {
      const raw = localStorage.getItem('loopizz_murotal_render_history_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const lastAutoDetectedMurotalTrackIdRef = useRef<string | null>(null);

  const handleRemoveMurotalLogo = useCallback(() => {
    setMurotalLogoConfig((prev) => {
      if (prev.url && prev.url.startsWith('blob:')) {
        try { URL.revokeObjectURL(prev.url); } catch {}
      }
      return {
        enabled: false,
        name: '',
        url: '',
        localPath: undefined,
        file: undefined,
        x: 82,
        y: 4,
        widthPercent: 14,
        opacity: 0.92,
        aspectRatio: 1,
      };
    });
  }, []);

  const handleToggleMurotalActive = useCallback(() => {
    setMurotalActive((prev) => {
      const next = !prev;
      if (next && murotalCues.length > 0 && !murotalSubtitleEnabled) {
        setMurotalSubtitleEnabled(true);
      }
      return next;
    });
  }, [murotalCues.length, murotalSubtitleEnabled]);

  // Sync Murotal Audio DSP presets (Gema Masjid, Merdu, Jernih, 3D) to Workspace Web Audio engine ONLY when Murotal is active
  useEffect(() => {
    studioAudio.applyMurotalAudioEffect({
      enabled: murotalActive && murotalStyleConfig.audioEffectEnabled,
      preset: murotalStyleConfig.audioEffectPreset,
      reverbMix: murotalStyleConfig.audioReverbMix,
      clarity: murotalStyleConfig.audioClarity,
      warmth: murotalStyleConfig.audioWarmth,
      stereoWidth: murotalStyleConfig.audioStereoWidth,
    });
  }, [
    murotalActive,
    murotalStyleConfig.audioEffectEnabled,
    murotalStyleConfig.audioEffectPreset,
    murotalStyleConfig.audioReverbMix,
    murotalStyleConfig.audioClarity,
    murotalStyleConfig.audioWarmth,
    murotalStyleConfig.audioStereoWidth,
  ]);

  useEffect(() => {
    try {
      localStorage.setItem('loopizz_murotal_render_history_v1', JSON.stringify(murotalRenderHistory));
    } catch {}
  }, [murotalRenderHistory]);

  // Auto-detect Quran surah name when first audio track is added to Workspace
  useEffect(() => {
    const firstTrack = audioTracks[0];
    if (!firstTrack) {
      lastAutoDetectedMurotalTrackIdRef.current = null;
      return;
    }
    if (firstTrack.id === lastAutoDetectedMurotalTrackIdRef.current) return;
    lastAutoDetectedMurotalTrackIdRef.current = firstTrack.id;
    if (murotalCues.length === 0) {
      const detected = detectSurahFromFilename(firstTrack.name || '');
      if (detected) {
        setMurotalSelectedSurah(detected.number);
        setMurotalAyahStart(1);
        setMurotalAyahEnd(detected.ayahs);
      }
    }
  }, [audioTracks, murotalCues.length]);

  const handleUpdateMurotalStyleConfig = useCallback(
    (updater: MurotalStyleConfig | ((prev: MurotalStyleConfig) => MurotalStyleConfig)) => {
      setMurotalStyleConfig((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (next.aspectRatio !== prev.aspectRatio) {
          setRenderConfig((rp) => ({
            ...rp,
            resolutionPreset:
              next.aspectRatio === '9:16'
                ? 'vertical_shorts'
                : next.aspectRatio === '1:1'
                ? 'square'
                : rp.resolutionPreset === 'vertical_shorts' || rp.resolutionPreset === 'square'
                ? '1080p'
                : rp.resolutionPreset,
          }));
        }
        return next;
      });
    },
    []
  );

  // Playback & Audio Engine State
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isBackgroundRendering, setIsBackgroundRendering] = useState(false);
  const [backgroundRenderProgress, setBackgroundRenderProgress] = useState(0);
  const [showNewProjectConfirm, setShowNewProjectConfirm] = useState(false);
  const [newProjectToast, setNewProjectToast] = useState<string | null>(null);

  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const pendingSeekLocalTimeRef = useRef<number | null>(null);

  // Stop all active preview playback (video, music audio, ambient & uploaded Sound FX) without mutating render SFX selection
  const stopAllPreviewPlayback = useCallback(() => {
    setIsPlaying(false);
    if (audioPlayerRef.current) {
      try {
        audioPlayerRef.current.pause();
      } catch {}
    }
    studioAudio.stopAllAmbient();
    if (typeof document !== 'undefined') {
      document.querySelectorAll('video, audio').forEach((el) => {
        try {
          (el as HTMLMediaElement).pause();
        } catch {}
      });
    }
  }, []);

  // Sync license state with backend persistent HWID registry on startup, window focus & periodic check (handles seller release immediately)
  useEffect(() => {
    const syncLicenseFromServer = () => {
      fetch(`/api/license/state?hwid=${encodeURIComponent(licenseInfo.hwid)}`)
        .then((r) => r.json())
        .then((data) => {
          if (!data?.success) return;
          const srv = data.state || data;
          setLicenseInfo((prev) => {
            if (srv.released) {
              clearSavedLicense();
              stopAllPreviewPlayback();
              return {
                hwid: prev.hwid,
                licenseKey: '',
                email: srv.email || '',
                isActivated: false,
                tier: 'free_trial',
                isExpired: false,
                released: true,
                trialUsed: false,
              };
            }
            if (isLifetimeTier(srv.tier) && srv.isActivated) {
              const next: LicenseInfo = {
                hwid: prev.hwid,
                licenseKey: srv.licenseKey || prev.licenseKey,
                email: srv.email || prev.email || '',
                isActivated: true,
                tier: srv.tier,
                activatedAt: srv.activatedAt || prev.activatedAt,
                isExpired: false,
                released: false,
                trialUsed: Boolean(srv.trialUsed || prev.trialUsed),
              };
              saveLicense(next);
              return next;
            }
            if (isLifetimeTier(prev.tier) && prev.isActivated) {
              return prev;
            }
            if (srv.trialUsed) {
              const expIso = srv.expiresAt || prev.expiresAt;
              const expired = Boolean(srv.isExpired) || (expIso ? Date.now() >= new Date(expIso).getTime() : true);
              const next: LicenseInfo = {
                hwid: prev.hwid,
                licenseKey: srv.licenseKey || prev.licenseKey,
                email: srv.email || prev.email || '',
                isActivated: !expired,
                tier: isTrialTier(srv.tier) ? srv.tier : (isTrialTier(prev.tier) ? prev.tier : 'trial_6h'),
                activatedAt: srv.activatedAt || prev.activatedAt,
                expiresAt: expIso,
                isExpired: expired,
                released: false,
                trialUsed: true,
              };
              saveLicense(next);
              if (expired) stopAllPreviewPlayback();
              return next;
            }
            return prev;
          });
        })
        .catch(() => {});
    };

    syncLicenseFromServer();
    const pollId = setInterval(syncLicenseFromServer, 15000);
    window.addEventListener('focus', syncLicenseFromServer);
    return () => {
      clearInterval(pollId);
      window.removeEventListener('focus', syncLicenseFromServer);
    };
  }, [licenseInfo.hwid, stopAllPreviewPlayback]);

  // Enforce 1s live expiry check when running on a Trial license
  useEffect(() => {
    if (!isTrialTier(licenseInfo.tier) || licenseInfo.isExpired) return;
    const interval = setInterval(() => {
      setLicenseInfo((prev) => {
        const evaluated = evaluateLicenseExpiry(prev);
        if (evaluated.isExpired && !prev.isExpired) {
          saveLicense(evaluated);
          stopAllPreviewPlayback();
          return evaluated;
        }
        return prev;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [licenseInfo.tier, licenseInfo.isExpired, stopAllPreviewPlayback]);

  // Lock screen handlers
  const handleCopyLockHwid = () => {
    navigator.clipboard.writeText(licenseInfo.hwid);
    setLockCopied(true);
    setTimeout(() => setLockCopied(false), 2000);
  };

  const handleUnlockWithLifetimeKey = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLockError(null);
    const cleanEmail = lockEmailInput.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLockError('Harap masukkan alamat Email pembeli yang valid.');
      return;
    }
    if (!lockKeyInput.trim()) {
      setLockError('Harap masukkan Kunci Lisensi resmi dari penjual untuk membuka aplikasi.');
      return;
    }
    setIsUnlocking(true);
    try {
      const res = await activateLicenseWithServer(
        licenseInfo.hwid,
        lockKeyInput,
        licenseInfo,
        cleanEmail
      );
      if (res.success && res.licenseInfo && !res.licenseInfo.isExpired) {
        setLicenseInfo(res.licenseInfo);
        setLockKeyInput('');
        setLockError(null);
      } else {
        setLockError(res.message || 'Kunci lisensi tidak valid atau sudah berakhir.');
      }
    } finally {
      setIsUnlocking(false);
    }
  };

  const handleRenderStateChange = useCallback((rendering: boolean, progress: number) => {
    setIsBackgroundRendering(rendering);
    setBackgroundRenderProgress(progress);
  }, []);

  const currentAudioTrack = audioTracks[currentAudioIndex] || null;
  const allTimestamps = computeTrackTimestamps(audioTracks);
  const introEffectiveDur = introMedia
    ? Math.max(0.5, Number(introMedia.duration || 5) / Math.max(0.25, Number(introMedia.speed || 1)))
    : 0;
  const isIntroStageActive = Boolean(introMedia && !introCompleted);

  // Initialize Audio Element playback
  useEffect(() => {
    if (!audioPlayerRef.current) {
      audioPlayerRef.current = new Audio();
    }
    const audio = audioPlayerRef.current;

    if (currentAudioTrack) {
      const targetRate = currentAudioTrack.speed || 1.0;
      audio.src = currentAudioTrack.url;
      audio.defaultPlaybackRate = targetRate;
      audio.playbackRate = targetRate;
      audio.volume = currentAudioTrack.isMuted ? 0 : Math.min(1.0, currentAudioTrack.volume);
      if (pendingSeekLocalTimeRef.current !== null) {
        try {
          audio.currentTime = pendingSeekLocalTimeRef.current;
        } catch {}
        pendingSeekLocalTimeRef.current = null;
      } else {
        const tStart = currentAudioTrack.trimStartSec || 0;
        if (audio.currentTime < tStart) {
          audio.currentTime = tStart;
        }
      }
      studioAudio.connectAudioElement(audio);
      studioAudio.applyMasteringConfig(masteringConfig);
      studioAudio.setMusicPan(currentAudioTrack.pan || 0);

      if (isPlaying && (!isIntroStageActive || audioStartMode === 'from_start')) {
        audio.play().catch(() => {});
      }
    }

    const handleLoadedMetadata = () => {
      if (currentAudioTrack) {
        audio.playbackRate = currentAudioTrack.speed || 1.0;
        if (pendingSeekLocalTimeRef.current !== null) {
          try {
            audio.currentTime = pendingSeekLocalTimeRef.current;
          } catch {}
          pendingSeekLocalTimeRef.current = null;
        }
      }
    };

    const handleTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
      const tEnd = currentAudioTrack?.trimEndSec || currentAudioTrack?.duration;
      if (tEnd && currentAudioTrack && audio.currentTime >= tEnd) {
        if (audioTracks.length > 1) {
          setCurrentAudioIndex((prev) => (prev + 1) % audioTracks.length);
        } else {
          audio.currentTime = currentAudioTrack.trimStartSec || 0;
        }
      }
    };

    const handleEnded = () => {
      if (audioTracks.length > 1) {
        setCurrentAudioIndex((prev) => (prev + 1) % audioTracks.length);
      } else {
        audio.currentTime = currentAudioTrack?.trimStartSec || 0;
        audio.play().catch(() => {});
      }
    };

    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
    };
  }, [currentAudioIndex, audioTracks]);

  // Synchronize audio play/pause during Intro phase when audioStartMode === 'after_intro'
  useEffect(() => {
    const audio = audioPlayerRef.current;
    if (!audio || !currentAudioTrack) return;
    if (!isPlaying) {
      audio.pause();
      return;
    }
    if (isIntroStageActive && audioStartMode === 'after_intro') {
      audio.pause();
    } else {
      audio.play().catch(() => {});
    }
  }, [isPlaying, isIntroStageActive, audioStartMode, currentAudioTrack]);

  // High-resolution 60ms playback ticker for Intro standalone stage & Track A2 sync
  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => {
      if (isIntroStageActive && introEffectiveDur > 0) {
        setIntroElapsedSec((prev) => {
          const next = prev + 0.06;
          if (next >= introEffectiveDur) {
            setIntroCompleted(true);
            return introEffectiveDur;
          }
          return next;
        });
      }

      if (isIntroStageActive && audioStartMode === 'after_intro') {
        return;
      }

      if (audioTracks.length > 0 && audioPlayerRef.current) {
        setCurrentTime(audioPlayerRef.current.currentTime);
      } else {
        // Compute max Track A2 end so timeline advances even when no music is loaded
        const maxSfxEnd = soundFxList.reduce((mx, s) => {
          if (s.isMuted) return mx;
          const off = Math.max(0, Number(s.startOffsetSec || 0));
          const dur = s.isSynthesized
            ? Math.max(10, s.trimEndSec ? s.trimEndSec - (s.trimStartSec || 0) : 30)
            : getEffectiveTrackDuration({
                duration: s.duration || 30,
                trimStartSec: s.trimStartSec,
                trimEndSec: s.trimEndSec,
                speed: s.speed,
              });
          return Math.max(mx, off + dur);
        }, 30);
        setCurrentTime((prev) => {
          const next = prev + 0.06;
          return next >= maxSfxEnd ? 0 : next;
        });
      }
    }, 60);
    return () => clearInterval(timer);
  }, [isPlaying, isIntroStageActive, introEffectiveDur, audioStartMode, audioTracks.length, soundFxList]);

  // Compute global timeline playhead position (seconds) matching MasteringPanel lane coordinates
  const computeGlobalPlayhead = useCallback(() => {
    if (audioTracks.length === 0) return Math.max(0, currentTime);
    const laneCursors = new Map<number, number>();
    for (let i = 0; i < audioTracks.length; i++) {
      const t = audioTracks[i];
      const lane = Math.max(0, Number(t.lane || 0));
      const effDur = getEffectiveTrackDuration(t);
      const start = laneCursors.get(lane) ?? Math.max(0, Number(t.startOffsetSec || 0));
      if (i === currentAudioIndex) {
        const trimStart = t.trimStartSec || 0;
        const spd = t.speed || 1.0;
        const localElapsed = Math.max(0, (currentTime - trimStart) / spd);
        return start + Math.min(effDur, localElapsed);
      }
      laneCursors.set(lane, start + effDur);
    }
    return 0;
  }, [audioTracks, currentAudioIndex, currentTime]);

  // Synchronize Sound FX (Track A2) strictly with Preview Play/Stop, Intro SFX setting, AND current playhead bounds
  useEffect(() => {
    if (!isPlaying || (isIntroStageActive && sfxStartMode === 'after_intro')) {
      studioAudio.stopAllAmbient();
      return;
    }

    const playhead = computeGlobalPlayhead();
    const totalMusicDur = audioTracks.reduce(
      (sum, t) => ((t.lane || 0) === 0 ? sum + getEffectiveTrackDuration(t) : sum),
      0
    );

    soundFxList.forEach((sfx) => {
      if (sfx.isMuted) {
        if (sfx.isSynthesized) {
          studioAudio.stopSynthesizedSound(sfx.id);
          studioAudio.stopSynthesizedSound(sfx.type);
        } else {
          studioAudio.stopCustomSoundFx(sfx.id);
        }
        return;
      }

      const clipStart = Math.max(0, Number(sfx.startOffsetSec || 0));
      const masteringManualLoop = Boolean(masteringConfig?.enabled);

      if (!sfx.isSynthesized && sfx.url) {
        const rawDur = sfx.duration || 30;
        const tStart = Math.max(0, Number(sfx.trimStartSec || 0));
        const tEnd = sfx.trimEndSec && sfx.trimEndSec > tStart ? Math.min(rawDur, sfx.trimEndSec) : rawDur;
        const spd = Math.max(0.25, Number(sfx.speed || 1));
        const effDur = Math.max(0.2, (tEnd - tStart) / spd);
        const clipEnd = clipStart + effDur;

        if (!masteringManualLoop) {
          // Mastering OFF: Audio & Audio FX auto-loop continuously throughout playback
          const wrappedElapsed = effDur > 0.2 ? (playhead % effDur) : 0;
          const localRawSec = tStart + wrappedElapsed * spd;
          studioAudio.playCustomSoundFx(sfx.id, sfx.url, sfx.volume, sfx.pan || 0, spd, localRawSec, true);
          return;
        }

        // Mastering ON: Strictly silence Track A2 clip when playhead is before start OR has passed its manual end inside 1 Loop
        if (playhead < clipStart || playhead >= clipEnd) {
          studioAudio.stopCustomSoundFx(sfx.id);
          return;
        }

        const elapsedInClip = playhead - clipStart;
        let fadeMul = 1.0;
        const fIn = Math.max(0, Number(sfx.fadeInSec || 0));
        const fOut = Math.max(0, Number(sfx.fadeOutSec || 0));
        if (fIn > 0.05 && elapsedInClip < fIn) {
          fadeMul *= Math.max(0, Math.min(1, elapsedInClip / fIn));
        }
        if (fOut > 0.05 && effDur - elapsedInClip < fOut) {
          fadeMul *= Math.max(0, Math.min(1, (effDur - elapsedInClip) / fOut));
        }
        const localRawSec = tStart + elapsedInClip * spd;
        studioAudio.playCustomSoundFx(sfx.id, sfx.url, sfx.volume * fadeMul, sfx.pan || 0, spd, localRawSec, false);
      } else if (sfx.isSynthesized) {
        if (!masteringManualLoop) {
          studioAudio.playSynthesizedSound(sfx.type as any, sfx.volume, sfx.pan || 0, sfx.id);
          return;
        }
        const hasExplicitEnd = sfx.trimEndSec !== undefined || clipStart > 0;
        const tStart = Math.max(0, Number(sfx.trimStartSec || 0));
        const effDur = sfx.trimEndSec
          ? Math.max(0.5, sfx.trimEndSec - tStart)
          : Math.max(30, totalMusicDur || 60);
        const clipEnd = clipStart + effDur;

        if (playhead < clipStart || (hasExplicitEnd && playhead >= clipEnd)) {
          studioAudio.stopSynthesizedSound(sfx.id);
          studioAudio.stopSynthesizedSound(sfx.type);
          return;
        }
        studioAudio.playSynthesizedSound(sfx.type as any, sfx.volume, sfx.pan || 0, sfx.id);
      }
    });
  }, [isPlaying, isIntroStageActive, sfxStartMode, currentTime, currentAudioIndex, soundFxList, audioTracks, masteringConfig?.enabled, computeGlobalPlayhead]);

  // Synchronize live Music pan, volume, mute, speed, and smooth audioCrossfade / clip fade envelope
  useEffect(() => {
    studioAudio.setMusicPan(currentAudioTrack?.pan || 0);
    if (audioPlayerRef.current && currentAudioTrack) {
      let vol = currentAudioTrack.isMuted ? 0 : Math.min(1.0, currentAudioTrack.volume);
      if (vol > 0) {
        const trimStart = currentAudioTrack.trimStartSec || 0;
        const effDur = getEffectiveTrackDuration(currentAudioTrack);
        const spd = currentAudioTrack.speed || 1.0;
        const elapsed = Math.max(0, (currentTime - trimStart) / spd);
        const remaining = Math.max(0, effDur - elapsed);

        const cfDur =
          !murotalActive && effectsConfig.audioCrossfade
            ? Math.min(effectsConfig.crossfadeDuration || 1.5, effDur * 0.35)
            : 0;
        const fIn = Math.max(currentAudioTrack.fadeInSec || 0, cfDur);
        const fOut = Math.max(currentAudioTrack.fadeOutSec || 0, cfDur);
        if (fIn > 0.05 && elapsed < fIn) vol *= Math.max(0, Math.min(1, elapsed / fIn));
        if (fOut > 0.05 && remaining < fOut) vol *= Math.max(0, Math.min(1, remaining / fOut));
      }
      audioPlayerRef.current.volume = Math.max(0, Math.min(1, vol));
      audioPlayerRef.current.playbackRate = currentAudioTrack.speed || 1.0;
    }
  }, [
    currentTime,
    murotalActive,
    currentAudioTrack?.pan,
    currentAudioTrack?.volume,
    currentAudioTrack?.isMuted,
    currentAudioTrack?.speed,
    currentAudioTrack?.fadeInSec,
    currentAudioTrack?.fadeOutSec,
    effectsConfig.audioCrossfade,
    effectsConfig.crossfadeDuration,
  ]);

  // Play / Pause toggle (stops ALL video, music & Sound FX immediately when paused/stopped)
  const handleTogglePlay = () => {
    if (licenseInfo.isExpired) {
      stopAllPreviewPlayback();
      return;
    }
    studioAudio.init();
    const nextState = !isPlaying;
    setIsPlaying(nextState);

    if (!nextState) {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
      }
      studioAudio.stopAllAmbient();
    } else if (audioPlayerRef.current && currentAudioTrack) {
      if (!isIntroStageActive || audioStartMode === 'from_start') {
        audioPlayerRef.current.play().catch(() => {});
      }
    }
  };

  // Seek handler
  const handleSeek = (seconds: number) => {
    if (seconds <= 0.05 && introMedia) {
      setIntroElapsedSec(0);
      setIntroCompleted(false);
    }
    setCurrentTime(seconds);
    if (audioPlayerRef.current) {
      audioPlayerRef.current.currentTime = seconds;
    }
  };

  // Global multi-track seek handler (for Murotal cue timestamps synced to Workspace timeline)
  const handleSeekGlobal = (globalSec: number) => {
    const safeGlobal = Math.max(0, globalSec);
    if (safeGlobal <= 0.05 && introMedia) {
      setIntroElapsedSec(0);
      setIntroCompleted(false);
    }
    if (audioTracks.length === 0) {
      setCurrentTime(safeGlobal);
      return;
    }

    const laneCursors = new Map<number, number>();
    let targetIdx = audioTracks.length - 1;
    let targetLocalSec = 0;

    for (let i = 0; i < audioTracks.length; i++) {
      const t = audioTracks[i];
      const lane = Math.max(0, Number(t.lane || 0));
      const effDur = getEffectiveTrackDuration(t);
      const start = laneCursors.get(lane) ?? Math.max(0, Number(t.startOffsetSec || 0));
      const end = start + effDur;
      if (safeGlobal < end || i === audioTracks.length - 1) {
        targetIdx = i;
        const trimStart = t.trimStartSec || 0;
        const spd = t.speed || 1.0;
        targetLocalSec = trimStart + Math.max(0, safeGlobal - start) * spd;
        break;
      }
      laneCursors.set(lane, end);
    }

    if (targetIdx !== currentAudioIndex) {
      pendingSeekLocalTimeRef.current = targetLocalSec;
      setCurrentAudioIndex(targetIdx);
      setCurrentTime(targetLocalSec);
    } else {
      setCurrentTime(targetLocalSec);
      if (audioPlayerRef.current) {
        try {
          audioPlayerRef.current.currentTime = targetLocalSec;
        } catch {}
      }
    }
  };

  // New Project (Reset Workspace Looping Video project cleanly while preserving License, API Keys, Metadata, Downloads & Output Folder)
  const executeResetWorkspaceProject = () => {
    stopAllPreviewPlayback();

    const revokeIfBlob = (url?: string) => {
      if (url && url.startsWith('blob:')) {
        try { URL.revokeObjectURL(url); } catch {}
      }
    };
    revokeIfBlob(introMedia?.url);
    mediaItems.forEach((m) => revokeIfBlob(m.url));
    audioTracks.forEach((a) => revokeIfBlob(a.url));
    soundFxList.forEach((s) => {
      if (!s.isSynthesized) revokeIfBlob(s.url);
    });
    revokeIfBlob(logoConfig.url);
    revokeIfBlob(murotalLogoConfig.url);

    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current.removeAttribute('src');
      audioPlayerRef.current.load();
    }

    setIntroMedia(null);
    setMediaItems([]);
    setActiveMediaIndex(0);
    setAudioStartMode('from_start');
    setSfxStartMode('from_start');
    setIntroElapsedSec(0);
    setIntroCompleted(false);
    setAudioTracks([]);
    setCurrentAudioIndex(0);
    setCurrentTime(0);

    setSoundFxList([
      { id: 'sfx_rain', name: 'Suara Hujan (Rain)', type: 'rain', volume: 0.6, isMuted: true, isSynthesized: true },
      { id: 'sfx_campfire', name: 'Api Unggun (Campfire)', type: 'campfire', volume: 0.5, isMuted: true, isSynthesized: true },
      { id: 'sfx_waves', name: 'Ombak Pantai (Ocean)', type: 'waves', volume: 0.5, isMuted: true, isSynthesized: true },
      { id: 'sfx_vinyl', name: 'Vinyl Crackle (Lofi Vintage)', type: 'vinyl_crackle', volume: 0.4, isMuted: true, isSynthesized: true },
      { id: 'sfx_stream', name: 'Aliran Sungai (Stream)', type: 'stream', volume: 0.5, isMuted: true, isSynthesized: true },
    ]);

    setSpectrumConfig({
      enabled: true,
      renderMode: 'fast_loop',
      style: 'bars',
      position: 'bottom',
      customX: 50,
      customY: 82,
      bandsCount: 48,
      barWidth: 8,
      barGap: 3,
      barRadius: 4,
      heightScale: 1.0,
      colorScheme: 'cyan_purple',
      customColor1: '#06b6d4',
      customColor2: '#a855f7',
      glowIntensity: 10,
      sensitivity: 1.2,
    });

    setTimestampConfig({
      enabled: true,
      mode: 'single',
      style: 'glass_badge',
      position: 'bottom_left',
      fontSize: 14,
      widthScale: 1.0,
      bgOpacity: 0.85,
      accentColor: '#38bdf8',
      showTimeRemaining: true,
    });

    setLyricsConfig((prev) => ({
      ...prev,
      enabled: false,
      lines: [],
      isGenerating: false,
    }));

    setTextOverlays([]);
    setLogoConfig({
      enabled: false,
      name: '',
      url: '',
      localPath: undefined,
      file: undefined,
      x: 82,
      y: 4,
      widthPercent: 14,
      opacity: 0.92,
      aspectRatio: 1,
    });

    setEffectsConfig({
      seamlessTransition: true,
      crossfadeDuration: 1.5,
      introSeamlessTransition: true,
      introCrossfadeDuration: 1.5,
      audioCrossfade: true,
      loopMode: 'loop_forward',
      particleType: 'rain',
      particleDensity: 2,
      particleSpeed: 1.0,
      beatReactiveZoom: true,
      beatZoomIntensity: 1.06,
      beatGlow: true,
      filterStyle: 'warm_lofi',
      vignette: true,
      grainIntensity: 0.05,
    });

    setMasteringConfig({
      enabled: false,
      preset: 'flat',
      eq31: 0,
      eq62: 0,
      eq125: 0,
      eq250: 0,
      eq500: 0,
      eq1000: 0,
      eq2000: 0,
      eq4000: 0,
      eq8000: 0,
      eq16000: 0,
      stereoWidth: 1.0,
      stereoPan: 0,
      masterGainDb: 0,
      limiterEnabled: true,
    });

    setRenderConfig((prev) => ({
      ...prev,
      durationMode: 'audio_length',
      outputFilename: 'Loopizz_Pro_Output',
    }));

    setMurotalActive(false);
    setMurotalCues([]);
    setMurotalCueHistory([]);
    setMurotalSubtitleEnabled(false);
    setMurotalStyleConfig(DEFAULT_MUROTAL_STYLE);
    setMurotalLogoConfig({
      enabled: false,
      name: '',
      url: '',
      localPath: undefined,
      file: undefined,
      x: 82,
      y: 4,
      widthPercent: 14,
      opacity: 0.92,
      aspectRatio: 1,
    });
    lastAutoDetectedMurotalTrackIdRef.current = null;

    setInputDrawerTab('media');
    setInspectorTab('spectrum');
    setShowNewProjectConfirm(false);
    setNewProjectToast('Project Looping Video baru siap dibuat!');
    setTimeout(() => {
      setNewProjectToast((cur) => (cur === 'Project Looping Video baru siap dibuat!' ? null : cur));
    }, 3000);
  };

  const handleRequestNewProject = () => {
    const hasCustomSfx = soundFxList.some((s) => !s.isSynthesized);
    const hasWorkspaceWork =
      mediaItems.length > 0 ||
      Boolean(introMedia) ||
      audioTracks.length > 0 ||
      textOverlays.length > 0 ||
      Boolean(logoConfig.url) ||
      lyricsConfig.lines.length > 0 ||
      hasCustomSfx;

    if (hasWorkspaceWork) {
      setShowNewProjectConfirm(true);
    } else {
      executeResetWorkspaceProject();
    }
  };

  // Effective Preview & Render Configurations governed by Master Toggle "Aktifkan Murotal"
  const effectiveSpectrumConfig: SpectrumConfig = murotalActive
    ? { ...spectrumConfig, enabled: false }
    : spectrumConfig;
  const effectiveTimestampConfig: TimestampConfig = murotalActive
    ? { ...timestampConfig, enabled: false }
    : timestampConfig;
  const effectiveTextOverlays: TextOverlay[] = murotalActive ? [] : textOverlays;
  const effectiveLogoConfig: LogoOverlayConfig = murotalActive ? murotalLogoConfig : logoConfig;
  const effectiveLyricsConfig: AutoLyricsConfig = murotalActive
    ? { ...lyricsConfig, enabled: false }
    : lyricsConfig;
  const effectiveEffectsConfig: VideoEffectsConfig = murotalActive
    ? {
        seamlessTransition: murotalStyleConfig.seamlessTransition,
        crossfadeDuration: murotalStyleConfig.crossfadeDuration,
        introSeamlessTransition: false,
        introCrossfadeDuration: 1.5,
        audioCrossfade: false,
        loopMode: 'loop_forward',
        particleType: 'none',
        particleDensity: 1,
        particleSpeed: 1.0,
        beatReactiveZoom: false,
        beatZoomIntensity: 1.0,
        beatGlow: false,
        filterStyle: 'none',
        vignette: false,
        grainIntensity: 0,
      }
    : effectsConfig;
  const activeSurahMeta = QURAN_SURAHS.find((s) => s.number === murotalSelectedSurah) || QURAN_SURAHS[35];
  const effectiveMurotalConfig = {
    subtitleEnabled: murotalActive && murotalSubtitleEnabled,
    subtitleMode: murotalSubtitleMode,
    surahLabel: `${activeSurahMeta.number}. ${activeSurahMeta.name}`,
    cues: murotalActive ? murotalCues : [],
    styleConfig: murotalActive
      ? murotalStyleConfig
      : {
          ...murotalStyleConfig,
          videoDimOpacity: 0,
          audioZeroClick: false,
          audioEffectEnabled: false,
        },
  };

  const themeClass = 
    theme === 'cyber_slate' ? 'bg-slate-950 text-slate-100' :
    theme === 'oled_black' ? 'bg-black text-neutral-100' :
    theme === 'midnight_blue' ? 'bg-[#080d1a] text-blue-100' :
    'bg-neutral-950 text-neutral-100';

  return (
    <div className={`min-h-screen flex flex-col ${themeClass} font-sans selection:bg-amber-500/30 selection:text-amber-200 transition-colors`}>
      {/* Top Navigation Bar */}
      <TopBar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenYouTube={() => setIsYouTubeOpen(true)}
        onOpenLicense={() => setIsLicenseOpen(true)}
        onOpenSystemSpecs={() => setIsSpecsOpen(true)}
        licenseInfo={licenseInfo}
        injectMetadata={injectMetadata}
        onToggleInjectMetadata={setInjectMetadata}
        currentTheme={theme}
        mediaCount={mediaItems.length}
        audioCount={audioTracks.length}
        metadataCount={metadataList.length}
        unusedMetadataCount={metadataList.filter((m) => !m.isUsed).length}
        downloadCount={totalUnifiedDownloads}
        isRendering={isBackgroundRendering}
        renderProgress={backgroundRenderProgress}
        specsPassed={specsPassed}
      />

      {/* Main Workspace: SIDE-BY-SIDE ARCHITECTURE */}
      {activeTab === 'workspace' && (
        <main className="flex-1 p-3.5 lg:p-5 max-w-[1700px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          
          {/* ============================================================== */}
          {/* LEFT COLUMN (6 COLS): LIVE PREVIEW + MEDIA / AUDIO INPUTS      */}
          {/* ============================================================== */}
          <section className="lg:col-span-6 xl:col-span-6 flex flex-col gap-3">
            {/* Compact Metadata Queue & Toggle Bar */}
            <div className="flex items-center justify-between gap-2 px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-xl text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setInjectMetadata(!injectMetadata)}
                  className={`flex items-center gap-1.5 px-2 py-0.5 rounded-md font-semibold border transition-colors shrink-0 ${
                    injectMetadata
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                      : 'bg-neutral-950 text-neutral-400 border-neutral-700 hover:text-white'
                  }`}
                  title="Aktifkan/nonaktifkan suntik Smart Metadata saat render"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Metadata: {injectMetadata ? 'ON' : 'OFF'}</span>
                </button>
                {injectMetadata ? (
                  metadataList.find((m) => !m.isUsed) ? (
                    <span className="text-neutral-300 truncate text-[11px]">
                      Berikutnya: <strong className="text-white">{metadataList.find((m) => !m.isUsed)?.title}</strong> ({metadataList.filter((m) => !m.isUsed).length} siap)
                    </span>
                  ) : (
                    <span className="text-amber-400 truncate text-[11px]">
                      {metadataList.length === 0 ? 'Belum ada metadata' : 'Semua metadata terpakai'}
                    </span>
                  )
                ) : (
                  <span className="text-neutral-500 truncate text-[11px]">Suntik metadata dinonaktifkan</span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('metadata')}
                  className="text-amber-400 hover:text-amber-300 font-semibold text-[11px] hover:underline shrink-0"
                >
                  Kelola &rarr;
                </button>
                <div className="w-px h-4 bg-neutral-800" />
                <button
                  type="button"
                  onClick={handleRequestNewProject}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 hover:text-amber-200 border border-amber-500/35 font-semibold text-[11px] transition-colors shrink-0"
                  title="Buat project looping video baru di Workspace"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>New Project</span>
                </button>
              </div>
            </div>

            {newProjectToast && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-medium">
                <span>{newProjectToast}</span>
                <button
                  type="button"
                  onClick={() => setNewProjectToast(null)}
                  className="text-emerald-300/70 hover:text-emerald-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Live 16:9 Canvas Preview: ALWAYS VISIBLE SIDE-BY-SIDE */}
            <CanvasPreview
              mediaItems={mediaItems}
              activeMediaIndex={activeMediaIndex}
              introMedia={introMedia}
              isPlayingIntro={isIntroStageActive}
              currentAudioTrack={currentAudioTrack}
              spectrumConfig={effectiveSpectrumConfig}
              textOverlays={effectiveTextOverlays}
              logoConfig={effectiveLogoConfig}
              onUpdateLogoConfig={(up) => {
                if (murotalActive) {
                  setMurotalLogoConfig((prev) => ({ ...prev, ...up }));
                } else {
                  setLogoConfig((prev) => ({ ...prev, ...up }));
                }
              }}
              effectsConfig={effectiveEffectsConfig}
              timestampConfig={effectiveTimestampConfig}
              onUpdateTimestampConfig={(up) => setTimestampConfig((prev) => ({ ...prev, ...up }))}
              lyricsConfig={effectiveLyricsConfig}
              allTimestamps={allTimestamps}
              currentTrackIndex={currentAudioIndex}
              isPlaying={isPlaying}
              onTogglePlay={handleTogglePlay}
              currentTime={isIntroStageActive ? introElapsedSec : currentTime}
              globalPlayheadSec={computeGlobalPlayhead()}
              murotalConfig={effectiveMurotalConfig}
              totalDuration={currentAudioTrack?.duration || 180}
              onSeek={handleSeek}
              onRequestVideoProxy={(mediaId, isIntro) => {
                if (isIntro && introMedia && introMedia.id === mediaId) {
                  void requestServerVideoPreviewProxy({
                    mediaKey: mediaId,
                    file: introMedia.file,
                    fileName: introMedia.name,
                    localPath: introMedia.localPath,
                    forceTranscode: true,
                    onPatch: (up) => setIntroMedia((prev) => (prev && prev.id === mediaId ? { ...prev, ...up } : prev)),
                  });
                } else {
                  const target = mediaItems.find((m) => m.id === mediaId);
                  if (target) {
                    void requestServerVideoPreviewProxy({
                      mediaKey: mediaId,
                      file: target.file,
                      fileName: target.name,
                      localPath: target.localPath,
                      forceTranscode: true,
                      onPatch: (up) =>
                        setMediaItems((prev) => prev.map((m) => (m.id === mediaId ? { ...m, ...up } : m))),
                    });
                  }
                }
              }}
            />

            {/* Quick Input Drawer (Video/Gambar vs Musik/Sound FX) */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-1 p-0.5 bg-neutral-900 border border-neutral-800 rounded-lg text-xs">
                  <button
                    onClick={() => setInputDrawerTab('media')}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-md font-medium transition-all ${
                      inputDrawerTab === 'media'
                        ? 'bg-neutral-800 text-white shadow-sm'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    <Video className="w-3.5 h-3.5 text-amber-400" />
                    <span>Media Input ({mediaItems.length}{introMedia ? ' + Intro' : ''})</span>
                  </button>
                  <button
                    onClick={() => setInputDrawerTab('audio')}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-md font-medium transition-all ${
                      inputDrawerTab === 'audio'
                        ? 'bg-neutral-800 text-white shadow-sm'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    <Music className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Audio & Sound FX ({audioTracks.length})</span>
                  </button>
                </div>

                <span className="text-[11px] text-neutral-500 font-mono hidden sm:inline">
                  Preview sinkron real-time
                </span>
              </div>

              {/* Conditional Input Drawer View */}
              {inputDrawerTab === 'media' ? (
                <MediaInputPanel
                  mediaItems={mediaItems}
                  activeMediaIndex={activeMediaIndex}
                  onSelectMedia={(idx) => {
                    setActiveMediaIndex(idx);
                    if (introMedia) setIntroCompleted(true);
                  }}
                  onAddMedia={(item) => setMediaItems((prev) => [...prev, item])}
                  onUpdateMedia={(id, up) =>
                    setMediaItems((prev) => prev.map((m) => (m.id === id ? { ...m, ...up } : m)))
                  }
                  onRemoveMedia={(id) => {
                    setMediaItems((prev) => prev.filter((m) => m.id !== id));
                    setActiveMediaIndex(0);
                  }}
                  onReorderMedia={(from, to) => {
                    const arr = [...mediaItems];
                    const [moved] = arr.splice(from, 1);
                    arr.splice(to, 0, moved);
                    setMediaItems(arr);
                  }}
                  onBulkMute={(isMuted) =>
                    setMediaItems((prev) =>
                      prev.map((m) => (m.type === 'video' ? { ...m, isMuted } : m))
                    )
                  }
                  onBulkVolume={(volume) =>
                    setMediaItems((prev) =>
                      prev.map((m) =>
                        m.type === 'video'
                          ? { ...m, volume, isMuted: volume <= 0 ? true : false }
                          : m
                      )
                    )
                  }
                  onBulkSpeed={(speed) =>
                    setMediaItems((prev) => prev.map((m) => ({ ...m, speed })))
                  }
                  introMedia={introMedia}
                  onSetIntroMedia={(item) => {
                    setIntroMedia(item);
                    setIntroElapsedSec(0);
                    setIntroCompleted(false);
                  }}
                  onUpdateIntroMedia={(up) =>
                    setIntroMedia((prev) => (prev ? { ...prev, ...up } : null))
                  }
                  isIntroPreviewSelected={isIntroStageActive}
                  onSelectIntroPreview={() => {
                    setIntroElapsedSec(0);
                    setIntroCompleted(false);
                  }}
                  introSeamlessTransition={Boolean(effectsConfig.introSeamlessTransition)}
                  introCrossfadeDuration={effectsConfig.introCrossfadeDuration ?? effectsConfig.crossfadeDuration}
                  onUpdateIntroTransition={(up) => setEffectsConfig((prev) => ({ ...prev, ...up }))}
                />
              ) : (
                <AudioMixerPanel
                  audioTracks={audioTracks}
                  currentAudioIndex={currentAudioIndex}
                  onSelectTrack={setCurrentAudioIndex}
                  onAddTrack={(t) => setAudioTracks((prev) => [...prev, t])}
                  onUpdateTrack={(id, up) =>
                    setAudioTracks((prev) => prev.map((t) => (t.id === id ? { ...t, ...up } : t)))
                  }
                  onRemoveTrack={(id) => {
                    setAudioTracks((prev) => prev.filter((t) => t.id !== id));
                    setCurrentAudioIndex(0);
                  }}
                  onReorderTrack={(from, to) => {
                    const arr = [...audioTracks];
                    const [moved] = arr.splice(from, 1);
                    arr.splice(to, 0, moved);
                    setAudioTracks(arr);
                  }}
                  soundFxList={soundFxList}
                  onToggleSoundFx={(id, enabled) =>
                    setSoundFxList((prev) =>
                      prev.map((s) => (s.id === id ? { ...s, isMuted: !enabled } : s))
                    )
                  }
                  onUpdateSoundFxVolume={(id, vol) =>
                    setSoundFxList((prev) => prev.map((s) => (s.id === id ? { ...s, volume: vol } : s)))
                  }
                  onAddCustomSoundFx={(sfx) => setSoundFxList((prev) => [...prev, sfx])}
                  onRemoveCustomSoundFx={(id) => {
                    studioAudio.disposeCustomSoundFx(id);
                    setSoundFxList((prev) => prev.filter((s) => s.id !== id));
                  }}
                  isPreviewPlaying={isPlaying}
                  hasIntroMedia={Boolean(introMedia)}
                  introDurationSec={introEffectiveDur}
                  audioStartMode={audioStartMode}
                  onChangeAudioStartMode={setAudioStartMode}
                  sfxStartMode={sfxStartMode}
                  onChangeSfxStartMode={setSfxStartMode}
                />
              )}
            </div>
          </section>

          {/* ============================================================== */}
          {/* RIGHT COLUMN (6 COLS): LIVE INSPECTOR & SETTINGS TABS          */}
          {/* ============================================================== */}
          <aside className="lg:col-span-6 xl:col-span-6 flex flex-col gap-3">
            {/* Inspector Segmented Tab Navigation (Zero Horizontal Overflow/Clipping) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-1 p-1 bg-neutral-900 border border-neutral-800 rounded-xl shadow-md">
              <button
                type="button"
                onClick={() => setInspectorTab('spectrum')}
                title={murotalActive ? 'Tidak aktif saat Mode Murotal Aktif' : 'Pengaturan Spektrum Audio'}
                className={`flex items-center justify-center gap-1 px-2 py-2 text-[11px] font-semibold rounded-lg transition-all whitespace-nowrap ${
                  inspectorTab === 'spectrum'
                    ? murotalActive
                      ? 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                      : 'bg-amber-500 text-neutral-950 shadow-sm'
                    : murotalActive
                    ? 'text-neutral-600 hover:text-neutral-400 hover:bg-neutral-800/30'
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-800/50'
                }`}
              >
                <Activity className="w-3.5 h-3.5 shrink-0" />
                <span>Spektrum</span>
                {murotalActive && <Lock className="w-2.5 h-2.5 shrink-0 opacity-75" />}
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('timestamps')}
                title={murotalActive ? 'Tidak aktif saat Mode Murotal Aktif' : 'Pengaturan Timestamp'}
                className={`flex items-center justify-center gap-1 px-2 py-2 text-[11px] font-semibold rounded-lg transition-all whitespace-nowrap ${
                  inspectorTab === 'timestamps'
                    ? murotalActive
                      ? 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                      : 'bg-amber-500 text-neutral-950 shadow-sm'
                    : murotalActive
                    ? 'text-neutral-600 hover:text-neutral-400 hover:bg-neutral-800/30'
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-800/50'
                }`}
              >
                <ListOrdered className="w-3.5 h-3.5 shrink-0" />
                <span>Timestamp</span>
                {murotalActive && <Lock className="w-2.5 h-2.5 shrink-0 opacity-75" />}
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('text')}
                title={murotalActive ? 'Tidak aktif saat Mode Murotal Aktif' : 'Pengaturan Teks Video'}
                className={`flex items-center justify-center gap-1 px-2 py-2 text-[11px] font-semibold rounded-lg transition-all whitespace-nowrap ${
                  inspectorTab === 'text'
                    ? murotalActive
                      ? 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                      : 'bg-amber-500 text-neutral-950 shadow-sm'
                    : murotalActive
                    ? 'text-neutral-600 hover:text-neutral-400 hover:bg-neutral-800/30'
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-800/50'
                }`}
              >
                <Type className="w-3.5 h-3.5 shrink-0" />
                <span>Teks Video</span>
                {murotalActive && <Lock className="w-2.5 h-2.5 shrink-0 opacity-75" />}
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('logo')}
                title={murotalActive ? 'Tidak aktif saat Mode Murotal Aktif (gunakan menu Logo di Murotal)' : 'Pengaturan Logo Video'}
                className={`relative flex items-center justify-center gap-1 px-2 py-2 text-[11px] font-semibold rounded-lg transition-all whitespace-nowrap ${
                  inspectorTab === 'logo'
                    ? murotalActive
                      ? 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                      : 'bg-amber-500 text-neutral-950 shadow-sm'
                    : murotalActive
                    ? 'text-neutral-600 hover:text-neutral-400 hover:bg-neutral-800/30'
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-800/50'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                <span>Logo</span>
                {murotalActive ? (
                  <Lock className="w-2.5 h-2.5 shrink-0 opacity-75" />
                ) : (
                  logoConfig.enabled &&
                  logoConfig.url && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        inspectorTab === 'logo' ? 'bg-neutral-950' : 'bg-emerald-400'
                      }`}
                    />
                  )
                )}
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('effects')}
                title={murotalActive ? 'Tidak aktif saat Mode Murotal Aktif' : 'Pengaturan Efek & Loop'}
                className={`flex items-center justify-center gap-1 px-2 py-2 text-[11px] font-semibold rounded-lg transition-all whitespace-nowrap ${
                  inspectorTab === 'effects'
                    ? murotalActive
                      ? 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                      : 'bg-amber-500 text-neutral-950 shadow-sm'
                    : murotalActive
                    ? 'text-neutral-600 hover:text-neutral-400 hover:bg-neutral-800/30'
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-800/50'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5 shrink-0" />
                <span>Efek & Loop</span>
                {murotalActive && <Lock className="w-2.5 h-2.5 shrink-0 opacity-75" />}
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('lyrics')}
                title={murotalActive ? 'Tidak aktif saat Mode Murotal Aktif' : 'Pengaturan Auto Lirik'}
                className={`flex items-center justify-center gap-1 px-2 py-2 text-[11px] font-semibold rounded-lg transition-all whitespace-nowrap ${
                  inspectorTab === 'lyrics'
                    ? murotalActive
                      ? 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                      : 'bg-amber-500 text-neutral-950 shadow-sm'
                    : murotalActive
                    ? 'text-neutral-600 hover:text-neutral-400 hover:bg-neutral-800/30'
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-800/50'
                }`}
              >
                <Mic2 className="w-3.5 h-3.5 shrink-0" />
                <span>Auto Lirik</span>
                {murotalActive && <Lock className="w-2.5 h-2.5 shrink-0 opacity-75" />}
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('murotal')}
                className={`relative flex items-center justify-center gap-1 px-2 py-2 text-[11px] font-semibold rounded-lg transition-all whitespace-nowrap ${
                  inspectorTab === 'murotal'
                    ? 'bg-amber-500 text-neutral-950 shadow-sm'
                    : murotalActive
                    ? 'text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20'
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-800/50'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>Murotal</span>
                {murotalActive && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      inspectorTab === 'murotal' ? 'bg-neutral-950' : 'bg-emerald-400'
                    }`}
                  />
                )}
              </button>
            </div>

            {/* Active Inspector View (Changes immediately reflect on Left Preview) */}
            <div className="flex flex-col gap-3">
              {murotalActive && inspectorTab !== 'murotal' && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200">
                  <div className="flex items-center gap-2 min-w-0">
                    <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      <strong className="text-white">Mode Murotal Aktif:</strong> Pengaturan di menu Spektrum, Timestamp, Teks Video, Logo, Efek &amp; Loop, dan Auto Lirik sedang tidak aktif.
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setInspectorTab('murotal')}
                      className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold text-[11px]"
                    >
                      Buka Murotal
                    </button>
                    <button
                      type="button"
                      onClick={() => setMurotalActive(false)}
                      className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold text-[11px] border border-neutral-700"
                    >
                      Matikan Murotal
                    </button>
                  </div>
                </div>
              )}

              {inspectorTab === 'spectrum' && (
                <div
                  className={murotalActive ? 'pointer-events-none opacity-40 select-none grayscale-[35%]' : ''}
                  aria-disabled={murotalActive}
                >
                  <SpectrumSettings
                    config={spectrumConfig}
                    onChange={(up) => setSpectrumConfig((prev) => ({ ...prev, ...up }))}
                  />
                </div>
              )}
              {inspectorTab === 'timestamps' && (
                <div
                  className={murotalActive ? 'pointer-events-none opacity-40 select-none grayscale-[35%]' : ''}
                  aria-disabled={murotalActive}
                >
                  <TimestampManager
                    audioTracks={audioTracks}
                    config={timestampConfig}
                    onChangeConfig={(up) => setTimestampConfig((prev) => ({ ...prev, ...up }))}
                    onUpdateTrackTitle={(id, title) =>
                      setAudioTracks((prev) => prev.map((t) => (t.id === id ? { ...t, name: title } : t)))
                    }
                  />
                </div>
              )}
              {inspectorTab === 'text' && (
                <div
                  className={murotalActive ? 'pointer-events-none opacity-40 select-none grayscale-[35%]' : ''}
                  aria-disabled={murotalActive}
                >
                  <TextOverlaySettings
                    textOverlays={textOverlays}
                    onAddTextOverlay={(item) => setTextOverlays((prev) => [...prev, item])}
                    onUpdateTextOverlay={(id, up) =>
                      setTextOverlays((prev) => prev.map((t) => (t.id === id ? { ...t, ...up } : t)))
                    }
                    onRemoveTextOverlay={(id) => setTextOverlays((prev) => prev.filter((t) => t.id !== id))}
                  />
                </div>
              )}
              {inspectorTab === 'logo' && (
                <div
                  className={murotalActive ? 'pointer-events-none opacity-40 select-none grayscale-[35%]' : ''}
                  aria-disabled={murotalActive}
                >
                  <LogoOverlaySettings
                    logoConfig={logoConfig}
                    onChangeLogoConfig={(up) => setLogoConfig((prev) => ({ ...prev, ...up }))}
                    onRemoveLogo={handleRemoveLogo}
                  />
                </div>
              )}
              {inspectorTab === 'effects' && (
                <div
                  className={murotalActive ? 'pointer-events-none opacity-40 select-none grayscale-[35%]' : ''}
                  aria-disabled={murotalActive}
                >
                  <VideoEffectsSettings
                    effects={effectsConfig}
                    onChange={(up) => setEffectsConfig((prev) => ({ ...prev, ...up }))}
                  />
                </div>
              )}
              {inspectorTab === 'lyrics' && (
                <div
                  className={murotalActive ? 'pointer-events-none opacity-40 select-none grayscale-[35%]' : ''}
                  aria-disabled={murotalActive}
                >
                  <AutoLyricsPanel
                    lyricsConfig={lyricsConfig}
                    onChangeLyricsConfig={(up) => {
                      setLyricsConfig((prev) => ({ ...prev, ...up }));
                      if (typeof up.groqApiKey === 'string') {
                        saveHwidApiVault(licenseInfo.hwid, { groqApiKey: up.groqApiKey });
                      }
                    }}
                    activeTrack={currentAudioTrack}
                    onOpenQuickApiModal={() =>
                      setQuickApiModal({
                        title: 'Tambahkan API Key Groq (Auto Lirik)',
                        subtitle: 'Masukkan 1 atau beberapa API Key Groq sekaligus untuk rotasi kuota otomatis. Tersimpan & tersinkron ke Pengaturan.',
                        providers: ['groq'],
                      })
                    }
                  />
                </div>
              )}
              <div className={inspectorTab === 'murotal' ? 'block' : 'hidden'}>
                <MurotalWorkspacePanel
                  isMurotalActive={murotalActive}
                  onToggleMurotalActive={handleToggleMurotalActive}
                  audioTracks={audioTracks}
                  isPlaying={isPlaying}
                  currentTime={computeGlobalPlayhead()}
                  onTogglePlay={handleTogglePlay}
                  onSeek={handleSeekGlobal}
                  onUpdateAudioTrack={(id, up) =>
                    setAudioTracks((prev) => prev.map((t) => (t.id === id ? { ...t, ...up } : t)))
                  }
                  selectedSurah={murotalSelectedSurah}
                  onChangeSelectedSurah={setMurotalSelectedSurah}
                  ayahStart={murotalAyahStart}
                  onChangeAyahStart={setMurotalAyahStart}
                  ayahEnd={murotalAyahEnd}
                  onChangeAyahEnd={setMurotalAyahEnd}
                  includeBasmala={murotalIncludeBasmala}
                  onChangeIncludeBasmala={setMurotalIncludeBasmala}
                  edition={murotalEdition}
                  onChangeEdition={setMurotalEdition}
                  subtitleEnabled={murotalSubtitleEnabled}
                  onChangeSubtitleEnabled={setMurotalSubtitleEnabled}
                  subtitleMode={murotalSubtitleMode}
                  onChangeSubtitleMode={setMurotalSubtitleMode}
                  cues={murotalCues}
                  onChangeCues={setMurotalCues}
                  cueHistoryStack={murotalCueHistory}
                  onChangeCueHistoryStack={setMurotalCueHistory}
                  styleConfig={murotalStyleConfig}
                  onChangeStyleConfig={handleUpdateMurotalStyleConfig}
                  logoConfig={murotalLogoConfig}
                  onChangeLogoConfig={(up) => setMurotalLogoConfig((prev) => ({ ...prev, ...up }))}
                  onRemoveLogo={handleRemoveMurotalLogo}
                  renderHistory={murotalRenderHistory}
                  onChangeRenderHistory={setMurotalRenderHistory}
                  onClearProject={() => {
                    stopAllPreviewPlayback();
                    mediaItems.forEach((m) => {
                      if (m.url?.startsWith('blob:')) {
                        try { URL.revokeObjectURL(m.url); } catch {}
                      }
                    });
                    audioTracks.forEach((a) => {
                      if (a.url?.startsWith('blob:')) {
                        try { URL.revokeObjectURL(a.url); } catch {}
                      }
                    });
                    handleRemoveMurotalLogo();
                    setMediaItems([]);
                    setActiveMediaIndex(0);
                    setAudioTracks([]);
                    setCurrentAudioIndex(0);
                    setCurrentTime(0);
                    setMurotalCues([]);
                    setMurotalCueHistory([]);
                    setMurotalSubtitleEnabled(false);
                    setMurotalStyleConfig(DEFAULT_MUROTAL_STYLE);
                    lastAutoDetectedMurotalTrackIdRef.current = null;
                  }}
                />
              </div>
            </div>

            {/* Inline Non-Overlapping Primary Action Bar */}
            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-3 flex items-center justify-between gap-3">
              <div className="text-xs text-neutral-400">
                {mediaItems.length === 0
                  ? 'Tambahkan minimal 1 media video/gambar untuk mulai render.'
                  : `${introMedia ? `1 Intro (${introEffectiveDur.toFixed(1)}s) + ` : ''}${mediaItems.length} media loop · ${audioTracks.length} lagu siap.`}
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('render')}
                className={`flex items-center gap-2 px-4 py-2.5 text-xs font-extrabold rounded-xl transition-all whitespace-nowrap shrink-0 shadow-lg border ${
                  isBackgroundRendering
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-neutral-950 shadow-emerald-500/20 border-emerald-300/60'
                    : 'text-neutral-950 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 shadow-amber-500/20 border-amber-300/60'
                }`}
              >
                <PlayCircle className="w-4 h-4 fill-neutral-950" />
                <span>{isBackgroundRendering ? `Merender (${backgroundRenderProgress}%)` : 'Buka Panel Render'}</span>
              </button>
            </div>
          </aside>
        </main>
      )}

      {/* Mastering & Timeline Studio View */}
      {activeTab === 'mastering' && (
        <main className="flex-1 py-4">
          <MasteringPanel
            audioTracks={audioTracks}
            currentAudioIndex={currentAudioIndex}
            onSelectTrack={setCurrentAudioIndex}
            onUpdateAudioTracks={setAudioTracks}
            onAddTrack={(t) => setAudioTracks((prev) => [...prev, t])}
            soundFxList={soundFxList}
            onUpdateSoundFxList={setSoundFxList}
            onAddCustomSoundFx={(sfx) => setSoundFxList((prev) => [...prev, sfx])}
            masteringConfig={masteringConfig}
            onUpdateMasteringConfig={(up) => setMasteringConfig((prev) => ({ ...prev, ...up }))}
            isPlaying={isPlaying}
            onTogglePlay={handleTogglePlay}
            currentTime={currentTime}
            onSeekTimeline={(trackIdx, localOffsetSec) => {
              setCurrentAudioIndex(trackIdx);
              setCurrentTime(localOffsetSec);
              if (audioPlayerRef.current) {
                setTimeout(() => {
                  if (audioPlayerRef.current) audioPlayerRef.current.currentTime = localOffsetSec;
                }, 40);
              }
            }}
            onSendToSongMakerCover={(payload) => {
              setIncomingCoverAudio({
                id: `mastering_cover_${Date.now()}`,
                ...payload,
              });
              setActiveTab('song_maker');
            }}
          />
        </main>
      )}

      {/* Audio Merger Studio View */}
      {activeTab === 'merger' && (
        <main className="flex-1 py-4">
          <AudioMergerPanel
            workspaceAudioTracks={audioTracks}
            defaultOutputFolder={renderConfig.outputFolder}
            onSendMergedToWorkspace={(track) => {
              setAudioTracks((prev) => [...prev, track]);
              setInputDrawerTab('audio');
            }}
          />
        </main>
      )}

      {/* Smart Metadata Studio View */}
      {activeTab === 'metadata' && (
        <main className="flex-1 py-4">
          <SmartMetadataPanel
            metadataList={metadataList}
            injectMetadata={injectMetadata}
            onToggleInjectMetadata={setInjectMetadata}
            onAddMetadata={(item) => setMetadataList((prev) => [item, ...prev])}
            onAddBatchMetadata={(items) => setMetadataList((prev) => [...items, ...prev])}
            onUpdateMetadata={(id, up) =>
              setMetadataList((prev) => prev.map((m) => (m.id === id ? { ...m, ...up } : m)))
            }
            onRemoveMetadata={(id) => setMetadataList((prev) => prev.filter((m) => m.id !== id))}
            onClearAllMetadata={() => setMetadataList([])}
            onResetUsedStatus={() =>
              setMetadataList((prev) => prev.map((m) => ({ ...m, isUsed: false, usedAt: undefined })))
            }
            onMarkMetadataUsed={(id) =>
              setMetadataList((prev) =>
                prev.map((m) => (m.id === id ? { ...m, isUsed: true, usedAt: new Date().toISOString() } : m))
              )
            }
          />
        </main>
      )}

      {/* Render & FFmpeg View - kept continuously mounted so render continues uninterrupted when user switches tabs */}
      <main className={activeTab === 'render' ? 'flex-1 py-4' : 'hidden'}>
        <RenderPanel
          renderConfig={renderConfig}
          onUpdateRenderConfig={(up) => setRenderConfig((prev) => ({ ...prev, ...up }))}
          mediaItems={mediaItems}
          introMedia={introMedia}
          audioStartMode={audioStartMode}
          sfxStartMode={sfxStartMode}
          audioTracks={audioTracks}
          soundFxList={soundFxList}
          spectrumConfig={effectiveSpectrumConfig}
          textOverlays={effectiveTextOverlays}
          logoConfig={effectiveLogoConfig}
          timestampConfig={effectiveTimestampConfig}
          masteringConfig={masteringConfig}
          effectsConfig={effectiveEffectsConfig}
          metadataList={metadataList}
          injectMetadata={injectMetadata}
          onMarkMetadataUsed={(id) =>
            setMetadataList((prev) =>
              prev.map((m) => (m.id === id ? { ...m, isUsed: true, usedAt: new Date().toISOString() } : m))
            )
          }
          onBeforeRenderStart={stopAllPreviewPlayback}
          onRenderStateChange={handleRenderStateChange}
          onNavigateToYouTube={() => setIsYouTubeOpen(true)}
          murotalConfig={effectiveMurotalConfig}
          onChangeMurotalSubtitleMode={setMurotalSubtitleMode}
          onAddMurotalRenderHistory={(item) =>
            setMurotalRenderHistory((prev) => [item, ...prev].slice(0, 100))
          }
        />
      </main>

      {/* Riset YouTube View - kept continuously mounted so research results, filters & state persist across tab switches */}
      <main className={activeTab === 'research' ? 'flex-1 py-2' : 'hidden'}>
        <YouTubeResearchPanel
          openRouterApiKey={openRouterApiKey}
          openRouterModel={openRouterModel}
          youtubeApiKey={youtubeApiKey}
          youtubeCookie={youtubeCookie}
          customGeminiApiKey={customGeminiApiKey}
          defaultOutputFolder={renderConfig.outputFolder}
          workspaceAudioCount={audioTracks.length}
          onSendAudioToWorkspace={(track) => {
            setAudioTracks((prev) => [...prev, { ...track, order: prev.length }]);
            setInputDrawerTab('audio');
          }}
          onOpenWorkspaceAudio={() => {
            setInputDrawerTab('audio');
            setActiveTab('workspace');
          }}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onOpenQuickApiModal={() =>
            setQuickApiModal({
              title: 'Tambahkan API Key OpenRouter & YouTube Data API v3',
              subtitle: 'Tambahkan banyak API Key sekaligus untuk Riset YT & Analisis AI. Otomatis rotasi saat kuota habis dan masuk ke Halaman Pengaturan.',
              providers: ['openrouter', 'youtube'],
            })
          }
          onClearYoutubeCookie={() => {
            setYoutubeCookie('');
            saveHwidApiVault(licenseInfo.hwid, { youtubeCookie: '' });
          }}
          downloadHistory={ytDownloads}
          onAddDownloadHistory={handleAddYtDownload}
          onUpdateDownloadHistory={handleUpdateYtDownload}
          onRemoveDownloadHistory={(id) =>
            setYtDownloads((prev) => prev.filter((item) => item.id !== id))
          }
          onClearDownloadHistory={() => setYtDownloads([])}
          onOpenUnifiedDownloads={() => setActiveTab('downloads')}
          totalUnifiedDownloads={totalUnifiedDownloads}
          onSendToOverstem={(payload) => {
            setIncomingOverstemYoutube({
              id: `overstem_yt_${Date.now()}`,
              url: payload.url,
              title: payload.title,
              durationSec: payload.durationSec,
            });
            setActiveTab('overstem');
          }}
        />
      </main>

      {/* Suno Downloader View (kept mounted so active downloads continue across tab switches) */}
      <main className={activeTab === 'suno' ? 'flex-1 py-2' : 'hidden'}>
        <SunoDownloaderPanel
          defaultOutputFolder={renderConfig.outputFolder}
          workspaceAudioCount={audioTracks.length}
          onSendAudioToWorkspace={(track) => {
            setAudioTracks((prev) => [...prev, { ...track, order: prev.length }]);
            setInputDrawerTab('audio');
          }}
          onOpenWorkspaceAudio={() => {
            setInputDrawerTab('audio');
            setActiveTab('workspace');
          }}
          downloadHistory={sunoDownloads}
          onAddDownloadRecord={handleAddSunoDownload}
          onOpenUnifiedDownloads={() => setActiveTab('downloads')}
          totalUnifiedDownloads={totalUnifiedDownloads}
        />
      </main>

      {/* Unified List Download + Cut Audio Panjang View */}
      {activeTab === 'downloads' && (
        <main className="flex-1 py-2">
          <UnifiedDownloadsPanel
            sunoDownloads={sunoDownloads}
            ytDownloads={ytDownloads}
            cutDownloads={cutDownloads}
            onRemoveSunoDownload={(id) =>
              setSunoDownloads((prev) => prev.filter((item) => item.id !== id))
            }
            onRemoveYtDownload={(id) =>
              setYtDownloads((prev) => prev.filter((item) => item.id !== id))
            }
            onRemoveCutDownload={(id) =>
              setCutDownloads((prev) => prev.filter((item) => item.id !== id))
            }
            onAddCutDownloads={handleAddCutDownloads}
            onClearAllDownloads={() => {
              setSunoDownloads([]);
              setYtDownloads([]);
              setCutDownloads([]);
            }}
            youtubeCookie={youtubeCookie}
            workspaceAudioCount={audioTracks.length}
            onSendAudioToWorkspace={(track) => {
              setAudioTracks((prev) => [...prev, { ...track, order: prev.length }]);
              setInputDrawerTab('audio');
            }}
            onOpenWorkspaceAudio={() => {
              setInputDrawerTab('audio');
              setActiveTab('workspace');
            }}
          />
        </main>
      )}

      {/* Overstem Studio View (Demucs 4-Stem, RVC Saxophone/Violin, Gemini Lyrics, Mix MP3 320k) */}
      <main className={activeTab === 'overstem' ? 'flex-1 py-2' : 'hidden'}>
        <OverstemPanel
          youtubeCookie={youtubeCookie}
          ytDownloads={ytDownloads}
          customGeminiApiKey={customGeminiApiKey}
          onUpdateCustomGeminiApiKey={(key) => {
            setCustomGeminiApiKey(key);
            saveHwidApiVault(licenseInfo.hwid, { customGeminiApiKey: key });
          }}
          onOpenQuickApiModal={() =>
            setQuickApiModal({
              title: 'Tambahkan API Key Gemini AI (Overstem Lirik)',
              subtitle:
                'Masukkan 1 atau banyak API Key Gemini gratis untuk ekstrak lirik dari MP3 & buat lirik baru di PC Desktop. Otomatis rotasi kuota & tersimpan ke Pengaturan.',
              providers: ['gemini'],
            })
          }
          incomingYoutubeLink={incomingOverstemYoutube}
          onConsumeIncomingYoutubeLink={() => setIncomingOverstemYoutube(null)}
          workspaceAudioCount={audioTracks.length}
          onSendAudioToWorkspace={(track) => {
            setAudioTracks((prev) => [...prev, { ...track, order: prev.length }]);
            setInputDrawerTab('audio');
          }}
          onOpenWorkspaceAudio={() => {
            setInputDrawerTab('audio');
            setActiveTab('workspace');
          }}
          onSendAudioToMastering={(track) => {
            setAudioTracks((prev) => {
              const next = [...prev, { ...track, order: prev.length }];
              setCurrentAudioIndex(next.length - 1);
              return next;
            });
            setActiveTab('mastering');
          }}
          onSendToSongMakerCover={(payload) => {
            setIncomingCoverAudio({
              id: `cover_handoff_${Date.now()}`,
              ...payload,
              durationSec: payload.durationSec ?? 0,
            });
            setActiveTab('song_maker');
          }}
        />
      </main>

      {/* AI Song Maker & Cover Studio View (kept mounted so active polling & form state persist across tab switches) */}
      <main className={activeTab === 'song_maker' ? 'flex-1 py-2' : 'hidden'}>
        <SongMakerPanel
          kieAiApiKey={kieAiApiKey}
          openRouterApiKey={openRouterApiKey}
          openRouterModel={openRouterModel}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onOpenQuickApiModal={() =>
            setQuickApiModal({
              title: 'Tambahkan API Key Buat Lagu (Kie.ai & OpenRouter)',
              subtitle: 'Masukkan banyak API Key Kie.ai (generate musik/cover) dan OpenRouter (bantu tulis lirik). Jika kredit/kuota Key #1 habis, otomatis rotasi ke Key berikutnya & tersimpan ke Pengaturan.',
              providers: ['kie', 'openrouter'],
            })
          }
          workspaceAudioCount={audioTracks.length}
          onSendAudioToWorkspace={(track) => {
            setAudioTracks((prev) => [...prev, { ...track, order: prev.length }]);
            setInputDrawerTab('audio');
          }}
          onOpenWorkspaceAudio={() => {
            setInputDrawerTab('audio');
            setActiveTab('workspace');
          }}
          onSendAudioToMastering={(track) => {
            setAudioTracks((prev) => {
              const next = [...prev, { ...track, order: prev.length }];
              setCurrentAudioIndex(next.length - 1);
              return next;
            });
            setActiveTab('mastering');
          }}
          availableWorkspaceTracks={audioTracks}
          incomingCoverAudio={incomingCoverAudio}
          onConsumeIncomingCover={() => setIncomingCoverAudio(null)}
        />
      </main>

      {/* YouTube Automation Modal (AI Thumbnail & Upload) */}
      <YouTubeUploadModal
        isOpen={isYouTubeOpen}
        onClose={() => setIsYouTubeOpen(false)}
        audioTracks={audioTracks}
        videoTitle={renderConfig.outputFilename.replace(/_/g, ' ')}
        hwid={licenseInfo.hwid}
        customGeminiApiKey={customGeminiApiKey}
        savedOAuthCreds={ytOauthCreds}
        onSaveOAuthCreds={(creds) => {
          setYtOauthCreds(creds);
          saveHwidApiVault(licenseInfo.hwid, { ytOauthCreds: creds });
        }}
        onClearOAuthCreds={() => {
          setYtOauthCreds(null);
          saveHwidApiVault(licenseInfo.hwid, { ytOauthCreds: null });
        }}
      />

      {/* Settings Modal (Theme, HWID-Encrypted API Keys) */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        currentTheme={theme}
        onChangeTheme={setTheme}
        hwid={licenseInfo.hwid}
        vaultEncryptionInfo={vaultEncryptionInfo}
        groqApiKey={lyricsConfig.groqApiKey}
        onUpdateGroqApiKey={(key) => {
          setLyricsConfig((prev) => ({ ...prev, groqApiKey: key }));
          saveHwidApiVault(licenseInfo.hwid, { groqApiKey: key });
        }}
        customGeminiApiKey={customGeminiApiKey}
        onUpdateCustomGeminiApiKey={(key) => {
          setCustomGeminiApiKey(key);
          saveHwidApiVault(licenseInfo.hwid, { customGeminiApiKey: key });
        }}
        openRouterApiKey={openRouterApiKey}
        onUpdateOpenRouterApiKey={(key) => {
          setOpenRouterApiKey(key);
          saveHwidApiVault(licenseInfo.hwid, { openRouterApiKey: key });
        }}
        openRouterModel={openRouterModel}
        onUpdateOpenRouterModel={(model) => {
          setOpenRouterModel(model);
          saveHwidApiVault(licenseInfo.hwid, { openRouterModel: model });
        }}
        youtubeApiKey={youtubeApiKey}
        onUpdateYoutubeApiKey={(key) => {
          setYoutubeApiKey(key);
          saveHwidApiVault(licenseInfo.hwid, { youtubeApiKey: key });
        }}
        youtubeCookie={youtubeCookie}
        onUpdateYoutubeCookie={(cookie) => {
          setYoutubeCookie(cookie);
          saveHwidApiVault(licenseInfo.hwid, { youtubeCookie: cookie });
        }}
        kieAiApiKey={kieAiApiKey}
        onUpdateKieAiApiKey={(key) => {
          setKieAiApiKey(key);
          saveHwidApiVault(licenseInfo.hwid, { kieAiApiKey: key });
        }}
      />

      {/* Quick Multi-API Key Modal (Triggered directly from Riset YT, Auto Lirik, Buat Lagu — Auto-Synced to Settings & HWID Vault) */}
      <ApiKeyQuickAddModal
        isOpen={Boolean(quickApiModal)}
        onClose={() => setQuickApiModal(null)}
        title={quickApiModal?.title || 'Tambahkan API Key'}
        subtitle={quickApiModal?.subtitle}
        providers={quickApiModal?.providers || ['openrouter']}
        kieAiApiKey={kieAiApiKey}
        openRouterApiKey={openRouterApiKey}
        openRouterModel={openRouterModel}
        youtubeApiKey={youtubeApiKey}
        groqApiKey={lyricsConfig.groqApiKey}
        customGeminiApiKey={customGeminiApiKey}
        onSaveKeys={(updates) => {
          const vaultPatch: Record<string, string> = {};
          if (typeof updates.kieAiApiKey === 'string') {
            setKieAiApiKey(updates.kieAiApiKey);
            vaultPatch.kieAiApiKey = updates.kieAiApiKey;
          }
          if (typeof updates.openRouterApiKey === 'string') {
            setOpenRouterApiKey(updates.openRouterApiKey);
            vaultPatch.openRouterApiKey = updates.openRouterApiKey;
          }
          if (typeof updates.openRouterModel === 'string') {
            const norm = normalizeOpenRouterModel(updates.openRouterModel);
            setOpenRouterModel(norm);
            vaultPatch.openRouterModel = norm;
          }
          if (typeof updates.youtubeApiKey === 'string') {
            setYoutubeApiKey(updates.youtubeApiKey);
            vaultPatch.youtubeApiKey = updates.youtubeApiKey;
          }
          if (typeof updates.groqApiKey === 'string') {
            setLyricsConfig((prev) => ({ ...prev, groqApiKey: updates.groqApiKey! }));
            vaultPatch.groqApiKey = updates.groqApiKey;
          }
          if (typeof updates.customGeminiApiKey === 'string') {
            setCustomGeminiApiKey(updates.customGeminiApiKey);
            vaultPatch.customGeminiApiKey = updates.customGeminiApiKey;
          }
          if (Object.keys(vaultPatch).length > 0) {
            saveHwidApiVault(licenseInfo.hwid, vaultPatch);
          }
        }}
        onOpenFullSettings={() => {
          setQuickApiModal(null);
          setIsSettingsOpen(true);
        }}
      />

      {/* License & HWID Security Modal (Clean Buyer View) */}
      <LicenseModal
        isOpen={isLicenseOpen}
        onClose={() => setIsLicenseOpen(false)}
        licenseInfo={licenseInfo}
        onUpdateLicense={setLicenseInfo}
      />

      {/* PC Hardware & Minimum Specifications Checker Modal */}
      <SystemSpecsModal
        isOpen={isSpecsOpen}
        onClose={() => setIsSpecsOpen(false)}
        onSpecsEvaluated={setSpecsPassed}
      />

      {/* Non-Dismissible Mandatory Activation / Expired License Lock Overlay */}
      {(!licenseInfo.isActivated || licenseInfo.isExpired) && (
        <div className="fixed inset-0 z-[90] bg-neutral-950/95 backdrop-blur-xl flex items-center justify-center p-4 select-none">
          <div
            className={`w-full max-w-lg bg-neutral-900 border ${
              licenseInfo.isExpired ? 'border-red-500/40 shadow-red-950/50' : 'border-amber-500/40 shadow-amber-950/40'
            } rounded-2xl shadow-2xl overflow-hidden flex flex-col`}
          >
            <div
              className={`px-6 py-5 bg-gradient-to-r ${
                licenseInfo.isExpired
                  ? 'from-red-950/60 via-neutral-900 to-neutral-900 border-b border-red-500/20'
                  : 'from-amber-950/50 via-neutral-900 to-neutral-900 border-b border-amber-500/20'
              } flex items-center justify-between gap-4`}
            >
              <div className="flex items-center gap-3">
                <div
                  title="Loopizz Pro Studio"
                  className={`w-11 h-11 rounded-xl ${
                    licenseInfo.isExpired
                      ? 'bg-gradient-to-br from-red-500/25 to-amber-500/20 border-red-500/40 text-red-400'
                      : 'bg-gradient-to-br from-sky-500/20 to-amber-500/20 border-amber-500/40 text-amber-300'
                  } border flex items-center justify-center shrink-0 overflow-hidden`}
                >
                  {licenseInfo.isExpired ? (
                    <Lock className="w-5 h-5" />
                  ) : (
                    <img
                      src="/assets/aistudio/Logo__L__Biru_dengan_Ikon_Loop_Video_61ce2235.png"
                      alt="Loopizz Pro"
                      className="w-full h-full object-cover pointer-events-none"
                    />
                  )}
                </div>
                <div>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider ${
                      licenseInfo.isExpired ? 'text-red-400' : 'text-amber-400'
                    }`}
                  >
                    {licenseInfo.isExpired ? (
                      <>
                        <Clock className="w-3 h-3" /> Masa Aktif Lisensi Berakhir
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-3 h-3" /> Aktivasi Lisensi Pertama Diperlukan
                      </>
                    )}
                  </span>
                  <h2 className="text-lg font-extrabold text-white tracking-tight">
                    {licenseInfo.isExpired ? 'Aplikasi Loopizz Pro Dikunci' : 'Aktivasi Loopizz Pro'}
                  </h2>
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg font-mono text-[10px] font-bold shrink-0 border ${
                  licenseInfo.isExpired
                    ? 'bg-red-500/15 border-red-500/30 text-red-300'
                    : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                }`}
              >
                {licenseInfo.isExpired ? 'PAKET HABIS' : 'WAJIB LISENSI'}
              </span>
            </div>

            <div className="p-6 flex flex-col gap-4 text-xs">
              {licenseInfo.isExpired ? (
                <div className="p-3.5 bg-red-500/10 border border-red-500/25 rounded-xl text-neutral-200 leading-relaxed">
                  Durasi paket ({getLicenseTierLabel(licenseInfo.tier)}) untuk Hardware ID ini telah berakhir sehingga aplikasi terkunci otomatis. Masukkan{' '}
                  <strong>Email &amp; Kunci Lisensi Baru / Lifetime</strong> untuk membuka kembali aplikasi.
                </div>
              ) : licenseInfo.released ? (
                <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-neutral-200 leading-relaxed">
                  Lisensi sebelumnya pada Hardware ID ini telah dilepas oleh penjual. Silakan masukkan{' '}
                  <strong>Email &amp; Kunci Lisensi Baru</strong> yang aktif untuk komputer ini.
                </div>
              ) : (
                <div className="p-3.5 bg-sky-500/10 border border-sky-500/25 rounded-xl text-neutral-200 leading-relaxed">
                  Selamat datang di <strong>Loopizz Pro</strong>. Untuk penggunaan pertama kali di komputer ini, salin{' '}
                  <strong>Hardware ID (HWID)</strong> di bawah lalu kirim ke penjual untuk mendapatkan{' '}
                  <strong>Kunci Lisensi</strong> (1 Jam / 6 Jam / 1 Hari / 3 Hari / 1 Minggu / 1 Bulan / Lifetime).
                </div>
              )}

              {/* Hardware ID Copy Box */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-semibold text-neutral-300">
                  Hardware ID (HWID) Komputer Anda:
                </label>
                <div className="flex items-center gap-2">
                  <div className="flex-1 px-3 py-2.5 bg-neutral-950 border border-neutral-700 rounded-xl font-mono text-xs text-amber-300 font-bold tracking-wider select-all">
                    {licenseInfo.hwid}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyLockHwid}
                    className="px-3.5 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 rounded-xl font-semibold flex items-center gap-1.5 border border-neutral-700 transition-colors shrink-0"
                  >
                    {lockCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin HWID</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Mandatory Buyer Email & License Key Form */}
              <form onSubmit={handleUnlockWithLifetimeKey} className="flex flex-col gap-2.5 pt-1">
                <label className="text-[11px] font-semibold text-neutral-300 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Email Pembeli:</span>
                </label>
                <input
                  type="email"
                  value={lockEmailInput}
                  onChange={(e) => setLockEmailInput(e.target.value)}
                  placeholder="namaemail@gmail.com"
                  className="w-full px-3.5 py-2.5 bg-neutral-950 border border-neutral-700 rounded-xl text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-amber-500"
                />

                <label className="text-[11px] font-semibold text-neutral-300 flex items-center gap-1.5 mt-1">
                  <Key className="w-3.5 h-3.5 text-amber-400" />
                  <span>Masukkan Kunci Lisensi Resmi:</span>
                </label>
                <input
                  type="text"
                  value={lockKeyInput}
                  onChange={(e) => setLockKeyInput(e.target.value.toUpperCase())}
                  placeholder="LPZ-TRIAL24H-XXXX-XXXX-XXXXXX atau LPZ-PRO-..."
                  className="w-full px-3.5 py-2.5 bg-neutral-950 border border-neutral-700 rounded-xl font-mono text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-amber-500"
                />
                {lockError && (
                  <div className="p-2.5 bg-red-500/15 border border-red-500/30 rounded-xl text-red-300 text-[11px] flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <span>{lockError}</span>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={isUnlocking}
                  className="w-full py-3 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 text-neutral-950 font-extrabold text-xs rounded-xl transition-all shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 mt-1"
                >
                  <Key className="w-4 h-4" />
                  <span>
                    {isUnlocking
                      ? 'Memverifikasi Lisensi...'
                      : licenseInfo.isExpired
                      ? 'Buka Aplikasi (Aktifkan Kunci Lisensi Baru)'
                      : 'Aktifkan Lisensi & Masuk Aplikasi'}
                  </span>
                </button>
              </form>

              <p className="text-[10px] text-neutral-500 text-center">
                Setiap perangkat terikat unik ke 1 Hardware ID (HWID). Hubungi penjual resmi untuk pembelian atau perpanjangan lisensi.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* In-App Confirmation Modal: New Looping Video Project */}
      {showNewProjectConfirm && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 bg-neutral-950/60">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-amber-500/15 text-amber-400">
                  <FilePlus2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Buat Project Baru?</h3>
                  <p className="text-[11px] text-neutral-400">Reset Workspace untuk project looping video baru</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowNewProjectConfirm(false)}
                className="p-1 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex flex-col gap-3 text-xs text-neutral-300 leading-relaxed">
              <p>
                Media video/gambar, intro, daftar audio, teks, logo, dan efek pada Workspace saat ini akan dibersihkan untuk memulai project looping video yang baru.
              </p>
              <p className="text-[11px] text-neutral-400 bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2">
                Lisensi, API Key, folder output, daftar Smart Metadata, riwayat Download, dan hasil Riset YT Anda tetap aman dan tidak akan terhapus.
              </p>
              {isBackgroundRendering && (
                <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
                  Catatan: Proses render latar belakang ({backgroundRenderProgress}%) tetap berjalan hingga selesai tanpa terganggu.
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-neutral-800 bg-neutral-950/40">
              <button
                type="button"
                onClick={() => setShowNewProjectConfirm(false)}
                className="px-3.5 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={executeResetWorkspaceProject}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-bold transition-colors"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Ya, Buat Project Baru</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
