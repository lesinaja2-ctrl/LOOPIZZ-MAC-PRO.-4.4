const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const apiKeyPool = require('./apiKeyPool.cjs');

const KIE_API_BASE = 'https://api.kie.ai';
const KIE_UPLOAD_URL = 'https://kieai.redpandaai.co/api/file-stream-upload';
const DEFAULT_CALLBACK_URL = 'https://loopizz.pro/api/kie-callback';

const ALLOWED_MODELS = new Set(['V3_5', 'V4', 'V4_5', 'V4_5PLUS', 'V5', 'V5_5', 'V6', 'V6_MINI', 'V6_WILD']);
const ALLOWED_AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.ogg', '.flac', '.aac', '.opus', '.webm']);
const taskKeyOwnerMap = new Map();

function isValidLocalAudioFile(filePath, originalFilename = '') {
  if (!filePath || typeof filePath !== 'string') return false;
  const resolved = path.resolve(filePath);
  const ext = path.extname(resolved).toLowerCase();
  const fallbackExt = originalFilename ? path.extname(String(originalFilename)).toLowerCase() : '';
  const hasAllowedExt =
    ALLOWED_AUDIO_EXTS.has(ext) ||
    ((!ext || ext === '.bin' || ext === '.tmp') && ALLOWED_AUDIO_EXTS.has(fallbackExt));
  if (!hasAllowedExt) return false;
  try {
    const stat = fs.statSync(resolved);
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
}

function buildAtempoFilterChain(rawSpeed) {
  const spd = Math.max(0.5, Math.min(3.0, Number(rawSpeed) || 1.0));
  if (Math.abs(spd - 1.0) < 0.005) return [];
  const filters = [];
  let rem = spd;
  while (rem > 2.0 + 0.001) {
    filters.push('atempo=2.0');
    rem /= 2.0;
  }
  while (rem < 0.5 - 0.001) {
    filters.push('atempo=0.5');
    rem /= 0.5;
  }
  filters.push(`atempo=${rem.toFixed(4)}`);
  return filters;
}

function resolveKieApiKey(explicitKey, vault) {
  const merged = apiKeyPool.mergeKeyPools(explicitKey, vault?.kieAiApiKey, process.env.KIE_AI_API_KEY);
  return merged.join('\n');
}

function isAllowedRemoteAudioUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    // Block loopback, localhost, and private/link-local IP ranges
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    const allowedSuffixes = [
      'suno.ai',
      'suno.com',
      'kie.ai',
      'redpandaai.co',
      'aiquickdraw.com',
      'erweima.ai',
      'api.box',
      'r2.dev',
      'amazonaws.com',
      'cloudfront.net',
      'googleapis.com',
      'cdn.suno.ai',
    ];
    return allowedSuffixes.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
  } catch {
    return false;
  }
}

