const { spawn, execFileSync } = require('child_process');

const TWO_PI = Math.PI * 2;
let cachedSpecQtrleSupport = null;
function hasQtrleEncoder(ffmpegBin) {
  if (cachedSpecQtrleSupport !== null) return cachedSpecQtrleSupport;
  cachedSpecQtrleSupport = false;
  try {
    const out = execFileSync(ffmpegBin, ['-hide_banner', '-encoders'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 2500,
    });
    cachedSpecQtrleSupport = /\bqtrle\b/.test(out || '');
  } catch {}
  return cachedSpecQtrleSupport;
}

function hexToRgb(hex) {
  const clean = String(hex || '#ffffff').replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  if (!Number.isFinite(n)) return [255, 255, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function resolvePalette(spectrumConfig = {}) {
  const scheme = spectrumConfig.colorScheme || 'cyan_purple';
  if (scheme === 'sunset_fire') return [hexToRgb('#f97316'), hexToRgb('#ef4444')];
  if (scheme === 'emerald_gold') return [hexToRgb('#10b981'), hexToRgb('#eab308')];
  if (scheme === 'electric_blue') return [hexToRgb('#38bdf8'), hexToRgb('#6366f1')];
  if (scheme === 'monochrome_white') return [hexToRgb('#ffffff'), hexToRgb('#cbd5e1')];
  if (scheme === 'custom') {
    return [
      hexToRgb(spectrumConfig.customColor1 || '#06b6d4'),
      hexToRgb(spectrumConfig.customColor2 || '#a855f7'),
    ];
  }
  return [hexToRgb('#06b6d4'), hexToRgb('#a855f7')];
}

function lerpRgb(c1, c2, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    (c1[0] + (c2[0] - c1[0]) * k + 0.5) | 0,
    (c1[1] + (c2[1] - c1[1]) * k + 0.5) | 0,
    (c1[2] + (c2[2] - c1[2]) * k + 0.5) | 0,
  ];
}

function blendPixel(buf, w, h, x, y, r, g, b, alpha) {
  if (x < 0 || x >= w || y < 0 || y >= h || alpha <= 0.003) return;
  const idx = (y * w + x) * 4;
  const aSrc = alpha >= 1 ? 1 : alpha;
  const dstA255 = buf[idx + 3];
  if (dstA255 === 0) {
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = Math.min(255, (aSrc * 255 + 0.5) | 0);
    return;
  }
  if (aSrc >= 0.996) {
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = 255;
    return;
  }
  const aDst = dstA255 / 255;
  const invSrc = 1 - aSrc;
  const outA = aSrc + aDst * invSrc;
  if (outA <= 0.001) return;
  const invOutA = 1 / outA;
  const dstFactor = aDst * invSrc;
  buf[idx] = Math.min(255, ((r * aSrc + buf[idx] * dstFactor) * invOutA + 0.5) | 0);
  buf[idx + 1] = Math.min(255, ((g * aSrc + buf[idx + 1] * dstFactor) * invOutA + 0.5) | 0);
  buf[idx + 2] = Math.min(255, ((b * aSrc + buf[idx + 2] * dstFactor) * invOutA + 0.5) | 0);
  buf[idx + 3] = Math.min(255, (outA * 255 + 0.5) | 0);
}

function fillRoundedRectGrad(buf, w, h, x, y, rectW, rectH, radius, cBottom, cTop, alpha = 1, vertical = true, glowPx = 0) {
  if (rectW <= 0.3 || rectH <= 0.3 || alpha <= 0.004) return;
  const rad = Math.max(0, Math.min(radius, rectW * 0.5, rectH * 0.5));
  const x0 = Math.max(0, Math.floor(x - glowPx - 1));
  const x1 = Math.min(w - 1, Math.ceil(x + rectW + glowPx + 1));
  const y0 = Math.max(0, Math.floor(y - glowPx - 1));
  const y1 = Math.min(h - 1, Math.ceil(y + rectH + glowPx + 1));
  const invH = 1 / Math.max(1, rectH);
  const invW = 1 / Math.max(1, rectW);
  const cxLeft = x + rad;
  const cxRight = x + rectW - rad;
  const cyTop = y + rad;
  const cyBot = y + rectH - rad;
  const innerX0 = Math.ceil(x + Math.max(rad, 0.5));
  const innerX1 = Math.floor(x + rectW - Math.max(rad, 0.5) - 1);
  const c0 = cBottom[0], c1 = cBottom[1], c2 = cBottom[2];
  const d0 = cTop[0] - c0, d1 = cTop[1] - c1, d2 = cTop[2] - c2;

  for (let py = y0; py <= y1; py++) {
    const ly = py + 0.5;
    const tGrad = vertical ? Math.max(0, Math.min(1, 1 - (py - y) * invH)) : 0.5;
    const rowR = vertical ? (c0 + d0 * tGrad + 0.5) | 0 : 0;
    const rowG = vertical ? (c1 + d1 * tGrad + 0.5) | 0 : 0;
    const rowB = vertical ? (c2 + d2 * tGrad + 0.5) | 0 : 0;

    // Fast path for flat interior band (no sqrt/corner distance checks needed)
    const isInteriorY = ly >= cyTop && ly <= cyBot;
    if (vertical && isInteriorY && innerX1 >= innerX0) {
      for (let px = x0; px < innerX0 && px <= x1; px++) {
        const dLeft = x - (px + 0.5);
        if (dLeft <= 0.65) {
          const cov = dLeft <= -0.35 ? 1 : Math.max(0, 0.65 - dLeft);
          blendPixel(buf, w, h, px, py, rowR, rowG, rowB, alpha * cov);
        } else if (glowPx > 0 && dLeft <= glowPx + 0.5) {
          const gNorm = 1 - dLeft / (glowPx + 0.5);
          blendPixel(buf, w, h, px, py, rowR, rowG, rowB, alpha * 0.24 * gNorm * gNorm);
        }
      }
      const fastEnd = Math.min(x1, innerX1);
      for (let px = Math.max(x0, innerX0); px <= fastEnd; px++) {
        blendPixel(buf, w, h, px, py, rowR, rowG, rowB, alpha);
      }
      for (let px = Math.max(x0, fastEnd + 1); px <= x1; px++) {
        const dRight = (px + 0.5) - (x + rectW);
        if (dRight <= 0.65) {
          const cov = dRight <= -0.35 ? 1 : Math.max(0, 0.65 - dRight);
          blendPixel(buf, w, h, px, py, rowR, rowG, rowB, alpha * cov);
        } else if (glowPx > 0 && dRight <= glowPx + 0.5) {
          const gNorm = 1 - dRight / (glowPx + 0.5);
          blendPixel(buf, w, h, px, py, rowR, rowG, rowB, alpha * 0.24 * gNorm * gNorm);
        }
      }
      continue;
    }

    let dy = 0;
    if (ly < cyTop) dy = cyTop - ly;
    else if (ly > cyBot) dy = ly - cyBot;
    const dTop = y - ly;
    const dBot = ly - (y + rectH);

    for (let px = x0; px <= x1; px++) {
      const lx = px + 0.5;
      let dx = 0;
      if (lx < cxLeft) dx = cxLeft - lx;
      else if (lx > cxRight) dx = lx - cxRight;

      let dist;
      if (dx > 0 && dy > 0) {
        dist = Math.sqrt(dx * dx + dy * dy) - rad;
      } else {
        const dLeft = x - lx;
        const dRight = lx - (x + rectW);
        dist = Math.max(dLeft, dRight, dTop, dBot);
      }

      if (dist <= 0.65) {
        const cov = dist <= -0.35 ? 1 : Math.max(0, 0.65 - dist);
        if (vertical) {
          blendPixel(buf, w, h, px, py, rowR, rowG, rowB, alpha * cov);
        } else {
          const tg = Math.max(0, Math.min(1, (px - x) * invW));
          blendPixel(buf, w, h, px, py, (c0 + d0 * tg + 0.5) | 0, (c1 + d1 * tg + 0.5) | 0, (c2 + d2 * tg + 0.5) | 0, alpha * cov);
        }
      } else if (glowPx > 0 && dist <= glowPx + 0.5) {
        const gNorm = 1 - dist / (glowPx + 0.5);
        if (vertical) {
          blendPixel(buf, w, h, px, py, rowR, rowG, rowB, alpha * 0.24 * gNorm * gNorm);
        } else {
          const tg = Math.max(0, Math.min(1, (px - x) * invW));
          blendPixel(buf, w, h, px, py, (c0 + d0 * tg + 0.5) | 0, (c1 + d1 * tg + 0.5) | 0, (c2 + d2 * tg + 0.5) | 0, alpha * 0.24 * gNorm * gNorm);
        }
      }
    }
  }
}

function drawDisc(buf, w, h, cx, cy, radius, r, g, b, alpha, glowPx = 0) {
  const maxRad = radius + glowPx + 1;
  const x0 = Math.max(0, Math.floor(cx - maxRad));
  const x1 = Math.min(w - 1, Math.ceil(cx + maxRad));
  const y0 = Math.max(0, Math.floor(cy - maxRad));
  const y1 = Math.min(h - 1, Math.ceil(cy + maxRad));
  const maxR2 = maxRad * maxRad;
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    const dy2 = dy * dy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const d2 = dx * dx + dy2;
      if (d2 > maxR2) continue;
      const dist = Math.sqrt(d2);
      if (dist <= radius + 0.6) {
        const cov = dist <= radius - 0.4 ? 1 : Math.max(0, radius + 0.6 - dist);
        blendPixel(buf, w, h, x, y, r, g, b, alpha * cov);
      } else if (glowPx > 0) {
        const gNorm = Math.max(0, 1 - (dist - radius) / (glowPx + 0.8));
        blendPixel(buf, w, h, x, y, r, g, b, alpha * 0.34 * gNorm * gNorm);
      }
    }
  }
}

