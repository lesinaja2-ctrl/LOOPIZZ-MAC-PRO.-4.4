import React, { useState, useEffect, useRef } from 'react';
import { openLocalFolder } from '../utils/openFolder';
import { downloadAuthenticatedMedia } from '../utils/authenticatedDownload';
import {
  Play,
  Copy,
  Check,
  Terminal,
  Folder,
  Clock,
  Cpu,
  Download,
  AlertCircle,
  CheckCircle2,
  Database,
  Square,
  ChevronDown,
  ChevronUp,
  Zap,
  ExternalLink,
  Save,
  AlertTriangle,
  Timer,
  FolderOpen,
  X,
  Radio,
  Film,
  RefreshCw
} from 'lucide-react';
import {
  RenderConfig,
  MediaItem,
  IntroMediaItem,
  IntroAudioStartMode,
  AudioTrack,
  SoundFxItem,
  SpectrumConfig,
  TextOverlay,
  LogoOverlayConfig,
  VideoEffectsConfig,
  TimestampConfig,
  AudioMasteringConfig,
  SmartMetadataItem,
  MurotalWorkspaceConfig,
  MurotalRenderHistoryItem
} from '../types';
import { generateFFmpegCommand, FFmpegScriptOutput } from '../utils/ffmpegGenerator';
import { computeTrackTimestamps, formatSecondsToTime } from '../utils/timeFormat';
import { computeMurotalSubtitleBandRegion, renderMurotalCueRegionToPngDataUrl } from '../utils/murotalCanvas';

interface RenderPanelProps {
  renderConfig: RenderConfig;
  onUpdateRenderConfig: (updated: Partial<RenderConfig>) => void;
  mediaItems: MediaItem[];
  introMedia?: IntroMediaItem | null;
  audioStartMode?: IntroAudioStartMode;
  sfxStartMode?: IntroAudioStartMode;
  audioTracks: AudioTrack[];
  soundFxList: SoundFxItem[];
  spectrumConfig: SpectrumConfig;
  textOverlays: TextOverlay[];
  logoConfig?: LogoOverlayConfig;
  timestampConfig?: TimestampConfig;
  masteringConfig?: AudioMasteringConfig;
  effectsConfig: VideoEffectsConfig;
  murotalConfig?: MurotalWorkspaceConfig;
  onChangeMurotalSubtitleMode?: (mode: 'hardsub' | 'softsub') => void;
  onAddMurotalRenderHistory?: (item: MurotalRenderHistoryItem) => void;
  metadataList?: SmartMetadataItem[];
  injectMetadata?: boolean;
  onMarkMetadataUsed?: (id: string) => void;
  onBeforeRenderStart?: () => void;
  onRenderStateChange?: (isRendering: boolean, progress: number) => void;
  onNavigateToYouTube: () => void;
}