async function checkSingleKieKey(singleKey) {
  const key = String(singleKey || '').trim();
  if (!key) {
    return { success: false, active: false, message: 'Kie.ai API Key masih kosong.' };
  }
  try {
    const resp = await fetch(`${KIE_API_BASE}/api/v1/chat/credit`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${key}`,
      },
      signal: AbortSignal.timeout(12000),
    });
    const json = await resp.json().catch(() => ({}));
    if (resp.ok && (json?.code === 200 || typeof json?.data === 'number')) {
      const credits = typeof json?.data === 'number' ? json.data : Number(json?.data?.credits ?? json?.data ?? 0);
      const safeCredits = Number.isFinite(credits) ? credits : 0;
      return {
        success: true,
        active: safeCredits > 0,
        credits: safeCredits,
        message:
          safeCredits > 0
            ? `Kie.ai API Key AKTIF · Sisa kredit: ${safeCredits}`
            : `Kie.ai API Key valid tetapi kredit habis (0 kredit)`,
      };
    }
    return {
      success: false,
      active: false,
      message: json?.msg || json?.message || `Kie.ai API Key tidak valid / ditolak (HTTP ${resp.status}).`,
    };
  } catch (err) {
    return {
      success: false,
      active: false,
      message: err?.message || 'Gagal terhubung ke server Kie.ai.',
    };
  }
}

async function checkKieCredits(apiKeyPoolInput) {
  const keys = apiKeyPool.parseKeyPool(apiKeyPoolInput);
  if (keys.length === 0) {
    return { success: false, active: false, totalKeys: 0, activeCount: 0, details: [], message: 'Kie.ai API Key masih kosong.' };
  }
  if (keys.length === 1) {
    const single = await checkSingleKieKey(keys[0]);
    return {
      ...single,
      totalKeys: 1,
      activeCount: single.active ? 1 : 0,
      details: [
        {
          slot: 1,
          masked: apiKeyPool.maskKey(keys[0]),
          active: Boolean(single.active),
          message: single.message,
          ...(typeof single.credits === 'number' ? { credits: single.credits } : {}),
        },
      ],
    };
  }
  return apiKeyPool.checkApiKeyPool('Kie.ai', keys, (k) => checkSingleKieKey(k));
}

async function uploadLocalAudioToKie({ apiKey, localPath, originalFilename }) {
  const key = String(apiKey || '').trim();
  if (!key) {
    return { success: false, error: 'Kie.ai API Key belum diisi. Silakan atur di menu Pengaturan.' };
  }
  if (!isValidLocalAudioFile(localPath, originalFilename)) {
    return { success: false, error: 'File audio sumber untuk cover tidak ditemukan atau format file tidak didukung.' };
  }

  const stat = fs.statSync(localPath);
  if (stat.size <= 0) {
    return { success: false, error: 'File audio sumber kosong.' };
  }
  if (stat.size > 95 * 1024 * 1024) {
    return { success: false, error: 'Ukuran file audio terlalu besar (maksimal 95 MB).' };
  }

  const rawName = path.basename(originalFilename || localPath);
  const ext = (path.extname(rawName) || '.mp3').toLowerCase();
  const safeBase = path.basename(rawName, ext).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60) || 'cover_source';
  const fileName = `${safeBase}_${Date.now()}${ext}`;

  const mimeMap = {
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.ogg': 'audio/ogg',
    '.flac': 'audio/flac',
    '.aac': 'audio/aac',
  };
  const mimeType = mimeMap[ext] || 'audio/mpeg';

  try {
    const fileBuffer = fs.readFileSync(localPath);
    const form = new FormData();
    form.append('file', new Blob([fileBuffer], { type: mimeType }), fileName);
    form.append('uploadPath', 'audio/covers');
    form.append('fileName', fileName);

    const resp = await fetch(KIE_UPLOAD_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
      },
      body: form,
      signal: AbortSignal.timeout(90000),
    });

    const json = await resp.json().catch(() => ({}));
    const uploadedUrl =
      json?.data?.downloadUrl ||
      json?.data?.fileUrl ||
      json?.data?.url ||
      json?.downloadUrl ||
      json?.url ||
      '';

    if (!resp.ok || !uploadedUrl) {
      return {
        success: false,
        error: json?.msg || json?.message || json?.error || `Gagal mengunggah audio ke Kie.ai (HTTP ${resp.status}).`,
      };
    }

    return {
      success: true,
      uploadUrl: String(uploadedUrl).trim(),
      fileName,
    };
  } catch (err) {
    return {
      success: false,
      error: `Gagal mengunggah audio sumber ke Kie.ai: ${err?.message || 'Koneksi terputus.'}`,
    };
  }
}

async function generateSongWithKie({
  apiKey,
  title,
  lyrics,
  style,
  instrumental = false,
  vocalGender = '',
  model = 'V6',
  negativeTags = '',
}) {
  const keys = apiKeyPool.parseKeyPool(apiKey);
  if (keys.length === 0) {
    return {
      success: false,
      error: 'Kie.ai API Key belum diisi. Silakan tambahkan API Key Kie.ai terlebih dahulu.',
    };
  }

  const safeModel = ALLOWED_MODELS.has(String(model || '').toUpperCase())
    ? String(model).toUpperCase()
    : 'V6';
  const cleanTitle = String(title || '').trim().slice(0, 80);
  const cleanStyle = String(style || '').trim().slice(0, 1000);
  const cleanLyrics = String(lyrics || '').trim().slice(0, 5000);
  const cleanNegative = String(negativeTags || '').trim().slice(0, 300);
  const isInstrumental = Boolean(instrumental);

  if (!cleanTitle) {
    return { success: false, error: 'Judul lagu wajib diisi.' };
  }
  if (!cleanStyle) {
    return { success: false, error: 'Pilih minimal 1 genre atau tuliskan deskripsi musik terlebih dahulu.' };
  }
  if (!isInstrumental && !cleanLyrics) {
    return { success: false, error: 'Untuk tipe lagu Vocal, silakan isi lirik lagu terlebih dahulu (atau ganti ke tipe Instrumental).' };
  }

  const payload = {
    customMode: true,
    instrumental: isInstrumental,
    model: safeModel,
    title: cleanTitle,
    style: cleanStyle,
    callBackUrl: DEFAULT_CALLBACK_URL,
  };

  if (!isInstrumental) {
    payload.prompt = cleanLyrics;
    const vg = String(vocalGender || '').toLowerCase();
    if (vg === 'm' || vg === 'male') payload.vocalGender = 'm';
    else if (vg === 'f' || vg === 'female') payload.vocalGender = 'f';
  } else {
    payload.prompt = '';
  }

  if (cleanNegative) {
    payload.negativeTags = cleanNegative;
  }

  const rotated = await apiKeyPool.runWithKeyRotation('kie', keys, async (activeKey) => {
    const resp = await fetch(`${KIE_API_BASE}/api/v1/generate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${activeKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(30000),
    });

    const json = await resp.json().catch(() => ({}));
    const taskId = json?.data?.taskId || json?.taskId || '';
    if (!resp.ok || (json?.code && json.code !== 200) || !taskId) {
      const errMsg = json?.msg || json?.message || json?.error || `Kie.ai menolak permintaan generate lagu (HTTP ${resp.status}).`;
      const effectiveStatus = json?.code && json.code !== 200 ? json.code : resp.status;
      return {
        ok: false,
        status: effectiveStatus,
        rotate: apiKeyPool.isQuotaOrAuthFailure(effectiveStatus, errMsg),
        error: errMsg,
      };
    }

    return { ok: true, result: { taskId: String(taskId) } };
  });

  if (!rotated.ok) {
    return {
      success: false,
      error: rotated.error || 'Gagal menghubungi API Kie.ai.',
    };
  }

  taskKeyOwnerMap.set(rotated.result.taskId, rotated.usedKey);
  return {
    success: true,
    taskId: rotated.result.taskId,
    model: safeModel,
    mode: 'generate',
    usedKeySlot: rotated.usedSlot,
    totalKeys: rotated.totalKeys,
  };
}

