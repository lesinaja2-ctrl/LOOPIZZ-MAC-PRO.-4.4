import express from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);
const ffmpegRunner = require('./ffmpegRunner.cjs');
const ytResearch = require('./ytResearch.cjs');
const sunoDownloader = require('./sunoDownloader.cjs');
const audioCutter = require('./audioCutter.cjs');
const kieMusicService = require('./kieMusicService.cjs');
const apiKeyPool = require('./apiKeyPool.cjs');
const overstemService = require('./overstemService.cjs');
const murotalService = require('./murotalService.cjs');

const app = express();
const PORT = process.env.PORT || 3000;

// Raw binary file staging & virtual media block push routes BEFORE express.json
app.post('/api/ffmpeg/stage-file', (req, res) => {
  ffmpegRunner.handleStageFile(req, res);
});
app.post('/api/ffmpeg/virtual-media/push/:bridgeId/:blockIndex', (req, res) => {
  ffmpegRunner.handleVirtualMediaPush(req, res, req.params.bridgeId, req.params.blockIndex);
});

app.use(express.json({ limit: '20mb' }));

function getEffectiveGeminiKeyPool(explicitCustomKey?: string): string[] {
  const vault = ffmpegRunner.getActiveVaultKeys();
  return apiKeyPool.mergeKeyPools(
    explicitCustomKey,
    vault?.customGeminiApiKey,
    process.env.GEMINI_API_KEY
  );
}

function createGeminiClientForKey(apiKey: string) {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getEffectiveGeminiClient(explicitCustomKey?: string) {
  const keys = getEffectiveGeminiKeyPool(explicitCustomKey);
  if (keys.length === 0) {
    return null;
  }
  return createGeminiClientForKey(keys[0]);
}

function isGeminiTransientError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  if (status === 503 || status === 500 || status === 502 || status === 504) return true;
  const msg = String(err?.message || '').toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('temporarily unavailable') ||
    msg.includes('try again later')
  );
}

function isGeminiModelNotFoundError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  if (status === 404) return true;
  const msg = String(err?.message || '').toLowerCase();
  return msg.includes('not_found') || msg.includes('404') || msg.includes('not found for api version');
}

function formatGeminiFriendlyError(err: any, fallbackMsg: string): string {
  const raw = String(err?.message || '').trim();
  const lower = raw.toLowerCase();
  if (isGeminiTransientError(err)) {
    return 'Server Google Gemini sedang padat sementara (503 High Demand). API Key Anda tetap valid — silakan coba klik lagi dalam beberapa detik.';
  }
  if (lower.includes('api_key_invalid') || lower.includes('api key not valid') || lower.includes('invalid api key')) {
    return 'API Key Gemini tidak valid. Periksa kembali key dari Google AI Studio (aistudio.google.com/apikey).';
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return 'Kuota gratis API Key Gemini ini sedang mencapai batas (429). Tambahkan key cadangan di + Multi-Key atau tunggu sebentar.';
  }
  if (lower.includes('permission_denied') || lower.includes('403')) {
    return 'API Key Gemini ditolak (403 Permission Denied). Pastikan Generative Language API aktif pada key tersebut.';
  }
  return raw || fallbackMsg;
}

async function callGeminiGenerateWithFallback(
  geminiClient: GoogleGenAI,
  modelsToTry: string[],
  requestBody: { contents: any; config?: any }
): Promise<{ response: any; usedModel: string }> {
  let lastErr: any = null;
  for (const modelName of modelsToTry) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await geminiClient.models.generateContent({
          model: modelName,
          contents: requestBody.contents,
          ...(requestBody.config ? { config: requestBody.config } : {}),
        });
        return { response, usedModel: modelName };
      } catch (err: any) {
        lastErr = err;
        if (isGeminiTransientError(err)) {
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 1200));
            continue;
          }
          // Try next fallback model after 2 transient attempts
          break;
        }
        if (isGeminiModelNotFoundError(err)) {
          break;
        }
        throw err;
      }
    }
  }
  throw lastErr || new Error('Permintaan ke server Gemini gagal.');
}

// Endpoint: Generate YouTube Metadata (Title, Description with Timestamps, Tags, Thumbnail Prompt)
app.post('/api/gemini/generate-metadata', async (req, res) => {
  try {
    const { videoTitle, genre, mood, tracks, totalDuration, style, customGeminiApiKey } = req.body;
    const geminiClient = getEffectiveGeminiClient(customGeminiApiKey);
    if (!geminiClient) {
      throw new Error('Gemini API Key belum diisi di Pengaturan.');
    }

    const trackListText = Array.isArray(tracks) && tracks.length > 0
      ? tracks.map((t: any, idx: number) => `${idx + 1}. ${t.name || 'Track ' + (idx + 1)} (${t.durationFormatted || '3:30'})`).join('\n')
      : 'Single continuous relaxing ambient loop';

    const prompt = `Anda adalah seorang YouTube Growth Specialist dan Produser Musik Audio-Visual.
Buatkan paket metadata YouTube yang sangat profesional, SEO-friendly, dan memikat untuk video looping musik/suara alam berikut:

- Tema / Judul Awal: ${videoTitle || 'Relaxing Ambient & Study Beats'}
- Genre / Kategori: ${genre || 'Lofi / Ambient / Soundscape'}
- Suasana / Mood: ${mood || 'Tenang, Fokus, Deep Sleep, Aesthetic'}
- Total Durasi Video: ${totalDuration || '1 Jam'}
- Gaya Visual: ${style || 'Cinematic anime aesthetic, rainy window, cozy room'}
- Daftar Lagu / Audio:
${trackListText}

Berikan respons HANYA dalam format JSON valid dengan struktur:
{
  "titles": ["Judul Opsi 1 (Catchy & SEO)", "Judul Opsi 2 (Aesthetic)", "Judul Opsi 3 (Sleep/Focus)"],
  "selectedTitle": "Judul terbaik yang direkomendasikan",
  "description": "Deskripsi YouTube lengkap mencakup ringkasan cerita/suasana, ajakan like & subscribe, credit audio, dan bab waktu/timestamps:",
  "timestamps": "00:00 Judul Bab 1\\n03:45 Judul Bab 2...",
  "tags": ["tag1", "tag2", "tag3", "tag4", "tag5", "lofi hip hop", "relaxing music", "sleep sounds", "ambient loop"],
  "thumbnailConcept": {
    "headlineText": "Teks singkat untuk Thumbnail (maksimal 3-4 kata)",
    "visualDescription": "Deskripsi elemen visual thumbnail untuk menarik klik (CTR tinggi)",
    "colorPalette": ["#Hex1", "#Hex2", "#Hex3"],
    "compositionTip": "Tips penempatan teks dan focal point gambar"
  }
}`;

    const response = await geminiClient.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    res.json({ success: true, data: parsed });
  } catch (error: any) {
    console.error('Error generating metadata with Gemini:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Gagal memproses dengan Gemini AI',
      fallback: {
        titles: [
          '3 HOURS Deep Focus & Relaxing Beats [Looped Visual]',
          'Cozy Rain & Ambient Soundscape to Study / Sleep',
          'Peaceful Nature & Lo-Fi Waves for Productivity'
        ],
        selectedTitle: '3 HOURS Deep Focus & Relaxing Beats [Looped Visual]',
        description: 'Selamat datang di channel kami! Nikmati kompilasi video looping visual berkualitas tinggi dengan perpaduan audio santai untuk menemani waktu belajar, bekerja, meditasi, maupun tidur nyenyak Anda.\n\nJangan lupa Like, Comment, dan Subscribe untuk update video relaksasi harian.\n\nTimestamps:\n00:00 - Intro & Track 1\n05:00 - Track 2\n10:00 - Track 3',
        timestamps: '00:00 Track 01\n04:15 Track 02\n08:30 Track 03',
        tags: ['ambient', 'lofi beats', 'study music', 'relaxing sounds', 'loop video', 'sleep aid', 'focus session'],
        thumbnailConcept: {
          headlineText: 'DEEP FOCUS BEATS',
          visualDescription: 'Cozy aesthetic study desk with gentle rain tapping on the window glass, warm lamp glow, soft bokeh',
          colorPalette: ['#1e1b4b', '#f59e0b', '#06b6d4'],
          compositionTip: 'Letakkan teks tebal di pojok kiri atas dan karakter/elemen pemandangan di sisi kanan.'
        }
      }
    });
  }
});

// Endpoint: AI Thumbnail Generator (Generate aesthetic high-CTR SVG / Canvas template spec)
app.post('/api/gemini/generate-thumbnail-concept', async (req, res) => {
  try {
    const { title, mood, visualTheme, customGeminiApiKey } = req.body;
    const geminiClient = getEffectiveGeminiClient(customGeminiApiKey);
    if (!geminiClient) {
      throw new Error('Gemini API Key belum diisi di Pengaturan.');
    }
    const prompt = `Buatkan konsep visual thumbnail YouTube 16:9 beresolusi tinggi dengan tema: "${title}".
Suasana: "${mood}". Visual style: "${visualTheme}".
Kembalikan JSON spesifikasi visual yang mencakup:
{
  "themeName": "Nama Tema",
  "backgroundGradient": ["#color1", "#color2", "#color3"],
  "overlayVibe": "vintage-glow" | "cyber-neon" | "minimalist-dark" | "warm-lofi",
  "badgeText": "4K 60FPS" | "SEAMLESS LOOP" | "DEEP SLEEP",
  "mainHook": "Teks Hook Utama (Contoh: STUDY WITH ME)",
  "subHook": "Sub-teks (Contoh: Rain & Cozy Beats)",
  "accentColor": "#Hex",
  "svgElementsHint": "floating-particles | sound-waves | geometric-frames | cozy-stars"
}`;

    const response = await geminiClient.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });

    const data = JSON.parse(response.text || '{}');
    res.json({ success: true, data });
  } catch (error: any) {
    console.error('Error generating thumbnail concept:', error);
    res.status(500).json({
      success: false,
      data: {
        themeName: 'Midnight Aesthetic Study',
        backgroundGradient: ['#0f172a', '#1e1b4b', '#311042'],
        overlayVibe: 'warm-lofi',
        badgeText: 'SEAMLESS LOOP',
        mainHook: 'DEEP RELAXATION',
        subHook: 'Ambient Soundscape & Beats',
        accentColor: '#38bdf8',
        svgElementsHint: 'sound-waves'
      }
    });
  }
});