function drawCapsuleLine(buf, w, h, x1, y1, x2, y2, thickness, cStart, cEnd, alpha = 1, glowPx = 0) {
  const halfT = Math.max(0.5, thickness * 0.5);
  const pad = halfT + glowPx + 1.5;
  const minX = Math.max(0, Math.floor(Math.min(x1, x2) - pad));
  const maxX = Math.min(w - 1, Math.ceil(Math.max(x1, x2) + pad));
  const minY = Math.max(0, Math.floor(Math.min(y1, y2) - pad));
  const maxY = Math.min(h - 1, Math.ceil(Math.max(y1, y2) + pad));
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  const invLenSq = lenSq > 1e-6 ? 1 / lenSq : 0;
  const reachSq = (halfT + glowPx + 0.8) * (halfT + glowPx + 0.8);

  for (let py = minY; py <= maxY; py++) {
    const qy = py + 0.5 - y1;
    for (let px = minX; px <= maxX; px++) {
      const qx = px + 0.5 - x1;
      const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, (qx * dx + qy * dy) * invLenSq)) : 0;
      const rx = qx - dx * t;
      const ry = qy - dy * t;
      const d2 = rx * rx + ry * ry;
      if (d2 > reachSq) continue;
      const dist = Math.sqrt(d2);
      const r = Math.round(cStart[0] + (cEnd[0] - cStart[0]) * t);
      const g = Math.round(cStart[1] + (cEnd[1] - cStart[1]) * t);
      const b = Math.round(cStart[2] + (cEnd[2] - cStart[2]) * t);
      if (dist <= halfT + 0.6) {
        const cov = dist <= halfT - 0.4 ? 1 : Math.max(0, halfT + 0.6 - dist);
        blendPixel(buf, w, h, px, py, r, g, b, alpha * cov);
      } else if (glowPx > 0) {
        const gNorm = Math.max(0, 1 - (dist - halfT) / (glowPx + 0.8));
        blendPixel(buf, w, h, px, py, r, g, b, alpha * 0.28 * gNorm * gNorm);
      }
    }
  }
}

