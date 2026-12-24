export type MediaType = 'video' | 'image';

export interface MediaItem {
  id: string;
  name: string;
  type: MediaType;
  url: string;
  localPath?: string;
  file?: File;
  duration: number; // in seconds (for image: display duration; for video: video length)
  isMuted: boolean;
  volume?: number; // 0.0 to 2.0 (default 1.0)
  speed: number; // 0.25 to 4.0
  order: number;
  width?: number;
  height?: number;
  proxyStatus?: 'none' | 'checking' | 'converting' | 'ready' | 'failed';
  proxyUrl?: string;
  previewMode?: 'native' | 'direct-stream';
  previewFrameUrl?: string;
  previewStreamUrl?: string;
  previewAudioUrl?: string;
  videoCodec?: string;
  proxyError?: string;
  proxyStatusText?: string;
}

export interface IntroMediaItem {
  id: string;
  name: string;
  type: MediaType;
  url: string;
  localPath?: string;
  file?: File;
  duration: number; // for video: actual duration; for image: configured display duration (s)
  isMuted: boolean; // relevant if type === 'video'
  speed: number; // 0.25 to 4.0
  proxyStatus?: 'none' | 'checking' | 'converting' | 'ready' | 'failed';
  proxyUrl?: string;
  previewMode?: 'native' | 'direct-stream';
  previewFrameUrl?: string;
  previewStreamUrl?: string;
  previewAudioUrl?: string;
  videoCodec?: string;
  proxyError?: string;
  proxyStatusText?: string;
}

export type IntroAudioStartMode = 'from_start' | 'after_intro';

export interface AudioTrack {
  id: string;
  name: string;
  artist?: string;
  url: string;
  localPath?: string;
  file?: File;
  duration: number; // raw duration in seconds
  trimStartSec?: number; // timeline trim start (seconds)
  trimEndSec?: number; // timeline trim end (seconds)
  fadeInSec?: number;
  fadeOutSec?: number;
  speed?: number; // 0.5 to 2.0
  pan?: number; // -1.0 (Left) to +1.0 (Right), default 0
  startOffsetSec?: number;
  lane?: number; // vertical track row (0 = top lane, 1+ = lower lanes)
  volume: number; // 0.0 to 2.0 (default 1.0)
  isMuted: boolean;
  order: number;
}

export type MasteringEqPreset =
  | 'flat'
  | 'warm_lofi'
  | 'bass_boost'
  | 'vocal_clear'
  | 'studio_bright'
  | 'deep_relax'
  | 'acoustic_nature'
  | 'cinema_wide'
  | 'pop_modern'
  | 'jazz_cafe'
  | 'electronic_edm'
  | 'rock_punch'
  | 'classical_hall'
  | 'radio_podcast'
  | 'crystal_treble'
  | 'night_listen'
  | 'custom';

export interface AudioMasteringConfig {
  enabled: boolean;
  preset: MasteringEqPreset;
  // 10-Band Manual Graphic EQ (-12 to +12 dB)
  eq31: number;
  eq62: number;
  eq125: number;
  eq250: number;
  eq500: number;
  eq1000: number;
  eq2000: number;
  eq4000: number;
  eq8000: number;
  eq16000: number;
  // Legacy 5-band compatibility aliases
  eq60?: number;
  eq230?: number;
  eq910?: number;
  eq3600?: number;
  eq14000?: number;
  stereoWidth: number; // 0.0 (Mono) to 2.0 (Wide Stereo Pad), 1.0 default
  stereoPan: number;   // -1.0 (Left) to +1.0 (Right), 0.0 default
  masterGainDb: number; // -12 to +12 dB
  limiterEnabled: boolean;
}

export type SoundFxType = 'rain' | 'campfire' | 'waves' | 'forest_birds' | 'stream' | 'vinyl_crackle' | 'custom';

