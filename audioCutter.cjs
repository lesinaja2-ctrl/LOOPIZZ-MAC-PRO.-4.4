const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const ffmpegRunner = require('./ffmpegRunner.cjs');

const cutJobs = new Map();

function sanitizeTrackName(name, fallback = 'Track') {
  const cleaned = String(name || fallback)
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 85);
  return cleaned || fallback;
}

function resolveUniqueFilePath(folder, baseName, ext) {
  const cleanExt = String(ext || 'mp3').replace(/^\./, '').toLowerCase();
  let candidate = path.join(folder, `${baseName}.${cleanExt}`);
  let idx = 2;
  while (fs.existsSync(candidate) && idx < 500) {
    candidate = path.join(folder, `${baseName}_${idx}.${cleanExt}`);
    idx++;
  }
  return candidate;
}

function formatClockTime(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function probeAudioInfo(filePath) {
  const resolved = path.resolve(String(filePath || ''));
  if (!resolved || !fs.existsSync(resolved)) {
    return { success: false, error: 'File audio tidak ditemukan di disk lokal.' };
  }
  const ffprobeBin = ffmpegRunner.resolveFfprobeBinary();
  const stat = fs.statSync(resolved);
  let durationSec = 0;
  let audioCodec = '';
  let sampleRate = 44100;
  let channels = 2;

  if (ffprobeBin) {
    try {
      const out = execFileSync(
        ffprobeBin,
        ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', resolved],
        { encoding: 'utf8', windowsHide: true, timeout: 10000 }
      );
      const parsed = JSON.parse(out || '{}');
      durationSec = parseFloat(parsed?.format?.duration || '0') || 0;
      const aStream = Array.isArray(parsed?.streams)
        ? parsed.streams.find((s) => s.codec_type === 'audio')
        : null;
      if (aStream) {
        audioCodec = String(aStream.codec_name || '').toLowerCase();
        sampleRate = parseInt(aStream.sample_rate || '44100', 10) || 44100;
        channels = parseInt(aStream.channels || '2', 10) || 2;
        if (!durationSec && aStream.duration) {
          durationSec = parseFloat(aStream.duration) || 0;
        }
      }
    } catch {}
  }

  return {
    success: true,
    filePath: resolved,
    folderPath: path.dirname(resolved),
    filename: path.basename(resolved),
    ext: path.extname(resolved).replace(/^\./, '').toLowerCase(),
    sizeBytes: stat.size,
    durationSec,
    audioCodec,
    sampleRate,
    channels,
  };
}

function detectAudioSilences({
  filePath,
  noiseDb = -36,
  minSilenceSec = 1.1,
  minTrackSec = 35,
} = {}) {
  const info = probeAudioInfo(filePath);
  if (!info.success) return Promise.resolve(info);
  const ffmpegBin = ffmpegRunner.resolveFfmpegBinary();
  if (!ffmpegBin) {
    return Promise.resolve({ success: false, error: 'Binary FFmpeg belum ditemukan di sistem.' });
  }

  const clampedDb = Math.max(-65, Math.min(-15, Number(noiseDb) || -36));
  const clampedSil = Math.max(0.4, Math.min(8, Number(minSilenceSec) || 1.1));
  const clampedMinTrack = Math.max(3, Math.min(1800, Number(minTrackSec) || 35));
  const totalDur = Math.max(1, info.durationSec || 0);

  return new Promise((resolve) => {
    const proc = spawn(
      ffmpegBin,
      [
        '-hide_banner',
        '-nostats',
        '-i',
        info.filePath,
        '-af',
        `silencedetect=noise=${clampedDb}dB:d=${clampedSil}`,
        '-vn',
        '-f',
        'null',
        '-',
      ],
      { windowsHide: true }
    );

    let stderrText = '';
    proc.stderr.on('data', (chunk) => {
      stderrText += chunk.toString();
    });

    proc.on('error', (err) => {
      resolve({ success: false, error: err.message });
    });

    proc.on('close', (code) => {
      if (code !== 0 && !stderrText) {
        return resolve({ success: false, error: `Gagal menganalisa jeda audio (kode ${code}).` });
      }

      const midpoints = [];
      const lines = stderrText.split(/[\r\n]+/);
      let pendingStart = null;

      for (const line of lines) {
        const sMatch = line.match(/silence_start:\s*([\d.]+)/);
        if (sMatch) {
          pendingStart = parseFloat(sMatch[1]);
          continue;
        }
        const eMatch = line.match(/silence_end:\s*([\d.]+)/);
        if (eMatch) {
          const endVal = parseFloat(eMatch[1]);
          const startVal = pendingStart !== null ? pendingStart : endVal;
          const mid = (startVal + endVal) / 2;
          if (mid > 3 && (!totalDur || mid < totalDur - 3)) {
            midpoints.push(Number(mid.toFixed(2)));
          }
          pendingStart = null;
        }
      }

      // Build segments enforcing minTrackSec and merging too-short tail fragments
      const splitPoints = [0];
      for (const pt of midpoints) {
        const prev = splitPoints[splitPoints.length - 1];
        if (pt - prev >= clampedMinTrack) {
          if (!totalDur || totalDur - pt >= Math.min(15, clampedMinTrack * 0.5)) {
            splitPoints.push(pt);
          }
        }
      }
      if (totalDur > 0) {
        splitPoints.push(Number(totalDur.toFixed(2)));
      }

      const segments = [];
      for (let i = 0; i < splitPoints.length - 1; i++) {
        const sSec = splitPoints[i];
        const eSec = splitPoints[i + 1];
        if (eSec - sSec < 2) continue;
        segments.push({
          id: `seg_sil_${i + 1}`,
          index: segments.length + 1,
          title: `Lagu ${String(segments.length + 1).padStart(2, '0')}`,
          startSec: Number(sSec.toFixed(2)),
          endSec: Number(eSec.toFixed(2)),
        });
      }

      if (segments.length === 0 && totalDur > 0) {
        segments.push({
          id: 'seg_sil_1',
          index: 1,
          title: 'Lagu 01',
          startSec: 0,
          endSec: Number(totalDur.toFixed(2)),
        });
      }

      resolve({
        success: true,
        durationSec: totalDur,
        detectedGapCount: midpoints.length,
        segments,
      });
    });
  });
}

function parseTimestampTokenToSec(token) {
  const parts = String(token || '').trim().split(':').map((n) => parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function parseTimestampsText(rawText, totalDurationSec = 0) {
  const lines = String(rawText || '').split(/\r?\n/);
  const parsedRows = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Range pattern: "00:00 - 03:24 Judul" or "Judul 00:00 - 03:24"
    const rangeMatch = line.match(/(\d{1,2}:\d{2}(?::\d{2})?)\s*[-–~to]+\s*(\d{1,2}:\d{2}(?::\d{2})?)/i);
    if (rangeMatch) {
      const sSec = parseTimestampTokenToSec(rangeMatch[1]);
      const eSec = parseTimestampTokenToSec(rangeMatch[2]);
      if (sSec !== null && eSec !== null && eSec > sSec) {
        let title = line
          .replace(rangeMatch[0], '')
          .replace(/^[\s\d.)\-–[\]()•]+/, '')
          .replace(/[\s\-–[\]()]+$/, '')
          .trim();
        if (!title) title = `Lagu ${String(parsedRows.length + 1).padStart(2, '0')}`;
        parsedRows.push({ startSec: sSec, endSec: eSec, title });
        continue;
      }
    }

    // Single timestamp anywhere on line: "00:00 Judul", "01. 03:24 - Judul", "Judul (03:24)"
    const singleMatch = line.match(/\b(\d{1,2}:\d{2}(?::\d{2})?)\b/);
    if (singleMatch) {
      const sSec = parseTimestampTokenToSec(singleMatch[1]);
      if (sSec !== null) {
        let title = line
          .replace(singleMatch[0], '')
          .replace(/^[\s\d.)\-–[\]()•:]+/, '')
          .replace(/[\s\-–[\]():]+$/, '')
          .trim();
        if (!title) title = `Lagu ${String(parsedRows.length + 1).padStart(2, '0')}`;
        parsedRows.push({ startSec: sSec, endSec: null, title });
      }
    }
  }

  parsedRows.sort((a, b) => a.startSec - b.startSec);

  const segments = parsedRows.map((row, idx) => {
    const nextStart = idx < parsedRows.length - 1 ? parsedRows[idx + 1].startSec : null;
    const endSec =
      row.endSec !== null
        ? row.endSec
        : nextStart !== null && nextStart > row.startSec
        ? nextStart
        : totalDurationSec > row.startSec
        ? Number(totalDurationSec.toFixed(2))
        : row.startSec + 180;
    return {
      id: `seg_txt_${idx + 1}`,
      index: idx + 1,
      title: row.title,
      startSec: Number(row.startSec.toFixed(2)),
      endSec: Number(Math.max(row.startSec + 1, endSec).toFixed(2)),
    };
  });

  return segments;
}

