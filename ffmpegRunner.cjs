const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const zlib = require('zlib');
const { spawn, execFileSync, exec, execFile } = require('child_process');
const { generateSeamlessParticleMov, isAdditiveParticleType } = require('./particleGenerator.cjs');
const { generateSeamlessSpectrumMov, computeLayoutDimensions } = require('./spectrumGenerator.cjs');

const jobs = new Map();
const injectedAudioFiles = new Map();
const previewProxyCache = new Map();
const previewProxyById = new Map();
const previewProxyInflight = new Map();
const directPreviewSources = new Map();
const activeDirectStreamProcs = new Map();
const virtualMediaBridges = new Map();
let localServerPort = Number(process.env.PORT) || 3000;
let cachedFfmpegPath = null;
let cachedFfmpegVersion = null;
let cachedFfprobePath = null;
const cachedWorkingHwEncoder = { h264: undefined, hevc: undefined };
const cachedFastAacEncoder = new Map();
const cachedVignettePngs = new Map();
let cachedSupportsAss;
let cachedNvencModernPreset;
let cachedQsvIcqSupport;
let cachedVideoToolboxQSupport = {};
let cachedSupportsFpsMode;

function supportsFpsModeOption(ffmpegBin) {
  if (cachedSupportsFpsMode !== undefined) return cachedSupportsFpsMode;
  cachedSupportsFpsMode = true;
  if (!ffmpegBin) return true;
  try {
    const out = execFileSync(ffmpegBin, ['-hide_banner', '-h', 'long'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 3000,
      maxBuffer: 4 * 1024 * 1024,
    });
    if (/(?:^|\s)-fps_mode\b/m.test(out || '')) {
      cachedSupportsFpsMode = true;
    } else if (/(?:^|\s)-vsync\b/m.test(out || '')) {
      cachedSupportsFpsMode = false;
    }
  } catch {}
  return cachedSupportsFpsMode;
}

function supportsQsvIcq(ffmpegBin, encName) {
  if (cachedQsvIcqSupport !== undefined) return cachedQsvIcqSupport;
  cachedQsvIcqSupport = false;
  if (!ffmpegBin || !encName) return false;
  try {
    execFileSync(
      ffmpegBin,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=640x360:d=0.1:r=25',
        '-frames:v',
        '2',
        '-pix_fmt',
        'nv12',
        '-c:v',
        encName,
        '-preset',
        'veryfast',
        '-look_ahead',
        '0',
        '-bf',
        '0',
        '-global_quality',
        '26',
        '-f',
        'null',
        '-',
      ],
      { stdio: 'ignore', windowsHide: true, timeout: 3500 }
    );
    cachedQsvIcqSupport = true;
  } catch {
    cachedQsvIcqSupport = false;
  }
  return cachedQsvIcqSupport;
}

function supportsModernNvencPreset(ffmpegBin, encName) {
  if (cachedNvencModernPreset !== undefined) return cachedNvencModernPreset;
  cachedNvencModernPreset = false;
  if (!ffmpegBin || !encName) return false;
  try {
    execFileSync(
      ffmpegBin,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=640x360:d=0.1:r=25',
        '-frames:v',
        '2',
        '-pix_fmt',
        'yuv420p',
        '-c:v',
        encName,
        '-preset',
        'p2',
        '-f',
        'null',
        '-',
      ],
      { stdio: 'ignore', windowsHide: true, timeout: 3500 }
    );
    cachedNvencModernPreset = true;
  } catch {
    cachedNvencModernPreset = false;
  }
  return cachedNvencModernPreset;
}

function supportsVideoToolboxQ(ffmpegBin, encName) {
  if (!ffmpegBin || !encName) return false;
  const key = `${ffmpegBin}|${encName}`;
  if (cachedVideoToolboxQSupport[key] !== undefined) return cachedVideoToolboxQSupport[key];
  let supported = false;
  try {
    execFileSync(
      ffmpegBin,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=256x256:d=0.1:r=25',
        '-frames:v',
        '2',
        '-pix_fmt',
        'yuv420p',
        '-c:v',
        encName,
        '-q:v',
        '78',
        '-f',
        'null',
        '-',
      ],
      { stdio: 'ignore', windowsHide: true, timeout: 3500 }
    );
    supported = true;
  } catch {
    supported = false;
  }
  cachedVideoToolboxQSupport[key] = supported;
  return supported;
}

function supportsAssFilter(ffmpegBin) {
  if (cachedSupportsAss !== undefined) return cachedSupportsAss;
  cachedSupportsAss = false;
  if (!ffmpegBin) return false;
  try {
    const out = execFileSync(ffmpegBin, ['-hide_banner', '-filters'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 2500,
    });
    cachedSupportsAss = /\bass\s+V->V\b/.test(out || '');
  } catch {}
  return cachedSupportsAss;
}

function detectWorkingHwEncoder(ffmpegBin, useHevc = false) {
  const family = useHevc ? 'hevc' : 'h264';
  if (cachedWorkingHwEncoder[family] !== undefined) return cachedWorkingHwEncoder[family];
  cachedWorkingHwEncoder[family] = null;
  if (!ffmpegBin) return null;
  try {
    const encOut = execFileSync(ffmpegBin, ['-hide_banner', '-encoders'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 4000,
    });
    const priority = useHevc
      ? process.platform === 'darwin'
        ? ['hevc_videotoolbox']
        : ['hevc_nvenc', 'hevc_qsv', 'hevc_amf']
      : process.platform === 'darwin'
        ? ['h264_videotoolbox']
        : ['h264_nvenc', 'h264_qsv', 'h264_amf'];
    for (const enc of priority) {
      if (!encOut.includes(enc)) continue;
      try {
        const testArgs = [
          '-hide_banner',
          '-loglevel',
          'error',
          '-f',
          'lavfi',
          '-i',
          'color=c=black:s=256x256:d=0.1:r=25',
          '-frames:v',
          '2',
          '-pix_fmt',
          enc.endsWith('_qsv') ? 'nv12' : 'yuv420p',
          '-c:v',
          enc,
        ];
        if (enc.endsWith('_qsv')) {
          testArgs.push('-preset', 'veryfast', '-look_ahead', '0', '-bf', '0', '-b:v', '2M');
        }
        testArgs.push('-f', 'null', '-');
        execFileSync(ffmpegBin, testArgs, { stdio: 'ignore', windowsHide: true, timeout: 3500 });
        if (enc.endsWith('_nvenc')) {
          supportsModernNvencPreset(ffmpegBin, enc);
        } else if (enc.endsWith('_qsv')) {
          supportsQsvIcq(ffmpegBin, enc);
        } else if (enc.endsWith('_videotoolbox')) {
          supportsVideoToolboxQ(ffmpegBin, enc);
        }
        cachedWorkingHwEncoder[family] = enc;
        return enc;
      } catch {}
    }
  } catch {}
  return null;
}

function parseAudioBitrateKbps(bitrateStr, fallbackKbps = 320) {
  const m = String(bitrateStr || '').trim().match(/^(\d+(?:\.\d+)?)\s*([km])?$/i);
  if (!m) return fallbackKbps;
  const val = parseFloat(m[1]);
  if (!Number.isFinite(val) || val <= 0) return fallbackKbps;
  const unit = (m[2] || 'k').toLowerCase();
  return Math.round(unit === 'm' ? val * 1000 : val);
}

function detectFastAacEncoder(ffmpegBin, bitrateKbps = 320, sampleRate = 48000) {
  if (!ffmpegBin) return 'aac';
  const tier = bitrateKbps <= 192 ? 'le192' : 'gt192';
  const cacheKey = `${ffmpegBin}|${tier}|${sampleRate}`;
  if (cachedFastAacEncoder.has(cacheKey)) return cachedFastAacEncoder.get(cacheKey);
  let chosen = 'aac';
  try {
    const candidates =
      process.platform === 'darwin'
        ? ['aac_at']
        : process.platform === 'win32' && bitrateKbps <= 192
        ? ['aac_mf']
        : [];
    if (candidates.length > 0) {
      const encOut = execFileSync(ffmpegBin, ['-hide_banner', '-encoders'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 3000,
      });
      for (const enc of candidates) {
        if (!encOut.includes(enc)) continue;
        try {
          execFileSync(
            ffmpegBin,
            [
              '-hide_banner',
              '-loglevel',
              'error',
              '-f',
              'lavfi',
              '-i',
              `anullsrc=r=${sampleRate}:cl=stereo`,
              '-t',
              '0.1',
              '-c:a',
              enc,
              '-b:a',
              `${bitrateKbps}k`,
              '-ac',
              '2',
              '-ar',
              String(sampleRate),
              '-f',
              'null',
              '-',
            ],
            { stdio: 'ignore', windowsHide: true, timeout: 3000 }
          );
          chosen = enc;
          break;
        } catch {}
      }
    }
  } catch {}
  cachedFastAacEncoder.set(cacheKey, chosen);
  return chosen;
}

function buildFastAacArgs(ffmpegBin, bitrateStr = '320k', sampleRateStr = '48000') {
  const brKbps = parseAudioBitrateKbps(bitrateStr, 320);
  const safeBr = `${brKbps}k`;
  const safeSr = Number(sampleRateStr) === 44100 ? '44100' : '48000';
  const enc = detectFastAacEncoder(ffmpegBin, brKbps, Number(safeSr));
  if (enc === 'aac') {
    return ['-c:a', 'aac', '-aac_coder', 'fast', '-b:a', safeBr, '-ac', '2', '-ar', safeSr];
  }
  return ['-c:a', enc, '-b:a', safeBr, '-ac', '2', '-ar', safeSr];
}

let _crc32Table = null;
function crc32Buffer(buf) {
  if (!_crc32Table) {
    _crc32Table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      _crc32Table[i] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = _crc32Table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makePngChunk(typeStr, dataBuf) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(dataBuf.length, 0);
  const typeBuf = Buffer.from(typeStr, 'ascii');
  const crcInput = Buffer.concat([typeBuf, dataBuf]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32Buffer(crcInput), 0);
  return Buffer.concat([len, typeBuf, dataBuf, crcBuf]);
}

function writeStaticVignettePng(targetW, targetH) {
  try {
    const vw = Math.max(64, Math.round(targetW / 4 / 2) * 2);
    const vh = Math.max(64, Math.round(targetH / 4 / 2) * 2);
    const cacheKey = `${vw}x${vh}`;
    const existing = cachedVignettePngs.get(cacheKey);
    if (existing && fs.existsSync(existing)) return existing;
    const outPath = path.join(os.tmpdir(), `loopizz_vignette_${vw}x${vh}.png`);
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 100) {
      cachedVignettePngs.set(cacheKey, outPath);
      return outPath;
    }
    const stride = vw * 4 + 1;
    const raw = Buffer.alloc(stride * vh);
    const cx = (vw - 1) / 2;
    const cy = (vh - 1) / 2;
    const dMax = Math.hypot(cx, cy) || 1;
    const angle = Math.PI / 4;
    for (let y = 0; y < vh; y++) {
      const rowStart = y * stride;
      raw[rowStart] = 0; // PNG filter type: None
      const dy = y - cy;
      for (let x = 0; x < vw; x++) {
        const dx = x - cx;
        const d = Math.min(1, Math.hypot(dx, dy) / dMax);
        const c = Math.cos(d * angle);
        const keep = c * c * c * c;
        const alpha = Math.max(0, Math.min(255, Math.round((1 - keep) * 255)));
        const off = rowStart + 1 + x * 4;
        raw[off] = 0;
        raw[off + 1] = 0;
        raw[off + 2] = 0;
        raw[off + 3] = alpha;
      }
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(vw, 0);
    ihdr.writeUInt32BE(vh, 4);
    ihdr[8] = 8; // 8-bit
    ihdr[9] = 6; // RGBA
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;
    const idatData = zlib.deflateSync(raw, { level: 6 });
    const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const pngBuf = Buffer.concat([
      sig,
      makePngChunk('IHDR', ihdr),
      makePngChunk('IDAT', idatData),
      makePngChunk('IEND', Buffer.alloc(0)),
    ]);
    fs.writeFileSync(outPath, pngBuf);
    cachedVignettePngs.set(cacheKey, outPath);
    return outPath;
  } catch {
    return null;
  }
}

function buildBalancedAcrossfadeChain(tags, durs, crossfadeDur, prefix, filterParts) {
  if (!tags || tags.length === 0) return { tag: '', dur: 0 };
  if (tags.length === 1) return { tag: tags[0], dur: durs[0] || 0 };
  let level = tags.map((t, i) => {
    const d = Math.max(0.1, Number(durs[i] || 0));
    return { tag: t, dur: d, headDur: d, tailDur: d };
  });
  let stepCounter = 0;
  while (level.length > 1) {
    const nextLevel = [];
    for (let i = 0; i < level.length; i += 2) {
      if (i + 1 >= level.length) {
        nextLevel.push(level[i]);
        continue;
      }
      const left = level[i];
      const right = level[i + 1];
      const segFade = Math.min(crossfadeDur, left.tailDur * 0.4, right.headDur * 0.4, left.dur * 0.4, right.dur * 0.4);
      stepCounter++;
      const stepTag = `${prefix}_${stepCounter}`;
      if (segFade >= 0.15) {
        filterParts.push(`${left.tag}${right.tag}acrossfade=d=${segFade.toFixed(3)}:c1=tri:c2=tri[${stepTag}]`);
        nextLevel.push({
          tag: `[${stepTag}]`,
          dur: left.dur + right.dur - segFade,
          headDur: left.headDur,
          tailDur: right.tailDur,
        });
      } else {
        filterParts.push(`${left.tag}${right.tag}concat=n=2:v=0:a=1[${stepTag}]`);
        nextLevel.push({
          tag: `[${stepTag}]`,
          dur: left.dur + right.dur,
          headDur: left.headDur,
          tailDur: right.tailDur,
        });
      }
    }
    level = nextLevel;
  }
  return { tag: level[0].tag, dur: level[0].dur };
}

function collectWindowsFfmpegCandidates(exeName) {
  const found = [];
  const seen = new Set();
  const addCandidate = (p) => {
    if (!p) return;
    const norm = path.normalize(p);
    const key = norm.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    found.push(norm);
  };

  const localAppData = process.env.LOCALAPPDATA || '';
  const programData = process.env.PROGRAMDATA || 'C:\\ProgramData';

  // Common direct & bin paths (covers C:\FFmpeg\FFmpeg.exe, C:\ffmpeg\bin\ffmpeg.exe, Chocolatey, WinGet, Scoop)
  [
    `C:\\FFmpeg\\${exeName}`,
    `C:\\FFmpeg\\bin\\${exeName}`,
    `C:\\ffmpeg\\${exeName}`,
    `C:\\ffmpeg\\bin\\${exeName}`,
    `C:\\Program Files\\ffmpeg\\${exeName}`,
    `C:\\Program Files\\ffmpeg\\bin\\${exeName}`,
    `C:\\Program Files (x86)\\ffmpeg\\${exeName}`,
    `C:\\Program Files (x86)\\ffmpeg\\bin\\${exeName}`,
    `C:\\Tools\\ffmpeg\\${exeName}`,
    `C:\\Tools\\ffmpeg\\bin\\${exeName}`,
    path.join(programData, 'chocolatey', 'bin', exeName),
    path.join(localAppData, 'Microsoft', 'WinGet', 'Links', exeName),
    path.join(os.homedir(), 'scoop', 'shims', exeName),
  ].forEach(addCandidate);

  // Shallow scan of C:\ directories whose name contains "ffmpeg" (e.g. C:\FFmpeg, C:\ffmpeg-7.1-essentials_build)
  try {
    const rootEntries = fs.readdirSync('C:\\', { withFileTypes: true });
    for (const entry of rootEntries) {
      if (!entry.isDirectory() || !entry.name.toLowerCase().includes('ffmpeg')) continue;
      const baseDir = path.join('C:\\', entry.name);
      const directPaths = [
        path.join(baseDir, exeName),
        path.join(baseDir, 'bin', exeName),
      ];
      for (const dp of directPaths) {
        if (fs.existsSync(dp)) addCandidate(dp);
      }
      try {
        const subEntries = fs.readdirSync(baseDir, { withFileTypes: true });
        for (const sub of subEntries) {
          if (!sub.isDirectory()) continue;
          const subPath1 = path.join(baseDir, sub.name, exeName);
          const subPath2 = path.join(baseDir, sub.name, 'bin', exeName);
          if (fs.existsSync(subPath1)) addCandidate(subPath1);
          if (fs.existsSync(subPath2)) addCandidate(subPath2);
        }
      } catch {}
    }
  } catch {}

  // WinGet Packages directory scan
  try {
    const wingetPkgDir = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
    if (fs.existsSync(wingetPkgDir)) {
      const dirs = fs.readdirSync(wingetPkgDir);
      for (const d of dirs) {
        if (d.toLowerCase().includes('ffmpeg')) {
          const full = path.join(wingetPkgDir, d);
          const subDirs = fs.readdirSync(full);
          for (const sub of subDirs) {
            const exePath = path.join(full, sub, 'bin', exeName);
            if (fs.existsSync(exePath)) found.unshift(exePath);
          }
        }
      }
    }
  } catch {}

  return found;
}

function normalizeUnpackedAsarPath(binPath) {
  if (!binPath || typeof binPath !== 'string') return '';
  const unpacked = binPath.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1');
  if (unpacked !== binPath && fs.existsSync(unpacked)) {
    return unpacked;
  }
  return binPath;
}

function collectBundledBinaryCandidates(toolName) {
  const exeName = process.platform === 'win32' ? `${toolName}.exe` : toolName;
  const results = [];
  const seen = new Set();
  const pushIfExists = (p) => {
    if (!p || typeof p !== 'string') return;
    const normalized = path.normalize(normalizeUnpackedAsarPath(p));
    const key = normalized.toLowerCase();
    if (seen.has(key)) return;
    try {
      if (fs.existsSync(normalized) && fs.statSync(normalized).isFile()) {
        // On Linux/macOS ensure unpacked bundled binaries have execute bit
        if (process.platform !== 'win32') {
          try {
            fs.accessSync(normalized, fs.constants.X_OK);
          } catch {
            try { fs.chmodSync(normalized, 0o755); } catch {}
          }
        }
        seen.add(key);
        results.push(normalized);
      }
    } catch {}
  };

  // 1. Optional custom override bundled via extraResources (resources/ffmpeg/ffmpeg.exe)
  if (process.resourcesPath) {
    pushIfExists(path.join(process.resourcesPath, 'ffmpeg', exeName));
    pushIfExists(path.join(process.resourcesPath, 'ffmpeg', 'bin', exeName));
    if (toolName === 'ffmpeg') {
      pushIfExists(path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'ffmpeg-static', exeName));
    } else if (toolName === 'ffprobe') {
      pushIfExists(
        path.join(
          process.resourcesPath,
          'app.asar.unpacked',
          'node_modules',
          'ffprobe-static',
          'bin',
          process.platform,
          process.arch,
          exeName
        )
      );
    }
  }

  // 2. Portable .exe & executable sibling directories (Windows portable builds / unzipped folders)
  const portableDirs = [
    process.env.PORTABLE_EXECUTABLE_DIR,
    process.execPath ? path.dirname(process.execPath) : '',
    process.cwd(),
  ].filter(Boolean);
  for (const baseDir of portableDirs) {
    pushIfExists(path.join(baseDir, 'resources', 'ffmpeg', exeName));
    pushIfExists(path.join(baseDir, 'ffmpeg', exeName));
    pushIfExists(path.join(baseDir, 'bin', 'ffmpeg', exeName));
    pushIfExists(path.join(baseDir, 'bin', 'ffmpeg', 'bin', exeName));
    if (toolName === 'ffmpeg') {
      pushIfExists(path.join(baseDir, 'node_modules', 'ffmpeg-static', exeName));
    } else if (toolName === 'ffprobe') {
      pushIfExists(path.join(baseDir, 'node_modules', 'ffprobe-static', 'bin', process.platform, process.arch, exeName));
    }
  }

  // 3. Local project bin/ffmpeg override (dev or portable folder)
  pushIfExists(path.join(__dirname, 'bin', 'ffmpeg', exeName));
  pushIfExists(path.join(__dirname, 'bin', 'ffmpeg', 'bin', exeName));

  // 4. Automatic bundled static binaries (ffmpeg-static / ffprobe-static, unpacked from app.asar in .exe)
  try {
    if (toolName === 'ffmpeg') {
      const staticPath = require('ffmpeg-static');
      if (typeof staticPath === 'string') {
        pushIfExists(staticPath);
      }
    } else if (toolName === 'ffprobe') {
      const staticPkg = require('ffprobe-static');
      const staticPath = typeof staticPkg === 'string' ? staticPkg : staticPkg?.path;
      if (typeof staticPath === 'string') {
        pushIfExists(staticPath);
      }
    }
  } catch {}

  return results;
}

function probeBinaryVersion(bin, keyword, timeoutMs = 12000) {
  try {
    const out = execFileSync(bin, ['-version'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: timeoutMs,
    });
    if (out && out.toLowerCase().includes(keyword)) {
      return { ok: true, firstLine: out.split('\n')[0].trim() };
    }
  } catch (err) {
    return { ok: false, timedOut: err?.code === 'ETIMEDOUT' || Boolean(err?.killed), error: err?.message || '' };
  }
  return { ok: false, timedOut: false, error: '' };
}

function resolveFfmpegBinary() {
  if (cachedFfmpegPath) {
    if (cachedFfmpegPath === 'ffmpeg' || fs.existsSync(cachedFfmpegPath)) {
      return cachedFfmpegPath;
    }
    cachedFfmpegPath = null;
    cachedFfmpegVersion = null;
  }

  const bundledCandidates = collectBundledBinaryCandidates('ffmpeg');
  const bundledSet = new Set(bundledCandidates.map((p) => p.toLowerCase()));
  const candidates = [];
  const seen = new Set();
  const addCandidate = (bin) => {
    if (!bin || typeof bin !== 'string') return;
    const key = bin.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(bin);
  };

  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) {
    addCandidate(process.env.FFMPEG_PATH);
  }

  // Prefer bundled FFmpeg inside portable.exe / setup.exe so users never need manual FFmpeg installation
  for (const b of bundledCandidates) addCandidate(b);

  // Fallback to system PATH and common OS installation directories
  addCandidate('ffmpeg');

  if (process.platform === 'win32') {
    for (const w of collectWindowsFfmpegCandidates('ffmpeg.exe')) addCandidate(w);
  } else {
    for (const u of ['/usr/local/bin/ffmpeg', '/opt/homebrew/bin/ffmpeg', '/usr/bin/ffmpeg']) addCandidate(u);
  }

  let timedOutBundledFallback = null;
  for (const bin of candidates) {
    const isBundled = bundledSet.has(bin.toLowerCase());
    // Bundled static binaries (~100MB) can take 4-10s on first Windows Defender scan after boot
    let probe = probeBinaryVersion(bin, 'ffmpeg', isBundled ? 12000 : 8000);
    if (!probe.ok && isBundled && probe.timedOut) {
      // Retry once with extra headroom if antivirus was scanning on cold boot
      probe = probeBinaryVersion(bin, 'ffmpeg', 15000);
    }
    if (probe.ok) {
      cachedFfmpegPath = bin;
      cachedFfmpegVersion = probe.firstLine;
      return bin;
    }
    if (isBundled && probe.timedOut && !timedOutBundledFallback) {
      try {
        if (fs.statSync(bin).size > 1024 * 1024) {
          timedOutBundledFallback = bin;
        }
      } catch {}
    }
  }

  // If bundled ffmpeg binary genuinely exists on disk (>1MB) but only timed out due to heavy antivirus cold scan,
  // still use it instead of falsely telling the user FFmpeg is missing.
  if (timedOutBundledFallback) {
    cachedFfmpegPath = timedOutBundledFallback;
    cachedFfmpegVersion = 'ffmpeg (bundled engine siap)';
    return timedOutBundledFallback;
  }

  return null;
}

function resolveFfprobeBinary() {
  if (cachedFfprobePath) {
    if (cachedFfprobePath === 'ffprobe' || fs.existsSync(cachedFfprobePath)) {
      return cachedFfprobePath;
    }
    cachedFfprobePath = null;
  }

  const ffmpegBin = resolveFfmpegBinary();
  const bundledCandidates = collectBundledBinaryCandidates('ffprobe');
  const bundledSet = new Set(bundledCandidates.map((p) => p.toLowerCase()));
  const candidates = [];
  const seen = new Set();
  const addCandidate = (bin) => {
    if (!bin || typeof bin !== 'string') return;
    const key = bin.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(bin);
  };

  if (process.env.FFPROBE_PATH && fs.existsSync(process.env.FFPROBE_PATH)) {
    addCandidate(process.env.FFPROBE_PATH);
  }
  if (ffmpegBin && ffmpegBin !== 'ffmpeg') {
    const probeSibling = path.join(
      path.dirname(ffmpegBin),
      process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe'
    );
    if (fs.existsSync(probeSibling)) addCandidate(probeSibling);
  }

  // Prefer bundled ffprobe-static / resources/ffmpeg/ffprobe.exe
  for (const b of bundledCandidates) addCandidate(b);

  addCandidate('ffprobe');
  if (process.platform === 'win32') {
    for (const w of collectWindowsFfmpegCandidates('ffprobe.exe')) addCandidate(w);
  } else {
    for (const u of ['/usr/local/bin/ffprobe', '/opt/homebrew/bin/ffprobe', '/usr/bin/ffprobe']) addCandidate(u);
  }

  for (const bin of candidates) {
    const isBundled = bundledSet.has(bin.toLowerCase());
    const probe = probeBinaryVersion(bin, 'ffprobe', isBundled ? 10000 : 6000);
    if (probe.ok) {
      cachedFfprobePath = bin;
      return bin;
    }
  }
  return null;
}

function probeMediaViaFfmpegStderr(filePath) {
  const ffmpegBin = resolveFfmpegBinary();
  if (!ffmpegBin || !filePath || !fs.existsSync(filePath)) return null;
  let infoText = '';
  try {
    execFileSync(ffmpegBin, ['-hide_banner', '-i', filePath], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 10000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    infoText = String(err?.stderr || err?.stdout || err?.message || '');
  }
  if (!infoText) return null;

  let duration = '';
  const durMatch = infoText.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/i);
  if (durMatch) {
    const secs =
      parseInt(durMatch[1], 10) * 3600 +
      parseInt(durMatch[2], 10) * 60 +
      parseFloat(durMatch[3]);
    if (Number.isFinite(secs) && secs > 0) duration = secs.toFixed(3);
  }

  const streams = [];
  const rotMatch =
    infoText.match(/displaymatrix:\s*rotation\s+of\s+([-+]?\d+(?:\.\d+)?)\s+degrees/i) ||
    infoText.match(/\brotate\s*:\s*([-+]?\d+(?:\.\d+)?)/i);
  const sarMatch = infoText.match(/\bSAR\s+(\d+:\d+)/i);
  const vMatch = infoText.match(/Stream\s+#\d+:\d+[^:]*:\s*Video:\s*([a-zA-Z0-9_]+)(?:\s*\([^)]*\))?,\s*([^,(]+).*?,\s*(\d{2,5})x(\d{2,5})/i);
  if (vMatch) {
    const parsedRot = rotMatch ? parseFloat(rotMatch[1]) || 0 : 0;
    streams.push({
      codec_type: 'video',
      codec_name: vMatch[1].toLowerCase(),
      pix_fmt: vMatch[2].trim().toLowerCase(),
      width: parseInt(vMatch[3], 10) || 0,
      height: parseInt(vMatch[4], 10) || 0,
      duration,
      sample_aspect_ratio: sarMatch ? sarMatch[1] : undefined,
      side_data_list: Math.abs(parsedRot) > 0.1 ? [{ rotation: parsedRot }] : undefined,
    });
  }

  const aMatch = infoText.match(/Stream\s+#\d+:\d+[^:]*:\s*Audio:\s*([a-zA-Z0-9_]+)[^,\n]*,\s*(\d+)\s*Hz/i);
  if (aMatch) {
    streams.push({
      codec_type: 'audio',
      codec_name: aMatch[1].toLowerCase(),
      sample_rate: aMatch[2],
      duration,
    });
  }

  if (streams.length === 0 && !duration) return null;
  return { format: { duration }, streams };
}

function extractVideoStreamMeta(vStream) {
  const s = vStream || {};
  let rawW = Number(s.width) || 0;
  let rawH = Number(s.height) || 0;
  let rotDeg = 0;
  if (Array.isArray(s.side_data_list)) {
    for (const sd of s.side_data_list) {
      if (sd && sd.rotation !== undefined && sd.rotation !== null) {
        const r = Number(sd.rotation);
        if (Number.isFinite(r) && Math.abs(r) > 0.1) {
          rotDeg = r;
          break;
        }
      }
    }
  }
  if (!rotDeg && s.tags) {
    const tagRot = Number(s.tags.rotate ?? s.tags.ROTATE);
    if (Number.isFinite(tagRot) && Math.abs(tagRot) > 0.1) rotDeg = tagRot;
  }
  const absRot = Math.abs(Math.round(rotDeg)) % 360;
  const isQuarterTurn = absRot === 90 || absRot === 270;
  const width = isQuarterTurn && rawW > 0 && rawH > 0 ? rawH : rawW;
  const height = isQuarterTurn && rawW > 0 && rawH > 0 ? rawW : rawH;
  const sar = String(s.sample_aspect_ratio || '').trim();
  const hasNonSquareSar = Boolean(sar && sar !== '1:1' && sar !== '0:1' && sar !== 'N/A');
  return {
    width,
    height,
    hasRotation: absRot !== 0,
    isQuarterTurn,
    sar,
    hasNonSquareSar,
    needsForcedScale: absRot !== 0 || hasNonSquareSar || !width || !height,
  };
}

function probeMediaFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const probeBin = resolveFfprobeBinary();
  if (probeBin) {
    try {
      const out = execFileSync(
        probeBin,
        ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
        { encoding: 'utf8', windowsHide: true, timeout: 10000 }
      );
      const parsed = JSON.parse(out || '{}');
      if (parsed && (Array.isArray(parsed.streams) && parsed.streams.length > 0)) {
        return parsed;
      }
    } catch {}
  }
  return probeMediaViaFfmpegStderr(filePath);
}

function toConcatPath(filePath) {
  return path.resolve(filePath).replace(/\\/g, '/').replace(/'/g, "'\\''");
}

function toFilterPath(filePath) {
  return path
    .resolve(filePath)
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "'\\\\\\''");
}

function finiteNum(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function pickPrimaryFfmpegError(errorsArr) {
  if (!Array.isArray(errorsArr) || errorsArr.length === 0) return '';
  const noisyTrailerRe = /^(conversion failed!?|nothing was written into output file|could not open encoder before eof|terminating thread with return code|error parsing global options|task finished with error code)/i;
  const rootRe = /parsed_|no such filter|out of range|do not match|does not match|invalid too big|could not create|error initializing complex filters|error reinitializing filters|failed to configure|error binding filtergraph/i;
  const rootMatch = errorsArr.find((line) => rootRe.test(line));
  const meaningful = errorsArr.filter((line) => !noisyTrailerRe.test(line));
  const primary = rootMatch || meaningful[0] || errorsArr[errorsArr.length - 1] || '';
  const lastMeaningful = meaningful.length > 1 ? meaningful[meaningful.length - 1] : '';
  if (lastMeaningful && lastMeaningful !== primary && !primary.includes(lastMeaningful)) {
    return `${primary} | ${lastMeaningful}`;
  }
  return primary;
}

function checkFfmpeg() {
  let bin = resolveFfmpegBinary();
  const isDesktopNative =
    process.platform === 'win32' ||
    process.platform === 'darwin' ||
    Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
  const defaultVideosFolder = path.join(os.homedir(), process.platform === 'darwin' ? 'Movies' : 'Videos');
  const defaultExportFolder = isDesktopNative
    ? path.join(defaultVideosFolder, 'Loopizz_Exports')
    : 'D:\\Loopizz_Exports';

  if (!bin) {
    return {
      installed: false,
      platform: process.platform,
      isDesktopNative,
      error: 'Engine FFmpeg bawaan belum merespons (cek antivirus/Windows Defender atau klik Cek Ulang).',
      defaultExportFolder,
    };
  }

  let versionLine = cachedFfmpegVersion;
  if (!versionLine) {
    const probe = probeBinaryVersion(bin, 'ffmpeg', 12000);
    if (probe.ok) {
      versionLine = probe.firstLine;
      cachedFfmpegVersion = versionLine;
    } else {
      // Clear stale cache & retry resolution once
      cachedFfmpegPath = null;
      cachedFfmpegVersion = null;
      bin = resolveFfmpegBinary();
      if (!bin) {
        return {
          installed: false,
          platform: process.platform,
          isDesktopNative,
          error: probe.error || 'FFmpeg belum merespons.',
          defaultExportFolder,
        };
      }
      versionLine = cachedFfmpegVersion || 'ffmpeg (siap digunakan)';
    }
  }

  const probeBin = resolveFfprobeBinary();
  const bundledList = collectBundledBinaryCandidates('ffmpeg').map((p) => p.toLowerCase());
  const isBundled = bundledList.includes(path.normalize(bin).toLowerCase());
  return {
    installed: true,
    platform: process.platform,
    isDesktopNative,
    version: versionLine,
    binaryPath: bin,
    path: bin,
    ffprobePath: probeBin || '',
    isBundled,
    defaultExportFolder,
  };
}

async function openSaveFileDialog(browserWindow, electronDialog, currentFolder, currentFilename, containerFormat) {
  const ext = (containerFormat || 'mp4').replace(/^\./, '').toLowerCase();
  const baseName = (currentFilename || 'Loopizz_Pro_Output').replace(/[<>:"/\\|?*]+/g, '_');
  const fileWithExt = baseName.toLowerCase().endsWith(`.${ext}`) ? baseName : `${baseName}.${ext}`;

  const fallbackVideos = path.join(os.homedir(), process.platform === 'darwin' ? 'Movies' : 'Videos');
  const initialDir = currentFolder && fs.existsSync(currentFolder)
    ? currentFolder
    : (fs.existsSync(fallbackVideos) ? fallbackVideos : os.homedir());

  const buildResult = (pickedPath) => {
    const parsedExt = path.extname(pickedPath).replace('.', '').toLowerCase();
    const validExt = ['mp4', 'mkv', 'webm', 'mov'].includes(parsedExt) ? parsedExt : ext;
    return {
      success: true,
      fullPath: pickedPath,
      folderPath: path.dirname(pickedPath),
      filename: path.basename(pickedPath, path.extname(pickedPath)),
      extension: validExt,
    };
  };

  if (electronDialog && browserWindow) {
    const result = await electronDialog.showSaveDialog(browserWindow, {
      title: 'Simpan Video Output Loopizz Pro',
      defaultPath: path.join(initialDir, fileWithExt),
      buttonLabel: 'Simpan',
      filters: [
        { name: 'Video Files', extensions: ['mp4', 'mkv', 'webm', 'mov'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePath) {
      return { success: false, canceled: true };
    }
    return buildResult(result.filePath);
  }

  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      const safeInitDir = initialDir.replace(/'/g, "''");
      const safeFileName = fileWithExt.replace(/'/g, "''");
      const safeExt = ext.replace(/'/g, "''");
      const psScript = [
        'Add-Type -AssemblyName System.Windows.Forms',
        'Add-Type -AssemblyName System.Drawing',
        '[System.Windows.Forms.Application]::EnableVisualStyles()',
        '$form = New-Object System.Windows.Forms.Form',
        '$form.TopMost = $true',
        '$form.ShowInTaskbar = $false',
        '$form.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual',
        '$form.Location = New-Object System.Drawing.Point(-32000, -32000)',
        '$form.Size = New-Object System.Drawing.Size(1, 1)',
        '$form.Show()',
        '$form.Activate()',
        '$dialog = New-Object System.Windows.Forms.SaveFileDialog',
        '$dialog.Title = \'Simpan Video Output Loopizz Pro\'',
        '$dialog.Filter = \'MP4 Video (*.mp4)|*.mp4|MKV Video (*.mkv)|*.mkv|WebM Video (*.webm)|*.webm|MOV Video (*.mov)|*.mov|All Files (*.*)|*.*\'',
        `$dialog.DefaultExt = '${safeExt}'`,
        `$dialog.FileName = '${safeFileName}'`,
        `if (Test-Path -LiteralPath '${safeInitDir}') { $dialog.InitialDirectory = '${safeInitDir}' }`,
        'if ($dialog.ShowDialog($form) -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dialog.FileName }',
        '$form.Close()',
        '$form.Dispose()',
      ].join('\r\n');
      const encodedPs = Buffer.from(psScript, 'utf16le').toString('base64');
      execFile('powershell.exe', ['-NoProfile', '-STA', '-EncodedCommand', encodedPs], { windowsHide: true }, (err, stdout) => {
        const picked = (stdout || '').trim();
        if (picked) {
          resolve(buildResult(picked));
        } else if (err) {
          resolve({ success: false, canceled: false, error: err.message });
        } else {
          resolve({ success: false, canceled: true });
        }
      });
    } else if (process.platform === 'darwin') {
      const safeFile = fileWithExt.replace(/"/g, '');
      exec(`osascript -e 'POSIX path of (choose file name with prompt "Simpan Video Output Loopizz Pro" default name "${safeFile}")'`, (err, stdout) => {
        const picked = (stdout || '').trim();
        if (picked) resolve(buildResult(picked));
        else resolve({ success: false, canceled: true, error: err ? err.message : undefined });
      });
    } else {
      if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
        resolve({ success: false, headless: true });
        return;
      }
      exec(`zenity --file-selection --save --confirm-overwrite --filename="${fileWithExt}" --title="Simpan Video Output Loopizz Pro"`, (err, stdout) => {
        const picked = (stdout || '').trim();
        if (picked) resolve(buildResult(picked));
        else resolve({ success: false, headless: true });
      });
    }
  });
}

async function openSaveAudioDialog(browserWindow, electronDialog, defaultFilename) {
  const safeName = (defaultFilename || 'song_metadata.mp3').replace(/[<>:"/\\|?*]+/g, '_');
  const ext = path.extname(safeName).replace('.', '').toLowerCase() || 'mp3';
  const fallbackMusic = path.join(os.homedir(), 'Music');
  const initialDir = fs.existsSync(fallbackMusic) ? fallbackMusic : os.homedir();

  if (electronDialog && browserWindow) {
    const result = await electronDialog.showSaveDialog(browserWindow, {
      title: 'Simpan Lagu dengan Smart Metadata',
      defaultPath: path.join(initialDir, safeName),
      buttonLabel: 'Simpan Lagu',
      filters: [
        { name: 'Audio Files', extensions: [ext, 'mp3', 'm4a', 'wav', 'flac', 'ogg'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePath) {
      return { success: false, canceled: true };
    }
    return { success: true, filePath: result.filePath };
  }

  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      const safeInitDir = initialDir.replace(/"/g, '');
      const psScript = `
        Add-Type -AssemblyName System.Windows.Forms
        $form = New-Object System.Windows.Forms.Form
        $form.TopMost = $true
        $dialog = New-Object System.Windows.Forms.SaveFileDialog
        $dialog.Title = "Simpan Lagu dengan Smart Metadata"
        $dialog.Filter = "Audio Files (*.mp3;*.m4a;*.wav;*.flac;*.ogg)|*.mp3;*.m4a;*.wav;*.flac;*.ogg|All Files (*.*)|*.*"
        $dialog.DefaultExt = "${ext}"
        $dialog.FileName = "${safeName.replace(/"/g, '')}"
        if (Test-Path "${safeInitDir}") { $dialog.InitialDirectory = "${safeInitDir}" }
        if ($dialog.ShowDialog($form) -eq [System.Windows.Forms.DialogResult]::OK) {
          Write-Output $dialog.FileName
        }
        $form.Dispose()
      `.replace(/\n/g, '; ');
      exec(`powershell -NoProfile -STA -Command "${psScript.replace(/"/g, '\\"')}"`, { windowsHide: true }, (_err, stdout) => {
        const picked = (stdout || '').trim();
        if (picked) resolve({ success: true, filePath: picked });
        else resolve({ success: false, canceled: true });
      });
    } else if (process.platform === 'darwin') {
      exec(`osascript -e 'POSIX path of (choose file name with prompt "Simpan Lagu dengan Metadata" default name "${safeName.replace(/"/g, '')}")'`, (_err, stdout) => {
        const picked = (stdout || '').trim();
        if (picked) resolve({ success: true, filePath: picked });
        else resolve({ success: false, canceled: true });
      });
    } else {
      resolve({ success: false, headless: true });
    }
  });
}

async function openSelectFolderDialog(browserWindow, electronDialog, currentFolder, purpose = 'video') {
  const defaultSub = purpose === 'audio' ? 'Music' : (process.platform === 'darwin' ? 'Movies' : 'Videos');
  const fallbackDir = path.join(os.homedir(), defaultSub);
  const initialDir = currentFolder && fs.existsSync(currentFolder)
    ? currentFolder
    : (fs.existsSync(fallbackDir) ? fallbackDir : os.homedir());

  if (electronDialog && browserWindow) {
    const result = await electronDialog.showOpenDialog(browserWindow, {
      title: 'Pilih Folder Lokasi Simpan Output Loopizz Pro',
      defaultPath: initialDir,
      buttonLabel: 'Pilih Folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { success: false, canceled: true };
    }
    return { success: true, folderPath: result.filePaths[0] };
  }

  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      const safeInitDir = initialDir.replace(/'/g, "''");
      const psScript = [
        'Add-Type -AssemblyName System.Windows.Forms',
        'Add-Type -AssemblyName System.Drawing',
        '[System.Windows.Forms.Application]::EnableVisualStyles()',
        '$form = New-Object System.Windows.Forms.Form',
        '$form.TopMost = $true',
        '$form.ShowInTaskbar = $false',
        '$form.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual',
        '$form.Location = New-Object System.Drawing.Point(-32000, -32000)',
        '$form.Size = New-Object System.Drawing.Size(1, 1)',
        '$form.Show()',
        '$form.Activate()',
        '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog',
        '$dialog.Description = \'Pilih Folder Lokasi Simpan Output Loopizz Pro\'',
        '$dialog.UseDescriptionForTitle = $true',
        '$dialog.ShowNewFolderButton = $true',
        `if (Test-Path -LiteralPath '${safeInitDir}') { $dialog.SelectedPath = '${safeInitDir}' }`,
        'if ($dialog.ShowDialog($form) -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dialog.SelectedPath }',
        '$form.Close()',
        '$form.Dispose()',
      ].join('\r\n');
      const encodedPs = Buffer.from(psScript, 'utf16le').toString('base64');
      execFile('powershell.exe', ['-NoProfile', '-STA', '-EncodedCommand', encodedPs], { windowsHide: true }, (err, stdout) => {
        const picked = (stdout || '').trim();
        if (picked) {
          resolve({ success: true, folderPath: picked });
        } else if (err) {
          resolve({ success: false, canceled: false, error: err.message });
        } else {
          resolve({ success: false, canceled: true });
        }
      });
    } else if (process.platform === 'darwin') {
      exec('osascript -e \'POSIX path of (choose folder with prompt "Pilih Folder Lokasi Simpan Output Loopizz Pro")\'', (err, stdout) => {
        const picked = (stdout || '').trim().replace(/\/+$/, '');
        if (picked) resolve({ success: true, folderPath: picked });
        else resolve({ success: false, canceled: true, error: err ? err.message : undefined });
      });
    } else {
      if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
        resolve({ success: false, headless: true });
        return;
      }
      exec(`zenity --file-selection --directory --filename="${initialDir.replace(/"/g, '')}/" --title="Pilih Folder Lokasi Simpan Output Loopizz Pro"`, (_err, stdout) => {
        const picked = (stdout || '').trim();
        if (picked) resolve({ success: true, folderPath: picked });
        else resolve({ success: false, headless: true });
      });
    }
  });
}

async function openOutputFolder(folderPath, electronShell, filePath = '') {
  const rawFile = typeof filePath === 'string' ? filePath.trim() : '';
  const rawFolder = typeof folderPath === 'string' ? folderPath.trim() : '';
  const resolvedFile = rawFile ? path.resolve(rawFile) : '';
  const resolvedFolder = rawFolder
    ? path.resolve(rawFolder)
    : resolvedFile
    ? path.dirname(resolvedFile)
    : '';

  if (!resolvedFolder && !resolvedFile) {
    return { success: false, error: 'Path folder kosong' };
  }

  const fileExists = Boolean(resolvedFile && fs.existsSync(resolvedFile));
  if (resolvedFolder && !fs.existsSync(resolvedFolder)) {
    try {
      fs.mkdirSync(resolvedFolder, { recursive: true });
    } catch (e) {
      return { success: false, error: `Folder tidak dapat dibuat: ${e.message}` };
    }
  }

  if (electronShell) {
    try {
      if (fileExists && typeof electronShell.showItemInFolder === 'function') {
        electronShell.showItemInFolder(resolvedFile);
        return { success: true, mode: 'showItemInFolder', path: resolvedFile };
      }
      if (resolvedFolder && typeof electronShell.openPath === 'function') {
        const errMsg = await electronShell.openPath(resolvedFolder);
        if (!errMsg) {
          return { success: true, mode: 'openPath', path: resolvedFolder };
        }
        if (process.platform !== 'win32') {
          return { success: false, error: errMsg };
        }
      }
    } catch (e) {
      if (process.platform !== 'win32') {
        return { success: false, error: e.message || 'Gagal membuka folder.' };
      }
    }
  }

  try {
    if (process.platform === 'win32') {
      const args = fileExists ? [`/select,${resolvedFile}`] : [resolvedFolder];
      const child = spawn('explorer.exe', args, {
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });
      child.unref();
      return { success: true, mode: fileExists ? 'explorer-select' : 'explorer', path: fileExists ? resolvedFile : resolvedFolder };
    }
    if (process.platform === 'darwin') {
      const args = fileExists ? ['-R', resolvedFile] : [resolvedFolder];
      const child = spawn('open', args, { detached: true, stdio: 'ignore' });
      child.unref();
      return { success: true, mode: 'open' };
    }
    if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
      return {
        success: false,
        headless: true,
        folderPath: resolvedFolder,
        error: 'Buka Folder Explorer hanya aktif saat dijalankan di aplikasi desktop (.exe) / PC lokal.',
      };
    }
    const child = spawn('xdg-open', [resolvedFolder], { detached: true, stdio: 'ignore' });
    child.unref();
    return { success: true, mode: 'xdg-open' };
  } catch (e) {
    return { success: false, error: e.message || 'Gagal membuka folder penyimpanan.' };
  }
}

function handleStageFile(req, res) {
  try {
    const rawHeaderOrQuery = req.headers['x-filename'] || (req.query && req.query.filename) || 'media_file.bin';
    let decodedName = 'media_file.bin';
    try {
      decodedName = decodeURIComponent(String(rawHeaderOrQuery));
    } catch {
      decodedName = String(rawHeaderOrQuery);
    }
    const baseName = path.basename(decodedName) || 'media_file.bin';
    const safeName = baseName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'media_file.bin';
    const stageDir = path.join(os.tmpdir(), 'loopizz_stage');
    if (!fs.existsSync(stageDir)) {
      fs.mkdirSync(stageDir, { recursive: true });
    }

    const rawStageId = req.headers['x-stage-id'] || (req.query && req.query.stageId) || '';
    const rawChunkIndex = req.headers['x-chunk-index'] ?? (req.query && req.query.chunkIndex);
    const rawTotalChunks = req.headers['x-total-chunks'] ?? (req.query && req.query.totalChunks);

    const isChunked =
      String(rawStageId).trim().length > 0 &&
      rawChunkIndex !== undefined &&
      rawTotalChunks !== undefined;

    if (isChunked) {
      const safeStageId = String(rawStageId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
      const chunkIndex = Number(rawChunkIndex);
      const totalChunks = Number(rawTotalChunks);
      if (
        !safeStageId ||
        !Number.isInteger(chunkIndex) ||
        !Number.isInteger(totalChunks) ||
        totalChunks < 1 ||
        totalChunks > 2000 ||
        chunkIndex < 0 ||
        chunkIndex >= totalChunks
      ) {
        return res.status(400).json({ success: false, error: 'Parameter chunk upload tidak valid.' });
      }

      const targetPath = path.join(stageDir, `${safeStageId}_${safeName}`);
      const flags = chunkIndex === 0 ? 'w' : 'a';
      const writeStream = fs.createWriteStream(targetPath, { flags });

      let responded = false;
      const failOnce = (err) => {
        if (responded) return;
        responded = true;
        try { writeStream.destroy(); } catch {}
        res.status(500).json({ success: false, error: err?.message || 'Gagal menulis potongan file.' });
      };

      req.on('error', failOnce);
      writeStream.on('error', failOnce);
      writeStream.on('finish', () => {
        if (responded) return;
        responded = true;
        const complete = chunkIndex === totalChunks - 1;
        res.json({
          success: true,
          chunkIndex,
          totalChunks,
          complete,
          ...(complete ? { localPath: targetPath } : {}),
        });
      });

      req.pipe(writeStream);
      return;
    }

    const targetPath = path.join(stageDir, `${Date.now()}_${safeName}`);
    const writeStream = fs.createWriteStream(targetPath);

    let responded = false;
    const failOnce = (err) => {
      if (responded) return;
      responded = true;
      try { writeStream.destroy(); } catch {}
      res.status(500).json({ success: false, error: err?.message || 'Gagal menyimpan file sementara.' });
    };

    req.on('error', failOnce);
    writeStream.on('error', failOnce);
    writeStream.on('finish', () => {
      if (responded) return;
      responded = true;
      res.json({ success: true, localPath: targetPath });
    });

    req.pipe(writeStream);
  } catch (err) {
    res.status(500).json({ success: false, error: err?.message || 'Gagal menyimpan file sementara.' });
  }
}

function parseTimeToSeconds(timeStr) {
  const match = timeStr.match(/(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  return parseInt(match[1], 10) * 3600 + parseInt(match[2], 10) * 60 + parseFloat(match[3]);
}

function getSystemRealtimeMetadata(clientClock = null) {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const utcMs = now.getTime();
  let tzOffsetMin = now.getTimezoneOffset(); // minutes behind UTC (e.g. -420 for WIB UTC+7)
  if (clientClock && typeof clientClock === 'object' && Number.isFinite(Number(clientClock.tzOffsetMin))) {
    tzOffsetMin = Number(clientClock.tzOffsetMin);
  }
  const localMs = utcMs - tzOffsetMin * 60000;
  const localDt = new Date(localMs);
  const yyyy = localDt.getUTCFullYear();
  const mm = pad(localDt.getUTCMonth() + 1);
  const dd = pad(localDt.getUTCDate());
  const hh = pad(localDt.getUTCHours());
  const mi = pad(localDt.getUTCMinutes());
  const ss = pad(localDt.getUTCSeconds());
  const tzSign = tzOffsetMin <= 0 ? '+' : '-';
  const tzAbs = Math.abs(tzOffsetMin);
  const tzH = pad(Math.floor(tzAbs / 60));
  const tzM = pad(tzAbs % 60);
  const localDate = `${yyyy}-${mm}-${dd}`;
  const localIso = `${localDate}T${hh}:${mi}:${ss}${tzSign}${tzH}:${tzM}`;
  const utcIso = new Date(utcMs).toISOString().replace(/\.\d{3}Z$/, 'Z');
  return {
    localDate,
    localIso,
    utcIso,
    localTimeDisplay: `${localDate} ${hh}:${mi}:${ss} (UTC${tzSign}${tzH}:${tzM})`,
  };
}

function buildMetadataArgs(meta, clientClock = null) {
  const rt = getSystemRealtimeMetadata(clientClock);
  if (!meta) {
    return [
      '-metadata',
      `creation_time=${rt.utcIso}`,
      '-metadata',
      `date=${rt.localDate}`,
      '-metadata:s:v:0',
      `creation_time=${rt.utcIso}`,
      '-metadata:s:a:0',
      `creation_time=${rt.utcIso}`,
    ];
  }
  const pairs = [
    ['title', meta.title],
    ['artist', meta.artist],
    ['album_artist', meta.performer || meta.artist],
    ['album', meta.album],
    ['composer', meta.composer || meta.artist],
    ['genre', meta.genre],
    ['date', rt.localDate],
    ['creation_time', rt.utcIso],
    ['copyright', meta.copyright],
    ['publisher', meta.publisher || 'Loopizz Pro Media'],
    ['purl', meta.copyrightUrl || meta.url || 'https://loopizz.pro/license'],
    ['ISRC', meta.isrcCode || 'US-LPZ-26-00001'],
    ['language', meta.language || 'ind'],
    ['make', meta.cameraMake || 'Sony'],
    ['model', meta.cameraModel || 'FX3 Cinema Line Full-Frame'],
    ['encoder', meta.encoder || 'Loopizz Pro Studio Mastering Engine v3.0'],
    ['location', meta.gpsCoordinates || '+35.0167+135.6713+042.000/'],
    ['location-eng', meta.gpsLocation || 'Kyoto, Japan'],
    [
      'comment',
      `Verified Original Master ID: ${meta.isrcCode || 'LPZ-PRO'}. Registered under DMCA Title 17 & WIPO.${
        Array.isArray(meta.tags) && meta.tags.length > 0 ? ` Tags: ${meta.tags.join(', ')}` : ''
      }`,
    ],
  ];

  const args = [];
  for (const [k, v] of pairs) {
    if (v && String(v).trim() !== '') {
      args.push('-metadata', `${k}=${String(v)}`);
    }
  }
  const lang = meta.language || 'ind';
  args.push('-metadata:s:v:0', `language=${lang}`);
  args.push('-metadata:s:a:0', `language=${lang}`);
  args.push('-metadata:s:v:0', `creation_time=${rt.utcIso}`);
  args.push('-metadata:s:a:0', `creation_time=${rt.utcIso}`);
  return args;
}

// Inspect audio file metadata from any software/source using ffprobe
function inspectAudioMetadata(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return { success: false, error: 'File audio tidak ditemukan di disk.' };
  }
  const probe = probeMediaFile(filePath);
  if (!probe) {
    return { success: false, error: 'FFprobe gagal membaca file audio ini.' };
  }

  const format = probe.format || {};
  const audioStream = (probe.streams || []).find((s) => s.codec_type === 'audio') || {};

  // Merge tags from format and audio stream (preserving readable case)
  const rawTags = { ...(audioStream.tags || {}), ...(format.tags || {}) };
  const normalizedTags = {};
  for (const [k, v] of Object.entries(rawTags)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      normalizedTags[k.toLowerCase()] = String(v).trim();
    }
  }

  // Container boilerplate keys that do NOT represent user/music metadata
  const boilerplateKeys = new Set([
    'major_brand',
    'minor_version',
    'compatible_brands',
    'handler_name',
    'vendor_id',
  ]);

  const meaningfulEntries = Object.entries(rawTags).filter(([k, v]) => {
    const lk = k.toLowerCase();
    if (!v || String(v).trim() === '') return false;
    if (boilerplateKeys.has(lk)) return false;
    // Ignore automatic muxer encoder string (e.g. Lavf58.76.100) if no real metadata tags exist
    if (lk === 'encoder' && /^lavf/i.test(String(v).trim())) return false;
    // Ignore ISO/MP4 default undefined stream language placeholder ('und')
    if (lk === 'language' && String(v).trim().toLowerCase() === 'und') return false;
    return true;
  });

  const hasMetadata = meaningfulEntries.length > 0;

  const summary = {
    title: normalizedTags.title || '',
    artist: normalizedTags.artist || normalizedTags.album_artist || '',
    album: normalizedTags.album || '',
    albumArtist: normalizedTags.album_artist || '',
    composer: normalizedTags.composer || '',
    genre: normalizedTags.genre || '',
    date: normalizedTags.date || normalizedTags.year || normalizedTags.creation_time || '',
    copyright: normalizedTags.copyright || normalizedTags.tcop || '',
    isrc: normalizedTags.isrc || normalizedTags.tsrc || '',
    publisher: normalizedTags.publisher || normalizedTags.tpub || '',
    language: normalizedTags.language || '',
    encoder: normalizedTags.encoder || normalizedTags.encoded_by || '',
    url: normalizedTags.purl || normalizedTags.url || '',
    comment: normalizedTags.comment || normalizedTags.description || '',
    rawTags: Object.fromEntries(meaningfulEntries),
  };

  let fileSize = 0;
  try {
    fileSize = fs.statSync(filePath).size;
  } catch {}

  return {
    success: true,
    hasMetadata,
    message: hasMetadata ? 'Metadata ditemukan di dalam file lagu' : 'Lagu Belum Ada Metadata',
    summary,
    audioInfo: {
      durationSec: parseFloat(format.duration || audioStream.duration || '0') || 0,
      codec: audioStream.codec_name || format.format_name || 'unknown',
      sampleRate: audioStream.sample_rate || '',
      bitRate: format.bit_rate ? Math.round(parseInt(format.bit_rate, 10) / 1000) + ' kbps' : '',
      fileSize,
    },
  };
}

// Inject Smart Metadata directly into an audio file without re-encoding quality
function injectAudioMetadata({ inputPath, outputPath, originalFilename, metadata }) {
  const ffmpegBin = resolveFfmpegBinary();
  if (!ffmpegBin) {
    return { success: false, error: 'FFmpeg tidak ditemukan di sistem.' };
  }
  if (!inputPath || !fs.existsSync(inputPath)) {
    return { success: false, error: 'File lagu sumber tidak ditemukan.' };
  }
  if (!metadata) {
    return { success: false, error: 'Data Smart Metadata yang akan disuntikkan tidak dipilih.' };
  }

  const ext = (path.extname(outputPath || originalFilename || inputPath) || '.mp3').toLowerCase();
  let finalOut = outputPath && String(outputPath).trim() ? path.resolve(String(outputPath).trim()) : '';

  if (!finalOut) {
    const outDir = path.join(os.tmpdir(), 'loopizz_meta_audio');
    fs.mkdirSync(outDir, { recursive: true });
    const base = path.basename(originalFilename || inputPath, path.extname(originalFilename || inputPath)).replace(/[^a-zA-Z0-9._-]/g, '_');
    finalOut = path.join(outDir, `${base}_metadata_${Date.now()}${ext}`);
  } else {
    fs.mkdirSync(path.dirname(finalOut), { recursive: true });
  }

  // Prevent overwriting in-place directly (FFmpeg cannot read & write same path simultaneously)
  const isSameFile = path.resolve(inputPath) === path.resolve(finalOut);
  const writeTarget = isSameFile ? `${finalOut}.tmp${ext}` : finalOut;

  const args = ['-y', '-i', inputPath, '-map', '0:a?', '-c', 'copy'];
  if (ext === '.mp3') {
    args.push('-id3v2_version', '3', '-write_id3v1', '1');
  } else if (ext === '.wav') {
    args.push('-write_id3v2', '1');
  } else if (ext === '.m4a' || ext === '.mp4' || ext === '.aac') {
    args.push('-movflags', '+faststart+use_metadata_tags');
  }

  const metaPairs = [
    ['title', metadata.title],
    ['artist', metadata.artist],
    ['album_artist', metadata.performer || metadata.artist],
    ['album', metadata.album],
    ['composer', metadata.composer || metadata.artist],
    ['genre', metadata.genre],
    ['date', metadata.date],
    ['copyright', metadata.copyright],
    ['publisher', metadata.publisher || 'Loopizz Pro Media'],
    ['purl', metadata.copyrightUrl || metadata.url],
    ['ISRC', metadata.isrcCode],
    ['language', metadata.language || 'ind'],
    ['encoder', metadata.encoder || 'Loopizz Pro Studio Mastering Engine v3.0'],
    [
      'comment',
      `Verified Original Master ID: ${metadata.isrcCode || 'LPZ-PRO'}. Registered under DMCA Title 17 & WIPO.${
        metadata.gpsLocation ? ` Location: ${metadata.gpsLocation} (${metadata.gpsCoordinates || ''}).` : ''
      }`,
    ],
  ];

  for (const [k, v] of metaPairs) {
    if (v && String(v).trim() !== '') {
      args.push('-metadata', `${k}=${String(v)}`);
    }
  }
  args.push(writeTarget);

  try {
    execFileSync(ffmpegBin, args, { encoding: 'utf8', windowsHide: true, timeout: 60000 });
    if (isSameFile && fs.existsSync(writeTarget)) {
      fs.renameSync(writeTarget, finalOut);
    }

    const downloadToken = `meta_audio_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    injectedAudioFiles.set(downloadToken, finalOut);
    const inspected = inspectAudioMetadata(finalOut);

    return {
      success: true,
      outputPath: finalOut,
      downloadToken,
      inspected,
    };
  } catch (err) {
    try {
      if (isSameFile && fs.existsSync(writeTarget)) fs.unlinkSync(writeTarget);
    } catch {}
    return { success: false, error: `Gagal menyuntikkan metadata audio: ${err.message}` };
  }
}

const AUDIO_TOKEN_INDEX_FILE = path.join(os.tmpdir(), 'loopizz_clean_audio', '_token_index.json');

function saveAudioTokenMapping(token, filePath) {
  injectedAudioFiles.set(token, filePath);
  try {
    fs.mkdirSync(path.dirname(AUDIO_TOKEN_INDEX_FILE), { recursive: true });
    let index = {};
    if (fs.existsSync(AUDIO_TOKEN_INDEX_FILE)) {
      try {
        index = JSON.parse(fs.readFileSync(AUDIO_TOKEN_INDEX_FILE, 'utf8')) || {};
      } catch {
        index = {};
      }
    }
    index[token] = filePath;
    // Keep only last 80 mappings
    const keys = Object.keys(index);
    if (keys.length > 80) {
      for (const oldKey of keys.slice(0, keys.length - 80)) {
        delete index[oldKey];
      }
    }
    fs.writeFileSync(AUDIO_TOKEN_INDEX_FILE, JSON.stringify(index), 'utf8');
  } catch {}
}

function getInjectedAudioPath(token) {
  let p = injectedAudioFiles.get(token);
  if ((!p || !fs.existsSync(p)) && fs.existsSync(AUDIO_TOKEN_INDEX_FILE)) {
    try {
      const index = JSON.parse(fs.readFileSync(AUDIO_TOKEN_INDEX_FILE, 'utf8')) || {};
      if (index[token] && fs.existsSync(index[token])) {
        p = index[token];
        injectedAudioFiles.set(token, p);
      }
    } catch {}
  }
  if (!p || !fs.existsSync(p)) return null;
  return p;
}

// Strip all metadata & cover art and prepare clean studio audio export for user's own tracks
function cleanAudioMetadataAndPrep({
  inputPath,
  outputPath,
  originalFilename,
  outputFormat = 'mp3',
  bitrate = '192k',
  sampleRate = 44100,
  normalizeLoudness = false,
  trimSilence = false,
  pitchSemitones = 0,
  tempoFactor = 1.0,
  clipStartSec = 0,
  clipDurationSec = 0,
  vocalRemoverMode = 'off',
}) {
  const ffmpegBin = resolveFfmpegBinary();
  if (!ffmpegBin) {
    return { success: false, error: 'FFmpeg tidak ditemukan di sistem.' };
  }
  if (!inputPath || !fs.existsSync(inputPath)) {
    return { success: false, error: 'File audio sumber tidak ditemukan di disk.' };
  }

  const allowedFormats = new Set(['mp3', 'wav', 'flac', 'm4a']);
  const fmt = allowedFormats.has(String(outputFormat || '').toLowerCase())
    ? String(outputFormat).toLowerCase()
    : 'mp3';
  const ext = `.${fmt}`;
  const sr = Number(sampleRate) === 48000 ? 48000 : 44100;
  const safeBitrate = ['128k', '192k', '256k', '320k'].includes(String(bitrate)) ? String(bitrate) : '320k';
  const safePitch = Math.max(-6, Math.min(6, Number(pitchSemitones) || 0));
  const safeTempo = Math.max(0.5, Math.min(3.0, Number(tempoFactor) || 1.0));
  const safeVocalMode = ['standard', 'strong'].includes(String(vocalRemoverMode || '').toLowerCase())
    ? String(vocalRemoverMode).toLowerCase()
    : 'off';

  let finalOut = outputPath && String(outputPath).trim() ? path.resolve(String(outputPath).trim()) : '';
  if (!finalOut) {
    const outDir = path.join(os.tmpdir(), 'loopizz_clean_audio');
    fs.mkdirSync(outDir, { recursive: true });
    const base = path
      .basename(originalFilename || inputPath, path.extname(originalFilename || inputPath))
      .replace(/[^a-zA-Z0-9._-]/g, '_');
    const suffix = safeVocalMode !== 'off' ? 'instrumental' : 'clean';
    finalOut = path.join(outDir, `${base}_${suffix}_${Date.now()}${ext}`);
  } else {
    if (path.extname(finalOut).toLowerCase() !== ext) {
      finalOut = `${finalOut.replace(/\.[^/.]+$/, '')}${ext}`;
    }
    fs.mkdirSync(path.dirname(finalOut), { recursive: true });
  }

  const isSameFile = path.resolve(inputPath) === path.resolve(finalOut);
  const writeTarget = isSameFile ? `${finalOut}.tmp${ext}` : finalOut;

  const beforeInspected = inspectAudioMetadata(inputPath);
  const srcRate = parseInt(beforeInspected?.audioInfo?.sampleRate || '0', 10) || sr;
  const srcProbe = probeMediaFile(inputPath);
  const srcAudioStream = (srcProbe?.streams || []).find((s) => s.codec_type === 'audio') || {};
  const srcChannels = Number(srcAudioStream.channels) || 2;

  // Build studio audio processing chain
  const afParts = [];
  let useMultibandVocalGraph = false;

  if (safeVocalMode !== 'off') {
    if (srcChannels < 2) {
      // Mono fallback: attenuate primary vocal presence bands without muting track
      afParts.push('equalizer=f=1100:t=q:w=1.0:g=-10', 'equalizer=f=2800:t=q:w=1.0:g=-10');
    } else if (safeVocalMode === 'standard') {
      // Multiband Mid/Side center vocal reduction keeping sub-bass (<160Hz) intact
      useMultibandVocalGraph = true;
    } else {
      // Strong full-spectrum center-channel vocal cancellation + formant attenuation
      afParts.push(
        'stereotools=mlev=0.015625:slev=1.25',
        'equalizer=f=1000:t=q:w=1.1:g=-5',
        'equalizer=f=2600:t=q:w=1.1:g=-5'
      );
    }
  }

  if (trimSilence) {
    afParts.push(
      'silenceremove=start_periods=1:start_silence=0.08:start_threshold=-45dB',
      'areverse',
      'silenceremove=start_periods=1:start_silence=0.08:start_threshold=-45dB',
      'areverse'
    );
  }
  if (Math.abs(safePitch) >= 0.05) {
    const pitchRatio = Math.pow(2, safePitch / 12);
    const shiftedRate = Math.max(8000, Math.round(srcRate * pitchRatio));
    afParts.push(`asetrate=${shiftedRate}`, `aresample=${sr}`);
    const compensatedTempo = Math.max(0.25, Math.min(4.0, safeTempo / pitchRatio));
    afParts.push(...formatAtempoChain(compensatedTempo));
  } else if (Math.abs(safeTempo - 1.0) >= 0.005) {
    afParts.push(...formatAtempoChain(safeTempo));
  }
  if (normalizeLoudness) {
    afParts.push('loudnorm=I=-14:TP=-1.0:LRA=11');
  }

  const safeStartSec = Math.max(0, Number(clipStartSec) || 0);
  const safeClipDur = Math.max(0, Number(clipDurationSec) || 0);

  const args = ['-y'];
  if (safeStartSec > 0) {
    args.push('-ss', String(safeStartSec));
  }
  args.push('-i', inputPath);
  if (safeClipDur > 0) {
    args.push('-t', String(safeClipDur));
  }
  args.push(
    '-map_metadata',
    '-1',
    '-map_chapters',
    '-1',
    '-vn'
  );

  if (useMultibandVocalGraph) {
    const baseGraph =
      '[0:a:0]asplit=2[vr_low][vr_mid];' +
      '[vr_low]lowpass=f=160[vr_bass];' +
      '[vr_mid]highpass=f=160,stereotools=mlev=0.015625:slev=1.15[vr_side];' +
      '[vr_bass][vr_side]amix=inputs=2:duration=longest:normalize=0';
    if (afParts.length > 0) {
      args.push('-filter_complex', `${baseGraph}[vr_out];[vr_out]${afParts.join(',')}[aout]`, '-map', '[aout]');
    } else {
      args.push('-filter_complex', `${baseGraph}[aout]`, '-map', '[aout]');
    }
  } else {
    args.push('-map', '0:a:0');
    if (afParts.length > 0) {
      args.push('-af', afParts.join(','));
    }
  }

  if (fmt === 'wav') {
    args.push('-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'pcm_s16le', '-ar', String(sr), '-ac', '2');
  } else if (fmt === 'flac') {
    args.push('-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'flac', '-compression_level', '5', '-ar', String(sr), '-ac', '2');
  } else if (fmt === 'm4a') {
    args.push('-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'aac', '-b:a', safeBitrate, '-ar', String(sr), '-ac', '2', '-movflags', '+faststart');
  } else {
    // Standard universally compatible CBR MP3 (clean empty ID3v2.3 header + Xing/Info frame, zero user tags, zero cover art)
    // Avoids "Unsupported file type" rejections from strict web uploaders (Suno, DAWs, audio platforms)
    args.push('-c:a', 'libmp3lame', '-b:a', safeBitrate, '-ar', String(sr), '-ac', '2', '-id3v2_version', '3', '-write_id3v1', '0', '-write_xing', '1');
  }

  args.push(writeTarget);

  try {
    execFileSync(ffmpegBin, args, { encoding: 'utf8', windowsHide: true, timeout: 180000 });
    if (isSameFile && fs.existsSync(writeTarget)) {
      fs.renameSync(writeTarget, finalOut);
    }

    const downloadToken = `clean_audio_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    saveAudioTokenMapping(downloadToken, finalOut);
    const afterInspected = inspectAudioMetadata(finalOut);

    return {
      success: true,
      outputPath: finalOut,
      outputFilename: path.basename(finalOut),
      format: fmt,
      downloadToken,
      beforeInspected,
      afterInspected,
      appliedOps: {
        metadataStripped: true,
        coverArtStripped: true,
        vocalRemoverMode: safeVocalMode,
        normalizeLoudness: Boolean(normalizeLoudness),
        trimSilence: Boolean(trimSilence),
        pitchSemitones: safePitch,
        tempoFactor: safeTempo,
        sampleRate: sr,
        bitrate: fmt === 'wav' || fmt === 'flac' ? 'Lossless' : safeBitrate,
      },
    };
  } catch (err) {
    try {
      if (isSameFile && fs.existsSync(writeTarget)) fs.unlinkSync(writeTarget);
    } catch {}
    return { success: false, error: `Gagal membersihkan metadata & memproses audio: ${err.message}` };
  }
}

let cachedFontPath = undefined;
function resolveSystemFontFile() {
  if (cachedFontPath !== undefined) return cachedFontPath;
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Windows\\Fonts\\segoeui.ttf',
          'C:\\Windows\\Fonts\\arial.ttf',
          'C:\\Windows\\Fonts\\calibrib.ttf',
          'C:\\Windows\\Fonts\\tahoma.ttf',
          'C:\\Windows\\Fonts\\consola.ttf',
        ]
      : process.platform === 'darwin'
      ? ['/System/Library/Fonts/Helvetica.ttc', '/Library/Fonts/Arial.ttf']
      : [
          '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
          '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
          '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf',
        ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      cachedFontPath = toFilterPath(p);
      return cachedFontPath;
    }
  }
  cachedFontPath = null;
  return null;
}

function toFfmpegHexColor(hex, alpha = 1) {
  let clean = String(hex || '#ffffff').trim();
  if (clean.startsWith('#')) clean = clean.slice(1);
  if (clean.length === 3) clean = clean.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) clean = 'ffffff';
  return alpha < 1 ? `0x${clean}@${Math.max(0, Math.min(1, alpha)).toFixed(2)}` : `0x${clean}`;
}

function toAssColor(hex, alpha = 1) {
  let clean = String(hex || '#ffffff').trim();
  if (clean.startsWith('#')) clean = clean.slice(1);
  if (clean.length === 3) clean = clean.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) clean = 'ffffff';
  const r = clean.slice(0, 2).toUpperCase();
  const g = clean.slice(2, 4).toUpperCase();
  const b = clean.slice(4, 6).toUpperCase();
  const invAlpha = Math.max(0, Math.min(255, Math.round((1 - Math.max(0, Math.min(1, alpha))) * 255)));
  const aa = invAlpha.toString(16).padStart(2, '0').toUpperCase();
  return `&H${aa}${b}${g}${r}`;
}

function formatAssTime(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = (s % 60).toFixed(2).padStart(5, '0');
  return `${h}:${String(m).padStart(2, '0')}:${rem}`;
}

function escapeAssText(str) {
  return String(str || '')
    .replace(/\r\n/g, '\n')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\n/g, '\\N');
}

function resolveAssFontName() {
  if (process.platform === 'win32') return 'Segoe UI';
  if (process.platform === 'darwin') return 'Helvetica Neue';
  return 'DejaVu Sans';
}

function buildAssSubtitleFile({
  jobId,
  targetRes,
  resScale,
  activeTexts,
  hasTextOverlays,
  tsList,
  hasTimestampOverlay,
  timestampConfig,
  assTargetDur,
  tsInitialOffsetSec = 0,
  tempFiles,
  chunkStartSec = 0,
  chunkDurSec = null,
}) {
  const fontName = resolveAssFontName();
  const styles = [];
  const events = [];
  const isChunked = Number.isFinite(chunkDurSec) && chunkDurSec > 0;
  const winStart = isChunked ? Math.max(0, Number(chunkStartSec) || 0) : 0;
  const winDur = isChunked ? Math.max(0.5, Number(chunkDurSec)) : assTargetDur;
  const winEnd = winStart + winDur;

  if (hasTextOverlays) {
    activeTexts.forEach((txt, idx) => {
      const styleName = `Txt_${idx}`;
      const fSize = Math.max(14, Math.round((Number(txt.fontSize) || 24) * resScale));
      const priCol = toAssColor(txt.color || '#ffffff', Number(txt.opacity ?? 1.0));
      const pad = Math.round(10 * resScale);

      let align = 2;
      let marginL = 48;
      let marginR = 48;
      let marginV = Math.round(68 * resScale);
      let posPrefix = '';

      if (txt.position === 'top_left') {
        align = 7;
        marginL = Math.round(48 * resScale);
        marginV = Math.round(48 * resScale);
      } else if (txt.position === 'top_center') {
        align = 8;
        marginV = Math.round(52 * resScale);
      } else if (txt.position === 'bottom_left') {
        align = 1;
        marginL = Math.round(48 * resScale);
        marginV = Math.round(52 * resScale);
      } else if (txt.position === 'center') {
        align = 5;
        marginV = 0;
      } else if (txt.position === 'custom') {
        align = 5;
        marginV = 0;
        const px = Math.round((Math.max(2, Math.min(98, Number(txt.customX ?? 50))) / 100) * targetRes.w);
        const py = Math.round((Math.max(2, Math.min(98, Number(txt.customY ?? 85))) / 100) * targetRes.h);
        posPrefix = `{\\an5\\pos(${px},${py})}`;
      }

      const hasBg = Boolean(txt.hasBackground);
      const borderStyle = hasBg ? 3 : 1;
      const outCol = hasBg ? toAssColor('#0f172a', 0.78) : '&H80000000';
      const backCol = hasBg ? toAssColor('#0f172a', 0.78) : '&H80000000';
      const outlineSize = hasBg ? pad : 1.8;
      const shadowSize = hasBg ? 0 : 1;

      styles.push(
        `Style: ${styleName},${fontName},${fSize},${priCol},${priCol},${outCol},${backCol},-1,0,0,0,100,100,0,0,${borderStyle},${outlineSize},${shadowSize},${align},${marginL},${marginR},${marginV},1`
      );

      const rawStart = Math.max(0, Number(txt.startSec || 0));
      const rawEnd = rawStart + Math.max(0.5, Number(txt.durationSec || 10));
      if (isChunked) {
        if (rawEnd <= winStart + 0.01 || rawStart >= winEnd - 0.01) return;
        const s = Math.max(0, rawStart - winStart);
        const e = Math.min(winDur + 0.25, rawEnd - winStart);
        if (e > s + 0.04) {
          events.push(
            `Dialogue: 1,${formatAssTime(s)},${formatAssTime(e)},${styleName},,0,0,0,,${posPrefix}${escapeAssText(txt.text || '')}`
          );
        }
      } else {
        const endSec = Math.min(assTargetDur + 1, rawEnd);
        if (endSec > rawStart) {
          events.push(
            `Dialogue: 1,${formatAssTime(rawStart)},${formatAssTime(endSec)},${styleName},,0,0,0,,${posPrefix}${escapeAssText(txt.text || '')}`
          );
        }
      }
    });
  }

  if (hasTimestampOverlay && tsList.length > 0) {
    const tsWidthScale = Math.max(0.55, Math.min(2.2, Number(timestampConfig?.widthScale ?? 1.0)));
    const fSize = Math.max(
      12,
      Math.round((Number(timestampConfig.fontSize) || 14) * resScale * 1.15 * (0.62 + 0.38 * tsWidthScale))
    );
    const bgAlpha = typeof timestampConfig.bgOpacity === 'number' ? Math.max(0, Math.min(1, timestampConfig.bgOpacity)) : 0.85;
    const pad = Math.round(10 * resScale * (0.65 + 0.35 * tsWidthScale));
    const margin = Math.round(36 * resScale);
    const priCol = toAssColor('#ffffff', 1.0);
    const hasBg = bgAlpha > 0.02;
    const borderStyle = hasBg ? 3 : 1;
    const outCol = hasBg ? toAssColor('#0a0f1d', bgAlpha) : '&H80000000';
    const backCol = hasBg ? toAssColor('#0a0f1d', bgAlpha) : '&H80000000';
    const outlineSize = hasBg ? pad : 1.5;
    const shadowSize = 0;
    const formatTsTitle = (t, i) => `${t.trackNumber || i + 1}  ${t.title || `Track ${i + 1}`}`;

    let align = 1;
    let marginL = margin;
    let marginR = margin;
    let marginV = margin;
    let posPrefix = '';

    if (timestampConfig.position === 'top_left') {
      align = 7;
    } else if (timestampConfig.position === 'top_right') {
      align = 9;
    } else if (timestampConfig.position === 'bottom_right') {
      align = 3;
    } else if (timestampConfig.position === 'bottom_center') {
      align = 2;
    } else if (timestampConfig.position === 'custom') {
      align = 7;
      marginL = 12;
      marginR = 12;
      marginV = 12;
      const px = Math.round((Math.max(1, Math.min(95, Number(timestampConfig.customX ?? 3))) / 100) * targetRes.w);
      const py = Math.round((Math.max(1, Math.min(95, Number(timestampConfig.customY ?? 88))) / 100) * targetRes.h);
      posPrefix = `{\\an7\\pos(${px},${py})}`;
    }

    styles.push(
      `Style: TsOverlay,${fontName},${fSize},${priCol},${priCol},${outCol},${backCol},-1,0,0,0,100,100,0,0,${borderStyle},${outlineSize},${shadowSize},${align},${marginL},${marginR},${marginV},1`
    );

    if (timestampConfig.mode === 'full') {
      const totalTs = tsList.length;
      const fullDurEnd = isChunked ? winDur + 0.5 : assTargetDur + 1;
      if (totalTs <= 8) {
        const lines = ['TRACKLIST', ...tsList.map((t, i) => formatTsTitle(t, i))];
        events.push(
          `Dialogue: 2,${formatAssTime(0)},${formatAssTime(fullDurEnd)},TsOverlay,,0,0,0,,${posPrefix}${escapeAssText(lines.join('\n'))}`
        );
      } else {
        const numCols = totalTs <= 30 ? 2 : Math.min(4, Math.ceil(totalTs / 15));
        const rowsPerCol = Math.ceil(totalTs / numCols);
        const maxAvailH = Math.max(240, targetRes.h - margin * 2);
        const maxFontForRows = Math.max(12, Math.floor(maxAvailH / Math.max(1, (rowsPerCol + 1.8) * 1.32)));
        const fullFontSize = Math.min(fSize, maxFontForRows);
        const fullPad = Math.max(6, Math.round(pad * (fullFontSize / Math.max(12, fSize))));
        const colStepW = Math.min(
          Math.floor((targetRes.w - margin * 2) / numCols),
          Math.round(targetRes.w * (numCols === 2 ? 0.34 : 0.25) * Math.min(1.25, tsWidthScale))
        );
        const totalBlockW = colStepW * numCols;
        const estBlockH = Math.round((rowsPerCol + 1.4) * fullFontSize * 1.28 + fullPad * 2);

        let baseX = margin;
        let baseY = Math.max(margin, targetRes.h - estBlockH - margin);
        if (timestampConfig.position === 'top_left') {
          baseX = margin;
          baseY = margin;
        } else if (timestampConfig.position === 'top_right') {
          baseX = Math.max(margin, targetRes.w - totalBlockW - margin);
          baseY = margin;
        } else if (timestampConfig.position === 'bottom_right') {
          baseX = Math.max(margin, targetRes.w - totalBlockW - margin);
          baseY = Math.max(margin, targetRes.h - estBlockH - margin);
        } else if (timestampConfig.position === 'bottom_center') {
          baseX = Math.max(margin, Math.round((targetRes.w - totalBlockW) / 2));
          baseY = Math.max(margin, targetRes.h - estBlockH - margin);
        } else if (timestampConfig.position === 'custom') {
          baseX = Math.max(12, Math.min(targetRes.w - totalBlockW - 12, Math.round((Math.max(1, Math.min(95, Number(timestampConfig.customX ?? 3))) / 100) * targetRes.w)));
          baseY = Math.max(12, Math.min(targetRes.h - estBlockH - 12, Math.round((Math.max(1, Math.min(95, Number(timestampConfig.customY ?? 88))) / 100) * targetRes.h)));
        }

        styles.push(
          `Style: TsOverlayCol,${fontName},${fullFontSize},${priCol},${priCol},${outCol},${backCol},-1,0,0,0,100,100,0,0,${borderStyle},${fullPad},${shadowSize},7,${margin},${margin},${margin},1`
        );

        const maxTitleLen = numCols === 2 ? 32 : 22;
        for (let c = 0; c < numCols; c++) {
          const slice = tsList.slice(c * rowsPerCol, (c + 1) * rowsPerCol);
          if (slice.length === 0) continue;
          const colLines = [
            c === 0 ? `TRACKLIST (${totalTs} LAGU)` : `TRACKLIST (${c + 1}/${numCols})`,
            ...slice.map((t, idx) => {
              const globalIdx = c * rowsPerCol + idx;
              const raw = formatTsTitle(t, globalIdx);
              return raw.length > maxTitleLen ? `${raw.slice(0, maxTitleLen - 2)}..` : raw;
            }),
          ];
          const colX = Math.round(baseX + c * colStepW);
          events.push(
            `Dialogue: 2,${formatAssTime(0)},${formatAssTime(fullDurEnd)},TsOverlayCol,,0,0,0,,{\\an7\\pos(${colX},${Math.round(baseY)})}${escapeAssText(colLines.join('\n'))}`
          );
        }
      }
    } else {
      const totalCycleDur = Math.max(1, tsList[tsList.length - 1].endSec || 60);
      let cycleOffset = Math.max(0, Number(tsInitialOffsetSec || 0));
      let count = 0;
      const limitDur = isChunked ? winEnd : assTargetDur;
      while (cycleOffset < limitDur && count < 3000) {
        for (let i = 0; i < tsList.length; i++) {
          const t = tsList[i];
          const sSec = cycleOffset + Math.max(0, Number(t.startSec || 0));
          const eSec = Math.min(limitDur + 0.5, cycleOffset + Math.max(Number(t.startSec || 0) + 0.5, Number(t.endSec || 10)));
          if (sSec >= limitDur) break;
          if (eSec > sSec) {
            if (isChunked) {
              if (eSec > winStart + 0.01 && sSec < winEnd - 0.01) {
                const cs = Math.max(0, sSec - winStart);
                const ce = Math.min(winDur + 0.25, eSec - winStart);
                if (ce > cs + 0.04) {
                  events.push(
                    `Dialogue: 2,${formatAssTime(cs)},${formatAssTime(ce)},TsOverlay,,0,0,0,,${posPrefix}${escapeAssText(`▶ ${formatTsTitle(t, i)}`)}`
                  );
                }
              }
            } else {
              events.push(
                `Dialogue: 2,${formatAssTime(sSec)},${formatAssTime(eSec)},TsOverlay,,0,0,0,,${posPrefix}${escapeAssText(`▶ ${formatTsTitle(t, i)}`)}`
              );
            }
            count++;
          }
        }
        cycleOffset += totalCycleDur;
      }
    }
  }

  if (events.length === 0) return null;

  const assContent = `[Script Info]
ScriptType: v4.00+
PlayResX: ${targetRes.w}
PlayResY: ${targetRes.h}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
${styles.join('\n')}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join('\n')}
`;

  const assPath = path.join(os.tmpdir(), `loopizz_ov_${jobId}_${Math.random().toString(36).slice(2, 6)}.ass`);
  fs.writeFileSync(assPath, assContent, 'utf8');
  tempFiles.push(assPath);
  return assPath;
}

function formatAtempoChain(speed) {
  const s = Math.max(0.25, Math.min(4.0, Number(speed) || 1));
  if (Math.abs(s - 1) < 0.01) return [];
  const parts = [];
  let rem = s;
  while (rem > 2.0) {
    parts.push('atempo=2.0');
    rem /= 2.0;
  }
  while (rem < 0.5) {
    parts.push('atempo=0.5');
    rem /= 0.5;
  }
  parts.push(`atempo=${rem.toFixed(3)}`);
  return parts;
}

function startRenderJob(payload) {
  const ffmpegBin = resolveFfmpegBinary();
  if (!ffmpegBin) {
    return {
      success: false,
      error: 'FFmpeg tidak ditemukan di komputer Anda. Pastikan FFmpeg sudah terinstall (winget install Gyan.FFmpeg).',
    };
  }

  const {
    mediaItems = [],
    introMedia = null,
    audioStartMode = 'from_start',
    sfxStartMode = 'from_start',
    audioTracks = [],
    soundFxList = [],
    renderConfig = {},
    effectsConfig = {},
    spectrumConfig = null,
    textOverlays = [],
    logoConfig = null,
    timestampConfig = null,
    timestamps = [],
    masteringConfig = null,
    metadata = null,
    murotalConfig = null,
    targetDurationSec = 60,
    clientClock = null,
  } = payload;

  const validMedia = mediaItems.filter((m) => m.localPath && fs.existsSync(m.localPath));
  if (validMedia.length === 0) {
    return {
      success: false,
      error: 'Tidak ada file video/gambar valid yang siap dirender. Pastikan media utama sudah diunggah.',
    };
  }

  const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const tempFiles = [];
  let murotalSessionDir = null;
  const initLogs = [];

  const validIntro =
    introMedia && introMedia.localPath && fs.existsSync(introMedia.localPath) ? introMedia : null;
  let introProbe = null;
  let introEffDur = 0;
  if (validIntro) {
    const introSpd = Math.max(0.25, Math.min(4.0, Number(validIntro.speed) || 1));
    if (validIntro.type === 'video') {
      const p = probeMediaFile(validIntro.localPath);
      const vSt = p?.streams?.find((s) => s.codec_type === 'video') || {};
      const vMeta = extractVideoStreamMeta(vSt);
      const aSt = p?.streams?.find((s) => s.codec_type === 'audio') || null;
      const rawDur = parseFloat(p?.format?.duration || vSt.duration || validIntro.duration || '5') || 5;
      introEffDur = Math.max(0.5, rawDur / introSpd);
      introProbe = {
        hasAudio: Boolean(aSt),
        width: vMeta.width,
        height: vMeta.height,
        needsForcedScale: vMeta.needsForcedScale,
        pixFmt: (vSt.pix_fmt || '').toLowerCase(),
        colorRange: (vSt.color_range || '').toLowerCase(),
        colorTransfer: (vSt.color_transfer || '').toLowerCase(),
        colorSpace: (vSt.color_space || '').toLowerCase(),
        colorPrimaries: (vSt.color_primaries || '').toLowerCase(),
        rawDur,
        effDur: introEffDur,
        speed: introSpd,
      };
    } else {
      const rawDur = Math.max(1, finiteNum(validIntro.duration, 5));
      introEffDur = Math.max(0.5, rawDur / introSpd);
      introProbe = { hasAudio: false, width: 0, height: 0, needsForcedScale: true, pixFmt: '', colorRange: 'pc', colorTransfer: '', colorSpace: '', colorPrimaries: '', rawDur, effDur: introEffDur, speed: introSpd };
    }
    initLogs.push(
      `[INTRO] ${validIntro.type === 'video' ? 'Video' : 'Gambar'} Intro Standalone aktif di depan (${introEffDur.toFixed(1)} dtk, putar 1x tanpa loop).`
    );
  }

  const introMusicDelayMs =
    validIntro && audioStartMode === 'after_intro' ? Math.round(introEffDur * 1000) : 0;
  const introSfxDelayMs =
    validIntro && sfxStartMode === 'after_intro' ? Math.round(introEffDur * 1000) : 0;
  const getIntroVolume = (v) => {
    if (!v || v.isMuted) return 0;
    const val = typeof v.volume === 'number' ? v.volume : Number(v.volume);
    return Number.isFinite(val) ? Math.max(0, Math.min(2, val)) : 1.0;
  };
  const introHasOriginalAudio = Boolean(
    validIntro && validIntro.type === 'video' && getIntroVolume(validIntro) > 0.005 && introProbe?.hasAudio
  );
  let resolvedIntroSeamlessFadeDur = 0;

  const outputDir = renderConfig.outputFolder && renderConfig.outputFolder.trim()
    ? path.resolve(renderConfig.outputFolder.trim())
    : path.join(os.homedir(), process.platform === 'darwin' ? 'Movies' : 'Videos', 'Loopizz_Exports');

  fs.mkdirSync(outputDir, { recursive: true });

  const safeBaseName = (renderConfig.outputFilename || 'Loopizz_Pro_Output').replace(/[<>:"/\\|?*]+/g, '_');
  const ext = (renderConfig.containerFormat || 'mp4').toLowerCase();
  const outputPath = path.join(outputDir, `${safeBaseName}.${ext}`);

  const durationSec = Math.max(1, Math.round(targetDurationSec || 60));

  const videoInputs = validMedia.filter((m) => m.type === 'video');
  const getVideoVolume = (v) => {
    if (!v || v.isMuted) return 0;
    const val = typeof v.volume === 'number' ? v.volume : Number(v.volume);
    return Number.isFinite(val) ? Math.max(0, Math.min(2, val)) : 1.0;
  };
  const validAudio = audioTracks.filter((a) => !a.isMuted && a.localPath && fs.existsSync(a.localPath));
  const validSfx = soundFxList.filter((s) => !s.isMuted && s.localPath && fs.existsSync(s.localPath));

  const enforceSdrYuv420p = renderConfig.pixelColorStandard !== 'auto';
  const isStrictLiveYtCbr = renderConfig.compressionMode === 'cbr';
  const isHardNonSdrProbe = (vp) => {
    if (!vp) return false;
    const pf = (vp.pixFmt || '').toLowerCase();
    const ct = (vp.colorTransfer || '').toLowerCase();
    const cs = (vp.colorSpace || '').toLowerCase();
    const cp = (vp.colorPrimaries || '').toLowerCase();
    if (pf && pf !== 'yuv420p' && pf !== 'yuvj420p') return true;
    if (ct.includes('2084') || ct.includes('std-b67') || cs.includes('2020') || cp.includes('2020')) return true;
    return false;
  };
  const isNonSdrOrFullRangeProbe = (vp) => {
    if (!vp) return false;
    if (isHardNonSdrProbe(vp)) return true;
    const pf = (vp.pixFmt || '').toLowerCase();
    const cr = (vp.colorRange || '').toLowerCase();
    if (pf && pf !== 'yuv420p') return true;
    if (cr === 'pc' || cr === 'jpeg') return true;
    return false;
  };
  const sdrColorOutputArgs = enforceSdrYuv420p
    ? ['-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709']
    : [];

  // Probe all video inputs to prevent black-screen codec/resolution/DTS mismatch in stream copy
  const videoProbes = videoInputs.map((v) => {
    const p = probeMediaFile(v.localPath);
    const vStream = p?.streams?.find((s) => s.codec_type === 'video') || {};
    const vMeta = extractVideoStreamMeta(vStream);
    const aStream = p?.streams?.find((s) => s.codec_type === 'audio') || null;
    const dur = parseFloat(p?.format?.duration || vStream.duration || v.duration || '10') || 10;
    return {
      item: v,
      codec: (vStream.codec_name || '').toLowerCase(),
      pixFmt: (vStream.pix_fmt || '').toLowerCase(),
      colorRange: (vStream.color_range || '').toLowerCase(),
      colorTransfer: (vStream.color_transfer || '').toLowerCase(),
      colorSpace: (vStream.color_space || '').toLowerCase(),
      colorPrimaries: (vStream.color_primaries || '').toLowerCase(),
      width: vMeta.width,
      height: vMeta.height,
      needsForcedScale: vMeta.needsForcedScale,
      hasRotation: vMeta.hasRotation,
      sar: vMeta.sar,
      duration: dur,
      hasAudio: Boolean(aStream),
      audioCodec: (aStream?.codec_name || '').toLowerCase(),
    };
  });

  const videoProbeByItem = new Map(videoProbes.map((vp) => [vp.item, vp]));
  const activeVideoAudioProbes = videoProbes.filter((vp) => vp.hasAudio && getVideoVolume(vp.item) > 0.005);
  const hasActiveMainVideoAudio = activeVideoAudioProbes.length > 0;
  if (hasActiveMainVideoAudio) {
    initLogs.push(
      `[AUDIO VIDEO] Suara asli video aktif (${activeVideoAudioProbes.length} klip) akan ikut dirender${
        validAudio.length + validSfx.length > 0 ? ' & digabung (mix) bersama Musik/SFX' : ''
      }.`
    );
  } else if (videoInputs.some((v) => getVideoVolume(v) > 0.005)) {
    initLogs.push('[AUDIO VIDEO] Info: Video sumber tidak memiliki track audio (video bisu/tanpa suara).');
  }

  const hasPotentialAudio =
    validAudio.length > 0 ||
    validSfx.length > 0 ||
    introHasOriginalAudio ||
    hasActiveMainVideoAudio;
  const hasSpectrumOverlay = Boolean(spectrumConfig && spectrumConfig.enabled && hasPotentialAudio);
  const useHeavyFftSpectrum = hasSpectrumOverlay && spectrumConfig.renderMode === 'audio_reactive';
  const useFastLoopSpectrum = hasSpectrumOverlay && !useHeavyFftSpectrum;
  const activeTexts = Array.isArray(textOverlays)
    ? textOverlays.filter((t) => t && String(t.text || '').trim() !== '')
    : [];
  const hasTextOverlays = activeTexts.length > 0;
  const hasTimestampOverlay = Boolean(
    timestampConfig && timestampConfig.enabled && ((Array.isArray(timestamps) && timestamps.length > 0) || validAudio.length > 0)
  );
  const hasBeatZoom = Boolean(effectsConfig && effectsConfig.beatReactiveZoom);
  const beatZoomStrength = Math.max(
    0.015,
    Math.min(0.25, (Number(effectsConfig?.beatZoomIntensity) || 1.06) - 1)
  );
  const hasVisualFilter = Boolean(
    effectsConfig && ((effectsConfig.filterStyle && effectsConfig.filterStyle !== 'none') || effectsConfig.vignette || hasBeatZoom)
  );
  const hasParticleEffect = Boolean(
    effectsConfig && effectsConfig.particleType && effectsConfig.particleType !== 'none'
  );
  const hasLogoOverlay = Boolean(
    logoConfig &&
    logoConfig.enabled &&
    logoConfig.localPath &&
    fs.existsSync(logoConfig.localPath)
  );

  const ffmpegSupportsAss = supportsAssFilter(ffmpegBin);
  const murotalCues = Array.isArray(murotalConfig?.cues) ? murotalConfig.cues : [];
  const murotalStyle = murotalConfig?.styleConfig || null;
  const murotalSubtitleMode = murotalConfig?.subtitleMode === 'softsub' ? 'softsub' : 'hardsub';
  const hasMurotalAnySub = Boolean(murotalConfig?.subtitleEnabled && murotalCues.length > 0);
  const hasMurotalAssFallbackSoftsub = Boolean(hasMurotalAnySub && murotalSubtitleMode === 'hardsub' && !murotalConfig?.sessionId && !ffmpegSupportsAss);
  const hasMurotalSoftsub = Boolean(hasMurotalAnySub && (murotalSubtitleMode === 'softsub' || hasMurotalAssFallbackSoftsub));
  const hasMurotalPngHardsub = Boolean(
    hasMurotalAnySub && murotalSubtitleMode === 'hardsub' && murotalConfig?.sessionId
  );
  const hasMurotalAssHardsub = Boolean(
    hasMurotalAnySub && murotalSubtitleMode === 'hardsub' && !murotalConfig?.sessionId && ffmpegSupportsAss
  );
  const hasMurotalSubtitle = hasMurotalPngHardsub || hasMurotalAssHardsub;
  if (hasMurotalAssFallbackSoftsub) {
    initLogs.push('[INFO] Build FFmpeg ini belum mendukung filter libass (ass=) -> subtitle Murotal otomatis dialihkan ke Softsub + .srt agar render bebas error.');
  }
  const murotalDim = hasMurotalAnySub
    ? Math.max(0, Math.min(0.85, finiteNum(murotalStyle?.videoDimOpacity, 0)))
    : 0;
  const hasMurotalDim = murotalDim > 0.01;
  const hasMurotalAudioFx = Boolean(
    murotalStyle?.audioEffectEnabled &&
      murotalStyle?.audioEffectPreset &&
      murotalStyle.audioEffectPreset !== 'original'
  );
  const hasMurotalAudioZeroClick = Boolean(
    (hasMurotalAnySub || hasMurotalAudioFx) && murotalStyle?.audioZeroClick
  );
  const hasMurotalAudioProcessing = hasMurotalAudioFx || hasMurotalAudioZeroClick;

  const hasVideoSpeedChange = videoInputs.some((v) => Math.abs((finiteNum(v.speed, 1) || 1) - 1) > 0.01);
  const hasSeamlessTransition = Boolean(effectsConfig && effectsConfig.seamlessTransition);
  const hasIntroSeamless = Boolean(effectsConfig && effectsConfig.introSeamlessTransition);
  const hasAudioCrossfade = Boolean(effectsConfig && effectsConfig.audioCrossfade);
  const crossfadeDuration = Math.max(0.4, Math.min(4.0, finiteNum(effectsConfig?.crossfadeDuration, 1.5) || 1.5));
  const introCrossfadeRequested = Math.max(0.3, Math.min(4.0, finiteNum(effectsConfig?.introCrossfadeDuration ?? effectsConfig?.crossfadeDuration, 1.5) || 1.5));

  const compressionMode = renderConfig.compressionMode || 'visually_lossless';
  const requestedVideoCodec =
    renderConfig.videoCodec === 'hevc' || compressionMode === 'hevc_ultra' ? 'hevc' : 'h264';
  const useHevc = requestedVideoCodec === 'hevc' && ext !== 'webm';
  if (requestedVideoCodec === 'hevc' && ext === 'webm') {
    initLogs.push('[INFO] Format WebM tidak mendukung HEVC (H.265). Gunakan MP4/MKV/MOV agar langsung merender codec HEVC (H.265).');
  }

  const singleNonLoopingVideo =
    videoProbes.length === 1 && validMedia.length === 1 && durationSec <= videoProbes[0].duration + 0.5;
  const effectiveSeamlessForCopy = hasSeamlessTransition && !singleNonLoopingVideo;

  // Check if Stream Copy (-c:v copy) is genuinely safe & playable
  let canSafeStreamCopy = Boolean(renderConfig.useStreamCopyIfPossible) && videoInputs.length > 0 && validMedia.length === videoInputs.length && !validIntro;
  let streamCopyHasHevc = false;
  if (renderConfig.useStreamCopyIfPossible && validIntro) {
    initLogs.push('[INTRO] Video/Gambar Intro aktif -> menggunakan Pipeline Intro 1x + Loop Media.');
  } else if (canSafeStreamCopy && (hasSpectrumOverlay || hasTextOverlays || hasLogoOverlay || hasTimestampOverlay || hasMurotalSubtitle || hasMurotalDim || hasVisualFilter || hasParticleEffect || hasBeatZoom || hasVideoSpeedChange || effectiveSeamlessForCopy)) {
    canSafeStreamCopy = false;
    initLogs.push(
      hasMurotalSoftsub
        ? '[HYBRID STREAM COPY] Mode Pre-Bake 1 Siklus HD + Stream Copy (-c:v copy) + Softsub Murotal Sinkron Audio aktif!'
        : '[AUTO-FIX] Efek Visual / Seamless Crossfade / Dim / Partikel / Spektrum / Teks / Filter / Speed aktif -> dialihkan ke Hybrid Pre-Bake + Stream Copy / Re-Encode HD.'
    );
  } else if (canSafeStreamCopy && videoProbes.length > 0) {
    const first = videoProbes[0];
    const isMp4OrMov = ext === 'mp4' || ext === 'mov';
    const isMkv = ext === 'mkv';
    const isWebm = ext === 'webm';

    const nonHevcForHevcTarget = useHevc ? videoProbes.find((vp) => vp.codec !== 'hevc') : null;
    const incompatibleCodec = videoProbes.find((vp) => {
      if (!vp.codec) return true;
      if (isMp4OrMov && !['h264', 'hevc'].includes(vp.codec)) return true;
      if (isMkv && !['h264', 'hevc', 'vp8', 'vp9', 'av1'].includes(vp.codec)) return true;
      if (isWebm && !['vp8', 'vp9', 'av1'].includes(vp.codec)) return true;
      if (vp.pixFmt.includes('10') || vp.pixFmt.includes('12')) return true;
      if (enforceSdrYuv420p && (isStrictLiveYtCbr ? isNonSdrOrFullRangeProbe(vp) : isHardNonSdrProbe(vp))) return true;
      return false;
    });

    const mismatchedMulti = videoProbes.some(
      (vp) => vp.codec !== first.codec || vp.width !== first.width || vp.height !== first.height || vp.hasRotation !== first.hasRotation || vp.sar !== first.sar
    );

    if (nonHevcForHevcTarget) {
      canSafeStreamCopy = false;
      initLogs.push(
        `[CODEC HEVC] Target output adalah HEVC (H.265) sedangkan sumber masih ${nonHevcForHevcTarget.codec || 'non-HEVC'} -> langsung encode ke HEVC (H.265 · tag hvc1) via Pre-Bake 1 Siklus + Stream Copy tanpa perlu konversi manual!`
      );
    } else if (incompatibleCodec) {
      canSafeStreamCopy = false;
      const reasonTag = (isStrictLiveYtCbr ? isNonSdrOrFullRangeProbe(incompatibleCodec) : isHardNonSdrProbe(incompatibleCodec))
        ? `${incompatibleCodec.pixFmt || 'unknown'}${incompatibleCodec.colorRange === 'pc' || incompatibleCodec.colorRange === 'jpeg' ? ' Full-Range/yuvj420p' : ''}`
        : `${incompatibleCodec.codec || 'unknown'} ${incompatibleCodec.pixFmt}`;
      initLogs.push(
        `[AUTO-FIX] Video sumber (${reasonTag}) tidak kompatibel untuk Stream Copy standar yuv420p (8-bit SDR) ke .${ext}. Otomatis dialihkan ke Re-Encode ${useHevc ? 'HEVC (H.265)' : 'H.264'} yuv420p (TV Range BT.709).`
      );
    } else if (mismatchedMulti) {
      canSafeStreamCopy = false;
      initLogs.push(
        `[AUTO-FIX] Resolusi/codec antar klip video berbeda. Otomatis menyatukan via Re-Encode ${useHevc ? 'HEVC (H.265)' : 'H.264'} yuv420p agar visual mulus.`
      );
    } else {
      streamCopyHasHevc = videoProbes.some((vp) => vp.codec === 'hevc');
      if (streamCopyHasHevc) {
        initLogs.push('[CODEC HEVC] Sumber video sudah HEVC (H.265) -> langsung Stream Copy (-c:v copy -tag:v hvc1) tanpa re-encode!');
      }
    }
  }

  // Probe effective durations & codecs of music tracks (respecting timeline trims & speed)
  const audioTrackMeta = validAudio.map((a) => {
    const p = probeMediaFile(a.localPath);
    const aStream = p?.streams?.find((s) => s.codec_type === 'audio') || {};
    const rawDur = Math.max(0.5, parseFloat(p?.format?.duration || a.duration || '180') || 180);
    const tStart = Math.max(0, Math.min(rawDur - 0.1, finiteNum(a.trimStartSec, 0)));
    const rawTEnd = finiteNum(a.trimEndSec, 0);
    const tEnd = rawTEnd > tStart + 0.1 ? Math.min(rawDur, rawTEnd) : rawDur;
    const rawSpd = finiteNum(a.speed, 1.0);
    const spd = Math.max(0.25, Math.min(4.0, rawSpd > 0 ? rawSpd : 1.0));
    const effDur = Math.max(0.5, (tEnd - tStart) / spd);
    return { track: a, rawDur, tStart, tEnd, spd, effDur, codec: (aStream.codec_name || '').toLowerCase() };
  });
  const totalBgmDur = audioTrackMeta.reduce((acc, m) => acc + m.effDur, 0);

  // Build Audio-Synced Murotal Timeline (.srt sidecar + ASS Turbo Hardsub builder + Softsub track)
  const earlyResMap = {
    '1080p': { w: 1920, h: 1080 },
    '4k': { w: 3840, h: 2160 },
    '720p': { w: 1280, h: 720 },
    vertical_shorts: { w: 1080, h: 1920 },
    square: { w: 1080, h: 1080 },
  };
  const earlyTargetRes = earlyResMap[renderConfig.resolutionPreset] || { w: 1920, h: 1080 };

  const formatSrtTime = (secVal) => {
    const msTotal = Math.max(0, Math.round(secVal * 1000));
    const hh = Math.floor(msTotal / 3600000);
    const mm = Math.floor((msTotal % 3600000) / 60000);
    const ss = Math.floor((msTotal % 60000) / 1000);
    const ms = msTotal % 1000;
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
  };
  const formatAssTime = (secVal) => {
    const csTotal = Math.max(0, Math.round(secVal * 100));
    const hh = Math.floor(csTotal / 360000);
    const mm = Math.floor((csTotal % 360000) / 6000);
    const ss = Math.floor((csTotal % 6000) / 100);
    const cs = csTotal % 100;
    return `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  };
  const hexToAssBgr = (hex, fallback = '&H00FFFFFF') => {
    const clean = String(hex || '').replace('#', '').trim();
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
    const rr = clean.slice(0, 2);
    const gg = clean.slice(2, 4);
    const bb = clean.slice(4, 6);
    return `&H00${bb}${gg}${rr}`.toUpperCase();
  };
  const escAssTxt = (s) =>
    String(s || '')
      .replace(/\\/g, '\\\\')
      .replace(/\{/g, '\\{')
      .replace(/\}/g, '\\}')
      .replace(/\r?\n/g, '\\N');

  const resolveMurotalAssFonts = () => {
    const reqAr = String(murotalStyle?.arabicFont || '').split(',')[0].replace(/['"]/g, '').trim();
    const reqTr = String(murotalStyle?.translationFont || '').split(',')[0].replace(/['"]/g, '').trim();
    if (process.platform === 'linux') {
      // Linux containers ship Noto Naskh Arabic & DejaVu Sans (supports full Qur'an Harakat + RTL shaping via libass/fribidi)
      const arFont = /kufi/i.test(reqAr)
        ? 'Noto Kufi Arabic'
        : /nastaliq/i.test(reqAr)
        ? 'Noto Nastaliq Urdu'
        : 'Noto Naskh Arabic';
      const trFont = /mono/i.test(reqTr) ? 'DejaVu Sans Mono' : /serif/i.test(reqTr) ? 'DejaVu Serif' : 'DejaVu Sans';
      return { arFont, trFont };
    }
    if (process.platform === 'darwin') {
      return { arFont: reqAr || 'Geeza Pro', trFont: reqTr || 'Helvetica Neue' };
    }
    return { arFont: reqAr || 'Traditional Arabic', trFont: reqTr || 'Segoe UI' };
  };

  const buildMurotalAssFile = (cuesSlice, destAssPath, playW = earlyTargetRes.w, playH = earlyTargetRes.h) => {
    const { arFont, trFont } = resolveMurotalAssFonts();
    const isPortrait = playH > playW;
    const baseArPx = Math.round((isPortrait ? playW * 0.068 : playH * 0.062));
    const baseTrPx = Math.round((isPortrait ? playW * 0.036 : playH * 0.034));
    const arSize = Math.max(24, Math.min(180, Math.round((Number(murotalStyle?.arabicSize || 60) / 60) * baseArPx)));
    const trSize = Math.max(18, Math.min(110, Math.round((Number(murotalStyle?.translationSize || 55) / 55) * baseTrPx)));
    const arColor = hexToAssBgr(murotalStyle?.arabicColor || '#FFFFFF', '&H00FFFFFF');
    const trColor = hexToAssBgr(murotalStyle?.translationColor || '#FDE68A', '&H008AE6FD');
    const divColor = hexToAssBgr(murotalStyle?.dividerColor || '#F59E0B', '&H000B9EF5');
    const arPosY = Math.round((Math.max(8, Math.min(92, Number(murotalStyle?.arabicPosY || 72))) / 100) * playH);
    const trPosY = Math.round((Math.max(10, Math.min(96, Number(murotalStyle?.translationPosY || 86))) / 100) * playH);
    const divPosY = Math.round((Math.max(10, Math.min(94, Number(murotalStyle?.dividerPosY || 80))) / 100) * playH);
    const cx = Math.round(playW / 2);
    const marginX = Math.max(48, Math.round(playW * 0.06));
    const arOutline = Math.max(2, Math.round(playH * 0.0028 * 10) / 10);
    const trOutline = Math.max(1.5, Math.round(playH * 0.0022 * 10) / 10);
    const useFade = murotalStyle?.animation !== 'none';
    const fadTag = useFade ? '\\fad(150,150)' : '';
    const showDivider = Boolean(
      murotalStyle?.dividerEnabled && murotalStyle?.dividerStyle && murotalStyle.dividerStyle !== 'none'
    );
    const divHalfW = Math.max(40, Math.round(((Number(murotalStyle?.dividerSize || 65) / 100) * (playW * 0.55)) / 2));
    const divHalfH = Math.max(1, Math.round(playH * 0.0016));

    const assLines = [
      '[Script Info]',
      'ScriptType: v4.00+',
      `PlayResX: ${playW}`,
      `PlayResY: ${playH}`,
      'WrapStyle: 0',
      'ScaledBorderAndShadow: yes',
      '',
      '[V4+ Styles]',
      'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
      `Style: Arabic,${arFont},${arSize},${arColor},&H000000FF,&H00000000,&H90000000,1,0,0,0,100,100,0,0,1,${arOutline},1.5,5,${marginX},${marginX},24,1`,
      `Style: Translation,${trFont},${trSize},${trColor},&H000000FF,&H00000000,&H90000000,0,0,0,0,100,100,0,0,1,${trOutline},1.2,5,${marginX},${marginX},20,1`,
      `Style: Divider,${trFont},20,${divColor},&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1`,
      '',
      '[Events]',
      'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ];

    for (const c of cuesSlice) {
      const st = formatAssTime(c.startSec);
      const en = formatAssTime(c.endSec);
      if (c.arabic) {
        assLines.push(`Dialogue: 2,${st},${en},Arabic,,0,0,0,,{\\an5\\pos(${cx},${arPosY})${fadTag}}${escAssTxt(c.arabic)}`);
      }
      if (showDivider && (c.arabic || c.translation)) {
        assLines.push(
          `Dialogue: 1,${st},${en},Divider,,0,0,0,,{\\an5\\pos(${cx},${divPosY})${fadTag}\\alpha&H40&\\p1}m ${-divHalfW} ${-divHalfH} l ${divHalfW} ${-divHalfH} ${divHalfW} ${divHalfH} ${-divHalfW} ${divHalfH}{\\p0}`
        );
      }
      if (c.translation) {
        assLines.push(`Dialogue: 1,${st},${en},Translation,,0,0,0,,{\\an5\\pos(${cx},${trPosY})${fadTag}}${escAssTxt(c.translation)}`);
      }
    }

    fs.writeFileSync(destAssPath, '\uFEFF' + assLines.join('\r\n') + '\r\n', 'utf8');
    return destAssPath;
  };

  let murotalSyncedCues = [];
  let murotalSoftsubInfo = null;
  if (hasMurotalAnySub) {
    const introDelaySec = introMusicDelayMs / 1000;
    const primaryAudMeta = audioTrackMeta[0] || null;
    const audTrimStart = primaryAudMeta ? primaryAudMeta.tStart : 0;
    const audSpeed = primaryAudMeta ? primaryAudMeta.spd : 1.0;
    const audStartOffset = primaryAudMeta ? Math.max(0, Number(primaryAudMeta.track?.startOffsetSec || 0)) : 0;
    const singleAudioCycleDur = totalBgmDur > 0.5 ? totalBgmDur : (primaryAudMeta?.effDur || durationSec);

    const baseMapped = murotalCues
      .filter((c) => Number(c?.endSec) > Number(c?.startSec))
      .map((c) => {
        const relS = (Number(c.startSec) - audTrimStart) / audSpeed + audStartOffset;
        const relE = (Number(c.endSec) - audTrimStart) / audSpeed + audStartOffset;
        return {
          relS: Math.max(0, relS),
          relE,
          arabic: String(c.arabic || '').trim(),
          translation: String(c.translation || '').trim(),
          label: String(c.label || '').trim(),
        };
      })
      .filter((c) => c.relE > 0.05 && (c.arabic || c.translation || c.label))
      .sort((a, b) => a.relS - b.relS);

    const syncedCues = [];
    const maxLoops = singleAudioCycleDur > 1 ? Math.min(500, Math.max(1, Math.ceil((durationSec - introDelaySec) / singleAudioCycleDur))) : 1;
    for (let loopIdx = 0; loopIdx < maxLoops; loopIdx++) {
      const cycleBase = introDelaySec + loopIdx * singleAudioCycleDur;
      if (cycleBase >= durationSec - 0.05) break;
      for (const item of baseMapped) {
        const s = cycleBase + item.relS;
        const e = Math.min(durationSec, cycleBase + item.relE);
        if (s >= durationSec - 0.05 || e <= s + 0.05) continue;
        syncedCues.push({
          startSec: s,
          endSec: e,
          arabic: item.arabic,
          translation: item.translation,
          label: item.label,
        });
      }
    }

    // Enforce strictly monotonic, non-overlapping timestamps for flawless MP4 mov_text, ASS & SRT sync
    syncedCues.sort((a, b) => a.startSec - b.startSec);
    const cleanCues = [];
    let prevEnd = 0;
    for (const c of syncedCues) {
      const s = Math.max(prevEnd, c.startSec);
      const e = Math.min(durationSec, Math.max(s + 0.12, c.endSec));
      if (e <= s + 0.05 || s >= durationSec - 0.02) continue;
      cleanCues.push({ ...c, startSec: s, endSec: e });
      prevEnd = e;
    }

    murotalSyncedCues = cleanCues;

    if (cleanCues.length > 0) {
      const srtBlocks = cleanCues.map((c, idx) => {
        const lines = [];
        if (c.arabic) lines.push(`\u202B${c.arabic}\u202C`);
        if (c.translation) lines.push(c.translation);
        if (lines.length === 0 && c.label) lines.push(c.label);
        return `${idx + 1}\r\n${formatSrtTime(c.startSec)} --> ${formatSrtTime(c.endSec)}\r\n${lines.join('\r\n')}`;
      });
      const companionSrtPath = outputPath.replace(/\.[^.\\/]+$/, '') + '.srt';
      try {
        fs.writeFileSync(companionSrtPath, '\uFEFF' + srtBlocks.join('\r\n\r\n') + '\r\n', 'utf8');
      } catch {}

      if (hasMurotalSoftsub) {
        const tempSrtPath = path.join(os.tmpdir(), `loopizz_softsub_${jobId}.srt`);
        fs.writeFileSync(tempSrtPath, '\uFEFF' + srtBlocks.join('\r\n\r\n') + '\r\n', 'utf8');
        tempFiles.push(tempSrtPath);

        let embedPath = tempSrtPath;
        let embedCodec = ext === 'webm' ? 'webvtt' : ext === 'mkv' ? 'ass' : 'mov_text';

        if (ext === 'mkv') {
          const tempAssPath = path.join(os.tmpdir(), `loopizz_softsub_${jobId}.ass`);
          buildMurotalAssFile(cleanCues, tempAssPath, earlyTargetRes.w, earlyTargetRes.h);
          tempFiles.push(tempAssPath);
          embedPath = tempAssPath;
        }

        murotalSoftsubInfo = {
          embedPath,
          embedCodec,
          companionSrtPath,
          cueCount: cleanCues.length,
          loopCount: maxLoops,
          introDelaySec,
        };
        initLogs.push(
          `[SOFTSUB MUROTAL] ${cleanCues.length} cue sinkron audio${introDelaySec > 0 ? ` (+${introDelaySec.toFixed(1)}s delay intro)` : ''}${maxLoops > 1 ? ` · ${maxLoops}x loop audio` : ''} -> ditanam via -c:s ${embedCodec} & diekspor ke ${path.basename(companionSrtPath)} (tetap Hybrid Stream Copy!).`
        );
      } else if (hasMurotalAssHardsub) {
        const { arFont } = resolveMurotalAssFonts();
        initLogs.push(
          `[HARDSUB ASS TURBO] ${cleanCues.length} cue sinkron audio${introDelaySec > 0 ? ` (+${introDelaySec.toFixed(1)}s delay intro)` : ''}${maxLoops > 1 ? ` · ${maxLoops}x loop audio` : ''} -> dibakar permanen ke video via libass (${arFont}) + cadangan ${path.basename(companionSrtPath)}.`
        );
      }
    }
  }

  const injectMurotalSoftsub = (targetArgs) => {
    if (!murotalSoftsubInfo) return;
    let inputCount = 0;
    let lastInputEndIdx = -1;
    for (let i = 0; i < targetArgs.length; i++) {
      if (targetArgs[i] === '-i' && i + 1 < targetArgs.length) {
        inputCount++;
        lastInputEndIdx = i + 2;
        i++;
      }
    }
    const insertAt = lastInputEndIdx !== -1 ? lastInputEndIdx : targetArgs.length;
    targetArgs.splice(insertAt, 0, '-i', murotalSoftsubInfo.embedPath);

    // Insert subtitle map + codec + default disposition cleanly before outputPath (or at end if outputPath not pushed yet)
    const hasOutPathAtEnd = targetArgs.length > 0 && targetArgs[targetArgs.length - 1] === outputPath;
    const subOutFlags = [
      '-map',
      `${inputCount}:0`,
      '-c:s',
      murotalSoftsubInfo.embedCodec,
      '-metadata:s:s:0',
      'language=ind',
      '-metadata:s:s:0',
      'title=Murotal Qur\'an',
      '-disposition:s:0',
      'default',
    ];
    if (hasOutPathAtEnd) {
      targetArgs.splice(targetArgs.length - 1, 0, ...subOutFlags);
    } else {
      targetArgs.push(...subOutFlags);
    }
  };

  const masteringActive = Boolean(masteringConfig && masteringConfig.enabled);
  const hasTimelineTrackMods = audioTrackMeta.some(
    (m) =>
      m.tStart > 0.05 ||
      m.tEnd < m.rawDur - 0.5 ||
      Math.abs(m.spd - 1.0) > 0.01 ||
      Math.abs(Number(m.track.pan || 0)) >= 0.02 ||
      Number(m.track.lane || 0) > 0 ||
      Number(m.track.startOffsetSec || 0) > 0.05 ||
      Number(m.track.fadeInSec || 0) > 0 ||
      Number(m.track.fadeOutSec || 0) > 0
  );

  const args = ['-y'];
  let modeLabel = '';

  const appendAudioMasteringFilters = (inputTag, filterParts) => {
    if (!masteringActive || !inputTag) return inputTag;
    const chain = [];
    const has10Band =
      masteringConfig.eq31 !== undefined ||
      masteringConfig.eq62 !== undefined ||
      masteringConfig.eq1000 !== undefined;

    const eqBands = has10Band
      ? [
          { f: 32, w: 1.2, g: Number(masteringConfig.eq31 || 0) },
          { f: 63, w: 1.4, g: Number(masteringConfig.eq62 || 0) },
          { f: 125, w: 1.4, g: Number(masteringConfig.eq125 || 0) },
          { f: 250, w: 1.4, g: Number(masteringConfig.eq250 || 0) },
          { f: 500, w: 1.4, g: Number(masteringConfig.eq500 || 0) },
          { f: 1000, w: 1.4, g: Number(masteringConfig.eq1000 || 0) },
          { f: 2000, w: 1.4, g: Number(masteringConfig.eq2000 || 0) },
          { f: 4000, w: 1.4, g: Number(masteringConfig.eq4000 || 0) },
          { f: 8000, w: 1.4, g: Number(masteringConfig.eq8000 || 0) },
          { f: 16000, w: 1.2, g: Number(masteringConfig.eq16000 || 0) },
        ]
      : [
          { f: 60, w: 0.9, g: Number(masteringConfig.eq60 || 0) },
          { f: 230, w: 1.1, g: Number(masteringConfig.eq230 || 0) },
          { f: 910, w: 1.1, g: Number(masteringConfig.eq910 || 0) },
          { f: 3600, w: 1.1, g: Number(masteringConfig.eq3600 || 0) },
          { f: 14000, w: 0.9, g: Number(masteringConfig.eq14000 || 0) },
        ];
    eqBands.forEach((b) => {
      const safeGain = Math.max(-18, Math.min(18, finiteNum(b.g, 0)));
      if (Math.abs(safeGain) >= 0.1) {
        chain.push(`equalizer=f=${b.f}:t=q:w=${b.w}:g=${safeGain.toFixed(1)}`);
      }
    });

    const sWidth = finiteNum(masteringConfig.stereoWidth, 1.0);
    const sPan = finiteNum(masteringConfig.stereoPan, 0);
    if (Math.abs(sWidth - 1.0) >= 0.02 || Math.abs(sPan) >= 0.02) {
      const clampedW = Math.max(0.016, Math.min(2, sWidth)).toFixed(3);
      const clampedPan = Math.max(-1, Math.min(1, sPan)).toFixed(3);
      chain.push(`stereotools=mlev=1.0:slev=${clampedW}:balance_in=${clampedPan}`);
    }

    const gainDb = Math.max(-24, Math.min(24, finiteNum(masteringConfig.masterGainDb, 0)));
    if (Math.abs(gainDb) >= 0.1) {
      chain.push(`volume=${gainDb.toFixed(1)}dB`);
    }

    if (masteringConfig.limiterEnabled) {
      chain.push('alimiter=limit=0.95:attack=5:release=50');
    }

    if (chain.length === 0) return inputTag;
    filterParts.push(`${inputTag}${chain.join(',')}[amastered]`);
    initLogs.push('[MASTERING] Equalizer 10-Band, Stereo Pad, Pan & Dynamics Mastering aktif di hasil render audio.');
    return '[amastered]';
  };

  const buildTrackFilterChain = (inIdx, meta, outLabel) => {
    const parts = [`[${inIdx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo`];
    const hasTrim = (meta.tStart > 0.05 || meta.tEnd < meta.rawDur - 0.5) && meta.tEnd > meta.tStart + 0.05;
    if (hasTrim) {
      parts.push(`atrim=start=${meta.tStart.toFixed(2)}:end=${meta.tEnd.toFixed(2)},asetpts=PTS-STARTPTS`);
    }
    const tempoParts = formatAtempoChain(meta.spd);
    if (tempoParts.length > 0) parts.push(...tempoParts);
    const fadeIn = Math.max(0, Math.min(30, finiteNum(meta.track.fadeInSec, 0)));
    if (fadeIn > 0.05 && meta.effDur > fadeIn) {
      parts.push(`afade=t=in:st=0:d=${fadeIn.toFixed(2)}`);
    }
    const fadeOut = Math.max(0, Math.min(30, finiteNum(meta.track.fadeOutSec, 0)));
    if (fadeOut > 0.05 && meta.effDur > fadeOut) {
      parts.push(`afade=t=out:st=${Math.max(0, meta.effDur - fadeOut).toFixed(2)}:d=${fadeOut.toFixed(2)}`);
    }
    const vol = Math.max(0, Math.min(3.0, finiteNum(meta.track.volume, 1.0)));
    parts.push(`volume=${vol.toFixed(2)}`);
    const panVal = Math.max(-1, Math.min(1, finiteNum(meta.track.pan, 0)));
    if (Math.abs(panVal) >= 0.02) {
      parts.push(`stereotools=balance_in=${panVal.toFixed(2)}`);
    }
    return `${parts.join(',')}[${outLabel}]`;
  };

  const sfxProbeMeta = validSfx.map((sfx) => {
    const p = probeMediaFile(sfx.localPath);
    const rawDur = Math.max(0.2, parseFloat(p?.format?.duration || sfx.duration || '30') || 30);
    const tStart = Math.max(0, Math.min(rawDur - 0.1, finiteNum(sfx.trimStartSec, 0)));
    const rawTEnd = finiteNum(sfx.trimEndSec, 0);
    const tEnd = rawTEnd > tStart + 0.1 ? Math.min(rawDur, rawTEnd) : rawDur;
    const rawSpd = finiteNum(sfx.speed, 1.0);
    const spd = Math.max(0.25, Math.min(4.0, rawSpd > 0 ? rawSpd : 1.0));
    const effDur = Math.max(0.2, (tEnd - tStart) / spd);
    const startOffset = Math.max(0, finiteNum(sfx.startOffsetSec, 0));
    return { sfx, rawDur, tStart, tEnd, spd, effDur, startOffset };
  });

  const computeOneLoopAudioDuration = () => {
    if (audioTrackMeta.length > 0) {
      const lm = new Map();
      audioTrackMeta.forEach((m) => {
        const ln = Math.max(0, Number(m.track.lane || 0));
        if (!lm.has(ln)) lm.set(ln, []);
        lm.get(ln).push(m);
      });
      let maxEnd = 0;
      lm.forEach((metas) => {
        const offset = Math.max(0, Number(metas[0]?.track?.startOffsetSec || 0));
        let dur = metas[0]?.effDur || 0;
        for (let k = 1; k < metas.length; k++) {
          const nextD = metas[k].effDur || 0;
          const fade = hasAudioCrossfade ? Math.min(crossfadeDuration, dur * 0.4, nextD * 0.4) : 0;
          dur += nextD - (fade >= 0.15 ? fade : 0);
        }
        maxEnd = Math.max(maxEnd, offset + dur);
      });
      if (maxEnd > 0.2) return maxEnd;
    }
    const maxSfxEnd = sfxProbeMeta.reduce((mx, s) => Math.max(mx, s.startOffset + s.effDur), 0);
    return Math.max(0.5, maxSfxEnd || durationSec);
  };

  const oneLoopAudioDurSec = computeOneLoopAudioDuration();

  if (validIntro) {
    if (validAudio.length > 0) {
      initLogs.push(
        introMusicDelayMs > 0
          ? `[AUDIO INTRO] Musik utama dimulai SETELAH Intro selesai (+${(introMusicDelayMs / 1000).toFixed(1)}s).`
          : '[AUDIO INTRO] Musik utama langsung dimulai dari detik pertama (0s) bersama Intro.'
      );
    }
    if (validSfx.length > 0) {
      initLogs.push(
        introSfxDelayMs > 0
          ? `[SFX INTRO] Audio FX dimulai SETELAH Intro selesai (+${(introSfxDelayMs / 1000).toFixed(1)}s).`
          : '[SFX INTRO] Audio FX langsung dimulai dari detik pertama (0s) bersama Intro.'
      );
    }
    if (introHasOriginalAudio) {
      initLogs.push(`[INTRO AUDIO] Suara asli Video Intro aktif pada 0..${introEffDur.toFixed(1)}s.`);
    }
  }

  let cachedMainVidAudFlacPath = null;
  const buildMainVideoAudioGraph = (startIdx, filterParts, targetArgs = args) => {
    if (!hasActiveMainVideoAudio) return { nextIdx: startIdx, tag: '' };
    let idx = startIdx;
    let baseLoopTag = '';

    if (validMedia.length === 1 && videoInputs.length === 1 && videoProbes[0]?.hasAudio) {
      const primaryVid = validMedia[0];
      const vp0 = videoProbes[0];
      const vidVol = getVideoVolume(primaryVid);
      const vidSpd = Math.max(0.25, Math.min(4.0, Number(primaryVid.speed) || 1));
      const effVidDur = Math.max(0.5, vp0.duration / vidSpd);
      const tempoChain = formatAtempoChain(vidSpd);
      const loopFade = !canSafeStreamCopy && hasSeamlessTransition && effVidDur > 1.8
        ? Math.min(crossfadeDuration, effVidDur * 0.32)
        : 0;

      if (loopFade >= 0.3 && effVidDur - 2 * loopFade >= 0.3 && effVidDur <= 90) {
        targetArgs.push('-i', primaryVid.localPath);
        const aParts = [
          `[${idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo`,
          ...tempoChain,
        ];
        if (Math.abs(vidVol - 1.0) >= 0.02) aParts.push(`volume=${vidVol.toFixed(2)}`);
        aParts.push(`atrim=0:duration=${effVidDur.toFixed(3)},apad=whole_dur=${effVidDur.toFixed(3)},asetpts=PTS-STARTPTS`);
        filterParts.push(`${aParts.join(',')}[vaud_src_raw]`);
        const cycDur = effVidDur - loopFade;
        const exactSamples = Math.min(90 * 48000, Math.max(24000, Math.round(cycDur * 48000)));
        filterParts.push(
          '[vaud_src_raw]asplit=2[vaud_s1][vaud_s2]',
          `[vaud_s1]atrim=start=${loopFade.toFixed(3)}:end=${effVidDur.toFixed(3)},asetpts=PTS-STARTPTS[vaud_sm]`,
          `[vaud_s2]atrim=start=0:end=${loopFade.toFixed(3)},asetpts=PTS-STARTPTS[vaud_sh]`,
          `[vaud_sm][vaud_sh]acrossfade=d=${loopFade.toFixed(3)}:c1=tri:c2=tri[vaud_scyc]`,
          `[vaud_scyc]aloop=loop=-1:size=${exactSamples},asetpts=N/(48000*TB)[vaud_main_lp]`
        );
      } else {
        targetArgs.push('-stream_loop', '-1', '-i', primaryVid.localPath);
        const aParts = [
          `[${idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo`,
          ...tempoChain,
        ];
        if (Math.abs(vidVol - 1.0) >= 0.02) aParts.push(`volume=${vidVol.toFixed(2)}`);
        filterParts.push(`${aParts.join(',')}[vaud_main_lp]`);
      }
      idx++;
      baseLoopTag = '[vaud_main_lp]';
    } else {
      // Multi-clip media sequence (multiple videos or mixed videos + images): keep exact audio sync per clip!
      const buildMultiClipOneCycle = (cStartIdx, cFilters, cArgs) => {
        let cIdx = cStartIdx;
        const segTags = [];
        const segDurs = [];
        validMedia.forEach((m, i) => {
          const spd = Math.max(0.25, Math.min(4.0, Number(m.speed) || 1));
          if (m.type === 'video') {
            const vp = videoProbeByItem.get(m);
            const clipDur = Math.max(0.8, (vp?.duration || Number(m.duration) || 10) / spd);
            const vol = getVideoVolume(m);
            if (vp?.hasAudio && vol > 0.005) {
              cArgs.push('-i', m.localPath);
              const aParts = [
                `[${cIdx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo`,
                ...formatAtempoChain(spd),
              ];
              if (Math.abs(vol - 1.0) >= 0.02) aParts.push(`volume=${vol.toFixed(2)}`);
              aParts.push(`atrim=0:duration=${clipDur.toFixed(3)},apad=whole_dur=${clipDur.toFixed(3)},asetpts=PTS-STARTPTS`);
              cFilters.push(`${aParts.join(',')}[vma_${i}]`);
              cIdx++;
            } else {
              cFilters.push(`anullsrc=r=48000:cl=stereo,atrim=0:duration=${clipDur.toFixed(3)},asetpts=PTS-STARTPTS[vma_${i}]`);
            }
            segDurs.push(clipDur);
          } else {
            const rawClipDur = Math.max(2, Number(m.duration) || 8);
            const estDur = Math.max(1, rawClipDur / spd);
            const imgFrames = Math.max(2, Math.round(estDur * (renderConfig.fps || 30)));
            const clipDur = imgFrames / (renderConfig.fps || 30);
            cFilters.push(`anullsrc=r=48000:cl=stereo,atrim=0:duration=${clipDur.toFixed(3)},asetpts=PTS-STARTPTS[vma_${i}]`);
            segDurs.push(clipDur);
          }
          segTags.push(`[vma_${i}]`);
        });

        let seqTag = segTags[0];
        let seqDur = segDurs[0];
        if (segTags.length > 1) {
          if (!canSafeStreamCopy && hasSeamlessTransition) {
            const builtXf = buildBalancedAcrossfadeChain(segTags, segDurs, crossfadeDuration, 'vma_xf', cFilters);
            seqTag = builtXf.tag;
            seqDur = builtXf.dur;
          } else {
            cFilters.push(`${segTags.join('')}concat=n=${segTags.length}:v=0:a=1[vma_seq]`);
            seqTag = '[vma_seq]';
            seqDur = segDurs.reduce((a, b) => a + b, 0);
          }
        }

        const loopFade = !canSafeStreamCopy && hasSeamlessTransition && seqDur > 2.0
          ? Math.min(crossfadeDuration, seqDur * 0.3)
          : 0;
        let cycTag = seqTag;
        let cycDur = seqDur;
        if (loopFade >= 0.3 && seqDur - 2 * loopFade >= 0.4) {
          cycDur = seqDur - loopFade;
          cFilters.push(
            `${seqTag}asplit=2[vma_ls1][vma_ls2]`,
            `[vma_ls1]atrim=start=${loopFade.toFixed(3)}:end=${seqDur.toFixed(3)},asetpts=PTS-STARTPTS[vma_lm]`,
            `[vma_ls2]atrim=start=0:end=${loopFade.toFixed(3)},asetpts=PTS-STARTPTS[vma_lh]`,
            `[vma_lm][vma_lh]acrossfade=d=${loopFade.toFixed(3)}:c1=tri:c2=tri[vma_lcyc]`
          );
          cycTag = '[vma_lcyc]';
        }
        return { nextIdx: cIdx, cycTag, cycDur };
      };

      const estCycleDur = validMedia.reduce((acc, m) => {
        const spd = Math.max(0.25, Math.min(4.0, Number(m.speed) || 1));
        if (m.type === 'video') {
          const vp = videoProbeByItem.get(m);
          return acc + Math.max(0.8, (vp?.duration || Number(m.duration) || 10) / spd);
        }
        return acc + Math.max(1, (Math.max(2, Number(m.duration) || 8)) / spd);
      }, 0);

      if (estCycleDur <= 90) {
        const built = buildMultiClipOneCycle(idx, filterParts, targetArgs);
        idx = built.nextIdx;
        const exactSamples = Math.min(90 * 48000, Math.max(24000, Math.round(built.cycDur * 48000)));
        filterParts.push(`${built.cycTag}aloop=loop=-1:size=${exactSamples},asetpts=N/(48000*TB)[vaud_main_lp]`);
        baseLoopTag = '[vaud_main_lp]';
      } else {
        if (!cachedMainVidAudFlacPath) {
          cachedMainVidAudFlacPath = path.join(os.tmpdir(), `loopizz_vidaud_${jobId}.flac`);
          tempFiles.push(cachedMainVidAudFlacPath);
          const bakeArgs = ['-y'];
          const bakeFilters = [];
          const built = buildMultiClipOneCycle(0, bakeFilters, bakeArgs);
          bakeArgs.push(
            '-filter_threads',
            '0',
            '-filter_complex_threads',
            '0',
            '-filter_complex',
            bakeFilters.join(';'),
            '-map',
            built.cycTag,
            '-t',
            built.cycDur.toFixed(3),
            '-c:a',
            'flac',
            '-compression_level',
            '0',
            '-ac',
            '2',
            '-ar',
            '48000',
            cachedMainVidAudFlacPath
          );
          prepSteps.push({
            args: bakeArgs,
            filePath: cachedMainVidAudFlacPath,
            loopDur: built.cycDur,
            label: 'Pre-Bake 1 Siklus Suara Asli Video (FLAC)',
          });
        }
        targetArgs.push('-stream_loop', '-1', '-i', cachedMainVidAudFlacPath);
        filterParts.push(`[${idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[vaud_main_lp]`);
        idx++;
        baseLoopTag = '[vaud_main_lp]';
      }
    }

    if (validIntro && introEffDur > 0.05) {
      const fadeOff = resolvedIntroSeamlessFadeDur >= 0.25 ? resolvedIntroSeamlessFadeDur : 0;
      const dMs = Math.max(0, Math.round((introEffDur - fadeOff) * 1000));
      const postParts = [];
      if (fadeOff >= 0.25) postParts.push(`afade=t=in:st=0:d=${fadeOff.toFixed(3)}`);
      if (dMs > 50) postParts.push(`adelay=${dMs}|${dMs}`);
      if (postParts.length > 0) {
        filterParts.push(`${baseLoopTag}${postParts.join(',')}[vaud_main]`);
        return { nextIdx: idx, tag: '[vaud_main]' };
      }
    }

    return { nextIdx: idx, tag: baseLoopTag };
  };

  const buildRawAudioGraph = (startInputIndex, filterParts, targetArgs = args, opts = {}) => {
    const singleLoopOnly = Boolean(opts.singleLoopOnly);
    const loopSfxInSingleCycle = Boolean(opts.loopSfxInSingleCycle);
    const skipIntroDelay = Boolean(opts.skipIntroDelay);
    const skipIntroMediaAudio = Boolean(opts.skipIntroMediaAudio);
    const skipMainVideoAudio = Boolean(opts.skipMainVideoAudio);
    const effMusicDelayMs = skipIntroDelay ? 0 : introMusicDelayMs;
    const effSfxDelayMs = skipIntroDelay ? 0 : introSfxDelayMs;
    const includeIntroOrigAudio = !skipIntroMediaAudio && introHasOriginalAudio;
    const includeMainVideoAudio = !skipMainVideoAudio && hasActiveMainVideoAudio;

    const totalAudioInputs =
      audioTrackMeta.length +
      sfxProbeMeta.length +
      (includeIntroOrigAudio ? 1 : 0) +
      (includeMainVideoAudio ? 1 : 0);
    if (totalAudioInputs === 0) return { nextIdx: startInputIndex, finalAudioTag: '' };

    let nextIdx = startInputIndex;
    const mixTags = [];
    const musicMixTags = [];
    let hasInfiniteAudioStream = false;

    const applyAudioSeamlessLoop = (srcTag, durSec, outTag, idKey) => {
      const fade = Math.min(crossfadeDuration, durSec * 0.35);
      const maxAloopSamples = 90 * 48000;
      if (hasAudioCrossfade && durSec > 2.2 && durSec <= 90 && fade >= 0.25 && durSec - 2 * fade >= 0.3) {
        const splitA = `asl_a_${idKey}`;
        const splitB = `asl_b_${idKey}`;
        const mainTag = `asl_m_${idKey}`;
        const headTag = `asl_h_${idKey}`;
        const cycTag = `asl_c_${idKey}`;
        const cycleDur = durSec - fade;
        const exactSamples = Math.min(maxAloopSamples, Math.max(24000, Math.ceil(cycleDur * 48000)));
        filterParts.push(`${srcTag}asplit=2[${splitA}][${splitB}]`);
        filterParts.push(`[${splitA}]atrim=start=${fade.toFixed(3)}:end=${durSec.toFixed(3)},asetpts=PTS-STARTPTS[${mainTag}]`);
        filterParts.push(`[${splitB}]atrim=start=0:end=${fade.toFixed(3)},asetpts=PTS-STARTPTS[${headTag}]`);
        filterParts.push(`[${mainTag}][${headTag}]acrossfade=d=${fade.toFixed(3)}:c1=tri:c2=tri[${cycTag}]`);
        filterParts.push(`[${cycTag}]aloop=loop=-1:size=${exactSamples},asetpts=N/(48000*TB)[${outTag}]`);
      } else if (durSec <= 90) {
        const exactSamples = Math.min(maxAloopSamples, Math.max(24000, Math.ceil(durSec * 48000)));
        filterParts.push(`${srcTag}aloop=loop=-1:size=${exactSamples},asetpts=N/(48000*TB)[${outTag}]`);
      } else {
        filterParts.push(`${srcTag}anull[${outTag}]`);
      }
      hasInfiniteAudioStream = true;
    };

    if (!singleLoopOnly && audioTrackMeta.length === 1 && !hasTimelineTrackMods) {
      const singleMeta = audioTrackMeta[0];
      if (hasAudioCrossfade && !hasMurotalAnySub && singleMeta.effDur > 2.2 && singleMeta.effDur <= 90 && durationSec > singleMeta.effDur) {
        targetArgs.push('-i', singleMeta.track.localPath);
        filterParts.push(buildTrackFilterChain(nextIdx, singleMeta, 'abgm_src'));
        applyAudioSeamlessLoop('[abgm_src]', singleMeta.effDur, 'abgm', 'single');
        initLogs.push(`[AUDIO] Seamless Audio Loop Crossfade (${Math.min(crossfadeDuration, singleMeta.effDur * 0.35).toFixed(1)}s) aktif.`);
      } else {
        targetArgs.push('-stream_loop', '-1', '-i', singleMeta.track.localPath);
        filterParts.push(buildTrackFilterChain(nextIdx, singleMeta, 'abgm'));
        hasInfiniteAudioStream = true;
      }
      musicMixTags.push('[abgm]');
      nextIdx++;
    } else if (audioTrackMeta.length >= 1) {
      const laneMap = new Map();
      audioTrackMeta.forEach((meta) => {
        const ln = Math.max(0, Number(meta.track.lane || 0));
        if (!laneMap.has(ln)) laneMap.set(ln, []);
        laneMap.get(ln).push(meta);
      });

      const sortedLanes = Array.from(laneMap.keys()).sort((a, b) => a - b);
      sortedLanes.forEach((laneNum, laneIdx) => {
        const rawLaneMetas = laneMap.get(laneNum);
        const rawLaneDur = rawLaneMetas.reduce((acc, m) => acc + m.effDur, 0);
        const firstOffsetMs = Math.round(Math.max(0, Number(rawLaneMetas[0]?.track.startOffsetSec || 0)) * 1000);

        // Single-track long audio with zero trim/speed uses -stream_loop -1 directly when Mastering OFF
        const singleLongNoTrim =
          !singleLoopOnly &&
          rawLaneMetas.length === 1 &&
          rawLaneMetas[0].tStart <= 0.05 &&
          rawLaneMetas[0].tEnd >= rawLaneMetas[0].rawDur - 0.5 &&
          Math.abs(rawLaneMetas[0].spd - 1.0) <= 0.01 &&
          firstOffsetMs <= 50 &&
          rawLaneDur > 90;

        if (singleLongNoTrim) {
          targetArgs.push('-stream_loop', '-1', '-i', rawLaneMetas[0].track.localPath);
          const tag = `am_l${laneNum}_inf`;
          filterParts.push(buildTrackFilterChain(nextIdx, rawLaneMetas[0], tag));
          musicMixTags.push(`[${tag}]`);
          hasInfiniteAudioStream = true;
          nextIdx++;
          return;
        }

        let laneMetas = rawLaneMetas;
        let expandedWithoutAloop = false;
        if (!singleLoopOnly && laneIdx === 0 && rawLaneDur > 90 && rawLaneDur + firstOffsetMs / 1000 < durationSec + 1) {
          const repeatPlaylists = Math.min(200, Math.max(1, Math.ceil((durationSec + 2) / Math.max(1, rawLaneDur))));
          if (repeatPlaylists > 1) {
            laneMetas = [];
            for (let rc = 0; rc < repeatPlaylists; rc++) {
              laneMetas.push(...rawLaneMetas);
            }
            expandedWithoutAloop = true;
          }
        }

        const laneFilterTags = [];
        laneMetas.forEach((meta, i) => {
          targetArgs.push('-i', meta.track.localPath);
          const tag = `am_l${laneNum}_${i}`;
          filterParts.push(buildTrackFilterChain(nextIdx, meta, tag));
          laneFilterTags.push(`[${tag}]`);
          nextIdx++;
        });

        let baseLaneTag = laneFilterTags[0];
        let laneDur = laneMetas[0].effDur;

        if (laneFilterTags.length > 1) {
          if (hasAudioCrossfade) {
            const builtLaneXf = buildBalancedAcrossfadeChain(
              laneFilterTags,
              laneMetas.map((m) => m.effDur),
              crossfadeDuration,
              `axf_l${laneNum}`,
              filterParts
            );
            baseLaneTag = builtLaneXf.tag;
            laneDur = builtLaneXf.dur;
            initLogs.push(`[AUDIO] Crossfade ${crossfadeDuration.toFixed(1)}s antar lagu di Track A1-${laneNum + 1} aktif.`);
          } else {
            const cTag = `aconcat_l${laneNum}`;
            filterParts.push(`${laneFilterTags.join('')}concat=n=${laneFilterTags.length}:v=0:a=1[${cTag}]`);
            baseLaneTag = `[${cTag}]`;
            laneDur = laneMetas.reduce((acc, m) => acc + m.effDur, 0);
          }
        }

        if (firstOffsetMs > 50) {
          const dTag = `adelay_l${laneNum}`;
          filterParts.push(`${baseLaneTag}adelay=${firstOffsetMs}|${firstOffsetMs}[${dTag}]`);
          baseLaneTag = `[${dTag}]`;
        }

        if (!singleLoopOnly && laneIdx === 0 && !expandedWithoutAloop && laneDur + firstOffsetMs / 1000 < durationSec + 1) {
          if (firstOffsetMs <= 50 && laneDur <= 90) {
            applyAudioSeamlessLoop(baseLaneTag, laneDur, 'abgm', `lane${laneNum}`);
          } else if (laneDur <= 90) {
            const totalCycleDur = laneDur + firstOffsetMs / 1000;
            const exactSamples = Math.min(90 * 48000, Math.max(24000, Math.ceil(totalCycleDur * 48000)));
            filterParts.push(`${baseLaneTag}aloop=loop=-1:size=${exactSamples},asetpts=N/(48000*TB)[abgm]`);
            hasInfiniteAudioStream = true;
          } else {
            musicMixTags.push(baseLaneTag);
            return;
          }
          musicMixTags.push('[abgm]');
        } else {
          if (expandedWithoutAloop) hasInfiniteAudioStream = true;
          musicMixTags.push(baseLaneTag);
        }
      });
    }

    // Apply single one-time Intro delay to music tracks AFTER looping/concat when 'after_intro' is selected
    musicMixTags.forEach((mTag, mIdx) => {
      if (effMusicDelayMs > 50) {
        const dOut = `abgm_idly_${mIdx}`;
        filterParts.push(`${mTag}adelay=${effMusicDelayMs}|${effMusicDelayMs}[${dOut}]`);
        mixTags.push(`[${dOut}]`);
      } else {
        mixTags.push(mTag);
      }
    });

    sfxProbeMeta.forEach((sm, i) => {
      const { sfx, rawDur, tStart, tEnd, spd, effDur, startOffset } = sm;
      const sfxMeta = { track: sfx, rawDur, tStart, tEnd, spd, effDur };
      let sfxOutTag = `[asfx_${i}]`;

      if (!singleLoopOnly || loopSfxInSingleCycle) {
        // Mastering OFF (including 1-cycle audio+SFX pre-bake): ALL active Sound FX auto-loop cleanly across the cycle/duration
        const hasTrim = tStart > 0.05 || tEnd < rawDur - 0.5;
        const hasSpeed = Math.abs(spd - 1.0) > 0.01;
        const hasFade = Number(sfx.fadeInSec || 0) > 0.05 || Number(sfx.fadeOutSec || 0) > 0.05;

        if (!hasTrim && !hasSpeed && !hasFade && startOffset <= 0.05) {
          targetArgs.push('-stream_loop', '-1', '-i', sfx.localPath);
          filterParts.push(buildTrackFilterChain(nextIdx, sfxMeta, `asfx_${i}`));
          hasInfiniteAudioStream = true;
        } else if (effDur <= 90) {
          targetArgs.push('-i', sfx.localPath);
          filterParts.push(buildTrackFilterChain(nextIdx, sfxMeta, `asfx_raw_${i}`));
          const loopSamples = Math.max(24000, Math.round(effDur * 48000));
          filterParts.push(`[asfx_raw_${i}]aloop=loop=-1:size=${loopSamples},asetpts=N/(48000*TB)[asfx_${i}]`);
          hasInfiniteAudioStream = true;
        } else {
          targetArgs.push('-stream_loop', '-1', '-i', sfx.localPath);
          filterParts.push(buildTrackFilterChain(nextIdx, sfxMeta, `asfx_${i}`));
          hasInfiniteAudioStream = true;
        }

        if (effSfxDelayMs > 50) {
          filterParts.push(`[asfx_${i}]adelay=${effSfxDelayMs}|${effSfxDelayMs}[asfx_id_${i}]`);
          sfxOutTag = `[asfx_id_${i}]`;
        }
      } else {
        // Mastering ON: manual bounded placement strictly inside 1 Loop [startOffset .. startOffset + effDur]
        targetArgs.push('-i', sfx.localPath);
        filterParts.push(buildTrackFilterChain(nextIdx, sfxMeta, `asfx_raw_${i}`));
        const delayMs = Math.round(startOffset * 1000) + effSfxDelayMs;
        if (delayMs > 50) {
          filterParts.push(`[asfx_raw_${i}]adelay=${delayMs}|${delayMs}[asfx_${i}]`);
        } else {
          filterParts.push(`[asfx_raw_${i}]anull[asfx_${i}]`);
        }
      }
      mixTags.push(sfxOutTag);
      nextIdx++;
    });

    if (includeIntroOrigAudio) {
      targetArgs.push('-i', validIntro.localPath);
      const introVol = getIntroVolume(validIntro);
      const introATempo = formatAtempoChain(introProbe.speed);
      const introAParts = [
        `[${nextIdx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo`,
        ...introATempo,
      ];
      if (Math.abs(introVol - 1.0) >= 0.02) introAParts.push(`volume=${introVol.toFixed(2)}`);
      introAParts.push(`atrim=0:duration=${introEffDur.toFixed(3)},asetpts=PTS-STARTPTS`);
      if (hasIntroSeamless) {
        const iAFade = Math.min(introCrossfadeRequested, introEffDur * 0.45);
        if (iAFade >= 0.25 && introEffDur - iAFade >= 0.25) {
          introAParts.push(`afade=t=out:st=${Math.max(0, introEffDur - iAFade).toFixed(3)}:d=${iAFade.toFixed(3)}`);
        }
      }
      filterParts.push(`${introAParts.join(',')}[aintro_orig]`);
      mixTags.push('[aintro_orig]');
      nextIdx++;
    }

    if (includeMainVideoAudio) {
      const mvBuilt = buildMainVideoAudioGraph(nextIdx, filterParts, targetArgs);
      if (mvBuilt.tag) {
        mixTags.push(mvBuilt.tag);
        nextIdx = mvBuilt.nextIdx;
        hasInfiniteAudioStream = true;
      }
    }

    if (!singleLoopOnly && (audioTrackMeta.length > 0 || sfxProbeMeta.length > 0)) {
      initLogs.push(`[AUDIO] Mastering OFF: Audio & Audio FX otomatis di-loop sepanjang ${durationSec} detik.`);
    }

    let finalAudioTag = '';
    if (mixTags.length === 1) {
      finalAudioTag = mixTags[0];
    } else if (mixTags.length > 1) {
      filterParts.push(`${mixTags.join('')}amix=inputs=${mixTags.length}:duration=longest:dropout_transition=0:normalize=0[aout]`);
      finalAudioTag = '[aout]';
    }

    if (singleLoopOnly && finalAudioTag) {
      filterParts.push(
        `${finalAudioTag}atrim=0:duration=${oneLoopAudioDurSec.toFixed(3)},apad=whole_dur=${oneLoopAudioDurSec.toFixed(3)},asetpts=PTS-STARTPTS[aone_loop]`
      );
      finalAudioTag = '[aone_loop]';
    } else if (finalAudioTag && !hasInfiniteAudioStream) {
      filterParts.push(`${finalAudioTag}apad[apadded]`);
      finalAudioTag = '[apadded]';
    }

    finalAudioTag = appendAudioMasteringFilters(finalAudioTag, filterParts);
    return { nextIdx, finalAudioTag };
  };

  const fps = renderConfig.fps || 30;
  const targetAudioSr = Number(renderConfig.audioSampleRate) === 44100 ? '44100' : '48000';
  const fastAacArgs = buildFastAacArgs(ffmpegBin, renderConfig.audioBitrate || '320k', targetAudioSr);
  const canContainerCopyTs = ext === 'mp4' || ext === 'mkv' || ext === 'mov';
  const hasDynamicTimestamp = hasTimestampOverlay && timestampConfig?.mode !== 'full';

  const resolvedTimestamps = Array.isArray(timestamps) && timestamps.length > 0
    ? timestamps
    : (() => {
        let acc = 0;
        return audioTrackMeta.map((m, i) => {
          const s = acc;
          const e = acc + m.effDur;
          acc = e;
          const mins = String(Math.floor(s / 60)).padStart(2, '0');
          const secs = String(Math.floor(s % 60)).padStart(2, '0');
          return {
            trackNumber: i + 1,
            title: m.track.name || `Track ${i + 1}`,
            startSec: s,
            endSec: e,
            startFormatted: `${mins}:${secs}`,
          };
        });
      })();

  // When Audio Crossfade is ON, compute crossfade-aligned timestamps matching oneLoopAudioDurSec so Now Playing never drifts!
  const syncedCycleTimestamps = (() => {
    if (!hasAudioCrossfade || audioTrackMeta.length === 0 || hasTimelineTrackMods) {
      return resolvedTimestamps;
    }
    let curDur = 0;
    return audioTrackMeta.map((m, i) => {
      const baseMeta = resolvedTimestamps[i] || {};
      const nextDur = m.effDur;
      let startSec = 0;
      if (i === 0) {
        startSec = 0;
        curDur = nextDur;
      } else {
        const segFade = Math.min(crossfadeDuration, curDur * 0.4, nextDur * 0.4);
        const effFade = segFade >= 0.15 ? segFade : 0;
        startSec = Math.max(0, curDur - effFade * 0.5);
        curDur = curDur + nextDur - effFade;
      }
      const endSec = curDur;
      const mins = String(Math.floor(startSec / 60)).padStart(2, '0');
      const secs = String(Math.floor(startSec % 60)).padStart(2, '0');
      return {
        ...baseMeta,
        trackNumber: baseMeta.trackNumber || i + 1,
        title: baseMeta.title || m.track.name || `Track ${i + 1}`,
        startSec,
        endSec,
        startFormatted: `${mins}:${secs}`,
      };
    });
  })();

  const nowPlayingCycleDurRaw = syncedCycleTimestamps.length > 0
    ? Math.max(1, Number(syncedCycleTimestamps[syncedCycleTimestamps.length - 1].endSec || 0))
    : 0;
  const nowPlayingCycleDur = nowPlayingCycleDurRaw > 0
    ? Math.max(1, Math.round(nowPlayingCycleDurRaw * fps) / fps)
    : 0;

  // Full-duration static texts (watermark/title across entire video) can safely bake once into Mode A cycle!
  const allTextsArePermanent =
    hasTextOverlays &&
    activeTexts.every(
      (t) =>
        Number(t.startSec || 0) <= 0.25 &&
        Number(t.startSec || 0) + Number(t.durationSec || 0) >= durationSec - 1.0
    );
  const noDynamicTexts = !hasTextOverlays || allTextsArePermanent;

  const vid0ForNowPlaying = validMedia.length === 1 && validMedia[0].type === 'video' ? (videoProbes[0] || null) : null;
  const vid0EffDurForNp = vid0ForNowPlaying
    ? (vid0ForNowPlaying.duration || 0) / Math.max(0.25, Math.min(4.0, finiteNum(validMedia[0].speed, 1) || 1))
    : 0;
  const estNpVideoCycleDur = (() => {
    if (validMedia.length !== 1) return 0;
    const isTempFilterNp = effectsConfig?.filterStyle === 'film_grain' || effectsConfig?.filterStyle === 'vhs_glitch';
    if (validMedia[0].type === 'image') return isTempFilterNp ? 4.0 : 3.0;
    if (vid0EffDurForNp < 0.5) return 0;
    if (hasSeamlessTransition && vid0EffDurForNp > 1.8) {
      const lf = Math.min(crossfadeDuration, vid0EffDurForNp * 0.32);
      if (lf >= 0.3 && vid0EffDurForNp - 2 * lf >= 0.3) return vid0EffDurForNp - lf;
    }
    return vid0EffDurForNp;
  })();

  // Shared Track-Tile planner estimate: checks unique tiles (with exact frame-rounded bridge deduplication across playlist loops)
  const estimateTrackTileStats = (totDur, cycDur, tsList, offsetSec) => {
    const safeCyc = Math.max(0.5, Number(cycDur) || 1);
    const totalBlocks = Math.ceil((totDur - 0.005) / safeCyc);
    if (totalBlocks < 4 || totalBlocks > 3600 || !Array.isArray(tsList) || tsList.length === 0) {
      return { viable: false, totalBlocks, uniqueCount: totalBlocks, totalUniqueDur: totDur };
    }
    const totalPlaylistDur = Math.max(1, Number(tsList[tsList.length - 1]?.endSec || 60));
    const seen = new Map();
    for (let b = 0; b < totalBlocks; b++) {
      const bStart = b * safeCyc;
      const bEnd = Math.min(totDur, (b + 1) * safeCyc);
      const bDur = Math.max(0.1, bEnd - bStart);
      const isFullBlock = b < totalBlocks - 1 && Math.abs(bDur - safeCyc) < 0.02;
      let key = '';
      if (!isFullBlock) {
        key = `tail_${b}`;
      } else if (offsetSec > 0.05 && bEnd <= offsetSec - 0.02) {
        key = 'pre_intro';
      } else if (offsetSec > 0.05 && bStart < offsetSec + 0.02) {
        key = `bridge_intro_${Math.round((offsetSec - bStart) * fps)}`;
      } else {
        const cycStartIdx = Math.max(0, Math.floor((bStart - offsetSec - 0.5) / totalPlaylistDur));
        const cycEndIdx = Math.max(cycStartIdx, Math.floor((bEnd - offsetSec + 0.5) / totalPlaylistDur));
        const overlaps = [];
        for (let cyc = cycStartIdx; cyc <= cycEndIdx; cyc++) {
          const cycBase = offsetSec + cyc * totalPlaylistDur;
          for (let ti = 0; ti < tsList.length; ti++) {
            const t = tsList[ti];
            const sSec = cycBase + Math.max(0, Number(t.startSec || 0));
            const eSec = Math.min(totDur + 0.5, cycBase + Math.max(Number(t.startSec || 0) + 0.5, Number(t.endSec || 10)));
            if (eSec > bStart + 0.02 && sSec < bEnd - 0.02) {
              overlaps.push({ ti, sSec, eSec });
            }
          }
        }
        if (overlaps.length === 1 && overlaps[0].sSec <= bStart + 0.015 && overlaps[0].eSec >= bEnd - 0.015) {
          key = `track_${overlaps[0].ti}`;
        } else if (overlaps.length > 0) {
          const sig = overlaps
            .map((o) => `${o.ti}_${Math.round((Math.max(bStart, o.sSec) - bStart) * fps)}_${Math.round((Math.min(bEnd, o.eSec) - bStart) * fps)}`)
            .join('_');
          key = `br_${sig}`;
        } else {
          key = `bridge_${b}`;
        }
      }
      if (!seen.has(key)) seen.set(key, bDur);
    }
    let totalUniqueDur = 0;
    for (const d of seen.values()) totalUniqueDur += d;
    const viable = totalUniqueDur <= totDur * 0.62 && totalBlocks >= seen.size + 2;
    return { viable, totalBlocks, uniqueCount: seen.size, totalUniqueDur };
  };

  const avgNpTrackDur = nowPlayingCycleDur / Math.max(1, syncedCycleTimestamps.length);
  const modeAWouldBeEligibleNp =
    !validIntro &&
    canContainerCopyTs &&
    !useHeavyFftSpectrum &&
    noDynamicTexts &&
    hasDynamicTimestamp &&
    validMedia.length === 1 &&
    (validMedia[0].type === 'image' || validMedia[0].type === 'video') &&
    nowPlayingCycleDur >= 5 &&
    nowPlayingCycleDur <= (validMedia[0].type === 'image' ? 3600 : 1800) &&
    durationSec > nowPlayingCycleDur * 1.25;
  const ttEstForRouting =
    validMedia.length === 1 &&
    timestampConfig?.mode === 'single' &&
    syncedCycleTimestamps.length >= 1 &&
    nowPlayingCycleDur > 90 &&
    durationSec >= 45 &&
    estNpVideoCycleDur >= 0.5 &&
    estNpVideoCycleDur <= 60
      ? estimateTrackTileStats(
          durationSec,
          estNpVideoCycleDur,
          syncedCycleTimestamps,
          validIntro && audioStartMode === 'after_intro'
            ? Math.max(0, Number(validIntro.duration || 0) / Math.max(0.25, Number(validIntro.speed || 1)))
            : 0
        )
      : null;

  // Route long Now Playing playlists to Track-Tile ONLY when Track-Tile is genuinely viable AND beats Mode A (never trap into full Stage 2!)
  const preferTrackTileOverModeANowPlaying = Boolean(
    ttEstForRouting &&
    ttEstForRouting.viable &&
    !hasMurotalSubtitle &&
    (!modeAWouldBeEligibleNp || ttEstForRouting.totalUniqueDur < nowPlayingCycleDur * 0.90) &&
    ((validMedia[0].type === 'image' && avgNpTrackDur >= 15) ||
      (validMedia[0].type === 'video' && vid0EffDurForNp >= 0.5 && vid0EffDurForNp <= 60 && avgNpTrackDur >= vid0EffDurForNp * 1.5 && durationSec >= Math.max(45, vid0EffDurForNp * 3.0)))
  );

  const canPreBakePlaylistNowPlaying =
    !validIntro &&
    canContainerCopyTs &&
    !useHeavyFftSpectrum &&
    noDynamicTexts &&
    hasDynamicTimestamp &&
    !preferTrackTileOverModeANowPlaying &&
    validMedia.length === 1 &&
    (validMedia[0].type === 'image' || validMedia[0].type === 'video') &&
    nowPlayingCycleDur >= 5 &&
    nowPlayingCycleDur <= (validMedia[0].type === 'image' ? 3600 : 1800) &&
    durationSec > nowPlayingCycleDur * 1.25 &&
    !(nowPlayingCycleDur > 180 &&
      durationSec <= nowPlayingCycleDur * 2.5 &&
      (os.cpus() || []).length >= 4 &&
      (hasParticleEffect || hasBeatZoom || useFastLoopSpectrum));

  const canPreBakeAmbientSfxWithCycle =
    sfxProbeMeta.length === 0 ||
    sfxProbeMeta.every((sm) => sm.startOffset <= 0.05);

  const willPreBakeAudioCycleFirst =
    masteringActive ||
    (canPreBakeAmbientSfxWithCycle &&
      (audioTrackMeta.length >= 1 || sfxProbeMeta.length >= 1) &&
      (audioTrackMeta.length > 1 ||
        sfxProbeMeta.length > 0 ||
        hasTimelineTrackMods ||
        hasAudioCrossfade ||
        (audioTrackMeta.length === 1 &&
          (audioTrackMeta[0]?.codec !== 'aac' ||
            Math.abs((validAudio[0]?.volume ?? 1) - 1) >= 0.05 ||
            !canContainerCopyTs))) &&
      oneLoopAudioDurSec >= 2 &&
      oneLoopAudioDurSec <= 3600 &&
      durationSec > oneLoopAudioDurSec * 1.2);

  const canPreBakeSpectrumPlaylist =
    !validIntro &&
    canContainerCopyTs &&
    useHeavyFftSpectrum &&
    validAudio.length > 0 &&
    !hasTimelineTrackMods &&
    noDynamicTexts &&
    !hasAudioCrossfade &&
    validMedia.length === 1 &&
    validMedia[0].type === 'image' &&
    nowPlayingCycleDur >= 5 &&
    nowPlayingCycleDur <= 900 &&
    durationSec > nowPlayingCycleDur * 1.45 &&
    (validSfx.length === 0 || (willPreBakeAudioCycleFirst && (!validIntro || introMusicDelayMs === introSfxDelayMs))) &&
    (!hasParticleEffect || Math.abs(nowPlayingCycleDur - Math.round(nowPlayingCycleDur / 4) * 4) < 0.08);

  const prepSteps = [];

  // Pre-bake Audio cleanly into AAC M4A (with Multi-Worker Parallel Turbo when eligible -> instant Stage 2 -c:a copy) OR lossless .flac (when Stage 2 needs filter mixing/re-encode)
  let audioLoopPreBake = null;
  const totalUserAudioCount = audioTrackMeta.length + sfxProbeMeta.length;
  const canPreBakeAudioWithIntro = !validIntro || introMusicDelayMs === introSfxDelayMs;
  const isAudioCycleCopyEligibleStage2 =
    (!hasMurotalAudioProcessing ||
      (!hasMurotalAudioZeroClick || durationSec > oneLoopAudioDurSec * 1.2)) &&
    canContainerCopyTs &&
    (!useHeavyFftSpectrum || canPreBakeSpectrumPlaylist);

  const canBakeDirectAacTs =
    canContainerCopyTs &&
    !introHasOriginalAudio &&
    !hasActiveMainVideoAudio &&
    introMusicDelayMs <= 50 &&
    isAudioCycleCopyEligibleStage2;

  const effectiveAudioBakeDur = Math.min(durationSec, oneLoopAudioDurSec);
  const shouldPreBakeLongAudioDirect =
    canBakeDirectAacTs &&
    canPreBakeAudioWithIntro &&
    totalUserAudioCount > 0 &&
    sfxProbeMeta.length === 0 &&
    !masteringActive &&
    !hasMurotalAudioProcessing &&
    ((audioTrackMeta.length >= 2 && effectiveAudioBakeDur >= 45) ||
      (audioTrackMeta.length === 1 &&
        effectiveAudioBakeDur >= 180 &&
        (audioTrackMeta[0]?.codec !== 'aac' ||
          Math.abs((validAudio[0]?.volume ?? 1) - 1) >= 0.05 ||
          hasTimelineTrackMods ||
          hasAudioCrossfade)));

  const shouldPreBakeAudioCycle =
    (willPreBakeAudioCycleFirst && durationSec > oneLoopAudioDurSec + 0.25) ||
    shouldPreBakeLongAudioDirect;

  if (shouldPreBakeAudioCycle && canPreBakeAudioWithIntro && totalUserAudioCount > 0) {
    const isFullLoopShorterThanTarget = durationSec > oneLoopAudioDurSec + 0.25;
    const rawTargetBakeDur = isFullLoopShorterThanTarget ? oneLoopAudioDurSec : durationSec;
    const frameAlignedAudioDur =
      isFullLoopShorterThanTarget && (canPreBakePlaylistNowPlaying || canPreBakeSpectrumPlaylist)
        ? Math.max(2, Math.round(oneLoopAudioDurSec * fps) / fps)
        : rawTargetBakeDur;

    const bakeArgs = ['-y'];
    const bakeFilters = [];
    const { finalAudioTag: bakedTag } = buildRawAudioGraph(0, bakeFilters, bakeArgs, {
      singleLoopOnly: isFullLoopShorterThanTarget,
      loopSfxInSingleCycle: !masteringActive && sfxProbeMeta.length > 0,
      skipIntroDelay: true,
      skipIntroMediaAudio: true,
      skipMainVideoAudio: true,
    });
    if (bakedTag) {
      let mapAudTag = bakedTag;
      let murotalBakedInAudioLoop = false;
      if (hasMurotalAudioProcessing && isAudioCycleCopyEligibleStage2 && !introHasOriginalAudio && !hasActiveMainVideoAudio) {
        const { buildMurotalAudioFilterChain } = require('./murotalService.cjs');
        const mAudChain = buildMurotalAudioFilterChain({
          inputTagOverride: mapAudTag,
          audioEffectEnabled: Boolean(hasMurotalAudioFx),
          audioEffectPreset: String(murotalStyle?.audioEffectPreset || 'original'),
          audioReverbMix: Number(murotalStyle?.audioReverbMix ?? 55),
          audioClarity: Number(murotalStyle?.audioClarity ?? 0),
          audioWarmth: Number(murotalStyle?.audioWarmth ?? 0),
          audioStereoWidth: Number(murotalStyle?.audioStereoWidth ?? 45),
          useAudioZeroClick: Boolean(hasMurotalAudioZeroClick),
          totalDur: frameAlignedAudioDur,
        });
        if (mAudChain.filters.length > 0) {
          bakeFilters.push(...mAudChain.filters);
          mapAudTag = mAudChain.outTag;
        }
        if (mAudChain.logs.length > 0) initLogs.push(...mAudChain.logs);
        murotalBakedInAudioLoop = true;
      }
      if (isFullLoopShorterThanTarget && Math.abs(frameAlignedAudioDur - oneLoopAudioDurSec) > 0.0005) {
        bakeFilters.push(`${mapAudTag}apad=whole_dur=${frameAlignedAudioDur.toFixed(3)},atrim=0:duration=${frameAlignedAudioDur.toFixed(3)},asetpts=PTS-STARTPTS[a_aligned]`);
        mapAudTag = '[a_aligned]';
      }
      bakeArgs.push('-filter_threads', '0', '-filter_complex_threads', '0', '-filter_complex', bakeFilters.join(';'));
      if (canBakeDirectAacTs) {
        const tempAudioLoopM4a = path.join(os.tmpdir(), `loopizz_audloop_${jobId}.m4a`);
        tempFiles.push(tempAudioLoopM4a);
        bakeArgs.push(
          '-map',
          mapAudTag,
          '-t',
          frameAlignedAudioDur.toFixed(3),
          ...fastAacArgs,
          '-f',
          'mp4',
          tempAudioLoopM4a
        );

        // Build optional Parallel Multi-Worker Audio Pre-Bake Plan (scales AAC encoding across CPU cores -> 2.5x–6x faster!)
        let parallelAudioPlan = null;
        const audCpuCount = (os.cpus() || []).length || 1;
        const allLaneZero =
          audioTrackMeta.length > 0 &&
          audioTrackMeta.every((m) => Math.max(0, Number(m.track.lane || 0)) === 0) &&
          Math.max(0, Number(audioTrackMeta[0]?.track?.startOffsetSec || 0)) <= 0.05;
        const canParallelizeAudio =
          audCpuCount >= 2 &&
          allLaneZero &&
          sfxProbeMeta.length === 0 &&
          !masteringActive &&
          !hasMurotalAudioProcessing &&
          Math.abs(frameAlignedAudioDur - rawTargetBakeDur) <= 0.01;

        if (canParallelizeAudio) {
          // Only include tracks needed to cover frameAlignedAudioDur when playlist exceeds target duration
          let activeMetas = audioTrackMeta;
          if (!isFullLoopShorterThanTarget && audioTrackMeta.length > 1) {
            const trimmed = [];
            let accDur = 0;
            for (let ti = 0; ti < audioTrackMeta.length; ti++) {
              const m = audioTrackMeta[ti];
              trimmed.push(m);
              if (ti === 0) {
                accDur = m.effDur;
              } else {
                const sf = hasAudioCrossfade ? Math.min(crossfadeDuration, audioTrackMeta[ti - 1].effDur * 0.4, m.effDur * 0.4) : 0;
                accDur += m.effDur - (sf >= 0.15 ? sf : 0);
              }
              if (accDur >= frameAlignedAudioDur + 1.5) break;
            }
            if (trimmed.length >= 1) activeMetas = trimmed;
          }

          const desiredAudWorkers = audCpuCount >= 8 ? 4 : audCpuCount >= 4 ? 3 : 2;

          if (activeMetas.length >= 2 && frameAlignedAudioDur >= 45) {
            const wCount = Math.min(desiredAudWorkers, activeMetas.length);
            const totalActiveDur = activeMetas.reduce((s, m) => s + m.effDur, 0);
            const targetPerWorker = totalActiveDur / wCount;
            const groups = [];
            let curGroup = [];
            let curDurSum = 0;
            for (let i = 0; i < activeMetas.length; i++) {
              curGroup.push(activeMetas[i]);
              curDurSum += activeMetas[i].effDur;
              const remainingTracks = activeMetas.length - 1 - i;
              const remainingGroups = wCount - groups.length - 1;
              if (remainingGroups > 0 && (curDurSum >= targetPerWorker || remainingTracks === remainingGroups)) {
                groups.push(curGroup);
                curGroup = [];
                curDurSum = 0;
              }
            }
            if (curGroup.length > 0) groups.push(curGroup);

            if (groups.length >= 2) {
              const boundaryFades = [];
              for (let g = 0; g < groups.length - 1; g++) {
                const leftLast = groups[g][groups[g].length - 1];
                const rightFirst = groups[g + 1][0];
                const bf = hasAudioCrossfade
                  ? Math.min(crossfadeDuration, leftLast.effDur * 0.4, rightFirst.effDur * 0.4)
                  : 0;
                boundaryFades.push(bf >= 0.15 ? bf : 0);
              }

              const workerTasks = groups.map((grp, gIdx) => {
                const prevFade = gIdx > 0 ? boundaryFades[gIdx - 1] : 0;
                const nextFade = gIdx < groups.length - 1 ? boundaryFades[gIdx] : 0;
                const chunkOutPath = path.join(os.tmpdir(), `loopizz_audw_${jobId}_${gIdx}.m4a`);
                tempFiles.push(chunkOutPath);

                const wArgs = ['-y'];
                const wFilters = [];
                const wTags = [];
                const wDurs = [];
                let wInIdx = 0;

                grp.forEach((meta, k) => {
                  wArgs.push('-i', meta.track.localPath);
                  const baseTag = `w_${gIdx}_${k}`;
                  wFilters.push(buildTrackFilterChain(wInIdx, meta, baseTag));
                  if (k === 0 && prevFade >= 0.15) {
                    const trimmedTag = `${baseTag}_tr`;
                    wFilters.push(`[${baseTag}]atrim=start=${prevFade.toFixed(3)},asetpts=PTS-STARTPTS[${trimmedTag}]`);
                    wTags.push(`[${trimmedTag}]`);
                    wDurs.push(Math.max(0.1, meta.effDur - prevFade));
                  } else {
                    wTags.push(`[${baseTag}]`);
                    wDurs.push(meta.effDur);
                  }
                  wInIdx++;
                });

                let grpOutTag = wTags[0];
                let grpOutDur = wDurs[0];
                if (wTags.length > 1) {
                  if (hasAudioCrossfade) {
                    const builtGrp = buildBalancedAcrossfadeChain(wTags, wDurs, crossfadeDuration, `wxf_${gIdx}`, wFilters);
                    grpOutTag = builtGrp.tag;
                    grpOutDur = builtGrp.dur;
                  } else {
                    const cTag = `wcat_${gIdx}`;
                    wFilters.push(`${wTags.join('')}concat=n=${wTags.length}:v=0:a=1[${cTag}]`);
                    grpOutTag = `[${cTag}]`;
                    grpOutDur = wDurs.reduce((a, b) => a + b, 0);
                  }
                }

                if (nextFade >= 0.15) {
                  const nextMeta = groups[gIdx + 1][0];
                  const headReadSec = (nextMeta.tStart + nextFade * nextMeta.spd + 2.5).toFixed(3);
                  wArgs.push('-t', headReadSec, '-i', nextMeta.track.localPath);
                  const headRawTag = `w_${gIdx}_nhraw`;
                  const headTrimTag = `w_${gIdx}_nhead`;
                  wFilters.push(buildTrackFilterChain(wInIdx, nextMeta, headRawTag));
                  wFilters.push(`[${headRawTag}]atrim=start=0:end=${nextFade.toFixed(3)},asetpts=PTS-STARTPTS[${headTrimTag}]`);
                  const joinedTag = `w_${gIdx}_joined`;
                  wFilters.push(`${grpOutTag}[${headTrimTag}]acrossfade=d=${nextFade.toFixed(3)}:c1=tri:c2=tri[${joinedTag}]`);
                  grpOutTag = `[${joinedTag}]`;
                  wInIdx++;
                }

                wArgs.push(
                  '-filter_threads',
                  '1',
                  '-filter_complex_threads',
                  '1',
                  '-filter_complex',
                  wFilters.join(';'),
                  '-map',
                  grpOutTag,
                  '-vn',
                  ...fastAacArgs,
                  '-f',
                  'mp4',
                  chunkOutPath
                );

                return { args: wArgs, outPath: chunkOutPath, estDur: Math.max(0.5, grpOutDur) };
              });

              const audConcatListPath = path.join(os.tmpdir(), `loopizz_audconcat_${jobId}.txt`);
              tempFiles.push(audConcatListPath);
              parallelAudioPlan = {
                workerCount: workerTasks.length,
                workerTasks,
                concatListPath: audConcatListPath,
                outputPath: tempAudioLoopM4a,
                targetDur: frameAlignedAudioDur,
              };
            }
          } else if (
            activeMetas.length === 1 &&
            frameAlignedAudioDur >= 180 &&
            (!hasAudioCrossfade || activeMetas[0].effDur >= durationSec) &&
            activeMetas[0].tStart <= 0.05 &&
            Math.abs(activeMetas[0].spd - 1.0) <= 0.01 &&
            Number(activeMetas[0].track.fadeInSec || 0) <= 0.05 &&
            Number(activeMetas[0].track.fadeOutSec || 0) <= 0.05
          ) {
            const m0 = activeMetas[0];
            const wCount = desiredAudWorkers;
            const segDur = frameAlignedAudioDur / wCount;
            const vol = typeof m0.track.volume === 'number' ? m0.track.volume : 1.0;
            const panVal = Math.max(-1, Math.min(1, Number(m0.track.pan || 0)));
            const afParts = ['aresample=48000', 'aformat=sample_fmts=fltp:channel_layouts=stereo', `volume=${vol.toFixed(2)}`];
            if (Math.abs(panVal) >= 0.02) afParts.push(`stereotools=balance_in=${panVal.toFixed(2)}`);

            const workerTasks = [];
            for (let gIdx = 0; gIdx < wCount; gIdx++) {
              const sStart = gIdx * segDur;
              const sLen = gIdx === wCount - 1 ? Math.max(0.5, frameAlignedAudioDur - sStart) : segDur;
              const chunkOutPath = path.join(os.tmpdir(), `loopizz_audw_${jobId}_${gIdx}.m4a`);
              tempFiles.push(chunkOutPath);
              const wArgs = [
                '-y',
                '-ss',
                sStart.toFixed(3),
                '-t',
                sLen.toFixed(3),
                '-i',
                m0.track.localPath,
                '-vn',
                '-af',
                afParts.join(','),
                ...fastAacArgs,
                '-f',
                'mp4',
                chunkOutPath,
              ];
              workerTasks.push({ args: wArgs, outPath: chunkOutPath, estDur: sLen });
            }
            const audConcatListPath = path.join(os.tmpdir(), `loopizz_audconcat_${jobId}.txt`);
            tempFiles.push(audConcatListPath);
            parallelAudioPlan = {
              workerCount: workerTasks.length,
              workerTasks,
              concatListPath: audConcatListPath,
              outputPath: tempAudioLoopM4a,
              targetDur: frameAlignedAudioDur,
            };
          }
        }

        audioLoopPreBake = {
          args: bakeArgs,
          filePath: tempAudioLoopM4a,
          loopDur: frameAlignedAudioDur,
          isCopyReadyTs: true,
          needsAdtsBsf: false,
          murotalBaked: murotalBakedInAudioLoop,
          parallelAudioPlan,
          label: parallelAudioPlan
            ? `Pre-Bake Paralel ${parallelAudioPlan.workerCount}x Audio Playlist (Fast AAC)`
            : 'Pre-Bake 1 Siklus Playlist Audio (Fast AAC M4A)',
        };
        prepSteps.push(audioLoopPreBake);
        initLogs.push(
          parallelAudioPlan
            ? `[AUDIO TURBO PARALEL] Memproses ${frameAlignedAudioDur.toFixed(1)}s audio dengan ${parallelAudioPlan.workerCount} worker paralel (${fastAacArgs[1] === 'aac' ? 'AAC Fast-Coder' : fastAacArgs[1]}) -> Stage 2 langsung -c:a copy!`
            : `[AUDIO ULTRA-FAST] Pre-bake audio (${frameAlignedAudioDur.toFixed(1)}s) ke ${fastAacArgs[1] === 'aac' ? 'AAC Fast-Coder' : fastAacArgs[1]} -> Stage 2 langsung -c:a copy sepanjang ${durationSec}s!`
        );
      } else {
        const tempAudioLoopFlac = path.join(os.tmpdir(), `loopizz_audloop_${jobId}.flac`);
        tempFiles.push(tempAudioLoopFlac);
        bakeArgs.push('-map', mapAudTag, '-t', frameAlignedAudioDur.toFixed(3), '-c:a', 'flac', '-compression_level', '0', '-ac', '2', '-ar', '48000', tempAudioLoopFlac);
        audioLoopPreBake = {
          args: bakeArgs,
          filePath: tempAudioLoopFlac,
          loopDur: frameAlignedAudioDur,
          isCopyReadyTs: false,
          murotalBaked: murotalBakedInAudioLoop,
          label: 'Mastering 1-Loop Audio (FLAC)',
        };
        prepSteps.push(audioLoopPreBake);
        initLogs.push(
          masteringActive
            ? `[MASTERING 1-LOOP] Mastering ON: Menggabungkan audio & FX manual dalam 1 loop (${frameAlignedAudioDur.toFixed(1)}s), lalu otomatis di-loop ke ${durationSec}s.`
            : `[AUDIO 1-LOOP] Pre-bake 1 siklus playlist (${frameAlignedAudioDur.toFixed(1)}s) ke FLAC lossless, lalu di-loop cepat ke ${durationSec}s.`
        );
      }
    }
  }

  // Helper to reuse single AAC track via 1-handle M4A remux when looped > 3 times (avoids FFmpeg 7 MPEG-TS -stream_loop SIGSEGV)
  let cachedSingleAacTsPath = null;
  const ensureSingleAacLoopSource = (trackPath, trackDur) => {
    const reps = Math.ceil((durationSec + 2) / Math.max(0.5, trackDur));
    if (!canContainerCopyTs || reps <= 3) {
      return { inputPath: trackPath, isTsInput: false };
    }
    if (!cachedSingleAacTsPath) {
      cachedSingleAacTsPath = path.join(os.tmpdir(), `loopizz_saud_${jobId}.m4a`);
      tempFiles.push(cachedSingleAacTsPath);
      const rawAdtsExt = /\.(aac|adts|ts|m2ts|mts)$/i.test(trackPath);
      const remuxAudArgs = ['-y', '-i', trackPath, '-vn', '-c:a', 'copy'];
      if (rawAdtsExt) remuxAudArgs.push('-bsf:a', 'aac_adtstoasc');
      remuxAudArgs.push('-f', 'mp4', cachedSingleAacTsPath);
      prepSteps.push({
        args: remuxAudArgs,
        filePath: cachedSingleAacTsPath,
        loopDur: Math.max(1, trackDur),
        label: 'Remux Audio AAC ke M4A',
      });
    }
    return { inputPath: cachedSingleAacTsPath, isTsInput: false };
  };

  const buildAudioInputsAndFilters = (startInputIndex, filterParts, targetArgs = args, forceSingleLoop = false) => {
    const applyMurotalAudioStep = (res) => {
      if (!forceSingleLoop && res.finalAudioTag && hasMurotalAudioProcessing) {
        const { buildMurotalAudioFilterChain } = require('./murotalService.cjs');
        const mAudChain = buildMurotalAudioFilterChain({
          inputTagOverride: res.finalAudioTag,
          audioEffectEnabled: Boolean(hasMurotalAudioFx),
          audioEffectPreset: String(murotalStyle?.audioEffectPreset || 'original'),
          audioReverbMix: Number(murotalStyle?.audioReverbMix ?? 55),
          audioClarity: Number(murotalStyle?.audioClarity ?? 0),
          audioWarmth: Number(murotalStyle?.audioWarmth ?? 0),
          audioStereoWidth: Number(murotalStyle?.audioStereoWidth ?? 45),
          useAudioZeroClick: Boolean(hasMurotalAudioZeroClick),
          totalDur: durationSec,
        });
        if (mAudChain.filters.length > 0) {
          filterParts.push(...mAudChain.filters);
          res.finalAudioTag = mAudChain.outTag;
        }
        if (mAudChain.logs.length > 0) {
          initLogs.push(...mAudChain.logs);
        }
      }
      return res;
    };

    if (audioLoopPreBake) {
      targetArgs.push('-stream_loop', '-1', '-i', audioLoopPreBake.filePath);
      let idx = startInputIndex;
      const mixTags = [];
      if (introMusicDelayMs > 50) {
        filterParts.push(`[${idx}:a]adelay=${introMusicDelayMs}|${introMusicDelayMs}[amastered_loop]`);
      } else {
        filterParts.push(`[${idx}:a]anull[amastered_loop]`);
      }
      mixTags.push('[amastered_loop]');
      idx++;
      if (introHasOriginalAudio) {
        targetArgs.push('-i', validIntro.localPath);
        const introVol = getIntroVolume(validIntro);
        const introATempo = formatAtempoChain(introProbe.speed);
        const introAParts = [
          `[${idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo`,
          ...introATempo,
        ];
        if (Math.abs(introVol - 1.0) >= 0.02) introAParts.push(`volume=${introVol.toFixed(2)}`);
        introAParts.push(`atrim=0:duration=${introEffDur.toFixed(3)},asetpts=PTS-STARTPTS`);
        if (hasIntroSeamless) {
          const iAFade = Math.min(introCrossfadeRequested, introEffDur * 0.45);
          if (iAFade >= 0.25 && introEffDur - iAFade >= 0.25) {
            introAParts.push(`afade=t=out:st=${Math.max(0, introEffDur - iAFade).toFixed(3)}:d=${iAFade.toFixed(3)}`);
          }
        }
        filterParts.push(`${introAParts.join(',')}[aintro_orig]`);
        idx++;
        mixTags.push('[aintro_orig]');
      }
      if (hasActiveMainVideoAudio) {
        const mvBuilt = buildMainVideoAudioGraph(idx, filterParts, targetArgs);
        if (mvBuilt.tag) {
          mixTags.push(mvBuilt.tag);
          idx = mvBuilt.nextIdx;
        }
      }
      let finalAudioTag = mixTags[0];
      if (mixTags.length > 1) {
        filterParts.push(
          `${mixTags.join('')}amix=inputs=${mixTags.length}:duration=longest:dropout_transition=0:normalize=0[amastered_mixed]`
        );
        finalAudioTag = '[amastered_mixed]';
      }
      if (audioLoopPreBake?.murotalBaked) {
        return { nextIdx: idx, finalAudioTag };
      }
      return applyMurotalAudioStep({ nextIdx: idx, finalAudioTag });
    }
    const useFiniteMastering = Boolean(forceSingleLoop || (masteringActive && !validIntro && durationSec <= oneLoopAudioDurSec + 0.25));
    return applyMurotalAudioStep(
      buildRawAudioGraph(startInputIndex, filterParts, targetArgs, { singleLoopOnly: useFiniteMastering })
    );
  };

  let preBakeJob = null;
  let particleBakeConfig = null;
  let particleMovPath = null;
  let spectrumBakeConfig = null;
  let spectrumMovPath = null;
  let spectrumLayout = null;
  let murotalTilePlan = null;

  if (canSafeStreamCopy) {
    modeLabel = 'Stream Copy Ultra-Cepat (-c:v copy)';

    const singleCycleDur = Math.max(
      1,
      videoProbes.reduce((acc, vp) => acc + vp.duration, 0)
    );
    const repeatCycles = Math.min(20000, Math.max(1, Math.ceil((durationSec + 2) / singleCycleDur)));
    const totalAudioInputs = validAudio.length + validSfx.length;
    const canCopyContainerAudio = canContainerCopyTs;
    const allHaveAudio = videoProbes.every((vp) => vp.hasAudio);
    const allAudioAac = videoProbes.every((vp) => vp.audioCodec === 'aac');
    const allFullVolume = videoProbes.every((vp) => Math.abs(getVideoVolume(vp.item) - 1.0) < 0.02);
    const vidVol = getVideoVolume(videoInputs[0]);
    const hasVolChange = !allFullVolume;

    const canRemuxVideoLoopToTs =
      canCopyContainerAudio &&
      repeatCycles > 3 &&
      videoProbes.every((vp) => vp.codec === 'h264' || vp.codec === 'hevc');

    let usedSingleTsVideoInput = false;
    let includedVideoAudioInTs = false;
    let videoInputHasBsfAud = false;

    if (canRemuxVideoLoopToTs) {
      const keepVidAudio =
        totalAudioInputs === 0 &&
        allHaveAudio &&
        hasActiveMainVideoAudio &&
        allAudioAac &&
        !masteringActive &&
        !hasMurotalAudioProcessing &&
        allFullVolume;

      const tempVidBuf = path.join(os.tmpdir(), `loopizz_vidloop_${jobId}.mp4`);
      tempFiles.push(tempVidBuf);

      const remuxArgs = ['-y'];
      if (videoProbes.length === 1) {
        remuxArgs.push('-i', videoProbes[0].item.localPath);
      } else {
        const oneCycleListPath = path.join(os.tmpdir(), `loopizz_vcycle_${jobId}.txt`);
        fs.writeFileSync(
          oneCycleListPath,
          videoProbes.map((vp) => `file '${toConcatPath(vp.item.localPath)}'`).join('\n'),
          'utf8'
        );
        tempFiles.push(oneCycleListPath);
        remuxArgs.push('-f', 'concat', '-safe', '0', '-i', oneCycleListPath);
      }
      remuxArgs.push('-map', '0:v:0');
      if (keepVidAudio) {
        const srcIsTs = /\.(ts|m2ts|mts)$/i.test(videoProbes[0].item.localPath || '');
        remuxArgs.push('-map', '0:a:0', '-c:v', 'copy', '-c:a', 'copy');
        if (srcIsTs) remuxArgs.push('-bsf:a', 'aac_adtstoasc');
        remuxArgs.push('-video_track_timescale', '90000', '-f', 'mp4', tempVidBuf);
        includedVideoAudioInTs = true;
        videoInputHasBsfAud = false;
      } else {
        remuxArgs.push('-an', '-c:v', 'copy', '-video_track_timescale', '90000', '-f', 'mp4', tempVidBuf);
      }
      prepSteps.unshift({
        args: remuxArgs,
        filePath: tempVidBuf,
        loopDur: singleCycleDur,
        label: 'Remux 1 Siklus Video ke MP4 CFR',
      });
      args.push('-stream_loop', '-1', '-i', tempVidBuf);
      usedSingleTsVideoInput = true;
      initLogs.push(
        `[VIDEO ULTRA-FAST] Remux 1 siklus video ke MP4 presisi CFR (1 file handle) -> menghindari buka-tutup MP4 ${repeatCycles}x!`
      );
    }

    if (!usedSingleTsVideoInput) {
      // Fallback concat demuxer for VP8/VP9/AV1 or short <= 3 cycle jobs
      const concatLines = [];
      for (let c = 0; c < repeatCycles; c++) {
        for (const vp of videoProbes) {
          concatLines.push(`file '${toConcatPath(vp.item.localPath)}'`);
        }
      }
      const concatListPath = path.join(os.tmpdir(), `loopizz_concat_${jobId}.txt`);
      fs.writeFileSync(concatListPath, concatLines.join('\n'), 'utf8');
      tempFiles.push(concatListPath);
      args.push('-f', 'concat', '-safe', '0', '-i', concatListPath);
    }

    if (totalAudioInputs === 0) {
      if (includedVideoAudioInTs) {
        args.push('-t', String(durationSec), '-map', '0:v:0', '-map', '0:a:0', '-c:v', 'copy', '-c:a', 'copy');
        if (videoInputHasBsfAud && (ext === 'mp4' || ext === 'mov')) {
          args.push('-bsf:a', 'aac_adtstoasc');
        }
        initLogs.push('[AUDIO] Audio video sudah AAC -> langsung Stream Copy (-c:a copy) tanpa re-encode.');
      } else if (!usedSingleTsVideoInput && allHaveAudio && hasActiveMainVideoAudio && allFullVolume && !masteringActive && !hasMurotalAudioProcessing) {
        args.push('-t', String(durationSec), '-map', '0:v:0');
        if (allAudioAac && canCopyContainerAudio) {
          args.push('-map', '0:a:0', '-c:a', 'copy');
          initLogs.push('[AUDIO] Audio video sudah AAC -> langsung Stream Copy (-c:a copy) tanpa re-encode.');
        } else {
          args.push('-map', '0:a:0', ...fastAacArgs);
        }
        args.push('-c:v', 'copy');
      } else if (hasActiveMainVideoAudio) {
        const filterParts = [];
        const { finalAudioTag } = buildAudioInputsAndFilters(1, filterParts, args);
        if (filterParts.length > 0) {
          args.push('-filter_threads', '0', '-filter_complex_threads', '0', '-filter_complex', filterParts.join(';'));
        }
        args.push('-t', String(durationSec), '-map', '0:v:0');
        if (finalAudioTag) {
          args.push('-map', finalAudioTag, '-c:v', 'copy', ...fastAacArgs);
        } else {
          args.push('-an', '-c:v', 'copy');
        }
      } else {
        args.push('-t', String(durationSec), '-map', '0:v:0', '-an', '-c:v', 'copy');
      }
    } else if (audioLoopPreBake?.isCopyReadyTs && !hasActiveMainVideoAudio) {
      args.push('-stream_loop', '-1', '-i', audioLoopPreBake.filePath);
      args.push('-t', String(durationSec), '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'copy');
      if (audioLoopPreBake?.needsAdtsBsf && (ext === 'mp4' || ext === 'mov')) {
        args.push('-bsf:a', 'aac_adtstoasc');
      }
      initLogs.push('[SPEED-BOOST] Video (-c:v copy) + Playlist Audio (-c:a copy) dijalankan tanpa re-encode!');
    } else if (
      validAudio.length === 1 &&
      validSfx.length === 0 &&
      !hasActiveMainVideoAudio &&
      !masteringActive &&
      !hasMurotalAudioProcessing &&
      !hasTimelineTrackMods &&
      !hasAudioCrossfade &&
      Math.abs((validAudio[0].volume ?? 1) - 1) < 0.05
    ) {
      const aMeta0 = audioTrackMeta[0];
      if (aMeta0?.codec === 'aac' && canCopyContainerAudio) {
        const sAud = ensureSingleAacLoopSource(validAudio[0].localPath, aMeta0.effDur);
        args.push('-stream_loop', '-1', '-i', sAud.inputPath);
        args.push('-t', String(durationSec), '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'copy');
        if (sAud.isTsInput && (ext === 'mp4' || ext === 'mov')) {
          args.push('-bsf:a', 'aac_adtstoasc');
        }
        initLogs.push('[AUDIO] Musik sudah AAC -> langsung Stream Copy (-c:a copy) untuk kecepatan maksimal.');
      } else {
        args.push('-stream_loop', '-1', '-i', validAudio[0].localPath);
        args.push('-t', String(durationSec), '-map', '0:v:0', '-map', '1:a:0');
        args.push('-c:v', 'copy', ...fastAacArgs);
      }
    } else {
      const filterParts = [];
      const { finalAudioTag } = buildAudioInputsAndFilters(1, filterParts);
      if (filterParts.length > 0) {
        args.push('-filter_threads', '0', '-filter_complex_threads', '0', '-filter_complex', filterParts.join(';'));
      }
      args.push('-t', String(durationSec));
      args.push('-map', '0:v:0');
      if (finalAudioTag) args.push('-map', finalAudioTag);
      args.push('-c:v', 'copy', ...fastAacArgs);
    }

    if (streamCopyHasHevc && (ext === 'mp4' || ext === 'mov')) {
      args.push('-tag:v', 'hvc1');
    }
    args.push('-avoid_negative_ts', 'make_zero');
    injectMurotalSoftsub(args);
  } else {
    // Re-encode mode (supports 2-Stage Loop Pre-Bake + Stream Copy Concat when periodic, or full visual/spectrum pipeline)
    modeLabel = useHevc
      ? 'Direct HEVC (H.265) & Visual Pipeline (yuv420p · hvc1)'
      : 'Re-Encode & Visual Overlay Pipeline (H.264 yuv420p)';
    const resMap = {
      '1080p': { w: 1920, h: 1080 },
      '4k': { w: 3840, h: 2160 },
      '720p': { w: 1280, h: 720 },
      vertical_shorts: { w: 1080, h: 1920 },
      square: { w: 1080, h: 1080 },
    };
    const targetRes = resMap[renderConfig.resolutionPreset] || { w: 1920, h: 1080 };
    const resScale = targetRes.h / 720;
    const isTemporalFilter =
      effectsConfig.filterStyle === 'vhs_glitch' || effectsConfig.filterStyle === 'film_grain';
    const tsInitialOffsetSec = validIntro && audioStartMode === 'after_intro' ? introEffDur : 0;

    const partSpeedVal = Math.max(0.2, Number(effectsConfig?.particleSpeed || 1.0));
    const defaultParticleCycleSec = partSpeedVal <= 0.65 ? 8 : partSpeedVal <= 0.9 ? 7 : 6;

    const computeSyncedParticleCycle = (targetCycleSec) => {
      const cSec = Number(targetCycleSec || 0);
      if (!cSec || cSec <= 0) {
        return { cycleSec: defaultParticleCycleSec, exactTotalFrames: fps * defaultParticleCycleSec };
      }
      const totalLoopFrames = Math.max(30, Math.round(cSec * fps));
      if (totalLoopFrames > fps * 1800) return null;
      const minF = Math.max(30, Math.round(fps * 4.0));
      const maxF = Math.round(fps * 9.0);
      const maxDiv = Math.min(360, totalLoopFrames);
      for (let div = 1; div <= maxDiv; div++) {
        if (totalLoopFrames % div === 0) {
          const partFrames = totalLoopFrames / div;
          if (partFrames >= minF && partFrames <= maxF) {
            return {
              cycleSec: Math.max(2, Math.round(partFrames / fps)),
              exactTotalFrames: partFrames,
            };
          }
        }
      }
      // Second pass: widen acceptable synced particle divisor range up to 300 frames so JS RGBA generation stays fast (~1.5-2.2s)
      const wideMinF = Math.max(30, Math.round(fps * 2.5));
      const wideMaxF = Math.min(300, Math.max(wideMinF + 10, Math.round(fps * 10.0)));
      for (let div = 1; div <= maxDiv; div++) {
        if (totalLoopFrames % div === 0) {
          const partFrames = totalLoopFrames / div;
          if (partFrames >= wideMinF && partFrames <= wideMaxF) {
            return {
              cycleSec: Math.max(2, Math.round(partFrames / fps)),
              exactTotalFrames: partFrames,
            };
          }
        }
      }
      if (totalLoopFrames <= 300) {
        return {
          cycleSec: Math.max(2, Math.round(totalLoopFrames / fps)),
          exactTotalFrames: totalLoopFrames,
        };
      }
      return { cycleSec: defaultParticleCycleSec, exactTotalFrames: fps * defaultParticleCycleSec };
    };

    if (hasParticleEffect && !canSafeStreamCopy) {
      particleMovPath = path.join(os.tmpdir(), `loopizz_part_${jobId}.mov`);
      tempFiles.push(particleMovPath);
      particleBakeConfig = {
        particleType: effectsConfig.particleType,
        particleDensity: Number(effectsConfig.particleDensity || 3),
        particleSpeed: partSpeedVal,
        targetWidth: targetRes.w,
        targetHeight: targetRes.h,
        fps,
        cycleSec: defaultParticleCycleSec,
        exactTotalFrames: 0,
      };
    }

    if (useFastLoopSpectrum && !canSafeStreamCopy) {
      spectrumMovPath = path.join(os.tmpdir(), `loopizz_spec_${jobId}.mov`);
      tempFiles.push(spectrumMovPath);
      spectrumLayout = computeLayoutDimensions({
        spectrumConfig,
        targetWidth: targetRes.w,
        targetHeight: targetRes.h,
      });
      spectrumBakeConfig = {
        spectrumConfig,
        targetWidth: targetRes.w,
        targetHeight: targetRes.h,
        fps,
        cycleSec: 4,
        exactTotalFrames: 0,
      };
    }

    const canFastOverlayCopyModeA =
      (!hasParticleEffect && !useFastLoopSpectrum) ||
      (validMedia.length === 1 && (validMedia[0].type === 'image' || canPreBakePlaylistNowPlaying));

    // Periodic Grain/VHS/Particles, Fast Loop Spectrum, Permanent Text Overlays, Still-Image & Single-Video Playlist Now Playing, and Playlist-Cycle FFT Spectrum use Mode A Pre-Bake (-c:v copy)!
    const isVisualPeriodic =
      !validIntro &&
      !hasMurotalSubtitle &&
      canContainerCopyTs &&
      noDynamicTexts &&
      ((!useHeavyFftSpectrum && canFastOverlayCopyModeA && (!hasDynamicTimestamp || canPreBakePlaylistNowPlaying)) ||
        canPreBakeSpectrumPlaylist);

    let vcodec = useHevc ? 'libx265' : 'libx264';
    const hwReq = renderConfig.hardwareAcceleration || 'auto';
    if (hwReq === 'nvenc') vcodec = useHevc ? 'hevc_nvenc' : 'h264_nvenc';
    else if (hwReq === 'qsv') vcodec = useHevc ? 'hevc_qsv' : 'h264_qsv';
    else if (hwReq === 'amf') vcodec = useHevc ? 'hevc_amf' : 'h264_amf';
    else if (hwReq === 'videotoolbox') vcodec = useHevc ? 'hevc_videotoolbox' : 'h264_videotoolbox';
    else if (hwReq === 'auto') {
      const detected = detectWorkingHwEncoder(ffmpegBin, useHevc);
      if (detected) {
        if (compressionMode === 'cbr' && detected.endsWith('_qsv')) {
          initLogs.push(
            `[LIVE YT QUALITY] Mode CBR Live YT otomatis menggunakan CPU ${vcodec} (native yuv420p + 2 B-Frames + High Profile) agar warna akurat (anti-ungu) dan hasil jauh lebih tajam daripada Intel QSV CBR.`
          );
        } else {
          vcodec = detected;
          initLogs.push(`[GPU] Hardware Acceleration terdeteksi otomatis: ${vcodec} (encode jauh lebih cepat dari CPU).`);
        }
      }
    }

    const filterParts = [];
    let nextIdx = 0;
    let vTag = '';
    let preBakeInfo = null; // { cycleDur, isStillImage, copyMode, bakeDynamicTimestamp, bakeSpectrum }
    let introPreBake = null; // { introTag, introDur, loopTag, loopDur, copyMode }

    const applyFastVignetteOverlay = (srcTag, outTag, targetFilters, targetArgsArr, getNextIdx, tagKey) => {
      const vigPngPath = writeStaticVignettePng(targetRes.w, targetRes.h);
      if (!vigPngPath) {
        targetFilters.push(`${srcTag}vignette=PI/4[${outTag}]`);
        return `[${outTag}]`;
      }
      const vIdx = getNextIdx();
      targetArgsArr.push('-i', vigPngPath);
      targetFilters.push(
        `[${vIdx}:v]scale=${targetRes.w}:${targetRes.h}:flags=bicubic,format=yuva420p[vvig_ov_${tagKey}]`,
        `${srcTag}[vvig_ov_${tagKey}]overlay=0:0:shortest=0:repeatlast=1:format=yuv420:eval=init[${outTag}]`
      );
      return `[${outTag}]`;
    };

    const applyStaticVisualGrading = (srcTag, idSuffix, isSingleStillFrame = false) => {
      let tag = srcTag;
      if (isSingleStillFrame && targetRes.h >= 720) {
        // Run halo-free FidelityFX CAS sharpening on 1 single still frame (<5ms total cost, zero noise amplification)
        filterParts.push(`${tag}cas=strength=0.28[vcas_${idSuffix}]`);
        tag = `[vcas_${idSuffix}]`;
      }
      if (effectsConfig.filterStyle === 'warm_lofi') {
        filterParts.push(`${tag}eq=contrast=1.05:brightness=0.02:saturation=1.1,colorbalance=rs=0.08:gs=0.02:bs=-0.06[vcol_${idSuffix}]`);
        tag = `[vcol_${idSuffix}]`;
      } else if (effectsConfig.filterStyle === 'teal_orange') {
        filterParts.push(`${tag}colorbalance=rs=0.1:gs=0.0:bs=-0.1:rh=0.0:gh=0.05:bh=0.15[vcol_${idSuffix}]`);
        tag = `[vcol_${idSuffix}]`;
      } else if (effectsConfig.filterStyle === 'noir_monochrome') {
        filterParts.push(`${tag}hue=s=0[vcol_${idSuffix}]`);
        tag = `[vcol_${idSuffix}]`;
      }
      if (effectsConfig.vignette && !hasParticleEffect) {
        if (isSingleStillFrame) {
          filterParts.push(`${tag}vignette=PI/4[vvig_${idSuffix}]`);
          tag = `[vvig_${idSuffix}]`;
        } else {
          tag = applyFastVignetteOverlay(tag, `vvig_${idSuffix}`, filterParts, args, () => nextIdx++, idSuffix);
        }
      }
      if (hasMurotalDim) {
        const dimKeep = Math.max(0.15, 1 - murotalDim).toFixed(3);
        const dimLut = enforceSdrYuv420p
          ? `y='16+(val-16)*${dimKeep}':u='128+(val-128)*${dimKeep}':v='128+(val-128)*${dimKeep}'`
          : `y='val*${dimKeep}':u='128+(val-128)*${dimKeep}':v='128+(val-128)*${dimKeep}'`;
        filterParts.push(
          `${tag}lutyuv=${dimLut}[vmurdim_${idSuffix}]`
        );
        tag = `[vmurdim_${idSuffix}]`;
      }
      return tag;
    };

    const buildBeatZoomChain = (cycleDurSec = 0) => {
      // ~112 BPM (1.86 beats/sec); snap to an exact integer beat count per cycle for 100% seamless Stage 2 loop copy
      let freq = 1.86;
      if (cycleDurSec && cycleDurSec >= 0.5) {
        const beats = Math.max(1, Math.round(cycleDurSec * 1.86));
        freq = beats / cycleDurSec;
      }
      const str = beatZoomStrength.toFixed(4);
      const fStr = freq.toFixed(5);
      const zoomExpr = `(1+${str}*pow(sin(PI*${fStr}*t),4))`;
      return `scale=w='trunc(iw*${zoomExpr}/2)*2':h='trunc(ih*${zoomExpr}/2)*2':eval=frame:flags=bicubic,crop=${targetRes.w}:${targetRes.h}:(iw-ow)/2:(ih-oh)/2,setsar=1`;
    };

    const getLogoOverlaySpec = () => {
      const widthPct = Math.max(4, Math.min(60, finiteNum(logoConfig?.widthPercent, 14) || 14));
      const logoW = Math.max(16, Math.round((targetRes.w * widthPct) / 100 / 2) * 2);
      const xPct = Math.max(0, Math.min(98, finiteNum(logoConfig?.x, 0)));
      const yPct = Math.max(0, Math.min(98, finiteNum(logoConfig?.y, 0)));
      const logoX = Math.max(0, Math.round((targetRes.w * xPct) / 100));
      const logoY = Math.max(0, Math.round((targetRes.h * yPct) / 100));
      const alpha = Math.max(0.05, Math.min(1, finiteNum(logoConfig?.opacity, 0.92)));
      const alphaChain = alpha < 0.99 ? `,colorchannelmixer=aa=${alpha.toFixed(3)}` : '';
      return {
        logoW,
        logoX,
        logoY,
        alpha,
        prepChain: `format=rgba,scale=${logoW}:'max(2,trunc(ih*${logoW}/iw/2)*2)':flags=lanczos${alphaChain},format=yuva420p`,
        overlayExpr: `overlay=x='min(W-w,${logoX})':y='min(H-h,${logoY})':format=yuv420:eval=init`,
      };
    };

    const joinVisualSegments = (tagsArr, dursArr, prefix) => {
      if (tagsArr.length === 1) {
        return { tag: tagsArr[0], dur: dursArr[0] };
      }
      if (hasSeamlessTransition) {
        let curTag = tagsArr[0];
        let curDur = dursArr[0];
        for (let k = 1; k < tagsArr.length; k++) {
          const nextDur = dursArr[k];
          const segFade = Math.min(crossfadeDuration, curDur * 0.4, nextDur * 0.4);
          const stepTag = `${prefix}_xf_${k}`;
          if (segFade >= 0.25) {
            const offset = Math.max(0.05, curDur - segFade);
            filterParts.push(`${curTag}${tagsArr[k]}xfade=transition=fade:duration=${segFade.toFixed(3)}:offset=${offset.toFixed(3)}[${stepTag}]`);
            curDur = curDur + nextDur - segFade;
          } else {
            filterParts.push(`${curTag}${tagsArr[k]}concat=n=2:v=1:a=0[${stepTag}]`);
            curDur += nextDur;
          }
          curTag = `[${stepTag}]`;
        }
        return { tag: curTag, dur: curDur };
      }
      const cTag = `${prefix}_concat`;
      filterParts.push(`${tagsArr.join('')}concat=n=${tagsArr.length}:v=1:a=0[${cTag}]`);
      return { tag: `[${cTag}]`, dur: dursArr.reduce((a, b) => a + b, 0) };
    };

    const sdrScaleSuffix = enforceSdrYuv420p ? ':in_range=auto:in_color_matrix=auto:out_range=tv:out_color_matrix=bt709' : '';
    const getFinalSdrNormChain = (forQsv = false) => {
      const outFmt = forQsv ? 'nv12' : 'yuv420p';
      return enforceSdrYuv420p
        ? `format=${outFmt},setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709`
        : `format=${outFmt}`;
    };

    const scalePadFor = (w, h, forceRangeConv = false, forceScale = false) =>
      w === targetRes.w && h === targetRes.h && !forceScale
        ? (enforceSdrYuv420p && forceRangeConv
            ? 'scale=in_range=auto:in_color_matrix=auto:out_range=tv:out_color_matrix=bt709:flags=lanczos,setsar=1'
            : 'setsar=1')
        : `scale=${targetRes.w}:${targetRes.h}:force_original_aspect_ratio=decrease:flags=lanczos${sdrScaleSuffix},pad=${targetRes.w}:${targetRes.h}:(ow-iw)/2:(oh-ih)/2,setsar=1`;

    if (validIntro) {
      // Dedicated Standalone Intro (1x, never looped) + All Main Media (Looped 100%)
      // Supports static overlays (Full Tracklist & Permanent Text) AND frame-synced Particles inside Stage 1 Pre-Bake (-c:v copy)!
      const introIdx = nextIdx++;
      let gradedIntroTag = '';
      if (validIntro.type === 'image') {
        const introFrames = Math.max(2, Math.round(introEffDur * fps));
        introEffDur = introFrames / fps;
        args.push('-framerate', String(fps), '-i', validIntro.localPath);
        filterParts.push(
          `[${introIdx}:v]scale=${targetRes.w}:${targetRes.h}:force_original_aspect_ratio=decrease:flags=lanczos${sdrScaleSuffix},pad=${targetRes.w}:${targetRes.h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p[vintro_1f]`
        );
        const graded1f = applyStaticVisualGrading('[vintro_1f]', 'intro', true);
        filterParts.push(`${graded1f}loop=loop=${introFrames - 1}:size=1:start=0,setpts=N/(${fps}*TB),fps=${fps},settb=1/${fps}[vintro_norm]`);
        gradedIntroTag = '[vintro_norm]';
      } else {
        args.push('-threads', '0', '-i', validIntro.localPath);
        const iSpdPrefix = Math.abs(introProbe.speed - 1) > 0.01 ? `setpts=${(1 / introProbe.speed).toFixed(4)}*PTS,` : '';
        filterParts.push(
          `[${introIdx}:v]${iSpdPrefix}${scalePadFor(introProbe.width, introProbe.height, isNonSdrOrFullRangeProbe(introProbe), introProbe.needsForcedScale)},fps=${fps},settb=1/${fps},format=yuv420p[vintro_norm]`
        );
        gradedIntroTag = applyStaticVisualGrading('[vintro_norm]', 'intro');
      }

      // Build 1 clean cycle of main looping media (validMedia always loops!)
      let loopTag = '';
      let loopCycleDur = 10;
      if (validMedia.length === 1) {
        const primary = validMedia[0];
        const spd = Math.max(0.25, Math.min(4.0, finiteNum(primary.speed, 1) || 1));
        if (primary.type === 'image') {
          loopCycleDur = hasParticleEffect ? defaultParticleCycleSec : isTemporalFilter ? 4 : 2;
          const lpFrames = Math.max(2, Math.round(loopCycleDur * fps));
          const lpIdx = nextIdx++;
          args.push('-framerate', String(fps), '-i', primary.localPath);
          filterParts.push(
            `[${lpIdx}:v]scale=${targetRes.w}:${targetRes.h}:force_original_aspect_ratio=decrease:flags=lanczos${sdrScaleSuffix},pad=${targetRes.w}:${targetRes.h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p[vlp_1f]`
          );
          const gradedLp1f = applyStaticVisualGrading('[vlp_1f]', 'lp0', true);
          filterParts.push(`${gradedLp1f}loop=loop=${lpFrames - 1}:size=1:start=0,setpts=N/(${fps}*TB),fps=${fps},settb=1/${fps}[vlp_norm]`);
          loopTag = '[vlp_norm]';
        } else {
          const lpIdx = nextIdx++;
          args.push('-threads', '0', '-i', primary.localPath);
          const p0 = videoProbes[0] || probeMediaFile(primary.localPath);
          const p0VSt = p0?.streams?.find((s) => s.codec_type === 'video');
          const p0Meta = p0VSt ? extractVideoStreamMeta(p0VSt) : null;
          const p0W = p0?.width || p0Meta?.width || 0;
          const p0H = p0?.height || p0Meta?.height || 0;
          const p0ForceScale = Boolean(p0?.needsForcedScale || p0Meta?.needsForcedScale);
          const rawVidDur = p0 ? parseFloat(p0.duration || p0?.format?.duration || primary.duration || '10') || 10 : 10;
          const effVidDur = Math.max(0.8, rawVidDur / spd);
          const speedPrefix = Math.abs(spd - 1) > 0.01 ? `setpts=${(1 / spd).toFixed(4)}*PTS,` : '';
          const loopFade = effVidDur > 1.8 ? Math.min(crossfadeDuration, effVidDur * 0.32) : 0;
          if (hasSeamlessTransition && loopFade >= 0.3 && effVidDur - 2 * loopFade >= 0.3) {
            loopCycleDur = effVidDur - loopFade;
            const xfadeOffset = Math.max(0.05, effVidDur - 2 * loopFade);
            const lpHeadIdx = nextIdx++;
            args.push('-threads', '0', '-t', (loopFade * spd + 2.0).toFixed(3), '-i', primary.localPath);
            filterParts.push(
              `[${lpIdx}:v]${speedPrefix}trim=start=${loopFade.toFixed(3)}:end=${effVidDur.toFixed(3)},setpts=PTS-STARTPTS,${scalePadFor(p0W, p0H, isNonSdrOrFullRangeProbe(p0), p0ForceScale)},fps=${fps},settb=1/${fps},format=yuv420p[ilp_main]`,
              `[${lpHeadIdx}:v]${speedPrefix}trim=start=0:end=${loopFade.toFixed(3)},setpts=PTS-STARTPTS,${scalePadFor(p0W, p0H, isNonSdrOrFullRangeProbe(p0), p0ForceScale)},fps=${fps},settb=1/${fps},format=yuv420p[ilp_head]`,
              `[ilp_main][ilp_head]xfade=transition=fade:duration=${loopFade.toFixed(3)}:offset=${xfadeOffset.toFixed(3)}[vlp_cyc]`
            );
            loopTag = applyStaticVisualGrading('[vlp_cyc]', 'lp0', false, loopCycleDur <= 35);
          } else {
            filterParts.push(
              `[${lpIdx}:v]${speedPrefix}${scalePadFor(p0W, p0H, isNonSdrOrFullRangeProbe(p0), p0ForceScale)},fps=${fps},settb=1/${fps},format=yuv420p[vlp_norm]`
            );
            loopCycleDur = effVidDur;
            loopTag = applyStaticVisualGrading('[vlp_norm]', 'lp0', false, loopCycleDur <= 35);
          }
        }
      } else {
        const decThr = validMedia.length <= 3 ? '0' : String(Math.max(2, Math.min(4, Math.floor(((os.cpus() || []).length || 2) / 2))));
        const clipMetas = validMedia.map((m) => {
          const spd = Math.max(0.25, Math.min(4.0, finiteNum(m.speed, 1) || 1));
          if (m.type === 'image') {
            const rawClipDur = Math.max(2, finiteNum(m.duration, 8) || 8);
            const estDur = Math.max(1, rawClipDur / spd);
            const imgFrames = Math.max(2, Math.round(estDur * fps));
            return { m, spd, isImage: true, clipDur: imgFrames / fps, imgFrames };
          }
          const cachedVp = videoProbeByItem.get(m);
          const p = cachedVp ? null : probeMediaFile(m.localPath);
          const vSt = p?.streams?.find((s) => s.codec_type === 'video') || {};
          const vMeta = cachedVp ? null : extractVideoStreamMeta(vSt);
          const segProbe = cachedVp || {
            pixFmt: (vSt.pix_fmt || '').toLowerCase(),
            colorRange: (vSt.color_range || '').toLowerCase(),
            colorTransfer: (vSt.color_transfer || '').toLowerCase(),
            colorSpace: (vSt.color_space || '').toLowerCase(),
            colorPrimaries: (vSt.color_primaries || '').toLowerCase(),
            needsForcedScale: vMeta.needsForcedScale,
          };
          const segW = cachedVp ? cachedVp.width : vMeta.width;
          const segH = cachedVp ? cachedVp.height : vMeta.height;
          const segForceScale = Boolean(segProbe.needsForcedScale);
          const rawDur = cachedVp ? cachedVp.duration : (parseFloat(p?.format?.duration || m.duration || '10') || 10);
          return { m, spd, isImage: false, clipDur: Math.max(0.8, rawDur / spd), segProbe, segW, segH, segForceScale };
        });

        const firstM = clipMetas[0];
        const lastM = clipMetas[clipMetas.length - 1];
        const loopFade = hasSeamlessTransition && firstM.clipDur > 1.8 && lastM.clipDur > 1.8
          ? Math.min(crossfadeDuration, firstM.clipDur * 0.35, lastM.clipDur * 0.35)
          : 0;
        const useHeadTailClose = loopFade >= 0.3 && firstM.clipDur - 2 * loopFade >= 0.3;

        const segTags = [];
        const segDurs = [];
        clipMetas.forEach((cm, idx) => {
          const mIdx = nextIdx++;
          const isTrimmedFirst = idx === 0 && useHeadTailClose;
          if (cm.isImage) {
            const segFrames = isTrimmedFirst ? Math.max(2, Math.round((cm.clipDur - loopFade) * fps)) : cm.imgFrames;
            args.push('-framerate', String(fps), '-i', cm.m.localPath);
            filterParts.push(
              `[${mIdx}:v]scale=${targetRes.w}:${targetRes.h}:force_original_aspect_ratio=decrease:flags=lanczos${sdrScaleSuffix},pad=${targetRes.w}:${targetRes.h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,loop=loop=${segFrames - 1}:size=1:start=0,setpts=N/(${fps}*TB),fps=${fps},settb=1/${fps}[vseg_${idx}]`
            );
            segDurs.push(segFrames / fps);
          } else {
            args.push('-threads', decThr, '-i', cm.m.localPath);
            const speedPrefix = Math.abs(cm.spd - 1) > 0.01 ? `setpts=${(1 / cm.spd).toFixed(4)}*PTS,` : '';
            const trimPrefix = isTrimmedFirst
              ? `trim=start=${loopFade.toFixed(3)}:end=${cm.clipDur.toFixed(3)},setpts=PTS-STARTPTS,`
              : '';
            filterParts.push(
              `[${mIdx}:v]${speedPrefix}${trimPrefix}${scalePadFor(cm.segW, cm.segH, isNonSdrOrFullRangeProbe(cm.segProbe), cm.segForceScale)},fps=${fps},settb=1/${fps},format=yuv420p[vseg_${idx}]`
            );
            segDurs.push(isTrimmedFirst ? cm.clipDur - loopFade : cm.clipDur);
          }
          segTags.push(`[vseg_${idx}]`);
        });

        const joined = joinVisualSegments(segTags, segDurs, 'ilpm');
        let lpRawTag = joined.tag;
        let lpRawDur = joined.dur;
        if (useHeadTailClose) {
          const headIdx = nextIdx++;
          if (firstM.isImage) {
            const headFrames = Math.max(2, Math.round(loopFade * fps));
            args.push('-framerate', String(fps), '-i', firstM.m.localPath);
            filterParts.push(
              `[${headIdx}:v]scale=${targetRes.w}:${targetRes.h}:force_original_aspect_ratio=decrease:flags=lanczos${sdrScaleSuffix},pad=${targetRes.w}:${targetRes.h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,loop=loop=${headFrames - 1}:size=1:start=0,setpts=N/(${fps}*TB),fps=${fps},settb=1/${fps}[ilpm_head]`
            );
          } else {
            const speedPrefix0 = Math.abs(firstM.spd - 1) > 0.01 ? `setpts=${(1 / firstM.spd).toFixed(4)}*PTS,` : '';
            args.push('-threads', decThr, '-t', (loopFade * firstM.spd + 2.0).toFixed(3), '-i', firstM.m.localPath);
            filterParts.push(
              `[${headIdx}:v]${speedPrefix0}trim=start=0:end=${loopFade.toFixed(3)},setpts=PTS-STARTPTS,${scalePadFor(firstM.segW, firstM.segH, isNonSdrOrFullRangeProbe(firstM.segProbe), firstM.segForceScale)},fps=${fps},settb=1/${fps},format=yuv420p[ilpm_head]`
            );
          }
          const xfadeOffset = Math.max(0.05, lpRawDur - loopFade);
          filterParts.push(`${lpRawTag}[ilpm_head]xfade=transition=fade:duration=${loopFade.toFixed(3)}:offset=${xfadeOffset.toFixed(3)}[ilpm_cyc]`);
          lpRawTag = '[ilpm_cyc]';
        }
        loopCycleDur = lpRawDur;
        loopTag = applyStaticVisualGrading(lpRawTag, 'lpm');
      }

      const safeLoopDur = Math.max(0.5, loopCycleDur);
      const needsSyncedSprites = hasParticleEffect || useFastLoopSpectrum;
      const syncedIntroPart = needsSyncedSprites ? computeSyncedParticleCycle(safeLoopDur) : null;
      const canIntroCopy =
        !hasMurotalSubtitle &&
        canContainerCopyTs &&
        !useHeavyFftSpectrum &&
        noDynamicTexts &&
        !hasDynamicTimestamp &&
        (!needsSyncedSprites || Boolean(syncedIntroPart));
      if (canIntroCopy && syncedIntroPart) {
        if (hasParticleEffect && particleBakeConfig) {
          particleBakeConfig.cycleSec = syncedIntroPart.cycleSec;
          particleBakeConfig.exactTotalFrames = syncedIntroPart.exactTotalFrames;
        }
        if (useFastLoopSpectrum && spectrumBakeConfig) {
          spectrumBakeConfig.cycleSec = syncedIntroPart.cycleSec;
          spectrumBakeConfig.exactTotalFrames = syncedIntroPart.exactTotalFrames;
        }
        if (needsSyncedSprites) {
          initLogs.push(
            `[SPEED-BOOST] Intro + Visual Loop (${syncedIntroPart.exactTotalFrames} frame/siklus) disinkronkan agar Stage 2 berjalan penuh dengan Stream Copy (-c:v copy)!`
          );
        }
      }
      const rawIntroFade = hasIntroSeamless
        ? Math.min(introCrossfadeRequested, introEffDur * 0.45, safeLoopDur * 0.45)
        : 0;
      const introSeamlessFadeDur =
        rawIntroFade >= 0.25 && introEffDur - rawIntroFade >= 0.25 && safeLoopDur - rawIntroFade >= 0.25
          ? rawIntroFade
          : 0;
      resolvedIntroSeamlessFadeDur = introSeamlessFadeDur;

      if (introSeamlessFadeDur >= 0.25) {
        initLogs.push(`[INTRO SEAMLESS] Transisi crossfade Intro -> Video Utama aktif (${introSeamlessFadeDur.toFixed(2)}s xfade).`);
      }

      introPreBake = {
        introTag: gradedIntroTag,
        introDur: introEffDur,
        loopTag,
        loopDur: safeLoopDur,
        copyMode: canIntroCopy,
        seamlessFadeDur: introSeamlessFadeDur,
      };
    } else if (validMedia.length === 1) {
      const primary = validMedia[0];
      const spd = Math.max(0.25, Math.min(4.0, finiteNum(primary.speed, 1) || 1));
      const p0 = primary.type === 'video' ? (videoProbes[0] || probeMediaFile(primary.localPath)) : null;
      const p0VSt = p0?.streams?.find((s) => s.codec_type === 'video');
      const p0Meta = p0VSt ? extractVideoStreamMeta(p0VSt) : null;
      const p0W = p0?.width || p0Meta?.width || 0;
      const p0H = p0?.height || p0Meta?.height || 0;
      const p0ForceScale = Boolean(p0?.needsForcedScale || p0Meta?.needsForcedScale);
      const rawVidDur = p0 ? parseFloat(p0.duration || p0?.format?.duration || primary.duration || '0') || 0 : 0;
      const effVidDur = rawVidDur > 0 ? rawVidDur / spd : 0;
      const loopFade = effVidDur > 1.8 ? Math.min(crossfadeDuration, effVidDur * 0.32) : 0;

      const maxModeACycleSec = Math.min(3600, Math.round(durationSec * 0.92));
      if (primary.type === 'image') {
        // Process static image scaling + color grading + vignette ONLY ONCE on 1 frame, then loop via RAM buffer
        args.push('-framerate', String(fps), '-i', primary.localPath);
        nextIdx = 1;
        filterParts.push(
          `[0:v]scale=${targetRes.w}:${targetRes.h}:force_original_aspect_ratio=decrease:flags=lanczos${sdrScaleSuffix},pad=${targetRes.w}:${targetRes.h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p[vimg0]`
        );
        const gradedImgTag = applyStaticVisualGrading('[vimg0]', 'img', true);
        if (isVisualPeriodic && durationSec >= 10) {
          let bakeDur = hasParticleEffect ? defaultParticleCycleSec : (isTemporalFilter || useFastLoopSpectrum || hasBeatZoom) ? 4 : 2;
          let bakeDynamicTimestamp = false;
          let bakeSpectrum = false;
          if (canPreBakeSpectrumPlaylist) {
            bakeDur = Math.max(5, Math.round(nowPlayingCycleDur * fps) / fps);
            bakeDynamicTimestamp = hasDynamicTimestamp;
            bakeSpectrum = true;
            initLogs.push(
              `[SPEED-BOOST] Spektrum + Gambar Diam dipre-bake 1 siklus playlist (${bakeDur.toFixed(1)}s) lalu diperbanyak dengan Stream Copy (-c:v copy)!`
            );
          } else if (canPreBakePlaylistNowPlaying) {
            bakeDur = nowPlayingCycleDur;
            bakeDynamicTimestamp = true;
          }
          const finiteRepeats = Math.max(1, Math.round(fps * bakeDur) - 1);
          filterParts.push(`${gradedImgTag}loop=loop=${finiteRepeats}:size=1:start=0,setpts=N/(${fps}*TB),fps=${fps},settb=1/${fps}[vscaled]`);
          vTag = '[vscaled]';
          preBakeInfo = {
            cycleDur: bakeDur,
            isStillImage: !isTemporalFilter && !hasParticleEffect && !bakeSpectrum && !useFastLoopSpectrum && !hasBeatZoom,
            copyMode: true,
            bakeDynamicTimestamp,
            bakeSpectrum,
            bakeTsList: bakeDynamicTimestamp ? syncedCycleTimestamps : null,
          };
        } else if (durationSec >= 15 && canContainerCopyTs) {
          const bakeDur = hasParticleEffect ? defaultParticleCycleSec : (isTemporalFilter || useFastLoopSpectrum || hasBeatZoom) ? 4 : 2;
          const finiteRepeats = Math.max(1, Math.round(fps * bakeDur) - 1);
          filterParts.push(`${gradedImgTag}loop=loop=${finiteRepeats}:size=1:start=0,setpts=N/(${fps}*TB),fps=${fps},settb=1/${fps}[vscaled]`);
          vTag = '[vscaled]';
          preBakeInfo = {
            cycleDur: bakeDur,
            isStillImage: !isTemporalFilter && !hasParticleEffect && !useFastLoopSpectrum && !hasBeatZoom,
            copyMode: false,
          };
          initLogs.push(
            `[SPEED-BOOST] Gambar statis + efek periodik dipre-bake 1 siklus (${bakeDur.toFixed(1)}s) untuk akselerasi Multi-Worker Stage 2 HD!`
          );
        } else {
          filterParts.push(`${gradedImgTag}loop=loop=-1:size=1:start=0,setpts=N/(${fps}*TB),fps=${fps},settb=1/${fps}[vscaled]`);
          vTag = '[vscaled]';
        }
      } else if (canPreBakePlaylistNowPlaying) {
        // 1 Video + Now Playing Timestamp -> Pre-Bake 1 playlist cycle via Stage 1 (-stream_loop -1 + ASS Now Playing) then Stage 2 -c:v copy!
        const bakeDur = nowPlayingCycleDur;
        const speedPrefix = Math.abs(spd - 1) > 0.01 ? `setpts=${(1 / spd).toFixed(4)}*PTS,` : '';
        if (hasSeamlessTransition && effVidDur > 1.8 && durationSec > effVidDur && loopFade >= 0.3 && effVidDur - 2 * loopFade >= 0.3) {
          const tempSeamVidMp4 = path.join(os.tmpdir(), `loopizz_vseam_${jobId}.mp4`);
          tempFiles.push(tempSeamVidMp4);
          const xfadeOffset = Math.max(0.05, effVidDur - 2 * loopFade);
          const seamDecThr = '0';
          const seamFilter = [
            `[0:v]${speedPrefix}trim=start=${loopFade.toFixed(3)}:end=${effVidDur.toFixed(3)},setpts=PTS-STARTPTS,${scalePadFor(p0W, p0H, isNonSdrOrFullRangeProbe(p0), p0ForceScale)},fps=${fps},settb=1/${fps},format=yuv420p[v_main]`,
            `[1:v]${speedPrefix}trim=start=0:end=${loopFade.toFixed(3)},setpts=PTS-STARTPTS,${scalePadFor(p0W, p0H, isNonSdrOrFullRangeProbe(p0), p0ForceScale)},fps=${fps},settb=1/${fps},format=yuv420p[v_head]`,
            `[v_main][v_head]xfade=transition=fade:duration=${loopFade.toFixed(3)}:offset=${xfadeOffset.toFixed(3)}[v_cycle]`,
          ].join(';');
          prepSteps.unshift({
            args: [
              '-y',
              '-threads',
              seamDecThr,
              '-i',
              primary.localPath,
              '-threads',
              seamDecThr,
              '-t',
              (loopFade * spd + 2.0).toFixed(3),
              '-i',
              primary.localPath,
              '-filter_threads',
              '0',
              '-filter_complex_threads',
              '0',
              '-filter_complex',
              seamFilter,
              '-map',
              '[v_cycle]',
              '-an',
              '-threads',
              '0',
              '-c:v',
              'libx264',
              '-preset',
              'ultrafast',
              '-crf',
              '12',
              '-g',
              String(fps),
              '-keyint_min',
              String(fps),
              '-sc_threshold',
              '0',
              '-r',
              String(fps),
              '-video_track_timescale',
              '90000',
              ...sdrColorOutputArgs,
              '-pix_fmt',
              'yuv420p',
              '-f',
              'mp4',
              tempSeamVidMp4,
            ],
            filePath: tempSeamVidMp4,
            loopDur: Math.max(0.5, effVidDur - loopFade),
            label: 'Seamless Video Loop Cycle',
          });
          args.push('-stream_loop', '-1', '-threads', '0', '-i', tempSeamVidMp4);
          nextIdx = 1;
          filterParts.push(`[0:v]fps=${fps},settb=1/${fps},format=yuv420p[vscaled]`);
          vTag = applyStaticVisualGrading('[vscaled]', 'sv');
          initLogs.push(`[VISUAL] Video Seamless Crossfade Loop (${loopFade.toFixed(1)}s xfade) + Now Playing Mode A aktif.`);
        } else {
          args.push('-stream_loop', '-1', '-threads', '0', '-i', primary.localPath);
          nextIdx = 1;
          filterParts.push(`[0:v]${speedPrefix}${scalePadFor(p0W, p0H, isNonSdrOrFullRangeProbe(p0), p0ForceScale)},fps=${fps},settb=1/${fps},format=yuv420p[vscaled]`);
          vTag = applyStaticVisualGrading('[vscaled]', 'sv');
        }
        preBakeInfo = {
          cycleDur: bakeDur,
          isStillImage: false,
          copyMode: true,
          bakeDynamicTimestamp: true,
          explicitDurationTrim: true,
          bakeTsList: syncedCycleTimestamps,
        };
        initLogs.push(
          `[SPEED-BOOST] Video + Timestamp Now Playing dipre-bake 1 siklus playlist (${bakeDur.toFixed(1)}s) lalu diperbanyak ke ${durationSec}s dengan Stream Copy (-c:v copy)!`
        );
      } else if (hasSeamlessTransition && effVidDur > 1.8 && durationSec > effVidDur && loopFade >= 0.3 && effVidDur - 2 * loopFade >= 0.3) {
        // Real head-to-tail xfade crossfade loop using 2 independent inputs (zero split=2 deadlock/RAM-bloat!)
        const seamDecThr = '0';
        args.push('-threads', seamDecThr, '-i', primary.localPath);
        args.push('-threads', seamDecThr, '-t', (loopFade * spd + 2.0).toFixed(3), '-i', primary.localPath);
        nextIdx = 2;
        const speedPrefix = Math.abs(spd - 1) > 0.01 ? `setpts=${(1 / spd).toFixed(4)}*PTS,` : '';
        const cycleDur = effVidDur - loopFade;
        const xfadeOffset = Math.max(0.05, effVidDur - 2 * loopFade);
        const sPad = scalePadFor(p0W, p0H, isNonSdrOrFullRangeProbe(p0), p0ForceScale);
        filterParts.push(
          `[0:v]${speedPrefix}trim=start=${loopFade.toFixed(3)}:end=${effVidDur.toFixed(3)},setpts=PTS-STARTPTS,${sPad},fps=${fps},settb=1/${fps},format=yuv420p[v_main]`,
          `[1:v]${speedPrefix}trim=start=0:end=${loopFade.toFixed(3)},setpts=PTS-STARTPTS,${sPad},fps=${fps},settb=1/${fps},format=yuv420p[v_head]`,
          `[v_main][v_head]xfade=transition=fade:duration=${loopFade.toFixed(3)}:offset=${xfadeOffset.toFixed(3)}[v_cycle]`
        );
        const gradedCycleTag = applyStaticVisualGrading('[v_cycle]', 'cyc', false, cycleDur <= 35);
        let finalCycleTag = gradedCycleTag;
        let finalCycleDur = cycleDur;
        if (hasParticleEffect && !useHeavyFftSpectrum && noDynamicTexts && !hasDynamicTimestamp && canContainerCopyTs && cycleDur >= 0.5 && cycleDur < 4.5 && durationSec > cycleDur * 2.2) {
          const targetMinCycle = partSpeedVal <= 0.65 ? 8 : 6;
          const vMult = Math.min(3, Math.max(2, Math.ceil(targetMinCycle / cycleDur)));
          if (durationSec > cycleDur * vMult * 1.2) {
            const splitTags = Array.from({ length: vMult }, (_, k) => `[vc_xr_${k}]`);
            filterParts.push(`${gradedCycleTag}split=${vMult}${splitTags.join('')}`, `${splitTags.join('')}concat=n=${vMult}:v=1:a=0[v_cycle_xrep]`);
            finalCycleTag = '[v_cycle_xrep]';
            finalCycleDur = cycleDur * vMult;
          }
        }
        const loopFrames = Math.max(30, Math.ceil((finalCycleDur + 1) * fps));
        const syncedVidPart = (hasParticleEffect || useFastLoopSpectrum) && !useHeavyFftSpectrum && noDynamicTexts && !hasDynamicTimestamp && !hasMurotalSubtitle && canContainerCopyTs
          ? computeSyncedParticleCycle(finalCycleDur)
          : null;
        if ((isVisualPeriodic || syncedVidPart) && finalCycleDur >= 0.5 && finalCycleDur <= maxModeACycleSec && durationSec > finalCycleDur * 1.2) {
          if (syncedVidPart && particleBakeConfig) {
            particleBakeConfig.cycleSec = syncedVidPart.cycleSec;
            particleBakeConfig.exactTotalFrames = syncedVidPart.exactTotalFrames;
          }
          if (syncedVidPart && spectrumBakeConfig) {
            spectrumBakeConfig.cycleSec = syncedVidPart.cycleSec;
            spectrumBakeConfig.exactTotalFrames = syncedVidPart.exactTotalFrames;
          }
          vTag = finalCycleTag;
          preBakeInfo = { cycleDur: finalCycleDur, isStillImage: false, copyMode: true };
        } else if (cycleDur >= 0.5 && durationSec > cycleDur * 1.1 && loopFrames > 60) {
          // Avoid massive vf_loop RAM allocation (ENOMEM -12) when overlays are active: bake 1 cycle to .ts and -stream_loop -1 in Stage 2
          vTag = gradedCycleTag;
          preBakeInfo = { cycleDur, isStillImage: false, copyMode: false };
        } else {
          filterParts.push(`${gradedCycleTag}loop=loop=-1:size=${loopFrames}:start=0,setpts=N/(${fps}*TB),fps=${fps},settb=1/${fps}[vscaled]`);
          vTag = '[vscaled]';
        }
        initLogs.push(`[VISUAL] Video Seamless Crossfade Loop (${loopFade.toFixed(1)}s xfade) aktif.`);
      } else {
        const targetMinCycle = partSpeedVal <= 0.65 ? 8 : 6;
        const vMult =
          hasParticleEffect && !useHeavyFftSpectrum && noDynamicTexts && !hasDynamicTimestamp && canContainerCopyTs && effVidDur >= 0.5 && effVidDur < 4.5 && durationSec > effVidDur * 2.2
            ? Math.min(3, Math.max(2, Math.ceil(targetMinCycle / effVidDur)))
            : 1;
        const finalVidCycleDur = effVidDur * vMult;
        const syncedVidPart = (hasParticleEffect || useFastLoopSpectrum) && !useHeavyFftSpectrum && noDynamicTexts && !hasDynamicTimestamp && !hasMurotalSubtitle && canContainerCopyTs
          ? computeSyncedParticleCycle(finalVidCycleDur)
          : null;
        if ((isVisualPeriodic || syncedVidPart) && finalVidCycleDur >= 0.5 && finalVidCycleDur <= maxModeACycleSec && durationSec > finalVidCycleDur * 1.2) {
          if (syncedVidPart && particleBakeConfig) {
            particleBakeConfig.cycleSec = syncedVidPart.cycleSec;
            particleBakeConfig.exactTotalFrames = syncedVidPart.exactTotalFrames;
          }
          if (syncedVidPart && spectrumBakeConfig) {
            spectrumBakeConfig.cycleSec = syncedVidPart.cycleSec;
            spectrumBakeConfig.exactTotalFrames = syncedVidPart.exactTotalFrames;
          }
          if (vMult > 1) {
            args.push('-stream_loop', String(vMult - 1), '-threads', '0', '-i', primary.localPath);
          } else {
            args.push('-threads', '0', '-i', primary.localPath);
          }
          nextIdx = 1;
          const speedPrefix = Math.abs(spd - 1) > 0.01 ? `setpts=${(1 / spd).toFixed(4)}*PTS,` : '';
          filterParts.push(
            `[0:v]${speedPrefix}${scalePadFor(p0W, p0H, isNonSdrOrFullRangeProbe(p0), p0ForceScale)},fps=${fps},format=yuv420p[vscaled]`
          );
          vTag = applyStaticVisualGrading('[vscaled]', 'sv', false, finalVidCycleDur <= 35);
          preBakeInfo = { cycleDur: finalVidCycleDur, isStillImage: false, copyMode: true };
        } else if (
          effVidDur >= 0.5 &&
          canContainerCopyTs &&
          (() => {
            const isGpuModeBCheck = !/^libx26(4|5)$/.test(vcodec);
            const hasHeavyDynamicFx =
              hasBeatZoom || hasParticleEffect || useFastLoopSpectrum || useHeavyFftSpectrum || isTemporalFilter;
            const isTrackTileSingleVid =
              !hasMurotalSubtitle &&
              !useHeavyFftSpectrum &&
              noDynamicTexts &&
              hasTimestampOverlay &&
              timestampConfig?.mode === 'single' &&
              syncedCycleTimestamps.length >= 1 &&
              effVidDur <= 60 &&
              durationSec >= Math.max(45, effVidDur * 3.0);
            if (hasMurotalSubtitle) {
              if (effVidDur > (isGpuModeBCheck ? 45 : 90)) return false;
              return (
                (durationSec > effVidDur * 2.2 &&
                  ((effectsConfig.filterStyle && effectsConfig.filterStyle !== 'none') ||
                    effectsConfig.vignette ||
                    p0W !== targetRes.w ||
                    p0H !== targetRes.h ||
                    p0ForceScale ||
                    Math.abs(spd - 1) > 0.01)) ||
                (hasMurotalDim && durationSec > effVidDur * 2.8) ||
                (effVidDur <= 60 && durationSec >= Math.max(45, effVidDur * 2.5) && (os.cpus() || []).length >= 4)
              );
            }
            if (isTrackTileSingleVid) return true;
            if (isGpuModeBCheck) {
              // On GPU PCs, 1-pass GPU encoding is very fast; only Mode B short <= 18s clips repeated 4x+ with heavy CPU FX
              return effVidDur <= 18 && hasHeavyDynamicFx && durationSec >= Math.max(60, effVidDur * 4.0);
            }
            return (
              (hasDynamicTimestamp || hasTextOverlays || hasHeavyDynamicFx) &&
              effVidDur <= 45 &&
              durationSec >= Math.max(30, effVidDur * 2.2)
            );
          })()
        ) {
          args.push('-threads', '0', '-i', primary.localPath);
          nextIdx = 1;
          const speedPrefix = Math.abs(spd - 1) > 0.01 ? `setpts=${(1 / spd).toFixed(4)}*PTS,` : '';
          filterParts.push(
            `[0:v]${speedPrefix}${scalePadFor(p0W, p0H, isNonSdrOrFullRangeProbe(p0), p0ForceScale)},fps=${fps},settb=1/${fps},format=yuv420p[vscaled]`
          );
          vTag = applyStaticVisualGrading('[vscaled]', 'sv', false, effVidDur <= 35);
          preBakeInfo = { cycleDur: effVidDur, isStillImage: false, copyMode: false };
          initLogs.push(
            `[SPEED-BOOST] Pre-bake 1 siklus video (${effVidDur.toFixed(1)}s) untuk akselerasi Track-Tile / Multi-Worker HD.`
          );
        } else {
          args.push('-stream_loop', '-1', '-threads', '0', '-i', primary.localPath);
          nextIdx = 1;
          const speedPrefix = Math.abs(spd - 1) > 0.01 ? `setpts=${(1 / spd).toFixed(4)}*PTS,` : '';
          filterParts.push(
            `[0:v]${speedPrefix}${scalePadFor(p0W, p0H, isNonSdrOrFullRangeProbe(p0), p0ForceScale)},fps=${fps},format=yuv420p[vscaled]`
          );
          vTag = applyStaticVisualGrading('[vscaled]', 'sv');
        }
      }
    } else {
      // Multiple media items: ALL media loop together cleanly (zero split=2 deadlock/RAM-bloat!)
      const maxModeAMultiSec = Math.min(3600, Math.round(durationSec * 0.92));
      const decThr = validMedia.length <= 3 ? '0' : String(Math.max(2, Math.min(4, Math.floor(((os.cpus() || []).length || 2) / 2))));
      const clipMetas = validMedia.map((m) => {
        const spd = Math.max(0.25, Math.min(4.0, finiteNum(m.speed, 1) || 1));
        if (m.type === 'image') {
          const rawClipDur = Math.max(2, finiteNum(m.duration, 8) || 8);
          const estDur = Math.max(1, rawClipDur / spd);
          const imgFrames = Math.max(2, Math.round(estDur * fps));
          return { m, spd, isImage: true, clipDur: imgFrames / fps, imgFrames };
        }
        const cachedVp = videoProbeByItem.get(m);
        const p = cachedVp ? null : probeMediaFile(m.localPath);
        const vSt = p?.streams?.find((s) => s.codec_type === 'video') || {};
        const vMeta = cachedVp ? null : extractVideoStreamMeta(vSt);
        const segProbe = cachedVp || {
          pixFmt: (vSt.pix_fmt || '').toLowerCase(),
          colorRange: (vSt.color_range || '').toLowerCase(),
          colorTransfer: (vSt.color_transfer || '').toLowerCase(),
          colorSpace: (vSt.color_space || '').toLowerCase(),
          colorPrimaries: (vSt.color_primaries || '').toLowerCase(),
          needsForcedScale: vMeta.needsForcedScale,
        };
        const segW = cachedVp ? cachedVp.width : vMeta.width;
        const segH = cachedVp ? cachedVp.height : vMeta.height;
        const segForceScale = Boolean(segProbe.needsForcedScale);
        const rawDur = cachedVp ? cachedVp.duration : (parseFloat(p?.format?.duration || m.duration || '10') || 10);
        return { m, spd, isImage: false, clipDur: Math.max(0.8, rawDur / spd), segProbe, segW, segH, segForceScale };
      });

      const estJoinedDur = clipMetas.reduce((acc, cm, i) => {
        if (i === 0) return cm.clipDur;
        if (!hasSeamlessTransition) return acc + cm.clipDur;
        const sf = Math.min(crossfadeDuration, acc * 0.4, cm.clipDur * 0.4);
        return sf >= 0.25 ? acc + cm.clipDur - sf : acc + cm.clipDur;
      }, 0);
      const firstM = clipMetas[0];
      const lastM = clipMetas[clipMetas.length - 1];
      const loopFade = hasSeamlessTransition && estJoinedDur < durationSec + 1 && firstM.clipDur > 1.8 && lastM.clipDur > 1.8
        ? Math.min(crossfadeDuration, firstM.clipDur * 0.35, lastM.clipDur * 0.35)
        : 0;
      const useHeadTailClose = loopFade >= 0.3 && firstM.clipDur - 2 * loopFade >= 0.3;

      const segTags = [];
      const segDurs = [];
      clipMetas.forEach((cm, idx) => {
        const isTrimmedFirst = idx === 0 && useHeadTailClose;
        if (cm.isImage) {
          const segFrames = isTrimmedFirst ? Math.max(2, Math.round((cm.clipDur - loopFade) * fps)) : cm.imgFrames;
          args.push('-framerate', String(fps), '-i', cm.m.localPath);
          filterParts.push(
            `[${nextIdx}:v]scale=${targetRes.w}:${targetRes.h}:force_original_aspect_ratio=decrease:flags=lanczos${sdrScaleSuffix},pad=${targetRes.w}:${targetRes.h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,loop=loop=${segFrames - 1}:size=1:start=0,setpts=N/(${fps}*TB),fps=${fps},settb=1/${fps}[vseg_${idx}]`
          );
          segDurs.push(segFrames / fps);
        } else {
          args.push('-threads', decThr, '-i', cm.m.localPath);
          const speedPrefix = Math.abs(cm.spd - 1) > 0.01 ? `setpts=${(1 / cm.spd).toFixed(4)}*PTS,` : '';
          const trimPrefix = isTrimmedFirst
            ? `trim=start=${loopFade.toFixed(3)}:end=${cm.clipDur.toFixed(3)},setpts=PTS-STARTPTS,`
            : '';
          filterParts.push(
            `[${nextIdx}:v]${speedPrefix}${trimPrefix}${scalePadFor(cm.segW, cm.segH, isNonSdrOrFullRangeProbe(cm.segProbe), cm.segForceScale)},fps=${fps},settb=1/${fps},format=yuv420p[vseg_${idx}]`
          );
          segDurs.push(isTrimmedFirst ? cm.clipDur - loopFade : cm.clipDur);
        }
        segTags.push(`[vseg_${idx}]`);
        nextIdx++;
      });

      const joined = joinVisualSegments(segTags, segDurs, 'v');
      vTag = joined.tag;
      let cycleDur = joined.dur;
      if (hasSeamlessTransition) {
        initLogs.push(`[VISUAL] Seamless Crossfade (${crossfadeDuration.toFixed(1)}s xfade) antar ${segTags.length} klip media aktif.`);
      }

      if (useHeadTailClose) {
        const headIdx = nextIdx++;
        if (firstM.isImage) {
          const headFrames = Math.max(2, Math.round(loopFade * fps));
          args.push('-framerate', String(fps), '-i', firstM.m.localPath);
          filterParts.push(
            `[${headIdx}:v]scale=${targetRes.w}:${targetRes.h}:force_original_aspect_ratio=decrease:flags=lanczos${sdrScaleSuffix},pad=${targetRes.w}:${targetRes.h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,loop=loop=${headFrames - 1}:size=1:start=0,setpts=N/(${fps}*TB),fps=${fps},settb=1/${fps}[vc_head]`
          );
        } else {
          const speedPrefix0 = Math.abs(firstM.spd - 1) > 0.01 ? `setpts=${(1 / firstM.spd).toFixed(4)}*PTS,` : '';
          args.push('-threads', decThr, '-t', (loopFade * firstM.spd + 2.0).toFixed(3), '-i', firstM.m.localPath);
          filterParts.push(
            `[${headIdx}:v]${speedPrefix0}trim=start=0:end=${loopFade.toFixed(3)},setpts=PTS-STARTPTS,${scalePadFor(firstM.segW, firstM.segH, isNonSdrOrFullRangeProbe(firstM.segProbe), firstM.segForceScale)},fps=${fps},settb=1/${fps},format=yuv420p[vc_head]`
          );
        }
        const xfadeOffset = Math.max(0.05, cycleDur - loopFade);
        filterParts.push(`${vTag}[vc_head]xfade=transition=fade:duration=${loopFade.toFixed(3)}:offset=${xfadeOffset.toFixed(3)}[v_cycle]`);
        vTag = '[v_cycle]';
      }

      if (cycleDur < durationSec + 1) {
        const gradedMultiTag = applyStaticVisualGrading(vTag, useHeadTailClose ? 'mcyc' : 'mloop');
        const frameCount = Math.max(30, Math.ceil((cycleDur + 1) * fps));
        const syncedMultiPart = (hasParticleEffect || useFastLoopSpectrum) && !useHeavyFftSpectrum && noDynamicTexts && !hasDynamicTimestamp && !hasMurotalSubtitle && canContainerCopyTs
          ? computeSyncedParticleCycle(cycleDur)
          : null;
        if ((isVisualPeriodic || syncedMultiPart) && cycleDur >= 0.5 && cycleDur <= maxModeAMultiSec && durationSec > cycleDur * 1.2) {
          if (syncedMultiPart && particleBakeConfig) {
            particleBakeConfig.cycleSec = syncedMultiPart.cycleSec;
            particleBakeConfig.exactTotalFrames = syncedMultiPart.exactTotalFrames;
          }
          if (syncedMultiPart && spectrumBakeConfig) {
            spectrumBakeConfig.cycleSec = syncedMultiPart.cycleSec;
            spectrumBakeConfig.exactTotalFrames = syncedMultiPart.exactTotalFrames;
          }
          vTag = gradedMultiTag;
          preBakeInfo = { cycleDur, isStillImage: false, copyMode: true };
        } else if (cycleDur >= 0.5 && canContainerCopyTs && frameCount > 60 && ((cycleDur <= 60 && durationSec >= Math.max(30, cycleDur * 2.0)) || frameCount > 1800)) {
          vTag = gradedMultiTag;
          preBakeInfo = { cycleDur, isStillImage: false, copyMode: false };
        } else {
          filterParts.push(`${gradedMultiTag}loop=loop=-1:size=${frameCount}:start=0,setpts=N/(${fps}*TB),fps=${fps},settb=1/${fps}[vlooped]`);
          vTag = '[vlooped]';
        }
      } else {
        vTag = applyStaticVisualGrading(vTag, 'mnoloop');
      }
    }

    const computeSpectrumOverlayPosition = (specCfg, res) => {
      const pos = specCfg?.position || 'bottom';
      if (pos === 'top') return `x=(W-w)/2:y=${Math.round(res.h * 0.06)}`;
      if (pos === 'center') return 'x=(W-w)/2:y=(H-h)/2';
      if (pos === 'custom') {
        const cx = ((Number(specCfg.customX ?? 50)) / 100).toFixed(3);
        const cy = ((Number(specCfg.customY ?? 82)) / 100).toFixed(3);
        return `x='max(0,min(W-w,W*${cx}-w/2))':y='max(0,min(H-h,H*${cy}-h/2))'`;
      }
      return `x=(W-w)/2:y=H-h-${Math.round(res.h * 0.06)}`;
    };

    // Helper: append audio + overlays (Spectrum, Text, Timestamp, Grain) onto a video stream tag
    const appendOverlaysAndAudio = (
      baseVTag,
      audioStartIdx,
      targetFilters,
      targetArgsArr,
      includeSourceVideoAudioFallback,
      includeAudio = true,
      skipTemporalNoise = false,
      assDurationLimit = durationSec,
      tagSuffix = '',
      skipParticles = false,
      keepAudioOutput = true,
      skipFastSpectrum = false,
      skipBeatZoom = false,
      skipLogo = false,
      skipMurotal = false
    ) => {
      let curVTag = baseVTag;
      let nextAvailIdx = audioStartIdx;
      const pSfx = tagSuffix ? `${tagSuffix}` : '';

      // Motion Zoom Beat (smooth center beat-pulse zoom on background video/image)
      if (!skipBeatZoom && hasBeatZoom) {
        targetFilters.push(`${curVTag}${buildBeatZoomChain(0)}[vbzoom${pSfx}]`);
        curVTag = `[vbzoom${pSfx}]`;
        if (!pSfx) {
          initLogs.push(`[VISUAL] Motion Zoom Beat aktif (+${Math.round(beatZoomStrength * 100)}% beat pulse sinkron).`);
        }
      }

      // Temporal Film Grain / VHS Noise (skipped if already baked into periodic Stage 1)
      if (!skipTemporalNoise && isTemporalFilter) {
        targetFilters.push(`${curVTag}noise=alls=5:allf=t[vgrain${pSfx}]`);
        curVTag = `[vgrain${pSfx}]`;
      }

      // 0. BURN-IN VIDEO PARTICLE EFFECTS (Ultra-fast direct YUV alpha overlay without slow per-frame gblur / RGB24 roundtrip)
      if (!skipParticles && hasParticleEffect && particleMovPath) {
        const pIdx = nextAvailIdx++;
        targetArgsArr.push('-stream_loop', '-1', '-threads', '0', '-i', particleMovPath);
        const isGlowPart = isAdditiveParticleType(effectsConfig.particleType);
        targetFilters.push(
          `[${pIdx}:v]scale=${targetRes.w}:${targetRes.h}:flags=bicubic,format=yuva420p[vpart_alpha${pSfx}]`,
          `${curVTag}[vpart_alpha${pSfx}]overlay=0:0:shortest=1:format=yuv420:eval=init[vwithpart${pSfx}]`
        );
        curVTag = `[vwithpart${pSfx}]`;
        if (effectsConfig.vignette) {
          curVTag = applyFastVignetteOverlay(curVTag, `vvig_post${pSfx}`, targetFilters, targetArgsArr, () => nextAvailIdx++, `post${pSfx}`);
        }
        if (!pSfx) initLogs.push(`[VISUAL] Efek Partikel Video (${effectsConfig.particleType}) menyatu cepat via Direct YUV Overlay (${isGlowPart ? 'Luminous Glow' : 'Atmospheric Blend'}).`);
      }

      let finalAudioTag = '';
      if (includeAudio) {
        ({ nextIdx: nextAvailIdx, finalAudioTag } = buildAudioInputsAndFilters(
          nextAvailIdx,
          targetFilters,
          targetArgsArr,
          !keepAudioOutput
        ));
      }

      // 1. BURN-IN SPECTRUM VISUALIZER
      if (!skipFastSpectrum && useFastLoopSpectrum && spectrumMovPath && spectrumLayout) {
        const sIdx = nextAvailIdx++;
        const specPos = computeSpectrumOverlayPosition(spectrumConfig, targetRes);
        targetArgsArr.push('-stream_loop', '-1', '-threads', '0', '-i', spectrumMovPath);
        targetFilters.push(
          `[${sIdx}:v]scale=${spectrumLayout.scaleW}:${spectrumLayout.scaleH}:flags=bicubic,format=yuva420p[vspec_fast${pSfx}]`
        );
        targetFilters.push(
          `${curVTag}[vspec_fast${pSfx}]overlay=${specPos}:shortest=1:format=yuv420:eval=init[vwithspec${pSfx}]`
        );
        curVTag = `[vwithspec${pSfx}]`;
        if (!pSfx) {
          initLogs.push(
            `[VISUAL] Spektrum Modern Ringan (${spectrumConfig.style}) aktif (Pre-Baked RGBA ${spectrumLayout.spriteW}x${spectrumLayout.spriteH} -> ${spectrumLayout.scaleW}x${spectrumLayout.scaleH}).`
          );
        }
      } else if (useHeavyFftSpectrum && finalAudioTag) {
        const scheme = spectrumConfig.colorScheme || 'cyan_purple';
        let c1 = '0x06b6d4';
        let c2 = '0xa855f7';
        if (scheme === 'sunset_fire') { c1 = '0xf97316'; c2 = '0xef4444'; }
        else if (scheme === 'emerald_gold') { c1 = '0x10b981'; c2 = '0xeab308'; }
        else if (scheme === 'electric_blue') { c1 = '0x38bdf8'; c2 = '0x6366f1'; }
        else if (scheme === 'monochrome_white') { c1 = '0xffffff'; c2 = '0xcbd5e1'; }
        else if (scheme === 'custom') {
          c1 = toFfmpegHexColor(spectrumConfig.customColor1 || '#06b6d4');
          c2 = toFfmpegHexColor(spectrumConfig.customColor2 || '#a855f7');
        }

        const hScale = Number(spectrumConfig.heightScale || 1.0);
        const specW = Math.max(160, Math.round((targetRes.w * 0.84) / 2) * 2);
        const specH = Math.max(64, Math.min(Math.round(targetRes.h * 0.6), Math.round((targetRes.h * 0.22 * hScale) / 2) * 2));
        const renderSpecW = Math.max(240, Math.round((specW * 0.75) / 2) * 2);
        const renderSpecH = Math.max(64, Math.round((specH * 0.75) / 2) * 2);

        let specFeedTag = finalAudioTag;
        if (keepAudioOutput) {
          targetFilters.push(`${finalAudioTag}asplit=2[a_for_spec${pSfx}][a_out_clean${pSfx}]`);
          finalAudioTag = `[a_out_clean${pSfx}]`;
          specFeedTag = `[a_for_spec${pSfx}]`;
        }

        const style = spectrumConfig.style || 'bars';
        const isWave = style === 'neon_wave' || style === 'double_wave' || style === 'glowing_line';
        const specInputRate = isWave ? 16000 : Math.min(44100, Math.max(16000, fps * 1024));
        const specSourceFilter = isWave
          ? `showwaves=s=${renderSpecW}x${renderSpecH}:rate=${fps}:mode=${style === 'glowing_line' ? 'line' : 'cline'}:colors=${c1}|${c2}:scale=sqrt`
          : `showfreqs=s=${renderSpecW}x${renderSpecH}:mode=${style === 'frequency_dots' ? 'dot' : 'bar'}:ascale=log:fscale=log:win_size=1024:colors=${c1}|${c2}`;

        targetFilters.push(
          `${specFeedTag}aresample=${specInputRate}:async=1,aformat=sample_fmts=fltp:channel_layouts=mono,${specSourceFilter},fps=${fps},colorkey=0x000000:0.12:0.18,scale=${specW}:${specH}:flags=bicubic,format=yuva420p[vspec_alpha${pSfx}]`
        );

        const specPos = computeSpectrumOverlayPosition(spectrumConfig, targetRes);
        targetFilters.push(`${curVTag}[vspec_alpha${pSfx}]overlay=${specPos}:shortest=1:format=yuv420:eval=init[vwithspec${pSfx}]`);
        curVTag = `[vwithspec${pSfx}]`;
        initLogs.push(`[VISUAL] Spektrum Audio FFT Reaktif 1:1 (${style}) aktif (${renderSpecW}x${renderSpecH} -> ${specW}x${specH}).`);
      }

      // 2 & 3. BURN-IN TEKS & TIMESTAMP OVERLAY (Prefer fast 1-pass libass .ass filter, fallback to drawtext)
      const effectiveTsList = preBakeInfo?.bakeTsList || resolvedTimestamps;
      const useAssFastPath = (hasTextOverlays || (hasTimestampOverlay && effectiveTsList.length > 0)) && supportsAssFilter(ffmpegBin);
      if (useAssFastPath) {
        const assPath = buildAssSubtitleFile({
          jobId,
          targetRes,
          resScale,
          activeTexts,
          hasTextOverlays,
          tsList: effectiveTsList,
          hasTimestampOverlay,
          timestampConfig,
          assTargetDur: assDurationLimit,
          tsInitialOffsetSec,
          tempFiles,
        });
        if (assPath) {
          targetFilters.push(`${curVTag}ass='${toFilterPath(assPath)}'[vass${pSfx}]`);
          curVTag = `[vass${pSfx}]`;
          if (hasTextOverlays && !pSfx) {
            initLogs.push(`[VISUAL] ${activeTexts.length} Teks on Video dirender cepat via 1-Pass ASS Subtitle Engine.`);
          }
          if (hasTimestampOverlay && !pSfx) {
            initLogs.push(
              `[VISUAL] Overlay Timestamp (${timestampConfig.mode === 'full' ? 'Full Tracklist' : 'Now Playing'}) dirender cepat via ASS Engine.`
            );
          }
        }
      } else {
        const fontFilePath = resolveSystemFontFile();
        const fontOpt = fontFilePath ? `fontfile='${fontFilePath}':` : '';

        if (hasTextOverlays) {
          activeTexts.forEach((txt, idx) => {
            const txtPath = path.join(os.tmpdir(), `loopizz_txt_${jobId}${pSfx}_${idx}.txt`);
            fs.writeFileSync(txtPath, String(txt.text || ''), 'utf8');
            tempFiles.push(txtPath);

            const fSize = Math.max(14, Math.round((Number(txt.fontSize) || 24) * resScale));
            const fColor = toFfmpegHexColor(txt.color || '#ffffff', Number(txt.opacity ?? 1.0));
            const pad = Math.round(12 * resScale);

            let xyExpr = `x=(w-tw)/2:y=h-th-${Math.round(68 * resScale)}`;
            if (txt.position === 'top_left') {
              xyExpr = `x=${Math.round(48 * resScale)}:y=${Math.round(48 * resScale)}`;
            } else if (txt.position === 'top_center') {
              xyExpr = `x=(w-tw)/2:y=${Math.round(52 * resScale)}`;
            } else if (txt.position === 'bottom_left') {
              xyExpr = `x=${Math.round(48 * resScale)}:y=h-th-${Math.round(52 * resScale)}`;
            } else if (txt.position === 'center') {
              xyExpr = 'x=(w-tw)/2:y=(h-th)/2';
            } else if (txt.position === 'custom') {
              const tx = (Math.max(2, Math.min(98, finiteNum(txt.customX, 50))) / 100).toFixed(3);
              const ty = (Math.max(2, Math.min(98, finiteNum(txt.customY, 85))) / 100).toFixed(3);
              xyExpr = `x='max(12,min(w-tw-12,w*${tx}-tw/2))':y='max(12,min(h-th-12,h*${ty}-th/2))'`;
            }

            const boxFlag = txt.hasBackground ? `:box=1:boxcolor=0x0f172a@0.78:boxborderw=${pad}` : '';
            const startSec = Math.max(0, finiteNum(txt.startSec, 0));
            const endSec = startSec + Math.max(0.5, finiteNum(txt.durationSec, 10) || 10);

            targetFilters.push(
              `${curVTag}drawtext=${fontOpt}textfile='${toFilterPath(txtPath)}':fontsize=${fSize}:fontcolor=${fColor}${boxFlag}:${xyExpr}:enable='between(t,${startSec.toFixed(2)},${endSec.toFixed(2)})'[vtxt${pSfx}_${idx}]`
            );
            curVTag = `[vtxt${pSfx}_${idx}]`;
          });
          if (!pSfx) initLogs.push(`[VISUAL] ${activeTexts.length} Teks on Video diterapkan ke hasil render.`);
        }

        if (hasTimestampOverlay && effectiveTsList.length > 0) {
          const tsList = effectiveTsList;
          const tsWidthScale = Math.max(0.55, Math.min(2.2, finiteNum(timestampConfig?.widthScale, 1.0)));
          const fSize = Math.max(
            12,
            Math.round((finiteNum(timestampConfig.fontSize, 14) || 14) * resScale * 1.15 * (0.62 + 0.38 * tsWidthScale))
          );
          const bgAlpha = Math.max(0, Math.min(1, finiteNum(timestampConfig.bgOpacity, 0.85)));
          const pad = Math.round(12 * resScale * (0.65 + 0.35 * tsWidthScale));
          const margin = Math.round(36 * resScale);
          const formatTsTitle = (t, i) => `${t.trackNumber || i + 1}  ${t.title || `Track ${i + 1}`}`;

          let tsXyExpr = `x=${margin}:y=h-th-${margin}`;
          if (timestampConfig.position === 'top_left') {
            tsXyExpr = `x=${margin}:y=${margin}`;
          } else if (timestampConfig.position === 'top_right') {
            tsXyExpr = `x=w-tw-${margin}:y=${margin}`;
          } else if (timestampConfig.position === 'bottom_right') {
            tsXyExpr = `x=w-tw-${margin}:y=h-th-${margin}`;
          } else if (timestampConfig.position === 'bottom_center') {
            tsXyExpr = `x=(w-tw)/2:y=h-th-${margin}`;
          } else if (timestampConfig.position === 'custom') {
            const cx = (Math.max(1, Math.min(95, finiteNum(timestampConfig.customX, 3))) / 100).toFixed(3);
            const cy = (Math.max(1, Math.min(95, finiteNum(timestampConfig.customY, 88))) / 100).toFixed(3);
            tsXyExpr = `x='max(12,min(w-tw-12,w*${cx}))':y='max(12,min(h-th-12,h*${cy}))'`;
          }

          const boxFlag = bgAlpha > 0.02 ? `:box=1:boxcolor=0x0a0f1d@${bgAlpha.toFixed(2)}:boxborderw=${pad}` : '';
          const textColor = toFfmpegHexColor('#ffffff');

          if (timestampConfig.mode === 'full') {
            const totalTs = tsList.length;
            if (totalTs <= 8) {
              const fullTxtPath = path.join(os.tmpdir(), `loopizz_ts_full_${jobId}${pSfx}.txt`);
              const lines = ['TRACKLIST', ...tsList.map((t, i) => formatTsTitle(t, i))];
              fs.writeFileSync(fullTxtPath, lines.join('\n'), 'utf8');
              tempFiles.push(fullTxtPath);

              targetFilters.push(
                `${curVTag}drawtext=${fontOpt}textfile='${toFilterPath(fullTxtPath)}':fontsize=${fSize}:fontcolor=${textColor}${boxFlag}:${tsXyExpr}[vts_full${pSfx}]`
              );
              curVTag = `[vts_full${pSfx}]`;
            } else {
              const numCols = totalTs <= 30 ? 2 : Math.min(4, Math.ceil(totalTs / 15));
              const rowsPerCol = Math.ceil(totalTs / numCols);
              const dtFont = Math.max(11, Math.min(fSize, Math.floor((targetRes.h - margin * 2) / Math.max(1, (rowsPerCol + 2) * 1.4))));
              const colStepX = Math.round((targetRes.w - margin * 2) / numCols);
              const maxLen = numCols === 2 ? 32 : 22;
              for (let c = 0; c < numCols; c++) {
                const slice = tsList.slice(c * rowsPerCol, (c + 1) * rowsPerCol);
                if (slice.length === 0) continue;
                const colPath = path.join(os.tmpdir(), `loopizz_ts_col${c}_${jobId}${pSfx}.txt`);
                const colLines = [
                  c === 0 ? `TRACKLIST (${totalTs})` : `(${c + 1}/${numCols})`,
                  ...slice.map((t, idx) => {
                    const gIdx = c * rowsPerCol + idx;
                    const raw = formatTsTitle(t, gIdx);
                    return raw.length > maxLen ? `${raw.slice(0, maxLen - 2)}..` : raw;
                  }),
                ];
                fs.writeFileSync(colPath, colLines.join('\n'), 'utf8');
                tempFiles.push(colPath);
                const colX = margin + c * colStepX;
                const colYExpr = timestampConfig.position?.startsWith('top') ? `${margin}` : `h-th-${margin}`;
                targetFilters.push(
                  `${curVTag}drawtext=${fontOpt}textfile='${toFilterPath(colPath)}':fontsize=${dtFont}:fontcolor=${textColor}${boxFlag}:x=${colX}:y=${colYExpr}[vts_col${pSfx}_${c}]`
                );
                curVTag = `[vts_col${pSfx}_${c}]`;
              }
            }
          } else {
            const totalCycleDur = Math.max(1, tsList[tsList.length - 1].endSec || 60);
            tsList.forEach((t, i) => {
              const singleTxtPath = path.join(os.tmpdir(), `loopizz_ts_${jobId}${pSfx}_${i}.txt`);
              fs.writeFileSync(singleTxtPath, `▶ ${formatTsTitle(t, i)}`, 'utf8');
              tempFiles.push(singleTxtPath);

              const sSec = Math.max(0, Number(t.startSec || 0));
              const eSec = Math.max(sSec + 0.5, Number(t.endSec || sSec + 10));
              const enableExpr =
                tsInitialOffsetSec > 0.05
                  ? `gte(t,${tsInitialOffsetSec.toFixed(2)})*between(mod(t-${tsInitialOffsetSec.toFixed(2)},${totalCycleDur.toFixed(2)}),${sSec.toFixed(2)},${eSec.toFixed(2)})`
                  : `between(mod(t,${totalCycleDur.toFixed(2)}),${sSec.toFixed(2)},${eSec.toFixed(2)})`;
              targetFilters.push(
                `${curVTag}drawtext=${fontOpt}textfile='${toFilterPath(singleTxtPath)}':fontsize=${fSize}:fontcolor=${textColor}${boxFlag}:${tsXyExpr}:enable='${enableExpr}'[vts${pSfx}_${i}]`
              );
              curVTag = `[vts${pSfx}_${i}]`;
            });
          }
          if (!pSfx) initLogs.push(`[VISUAL] Overlay Timestamp (${timestampConfig.mode === 'full' ? 'Full Tracklist' : 'Now Playing'}) diterapkan ke hasil render.`);
        }
      }

      // 3b. BURN-IN MUROTAL QUR'AN SUBTITLE (Ultra-Fast ASS libass Hardsub OR Cropped PNG Band Overlay)
      if (!skipMurotal && hasMurotalAssHardsub && murotalSyncedCues.length > 0) {
        const murAssPath = path.join(os.tmpdir(), `loopizz_murass_${jobId}${pSfx}.ass`);
        buildMurotalAssFile(murotalSyncedCues, murAssPath, targetRes.w, targetRes.h);
        tempFiles.push(murAssPath);
        targetFilters.push(`${curVTag}ass='${toFilterPath(murAssPath)}'[vmurotal${pSfx}]`);
        curVTag = `[vmurotal${pSfx}]`;
        if (!pSfx) {
          initLogs.push(
            `[MUROTAL ASS TURBO] ${murotalSyncedCues.length} cue subtitle permanen dicetak cepat via libass (tanpa PNG overlay berat).`
          );
        }
      } else if (!skipMurotal && hasMurotalPngHardsub) {
        const { getSafeSessionDir, escapeConcatPath, writeTransparentPngSync } = require('./murotalService.cjs');
        const { sessionDir } = getSafeSessionDir(murotalConfig.sessionId);
        murotalSessionDir = sessionDir;

        const crop = murotalConfig.cropRegion || {};
        const rx = Math.max(0, Math.min(targetRes.w - 32, Math.round(Number(crop.x) || 0)));
        const ry = Math.max(0, Math.min(targetRes.h - 32, Math.round(Number(crop.y) || 0)));
        const rw = Math.max(32, Math.min(targetRes.w - rx, Math.round(Number(crop.w) || targetRes.w)));
        const rh = Math.max(32, Math.min(targetRes.h - ry, Math.round(Number(crop.h) || targetRes.h)));
        const safeRw = rw % 2 === 0 ? rw : rw - 1;
        const safeRh = rh % 2 === 0 ? rh : rh - 1;

        const blankPng = path.join(os.tmpdir(), `loopizz_murblank_${jobId}${pSfx}.png`);
        writeTransparentPngSync(blankPng, safeRw, safeRh);
        tempFiles.push(blankPng);

        const validTimeline = murotalCues
          .filter((c) => Number.isInteger(c?.index) && Number(c?.endSec) > Number(c?.startSec))
          .sort((a, b) => Number(a.startSec) - Number(b.startSec));

        const concatLines = [];
        let cursor = 0;
        let lastFile = blankPng;

        for (const item of validTimeline) {
          const cueFile = path.resolve(sessionDir, `cue_${String(item.index).padStart(4, '0')}.png`);
          if (!cueFile.startsWith(sessionDir + path.sep) || !fs.existsSync(cueFile)) continue;

          const s = Math.max(cursor, Math.min(durationSec, Number(item.startSec)));
          const e = Math.max(s + 0.05, Math.min(durationSec + 0.2, Number(item.endSec)));

          if (s - cursor >= 0.04) {
            concatLines.push(`file '${escapeConcatPath(blankPng)}'`);
            concatLines.push(`duration ${(s - cursor).toFixed(3)}`);
            lastFile = blankPng;
          }
          concatLines.push(`file '${escapeConcatPath(cueFile)}'`);
          concatLines.push(`duration ${(e - s).toFixed(3)}`);
          lastFile = cueFile;
          cursor = e;
        }

        if (concatLines.length > 0) {
          if (cursor < durationSec + 0.1) {
            concatLines.push(`file '${escapeConcatPath(blankPng)}'`);
            concatLines.push(`duration ${(durationSec + 0.2 - cursor).toFixed(3)}`);
            lastFile = blankPng;
          }
          concatLines.push(`file '${escapeConcatPath(lastFile)}'`);

          const concatTxtPath = path.join(os.tmpdir(), `loopizz_murconcat_${jobId}${pSfx}.txt`);
          fs.writeFileSync(concatTxtPath, concatLines.join('\n'), 'utf8');
          tempFiles.push(concatTxtPath);

          const subIdx = nextAvailIdx++;
          targetArgsArr.push('-f', 'concat', '-safe', '0', '-i', concatTxtPath);
          targetFilters.push(
            `[${subIdx}:v]format=yuva420p[vsub${pSfx}]`,
            `${curVTag}[vsub${pSfx}]overlay=x=${rx}:y=${ry}:shortest=0:eof_action=pass:format=yuv420:eval=init[vmurotal${pSfx}]`
          );
          curVTag = `[vmurotal${pSfx}]`;
          if (!pSfx) {
            initLogs.push(
              `[MUROTAL FAST-OVERLAY] ${validTimeline.length} cue subtitle pita hemat-piksel (${safeRw}x${safeRh} di Y=${ry}) diterapkan cepat via FFmpeg.`
            );
          }
        }
      }

      // 4. BURN-IN WORKSPACE LOGO OVERLAY (Top layer, preserves PNG alpha & custom opacity/position)
      if (!skipLogo && hasLogoOverlay) {
        const logoIdx = nextAvailIdx++;
        const logoSpec = getLogoOverlaySpec();
        targetArgsArr.push('-i', logoConfig.localPath);
        targetFilters.push(
          `[${logoIdx}:v]${logoSpec.prepChain}[vlogo${pSfx}]`,
          `${curVTag}[vlogo${pSfx}]${logoSpec.overlayExpr}[vwithlogo${pSfx}]`
        );
        curVTag = `[vwithlogo${pSfx}]`;
        if (!pSfx) {
          initLogs.push(
            `[VISUAL] Logo Overlay (${logoConfig.name || 'Logo'}) dicetak presisi (lebar ${logoSpec.logoW}px, posisi ${Math.round(Number(logoConfig.x) || 0)}%,${Math.round(Number(logoConfig.y) || 0)}%, opasitas ${Math.round(logoSpec.alpha * 100)}%).`
          );
        }
      }

      targetFilters.push(`${curVTag}${getFinalSdrNormChain(vcodec.endsWith('_qsv'))}[vfinal${pSfx}]`);
      return { finalAudioTag };
    };


    const parseBitrateKbps = (val, fallbackKbps = 8000) => {
      const s = String(val || '').trim().toLowerCase();
      const num = parseFloat(s);
      if (!Number.isFinite(num) || num <= 0) return fallbackKbps;
      if (s.endsWith('k')) return Math.max(300, Math.round(num));
      if (s.endsWith('m')) return Math.max(300, Math.round(num * 1000));
      return num >= 200 ? Math.round(num) : Math.max(300, Math.round(num * 1000));
    };

    const pushVideoEncoderFlags = (targetArgs, isStillImageMode, gopFps, overrideCpu = false, cycleDurSec = 0, isFinalContainer = true) => {
      const activeCodec = overrideCpu ? (useHevc ? 'libx265' : 'libx264') : vcodec;
      const isCbrMode = compressionMode === 'cbr';
      const isHighBitrate = compressionMode === 'high_bitrate';
      const is4kRes = Math.max(targetRes.w, targetRes.h) >= 2560;
      const is720Res = targetRes.w <= 1280 && targetRes.h <= 1280;
      const defaultHdBitrate = is4kRes
        ? (fps > 45 ? '40M' : '28M')
        : is720Res
        ? (fps > 45 ? '10M' : '8M')
        : (fps > 45 ? '16M' : '12M');
      const rawMaxBitrate = renderConfig.videoBitrate || defaultHdBitrate;
      const parsedUserKbps = parseBitrateKbps(rawMaxBitrate, is720Res ? 8000 : 12000);
      const minHdCapKbps = is4kRes ? (fps > 45 ? 65000 : 45000) : is720Res ? (fps > 45 ? 14000 : 10000) : (fps > 45 ? 32000 : 24000);
      // In non-CBR modes (Visually Lossless / High Bitrate), keep a generous HD bitrate ceiling so complex frames never block/blur
      const targetKbps = isCbrMode ? parsedUserKbps : Math.max(parsedUserKbps, minHdCapKbps);
      const maxBitrate = `${targetKbps}k`;
      const bufsize = `${targetKbps * 2}k`;
      const reqKeyframeRaw = renderConfig.keyframeIntervalSec;
      const reqKeyframeSec =
        reqKeyframeRaw === undefined || reqKeyframeRaw === null || reqKeyframeRaw === ''
          ? 2
          : Number(reqKeyframeRaw);
      const isAutoSmartGop = !Number.isFinite(reqKeyframeSec) || reqKeyframeSec <= 0;
      const defaultGop = isStillImageMode ? fps * 10 : fps * 8;
      let smartGop;
      if (!isAutoSmartGop) {
        const clampedSec = Math.max(1, Math.min(30, reqKeyframeSec));
        const requestedFrames = Math.max(fps, Math.round(fps * clampedSec));
        smartGop =
          gopFps && cycleDurSec > 0
            ? Math.max(fps, Math.min(requestedFrames, Math.round(cycleDurSec * fps)))
            : requestedFrames;
      } else {
        smartGop = gopFps
          ? (cycleDurSec > 0
              ? Math.max(fps, Math.min(fps * 10, Math.round(cycleDurSec * fps)))
              : defaultGop)
          : defaultGop;
      }

      const reqProfile = ['high', 'main', 'baseline'].includes(renderConfig.h264Profile)
        ? renderConfig.h264Profile
        : null;
      const effectiveH264Profile = reqProfile || 'high';
      const reqBframes =
        renderConfig.bFrames === '2' || renderConfig.bFrames === 2
          ? '2'
          : renderConfig.bFrames === '0' || renderConfig.bFrames === 0
          ? '0'
          : null;
      const isCfrMode = renderConfig.frameRateMode === 'cfr';

      // Default to superfast (keeps CABAC, in-loop deblocking, 8x8dct, AQ) — benchmarked 55% faster & equal/higher SSIM than veryfast on CBR, and avoid ultrafast (which disables deblocking & causes severe macroblocking)
      const requestedPreset = renderConfig.preset || 'superfast';
      const targetPreset = requestedPreset === 'ultrafast' ? 'superfast' : requestedPreset;
      const isFastPresetTier = targetPreset === 'ultrafast' || targetPreset === 'superfast' || targetPreset === 'veryfast';
      const cbrX264Params = isFastPresetTier
        ? 'nal-hrd=cbr:force-cfr=1:open-gop=0:aq-mode=2:aq-strength=1.0:deblock=-1,-1:rc-lookahead=15:b-adapt=0'
        : 'nal-hrd=cbr:force-cfr=1:open-gop=0:aq-mode=2:aq-strength=1.0:deblock=-1,-1:rc-lookahead=25';

      targetArgs.push('-threads', '0');
      targetArgs.push('-c:v', activeCodec);

      if (activeCodec === 'libx264') {
        let bframesSetInParams = false;
        if (isCbrMode) {
          targetArgs.push(
            '-preset',
            targetPreset,
            '-b:v',
            maxBitrate,
            '-minrate',
            maxBitrate,
            '-maxrate',
            maxBitrate,
            '-bufsize',
            bufsize,
            '-x264-params',
            cbrX264Params,
            '-flags',
            '+cgop'
          );
        } else {
          const reqCrf = Number(renderConfig.crf || 19);
          const useCrispSuperfastParams = !isStillImageMode && targetPreset === 'superfast';
          const effCrf = isHighBitrate
            ? Math.max(13, Math.min(16, reqCrf <= 20 ? Math.min(reqCrf, 15) : 15))
            : useCrispSuperfastParams
            ? Math.max(15, Math.min(18, reqCrf >= 21 ? 17 : reqCrf - 2))
            : Math.max(15, Math.min(19, reqCrf >= 22 ? 17 : reqCrf - 1));
          targetArgs.push('-preset', targetPreset, '-crf', String(effCrf));
          if (useCrispSuperfastParams) {
            const turboBf = reqBframes === '0' || effectiveH264Profile === 'baseline' ? '0:rc-lookahead=0' : '2:b-adapt=0:rc-lookahead=8';
            targetArgs.push(
              '-x264-params',
              `mbtree=0:bframes=${turboBf}:weightp=0:aq-mode=2:aq-strength=1.0:deblock=-1,-1:8x8dct=1:cabac=1:subme=1:me=dia`
            );
            bframesSetInParams = true;
          } else if (!isStillImageMode) {
            targetArgs.push('-x264-params', 'aq-mode=2:aq-strength=1.0:deblock=-1,-1');
          }
          if (!isStillImageMode) {
            targetArgs.push('-maxrate', maxBitrate, '-bufsize', bufsize);
          }
          if (isStillImageMode) {
            targetArgs.push('-tune', 'stillimage');
          }
        }
        targetArgs.push('-profile:v', effectiveH264Profile);
        if (!bframesSetInParams && reqBframes !== null && effectiveH264Profile !== 'baseline') {
          targetArgs.push('-bf', reqBframes);
        }
        targetArgs.push('-g', String(smartGop), '-sc_threshold', '0');
        if (gopFps || !isAutoSmartGop) {
          targetArgs.push('-keyint_min', String(isCbrMode ? smartGop : Math.min(smartGop, fps)));
        }
        if (!overrideCpu) {
          const modeTxt = isCbrMode
            ? `CBR Constant Bitrate ${maxBitrate} · HD Closed GOP`
            : isHighBitrate
            ? 'High Bitrate HD'
            : targetPreset === 'superfast' && !isStillImageMode
            ? 'Crisp HD 1080p (Fast-Path CRF 17 · B-Frames)'
            : 'Visually Lossless HD';
          const extraTxt = `, profile=${effectiveH264Profile}${reqBframes !== null ? `, bf=${reqBframes}` : ''}${isCfrMode ? ', CFR' : ''}`;
          initLogs.push(
            `[ENCODER] CPU libx264 (${modeTxt}, Keyframe/GOP ${(smartGop / fps).toFixed(1)}s [${smartGop}f], preset=${targetPreset}${extraTxt})`
          );
        }
      } else if (activeCodec === 'libx265') {
        const hevcPreset =
          targetPreset === 'superfast' || targetPreset === 'ultrafast'
            ? 'superfast'
            : targetPreset === 'fast' || targetPreset === 'medium' || targetPreset === 'slow'
            ? targetPreset
            : 'veryfast';
        const reqCrf = Number(renderConfig.crf || 21);
        const hevcCrf = isHighBitrate
          ? String(Math.max(15, Math.min(18, reqCrf <= 20 ? Math.min(reqCrf, 17) : 17)))
          : compressionMode === 'hevc_ultra'
          ? '21'
          : String(Math.max(17, Math.min(22, reqCrf >= 23 ? 19 : reqCrf - 1)));
        const minKeyint = isCbrMode ? smartGop : Math.min(smartGop, fps);
        const baseX265Params = `log-level=error:keyint=${smartGop}:min-keyint=${minKeyint}:scenecut=0:open-gop=0:deblock=-1,-1`;
        if (isCbrMode) {
          targetArgs.push(
            '-preset',
            hevcPreset,
            '-b:v',
            maxBitrate,
            '-minrate',
            maxBitrate,
            '-maxrate',
            maxBitrate,
            '-bufsize',
            bufsize,
            '-x265-params',
            `${baseX265Params}:strict-cbr=1:vbv-maxrate=${targetKbps}:vbv-bufsize=${targetKbps * 2}`
          );
        } else {
          targetArgs.push(
            '-preset',
            hevcPreset,
            '-crf',
            hevcCrf,
            '-maxrate',
            maxBitrate,
            '-bufsize',
            bufsize,
            '-x265-params',
            baseX265Params
          );
        }
        targetArgs.push('-g', String(smartGop));
        if (!isFinalContainer || ext === 'mp4' || ext === 'mov') targetArgs.push('-tag:v', 'hvc1');
        if (!overrideCpu) {
          initLogs.push(
            `[ENCODER] CPU libx265 HEVC (H.265 · ${isCbrMode ? 'CBR ' + maxBitrate : isHighBitrate ? 'Master HD CRF ' + hevcCrf : 'HD CRF ' + hevcCrf}, Keyframe/GOP ${(smartGop / fps).toFixed(1)}s [${smartGop}f], preset=${hevcPreset}, tag=hvc1)`
          );
        }
      } else {
        if (activeCodec === 'h264_nvenc' || activeCodec === 'hevc_nvenc') {
          const useModernNv = supportsModernNvencPreset(ffmpegBin, activeCodec);
          const nvPresetMap = {
            ultrafast: 'p4',
            superfast: 'p4',
            veryfast: 'p4',
            fast: 'p5',
            medium: 'p5',
            slow: 'p6',
            slower: 'p7',
          };
          const nvPreset = useModernNv ? (nvPresetMap[targetPreset] || 'p4') : 'hq';
          if (isCbrMode) {
            if (useModernNv) {
              targetArgs.push('-preset', nvPreset, '-spatial-aq', '1', '-temporal-aq', '1', '-aq-strength', '9', '-rc-lookahead', isFastPresetTier ? '10' : '16');
            } else {
              targetArgs.push('-preset', nvPreset, '-spatial-aq', '1', '-rc-lookahead', '10');
            }
            targetArgs.push('-rc', 'cbr', '-b:v', maxBitrate, '-minrate', maxBitrate, '-maxrate', maxBitrate, '-bufsize', bufsize, '-flags', '+cgop');
          } else if (isHighBitrate) {
            const cqHigh = activeCodec.startsWith('hevc_') ? '17' : '15';
            targetArgs.push('-preset', nvPreset, '-spatial-aq', '1', '-temporal-aq', '1', '-aq-strength', '9', '-rc', 'vbr', '-cq', cqHigh, '-b:v', '0', '-maxrate', maxBitrate, '-bufsize', bufsize);
          } else {
            const cq = activeCodec.startsWith('hevc_') ? '19' : '17';
            targetArgs.push('-preset', nvPreset, '-spatial-aq', '1', '-temporal-aq', '1', '-aq-strength', '9', '-rc', 'vbr', '-cq', cq, '-b:v', '0', '-maxrate', maxBitrate, '-bufsize', bufsize);
          }
          if (!activeCodec.startsWith('hevc_')) targetArgs.push('-profile:v', effectiveH264Profile);
          if (reqBframes !== null && effectiveH264Profile !== 'baseline') targetArgs.push('-bf', reqBframes);
        } else if (activeCodec === 'h264_qsv' || activeCodec === 'hevc_qsv') {
          const qsvPreset =
            targetPreset === 'medium' || targetPreset === 'slow' || targetPreset === 'slower'
              ? 'medium'
              : targetPreset === 'superfast'
              ? 'faster'
              : 'faster';
          if (isCbrMode) {
            targetArgs.push('-preset', qsvPreset, '-look_ahead', '0', '-bf', '0', '-async_depth', '8', '-b:v', maxBitrate, '-maxrate', maxBitrate, '-bufsize', bufsize);
          } else if (isHighBitrate && !supportsQsvIcq(ffmpegBin, activeCodec)) {
            targetArgs.push('-preset', qsvPreset, '-look_ahead', '0', '-bf', '0', '-async_depth', '8', '-b:v', maxBitrate, '-maxrate', maxBitrate, '-bufsize', bufsize);
          } else if (supportsQsvIcq(ffmpegBin, activeCodec)) {
            const gq = isHighBitrate
              ? (activeCodec.startsWith('hevc_') ? '17' : '15')
              : (activeCodec.startsWith('hevc_') ? '19' : '17');
            targetArgs.push('-preset', qsvPreset, '-look_ahead', '0', '-bf', '0', '-async_depth', '8', '-global_quality', gq, '-maxrate', maxBitrate, '-bufsize', bufsize);
          } else {
            const qsvTargetRate = `${Math.max(is720Res ? 6000 : 12000, Math.round(targetKbps * 0.9))}k`;
            targetArgs.push('-preset', qsvPreset, '-look_ahead', '0', '-bf', '0', '-async_depth', '8', '-b:v', qsvTargetRate, '-maxrate', maxBitrate, '-bufsize', bufsize);
          }
          if (!activeCodec.startsWith('hevc_')) targetArgs.push('-profile:v', effectiveH264Profile);
        } else if (activeCodec === 'h264_amf' || activeCodec === 'hevc_amf') {
          const amfQuality = targetPreset === 'superfast' && !isCbrMode ? 'balanced' : 'quality';
          if (isCbrMode) {
            targetArgs.push('-quality', 'balanced', '-rc', 'cbr', '-b:v', maxBitrate, '-minrate', maxBitrate, '-maxrate', maxBitrate, '-bufsize', bufsize);
          } else if (isHighBitrate) {
            const qpI = activeCodec.startsWith('hevc_') ? '16' : '14';
            const qpP = activeCodec.startsWith('hevc_') ? '17' : '15';
            targetArgs.push('-quality', amfQuality, '-rc', 'cqp', '-qp_i', qpI, '-qp_p', qpP);
          } else {
            const qp = activeCodec.startsWith('hevc_') ? '18' : '16';
            const qpP = activeCodec.startsWith('hevc_') ? '19' : '17';
            targetArgs.push('-quality', amfQuality, '-rc', 'cqp', '-qp_i', qp, '-qp_p', qpP);
          }
          if (!activeCodec.startsWith('hevc_')) targetArgs.push('-profile:v', effectiveH264Profile);
        } else if (activeCodec === 'h264_videotoolbox' || activeCodec === 'hevc_videotoolbox') {
          if (isCbrMode || !supportsVideoToolboxQ(ffmpegBin, activeCodec)) {
            targetArgs.push('-b:v', maxBitrate, '-maxrate', maxBitrate, '-bufsize', bufsize);
          } else if (isHighBitrate) {
            targetArgs.push('-q:v', activeCodec.startsWith('hevc_') ? '82' : '84');
          } else {
            targetArgs.push('-q:v', activeCodec.startsWith('hevc_') ? '76' : '78');
          }
          if (!activeCodec.startsWith('hevc_')) targetArgs.push('-profile:v', effectiveH264Profile);
        } else {
          targetArgs.push('-b:v', maxBitrate);
        }
        targetArgs.push('-g', String(smartGop));
        if (activeCodec.startsWith('hevc_') && (!isFinalContainer || ext === 'mp4' || ext === 'mov')) {
          targetArgs.push('-tag:v', 'hvc1');
        }
        if (!overrideCpu) {
          initLogs.push(
            `[ENCODER] GPU ${activeCodec} (${isCbrMode ? 'CBR Constant Bitrate ' + maxBitrate : isHighBitrate ? 'HD Master VBR (Max ' + maxBitrate + ')' : 'HD Cepat Crisp (Max ' + maxBitrate + ')'}, Keyframe/GOP ${(smartGop / fps).toFixed(1)}s [${smartGop}f])`
          );
        }
      }
      targetArgs.push('-r', String(fps));
      if (isCfrMode) {
        targetArgs.push(supportsFpsModeOption(ffmpegBin) ? '-fps_mode' : '-vsync', 'cfr');
      }
      if (!isFinalContainer || ext === 'mp4' || ext === 'mov') {
        targetArgs.push('-video_track_timescale', '90000');
      }
      if (enforceSdrYuv420p) {
        targetArgs.push(...sdrColorOutputArgs);
        if (!overrideCpu) {
          initLogs.push('[COLOR] Format Piksel dikunci ke yuv420p (8-bit SDR · TV Range BT.709) — bebas yuvj420p & HDR/10-bit.');
        }
      }
      targetArgs.push('-pix_fmt', activeCodec.endsWith('_qsv') ? 'nv12' : 'yuv420p');
    };

    if (introPreBake) {
      // Standalone Intro (1x at front, never looped) + Loop Media 2-Stage Pipeline
      const tempIntroMp4 = path.join(os.tmpdir(), `loopizz_intro_${jobId}.mp4`);
      const tempLoopMp4 = path.join(os.tmpdir(), `loopizz_loop_${jobId}.mp4`);
      tempFiles.push(tempIntroMp4, tempLoopMp4);

      let introOutTag = introPreBake.introTag;
      let lpOutTag = introPreBake.loopTag;
      if (introPreBake.copyMode && introPreBake.seamlessFadeDur >= 0.25) {
        const fDur = introPreBake.seamlessFadeDur;
        const xfOff = Math.max(0.05, introPreBake.introDur - fDur);
        filterParts.push(`${lpOutTag}split=2[ilp_join][ilp_pure]`);
        filterParts.push(`${introOutTag}[ilp_join]xfade=transition=fade:duration=${fDur.toFixed(3)}:offset=${xfOff.toFixed(3)}[vint_joined]`);
        introOutTag = '[vint_joined]';
        lpOutTag = '[ilp_pure]';
      }
      if (introPreBake.copyMode && hasBeatZoom) {
        const firstBeatDur = introPreBake.seamlessFadeDur >= 0.25
          ? (introPreBake.introDur - introPreBake.seamlessFadeDur + introPreBake.loopDur)
          : introPreBake.introDur;
        filterParts.push(`${introOutTag}${buildBeatZoomChain(firstBeatDur)}[vint_bz]`);
        filterParts.push(`${lpOutTag}${buildBeatZoomChain(introPreBake.loopDur)}[vlp_bz]`);
        introOutTag = '[vint_bz]';
        lpOutTag = '[vlp_bz]';
        initLogs.push(`[VISUAL] Motion Zoom Beat (+${Math.round(beatZoomStrength * 100)}%) dibakar sinkron di Stage 1 Intro+Loop agar Stage 2 tetap Stream Copy!`);
      }
      if (introPreBake.copyMode && isTemporalFilter) {
        filterParts.push(`${introOutTag}noise=alls=5:allf=t[vint_gr]`);
        filterParts.push(`${lpOutTag}noise=alls=5:allf=t[vlp_gr]`);
        introOutTag = '[vint_gr]';
        lpOutTag = '[vlp_gr]';
      }

      if (introPreBake.copyMode && hasParticleEffect && particleMovPath) {
        const pPartIdx = nextIdx++;
        args.push('-stream_loop', '-1', '-threads', '0', '-i', particleMovPath);
        filterParts.push(
          `[${pPartIdx}:v]scale=${targetRes.w}:${targetRes.h}:flags=bicubic,format=yuva420p,split=2[vpart_int][vpart_lp]`,
          `${introOutTag}[vpart_int]overlay=0:0:shortest=1:format=yuv420:eval=init[vint_part]`,
          `${lpOutTag}[vpart_lp]overlay=0:0:shortest=1:format=yuv420:eval=init[vlp_part]`
        );
        introOutTag = '[vint_part]';
        lpOutTag = '[vlp_part]';
        if (effectsConfig.vignette) {
          introOutTag = applyFastVignetteOverlay(introOutTag, 'vint_vigp', filterParts, args, () => nextIdx++, 'intp');
          lpOutTag = applyFastVignetteOverlay(lpOutTag, 'vlp_vigp', filterParts, args, () => nextIdx++, 'lpp');
        }
        initLogs.push(`[VISUAL] Efek Partikel (${effectsConfig.particleType}) dibakar cepat di Stage 1 Intro+Loop agar Stage 2 tetap Stream Copy!`);
      }

      if (introPreBake.copyMode && useFastLoopSpectrum && spectrumMovPath && spectrumLayout) {
        const pSpecIdx = nextIdx++;
        const specPos = computeSpectrumOverlayPosition(spectrumConfig, targetRes);
        args.push('-stream_loop', '-1', '-threads', '0', '-i', spectrumMovPath);
        filterParts.push(
          `[${pSpecIdx}:v]scale=${spectrumLayout.scaleW}:${spectrumLayout.scaleH}:flags=bicubic,format=yuva420p,split=2[vspec_int][vspec_lp]`,
          `${introOutTag}[vspec_int]overlay=${specPos}:shortest=1:format=yuv420:eval=init[vint_spec]`,
          `${lpOutTag}[vspec_lp]overlay=${specPos}:shortest=1:format=yuv420:eval=init[vlp_spec]`
        );
        introOutTag = '[vint_spec]';
        lpOutTag = '[vlp_spec]';
        initLogs.push(`[VISUAL] Spektrum Modern Ringan (${spectrumConfig.style}) dibakar di Stage 1 Intro+Loop agar Stage 2 tetap Stream Copy (-c:v copy)!`);
      }

      if (introPreBake.copyMode && hasLogoOverlay) {
        const pLogoIdx = nextIdx++;
        const logoSpec = getLogoOverlaySpec();
        args.push('-i', logoConfig.localPath);
        filterParts.push(
          `[${pLogoIdx}:v]${logoSpec.prepChain},split=2[vlogo_int][vlogo_lp]`,
          `${introOutTag}[vlogo_int]${logoSpec.overlayExpr}[vint_logo]`,
          `${lpOutTag}[vlogo_lp]${logoSpec.overlayExpr}[vlp_logo]`
        );
        introOutTag = '[vint_logo]';
        lpOutTag = '[vlp_logo]';
        initLogs.push(`[VISUAL] Logo Overlay (${logoConfig.name || 'Logo'}) dibakar di Stage 1 Intro+Loop agar Stage 2 tetap Stream Copy (-c:v copy)!`);
      }

      const firstSegDur = introPreBake.seamlessFadeDur >= 0.25
        ? (introPreBake.introDur - introPreBake.seamlessFadeDur + introPreBake.loopDur)
        : introPreBake.introDur;
      const introHasStaticOverlays =
        introPreBake.copyMode &&
        Boolean((hasTimestampOverlay && timestampConfig?.mode === 'full') || (hasTextOverlays && allTextsArePermanent));

      let introMapPad = '[vint_final]';
      let loopMapPad = '[vlp_final]';
      if (introHasStaticOverlays) {
        appendOverlaysAndAudio(introOutTag, nextIdx, filterParts, args, false, false, true, firstSegDur, '_int', true, true, true, true, true, true);
        appendOverlaysAndAudio(lpOutTag, nextIdx, filterParts, args, false, false, true, introPreBake.loopDur, '_lp', true, true, true, true, true, true);
        introMapPad = '[vfinal_int]';
        loopMapPad = '[vfinal_lp]';
      } else {
        const introFinalNorm = getFinalSdrNormChain(introPreBake.copyMode && vcodec.endsWith('_qsv'));
        filterParts.push(`${introOutTag}${introFinalNorm}[vint_final]`);
        filterParts.push(`${lpOutTag}${introFinalNorm}[vlp_final]`);
      }

      args.push('-filter_threads', '0', '-filter_complex_threads', '0', '-filter_complex', filterParts.join(';'));

      if (introPreBake.copyMode) {
        modeLabel = introPreBake.seamlessFadeDur >= 0.25
          ? `Intro Standalone (${introPreBake.introDur.toFixed(1)}s) + Seamless Crossfade (${introPreBake.seamlessFadeDur.toFixed(1)}s) + Stream Copy Loop (-c:v copy)`
          : `Intro Standalone (${introPreBake.introDur.toFixed(1)}s) + Stream Copy Loop (-c:v copy)`;
        args.push('-map', introMapPad, '-an');
        pushVideoEncoderFlags(args, false, fps, false, firstSegDur, false);
        args.push('-f', 'mp4', tempIntroMp4);
        args.push('-map', loopMapPad, '-an');
        pushVideoEncoderFlags(args, false, fps, false, introPreBake.loopDur, false);
        args.push('-f', 'mp4', tempLoopMp4);

        const concatLines = [`file '${toConcatPath(tempIntroMp4)}'`];
        const remDur = Math.max(0, durationSec - firstSegDur + 2);
        const loopReps = durationSec > firstSegDur
          ? Math.min(20000, Math.max(1, Math.ceil(remDur / Math.max(0.5, introPreBake.loopDur))))
          : 0;
        for (let r = 0; r < loopReps; r++) {
          concatLines.push(`file '${toConcatPath(tempLoopMp4)}'`);
        }
        const introConcatPath = path.join(os.tmpdir(), `loopizz_intro_concat_${jobId}.txt`);
        fs.writeFileSync(introConcatPath, concatLines.join('\n'), 'utf8');
        tempFiles.push(introConcatPath);

        const stage2Args = ['-y', '-f', 'concat', '-safe', '0', '-i', introConcatPath];
        const totalAudioInputs = validAudio.length + validSfx.length + (introHasOriginalAudio ? 1 : 0);
        if (totalAudioInputs === 0 && !hasActiveMainVideoAudio) {
          stage2Args.push('-t', String(durationSec), '-map', '0:v:0', '-an', '-c:v', 'copy');
        } else if (audioLoopPreBake?.isCopyReadyTs && !hasActiveMainVideoAudio) {
          stage2Args.push('-stream_loop', '-1', '-i', audioLoopPreBake.filePath);
          stage2Args.push('-t', String(durationSec), '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'copy');
          if (audioLoopPreBake?.needsAdtsBsf && (ext === 'mp4' || ext === 'mov')) {
            stage2Args.push('-bsf:a', 'aac_adtstoasc');
          }
        } else if (
          validAudio.length === 1 &&
          validSfx.length === 0 &&
          !introHasOriginalAudio &&
          !hasActiveMainVideoAudio &&
          introMusicDelayMs === 0 &&
          !masteringActive &&
          !hasMurotalAudioProcessing &&
          !hasTimelineTrackMods &&
          !hasAudioCrossfade &&
          Math.abs((validAudio[0].volume ?? 1) - 1) < 0.05
        ) {
          const aMeta0 = audioTrackMeta[0];
          if (aMeta0?.codec === 'aac' && canContainerCopyTs) {
            const sAud = ensureSingleAacLoopSource(validAudio[0].localPath, aMeta0.effDur);
            stage2Args.push('-stream_loop', '-1', '-i', sAud.inputPath);
            stage2Args.push('-t', String(durationSec), '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'copy');
            if (sAud.isTsInput && (ext === 'mp4' || ext === 'mov')) {
              stage2Args.push('-bsf:a', 'aac_adtstoasc');
            }
          } else {
            stage2Args.push('-stream_loop', '-1', '-i', validAudio[0].localPath);
            stage2Args.push('-t', String(durationSec), '-map', '0:v:0', '-map', '1:a:0');
            stage2Args.push('-c:v', 'copy', ...fastAacArgs);
          }
        } else {
          const s2Filter = [];
          const { finalAudioTag: s2AudioTag } = buildAudioInputsAndFilters(1, s2Filter, stage2Args);
          if (s2Filter.length > 0) {
            stage2Args.push('-filter_threads', '0', '-filter_complex_threads', '0', '-filter_complex', s2Filter.join(';'));
          }
          stage2Args.push('-t', String(durationSec), '-map', '0:v:0');
          if (s2AudioTag) {
            stage2Args.push('-map', s2AudioTag, '-c:v', 'copy', ...fastAacArgs);
          } else {
            stage2Args.push('-an', '-c:v', 'copy');
          }
        }
        stage2Args.push('-avoid_negative_ts', 'make_zero');
        injectMurotalSoftsub(stage2Args);
        if (useHevc && (ext === 'mp4' || ext === 'mov')) {
          stage2Args.push('-tag:v', 'hvc1');
        }
        if (ext === 'mp4' || ext === 'mov') {
          stage2Args.push('-video_track_timescale', '90000', '-movflags', durationSec > 120 ? '+use_metadata_tags' : '+faststart+use_metadata_tags');
        }
        stage2Args.push(...buildMetadataArgs(metadata, clientClock));
        stage2Args.push(outputPath);

        preBakeJob = {
          cycleDur: introPreBake.introDur + introPreBake.loopDur,
          stage2Args,
          isOverlayStage2: false,
          canCpuFallback: !/^libx26(4|5)$/.test(vcodec) && hwReq !== 'cpu',
          introConcatRefresh: {
            introConcatPath,
            tempIntroPath: tempIntroMp4,
            tempLoopPath: tempLoopMp4,
            loopReps,
            fps,
          },
        };
      } else {
        modeLabel = introPreBake.seamlessFadeDur >= 0.25
          ? `Intro Standalone (1x) + Seamless Crossfade (${introPreBake.seamlessFadeDur.toFixed(1)}s) + Loop + Overlay`
          : 'Intro Standalone (1x) + Loop + Visual Overlay Pipeline';
        args.push('-map', '[vint_final]', '-an', '-threads', '0', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-g', String(fps * 2), '-keyint_min', String(fps), '-sc_threshold', '0', '-r', String(fps), '-video_track_timescale', '90000', ...sdrColorOutputArgs, '-pix_fmt', 'yuv420p', '-f', 'mp4', tempIntroMp4);
        args.push('-map', '[vlp_final]', '-an', '-threads', '0', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-g', String(fps * 2), '-keyint_min', String(fps), '-sc_threshold', '0', '-r', String(fps), '-video_track_timescale', '90000', ...sdrColorOutputArgs, '-pix_fmt', 'yuv420p', '-f', 'mp4', tempLoopMp4);

        const stage2Args = ['-y', '-threads', '0', '-i', tempIntroMp4, '-stream_loop', '-1', '-threads', '0', '-i', tempLoopMp4];
        const s2Filters = [];
        if (introPreBake.seamlessFadeDur >= 0.25) {
          const fDur = introPreBake.seamlessFadeDur;
          const xfOff = Math.max(0.05, introPreBake.introDur - fDur);
          s2Filters.push(
            `[0:v]setpts=PTS-STARTPTS,setsar=1,fps=${fps},settb=1/${fps}[vint_0]`,
            `[1:v]setpts=PTS-STARTPTS,setsar=1,fps=${fps},settb=1/${fps}[vlp_1]`,
            `[vint_0][vlp_1]xfade=transition=fade:duration=${fDur.toFixed(3)}:offset=${xfOff.toFixed(3)}[v_intro_base]`
          );
        } else {
          s2Filters.push(
            `[0:v]setpts=PTS-STARTPTS,setsar=1,fps=${fps},settb=1/${fps}[vint_0]`,
            `[1:v]setpts=PTS-STARTPTS,setsar=1,fps=${fps},settb=1/${fps}[vlp_1]`,
            '[vint_0][vlp_1]concat=n=2:v=1:a=0[v_intro_base]'
          );
        }
        const { finalAudioTag: s2AudioTag } = appendOverlaysAndAudio('[v_intro_base]', 2, s2Filters, stage2Args, true);
        stage2Args.push('-filter_threads', '0', '-filter_complex_threads', '0', '-filter_complex', s2Filters.join(';'));
        stage2Args.push('-t', String(durationSec), '-map', '[vfinal]');
        if (s2AudioTag) {
          stage2Args.push('-map', s2AudioTag, ...fastAacArgs);
        } else {
          stage2Args.push('-an');
        }
        pushVideoEncoderFlags(stage2Args, false, null);
        injectMurotalSoftsub(stage2Args);
        if (ext === 'mp4' || ext === 'mov') {
          stage2Args.push('-movflags', durationSec > 120 ? '+use_metadata_tags' : '+faststart+use_metadata_tags');
        }
        stage2Args.push(...buildMetadataArgs(metadata, clientClock));
        stage2Args.push(outputPath);

        preBakeJob = {
          cycleDur: introPreBake.introDur + introPreBake.loopDur,
          stage2Args,
          isOverlayStage2: true,
          canCpuFallback: !/^libx26(4|5)$/.test(vcodec) && hwReq !== 'cpu',
        };
      }
    } else if (preBakeInfo && preBakeInfo.copyMode) {
      // Mode A: 2-Stage Loop Pre-Bake + Ultra-Fast -stream_loop -1 -c:v copy (exact CFR via MP4 90kHz timescale, 0 extra file handles & 0 extra RAM)
      modeLabel = `Pre-Bake 1 Siklus (${preBakeInfo.cycleDur.toFixed(1)}s) + Stream Copy Loop (-c:v copy)`;
      const tempCycleMp4 = path.join(os.tmpdir(), `loopizz_cycle_${jobId}.mp4`);
      tempFiles.push(tempCycleMp4);

      if (hasBeatZoom) {
        filterParts.push(`${vTag}${buildBeatZoomChain(preBakeInfo.cycleDur)}[vbzoom_pre]`);
        vTag = '[vbzoom_pre]';
        initLogs.push(`[VISUAL] Motion Zoom Beat (+${Math.round(beatZoomStrength * 100)}%) di-Pre-Bake sinkron 1 siklus (${preBakeInfo.cycleDur.toFixed(1)}s) agar Stage 2 tetap Stream Copy (-c:v copy)!`);
      }

      if (isTemporalFilter) {
        filterParts.push(`${vTag}noise=alls=5:allf=t[vgrain_pre]`);
        vTag = '[vgrain_pre]';
        initLogs.push(`[VISUAL] Efek Grain/VHS (${effectsConfig.filterStyle}) di-Pre-Bake sebagai siklus ${preBakeInfo.cycleDur.toFixed(1)}s agar tetap Stream Copy (-c:v copy)!`);
      }

      // Apply Full Tracklist, Still-Image Playlist Now Playing, Playlist-Cycle Spectrum, Fast Loop Spectrum, Permanent Text Overlays, Periodic Particles, OR Logo Overlay into 1-cycle MP4
      if (
        (hasTimestampOverlay && timestampConfig?.mode === 'full') ||
        preBakeInfo.bakeDynamicTimestamp ||
        preBakeInfo.bakeSpectrum ||
        useFastLoopSpectrum ||
        allTextsArePermanent ||
        hasParticleEffect ||
        hasLogoOverlay
      ) {
        const cycleAssDur = preBakeInfo.cycleDur;
        const needStage1AudioForSpec = Boolean(preBakeInfo.bakeSpectrum);
        appendOverlaysAndAudio(
          vTag,
          nextIdx,
          filterParts,
          args,
          needStage1AudioForSpec,
          needStage1AudioForSpec,
          true,
          cycleAssDur,
          '',
          false,
          !needStage1AudioForSpec,
          false,
          true,
          false,
          true
        );
      } else {
        filterParts.push(`${vTag}${getFinalSdrNormChain(vcodec.endsWith('_qsv'))}[vfinal]`);
      }

      args.push('-filter_threads', '0', '-filter_complex_threads', '0', '-filter_complex', filterParts.join(';'));
      if (preBakeInfo.bakeSpectrum || preBakeInfo.explicitDurationTrim) {
        args.push('-t', preBakeInfo.cycleDur.toFixed(3));
      }
      args.push('-map', '[vfinal]', '-an');
      pushVideoEncoderFlags(args, preBakeInfo.isStillImage, fps, false, preBakeInfo.cycleDur, false);
      args.push('-f', 'mp4', tempCycleMp4);

      // Build Stage 2 arguments using -stream_loop -1 on exact-timescale MP4 (1 file handle, instant 100x+ speed, exact 30/60/24 fps CFR without B-frame seam gap)
      const stage2Args = ['-y', '-stream_loop', '-1', '-i', tempCycleMp4];
      const totalAudioInputs = validAudio.length + validSfx.length;

      if (totalAudioInputs === 0 && !hasActiveMainVideoAudio) {
        stage2Args.push('-t', String(durationSec), '-map', '0:v:0', '-an', '-c:v', 'copy');
      } else if (audioLoopPreBake?.isCopyReadyTs && !hasActiveMainVideoAudio) {
        stage2Args.push('-stream_loop', '-1', '-i', audioLoopPreBake.filePath);
        stage2Args.push('-t', String(durationSec), '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'copy');
        if (audioLoopPreBake?.needsAdtsBsf && (ext === 'mp4' || ext === 'mov')) {
          stage2Args.push('-bsf:a', 'aac_adtstoasc');
        }
        initLogs.push('[SPEED-BOOST] Stage 2 menggabungkan Video (-c:v copy) + Playlist Audio (-c:a copy)!');
      } else if (
        validAudio.length === 1 &&
        validSfx.length === 0 &&
        !hasActiveMainVideoAudio &&
        !masteringActive &&
        !hasMurotalAudioProcessing &&
        !hasTimelineTrackMods &&
        !hasAudioCrossfade &&
        Math.abs((validAudio[0].volume ?? 1) - 1) < 0.05
      ) {
        const aMeta0 = audioTrackMeta[0];
        if (aMeta0?.codec === 'aac' && canContainerCopyTs) {
          const sAud = ensureSingleAacLoopSource(validAudio[0].localPath, aMeta0.effDur);
          stage2Args.push('-stream_loop', '-1', '-i', sAud.inputPath);
          stage2Args.push('-t', String(durationSec), '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'copy');
          if (sAud.isTsInput && (ext === 'mp4' || ext === 'mov')) {
            stage2Args.push('-bsf:a', 'aac_adtstoasc');
          }
        } else {
          stage2Args.push('-stream_loop', '-1', '-i', validAudio[0].localPath);
          stage2Args.push('-t', String(durationSec), '-map', '0:v:0', '-map', '1:a:0');
          stage2Args.push('-c:v', 'copy', ...fastAacArgs);
        }
      } else {
        const s2Filter = [];
        const { finalAudioTag: s2AudioTag } = buildAudioInputsAndFilters(1, s2Filter, stage2Args);
        if (s2Filter.length > 0) {
          stage2Args.push('-filter_threads', '0', '-filter_complex_threads', '0', '-filter_complex', s2Filter.join(';'));
        }
        stage2Args.push('-t', String(durationSec), '-map', '0:v:0');
        if (s2AudioTag) {
          stage2Args.push('-map', s2AudioTag, '-c:v', 'copy', ...fastAacArgs);
        } else {
          stage2Args.push('-an', '-c:v', 'copy');
        }
      }

      stage2Args.push('-avoid_negative_ts', 'make_zero');
      injectMurotalSoftsub(stage2Args);
      if (useHevc && (ext === 'mp4' || ext === 'mov')) {
        stage2Args.push('-tag:v', 'hvc1');
      }
      if (ext === 'mp4' || ext === 'mov') {
        stage2Args.push('-video_track_timescale', '90000', '-movflags', durationSec > 120 ? '+use_metadata_tags' : '+faststart+use_metadata_tags');
      }
      stage2Args.push(...buildMetadataArgs(metadata, clientClock));
      stage2Args.push(outputPath);

      initLogs.push(
        `[SPEED-BOOST] 2-Stage Loop Pre-Bake aktif! Hanya encode 1 siklus (${preBakeInfo.cycleDur.toFixed(1)}s), lalu perbanyak hingga ${durationSec}s dengan Stream Copy (-c:v copy) presisi ${fps} fps CFR.`
      );
      preBakeJob = { cycleDur: preBakeInfo.cycleDur, stage2Args, isOverlayStage2: false, canCpuFallback: !/^libx26(4|5)$/.test(vcodec) && hwReq !== 'cpu' };
    } else if (preBakeInfo && !preBakeInfo.copyMode) {
      // Mode B: Disk-cached 1-cycle intermediate bake with periodic visual FX pre-baked ONCE -> eliminates ENOMEM & unlocks Multi-Worker Stage 2!
      modeLabel = `Disk-Safe Loop Intermediate (${preBakeInfo.cycleDur.toFixed(1)}s) + Turbo Stage 2`;
      const tempCycleMp4 = path.join(os.tmpdir(), `loopizz_cycle_ov_${jobId}.mp4`);
      tempFiles.push(tempCycleMp4);

      let modeBBakedBeatZoom = false;
      let modeBBakedNoise = false;
      let modeBBakedParticles = false;
      let modeBBakedFastSpec = false;
      let modeBBakedLogo = false;

      if (hasBeatZoom) {
        filterParts.push(`${vTag}${buildBeatZoomChain(preBakeInfo.cycleDur)}[vbzoom_mb]`);
        vTag = '[vbzoom_mb]';
        modeBBakedBeatZoom = true;
        initLogs.push(`[SPEED-BOOST] Motion Zoom Beat (+${Math.round(beatZoomStrength * 100)}%) dipre-bake 1 siklus di Stage 1 agar Stage 2 tetap ringan & paralel.`);
      }

      if (isTemporalFilter) {
        filterParts.push(`${vTag}noise=alls=5:allf=t[vgrain_mb]`);
        vTag = '[vgrain_mb]';
        modeBBakedNoise = true;
      }

      const wantsSyncedMovB = hasParticleEffect || useFastLoopSpectrum;
      const cycleTotalFramesB = Math.max(1, Math.round(preBakeInfo.cycleDur * fps));
      const maxMbPartFrames = Math.min(300, Math.max(fps * 4, Math.round(fps * 9)));
      let syncedModeB = wantsSyncedMovB ? computeSyncedParticleCycle(preBakeInfo.cycleDur) : null;
      if (wantsSyncedMovB && syncedModeB) {
        const curDiff = Math.abs(cycleTotalFramesB - Math.round(cycleTotalFramesB / syncedModeB.exactTotalFrames) * syncedModeB.exactTotalFrames);
        if ((curDiff > 1 && cycleTotalFramesB > maxMbPartFrames) || syncedModeB.exactTotalFrames > maxMbPartFrames) {
          const minMbFrames = Math.max(60, Math.round(fps * 3.5));
          let bestF = Math.min(maxMbPartFrames, fps * defaultParticleCycleSec);
          let bestErr = Infinity;
          for (let div = 2; div <= 12; div++) {
            const cand = Math.round(cycleTotalFramesB / div);
            if (cand >= minMbFrames && cand <= maxMbPartFrames) {
              const err = Math.abs(cycleTotalFramesB - div * cand);
              if (err < bestErr) {
                bestErr = err;
                bestF = cand;
              }
            }
          }
          syncedModeB = { cycleSec: Math.max(2, Math.round(bestF / fps)), exactTotalFrames: bestF };
        }
      }
      const canSyncModeBMov = Boolean(
        syncedModeB &&
        syncedModeB.exactTotalFrames > 0 &&
        syncedModeB.exactTotalFrames <= 300
      );

      if (canSyncModeBMov) {
        if (hasParticleEffect && particleBakeConfig && particleMovPath) {
          particleBakeConfig.cycleSec = syncedModeB.cycleSec;
          particleBakeConfig.exactTotalFrames = syncedModeB.exactTotalFrames;
          const pMbIdx = nextIdx++;
          args.push('-stream_loop', '-1', '-threads', '0', '-i', particleMovPath);
          filterParts.push(
            `[${pMbIdx}:v]scale=${targetRes.w}:${targetRes.h}:flags=bicubic,format=yuva420p[vpart_mb]`,
            `${vTag}[vpart_mb]overlay=0:0:shortest=1:format=yuv420:eval=init[vwithpart_mb]`
          );
          vTag = '[vwithpart_mb]';
          if (effectsConfig.vignette) {
            vTag = applyFastVignetteOverlay(vTag, 'vvig_mb', filterParts, args, () => nextIdx++, 'mb');
          }
          modeBBakedParticles = true;
          initLogs.push(`[SPEED-BOOST] Efek Partikel (${effectsConfig.particleType}) disinkronkan & dipre-bake di Stage 1 (${syncedModeB.exactTotalFrames} frame/siklus).`);
        }
        if (useFastLoopSpectrum && spectrumBakeConfig && spectrumMovPath && spectrumLayout) {
          spectrumBakeConfig.cycleSec = syncedModeB.cycleSec;
          spectrumBakeConfig.exactTotalFrames = syncedModeB.exactTotalFrames;
          const sMbIdx = nextIdx++;
          const specPos = computeSpectrumOverlayPosition(spectrumConfig, targetRes);
          args.push('-stream_loop', '-1', '-threads', '0', '-i', spectrumMovPath);
          filterParts.push(
            `[${sMbIdx}:v]scale=${spectrumLayout.scaleW}:${spectrumLayout.scaleH}:flags=bicubic,format=yuva420p[vspec_mb]`,
            `${vTag}[vspec_mb]overlay=${specPos}:shortest=1:format=yuv420:eval=init[vwithspec_mb]`
          );
          vTag = '[vwithspec_mb]';
          modeBBakedFastSpec = true;
          initLogs.push(`[SPEED-BOOST] Spektrum Ringan (${spectrumConfig.style}) disinkronkan & dipre-bake di Stage 1.`);
        }
      }

      if (hasLogoOverlay && !hasMurotalSubtitle) {
        const logoIdxMb = nextIdx++;
        const logoSpecMb = getLogoOverlaySpec();
        args.push('-i', logoConfig.localPath);
        filterParts.push(
          `[${logoIdxMb}:v]${logoSpecMb.prepChain}[vlogo_mb]`,
          `${vTag}[vlogo_mb]${logoSpecMb.overlayExpr}[vwithlogo_mb]`
        );
        vTag = '[vwithlogo_mb]';
        modeBBakedLogo = true;
        initLogs.push(`[SPEED-BOOST] Logo Overlay (${logoConfig.name || 'Logo'}) dipre-bake 1 siklus di Stage 1.`);
      }

      const isStaticStillBgModeB = Boolean(preBakeInfo.isStillImage && !modeBBakedBeatZoom && !modeBBakedNoise && !modeBBakedParticles && !modeBBakedFastSpec);

      filterParts.push(`${vTag}${getFinalSdrNormChain(false)}[vfinal]`);
      args.push('-filter_threads', '0', '-filter_complex_threads', '0', '-filter_complex', filterParts.join(';'));
      args.push('-map', '[vfinal]', '-an');
      // High-precision near-lossless throwaway Stage 1 intermediate (ultrafast CRF 12: 2.1x faster & +5.7dB cleaner than superfast CRF 13 so Stage 2 never double-compresses!)
      if (isStaticStillBgModeB) {
        args.push('-threads', '0', '-c:v', 'libx264', '-preset', 'superfast', '-tune', 'stillimage', '-crf', '12', '-g', String(fps * 2), '-keyint_min', String(fps), '-sc_threshold', '0', '-r', String(fps), '-video_track_timescale', '90000', ...sdrColorOutputArgs, '-pix_fmt', 'yuv420p', '-f', 'mp4', tempCycleMp4);
      } else {
        args.push('-threads', '0', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-g', String(fps * 2), '-keyint_min', String(fps), '-sc_threshold', '0', '-r', String(fps), '-video_track_timescale', '90000', ...sdrColorOutputArgs, '-pix_fmt', 'yuv420p', '-f', 'mp4', tempCycleMp4);
      }

      // Build Stage 2: stream_loop -1 from tempCycleMp4 + remaining non-periodic overlays + audio + final encoder
      const stage2Args = ['-y', '-stream_loop', '-1', '-threads', '0', '-i', tempCycleMp4];
      const s2Filters = [];
      const canCopyPrebakedAudioStage2Single = Boolean(
        audioLoopPreBake?.isCopyReadyTs &&
        !useHeavyFftSpectrum &&
        !introHasOriginalAudio &&
        !hasActiveMainVideoAudio &&
        introMusicDelayMs <= 50 &&
        (!hasMurotalAudioProcessing || audioLoopPreBake.murotalBaked)
      );
      const { finalAudioTag: s2AudioTag } = appendOverlaysAndAudio(
        '[0:v]',
        1,
        s2Filters,
        stage2Args,
        true,
        !canCopyPrebakedAudioStage2Single,
        modeBBakedNoise,
        durationSec,
        '',
        modeBBakedParticles,
        true,
        modeBBakedFastSpec,
        modeBBakedBeatZoom,
        modeBBakedLogo,
        false
      );
      let directAudioInputIdx = -1;
      if (canCopyPrebakedAudioStage2Single) {
        directAudioInputIdx = stage2Args.filter((a) => a === '-i').length;
        stage2Args.push('-stream_loop', '-1', '-i', audioLoopPreBake.filePath);
      }
      stage2Args.push('-filter_threads', '0', '-filter_complex_threads', '0', '-filter_complex', s2Filters.join(';'));
      stage2Args.push('-t', String(durationSec), '-map', '[vfinal]');
      if (directAudioInputIdx >= 0) {
        stage2Args.push('-map', `${directAudioInputIdx}:a:0`);
        pushVideoEncoderFlags(stage2Args, isStaticStillBgModeB, null);
        stage2Args.push('-c:a', 'copy');
        if (audioLoopPreBake?.needsAdtsBsf && (ext === 'mp4' || ext === 'mov')) {
          stage2Args.push('-bsf:a', 'aac_adtstoasc');
        }
      } else {
        if (s2AudioTag) {
          stage2Args.push('-map', s2AudioTag, ...fastAacArgs);
        } else {
          stage2Args.push('-an');
        }
        pushVideoEncoderFlags(stage2Args, isStaticStillBgModeB, null);
      }
      injectMurotalSoftsub(stage2Args);
      if (ext === 'mp4' || ext === 'mov') {
        stage2Args.push('-movflags', durationSec > 120 ? '+use_metadata_tags' : '+faststart+use_metadata_tags');
      }
      stage2Args.push(...buildMetadataArgs(metadata, clientClock));
      stage2Args.push(outputPath);

      // Build optional Track-Tile Stream Copy Plan OR Parallel Multi-Chunk Stage 2 Plan
      let parallelChunkPlan = null;
      let trackTileConfig = null;
      const cpuCount = (os.cpus() || []).length || 1;
      const isGpuStage2 = !/^libx26(4|5)$/.test(vcodec);
      const desiredWorkers = isGpuStage2
        ? 1
        : (cpuCount >= 11 ? 4 : cpuCount >= 6 ? 3 : cpuCount >= 4 ? 2 : 1);
      const effectiveTsListMb = preBakeInfo?.bakeTsList || syncedCycleTimestamps;
      const needAssOverlays = hasTextOverlays || (hasTimestampOverlay && effectiveTsListMb.length > 0);
      const canAssOverlaysParallel = !needAssOverlays || supportsAssFilter(ffmpegBin);
      const stage2NeedsBeatZoom = hasBeatZoom && !modeBBakedBeatZoom;
      const stage2NeedsParticles = hasParticleEffect && !modeBBakedParticles;
      const stage2NeedsFastSpec = useFastLoopSpectrum && !modeBBakedFastSpec;
      const stage2NeedsNoise = isTemporalFilter && !modeBBakedNoise;

      const buildAudioPrepPlanFn = () => {
        const totalAudioInputs = validAudio.length + validSfx.length;
        if (totalAudioInputs === 0 && !hasActiveMainVideoAudio) {
          return { mode: 'none' };
        }
        if (audioLoopPreBake?.isCopyReadyTs && !hasActiveMainVideoAudio) {
          return {
            mode: 'copy_prebake',
            audioFilePath: audioLoopPreBake.filePath,
            needsAdtsBsf: Boolean(audioLoopPreBake.needsAdtsBsf),
          };
        }
        const tempFinalAudioM4a = path.join(os.tmpdir(), `loopizz_paudio_${jobId}.m4a`);
        tempFiles.push(tempFinalAudioM4a);
        const audArgs = ['-y'];
        const audFilters = [];
        const { finalAudioTag: pAudTag } = buildAudioInputsAndFilters(0, audFilters, audArgs);
        if (!pAudTag) {
          return { mode: 'none' };
        }
        if (audFilters.length > 0) {
          audArgs.push('-filter_threads', '0', '-filter_complex_threads', '0', '-filter_complex', audFilters.join(';'));
        }
        audArgs.push(
          '-t',
          String(durationSec),
          '-map',
          pAudTag,
          '-vn',
          ...fastAacArgs,
          '-f',
          'mp4',
          tempFinalAudioM4a
        );
        return { mode: 'encode_m4a', audioArgs: audArgs, audioFilePath: tempFinalAudioM4a };
      };

      const buildFinalConcatArgsFn = (chunkPaths, audioInfo, useDurationExactList = true) => {
        const listLines = [];
        for (const cp of chunkPaths) {
          listLines.push(`file '${toConcatPath(cp)}'`);
          if (useDurationExactList) {
            try {
              const pr = probeMediaFile(cp);
              const vs = pr?.streams?.find((s) => s.codec_type === 'video');
              const nb = parseInt(vs?.nb_frames || '0', 10);
              if (nb > 0 && fps > 0) {
                listLines.push(`duration ${(nb / fps).toFixed(6)}`);
              }
            } catch {}
          }
        }
        const chunksConcatTxt = path.join(os.tmpdir(), `loopizz_pchunks_list_${jobId}.txt`);
        fs.writeFileSync(chunksConcatTxt, listLines.join('\n'), 'utf8');
        tempFiles.push(chunksConcatTxt);

        const cArgs = ['-y', '-f', 'concat', '-safe', '0', '-i', chunksConcatTxt];
        if (audioInfo.mode === 'copy_prebake') {
          cArgs.push('-stream_loop', '-1', '-i', audioInfo.audioFilePath);
          cArgs.push('-t', String(durationSec), '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'copy');
          if (audioInfo.needsAdtsBsf && (ext === 'mp4' || ext === 'mov')) {
            cArgs.push('-bsf:a', 'aac_adtstoasc');
          }
        } else if (audioInfo.mode === 'encode_m4a') {
          cArgs.push('-i', audioInfo.audioFilePath);
          cArgs.push('-t', String(durationSec), '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'copy');
        } else {
          cArgs.push('-t', String(durationSec), '-map', '0:v:0', '-an', '-c:v', 'copy');
        }
        if (useHevc && (ext === 'mp4' || ext === 'mov')) {
          cArgs.push('-tag:v', 'hvc1');
        }
        if (ext === 'mp4' || ext === 'mov') {
          cArgs.push('-video_track_timescale', '90000', '-movflags', durationSec > 120 ? '+use_metadata_tags' : '+faststart+use_metadata_tags');
        }
        cArgs.push(...buildMetadataArgs(metadata, clientClock));
        cArgs.push(outputPath);
        return cArgs;
      };

      const canTrackTileStage2 = Boolean(
        preBakeInfo.cycleDur >= 1.0 &&
        preBakeInfo.cycleDur <= 60.0 &&
        !useHeavyFftSpectrum &&
        !hasMurotalSubtitle &&
        !stage2NeedsBeatZoom &&
        !stage2NeedsParticles &&
        !stage2NeedsFastSpec &&
        !stage2NeedsNoise &&
        (!hasLogoOverlay || modeBBakedLogo) &&
        canAssOverlaysParallel &&
        noDynamicTexts &&
        hasTimestampOverlay &&
        timestampConfig?.mode === 'single' &&
        effectiveTsListMb.length >= 1 &&
        (ext === 'mp4' || ext === 'mov' || ext === 'mkv') &&
        durationSec >= Math.max(45, preBakeInfo.cycleDur * 3.0)
      );

      if (canTrackTileStage2) {
        const useQsvFmtTile = vcodec.endsWith('_qsv');
        trackTileConfig = {
          tempCycleMp4,
          cpuCount,
          isGpuStage2,
          tileWorkers: isGpuStage2 ? 1 : (cpuCount >= 11 ? 4 : cpuCount >= 6 ? 3 : cpuCount >= 4 ? 2 : 1),
          fps,
          durationSec,
          tsList: effectiveTsListMb,
          tsInitialOffsetSec,
          buildTileVideoArgs: (tileKey, sampleStartSec, blockDur, isFullBlock, exactCycleFrames, threadsPerWorker, forceCpu = false) => {
            const tileOutPath = path.join(os.tmpdir(), `loopizz_ttile_${jobId}_${tileKey}.mp4`);
            tempFiles.push(tileOutPath);
            const tArgs = ['-y', '-threads', String(threadsPerWorker), '-i', tempCycleMp4];
            const tFilters = [];
            let curV = '[0:v]';
            const tileAssPath = buildAssSubtitleFile({
              jobId: `${jobId}_tt_${tileKey}`,
              targetRes,
              resScale,
              activeTexts,
              hasTextOverlays,
              tsList: effectiveTsListMb,
              hasTimestampOverlay,
              timestampConfig,
              assTargetDur: durationSec,
              tsInitialOffsetSec,
              tempFiles,
              chunkStartSec: sampleStartSec,
              chunkDurSec: blockDur,
            });
            if (tileAssPath) {
              tFilters.push(`${curV}ass='${toFilterPath(tileAssPath)}'[vtov]`);
              curV = '[vtov]';
            }
            const qsvTile = !forceCpu && useQsvFmtTile;
            tFilters.push(`${curV}${getFinalSdrNormChain(qsvTile)}[vfinal]`);
            tArgs.push(
              '-filter_threads',
              String(threadsPerWorker),
              '-filter_complex_threads',
              String(threadsPerWorker),
              '-filter_complex',
              tFilters.join(';')
            );
            if (isFullBlock && exactCycleFrames > 0) {
              tArgs.push('-frames:v', String(exactCycleFrames));
            } else {
              tArgs.push('-t', blockDur.toFixed(6));
            }
            tArgs.push('-map', '[vfinal]', '-an');
            const encStart = tArgs.length;
            pushVideoEncoderFlags(tArgs, isStaticStillBgModeB, fps, forceCpu, isFullBlock ? blockDur : 0, true);
            for (let ei = encStart; ei < tArgs.length - 1; ei++) {
              if (tArgs[ei] === '-threads' && tArgs[ei + 1] === '0') {
                tArgs[ei + 1] = String(threadsPerWorker);
              }
            }
            // Guarantee zero B-frames across all concatenated tiles (keeps exact PTS==DTS & frame-accurate -c:v copy joins)
            let bfAdjusted = false;
            for (let ei = encStart; ei < tArgs.length - 1; ei++) {
              if (tArgs[ei] === '-bf') {
                tArgs[ei + 1] = '0';
                bfAdjusted = true;
              } else if (tArgs[ei] === '-x264-params') {
                if (/bframes=\d+/.test(tArgs[ei + 1])) {
                  tArgs[ei + 1] = tArgs[ei + 1].replace(/bframes=\d+/, 'bframes=0');
                } else {
                  tArgs[ei + 1] = `${tArgs[ei + 1]}:bframes=0`;
                }
                bfAdjusted = true;
              } else if (tArgs[ei] === '-x265-params') {
                tArgs[ei + 1] = `${tArgs[ei + 1]}:bframes=0`;
                bfAdjusted = true;
              }
            }
            if (!bfAdjusted && (forceCpu ? !useHevc : vcodec === 'libx264' || vcodec.endsWith('_nvenc') || vcodec.endsWith('_amf'))) {
              tArgs.push('-bf', '0');
            }
            tArgs.push('-f', 'mp4', tileOutPath);
            return { tileArgs: tArgs, tileOutPath, blockDur };
          },
          buildAudioPrepPlan: buildAudioPrepPlanFn,
          buildTileConcatArgs: (orderedTilePaths, audioInfo) => {
            const tileDurCache = new Map();
            const listLines = [];
            for (const tp of orderedTilePaths) {
              listLines.push(`file '${toConcatPath(tp)}'`);
              let dStr = tileDurCache.get(tp);
              if (dStr === undefined) {
                dStr = '';
                try {
                  const pr = probeMediaFile(tp);
                  const vs = pr?.streams?.find((s) => s.codec_type === 'video');
                  const nb = parseInt(vs?.nb_frames || '0', 10);
                  if (nb > 0 && fps > 0) dStr = (nb / fps).toFixed(6);
                } catch {}
                tileDurCache.set(tp, dStr);
              }
              if (dStr) listLines.push(`duration ${dStr}`);
            }
            const tilesConcatTxt = path.join(os.tmpdir(), `loopizz_ttconcat_${jobId}.txt`);
            fs.writeFileSync(tilesConcatTxt, listLines.join('\n'), 'utf8');
            tempFiles.push(tilesConcatTxt);

            const cArgs = ['-y', '-f', 'concat', '-safe', '0', '-i', tilesConcatTxt];
            if (audioInfo.mode === 'copy_prebake') {
              cArgs.push('-stream_loop', '-1', '-i', audioInfo.audioFilePath);
              cArgs.push('-t', String(durationSec), '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'copy');
              if (audioInfo.needsAdtsBsf && (ext === 'mp4' || ext === 'mov')) {
                cArgs.push('-bsf:a', 'aac_adtstoasc');
              }
            } else if (audioInfo.mode === 'encode_m4a') {
              cArgs.push('-i', audioInfo.audioFilePath);
              cArgs.push('-t', String(durationSec), '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'copy');
            } else {
              cArgs.push('-t', String(durationSec), '-map', '0:v:0', '-an', '-c:v', 'copy');
            }
            if (useHevc && (ext === 'mp4' || ext === 'mov')) {
              cArgs.push('-tag:v', 'hvc1');
            }
            if (ext === 'mp4' || ext === 'mov') {
              cArgs.push('-video_track_timescale', '90000', '-movflags', durationSec > 120 ? '+use_metadata_tags' : '+faststart+use_metadata_tags');
            }
            cArgs.push(...buildMetadataArgs(metadata, clientClock));
            cArgs.push(outputPath);
            return cArgs;
          },
        };
      }

      const canParallelChunkStage2 =
        desiredWorkers >= 2 &&
        !useHeavyFftSpectrum &&
        !stage2NeedsBeatZoom &&
        !stage2NeedsParticles &&
        !stage2NeedsFastSpec &&
        !stage2NeedsNoise &&
        canAssOverlaysParallel &&
        (!hasMurotalSubtitle || (hasMurotalAssHardsub ? murotalSyncedCues.length > 0 : murotalCues.length > 0)) &&
        (ext === 'mp4' || ext === 'mov' || ext === 'mkv') &&
        durationSec >= (hasMurotalPngHardsub ? 45 : 30);

      if (canParallelChunkStage2) {
        let sessionDir = '';
        let rx = 0, ry = 0, safeRw = targetRes.w, safeRh = targetRes.h;
        let sharedBlankPng = '';
        let sortedCues = [];
        let escapeConcatPathFn = null;

        if (hasMurotalPngHardsub) {
          const { getSafeSessionDir, escapeConcatPath, writeTransparentPngSync } = require('./murotalService.cjs');
          ({ sessionDir } = getSafeSessionDir(murotalConfig.sessionId));
          murotalSessionDir = sessionDir;
          escapeConcatPathFn = escapeConcatPath;

          const crop = murotalConfig.cropRegion || {};
          rx = Math.max(0, Math.min(targetRes.w - 32, Math.round(Number(crop.x) || 0)));
          ry = Math.max(0, Math.min(targetRes.h - 32, Math.round(Number(crop.y) || 0)));
          const rw = Math.max(32, Math.min(targetRes.w - rx, Math.round(Number(crop.w) || targetRes.w)));
          const rh = Math.max(32, Math.min(targetRes.h - ry, Math.round(Number(crop.h) || targetRes.h)));
          safeRw = rw % 2 === 0 ? rw : rw - 1;
          safeRh = rh % 2 === 0 ? rh : rh - 1;

          sharedBlankPng = path.join(os.tmpdir(), `loopizz_pblank_${jobId}.png`);
          writeTransparentPngSync(sharedBlankPng, safeRw, safeRh);
          tempFiles.push(sharedBlankPng);

          sortedCues = murotalCues
            .filter((c) => Number.isInteger(c?.index) && Number(c?.endSec) > Number(c?.startSec))
            .sort((a, b) => Number(a.startSec) - Number(b.startSec));
        }

        const logoSpecCached = hasLogoOverlay ? getLogoOverlaySpec() : null;

        parallelChunkPlan = {
          tempCycleMp4,
          desiredWorkers,
          cpuCount,
          isGpuStage2,
          fps,
          durationSec,
          buildChunkVideoArgs: (chunkIdx, startSec, endSec, threadsPerWorker, forceCpu = false) => {
            const chunkDur = Math.max(0.5, endSec - startSec);
            const chunkMp4Path = path.join(os.tmpdir(), `loopizz_pchunk_${jobId}_${chunkIdx}.mp4`);
            tempFiles.push(chunkMp4Path);

            const cArgs = ['-y', '-stream_loop', '-1', '-threads', String(threadsPerWorker), '-i', tempCycleMp4];
            const cFilters = [];
            let curVTag = '[0:v]';
            let nextIn = 1;

            if (needAssOverlays) {
              const chunkOvAssPath = buildAssSubtitleFile({
                jobId: `${jobId}_c${chunkIdx}`,
                targetRes,
                resScale,
                activeTexts,
                hasTextOverlays,
                tsList: effectiveTsListMb,
                hasTimestampOverlay,
                timestampConfig,
                assTargetDur: durationSec,
                tsInitialOffsetSec,
                tempFiles,
                chunkStartSec: startSec,
                chunkDurSec: chunkDur,
              });
              if (chunkOvAssPath) {
                cFilters.push(`${curVTag}ass='${toFilterPath(chunkOvAssPath)}'[vov]`);
                curVTag = '[vov]';
              }
            }

            if (hasMurotalAssHardsub) {
              // Slice audio-synced cues overlapping [startSec, endSec], shifted to chunk-local 0..chunkDur
              const chunkCues = [];
              for (const item of murotalSyncedCues) {
                if (item.endSec <= startSec + 0.01 || item.startSec >= endSec - 0.01) continue;
                const s = Math.max(0, item.startSec - startSec);
                const e = Math.min(chunkDur + 0.1, item.endSec - startSec);
                if (e > s + 0.04) {
                  chunkCues.push({ ...item, startSec: s, endSec: e });
                }
              }
              if (chunkCues.length > 0) {
                const chunkAssPath = path.join(os.tmpdir(), `loopizz_pass_${jobId}_${chunkIdx}.ass`);
                buildMurotalAssFile(chunkCues, chunkAssPath, targetRes.w, targetRes.h);
                tempFiles.push(chunkAssPath);
                cFilters.push(`${curVTag}ass='${toFilterPath(chunkAssPath)}'[vmur]`);
                curVTag = '[vmur]';
              }
            } else if (hasMurotalPngHardsub) {
              // Slice Murotal subtitle PNG cues overlapping [startSec, endSec]
              const overlapping = [];
              for (const item of sortedCues) {
                const cStart = Number(item.startSec);
                const cEnd = Number(item.endSec);
                if (cEnd <= startSec + 0.01 || cStart >= endSec - 0.01) continue;
                const cueFile = path.resolve(sessionDir, `cue_${String(item.index).padStart(4, '0')}.png`);
                if (!cueFile.startsWith(sessionDir + path.sep) || !fs.existsSync(cueFile)) continue;
                overlapping.push({ cueFile, s: Math.max(0, cStart - startSec), e: Math.min(chunkDur + 0.15, cEnd - startSec) });
              }

              if (overlapping.length > 0) {
                const concatLines = [];
                let cursor = 0;
                let lastFile = sharedBlankPng;
                for (const ov of overlapping) {
                  const s = Math.max(cursor, ov.s);
                  const e = Math.max(s + 0.05, ov.e);
                  if (s - cursor >= 0.04) {
                    concatLines.push(`file '${escapeConcatPathFn(sharedBlankPng)}'`);
                    concatLines.push(`duration ${(s - cursor).toFixed(3)}`);
                    lastFile = sharedBlankPng;
                  }
                  concatLines.push(`file '${escapeConcatPathFn(ov.cueFile)}'`);
                  concatLines.push(`duration ${(e - s).toFixed(3)}`);
                  lastFile = ov.cueFile;
                  cursor = e;
                }
                if (cursor < chunkDur + 0.1) {
                  concatLines.push(`file '${escapeConcatPathFn(sharedBlankPng)}'`);
                  concatLines.push(`duration ${(chunkDur + 0.2 - cursor).toFixed(3)}`);
                  lastFile = sharedBlankPng;
                }
                concatLines.push(`file '${escapeConcatPathFn(lastFile)}'`);

                const chunkConcatTxt = path.join(os.tmpdir(), `loopizz_pconcat_${jobId}_${chunkIdx}.txt`);
                fs.writeFileSync(chunkConcatTxt, concatLines.join('\n'), 'utf8');
                tempFiles.push(chunkConcatTxt);

                const subIdx = nextIn++;
                cArgs.push('-f', 'concat', '-safe', '0', '-i', chunkConcatTxt);
                cFilters.push(
                  `[${subIdx}:v]format=yuva420p[vsub]`,
                  `${curVTag}[vsub]overlay=x=${rx}:y=${ry}:shortest=0:eof_action=pass:format=yuv420:eval=init[vmur]`
                );
                curVTag = '[vmur]';
              }
            }

            if (logoSpecCached && !modeBBakedLogo) {
              const logoIdx = nextIn++;
              cArgs.push('-i', logoConfig.localPath);
              cFilters.push(
                `[${logoIdx}:v]${logoSpecCached.prepChain}[vlogo]`,
                `${curVTag}[vlogo]${logoSpecCached.overlayExpr}[vwithlogo]`
              );
              curVTag = '[vwithlogo]';
            }

            const useQsvFmt = !forceCpu && vcodec.endsWith('_qsv');
            cFilters.push(`${curVTag}${getFinalSdrNormChain(useQsvFmt)}[vfinal]`);
            cArgs.push(
              '-filter_threads',
              String(threadsPerWorker),
              '-filter_complex_threads',
              String(threadsPerWorker),
              '-filter_complex',
              cFilters.join(';'),
              '-t',
              chunkDur.toFixed(6),
              '-map',
              '[vfinal]',
              '-an'
            );

            const encStartIdx = cArgs.length;
            pushVideoEncoderFlags(cArgs, isStaticStillBgModeB, null, forceCpu, 0, true);
            for (let ei = encStartIdx; ei < cArgs.length - 1; ei++) {
              if (cArgs[ei] === '-threads' && cArgs[ei + 1] === '0') {
                cArgs[ei + 1] = String(threadsPerWorker);
              }
            }
            cArgs.push('-f', 'mp4', chunkMp4Path);
            return { chunkArgs: cArgs, chunkMp4Path, chunkDur };
          },
          buildAudioPrepPlan: buildAudioPrepPlanFn,
          buildFinalConcatArgs: (chunkPaths, audioInfo) => buildFinalConcatArgsFn(chunkPaths, audioInfo, true),
        };
        initLogs.push(
          `[TURBO-PARALEL] Multi-Worker Paralel (${desiredWorkers} Worker · ${cpuCount} Thread CPU) + Stream Copy Join (-c:v copy) siap untuk mempercepat render HD tanpa menurunkan kualitas!`
        );
      }

      initLogs.push(
        `[RAM-SAFE] Siklus video (${preBakeInfo.cycleDur.toFixed(1)}s) disimpan sementara ke buffer disk sebelum overlay agar bebas kehabisan RAM (ENOMEM).`
      );
      preBakeJob = {
        cycleDur: preBakeInfo.cycleDur,
        stage2Args,
        isOverlayStage2: true,
        canCpuFallback: !/^libx26(4|5)$/.test(vcodec) && hwReq !== 'cpu',
        parallelChunkPlan,
        trackTileConfig,
      };
    } else if (
      hasMurotalPngHardsub &&
      murotalCues.length > 0 &&
      !validIntro &&
      validMedia.length === 1 &&
      validMedia[0].type === 'image' &&
      compressionMode !== 'cbr' &&
      !useHevc &&
      canContainerCopyTs &&
      !hasSpectrumOverlay &&
      !hasParticleEffect &&
      !hasBeatZoom &&
      !isTemporalFilter &&
      !hasTextOverlays &&
      !hasTimestampOverlay
    ) {
      // Murotal Still-Image Turbo Path: Bake 1s tile per unique PNG cue -> Stream Copy Concat (-c:v copy)!
      const { getSafeSessionDir, escapeConcatPath, writeTransparentPngSync } = require('./murotalService.cjs');
      const { sessionDir } = getSafeSessionDir(murotalConfig.sessionId);
      murotalSessionDir = sessionDir;

      const crop = murotalConfig.cropRegion || {};
      const rx = Math.max(0, Math.min(targetRes.w - 32, Math.round(Number(crop.x) || 0)));
      const ry = Math.max(0, Math.min(targetRes.h - 32, Math.round(Number(crop.y) || 0)));
      const rw = Math.max(32, Math.min(targetRes.w - rx, Math.round(Number(crop.w) || targetRes.w)));
      const rh = Math.max(32, Math.min(targetRes.h - ry, Math.round(Number(crop.h) || targetRes.h)));
      const safeRw = rw % 2 === 0 ? rw : rw - 1;
      const safeRh = rh % 2 === 0 ? rh : rh - 1;

      const blankPng = path.join(os.tmpdir(), `loopizz_murblank_${jobId}.png`);
      writeTransparentPngSync(blankPng, safeRw, safeRh);
      tempFiles.push(blankPng);

      const validTimeline = murotalCues
        .filter((c) => Number.isInteger(c?.index) && Number(c?.endSec) > Number(c?.startSec))
        .sort((a, b) => Number(a.startSec) - Number(b.startSec));

      const cueSegments = [];
      let cursor = 0;
      for (const item of validTimeline) {
        const cueFile = path.resolve(sessionDir, `cue_${String(item.index).padStart(4, '0')}.png`);
        if (!cueFile.startsWith(sessionDir + path.sep) || !fs.existsSync(cueFile)) continue;
        const s = Math.max(cursor, Math.min(durationSec, Number(item.startSec)));
        const e = Math.max(s + 0.05, Math.min(durationSec + 0.2, Number(item.endSec)));
        if (s - cursor >= 0.04) {
          cueSegments.push({ pngPath: blankPng, key: 'blank', startSec: cursor, endSec: s });
        }
        cueSegments.push({ pngPath: cueFile, key: `cue_${item.index}`, startSec: s, endSec: e });
        cursor = e;
      }

      if (cueSegments.length > 0) {
        if (cursor < durationSec + 0.1) {
          cueSegments.push({ pngPath: blankPng, key: 'blank', startSec: cursor, endSec: durationSec });
        }
        modeLabel = 'Murotal Gambar Statis Turbo (Tile Pre-Bake + Stream Copy -c:v copy)';
        const baseBgPng = path.join(os.tmpdir(), `loopizz_murbase_${jobId}.png`);
        const tileConcatTxt = path.join(os.tmpdir(), `loopizz_murtiles_${jobId}.txt`);
        tempFiles.push(baseBgPng, tileConcatTxt);

        const reqCrf = Number(renderConfig.crf || 18);
        const tileCrf = compressionMode === 'high_bitrate'
          ? Math.max(13, Math.min(15, reqCrf))
          : Math.max(15, Math.min(18, reqCrf >= 21 ? 17 : reqCrf - 1));

        // Reset single-pass args completely for Stage 2 (-c:v copy concat + audio)
        args.length = 0;
        args.push('-y', '-f', 'concat', '-safe', '0', '-i', tileConcatTxt);

        const totalAudioInputs = validAudio.length + validSfx.length;
        if (totalAudioInputs === 0) {
          args.push('-t', String(durationSec), '-map', '0:v:0', '-an', '-c:v', 'copy');
        } else if (audioLoopPreBake?.isCopyReadyTs && !hasActiveMainVideoAudio) {
          args.push('-stream_loop', '-1', '-i', audioLoopPreBake.filePath);
          args.push('-t', String(durationSec), '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'copy');
          if (audioLoopPreBake?.needsAdtsBsf && (ext === 'mp4' || ext === 'mov')) {
            args.push('-bsf:a', 'aac_adtstoasc');
          }
          initLogs.push('[AUDIO ULTRA-FAST] Menggabungkan Video Tile Copy (-c:v copy) + Audio Pre-Bake (-c:a copy)!');
        } else if (
          validAudio.length === 1 &&
          validSfx.length === 0 &&
          !hasActiveMainVideoAudio &&
          !masteringActive &&
          !hasMurotalAudioProcessing &&
          !hasTimelineTrackMods &&
          !hasAudioCrossfade &&
          Math.abs((validAudio[0].volume ?? 1) - 1) < 0.05
        ) {
          const aMeta0 = audioTrackMeta[0];
          if (aMeta0?.codec === 'aac' && canContainerCopyTs) {
            const sAud = ensureSingleAacLoopSource(validAudio[0].localPath, aMeta0.effDur);
            args.push('-stream_loop', '-1', '-i', sAud.inputPath);
            args.push('-t', String(durationSec), '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'copy');
            if (sAud.isTsInput && (ext === 'mp4' || ext === 'mov')) {
              args.push('-bsf:a', 'aac_adtstoasc');
            }
            initLogs.push('[AUDIO] Musik sudah AAC -> langsung Stream Copy (-c:a copy).');
          } else {
            args.push('-stream_loop', '-1', '-i', validAudio[0].localPath);
            args.push('-t', String(durationSec), '-map', '0:v:0', '-map', '1:a:0');
            args.push('-c:v', 'copy', ...fastAacArgs);
          }
        } else {
          const s2AudFilters = [];
          const { finalAudioTag: s2AudTag } = buildAudioInputsAndFilters(1, s2AudFilters, args);
          if (s2AudFilters.length > 0) {
            args.push('-filter_threads', '0', '-filter_complex_threads', '0', '-filter_complex', s2AudFilters.join(';'));
          }
          args.push('-t', String(durationSec), '-map', '0:v:0');
          if (s2AudTag) {
            args.push('-map', s2AudTag, '-c:v', 'copy', ...fastAacArgs);
          } else {
            args.push('-an', '-c:v', 'copy');
          }
        }

        if (ext === 'mp4' || ext === 'mov') {
          args.push('-video_track_timescale', '90000');
        }
        args.push('-avoid_negative_ts', 'make_zero');

        // Build base background PNG args (1 frame with scale/pad/CAS sharpen/dim/logo baked once)
        const baseArgs = ['-y', '-i', validMedia[0].localPath];
        const baseFilters = [
          `[0:v]scale=${targetRes.w}:${targetRes.h}:force_original_aspect_ratio=decrease:flags=lanczos${sdrScaleSuffix},pad=${targetRes.w}:${targetRes.h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p${targetRes.h >= 720 ? ',cas=strength=0.28' : ''}[vb_0]`,
        ];
        // Build static grading manually in baseFilters for baseBgPng
        let baseOutTag = '[vb_0]';
        if (effectsConfig.filterStyle === 'warm_lofi') {
          baseFilters.push(`${baseOutTag}eq=contrast=1.05:brightness=0.02:saturation=1.1,colorbalance=rs=0.08:gs=0.02:bs=-0.06[vb_col]`);
          baseOutTag = '[vb_col]';
        } else if (effectsConfig.filterStyle === 'teal_orange') {
          baseFilters.push(`${baseOutTag}colorbalance=rs=0.1:gs=0.0:bs=-0.1:rh=0.0:gh=0.05:bh=0.15[vb_col]`);
          baseOutTag = '[vb_col]';
        } else if (effectsConfig.filterStyle === 'noir_monochrome') {
          baseFilters.push(`${baseOutTag}hue=s=0[vb_col]`);
          baseOutTag = '[vb_col]';
        }
        if (effectsConfig.vignette) {
          baseFilters.push(`${baseOutTag}vignette=PI/4[vb_vig]`);
          baseOutTag = '[vb_vig]';
        }
        if (hasMurotalDim) {
          const dimKeep = Math.max(0.15, 1 - murotalDim).toFixed(3);
          const dimLut = enforceSdrYuv420p
            ? `y='16+(val-16)*${dimKeep}':u='128+(val-128)*${dimKeep}':v='128+(val-128)*${dimKeep}'`
            : `y='val*${dimKeep}':u='128+(val-128)*${dimKeep}':v='128+(val-128)*${dimKeep}'`;
          baseFilters.push(`${baseOutTag}lutyuv=${dimLut}[vb_dim]`);
          baseOutTag = '[vb_dim]';
        }
        if (hasLogoOverlay) {
          const logoSpec = getLogoOverlaySpec();
          baseArgs.push('-i', logoConfig.localPath);
          baseFilters.push(`[1:v]${logoSpec.prepChain}[vb_logo]`, `${baseOutTag}[vb_logo]${logoSpec.overlayExpr}[vb_wlogo]`);
          baseOutTag = '[vb_wlogo]';
        }
        baseArgs.push('-filter_complex', baseFilters.join(';'), '-map', baseOutTag, '-frames:v', '1', baseBgPng);

        const uniqueMap = new Map();
        for (const seg of cueSegments) {
          if (!uniqueMap.has(seg.key)) uniqueMap.set(seg.key, seg.pngPath);
        }

        murotalTilePlan = {
          baseArgs,
          baseBgPng,
          uniqueEntries: Array.from(uniqueMap.entries()),
          cueSegments,
          tileConcatTxt,
          rx,
          ry,
          fps,
          durationSec,
          tileCrf,
          sdrColorOutputArgs,
          escapeConcatPath,
        };
        initLogs.push(
          `[MUROTAL TURBO] Gambar statis + ${murotalTilePlan.uniqueEntries.length} tile unik dipre-bake 1 detik lalu digabung penuh dengan Stream Copy (-c:v copy)!`
        );
      } else {
        const { finalAudioTag } = appendOverlaysAndAudio(vTag, nextIdx, filterParts, args, true);
        args.push('-filter_threads', '0', '-filter_complex_threads', '0', '-filter_complex', filterParts.join(';'));
        args.push('-t', String(durationSec));
        args.push('-map', '[vfinal]');
        if (finalAudioTag) {
          args.push('-map', finalAudioTag);
        } else {
          args.push('-an');
        }
        pushVideoEncoderFlags(args, true, null);
        if (finalAudioTag) {
          args.push(...fastAacArgs);
        }
      }
    } else {
      const { finalAudioTag } = appendOverlaysAndAudio(vTag, nextIdx, filterParts, args, true);
      args.push('-filter_threads', '0', '-filter_complex_threads', '0', '-filter_complex', filterParts.join(';'));
      args.push('-t', String(durationSec));
      args.push('-map', '[vfinal]');
      if (finalAudioTag) {
        args.push('-map', finalAudioTag);
      } else {
        args.push('-an');
      }

      pushVideoEncoderFlags(args, validMedia.length === 1 && validMedia[0].type === 'image' && !hasSpectrumOverlay && !hasParticleEffect && !hasBeatZoom, null);
      if (finalAudioTag) {
        args.push(...fastAacArgs);
      }
      injectMurotalSoftsub(args);
    }

    // Store helper to build CPU libx264/libx265 fallback args if GPU encoder crashes
    var buildCpuFallbackArgs = (failedArgs) => {
      const cloned = [...failedArgs];
      const idx = cloned.indexOf('-c:v');
      if (idx === -1) return null;
      const stripNextValFlags = new Set([
        '-preset',
        '-quality',
        '-b:v',
        '-minrate',
        '-maxrate',
        '-bufsize',
        '-profile:v',
        '-rc',
        '-cq',
        '-global_quality',
        '-look_ahead',
        '-bf',
        '-async_depth',
        '-spatial-aq',
        '-temporal-aq',
        '-aq-strength',
        '-rc-lookahead',
        '-flags',
        '-color_range',
        '-colorspace',
        '-color_primaries',
        '-color_trc',
        '-pix_fmt',
        '-qp_i',
        '-qp_p',
        '-qp_b',
        '-q:v',
      ]);
      const fbKbps = parseBitrateKbps(renderConfig.videoBitrate || '8M', 8000);
      const fbRate = `${fbKbps}k`;
      const fbBuf = `${fbKbps * 2}k`;
      const fbProf = ['high', 'main', 'baseline'].includes(renderConfig.h264Profile) ? renderConfig.h264Profile : null;
      const fbBf =
        renderConfig.bFrames === '2' || renderConfig.bFrames === 2
          ? '2'
          : renderConfig.bFrames === '0' || renderConfig.bFrames === 0
          ? '0'
          : null;
      const out = [];
      for (let i = 0; i < cloned.length; i++) {
        if (cloned[i] === '-filter_complex' && i < cloned.length - 1) {
          out.push('-filter_complex', String(cloned[i + 1]).replace(/format=nv12\b/g, 'format=yuv420p'));
          i++;
        } else if (cloned[i] === '-c:v') {
          if (useHevc) {
            const rawHevcPreset = renderConfig.preset || 'superfast';
            const fbHevcPreset = rawHevcPreset === 'ultrafast' || rawHevcPreset === 'superfast' ? 'superfast' : rawHevcPreset;
            if (compressionMode === 'cbr') {
              out.push(
                '-c:v',
                'libx265',
                '-preset',
                fbHevcPreset,
                '-b:v',
                fbRate,
                '-minrate',
                fbRate,
                '-maxrate',
                fbRate,
                '-bufsize',
                fbBuf,
                '-x265-params',
                `log-level=error:open-gop=0:scenecut=0:strict-cbr=1:vbv-maxrate=${fbKbps}:vbv-bufsize=${fbKbps * 2}`,
                ...sdrColorOutputArgs,
                '-pix_fmt',
                'yuv420p'
              );
            } else {
              out.push(
                '-c:v',
                'libx265',
                '-preset',
                fbHevcPreset,
                '-crf',
                compressionMode === 'high_bitrate' ? '19' : '21',
                '-maxrate',
                fbRate,
                '-bufsize',
                fbBuf,
                '-x265-params',
                'log-level=error:open-gop=0:scenecut=0',
                ...sdrColorOutputArgs,
                '-pix_fmt',
                'yuv420p'
              );
            }
          } else if (compressionMode === 'cbr') {
            const rawFbPreset = renderConfig.preset || 'veryfast';
            const fbPreset = rawFbPreset === 'ultrafast' ? 'superfast' : rawFbPreset;
            const fbFast = fbPreset === 'superfast' || fbPreset === 'veryfast';
            out.push(
              '-c:v',
              'libx264',
              '-preset',
              fbPreset,
              '-b:v',
              fbRate,
              '-minrate',
              fbRate,
              '-maxrate',
              fbRate,
              '-bufsize',
              fbBuf,
              '-x264-params',
              fbFast
                ? 'nal-hrd=cbr:force-cfr=1:open-gop=0:aq-mode=2:aq-strength=1.0:deblock=-1,-1:rc-lookahead=20'
                : 'nal-hrd=cbr:force-cfr=1:open-gop=0:aq-mode=2:aq-strength=1.0:deblock=-1,-1:rc-lookahead=30',
              '-flags',
              '+cgop'
            );
            out.push('-profile:v', fbProf || 'high');
            if (fbBf !== null && (fbProf || 'high') !== 'baseline') out.push('-bf', fbBf);
            out.push(...sdrColorOutputArgs, '-pix_fmt', 'yuv420p');
          } else {
            const reqCrf = Number(renderConfig.crf || 19);
            const rawFbPreset = renderConfig.preset || 'superfast';
            const fbPreset = rawFbPreset === 'ultrafast' ? 'superfast' : rawFbPreset;
            const fbTurbo = fbPreset === 'superfast';
            const effCrf = compressionMode === 'high_bitrate'
              ? Math.max(13, Math.min(16, reqCrf <= 20 ? Math.min(reqCrf, 15) : 15))
              : fbTurbo
              ? Math.max(15, Math.min(18, reqCrf >= 21 ? 17 : reqCrf - 2))
              : Math.max(15, Math.min(19, reqCrf >= 22 ? 17 : reqCrf - 1));
            out.push('-c:v', 'libx264', '-preset', fbPreset, '-crf', String(effCrf));
            if (fbTurbo) {
              const fbTurboBf = fbBf === '0' || (fbProf || 'high') === 'baseline' ? '0:rc-lookahead=0' : '2:b-adapt=0:rc-lookahead=8';
              out.push('-x264-params', `mbtree=0:bframes=${fbTurboBf}:weightp=0:aq-mode=2:aq-strength=1.0:deblock=-1,-1:8x8dct=1:cabac=1:subme=1:me=dia`);
            } else {
              out.push('-x264-params', 'aq-mode=2:aq-strength=1.0:deblock=-1,-1');
            }
            out.push('-profile:v', fbProf || 'high');
            if (!fbTurbo && fbBf !== null && (fbProf || 'high') !== 'baseline') out.push('-bf', fbBf);
            out.push(...sdrColorOutputArgs, '-pix_fmt', 'yuv420p');
          }
          i++; // skip old codec name
        } else if (stripNextValFlags.has(cloned[i]) && i < cloned.length - 1) {
          i++; // skip old GPU flag & its value
        } else {
          out.push(cloned[i]);
        }
      }
      return out;
    };
  }

  // Container faststart & Smart Metadata injection (Single-Pass / Pure Stream Copy)
  if (!preBakeJob) {
    if (ext === 'mp4' || ext === 'mov') {
      if (durationSec > 120) {
        args.push('-movflags', '+use_metadata_tags');
        initLogs.push('[MUX] Durasi > 2 menit: melewati pass kedua +faststart agar tidak tertahan di 99%.');
      } else {
        args.push('-movflags', '+faststart+use_metadata_tags');
      }
    }
    args.push(...buildMetadataArgs(metadata, clientClock));
    args.push(outputPath);
  }

  const realtimeInfo = getSystemRealtimeMetadata(clientClock);
  const job = {
    id: jobId,
    status: 'running',
    progress: 0,
    speed: '-',
    fps: '-',
    outputPath,
    outputDir,
    fileSize: 0,
    lastFfmpegErrors: [],
    logs: [
      `[ENGINE] Memulai direct FFmpeg (${modeLabel})...`,
      ...initLogs,
      `[TARGET] Output: ${outputPath}`,
      `[DURATION] Target durasi: ${durationSec} detik`,
      metadata
        ? `[METADATA] Menyuntikkan 11 Smart Metadata (${metadata.title} | ${metadata.isrcCode}) | Waktu Pembuatan Real-Time PC: ${realtimeInfo.localTimeDisplay}`
        : `[METADATA] Waktu Pembuatan Real-Time PC: ${realtimeInfo.localTimeDisplay}`,
    ],
    error: null,
    process: null,
    childProcesses: [],
  };

  jobs.set(jobId, job);

  const cleanupTempFiles = () => {
    for (const tf of tempFiles) {
      try {
        if (fs.existsSync(tf)) fs.unlinkSync(tf);
      } catch {}
    }
    if (murotalSessionDir) {
      try {
        fs.rmSync(murotalSessionDir, { recursive: true, force: true });
      } catch {}
    }
  };
  job._cleanup = cleanupTempFiles;

  const attachStderrProgress = (procHandle, targetDur, pctOffset, pctSpan) => {
    let stderrBuffer = '';
    procHandle.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      stderrBuffer += text;
      const lines = stderrBuffer.split(/[\r\n]+/);
      stderrBuffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;

        const timeMatch = trimmed.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (timeMatch) {
          const curSec = parseTimeToSeconds(timeMatch[0]);
          const pct = Math.min(99, Math.max(pctOffset, pctOffset + Math.round((curSec / Math.max(0.5, targetDur)) * pctSpan)));
          job.progress = Math.max(job.progress || 0, pct);

          const speedMatch = trimmed.match(/speed=\s*([\d.]+x)/);
          if (speedMatch) job.speed = speedMatch[1];

          const fpsMatch = trimmed.match(/fps=\s*([\d.]+)/);
          if (fpsMatch) job.fps = fpsMatch[1];
        } else if (/error|cannot|failed|invalid|unable|enomem|memory|mismatch|no such|not found/i.test(trimmed)) {
          job.lastFfmpegErrors.push(trimmed);
          if (job.lastFfmpegErrors.length > 6) job.lastFfmpegErrors.shift();
        }

        if (!trimmed.startsWith('frame=') || job.logs.length < 15 || job.progress % 10 === 0) {
          if (job.logs[job.logs.length - 1] !== `[FFMPEG] ${trimmed}`) {
            job.logs.push(`[FFMPEG] ${trimmed}`);
            if (job.logs.length > 200) job.logs.shift();
          }
        }
      }
    });
  };

  const formatExitError = (code, stageLabel = '') => {
    const isEnomem = code === 4294967284 || code === -12;
    const hint = isEnomem ? ' (ENOMEM / Kehabisan memori atau gagal alokasi buffer encoder)' : '';
    const primaryErr = pickPrimaryFfmpegError(job.lastFfmpegErrors);
    const detail = primaryErr ? ` Detail: ${primaryErr}` : '';
    return `FFmpeg${stageLabel ? ` ${stageLabel}` : ''} berhenti dengan kode ${code}${hint}.${detail} Periksa log di bawah.`;
  };

  const finalizeRenderClose = (code) => {
    cleanupTempFiles();
    if (job.status === 'canceled') return;

    if (code === 0 && fs.existsSync(outputPath)) {
      const stats = fs.statSync(outputPath);
      const outCheck = probeMediaFile(outputPath);
      const outHasVideo = outCheck?.streams?.some((s) => s.codec_type === 'video');
      if (outCheck && !outHasVideo) {
        job.status = 'error';
        job.error = 'Output tidak memiliki stream video valid. Coba ganti metode ke Re-Encode.';
        job.logs.push(`[ERROR] ${job.error}`);
        return;
      }
      job.status = 'completed';
      job.progress = 100;
      job.fileSize = stats.size;
      job.logs.push(`[COMPLETE] Render selesai 100%! Ukuran file: ${(stats.size / (1024 * 1024)).toFixed(2)} MB`);
      job.logs.push(`[OUTPUT] Tersimpan di: ${outputPath}`);
    } else {
      job.status = 'error';
      job.error = formatExitError(code);
      job.logs.push(`[ERROR] ${job.error}`);
    }
  };

  let cpuFallbackAttempted = false;
  const canAutoFallbackToCpu =
    !canSafeStreamCopy &&
    (renderConfig.hardwareAcceleration || 'auto') !== 'cpu' &&
    typeof buildCpuFallbackArgs === 'function';

  const hasCopyReadyAudioPreBake = Boolean(audioLoopPreBake?.isCopyReadyTs && prepSteps.includes(audioLoopPreBake));
  const isFastStage2Copy = Boolean(preBakeJob && !preBakeJob.isOverlayStage2);
  const expectTrackTile = Boolean(preBakeJob?.trackTileConfig);
  const estTrackTileDur = expectTrackTile
    ? Math.min(durationSec * 0.45, Math.max(12, Math.max(2, (syncedCycleTimestamps?.length || 1) * 2) * Math.min(25, preBakeJob.cycleDur || 6)))
    : durationSec * 0.9;
  const estAudioCost = prepSteps.length === 0
    ? 0
    : hasCopyReadyAudioPreBake
    ? Math.max(2, Math.min(24, audioLoopPreBake.loopDur * 0.02))
    : Math.max(2, prepSteps.length * 2 + (audioLoopPreBake ? Math.min(18, audioLoopPreBake.loopDur * 0.015) : 0));
  const estStage1Cost = !preBakeJob
    ? 0
    : Math.max(4, Math.min(90, preBakeJob.cycleDur * (isFastStage2Copy ? 0.75 : expectTrackTile ? 1.1 : 0.4)));
  const estStage2Cost = !preBakeJob
    ? (canSafeStreamCopy ? Math.max(4, Math.min(28, durationSec * 0.018)) : Math.max(25, durationSec * 1.0))
    : isFastStage2Copy
    ? Math.max(3, Math.min(24, durationSec * 0.015))
    : Math.max(12, estTrackTileDur);
  const totalEstCost = Math.max(1, estAudioCost + estStage1Cost + estStage2Cost);
  const maxPrepCap = isFastStage2Copy || (!preBakeJob && canSafeStreamCopy) ? 55 : 30;
  const maxStage1Cap = isFastStage2Copy ? 90 : expectTrackTile ? 42 : 45;
  const prepEndPct = prepSteps.length === 0
    ? 0
    : Math.max(5, Math.min(maxPrepCap, Math.round((estAudioCost / totalEstCost) * 98)));
  const stage1EndPct = !preBakeJob
    ? prepEndPct
    : Math.max(prepEndPct + 5, Math.min(maxStage1Cap, Math.round(((estAudioCost + estStage1Cost) / totalEstCost) * 98)));

  const spawnStage2Process = (s2Args) => {
    const stage2Proc = spawn(ffmpegBin, s2Args, { windowsHide: true });
    job.process = stage2Proc;
    const s2Base = Math.max(stage1EndPct, Math.min(95, job.progress || stage1EndPct));
    attachStderrProgress(stage2Proc, durationSec, s2Base, Math.max(4, 99 - s2Base));
    stage2Proc.on('close', (code) => {
      if (
        code !== 0 &&
        preBakeJob?.isOverlayStage2 &&
        canAutoFallbackToCpu &&
        !cpuFallbackAttempted &&
        job.status !== 'canceled' &&
        s2Args.some((a) => /^(h264|hevc)_(nvenc|qsv|amf|videotoolbox)$/.test(a))
      ) {
        const fallbackS2 = buildCpuFallbackArgs(s2Args);
        if (fallbackS2) {
          cpuFallbackAttempted = true;
          job.lastFfmpegErrors = [];
          cachedWorkingHwEncoder.h264 = undefined;
          cachedWorkingHwEncoder.hevc = undefined;
          job.logs.push(`[AUTO-RETRY] GPU Encoder gagal pada Stage 2 (kode ${code}) -> otomatis beralih ke CPU ${fallbackS2.includes('libx265') ? 'libx265' : 'libx264'}...`);
          spawnStage2Process(fallbackS2);
          return;
        }
      }
      finalizeRenderClose(code);
    });
    stage2Proc.on('error', (err) => {
      cleanupTempFiles();
      job.status = 'error';
      job.error = err.message;
      job.logs.push(`[ERROR] Gagal menjalankan FFmpeg Stage 2: ${err.message}`);
    });
  };

  const spawnMainProcess = (mainArgs) => {
    const proc = spawn(ffmpegBin, mainArgs, { windowsHide: true });
    job.process = proc;
    const s1BasePct = Math.max(0, Math.min(stage1EndPct - 4, job.progress || 0));
    const singleBasePct = Math.max(prepEndPct, Math.min(92, job.progress || 0));

    if (preBakeJob) {
      job.logs.push(`[STAGE 1/2] Pre-Bake 1 siklus visual (${preBakeJob.cycleDur.toFixed(1)}s) ke buffer MP4 CFR presisi...`);
      attachStderrProgress(proc, preBakeJob.cycleDur, s1BasePct, Math.max(2, stage1EndPct - s1BasePct));

      proc.on('close', (code) => {
        if (job.status === 'canceled') {
          cleanupTempFiles();
          return;
        }
        if (code !== 0) {
          if (preBakeJob.canCpuFallback && canAutoFallbackToCpu && !cpuFallbackAttempted) {
            const fallbackS1 = buildCpuFallbackArgs(mainArgs);
            if (fallbackS1) {
              cpuFallbackAttempted = true;
              job.lastFfmpegErrors = [];
              cachedWorkingHwEncoder.h264 = undefined;
              cachedWorkingHwEncoder.hevc = undefined;
              job.logs.push(`[AUTO-RETRY] GPU Encoder gagal pada Stage 1 (kode ${code}) -> otomatis beralih ke CPU ${fallbackS1.includes('libx265') ? 'libx265' : 'libx264'}...`);
              spawnMainProcess(fallbackS1);
              return;
            }
          }
          cleanupTempFiles();
          job.status = 'error';
          job.error = formatExitError(code, 'Stage 1 (Pre-Bake)');
          job.logs.push(`[ERROR] ${job.error}`);
          return;
        }

        if (preBakeJob.introConcatRefresh) {
          try {
            const { introConcatPath, tempIntroPath, tempLoopPath, loopReps, fps: cFps } = preBakeJob.introConcatRefresh;
            const getExactDur = (pPath) => {
              const pr = probeMediaFile(pPath);
              const vs = pr?.streams?.find((s) => s.codec_type === 'video');
              const nb = parseInt(vs?.nb_frames || '0', 10);
              return nb > 0 && cFps > 0 ? (nb / cFps).toFixed(6) : null;
            };
            const introExact = getExactDur(tempIntroPath);
            const loopExact = getExactDur(tempLoopPath);
            const lines = [`file '${toConcatPath(tempIntroPath)}'`];
            if (introExact) lines.push(`duration ${introExact}`);
            for (let r = 0; r < loopReps; r++) {
              lines.push(`file '${toConcatPath(tempLoopPath)}'`);
              if (loopExact) lines.push(`duration ${loopExact}`);
            }
            fs.writeFileSync(introConcatPath, lines.join('\n'), 'utf8');
          } catch {}
        }

        job.progress = Math.max(job.progress || 0, stage1EndPct);

        // Execute Track-Tile Stream Copy Stage 2 if profitable (encodes each unique Now Playing track tile + transition bridge ONCE -> -c:v copy join!)
        if (preBakeJob.trackTileConfig) {
          const ttCfg = preBakeJob.trackTileConfig;
          let exactCycleDur = preBakeJob.cycleDur;
          let exactCycleFrames = 0;
          try {
            const pr = probeMediaFile(ttCfg.tempCycleMp4);
            const vs = pr?.streams?.find((s) => s.codec_type === 'video');
            const nb = parseInt(vs?.nb_frames || '0', 10);
            if (nb > 0 && ttCfg.fps > 0) {
              exactCycleFrames = nb;
              exactCycleDur = nb / ttCfg.fps;
            } else {
              const fDur = parseFloat(pr?.format?.duration || '0');
              if (fDur > 0.3) exactCycleDur = fDur;
            }
          } catch {}

          const totalBlocks = Math.ceil((ttCfg.durationSec - 0.005) / Math.max(0.5, exactCycleDur));
          if (totalBlocks >= 4 && totalBlocks <= 3600) {
            const tsList = ttCfg.tsList;
            const totalPlaylistDur = Math.max(1, Number(tsList[tsList.length - 1]?.endSec || 60));
            const uniqueJobMap = new Map();
            const blockSequence = [];

            for (let b = 0; b < totalBlocks; b++) {
              const bStart = b * exactCycleDur;
              const bEnd = Math.min(ttCfg.durationSec, (b + 1) * exactCycleDur);
              const bDur = Math.max(0.1, bEnd - bStart);
              const isFullBlock = b < totalBlocks - 1 && Math.abs(bDur - exactCycleDur) < 0.02;

              let tileKey = '';
              if (!isFullBlock) {
                tileKey = `tail_${b}`;
              } else if (ttCfg.tsInitialOffsetSec > 0.05 && bEnd <= ttCfg.tsInitialOffsetSec - 0.02) {
                tileKey = 'pre_intro';
              } else if (ttCfg.tsInitialOffsetSec > 0.05 && bStart < ttCfg.tsInitialOffsetSec + 0.02) {
                tileKey = `bridge_intro_${Math.round((ttCfg.tsInitialOffsetSec - bStart) * ttCfg.fps)}`;
              } else {
                const cycStartIdx = Math.max(0, Math.floor((bStart - ttCfg.tsInitialOffsetSec - 0.5) / totalPlaylistDur));
                const cycEndIdx = Math.max(cycStartIdx, Math.floor((bEnd - ttCfg.tsInitialOffsetSec + 0.5) / totalPlaylistDur));
                const overlaps = [];
                for (let cyc = cycStartIdx; cyc <= cycEndIdx; cyc++) {
                  const cycBase = ttCfg.tsInitialOffsetSec + cyc * totalPlaylistDur;
                  for (let ti = 0; ti < tsList.length; ti++) {
                    const t = tsList[ti];
                    const sSec = cycBase + Math.max(0, Number(t.startSec || 0));
                    const eSec = Math.min(ttCfg.durationSec + 0.5, cycBase + Math.max(Number(t.startSec || 0) + 0.5, Number(t.endSec || 10)));
                    if (eSec > bStart + 0.02 && sSec < bEnd - 0.02) {
                      overlaps.push({ ti, sSec, eSec });
                    }
                  }
                }
                if (
                  overlaps.length === 1 &&
                  overlaps[0].sSec <= bStart + 0.015 &&
                  overlaps[0].eSec >= bEnd - 0.015
                ) {
                  tileKey = `track_${overlaps[0].ti}`;
                } else if (overlaps.length > 0) {
                  const sig = overlaps
                    .map((o) => `${o.ti}_${Math.round((Math.max(bStart, o.sSec) - bStart) * ttCfg.fps)}_${Math.round((Math.min(bEnd, o.eSec) - bStart) * ttCfg.fps)}`)
                    .join('_');
                  tileKey = `br_${sig}`;
                } else {
                  tileKey = `bridge_${b}`;
                }
              }

              if (!uniqueJobMap.has(tileKey)) {
                uniqueJobMap.set(tileKey, {
                  tileKey,
                  sampleStartSec: bStart,
                  blockDur: bDur,
                  isFullBlock,
                });
              }
              blockSequence.push(tileKey);
            }

            const uniqueJobs = Array.from(uniqueJobMap.values());
            const totalUniqueDur = uniqueJobs.reduce((acc, j) => acc + j.blockDur, 0);
            if (totalUniqueDur > ttCfg.durationSec * 0.62 || blockSequence.length < uniqueJobs.length + 2) {
              job.logs.push(
                `[TRACK-TILE] Dilewati (${uniqueJobs.length} tile unik = ${totalUniqueDur.toFixed(1)}s dari ${ttCfg.durationSec}s) -> beralih ke jalur Stage 2 tercepat.`
              );
            }
            if (totalUniqueDur <= ttCfg.durationSec * 0.62 && blockSequence.length >= uniqueJobs.length + 2) {
              const runTrackTileStage2 = (forceCpuTiles = false) => {
                const useWorkers = Math.min(uniqueJobs.length, forceCpuTiles ? Math.max(1, ttCfg.tileWorkers) : ttCfg.tileWorkers);
                const threadsPerWorker = Math.max(2, Math.floor(ttCfg.cpuCount / useWorkers));
                const audioInfo = ttCfg.buildAudioPrepPlan();
                const tilePathByKey = new Map();
                const activeProcs = [];
                job.childProcesses = activeProcs;
                let failedAlready = false;
                let completedDur = 0;
                const workerLiveSec = new Array(useWorkers).fill(0);
                const workerSpeeds = new Array(useWorkers).fill(0);
                const workerFps = new Array(useWorkers).fill(0);

                const killAllTileWorkers = () => {
                  for (const cp of activeProcs) {
                    try { cp.kill('SIGTERM'); } catch {}
                  }
                  job.childProcesses = [];
                };

                const speedSavePct = Math.max(1, Math.round((1 - totalUniqueDur / Math.max(1, ttCfg.durationSec)) * 100));
                job.logs.push(
                  `[STAGE 2/3 · TRACK-TILE TURBO] Hanya encode ${uniqueJobs.length} segmen unik (${totalUniqueDur.toFixed(1)}s) dari ${ttCfg.durationSec}s total (hemat encode ${speedSavePct}%! · ${useWorkers} worker · 0% turun kualitas)...`
                );

                let nextJobCursor = 0;
                const runWorkerLoop = (wIdx) =>
                  new Promise((resolve, reject) => {
                    const stepNext = () => {
                      if (failedAlready || job.status === 'canceled') return resolve();
                      const jobIdx = nextJobCursor++;
                      if (jobIdx >= uniqueJobs.length) return resolve();
                      const jobDef = uniqueJobs[jobIdx];
                      const { tileArgs, tileOutPath, blockDur } = ttCfg.buildTileVideoArgs(
                        jobDef.tileKey,
                        jobDef.sampleStartSec,
                        jobDef.blockDur,
                        jobDef.isFullBlock,
                        exactCycleFrames,
                        threadsPerWorker,
                        forceCpuTiles
                      );
                      const wp = spawn(ffmpegBin, tileArgs, { windowsHide: true });
                      activeProcs.push(wp);
                      let wBuf = '';
                      workerLiveSec[wIdx] = 0;
                      wp.stderr.on('data', (chunk) => {
                        wBuf += chunk.toString();
                        const lines = wBuf.split(/[\r\n]+/);
                        wBuf = lines.pop() || '';
                        for (const line of lines) {
                          const trimmed = line.trim();
                          if (!trimmed) continue;
                          const tm = trimmed.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
                          if (tm) {
                            workerLiveSec[wIdx] = Math.min(blockDur, parseTimeToSeconds(tm[0]));
                            const sm = trimmed.match(/speed=\s*([\d.]+)x/);
                            if (sm) workerSpeeds[wIdx] = parseFloat(sm[1]) || 0;
                            const fm = trimmed.match(/fps=\s*([\d.]+)/);
                            if (fm) workerFps[wIdx] = parseFloat(fm[1]) || 0;
                            const curTotal = completedDur + workerLiveSec.reduce((a, b) => a + b, 0);
                            const pBase = Math.max(stage1EndPct, Math.min(92, stage1EndPct));
                            const calcPct = Math.min(96, Math.max(pBase, pBase + Math.round((curTotal / Math.max(1, totalUniqueDur)) * (96 - pBase))));
                            job.progress = Math.max(job.progress || 0, calcPct);
                            const sumSpd = workerSpeeds.reduce((a, b) => a + b, 0);
                            if (sumSpd > 0) job.speed = `${sumSpd.toFixed(2)}x (Tile Turbo)`;
                            const sumFps = workerFps.reduce((a, b) => a + b, 0);
                            if (sumFps > 0) job.fps = String(Math.round(sumFps));
                          } else if (/error|cannot|failed|invalid|unable|enomem|memory/i.test(trimmed)) {
                            job.lastFfmpegErrors.push(trimmed);
                            if (job.lastFfmpegErrors.length > 6) job.lastFfmpegErrors.shift();
                          }
                        }
                      });
                      wp.on('error', (err) => reject(err));
                      wp.on('close', (tCode) => {
                        if (tCode === 0 && fs.existsSync(tileOutPath)) {
                          completedDur += blockDur;
                          workerLiveSec[wIdx] = 0;
                          tilePathByKey.set(jobDef.tileKey, tileOutPath);
                          stepNext();
                        } else {
                          reject(new Error(`Tile ${jobDef.tileKey} berhenti dengan kode ${tCode}`));
                        }
                      });
                    };
                    stepNext();
                  });

                const tileWorkerPromises = Array.from({ length: useWorkers }, (_, wi) => runWorkerLoop(wi));
                const audioPromise =
                  audioInfo.mode === 'encode_m4a'
                    ? new Promise((resolve, reject) => {
                        const ap = spawn(ffmpegBin, audioInfo.audioArgs, { windowsHide: true });
                        activeProcs.push(ap);
                        ap.on('error', (err) => reject(err));
                        ap.on('close', (aCode) => {
                          if (aCode === 0 && fs.existsSync(audioInfo.audioFilePath)) resolve();
                          else reject(new Error(`Audio worker berhenti dengan kode ${aCode}`));
                        });
                      })
                    : Promise.resolve();

                Promise.all([Promise.all(tileWorkerPromises), audioPromise])
                  .then(() => {
                    job.childProcesses = [];
                    if (job.status === 'canceled') {
                      cleanupTempFiles();
                      return;
                    }
                    const orderedPaths = blockSequence.map((k) => tilePathByKey.get(k)).filter(Boolean);
                    if (orderedPaths.length !== blockSequence.length) {
                      throw new Error('Sebagian tile Track-Tile gagal dihasilkan.');
                    }
                    job.progress = Math.max(job.progress || 95, 96);
                    job.logs.push(
                      `[STAGE 3/3 · STREAM COPY] Menggabungkan ${orderedPaths.length} blok siklus dari ${uniqueJobs.length} tile HD + audio dengan -c:v copy...`
                    );
                    const concatArgs = ttCfg.buildTileConcatArgs(orderedPaths, audioInfo);
                    const joinProc = spawn(ffmpegBin, concatArgs, { windowsHide: true });
                    job.process = joinProc;
                    attachStderrProgress(joinProc, ttCfg.durationSec, 96, 3);
                    joinProc.on('close', (jCode) => finalizeRenderClose(jCode));
                    joinProc.on('error', (err) => {
                      cleanupTempFiles();
                      job.status = 'error';
                      job.error = err.message;
                      job.logs.push(`[ERROR] Gagal menggabungkan Track-Tile Stage 3: ${err.message}`);
                    });
                  })
                  .catch((err) => {
                    if (failedAlready) return;
                    failedAlready = true;
                    killAllTileWorkers();
                    if (job.status === 'canceled') {
                      cleanupTempFiles();
                      return;
                    }
                    if (!forceCpuTiles && ttCfg.isGpuStage2) {
                      job.logs.push(`[AUTO-FALLBACK] GPU Track-Tile terkendala (${err.message}) -> beralih otomatis ke CPU Tile / jalur Stage 2...`);
                      runTrackTileStage2(true);
                    } else {
                      job.logs.push(`[AUTO-FALLBACK] Track-Tile terhenti (${err.message}) -> melanjutkan otomatis via jalur Stage 2 tunggal...`);
                      spawnStage2Process(
                        forceCpuTiles && buildCpuFallbackArgs ? buildCpuFallbackArgs(preBakeJob.stage2Args) || preBakeJob.stage2Args : preBakeJob.stage2Args
                      );
                    }
                  });
              };

              runTrackTileStage2(false);
              return;
            }
          }
        }

        // Execute Parallel Multi-Chunk Stage 2 + Instant Stream-Copy Stage 3 if eligible!
        if (preBakeJob.parallelChunkPlan) {
          const pPlan = preBakeJob.parallelChunkPlan;
          let exactCycleDur = preBakeJob.cycleDur;
          try {
            const pr = probeMediaFile(pPlan.tempCycleMp4);
            const vs = pr?.streams?.find((s) => s.codec_type === 'video');
            const nb = parseInt(vs?.nb_frames || '0', 10);
            if (nb > 0 && pPlan.fps > 0) {
              exactCycleDur = nb / pPlan.fps;
            } else {
              const fDur = parseFloat(pr?.format?.duration || '0');
              if (fDur > 0.3) exactCycleDur = fDur;
            }
          } catch {}

          const wholeCycles = Math.floor(pPlan.durationSec / Math.max(0.5, exactCycleDur));
          const actualWorkers = Math.min(pPlan.desiredWorkers, wholeCycles);

          if (actualWorkers >= 2) {
            const cyclesPerChunk = Math.floor(wholeCycles / actualWorkers);
            const ranges = [];
            for (let wi = 0; wi < actualWorkers; wi++) {
              const sSec = wi * cyclesPerChunk * exactCycleDur;
              const eSec = wi === actualWorkers - 1 ? pPlan.durationSec : (wi + 1) * cyclesPerChunk * exactCycleDur;
              if (eSec - sSec >= 0.4) {
                ranges.push({ idx: wi, startSec: sSec, endSec: eSec });
              }
            }

            if (ranges.length >= 2) {
              const runParallelStage2 = (forceCpuWorkers = false) => {
                const useWorkers = ranges.length;
                const threadsPerWorker = Math.max(2, Math.floor(pPlan.cpuCount / useWorkers));
                const audioInfo = pPlan.buildAudioPrepPlan();
                const chunkSecDone = new Array(useWorkers).fill(0);
                const chunkSpeeds = new Array(useWorkers).fill(0);
                const chunkFps = new Array(useWorkers).fill(0);
                const activeProcs = [];
                job.childProcesses = activeProcs;
                let failedAlready = false;

                const killAllWorkers = () => {
                  for (const cp of activeProcs) {
                    try { cp.kill('SIGTERM'); } catch {}
                  }
                  job.childProcesses = [];
                };

                job.logs.push(
                  `[STAGE 2/3 · TURBO PARALEL] Menjalankan ${useWorkers} worker paralel (${threadsPerWorker} thread/worker · ${forceCpuWorkers || !pPlan.isGpuStage2 ? 'CPU Turbo-HD' : 'GPU HD'}) pada batas siklus presisi ${exactCycleDur.toFixed(2)}s...`
                );

                const workerPromises = ranges.map((r, rIdx) => {
                  const { chunkArgs, chunkMp4Path, chunkDur } = pPlan.buildChunkVideoArgs(
                    r.idx,
                    r.startSec,
                    r.endSec,
                    threadsPerWorker,
                    forceCpuWorkers
                  );
                  return new Promise((resolve, reject) => {
                    const wp = spawn(ffmpegBin, chunkArgs, { windowsHide: true });
                    activeProcs.push(wp);
                    let wBuf = '';
                    wp.stderr.on('data', (chunk) => {
                      wBuf += chunk.toString();
                      const lines = wBuf.split(/[\r\n]+/);
                      wBuf = lines.pop() || '';
                      for (const line of lines) {
                        const trimmed = line.trim();
                        if (!trimmed) continue;
                        const tm = trimmed.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
                        if (tm) {
                          chunkSecDone[rIdx] = Math.min(chunkDur, parseTimeToSeconds(tm[0]));
                          const sm = trimmed.match(/speed=\s*([\d.]+)x/);
                          if (sm) chunkSpeeds[rIdx] = parseFloat(sm[1]) || 0;
                          const fm = trimmed.match(/fps=\s*([\d.]+)/);
                          if (fm) chunkFps[rIdx] = parseFloat(fm[1]) || 0;
                          const totalDone = chunkSecDone.reduce((a, b) => a + b, 0);
                          const pBase = Math.max(stage1EndPct, Math.min(92, stage1EndPct));
                          const calcPct = Math.min(96, Math.max(pBase, pBase + Math.round((totalDone / Math.max(1, pPlan.durationSec)) * (96 - pBase))));
                          job.progress = Math.max(job.progress || 0, calcPct);
                          const sumSpd = chunkSpeeds.reduce((a, b) => a + b, 0);
                          if (sumSpd > 0) job.speed = `${sumSpd.toFixed(2)}x (${useWorkers}x)`;
                          const sumFps = chunkFps.reduce((a, b) => a + b, 0);
                          if (sumFps > 0) job.fps = String(Math.round(sumFps));
                        } else if (/error|cannot|failed|invalid|unable|enomem|memory/i.test(trimmed)) {
                          job.lastFfmpegErrors.push(trimmed);
                          if (job.lastFfmpegErrors.length > 6) job.lastFfmpegErrors.shift();
                        }
                      }
                    });
                    wp.on('error', (err) => reject(err));
                    wp.on('close', (cCode) => {
                      if (cCode === 0 && fs.existsSync(chunkMp4Path)) {
                        chunkSecDone[rIdx] = chunkDur;
                        resolve(chunkMp4Path);
                      } else {
                        reject(new Error(`Worker #${rIdx + 1} berhenti dengan kode ${cCode}`));
                      }
                    });
                  });
                });

                const audioPromise =
                  audioInfo.mode === 'encode_m4a'
                    ? new Promise((resolve, reject) => {
                        const ap = spawn(ffmpegBin, audioInfo.audioArgs, { windowsHide: true });
                        activeProcs.push(ap);
                        ap.on('error', (err) => reject(err));
                        ap.on('close', (aCode) => {
                          if (aCode === 0 && fs.existsSync(audioInfo.audioFilePath)) resolve();
                          else reject(new Error(`Audio worker berhenti dengan kode ${aCode}`));
                        });
                      })
                    : Promise.resolve();

                Promise.all([Promise.all(workerPromises), audioPromise])
                  .then(([chunkPaths]) => {
                    job.childProcesses = [];
                    if (job.status === 'canceled') {
                      cleanupTempFiles();
                      return;
                    }
                    job.progress = Math.max(job.progress || 95, 96);
                    job.logs.push(
                      `[STAGE 3/3 · STREAM COPY] Menggabungkan ${chunkPaths.length} segmen HD + audio dengan -c:v copy (0% penurunan kualitas)...`
                    );
                    const concatArgs = pPlan.buildFinalConcatArgs(chunkPaths, audioInfo);
                    const joinProc = spawn(ffmpegBin, concatArgs, { windowsHide: true });
                    job.process = joinProc;
                    attachStderrProgress(joinProc, pPlan.durationSec, 96, 3);
                    joinProc.on('close', (jCode) => finalizeRenderClose(jCode));
                    joinProc.on('error', (err) => {
                      cleanupTempFiles();
                      job.status = 'error';
                      job.error = err.message;
                      job.logs.push(`[ERROR] Gagal menggabungkan segmen Stage 3: ${err.message}`);
                    });
                  })
                  .catch((err) => {
                    if (failedAlready) return;
                    failedAlready = true;
                    killAllWorkers();
                    if (job.status === 'canceled') {
                      cleanupTempFiles();
                      return;
                    }
                    if (!forceCpuWorkers && pPlan.isGpuStage2) {
                      job.logs.push(
                        `[AUTO-FALLBACK] GPU paralel dibatasi driver (${err.message}) -> beralih otomatis ke jalur Stage 2 tunggal...`
                      );
                      spawnStage2Process(preBakeJob.stage2Args);
                    } else {
                      job.logs.push(
                        `[AUTO-FALLBACK] Worker paralel terhenti (${err.message}) -> melanjutkan otomatis via jalur Stage 2 tunggal...`
                      );
                      spawnStage2Process(
                        forceCpuWorkers && buildCpuFallbackArgs ? buildCpuFallbackArgs(preBakeJob.stage2Args) || preBakeJob.stage2Args : preBakeJob.stage2Args
                      );
                    }
                  });
              };

              runParallelStage2(false);
              return;
            }
          }
        }

        job.logs.push(
          preBakeJob.isOverlayStage2
            ? `[STAGE 2/2] Memasang Overlay/Spektrum/Audio ke ${durationSec} detik dengan aman tanpa RAM loop...`
            : `[STAGE 2/2] Memperbanyak ke ${durationSec} detik dengan Stream Copy (-c:v copy) + Audio Mix...`
        );
        spawnStage2Process(preBakeJob.stage2Args);
      });

      proc.on('error', (err) => {
        cleanupTempFiles();
        job.status = 'error';
        job.error = err.message;
        job.logs.push(`[ERROR] Gagal menjalankan FFmpeg Stage 1: ${err.message}`);
      });
    } else {
      attachStderrProgress(proc, durationSec, singleBasePct, Math.max(5, 99 - singleBasePct));
      proc.on('close', (code) => {
        if (code !== 0 && canAutoFallbackToCpu && !cpuFallbackAttempted && job.status !== 'canceled' && mainArgs.some((a) => /^(h264|hevc)_(nvenc|qsv|amf|videotoolbox)$/.test(a))) {
          const fallbackArgs = buildCpuFallbackArgs(mainArgs);
          if (fallbackArgs) {
            cpuFallbackAttempted = true;
            cachedWorkingHwEncoder.h264 = undefined;
            cachedWorkingHwEncoder.hevc = undefined;
            job.logs.push(`[AUTO-RETRY] GPU Encoder gagal (kode ${code}) -> otomatis beralih ke CPU ${fallbackArgs.includes('libx265') ? 'libx265' : 'libx264'}...`);
            spawnMainProcess(fallbackArgs);
            return;
          }
        }
        finalizeRenderClose(code);
      });
      proc.on('error', (err) => {
        cleanupTempFiles();
        job.status = 'error';
        job.error = err.message;
        job.logs.push(`[ERROR] Gagal menjalankan FFmpeg: ${err.message}`);
      });
    }
  };

  const launchPipeline = (onPrepFinished = null) => {
    const finishPrep = typeof onPrepFinished === 'function' ? onPrepFinished : () => spawnMainProcess(args);
    if (prepSteps.length === 0) {
      finishPrep();
      return;
    }
    const basePct = job.progress || 0;
    const effectivePrepEndPct = basePct > 0
      ? Math.min(75, Math.max(prepEndPct, basePct + Math.max(5, Math.round(prepEndPct * 0.5))))
      : prepEndPct;
    const totalPrepSpan = Math.max(4, effectivePrepEndPct - basePct);
    const totalPrepWeight = prepSteps.reduce((sum, st) => sum + (st.parallelAudioPlan || st === audioLoopPreBake ? Math.max(5, st.loopDur) : 2), 0);
    let cursorPct = basePct;

    const runSinglePrepProc = (step, stepIdx, stepOffset, stepSpan) => {
      const stepProc = spawn(ffmpegBin, step.args, { windowsHide: true });
      job.process = stepProc;
      attachStderrProgress(stepProc, step.loopDur, stepOffset, stepSpan);

      stepProc.on('close', (code) => {
        if (job.status === 'canceled') {
          cleanupTempFiles();
          return;
        }
        if (code !== 0 || !fs.existsSync(step.filePath)) {
          cleanupTempFiles();
          job.status = 'error';
          job.error = formatExitError(code, step.label);
          job.logs.push(`[ERROR] ${job.error}`);
          return;
        }
        job.progress = Math.max(job.progress || 0, stepOffset + stepSpan);
        job.logs.push(`[PREP ${stepIdx + 1}/${prepSteps.length}] ${step.label} siap.`);
        runPrepStep(stepIdx + 1);
      });

      stepProc.on('error', (err) => {
        cleanupTempFiles();
        job.status = 'error';
        job.error = err.message;
        job.logs.push(`[ERROR] Gagal menjalankan ${step.label}: ${err.message}`);
      });
    };

    const runPrepStep = (stepIdx) => {
      if (job.status === 'canceled') {
        cleanupTempFiles();
        return;
      }
      if (stepIdx >= prepSteps.length) {
        job.progress = Math.max(job.progress || 0, effectivePrepEndPct);
        finishPrep();
        return;
      }
      const step = prepSteps[stepIdx];
      const stepWeight = step.parallelAudioPlan || step === audioLoopPreBake ? Math.max(5, step.loopDur) : 2;
      const stepSpan = stepIdx === prepSteps.length - 1
        ? Math.max(1, effectivePrepEndPct - cursorPct)
        : Math.max(1, Math.round((stepWeight / Math.max(1, totalPrepWeight)) * totalPrepSpan));
      const stepOffset = cursorPct;
      cursorPct = Math.min(effectivePrepEndPct, cursorPct + stepSpan);

      job.logs.push(`[PREP ${stepIdx + 1}/${prepSteps.length}] Menjalankan ${step.label} (${step.loopDur.toFixed(1)}s)...`);

      if (step.parallelAudioPlan && Array.isArray(step.parallelAudioPlan.workerTasks) && step.parallelAudioPlan.workerTasks.length >= 2) {
        const plan = step.parallelAudioPlan;
        const wTasks = plan.workerTasks;
        const totalEstDur = wTasks.reduce((s, t) => s + t.estDur, 0) || plan.targetDur || 1;
        const secDone = new Array(wTasks.length).fill(0);
        const wSpeeds = new Array(wTasks.length).fill(0);
        const activeProcs = [];
        job.childProcesses = activeProcs;
        let failedAlready = false;

        const killWorkers = () => {
          for (const cp of activeProcs) {
            try { cp.kill('SIGTERM'); } catch {}
          }
          job.childProcesses = [];
        };

        const workerPromises = wTasks.map((task, wi) => new Promise((resolve, reject) => {
          const wp = spawn(ffmpegBin, task.args, { windowsHide: true });
          activeProcs.push(wp);
          let wBuf = '';
          wp.stderr.on('data', (chunk) => {
            wBuf += chunk.toString();
            const lines = wBuf.split(/[\r\n]+/);
            wBuf = lines.pop() || '';
            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed) continue;
              const tm = trimmed.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
              if (tm) {
                secDone[wi] = Math.min(task.estDur, parseTimeToSeconds(tm[0]));
                const sm = trimmed.match(/speed=\s*([\d.]+)x/);
                if (sm) wSpeeds[wi] = parseFloat(sm[1]) || 0;
                const sumDone = secDone.reduce((a, b) => a + b, 0);
                const frac = Math.min(1, sumDone / Math.max(1, totalEstDur));
                const pct = Math.min(stepOffset + Math.max(1, stepSpan - 1), Math.max(stepOffset, stepOffset + Math.round(frac * Math.max(1, stepSpan - 1))));
                job.progress = Math.max(job.progress || 0, pct);
                const sumSpd = wSpeeds.reduce((a, b) => a + b, 0);
                if (sumSpd > 0) job.speed = `${sumSpd.toFixed(1)}x (${wTasks.length}x audio)`;
              } else if (/error|cannot|failed|invalid|unable/i.test(trimmed)) {
                job.lastFfmpegErrors.push(trimmed);
                if (job.lastFfmpegErrors.length > 6) job.lastFfmpegErrors.shift();
              }
            }
          });
          wp.on('error', (err) => reject(err));
          wp.on('close', (code) => {
            if (code === 0 && fs.existsSync(task.outPath)) {
              secDone[wi] = task.estDur;
              resolve(task.outPath);
            } else {
              reject(new Error(`Audio worker #${wi + 1} gagal (kode ${code})`));
            }
          });
        }));

        Promise.all(workerPromises)
          .then((chunkPaths) => {
            job.childProcesses = [];
            if (job.status === 'canceled') {
              cleanupTempFiles();
              return;
            }
            const concatContent = chunkPaths.map((p) => `file '${toConcatPath(p)}'`).join('\n');
            fs.writeFileSync(plan.concatListPath, concatContent, 'utf8');
            const joinArgs = [
              '-y',
              '-f',
              'concat',
              '-safe',
              '0',
              '-i',
              plan.concatListPath,
              '-t',
              plan.targetDur.toFixed(3),
              '-c:a',
              'copy',
              '-f',
              'mp4',
              plan.outputPath,
            ];
            const joinProc = spawn(ffmpegBin, joinArgs, { windowsHide: true });
            job.process = joinProc;
            joinProc.on('close', (jCode) => {
              if (job.status === 'canceled') {
                cleanupTempFiles();
                return;
              }
              if (jCode === 0 && fs.existsSync(plan.outputPath)) {
                job.progress = Math.max(job.progress || 0, stepOffset + stepSpan);
                job.logs.push(`[PREP ${stepIdx + 1}/${prepSteps.length}] ${step.label} siap (digabung instan -c:a copy).`);
                runPrepStep(stepIdx + 1);
              } else {
                job.logs.push(`[AUTO-FALLBACK] Gabung paralel audio gagal (kode ${jCode}) -> melanjutkan via jalur tunggal...`);
                runSinglePrepProc(step, stepIdx, stepOffset, stepSpan);
              }
            });
            joinProc.on('error', () => {
              job.logs.push(`[AUTO-FALLBACK] Gabung paralel audio error -> melanjutkan via jalur tunggal...`);
              runSinglePrepProc(step, stepIdx, stepOffset, stepSpan);
            });
          })
          .catch((err) => {
            if (failedAlready) return;
            failedAlready = true;
            killWorkers();
            if (job.status === 'canceled') {
              cleanupTempFiles();
              return;
            }
            job.logs.push(`[AUTO-FALLBACK] Paralel audio terhenti (${err.message}) -> otomatis lanjut via jalur tunggal...`);
            runSinglePrepProc(step, stepIdx, stepOffset, stepSpan);
          });
        return;
      }

      runSinglePrepProc(step, stepIdx, stepOffset, stepSpan);
    };
    runPrepStep(0);
  };

  const preGenPromises = [];
  if (typeof particleBakeConfig !== 'undefined' && particleBakeConfig && particleMovPath) {
    job.logs.push(`[PARTICLE] Merender siklus partikel "${particleBakeConfig.particleType}" (${particleBakeConfig.cycleSec}s seamless RGBA)...`);
    preGenPromises.push(
      generateSeamlessParticleMov({
        ffmpegBin,
        ...particleBakeConfig,
        outMovPath: particleMovPath,
      }).then(() => {
        job.logs.push(`[PARTICLE] Siklus partikel siap dipasang ke video render.`);
      })
    );
  }
  if (typeof spectrumBakeConfig !== 'undefined' && spectrumBakeConfig && spectrumMovPath) {
    job.logs.push(
      `[SPECTRUM] Merender siklus spektrum modern "${spectrumConfig?.style || 'bars'}" (${spectrumBakeConfig.cycleSec}s seamless RGBA ${spectrumLayout?.spriteW}x${spectrumLayout?.spriteH})...`
    );
    preGenPromises.push(
      generateSeamlessSpectrumMov({
        ffmpegBin,
        outputPath: spectrumMovPath,
        ...spectrumBakeConfig,
      }).then(() => {
        job.logs.push(`[SPECTRUM] Siklus spektrum modern siap dipasang ke video render.`);
      })
    );
  }

  if (typeof murotalTilePlan !== 'undefined' && murotalTilePlan) {
    const plan = murotalTilePlan;
    const runFfmpegAsync = (ffArgs, timeoutMs = 120000) =>
      new Promise((resolve, reject) => {
        const cp = spawn(ffmpegBin, ffArgs, { windowsHide: true });
        job.process = cp;
        let errTail = '';
        cp.stderr.on('data', (d) => {
          errTail = (errTail + d.toString()).slice(-600);
        });
        const timer = setTimeout(() => {
          try { cp.kill('SIGKILL'); } catch {}
          reject(new Error('Timeout saat pre-bake tile Murotal.'));
        }, timeoutMs);
        cp.on('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
        cp.on('close', (code) => {
          clearTimeout(timer);
          job.process = null;
          if (job.status === 'canceled') return reject(new Error('Render dibatalkan.'));
          if (code === 0) resolve();
          else reject(new Error(`Pre-bake tile Murotal gagal (kode ${code}): ${errTail.trim().slice(-200)}`));
        });
      });

    job.logs.push(`[MUROTAL TURBO] Menyiapkan base frame & ${plan.uniqueEntries.length} tile subtitle...`);
    preGenPromises.push(
      (async () => {
        await runFfmpegAsync(plan.baseArgs, 45000);
        const tilePaths = new Map();
        const batchSize = 16;
        for (let b = 0; b < plan.uniqueEntries.length; b += batchSize) {
          if (job.status === 'canceled') throw new Error('Render dibatalkan.');
          const batch = plan.uniqueEntries.slice(b, b + batchSize);
          const bArgs = ['-y', '-framerate', String(plan.fps), '-i', plan.baseBgPng];
          const bFc = [
            `[0:v]format=yuv420p,loop=loop=${plan.fps - 1}:size=1:start=0,settb=1/${plan.fps},setpts=N/(${plan.fps}*TB)${
              batch.length > 1 ? `,split=${batch.length}${batch.map((_, k) => `[bg${k}]`).join('')}` : '[bg0]'
            }`,
          ];
          batch.forEach(([key, pngPath], k) => {
            bArgs.push('-framerate', String(plan.fps), '-i', pngPath);
            bFc.push(`[${k + 1}:v]format=yuva420p[sub${k}]`);
            bFc.push(`[bg${k}][sub${k}]overlay=x=${plan.rx}:y=${plan.ry}:format=yuv420:eval=init[v${k}]`);
          });
          bArgs.push('-filter_complex', bFc.join(';'));
          batch.forEach(([key], k) => {
            const tileOut = path.join(os.tmpdir(), `loopizz_murtile_${jobId}_${key}.mp4`);
            tempFiles.push(tileOut);
            tilePaths.set(key, tileOut);
            bArgs.push(
              '-map',
              `[v${k}]`,
              '-an',
              '-threads',
              '0',
              '-c:v',
              'libx264',
              '-preset',
              'superfast',
              '-tune',
              'stillimage',
              '-profile:v',
              'high',
              '-crf',
              String(plan.tileCrf),
              '-bf',
              '0',
              '-g',
              String(plan.fps),
              '-keyint_min',
              String(plan.fps),
              '-sc_threshold',
              '0',
              '-r',
              String(plan.fps),
              '-video_track_timescale',
              '90000',
              ...plan.sdrColorOutputArgs,
              '-pix_fmt',
              'yuv420p',
              '-f',
              'mp4',
              tileOut
            );
          });
          await runFfmpegAsync(bArgs, 120000);
          job.progress = Math.min(45, Math.max(5, Math.round(((b + batch.length) / Math.max(1, plan.uniqueEntries.length)) * 45)));
        }

        const tileListLines = ['ffconcat version 1.0'];
        let accFrames = 0;
        const targetTotalFrames = Math.max(plan.fps, Math.round(plan.durationSec * plan.fps));
        for (const seg of plan.cueSegments) {
          const targetEndFrames = Math.min(targetTotalFrames, Math.round(seg.endSec * plan.fps));
          const segFrames = targetEndFrames - accFrames;
          if (segFrames <= 0) continue;
          accFrames = targetEndFrames;
          const tileFile = tilePaths.get(seg.key);
          const wholeSecs = Math.floor(segFrames / plan.fps);
          const remFrames = segFrames % plan.fps;
          for (let w = 0; w < wholeSecs; w++) {
            tileListLines.push(`file '${plan.escapeConcatPath(tileFile)}'`);
            tileListLines.push('duration 1.000000');
          }
          if (remFrames > 0) {
            tileListLines.push(`file '${plan.escapeConcatPath(tileFile)}'`);
            tileListLines.push(`outpoint ${((remFrames - 0.35) / plan.fps).toFixed(6)}`);
            tileListLines.push(`duration ${(remFrames / plan.fps).toFixed(6)}`);
          }
        }
        if (accFrames < targetTotalFrames) {
          const lastKey = plan.cueSegments[plan.cueSegments.length - 1].key;
          const tileFile = tilePaths.get(lastKey);
          const remTotal = targetTotalFrames - accFrames;
          const wholeSecs = Math.floor(remTotal / plan.fps);
          const remFrames = remTotal % plan.fps;
          for (let w = 0; w < wholeSecs; w++) {
            tileListLines.push(`file '${plan.escapeConcatPath(tileFile)}'`);
            tileListLines.push('duration 1.000000');
          }
          if (remFrames > 0) {
            tileListLines.push(`file '${plan.escapeConcatPath(tileFile)}'`);
            tileListLines.push(`outpoint ${((remFrames - 0.35) / plan.fps).toFixed(6)}`);
            tileListLines.push(`duration ${(remFrames / plan.fps).toFixed(6)}`);
          }
        }
        fs.writeFileSync(plan.tileConcatTxt, tileListLines.join('\n') + '\n', 'utf8');
        job.logs.push('[MUROTAL TURBO] Semua tile siap! Memulai Stream Copy Concat (-c:v copy)...');
      })()
    );
  }

  if (preGenPromises.length > 0 && prepSteps.length > 0 && !murotalTilePlan) {
    // Run audio pre-bake (including Parallel Audio Turbo!) concurrently alongside RGBA particle/spectrum generation
    const preGenAll = Promise.all(preGenPromises);
    let prepDone = false;
    let preGenDone = false;
    const maybeStartMain = () => {
      if (!prepDone || !preGenDone) return;
      if (job.status === 'canceled') {
        cleanupTempFiles();
        return;
      }
      spawnMainProcess(args);
    };
    launchPipeline(() => {
      prepDone = true;
      maybeStartMain();
    });
    preGenAll
      .then(() => {
        if (job.status === 'canceled') {
          cleanupTempFiles();
          return;
        }
        job.progress = Math.max(job.progress || 0, 5);
        preGenDone = true;
        maybeStartMain();
      })
      .catch((err) => {
        cleanupTempFiles();
        job.status = 'error';
        job.error = `Gagal menyiapkan siklus visual RGBA: ${err.message}`;
        job.logs.push(`[ERROR] ${job.error}`);
      });
  } else if (preGenPromises.length > 0) {
    Promise.all(preGenPromises)
      .then(() => {
        if (job.status === 'canceled') {
          cleanupTempFiles();
          return;
        }
        job.progress = Math.max(job.progress || 0, 5);
        launchPipeline();
      })
      .catch((err) => {
        cleanupTempFiles();
        job.status = 'error';
        job.error = `Gagal menyiapkan siklus visual RGBA: ${err.message}`;
        job.logs.push(`[ERROR] ${job.error}`);
      });
  } else {
    launchPipeline();
  }

  return { success: true, jobId, outputPath };
}

function startAudioMergeJob(payload = {}) {
  const ffmpegBin = resolveFfmpegBinary();
  if (!ffmpegBin) {
    return {
      success: false,
      error: 'FFmpeg tidak ditemukan di sistem. Pastikan FFmpeg sudah terinstall agar bisa menggabungkan audio.',
    };
  }

  const {
    tracks = [],
    outputFormat = 'mp3',
    audioBitrate = '320k',
    transitionMode = 'gapless',
    crossfadeSec = 2,
    gapSec = 1,
    normalizeVolume = false,
    outputFolder = '',
    outputFilename = 'Loopizz_Merged_Audio',
    exactOutputPath = '',
  } = payload || {};

  const validTracks = Array.isArray(tracks)
    ? tracks.filter((t) => t && t.localPath && fs.existsSync(t.localPath))
    : [];
  if (validTracks.length === 0) {
    return {
      success: false,
      error: 'Tidak ada file audio valid di daftar Merger Audio.',
    };
  }

  const fmt = ['mp3', 'm4a', 'wav', 'flac'].includes(String(outputFormat || '').toLowerCase())
    ? String(outputFormat).toLowerCase()
    : 'mp3';

  let outputPath = '';
  if (exactOutputPath && String(exactOutputPath).trim()) {
    const resolvedExact = path.resolve(String(exactOutputPath).trim());
    const exactExt = path.extname(resolvedExact).replace('.', '').toLowerCase();
    outputPath = exactExt === fmt ? resolvedExact : `${resolvedExact.replace(/\.[^.]+$/, '')}.${fmt}`;
  } else {
    const outDir =
      outputFolder && String(outputFolder).trim()
        ? path.resolve(String(outputFolder).trim())
        : path.join(os.homedir(), 'Music', 'Loopizz_Audio_Merges');
    const safeName = String(outputFilename || 'Loopizz_Merged_Audio').replace(/[<>:"/\\|?*]+/g, '_') || 'Loopizz_Merged_Audio';
    outputPath = path.join(outDir, `${safeName}.${fmt}`);
  }

  // Prevent overwriting any input audio file in-place
  if (validTracks.some((t) => path.resolve(t.localPath) === path.resolve(outputPath))) {
    const dir = path.dirname(outputPath);
    const base = path.basename(outputPath, path.extname(outputPath));
    outputPath = path.join(dir, `${base}_merged_${Date.now()}.${fmt}`);
  }

  const outputDir = path.dirname(outputPath);
  fs.mkdirSync(outputDir, { recursive: true });

  const jobId = `amrg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const args = ['-y'];
  const filterParts = [];
  const trackTags = [];
  const trackDurs = [];
  let totalDurSec = 0;

  validTracks.forEach((trk, idx) => {
    args.push('-i', trk.localPath);
    const p = probeMediaFile(trk.localPath);
    const dur = Math.max(0.5, parseFloat(p?.format?.duration || trk.duration || '60') || 60);
    trackDurs.push(dur);
    totalDurSec += dur;

    const vol = typeof trk.volume === 'number' ? Math.max(0, Math.min(2.0, trk.volume)) : 1.0;
    const volPart = Math.abs(vol - 1.0) >= 0.02 ? `,volume=${vol.toFixed(2)}` : '';
    filterParts.push(
      `[${idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo${volPart}[at_${idx}]`
    );
    trackTags.push(`[at_${idx}]`);
  });

  let mergedTag = trackTags[0];
  let estimatedOutDur = trackDurs[0];
  const cfSec = Math.max(0.4, Math.min(8.0, Number(crossfadeSec) || 2));
  const silSec = Math.max(0.2, Math.min(10.0, Number(gapSec) || 1));

  if (trackTags.length > 1) {
    if (transitionMode === 'crossfade') {
      const builtMergeXf = buildBalancedAcrossfadeChain(trackTags, trackDurs, cfSec, 'acf', filterParts);
      mergedTag = builtMergeXf.tag;
      estimatedOutDur = builtMergeXf.dur;
    } else if (transitionMode === 'gap') {
      const seqTags = [];
      for (let k = 0; k < trackTags.length; k++) {
        seqTags.push(trackTags[k]);
        if (k < trackTags.length - 1) {
          const gapTag = `agap_${k}`;
          filterParts.push(`aevalsrc=0:channel_layout=stereo:sample_rate=48000:d=${silSec.toFixed(2)}[${gapTag}]`);
          seqTags.push(`[${gapTag}]`);
        }
      }
      filterParts.push(`${seqTags.join('')}concat=n=${seqTags.length}:v=0:a=1[amerge_gap]`);
      mergedTag = '[amerge_gap]';
      estimatedOutDur = totalDurSec + Math.max(0, trackTags.length - 1) * silSec;
    } else {
      filterParts.push(`${trackTags.join('')}concat=n=${trackTags.length}:v=0:a=1[amerge]`);
      mergedTag = '[amerge]';
      estimatedOutDur = totalDurSec;
    }
  }

  let finalTag = mergedTag;
  if (normalizeVolume) {
    filterParts.push(`${finalTag}dynaudnorm=f=150:g=15:p=0.92,alimiter=limit=0.95[amerged_norm]`);
    finalTag = '[amerged_norm]';
  }

  args.push('-filter_complex_threads', '0', '-filter_complex', filterParts.join(';'));
  args.push('-map', finalTag, '-vn');
  if (fmt === 'mp3') {
    args.push('-c:a', 'libmp3lame', '-b:a', audioBitrate || '320k', '-id3v2_version', '3', '-write_id3v1', '1');
  } else if (fmt === 'm4a') {
    args.push(...buildFastAacArgs(ffmpegBin, audioBitrate || '320k', '48000'), '-movflags', '+faststart');
  } else if (fmt === 'wav') {
    args.push('-c:a', 'pcm_s16le');
  } else {
    args.push('-c:a', 'flac', '-compression_level', '5');
  }
  args.push(outputPath);

  const job = {
    id: jobId,
    isAudioOnly: true,
    status: 'running',
    progress: 0,
    speed: '-',
    fps: '-',
    outputPath,
    outputDir,
    fileSize: 0,
    lastFfmpegErrors: [],
    logs: [
      `[AUDIO MERGER] Menggabungkan ${validTracks.length} file audio (Mode: ${transitionMode}, Format: ${fmt.toUpperCase()})...`,
      `[TARGET] Output: ${outputPath}`,
    ],
    error: null,
    process: null,
  };
  jobs.set(jobId, job);

  const proc = spawn(ffmpegBin, args, { windowsHide: true });
  job.process = proc;
  let stderrBuf = '';

  proc.stderr.on('data', (chunk) => {
    stderrBuf += chunk.toString();
    const lines = stderrBuf.split(/[\r\n]+/);
    stderrBuf = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const timeMatch = trimmed.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (timeMatch) {
        const curSec = parseTimeToSeconds(timeMatch[0]);
        job.progress = Math.min(99, Math.max(1, Math.round((curSec / Math.max(0.5, estimatedOutDur)) * 99)));
        const speedMatch = trimmed.match(/speed=\s*([\d.]+x)/);
        if (speedMatch) job.speed = speedMatch[1];
      } else if (/error|cannot|failed|invalid|unable|no such|not found/i.test(trimmed)) {
        job.lastFfmpegErrors.push(trimmed);
        if (job.lastFfmpegErrors.length > 6) job.lastFfmpegErrors.shift();
      }
      if (!trimmed.startsWith('size=') || job.logs.length < 10 || job.progress % 15 === 0) {
        job.logs.push(`[FFMPEG] ${trimmed}`);
        if (job.logs.length > 150) job.logs.shift();
      }
    }
  });

  proc.on('close', (code) => {
    if (job.status === 'canceled') return;
    if (code === 0 && fs.existsSync(outputPath)) {
      const stats = fs.statSync(outputPath);
      const outCheck = probeMediaFile(outputPath);
      const outHasAudio = outCheck?.streams?.some((s) => s.codec_type === 'audio');
      if (outCheck && !outHasAudio) {
        job.status = 'error';
        job.error = 'Output merger tidak memiliki stream audio valid.';
        job.logs.push(`[ERROR] ${job.error}`);
        return;
      }
      job.status = 'completed';
      job.progress = 100;
      job.fileSize = stats.size;
      job.logs.push(`[COMPLETE] Merger audio selesai! Ukuran: ${(stats.size / (1024 * 1024)).toFixed(2)} MB`);
    } else {
      job.status = 'error';
      const primaryErr = pickPrimaryFfmpegError(job.lastFfmpegErrors);
      const detail = primaryErr ? ` Detail: ${primaryErr}` : '';
      job.error = `FFmpeg Audio Merger berhenti dengan kode ${code}.${detail}`;
      job.logs.push(`[ERROR] ${job.error}`);
    }
  });

  proc.on('error', (err) => {
    job.status = 'error';
    job.error = err.message;
    job.logs.push(`[ERROR] Gagal menjalankan FFmpeg Audio Merger: ${err.message}`);
  });

  return { success: true, jobId, outputPath };
}

function getJobStatus(jobId) {
  const job = jobs.get(jobId);
  if (!job) return { success: false, error: 'Job tidak ditemukan' };
  return {
    success: true,
    id: job.id,
    status: job.status,
    progress: job.progress,
    speed: job.speed,
    fps: job.fps,
    outputPath: job.outputPath,
    outputDir: job.outputDir,
    fileSize: job.fileSize,
    logs: job.logs,
    error: job.error,
  };
}

function cancelJob(jobId) {
  const job = jobs.get(jobId);
  if (!job) return { success: false, error: 'Job tidak ditemukan' };
  job.status = 'canceled';
  try {
    let killedAny = false;
    if (Array.isArray(job.childProcesses) && job.childProcesses.length > 0) {
      for (const cp of job.childProcesses) {
        try {
          cp.kill('SIGTERM');
          killedAny = true;
        } catch {}
      }
      job.childProcesses = [];
    }
    if (job.process) {
      job.process.kill('SIGTERM');
      killedAny = true;
    }
    if (!killedAny && typeof job._cleanup === 'function') {
      job._cleanup();
    }
  } catch {}
  job.logs.push('[CANCELED] Render dibatalkan oleh pengguna.');
  return { success: true };
}

function getJobOutputPath(jobId) {
  const job = jobs.get(jobId);
  if (!job || job.status !== 'completed' || !job.outputPath || !fs.existsSync(job.outputPath)) {
    return null;
  }
  return job.outputPath;
}

function getSystemSpecs() {
  const cpus = os.cpus() || [];
  const cpuModel = (cpus[0]?.model || 'Processor Tidak Terdeteksi').trim();
  const cpuCores = cpus.length || 1;
  const cpuSpeedMhz = cpus[0]?.speed || 0;

  const totalRamBytes = os.totalmem();
  const freeRamBytes = os.freemem();
  const totalRamGB = Number((totalRamBytes / (1024 ** 3)).toFixed(1));
  const freeRamGB = Number((freeRamBytes / (1024 ** 3)).toFixed(1));

  const platform = os.platform();
  const arch = os.arch();
  const osType = os.type();
  const osRelease = os.release();
  const is64Bit = arch === 'x64' || arch === 'arm64';

  // Free disk space check using Node statfsSync on user home / root
  let freeDiskGB = null;
  let totalDiskGB = null;
  try {
    if (typeof fs.statfsSync === 'function') {
      const stat = fs.statfsSync(os.homedir() || '/');
      const bsize = Number(stat.bsize || 4096);
      freeDiskGB = Number(((Number(stat.bavail || stat.bfree || 0) * bsize) / (1024 ** 3)).toFixed(1));
      totalDiskGB = Number(((Number(stat.blocks || 0) * bsize) / (1024 ** 3)).toFixed(1));
    }
  } catch {}

  // GPU Name detection
  let gpuName = 'Grafis Terintegrasi / Standar';
  let hasDiscreteOrHardwareGpu = false;
  try {
    if (platform === 'win32') {
      const gpuOut = execFileSync(
        'powershell',
        ['-NoProfile', '-Command', '(Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name) -join "; "'],
        { encoding: 'utf8', windowsHide: true, timeout: 2500 }
      ).trim();
      if (gpuOut) gpuName = gpuOut;
    } else if (platform === 'darwin') {
      const gpuOut = execFileSync('system_profiler', ['SPDisplaysDataType'], { encoding: 'utf8', timeout: 2500 });
      const chipMatch = gpuOut.match(/Chipset Model:\s*(.+)/i);
      if (chipMatch) gpuName = chipMatch[1].trim();
    } else {
      const gpuOut = execFileSync('sh', ['-c', 'lspci 2>/dev/null | grep -iE "vga|3d|display" | head -n 2'], {
        encoding: 'utf8',
        timeout: 1500,
      }).trim();
      if (gpuOut) {
        gpuName = gpuOut.split('\n').map((l) => l.replace(/^[^:]+:\s*/, '').trim()).join('; ');
      }
    }
  } catch {}

  // FFmpeg + Verified Working Hardware Encoder check (probes real GPU encode instead of static FFmpeg build flags)
  const ffmpegStatus = checkFfmpeg();
  const hwEncoders = [];
  const workingGpuEnc =
    ffmpegStatus.installed && ffmpegStatus.binaryPath
      ? detectWorkingHwEncoder(ffmpegStatus.binaryPath, false)
      : null;
  if (workingGpuEnc === 'h264_nvenc') hwEncoders.push('NVIDIA NVENC');
  else if (workingGpuEnc === 'h264_qsv') hwEncoders.push('Intel QuickSync');
  else if (workingGpuEnc === 'h264_amf') hwEncoders.push('AMD AMF');
  else if (workingGpuEnc === 'h264_videotoolbox') hwEncoders.push('Apple VideoToolbox');

  hasDiscreteOrHardwareGpu = Boolean(workingGpuEnc);

  const osLabel =
    platform === 'win32'
      ? `Windows (${osRelease}) · ${arch}`
      : platform === 'darwin'
      ? `macOS (${osRelease}) · ${arch}`
      : `${osType} (${osRelease}) · ${arch}`;

  const checks = [
    {
      id: 'os',
      label: 'Sistem Operasi (OS)',
      detected: osLabel,
      minimum: 'Windows 10/11 64-bit, macOS 12+, atau Linux 64-bit',
      recommended: 'Windows 11 64-bit / macOS Apple Silicon',
      memadai: is64Bit,
      critical: true,
      note: is64Bit ? 'Arsitektur 64-bit didukung penuh.' : 'Wajib sistem operasi 64-bit.',
    },
    {
      id: 'cpu',
      label: 'Prosesor (CPU)',
      detected: `${cpuModel} (${cpuCores} Thread${cpuSpeedMhz ? ` · ${(cpuSpeedMhz / 1000).toFixed(2)} GHz` : ''})`,
      minimum: 'Minimal 4 Core / Thread (Intel i3/i5 Gen 8+ atau Ryzen 3/5)',
      recommended: '6–8+ Core / Thread (Intel i5 Gen 10+ / Ryzen 5 3600+)',
      memadai: cpuCores >= 4,
      critical: true,
      note: cpuCores >= 8
        ? 'Sangat memadai untuk multitasking & re-encode cepat.'
        : cpuCores >= 4
        ? 'Memadai untuk render 1080p & Stream Copy.'
        : 'Jumlah core di bawah 4 thread; gunakan mode Stream Copy agar tetap ringan.',
    },
    {
      id: 'ram',
      label: 'Memori Sistem (RAM)',
      detected: `${totalRamGB} GB Total (Tersedia ${freeRamGB} GB)`,
      minimum: 'Minimal 8 GB RAM',
      recommended: '16 GB RAM atau lebih (wajib untuk render 4K)',
      memadai: totalRamGB >= 7.5,
      critical: true,
      note: totalRamGB >= 15.5
        ? 'Kapasitas RAM sangat lega untuk video panjang & mastering.'
        : totalRamGB >= 7.5
        ? 'Memadai untuk looping 1080p dan audio mastering.'
        : 'RAM kurang dari 8 GB; tutup browser/aplikasi lain saat merender.',
    },
    {
      id: 'disk',
      label: 'Penyimpanan Bebas (Disk)',
      detected: freeDiskGB !== null ? `${freeDiskGB} GB Bebas${totalDiskGB ? ` dari ${totalDiskGB} GB` : ''}` : 'Tidak dapat terbaca otomatis',
      minimum: 'Minimal 5 GB ruang kosong (untuk output MP4 1–3 jam)',
      recommended: '20 GB+ SSD NVMe (untuk cache & video 4K)',
      memadai: freeDiskGB === null ? true : freeDiskGB >= 5,
      critical: true,
      note:
        freeDiskGB === null
          ? 'Pastikan drive tujuan (misal D:\\) memiliki minimal 5 GB kosong.'
          : freeDiskGB >= 20
          ? 'Ruang penyimpanan sangat luas untuk video durasi berjam-jam.'
          : freeDiskGB >= 5
          ? 'Cukup untuk render MP4 standar.'
          : 'Ruang disk kurang dari 5 GB; bersihkan ruang penyimpanan terlebih dahulu.',
    },
    {
      id: 'ffmpeg',
      label: 'Engine FFmpeg Lokal',
      detected: ffmpegStatus.installed ? (ffmpegStatus.version || 'Terinstall di PATH') : 'Belum Terdeteksi',
      minimum: 'FFmpeg terinstall di komputer (wajib untuk render & metadata)',
      recommended: 'FFmpeg 6.0+ / 7.0+ Full Build',
      memadai: Boolean(ffmpegStatus.installed),
      critical: true,
      note: ffmpegStatus.installed
        ? 'Engine Direct Render & Smart Metadata siap digunakan.'
        : 'Install FFmpeg (Windows: winget install Gyan.FFmpeg) lalu restart aplikasi.',
    },
    {
      id: 'gpu',
      label: 'GPU / Akselerasi Hardware',
      detected: `${gpuName}${hwEncoders.length > 0 ? ` · Encoder: ${hwEncoders.join(', ')}` : ''}`,
      minimum: 'GPU Terintegrasi (Intel UHD / AMD Vega - cukup untuk Stream Copy)',
      recommended: 'NVIDIA GTX 1050+ / RTX (NVENC), Intel QuickSync, atau Apple Silicon',
      memadai: true, // Integrated GPU meets minimum requirement for Stream Copy & CPU libx264; discrete/hw encoder gets enhanced note
      isOptimalGpu: hasDiscreteOrHardwareGpu,
      critical: false,
      note: hwEncoders.length > 0
        ? `Akselerasi GPU aktif (${hwEncoders.join(', ')}) untuk render Re-Encode ultra-cepat!`
        : 'Menggunakan CPU Software / Stream Copy (tetap berjalan lancar pada 1080p).',
    },
    (() => {
      let hevcDetectedText = '';
      let hevcMemadai = false;
      let hevcNote = '';
      if (platform === 'win32') {
        let hasWinHevcExt = false;
        try {
          const psOut = execFileSync(
            'powershell',
            ['-NoProfile', '-Command', '(Get-AppxPackage -Name "*HEVCVideoExtension*" | Select-Object -First 1 -ExpandProperty Name)'],
            { encoding: 'utf8', windowsHide: true, timeout: 2000 }
          ).trim();
          hasWinHevcExt = Boolean(psOut);
        } catch {}
        const hasHwHevc = Boolean(
          ffmpegStatus.installed &&
          ffmpegStatus.binaryPath &&
          detectWorkingHwEncoder(ffmpegStatus.binaryPath, true)
        );
        hevcMemadai = hasWinHevcExt || hasHwHevc;
        if (hasWinHevcExt && hasHwHevc) {
          hevcDetectedText = 'Aktif Penuh (Windows HEVC Extension + GPU Hardware HEVC)';
          hevcNote = 'Dekode native H.265 aktif otomatis di Electron + Direct Stream siap sebagai cadangan instan.';
        } else if (hasWinHevcExt) {
          hevcDetectedText = 'Aktif (Windows HEVC Extension Terpasang)';
          hevcNote = 'Flag PlatformHEVCDecoderSupport aktif otomatis di paket desktop Loopizz Pro.';
        } else if (hasHwHevc) {
          hevcDetectedText = 'Aktif via Hardware GPU (Plus Direct Stream FFmpeg)';
          hevcNote = 'GPU mendukung HEVC. Jika browser tetap butuh dekoder OS, gunakan tombol Aktifkan HEVC Windows atau Direct Stream otomatis.';
        } else {
          hevcDetectedText = 'Windows HEVC Extension Belum Terpasang (Direct Stream FFmpeg Aktif)';
          hevcNote = 'Preview H.265 tetap langsung jalan tanpa konversi via FFmpeg Stream; pasang HEVC Extension Windows untuk dekode GPU native penuh.';
        }
      } else if (platform === 'darwin') {
        hevcMemadai = true;
        hevcDetectedText = 'Aktif Bawaan (Apple VideoToolbox HEVC)';
        hevcNote = 'macOS mendukung dekode & enkode native H.265 secara otomatis.';
      } else {
        hevcMemadai = true;
        hevcDetectedText = 'Mode Direct Stream FFmpeg (VAAPI / Direct Frame Reader)';
        hevcNote = 'Preview video H.265 diputar langsung tanpa konversi ke H.264.';
      }
      return {
        id: 'hevc_native',
        label: 'Dekode Native H.265 (HEVC)',
        detected: hevcDetectedText,
        minimum: 'Electron PlatformHEVCDecoderSupport + Direct FFmpeg Stream (otomatis di paket)',
        recommended: 'Windows HEVC Video Extensions + GPU GTX 1050+/RTX / Intel Gen 7+ / Apple Silicon',
        memadai: hevcMemadai,
        critical: false,
        note: hevcNote,
      };
    })(),
  ];

  const criticalChecks = checks.filter((c) => c.critical);
  const overallMemadai = criticalChecks.every((c) => c.memadai);

  return {
    success: true,
    checkedAt: new Date().toISOString(),
    overallMemadai,
    passedCount: checks.filter((c) => c.memadai).length,
    totalCount: checks.length,
    summaryMessage: overallMemadai
      ? 'Komputer Anda MEMADAI untuk menjalankan Loopizz Pro & merender video dengan lancar!'
      : 'Ada komponen yang belum memenuhi syarat minimum — periksa detail bertanda peringatan di bawah.',
    checks,
  };
}

async function installWindowsHevcExtension() {
  if (os.platform() !== 'win32') {
    return {
      success: false,
      error: 'Fitur ini hanya diperlukan untuk Windows 10/11 (macOS/Linux sudah ditangani otomatis).',
    };
  }
  try {
    // Try installing Microsoft HEVC Video Extensions via winget (free OEM / Store package)
    await new Promise((resolve, reject) => {
      const child = spawn(
        'winget',
        ['install', '--id', '9NMZLZ57R3T7', '--source', 'msstore', '--accept-package-agreements', '--accept-source-agreements'],
        { windowsHide: true }
      );
      let errText = '';
      child.stderr?.on('data', (d) => { errText += String(d); });
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) resolve(true);
        else reject(new Error(errText || `winget exit ${code}`));
      });
    });
    return {
      success: true,
      method: 'winget',
      message: 'HEVC Video Extensions berhasil dipasang! Restart Loopizz Pro agar dekode native Windows aktif.',
    };
  } catch {
    // Fallback: open Microsoft Store HEVC Extensions from Device Manufacturer directly
    try {
      spawn('cmd.exe', ['/c', 'start', '', 'ms-windows-store://pdp/?ProductId=9n4wgh0z6vhn'], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }).unref();
      return {
        success: true,
        method: 'msstore',
        message: 'Halaman Microsoft Store HEVC Video Extensions dibuka — klik Get/Install lalu restart Loopizz Pro.',
      };
    } catch (err) {
      return {
        success: false,
        error: err?.message || 'Gagal membuka installer HEVC Windows.',
      };
    }
  }
}

const LICENSE_SECRET_SALT = 'LPZ_STUDIO_AUTH_SALT_v2_2026';
const LICENSE_REGISTRY_PATH = path.join(os.homedir(), '.loopizz_license_registry.json');

function readLicenseRegistry() {
  try {
    if (fs.existsSync(LICENSE_REGISTRY_PATH)) {
      return JSON.parse(fs.readFileSync(LICENSE_REGISTRY_PATH, 'utf8') || '{}');
    }
  } catch {}
  return {};
}

function writeLicenseRegistry(reg) {
  try {
    fs.writeFileSync(LICENSE_REGISTRY_PATH, JSON.stringify(reg, null, 2), 'utf8');
  } catch {}
}

function generateLicenseKeyForHwid(buyerHwid, tier = 'pro') {
  const cleanHwid = String(buyerHwid || '').trim().toUpperCase();
  const safeTier = ['pro', 'studio', 'trial1h', 'trial6h', 'trial24h', 'trial3d', 'trial7d', 'trial30d'].includes(tier)
    ? tier
    : 'pro';
  const parts = cleanHwid.split('-');
  let signatureHash = 0;
  const payload = `${cleanHwid}:${safeTier}:${LICENSE_SECRET_SALT}`;
  for (let i = 0; i < payload.length; i++) {
    signatureHash = ((signatureHash << 5) - signatureHash) + payload.charCodeAt(i);
    signatureHash |= 0;
  }
  const sigCode = Math.abs(signatureHash % 0xffffff).toString(16).padStart(6, '0').toUpperCase();
  return `LPZ-${safeTier.toUpperCase()}-${parts[1] || '88AA'}-${parts[2] || '99BB'}-${sigCode}`;
}

function recordGeneratedLicenseForHwid(hwid, tier, licenseKey, buyerEmail = '') {
  const cleanHwid = String(hwid || '').trim().toUpperCase();
  const cleanKey = String(licenseKey || '').trim().toUpperCase();
  const cleanEmail = String(buyerEmail || '').trim();
  if (!cleanHwid || !cleanKey) return null;

  const reg = readLicenseRegistry();
  const existing = reg[cleanHwid] || {};
  const releasedKeys = Array.isArray(existing.releasedKeys)
    ? existing.releasedKeys.filter((k) => k !== cleanKey)
    : [];

  reg[cleanHwid] = {
    ...existing,
    email: cleanEmail || existing.email || '',
    lastGeneratedKey: cleanKey,
    lastGeneratedTier: tier,
    lastGeneratedAt: new Date().toISOString(),
    released: false,
    releasedKeys,
  };
  writeLicenseRegistry(reg);
  return reg[cleanHwid];
}

function listBuyerLicenses() {
  const reg = readLicenseRegistry();
  const buyers = [];
  for (const hwidKey of Object.keys(reg)) {
    const entry = reg[hwidKey];
    if (!entry || entry.released) continue;

    let licenseKey = '';
    let tier = '';
    let status = 'generated';
    let activatedAt = '';
    let expiresAt = '';

    if (entry.lifetimeActivated && entry.lifetimeKey) {
      licenseKey = entry.lifetimeKey;
      tier = entry.lifetimeTier || 'pro_single_hwid';
      status = 'active';
      activatedAt = entry.lifetimeActivatedAt || '';
    } else if (entry.trialKey) {
      licenseKey = entry.trialKey;
      tier = entry.trialTier || 'trial_6h';
      activatedAt = entry.trialActivatedAt || '';
      expiresAt = entry.trialExpiresAt || '';
      const expired = expiresAt ? Date.now() >= new Date(expiresAt).getTime() : false;
      status = expired ? 'expired' : 'active';
    } else if (entry.lastGeneratedKey) {
      licenseKey = entry.lastGeneratedKey;
      tier = entry.lastGeneratedTier || 'pro';
      status = 'issued';
      activatedAt = entry.lastGeneratedAt || '';
    }

    if (!licenseKey) continue;

    buyers.push({
      hwid: hwidKey,
      email: entry.email || '',
      licenseKey,
      tier,
      status,
      activatedAt,
      expiresAt,
      generatedAt: entry.lastGeneratedAt || activatedAt || '',
    });
  }

  buyers.sort((a, b) => {
    const da = new Date(b.activatedAt || b.generatedAt || 0).getTime();
    const db = new Date(a.activatedAt || a.generatedAt || 0).getTime();
    return da - db;
  });
  return buyers;
}

function releaseLicenseForHwid(hwid, licenseKey = '') {
  const cleanHwid = String(hwid || '').trim().toUpperCase();
  if (!cleanHwid) {
    return { success: false, message: 'HWID pembeli diperlukan untuk melepas lisensi.' };
  }
  const reg = readLicenseRegistry();
  const existing = reg[cleanHwid] || {};
  const revoked = new Set(Array.isArray(existing.releasedKeys) ? existing.releasedKeys : []);
  if (existing.lifetimeKey) revoked.add(existing.lifetimeKey);
  if (existing.trialKey) revoked.add(existing.trialKey);
  if (existing.lastGeneratedKey) revoked.add(existing.lastGeneratedKey);
  if (licenseKey && String(licenseKey).trim()) {
    revoked.add(String(licenseKey).trim().toUpperCase());
  }

  reg[cleanHwid] = {
    email: existing.email || '',
    released: true,
    releasedAt: new Date().toISOString(),
    releasedKeys: Array.from(revoked),
    lifetimeActivated: false,
    lifetimeKey: '',
    lifetimeTier: '',
    trialUsed: false,
    trialKey: '',
    trialTier: '',
    trialActivatedAt: '',
    trialExpiresAt: '',
    lastGeneratedKey: '',
    lastGeneratedTier: '',
  };
  writeLicenseRegistry(reg);
  return {
    success: true,
    message: `Lisensi untuk HWID ${cleanHwid} berhasil dilepas.`,
    buyers: listBuyerLicenses(),
  };
}

function getLicenseStateForHwid(hwid) {
  const cleanHwid = String(hwid || '').trim().toUpperCase();
  if (!cleanHwid) return { success: false, error: 'HWID diperlukan' };
  const reg = readLicenseRegistry();
  const entry = reg[cleanHwid];
  if (!entry) {
    return {
      success: true,
      hwid: cleanHwid,
      licenseKey: '',
      email: '',
      isActivated: false,
      tier: 'free_trial',
      isExpired: false,
      trialUsed: false,
      released: false,
    };
  }
  if (entry.released) {
    return {
      success: true,
      hwid: cleanHwid,
      licenseKey: '',
      email: entry.email || '',
      isActivated: false,
      tier: 'free_trial',
      isExpired: false,
      trialUsed: false,
      released: true,
      releasedAt: entry.releasedAt || null,
    };
  }
  if (entry.lifetimeActivated && entry.lifetimeKey) {
    return {
      success: true,
      hwid: cleanHwid,
      licenseKey: entry.lifetimeKey,
      email: entry.email || '',
      isActivated: true,
      tier: entry.lifetimeTier || 'pro_single_hwid',
      activatedAt: entry.lifetimeActivatedAt,
      isExpired: false,
      trialUsed: Boolean(entry.trialUsed),
      released: false,
    };
  }
  if (entry.trialUsed && entry.trialExpiresAt) {
    const expired = Date.now() >= new Date(entry.trialExpiresAt).getTime();
    return {
      success: true,
      hwid: cleanHwid,
      licenseKey: entry.trialKey || '',
      email: entry.email || '',
      isActivated: !expired,
      tier: entry.trialTier || 'trial_6h',
      activatedAt: entry.trialActivatedAt,
      expiresAt: entry.trialExpiresAt,
      isExpired: expired,
      trialUsed: true,
      released: false,
    };
  }
  return {
    success: true,
    hwid: cleanHwid,
    licenseKey: '',
    email: entry.email || '',
    isActivated: false,
    tier: 'free_trial',
    isExpired: false,
    trialUsed: Boolean(entry.trialUsed),
    released: false,
  };
}

function activateLicenseForHwid(hwid, licenseKey, buyerEmail = '') {
  const cleanHwid = String(hwid || '').trim().toUpperCase();
  const cleanKey = String(licenseKey || '').trim().toUpperCase();
  const cleanEmail = String(buyerEmail || '').trim();
  if (!cleanHwid || !cleanKey) {
    return { success: false, message: 'HWID dan Kunci Lisensi wajib diisi.' };
  }

  const expectedPro = generateLicenseKeyForHwid(cleanHwid, 'pro');
  const expectedStudio = generateLicenseKeyForHwid(cleanHwid, 'studio');
  const timedKeyMap = [
    { expected: generateLicenseKeyForHwid(cleanHwid, 'trial1h'), tier: 'trial_1h', durMs: 1 * 3600000, durLabel: '1 Jam', isShortTrial: true },
    { expected: generateLicenseKeyForHwid(cleanHwid, 'trial6h'), tier: 'trial_6h', durMs: 6 * 3600000, durLabel: '6 Jam', isShortTrial: true },
    { expected: generateLicenseKeyForHwid(cleanHwid, 'trial24h'), tier: 'trial_24h', durMs: 24 * 3600000, durLabel: '1 Hari (24 Jam)', isShortTrial: false },
    { expected: generateLicenseKeyForHwid(cleanHwid, 'trial3d'), tier: 'trial_3d', durMs: 3 * 24 * 3600000, durLabel: '3 Hari', isShortTrial: false },
    { expected: generateLicenseKeyForHwid(cleanHwid, 'trial7d'), tier: 'trial_7d', durMs: 7 * 24 * 3600000, durLabel: '1 Minggu (7 Hari)', isShortTrial: false },
    { expected: generateLicenseKeyForHwid(cleanHwid, 'trial30d'), tier: 'trial_30d', durMs: 30 * 24 * 3600000, durLabel: '1 Bulan (30 Hari)', isShortTrial: false },
  ];

  const reg = readLicenseRegistry();
  const entry = reg[cleanHwid] || {};
  const nowIso = new Date().toISOString();
  const releasedKeys = Array.isArray(entry.releasedKeys) ? entry.releasedKeys : [];

  if (releasedKeys.includes(cleanKey)) {
    return {
      success: false,
      message: 'Kunci lisensi ini telah dilepas/dinonaktifkan oleh penjual. Silakan hubungi penjual untuk mendapatkan kunci lisensi baru.',
    };
  }

  const finalEmail = cleanEmail || entry.email || '';

  if (cleanKey === expectedPro || cleanKey === expectedStudio) {
    const tier = cleanKey === expectedPro ? 'pro_single_hwid' : 'studio_lifetime';
    reg[cleanHwid] = {
      ...entry,
      email: finalEmail,
      released: false,
      lifetimeActivated: true,
      lifetimeKey: cleanKey,
      lifetimeTier: tier,
      lifetimeActivatedAt: nowIso,
    };
    writeLicenseRegistry(reg);
    return {
      success: true,
      message:
        tier === 'pro_single_hwid'
          ? 'Lisensi PRO LIFETIME (1 Komputer / HWID) berhasil diverifikasi dan aktif seumur hidup!'
          : 'Lisensi STUDIO ENTERPRISE LIFETIME berhasil diverifikasi untuk HWID ini!',
      licenseInfo: {
        hwid: cleanHwid,
        licenseKey: cleanKey,
        email: finalEmail,
        isActivated: true,
        tier,
        activatedAt: nowIso,
        isExpired: false,
        released: false,
        trialUsed: Boolean(entry.trialUsed),
      },
    };
  }

  const matchedTimed = timedKeyMap.find((item) => item.expected === cleanKey);
  if (matchedTimed) {
    const { tier, durMs, durLabel, isShortTrial } = matchedTimed;
    const usedTimedKeys = Array.isArray(entry.usedTimedKeys) ? entry.usedTimedKeys : [];

    if (entry.trialUsed) {
      const expired = !entry.trialExpiresAt || Date.now() >= new Date(entry.trialExpiresAt).getTime();
      if (!expired && entry.trialKey === cleanKey) {
        if (cleanEmail && cleanEmail !== entry.email) {
          reg[cleanHwid] = { ...entry, email: finalEmail };
          writeLicenseRegistry(reg);
        }
        return {
          success: true,
          message: `Lisensi Paket ${durLabel} sedang aktif pada perangkat ini.`,
          licenseInfo: {
            hwid: cleanHwid,
            licenseKey: cleanKey,
            email: finalEmail,
            isActivated: true,
            tier: entry.trialTier || tier,
            activatedAt: entry.trialActivatedAt,
            expiresAt: entry.trialExpiresAt,
            isExpired: false,
            released: false,
            trialUsed: true,
          },
        };
      }
      const sameExpiredKey = entry.trialKey === cleanKey || usedTimedKeys.includes(cleanKey);
      if (sameExpiredKey || isShortTrial) {
        return {
          success: false,
          message:
            'Masa paket uji coba/berjangka ini pada Hardware ID ini sudah pernah digunakan. Silakan masukkan Kunci Lisensi Baru / Lifetime dari penjual.',
        };
      }
    }

    const expiresAt = new Date(Date.now() + durMs).toISOString();
    const nextUsedTimedKeys = Array.from(new Set([...usedTimedKeys, ...(entry.trialKey ? [entry.trialKey] : []), cleanKey]));
    reg[cleanHwid] = {
      ...entry,
      email: finalEmail,
      released: false,
      trialUsed: true,
      trialKey: cleanKey,
      trialTier: tier,
      trialActivatedAt: nowIso,
      trialExpiresAt: expiresAt,
      usedTimedKeys: nextUsedTimedKeys,
    };
    writeLicenseRegistry(reg);
    return {
      success: true,
      message: `Lisensi Paket ${durLabel} aktif! Aplikasi dapat digunakan penuh selama ${durLabel}.`,
      licenseInfo: {
        hwid: cleanHwid,
        licenseKey: cleanKey,
        email: finalEmail,
        isActivated: true,
        tier,
        activatedAt: nowIso,
        expiresAt,
        isExpired: false,
        released: false,
        trialUsed: true,
      },
    };
  }

  if (
    cleanKey.startsWith('LPZ-PRO-') ||
    cleanKey.startsWith('LPZ-STUDIO-') ||
    cleanKey.startsWith('LPZ-TRIAL1H-') ||
    cleanKey.startsWith('LPZ-TRIAL6H-') ||
    cleanKey.startsWith('LPZ-TRIAL24H-') ||
    cleanKey.startsWith('LPZ-TRIAL3D-') ||
    cleanKey.startsWith('LPZ-TRIAL7D-') ||
    cleanKey.startsWith('LPZ-TRIAL30D-')
  ) {
    return {
      success: false,
      message: 'Gagal! Kunci lisensi ini tidak cocok dengan Hardware ID komputer ini (Lisensi terikat ke perangkat lain).',
    };
  }

  return {
    success: false,
    message: 'Format kunci lisensi tidak valid. Harap periksa kembali kunci dari penjual.',
  };
}

const API_VAULT_SALT = 'LPZ_HWID_API_VAULT_AES256_2026';
const API_VAULT_PATH = path.join(os.homedir(), '.loopizz_api_vault.json');

const DEFAULT_OPENROUTER_MODEL = 'google/gemini-3.1-flash-lite';
const DEPRECATED_OPENROUTER_MODELS = {
  'google/gemini-2.5-flash': DEFAULT_OPENROUTER_MODEL,
  'google/gemini-2.0-flash-001': DEFAULT_OPENROUTER_MODEL,
  'google/gemini-2.0-flash-exp:free': DEFAULT_OPENROUTER_MODEL,
  'google/gemini-2.0-flash-lite-001': 'google/gemini-2.5-flash-lite',
  'anthropic/claude-3.5-haiku': DEFAULT_OPENROUTER_MODEL,
  'meta-llama/llama-3.3-70b-instruct:free': 'meta-llama/llama-3.3-70b-instruct',
};

function normalizeVaultOpenRouterModel(model) {
  const raw = typeof model === 'string' ? model.trim() : '';
  if (!raw) return DEFAULT_OPENROUTER_MODEL;
  return DEPRECATED_OPENROUTER_MODELS[raw] || raw;
}

const DEFAULT_API_VAULT = {
  openRouterApiKey: '',
  openRouterModel: DEFAULT_OPENROUTER_MODEL,
  youtubeApiKey: '',
  customGeminiApiKey: '',
  groqApiKey: '',
  kieAiApiKey: '',
  youtubeCookie: '',
  ytOauthCreds: null,
};

function getMachineHardwareFingerprint() {
  try {
    const cpus = os.cpus() || [];
    const cpuModel = cpus[0]?.model || 'Generic-CPU';
    return `${os.platform()}|${os.arch()}|${os.hostname()}|${cpuModel}|${cpus.length}`;
  } catch {
    return 'Generic-Desktop-Machine';
  }
}

function deriveHwidVaultKey(hwid) {
  const cleanHwid = String(hwid || '').trim().toUpperCase();
  const fp = getMachineHardwareFingerprint();
  return crypto.scryptSync(`${cleanHwid}::${fp}`, API_VAULT_SALT, 32);
}

function readRawApiVaultFile() {
  try {
    if (fs.existsSync(API_VAULT_PATH)) {
      return JSON.parse(fs.readFileSync(API_VAULT_PATH, 'utf8') || '{}');
    }
  } catch {}
  return {};
}

function writeRawApiVaultFile(data) {
  try {
    fs.writeFileSync(API_VAULT_PATH, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
    try { fs.chmodSync(API_VAULT_PATH, 0o600); } catch {}
  } catch {}
}

function sanitizeVaultPayload(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  let cleanOauth = null;
  if (src.ytOauthCreds && typeof src.ytOauthCreds === 'object' && src.ytOauthCreds.clientId) {
    cleanOauth = {
      fileName: typeof src.ytOauthCreds.fileName === 'string' ? src.ytOauthCreds.fileName : undefined,
      sourceType: src.ytOauthCreds.sourceType === 'manual' ? 'manual' : 'json',
      projectId: String(src.ytOauthCreds.projectId || ''),
      clientId: String(src.ytOauthCreds.clientId || '').trim(),
      clientSecret: String(src.ytOauthCreds.clientSecret || '').trim(),
    };
  }
  return {
    openRouterApiKey: typeof src.openRouterApiKey === 'string' ? src.openRouterApiKey.trim() : '',
    openRouterModel: normalizeVaultOpenRouterModel(src.openRouterModel),
    youtubeApiKey: typeof src.youtubeApiKey === 'string' ? src.youtubeApiKey.trim() : '',
    customGeminiApiKey: typeof src.customGeminiApiKey === 'string' ? src.customGeminiApiKey.trim() : '',
    groqApiKey: typeof src.groqApiKey === 'string' ? src.groqApiKey.trim() : '',
    kieAiApiKey: typeof src.kieAiApiKey === 'string' ? src.kieAiApiKey.trim() : '',
    youtubeCookie: typeof src.youtubeCookie === 'string' ? src.youtubeCookie.trim() : '',
    ytOauthCreds: cleanOauth,
  };
}

function encryptVaultForHwid(hwid, vaultObj) {
  const key = deriveHwidVaultKey(hwid);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(sanitizeVaultPayload(vaultObj));
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    alg: 'aes-256-gcm',
    hwid: String(hwid || '').trim().toUpperCase(),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
    updatedAt: new Date().toISOString(),
  };
}

function decryptVaultForHwid(hwid, record) {
  if (!record || !record.iv || !record.authTag || !record.ciphertext) return null;
  try {
    const key = deriveHwidVaultKey(hwid);
    const iv = Buffer.from(record.iv, 'base64');
    const authTag = Buffer.from(record.authTag, 'base64');
    const ciphertext = Buffer.from(record.ciphertext, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return sanitizeVaultPayload(JSON.parse(decrypted));
  } catch {
    return null;
  }
}

function getHwidApiVault(hwid) {
  const cleanHwid = String(hwid || '').trim().toUpperCase();
  if (!cleanHwid) {
    return { success: false, error: 'HWID diperlukan', vault: { ...DEFAULT_API_VAULT }, bound: false };
  }
  const all = readRawApiVaultFile();
  const record = all[cleanHwid];
  if (!record) {
    return {
      success: true,
      hwid: cleanHwid,
      bound: false,
      encryption: 'AES-256-GCM (HWID-Locked)',
      vault: { ...DEFAULT_API_VAULT },
      updatedAt: null,
    };
  }
  const decrypted = decryptVaultForHwid(cleanHwid, record);
  if (!decrypted) {
    return {
      success: false,
      hwid: cleanHwid,
      bound: false,
      error: 'Vault API Key gagal didekripsi (Hardware ID / perangkat tidak cocok).',
      vault: { ...DEFAULT_API_VAULT },
    };
  }
  return {
    success: true,
    hwid: cleanHwid,
    bound: true,
    encryption: 'AES-256-GCM (HWID-Locked)',
    vault: decrypted,
    updatedAt: record.updatedAt || null,
  };
}

function saveHwidApiVault(hwid, partialUpdates = {}) {
  const cleanHwid = String(hwid || '').trim().toUpperCase();
  if (!cleanHwid) {
    return { success: false, error: 'HWID diperlukan untuk menanam API Key.' };
  }
  const all = readRawApiVaultFile();
  const existingRecord = all[cleanHwid];
  const existingDecrypted = existingRecord ? decryptVaultForHwid(cleanHwid, existingRecord) : null;
  const base = existingDecrypted || { ...DEFAULT_API_VAULT };

  const updates = partialUpdates && typeof partialUpdates === 'object' ? partialUpdates : {};
  const merged = sanitizeVaultPayload({
    openRouterApiKey: updates.openRouterApiKey !== undefined ? updates.openRouterApiKey : base.openRouterApiKey,
    openRouterModel: updates.openRouterModel !== undefined ? updates.openRouterModel : base.openRouterModel,
    youtubeApiKey: updates.youtubeApiKey !== undefined ? updates.youtubeApiKey : base.youtubeApiKey,
    customGeminiApiKey: updates.customGeminiApiKey !== undefined ? updates.customGeminiApiKey : base.customGeminiApiKey,
    groqApiKey: updates.groqApiKey !== undefined ? updates.groqApiKey : base.groqApiKey,
    kieAiApiKey: updates.kieAiApiKey !== undefined ? updates.kieAiApiKey : base.kieAiApiKey,
    youtubeCookie: updates.youtubeCookie !== undefined ? updates.youtubeCookie : base.youtubeCookie,
    ytOauthCreds: updates.ytOauthCreds !== undefined ? updates.ytOauthCreds : base.ytOauthCreds,
  });

  const encryptedRecord = encryptVaultForHwid(cleanHwid, merged);
  all[cleanHwid] = encryptedRecord;
  writeRawApiVaultFile(all);

  return {
    success: true,
    hwid: cleanHwid,
    bound: true,
    encryption: 'AES-256-GCM (HWID-Locked)',
    vault: merged,
    updatedAt: encryptedRecord.updatedAt,
  };
}

function getActiveVaultKeys(preferredHwid = '') {
  const clean = String(preferredHwid || '').trim().toUpperCase();
  const all = readRawApiVaultFile();
  if (clean && all[clean]) {
    const dec = decryptVaultForHwid(clean, all[clean]);
    if (dec) return dec;
  }
  // If preferredHwid not specified, find any entry decryptable by this exact physical machine
  for (const hwidKey of Object.keys(all)) {
    const dec = decryptVaultForHwid(hwidKey, all[hwidKey]);
    if (dec) return dec;
  }
  return { ...DEFAULT_API_VAULT };
}

const LOOPIZZ_TEMP_DIR_NAMES = new Set([
  'loopizz_stage',
  'loopizz_meta_audio',
  'loopizz_clean_audio',
  'loopizz_overstem',
  'loopizz-yt-staging',
  'loopizz_songmaker',
  'loopizz_mastered',
  'loopizz_temp',
  'loopizz-overstem-outputs',
]);

function isLoopizzTempEntryName(name) {
  const lower = String(name || '').toLowerCase();
  if (!lower) return false;
  if (LOOPIZZ_TEMP_DIR_NAMES.has(lower)) return true;
  if (lower.startsWith('loopizz_') || lower.startsWith('loopizz-') || lower.startsWith('lpz_')) {
    return true;
  }
  return false;
}

function measurePathRecursive(targetPath) {
  let bytes = 0;
  let files = 0;
  let dirs = 0;
  try {
    const stat = fs.lstatSync(targetPath);
    if (stat.isSymbolicLink()) return { bytes: 0, files: 0, dirs: 0 };
    if (stat.isFile()) {
      return { bytes: stat.size || 0, files: 1, dirs: 0 };
    }
    if (stat.isDirectory()) {
      dirs += 1;
      const entries = fs.readdirSync(targetPath);
      for (const entry of entries) {
        const sub = measurePathRecursive(path.join(targetPath, entry));
        bytes += sub.bytes;
        files += sub.files;
        dirs += sub.dirs;
      }
    }
  } catch {}
  return { bytes, files, dirs };
}

function inspectLoopizzTempFiles() {
  const tmpRoot = path.resolve(os.tmpdir());
  const rootPrefix = tmpRoot.endsWith(path.sep) ? tmpRoot : `${tmpRoot}${path.sep}`;
  let totalBytes = 0;
  let totalFiles = 0;
  let totalDirs = 0;
  const breakdown = [];

  try {
    const entries = fs.readdirSync(tmpRoot);
    for (const name of entries) {
      if (!isLoopizzTempEntryName(name)) continue;
      const fullPath = path.resolve(tmpRoot, name);
      if (!fullPath.startsWith(rootPrefix)) continue;
      const stats = measurePathRecursive(fullPath);
      totalBytes += stats.bytes;
      totalFiles += stats.files;
      totalDirs += stats.dirs;
      if (stats.files > 0 || stats.dirs > 0) {
        breakdown.push({
          name,
          bytes: stats.bytes,
          files: stats.files,
          dirs: stats.dirs,
        });
      }
    }
  } catch (err) {
    return {
      success: false,
      tempDir: tmpRoot,
      totalBytes: 0,
      totalFiles: 0,
      totalDirs: 0,
      breakdown: [],
      error: err?.message || 'Gagal membaca folder Temp sistem.',
    };
  }

  breakdown.sort((a, b) => b.bytes - a.bytes);
  return {
    success: true,
    tempDir: tmpRoot,
    totalBytes,
    totalFiles,
    totalDirs,
    breakdown,
  };
}

function removeEntrySafely(targetPath, rootPrefix) {
  let freedBytes = 0;
  let deletedFiles = 0;
  let deletedDirs = 0;
  let skippedCount = 0;

  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(rootPrefix)) {
    return { freedBytes, deletedFiles, deletedDirs, skippedCount };
  }

  let stat;
  try {
    stat = fs.lstatSync(resolved);
  } catch {
    return { freedBytes, deletedFiles, deletedDirs, skippedCount };
  }

  if (stat.isSymbolicLink()) return { freedBytes, deletedFiles, deletedDirs, skippedCount };

  if (stat.isFile()) {
    try {
      const sz = stat.size || 0;
      fs.unlinkSync(resolved);
      freedBytes += sz;
      deletedFiles += 1;
    } catch {
      skippedCount += 1;
    }
    return { freedBytes, deletedFiles, deletedDirs, skippedCount };
  }

  if (stat.isDirectory()) {
    let entries = [];
    try {
      entries = fs.readdirSync(resolved);
    } catch {
      skippedCount += 1;
      return { freedBytes, deletedFiles, deletedDirs, skippedCount };
    }

    for (const child of entries) {
      const res = removeEntrySafely(path.join(resolved, child), rootPrefix);
      freedBytes += res.freedBytes;
      deletedFiles += res.deletedFiles;
      deletedDirs += res.deletedDirs;
      skippedCount += res.skippedCount;
    }

    try {
      const remaining = fs.readdirSync(resolved);
      if (remaining.length === 0) {
        fs.rmdirSync(resolved);
        deletedDirs += 1;
      }
    } catch {
      skippedCount += 1;
    }
  }

  return { freedBytes, deletedFiles, deletedDirs, skippedCount };
}

function cleanupLoopizzTempFiles() {
  const tmpRoot = path.resolve(os.tmpdir());
  const rootPrefix = tmpRoot.endsWith(path.sep) ? tmpRoot : `${tmpRoot}${path.sep}`;
  let freedBytes = 0;
  let deletedFiles = 0;
  let deletedDirs = 0;
  let skippedCount = 0;

  try {
    const entries = fs.readdirSync(tmpRoot);
    for (const name of entries) {
      if (!isLoopizzTempEntryName(name)) continue;
      const fullPath = path.resolve(tmpRoot, name);
      if (!fullPath.startsWith(rootPrefix)) continue;
      const res = removeEntrySafely(fullPath, rootPrefix);
      freedBytes += res.freedBytes;
      deletedFiles += res.deletedFiles;
      deletedDirs += res.deletedDirs;
      skippedCount += res.skippedCount;
    }
    try {
      injectedAudioMap.clear();
    } catch {}
  } catch (err) {
    return {
      success: false,
      tempDir: tmpRoot,
      freedBytes,
      deletedFiles,
      deletedDirs,
      skippedCount,
      error: err?.message || 'Gagal membersihkan folder Temp.',
    };
  }

  const after = inspectLoopizzTempFiles();
  return {
    success: true,
    tempDir: tmpRoot,
    freedBytes,
    deletedFiles,
    deletedDirs,
    skippedCount,
    remainingBytes: after.totalBytes || 0,
    remainingFiles: after.totalFiles || 0,
  };
}

function setLocalServerPort(port) {
  const num = Number(port);
  if (Number.isInteger(num) && num > 0 && num < 65536) {
    localServerPort = num;
  }
}

function guessVideoMimeType(fileName) {
  const ext = path.extname(String(fileName || '')).toLowerCase();
  if (ext === '.mp4' || ext === '.m4v') return 'video/mp4';
  if (ext === '.mov') return 'video/quicktime';
  if (ext === '.mkv') return 'video/x-matroska';
  if (ext === '.webm') return 'video/webm';
  if (ext === '.avi') return 'video/x-msvideo';
  if (ext === '.ts' || ext === '.m2ts') return 'video/mp2t';
  if (ext === '.flv') return 'video/x-flv';
  return 'application/octet-stream';
}

function cleanupStaleVirtualBridges() {
  const now = Date.now();
  for (const [id, b] of virtualMediaBridges.entries()) {
    if (now - b.lastAccessAt > 2 * 60 * 60 * 1000) {
      unregisterVirtualMediaBridge(id);
    }
  }
}

function registerVirtualMediaBridge(fileName, fileSize) {
  cleanupStaleVirtualBridges();
  const safeSize = Number(fileSize);
  if (!Number.isFinite(safeSize) || safeSize <= 0) {
    return { success: false, error: 'Ukuran file tidak valid.' };
  }
  const cleanName = path.basename(String(fileName || 'video.mp4')).replace(/[^a-zA-Z0-9._-]/g, '_') || 'video.mp4';
  const bridgeId = `vb_${crypto.randomBytes(6).toString('hex')}`;
  const blockSize = 1024 * 1024; // 1 MB on-demand blocks
  virtualMediaBridges.set(bridgeId, {
    bridgeId,
    fileName: cleanName,
    fileSize: Math.floor(safeSize),
    mimeType: guessVideoMimeType(cleanName),
    blockSize,
    createdAt: Date.now(),
    lastAccessAt: Date.now(),
    blocks: new Map(),
    blockOrder: [],
    inflight: new Map(),
    pendingPulls: new Map(),
    pullWaiters: [],
  });
  return {
    success: true,
    bridgeId,
    virtualPath: `virtual://${bridgeId}`,
  };
}

function unregisterVirtualMediaBridge(bridgeId) {
  const safeId = String(bridgeId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const bridge = virtualMediaBridges.get(safeId);
  if (!bridge) return { success: true };
  bridge.closed = true;
  for (const w of bridge.pullWaiters) {
    try { w([]); } catch {}
  }
  bridge.pullWaiters = [];
  for (const entry of bridge.inflight.values()) {
    try { clearTimeout(entry.timer); } catch {}
    try { entry.reject(new Error('Virtual media bridge closed')); } catch {}
  }
  bridge.inflight.clear();
  bridge.pendingPulls.clear();
  bridge.blocks.clear();
  bridge.blockOrder = [];
  virtualMediaBridges.delete(safeId);
  return { success: true };
}

function flushVirtualPullWaiters(bridge) {
  if (!bridge || bridge.closed || bridge.pendingPulls.size === 0 || bridge.pullWaiters.length === 0) {
    return;
  }
  const tasks = [];
  for (const [bIdx, task] of bridge.pendingPulls.entries()) {
    tasks.push(task);
    bridge.pendingPulls.delete(bIdx);
    if (tasks.length >= 6) break;
  }
  if (tasks.length === 0) return;
  const waiter = bridge.pullWaiters.shift();
  if (waiter) {
    try { waiter(tasks); } catch {}
  }
}

function storeVirtualBridgeBlock(bridge, blockIndex, buf) {
  const MAX_CACHED_BLOCKS = 64; // max 64 MB per active video
  if (!bridge.blocks.has(blockIndex)) {
    bridge.blockOrder.push(blockIndex);
  }
  bridge.blocks.set(blockIndex, buf);
  while (bridge.blockOrder.length > MAX_CACHED_BLOCKS) {
    const oldest = bridge.blockOrder.shift();
    if (oldest !== undefined && oldest !== blockIndex) {
      bridge.blocks.delete(oldest);
    }
  }
}

function requestVirtualBridgeBlock(bridge, blockIndex, prefetchNext = false) {
  if (!bridge || bridge.closed) {
    return Promise.reject(new Error('Virtual media bridge closed'));
  }
  bridge.lastAccessAt = Date.now();
  const cached = bridge.blocks.get(blockIndex);
  if (cached) {
    if (prefetchNext) {
      const nextStart = (blockIndex + 1) * bridge.blockSize;
      if (nextStart < bridge.fileSize && !bridge.blocks.has(blockIndex + 1) && !bridge.inflight.has(blockIndex + 1)) {
        void requestVirtualBridgeBlock(bridge, blockIndex + 1, false).catch(() => {});
      }
    }
    return Promise.resolve(cached);
  }

  const existing = bridge.inflight.get(blockIndex);
  if (existing) {
    return existing.promise;
  }

  const start = blockIndex * bridge.blockSize;
  const end = Math.min(bridge.fileSize, start + bridge.blockSize);
  if (start >= bridge.fileSize) {
    return Promise.resolve(Buffer.alloc(0));
  }

  let resolveFn;
  let rejectFn;
  const promise = new Promise((resolve, reject) => {
    resolveFn = resolve;
    rejectFn = reject;
  });

  const timer = setTimeout(() => {
    const cur = bridge.inflight.get(blockIndex);
    if (cur) {
      bridge.inflight.delete(blockIndex);
      bridge.pendingPulls.delete(blockIndex);
      cur.reject(new Error(`Timeout membaca blok ${blockIndex} dari browser.`));
    }
  }, 25000);

  bridge.inflight.set(blockIndex, {
    blockIndex,
    start,
    end,
    promise,
    resolve: resolveFn,
    reject: rejectFn,
    timer,
  });
  bridge.pendingPulls.set(blockIndex, { blockIndex, start, end });
  flushVirtualPullWaiters(bridge);

  if (prefetchNext) {
    const nextStart = (blockIndex + 1) * bridge.blockSize;
    if (nextStart < bridge.fileSize && !bridge.blocks.has(blockIndex + 1) && !bridge.inflight.has(blockIndex + 1)) {
      void requestVirtualBridgeBlock(bridge, blockIndex + 1, false).catch(() => {});
    }
  }

  return promise;
}

function handleVirtualMediaPull(req, res, bridgeId) {
  const safeId = String(bridgeId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const bridge = virtualMediaBridges.get(safeId);
  if (!bridge || bridge.closed) {
    return res.status(404).json({ success: false, closed: true, error: 'Bridge tidak ditemukan.' });
  }
  bridge.lastAccessAt = Date.now();

  if (bridge.pendingPulls.size > 0) {
    const tasks = [];
    for (const [bIdx, task] of bridge.pendingPulls.entries()) {
      tasks.push(task);
      bridge.pendingPulls.delete(bIdx);
      if (tasks.length >= 6) break;
    }
    return res.json({ success: true, tasks });
  }

  let finished = false;
  const respondOnce = (tasks) => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    req.removeListener('close', onClose);
    if (!res.headersSent) {
      res.json({ success: true, tasks: tasks || [] });
    }
  };

  const waiter = (tasks) => respondOnce(tasks);
  bridge.pullWaiters.push(waiter);

  const timer = setTimeout(() => {
    const idx = bridge.pullWaiters.indexOf(waiter);
    if (idx !== -1) bridge.pullWaiters.splice(idx, 1);
    respondOnce([]);
  }, 15000);

  const onClose = () => {
    const idx = bridge.pullWaiters.indexOf(waiter);
    if (idx !== -1) bridge.pullWaiters.splice(idx, 1);
    finished = true;
    clearTimeout(timer);
  };
  req.once('close', onClose);
}

function handleVirtualMediaPush(req, res, bridgeId, blockIndexParam) {
  const safeId = String(bridgeId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const bridge = virtualMediaBridges.get(safeId);
  if (!bridge || bridge.closed) {
    return res.status(404).json({ success: false, error: 'Bridge tidak ditemukan.' });
  }
  const blockIndex = Number(blockIndexParam);
  if (!Number.isInteger(blockIndex) || blockIndex < 0) {
    return res.status(400).json({ success: false, error: 'Index blok tidak valid.' });
  }

  const chunks = [];
  let errored = false;
  req.on('data', (chunk) => chunks.push(chunk));
  req.on('error', (err) => {
    if (errored) return;
    errored = true;
    const entry = bridge.inflight.get(blockIndex);
    if (entry) {
      clearTimeout(entry.timer);
      bridge.inflight.delete(blockIndex);
      entry.reject(err);
    }
    if (!res.headersSent) res.status(500).json({ success: false, error: err?.message || 'Push error' });
  });
  req.on('end', () => {
    if (errored) return;
    const buf = Buffer.concat(chunks);
    bridge.lastAccessAt = Date.now();
    storeVirtualBridgeBlock(bridge, blockIndex, buf);
    const entry = bridge.inflight.get(blockIndex);
    if (entry) {
      clearTimeout(entry.timer);
      bridge.inflight.delete(blockIndex);
      entry.resolve(buf);
    }
    if (!res.headersSent) {
      res.json({ success: true, blockIndex, bytes: buf.length });
    }
  });
}

async function serveVirtualMediaStream(req, res, bridgeId) {
  const safeId = String(bridgeId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const bridge = virtualMediaBridges.get(safeId);
  if (!bridge || bridge.closed) {
    return res.status(404).end();
  }
  bridge.lastAccessAt = Date.now();
  const total = bridge.fileSize;

  let start = 0;
  let end = total - 1;
  let isPartial = false;
  const rangeHeader = req.headers.range;

  if (rangeHeader) {
    const match = String(rangeHeader).match(/bytes=(\d*)-(\d*)/i);
    if (!match) {
      res.setHeader('Content-Range', `bytes */${total}`);
      return res.status(416).end();
    }
    if (match[1] === '' && match[2] !== '') {
      const suffix = parseInt(match[2], 10);
      start = Math.max(0, total - suffix);
      end = total - 1;
    } else {
      start = match[1] ? parseInt(match[1], 10) : 0;
      end = match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) {
      res.setHeader('Content-Range', `bytes */${total}`);
      return res.status(416).end();
    }
    isPartial = true;
  }

  const chunkLength = end - start + 1;
  res.status(isPartial ? 206 : 200);
  res.setHeader('Content-Type', bridge.mimeType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Length', String(chunkLength));
  res.setHeader('Cache-Control', 'no-store');
  if (isPartial) {
    res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
  }
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  if (req.method === 'HEAD') {
    return res.end();
  }

  let closed = false;
  const markClosed = () => {
    closed = true;
  };
  req.once('close', markClosed);
  res.once('close', markClosed);

  try {
    let cursor = start;
    while (cursor <= end && !closed && !res.destroyed) {
      const blockIndex = Math.floor(cursor / bridge.blockSize);
      const shouldPrefetch = cursor > start && blockIndex >= 1;
      const blockBuf = await requestVirtualBridgeBlock(bridge, blockIndex, shouldPrefetch);
      if (closed || res.destroyed) break;
      if (!blockBuf || blockBuf.length === 0) break;

      const offsetInBlock = cursor - blockIndex * bridge.blockSize;
      const available = blockBuf.length - offsetInBlock;
      if (available <= 0) break;

      const toWrite = Math.min(available, end - cursor + 1);
      const slice = blockBuf.subarray(offsetInBlock, offsetInBlock + toWrite);
      const canContinue = res.write(slice);
      cursor += toWrite;

      if (!canContinue && cursor <= end && !closed && !res.destroyed) {
        await new Promise((resolve) => {
          const onDone = () => {
            res.removeListener('drain', onDone);
            res.removeListener('close', onDone);
            resolve();
          };
          res.once('drain', onDone);
          res.once('close', onDone);
        });
      }
    }
  } catch {}
  if (!res.writableEnded) {
    try { res.end(); } catch {}
  }
}

function getVirtualMediaHttpUrl(bridge) {
  return `http://127.0.0.1:${localServerPort}/api/ffmpeg/virtual-media/stream/${bridge.bridgeId}/${encodeURIComponent(bridge.fileName)}`;
}

async function probeVideoViaFfmpegStderrAsync(inputArg) {
  const ffmpegBin = resolveFfmpegBinary();
  if (!ffmpegBin || !inputArg) return null;
  let infoText = '';
  try {
    await runProcessAsync(
      ffmpegBin,
      ['-hide_banner', '-analyzeduration', '2000000', '-probesize', '5000000', '-i', inputArg],
      10000
    );
  } catch (err) {
    infoText = String(err?.stderr || err?.message || '');
  }
  if (!infoText) return null;

  let duration = 0;
  const durMatch = infoText.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/i);
  if (durMatch) {
    const secs = parseInt(durMatch[1], 10) * 3600 + parseInt(durMatch[2], 10) * 60 + parseFloat(durMatch[3]);
    if (Number.isFinite(secs) && secs > 0) duration = secs;
  }

  let codecName = '';
  let pixFmt = '';
  let width = 0;
  let height = 0;
  const vMatch = infoText.match(/Stream\s+#\d+:\d+[^:]*:\s*Video:\s*([a-zA-Z0-9_]+)(?:\s*\([^)]*\))?,\s*([^,(]+).*?,\s*(\d{2,5})x(\d{2,5})/i);
  if (vMatch) {
    codecName = vMatch[1].toLowerCase();
    pixFmt = vMatch[2].trim().toLowerCase();
    width = parseInt(vMatch[3], 10) || 0;
    height = parseInt(vMatch[4], 10) || 0;
  }

  const aMatch = infoText.match(/Stream\s+#\d+:\d+[^:]*:\s*Audio:\s*([a-zA-Z0-9_]+)/i);
  if (!codecName && !width && !duration) return null;
  return {
    codecName,
    pixFmt,
    width,
    height,
    duration,
    hasAudio: Boolean(aMatch),
    audioCodec: aMatch ? aMatch[1].toLowerCase() : '',
  };
}

function runProcessAsync(bin, args, timeoutMs = 180000) {
  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    const child = spawn(bin, args, { windowsHide: true });
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill('SIGKILL'); } catch {}
      reject(new Error('Proses preview proxy FFmpeg melewati batas waktu.'));
    }, timeoutMs);

    child.stdout?.on('data', (chunk) => {
      if (stdout.length < 65536) stdout += String(chunk);
    });
    child.stderr?.on('data', (chunk) => {
      if (stderr.length < 65536) stderr += String(chunk);
    });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else {
        const error = new Error((stderr || `FFmpeg exited with code ${code}`).trim().slice(0, 500));
        error.stderr = stderr;
        reject(error);
      }
    });
  });
}

async function probeVideoForPreview(inputArg) {
  const ffprobeBin = resolveFfprobeBinary();
  if (ffprobeBin) {
    try {
      const { stdout } = await runProcessAsync(
        ffprobeBin,
        [
          '-v', 'quiet',
          '-analyzeduration', '2000000',
          '-probesize', '5000000',
          '-print_format', 'json',
          '-show_streams',
          '-show_format',
          inputArg,
        ],
        10000
      );
      const parsed = JSON.parse(stdout || '{}');
      const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
      const videoStream =
        streams.find((s) => s.codec_type === 'video' && (!s.disposition || !s.disposition.attached_pic)) ||
        streams.find((s) => s.codec_type === 'video') ||
        null;
      const audioStream = streams.find((s) => s.codec_type === 'audio') || null;
      const durationNum =
        Number(videoStream?.duration) ||
        Number(parsed?.format?.duration) ||
        0;
      const result = {
        codecName: String(videoStream?.codec_name || '').toLowerCase(),
        pixFmt: String(videoStream?.pix_fmt || '').toLowerCase(),
        width: Number(videoStream?.width) || 0,
        height: Number(videoStream?.height) || 0,
        duration: Number.isFinite(durationNum) && durationNum > 0 ? durationNum : 0,
        hasAudio: Boolean(audioStream),
        audioCodec: String(audioStream?.codec_name || '').toLowerCase(),
      };
      if (result.codecName || result.width > 0 || result.duration > 0) {
        return result;
      }
    } catch {}
  }

  // Non-blocking async fallback to ffmpeg stderr probe (never blocks Express event loop)
  try {
    const fallback = await probeVideoViaFfmpegStderrAsync(inputArg);
    if (fallback) return fallback;
  } catch {}

  return { codecName: '', pixFmt: '', width: 0, height: 0, duration: 0, hasAudio: false, audioCodec: '' };
}

function safeMoveFile(srcPath, destPath) {
  try {
    if (fs.existsSync(destPath)) {
      try { fs.unlinkSync(destPath); } catch {}
    }
    fs.renameSync(srcPath, destPath);
  } catch {
    fs.copyFileSync(srcPath, destPath);
    try { fs.unlinkSync(srcPath); } catch {}
  }
}

function registerDirectPreviewSource(sourcePath, probe, bridge = null) {
  let statSize = bridge ? bridge.fileSize : 0;
  let statMtime = bridge ? bridge.createdAt : 0;
  if (!bridge) {
    try {
      const st = fs.statSync(sourcePath);
      statSize = st.size || 0;
      statMtime = st.mtimeMs || 0;
    } catch {}
  }
  const cacheKey = `${sourcePath}|${statSize}|${statMtime}|direct`;
  const previewId = `dx_${crypto.createHash('md5').update(cacheKey).digest('hex').slice(0, 14)}`;
  directPreviewSources.set(previewId, {
    filePath: sourcePath,
    bridgeId: bridge ? bridge.bridgeId : null,
    isVirtual: Boolean(bridge),
    duration: probe.duration || 0,
    width: probe.width || 0,
    height: probe.height || 0,
    codecName: probe.codecName || 'hevc',
    pixFmt: probe.pixFmt || '',
    hasAudio: Boolean(probe.hasAudio),
    audioCodec: probe.audioCodec || '',
  });
  return previewId;
}

function getDirectPreviewSource(previewId) {
  const safeId = String(previewId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) return null;
  const entry = directPreviewSources.get(safeId);
  if (!entry) return null;
  if (entry.isVirtual && entry.bridgeId) {
    const bridge = virtualMediaBridges.get(entry.bridgeId);
    if (!bridge || bridge.closed) return null;
    return {
      ...entry,
      filePath: getVirtualMediaHttpUrl(bridge),
    };
  }
  if (!entry.filePath || !fs.existsSync(entry.filePath)) return null;
  return entry;
}

async function ensureVideoPreviewProxy(options = {}) {
  const rawPath = String(options.filePath || '').trim();
  const originalName = String(options.originalName || '').trim();
  const forceTranscode = Boolean(options.forceTranscode);

  if (!rawPath) {
    return { success: false, error: 'Path file video tidak tersedia.' };
  }

  let inputArg = '';
  let virtualBridge = null;
  if (rawPath.startsWith('virtual://')) {
    const bridgeId = rawPath.slice('virtual://'.length).replace(/[^a-zA-Z0-9_-]/g, '');
    virtualBridge = virtualMediaBridges.get(bridgeId) || null;
    if (!virtualBridge || virtualBridge.closed) {
      return { success: false, error: 'Sesi virtual video sudah ditutup.' };
    }
    inputArg = getVirtualMediaHttpUrl(virtualBridge);
  } else {
    const resolvedPath = path.resolve(rawPath);
    try {
      const stat = fs.statSync(resolvedPath);
      if (!stat.isFile()) {
        return { success: false, error: 'File video tidak ditemukan.' };
      }
    } catch {
      return { success: false, error: 'File video tidak ditemukan di disk.' };
    }
    inputArg = resolvedPath;
  }

  const probe = await probeVideoForPreview(inputArg);
  const ext = path.extname((virtualBridge ? virtualBridge.fileName : inputArg) || originalName).toLowerCase();
  const isBrowserCodec = ['h264', 'vp8', 'vp9', 'av1'].includes(probe.codecName);
  const isUnsupportedPixFmt = /(10le|10be|12le|12be|p010|yuv422|yuv444|gbrp|rgb|bgr)/i.test(probe.pixFmt || '');
  const isNonBrowserContainer = ['.mkv', '.avi', '.flv', '.ts', '.m2ts', '.wmv', '.hevc', '.h265', '.mxf'].includes(ext);

  const needsDirectStream =
    forceTranscode ||
    (probe.codecName && !isBrowserCodec) ||
    isUnsupportedPixFmt ||
    isNonBrowserContainer;

  if (!needsDirectStream) {
    return {
      success: true,
      needsProxy: false,
      previewMode: 'native',
      codecName: probe.codecName,
      pixFmt: probe.pixFmt,
      width: probe.width,
      height: probe.height,
      duration: probe.duration,
      hasAudio: probe.hasAudio,
    };
  }

  const ffmpegBin = resolveFfmpegBinary();
  if (!ffmpegBin) {
    return {
      success: false,
      needsProxy: true,
      error: 'Binary FFmpeg tidak ditemukan untuk membaca preview video langsung.',
    };
  }

  // Zero-conversion Direct FFmpeg Stream: reads H.265 / 10-bit / MKV directly via disk OR virtual range stream
  const previewId = registerDirectPreviewSource(rawPath.startsWith('virtual://') ? rawPath : inputArg, probe, virtualBridge);
  return {
    success: true,
    needsProxy: true,
    previewMode: 'direct-stream',
    proxyId: previewId,
    frameUrl: `/api/ffmpeg/live-frame/${previewId}`,
    streamUrl: `/api/ffmpeg/live-stream/${previewId}`,
    audioUrl: probe.hasAudio ? `/api/ffmpeg/live-audio/${previewId}` : undefined,
    codecName: probe.codecName || 'hevc',
    pixFmt: probe.pixFmt,
    width: probe.width,
    height: probe.height,
    duration: probe.duration,
    hasAudio: probe.hasAudio,
  };
}

function serveDirectVideoFrame(req, res, previewId) {
  const source = getDirectPreviewSource(previewId);
  if (!source) {
    return res.status(404).json({ success: false, error: 'Sumber video preview tidak ditemukan.' });
  }
  const ffmpegBin = resolveFfmpegBinary();
  if (!ffmpegBin) {
    return res.status(500).json({ success: false, error: 'Binary FFmpeg tidak ditemukan.' });
  }

  let seekSec = Number(req.query?.t ?? 0);
  if (!Number.isFinite(seekSec) || seekSec < 0) seekSec = 0;
  if (source.duration > 0 && seekSec >= source.duration) {
    seekSec = seekSec % source.duration;
  }

  const maxWidth = 1920;
  const runExtract = (withSeek) => {
    const args = [
      '-hide_banner',
      '-loglevel', 'error',
      ...(withSeek && seekSec > 0.02 ? ['-ss', seekSec.toFixed(3)] : []),
      '-i', source.filePath,
      '-frames:v', '1',
      '-an', '-sn', '-dn',
      '-vf', `scale=max(2\\,trunc(min(${maxWidth}\\,iw)/2)*2):-2:flags=bicubic,setsar=1`,
      '-f', 'image2',
      '-vcodec', 'mjpeg',
      '-q:v', '1',
      'pipe:1',
    ];

    const chunks = [];
    let aborted = false;
    const child = spawn(ffmpegBin, args, { windowsHide: true });

    const killChild = () => {
      aborted = true;
      try { child.kill('SIGKILL'); } catch {}
    };
    req.once('close', killChild);

    child.stdout.on('data', (c) => chunks.push(c));
    child.on('error', () => {
      if (!aborted && !res.headersSent) res.status(500).end();
    });
    child.on('close', () => {
      req.removeListener('close', killChild);
      if (aborted || res.headersSent) return;
      const buf = Buffer.concat(chunks);
      if (buf.length > 0) {
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Content-Length', String(buf.length));
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).send(buf);
      } else if (withSeek && seekSec > 0.02) {
        runExtract(false);
      } else {
        res.status(500).json({ success: false, error: 'Gagal mengekstrak frame preview.' });
      }
    });
  };

  runExtract(true);
}

function serveDirectVideoStream(req, res, previewId) {
  const source = getDirectPreviewSource(previewId);
  if (!source) {
    return res.status(404).json({ success: false, error: 'Sumber video preview tidak ditemukan.' });
  }
  const ffmpegBin = resolveFfmpegBinary();
  if (!ffmpegBin) {
    return res.status(500).json({ success: false, error: 'Binary FFmpeg tidak ditemukan.' });
  }

  let seekSec = Number(req.query?.t ?? 0);
  if (!Number.isFinite(seekSec) || seekSec < 0) seekSec = 0;
  if (source.duration > 0 && seekSec >= source.duration) {
    seekSec = seekSec % source.duration;
  }

  let speed = Number(req.query?.speed ?? 1);
  if (!Number.isFinite(speed) || speed < 0.25 || speed > 4.0) speed = 1.0;

  const slotKey = String(req.query?.slot || previewId).replace(/[^a-zA-Z0-9_-]/g, '');
  const prevProc = activeDirectStreamProcs.get(slotKey);
  if (prevProc) {
    try { prevProc.kill('SIGKILL'); } catch {}
    activeDirectStreamProcs.delete(slotKey);
  }

  res.status(200);
  res.setHeader('Content-Type', 'multipart/x-mixed-replace; boundary=ffserver');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Connection', 'close');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  let clientClosed = false;
  let currentChild = null;

  const stopAll = () => {
    clientClosed = true;
    if (currentChild) {
      if (activeDirectStreamProcs.get(slotKey) === currentChild) {
        activeDirectStreamProcs.delete(slotKey);
      }
      try { currentChild.kill('SIGKILL'); } catch {}
      currentChild = null;
    }
  };

  req.once('close', stopAll);
  req.once('aborted', stopAll);
  res.once('close', stopAll);

  const spawnStreamSegment = (startSec, loopInfinite) => {
    if (clientClosed) return;
    const vf = `setpts=PTS/${speed.toFixed(3)},fps=30,scale=max(2\\,trunc(min(1280\\,iw)/2)*2):-2:flags=bilinear,setsar=1`;
    const args = [
      '-hide_banner',
      '-loglevel', 'error',
      '-re',
      ...(loopInfinite ? ['-stream_loop', '-1'] : []),
      ...(!loopInfinite && startSec > 0.05 ? ['-ss', startSec.toFixed(3)] : []),
      '-i', source.filePath,
      '-an', '-sn', '-dn',
      '-vf', vf,
      '-f', 'mpjpeg',
      '-boundary_tag', 'ffserver',
      '-q:v', '2',
      'pipe:1',
    ];

    const child = spawn(ffmpegBin, args, { windowsHide: true });
    currentChild = child;
    activeDirectStreamProcs.set(slotKey, child);

    child.stdout.on('data', (chunk) => {
      if (!clientClosed && !res.writableEnded) {
        res.write(chunk);
      }
    });

    child.on('error', () => {
      stopAll();
      if (!res.writableEnded) res.end();
    });

    child.on('close', (code) => {
      if (activeDirectStreamProcs.get(slotKey) === child) {
        activeDirectStreamProcs.delete(slotKey);
      }
      if (!clientClosed && !loopInfinite && code === 0) {
        // After finishing the initial seeked segment, seamlessly loop from frame 0
        spawnStreamSegment(0, true);
      } else if (!res.writableEnded) {
        res.end();
      }
    });
  };

  if (seekSec > 0.1) {
    spawnStreamSegment(seekSec, false);
  } else {
    spawnStreamSegment(0, true);
  }
}

function serveDirectVideoAudio(req, res, previewId) {
  const source = getDirectPreviewSource(previewId);
  if (!source || !source.hasAudio) {
    return res.status(404).end();
  }
  const ffmpegBin = resolveFfmpegBinary();
  if (!ffmpegBin) {
    return res.status(500).end();
  }

  let seekSec = Number(req.query?.t ?? 0);
  if (!Number.isFinite(seekSec) || seekSec < 0) seekSec = 0;
  if (source.duration > 0 && seekSec >= source.duration) {
    seekSec = seekSec % source.duration;
  }

  let speed = Number(req.query?.speed ?? 1);
  if (!Number.isFinite(speed) || speed < 0.5 || speed > 2.0) speed = 1.0;

  const slotKey = `audio_${String(req.query?.slot || previewId).replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const prevProc = activeDirectStreamProcs.get(slotKey);
  if (prevProc) {
    try { prevProc.kill('SIGKILL'); } catch {}
    activeDirectStreamProcs.delete(slotKey);
  }

  res.status(200);
  res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  const args = [
    '-hide_banner',
    '-loglevel', 'error',
    ...(seekSec > 0.05 ? ['-ss', seekSec.toFixed(3)] : []),
    '-i', source.filePath,
    '-vn', '-sn', '-dn',
    ...(Math.abs(speed - 1.0) > 0.01 ? ['-af', `atempo=${speed.toFixed(3)}`] : []),
    '-f', 'mp3',
    '-b:a', '128k',
    'pipe:1',
  ];

  const child = spawn(ffmpegBin, args, { windowsHide: true });
  activeDirectStreamProcs.set(slotKey, child);

  const stop = () => {
    if (activeDirectStreamProcs.get(slotKey) === child) {
      activeDirectStreamProcs.delete(slotKey);
    }
    try { child.kill('SIGKILL'); } catch {}
  };

  req.once('close', stop);
  req.once('aborted', stop);
  res.once('close', stop);

  child.stdout.pipe(res);
  child.on('error', () => stop());
  child.on('close', () => {
    if (activeDirectStreamProcs.get(slotKey) === child) {
      activeDirectStreamProcs.delete(slotKey);
    }
    if (!res.writableEnded) res.end();
  });
}

function getVideoPreviewProxyPath(proxyId) {
  const safeId = String(proxyId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) return null;
  const fromMap = previewProxyById.get(safeId);
  if (fromMap && fs.existsSync(fromMap)) return fromMap;
  const diskFallback = path.join(os.tmpdir(), 'loopizz_preview_proxy', `${safeId}.mp4`);
  if (fs.existsSync(diskFallback)) {
    previewProxyById.set(safeId, diskFallback);
    return diskFallback;
  }
  return null;
}

module.exports = {
  checkFfmpeg,
  getSystemSpecs,
  openSaveFileDialog,
  openSaveAudioDialog,
  openSelectFolderDialog,
  openOutputFolder,
  handleStageFile,
  ensureVideoPreviewProxy,
  getVideoPreviewProxyPath,
  serveDirectVideoFrame,
  serveDirectVideoStream,
  serveDirectVideoAudio,
  inspectAudioMetadata,
  injectAudioMetadata,
  cleanAudioMetadataAndPrep,
  getInjectedAudioPath,
  saveAudioTokenMapping,
  startRenderJob,
  startAudioMergeJob,
  getJobStatus,
  cancelJob,
  getJobOutputPath,
  generateLicenseKeyForHwid,
  recordGeneratedLicenseForHwid,
  listBuyerLicenses,
  releaseLicenseForHwid,
  getLicenseStateForHwid,
  activateLicenseForHwid,
  getHwidApiVault,
  saveHwidApiVault,
  getActiveVaultKeys,
  resolveFfmpegBinary,
  resolveFfprobeBinary,
  detectWorkingHwEncoder,
  supportsModernNvencPreset,
  supportsQsvIcq,
  inspectLoopizzTempFiles,
  cleanupLoopizzTempFiles,
  installWindowsHevcExtension,
  setLocalServerPort,
  registerVirtualMediaBridge,
  unregisterVirtualMediaBridge,
  handleVirtualMediaPull,
  handleVirtualMediaPush,
  serveVirtualMediaStream,
};
