const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, exec, execFile } = require('child_process');
const { Readable } = require('stream');
const crypto = require('crypto');

const resolvedPlayableUrlCache = new Map();
const resolvedStreamPromiseCache = new Map();
const mangoKeyCache = new Map();
const mangoKeyPromiseCache = new Map();

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
  'Cache-Control': 'no-cache',
};

const API_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  Referer: 'https://suno.com/',
  Origin: 'https://suno.com',
};

const sunoJobs = new Map();

function sanitizeFilename(name) {
  return String(name || 'suno_track')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90) || 'suno_track';
}

function getDefaultSunoFolder(customFolder) {
  if (customFolder && typeof customFolder === 'string' && customFolder.trim()) {
    const dir = customFolder.trim();
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
  }
  const fallback = path.join(os.homedir(), 'Videos', 'Loopizz Exports', 'Suno Downloads');
  if (!fs.existsSync(fallback)) fs.mkdirSync(fallback, { recursive: true });
  return fallback;
}

async function openSunoSaveDialog(browserWindow, electronDialog, { title = 'Suno Song', extension = 'mp3', initialFolder = '' } = {}) {
  const ext = String(extension || 'mp3').replace(/^\./, '').toLowerCase();
  const safeBase = sanitizeFilename(title || 'Suno Song');
  const fileWithExt = safeBase.toLowerCase().endsWith(`.${ext}`) ? safeBase : `${safeBase}.${ext}`;

  const defaultSub =
    ext === 'mp4' ? 'Videos' : ext === 'txt' ? 'Documents' : 'Music';
  const subPath = path.join(os.homedir(), defaultSub);
  const initialDir =
    initialFolder && fs.existsSync(initialFolder)
      ? initialFolder
      : fs.existsSync(subPath)
      ? subPath
      : os.homedir();

  const filterLabel =
    ext === 'mp4'
      ? 'MP4 Video'
      : ext === 'wav'
      ? 'WAV Audio'
      : ext === 'm4a'
      ? 'M4A Audio'
      : ext === 'txt'
      ? 'Text Lirik File'
      : 'MP3 Audio';

  const normalizePickedPath = (pickedPath) => {
    const trimmed = String(pickedPath || '').trim();
    if (!trimmed) return null;
    const finalPath = trimmed.toLowerCase().endsWith(`.${ext}`) ? trimmed : `${trimmed}.${ext}`;
    return {
      success: true,
      filePath: finalPath,
      folderPath: path.dirname(finalPath),
      filename: path.basename(finalPath),
      extension: ext,
    };
  };

  if (electronDialog) {
    try {
      const validWin =
        browserWindow && typeof browserWindow.isDestroyed === 'function' && !browserWindow.isDestroyed()
          ? browserWindow
          : null;
      if (validWin) {
        try {
          if (typeof validWin.isMinimized === 'function' && validWin.isMinimized()) validWin.restore();
          if (typeof validWin.focus === 'function') validWin.focus();
        } catch (_) {}
      }
      const dialogOpts = {
        title: `Simpan ${filterLabel}`,
        defaultPath: path.join(initialDir, fileWithExt),
        buttonLabel: 'Simpan',
        filters: [
          { name: filterLabel, extensions: [ext] },
          { name: 'All Files', extensions: ['*'] },
        ],
      };
      const result = validWin
        ? await electronDialog.showSaveDialog(validWin, dialogOpts)
        : await electronDialog.showSaveDialog(dialogOpts);
      if (result.canceled || !result.filePath) {
        return { success: false, canceled: true };
      }
      return normalizePickedPath(result.filePath);
    } catch (_) {
      return { success: false, headless: true };
    }
  }

  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      const safeInitDir = initialDir.replace(/'/g, "''");
      const safeFileName = fileWithExt.replace(/'/g, "''");
      const safeExt = ext.replace(/'/g, "''");
      const safeFilter = `${filterLabel} (*.${safeExt})|*.${safeExt}|All Files (*.*)|*.*`;
      const psScript = [
        'Add-Type -AssemblyName System.Windows.Forms',
        'Add-Type -AssemblyName System.Drawing',
        'Add-Type -MemberDefinition "[DllImport(\\"user32.dll\\")] public static extern bool SetForegroundWindow(IntPtr hWnd);" -Name Win32FG -Namespace LoopizzWin32 -ErrorAction SilentlyContinue',
        '[System.Windows.Forms.Application]::EnableVisualStyles()',
        '$form = New-Object System.Windows.Forms.Form',
        '$form.TopMost = $true',
        '$form.ShowInTaskbar = $true',
        '$form.Text = "Simpan File Suno"',
        '$form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen',
        '$form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedToolWindow',
        '$form.Opacity = 0',
        '$form.Size = New-Object System.Drawing.Size(1, 1)',
        '$form.Show()',
        '$form.Activate()',
        'try { [LoopizzWin32.Win32FG]::SetForegroundWindow($form.Handle) | Out-Null } catch {}',
        '$dialog = New-Object System.Windows.Forms.SaveFileDialog',
        `$dialog.Title = 'Simpan ${filterLabel} Suno'`,
        `$dialog.Filter = '${safeFilter}'`,
        `$dialog.DefaultExt = '${safeExt}'`,
        `$dialog.FileName = '${safeFileName}'`,
        '$dialog.AutoUpgradeEnabled = $true',
        '$dialog.RestoreDirectory = $true',
        `if (Test-Path -LiteralPath '${safeInitDir}') { $dialog.InitialDirectory = '${safeInitDir}' }`,
        'if ($dialog.ShowDialog($form) -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dialog.FileName }',
        '$form.Close()',
        '$form.Dispose()',
      ].join('\r\n');
      const encodedPs = Buffer.from(psScript, 'utf16le').toString('base64');
      execFile(
        'powershell.exe',
        ['-NoProfile', '-STA', '-EncodedCommand', encodedPs],
        { windowsHide: true, timeout: 90000 },
        (err, stdout) => {
          const picked = (stdout || '').trim();
          if (picked) {
            resolve(normalizePickedPath(picked));
          } else if (err) {
            resolve({ success: false, headless: true });
          } else {
            resolve({ success: false, canceled: true });
          }
        }
      );
    } else if (process.platform === 'darwin') {
      const safeFile = fileWithExt.replace(/"/g, '');
      exec(
        `osascript -e 'POSIX path of (choose file name with prompt "Simpan ${filterLabel} Suno" default name "${safeFile}")'`,
        { timeout: 90000 },
        (err, stdout) => {
          const picked = (stdout || '').trim();
          if (picked) resolve(normalizePickedPath(picked));
          else if (err && err.killed) resolve({ success: false, headless: true });
          else resolve({ success: false, canceled: true, error: err ? err.message : undefined });
        }
      );
    } else {
      if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
        resolve({ success: false, headless: true });
        return;
      }
      exec(
        `zenity --file-selection --save --confirm-overwrite --filename="${fileWithExt}" --title="Simpan ${filterLabel} Suno"`,
        { timeout: 60000 },
        (err, stdout) => {
          const picked = (stdout || '').trim();
          if (picked) resolve(normalizePickedPath(picked));
          else if (err && (err.killed || (typeof err.code === 'number' && err.code > 1))) {
            resolve({ success: false, headless: true });
          } else {
            resolve({ success: false, canceled: true });
          }
        }
      );
    }
  });
}

