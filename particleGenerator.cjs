const { spawn, execFileSync } = require('child_process');

let cachedQtrleSupport = null;
function hasQtrleEncoder(ffmpegBin) {
  if (cachedQtrleSupport !== null) return cachedQtrleSupport;
  cachedQtrleSupport = false;
  try {
    const out = execFileSync(ffmpegBin, ['-hide_banner', '-encoders'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 2500,
    });
    cachedQtrleSupport = /\bqtrle\b/.test(out || '');
  } catch {}
  return cachedQtrleSupport;
}

// Luminous particle types that blend via optical Screen compositing in FFmpeg & Canvas
const ADDITIVE_GLOW_PARTICLES = new Set([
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

function isAdditiveParticleType(particleType) {
  return ADDITIVE_GLOW_PARTICLES.has(String(particleType || ''));
}

// Deterministic PRNG (Mulberry32) so particle layouts are repeatable & crisp
function createRng(seed = 133742) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex) {
  const clean = String(hex || '#ffffff').replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  if (!Number.isFinite(n)) return [255, 255, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Fast Porter-Duff "over" blend onto RGBA Uint8Array buffer
function blendPixel(buf, w, h, x, y, r, g, b, alpha) {
  if (x < 0 || x >= w || y < 0 || y >= h || alpha <= 0.004) return;
  const idx = (y * w + x) << 2;
  const aSrc = alpha >= 1 ? 1 : alpha;
  const dstA255 = buf[idx + 3];
  if (dstA255 === 0) {
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = (aSrc * 255 + 0.5) | 0;
    return;
  }
  if (aSrc >= 0.994) {
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = 255;
    return;
  }
  const aDst = dstA255 * 0.00392156862745098;
  const invSrc = 1 - aSrc;
  const outA = aSrc + aDst * invSrc;
  if (outA <= 0.002) return;
  const invOutA = 1 / outA;
  const dstFactor = aDst * invSrc;
  const nr = ((r * aSrc + buf[idx] * dstFactor) * invOutA + 0.5) | 0;
  const ng = ((g * aSrc + buf[idx + 1] * dstFactor) * invOutA + 0.5) | 0;
  const nb = ((b * aSrc + buf[idx + 2] * dstFactor) * invOutA + 0.5) | 0;
  const na = (outA * 255 + 0.5) | 0;
  buf[idx] = nr > 255 ? 255 : nr;
  buf[idx + 1] = ng > 255 ? 255 : ng;
  buf[idx + 2] = nb > 255 ? 255 : nb;
  buf[idx + 3] = na > 255 ? 255 : na;
}

// Bake a draw callback into compact sparse pixel offsets for instant multi-frame blitting
function bakeSparseSprite(halfSpanX, halfSpanY, drawFn) {
  const sw = Math.max(8, Math.ceil(halfSpanX * 2) + 6);
  const sh = Math.max(8, Math.ceil(halfSpanY * 2) + 6);
  const cx = Math.floor(sw * 0.5);
  const cy = Math.floor(sh * 0.5);
  const tmp = new Uint8Array(sw * sh * 4);
  drawFn(tmp, sw, sh, cx, cy);
  const dxs = [];
  const dys = [];
  const rs = [];
  const gs = [];
  const bs = [];
  const alphas = [];
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const idx = (y * sw + x) << 2;
      const a255 = tmp[idx + 3];
      if (a255 > 3) {
        dxs.push(x - cx);
        dys.push(y - cy);
        rs.push(tmp[idx]);
        gs.push(tmp[idx + 1]);
        bs.push(tmp[idx + 2]);
        alphas.push(a255 / 255);
      }
    }
  }
  return {
    len: dxs.length,
    dx: Int16Array.from(dxs),
    dy: Int16Array.from(dys),
    r: Uint8Array.from(rs),
    g: Uint8Array.from(gs),
    b: Uint8Array.from(bs),
    a: Float32Array.from(alphas),
  };
}

function blitSparseSprite(buf, w, h, sprite, px, py, alphaScale) {
  if (alphaScale <= 0.008) return;
  const ix = (px + 0.5) | 0;
  const iy = (py + 0.5) | 0;
  const len = sprite.len;
  const { dx, dy, r, g, b, a } = sprite;
  for (let k = 0; k < len; k++) {
    const x = ix + dx[k];
    if (x < 0 || x >= w) continue;
    const y = iy + dy[k];
    if (y < 0 || y >= h) continue;
    const aSrc = a[k] * alphaScale;
    if (aSrc <= 0.005) continue;
    const idx = (y * w + x) << 2;
    const dstA255 = buf[idx + 3];
    if (dstA255 === 0) {
      buf[idx] = r[k];
      buf[idx + 1] = g[k];
      buf[idx + 2] = b[k];
      buf[idx + 3] = aSrc >= 1 ? 255 : (aSrc * 255 + 0.5) | 0;
    } else if (aSrc >= 0.994) {
      buf[idx] = r[k];
      buf[idx + 1] = g[k];
      buf[idx + 2] = b[k];
      buf[idx + 3] = 255;
    } else {
      const aDst = dstA255 * 0.00392156862745098;
      const invSrc = 1 - aSrc;
      const outA = aSrc + aDst * invSrc;
      const invOutA = 1 / outA;
      const dstFactor = aDst * invSrc;
      const nr = ((r[k] * aSrc + buf[idx] * dstFactor) * invOutA + 0.5) | 0;
      const ng = ((g[k] * aSrc + buf[idx + 1] * dstFactor) * invOutA + 0.5) | 0;
      const nb = ((b[k] * aSrc + buf[idx + 2] * dstFactor) * invOutA + 0.5) | 0;
      const na = (outA * 255 + 0.5) | 0;
      buf[idx] = nr > 255 ? 255 : nr;
      buf[idx + 1] = ng > 255 ? 255 : ng;
      buf[idx + 2] = nb > 255 ? 255 : nb;
      buf[idx + 3] = na > 255 ? 255 : na;
    }
  }
}

function drawDisc(buf, w, h, cx, cy, radius, r, g, b, alpha, soft = false, feather = 1.6) {
  const rad = Math.max(0.7, radius);
  const pad = rad + feather + 1;
  const x0 = Math.max(0, Math.floor(cx - pad));
  const x1 = Math.min(w - 1, Math.ceil(cx + pad));
  const y0 = Math.max(0, Math.floor(cy - pad));
  const y1 = Math.min(h - 1, Math.ceil(cy + pad));
  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= rad + feather) {
        let edgeA;
        if (soft) {
          const norm = Math.max(0, 1 - dist / (rad + feather));
          edgeA = norm * norm * (3 - 2 * norm);
        } else {
          const inner = Math.max(0, rad - 0.6);
          edgeA = dist <= inner ? 1 : Math.max(0, 1 - (dist - inner) / (feather + 0.6));
          edgeA = edgeA * edgeA * (3 - 2 * edgeA);
        }
        blendPixel(buf, w, h, x, y, r, g, b, alpha * edgeA);
      }
    }
  }
}

