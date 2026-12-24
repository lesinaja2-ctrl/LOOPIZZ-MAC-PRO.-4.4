const { app, BrowserWindow, shell, dialog, ipcMain, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const ffmpegRunner = require('./ffmpegRunner.cjs');
const ytResearch = require('./ytResearch.cjs');
const sunoDownloader = require('./sunoDownloader.cjs');
const audioCutter = require('./audioCutter.cjs');
const kieMusicService = require('./kieMusicService.cjs');
const apiKeyPool = require('./apiKeyPool.cjs');
const overstemService = require('./overstemService.cjs');
const murotalService = require('./murotalService.cjs');

let mainWindow;
let serverInstance = null;
const PORT = process.env.PORT || 3000;

// Enable native OS/GPU H.265 (HEVC) decoding & encoding in Chromium/Electron automatically without transcoding
try {
  const hevcFeatures =
    process.platform === 'linux'
      ? 'PlatformHEVCDecoderSupport,PlatformHEVCEncoderSupport,VaapiVideoDecoder'
      : 'PlatformHEVCDecoderSupport,PlatformHEVCEncoderSupport';
  app.commandLine.appendSwitch('enable-features', hevcFeatures);
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
  app.commandLine.appendSwitch('enable-accelerated-video-decode');
  app.commandLine.appendSwitch('enable-gpu-rasterization');
} catch {}

// Internal Embedded Express Server for packaged desktop app
function startEmbeddedServer(onReady) {
  if (process.env.LOOPIZZ_DEV_MODE === '1') {
    if (onReady) onReady();
    return;
  }
  try {
    const express = require('express');
    const serverApp = express();

    // Stage file upload & virtual media block push routes (raw binary stream BEFORE express.json)
    serverApp.post('/api/ffmpeg/stage-file', (req, res) => {
      ffmpegRunner.handleStageFile(req, res);
    });
    serverApp.post('/api/ffmpeg/virtual-media/push/:bridgeId/:blockIndex', (req, res) => {
      ffmpegRunner.handleVirtualMediaPush(req, res, req.params.bridgeId, req.params.blockIndex);
    });

    serverApp.use(express.json({ limit: '25mb' }));

    function getEffectiveGeminiKeyPool(explicitCustomKey = '') {
      const vault = ffmpegRunner.getActiveVaultKeys();
      return apiKeyPool.mergeKeyPools(
        explicitCustomKey,
        vault?.customGeminiApiKey,
        process.env.GEMINI_API_KEY
      );
    }

    async function createGeminiClientForKey(apiKey) {
      const { GoogleGenAI } = await import('@google/genai');
      return new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    }

    async function getEffectiveGeminiClient(explicitCustomKey = '') {
      try {
        const keys = getEffectiveGeminiKeyPool(explicitCustomKey);
        if (keys.length === 0) return null;
        return await createGeminiClientForKey(keys[0]);
      } catch {
        return null;
      }
    }

    function isGeminiTransientError(err) {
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

    function isGeminiModelNotFoundError(err) {
      const status = Number(err?.status || err?.code || 0);
      if (status === 404) return true;
      const msg = String(err?.message || '').toLowerCase();
      return msg.includes('not_found') || msg.includes('404') || msg.includes('not found for api version');
    }

    function formatGeminiFriendlyError(err, fallbackMsg) {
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

    async function callGeminiGenerateWithFallback(geminiClient, modelsToTry, requestBody) {
      let lastErr = null;
      for (const modelName of modelsToTry) {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const response = await geminiClient.models.generateContent({
              model: modelName,
              contents: requestBody.contents,
              ...(requestBody.config ? { config: requestBody.config } : {}),
            });
            return { response, usedModel: modelName };
          } catch (err) {
            lastErr = err;
            if (isGeminiTransientError(err)) {
              if (attempt === 0) {
                await new Promise((r) => setTimeout(r, 1200));
                continue;
              }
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

    const distPath = path.join(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      serverApp.use(express.static(distPath));
    }

    // API: System HWID
    serverApp.get('/api/system/hwid', (req, res) => {
      try {
        const os = require('os');
        const cpus = os.cpus();
        const cpuModel = cpus[0]?.model || 'Generic-CPU';
        const cpuCores = cpus.length;
        const arch = os.arch();
        const platform = os.platform();
        const hostname = os.hostname();
        const rawHardware = `${platform}:${arch}:${cpuModel}:${cpuCores}:${hostname}:LOOPIZZ_HWID_SALT_2026`;
        let hash1 = 5381, hash2 = 52711;
        for (let i = 0; i < rawHardware.length; i++) {
          const char = rawHardware.charCodeAt(i);
          hash1 = (hash1 * 33) ^ char;
          hash2 = (hash2 * 33) ^ char;
        }
        const p1 = Math.abs(hash1 % 0xffff).toString(16).padStart(4, '0').toUpperCase();
        const p2 = Math.abs(hash2 % 0xffff).toString(16).padStart(4, '0').toUpperCase();
        const p3 = Math.abs((hash1 ^ hash2) % 0xffff).toString(16).padStart(4, '0').toUpperCase();
        const p4 = Math.abs(((hash1 >> 2) + (hash2 << 2)) % 0xffff).toString(16).padStart(4, '0').toUpperCase();
        res.json({ success: true, hwid: `LPZ-${p1}-${p2}-${p3}-${p4}`, platform, arch, cpuModel, cores: cpuCores });
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    // Admin license generator & seller management are separated into /admin-panel (excluded from buyer .exe)
    serverApp.get('/api/license/state', (req, res) => {
      const hwid = typeof req.query?.hwid === 'string' ? req.query.hwid : '';
      res.json(ffmpegRunner.getLicenseStateForHwid(hwid));
    });

    serverApp.post('/api/license/activate', (req, res) => {
      const hwid = typeof req.body?.hwid === 'string' ? req.body.hwid : '';
      const licenseKey = typeof req.body?.licenseKey === 'string' ? req.body.licenseKey : '';
      const email = typeof req.body?.email === 'string' ? req.body.email : '';
      res.json(ffmpegRunner.activateLicenseForHwid(hwid, licenseKey, email));
    });

    // API: HWID-Locked AES-256-GCM Encrypted Local API Key Vault
    serverApp.get('/api/system/api-vault', (req, res) => {
      const hwid = typeof req.query?.hwid === 'string' ? req.query.hwid : '';
      res.json(ffmpegRunner.getHwidApiVault(hwid));
    });

    serverApp.post('/api/system/api-vault', (req, res) => {
      const hwid = typeof req.body?.hwid === 'string' ? req.body.hwid : '';
      const keys = req.body?.keys && typeof req.body.keys === 'object' ? req.body.keys : {};
      res.json(ffmpegRunner.saveHwidApiVault(hwid, keys));
    });

    // API: Native OS Save File Dialog (Explorer Save As) & Folder Picker & Open Explorer
    serverApp.post('/api/system/save-file-dialog', async (req, res) => {
      try {
        const currentFolder = typeof req.body?.currentFolder === 'string' ? req.body.currentFolder : '';
        const currentFilename = typeof req.body?.currentFilename === 'string' ? req.body.currentFilename : '';
        const containerFormat = typeof req.body?.containerFormat === 'string' ? req.body.containerFormat : 'mp4';
        const result = await ffmpegRunner.openSaveFileDialog(mainWindow, dialog, currentFolder, currentFilename, containerFormat);
        res.json(result);
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/system/select-folder-dialog', async (req, res) => {
      try {
        const currentFolder = typeof req.body?.currentFolder === 'string' ? req.body.currentFolder : '';
        const purpose = typeof req.body?.purpose === 'string' ? req.body.purpose : 'video';
        const result = await ffmpegRunner.openSelectFolderDialog(mainWindow, dialog, currentFolder, purpose);
        res.json(result);
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/system/open-folder', async (req, res) => {
      try {
        const result = await ffmpegRunner.openOutputFolder(
          req.body?.folderPath,
          shell,
          req.body?.filePath
        );
        res.json(result);
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    // API: Direct FFmpeg Engine & PC Hardware Spec Check
    serverApp.get('/api/ffmpeg/check', (_req, res) => {
      res.json(ffmpegRunner.checkFfmpeg());
    });

    serverApp.get('/api/system/specs', (_req, res) => {
      try {
        res.json(ffmpegRunner.getSystemSpecs());
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/system/install-hevc', async (_req, res) => {
      try {
        const result = await ffmpegRunner.installWindowsHevcExtension();
        res.json(result);
      } catch (e) {
        res.status(500).json({ success: false, error: e?.message || 'Gagal memasang HEVC Extension.' });
      }
    });

    serverApp.get('/api/system/temp-stats', (_req, res) => {
      try {
        res.json(ffmpegRunner.inspectLoopizzTempFiles());
      } catch (e) {
        res.status(500).json({ success: false, error: e.message || 'Gagal membaca folder Temp.' });
      }
    });

    serverApp.post('/api/system/temp-cleanup', (_req, res) => {
      try {
        res.json(ffmpegRunner.cleanupLoopizzTempFiles());
      } catch (e) {
        res.status(500).json({ success: false, error: e.message || 'Gagal membersihkan folder Temp.' });
      }
    });

    serverApp.post('/api/ffmpeg/render-start', (req, res) => {
      try {
        const result = ffmpegRunner.startRenderJob(req.body);
        res.json(result);
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.get('/api/ffmpeg/render-status/:jobId', (req, res) => {
      res.json(ffmpegRunner.getJobStatus(req.params.jobId));
    });

    serverApp.post('/api/ffmpeg/render-cancel/:jobId', (req, res) => {
      res.json(ffmpegRunner.cancelJob(req.params.jobId));
    });

    serverApp.get('/api/ffmpeg/download/:jobId', (req, res) => {
      const filePath = ffmpegRunner.getJobOutputPath(req.params.jobId);
      if (!filePath) {
        return res.status(404).json({ success: false, error: 'File hasil render tidak ditemukan.' });
      }
      return res.download(filePath);
    });

    serverApp.get('/api/ffmpeg/download-srt/:jobId', (req, res) => {
      const videoPath = ffmpegRunner.getJobOutputPath(req.params.jobId);
      const srtPath = videoPath ? videoPath.replace(/\.[^.\\/]+$/, '') + '.srt' : '';
      if (!srtPath || !fs.existsSync(srtPath)) {
        return res.status(404).json({ success: false, error: 'File subtitle (.srt) tidak ditemukan.' });
      }
      return res.download(srtPath, path.basename(srtPath));
    });

    serverApp.post('/api/ffmpeg/preview-proxy', async (req, res) => {
      try {
        const result = await ffmpegRunner.ensureVideoPreviewProxy({
          filePath: req.body?.localPath || '',
          originalName: req.body?.originalName || '',
          forceTranscode: Boolean(req.body?.forceTranscode),
        });
        res.json(result);
      } catch (e) {
        res.status(500).json({ success: false, error: e?.message || 'Gagal menyiapkan preview video.' });
      }
    });

    serverApp.get('/api/ffmpeg/preview-proxy/:proxyId', (req, res) => {
      const proxyPath = ffmpegRunner.getVideoPreviewProxyPath(req.params.proxyId);
      if (!proxyPath || !fs.existsSync(proxyPath)) {
        return res.status(404).json({ success: false, error: 'File preview proxy tidak ditemukan.' });
      }
      return res.sendFile(proxyPath, {
        headers: {
          'Content-Type': 'video/mp4',
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store',
        },
      });
    });

    serverApp.head('/api/ffmpeg/preview-proxy/:proxyId', (req, res) => {
      const proxyPath = ffmpegRunner.getVideoPreviewProxyPath(req.params.proxyId);
      if (!proxyPath || !fs.existsSync(proxyPath)) {
        return res.status(404).end();
      }
      try {
        const st = fs.statSync(proxyPath);
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Content-Length', String(st.size));
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).end();
      } catch {
        return res.status(500).end();
      }
    });

    serverApp.get('/api/ffmpeg/live-frame/:previewId', (req, res) => {
      ffmpegRunner.serveDirectVideoFrame(req, res, req.params.previewId);
    });

    serverApp.get('/api/ffmpeg/live-stream/:previewId', (req, res) => {
      ffmpegRunner.serveDirectVideoStream(req, res, req.params.previewId);
    });

    serverApp.get('/api/ffmpeg/live-audio/:previewId', (req, res) => {
      ffmpegRunner.serveDirectVideoAudio(req, res, req.params.previewId);
    });

    serverApp.post('/api/ffmpeg/virtual-media/register', (req, res) => {
      if (req.socket && req.socket.localPort) {
        ffmpegRunner.setLocalServerPort(req.socket.localPort);
      }
      res.json(ffmpegRunner.registerVirtualMediaBridge(req.body?.fileName, req.body?.fileSize));
    });

    serverApp.post('/api/ffmpeg/virtual-media/unregister/:bridgeId', (req, res) => {
      res.json(ffmpegRunner.unregisterVirtualMediaBridge(req.params.bridgeId));
    });

    serverApp.get('/api/ffmpeg/virtual-media/pull/:bridgeId', (req, res) => {
      ffmpegRunner.handleVirtualMediaPull(req, res, req.params.bridgeId);
    });

    serverApp.get('/api/ffmpeg/virtual-media/stream/:bridgeId/:filename', (req, res) => {
      void ffmpegRunner.serveVirtualMediaStream(req, res, req.params.bridgeId);
    });

    serverApp.head('/api/ffmpeg/virtual-media/stream/:bridgeId/:filename', (req, res) => {
      void ffmpegRunner.serveVirtualMediaStream(req, res, req.params.bridgeId);
    });

    // API: Murotal Studio
    serverApp.get('/api/murotal/quran/surah/:surahNumber', async (req, res) => {
      try {
        const edition = typeof req.query.edition === 'string' ? req.query.edition : 'id.indonesian';
        const data = await murotalService.fetchSurahWithTranslation(req.params.surahNumber, edition);
        res.json({ success: true, ...data });
      } catch (e) {
        res.status(400).json({ success: false, error: e.message || 'Gagal mengambil data Al-Qur\'an.' });
      }
    });

    serverApp.post('/api/murotal/align', async (req, res) => {
      try {
        const hfToken = typeof req.headers['x-hf-token'] === 'string' ? req.headers['x-hf-token'] : '';
        const result = await murotalService.alignMurotalSubtitles({ ...(req.body || {}), hfToken });
        res.json(result);
      } catch (e) {
        res.status(500).json({ success: false, error: e.message || 'Gagal menyinkronkan subtitle Murotal.' });
      }
    });

    serverApp.post('/api/murotal/stage-cues', (req, res) => {
      try {
        res.json(murotalService.stageCueBatch(req.body || {}));
      } catch (e) {
        res.status(400).json({ success: false, error: e.message || 'Gagal menyimpan frame subtitle.' });
      }
    });

    serverApp.post('/api/murotal/render-start', (req, res) => {
      try {
        res.json(murotalService.startMurotalRenderJob(req.body || {}));
      } catch (e) {
        res.status(500).json({ success: false, error: e.message || 'Gagal memulai render Murotal.' });
      }
    });

    serverApp.get('/api/murotal/render-status/:jobId', (req, res) => {
      res.json(murotalService.getMurotalJobStatus(req.params.jobId));
    });

    serverApp.post('/api/murotal/render-cancel/:jobId', (req, res) => {
      res.json(murotalService.cancelMurotalJob(req.params.jobId));
    });

    serverApp.get('/api/murotal/download/:jobId', (req, res) => {
      const filePath = murotalService.getMurotalJobOutputPath(req.params.jobId);
      if (!filePath) {
        return res.status(404).json({ success: false, error: 'File hasil render Murotal tidak ditemukan.' });
      }
      return res.download(filePath);
    });

    // API: Audio Merger
    serverApp.post('/api/audio/merge-start', (req, res) => {
      try {
        res.json(ffmpegRunner.startAudioMergeJob(req.body || {}));
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.get('/api/audio/merge-status/:jobId', (req, res) => {
      res.json(ffmpegRunner.getJobStatus(req.params.jobId));
    });

    serverApp.post('/api/audio/merge-cancel/:jobId', (req, res) => {
      res.json(ffmpegRunner.cancelJob(req.params.jobId));
    });

    serverApp.get('/api/audio/merge-download/:jobId', (req, res) => {
      const filePath = ffmpegRunner.getJobOutputPath(req.params.jobId);
      if (!filePath) {
        return res.status(404).json({ success: false, error: 'File hasil merger audio tidak ditemukan.' });
      }
      return res.download(filePath);
    });

    serverApp.post('/api/system/save-audio-dialog', async (req, res) => {
      try {
        const defaultFilename = typeof req.body?.defaultFilename === 'string' ? req.body.defaultFilename : 'song_metadata.mp3';
        const result = await ffmpegRunner.openSaveAudioDialog(mainWindow, dialog, defaultFilename);
        res.json(result);
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/metadata/inspect-audio', (req, res) => {
      try {
        const { localPath } = req.body;
        res.json(ffmpegRunner.inspectAudioMetadata(localPath));
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/metadata/inject-audio', (req, res) => {
      try {
        const { localPath, outputPath, originalFilename, metadata } = req.body;
        res.json(
          ffmpegRunner.injectAudioMetadata({
            inputPath: localPath,
            outputPath,
            originalFilename,
            metadata,
          })
        );
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.get('/api/metadata/download/:token', (req, res) => {
      const filePath = ffmpegRunner.getInjectedAudioPath(req.params.token);
      if (!filePath) {
        return res.status(404).json({ success: false, error: 'File lagu hasil suntik metadata tidak ditemukan.' });
      }
      return res.download(filePath);
    });

    // API: Audio Metadata Cleaner & Studio Export Prep (for user's own audio files)
    serverApp.post('/api/studio/clean-audio', (req, res) => {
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
        res.json(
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
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.get('/api/studio/clean-audio/download/:token', (req, res) => {
      const filePath = ffmpegRunner.getInjectedAudioPath(req.params.token);
      if (!filePath) {
        return res.status(404).json({ success: false, error: 'File audio bersih tidak ditemukan. Silakan ekspor ulang terlebih dahulu.' });
      }
      const ext = path.extname(filePath).toLowerCase();
      const mimeMap = {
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

    serverApp.get('/api/studio/clean-audio/stream/:token', (req, res) => {
      const filePath = ffmpegRunner.getInjectedAudioPath(req.params.token);
      if (!filePath) {
        return res.status(404).json({ success: false, error: 'File audio bersih tidak ditemukan.' });
      }
      const ext = path.extname(filePath).toLowerCase();
      const mimeMap = {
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

    // API: Original Lyrics Generator / Co-Writer (100% original lyrics + Suno-ready style tags)
    serverApp.post('/api/studio/generate-original-lyrics', async (req, res) => {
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
          const rotatedOr = await apiKeyPool.runWithKeyRotation('openrouter', openRouterPool, async (activeKey) => {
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
            const orData = await orResp.json().catch(() => ({}));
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
          const geminiClient = await getEffectiveGeminiClient();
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
      } catch (e) {
        return res.status(500).json({
          success: false,
          error: e?.message || 'Gagal membuat lirik orisinal. Periksa koneksi atau API Key Anda.',
        });
      }
    });

    // API: Buat Lagu & Buat Cover AI (Suno via Kie.ai API + Remastering Studio)
    serverApp.post('/api/song-maker/credits', async (req, res) => {
      try {
        const vault = ffmpegRunner.getActiveVaultKeys();
        const apiKey = kieMusicService.resolveKieApiKey(req.body?.kieAiApiKey, vault);
        const result = await kieMusicService.checkKieCredits(apiKey);
        return res.json(result);
      } catch (e) {
        return res.status(500).json({ success: false, active: false, message: e?.message || 'Gagal cek kredit Kie.ai.' });
      }
    });

    serverApp.post('/api/song-maker/generate', async (req, res) => {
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
        if (!result.success) return res.status(400).json(result);
        return res.json(result);
      } catch (e) {
        return res.status(500).json({ success: false, error: e?.message || 'Gagal memulai generate lagu.' });
      }
    });

    serverApp.post('/api/song-maker/cover', async (req, res) => {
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
        if (!result.success) return res.status(400).json(result);
        return res.json(result);
      } catch (e) {
        return res.status(500).json({ success: false, error: e?.message || 'Gagal memulai Buat Cover lagu.' });
      }
    });

    serverApp.post('/api/song-maker/status', async (req, res) => {
      try {
        const body = req.body || {};
        const vault = ffmpegRunner.getActiveVaultKeys();
        const apiKey = kieMusicService.resolveKieApiKey(body.kieAiApiKey, vault);
        const result = await kieMusicService.getKieTaskStatus({
          apiKey,
          taskId: body.taskId,
        });
        return res.json(result);
      } catch (e) {
        return res.status(500).json({ success: false, error: e?.message || 'Gagal memeriksa status lagu.' });
      }
    });

    serverApp.post('/api/song-maker/download-local', async (req, res) => {
      try {
        const body = req.body || {};
        const result = await kieMusicService.downloadGeneratedTrackToLocal({
          audioUrl: body.audioUrl,
          title: body.title,
          trackId: body.trackId,
          ffmpegRunner,
        });
        if (!result.success) return res.status(400).json(result);
        return res.json(result);
      } catch (e) {
        return res.status(500).json({ success: false, error: e?.message || 'Gagal menyimpan lagu ke lokal.' });
      }
    });

    serverApp.post('/api/song-maker/remaster', async (req, res) => {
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
          if (!dl.success) return res.status(400).json(dl);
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
        if (!result.success) return res.status(400).json(result);
        return res.json(result);
      } catch (e) {
        return res.status(500).json({ success: false, error: e?.message || 'Gagal melakukan remastering.' });
      }
    });

    serverApp.post('/api/song-maker/edit-speed', async (req, res) => {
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
          if (!dl.success) return res.status(400).json(dl);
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
        if (!result.success) return res.status(400).json(result);
        return res.json(result);
      } catch (e) {
        return res.status(500).json({ success: false, error: e?.message || 'Gagal mengubah kecepatan lagu.' });
      }
    });

    serverApp.post('/api/mastering/export-audio', async (req, res) => {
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
        if (!result.success) return res.status(400).json(result);
        return res.json(result);
      } catch (e) {
        return res.status(500).json({ success: false, error: e?.message || 'Gagal mengexport audio hasil mastering.' });
      }
    });

    // API: Riset YouTube (Trending, Live, Niche Finder, Transkrip, AI Analysis & Downloader)
    serverApp.post('/api/yt-research/search', async (req, res) => {
      try {
        const vault = ffmpegRunner.getActiveVaultKeys();
        const body = req.body || {};
        res.json(await ytResearch.searchVideos({ ...body, youtubeApiKey: body.youtubeApiKey || vault?.youtubeApiKey || '' }));
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/yt-research/channels', async (req, res) => {
      try {
        const vault = ffmpegRunner.getActiveVaultKeys();
        const body = req.body || {};
        res.json(await ytResearch.searchChannels({ ...body, youtubeApiKey: body.youtubeApiKey || vault?.youtubeApiKey || '' }));
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/yt-research/refine-keyword', async (req, res) => {
      try {
        const body = req.body || {};
        const result = await ytResearch.refineResearchKeyword({
          keyword: body.keyword || '',
          region: body.region || 'ID',
          categoryId: body.categoryId || 'all',
          autoRefine: body.autoRefine !== false,
        });
        res.json({ success: true, ...result });
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/yt-research/enrich-subscribers', async (req, res) => {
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
        res.json({ success: true, videos: sorted });
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/yt-research/transcript', async (req, res) => {
      try {
        const vault = ffmpegRunner.getActiveVaultKeys();
        const body = req.body || {};
        res.json(await ytResearch.getVideoTranscript({ ...body, youtubeCookie: body.youtubeCookie || vault?.youtubeCookie || '' }));
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    // API: Gemini Metadata, Thumbnail Concept & Groq Auto Lyrics (full parity with server.ts)
    serverApp.post('/api/gemini/generate-metadata', async (req, res) => {
      try {
        const { videoTitle, genre, mood, tracks, totalDuration, style, customGeminiApiKey } = req.body || {};
        const geminiClient = await getEffectiveGeminiClient(customGeminiApiKey);
        if (!geminiClient) {
          throw new Error('Custom Gemini API Key belum diisi di Pengaturan.');
        }
        const trackListText = Array.isArray(tracks) && tracks.length > 0
          ? tracks.map((t, idx) => `${idx + 1}. ${t.name || 'Track ' + (idx + 1)} (${t.durationFormatted || '3:30'})`).join('\n')
          : 'Single continuous relaxing ambient loop';
        const prompt = `Anda adalah seorang YouTube Growth Specialist dan Produser Musik Audio-Visual.\nBuatkan paket metadata YouTube yang sangat profesional, SEO-friendly, dan memikat untuk video looping musik/suara alam berikut:\n- Tema / Judul Awal: ${videoTitle || 'Relaxing Ambient & Study Beats'}\n- Genre / Kategori: ${genre || 'Lofi / Ambient / Soundscape'}\n- Suasana / Mood: ${mood || 'Tenang, Fokus, Deep Sleep, Aesthetic'}\n- Total Durasi Video: ${totalDuration || '1 Jam'}\n- Gaya Visual: ${style || 'Cinematic anime aesthetic, rainy window, cozy room'}\n- Daftar Lagu / Audio:\n${trackListText}\nBerikan respons HANYA dalam format JSON valid dengan struktur: { "titles": ["..."], "selectedTitle": "...", "description": "...", "timestamps": "...", "tags": ["..."], "thumbnailConcept": { "headlineText": "...", "visualDescription": "...", "colorPalette": ["#1e1b4b", "#f59e0b", "#06b6d4"], "compositionTip": "..." } }`;
        const response = await geminiClient.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: { responseMimeType: 'application/json' },
        });
        res.json({ success: true, data: JSON.parse(response.text || '{}') });
      } catch (error) {
        res.status(500).json({
          success: false,
          error: error.message || 'Gagal memproses dengan Gemini AI',
          fallback: {
            titles: [
              '3 HOURS Deep Focus & Relaxing Beats [Looped Visual]',
              'Cozy Rain & Ambient Soundscape to Study / Sleep',
              'Peaceful Nature & Lo-Fi Waves for Productivity',
            ],
            selectedTitle: '3 HOURS Deep Focus & Relaxing Beats [Looped Visual]',
            description: 'Selamat datang di channel kami! Nikmati kompilasi video looping visual berkualitas tinggi untuk belajar, kerja, relaksasi, maupun tidur.\n\nTimestamps:\n00:00 - Intro & Track 1',
            timestamps: '00:00 Track 01',
            tags: ['ambient', 'lofi beats', 'study music', 'relaxing sounds', 'loop video'],
            thumbnailConcept: {
              headlineText: 'DEEP FOCUS BEATS',
              visualDescription: 'Cozy aesthetic study desk with gentle rain and warm lamp glow',
              colorPalette: ['#1e1b4b', '#f59e0b', '#06b6d4'],
              compositionTip: 'Letakkan teks tebal di pojok kiri atas.',
            },
          },
        });
      }
    });

    serverApp.post('/api/gemini/generate-thumbnail-concept', async (req, res) => {
      try {
        const { title, mood, visualTheme, customGeminiApiKey } = req.body || {};
        const geminiClient = await getEffectiveGeminiClient(customGeminiApiKey);
        if (!geminiClient) {
          throw new Error('Custom Gemini API Key belum diisi.');
        }
        const prompt = `Buatkan konsep visual thumbnail YouTube 16:9 beresolusi tinggi dengan tema: "${title}". Suasana: "${mood}". Visual style: "${visualTheme}". Kembalikan JSON: { "themeName": "...", "backgroundGradient": ["#0f172a", "#1e1b4b", "#311042"], "overlayVibe": "warm-lofi", "badgeText": "SEAMLESS LOOP", "mainHook": "...", "subHook": "...", "accentColor": "#38bdf8", "svgElementsHint": "sound-waves" }`;
        const response = await geminiClient.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: { responseMimeType: 'application/json' },
        });
        res.json({ success: true, data: JSON.parse(response.text || '{}') });
      } catch {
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
            svgElementsHint: 'sound-waves',
          },
        });
      }
    });

    serverApp.post('/api/groq/generate-lyrics', async (req, res) => {
      const vault = ffmpegRunner.getActiveVaultKeys();
      const { groqApiKey: bodyGroqKey, trackName, artist, durationSec, customGeminiApiKey } = req.body || {};
      const groqApiKey = (typeof bodyGroqKey === 'string' && bodyGroqKey.trim()) || vault?.groqApiKey || '';
      const duration = Math.max(30, parseInt(durationSec, 10) || 180);

      const groqKeys = apiKeyPool.mergeKeyPools(bodyGroqKey, vault?.groqApiKey);
      if (groqKeys.length > 0) {
        const rotatedGroq = await apiKeyPool.runWithKeyRotation('groq', groqKeys, async (activeKey) => {
          const groqResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${activeKey}`,
            },
            body: JSON.stringify({
              model: 'llama-3.3-70b-versatile',
              response_format: { type: 'json_object' },
              messages: [
                {
                  role: 'system',
                  content: 'You are an expert audio lyrics transcriber and subtitler. Output valid JSON only with a "lines" array of synchronized lyric lines. Each item must have: "startSec" (number), "endSec" (number), "text" (string).',
                },
                {
                  role: 'user',
                  content: `Buatkan baris lirik lagu atau syair aesthetic yang tersinkronisasi waktu untuk lagu: "${trackName || 'Chill Vibes'}" oleh "${artist || 'Producer'}". Total durasi lagu: ${duration} detik. Rentang kemunculan tiap baris 4 sampai 8 detik. Pastikan format output JSON: { "lines": [ { "startSec": 0, "endSec": 6, "text": "..." } ] }`,
                },
              ],
            }),
          });
          if (groqResponse.ok) {
            const groqData = await groqResponse.json();
            const parsed = JSON.parse(groqData.choices?.[0]?.message?.content || '{}');
            if (Array.isArray(parsed.lines) && parsed.lines.length > 0) {
              return { ok: true, result: parsed.lines };
            }
            return { ok: false, rotate: false, error: 'Respons Groq kosong.' };
          }
          const errText = await groqResponse.text();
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

      try {
        const geminiClient = await getEffectiveGeminiClient(customGeminiApiKey);
        if (geminiClient) {
          const prompt = `Buatkan baris-baris lirik musik atau puisi aesthetic karaoke yang sinkron dengan waktu untuk lagu: "${trackName || 'Ambient Relaxing Beats'}". Total durasi lagu: ${duration} detik. KEMBALIKAN HANYA JSON VALID: { "lines": [ { "startSec": 5, "endSec": 11, "text": "..." } ] }`;
          const response = await geminiClient.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: prompt,
            config: { responseMimeType: 'application/json' },
          });
          const parsed = JSON.parse(response.text || '{}');
          if (Array.isArray(parsed.lines) && parsed.lines.length > 0) {
            return res.json({ success: true, provider: 'Gemini AI Audio Lyrics Engine', lines: parsed.lines });
          }
        }
      } catch {}

      return res.json({
        success: true,
        provider: 'Loopizz Local Sync Engine',
        lines: [
          { startSec: 4, endSec: 10, text: `Alunan melodi lembut ${trackName || 'Loopizz'}...` },
          { startSec: 12, endSec: 18, text: 'Rintik hujan perlahan basahi jendela kaca' },
          { startSec: 20, endSec: 26, text: 'Menenangkan pikiran yang lelah berkejaran' },
          { startSec: 28, endSec: 35, text: 'Hanyut dalam denting nada nan damai' },
        ],
      });
    });

    serverApp.post('/api/yt-research/analyze', async (req, res) => {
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
        const payload = { video, channel, keyword, region, channels };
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
        const geminiClient = await getEffectiveGeminiClient(customGeminiApiKey);
        const result = await ytResearch.analyzeWithAI({
          type,
          payload,
          openRouterApiKey,
          openRouterModel,
          geminiAi: geminiClient,
        });
        res.json({
          ...result,
          comments: payload.comments || [],
          channelVideos: payload.videos || [],
          videoDetails: payload.videoDetails || null,
          channelDetails: payload.channelDetails || null,
        });
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/yt-research/download-start', (req, res) => {
      try {
        const vault = ffmpegRunner.getActiveVaultKeys();
        const body = req.body || {};
        res.json(ytResearch.startMediaDownload({ ...body, youtubeCookie: body.youtubeCookie || vault?.youtubeCookie || '' }));
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.get('/api/yt-research/download-status/:jobId', (req, res) => {
      res.json(ytResearch.getDownloadStatus(req.params.jobId));
    });

    serverApp.get('/api/yt-research/download-file/:jobId', (req, res) => {
      const filePath = ytResearch.getDownloadFilePath(req.params.jobId);
      if (!filePath) {
        return res.status(404).json({ success: false, error: 'File unduhan tidak ditemukan atau belum selesai.' });
      }
      return res.download(filePath, path.basename(filePath));
    });

    serverApp.get('/api/yt-research/download-thumbnail', async (req, res) => {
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
      } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/yt-research/save-dialog', async (req, res) => {
      try {
        const title = typeof req.body?.title === 'string' ? req.body.title : 'YouTube Media';
        const extension = typeof req.body?.extension === 'string' ? req.body.extension : 'mp4';
        const initialFolder = typeof req.body?.initialFolder === 'string' ? req.body.initialFolder : '';
        const targetWin = BrowserWindow.getFocusedWindow() || mainWindow;
        const result = await sunoDownloader.openSunoSaveDialog(targetWin, dialog, {
          title,
          extension,
          initialFolder,
        });
        res.json(result);
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/yt-research/save-to-folder', (req, res) => {
      try {
        const jobId = typeof req.body?.jobId === 'string' ? req.body.jobId : '';
        const targetPath = typeof req.body?.targetPath === 'string' ? req.body.targetPath : '';
        const fallbackStagedPath = typeof req.body?.stagedPath === 'string' ? req.body.stagedPath : '';
        const result = ytResearch.saveStagedDownloadToFile(jobId, targetPath, fallbackStagedPath);
        if (!result?.success) {
          return res.status(400).json(result);
        }
        return res.json(result);
      } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/settings/check-api-key', async (req, res) => {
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
          const result = await apiKeyPool.checkApiKeyPool('OpenRouter', rawPool, async (key) => {
            const resp = await fetch('https://openrouter.ai/api/v1/auth/key', {
              method: 'GET',
              headers: { Authorization: `Bearer ${key}` },
              signal: AbortSignal.timeout(10000),
            });
            const json = await resp.json().catch(() => ({}));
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
          const result = await apiKeyPool.checkApiKeyPool('YouTube Data API v3', rawPool, async (key) => {
            const resp = await fetch(
              `https://www.googleapis.com/youtube/v3/videos?part=id&id=dQw4w9WgXcQ&key=${encodeURIComponent(key)}`,
              { signal: AbortSignal.timeout(10000) }
            );
            const json = await resp.json().catch(() => ({}));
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
          const result = await apiKeyPool.checkApiKeyPool('Gemini AI', rawPool, async (key) => {
            try {
              const testClient = await createGeminiClientForKey(key);
              const { usedModel } = await callGeminiGenerateWithFallback(
                testClient,
                ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'],
                {
                  contents: 'Balas singkat: OK',
                  config: { maxOutputTokens: 5 },
                }
              );
              return { active: true, message: `AKTIF & siap digunakan! (${usedModel})` };
            } catch (gemErr) {
              if (isGeminiTransientError(gemErr) || isGeminiModelNotFoundError(gemErr)) {
                try {
                  const verifyResp = await fetch(
                    `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=${encodeURIComponent(key)}`,
                    { signal: AbortSignal.timeout(10000) }
                  );
                  const verifyJson = await verifyResp.json().catch(() => ({}));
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
          const result = await apiKeyPool.checkApiKeyPool('Groq', rawPool, async (key) => {
            const resp = await fetch('https://api.groq.com/openai/v1/models', {
              method: 'GET',
              headers: { Authorization: `Bearer ${key}` },
              signal: AbortSignal.timeout(10000),
            });
            const json = await resp.json().catch(() => ({}));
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
      } catch (e) {
        return res.json({
          success: true,
          active: false,
          message: e?.message || 'Gagal menghubungi server provider API.',
        });
      }
    });

    serverApp.get('/api/yt-research/stream-local', (req, res) => {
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

    // Suno Downloader Endpoints
    serverApp.get('/api/suno/default-folder', (_req, res) => {
      try {
        res.json({ success: true, folder: sunoDownloader.getDefaultSunoFolder() });
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/suno/save-dialog', async (req, res) => {
      try {
        const title = typeof req.body?.title === 'string' ? req.body.title : 'Suno Song';
        const extension = typeof req.body?.extension === 'string' ? req.body.extension : 'mp3';
        const initialFolder = typeof req.body?.initialFolder === 'string' ? req.body.initialFolder : '';
        const targetWin = BrowserWindow.getFocusedWindow() || mainWindow;
        const result = await sunoDownloader.openSunoSaveDialog(targetWin, dialog, {
          title,
          extension,
          initialFolder,
        });
        res.json(result);
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/suno/info', async (req, res) => {
      try {
        const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
        if (!url) {
          return res.status(400).json({ success: false, error: 'Masukkan tautan / link lagu Suno terlebih dahulu.' });
        }
        const result = await sunoDownloader.fetchSunoTrackInfo(url);
        res.json(result);
      } catch (e) {
        res.status(400).json({ success: false, error: e.message || 'Gagal membaca informasi lagu Suno.' });
      }
    });

    serverApp.post('/api/suno/download-start', (req, res) => {
      try {
        res.json(sunoDownloader.startSunoDownloadJob(req.body || {}));
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.get('/api/suno/download-status/:jobId', (req, res) => {
      res.json(sunoDownloader.getSunoDownloadStatus(req.params.jobId));
    });

    serverApp.get('/api/suno/download-file/:jobId', (req, res) => {
      const filePath = sunoDownloader.getSunoDownloadFilePath(req.params.jobId);
      if (!filePath) {
        return res.status(404).json({ success: false, error: 'File unduhan Suno tidak ditemukan atau belum selesai.' });
      }
      return res.download(filePath, path.basename(filePath));
    });

    serverApp.get('/api/suno/stream-remote', (req, res) => {
      return sunoDownloader.handleStreamRemote(req, res);
    });

    serverApp.get('/api/suno/stream-local', (req, res) => {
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

    // Audio Cutter (Split long audio tracks by timestamps / silence / fixed duration)
    serverApp.post('/api/audio-cut/probe', (req, res) => {
      try {
        res.json(audioCutter.probeAudioInfo(req.body?.filePath || ''));
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/audio-cut/detect-silence', async (req, res) => {
      try {
        res.json(await audioCutter.detectAudioSilences(req.body || {}));
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/audio-cut/yt-timestamps', async (req, res) => {
      try {
        const vault = ffmpegRunner.getActiveVaultKeys();
        const videoId = typeof req.body?.videoId === 'string' ? req.body.videoId : '';
        const cookie = (typeof req.body?.youtubeCookie === 'string' && req.body.youtubeCookie) || vault?.youtubeCookie || '';
        res.json(await audioCutter.fetchYoutubeVideoTimestamps(videoId, cookie));
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.post('/api/audio-cut/start', (req, res) => {
      try {
        res.json(audioCutter.startAudioCutJob(req.body || {}));
      } catch (e) {
        res.status(500).json({ success: false, error: e.message });
      }
    });

    serverApp.get('/api/audio-cut/status/:jobId', (req, res) => {
      res.json(audioCutter.getAudioCutJobStatus(req.params.jobId));
    });

    serverApp.post('/api/audio-cut/cancel/:jobId', (req, res) => {
      res.json(audioCutter.cancelAudioCutJob(req.params.jobId));
    });

    serverApp.get('/api/audio-cut/stream-local', (req, res) => {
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
    serverApp.get('/api/overstem/engines', async (_req, res) => {
      try {
        const rawEngines = overstemService.detectOverstemEngines(ffmpegRunner);
        const { _demucsCmd: _dc, _ytDlpBin: _yb, ...engines } = rawEngines || {};
        const geminiConfigured = Boolean(await getEffectiveGeminiClient());
        return res.json({ success: true, engines, geminiConfigured });
      } catch (e) {
        return res.status(500).json({ success: false, error: e.message || 'Gagal mendeteksi engine Overstem.' });
      }
    });

    serverApp.post('/api/overstem/fetch-youtube', async (req, res) => {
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
      } catch (e) {
        return res.status(400).json({ success: false, error: e.message || 'Gagal mengambil audio dari YouTube.' });
      }
    });

    serverApp.post('/api/overstem/fetch-youtube-start', (req, res) => {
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
      } catch (e) {
        return res.status(400).json({ success: false, error: e.message || 'Gagal memulai proses ambil audio YouTube.' });
      }
    });

    serverApp.post('/api/overstem/separate', async (req, res) => {
      try {
        const localPath = typeof req.body?.localPath === 'string' ? req.body.localPath.trim() : '';
        const originalFilename = typeof req.body?.originalFilename === 'string' ? req.body.originalFilename.trim() : 'track.mp3';
        const result = await overstemService.separateStems({
          localPath,
          originalFilename,
          ffmpegRunner,
        });
        return res.json(result);
      } catch (e) {
        return res.status(400).json({ success: false, error: e.message || 'Gagal memisahkan stem audio.' });
      }
    });

    serverApp.post('/api/overstem/separate-start', (req, res) => {
      try {
        const localPath = typeof req.body?.localPath === 'string' ? req.body.localPath.trim() : '';
        const originalFilename = typeof req.body?.originalFilename === 'string' ? req.body.originalFilename.trim() : 'track.mp3';
        const result = overstemService.startSeparateStemsJob({
          localPath,
          originalFilename,
          ffmpegRunner,
        });
        return res.json(result);
      } catch (e) {
        return res.status(400).json({ success: false, error: e.message || 'Gagal memulai pemisahan 4 stem.' });
      }
    });

    serverApp.post('/api/overstem/rvc-convert', (req, res) => {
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
      } catch (e) {
        return res.status(400).json({ success: false, error: e.message || 'Gagal mengonversi vokal ke instrumen.' });
      }
    });

    serverApp.post('/api/overstem/lyrics/transcribe', async (req, res) => {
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

        const rotated = await apiKeyPool.runWithKeyRotation('gemini', keyPool, async (apiKey) => {
          try {
            const geminiClient = await createGeminiClientForKey(apiKey);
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
          } catch (err) {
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
      } catch (e) {
        return res.status(500).json({
          success: false,
          error: formatGeminiFriendlyError(e, 'Gagal mengekstrak lirik dari MP3 via Gemini.'),
        });
      } finally {
        cleanup();
      }
    });

    serverApp.post('/api/overstem/lyrics/generate', async (req, res) => {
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

        const rotated = await apiKeyPool.runWithKeyRotation('gemini', keyPool, async (apiKey) => {
          try {
            const geminiClient = await createGeminiClientForKey(apiKey);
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
          } catch (err) {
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
      } catch (e) {
        return res.status(500).json({
          success: false,
          error: formatGeminiFriendlyError(e, 'Gagal membuat lirik via Gemini.'),
        });
      }
    });

    serverApp.post('/api/overstem/mix-export', (req, res) => {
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
      } catch (e) {
        return res.status(400).json({ success: false, error: e.message || 'Gagal mencampur dan mengekspor MP3 320k.' });
      }
    });

    serverApp.post('/api/overstem/audio-studio/process', async (req, res) => {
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
      } catch (e) {
        return res.status(400).json({ success: false, error: e.message || 'Gagal memproses Audio Studio Anti-Fingerprint.' });
      }
    });

    serverApp.post('/api/overstem/audio-studio/start', (req, res) => {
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
      } catch (e) {
        return res.status(400).json({ success: false, error: e.message || 'Gagal memulai proses Audio Studio Anti-Fingerprint.' });
      }
    });

    serverApp.get('/api/overstem/job-status/:jobId', (req, res) => {
      const status = overstemService.getOverstemJobStatus(req.params.jobId);
      if (!status.success) {
        return res.status(404).json(status);
      }
      return res.json(status);
    });

    serverApp.post('/api/overstem/job-cancel/:jobId', (req, res) => {
      const result = overstemService.cancelOverstemJob(req.params.jobId);
      return res.json(result);
    });

    // SPA fallback
    serverApp.get('*', (req, res) => {
      const indexPath = path.join(distPath, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.send('Loopizz Pro UI loaded.');
      }
    });

    serverInstance = serverApp.listen(PORT, '127.0.0.1', () => {
      const addr = serverInstance.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : Number(PORT) || 3000;
      ffmpegRunner.setLocalServerPort(actualPort);
      console.log(`Loopizz Pro internal server running on http://127.0.0.1:${actualPort}`);
      if (onReady) onReady();
    });

    serverInstance.on('error', (err) => {
      console.warn('Port 3000 busy or server error, falling back to direct file loading:', err.message);
      if (onReady) onReady();
    });
  } catch (err) {
    console.error('Failed to start embedded server:', err);
    if (onReady) onReady();
  }
}

function resolveAppIconPath() {
  const candidates =
    process.platform === 'darwin'
      ? [
          path.join(__dirname, 'public', 'assets', 'aistudio', 'app-icon.icns'),
          path.join(__dirname, 'dist', 'assets', 'aistudio', 'app-icon.icns'),
          path.join(__dirname, 'public', 'assets', 'aistudio', 'Logo__L__Biru_dengan_Ikon_Loop_Video_61ce2235.png'),
          path.join(__dirname, 'dist', 'assets', 'aistudio', 'Logo__L__Biru_dengan_Ikon_Loop_Video_61ce2235.png'),
          path.join(__dirname, 'dist', 'assets', 'aistudio', 'app-icon-256.png'),
          path.join(__dirname, 'public', 'assets', 'aistudio', 'app-icon-256.png'),
        ]
      : [
          path.join(__dirname, 'dist', 'assets', 'aistudio', 'app-icon.ico'),
          path.join(__dirname, 'public', 'assets', 'aistudio', 'app-icon.ico'),
          path.join(__dirname, 'dist', 'assets', 'aistudio', 'app-icon-256.png'),
          path.join(__dirname, 'public', 'assets', 'aistudio', 'Logo__L__Biru_dengan_Ikon_Loop_Video_61ce2235.png'),
        ];
  return candidates.find((p) => fs.existsSync(p));
}

function setupMacApplicationMenu() {
  if (process.platform !== 'darwin' || !Menu) return;
  try {
    const template = [
      {
        label: app.name || 'Loopizz Pro',
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
    ];
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  } catch {}
}

function createWindow() {
  const appIcon = resolveAppIconPath();
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 700,
    title: 'Loopizz Pro - Looping Video & Rich Metadata Studio',
    ...(appIcon ? { icon: appIcon } : {}),
    backgroundColor: '#0a0a0a',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  // Load internal server first, fallback to dist/index.html if connection fails
  const localUrl = `http://127.0.0.1:${PORT}`;
  mainWindow.loadURL(localUrl).catch(() => {
    const indexPath = path.join(__dirname, 'dist', 'index.html');
    if (fs.existsSync(indexPath)) {
      mainWindow.loadFile(indexPath);
    }
  });

  mainWindow.webContents.on('did-fail-load', () => {
    const indexPath = path.join(__dirname, 'dist', 'index.html');
    if (fs.existsSync(indexPath)) {
      mainWindow.loadFile(indexPath);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (serverInstance && process.platform !== 'darwin') {
      try {
        serverInstance.close();
      } catch {}
      serverInstance = null;
    }
  });
}

app.whenReady().then(() => {
  if (process.platform === 'win32' && typeof app.setAppUserModelId === 'function') {
    app.setAppUserModelId('com.loopizz.pro');
  }
  if (process.platform === 'darwin') {
    setupMacApplicationMenu();
    const dockIcon = resolveAppIconPath();
    if (dockIcon && app.dock && typeof app.dock.setIcon === 'function' && !dockIcon.endsWith('.icns')) {
      try {
        app.dock.setIcon(dockIcon);
      } catch {}
    }
  }
  ipcMain.handle('loopizz:save-file-dialog', async (_event, payload) => {
    try {
      const targetWin = BrowserWindow.getFocusedWindow() || mainWindow;
      return await ffmpegRunner.openSaveFileDialog(
        targetWin,
        dialog,
        typeof payload?.currentFolder === 'string' ? payload.currentFolder : '',
        typeof payload?.currentFilename === 'string' ? payload.currentFilename : '',
        typeof payload?.containerFormat === 'string' ? payload.containerFormat : 'mp4'
      );
    } catch (e) {
      return { success: false, canceled: false, error: e.message };
    }
  });

  ipcMain.handle('loopizz:select-folder-dialog', async (_event, payload) => {
    try {
      const targetWin = BrowserWindow.getFocusedWindow() || mainWindow;
      return await ffmpegRunner.openSelectFolderDialog(
        targetWin,
        dialog,
        typeof payload?.currentFolder === 'string' ? payload.currentFolder : '',
        typeof payload?.purpose === 'string' ? payload.purpose : 'video'
      );
    } catch (e) {
      return { success: false, canceled: false, error: e.message };
    }
  });

  ipcMain.handle('loopizz:suno-save-dialog', async (_event, payload) => {
    try {
      const targetWin = BrowserWindow.getFocusedWindow() || mainWindow;
      return await sunoDownloader.openSunoSaveDialog(targetWin, dialog, {
        title: typeof payload?.title === 'string' ? payload.title : 'Suno Song',
        extension: typeof payload?.extension === 'string' ? payload.extension : 'mp3',
        initialFolder: typeof payload?.initialFolder === 'string' ? payload.initialFolder : '',
      });
    } catch (e) {
      return { success: false, canceled: false, error: e.message };
    }
  });

  ipcMain.handle('loopizz:open-folder', async (_event, payload) => {
    try {
      return await ffmpegRunner.openOutputFolder(
        typeof payload?.folderPath === 'string' ? payload.folderPath : '',
        shell,
        typeof payload?.filePath === 'string' ? payload.filePath : ''
      );
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  startEmbeddedServer(() => {
    createWindow();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  if (serverInstance) {
    try {
      serverInstance.close();
    } catch {}
    serverInstance = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    if (serverInstance) {
      try {
        serverInstance.close();
      } catch {}
      serverInstance = null;
    }
    app.quit();
  }
});