async function generateCoverWithKie({
  apiKey,
  localPath,
  originalFilename,
  uploadUrl,
  title,
  lyrics,
  style,
  instrumental = false,
  vocalGender = '',
  model = 'V6',
  negativeTags = '',
}) {
  const keys = apiKeyPool.parseKeyPool(apiKey);
  if (keys.length === 0) {
    return {
      success: false,
      error: 'Kie.ai API Key belum diisi. Silakan tambahkan API Key Kie.ai terlebih dahulu.',
    };
  }

  const safeModel = ALLOWED_MODELS.has(String(model || '').toUpperCase())
    ? String(model).toUpperCase()
    : 'V6';
  const cleanTitle = String(title || '').trim().slice(0, 80);
  const cleanStyle = String(style || '').trim().slice(0, 1000);
  const cleanLyrics = String(lyrics || '').trim().slice(0, 5000);
  const cleanNegative = String(negativeTags || '').trim().slice(0, 300);
  const isInstrumental = Boolean(instrumental);

  if (!cleanTitle) {
    return { success: false, error: 'Judul lagu cover wajib diisi.' };
  }
  if (!cleanStyle) {
    return { success: false, error: 'Pilih minimal 1 genre atau deskripsi aransemen musik untuk cover.' };
  }

  const providedUploadUrl = String(uploadUrl || '').trim();
  if (providedUploadUrl && !isAllowedRemoteAudioUrl(providedUploadUrl)) {
    return { success: false, error: 'URL audio sumber tidak valid atau tidak diizinkan.' };
  }
  if (!providedUploadUrl && !isValidLocalAudioFile(localPath, originalFilename)) {
    return { success: false, error: 'Silakan unggah lagu sumber yang akan dicover terlebih dahulu.' };
  }

  let cachedUploadUrl = providedUploadUrl;

  const rotated = await apiKeyPool.runWithKeyRotation('kie', keys, async (activeKey) => {
    let resolvedUploadUrl = cachedUploadUrl;
    if (!resolvedUploadUrl) {
      const up = await uploadLocalAudioToKie({ apiKey: activeKey, localPath, originalFilename });
      if (!up.success || !up.uploadUrl) {
        return {
          ok: false,
          rotate: apiKeyPool.isQuotaOrAuthFailure(0, up.error),
          error: up.error || 'Gagal mengunggah file audio sumber ke server Kie.ai.',
        };
      }
      resolvedUploadUrl = up.uploadUrl;
      cachedUploadUrl = resolvedUploadUrl;
    }

    const payload = {
      uploadUrl: resolvedUploadUrl,
      customMode: true,
      instrumental: isInstrumental,
      model: safeModel,
      title: cleanTitle,
      style: cleanStyle,
      callBackUrl: DEFAULT_CALLBACK_URL,
    };

    if (!isInstrumental) {
      if (cleanLyrics) {
        payload.prompt = cleanLyrics;
      }
      const vg = String(vocalGender || '').toLowerCase();
      if (vg === 'm' || vg === 'male') payload.vocalGender = 'm';
      else if (vg === 'f' || vg === 'female') payload.vocalGender = 'f';
    }

    if (cleanNegative) {
      payload.negativeTags = cleanNegative;
    }

    const resp = await fetch(`${KIE_API_BASE}/api/v1/generate/upload-cover`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${activeKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(35000),
    });

    const json = await resp.json().catch(() => ({}));
    const taskId = json?.data?.taskId || json?.taskId || '';
    if (!resp.ok || (json?.code && json.code !== 200) || !taskId) {
      const errMsg = json?.msg || json?.message || json?.error || `Kie.ai menolak permintaan Buat Cover (HTTP ${resp.status}).`;
      const effectiveStatus = json?.code && json.code !== 200 ? json.code : resp.status;
      return {
        ok: false,
        status: effectiveStatus,
        rotate: apiKeyPool.isQuotaOrAuthFailure(effectiveStatus, errMsg),
        error: errMsg,
      };
    }

    return { ok: true, result: { taskId: String(taskId), uploadUrl: resolvedUploadUrl } };
  });

  if (!rotated.ok) {
    return {
      success: false,
      error: rotated.error || 'Gagal menghubungi API Buat Cover Kie.ai.',
    };
  }

  taskKeyOwnerMap.set(rotated.result.taskId, rotated.usedKey);
  return {
    success: true,
    taskId: rotated.result.taskId,
    uploadUrl: rotated.result.uploadUrl,
    model: safeModel,
    mode: 'cover',
    usedKeySlot: rotated.usedSlot,
    totalKeys: rotated.totalKeys,
  };
}

