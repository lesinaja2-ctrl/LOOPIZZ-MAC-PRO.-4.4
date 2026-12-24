const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync, spawnSync, spawn, execFile } = require('child_process');

const OVERSTEM_ROOT_DIR = path.join(os.tmpdir(), 'loopizz_overstem');
const ALLOWED_AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.webm', '.mp4']);
const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
]);

// Process-level caches to avoid redundant Python/Demucs/yt-dlp subprocess probes and repeat downloads/separations
let cachedEngineProbe = null;
const ENGINE_CACHE_TTL_MS = 5 * 60 * 1000;
const youtubeAudioCache = new Map();
const stemSeparationCache = new Map();
const overstemJobs = new Map();

function buildFileSignature(filePath) {
  try {
    const st = fs.statSync(filePath);
    return `${path.basename(filePath)}:${st.size}:${Math.round(st.mtimeMs)}`;
  } catch {
    return path.basename(filePath || '');
  }
}

function createOverstemJob(type, initialText = 'Menyiapkan proses...') {
  const jobId = `ov_${type}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const job = {
    jobId,
    type,
    status: 'running',
    progress: 2,
    statusText: initialText,
    result: null,
    error: null,
    cancelled: false,
    abortController: new AbortController(),
    createdAt: Date.now(),
  };
  overstemJobs.set(jobId, job);
  // Prune old completed jobs (> 30 min)
  if (overstemJobs.size > 40) {
    const cutoff = Date.now() - 30 * 60 * 1000;
    for (const [k, v] of overstemJobs.entries()) {
      if (v.status !== 'running' && v.createdAt < cutoff) overstemJobs.delete(k);
    }
  }
  return job;
}

function getOverstemJobStatus(jobId) {
  const job = overstemJobs.get(jobId);
  if (!job) {
    return { success: false, error: 'Job Overstem tidak ditemukan.' };
  }
  return {
    success: true,
    job: {
      jobId: job.jobId,
      type: job.type,
      status: job.status,
      progress: job.progress,
      statusText: job.statusText,
      result: job.result,
      error: job.error,
    },
  };
}

function cancelOverstemJob(jobId) {
  const job = overstemJobs.get(jobId);
  if (!job) return { success: false, error: 'Job Overstem tidak ditemukan.' };
  job.cancelled = true;
  if (job.status === 'running') {
    job.status = 'cancelled';
    job.statusText = 'Proses dibatalkan oleh pengguna.';
    job.error = 'Proses dibatalkan oleh pengguna.';
    try {
      job.abortController.abort();
    } catch {}
  }
  return { success: true };
}

function execFileAsync(bin, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      bin,
      args,
      {
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
        windowsHide: true,
        timeout: opts.timeout || 300_000,
        signal: opts.signal,
      },
      (err, stdout, stderr) => {
        if (err) {
          err.stderr = stderr;
          err.stdout = stdout;
          reject(err);
        } else {
          resolve({ stdout: stdout || '', stderr: stderr || '' });
        }
      }
    );
    if (opts.onStderrChunk && child.stderr) {
      child.stderr.on('data', (d) => opts.onStderrChunk(d.toString()));
    }
  });
}

function spawnWithStderrAsync(bin, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      windowsHide: true,
      signal: opts.signal,
    });
    let stderrTail = '';
    let stdoutTail = '';
    let settled = false;
    let timer = null;
    if (opts.timeout) {
      timer = setTimeout(() => {
        if (!settled) {
          try {
            child.kill('SIGTERM');
          } catch {}
          settled = true;
          reject(new Error(`Proses melebihi batas waktu (${Math.round(opts.timeout / 1000)} detik).`));
        }
      }, opts.timeout);
    }
    if (child.stdout) {
      child.stdout.on('data', (d) => {
        const s = d.toString();
        stdoutTail = (stdoutTail + s).slice(-4000);
        if (opts.onOutput) opts.onOutput(s);
      });
    }
    if (child.stderr) {
      child.stderr.on('data', (d) => {
        const s = d.toString();
        stderrTail = (stderrTail + s).slice(-8000);
        if (opts.onOutput) opts.onOutput(s);
      });
    }
    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (code === 0) {
        resolve({ code, stdout: stdoutTail, stderr: stderrTail });
      } else {
        const e = new Error(stderrTail.slice(-350) || `Proses keluar dengan kode ${code}`);
        e.stderr = stderrTail;
        e.code = code;
        reject(e);
      }
    });
  });
}

function ensureOverstemDir(subDir = '') {
  const dir = subDir ? path.join(OVERSTEM_ROOT_DIR, subDir) : OVERSTEM_ROOT_DIR;
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function sanitizeStemFilename(rawName, fallback = 'overstem_audio') {
  const clean = String(rawName || fallback)
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_\-\s]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);
  return clean || fallback;
}

function validateAudioFilePath(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') {
    throw new Error('Path file audio tidak valid atau kosong.');
  }
  const resolved = path.resolve(rawPath.trim());
  if (!fs.existsSync(resolved)) {
    throw new Error('File audio tidak ditemukan di penyimpanan sementara. Silakan unggah atau muat ulang audio.');
  }
  const stat = fs.statSync(resolved);
  if (!stat.isFile() || stat.size < 64) {
    throw new Error('File audio tidak valid atau berukuran kosong.');
  }
  const ext = path.extname(resolved).toLowerCase();
  if (!ALLOWED_AUDIO_EXTS.has(ext)) {
    throw new Error(`Format audio (${ext || 'unknown'}) tidak didukung. Gunakan MP3, WAV, M4A, FLAC, atau OGG.`);
  }
  return resolved;
}

function parseYouTubeUrlStrict(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('Masukkan link YouTube terlebih dahulu.');
  }

  let parsed;
  try {
    parsed = new URL(trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`);
  } catch {
    throw new Error('Format link YouTube tidak valid.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Protokol URL tidak diizinkan. Gunakan link YouTube https://.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    throw new Error('Hanya tautan resmi YouTube (youtube.com / youtu.be) yang diizinkan.');
  }

  let videoId = '';
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    videoId = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
  } else if (parsed.pathname.startsWith('/shorts/')) {
    videoId = parsed.pathname.split('/')[2] || '';
  } else if (parsed.pathname.startsWith('/embed/')) {
    videoId = parsed.pathname.split('/')[2] || '';
  } else {
    videoId = parsed.searchParams.get('v') || '';
  }

  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    throw new Error('ID video YouTube tidak ditemukan pada link tersebut.');
  }

  return {
    videoId,
    canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

function probeCommandAvailable(bin, args = ['--version'], timeoutMs = 4000) {
  try {
    const res = spawnSync(bin, args, {
      encoding: 'utf8',
      timeout: timeoutMs,
      windowsHide: true,
    });
    return !res.error && (res.status === 0 || res.status === 1 || Boolean((res.stdout || res.stderr || '').trim()));
  } catch {
    return false;
  }
}

function findPythonExecutable() {
  const candidates =
    process.platform === 'win32'
      ? ['python', 'python3', 'py']
      : ['python3', 'python'];
  for (const bin of candidates) {
    try {
      const res = spawnSync(bin, ['--version'], {
        encoding: 'utf8',
        timeout: 4000,
        windowsHide: true,
      });
      if (!res.error && res.status === 0 && /python\s+3\./i.test(`${res.stdout || ''} ${res.stderr || ''}`)) {
        return bin;
      }
    } catch {}
  }
  return null;
}

function findDemucsCommand(pythonBin) {
  // 1. Direct demucs binary on PATH or custom env
  const directCandidates = [];
  if (process.env.DEMUCS_BIN && fs.existsSync(process.env.DEMUCS_BIN)) {
    directCandidates.push(process.env.DEMUCS_BIN);
  }
  directCandidates.push('demucs');

  for (const bin of directCandidates) {
    try {
      const res = spawnSync(bin, ['--help'], {
        encoding: 'utf8',
        timeout: 6000,
        windowsHide: true,
      });
      if (!res.error && res.status === 0 && /demucs|htdemucs|two-stems/i.test(`${res.stdout || ''} ${res.stderr || ''}`)) {
        return { bin, prefixArgs: [] };
      }
    } catch {}
  }

  // 2. python -m demucs
  if (pythonBin) {
    try {
      const res = spawnSync(pythonBin, ['-m', 'demucs', '--help'], {
        encoding: 'utf8',
        timeout: 8000,
        windowsHide: true,
      });
      if (!res.error && res.status === 0 && /demucs|htdemucs|two-stems/i.test(`${res.stdout || ''} ${res.stderr || ''}`)) {
        return { bin: pythonBin, prefixArgs: ['-m', 'demucs'] };
      }
    } catch {}
  }

  return null;
}

function findRvcCommand(pythonBin) {
  if (process.env.RVC_CLI_PATH && fs.existsSync(process.env.RVC_CLI_PATH)) {
    return { bin: process.env.RVC_CLI_PATH, prefixArgs: [] };
  }
  if (pythonBin) {
    try {
      const res = spawnSync(pythonBin, ['-m', 'rvc_python', '--help'], {
        encoding: 'utf8',
        timeout: 6000,
        windowsHide: true,
      });
      if (!res.error && res.status === 0 && /rvc|pitch|index/i.test(`${res.stdout || ''} ${res.stderr || ''}`)) {
        return { bin: pythonBin, prefixArgs: ['-m', 'rvc_python'] };
      }
    } catch {}
  }
  return null;
}

function resolveFfmpegTools(ffmpegRunner) {
  const ff = ffmpegRunner && typeof ffmpegRunner.checkFfmpeg === 'function' ? ffmpegRunner.checkFfmpeg() : null;
  const binPath = ff?.binaryPath || ff?.path || '';
  const available = Boolean((ff?.installed || ff?.available) && binPath);
  let ffprobePath =
    (ffmpegRunner && typeof ffmpegRunner.resolveFfprobeBinary === 'function' && ffmpegRunner.resolveFfprobeBinary()) ||
    ff?.ffprobePath ||
    'ffprobe';
  if (ffprobePath === 'ffprobe' && binPath && path.isAbsolute(binPath)) {
    const dir = path.dirname(binPath);
    const probeName = process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe';
    const siblingProbe = path.join(dir, probeName);
    if (fs.existsSync(siblingProbe)) {
      ffprobePath = siblingProbe;
    }
  }
  return { available, ffmpegPath: binPath, ffprobePath };
}

function findYtDlpExecutable() {
  const candidates = ['yt-dlp'];
  if (process.env.YTDLP_BIN && fs.existsSync(process.env.YTDLP_BIN)) {
    candidates.unshift(process.env.YTDLP_BIN);
  }
  if (process.platform === 'win32') {
    const home = os.homedir();
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    const winPaths = [
      'C:\\yt-dlp\\yt-dlp.exe',
      'C:\\ffmpeg\\yt-dlp.exe',
      'C:\\FFmpeg\\yt-dlp.exe',
      path.join(home, 'yt-dlp.exe'),
      path.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'yt-dlp.exe'),
    ];
    for (const p of winPaths) {
      if (fs.existsSync(p)) candidates.unshift(p);
    }
  }
  for (const bin of candidates) {
    if (probeCommandAvailable(bin, ['--version'], 3500)) {
      return bin;
    }
  }
  return null;
}

function detectOverstemEngines(ffmpegRunner, forceRefresh = false) {
  const ff = resolveFfmpegTools(ffmpegRunner);
  if (
    !forceRefresh &&
    cachedEngineProbe &&
    Date.now() - cachedEngineProbe.ts < ENGINE_CACHE_TTL_MS &&
    cachedEngineProbe.ffmpegPath === ff.ffmpegPath
  ) {
    return { ...cachedEngineProbe.data };
  }

  const pythonBin = findPythonExecutable();
  const demucsCmd = findDemucsCommand(pythonBin);
  const rvcCmd = findRvcCommand(pythonBin);
  const ytDlpBin = findYtDlpExecutable();

  const data = {
    ffmpegAvailable: ff.available,
    ffmpegPath: ff.ffmpegPath,
    pythonAvailable: Boolean(pythonBin),
    pythonCommand: pythonBin || '',
    demucsAvailable: Boolean(demucsCmd),
    demucsMode: demucsCmd ? 'demucs_htdemucs' : 'ffmpeg_spectral_fallback',
    rvcAvailable: Boolean(rvcCmd),
    rvcMode: rvcCmd ? 'rvc_cli' : 'rvc_acoustic_synth',
    ytDlpAvailable: Boolean(ytDlpBin),
    _demucsCmd: demucsCmd || null,
    _ytDlpBin: ytDlpBin || null,
  };
  cachedEngineProbe = { ts: Date.now(), ffmpegPath: ff.ffmpegPath, data };
  return { ...data };
}