function drawRing(buf, w, h, cx, cy, radius, thickness, rgb, alpha, glowPx = 0) {
  const halfT = Math.max(0.6, thickness * 0.5);
  const outerMax = radius + halfT + glowPx + 1.5;
  const innerMin = Math.max(0, radius - halfT - glowPx - 1.5);
  const x0 = Math.max(0, Math.floor(cx - outerMax));
  const x1 = Math.min(w - 1, Math.ceil(cx + outerMax));
  const y0 = Math.max(0, Math.floor(cy - outerMax));
  const y1 = Math.min(h - 1, Math.ceil(cy + outerMax));
  const outerMax2 = outerMax * outerMax;
  const innerMin2 = innerMin * innerMin;
  const [r, g, b] = rgb;

  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    const dy2 = dy * dy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const d2 = dx * dx + dy2;
      if (d2 > outerMax2 || d2 < innerMin2) continue;
      const dist = Math.sqrt(d2);
      const diff = Math.abs(dist - radius);
      if (diff <= halfT + 0.65) {
        const cov = diff <= halfT - 0.35 ? 1 : Math.max(0, halfT + 0.65 - diff);
        blendPixel(buf, w, h, x, y, r, g, b, alpha * cov);
      } else if (glowPx > 0 && diff <= halfT + glowPx + 0.6) {
        const gNorm = Math.max(0, 1 - (diff - halfT) / (glowPx + 0.6));
        blendPixel(buf, w, h, x, y, r, g, b, alpha * 0.25 * gNorm * gNorm);
      }
    }
  }
}

function fillWaveArea(buf, w, h, curveY, baselineY, c1, c2, topAlpha, botAlpha, isMirrorBelow = false) {
  const x0 = 0;
  const x1 = w - 1;
  for (let x = x0; x <= x1; x++) {
    const ty = curveY[x];
    const [r, g, b] = lerpRgb(c1, c2, x / Math.max(1, w - 1));
    if (!isMirrorBelow) {
      const top = Math.max(0, Math.ceil(ty));
      const bot = Math.min(h - 1, Math.floor(baselineY));
      const span = Math.max(1, bot - top);
      for (let y = top; y <= bot; y++) {
        const k = 1 - (y - top) / span;
        blendPixel(buf, w, h, x, y, r, g, b, botAlpha + (topAlpha - botAlpha) * k * k);
      }
    } else {
      const top = Math.max(0, Math.ceil(Math.min(ty, baselineY)));
      const bot = Math.min(h - 1, Math.floor(Math.max(ty, baselineY)));
      const span = Math.max(1, bot - top);
      for (let y = top; y <= bot; y++) {
        const k = Math.abs(y - baselineY) / span;
        blendPixel(buf, w, h, x, y, r, g, b, botAlpha + (topAlpha - botAlpha) * k);
      }
    }
  }
}

function computeLayoutDimensions({ spectrumConfig, targetWidth, targetHeight }) {
  const style = spectrumConfig.style || 'bars';
  const isRadial =
    style === 'radial_circle' ||
    style === 'radial_bars' ||
    style === 'radial_flower' ||
    style === 'ring_waveform' ||
    style === 'cyber_poly';
  const hScale = Math.max(0.35, Math.min(1.85, Number(spectrumConfig.heightScale || 1.0)));

  if (isRadial) {
    const rawSide = Math.round(Math.min(targetWidth * 0.46, targetHeight * 0.48 * (0.7 + 0.35 * hScale)));
    const scaleSide = Math.max(160, Math.round(rawSide / 2) * 2);
    const spriteSide = Math.max(160, Math.min(scaleSide, 420));
    const evenSprite = Math.round(spriteSide / 2) * 2;
    return {
      isRadial: true,
      scaleW: scaleSide,
      scaleH: scaleSide,
      spriteW: evenSprite,
      spriteH: evenSprite,
    };
  }

  const scaleW = Math.max(200, Math.round((targetWidth * 0.84) / 2) * 2);
  const scaleH = Math.max(
    88,
    Math.min(Math.round(targetHeight * 0.56), Math.round((targetHeight * 0.25 * hScale) / 2) * 2)
  );
  const spriteW = Math.max(220, Math.min(scaleW, 960));
  const evenSpriteW = Math.round(spriteW / 2) * 2;
  const spriteH = Math.max(72, Math.min(scaleH, Math.round((evenSpriteW * scaleH) / scaleW / 2) * 2));
  return {
    isRadial: false,
    scaleW,
    scaleH,
    spriteW: evenSpriteW,
    spriteH,
  };
}