async function getKieTaskStatus({ apiKey, taskId }) {
  const keys = apiKeyPool.parseKeyPool(apiKey);
  const cleanTaskId = String(taskId || '').trim();
  if (keys.length === 0) {
    return { success: false, error: 'Kie.ai API Key belum diisi.' };
  }
  if (!/^[a-zA-Z0-9_-]{4,128}$/.test(cleanTaskId)) {
    return { success: false, error: 'Task ID tidak valid.' };
  }

  // Prefer the exact key that created this taskId, then fall back to remaining keys in pool
  const ownerKey = taskKeyOwnerMap.get(cleanTaskId);
  const candidateKeys = ownerKey
    ? [ownerKey, ...keys.filter((k) => k !== ownerKey)]
    : keys;

  let lastErr = 'Gagal memeriksa status generate.';

  for (const activeKey of candidateKeys) {
    try {
      const resp = await fetch(
        `${KIE_API_BASE}/api/v1/generate/record-info?taskId=${encodeURIComponent(cleanTaskId)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${activeKey}`,
          },
          signal: AbortSignal.timeout(20000),
        }
      );
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || (json?.code && json.code !== 200) || !json?.data) {
        lastErr = json?.msg || json?.message || `Gagal memeriksa status generate (HTTP ${resp.status}).`;
        continue;
      }

      taskKeyOwnerMap.set(cleanTaskId, activeKey);
      const d = json.data || {};
      const status = String(d.status || 'PENDING').toUpperCase();
      const rawTracks = Array.isArray(d?.response?.sunoData)
        ? d.response.sunoData
        : Array.isArray(d?.sunoData)
        ? d.sunoData
        : [];

      const tracks = rawTracks.map((t, idx) => ({
        id: String(t.id || `${cleanTaskId}_${idx + 1}`),
        title: String(t.title || `Lagu AI #${idx + 1}`),
        audioUrl: String(t.audioUrl || t.sourceAudioUrl || t.streamAudioUrl || '').trim(),
        streamAudioUrl: String(t.streamAudioUrl || t.audioUrl || t.sourceAudioUrl || '').trim(),
        imageUrl: String(t.imageUrl || t.sourceImageUrl || '').trim(),
        prompt: String(t.prompt || '').trim(),
        tags: String(t.tags || '').trim(),
        duration: Number(t.duration) || 0,
        modelName: String(t.modelName || '').trim(),
        createTime: t.createTime || Date.now(),
      }));

      const failedStatuses = new Set([
        'CREATE_TASK_FAILED',
        'GENERATE_AUDIO_FAILED',
        'CALLBACK_EXCEPTION',
        'SENSITIVE_WORD_ERROR',
        'FAILED',
        'ERROR',
      ]);
      const isFailed = failedStatuses.has(status);
      const isDone = status === 'SUCCESS';

      return {
        success: true,
        taskId: cleanTaskId,
        status,
        isDone,
        isFailed,
        errorMessage: isFailed
          ? String(d.errorMessage || d.failReason || `Generate gagal dengan status: ${status}`)
          : '',
        tracks,
      };
    } catch (err) {
      lastErr = `Gagal memeriksa status task Kie.ai: ${err?.message || 'Koneksi gagal.'}`;
    }
  }

  return {
    success: false,
    error: lastErr,
  };
}