function probeDurationSec(filePath, ffmpegRunner) {
  const ff = resolveFfmpegTools(ffmpegRunner);
  const ffprobeBin = ff.ffprobePath || 'ffprobe';
  try {
    const out = execFileSync(
      ffprobeBin,
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        filePath,
      ],
      { encoding: 'utf8', timeout: 15000, windowsHide: true }
    );
    const val = parseFloat(String(out || '').trim());
    if (Number.isFinite(val) && val > 0) return Math.round(val * 100) / 100;
  } catch {}
  try {
    const out2 = execFileSync(
      ffprobeBin,
      [
        '-v',
        'error',
        '-select_streams',
        'a:0',
        '-show_entries',
        'stream=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        filePath,
      ],
      { encoding: 'utf8', timeout: 15000, windowsHide: true }
    );
    const val2 = parseFloat(String(out2 || '').trim());
    if (Number.isFinite(val2) && val2 > 0) return Math.round(val2 * 100) / 100;
  } catch {}
  try {
    if (ff.ffmpegPath) {
      const res = spawnSync(
        ff.ffmpegPath,
        ['-hide_banner', '-vn', '-i', filePath, '-f', 'null', '-'],
        { encoding: 'utf8', timeout: 25000, windowsHide: true }
      );
      const stderr = String(res.stderr || '');
      const matches = [...stderr.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
      if (matches.length > 0) {
        const last = matches[matches.length - 1];
        const sec = parseInt(last[1], 10) * 3600 + parseInt(last[2], 10) * 60 + parseFloat(last[3]);
        if (Number.isFinite(sec) && sec > 0) return Math.round(sec * 100) / 100;
      }
    }
  } catch {}
  return 0;
}

function parseStereoMidSideStderr(txt) {
  const parseDb = (raw) => {
    if (!raw || /inf/i.test(raw)) return -120;
    const v = parseFloat(raw);
    return Number.isFinite(v) ? v : -120;
  };
  const ch1Match = txt.match(/Channel:\s*1[\s\S]*?RMS level dB:\s*([-\d.infINF]+)/);
  const ch2Match = txt.match(/Channel:\s*2[\s\S]*?RMS level dB:\s*([-\d.infINF]+)/);
  const ovMatch = txt.match(/Overall[\s\S]*?RMS level dB:\s*([-\d.infINF]+)/);
  const midDb = ch1Match ? parseDb(ch1Match[1]) : -120;
  const sideDb = ch2Match ? parseDb(ch2Match[1]) : -120;
  const rawOv = ovMatch ? parseDb(ovMatch[1]) : -120;
  const overallDb = Math.max(midDb, sideDb, rawOv);
  const isAntiPhase = sideDb > -60 && sideDb > midDb + 2;
  return { midDb, sideDb, overallDb, isAntiPhase, probed: Boolean(ch1Match || ch2Match || ovMatch) };
}

function measureStereoMidSide(filePath, ffmpegBin, maxAnalyzeSec = 25) {
  const fallback = { midDb: -100, sideDb: -100, overallDb: -100, isAntiPhase: false, probed: false };
  if (!ffmpegBin || !filePath || !fs.existsSync(filePath)) return fallback;
  try {
    const durCap = Math.max(5, Number(maxAnalyzeSec) || 25);
    const res = spawnSync(
      ffmpegBin,
      [
        '-hide_banner',
        '-threads',
        '0',
        '-filter_complex_threads',
        '0',
        '-vn',
        '-t',
        String(durCap),
        '-i',
        filePath,
        '-af',
        'aformat=sample_fmts=fltp:channel_layouts=stereo,pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0-0.5*c1,astats=measure_overall=RMS_level:measure_perchannel=RMS_level:reset=0',
        '-f',
        'null',
        '-',
      ],
      { encoding: 'utf8', timeout: 25000, windowsHide: true }
    );
    return parseStereoMidSideStderr(String(res.stderr || ''));
  } catch {
    return fallback;
  }
}

async function measureStereoMidSideAsync(filePath, ffmpegBin, maxAnalyzeSec = 25, signal) {
  const fallback = { midDb: -100, sideDb: -100, overallDb: -100, isAntiPhase: false, probed: false };
  if (!ffmpegBin || !filePath || !fs.existsSync(filePath)) return fallback;
  try {
    const durCap = Math.max(5, Number(maxAnalyzeSec) || 25);
    const { stderr } = await execFileAsync(
      ffmpegBin,
      [
        '-hide_banner',
        '-threads',
        '0',
        '-filter_complex_threads',
        '0',
        '-vn',
        '-t',
        String(durCap),
        '-i',
        filePath,
        '-af',
        'aformat=sample_fmts=fltp:channel_layouts=stereo,pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0-0.5*c1,astats=measure_overall=RMS_level:measure_perchannel=RMS_level:reset=0',
        '-f',
        'null',
        '-',
      ],
      { timeout: 25000, signal }
    );
    return parseStereoMidSideStderr(String(stderr || ''));
  } catch {
    return fallback;
  }
}