function drawBokehDisc(buf, w, h, cx, cy, radius, r, g, b, alpha) {
  const rad = Math.max(4, radius);
  const x0 = Math.max(0, Math.floor(cx - rad - 3));
  const x1 = Math.min(w - 1, Math.ceil(cx + rad + 3));
  const y0 = Math.max(0, Math.floor(cy - rad - 3));
  const y1 = Math.min(h - 1, Math.ceil(cy + rad + 3));
  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= rad + 2.5) {
        const norm = dist / rad;
        // Authentic camera bokeh: soft glowing interior + slight optical ring near edge + smooth outer blur
        let edgeA;
        if (norm <= 0.72) {
          edgeA = 0.42 + 0.18 * (norm / 0.72);
        } else if (norm <= 1.0) {
          edgeA = 0.6 + 0.32 * Math.sin(((norm - 0.72) / 0.28) * Math.PI);
        } else {
          const fall = Math.max(0, 1 - (dist - rad) / 2.5);
          edgeA = 0.45 * fall * fall;
        }
        blendPixel(buf, w, h, x, y, r, g, b, alpha * edgeA);
      }
    }
  }
}

function drawRing(buf, w, h, cx, cy, radius, thickness, r, g, b, alpha) {
  const rad = Math.max(2, radius);
  const x0 = Math.max(0, Math.floor(cx - rad - thickness - 2));
  const x1 = Math.min(w - 1, Math.ceil(cx + rad + thickness + 2));
  const y0 = Math.max(0, Math.floor(cy - rad - thickness - 2));
  const y1 = Math.min(h - 1, Math.ceil(cy + rad + thickness + 2));
  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const diff = Math.abs(dist - rad);
      if (diff <= thickness) {
        const ringA = Math.pow(1 - diff / thickness, 1.4) * alpha;
        blendPixel(buf, w, h, x, y, r, g, b, ringA);
      } else if (dist < rad) {
        blendPixel(buf, w, h, x, y, 255, 255, 255, alpha * 0.1);
      }
    }
  }
  // Subtle bubble glint
  drawDisc(buf, w, h, cx - rad * 0.34, cy - rad * 0.34, Math.max(1, rad * 0.2), 255, 255, 255, alpha * 0.65, true);
}

function drawRotatedEllipse(buf, w, h, cx, cy, rx, ry, angle, r, g, b, alpha, feather = 0.45) {
  const maxR = Math.max(rx, ry) + 3;
  const x0 = Math.max(0, Math.floor(cx - maxR));
  const x1 = Math.min(w - 1, Math.ceil(cx + maxR));
  const y0 = Math.max(0, Math.floor(cy - maxR));
  const y1 = Math.min(h - 1, Math.ceil(cy + maxR));
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const invRx2 = 1 / Math.max(1, rx * rx);
  const invRy2 = 1 / Math.max(1, ry * ry);
  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      const val = lx * lx * invRx2 + ly * ly * invRy2;
      if (val <= 1.2 + feather) {
        const edgeA = val <= 0.62 ? 1 : Math.max(0, 1 - (val - 0.62) / (0.58 + feather));
        const smooth = edgeA * edgeA * (3 - 2 * edgeA);
        blendPixel(buf, w, h, x, y, r, g, b, alpha * smooth);
      }
    }
  }
}

function drawHeart(buf, w, h, cx, cy, size, r, g, b, alpha) {
  const s = Math.max(3, size);
  const x0 = Math.max(0, Math.floor(cx - s * 1.4));
  const x1 = Math.min(w - 1, Math.ceil(cx + s * 1.4));
  const y0 = Math.max(0, Math.floor(cy - s * 1.4));
  const y1 = Math.min(h - 1, Math.ceil(cy + s * 1.4));
  for (let y = y0; y <= y1; y++) {
    const ny = -(y - cy) / s;
    for (let x = x0; x <= x1; x++) {
      const nx = (x - cx) / s;
      const a = nx * nx + ny * ny - 1;
      const implicit = a * a * a - nx * nx * ny * ny * ny;
      if (implicit <= 0.18) {
        const edgeA = implicit <= 0 ? 1 : Math.max(0, 1 - implicit / 0.18);
        blendPixel(buf, w, h, x, y, r, g, b, alpha * edgeA * edgeA);
      }
    }
  }
}

function drawLantern(buf, w, h, cx, cy, size, r, g, b, alpha) {
  // Soft warm sky lantern glow + inner glowing paper body
  drawDisc(buf, w, h, cx, cy, size * 2.5, r, Math.min(255, g + 35), Math.max(0, b - 20), alpha * 0.28, true, 3);
  const bw = size * 0.65;
  const bh = size * 0.95;
  const x0 = Math.max(0, Math.floor(cx - bw - 2));
  const x1 = Math.min(w - 1, Math.ceil(cx + bw + 2));
  const y0 = Math.max(0, Math.floor(cy - bh - 2));
  const y1 = Math.min(h - 1, Math.ceil(cy + bh + 2));
  for (let y = y0; y <= y1; y++) {
    const ny = (y - cy) / bh;
    const taper = 1 - 0.18 * ny; // slightly wider top, narrower bottom
    for (let x = x0; x <= x1; x++) {
      const nx = Math.abs(x - cx) / (bw * taper);
      if (nx <= 1.15 && Math.abs(ny) <= 1.1) {
        const edgeX = nx <= 0.85 ? 1 : Math.max(0, 1 - (nx - 0.85) / 0.3);
        const edgeY = Math.abs(ny) <= 0.85 ? 1 : Math.max(0, 1 - (Math.abs(ny) - 0.85) / 0.25);
        const coreGlow = ny > 0.2 ? 1.0 : 0.78;
        const rr = Math.min(255, Math.round(r * coreGlow + (ny > 0.35 ? 45 : 0)));
        const gg = Math.min(255, Math.round(g * coreGlow + (ny > 0.35 ? 35 : 0)));
        const bb = Math.min(255, Math.round(b * coreGlow));
        blendPixel(buf, w, h, x, y, rr, gg, bb, alpha * edgeX * edgeY);
      }
    }
  }
  drawDisc(buf, w, h, cx, cy + bh * 0.45, Math.max(1.2, size * 0.25), 255, 248, 205, alpha * 0.95, true);
}

function drawDandelionSeed(buf, w, h, cx, cy, size, r, g, b, alpha) {
  const s = Math.max(3, size);
  drawDisc(buf, w, h, cx, cy + s * 0.45, Math.max(1, s * 0.18), r, g, b, alpha * 0.85, true);
  // Subtle wispy stem & umbrella rays
  const rays = [-0.65, -0.25, 0.25, 0.65];
  for (let k = 0; k < rays.length; k++) {
    const rx = Math.sin(rays[k]) * s * 0.85;
    const ry = -Math.cos(rays[k]) * s * 0.7;
    drawStreakLine(buf, w, h, cx, cy, cx + rx, cy + ry, 0.9, r, g, b, alpha * 0.62, false);
  }
  drawStreakLine(buf, w, h, cx, cy, cx, cy + s * 0.48, 0.9, r, g, b, alpha * 0.72, false);
}