export interface SoundFxItem {
  id: string;
  name: string;
  type: SoundFxType;
  url?: string;
  localPath?: string;
  file?: File;
  duration?: number;
  trimStartSec?: number;
  trimEndSec?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  speed?: number;
  pan?: number; // -1.0 (Left) to +1.0 (Right), default 0
  startOffsetSec?: number; // horizontal timeline offset in seconds
  lane?: number; // vertical track row (0 = top lane, 1+ = lower lanes)
  volume: number; // 0.0 to 2.0 (default 0.6)
  isMuted: boolean;
  isSynthesized?: boolean;
}

export type SpectrumStyle = 
  | 'bars'
  | 'mirror_bars'
  | 'neon_wave'
  | 'double_wave'
  | 'radial_circle'
  | 'radial_bars'
  | 'radial_flower'
  | 'glowing_line'
  | 'digital_vu'
  | 'block_equalizer'
  | 'frequency_dots'
  | 'particles_fountain'
  | 'ring_waveform'
  | 'cyber_poly';

export type SpectrumPosition = 'bottom' | 'center' | 'top' | 'custom';

export type SpectrumRenderMode = 'fast_loop' | 'audio_reactive';

export interface SpectrumConfig {
  enabled: boolean;
  renderMode?: SpectrumRenderMode;
  style: SpectrumStyle;
  position: SpectrumPosition;
  customX: number; // percent 0-100
  customY: number; // percent 0-100
  bandsCount: number; // 16, 32, 64, 128
  barWidth: number; // pixels
  barGap: number; // pixels
  barRadius: number; // pixels
  heightScale: number; // multiplier 0.2 to 2.0
  colorScheme: 'cyan_purple' | 'sunset_fire' | 'emerald_gold' | 'electric_blue' | 'monochrome_white' | 'custom';
  customColor1: string;
  customColor2: string;
  glowIntensity: number; // 0 to 20
  sensitivity: number; // 0.5 to 2.5
}

export type TimestampDisplayMode = 'single' | 'full';

export type TimestampOverlayStyle = 
  | 'glass_badge'
  | 'retro_vinyl'
  | 'cyber_hud'
  | 'lower_third'
  | 'sidebar_tracklist'
  | 'header_ticker';

export interface TimestampConfig {
  enabled: boolean;
  mode: TimestampDisplayMode;
  style: TimestampOverlayStyle;
  position: 'bottom_left' | 'bottom_right' | 'top_left' | 'top_right' | 'bottom_center' | 'custom';
  customX?: number; // percent 0-100 on canvas
  customY?: number; // percent 0-100 on canvas
  widthScale?: number; // scaling factor 0.5 to 2.0
  fontSize: number; // 10 to 36
  bgOpacity: number; // 0.0 to 1.0 (only background opacity, text stays 100%)
  accentColor: string;
  showTimeRemaining: boolean;
}

export type TextPosition = 'top_left' | 'top_center' | 'bottom_left' | 'bottom_center' | 'center' | 'custom';
export type TextAnimation = 'fade' | 'slide_up' | 'typewriter' | 'pulse' | 'none';

export interface TextOverlay {
  id: string;
  text: string;
  startSec: number;
  durationSec: number;
  position: TextPosition;
  customX: number; // percent
  customY: number; // percent
  fontFamily: string;
  fontSize: number;
  color: string;
  backgroundColor: string;
  hasBackground: boolean;
  animation: TextAnimation;
  opacity: number;
}

export interface LogoOverlayConfig {
  enabled: boolean;
  name: string;
  url: string;
  localPath?: string;
  file?: File;
  x: number; // percent 0-100 from left edge
  y: number; // percent 0-100 from top edge
  widthPercent: number; // percent of canvas width (4-60)
  opacity: number; // 0.1 to 1.0
  aspectRatio: number; // naturalWidth / naturalHeight
}