function registerAudioOutput(filePath, ffmpegRunner, tokenPrefix = 'overstem', knownDurationSec = null) {
  const token = `${tokenPrefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  ffmpegRunner.saveAudioTokenMapping(token, filePath);
  const stat = fs.statSync(filePath);
  const durationSec =
    typeof knownDurationSec === 'number' && Number.isFinite(knownDurationSec) && knownDurationSec > 0
      ? Math.round(knownDurationSec * 100) / 100
      : probeDurationSec(filePath, ffmpegRunner);
  return {
    token,
    localPath: filePath,
    filename: path.basename(filePath),
    fileSize: stat.size,
    durationSec,
    streamUrl: `/api/studio/clean-audio/stream/${token}`,
    downloadUrl: `/api/studio/clean-audio/download/${token}`,
  };
}

async function fetchYoutubeAudioForOverstem({
  url,
  youtubeCookie = '',
  ytResearch,
  ffmpegRunner,
  onProgress,
  signal,
}) {
  const report = (pct, text) => {
    if (typeof onProgress === 'function') {
      try {
        onProgress(pct, text);
      } catch {}
    }
  };

  const { videoId, canonicalUrl } = parseYouTubeUrlStrict(url);

  // 0. Instant cache hit if this videoId was already fetched & file still exists on disk
  const cached = youtubeAudioCache.get(videoId);
  if (cached && cached.localPath && fs.existsSync(cached.localPath)) {
    try {
      const st = fs.statSync(cached.localPath);
      if (st.size > 1024) {
        report(100, 'Menggunakan cache audio YouTube (Instan)...');
        const registered = registerAudioOutput(
          cached.localPath,
          ffmpegRunner,
          'os_yt',
          cached.durationSec || null
        );
        return {
          success: true,
          videoId,
          url: canonicalUrl,
          title: cached.title || `YouTube_${videoId}`,
          cached: true,
          ...registered,
        };
      }
    } catch {}
  }

  const jobDir = ensureOverstemDir(`yt_${videoId}_${Date.now()}`);
  const ff = resolveFfmpegTools(ffmpegRunner);
  if (!ff.available || !ff.ffmpegPath) {
    throw new Error('FFmpeg belum tersedia. Pastikan FFmpeg terpasang untuk memproses audio YouTube.');
  }

  let audioOutPath = '';
  let resolvedTitle = `YouTube_${videoId}`;
  let resolvedDurationSec = 0;
  let ytdlErrorMsg = '';

  report(8, 'Menghubungi YouTube & mengambil stream audio...');

  // 1. Primary: use ytResearch downloader with native lossless M4A remux (-c:a copy, ~0.1s!)
  // Overstem supports M4A natively, so skipping slow 320k MP3 re-encoding saves 3-15 seconds.
  if (ytResearch && typeof ytResearch.startMediaDownload === 'function') {
    const startRes = ytResearch.startMediaDownload({
      videoId,
      url: canonicalUrl,
      title: `overstem_${videoId}`,
      format: 'm4a',
      outputFolder: jobDir,
      youtubeCookie,
    });

    if (startRes?.success && startRes.jobId) {
      const deadline = Date.now() + 180_000;
      while (Date.now() < deadline) {
        if (signal?.aborted) {
          throw new Error('Pengambilan audio dibatalkan oleh pengguna.');
        }
        await new Promise((r) => setTimeout(r, 180));
        const st = ytResearch.getDownloadStatus(startRes.jobId);
        const job = st?.job;
        if (!job) break;
        if (job.title) resolvedTitle = job.title;
        if (job.durationSec > 0) resolvedDurationSec = job.durationSec;
        if (typeof job.progress === 'number') {
          report(Math.max(10, Math.min(96, job.progress)), job.statusText || 'Mengunduh audio YouTube...');
        }
        if (job.status === 'completed') {
          const fp = ytResearch.getDownloadFilePath(startRes.jobId) || job.outputPath;
          if (fp && fs.existsSync(fp)) {
            audioOutPath = fp;
          }
          break;
        }
        if (job.status === 'error') {
          ytdlErrorMsg = job.error || 'Gagal mengunduh audio dari YouTube.';
          break;
        }
      }
    }
  }

  // 2. Fallback: local yt-dlp CLI (async non-blocking with fast M4A copy/extract)
  if (!audioOutPath) {
    const engineInfo = detectOverstemEngines(ffmpegRunner);
    const ytDlpBin = engineInfo._ytDlpBin || findYtDlpExecutable();
    if (ytDlpBin) {
      report(45, 'Mengunduh audio via yt-dlp lokal...');
      const outTemplate = path.join(jobDir, `yt_${videoId}.%(ext)s`);
      const ytdlpArgs = [
        '--no-playlist',
        '--newline',
        '-f',
        'bestaudio[ext=m4a]/bestaudio',
        '-x',
        '--audio-format',
        'm4a',
        '--audio-quality',
        '0',
        '-o',
        outTemplate,
        canonicalUrl,
      ];
      if (path.isAbsolute(ff.ffmpegPath)) {
        ytdlpArgs.splice(6, 0, '--ffmpeg-location', path.dirname(ff.ffmpegPath));
      }
      try {
        await spawnWithStderrAsync(ytDlpBin, ytdlpArgs, {
          timeout: 180_000,
          signal,
          onOutput: (chunk) => {
            const m = chunk.match(/(\d{1,3}(?:\.\d+)?)%/);
            if (m) {
              const p = Math.min(94, Math.max(45, Math.round(45 + Number(m[1]) * 0.48)));
              report(p, `Mengunduh audio via yt-dlp... ${Math.round(Number(m[1]))}%`);
            }
          },
        });
        const files = fs
          .readdirSync(jobDir)
          .filter((f) => /\.(m4a|mp3|opus|webm|ogg|aac)$/i.test(f));
        if (files.length > 0) {
          audioOutPath = path.join(jobDir, files[0]);
        }
      } catch (err) {
        if (!ytdlErrorMsg) {
          ytdlErrorMsg = String(err?.stderr || err?.message || '').slice(-250);
        }
      }
    }
  }

  if (!audioOutPath || !fs.existsSync(audioOutPath)) {
    throw new Error(
      ytdlErrorMsg ||
        'Gagal mengunduh audio dari link YouTube tersebut. Coba tambahkan YouTube Cookie di Pengaturan, atau unduh MP3 terlebih dahulu lalu unggah langsung di Overstem.'
    );
  }

  report(98, 'Menyiapkan pratinjau audio...');
  const registered = registerAudioOutput(
    audioOutPath,
    ffmpegRunner,
    'os_yt',
    resolvedDurationSec > 0 ? resolvedDurationSec : null
  );
  youtubeAudioCache.set(videoId, {
    localPath: registered.localPath,
    title: resolvedTitle,
    durationSec: registered.durationSec,
    ts: Date.now(),
  });
  report(100, 'Audio siap diproses!');
  return {
    success: true,
    videoId,
    url: canonicalUrl,
    title: resolvedTitle,
    ...registered,
  };
}

function startFetchYoutubeAudioJob({ url, youtubeCookie = '', ytResearch, ffmpegRunner }) {
  const job = createOverstemJob('fetch_yt', 'Memulai pengambilan audio YouTube...');
  (async () => {
    try {
      const result = await fetchYoutubeAudioForOverstem({
        url,
        youtubeCookie,
        ytResearch,
        ffmpegRunner,
        signal: job.abortController.signal,
        onProgress: (pct, text) => {
          if (job.status === 'running') {
            job.progress = Math.max(job.progress, Math.min(99, Math.round(pct)));
            if (text) job.statusText = text;
          }
        },
      });
      if (!job.cancelled) {
        job.status = 'completed';
        job.progress = 100;
        job.statusText = 'Audio berhasil dimuat!';
        job.result = result;
      }
    } catch (err) {
      if (!job.cancelled) {
        job.status = 'error';
        job.error = err?.message || 'Gagal mengambil audio dari YouTube.';
        job.statusText = job.error;
      }
    }
  })();
  return { success: true, jobId: job.jobId, job: getOverstemJobStatus(job.jobId).job };
}

async function separateStemsAsync({
  localPath,
  originalFilename = 'track.mp3',
  ffmpegRunner,
  onProgress,
  signal,
  preferFastFfmpeg = false,
}) {
  const report = (pct, text) => {
    if (typeof onProgress === 'function') {
      try {
        onProgress(pct, text);
      } catch {}
    }
  };

  const inputPath = validateAudioFilePath(localPath);
  const ff = resolveFfmpegTools(ffmpegRunner);
  if (!ff.available || !ff.ffmpegPath) {
    throw new Error('FFmpeg belum tersedia untuk pemisahan stem.');
  }

  const engineInfo = detectOverstemEngines(ffmpegRunner);
  const demucsCmd = !preferFastFfmpeg ? engineInfo._demucsCmd || findDemucsCommand(engineInfo.pythonCommand || null) : null;
  const cacheModeTag = demucsCmd ? 'demucs' : 'ffmpeg';
  const cacheKey = `${buildFileSignature(inputPath)}:${cacheModeTag}`;

  // Reuse previously separated stems for identical file + engine mode
  const cached = stemSeparationCache.get(cacheKey);
  if (
    cached &&
    cached.stemPaths &&
    ['vocals', 'drums', 'bass', 'other'].every((k) => cached.stemPaths[k] && fs.existsSync(cached.stemPaths[k]))
  ) {
    report(100, 'Memuat 4 stems dari cache (Instan)...');
    const cachedDur = cached.durationSec || probeDurationSec(cached.stemPaths.vocals, ffmpegRunner);
    const stems = {
      vocals: { id: 'vocals', label: 'Vokal', ...registerAudioOutput(cached.stemPaths.vocals, ffmpegRunner, 'os_voc', cachedDur) },
      drums: { id: 'drums', label: 'Drums', ...registerAudioOutput(cached.stemPaths.drums, ffmpegRunner, 'os_drm', cachedDur) },
      bass: { id: 'bass', label: 'Bass', ...registerAudioOutput(cached.stemPaths.bass, ffmpegRunner, 'os_bas', cachedDur) },
      other: { id: 'other', label: 'Other / Musik', ...registerAudioOutput(cached.stemPaths.other, ffmpegRunner, 'os_oth', cachedDur) },
    };
    return {
      success: true,
      jobId: cached.jobId,
      engine: cached.engine,
      engineNote: `${cached.engineNote} (Cache Instan)`,
      stems,
      cached: true,
    };
  }

  const baseName = sanitizeStemFilename(originalFilename || path.basename(inputPath), 'overstem_track');
  const jobId = `stems_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const jobDir = ensureOverstemDir(jobId);

  let engine = 'ffmpeg_spectral';
  let engineNote =
    'Demucs belum terpasang di mesin ini, sehingga digunakan pemisah 4-stem FFmpeg (Mid/Side + Multi-Band) yang bersih & bebas distorsi. Untuk pemisahan AI studio di PC Windows, jalankan: pip install demucs';

  let stemPaths = {
    vocals: path.join(jobDir, `${baseName}_vocals.wav`),
    drums: path.join(jobDir, `${baseName}_drums.wav`),
    bass: path.join(jobDir, `${baseName}_bass.wav`),
    other: path.join(jobDir, `${baseName}_other.wav`),
  };

  let demucsSucceeded = false;

  if (demucsCmd) {
    const demucsOutDir = path.join(jobDir, 'demucs_out');
    fs.mkdirSync(demucsOutDir, { recursive: true });
    try {
      const cpuJobs = Math.max(1, Math.min(4, (os.cpus() || []).length || 2));
      report(8, `Menjalankan AI Demucs (htdemucs · ${cpuJobs} worker)...`);
      const args = [
        ...demucsCmd.prefixArgs,
        '-n',
        'htdemucs',
        '-j',
        String(cpuJobs),
        '--out',
        demucsOutDir,
        inputPath,
      ];
      await spawnWithStderrAsync(demucsCmd.bin, args, {
        timeout: 600_000,
        signal,
        onOutput: (chunk) => {
          const matches = [...chunk.matchAll(/(\d{1,3})%\|/g)];
          if (matches.length > 0) {
            const pct = Math.min(92, Math.max(10, Math.round(10 + Number(matches[matches.length - 1][1]) * 0.82)));
            report(pct, `Memisahkan 4 Stem AI Demucs... ${matches[matches.length - 1][1]}%`);
          }
        },
      });

      const modelDir = path.join(demucsOutDir, 'htdemucs');
      if (fs.existsSync(modelDir)) {
        const subFolders = fs.readdirSync(modelDir).filter((d) => fs.statSync(path.join(modelDir, d)).isDirectory());
        if (subFolders.length > 0) {
          const trackOutDir = path.join(modelDir, subFolders[0]);
          const expected = ['vocals', 'drums', 'bass', 'other'];
          const allExist = expected.every((name) => fs.existsSync(path.join(trackOutDir, `${name}.wav`)));
          if (allExist) {
            for (const name of expected) {
              const src = path.join(trackOutDir, `${name}.wav`);
              fs.renameSync(src, stemPaths[name]);
            }
            demucsSucceeded = true;
            engine = 'demucs';
            engineNote = 'Dipisahkan menggunakan AI Demucs (htdemucs 4-stem: Vocals, Drums, Bass, Other).';
          }
        }
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      engineNote = `Demucs gagal dijalankan (${String(err?.message || '').slice(0, 110)}), otomatis memakai pemisah 4-stem FFmpeg bersih.`;
    }
  }

  if (!demucsSucceeded) {
    report(20, 'Memisahkan 4 stem audio via FFmpeg Multi-Thread...');
    const inStats = await measureStereoMidSideAsync(inputPath, ff.ffmpegPath, 25, signal);
    const phasePreFix = inStats.isAntiPhase ? 'pan=stereo|c0=c0|c1=-1*c1,' : '';

    // Clean, time-aligned 4-stem FFmpeg separation (multi-threaded)
    const filterComplex = [
      `[0:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,${phasePreFix}asplit=4[s_voc][s_bass][s_drm][s_oth]`,
      '[s_voc]pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1,highpass=f=170:poles=2,lowpass=f=5500:poles=2,equalizer=f=2400:t=q:w=1.2:g=2.5,alimiter=limit=0.95[vocals]',
      '[s_bass]lowpass=f=175:poles=2,pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1,volume=1.15,alimiter=limit=0.95[bass]',
      '[s_drm]asplit=2[d_lo][d_hi]',
      '[d_lo]highpass=f=45:poles=2,lowpass=f=130:poles=2,acompressor=threshold=-20dB:ratio=4:attack=3:release=45,asetnsamples=n=1024:p=0[d_kick]',
      '[d_hi]highpass=f=5200:poles=2,acompressor=threshold=-22dB:ratio=3:attack=2:release=40,asetnsamples=n=1024:p=0[d_hat]',
      '[d_kick][d_hat]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0,volume=1.1,alimiter=limit=0.95[drums]',
      '[s_oth]pan=stereo|c0=0.65*c0-0.35*c1|c1=0.65*c1-0.35*c0,highpass=f=175:poles=2,lowpass=f=16000:poles=2,volume=1.15,alimiter=limit=0.95[other]',
    ].join(';');

    const srcDur = probeDurationSec(inputPath, ffmpegRunner);
    await execFileAsync(
      ff.ffmpegPath,
      [
        '-y',
        '-threads',
        '0',
        '-filter_complex_threads',
        '0',
        '-vn',
        '-i',
        inputPath,
        '-filter_complex',
        filterComplex,
        '-map',
        '[vocals]',
        '-c:a',
        'pcm_s16le',
        '-ar',
        '44100',
        '-ac',
        '2',
        stemPaths.vocals,
        '-map',
        '[drums]',
        '-c:a',
        'pcm_s16le',
        '-ar',
        '44100',
        '-ac',
        '2',
        stemPaths.drums,
        '-map',
        '[bass]',
        '-c:a',
        'pcm_s16le',
        '-ar',
        '44100',
        '-ac',
        '2',
        stemPaths.bass,
        '-map',
        '[other]',
        '-c:a',
        'pcm_s16le',
        '-ar',
        '44100',
        '-ac',
        '2',
        stemPaths.other,
      ],
      {
        timeout: 240_000,
        signal,
        onStderrChunk: (chunk) => {
          if (srcDur > 0) {
            const m = [...chunk.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
            if (m.length > 0) {
              const last = m[m.length - 1];
              const sec = parseInt(last[1], 10) * 3600 + parseInt(last[2], 10) * 60 + parseFloat(last[3]);
              const pct = Math.min(94, Math.max(25, Math.round(25 + (sec / srcDur) * 69)));
              report(pct, `Memisahkan 4 stem audio... ${Math.round((sec / srcDur) * 100)}%`);
            }
          }
        },
      }
    );
  }

  report(96, 'Mendaftarkan file stem audio...');
  const singleDurationSec = probeDurationSec(stemPaths.vocals, ffmpegRunner);
  const stems = {
    vocals: { id: 'vocals', label: 'Vokal', ...registerAudioOutput(stemPaths.vocals, ffmpegRunner, 'os_voc', singleDurationSec) },
    drums: { id: 'drums', label: 'Drums', ...registerAudioOutput(stemPaths.drums, ffmpegRunner, 'os_drm', singleDurationSec) },
    bass: { id: 'bass', label: 'Bass', ...registerAudioOutput(stemPaths.bass, ffmpegRunner, 'os_bas', singleDurationSec) },
    other: { id: 'other', label: 'Other / Musik', ...registerAudioOutput(stemPaths.other, ffmpegRunner, 'os_oth', singleDurationSec) },
  };

  stemSeparationCache.set(cacheKey, {
    jobId,
    engine,
    engineNote,
    stemPaths,
    durationSec: singleDurationSec,
    ts: Date.now(),
  });

  report(100, 'Pemisahan 4 stem selesai!');
  return {
    success: true,
    jobId,
    engine,
    engineNote,
    stems,
  };
}

function separateStems(opts) {
  return separateStemsAsync(opts);
}

function startSeparateStemsJob({ localPath, originalFilename = 'track.mp3', ffmpegRunner }) {
  const job = createOverstemJob('separate', 'Memulai pemisahan 4 stem audio...');
  (async () => {
    try {
      const result = await separateStemsAsync({
        localPath,
        originalFilename,
        ffmpegRunner,
        signal: job.abortController.signal,
        onProgress: (pct, text) => {
          if (job.status === 'running') {
            job.progress = Math.max(job.progress, Math.min(99, Math.round(pct)));
            if (text) job.statusText = text;
          }
        },
      });
      if (!job.cancelled) {
        job.status = 'completed';
        job.progress = 100;
        job.statusText = '4 stem audio siap digunakan!';
        job.result = result;
      }
    } catch (err) {
      if (!job.cancelled) {
        job.status = 'error';
        job.error = err?.message || 'Gagal memisahkan 4 stem audio.';
        job.statusText = job.error;
      }
    }
  })();
  return { success: true, jobId: job.jobId, job: getOverstemJobStatus(job.jobId).job };
}

// Pure Python 3 stdlib pitch-tracked Saxophone / Violin resynthesis engine
// Runs cleanly with ZERO external pip dependencies when local RVC .pth models aren't installed.
const PYTHON_RVC_SYNTH_SCRIPT = String.raw`
import sys, os, math, wave, struct

def read_mono_wav(path):
    with wave.open(path, 'rb') as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        sw = wf.getsampwidth()
        nframes = wf.getnframes()
        raw = wf.readframes(nframes)
    if sw != 2:
        raise RuntimeError('Expected 16-bit PCM WAV')
    total_samples = nframes * nch
    ints = struct.unpack('<' + 'h' * total_samples, raw)
    if nch == 1:
        samples = [v / 32768.0 for v in ints]
    else:
        samples = [ints[i] / 32768.0 for i in range(0, total_samples, nch)]
    return sr, samples

def estimate_f0(frame, sr, min_hz=75.0, max_hz=880.0):
    n = len(frame)
    energy = 0.0
    for x in frame:
        energy += x * x
    rms = math.sqrt(energy / max(1, n))
    if rms < 0.012:
        return 0.0, rms, 0.0

    # Zero-crossing rate detects voiceless consonants (s, t, k, ch, breath)
    zc = 0
    prev = frame[0]
    for i in range(1, n):
        cur = frame[i]
        if (prev >= 0.0 and cur < 0.0) or (prev < 0.0 and cur >= 0.0):
            zc += 1
        prev = cur
    zcr = zc / float(n)

    min_lag = max(4, int(sr / max_hz))
    max_lag = min(n - 4, int(sr / min_hz))
    if max_lag <= min_lag:
        return 0.0, rms, zcr

    # Coarse step-2 autocorrelation search then refine +/- 2 lags for speed
    best_lag = 0
    best_corr = 0.0
    step = 2
    for lag in range(min_lag, max_lag, step):
        corr = 0.0
        e1 = 0.0
        e2 = 0.0
        limit = n - lag
        for i in range(0, limit, 2):
            a = frame[i]
            b = frame[i + lag]
            corr += a * b
            e1 += a * a
            e2 += b * b
        denom = math.sqrt(e1 * e2) + 1e-9
        norm_c = corr / denom
        if norm_c > best_corr:
            best_corr = norm_c
            best_lag = lag

    if best_lag > 0:
        for lag in range(max(min_lag, best_lag - 2), min(max_lag, best_lag + 3)):
            corr = 0.0
            e1 = 0.0
            e2 = 0.0
            limit = n - lag
            for i in range(0, limit, 2):
                a = frame[i]
                b = frame[i + lag]
                corr += a * b
                e1 += a * a
                e2 += b * b
            denom = math.sqrt(e1 * e2) + 1e-9
            norm_c = corr / denom
            if norm_c > best_corr:
                best_corr = norm_c
                best_lag = lag

    if best_corr < 0.36 or best_lag <= 0:
        return 0.0, rms, zcr

    return sr / float(best_lag), rms, zcr

def median3(a, b, c):
    if a > b:
        a, b = b, a
    if b > c:
        b, c = c, b
    if a > b:
        a, b = b, a
    return b

def main():
    in_wav = sys.argv[1]
    out_wav = sys.argv[2]
    instrument = sys.argv[3].lower()
    semitone = float(sys.argv[4])
    index_strength = max(0.0, min(1.0, float(sys.argv[5])))
    consonant_protect = max(0.0, min(0.5, float(sys.argv[6])))

    sr, samples = read_mono_wav(in_wav)
    n = len(samples)
    if n == 0:
        raise RuntimeError('Empty vocal audio')

    hop = max(64, int(sr * 0.015))   # 15 ms hop
    win = max(256, int(sr * 0.032))  # 32 ms window
    num_frames = max(1, (n + hop - 1) // hop)

    f0_list = [0.0] * num_frames
    rms_list = [0.0] * num_frames
    zcr_list = [0.0] * num_frames

    for fi in range(num_frames):
        st = fi * hop
        ed = min(n, st + win)
        frame = samples[st:ed]
        if len(frame) < 32:
            continue
        f0, rms, zcr = estimate_f0(frame, sr)
        f0_list[fi] = f0
        rms_list[fi] = rms
        zcr_list[fi] = zcr

    # Median-smooth F0 to eliminate octave jumps
    smooth_f0 = list(f0_list)
    for fi in range(1, num_frames - 1):
        vals = [f0_list[fi - 1], f0_list[fi], f0_list[fi + 1]]
        pos = [v for v in vals if v > 0.0]
        if len(pos) >= 2:
            smooth_f0[fi] = median3(vals[0], vals[1], vals[2]) if len(pos) == 3 else sum(pos) / len(pos)

    # Harmonic profiles
    if instrument == 'violin':
        # Bowed string: rich sawtooth-weighted harmonics + woody sheen
        base_harmonics = [1.0, 0.72, 0.56, 0.42, 0.34, 0.25, 0.19, 0.14, 0.09, 0.06]
        vib_rate = 5.7
        vib_depth = 0.0085 + 0.006 * index_strength
        attack_coeff = 0.08
        release_coeff = 0.06
        bright_tilt = 0.75 + 0.45 * index_strength
    else:
        # Saxophone: warm reed fundamental + strong 2nd/3rd/5th brassy harmonics
        base_harmonics = [1.0, 0.88, 0.68, 0.35, 0.44, 0.22, 0.18, 0.09]
        vib_rate = 5.1
        vib_depth = 0.0065 + 0.005 * index_strength
        attack_coeff = 0.14
        release_coeff = 0.08
        bright_tilt = 0.65 + 0.55 * index_strength

    pitch_ratio = 2.0 ** (semitone / 12.0)
    two_pi = 2.0 * math.pi
    nyquist = sr * 0.46

    phase = 0.0
    cur_freq = 220.0
    cur_env = 0.0
    cur_voiced = 0.0

    # Consonant protection threshold: higher protect preserves sharper articulation/breath
    zcr_threshold = 0.22 - (consonant_protect * 0.16)
    breath_mix = 0.06 + (consonant_protect * 0.45)

    out_ints = [0] * n
    # Simple one-pole lowpass state for warm analog tone
    lp_state = 0.0
    lp_alpha = 0.42 if instrument == 'saxophone' else 0.58

    for i in range(n):
        fi = min(num_frames - 1, i // hop)
        target_f0 = smooth_f0[fi]
        target_rms = rms_list[fi]
        zcr = zcr_list[fi]

        is_consonant = (zcr > zcr_threshold and target_rms > 0.015)

        if target_f0 > 0.0 and not is_consonant:
            shifted = target_f0 * pitch_ratio
            # Keep inside comfortable musical register for Saxophone / Violin
            min_reg = 130.0 if instrument == 'saxophone' else 196.0
            max_reg = 1150.0 if instrument == 'saxophone' else 1760.0
            while shifted < min_reg:
                shifted *= 2.0
            while shifted > max_reg:
                shifted *= 0.5
            cur_freq += (shifted - cur_freq) * 0.025
            cur_voiced += (1.0 - cur_voiced) * 0.03
        else:
            cur_voiced += (0.0 - cur_voiced) * 0.02

        target_amp = min(1.0, target_rms * 2.8)
        if target_amp > cur_env:
            cur_env += (target_amp - cur_env) * attack_coeff
        else:
            cur_env += (target_amp - cur_env) * release_coeff

        t = i / float(sr)
        vib = 1.0 + math.sin(two_pi * vib_rate * t) * vib_depth * cur_voiced
        inst_freq = cur_freq * vib
        phase += two_pi * inst_freq / float(sr)
        if phase > two_pi * 1024.0:
            phase -= two_pi * 1024.0

        synth = 0.0
        if cur_env > 0.002 and cur_voiced > 0.01:
            norm_sum = 0.0
            for idx, weight in enumerate(base_harmonics):
                h_num = idx + 1
                if inst_freq * h_num >= nyquist:
                    break
                h_gain = weight * (1.0 if h_num == 1 else bright_tilt)
                synth += math.sin(phase * h_num) * h_gain
                norm_sum += h_gain
            if norm_sum > 0.0:
                synth /= norm_sum

        # Subtle reed/bow articulation & consonant preservation
        articulation = samples[i] * breath_mix * (1.35 if is_consonant else (0.35 * (1.0 - index_strength)))
        raw_val = (synth * cur_env * cur_voiced * 0.92) + articulation

        # Warm analog low-pass smoothing + soft saturation
        lp_state += (raw_val - lp_state) * lp_alpha
        shaped = math.tanh(lp_state * (1.25 + 0.35 * index_strength))
        out_ints[i] = max(-32767, min(32767, int(shaped * 30500.0)))

    with wave.open(out_wav, 'wb') as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(struct.pack('<' + 'h' * n, *out_ints))

if __name__ == '__main__':
    main()
`;

function convertVocalToInstrument({
  localPath,
  instrument = 'saxophone',
  semitone = 0,
  indexStrength = 0.75,
  consonantProtect = 0.33,
  customModelPath = '',
  customIndexPath = '',
  ffmpegRunner,
}) {
  const inputPath = validateAudioFilePath(localPath);
  const ff = resolveFfmpegTools(ffmpegRunner);
  if (!ff.available || !ff.ffmpegPath) {
    throw new Error('FFmpeg belum tersedia untuk konversi instrumen RVC.');
  }

  const safeInstrument = instrument === 'violin' ? 'violin' : 'saxophone';
  const safeSemitone = Math.max(-12, Math.min(12, Math.round(Number(semitone) || 0)));
  const safeIndex = Math.max(0, Math.min(1, Number.isFinite(Number(indexStrength)) ? Number(indexStrength) : 0.75));
  const safeProtect = Math.max(
    0,
    Math.min(0.5, Number.isFinite(Number(consonantProtect)) ? Number(consonantProtect) : 0.33)
  );

  // Validate optional custom RVC model/index paths
  let validatedModelPath = '';
  let validatedIndexPath = '';
  if (typeof customModelPath === 'string' && customModelPath.trim()) {
    const resolvedModel = path.resolve(customModelPath.trim());
    const ext = path.extname(resolvedModel).toLowerCase();
    if (!['.pth', '.onnx'].includes(ext) || !fs.existsSync(resolvedModel)) {
      throw new Error('Path model RVC (.pth/.onnx) tidak ditemukan atau tidak valid.');
    }
    validatedModelPath = resolvedModel;
  }
  if (typeof customIndexPath === 'string' && customIndexPath.trim()) {
    const resolvedIdx = path.resolve(customIndexPath.trim());
    if (path.extname(resolvedIdx).toLowerCase() !== '.index' || !fs.existsSync(resolvedIdx)) {
      throw new Error('Path file index RVC (.index) tidak ditemukan atau tidak valid.');
    }
    validatedIndexPath = resolvedIdx;
  }

  const jobId = `rvc_${safeInstrument}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const jobDir = ensureOverstemDir(jobId);
  const finalOutPath = path.join(jobDir, `vocal_to_${safeInstrument}_${safeSemitone >= 0 ? 'p' : 'm'}${Math.abs(safeSemitone)}st.wav`);

  const pythonBin = findPythonExecutable();
  const rvcCmd = findRvcCommand(pythonBin);

  // 1. Primary: Real Local RVC CLI when installed AND a matching .pth model is available
  let engine = 'rvc_acoustic_synth';
  let engineNote = '';
  let usedLocalRvc = false;

  if (rvcCmd && validatedModelPath) {
    try {
      const rvcArgs = [
        ...rvcCmd.prefixArgs,
        'cli',
        '-i',
        inputPath,
        '-o',
        finalOutPath,
        '-mp',
        validatedModelPath,
        '-pi',
        String(safeSemitone),
        '-ir',
        safeIndex.toFixed(2),
        '-pr',
        safeProtect.toFixed(2),
      ];
      if (validatedIndexPath) {
        rvcArgs.push('-ip', validatedIndexPath);
      }
      execFileSync(rvcCmd.bin, rvcArgs, {
        timeout: 300_000,
        windowsHide: true,
        stdio: 'pipe',
      });
      if (fs.existsSync(finalOutPath) && fs.statSync(finalOutPath).size > 256) {
        usedLocalRvc = true;
        engine = 'rvc_local';
        engineNote = `Konversi RVC lokal selesai menggunakan model ${path.basename(validatedModelPath)} (${safeSemitone >= 0 ? '+' : ''}${safeSemitone} st, index ${safeIndex.toFixed(2)}, proteksi ${safeProtect.toFixed(2)}).`;
      }
    } catch (err) {
      engineNote = `RVC lokal gagal (${String(err?.message || '').slice(0, 90)}), beralih ke mesin resintesis akustik ${safeInstrument === 'violin' ? 'Violin' : 'Saxophone'}.`;
    }
  }

  // 2. Built-in Pitch-Tracked Acoustic Saxophone / Violin Resynthesis Engine (Python 3 + FFmpeg formant polish)
  if (!usedLocalRvc) {
    const monoWavPath = path.join(jobDir, 'vocal_16k_mono.wav');
    const rawSynthPath = path.join(jobDir, 'synth_raw.wav');
    const scriptPath = path.join(jobDir, 'rvc_synth.py');

    // Downsample vocal to clean 16kHz mono for fast pitch tracking
    execFileSync(
      ff.ffmpegPath,
      ['-y', '-i', inputPath, '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', monoWavPath],
      { timeout: 120_000, windowsHide: true, stdio: 'pipe' }
    );

    if (pythonBin) {
      fs.writeFileSync(scriptPath, PYTHON_RVC_SYNTH_SCRIPT, 'utf8');
      execFileSync(
        pythonBin,
        [
          scriptPath,
          monoWavPath,
          rawSynthPath,
          safeInstrument,
          String(safeSemitone),
          safeIndex.toFixed(3),
          safeProtect.toFixed(3),
        ],
        { timeout: 240_000, windowsHide: true, stdio: 'pipe' }
      );
    } else {
      // Pure-FFmpeg pitch + instrument formant fallback if Python is absent
      const pitchMul = Math.pow(2, safeSemitone / 12);
      const targetRate = Math.round(44100 * pitchMul);
      const tempoFix = Math.max(0.5, Math.min(2.0, 1 / pitchMul));
      execFileSync(
        ff.ffmpegPath,
        [
          '-y',
          '-i',
          inputPath,
          '-af',
          `asetrate=${targetRate},aresample=44100,atempo=${tempoFix.toFixed(4)}`,
          '-ac',
          '1',
          '-ar',
          '44100',
          '-c:a',
          'pcm_s16le',
          rawSynthPath,
        ],
        { timeout: 120_000, windowsHide: true, stdio: 'pipe' }
      );
    }

    // Apply acoustic body resonance EQ + subtle stereo studio hall reverb via FFmpeg
    const bodyFilters =
      safeInstrument === 'violin'
        ? [
            'aresample=44100',
            'highpass=f=185',
            'equalizer=f=450:t=q:w=1.4:g=4.0',
            'equalizer=f=1050:t=q:w=1.6:g=3.0',
            'equalizer=f=2800:t=q:w=1.8:g=4.5',
            'equalizer=f=6500:t=q:w=1.5:g=2.0',
            'aecho=0.8:0.85:32|58:0.22|0.14',
            'pan=stereo|c0=c0|c1=c0',
            'stereotools=mlev=1.0:slev=1.15',
            'alimiter=limit=0.95',
          ].join(',')
        : [
            'aresample=44100',
            'highpass=f=120',
            'lowpass=f=7800',
            'equalizer=f=320:t=q:w=1.2:g=3.5',
            'equalizer=f=640:t=q:w=1.5:g=4.5',
            'equalizer=f=1450:t=q:w=1.6:g=4.0',
            'equalizer=f=3200:t=q:w=1.8:g=1.5',
            'aecho=0.82:0.86:28|54:0.20|0.12',
            'pan=stereo|c0=c0|c1=c0',
            'stereotools=mlev=1.0:slev=1.1',
            'alimiter=limit=0.95',
          ].join(',');

    execFileSync(
      ff.ffmpegPath,
      [
        '-y',
        '-i',
        rawSynthPath,
        '-af',
        bodyFilters,
        '-c:a',
        'pcm_s16le',
        '-ar',
        '44100',
        '-ac',
        '2',
        finalOutPath,
      ],
      { timeout: 180_000, windowsHide: true, stdio: 'pipe' }
    );

    if (!engineNote) {
      const label = safeInstrument === 'violin' ? 'Violin' : 'Saxophone';
      engineNote = `Konversi Vokal → ${label} selesai (${safeSemitone >= 0 ? '+' : ''}${safeSemitone} semitone, Index ${Math.round(safeIndex * 100)}%, Proteksi Konsonan ${Math.round(safeProtect * 100)}%). Anda juga dapat memuat model .pth/.index RVC lokal di PC Desktop.`;
    }
  }

  const registered = registerAudioOutput(finalOutPath, ffmpegRunner, `os_${safeInstrument}`);
  return {
    success: true,
    engine,
    engineNote,
    instrument: safeInstrument,
    semitone: safeSemitone,
    indexStrength: safeIndex,
    consonantProtect: safeProtect,
    ...registered,
  };
}

function mixAndExportStems({ tracks = [], outputName = 'Overstem_Mix', phaseInvertLR = false, ffmpegRunner }) {
  if (!Array.isArray(tracks) || tracks.length === 0) {
    throw new Error('Centang minimal 1 trek stem untuk dicampur dan diekspor.');
  }

  const ff = resolveFfmpegTools(ffmpegRunner);
  if (!ff.available || !ff.ffmpegPath) {
    throw new Error('FFmpeg belum tersedia untuk mixing & ekspor MP3 320k.');
  }

  const activeTracks = tracks
    .filter((t) => t && t.enabled !== false && typeof t.localPath === 'string' && t.localPath.trim())
    .map((t) => ({
      id: String(t.id || 'track'),
      label: String(t.label || 'Track'),
      localPath: validateAudioFilePath(t.localPath),
      volume: Math.max(0, Math.min(2.0, Number.isFinite(Number(t.volume)) ? Number(t.volume) : 1.0)),
    }));

  if (activeTracks.length === 0) {
    throw new Error('Tidak ada trek aktif yang valid untuk dicampur. Centang minimal 1 trek terlebih dahulu.');
  }

  const usePhaseInvertLR = Boolean(phaseInvertLR);
  const safeBase = sanitizeStemFilename(outputName, 'Overstem_Mix');
  const jobDir = ensureOverstemDir(`mix_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`);
  const outMp3Path = path.join(jobDir, `${safeBase}_320k.mp3`);

  const ffArgs = ['-y', '-threads', '1', '-filter_complex_threads', '1'];
  for (const tr of activeTracks) {
    ffArgs.push('-i', tr.localPath);
  }

  const filterParts = [];
  const mixInputs = [];
  activeTracks.forEach((tr, idx) => {
    const label = `t${idx}`;
    filterParts.push(
      `[${idx}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,volume=${tr.volume.toFixed(3)},asetnsamples=n=1024:p=0[${label}]`
    );
    mixInputs.push(`[${label}]`);
  });

  const postMixFilters = usePhaseInvertLR
    ? 'pan=stereo|c0=0.5*c0+0.5*c1|c1=-0.5*c0-0.5*c1,alimiter=limit=0.96:attack=5:release=50,pan=stereo|c0=0.5*c0-0.5*c1|c1=0.5*c1-0.5*c0'
    : 'alimiter=limit=0.96:attack=5:release=50';

  if (activeTracks.length === 1) {
    filterParts.push(`${mixInputs[0]}${postMixFilters}[mixed]`);
  } else {
    filterParts.push(
      `${mixInputs.join('')}amix=inputs=${activeTracks.length}:duration=longest:dropout_transition=0:normalize=0,${postMixFilters}[mixed]`
    );
  }

  ffArgs.push(
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    '[mixed]',
    '-map_metadata',
    '-1',
    '-c:a',
    'libmp3lame',
    ...(usePhaseInvertLR ? ['-joint_stereo', '0'] : []),
    '-b:a',
    '320k',
    '-ar',
    '44100',
    '-ac',
    '2',
    outMp3Path
  );

  execFileSync(ff.ffmpegPath, ffArgs, {
    timeout: 300_000,
    windowsHide: true,
    stdio: 'pipe',
  });

  if (usePhaseInvertLR) {
    const outStats = measureStereoMidSide(outMp3Path, ff.ffmpegPath);
    if (outStats.probed && outStats.overallDb < -36) {
      // Tracks summed to anti-phase (L = -R): preserve Side signal directly with 180-deg L = -R polarity
      const anyAudible = activeTracks.some((tr) => measureStereoMidSide(tr.localPath, ff.ffmpegPath).overallDb > -48);
      if (anyAudible) {
        const rescueSideFilters = [...filterParts.slice(0, -1)];
        const sidePostMix =
          'pan=stereo|c0=0.5*c0-0.5*c1|c1=0.5*c1-0.5*c0,alimiter=limit=0.96:attack=5:release=50,pan=stereo|c0=0.5*c0-0.5*c1|c1=0.5*c1-0.5*c0';
        if (activeTracks.length === 1) {
          rescueSideFilters.push(`${mixInputs[0]}${sidePostMix}[mixed]`);
        } else {
          rescueSideFilters.push(
            `${mixInputs.join('')}amix=inputs=${activeTracks.length}:duration=longest:dropout_transition=0:normalize=0,${sidePostMix}[mixed]`
          );
        }
        const rescueArgs = ['-y', '-threads', '1', '-filter_complex_threads', '1'];
        for (const tr of activeTracks) {
          rescueArgs.push('-i', tr.localPath);
        }
        rescueArgs.push(
          '-filter_complex',
          rescueSideFilters.join(';'),
          '-map',
          '[mixed]',
          '-map_metadata',
          '-1',
          '-c:a',
          'libmp3lame',
          '-joint_stereo',
          '0',
          '-b:a',
          '320k',
          '-ar',
          '44100',
          '-ac',
          '2',
          outMp3Path
        );
        execFileSync(ff.ffmpegPath, rescueArgs, {
          timeout: 300_000,
          windowsHide: true,
          stdio: 'pipe',
        });
      }
    }
  }

  const registered = registerAudioOutput(outMp3Path, ffmpegRunner, 'os_mix');
  return {
    success: true,
    bitrate: '320k',
    phaseInvertLR: usePhaseInvertLR,
    mixedTrackCount: activeTracks.length,
    mixedTrackLabels: activeTracks.map((t) => t.label),
    ...registered,
  };
}

function prepareAudioForGeminiTranscribe(localPath, ffmpegRunner) {
  const inputPath = validateAudioFilePath(localPath);
  const ff = resolveFfmpegTools(ffmpegRunner);
  const stat = fs.statSync(inputPath);
  const ext = path.extname(inputPath).toLowerCase();

  // If already compact MP3 under 7 MB, read directly; otherwise transcode to compact 64k mono MP3 for fast Gemini inlineData
  if (ext === '.mp3' && stat.size <= 7 * 1024 * 1024) {
    return {
      audioPath: inputPath,
      mimeType: 'audio/mp3',
      cleanup: () => {},
    };
  }

  if (!ff.available || !ff.ffmpegPath) {
    if (stat.size > 14 * 1024 * 1024) {
      throw new Error('Ukuran file audio terlalu besar (>14MB) dan FFmpeg tidak tersedia untuk kompresi transkripsi.');
    }
    const mimeMap = {
      '.mp3': 'audio/mp3',
      '.wav': 'audio/wav',
      '.m4a': 'audio/mp4',
      '.aac': 'audio/aac',
      '.flac': 'audio/flac',
      '.ogg': 'audio/ogg',
    };
    return {
      audioPath: inputPath,
      mimeType: mimeMap[ext] || 'audio/mp3',
      cleanup: () => {},
    };
  }

  const tmpDir = ensureOverstemDir('gemini_audio');
  const tmpMp3 = path.join(tmpDir, `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.mp3`);
  // Limit to first 10 minutes max at 48k mono (~3.6 MB) — crisp speech/singing clarity for Gemini
  execFileSync(
    ff.ffmpegPath,
    [
      '-y',
      '-i',
      inputPath,
      '-t',
      '600',
      '-vn',
      '-ac',
      '1',
      '-ar',
      '16000',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '48k',
      tmpMp3,
    ],
    { timeout: 120_000, windowsHide: true, stdio: 'pipe' }
  );

  return {
    audioPath: tmpMp3,
    mimeType: 'audio/mp3',
    cleanup: () => {
      try {
        if (fs.existsSync(tmpMp3)) fs.unlinkSync(tmpMp3);
      } catch {}
    },
  };
}

function measureMonoRmsPeak(filePath, ffmpegBin) {
  const fallback = { rmsDb: -18, peakDb: -2, probed: false };
  if (!ffmpegBin || !filePath || !fs.existsSync(filePath)) return fallback;
  try {
    const res = spawnSync(
      ffmpegBin,
      [
        '-hide_banner',
        '-threads',
        '1',
        '-filter_complex_threads',
        '1',
        '-vn',
        '-i',
        filePath,
        '-af',
        'atrim=0:90,astats=measure_overall=RMS_level+Peak_level:measure_perchannel=none:reset=0',
        '-f',
        'null',
        '-',
      ],
      { encoding: 'utf8', timeout: 30000, windowsHide: true }
    );
    const txt = String(res.stderr || '');
    const parseDb = (raw, def) => {
      if (!raw || /inf/i.test(raw)) return def;
      const v = parseFloat(raw);
      return Number.isFinite(v) ? v : def;
    };
    const peakMatch = txt.match(/Overall[\s\S]*?Peak level dB:\s*([-\d.infINF]+)/);
    const rmsMatch = txt.match(/Overall[\s\S]*?RMS level dB:\s*([-\d.infINF]+)/);
    if (!peakMatch && !rmsMatch) return fallback;
    return {
      rmsDb: parseDb(rmsMatch?.[1], -120),
      peakDb: parseDb(peakMatch?.[1], -120),
      probed: true,
    };
  } catch {
    return fallback;
  }
}

function computeCalibratedLinearGain({ rmsDb, peakDb, targetRmsDb, maxPeakDb }) {
  if (!Number.isFinite(rmsDb) || rmsDb <= -95) return 1.0;
  let gainDb = targetRmsDb - rmsDb;
  if (Number.isFinite(peakDb) && peakDb > -95 && peakDb + gainDb > maxPeakDb) {
    gainDb = maxPeakDb - peakDb;
  }
  gainDb = Math.max(-30, Math.min(18, gainDb));
  return Math.pow(10, gainDb / 20);
}

function parsePerChannelAstats(txt) {
  const parseDb = (raw, def) => {
    if (!raw || /inf/i.test(raw)) return def;
    const v = parseFloat(raw);
    return Number.isFinite(v) ? v : def;
  };
  const ch1 = txt.match(/Channel:\s*1[\s\S]*?Peak level dB:\s*([-\d.infINF]+)[\s\S]*?RMS level dB:\s*([-\d.infINF]+)/);
  const ch2 = txt.match(/Channel:\s*2[\s\S]*?Peak level dB:\s*([-\d.infINF]+)[\s\S]*?RMS level dB:\s*([-\d.infINF]+)/);
  const ov = txt.match(/Overall[\s\S]*?Peak level dB:\s*([-\d.infINF]+)[\s\S]*?RMS level dB:\s*([-\d.infINF]+)/);
  return {
    ch1: {
      peakDb: parseDb(ch1?.[1], -120),
      rmsDb: parseDb(ch1?.[2], -120),
      probed: Boolean(ch1),
    },
    ch2: {
      peakDb: parseDb(ch2?.[1], -120),
      rmsDb: parseDb(ch2?.[2], -120),
      probed: Boolean(ch2),
    },
    overall: {
      peakDb: parseDb(ov?.[1], -120),
      rmsDb: parseDb(ov?.[2], -120),
      probed: Boolean(ov),
    },
  };
}

async function processAudioStudioAntiFingerprintAsync({
  localPath,
  originalFilename = 'track.mp3',
  vocalStemPath = '',
  drumsStemPath = '',
  bassStemPath = '',
  otherStemPath = '',
  musicStemPaths = [],
  cachedSeparationEngine = '',
  engineMode = 'fast_dsp',
  presetLabel = 'Custom',
  vocalMode = 'original_harmonic_0st',
  musicVolume = 1.0,
  vocalVolume = 1.0,
  keyTranspose = 1.5,
  tempoStretch = 1.065,
  dspCloaking = 'extreme_cloak',
  phasePolarityMode = 'split_drums_mid',
  introTrimSec = 0,
  vocalFormant = 1.0,
  targetBitrateKbps = 160,
  outputName = 'Audio_Studio_Siap_Suno',
  ffmpegRunner,
  onProgress,
  signal,
}) {
  const report = (pct, text) => {
    if (typeof onProgress === 'function') {
      try {
        onProgress(pct, text);
      } catch {}
    }
  };

  const inputPath = validateAudioFilePath(localPath);
  const ff = resolveFfmpegTools(ffmpegRunner);
  if (!ff.available || !ff.ffmpegPath) {
    throw new Error('FFmpeg belum tersedia untuk memproses Audio Studio Anti-Fingerprint.');
  }

  const safeVocalMode = vocalMode === 'original_harmonic_0st' ? 'original_harmonic_0st' : 'default_stereo';
  const safeMusicVol = Math.max(0, Math.min(1.5, Number.isFinite(Number(musicVolume)) ? Number(musicVolume) : 1.0));
  const safeVocalVol = Math.max(0, Math.min(1.5, Number.isFinite(Number(vocalVolume)) ? Number(vocalVolume) : 1.0));
  const safeKey = Math.max(-2.0, Math.min(2.0, Number.isFinite(Number(keyTranspose)) ? Number(keyTranspose) : 0));
  const safeTempo = Math.max(0.5, Math.min(2.0, Number.isFinite(Number(tempoStretch)) ? Number(tempoStretch) : 1.0));
  const safeTrimReq = Math.max(0, Math.min(16, Number.isFinite(Number(introTrimSec)) ? Number(introTrimSec) : 0));
  const safeFormant = Math.max(0.88, Math.min(1.12, Number.isFinite(Number(vocalFormant)) ? Number(vocalFormant) : 1.0));
  const parsedBitrate = Math.round(Number(targetBitrateKbps) || 160);
  const safeBitrateKbps = Math.max(96, Math.min(320, parsedBitrate));
  const bitrateFlag = `${safeBitrateKbps}k`;
  const requestedEngineMode =
    engineMode === 'demucs' ? 'demucs' : engineMode === 'auto' ? 'auto' : 'fast_dsp';

  const validPolarityModes = new Set(['split_drums_mid', 'invert_lr_full', 'invert_lr_side', 'normal_stereo']);
  const safePolarityMode = validPolarityModes.has(String(phasePolarityMode))
    ? String(phasePolarityMode)
    : 'split_drums_mid';

  const validCloaks = new Set([
    'clean_studio',
    'acoustic_dither',
    'phase_invert_drum',
    'harmonic_formant',
    'vocal_doubler_chorus',
    'extreme_cloak',
  ]);
  const safeCloak = validCloaks.has(String(dspCloaking)) ? String(dspCloaking) : 'extreme_cloak';

  report(5, 'Memeriksa durasi & karakteristik audio...');
  const sourceDuration = probeDurationSec(inputPath, ffmpegRunner);
  const effectiveTrim = sourceDuration <= 0 || sourceDuration <= safeTrimReq + 2 ? 0 : safeTrimReq;

  const tryValidatePath = (p) => {
    if (typeof p !== 'string' || !p.trim()) return '';
    try {
      return validateAudioFilePath(p);
    } catch {
      return '';
    }
  };

  // Resolve cached/provided Demucs 4 stems if available
  let validVocalStem = tryValidatePath(vocalStemPath);
  let validDrumsStem = tryValidatePath(drumsStemPath);
  let validBassStem = tryValidatePath(bassStemPath);
  let validOtherStem = tryValidatePath(otherStemPath);

  if ((!validDrumsStem || !validBassStem || !validOtherStem) && Array.isArray(musicStemPaths) && musicStemPaths.length >= 3) {
    validDrumsStem = validDrumsStem || tryValidatePath(musicStemPaths[0]);
    validBassStem = validBassStem || tryValidatePath(musicStemPaths[1]);
    validOtherStem = validOtherStem || tryValidatePath(musicStemPaths[2]);
  }

  let autoSeparatedResult = null;
  let separationEngine = cachedSeparationEngine === 'demucs' ? 'demucs' : 'turbo_dsp';
  let isTrueDemucsStems = cachedSeparationEngine === 'demucs';
  let separationNote =
    'Turbo DSP Split-Phase G1 Pro aktif — resintesis cepat 1-pass langsung dari audio sumber.';

  if (validVocalStem && validDrumsStem && validBassStem && validOtherStem) {
    if (!cachedSeparationEngine) {
      try {
        const parentDir = path.dirname(validVocalStem);
        if (fs.existsSync(path.join(parentDir, 'demucs_out'))) {
          isTrueDemucsStems = true;
          separationEngine = 'demucs';
        }
      } catch {}
    }
    if (isTrueDemucsStems) {
      separationNote = 'Menggunakan 4 stem AI Demucs yang sudah siap untuk Split-Phase G1 Pro.';
    }
  } else {
    // Check stem cache for Demucs stems matching this input file
    const demucsCacheHit = stemSeparationCache.get(`${buildFileSignature(inputPath)}:demucs`);
    if (
      demucsCacheHit &&
      demucsCacheHit.stemPaths &&
      ['vocals', 'drums', 'bass', 'other'].every((k) => demucsCacheHit.stemPaths[k] && fs.existsSync(demucsCacheHit.stemPaths[k]))
    ) {
      validVocalStem = demucsCacheHit.stemPaths.vocals;
      validDrumsStem = demucsCacheHit.stemPaths.drums;
      validBassStem = demucsCacheHit.stemPaths.bass;
      validOtherStem = demucsCacheHit.stemPaths.other;
      separationEngine = 'demucs';
      isTrueDemucsStems = true;
      separationNote = 'Menggunakan 4 stem AI Demucs dari cache instan.';
    } else if (requestedEngineMode === 'demucs') {
      const eng = detectOverstemEngines(ffmpegRunner);
      if (eng.demucsAvailable) {
        autoSeparatedResult = await separateStemsAsync({
          localPath: inputPath,
          originalFilename: originalFilename || path.basename(inputPath),
          ffmpegRunner,
          signal,
          onProgress: (pct, text) => {
            report(Math.max(8, Math.min(62, Math.round(8 + pct * 0.54))), text);
          },
        });
        validVocalStem = autoSeparatedResult.stems.vocals.localPath;
        validDrumsStem = autoSeparatedResult.stems.drums.localPath;
        validBassStem = autoSeparatedResult.stems.bass.localPath;
        validOtherStem = autoSeparatedResult.stems.other.localPath;
        separationEngine = autoSeparatedResult.engine || 'ffmpeg_spectral';
        isTrueDemucsStems = separationEngine === 'demucs';
        separationNote = autoSeparatedResult.engineNote || 'Pemisahan 4 stem selesai.';
      }
    }
  }

  // If caller chose Turbo DSP (or Demucs is unavailable), bypass unused 4-stem WAV creation completely!
  const dspBasePct = isTrueDemucsStems && autoSeparatedResult ? 64 : 12;

  const buildFormantFilters = (formantVal) => {
    const diff = formantVal - 1.0;
    if (Math.abs(diff) < 0.008) {
      return [];
    }
    const scale = Math.min(1.0, Math.abs(diff) / 0.12);
    const f1Shift = Math.round(540 * formantVal);
    const f2Shift = Math.round(1580 * formantVal);
    const f3Shift = Math.round(2850 * formantVal);
    const boostMain = (2.6 * scale).toFixed(2);
    const cutOrig = (-2.0 * scale).toFixed(2);
    if (diff > 0) {
      return [
        `equalizer=f=420:t=q:w=1.2:g=${cutOrig}`,
        `equalizer=f=${f1Shift}:t=q:w=1.2:g=${boostMain}`,
        `equalizer=f=${f2Shift}:t=q:w=1.3:g=${boostMain}`,
        `equalizer=f=${f3Shift}:t=q:w=1.3:g=${(1.8 * scale).toFixed(2)}`,
      ];
    }
    return [
      `equalizer=f=2900:t=q:w=1.2:g=${cutOrig}`,
      `equalizer=f=300:t=q:w=1.2:g=${(2.4 * scale).toFixed(2)}`,
      `equalizer=f=${f1Shift}:t=q:w=1.2:g=${boostMain}`,
      `equalizer=f=${f2Shift}:t=q:w=1.3:g=${(1.8 * scale).toFixed(2)}`,
    ];
  };

  const pitchMul = Math.pow(2, safeKey / 12);
  const totalTempo = safeTempo / pitchMul;
  const buildPitchTempoFilters = () => {
    const out = [];
    if (Math.abs(safeKey) >= 0.01) {
      const targetRate = Math.max(22050, Math.min(96000, Math.round(44100 * pitchMul)));
      out.push(`asetrate=${targetRate}`, 'aresample=44100');
    }
    if (Math.abs(totalTempo - 1.0) >= 0.0005) {
      let rem = totalTempo;
      while (rem > 2.0) {
        out.push('atempo=2.0');
        rem /= 2.0;
      }
      while (rem < 0.5) {
        out.push('atempo=0.5');
        rem /= 0.5;
      }
      out.push(`atempo=${rem.toFixed(5)}`);
    }
    return out;
  };

  const buildDspCloak = () => {
    switch (safeCloak) {
      case 'acoustic_dither':
        return {
          filters: [
            'allpass=f=420:t=q:w=1.0',
            'allpass=f=1950:t=q:w=1.0',
            'equalizer=f=320:t=q:w=1.4:g=-0.8',
            'equalizer=f=2600:t=q:w=1.4:g=0.9',
          ],
          ditherAmplitude: 0.0009,
        };
      case 'phase_invert_drum':
        return {
          filters: [
            'allpass=f=340:t=q:w=1.1',
            'allpass=f=1650:t=q:w=1.1',
            'allpass=f=4800:t=q:w=1.0',
            'equalizer=f=260:t=q:w=1.4:g=-1.0',
            'equalizer=f=2400:t=q:w=1.4:g=1.2',
          ],
          ditherAmplitude: 0,
        };
      case 'harmonic_formant':
        return {
          filters: [
            'allpass=f=520:t=q:w=1.1',
            'allpass=f=2100:t=q:w=1.1',
            'equalizer=f=380:t=q:w=1.4:g=-1.2',
            'equalizer=f=1150:t=q:w=1.5:g=1.4',
            'equalizer=f=3100:t=q:w=1.4:g=1.2',
          ],
          ditherAmplitude: 0,
        };
      case 'vocal_doubler_chorus':
        return {
          filters: [
            'allpass=f=480:t=q:w=1.1',
            'allpass=f=2300:t=q:w=1.1',
            'aecho=0.88:0.90:13:0.12',
            'equalizer=f=400:t=q:w=1.4:g=-0.9',
            'equalizer=f=2500:t=q:w=1.4:g=1.1',
          ],
          ditherAmplitude: 0,
        };
      case 'extreme_cloak':
        return {
          filters: [
            'allpass=f=280:t=q:w=1.1',
            'allpass=f=820:t=q:w=1.1',
            'allpass=f=2150:t=q:w=1.1',
            'allpass=f=5400:t=q:w=1.0',
          ],
          ditherAmplitude: 0,
        };
      case 'clean_studio':
      default:
        return {
          filters: [
            'allpass=f=620:t=q:w=1.0',
            'allpass=f=2900:t=q:w=1.0',
          ],
          ditherAmplitude: 0,
        };
    }
  };

  const safeBase = sanitizeStemFilename(outputName, 'Audio_Studio_Siap_Suno');
  const keyTag = `${safeKey >= 0 ? '' : 'm'}${Math.abs(safeKey).toFixed(1)}st`;
  const cloakTag = safeCloak === 'extreme_cloak' ? 'extreme' : safeCloak;
  const jobDir = ensureOverstemDir(`studio_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`);
  const outMp3Path = path.join(
    jobDir,
    `${safeBase}_${keyTag}_${safeTempo.toFixed(3)}x_${cloakTag}_SiapSuno_${safeBitrateKbps}k.mp3`
  );

  // Fast input demuxer seek (-ss before -i) + smooth micro-fade-in avoids decoding trimmed intro frames
  const inputFadeChain = effectiveTrim > 0 ? ['afade=t=in:st=0:d=0.12'] : [];
  const trimChain =
    effectiveTrim > 0
      ? [`atrim=start=${effectiveTrim.toFixed(2)}`, 'asetpts=PTS-STARTPTS', 'afade=t=in:st=0:d=0.12']
      : [];

  const formantFilters = buildFormantFilters(safeFormant);
  const pitchTempoFilters = buildPitchTempoFilters();
  const cloakCfg = buildDspCloak();

  report(dspBasePct, 'Menganalisis profil stereo & headroom...');
  const inputStats = await measureStereoMidSideAsync(inputPath, ff.ffmpegPath, 22, signal);
  const inputPhaseFix = inputStats.isAntiPhase ? ['pan=stereo|c0=c0|c1=-1*c1'] : [];
  const collapseSideToMono = safePolarityMode === 'split_drums_mid' || safePolarityMode === 'invert_lr_full';
  const ultraPressMusic = !(safePolarityMode === 'normal_stereo' && safeCloak === 'clean_studio');

  // Helper: build the Side Bus & Mid Drums filter graph cleanly for any input prefix (ss/t)
  const buildBusFilterParts = () => {
    const parts = [];
    if (isTrueDemucsStems) {
      // 0=vocals, 1=drums, 2=bass, 3=other
      const vocalChain = [
        'aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo',
        ...inputFadeChain,
        'highpass=f=110:poles=2',
        'lowpass=f=14500:poles=2',
        ...formantFilters,
        ...(ultraPressMusic ? ['equalizer=f=420:t=q:w=1.1:g=1.2'] : []),
        `volume=${(safeVocalVol * (ultraPressMusic ? 1.25 : 1.0)).toFixed(3)}`,
        'asetnsamples=n=1024:p=0',
      ];
      parts.push(`[0:a]${vocalChain.join(',')}[voc]`);

      const bassGain = ultraPressMusic ? safeMusicVol * 0.08 : safeMusicVol;
      const bassChain = ultraPressMusic
        ? [
            'aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo',
            ...inputFadeChain,
            'highpass=f=80:poles=2',
            'lowpass=f=160:poles=2',
            `volume=${bassGain.toFixed(4)}`,
            'asetnsamples=n=1024:p=0',
          ]
        : [
            'aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo',
            ...inputFadeChain,
            'highpass=f=35:poles=2',
            'lowpass=f=280:poles=2',
            `volume=${bassGain.toFixed(4)}`,
            'asetnsamples=n=1024:p=0',
          ];
      parts.push(`[2:a]${bassChain.join(',')}[bas]`);

      const otherGain = ultraPressMusic ? safeMusicVol * 0.28 : safeMusicVol;
      const otherChain = ultraPressMusic
        ? [
            'aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo',
            ...inputFadeChain,
            'highpass=f=190:poles=2',
            'lowpass=f=3600:poles=2',
            'acompressor=threshold=-28dB:ratio=4.5:attack=6:release=180:makeup=1.0',
            `volume=${otherGain.toFixed(4)}`,
            'asetnsamples=n=1024:p=0',
          ]
        : [
            'aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo',
            ...inputFadeChain,
            'highpass=f=85:poles=2',
            'lowpass=f=16000:poles=2',
            `volume=${otherGain.toFixed(4)}`,
            'asetnsamples=n=1024:p=0',
          ];
      parts.push(`[3:a]${otherChain.join(',')}[oth]`);

      const sidePost = [
        ...pitchTempoFilters,
        ...cloakCfg.filters,
        'highpass=f=90:poles=2',
        'lowpass=f=14500:poles=2',
        ...(collapseSideToMono ? ['pan=mono|c0=0.5*c0+0.5*c1'] : []),
      ];
      parts.push(
        `[voc][bas][oth]amix=inputs=3:duration=longest:dropout_transition=0:normalize=0,${sidePost.join(',')}[side_bus]`
      );

      const drumsChain = [
        'aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo',
        ...inputFadeChain,
        'highpass=f=45:poles=2',
        'lowpass=f=9500:poles=2',
        ...(safeCloak === 'phase_invert_drum' ? ['equalizer=f=68:t=q:w=1.3:g=2.0'] : []),
        ...pitchTempoFilters,
        ...(safePolarityMode === 'split_drums_mid' ? ['pan=mono|c0=0.5*c0+0.5*c1'] : []),
      ];
      parts.push(`[1:a]${drumsChain.join(',')}[mid_drums]`);
    } else {
      // Single-input Turbo DSP Split-Phase (reads ONLY 0:a directly — zero stem WAV overhead!)
      parts.push(
        `[0:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,${[...inputPhaseFix, ...inputFadeChain].join(',')}${inputPhaseFix.length || inputFadeChain.length ? ',' : ''}asplit=2[src_s][src_d]`
      );

      if (ultraPressMusic) {
        const extraSideMusic = safeMusicVol > 0.35 ? (safeMusicVol - 0.35) * 0.22 : 0;
        const needGhost = extraSideMusic > 0.005;

        const vocalCoreChain = [
          'pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1',
          'highpass=f=155:poles=2',
          'highpass=f=135:poles=2',
          'lowpass=f=11500:poles=2',
          'equalizer=f=380:t=q:w=1.0:g=2.2',
          'equalizer=f=2800:t=q:w=1.1:g=-2.5',
          'equalizer=f=6200:t=q:w=1.1:g=-2.5',
          ...formantFilters,
          `volume=${(safeVocalVol * 1.25).toFixed(3)}`,
          'asetnsamples=n=1024:p=0',
        ];
        const sideFallbackPost = [
          ...pitchTempoFilters,
          ...cloakCfg.filters,
          'highpass=f=110:poles=2',
          'lowpass=f=13500:poles=2',
          ...(collapseSideToMono ? ['pan=mono|c0=0.5*c0+0.5*c1'] : []),
        ];

        if (needGhost) {
          parts.push('[src_s]asplit=2[src_sv][src_sm]');
          parts.push(`[src_sv]${vocalCoreChain.join(',')}[voc_core]`);
          const ghostMusicChain = [
            'pan=stereo|c0=0.5*c0-0.5*c1|c1=0.5*c0-0.5*c1',
            'highpass=f=220:poles=2',
            'lowpass=f=2600:poles=2',
            'acompressor=threshold=-28dB:ratio=4.5:attack=6:release=180:makeup=1.0',
            `volume=${extraSideMusic.toFixed(4)}`,
            'asetnsamples=n=1024:p=0',
          ];
          parts.push(`[src_sm]${ghostMusicChain.join(',')}[mus_ghost]`);
          parts.push(
            `[voc_core][mus_ghost]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0,${sideFallbackPost.join(',')}[side_bus]`
          );
        } else {
          parts.push(`[src_s]${vocalCoreChain.join(',')},${sideFallbackPost.join(',')}[side_bus]`);
        }
      } else {
        const cleanStereoChain = [
          'highpass=f=45:poles=2',
          'lowpass=f=16000:poles=2',
          ...formantFilters,
          ...pitchTempoFilters,
          ...cloakCfg.filters,
          `volume=${Math.max(0.15, Math.min(1.5, (safeVocalVol + safeMusicVol) * 0.5)).toFixed(3)}`,
        ];
        parts.push(`[src_s]${cleanStereoChain.join(',')}[side_bus]`);
      }

      const refCenterDb = inputStats.isAntiPhase ? inputStats.sideDb : inputStats.midDb;
      const preKickGateDb =
        inputStats.probed && Number.isFinite(refCenterDb) && refCenterDb > -65
          ? Math.max(-14, Math.min(24, -18 - refCenterDb))
          : 0;
      const preKickGateLin = Math.pow(10, preKickGateDb / 20);

      const drumsFallbackChain = [
        'pan=mono|c0=0.5*c0+0.5*c1',
        'highpass=f=42:poles=2',
        'lowpass=f=100:poles=2',
        'lowpass=f=100:poles=2',
        'lowpass=f=105:poles=2',
        `volume=${preKickGateLin.toFixed(4)}`,
        'compand=attacks=0.025:decays=0.25:soft-knee=6:points=-80/-80|-42/-56|-26/-32|-14/-14|0/0:gain=1.0',
        ...(safeCloak === 'phase_invert_drum' ? ['equalizer=f=68:t=q:w=1.3:g=2.0'] : []),
        ...pitchTempoFilters,
        ...(safePolarityMode === 'split_drums_mid' ? [] : ['pan=stereo|c0=c0|c1=c0']),
      ];
      parts.push(`[src_d]${drumsFallbackChain.join(',')}[mid_drums]`);
    }
    return parts;
  };

  const buildInputs = (extraInputFlags = []) => {
    const ssFlags = effectiveTrim > 0 ? ['-ss', effectiveTrim.toFixed(2)] : [];
    const perInputPrefix = [...ssFlags, ...extraInputFlags, '-vn'];
    if (isTrueDemucsStems) {
      return [
        ...perInputPrefix, '-i', validVocalStem,
        ...perInputPrefix, '-i', validDrumsStem,
        ...perInputPrefix, '-i', validBassStem,
        ...perInputPrefix, '-i', validOtherStem,
      ];
    }
    return [...perInputPrefix, '-i', inputPath];
  };

  // -----------------------------------------------------------------------
  // FAST CALIBRATION WINDOW (45s null pass -> zero temp WAV disk writes!)
  // -----------------------------------------------------------------------
  report(dspBasePct + 6, 'Kalibrasi headroom & polaritas fase...');
  const calParts = buildBusFilterParts();
  let sideStats = { rmsDb: -18, peakDb: -2, probed: false };
  let midStats = { rmsDb: -26, peakDb: -6, probed: false };
  let sideBusIsMono = false;

  if (safePolarityMode === 'invert_lr_side') {
    calParts.push('[mid_drums]anullsink');
    calParts.push(
      '[side_bus]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,asplit=2[sb_o][sb_ms]'
    );
    calParts.push(
      '[sb_ms]pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0-0.5*c1,astats=measure_overall=none:measure_perchannel=RMS_level:reset=0[ms_out]'
    );
    calParts.push(
      '[sb_o]astats=measure_overall=RMS_level+Peak_level:measure_perchannel=none:reset=0[o_out]'
    );
    const { stderr: calErr } = await execFileAsync(
      ff.ffmpegPath,
      [
        '-hide_banner',
        '-threads',
        '0',
        '-filter_complex_threads',
        '0',
        ...buildInputs(['-t', '45']),
        '-filter_complex',
        calParts.join(';'),
        '-map',
        '[o_out]',
        '-f',
        'null',
        '-',
        '-map',
        '[ms_out]',
        '-f',
        'null',
        '-',
      ],
      { timeout: 60_000, signal }
    );
    const parsed = parsePerChannelAstats(calErr);
    sideStats = parsed.overall;
    const msParsed = parseStereoMidSideStderr(calErr);
    sideBusIsMono =
      msParsed.probed && (msParsed.sideDb < -44 || msParsed.sideDb < msParsed.midDb - 16);
  } else {
    calParts.push(
      '[side_bus]pan=mono|c0=0.5*c0+0.5*c1,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=mono[cal_s]'
    );
    calParts.push(
      '[mid_drums]pan=mono|c0=0.5*c0+0.5*c1,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=mono[cal_m]'
    );
    calParts.push(
      '[cal_s][cal_m]amerge=inputs=2,astats=measure_overall=none:measure_perchannel=RMS_level+Peak_level:reset=0[cal_out]'
    );
    const { stderr: calErr } = await execFileAsync(
      ff.ffmpegPath,
      [
        '-hide_banner',
        '-threads',
        '0',
        '-filter_complex_threads',
        '0',
        ...buildInputs(['-t', '45']),
        '-filter_complex',
        calParts.join(';'),
        '-map',
        '[cal_out]',
        '-f',
        'null',
        '-',
      ],
      { timeout: 60_000, signal }
    );
    const parsed = parsePerChannelAstats(calErr);
    sideStats = parsed.ch1;
    midStats = parsed.ch2;
  }

  // -----------------------------------------------------------------------
  // SINGLE-PASS DIRECT MP3 RENDER (-threads 0, -compression_level 7)
  // -----------------------------------------------------------------------
  report(dspBasePct + 14, `Merender audio Siap Suno (MP3 ${safeBitrateKbps} kbps)...`);
  const effectiveOutDur = Math.max(5, (sourceDuration > 0 ? Math.max(5, sourceDuration - effectiveTrim) : 260) / safeTempo);
  const finiteDitherDur = (effectiveOutDur + 4).toFixed(2);
  const renderParts = buildBusFilterParts();

  if (safePolarityMode === 'split_drums_mid') {
    const sideGain = computeCalibratedLinearGain({
      rmsDb: sideStats.rmsDb,
      peakDb: sideStats.peakDb,
      targetRmsDb: -27.2,
      maxPeakDb: -8.5,
    });
    const midGain = computeCalibratedLinearGain({
      rmsDb: midStats.rmsDb,
      peakDb: midStats.peakDb,
      targetRmsDb: -43.5,
      maxPeakDb: -18.5,
    });

    renderParts.push(
      `[side_bus]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=mono,volume=${sideGain.toFixed(5)},asetnsamples=n=1024:p=0[s_cal]`
    );
    renderParts.push(
      `[mid_drums]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=mono,volume=${midGain.toFixed(5)},asetnsamples=n=1024:p=0[m_cal]`
    );

    let sFinalLabel = 's_cal';
    if (cloakCfg.ditherAmplitude > 0) {
      renderParts.push(
        `anoisesrc=color=pink:amplitude=${cloakCfg.ditherAmplitude.toFixed(5)}:sample_rate=44100:d=${finiteDitherDur},highpass=f=80,lowpass=f=14000,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=mono,asetnsamples=n=1024:p=0[dith]`
      );
      renderParts.push(
        `[s_cal][dith]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,asetnsamples=n=1024:p=0[s_dith]`
      );
      sFinalLabel = 's_dith';
    }

    renderParts.push(
      `[${sFinalLabel}][m_cal]amerge=inputs=2,pan=stereo|c0=c0+c1|c1=-1*c0+c1,alimiter=limit=0.92:attack=5:release=50[final]`
    );
  } else if (safePolarityMode === 'invert_lr_full') {
    const sideGain = computeCalibratedLinearGain({
      rmsDb: sideStats.rmsDb,
      peakDb: sideStats.peakDb,
      targetRmsDb: -24.5,
      maxPeakDb: -5.2,
    });
    const drumGain = isTrueDemucsStems
      ? computeCalibratedLinearGain({
          rmsDb: midStats.rmsDb,
          peakDb: midStats.peakDb,
          targetRmsDb: -27.5,
          maxPeakDb: -7.5,
        })
      : 0;

    if (isTrueDemucsStems && drumGain > 0) {
      renderParts.push(
        `[side_bus]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=mono,volume=${sideGain.toFixed(5)},asetnsamples=n=1024:p=0[s_cal]`
      );
      renderParts.push(
        `[mid_drums]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,pan=mono|c0=0.5*c0+0.5*c1,volume=${drumGain.toFixed(5)},asetnsamples=n=1024:p=0[d_cal]`
      );
      renderParts.push(
        `[s_cal][d_cal]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0,pan=stereo|c0=c0|c1=-1*c0,alimiter=limit=0.92:attack=5:release=50[final]`
      );
    } else {
      renderParts.push('[mid_drums]anullsink');
      renderParts.push(
        `[side_bus]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=mono,volume=${sideGain.toFixed(5)},pan=stereo|c0=c0|c1=-1*c0,alimiter=limit=0.92:attack=5:release=50[final]`
      );
    }
  } else if (safePolarityMode === 'invert_lr_side') {
    renderParts.push('[mid_drums]anullsink');
    const oopsPan = sideBusIsMono
      ? 'pan=stereo|c0=0.5*c0+0.5*c1|c1=-0.5*c0-0.5*c1'
      : 'pan=stereo|c0=0.5*c0-0.5*c1|c1=0.5*c1-0.5*c0';
    const sideGain = computeCalibratedLinearGain({
      rmsDb: sideStats.rmsDb,
      peakDb: sideStats.peakDb,
      targetRmsDb: -24.5,
      maxPeakDb: -5.2,
    });
    renderParts.push(
      `[side_bus]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,volume=${sideGain.toFixed(5)},${oopsPan},alimiter=limit=0.92:attack=5:release=50[final]`
    );
  } else {
    const sideGain = computeCalibratedLinearGain({
      rmsDb: sideStats.rmsDb,
      peakDb: sideStats.peakDb,
      targetRmsDb: -16.0,
      maxPeakDb: -1.5,
    });
    if (isTrueDemucsStems) {
      const drumGain = computeCalibratedLinearGain({
        rmsDb: midStats.rmsDb,
        peakDb: midStats.peakDb,
        targetRmsDb: -19.5,
        maxPeakDb: -3.0,
      });
      renderParts.push(
        `[side_bus]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,volume=${sideGain.toFixed(5)},asetnsamples=n=1024:p=0[s_cal]`
      );
      renderParts.push(
        `[mid_drums]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,volume=${drumGain.toFixed(5)},asetnsamples=n=1024:p=0[d_cal]`
      );
      renderParts.push(
        `[s_cal][d_cal]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0,alimiter=limit=0.95:attack=5:release=50[final]`
      );
    } else {
      renderParts.push('[mid_drums]anullsink');
      renderParts.push(
        `[side_bus]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,volume=${sideGain.toFixed(5)},alimiter=limit=0.95:attack=5:release=50[final]`
      );
    }
  }

  const useDiscreteStereo = safePolarityMode !== 'normal_stereo';
  const startPct = dspBasePct + 14;
  await execFileAsync(
    ff.ffmpegPath,
    [
      '-y',
      '-threads',
      '0',
      '-filter_complex_threads',
      '0',
      ...buildInputs(),
      '-filter_complex',
      renderParts.join(';'),
      '-map',
      '[final]',
      '-map_metadata',
      '-1',
      '-c:a',
      'libmp3lame',
      ...(useDiscreteStereo ? ['-joint_stereo', '0'] : []),
      '-b:a',
      bitrateFlag,
      '-compression_level',
      '7',
      '-ar',
      '44100',
      '-ac',
      '2',
      outMp3Path,
    ],
    {
      timeout: 300_000,
      signal,
      onStderrChunk: (chunk) => {
        const m = [...chunk.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
        if (m.length > 0 && effectiveOutDur > 0) {
          const last = m[m.length - 1];
          const sec = parseInt(last[1], 10) * 3600 + parseInt(last[2], 10) * 60 + parseFloat(last[3]);
          const ratio = Math.min(1, Math.max(0, sec / effectiveOutDur));
          const pct = Math.min(95, Math.max(startPct, Math.round(startPct + ratio * (95 - startPct))));
          report(pct, `Merender audio Siap Suno... ${Math.round(ratio * 100)}%`);
        }
      },
    }
  );

  // Fast audible verification & deterministic rescue pass
  report(97, 'Verifikasi kejernihan & output akhir...');
  const outStats = await measureStereoMidSideAsync(outMp3Path, ff.ffmpegPath, 15, signal);
  const outSize = fs.existsSync(outMp3Path) ? fs.statSync(outMp3Path).size : 0;
  if (
    outSize < 256 ||
    (inputStats.probed && inputStats.overallDb > -48 && outStats.probed && outStats.overallDb < -44)
  ) {
    const rescuePan =
      safePolarityMode === 'normal_stereo'
        ? []
        : [
            inputStats.isAntiPhase
              ? 'pan=stereo|c0=0.5*c0-0.5*c1|c1=0.5*c1-0.5*c0'
              : 'pan=stereo|c0=0.5*c0+0.5*c1|c1=-0.5*c0-0.5*c1',
          ];
    const rescueChain = [
      'aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo',
      ...trimChain,
      ...pitchTempoFilters,
      'allpass=f=280:t=q:w=1.1',
      'allpass=f=2150:t=q:w=1.1',
      'highpass=f=40:poles=2',
      'lowpass=f=16000:poles=2',
      'volume=0.32',
      ...rescuePan,
      'alimiter=limit=0.92:attack=5:release=50',
    ].join(',');
    await execFileAsync(
      ff.ffmpegPath,
      [
        '-y',
        '-threads',
        '0',
        '-filter_complex_threads',
        '0',
        '-vn',
        '-i',
        inputPath,
        '-af',
        rescueChain,
        '-map_metadata',
        '-1',
        '-c:a',
        'libmp3lame',
        ...(useDiscreteStereo ? ['-joint_stereo', '0'] : []),
        '-b:a',
        bitrateFlag,
        '-compression_level',
        '7',
        '-ar',
        '44100',
        '-ac',
        '2',
        outMp3Path,
      ],
      { timeout: 300_000, signal }
    );
  }

  const phasePolarityLabel =
    safePolarityMode === 'split_drums_mid'
      ? 'Split-Phase G1 Pro (Drum Mid + Vokal/Musik 180° L=-R)'
      : safePolarityMode === 'invert_lr_full'
      ? 'Polaritas 180° Penuh (L = -R · Eliminasi Mono)'
      : safePolarityMode === 'invert_lr_side'
      ? 'Polaritas 180° Side-Only OOPS (L = -R)'
      : 'Stereo Normal';

  const registered = registerAudioOutput(outMp3Path, ffmpegRunner, 'os_studio');
  report(100, 'Audio Siap Suno selesai!');
  return {
    success: true,
    bitrate: `${safeBitrateKbps} kbps`,
    bitrateKbps: safeBitrateKbps,
    presetLabel,
    vocalMode: safeVocalMode,
    phasePolarityMode: safePolarityMode,
    phasePolarityLabel,
    usedSeparatedStems: isTrueDemucsStems,
    engineModeUsed: isTrueDemucsStems ? 'demucs' : 'fast_dsp',
    separationEngine,
    separationNote,
    resynthesisMode:
      safePolarityMode === 'split_drums_mid'
        ? 'Split-Phase G1 Pro (Drum Mid In-Phase + Vokal/Melodi 180° L=-R)'
        : safePolarityMode === 'normal_stereo'
        ? isTrueDemucsStems
          ? 'Resintesis Stereo Studio Jernih (4-Stem)'
          : 'Resintesis Stereo Studio Jernih (Turbo DSP)'
        : isTrueDemucsStems
        ? 'Resintesis 4-Stem + Polaritas 180° (L = -R · Anti-Mono)'
        : 'Resintesis Turbo DSP + Polaritas 180° (L = -R · Anti-Mono)',
    ...(autoSeparatedResult ? { stems: autoSeparatedResult.stems } : {}),
    appliedSettings: {
      musicVolume: safeMusicVol,
      vocalVolume: safeVocalVol,
      keyTranspose: safeKey,
      tempoStretch: safeTempo,
      dspCloaking: safeCloak,
      phasePolarityMode: safePolarityMode,
      introTrimSec: effectiveTrim,
      vocalFormant: safeFormant,
      bitrateKbps: safeBitrateKbps,
    },
    ...registered,
  };
}

function processAudioStudioAntiFingerprint(opts) {
  return processAudioStudioAntiFingerprintAsync(opts);
}

function startAudioStudioProcessJob(opts) {
  const job = createOverstemJob('audio_studio', 'Menyiapkan pemrosesan Audio Studio...');
  (async () => {
    try {
      const result = await processAudioStudioAntiFingerprintAsync({
        ...opts,
        signal: job.abortController.signal,
        onProgress: (pct, text) => {
          if (job.status === 'running') {
            job.progress = Math.max(job.progress, Math.min(99, Math.round(pct)));
            if (text) job.statusText = text;
          }
        },
      });
      if (!job.cancelled) {
        job.status = 'completed';
        job.progress = 100;
        job.statusText = 'Audio Siap Cover Suno selesai!';
        job.result = result;
      }
    } catch (err) {
      if (!job.cancelled) {
        job.status = 'error';
        job.error = err?.message || 'Gagal memproses Audio Studio Anti-Fingerprint.';
        job.statusText = job.error;
      }
    }
  })();
  return { success: true, jobId: job.jobId, job: getOverstemJobStatus(job.jobId).job };
}

module.exports = {
  detectOverstemEngines,
  parseYouTubeUrlStrict,
  validateAudioFilePath,
  fetchYoutubeAudioForOverstem,
  startFetchYoutubeAudioJob,
  separateStems,
  startSeparateStemsJob,
  convertVocalToInstrument,
  mixAndExportStems,
  processAudioStudioAntiFingerprint,
  startAudioStudioProcessJob,
  getOverstemJobStatus,
  cancelOverstemJob,
  prepareAudioForGeminiTranscribe,
};