// Precompute periodic multi-harmonic band curves & circular peak-hold caps
function buildPeriodicSpectrumFrames(numBands, totalFrames, cycleSec, sensitivity) {
  const beatsPerCycle = Math.max(2, Math.round(cycleSec * 1.45));
  const sens = Math.max(0.5, Math.min(2.5, Number(sensitivity || 1.2)));
  const frames = new Array(totalFrames);
  const peaks = new Array(totalFrames);
  const beatArr = new Array(totalFrames);

  for (let f = 0; f < totalFrames; f++) {
    const u = f / totalFrames;
    // Musical kick + offbeat groove (strictly periodic on u in [0, 1))
    const kick = Math.pow(0.5 + 0.5 * Math.cos(TWO_PI * beatsPerCycle * u), 2.8);
    const offbeat = Math.pow(0.5 + 0.5 * Math.sin(TWO_PI * (beatsPerCycle * 2) * u - 0.7), 2.2) * 0.42;
    const swell = 0.76 + 0.24 * Math.sin(TWO_PI * 1 * u + 0.5);
    const beat = Math.min(1, (kick * 0.72 + offbeat * 0.38) * swell);
    beatArr[f] = beat;

    const bands = new Float32Array(numBands);
    for (let b = 0; b < numBands; b++) {
      const nb = numBands > 1 ? b / (numBands - 1) : 0.5;
      // Rich spectral contour: warm low-mid presence + sparkly treble ripples
      const bassLift = Math.exp(-Math.pow((nb - 0.14) / 0.22, 2)) * (0.45 + 0.55 * kick);
      const midBody = Math.exp(-Math.pow((nb - 0.48) / 0.30, 2)) * (0.35 + 0.45 * swell);
      const airSparkle = Math.exp(-Math.pow((nb - 0.82) / 0.20, 2)) * (0.28 + 0.52 * offbeat);

      const wave1 = 0.5 + 0.5 * Math.sin(TWO_PI * beatsPerCycle * u - nb * 7.5 + 0.3);
      const wave2 = 0.5 + 0.5 * Math.cos(TWO_PI * (beatsPerCycle + 1) * u + nb * 13.0);
      const wave3 = 0.5 + 0.5 * Math.sin(TWO_PI * 2 * u + nb * 21.0 + 1.1);

      const raw =
        0.10 +
        (bassLift * 0.58 + midBody * 0.44 + airSparkle * 0.36) * 0.72 +
        (wave1 * 0.52 + wave2 * 0.30 + wave3 * 0.18) * 0.34;
      const shaped = Math.pow(Math.max(0.04, Math.min(1.15, raw * (0.68 + 0.32 * sens))), 1.08);
      bands[b] = Math.max(0.05, Math.min(1.0, shaped));
    }
    frames[f] = bands;
    peaks[f] = new Float32Array(numBands);
  }

  // Two-pass circular buffer for peak-hold caps so frame[totalFrames-1] -> frame[0] has zero discontinuity
  const curPeak = new Float32Array(numBands);
  const decayPerFrame = Math.min(0.04, 0.85 / Math.max(24, totalFrames / Math.max(1, cycleSec)));
  for (let pass = 0; pass < 2; pass++) {
    for (let f = 0; f < totalFrames; f++) {
      const bands = frames[f];
      const outP = peaks[f];
      for (let b = 0; b < numBands; b++) {
        curPeak[b] = Math.max(bands[b], curPeak[b] - decayPerFrame);
        outP[b] = curPeak[b];
      }
    }
  }

  return { frames, peaks, beatArr };
}