export const RenderPanel: React.FC<RenderPanelProps> = ({
  renderConfig,
  onUpdateRenderConfig,
  mediaItems,
  introMedia = null,
  audioStartMode = 'from_start',
  sfxStartMode = 'from_start',
  audioTracks,
  soundFxList,
  spectrumConfig,
  textOverlays,
  logoConfig,
  timestampConfig,
  masteringConfig,
  effectsConfig,
  murotalConfig,
  onChangeMurotalSubtitleMode,
  onAddMurotalRenderHistory,
  metadataList = [],
  injectMetadata = false,
  onMarkMetadataUsed,
  onBeforeRenderStart,
  onRenderStateChange,
  onNavigateToYouTube,
}) => {
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [isRendering, setIsRendering] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [renderProgress, setRenderProgress] = useState(0);
  const [renderSpeed, setRenderSpeed] = useState('-');
  const [renderError, setRenderError] = useState<string | null>(null);
  const [completedOutputPath, setCompletedOutputPath] = useState<string | null>(null);
  const [completedJobId, setCompletedJobId] = useState<string | null>(null);
  const [completedFileSizeMB, setCompletedFileSizeMB] = useState<string | null>(null);
  const [isPickingSavePath, setIsPickingSavePath] = useState(false);
  const [showAdvancedCli, setShowAdvancedCli] = useState(false);
  const [saveDialogHint, setSaveDialogHint] = useState<string | null>(null);
  const [iframeBlockedNotice, setIframeBlockedNotice] = useState(false);
  const [renderLogs, setRenderLogs] = useState<string[]>([
    '[INIT] Loopizz Pro Direct FFmpeg Engine siap.',
    '[MODE] Stream Copy (-c:v copy) diprioritaskan untuk kecepatan maksimal tanpa penurunan kualitas.'
  ]);
  const [isRenderComplete, setIsRenderComplete] = useState(false);
  const [elapsedRenderMs, setElapsedRenderMs] = useState(0);
  const [completedElapsedMs, setCompletedElapsedMs] = useState(0);
  const [showCompletePopup, setShowCompletePopup] = useState(false);
  const [folderOpenNotice, setFolderOpenNotice] = useState<string | null>(null);
  const [isDownloadingOutput, setIsDownloadingOutput] = useState(false);
  const [downloadProgressText, setDownloadProgressText] = useState<string | null>(null);
  const [completedHasSoftsubSrt, setCompletedHasSoftsubSrt] = useState(false);

  const [systemFfmpeg, setSystemFfmpeg] = useState<{
    checked: boolean;
    installed: boolean;
    isBundled?: boolean;
    version?: string;
    defaultExportFolder?: string;
    platform?: string;
    isDesktopNative?: boolean;
  }>({
    checked: false,
    installed: false,
    isDesktopNative: Boolean((window as any).loopizzDesktop?.isElectron),
  });
  const [isRecheckingFfmpeg, setIsRecheckingFfmpeg] = useState(false);

  const [hwProfile, setHwProfile] = useState<{ cpuThreads: number; hasOptimalGpu: boolean }>({
    cpuThreads: 6,
    hasOptimalGpu: false,
  });

  const logContainerRef = useRef<HTMLDivElement | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const renderStartTimeRef = useRef<number | null>(null);
  const browserSaveHandleRef = useRef<any>(null);
  const browserDirHandleRef = useRef<any>(null);

  const fetchFfmpegStatusOnce = async (): Promise<{
    installed: boolean;
    isBundled?: boolean;
    version?: string;
    defaultExportFolder?: string;
    platform?: string;
    isDesktopNative?: boolean;
  }> => {
    const res = await fetch('/api/ffmpeg/check', { cache: 'no-store' });
    const data = await res.json();
    const nextState = {
      checked: true,
      installed: Boolean(data.installed),
      isBundled: Boolean(data.isBundled),
      version: data.version,
      defaultExportFolder: data.defaultExportFolder,
      platform: data.platform,
      isDesktopNative: Boolean((window as any).loopizzDesktop?.isElectron || data.isDesktopNative),
    };
    setSystemFfmpeg(nextState);
    if (!renderConfig.outputFolder && data.defaultExportFolder) {
      onUpdateRenderConfig({ outputFolder: data.defaultExportFolder });
    }
    return nextState;
  };

  const handleManualRecheckFfmpeg = async () => {
    setIsRecheckingFfmpeg(true);
    setRenderError(null);
    try {
      const st = await fetchFfmpegStatusOnce();
      if (st.installed) {
        setRenderLogs((prev) => [
          ...prev,
          `[FFMPEG READY] Terdeteksi (${st.isBundled ? 'Engine Bawaan Loopizz' : 'FFmpeg Sistem'}): ${st.version || 'siap'}`,
        ]);
      } else {
        setRenderLogs((prev) => [
          ...prev,
          `[WARNING] FFmpeg masih belum merespons. Pastikan antivirus/Windows Defender tidak memblokir file ffmpeg bawaan aplikasi.`,
        ]);
      }
    } catch {
      setSystemFfmpeg((prev) => ({ ...prev, checked: true, installed: false }));
    } finally {
      setIsRecheckingFfmpeg(false);
    }
  };

  // Check native/bundled FFmpeg installation with automatic startup retry (prevents cold-boot/Defender timeout false warnings)
  useEffect(() => {
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const probeFfmpeg = async (attempt = 0) => {
      try {
        const st = await fetchFfmpegStatusOnce();
        if (cancelled) return;
        if (st.installed) {
          setRenderLogs((prev) => [
            ...prev,
            `[FFMPEG READY] Terdeteksi (${st.isBundled ? 'Engine Bawaan Loopizz' : 'FFmpeg Sistem'}): ${st.version}`,
            `[INFO] Klik "Mulai Render Video Sekarang" untuk merender langsung di aplikasi.`
          ]);
        } else if (attempt < 3) {
          retryTimer = setTimeout(() => {
            if (!cancelled) probeFfmpeg(attempt + 1);
          }, 1500);
        } else {
          setRenderLogs((prev) => [
            ...prev,
            `[WARNING] Engine FFmpeg bawaan belum merespons. Klik tombol "Cek Ulang" atau pastikan antivirus tidak memblokir FFmpeg.`
          ]);
        }
      } catch {
        if (cancelled) return;
        if (attempt < 3) {
          retryTimer = setTimeout(() => {
            if (!cancelled) probeFfmpeg(attempt + 1);
          }, 1500);
        } else {
          setSystemFfmpeg({ checked: true, installed: false });
        }
      }
    };

    probeFfmpeg(0);

    fetch('/api/system/specs')
      .then((res) => res.json())
      .then((specData) => {
        if (cancelled) return;
        if (specData?.success && Array.isArray(specData.checks)) {
          const cpuCheck = specData.checks.find((c: any) => c.id === 'cpu');
          const gpuCheck = specData.checks.find((c: any) => c.id === 'gpu');
          const threadMatch = String(cpuCheck?.detected || '').match(/(\d+)\s*Thread/i);
          const threads = threadMatch ? Math.max(2, parseInt(threadMatch[1], 10)) : 6;
          setHwProfile({
            cpuThreads: threads,
            hasOptimalGpu: Boolean(gpuCheck?.isOptimalGpu),
          });
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
    };
  }, []);

  // Compute next available metadata for injection
  const nextMetadata = injectMetadata ? metadataList.find((m) => !m.isUsed) : null;

  // Compute FFmpeg Script (for preview / optional CLI export)
  const timestamps = computeTrackTimestamps(audioTracks);
  const baseFfmpegData: FFmpegScriptOutput = generateFFmpegCommand(
    mediaItems,
    audioTracks,
    soundFxList,
    spectrumConfig,
    textOverlays,
    effectsConfig,
    renderConfig,
    timestamps,
    introMedia,
    audioStartMode,
    murotalConfig
  );

  let finalCommand = baseFfmpegData.command;
  if (nextMetadata) {
    const metaFlags = [
      `-metadata title="${nextMetadata.title.replace(/"/g, '\\"')}"`,
      `-metadata artist="${nextMetadata.artist.replace(/"/g, '\\"')}"`,
      `-metadata album="${nextMetadata.album.replace(/"/g, '\\"')}"`,
      `-metadata genre="${nextMetadata.genre.replace(/"/g, '\\"')}"`,
      `-metadata date="${nextMetadata.date}"`,
      `-metadata copyright="${nextMetadata.copyright.replace(/"/g, '\\"')}"`,
      `-metadata ISRC="${nextMetadata.isrcCode || 'US-LPZ-26-00001'}"`,
      `-metadata make="${(nextMetadata.cameraMake || 'Sony').replace(/"/g, '\\"')}"`,
      `-metadata model="${(nextMetadata.cameraModel || 'FX3 Cinema Line').replace(/"/g, '\\"')}"`,
      `-metadata location="${(nextMetadata.gpsCoordinates || '+35.0167+135.6713+042.000/').replace(/"/g, '\\"')}"`,
      `-metadata language="${nextMetadata.language || 'ind'}"`,
    ].join(' ');

    const parts = finalCommand.trim().split(' ');
    const lastParam = parts.pop();
    finalCommand = `${parts.join(' ')} ${metaFlags} ${lastParam}`;
  }

  const ffmpegData: FFmpegScriptOutput = {
    ...baseFfmpegData,
    command: finalCommand,
  };

  // Auto scroll logs
  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [renderLogs]);

  // Sync background rendering status up to App / TopBar
  useEffect(() => {
    onRenderStateChange?.(isRendering, renderProgress);
  }, [isRendering, renderProgress, onRenderStateChange]);

  const isDesktopEnvironment =
    Boolean((window as any).loopizzDesktop?.isElectron) || Boolean(systemFfmpeg.isDesktopNative);

  // Open Local Computer File Explorer Folder Picker -> user selects destination folder
  const handleSaveDestinationDialog = async () => {
    setRenderError(null);
    setSaveDialogHint(null);
    setIframeBlockedNotice(false);

    const desktopApi = (window as any).loopizzDesktop;
    if (desktopApi && typeof desktopApi.selectFolderDialog === 'function') {
      setIsPickingSavePath(true);
      try {
        const data = await desktopApi.selectFolderDialog({
          currentFolder: renderConfig.outputFolder,
          purpose: 'video',
        });
        if (data?.success && data.folderPath) {
          onUpdateRenderConfig({
            outputFolder: data.folderPath,
          });
          setSaveDialogHint(`Folder lokasi simpan dipilih: ${data.folderPath}`);
        } else if (!data?.canceled && data?.error) {
          setRenderError(`Gagal membuka Explorer Pilih Folder: ${data.error}`);
        }
      } catch (err: any) {
        setRenderError(`Gagal membuka Explorer: ${err.message}`);
      } finally {
        setIsPickingSavePath(false);
      }
      return;
    }

    if (isDesktopEnvironment) {
      setIsPickingSavePath(true);
      try {
        const res = await fetch('/api/system/select-folder-dialog', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            currentFolder: renderConfig.outputFolder,
            purpose: 'video',
          }),
        });
        const data = await res.json();
        if (data.success && data.folderPath) {
          onUpdateRenderConfig({
            outputFolder: data.folderPath,
          });
          setSaveDialogHint(`Folder lokasi simpan dipilih: ${data.folderPath}`);
          setIsPickingSavePath(false);
          return;
        }
        if (!data.headless) {
          if (!data.canceled && data.error) {
            setRenderError(`Gagal membuka Explorer Pilih Folder: ${data.error}`);
          }
          setIsPickingSavePath(false);
          return;
        }
      } catch (err: any) {
        setRenderError(`Gagal membuka Explorer: ${err.message}`);
        setIsPickingSavePath(false);
        return;
      }
      setIsPickingSavePath(false);
    }

    // Cloud / Web Browser -> open native OS File Explorer Folder Picker
    if (typeof (window as any).showDirectoryPicker === 'function') {
      setIsPickingSavePath(true);
      try {
        const dirHandle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
        if (dirHandle?.name) {
          browserDirHandleRef.current = dirHandle;
          browserSaveHandleRef.current = null;
          onUpdateRenderConfig({
            outputFolder: dirHandle.name,
          });
          setSaveDialogHint(`Folder Explorer dipilih: ${dirHandle.name}`);
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          return;
        }
        if (err?.name === 'SecurityError' || err?.name === 'NotAllowedError') {
          setIframeBlockedNotice(true);
        } else {
          setRenderError(err?.message || 'Gagal membuka File Explorer Pilih Folder.');
        }
      } finally {
        setIsPickingSavePath(false);
      }
      return;
    }

    if (typeof (window as any).showSaveFilePicker === 'function') {
      setIsPickingSavePath(true);
      try {
        const ext = renderConfig.containerFormat || 'mp4';
        const base = (renderConfig.outputFilename || 'Loopizz_Pro_Output').replace(/\.[a-z0-9]+$/i, '');
        const handle = await (window as any).showSaveFilePicker({
          suggestedName: `${base}.${ext}`,
          types: [
            {
              description: 'Video Output File',
              accept: {
                'video/mp4': ['.mp4'],
                'video/x-matroska': ['.mkv'],
                'video/webm': ['.webm'],
                'video/quicktime': ['.mov'],
              },
            },
          ],
        });
        if (handle?.name) {
          browserSaveHandleRef.current = handle;
          browserDirHandleRef.current = null;
          const dotIdx = handle.name.lastIndexOf('.');
          const pickedBase = dotIdx > 0 ? handle.name.slice(0, dotIdx) : handle.name;
          const pickedExt = dotIdx > 0 ? handle.name.slice(dotIdx + 1).toLowerCase() : ext;
          const validExt = ['mp4', 'mkv', 'webm', 'mov'].includes(pickedExt) ? pickedExt : ext;
          onUpdateRenderConfig({
            outputFilename: pickedBase,
            containerFormat: validExt as any,
          });
          setSaveDialogHint(`File tujuan di Explorer komputer dipilih: ${handle.name}`);
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          return;
        }
        if (err?.name === 'SecurityError' || err?.name === 'NotAllowedError') {
          setIframeBlockedNotice(true);
        } else {
          setRenderError(err?.message || 'Gagal membuka dialog Explorer.');
        }
      } finally {
        setIsPickingSavePath(false);
      }
    } else {
      setIframeBlockedNotice(true);
    }
  };

  const handleSaveRenderedToBrowserHandle = async () => {
    if (!completedJobId || isDownloadingOutput) return;
    const ext = renderConfig.containerFormat || 'mp4';
    const fileName = `${renderConfig.outputFilename || 'Loopizz_Pro_Output'}.${ext}`;
    setIsDownloadingOutput(true);
    setRenderError(null);
    setDownloadProgressText('Menyiapkan unduhan video...');
    try {
      const result = await downloadAuthenticatedMedia(
        `/api/ffmpeg/download/${completedJobId}`,
        fileName,
        {
          dirHandle: browserDirHandleRef.current,
          fileHandle: browserSaveHandleRef.current,
          onProgress: (pct, loaded, total) => {
            const loadedMb = (loaded / (1024 * 1024)).toFixed(1);
            const totalMb = (total / (1024 * 1024)).toFixed(1);
            setDownloadProgressText(`Mengunduh ${pct}% (${loadedMb} / ${totalMb} MB)...`);
          },
        }
      );
      const sizeMb = (result.totalBytes / (1024 * 1024)).toFixed(2);
      const msg =
        result.savedVia === 'dirHandle'
          ? `Video (${sizeMb} MB) berhasil disimpan ke folder "${browserDirHandleRef.current?.name}/${result.fileName}"!`
          : `Video (${sizeMb} MB) berhasil diunduh ke PC Anda sebagai "${result.fileName}"!`;
      setSaveDialogHint(msg);
      setFolderOpenNotice(msg);
    } catch (err: any) {
      const errMsg = err?.message || 'Gagal mengunduh file video dari server.';
      setRenderError(errMsg);
      setFolderOpenNotice(`Error: ${errMsg}`);
    } finally {
      setIsDownloadingOutput(false);
      setDownloadProgressText(null);
    }
  };

  const handleSaveSoftsubSrt = async () => {
    if (!completedJobId || isDownloadingOutput) return;
    const fileName = `${renderConfig.outputFilename || 'Loopizz_Pro_Output'}.srt`;
    try {
      const result = await downloadAuthenticatedMedia(
        `/api/ffmpeg/download-srt/${completedJobId}`,
        fileName,
        { dirHandle: browserDirHandleRef.current }
      );
      setFolderOpenNotice(`Subtitle "${result.fileName}" berhasil diunduh!`);
    } catch (err: any) {
      setFolderOpenNotice(`Subtitle .srt belum tersedia: ${err?.message || 'tidak ditemukan'}`);
    }
  };

  const formatRealTimeDuration = (ms: number): string => {
    const safeMs = Math.max(0, ms);
    if (safeMs < 60000) {
      return `${(safeMs / 1000).toFixed(1)} detik`;
    }
    const totalSec = Math.floor(safeMs / 1000);
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (hrs > 0) {
      return `${hrs} jam ${mins} menit ${secs} detik`;
    }
    return `${mins} menit ${secs} detik`;
  };

  const formatEstimatedRange = (minSec: number, maxSec: number): string => {
    const fmt = (sec: number) => {
      if (sec < 60) return `${Math.max(1, Math.round(sec))} detik`;
      if (sec < 3600) {
        const m = Math.round(sec / 60);
        return `${m} menit`;
      }
      const h = Math.floor(sec / 3600);
      const m = Math.round((sec % 3600) / 60);
      return m > 0 ? `${h} jam ${m} menit` : `${h} jam`;
    };
    const a = fmt(minSec);
    const b = fmt(maxSec);
    return a === b ? `~${a}` : `~${a} – ${b}`;
  };

  const handleOpenOutputFolder = async () => {
    let targetDir = renderConfig.outputFolder || systemFfmpeg.defaultExportFolder;
    if (completedOutputPath) {
      const lastSlash = Math.max(completedOutputPath.lastIndexOf('\\'), completedOutputPath.lastIndexOf('/'));
      if (lastSlash > 0) {
        targetDir = completedOutputPath.slice(0, lastSlash);
      }
    }
    if (!targetDir && !completedOutputPath) return;
    const data = await openLocalFolder(targetDir, completedOutputPath || undefined);
    if (data.success) {
      setFolderOpenNotice(`Folder output dibuka: ${targetDir}`);
    } else {
      setFolderOpenNotice(data.error || `Lokasi output: ${targetDir}`);
    }
  };

  // Stage browser File blobs to server temp folder ONLY if localPath is missing (e.g. non-Electron browser)
  const stageFileIfNeeded = async (file?: File, existingPath?: string, name?: string): Promise<string | undefined> => {
    if (existingPath && !existingPath.startsWith('virtual://')) return existingPath;
    if (!file) return undefined;

    const resp = await fetch('/api/ffmpeg/stage-file', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'x-filename': encodeURIComponent(file.name || name || 'media.bin'),
      },
      body: file,
    });
    const data = await resp.json();
    if (data.success && data.localPath) {
      return data.localPath;
    }
    return undefined;
  };

  // Direct In-App Render Execution via FFmpeg
  const handleStartRender = async () => {
    setRenderError(null);

    if (mediaItems.length === 0) {
      setRenderError('Tambahkan minimal 1 Video atau Gambar terlebih dahulu di Studio Workspace!');
      return;
    }

    if (!systemFfmpeg.installed) {
      // Live re-check before blocking — prevents false negatives when FFmpeg finished warming up
      try {
        const freshCheck = await fetchFfmpegStatusOnce();
        if (!freshCheck.installed) {
          setRenderError('Engine FFmpeg bawaan belum merespons. Pastikan antivirus/Windows Defender tidak memblokir FFmpeg, lalu klik "Cek Ulang".');
          return;
        }
      } catch {
        setRenderError('Engine FFmpeg bawaan belum merespons. Klik "Cek Ulang" atau restart aplikasi.');
        return;
      }
    }

    // Stop all active preview playback (video, music audio, sound FX) automatically when rendering starts
    onBeforeRenderStart?.();

    renderStartTimeRef.current = Date.now();
    setElapsedRenderMs(0);
    setCompletedElapsedMs(0);
    setShowCompletePopup(false);
    setFolderOpenNotice(null);
    if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
    elapsedTimerRef.current = setInterval(() => {
      if (renderStartTimeRef.current) {
        setElapsedRenderMs(Date.now() - renderStartTimeRef.current);
      }
    }, 250);

    setIsRendering(true);
    setRenderProgress(0);
    setRenderSpeed('-');
    setIsRenderComplete(false);
    setCompletedOutputPath(null);
    setCompletedJobId(null);
    setCompletedFileSizeMB(null);

    const targetSeconds = ffmpegData.estimatedDurationSec;
    setRenderLogs([
      `[PREPARE] Menyiapkan file media & audio untuk Direct FFmpeg Engine...`,
      `[TARGET] Durasi output: ${formatSecondsToTime(targetSeconds, true)} | Folder: ${renderConfig.outputFolder || systemFfmpeg.defaultExportFolder}`,
    ]);

    try {
      // 1. Ensure all media/intro/audio/active SFX have real disk paths
      const preparedIntro = introMedia
        ? {
            id: introMedia.id,
            name: introMedia.name,
            type: introMedia.type,
            isMuted: introMedia.isMuted,
            speed: introMedia.speed,
            duration: introMedia.duration,
            localPath: await stageFileIfNeeded(introMedia.file, introMedia.localPath, introMedia.name),
          }
        : null;

      const preparedMedia = await Promise.all(
        mediaItems.map(async (m) => ({
          id: m.id,
          name: m.name,
          type: m.type,
          isMuted: m.isMuted,
          volume: typeof m.volume === 'number' ? m.volume : 1.0,
          speed: m.speed,
          duration: m.duration,
          localPath: await stageFileIfNeeded(m.file, m.localPath, m.name),
        }))
      );

      const preparedAudio = await Promise.all(
        audioTracks.map(async (a) => ({
          id: a.id,
          name: a.name,
          volume: a.volume,
          isMuted: a.isMuted,
          duration: a.duration,
          trimStartSec: a.trimStartSec,
          trimEndSec: a.trimEndSec,
          fadeInSec: a.fadeInSec,
          fadeOutSec: a.fadeOutSec,
          speed: a.speed,
          pan: a.pan ?? 0,
          startOffsetSec: a.startOffsetSec ?? 0,
          lane: a.lane ?? 0,
          localPath: await stageFileIfNeeded(a.file, a.localPath, a.name),
        }))
      );

      const preparedSfx = await Promise.all(
        soundFxList
          .filter((s) => !s.isMuted && (s.localPath || s.file))
          .map(async (s) => ({
            id: s.id,
            name: s.name,
            volume: s.volume,
            isMuted: s.isMuted,
            duration: s.duration,
            trimStartSec: s.trimStartSec,
            trimEndSec: s.trimEndSec,
            fadeInSec: s.fadeInSec,
            fadeOutSec: s.fadeOutSec,
            speed: s.speed,
            pan: s.pan ?? 0,
            startOffsetSec: s.startOffsetSec ?? 0,
            lane: s.lane ?? 0,
            localPath: await stageFileIfNeeded(s.file, s.localPath, s.name),
          }))
      );

      const preparedLogo =
        logoConfig && logoConfig.enabled && (logoConfig.localPath || logoConfig.file)
          ? {
              enabled: true,
              name: logoConfig.name,
              x: logoConfig.x,
              y: logoConfig.y,
              widthPercent: logoConfig.widthPercent,
              opacity: logoConfig.opacity,
              aspectRatio: logoConfig.aspectRatio,
              localPath: await stageFileIfNeeded(logoConfig.file, logoConfig.localPath, logoConfig.name),
            }
          : null;

      const murotalSubActive = Boolean(murotalConfig?.subtitleEnabled && murotalConfig.cues.length > 0);
      const murotalSubMode: 'softsub' | 'hardsub' =
        murotalConfig?.subtitleMode === 'softsub' ? 'softsub' : 'hardsub';
      const murotalAudioActive = Boolean(
        murotalConfig?.styleConfig?.audioEffectEnabled &&
          murotalConfig.styleConfig.audioEffectPreset &&
          murotalConfig.styleConfig.audioEffectPreset !== 'original'
      );

      // For 1 static image in Hardsub mode (no spectrum/particles/beat-zoom/temporal filter), use PNG Still-Image Turbo Tile (-c:v copy)!
      // For all moving video backgrounds in Hardsub mode, use ASS Turbo Hardsub (zero PNG upload + Multi-Worker Stage 2)!
      const canCopyContainerNow = ['mp4', 'mkv', 'mov'].includes((renderConfig.containerFormat || 'mp4').toLowerCase());
      const hasAnyAudioNow =
        audioTracks.some((a) => !a.isMuted) ||
        soundFxList.some((s) => !s.isMuted) ||
        mediaItems.some((m) => m.type === 'video' && !m.isMuted && (m.volume ?? 1) > 0);
      const useStillImagePngTile =
        murotalSubActive &&
        murotalSubMode === 'hardsub' &&
        !introMedia &&
        mediaItems.length === 1 &&
        mediaItems[0]?.type === 'image' &&
        renderConfig.compressionMode !== 'cbr' &&
        renderConfig.compressionMode !== 'hevc_ultra' &&
        canCopyContainerNow &&
        !(spectrumConfig?.enabled && hasAnyAudioNow) &&
        !(effectsConfig?.particleType && effectsConfig.particleType !== 'none') &&
        !effectsConfig?.beatReactiveZoom &&
        effectsConfig?.filterStyle !== 'film_grain' &&
        effectsConfig?.filterStyle !== 'vhs_glitch';

      let preparedMurotal: Record<string, any> | null = null;
      if (murotalSubActive && murotalConfig && murotalSubMode === 'softsub') {
        setRenderLogs((prev) => [
          ...prev,
          `[MUROTAL SOFTSUB] Menyiapkan ${murotalConfig.cues.length} cue subtitle sinkron audio (Softsub ditanam + file .srt · Hybrid Stream Copy)...`,
        ]);
        preparedMurotal = {
          subtitleEnabled: true,
          subtitleMode: 'softsub',
          surahLabel: murotalConfig.surahLabel,
          styleConfig: murotalConfig.styleConfig,
          cues: murotalConfig.cues.map((c, idx) => ({
            index: idx,
            label: c.label,
            startSec: c.startSec,
            endSec: c.endSec,
            arabic: c.arabic,
            translation: c.translation,
          })),
        };
      } else if (murotalSubActive && murotalConfig && !useStillImagePngTile) {
        setRenderLogs((prev) => [
          ...prev,
          `[MUROTAL HARDSUB ASS TURBO] Menyiapkan ${murotalConfig.cues.length} cue subtitle permanen nempel di video via libass + Multi-Worker HD (tanpa render PNG)...`,
        ]);
        preparedMurotal = {
          subtitleEnabled: true,
          subtitleMode: 'hardsub',
          surahLabel: murotalConfig.surahLabel,
          styleConfig: murotalConfig.styleConfig,
          cues: murotalConfig.cues.map((c, idx) => ({
            index: idx,
            label: c.label,
            startSec: c.startSec,
            endSec: c.endSec,
            arabic: c.arabic,
            translation: c.translation,
          })),
        };
      } else if (murotalSubActive && murotalConfig) {
        if ((document as any).fonts?.ready) {
          try {
            await (document as any).fonts.ready;
          } catch {}
        }
        const resMap: Record<string, { w: number; h: number }> = {
          '1080p': { w: 1920, h: 1080 },
          '4k': { w: 3840, h: 2160 },
          '720p': { w: 1280, h: 720 },
          vertical_shorts: { w: 1080, h: 1920 },
          square: { w: 1080, h: 1080 },
        };
        const targetRes = resMap[renderConfig.resolutionPreset] || { w: 1920, h: 1080 };
        const cropRegion = computeMurotalSubtitleBandRegion(
          murotalConfig.cues,
          murotalConfig.styleConfig,
          targetRes.w,
          targetRes.h
        );
        const sessionId = `murws_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        setRenderLogs((prev) => [
          ...prev,
          `[MUROTAL TURBO GAMBAR] Merender ${murotalConfig.cues.length} tile subtitle PNG (${cropRegion.w}x${cropRegion.h}) untuk penggabungan Stream Copy...`,
        ]);

        const batchSize = 20;
        const sharedCanvas = document.createElement('canvas');
        const uploadBatch = async (batchCues: { index: number; pngDataUrl: string }[]) => {
          const stageResp = await fetch('/api/murotal/stage-cues', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId, cues: batchCues }),
          });
          const stageData = await stageResp.json();
          if (!stageData.success) {
            throw new Error(stageData.error || 'Gagal mengirim batch subtitle Murotal ke server.');
          }
        };

        const inFlight: Promise<void>[] = [];
        for (let bStart = 0; bStart < murotalConfig.cues.length; bStart += batchSize) {
          const bEnd = Math.min(murotalConfig.cues.length, bStart + batchSize);
          const batchCues: { index: number; pngDataUrl: string }[] = [];
          for (let ci = bStart; ci < bEnd; ci++) {
            const dataUrl = renderMurotalCueRegionToPngDataUrl(
              murotalConfig.cues[ci],
              murotalConfig.styleConfig,
              targetRes.w,
              targetRes.h,
              cropRegion,
              sharedCanvas
            );
            batchCues.push({ index: ci, pngDataUrl: dataUrl });
          }
          const reqPromise = uploadBatch(batchCues);
          inFlight.push(reqPromise);
          if (inFlight.length >= 3) {
            await Promise.all(inFlight);
            inFlight.length = 0;
          } else {
            await new Promise((r) => setTimeout(r, 0));
          }
        }
        if (inFlight.length > 0) {
          await Promise.all(inFlight);
        }

        preparedMurotal = {
          subtitleEnabled: true,
          subtitleMode: 'hardsub',
          surahLabel: murotalConfig.surahLabel,
          sessionId,
          cropRegion,
          styleConfig: murotalConfig.styleConfig,
          cues: murotalConfig.cues.map((c, idx) => ({
            index: idx,
            label: c.label,
            startSec: c.startSec,
            endSec: c.endSec,
            arabic: c.arabic,
            translation: c.translation,
          })),
        };
      } else if (murotalAudioActive && murotalConfig) {
        preparedMurotal = {
          subtitleEnabled: false,
          surahLabel: murotalConfig.surahLabel,
          styleConfig: murotalConfig.styleConfig,
          cues: [],
        };
      }

      setRenderLogs((prev) => [
        ...prev,
        `[FFMPEG] Mengirim tugas render langsung ke FFmpeg (${renderConfig.useStreamCopyIfPossible ? 'Stream Copy / Auto-Overlay' : 'Filter Complex Re-Encode'})...`,
      ]);

      // 2. Start direct FFmpeg render job
      const startRes = await fetch('/api/ffmpeg/render-start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mediaItems: preparedMedia,
          introMedia: preparedIntro,
          audioStartMode,
          sfxStartMode,
          audioTracks: preparedAudio,
          soundFxList: preparedSfx,
          renderConfig: {
            ...renderConfig,
            outputFolder: renderConfig.outputFolder || systemFfmpeg.defaultExportFolder,
          },
          effectsConfig,
          spectrumConfig,
          textOverlays,
          logoConfig: preparedLogo,
          timestampConfig: timestampConfig || null,
          timestamps,
          masteringConfig: masteringConfig || null,
          metadata: nextMetadata || null,
          murotalConfig: preparedMurotal,
          targetDurationSec: targetSeconds,
          clientClock: {
            tzOffsetMin: new Date().getTimezoneOffset(),
            utcIso: new Date().toISOString(),
          },
        }),
      });

      const startData = await startRes.json();
      if (!startData.success || !startData.jobId) {
        setIsRendering(false);
        setRenderError(startData.error || 'Gagal memulai proses FFmpeg.');
        setRenderLogs((prev) => [...prev, `[ERROR] ${startData.error || 'Gagal memulai FFmpeg.'}`]);
        return;
      }

      const jobId = startData.jobId;
      setActiveJobId(jobId);

      // 3. Poll real FFmpeg progress & logs
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      pollTimerRef.current = setInterval(async () => {
        try {
          const statusRes = await fetch(`/api/ffmpeg/render-status/${jobId}`);
          const job = await statusRes.json();
          if (!job.success) return;

          setRenderProgress(job.progress || 0);
          setRenderSpeed(job.speed || '-');
          if (Array.isArray(job.logs)) {
            setRenderLogs(job.logs);
          }

          if (job.status === 'completed') {
            if (pollTimerRef.current) clearInterval(pollTimerRef.current);
            if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
            const finalElapsed = renderStartTimeRef.current
              ? Date.now() - renderStartTimeRef.current
              : elapsedRenderMs;
            setElapsedRenderMs(finalElapsed);
            setCompletedElapsedMs(finalElapsed);
            setIsRendering(false);
            setActiveJobId(null);
            setRenderProgress(100);
            setIsRenderComplete(true);
            setCompletedOutputPath(job.outputPath);
            setCompletedJobId(jobId);
            setCompletedHasSoftsubSrt(Boolean(murotalSubActive));
            if (job.fileSize) {
              setCompletedFileSizeMB((job.fileSize / (1024 * 1024)).toFixed(2));
            }
            if (nextMetadata && onMarkMetadataUsed) {
              onMarkMetadataUsed(nextMetadata.id);
            }
            if ((murotalSubActive || murotalAudioActive) && onAddMurotalRenderHistory) {
              const outPath = String(job.outputPath || '');
              const resLabelMap: Record<string, string> = {
                '1080p': '1920x1080',
                '4k': '3840x2160',
                '720p': '1280x720',
                vertical_shorts: '1080x1920',
                square: '1080x1080',
              };
              const aspect =
                murotalConfig?.styleConfig?.aspectRatio ||
                (renderConfig.resolutionPreset === 'vertical_shorts'
                  ? '9:16'
                  : renderConfig.resolutionPreset === 'square'
                  ? '1:1'
                  : '16:9');
              onAddMurotalRenderHistory({
                id: jobId,
                jobId,
                projectName: renderConfig.outputFilename || 'Loopizz_Pro_Output',
                surahLabel: murotalConfig?.surahLabel || "Murotal Qur'an",
                cueCount: murotalSubActive ? murotalConfig?.cues.length || 0 : 0,
                aspectRatio: aspect,
                resolutionLabel: resLabelMap[renderConfig.resolutionPreset] || '1920x1080',
                outputPath: outPath,
                fileSizeMB: job.fileSize ? (job.fileSize / (1024 * 1024)).toFixed(2) : undefined,
                durationSec: targetSeconds,
                renderedAt: new Date().toISOString(),
              });
            }
            setShowCompletePopup(true);
          } else if (job.status === 'error' || job.status === 'canceled') {
            if (pollTimerRef.current) clearInterval(pollTimerRef.current);
            if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
            setIsRendering(false);
            setActiveJobId(null);
            if (job.error) setRenderError(job.error);
          }
        } catch {}
      }, 350);
    } catch (err: any) {
      if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
      setIsRendering(false);
      setRenderError(err.message || 'Terjadi kesalahan saat memproses render.');
      setRenderLogs((prev) => [...prev, `[ERROR] ${err.message}`]);
    }
  };

  const handleCancelRender = async () => {
    if (!activeJobId) return;
    try {
      await fetch(`/api/ffmpeg/render-cancel/${activeJobId}`, { method: 'POST' });
    } catch {}
    if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
    setIsRendering(false);
    setActiveJobId(null);
  };

  const handleCopyCommand = () => {
    navigator.clipboard.writeText(ffmpegData.command);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2000);
  };

  const downloadFile = (content: string, filename: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-5 p-6 max-w-5xl mx-auto">
      {/* Header & FFmpeg Status */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">5 & 6. Direct Render Engine (FFmpeg Stream Copy)</h2>
          <p className="text-xs text-neutral-400 mt-1">
            Render langsung di dalam aplikasi tanpa CMD manual · Mendukung Stream Copy ultra-cepat &amp; suntik 11 Smart Metadata otomatis.
          </p>
        </div>

        <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
          systemFfmpeg.installed
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
            : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
        }`}>
          <Zap className="w-3.5 h-3.5" />
          <span>
            {!systemFfmpeg.checked
              ? 'Mengecek Engine FFmpeg...'
              : systemFfmpeg.installed
              ? systemFfmpeg.isBundled
                ? 'FFmpeg Bawaan Siap (Direct Render Aktif)'
                : 'FFmpeg Siap (Direct Render Aktif)'
              : 'FFmpeg Belum Merespons'}
          </span>
          {systemFfmpeg.checked && !systemFfmpeg.installed && (
            <button
              type="button"
              disabled={isRecheckingFfmpeg}
              onClick={handleManualRecheckFfmpeg}
              className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-[11px] font-bold text-amber-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${isRecheckingFfmpeg ? 'animate-spin' : ''}`} />
              <span>{isRecheckingFfmpeg ? 'Mengecek...' : 'Cek Ulang'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Smart Metadata Injection Status Card */}
      <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-xl flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-amber-400" />
            <h3 className="text-xs font-semibold text-neutral-200">Suntik Smart Metadata ke Video Hasil Render</h3>
          </div>

          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
            injectMetadata
              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
              : 'bg-neutral-800 text-neutral-400 border-neutral-700'
          }`}>
            {injectMetadata ? 'SUNTIK AKTIF' : 'SUNTIK NONAKTIF'}
          </span>
        </div>

        {injectMetadata ? (
          nextMetadata ? (
            <div className="p-3 bg-neutral-950/80 border border-emerald-500/30 rounded-lg flex flex-col gap-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Identitas yang Otomatis Disuntikkan ke Render Ini:
                </span>
                <span className="text-[10px] text-neutral-500 font-mono">Antrean Pertama Belum Terpakai</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5 text-[11px] pt-1 border-t border-neutral-800/60 mt-1">
                <div>
                  <span className="text-neutral-500 block text-[10px]">Judul Video & ISRC:</span>
                  <span className="font-bold text-white truncate block">{nextMetadata.title}</span>
                  <span className="text-amber-400 font-mono text-[10px] block">{nextMetadata.isrcCode || 'US-LPZ-26'}</span>
                </div>
                <div>
                  <span className="text-neutral-500 block text-[10px]">Artis / Kreator:</span>
                  <span className="font-semibold text-neutral-200 truncate block">{nextMetadata.artist}</span>
                  <span className="text-neutral-400 text-[10px] truncate block">{nextMetadata.album}</span>
                </div>
                <div>
                  <span className="text-neutral-500 block text-[10px]">Kamera & Lensa:</span>
                  <span className="text-cyan-300 font-semibold truncate block">{nextMetadata.cameraMake} {nextMetadata.cameraModel}</span>
                  <span className="text-neutral-400 text-[10px] truncate block">{nextMetadata.lensModel}</span>
                </div>
                <div>
                  <span className="text-neutral-500 block text-[10px]">Lokasi GPS Nyata:</span>
                  <span className="text-emerald-300 font-semibold truncate block">{nextMetadata.gpsLocation}</span>
                  <span className="text-neutral-500 font-mono text-[10px] truncate block">{nextMetadata.gpsCoordinates}</span>
                </div>
                <div>
                  <span className="text-neutral-500 block text-[10px]">Bahasa & Tanggal:</span>
                  <span className="text-neutral-200 font-mono block">[{nextMetadata.language?.toUpperCase() || 'IND'}] {nextMetadata.languageLabel || 'Indonesian'}</span>
                  <span className="text-neutral-400 text-[10px] block">{nextMetadata.date}</span>
                </div>
                <div>
                  <span className="text-neutral-500 block text-[10px]">Hak Cipta & URL:</span>
                  <span className="text-neutral-300 truncate block">{nextMetadata.copyright}</span>
                  <span className="text-cyan-400 text-[10px] font-mono truncate block">{nextMetadata.copyrightUrl}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3 bg-neutral-950 border border-amber-500/30 rounded-lg flex items-center justify-between text-xs text-amber-300">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Semua metadata ({metadataList.length}) telah terpakai! Buka menu Smart Metadata untuk reset status atau buat metadata baru.</span>
              </div>
            </div>
          )
        ) : (
          <p className="text-[11px] text-neutral-400">
            Fitur suntik metadata dimatikan. Video akan dirender dengan metadata standar.
          </p>
        )}
      </div>

      {/* Grid Settings */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Card 1: Durasi & Mode Looping */}
        <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-xl flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-400" />
            <h3 className="text-xs font-semibold text-neutral-200">5a. Durasi Looping Video</h3>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <button
              onClick={() => onUpdateRenderConfig({ durationMode: 'audio_length' })}
              className={`p-2.5 rounded-lg border text-left transition-all ${
                renderConfig.durationMode === 'audio_length'
                  ? 'bg-neutral-800 border-amber-500/60 text-white'
                  : 'bg-neutral-950/40 border-neutral-800 text-neutral-400 hover:text-white'
              }`}
            >
              <span className="block font-semibold">Sesuai Durasi Audio</span>
              <span className="block text-[10px] text-neutral-500">
                Otomatis ({formatSecondsToTime(ffmpegData.estimatedDurationSec, true)})
              </span>
            </button>

            <button
              onClick={() => onUpdateRenderConfig({ durationMode: 'custom_time' })}
              className={`p-2.5 rounded-lg border text-left transition-all ${
                renderConfig.durationMode === 'custom_time'
                  ? 'bg-neutral-800 border-amber-500/60 text-white'
                  : 'bg-neutral-950/40 border-neutral-800 text-neutral-400 hover:text-white'
              }`}
            >
              <span className="block font-semibold">Kustom Waktu (Loop)</span>
              <span className="block text-[10px] text-neutral-500">
                Atur Jam : Menit : Detik (misal 1 Jam, 3 Jam)
              </span>
            </button>
          </div>

          {renderConfig.durationMode === 'custom_time' && (
            <div className="flex items-center gap-2 pt-2 border-t border-neutral-800 text-xs">
              <span className="text-neutral-400">Target Waktu:</span>
              <div className="flex items-center gap-1 font-mono">
                <input
                  type="number"
                  min={0}
                  max={24}
                  value={renderConfig.customHours}
                  onChange={(e) => onUpdateRenderConfig({ customHours: parseInt(e.target.value) || 0 })}
                  className="w-12 px-1.5 py-1 bg-neutral-950 border border-neutral-700 rounded text-center text-white text-xs"
                />
                <span className="text-neutral-500">Jam</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={renderConfig.customMinutes}
                  onChange={(e) => onUpdateRenderConfig({ customMinutes: parseInt(e.target.value) || 0 })}
                  className="w-12 px-1.5 py-1 bg-neutral-950 border border-neutral-700 rounded text-center text-white text-xs"
                />
                <span className="text-neutral-500">Menit</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={renderConfig.customSeconds}
                  onChange={(e) => onUpdateRenderConfig({ customSeconds: parseInt(e.target.value) || 0 })}
                  className="w-12 px-1.5 py-1 bg-neutral-950 border border-neutral-700 rounded text-center text-white text-xs"
                />
                <span className="text-neutral-500">Detik</span>
              </div>
            </div>
          )}
        </div>

        {/* Card 2: Lokasi Simpan Output & Nama File */}
        <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-xl flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Folder className="w-4 h-4 text-amber-400" />
            <h3 className="text-xs font-semibold text-neutral-200">5b. Lokasi Simpan Output &amp; Format File</h3>
          </div>

          <div className="flex flex-col gap-2.5 text-xs">
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-neutral-400">Direktori / Folder Output di Komputer:</span>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={renderConfig.outputFolder}
                  onChange={(e) => onUpdateRenderConfig({ outputFolder: e.target.value })}
                  placeholder="Contoh: D:\AJARYT"
                  className="flex-1 px-3 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg font-mono text-[11px] text-amber-200 focus:outline-none focus:border-amber-500 transition-colors"
                />
                <button
                  type="button"
                  disabled={isPickingSavePath}
                  onClick={handleSaveDestinationDialog}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-neutral-950 font-bold text-xs rounded-lg transition-colors shrink-0 shadow-sm cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>{isPickingSavePath ? 'Membuka Explorer...' : 'Pilih Lokasi Simpan'}</span>
                </button>
              </div>
              {saveDialogHint && (
                <span className="text-[10px] text-emerald-400 font-mono truncate">{saveDialogHint}</span>
              )}
              {iframeBlockedNotice && (
                <div className="mt-1 p-2 bg-amber-500/10 border border-amber-500/30 rounded-lg flex flex-wrap items-center justify-between gap-2 text-[10px] text-amber-200">
                  <span>
                    Browser preview dalam iframe memblokir popup File Explorer. Buka aplikasi di tab baru agar tombol <strong>Pilih Lokasi Simpan</strong> membuka Explorer komputer, atau jalankan versi Desktop (.exe).
                  </span>
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-1 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold rounded transition-colors shrink-0"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Buka Tab Baru</span>
                  </a>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-neutral-400 w-24 shrink-0">Nama File:</span>
              <input
                type="text"
                value={renderConfig.outputFilename}
                onChange={(e) => onUpdateRenderConfig({ outputFilename: e.target.value })}
                placeholder="contoh"
                className="flex-1 px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg font-mono text-[11px] text-neutral-200 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="px-2.5 py-1.5 bg-neutral-950/70 border border-neutral-800/80 rounded-lg font-mono text-[10px] text-neutral-400 truncate">
              Output: <span className="text-neutral-200">{`${(renderConfig.outputFolder || 'D:\\Loopizz_Exports').replace(/[\\\/]+$/, '')}\\${renderConfig.outputFilename || 'contoh'}.${renderConfig.containerFormat || 'mp4'}`}</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="text-[11px] text-neutral-500 block mb-1">Container Format:</span>
                <select
                  value={renderConfig.containerFormat}
                  onChange={(e) => onUpdateRenderConfig({ containerFormat: e.target.value as any })}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded px-2 py-1 text-xs text-neutral-200"
                >
                  <option value="mp4">MP4 (H.264 / H.265 HEVC · Rekomendasi)</option>
                  <option value="mkv">MKV (Matroska Multitrack · H.264 / HEVC)</option>
                  <option value="webm">WebM (VP9 / Opus)</option>
                  <option value="mov">MOV (QuickTime · H.264 / HEVC)</option>
                </select>
              </div>

              <div>
                <span className="text-[11px] text-neutral-500 block mb-1">Resolusi Preset:</span>
                <select
                  value={renderConfig.resolutionPreset}
                  onChange={(e) => onUpdateRenderConfig({ resolutionPreset: e.target.value as any })}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded px-2 py-1 text-xs text-neutral-200"
                >
                  <option value="1080p">1080p Full HD (1920x1080)</option>
                  <option value="4k">4K Ultra HD (3840x2160)</option>
                  <option value="720p">720p HD (1280x720)</option>
                  <option value="vertical_shorts">Vertical Shorts 9:16 (1080x1920)</option>
                  <option value="square">Square 1:1 (1080x1080)</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Card 3: Stream Copy vs Re-Encode Filter Mode */}
        {(() => {
          const hasTimestampBlocker = Boolean(
            timestampConfig?.enabled &&
              (timestamps.length > 0 || audioTracks.some((a) => !a.isMuted))
          );
          const effectiveBlockers = [
            ...ffmpegData.streamCopyBlockers,
            ...(hasTimestampBlocker ? ['Timestamp Overlay'] : []),
          ];
          const willActuallyStreamCopy =
            Boolean(renderConfig.useStreamCopyIfPossible) &&
            effectiveBlockers.length === 0 &&
            ffmpegData.isStreamCopy;

          const activeVideoCodec: 'h264' | 'hevc' =
            renderConfig.videoCodec === 'hevc' || renderConfig.compressionMode === 'hevc_ultra'
              ? 'hevc'
              : 'h264';
          const isHevcActive = activeVideoCodec === 'hevc' && renderConfig.containerFormat !== 'webm';

          const isLiveYtSpec =
            !willActuallyStreamCopy &&
            !isHevcActive &&
            renderConfig.containerFormat === 'mp4' &&
            renderConfig.compressionMode === 'cbr' &&
            (renderConfig.keyframeIntervalSec ?? 2) === 2 &&
            renderConfig.h264Profile === 'high' &&
            renderConfig.frameRateMode === 'cfr' &&
            renderConfig.bFrames === '2' &&
            (renderConfig.pixelColorStandard || 'sdr_yuv420p_bt709') === 'sdr_yuv420p_bt709' &&
            (renderConfig.fps === 30 || renderConfig.fps === 60);

          const isRegularSpec =
            !isLiveYtSpec &&
            (renderConfig.compressionMode || 'visually_lossless') === 'visually_lossless' &&
            (renderConfig.h264Profile || 'auto') === 'auto' &&
            (renderConfig.frameRateMode || 'auto') === 'auto' &&
            (renderConfig.bFrames || 'auto') === 'auto';

          const handleApplyLiveYtPreset = () => {
            const nextFps: 30 | 60 = renderConfig.fps === 60 ? 60 : 30;
            const res = renderConfig.resolutionPreset || '1080p';
            const recBitrate =
              res === '4k'
                ? nextFps === 60
                  ? '35M'
                  : '25M'
                : res === '720p'
                ? nextFps === 60
                  ? '6M'
                  : '4500k'
                : nextFps === 60
                ? '12M'
                : '8M';

            onUpdateRenderConfig({
              useStreamCopyIfPossible: false,
              containerFormat: 'mp4',
              videoCodec: 'h264',
              compressionMode: 'cbr',
              videoBitrate: recBitrate,
              preset: 'superfast',
              ...(renderConfig.hardwareAcceleration === 'qsv' ? { hardwareAcceleration: 'auto' } : {}),
              keyframeIntervalSec: 2,
              fps: nextFps,
              h264Profile: 'high',
              frameRateMode: 'cfr',
              bFrames: '2',
              audioBitrate: '128k',
              audioSampleRate: 44100,
              pixelColorStandard: 'sdr_yuv420p_bt709',
            });
          };

          const handleApplyRegularPreset = () => {
            onUpdateRenderConfig({
              useStreamCopyIfPossible: true,
              videoCodec: activeVideoCodec,
              compressionMode: 'visually_lossless',
              videoBitrate: '12M',
              crf: 19,
              preset: 'superfast',
              keyframeIntervalSec: 2,
              h264Profile: 'auto',
              frameRateMode: 'auto',
              bFrames: 'auto',
              audioBitrate: '320k',
              audioSampleRate: 48000,
              pixelColorStandard: 'sdr_yuv420p_bt709',
            });
          };

          const handleSelectVideoCodec = (codec: 'h264' | 'hevc') => {
            if (codec === 'hevc') {
              onUpdateRenderConfig({
                videoCodec: 'hevc',
                ...(renderConfig.containerFormat === 'webm' ? { containerFormat: 'mp4' } : {}),
              });
            } else {
              onUpdateRenderConfig({
                videoCodec: 'h264',
                ...(renderConfig.compressionMode === 'hevc_ultra' ? { compressionMode: 'visually_lossless' } : {}),
              });
            }
          };

          return (
            <div className="col-span-1 md:col-span-2 p-4 bg-neutral-900 border border-neutral-800 rounded-xl flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-amber-400" />
                  <h3 className="text-xs font-semibold text-neutral-200">
                    5c. Metode Engine &amp; Akselerasi Kecepatan FFmpeg
                  </h3>
                </div>

                <div className="flex items-center gap-2 bg-neutral-950 p-1 rounded-lg border border-neutral-800 text-xs">
                  <button
                    type="button"
                    onClick={() => onUpdateRenderConfig({ useStreamCopyIfPossible: true })}
                    className={`px-3 py-1 rounded-md font-semibold transition-all ${
                      renderConfig.useStreamCopyIfPossible
                        ? 'bg-emerald-500 text-neutral-950 shadow-sm'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    Stream Copy Ultra-Cepat (-c:v copy)
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateRenderConfig({ useStreamCopyIfPossible: false })}
                    className={`px-3 py-1 rounded-md font-semibold transition-all ${
                      !renderConfig.useStreamCopyIfPossible
                        ? 'bg-amber-500 text-neutral-950 shadow-sm'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    Re-Encode + Filter Visual
                  </button>
                </div>
              </div>

              {/* Profil Cepat: Live YT vs Video Reguler (Tetap Bisa Diatur Manual) */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-neutral-800/80 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-neutral-400">Profil Cepat Target:</span>
                  <div className="flex items-center gap-1 p-1 bg-neutral-950 border border-neutral-800 rounded-lg">
                    <button
                      type="button"
                      onClick={handleApplyLiveYtPreset}
                      className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold transition-all whitespace-nowrap ${
                        isLiveYtSpec
                          ? 'bg-red-600 text-white shadow-sm'
                          : 'text-neutral-300 hover:text-white hover:bg-neutral-800/80'
                      }`}
                      title="Otomatis terapkan semua syarat teknis Video Live Streaming YouTube (MP4 H.264 High · CBR · GOP 2s · CFR · 2 B-Frames · AAC 44.1 kHz)"
                    >
                      <Radio className="w-3.5 h-3.5 shrink-0" />
                      <span>Live YT</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyRegularPreset}
                      className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold transition-all whitespace-nowrap ${
                        isRegularSpec
                          ? 'bg-emerald-500 text-neutral-950 shadow-sm'
                          : 'text-neutral-300 hover:text-white hover:bg-neutral-800/80'
                      }`}
                      title="Kembalikan ke setelan Video Reguler cepat & hemat ukuran (Visually Lossless / Stream Copy)"
                    >
                      <Film className="w-3.5 h-3.5 shrink-0" />
                      <span>Video Reguler</span>
                    </button>
                  </div>
                </div>

                <span className="text-[11px] text-neutral-400">
                  {isLiveYtSpec
                    ? `Syarat Live YT Aktif: H.264 High · CBR ${renderConfig.videoBitrate} · Preset ${renderConfig.preset || 'veryfast'} · yuv420p 8-bit · GOP 2s · CFR · 2 B-Frames · AAC 44.1 kHz`
                    : isHevcActive
                    ? 'Codec Direct HEVC (H.265 · tag hvc1) aktif · langsung encode H.265 tanpa konversi ulang dari H.264'
                    : isRegularSpec
                    ? 'Profil Video Reguler aktif · semua parameter di bawah bebas diatur manual'
                    : 'Mode Manual (Kustom) · semua parameter diatur sesuai pilihan Anda'}
                </span>
              </div>

              {/* Codec Video Output: H.264 (AVC) vs H.265 (HEVC Direct) */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 bg-neutral-950/85 border border-neutral-800 rounded-lg text-xs">
                <div className="flex flex-col gap-0.5">
                  <span className="font-semibold text-neutral-200">
                    Codec Video Output (Langsung Tanpa Konversi Ulang):
                  </span>
                  <span className="text-[11px] text-neutral-400">
                    {isHevcActive
                      ? 'Langsung merender ke HEVC (H.265 · tag hvc1) — ukuran file 40–50% lebih kecil. Jika video sumber sudah H.265, otomatis Stream Copy instan.'
                      : 'H.264 / AVC — paling cepat dirender dan kompatibel universal di semua player, browser, dan Live YouTube.'}
                  </span>
                </div>
                <div className="flex items-center gap-1 p-1 bg-neutral-900 border border-neutral-800 rounded-lg shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSelectVideoCodec('h264')}
                    className={`px-3 py-1 rounded-md text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                      activeVideoCodec === 'h264'
                        ? 'bg-emerald-500 text-neutral-950 shadow-sm'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    H.264 (AVC)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectVideoCodec('hevc')}
                    className={`px-3 py-1 rounded-md text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                      activeVideoCodec === 'hevc'
                        ? 'bg-cyan-400 text-neutral-950 shadow-sm'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    H.265 (HEVC Langsung)
                  </button>
                </div>
              </div>

              {/* Format Piksel & Ruang Warna (Berlaku untuk Stream Copy & Re-Encode — Anti yuvj420p / HDR 10-bit) */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 bg-neutral-950/75 border border-neutral-800 rounded-lg text-xs">
                <div className="flex flex-col gap-0.5">
                  <span className="font-semibold text-neutral-200">
                    Format Piksel &amp; Ruang Warna (Anti-yuvj420p / Anti-HDR):
                  </span>
                  <span className="text-[11px] text-neutral-400">
                    {(renderConfig.pixelColorStandard || 'sdr_yuv420p_bt709') === 'sdr_yuv420p_bt709'
                      ? 'Mengunci output ke yuv420p (8-bit SDR · TV Range BT.709). Sumber JPEG/yuvj420p & HDR 10-bit otomatis dikonversi.'
                      : 'Mengikuti warna & rentang piksel bawaan sumber (tidak cocok untuk Live YouTube jika sumber yuvj420p/HDR).'}
                  </span>
                </div>
                <select
                  value={renderConfig.pixelColorStandard || 'sdr_yuv420p_bt709'}
                  onChange={(e) => onUpdateRenderConfig({ pixelColorStandard: e.target.value as any })}
                  className={`bg-neutral-950 border rounded px-2.5 py-1.5 font-medium shrink-0 ${
                    (renderConfig.pixelColorStandard || 'sdr_yuv420p_bt709') === 'sdr_yuv420p_bt709'
                      ? 'border-emerald-500/45 text-emerald-300'
                      : 'border-amber-500/45 text-amber-300'
                  }`}
                >
                  <option value="sdr_yuv420p_bt709">yuv420p (8-bit SDR · TV Range BT.709 — Wajib YT)</option>
                  <option value="auto">Auto / Sesuai Sumber (Tanpa Konversi Range)</option>
                </select>
              </div>

              {(!willActuallyStreamCopy || isHevcActive) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs pt-1">
                  <div className="flex flex-col gap-1">
                    <span className="text-neutral-400">Kompresi &amp; Mode Bitrate:</span>
                    <select
                      value={renderConfig.compressionMode || 'visually_lossless'}
                      onChange={(e) => {
                        const nextMode = e.target.value as any;
                        onUpdateRenderConfig({
                          compressionMode: nextMode,
                          ...(nextMode === 'hevc_ultra'
                            ? {
                                videoCodec: 'hevc',
                                ...(renderConfig.containerFormat === 'webm' ? { containerFormat: 'mp4' } : {}),
                              }
                            : {}),
                        });
                      }}
                      className={`bg-neutral-950 border rounded px-2 py-1.5 font-medium ${
                        renderConfig.compressionMode === 'cbr'
                          ? 'border-red-500/50 text-red-300'
                          : isHevcActive
                          ? 'border-cyan-500/45 text-cyan-300'
                          : 'border-emerald-500/40 text-emerald-300'
                      }`}
                    >
                      <option value="visually_lossless">
                        {isHevcActive
                          ? 'Visually Lossless HEVC (Tajam CRF 19 · Hemat & Cepat)'
                          : 'Visually Lossless HD (Crisp 1080p CRF 17 · Cepat & Tajam)'}
                      </option>
                      <option value="cbr">CBR — Constant Bitrate HD (Wajib Live YT)</option>
                      <option value="hevc_ultra">H.265 / HEVC Ultra Hemat (CRF 21 · Ukuran Paling Kecil)</option>
                      <option value="high_bitrate">VBR Kualitas Master HD (CRF 15/17 · Ultra Tajam)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-neutral-400">Hardware Encoder (GPU):</span>
                    <select
                      value={renderConfig.hardwareAcceleration}
                      onChange={(e) => onUpdateRenderConfig({ hardwareAcceleration: e.target.value as any })}
                      className="bg-neutral-950 border border-neutral-800 rounded px-2 py-1.5 text-neutral-200"
                    >
                      <option value="auto">Auto Detect (Prioritas GPU Tercepat)</option>
                      <option value="nvenc">NVIDIA NVENC (nvenc)</option>
                      <option value="qsv">Intel QuickSync (qsv)</option>
                      <option value="amf">AMD Radeon AMF (amf)</option>
                      <option value="videotoolbox">Apple Silicon (videotoolbox)</option>
                      <option value="cpu">CPU Software (x264/x265)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-neutral-400">Kecepatan Encode (Preset):</span>
                    <select
                      value={renderConfig.preset || 'superfast'}
                      onChange={(e) => onUpdateRenderConfig({ preset: e.target.value as any })}
                      className="bg-neutral-950 border border-neutral-800 rounded px-2 py-1.5 text-neutral-200"
                    >
                      <option value="superfast">Superfast (Sangat Cepat &amp; Tajam HD · Default Reguler)</option>
                      <option value="veryfast">Veryfast (Cepat &amp; Tajam HD · Default Live YT)</option>
                      <option value="fast">Fast (Detail Lebih Rapi &amp; Kompresi Hemat)</option>
                      <option value="medium">Medium (Tajam Maksimal · Render Lebih Lama)</option>
                      <option value="slow">Slow (Kualitas Arsip · Paling Lama)</option>
                      <option value="ultrafast">Ultrafast (Auto-Upgrade ke Superfast HD)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-neutral-400">
                      {renderConfig.compressionMode === 'cbr'
                        ? 'Target Video Bitrate (CBR):'
                        : renderConfig.compressionMode === 'high_bitrate'
                        ? 'Video Bitrate:'
                        : 'Batas Max Bitrate:'}
                    </span>
                    <select
                      value={renderConfig.videoBitrate}
                      onChange={(e) => onUpdateRenderConfig({ videoBitrate: e.target.value })}
                      className="bg-neutral-950 border border-neutral-800 rounded px-2 py-1.5 text-neutral-200"
                    >
                      <option value="1500k">1.5 Mbps (1500k · Hemat Bandwidth / 480p–720p)</option>
                      <option value="2500k">2.5 Mbps (2500k · Live YT 720p30 Hemat)</option>
                      <option value="3000k">3 Mbps (3000k · Live YT 1080p Ringan)</option>
                      <option value="4M">4 Mbps (4000k · Rekomendasi Live YT 720p30)</option>
                      <option value="4500k">4.5 Mbps (4500k · Live YT 1080p30 Hemat)</option>
                      <option value="6M">6 Mbps (6000k · Rekomendasi Live YT 1080p30 Tajam / 720p60)</option>
                      <option value="8M">8 Mbps (Standar YouTube 1080p VOD)</option>
                      <option value="9M">9 Mbps (9000k · Rekomendasi Live YT 1080p60 Tajam)</option>
                      <option value="12M">12 Mbps (High Quality Cap)</option>
                      <option value="15M">15 Mbps (Live YT 4K 30fps Hemat)</option>
                      <option value="25M">25 Mbps (Rekomendasi Live YT 4K 30fps / Crisp Cap)</option>
                      <option value="35M">35 Mbps (Rekomendasi Live YT 4K 60fps Tajam)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-neutral-400">Jarak Keyframe (GOP):</span>
                      <span className="text-[10px] font-mono text-amber-400 tabular-nums">
                        {(renderConfig.keyframeIntervalSec ?? 2) > 0
                          ? `${(renderConfig.keyframeIntervalSec ?? 2) * (renderConfig.fps || 30)}f`
                          : 'Auto'}
                      </span>
                    </div>
                    <select
                      value={renderConfig.keyframeIntervalSec ?? 2}
                      onChange={(e) => onUpdateRenderConfig({ keyframeIntervalSec: Number(e.target.value) })}
                      className="bg-neutral-950 border border-amber-500/40 rounded px-2 py-1.5 text-neutral-100"
                      title="Jarak antar keyframe (I-Frame / GOP). Rekomendasi standar YouTube & Streaming adalah 2 detik."
                    >
                      <option value={2}>2 Detik — Rekomendasi YouTube (Default)</option>
                      <option value={1}>1 Detik — Seeking Ultra-Responsif</option>
                      <option value={4}>4 Detik — Batas Maksimum Live YT</option>
                      <option value={8}>8 Detik — Video Looping Hemat Ukuran</option>
                      <option value={10}>10 Detik — Gambar Statis Ultra-Hemat</option>
                      <option value={0}>Auto (Smart Engine · 4–10 Detik)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-neutral-400">Frame Rate (FPS):</span>
                    <select
                      value={renderConfig.fps || 30}
                      onChange={(e) => onUpdateRenderConfig({ fps: Number(e.target.value) as 24 | 30 | 60 })}
                      className="bg-neutral-950 border border-neutral-800 rounded px-2 py-1.5 text-neutral-200"
                    >
                      <option value={30}>30 fps — Standar Live YT &amp; VOD</option>
                      <option value={60}>60 fps — Gerakan Halus / Gaming</option>
                      <option value={24}>24 fps — Sinematik (Video Reguler)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-neutral-400">Profile H.264 (Progressive 4:2:0):</span>
                    <select
                      value={renderConfig.h264Profile || 'auto'}
                      onChange={(e) => onUpdateRenderConfig({ h264Profile: e.target.value as any })}
                      className="bg-neutral-950 border border-neutral-800 rounded px-2 py-1.5 text-neutral-200"
                    >
                      <option value="high">High Profile (Syarat Live YT · 4:2:0)</option>
                      <option value="main">Main Profile (Kompatibel Luas)</option>
                      <option value="baseline">Baseline (Perangkat Lama / Tanpa B-Frame)</option>
                      <option value="auto">Auto (Default Encoder)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-neutral-400">Sinkron Frame (CFR) &amp; B-Frames:</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={renderConfig.frameRateMode || 'auto'}
                        onChange={(e) => onUpdateRenderConfig({ frameRateMode: e.target.value as any })}
                        className="bg-neutral-950 border border-neutral-800 rounded px-2 py-1.5 text-neutral-200"
                        title="Constant Frame Rate (CFR) wajib untuk Live Streaming YouTube"
                      >
                        <option value="cfr">CFR (Wajib Live YT)</option>
                        <option value="auto">Auto FPS</option>
                      </select>
                      <select
                        value={renderConfig.bFrames || 'auto'}
                        onChange={(e) => onUpdateRenderConfig({ bFrames: e.target.value as any })}
                        className="bg-neutral-950 border border-neutral-800 rounded px-2 py-1.5 text-neutral-200"
                        title="Jumlah B-Frames berurutan dalam GOP (YouTube Live merekomendasikan 2 B-Frames)"
                      >
                        <option value="2">2 B-Frames (Live YT)</option>
                        <option value="0">0 B-Frames</option>
                        <option value="auto">Auto BF</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-neutral-400">Audio AAC Quality &amp; Sample Rate:</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={renderConfig.audioBitrate}
                        onChange={(e) => onUpdateRenderConfig({ audioBitrate: e.target.value })}
                        className="bg-neutral-950 border border-neutral-800 rounded px-2 py-1.5 text-neutral-200"
                      >
                        <option value="128k">128k (Live YT)</option>
                        <option value="192k">192k (Hemat)</option>
                        <option value="256k">256k (High)</option>
                        <option value="320k">320k (Master)</option>
                      </select>
                      <select
                        value={renderConfig.audioSampleRate || 48000}
                        onChange={(e) => onUpdateRenderConfig({ audioSampleRate: Number(e.target.value) as 44100 | 48000 })}
                        className="bg-neutral-950 border border-neutral-800 rounded px-2 py-1.5 text-neutral-200"
                        title="Sample rate AAC Stereo (44.1 kHz standar YouTube Live, 48 kHz studio)"
                      >
                        <option value={44100}>44.1 kHz (Live YT)</option>
                        <option value={48000}>48 kHz (Studio)</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {willActuallyStreamCopy ? (
                <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-[11px] text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                  <span>
                    <strong>Mode Pure Stream Copy Benar-Benar Aktif (-c:v copy):</strong> Video di-looping langsung tanpa re-encode piksel! Kecepatan hingga 50x–100x realtime dengan kualitas 100% identik file asli. Klik <strong>Live YT</strong> atau pilih <strong>Re-Encode + Filter Visual</strong> di atas jika ingin mengatur CBR, Bitrate, Jarak Keyframe, atau syarat Live Streaming YouTube.
                  </span>
                </div>
              ) : renderConfig.useStreamCopyIfPossible && effectiveBlockers.length > 0 ? (
                <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-lg text-[11px] text-amber-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                  <span>
                    <strong>Stream Copy otomatis dialihkan ke Re-Encode Cepat HD</strong> karena efek/overlay ini harus dicetak ke frame video:{' '}
                    <span className="text-white font-semibold">{effectiveBlockers.join(', ')}</span>.
                    {' '}Engine otomatis memakai <strong>Pre-Bake 1 Siklus + Stream Copy</strong> &amp; <strong>GPU Hardware (Auto Detect)</strong> atau <strong>Superfast/Veryfast HD</strong> agar render tetap kencang dengan hasil tajam HD.
                  </span>
                </div>
              ) : (
                <div className="p-2.5 bg-neutral-950 border border-neutral-800 rounded-lg text-[11px] text-neutral-400 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
                  <span>
                    <strong>Mode Re-Encode Filter HD:</strong> Mengkode ulang frame dengan High Profile (CRF 19 / GPU VBR CQ 20) agar spektrum, teks, timestamp, crossfade &amp; filter warna tetap tajam HD. Gunakan <strong>Auto Detect (GPU)</strong> + <strong>Superfast / Veryfast</strong> untuk kecepatan maksimal.
                  </span>
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* Render Action & Real-Time FFmpeg Progress */}
      <div className="p-5 bg-neutral-900 border border-neutral-800 rounded-xl flex flex-col gap-4 shadow-xl">
        {/* Peringatan Perkiraan Durasi Render & Faktor Fitur Aktif */}
        {(() => {
          const targetSec = Math.max(1, ffmpegData.estimatedDurationSec || 60);
          const hasAnyAudio =
            audioTracks.some((a) => !a.isMuted) ||
            soundFxList.some((s) => !s.isMuted) ||
            mediaItems.some((m) => m.type === 'video' && !m.isMuted && (m.volume ?? 1) > 0);
          const hasSpectrumActive = Boolean(spectrumConfig?.enabled && hasAnyAudio);
          const useHeavyFftSpectrum = Boolean(hasSpectrumActive && spectrumConfig?.renderMode === 'audio_reactive');
          const useFastLoopSpectrum = Boolean(hasSpectrumActive && !useHeavyFftSpectrum);
          const activeTextItems = textOverlays.filter((t) => String(t.text || '').trim() !== '');
          const activeTextsCount = activeTextItems.length;
          const allTextsArePermanent =
            activeTextsCount > 0 &&
            activeTextItems.every(
              (t) =>
                Number(t.startSec || 0) <= 0.25 &&
                Number(t.startSec || 0) + Number(t.durationSec || 0) >= targetSec - 1.0
            );
          const noDynamicTexts = activeTextsCount === 0 || allTextsArePermanent;
          const hasTimestampActive = Boolean(
            timestampConfig?.enabled && (timestamps.length > 0 || audioTracks.some((a) => !a.isMuted))
          );
          const hasDynamicTimestamp = hasTimestampActive && timestampConfig?.mode !== 'full';
          const hasTemporalFilter =
            effectsConfig?.filterStyle === 'film_grain' || effectsConfig?.filterStyle === 'vhs_glitch';
          const canCopyContainer = ['mp4', 'mkv', 'mov'].includes((renderConfig.containerFormat || 'mp4').toLowerCase());
          const hasTimestampBlocker = hasTimestampActive;
          const singleNonLoopingVid =
            mediaItems.length === 1 &&
            mediaItems[0]?.type === 'video' &&
            targetSec <= Math.max(1, Number(mediaItems[0].duration || 10)) + 0.5;
          const hasEffectiveSeamlessBlocker = Boolean(effectsConfig?.seamlessTransition) && !singleNonLoopingVid;
          const effectiveBlockers = [
            ...ffmpegData.streamCopyBlockers.filter(
              (b) => !(b.toLowerCase().includes('seamless') && singleNonLoopingVid)
            ),
            ...(hasTimestampBlocker ? ['Timestamp Overlay'] : []),
          ];
          const isPureStreamCopy =
            Boolean(renderConfig.useStreamCopyIfPossible) &&
            effectiveBlockers.length === 0 &&
            (ffmpegData.isStreamCopy || (!hasEffectiveSeamlessBlocker && ffmpegData.streamCopyBlockers.every((b) => b.toLowerCase().includes('seamless'))));
          const nowPlayingCycleDur =
            timestamps.length > 0 ? Math.max(1, Number(timestamps[timestamps.length - 1].endSec || 0)) : 0;
          const hasParticles = Boolean(effectsConfig?.particleType && effectsConfig.particleType !== 'none');
          const totalMainCycleSec = mediaItems.reduce((acc, m) => {
            const spd = Math.max(0.25, Math.min(4.0, Number(m.speed) || 1));
            const d = m.type === 'image' ? (mediaItems.length === 1 ? 4 : Math.max(2, Number(m.duration) || 8)) : Math.max(1, Number(m.duration) || 10);
            return acc + d / spd;
          }, 0);
          const needsSyncedSprites = hasParticles || useFastLoopSpectrum;
          const canSpritesUsePreBake =
            !needsSyncedSprites ||
            (mediaItems.length === 1 && mediaItems[0]?.type === 'image') ||
            (totalMainCycleSec > 0 && totalMainCycleSec <= 60);

          const isSingleVideoNp =
            mediaItems.length === 1 &&
            mediaItems[0]?.type === 'video' &&
            hasDynamicTimestamp &&
            timestampConfig?.mode === 'single';
          const singleVidEffDur = isSingleVideoNp
            ? Math.max(0.5, Number(mediaItems[0]?.duration || 10) / Math.max(0.25, Math.min(4.0, Number(mediaItems[0]?.speed || 1))))
            : 0;
          const estVideoLoopCycleForTt = (() => {
            if (!isSingleVideoNp || singleVidEffDur < 0.5) return 0;
            const cf = Math.max(0.4, Math.min(4.0, Number(effectsConfig?.crossfadeDuration) || 1.5));
            if (effectsConfig?.seamlessTransition && singleVidEffDur > 1.8) {
              const lf = Math.min(cf, singleVidEffDur * 0.32);
              if (lf >= 0.3 && singleVidEffDur - 2 * lf >= 0.3) return singleVidEffDur - lf;
            }
            return singleVidEffDur;
          })();
          const estTrackTileUniqueSec = (() => {
            if (estVideoLoopCycleForTt <= 0 || timestamps.length === 0 || nowPlayingCycleDur <= 90) return targetSec;
            const totalBlocks = Math.ceil((targetSec - 0.005) / estVideoLoopCycleForTt);
            if (totalBlocks < 4 || totalBlocks > 3600) return targetSec;
            const fpsVal = Math.max(15, Number(renderConfig.fps) || 30);
            const seen = new Map<string, number>();
            for (let b = 0; b < totalBlocks; b++) {
              const bStart = b * estVideoLoopCycleForTt;
              const bEnd = Math.min(targetSec, (b + 1) * estVideoLoopCycleForTt);
              const bDur = Math.max(0.1, bEnd - bStart);
              const isFull = b < totalBlocks - 1 && Math.abs(bDur - estVideoLoopCycleForTt) < 0.02;
              let key = '';
              if (!isFull) key = `tail_${b}`;
              else {
                const cycStart = Math.max(0, Math.floor((bStart - 0.5) / nowPlayingCycleDur));
                const cycEnd = Math.max(cycStart, Math.floor((bEnd + 0.5) / nowPlayingCycleDur));
                const overlaps: Array<{ ti: number; sSec: number; eSec: number }> = [];
                for (let cyc = cycStart; cyc <= cycEnd; cyc++) {
                  const base = cyc * nowPlayingCycleDur;
                  for (let ti = 0; ti < timestamps.length; ti++) {
                    const t = timestamps[ti];
                    const sSec = base + Math.max(0, Number(t.startSec || 0));
                    const eSec = Math.min(targetSec + 0.5, base + Math.max(Number(t.startSec || 0) + 0.5, Number(t.endSec || 10)));
                    if (eSec > bStart + 0.02 && sSec < bEnd - 0.02) overlaps.push({ ti, sSec, eSec });
                  }
                }
                if (overlaps.length === 1 && overlaps[0].sSec <= bStart + 0.015 && overlaps[0].eSec >= bEnd - 0.015) {
                  key = `track_${overlaps[0].ti}`;
                } else if (overlaps.length > 0) {
                  key = `br_${overlaps.map((o) => `${o.ti}_${Math.round((Math.max(bStart, o.sSec) - bStart) * fpsVal)}_${Math.round((Math.min(bEnd, o.eSec) - bStart) * fpsVal)}`).join('_')}`;
                } else {
                  key = `bridge_${b}`;
                }
              }
              if (!seen.has(key)) seen.set(key, bDur);
            }
            let sum = 0;
            seen.forEach((d) => { sum += d; });
            return totalBlocks >= seen.size + 2 ? sum : targetSec;
          })();
          const avgNpTrackDurEst = nowPlayingCycleDur / Math.max(1, timestamps.length);
          const isTrackTileVideoEligible =
            canCopyContainer &&
            !introMedia &&
            !useHeavyFftSpectrum &&
            noDynamicTexts &&
            isSingleVideoNp &&
            nowPlayingCycleDur > 90 &&
            estVideoLoopCycleForTt >= 0.5 &&
            estVideoLoopCycleForTt <= 60 &&
            avgNpTrackDurEst >= singleVidEffDur * 1.5 &&
            targetSec >= Math.max(45, singleVidEffDur * 3) &&
            estTrackTileUniqueSec <= targetSec * 0.62 &&
            (nowPlayingCycleDur > 1800 || targetSec <= nowPlayingCycleDur * 1.25 || estTrackTileUniqueSec < nowPlayingCycleDur * 0.9);
          const canPreBakePlaylistNowPlaying =
            canCopyContainer &&
            !useHeavyFftSpectrum &&
            noDynamicTexts &&
            hasDynamicTimestamp &&
            !effectsConfig?.audioCrossfade &&
            mediaItems.length === 1 &&
            (mediaItems[0]?.type === 'image' || mediaItems[0]?.type === 'video') &&
            nowPlayingCycleDur >= 5 &&
            nowPlayingCycleDur <= (mediaItems[0]?.type === 'image' ? 3600 : 1800) &&
            targetSec > nowPlayingCycleDur * 1.25;
          const canPreBakeSpectrumPlaylist =
            !introMedia &&
            canCopyContainer &&
            useHeavyFftSpectrum &&
            audioTracks.some((a) => !a.isMuted) &&
            noDynamicTexts &&
            !effectsConfig?.audioCrossfade &&
            mediaItems.length === 1 &&
            mediaItems[0]?.type === 'image' &&
            nowPlayingCycleDur >= 5 &&
            nowPlayingCycleDur <= 900 &&
            targetSec > nowPlayingCycleDur * 1.45;
          const hasMurotalSubActive = Boolean(murotalConfig?.subtitleEnabled && murotalConfig.cues.length > 0);
          const hasMurotalSoftsub = hasMurotalSubActive && murotalConfig?.subtitleMode === 'softsub';
          const hasMurotalHardsub = hasMurotalSubActive && !hasMurotalSoftsub;
          const isHevcCodecSelected =
            (renderConfig.videoCodec === 'hevc' || renderConfig.compressionMode === 'hevc_ultra') &&
            (renderConfig.containerFormat || 'mp4') !== 'webm';
          const isMurotalStillImageFastTile =
            hasMurotalHardsub &&
            !introMedia &&
            mediaItems.length === 1 &&
            mediaItems[0]?.type === 'image' &&
            renderConfig.compressionMode !== 'cbr' &&
            !isHevcCodecSelected &&
            canCopyContainer &&
            !hasSpectrumActive &&
            !hasParticles &&
            !effectsConfig?.beatReactiveZoom &&
            !hasTemporalFilter;
          const isIntroStaticPreBakeEligible =
            Boolean(introMedia) &&
            !hasMurotalHardsub &&
            canCopyContainer &&
            !useHeavyFftSpectrum &&
            noDynamicTexts &&
            !hasDynamicTimestamp &&
            canSpritesUsePreBake;
          const isSingleStillImage = mediaItems.length === 1 && mediaItems[0]?.type === 'image';
          const videoCycleFitsModeA =
            isSingleStillImage ||
            (totalMainCycleSec >= 0.5 && totalMainCycleSec <= Math.min(3600, targetSec * 0.92) && targetSec > totalMainCycleSec * 1.2);
          const isPreBakeEligible =
            isMurotalStillImageFastTile ||
            isIntroStaticPreBakeEligible ||
            isTrackTileVideoEligible ||
            (!introMedia &&
              !hasMurotalHardsub &&
              !isPureStreamCopy &&
              canCopyContainer &&
              noDynamicTexts &&
              videoCycleFitsModeA &&
              ((!useHeavyFftSpectrum && canSpritesUsePreBake && (!hasDynamicTimestamp || canPreBakePlaylistNowPlaying)) ||
                canPreBakeSpectrumPlaylist));

          // Build active feature impact list
          const factorList: Array<{ label: string; impact: 'heavy' | 'medium' | 'fast'; note: string }> = [];

          if (introMedia) {
            const introDur = Math.max(0.5, Number(introMedia.duration || 5) / Math.max(0.25, Number(introMedia.speed || 1)));
            factorList.push({
              label: `${introMedia.type === 'video' ? 'Video' : 'Gambar'} Intro Standalone (${introDur.toFixed(1)}s · Tanpa Loop)`,
              impact: 'fast',
              note: `Diputar 1x di awal. Musik: ${audioStartMode === 'after_intro' ? 'setelah Intro' : 'dari detik 0'} · SFX: ${sfxStartMode === 'after_intro' ? 'setelah Intro' : 'dari detik 0'}`,
            });
          }

          if (useFastLoopSpectrum) {
            factorList.push({
              label: `Spektrum Modern Ringan (${spectrumConfig.style})`,
              impact: isPreBakeEligible ? 'fast' : 'medium',
              note: isPreBakeEligible
                ? 'Pre-Baked RGBA anti-alias 1 siklus lalu Stream Copy (-c:v copy)'
                : 'Lapisan RGBA pre-baked ringan (tanpa beban FFT audio)',
            });
          } else if (useHeavyFftSpectrum) {
            factorList.push({
              label: `Spektrum FFT Audio Asli (${spectrumConfig.style})`,
              impact: canPreBakeSpectrumPlaylist ? 'medium' : 'heavy',
              note: canPreBakeSpectrumPlaylist
                ? 'Mono-Resampled + Pre-Bake 1 siklus playlist lalu Stream Copy (-c:v copy)'
                : 'Analisis FFT tiap frame sepanjang video (lebih berat)',
            });
          }
          if (activeTextsCount > 0) {
            factorList.push({
              label: `Teks on Video (${activeTextsCount} teks)`,
              impact: allTextsArePermanent && isPreBakeEligible ? 'fast' : 'heavy',
              note:
                allTextsArePermanent && isPreBakeEligible
                  ? 'Teks permanen dicetak 1x di Pre-Bake siklus lalu Stream Copy'
                  : 'Dirender via 1-Pass Multi-Core ASS Subtitle Engine',
            });
          }
          if (hasDynamicTimestamp) {
            factorList.push({
              label: 'Timestamp (Mode Now Playing)',
              impact: canPreBakePlaylistNowPlaying || canPreBakeSpectrumPlaylist ? 'fast' : 'heavy',
              note: canPreBakePlaylistNowPlaying || canPreBakeSpectrumPlaylist
                ? 'Gambar statis: Pre-Bake 1 siklus playlist lalu Stream Copy'
                : 'Dirender cepat via 1-Pass ASS Engine sepanjang video',
            });
          } else if (hasTimestampActive) {
            factorList.push({
              label: 'Timestamp (Mode Full Tracklist)',
              impact: 'fast',
              note: 'Dicetak ke 1 siklus Pre-Bake lalu Stream Copy',
            });
          }
          if (hasTemporalFilter) {
            factorList.push({
              label: `Filter Grain/VHS (${effectsConfig.filterStyle})`,
              impact: isPreBakeEligible ? 'fast' : 'medium',
              note: isPreBakeEligible
                ? 'Periodic Grain Pre-Bake 4 detik lalu Stream Copy (-c:v copy)'
                : 'Menambah efek grain per frame',
            });
          } else if (effectsConfig?.filterStyle && effectsConfig.filterStyle !== 'none') {
            factorList.push({
              label: `Filter Warna (${effectsConfig.filterStyle})`,
              impact: 'fast',
              note: 'Diproses cepat via Pre-Bake 1 siklus',
            });
          }
          if (effectsConfig?.seamlessTransition) {
            factorList.push({
              label: 'Seamless Video Crossfade',
              impact: isPreBakeEligible ? 'fast' : 'medium',
              note: isPreBakeEligible ? 'Pre-Bake 1 siklus lalu copy cepat' : 'Menambah proses transisi frame',
            });
          }
          if (hasParticles) {
            factorList.push({
              label: `Efek Partikel Video (${effectsConfig.particleType})`,
              impact: isPreBakeEligible && canSpritesUsePreBake ? 'fast' : 'medium',
              note:
                isPreBakeEligible && canSpritesUsePreBake
                  ? 'Pre-Bake siklus sinkron lalu Stream Copy (-c:v copy)'
                  : 'Dicetak sebagai lapisan partikel RGBA di hasil render',
            });
          }
          if (effectsConfig?.vignette) {
            factorList.push({
              label: 'Vignette Gelap Tepi',
              impact: isPreBakeEligible ? 'fast' : 'medium',
              note: isPreBakeEligible ? 'Overlay statis ringan di 1 siklus awal saja' : 'Overlay statis ringan tiap frame',
            });
          }
          if (effectsConfig?.beatReactiveZoom) {
            factorList.push({
              label: 'Motion Zoom Beat',
              impact: isPreBakeEligible ? 'fast' : 'heavy',
              note: isPreBakeEligible
                ? 'Pre-Bake sinkron 1 siklus lalu Stream Copy (-c:v copy)'
                : 'Zoom dinamis tiap frame sepanjang video (lebih berat)',
            });
          }
          const hasLogoOverlayActive = Boolean(logoConfig?.enabled && (logoConfig.localPath || logoConfig.url));
          if (hasLogoOverlayActive) {
            factorList.push({
              label: 'Logo Overlay',
              impact: isPreBakeEligible ? 'fast' : 'medium',
              note: isPreBakeEligible
                ? 'Dicetak di 1 siklus awal lalu Stream Copy'
                : 'Overlay gambar sepanjang video',
            });
          }
          if (masteringConfig?.enabled) {
            factorList.push({
              label: 'Mastering 10-Band EQ / Stereo / Limiter',
              impact: 'medium',
              note: 'Memerlukan encode audio AAC & DSP audio',
            });
          }
          if (hasMurotalSubActive) {
            factorList.push({
              label: `Subtitle Murotal ${hasMurotalSoftsub ? 'Softsub (CC)' : 'Hardsub (Nempel)'} (${murotalConfig!.cues.length} ayat)`,
              impact: hasMurotalSoftsub || isMurotalStillImageFastTile ? 'fast' : 'medium',
              note: hasMurotalSoftsub
                ? 'Softsub sinkron audio + file .srt — Hybrid Stream Copy (-c:v copy) super cepat!'
                : isMurotalStillImageFastTile
                ? 'Mode Turbo Gambar Statis: Tile Cue + Stream Copy (-c:v copy) ultra-cepat & nempel permanen!'
                : 'ASS Turbo Hardsub (libass) + Multi-Worker Paralel HD — nempel permanen tanpa render PNG berat',
            });
          }
          if (
            murotalConfig?.styleConfig?.audioEffectEnabled &&
            murotalConfig.styleConfig.audioEffectPreset &&
            murotalConfig.styleConfig.audioEffectPreset !== 'original'
          ) {
            factorList.push({
              label: `Efek Audio Murotal (${murotalConfig.styleConfig.audioEffectPreset})`,
              impact: 'medium',
              note: 'DSP Studio / Masjid (Reverb, EQ & Limiter anti-clipping)',
            });
          }
          const activeAudioTracks = audioTracks.filter((a) => !a.isMuted);
          const activeSfxCount = soundFxList.filter((s) => !s.isMuted).length;
          if (activeSfxCount > 0 || effectsConfig?.audioCrossfade) {
            factorList.push({
              label: `Audio Mix (${activeSfxCount > 0 ? `${activeSfxCount} Sound FX` : ''}${activeSfxCount > 0 && effectsConfig?.audioCrossfade ? ' + ' : ''}${effectsConfig?.audioCrossfade ? 'Audio Crossfade' : ''})`,
              impact: activeSfxCount === 0 && !masteringConfig?.enabled && activeAudioTracks.length >= 2 ? 'fast' : 'medium',
              note:
                activeSfxCount === 0 && !masteringConfig?.enabled && activeAudioTracks.length >= 2
                  ? 'Pre-Bake Paralel Multi-Core Fast AAC lalu Stream Copy (-c:a copy)'
                  : 'Menggabungkan track audio sebelum muxing',
            });
          }
          if (renderConfig.resolutionPreset === '4k') {
            factorList.push({
              label: 'Resolusi 4K Ultra HD (3840x2160)',
              impact: isPureStreamCopy ? 'fast' : 'heavy',
              note: isPureStreamCopy ? 'Tidak re-encode piksel' : '4x lebih berat dari 1080p',
            });
          }
          if (!isPureStreamCopy && !isPreBakeEligible) {
            const pVal = renderConfig.preset || 'superfast';
            if (pVal === 'fast' || pVal === 'medium') {
              factorList.push({
                label: `Preset Encode "${pVal}"`,
                impact: 'heavy',
                note: 'Lebih lambat; ganti ke Superfast/Veryfast untuk render cepat & tetap HD',
              });
            }
            if ((renderConfig.containerFormat || 'mp4') === 'webm') {
              factorList.push({
                label: 'Format Container WebM',
                impact: 'heavy',
                note: 'VP9/re-encode penuh lebih lambat dari MP4/MKV',
              });
            }
          }

          // Calibrated min/max render duration (accounts for real audio playlist length, parallel workers, video cycle length, compression mode, and verified GPU/CPU specs)
          let minEstSec = 4;
          let maxEstSec = 12;
          let engineModeLabel = '';

          const cpuThreads = Math.max(1, hwProfile.cpuThreads || 4);
          const cpuSpeedFactor =
            cpuThreads >= 12
              ? 0.72
              : cpuThreads >= 8
              ? 0.95
              : cpuThreads >= 4
              ? 1.35
              : 2.1;
          const useGpuAcc =
            renderConfig.hardwareAcceleration !== 'cpu' &&
            (hwProfile.hasOptimalGpu ||
              ['nvenc', 'qsv', 'amf', 'videotoolbox'].includes(renderConfig.hardwareAcceleration));
          const presetFactorMap: Record<string, number> = {
            ultrafast: 0.62,
            superfast: 0.68,
            veryfast: 1.0,
            fast: 1.45,
            medium: 2.2,
          };
          const resFactorMap: Record<string, number> = {
            '720p': 0.52,
            '1080p': 1.0,
            vertical_shorts: 1.0,
            square: 0.72,
            '4k': 3.8,
          };
          if (isHevcCodecSelected) {
            factorList.push({
              label: 'Codec Video HEVC (H.265 · tag hvc1)',
              impact: isPreBakeEligible || useGpuAcc ? 'fast' : 'medium',
              note: 'Langsung encode ke H.265/HEVC (tanpa konversi dari H.264) · hemat 40–50% ukuran file',
            });
          }

          const compFactor =
            isHevcCodecSelected
              ? (useGpuAcc ? 1.35 : 2.55)
              : renderConfig.compressionMode === 'cbr'
              ? 1.3
              : renderConfig.compressionMode === 'high_bitrate'
              ? 1.12
              : 1.0;
          const pFactor = presetFactorMap[renderConfig.preset || 'superfast'] ?? 0.68;
          const rFactor = resFactorMap[renderConfig.resolutionPreset || '1080p'] ?? 1.0;
          const fpsFactor = Math.max(0.8, (renderConfig.fps || 30) / 30);

          const hasActiveMainVideoAudio = mediaItems.some((m) => m.type === 'video' && !m.isMuted && (m.volume ?? 1) > 0.005);
          const totalAudioCycleSec = activeAudioTracks.reduce((acc, trk, idx) => {
            const rawD = Math.max(0.5, Number(trk.duration) || 180);
            const tStart = Math.max(0, Number(trk.trimStartSec || 0));
            const tEnd = trk.trimEndSec && Number(trk.trimEndSec) > tStart ? Math.min(rawD, Number(trk.trimEndSec)) : rawD;
            const spd = trk.speed && Number(trk.speed) > 0 ? Number(trk.speed) : 1;
            const effD = Math.max(0.2, (tEnd - tStart) / spd);
            if (idx === 0 || !effectsConfig?.audioCrossfade) return acc + effD;
            const cf = Math.min(Number(effectsConfig?.crossfadeDuration || 2), effD * 0.4);
            return acc + effD - (cf >= 0.15 ? cf : 0);
          }, 0);

          const hasAudioDspWork =
            Boolean(masteringConfig?.enabled) ||
            Boolean(effectsConfig?.audioCrossfade) ||
            activeSfxCount > 0 ||
            activeAudioTracks.length > 1;
          const hasAnyAudioReencode =
            hasAudioDspWork || activeAudioTracks.length > 0 || hasActiveMainVideoAudio;
          const diskResFactor = renderConfig.resolutionPreset === '4k' ? 1.85 : renderConfig.resolutionPreset === '720p' ? 0.8 : 1.0;

          // Estimate audio prep / encode time accurately (accounts for parallel Fast AAC workers vs single-thread DSP)
          const estimateAudioPrepSec = (allowCopyPreBake: boolean) => {
            if (!hasAnyAudioReencode) return { min: 0, max: 0, isCopyReady: true };
            const isSingleAudioNoDsp =
              activeAudioTracks.length === 1 &&
              activeSfxCount === 0 &&
              !hasActiveMainVideoAudio &&
              !masteringConfig?.enabled &&
              !effectsConfig?.audioCrossfade;
            const firstAudioExt = (activeAudioTracks[0]?.name || '').toLowerCase();
            if (isSingleAudioNoDsp && /\.(m4a|aac)$/i.test(firstAudioExt) && canCopyContainer) {
              return { min: 0.5, max: 1.5, isCopyReady: true };
            }
            const audioSecToEncode =
              activeAudioTracks.length > 0 && !hasActiveMainVideoAudio
                ? Math.min(targetSec, Math.max(1, totalAudioCycleSec))
                : targetSec;
            const canUseParallelAudio =
              allowCopyPreBake &&
              canCopyContainer &&
              !hasActiveMainVideoAudio &&
              activeSfxCount === 0 &&
              !masteringConfig?.enabled &&
              (!introMedia || audioStartMode !== 'after_intro') &&
              cpuThreads >= 2 &&
              ((activeAudioTracks.length >= 2 && audioSecToEncode >= 45) ||
                (activeAudioTracks.length === 1 && audioSecToEncode >= 180));
            const audWorkers = canUseParallelAudio
              ? Math.min(activeAudioTracks.length >= 2 ? activeAudioTracks.length : 4, cpuThreads >= 8 ? 4 : cpuThreads >= 4 ? 3 : 2)
              : 1;
            const parallelBoost = audWorkers >= 4 ? 3.1 : audWorkers === 3 ? 2.35 : audWorkers === 2 ? 1.65 : 1.0;
            // Single-thread Fast AAC (-aac_coder fast) runs ~11x–18x realtime on typical CPUs; Mastering DSP ~7x–12x
            const singleCoreRateMin = masteringConfig?.enabled ? 12 : 18;
            const singleCoreRateMax = masteringConfig?.enabled ? 6.5 : 10.5;
            const effRateFast = singleCoreRateMin * parallelBoost;
            const effRateSlow = singleCoreRateMax * parallelBoost;
            const minAud = audioSecToEncode / effRateFast + (canUseParallelAudio ? 1.2 : 0.5);
            const maxAud = audioSecToEncode / effRateSlow + (canUseParallelAudio ? 3.0 : 1.5);
            const willBeCopyReady =
              allowCopyPreBake &&
              canCopyContainer &&
              !hasActiveMainVideoAudio &&
              (!introMedia || audioStartMode !== 'after_intro') &&
              (canUseParallelAudio || (targetSec > totalAudioCycleSec * 1.2 && totalAudioCycleSec >= 2));
            return { min: minAud, max: maxAud, isCopyReady: willBeCopyReady };
          };

          if (isPureStreamCopy) {
            engineModeLabel = 'Pure Stream Copy (-c:v copy)';
            const audEst = estimateAudioPrepSec(true);
            const muxMin = (targetSec / 260) * diskResFactor + 1.5;
            const muxMax = (targetSec / 75) * diskResFactor + 4.5;
            minEstSec = Math.max(2, Math.round(audEst.min + muxMin));
            maxEstSec = Math.max(minEstSec + 4, Math.round(audEst.max + muxMax));
          } else if (isMurotalStillImageFastTile) {
            engineModeLabel = 'Murotal Gambar Statis Turbo (-c:v copy)';
            const cueCount = Math.max(1, murotalConfig?.cues.length || 1);
            const tileBakeSec = cueCount * 0.28 * rFactor * Math.min(1.5, cpuSpeedFactor);
            const audEst = estimateAudioPrepSec(true);
            const muxSec = (targetSec / 180) * diskResFactor;
            minEstSec = Math.max(3, Math.round(tileBakeSec * 0.8 + audEst.min + muxSec));
            maxEstSec = Math.max(minEstSec + 4, Math.round(tileBakeSec * 1.45 + audEst.max + muxSec * 2.4));
          } else if (isTrackTileVideoEligible) {
            engineModeLabel = 'Track-Tile Turbo + Stream Copy (-c:v copy)';
            const uniqueEstSec = Math.min(targetSec * 0.62, Math.max(estVideoLoopCycleForTt, estTrackTileUniqueSec));
            const hwMultTile = useGpuAcc ? 0.45 : cpuSpeedFactor;
            const tileEncodeSec = uniqueEstSec * 0.58 * fpsFactor * rFactor * pFactor * compFactor * hwMultTile;
            const audEst = estimateAudioPrepSec(true);
            const muxSec = (targetSec / 180) * diskResFactor + 2.0;
            minEstSec = Math.max(5, Math.round(tileEncodeSec * 0.78 + audEst.min + muxSec));
            maxEstSec = Math.max(minEstSec + 8, Math.round(tileEncodeSec * 1.55 + audEst.max + muxSec * 2.2));
          } else if (isPreBakeEligible) {
            engineModeLabel = '2-Stage Loop Pre-Bake + Stream Copy';
            // Real 1-cycle duration in Stage 1 (no artificial 180s clamp!)
            const totalMediaCycleSec = mediaItems.reduce((acc, m) => {
              const spd = Math.max(0.25, Math.min(4.0, Number(m.speed) || 1));
              const d = m.type === 'image' ? (mediaItems.length === 1 ? (hasTemporalFilter ? 4 : 3) : Math.max(2, Number(m.duration) || 8)) : Math.max(1, Number(m.duration) || 10);
              return acc + d / spd;
            }, 0);
            const introExtraSec = introMedia
              ? Math.max(0.5, Number(introMedia.duration || 5) / Math.max(0.25, Number(introMedia.speed || 1)))
              : 0;
            const stage1CycleSec = canPreBakePlaylistNowPlaying || canPreBakeSpectrumPlaylist
              ? nowPlayingCycleDur
              : Math.max(2, totalMediaCycleSec || 4) + introExtraSec;
            const stage1Complexity =
              1 +
              (effectsConfig?.seamlessTransition ? 0.22 : 0) +
              (effectsConfig?.filterStyle && effectsConfig.filterStyle !== 'none' ? 0.22 : 0) +
              (effectsConfig?.vignette ? 0.12 : 0) +
              (effectsConfig?.beatReactiveZoom ? 0.48 : 0) +
              (hasLogoOverlayActive ? 0.08 : 0) +
              (hasParticles ? 0.22 : 0) +
              (hasTimestampActive ? 0.12 : 0);
            const isCbrLikelyCpu = renderConfig.compressionMode === 'cbr' && (renderConfig.hardwareAcceleration === 'qsv' || (renderConfig.hardwareAcceleration === 'auto' && !hwProfile.hasOptimalGpu));
            const hwMultStage1 = useGpuAcc && !isCbrLikelyCpu ? 0.42 : cpuSpeedFactor;
            const cycleBaseRate = isSingleStillImage ? 0.42 : 0.62;
            const stage1Base = Math.max(1.5, stage1CycleSec * cycleBaseRate * fpsFactor * rFactor * pFactor * compFactor * stage1Complexity * hwMultStage1);
            const stage1Min = 1.5 + stage1Base * 0.72;
            const stage1Max = 4 + stage1Base * 1.45;

            const audEst = estimateAudioPrepSec(true);
            const fastStartExtra = targetSec <= 300 ? targetSec / 100 : 0;
            // Stage 2: instant -c:v copy + -c:a copy when audio is pre-baked (disk I/O bound: ~80x–280x realtime)
            const muxMin = (targetSec / 260 + fastStartExtra * 0.5) * diskResFactor + 1.5;
            const muxMax = (targetSec / 75 + fastStartExtra * 1.4) * diskResFactor + 4.5;

            minEstSec = Math.max(4, Math.round(audEst.min + stage1Min + muxMin));
            maxEstSec = Math.max(minEstSec + 6, Math.round(audEst.max + stage1Max + muxMax));
          } else {
            engineModeLabel = 'Full Re-Encode Tiap Frame';
            const hwFactor = useGpuAcc ? 0.45 : 1.05 * cpuSpeedFactor;
            const overlayPenalty =
              1 +
              (useHeavyFftSpectrum ? 0.32 : useFastLoopSpectrum ? 0.06 : 0) +
              (activeTextsCount > 0 ? 0.08 : 0) +
              (hasDynamicTimestamp ? 0.08 : 0) +
              (hasTemporalFilter ? 0.2 : 0) +
              (effectsConfig?.beatReactiveZoom ? 0.45 : 0) +
              (effectsConfig?.vignette ? 0.12 : 0) +
              (hasLogoOverlayActive ? 0.06 : 0) +
              (masteringConfig?.enabled ? 0.08 : 0);

            const baseSeconds = targetSec * 0.68 * hwFactor * pFactor * compFactor * rFactor * fpsFactor * overlayPenalty;
            minEstSec = Math.max(5, Math.round(baseSeconds * 0.72));
            maxEstSec = Math.max(minEstSec + 8, Math.round(baseSeconds * 1.65));
          }

          return (
            <div
              className={`p-3.5 rounded-xl border flex flex-col gap-2 text-xs ${
                isPureStreamCopy || isPreBakeEligible
                  ? 'bg-emerald-500/5 border-emerald-500/30'
                  : 'bg-amber-500/10 border-amber-500/40'
              }`}
            >
              <p className="text-[11px] font-medium text-neutral-300 border-b border-neutral-800/70 pb-1.5">
                Durasi tergantung pada fitur yang digunakan, Target Durasi Video, dan Spesifikasi Komputer
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-neutral-100">
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 ${
                      isPureStreamCopy || isPreBakeEligible ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  />
                  <span>Peringatan Perkiraan Durasi Render ({engineModeLabel})</span>
                </div>
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-neutral-950 border border-neutral-800 font-mono font-bold text-amber-300">
                  <Timer className="w-3.5 h-3.5 text-amber-400" />
                  <span>Estimasi: {formatEstimatedRange(minEstSec, maxEstSec)}</span>
                  <span className="text-[10px] text-neutral-500 font-normal">
                    (Video {formatSecondsToTime(targetSec, true)})
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-neutral-300 leading-relaxed">
                {isPureStreamCopy
                  ? 'Semua efek/overlay berat nonaktif — render berjalan dengan Stream Copy (-c:v copy) sehingga jauh lebih cepat.'
                  : isPreBakeEligible
                  ? 'Hanya 1 siklus visual yang di-encode lalu digandakan dengan Stream Copy (-c:v copy). Fitur dinamis berat tidak aktif sehingga render tetap cepat.'
                  : 'Beberapa fitur visual aktif memaksa render Full Re-Encode pada setiap frame sepanjang durasi video. Durasi render akan bergantung pada CPU/GPU dan panjang video.'}
              </p>

              {factorList.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {factorList.map((f, idx) => (
                    <span
                      key={idx}
                      title={f.note}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-medium ${
                        f.impact === 'heavy'
                          ? 'bg-red-500/15 border-red-500/35 text-red-200'
                          : f.impact === 'medium'
                          ? 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                          : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          f.impact === 'heavy'
                            ? 'bg-red-400'
                            : f.impact === 'medium'
                            ? 'bg-amber-400'
                            : 'bg-emerald-400'
                        }`}
                      />
                      <span>{f.label}:</span>
                      <span className="opacity-80">{f.note}</span>
                    </span>
                  ))}
                </div>
              ) : (
                <div className="text-[10px] text-emerald-300">
                  Tidak ada efek atau overlay tambahan yang membebani durasi render.
                </div>
              )}
            </div>
          );
        })()}

        {murotalConfig?.subtitleEnabled && murotalConfig.cues.length > 0 && onChangeMurotalSubtitleMode && (
          <div className="p-3 bg-neutral-950/90 border border-neutral-800 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-col gap-0.5 min-w-0">
              <span className="font-bold text-neutral-100">Mode Subtitle Murotal ({murotalConfig.cues.length} ayat)</span>
              <span className="text-[11px] text-neutral-400">
                {murotalConfig.subtitleMode === 'softsub'
                  ? 'Softsub: Super cepat (Hybrid Stream Copy -c:v copy), ditanam sebagai CC + file .srt.'
                  : 'Hardsub: Teks Arab & terjemahan nempel permanen di video HD (ASS Turbo Multi-Worker · tanpa perlu nyalakan CC).'}
              </span>
            </div>
            <div className="inline-flex items-center p-1 rounded-lg bg-neutral-900 border border-neutral-800 text-[11px] font-semibold shrink-0">
              <button
                type="button"
                disabled={isRendering}
                onClick={() => onChangeMurotalSubtitleMode('hardsub')}
                className={`px-3 py-1.5 rounded-md transition-colors ${
                  murotalConfig.subtitleMode !== 'softsub'
                    ? 'bg-amber-500 text-neutral-950 font-bold'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Hardsub (Nempel HD)
              </button>
              <button
                type="button"
                disabled={isRendering}
                onClick={() => onChangeMurotalSubtitleMode('softsub')}
                className={`px-3 py-1.5 rounded-md transition-colors ${
                  murotalConfig.subtitleMode === 'softsub'
                    ? 'bg-cyan-500 text-neutral-950 font-bold'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Softsub (Stream Copy)
              </button>
            </div>
          </div>
        )}

        {renderError && (
          <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg flex items-start gap-2 text-xs text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
            <span>{renderError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {!isRendering ? (
              <button
                onClick={handleStartRender}
                className="flex items-center gap-2 px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-xs rounded-lg transition-colors shadow-lg shadow-amber-500/20"
              >
                <Play className="w-4 h-4 fill-neutral-950" />
                <span>Mulai Render Video Sekarang</span>
              </button>
            ) : (
              <button
                onClick={handleCancelRender}
                className="flex items-center gap-2 px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white font-bold text-xs rounded-lg transition-colors"
              >
                <Square className="w-3.5 h-3.5 fill-white" />
                <span>Batalkan Render</span>
              </button>
            )}

            {isRenderComplete && (
              <>
                {isDesktopEnvironment ? (
                  <button
                    onClick={handleOpenOutputFolder}
                    className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-lg transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Buka Folder Hasil</span>
                  </button>
                ) : (
                  completedJobId && (
                    <>
                      <button
                        onClick={handleSaveRenderedToBrowserHandle}
                        disabled={isDownloadingOutput}
                        className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold text-xs rounded-lg transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isDownloadingOutput && downloadProgressText ? downloadProgressText : 'Simpan Video ke PC'}</span>
                      </button>
                      {completedHasSoftsubSrt && (
                        <button
                          onClick={handleSaveSoftsubSrt}
                          disabled={isDownloadingOutput}
                          className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-60 text-amber-300 border border-amber-500/30 font-semibold text-xs rounded-lg transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Unduh .SRT</span>
                        </button>
                      )}
                    </>
                  )
                )}
                <button
                  onClick={onNavigateToYouTube}
                  className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-500 text-white font-semibold text-xs rounded-lg transition-colors shadow-lg shadow-red-600/20"
                >
                  <span>Lanjut ke Upload YouTube Otomatis &rarr;</span>
                </button>
              </>
            )}
          </div>

          <button
            onClick={() => setShowAdvancedCli(!showAdvancedCli)}
            className="flex items-center gap-1 text-[11px] text-neutral-400 hover:text-neutral-200 transition-colors"
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Opsi Lanjutan (Export Script CLI)</span>
            {showAdvancedCli ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Success Summary Banner */}
        {isRenderComplete && completedOutputPath && (
          <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-300">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="truncate">
                Berhasil disimpan: <strong className="text-white font-mono">{completedOutputPath}</strong>
                {completedFileSizeMB && ` (${completedFileSizeMB} MB)`}
              </span>
            </div>
          </div>
        )}

        {/* Progress Bar */}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-400">
            <span className="font-medium text-neutral-200">
              {isRendering
                ? `FFmpeg Sedang Merender Langsung... (Speed: ${renderSpeed})`
                : isRenderComplete
                ? `Render Direct FFmpeg Selesai 100%! (Waktu Render: ${formatRealTimeDuration(completedElapsedMs)})`
                : 'Siap Merender Langsung di Aplikasi'}
            </span>
            <div className="flex items-center gap-3">
              {(isRendering || isRenderComplete) && (
                <span className="font-mono text-cyan-300 text-[11px] flex items-center gap-1">
                  <Timer className="w-3.5 h-3.5" />
                  <span>
                    Durasi Render: {formatRealTimeDuration(isRendering ? elapsedRenderMs : completedElapsedMs)}
                  </span>
                </span>
              )}
              {isRendering && renderProgress >= 5 && renderProgress < 99 && elapsedRenderMs >= 4000 && (
                <span className="font-mono text-amber-300 text-[11px] px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/25">
                  Sisa: ~{formatRealTimeDuration(Math.max(1000, Math.round((elapsedRenderMs * (100 - renderProgress)) / renderProgress)))}
                </span>
              )}
              <span className="font-mono text-amber-400 font-bold">{renderProgress}%</span>
            </div>
          </div>

          <div className="w-full h-3 bg-neutral-950 rounded-full overflow-hidden border border-neutral-800 p-0.5">
            <div
              className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 rounded-full transition-all duration-300"
              style={{ width: `${renderProgress}%` }}
            />
          </div>
        </div>

        {/* Real-time FFmpeg Engine Logs */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px] text-neutral-500">
            <div className="flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-neutral-400" />
              <span>Direct FFmpeg Engine Logs (Tanpa CMD Eksternal)</span>
            </div>
            <span className="font-mono">Speed: {renderSpeed}</span>
          </div>

          <div
            ref={logContainerRef}
            className="h-40 bg-neutral-950 border border-neutral-800 rounded-lg p-3 font-mono text-[11px] text-neutral-300 overflow-y-auto flex flex-col gap-1 select-text"
          >
            {renderLogs.map((log, i) => (
              <div key={i} className="leading-relaxed break-all">
                {log.startsWith('[COMPLETE]') ? (
                  <span className="text-emerald-400 font-bold">{log}</span>
                ) : log.startsWith('[ERROR]') || log.startsWith('[WARNING]') ? (
                  <span className="text-red-400 font-bold">{log}</span>
                ) : log.startsWith('[FFMPEG READY]') || log.startsWith('[METADATA]') ? (
                  <span className="text-cyan-400">{log}</span>
                ) : (
                  <span className="text-neutral-400">{log}</span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Optional Collapsible CLI Export Section */}
        {showAdvancedCli && (
          <div className="flex flex-col gap-2 pt-3 border-t border-neutral-800">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-neutral-400 font-medium">Preview Perintah &amp; Export Batch Script (Opsional):</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleCopyCommand}
                  className="flex items-center gap-1 px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-[11px] font-semibold rounded border border-neutral-700"
                >
                  {copiedCmd ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedCmd ? 'Tersalin!' : 'Copy CLI'}</span>
                </button>
                <button
                  onClick={() => downloadFile(ffmpegData.batScript, 'render_loop.bat', 'text/plain')}
                  className="flex items-center gap-1 px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-[11px] text-neutral-200 rounded"
                >
                  <Download className="w-3 h-3" />
                  <span>.bat</span>
                </button>
                <button
                  onClick={() => downloadFile(ffmpegData.shScript, 'render_loop.sh', 'text/plain')}
                  className="flex items-center gap-1 px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-[11px] text-neutral-200 rounded"
                >
                  <Download className="w-3 h-3" />
                  <span>.sh</span>
                </button>
              </div>
            </div>
            <pre className="p-3 bg-neutral-950 border border-neutral-800 rounded-lg text-[11px] font-mono text-amber-300 overflow-x-auto whitespace-pre-wrap break-all select-all">
              {ffmpegData.command}
            </pre>
          </div>
        )}
      </div>

      {/* Popup Modal "Render Selesai" dengan Durasi Render Real-Time & Buka Output Folder */}
      {showCompletePopup && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-neutral-900 border border-emerald-500/40 rounded-2xl shadow-2xl p-6 flex flex-col gap-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white">Render Selesai!</h3>
                  <p className="text-xs text-emerald-300">Video berhasil diekspor 100% oleh Direct FFmpeg Engine.</p>
                </div>
              </div>
              <button
                onClick={() => setShowCompletePopup(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-1">
                <span className="text-[10px] uppercase tracking-wider text-neutral-400">Durasi Render Real-Time</span>
                <span className="text-sm font-bold font-mono text-cyan-300 flex items-center gap-1.5">
                  <Timer className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>{formatRealTimeDuration(completedElapsedMs)}</span>
                </span>
              </div>
              <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-1">
                <span className="text-[10px] uppercase tracking-wider text-neutral-400">Durasi &amp; Ukuran Video</span>
                <span className="text-sm font-bold font-mono text-amber-300">
                  {formatSecondsToTime(ffmpegData.estimatedDurationSec, true)}
                  {completedFileSizeMB ? ` · ${completedFileSizeMB} MB` : ''}
                </span>
              </div>
            </div>

            {completedOutputPath && (
              <div className="p-3 bg-neutral-950/80 border border-neutral-800 rounded-xl flex flex-col gap-1 text-xs">
                <span className="text-[10px] text-neutral-400">Lokasi File Output:</span>
                <span className="font-mono text-[11px] text-neutral-200 break-all select-all">{completedOutputPath}</span>
              </div>
            )}

            {folderOpenNotice && (
              <div className="px-3 py-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-[11px] text-emerald-300 font-mono break-all">
                {folderOpenNotice}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-neutral-800">
              <button
                onClick={() => setShowCompletePopup(false)}
                className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold rounded-lg transition-colors"
              >
                Tutup
              </button>

              {!isDesktopEnvironment && completedJobId && (
                <>
                  {completedHasSoftsubSrt && (
                    <button
                      onClick={handleSaveSoftsubSrt}
                      disabled={isDownloadingOutput}
                      className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-60 text-amber-300 border border-amber-500/35 text-xs font-bold rounded-lg transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Simpan .SRT</span>
                    </button>
                  )}
                  <button
                    onClick={handleSaveRenderedToBrowserHandle}
                    disabled={isDownloadingOutput}
                    className="flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-neutral-950 text-xs font-bold rounded-lg transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isDownloadingOutput && downloadProgressText ? downloadProgressText : 'Simpan Video'}</span>
                  </button>
                </>
              )}

              <button
                onClick={handleOpenOutputFolder}
                className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg transition-colors shadow-lg shadow-emerald-600/20"
              >
                <FolderOpen className="w-4 h-4" />
                <span>Buka Output Folder</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