function drawStreakLine(buf, w, h, x1, y1, x2, y2, thickness, r, g, b, alpha, headGlow = false) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.sqrt(dx * dx + dy * dy);
  const steps = Math.max(2, Math.ceil(len * 1.4));
  const halfT = Math.max(0.6, thickness * 0.5);
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    const segAlpha = headGlow ? alpha * (0.08 + 0.92 * t * t) : alpha * (0.18 + 0.82 * Math.sin(t * Math.PI));
    const segRad = headGlow ? halfT * (0.35 + 0.85 * t) : halfT;
    const ix0 = Math.max(0, Math.floor(px - segRad - 1));
    const ix1 = Math.min(w - 1, Math.ceil(px + segRad + 1));
    const iy0 = Math.max(0, Math.floor(py - segRad - 1));
    const iy1 = Math.min(h - 1, Math.ceil(py + segRad + 1));
    for (let yy = iy0; yy <= iy1; yy++) {
      for (let xx = ix0; xx <= ix1; xx++) {
        const d = Math.hypot(xx - px, yy - py);
        if (d <= segRad + 0.8) {
          const edgeA = d <= segRad * 0.6 ? 1 : Math.max(0, 1 - (d - segRad * 0.6) / (segRad * 0.4 + 0.8));
          blendPixel(buf, w, h, xx, yy, r, g, b, segAlpha * edgeA);
        }
      }
    }
  }
  if (headGlow) {
    drawDisc(buf, w, h, x2, y2, thickness * 1.8, r, g, b, alpha * 0.45, true, 2);
    drawDisc(buf, w, h, x2, y2, thickness * 0.95, 255, 255, 255, alpha * 0.9, true);
  }
}

// Bright 4-point luminous star flare (pure-white core + colored halo + crisp cross rays)
function drawFourPointStar(buf, w, h, cx, cy, size, r, g, b, alpha) {
  const s = Math.max(4, size);
  const arm = s * 2.1;
  // Soft luminous outer halo
  drawDisc(buf, w, h, cx, cy, s * 1.35, r, g, b, alpha * 0.42, true, 2.2);
  // Horizontal and vertical tapered star rays
  const steps = Math.max(6, Math.ceil(arm));
  for (let k = -steps; k <= steps; k++) {
    const t = Math.abs(k) / steps;
    const falloff = Math.pow(1 - t, 1.85);
    const halfThick = Math.max(0.55, s * 0.24 * (1 - t * 0.85));
    const rayAlpha = alpha * falloff;
    const rr = Math.min(255, Math.round(r + (255 - r) * (1 - t) * 0.72));
    const gg = Math.min(255, Math.round(g + (255 - g) * (1 - t) * 0.72));
    const bb = Math.min(255, Math.round(b + (255 - b) * (1 - t) * 0.72));
    const spanT = Math.ceil(halfThick);
    for (let o = -spanT; o <= spanT; o++) {
      const edgeA = Math.max(0, 1 - Math.abs(o) / (halfThick + 0.6));
      blendPixel(buf, w, h, Math.round(cx + k), Math.round(cy + o), rr, gg, bb, rayAlpha * edgeA);
      blendPixel(buf, w, h, Math.round(cx + o), Math.round(cy + k), rr, gg, bb, rayAlpha * edgeA);
    }
  }
  // Short diagonal accents for extra diamond sparkle
  const diagLen = Math.max(3, Math.round(s * 0.85));
  for (let k = -diagLen; k <= diagLen; k++) {
    const t = Math.abs(k) / diagLen;
    const da = alpha * 0.55 * (1 - t) * (1 - t);
    blendPixel(buf, w, h, Math.round(cx + k), Math.round(cy + k), 255, 255, 255, da);
    blendPixel(buf, w, h, Math.round(cx + k), Math.round(cy - k), 255, 255, 255, da);
  }
  // Pure white dazzling center core
  drawDisc(buf, w, h, cx, cy, Math.max(1.2, s * 0.42), 255, 255, 255, Math.min(1, alpha * 1.15), true, 0.9);
}

// Bright faceted diamond / crystal shard with crisp luminous specular edge
function drawDiamondCrystal(buf, w, h, cx, cy, size, r, g, b, alpha) {
  const s = Math.max(4, size);
  const rx = s * 0.85;
  const ry = s * 1.35;
  drawDisc(buf, w, h, cx, cy, s * 1.45, r, g, b, alpha * 0.35, true, 2.0);
  const x0 = Math.max(0, Math.floor(cx - rx - 2));
  const x1 = Math.min(w - 1, Math.ceil(cx + rx + 2));
  const y0 = Math.max(0, Math.floor(cy - ry - 2));
  const y1 = Math.min(h - 1, Math.ceil(cy + ry + 2));
  for (let y = y0; y <= y1; y++) {
    const dy = (y - cy) / ry;
    for (let x = x0; x <= x1; x++) {
      const dx = (x - cx) / rx;
      const manhattan = Math.abs(dx) + Math.abs(dy);
      if (manhattan <= 1.12) {
        const edgeA = manhattan <= 0.85 ? 1 : Math.max(0, 1 - (manhattan - 0.85) / 0.27);
        const facetBright = dx < 0 && dy < 0 ? 0.58 : manhattan < 0.45 ? 0.42 : 0.12;
        const rr = Math.min(255, Math.round(r + (255 - r) * facetBright));
        const gg = Math.min(255, Math.round(g + (255 - g) * facetBright));
        const bb = Math.min(255, Math.round(b + (255 - b) * facetBright));
        blendPixel(buf, w, h, x, y, rr, gg, bb, alpha * edgeA);
      }
    }
  }
  drawDisc(buf, w, h, cx - rx * 0.18, cy - ry * 0.25, Math.max(1.1, s * 0.24), 255, 255, 255, Math.min(1, alpha * 1.1), true, 0.7);
}

// Vivid rotated rectangular confetti ribbon
function drawConfettiRect(buf, w, h, cx, cy, halfW, halfH, angle, r, g, b, alpha) {
  const maxR = Math.hypot(halfW, halfH) + 2;
  const x0 = Math.max(0, Math.floor(cx - maxR));
  const x1 = Math.min(w - 1, Math.ceil(cx + maxR));
  const y0 = Math.max(0, Math.floor(cy - maxR));
  const y1 = Math.min(h - 1, Math.ceil(cy + maxR));
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const shimmer = 0.75 + 0.25 * Math.abs(Math.cos(angle * 2));
  const rr = Math.min(255, Math.round(r + (255 - r) * (shimmer - 0.75) * 1.4));
  const gg = Math.min(255, Math.round(g + (255 - g) * (shimmer - 0.75) * 1.4));
  const bb = Math.min(255, Math.round(b + (255 - b) * (shimmer - 0.75) * 1.4));
  const effH = Math.max(1.3, halfH * (0.35 + 0.65 * Math.abs(Math.sin(angle * 1.5))));
  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const lx = Math.abs(dx * cos - dy * sin);
      const ly = Math.abs(dx * sin + dy * cos);
      if (lx <= halfW + 0.9 && ly <= effH + 0.9) {
        const ax = lx <= halfW ? 1 : Math.max(0, 1 - (lx - halfW) / 0.9);
        const ay = ly <= effH ? 1 : Math.max(0, 1 - (ly - effH) / 0.9);
        blendPixel(buf, w, h, x, y, rr, gg, bb, alpha * ax * ay);
      }
    }
  }
}

// 5x7 compact bitmap glyphs for Matrix Rain
const MATRIX_GLYPHS = [
  ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], // 0
  ['00100', '01100', '00100', '00100', '00100', '00100', '01110'], // 1
  ['01110', '10001', '00001', '00110', '01000', '10000', '11111'], // 2
  ['11110', '00001', '00001', '01110', '00001', '00001', '11110'], // 3
  ['11111', '10000', '11110', '10000', '10000', '10000', '11111'], // E
  ['11111', '10000', '11110', '10000', '10000', '10000', '10000'], // F
  ['01110', '10001', '10000', '10000', '10000', '10001', '01110'], // C
  ['00100', '10101', '01110', '11111', '01110', '10101', '00100'], // *
];