function catmullRomY(ptsY, xNorm) {
  const n = ptsY.length;
  if (n === 0) return 0;
  if (n === 1) return ptsY[0];
  const f = Math.max(0, Math.min(n - 1.0001, xNorm * (n - 1)));
  const i1 = Math.floor(f);
  const t = f - i1;
  const p0 = ptsY[Math.max(0, i1 - 1)];
  const p1 = ptsY[i1];
  const p2 = ptsY[Math.min(n - 1, i1 + 1)];
  const p3 = ptsY[Math.min(n - 1, i1 + 2)];
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1 +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function rasterizeSpectrumFrame(buf, sW, sH, opts) {
  const {
    style,
    c1,
    c2,
    numBands,
    barWidthRaw,
    barGapRaw,
    barRadiusRaw,
    glowPx,
    bands,
    peaks,
    beat,
    u,
    scaleRatio,
  } = opts;

  if (style === 'radial_circle') {
    const cx = sW * 0.5;
    const cy = sH * 0.5;
    const baseR = sW * 0.23;
    const maxBarLen = sW * 0.22;
    drawRing(buf, sW, sH, cx, cy, baseR - 2, Math.max(1.2, 1.8 * scaleRatio), c1, 0.45, glowPx * 0.7);
    const barThick = Math.max(1.6, Math.min((TWO_PI * baseR) / Math.max(8, numBands) * 0.68, barWidthRaw * scaleRatio));
    for (let i = 0; i < numBands; i++) {
      const ang = (i / numBands) * TWO_PI - Math.PI * 0.5;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const len = Math.max(3, bands[i] * maxBarLen);
      const tipR = baseR + len;
      const col = i % 2 === 0 ? c1 : c2;
      drawCapsuleLine(
        buf,
        sW,
        sH,
        cx + cos * baseR,
        cy + sin * baseR,
        cx + cos * tipR,
        cy + sin * tipR,
        barThick,
        c1,
        col,
        0.95,
        glowPx
      );
      const peakR = baseR + peaks[i] * maxBarLen + 3;
      drawDisc(buf, sW, sH, cx + cos * peakR, cy + sin * peakR, Math.max(1.2, barThick * 0.45), 255, 255, 255, 0.85, glowPx * 0.5);
    }
    return;
  }

  if (style === 'radial_bars') {
    const cx = sW * 0.5;
    const cy = sH * 0.5;
    const baseR = sW * 0.13;
    const maxLen = sW * 0.31;
    const barThick = Math.max(1.8, Math.min((TWO_PI * baseR) / Math.max(8, numBands) * 0.72, barWidthRaw * scaleRatio));
    for (let i = 0; i < numBands; i++) {
      const ang = (i / numBands) * TWO_PI - Math.PI * 0.5;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const len = Math.max(4, bands[i] * maxLen);
      drawCapsuleLine(
        buf,
        sW,
        sH,
        cx + cos * baseR,
        cy + sin * baseR,
        cx + cos * (baseR + len),
        cy + sin * (baseR + len),
        barThick,
        c1,
        c2,
        0.96,
        glowPx
      );
    }
    drawRing(buf, sW, sH, cx, cy, baseR * 0.78, Math.max(1.2, 1.8 * scaleRatio), c2, 0.5, glowPx * 0.6);
    return;
  }

  if (style === 'radial_flower') {
    const cx = sW * 0.5;
    const cy = sH * 0.5;
    const petals = Math.max(12, Math.min(72, numBands));
    const baseR = sW * 0.21;
    const ampR = sW * 0.21;
    const pts = [];
    for (let i = 0; i < petals; i++) {
      const ang = (i / petals) * TWO_PI - Math.PI * 0.5;
      const bandIdx = Math.floor((i / petals) * numBands) % numBands;
      const mirrorSym = bands[Math.min(numBands - 1, Math.round(Math.abs(((i / petals) * 2) - 1) * (numBands - 1)))];
      const rad = baseR + (bands[bandIdx] * 0.55 + mirrorSym * 0.45) * ampR;
      pts.push([cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad, i / petals]);
    }
    // Soft translucent core halo
    drawDisc(buf, sW, sH, cx, cy, baseR * (0.72 + 0.16 * beat), c2[0], c2[1], c2[2], 0.16, glowPx * 1.4);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const colA = lerpRgb(c1, c2, 0.5 + 0.5 * Math.sin(a[2] * TWO_PI));
      const colB = lerpRgb(c1, c2, 0.5 + 0.5 * Math.sin(b[2] * TWO_PI));
      drawCapsuleLine(buf, sW, sH, a[0], a[1], b[0], b[1], Math.max(2.4, 3.2 * scaleRatio), colA, colB, 0.96, glowPx);
      // Inner echo contour
      const iax = cx + (a[0] - cx) * 0.7;
      const iay = cy + (a[1] - cy) * 0.7;
      const ibx = cx + (b[0] - cx) * 0.7;
      const iby = cy + (b[1] - cy) * 0.7;
      drawCapsuleLine(buf, sW, sH, iax, iay, ibx, iby, Math.max(1.2, 1.5 * scaleRatio), c2, c1, 0.45, glowPx * 0.5);
    }
    return;
  }

  if (style === 'ring_waveform') {
    const cx = sW * 0.5;
    const cy = sH * 0.5;
    const maxR = sW * 0.44;
    for (let r = 0; r < 4; r++) {
      const phase = (u * 2 + r * 0.25) % 1;
      const ringR = sW * 0.1 + phase * (maxR - sW * 0.1) + beat * sW * 0.035;
      const alpha = Math.sin(phase * Math.PI) * 0.9;
      const thick = Math.max(1.5, (4.2 - r * 0.5) * scaleRatio);
      drawRing(buf, sW, sH, cx, cy, ringR, thick, r % 2 === 0 ? c1 : c2, alpha, glowPx);
    }
    return;
  }

  if (style === 'cyber_poly') {
    const cx = sW * 0.5;
    const cy = sH * 0.5;
    const sides = 6;
    const rot1 = u * TWO_PI * 0.25;
    const rot2 = -u * TWO_PI * 0.25 + Math.PI / 6;
    const polyR = sW * (0.24 + 0.17 * beat);
    const drawPoly = (rad, rot, colA, colB, thick, alpha) => {
      const verts = [];
      for (let s = 0; s < sides; s++) {
        const ang = (s / sides) * TWO_PI + rot;
        verts.push([cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad]);
      }
      for (let s = 0; s < sides; s++) {
        const p1 = verts[s];
        const p2 = verts[(s + 1) % sides];
        drawCapsuleLine(buf, sW, sH, p1[0], p1[1], p2[0], p2[1], thick, colA, colB, alpha, glowPx);
        drawDisc(buf, sW, sH, p1[0], p1[1], thick * 0.85, 255, 255, 255, alpha * 0.85, glowPx * 0.5);
      }
    };
    drawDisc(buf, sW, sH, cx, cy, polyR * 0.58, c2[0], c2[1], c2[2], 0.18, glowPx);
    drawPoly(polyR, rot1, c1, c2, Math.max(2.2, 3.2 * scaleRatio), 0.96);
    drawPoly(polyR * 0.68, rot2, c2, c1, Math.max(1.5, 2.0 * scaleRatio), 0.72);
    return;
  }

  if (style === 'particles_fountain') {
    const padX = Math.round(sW * 0.04);
    const usableW = sW - padX * 2;
    const baseY = sH - Math.max(6, Math.round(sH * 0.08));
    const count = Math.max(28, Math.min(90, Math.round(numBands * 1.15)));
    // Subtle horizon glow
    drawCapsuleLine(buf, sW, sH, padX, baseY, sW - padX, baseY, Math.max(1.4, 2 * scaleRatio), c1, c2, 0.55, glowPx);
    for (let i = 0; i < count; i++) {
      const seed = Math.sin(i * 12.9898) * 43758.5453;
      const frac = seed - Math.floor(seed);
      const seed2 = Math.sin(i * 78.233) * 19341.123;
      const frac2 = seed2 - Math.floor(seed2);
      const t = (u * (1 + Math.floor(frac * 2)) + frac2) % 1;
      const rise = t * (sH * 0.82) * (0.65 + 0.35 * beat);
      const sway = Math.sin(t * Math.PI * 2 + frac * TWO_PI) * 12 * scaleRatio;
      const px = padX + ((i + 0.5) / count) * usableW + sway;
      const py = baseY - rise;
      const lifeAlpha = Math.sin(t * Math.PI) * 0.95;
      const col = lerpRgb(c1, c2, t);
      const rad = Math.max(1.5, (2.2 + frac * 2.2) * scaleRatio * (1 - t * 0.35));
      drawDisc(buf, sW, sH, px, py, rad, col[0], col[1], col[2], lifeAlpha, glowPx * 0.9);
    }
    return;
  }

  // Linear / Horizontal styles share responsive margins inside spriteW x spriteH
  const padX = Math.max(8, Math.round(sW * 0.025));
  const padTop = Math.max(8, Math.round(sH * 0.1));
  const padBot = style === 'mirror_bars' || style === 'double_wave' ? Math.round(sH * 0.5) : sH - Math.max(8, Math.round(sH * 0.1));
  const usableW = Math.max(40, sW - padX * 2);

  if (style === 'neon_wave' || style === 'glowing_line' || style === 'double_wave') {
    const maxAmp = style === 'double_wave' ? Math.max(16, sH * 0.38) : Math.max(20, padBot - padTop);
    const ptsY = new Float32Array(numBands);
    const ptsY2 = style === 'double_wave' ? new Float32Array(numBands) : null;
    for (let i = 0; i < numBands; i++) {
      const env = bands[i];
      if (style === 'double_wave') {
        const waveMod = Math.sin((i / Math.max(1, numBands - 1)) * Math.PI * 3 + u * TWO_PI * 2);
        ptsY[i] = padBot - env * maxAmp * (0.68 + 0.32 * waveMod);
        ptsY2[i] = padBot + env * maxAmp * 0.72 * (0.68 - 0.32 * waveMod);
      } else {
        ptsY[i] = padBot - env * maxAmp;
      }
    }

    const curve = new Float32Array(sW);
    const curve2 = ptsY2 ? new Float32Array(sW) : null;
    for (let x = 0; x < sW; x++) {
      const xn = Math.max(0, Math.min(1, (x - padX) / usableW));
      curve[x] = catmullRomY(ptsY, xn);
      if (curve2) curve2[x] = catmullRomY(ptsY2, xn);
    }

    // Translucent gradient aura underneath curve
    fillWaveArea(buf, sW, sH, curve, padBot, c1, c2, 0.24, 0.02, style === 'double_wave');
    if (curve2) {
      fillWaveArea(buf, sW, sH, curve2, padBot, c2, c1, 0.18, 0.02, true);
    }

    const lineW = style === 'glowing_line' ? Math.max(2.2, 3.2 * scaleRatio) : Math.max(2.2, Math.min(6, barWidthRaw * 0.48 * scaleRatio));
    const stepX = 3;
    for (let x = padX; x < sW - padX; x += stepX) {
      const nx = Math.min(sW - padX, x + stepX);
      const t0 = (x - padX) / usableW;
      const t1 = (nx - padX) / usableW;
      const col0 = lerpRgb(c1, c2, t0);
      const col1 = lerpRgb(c1, c2, t1);
      drawCapsuleLine(buf, sW, sH, x, curve[x], nx, curve[nx], lineW, col0, col1, 0.98, glowPx);
      // Bright inner laser core
      drawCapsuleLine(buf, sW, sH, x, curve[x], nx, curve[nx], Math.max(0.9, lineW * 0.38), [255, 255, 255], [255, 255, 255], 0.72, 0);
      if (curve2) {
        drawCapsuleLine(buf, sW, sH, x, curve2[x], nx, curve2[nx], Math.max(1.8, lineW * 0.8), col1, col0, 0.9, glowPx * 0.8);
      }
    }
    return;
  }

  // Bar-based styles
  const slotW = usableW / Math.max(1, numBands);
  const gapRatio = Math.min(0.45, Math.max(0.15, barGapRaw / Math.max(4, barWidthRaw + barGapRaw)));
  const effBarW = Math.max(2, slotW * (1 - gapRatio));
  const effGap = slotW - effBarW;
  const maxBarH = style === 'mirror_bars' ? Math.max(16, sH * 0.40) : Math.max(20, padBot - padTop);

  if (style === 'digital_vu') {
    const blockH = Math.max(2.5, Math.round(maxBarH / 22));
    const blockGap = Math.max(1.5, Math.round(blockH * 0.45));
    const stepY = blockH + blockGap;
    const maxBlocks = Math.max(6, Math.floor(maxBarH / stepY));

    for (let i = 0; i < numBands; i++) {
      const x = padX + i * slotW + effGap * 0.5;
      const activeBlocks = Math.max(1, Math.min(maxBlocks, Math.round(bands[i] * maxBlocks)));
      const peakBlock = Math.min(maxBlocks - 1, Math.round(peaks[i] * maxBlocks));
      for (let b = 0; b < maxBlocks; b++) {
        const by = padBot - (b + 1) * stepY;
        if (b < activeBlocks || b === peakBlock) {
          let col = lerpRgb(c1, c2, b / Math.max(1, maxBlocks - 1));
          if (b > maxBlocks * 0.82) col = [239, 68, 68];
          else if (b > maxBlocks * 0.65) col = [245, 158, 11];
          const isCap = b === peakBlock && b >= activeBlocks;
          fillRoundedRectGrad(buf, sW, sH, x, by, effBarW, blockH, 1, col, col, isCap ? 0.95 : 0.92, true, isCap ? glowPx : glowPx * 0.45);
        } else {
          fillRoundedRectGrad(buf, sW, sH, x, by, effBarW, blockH, 1, [255, 255, 255], [255, 255, 255], 0.05, true, 0);
        }
      }
    }
    return;
  }

  if (style === 'block_equalizer') {
    const blockH = Math.max(3, Math.round(maxBarH / 18));
    const blockGap = Math.max(1.5, Math.round(blockH * 0.4));
    const stepY = blockH + blockGap;
    const maxBlocks = Math.max(5, Math.floor(maxBarH / stepY));

    for (let i = 0; i < numBands; i++) {
      const x = padX + i * slotW + effGap * 0.5;
      const activeBlocks = Math.max(1, Math.min(maxBlocks, Math.round(bands[i] * maxBlocks)));
      for (let b = 0; b < activeBlocks; b++) {
        const by = padBot - (b + 1) * stepY;
        const col = lerpRgb(c1, c2, b / Math.max(1, maxBlocks - 1));
        fillRoundedRectGrad(buf, sW, sH, x, by, effBarW, blockH, 1.2, col, col, 0.94, true, glowPx * 0.35);
      }
      const peakY = padBot - Math.min(maxBlocks, Math.max(activeBlocks, Math.round(peaks[i] * maxBlocks))) * stepY - 3;
      fillRoundedRectGrad(buf, sW, sH, x, peakY, effBarW, Math.max(1.5, blockH * 0.45), 1, [255, 255, 255], [255, 255, 255], 0.92, true, glowPx * 0.5);
    }
    return;
  }

  if (style === 'frequency_dots') {
    const dotRad = Math.max(2.2, Math.min(effBarW * 0.55, Math.max(2.5, barWidthRaw * 0.48 * scaleRatio)));
    for (let i = 0; i < numBands; i++) {
      const cx = padX + i * slotW + slotW * 0.5;
      const tipY = padBot - Math.max(4, bands[i] * maxBarH);
      const col = lerpRgb(c1, c2, i / Math.max(1, numBands - 1));
      drawCapsuleLine(buf, sW, sH, cx, padBot, cx, tipY, Math.max(1, 1.3 * scaleRatio), c1, col, 0.32, 0);
      drawDisc(buf, sW, sH, cx, tipY, dotRad, col[0], col[1], col[2], 0.98, glowPx);
      drawDisc(buf, sW, sH, cx, tipY, Math.max(1, dotRad * 0.42), 255, 255, 255, 0.85, 0);
    }
    return;
  }

  // Default & mirror_bars: Modern rounded glowing gradient bars + subtle baseline + peak-hold caps
  const radius = Math.min(effBarW * 0.48, Math.max(1.5, barRadiusRaw * scaleRatio));
  const isMirror = style === 'mirror_bars';

  drawCapsuleLine(buf, sW, sH, padX, padBot + 1, sW - padX, padBot + 1, Math.max(1, 1.2 * scaleRatio), c1, c2, 0.32, glowPx * 0.3);

  for (let i = 0; i < numBands; i++) {
    const x = padX + i * slotW + effGap * 0.5;
    const h = Math.max(3, bands[i] * maxBarH);
    const barTop = padBot - h;
    const cTip = lerpRgb(c1, c2, Math.min(1, 0.45 + 0.55 * (i / Math.max(1, numBands - 1))));
    fillRoundedRectGrad(buf, sW, sH, x, barTop, effBarW, h, radius, c1, cTip, 0.96, true, glowPx * 0.55);

    // Floating crisp peak-hold cap
    const peakY = padBot - Math.max(h + 2, peaks[i] * maxBarH + 3);
    if (peakY >= 2) {
      fillRoundedRectGrad(buf, sW, sH, x, peakY, effBarW, Math.max(1.6, 2.1 * scaleRatio), 1, [255, 255, 255], cTip, 0.88, false, glowPx * 0.4);
    }

    if (isMirror) {
      fillRoundedRectGrad(buf, sW, sH, x, padBot + 2, effBarW, h * 0.55, radius * 0.8, cTip, c1, 0.42, true, glowPx * 0.3);
    }
  }
}