export type ParticleType = 
  | 'none' 
  | 'rain' 
  | 'snow' 
  | 'dust_stars' 
  | 'dreamy_bokeh' 
  | 'fireflies'
  | 'floating_hearts'
  | 'falling_leaves'
  | 'sakura_petals'
  | 'matrix_rain'
  | 'cosmic_meteors'
  | 'fire_embers'
  | 'floating_bubbles'
  | 'sparkle_stars'
  | 'golden_dust'
  | 'aurora_orb'
  | 'dandelion_seeds'
  | 'lavender_petals'
  | 'floating_lanterns'
  | 'raindrops_glass'
  | 'mystic_fog'
  | 'prism_bokeh'
  | 'galaxy_nebula'
  | 'neon_sparks'
  | 'ash_embers'
  | 'butterfly_glow'
  | 'diamond_sparkles'
  | 'rainbow_glitter'
  | 'sunbeam_sparkles'
  | 'fireworks_burst'
  | 'neon_confetti'
  | 'electric_plasma'
  | 'crystal_prism'
  | 'cyber_hearts'
  | 'magic_fairy_dust'
  | 'solar_flares';

export type VideoFilterStyle = 
  | 'none' 
  | 'warm_lofi' 
  | 'teal_orange' 
  | 'film_grain' 
  | 'vhs_glitch' 
  | 'cyberpunk_neon' 
  | 'dreamy_glow' 
  | 'noir_monochrome' 
  | 'vintage_polaroid' 
  | 'anime_vibrant' 
  | 'sunset_golden' 
  | 'chromatic_aberration' 
  | 'crt_scanlines';

export interface VideoEffectsConfig {
  seamlessTransition: boolean;
  crossfadeDuration: number; // in seconds (0.5 - 5.0)
  introSeamlessTransition?: boolean;
  introCrossfadeDuration?: number; // in seconds (0.5 - 4.0)
  audioCrossfade: boolean;
  loopMode: 'loop_forward' | 'boomerang';
  
  // Particle & motion
  particleType: ParticleType;
  particleDensity: number; // 1 to 5
  particleSpeed: number; // 0.5 to 3.0
  
  // Beat sync
  beatReactiveZoom: boolean;
  beatZoomIntensity: number; // 1.0 to 1.25
  beatGlow: boolean;
  
  // Color & Filter
  filterStyle: VideoFilterStyle;
  vignette: boolean;
  grainIntensity: number;
}

export interface LyricLine {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
}

export interface AutoLyricsConfig {
  enabled: boolean;
  groqApiKey: string;
  lines: LyricLine[];
  displayStyle: 'karaoke_glow' | 'center_cinema' | 'minimal_subtitle' | 'retro_typewriter';
  fontSize: number;
  activeColor: string;
  inactiveColor: string;
  position: 'bottom' | 'center' | 'top';
  isGenerating: boolean;
}

export interface YouTubeCredentialFile {
  clientId: string;
  clientSecret: string;
  projectId: string;
  authUri?: string;
  tokenUri?: string;
  redirectUris?: string[];
  rawJson?: string;
  fileName?: string;
  isLoaded: boolean;
}

export type RenderDurationMode = 'audio_length' | 'custom_time';

export type ResolutionPreset = '1080p' | '4k' | '720p' | 'vertical_shorts' | 'square';

export interface RenderConfig {
  durationMode: RenderDurationMode;
  customHours: number;
  customMinutes: number;
  customSeconds: number;
  outputFolder: string;
  outputFilename: string;
  containerFormat: 'mp4' | 'mkv' | 'webm' | 'mov';
  videoCodec?: 'h264' | 'hevc';
  resolutionPreset: ResolutionPreset;
  fps: 30 | 60 | 24;
  useStreamCopyIfPossible: boolean;
  hardwareAcceleration: 'auto' | 'nvenc' | 'qsv' | 'amf' | 'videotoolbox' | 'cpu';
  videoBitrate: string; // e.g. "8M", "15M", "25M"
  audioBitrate: string; // "320k", "256k", "192k"
  crf: number; // 18 to 28
  preset: 'ultrafast' | 'superfast' | 'veryfast' | 'fast' | 'medium' | 'slow';
  compressionMode?: 'visually_lossless' | 'hevc_ultra' | 'cbr' | 'high_bitrate';
  keyframeIntervalSec?: number; // Keyframe interval (GOP) in seconds; 0 = Auto Smart Engine, recommended default = 2
  h264Profile?: 'auto' | 'high' | 'main' | 'baseline';
  frameRateMode?: 'auto' | 'cfr';
  bFrames?: 'auto' | '2' | '0';
  audioSampleRate?: 44100 | 48000;
  pixelColorStandard?: 'sdr_yuv420p_bt709' | 'auto';
  injectMetadata?: boolean;
}