function resolveFfmpegPath() {
  try {
    const ffmpegRunner = require('./ffmpegRunner.cjs');
    if (ffmpegRunner && typeof ffmpegRunner.checkFfmpeg === 'function') {
      const chk = ffmpegRunner.checkFfmpeg();
      if (chk && chk.path) return chk.path;
    }
  } catch (_) {}
  return 'ffmpeg';
}

function extractUuidFromString(input) {
  if (!input) return null;
  const m = String(input).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  return m ? m[0].toLowerCase() : null;
}

function normalizeSunoInputUrl(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) {
    return `https://suno.com/song/${trimmed.toLowerCase()}`;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (/^(www\.)?(suno\.com|suno\.ai|app\.suno\.ai)\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

function extractBalancedJsonObject(str, startIndex) {
  if (startIndex < 0 || str[startIndex] !== '{') return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = startIndex; i < str.length; i++) {
    const ch = str[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return str.slice(startIndex, i + 1);
      }
    }
  }
  return null;
}

function findClipObjectInText(rawText, targetSongId) {
  if (!rawText || typeof rawText !== 'string') return null;

  // Unescape Next.js serialized payload chunks cleanly while preserving inner JSON escapes
  const variants = [rawText];
  if (rawText.includes('\\"')) {
    variants.push(
      rawText.replace(/\\(\\|"|n|r|t|\/)/g, (_, c) =>
        c === 'n' ? '\n' : c === 'r' ? '\r' : c === 't' ? '\t' : c
      )
    );
  }

  for (const text of variants) {
    const markers = targetSongId
      ? [`"id":"${targetSongId}"`, `"id": "${targetSongId}"`, '"audio_url"', '"gpt_description_prompt"']
      : ['"audio_url"', '"gpt_description_prompt"', '"video_url"'];

    for (const marker of markers) {
      let searchPos = 0;
      while (searchPos < text.length) {
        const idx = text.indexOf(marker, searchPos);
        if (idx === -1) break;
        searchPos = idx + marker.length;

        // Walk backwards to find enclosing '{' candidates and test parsing
        let braceIdx = idx;
        let attempts = 0;
        while (braceIdx > 0 && attempts < 24) {
          braceIdx = text.lastIndexOf('{', braceIdx - 1);
          if (braceIdx === -1) break;
          attempts++;
          const slice = extractBalancedJsonObject(text, braceIdx);
          if (!slice || slice.length < 40 || slice.length > 180000) continue;
          try {
            const parsed = JSON.parse(slice);
            if (
              parsed &&
              typeof parsed === 'object' &&
              (parsed.audio_url || parsed.video_url || parsed.metadata || parsed.title)
            ) {
              if (!targetSongId || !parsed.id || String(parsed.id).toLowerCase() === targetSongId) {
                return parsed;
              }
            }
          } catch (_) {}
        }
      }
    }
  }
  return null;
}

function extractMetaTags(html) {
  const tags = {};
  if (!html) return tags;
  const regex = /<meta\s+[^>]*?(?:property|name)=["']([^"']+)["'][^>]*?content=["']([^"']*)["'][^>]*?>/gi;
  const regexRev = /<meta\s+[^>]*?content=["']([^"']*)["'][^>]*?(?:property|name)=["']([^"']+)["'][^>]*?>/gi;
  let m;
  while ((m = regex.exec(html)) !== null) {
    tags[m[1].toLowerCase()] = decodeHtmlEntities(m[2]);
  }
  while ((m = regexRev.exec(html)) !== null) {
    const key = m[2].toLowerCase();
    if (!tags[key]) tags[key] = decodeHtmlEntities(m[1]);
  }
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    tags['page:title'] = decodeHtmlEntities(titleMatch[1].trim());
  }
  const canonicalMatch = html.match(/<link[^>]*?rel=["']canonical["'][^>]*?href=["']([^"']+)["']/i);
  if (canonicalMatch) {
    tags['link:canonical'] = canonicalMatch[1];
  }
  return tags;
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#x2F;/gi, '/');
}

function unescapeJsonString(str) {
  if (!str) return '';
  return String(str)
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '')
    .replace(/\\t/g, '  ')
    .trim();
}

function isValidSunoMediaUrl(u) {
  if (!u || typeof u !== 'string') return false;
  const trimmed = u.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  if (/\/forbidden(\b|$|\?)/i.test(trimmed)) return false;
  if (/sil-100\.mp3/i.test(trimmed)) return false;
  return true;
}

function extractAudioUrlsFromHtml(html) {
  if (!html || typeof html !== 'string') return [];
  const matches = html.match(/https?:\/\/[^"'\\\s<>]+?\.(?:m4a|mp3|wav|aac)(?:\?[^"'\\\s<>]*)?/gi) || [];
  return Array.from(new Set(matches.filter(isValidSunoMediaUrl)));
}

function normalizeClipData(clip, metaTags, resolvedUrl, fallbackId, htmlAudioCandidates = []) {
  const songId = extractUuidFromString(clip?.id) || fallbackId || extractUuidFromString(resolvedUrl) || '';
  const meta = (clip && typeof clip.metadata === 'object' && clip.metadata) || {};

  const rawTitle =
    clip?.title ||
    metaTags['og:title'] ||
    metaTags['twitter:title'] ||
    metaTags['page:title'] ||
    (songId ? `Suno Track ${songId.slice(0, 8)}` : 'Suno Track');
  const cleanTitle = String(rawTitle)
    .replace(/\s*\|\s*Suno$/i, '')
    .replace(/\s+by\s+@[^|]+$/i, '')
    .trim();

  const author = clip?.display_name || clip?.user?.display_name || clip?.artist || '';
  const handle = clip?.handle || clip?.user?.handle || '';

  const stylePrompt = unescapeJsonString(meta.tags || clip?.tags || '');
  const gptPrompt = unescapeJsonString(
    meta.gpt_description_prompt ||
      meta.description ||
      clip?.gpt_description_prompt ||
      metaTags['og:description'] ||
      metaTags['description'] ||
      ''
  );
  const lyrics = unescapeJsonString(meta.prompt || clip?.prompt || '');
  const durationSec = Math.max(0, Number(meta.duration || clip?.duration || 0) || 0);

  const mediaUrlList = Array.isArray(clip?.media_urls)
    ? clip.media_urls.map((m) => (typeof m === 'string' ? m : m?.url)).filter(isValidSunoMediaUrl)
    : [];
  const encryptedMediaObj = Array.isArray(clip?.media_urls)
    ? clip.media_urls.find((m) => m && typeof m === 'object' && m.encoding && isValidSunoMediaUrl(m.url))
    : null;

  const audioCandidates = Array.from(
    new Set(
      [
        isValidSunoMediaUrl(clip?.audio_url) ? clip.audio_url : '',
        ...mediaUrlList,
        isValidSunoMediaUrl(metaTags['og:audio']) ? metaTags['og:audio'] : '',
        ...htmlAudioCandidates,
        songId ? `https://cdn1.suno.ai/${songId}.mp3` : '',
        songId ? `https://cdn2.suno.ai/${songId}.mp3` : '',
      ].filter(isValidSunoMediaUrl)
    )
  );

  const audioUrl = audioCandidates[0] || '';

  const videoUrl =
    (isValidSunoMediaUrl(clip?.video_url) && clip.video_url) ||
    (isValidSunoMediaUrl(metaTags['og:video']) && metaTags['og:video']) ||
    (isValidSunoMediaUrl(metaTags['og:video:url']) && metaTags['og:video:url']) ||
    (songId ? `https://cdn1.suno.ai/${songId}.mp4` : '');

  const coverUrl =
    clip?.image_large_url ||
    clip?.image_url ||
    metaTags['og:image'] ||
    metaTags['twitter:image'] ||
    (songId ? `https://cdn2.suno.ai/image_${songId}.jpeg` : '');

  return {
    songId,
    sourceUrl: resolvedUrl || (songId ? `https://suno.com/song/${songId}` : ''),
    title: cleanTitle || 'Suno Song',
    author: author || (handle ? `@${handle}` : 'Suno Creator'),
    handle: handle ? (handle.startsWith('@') ? handle : `@${handle}`) : '',
    modelVersion: clip?.major_model_version || clip?.model_name || '',
    encodingVersion: encryptedMediaObj?.encoding || '',
    encryptedMediaUrl: encryptedMediaObj?.url || '',
    durationSec,
    coverUrl,
    audioUrl,
    audioCandidates,
    videoUrl,
    stylePrompt,
    descriptionPrompt: gptPrompt,
    lyrics,
    createdAt: clip?.created_at || '',
  };
}

async function fetchStudioApiClip(songId) {
  if (!songId) return null;
  const endpoints = [
    `https://studio-api.prod.suno.com/api/clip/${songId}`,
    `https://studio-api.suno.ai/api/clip/${songId}`,
  ];
  for (const endpoint of endpoints) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const resp = await fetch(endpoint, {
        headers: API_HEADERS,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json();
        if (data && (data.id || data.audio_url || data.metadata)) {
          return data;
        }
      }
    } catch (_) {}
  }
  return null;
}

async function fetchSunoTrackInfo(rawInputUrl) {
  const inputUrl = normalizeSunoInputUrl(rawInputUrl);
  if (!inputUrl || !/suno\.(com|ai)/i.test(inputUrl)) {
    throw new Error('Link Suno tidak valid. Masukkan URL lagu dari suno.com (contoh: https://suno.com/song/... atau https://suno.com/s/...).');
  }

  let resolvedUrl = inputUrl;
  let html = '';
  let songId = extractUuidFromString(inputUrl);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    const resp = await fetch(inputUrl, {
      redirect: 'follow',
      headers: BROWSER_HEADERS,
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (resp.url) {
      resolvedUrl = resp.url;
      songId = extractUuidFromString(resp.url) || songId;
    }
    if (resp.ok) {
      html = await resp.text();
    }
  } catch (err) {
    if (!songId) {
      throw new Error(`Gagal membuka tautan Suno: ${err.message}`);
    }
  }

  const metaTags = extractMetaTags(html);
  if (!songId) {
    songId =
      extractUuidFromString(metaTags['link:canonical']) ||
      extractUuidFromString(metaTags['og:url']) ||
      extractUuidFromString(metaTags['og:audio']) ||
      extractUuidFromString(metaTags['og:image']) ||
      extractUuidFromString(html);
  }

  let clipFromHtml = findClipObjectInText(html, songId);
  let clipFromApi = null;
  const htmlAudioCandidates = extractAudioUrlsFromHtml(html);

  // Query public studio API in addition when fields or real media_urls are missing
  if (
    songId &&
    (!clipFromHtml ||
      !isValidSunoMediaUrl(clipFromHtml.audio_url) ||
      !Array.isArray(clipFromHtml.media_urls) ||
      !clipFromHtml.metadata ||
      (!clipFromHtml.metadata.prompt && !clipFromHtml.metadata.tags && !clipFromHtml.metadata.gpt_description_prompt))
  ) {
    clipFromApi = await fetchStudioApiClip(songId);
  }

  const mergedClip = {
    ...(clipFromHtml || {}),
    ...(clipFromApi || {}),
    media_urls:
      (clipFromApi && Array.isArray(clipFromApi.media_urls) && clipFromApi.media_urls.length > 0
        ? clipFromApi.media_urls
        : clipFromHtml?.media_urls) || [],
    metadata: {
      ...((clipFromHtml && clipFromHtml.metadata) || {}),
      ...((clipFromApi && clipFromApi.metadata) || {}),
    },
  };

  if (!songId && !isValidSunoMediaUrl(mergedClip.audio_url) && !mergedClip.media_urls.length && !metaTags['og:title']) {
    throw new Error(
      'Data lagu Suno tidak ditemukan. Pastikan link lagu bersifat publik (Public) dan dapat diakses.'
    );
  }

  const info = normalizeClipData(mergedClip, metaTags, resolvedUrl, songId, htmlAudioCandidates);
  // Pre-probe candidate media URLs in the background so Play / Download start with 0ms probe delay
  const bgKey = info.songId || info.audioUrl;
  if (bgKey) {
    resolvePlayableStreamResult(buildAudioCandidates(info), bgKey, {
      songId: info.songId,
      encodingVersion: info.encodingVersion,
    }).catch(() => {});
  }
  return {
    success: true,
    info,
  };
}

async function probeMediaDuration(filePath) {
  return new Promise((resolve) => {
    const ffmpegBin = resolveFfmpegPath();
    const proc = spawn(ffmpegBin, ['-i', filePath], { windowsHide: true });
    let stderr = '';
    proc.stderr.on('data', (d) => (stderr += d.toString()));
    proc.on('close', () => {
      const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (m) {
        const secs = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
        resolve(Math.max(0, Math.round(secs)));
      } else {
        resolve(0);
      }
    });
    proc.on('error', () => resolve(0));
  });
}

function isValidMediaBuffer(buf) {
  if (!buf || buf.length < 16) return false;
  // Reject HTML / XML / JSON error payloads
  const headText = buf.slice(0, 64).toString('utf8').trim().toLowerCase();
  if (
    headText.startsWith('<!doctype') ||
    headText.startsWith('<html') ||
    headText.startsWith('<?xml') ||
    headText.startsWith('{')
  ) {
    return false;
  }
  // MP3 (ID3 tag or MPEG audio frame sync)
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return true;
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return true;
  // MP4 / M4A ISO Base Media container ('ftyp', 'moov', 'styp', 'sidx')
  const box4 = buf.slice(4, 8).toString('ascii');
  if (['ftyp', 'moov', 'styp', 'sidx', 'free', 'mdat'].includes(box4)) return true;
  // WAV / WebP (RIFF)
  if (buf.slice(0, 4).toString('ascii') === 'RIFF') return true;
  // OGG / FLAC / WebM
  if (buf.slice(0, 4).toString('ascii') === 'OggS') return true;
  if (buf.slice(0, 4).toString('ascii') === 'fLaC') return true;
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return true;
  // JPEG / PNG (covers)
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true;
  return false;
}

function buildAudioCandidates(info) {
  return Array.from(
    new Set(
      [
        ...(Array.isArray(info?.audioCandidates) ? info.audioCandidates : []),
        info?.audioUrl,
        info?.songId ? `https://cdn1.suno.ai/${info.songId}.mp3` : '',
        info?.songId ? `https://cdn2.suno.ai/${info.songId}.mp3` : '',
        info?.videoUrl,
        info?.songId ? `https://cdn1.suno.ai/${info.songId}.mp4` : '',
        info?.songId ? `https://cdn2.suno.ai/${info.songId}.mp4` : '',
      ].filter(isValidSunoMediaUrl)
    )
  );
}

function incrementCtrCounter(iv16, blockOffset) {
  const out = Buffer.from(iv16);
  const offset = BigInt(blockOffset || 0);
  if (offset === 0n) return out;
  let val = 0n;
  for (let i = 0; i < 16; i++) {
    val = (val << 8n) | BigInt(out[i]);
  }
  val += offset;
  for (let i = 15; i >= 0; i--) {
    out[i] = Number(val & 0xffn);
    val >>= 8n;
  }
  return out;
}

function unwrapSunoGcmValue(b64, wrapKey, songId) {
  const raw = Buffer.from(b64, 'base64');
  if (raw.length < 28) throw new Error('Invalid key envelope');
  const gcmIv = raw.subarray(0, 12);
  const tag = raw.subarray(raw.length - 16);
  const ciphertext = raw.subarray(12, raw.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', wrapKey, gcmIv);
  decipher.setAAD(Buffer.from(songId, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

async function fetchMangoDecryptionKeys(songId, version = '1.0.0') {
  if (!songId) return null;
  const cacheKey = `${songId}:${version || '1.0.0'}`;
  const cached = mangoKeyCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { aesKey: cached.aesKey, aesIv: cached.aesIv };
  }
  if (mangoKeyPromiseCache.has(cacheKey)) {
    return mangoKeyPromiseCache.get(cacheKey);
  }

  const task = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const resp = await fetch('https://studio-api.prod.suno.com/api/mango/rights', {
        method: 'POST',
        headers: {
          ...API_HEADERS,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          content_params: { content_id: songId, content_type: 'clip' },
          version: String(version || '1.0.0'),
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!resp.ok) return null;
      const data = await resp.json();
      if (!data?.key || !data?.iv || !data?.glt) return null;

      const wrapKey = crypto.createHash('sha256').update(String(data.glt), 'utf8').digest();
      const aesKey = unwrapSunoGcmValue(data.key, wrapKey, songId);
      const aesIv = unwrapSunoGcmValue(data.iv, wrapKey, songId);
      if (aesKey.length !== 16 || aesIv.length !== 16) return null;

      mangoKeyCache.set(cacheKey, {
        aesKey,
        aesIv,
        expiresAt: Date.now() + 45 * 60 * 1000,
      });
      return { aesKey, aesIv };
    } catch (_) {
      clearTimeout(timer);
      return null;
    } finally {
      mangoKeyPromiseCache.delete(cacheKey);
    }
  })();

  mangoKeyPromiseCache.set(cacheKey, task);
  return task;
}

async function streamResponseToFile(resp, destPath, onProgress, cryptoCtx = null) {
  const totalLen = Number(resp.headers.get('content-length') || 0);
  const contentType = (resp.headers.get('content-type') || '').toLowerCase();

  if (!resp.body) {
    const arrayBuf = await resp.arrayBuffer();
    let buf = Buffer.from(arrayBuf);
    if (cryptoCtx?.aesKey && cryptoCtx?.aesIv) {
      const decipher = crypto.createDecipheriv('aes-128-ctr', cryptoCtx.aesKey, cryptoCtx.aesIv);
      buf = Buffer.concat([decipher.update(buf), decipher.final()]);
    }
    if (buf.length < 2048) throw new Error(`Ukuran file terlalu kecil (${buf.length} bytes)`);
    if (!isValidMediaBuffer(buf)) throw new Error('Format media terenkripsi/tidak standar');
    fs.writeFileSync(destPath, buf);
    if (typeof onProgress === 'function') onProgress(buf.length, totalLen || buf.length);
    return { size: buf.length, contentType };
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let received = 0;
    let headerChecked = false;
    let headChunks = [];
    let headLen = 0;
    let lastProgressAt = 0;

    const readable = Readable.fromWeb(resp.body);
    const decipher =
      cryptoCtx?.aesKey && cryptoCtx?.aesIv
        ? crypto.createDecipheriv('aes-128-ctr', cryptoCtx.aesKey, cryptoCtx.aesIv)
        : null;
    const sourceStream = decipher ? readable.pipe(decipher) : readable;
    const ws = fs.createWriteStream(destPath);

    const fail = (err) => {
      if (settled) return;
      settled = true;
      try { readable.destroy(); } catch (_) {}
      if (decipher) {
        try { decipher.destroy(); } catch (_) {}
      }
      try { ws.destroy(); } catch (_) {}
      try { if (fs.existsSync(destPath)) fs.unlinkSync(destPath); } catch (_) {}
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    sourceStream.on('data', (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      received += buf.length;

      if (!headerChecked) {
        headChunks.push(buf);
        headLen += buf.length;
        if (headLen >= 64) {
          const headBuf = Buffer.concat(headChunks, headLen);
          headChunks = [];
          headerChecked = true;
          if (!isValidMediaBuffer(headBuf)) {
            fail(new Error('Format media terenkripsi/tidak standar'));
            return;
          }
        }
      }

      if (typeof onProgress === 'function') {
        const now = Date.now();
        if (now - lastProgressAt >= 120 || (totalLen && received >= totalLen)) {
          lastProgressAt = now;
          onProgress(received, totalLen);
        }
      }
    });

    readable.on('error', fail);
    if (decipher) decipher.on('error', fail);
    ws.on('error', fail);
    ws.on('finish', () => {
      if (settled) return;
      if (received < 2048) {
        fail(new Error(`Ukuran file terlalu kecil (${received} bytes)`));
        return;
      }
      if (!headerChecked) {
        const headBuf = Buffer.concat(headChunks, headLen);
        if (!isValidMediaBuffer(headBuf)) {
          fail(new Error('Format media terenkripsi/tidak standar'));
          return;
        }
      }
      settled = true;
      if (typeof onProgress === 'function') onProgress(received, totalLen || received);
      resolve({ size: received, contentType });
    });

    sourceStream.pipe(ws);
  });
}

async function downloadBinaryToFile(urls, destPath, onProgress, opts = {}) {
  const candidates = Array.from(new Set(urls.filter(Boolean)));
  const songId = opts?.songId || '';
  const encodingVersion = opts?.encodingVersion || '1.0.0';
  const encryptedUrls = opts?.encryptedUrls instanceof Set ? opts.encryptedUrls : new Set();
  let lastError = 'URL sumber tidak tersedia.';

  for (const url of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90000);
    try {
      let cryptoCtx = null;
      const likelyEncrypted =
        encryptedUrls.has(url) ||
        (Boolean(songId) && /cloudfront\.net/i.test(url) && /\.m4a($|\?)/i.test(url));

      if (likelyEncrypted && songId) {
        cryptoCtx = await fetchMangoDecryptionKeys(songId, encodingVersion);
      }

      const resp = await fetch(url, {
        redirect: 'follow',
        headers: {
          'User-Agent': BROWSER_HEADERS['User-Agent'],
          Accept: '*/*',
          Referer: 'https://suno.com/',
        },
        signal: controller.signal,
      });

      if (!resp.ok) {
        clearTimeout(timer);
        try { resp.body?.cancel(); } catch (_) {}
        lastError = `HTTP ${resp.status} dari ${url}`;
        continue;
      }

      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html') || contentType.includes('text/xml') || contentType.includes('application/json')) {
        clearTimeout(timer);
        try { resp.body?.cancel(); } catch (_) {}
        lastError = `Respons non-media (${contentType}) dari ${url}`;
        continue;
      }

      const result = await streamResponseToFile(resp, destPath, onProgress, cryptoCtx);
      clearTimeout(timer);
      return { url, size: result.size, contentType: result.contentType };
    } catch (err) {
      clearTimeout(timer);
      lastError = err?.message || String(err);
    }
  }

  throw new Error(lastError);
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const ffmpegBin = resolveFfmpegPath();
    const proc = spawn(ffmpegBin, args, { windowsHide: true });
    let errLog = '';
    proc.stderr.on('data', (d) => (errLog += d.toString()));
    proc.on('error', (err) => reject(new Error(`Gagal menjalankan FFmpeg: ${err.message}`)));
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(errLog.slice(-360) || `FFmpeg keluar dengan kode ${code}`));
    });
  });
}