async function downloadGeneratedTrackToLocal({ audioUrl, title, trackId, ffmpegRunner }) {
  const cleanUrl = String(audioUrl || '').trim();
  if (!isAllowedRemoteAudioUrl(cleanUrl)) {
    return { success: false, error: 'URL audio tidak valid atau tidak berasal dari server audio yang diizinkan.' };
  }

  try {
    const resp = await fetch(cleanUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(60000),
    });
    if (!resp.ok) {
      return { success: false, error: `Gagal mengunduh audio hasil generate (HTTP ${resp.status}).` };
    }
    const arrBuf = await resp.arrayBuffer();
    const buf = Buffer.from(arrBuf);
    if (buf.length < 1024) {
      return { success: false, error: 'File audio hasil unduhan terlalu kecil atau belum siap.' };
    }

    const outDir = path.join(os.tmpdir(), 'loopizz_songmaker');
    fs.mkdirSync(outDir, { recursive: true });
    const safeTitle = String(title || 'lagu_ai')
      .replace(/[^a-zA-Z0-9._ -]/g, '_')
      .replace(/\s+/g, '_')
      .slice(0, 50);
    const safeId = String(trackId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
    const fileName = `${safeTitle || 'lagu_ai'}_${safeId}.mp3`;
    const filePath = path.join(outDir, fileName);
    fs.writeFileSync(filePath, buf);

    const downloadToken = `song_ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    ffmpegRunner.saveAudioTokenMapping(downloadToken, filePath);
    const inspected = ffmpegRunner.inspectAudioMetadata(filePath);

    return {
      success: true,
      localPath: filePath,
      outputFilename: fileName,
      downloadToken,
      streamUrl: `/api/studio/clean-audio/stream/${downloadToken}`,
      downloadUrl: `/api/studio/clean-audio/download/${downloadToken}`,
      durationSec: inspected?.audioInfo?.durationSec || 0,
      fileSize: buf.length,
    };
  } catch (err) {
    return {
      success: false,
      error: `Gagal menyimpan audio ke lokal: ${err?.message || 'Koneksi terputus.'}`,
    };
  }
}

function remasterGeneratedTrack({
  localPath,
  originalFilename,
  preset = 'studio_clear',
  outputFormat = 'mp3',
  ffmpegRunner,
}) {
  const ffmpegBin = ffmpegRunner.resolveFfmpegBinary();
  if (!ffmpegBin) {
    return { success: false, error: 'FFmpeg tidak ditemukan di sistem.' };
  }
  if (!isValidLocalAudioFile(localPath)) {
    return { success: false, error: 'File audio lokal tidak ditemukan atau format file tidak didukung untuk diremaster.' };
  }

  const fmt = outputFormat === 'wav' ? 'wav' : 'mp3';
  const presetFilters = {
    studio_clear:
      'highpass=f=30,equalizer=f=80:t=q:w=1.0:g=1.5,equalizer=f=300:t=q:w=1.2:g=-1.2,equalizer=f=3200:t=q:w=1.1:g=2.0,equalizer=f=10000:t=q:w=0.9:g=2.2,extrastereo=m=1.12,loudnorm=I=-14:TP=-1.0:LRA=11',
    warm_analog:
      'highpass=f=28,equalizer=f=100:t=q:w=1.0:g=2.5,equalizer=f=450:t=q:w=1.1:g=1.2,equalizer=f=6000:t=q:w=1.0:g=-0.8,equalizer=f=12000:t=q:w=0.8:g=1.2,extrastereo=m=1.08,loudnorm=I=-14:TP=-1.0:LRA=11',
    radio_punch:
      'highpass=f=35,equalizer=f=90:t=q:w=1.0:g=2.2,equalizer=f=2500:t=q:w=1.0:g=2.6,equalizer=f=9000:t=q:w=1.0:g=2.4,acompressor=threshold=-16dB:ratio=3:attack=8:release=80,extrastereo=m=1.15,loudnorm=I=-13:TP=-1.0:LRA=9',
    bass_boost:
      'highpass=f=25,equalizer=f=65:t=q:w=0.9:g=4.5,equalizer=f=140:t=q:w=1.0:g=2.5,equalizer=f=3000:t=q:w=1.2:g=1.0,equalizer=f=10000:t=q:w=1.0:g=1.5,loudnorm=I=-14:TP=-1.0:LRA=11',
    crystal_vocal:
      'highpass=f=35,equalizer=f=220:t=q:w=1.1:g=-1.5,equalizer=f=2800:t=q:w=1.0:g=3.2,equalizer=f=5500:t=q:w=1.1:g=2.4,equalizer=f=12000:t=q:w=0.9:g=2.6,extrastereo=m=1.10,loudnorm=I=-14:TP=-1.0:LRA=11',
  };
  const safePreset = Object.prototype.hasOwnProperty.call(presetFilters, preset) ? preset : 'studio_clear';

  const outDir = path.join(os.tmpdir(), 'loopizz_songmaker');
  fs.mkdirSync(outDir, { recursive: true });
  const base = path
    .basename(originalFilename || localPath, path.extname(originalFilename || localPath))
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 55);
  const outName = `${base}_remaster_${safePreset}_${Date.now()}.${fmt}`;
  const outPath = path.join(outDir, outName);

  const filterChain = presetFilters[safePreset];
  const args = ['-y', '-i', path.resolve(localPath), '-map_metadata', '-1', '-vn', '-af', filterChain];
  if (fmt === 'wav') {
    args.push('-c:a', 'pcm_s16le', '-ar', '44100', '-ac', '2');
  } else {
    args.push('-c:a', 'libmp3lame', '-b:a', '320k', '-ar', '44100', '-ac', '2', '-id3v2_version', '3', '-write_id3v1', '0', '-write_xing', '1');
  }
  args.push(outPath);

  try {
    execFileSync(ffmpegBin, args, { encoding: 'utf8', windowsHide: true, timeout: 180000 });
    const downloadToken = `remaster_ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    ffmpegRunner.saveAudioTokenMapping(downloadToken, outPath);
    const inspected = ffmpegRunner.inspectAudioMetadata(outPath);

    return {
      success: true,
      localPath: outPath,
      outputFilename: outName,
      downloadToken,
      streamUrl: `/api/studio/clean-audio/stream/${downloadToken}`,
      downloadUrl: `/api/studio/clean-audio/download/${downloadToken}`,
      durationSec: inspected?.audioInfo?.durationSec || 0,
      preset,
      format: fmt,
    };
  } catch (err) {
    return {
      success: false,
      error: `Gagal melakukan remastering audio: ${err?.message || 'FFmpeg error.'}`,
    };
  }
}