export interface YouTubeUploadConfig {
  connected: boolean;
  channelName?: string;
  channelAvatar?: string;
  title: string;
  description: string;
  tags: string[];
  category: string;
  privacyStatus: 'public' | 'unlisted' | 'private';
  madeForKids: boolean;
  thumbnailUrl?: string;
  thumbnailBlob?: Blob;
  generatedConcept?: any;
}

export interface SmartMetadataItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  composer?: string;
  performer?: string;
  description: string;
  genre: string;
  date: string; // YYYY-MM-DD
  creationTime: string; // ISO 8601 with timezone (e.g. 2026-03-15T14:22:10+07:00)
  copyright: string;
  copyrightUrl: string; // Real verification URL to prevent theft
  publisher: string;
  isrcCode: string; // Unique International Standard Recording Code
  
  // 11 Core User Metadata Fields
  recordingDate?: string; // Tanggal Perekaman (YYYY-MM-DD)
  camera?: string; // Kamera untuk merekam (e.g. "Sony FX3 Cinema Line Full-Frame (FE 24-70mm F2.8 GM II)")
  gps?: string; // GPS Koordinat Real (e.g. "+35.0167+135.6713+042.000/ (Kyoto, Japan)")
  url?: string; // URL Lisensi Resmi (e.g. "https://loopizz.pro/verify-license/dmca/LPZ-...")

  // Camera & Device Hardware Provenance
  cameraMake: string; // e.g. "Sony", "Canon", "Blackmagic Design", "RED"
  cameraModel: string; // e.g. "FX3 Cinema Line Full-Frame", "EOS R5 C", "Pocket Cinema 6K G2"
  lensModel: string; // e.g. "FE 24-70mm F2.8 GM II", "RF 35mm F1.8 Macro IS STM"
  cameraSerial: string; // e.g. "SN-7729104-JP"
  focalLength?: string; // e.g. "35mm"
  isoSpeed?: string; // e.g. "ISO 640"
  
  // Real GPS & Geographic Provenance (ISO 6709)
  gpsLocation: string; // Real location name, e.g. "Arashiyama Bamboo Grove, Kyoto, Japan"
  gpsCoordinates: string; // ISO 6709 format: "+35.0167+135.6713+042.000/"
  latitude: number;
  longitude: number;
  city: string;
  country: string;
  
  // Encoding, Software & Language
  encoder: string; // e.g. "Loopizz Pro Studio Mastering Engine v3.0 (libx264 Core 164)"
  software: string; // e.g. "Loopizz Pro Video Workstation"
  language: string; // ISO 639-2 (e.g. "ind", "eng", "jpn")
  languageLabel: string; // e.g. "Indonesian (id-ID)", "English (en-US)"
  
  tags: string[];
  comment?: string;
  isUsed: boolean;
  usedAt?: string;
}

export type LicenseTier =
  | 'free_trial'
  | 'trial_1h'
  | 'trial_6h'
  | 'trial_24h'
  | 'trial_3d'
  | 'trial_7d'
  | 'trial_30d'
  | 'pro_single_hwid'
  | 'studio_lifetime';

