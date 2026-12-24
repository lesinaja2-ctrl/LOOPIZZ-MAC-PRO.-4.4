import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, Volume2, VolumeX, Maximize2, Camera, Sparkles, Move } from 'lucide-react';
import { MediaItem, IntroMediaItem, AudioTrack, SpectrumConfig, TextOverlay, LogoOverlayConfig, VideoEffectsConfig, TimestampConfig, AutoLyricsConfig, MurotalWorkspaceConfig } from '../types';
import { studioAudio } from '../utils/audioEngine';
import { formatSecondsToTime, TrackTimestamp } from '../utils/timeFormat';
import { drawMurotalSubtitleLayer } from '../utils/murotalCanvas';

interface CanvasPreviewProps {
  mediaItems: MediaItem[];
  activeMediaIndex: number;
  introMedia?: IntroMediaItem | null;
  isPlayingIntro?: boolean;
  currentAudioTrack: AudioTrack | null;
  spectrumConfig: SpectrumConfig;
  textOverlays: TextOverlay[];
  logoConfig?: LogoOverlayConfig;
  onUpdateLogoConfig?: (updated: Partial<LogoOverlayConfig>) => void;
  effectsConfig: VideoEffectsConfig;
  timestampConfig: TimestampConfig;
  onUpdateTimestampConfig: (updated: Partial<TimestampConfig>) => void;
  lyricsConfig?: AutoLyricsConfig;
  allTimestamps: TrackTimestamp[];
  currentTrackIndex: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  currentTime: number;
  totalDuration: number;
  onSeek: (seconds: number) => void;
  globalPlayheadSec?: number;
  murotalConfig?: MurotalWorkspaceConfig;
  onRequestVideoProxy?: (mediaId: string, isIntro: boolean) => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  opacity: number;
  color: string;
  angle: number;
  char?: string;
  depth?: number;
  phase?: number;
  twinkle?: boolean;
  fastTwinkle?: boolean;
  softGlow?: boolean;
  isBokeh?: boolean;
  shape?: 'star4' | 'crystal' | 'confetti' | 'neon_heart' | 'solar_orb' | 'bright_streak';
}