// Endpoint: Auto Lyrics Generator with Groq API (or Gemini AI)
app.post('/api/groq/generate-lyrics', async (req, res) => {
  const vault = ffmpegRunner.getActiveVaultKeys();
  const { groqApiKey: bodyGroqKey, trackName, artist, durationSec, customPrompt, customGeminiApiKey } = req.body;
  const groqApiKey = (typeof bodyGroqKey === 'string' && bodyGroqKey.trim()) || vault?.groqApiKey || '';
  const duration = Math.max(30, parseInt(durationSec) || 180);

  // If user provided Groq API Key(s) (or saved in HWID Vault), try calling Groq API with automatic rotation
  const groqKeys = apiKeyPool.mergeKeyPools(bodyGroqKey, vault?.groqApiKey);
  if (groqKeys.length > 0) {
    const rotatedGroq = await apiKeyPool.runWithKeyRotation('groq', groqKeys, async (activeKey: string) => {
      const groqResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${activeKey}`,
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: 'You are an expert audio lyrics transcriber and subtitler. Output valid JSON only with a "lines" array of synchronized lyric lines. Each item must have: "startSec" (number), "endSec" (number), "text" (string).'
            },
            {
              role: 'user',
              content: `Buatkan baris lirik lagu atau syair aesthetic yang tersinkronisasi waktu untuk lagu: "${trackName || 'Chill Vibes'}" oleh "${artist || 'Producer'}". Total durasi lagu: ${duration} detik. Rentang kemunculan tiap baris 4 sampai 8 detik. Pastikan format output JSON: { "lines": [ { "startSec": 0, "endSec": 6, "text": "..." }, ... ] }`
            }
          ]
        })
      });

      if (groqResponse.ok) {
        const groqData = await groqResponse.json();
        const contentStr = groqData.choices?.[0]?.message?.content || '{}';
        const parsed = JSON.parse(contentStr);
        if (Array.isArray(parsed.lines) && parsed.lines.length > 0) {
          return { ok: true, result: parsed.lines };
        }
        return { ok: false, rotate: false, error: 'Respons Groq tidak berisi baris lirik.' };
      }

      const errText = await groqResponse.text();
      console.warn('Groq API error response:', groqResponse.status, errText.slice(0, 200));
      return {
        ok: false,
        status: groqResponse.status,
        rotate: apiKeyPool.isQuotaOrAuthFailure(groqResponse.status, errText),
        error: `Groq HTTP ${groqResponse.status}`,
      };
    });

    if (rotatedGroq.ok && Array.isArray(rotatedGroq.result)) {
      const slotNote = rotatedGroq.totalKeys > 1 ? ` · Key #${rotatedGroq.usedSlot}/${rotatedGroq.totalKeys}` : '';
      return res.json({ success: true, provider: `Groq API (Llama-3.3-70b${slotNote})`, lines: rotatedGroq.result });
    }
  }

  // Fallback to Gemini AI if Groq key isn't provided or failed
  try {
    const geminiClient = getEffectiveGeminiClient(customGeminiApiKey);
    if (!geminiClient) {
      throw new Error('Gemini API Key belum diisi di Pengaturan.');
    }
    const prompt = `Buatkan baris-baris lirik musik atau puisi aesthetic karaoke yang sinkron dengan waktu untuk lagu: "${trackName || 'Ambient Relaxing Beats'}".
Total durasi lagu: ${duration} detik.
Berikan baris lirik dengan timing realistis terdistribusi dari detik ke-4 sampai detik ke-${Math.floor(duration * 0.95)}.
Setiap baris berdurasi antara 4 hingga 8 detik.

KEMBALIKAN HANYA JSON VALID:
{
  "lines": [
    { "startSec": 5, "endSec": 11, "text": "Langkah pelan di bawah bayang senja..." },
    { "startSec": 12, "endSec": 18, "text": "Suara rintik hujan menemani sunyi..." }
  ]
}`;

    const response = await geminiClient.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    return res.json({
      success: true,
      provider: 'Gemini AI Audio Lyrics Engine',
      lines: parsed.lines || []
    });
  } catch (err: any) {
    // Local deterministic fallback
    const fallbackLines = [
      { startSec: 4, endSec: 10, text: `Alunan melodi lembut ${trackName || 'Loopizz'}...` },
      { startSec: 12, endSec: 18, text: 'Rintik hujan perlahan basahi jendela kaca' },
      { startSec: 20, endSec: 26, text: 'Menenangkan pikiran yang lelah berkejaran' },
      { startSec: 28, endSec: 35, text: 'Hanyut dalam denting nada nan damai' },
      { startSec: 38, endSec: 45, text: 'Bernapas perlahan, biarkan jiwa beristirahat' },
      { startSec: 48, endSec: 56, text: 'Di antara gemersik angin dan hangatnya malam' }
    ];
    return res.json({ success: true, provider: 'Loopizz Local Sync Engine', lines: fallbackLines });
  }
});

// Endpoint: Real Desktop System Hardware ID (HWID)
app.get('/api/system/hwid', async (_req, res) => {
  try {
    const os = await import('os');
    const cpus = os.cpus();
    const cpuModel = cpus[0]?.model || 'Generic-CPU';
    const cpuCores = cpus.length;
    const arch = os.arch();
    const platform = os.platform();
    const hostname = os.hostname();
    
    // Hash hardware characteristics
    const rawHardware = `${platform}:${arch}:${cpuModel}:${cpuCores}:${hostname}:LOOPIZZ_HWID_SALT_2026`;
    let hash1 = 5381;
    let hash2 = 52711;
    for (let i = 0; i < rawHardware.length; i++) {
      const char = rawHardware.charCodeAt(i);
      hash1 = (hash1 * 33) ^ char;
      hash2 = (hash2 * 33) ^ char;
    }

    const p1 = Math.abs(hash1 % 0xffff).toString(16).padStart(4, '0').toUpperCase();
    const p2 = Math.abs(hash2 % 0xffff).toString(16).padStart(4, '0').toUpperCase();
    const p3 = Math.abs((hash1 ^ hash2) % 0xffff).toString(16).padStart(4, '0').toUpperCase();
    const p4 = Math.abs(((hash1 >> 2) + (hash2 << 2)) % 0xffff).toString(16).padStart(4, '0').toUpperCase();

    const hwid = `LPZ-${p1}-${p2}-${p3}-${p4}`;
    return res.json({ success: true, hwid, platform, arch, cpuModel, cores: cpuCores });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Admin license generation & buyer management are separated into /admin-panel (not exposed in buyer app).
app.get('/api/license/state', (req, res) => {
  const hwid = typeof req.query?.hwid === 'string' ? req.query.hwid : '';
  return res.json(ffmpegRunner.getLicenseStateForHwid(hwid));
});

app.post('/api/license/activate', (req, res) => {
  const hwid = typeof req.body?.hwid === 'string' ? req.body.hwid : '';
  const licenseKey = typeof req.body?.licenseKey === 'string' ? req.body.licenseKey : '';
  const email = typeof req.body?.email === 'string' ? req.body.email : '';
  return res.json(ffmpegRunner.activateLicenseForHwid(hwid, licenseKey, email));
});

// Endpoints: HWID-Locked AES-256-GCM Encrypted Local API Key Vault
app.get('/api/system/api-vault', (req, res) => {
  const hwid = typeof req.query?.hwid === 'string' ? req.query.hwid : '';
  return res.json(ffmpegRunner.getHwidApiVault(hwid));
});

app.post('/api/system/api-vault', (req, res) => {
  const hwid = typeof req.body?.hwid === 'string' ? req.body.hwid : '';
  const keys = req.body?.keys && typeof req.body.keys === 'object' ? req.body.keys : {};
  return res.json(ffmpegRunner.saveHwidApiVault(hwid, keys));
});


// Endpoint: Native OS Save File Dialog (Explorer Save As), Folder Picker & Open Explorer
app.post('/api/system/save-file-dialog', async (req, res) => {
  try {
    const currentFolder = typeof req.body?.currentFolder === 'string' ? req.body.currentFolder : '';
    const currentFilename = typeof req.body?.currentFilename === 'string' ? req.body.currentFilename : '';
    const containerFormat = typeof req.body?.containerFormat === 'string' ? req.body.containerFormat : 'mp4';
    const result = await ffmpegRunner.openSaveFileDialog(null, null, currentFolder, currentFilename, containerFormat);
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/system/select-folder-dialog', async (req, res) => {
  try {
    const currentFolder = typeof req.body?.currentFolder === 'string' ? req.body.currentFolder : '';
    const purpose = typeof req.body?.purpose === 'string' ? req.body.purpose : 'video';
    const result = await ffmpegRunner.openSelectFolderDialog(null, null, currentFolder, purpose);
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/system/open-folder', async (req, res) => {
  try {
    const result = await ffmpegRunner.openOutputFolder(
      req.body?.folderPath,
      null,
      req.body?.filePath
    );
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

// Endpoint: Check if local system has FFmpeg installed
app.get('/api/ffmpeg/check', (_req, res) => {
  return res.json(ffmpegRunner.checkFfmpeg());
});

// Endpoint: Read local PC hardware specifications & evaluate minimum requirements
app.get('/api/system/specs', (_req, res) => {
  try {
    return res.json(ffmpegRunner.getSystemSpecs());
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/system/install-hevc', async (_req, res) => {
  try {
    const result = await ffmpegRunner.installWindowsHevcExtension();
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || 'Gagal memasang HEVC Extension.' });
  }
});

// Endpoints: Inspect & clean Loopizz Pro temporary files in OS Temp folder (AppData\Local\Temp)
app.get('/api/system/temp-stats', (_req, res) => {
  try {
    return res.json(ffmpegRunner.inspectLoopizzTempFiles());
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || 'Gagal membaca folder Temp.' });
  }
});

app.post('/api/system/temp-cleanup', (_req, res) => {
  try {
    return res.json(ffmpegRunner.cleanupLoopizzTempFiles());
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || 'Gagal membersihkan folder Temp.' });
  }
});

// Endpoint: Direct FFmpeg Stream Copy / Filter Render Start
app.post('/api/ffmpeg/render-start', (req, res) => {
  try {
    const result = ffmpegRunner.startRenderJob(req.body);
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

// Endpoint: Poll real-time FFmpeg render progress & logs
app.get('/api/ffmpeg/render-status/:jobId', (req, res) => {
  return res.json(ffmpegRunner.getJobStatus(req.params.jobId));
});

// Endpoint: Cancel running FFmpeg render job
app.post('/api/ffmpeg/render-cancel/:jobId', (req, res) => {
  return res.json(ffmpegRunner.cancelJob(req.params.jobId));
});

// Helper: Stream rendered video/audio/subtitle files with HTTP Range (206 Partial Content) support
// Prevents Cloud Run 32MB single-response truncation & guarantees exact binary MIME headers
function streamFileWithRange(
  req: express.Request,
  res: express.Response,
  filePath: string,
  customName?: string,
  inlineMode = false
) {
  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).json({ success: false, error: 'File hasil render tidak ditemukan di server.' });
  }
  const stat = fs.statSync(filePath);
  const totalSize = stat.size;
  if (!totalSize || totalSize <= 0) {
    return res.status(500).json({ success: false, error: 'File hasil render kosong (0 byte).' });
  }

  const downloadName = customName || path.basename(filePath);
  const ext = path.extname(downloadName).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.mkv': 'video/x-matroska',
    '.mov': 'video/quicktime',
    '.webm': 'video/webm',
    '.srt': 'application/x-subrip; charset=utf-8',
    '.ass': 'text/plain; charset=utf-8',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.flac': 'audio/flac',
  };
  const contentType = mimeMap[ext] || 'application/octet-stream';
  const safeAsciiName = downloadName.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');

  res.setHeader('Content-Type', contentType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('X-File-Size', String(totalSize));
  res.setHeader('X-File-Name', encodeURIComponent(downloadName));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Accel-Buffering', 'no');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader(
    'Content-Disposition',
    inlineMode
      ? `inline; filename="${safeAsciiName}"`
      : `attachment; filename="${safeAsciiName}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`
  );

  if (req.method === 'HEAD') {
    res.setHeader('Content-Length', String(totalSize));
    return res.status(200).end();
  }

  const rangeHeader = req.headers.range;
  if (rangeHeader && typeof rangeHeader === 'string') {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    if (match) {
      let start = match[1] ? parseInt(match[1], 10) : 0;
      let end = match[2] ? parseInt(match[2], 10) : totalSize - 1;
      if (Number.isNaN(start) || start < 0) start = 0;
      if (Number.isNaN(end) || end >= totalSize) end = totalSize - 1;
      if (start > end || start >= totalSize) {
        res.setHeader('Content-Range', `bytes */${totalSize}`);
        return res.status(416).end();
      }
      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', String(chunkSize));
      const stream = fs.createReadStream(filePath, { start, end });
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else res.end();
      });
      return stream.pipe(res);
    }
  }

  res.status(200);
  res.setHeader('Content-Length', String(totalSize));
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).end();
    else res.end();
  });
  return stream.pipe(res);
}