function buildLyricsDocument(info) {
  const lines = [];
  lines.push(`Judul Lagu    : ${info.title || '-'}`);
  lines.push(`Kreator       : ${info.author || '-'}${info.handle ? ` (${info.handle})` : ''}`);
  if (info.modelVersion) lines.push(`Model Suno    : ${info.modelVersion}`);
  if (info.sourceUrl) lines.push(`Link Suno     : ${info.sourceUrl}`);
  lines.push('');
  if (info.descriptionPrompt) {
    lines.push('=== DESKRIPSI / PROMPT LAGU ===');
    lines.push(info.descriptionPrompt);
    lines.push('');
  }
  if (info.stylePrompt) {
    lines.push('=== STYLE / GENRE PROMPT ===');
    lines.push(info.stylePrompt);
    lines.push('');
  }
  lines.push('=== LIRIK LAGU ===');
  lines.push(info.lyrics || '(Lagu instrumental atau lirik tidak tersedia)');
  lines.push('');
  return lines.join('\n');
}

function resolveUniqueTitlePath(folder, baseName, targetExt) {
  let candidate = path.join(folder, `${baseName}.${targetExt}`);
  let idx = 2;
  while (fs.existsSync(candidate) && idx < 999) {
    candidate = path.join(folder, `${baseName} (${idx}).${targetExt}`);
    idx++;
  }
  return candidate;
}