export interface LicenseInfo {
  hwid: string;
  licenseKey: string;
  isActivated: boolean;
  tier: LicenseTier;
  email?: string;
  activatedAt?: string;
  expiresAt?: string;
  isExpired?: boolean;
  trialUsed?: boolean;
  released?: boolean;
  clientName?: string;
  expiryDate?: string;
}

export type AppTheme = 'dark_studio' | 'cyber_slate' | 'oled_black' | 'midnight_blue';

export interface YouTubeResearchVideo {
  videoId: string;
  url: string;
  title: string;
  descriptionSnippet: string;
  thumbnail: string;
  channelId: string;
  channelTitle: string;
  channelUrl: string;
  channelAvatar?: string;
  channelSubscriberCount?: number;
  channelSubscriberCountText?: string;
  publishedText: string;
  viewCountText: string;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  durationText: string;
  durationSec: number;
  isLive: boolean;
  concurrentViewersText?: string;
  badges?: string[];
  tags?: string[];
  categoryId?: string;
  source?: string;
}

export interface YouTubeResearchChannel {
  channelId: string;
  title: string;
  handle: string;
  url: string;
  avatar: string;
  description: string;
  subscriberCountText: string;
  subscriberCount: number;
  videoCountText?: string;
  viewCountText?: string;
  country?: string;
  verified?: boolean;
}

export interface YouTubeTranscriptLine {
  startSec: number;
  endSec: number;
  startFormatted: string;
  text: string;
}

export interface YouTubeCommentItem {
  author: string;
  text: string;
  likes: number;
  publishedText: string;
}

export interface YouTubeDeepVideoDetails {
  videoId: string;
  url: string;
  title: string;
  fullDescription: string;
  category: string;
  publishDate: string;
  publishDateFormatted?: string;
  publishTimeWib?: string;
  publishTimeDetail?: string;
  publishTimePeriod?: string;
  publishHasExactTime?: boolean;
  ageDays: number;
  viewsPerDay: number;
  viewCount: number;
  viewCountText: string;
  likeCount: number;
  commentCount: number;
  engagementRateText: string;
  likesPer1kText: string;
  durationSec: number;
  durationText: string;
  tags: string[];
  hashtags: string[];
  chapters: Array<{ timeText: string; startSec: number; title: string }>;
  captionLanguages: string[];
  maxResolutionLabel: string;
  fpsLabel: string;
  definition: string;
  isLiveContent: boolean;
  isFamilySafe: boolean | null;
  channelTitle: string;
  channelHandle: string;
  channelUrl: string;
  channelSubscribersText: string;
  channelVerified: boolean;
  externalLinks: string[];
  loudnessDb?: string;
  thumbnailUrl?: string;
}

export interface YouTubeDeepChannelDetails {
  channelId: string;
  title: string;
  handle: string;
  url: string;
  avatar: string;
  bannerUrl?: string;
  fullDescription: string;
  country: string;
  joinedDateText: string;
  verified: boolean;
  subscriberCount: number;
  subscriberCountText: string;
  totalViewsText: string;
  totalVideosText: string;
  channelKeywords: string[];
  externalLinks: string[];
  avgViewsText: string;
  medianViewsText: string;
  viralSpikeRatioText: string;
  avgDurationText: string;
  uploadPatternSummary: string;
}

export interface YouTubeAnalysisResult {
  ringkasanPerforma: string;
  kekuatanJudulDanHook: string;
  perilakuPenontonDanKomentar: string;
  polaViralDanTrending?: string;
  pengaturanDanFormulaKreator?: string;
  rahasiaRetensiPenontonBetah?: string;
  strategiPanenSubscriber?: string;
  blueprintTiruDanUngguli?: string[];
  skorViralitas?: {
    nilaiTotal: number;
    ctrPotensial: string;
    retensiPotensial: string;
    engagementRatio: string;
    kecepatanTrending: string;
  };
  topikDanSudutKontenBaru: string[];
  rekomendasiJudul: string[];
  kataKunciSEO: string[];
  strategiVisualDanAudio: string;
  rekomendasiJamUpload?: string;
}