function drawMatrixGlyph(buf, w, h, x, y, glyphIdx, scale, r, g, b, alpha) {
  const glyph = MATRIX_GLYPHS[glyphIdx % MATRIX_GLYPHS.length];
  const pxScale = Math.max(1, Math.round(scale));
  for (let row = 0; row < 7; row++) {
    const line = glyph[row];
    for (let col = 0; col < 5; col++) {
      if (line[col] === '1') {
        for (let sy = 0; sy < pxScale; sy++) {
          for (let sx = 0; sx < pxScale; sx++) {
            blendPixel(buf, w, h, Math.round(x + col * pxScale + sx), Math.round(y + row * pxScale + sy), r, g, b, alpha);
          }
        }
      }
    }
  }
}

function wrapCoord(val, maxSpan) {
  const span = maxSpan + 40;
  return (((val + 20) % span) + span) % span - 20;
}

function smoothBorderFade(y, pH) {
  const margin = Math.max(18, pH * 0.06);
  if (y < margin) return Math.max(0, Math.min(1, (y + 18) / (margin + 18)));
  if (y > pH - margin) return Math.max(0, Math.min(1, (pH + 18 - y) / (margin + 18)));
  return 1.0;
}

/**
 * Generates a seamless looping RGBA .mov file containing the active CanvasPreview-style particle effect.
 * Features:
 * - Multi-layer depth-of-field (far / mid / foreground bokeh) for natural visual integration
 * - Speed accurately calibrated in screen-spans/sec across 10-20s seamless cycles (0.5x is genuinely calm & slow!)
 * - Soft radial feathering, glow halos, and smooth screen-edge fade
 */