function startSunoDownloadJob({
  songInfo = null,
  url = '',
  downloadType = 'music',
  audioFormat = 'mp3',
  outputFolder = '',
  customOutputPath = '',
}) {
  if (!songInfo && !url) {
    return { success: false, error: 'Informasi lagu atau link Suno diperlukan.' };
  }

  const normalizedType =
    downloadType === 'video' ? 'video' : downloadType === 'lyrics' ? 'lyrics' : 'music';
  const normalizedAudioFmt = audioFormat === 'wav' ? 'wav' : 'mp3';
  const targetExt =
    normalizedType === 'video'
      ? 'mp4'
      : normalizedType === 'lyrics'
      ? 'txt'
      : normalizedAudioFmt;

  const jobId = `suno_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const baseName = sanitizeFilename(songInfo?.title || 'suno_track');

  let outputPath = '';
  let folder = '';
  if (customOutputPath && typeof customOutputPath === 'string' && customOutputPath.trim()) {
    const cleanCustom = customOutputPath.trim();
    outputPath = cleanCustom.toLowerCase().endsWith(`.${targetExt}`)
      ? cleanCustom
      : `${cleanCustom}.${targetExt}`;
    folder = path.dirname(outputPath);
    if (!fs.existsSync(folder)) fs.mkdirSync(folder, { recursive: true });
  } else {
    folder = getDefaultSunoFolder(outputFolder);
    outputPath = resolveUniqueTitlePath(folder, baseName, targetExt);
  }

  const job = {
    jobId,
    songId: songInfo?.songId || extractUuidFromString(url) || '',
    title: songInfo?.title || 'Suno Song',
    author: songInfo?.author || '',
    downloadType: normalizedType,
    format: targetExt,
    status: 'preparing',
    progress: 5,
    outputPath,
    outputFolder: folder,
    filename: path.basename(outputPath),
    fileSizeBytes: 0,
    durationSec: Number(songInfo?.durationSec || 0) || 0,
    coverUrl: songInfo?.coverUrl || '',
    descriptionPrompt: songInfo?.descriptionPrompt || '',
    stylePrompt: songInfo?.stylePrompt || '',
    lyrics: songInfo?.lyrics || '',
    sourceUrl: songInfo?.sourceUrl || url || '',
    error: null,
    logs: ['Menyiapkan pengunduhan Suno...'],
  };
  sunoJobs.set(jobId, job);

  (async () => {
    try {
      let activeInfo = songInfo;
      if (!activeInfo || (!activeInfo.audioUrl && !activeInfo.songId)) {
        job.logs.push('Mengambil metadata lagu terbaru dari Suno...');
        const fetched = await fetchSunoTrackInfo(url);
        activeInfo = fetched.info;
        job.songId = activeInfo.songId;
        job.title = activeInfo.title;
        job.author = activeInfo.author;
        job.durationSec = activeInfo.durationSec || job.durationSec;
        job.coverUrl = activeInfo.coverUrl;
        job.descriptionPrompt = activeInfo.descriptionPrompt;
        job.stylePrompt = activeInfo.stylePrompt;
        job.lyrics = activeInfo.lyrics;
        job.sourceUrl = activeInfo.sourceUrl;
      }

      // Case 1: Lyrics (.txt)
      if (normalizedType === 'lyrics') {
        job.status = 'downloading';
        job.progress = 55;
        job.logs.push('Menyimpan file lirik & prompt lengkap (.TXT)...');
        const txtBody = buildLyricsDocument(activeInfo);
        fs.writeFileSync(outputPath, txtBody, 'utf8');
        const stat = fs.statSync(outputPath);
        job.fileSizeBytes = stat.size;
        job.status = 'completed';
        job.progress = 100;
        job.logs.push(`Lirik tersimpan ke ${job.filename}`);
        return;
      }

      // Case 2: Music (MP3 or WAV)
      if (normalizedType === 'music') {
        job.status = 'downloading';
        job.progress = 18;
        job.logs.push('Menemukan stream audio tercepat dari Suno CDN...');

        const audioCandidates = buildAudioCandidates(activeInfo);
        const cacheKey = activeInfo.songId || activeInfo.audioUrl;
        const resolved = await resolvePlayableStreamResult(audioCandidates, cacheKey, {
          songId: activeInfo.songId,
          encodingVersion: activeInfo.encodingVersion,
        });
        const preResolved = resolved?.url || null;
        const orderedCandidates = preResolved
          ? [preResolved, ...audioCandidates.filter((u) => u !== preResolved)]
          : audioCandidates;
        const encryptedUrls = new Set(resolved?.encrypted && preResolved ? [preResolved] : []);
        const downloadOpts = {
          songId: activeInfo.songId,
          encodingVersion: activeInfo.encodingVersion || '1.0.0',
          encryptedUrls,
        };

        const isDirectMp3Candidate =
          normalizedAudioFmt === 'mp3' &&
          preResolved &&
          !resolved?.encrypted &&
          /\.mp3($|\?)/i.test(preResolved);

        if (isDirectMp3Candidate) {
          job.logs.push('Mengunduh MP3 langsung dari CDN tanpa re-encode...');
          job.progress = 32;
          await downloadBinaryToFile(
            orderedCandidates,
            outputPath,
            (bytes, total) => {
              job.fileSizeBytes = bytes;
              if (total > 0) {
                job.progress = Math.min(95, 32 + Math.round((bytes / total) * 63));
              } else {
                job.progress = 80;
              }
            },
            downloadOpts
          );
        } else {
          const tmpExt =
            preResolved && /\.mp4($|\?)/i.test(preResolved)
              ? '.mp4'
              : preResolved && /\.m4a($|\?)/i.test(preResolved)
              ? '.m4a'
              : '.bin';
          const tmpAudio = path.join(os.tmpdir(), `lpz_suno_aud_${jobId}${tmpExt}`);
          try {
            const dl = await downloadBinaryToFile(
              orderedCandidates,
              tmpAudio,
              (bytes, total) => {
                job.fileSizeBytes = bytes;
                if (total > 0) {
                  job.progress = Math.min(72, 22 + Math.round((bytes / total) * 50));
                } else {
                  job.progress = 64;
                }
              },
              downloadOpts
            );

            if (normalizedAudioFmt === 'wav') {
              job.logs.push('Mengonversi audio ke format WAV PCM (44.1kHz Stereo) dengan FFmpeg...');
              job.progress = 78;
              await runFfmpeg([
                '-y',
                '-threads',
                '0',
                '-i',
                tmpAudio,
                '-vn',
                '-c:a',
                'pcm_s16le',
                '-ar',
                '44100',
                '-ac',
                '2',
                outputPath,
              ]);
            } else {
              const isMp3Source =
                (dl.contentType.includes('mpeg') || dl.contentType.includes('mp3')) &&
                /\.mp3($|\?)/i.test(dl.url);
              if (isMp3Source) {
                fs.copyFileSync(tmpAudio, outputPath);
              } else {
                job.logs.push('Mengekstrak audio ke MP3 (Fast Mode) dengan FFmpeg...');
                job.progress = 78;
                await runFfmpeg([
                  '-y',
                  '-threads',
                  '0',
                  '-i',
                  tmpAudio,
                  '-vn',
                  '-c:a',
                  'libmp3lame',
                  '-b:a',
                  '192k',
                  '-compression_level',
                  '7',
                  outputPath,
                ]);
              }
            }
          } finally {
            try {
              if (fs.existsSync(tmpAudio)) fs.unlinkSync(tmpAudio);
            } catch (_) {}
          }
        }

        if (!job.durationSec) {
          job.durationSec = await probeMediaDuration(outputPath);
        }
        const stat = fs.statSync(outputPath);
        job.fileSizeBytes = stat.size;
        job.status = 'completed';
        job.progress = 100;
        job.logs.push(`Musik ${normalizedAudioFmt.toUpperCase()} selesai disimpan: ${job.filename}`);
        return;
      }

      // Case 3: Video (.mp4)
      if (normalizedType === 'video') {
        job.status = 'downloading';
        job.progress = 20;
        job.logs.push('Mencoba mengunduh video MP4 langsung dari Suno CDN...');

        const videoCandidates = [
          activeInfo.videoUrl,
          activeInfo.songId ? `https://cdn1.suno.ai/${activeInfo.songId}.mp4` : '',
          activeInfo.songId ? `https://cdn2.suno.ai/${activeInfo.songId}.mp4` : '',
        ];

        let downloadedDirect = false;
        try {
          await downloadBinaryToFile(videoCandidates, outputPath, (bytes) => {
            job.fileSizeBytes = bytes;
            job.progress = 90;
          });
          downloadedDirect = true;
        } catch (directErr) {
          job.logs.push(
            `Video MP4 langsung belum tersedia (${directErr.message}). Membuat video MP4 dari Cover + Audio via FFmpeg...`
          );
        }

        if (!downloadedDirect) {
          const tmpAudio = path.join(os.tmpdir(), `lpz_suno_va_${jobId}.m4a`);
          const tmpCover = path.join(os.tmpdir(), `lpz_suno_vc_${jobId}.jpg`);
          try {
            const audioCandidates = buildAudioCandidates(activeInfo);
            await downloadBinaryToFile(audioCandidates, tmpAudio, null, {
              songId: activeInfo.songId,
              encodingVersion: activeInfo.encodingVersion || '1.0.0',
            });
            job.progress = 50;

            let hasCover = false;
            try {
              const coverCandidates = [
                activeInfo.coverUrl,
                activeInfo.songId ? `https://cdn2.suno.ai/image_${activeInfo.songId}.jpeg` : '',
              ];
              await downloadBinaryToFile(coverCandidates, tmpCover);
              hasCover = fs.existsSync(tmpCover);
            } catch (_) {}

            job.progress = 68;
            if (hasCover) {
              await runFfmpeg([
                '-y',
                '-loop',
                '1',
                '-i',
                tmpCover,
                '-i',
                tmpAudio,
                '-vf',
                'scale=1080:1080:force_original_aspect_ratio=increase,crop=1080:1080,format=yuv420p',
                '-c:v',
                'libx264',
                '-tune',
                'stillimage',
                '-preset',
                'veryfast',
                '-r',
                '24',
                '-c:a',
                'aac',
                '-b:a',
                '192k',
                '-shortest',
                '-movflags',
                '+faststart',
                outputPath,
              ]);
            } else {
              await runFfmpeg([
                '-y',
                '-f',
                'lavfi',
                '-i',
                'color=c=#0f172a:s=1080x1080:r=24',
                '-i',
                tmpAudio,
                '-c:v',
                'libx264',
                '-preset',
                'veryfast',
                '-pix_fmt',
                'yuv420p',
                '-c:a',
                'aac',
                '-b:a',
                '192k',
                '-shortest',
                '-movflags',
                '+faststart',
                outputPath,
              ]);
            }
          } finally {
            try {
              if (fs.existsSync(tmpAudio)) fs.unlinkSync(tmpAudio);
            } catch (_) {}
            try {
              if (fs.existsSync(tmpCover)) fs.unlinkSync(tmpCover);
            } catch (_) {}
          }
        }

        if (!job.durationSec) {
          job.durationSec = await probeMediaDuration(outputPath);
        }
        const stat = fs.statSync(outputPath);
        job.fileSizeBytes = stat.size;
        job.status = 'completed';
        job.progress = 100;
        job.logs.push(`Video MP4 selesai disimpan: ${job.filename}`);
      }
    } catch (err) {
      job.status = 'error';
      job.error = err?.message || 'Gagal mengunduh lagu dari Suno.';
      job.logs.push(`[ERROR] ${job.error}`);
    }
  })();

  return { success: true, jobId, job };
}