export interface YouTubeSavedResearchItem {
  id: string;
  kind: 'video' | 'channel';
  savedAt: string;
  video?: YouTubeResearchVideo;
  channel?: YouTubeResearchChannel;
}

export interface AudioCutOutputItem {
  id: string;
  source: 'cut';
  title: string;
  parentTitle?: string;
  author?: string;
  thumbnail?: string;
  format: string;
  filename: string;
  outputPath: string;
  outputFolder: string;
  fileSizeBytes: number;
  durationSec: number;
  startSec?: number;
  endSec?: number;
  downloadedAt: string;
}

export type MurotalAspectRatio = '16:9' | '9:16' | '1:1' | '4:5';

export type MurotalAnimationStyle = 'fade' | 'slide_up' | 'zoom_soft' | 'none';

export type MurotalDividerStyle =
  | 'ornament_classic'
  | 'diamond_calligraphy'
  | 'gradient_line'
  | 'double_minimal'
  | 'islamic_star'
  | 'dots_glow'
  | 'none';

export interface MurotalCue {
  id: string;
  label: string; // e.g., "Basmala", "36:1", "36:2", or "Manual #1"
  startSec: number;
  endSec: number;
  arabic: string;
  translation: string;
}

export type MurotalAudioEffectPreset =
  | 'original'
  | 'masjid_nabawi'
  | 'masjidil_haram'
  | 'masjid_agung'
  | 'mushola_hangat'
  | 'cathedral_deep'
  | 'qari_merdu'
  | 'tahajud_syahdu'
  | 'angelic_shimmer'
  | 'warm_velvet'
  | 'subuh_damai'
  | 'crystal_clear'
  | 'studio_qari_pro'
  | 'podcast_dakwah'
  | 'de_noise_clean'
  | 'gua_hira'
  | 'lembah_gema'
  | 'epic_stadium_3d';

export interface MurotalStyleConfig {
  aspectRatio: MurotalAspectRatio;
  animation: MurotalAnimationStyle;
  wbwEnabled: boolean;
  wbwBaseColor: string;
  wbwHighlightColor: string;
  arabicFont: string;
  arabicColor: string;
  arabicSize: number; // 20..150 (default 60%)
  arabicPosY: number; // 5..95 (default 72%)
  translationFont: string;
  translationColor: string;
  translationSize: number; // 20..150 (default 55%)
  translationPosY: number; // 5..95 (default 86%)
  dividerEnabled: boolean;
  dividerStyle: MurotalDividerStyle;
  dividerColor: string;
  dividerSize: number; // 10..100 (default 70%)
  dividerPosY: number; // 5..95 (default 80%)
  videoDimOpacity: number; // 0..0.85 subtle dark scrim for legibility
  seamlessTransition: boolean; // head-to-tail video crossfade loop
  crossfadeDuration: number; // 0.5..4.0 seconds
  audioZeroClick: boolean; // subtle fade-in/out to prevent start/end click
  audioEffectEnabled: boolean;
  audioEffectPreset: MurotalAudioEffectPreset;
  audioReverbMix: number; // 0..100
  audioClarity: number; // -6..8 dB
  audioWarmth: number; // -6..8 dB
  audioStereoWidth: number; // 0..100
}

export interface MurotalRenderHistoryItem {
  id: string;
  projectName: string;
  surahLabel: string;
  cueCount: number;
  aspectRatio: MurotalAspectRatio;
  resolutionLabel: string;
  durationSec: number;
  outputPath: string;
  fileSizeMB?: string;
  jobId?: string;
  renderedAt: string;
}

export interface MurotalCropRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MurotalWorkspaceConfig {
  subtitleEnabled: boolean;
  subtitleMode?: 'softsub' | 'hardsub';
  surahLabel: string;
  cues: MurotalCue[];
  styleConfig: MurotalStyleConfig;
}