// Endpoint: Download completed render output file in browser preview (supports HTTP Range chunking)
app.get('/api/ffmpeg/download/:jobId', (req, res) => {
  const filePath = ffmpegRunner.getJobOutputPath(req.params.jobId);
  return streamFileWithRange(req, res, filePath);
});
app.head('/api/ffmpeg/download/:jobId', (req, res) => {
  const filePath = ffmpegRunner.getJobOutputPath(req.params.jobId);
  return streamFileWithRange(req, res, filePath);
});

// Endpoint: Download companion Murotal Softsub (.srt) file next to completed render output
app.get('/api/ffmpeg/download-srt/:jobId', (req, res) => {
  const videoPath = ffmpegRunner.getJobOutputPath(req.params.jobId);
  const srtPath = videoPath ? videoPath.replace(/\.[^.\\/]+$/, '') + '.srt' : '';
  return streamFileWithRange(req, res, srtPath);
});

// Endpoints: Auto-Preview Proxy for HEVC (H.265) / 10-bit / MKV video inputs in Workspace Preview
app.post('/api/ffmpeg/preview-proxy', async (req, res) => {
  try {
    const result = await ffmpegRunner.ensureVideoPreviewProxy({
      filePath: req.body?.localPath || '',
      originalName: req.body?.originalName || '',
      forceTranscode: Boolean(req.body?.forceTranscode),
    });
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || 'Gagal menyiapkan preview video.' });
  }
});

app.get('/api/ffmpeg/preview-proxy/:proxyId', (req, res) => {
  const proxyPath = ffmpegRunner.getVideoPreviewProxyPath(req.params.proxyId);
  return streamFileWithRange(req, res, proxyPath || '', `${req.params.proxyId}.mp4`, true);
});
app.head('/api/ffmpeg/preview-proxy/:proxyId', (req, res) => {
  const proxyPath = ffmpegRunner.getVideoPreviewProxyPath(req.params.proxyId);
  return streamFileWithRange(req, res, proxyPath || '', `${req.params.proxyId}.mp4`, true);
});

app.get('/api/ffmpeg/live-frame/:previewId', (req, res) => {
  ffmpegRunner.serveDirectVideoFrame(req, res, req.params.previewId);
});

app.get('/api/ffmpeg/live-stream/:previewId', (req, res) => {
  ffmpegRunner.serveDirectVideoStream(req, res, req.params.previewId);
});

app.get('/api/ffmpeg/live-audio/:previewId', (req, res) => {
  ffmpegRunner.serveDirectVideoAudio(req, res, req.params.previewId);
});

app.post('/api/ffmpeg/virtual-media/register', (req, res) => {
  if (req.socket && req.socket.localPort) {
    ffmpegRunner.setLocalServerPort(req.socket.localPort);
  }
  const result = ffmpegRunner.registerVirtualMediaBridge(req.body?.fileName, req.body?.fileSize);
  return res.json(result);
});

app.post('/api/ffmpeg/virtual-media/unregister/:bridgeId', (req, res) => {
  return res.json(ffmpegRunner.unregisterVirtualMediaBridge(req.params.bridgeId));
});

app.get('/api/ffmpeg/virtual-media/pull/:bridgeId', (req, res) => {
  ffmpegRunner.handleVirtualMediaPull(req, res, req.params.bridgeId);
});

app.get('/api/ffmpeg/virtual-media/stream/:bridgeId/:filename', (req, res) => {
  void ffmpegRunner.serveVirtualMediaStream(req, res, req.params.bridgeId);
});

app.head('/api/ffmpeg/virtual-media/stream/:bridgeId/:filename', (req, res) => {
  void ffmpegRunner.serveVirtualMediaStream(req, res, req.params.bridgeId);
});

// Endpoints: Murotal Studio (Quran Text/Translation, Hugging Face / Acoustic Subtitle Aligner, FFmpeg Murotal Export)
app.get('/api/murotal/quran/surah/:surahNumber', async (req, res) => {
  try {
    const edition = typeof req.query.edition === 'string' ? req.query.edition : 'id.indonesian';
    const data = await murotalService.fetchSurahWithTranslation(req.params.surahNumber, edition);
    return res.json({ success: true, ...data });
  } catch (e: any) {
    return res.status(400).json({ success: false, error: e?.message || 'Gagal mengambil data Al-Qur\'an.' });
  }
});

app.post('/api/murotal/align', async (req, res) => {
  try {
    const hfToken = typeof req.headers['x-hf-token'] === 'string' ? req.headers['x-hf-token'] : '';
    const result = await murotalService.alignMurotalSubtitles({
      ...(req.body || {}),
      hfToken,
    });
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || 'Gagal menyinkronkan subtitle Murotal.' });
  }
});

app.post('/api/murotal/stage-cues', (req, res) => {
  try {
    return res.json(murotalService.stageCueBatch(req.body || {}));
  } catch (e: any) {
    return res.status(400).json({ success: false, error: e?.message || 'Gagal menyimpan frame subtitle.' });
  }
});

app.post('/api/murotal/render-start', (req, res) => {
  try {
    return res.json(murotalService.startMurotalRenderJob(req.body || {}));
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || 'Gagal memulai render Murotal.' });
  }
});

app.get('/api/murotal/render-status/:jobId', (req, res) => {
  return res.json(murotalService.getMurotalJobStatus(req.params.jobId));
});

app.post('/api/murotal/render-cancel/:jobId', (req, res) => {
  return res.json(murotalService.cancelMurotalJob(req.params.jobId));
});

app.get('/api/murotal/download/:jobId', (req, res) => {
  const filePath = murotalService.getMurotalJobOutputPath(req.params.jobId);
  return streamFileWithRange(req, res, filePath);
});
app.head('/api/murotal/download/:jobId', (req, res) => {
  const filePath = murotalService.getMurotalJobOutputPath(req.params.jobId);
  return streamFileWithRange(req, res, filePath);
});