function getSunoDownloadStatus(jobId) {
  const job = sunoJobs.get(jobId);
  if (!job) return { success: false, error: 'Job unduhan Suno tidak ditemukan.' };
  return { success: true, job };
}

function getSunoDownloadFilePath(jobId) {
  const job = sunoJobs.get(jobId);
  if (!job || job.status !== 'completed' || !fs.existsSync(job.outputPath)) return null;
  return job.outputPath;
}

async function probeSingleCandidate(targetUrl, opts = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const probeResp = await fetch(targetUrl, {
      redirect: 'follow',
      headers: {
        'User-Agent': BROWSER_HEADERS['User-Agent'],
        Referer: 'https://suno.com/',
        Accept: '*/*',
        Range: 'bytes=0-63',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!probeResp.ok && probeResp.status !== 206) return null;
    const ct = (probeResp.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html') || ct.includes('text/xml') || ct.includes('application/json')) {
      try { probeResp.body?.cancel(); } catch (_) {}
      return null;
    }
    const probeBuf = Buffer.from(await probeResp.arrayBuffer());
    if (isValidMediaBuffer(probeBuf)) {
      return { url: targetUrl, encrypted: false };
    }

    if (opts?.songId) {
      const keys = await fetchMangoDecryptionKeys(opts.songId, opts.encodingVersion || '1.0.0');
      if (keys?.aesKey && keys?.aesIv) {
        const decipher = crypto.createDecipheriv('aes-128-ctr', keys.aesKey, keys.aesIv);
        const plainBuf = Buffer.concat([decipher.update(probeBuf), decipher.final()]);
        if (isValidMediaBuffer(plainBuf)) {
          return {
            url: targetUrl,
            encrypted: true,
            songId: opts.songId,
            encodingVersion: opts.encodingVersion || '1.0.0',
          };
        }
      }
    }
    return null;
  } catch (_) {
    clearTimeout(timer);
    return null;
  }
}

async function resolvePlayableStreamResult(candidates, cacheKey, opts = {}) {
  if (cacheKey && resolvedPlayableUrlCache.has(cacheKey)) {
    const cached = resolvedPlayableUrlCache.get(cacheKey);
    return typeof cached === 'string' ? { url: cached, encrypted: false } : cached;
  }
  if (cacheKey && resolvedStreamPromiseCache.has(cacheKey)) {
    return resolvedStreamPromiseCache.get(cacheKey);
  }

  const uniqueCandidates = Array.from(new Set((candidates || []).filter(isValidSunoMediaUrl)));
  if (uniqueCandidates.length === 0) return null;

  const task = (async () => {
    const results = await Promise.all(uniqueCandidates.map((u) => probeSingleCandidate(u, opts)));
    const winner = results.find(Boolean) || null;
    if (winner && cacheKey) {
      resolvedPlayableUrlCache.set(cacheKey, winner);
    }
    return winner;
  })();

  if (cacheKey) resolvedStreamPromiseCache.set(cacheKey, task);
  try {
    return await task;
  } finally {
    if (cacheKey) resolvedStreamPromiseCache.delete(cacheKey);
  }
}

async function resolvePlayableStreamUrl(candidates, cacheKey, opts = {}) {
  const res = await resolvePlayableStreamResult(candidates, cacheKey, opts);
  return res ? res.url : null;
}

async function handleStreamRemote(req, res) {
  try {
    const rawUrl = typeof req.query?.url === 'string' ? req.query.url : '';
    const songId = typeof req.query?.songId === 'string' ? req.query.songId : '';
    const videoUrl = typeof req.query?.videoUrl === 'string' ? req.query.videoUrl : '';

    const candidates = Array.from(
      new Set(
        [
          songId ? `https://cdn1.suno.ai/${songId}.mp3` : '',
          songId ? `https://cdn2.suno.ai/${songId}.mp3` : '',
          rawUrl,
          videoUrl,
          songId ? `https://cdn1.suno.ai/${songId}.mp4` : '',
        ].filter(isValidSunoMediaUrl)
      )
    );

    if (candidates.length === 0) {
      return res.status(404).json({ success: false, error: 'Stream URL Suno tidak ditemukan.' });
    }

    const cacheKey = songId || rawUrl;
    const resolved = await resolvePlayableStreamResult(candidates, cacheKey, { songId });
    if (!resolved?.url) {
      return res.status(502).json({ success: false, error: 'Tidak ada stream audio Suno yang dapat diputar.' });
    }

    const verifiedUrl = resolved.url;
    let keys = null;
    if (resolved.encrypted && (resolved.songId || songId)) {
      keys = await fetchMangoDecryptionKeys(resolved.songId || songId, resolved.encodingVersion || '1.0.0');
      if (!keys) {
        return res.status(502).json({ success: false, error: 'Gagal mengambil kunci stream Suno.' });
      }
    }

    const reqHeaders = {
      'User-Agent': BROWSER_HEADERS['User-Agent'],
      Referer: 'https://suno.com/',
      Accept: '*/*',
    };

    let reqStart = 0;
    let reqEnd = '';
    let hasRange = false;
    let alignedStart = 0;
    let leadSkip = 0;

    if (typeof req.headers.range === 'string') {
      const m = req.headers.range.match(/bytes=(\d+)-(\d*)/i);
      if (m) {
        hasRange = true;
        reqStart = Number(m[1] || 0);
        reqEnd = m[2] || '';
        if (keys) {
          alignedStart = Math.floor(reqStart / 16) * 16;
          leadSkip = reqStart - alignedStart;
          reqHeaders.Range = `bytes=${alignedStart}-${reqEnd}`;
        } else {
          reqHeaders.Range = req.headers.range;
        }
      }
    }

    const upstream = await fetch(verifiedUrl, {
      redirect: 'follow',
      headers: reqHeaders,
    });
    if (!upstream.ok && upstream.status !== 206) {
      return res.status(upstream.status).json({ success: false, error: `Upstream HTTP ${upstream.status}` });
    }

    const ct = (upstream.headers.get('content-type') || '').toLowerCase();
    res.status(upstream.status);
    res.setHeader('Content-Type', ct || (/\.mp4/i.test(verifiedUrl) ? 'video/mp4' : 'audio/mpeg'));
    res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');

    const upContentRange = upstream.headers.get('content-range');
    const upContentLength = upstream.headers.get('content-length');

    if (keys && hasRange && upContentRange) {
      const crMatch = upContentRange.match(/bytes\s+(\d+)-(\d+)\/(\d+|\*)/i);
      if (crMatch) {
        const upStart = Number(crMatch[1]);
        const upEnd = Number(crMatch[2]);
        const total = crMatch[3];
        const clientStart = upStart + leadSkip;
        const clientLen = Math.max(0, upEnd - clientStart + 1);
        res.setHeader('Content-Range', `bytes ${clientStart}-${upEnd}/${total}`);
        res.setHeader('Content-Length', String(clientLen));
      } else {
        res.setHeader('Content-Range', upContentRange);
        if (upContentLength) res.setHeader('Content-Length', upContentLength);
      }
    } else {
      if (upContentRange) res.setHeader('Content-Range', upContentRange);
      if (upContentLength) res.setHeader('Content-Length', upContentLength);
    }

    if (keys) {
      const blockOffset = hasRange ? BigInt(alignedStart) / 16n : 0n;
      const counterIv = incrementCtrCounter(keys.aesIv, blockOffset);
      const decipher = crypto.createDecipheriv('aes-128-ctr', keys.aesKey, counterIv);
      let skipped = 0;

      const streamTransform = new (require('stream').Transform)({
        transform(chunk, _enc, cb) {
          if (skipped < leadSkip) {
            const need = leadSkip - skipped;
            if (chunk.length <= need) {
              skipped += chunk.length;
              cb();
              return;
            }
            skipped = leadSkip;
            cb(null, chunk.subarray(need));
            return;
          }
          cb(null, chunk);
        },
      });

      if (upstream.body && typeof Readable.fromWeb === 'function') {
        return Readable.fromWeb(upstream.body).pipe(decipher).pipe(streamTransform).pipe(res);
      }
      const rawBuf = Buffer.from(await upstream.arrayBuffer());
      const plainBuf = Buffer.concat([decipher.update(rawBuf), decipher.final()]);
      return res.send(leadSkip > 0 ? plainBuf.subarray(leadSkip) : plainBuf);
    }

    if (upstream.body && typeof Readable.fromWeb === 'function') {
      return Readable.fromWeb(upstream.body).pipe(res);
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    return res.send(buf);
  } catch (err) {
    return res.status(500).json({ success: false, error: err?.message || 'Proxy stream gagal.' });
  }
}

module.exports = {
  extractUuidFromString,
  normalizeSunoInputUrl,
  findClipObjectInText,
  normalizeClipData,
  getDefaultSunoFolder,
  openSunoSaveDialog,
  fetchSunoTrackInfo,
  startSunoDownloadJob,
  getSunoDownloadStatus,
  getSunoDownloadFilePath,
  handleStreamRemote,
};
