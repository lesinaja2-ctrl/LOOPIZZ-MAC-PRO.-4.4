const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const zlib = require('zlib');
const { spawn, execFile } = require('child_process');
const {
  resolveFfmpegBinary,
  resolveFfprobeBinary,
  detectWorkingHwEncoder,
  supportsModernNvencPreset,
  supportsQsvIcq,
} = require('./ffmpegRunner.cjs');
const { OFFICIAL_TRANSLATION_MAP } = require('./quranTranslationsCatalog.cjs');

const ALLOWED_EDITIONS = {
  'id.indonesian': 'Indonesian — Kemenag RI (Indonesian Islamic Affairs Ministry)',
  'id.muntakhab': 'Indonesian — Quraish Shihab (Muntakhab)',
  'en.sahih': 'English — Sahih International',
  'en.asad': 'English — Muhammad Asad',
};

const LEGACY_TO_OFFICIAL_FALLBACK = {
  'id.indonesian': 'ind-indonesianislam',
  'id.muntakhab': 'ind-muhammadquraish',
  'en.sahih': 'eng-ummmuhammad',
  'en.asad': 'eng-muhammadasad',
};

const BASMALA_ARABIC = 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ';
const BASMALA_TRANSLATIONS = {
  'id.indonesian': 'Dengan nama Allah Yang Maha Pengasih, Maha Penyayang',
  'id.muntakhab': 'Dengan nama Allah Yang Maha Pengasih, Maha Penyayang',
  'en.sahih': 'In the name of Allah, the Entirely Merciful, the Especially Merciful',
  'en.asad': 'In the name of God, the Most Gracious, the Dispenser of Grace',
};

const surahCache = new Map();
const basmalaCache = new Map();
const murotalJobs = new Map();
const stagedCueSessions = new Map();

function ensureTempBaseDir() {
  const baseDir = path.join(os.tmpdir(), 'loopizz_murotal');
  fs.mkdirSync(baseDir, { recursive: true });
  return baseDir;
}

function getSafeSessionDir(sessionId) {
  const cleanId = String(sessionId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanId || cleanId.length < 4 || cleanId.length > 64) {
    throw new Error('Session ID tidak valid.');
  }
  const baseDir = path.resolve(ensureTempBaseDir());
  const sessionDir = path.resolve(baseDir, cleanId);
  if (!sessionDir.startsWith(baseDir + path.sep)) {
    throw new Error('Akses direktori tidak diizinkan.');
  }
  fs.mkdirSync(sessionDir, { recursive: true });
  return { baseDir, sessionDir, cleanId };
}

function toArabicIndic(num) {
  const digits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(num)
    .split('')
    .map((ch) => (ch >= '0' && ch <= '9' ? digits[Number(ch)] : ch))
    .join('');
}

function normalizeArabicForMatch(text) {
  return String(text || '')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\u0621-\u064A\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripLeadingBasmala(arabicText) {
  const raw = String(arabicText || '').trim();
  // Most alquran.cloud quran-uthmani surahs (2..114 except 9) start ayah 1 with Basmala (first 4 Arabic words)
  const words = raw.split(/\s+/);
  if (words.length >= 5) {
    const firstFourNorm = normalizeArabicForMatch(words.slice(0, 4).join(' '));
    if (
      firstFourNorm.includes('بسم') &&
      firstFourNorm.includes('الله') &&
      firstFourNorm.includes('الرحمن') &&
      firstFourNorm.includes('الرحيم')
    ) {
      return words.slice(4).join(' ').trim();
    }
  }
  return raw;
}

function execFilePromise(bin, args, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: timeoutMs, maxBuffer: 12 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        err.stderr = stderr;
        err.stdout = stdout;
        return reject(err);
      }
      resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

async function probeMediaDuration(filePath) {
  const ffprobeBin = resolveFfprobeBinary();
  if (!ffprobeBin || !filePath || !fs.existsSync(filePath)) return 0;
  try {
    const { stdout } = await execFilePromise(
      ffprobeBin,
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      15000
    );
    const parsed = JSON.parse(stdout || '{}');
    const dur = parseFloat(parsed?.format?.duration || '0');
    if (Number.isFinite(dur) && dur > 0) return dur;
    const stDur = parseFloat(parsed?.streams?.[0]?.duration || '0');
    return Number.isFinite(stDur) && stDur > 0 ? stDur : 0;
  } catch {
    return 0;
  }
}

async function fetchJsonWithTimeout(url, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} dari ${url}`);
    }
    return await resp.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchOfficialChapterJson(officialEditionId, chapterNo) {
  const urls = [
    `https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions/${officialEditionId}/${chapterNo}.min.json`,
    `https://raw.githubusercontent.com/fawazahmed0/quran-api/1/editions/${officialEditionId}/${chapterNo}.min.json`,
  ];
  let lastErr = null;
  for (const url of urls) {
    try {
      const json = await fetchJsonWithTimeout(url, 16000);
      if (json && Array.isArray(json.chapter) && json.chapter.length > 0) {
        return json.chapter;
      }
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error(`Terjemahan resmi (${officialEditionId}) tidak dapat diambil.`);
}

async function fetchOfficialBasmalaTranslation(editionId) {
  if (BASMALA_TRANSLATIONS[editionId]) return BASMALA_TRANSLATIONS[editionId];
  if (basmalaCache.has(editionId)) return basmalaCache.get(editionId);
  try {
    const ch1 = await fetchOfficialChapterJson(editionId, 1);
    const v1 = ch1.find((v) => Number(v.verse) === 1) || ch1[0];
    const txt = String(v1?.text || '').trim();
    if (txt) {
      basmalaCache.set(editionId, txt);
      return txt;
    }
  } catch {}
  return BASMALA_TRANSLATIONS['id.indonesian'];
}

async function fetchArabicUthmaniAyahs(surahNum) {
  try {
    const arUrl = `https://api.alquran.cloud/v1/surah/${surahNum}/quran-uthmani`;
    const json = await fetchJsonWithTimeout(arUrl, 15000);
    const arData = json?.data;
    if (arData && Array.isArray(arData.ayahs) && arData.ayahs.length > 0) {
      return {
        englishName: arData.englishName || `Surah ${surahNum}`,
        arabicName: arData.name || '',
        ayahs: arData.ayahs.map((a, idx) => ({
          numberInSurah: Number(a.numberInSurah) || idx + 1,
          text: String(a.text || '').trim(),
        })),
      };
    }
  } catch {}

  // Fallback to official Quran-API Uthmani Hafs script if alquran.cloud is unreachable
  const chapter = await fetchOfficialChapterJson('ara-quranuthmanihaf', surahNum);
  return {
    englishName: `Surah ${surahNum}`,
    arabicName: '',
    ayahs: chapter.map((v, idx) => ({
      numberInSurah: Number(v.verse) || idx + 1,
      text: String(v.text || '').trim(),
    })),
  };
}

async function fetchSurahWithTranslation(surahNumber, edition = 'id.indonesian') {
  const num = parseInt(String(surahNumber), 10);
  if (!Number.isInteger(num) || num < 1 || num > 114) {
    throw new Error('Nomor surah harus antara 1 sampai 114.');
  }

  const reqEd = String(edition || 'id.indonesian').trim();
  const isLegacy = Object.prototype.hasOwnProperty.call(ALLOWED_EDITIONS, reqEd);
  const officialMeta = OFFICIAL_TRANSLATION_MAP[reqEd] || null;
  const safeEdition = isLegacy || officialMeta ? reqEd : 'id.indonesian';

  const cacheKey = `${num}:${safeEdition}`;
  if (surahCache.has(cacheKey)) {
    return surahCache.get(cacheKey);
  }

  // Legacy 4 editions via alquran.cloud (with automatic fallback to official Quran-API mirror)
  if (Object.prototype.hasOwnProperty.call(ALLOWED_EDITIONS, safeEdition)) {
    try {
      const url = `https://api.alquran.cloud/v1/surah/${num}/editions/quran-uthmani,${safeEdition}`;
      const json = await fetchJsonWithTimeout(url, 15000);
      const editions = Array.isArray(json?.data) ? json.data : [];
      const arData = editions[0];
      const trData = editions[1];
      if (!arData || !Array.isArray(arData.ayahs) || arData.ayahs.length === 0) {
        throw new Error('Data ayat Al-Qur\'an tidak ditemukan.');
      }

      const ayahs = arData.ayahs.map((a, idx) => {
        const ayahNum = Number(a.numberInSurah) || idx + 1;
        let arabic = String(a.text || '').trim();
        if (num !== 1 && num !== 9 && ayahNum === 1) {
          arabic = stripLeadingBasmala(arabic);
        }
        const translation = String(trData?.ayahs?.[idx]?.text || '').trim();
        return {
          numberInSurah: ayahNum,
          arabic,
          translation,
        };
      });

      const result = {
        surahNumber: num,
        englishName: arData.englishName || `Surah ${num}`,
        arabicName: arData.name || '',
        numberOfAyahs: ayahs.length,
        edition: safeEdition,
        editionLabel: ALLOWED_EDITIONS[safeEdition],
        direction: 'ltr',
        basmalaTranslation: BASMALA_TRANSLATIONS[safeEdition] || BASMALA_TRANSLATIONS['id.indonesian'],
        ayahs,
      };
      surahCache.set(cacheKey, result);
      return result;
    } catch (legacyErr) {
      const fallbackOfficial = LEGACY_TO_OFFICIAL_FALLBACK[safeEdition];
      if (!fallbackOfficial) throw legacyErr;
      // Fall through using official Quran-API mirror
      const [arResult, trChapter, basmalaTr] = await Promise.all([
        fetchArabicUthmaniAyahs(num),
        fetchOfficialChapterJson(fallbackOfficial, num),
        fetchOfficialBasmalaTranslation(fallbackOfficial),
      ]);
      const trMap = new Map();
      for (const row of trChapter) {
        trMap.set(Number(row.verse), String(row.text || '').trim());
      }
      const ayahs = arResult.ayahs.map((a, idx) => {
        let arabic = a.text;
        if (num !== 1 && num !== 9 && a.numberInSurah === 1) {
          arabic = stripLeadingBasmala(arabic);
        }
        return {
          numberInSurah: a.numberInSurah,
          arabic,
          translation: trMap.get(a.numberInSurah) || String(trChapter[idx]?.text || '').trim(),
        };
      });
      const result = {
        surahNumber: num,
        englishName: arResult.englishName,
        arabicName: arResult.arabicName,
        numberOfAyahs: ayahs.length,
        edition: safeEdition,
        editionLabel: ALLOWED_EDITIONS[safeEdition],
        direction: 'ltr',
        basmalaTranslation: BASMALA_TRANSLATIONS[safeEdition] || basmalaTr,
        ayahs,
      };
      surahCache.set(cacheKey, result);
      return result;
    }
  }

  // Official 290 editions from fawazahmed0/quran-api combined with Uthmani Arabic script
  const [arResult, trChapter, basmalaTr] = await Promise.all([
    fetchArabicUthmaniAyahs(num),
    fetchOfficialChapterJson(safeEdition, num),
    num === 1 ? Promise.resolve('') : fetchOfficialBasmalaTranslation(safeEdition),
  ]);

  const trMap = new Map();
  for (const row of trChapter) {
    trMap.set(Number(row.verse), String(row.text || '').trim());
  }

  const ayahs = arResult.ayahs.map((a, idx) => {
    let arabic = a.text;
    if (num !== 1 && num !== 9 && a.numberInSurah === 1) {
      arabic = stripLeadingBasmala(arabic);
    }
    return {
      numberInSurah: a.numberInSurah,
      arabic,
      translation: trMap.get(a.numberInSurah) || String(trChapter[idx]?.text || '').trim(),
    };
  });

  const resolvedBasmala =
    num === 1
      ? ayahs[0]?.translation || BASMALA_TRANSLATIONS['id.indonesian']
      : basmalaTr || BASMALA_TRANSLATIONS['id.indonesian'];

  const result = {
    surahNumber: num,
    englishName: arResult.englishName,
    arabicName: arResult.arabicName,
    numberOfAyahs: ayahs.length,
    edition: safeEdition,
    editionLabel: officialMeta?.label || safeEdition,
    direction: officialMeta?.direction || 'ltr',
    basmalaTranslation: resolvedBasmala,
    ayahs,
  };
  surahCache.set(cacheKey, result);
  return result;
}

async function detectAudioSilences(ffmpegBin, audioPath) {
  try {
    const args = [
      '-i',
      audioPath,
      '-af',
      'silencedetect=noise=-30dB:d=0.35',
      '-f',
      'null',
      '-',
    ];
    const { stderr } = await new Promise((resolve) => {
      const proc = spawn(ffmpegBin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let errBuf = '';
      proc.stderr.on('data', (chunk) => {
        errBuf += chunk.toString();
      });
      proc.on('close', () => resolve({ stderr: errBuf }));
      proc.on('error', () => resolve({ stderr: '' }));
    });

    const pauses = [];
    let currentStart = null;
    const lines = stderr.split(/\r?\n/);
    for (const line of lines) {
      const sMatch = line.match(/silence_start:\s*([0-9.]+)/);
      if (sMatch) {
        currentStart = parseFloat(sMatch[1]);
        continue;
      }
      const eMatch = line.match(/silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)/);
      if (eMatch) {
        const end = parseFloat(eMatch[1]);
        const dur = parseFloat(eMatch[2]);
        const start = currentStart !== null ? currentStart : Math.max(0, end - dur);
        pauses.push({
          start,
          end,
          mid: (start + end) / 2,
          duration: dur,
        });
        currentStart = null;
      }
    }
    return pauses;
  } catch {
    return [];
  }
}

async function runHuggingFaceWhisperChunks(ffmpegBin, audioPath, durationSec, hfToken) {
  const token = String(hfToken || '').trim();
  if (!token) return { ok: false, reason: 'no_token', chunks: [] };

  const tmpWork = fs.mkdtempSync(path.join(ensureTempBaseDir(), 'hf_align_'));
  const maxChunkSec = 45;
  // Cap HF ASR scan to first 12 minutes (16 chunks max) to avoid excessive waits, rest smoothly aligned via silence detection
  const scanDuration = Math.min(durationSec, 720);
  const numChunks = Math.max(1, Math.ceil(scanDuration / maxChunkSec));
  const endpoints = [
    'https://router.huggingface.co/hf-inference/models/openai/whisper-large-v3-turbo',
    'https://router.huggingface.co/hf-inference/models/openai/whisper-large-v3',
  ];

  const allSegments = [];
  let activeModel = '';
  let lastError = '';

  try {
    for (let c = 0; c < numChunks; c++) {
      const startSec = c * maxChunkSec;
      const chunkDur = Math.min(maxChunkSec, scanDuration - startSec);
      if (chunkDur < 0.8) break;

      const chunkFile = path.join(tmpWork, `chunk_${c}.mp3`);
      await execFilePromise(
        ffmpegBin,
        [
          '-y',
          '-ss',
          startSec.toFixed(2),
          '-t',
          chunkDur.toFixed(2),
          '-i',
          audioPath,
          '-ac',
          '1',
          '-ar',
          '16000',
          '-b:a',
          '48k',
          chunkFile,
        ],
        30000
      );

      const audioBytes = fs.readFileSync(chunkFile);
      let chunkJson = null;

      for (const ep of endpoints) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 35000);
        try {
          const resp = await fetch(`${ep}?return_timestamps=true`, {
            method: 'POST',
            signal: controller.signal,
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'audio/mpeg',
              Accept: 'application/json',
            },
            body: audioBytes,
          });
          clearTimeout(timeout);
          if (resp.ok) {
            chunkJson = await resp.json();
            activeModel = ep.split('/models/')[1] || 'whisper';
            break;
          } else {
            const errTxt = await resp.text().catch(() => '');
            lastError = `HTTP ${resp.status}: ${errTxt.slice(0, 140)}`;
            if (resp.status === 401 || resp.status === 403) {
              return { ok: false, reason: 'auth_error', error: 'Token Hugging Face tidak valid atau belum memiliki izin Inference.', chunks: [] };
            }
          }
        } catch (e) {
          clearTimeout(timeout);
          lastError = e?.message || 'Timeout';
        }
      }

      if (!chunkJson) {
        if (c === 0) {
          return { ok: false, reason: 'hf_unavailable', error: lastError, chunks: [] };
        }
        break;
      }

      const rawChunks = Array.isArray(chunkJson.chunks) ? chunkJson.chunks : [];
      if (rawChunks.length > 0) {
        for (const seg of rawChunks) {
          const ts = Array.isArray(seg.timestamp) ? seg.timestamp : [0, chunkDur];
          const s = startSec + (typeof ts[0] === 'number' ? ts[0] : 0);
          const e = startSec + (typeof ts[1] === 'number' ? ts[1] : chunkDur);
          allSegments.push({
            start: Math.max(0, s),
            end: Math.min(durationSec, Math.max(s + 0.3, e)),
            text: normalizeArabicForMatch(seg.text || ''),
          });
        }
      } else if (typeof chunkJson.text === 'string' && chunkJson.text.trim()) {
        allSegments.push({
          start: startSec,
          end: startSec + chunkDur,
          text: normalizeArabicForMatch(chunkJson.text),
        });
      }
    }

    return { ok: allSegments.length > 0, model: activeModel, chunks: allSegments, error: lastError };
  } finally {
    try {
      fs.rmSync(tmpWork, { recursive: true, force: true });
    } catch {}
  }
}