// Endpoints: Audio Merger (Gabungkan beberapa lagu menjadi satu file)
app.post('/api/audio/merge-start', (req, res) => {
  try {
    return res.json(ffmpegRunner.startAudioMergeJob(req.body || {}));
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.get('/api/audio/merge-status/:jobId', (req, res) => {
  return res.json(ffmpegRunner.getJobStatus(req.params.jobId));
});

app.post('/api/audio/merge-cancel/:jobId', (req, res) => {
  return res.json(ffmpegRunner.cancelJob(req.params.jobId));
});

app.get('/api/audio/merge-download/:jobId', (req, res) => {
  const filePath = ffmpegRunner.getJobOutputPath(req.params.jobId);
  return streamFileWithRange(req, res, filePath);
});

// Endpoint: Save Audio Dialog (for Smart Metadata audio injection)
app.post('/api/system/save-audio-dialog', async (req, res) => {
  try {
    const defaultFilename = typeof req.body?.defaultFilename === 'string' ? req.body.defaultFilename : 'song_metadata.mp3';
    const result = await ffmpegRunner.openSaveAudioDialog(null, null, defaultFilename);
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

// Endpoint: Inspect audio file metadata (supports any metadata injected by any app)
app.post('/api/metadata/inspect-audio', (req, res) => {
  try {
    const { localPath } = req.body;
    return res.json(ffmpegRunner.inspectAudioMetadata(localPath));
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

// Endpoint: Inject Smart Metadata into an audio file
app.post('/api/metadata/inject-audio', (req, res) => {
  try {
    const { localPath, outputPath, originalFilename, metadata } = req.body;
    return res.json(
      ffmpegRunner.injectAudioMetadata({
        inputPath: localPath,
        outputPath,
        originalFilename,
        metadata,
      })
    );
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

// Endpoint: Download metadata-injected audio file
app.get('/api/metadata/download/:token', (req, res) => {
  const filePath = ffmpegRunner.getInjectedAudioPath(req.params.token);
  if (!filePath) {
    return res.status(404).json({ success: false, error: 'File lagu hasil suntik metadata tidak ditemukan.' });
  }
  return res.download(filePath);
});

// Endpoint: Audio Metadata Cleaner & Studio Export Prep (for user's own audio files)
app.post('/api/studio/clean-audio', (req, res) => {
  try {
    const {
      localPath,
      outputPath,
      originalFilename,
      outputFormat,
      bitrate,
      sampleRate,
      normalizeLoudness,
      trimSilence,
      pitchSemitones,
      tempoFactor,
      clipStartSec,
      clipDurationSec,
      vocalRemoverMode,
    } = req.body || {};
    return res.json(
      ffmpegRunner.cleanAudioMetadataAndPrep({
        inputPath: localPath,
        outputPath,
        originalFilename,
        outputFormat,
        bitrate,
        sampleRate,
        normalizeLoudness,
        trimSilence,
        pitchSemitones,
        tempoFactor,
        clipStartSec,
        clipDurationSec,
        vocalRemoverMode,
      })
    );
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.get('/api/studio/clean-audio/download/:token', (req, res) => {
  const filePath = ffmpegRunner.getInjectedAudioPath(req.params.token);
  if (!filePath) {
    return res.status(404).json({ success: false, error: 'File audio bersih tidak ditemukan. Silakan ekspor ulang terlebih dahulu.' });
  }
  const ext = path.extname(filePath).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.flac': 'audio/flac',
    '.m4a': 'audio/mp4',
  };
  const safeName = path.basename(filePath).replace(/["\r\n]/g, '_');
  res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.setHeader('Cache-Control', 'no-store');
  return res.sendFile(path.resolve(filePath));
});

app.get('/api/studio/clean-audio/stream/:token', (req, res) => {
  const filePath = ffmpegRunner.getInjectedAudioPath(req.params.token);
  if (!filePath) {
    return res.status(404).json({ success: false, error: 'File audio bersih tidak ditemukan.' });
  }
  const ext = path.extname(filePath).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.flac': 'audio/flac',
    '.m4a': 'audio/mp4',
    '.ogg': 'audio/ogg',
  };
  res.setHeader('Content-Type', mimeMap[ext] || 'audio/mpeg');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'no-store');
  return res.sendFile(path.resolve(filePath));
});

// Endpoint: Original Lyrics Generator / Co-Writer (100% original lyrics + Suno-ready style tags)
app.post('/api/studio/generate-original-lyrics', async (req, res) => {
  try {
    const body = req.body || {};
    const theme = String(body.theme || '').trim();
    if (!theme) {
      return res.status(400).json({ success: false, error: 'Masukkan tema atau cerita lagu terlebih dahulu.' });
    }
    const genre = String(body.genre || 'Pop Indie / Acoustic').trim();
    const mood = String(body.mood || 'Hangat & Nostalgia').trim();
    const language = String(body.language || 'Bahasa Indonesia').trim();
    const structure = String(body.structure || 'Lengkap (Intro - Verse 1 - Pre-Chorus - Chorus - Verse 2 - Bridge - Chorus - Outro)').trim();
    const vocalStyle = String(body.vocalStyle || 'Vokal Hangat Ekspresif').trim();
    const tempoBpm = String(body.tempoBpm || '95 BPM').trim();
    const keywords = String(body.keywords || '').trim();

    const vault = ffmpegRunner.getActiveVaultKeys();
    const openRouterKey = String(body.openRouterApiKey || vault?.openRouterApiKey || '').trim();
    const openRouterModel = ytResearch.normalizeOpenRouterModel(body.openRouterModel || vault?.openRouterModel);

    const prompt = `Anda adalah penulis lagu profesional (songwriter) dan produser musik independen.
Tugas Anda adalah menulis lirik lagu BARU yang 100% ORISINAL dari nol berdasarkan brief berikut.
ATURAN WAJIB:
- Lirik HARUS 100% karya orisinal baru (JANGAN menyalin, memparafrase, atau meniru lirik lagu berhak cipta milik artis mana pun).
- Pada "stylePrompt" (untuk Suno / DAW), tuliskan deskripsi murni genre, instrumen, mood, tempo BPM, dan karakter vokal dalam bahasa Inggris yang ringkas (maksimal 180 karakter) TANPA menyebut nama artis atau band terkenal mana pun.
- Gunakan penanda struktur lagu yang rapi seperti [Intro], [Verse 1], [Pre-Chorus], [Chorus], [Verse 2], [Bridge], [Outro].

Brief Penulisan Lagu:
- Tema / Cerita: ${theme}
- Genre: ${genre}
- Mood / Suasana: ${mood}
- Bahasa Lirik: ${language}
- Struktur Lagu: ${structure}
- Gaya Vokal: ${vocalStyle}
- Target Tempo: ${tempoBpm}
${keywords ? `- Kata Kunci / Nuansa Tambahan: ${keywords}` : ''}

Kembalikan HANYA JSON valid dengan format persis berikut:
{
  "title": "Judul lagu orisinal yang kuat dan puitis",
  "stylePrompt": "Deskripsi gaya musik dalam bahasa Inggris ringkas untuk Suno (genre, instrumen, mood, vokal, BPM, tanpa nama artis)",
  "lyrics": "Teks lirik lengkap dengan penanda [Intro], [Verse 1], [Chorus], dst. dipisahkan baris baru \\n",
  "musicalKey": "Contoh: C Major atau A Minor",
  "bpm": "Contoh: 92 BPM",
  "productionNotes": "Saran singkat aransemen, dinamika vokal, dan instrumen utama dalam Bahasa Indonesia"
}`;

    let rawText = '';
    let usedProvider = '';

    const openRouterPool = apiKeyPool.mergeKeyPools(body.openRouterApiKey, vault?.openRouterApiKey);
    if (openRouterPool.length > 0) {
      const rotatedOr = await apiKeyPool.runWithKeyRotation('openrouter', openRouterPool, async (activeKey: string) => {
        const orResp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${activeKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'https://loopizz.pro',
            'X-Title': 'Loopizz Pro Songwriter Studio',
          },
          body: JSON.stringify({
            model: openRouterModel,
            response_format: { type: 'json_object' },
            messages: [
              {
                role: 'system',
                content: 'You are an original songwriter and music producer. Always output valid JSON only and compose 100% original lyrics without referencing copyrighted songs or artist names.',
              },
              { role: 'user', content: prompt },
            ],
          }),
        });
        const orData: any = await orResp.json().catch(() => ({}));
        if (!orResp.ok || orData?.error) {
          const errMsg = orData?.error?.message || `OpenRouter API error (${orResp.status})`;
          return {
            ok: false,
            status: orResp.status,
            rotate: apiKeyPool.isQuotaOrAuthFailure(orResp.status, errMsg),
            error: errMsg,
          };
        }
        return { ok: true, result: String(orData?.choices?.[0]?.message?.content || '').trim() };
      });
      if (!rotatedOr.ok) {
        throw new Error(rotatedOr.error || 'OpenRouter API error');
      }
      rawText = rotatedOr.result;
      const slotNote = rotatedOr.totalKeys > 1 ? ` · Key #${rotatedOr.usedSlot}/${rotatedOr.totalKeys}` : '';
      usedProvider = `OpenRouter (${openRouterModel}${slotNote})`;
    } else {
      const geminiClient = getEffectiveGeminiClient();
      if (!geminiClient) {
        return res.status(400).json({
          success: false,
          error: 'API Key AI belum dikonfigurasi. Silakan isi OpenRouter API Key di menu Pengaturan untuk menggunakan Original Lyrics Co-Writer.',
        });
      }
      const response = await geminiClient.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        },
      });
      rawText = String(response.text || '').trim();
      usedProvider = 'AI Studio Backend';
    }

    const cleanedJson = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    const parsed = JSON.parse(cleanedJson);

    return res.json({
      success: true,
      provider: usedProvider,
      data: {
        title: String(parsed.title || 'Lagu Orisinal Baru').trim(),
        stylePrompt: String(parsed.stylePrompt || `${genre}, ${mood}, ${tempoBpm}`).trim(),
        lyrics: String(parsed.lyrics || '').trim(),
        musicalKey: String(parsed.musicalKey || 'C Major').trim(),
        bpm: String(parsed.bpm || tempoBpm).trim(),
        productionNotes: String(parsed.productionNotes || '').trim(),
      },
    });
  } catch (e: any) {
    return res.status(500).json({
      success: false,
      error: e?.message || 'Gagal membuat lirik orisinal. Periksa koneksi atau API Key Anda.',
    });
  }
});

// Endpoints: Buat Lagu & Buat Cover AI (Suno via Kie.ai API + Remastering Studio)
app.post('/api/song-maker/credits', async (req, res) => {
  try {
    const vault = ffmpegRunner.getActiveVaultKeys();
    const apiKey = kieMusicService.resolveKieApiKey(req.body?.kieAiApiKey, vault);
    const result = await kieMusicService.checkKieCredits(apiKey);
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, active: false, message: e?.message || 'Gagal cek kredit Kie.ai.' });
  }
});

app.post('/api/song-maker/generate', async (req, res) => {
  try {
    const body = req.body || {};
    const vault = ffmpegRunner.getActiveVaultKeys();
    const apiKey = kieMusicService.resolveKieApiKey(body.kieAiApiKey, vault);
    const result = await kieMusicService.generateSongWithKie({
      apiKey,
      title: body.title,
      lyrics: body.lyrics,
      style: body.style,
      instrumental: body.instrumental,
      vocalGender: body.vocalGender,
      model: body.model,
      negativeTags: body.negativeTags,
    });
    if (!result.success) {
      return res.status(400).json(result);
    }
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || 'Gagal memulai generate lagu.' });
  }
});

app.post('/api/song-maker/cover', async (req, res) => {
  try {
    const body = req.body || {};
    const vault = ffmpegRunner.getActiveVaultKeys();
    const apiKey = kieMusicService.resolveKieApiKey(body.kieAiApiKey, vault);
    const result = await kieMusicService.generateCoverWithKie({
      apiKey,
      localPath: body.localPath,
      originalFilename: body.originalFilename,
      uploadUrl: body.uploadUrl,
      title: body.title,
      lyrics: body.lyrics,
      style: body.style,
      instrumental: body.instrumental,
      vocalGender: body.vocalGender,
      model: body.model,
      negativeTags: body.negativeTags,
    });
    if (!result.success) {
      return res.status(400).json(result);
    }
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || 'Gagal memulai Buat Cover lagu.' });
  }
});

app.post('/api/song-maker/status', async (req, res) => {
  try {
    const body = req.body || {};
    const vault = ffmpegRunner.getActiveVaultKeys();
    const apiKey = kieMusicService.resolveKieApiKey(body.kieAiApiKey, vault);
    const result = await kieMusicService.getKieTaskStatus({
      apiKey,
      taskId: body.taskId,
    });
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || 'Gagal memeriksa status lagu.' });
  }
});

app.post('/api/song-maker/download-local', async (req, res) => {
  try {
    const body = req.body || {};
    const result = await kieMusicService.downloadGeneratedTrackToLocal({
      audioUrl: body.audioUrl,
      title: body.title,
      trackId: body.trackId,
      ffmpegRunner,
    });
    if (!result.success) {
      return res.status(400).json(result);
    }
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || 'Gagal menyimpan lagu ke lokal.' });
  }
});

