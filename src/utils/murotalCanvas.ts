import { MurotalAspectRatio, MurotalCropRegion, MurotalCue, MurotalDividerStyle, MurotalStyleConfig } from '../types';

export const DEFAULT_MUROTAL_STYLE: MurotalStyleConfig = {
  aspectRatio: '16:9',
  animation: 'fade',
  wbwEnabled: false,
  wbwBaseColor: '#ffffff',
  wbwHighlightColor: '#a3e635',
  arabicFont: 'Amiri',
  arabicColor: '#ffffff',
  arabicSize: 60,
  arabicPosY: 72,
  translationFont: 'Plus Jakarta Sans',
  translationColor: '#f3d58d',
  translationSize: 55,
  translationPosY: 86,
  dividerEnabled: true,
  dividerStyle: 'ornament_classic',
  dividerColor: '#e6c36a',
  dividerSize: 70,
  dividerPosY: 80,
  videoDimOpacity: 0.28,
  seamlessTransition: true,
  crossfadeDuration: 1.5,
  audioZeroClick: true,
  audioEffectEnabled: false,
  audioEffectPreset: 'masjid_nabawi',
  audioReverbMix: 55,
  audioClarity: 2,
  audioWarmth: 1,
  audioStereoWidth: 45,
};

export const MUROTAL_DIVIDER_STYLES: Array<{
  id: MurotalDividerStyle;
  name: string;
  description: string;
}> = [
  {
    id: 'ornament_classic',
    name: 'Ornamen Klasik Emas',
    description: 'Medali Islami klasik dengan lengkung kaligrafi runcing (seperti standar studio)',
  },
  {
    id: 'diamond_calligraphy',
    name: 'Berlian Kaligrafi',
    description: 'Tiga berlian elegan di tengah dengan garis ganda meruncing',
  },
  {
    id: 'islamic_star',
    name: 'Bintang Rub El-Hizb',
    description: 'Bintang Islami 8 sudut di tengah diapit sayap garis halus',
  },
  {
    id: 'gradient_line',
    name: 'Garis Cahaya Gradien',
    description: 'Garis halus bercahaya yang memudar lembut di kedua sisi',
  },
  {
    id: 'double_minimal',
    name: 'Garis Ganda Minimalis',
    description: 'Dua garis tipis simetris modern dan bersih',
  },
  {
    id: 'dots_glow',
    name: 'Titik Cahaya Bertasbih',
    description: 'Deretan titik cahaya gradasi ukuran dari tengah ke samping',
  },
  {
    id: 'none',
    name: 'Tanpa Garis',
    description: 'Sembunyikan garis pembatas antara Arab dan terjemahan',
  },
];