function wordOverlapScore(targetNorm, candNorm) {
  if (!targetNorm || !candNorm) return 0;
  const tWords = targetNorm.split(' ').filter((w) => w.length >= 2);
  if (tWords.length === 0) return 0;
  const cSet = new Set(candNorm.split(' ').filter((w) => w.length >= 2));
  let hits = 0;
  for (const w of tWords) {
    if (cSet.has(w)) hits++;
  }
  return hits / tWords.length;
}

function buildAlignedCues(items, durationSec, pauses, hfChunks) {
  const safeDur = Math.max(2, durationSec || items.length * 5);
  // Find leading & trailing silence so subtitles begin right when recitation starts
  let speechStart = 0;
  let speechEnd = safeDur;
  if (pauses.length > 0) {
    if (pauses[0].start < 0.35 && pauses[0].end < safeDur * 0.25) {
      speechStart = Math.max(0, pauses[0].end - 0.12);
    }
    const lastPause = pauses[pauses.length - 1];
    if (lastPause.end > safeDur - 0.5 && lastPause.start > speechStart + 1.5) {
      speechEnd = Math.min(safeDur, lastPause.start + 0.15);
    }
  }
  const activeSpan = Math.max(1.5, speechEnd - speechStart);

  // Estimate acoustic weight per verse (letters + madd/elongations + end-of-ayah waqaf pause)
  const weights = items.map((item) => {
    const norm = normalizeArabicForMatch(item.arabic);
    const letterLen = Math.max(6, norm.replace(/\s+/g, '').length);
    const maddCount = (item.arabic.match(/[آـٰٓ]/g) || []).length;
    return letterLen + maddCount * 2.2 + 4.5;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  // Build expected boundary times
  const boundaries = [speechStart];
  let cumW = 0;
  for (let i = 0; i < items.length - 1; i++) {
    cumW += weights[i];
    const expectedTime = speechStart + (cumW / totalWeight) * activeSpan;
    boundaries.push(expectedTime);
  }
  boundaries.push(speechEnd);

  // If Hugging Face ASR chunks exist, refine internal boundaries using lexical anchor matching
  if (Array.isArray(hfChunks) && hfChunks.length >= 2) {
    let minSegIdx = 0;
    for (let i = 1; i < items.length; i++) {
      const targetNorm = normalizeArabicForMatch(items[i].arabic);
      const expected = boundaries[i];
      const searchWindow = Math.max(8, activeSpan * 0.08);
      let bestScore = 0.35;
      let bestStart = null;
      let bestSegIdx = minSegIdx;

      for (let s = minSegIdx; s < hfChunks.length; s++) {
        const seg = hfChunks[s];
        if (Math.abs(seg.start - expected) > searchWindow) continue;
        const score = wordOverlapScore(targetNorm, seg.text);
        if (score > bestScore) {
          bestScore = score;
          bestStart = seg.start;
          bestSegIdx = s;
        }
      }
      if (bestStart !== null && bestStart > boundaries[i - 1] + 0.8 && bestStart < speechEnd - 0.8) {
        boundaries[i] = bestStart;
        minSegIdx = bestSegIdx;
      }
    }
  }

  // Snap internal boundaries to nearest detected acoustic silence/waqaf pause within a tight adaptive window
  if (pauses.length > 0) {
    const usedPauses = new Set();
    for (let i = 1; i < items.length; i++) {
      const prevT = boundaries[i - 1];
      const curT = boundaries[i];
      const nextT = boundaries[i + 1];
      const maxSnap = Math.min(2.8, Math.max(0.7, (nextT - prevT) * 0.28));

      let bestPauseIdx = -1;
      let bestDist = maxSnap;
      for (let p = 0; p < pauses.length; p++) {
        if (usedPauses.has(p)) continue;
        const pm = pauses[p].mid;
        if (pm <= prevT + 0.6 || pm >= nextT - 0.6) continue;
        const dist = Math.abs(pm - curT);
        if (dist < bestDist) {
          bestDist = dist;
          bestPauseIdx = p;
        }
      }
      if (bestPauseIdx >= 0) {
        usedPauses.add(bestPauseIdx);
        boundaries[i] = pauses[bestPauseIdx].mid;
      }
    }
  }

  // Enforce strict monotonicity & minimum 0.8s per cue
  for (let i = 1; i < boundaries.length - 1; i++) {
    const minT = boundaries[i - 1] + 0.8;
    const maxT = Math.max(minT + 0.2, boundaries[boundaries.length - 1] - (boundaries.length - 1 - i) * 0.8);
    if (boundaries[i] < minT) boundaries[i] = minT;
    if (boundaries[i] > maxT) boundaries[i] = maxT;
  }

  return items.map((item, idx) => ({
    id: `mcue_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    label: item.label,
    startSec: Number(boundaries[idx].toFixed(2)),
    endSec: Number(Math.max(boundaries[idx] + 0.5, boundaries[idx + 1]).toFixed(2)),
    arabic: item.arabic,
    translation: item.translation,
  }));
}

async function alignMurotalSubtitles({
  audioLocalPath,
  audioTracks = [],
  audioDurationSec = 0,
  surahNumber = 36,
  ayahStart = 1,
  ayahEnd = 0,
  includeBasmala = true,
  edition = 'id.indonesian',
  hfToken = '',
}) {
  const ffmpegBin = resolveFfmpegBinary();
  const surahData = await fetchSurahWithTranslation(surahNumber, edition);

  const totalAyahs = surahData.ayahs.length;
  const fromIdx = Math.max(1, Math.min(totalAyahs, parseInt(String(ayahStart || 1), 10) || 1));
  const toIdx =
    ayahEnd && parseInt(String(ayahEnd), 10) >= fromIdx
      ? Math.min(totalAyahs, parseInt(String(ayahEnd), 10))
      : totalAyahs;

  const selectedAyahs = surahData.ayahs.slice(fromIdx - 1, toIdx);
  const items = [];
  if (includeBasmala && surahData.surahNumber !== 1 && surahData.surahNumber !== 9 && fromIdx === 1) {
    items.push({
      label: 'Basmala',
      arabic: BASMALA_ARABIC,
      translation:
        surahData.basmalaTranslation ||
        BASMALA_TRANSLATIONS[surahData.edition] ||
        BASMALA_TRANSLATIONS['id.indonesian'],
    });
  }

  for (const a of selectedAyahs) {
    items.push({
      label: `${surahData.surahNumber}:${a.numberInSurah}`,
      arabic: `${a.arabic} ﴿${toArabicIndic(a.numberInSurah)}﴾`,
      translation: a.translation,
    });
  }

  let probedDur = Number(audioDurationSec) || 0;
  let pauses = [];
  let hfResult = { ok: false, reason: 'no_audio', chunks: [] };

  const validTracks = Array.isArray(audioTracks)
    ? audioTracks.filter(
        (t) =>
          t &&
          !t.isMuted &&
          typeof t.localPath === 'string' &&
          fs.existsSync(t.localPath) &&
          fs.statSync(t.localPath).isFile()
      )
    : [];

  let analysisAudioPath = null;
  let tempAlignDir = null;

  try {
    if (validTracks.length === 1) {
      const t0 = validTracks[0];
      const trimS = Math.max(0, Number(t0.trimStartSec) || 0);
      const trimE = Number(t0.trimEndSec) || 0;
      const spd = Math.max(0.25, Math.min(4, Number(t0.speed) || 1));
      if (trimS <= 0.05 && trimE <= 0 && Math.abs(spd - 1) <= 0.02) {
        analysisAudioPath = t0.localPath;
      }
    } else if (
      validTracks.length === 0 &&
      audioLocalPath &&
      typeof audioLocalPath === 'string' &&
      fs.existsSync(audioLocalPath) &&
      fs.statSync(audioLocalPath).isFile()
    ) {
      analysisAudioPath = audioLocalPath;
    }

    // Concatenate / trim / speed-adjust multiple or edited tracks into one fast 16kHz mono wav for alignment
    if (!analysisAudioPath && validTracks.length > 0 && ffmpegBin) {
      tempAlignDir = fs.mkdtempSync(path.join(ensureTempBaseDir(), 'align_mix_'));
      const combinedPath = path.join(tempAlignDir, 'combined_align.wav');
      const ffArgs = ['-y'];
      const filterParts = [];
      const concatTags = [];

      validTracks.forEach((tr, idx) => {
        ffArgs.push('-i', tr.localPath);
        const chain = [];
        const trimS = Math.max(0, Number(tr.trimStartSec) || 0);
        const trimE = Number(tr.trimEndSec) || 0;
        if (trimS > 0.01 || trimE > trimS + 0.1) {
          const trimArgs = [];
          if (trimS > 0.01) trimArgs.push(`start=${trimS.toFixed(3)}`);
          if (trimE > trimS + 0.1) trimArgs.push(`end=${trimE.toFixed(3)}`);
          chain.push(`atrim=${trimArgs.join(':')}`, 'asetpts=PTS-STARTPTS');
        }
        let spd = Math.max(0.25, Math.min(4, Number(tr.speed) || 1));
        if (Math.abs(spd - 1) > 0.01) {
          let rem = spd;
          while (rem > 2.0) {
            chain.push('atempo=2.0');
            rem /= 2.0;
          }
          while (rem < 0.5) {
            chain.push('atempo=0.5');
            rem /= 0.5;
          }
          chain.push(`atempo=${rem.toFixed(3)}`);
        }
        chain.push('aresample=16000', 'aformat=sample_fmts=s16:channel_layouts=mono');
        const tag = `[at_${idx}]`;
        filterParts.push(`[${idx}:a]${chain.join(',')}${tag}`);
        concatTags.push(tag);
      });

      if (concatTags.length === 1) {
        filterParts.push(`${concatTags[0]}anull[amix_align]`);
      } else {
        filterParts.push(`${concatTags.join('')}concat=n=${concatTags.length}:v=0:a=1[amix_align]`);
      }
      ffArgs.push('-filter_complex', filterParts.join(';'), '-map', '[amix_align]', '-c:a', 'pcm_s16le', combinedPath);
      await execFilePromise(ffmpegBin, ffArgs, 90000);
      if (fs.existsSync(combinedPath)) {
        analysisAudioPath = combinedPath;
      }
    }

    if (analysisAudioPath && fs.existsSync(analysisAudioPath)) {
      const d = await probeMediaDuration(analysisAudioPath);
      if (d > 0) probedDur = d;
      if (ffmpegBin) {
        pauses = await detectAudioSilences(ffmpegBin, analysisAudioPath);
        if (hfToken && String(hfToken).trim().length > 5) {
          hfResult = await runHuggingFaceWhisperChunks(ffmpegBin, analysisAudioPath, probedDur || 60, hfToken);
        }
      }
    }
  } finally {
    if (tempAlignDir) {
      try {
        fs.rmSync(tempAlignDir, { recursive: true, force: true });
      } catch {}
    }
  }

  const finalDur = probedDur > 0 ? probedDur : Math.max(10, items.length * 5);
  const cues = buildAlignedCues(items, finalDur, pauses, hfResult.ok ? hfResult.chunks : []);

  let alignMethod = 'Estimasi Panjang Ayat';
  if (hfResult.ok) {
    alignMethod = `Hugging Face Whisper (${hfResult.model || 'whisper'}) + Waqaf Audio`;
  } else if (pauses.length > 0) {
    alignMethod = 'Deteksi Jeda Waqaf Audio (FFmpeg)';
  }

  return {
    success: true,
    surahNumber: surahData.surahNumber,
    surahName: surahData.englishName,
    surahArabicName: surahData.arabicName,
    edition: surahData.edition,
    editionLabel: surahData.editionLabel,
    durationSec: finalDur,
    alignMethod,
    hfUsed: Boolean(hfResult.ok),
    hfWarning:
      hfToken && !hfResult.ok
        ? hfResult.error || 'Model Hugging Face sedang sibuk/loading; fallback otomatis ke Deteksi Jeda Waqaf Audio.'
        : null,
    cues,
  };
}

function stageCueBatch({ sessionId, cues = [] }) {
  const { sessionDir, cleanId } = getSafeSessionDir(sessionId);
  if (!Array.isArray(cues) || cues.length === 0) {
    return { success: true, sessionId: cleanId, savedCount: 0 };
  }

  let savedCount = 0;
  for (const cue of cues) {
    const idx = parseInt(String(cue?.index), 10);
    if (!Number.isInteger(idx) || idx < 0 || idx > 5000) continue;
    const dataUrl = String(cue?.pngDataUrl || cue?.pngBase64 || '');
    if (!dataUrl.startsWith('data:image/png;base64,')) continue;
    const b64 = dataUrl.slice('data:image/png;base64,'.length);
    const buf = Buffer.from(b64, 'base64');
    if (buf.length < 64 || buf.length > 20 * 1024 * 1024) continue;
    const outFile = path.resolve(sessionDir, `cue_${String(idx).padStart(4, '0')}.png`);
    if (!outFile.startsWith(sessionDir + path.sep)) continue;
    fs.writeFileSync(outFile, buf);
    savedCount++;
  }

  stagedCueSessions.set(cleanId, { sessionDir, updatedAt: Date.now() });
  return { success: true, sessionId: cleanId, savedCount };
}

const PNG_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function pngCrc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = PNG_CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const lenBuf = Buffer.allocUnsafe(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.allocUnsafe(4);
  crcBuf.writeUInt32BE(pngCrc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function writeTransparentPngSync(outPath, width, height) {
  const w = Math.max(2, Math.round(Number(width) || 32));
  const h = Math.max(2, Math.round(Number(height) || 32));
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = w * 4 + 1;
  const raw = Buffer.alloc(stride * h);
  const compressed = zlib.deflateSync(raw, { level: 1 });
  const pngBuf = Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(outPath, pngBuf);
  return outPath;
}

function escapeConcatPath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/'/g, "'\\''");
}

function parseFfmpegTimeToSec(line) {
  const m = String(line || '').match(/time=(\d{2}):(\d{2}):(\d{2}\.\d+)/);
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + parseFloat(m[3]);
}

const MUROTAL_AUDIO_EFFECT_SPECS = {
  original: null,
  masjid_nabawi: {
    label: 'Masjid Nabawi (Kubah Megah)',
    hpHz: 80, lowGain: 1.5, midHz: 2600, midGain: 2.0, highGain: 2.0,
    dampingHz: 3800, compDb: -18, compRatio: 2.8,
    aecho1: '0.8:0.86:47|89|149|223:0.46|0.36|0.28|0.20',
    aecho2: '0.8:0.82:331|487|691:0.32|0.22|0.14',
  },
  masjidil_haram: {
    label: 'Masjidil Haram (Gema Agung)',
    hpHz: 90, lowGain: 1.0, midHz: 3000, midGain: 2.8, highGain: 2.8,
    dampingHz: 4600, compDb: -19, compRatio: 3.2,
    aecho1: '0.8:0.88:59|113|193|293:0.50|0.40|0.32|0.24',
    aecho2: '0.8:0.84:419|613|863:0.36|0.26|0.16',
  },
  masjid_agung: {
    label: 'Masjid Agung Kubah Besar',
    hpHz: 85, lowGain: 1.2, midHz: 2400, midGain: 1.8, highGain: 1.5,
    dampingHz: 3400, compDb: -18, compRatio: 2.6,
    aecho1: '0.8:0.86:41|79|131|197:0.42|0.33|0.24|0.16',
    aecho2: '0.8:0.80:281|419:0.26|0.15',
  },
  mushola_hangat: {
    label: 'Mushola Hangat & Intim',
    hpHz: 75, lowGain: 2.2, midHz: 2200, midGain: 1.2, highGain: 0.8,
    dampingHz: 3100, compDb: -17, compRatio: 2.3,
    aecho1: '0.8:0.84:29|59|97|149:0.36|0.26|0.18|0.12',
    aecho2: null,
  },
  cathedral_deep: {
    label: 'Aula Kubah Dalam (Deep Hall)',
    hpHz: 70, lowGain: 2.4, midHz: 2300, midGain: 1.5, highGain: 1.5,
    dampingHz: 2900, compDb: -20, compRatio: 3.0,
    aecho1: '0.8:0.88:67|131|211|317:0.52|0.42|0.34|0.26',
    aecho2: '0.8:0.86:463|683|971:0.38|0.28|0.18',
  },
  qari_merdu: {
    label: 'Qari Merdu & Lembut (Silky)',
    hpHz: 85, lowGain: 2.4, midHz: 3200, midGain: 2.2, highGain: 2.6,
    dampingHz: 4200, compDb: -19, compRatio: 3.0,
    aecho1: '0.8:0.86:37|73|127|191:0.44|0.34|0.25|0.17',
    aecho2: '0.8:0.80:277|409:0.24|0.14',
  },
  tahajud_syahdu: {
    label: 'Tahajud Malam Syahdu',
    hpHz: 75, lowGain: 3.0, midHz: 2500, midGain: 1.0, highGain: 1.8,
    dampingHz: 3200, compDb: -20, compRatio: 2.8,
    aecho1: '0.8:0.86:53|101|167|251:0.48|0.38|0.28|0.20',
    aecho2: '0.8:0.84:379|557|769:0.32|0.22|0.14',
  },
  angelic_shimmer: {
    label: 'Kilau Syahdu (Angelic Air)',
    hpHz: 95, lowGain: 0.8, midHz: 3800, midGain: 2.5, highGain: 4.5,
    dampingHz: 6500, compDb: -18, compRatio: 2.8,
    aecho1: '0.8:0.86:43|83|139|211:0.46|0.36|0.28|0.20',
    aecho2: '0.8:0.82:313|467|659:0.30|0.22|0.14',
  },
  warm_velvet: {
    label: 'Beludru Hangat (Warm Velvet)',
    hpHz: 65, lowGain: 4.2, midHz: 1800, midGain: 1.2, highGain: -1.0,
    dampingHz: 2400, compDb: -19, compRatio: 3.0,
    aecho1: '0.8:0.84:37|71|113|173:0.40|0.30|0.22|0.14',
    aecho2: null,
  },
  subuh_damai: {
    label: 'Subuh Damai (Morning Mist)',
    hpHz: 85, lowGain: 1.4, midHz: 2900, midGain: 2.0, highGain: 3.0,
    dampingHz: 4800, compDb: -18, compRatio: 2.5,
    aecho1: '0.8:0.86:41|79|127|193:0.42|0.32|0.24|0.16',
    aecho2: '0.8:0.80:283|421:0.24|0.14',
  },
  crystal_clear: {
    label: 'Jernih Kristal (HD Clarity)',
    hpHz: 105, lowGain: -0.5, midHz: 3400, midGain: 3.6, highGain: 5.0,
    dampingHz: 6800, compDb: -18, compRatio: 3.2,
    aecho1: '0.8:0.84:23|47|79:0.26|0.18|0.10',
    aecho2: null,
  },
  studio_qari_pro: {
    label: 'Studio Rekaman Qari Pro',
    hpHz: 90, lowGain: 2.0, midHz: 3000, midGain: 2.6, highGain: 3.2,
    dampingHz: 4800, compDb: -21, compRatio: 3.8,
    aecho1: '0.8:0.84:29|57|97:0.30|0.20|0.12',
    aecho2: null,
  },
  podcast_dakwah: {
    label: 'Radio & Podcast Dakwah',
    hpHz: 95, lowGain: 3.0, midHz: 2800, midGain: 2.8, highGain: 2.5,
    dampingHz: 4200, compDb: -23, compRatio: 4.5,
    aecho1: '0.8:0.84:19|41:0.20|0.10',
    aecho2: null,
  },
  de_noise_clean: {
    label: 'Bersih Anti-Mendem & Cerah',
    hpHz: 130, lowGain: -2.0, midHz: 3600, midGain: 3.4, highGain: 4.2,
    dampingHz: 5500, compDb: -20, compRatio: 3.4,
    aecho1: '0.8:0.84:23|49|83:0.24|0.16|0.10',
    aecho2: null,
  },
  gua_hira: {
    label: 'Gema Gua Hira (Deep Echo)',
    hpHz: 80, lowGain: 2.2, midHz: 2100, midGain: 1.5, highGain: 0.6,
    dampingHz: 2600, compDb: -19, compRatio: 2.8,
    aecho1: '0.8:0.88:97|199|347|521:0.52|0.42|0.34|0.24',
    aecho2: '0.8:0.85:691|947:0.34|0.22',
  },
  lembah_gema: {
    label: 'Lembah Gema (Canyon Echo)',
    hpHz: 90, lowGain: 1.2, midHz: 2700, midGain: 2.0, highGain: 2.0,
    dampingHz: 3600, compDb: -19, compRatio: 3.0,
    aecho1: '0.8:0.88:127|263|449|673:0.54|0.44|0.36|0.26',
    aecho2: '0.8:0.86:887|1213:0.36|0.24',
  },
  epic_stadium_3d: {
    label: '3D Spatial Wide & Megah',
    hpHz: 85, lowGain: 2.0, midHz: 3100, midGain: 2.4, highGain: 3.4,
    dampingHz: 5200, compDb: -20, compRatio: 3.2,
    aecho1: '0.8:0.88:53|107|179|269:0.48|0.38|0.30|0.22',
    aecho2: '0.8:0.84:389|577|811:0.32|0.22|0.14',
  },
};

function buildMurotalAudioFilterChain({
  audIdx,
  inputTagOverride = '',
  audioEffectEnabled,
  audioEffectPreset,
  audioReverbMix,
  audioClarity,
  audioWarmth,
  audioStereoWidth,
  useAudioZeroClick,
  totalDur,
}) {
  const presetKey = Object.prototype.hasOwnProperty.call(MUROTAL_AUDIO_EFFECT_SPECS, String(audioEffectPreset || ''))
    ? String(audioEffectPreset)
    : 'original';
  const spec = audioEffectEnabled ? MUROTAL_AUDIO_EFFECT_SPECS[presetKey] : null;
  const parts = [];
  const logs = [];
  const srcTag = inputTagOverride || `[${audIdx}:a:0]`;
  const finalTag = inputTagOverride ? '[amur_out]' : '[aout]';

  if (!spec) {
    if (useAudioZeroClick && totalDur > 2.0) {
      const fadeOutDur = Math.min(0.6, totalDur * 0.15);
      const fadeOutStart = Math.max(0.2, totalDur - fadeOutDur);
      parts.push(
        `${srcTag}afade=t=in:st=0:d=0.15,afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${fadeOutDur.toFixed(3)}${finalTag}`
      );
      logs.push(`[AUDIO] Audio Zero-Click aktif (transisi halus awal & akhir).`);
      return { filters: parts, outTag: finalTag, logs };
    }
    return { filters: [], outTag: inputTagOverride || `${audIdx}:a:0`, logs };
  }

  const fNum = (v, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fb;
  };
  const mixNorm = Math.max(0, Math.min(1, fNum(audioReverbMix, 50) / 100));
  const clarityDb = Math.max(-6, Math.min(8, fNum(audioClarity, 0)));
  const warmthDb = Math.max(-6, Math.min(8, fNum(audioWarmth, 0)));
  const widthNorm = Math.max(0, Math.min(1, fNum(audioStereoWidth, 45) / 100));

  const effLowGain = Math.max(-8, Math.min(10, spec.lowGain * 0.5 + warmthDb));
  const effMidGain = Math.max(-6, Math.min(9, spec.midGain * 0.6 + clarityDb * 0.45));
  const effHighGain = Math.max(-8, Math.min(10, spec.highGain * 0.5 + clarityDb * 0.85));
  const compThreshLinear = Math.max(0.01, Math.min(0.95, Math.pow(10, spec.compDb / 20)));

  // Normalize to stereo 48kHz -> highpass -> 3-band vocal EQ -> gentle vocal compressor
  const baseChain = [
    'aformat=sample_rates=48000:channel_layouts=stereo',
    `highpass=f=${spec.hpHz}`,
    `bass=g=${effLowGain.toFixed(2)}:f=220:w=0.8`,
    `equalizer=f=${spec.midHz}:t=q:w=1.2:g=${effMidGain.toFixed(2)}`,
    `treble=g=${effHighGain.toFixed(2)}:f=5800:w=0.8`,
    `acompressor=threshold=${compThreshLinear.toFixed(4)}:ratio=${spec.compRatio.toFixed(2)}:attack=8:release=200:makeup=1.2`,
  ].join(',');

  let postTag = '[amur_base]';
  parts.push(`${srcTag}${baseChain}[amur_base]`);

  // Parallel Dry/Wet Reverb + Echo branch
  if (mixNorm > 0.01 && spec.aecho1) {
    const wetSteps = [`aecho=${spec.aecho1}`];
    if (spec.aecho2) {
      wetSteps.push(`aecho=${spec.aecho2}`);
    }
    wetSteps.push('highpass=f=130', `lowpass=f=${spec.dampingHz}`);
    const wetStereoMul = 1.0 + widthNorm * 1.15;
    if (wetStereoMul > 1.04) {
      wetSteps.push(`extrastereo=m=${wetStereoMul.toFixed(2)}`);
    }

    const dryW = Math.max(0.55, 1.0 - mixNorm * 0.35);
    const wetW = mixNorm * 0.88;

    parts.push(`[amur_base]asplit=2[amur_dry][amur_wet_in]`);
    parts.push(`[amur_wet_in]${wetSteps.join(',')}[amur_wet]`);
    parts.push(
      `[amur_dry][amur_wet]amix=inputs=2:weights=${dryW.toFixed(3)} ${wetW.toFixed(3)}:normalize=0:duration=first[amur_mixed]`
    );
    postTag = '[amur_mixed]';
  }

  // Final stereo polish, anti-clipping brickwall limiter, and optional zero-click fade
  const finalSteps = [];
  const mainStereoMul = 1.0 + widthNorm * 0.45;
  if (mainStereoMul > 1.04) {
    finalSteps.push(`extrastereo=m=${mainStereoMul.toFixed(2)}`);
  }
  finalSteps.push('alimiter=limit=0.95:attack=5:release=60');

  if (useAudioZeroClick && totalDur > 2.0) {
    const fadeOutDur = Math.min(0.6, totalDur * 0.15);
    const fadeOutStart = Math.max(0.2, totalDur - fadeOutDur);
    finalSteps.push(
      `afade=t=in:st=0:d=0.15`,
      `afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${fadeOutDur.toFixed(3)}`
    );
  }

  parts.push(`${postTag}${finalSteps.join(',')}${finalTag}`);
  logs.push(
    `[EFEK AUDIO] ${spec.label} aktif (Gema ${Math.round(mixNorm * 100)}%, Jernih ${clarityDb >= 0 ? '+' : ''}${clarityDb.toFixed(1)}dB, Hangat ${warmthDb >= 0 ? '+' : ''}${warmthDb.toFixed(1)}dB, Stereo ${Math.round(widthNorm * 100)}%).`
  );

  return { filters: parts, outTag: finalTag, logs };
}

function startMurotalRenderJob(payload = {}) {
  const ffmpegBin = resolveFfmpegBinary();
  if (!ffmpegBin) {
    return { success: false, error: 'FFmpeg tidak ditemukan di komputer ini.' };
  }

  const {
    projectName = 'Murotal_Project',
    audioLocalPath,
    videoLocalPath = null,
    videoType = 'video', // 'video' | 'image' | 'none'
    outputFolder = '',
    width = 1920,
    height = 1080,
    fps = 30,
    format = 'mp4',
    crf = 18,
    preset = 'superfast',
    audioBitrate = '192k',
    videoDimOpacity = 0.25,
    seamlessTransition = true,
    crossfadeDuration = 1.5,
    audioZeroClick = true,
    audioEffectEnabled = false,
    audioEffectPreset = 'original',
    audioReverbMix = 55,
    audioClarity = 0,
    audioWarmth = 0,
    audioStereoWidth = 45,
    durationSec = 0,
    subtitleEnabled = true,
    sessionId = '',
    cueTimeline = [], // [{ index, startSec, endSec }]
  } = payload;

  if (!audioLocalPath || !fs.existsSync(audioLocalPath) || !fs.statSync(audioLocalPath).isFile()) {
    return { success: false, error: 'File Audio Murotal tidak ditemukan. Silakan Import Audio Murotal terlebih dahulu.' };
  }

  const fNum = (v, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fb;
  };
  const safeW = Math.max(320, Math.min(3840, Math.round(fNum(width, 1920) / 2) * 2));
  const safeH = Math.max(320, Math.min(3840, Math.round(fNum(height, 1080) / 2) * 2));
  const safeFps = [24, 30, 60].includes(Number(fps)) ? Number(fps) : 30;
  const safeFormat = ['mp4', 'mkv', 'mov'].includes(String(format).toLowerCase())
    ? String(format).toLowerCase()
    : 'mp4';
  const rawCrf = Math.round(fNum(crf, 17));
  const safeCrf = Math.max(14, Math.min(18, rawCrf >= 21 ? 17 : rawCrf));
  const allowedPresets = ['ultrafast', 'superfast', 'veryfast', 'fast', 'medium'];
  const rawPreset = allowedPresets.includes(String(preset)) ? String(preset) : 'superfast';
  const safePreset = rawPreset === 'ultrafast' ? 'superfast' : rawPreset;
  const safeBitrate = ['128k', '192k', '256k', '320k'].includes(String(audioBitrate)) ? String(audioBitrate) : '192k';
  const safeDim = Math.max(0, Math.min(0.85, fNum(videoDimOpacity, 0)));
  const dimKeep = Math.max(0.15, 1 - safeDim).toFixed(3);
  const useSeamlessVideo = Boolean(seamlessTransition);
  const safeCrossfadeDur = Math.max(0.4, Math.min(4.0, fNum(crossfadeDuration, 1.5)));
  const useAudioZeroClick = Boolean(audioZeroClick);
  const useAudioEffect = Boolean(audioEffectEnabled);
  const safeAudioEffectPreset = String(audioEffectPreset || 'original');
  const safeAudioReverbMix = Math.max(0, Math.min(100, fNum(audioReverbMix, 55)));
  const safeAudioClarity = Math.max(-6, Math.min(8, fNum(audioClarity, 0)));
  const safeAudioWarmth = Math.max(-6, Math.min(8, fNum(audioWarmth, 0)));
  const safeAudioStereoWidth = Math.max(0, Math.min(100, fNum(audioStereoWidth, 45)));

  const defaultDir = path.join(os.homedir(), 'Videos', 'Loopizz_Murotal');
  const targetDir = outputFolder && typeof outputFolder === 'string' && outputFolder.trim()
    ? outputFolder.trim()
    : defaultDir;
  fs.mkdirSync(targetDir, { recursive: true });

  const safeName =
    String(projectName || 'Murotal_Project')
      .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
      .trim()
      .slice(0, 100) || 'Murotal_Project';
  const timestampSuffix = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outputPath = path.join(targetDir, `${safeName}_${timestampSuffix}.${safeFormat}`);

  const jobId = `murotal_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const workDir = path.join(ensureTempBaseDir(), `job_${jobId}`);
  fs.mkdirSync(workDir, { recursive: true });

  const job = {
    jobId,
    status: 'running',
    progress: 0,
    speed: '-',
    logs: [
      `[MUROTAL ENGINE] Memulai render "${safeName}" (${safeW}x${safeH} @ ${safeFps}fps, .${safeFormat})...`,
    ],
    outputPath,
    error: null,
    fileSizeMB: null,
    durationSec: Number(durationSec) || 0,
    process: null,
    childProcesses: [],
    workDir,
    sessionDir: null,
  };
  murotalJobs.set(jobId, job);

  (async () => {
    try {
      let totalDur = Number(durationSec) || 0;
      const probed = await probeMediaDuration(audioLocalPath);
      if (probed > 0) totalDur = probed;
      if (totalDur <= 0) totalDur = 30;
      job.durationSec = totalDur;

      // Prepare subtitle concat manifest if subtitleEnabled and cues exist
      let concatFilePath = null;
      let blankPngPath = null;
      const cueSegments = [];
      const validTimeline = Array.isArray(cueTimeline)
        ? cueTimeline
            .filter((c) => Number.isInteger(c?.index) && Number(c?.endSec) > Number(c?.startSec))
            .sort((a, b) => Number(a.startSec) - Number(b.startSec))
        : [];

      if (subtitleEnabled && sessionId && validTimeline.length > 0) {
        const { sessionDir } = getSafeSessionDir(sessionId);
        job.sessionDir = sessionDir;

        // Instant pure-Node transparent blank PNG (no slow FFmpeg spawn)
        blankPngPath = path.join(workDir, 'blank_transparent.png');
        writeTransparentPngSync(blankPngPath, safeW, safeH);

        const concatLines = [];
        let cursor = 0;
        let lastFile = blankPngPath;

        for (const item of validTimeline) {
          const cueFile = path.resolve(sessionDir, `cue_${String(item.index).padStart(4, '0')}.png`);
          if (!cueFile.startsWith(sessionDir + path.sep) || !fs.existsSync(cueFile)) continue;

          const s = Math.max(cursor, Math.min(totalDur, Number(item.startSec)));
          const e = Math.max(s + 0.05, Math.min(totalDur + 0.2, Number(item.endSec)));

          if (s - cursor >= 0.04) {
            concatLines.push(`file '${escapeConcatPath(blankPngPath)}'`);
            concatLines.push(`duration ${(s - cursor).toFixed(3)}`);
            cueSegments.push({ pngPath: blankPngPath, key: 'blank', startSec: cursor, endSec: s });
            lastFile = blankPngPath;
          }
          concatLines.push(`file '${escapeConcatPath(cueFile)}'`);
          concatLines.push(`duration ${(e - s).toFixed(3)}`);
          cueSegments.push({ pngPath: cueFile, key: `cue_${item.index}`, startSec: s, endSec: e });
          lastFile = cueFile;
          cursor = e;
        }

        if (cursor < totalDur + 0.1) {
          concatLines.push(`file '${escapeConcatPath(blankPngPath)}'`);
          concatLines.push(`duration ${(totalDur + 0.2 - cursor).toFixed(3)}`);
          cueSegments.push({ pngPath: blankPngPath, key: 'blank', startSec: cursor, endSec: totalDur });
          lastFile = blankPngPath;
        }
        // FFmpeg concat demuxer requires repeating the final file entry without duration
        concatLines.push(`file '${escapeConcatPath(lastFile)}'`);

        concatFilePath = path.join(workDir, 'subtitles_concat.txt');
        fs.writeFileSync(concatFilePath, concatLines.join('\n'), 'utf8');
        job.logs.push(`[SUBTITLE] ${validTimeline.length} cue Arab + Garis + Terjemahan siap dicetak presisi ke video.`);
      }

      const hasBgMedia = Boolean(
        videoLocalPath &&
          typeof videoLocalPath === 'string' &&
          fs.existsSync(videoLocalPath) &&
          fs.statSync(videoLocalPath).isFile()
      );
      const isBgImage =
        hasBgMedia &&
        (videoType === 'image' || /\.(png|jpe?g|webp|bmp|gif)$/i.test(videoLocalPath));

      // Ultra-Fast Still Image / Studio Canvas Tile-Copy Concat (-c:v copy) when static background + subtitle cues
      if ((isBgImage || !hasBgMedia) && cueSegments.length > 0 && totalDur >= 4) {
        const baseBgPng = path.join(workDir, 'base_bg.png');
        const dimLut = safeDim > 0.01 ? `,lutyuv=y='16+(val-16)*${dimKeep}':u='128+(val-128)*${dimKeep}':v='128+(val-128)*${dimKeep}'` : '';
        if (hasBgMedia && isBgImage) {
          await execFilePromise(
            ffmpegBin,
            [
              '-y',
              '-i',
              videoLocalPath,
              '-vf',
              `scale=${safeW}:${safeH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${safeW}:${safeH},setsar=1,format=yuv420p${safeH >= 720 ? ',cas=strength=0.28' : ''}${dimLut}`,
              '-frames:v',
              '1',
              baseBgPng,
            ],
            30000
          );
        } else {
          await execFilePromise(
            ffmpegBin,
            ['-y', '-f', 'lavfi', '-i', `color=c=black:s=${safeW}x${safeH}:d=1,format=yuv420p`, '-frames:v', '1', baseBgPng],
            15000
          );
        }

        const uniqueMap = new Map();
        for (const seg of cueSegments) {
          if (!uniqueMap.has(seg.key)) {
            uniqueMap.set(seg.key, seg.pngPath);
          }
        }
        const uniqueEntries = Array.from(uniqueMap.entries());
        const tilePaths = new Map();
        const batchSize = 16;
        job.logs.push(`[MUROTAL TURBO] Pre-bake ${uniqueEntries.length} tile PNG 1 detik + Stream Copy Concat (-c:v copy)...`);

        for (let b = 0; b < uniqueEntries.length; b += batchSize) {
          if (job.status === 'cancelled') throw new Error('Render dibatalkan.');
          const batch = uniqueEntries.slice(b, b + batchSize);
          const bArgs = ['-y', '-framerate', String(safeFps), '-i', baseBgPng];
          const bFc = [`[0:v]format=yuv420p,loop=loop=${safeFps - 1}:size=1:start=0,settb=1/${safeFps},setpts=N/(${safeFps}*TB)`];
          if (batch.length > 1) {
            bFc[0] += `,split=${batch.length}${batch.map((_, k) => `[bg${k}]`).join('')}`;
          } else {
            bFc[0] += '[bg0]';
          }
          batch.forEach(([key, pngPath], k) => {
            bArgs.push('-framerate', String(safeFps), '-i', pngPath);
            bFc.push(`[${k + 1}:v]format=yuva420p[sub${k}]`);
            bFc.push(`[bg${k}][sub${k}]overlay=0:0:format=yuv420:eval=init[v${k}]`);
          });
          bArgs.push('-filter_complex', bFc.join(';'));
          batch.forEach(([key], k) => {
            const tileOut = path.join(workDir, `tile_${key}.mp4`);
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
              String(safeCrf),
              '-bf',
              '0',
              '-g',
              String(safeFps),
              '-keyint_min',
              String(safeFps),
              '-sc_threshold',
              '0',
              '-r',
              String(safeFps),
              '-video_track_timescale',
              '90000',
              '-color_range',
              'tv',
              '-colorspace',
              'bt709',
              '-color_primaries',
              'bt709',
              '-color_trc',
              'bt709',
              '-pix_fmt',
              'yuv420p',
              '-f',
              'mp4',
              tileOut
            );
          });
          await execFilePromise(ffmpegBin, bArgs, 120000);
          job.progress = Math.min(55, Math.round(((b + batch.length) / Math.max(1, uniqueEntries.length)) * 55));
        }

        const tileListLines = ['ffconcat version 1.0'];
        let accFrames = 0;
        const targetTotalFrames = Math.max(safeFps, Math.round(totalDur * safeFps));
        for (const seg of cueSegments) {
          const targetEndFrames = Math.min(targetTotalFrames, Math.round(seg.endSec * safeFps));
          const segFrames = targetEndFrames - accFrames;
          if (segFrames <= 0) continue;
          accFrames = targetEndFrames;
          const tileFile = tilePaths.get(seg.key);
          const wholeSecs = Math.floor(segFrames / safeFps);
          const remFrames = segFrames % safeFps;
          for (let w = 0; w < wholeSecs; w++) {
            tileListLines.push(`file '${escapeConcatPath(tileFile)}'`);
            tileListLines.push('duration 1.000000');
          }
          if (remFrames > 0) {
            tileListLines.push(`file '${escapeConcatPath(tileFile)}'`);
            tileListLines.push(`outpoint ${((remFrames - 0.35) / safeFps).toFixed(6)}`);
            tileListLines.push(`duration ${(remFrames / safeFps).toFixed(6)}`);
          }
        }
        if (accFrames < targetTotalFrames) {
          const lastKey = cueSegments[cueSegments.length - 1].key;
          const tileFile = tilePaths.get(lastKey);
          const remTotal = targetTotalFrames - accFrames;
          const wholeSecs = Math.floor(remTotal / safeFps);
          const remFrames = remTotal % safeFps;
          for (let w = 0; w < wholeSecs; w++) {
            tileListLines.push(`file '${escapeConcatPath(tileFile)}'`);
            tileListLines.push('duration 1.000000');
          }
          if (remFrames > 0) {
            tileListLines.push(`file '${escapeConcatPath(tileFile)}'`);
            tileListLines.push(`outpoint ${((remFrames - 0.35) / safeFps).toFixed(6)}`);
            tileListLines.push(`duration ${(remFrames / safeFps).toFixed(6)}`);
          }
        }
        const tileConcatPath = path.join(workDir, 'tile_concat.txt');
        fs.writeFileSync(tileConcatPath, tileListLines.join('\n') + '\n', 'utf8');

        const s2Args = ['-y', '-f', 'concat', '-safe', '0', '-i', tileConcatPath, '-i', audioLocalPath];
        const s2Filters = [];
        const audioChain = buildMurotalAudioFilterChain({
          audIdx: 1,
          audioEffectEnabled: useAudioEffect,
          audioEffectPreset: safeAudioEffectPreset,
          audioReverbMix: safeAudioReverbMix,
          audioClarity: safeAudioClarity,
          audioWarmth: safeAudioWarmth,
          audioStereoWidth: safeAudioStereoWidth,
          useAudioZeroClick,
          totalDur,
        });
        if (audioChain.filters.length > 0) s2Filters.push(...audioChain.filters);
        if (audioChain.logs.length > 0) job.logs.push(...audioChain.logs);
        if (s2Filters.length > 0) {
          s2Args.push('-filter_threads', '0', '-filter_complex_threads', '0', '-filter_complex', s2Filters.join(';'));
        }
        s2Args.push('-map', '0:v:0', '-map', audioChain.outTag, '-t', totalDur.toFixed(3), '-c:v', 'copy', '-c:a', 'aac', '-b:a', safeBitrate, '-ar', '48000', '-avoid_negative_ts', 'make_zero');
        if (safeFormat === 'mp4' || safeFormat === 'mov') {
          s2Args.push('-video_track_timescale', '90000', '-movflags', totalDur > 120 ? '+use_metadata_tags' : '+faststart');
        }
        s2Args.push(outputPath);

        const proc = spawn(ffmpegBin, s2Args, { stdio: ['ignore', 'pipe', 'pipe'] });
        job.process = proc;
        proc.stderr.on('data', (chunk) => {
          const lines = chunk.toString().split(/\r?\n/).filter(Boolean);
          for (const line of lines) {
            const sec = parseFfmpegTimeToSec(line);
            if (sec !== null && totalDur > 0) {
              job.progress = Math.max(55, Math.min(99, 55 + Math.round((sec / totalDur) * 44)));
              const spdMatch = line.match(/speed=\s*([0-9.]+x)/);
              if (spdMatch) job.speed = spdMatch[1];
            }
          }
        });
        proc.on('close', (code) => {
          job.process = null;
          if (job.status === 'cancelled') {
            try { fs.rmSync(workDir, { recursive: true, force: true }); } catch {}
            return;
          }
          if (code === 0 && fs.existsSync(outputPath)) {
            const stat = fs.statSync(outputPath);
            job.fileSizeMB = (stat.size / (1024 * 1024)).toFixed(2);
            job.progress = 100;
            job.status = 'completed';
            job.logs.push(`[SELESAI] Video Murotal berhasil dirender kilat (${job.fileSizeMB} MB)!`);
          } else {
            job.status = 'error';
            job.error = `FFmpeg berhenti dengan kode ${code}.`;
            job.logs.push(`[ERROR] ${job.error}`);
          }
          try { fs.rmSync(workDir, { recursive: true, force: true }); } catch {}
          if (job.sessionDir) {
            try { fs.rmSync(job.sessionDir, { recursive: true, force: true }); } catch {}
          }
        });
        proc.on('error', (err) => {
          job.process = null;
          job.status = 'error';
          job.error = err?.message || 'Gagal menjalankan FFmpeg.';
          job.logs.push(`[ERROR] ${job.error}`);
        });
        return;
      }

      // Stage 1 (Optional): Pre-bake 1 ultra-seamless head-to-tail xfade cycle for looping video backgrounds
      let prebakedSeamlessCyclePath = null;
      if (hasBgMedia && !isBgImage && useSeamlessVideo) {
        const vidDur = await probeMediaDuration(videoLocalPath);
        const loopFade = vidDur > 1.8 ? Math.min(safeCrossfadeDur, vidDur * 0.35) : 0;
        if (vidDur > 1.8 && totalDur > vidDur && loopFade >= 0.3 && vidDur - 2 * loopFade >= 0.3) {
          const cycleDur = vidDur - loopFade;
          const xfadeOffset = Math.max(0.05, vidDur - 2 * loopFade);
          const cycleOutPath = path.join(workDir, 'seamless_cycle.mp4');
          const dimFilter = safeDim > 0.01 ? `,lutyuv=y='16+(val-16)*${dimKeep}':u='128+(val-128)*${dimKeep}':v='128+(val-128)*${dimKeep}'` : '';
          const normScale = `scale=${safeW}:${safeH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${safeW}:${safeH},setsar=1,fps=${safeFps},settb=1/${safeFps},format=yuv420p${dimFilter}`;
          const cycleFilter = [
            `[0:v]trim=start=${loopFade.toFixed(3)}:end=${vidDur.toFixed(3)},setpts=PTS-STARTPTS,${normScale}[v_main]`,
            `[1:v]trim=start=0:end=${loopFade.toFixed(3)},setpts=PTS-STARTPTS,${normScale}[v_head]`,
            `[v_main][v_head]xfade=transition=fade:duration=${loopFade.toFixed(3)}:offset=${xfadeOffset.toFixed(3)},format=yuv420p[v_cycle]`,
          ].join(';');

          job.logs.push(
            `[SEAMLESS] Membuat siklus Video Seamless Crossfade (${loopFade.toFixed(1)}s xfade · siklus ${cycleDur.toFixed(1)}s) agar loop 100% mulus...`
          );

          await new Promise((resolve, reject) => {
            if (job.status === 'cancelled') return reject(new Error('Render dibatalkan.'));
            const decThr = String(Math.max(1, Math.min(2, Math.floor(((os.cpus() || []).length || 2) / 2))));
            const stage1Args = [
              '-y',
              '-threads',
              decThr,
              '-i',
              videoLocalPath,
              '-threads',
              decThr,
              '-t',
              (loopFade + 2.0).toFixed(3),
              '-i',
              videoLocalPath,
              '-filter_threads',
              '0',
              '-filter_complex_threads',
              '0',
              '-filter_complex',
              cycleFilter,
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
              String(safeFps * 2),
              '-keyint_min',
              String(safeFps),
              '-sc_threshold',
              '0',
              '-video_track_timescale',
              '90000',
              '-pix_fmt',
              'yuv420p',
              '-r',
              String(safeFps),
              cycleOutPath,
            ];
            const s1Proc = spawn(ffmpegBin, stage1Args, { stdio: ['ignore', 'pipe', 'pipe'] });
            job.process = s1Proc;
            let s1ErrTail = '';
            s1Proc.stderr.on('data', (chunk) => {
              const text = chunk.toString();
              s1ErrTail = (s1ErrTail + text).slice(-600);
              const lines = text.split(/\r?\n/).filter(Boolean);
              for (const line of lines) {
                const sec = parseFfmpegTimeToSec(line);
                if (sec !== null && cycleDur > 0) {
                  job.progress = Math.max(1, Math.min(12, Math.round((sec / cycleDur) * 12)));
                }
              }
            });
            s1Proc.on('error', (err) => {
              job.process = null;
              reject(err);
            });
            s1Proc.on('close', (code) => {
              job.process = null;
              if (job.status === 'cancelled') return reject(new Error('Render dibatalkan.'));
              if (code === 0 && fs.existsSync(cycleOutPath)) {
                resolve();
              } else {
                reject(new Error(`Gagal pre-bake siklus seamless (kode ${code}): ${s1ErrTail.trim().slice(-220)}`));
              }
            });
          });

          prebakedSeamlessCyclePath = cycleOutPath;
          job.logs.push(`[SEAMLESS] Siklus seamless siap — melooping mulus tanpa sambungan patah sepanjang audio.`);
        } else if (vidDur > 0 && totalDur <= vidDur) {
          job.logs.push(`[SEAMLESS] Durasi video latar (${vidDur.toFixed(1)}s) sudah melebihi audio, tidak perlu loop crossfade.`);
        }
      }

      if (job.status === 'cancelled') {
        try { fs.rmSync(workDir, { recursive: true, force: true }); } catch {}
        return;
      }

      const args = ['-y'];
      const filters = [];
      let nextIdx = 0;

      // Input 0: Video (Seamless Cycle or Standard) / Image / Black Studio Canvas
      const bgIdx = nextIdx++;
      if (hasBgMedia && isBgImage) {
        args.push('-framerate', String(safeFps), '-i', videoLocalPath);
        const dimFilter = safeDim > 0.01 ? `,lutyuv=y='16+(val-16)*${dimKeep}':u='128+(val-128)*${dimKeep}':v='128+(val-128)*${dimKeep}'` : '';
        filters.push(
          `[${bgIdx}:v]scale=${safeW}:${safeH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${safeW}:${safeH},setsar=1,format=yuv420p${safeH >= 720 ? ',cas=strength=0.28' : ''}${dimFilter},loop=loop=-1:size=1:start=0,setpts=N/(${safeFps}*TB),fps=${safeFps},settb=1/${safeFps}[vbg]`
        );
        job.logs.push(`[BACKGROUND] Menggunakan Gambar latar + loop cepat.`);
      } else if (prebakedSeamlessCyclePath) {
        args.push('-stream_loop', '-1', '-threads', '0', '-i', prebakedSeamlessCyclePath);
        filters.push(`[${bgIdx}:v]fps=${safeFps},format=yuv420p[vbg]`);
      } else if (hasBgMedia) {
        args.push('-stream_loop', '-1', '-threads', '0', '-i', videoLocalPath);
        const dimFilter = safeDim > 0.01 ? `,lutyuv=y='16+(val-16)*${dimKeep}':u='128+(val-128)*${dimKeep}':v='128+(val-128)*${dimKeep}'` : '';
        filters.push(
          `[${bgIdx}:v]scale=${safeW}:${safeH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${safeW}:${safeH},setsar=1,fps=${safeFps},format=yuv420p${dimFilter}[vbg]`
        );
        job.logs.push(`[BACKGROUND] Menggunakan Video latar (loop standar sesuai durasi audio murotal).`);
      } else {
        args.push('-f', 'lavfi', '-i', `color=c=black:s=${safeW}x${safeH}:r=${safeFps}`);
        filters.push(`[${bgIdx}:v]format=yuv420p[vbg]`);
        job.logs.push(`[BACKGROUND] Menggunakan latar hitam elegan studio.`);
      }

      // Optional Subtitle Track Input (format=yuva420p ONCE per cue, no redundant fps duplication!)
      let vOutTag = '[vbg]';
      if (concatFilePath) {
        const subIdx = nextIdx++;
        args.push('-f', 'concat', '-safe', '0', '-i', concatFilePath);
        filters.push(
          `[${subIdx}:v]format=yuva420p[vsub]`,
          `[vbg][vsub]overlay=0:0:shortest=0:eof_action=pass:format=yuv420:eval=init[vout]`
        );
        vOutTag = '[vout]';
      }

      // Murotal Audio Input (with optional Efek Audio DSP + gentle zero-click fade-in/out)
      const audIdx = nextIdx++;
      args.push('-i', audioLocalPath);
      const audioChain = buildMurotalAudioFilterChain({
        audIdx,
        audioEffectEnabled: useAudioEffect,
        audioEffectPreset: safeAudioEffectPreset,
        audioReverbMix: safeAudioReverbMix,
        audioClarity: safeAudioClarity,
        audioWarmth: safeAudioWarmth,
        audioStereoWidth: safeAudioStereoWidth,
        useAudioZeroClick,
        totalDur,
      });
      if (audioChain.filters.length > 0) {
        filters.push(...audioChain.filters);
      }
      if (audioChain.logs.length > 0) {
        job.logs.push(...audioChain.logs);
      }
      const aOutTag = audioChain.outTag;

      const detectedGpu = detectWorkingHwEncoder(ffmpegBin, false);
      const is4kMur = Math.max(safeW, safeH) >= 2560;
      const murMaxRate = is4kMur ? '45M' : safeW <= 1280 && safeH <= 1280 ? '12M' : '24M';
      const murBufSize = is4kMur ? '90M' : safeW <= 1280 && safeH <= 1280 ? '24M' : '48M';
      const isStaticImageBg = Boolean(hasBgMedia && isBgImage && !useSeamlessVideo);
      const buildMurotalEncoderArgs = (useGpu, threadsVal = '0') => {
        const enc = useGpu && detectedGpu ? detectedGpu : 'libx264';
        const encArgs = ['-threads', String(threadsVal), '-c:v', enc];
        if (enc === 'h264_nvenc') {
          const nvPreset = supportsModernNvencPreset(ffmpegBin, enc) ? 'p4' : 'hq';
          encArgs.push('-preset', nvPreset, '-spatial-aq', '1', '-temporal-aq', '1', '-aq-strength', '9', '-rc', 'vbr', '-cq', '17', '-b:v', '0', '-maxrate', murMaxRate, '-bufsize', murBufSize, '-profile:v', 'high', '-pix_fmt', 'yuv420p');
        } else if (enc === 'h264_qsv') {
          if (supportsQsvIcq(ffmpegBin, enc)) {
            encArgs.push('-preset', 'faster', '-look_ahead', '0', '-bf', '0', '-async_depth', '8', '-global_quality', '17', '-maxrate', murMaxRate, '-bufsize', murBufSize, '-profile:v', 'high', '-pix_fmt', 'nv12');
          } else {
            encArgs.push('-preset', 'faster', '-look_ahead', '0', '-bf', '0', '-async_depth', '8', '-b:v', murMaxRate, '-maxrate', murMaxRate, '-bufsize', murBufSize, '-profile:v', 'high', '-pix_fmt', 'nv12');
          }
        } else if (enc === 'h264_amf') {
          encArgs.push('-quality', 'balanced', '-rc', 'cqp', '-qp_i', '16', '-qp_p', '17', '-profile:v', 'high', '-pix_fmt', 'yuv420p');
        } else if (enc === 'h264_videotoolbox') {
          encArgs.push('-q:v', '78', '-profile:v', 'high', '-pix_fmt', 'yuv420p');
        } else {
          encArgs.push('-preset', safePreset, '-crf', String(safeCrf));
          if (isStaticImageBg) {
            encArgs.push('-tune', 'stillimage');
          } else if (safePreset === 'superfast') {
            encArgs.push('-x264-params', 'mbtree=0:rc-lookahead=8:bframes=2:b-adapt=0:weightp=0:aq-mode=2:aq-strength=1.0:deblock=-1,-1:8x8dct=1:cabac=1:subme=1:me=dia');
          } else {
            encArgs.push('-x264-params', 'aq-mode=2:aq-strength=1.0:deblock=-1,-1');
          }
          encArgs.push('-maxrate', murMaxRate, '-bufsize', murBufSize, '-profile:v', 'high', '-pix_fmt', 'yuv420p');
        }
        return { enc, encArgs };
      };

      const buildFinalArgs = (useGpu) => {
        const { enc, encArgs } = buildMurotalEncoderArgs(useGpu);
        const finalArgs = [
          ...args,
          '-filter_threads',
          '0',
          '-filter_complex_threads',
          '0',
          '-filter_complex',
          filters.join(';'),
          '-map',
          vOutTag,
          '-map',
          aOutTag,
          '-t',
          totalDur.toFixed(3),
          ...encArgs,
          '-g',
          String(isStaticImageBg ? safeFps * 5 : safeFps * 2),
          '-r',
          String(safeFps),
          '-color_range',
          'tv',
          '-colorspace',
          'bt709',
          '-color_primaries',
          'bt709',
          '-color_trc',
          'bt709',
          '-c:a',
          'aac',
          '-b:a',
          safeBitrate,
          '-ar',
          '48000',
        ];
        if (safeFormat === 'mp4' || safeFormat === 'mov') {
          finalArgs.push('-video_track_timescale', '90000', '-movflags', totalDur > 120 ? '+use_metadata_tags' : '+faststart');
        }
        finalArgs.push(outputPath);
        return { enc, finalArgs };
      };

      job.logs.push(`[OUTPUT] ${outputPath}`);

      const progressBase = prebakedSeamlessCyclePath ? 12 : 0;
      const progressSpan = 99 - progressBase;

      const runFinalEncode = (useGpu) => {
        const { enc, finalArgs } = buildFinalArgs(useGpu);
        job.logs.push(
          useGpu && enc !== 'libx264'
            ? `[ENCODER] GPU ${enc} aktif (HD Cepat · Max ${murMaxRate})`
            : `[ENCODER] CPU libx264 HD (preset=${safePreset}, CRF=${safeCrf}, High Profile)`
        );
        const proc = spawn(ffmpegBin, finalArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
        job.process = proc;

        proc.stderr.on('data', (chunk) => {
          const text = chunk.toString();
          const lines = text.split(/\r?\n/).filter(Boolean);
          for (const line of lines) {
            const sec = parseFfmpegTimeToSec(line);
            if (sec !== null && totalDur > 0) {
              const pct = Math.max(progressBase, Math.min(99, progressBase + Math.round((sec / totalDur) * progressSpan)));
              job.progress = pct;
              const spdMatch = line.match(/speed=\s*([0-9.]+x)/);
              if (spdMatch) job.speed = spdMatch[1];
            } else if (
              /error|invalid|failed|warning/i.test(line) &&
              job.logs.length < 150
            ) {
              job.logs.push(`[FFMPEG] ${line.slice(0, 220)}`);
            }
          }
        });

        proc.on('close', (code) => {
          job.process = null;
          if (job.status === 'cancelled') {
            try { fs.rmSync(workDir, { recursive: true, force: true }); } catch {}
            return;
          }
          if (code !== 0 && useGpu && enc !== 'libx264') {
            job.logs.push(`[AUTO-RETRY] GPU ${enc} gagal (kode ${code}) -> otomatis beralih ke CPU libx264 HD...`);
            runFinalEncode(false);
            return;
          }
          if (code === 0 && fs.existsSync(outputPath)) {
            const stat = fs.statSync(outputPath);
            job.fileSizeMB = (stat.size / (1024 * 1024)).toFixed(2);
            job.progress = 100;
            job.status = 'completed';
            job.logs.push(`[SELESAI] Video Murotal berhasil dirender (${job.fileSizeMB} MB)!`);
          } else {
            job.status = 'error';
            job.error = `FFmpeg berhenti dengan kode ${code}.`;
            job.logs.push(`[ERROR] ${job.error}`);
          }
          try { fs.rmSync(workDir, { recursive: true, force: true }); } catch {}
          if (job.sessionDir) {
            try { fs.rmSync(job.sessionDir, { recursive: true, force: true }); } catch {}
          }
        });

        proc.on('error', (err) => {
          job.process = null;
          job.status = 'error';
          job.error = err?.message || 'Gagal menjalankan FFmpeg.';
          job.logs.push(`[ERROR] ${job.error}`);
        });
      };

      // Parallel Multi-Chunk Turbo Pipeline when pre-baked seamless cycle is ready on multi-core PCs
      const cpuCount = (os.cpus() || []).length || 1;
      const desiredWorkers = detectedGpu
        ? 1
        : (cpuCount >= 11 ? 4 : cpuCount >= 6 ? 3 : cpuCount >= 4 ? 2 : 1);

      if (
        prebakedSeamlessCyclePath &&
        desiredWorkers >= 2 &&
        totalDur >= 45 &&
        (safeFormat === 'mp4' || safeFormat === 'mov' || safeFormat === 'mkv')
      ) {
        const exactCycleDur = await probeMediaDuration(prebakedSeamlessCyclePath);
        const wholeCycles = exactCycleDur > 0.5 ? Math.floor(totalDur / exactCycleDur) : 0;
        const actualWorkers = Math.min(desiredWorkers, wholeCycles);

        if (actualWorkers >= 2) {
          const cyclesPerChunk = Math.floor(wholeCycles / actualWorkers);
          const ranges = [];
          for (let wi = 0; wi < actualWorkers; wi++) {
            const sSec = wi * cyclesPerChunk * exactCycleDur;
            const eSec = wi === actualWorkers - 1 ? totalDur : (wi + 1) * cyclesPerChunk * exactCycleDur;
            if (eSec - sSec >= 0.4) ranges.push({ idx: wi, startSec: sSec, endSec: eSec });
          }

          if (ranges.length >= 2) {
            const useGpuParallel = Boolean(detectedGpu);
            const threadsPerWorker = Math.max(2, Math.floor(cpuCount / ranges.length));
            const activeProcs = [];
            job.childProcesses = activeProcs;
            const chunkDone = new Array(ranges.length).fill(0);
            const chunkSpd = new Array(ranges.length).fill(0);

            job.logs.push(
              `[TURBO-PARALEL] Menjalankan ${ranges.length} worker paralel (${threadsPerWorker} thread/worker · ${useGpuParallel ? detectedGpu : 'CPU Turbo-HD'}) + Stream Copy Join (-c:v copy)...`
            );

            try {
              const audioOutM4a = path.join(workDir, 'murotal_audio_final.m4a');
              const pAudChain = buildMurotalAudioFilterChain({
                audIdx: 0,
                audioEffectEnabled: useAudioEffect,
                audioEffectPreset: safeAudioEffectPreset,
                audioReverbMix: safeAudioReverbMix,
                audioClarity: safeAudioClarity,
                audioWarmth: safeAudioWarmth,
                audioStereoWidth: safeAudioStereoWidth,
                useAudioZeroClick,
                totalDur,
              });
              const audArgs = ['-y', '-i', audioLocalPath];
              if (pAudChain.filters.length > 0) {
                audArgs.push('-filter_complex', pAudChain.filters.join(';'));
              }
              audArgs.push(
                '-map',
                pAudChain.outTag,
                '-t',
                totalDur.toFixed(3),
                '-vn',
                '-c:a',
                'aac',
                '-b:a',
                safeBitrate,
                '-ar',
                '48000',
                '-f',
                'mp4',
                audioOutM4a
              );

              const audioProm = new Promise((res, rej) => {
                const ap = spawn(ffmpegBin, audArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
                activeProcs.push(ap);
                ap.on('error', rej);
                ap.on('close', (c) => (c === 0 && fs.existsSync(audioOutM4a) ? res() : rej(new Error(`Audio kode ${c}`))));
              });

              const workerProms = ranges.map((r, rIdx) => {
                const cDur = Math.max(0.5, r.endSec - r.startSec);
                const cOut = path.join(workDir, `mchunk_${r.idx}.mp4`);
                const cArgs = ['-y', '-stream_loop', '-1', '-threads', String(threadsPerWorker), '-i', prebakedSeamlessCyclePath];
                const cFilters = [];
                let cVTag = '[0:v]';

                if (subtitleEnabled && job.sessionDir && blankPngPath && validTimeline.length > 0) {
                  const ovItems = [];
                  for (const item of validTimeline) {
                    const cs = Number(item.startSec);
                    const ce = Number(item.endSec);
                    if (ce <= r.startSec + 0.01 || cs >= r.endSec - 0.01) continue;
                    const cueFile = path.resolve(job.sessionDir, `cue_${String(item.index).padStart(4, '0')}.png`);
                    if (!cueFile.startsWith(job.sessionDir + path.sep) || !fs.existsSync(cueFile)) continue;
                    ovItems.push({ cueFile, s: Math.max(0, cs - r.startSec), e: Math.min(cDur + 0.15, ce - r.startSec) });
                  }
                  if (ovItems.length > 0) {
                    const cLines = [];
                    let cur = 0;
                    let lastF = blankPngPath;
                    for (const ov of ovItems) {
                      const s = Math.max(cur, ov.s);
                      const e = Math.max(s + 0.05, ov.e);
                      if (s - cur >= 0.04) {
                        cLines.push(`file '${escapeConcatPath(blankPngPath)}'`);
                        cLines.push(`duration ${(s - cur).toFixed(3)}`);
                        lastF = blankPngPath;
                      }
                      cLines.push(`file '${escapeConcatPath(ov.cueFile)}'`);
                      cLines.push(`duration ${(e - s).toFixed(3)}`);
                      lastF = ov.cueFile;
                      cur = e;
                    }
                    if (cur < cDur + 0.1) {
                      cLines.push(`file '${escapeConcatPath(blankPngPath)}'`);
                      cLines.push(`duration ${(cDur + 0.2 - cur).toFixed(3)}`);
                      lastF = blankPngPath;
                    }
                    cLines.push(`file '${escapeConcatPath(lastF)}'`);
                    const cTxt = path.join(workDir, `msub_${r.idx}.txt`);
                    fs.writeFileSync(cTxt, cLines.join('\n'), 'utf8');
                    cArgs.push('-f', 'concat', '-safe', '0', '-i', cTxt);
                    cFilters.push(
                      `[1:v]format=yuva420p[vsub]`,
                      `[0:v][vsub]overlay=0:0:shortest=0:eof_action=pass:format=yuv420:eval=init[vout]`
                    );
                    cVTag = '[vout]';
                  }
                }

                const { encArgs } = buildMurotalEncoderArgs(useGpuParallel, threadsPerWorker);
                if (cFilters.length > 0) {
                  cArgs.push('-filter_threads', String(threadsPerWorker), '-filter_complex_threads', String(threadsPerWorker), '-filter_complex', cFilters.join(';'));
                }
                cArgs.push(
                  '-map',
                  cVTag,
                  '-t',
                  cDur.toFixed(6),
                  '-an',
                  ...encArgs,
                  '-g',
                  String(safeFps * 2),
                  '-r',
                  String(safeFps),
                  '-color_range',
                  'tv',
                  '-colorspace',
                  'bt709',
                  '-color_primaries',
                  'bt709',
                  '-color_trc',
                  'bt709',
                  '-video_track_timescale',
                  '90000',
                  '-f',
                  'mp4',
                  cOut
                );

                return new Promise((res, rej) => {
                  const wp = spawn(ffmpegBin, cArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
                  activeProcs.push(wp);
                  wp.stderr.on('data', (chunk) => {
                    const lines = chunk.toString().split(/\r?\n/).filter(Boolean);
                    for (const line of lines) {
                      const sec = parseFfmpegTimeToSec(line);
                      if (sec !== null) {
                        chunkDone[rIdx] = Math.min(cDur, sec);
                        const sm = line.match(/speed=\s*([0-9.]+)x/);
                        if (sm) chunkSpd[rIdx] = parseFloat(sm[1]) || 0;
                        const tot = chunkDone.reduce((a, b) => a + b, 0);
                        job.progress = Math.max(progressBase, Math.min(96, progressBase + Math.round((tot / Math.max(1, totalDur)) * (96 - progressBase))));
                        const spSum = chunkSpd.reduce((a, b) => a + b, 0);
                        if (spSum > 0) job.speed = `${spSum.toFixed(2)}x (${ranges.length}x)`;
                      }
                    }
                  });
                  wp.on('error', rej);
                  wp.on('close', (c) => {
                    if (c === 0 && fs.existsSync(cOut)) {
                      chunkDone[rIdx] = cDur;
                      res(cOut);
                    } else {
                      rej(new Error(`Worker #${rIdx + 1} kode ${c}`));
                    }
                  });
                });
              });

              const [chunkPaths] = await Promise.all([Promise.all(workerProms), audioProm]);
              job.childProcesses = [];
              if (job.status === 'cancelled') {
                try { fs.rmSync(workDir, { recursive: true, force: true }); } catch {}
                return;
              }

              const joinListPath = path.join(workDir, 'mchunks_join.txt');
              fs.writeFileSync(joinListPath, chunkPaths.map((p) => `file '${escapeConcatPath(p)}'`).join('\n'), 'utf8');
              const joinArgs = [
                '-y',
                '-f',
                'concat',
                '-safe',
                '0',
                '-i',
                joinListPath,
                '-i',
                audioOutM4a,
                '-t',
                totalDur.toFixed(3),
                '-map',
                '0:v:0',
                '-map',
                '1:a:0',
                '-c:v',
                'copy',
                '-c:a',
                'copy',
              ];
              if (safeFormat === 'mp4' || safeFormat === 'mov') {
                joinArgs.push('-video_track_timescale', '90000', '-movflags', totalDur > 120 ? '+use_metadata_tags' : '+faststart');
              }
              joinArgs.push(outputPath);

              job.progress = 96;
              job.logs.push(`[STREAM COPY JOIN] Menggabungkan ${chunkPaths.length} segmen HD + audio dengan -c:v copy...`);
              await new Promise((res, rej) => {
                const jp = spawn(ffmpegBin, joinArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
                job.process = jp;
                jp.stderr.on('data', (chunk) => {
                  const lines = chunk.toString().split(/\r?\n/).filter(Boolean);
                  for (const line of lines) {
                    const sec = parseFfmpegTimeToSec(line);
                    if (sec !== null && totalDur > 0) {
                      job.progress = Math.max(job.progress || 96, Math.min(99, 96 + Math.round((sec / totalDur) * 3)));
                      const spdMatch = line.match(/speed=\s*([0-9.]+x)/);
                      if (spdMatch) job.speed = spdMatch[1];
                    }
                  }
                });
                jp.on('error', rej);
                jp.on('close', (c) => {
                  job.process = null;
                  if (c === 0 && fs.existsSync(outputPath)) res();
                  else rej(new Error(`Stream copy join kode ${c}`));
                });
              });

              const stat = fs.statSync(outputPath);
              job.fileSizeMB = (stat.size / (1024 * 1024)).toFixed(2);
              job.progress = 100;
              job.status = 'completed';
              job.logs.push(`[SELESAI] Video Murotal Turbo Paralel berhasil dirender (${job.fileSizeMB} MB)!`);
              try { fs.rmSync(workDir, { recursive: true, force: true }); } catch {}
              if (job.sessionDir) {
                try { fs.rmSync(job.sessionDir, { recursive: true, force: true }); } catch {}
              }
              return;
            } catch (pErr) {
              for (const cp of activeProcs) {
                try { cp.kill('SIGKILL'); } catch {}
              }
              job.childProcesses = [];
              if (job.status === 'cancelled') {
                try { fs.rmSync(workDir, { recursive: true, force: true }); } catch {}
                return;
              }
              job.logs.push(`[AUTO-FALLBACK] Mode paralel terhenti (${pErr?.message || 'driver'}) -> melanjutkan via jalur standar HD...`);
            }
          }
        }
      }

      runFinalEncode(Boolean(detectedGpu));
    } catch (err) {
      job.status = 'error';
      job.error = err?.message || 'Gagal mempersiapkan render Murotal.';
      job.logs.push(`[ERROR] ${job.error}`);
    }
  })();

  return { success: true, jobId, outputPath };
}

function getMurotalJobStatus(jobId) {
  const job = murotalJobs.get(jobId);
  if (!job) {
    return { success: false, status: 'not_found', error: 'Job render Murotal tidak ditemukan.' };
  }
  return {
    success: true,
    jobId: job.jobId,
    status: job.status,
    progress: job.progress,
    speed: job.speed,
    logs: job.logs,
    outputPath: job.outputPath,
    fileSizeMB: job.fileSizeMB,
    durationSec: job.durationSec,
    error: job.error,
  };
}

function cancelMurotalJob(jobId) {
  const job = murotalJobs.get(jobId);
  if (!job) return { success: false, error: 'Job tidak ditemukan.' };
  job.status = 'cancelled';
  if (Array.isArray(job.childProcesses) && job.childProcesses.length > 0) {
    for (const cp of job.childProcesses) {
      try { cp.kill('SIGKILL'); } catch {}
    }
    job.childProcesses = [];
  }
  if (job.process) {
    try { job.process.kill('SIGKILL'); } catch {}
  }
  job.logs.push('[CANCELLED] Render Murotal dibatalkan oleh pengguna.');
  return { success: true };
}

function getMurotalJobOutputPath(jobId) {
  const job = murotalJobs.get(jobId);
  if (!job || !job.outputPath || !fs.existsSync(job.outputPath)) return null;
  return job.outputPath;
}

module.exports = {
  fetchSurahWithTranslation,
  alignMurotalSubtitles,
  stageCueBatch,
  startMurotalRenderJob,
  getMurotalJobStatus,
  cancelMurotalJob,
  getMurotalJobOutputPath,
  buildMurotalAudioFilterChain,
  getSafeSessionDir,
  escapeConcatPath,
  writeTransparentPngSync,
};