app.post('/api/song-maker/remaster', async (req, res) => {
  try {
    const body = req.body || {};
    let localPath = typeof body.localPath === 'string' ? body.localPath.trim() : '';
    let originalFilename = typeof body.originalFilename === 'string' ? body.originalFilename.trim() : '';

    if (!localPath && body.audioUrl) {
      const dl = await kieMusicService.downloadGeneratedTrackToLocal({
        audioUrl: body.audioUrl,
        title: body.title || 'lagu_ai',
        trackId: body.trackId || Date.now(),
        ffmpegRunner,
      });
      if (!dl.success) {
        return res.status(400).json(dl);
      }
      localPath = dl.localPath;
      originalFilename = dl.outputFilename;
    }

    const result = kieMusicService.remasterGeneratedTrack({
      localPath,
      originalFilename,
      preset: body.preset || 'studio_clear',
      outputFormat: body.outputFormat || 'mp3',
      ffmpegRunner,
    });
    if (!result.success) {
      return res.status(400).json(result);
    }
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || 'Gagal melakukan remastering.' });
  }
});

app.post('/api/song-maker/edit-speed', async (req, res) => {
  try {
    const body = req.body || {};
    let localPath = typeof body.localPath === 'string' ? body.localPath.trim() : '';
    let originalFilename = typeof body.originalFilename === 'string' ? body.originalFilename.trim() : '';

    if (!localPath && body.audioUrl) {
      const dl = await kieMusicService.downloadGeneratedTrackToLocal({
        audioUrl: body.audioUrl,
        title: body.title || 'lagu_ai',
        trackId: body.trackId || Date.now(),
        ffmpegRunner,
      });
      if (!dl.success) {
        return res.status(400).json(dl);
      }
      localPath = dl.localPath;
      originalFilename = dl.outputFilename;
    }

    const result = kieMusicService.editAudioSpeedTrack({
      localPath,
      originalFilename,
      speed: body.speed,
      preservePitch: body.preservePitch !== false,
      outputFormat: body.outputFormat || 'mp3',
      ffmpegRunner,
    });
    if (!result.success) {
      return res.status(400).json(result);
    }
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || 'Gagal mengubah kecepatan lagu.' });
  }
});

app.post('/api/mastering/export-audio', async (req, res) => {
  try {
    const body = req.body || {};
    const result = kieMusicService.exportMasteredAudio({
      tracks: Array.isArray(body.tracks) ? body.tracks : [],
      soundFx: Array.isArray(body.soundFx) ? body.soundFx : [],
      masteringConfig: body.masteringConfig || null,
      outputFormat: body.outputFormat || 'mp3',
      outputName: body.outputName || 'mastered_audio',
      ffmpegRunner,
    });
    if (!result.success) {
      return res.status(400).json(result);
    }
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || 'Gagal mengexport audio hasil mastering.' });
  }
});

