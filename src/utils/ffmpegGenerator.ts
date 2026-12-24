import { MediaItem, IntroMediaItem, IntroAudioStartMode, AudioTrack, SoundFxItem, SpectrumConfig, TextOverlay, VideoEffectsConfig, RenderConfig, MurotalWorkspaceConfig } from '../types';
import { formatSecondsToTime, getEffectiveTrackDuration, TrackTimestamp } from './timeFormat';

export interface FFmpegScriptOutput {
  command: string;
  ffprobeCommand: string;
  batScript: string;
  shScript: string;
  isStreamCopy: boolean;
  streamCopyBlockers: string[];
  estimatedDurationSec: number;
}

export function generateFFmpegCommand(
  mediaItems: MediaItem[],
  audioTracks: AudioTrack[],
  soundFxList: SoundFxItem[],
  spectrum: SpectrumConfig,
  textOverlays: TextOverlay[],
  effects: VideoEffectsConfig,
  renderConfig: RenderConfig,
  timestamps: TrackTimestamp[],
  introMedia?: IntroMediaItem | null,
  audioStartMode: IntroAudioStartMode = 'from_start',
  murotalConfig?: MurotalWorkspaceConfig | null
): FFmpegScriptOutput {
  const videoCount = mediaItems.filter((m) => m.type === 'video').length;
  const hasAllVideos = mediaItems.length > 0 && videoCount === mediaItems.length;
  const hasAnyAudioInput =
    audioTracks.some((a) => !a.isMuted) ||
    soundFxList.some((s) => !s.isMuted) ||
    mediaItems.some((m) => m.type === 'video' && !m.isMuted && (m.volume ?? 1) > 0) ||
    Boolean(introMedia && introMedia.type === 'video' && !introMedia.isMuted);

  const streamCopyBlockers: string[] = [];
  if (mediaItems.length === 0) streamCopyBlockers.push('Belum ada media');
  else if (!hasAllVideos) streamCopyBlockers.push('Input gambar statis / campuran');
  if (introMedia) {
    streamCopyBlockers.push(`Video/Gambar Intro (${introMedia.type === 'video' ? 'Video' : 'Gambar'} 1x di Awal)`);
  }
  if (spectrum?.enabled && hasAnyAudioInput) streamCopyBlockers.push('Spektrum Audio');
  if (textOverlays?.some((t) => String(t.text || '').trim() !== '')) streamCopyBlockers.push('Teks on Video');
  if (murotalConfig?.subtitleEnabled && murotalConfig.cues.length > 0) {
    if (murotalConfig.subtitleMode !== 'softsub') {
      streamCopyBlockers.push('Subtitle Murotal (Hardsub Permanen)');
    } else if (Number(murotalConfig.styleConfig?.videoDimOpacity || 0) > 0.01) {
      streamCopyBlockers.push('Dim Gelap Background Murotal');
    }
  }
  if (effects?.seamlessTransition) streamCopyBlockers.push('Video Seamless Crossfade');
  if ((effects?.filterStyle && effects.filterStyle !== 'none') || effects?.vignette) streamCopyBlockers.push('Filter Visual / Vignette');
  if (effects?.particleType && effects.particleType !== 'none') streamCopyBlockers.push(`Efek Partikel (${effects.particleType})`);
  if (mediaItems.some((m) => m.type === 'video' && Math.abs((Number(m.speed) || 1) - 1) > 0.01)) streamCopyBlockers.push('Speed Video != 1x');

  const isStreamCopy = Boolean(renderConfig.useStreamCopyIfPossible) && hasAllVideos && streamCopyBlockers.length === 0;

  // Calculate effective intro duration (seconds)
  const introEffDurSec = introMedia
    ? Math.max(0.5, Number(introMedia.duration || 5) / Math.max(0.25, Number(introMedia.speed || 1)))
    : 0;

  // Calculate target duration in seconds (respecting speed, trims & intro delay if audio starts after intro)
  const totalAudioDuration = audioTracks
    .filter((t) => !t.isMuted)
    .reduce((sum, t) => sum + getEffectiveTrackDuration(t), 0);
  let targetDurationSec = 0;
  if (renderConfig.durationMode === 'audio_length') {
    if (totalAudioDuration > 0) {
      targetDurationSec = Math.round(totalAudioDuration + (introMedia && audioStartMode === 'after_intro' ? introEffDurSec : 0));
    } else {
      targetDurationSec = 3600;
    }
  } else {
    targetDurationSec = 
      (renderConfig.customHours * 3600) + 
      (renderConfig.customMinutes * 60) + 
      (renderConfig.customSeconds || 0);
    if (targetDurationSec <= 0) targetDurationSec = 3600;
  }

  const durationStr = formatSecondsToTime(targetDurationSec, true);
  const outPath = `${renderConfig.outputFolder || './Loopizz_Exports'}/${renderConfig.outputFilename || 'Loopizz_Pro_Output'}.${renderConfig.containerFormat}`;

  // Hardware acceleration encoder map (H.264 vs direct H.265/HEVC)
  const useHevc =
    (renderConfig.videoCodec === 'hevc' || renderConfig.compressionMode === 'hevc_ultra') &&
    renderConfig.containerFormat !== 'webm';
  let vcodec = useHevc ? 'libx265' : 'libx264';
  if (renderConfig.hardwareAcceleration === 'nvenc') {
    vcodec = useHevc ? 'hevc_nvenc' : 'h264_nvenc';
  } else if (renderConfig.hardwareAcceleration === 'qsv') {
    vcodec = useHevc ? 'hevc_qsv' : 'h264_qsv';
  } else if (renderConfig.hardwareAcceleration === 'amf') {
    vcodec = useHevc ? 'hevc_amf' : 'h264_amf';
  } else if (renderConfig.hardwareAcceleration === 'videotoolbox') {
    vcodec = useHevc ? 'hevc_videotoolbox' : 'h264_videotoolbox';
  }

  // Resolution specs
  const resMap: Record<string, { w: number; h: number }> = {
    '1080p': { w: 1920, h: 1080 },
    '4k': { w: 3840, h: 2160 },
    '720p': { w: 1280, h: 720 },
    'vertical_shorts': { w: 1080, h: 1920 },
    'square': { w: 1080, h: 1080 },
  };
  const targetRes = resMap[renderConfig.resolutionPreset] || { w: 1920, h: 1080 };

  // ffprobe command
  const primaryInput = mediaItems.length > 0 ? (mediaItems[0].localPath || mediaItems[0].name) : 'input.mp4';
  const ffprobeCommand = `ffprobe -v error -show_entries stream=width,height,codec_name,duration,bit_rate -of default=noprint_wrappers=1 "${primaryInput}"`;

  // CASE 1: STREAM COPY MODE (Blazing fast loop without video re-encode)
  if (isStreamCopy) {
    const primaryMedia = mediaItems.find((m) => m.type === 'video') || mediaItems[0];
    const mediaPath = primaryMedia.localPath || primaryMedia.name;
    const activeTracks = audioTracks.filter((a) => !a.isMuted);
    const audioInput = activeTracks.length > 0 ? (activeTracks[0].localPath || activeTracks[0].name) : '';

    const primaryVol = primaryMedia.isMuted ? 0 : (typeof primaryMedia.volume === 'number' ? primaryMedia.volume : 1.0);
    const streamAudioFlags = audioInput
      ? `-c:a aac -b:a ${renderConfig.audioBitrate || '320k'} -map 0:v:0 -map 1:a:0`
      : primaryVol <= 0.005
      ? '-an -map 0:v:0'
      : Math.abs(primaryVol - 1.0) >= 0.02
      ? `-af "volume=${primaryVol.toFixed(2)}" -c:a aac -b:a ${renderConfig.audioBitrate || '320k'} -map 0:v:0 -map 0:a?`
      : '-c:a copy';

    const cmd = [
      'ffmpeg -y',
      `-stream_loop -1 -fflags +genpts -i "${mediaPath}"`,
      audioInput ? `-stream_loop -1 -i "${audioInput}"` : '',
      `-t ${durationStr}`,
      '-c:v copy',
      streamAudioFlags,
      `-movflags +faststart "${outPath}"`
    ].filter(Boolean).join(' ');

    const batScript = `@echo off
echo ====================================================
echo  Loopizz Pro - FFmpeg Stream Copy Engine
echo ====================================================
echo Input Video: ${mediaPath}
echo Output: ${outPath}
echo Mode: Stream Copy (Ultra-Fast, Zero Quality Loss)
echo Target Duration: ${durationStr}
echo.

${cmd}

echo.
echo [DONE] Video render finished! Check: ${outPath}
pause
`;

    const shScript = `#!/usr/bin/env bash
# Loopizz Pro - FFmpeg Stream Copy Engine
set -e

echo "=== Loopizz Pro: Starting Stream Copy Render ==="
echo "Target Duration: ${durationStr}"
echo "Output: ${outPath}"

${cmd}

echo "[DONE] Render complete -> ${outPath}"
`;

    return {
      command: cmd,
      ffprobeCommand,
      batScript,
      shScript,
      isStreamCopy: true,
      streamCopyBlockers,
      estimatedDurationSec: targetDurationSec,
    };
  }

  // CASE 2: FILTER COMPLEX RE-ENCODE MODE (Effects, Spectrum, Audio Mix, Transitions, Text Overlays)
  const filterParts: string[] = [];
  const inputFlags: string[] = [];
  let inputIndex = 0;

  // Media inputs
  mediaItems.forEach((item) => {
    if (item.type === 'image') {
      inputFlags.push(`-loop 1 -t ${targetDurationSec} -i "${item.name}"`);
    } else {
      inputFlags.push(`-stream_loop -1 -i "${item.name}"`);
    }
    inputIndex++;
  });

  // Audio tracks
  const audioInputIndices: number[] = [];
  audioTracks.forEach((track) => {
    inputFlags.push(`-stream_loop -1 -i "${track.name}"`);
    audioInputIndices.push(inputIndex);
    inputIndex++;
  });

  // Sound FX
  const sfxInputIndices: { idx: number; volume: number }[] = [];
  soundFxList.forEach((sfx) => {
    if (sfx.url && !sfx.isMuted) {
      inputFlags.push(`-stream_loop -1 -i "${sfx.name || sfx.type + '.mp3'}"`);
      sfxInputIndices.push({ idx: inputIndex, volume: sfx.volume });
      inputIndex++;
    }
  });

  // 1. Process Video stream
  let currentVideoTag = '[0:v]';
  
  // Scale and set frame rate
  const enforceSdr = renderConfig.pixelColorStandard !== 'auto';
  const sdrScaleSuffix = enforceSdr ? ':in_range=auto:in_color_matrix=auto:out_range=tv:out_color_matrix=bt709' : '';
  const isSingleStillCli = mediaItems.length === 1 && mediaItems[0].type === 'image' && targetRes.h >= 720;
  filterParts.push(
    `${currentVideoTag}scale=${targetRes.w}:${targetRes.h}:force_original_aspect_ratio=decrease:flags=lanczos${sdrScaleSuffix},pad=${targetRes.w}:${targetRes.h}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${renderConfig.fps}${isSingleStillCli ? ',cas=strength=0.28' : ''}${enforceSdr ? ',format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709' : ''}[vscaled]`
  );
  currentVideoTag = '[vscaled]';

  // Speed change if needed
  if (mediaItems.length > 0 && mediaItems[0].speed !== 1.0) {
    const ptsMultiplier = (1 / mediaItems[0].speed).toFixed(4);
    filterParts.push(`${currentVideoTag}setpts=${ptsMultiplier}*PTS[vspeed]`);
    currentVideoTag = '[vspeed]';
  }

  // Video filters & color grading
  if (effects.filterStyle === 'vhs_glitch') {
    filterParts.push(`${currentVideoTag}curves=vintage,noise=alls=15:allf=t+u[vfilter]`);
    currentVideoTag = '[vfilter]';
  } else if (effects.filterStyle === 'film_grain') {
    filterParts.push(`${currentVideoTag}noise=alls=12:allf=t[vfilter]`);
    currentVideoTag = '[vfilter]';
  } else if (effects.filterStyle === 'warm_lofi') {
    filterParts.push(`${currentVideoTag}eq=contrast=1.05:brightness=0.02:saturation=1.1,colorbalance=rs=0.08:gs=0.02:bs=-0.06[vfilter]`);
    currentVideoTag = '[vfilter]';
  } else if (effects.filterStyle === 'teal_orange') {
    filterParts.push(`${currentVideoTag}colorbalance=rs=0.1:gs=0.0:bs=-0.1:rh=0.0:gh=0.05:bh=0.15[vfilter]`);
    currentVideoTag = '[vfilter]';
  }

  if (effects.vignette) {
    filterParts.push(`${currentVideoTag}vignette=PI/4[vvignette]`);
    currentVideoTag = '[vvignette]';
  }

  // 2. Audio Processing (Mix original video audio + music tracks + sound FX)
  let currentAudioTag = '';
  const audioTagsToMix: string[] = [];

  if (mediaItems.length > 0 && mediaItems[0].type === 'video' && !mediaItems[0].isMuted) {
    const vidVol = typeof mediaItems[0].volume === 'number' ? mediaItems[0].volume : 1.0;
    if (vidVol > 0.005) {
      filterParts.push(`[0:a]volume=${vidVol.toFixed(2)}[a_vid_0]`);
      audioTagsToMix.push('[a_vid_0]');
    }
  }

  // Volume adjustment for music tracks
  audioTracks.forEach((track, i) => {
    const inIdx = audioInputIndices[i];
    if (typeof inIdx === 'number') {
      const vol = track.isMuted ? 0 : track.volume;
      filterParts.push(`[${inIdx}:a]volume=${vol.toFixed(2)}[a_music_${i}]`);
      audioTagsToMix.push(`[a_music_${i}]`);
    }
  });

  // Volume adjustment for sound FX
  sfxInputIndices.forEach((sfx, i) => {
    filterParts.push(`[${sfx.idx}:a]volume=${sfx.volume.toFixed(2)}[a_sfx_${i}]`);
    audioTagsToMix.push(`[a_sfx_${i}]`);
  });

  if (audioTagsToMix.length > 1) {
    filterParts.push(
      `${audioTagsToMix.join('')}amix=inputs=${audioTagsToMix.length}:duration=longest:dropout_transition=0:normalize=0[a_mixed]`
    );
    currentAudioTag = '[a_mixed]';
  } else if (audioTagsToMix.length === 1) {
    currentAudioTag = audioTagsToMix[0];
  }

  // 3. Audio Spectrum Visualization (if enabled)
  if (spectrum.enabled && currentAudioTag) {
    let spectrumFilter = '';
    const specH = Math.round(targetRes.h * 0.25 * spectrum.heightScale);
    const specW = Math.round(targetRes.w * 0.85);

    if (spectrum.style === 'bars' || spectrum.style === 'mirror_bars') {
      spectrumFilter = `showfreqs=s=${specW}x${specH}:mode=bar:ascale=log:fscale=log:colors=0x06b6d4|0x8b5cf6:win_size=1024[spec_v]`;
    } else if (spectrum.style === 'neon_wave') {
      spectrumFilter = `showwaves=s=${specW}x${specH}:mode=p2p:colors=0x38bdf8|0xa855f7:scale=sqrt[spec_v]`;
    } else {
      spectrumFilter = `showfreqs=s=${specW}x${specH}:mode=bar:ascale=log:colors=0x10b981|0xf59e0b[spec_v]`;
    }

    filterParts.push(`${currentAudioTag}asplit=2[a_for_spec][a_out_pre]`);
    filterParts.push(`[a_for_spec]${spectrumFilter}`);

    // Overlay spectrum onto video
    const specY = spectrum.position === 'bottom' 
      ? `H-h-${Math.round(targetRes.h * 0.08)}`
      : spectrum.position === 'top'
      ? `${Math.round(targetRes.h * 0.08)}`
      : `(H-h)/2`;

    filterParts.push(
      `${currentVideoTag}[spec_v]overlay=(W-w)/2:${specY}:format=auto[v_with_spec]`
    );
    currentVideoTag = '[v_with_spec]';
    currentAudioTag = '[a_out_pre]';
  }

  // 4. Text Overlays (drawtext filter)
  textOverlays.forEach((txt, idx) => {
    const endSec = txt.startSec + txt.durationSec;
    const enableExpr = `between(t,${txt.startSec},${endSec})`;
    
    // Position calc
    let xExpr = '(w-text_w)/2';
    let yExpr = 'h-text_h-80';
    if (txt.position === 'top_left') {
      xExpr = '50';
      yExpr = '50';
    } else if (txt.position === 'top_center') {
      xExpr = '(w-text_w)/2';
      yExpr = '60';
    } else if (txt.position === 'bottom_left') {
      xExpr = '60';
      yExpr = 'h-text_h-60';
    } else if (txt.position === 'center') {
      xExpr = '(w-text_w)/2';
      yExpr = '(h-text_h)/2';
    }

    const boxFlag = txt.hasBackground ? ':box=1:boxcolor=black@0.65:boxborderw=10' : '';
    const safeText = txt.text.replace(/[:']/g, '');

    filterParts.push(
      `${currentVideoTag}drawtext=text='${safeText}':fontsize=${txt.fontSize}:fontcolor=white${boxFlag}:x=${xExpr}:y=${yExpr}:enable='${enableExpr}'[v_txt_${idx}]`
    );
    currentVideoTag = `[v_txt_${idx}]`;
  });

  // Final assembly
  const filterComplexStr = filterParts.join(';');
  const hasAudio = currentAudioTag.length > 0;
  const reqKfSec = renderConfig.keyframeIntervalSec ?? 2;
  const effectiveFps = renderConfig.fps || 30;
  const gopFrames = reqKfSec > 0 ? Math.max(1, Math.round(effectiveFps * reqKfSec)) : effectiveFps * 8;
  const isCbr = renderConfig.compressionMode === 'cbr';
  const targetRate = renderConfig.videoBitrate || '8M';
  const rateNum = parseFloat(targetRate) || 8;
  const isKbps = /k$/i.test(targetRate);
  const kbpsVal = Math.round(isKbps ? rateNum : rateNum * 1000);
  const bufStr = `${kbpsVal * 2}k`;
  const effectiveProfile =
    renderConfig.h264Profile && renderConfig.h264Profile !== 'auto'
      ? renderConfig.h264Profile
      : 'high';
  const profileFlag = useHevc ? '' : `-profile:v ${effectiveProfile}`;
  const bfFlag =
    !useHevc && renderConfig.bFrames && renderConfig.bFrames !== 'auto' && effectiveProfile !== 'baseline'
      ? `-bf ${renderConfig.bFrames}`
      : '';
  const hevcTagFlag =
    useHevc && (renderConfig.containerFormat === 'mp4' || renderConfig.containerFormat === 'mov')
      ? '-tag:v hvc1'
      : '';
  const cfrFlag = renderConfig.frameRateMode === 'cfr' ? '-fps_mode cfr' : '';
  const arFlag = renderConfig.audioSampleRate ? `-ar ${renderConfig.audioSampleRate}` : '-ar 48000';
  const colorFlags =
    renderConfig.pixelColorStandard !== 'auto'
      ? '-color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709'
      : '';

  const effCliPreset = !renderConfig.preset || renderConfig.preset === 'ultrafast'
    ? (isCbr ? 'veryfast' : 'superfast')
    : renderConfig.preset;
  const effCliCrf = useHevc
    ? renderConfig.compressionMode === 'high_bitrate'
      ? 17
      : renderConfig.compressionMode === 'hevc_ultra'
      ? 21
      : Math.max(17, Math.min(22, Number(renderConfig.crf || 21) - 1))
    : renderConfig.compressionMode === 'high_bitrate'
    ? Math.max(13, Math.min(16, Math.min(Number(renderConfig.crf || 15), 15)))
    : Math.max(15, Math.min(18, Number(renderConfig.crf || 19) >= 21 ? 17 : Number(renderConfig.crf || 19) - 2));

  const x265BaseParams = `log-level=error:keyint=${gopFrames}:min-keyint=${isCbr ? gopFrames : Math.min(gopFrames, effectiveFps)}:scenecut=0:open-gop=0:deblock=-1,-1`;
  const encoderRateFlags = isCbr
    ? `${
        vcodec === 'libx264'
          ? `-preset ${effCliPreset} -x264-params nal-hrd=cbr:force-cfr=1:open-gop=0:aq-mode=2:aq-strength=1.0:deblock=-1,-1:rc-lookahead=15 -flags +cgop`
          : vcodec === 'libx265'
          ? `-preset ${effCliPreset} -x265-params ${x265BaseParams}:strict-cbr=1:vbv-maxrate=${kbpsVal}:vbv-bufsize=${kbpsVal * 2}`
          : vcodec === 'h264_nvenc' || vcodec === 'hevc_nvenc'
          ? '-preset p4 -spatial-aq 1 -temporal-aq 1 -aq-strength 9 -rc-lookahead 10 -rc cbr -flags +cgop'
          : ''
      } -b:v ${targetRate} ${vcodec.endsWith('_qsv') ? '' : `-minrate ${targetRate}`} -maxrate ${targetRate} -bufsize ${bufStr}`
    : vcodec === 'libx264'
      ? `-preset ${effCliPreset} -crf ${effCliCrf} -x264-params aq-mode=2:aq-strength=1.0:deblock=-1,-1 -maxrate ${targetRate} -bufsize ${bufStr}`
      : vcodec === 'libx265'
      ? `-preset ${effCliPreset} -crf ${effCliCrf} -maxrate ${targetRate} -bufsize ${bufStr} -x265-params ${x265BaseParams}`
      : vcodec === 'h264_nvenc' || vcodec === 'hevc_nvenc'
        ? `-preset p4 -spatial-aq 1 -temporal-aq 1 -aq-strength 9 -rc vbr -cq ${useHevc ? (renderConfig.compressionMode === 'high_bitrate' ? '17' : '19') : (renderConfig.compressionMode === 'high_bitrate' ? '15' : '17')} -b:v 0 -maxrate ${targetRate} -bufsize ${bufStr}`
        : `-b:v ${targetRate} -maxrate ${targetRate} -bufsize ${bufStr}`;

  const nowDt = new Date();
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const localDateTag = `${nowDt.getFullYear()}-${pad2(nowDt.getMonth() + 1)}-${pad2(nowDt.getDate())}`;
  const utcIsoTag = nowDt.toISOString().replace(/\.\d{3}Z$/, 'Z');

  const cmd = [
    'ffmpeg -y',
    inputFlags.join(' '),
    `-filter_complex "${filterComplexStr}"`,
    `-map "${currentVideoTag}"`,
    hasAudio ? `-map "${currentAudioTag}"` : '',
    `-t ${durationStr}`,
    `-c:v ${vcodec}`,
    encoderRateFlags.trim(),
    profileFlag,
    bfFlag,
    `-g ${gopFrames}`,
    vcodec === 'libx264' ? `-keyint_min ${isCbr ? gopFrames : Math.min(gopFrames, effectiveFps)} -sc_threshold 0` : '',
    hevcTagFlag,
    `-r ${effectiveFps}`,
    cfrFlag,
    renderConfig.containerFormat === 'mp4' || renderConfig.containerFormat === 'mov' ? '-video_track_timescale 90000' : '',
    hasAudio ? `-c:a aac -b:a ${renderConfig.audioBitrate} -ac 2 ${arFlag}` : '',
    colorFlags,
    `-pix_fmt yuv420p`,
    `-metadata creation_time="${utcIsoTag}" -metadata date="${localDateTag}"`,
    `"${outPath}"`
  ].filter(Boolean).join(' ');

  // Generate desktop Batch file (.bat)
  const batScript = `@echo off
chcp 65001 > nul
echo ===================================================================
echo     CineLoop Studio - FFmpeg Rendering Automation Engine
echo ===================================================================
echo Preset Resolution : ${targetRes.w}x${targetRes.h} @ ${renderConfig.fps}fps
echo Hardware Encoder  : ${vcodec} (${renderConfig.hardwareAcceleration})
echo Target Duration   : ${durationStr}
echo Output Path       : ${outPath}
echo ===================================================================
echo.
echo Sedang merender video looping, mohon tunggu...
echo.

${cmd}

if %ERRORLEVEL% EQU 0 (
    echo.
    echo ===================================================================
    echo [SUKSES] Video berhasil dirender!
    echo Tersimpan di: ${outPath}
    echo ===================================================================
) else (
    echo.
    echo [ERROR] Terjadi kesalahan saat rendering dengan FFmpeg.
    echo Pastikan FFmpeg terinstall di PATH sistem Anda.
)
pause
`;

  // Generate desktop Shell script (.sh)
  const shScript = `#!/usr/bin/env bash
# CineLoop Studio - Automated Render Script
set -e

echo "==================================================================="
echo "    CineLoop Studio - FFmpeg Rendering Automation Engine"
echo "==================================================================="
echo "Resolution : ${targetRes.w}x${targetRes.h} @ ${renderConfig.fps}fps"
echo "Encoder    : ${vcodec}"
echo "Duration   : ${durationStr}"
echo "Output     : ${outPath}"
echo "==================================================================="

${cmd}

echo ""
echo "[SUKSES] Video selesai dirender -> ${outPath}"
`;

  return {
    command: cmd,
    ffprobeCommand,
    batScript,
    shScript,
    isStreamCopy: false,
    streamCopyBlockers,
    estimatedDurationSec: targetDurationSec,
  };
}