function editAudioSpeedTrack({
  localPath,
  originalFilename,
  speed = 1.0,
  preservePitch = true,
  outputFormat = 'mp3',
  ffmpegRunner,
}) {
  const ffmpegBin = ffmpegRunner.resolveFfmpegBinary();
  if (!ffmpegBin) {
    return { success: false, error: 'FFmpeg tidak ditemukan di sistem.' };
  }
  if (!isValidLocalAudioFile(localPath, originalFilename)) {
    return { success: false, error: 'File audio sumber tidak ditemukan atau format tidak didukung.' };
  }

  const clampedSpeed = Math.max(0.5, Math.min(3.0, Number(speed) || 1.0));
  const fmt = outputFormat === 'wav' ? 'wav' : 'mp3';
  const outDir = path.join(os.tmpdir(), 'loopizz_songmaker');
  fs.mkdirSync(outDir, { recursive: true });

  const rawBase = path.basename(originalFilename || localPath, path.extname(originalFilename || localPath));
  const safeBase = rawBase.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 50) || 'audio';
  const speedTag = clampedSpeed.toFixed(2).replace('.', '_');
  const outName = `${safeBase}_${speedTag}x_${Date.now()}.${fmt}`;
  const outPath = path.join(outDir, outName);

  const filterParts = [];
  if (Math.abs(clampedSpeed - 1.0) >= 0.005) {
    if (preservePitch) {
      filterParts.push(...buildAtempoFilterChain(clampedSpeed));
    } else {
      const targetRate = Math.round(44100 * clampedSpeed);
      filterParts.push(`aresample=44100,asetrate=${targetRate},aresample=44100`);
    }
  } else {
    filterParts.push('anull');
  }

  const args = ['-y', '-i', path.resolve(localPath), '-map_metadata', '-1', '-vn', '-af', filterParts.join(',')];
  if (fmt === 'wav') {
    args.push('-c:a', 'pcm_s16le', '-ar', '44100', '-ac', '2');
  } else {
    args.push('-c:a', 'libmp3lame', '-b:a', '320k', '-ar', '44100', '-ac', '2', '-id3v2_version', '3', '-write_id3v1', '0', '-write_xing', '1');
  }
  args.push(outPath);

  try {
    execFileSync(ffmpegBin, args, { encoding: 'utf8', windowsHide: true, timeout: 180000 });
    const stat = fs.statSync(outPath);
    const downloadToken = `speed_edit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    ffmpegRunner.saveAudioTokenMapping(downloadToken, outPath);
    const inspected = ffmpegRunner.inspectAudioMetadata(outPath);

    return {
      success: true,
      localPath: outPath,
      outputFilename: outName,
      downloadToken,
      streamUrl: `/api/studio/clean-audio/stream/${downloadToken}`,
      downloadUrl: `/api/studio/clean-audio/download/${downloadToken}`,
      durationSec: inspected?.audioInfo?.durationSec || 0,
      fileSize: stat.size,
      speed: Number(clampedSpeed.toFixed(2)),
      preservePitch: Boolean(preservePitch),
      format: fmt,
    };
  } catch (err) {
    return {
      success: false,
      error: `Gagal mengubah kecepatan audio: ${err?.message || 'FFmpeg error.'}`,
    };
  }
}

function exportMasteredAudio({
  tracks = [],
  soundFx = [],
  masteringConfig = null,
  outputFormat = 'mp3',
  outputName = 'mastered_audio',
  ffmpegRunner,
}) {
  const ffmpegBin = ffmpegRunner.resolveFfmpegBinary();
  if (!ffmpegBin) {
    return { success: false, error: 'FFmpeg tidak ditemukan di sistem.' };
  }

  const validTracks = (Array.isArray(tracks) ? tracks : []).filter(
    (t) => t && !t.isMuted && isValidLocalAudioFile(t.localPath, t.name || t.originalFilename || '')
  );
  const validSfx = (Array.isArray(soundFx) ? soundFx : []).filter(
    (s) => s && !s.isMuted && !s.isSynthesized && isValidLocalAudioFile(s.localPath, s.name || s.originalFilename || '')
  );

  if (validTracks.length === 0 && validSfx.length === 0) {
    return {
      success: false,
      error: 'Belum ada track audio lokal yang aktif untuk diexport dari Mastering.',
    };
  }

  const fmt = outputFormat === 'wav' ? 'wav' : 'mp3';
  const outDir = path.join(os.tmpdir(), 'loopizz_mastered');
  fs.mkdirSync(outDir, { recursive: true });
  const safeBase = String(outputName || 'mastered_audio')
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9._ -]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 55) || 'mastered_audio';
  const outName = `${safeBase}_mastered_${Date.now()}.${fmt}`;
  const outPath = path.join(outDir, outName);

  const args = ['-y'];
  const filterParts = [];
  const mixLabels = [];
  let inputIdx = 0;

  // Helper: build per-clip filter chain (trim, speed 0.5-3.0, fadeIn/Out, volume, stereo pan)
  const buildClipChain = (inIdx, clip, outLabel, delayMs = 0) => {
    const inspected = ffmpegRunner.inspectAudioMetadata(clip.localPath);
    const rawDur = Number(inspected?.audioInfo?.durationSec || clip.duration || 180) || 180;
    const tStart = Math.max(0, Number(clip.trimStartSec || 0));
    const tEnd =
      clip.trimEndSec && Number(clip.trimEndSec) > tStart + 0.1
        ? Math.min(rawDur, Number(clip.trimEndSec))
        : rawDur;
    const spd = Math.max(0.5, Math.min(3.0, Number(clip.speed || 1.0)));
    const effDur = Math.max(0.2, (tEnd - tStart) / spd);

    const parts = [`[${inIdx}:a]aresample=48000:async=1,aformat=sample_fmts=fltp:channel_layouts=stereo`];
    if (tStart > 0.05 || tEnd < rawDur - 0.25) {
      parts.push(`atrim=start=${tStart.toFixed(2)}:end=${tEnd.toFixed(2)},asetpts=PTS-STARTPTS`);
    }
    const tempoFilters = buildAtempoFilterChain(spd);
    if (tempoFilters.length > 0) parts.push(...tempoFilters);

    const fadeIn = Math.max(0, Math.min(30, Number(clip.fadeInSec || 0)));
    if (fadeIn > 0.05) {
      parts.push(`afade=t=in:st=0:d=${Math.min(fadeIn, effDur * 0.5).toFixed(2)}`);
    }
    const fadeOut = Math.max(0, Math.min(30, Number(clip.fadeOutSec || 0)));
    if (fadeOut > 0.05 && effDur > fadeOut + 0.1) {
      parts.push(`afade=t=out:st=${Math.max(0, effDur - fadeOut).toFixed(2)}:d=${fadeOut.toFixed(2)}`);
    }
    const vol = Math.max(0, Math.min(3, typeof clip.volume === 'number' ? clip.volume : 1.0));
    parts.push(`volume=${vol.toFixed(2)}`);

    const panVal = Math.max(-1, Math.min(1, Number(clip.pan || 0)));
    if (Math.abs(panVal) >= 0.02) {
      parts.push(`stereotools=balance_in=${panVal.toFixed(2)}`);
    }
    if (delayMs > 10) {
      const ms = Math.round(delayMs);
      parts.push(`adelay=${ms}|${ms}`);
    }
    filterParts.push(`${parts.join(',')}[${outLabel}]`);
  };

  // Group music tracks by lane so tracks on same lane play sequentially & different lanes mix in parallel
  const lanesMap = new Map();
  validTracks.forEach((tr) => {
    const ln = Math.max(0, Number(tr.lane || 0));
    if (!lanesMap.has(ln)) lanesMap.set(ln, []);
    lanesMap.get(ln).push(tr);
  });

  let laneSeq = 0;
  lanesMap.forEach((laneTracks) => {
    const laneClipLabels = [];
    laneTracks.forEach((tr, idxInLane) => {
      args.push('-i', path.resolve(tr.localPath));
      const clipLabel = `m_${laneSeq}_${idxInLane}`;
      const startDelayMs = idxInLane === 0 ? Math.max(0, Number(tr.startOffsetSec || 0)) * 1000 : 0;
      buildClipChain(inputIdx, tr, clipLabel, startDelayMs);
      laneClipLabels.push(`[${clipLabel}]`);
      inputIdx += 1;
    });

    if (laneClipLabels.length === 1) {
      mixLabels.push(laneClipLabels[0]);
    } else {
      const concatLabel = `mlane_${laneSeq}`;
      filterParts.push(`${laneClipLabels.join('')}concat=n=${laneClipLabels.length}:v=0:a=1[${concatLabel}]`);
      mixLabels.push(`[${concatLabel}]`);
    }
    laneSeq += 1;
  });

  // Add custom Sound FX clips at their timeline start offsets
  validSfx.forEach((sfx, sIdx) => {
    args.push('-i', path.resolve(sfx.localPath));
    const sLabel = `sfx_${sIdx}`;
    const delayMs = Math.max(0, Number(sfx.startOffsetSec || 0)) * 1000;
    buildClipChain(inputIdx, sfx, sLabel, delayMs);
    mixLabels.push(`[${sLabel}]`);
    inputIdx += 1;
  });

  let currentTag = mixLabels[0];
  if (mixLabels.length > 1) {
    filterParts.push(`${mixLabels.join('')}amix=inputs=${mixLabels.length}:duration=longest:dropout_transition=0:normalize=0[amixed]`);
    currentTag = '[amixed]';
  }

  // Apply 10-Band EQ, Stereo Width/Pan, Master Gain & Studio Limiter (always honor EQ/gain settings user dialed in Mastering!)
  const cfg = masteringConfig || {};
  const masterChain = [];
  const eqBands = [
    { f: 32, w: 1.2, g: Number(cfg.eq31 || 0) },
    { f: 63, w: 1.4, g: Number(cfg.eq62 || 0) },
    { f: 125, w: 1.4, g: Number(cfg.eq125 || 0) },
    { f: 250, w: 1.4, g: Number(cfg.eq250 || 0) },
    { f: 500, w: 1.4, g: Number(cfg.eq500 || 0) },
    { f: 1000, w: 1.4, g: Number(cfg.eq1000 || 0) },
    { f: 2000, w: 1.4, g: Number(cfg.eq2000 || 0) },
    { f: 4000, w: 1.4, g: Number(cfg.eq4000 || 0) },
    { f: 8000, w: 1.4, g: Number(cfg.eq8000 || 0) },
    { f: 16000, w: 1.2, g: Number(cfg.eq16000 || 0) },
  ];
  eqBands.forEach((b) => {
    const clampedG = Math.max(-12, Math.min(12, b.g));
    if (Math.abs(clampedG) >= 0.1) {
      masterChain.push(`equalizer=f=${b.f}:t=q:w=${b.w}:g=${clampedG.toFixed(1)}`);
    }
  });

  const sWidth = Math.max(0, Math.min(2, Number(cfg.stereoWidth ?? 1.0)));
  const sPan = Math.max(-1, Math.min(1, Number(cfg.stereoPan ?? 0)));
  if (Math.abs(sWidth - 1.0) >= 0.02 || Math.abs(sPan) >= 0.02) {
    masterChain.push(`stereotools=mlev=1.0:slev=${sWidth.toFixed(2)}:balance_in=${sPan.toFixed(2)}`);
  }

  const gainDb = Math.max(-12, Math.min(12, Number(cfg.masterGainDb || 0)));
  if (Math.abs(gainDb) >= 0.1) {
    masterChain.push(`volume=${gainDb.toFixed(1)}dB`);
  }

  if (cfg.limiterEnabled !== false) {
    masterChain.push('alimiter=limit=0.95:attack=5:release=50');
  }

  let finalLabel = currentTag;
  if (masterChain.length > 0) {
    filterParts.push(`${currentTag}${masterChain.join(',')}[aout]`);
    finalLabel = '[aout]';
  }

  args.push('-filter_complex', filterParts.join(';'), '-map', finalLabel, '-map_metadata', '-1', '-vn');
  if (fmt === 'wav') {
    args.push('-c:a', 'pcm_s16le', '-ar', '44100', '-ac', '2');
  } else {
    args.push('-c:a', 'libmp3lame', '-b:a', '320k', '-ar', '44100', '-ac', '2', '-id3v2_version', '3', '-write_id3v1', '0', '-write_xing', '1');
  }
  args.push(outPath);

  try {
    execFileSync(ffmpegBin, args, { encoding: 'utf8', windowsHide: true, timeout: 240000 });
    const stat = fs.statSync(outPath);
    const downloadToken = `mastered_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    ffmpegRunner.saveAudioTokenMapping(downloadToken, outPath);
    const inspected = ffmpegRunner.inspectAudioMetadata(outPath);

    return {
      success: true,
      localPath: outPath,
      outputFilename: outName,
      downloadToken,
      streamUrl: `/api/studio/clean-audio/stream/${downloadToken}`,
      downloadUrl: `/api/studio/clean-audio/download/${downloadToken}`,
      durationSec: inspected?.audioInfo?.durationSec || 0,
      fileSize: stat.size,
      format: fmt,
    };
  } catch (err) {
    return {
      success: false,
      error: `Gagal merender audio hasil mastering: ${err?.message || 'FFmpeg error.'}`,
    };
  }
}

module.exports = {
  resolveKieApiKey,
  isAllowedRemoteAudioUrl,
  isValidLocalAudioFile,
  checkKieCredits,
  uploadLocalAudioToKie,
  generateSongWithKie,
  generateCoverWithKie,
  getKieTaskStatus,
  downloadGeneratedTrackToLocal,
  remasterGeneratedTrack,
  editAudioSpeedTrack,
  exportMasteredAudio,
};