async function fetchYoutubeVideoTimestamps(videoId, youtubeCookie = '') {
  const cleanId = String(videoId || '').trim();
  if (!cleanId) {
    return { success: false, error: 'Video ID YouTube tidak tersedia.', segments: [] };
  }
  try {
    const headers = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
    };
    if (youtubeCookie && youtubeCookie.trim()) {
      headers.Cookie = youtubeCookie.trim();
    }
    const resp = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(cleanId)}`, {
      headers,
      signal: AbortSignal.timeout(12000),
    });
    const html = await resp.text();

    let descriptionText = '';
    const playerMatch = html.match(/ytInitialPlayerResponse\s*=\s*(\{.+?\});/s);
    let durationSec = 0;
    if (playerMatch) {
      try {
        const playerJson = JSON.parse(playerMatch[1]);
        descriptionText = String(playerJson?.videoDetails?.shortDescription || '');
        durationSec = parseInt(playerJson?.videoDetails?.lengthSeconds || '0', 10) || 0;
      } catch {}
    }

    const segments = parseTimestampsText(descriptionText, durationSec);
    if (segments.length >= 2) {
      return {
        success: true,
        source: 'youtube_description',
        rawText: segments.map((s) => `${formatClockTime(s.startSec)} ${s.title}`).join('\n'),
        segments,
      };
    }

    // Fallback: inspect chapter markers in ytInitialData
    const dataMatch = html.match(/ytInitialData\s*=\s*(\{.+?\});/s);
    if (dataMatch) {
      try {
        const chapters = [];
        const walk = (node) => {
          if (!node || typeof node !== 'object') return;
          if (node.chapterRenderer) {
            const c = node.chapterRenderer;
            const title = c.title?.simpleText || c.title?.runs?.map((r) => r.text).join('') || '';
            const startMs = parseInt(c.timeRangeStartMillis || '0', 10);
            if (title && !Number.isNaN(startMs)) {
              chapters.push({ title: title.trim(), startSec: Number((startMs / 1000).toFixed(2)) });
            }
          }
          if (Array.isArray(node)) {
            for (const item of node) walk(item);
          } else {
            for (const key of Object.keys(node)) walk(node[key]);
          }
        };
        walk(JSON.parse(dataMatch[1]));
        if (chapters.length >= 2) {
          chapters.sort((a, b) => a.startSec - b.startSec);
          const chSegments = chapters.map((ch, idx) => ({
            id: `seg_yt_${idx + 1}`,
            index: idx + 1,
            title: ch.title,
            startSec: ch.startSec,
            endSec:
              idx < chapters.length - 1
                ? chapters[idx + 1].startSec
                : durationSec > ch.startSec
                ? durationSec
                : ch.startSec + 180,
          }));
          return {
            success: true,
            source: 'youtube_chapters',
            rawText: chSegments.map((s) => `${formatClockTime(s.startSec)} ${s.title}`).join('\n'),
            segments: chSegments,
          };
        }
      } catch {}
    }

    return {
      success: false,
      error: 'Video YouTube ini tidak mencantumkan timestamp lagu di deskripsi/chapter. Anda bisa gunakan Deteksi Jeda Otomatis atau Potong per Durasi Tetap.',
      segments: [],
    };
  } catch (err) {
    return {
      success: false,
      error: err?.message || 'Gagal mengambil timestamp dari YouTube.',
      segments: [],
    };
  }
}

function runFfmpegCutSegment(ffmpegBin, args) {
  return new Promise((resolve) => {
    const proc = spawn(ffmpegBin, args, { windowsHide: true });
    let errText = '';
    proc.stderr.on('data', (d) => {
      errText += d.toString();
    });
    proc.on('error', (err) => resolve({ ok: false, error: err.message }));
    proc.on('close', (code) => {
      if (code === 0) resolve({ ok: true });
      else resolve({ ok: false, error: errText.slice(-300) || `Exit code ${code}` });
    });
  });
}

function startAudioCutJob({
  filePath,
  outputFolder = '',
  baseTitle = '',
  segments = [],
  targetFormat = 'same',
  parentMeta = {},
} = {}) {
  const info = probeAudioInfo(filePath);
  if (!info.success) {
    return { success: false, error: info.error };
  }
  const ffmpegBin = ffmpegRunner.resolveFfmpegBinary();
  if (!ffmpegBin) {
    return { success: false, error: 'Binary FFmpeg belum terdeteksi di PC ini.' };
  }
  if (!Array.isArray(segments) || segments.length === 0) {
    return { success: false, error: 'Daftar segmen timestamp untuk dipotong masih kosong.' };
  }

  const validSegments = segments
    .map((seg, idx) => ({
      title: sanitizeTrackName(seg?.title || `Lagu ${String(idx + 1).padStart(2, '0')}`, `Lagu ${idx + 1}`),
      startSec: Math.max(0, Number(seg?.startSec || 0)),
      endSec: Math.max(0, Number(seg?.endSec || 0)),
    }))
    .filter((seg) => seg.endSec > seg.startSec + 0.4);

  if (validSegments.length === 0) {
    return { success: false, error: 'Tidak ada segmen waktu yang valid (durasi minimal > 0.5 detik).' };
  }

  const targetFolder = path.resolve(outputFolder && String(outputFolder).trim() ? String(outputFolder).trim() : info.folderPath);
  if (!fs.existsSync(targetFolder)) {
    fs.mkdirSync(targetFolder, { recursive: true });
  }

  const copyableExts = new Set(['mp3', 'm4a', 'wav', 'aac', 'flac', 'ogg']);
  let outExt = 'mp3';
  if (targetFormat === 'mp3' || targetFormat === 'm4a' || targetFormat === 'wav') {
    outExt = targetFormat;
  } else if (copyableExts.has(info.ext)) {
    outExt = info.ext;
  }

  const jobId = `cut_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const job = {
    jobId,
    status: 'cutting',
    progress: 2,
    totalCount: validSegments.length,
    completedCount: 0,
    currentTrackTitle: validSegments[0].title,
    outputFolder: targetFolder,
    outputs: [],
    error: null,
    canceled: false,
  };
  cutJobs.set(jobId, job);

  (async () => {
    try {
      for (let i = 0; i < validSegments.length; i++) {
        if (job.canceled) {
          job.status = 'canceled';
          return;
        }
        const seg = validSegments[i];
        job.currentTrackTitle = seg.title;
        const prefix = String(i + 1).padStart(2, '0');
        const safeFileBase = sanitizeTrackName(`${prefix} - ${seg.title}`, `Lagu_${prefix}`);
        const outPath = resolveUniqueFilePath(targetFolder, safeFileBase, outExt);
        const segDur = Math.max(0.5, Number((seg.endSec - seg.startSec).toFixed(3)));

        const canTryStreamCopy =
          outExt === info.ext &&
          copyableExts.has(info.ext) &&
          !(info.ext === 'wav' && seg.startSec > 0 && info.sizeBytes > 300 * 1024 * 1024);

        let cutRes = { ok: false, error: '' };
        if (canTryStreamCopy) {
          const copyArgs = [
            '-y',
            '-hide_banner',
            '-loglevel',
            'error',
            '-ss',
            String(seg.startSec.toFixed(3)),
            '-i',
            info.filePath,
            '-t',
            String(segDur),
            '-vn',
            '-map',
            '0:a:0',
            '-c:a',
            'copy',
            '-avoid_negative_ts',
            'make_zero',
            outPath,
          ];
          cutRes = await runFfmpegCutSegment(ffmpegBin, copyArgs);
          if (cutRes.ok && (!fs.existsSync(outPath) || fs.statSync(outPath).size < 512)) {
            cutRes = { ok: false, error: 'Output stream copy kosong' };
          }
        }

        if (!cutRes.ok) {
          const encodeArgs = [
            '-y',
            '-hide_banner',
            '-loglevel',
            'error',
            '-ss',
            String(seg.startSec.toFixed(3)),
            '-i',
            info.filePath,
            '-t',
            String(segDur),
            '-vn',
            '-map',
            '0:a:0',
          ];
          if (outExt === 'wav') {
            encodeArgs.push('-c:a', 'pcm_s16le', '-ar', '44100', '-ac', '2');
          } else if (outExt === 'm4a' || outExt === 'aac') {
            encodeArgs.push('-c:a', 'aac', '-b:a', '256k', '-ar', '44100', '-ac', '2');
          } else if (outExt === 'flac') {
            encodeArgs.push('-c:a', 'flac');
          } else if (outExt === 'ogg') {
            encodeArgs.push('-c:a', 'libvorbis', '-q:a', '6');
          } else {
            encodeArgs.push('-c:a', 'libmp3lame', '-b:a', '320k', '-ar', '44100', '-ac', '2');
          }
          encodeArgs.push(outPath);
          cutRes = await runFfmpegCutSegment(ffmpegBin, encodeArgs);
        }

        if (!cutRes.ok || !fs.existsSync(outPath)) {
          throw new Error(`Gagal memotong "${seg.title}": ${cutRes.error || 'output tidak terbentuk'}`);
        }

        const outInfo = probeAudioInfo(outPath);
        const stat = fs.statSync(outPath);
        job.outputs.push({
          id: `cut_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          source: 'cut',
          title: seg.title,
          parentTitle: baseTitle || info.filename,
          author: parentMeta?.author || parentMeta?.channelTitle || 'Audio Cut',
          thumbnail: parentMeta?.thumbnail || '',
          format: outExt,
          filename: path.basename(outPath),
          outputPath: outPath,
          outputFolder: targetFolder,
          fileSizeBytes: stat.size,
          durationSec: Math.round(outInfo?.durationSec || segDur),
          startSec: seg.startSec,
          endSec: seg.endSec,
          downloadedAt: new Date().toISOString(),
        });

        job.completedCount = i + 1;
        job.progress = Math.min(99, Math.round(((i + 1) / validSegments.length) * 98));
      }

      job.status = 'completed';
      job.progress = 100;
    } catch (err) {
      job.status = 'error';
      job.error = err?.message || 'Gagal memproses pemotongan audio.';
    }
  })();

  return {
    success: true,
    jobId,
    job: {
      jobId,
      status: job.status,
      progress: job.progress,
      totalCount: job.totalCount,
      completedCount: job.completedCount,
      outputFolder: targetFolder,
    },
  };
}

function getAudioCutJobStatus(jobId) {
  const job = cutJobs.get(jobId);
  if (!job) {
    return { success: false, error: 'Job cut audio tidak ditemukan.' };
  }
  return { success: true, job };
}

function cancelAudioCutJob(jobId) {
  const job = cutJobs.get(jobId);
  if (!job) return { success: false };
  job.canceled = true;
  return { success: true };
}

module.exports = {
  probeAudioInfo,
  detectAudioSilences,
  fetchYoutubeVideoTimestamps,
  startAudioCutJob,
  getAudioCutJobStatus,
  cancelAudioCutJob,
};