export function getCanvasDimensionsForRatio(
  aspectRatio: MurotalAspectRatio,
  quality: '720p' | '1080p' | '4k' = '1080p'
): { width: number; height: number } {
  const scale = quality === '4k' ? 2 : quality === '720p' ? 2 / 3 : 1;
  let baseW = 1920;
  let baseH = 1080;
  if (aspectRatio === '9:16') {
    baseW = 1080;
    baseH = 1920;
  } else if (aspectRatio === '1:1') {
    baseW = 1080;
    baseH = 1080;
  } else if (aspectRatio === '4:5') {
    baseW = 1080;
    baseH = 1350;
  }
  return {
    width: Math.round((baseW * scale) / 2) * 2,
    height: Math.round((baseH * scale) / 2) * 2,
  };
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const rawParagraphs = String(text || '').split(/\r?\n/);
  const lines: string[] = [];

  for (const para of rawParagraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = `${current} ${words[i]}`;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

export function drawMurotalDivider(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  totalWidth: number,
  color: string,
  style: MurotalDividerStyle,
  scaleFactor = 1
) {
  if (style === 'none' || totalWidth <= 10) return;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 6 * scaleFactor;
  ctx.shadowOffsetY = 2 * scaleFactor;

  const halfW = totalWidth / 2;
  const s = scaleFactor;

  if (style === 'ornament_classic') {
    // Classic Islamic ornate separator matching Capture_153ddd70.PNG
    // Tapered wings on left & right
    const grad = ctx.createLinearGradient(centerX - halfW, centerY, centerX + halfW, centerY);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.18, color);
    grad.addColorStop(0.5, color);
    grad.addColorStop(0.82, color);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.strokeStyle = grad;

    // Tapered upper & lower wing silhouette
    ctx.beginPath();
    ctx.moveTo(centerX - halfW, centerY);
    ctx.quadraticCurveTo(centerX - halfW * 0.45, centerY - 2.4 * s, centerX - 18 * s, centerY - 1.2 * s);
    ctx.lineTo(centerX - 18 * s, centerY + 1.2 * s);
    ctx.quadraticCurveTo(centerX - halfW * 0.45, centerY + 2.4 * s, centerX - halfW, centerY);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(centerX + halfW, centerY);
    ctx.quadraticCurveTo(centerX + halfW * 0.45, centerY - 2.4 * s, centerX + 18 * s, centerY - 1.2 * s);
    ctx.lineTo(centerX + 18 * s, centerY + 1.2 * s);
    ctx.quadraticCurveTo(centerX + halfW * 0.45, centerY + 2.4 * s, centerX + halfW, centerY);
    ctx.closePath();
    ctx.fill();

    // Inner flourishes near center medallion
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(centerX + dir * 13 * s, centerY);
      ctx.quadraticCurveTo(centerX + dir * 24 * s, centerY - 7 * s, centerX + dir * 34 * s, centerY - 2.5 * s);
      ctx.quadraticCurveTo(centerX + dir * 24 * s, centerY - 3 * s, centerX + dir * 17 * s, centerY);
      ctx.quadraticCurveTo(centerX + dir * 24 * s, centerY + 3 * s, centerX + dir * 34 * s, centerY + 2.5 * s);
      ctx.quadraticCurveTo(centerX + dir * 24 * s, centerY + 7 * s, centerX + dir * 13 * s, centerY);
      ctx.closePath();
      ctx.fill();

      // Small accent dot at ends
      ctx.beginPath();
      ctx.arc(centerX + dir * (halfW * 0.78), centerY, 2.2 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center scalloped diamond medallion
    ctx.beginPath();
    ctx.moveTo(centerX, centerY - 9 * s);
    ctx.quadraticCurveTo(centerX + 5 * s, centerY - 4 * s, centerX + 14 * s, centerY);
    ctx.quadraticCurveTo(centerX + 5 * s, centerY + 4 * s, centerX, centerY + 9 * s);
    ctx.quadraticCurveTo(centerX - 5 * s, centerY + 4 * s, centerX - 14 * s, centerY);
    ctx.quadraticCurveTo(centerX - 5 * s, centerY - 4 * s, centerX, centerY - 9 * s);
    ctx.closePath();
    ctx.fill();

    // Inner cutout highlight dot
    ctx.fillStyle = 'rgba(15, 15, 18, 0.55)';
    ctx.beginPath();
    ctx.arc(centerX, centerY, 3 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(centerX, centerY, 1.3 * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (style === 'diamond_calligraphy') {
    const grad = ctx.createLinearGradient(centerX - halfW, centerY, centerX + halfW, centerY);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.2, color);
    grad.addColorStop(0.8, color);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.6 * s;

    ctx.beginPath();
    ctx.moveTo(centerX - halfW, centerY);
    ctx.lineTo(centerX - 24 * s, centerY);
    ctx.moveTo(centerX + 24 * s, centerY);
    ctx.lineTo(centerX + halfW, centerY);
    ctx.stroke();

    // Three diamonds in center
    const drawDiamond = (x: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x, centerY - r);
      ctx.lineTo(x + r * 1.25, centerY);
      ctx.lineTo(x, centerY + r);
      ctx.lineTo(x - r * 1.25, centerY);
      ctx.closePath();
      ctx.fill();
    };
    drawDiamond(centerX, 7 * s);
    drawDiamond(centerX - 17 * s, 4 * s);
    drawDiamond(centerX + 17 * s, 4 * s);
  } else if (style === 'islamic_star') {
    const grad = ctx.createLinearGradient(centerX - halfW, centerY, centerX + halfW, centerY);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.18, color);
    grad.addColorStop(0.82, color);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.moveTo(centerX - halfW, centerY);
    ctx.lineTo(centerX - 18 * s, centerY);
    ctx.moveTo(centerX + 18 * s, centerY);
    ctx.lineTo(centerX + halfW, centerY);
    ctx.stroke();

    // 8-point Rub El-Hizb star (two overlapping squares)
    const r = 8.5 * s;
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.lineWidth = 1.8 * s;
    ctx.strokeStyle = color;
    ctx.strokeRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
    ctx.rotate(Math.PI / 4);
    ctx.strokeRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
    ctx.beginPath();
    ctx.arc(0, 0, 2.2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (style === 'gradient_line') {
    const grad = ctx.createLinearGradient(centerX - halfW, centerY, centerX + halfW, centerY);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.25, color);
    grad.addColorStop(0.5, '#ffffff');
    grad.addColorStop(0.75, color);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(centerX - halfW, centerY - 1.5 * s, totalWidth, 3 * s);
  } else if (style === 'double_minimal') {
    const grad = ctx.createLinearGradient(centerX - halfW, centerY, centerX + halfW, centerY);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.15, color);
    grad.addColorStop(0.85, color);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.moveTo(centerX - halfW, centerY - 3 * s);
    ctx.lineTo(centerX + halfW, centerY - 3 * s);
    ctx.moveTo(centerX - halfW * 0.78, centerY + 3 * s);
    ctx.lineTo(centerX + halfW * 0.78, centerY + 3 * s);
    ctx.stroke();
  } else if (style === 'dots_glow') {
    const count = 11;
    const step = totalWidth / (count + 1);
    for (let i = 0; i < count; i++) {
      const x = centerX - halfW + step * (i + 1);
      const distNorm = Math.abs(i - (count - 1) / 2) / ((count - 1) / 2);
      const r = (4.2 - distNorm * 2.7) * s;
      ctx.globalAlpha = 1 - distNorm * 0.65;
      ctx.beginPath();
      ctx.arc(x, centerY, Math.max(1.2 * s, r), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

export function drawMurotalSubtitleLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cue: MurotalCue | null,
  style: MurotalStyleConfig,
  currentTimeSec?: number
) {
  if (!cue) return;

  // Compute animation progress (fade / slide_up / zoom_soft) when currentTimeSec is provided
  let alpha = 1;
  let offsetY = 0;
  let scaleAnim = 1;
  let cueProgress = 0.5;

  const cueDur = Math.max(0.2, cue.endSec - cue.startSec);
  if (typeof currentTimeSec === 'number') {
    const elapsed = Math.max(0, currentTimeSec - cue.startSec);
    const remaining = Math.max(0, cue.endSec - currentTimeSec);
    cueProgress = Math.max(0, Math.min(1, elapsed / cueDur));

    const animWindow = Math.min(0.35, cueDur * 0.25);
    if (style.animation === 'fade' && animWindow > 0.02) {
      if (elapsed < animWindow) alpha = elapsed / animWindow;
      else if (remaining < animWindow) alpha = remaining / animWindow;
    } else if (style.animation === 'slide_up' && animWindow > 0.02) {
      if (elapsed < animWindow) {
        const p = elapsed / animWindow;
        alpha = p;
        offsetY = (1 - p) * (height * 0.022);
      } else if (remaining < animWindow) {
        const p = remaining / animWindow;
        alpha = p;
        offsetY = -(1 - p) * (height * 0.012);
      }
    } else if (style.animation === 'zoom_soft' && animWindow > 0.02) {
      if (elapsed < animWindow) {
        const p = elapsed / animWindow;
        alpha = p;
        scaleAnim = 0.94 + 0.06 * p;
      } else if (remaining < animWindow) {
        alpha = remaining / animWindow;
      }
    }
  }

  alpha = Math.max(0, Math.min(1, alpha));
  if (alpha <= 0.01) return;

  const minDim = Math.min(width, height);
  const scaleFactor = minDim / 720;
  const maxTextW = width * (width < height ? 0.88 : 0.82);

  ctx.save();
  ctx.globalAlpha = alpha;
  if (scaleAnim !== 1 || offsetY !== 0) {
    ctx.translate(width / 2, height * (style.dividerPosY / 100) + offsetY);
    ctx.scale(scaleAnim, scaleAnim);
    ctx.translate(-width / 2, -height * (style.dividerPosY / 100));
  }

  // 1. ARABIC SUBTITLE (RTL)
  const arabicText = String(cue.arabic || '').trim();
  if (arabicText) {
    const arFontSize = Math.max(16, Math.round((style.arabicSize / 60) * 44 * scaleFactor));
    const arY = (style.arabicPosY / 100) * height;
    ctx.save();
    ctx.font = `700 ${arFontSize}px "${style.arabicFont}", "Amiri", "Scheherazade New", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
    ctx.shadowBlur = 12 * scaleFactor;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 3 * scaleFactor;

    const arLines = wrapTextLines(ctx, arabicText, maxTextW);
    const lineHeight = arFontSize * 1.42;
    const startY = arY - ((arLines.length - 1) * lineHeight) / 2;

    if (style.wbwEnabled && typeof currentTimeSec === 'number') {
      // Word-by-word RTL highlight synced to cue progress
      const allWords = arabicText.split(/\s+/).filter(Boolean);
      const activeWordGlobalIdx = Math.min(
        allWords.length - 1,
        Math.floor(cueProgress * allWords.length)
      );
      let globalCursor = 0;
      arLines.forEach((line, lineIdx) => {
        const ly = startY + lineIdx * lineHeight;
        const words = line.split(/\s+/).filter(Boolean);
        const spaceW = ctx.measureText(' ').width;
        const wordWidths = words.map((w) => ctx.measureText(w).width);
        const totalLineW =
          wordWidths.reduce((a, b) => a + b, 0) + Math.max(0, words.length - 1) * spaceW;

        // Draw RTL from right edge to left
        let curX = width / 2 + totalLineW / 2;
        ctx.textAlign = 'right';
        words.forEach((word, wIdx) => {
          const isHighlighted = globalCursor <= activeWordGlobalIdx;
          ctx.fillStyle = isHighlighted ? style.wbwHighlightColor : style.wbwBaseColor;
          ctx.fillText(word, curX, ly);
          curX -= wordWidths[wIdx] + spaceW;
          globalCursor++;
        });
      });
    } else {
      ctx.fillStyle = style.arabicColor;
      arLines.forEach((line, idx) => {
        ctx.fillText(line, width / 2, startY + idx * lineHeight);
      });
    }
    ctx.restore();
  }

  // 2. ORNAMENTAL DIVIDER LINE (GARIS)
  if (style.dividerEnabled && style.dividerStyle !== 'none') {
    const divY = (style.dividerPosY / 100) * height;
    const divW = width * Math.max(0.08, Math.min(0.85, (style.dividerSize / 100) * 0.42));
    drawMurotalDivider(ctx, width / 2, divY, divW, style.dividerColor, style.dividerStyle, scaleFactor);
  }

  // 3. TRANSLATION SUBTITLE (TERJEMAH)
  const trText = String(cue.translation || '').trim();
  if (trText) {
    const trFontSize = Math.max(12, Math.round((style.translationSize / 55) * 20 * scaleFactor));
    const trY = (style.translationPosY / 100) * height;
    ctx.save();
    ctx.font = `600 ${trFontSize}px "${style.translationFont}", "Plus Jakarta Sans", "Segoe UI", sans-serif`;
    ctx.fillStyle = style.translationColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const isRtlTranslation = /[\u0600-\u06FF\u0590-\u05FF\u0750-\u077F\u0780-\u07BF\u08A0-\u08FF]/.test(trText);
    ctx.direction = isRtlTranslation ? 'rtl' : 'ltr';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
    ctx.shadowBlur = 10 * scaleFactor;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 2 * scaleFactor;

    const trLines = wrapTextLines(ctx, trText, maxTextW * 0.88);
    const lineHeight = trFontSize * 1.42;
    const startY = trY - ((trLines.length - 1) * lineHeight) / 2;
    trLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, startY + idx * lineHeight);
    });
    ctx.restore();
  }

  ctx.restore();
}

export function computeMurotalSubtitleBandRegion(
  cues: MurotalCue[],
  style: MurotalStyleConfig,
  fullWidth: number,
  fullHeight: number
): MurotalCropRegion {
  const safeW = Math.max(64, Math.round(fullWidth / 2) * 2);
  const safeH = Math.max(64, Math.round(fullHeight / 2) * 2);

  if (!Array.isArray(cues) || cues.length === 0) {
    return { x: 0, y: 0, w: safeW, h: Math.min(safeH, 128) };
  }

  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = 16;
  measureCanvas.height = 16;
  const ctx = measureCanvas.getContext('2d');

  const minDim = Math.min(safeW, safeH);
  const scaleFactor = minDim / 720;
  const maxTextW = safeW * (safeW < safeH ? 0.88 : 0.82);

  const arFontSize = Math.max(16, Math.round((style.arabicSize / 60) * 44 * scaleFactor));
  const arLineH = arFontSize * 1.42;
  const trFontSize = Math.max(12, Math.round((style.translationSize / 55) * 20 * scaleFactor));
  const trLineH = trFontSize * 1.42;

  let maxArLines = 0;
  let maxTrLines = 0;
  let maxContentW = style.dividerEnabled && style.dividerStyle !== 'none'
    ? safeW * Math.max(0.08, Math.min(0.85, (style.dividerSize / 100) * 0.42))
    : 0;

  for (const cue of cues) {
    const arText = String(cue?.arabic || '').trim();
    if (arText) {
      if (ctx) {
        ctx.font = `700 ${arFontSize}px "${style.arabicFont}", "Amiri", "Scheherazade New", serif`;
        const lines = wrapTextLines(ctx, arText, maxTextW);
        maxArLines = Math.max(maxArLines, lines.length);
        for (const l of lines) {
          maxContentW = Math.max(maxContentW, ctx.measureText(l).width);
        }
      } else {
        maxArLines = Math.max(maxArLines, 2);
        maxContentW = Math.max(maxContentW, maxTextW);
      }
    }

    const trText = String(cue?.translation || '').trim();
    if (trText) {
      if (ctx) {
        ctx.font = `600 ${trFontSize}px "${style.translationFont}", "Plus Jakarta Sans", "Segoe UI", sans-serif`;
        const lines = wrapTextLines(ctx, trText, maxTextW * 0.88);
        maxTrLines = Math.max(maxTrLines, lines.length);
        for (const l of lines) {
          maxContentW = Math.max(maxContentW, ctx.measureText(l).width);
        }
      } else {
        maxTrLines = Math.max(maxTrLines, 2);
        maxContentW = Math.max(maxContentW, maxTextW * 0.88);
      }
    }
  }

  let topY = safeH;
  let bottomY = 0;

  if (maxArLines > 0) {
    const arCenterY = (style.arabicPosY / 100) * safeH;
    const arBlockH = maxArLines * arLineH;
    const arPad = arFontSize * 0.8 + 24 * scaleFactor;
    topY = Math.min(topY, arCenterY - arBlockH / 2 - arPad);
    bottomY = Math.max(bottomY, arCenterY + arBlockH / 2 + arPad);
  }

  if (style.dividerEnabled && style.dividerStyle !== 'none') {
    const divY = (style.dividerPosY / 100) * safeH;
    const divPad = 20 * scaleFactor;
    topY = Math.min(topY, divY - divPad);
    bottomY = Math.max(bottomY, divY + divPad);
  }

  if (maxTrLines > 0) {
    const trCenterY = (style.translationPosY / 100) * safeH;
    const trBlockH = maxTrLines * trLineH;
    const trPad = trFontSize * 0.65 + 20 * scaleFactor;
    topY = Math.min(topY, trCenterY - trBlockH / 2 - trPad);
    bottomY = Math.max(bottomY, trCenterY + trBlockH / 2 + trPad);
  }

  if (bottomY <= topY) {
    return { x: 0, y: 0, w: safeW, h: Math.min(safeH, 128) };
  }

  const clampedTop = Math.max(0, Math.floor(topY / 2) * 2);
  const clampedBottom = Math.min(safeH, Math.ceil(bottomY / 2) * 2);
  const bandH = Math.max(32, Math.min(safeH - clampedTop, Math.ceil((clampedBottom - clampedTop) / 2) * 2));

  const horizPad = Math.round(80 * scaleFactor);
  const rawW = Math.min(safeW, Math.ceil((maxContentW + horizPad * 2) / 2) * 2);
  const bandW = Math.max(64, rawW);
  const bandX = Math.max(0, Math.floor((safeW - bandW) / 4) * 2);
  const finalW = Math.min(safeW - bandX, bandW);

  return {
    x: bandX,
    y: clampedTop,
    w: Math.max(64, Math.floor(finalW / 2) * 2),
    h: Math.max(32, Math.floor(bandH / 2) * 2),
  };
}

export function renderMurotalCueRegionToPngDataUrl(
  cue: MurotalCue,
  style: MurotalStyleConfig,
  fullWidth: number,
  fullHeight: number,
  region: MurotalCropRegion,
  reusableCanvas?: HTMLCanvasElement
): string {
  const canvas = reusableCanvas || document.createElement('canvas');
  const targetW = Math.max(16, region.w);
  const targetH = Math.max(16, region.h);
  if (canvas.width !== targetW) canvas.width = targetW;
  if (canvas.height !== targetH) canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.clearRect(0, 0, targetW, targetH);
  ctx.save();
  ctx.translate(-region.x, -region.y);
  drawMurotalSubtitleLayer(
    ctx,
    fullWidth,
    fullHeight,
    cue,
    { ...style, wbwEnabled: false, animation: 'none' },
    undefined
  );
  ctx.restore();
  return canvas.toDataURL('image/png');
}

export function renderMurotalCueToPngDataUrl(
  cue: MurotalCue,
  style: MurotalStyleConfig,
  width: number,
  height: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.clearRect(0, 0, width, height);
  // Render static full-opacity crisp cue frame (without WBW fade clipping) for fast 1:1 FFmpeg overlay
  drawMurotalSubtitleLayer(
    ctx,
    width,
    height,
    cue,
    { ...style, wbwEnabled: false, animation: 'none' },
    undefined
  );
  return canvas.toDataURL('image/png');
}