async function generateSeamlessSpectrumMov({
  ffmpegBin,
  outputPath,
  spectrumConfig = {},
  targetWidth = 1280,
  targetHeight = 720,
  fps = 30,
  cycleSec = 4,
  exactTotalFrames = 0,
}) {
  const layout = computeLayoutDimensions({ spectrumConfig, targetWidth, targetHeight });
  const { isRadial, scaleW, scaleH, spriteW, spriteH } = layout;

  const numBands = Math.max(16, Math.min(96, Math.round(Number(spectrumConfig.bandsCount || 48))));
  const barWidthRaw = Math.max(2, Math.min(20, Number(spectrumConfig.barWidth || 8)));
  const barGapRaw = Math.max(1, Math.min(16, Number(spectrumConfig.barGap ?? 3)));
  const barRadiusRaw = Math.max(0, Math.min(16, Number(spectrumConfig.barRadius ?? 4)));
  const glowRaw = Math.max(0, Math.min(25, Number(spectrumConfig.glowIntensity ?? 10)));
  const glowPx = Math.min(5, glowRaw * 0.25);
  const style = spectrumConfig.style || 'bars';
  const [c1, c2] = resolvePalette(spectrumConfig);

  const totalFrames =
    Number.isFinite(exactTotalFrames) && exactTotalFrames > 0
      ? Math.max(2, Math.round(exactTotalFrames))
      : Math.max(30, Math.round(cycleSec * fps));
  const effCycleSec = totalFrames / Math.max(1, fps);
  const scaleRatio = spriteW / 720;

  const { frames, peaks, beatArr } = buildPeriodicSpectrumFrames(
    numBands,
    totalFrames,
    effCycleSec,
    spectrumConfig.sensitivity
  );

  const useQtrle = hasQtrleEncoder(ffmpegBin);
  const encFlags = useQtrle
    ? ['-c:v', 'qtrle', '-pix_fmt', 'argb']
    : ['-c:v', 'png', '-compression_level', '1', '-pix_fmt', 'rgba'];

  await new Promise((resolve, reject) => {
    const ffArgs = [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'rawvideo',
      '-pixel_format',
      'rgba',
      '-video_size',
      `${spriteW}x${spriteH}`,
      '-framerate',
      String(fps),
      '-i',
      'pipe:0',
      ...encFlags,
      outputPath,
    ];

    const ff = spawn(ffmpegBin, ffArgs, { windowsHide: true });
    let errText = '';
    ff.stderr.on('data', (chunk) => {
      errText += chunk.toString();
    });

    ff.on('error', (err) => reject(err));
    ff.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Spectrum FFmpeg exited with code ${code}: ${errText.slice(-300)}`));
      }
    });

    (async () => {
      try {
        const bufSize = spriteW * spriteH * 4;
        const frameBuf = Buffer.alloc(bufSize);
        for (let f = 0; f < totalFrames; f++) {
          frameBuf.fill(0);
          rasterizeSpectrumFrame(frameBuf, spriteW, spriteH, {
            style,
            c1,
            c2,
            numBands,
            barWidthRaw,
            barGapRaw,
            barRadiusRaw,
            glowPx,
            bands: frames[f],
            peaks: peaks[f],
            beat: beatArr[f],
            u: f / totalFrames,
            scaleRatio,
          });
          if (!ff.stdin.write(frameBuf)) {
            await new Promise((resDrain) => ff.stdin.once('drain', resDrain));
          }
        }
        ff.stdin.end();
      } catch (err) {
        try {
          ff.kill();
        } catch {}
        reject(err);
      }
    })();
  });

  return {
    outputPath,
    isRadial,
    spriteW,
    spriteH,
    scaleW,
    scaleH,
    totalFrames,
    cycleSec: effCycleSec,
  };
}

module.exports = {
  generateSeamlessSpectrumMov,
  computeLayoutDimensions,
};