async function generateSeamlessParticleMov({
  ffmpegBin,
  particleType,
  particleDensity = 3,
  particleSpeed = 1.0,
  targetWidth = 1920,
  targetHeight = 1080,
  fps = 30,
  cycleSec = 6,
  exactTotalFrames = 0,
  outMovPath,
}) {
  if (!particleType || particleType === 'none') return null;

  // Render particle canvas at max ~1024px side matching aspect ratio (crisp HD edges while keeping JS + FFmpeg pipe fast)
  const scaleFactor = Math.min(1, 1024 / Math.max(targetWidth, targetHeight));
  const pW = Math.max(160, Math.round((targetWidth * scaleFactor) / 2) * 2);
  const pH = Math.max(160, Math.round((targetHeight * scaleFactor) / 2) * 2);
  const dimScale = scaleFactor / Math.min(1, 1280 / Math.max(targetWidth, targetHeight));

  const safeFps = Math.max(15, Math.min(60, Math.round(fps || 30)));
  const speed = Math.max(0.2, Math.min(3.0, Number(particleSpeed) || 1.0));
  const safeCycleSec = Math.max(2, Math.min(18, Math.round(cycleSec || (speed <= 0.65 ? 8 : 6))));
  const totalFrames =
    Number(exactTotalFrames) >= 15
      ? Math.max(15, Math.min(720, Math.round(Number(exactTotalFrames))))
      : safeFps * safeCycleSec;
  const effCycleSec = totalFrames / safeFps;

  const density = Math.max(1, Math.min(5, Number(particleDensity) || 3));
  const baseCount =
    particleType === 'mystic_fog'
      ? Math.min(26, Math.max(8, Math.floor(5 * density)))
      : particleType === 'floating_lanterns'
      ? Math.min(45, Math.max(8, Math.floor(8 * density)))
      : particleType === 'raindrops_glass'
      ? Math.min(70, Math.max(14, Math.floor(14 * density)))
      : Math.min(125, Math.max(18, Math.floor(26 * density)));

  const rng = createRng(48271 + density * 97 + Math.round(speed * 100) + particleType.length * 313);

  const spanX = pW + 40;
  const spanY = pH + 40;

  const calcCycles = (screensPerSecAt1x, minCyc = 1) => {
    const raw = effCycleSec * screensPerSecAt1x * speed;
    return Math.max(minCyc, Math.round(raw));
  };

  const particles = [];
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
    const x0 = rng() * spanX - 20;
    const y0 = rng() * spanY - 20;
    const phase = rng() * Math.PI * 2;
    const depth = rng(); // 0..1: <0.35 far, 0.35..0.78 mid, >=0.78 near bokeh
    const depthSizeMult = depth < 0.35 ? 0.58 + depth * 0.6 : depth < 0.78 ? 0.92 : 1.32 + (depth - 0.78) * 0.9;
    const depthAlphaMult = depth < 0.35 ? 0.42 : depth < 0.78 ? 0.74 : 0.44;
    const depthSpeedMult = depth < 0.35 ? 0.7 : depth < 0.78 ? 1.0 : 1.22;
    const isOutOfFocus = depth < 0.25 || depth >= 0.82;

    const oscAmp = (6 + rng() * 14) * depthSizeMult;
    const oscCycles = Math.max(1, Math.round((effCycleSec / 6) * (0.6 + 0.4 * speed)));

    if (particleType === 'rain') {
      const cycY = calcCycles((0.36 + rng() * 0.24) * depthSpeedMult, 1);
      const cycX = -Math.max(0, Math.round(cycY * 0.22));
      particles.push({
        x0, y0,
        wrapCyclesX: cycX,
        wrapCyclesY: cycY,
        size: (0.9 + rng() * 1.0) * depthSizeMult,
        opacity: (0.22 + rng() * 0.28) * depthAlphaMult,
        rgb: hexToRgb('#bae6fd'),
        streakX: -5 - rng() * 4,
        streakY: (15 + rng() * 14) * depthSizeMult,
        phase, oscAmp: 0, oscCycles: 1, rotCycles: 0,
        softGlow: true,
        borderFade: false,
      });
    } else if (particleType === 'snow') {
      const cycY = calcCycles((0.065 + rng() * 0.055) * depthSpeedMult, 1);
      particles.push({
        x0, y0,
        wrapCyclesX: 0,
        wrapCyclesY: cycY,
        size: (2.0 + rng() * 3.0) * depthSizeMult,
        opacity: (0.38 + rng() * 0.42) * depthAlphaMult,
        rgb: [245, 250, 255],
        softGlow: isOutOfFocus || rng() > 0.35,
        phase, oscAmp: 12 + rng() * 16, oscCycles, rotCycles: 0,
        borderFade: true,
      });
    } else if (particleType === 'ash_embers') {
      const cycY = calcCycles((0.055 + rng() * 0.05) * depthSpeedMult, 1);
      const cycX = rng() > 0.6 ? 1 : 0;
      particles.push({
        x0, y0,
        wrapCyclesX: cycX,
        wrapCyclesY: cycY,
        size: (2.2 + rng() * 3.2) * depthSizeMult,
        opacity: (0.35 + rng() * 0.35) * depthAlphaMult,
        rgb: hexToRgb(rng() > 0.25 ? '#cbd5e1' : '#94a3b8'),
        softGlow: isOutOfFocus,
        phase, oscAmp: 14 + rng() * 18, oscCycles, rotCycles: 1,
        borderFade: true,
      });
    } else if (particleType === 'sakura_petals' || particleType === 'lavender_petals') {
      const isLav = particleType === 'lavender_petals';
      const cycY = calcCycles((0.065 + rng() * 0.055) * depthSpeedMult, 1);
      const cycX = speed >= 0.7 && effCycleSec >= 8 ? calcCycles(0.045 + rng() * 0.04, 1) : 0;
      const lavPalette = ['#d8b4fe', '#c084fc', '#e9d5ff'];
      const sakPalette = ['#fbcfe8', '#f9a8d4', '#fce7f3'];
      const pal = isLav ? lavPalette : sakPalette;
      particles.push({
        x0, y0,
        wrapCyclesX: cycX,
        wrapCyclesY: cycY,
        size: (4.2 + rng() * 4.2) * depthSizeMult,
        opacity: (0.45 + rng() * 0.35) * depthAlphaMult,
        rgb: hexToRgb(pal[Math.floor(rng() * pal.length)]),
        phase, oscAmp: 16 + rng() * 22, oscCycles, rotCycles: 1,
        borderFade: true,
      });
    } else if (particleType === 'falling_leaves') {
      const cycY = calcCycles((0.065 + rng() * 0.06) * depthSpeedMult, 1);
      const cycX = speed >= 0.75 && effCycleSec >= 10 ? (rng() > 0.5 ? 1 : -1) : 0;
      particles.push({
        x0, y0,
        wrapCyclesX: cycX,
        wrapCyclesY: cycY,
        size: (4.8 + rng() * 4.8) * depthSizeMult,
        opacity: (0.5 + rng() * 0.32) * depthAlphaMult,
        rgb: hexToRgb(leafPalette[Math.floor(rng() * leafPalette.length)]),
        phase, oscAmp: 16 + rng() * 20, oscCycles, rotCycles: 1,
        borderFade: true,
      });
    } else if (particleType === 'dandelion_seeds') {
      const cycY = -calcCycles((0.05 + rng() * 0.05) * depthSpeedMult, 1);
      const cycX = speed >= 0.65 && effCycleSec >= 10 ? 1 : 0;
      particles.push({
        x0, y0,
        wrapCyclesX: cycX,
        wrapCyclesY: cycY,
        size: (5.5 + rng() * 5.0) * depthSizeMult,
        opacity: (0.42 + rng() * 0.36) * depthAlphaMult,
        rgb: hexToRgb('#f8fafc'),
        phase, oscAmp: 18 + rng() * 22, oscCycles, rotCycles: 0,
        borderFade: true,
      });
    } else if (particleType === 'floating_hearts') {
      const cycY = -calcCycles((0.065 + rng() * 0.055) * depthSpeedMult, 1);
      particles.push({
        x0, y0,
        wrapCyclesX: 0,
        wrapCyclesY: cycY,
        size: (5.5 + rng() * 5.5) * depthSizeMult,
        opacity: (0.35 + rng() * 0.38) * depthAlphaMult,
        rgb: hexToRgb(rng() > 0.4 ? '#fb7185' : '#f43f5e'),
        phase, oscAmp: 14 + rng() * 14, oscCycles, rotCycles: 0,
        borderFade: true,
      });
    } else if (particleType === 'floating_lanterns') {
      const cycY = -calcCycles((0.05 + rng() * 0.045) * depthSpeedMult, 1);
      particles.push({
        x0, y0,
        wrapCyclesX: 0,
        wrapCyclesY: cycY,
        size: (7.5 + rng() * 8.0) * depthSizeMult,
        opacity: (0.6 + rng() * 0.32) * depthAlphaMult,
        rgb: hexToRgb(rng() > 0.4 ? '#fbbf24' : '#fb923c'),
        phase, oscAmp: 10 + rng() * 14, oscCycles, rotCycles: 0,
        twinkle: true,
        borderFade: true,
      });
    } else if (particleType === 'fire_embers') {
      const cycY = -calcCycles((0.1 + rng() * 0.1) * depthSpeedMult, 1);
      particles.push({
        x0, y0,
        wrapCyclesX: 0,
        wrapCyclesY: cycY,
        size: (2.0 + rng() * 2.8) * depthSizeMult,
        opacity: (0.58 + rng() * 0.35) * depthAlphaMult,
        rgb: hexToRgb(rng() > 0.35 ? '#fbbf24' : '#f97316'),
        phase, oscAmp: 12 + rng() * 16, oscCycles: Math.max(1, oscCycles), rotCycles: 0,
        twinkle: true,
        borderFade: true,
      });
    } else if (particleType === 'matrix_rain') {
      const colX = Math.floor(rng() * Math.max(1, Math.floor(pW / 24))) * 24 + 8;
      const cycY = calcCycles((0.18 + rng() * 0.16) * depthSpeedMult, 1);
      particles.push({
        x0: colX, y0,
        wrapCyclesX: 0,
        wrapCyclesY: cycY,
        size: 1.65 * (depth < 0.35 ? 0.85 : 1),
        opacity: (0.38 + rng() * 0.42) * depthAlphaMult,
        rgb: hexToRgb('#4ade80'),
        glyphIdx: Math.floor(rng() * MATRIX_GLYPHS.length),
        phase, oscAmp: 0, oscCycles: 1, rotCycles: 0,
        borderFade: true,
      });
    } else if (particleType === 'cosmic_meteors' || particleType === 'neon_sparks') {
      const isNeon = particleType === 'neon_sparks';
      const cycX = -calcCycles((0.22 + rng() * 0.2) * depthSpeedMult, 1);
      const cycY = calcCycles((0.14 + rng() * 0.14) * depthSpeedMult, 1);
      particles.push({
        x0, y0,
        wrapCyclesX: cycX,
        wrapCyclesY: cycY,
        size: (isNeon ? 1.8 + rng() * 1.8 : 2.0 + rng() * 2.0) * depthSizeMult,
        opacity: (0.52 + rng() * 0.38) * depthAlphaMult,
        rgb: hexToRgb(isNeon ? neonPalette[Math.floor(rng() * neonPalette.length)] : '#bae6fd'),
        streakX: (cycX * spanX) / 56,
        streakY: (cycY * spanY) / 56,
        phase, oscAmp: 0, oscCycles: 1, rotCycles: 0,
        borderFade: true,
      });
    } else if (particleType === 'floating_bubbles') {
      const cycY = -calcCycles((0.06 + rng() * 0.055) * depthSpeedMult, 1);
      particles.push({
        x0, y0,
        wrapCyclesX: 0,
        wrapCyclesY: cycY,
        size: (5.5 + rng() * 11) * depthSizeMult,
        opacity: (0.22 + rng() * 0.26) * depthAlphaMult,
        rgb: hexToRgb(rng() > 0.5 ? '#a5f3fc' : '#e0f2fe'),
        phase, oscAmp: 12 + rng() * 14, oscCycles, rotCycles: 0,
        borderFade: true,
      });
    } else if (particleType === 'raindrops_glass') {
      const cycY = calcCycles((0.045 + rng() * 0.04) * depthSpeedMult, 1);
      particles.push({
        x0, y0,
        wrapCyclesX: 0,
        wrapCyclesY: cycY,
        size: (3.0 + rng() * 5.5) * depthSizeMult,
        opacity: (0.24 + rng() * 0.24) * depthAlphaMult,
        rgb: hexToRgb('#e0f2fe'),
        phase, oscAmp: 2.5 + rng() * 4, oscCycles: Math.max(1, oscCycles * 2), rotCycles: 0,
        borderFade: true,
      });
    } else if (particleType === 'mystic_fog') {
      const driftDir = rng() > 0.5 ? 1 : -1;
      particles.push({
        x0, y0,
        wrapCyclesX: effCycleSec >= 8 ? driftDir : 0,
        wrapCyclesY: 0,
        size: (68 + rng() * 75) * (0.75 + depth * 0.5),
        opacity: 0.065 + rng() * 0.06,
        rgb: hexToRgb(rng() > 0.5 ? '#cbd5e1' : '#94a3b8'),
        softGlow: true,
        twinkle: true,
        phase, oscAmp: 24 + rng() * 32, oscCycles: 1, rotCycles: 0,
        borderFade: false,
      });
    } else if (particleType === 'diamond_sparkles' || particleType === 'sunbeam_sparkles' || particleType === 'magic_fairy_dust') {
      const isSun = particleType === 'sunbeam_sparkles';
      const isFairy = particleType === 'magic_fairy_dust';
      const pal = isSun ? goldBrightPalette : isFairy ? fairyPalette : diamondPalette;
      const cycY = isSun || isFairy ? -calcCycles((0.055 + rng() * 0.05) * depthSpeedMult, 1) : 0;
      const cycX = isFairy && effCycleSec >= 8 ? (rng() > 0.5 ? 1 : -1) : 0;
      particles.push({
        x0, y0,
        wrapCyclesX: cycX,
        wrapCyclesY: cycY,
        size: (isSun ? 4.8 + rng() * 5.8 : 4.2 + rng() * 5.2) * depthSizeMult,
        opacity: Math.min(1.0, (0.72 + rng() * 0.28) * Math.max(0.68, depthAlphaMult * 1.25)),
        rgb: hexToRgb(pal[Math.floor(rng() * pal.length)]),
        isStar4: true,
        twinkle: true,
        fastTwinkle: !isSun,
        phase,
        oscAmp: (14 + rng() * 22) * depthSpeedMult,
        oscCycles: Math.max(1, oscCycles),
        rotCycles: 0,
        borderFade: cycY !== 0,
      });
    } else if (particleType === 'rainbow_glitter') {
      const cycY = calcCycles((0.055 + rng() * 0.06) * depthSpeedMult, 1);
      particles.push({
        x0, y0,
        wrapCyclesX: 0,
        wrapCyclesY: cycY,
        size: (3.2 + rng() * 4.2) * depthSizeMult,
        opacity: Math.min(1.0, (0.75 + rng() * 0.25) * Math.max(0.7, depthAlphaMult * 1.3)),
        rgb: hexToRgb(rainbowVividPalette[Math.floor(rng() * rainbowVividPalette.length)]),
        isStar4: rng() > 0.32,
        softGlow: true,
        twinkle: true,
        fastTwinkle: true,
        phase,
        oscAmp: 12 + rng() * 18,
        oscCycles: Math.max(1, oscCycles),
        rotCycles: 0,
        borderFade: true,
      });
    } else if (particleType === 'fireworks_burst' || particleType === 'electric_plasma') {
      const isPlasma = particleType === 'electric_plasma';
      const pal = isPlasma ? plasmaPalette : fireworkPalette;
      const dirAngle = rng() * Math.PI * 2;
      const spdMag = (isPlasma ? 0.24 : 0.18) + rng() * 0.2;
      const cycX = Math.round(Math.cos(dirAngle) * calcCycles(spdMag * depthSpeedMult, 1));
      const cycY = Math.round(Math.sin(dirAngle) * calcCycles(spdMag * depthSpeedMult, 1)) || (isPlasma ? 1 : -1);
      particles.push({
        x0, y0,
        wrapCyclesX: cycX,
        wrapCyclesY: cycY,
        size: (isPlasma ? 2.4 + rng() * 2.8 : 2.2 + rng() * 2.6) * depthSizeMult,
        opacity: Math.min(1.0, (0.78 + rng() * 0.22) * Math.max(0.7, depthAlphaMult * 1.3)),
        rgb: hexToRgb(pal[Math.floor(rng() * pal.length)]),
        streakX: (cycX * spanX) / (isPlasma ? 42 : 48),
        streakY: (cycY * spanY) / (isPlasma ? 42 : 48),
        isBrightStreak: true,
        twinkle: true,
        fastTwinkle: true,
        phase,
        oscAmp: isPlasma ? 8 + rng() * 10 : 0,
        oscCycles: Math.max(1, oscCycles),
        rotCycles: 0,
        borderFade: true,
      });
    } else if (particleType === 'neon_confetti') {
      const cycY = calcCycles((0.085 + rng() * 0.075) * depthSpeedMult, 1);
      const cycX = rng() > 0.6 ? (rng() > 0.5 ? 1 : -1) : 0;
      particles.push({
        x0, y0,
        wrapCyclesX: cycX,
        wrapCyclesY: cycY,
        size: (4.6 + rng() * 4.4) * depthSizeMult,
        opacity: Math.min(1.0, (0.82 + rng() * 0.18) * Math.max(0.72, depthAlphaMult * 1.25)),
        rgb: hexToRgb(confettiPalette[Math.floor(rng() * confettiPalette.length)]),
        phase,
        oscAmp: 16 + rng() * 22,
        oscCycles: Math.max(1, oscCycles),
        rotCycles: 2 + Math.floor(rng() * 3),
        borderFade: true,
      });
    } else if (particleType === 'crystal_prism') {
      const cycY = -calcCycles((0.055 + rng() * 0.055) * depthSpeedMult, 1);
      particles.push({
        x0, y0,
        wrapCyclesX: 0,
        wrapCyclesY: cycY,
        size: (5.5 + rng() * 6.0) * depthSizeMult,
        opacity: Math.min(1.0, (0.74 + rng() * 0.26) * Math.max(0.68, depthAlphaMult * 1.25)),
        rgb: hexToRgb(diamondPalette[Math.floor(rng() * diamondPalette.length)]),
        isCrystal: true,
        twinkle: true,
        phase,
        oscAmp: 14 + rng() * 18,
        oscCycles: Math.max(1, oscCycles),
        rotCycles: 0,
        borderFade: true,
      });
    } else if (particleType === 'cyber_hearts') {
      const cycY = -calcCycles((0.07 + rng() * 0.06) * depthSpeedMult, 1);
      const heartPal = ['#ff2e93', '#ff6ec7', '#ff4d6d', '#ffd166', '#f472b6'];
      particles.push({
        x0, y0,
        wrapCyclesX: 0,
        wrapCyclesY: cycY,
        size: (6.5 + rng() * 6.5) * depthSizeMult,
        opacity: Math.min(1.0, (0.76 + rng() * 0.24) * Math.max(0.7, depthAlphaMult * 1.25)),
        rgb: hexToRgb(heartPal[Math.floor(rng() * heartPal.length)]),
        isNeonHeart: true,
        twinkle: true,
        phase,
        oscAmp: 14 + rng() * 16,
        oscCycles: Math.max(1, oscCycles),
        rotCycles: 0,
        borderFade: true,
      });
    } else if (particleType === 'solar_flares') {
      const cycY = -calcCycles((0.045 + rng() * 0.04) * depthSpeedMult, 1);
      particles.push({
        x0, y0,
        wrapCyclesX: 0,
        wrapCyclesY: cycY,
        size: (16 + rng() * 26) * depthSizeMult,
        opacity: Math.min(0.88, (0.42 + rng() * 0.34) * Math.max(0.65, depthAlphaMult * 1.2)),
        rgb: hexToRgb(solarPalette[Math.floor(rng() * solarPalette.length)]),
        isBokehStyle: true,
        isSolarOrb: true,
        softGlow: true,
        twinkle: true,
        phase,
        oscAmp: 16 + rng() * 24,
        oscCycles: Math.max(1, oscCycles),
        rotCycles: 0,
        borderFade: true,
      });
    } else {
      // Atmospheric floating / glowing particles:
      // dust_stars, sparkle_stars, fireflies, dreamy_bokeh, golden_dust, aurora_orb, prism_bokeh, galaxy_nebula, butterfly_glow
      const isBokeh = particleType === 'dreamy_bokeh' || particleType === 'prism_bokeh';
      const isAurora = particleType === 'aurora_orb';
      const isFirefly = particleType === 'fireflies' || particleType === 'butterfly_glow';
      const isSparkle = particleType === 'sparkle_stars' || particleType === 'galaxy_nebula';
      const isGoldDust = particleType === 'golden_dust';

      let color = '#f8fafc';
      if (particleType === 'prism_bokeh') color = prismPalette[Math.floor(rng() * prismPalette.length)];
      else if (particleType === 'dreamy_bokeh') color = rng() > 0.5 ? '#bae6fd' : '#fbcfe8';
      else if (isAurora) color = auroraPalette[Math.floor(rng() * auroraPalette.length)];
      else if (particleType === 'galaxy_nebula') color = rng() > 0.45 ? '#c4b5fd' : '#7dd3fc';
      else if (particleType === 'fireflies') color = rng() > 0.35 ? '#bef264' : '#fde047';
      else if (particleType === 'butterfly_glow') color = rng() > 0.5 ? '#f9a8d4' : '#93c5fd';
      else if (particleType === 'sparkle_stars') color = rng() > 0.4 ? '#fef08a' : '#ffffff';
      else if (isGoldDust) color = rng() > 0.35 ? '#fde68a' : '#fcd34d';

      const allowGentleDrift = effCycleSec >= 10 && speed >= 0.8 && rng() > 0.72;
      const cycX = allowGentleDrift ? (rng() > 0.5 ? 1 : -1) : 0;
      const cycY = allowGentleDrift && rng() > 0.5 ? -1 : 0;
      const floatSpeedMult = 0.42 + 0.58 * speed;

      particles.push({
        x0, y0,
        wrapCyclesX: cycX,
        wrapCyclesY: cycY,
        size: isAurora
          ? (20 + rng() * 28) * depthSizeMult
          : isBokeh
          ? (15 + rng() * 24) * depthSizeMult
          : (2.0 + rng() * 3.4) * depthSizeMult,
        opacity: (isBokeh || isAurora ? 0.24 + rng() * 0.26 : 0.44 + rng() * 0.48) * Math.max(0.55, depthAlphaMult * 1.15),
        rgb: hexToRgb(color),
        isBokehStyle: isBokeh || isAurora,
        softGlow: true,
        twinkle: isSparkle || isFirefly || isAurora || isGoldDust || rng() > 0.45,
        phase,
        oscAmp: (18 + rng() * 28) * floatSpeedMult * depthSpeedMult,
        oscCycles: Math.max(1, Math.round((effCycleSec / 8) * (0.65 + 0.35 * speed))),
        rotCycles: 0,
        borderFade: cycY !== 0,
      });
    }
  }

  // Scale particle dimensions cleanly to 854px canvas & pre-bake luminous sparse sprites
  const isGlowType = isAdditiveParticleType(particleType);
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (dimScale < 0.99) {
      p.size = Math.max(0.7, p.size * dimScale);
      if (p.streakX) p.streakX *= dimScale;
      if (p.streakY) p.streakY *= dimScale;
      if (p.oscAmp) p.oscAmp *= dimScale;
    }
    const [r, g, b] = p.rgb;
    if (particleType === 'rain') {
      const hx = Math.max(Math.abs(p.streakX || 0), p.size) + 4;
      const hy = Math.max(Math.abs(p.streakY || 0), p.size) + 4;
      p.sprite = bakeSparseSprite(hx, hy, (tmp, sw, sh, cx, cy) => {
        drawStreakLine(tmp, sw, sh, cx, cy, cx + p.streakX, cy + p.streakY, p.size, r, g, b, 1.0, false);
      });
    } else if (particleType === 'cosmic_meteors' || particleType === 'neon_sparks' || p.isBrightStreak) {
      const hx = Math.max(Math.abs(p.streakX || 0), p.size * 2.4) + 6;
      const hy = Math.max(Math.abs(p.streakY || 0), p.size * 2.4) + 6;
      p.sprite = bakeSparseSprite(hx, hy, (tmp, sw, sh, cx, cy) => {
        drawStreakLine(tmp, sw, sh, cx, cy, cx + p.streakX, cy + p.streakY, p.size, r, g, b, 1.0, true);
      });
    } else if (p.isStar4) {
      const span = p.size * 2.3 + 5;
      p.sprite = bakeSparseSprite(span, span, (tmp, sw, sh, cx, cy) => {
        drawFourPointStar(tmp, sw, sh, cx, cy, p.size, r, g, b, 1.0);
      });
    } else if (p.isCrystal) {
      const span = p.size * 1.65 + 5;
      p.sprite = bakeSparseSprite(span, span, (tmp, sw, sh, cx, cy) => {
        drawDiamondCrystal(tmp, sw, sh, cx, cy, p.size, r, g, b, 1.0);
      });
    } else if (particleType === 'floating_hearts' || p.isNeonHeart) {
      const span = p.size * (p.isNeonHeart ? 2.2 : 1.6) + 5;
      p.sprite = bakeSparseSprite(span, span, (tmp, sw, sh, cx, cy) => {
        drawDisc(tmp, sw, sh, cx, cy, p.size * (p.isNeonHeart ? 1.85 : 1.3), r, g, b, p.isNeonHeart ? 0.5 : 0.2, true, 2.2);
        drawHeart(tmp, sw, sh, cx, cy, p.size, r, g, b, 1.0);
        if (p.isNeonHeart) {
          drawHeart(tmp, sw, sh, cx, cy, p.size * 0.55, 255, 240, 250, 0.85);
        }
      });
    } else if (particleType === 'floating_bubbles' || particleType === 'raindrops_glass') {
      const span = p.size + 5;
      p.sprite = bakeSparseSprite(span, span, (tmp, sw, sh, cx, cy) => {
        drawRing(tmp, sw, sh, cx, cy, p.size, particleType === 'raindrops_glass' ? 1.1 : 1.5, r, g, b, 1.0);
      });
    } else if (particleType === 'floating_lanterns') {
      const span = p.size * 2.6 + 6;
      p.sprite = bakeSparseSprite(span, span, (tmp, sw, sh, cx, cy) => {
        drawLantern(tmp, sw, sh, cx, cy, p.size, r, g, b, 1.0);
      });
    } else if (particleType === 'dandelion_seeds') {
      const span = p.size * 1.4 + 4;
      p.sprite = bakeSparseSprite(span, span, (tmp, sw, sh, cx, cy) => {
        drawDandelionSeed(tmp, sw, sh, cx, cy, p.size, r, g, b, 1.0);
      });
    } else if (particleType === 'fire_embers') {
      const span = p.size * 2.8 + 5;
      p.sprite = bakeSparseSprite(span, span, (tmp, sw, sh, cx, cy) => {
        drawDisc(tmp, sw, sh, cx, cy, p.size * 2.6, r, g, b, 0.44, true, 2.2);
        drawDisc(tmp, sw, sh, cx, cy, p.size * 0.95, 255, 245, 200, 0.98, true, 0.8);
      });
    } else if (p.isBokehStyle) {
      const span = p.size + 6;
      p.sprite = bakeSparseSprite(span, span, (tmp, sw, sh, cx, cy) => {
        drawBokehDisc(tmp, sw, sh, cx, cy, p.size, Math.min(255, r + 28), Math.min(255, g + 28), Math.min(255, b + 28), 1.0);
        if (p.isSolarOrb) {
          drawDisc(tmp, sw, sh, cx, cy, p.size * 0.45, 255, 252, 220, 0.72, true, 2.0);
        }
      });
    } else if (
      particleType !== 'sakura_petals' &&
      particleType !== 'falling_leaves' &&
      particleType !== 'lavender_petals' &&
      particleType !== 'matrix_rain' &&
      particleType !== 'neon_confetti'
    ) {
      const haloMult = p.softGlow ? 2.1 : 1.4;
      const span = p.size * haloMult + 5;
      p.sprite = bakeSparseSprite(span, span, (tmp, sw, sh, cx, cy) => {
        if (p.softGlow) {
          drawDisc(tmp, sw, sh, cx, cy, p.size * 1.9, r, g, b, isGlowType ? 0.48 : 0.32, true, 2.0);
        }
        const cr = isGlowType ? Math.min(255, r + 42) : r;
        const cg = isGlowType ? Math.min(255, g + 42) : g;
        const cb = isGlowType ? Math.min(255, b + 42) : b;
        drawDisc(tmp, sw, sh, cx, cy, p.size, cr, cg, cb, 1.0, Boolean(p.softGlow), 1.4);
      });
    }
  }

  const useQtrle = hasQtrleEncoder(ffmpegBin);
  const encoderArgs = useQtrle
    ? ['-c:v', 'qtrle', '-pix_fmt', 'argb']
    : ['-c:v', 'png', '-compression_level', '1', '-pix_fmt', 'rgba'];

  return new Promise((resolve, reject) => {
    const ff = spawn(
      ffmpegBin,
      [
        '-y',
        '-f', 'rawvideo',
        '-pix_fmt', 'rgba',
        '-s', `${pW}x${pH}`,
        '-r', String(safeFps),
        '-i', 'pipe:0',
        ...encoderArgs,
        outMovPath,
      ],
      { windowsHide: true }
    );

    let stderrMsg = '';
    ff.stderr.on('data', (d) => {
      stderrMsg += d.toString();
      if (stderrMsg.length > 1500) stderrMsg = stderrMsg.slice(-1500);
    });

    ff.on('error', (err) => reject(err));
    ff.on('close', (code) => {
      if (code === 0) resolve({ outMovPath, width: pW, height: pH, fps: safeFps, cycleSec: safeCycleSec });
      else reject(new Error(`Particle generator FFmpeg exit ${code}: ${stderrMsg}`));
    });

    const frameBuf = Buffer.alloc(pW * pH * 4);

    (async () => {
      try {
        for (let f = 0; f < totalFrames; f++) {
          frameBuf.fill(0);
          const u = f / totalFrames; // [0, 1) periodic phase

          for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            const sway = p.oscAmp ? Math.sin(u * Math.PI * 2 * p.oscCycles + p.phase) * p.oscAmp : 0;
            const swayY =
              particleType === 'dreamy_bokeh' ||
              particleType === 'prism_bokeh' ||
              particleType === 'aurora_orb' ||
              particleType === 'fireflies' ||
              particleType === 'butterfly_glow' ||
              particleType === 'dust_stars' ||
              particleType === 'sparkle_stars' ||
              particleType === 'golden_dust' ||
              particleType === 'galaxy_nebula' ||
              particleType === 'mystic_fog' ||
              particleType === 'diamond_sparkles' ||
              particleType === 'solar_flares'
                ? Math.cos(u * Math.PI * 2 * p.oscCycles + p.phase * 1.3) * (p.oscAmp * 0.72)
                : 0;

            const px = wrapCoord(p.x0 + u * p.wrapCyclesX * spanX + sway, pW);
            const py = wrapCoord(p.y0 + u * p.wrapCyclesY * spanY + swayY, pH);
            const angle = p.phase + u * Math.PI * 2 * (p.rotCycles || 0);
            let alpha = p.opacity;
            if (p.twinkle) {
              const twFreq = p.fastTwinkle ? Math.max(4, p.oscCycles * 3) : Math.max(2, p.oscCycles);
              alpha *= p.fastTwinkle
                ? 0.28 + 0.72 * Math.pow(0.5 + 0.5 * Math.sin(u * Math.PI * 2 * twFreq + p.phase), 1.6)
                : 0.38 + 0.62 * (0.5 + 0.5 * Math.sin(u * Math.PI * 2 * twFreq + p.phase));
            }
            if (p.borderFade) {
              alpha *= smoothBorderFade(py, pH);
            }
            const [r, g, b] = p.rgb;

            if (p.sprite) {
              blitSparseSprite(frameBuf, pW, pH, p.sprite, px, py, alpha);
            } else if (particleType === 'neon_confetti') {
              drawConfettiRect(frameBuf, pW, pH, px, py, p.size * 0.85, p.size * 0.48, angle, r, g, b, alpha);
            } else if (particleType === 'sakura_petals' || particleType === 'lavender_petals') {
              drawRotatedEllipse(frameBuf, pW, pH, px, py, p.size, p.size * 0.54, angle, r, g, b, alpha, 0.5);
            } else if (particleType === 'falling_leaves') {
              drawRotatedEllipse(frameBuf, pW, pH, px, py, p.size, p.size * 0.45, angle, r, g, b, alpha, 0.45);
            } else if (particleType === 'matrix_rain') {
              const gIdx = (p.glyphIdx + Math.floor(u * 4)) % MATRIX_GLYPHS.length;
              drawMatrixGlyph(frameBuf, pW, pH, px, py - 22, gIdx + 1, p.size, r, g, b, alpha * 0.28);
              drawMatrixGlyph(frameBuf, pW, pH, px, py - 11, gIdx + 2, p.size, r, g, b, alpha * 0.55);
              drawMatrixGlyph(frameBuf, pW, pH, px, py, gIdx, p.size, 205, 255, 220, alpha);
            }
          }

          if (!ff.stdin.write(frameBuf)) {
            await new Promise((resDrain) => ff.stdin.once('drain', resDrain));
          }
        }
        ff.stdin.end();
      } catch (err) {
        try { ff.kill(); } catch {}
        reject(err);
      }
    })();
  });
}

module.exports = {
  generateSeamlessParticleMov,
  isAdditiveParticleType,
};