// Endpoints: Riset YouTube (Trending, Live Terbaru, Niche Finder, Transkrip, AI Analysis & Fast Downloader)
app.post('/api/yt-research/search', async (req, res) => {
  try {
    const vault = ffmpegRunner.getActiveVaultKeys();
    const body = req.body || {};
    const result = await ytResearch.searchVideos({
      ...body,
      youtubeApiKey: body.youtubeApiKey || vault?.youtubeApiKey || '',
    });
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/yt-research/channels', async (req, res) => {
  try {
    const vault = ffmpegRunner.getActiveVaultKeys();
    const body = req.body || {};
    const result = await ytResearch.searchChannels({
      ...body,
      youtubeApiKey: body.youtubeApiKey || vault?.youtubeApiKey || '',
    });
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/yt-research/refine-keyword', async (req, res) => {
  try {
    const body = req.body || {};
    const result = await ytResearch.refineResearchKeyword({
      keyword: body.keyword || '',
      region: body.region || 'ID',
      categoryId: body.categoryId || 'all',
      autoRefine: body.autoRefine !== false,
    });
    return res.json({ success: true, ...result });
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/yt-research/enrich-subscribers', async (req, res) => {
  try {
    const vault = ffmpegRunner.getActiveVaultKeys();
    const body = req.body || {};
    const rawVideos = Array.isArray(body.videos) ? body.videos : [];
    const subscriberSort = ['relevant', 'most', 'least'].includes(body.subscriberSort)
      ? body.subscriberSort
      : 'relevant';
    const enriched = await ytResearch.enrichVideosWithChannelSubscribers(
      rawVideos,
      body.youtubeApiKey || vault?.youtubeApiKey || ''
    );
    const sorted = ytResearch.sortItemsBySubscriber(enriched, subscriberSort, 'channelSubscriberCount');
    return res.json({ success: true, videos: sorted });
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/yt-research/transcript', async (req, res) => {
  try {
    const vault = ffmpegRunner.getActiveVaultKeys();
    const body = req.body || {};
    const result = await ytResearch.getVideoTranscript({
      ...body,
      youtubeCookie: body.youtubeCookie || vault?.youtubeCookie || '',
    });
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/yt-research/analyze', async (req, res) => {
  try {
    const vault = ffmpegRunner.getActiveVaultKeys();
    const {
      type = 'video',
      video,
      channel,
      keyword,
      region,
      channels,
      openRouterApiKey: bodyOrKey,
      openRouterModel: bodyOrModel,
      youtubeApiKey: bodyYtKey,
      customGeminiApiKey,
    } = req.body || {};
    const openRouterApiKey = bodyOrKey || vault?.openRouterApiKey || '';
    const openRouterModel = ytResearch.normalizeOpenRouterModel(bodyOrModel || vault?.openRouterModel);
    const youtubeApiKey = bodyYtKey || vault?.youtubeApiKey || '';

    let payload: any = { video, channel, keyword, region, channels };
    if (type === 'video' && video?.videoId) {
      const [comments, videoDetails] = await Promise.all([
        ytResearch.getVideoComments({ videoId: video.videoId, youtubeApiKey }),
        ytResearch.getVideoDeepDetails({ videoId: video.videoId, youtubeApiKey, fallbackVideo: video }),
      ]);
      payload.comments = comments;
      payload.videoDetails = videoDetails;
    } else if (type === 'channel' && channel?.channelId) {
      const videos = await ytResearch.getChannelTopVideos({ channelId: channel.channelId, youtubeApiKey });
      const channelDetails = await ytResearch.getChannelDeepDetails({
        channelId: channel.channelId,
        channelUrl: channel.url,
        youtubeApiKey,
        fallbackChannel: channel,
        videos,
      });
      payload.videos = videos;
      payload.channelDetails = channelDetails;
    }
    const result = await ytResearch.analyzeWithAI({
      type,
      payload,
      openRouterApiKey,
      openRouterModel,
      geminiAi: getEffectiveGeminiClient(customGeminiApiKey),
    });
    return res.json({
      ...result,
      comments: payload.comments || [],
      channelVideos: payload.videos || [],
      videoDetails: payload.videoDetails || null,
      channelDetails: payload.channelDetails || null,
    });
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/yt-research/download-start', (req, res) => {
  try {
    const vault = ffmpegRunner.getActiveVaultKeys();
    const body = req.body || {};
    return res.json(
      ytResearch.startMediaDownload({
        ...body,
        youtubeCookie: body.youtubeCookie || vault?.youtubeCookie || '',
      })
    );
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.get('/api/yt-research/download-status/:jobId', (req, res) => {
  return res.json(ytResearch.getDownloadStatus(req.params.jobId));
});

app.get('/api/yt-research/download-file/:jobId', (req, res) => {
  const filePath = ytResearch.getDownloadFilePath(req.params.jobId);
  if (!filePath) {
    return res.status(404).json({ success: false, error: 'File unduhan tidak ditemukan atau belum selesai.' });
  }
  return res.download(filePath, path.basename(filePath));
});

app.get('/api/yt-research/download-thumbnail', async (req, res) => {
  try {
    const videoId = typeof req.query?.videoId === 'string' ? req.query.videoId : '';
    const url = typeof req.query?.url === 'string' ? req.query.url : '';
    const title = typeof req.query?.title === 'string' ? req.query.title : '';
    const isLive = req.query?.isLive === '1' || req.query?.isLive === 'true';
    const result = await ytResearch.fetchYouTubeThumbnailBuffer({ videoId, url, title, isLive });
    if (!result.ok || !result.buffer) {
      return res.status(404).json({ success: false, error: result.error || 'Thumbnail tidak ditemukan.' });
    }
    const safeDispName = String(result.filename || 'thumbnail.jpg').replace(/["\r\n]/g, '');
    res.setHeader('Content-Type', result.contentType || 'image/jpeg');
    res.setHeader('Content-Disposition', `attachment; filename="${safeDispName}"`);
    res.setHeader('X-Thumbnail-Quality', result.quality || 'ORIGINAL');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, X-Thumbnail-Quality');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(result.buffer);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/yt-research/save-dialog', async (req, res) => {
  try {
    const title = typeof req.body?.title === 'string' ? req.body.title : 'YouTube Media';
    const extension = typeof req.body?.extension === 'string' ? req.body.extension : 'mp4';
    const initialFolder = typeof req.body?.initialFolder === 'string' ? req.body.initialFolder : '';
    const result = await sunoDownloader.openSunoSaveDialog(null, null, {
      title,
      extension,
      initialFolder,
    });
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/yt-research/save-to-folder', (req, res) => {
  try {
    const jobId = typeof req.body?.jobId === 'string' ? req.body.jobId : '';
    const targetPath = typeof req.body?.targetPath === 'string' ? req.body.targetPath : '';
    const fallbackStagedPath = typeof req.body?.stagedPath === 'string' ? req.body.stagedPath : '';
    const result = ytResearch.saveStagedDownloadToFile(jobId, targetPath, fallbackStagedPath);
    if (!result?.success) {
      return res.status(400).json(result);
    }
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/settings/check-api-key', async (req, res) => {
  try {
    const provider = String(req.body?.provider || '').trim().toLowerCase();
    const rawKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    const vault = ffmpegRunner.getActiveVaultKeys();

    if (provider === 'kie') {
      const keys = rawKey ? rawKey : kieMusicService.resolveKieApiKey('', vault);
      const result = await kieMusicService.checkKieCredits(keys);
      return res.json({
        success: true,
        active: Boolean(result.active),
        credits: result.credits,
        totalKeys: result.totalKeys || 0,
        activeCount: result.activeCount || 0,
        details: result.details || [],
        message: result.message,
      });
    }

    if (provider === 'openrouter') {
      const rawPool = rawKey || (vault?.openRouterApiKey ? String(vault.openRouterApiKey).trim() : '');
      const result = await apiKeyPool.checkApiKeyPool('OpenRouter', rawPool, async (key: string) => {
        const resp = await fetch('https://openrouter.ai/api/v1/auth/key', {
          method: 'GET',
          headers: { Authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(10000),
        });
        const json: any = await resp.json().catch(() => ({}));
        if (resp.ok && json?.data) {
          const label = json.data.label ? ` (${json.data.label})` : '';
          const rem =
            typeof json.data.limit_remaining === 'number'
              ? ` · Sisa limit: $${json.data.limit_remaining.toFixed(2)}`
              : '';
          return { active: true, message: `AKTIF${label}${rem}` };
        }
        return {
          active: false,
          message: json?.error?.message || `Tidak valid / ditolak (HTTP ${resp.status})`,
        };
      });
      return res.json(result);
    }

    if (provider === 'youtube') {
      const rawPool = rawKey || (vault?.youtubeApiKey ? String(vault.youtubeApiKey).trim() : '');
      const result = await apiKeyPool.checkApiKeyPool('YouTube Data API v3', rawPool, async (key: string) => {
        const resp = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=id&id=dQw4w9WgXcQ&key=${encodeURIComponent(key)}`,
          { signal: AbortSignal.timeout(10000) }
        );
        const json: any = await resp.json().catch(() => ({}));
        if (resp.ok && Array.isArray(json?.items)) {
          return { active: true, message: 'AKTIF & kuota tersedia!' };
        }
        return {
          active: false,
          message: json?.error?.message || `Ditolak (HTTP ${resp.status})`,
        };
      });
      return res.json(result);
    }

    if (provider === 'gemini') {
      const envKey = process.env.GEMINI_API_KEY ? String(process.env.GEMINI_API_KEY).trim() : '';
      const vaultKey = vault?.customGeminiApiKey ? String(vault.customGeminiApiKey).trim() : '';
      const rawPool = rawKey || vaultKey || envKey;
      const result = await apiKeyPool.checkApiKeyPool('Gemini AI', rawPool, async (key: string) => {
        const testClient = createGeminiClientForKey(key);
        try {
          const { usedModel } = await callGeminiGenerateWithFallback(
            testClient,
            ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'],
            {
              contents: 'Balas singkat: OK',
              config: { maxOutputTokens: 5 },
            }
          );
          return { active: true, message: `AKTIF & siap digunakan! (${usedModel})` };
        } catch (gemErr: any) {
          // If generation model is temporarily overloaded (503) or model alias unavailable, verify key validity directly via models endpoint
          if (isGeminiTransientError(gemErr) || isGeminiModelNotFoundError(gemErr)) {
            try {
              const verifyResp = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=${encodeURIComponent(key)}`,
                { signal: AbortSignal.timeout(10000) }
              );
              const verifyJson: any = await verifyResp.json().catch(() => ({}));
              if (verifyResp.ok && Array.isArray(verifyJson?.models)) {
                return {
                  active: true,
                  message: 'API Key VALID & AKTIF! (Server model sedang padat 503, retry otomatis siap)',
                };
              }
              return {
                active: false,
                message: verifyJson?.error?.message || `API Key ditolak (HTTP ${verifyResp.status})`,
              };
            } catch {}
          }
          return {
            active: false,
            message: formatGeminiFriendlyError(gemErr, 'API Key Gemini tidak valid atau kuota habis.'),
          };
        }
      });
      return res.json(result);
    }

    if (provider === 'groq') {
      const rawPool = rawKey || (vault?.groqApiKey ? String(vault.groqApiKey).trim() : '');
      const result = await apiKeyPool.checkApiKeyPool('Groq', rawPool, async (key: string) => {
        const resp = await fetch('https://api.groq.com/openai/v1/models', {
          method: 'GET',
          headers: { Authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(10000),
        });
        const json: any = await resp.json().catch(() => ({}));
        if (resp.ok && Array.isArray(json?.data)) {
          return { active: true, message: `AKTIF (${json.data.length} model siap)` };
        }
        return {
          active: false,
          message: json?.error?.message || `Tidak valid (HTTP ${resp.status})`,
        };
      });
      return res.json(result);
    }

    return res.status(400).json({ success: false, active: false, message: 'Provider API tidak dikenali.' });
  } catch (e: any) {
    return res.json({
      success: true,
      active: false,
      message: e?.message || 'Gagal menghubungi server provider API.',
    });
  }
});

app.get('/api/yt-research/stream-local', (req, res) => {
  const rawPath = typeof req.query?.filePath === 'string' ? req.query.filePath : '';
  if (!rawPath) {
    return res.status(400).json({ success: false, error: 'Path file tidak valid.' });
  }
  const resolved = path.resolve(rawPath);
  const ext = path.extname(resolved).toLowerCase();
  const allowedExts = new Set(['.mp3', '.m4a', '.mp4', '.wav', '.flac', '.aac', '.ogg', '.webm']);
  if (!allowedExts.has(ext) || !fs.existsSync(resolved)) {
    return res.status(404).json({ success: false, error: 'File media lokal tidak ditemukan.' });
  }
  return res.sendFile(resolved);
});

// =========================================================================
// SUNO DOWNLOADER ENDPOINTS (Info, Prompt, Lyrics, MP3/WAV/MP4 Download)
// =========================================================================
app.get('/api/suno/default-folder', (_req, res) => {
  try {
    return res.json({ success: true, folder: sunoDownloader.getDefaultSunoFolder() });
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/suno/save-dialog', async (req, res) => {
  try {
    const title = typeof req.body?.title === 'string' ? req.body.title : 'Suno Song';
    const extension = typeof req.body?.extension === 'string' ? req.body.extension : 'mp3';
    const initialFolder = typeof req.body?.initialFolder === 'string' ? req.body.initialFolder : '';
    const result = await sunoDownloader.openSunoSaveDialog(null, null, {
      title,
      extension,
      initialFolder,
    });
    return res.json(result);
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/suno/info', async (req, res) => {
  try {
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!url) {
      return res.status(400).json({ success: false, error: 'Masukkan tautan / link lagu Suno terlebih dahulu.' });
    }
    const result = await sunoDownloader.fetchSunoTrackInfo(url);
    return res.json(result);
  } catch (e: any) {
    return res.status(400).json({ success: false, error: e.message || 'Gagal membaca informasi lagu Suno.' });
  }
});

app.post('/api/suno/download-start', (req, res) => {
  try {
    return res.json(sunoDownloader.startSunoDownloadJob(req.body || {}));
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.get('/api/suno/download-status/:jobId', (req, res) => {
  return res.json(sunoDownloader.getSunoDownloadStatus(req.params.jobId));
});

app.get('/api/suno/download-file/:jobId', (req, res) => {
  const filePath = sunoDownloader.getSunoDownloadFilePath(req.params.jobId);
  if (!filePath) {
    return res.status(404).json({ success: false, error: 'File unduhan Suno tidak ditemukan atau belum selesai.' });
  }
  return res.download(filePath, path.basename(filePath));
});

app.get('/api/suno/stream-remote', (req, res) => {
  return sunoDownloader.handleStreamRemote(req, res);
});

app.get('/api/suno/stream-local', (req, res) => {
  const rawPath = typeof req.query?.filePath === 'string' ? req.query.filePath : '';
  if (!rawPath) {
    return res.status(400).json({ success: false, error: 'Path file tidak valid.' });
  }
  const resolved = path.resolve(rawPath);
  const ext = path.extname(resolved).toLowerCase();
  const allowedExts = new Set(['.mp3', '.wav', '.mp4', '.m4a', '.txt', '.lrc', '.aac', '.ogg']);
  if (!allowedExts.has(ext) || !fs.existsSync(resolved)) {
    return res.status(404).json({ success: false, error: 'File lokal Suno tidak ditemukan.' });
  }
  if (req.query?.download === '1') {
    return res.download(resolved, path.basename(resolved));
  }
  return res.sendFile(resolved);
});

// =========================================================================
// AUDIO CUTTER ENDPOINTS (Split long audio tracks by timestamp / silence)
// =========================================================================
app.post('/api/audio-cut/probe', (req, res) => {
  try {
    return res.json(audioCutter.probeAudioInfo(req.body?.filePath || ''));
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/audio-cut/detect-silence', async (req, res) => {
  try {
    return res.json(await audioCutter.detectAudioSilences(req.body || {}));
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/audio-cut/yt-timestamps', async (req, res) => {
  try {
    const vault = ffmpegRunner.getActiveVaultKeys();
    const videoId = typeof req.body?.videoId === 'string' ? req.body.videoId : '';
    const cookie =
      (typeof req.body?.youtubeCookie === 'string' && req.body.youtubeCookie) ||
      vault?.youtubeCookie ||
      '';
    return res.json(await audioCutter.fetchYoutubeVideoTimestamps(videoId, cookie));
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/audio-cut/start', (req, res) => {
  try {
    return res.json(audioCutter.startAudioCutJob(req.body || {}));
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e.message });
  }
});

app.get('/api/audio-cut/status/:jobId', (req, res) => {
  return res.json(audioCutter.getAudioCutJobStatus(req.params.jobId));
});

app.post('/api/audio-cut/cancel/:jobId', (req, res) => {
  return res.json(audioCutter.cancelAudioCutJob(req.params.jobId));
});

app.get('/api/audio-cut/stream-local', (req, res) => {
  const rawPath = typeof req.query?.filePath === 'string' ? req.query.filePath : '';
  if (!rawPath) {
    return res.status(400).json({ success: false, error: 'Path file tidak valid.' });
  }
  const resolved = path.resolve(rawPath);
  const ext = path.extname(resolved).toLowerCase();
  const allowedExts = new Set(['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.mp4']);
  if (!allowedExts.has(ext) || !fs.existsSync(resolved)) {
    return res.status(404).json({ success: false, error: 'File audio tidak ditemukan.' });
  }
  if (req.query?.download === '1') {
    return res.download(resolved, path.basename(resolved));
  }
  return res.sendFile(resolved);
});

// =========================================================================
// OVERSTEM ENDPOINTS (Demucs 4-Stem, RVC Saxophone/Violin, Gemini Lyrics, Mix 320k)
// =========================================================================
app.get('/api/overstem/engines', (_req, res) => {
  try {
    const rawEngines = overstemService.detectOverstemEngines(ffmpegRunner);
    const { _demucsCmd: _dc, _ytDlpBin: _yb, ...engines } = rawEngines || {};
    const geminiConfigured = Boolean(getEffectiveGeminiClient());
    return res.json({ success: true, engines, geminiConfigured });
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || 'Gagal mendeteksi engine Overstem.' });
  }
});

app.post('/api/overstem/fetch-youtube', async (req, res) => {
  try {
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const vault = ffmpegRunner.getActiveVaultKeys();
    const youtubeCookie =
      (typeof req.body?.youtubeCookie === 'string' && req.body.youtubeCookie.trim()) ||
      vault?.youtubeCookie ||
      '';
    const result = await overstemService.fetchYoutubeAudioForOverstem({
      url,
      youtubeCookie,
      ytResearch,
      ffmpegRunner,
    });
    return res.json(result);
  } catch (e: any) {
    return res.status(400).json({ success: false, error: e?.message || 'Gagal mengambil audio dari YouTube.' });
  }
});

app.post('/api/overstem/fetch-youtube-start', (req, res) => {
  try {
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const vault = ffmpegRunner.getActiveVaultKeys();
    const youtubeCookie =
      (typeof req.body?.youtubeCookie === 'string' && req.body.youtubeCookie.trim()) ||
      vault?.youtubeCookie ||
      '';
    const result = overstemService.startFetchYoutubeAudioJob({
      url,
      youtubeCookie,
      ytResearch,
      ffmpegRunner,
    });
    return res.json(result);
  } catch (e: any) {
    return res.status(400).json({ success: false, error: e?.message || 'Gagal memulai proses ambil audio YouTube.' });
  }
});

app.post('/api/overstem/separate', async (req, res) => {
  try {
    const localPath = typeof req.body?.localPath === 'string' ? req.body.localPath.trim() : '';
    const originalFilename = typeof req.body?.originalFilename === 'string' ? req.body.originalFilename.trim() : 'track.mp3';
    const result = await overstemService.separateStems({
      localPath,
      originalFilename,
      ffmpegRunner,
    });
    return res.json(result);
  } catch (e: any) {
    return res.status(400).json({ success: false, error: e?.message || 'Gagal memisahkan stem audio.' });
  }
});

app.post('/api/overstem/separate-start', (req, res) => {
  try {
    const localPath = typeof req.body?.localPath === 'string' ? req.body.localPath.trim() : '';
    const originalFilename = typeof req.body?.originalFilename === 'string' ? req.body.originalFilename.trim() : 'track.mp3';
    const result = overstemService.startSeparateStemsJob({
      localPath,
      originalFilename,
      ffmpegRunner,
    });
    return res.json(result);
  } catch (e: any) {
    return res.status(400).json({ success: false, error: e?.message || 'Gagal memulai pemisahan 4 stem.' });
  }
});

app.post('/api/overstem/rvc-convert', (req, res) => {
  try {
    const localPath = typeof req.body?.localPath === 'string' ? req.body.localPath.trim() : '';
    const instrument = req.body?.instrument === 'violin' ? 'violin' : 'saxophone';
    const semitone = Number(req.body?.semitone ?? 0);
    const indexStrength = Number(req.body?.indexStrength ?? 0.75);
    const consonantProtect = Number(req.body?.consonantProtect ?? 0.33);
    const customModelPath = typeof req.body?.customModelPath === 'string' ? req.body.customModelPath.trim() : '';
    const customIndexPath = typeof req.body?.customIndexPath === 'string' ? req.body.customIndexPath.trim() : '';
    const result = overstemService.convertVocalToInstrument({
      localPath,
      instrument,
      semitone,
      indexStrength,
      consonantProtect,
      customModelPath,
      customIndexPath,
      ffmpegRunner,
    });
    return res.json(result);
  } catch (e: any) {
    return res.status(400).json({ success: false, error: e?.message || 'Gagal mengonversi vokal ke instrumen.' });
  }
});

app.post('/api/overstem/lyrics/transcribe', async (req, res) => {
  let cleanup = () => {};
  try {
    const localPath = typeof req.body?.localPath === 'string' ? req.body.localPath.trim() : '';
    const languageHint = typeof req.body?.languageHint === 'string' ? req.body.languageHint.trim() : 'auto';
    const customGeminiApiKey = typeof req.body?.customGeminiApiKey === 'string' ? req.body.customGeminiApiKey.trim() : '';
    const keyPool = getEffectiveGeminiKeyPool(customGeminiApiKey);
    if (keyPool.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'API Key Gemini belum diisi. Masukkan API Key Gemini di kolom Overstem atau di menu Pengaturan.',
      });
    }

    const prepared = overstemService.prepareAudioForGeminiTranscribe(localPath, ffmpegRunner);
    cleanup = prepared.cleanup;
    const base64Audio = fs.readFileSync(prepared.audioPath).toString('base64');

    const langInstruction =
      languageHint && languageHint !== 'auto'
        ? `Prioritaskan transkripsi dalam bahasa ${languageHint} sesuai vokal pada lagu.`
        : 'Transkripsikan dalam bahasa asli yang dinyanyikan pada lagu (Indonesia, Inggris, Jawa, dll).';

    const rotated = await apiKeyPool.runWithKeyRotation('gemini', keyPool, async (apiKey: string) => {
      try {
        const geminiClient = createGeminiClientForKey(apiKey);
        const { response, usedModel } = await callGeminiGenerateWithFallback(
          geminiClient,
          ['gemini-3.5-transcribe', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
          {
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: prepared.mimeType,
                    data: base64Audio,
                  },
                },
                {
                  text: `Transkripsikan seluruh lirik lagu dari audio ini secara akurat dan rapi. ${langInstruction} Susun per bait dengan penanda bagian seperti [Verse 1], [Pre-Chorus], [Chorus], [Bridge], [Outro] jika terdengar jelas. Jika audio ini sepenuhnya instrumental tanpa vokal bernyanyi, jawab singkat "[Instrumental — tidak ada vokal lirik yang terdeteksi]". Hanya kembalikan teks liriknya saja tanpa komentar pembuka atau penutup.`,
                },
              ],
            },
          }
        );
        const lyrics = String(response.text || '').trim();
        if (!lyrics) {
          return { ok: false, rotate: false, error: 'Gemini tidak mengembalikan teks lirik dari audio ini.' };
        }
        return { ok: true, result: { lyrics, usedModel } };
      } catch (err: any) {
        return {
          ok: false,
          status: err?.status,
          rotate: isGeminiTransientError(err),
          error: formatGeminiFriendlyError(err, 'Gagal mengekstrak lirik via Gemini.'),
        };
      }
    });

    if (!rotated.ok) {
      return res.status(500).json({ success: false, error: rotated.error || 'Gagal mengekstrak lirik dari MP3 via Gemini.' });
    }
    return res.json({
      success: true,
      model: rotated.result?.usedModel || 'gemini-3.5-transcribe',
      lyrics: rotated.result?.lyrics || '',
    });
  } catch (e: any) {
    return res.status(500).json({
      success: false,
      error: formatGeminiFriendlyError(e, 'Gagal mengekstrak lirik dari MP3 via Gemini.'),
    });
  } finally {
    cleanup();
  }
});

app.post('/api/overstem/lyrics/generate', async (req, res) => {
  try {
    const theme = typeof req.body?.theme === 'string' ? req.body.theme.trim() : '';
    const genre = typeof req.body?.genre === 'string' ? req.body.genre.trim() : 'Pop Akustik';
    const mood = typeof req.body?.mood === 'string' ? req.body.mood.trim() : 'Hangat & Emosional';
    const language = typeof req.body?.language === 'string' ? req.body.language.trim() : 'Bahasa Indonesia';
    const referenceNote = typeof req.body?.referenceNote === 'string' ? req.body.referenceNote.trim() : '';
    const customGeminiApiKey = typeof req.body?.customGeminiApiKey === 'string' ? req.body.customGeminiApiKey.trim() : '';

    if (!theme) {
      return res.status(400).json({ success: false, error: 'Isi tema / cerita lagu terlebih dahulu.' });
    }

    const keyPool = getEffectiveGeminiKeyPool(customGeminiApiKey);
    if (keyPool.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'API Key Gemini belum diisi. Masukkan API Key Gemini di kolom Overstem atau di menu Pengaturan.',
      });
    }

    const prompt = `Anda adalah penulis lagu profesional (songwriter & lyricist).
Buatkan 100% lirik lagu orisinal yang puitis, musikal, dan enak dinyanyikan dengan spesifikasi berikut:
- Tema / Cerita: ${theme}
- Genre Musik: ${genre}
- Suasana / Mood: ${mood}
- Bahasa: ${language}
${referenceNote ? `- Catatan Tambahan / Struktur Referensi: ${referenceNote}` : ''}

Aturan format:
1. Awali baris pertama dengan judul singkat: Judul: <Judul Lagu>
2. Gunakan struktur lagu yang jelas: [Verse 1], [Pre-Chorus], [Chorus], [Verse 2], [Chorus], [Bridge], [Outro].
3. Rima dan jumlah suku kata per baris harus natural, ritmis, dan pas untuk aransemen ${genre}.
4. Kembalikan langsung teks lirik siap pakai tanpa markdown code fence atau komentar tambahan.`;

    const rotated = await apiKeyPool.runWithKeyRotation('gemini', keyPool, async (apiKey: string) => {
      try {
        const geminiClient = createGeminiClientForKey(apiKey);
        const { response, usedModel } = await callGeminiGenerateWithFallback(
          geminiClient,
          ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
          { contents: prompt }
        );
        const lyrics = String(response.text || '').trim();
        if (!lyrics) {
          return { ok: false, rotate: false, error: 'Gemini gagal menghasilkan lirik.' };
        }
        return { ok: true, result: { lyrics, usedModel } };
      } catch (err: any) {
        return {
          ok: false,
          status: err?.status,
          rotate: isGeminiTransientError(err),
          error: formatGeminiFriendlyError(err, 'Gagal membuat lirik via Gemini.'),
        };
      }
    });

    if (!rotated.ok) {
      return res.status(500).json({ success: false, error: rotated.error || 'Gagal membuat lirik via Gemini.' });
    }
    return res.json({
      success: true,
      model: rotated.result?.usedModel || 'gemini-4-hydrogen',
      lyrics: rotated.result?.lyrics || '',
    });
  } catch (e: any) {
    return res.status(500).json({
      success: false,
      error: formatGeminiFriendlyError(e, 'Gagal membuat lirik via Gemini.'),
    });
  }
});

app.post('/api/overstem/mix-export', (req, res) => {
  try {
    const tracks = Array.isArray(req.body?.tracks) ? req.body.tracks : [];
    const outputName = typeof req.body?.outputName === 'string' ? req.body.outputName.trim() : 'Overstem_Mix';
    const phaseInvertLR = Boolean(req.body?.phaseInvertLR);
    const result = overstemService.mixAndExportStems({
      tracks,
      outputName,
      phaseInvertLR,
      ffmpegRunner,
    });
    return res.json(result);
  } catch (e: any) {
    return res.status(400).json({ success: false, error: e?.message || 'Gagal mencampur dan mengekspor MP3 320k.' });
  }
});

app.post('/api/overstem/audio-studio/process', async (req, res) => {
  try {
    const body = req.body || {};
    const result = await overstemService.processAudioStudioAntiFingerprint({
      localPath: typeof body.localPath === 'string' ? body.localPath.trim() : '',
      originalFilename: typeof body.originalFilename === 'string' ? body.originalFilename.trim() : 'track.mp3',
      vocalStemPath: typeof body.vocalStemPath === 'string' ? body.vocalStemPath.trim() : '',
      drumsStemPath: typeof body.drumsStemPath === 'string' ? body.drumsStemPath.trim() : '',
      bassStemPath: typeof body.bassStemPath === 'string' ? body.bassStemPath.trim() : '',
      otherStemPath: typeof body.otherStemPath === 'string' ? body.otherStemPath.trim() : '',
      musicStemPaths: Array.isArray(body.musicStemPaths) ? body.musicStemPaths : [],
      cachedSeparationEngine: typeof body.cachedSeparationEngine === 'string' ? body.cachedSeparationEngine.trim() : '',
      engineMode: typeof body.engineMode === 'string' ? body.engineMode.trim() : 'fast_dsp',
      presetLabel: typeof body.presetLabel === 'string' ? body.presetLabel.trim() : 'Suno Rekomendasi All',
      vocalMode: typeof body.vocalMode === 'string' ? body.vocalMode.trim() : 'default_stereo',
      musicVolume: Number(body.musicVolume ?? 0.10),
      vocalVolume: Number(body.vocalVolume ?? 1.0),
      keyTranspose: Number(body.keyTranspose ?? 1.5),
      tempoStretch: Number(body.tempoStretch ?? 1.065),
      dspCloaking: typeof body.dspCloaking === 'string' ? body.dspCloaking.trim() : 'extreme_cloak',
      phasePolarityMode: typeof body.phasePolarityMode === 'string' ? body.phasePolarityMode.trim() : 'split_drums_mid',
      introTrimSec: Number(body.introTrimSec ?? 6),
      vocalFormant: Number(body.vocalFormant ?? 1.0),
      targetBitrateKbps: Number(body.targetBitrateKbps ?? 160),
      outputName: typeof body.outputName === 'string' ? body.outputName.trim() : 'Audio_Studio_Siap_Suno',
      ffmpegRunner,
    });
    return res.json(result);
  } catch (e: any) {
    return res.status(400).json({ success: false, error: e?.message || 'Gagal memproses Audio Studio Anti-Fingerprint.' });
  }
});

app.post('/api/overstem/audio-studio/start', (req, res) => {
  try {
    const body = req.body || {};
    const result = overstemService.startAudioStudioProcessJob({
      localPath: typeof body.localPath === 'string' ? body.localPath.trim() : '',
      originalFilename: typeof body.originalFilename === 'string' ? body.originalFilename.trim() : 'track.mp3',
      vocalStemPath: typeof body.vocalStemPath === 'string' ? body.vocalStemPath.trim() : '',
      drumsStemPath: typeof body.drumsStemPath === 'string' ? body.drumsStemPath.trim() : '',
      bassStemPath: typeof body.bassStemPath === 'string' ? body.bassStemPath.trim() : '',
      otherStemPath: typeof body.otherStemPath === 'string' ? body.otherStemPath.trim() : '',
      musicStemPaths: Array.isArray(body.musicStemPaths) ? body.musicStemPaths : [],
      cachedSeparationEngine: typeof body.cachedSeparationEngine === 'string' ? body.cachedSeparationEngine.trim() : '',
      engineMode: typeof body.engineMode === 'string' ? body.engineMode.trim() : 'fast_dsp',
      presetLabel: typeof body.presetLabel === 'string' ? body.presetLabel.trim() : 'Suno Rekomendasi All',
      vocalMode: typeof body.vocalMode === 'string' ? body.vocalMode.trim() : 'default_stereo',
      musicVolume: Number(body.musicVolume ?? 0.10),
      vocalVolume: Number(body.vocalVolume ?? 1.0),
      keyTranspose: Number(body.keyTranspose ?? 1.5),
      tempoStretch: Number(body.tempoStretch ?? 1.065),
      dspCloaking: typeof body.dspCloaking === 'string' ? body.dspCloaking.trim() : 'extreme_cloak',
      phasePolarityMode: typeof body.phasePolarityMode === 'string' ? body.phasePolarityMode.trim() : 'split_drums_mid',
      introTrimSec: Number(body.introTrimSec ?? 6),
      vocalFormant: Number(body.vocalFormant ?? 1.0),
      targetBitrateKbps: Number(body.targetBitrateKbps ?? 160),
      outputName: typeof body.outputName === 'string' ? body.outputName.trim() : 'Audio_Studio_Siap_Suno',
      ffmpegRunner,
    });
    return res.json(result);
  } catch (e: any) {
    return res.status(400).json({ success: false, error: e?.message || 'Gagal memulai proses Audio Studio Anti-Fingerprint.' });
  }
});

app.get('/api/overstem/job-status/:jobId', (req, res) => {
  const status = overstemService.getOverstemJobStatus(req.params.jobId);
  if (!status.success) {
    return res.status(404).json(status);
  }
  return res.json(status);
});

app.post('/api/overstem/job-cancel/:jobId', (req, res) => {
  const result = overstemService.cancelOverstemJob(req.params.jobId);
  return res.json(result);
});

// Setup Vite in development or static serving in production
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  const server = app.listen(PORT, () => {
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : Number(PORT) || 3000;
    ffmpegRunner.setLocalServerPort(actualPort);
    console.log(`Server running on http://localhost:${actualPort}`);
  });
}

startServer();