export const CanvasPreview: React.FC<CanvasPreviewProps> = ({
  mediaItems,
  activeMediaIndex,
  introMedia = null,
  isPlayingIntro = false,
  currentAudioTrack,
  spectrumConfig,
  textOverlays,
  logoConfig,
  onUpdateLogoConfig,
  effectsConfig,
  timestampConfig,
  onUpdateTimestampConfig,
  lyricsConfig,
  allTimestamps,
  currentTrackIndex,
  isPlaying,
  onTogglePlay,
  currentTime,
  totalDuration,
  onSeek,
  globalPlayheadSec,
  murotalConfig,
  onRequestVideoProxy,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRefA = useRef<HTMLVideoElement | null>(null);
  const videoRefB = useRef<HTMLVideoElement | null>(null);
  const introVideoRef = useRef<HTMLVideoElement | null>(null);
  const introImageRef = useRef<HTMLImageElement | null>(null);
  const directStreamImgRef = useRef<HTMLImageElement | null>(null);
  const introDirectStreamImgRef = useRef<HTMLImageElement | null>(null);
  const directAudioRef = useRef<HTMLAudioElement | null>(null);
  const introDirectAudioRef = useRef<HTMLAudioElement | null>(null);
  const lastDirectFrameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeSlotRef = useRef<0 | 1>(0);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const prevSnapshotCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const transitionRef = useRef<{ active: boolean; startMs: number; durationMs: number }>({
    active: false,
    startMs: 0,
    durationMs: 1500,
  });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const lastParticleTimeRef = useRef<number>(performance.now());
  const fountainParticlesRef = useRef<{ x: number; y: number; vx: number; vy: number; life: number; color: string }[]>([]);
  const animFrameRef = useRef<number | null>(null);
  const vinylAngleRef = useRef<number>(0);

  const [isMuted, setIsMuted] = useState(false);
  const [zoomScale, setZoomScale] = useState(1.0);
  const [playlistMediaIndex, setPlaylistMediaIndex] = useState(activeMediaIndex);
  const [directAnchorSec, setDirectAnchorSec] = useState(0);
  const [introDirectAnchorSec, setIntroDirectAnchorSec] = useState(0);
  const [nativeVideoErrored, setNativeVideoErrored] = useState(false);
  const [nativeIntroErrored, setNativeIntroErrored] = useState(false);
  const directAnchorTimingRef = useRef<{ wasPlaying: boolean; startedAtMs: number; offsetSec: number }>({
    wasPlaying: false,
    startedAtMs: performance.now(),
    offsetSec: 0,
  });
  const introDirectAnchorTimingRef = useRef<{ wasPlaying: boolean; startedAtMs: number; offsetSec: number }>({
    wasPlaying: false,
    startedAtMs: performance.now(),
    offsetSec: 0,
  });

  // Mouse drag & resize interaction for timestamp & logo overlays on preview
  const isDraggingTimestampRef = useRef(false);
  const isResizingTimestampRef = useRef(false);
  const isDraggingLogoRef = useRef(false);
  const isResizingLogoRef = useRef(false);
  const didInteractTimestampRef = useRef(false);
  const dragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const resizeStartRef = useRef<{ mouseX: number; mouseY: number; startScale: number; baseW: number; baseH: number }>({
    mouseX: 0,
    mouseY: 0,
    startScale: 1.0,
    baseW: 320,
    baseH: 54,
  });
  const logoResizeStartRef = useRef<{ mouseX: number; mouseY: number; startWidthPercent: number; startBoxW: number; startBoxH: number }>({
    mouseX: 0,
    mouseY: 0,
    startWidthPercent: 14,
    startBoxW: 180,
    startBoxH: 180,
  });
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const [logoImgVersion, setLogoImgVersion] = useState(0);
  const [isHoveringTimestamp, setIsHoveringTimestamp] = useState(false);
  const [isHoveringLogo, setIsHoveringLogo] = useState(false);
  const [timestampHoverMode, setTimestampHoverMode] = useState<'none' | 'move' | 'resize'>('none');

  // Preload uploaded logo image into an HTMLImageElement for smooth 60fps canvas rendering
  useEffect(() => {
    const url = logoConfig?.url;
    if (!url) {
      logoImgRef.current = null;
      setLogoImgVersion((v) => v + 1);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      logoImgRef.current = img;
      setLogoImgVersion((v) => v + 1);
    };
    img.onerror = () => {
      logoImgRef.current = null;
      setLogoImgVersion((v) => v + 1);
    };
    img.src = url;
  }, [logoConfig?.url]);

  const getLogoComputedBox = (cw: number, ch: number, cfg?: LogoOverlayConfig) => {
    if (!cfg || !cfg.enabled || !cfg.url) return null;
    const widthPct = Math.max(4, Math.min(60, Number(cfg.widthPercent) || 14));
    const ratio = Math.max(0.15, Math.min(10, Number(cfg.aspectRatio) || 1));
    const boxW = Math.max(24, (cw * widthPct) / 100);
    const boxH = Math.max(20, boxW / ratio);
    const x = Math.max(0, Math.min(cw - boxW, (cw * (Number(cfg.x) || 0)) / 100));
    const y = Math.max(0, Math.min(ch - boxH, (ch * (Number(cfg.y) || 0)) / 100));
    return { x, y, width: boxW, height: boxH };
  };

  const activeMedia = mediaItems[playlistMediaIndex] || mediaItems[activeMediaIndex] || null;
  const showingIntro = Boolean(introMedia && isPlayingIntro);

  const introTimeRef = useRef<number>(currentTime);
  const prevShowingIntroRef = useRef<boolean>(showingIntro);
  useEffect(() => {
    if (showingIntro) {
      introTimeRef.current = currentTime;
    }
  }, [showingIntro, currentTime]);

  const captureCurrentMediaSnapshot = (forceIntro = false) => {
    const srcCanvas = canvasRef.current;
    if (!srcCanvas) return;
    if (!prevSnapshotCanvasRef.current) {
      const off = document.createElement('canvas');
      off.width = 1280;
      off.height = 720;
      prevSnapshotCanvasRef.current = off;
    }
    const offCtx = prevSnapshotCanvasRef.current.getContext('2d');
    if (offCtx) {
      offCtx.clearRect(0, 0, 1280, 720);
      // Draw only raw active media (or Intro) into snapshot so overlays don't ghost double
      if ((forceIntro || showingIntro) && introMedia) {
        if (introMedia.type === 'video' && introVideoRef.current && introVideoRef.current.readyState >= 2) {
          offCtx.drawImage(introVideoRef.current, 0, 0, 1280, 720);
        } else if (introMedia.type === 'image' && introImageRef.current && introImageRef.current.complete) {
          offCtx.drawImage(introImageRef.current, 0, 0, 1280, 720);
        } else {
          offCtx.drawImage(srcCanvas, 0, 0, 1280, 720);
        }
        return;
      }
      const v = activeSlotRef.current === 0 ? videoRefA.current : videoRefB.current;
      const prevItem = mediaItems[playlistMediaIndex] || null;
      if (prevItem?.type === 'video' && v && v.readyState >= 2) {
        offCtx.drawImage(v, 0, 0, 1280, 720);
      } else if (prevItem?.type === 'image' && imageRef.current && imageRef.current.complete) {
        offCtx.drawImage(imageRef.current, 0, 0, 1280, 720);
      } else {
        offCtx.drawImage(srcCanvas, 0, 0, 1280, 720);
      }
    }
  };

  // Trigger smooth crossfade if user skips from Intro directly to a Main Media item before natural crossfade window
  useEffect(() => {
    const wasShowingIntro = prevShowingIntroRef.current;
    prevShowingIntroRef.current = showingIntro;
    if (wasShowingIntro && !showingIntro && introMedia && effectsConfig.introSeamlessTransition && mediaItems.length > 0) {
      const introSpd = Math.max(0.25, Number(introMedia.speed || 1));
      const introEffDur = Math.max(0.5, Number(introMedia.duration || 5) / introSpd);
      const reqFade = Math.max(0.3, Number(effectsConfig.introCrossfadeDuration ?? effectsConfig.crossfadeDuration ?? 1.5));
      const introFadeDur = Math.min(reqFade, introEffDur * 0.45);
      // Only trigger snapshot crossfade if we exited Intro BEFORE the live crossfade window completed
      if (introTimeRef.current < Math.max(0, introEffDur - 0.15)) {
        captureCurrentMediaSnapshot(true);
        transitionRef.current = {
          active: true,
          startMs: performance.now(),
          durationMs: Math.max(400, introFadeDur * 1000),
        };
      }
    }
  }, [showingIntro, introMedia, mediaItems.length, effectsConfig.introSeamlessTransition, effectsConfig.introCrossfadeDuration, effectsConfig.crossfadeDuration]);

  // Sync manual selection from MediaInputPanel
  useEffect(() => {
    if (activeMediaIndex !== playlistMediaIndex) {
      if (effectsConfig.seamlessTransition && mediaItems.length > 0) {
        captureCurrentMediaSnapshot();
        transitionRef.current = {
          active: true,
          startMs: performance.now(),
          durationMs: Math.max(400, (effectsConfig.crossfadeDuration || 1.5) * 1000),
        };
      }
      setPlaylistMediaIndex(activeMediaIndex);
    }
  }, [activeMediaIndex]);

  useEffect(() => {
    activeSlotRef.current = 0;
  }, [activeMedia?.id]);

  // Auto-advance multi-media playlist with seamless crossfade during preview playback (all main media loops)
  useEffect(() => {
    if (!isPlaying || showingIntro || mediaItems.length <= 1 || !activeMedia) return;
    const spd = Math.max(0.25, Number(activeMedia.speed || 1));
    const baseDur = activeMedia.type === 'image' ? Math.max(2, activeMedia.duration || 8) : Math.max(2, activeMedia.duration || 10);
    const effMs = Math.max(1000, (baseDur / spd) * 1000);

    const timer = setTimeout(() => {
      const nextIdx = (playlistMediaIndex + 1) % mediaItems.length;

      if (effectsConfig.seamlessTransition) {
        captureCurrentMediaSnapshot();
        transitionRef.current = {
          active: true,
          startMs: performance.now(),
          durationMs: Math.max(400, (effectsConfig.crossfadeDuration || 1.5) * 1000),
        };
      }
      setPlaylistMediaIndex(nextIdx);
    }, effMs);

    return () => clearTimeout(timer);
  }, [isPlaying, showingIntro, playlistMediaIndex, mediaItems, activeMedia, effectsConfig.seamlessTransition, effectsConfig.crossfadeDuration]);

  // Initialize particles when particle type or density changes
  useEffect(() => {
    if (effectsConfig.particleType === 'none') {
      particlesRef.current = [];
      return;
    }

    const pType = effectsConfig.particleType;
    const baseCount =
      pType === 'mystic_fog'
        ? Math.min(24, Math.max(8, Math.floor(5 * effectsConfig.particleDensity)))
        : pType === 'floating_lanterns'
        ? Math.min(40, Math.max(8, Math.floor(7 * effectsConfig.particleDensity)))
        : pType === 'raindrops_glass'
        ? Math.min(60, Math.max(12, Math.floor(12 * effectsConfig.particleDensity)))
        : Math.min(110, Math.max(16, Math.floor(24 * effectsConfig.particleDensity)));
    const newParticles: Particle[] = [];
    const width = 1280;
    const height = 720;
    const speed = Math.max(0.2, effectsConfig.particleSpeed || 1.0);

    const leafPalette = ['#e8743b', '#d97706', '#eab308', '#c2410c'];
    const prismPalette = ['#fbcfe8', '#bae6fd', '#fde68a', '#ddd6fe', '#a7f3d0'];
    const auroraPalette = ['#5eead4', '#38bdf8', '#a78bfa', '#67e8f9'];
    const neonPalette = ['#22d3ee', '#e879f9', '#38bdf8', '#f472b6'];
    const rainbowVividPalette = ['#ff3b9a', '#00f5ff', '#ffe600', '#7cff00', '#c084fc', '#ff7a00', '#ffffff'];
    const goldBrightPalette = ['#ffffff', '#fff7b2', '#fde047', '#fbbf24', '#f59e0b'];
    const diamondPalette = ['#ffffff', '#e0f2fe', '#67e8f9', '#fef08a', '#f5d0fe'];
    const fireworkPalette = ['#ff2e88', '#00e5ff', '#ffd60a', '#a3e635', '#ff6b35', '#ffffff'];
    const confettiPalette = ['#ff3366', '#00e5ff', '#ffe600', '#39ff14', '#c084fc', '#ff7b00', '#ff66c4'];
    const plasmaPalette = ['#00ffff', '#ff00ff', '#60a5fa', '#ffffff', '#38bdf8'];
    const fairyPalette = ['#fff066', '#66ffff', '#ff80df', '#a3ff99', '#ffffff', '#ffd166'];
    const solarPalette = ['#fff3b0', '#ffd166', '#ff9f1c', '#fbbf24', '#ff7b54'];

    for (let i = 0; i < baseCount; i++) {
      const depth = Math.random(); // <0.35 far, 0.35..0.78 mid, >=0.78 near bokeh
      const depthSize = depth < 0.35 ? 0.58 + depth * 0.6 : depth < 0.78 ? 0.92 : 1.32 + (depth - 0.78) * 0.85;
      const depthAlpha = depth < 0.35 ? 0.42 : depth < 0.78 ? 0.74 : 0.44;
      const depthSpeed = depth < 0.35 ? 0.7 : depth < 0.78 ? 1.0 : 1.2;
      const phase = Math.random() * Math.PI * 2;
      const outOfFocus = depth < 0.25 || depth >= 0.82;

      if (pType === 'rain') {
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: -0.9 * speed * depthSpeed,
          vy: (5.5 + Math.random() * 4.0) * speed * depthSpeed,
          size: (0.9 + Math.random() * 0.9) * depthSize,
          opacity: (0.2 + Math.random() * 0.26) * depthAlpha,
          color: '#bae6fd',
          angle: 0,
          depth,
          phase,
          softGlow: true,
        });
      } else if (pType === 'snow') {
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.45 * speed,
          vy: (0.6 + Math.random() * 0.7) * speed * depthSpeed,
          size: (1.8 + Math.random() * 2.8) * depthSize,
          opacity: (0.36 + Math.random() * 0.4) * depthAlpha,
          color: '#f8fafc',
          angle: Math.random() * Math.PI,
          depth,
          phase,
          softGlow: outOfFocus || Math.random() > 0.35,
        });
      } else if (pType === 'ash_embers') {
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.35) * 0.5 * speed,
          vy: (0.5 + Math.random() * 0.6) * speed * depthSpeed,
          size: (2.0 + Math.random() * 2.8) * depthSize,
          opacity: (0.34 + Math.random() * 0.34) * depthAlpha,
          color: Math.random() > 0.3 ? '#cbd5e1' : '#94a3b8',
          angle: Math.random() * Math.PI * 2,
          depth,
          phase,
          softGlow: outOfFocus,
        });
      } else if (pType === 'sakura_petals' || pType === 'lavender_petals') {
        const isLav = pType === 'lavender_petals';
        const pal = isLav ? ['#d8b4fe', '#c084fc', '#e9d5ff'] : ['#fbcfe8', '#f9a8d4', '#fce7f3'];
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (0.45 + Math.random() * 0.7) * speed * depthSpeed,
          vy: (0.55 + Math.random() * 0.65) * speed * depthSpeed,
          size: (3.8 + Math.random() * 3.8) * depthSize,
          opacity: (0.42 + Math.random() * 0.34) * depthAlpha,
          color: pal[Math.floor(Math.random() * pal.length)],
          angle: Math.random() * Math.PI * 2,
          depth,
          phase,
        });
      } else if (pType === 'falling_leaves') {
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.45) * 0.9 * speed * depthSpeed,
          vy: (0.6 + Math.random() * 0.75) * speed * depthSpeed,
          size: (4.4 + Math.random() * 4.4) * depthSize,
          opacity: (0.48 + Math.random() * 0.3) * depthAlpha,
          color: leafPalette[Math.floor(Math.random() * leafPalette.length)],
          angle: Math.random() * Math.PI * 2,
          depth,
          phase,
        });
      } else if (pType === 'dandelion_seeds') {
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (0.35 + Math.random() * 0.45) * speed * depthSpeed,
          vy: -(0.35 + Math.random() * 0.55) * speed * depthSpeed,
          size: (4.5 + Math.random() * 4.0) * depthSize,
          opacity: (0.4 + Math.random() * 0.34) * depthAlpha,
          color: '#f8fafc',
          angle: 0,
          depth,
          phase,
        });
      } else if (pType === 'floating_hearts') {
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.45 * speed,
          vy: -(0.55 + Math.random() * 0.65) * speed * depthSpeed,
          size: (6 + Math.random() * 6) * depthSize,
          opacity: (0.32 + Math.random() * 0.36) * depthAlpha,
          color: Math.random() > 0.4 ? '#fb7185' : '#f43f5e',
          angle: 0,
          depth,
          phase,
        });
      } else if (pType === 'floating_lanterns') {
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.35 * speed,
          vy: -(0.45 + Math.random() * 0.5) * speed * depthSpeed,
          size: (7 + Math.random() * 8) * depthSize,
          opacity: (0.55 + Math.random() * 0.35) * depthAlpha,
          color: Math.random() > 0.4 ? '#fbbf24' : '#fb923c',
          angle: 0,
          depth,
          phase,
          twinkle: true,
          softGlow: true,
        });
      } else if (pType === 'fire_embers') {
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.7 * speed,
          vy: -(0.85 + Math.random() * 1.15) * speed * depthSpeed,
          size: (2.0 + Math.random() * 2.8) * depthSize,
          opacity: (0.55 + Math.random() * 0.35) * depthAlpha,
          color: Math.random() > 0.35 ? '#fbbf24' : '#f97316',
          angle: 0,
          depth,
          phase,
          twinkle: true,
          softGlow: true,
        });
      } else if (pType === 'matrix_rain') {
        const chars = '0123456789ABCDEF$#@*+';
        newParticles.push({
          x: Math.floor(Math.random() * (width / 24)) * 24 + 8,
          y: Math.random() * height,
          vx: 0,
          vy: (2.0 + Math.random() * 2.4) * speed * depthSpeed,
          size: 13 * (depth < 0.35 ? 0.85 : 1),
          opacity: (0.36 + Math.random() * 0.42) * depthAlpha,
          color: '#4ade80',
          angle: 0,
          char: chars[Math.floor(Math.random() * chars.length)],
          depth,
          phase,
        });
      } else if (pType === 'cosmic_meteors' || pType === 'neon_sparks') {
        const isNeon = pType === 'neon_sparks';
        newParticles.push({
          x: Math.random() * width * 1.3,
          y: Math.random() * height,
          vx: -(4.0 + Math.random() * 3.5) * speed * depthSpeed,
          vy: (2.5 + Math.random() * 2.2) * speed * depthSpeed,
          size: (1.8 + Math.random() * 1.8) * depthSize,
          opacity: (0.5 + Math.random() * 0.36) * depthAlpha,
          color: isNeon ? neonPalette[Math.floor(Math.random() * neonPalette.length)] : '#bae6fd',
          angle: 0,
          depth,
          phase,
          softGlow: true,
        });
      } else if (pType === 'floating_bubbles') {
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.45 * speed,
          vy: -(0.5 + Math.random() * 0.65) * speed * depthSpeed,
          size: (5.5 + Math.random() * 11) * depthSize,
          opacity: (0.2 + Math.random() * 0.25) * depthAlpha,
          color: Math.random() > 0.5 ? '#a5f3fc' : '#e0f2fe',
          angle: 0,
          depth,
          phase,
        });
      } else if (pType === 'raindrops_glass') {
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: 0,
          vy: (0.35 + Math.random() * 0.4) * speed * depthSpeed,
          size: (3.0 + Math.random() * 5.0) * depthSize,
          opacity: (0.22 + Math.random() * 0.22) * depthAlpha,
          color: '#e0f2fe',
          angle: 0,
          depth,
          phase,
        });
      } else if (pType === 'mystic_fog') {
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() > 0.5 ? 1 : -1) * (0.2 + Math.random() * 0.25) * speed,
          vy: (Math.random() - 0.5) * 0.1 * speed,
          size: (70 + Math.random() * 75) * (0.75 + depth * 0.5),
          opacity: 0.06 + Math.random() * 0.06,
          color: Math.random() > 0.5 ? '#cbd5e1' : '#94a3b8',
          angle: 0,
          depth,
          phase,
          softGlow: true,
          twinkle: true,
        });
      } else if (pType === 'diamond_sparkles' || pType === 'sunbeam_sparkles' || pType === 'magic_fairy_dust') {
        const isSun = pType === 'sunbeam_sparkles';
        const isFairy = pType === 'magic_fairy_dust';
        const pal = isSun ? goldBrightPalette : isFairy ? fairyPalette : diamondPalette;
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * (isFairy ? 0.85 : 0.4) * speed * depthSpeed,
          vy: (isSun || isFairy ? -(0.45 + Math.random() * 0.55) : (Math.random() - 0.5) * 0.35) * speed * depthSpeed,
          size: (isSun ? 4.8 + Math.random() * 5.6 : 4.2 + Math.random() * 5.0) * depthSize,
          opacity: Math.min(1.0, (0.72 + Math.random() * 0.28) * Math.max(0.68, depthAlpha * 1.25)),
          color: pal[Math.floor(Math.random() * pal.length)],
          angle: 0,
          depth,
          phase,
          shape: 'star4',
          twinkle: true,
          fastTwinkle: !isSun,
          softGlow: true,
        });
      } else if (pType === 'rainbow_glitter') {
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.5 * speed,
          vy: (0.45 + Math.random() * 0.65) * speed * depthSpeed,
          size: (3.2 + Math.random() * 4.0) * depthSize,
          opacity: Math.min(1.0, (0.75 + Math.random() * 0.25) * Math.max(0.7, depthAlpha * 1.3)),
          color: rainbowVividPalette[Math.floor(Math.random() * rainbowVividPalette.length)],
          angle: 0,
          depth,
          phase,
          shape: Math.random() > 0.32 ? 'star4' : undefined,
          twinkle: true,
          fastTwinkle: true,
          softGlow: true,
        });
      } else if (pType === 'fireworks_burst' || pType === 'electric_plasma') {
        const isPlasma = pType === 'electric_plasma';
        const pal = isPlasma ? plasmaPalette : fireworkPalette;
        const dir = Math.random() * Math.PI * 2;
        const mag = (isPlasma ? 3.8 : 2.8) + Math.random() * 2.8;
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: Math.cos(dir) * mag * speed * depthSpeed,
          vy: Math.sin(dir) * mag * speed * depthSpeed,
          size: (isPlasma ? 2.4 + Math.random() * 2.6 : 2.2 + Math.random() * 2.4) * depthSize,
          opacity: Math.min(1.0, (0.78 + Math.random() * 0.22) * Math.max(0.7, depthAlpha * 1.3)),
          color: pal[Math.floor(Math.random() * pal.length)],
          angle: 0,
          depth,
          phase,
          shape: 'bright_streak',
          twinkle: true,
          fastTwinkle: true,
          softGlow: true,
        });
      } else if (pType === 'neon_confetti') {
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.9 * speed * depthSpeed,
          vy: (0.85 + Math.random() * 0.9) * speed * depthSpeed,
          size: (4.6 + Math.random() * 4.2) * depthSize,
          opacity: Math.min(1.0, (0.82 + Math.random() * 0.18) * Math.max(0.72, depthAlpha * 1.25)),
          color: confettiPalette[Math.floor(Math.random() * confettiPalette.length)],
          angle: Math.random() * Math.PI * 2,
          depth,
          phase,
          shape: 'confetti',
        });
      } else if (pType === 'crystal_prism') {
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.45 * speed,
          vy: -(0.45 + Math.random() * 0.55) * speed * depthSpeed,
          size: (5.5 + Math.random() * 5.8) * depthSize,
          opacity: Math.min(1.0, (0.74 + Math.random() * 0.26) * Math.max(0.68, depthAlpha * 1.25)),
          color: diamondPalette[Math.floor(Math.random() * diamondPalette.length)],
          angle: 0,
          depth,
          phase,
          shape: 'crystal',
          twinkle: true,
          softGlow: true,
        });
      } else if (pType === 'cyber_hearts') {
        const heartPal = ['#ff2e93', '#ff6ec7', '#ff4d6d', '#ffd166', '#f472b6'];
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.5 * speed,
          vy: -(0.65 + Math.random() * 0.7) * speed * depthSpeed,
          size: (7.0 + Math.random() * 6.5) * depthSize,
          opacity: Math.min(1.0, (0.76 + Math.random() * 0.24) * Math.max(0.7, depthAlpha * 1.25)),
          color: heartPal[Math.floor(Math.random() * heartPal.length)],
          angle: 0,
          depth,
          phase,
          shape: 'neon_heart',
          twinkle: true,
          softGlow: true,
        });
      } else if (pType === 'solar_flares') {
        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.35 * speed * depthSpeed,
          vy: -(0.32 + Math.random() * 0.4) * speed * depthSpeed,
          size: (16 + Math.random() * 26) * depthSize,
          opacity: Math.min(0.88, (0.42 + Math.random() * 0.34) * Math.max(0.65, depthAlpha * 1.2)),
          color: solarPalette[Math.floor(Math.random() * solarPalette.length)],
          angle: 0,
          depth,
          phase,
          shape: 'solar_orb',
          isBokeh: true,
          twinkle: true,
          softGlow: true,
        });
      } else {
        // Floating glowing ambient particles: dust_stars, dreamy_bokeh, fireflies, sparkle_stars, golden_dust, aurora_orb, prism_bokeh, galaxy_nebula, butterfly_glow
        const isBokeh = pType === 'dreamy_bokeh' || pType === 'prism_bokeh' || pType === 'aurora_orb';
        let color = '#f8fafc';
        if (pType === 'prism_bokeh') color = prismPalette[Math.floor(Math.random() * prismPalette.length)];
        else if (pType === 'dreamy_bokeh') color = Math.random() > 0.5 ? '#bae6fd' : '#fbcfe8';
        else if (pType === 'aurora_orb') color = auroraPalette[Math.floor(Math.random() * auroraPalette.length)];
        else if (pType === 'galaxy_nebula') color = Math.random() > 0.45 ? '#c4b5fd' : '#7dd3fc';
        else if (pType === 'fireflies') color = Math.random() > 0.35 ? '#bef264' : '#fde047';
        else if (pType === 'butterfly_glow') color = Math.random() > 0.5 ? '#f9a8d4' : '#93c5fd';
        else if (pType === 'sparkle_stars') color = Math.random() > 0.4 ? '#fef08a' : '#ffffff';
        else if (pType === 'golden_dust') color = Math.random() > 0.35 ? '#fde68a' : '#fcd34d';

        newParticles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.38 * speed * depthSpeed,
          vy: (Math.random() - 0.5) * 0.32 * speed * depthSpeed,
          size: pType === 'aurora_orb'
            ? (20 + Math.random() * 28) * depthSize
            : isBokeh
            ? (15 + Math.random() * 24) * depthSize
            : (2.0 + Math.random() * 3.2) * depthSize,
          opacity: (isBokeh ? 0.22 + Math.random() * 0.24 : 0.42 + Math.random() * 0.46) * Math.max(0.55, depthAlpha * 1.15),
          color,
          angle: 0,
          depth,
          phase,
          softGlow: true,
          isBokeh,
          twinkle: true,
        });
      }
    }
    particlesRef.current = newParticles;
  }, [effectsConfig.particleType, effectsConfig.particleDensity, effectsConfig.particleSpeed]);

  // Main rendering loop for HTML5 Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    let localZoom = 1.0;
    const freqData = new Uint8Array(128);

    const renderFrame = () => {
      const width = canvas.width;
      const height = canvas.height;

      // 1. Analyze Audio Energy
      let bassEnergy = 0;
      let midEnergy = 0;
      let trebleEnergy = 0;

      if (isPlaying) {
        studioAudio.getAudioData(freqData);
        const energy = studioAudio.getEnergyLevels();
        bassEnergy = energy.bass;
        midEnergy = energy.mid;
        trebleEnergy = energy.treble;
        vinylAngleRef.current += 0.03;
      } else {
        freqData.fill(0);
      }

      // Beat reactive zoom pulse (live bass energy when audio active, smooth rhythmic beat fallback when silent)
      if (effectsConfig.beatReactiveZoom && isPlaying) {
        const beatAmt = Math.max(0.02, (effectsConfig.beatZoomIntensity || 1.06) - 1.0);
        const fallbackPulse = Math.pow(Math.sin(Math.PI * 1.86 * (performance.now() * 0.001)), 4);
        const effectivePulse = bassEnergy > 0.04 ? bassEnergy : fallbackPulse * 0.85;
        const targetZoom = 1.0 + effectivePulse * beatAmt;
        localZoom += (targetZoom - localZoom) * 0.28;
      } else {
        localZoom += (1.0 - localZoom) * 0.2;
      }
      setZoomScale(localZoom);

      ctx.save();
      ctx.clearRect(0, 0, width, height);

      // Apply Beat Zoom Center Transform
      ctx.translate(width / 2, height / 2);
      ctx.scale(localZoom, localZoom);
      ctx.translate(-width / 2, -height / 2);

      // 2. Render Background Media (Video/Image + Live Seamless Crossfade)
      const hasDrawnTransitionSnap =
        transitionRef.current.active &&
        effectsConfig.seamlessTransition &&
        prevSnapshotCanvasRef.current !== null;

      let fgAlpha = 1.0;
      if (hasDrawnTransitionSnap) {
        const elapsedMs = performance.now() - transitionRef.current.startMs;
        const rawT = Math.max(0, Math.min(1, elapsedMs / Math.max(200, transitionRef.current.durationMs)));
        fgAlpha = rawT * rawT * (3 - 2 * rawT);
        ctx.drawImage(prevSnapshotCanvasRef.current!, 0, 0, width, height);
        if (rawT >= 1) {
          transitionRef.current.active = false;
        }
      }

      let drewBaseMedia = false;

      if (showingIntro && introMedia) {
        if (
          introMedia.type === 'video' &&
          introVideoRef.current &&
          introVideoRef.current.readyState >= 2 &&
          introVideoRef.current.videoWidth > 0 &&
          introVideoRef.current.videoHeight > 0
        ) {
          ctx.save();
          ctx.globalAlpha = fgAlpha;
          ctx.drawImage(introVideoRef.current, 0, 0, width, height);
          ctx.restore();
          drewBaseMedia = true;
        } else if (
          introMedia.type === 'video' &&
          introMedia.previewMode === 'direct-stream' &&
          introDirectStreamImgRef.current &&
          introDirectStreamImgRef.current.naturalWidth > 0 &&
          introDirectStreamImgRef.current.naturalHeight > 0
        ) {
          if (!lastDirectFrameCanvasRef.current) {
            lastDirectFrameCanvasRef.current = document.createElement('canvas');
          }
          const cacheCanvas = lastDirectFrameCanvasRef.current;
          if (cacheCanvas.width !== width || cacheCanvas.height !== height) {
            cacheCanvas.width = width;
            cacheCanvas.height = height;
          }
          const cacheCtx = cacheCanvas.getContext('2d');
          if (cacheCtx) {
            cacheCtx.clearRect(0, 0, width, height);
            cacheCtx.drawImage(introDirectStreamImgRef.current, 0, 0, width, height);
          }
          ctx.save();
          ctx.globalAlpha = fgAlpha;
          ctx.drawImage(introDirectStreamImgRef.current, 0, 0, width, height);
          ctx.restore();
          drewBaseMedia = true;
        } else if (
          introMedia.type === 'video' &&
          introMedia.previewMode === 'direct-stream' &&
          lastDirectFrameCanvasRef.current
        ) {
          ctx.save();
          ctx.globalAlpha = fgAlpha;
          ctx.drawImage(lastDirectFrameCanvasRef.current, 0, 0, width, height);
          ctx.restore();
          drewBaseMedia = true;
        } else if (introMedia.type === 'image' && introImageRef.current && introImageRef.current.complete) {
          ctx.save();
          ctx.globalAlpha = fgAlpha;
          ctx.drawImage(introImageRef.current, 0, 0, width, height);
          ctx.restore();
          drewBaseMedia = true;
        }

        // Live Seamless Crossfade from Intro into Main Media during final introFadeDur seconds
        if (effectsConfig.introSeamlessTransition && activeMedia) {
          const introSpd = Math.max(0.25, Number(introMedia.speed || 1));
          const introEffDur = Math.max(0.5, Number(introMedia.duration || 5) / introSpd);
          const reqFade = Math.max(0.3, Number(effectsConfig.introCrossfadeDuration ?? effectsConfig.crossfadeDuration ?? 1.5));
          const introFadeDur = Math.min(reqFade, introEffDur * 0.45);
          const curIntroSec =
            introMedia.type === 'video' &&
            introVideoRef.current &&
            Number.isFinite(introVideoRef.current.currentTime) &&
            introVideoRef.current.currentTime > 0
              ? introVideoRef.current.currentTime / introSpd
              : introTimeRef.current;
          const remainingIntro = Math.max(0, introEffDur - curIntroSec);

          if (isPlaying && introFadeDur >= 0.25 && remainingIntro <= introFadeDur) {
            const rawT = Math.max(0, Math.min(1, (introFadeDur - remainingIntro) / introFadeDur));
            const seamAlpha = rawT * rawT * (3 - 2 * rawT);

            if (activeMedia.type === 'video') {
              const nextMainVid = activeSlotRef.current === 0 ? videoRefA.current : videoRefB.current;
              if (nextMainVid) {
                if (nextMainVid.paused) {
                  try {
                    if (nextMainVid.currentTime > 0.25) nextMainVid.currentTime = 0;
                    nextMainVid.playbackRate = activeMedia.speed || 1.0;
                    nextMainVid.muted = isMuted || activeMedia.isMuted;
                    nextMainVid.volume = Math.min(1, Math.max(0, typeof activeMedia.volume === 'number' ? activeMedia.volume : 1));
                    nextMainVid.play().catch(() => {});
                  } catch {}
                }
                if (nextMainVid.readyState >= 2 && nextMainVid.videoWidth > 0 && nextMainVid.videoHeight > 0) {
                  ctx.save();
                  ctx.globalAlpha = seamAlpha;
                  ctx.drawImage(nextMainVid, 0, 0, width, height);
                  ctx.restore();
                }
              }
            } else if (activeMedia.type === 'image' && imageRef.current && imageRef.current.complete) {
              ctx.save();
              ctx.globalAlpha = seamAlpha;
              ctx.drawImage(imageRef.current, 0, 0, width, height);
              ctx.restore();
            }
          }
        }
      } else if (activeMedia?.type === 'video') {
        const primaryVid = activeSlotRef.current === 0 ? videoRefA.current : videoRefB.current;
        const standbyVid = activeSlotRef.current === 0 ? videoRefB.current : videoRefA.current;

        if (primaryVid && primaryVid.readyState >= 2 && primaryVid.videoWidth > 0 && primaryVid.videoHeight > 0) {
          ctx.save();
          ctx.globalAlpha = fgAlpha;
          ctx.drawImage(primaryVid, 0, 0, width, height);
          ctx.restore();
          drewBaseMedia = true;

          // Live single-video ping-pong head-to-tail crossfade when seamlessTransition is ON
          const dur = primaryVid.duration;
          if (
            effectsConfig.seamlessTransition &&
            mediaItems.length === 1 &&
            isPlaying &&
            standbyVid &&
            Number.isFinite(dur) &&
            dur > 1.8
          ) {
            const fadeDur = Math.min(effectsConfig.crossfadeDuration || 1.5, dur * 0.35);
            const remaining = dur - primaryVid.currentTime;
            if (remaining <= fadeDur && fadeDur > 0.1) {
              if (standbyVid.paused) {
                try {
                  if (standbyVid.currentTime > 0.25) standbyVid.currentTime = 0;
                  standbyVid.playbackRate = activeMedia.speed || 1.0;
                  standbyVid.muted = true;
                  standbyVid.play().catch(() => {});
                } catch {}
              }
              if (standbyVid.readyState >= 2 && standbyVid.videoWidth > 0 && standbyVid.videoHeight > 0) {
                const rawT = Math.max(0, Math.min(1, (fadeDur - remaining) / fadeDur));
                const seamAlpha = rawT * rawT * (3 - 2 * rawT);
                ctx.save();
                ctx.globalAlpha = seamAlpha;
                ctx.drawImage(standbyVid, 0, 0, width, height);
                ctx.restore();
              }
              if (remaining <= 0.06) {
                activeSlotRef.current = activeSlotRef.current === 0 ? 1 : 0;
                standbyVid.muted = isMuted || activeMedia.isMuted;
                standbyVid.volume = Math.min(1, Math.max(0, typeof activeMedia.volume === 'number' ? activeMedia.volume : 1));
                try {
                  primaryVid.pause();
                  primaryVid.currentTime = 0;
                } catch {}
              }
              } else if (!standbyVid.paused) {
              try {
                standbyVid.pause();
                standbyVid.currentTime = 0;
              } catch {}
            }
          }
        } else if (
          activeMedia.previewMode === 'direct-stream' &&
          directStreamImgRef.current &&
          directStreamImgRef.current.naturalWidth > 0 &&
          directStreamImgRef.current.naturalHeight > 0
        ) {
          if (!lastDirectFrameCanvasRef.current) {
            lastDirectFrameCanvasRef.current = document.createElement('canvas');
          }
          const cacheCanvas = lastDirectFrameCanvasRef.current;
          if (cacheCanvas.width !== width || cacheCanvas.height !== height) {
            cacheCanvas.width = width;
            cacheCanvas.height = height;
          }
          const cacheCtx = cacheCanvas.getContext('2d');
          if (cacheCtx) {
            cacheCtx.clearRect(0, 0, width, height);
            cacheCtx.drawImage(directStreamImgRef.current, 0, 0, width, height);
          }
          ctx.save();
          ctx.globalAlpha = fgAlpha;
          ctx.drawImage(directStreamImgRef.current, 0, 0, width, height);
          ctx.restore();
          drewBaseMedia = true;
        } else if (
          activeMedia.previewMode === 'direct-stream' &&
          lastDirectFrameCanvasRef.current
        ) {
          ctx.save();
          ctx.globalAlpha = fgAlpha;
          ctx.drawImage(lastDirectFrameCanvasRef.current, 0, 0, width, height);
          ctx.restore();
          drewBaseMedia = true;
        }
      } else if (activeMedia?.type === 'image' && imageRef.current && imageRef.current.complete) {
        ctx.save();
        ctx.globalAlpha = fgAlpha;
        ctx.drawImage(imageRef.current, 0, 0, width, height);
        ctx.restore();
        drewBaseMedia = true;
      }

      if (!drewBaseMedia && !hasDrawnTransitionSnap) {
        // Aesthetic Dark Studio Empty / Loading / Proxy-Converting Canvas
        const bgGrad = ctx.createLinearGradient(0, 0, width, height);
        bgGrad.addColorStop(0, '#090d16');
        bgGrad.addColorStop(0.5, '#131b2e');
        bgGrad.addColorStop(1, '#0c111d');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);

        // Subtle geometric grid
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
        ctx.lineWidth = 1;
        for (let x = 0; x < width; x += 60) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
          ctx.stroke();
        }
        for (let y = 0; y < height; y += 60) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }

        const currentVideoStatus = showingIntro
          ? introMedia?.type === 'video'
            ? introMedia.proxyStatus || 'none'
            : null
          : activeMedia?.type === 'video'
            ? activeMedia.proxyStatus || 'none'
            : null;
        const activeStatusText = showingIntro ? introMedia?.proxyStatusText : activeMedia?.proxyStatusText;

        ctx.textAlign = 'center';
        if (currentVideoStatus === 'converting' || currentVideoStatus === 'checking') {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.92)';
          ctx.font = '700 22px Plus Jakarta Sans, sans-serif';
          ctx.fillText(activeStatusText || 'Membaca Stream Video H.265 Langsung...', width / 2, height / 2 - 10);
          ctx.font = '400 14px JetBrains Mono, monospace';
          ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.fillText('Preview langsung tanpa konversi H.264 · File asli tetap utuh saat Render', width / 2, height / 2 + 24);
        } else if (currentVideoStatus === 'failed') {
          const activeErr = showingIntro ? introMedia?.proxyError : activeMedia?.proxyError;
          ctx.fillStyle = 'rgba(245, 158, 11, 0.88)';
          ctx.font = '700 22px Plus Jakarta Sans, sans-serif';
          ctx.fillText('Preview Codec Video Tidak Didukung Browser', width / 2, height / 2 - 22);
          ctx.font = '400 14px JetBrains Mono, monospace';
          ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
          ctx.fillText(
            activeErr
              ? String(activeErr).slice(0, 90)
              : 'File sumber asli tetap siap diproses normal oleh FFmpeg saat Render',
            width / 2,
            height / 2 + 12
          );
        } else if (currentVideoStatus) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
          ctx.font = '700 22px Plus Jakarta Sans, sans-serif';
          ctx.fillText('Memuat Frame Video...', width / 2, height / 2 - 10);
          ctx.font = '400 14px JetBrains Mono, monospace';
          ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.fillText('Menyiapkan pemutaran preview di kanvas studio', width / 2, height / 2 + 24);
        } else {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.font = '700 24px Plus Jakarta Sans, sans-serif';
          ctx.fillText('CineLoop Studio · Canvas Kosong', width / 2, height / 2 - 10);
          ctx.font = '400 14px JetBrains Mono, monospace';
          ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
          ctx.fillText('Upload video atau foto Anda di panel kiri untuk mulai me-looping', width / 2, height / 2 + 24);
        }
      }

      // 3. Render Extensive Video Filter Styles (Requirement 6)
      renderVideoFilter(ctx, width, height, effectsConfig.filterStyle, isPlaying);

      // Film Grain / Noise
      if (effectsConfig.grainIntensity > 0 || effectsConfig.filterStyle === 'film_grain') {
        const grainAmount = effectsConfig.grainIntensity || 0.08;
        const imgData = ctx.getImageData(0, 0, width, height);
        const data = imgData.data;
        for (let i = 0; i < data.length; i += 16) {
          const noise = (Math.random() - 0.5) * 255 * grainAmount;
          data[i] = Math.min(255, Math.max(0, data[i] + noise));
          data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + noise));
          data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + noise));
        }
        ctx.putImageData(imgData, 0, 0);
      }

      // Murotal Video Dimming (only when Murotal subtitle is active)
      if (
        murotalConfig?.subtitleEnabled &&
        murotalConfig.cues.length > 0 &&
        Number(murotalConfig.styleConfig?.videoDimOpacity || 0) > 0.01
      ) {
        const dimAlpha = Math.max(0, Math.min(0.85, Number(murotalConfig.styleConfig.videoDimOpacity) || 0));
        ctx.fillStyle = `rgba(0, 0, 0, ${dimAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);
      }

      // 4. Render Rich Particle Systems (before vignette so particles blend into scene lighting)
      const nowMs = performance.now();
      const dtScale = Math.min(2.5, Math.max(0.15, (nowMs - lastParticleTimeRef.current) / 16.6667));
      lastParticleTimeRef.current = nowMs;
      if (effectsConfig.particleType !== 'none' && particlesRef.current.length > 0) {
        renderParticles(ctx, width, height, particlesRef.current, effectsConfig.particleType, isPlaying, bassEnergy, dtScale, nowMs);
      }

      // Vignette (after particles so particles integrate cleanly into scene corners)
      if (effectsConfig.vignette) {
        const vigGrad = ctx.createRadialGradient(
          width / 2, height / 2, height * 0.4,
          width / 2, height / 2, width * 0.75
        );
        vigGrad.addColorStop(0, 'transparent');
        vigGrad.addColorStop(1, 'rgba(0, 0, 0, 0.7)');
        ctx.fillStyle = vigGrad;
        ctx.fillRect(0, 0, width, height);
      }

      // 5. Render Extended Audio Spectrum (14 Styles)
      if (spectrumConfig.enabled) {
        renderExtendedSpectrum(
          ctx, 
          width, 
          height, 
          freqData, 
          spectrumConfig, 
          isPlaying, 
          bassEnergy, 
          fountainParticlesRef.current
        );
      }

      // 6. Render Active Text Overlays
      renderTextOverlays(ctx, width, height, textOverlays, currentTime);

      // 7. Render Auto Lyrics (Requirement 7)
      if (lyricsConfig && lyricsConfig.enabled && lyricsConfig.lines.length > 0) {
        renderAutoLyrics(ctx, width, height, lyricsConfig, currentTime);
      }

      // 8. Render Timestamp / Tracklist Overlay (Requirement 2: Background-only opacity + crisp text + custom position)
      if (timestampConfig.enabled && currentAudioTrack) {
        renderTimestampOverlay(
          ctx,
          width,
          height,
          timestampConfig,
          allTimestamps,
          currentTrackIndex,
          currentAudioTrack,
          currentTime,
          isPlaying,
          vinylAngleRef.current,
          isHoveringTimestamp
        );
      }

      // 8b. Render Murotal Qur'an Subtitle Layer (only when Murotal subtitle is enabled)
      if (murotalConfig?.subtitleEnabled && murotalConfig.cues.length > 0) {
        const playSec =
          typeof globalPlayheadSec === 'number' && Number.isFinite(globalPlayheadSec)
            ? globalPlayheadSec
            : currentTime;
        const exactCue =
          murotalConfig.cues.find((c) => playSec >= c.startSec && playSec <= c.endSec) || null;
        const activeCue = exactCue || (!isPlaying && playSec <= 0.05 ? murotalConfig.cues[0] : null);
        drawMurotalSubtitleLayer(
          ctx,
          width,
          height,
          activeCue,
          murotalConfig.styleConfig,
          activeCue ? playSec : undefined
        );
      }

      // 9. Render Interactive Workspace Logo Overlay
      if (logoConfig?.enabled && logoConfig.url && logoImgRef.current && logoImgRef.current.complete && logoImgRef.current.naturalWidth > 0) {
        const logoBox = getLogoComputedBox(width, height, logoConfig);
        if (logoBox) {
          ctx.save();
          ctx.globalAlpha = Math.max(0.05, Math.min(1, Number(logoConfig.opacity ?? 0.92)));
          ctx.drawImage(logoImgRef.current, logoBox.x, logoBox.y, logoBox.width, logoBox.height);
          ctx.restore();

          if (isHoveringLogo || isDraggingLogoRef.current || isResizingLogoRef.current) {
            ctx.save();
            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 2;
            ctx.setLineDash([6, 4]);
            ctx.strokeRect(logoBox.x - 2, logoBox.y - 2, logoBox.width + 4, logoBox.height + 4);
            ctx.setLineDash([]);

            // Top mini badge hint
            const badgeText = 'LOGO · Geser / Tarik sudut';
            ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
            const tw = ctx.measureText(badgeText).width + 14;
            const badgeY = logoBox.y > 28 ? logoBox.y - 24 : logoBox.y + 6;
            const badgeX = Math.min(width - tw - 6, Math.max(6, logoBox.x));
            ctx.fillStyle = 'rgba(10, 10, 12, 0.88)';
            ctx.fillRect(badgeX, badgeY, tw, 20);
            ctx.fillStyle = '#fbbf24';
            ctx.fillText(badgeText, badgeX + 7, badgeY + 14);

            // Bottom-right corner resize handle
            const hSize = 14;
            const hx = logoBox.x + logoBox.width - hSize / 2;
            const hy = logoBox.y + logoBox.height - hSize / 2;
            ctx.fillStyle = '#f59e0b';
            ctx.fillRect(hx, hy, hSize, hSize);
            ctx.strokeStyle = '#0a0a0a';
            ctx.lineWidth = 2;
            ctx.strokeRect(hx, hy, hSize, hSize);
            ctx.restore();
          }
        }
      }

      ctx.restore();

      animFrameRef.current = requestAnimationFrame(renderFrame);
    };

    animFrameRef.current = requestAnimationFrame(renderFrame);

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [
    activeMedia,
    introMedia,
    showingIntro,
    spectrumConfig,
    textOverlays,
    logoConfig,
    logoImgVersion,
    effectsConfig,
    timestampConfig,
    lyricsConfig,
    allTimestamps,
    currentTrackIndex,
    currentAudioTrack,
    isPlaying,
    currentTime,
    globalPlayheadSec,
    murotalConfig,
    isHoveringTimestamp,
    isHoveringLogo,
  ]);

  // Video element playback synchronization (Intro 1x or dual-slot ping-pong for seamless loop)
  useEffect(() => {
    const primaryVid = activeSlotRef.current === 0 ? videoRefA.current : videoRefB.current;
    const standbyVid = activeSlotRef.current === 0 ? videoRefB.current : videoRefA.current;

    if (showingIntro && introMedia) {
      if (primaryVid) {
        const introSpd = Math.max(0.25, Number(introMedia.speed || 1));
        const introEffDur = Math.max(0.5, Number(introMedia.duration || 5) / introSpd);
        const reqFade = Math.max(0.3, Number(effectsConfig.introCrossfadeDuration ?? effectsConfig.crossfadeDuration ?? 1.5));
        const introFadeDur = effectsConfig.introSeamlessTransition ? Math.min(reqFade, introEffDur * 0.45) : 0;
        const inCrossfadeWindow =
          isPlaying && introFadeDur >= 0.25 && introEffDur - introTimeRef.current <= introFadeDur;
        if (!inCrossfadeWindow) {
          primaryVid.pause();
          if (introTimeRef.current <= 0.1) {
            try {
              primaryVid.currentTime = 0;
            } catch {}
          }
        }
      }
      if (standbyVid) standbyVid.pause();
      if (introMedia.type === 'video' && introVideoRef.current) {
        introVideoRef.current.playbackRate = introMedia.speed || 1.0;
        introVideoRef.current.muted = isMuted || introMedia.isMuted;
        if (isPlaying) {
          introVideoRef.current.play().catch(() => {});
        } else {
          introVideoRef.current.pause();
        }
      }
      return;
    }

    if (introVideoRef.current && !introVideoRef.current.paused) {
      introVideoRef.current.pause();
    }

    if (activeMedia?.type === 'video') {
      const targetVol = Math.min(1, Math.max(0, typeof activeMedia.volume === 'number' ? activeMedia.volume : 1));
      if (primaryVid) {
        primaryVid.playbackRate = activeMedia.speed || 1.0;
        primaryVid.muted = isMuted || activeMedia.isMuted;
        primaryVid.volume = targetVol;
        if (isPlaying) {
          primaryVid.play().catch(() => {});
        } else {
          primaryVid.pause();
        }
      }
      if (standbyVid) {
        standbyVid.volume = targetVol;
        if (!isPlaying) standbyVid.pause();
      }
    }
  }, [isPlaying, activeMedia, introMedia, showingIntro, isMuted]);

  // Watchdog: if a browser-local blob: video parses metadata (audio-only) without decoding any visual frame
  // (typical for HEVC/H.265/10-bit when OS lacks native decoder), automatically request direct FFmpeg stream.
  useEffect(() => {
    if (!onRequestVideoProxy) return;
    const target = showingIntro ? introMedia : activeMedia;
    if (!target || target.type !== 'video') return;
    if (!target.url.startsWith('blob:')) return;
    if (
      target.previewMode === 'native' ||
      target.previewMode === 'direct-stream' ||
      target.proxyStatus === 'converting' ||
      target.proxyStatus === 'checking' ||
      target.proxyStatus === 'ready' ||
      target.proxyStatus === 'failed'
    ) {
      return;
    }

    const timer = setTimeout(() => {
      const vid = showingIntro
        ? introVideoRef.current
        : activeSlotRef.current === 0
          ? videoRefA.current
          : videoRefB.current;
      if (vid && vid.readyState >= 1 && (vid.videoWidth === 0 || vid.videoHeight === 0)) {
        onRequestVideoProxy(target.id, Boolean(showingIntro));
      }
    }, 6000);

    return () => clearTimeout(timer);
  }, [
    onRequestVideoProxy,
    showingIntro,
    introMedia?.id,
    introMedia?.type,
    introMedia?.url,
    introMedia?.proxyStatus,
    activeMedia?.id,
    activeMedia?.type,
    activeMedia?.url,
    activeMedia?.proxyStatus,
  ]);

  // Reset direct-stream anchor & fallback state whenever active/intro media changes
  useEffect(() => {
    setNativeVideoErrored(false);
    directAnchorTimingRef.current = { wasPlaying: isPlaying && !showingIntro, startedAtMs: performance.now(), offsetSec: 0 };
    setDirectAnchorSec(0);
    lastDirectFrameCanvasRef.current = null;
  }, [activeMedia?.id]);

  useEffect(() => {
    setNativeIntroErrored(false);
    introDirectAnchorTimingRef.current = { wasPlaying: isPlaying && showingIntro, startedAtMs: performance.now(), offsetSec: 0 };
    setIntroDirectAnchorSec(0);
  }, [introMedia?.id]);

  // Keep direct-stream Play/Pause position accurate so Pausing shows exact current frame
  useEffect(() => {
    const activePlaying = isPlaying && !showingIntro;
    const prev = directAnchorTimingRef.current;
    const dur = Math.max(0.5, Number(activeMedia?.duration || 10));
    const spd = Math.max(0.25, Number(activeMedia?.speed || 1));

    if (prev.wasPlaying && !activePlaying) {
      const elapsed = ((performance.now() - prev.startedAtMs) / 1000) * spd;
      const nextOffset = (prev.offsetSec + elapsed) % dur;
      directAnchorTimingRef.current = { wasPlaying: false, startedAtMs: performance.now(), offsetSec: nextOffset };
      setDirectAnchorSec(nextOffset);
    } else if (!prev.wasPlaying && activePlaying) {
      directAnchorTimingRef.current = { wasPlaying: true, startedAtMs: performance.now(), offsetSec: prev.offsetSec };
    }

    const introPlayingNow = isPlaying && Boolean(showingIntro);
    const prevIntro = introDirectAnchorTimingRef.current;
    const introDur = Math.max(0.5, Number(introMedia?.duration || 10));
    const introSpd = Math.max(0.25, Number(introMedia?.speed || 1));

    if (prevIntro.wasPlaying && !introPlayingNow) {
      const elapsed = ((performance.now() - prevIntro.startedAtMs) / 1000) * introSpd;
      const nextOffset = Math.min(introDur, prevIntro.offsetSec + elapsed);
      introDirectAnchorTimingRef.current = { wasPlaying: false, startedAtMs: performance.now(), offsetSec: nextOffset };
      setIntroDirectAnchorSec(nextOffset);
    } else if (!prevIntro.wasPlaying && introPlayingNow) {
      introDirectAnchorTimingRef.current = { wasPlaying: true, startedAtMs: performance.now(), offsetSec: prevIntro.offsetSec };
    }
  }, [isPlaying, showingIntro, activeMedia?.duration, activeMedia?.speed, introMedia?.duration, introMedia?.speed]);

  // Sync fallback <audio> when container like MKV prevented native <video> audio
  useEffect(() => {
    const aEl = directAudioRef.current;
    if (aEl && activeMedia?.previewMode === 'direct-stream' && nativeVideoErrored) {
      aEl.muted = isMuted || Boolean(activeMedia.isMuted);
      aEl.volume = Math.min(1, Math.max(0, typeof activeMedia.volume === 'number' ? activeMedia.volume : 1));
      if (isPlaying && !showingIntro && !aEl.muted) {
        aEl.play().catch(() => {});
      } else {
        aEl.pause();
      }
    }
    const iaEl = introDirectAudioRef.current;
    if (iaEl && introMedia?.previewMode === 'direct-stream' && nativeIntroErrored) {
      iaEl.muted = isMuted || Boolean(introMedia.isMuted);
      if (isPlaying && showingIntro && !iaEl.muted) {
        iaEl.play().catch(() => {});
      } else {
        iaEl.pause();
      }
    }
  }, [isPlaying, showingIntro, isMuted, activeMedia, introMedia, nativeVideoErrored, nativeIntroErrored]);

  // -------------------------------------------------------------
  // MOUSE DRAGGING FOR TIMESTAMP OVERLAY ON PREVIEW CANVAS (Req 2)
  // -------------------------------------------------------------
  const getCanvasMousePos = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const getResizeHandleHit = (
    mousePos: { x: number; y: number },
    boxPos: { x: number; y: number; width: number; height: number }
  ) => {
    const handleX = boxPos.x + boxPos.width;
    const handleY = boxPos.y + boxPos.height;
    return (
      mousePos.x >= handleX - 24 &&
      mousePos.x <= handleX + 14 &&
      mousePos.y >= handleY - 24 &&
      mousePos.y <= handleY + 14
    );
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getCanvasMousePos(e);
    didInteractTimestampRef.current = false;

    // 1. Check Logo overlay interaction FIRST (top layer)
    const logoBox = getLogoComputedBox(1280, 720, logoConfig);
    if (logoBox && onUpdateLogoConfig) {
      if (getResizeHandleHit(pos, logoBox)) {
        isResizingLogoRef.current = true;
        didInteractTimestampRef.current = true;
        logoResizeStartRef.current = {
          mouseX: pos.x,
          mouseY: pos.y,
          startWidthPercent: Math.max(4, Math.min(60, Number(logoConfig?.widthPercent) || 14)),
          startBoxW: Math.max(24, logoBox.width),
          startBoxH: Math.max(20, logoBox.height),
        };
        return;
      }

      if (
        pos.x >= logoBox.x &&
        pos.x <= logoBox.x + logoBox.width &&
        pos.y >= logoBox.y &&
        pos.y <= logoBox.y + logoBox.height
      ) {
        isDraggingLogoRef.current = true;
        didInteractTimestampRef.current = true;
        dragOffsetRef.current = {
          x: pos.x - logoBox.x,
          y: pos.y - logoBox.y,
        };
        return;
      }
    }

    // 2. Fallback to existing Timestamp overlay drag & resize
    if (!timestampConfig.enabled) return;

    const currentPos = getTimestampComputedPosition(1280, 720, timestampConfig, allTimestamps.length);
    const boxW = currentPos.width;
    const boxH = currentPos.height;

    if (getResizeHandleHit(pos, currentPos)) {
      isResizingTimestampRef.current = true;
      didInteractTimestampRef.current = true;
      const curScale = Math.max(0.55, Math.min(2.2, Number(timestampConfig.widthScale ?? 1.0)));
      resizeStartRef.current = {
        mouseX: pos.x,
        mouseY: pos.y,
        startScale: curScale,
        baseW: Math.max(120, boxW / curScale),
        baseH: Math.max(40, boxH / curScale),
      };
      return;
    }

    if (
      pos.x >= currentPos.x &&
      pos.x <= currentPos.x + boxW &&
      pos.y >= currentPos.y &&
      pos.y <= currentPos.y + boxH
    ) {
      isDraggingTimestampRef.current = true;
      didInteractTimestampRef.current = true;
      dragOffsetRef.current = {
        x: pos.x - currentPos.x,
        y: pos.y - currentPos.y,
      };
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getCanvasMousePos(e);

    // Active Logo Resize
    if (isResizingLogoRef.current && onUpdateLogoConfig) {
      const dx = pos.x - logoResizeStartRef.current.mouseX;
      const dy = pos.y - logoResizeStartRef.current.mouseY;
      const aspect = Math.max(0.15, Math.min(10, Number(logoConfig?.aspectRatio) || 1));
      const effectiveDx = Math.abs(dx) >= Math.abs(dy) ? dx : dy * aspect;
      const nextWidthPx = Math.max(48, Math.min(1280 * 0.6, logoResizeStartRef.current.startBoxW + effectiveDx));
      const nextWidthPct = Math.max(4, Math.min(60, Math.round((nextWidthPx / 1280) * 100)));
      onUpdateLogoConfig({ widthPercent: nextWidthPct });
      setIsHoveringLogo(true);
      setTimestampHoverMode('resize');
      return;
    }

    // Active Logo Drag
    if (isDraggingLogoRef.current && onUpdateLogoConfig) {
      const logoBox = getLogoComputedBox(1280, 720, logoConfig);
      const boxW = logoBox ? logoBox.width : 120;
      const boxH = logoBox ? logoBox.height : 120;
      const newX = Math.max(0, Math.min(1280 - boxW, pos.x - dragOffsetRef.current.x));
      const newY = Math.max(0, Math.min(720 - boxH, pos.y - dragOffsetRef.current.y));
      const xPercent = Math.max(0, Math.min(95, Math.round((newX / 1280) * 100)));
      const yPercent = Math.max(0, Math.min(95, Math.round((newY / 720) * 100)));
      onUpdateLogoConfig({ x: xPercent, y: yPercent });
      setIsHoveringLogo(true);
      setTimestampHoverMode('move');
      return;
    }

    // Hover Detection for Logo
    const logoBox = getLogoComputedBox(1280, 720, logoConfig);
    const overLogoResize = Boolean(logoBox && getResizeHandleHit(pos, logoBox));
    const insideLogo = Boolean(
      logoBox &&
      pos.x >= logoBox.x &&
      pos.x <= logoBox.x + logoBox.width &&
      pos.y >= logoBox.y &&
      pos.y <= logoBox.y + logoBox.height
    );
    setIsHoveringLogo(overLogoResize || insideLogo);

    if (overLogoResize || insideLogo) {
      setIsHoveringTimestamp(false);
      setTimestampHoverMode(overLogoResize ? 'resize' : 'move');
      return;
    }

    // Existing Timestamp interaction
    if (!timestampConfig.enabled) {
      setIsHoveringTimestamp(false);
      setTimestampHoverMode('none');
      return;
    }
    const currentPos = getTimestampComputedPosition(1280, 720, timestampConfig, allTimestamps.length);

    const overResize = getResizeHandleHit(pos, currentPos);
    const inside =
      pos.x >= currentPos.x &&
      pos.x <= currentPos.x + currentPos.width &&
      pos.y >= currentPos.y &&
      pos.y <= currentPos.y + currentPos.height;

    setIsHoveringTimestamp(
      overResize || inside || isDraggingTimestampRef.current || isResizingTimestampRef.current
    );
    if (isResizingTimestampRef.current || overResize) {
      setTimestampHoverMode('resize');
    } else if (isDraggingTimestampRef.current || inside) {
      setTimestampHoverMode('move');
    } else {
      setTimestampHoverMode('none');
    }

    if (isResizingTimestampRef.current) {
      const dx = pos.x - resizeStartRef.current.mouseX;
      const dy = pos.y - resizeStartRef.current.mouseY;
      const deltaScale =
        Math.abs(dx) >= Math.abs(dy)
          ? dx / resizeStartRef.current.baseW
          : dy / Math.max(90, resizeStartRef.current.baseH);
      const nextScale = Math.max(
        0.55,
        Math.min(2.2, Math.round((resizeStartRef.current.startScale + deltaScale) * 20) / 20)
      );
      onUpdateTimestampConfig({ widthScale: nextScale });
      return;
    }

    if (isDraggingTimestampRef.current) {
      const newX = pos.x - dragOffsetRef.current.x;
      const newY = pos.y - dragOffsetRef.current.y;

      const customXPercent = Math.max(1, Math.min(95, Math.round((newX / 1280) * 100)));
      const customYPercent = Math.max(1, Math.min(95, Math.round((newY / 720) * 100)));

      onUpdateTimestampConfig({
        position: 'custom',
        customX: customXPercent,
        customY: customYPercent,
      });
    }
  };

  const handleMouseUp = () => {
    isDraggingTimestampRef.current = false;
    isResizingTimestampRef.current = false;
    isDraggingLogoRef.current = false;
    isResizingLogoRef.current = false;
  };

  // Take Snapshot function
  const handleTakeSnapshot = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `CineLoop_Snapshot_${Math.floor(currentTime)}s.jpg`;
    link.href = canvas.toDataURL('image/jpeg', 0.95);
    link.click();
  };

  // Fullscreen toggle
  const handleToggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  return (
    <div 
      ref={containerRef}
      className="relative flex flex-col w-full bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden shadow-2xl"
    >
      {/* Hidden Intro media element (never looped) */}
      {introMedia?.type === 'video' && (
        <video
          key={`intro-${introMedia.id}-${introMedia.url}`}
          ref={introVideoRef}
          src={introMedia.url}
          playsInline
          preload="auto"
          className="fixed left-0 top-0 w-[2px] h-[2px] opacity-[0.001] pointer-events-none -z-10"
          onLoadedMetadata={() => {
            if (introVideoRef.current) {
              if (!isPlaying) {
                try { introVideoRef.current.currentTime = 0.001; } catch {}
              } else {
                introVideoRef.current.currentTime = 0;
              }
              introVideoRef.current.playbackRate = introMedia.speed || 1.0;
              introVideoRef.current.muted = isMuted || introMedia.isMuted;
              if (isPlaying && showingIntro) {
                introVideoRef.current.play().catch(() => {});
              }
            }
          }}
          onError={() => {
            setNativeIntroErrored(true);
            if (
              onRequestVideoProxy &&
              introMedia.url.startsWith('blob:') &&
              introMedia.proxyStatus !== 'converting' &&
              introMedia.proxyStatus !== 'ready' &&
              introMedia.proxyStatus !== 'failed'
            ) {
              onRequestVideoProxy(introMedia.id, true);
            }
          }}
        />
      )}
      {introMedia?.type === 'video' &&
        introMedia.previewMode === 'direct-stream' &&
        (introMedia.previewStreamUrl || introMedia.previewFrameUrl) && (
          <>
            <img
              ref={introDirectStreamImgRef}
              src={
                isPlaying && showingIntro && introMedia.previewStreamUrl
                  ? `${introMedia.previewStreamUrl}?t=${introDirectAnchorSec.toFixed(2)}&speed=${introMedia.speed || 1}&slot=intro_${introMedia.id}`
                  : `${introMedia.previewFrameUrl}?t=${introDirectAnchorSec.toFixed(2)}&slot=intro_${introMedia.id}`
              }
              alt=""
              className="fixed left-0 top-0 w-[2px] h-[2px] opacity-[0.001] pointer-events-none -z-10"
            />
            {nativeIntroErrored && introMedia.previewAudioUrl && isPlaying && showingIntro && !isMuted && !introMedia.isMuted && (
              <audio
                ref={introDirectAudioRef}
                src={`${introMedia.previewAudioUrl}?t=${introDirectAnchorSec.toFixed(2)}&speed=${introMedia.speed || 1}&slot=intro_${introMedia.id}`}
                autoPlay
                className="hidden"
              />
            )}
          </>
        )}
      {introMedia?.type === 'image' && (
        <img
          ref={introImageRef}
          src={introMedia.url}
          alt={introMedia.name}
          className="hidden"
          crossOrigin="anonymous"
        />
      )}

      {/* Hidden media elements feeding canvas (dual video slots enable gapless seamless crossfade) */}
      {activeMedia?.type === 'video' && (
        <>
          <video
            key={`slot0-${activeMedia.id}-${activeMedia.url}`}
            ref={videoRefA}
            src={activeMedia.url}
            loop={!effectsConfig.seamlessTransition && mediaItems.length === 1}
            playsInline
            preload="auto"
            className="fixed left-0 top-0 w-[2px] h-[2px] opacity-[0.001] pointer-events-none -z-10"
            onLoadedMetadata={() => {
              if (videoRefA.current) {
                if (!isPlaying) {
                  try { videoRefA.current.currentTime = 0.001; } catch {}
                } else {
                  videoRefA.current.currentTime = 0;
                }
                videoRefA.current.playbackRate = activeMedia.speed || 1.0;
                videoRefA.current.muted = isMuted || activeMedia.isMuted;
                videoRefA.current.volume = Math.min(1, Math.max(0, typeof activeMedia.volume === 'number' ? activeMedia.volume : 1));
                if (isPlaying && !showingIntro && activeSlotRef.current === 0) {
                  videoRefA.current.play().catch(() => {});
                }
              }
            }}
            onError={() => {
              setNativeVideoErrored(true);
              if (
                onRequestVideoProxy &&
                activeMedia.url.startsWith('blob:') &&
                activeMedia.proxyStatus !== 'converting' &&
                activeMedia.proxyStatus !== 'ready' &&
                activeMedia.proxyStatus !== 'failed'
              ) {
                onRequestVideoProxy(activeMedia.id, false);
              }
            }}
            onEnded={() => {
              if (mediaItems.length === 1 && effectsConfig.seamlessTransition && isPlaying && !showingIntro) {
                activeSlotRef.current = 1;
                if (videoRefB.current) {
                  videoRefB.current.muted = isMuted || activeMedia.isMuted;
                  videoRefB.current.volume = Math.min(1, Math.max(0, typeof activeMedia.volume === 'number' ? activeMedia.volume : 1));
                  videoRefB.current.playbackRate = activeMedia.speed || 1.0;
                  if (videoRefB.current.paused) {
                    videoRefB.current.currentTime = 0;
                    videoRefB.current.play().catch(() => {});
                  }
                }
                if (videoRefA.current) videoRefA.current.currentTime = 0;
              }
            }}
          />
          <video
            key={`slot1-${activeMedia.id}-${activeMedia.url}`}
            ref={videoRefB}
            src={activeMedia.url}
            muted
            playsInline
            preload="auto"
            className="fixed left-0 top-0 w-[2px] h-[2px] opacity-[0.001] pointer-events-none -z-10"
            onLoadedMetadata={() => {
              if (videoRefB.current) {
                videoRefB.current.playbackRate = activeMedia.speed || 1.0;
                videoRefB.current.volume = Math.min(1, Math.max(0, typeof activeMedia.volume === 'number' ? activeMedia.volume : 1));
              }
            }}
            onEnded={() => {
              if (mediaItems.length === 1 && effectsConfig.seamlessTransition && isPlaying && !showingIntro) {
                activeSlotRef.current = 0;
                if (videoRefA.current) {
                  videoRefA.current.muted = isMuted || activeMedia.isMuted;
                  videoRefA.current.volume = Math.min(1, Math.max(0, typeof activeMedia.volume === 'number' ? activeMedia.volume : 1));
                  videoRefA.current.playbackRate = activeMedia.speed || 1.0;
                  if (videoRefA.current.paused) {
                    videoRefA.current.currentTime = 0;
                    videoRefA.current.play().catch(() => {});
                  }
                }
                if (videoRefB.current) videoRefB.current.currentTime = 0;
              }
            }}
          />
          {activeMedia.previewMode === 'direct-stream' &&
            (activeMedia.previewStreamUrl || activeMedia.previewFrameUrl) && (
              <>
                <img
                  ref={directStreamImgRef}
                  src={
                    isPlaying && !showingIntro && activeMedia.previewStreamUrl
                      ? `${activeMedia.previewStreamUrl}?t=${directAnchorSec.toFixed(2)}&speed=${activeMedia.speed || 1}&slot=main_${activeMedia.id}`
                      : `${activeMedia.previewFrameUrl}?t=${directAnchorSec.toFixed(2)}&slot=main_${activeMedia.id}`
                  }
                  alt=""
                  className="fixed left-0 top-0 w-[2px] h-[2px] opacity-[0.001] pointer-events-none -z-10"
                />
                {nativeVideoErrored && activeMedia.previewAudioUrl && isPlaying && !showingIntro && !isMuted && !activeMedia.isMuted && (
                  <audio
                    ref={directAudioRef}
                    src={`${activeMedia.previewAudioUrl}?t=${directAnchorSec.toFixed(2)}&speed=${activeMedia.speed || 1}&slot=main_${activeMedia.id}`}
                    autoPlay
                    loop
                    className="hidden"
                  />
                )}
              </>
            )}
        </>
      )}
      {activeMedia?.type === 'image' && (
        <img
          ref={imageRef}
          src={activeMedia.url}
          alt={activeMedia.name}
          className="hidden"
          crossOrigin="anonymous"
        />
      )}

      {/* 16:9 Viewport Canvas */}
      <div className="relative aspect-video w-full bg-neutral-900 flex items-center justify-center overflow-hidden">
        <canvas
          ref={canvasRef}
          width={1280}
          height={720}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          className={`w-full h-full object-contain ${
            timestampHoverMode === 'resize'
              ? 'cursor-nwse-resize'
              : timestampHoverMode === 'move'
              ? 'cursor-move'
              : 'cursor-pointer'
          }`}
          onClick={() => {
            // Only toggle play if we didn't drag or resize
            if (didInteractTimestampRef.current) {
              didInteractTimestampRef.current = false;
              return;
            }
            onTogglePlay();
          }}
        />

        {/* 1-Click Retry Button Overlay when Preview Proxy Failed */}
        {onRequestVideoProxy &&
          ((showingIntro && introMedia?.type === 'video' && introMedia.proxyStatus === 'failed') ||
            (!showingIntro && activeMedia?.type === 'video' && activeMedia.proxyStatus === 'failed')) && (
            <div className="absolute inset-x-0 bottom-14 flex justify-center pointer-events-none">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (showingIntro && introMedia) {
                    onRequestVideoProxy(introMedia.id, true);
                  } else if (activeMedia) {
                    onRequestVideoProxy(activeMedia.id, false);
                  }
                }}
                className="pointer-events-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 font-semibold text-xs shadow-lg transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Coba Baca Preview Langsung Lagi</span>
              </button>
            </div>
          )}

        {/* Top Info Overlay */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between pointer-events-none">
          <div className="flex items-center gap-2 bg-neutral-950/85 backdrop-blur-md px-3 py-1 rounded-lg border border-neutral-800 text-[11px] text-neutral-300">
            <span className="font-semibold text-neutral-100 uppercase tracking-wider text-[10px]">
              {showingIntro && introMedia
                ? `INTRO 1x (TANPA LOOP): ${introMedia.name}`
                : activeMedia
                ? `${activeMedia.type.toUpperCase()}: ${activeMedia.name}`
                : 'CANVAS STANDBY (KOSONG)'}
            </span>
            {showingIntro && introMedia && introMedia.speed !== 1.0 && (
              <>
                <span className="text-neutral-600">·</span>
                <span className="text-cyan-400 font-mono">{introMedia.speed}x</span>
              </>
            )}
            {!showingIntro && activeMedia && activeMedia.speed !== 1.0 && (
              <>
                <span className="text-neutral-600">·</span>
                <span className="text-amber-400 font-mono">{activeMedia.speed}x</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 pointer-events-auto">
            {(timestampConfig.enabled || (logoConfig?.enabled && logoConfig?.url)) && (
              <div className="hidden sm:flex items-center gap-1 bg-neutral-950/80 px-2 py-1 rounded text-[10px] text-amber-300 border border-neutral-800">
                <Move className="w-3 h-3 text-amber-400" />
                <span>Drag posisi / Tarik sudut untuk ukuran</span>
              </div>
            )}
            <button
              onClick={handleTakeSnapshot}
              title="Ambil Screenshot / Thumbnail Frame"
              className="p-1.5 bg-neutral-950/80 hover:bg-neutral-800 border border-neutral-800 rounded-md text-neutral-300 hover:text-white transition-colors"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleToggleFullscreen}
              title="Layar Penuh"
              className="p-1.5 bg-neutral-950/80 hover:bg-neutral-800 border border-neutral-800 rounded-md text-neutral-300 hover:text-white transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Center Big Play Button when paused */}
        {!isPlaying && (
          <button
            onClick={onTogglePlay}
            className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-amber-500/90 hover:bg-amber-400 text-neutral-950 flex items-center justify-center shadow-lg transition-transform hover:scale-105 active:scale-95"
            aria-label="Play Video"
          >
            <Play className="w-6 h-6 ml-0.5 fill-neutral-950" />
          </button>
        )}
      </div>

      {/* Scrub Bar & Player Controls */}
      <div className="p-2.5 bg-neutral-900/95 border-t border-neutral-800 flex flex-col gap-1.5">
        <div className="relative w-full flex items-center">
          <input
            type="range"
            min={0}
            max={totalDuration || 100}
            step={0.5}
            value={currentTime}
            onChange={(e) => onSeek(parseFloat(e.target.value))}
            className="w-full h-1 bg-neutral-800 rounded-lg appearance-none cursor-pointer accent-amber-500 hover:h-1.5 transition-all"
          />
        </div>

        <div className="flex items-center justify-between text-xs text-neutral-300">
          <div className="flex items-center gap-2">
            <button
              onClick={onTogglePlay}
              className="p-1.5 bg-neutral-800 hover:bg-neutral-700 rounded-md text-white transition-colors"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-white" />}
            </button>

            <button
              onClick={() => onSeek(0)}
              className="p-1.5 bg-neutral-800/60 hover:bg-neutral-700 rounded-md text-neutral-400 hover:text-white transition-colors"
              title="Kembali ke awal"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <div className="flex items-center gap-1 font-mono tabular-nums text-[11px] text-neutral-400 ml-1">
              <span className="text-white font-medium">{formatSecondsToTime(currentTime)}</span>
              <span>/</span>
              <span>{formatSecondsToTime(totalDuration)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsMuted(!isMuted)}
              className="p-1 text-neutral-400 hover:text-white transition-colors"
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5 text-red-400" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>

            <div className="flex items-center gap-1 text-[10px] text-neutral-400 bg-neutral-800/70 px-2 py-0.5 rounded">
              <Sparkles className="w-3 h-3 text-amber-400" />
              <span>Canvas 1280x720 60FPS</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// HELPER: COMPUTE TIMESTAMP BOUNDING BOX FOR POSITION, RESIZE & MOUSE DRAG
// =========================================================================
function getFullTracklistLayout(width: number, height: number, scale: number, baseFontSize: number, trackCount: number) {
  const total = Math.max(1, trackCount || 1);
  const numCols = total <= 8 ? 1 : total <= 30 ? 2 : Math.min(4, Math.ceil(total / 15));
  const rowsPerCol = Math.ceil(total / numCols);
  const headerH = Math.round(42 * (0.8 + 0.2 * scale));
  const padBottom = Math.round(8 * scale);

  let effFontSize = Math.max(9, Math.round(baseFontSize * (0.62 + 0.38 * scale)));
  let rowH = Math.max(24, Math.round((effFontSize + 15) * (0.85 + 0.15 * scale)));

  const maxAvailH = Math.max(200, height - 44);
  if (headerH + rowsPerCol * rowH + padBottom > maxAvailH) {
    rowH = Math.max(17, Math.floor((maxAvailH - headerH - padBottom) / Math.max(1, rowsPerCol)));
    effFontSize = Math.max(9, Math.min(effFontSize, rowH - 6));
  }

  const colGap = numCols > 1 ? Math.round(14 * (0.8 + 0.2 * scale)) : 0;
  const padX = Math.round(16 * (0.75 + 0.25 * scale));
  const desiredColW = numCols === 1 ? Math.round(350 * scale) : numCols === 2 ? Math.round(305 * scale) : Math.round(240 * scale);
  const maxBoxW = width - 36;
  const rawBoxW = numCols === 1 ? desiredColW : desiredColW * numCols + colGap * (numCols - 1) + padX * 2;
  const boxW = Math.min(maxBoxW, rawBoxW);
  const innerW = Math.max(120, boxW - padX * 2 - colGap * (numCols - 1));
  const colW = Math.floor(innerW / numCols);
  const boxH = headerH + rowsPerCol * rowH + padBottom;

  return { numCols, rowsPerCol, headerH, rowH, padX, colGap, colW, boxW, boxH, effFontSize };
}

function getTimestampComputedPosition(
  width: number,
  height: number,
  config: TimestampConfig,
  trackCount = 6
): { x: number; y: number; width: number; height: number; scale: number; effFontSize: number } {
  const scale = Math.max(0.55, Math.min(2.2, Number(config.widthScale ?? 1.0)));
  const baseFontSize = config.fontSize || 13;
  let effFontSize = Math.max(9, Math.round(baseFontSize * (0.62 + 0.38 * scale)));
  const isFull = config.mode === 'full';

  if (!isFull && config.style === 'lower_third') {
    const bannerH = Math.max(42, Math.round(Math.max(46, effFontSize * 2.2) * (0.85 + 0.15 * scale)));
    return { x: 0, y: height - bannerH - 24, width, height: bannerH, scale, effFontSize };
  }
  if (!isFull && config.style === 'header_ticker') {
    const headerH = Math.max(28, Math.round(32 * (0.85 + 0.15 * scale)));
    return { x: 0, y: 0, width, height: headerH, scale, effFontSize };
  }

  let boxW = Math.round(320 * scale);
  let boxH = Math.max(46, Math.round((effFontSize * 2.6 + 18) * (0.8 + 0.2 * scale)));

  if (isFull) {
    const fullLayout = getFullTracklistLayout(width, height, scale, baseFontSize, trackCount);
    boxW = fullLayout.boxW;
    boxH = fullLayout.boxH;
    effFontSize = fullLayout.effFontSize;
  } else if (config.style === 'retro_vinyl') {
    boxH = Math.max(52, Math.round(Math.max(66, effFontSize * 2.8) * (0.8 + 0.2 * scale)));
  }

  if (config.position === 'custom' && config.customX !== undefined && config.customY !== undefined) {
    return {
      x: Math.max(0, Math.min(width - boxW, (width * config.customX) / 100)),
      y: Math.max(0, Math.min(height - boxH, (height * config.customY) / 100)),
      width: boxW,
      height: boxH,
      scale,
      effFontSize,
    };
  }

  if (config.position === 'top_left') return { x: 36, y: 36, width: boxW, height: boxH, scale, effFontSize };
  if (config.position === 'top_right') return { x: width - boxW - 36, y: 36, width: boxW, height: boxH, scale, effFontSize };
  if (config.position === 'bottom_right') return { x: width - boxW - 36, y: height - boxH - 36, width: boxW, height: boxH, scale, effFontSize };
  if (config.position === 'bottom_center') return { x: (width - boxW) / 2, y: height - boxH - 36, width: boxW, height: boxH, scale, effFontSize };
  return { x: 36, y: height - boxH - 36, width: boxW, height: boxH, scale, effFontSize };
}

// =========================================================================
// VIDEO FILTER STYLES (Requirement 6: Extensive Video Effects)
// =========================================================================
function renderVideoFilter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  style: string,
  isPlaying: boolean
) {
  if (style === 'warm_lofi') {
    ctx.fillStyle = 'rgba(245, 158, 11, 0.09)';
    ctx.fillRect(0, 0, width, height);
  } else if (style === 'teal_orange') {
    const lutGrad = ctx.createLinearGradient(0, 0, width, height);
    lutGrad.addColorStop(0, 'rgba(6, 182, 212, 0.12)');
    lutGrad.addColorStop(1, 'rgba(249, 115, 22, 0.12)');
    ctx.fillStyle = lutGrad;
    ctx.fillRect(0, 0, width, height);
  } else if (style === 'cyberpunk_neon') {
    const neonGrad = ctx.createLinearGradient(0, 0, width, height);
    neonGrad.addColorStop(0, 'rgba(217, 70, 239, 0.14)');
    neonGrad.addColorStop(0.5, 'transparent');
    neonGrad.addColorStop(1, 'rgba(6, 182, 212, 0.14)');
    ctx.fillStyle = neonGrad;
    ctx.fillRect(0, 0, width, height);
  } else if (style === 'dreamy_glow') {
    ctx.fillStyle = 'rgba(244, 114, 182, 0.08)';
    ctx.fillRect(0, 0, width, height);
  } else if (style === 'sunset_golden') {
    const sunGrad = ctx.createLinearGradient(0, 0, 0, height);
    sunGrad.addColorStop(0, 'rgba(245, 158, 11, 0.06)');
    sunGrad.addColorStop(1, 'rgba(239, 68, 68, 0.12)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, width, height);
  } else if (style === 'vintage_polaroid') {
    ctx.fillStyle = 'rgba(254, 240, 138, 0.08)';
    ctx.fillRect(0, 0, width, height);
  } else if (style === 'noir_monochrome') {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fillRect(0, 0, width, height);
  } else if (style === 'anime_vibrant') {
    const animeGrad = ctx.createLinearGradient(0, 0, 0, height);
    animeGrad.addColorStop(0, 'rgba(56, 189, 248, 0.09)');
    animeGrad.addColorStop(1, 'rgba(168, 85, 247, 0.06)');
    ctx.fillStyle = animeGrad;
    ctx.fillRect(0, 0, width, height);
  } else if (style === 'vhs_glitch' || style === 'crt_scanlines') {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
    for (let y = 0; y < height; y += 4) {
      ctx.fillRect(0, y, width, 1.5);
    }
    if (style === 'vhs_glitch' && Math.random() > 0.94 && isPlaying) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(0, Math.random() * height, width, 8);
    }
  } else if (style === 'chromatic_aberration') {
    // RGB fringe indicator
    ctx.fillStyle = 'rgba(239, 68, 68, 0.04)';
    ctx.fillRect(3, 0, width, height);
    ctx.fillStyle = 'rgba(6, 182, 212, 0.04)';
    ctx.fillRect(-3, 0, width, height);
  }
}

// =========================================================================
// PARTICLE SYSTEMS (Requirement 5: More Particle Choices)
// =========================================================================
const PREVIEW_SCREEN_PARTICLES = new Set([
  'fire_embers',
  'fireflies',
  'dreamy_bokeh',
  'prism_bokeh',
  'golden_dust',
  'aurora_orb',
  'galaxy_nebula',
  'neon_sparks',
  'floating_lanterns',
  'sparkle_stars',
  'dust_stars',
  'cosmic_meteors',
  'mystic_fog',
  'butterfly_glow',
  'diamond_sparkles',
  'rainbow_glitter',
  'sunbeam_sparkles',
  'fireworks_burst',
  'electric_plasma',
  'crystal_prism',
  'cyber_hearts',
  'magic_fairy_dust',
  'solar_flares',
]);

function renderParticles(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  particles: Particle[],
  particleType: string,
  isPlaying: boolean,
  _bassEnergy: number,
  dtScale = 1,
  nowMs = 0
) {
  const useScreen = PREVIEW_SCREEN_PARTICLES.has(particleType);
  const tSec = nowMs * 0.001;

  particles.forEach((p) => {
    const phase = p.phase || 0;
    let alpha = p.opacity;
    if (p.twinkle) {
      const twRate = p.fastTwinkle ? 3.8 : 1.4;
      alpha *= p.fastTwinkle
        ? 0.28 + 0.72 * Math.pow(0.5 + 0.5 * Math.sin(tSec * twRate + phase), 1.6)
        : 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(tSec * twRate + phase));
    }
    // Gentle border fade so particles never pop at top/bottom edges
    const margin = 42;
    if (p.y < margin) alpha *= Math.max(0, (p.y + 20) / (margin + 20));
    else if (p.y > height - margin) alpha *= Math.max(0, (height + 20 - p.y) / (margin + 20));

    if (alpha > 0.004) {
      ctx.save();
      if (useScreen) ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Math.min(1, alpha);

      if (p.shape === 'star4') {
        const arm = p.size * 2.2;
        const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 1.5);
        halo.addColorStop(0, '#ffffff');
        halo.addColorStop(0.35, p.color);
        halo.addColorStop(1, 'transparent');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - arm);
        ctx.quadraticCurveTo(p.x, p.y, p.x + arm, p.y);
        ctx.quadraticCurveTo(p.x, p.y, p.x, p.y + arm);
        ctx.quadraticCurveTo(p.x, p.y, p.x - arm, p.y);
        ctx.quadraticCurveTo(p.x, p.y, p.x, p.y - arm);
        ctx.fill();
      } else if (p.shape === 'crystal') {
        const rx = p.size * 0.85;
        const ry = p.size * 1.35;
        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 1.6);
        glow.addColorStop(0, p.color);
        glow.addColorStop(1, 'transparent');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - ry);
        ctx.lineTo(p.x + rx, p.y);
        ctx.lineTo(p.x, p.y + ry);
        ctx.lineTo(p.x - rx, p.y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - ry);
        ctx.lineTo(p.x, p.y);
        ctx.lineTo(p.x - rx, p.y);
        ctx.closePath();
        ctx.fill();
      } else if (p.shape === 'confetti') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.color;
        const hStrip = Math.max(1.8, p.size * 0.48 * (0.35 + 0.65 * Math.abs(Math.sin(p.angle * 2))));
        ctx.fillRect(-p.size * 0.85, -hStrip, p.size * 1.7, hStrip * 2);
      } else if (p.shape === 'neon_heart') {
        const glow = ctx.createRadialGradient(p.x, p.y + p.size * 0.3, 0, p.x, p.y + p.size * 0.3, p.size * 1.8);
        glow.addColorStop(0, p.color);
        glow.addColorStop(1, 'transparent');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.x, p.y + p.size * 0.3, p.size * 1.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p.color;
        const s = p.size * 0.5;
        ctx.translate(p.x, p.y);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(-s, -s, -s * 1.8, s * 0.6, 0, s * 1.6);
        ctx.bezierCurveTo(s * 1.8, s * 0.6, s, -s, 0, 0);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,245,252,0.75)';
        ctx.scale(0.55, 0.55);
        ctx.fill();
      } else if (p.shape === 'bright_streak') {
        const tailX = p.x - p.vx * 5.2;
        const tailY = p.y - p.vy * 5.2;
        const grad = ctx.createLinearGradient(tailX, tailY, p.x, p.y);
        grad.addColorStop(0, 'transparent');
        grad.addColorStop(0.7, p.color);
        grad.addColorStop(1, '#ffffff');
        ctx.strokeStyle = grad;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.75, 0, Math.PI * 2);
        ctx.fill();
      } else if (particleType === 'rain') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + p.vx * 2.8, p.y + p.vy * 3.0);
        ctx.stroke();
      } else if (particleType === 'sakura_petals' || particleType === 'lavender_petals') {
        ctx.fillStyle = p.color;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.54, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (particleType === 'falling_leaves') {
        ctx.fillStyle = p.color;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (particleType === 'dandelion_seeds') {
        ctx.strokeStyle = p.color;
        ctx.fillStyle = p.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y + p.size * 0.4, Math.max(1, p.size * 0.16), 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x, p.y + p.size * 0.4);
        [-0.6, -0.2, 0.2, 0.6].forEach((a) => {
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + Math.sin(a) * p.size * 0.75, p.y - Math.cos(a) * p.size * 0.65);
        });
        ctx.stroke();
      } else if (particleType === 'floating_hearts') {
        ctx.fillStyle = p.color;
        const s = p.size * 0.5;
        ctx.translate(p.x, p.y);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(-s, -s, -s * 1.8, s * 0.6, 0, s * 1.6);
        ctx.bezierCurveTo(s * 1.8, s * 0.6, s, -s, 0, 0);
        ctx.fill();
      } else if (particleType === 'floating_lanterns') {
        const grad = ctx.createRadialGradient(p.x, p.y, p.size * 0.2, p.x, p.y, p.size * 2.4);
        grad.addColorStop(0, p.color);
        grad.addColorStop(1, 'transparent');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(p.x - p.size * 0.42, p.y - p.size * 0.62, p.size * 0.84, p.size * 1.15);
      } else if (particleType === 'matrix_rain') {
        ctx.fillStyle = p.color;
        ctx.font = `700 ${Math.round(p.size)}px JetBrains Mono, monospace`;
        ctx.fillText(p.char || '1', p.x, p.y);
      } else if (particleType === 'cosmic_meteors' || particleType === 'neon_sparks') {
        const tailX = p.x - p.vx * 5.0;
        const tailY = p.y - p.vy * 5.0;
        const grad = ctx.createLinearGradient(tailX, tailY, p.x, p.y);
        grad.addColorStop(0, 'transparent');
        grad.addColorStop(1, p.color);
        ctx.strokeStyle = grad;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      } else if (particleType === 'floating_bubbles' || particleType === 'raindrops_glass') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = particleType === 'raindrops_glass' ? 1.1 : 1.4;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.fill();
      } else if (p.isBokeh || particleType === 'mystic_fog' || p.softGlow) {
        const rad = p.isBokeh ? p.size * 1.15 : particleType === 'mystic_fog' ? p.size * 1.2 : p.size * 2.0;
        const grad = ctx.createRadialGradient(p.x, p.y, p.isBokeh ? p.size * 0.35 : 0, p.x, p.y, rad);
        grad.addColorStop(0, p.shape === 'solar_orb' ? '#fffde7' : p.color);
        if (p.isBokeh) grad.addColorStop(0.75, p.color);
        grad.addColorStop(1, 'transparent');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    if (isPlaying) {
      const sway = Math.sin(tSec * 1.1 + phase) * 0.25;
      p.x += (p.vx + sway) * dtScale;
      p.y += p.vy * dtScale;
      p.angle += (p.shape === 'confetti' ? 0.065 : 0.012) * dtScale;

      if (p.y > height + 24) p.y = -24;
      if (p.y < -24) p.y = height + 24;
      if (p.x > width + 24) p.x = -24;
      if (p.x < -24) p.x = width + 24;
    }
  });
}

// =========================================================================
// TIMESTAMP & TRACKLIST OVERLAYS (Requirement 2: Background Opacity Only)
// =========================================================================
function renderTimestampOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: TimestampConfig,
  allTimestamps: TrackTimestamp[],
  currentTrackIndex: number,
  currentAudioTrack: AudioTrack,
  currentTime: number,
  isPlaying: boolean,
  vinylAngle: number,
  isHovered: boolean
) {
  ctx.save();

  const activeTrack = allTimestamps[currentTrackIndex] || {
    trackNumber: currentTrackIndex + 1,
    title: currentAudioTrack.name,
    artist: currentAudioTrack.artist || 'Loopizz Producer',
    startFormatted: '00:00',
    durationSec: currentAudioTrack.duration || 180,
  };

  const truncateToWidth = (text: string, maxW: number): string => {
    if (!text) return '';
    if (maxW <= 16) return '';
    if (ctx.measureText(text).width <= maxW) return text;
    const ellipsis = '...';
    let lo = 0;
    let hi = text.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (ctx.measureText(text.slice(0, mid) + ellipsis).width <= maxW) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return lo > 0 ? text.slice(0, lo) + ellipsis : ellipsis;
  };

  const accentColor = config.accentColor || '#38bdf8';
  // bgOpacity only applies to background fill; text stays 100% opaque
  const bgAlpha = config.bgOpacity !== undefined ? config.bgOpacity : 0.85;

  const pos = getTimestampComputedPosition(width, height, config, allTimestamps.length);
  const posX = pos.x;
  const posY = pos.y;
  const panelW = pos.width;
  const panelH = pos.height;
  const scale = pos.scale;
  const fontSize = pos.effFontSize;

  const drawResizeHandle = (hx: number, hy: number) => {
    if (!isHovered) return;
    ctx.save();
    ctx.globalAlpha = 1.0;
    const size = 14;
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.roundRect(hx - size + 3, hy - size + 3, size, size, 3);
    ctx.fill();
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(hx - 7, hy - 1);
    ctx.lineTo(hx - 1, hy - 7);
    ctx.moveTo(hx - 3, hy - 1);
    ctx.lineTo(hx - 1, hy - 3);
    ctx.stroke();

    // Size label pill above corner
    const label = `${Math.round(scale * 100)}%`;
    ctx.font = '700 10px JetBrains Mono, monospace';
    const lw = ctx.measureText(label).width + 10;
    ctx.fillStyle = 'rgba(10, 15, 29, 0.9)';
    ctx.beginPath();
    ctx.roundRect(hx - lw - 12, hy - 22, lw, 16, 4);
    ctx.fill();
    ctx.fillStyle = accentColor;
    ctx.textAlign = 'center';
    ctx.fillText(label, hx - lw / 2 - 12, hy - 10);
    ctx.restore();
  };

  // -------------------------------------------------------------
  // MODE: FULL TRACKLIST
  // -------------------------------------------------------------
  if (config.mode === 'full') {
    const visibleTracks = allTimestamps;
    const layout = getFullTracklistLayout(width, height, scale, config.fontSize || 13, visibleTracks.length);
    const { numCols, rowsPerCol, rowH, headerH, padX, colGap, colW } = layout;
    const fullFontSize = layout.effFontSize;
    const dynamicH = panelH;

    // Background box with bgAlpha only
    ctx.fillStyle = `rgba(10, 15, 29, ${bgAlpha})`;
    ctx.strokeStyle = isHovered ? accentColor : 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = isHovered ? 2 : 1;
    ctx.beginPath();
    ctx.roundRect(posX, posY, panelW, dynamicH, 12);
    ctx.fill();
    ctx.stroke();

    // Vertical column dividers when split into 2+ fields
    if (numCols > 1) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 1;
      for (let c = 1; c < numCols; c++) {
        const divX = posX + padX + c * (colW + colGap) - colGap / 2;
        ctx.beginPath();
        ctx.moveTo(divX, posY + headerH - 4);
        ctx.lineTo(divX, posY + dynamicH - 10);
        ctx.stroke();
      }
    }

    // Text at 100% full opacity
    ctx.globalAlpha = 1.0;
    ctx.fillStyle = accentColor;
    ctx.font = `700 ${Math.max(9, Math.round(11 * (0.75 + 0.25 * scale)))}px JetBrains Mono, monospace`;
    ctx.textAlign = 'left';
    const headerLabel = numCols > 1 ? `TRACKLIST COMPILATION (${visibleTracks.length} LAGU)` : 'TRACKLIST COMPILATION';
    ctx.fillText(headerLabel, posX + padX, posY + Math.round(headerH * 0.6));

    // Measure actual widest track number string so titles never overlap the track number
    const numFont = `700 ${Math.max(8, fullFontSize - 1)}px JetBrains Mono, monospace`;
    ctx.font = numFont;
    let measuredNumW = ctx.measureText('1').width;
    for (let i = 0; i < visibleTracks.length; i++) {
      const item = visibleTracks[i];
      const w = ctx.measureText(String(item.trackNumber || i + 1)).width;
      if (w > measuredNumW) measuredNumW = w;
    }
    const numGap = Math.max(10, Math.round(13 * (0.75 + 0.25 * scale)));
    const titleOffsetX = Math.ceil(measuredNumW) + numGap;

    visibleTracks.forEach((t, i) => {
      const colIdx = Math.floor(i / rowsPerCol);
      const rowIdx = i % rowsPerCol;
      const colBaseX = numCols === 1 ? posX + padX : posX + padX + colIdx * (colW + colGap);
      const activeColW = numCols === 1 ? panelW - padX * 2 : colW;

      const isCurrent = i === currentTrackIndex;
      const rowY = posY + headerH + 6 + rowIdx * rowH;
      const trackNumLabel = String(t.trackNumber || i + 1);

      if (isCurrent) {
        ctx.fillStyle = `${accentColor}33`;
        ctx.beginPath();
        ctx.roundRect(colBaseX - 6, rowY - Math.round(fullFontSize * 0.95), activeColW + 10, rowH - 3, 6);
        ctx.fill();
      }

      ctx.fillStyle = isCurrent ? accentColor : '#94a3b8';
      ctx.font = numFont;
      ctx.fillText(trackNumLabel, colBaseX, rowY);

      ctx.fillStyle = isCurrent ? '#ffffff' : '#e2e8f0';
      ctx.font = isCurrent ? `700 ${fullFontSize}px Plus Jakarta Sans, sans-serif` : `500 ${fullFontSize}px Plus Jakarta Sans, sans-serif`;
      const rightIndicatorReserve = isCurrent && isPlaying ? Math.max(14, Math.round(16 * scale)) : 6;
      const availTitleW = Math.max(36, activeColW - titleOffsetX - rightIndicatorReserve);
      const cleanTitle = truncateToWidth(t.title, availTitleW);
      ctx.fillText(cleanTitle, colBaseX + titleOffsetX, rowY);

      if (isCurrent && isPlaying) {
        ctx.fillStyle = accentColor;
        ctx.beginPath();
        ctx.arc(colBaseX + activeColW - 4, rowY - 3, Math.max(3, 3.6 * scale * 0.8), 0, Math.PI * 2);
        ctx.fill();
      }
    });

    drawResizeHandle(posX + panelW, posY + dynamicH);
    ctx.restore();
    return;
  }

  // -------------------------------------------------------------
  // MODE: SINGLE NOW PLAYING (With Background-Only Opacity)
  // -------------------------------------------------------------
  const activeTrackNum = activeTrack.trackNumber || currentTrackIndex + 1;
  const activeNumberedTitle = `${activeTrackNum}  ${activeTrack.title}`;

  // STYLE 1: RETRO VINYL
  if (config.style === 'retro_vinyl') {
    const cardH = panelH;

    // Background only opacity
    ctx.fillStyle = `rgba(15, 23, 42, ${bgAlpha})`;
    ctx.strokeStyle = isHovered ? accentColor : 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = isHovered ? 2 : 1;
    ctx.beginPath();
    ctx.roundRect(posX, posY, panelW, cardH, 10);
    ctx.fill();
    ctx.stroke();

    // Disc & Text 100% crisp
    ctx.globalAlpha = 1.0;
    const discR = Math.max(16, Math.min(cardH * 0.36, 24 * scale));
    const discX = posX + discR + 14;
    const discY = posY + cardH / 2;

    ctx.save();
    ctx.translate(discX, discY);
    ctx.rotate(vinylAngle);
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(0, 0, discR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, discR * 0.7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.arc(0, 0, discR * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const textStartX = discX + discR + 14;
    const availW = Math.max(40, posX + panelW - 14 - textStartX);
    ctx.fillStyle = '#94a3b8';
    ctx.font = `600 ${Math.max(8, Math.round(10 * (0.75 + 0.25 * scale)))}px JetBrains Mono, monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(truncateToWidth('NOW SPINNING', availW), textStartX, posY + Math.round(cardH * 0.38));

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${fontSize}px Plus Jakarta Sans, sans-serif`;
    ctx.fillText(truncateToWidth(activeNumberedTitle, availW), textStartX, posY + Math.round(cardH * 0.38) + fontSize + 4);
    drawResizeHandle(posX + panelW, posY + cardH);
  }

  // STYLE 2: CYBER HUD
  else if (config.style === 'cyber_hud') {
    ctx.fillStyle = `rgba(8, 12, 22, ${bgAlpha})`;
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = isHovered ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.moveTo(posX + 16, posY);
    ctx.lineTo(posX + panelW, posY);
    ctx.lineTo(posX + panelW, posY + panelH - 16);
    ctx.lineTo(posX + panelW - 16, posY + panelH);
    ctx.lineTo(posX, posY + panelH);
    ctx.lineTo(posX, posY + 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.globalAlpha = 1.0;
    const availW = Math.max(40, panelW - 44);
    ctx.fillStyle = accentColor;
    ctx.font = `700 ${Math.max(8, Math.round(10 * (0.75 + 0.25 * scale)))}px JetBrains Mono, monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(truncateToWidth('SYS.TRACK // NOW PLAYING', availW), posX + 16, posY + Math.round(panelH * 0.4));

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${fontSize}px Plus Jakarta Sans, sans-serif`;
    ctx.fillText(truncateToWidth(activeNumberedTitle, availW), posX + 16, posY + Math.round(panelH * 0.4) + fontSize + 4);

    ctx.fillStyle = isPlaying ? accentColor : '#64748b';
    ctx.fillRect(posX + panelW - 24, posY + 14, 8, 8);
    drawResizeHandle(posX + panelW, posY + panelH);
  }

  // STYLE 3: LOWER THIRD
  else if (config.style === 'lower_third') {
    const bannerH = panelH;
    const bannerY = posY;

    ctx.fillStyle = `rgba(0, 0, 0, ${bgAlpha})`;
    ctx.fillRect(0, bannerY, width, bannerH);
    ctx.fillStyle = accentColor;
    ctx.fillRect(0, bannerY, 6, bannerH);

    ctx.globalAlpha = 1.0;
    const labelText = 'CURRENT AUDIO';
    ctx.font = `700 ${Math.max(10, Math.round(12 * (0.75 + 0.25 * scale)))}px JetBrains Mono, monospace`;
    ctx.fillStyle = accentColor;
    ctx.textAlign = 'left';
    const labelW = ctx.measureText(labelText).width;
    ctx.fillText(labelText, 30, bannerY + bannerH / 2 + 5);

    const titleStartX = 30 + labelW + Math.max(16, Math.round(18 * scale));
    ctx.font = `600 ${fontSize}px Plus Jakarta Sans, sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(truncateToWidth(`·  ${activeNumberedTitle}`, Math.max(60, width - titleStartX - 36)), titleStartX, bannerY + bannerH / 2 + 5);
    drawResizeHandle(width - 10, bannerY + bannerH - 4);
  }

  // STYLE 4: HEADER TICKER
  else if (config.style === 'header_ticker') {
    const headerH = panelH;
    ctx.fillStyle = `rgba(15, 23, 42, ${bgAlpha})`;
    ctx.fillRect(0, 0, width, headerH);

    ctx.globalAlpha = 1.0;
    ctx.fillStyle = accentColor;
    ctx.font = `700 ${Math.max(9, fontSize - 1)}px JetBrains Mono, monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(
      truncateToWidth(`▶ NOW PLAYING: ${activeNumberedTitle.toUpperCase()}`, width - 60),
      30,
      Math.round(headerH * 0.65)
    );
    drawResizeHandle(width - 10, headerH);
  }

  // STYLE 5 (DEFAULT): GLASS BADGE PILL
  else {
    ctx.fillStyle = `rgba(15, 23, 42, ${bgAlpha})`;
    ctx.strokeStyle = isHovered ? accentColor : 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = isHovered ? 2 : 1;
    ctx.beginPath();
    ctx.roundRect(posX, posY, panelW, panelH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.globalAlpha = 1.0;
    ctx.fillStyle = accentColor;
    const eqX = posX + Math.round(18 * (0.75 + 0.25 * scale));
    const eqY = posY + panelH / 2;
    for (let eq = 0; eq < 3; eq++) {
      const hBar = isPlaying ? 6 + Math.sin(vinylAngle * 2 + eq * 1.5) * 5 : 6;
      ctx.fillRect(eqX + eq * 4, eqY - hBar / 2, 2.5, hBar);
    }

    const textStartX = eqX + 22;
    const availW = Math.max(40, posX + panelW - 14 - textStartX);
    ctx.fillStyle = '#94a3b8';
    ctx.font = `600 ${Math.max(8, Math.round(10 * (0.75 + 0.25 * scale)))}px Plus Jakarta Sans, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(truncateToWidth('NOW PLAYING', availW), textStartX, posY + Math.round(panelH * 0.38));

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${fontSize}px Plus Jakarta Sans, sans-serif`;
    ctx.fillText(truncateToWidth(activeNumberedTitle, availW), textStartX, posY + Math.round(panelH * 0.38) + fontSize + 3);
    drawResizeHandle(posX + panelW, posY + panelH);
  }

  ctx.restore();
}

// =========================================================================
// AUTO LYRICS OVERLAY (Requirement 7: Groq / AI Synced Lyrics)
// =========================================================================
function renderAutoLyrics(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: AutoLyricsConfig,
  currentTime: number
) {
  const currentLine = config.lines.find(
    (l) => currentTime >= l.startSec && currentTime <= l.endSec
  );

  if (!currentLine) return;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = `700 ${config.fontSize}px Plus Jakarta Sans, sans-serif`;

  let y = height * 0.82;
  if (config.position === 'center') y = height * 0.5;
  if (config.position === 'top') y = height * 0.15;

  // Background pill
  const metrics = ctx.measureText(currentLine.text);
  const padX = 24;
  const padY = 12;
  const pillW = metrics.width + padX * 2;
  const pillH = config.fontSize + padY * 2;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
  ctx.beginPath();
  ctx.roundRect((width - pillW) / 2, y - config.fontSize - 4, pillW, pillH, 8);
  ctx.fill();

  if (config.displayStyle === 'karaoke_glow') {
    ctx.shadowBlur = 14;
    ctx.shadowColor = config.activeColor;
  }

  ctx.fillStyle = config.activeColor;
  ctx.fillText(currentLine.text, width / 2, y);

  ctx.restore();
}

// =========================================================================
// TEXT OVERLAYS
// =========================================================================
function renderTextOverlays(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  textOverlays: TextOverlay[],
  currentTime: number
) {
  textOverlays.forEach((item) => {
    const endSec = item.startSec + item.durationSec;
    if (currentTime < item.startSec || currentTime > endSec) return;

    const elapsed = currentTime - item.startSec;
    let alpha = item.opacity;

    if (item.animation === 'fade') {
      if (elapsed < 0.8) alpha = (elapsed / 0.8) * item.opacity;
      const remaining = endSec - currentTime;
      if (remaining < 0.8) alpha = (remaining / 0.8) * item.opacity;
    }

    let displayText = item.text;
    if (item.animation === 'typewriter') {
      const charsToShow = Math.floor((elapsed / 2.0) * item.text.length);
      displayText = item.text.slice(0, Math.max(1, charsToShow));
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.font = `600 ${item.fontSize}px ${item.fontFamily || 'Plus Jakarta Sans'}, sans-serif`;

    let x = width / 2;
    let y = height - 100;

    if (item.position === 'top_left') {
      x = 60;
      y = 80;
      ctx.textAlign = 'left';
    } else if (item.position === 'top_center') {
      x = width / 2;
      y = 80;
      ctx.textAlign = 'center';
    } else if (item.position === 'bottom_left') {
      x = 60;
      y = height - 80;
      ctx.textAlign = 'left';
    } else if (item.position === 'bottom_center') {
      x = width / 2;
      y = height - 80;
      ctx.textAlign = 'center';
    } else if (item.position === 'center') {
      x = width / 2;
      y = height / 2;
      ctx.textAlign = 'center';
    } else if (item.position === 'custom') {
      x = (width * item.customX) / 100;
      y = (height * item.customY) / 100;
      ctx.textAlign = 'center';
    }

    if (item.hasBackground) {
      const metrics = ctx.measureText(displayText);
      const textW = metrics.width;
      const padX = 18;
      const padY = 10;
      const boxX = ctx.textAlign === 'center' ? x - textW / 2 - padX : x - padX;
      const boxY = y - item.fontSize + 2;

      ctx.fillStyle = item.backgroundColor || 'rgba(0,0,0,0.65)';
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, textW + padX * 2, item.fontSize + padY * 2, 8);
      ctx.fill();
    }

    ctx.fillStyle = item.color || '#ffffff';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
    ctx.shadowBlur = 6;
    ctx.fillText(displayText, x, y);

    ctx.restore();
  });
}

// =========================================================================
// SPECTRUM RENDERING (14 STYLES)
// =========================================================================
function renderExtendedSpectrum(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  freqData: Uint8Array,
  config: SpectrumConfig,
  isPlaying: boolean,
  bassEnergy: number,
  fountainParticles: any[]
) {
  ctx.save();

  let centerY = height * 0.85;
  if (config.position === 'top') centerY = height * 0.18;
  if (config.position === 'center') centerY = height * 0.5;
  if (config.position === 'custom') {
    centerY = (height * config.customY) / 100;
  }

  const numBands = Math.min(config.bandsCount, freqData.length);
  const totalWidth = numBands * (config.barWidth + config.barGap);
  let startX = (width - totalWidth) / 2;
  if (config.position === 'custom') {
    startX = (width * config.customX) / 100 - totalWidth / 2;
  }

  const color1 = config.colorScheme === 'cyan_purple' ? '#06b6d4' :
                 config.colorScheme === 'sunset_fire' ? '#f97316' :
                 config.colorScheme === 'emerald_gold' ? '#10b981' :
                 config.colorScheme === 'electric_blue' ? '#38bdf8' :
                 config.colorScheme === 'custom' ? config.customColor1 : '#ffffff';

  const color2 = config.colorScheme === 'cyan_purple' ? '#a855f7' :
                 config.colorScheme === 'sunset_fire' ? '#ef4444' :
                 config.colorScheme === 'emerald_gold' ? '#eab308' :
                 config.colorScheme === 'electric_blue' ? '#6366f1' :
                 config.colorScheme === 'custom' ? config.customColor2 : '#cbd5e1';

  if (config.glowIntensity > 0) {
    ctx.shadowBlur = config.glowIntensity;
    ctx.shadowColor = color1;
  }

  if (config.style === 'radial_circle') {
    const radius = 90 * config.heightScale;
    const cX = width / 2;
    const cY = height / 2;
    const step = (Math.PI * 2) / numBands;

    for (let i = 0; i < numBands; i++) {
      const rawVal = isPlaying ? freqData[i] || 0 : Math.sin(i * 0.3) * 20 + 30;
      const barLen = (rawVal / 255) * 85 * config.sensitivity;
      const angle = i * step;

      const x1 = cX + Math.cos(angle) * radius;
      const y1 = cY + Math.sin(angle) * radius;
      const x2 = cX + Math.cos(angle) * (radius + barLen);
      const y2 = cY + Math.sin(angle) * (radius + barLen);

      ctx.strokeStyle = i % 2 === 0 ? color1 : color2;
      ctx.lineWidth = config.barWidth;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  } else if (config.style === 'radial_bars') {
    const cX = width / 2;
    const cY = height / 2;
    const baseRadius = 40;
    const step = (Math.PI * 2) / numBands;

    for (let i = 0; i < numBands; i++) {
      const rawVal = isPlaying ? freqData[i] || 0 : Math.sin(i * 0.2) * 25 + 35;
      const barLen = (rawVal / 255) * 140 * config.heightScale * config.sensitivity;
      const angle = i * step;

      const x1 = cX + Math.cos(angle) * (baseRadius + 10);
      const y1 = cY + Math.sin(angle) * (baseRadius + 10);
      const x2 = cX + Math.cos(angle) * (baseRadius + 10 + barLen);
      const y2 = cY + Math.sin(angle) * (baseRadius + 10 + barLen);

      const grad = ctx.createLinearGradient(x1, y1, x2, y2);
      grad.addColorStop(0, color1);
      grad.addColorStop(1, color2);
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(2, config.barWidth);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  } else if (config.style === 'radial_flower') {
    const cX = width / 2;
    const cY = height / 2;
    const step = (Math.PI * 2) / numBands;
    ctx.beginPath();
    for (let i = 0; i <= numBands; i++) {
      const idx = i % numBands;
      const rawVal = isPlaying ? freqData[idx] || 0 : 30;
      const r = 70 + (rawVal / 255) * 80 * config.heightScale * config.sensitivity;
      const angle = idx * step;
      const x = cX + Math.cos(angle) * r;
      const y = cY + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = color1;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = `${color2}22`;
    ctx.fill();
  } else if (config.style === 'neon_wave' || config.style === 'glowing_line') {
    ctx.beginPath();
    ctx.lineWidth = config.style === 'glowing_line' ? 4 : Math.max(2, config.barWidth);
    const grad = ctx.createLinearGradient(startX, 0, startX + totalWidth, 0);
    grad.addColorStop(0, color1);
    grad.addColorStop(1, color2);
    ctx.strokeStyle = grad;

    for (let i = 0; i < numBands; i++) {
      const rawVal = isPlaying ? freqData[i] || 0 : 25;
      const barH = (rawVal / 255) * 120 * config.heightScale * config.sensitivity;
      const x = startX + i * (config.barWidth + config.barGap);
      const y = centerY - barH;

      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else if (config.style === 'double_wave') {
    for (let phase = 0; phase < 2; phase++) {
      ctx.beginPath();
      ctx.lineWidth = 3;
      ctx.strokeStyle = phase === 0 ? color1 : color2;
      for (let i = 0; i < numBands; i++) {
        const rawVal = isPlaying ? freqData[i] || 0 : 25;
        const multiplier = phase === 0 ? 1 : -0.7;
        const barH = (rawVal / 255) * 80 * config.heightScale * config.sensitivity * multiplier;
        const x = startX + i * (config.barWidth + config.barGap);
        const y = centerY - barH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (config.style === 'digital_vu') {
    const blockH = 4;
    const blockGap = 2;
    const maxBlocks = 18;

    for (let i = 0; i < numBands; i++) {
      const rawVal = isPlaying ? freqData[i] || 0 : Math.sin(i * 0.4) * 20 + 20;
      const activeBlocks = Math.floor((rawVal / 255) * maxBlocks * config.sensitivity);
      const x = startX + i * (config.barWidth + config.barGap);

      for (let b = 0; b < maxBlocks; b++) {
        const y = centerY - b * (blockH + blockGap);
        const isActive = b <= activeBlocks;

        if (isActive) {
          if (b > maxBlocks * 0.8) ctx.fillStyle = '#ef4444';
          else if (b > maxBlocks * 0.6) ctx.fillStyle = '#f59e0b';
          else ctx.fillStyle = color1;
        } else {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
        }

        ctx.fillRect(x, y, config.barWidth, blockH);
      }
    }
  } else if (config.style === 'block_equalizer') {
    const blockH = 6;
    const blockGap = 2;

    for (let i = 0; i < numBands; i++) {
      const rawVal = isPlaying ? freqData[i] || 0 : (Math.sin(i * 0.4) + 1) * 25;
      const barH = Math.max(blockH, (rawVal / 255) * 130 * config.heightScale * config.sensitivity);
      const x = startX + i * (config.barWidth + config.barGap);
      const totalBlocks = Math.floor(barH / (blockH + blockGap));

      for (let b = 0; b < totalBlocks; b++) {
        const y = centerY - b * (blockH + blockGap);
        ctx.fillStyle = b % 2 === 0 ? color1 : color2;
        ctx.fillRect(x, y, config.barWidth, blockH);
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, centerY - totalBlocks * (blockH + blockGap) - 4, config.barWidth, 2);
    }
  } else if (config.style === 'frequency_dots') {
    for (let i = 0; i < numBands; i++) {
      const rawVal = isPlaying ? freqData[i] || 0 : (Math.sin(i * 0.5) + 1) * 30;
      const barH = (rawVal / 255) * 130 * config.heightScale * config.sensitivity;
      const x = startX + i * (config.barWidth + config.barGap) + config.barWidth / 2;
      const y = centerY - barH;

      ctx.fillStyle = i % 2 === 0 ? color1 : color2;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(3, config.barWidth / 2), 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `${color1}33`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, centerY);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  } else if (config.style === 'particles_fountain') {
    if (isPlaying && bassEnergy > 0.15) {
      for (let k = 0; k < 3; k++) {
        fountainParticles.push({
          x: width / 2 + (Math.random() - 0.5) * 300,
          y: centerY,
          vx: (Math.random() - 0.5) * 4,
          vy: -(Math.random() * 8 + bassEnergy * 10),
          life: 1.0,
          color: Math.random() > 0.5 ? color1 : color2,
        });
      }
    }
    for (let pIdx = fountainParticles.length - 1; pIdx >= 0; pIdx--) {
      const fp = fountainParticles[pIdx];
      fp.x += fp.vx;
      fp.y += fp.vy;
      fp.vy += 0.3;
      fp.life -= 0.02;

      if (fp.life <= 0) {
        fountainParticles.splice(pIdx, 1);
        continue;
      }
      ctx.save();
      ctx.fillStyle = fp.color;
      ctx.globalAlpha = fp.life;
      ctx.beginPath();
      ctx.arc(fp.x, fp.y, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (config.style === 'ring_waveform') {
    const cX = width / 2;
    const cY = height / 2;
    for (let r = 0; r < 4; r++) {
      const ringRadius = 50 + r * 35 + bassEnergy * 40;
      ctx.beginPath();
      ctx.arc(cX, cY, ringRadius, 0, Math.PI * 2);
      ctx.strokeStyle = r % 2 === 0 ? color1 : color2;
      ctx.lineWidth = 2 + (4 - r);
      ctx.globalAlpha = 0.8 - r * 0.18;
      ctx.stroke();
    }
  } else if (config.style === 'cyber_poly') {
    const cX = width / 2;
    const cY = height / 2;
    const sides = 6;
    const polyRadius = 70 + bassEnergy * 60;
    ctx.beginPath();
    for (let s = 0; s < sides; s++) {
      const angle = (s * 2 * Math.PI) / sides;
      const px = cX + polyRadius * Math.cos(angle);
      const py = cY + polyRadius * Math.sin(angle);
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = color1;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = `${color2}1a`;
    ctx.fill();
  } else {
    // bars & mirror_bars
    const isMirror = config.style === 'mirror_bars';

    for (let i = 0; i < numBands; i++) {
      const rawVal = isPlaying ? freqData[i] || 0 : (Math.sin(i * 0.4) + 1) * 20;
      const barH = Math.max(3, (rawVal / 255) * 140 * config.heightScale * config.sensitivity);
      const x = startX + i * (config.barWidth + config.barGap);

      const grad = ctx.createLinearGradient(x, centerY, x, centerY - barH);
      grad.addColorStop(0, color1);
      grad.addColorStop(1, color2);
      ctx.fillStyle = grad;

      ctx.beginPath();
      ctx.roundRect(x, centerY - barH, config.barWidth, barH, [config.barRadius, config.barRadius, 0, 0]);
      ctx.fill();

      if (isMirror) {
        ctx.fillStyle = color1;
        ctx.globalAlpha = 0.4;
        ctx.beginPath();
        ctx.roundRect(x, centerY, config.barWidth, barH * 0.5, [0, 0, config.barRadius, config.barRadius]);
        ctx.fill();
        ctx.globalAlpha = 1.0;
      }
    }
  }

  ctx.restore();
}
