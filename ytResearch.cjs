const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const apiKeyPool = require('./apiKeyPool.cjs');

let YtdlClass = null;
let YtdlClient = null;
try {
  ({ Ytdl: YtdlClass, Client: YtdlClient } = require('@distube/ytdl-core'));
} catch (_) {
  YtdlClass = null;
  YtdlClient = null;
}

const downloadJobs = new Map();

const ANON_YT_COOKIE = 'SOCS=CAI; PREF=hl=id&gl=ID&tz=Asia.Jakarta';

const DESKTOP_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
  Cookie: ANON_YT_COOKIE,
};

function getRegionLanguage(gl) {
  const map = {
    ID: 'id',
    MY: 'ms',
    JP: 'ja',
    KR: 'ko',
    TH: 'th',
    VN: 'vi',
    SA: 'ar',
    AE: 'ar',
    DE: 'de',
    FR: 'fr',
    ES: 'es',
    IT: 'it',
    TR: 'tr',
    RU: 'ru',
    TW: 'zh-TW',
    IN: 'hi',
    BR: 'pt',
    NL: 'nl',
  };
  return map[String(gl || '').toUpperCase()] || 'en';
}

function buildRegionHeaders(gl = 'ID', hl = 'id') {
  const safeGl = String(gl || 'ID').toUpperCase();
  const safeHl = String(hl || 'id');
  const acceptLang =
    safeHl === 'id'
      ? 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7'
      : `${safeHl};q=0.95,en-US;q=0.8,en;q=0.7`;
  return {
    'User-Agent': DESKTOP_HEADERS['User-Agent'],
    'Accept-Language': acceptLang,
    Cookie: `SOCS=CAI; PREF=hl=${safeHl}&gl=${safeGl}&tz=Asia.Jakarta`,
    Origin: 'https://www.youtube.com',
    Referer: 'https://www.youtube.com/',
    'Cache-Control': 'no-cache',
    Pragma: 'no-cache',
  };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Compatibility shim for YouTube player JS updates (e.g. b485e332) where Closure's
// top-level assignments invoke addOnDisposeCallback/dispose inside ytdl-core's isolated VM.
function createPatchedYtdlFetch() {
  return async (input, init) => {
    const resp = await fetch(input, init);
    const urlStr = typeof input === 'string' ? input : (input && input.url) || '';
    if (urlStr.includes('/s/player/') && urlStr.includes('/base.js') && resp.ok) {
      const txt = await resp.text();
      const compatStub =
        'var __lpz_yt_compat=(' +
        'Object.defineProperty(Object.prototype,"addOnDisposeCallback",{value:function(){},writable:true,configurable:true}),' +
        'Object.defineProperty(Object.prototype,"dispose",{value:function(){},writable:true,configurable:true}),' +
        '0);';
      const patched = txt.replace(
        /(function\s*\([^)]*\)\s*\{\s*(?:var\s+window\s*=\s*this\s*;)?)/,
        '$1' + compatStub
      );
      return new Response(patched, {
        status: resp.status,
        statusText: resp.statusText,
        headers: resp.headers,
      });
    }
    return resp;
  };
}

const ytdlInstanceCache = new Map();
const YTDL_CACHE_TTL_MS = 20 * 60 * 1000;

function createYtdlInstance(youtubeCookie = '') {
  if (!YtdlClass) return null;
  const cleanCookie = String(youtubeCookie || '').trim();
  const hasSessionAuthCookie =
    cleanCookie.length > 0 && (cleanCookie.includes('SAPISID=') || cleanCookie.includes('__Secure-3PAPISID='));
  const cacheKey = hasSessionAuthCookie ? `auth:${cleanCookie}` : 'public';

  const cached = ytdlInstanceCache.get(cacheKey);
  if (cached && Date.now() - cached.createdAt < YTDL_CACHE_TTL_MS) {
    return cached.instance;
  }

  const patchedFetch = createPatchedYtdlFetch();
  let instance;

  if (hasSessionAuthCookie) {
    instance = new YtdlClass({ cookie: cleanCookie, fetch: patchedFetch });
  } else {
    // Cookie-less mode (normal Desktop PC .exe): VisionOS first (needsPlayer=false, no base.js VM overhead),
    // then WebEmbedded, Tv, Mweb; avoid web_creator which explicitly requires login cookies.
    const safeClients = YtdlClient
      ? [YtdlClient.VisionOS, YtdlClient.WebEmbedded, YtdlClient.Tv, YtdlClient.Mweb].filter(Boolean)
      : undefined;

    instance = new YtdlClass({
      ...(safeClients && safeClients.length > 0 ? { clients: safeClients } : {}),
      fetch: patchedFetch,
    });
  }

  if (ytdlInstanceCache.size >= 4) {
    const oldestKey = ytdlInstanceCache.keys().next().value;
    if (oldestKey !== undefined) ytdlInstanceCache.delete(oldestKey);
  }
  ytdlInstanceCache.set(cacheKey, { instance, createdAt: Date.now() });
  return instance;
}

function sanitizeFilename(name) {
  return String(name || 'loopizz_youtube_media')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90) || 'loopizz_youtube_media';
}

function formatSeconds(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
}

function parseDurationTextToSec(text) {
  if (!text || typeof text !== 'string') return 0;
  const clean = text.trim();
  if (/live/i.test(clean)) return 0;
  const parts = clean.split(/[:.]/).map((p) => Number(p.replace(/[^\d]/g, '')));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

function parseIsoDurationToSec(iso) {
  if (!iso || typeof iso !== 'string') return 0;
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const s = Number(m[3] || 0);
  return h * 3600 + min * 60 + s;
}

function formatCompactNumber(num) {
  const n = Number(num || 0);
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

function parseViewTextToNumber(text) {
  if (!text) return 0;
  const clean = String(text).toLowerCase().replace(/,/g, '.');
  // Negative lookahead (?![a-z]) prevents matching 'm' from Indonesian word 'menonton'
  const m = clean.match(/([\d.]+)\s*(rb|ribu|k|jt|juta|m|b)?(?![a-z])/);
  if (!m) return 0;
  const val = parseFloat(m[1]);
  if (Number.isNaN(val)) return 0;
  const unit = m[2] || '';
  if (unit === 'rb' || unit === 'ribu' || unit === 'k') return Math.round(val * 1_000);
  if (unit === 'jt' || unit === 'juta' || unit === 'm') return Math.round(val * 1_000_000);
  if (unit === 'b') return Math.round(val * 1_000_000_000);
  const digitsOnly = Number(String(text).replace(/[^\d]/g, ''));
  return Number.isFinite(digitsOnly) && digitsOnly > val ? digitsOnly : Math.round(val);
}

// Balanced-brace JSON extractor for ytInitialData / ytInitialPlayerResponse
function extractJsonAfterMarker(html, marker) {
  const idx = html.indexOf(marker);
  if (idx === -1) return null;
  const start = html.indexOf('{', idx);
  if (start === -1) return null;

  const endScript = html.indexOf(';</script>', start);
  if (endScript !== -1 && endScript > start) {
    try {
      return JSON.parse(html.slice(start, endScript));
    } catch {
      // Fall through to balanced-brace scanner
    }
  }

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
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
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function extractYtCfgValue(html, key) {
  const m = html.match(new RegExp(`"${key}"\\s*:\\s*"([^"]+)"`));
  return m ? m[1] : null;
}

// Encode YouTube Search Filter protobuf -> base64 `sp` param
function encodeVarint(num) {
  const bytes = [];
  let n = num >>> 0;
  while (n >= 0x80) {
    bytes.push((n & 0x7f) | 0x80);
    n >>>= 7;
  }
  bytes.push(n);
  return bytes;
}

function encodeFieldVarint(fieldNum, val) {
  return [...encodeVarint((fieldNum << 3) | 0), ...encodeVarint(val)];
}

function encodeFieldBytes(fieldNum, innerBytes) {
  return [...encodeVarint((fieldNum << 3) | 2), ...encodeVarint(innerBytes.length), ...innerBytes];
}

function buildYouTubeSearchSp({ order, duration, uploadTime, isLive, type }) {
  // type: 'video' | 'channel'
  if (type === 'channel') {
    // EgIQAg==
    return Buffer.from(encodeFieldBytes(2, encodeFieldVarint(2, 2))).toString('base64');
  }

  const root = [];
  // Field 1: Sort order (0=relevance, 1=rating, 2=upload_date, 3=view_count)
  const sortMap = { relevance: 0, rating: 1, date: 2, viewCount: 3 };
  const sortVal = sortMap[order] || 0;
  if (sortVal > 0) {
    root.push(...encodeFieldVarint(1, sortVal));
  }

  // Field 2: Filter message
  const filterMsg = [];
  const dateMap = { hour: 1, today: 2, week: 3, month: 4, year: 5 };
  if (uploadTime && dateMap[uploadTime]) {
    filterMsg.push(...encodeFieldVarint(1, dateMap[uploadTime]));
  }

  if (isLive) {
    // Native YouTube Live filter (EgJAAQ== when relevance + no uploadTime)
    // Omit type=1 & duration because active live broadcasts have no fixed duration
    filterMsg.push(...encodeFieldVarint(8, 1));
  } else {
    // Type = 1 (Video)
    filterMsg.push(...encodeFieldVarint(2, 1));
    // Duration: 1 = short (<4m), 2 = long (>20m), 3 = medium (4-20m)
    const durMap = { short: 1, long: 2, medium: 3 };
    if (duration && durMap[duration]) {
      filterMsg.push(...encodeFieldVarint(3, durMap[duration]));
    }
  }

  root.push(...encodeFieldBytes(2, filterMsg));
  return Buffer.from(root).toString('base64');
}

const CATEGORY_MAP = {
  all: { label: 'Semua Kategori', apiId: '', queryHint: '' },
  '10': { label: 'Musik & Audio', apiId: '10', queryHint: 'music' },
  lofi_ambient: { label: 'Lofi, Ambient & Relaksasi', apiId: '10', queryHint: 'lofi ambient relaxing music' },
  nature_sleep: { label: 'Suara Alam & Tidur', apiId: '10', queryHint: 'nature rain sleep sounds' },
  '20': { label: 'Gaming', apiId: '20', queryHint: 'gaming' },
  '24': { label: 'Entertainment & Hiburan', apiId: '24', queryHint: 'entertainment' },
  '27': { label: 'Edukasi & Pembelajaran', apiId: '27', queryHint: 'education tutorial' },
  '28': { label: 'Sains & Teknologi', apiId: '28', queryHint: 'science technology' },
  ai_coding: { label: 'AI, Coding & Pemrograman', apiId: '28', queryHint: 'programming coding ai tutorial' },
  review_gadget: { label: 'Review Gadget & Tech', apiId: '28', queryHint: 'review gadget smartphone laptop' },
  '26': { label: 'Tutorial, Gaya & How-To', apiId: '26', queryHint: 'howto tutorial tips' },
  '22': { label: 'Vlog & People', apiId: '22', queryHint: 'vlog daily life' },
  '1': { label: 'Film & Animasi', apiId: '1', queryHint: 'film animation cinema' },
  '25': { label: 'Berita & Politik', apiId: '25', queryHint: 'news update' },
  '23': { label: 'Komedi', apiId: '23', queryHint: 'comedy funny' },
  '17': { label: 'Olahraga', apiId: '17', queryHint: 'sports highlights' },
  '19': { label: 'Travel & Kuliner', apiId: '19', queryHint: 'travel street food' },
  '2': { label: 'Otomotif', apiId: '2', queryHint: 'automotive car review' },
  '15': { label: 'Hewan & Peliharaan', apiId: '15', queryHint: 'pets animals' },
  finance_biz: { label: 'Bisnis, Keuangan & Saham', apiId: '27', queryHint: 'bisnis keuangan investasi' },
  podcast_talk: { label: 'Podcast & Talkshow', apiId: '24', queryHint: 'podcast interview' },
  health_fit: { label: 'Kesehatan & Olahraga', apiId: '26', queryHint: 'kesehatan workout fitness' },
  kids_edu: { label: 'Anak & Keluarga', apiId: '1', queryHint: 'kids animation stories' },
  asmr_study: { label: 'ASMR & Study With Me', apiId: '24', queryHint: 'asmr study with me' },
  motivation: { label: 'Motivasi & Pengembangan Diri', apiId: '27', queryHint: 'self improvement motivation' },
};

function getPublishedAfterIso(uploadTime) {
  const now = Date.now();
  const offsets = {
    hour: 3600 * 1000,
    today: 24 * 3600 * 1000,
    week: 7 * 24 * 3600 * 1000,
    month: 30 * 24 * 3600 * 1000,
    year: 365 * 24 * 3600 * 1000,
  };
  if (!offsets[uploadTime]) return undefined;
  return new Date(now - offsets[uploadTime]).toISOString();
}

function getTextFromRuns(obj) {
  if (!obj) return '';
  if (typeof obj.simpleText === 'string') return obj.simpleText;
  if (Array.isArray(obj.runs)) return obj.runs.map((r) => r.text || '').join('');
  return '';
}

function normalizeVideoRenderer(vr) {
  if (!vr || !vr.videoId) return null;
  const title = getTextFromRuns(vr.title);
  const channelTitle = getTextFromRuns(vr.ownerText || vr.longBylineText || vr.shortBylineText);
  const channelBrowseId =
    vr.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ||
    vr.longBylineText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ||
    vr.shortBylineText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ||
    '';
  const channelCanonical =
    vr.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl ||
    vr.longBylineText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl ||
    '';
  const channelAvatar =
    vr.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer?.thumbnail?.thumbnails?.[0]?.url || '';
  const thumbnails = vr.thumbnail?.thumbnails || [];
  const thumbnail =
    thumbnails[thumbnails.length - 1]?.url || `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`;

  const durationText = getTextFromRuns(vr.lengthText);
  const badgeRenderers = Array.isArray(vr.badges)
    ? vr.badges.map((b) => b.metadataBadgeRenderer).filter(Boolean)
    : [];
  const badges = badgeRenderers.map((m) => m.label || '').filter(Boolean);
  const hasLiveBadge = badgeRenderers.some(
    (m) =>
      m.style === 'BADGE_STYLE_TYPE_LIVE_NOW' ||
      m.icon?.iconType === 'LIVE' ||
      /\b(live|langsung|sedang live|live now|en vivo|ao vivo|diretta|direct)\b/i.test(m.label || '')
  );

  const thumbnailOverlays = Array.isArray(vr.thumbnailOverlays) ? vr.thumbnailOverlays : [];
  const isLiveOverlay = thumbnailOverlays.some((o) => {
    const tsr = o.thumbnailOverlayTimeStatusRenderer;
    if (!tsr) return false;
    if (tsr.style === 'LIVE') return true;
    const overlayText = getTextFromRuns(tsr.text);
    return /^(live|langsung|sedang live|live now|en vivo|ao vivo|diretta|direct)$/i.test(overlayText.trim());
  });
  const isUpcomingOverlay = thumbnailOverlays.some(
    (o) => o.thumbnailOverlayTimeStatusRenderer?.style === 'UPCOMING'
  );

  const viewTextRaw = getTextFromRuns(vr.viewCountText || vr.shortViewCountText);
  const publishedText = getTextFromRuns(vr.publishedTimeText);
  const isUpcoming = Boolean(vr.upcomingEventData) || isUpcomingOverlay;
  const hasWatchingCount = /\b(watching|menonton|penonton)\b/i.test(viewTextRaw);

  const isLive =
    !isUpcoming &&
    (isLiveOverlay ||
      hasLiveBadge ||
      hasWatchingCount ||
      (!durationText && !publishedText));

  const descSnippet = Array.isArray(vr.detailedMetadataSnippets)
    ? getTextFromRuns(vr.detailedMetadataSnippets[0]?.snippetText)
    : getTextFromRuns(vr.descriptionSnippet);

  const viewCount = parseViewTextToNumber(viewTextRaw);

  return {
    videoId: vr.videoId,
    url: `https://www.youtube.com/watch?v=${vr.videoId}`,
    title: title || 'Tanpa Judul',
    descriptionSnippet: descSnippet || '',
    thumbnail,
    channelId: channelBrowseId,
    channelTitle: channelTitle || 'YouTube Creator',
    channelUrl: channelCanonical
      ? `https://www.youtube.com${channelCanonical}`
      : channelBrowseId
      ? `https://www.youtube.com/channel/${channelBrowseId}`
      : '',
    channelAvatar,
    publishedText: publishedText || (isLive ? 'Sedang Live' : ''),
    viewCountText: viewTextRaw || (isLive ? 'Live Stream' : '0 x ditonton'),
    viewCount,
    likeCount: 0,
    commentCount: 0,
    durationText: isLive ? 'LIVE' : durationText || '00:00',
    durationSec: isLive ? 0 : parseDurationTextToSec(durationText),
    isLive,
    concurrentViewersText: isLive ? viewTextRaw : '',
    badges,
    tags: [],
    source: 'youtube_realtime',
  };
}

function normalizeLockupViewModel(lm) {
  if (!lm || !lm.contentId) return null;
  if (lm.contentType && lm.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') return null;
  const videoId = String(lm.contentId).trim();
  if (!videoId || videoId.length < 8) return null;

  const meta = lm.metadata?.lockupMetadataViewModel || {};
  const title = meta.title?.content || '';
  const rows = meta.metadata?.contentMetadataViewModel?.metadataRows || [];

  let channelTitle = '';
  let viewTextRaw = '';
  let publishedText = '';
  for (let i = 0; i < rows.length; i++) {
    const parts = (rows[i]?.metadataParts || []).map((p) => p?.text?.content || '').filter(Boolean);
    if (i === 0 && parts.length > 0 && !channelTitle) {
      channelTitle = parts[0];
    } else {
      for (const part of parts) {
        if (/watching|menonton|views|ditonton/i.test(part) && !viewTextRaw) {
          viewTextRaw = part;
        } else if (!publishedText && !/watching|menonton|views|ditonton/i.test(part)) {
          publishedText = part;
        }
      }
    }
  }

  const thumbSources = lm.contentImage?.thumbnailViewModel?.image?.sources || [];
  const thumbnail =
    thumbSources[thumbSources.length - 1]?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  const overlays = lm.contentImage?.thumbnailViewModel?.overlays || [];
  let durationText = '';
  let isLiveOverlay = false;
  let isUpcomingOverlay = false;
  for (const ov of overlays) {
    const badge = ov?.thumbnailOverlayBadgeViewModel?.thumbnailBadges?.[0]?.thumbnailBadgeViewModel;
    if (!badge) continue;
    if (badge.badgeStyle === 'THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE' || /^(live|langsung|sedang live)$/i.test((badge.text || '').trim())) {
      isLiveOverlay = true;
    } else if (badge.badgeStyle === 'THUMBNAIL_OVERLAY_BADGE_STYLE_UPCOMING') {
      isUpcomingOverlay = true;
    } else if (badge.text && !durationText) {
      durationText = badge.text;
    }
  }

  const isLive =
    !isUpcomingOverlay &&
    (isLiveOverlay ||
      /\b(watching|menonton|penonton)\b/i.test(viewTextRaw) ||
      (!durationText && !publishedText));

  const browseId =
    meta.image?.decoratedAvatarViewModel?.rendererContext?.commandContext?.onTap?.innertubeCommand?.browseEndpoint?.browseId || '';
  const avatarSrcs = meta.image?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image?.sources || [];

  return {
    videoId,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    title: title || 'Tanpa Judul',
    descriptionSnippet: '',
    thumbnail,
    channelId: browseId,
    channelTitle: channelTitle || 'YouTube Creator',
    channelUrl: browseId ? `https://www.youtube.com/channel/${browseId}` : '',
    channelAvatar: avatarSrcs[avatarSrcs.length - 1]?.url || '',
    publishedText: publishedText || (isLive ? 'Sedang Live' : ''),
    viewCountText: viewTextRaw || (isLive ? 'Live Stream' : '0 x ditonton'),
    viewCount: parseViewTextToNumber(viewTextRaw),
    likeCount: 0,
    commentCount: 0,
    durationText: isLive ? 'LIVE' : durationText || '00:00',
    durationSec: isLive ? 0 : parseDurationTextToSec(durationText),
    isLive,
    concurrentViewersText: isLive ? viewTextRaw : '',
    badges: isLive ? ['LIVE'] : [],
    tags: [],
    source: 'youtube_realtime',
  };
}

function collectRenderersFromSearchData(data, targetType) {
  const items = [];
  let continuationToken = null;

  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const el of node) walk(el);
      return;
    }
    if (targetType === 'video') {
      const vr = node.videoRenderer || node.gridVideoRenderer || node.compactVideoRenderer;
      if (vr) {
        const normalized = normalizeVideoRenderer(vr);
        if (normalized) items.push(normalized);
        return;
      }
      if (node.lockupViewModel) {
        const normalized = normalizeLockupViewModel(node.lockupViewModel);
        if (normalized) items.push(normalized);
        return;
      }
    }
    if (targetType === 'channel' && node.channelRenderer) {
      const cr = node.channelRenderer;
      const cid = cr.channelId || '';
      const thumbs = cr.thumbnail?.thumbnails || [];
      let avatar = thumbs[thumbs.length - 1]?.url || '';
      if (avatar.startsWith('//')) avatar = `https:${avatar}`;
      const canonical = cr.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl || '';
      const handle = getTextFromRuns(cr.subscriberCountText).includes('@')
        ? getTextFromRuns(cr.subscriberCountText)
        : canonical.startsWith('/@')
        ? canonical.slice(1)
        : '';
      const subText = getTextFromRuns(cr.videoCountText).includes('subscriber') ||
        getTextFromRuns(cr.videoCountText).includes('jt') ||
        getTextFromRuns(cr.videoCountText).includes('rb') ||
        getTextFromRuns(cr.videoCountText).includes('K') ||
        getTextFromRuns(cr.videoCountText).includes('M')
        ? getTextFromRuns(cr.videoCountText)
        : getTextFromRuns(cr.subscriberCountText);

      items.push({
        channelId: cid,
        title: getTextFromRuns(cr.title) || 'YouTube Channel',
        handle: handle || '',
        url: canonical
          ? `https://www.youtube.com${canonical}`
          : cid
          ? `https://www.youtube.com/channel/${cid}`
          : '',
        avatar,
        description: getTextFromRuns(cr.descriptionSnippet),
        subscriberCountText: subText || 'N/A',
        subscriberCount: parseViewTextToNumber(subText),
        videoCountText: '',
        viewCountText: '',
        country: '',
        verified: Array.isArray(cr.ownerBadges) && cr.ownerBadges.length > 0,
      });
      return;
    }
    if (node.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token) {
      continuationToken = node.continuationItemRenderer.continuationEndpoint.continuationCommand.token;
      return;
    }
    for (const key of Object.keys(node)) {
      if (key === 'responseContext') continue;
      walk(node[key]);
    }
  };

  walk(data);
  return { items, continuationToken };
}

async function searchVideosViaDataApi(opts) {
  const { keyword, region, categoryId, duration, uploadTime, order, mode, maxResults, youtubeApiKey } = opts;
  const catMeta = CATEGORY_MAP[categoryId] || CATEGORY_MAP.all;
  const isWorldwide = !region || region === 'WORLDWIDE';

  let videoIds = [];

  // If Trending with empty keyword and no duration/uploadTime/live filter, try chart=mostPopular first
  if (
    mode !== 'live' &&
    !keyword.trim() &&
    duration === 'all' &&
    uploadTime === 'any' &&
    !isWorldwide
  ) {
    const params = new URLSearchParams({
      part: 'snippet,contentDetails,statistics',
      chart: 'mostPopular',
      maxResults: String(Math.min(50, maxResults)),
      regionCode: region,
      key: youtubeApiKey,
    });
    if (catMeta.apiId) params.set('videoCategoryId', catMeta.apiId);
    const resp = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params.toString()}`);
    const json = await resp.json();
    if (!resp.ok) {
      throw new Error(json?.error?.message || `YouTube API error ${resp.status}`);
    }
    return (json.items || []).map(mapApiVideoItem);
  }

  const rawKw = String(keyword || '').trim();
  const queryParts = [];
  if (rawKw) queryParts.push(rawKw);
  if (catMeta.queryHint && categoryId !== 'all' && !rawKw.toLowerCase().includes(catMeta.queryHint.split(/\s+/)[0].toLowerCase())) {
    queryParts.push(catMeta.queryHint);
  }
  const effectiveQuery = queryParts.join(' ').trim() || (mode === 'live' ? 'live' : '');

  const buildSearchParams = (includeCategory) => {
    const searchParams = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      maxResults: String(Math.min(50, maxResults)),
      q: effectiveQuery,
      order: order || 'relevance',
      key: youtubeApiKey,
    });
    if (!isWorldwide) searchParams.set('regionCode', region);
    if (includeCategory && catMeta.apiId && categoryId !== 'all') searchParams.set('videoCategoryId', catMeta.apiId);
    // Live broadcasts have no fixed duration; do not send videoDuration in live mode
    if (mode !== 'live' && duration && duration !== 'all') searchParams.set('videoDuration', duration);
    const pubAfter = mode === 'live' && uploadTime === 'any' ? undefined : getPublishedAfterIso(uploadTime);
    if (pubAfter && mode !== 'live') searchParams.set('publishedAfter', pubAfter);
    if (mode === 'live') searchParams.set('eventType', 'live');
    return searchParams;
  };

  let sResp = await fetchWithTimeout(`https://www.googleapis.com/youtube/v3/search?${buildSearchParams(true).toString()}`, {}, 15000);
  let sJson = await sResp.json();
  if ((!sResp.ok || !Array.isArray(sJson?.items) || sJson.items.length === 0) && mode === 'live' && catMeta.apiId && categoryId !== 'all') {
    sResp = await fetchWithTimeout(`https://www.googleapis.com/youtube/v3/search?${buildSearchParams(false).toString()}`, {}, 15000);
    sJson = await sResp.json();
  }
  if (!sResp.ok) {
    throw new Error(sJson?.error?.message || `YouTube API search error ${sResp.status}`);
  }
  videoIds = (sJson.items || []).map((i) => i.id?.videoId).filter(Boolean);
  if (videoIds.length === 0) return [];

  const vParams = new URLSearchParams({
    part: 'snippet,contentDetails,statistics,liveStreamingDetails',
    id: videoIds.join(','),
    maxResults: '50',
    key: youtubeApiKey,
  });
  const vResp = await fetchWithTimeout(`https://www.googleapis.com/youtube/v3/videos?${vParams.toString()}`, {}, 15000);
  const vJson = await vResp.json();
  if (!vResp.ok) {
    throw new Error(vJson?.error?.message || `YouTube API videos error ${vResp.status}`);
  }
  return (vJson.items || []).map(mapApiVideoItem);
}

function mapApiVideoItem(item) {
  const sn = item.snippet || {};
  const st = item.statistics || {};
  const cd = item.contentDetails || {};
  const live = item.liveStreamingDetails || null;
  const thumbs = sn.thumbnails || {};
  const thumb = thumbs.maxres?.url || thumbs.high?.url || thumbs.medium?.url || thumbs.default?.url || '';
  const durSec = parseIsoDurationToSec(cd.duration);
  const isLive = sn.liveBroadcastContent === 'live' || Boolean(live && !live.actualEndTime && live.actualStartTime);
  const viewCount = Number(st.viewCount || 0);
  const concurrent = Number(live?.concurrentViewers || 0);

  return {
    videoId: item.id,
    url: `https://www.youtube.com/watch?v=${item.id}`,
    title: sn.title || 'Tanpa Judul',
    descriptionSnippet: (sn.description || '').slice(0, 260),
    thumbnail: thumb,
    channelId: sn.channelId || '',
    channelTitle: sn.channelTitle || 'YouTube Creator',
    channelUrl: sn.channelId ? `https://www.youtube.com/channel/${sn.channelId}` : '',
    channelAvatar: '',
    publishedText: sn.publishedAt ? new Date(sn.publishedAt).toLocaleDateString('id-ID') : '',
    viewCountText: isLive && concurrent > 0
      ? `${formatCompactNumber(concurrent)} menonton`
      : `${formatCompactNumber(viewCount)} x ditonton`,
    viewCount,
    likeCount: Number(st.likeCount || 0),
    commentCount: Number(st.commentCount || 0),
    durationText: isLive ? 'LIVE' : formatSeconds(durSec),
    durationSec: isLive ? 0 : durSec,
    isLive,
    concurrentViewersText: concurrent > 0 ? `${formatCompactNumber(concurrent)} menonton` : '',
    badges: isLive ? ['LIVE'] : [],
    tags: Array.isArray(sn.tags) ? sn.tags.slice(0, 15) : [],
    categoryId: sn.categoryId || '',
    source: 'youtube_data_api_v3',
  };
}

async function runZeroKeySearchAttempt({ q, sp, gl, hl, maxResults, mode, reqHeaders }) {
  const seen = new Set();
  const collected = [];
  const addItems = (list) => {
    let added = 0;
    for (const item of list) {
      if (!item || !item.videoId || seen.has(item.videoId)) continue;
      if (mode === 'live' && !item.isLive) continue;
      seen.add(item.videoId);
      collected.push(item);
      added++;
      if (collected.length >= maxResults) break;
    }
    return added;
  };

  let apiKey = null;
  let clientVersion = '2.20250101.00.00';
  let continuationToken = null;
  let lastHttpError = null;

  // Primary: Stateless Innertube Search with explicit gl/hl + clean SOCS/PREF cookies
  try {
    const firstResp = await fetchWithTimeout(
      'https://www.youtube.com/youtubei/v1/search',
      {
        method: 'POST',
        headers: {
          ...reqHeaders,
          'Content-Type': 'application/json',
          'X-YouTube-Client-Name': '1',
          'X-YouTube-Client-Version': clientVersion,
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB',
              clientVersion,
              hl,
              gl,
            },
          },
          query: q,
          params: sp,
        }),
      },
      15000
    );
    if (firstResp.ok) {
      const firstJson = await firstResp.json();
      const first = collectRenderersFromSearchData(firstJson, 'video');
      addItems(first.items);
      continuationToken = first.continuationToken;
    } else {
      lastHttpError = `HTTP ${firstResp.status}`;
    }
  } catch (err) {
    lastHttpError = err?.message || 'Koneksi YouTube gagal';
  }

  // Fallback: GET /results HTML page if Innertube POST returned nothing
  if (collected.length === 0) {
    try {
      const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=${encodeURIComponent(sp)}&gl=${encodeURIComponent(gl)}&hl=${encodeURIComponent(hl)}`;
      const resp = await fetchWithTimeout(url, { headers: reqHeaders }, 15000);
      if (resp.ok) {
        const html = await resp.text();
        const initialData =
          extractJsonAfterMarker(html, 'var ytInitialData =') ||
          extractJsonAfterMarker(html, 'ytInitialData =');
        if (initialData) {
          apiKey = extractYtCfgValue(html, 'INNERTUBE_API_KEY') || apiKey;
          clientVersion = extractYtCfgValue(html, 'INNERTUBE_CLIENT_VERSION') || clientVersion;
          const parsed = collectRenderersFromSearchData(initialData, 'video');
          addItems(parsed.items);
          continuationToken = parsed.continuationToken;
        }
      } else {
        lastHttpError = `HTTP ${resp.status}`;
      }
    } catch (err) {
      lastHttpError = err?.message || lastHttpError;
    }
  }

  // Fetch continuation pages up to 4 times until we reach maxResults (50 videos)
  let pageCount = 0;
  let emptyLivePages = 0;
  while (collected.length < maxResults && continuationToken && pageCount < 4) {
    pageCount++;
    try {
      const contEndpoint = apiKey
        ? `https://www.youtube.com/youtubei/v1/search?key=${encodeURIComponent(apiKey)}`
        : 'https://www.youtube.com/youtubei/v1/search';
      const cResp = await fetchWithTimeout(
        contEndpoint,
        {
          method: 'POST',
          headers: {
            ...reqHeaders,
            'Content-Type': 'application/json',
            'X-YouTube-Client-Name': '1',
            'X-YouTube-Client-Version': clientVersion,
          },
          body: JSON.stringify({
            context: {
              client: {
                clientName: 'WEB',
                clientVersion,
                hl,
                gl,
              },
            },
            continuation: continuationToken,
          }),
        },
        15000
      );
      if (!cResp.ok) break;
      const cJson = await cResp.json();
      const next = collectRenderersFromSearchData(cJson, 'video');
      if (next.items.length === 0) break;
      const added = addItems(next.items);
      if (added === 0) {
        emptyLivePages++;
        if (emptyLivePages >= 2) break;
      } else {
        emptyLivePages = 0;
      }
      continuationToken = next.continuationToken;
    } catch {
      break;
    }
  }

  return { videos: collected.slice(0, maxResults), lastHttpError };
}

async function fetchLiveHubFallback({ gl, hl, reqHeaders, maxResults }) {
  try {
    const hubUrl = `https://www.youtube.com/channel/UC4R8DWoMoI7CAwX8_LjQHig?gl=${encodeURIComponent(gl)}&hl=${encodeURIComponent(hl)}`;
    const resp = await fetchWithTimeout(hubUrl, { headers: reqHeaders }, 15000);
    if (!resp.ok) return [];
    const html = await resp.text();
    const initialData =
      extractJsonAfterMarker(html, 'var ytInitialData =') ||
      extractJsonAfterMarker(html, 'ytInitialData =');
    if (!initialData) return [];
    const parsed = collectRenderersFromSearchData(initialData, 'video');
    const seen = new Set();
    const out = [];
    for (const item of parsed.items) {
      if (!item || !item.videoId || seen.has(item.videoId)) continue;
      if (!item.isLive) continue;
      seen.add(item.videoId);
      out.push(item);
      if (out.length >= maxResults) break;
    }
    return out;
  } catch {
    return [];
  }
}

async function searchVideosZeroKey(opts) {
  const { keyword, region, categoryId, duration, uploadTime, order, mode, maxResults = 50 } = opts;
  const catMeta = CATEGORY_MAP[categoryId] || CATEGORY_MAP.all;
  const isWorldwide = !region || region === 'WORLDWIDE';
  const gl = !isWorldwide ? region : 'US';
  const hl = !isWorldwide ? getRegionLanguage(gl) : 'en';
  const reqHeaders = buildRegionHeaders(gl, hl);

  const rawKw = String(keyword || '').trim();
  const parts = [];
  if (rawKw) parts.push(rawKw);
  if (catMeta && categoryId !== 'all') {
    if (!rawKw) {
      // When no keyword is provided, localize Musik & Audio instead of bare "music"
      if (categoryId === '10') {
        parts.push(gl === 'ID' ? 'musik lagu indonesia' : 'top music hits');
      } else if (catMeta.queryHint) {
        parts.push(catMeta.queryHint);
      }
    } else if (categoryId !== '10' && catMeta.queryHint) {
      const kwLower = rawKw.toLowerCase();
      const firstHintWord = catMeta.queryHint.split(/\s+/)[0].toLowerCase();
      if (!kwLower.includes(firstHintWord)) {
        parts.push(catMeta.queryHint);
      }
    }
  }
  const defaultLiveQuery = gl === 'ID' ? 'live streaming indonesia' : 'live stream music news gaming';
  let q = parts.join(' ').trim();
  if (!q) {
    if (mode === 'live') {
      q = defaultLiveQuery;
    } else {
      q = gl === 'ID' ? 'trending indonesia' : 'trending';
    }
  }

  const sp = buildYouTubeSearchSp({
    order: order || 'relevance',
    duration: mode === 'live' ? 'all' : duration || 'all',
    uploadTime: uploadTime || 'any',
    isLive: mode === 'live',
    type: 'video',
  });

  const primary = await runZeroKeySearchAttempt({
    q,
    sp,
    gl,
    hl,
    maxResults,
    mode,
    reqHeaders,
  });

  if (primary.videos.length > 0) {
    return { videos: primary.videos, warning: null };
  }

  // Multi-tier automatic fallback specifically for Live Terbaru so desktop .exe never ends up blank
  if (mode === 'live') {
    const pureLiveSp = 'EgJAAQ==';

    // Tier 2: Drop restrictive order/uploadTime/category-hint filters with clean query
    const cleanQuery = rawKw || catMeta?.queryHint || defaultLiveQuery;
    if (sp !== pureLiveSp || cleanQuery !== q) {
      const relaxed = await runZeroKeySearchAttempt({
        q: cleanQuery,
        sp: pureLiveSp,
        gl,
        hl,
        maxResults,
        mode: 'live',
        reqHeaders,
      });
      if (relaxed.videos.length > 0) {
        return {
          videos: relaxed.videos,
          warning: `Filter tambahan diperlonggar otomatis agar siaran Live aktif tetap ditemukan (${relaxed.videos.length} live).`,
        };
      }
    }

    // Tier 3: Try broader regional live stream search if keyword/category had zero active live streams
    const fallbackLiveQueries = rawKw
      ? [`${rawKw} live`, defaultLiveQuery, 'live stream']
      : [defaultLiveQuery, 'live stream'];

    for (const fq of fallbackLiveQueries) {
      if (fq === q) continue;
      const broader = await runZeroKeySearchAttempt({
        q: fq,
        sp: pureLiveSp,
        gl,
        hl,
        maxResults,
        mode: 'live',
        reqHeaders,
      });
      if (broader.videos.length > 0) {
        return {
          videos: broader.videos,
          warning: rawKw
            ? `Live khusus "${rawKw}" sedang sepi, menampilkan siaran Live aktif terkait "${fq}" (${broader.videos.length} live).`
            : `Menampilkan daftar siaran Live aktif terbaru (${broader.videos.length} live).`,
        };
      }
    }

    // Tier 4: Official YouTube Live Hub page fallback (guaranteed active live directory)
    const hubVideos = await fetchLiveHubFallback({ gl, hl, reqHeaders, maxResults });
    if (hubVideos.length > 0) {
      return {
        videos: hubVideos,
        warning: `Menampilkan direktori siaran Live aktif langsung dari YouTube Live Hub (${hubVideos.length} live).`,
      };
    }

    if (primary.lastHttpError) {
      throw new Error(`Gagal menghubungi YouTube Live (${primary.lastHttpError}). Periksa koneksi internet PC Anda.`);
    }
  } else if (primary.lastHttpError && primary.videos.length === 0) {
    throw new Error(`YouTube mengembalikan status ${primary.lastHttpError}`);
  }

  return { videos: [], warning: null };
}

// =========================================================================
// CHANNEL SUBSCRIBER ENRICHMENT & SORTING + AUTO KEYWORD REFINEMENT / TRANSLATE
// =========================================================================
const channelSubCache = new Map();
const CHANNEL_SUB_CACHE_TTL_MS = 30 * 60 * 1000;

const REGION_NAME_EN_MAP = {
  WORLDWIDE: '',
  ID: 'Indonesia',
  US: 'USA',
  GB: 'UK',
  MY: 'Malaysia',
  SG: 'Singapore',
  JP: 'Japan',
  KR: 'Korea',
  IN: 'India',
  AU: 'Australia',
  DE: 'Germany',
  FR: 'France',
  BR: 'Brazil',
  CA: 'Canada',
  PH: 'Philippines',
  TH: 'Thailand',
  VN: 'Vietnam',
  SA: 'Saudi Arabia',
  AE: 'UAE',
  TR: 'Turkey',
  ES: 'Spain',
  IT: 'Italy',
  MX: 'Mexico',
  NL: 'Netherlands',
  TW: 'Taiwan',
  RU: 'Russia',
};

const BROAD_REFINEMENTS_ID_SRV = {
  musik: 'lagu populer terbaru Indonesia',
  music: 'lagu populer terbaru Indonesia',
  lagu: 'lagu populer terbaru Indonesia',
  song: 'lagu populer terbaru Indonesia',
  songs: 'lagu populer terbaru Indonesia',
  pop: 'lagu pop Indonesia terbaru populer',
  dangdut: 'dangdut koplo terbaru populer Indonesia',
  koplo: 'dangdut koplo terbaru full album',
  sholawat: 'sholawat penenang hati merdu terbaru',
  relaksasi: 'musik relaksasi pengantar tidur lelap',
  tidur: 'suara hujan dan musik pengantar tidur lelap',
  lofi: 'musik lofi santai fokus belajar kerja',
  akustik: 'musik akustik kafe santai populer',
  karaoke: 'karaoke lagu populer Indonesia tanpa vokal',
  dj: 'remix dj viral tiktok full bass terbaru',
  remix: 'remix dj viral terbaru full bass',
  jazz: 'musik jazz kafe santai relaksasi',
  rock: 'lagu slow rock nostalgia populer terbaik',
  galau: 'lagu galau sedih Indonesia terbaru',
  nostalgia: 'lagu nostalgia kenangan 80an 90an terbaik',
  instrumental: 'musik instrumental santai penenang hati',
  meditasi: 'musik meditasi penenang pikiran penghilang stres',
  hujan: 'suara hujan lebat alami pengantar tidur',
  alam: 'suara alam hujan sungai relaksasi tidur',
  asmr: 'asmr suara menenangkan relaksasi tidur cepat',
  game: 'gameplay game seru viral terbaru Indonesia',
  gaming: 'gameplay game viral terbaru Indonesia',
  mlbb: 'gameplay mobile legends rank mythic terbaru',
  ff: 'gameplay free fire terbaru headshot viral',
  minecraft: 'minecraft survival 100 hari Indonesia seru',
  roblox: 'roblox gameplay seru viral terbaru Indonesia',
  hiburan: 'video hiburan seru viral terbaru Indonesia',
  horor: 'cerita horor kisah nyata terseram terbaru',
  misteri: 'kisah misteri dunia nyata belum terpecahkan',
  fakta: 'fakta unik dunia jarang diketahui orang',
  edukasi: 'video edukasi pengetahuan menarik mudah dipahami',
  belajar: 'cara belajar efektif cepat paham pemula',
  excel: 'tutorial microsoft excel lengkap pemula untuk kerja',
  sejarah: 'sejarah dunia dan indonesia diceritakan seru',
  sains: 'penjelasan sains luar angkasa menarik Indonesia',
  teknologi: 'perkembangan teknologi AI dan gadget terbaru Indonesia',
  ai: 'tutorial AI gratis untuk produktivitas terbaru Indonesia',
  coding: 'belajar coding pemrograman dari nol pemula Indonesia',
  python: 'tutorial belajar python pemula lengkap Indonesia',
  gadget: 'review HP dan gadget terbaik terbaru Indonesia',
  hp: 'rekomendasi HP terbaik terbaru harga terjangkau',
  laptop: 'rekomendasi laptop terbaik mahasiswa kerja terbaru',
  tutorial: 'tutorial lengkap pemula mudah dipahami terbaru',
  editing: 'tutorial edit video capcut estetik pemula',
  canva: 'tutorial desain canva mudah cepat pemula',
  skincare: 'tips skincare pemula mencerahkan wajah alami',
  makeup: 'tutorial makeup natural pemula tahan lama',
  bisnis: 'ide bisnis modal kecil untung besar terbaru Indonesia',
  keuangan: 'cara mengatur keuangan dan investasi pemula Indonesia',
  saham: 'belajar investasi saham pemula dari nol Indonesia',
  investasi: 'tips investasi pemula aman menguntungkan Indonesia',
  crypto: 'edukasi dan analisa crypto bitcoin pemula terbaru',
  jualan: 'ide jualan makanan laris modal kecil untung besar',
  podcast: 'podcast inspiratif obrolan seru terbaru Indonesia',
  vlog: 'daily vlog kehidupan sehari hari estetik Indonesia',
  film: 'alur cerita film terbaik penuh plot twist',
  anime: 'rekomendasi dan ulasan anime terbaru populer',
  berita: 'berita viral hari ini terbaru Indonesia',
  komedi: 'sketsa komedi lucu bikin ngakak Indonesia',
  lucu: 'video lucu bikin ngakak komedi terbaru',
  olahraga: 'latihan olahraga di rumah dan highlight terbaru',
  bola: 'highlight sepak bola dan berita timnas terbaru',
  badminton: 'highlight badminton Indonesia terbaru seru',
  travel: 'rekomendasi tempat wisata alam hits terbaru Indonesia',
  wisata: 'rekomendasi wisata hits viral terbaru Indonesia',
  kuliner: 'kuliner viral enak murah terbaru Indonesia',
  masak: 'resep masakan rumahan enak mudah praktis',
  resep: 'resep masakan rumahan simple enak terbaru',
  kopi: 'cara seduh kopi enak dan inspirasi kedai kopi',
  otomotif: 'review mobil dan motor terbaru Indonesia',
  mobil: 'review mobil terbaru dan tips mobil bekas terbaik',
  motor: 'review motor terbaru dan modifikasi keren Indonesia',
  hewan: 'video hewan peliharaan lucu dan tips perawatan',
  kucing: 'video kucing lucu menggemaskan dan cara merawatnya',
  burung: 'masteran suara burung kicau gacor jernih',
  mancing: 'mancing ikan besar strike seru spot mantap',
  kesehatan: 'tips kesehatan alami dan gaya hidup sehat',
  diet: 'tips diet sehat menurunkan berat badan alami',
  fitness: 'olahraga workout di rumah pemula tanpa alat',
  anak: 'lagu anak edukasi ceria dan kartun Indonesia',
  kartun: 'kartun animasi anak edukasi seru Indonesia',
  motivasi: 'motivasi hidup sukses penuh makna penyemangat',
  psikologi: 'edukasi psikologi cara mengatasi overthinking hidup',
};

const BROAD_REFINEMENTS_EN_SRV = {
  musik: 'latest popular music hits',
  music: 'latest popular music hits',
  lagu: 'latest popular songs hits',
  song: 'latest popular songs hits',
  songs: 'latest popular songs hits',
  pop: 'latest pop music hits playlist',
  dangdut: 'indonesian dangdut koplo remix hits',
  sholawat: 'peaceful islamic nasheed relaxing vocals',
  relaksasi: 'relaxing sleep music deep calm',
  tidur: 'deep sleep relaxing rain sounds',
  lofi: 'lofi hip hop beats chill study music',
  akustik: 'relaxing acoustic cafe guitar music',
  karaoke: 'karaoke popular songs with lyrics',
  dj: 'trending dj remix viral bass hits',
  remix: 'trending viral remix songs playlist',
  jazz: 'relaxing coffee shop jazz music',
  rock: 'classic slow rock greatest hits playlist',
  galau: 'sad emotional heartbreak songs playlist',
  nostalgia: '80s 90s classic nostalgia greatest hits',
  instrumental: 'calming instrumental piano ambient music',
  hujan: 'heavy rain sounds for deep sleep',
  asmr: 'asmr relaxing triggers for deep sleep',
  game: 'trending gameplay highlights latest',
  gaming: 'trending viral gameplay highlights',
  horor: 'true scary horror stories narration',
  misteri: 'unsolved mysteries documentary explained',
  edukasi: 'educational documentary explained animated',
  excel: 'microsoft excel complete tutorial for beginners',
  sejarah: 'world history documentary animated explained',
  sains: 'space science discoveries documentary 4k',
  teknologi: 'latest tech innovations gadget review',
  ai: 'best free AI tools productivity tutorial',
  coding: 'programming coding tutorial for beginners',
  python: 'python programming complete tutorial beginners',
  gadget: 'best smartphone tech gadget review latest',
  hp: 'best budget smartphone review comparison',
  laptop: 'best laptop review for work and students',
  tutorial: 'complete beginner tutorial step by step',
  skincare: 'daily skincare routine glowing skin beginners',
  bisnis: 'profitable online business ideas for beginners',
  keuangan: 'personal finance investing tips for beginners',
  saham: 'stock market investing guide for beginners',
  investasi: 'investing tips for beginners wealth building',
  crypto: 'crypto bitcoin market analysis beginners',
  podcast: 'top trending podcast interview highlights',
  vlog: 'aesthetic daily vlog slow living routine',
  film: 'movie recap thriller plot twist explained',
  anime: 'top trending anime review breakdown',
  berita: 'breaking trending world news today',
  komedi: 'relatable comedy skit funny highlights',
  olahraga: 'sports highlights and home workout routine',
  bola: 'football match highlights tactical analysis',
  travel: 'travel guide hidden gems budget vlog',
  wisata: 'best travel destinations hidden gems guide',
  masak: 'easy delicious homemade cooking recipes',
  resep: 'easy quick delicious cooking recipes',
  kuliner: 'viral street food culinary tour review',
  kopi: 'specialty coffee brewing guide aesthetic cafe',
  otomotif: 'new car review test drive automotive',
  mobil: 'new car honest review test drive',
  motor: 'motorcycle review pov ride exhaust sound',
  kucing: 'funny cute cats compilation care tips',
  hewan: 'cute pets funny animals wildlife 4k',
  mancing: 'fishing adventure big catch outdoor',
  kesehatan: 'science based health wellness fitness tips',
  diet: 'healthy fat loss diet meal prep tips',
  fitness: '15 minute home workout no equipment',
  anak: 'kids educational nursery rhymes songs',
  motivasi: 'daily life motivation discipline mindset speech',
  psikologi: 'psychology facts overcome overthinking habits',
};

const ID_WORDS_TO_EN_SRV = {
  musik: 'music', lagu: 'songs', populer: 'popular', terbaru: 'latest', terbaik: 'best',
  terpopuler: 'most popular', santai: 'relaxing', tenang: 'calm', relaksasi: 'relaxing',
  tidur: 'sleep', lelap: 'deep', nyenyak: 'deep', sedih: 'sad', galau: 'heartbreak',
  cinta: 'love', romantis: 'romantic', bahagia: 'happy', ceria: 'cheerful', semangat: 'energetic',
  olahraga: 'workout', belajar: 'study', kerja: 'work', fokus: 'focus', meditasi: 'meditation',
  terapi: 'therapy', stres: 'stress relief', hujan: 'rain', alam: 'nature', suara: 'sounds',
  kafe: 'cafe', kopi: 'coffee', akustik: 'acoustic', gitar: 'guitar', piano: 'piano',
  biola: 'violin', vokal: 'vocals', lirik: 'lyrics', merdu: 'melodious', kenangan: 'classic memories',
  lawas: 'oldies', jadul: 'retro classic', klasik: 'classic', anak: 'kids', bayi: 'baby',
  pengantar: 'for', untuk: 'for', dan: 'and', yang: '', dengan: 'with', tanpa: 'without',
  dari: 'from', di: 'in', ke: 'to', terkenal: 'famous', terkini: 'latest', baru: 'new',
  lama: 'old', cepat: 'fast', lambat: 'slow', pelan: 'soft', lembut: 'soft', indah: 'beautiful',
  seru: 'exciting', lucu: 'funny', horor: 'horror', misteri: 'mystery', berita: 'news', film: 'movie',
  komedi: 'comedy', masak: 'cooking', masakan: 'cooking', resep: 'recipe', makanan: 'food',
  kuliner: 'culinary', wisata: 'travel', cara: 'how to', panduan: 'guide', pemula: 'beginner',
  lengkap: 'complete', mudah: 'easy', rahasia: 'secret', fakta: 'facts', sejarah: 'history',
  motivasi: 'motivation', hidup: 'life', sukses: 'success', bisnis: 'business', keuangan: 'finance',
  investasi: 'investing', saham: 'stocks', jualan: 'selling', teknologi: 'technology',
  kesehatan: 'health', otomotif: 'automotive', mobil: 'car', motor: 'motorcycle',
  bola: 'football', kucing: 'cat', anjing: 'dog', burung: 'bird', ikan: 'fish', mancing: 'fishing',
  hewan: 'animals', malam: 'night', pagi: 'morning', sore: 'evening',
  kompilasi: 'compilation', kumpulan: 'collection', daftar: 'playlist', hati: 'heart', pikiran: 'mind',
};

const ID_SIGNAL_SET_SRV = new Set([
  ...Object.keys(ID_WORDS_TO_EN_SRV),
  'indonesia', 'nusantara', 'jawa', 'sunda', 'minang', 'batak', 'melayu', 'bali',
  'sholawat', 'dangdut', 'koplo', 'campursari', 'keroncong', 'banget', 'paling', 'sangat',
  'bikin', 'buat', 'bisa', 'tidak', 'nggak', 'gak', 'adalah', 'atau', 'juga', 'lagi',
  'sedang', 'sudah', 'belum', 'tentang', 'enak', 'didengar', 'menenangkan', 'baper', 'rindu',
  'rumahan', 'jajanan', 'wajah', 'kulit', 'perut', 'kamar', 'rumah', 'murah',
]);

const translateCache = new Map();
const autocompleteCache = new Map();
const AUTOCOMPLETE_CACHE_TTL_MS = 15 * 60 * 1000;
const ALREADY_REFINED_MODIFIER_SRV_RX = /\b(terbaru|populer|terpopuler|lengkap|terbaik|pemula|viral|tutorial|review|gameplay|resep|full album|tips|cara|panduan|latest|popular|best|beginners|beginner|guide|complete|highlights|2025|2026)\b/i;

function looksIndonesianServer(text) {
  const words = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return false;
  if (words.some((w) => ID_SIGNAL_SET_SRV.has(w))) return true;
  return words.some((w) =>
    /(nya|kan|lah|meng|ber[a-z]{3,}|ter[a-z]{3,}|per[a-z]{3,})$/i.test(w) &&
    !/^(man|can|plan|than|van|fan|ran|ban|span|scan|urban|human|woman|clean|mean|ocean|american|korean|japanese|indian|indonesian|italian|german|russian|musician)$/i.test(w)
  );
}

function localDictTranslateIdToEn(text) {
  let out = String(text || '').trim();
  const phrasePairs = [
    [/\blagu populer terbaru indonesia\b/gi, 'latest popular indonesian songs'],
    [/\blagu populer terbaru\b/gi, 'latest popular songs'],
    [/\bmusik populer terbaru\b/gi, 'latest popular music'],
    [/\blagu viral tiktok terbaru\b/gi, 'latest viral tiktok songs'],
    [/\bmusik santai pengantar tidur\b/gi, 'relaxing sleep music'],
    [/\blagu sedih santai\b/gi, 'relaxing sad songs'],
    [/\blagu galau sedih\b/gi, 'sad heartbreak songs'],
    [/\blagu sedih\b/gi, 'sad songs'],
    [/\blagu galau\b/gi, 'heartbreak songs'],
    [/\blagu cinta romantis\b/gi, 'romantic love songs'],
    [/\blagu cinta\b/gi, 'love songs'],
    [/\blagu santai\b/gi, 'relaxing songs'],
    [/\blagu terbaru\b/gi, 'latest songs'],
    [/\blagu populer\b/gi, 'popular songs'],
    [/\bmusik santai\b/gi, 'relaxing music'],
    [/\bmusik tidur\b/gi, 'sleep music'],
    [/\bmusik relaksasi\b/gi, 'relaxing music'],
    [/\bmusik sedih\b/gi, 'sad music'],
    [/\bmusik akustik\b/gi, 'acoustic music'],
    [/\bmusik instrumental\b/gi, 'instrumental music'],
    [/\bpengantar tidur lelap\b/gi, 'for deep sleep'],
    [/\bpengantar tidur\b/gi, 'for sleep'],
    [/\btanpa vokal\b/gi, 'instrumental no vocals'],
    [/\bpenenang hati\b/gi, 'calming soothing'],
    [/\bsuara hujan lebat\b/gi, 'heavy rain sounds'],
    [/\bsuara hujan\b/gi, 'rain sounds'],
    [/\bcara membuat\b/gi, 'how to make'],
    [/\bcara merawat\b/gi, 'how to care for'],
    [/\buntuk pemula\b/gi, 'for beginners'],
    [/\bhari ini\b/gi, 'today'],
    [/\bide bisnis\b/gi, 'business ideas'],
    [/\bresep masakan\b/gi, 'cooking recipes'],
  ];
  for (const [rx, rep] of phrasePairs) {
    out = out.replace(rx, rep);
  }
  const tokens = out.split(/\s+/).filter(Boolean).map((tok) => {
    const clean = tok.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (clean && Object.prototype.hasOwnProperty.call(ID_WORDS_TO_EN_SRV, clean)) {
      return ID_WORDS_TO_EN_SRV[clean];
    }
    return tok;
  });
  return tokens.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

async function translateIndonesianToEnglish(text) {
  const clean = String(text || '').trim();
  if (!clean) return { translated: '', translatedBy: 'none', changed: false };

  const cacheKey = clean.toLowerCase();
  if (translateCache.has(cacheKey)) {
    return translateCache.get(cacheKey);
  }

  // Provider 1: Google Translate gtx
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=id&tl=en&dt=t&q=${encodeURIComponent(clean)}`;
    const resp = await fetchWithTimeout(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
      },
    }, 4500);
    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data) && Array.isArray(data[0])) {
        const translatedText = data[0]
          .map((seg) => (Array.isArray(seg) ? seg[0] : ''))
          .join('')
          .replace(/\s+/g, ' ')
          .trim();
        if (translatedText) {
          const result = {
            translated: translatedText,
            translatedBy: 'google-translate',
            changed: translatedText.toLowerCase() !== clean.toLowerCase(),
          };
          translateCache.set(cacheKey, result);
          return result;
        }
      }
    }
  } catch {
    // Try provider 2 below
  }

  // Provider 2: MyMemory free translation API fallback
  try {
    const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean)}&langpair=id|en`;
    const mmResp = await fetchWithTimeout(mmUrl, {}, 4000);
    if (mmResp.ok) {
      const mmData = await mmResp.json();
      const translatedText = String(mmData?.responseData?.translatedText || '').replace(/\s+/g, ' ').trim();
      if (translatedText && !/MYMEMORY WARNING/i.test(translatedText)) {
        const result = {
          translated: translatedText,
          translatedBy: 'mymemory',
          changed: translatedText.toLowerCase() !== clean.toLowerCase(),
        };
        translateCache.set(cacheKey, result);
        return result;
      }
    }
  } catch {
    // Fallback to local dictionary below
  }

  const fallbackText = localDictTranslateIdToEn(clean);
  const result = {
    translated: fallbackText || clean,
    translatedBy: 'dictionary',
    changed: fallbackText.toLowerCase() !== clean.toLowerCase(),
  };
  translateCache.set(cacheKey, result);
  return result;
}

async function fetchYouTubeAutocomplete(query, region = 'ID') {
  const clean = String(query || '').trim();
  if (clean.length < 2) return [];
  const regionUpper = String(region || 'ID').toUpperCase();
  const hl = regionUpper === 'ID' ? 'id' : 'en';
  const gl = regionUpper === 'WORLDWIDE' ? 'US' : regionUpper;
  const cacheKey = `${gl}:${hl}:${clean.toLowerCase()}`;
  const cached = autocompleteCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < AUTOCOMPLETE_CACHE_TTL_MS) {
    return cached.items;
  }

  try {
    const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=${encodeURIComponent(hl)}&gl=${encodeURIComponent(gl)}&q=${encodeURIComponent(clean)}`;
    const resp = await fetchWithTimeout(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
      },
    }, 3500);
    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data) && Array.isArray(data[1])) {
        const items = data[1]
          .map((s) => String(s || '').trim())
          .filter((s) => s.length >= 2 && s.toLowerCase() !== clean.toLowerCase())
          .slice(0, 8);
        autocompleteCache.set(cacheKey, { items, ts: Date.now() });
        return items;
      }
    }
  } catch {
    // Graceful fallback
  }
  return [];
}

function buildUniversalServerRefinement(cleanKeyword, categoryId, isID, regionUpper) {
  const country = REGION_NAME_EN_MAP[regionUpper] || '';
  const cat = String(categoryId || 'all').trim();
  if (isID) {
    switch (cat) {
      case '10': return { refined: `lagu ${cleanKeyword} populer terbaru Indonesia`, reason: `Disempurnakan untuk kategori Musik & Audio` };
      case 'lofi_ambient': return { refined: `musik ${cleanKeyword} santai fokus relaksasi`, reason: `Disempurnakan untuk kategori Lofi & Relaksasi` };
      case 'nature_sleep': return { refined: `suara ${cleanKeyword} alami pengantar tidur lelap`, reason: `Disempurnakan untuk kategori Suara Alam & Tidur` };
      case 'asmr_study': return { refined: `asmr ${cleanKeyword} santai fokus menenangkan`, reason: `Disempurnakan untuk kategori ASMR & Belajar` };
      case '20': return { refined: `gameplay ${cleanKeyword} terbaru seru Indonesia`, reason: `Disempurnakan untuk kategori Gaming & Esports` };
      case 'ai_coding': return { refined: `tutorial ${cleanKeyword} lengkap pemula Indonesia`, reason: `Disempurnakan untuk kategori AI & Coding` };
      case 'review_gadget': return { refined: `review ${cleanKeyword} terbaru lengkap Indonesia`, reason: `Disempurnakan untuk kategori Review Gadget` };
      case '26': return { refined: `tutorial ${cleanKeyword} mudah lengkap pemula`, reason: `Disempurnakan untuk kategori Tutorial & How-To` };
      case '27': return { refined: `belajar ${cleanKeyword} lengkap mudah dipahami pemula`, reason: `Disempurnakan untuk kategori Edukasi` };
      case '28': return { refined: `penjelasan teknologi ${cleanKeyword} terbaru lengkap`, reason: `Disempurnakan untuk kategori Sains & Teknologi` };
      case 'finance_biz': return { refined: `tips ${cleanKeyword} pemula terbaru Indonesia`, reason: `Disempurnakan untuk kategori Bisnis & Keuangan` };
      case 'podcast_talk': return { refined: `podcast bahas ${cleanKeyword} terbaru Indonesia`, reason: `Disempurnakan untuk kategori Podcast & Talkshow` };
      case '22': return { refined: `vlog ${cleanKeyword} seru terbaru Indonesia`, reason: `Disempurnakan untuk kategori Vlog & People` };
      case '1': return { refined: `alur cerita review ${cleanKeyword} terbaru terbaik`, reason: `Disempurnakan untuk kategori Film & Animasi` };
      case '25': return { refined: `berita ${cleanKeyword} viral hari ini terbaru Indonesia`, reason: `Disempurnakan untuk kategori Berita & Politik` };
      case '23': return { refined: `komedi ${cleanKeyword} lucu bikin ngakak terbaru`, reason: `Disempurnakan untuk kategori Komedi & Sketsa` };
      case '17': return { refined: `highlight ${cleanKeyword} terbaru hari ini`, reason: `Disempurnakan untuk kategori Olahraga` };
      case '19': return { refined: `${cleanKeyword} viral enak populer terbaru Indonesia`, reason: `Disempurnakan untuk kategori Travel & Kuliner` };
      case '2': return { refined: `review ${cleanKeyword} terbaru lengkap Indonesia`, reason: `Disempurnakan untuk kategori Otomotif` };
      case '15': return { refined: `${cleanKeyword} lucu dan tips perawatan lengkap`, reason: `Disempurnakan untuk kategori Hewan & Peliharaan` };
      case 'health_fit': return { refined: `tips ${cleanKeyword} sehat alami pemula terbaru`, reason: `Disempurnakan untuk kategori Kesehatan & Fitness` };
      case 'kids_edu': return { refined: `${cleanKeyword} edukasi anak ceria Indonesia`, reason: `Disempurnakan untuk kategori Anak & Keluarga` };
      case 'motivation': return { refined: `motivasi ${cleanKeyword} penuh makna inspiratif`, reason: `Disempurnakan untuk kategori Motivasi` };
      default: return { refined: `${cleanKeyword} populer terbaru Indonesia`, reason: `Kata kunci "${cleanKeyword}" disempurnakan otomatis untuk lokasi Indonesia` };
    }
  }

  const suffix = country && regionUpper !== 'WORLDWIDE' ? ` ${country}` : '';
  switch (cat) {
    case '10': return { refined: `latest popular ${cleanKeyword} songs hits${suffix}`.trim(), reason: `Refined for Music & Audio (${country || 'Global'})` };
    case 'lofi_ambient': return { refined: `relaxing ${cleanKeyword} ambient focus music`, reason: `Refined for Lofi & Relaxation` };
    case 'nature_sleep': return { refined: `${cleanKeyword} nature sounds for deep sleep`, reason: `Refined for Sleep & Nature Sounds` };
    case '20': return { refined: `${cleanKeyword} latest gameplay highlights tips`, reason: `Refined for Gaming & Esports` };
    case 'ai_coding': return { refined: `${cleanKeyword} complete tutorial for beginners`, reason: `Refined for AI & Coding` };
    case 'review_gadget': return { refined: `${cleanKeyword} honest review latest comparison`, reason: `Refined for Gadget Reviews` };
    case '26':
    case '27': return { refined: `${cleanKeyword} complete guide for beginners`, reason: `Refined for Tutorial & Education` };
    case 'finance_biz': return { refined: `${cleanKeyword} tips for beginners latest guide`, reason: `Refined for Business & Finance` };
    case '19': return { refined: `best ${cleanKeyword} guide latest review${suffix}`.trim(), reason: `Refined for Travel & Food` };
    case '2': return { refined: `${cleanKeyword} full review test drive latest`, reason: `Refined for Automotive` };
    case 'health_fit': return { refined: `${cleanKeyword} healthy tips routine beginners`, reason: `Refined for Health & Fitness` };
    default: return { refined: `latest popular ${cleanKeyword} guide${suffix}`.trim(), reason: `Refined automatically for ${country || 'Global'}` };
  }
}

async function refineResearchKeyword({ keyword = '', region = 'ID', categoryId = 'all', autoRefine = true } = {}) {
  const original = String(keyword || '').trim();
  const regionUpper = String(region || 'ID').toUpperCase();
  const isID = regionUpper === 'ID';

  if (!original) {
    return {
      original: '',
      refined: '',
      wasRefined: false,
      wasTranslated: false,
      reason: '',
      liveSuggestions: [],
    };
  }

  if (!autoRefine) {
    const liveSuggestions = await fetchYouTubeAutocomplete(original, regionUpper);
    return {
      original,
      refined: original,
      wasRefined: false,
      wasTranslated: false,
      reason: '',
      liveSuggestions,
    };
  }

  const normalized = original.toLowerCase().replace(/\s+/g, ' ').trim();
  const wordCount = normalized.split(/\s+/).filter(Boolean).length;

  if (isID) {
    let refined = original;
    let wasRefined = false;
    let reason = '';

    if (BROAD_REFINEMENTS_ID_SRV[normalized]) {
      refined = BROAD_REFINEMENTS_ID_SRV[normalized];
      wasRefined = true;
      reason = `Kata kunci "${original}" disempurnakan otomatis untuk lokasi Indonesia`;
    } else if (/^(musik|music)\s+indonesia$/i.test(normalized) || /^(musik|lagu)\s+terbaru$/i.test(normalized)) {
      refined = 'lagu populer terbaru Indonesia';
      wasRefined = true;
      reason = `Kata kunci "${original}" disempurnakan ke lagu populer terbaru Indonesia`;
    } else if (/^(musik|lagu)\s+santai$/i.test(normalized)) {
      refined = 'musik santai akustik pengantar kerja tidur';
      wasRefined = true;
      reason = `Kata kunci "${original}" disempurnakan ke pencarian musik santai populer`;
    } else if (wordCount <= 2 && original.length >= 2 && !ALREADY_REFINED_MODIFIER_SRV_RX.test(normalized)) {
      const uni = buildUniversalServerRefinement(original, categoryId, true, regionUpper);
      refined = uni.refined;
      wasRefined = true;
      reason = uni.reason;
    }

    const liveSuggestions = await fetchYouTubeAutocomplete(original, regionUpper);
    return {
      original,
      refined,
      wasRefined,
      wasTranslated: false,
      reason,
      liveSuggestions,
    };
  }

  // Non-Indonesia region: check broad refinement first, else auto-translate Indonesian -> English + universal refinement
  const countryName = REGION_NAME_EN_MAP[regionUpper] || '';
  const appendCountry = (q) => {
    if (!countryName || regionUpper === 'WORLDWIDE') return q;
    if (new RegExp(`\\b${countryName}\\b`, 'i').test(q)) return q;
    if (/\b(music|songs|hits|news|podcast|pop|trending)\b/i.test(q)) {
      return `${q} ${countryName}`.trim();
    }
    return q;
  };

  if (BROAD_REFINEMENTS_EN_SRV[normalized]) {
    const refined = appendCountry(BROAD_REFINEMENTS_EN_SRV[normalized]);
    const wasTranslated = looksIndonesianServer(original) && original.toLowerCase() !== refined.toLowerCase();
    const liveSuggestions = await fetchYouTubeAutocomplete(refined.split(/\s+/).slice(0, 3).join(' '), regionUpper);
    return {
      original,
      refined,
      wasRefined: true,
      wasTranslated,
      reason: wasTranslated
        ? `Kata kunci "${original}" diterjemahkan & disempurnakan (ID → EN) untuk ${countryName || 'Global'}`
        : `Kata kunci "${original}" disempurnakan untuk ${countryName || 'Global'}`,
      liveSuggestions,
    };
  }

  let workingText = original;
  let wasTranslated = false;
  if (looksIndonesianServer(original)) {
    const tr = await translateIndonesianToEnglish(original);
    if (tr.translated && tr.changed) {
      workingText = tr.translated;
      wasTranslated = true;
    }
  }

  let refined = workingText;
  let wasRefined = wasTranslated;
  let reason = wasTranslated
    ? `Diterjemahkan otomatis (ID → EN) untuk lokasi ${countryName || 'Internasional'}`
    : '';

  const workingWords = workingText.toLowerCase().split(/\s+/).filter(Boolean).length;
  if (workingWords <= 2 && workingText.length >= 2 && !ALREADY_REFINED_MODIFIER_SRV_RX.test(workingText)) {
    const uni = buildUniversalServerRefinement(workingText, categoryId, false, regionUpper);
    refined = uni.refined;
    wasRefined = true;
    reason = wasTranslated
      ? `Diterjemahkan (ID → EN) & disempurnakan otomatis untuk ${countryName || 'Internasional'}`
      : uni.reason;
  }

  const liveSuggestions = await fetchYouTubeAutocomplete(workingText, regionUpper);
  return {
    original,
    refined,
    wasRefined,
    wasTranslated,
    reason,
    liveSuggestions,
  };
}

function extractSubscriberFromChannelBrowse(data) {
  let subText = '';
  const extractRuns = (obj) => {
    if (!obj) return '';
    if (typeof obj === 'string') return obj;
    if (typeof obj.simpleText === 'string') return obj.simpleText;
    if (typeof obj.content === 'string') return obj.content;
    if (Array.isArray(obj.runs)) return obj.runs.map((r) => r.text || '').join('');
    return '';
  };

  const c4 = data?.header?.c4TabbedHeaderRenderer;
  if (c4?.subscriberCountText) {
    subText = extractRuns(c4.subscriberCountText);
  }

  if (!subText) {
    const ph = data?.header?.pageHeaderRenderer?.content?.pageHeaderViewModel;
    const rows = ph?.metadata?.contentMetadataViewModel?.metadataRows || [];
    for (const row of rows) {
      const parts = row?.metadataParts || [];
      for (const p of parts) {
        const txt = extractRuns(p?.text);
        if (/subscriber|pelanggan|sub/i.test(txt)) {
          subText = txt;
          break;
        }
      }
      if (subText) break;
    }
  }

  if (!subText) {
    // Deep fallback scan
    const visited = new Set();
    const walk = (node, depth = 0) => {
      if (!node || typeof node !== 'object' || depth > 12 || subText) return;
      if (visited.has(node)) return;
      visited.add(node);
      if (node.subscriberCountText) {
        const txt = extractRuns(node.subscriberCountText);
        if (txt) {
          subText = txt;
          return;
        }
      }
      if (Array.isArray(node)) {
        for (const item of node) walk(item, depth + 1);
      } else {
        for (const k of Object.keys(node)) walk(node[k], depth + 1);
      }
    };
    walk(data?.header || data);
  }

  const count = parseViewTextToNumber(subText);
  return {
    subscriberCount: count,
    subscriberCountText: count > 0 ? `${formatCompactNumber(count)} subscriber` : (subText || ''),
  };
}

async function fetchChannelSubscriberZeroKey(channelId) {
  if (!channelId) return { subscriberCount: 0, subscriberCountText: '' };
  const cached = channelSubCache.get(channelId);
  if (cached && Date.now() - cached.ts < CHANNEL_SUB_CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const resp = await fetchWithTimeout(
      'https://www.youtube.com/youtubei/v1/browse',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB',
              clientVersion: '2.20250101.00.00',
              hl: 'en',
              gl: 'US',
            },
          },
          browseId: channelId,
        }),
      },
      4500
    );
    if (resp.ok) {
      const json = await resp.json();
      const info = extractSubscriberFromChannelBrowse(json);
      channelSubCache.set(channelId, { ts: Date.now(), data: info });
      return info;
    }
  } catch {
    // Ignore individual channel fetch timeout
  }
  return { subscriberCount: 0, subscriberCountText: '' };
}

async function enrichVideosWithChannelSubscribers(videos = [], youtubeApiKey = '') {
  if (!Array.isArray(videos) || videos.length === 0) return [];
  const uniqueChannelIds = Array.from(
    new Set(videos.map((v) => v && v.channelId).filter((id) => typeof id === 'string' && id.trim().length > 0))
  );
  if (uniqueChannelIds.length === 0) return videos;

  const subMap = new Map();
  const missingIds = [];
  for (const cid of uniqueChannelIds) {
    const cached = channelSubCache.get(cid);
    if (cached && Date.now() - cached.ts < CHANNEL_SUB_CACHE_TTL_MS) {
      subMap.set(cid, cached.data);
    } else {
      missingIds.push(cid);
    }
  }

  const cleanKey = String(youtubeApiKey || '').trim();
  if (missingIds.length > 0 && cleanKey) {
    // Fast batch lookup via YouTube Data API v3 (50 channels per request)
    for (let i = 0; i < missingIds.length; i += 50) {
      const chunk = missingIds.slice(i, i + 50);
      try {
        const rotated = await apiKeyPool.runWithKeyRotation('youtube', cleanKey, async (activeKey) => {
          const params = new URLSearchParams({
            part: 'statistics',
            id: chunk.join(','),
            maxResults: '50',
            key: activeKey,
          });
          const resp = await fetchWithTimeout(`https://www.googleapis.com/youtube/v3/channels?${params.toString()}`, {}, 8000);
          const json = await resp.json();
          if (!resp.ok) {
            const msg = json?.error?.message || `HTTP ${resp.status}`;
            return { ok: false, rotate: apiKeyPool.isQuotaOrAuthFailure(resp.status, msg), error: msg };
          }
          return { ok: true, result: Array.isArray(json.items) ? json.items : [] };
        });
        if (rotated.ok && Array.isArray(rotated.result)) {
          for (const ch of rotated.result) {
            const st = ch.statistics || {};
            const hidden = Boolean(st.hiddenSubscriberCount);
            const count = hidden ? 0 : Number(st.subscriberCount || 0);
            const info = {
              subscriberCount: count,
              subscriberCountText: hidden
                ? 'Disembunyikan'
                : count > 0
                ? `${formatCompactNumber(count)} subscriber`
                : '',
            };
            channelSubCache.set(ch.id, { ts: Date.now(), data: info });
            subMap.set(ch.id, info);
          }
        }
      } catch {
        // Fall through to zero-key for remaining missing channels
      }
    }
  }

  const stillMissing = missingIds.filter((cid) => !subMap.has(cid));
  if (stillMissing.length > 0) {
    // Bounded concurrent pool (8 at a time) via Innertube browse
    const concurrency = 8;
    let cursor = 0;
    const worker = async () => {
      while (cursor < stillMissing.length) {
        const idx = cursor++;
        const cid = stillMissing[idx];
        const info = await fetchChannelSubscriberZeroKey(cid);
        subMap.set(cid, info);
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, stillMissing.length) }, () => worker()));
  }

  return videos.map((v) => {
    if (!v || !v.channelId) return v;
    const info = subMap.get(v.channelId);
    if (!info) return v;
    return {
      ...v,
      channelSubscriberCount: info.subscriberCount,
      channelSubscriberCountText: info.subscriberCountText || v.channelSubscriberCountText || '',
    };
  });
}

function sortItemsBySubscriber(items = [], subscriberSort = 'relevant', countField = 'channelSubscriberCount') {
  if (!Array.isArray(items) || items.length === 0) return items;
  if (subscriberSort !== 'most' && subscriberSort !== 'least') return items;

  return items
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const aCount = Number(a.item?.[countField] || 0);
      const bCount = Number(b.item?.[countField] || 0);
      const aKnown = Number.isFinite(aCount) && aCount > 0;
      const bKnown = Number.isFinite(bCount) && bCount > 0;

      if (aKnown && !bKnown) return -1;
      if (!aKnown && bKnown) return 1;
      if (!aKnown && !bKnown) return a.idx - b.idx;

      if (subscriberSort === 'most') {
        return bCount !== aCount ? bCount - aCount : a.idx - b.idx;
      }
      // subscriberSort === 'least' (smallest known subscriber count first)
      return aCount !== bCount ? aCount - bCount : a.idx - b.idx;
    })
    .map((entry) => entry.item);
}

async function searchVideos(opts = {}) {
  const maxResults = Math.max(1, Math.min(50, Number(opts.maxResults || 50)));
  const subscriberSort = ['relevant', 'most', 'least'].includes(opts.subscriberSort)
    ? opts.subscriberSort
    : 'relevant';
  const autoRefineKeyword = opts.autoRefineKeyword !== false;
  const rawKeyword = String(opts.keyword || '').trim();
  const region = String(opts.region || 'ID');
  const categoryId = String(opts.categoryId || 'all');

  let effectiveKeyword = rawKeyword;
  let refinementInfo = {
    original: rawKeyword,
    refined: rawKeyword,
    wasRefined: false,
    wasTranslated: false,
    reason: '',
  };

  if (rawKeyword && autoRefineKeyword) {
    refinementInfo = await refineResearchKeyword({
      keyword: rawKeyword,
      region,
      categoryId,
      autoRefine: true,
    });
    effectiveKeyword = refinementInfo.refined || rawKeyword;
  }

  const cleanOpts = {
    keyword: effectiveKeyword,
    region,
    categoryId,
    duration: String(opts.duration || 'all'),
    uploadTime: String(opts.uploadTime || 'any'),
    order: String(opts.order || 'relevance'),
    mode: opts.mode === 'live' ? 'live' : 'trending',
    maxResults,
    youtubeApiKey: String(opts.youtubeApiKey || '').trim(),
  };

  const finalizeResponse = async (engine, rawVideos, warning = null) => {
    let finalVideos = Array.isArray(rawVideos) ? rawVideos : [];
    // Enrich channel subscriber counts when sorting by subscriber OR when YouTube Data API key is available (single fast batch call)
    if (finalVideos.length > 0 && (subscriberSort !== 'relevant' || cleanOpts.youtubeApiKey)) {
      finalVideos = await enrichVideosWithChannelSubscribers(finalVideos, cleanOpts.youtubeApiKey);
    }
    if (subscriberSort !== 'relevant') {
      finalVideos = sortItemsBySubscriber(finalVideos, subscriberSort, 'channelSubscriberCount');
    }
    return {
      success: true,
      engine,
      ...(warning ? { warning } : {}),
      effectiveKeyword,
      keywordRefined: refinementInfo.wasRefined,
      keywordTranslated: refinementInfo.wasTranslated,
      refinementNote: refinementInfo.reason || '',
      subscriberSort,
      videos: finalVideos,
    };
  };

  if (cleanOpts.youtubeApiKey) {
    const rotatedYt = await apiKeyPool.runWithKeyRotation('youtube', cleanOpts.youtubeApiKey, async (activeKey) => {
      try {
        const apiResults = await searchVideosViaDataApi({ ...cleanOpts, youtubeApiKey: activeKey });
        return { ok: true, result: apiResults };
      } catch (apiErr) {
        const msg = apiErr?.message || 'YouTube API error';
        return {
          ok: false,
          rotate: apiKeyPool.isQuotaOrAuthFailure(apiErr?.status || 0, msg),
          error: msg,
        };
      }
    });
    if (rotatedYt.ok && Array.isArray(rotatedYt.result) && rotatedYt.result.length > 0) {
      const slotNote = rotatedYt.totalKeys > 1 ? ` (Key #${rotatedYt.usedSlot}/${rotatedYt.totalKeys})` : '';
      return finalizeResponse(`YouTube Data API v3${slotNote}`, rotatedYt.result);
    }
    if (!rotatedYt.ok) {
      const fallback = await searchVideosZeroKey(cleanOpts);
      return finalizeResponse(
        'YouTube Realtime Search (Fallback)',
        fallback.videos,
        fallback.warning || `YouTube API Key dilewati (${rotatedYt.error}), memakai pencarian realtime langsung.`
      );
    }
  }

  const zeroRes = await searchVideosZeroKey(cleanOpts);
  return finalizeResponse('YouTube Realtime Search', zeroRes.videos, zeroRes.warning || null);
}

async function searchChannels({
  keyword = '',
  region = 'WORLDWIDE',
  maxResults = 30,
  youtubeApiKey = '',
  subscriberSort = 'relevant',
  autoRefineKeyword = true,
}) {
  const rawQ = String(keyword || '').trim();
  if (!rawQ) {
    throw new Error('Masukkan kata kunci niche terlebih dahulu (contoh: Tutorial Coding, Lofi Music).');
  }

  let q = rawQ;
  let refinementInfo = {
    original: rawQ,
    refined: rawQ,
    wasRefined: false,
    wasTranslated: false,
    reason: '',
  };
  if (autoRefineKeyword) {
    refinementInfo = await refineResearchKeyword({
      keyword: rawQ,
      region,
      categoryId: 'all',
      autoRefine: true,
    });
    q = refinementInfo.refined || rawQ;
  }

  const cleanSubSort = ['relevant', 'most', 'least'].includes(subscriberSort) ? subscriberSort : 'relevant';
  const cleanKey = String(youtubeApiKey || '').trim();
  const isWorldwide = !region || region === 'WORLDWIDE';

  if (cleanKey) {
    const rotatedCh = await apiKeyPool.runWithKeyRotation('youtube', cleanKey, async (activeKey) => {
      const sParams = new URLSearchParams({
        part: 'snippet',
        type: 'channel',
        maxResults: String(Math.min(30, maxResults)),
        q,
        key: activeKey,
      });
      if (!isWorldwide) sParams.set('regionCode', region);
      const sResp = await fetch(`https://www.googleapis.com/youtube/v3/search?${sParams.toString()}`);
      const sJson = await sResp.json();
      if (!sResp.ok) {
        const msg = sJson?.error?.message || `YouTube API error ${sResp.status}`;
        return { ok: false, status: sResp.status, rotate: apiKeyPool.isQuotaOrAuthFailure(sResp.status, msg), error: msg };
      }
      const ids = (sJson.items || []).map((i) => i.id?.channelId).filter(Boolean);
      if (ids.length === 0) return { ok: true, result: [] };
      const cParams = new URLSearchParams({
        part: 'snippet,statistics',
        id: ids.join(','),
        maxResults: '30',
        key: activeKey,
      });
      const cResp = await fetch(`https://www.googleapis.com/youtube/v3/channels?${cParams.toString()}`);
      const cJson = await cResp.json();
      if (!cResp.ok) {
        const msg = cJson?.error?.message || `YouTube channels error ${cResp.status}`;
        return { ok: false, status: cResp.status, rotate: apiKeyPool.isQuotaOrAuthFailure(cResp.status, msg), error: msg };
      }
      return { ok: true, result: Array.isArray(cJson.items) ? cJson.items : [] };
    });

    if (rotatedCh.ok && Array.isArray(rotatedCh.result) && rotatedCh.result.length > 0) {
      let channels = rotatedCh.result.map((ch) => {
        const sn = ch.snippet || {};
        const st = ch.statistics || {};
        const thumbs = sn.thumbnails || {};
        const subs = Number(st.subscriberCount || 0);
        return {
          channelId: ch.id,
          title: sn.title || 'YouTube Channel',
          handle: sn.customUrl || '',
          url: `https://www.youtube.com/channel/${ch.id}`,
          avatar: thumbs.high?.url || thumbs.medium?.url || thumbs.default?.url || '',
          description: (sn.description || '').slice(0, 260),
          subscriberCountText: st.hiddenSubscriberCount ? 'Disembunyikan' : `${formatCompactNumber(subs)} subscriber`,
          subscriberCount: subs,
          videoCountText: `${formatCompactNumber(st.videoCount)} video`,
          viewCountText: `${formatCompactNumber(st.viewCount)} total views`,
          country: sn.country || '',
          verified: false,
        };
      });
      channels = sortItemsBySubscriber(channels, cleanSubSort, 'subscriberCount');
      const slotNote = rotatedCh.totalKeys > 1 ? ` (Key #${rotatedCh.usedSlot}/${rotatedCh.totalKeys})` : '';
      return {
        success: true,
        engine: `YouTube Data API v3${slotNote}`,
        effectiveKeyword: q,
        keywordRefined: refinementInfo.wasRefined,
        keywordTranslated: refinementInfo.wasTranslated,
        refinementNote: refinementInfo.reason || '',
        subscriberSort: cleanSubSort,
        channels,
      };
    }
  }

  const gl = !isWorldwide ? region : 'US';
  const hl = !isWorldwide ? getRegionLanguage(gl) : 'en';
  const reqHeaders = buildRegionHeaders(gl, hl);
  const sp = buildYouTubeSearchSp({ type: 'channel' });

  const deduped = [];
  const seen = new Set();
  try {
    const cResp = await fetch('https://www.youtube.com/youtubei/v1/search', {
      method: 'POST',
      headers: {
        ...reqHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: '2.20250101.00.00',
            hl,
            gl,
          },
        },
        query: q,
        params: sp,
      }),
    });
    if (cResp.ok) {
      const cJson = await cResp.json();
      const { items } = collectRenderersFromSearchData(cJson, 'channel');
      for (const ch of items) {
        if (!ch.channelId || seen.has(ch.channelId)) continue;
        seen.add(ch.channelId);
        deduped.push(ch);
        if (deduped.length >= maxResults) break;
      }
    }
  } catch {
    // Fallback below
  }

  if (deduped.length === 0) {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=${encodeURIComponent(sp)}&gl=${encodeURIComponent(gl)}&hl=${encodeURIComponent(hl)}`;
    const resp = await fetch(url, { headers: reqHeaders });
    if (!resp.ok) throw new Error(`Gagal mencari channel niche (HTTP ${resp.status})`);
    const html = await resp.text();
    const initialData = extractJsonAfterMarker(html, 'var ytInitialData =') || extractJsonAfterMarker(html, 'ytInitialData =');
    if (!initialData) throw new Error('Gagal membaca daftar channel dari YouTube.');

    const { items } = collectRenderersFromSearchData(initialData, 'channel');
    for (const ch of items) {
      if (!ch.channelId || seen.has(ch.channelId)) continue;
      seen.add(ch.channelId);
      deduped.push(ch);
      if (deduped.length >= maxResults) break;
    }
  }

  const sortedChannels = sortItemsBySubscriber(deduped, cleanSubSort, 'subscriberCount');
  return {
    success: true,
    engine: 'YouTube Realtime Search',
    effectiveKeyword: q,
    keywordRefined: refinementInfo.wasRefined,
    keywordTranslated: refinementInfo.wasTranslated,
    refinementNote: refinementInfo.reason || '',
    subscriberSort: cleanSubSort,
    channels: sortedChannels,
  };
}

async function getVideoComments({ videoId, youtubeApiKey = '', maxResults = 25 }) {
  const cleanKey = String(youtubeApiKey || '').trim();
  if (cleanKey) {
    const rotatedCmt = await apiKeyPool.runWithKeyRotation('youtube', cleanKey, async (activeKey) => {
      const params = new URLSearchParams({
        part: 'snippet',
        videoId,
        order: 'relevance',
        maxResults: String(Math.min(40, maxResults)),
        textFormat: 'plainText',
        key: activeKey,
      });
      const resp = await fetch(`https://www.googleapis.com/youtube/v3/commentThreads?${params.toString()}`);
      const json = await resp.json();
      if (resp.ok && Array.isArray(json.items)) {
        return {
          ok: true,
          result: json.items.map((item) => {
            const top = item.snippet?.topLevelComment?.snippet || {};
            return {
              author: top.authorDisplayName || 'Penonton',
              text: top.textDisplay || '',
              likes: Number(top.likeCount || 0),
              publishedText: top.publishedAt ? new Date(top.publishedAt).toLocaleDateString('id-ID') : '',
            };
          }),
        };
      }
      const msg = json?.error?.message || `YouTube comments error ${resp.status}`;
      return { ok: false, status: resp.status, rotate: apiKeyPool.isQuotaOrAuthFailure(resp.status, msg), error: msg };
    });
    if (rotatedCmt.ok && Array.isArray(rotatedCmt.result)) {
      return rotatedCmt.result;
    }
  }

  // Zero-key best-effort comment continuation fetch from watch page
  try {
    const resp = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=id`, {
      headers: DESKTOP_HEADERS,
    });
    if (!resp.ok) return [];
    const html = await resp.text();
    const initialData = extractJsonAfterMarker(html, 'var ytInitialData =') || extractJsonAfterMarker(html, 'ytInitialData =');
    const apiKey = extractYtCfgValue(html, 'INNERTUBE_API_KEY');
    const clientVersion = extractYtCfgValue(html, 'INNERTUBE_CLIENT_VERSION') || '2.20250101.00.00';
    if (!initialData || !apiKey) return [];

    // Find comments continuation token
    let commentToken = null;
    const findToken = (node) => {
      if (!node || typeof node !== 'object' || commentToken) return;
      if (Array.isArray(node)) {
        for (const el of node) findToken(el);
        return;
      }
      if (
        node.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token &&
        JSON.stringify(node).includes('comments')
      ) {
        commentToken = node.continuationItemRenderer.continuationEndpoint.continuationCommand.token;
        return;
      }
      if (node.reloadContinuationItemsCommand?.slot === 'RELOAD_CONTINUATION_SLOT_BODY' &&
          node.continuationEndpoint?.continuationCommand?.token) {
        commentToken = node.continuationEndpoint.continuationCommand.token;
      }
      for (const k of Object.keys(node)) {
        if (k === 'responseContext') continue;
        findToken(node[k]);
      }
    };
    findToken(initialData);

    if (!commentToken) {
      // Try finding any continuation token inside engagementPanels or twoColumnWatchNextResults
      const str = JSON.stringify(initialData);
      const m = str.match(/"targetId":"engagement-panel-comments-section"[\s\S]{0,1200}?"token":"([^"]+)"/);
      if (m) commentToken = m[1];
    }
    if (!commentToken) return [];

    const cResp = await fetch(`https://www.youtube.com/youtubei/v1/next?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { ...DESKTOP_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB', clientVersion, hl: 'id', gl: 'ID' } },
        continuation: commentToken,
      }),
    });
    if (!cResp.ok) return [];
    const cJson = await cResp.json();
    const comments = [];
    const collectComments = (node) => {
      if (!node || typeof node !== 'object' || comments.length >= maxResults) return;
      if (Array.isArray(node)) {
        for (const el of node) collectComments(el);
        return;
      }
      if (node.commentEntityPayload) {
        const p = node.commentEntityPayload;
        const text = p.properties?.content?.content || '';
        if (text) {
          comments.push({
            author: p.author?.displayName || 'Penonton',
            text,
            likes: parseViewTextToNumber(p.toolbar?.likeCountNotliked || '0'),
            publishedText: p.properties?.publishedTime || '',
          });
        }
        return;
      }
      if (node.commentRenderer) {
        const cr = node.commentRenderer;
        const text = getTextFromRuns(cr.contentText);
        if (text) {
          comments.push({
            author: getTextFromRuns(cr.authorText) || 'Penonton',
            text,
            likes: parseViewTextToNumber(getTextFromRuns(cr.voteCount)),
            publishedText: getTextFromRuns(cr.publishedTimeText),
          });
        }
        return;
      }
      for (const k of Object.keys(node)) {
        if (k === 'responseContext') continue;
        collectComments(node[k]);
      }
    };
    collectComments(cJson);
    return comments;
  } catch {
    return [];
  }
}

async function getChannelTopVideos({ channelId, youtubeApiKey = '' }) {
  const cleanKey = String(youtubeApiKey || '').trim();
  if (cleanKey && channelId) {
    const rotatedTop = await apiKeyPool.runWithKeyRotation('youtube', cleanKey, async (activeKey) => {
      const sParams = new URLSearchParams({
        part: 'snippet',
        channelId,
        type: 'video',
        order: 'viewCount',
        maxResults: '12',
        key: activeKey,
      });
      const resp = await fetch(`https://www.googleapis.com/youtube/v3/search?${sParams.toString()}`);
      const json = await resp.json();
      if (resp.ok && Array.isArray(json.items)) {
        return {
          ok: true,
          result: json.items.map((i) => ({
            videoId: i.id?.videoId || '',
            title: i.snippet?.title || '',
            publishedAt: i.snippet?.publishedAt || '',
          })),
        };
      }
      const msg = json?.error?.message || `YouTube channel videos error ${resp.status}`;
      return { ok: false, status: resp.status, rotate: apiKeyPool.isQuotaOrAuthFailure(resp.status, msg), error: msg };
    });
    if (rotatedTop.ok && Array.isArray(rotatedTop.result)) {
      return rotatedTop.result;
    }
  }

  try {
    if (!channelId) return [];
    const resp = await fetch(`https://www.youtube.com/channel/${encodeURIComponent(channelId)}/videos?hl=id`, {
      headers: DESKTOP_HEADERS,
    });
    if (!resp.ok) return [];
    const html = await resp.text();
    const initialData = extractJsonAfterMarker(html, 'var ytInitialData =') || extractJsonAfterMarker(html, 'ytInitialData =');
    if (!initialData) return [];
    const vids = [];
    const walk = (node) => {
      if (!node || typeof node !== 'object' || vids.length >= 12) return;
      if (Array.isArray(node)) {
        for (const el of node) walk(el);
        return;
      }
      if (node.videoRenderer) {
        const v = normalizeVideoRenderer(node.videoRenderer);
        if (v) vids.push(v);
        return;
      }
      for (const k of Object.keys(node)) {
        if (k === 'responseContext') continue;
        walk(node[k]);
      }
    };
    walk(initialData);
    return vids;
  } catch {
    return [];
  }
}

function parseJson3Captions(json3Data) {
  const events = Array.isArray(json3Data?.events) ? json3Data.events : [];
  const lines = [];
  for (const ev of events) {
    if (!Array.isArray(ev.segs)) continue;
    const text = ev.segs
      .map((s) => s.utf8 || '')
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;
    const startSec = Number(ev.tStartMs || 0) / 1000;
    const durSec = Number(ev.dDurationMs || 2000) / 1000;
    lines.push({
      startSec,
      endSec: startSec + durSec,
      startFormatted: formatSeconds(startSec),
      text,
    });
  }
  return lines;
}

function parseXmlCaptions(xmlStr) {
  const lines = [];
  const regex = /<text\s+start="([^"]+)"(?:\s+dur="([^"]+)")?[^>]*>([\s\S]*?)<\/text>/g;
  let m;
  while ((m = regex.exec(xmlStr)) !== null) {
    const startSec = parseFloat(m[1]) || 0;
    const durSec = parseFloat(m[2]) || 2;
    const raw = m[3]
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!raw) continue;
    lines.push({
      startSec,
      endSec: startSec + durSec,
      startFormatted: formatSeconds(startSec),
      text: raw,
    });
  }
  return lines;
}

async function getVideoTranscript({ videoId, youtubeCookie = '', lang = 'id' }) {
  if (!videoId) throw new Error('Video ID tidak valid.');
  const headers = { ...DESKTOP_HEADERS };
  if (youtubeCookie && youtubeCookie.trim()) {
    headers.Cookie = youtubeCookie.trim();
  }

  let captionTracks = [];

  // Method 1: Parse watch HTML ytInitialPlayerResponse
  try {
    const resp = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=id`, { headers });
    if (resp.ok) {
      const html = await resp.text();
      const playerResp =
        extractJsonAfterMarker(html, 'var ytInitialPlayerResponse =') ||
        extractJsonAfterMarker(html, 'ytInitialPlayerResponse =');
      const tracks = playerResp?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
      if (Array.isArray(tracks) && tracks.length > 0) {
        captionTracks = tracks;
      }
    }
  } catch {
    // Fallback below
  }

  // Method 2: @distube/ytdl-core getInfo fallback
  if (captionTracks.length === 0 && YtdlClass) {
    try {
      const ytdl = createYtdlInstance(youtubeCookie);
      const info = await ytdl.getInfo(`https://www.youtube.com/watch?v=${videoId}`);
      const tracks = info?.player_response?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
      if (Array.isArray(tracks) && tracks.length > 0) {
        captionTracks = tracks;
      }
    } catch {
      // Handled below
    }
  }

  if (captionTracks.length === 0) {
    return {
      success: false,
      error:
        'Transkrip / Subtitle tidak tersedia pada video ini, atau YouTube membatasi ekstraksi caption dari server cloud. Jika berjalan di versi desktop PC (.exe) atau memakai YouTube Cookie di Pengaturan, transkrip video ber-subtitle dapat diambil langsung.',
      lines: [],
      fullText: '',
    };
  }

  const preferred =
    captionTracks.find((t) => (t.languageCode || '').startsWith(lang)) ||
    captionTracks.find((t) => (t.languageCode || '').startsWith('id')) ||
    captionTracks.find((t) => (t.languageCode || '').startsWith('en')) ||
    captionTracks[0];

  const baseUrl = preferred.baseUrl;
  let lines = [];

  try {
    const json3Resp = await fetch(`${baseUrl}&fmt=json3`, { headers });
    if (json3Resp.ok) {
      const text = await json3Resp.text();
      if (text.trim().startsWith('{')) {
        lines = parseJson3Captions(JSON.parse(text));
      } else {
        lines = parseXmlCaptions(text);
      }
    }
  } catch {
    // Fallback XML below
  }

  if (lines.length === 0) {
    const xmlResp = await fetch(baseUrl, { headers });
    if (xmlResp.ok) {
      const xmlText = await xmlResp.text();
      lines = parseXmlCaptions(xmlText);
    }
  }

  return {
    success: lines.length > 0,
    language: preferred.name?.simpleText || preferred.languageCode || 'Auto',
    availableLanguages: captionTracks.map((t) => ({
      code: t.languageCode,
      name: t.name?.simpleText || t.languageCode,
    })),
    lines,
    fullText: lines.map((l) => l.text).join(' '),
    error: lines.length === 0 ? 'Subtitle ditemukan namun isi teks transkrip kosong.' : undefined,
  };
}

const YT_CATEGORY_ID_MAP = {
  '1': 'Film & Animation',
  '2': 'Autos & Vehicles',
  '10': 'Music',
  '15': 'Pets & Animals',
  '17': 'Sports',
  '18': 'Short Movies',
  '19': 'Travel & Events',
  '20': 'Gaming',
  '22': 'People & Blogs',
  '23': 'Comedy',
  '24': 'Entertainment',
  '25': 'News & Politics',
  '26': 'Howto & Style',
  '27': 'Education',
  '28': 'Science & Technology',
  '29': 'Nonprofits & Activism',
};

function parseDescriptionChapters(descriptionText = '') {
  const chapters = [];
  const seenSec = new Set();
  const lines = String(descriptionText || '').split(/\r?\n/);
  const regex = /(?:^|[\s[\]()•-])((?:\d{1,2}:)?\d{1,2}:\d{2})(?:[\s[\]()•:-]+)(.+)$/;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const m = line.match(regex);
    if (!m) continue;
    const timeText = m[1].trim();
    const title = m[2].replace(/^[\s\-–—:|]+/, '').trim();
    if (!title) continue;
    const startSec = parseDurationTextToSec(timeText);
    if (seenSec.has(startSec)) continue;
    seenSec.add(startSec);
    chapters.push({ timeText, startSec, title });
    if (chapters.length >= 60) break;
  }
  return chapters;
}

function extractHashtagsFromText(text = '') {
  const matches = String(text || '').match(/#[\p{L}\p{N}_]{2,40}/gu) || [];
  return Array.from(new Set(matches.map((h) => h.trim()))).slice(0, 25);
}

function extractUrlsFromText(text = '') {
  const matches = String(text || '').match(/https?:\/\/[^\s<>"')]+/gi) || [];
  return Array.from(new Set(matches.map((u) => u.replace(/[.,;!?]+$/, '')))).slice(0, 15);
}

function splitChannelKeywords(raw = '') {
  const str = String(raw || '').trim();
  if (!str) return [];
  const results = [];
  const regex = /"([^"]+)"|([^\s,]+)/g;
  let m;
  while ((m = regex.exec(str)) !== null) {
    const kw = (m[1] || m[2] || '').trim();
    if (kw && !results.includes(kw)) results.push(kw);
  }
  return results.slice(0, 30);
}

const ID_DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const ID_MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function hasExactClockTime(str = '') {
  return /T\d{2}:\d{2}/.test(String(str || ''));
}

function formatPublishDateDetails(rawDateStr = '', fallbackRelativeText = '') {
  const raw = String(rawDateStr || '').trim();
  if (!raw) {
    return {
      publishDateFormatted: fallbackRelativeText || 'Tanggal tidak tersedia',
      publishTimeWib: 'Jam tidak dipublikasikan YouTube',
      publishTimeDetail: '',
      publishTimePeriod: '',
      publishHasExactTime: false,
    };
  }

  const exactClock = hasExactClockTime(raw);
  // Date-only YYYY-MM-DD (no clock time provided by YouTube)
  const dateOnlyMatch = !exactClock && raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const monthIdx = Number(dateOnlyMatch[2]) - 1;
    const dayNum = Number(dateOnlyMatch[3]);
    const utcDate = new Date(Date.UTC(year, monthIdx, dayNum, 12, 0, 0));
    const dayName = ID_DAYS[utcDate.getUTCDay()] || '';
    const monthName = ID_MONTHS[monthIdx] || '';
    return {
      publishDateFormatted: `${dayName}, ${dayNum} ${monthName} ${year}`,
      publishTimeWib: 'Jam spesifik tidak dipublikasikan',
      publishTimeDetail: 'YouTube hanya menampilkan tanggal publikasi untuk video ini',
      publishTimePeriod: '',
      publishHasExactTime: false,
    };
  }

  const ts = Date.parse(raw);
  if (Number.isNaN(ts)) {
    return {
      publishDateFormatted: raw || fallbackRelativeText || '-',
      publishTimeWib: 'Jam tidak tersedia',
      publishTimeDetail: '',
      publishTimePeriod: '',
      publishHasExactTime: false,
    };
  }

  // Convert UTC epoch explicitly to WIB (UTC+7), WITA (UTC+8), WIT (UTC+9)
  const wibDate = new Date(ts + 7 * 3600 * 1000);
  const witaDate = new Date(ts + 8 * 3600 * 1000);
  const witDate = new Date(ts + 9 * 3600 * 1000);

  const dayName = ID_DAYS[wibDate.getUTCDay()] || '';
  const dayNum = wibDate.getUTCDate();
  const monthName = ID_MONTHS[wibDate.getUTCMonth()] || '';
  const year = wibDate.getUTCFullYear();

  const hWib = wibDate.getUTCHours();
  const mWib = wibDate.getUTCMinutes();
  const hWita = witaDate.getUTCHours();
  const mWita = witaDate.getUTCMinutes();
  const hWit = witDate.getUTCHours();
  const mWit = witDate.getUTCMinutes();

  let period = 'Malam (Prime Time)';
  if (hWib >= 5 && hWib <= 10) period = 'Pagi (05:00–10:59 WIB)';
  else if (hWib >= 11 && hWib <= 14) period = 'Siang (11:00–14:59 WIB)';
  else if (hWib >= 15 && hWib <= 17) period = 'Sore / Pulang Kerja (15:00–17:59 WIB)';
  else if (hWib >= 18 && hWib <= 21) period = 'Prime Time Malam (18:00–21:59 WIB)';
  else period = 'Larut Malam / Dini Hari (22:00–04:59 WIB)';

  return {
    publishDateFormatted: `${dayName}, ${dayNum} ${monthName} ${year}`,
    publishTimeWib: `Pukul ${pad2(hWib)}:${pad2(mWib)} WIB`,
    publishTimeDetail: `${pad2(hWib)}:${pad2(mWib)} WIB · ${pad2(hWita)}:${pad2(mWita)} WITA · ${pad2(hWit)}:${pad2(mWit)} WIT`,
    publishTimePeriod: period,
    publishHasExactTime: true,
  };
}

function computeAgeDays(publishDateStr = '') {
  if (!publishDateStr) return 0;
  const ts = Date.parse(publishDateStr);
  if (Number.isNaN(ts)) return 0;
  return Math.max(1, Math.round((Date.now() - ts) / (24 * 3600 * 1000)));
}

async function getVideoDeepDetails({ videoId, youtubeApiKey = '', fallbackVideo = {} }) {
  const v = fallbackVideo || {};
  const details = {
    videoId: videoId || v.videoId || '',
    url: v.url || (videoId ? `https://www.youtube.com/watch?v=${videoId}` : ''),
    title: v.title || 'Video YouTube',
    fullDescription: v.descriptionSnippet || '',
    category: 'Umum / Tidak Ditentukan',
    publishDate: v.publishedText || '',
    publishDateFormatted: v.publishedText || '',
    publishTimeWib: '',
    publishTimeDetail: '',
    publishTimePeriod: '',
    publishHasExactTime: false,
    ageDays: 0,
    viewsPerDay: 0,
    viewCount: Number(v.viewCount || 0),
    viewCountText: v.viewCountText || '0 x ditonton',
    likeCount: Number(v.likeCount || 0),
    commentCount: Number(v.commentCount || 0),
    engagementRateText: '0.00%',
    likesPer1kText: '0.0',
    durationSec: Number(v.durationSec || 0),
    durationText: v.durationText || '00:00',
    tags: Array.isArray(v.tags) ? [...v.tags] : [],
    hashtags: [],
    chapters: [],
    captionLanguages: [],
    maxResolutionLabel: 'HD',
    fpsLabel: '30 fps',
    definition: 'HD',
    isLiveContent: Boolean(v.isLive),
    isFamilySafe: null,
    channelTitle: v.channelTitle || 'YouTube Creator',
    channelHandle: '',
    channelUrl: v.channelUrl || '',
    channelSubscribersText: '',
    channelVerified: false,
    externalLinks: [],
    loudnessDb: '',
    thumbnailUrl: v.thumbnail || '',
  };

  if (!details.videoId) return details;

  let bestPublishCandidate = '';
  const considerPublishCandidate = (val) => {
    const s = String(val || '').trim();
    if (!s) return;
    if (!bestPublishCandidate) {
      bestPublishCandidate = s;
      return;
    }
    // Always prefer full ISO timestamp with exact clock time over date-only string
    if (hasExactClockTime(s) && !hasExactClockTime(bestPublishCandidate)) {
      bestPublishCandidate = s;
    }
  };

  // 1. Parse YouTube watch page (works with zero API key & always exposes creator `keywords` tags, loudness, streamingData, microformat)
  try {
    const resp = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(details.videoId)}&hl=id`, {
      headers: DESKTOP_HEADERS,
    });
    if (resp.ok) {
      const html = await resp.text();
      const playerResp =
        extractJsonAfterMarker(html, 'var ytInitialPlayerResponse =') ||
        extractJsonAfterMarker(html, 'ytInitialPlayerResponse =');
      const initialData =
        extractJsonAfterMarker(html, 'var ytInitialData =') ||
        extractJsonAfterMarker(html, 'ytInitialData =');

      const vd = playerResp?.videoDetails || {};
      const mf = playerResp?.microformat?.playerMicroformatRenderer || {};

      if (vd.title) details.title = vd.title;
      if (vd.shortDescription) details.fullDescription = vd.shortDescription;
      if (Array.isArray(vd.keywords) && vd.keywords.length > 0) {
        details.tags = Array.from(new Set([...vd.keywords, ...details.tags])).slice(0, 40);
      }
      if (vd.viewCount) details.viewCount = Math.max(details.viewCount, Number(vd.viewCount) || 0);
      if (vd.lengthSeconds) details.durationSec = Math.max(details.durationSec, Number(vd.lengthSeconds) || 0);
      if (vd.author) details.channelTitle = vd.author;
      if (typeof vd.isLiveContent === 'boolean') details.isLiveContent = vd.isLiveContent;

      // Capture highest-resolution original thumbnail URL from watch page metadata
      const pageThumbs = [
        ...(Array.isArray(vd.thumbnail?.thumbnails) ? vd.thumbnail.thumbnails : []),
        ...(Array.isArray(mf.thumbnail?.thumbnails) ? mf.thumbnail.thumbnails : []),
      ].filter((t) => t && t.url);
      if (pageThumbs.length > 0) {
        pageThumbs.sort((a, b) => (Number(b.width || 0) * Number(b.height || 0)) - (Number(a.width || 0) * Number(a.height || 0)));
        details.thumbnailUrl = pageThumbs[0].url;
      } else {
        const ogImg = html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i);
        if (ogImg?.[1]) details.thumbnailUrl = ogImg[1];
      }

      if (mf.category) details.category = mf.category;
      considerPublishCandidate(mf.publishDate);
      considerPublishCandidate(mf.uploadDate);
      const metaDatePub = html.match(/<meta\s+itemprop="datePublished"\s+content="([^"]+)"/i);
      const metaUpload = html.match(/<meta\s+itemprop="uploadDate"\s+content="([^"]+)"/i);
      if (metaDatePub?.[1]) considerPublishCandidate(metaDatePub[1]);
      if (metaUpload?.[1]) considerPublishCandidate(metaUpload[1]);
      if (bestPublishCandidate) {
        details.publishDate = bestPublishCandidate;
      }
      if (typeof mf.isFamilySafe === 'boolean') {
        details.isFamilySafe = mf.isFamilySafe;
      }

      const audioCfg = playerResp?.playerConfig?.audioConfig;
      if (audioCfg && typeof audioCfg.loudnessDb === 'number') {
        details.loudnessDb = `${audioCfg.loudnessDb.toFixed(1)} dB`;
      }

      const tracks = playerResp?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
      if (Array.isArray(tracks) && tracks.length > 0) {
        details.captionLanguages = Array.from(
          new Set(tracks.map((t) => t.name?.simpleText || t.languageCode).filter(Boolean))
        ).slice(0, 15);
      }

      const allFmts = [
        ...(Array.isArray(playerResp?.streamingData?.adaptiveFormats) ? playerResp.streamingData.adaptiveFormats : []),
        ...(Array.isArray(playerResp?.streamingData?.formats) ? playerResp.streamingData.formats : []),
      ];
      let maxHeight = 0;
      let maxFps = 0;
      for (const f of allFmts) {
        if (f.height && f.height > maxHeight) maxHeight = f.height;
        if (f.fps && f.fps > maxFps) maxFps = f.fps;
      }
      if (maxHeight > 0) {
        details.maxResolutionLabel = maxHeight >= 2160 ? '4K (2160p)' : maxHeight >= 1440 ? '2K (1440p)' : `${maxHeight}p`;
        details.definition = maxHeight >= 720 ? 'HD / Full HD+' : 'SD';
      }
      if (maxFps > 0) {
        details.fpsLabel = `${maxFps} fps`;
      }

      // Extract exact likeCount, subscriberCount, verified badge, and comment count from ytInitialData
      if (initialData) {
        const primary = initialData?.contents?.twoColumnWatchNextResults?.results?.results?.contents || [];
        for (const item of primary) {
          const vpi = item.videoPrimaryInfoRenderer;
          if (vpi) {
            const topBtns = vpi.videoActions?.menuRenderer?.topLevelButtons || [];
            for (const b of topBtns) {
              const likeModel =
                b.segmentedLikeDislikeButtonViewModel?.likeButtonViewModel?.likeButtonViewModel?.toggleButtonViewModel
                  ?.toggleButtonViewModel?.defaultButtonViewModel?.buttonViewModel;
              if (likeModel?.accessibilityText || likeModel?.title) {
                const rawLike = likeModel.title || likeModel.accessibilityText || '';
                const parsedLike = parseViewTextToNumber(rawLike);
                if (parsedLike > details.likeCount) details.likeCount = parsedLike;
              }
            }
          }
          const vsi = item.videoSecondaryInfoRenderer;
          if (vsi) {
            const owner = vsi.owner?.videoOwnerRenderer;
            if (owner) {
              const subTxt = getTextFromRuns(owner.subscriberCountText);
              if (subTxt) details.channelSubscribersText = subTxt;
              if (Array.isArray(owner.badges) && owner.badges.length > 0) details.channelVerified = true;
              const canonical = owner.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl || '';
              if (canonical.startsWith('/@')) details.channelHandle = canonical.slice(1);
              if (canonical && !details.channelUrl) details.channelUrl = `https://www.youtube.com${canonical}`;
            }
            const attributedDesc = vsi.attributedDescription?.content;
            if (attributedDesc && attributedDesc.length > details.fullDescription.length) {
              details.fullDescription = attributedDesc;
            }
          }
          const headerRenderer = item.itemSectionRenderer?.contents?.[0]?.commentsEntryPointHeaderRenderer;
          if (headerRenderer?.commentCount) {
            const cNum = parseViewTextToNumber(getTextFromRuns(headerRenderer.commentCount));
            if (cNum > details.commentCount) details.commentCount = cNum;
          }
        }
      }
    }
  } catch {
    // Best-effort watch page enrichment
  }

  // 2. Enrich with YouTube Data API v3 when user supplied youtubeApiKey
  const cleanKey = String(youtubeApiKey || '').trim();
  if (cleanKey) {
    const rotatedVid = await apiKeyPool.runWithKeyRotation('youtube', cleanKey, async (activeKey) => {
      const params = new URLSearchParams({
        part: 'snippet,contentDetails,statistics,topicDetails',
        id: details.videoId,
        key: activeKey,
      });
      const resp = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params.toString()}`);
      const json = await resp.json();
      if (!resp.ok) {
        const msg = json?.error?.message || `YouTube video detail error ${resp.status}`;
        return { ok: false, status: resp.status, rotate: apiKeyPool.isQuotaOrAuthFailure(resp.status, msg), error: msg };
      }
      return { ok: true, result: Array.isArray(json.items) ? json.items[0] || null : null };
    });
    const item = rotatedVid.ok ? rotatedVid.result : null;
    if (item) {
      const sn = item.snippet || {};
      const st = item.statistics || {};
      const cd = item.contentDetails || {};
      if (sn.title) details.title = sn.title;
      if (sn.description && sn.description.length >= details.fullDescription.length) {
        details.fullDescription = sn.description;
      }
      if (Array.isArray(sn.tags) && sn.tags.length > 0) {
        details.tags = Array.from(new Set([...sn.tags, ...details.tags])).slice(0, 40);
      }
      if (sn.categoryId && YT_CATEGORY_ID_MAP[sn.categoryId]) {
        details.category = YT_CATEGORY_ID_MAP[sn.categoryId];
      }
      if (sn.publishedAt) {
        considerPublishCandidate(sn.publishedAt);
        details.publishDate = bestPublishCandidate || sn.publishedAt;
      }
      if (st.viewCount) details.viewCount = Math.max(details.viewCount, Number(st.viewCount) || 0);
      if (st.likeCount) details.likeCount = Math.max(details.likeCount, Number(st.likeCount) || 0);
      if (st.commentCount) details.commentCount = Math.max(details.commentCount, Number(st.commentCount) || 0);
      if (cd.duration) details.durationSec = Math.max(details.durationSec, parseIsoDurationToSec(cd.duration));
      if (cd.definition) details.definition = String(cd.definition).toUpperCase();
      const apiThumb =
        sn.thumbnails?.maxres?.url ||
        sn.thumbnails?.standard?.url ||
        sn.thumbnails?.high?.url ||
        sn.thumbnails?.medium?.url ||
        sn.thumbnails?.default?.url;
      if (apiThumb) details.thumbnailUrl = apiThumb;
    }
  }

  if (details.durationSec > 0 && (!details.durationText || details.durationText === '00:00')) {
    details.durationText = formatSeconds(details.durationSec);
  }
  if (details.viewCount > 0) {
    details.viewCountText = `${formatCompactNumber(details.viewCount)} x ditonton`;
  }
  const formattedPub = formatPublishDateDetails(bestPublishCandidate || details.publishDate, v.publishedText || '');
  details.publishDateFormatted = formattedPub.publishDateFormatted;
  details.publishTimeWib = formattedPub.publishTimeWib;
  details.publishTimeDetail = formattedPub.publishTimeDetail;
  details.publishTimePeriod = formattedPub.publishTimePeriod;
  details.publishHasExactTime = formattedPub.publishHasExactTime;

  details.ageDays = computeAgeDays(bestPublishCandidate || details.publishDate);
  details.viewsPerDay = details.ageDays > 0 && details.viewCount > 0
    ? Math.round(details.viewCount / details.ageDays)
    : 0;

  if (details.viewCount > 0) {
    const er = ((details.likeCount + details.commentCount) / details.viewCount) * 100;
    details.engagementRateText = `${er.toFixed(2)}%`;
    details.likesPer1kText = `${((details.likeCount / details.viewCount) * 1000).toFixed(1)} like / 1K views`;
  }

  details.hashtags = extractHashtagsFromText(`${details.title}\n${details.fullDescription}`);
  details.chapters = parseDescriptionChapters(details.fullDescription);
  details.externalLinks = extractUrlsFromText(details.fullDescription);

  return details;
}

async function getChannelDeepDetails({ channelId, channelUrl = '', youtubeApiKey = '', fallbackChannel = {}, videos = [] }) {
  const ch = fallbackChannel || {};
  const details = {
    channelId: channelId || ch.channelId || '',
    title: ch.title || 'YouTube Channel',
    handle: ch.handle || '',
    url: ch.url || channelUrl || (channelId ? `https://www.youtube.com/channel/${channelId}` : ''),
    avatar: ch.avatar || '',
    bannerUrl: '',
    fullDescription: ch.description || '',
    country: ch.country || 'Tidak dicantumkan',
    joinedDateText: '',
    verified: Boolean(ch.verified),
    subscriberCount: Number(ch.subscriberCount || 0),
    subscriberCountText: ch.subscriberCountText || 'N/A',
    totalViewsText: ch.viewCountText || 'Tidak tersedia',
    totalVideosText: ch.videoCountText || 'Tidak tersedia',
    channelKeywords: [],
    externalLinks: [],
    avgViewsText: 'N/A',
    medianViewsText: 'N/A',
    viralSpikeRatioText: 'N/A',
    avgDurationText: 'N/A',
    uploadPatternSummary: 'Belum cukup data pola upload.',
  };

  if (!details.channelId && !details.url) return details;

  const cleanKey = String(youtubeApiKey || '').trim();
  if (cleanKey && details.channelId) {
    const rotatedChDet = await apiKeyPool.runWithKeyRotation('youtube', cleanKey, async (activeKey) => {
      const cParams = new URLSearchParams({
        part: 'snippet,statistics,brandingSettings',
        id: details.channelId,
        key: activeKey,
      });
      const resp = await fetch(`https://www.googleapis.com/youtube/v3/channels?${cParams.toString()}`);
      const json = await resp.json();
      if (!resp.ok) {
        const msg = json?.error?.message || `YouTube channel detail error ${resp.status}`;
        return { ok: false, status: resp.status, rotate: apiKeyPool.isQuotaOrAuthFailure(resp.status, msg), error: msg };
      }
      return { ok: true, result: Array.isArray(json.items) ? json.items[0] || null : null };
    });
    const item = rotatedChDet.ok ? rotatedChDet.result : null;
    if (item) {
      const sn = item.snippet || {};
      const st = item.statistics || {};
      const br = item.brandingSettings || {};
      if (sn.title) details.title = sn.title;
      if (sn.description) details.fullDescription = sn.description;
      if (sn.country) details.country = sn.country;
      if (sn.publishedAt) details.joinedDateText = new Date(sn.publishedAt).toLocaleDateString('id-ID', { year: 'numeric', month: 'long', day: 'numeric' });
      if (sn.customUrl) details.handle = sn.customUrl;
      if (st.subscriberCount) {
        details.subscriberCount = Number(st.subscriberCount) || details.subscriberCount;
        details.subscriberCountText = st.hiddenSubscriberCount
          ? 'Disembunyikan'
          : `${formatCompactNumber(details.subscriberCount)} subscriber`;
      }
      if (st.viewCount) details.totalViewsText = `${formatCompactNumber(st.viewCount)} total views`;
      if (st.videoCount) details.totalVideosText = `${formatCompactNumber(st.videoCount)} video`;
      if (br.channel?.keywords) details.channelKeywords = splitChannelKeywords(br.channel.keywords);
      if (br.image?.bannerExternalUrl) details.bannerUrl = br.image.bannerExternalUrl;
    }
  }

  // Zero-key / enrichment via /about page
  try {
    const aboutUrl = details.channelId
      ? `https://www.youtube.com/channel/${encodeURIComponent(details.channelId)}/about?hl=id`
      : `${details.url.replace(/\/$/, '')}/about?hl=id`;
    const resp = await fetch(aboutUrl, { headers: DESKTOP_HEADERS });
    if (resp.ok) {
      const html = await resp.text();
      const initialData = extractJsonAfterMarker(html, 'var ytInitialData =') || extractJsonAfterMarker(html, 'ytInitialData =');
      if (initialData) {
        const md = initialData?.metadata?.channelMetadataRenderer || {};
        if (md.description && md.description.length >= details.fullDescription.length) {
          details.fullDescription = md.description;
        }
        if (md.keywords) {
          const parsedKws = splitChannelKeywords(md.keywords);
          if (parsedKws.length > 0) {
            details.channelKeywords = Array.from(new Set([...details.channelKeywords, ...parsedKws])).slice(0, 30);
          }
        }
        if (!details.handle && md.vanityChannelUrl) {
          const m = md.vanityChannelUrl.match(/\/(@[^/?]+)/);
          if (m) details.handle = m[1];
        }
        const mdAvatars = Array.isArray(md.avatar?.thumbnails) ? md.avatar.thumbnails : [];
        if (mdAvatars.length > 0) {
          const bestAv = mdAvatars[mdAvatars.length - 1]?.url || '';
          if (bestAv) details.avatar = bestAv.startsWith('//') ? `https:${bestAv}` : bestAv;
        }
        if (!details.bannerUrl) {
          const hdrBannerSources =
            initialData?.header?.pageHeaderRenderer?.content?.pageHeaderViewModel?.banner?.imageBannerViewModel?.image?.sources ||
            initialData?.header?.c4TabbedHeaderRenderer?.banner?.thumbnails ||
            initialData?.header?.c4TabbedHeaderRenderer?.tvBanner?.thumbnails ||
            [];
          if (Array.isArray(hdrBannerSources) && hdrBannerSources.length > 0) {
            const bestBan = hdrBannerSources[hdrBannerSources.length - 1]?.url || '';
            if (bestBan) details.bannerUrl = bestBan.startsWith('//') ? `https:${bestBan}` : bestBan;
          }
        }

        // Walk for aboutChannelViewModel (joined date, country, views, videos, links)
        const walkAbout = (node) => {
          if (!node || typeof node !== 'object') return;
          if (Array.isArray(node)) {
            for (const el of node) walkAbout(el);
            return;
          }
          if (node.aboutChannelViewModel) {
            const ab = node.aboutChannelViewModel;
            if (ab.description && ab.description.length > details.fullDescription.length) {
              details.fullDescription = ab.description;
            }
            if (ab.country) details.country = ab.country;
            if (ab.joinedDateText?.content) details.joinedDateText = ab.joinedDateText.content;
            if (ab.viewCountText) details.totalViewsText = ab.viewCountText;
            if (ab.videoCountText) details.totalVideosText = ab.videoCountText;
            if (ab.subscriberCountText && (!details.subscriberCountText || details.subscriberCountText === 'N/A')) {
              details.subscriberCountText = ab.subscriberCountText;
            }
            if (Array.isArray(ab.links)) {
              const linkUrls = ab.links
                .map((l) => l.channelExternalLinkViewModel?.link?.content || '')
                .filter(Boolean);
              details.externalLinks = Array.from(new Set([...details.externalLinks, ...linkUrls])).slice(0, 15);
            }
            return;
          }
          for (const k of Object.keys(node)) {
            if (k === 'responseContext') continue;
            walkAbout(node[k]);
          }
        };
        walkAbout(initialData);
      }
    }
  } catch {
    // Ignore /about fetch error
  }

  details.externalLinks = Array.from(
    new Set([...details.externalLinks, ...extractUrlsFromText(details.fullDescription)])
  ).slice(0, 15);

  // Compute quantitative viral & duration patterns from sampled channel videos
  const validVideos = Array.isArray(videos) ? videos.filter(Boolean) : [];
  const viewNums = validVideos.map((v) => Number(v.viewCount || 0)).filter((n) => n > 0).sort((a, b) => a - b);
  if (viewNums.length > 0) {
    const sumViews = viewNums.reduce((a, b) => a + b, 0);
    const avg = Math.round(sumViews / viewNums.length);
    const mid = Math.floor(viewNums.length / 2);
    const median = viewNums.length % 2 === 0 ? Math.round((viewNums[mid - 1] + viewNums[mid]) / 2) : viewNums[mid];
    const maxV = viewNums[viewNums.length - 1];
    const ratio = median > 0 ? (maxV / median).toFixed(1) : '1.0';
    details.avgViewsText = `${formatCompactNumber(avg)} views / video`;
    details.medianViewsText = `${formatCompactNumber(median)} views`;
    details.viralSpikeRatioText = `${ratio}x lipat dari median (${formatCompactNumber(maxV)} top views)`;
  }

  const durNums = validVideos.map((v) => Number(v.durationSec || 0)).filter((n) => n > 0);
  if (durNums.length > 0) {
    const avgDur = Math.round(durNums.reduce((a, b) => a + b, 0) / durNums.length);
    details.avgDurationText = formatSeconds(avgDur);
    const longCount = durNums.filter((d) => d >= 1200).length;
    const midCount = durNums.filter((d) => d >= 480 && d < 1200).length;
    const shortCount = durNums.filter((d) => d < 240).length;
    if (longCount >= durNums.length / 2) {
      details.uploadPatternSummary = `Dominan Long-Form / Sesi Panjang (${longCount}/${durNums.length} video >= 20 menit, rata-rata ${details.avgDurationText}) — mengoptimalkan Total Watch Time & iklan mid-roll.`;
    } else if (shortCount >= durNums.length / 2) {
      details.uploadPatternSummary = `Dominan Short-Form / Fast Hook (${shortCount}/${durNums.length} video < 4 menit, rata-rata ${details.avgDurationText}) — fokus jangkauan cepat & replay tinggi.`;
    } else if (midCount >= durNums.length / 2) {
      details.uploadPatternSummary = `Sweet-Spot Mid-Form 8–20 menit (${midCount}/${durNums.length} video, rata-rata ${details.avgDurationText}) — ideal untuk retensi stabil & monetisasi berimbang.`;
    } else {
      details.uploadPatternSummary = `Format Campuran (rata-rata durasi ${details.avgDurationText}) dari ${validVideos.length} video sampel terbaru.`;
    }
  }

  return details;
}

function buildRecommendedUploadTimeText(category = '', titleOrKeyword = '', vd = {}) {
  const ctx = `${category || ''} ${titleOrKeyword || ''}`.toLowerCase();
  const actualInfo = vd && vd.publishDateFormatted
    ? (vd.publishHasExactTime
        ? `Video ini diupload pada ${vd.publishDateFormatted}, ${vd.publishTimeWib} (${vd.publishTimePeriod || 'WIB'}). `
        : `Video ini dipublikasikan pada ${vd.publishDateFormatted} (jam spesifik disembunyikan YouTube). `)
    : '';

  if (/\b(sleep|tidur|hujan|rain|lofi|ambient|relaksasi|relaxing|meditasi|asmr|sholawat)\b/.test(ctx)) {
    return `${actualInfo}Jadwal upload terbaik (WIB): Pukul 19:00–21:00 WIB (untuk konten pengantar tidur/malam agar terindeks sebelum puncak tidur 21:30–00:30 WIB) atau 07:00–09:00 WIB (untuk lofi/musik fokus kerja). Hari terbaik: Minggu malam, Senin, Kamis, dan Jumat. Tip: jadwalkan tayang 1–2 jam sebelum jam tidur/fokus audiens.`;
  }
  if (/\b(music|musik|lagu|song|dangdut|koplo|pop|dj|remix|karaoke)\b/.test(ctx)) {
    return `${actualInfo}Jadwal upload terbaik (WIB): Pukul 16:00–18:00 WIB (menyambut jam pulang kerja/sekolah) atau 19:00–20:30 WIB (Prime Time malam). Hari terbaik: Jumat, Sabtu, dan Minggu. Tip: upload 1 jam sebelum jam puncak agar algoritma Browse & Home Feed mendorong video saat trafik tertinggi.`;
  }
  if (/\b(gaming|game|mlbb|free fire|minecraft|roblox|valorant|esports)\b/.test(ctx)) {
    return `${actualInfo}Jadwal upload terbaik (WIB): Pukul 15:00–17:00 WIB (pulang sekolah) dan 19:00–21:30 WIB (jam mabar malam). Hari terbaik: Jumat sore, Sabtu, dan Minggu. Tip: konsisten upload di jam yang sama agar subscriber langsung menunggu di notifikasi.`;
  }
  if (/\b(education|edukasi|tutorial|coding|ai|excel|bisnis|finance|keuangan|saham|investasi|tech|gadget)\b/.test(ctx)) {
    return `${actualInfo}Jadwal upload terbaik (WIB): Pukul 11:30–13:00 WIB (jam istirahat siang) atau 18:30–20:30 WIB (setelah jam kerja/kuliah). Hari terbaik: Selasa, Rabu, Kamis, dan Minggu sore. Tip: publikasikan minimal 1–2 jam sebelum jam puncak agar pencarian SEO & notifikasi maksimal.`;
  }
  if (/\b(health|fitness|workout|senam|diet|motivasi|motivation|news|berita)\b/.test(ctx)) {
    return `${actualInfo}Jadwal upload terbaik (WIB): Pukul 05:30–08:00 WIB (rutinitas pagi & cek berita) atau 17:00–19:30 WIB (sore/malam). Hari terbaik: Senin–Jumat dan Minggu pagi. Tip: publikasikan lebih awal agar muncul di beranda pagi penonton.`;
  }
  if (/\b(kids|anak|kartun|dongeng|family)\b/.test(ctx)) {
    return `${actualInfo}Jadwal upload terbaik (WIB): Pukul 07:00–09:00 WIB (pagi), 14:00–16:00 WIB (sore setelah tidur siang), atau 18:30–20:00 WIB (sebelum tidur). Hari terbaik: Sabtu dan Minggu. Tip: pertahankan ritme upload rutin agar direkomendasikan di beranda keluarga.`;
  }
  return `${actualInfo}Jadwal upload terbaik (WIB): Pukul 17:00–19:30 WIB (menjelang Prime Time malam 19:00–22:00 WIB) untuk hari kerja, serta 10:00–12:00 WIB atau 16:00–19:00 WIB untuk akhir pekan. Hari terbaik: Kamis, Jumat, Sabtu, dan Minggu. Tip: selalu upload 1–2 jam sebelum puncak aktif penonton agar YouTube selesai memproses kualitas HD & mengindeks rekomendasi.`;
}

function buildAnalysisPrompt(type, payload) {
  if (type === 'video') {
    const v = payload.video || {};
    const vd = payload.videoDetails || {};
    const commentsText = Array.isArray(payload.comments) && payload.comments.length > 0
      ? payload.comments.slice(0, 18).map((c, i) => `${i + 1}. "${c.text.slice(0, 200)}" (${c.likes} likes)`).join('\n')
      : 'Tidak ada komentar publik yang tersedia / dimuat.';
    const tagsList = Array.isArray(vd.tags) && vd.tags.length > 0 ? vd.tags : (Array.isArray(v.tags) ? v.tags : []);
    const chaptersText = Array.isArray(vd.chapters) && vd.chapters.length > 0
      ? vd.chapters.slice(0, 15).map((ch) => `${ch.timeText} - ${ch.title}`).join(' | ')
      : 'Tidak memakai chapters/timestamp';
    const uploadDateTimeText = vd.publishDateFormatted
      ? `${vd.publishDateFormatted}${vd.publishHasExactTime ? ` | ${vd.publishTimeWib} (${vd.publishTimeDetail}, Periode: ${vd.publishTimePeriod})` : ' (jam spesifik tidak dipublikasikan YouTube)'}`
      : (vd.publishDate || v.publishedText || '-');

    return `Anda adalah Elite YouTube Algorithm Strategist, Retention Engineer, dan Growth Researcher profesional.
Bedah video YouTube berikut SECARA SUPER DETAIL DAN MENDALAM, termasuk mengulik pola tersembunyi, jam upload WIB yang jelas, dan pengaturan teknis/psikologis kreator agar videonya viral, trending, ditonton jutaan kali, membuat penonton betah berlama-lama (High Audience Retention), dan panen subscriber:

=== DATA LENGKAP VIDEO ===
- Judul: ${vd.title || v.title || '-'}
- Channel: ${vd.channelTitle || v.channelTitle || '-'} (${vd.channelHandle || ''} | ${vd.channelSubscribersText || 'Sub N/A'} | Verified: ${vd.channelVerified ? 'Ya' : 'Tidak'})
- Kategori: ${vd.category || '-'} | Kualitas Stream: ${vd.maxResolutionLabel || 'HD'} @ ${vd.fpsLabel || '30 fps'} | Audio Loudness: ${vd.loudnessDb || '-'}
- Tanggal & Jam Upload (WIB): ${uploadDateTimeText}
- Views: ${vd.viewCountText || v.viewCountText || '-'} (Kecepatan: ${vd.viewsPerDay ? `${formatCompactNumber(vd.viewsPerDay)} views/hari` : 'N/A'}, Umur: ${vd.ageDays ? `${vd.ageDays} hari` : v.publishedText || '-'})
- Likes: ${vd.likeCount || v.likeCount || 0} | Komentar: ${vd.commentCount || v.commentCount || 0} | Engagement Rate: ${vd.engagementRateText || '-'} (${vd.likesPer1kText || '-'})
- Durasi: ${vd.durationText || v.durationText || '-'} | Live: ${vd.isLiveContent || v.isLive ? 'Ya' : 'Tidak'}
- Tags Asli Kreator (${tagsList.length}): ${tagsList.length > 0 ? tagsList.join(', ') : '-'}
- Hashtags: ${Array.isArray(vd.hashtags) && vd.hashtags.length > 0 ? vd.hashtags.join(', ') : '-'}
- Subtitle/CC Tersedia: ${Array.isArray(vd.captionLanguages) && vd.captionLanguages.length > 0 ? vd.captionLanguages.join(', ') : 'Tidak ada'}
- Chapters / Timestamps: ${chaptersText}
- Deskripsi Lengkap Video:
${String(vd.fullDescription || v.descriptionSnippet || '-').slice(0, 1400)}
- Sampel Komentar Penonton:
${commentsText}

Berikan output HANYA dalam JSON valid (Bahasa Indonesia yang tajam, konkret, dan langsung bisa dipraktikkan) dengan struktur PERSIS berikut:
{
  "ringkasanPerforma": "Analisis mendalam performa, kecepatan views/hari, rasio likes-to-views, posisi persaingan, dan alasan algoritma mendorong video ini",
  "kekuatanJudulDanHook": "Bedah formula judul (kata pemicu emosi/rasa ingin tahu/SEO front-loading), psikologi klik (CTR), serta dugaan hook 15-30 detik pembuka",
  "perilakuPenontonDanKomentar": "Analisis sentimen audiens nyata dari komentar, pertanyaan berulang penonton, pain point, dan peluang konten lanjutan",
  "polaViralDanTrending": "Analisis pola viral & pemicu Trending (Browse Features vs Suggested vs Search), viral spike trigger, dan momentum topik yang dimanfaatkan kreator",
  "pengaturanDanFormulaKreator": "Rincian setting & pola kerja kreator yang terdeteksi (struktur judul, kepadatan tag & deskripsi SEO, penggunaan hashtag/chapters, sweet-spot durasi, kualitas visual/audio loudness, serta struktur funnel link di deskripsi)",
  "rahasiaRetensiPenontonBetah": "Rahasia kenapa penonton betah menonton lama/menghabiskan durasi (pacing, storytelling/looping audio-visual, open loop, pengurangan drop-off di awal, dan chapter navigation)",
  "strategiPanenSubscriber": "Cara kreator mengubah viewer menjadi subscriber loyal (value proposition berulang, bingewatch series, CTA komentar/deskripsi, dan identitas niche yang kuat)",
  "rekomendasiJamUpload": "Sebutkan secara jelas Hari & Jam Upload aktual video ini dalam WIB, evaluasi apakah timing tersebut ideal, lalu berikan rekomendasi RENTANG JAM UPLOAD TERBAIK (WIB), hari terbaik dalam seminggu, dan aturan jadwal publish 1-2 jam sebelum jam puncak audiens kategori ini",
  "blueprintTiruDanUngguli": [
    "Langkah 1: Riset & angle pembeda yang lebih tajam dari video ini",
    "Langkah 2: Formula judul + konsep thumbnail kontras tinggi (ATM - Amati Tiru Modifikasi)",
    "Langkah 3: Pola 30 detik pertama & struktur retensi agar AVD (Average View Duration) tinggi",
    "Langkah 4: Pengaturan teknis SEO (tag, deskripsi, chapters, subtitle, audio/visual)",
    "Langkah 5: Strategi pancing interaksi komentar & ajakan subscribe alami"
  ],
  "skorViralitas": {
    "nilaiTotal": 85,
    "ctrPotensial": "Tinggi (alasan singkat)",
    "retensiPotensial": "Tinggi / Menengah (alasan singkat)",
    "engagementRatio": "${vd.engagementRateText || 'Stabil'}",
    "kecepatanTrending": "${vd.viewsPerDay ? `${formatCompactNumber(vd.viewsPerDay)} views/hari` : 'Stabil'}"
  },
  "topikDanSudutKontenBaru": ["Ide konten turunan 1 yang lebih unggul", "Ide konten turunan 2", "Ide konten turunan 3", "Ide konten turunan 4"],
  "rekomendasiJudul": ["Opsi judul viral 1", "Opsi judul SEO 2", "Opsi judul high-CTR 3", "Opsi judul penasaran/curiosity gap 4"],
  "kataKunciSEO": ["keyword 1", "keyword 2", "keyword 3", "keyword 4", "keyword 5", "keyword 6", "keyword 7", "keyword 8", "keyword 9", "keyword 10"],
  "strategiVisualDanAudio": "Saran detail konsep visual, durasi ideal, pacing editing, thumbnail, dan suasana audio (termasuk peluang konten ambient/looping jika relevan)"
}`;
  }

  if (type === 'channel') {
    const ch = payload.channel || {};
    const cd = payload.channelDetails || {};
    const videosList = Array.isArray(payload.videos) && payload.videos.length > 0
      ? payload.videos.slice(0, 12).map((v, i) => `${i + 1}. ${v.title} (${v.viewCountText || ''} · Durasi ${v.durationText || '-'} · ${v.publishedText || ''})`).join('\n')
      : 'Daftar video belum tersedia.';
    return `Anda adalah Senior YouTube Channel Growth Architect & Competitor Intelligence Analyst.
Bedah channel YouTube berikut SECARA SUPER LENGKAP untuk mengungkap rahasia pertumbuhan channel, pola upload & jam upload terbaik (WIB), pengaturan kreator agar videonya mudah viral/trending, membuat penonton betah, dan cepat meraih banyak subscriber:

=== DATA LENGKAP CHANNEL ===
- Nama Channel: ${cd.title || ch.title || '-'} (${cd.handle || ch.handle || ''}) | Verified: ${cd.verified ? 'Ya' : 'Tidak'}
- Negara: ${cd.country || '-'} | Bergabung: ${cd.joinedDateText || '-'}
- Subscriber: ${cd.subscriberCountText || ch.subscriberCountText || '-'}
- Total Video: ${cd.totalVideosText || ch.videoCountText || '-'} | Total Views Akumulasi: ${cd.totalViewsText || ch.viewCountText || '-'}
- Rata-rata Views: ${cd.avgViewsText || '-'} | Median Views: ${cd.medianViewsText || '-'} | Rasio Lonjakan Viral: ${cd.viralSpikeRatioText || '-'}
- Rata-rata Durasi & Pola Format: ${cd.uploadPatternSummary || '-'}
- Keywords/Tag Channel (${(cd.channelKeywords || []).length}): ${(cd.channelKeywords || []).join(', ') || '-'}
- Deskripsi Lengkap Channel:
${String(cd.fullDescription || ch.description || '-').slice(0, 1000)}
- Daftar Video Populer / Terbaru Channel:
${videosList}

Berikan output HANYA dalam JSON valid (Bahasa Indonesia yang tajam & sangat terstruktur):
{
  "ringkasanPerforma": "Audit menyeluruh positioning channel, rasio views-per-subscriber, konsistensi performa, dan kekuatan fondasi niche",
  "kekuatanJudulDanHook": "Pola template judul, kata-kata sakti, serta gaya packaging thumbnail yang berulang dipakai pada video tersuksesnya",
  "perilakuPenontonDanKomentar": "Psikologi audiens inti channel ini, alasan mereka loyal, dan pola konsumsi konten mereka",
  "polaViralDanTrending": "Mengapa beberapa video di channel ini bisa meledak jauh di atas median views? Pola topik, timing, dan efek algoritma Suggested berantai",
  "pengaturanDanFormulaKreator": "Pengaturan channel & formula produksi kreator (keywords channel, panjang durasi ideal, frekuensi/ritme upload, branding konsisten, dan segmentasi format video)",
  "rahasiaRetensiPenontonBetah": "Teknik yang dipakai channel ini agar penonton menghabiskan video hingga akhir dan lanjut marathon (binge-watching) ke video lain di channel yang sama",
  "strategiPanenSubscriber": "Mekanisme utama channel ini mengumpulkan subscriber secara masif (positioning spesialis, format serial, value jelas sejak thumbnail/judul)",
  "rekomendasiJamUpload": "Rekomendasi RENTANG JAM UPLOAD TERBAIK dalam WIB, hari paling potensial, dan frekuensi upload mingguan yang ideal untuk mengungguli channel ini",
  "blueprintTiruDanUngguli": [
    "Langkah 1: Celah konten (content gap) di channel ini yang belum digarap maksimal",
    "Langkah 2: Adopsi template judul & durasi pemenang dari video top mereka",
    "Langkah 3: Peningkatan kualitas visual, audio, dan pacing agar lebih memikat",
    "Langkah 4: Strategi 10 video pertama untuk membangun klaster topik di algoritma",
    "Langkah 5: Optimasi keywords channel & playlist marathon untuk memanen subscriber"
  ],
  "skorViralitas": {
    "nilaiTotal": 86,
    "ctrPotensial": "Kuat di niche-nya",
    "retensiPotensial": "${cd.avgDurationText ? `Rata-rata ${cd.avgDurationText}` : 'Tinggi'}",
    "engagementRatio": "${cd.viralSpikeRatioText || 'Stabil'}",
    "kecepatanTrending": "${cd.avgViewsText || 'Konsisten'}"
  },
  "topikDanSudutKontenBaru": ["Peluang celah konten 1", "Peluang celah konten 2", "Peluang celah konten 3", "Peluang celah konten 4"],
  "rekomendasiJudul": ["Ide judul konten saingan 1", "Ide judul konten saingan 2", "Ide judul konten saingan 3", "Ide judul konten saingan 4"],
  "kataKunciSEO": ["keyword niche 1", "keyword niche 2", "keyword niche 3", "keyword niche 4", "keyword niche 5", "keyword niche 6", "keyword niche 7", "keyword niche 8"],
  "strategiVisualDanAudio": "Strategi eksekusi produksi visual & audio yang lebih modern untuk mengungguli kompetitor di niche ini"
}`;
  }

  // Niche overview
  const kw = payload.keyword || '';
  const chList = Array.isArray(payload.channels)
    ? payload.channels.slice(0, 12).map((c, i) => `${i + 1}. ${c.title} (${c.subscriberCountText || '-'})`).join('\n')
    : '';
  return `Anda adalah YouTube Market & Niche Strategist.
Evaluasi peluang pasar, pola konten viral, jam upload terbaik (WIB), pengaturan kreator pemenang, & tingkat persaingan untuk niche: "${kw}" (Negara/Target: ${payload.region || 'Worldwide'}).
Channel yang aktif di niche ini:
${chList}

Berikan output HANYA dalam JSON valid (Bahasa Indonesia):
{
  "ringkasanPerforma": "Evaluasi potensi demand, peluang monetisasi RPM/CPM, dan tingkat persaingan niche ini",
  "kekuatanJudulDanHook": "Format judul dan konsep konten yang mendominasi CTR tertinggi di niche ini",
  "perilakuPenontonDanKomentar": "Motivasi penonton mencari topik ini dan jam tonton yang umum",
  "polaViralDanTrending": "Pola topik apa yang paling cepat menembus algoritma Browse & Search di niche ini",
  "pengaturanDanFormulaKreator": "Pengaturan format ideal untuk niche ini (durasi video, gaya narasi/tanpa wajah, frekuensi upload, struktur deskripsi)",
  "rahasiaRetensiPenontonBetah": "Elemen audio-visual yang membuat penonton betah menonton lama di niche ini",
  "strategiPanenSubscriber": "Taktik paling efektif mengubah penonton baru menjadi subscriber di niche ini",
  "rekomendasiJamUpload": "Sebutkan secara jelas rentang JAM UPLOAD TERBAIK (WIB), hari terbaik dalam seminggu, serta kebiasaan jam tonton audiens di niche ini",
  "blueprintTiruDanUngguli": [
    "Pilih sub-niche spesifik dengan persaingan lebih rendah",
    "Buat seri 5-10 video dengan format judul & thumbnail seragam",
    "Optimalkan hook 15 detik awal & audio jernih",
    "Bangun playlist marathon untuk mendorong Watch Time beruntun"
  ],
  "topikDanSudutKontenBaru": ["Sub-niche spesifik 1", "Sub-niche 2", "Sub-niche 3"],
  "rekomendasiJudul": ["Contoh judul video pemula di niche ini 1", "Contoh judul 2", "Contoh judul 3"],
  "kataKunciSEO": ["seed keyword 1", "seed keyword 2", "seed keyword 3", "long tail keyword 4", "long tail keyword 5", "long tail keyword 6"],
  "strategiVisualDanAudio": "Rekomendasi gaya produksi awal (durasi, thumbnail, konsistensi upload) agar cepat mendapat rekomendasi YouTube"
}`;
}

const DEFAULT_OPENROUTER_MODEL = 'google/gemini-3.1-flash-lite';
const DEPRECATED_OPENROUTER_MODELS = {
  'google/gemini-2.5-flash': DEFAULT_OPENROUTER_MODEL,
  'google/gemini-2.0-flash-001': DEFAULT_OPENROUTER_MODEL,
  'google/gemini-2.0-flash-exp:free': DEFAULT_OPENROUTER_MODEL,
  'google/gemini-2.0-flash-lite-001': 'google/gemini-2.5-flash-lite',
  'anthropic/claude-3.5-haiku': DEFAULT_OPENROUTER_MODEL,
  'meta-llama/llama-3.3-70b-instruct:free': 'meta-llama/llama-3.3-70b-instruct',
};

function normalizeOpenRouterModel(model) {
  const raw = String(model || '').trim();
  if (!raw) return DEFAULT_OPENROUTER_MODEL;
  return DEPRECATED_OPENROUTER_MODELS[raw] || raw;
}

async function callOpenRouterCompletion(apiKey, modelId, prompt, options = {}) {
  const systemPrompt =
    options.systemPrompt ||
    'You are an expert YouTube algorithm strategist, SEO analyst, and retention engineer. Always respond strictly in valid JSON in Indonesian.';
  const imageDataUrl = options.imageDataUrl || '';

  const buildBody = (withImage) => ({
    model: modelId,
    max_tokens: 2800,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: systemPrompt,
      },
      {
        role: 'user',
        content: withImage
          ? [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: imageDataUrl } },
            ]
          : prompt,
      },
    ],
  });

  let resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'HTTP-Referer': 'https://loopizz.pro',
      'X-Title': 'Loopizz Pro YouTube Research',
    },
    body: JSON.stringify(buildBody(Boolean(imageDataUrl))),
  });

  // Fallback to text-only if chosen OpenRouter model rejects image_url input
  if (imageDataUrl && !resp.ok && (resp.status === 400 || resp.status === 404 || resp.status === 422)) {
    resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': 'https://loopizz.pro',
        'X-Title': 'Loopizz Pro YouTube Research',
      },
      body: JSON.stringify(buildBody(false)),
    });
  }

  return resp;
}

async function analyzeWithAI({
  type,
  payload,
  openRouterApiKey = '',
  openRouterModel = DEFAULT_OPENROUTER_MODEL,
  geminiAi = null,
}) {
  const prompt = buildAnalysisPrompt(type, payload);
  const cleanOrKey = String(openRouterApiKey || '').trim();
  let chosenModel = normalizeOpenRouterModel(openRouterModel);
  let openRouterFailureNote = '';

  // 1. Try OpenRouter AI with automatic multi-key rotation when user provides OpenRouter API Key(s)
  if (cleanOrKey) {
    const rotatedOr = await apiKeyPool.runWithKeyRotation('openrouter', cleanOrKey, async (activeKey) => {
      let modelToUse = chosenModel;
      let orResp = await callOpenRouterCompletion(activeKey, modelToUse, prompt);
      if (!orResp.ok && orResp.status === 404 && modelToUse !== DEFAULT_OPENROUTER_MODEL) {
        modelToUse = DEFAULT_OPENROUTER_MODEL;
        orResp = await callOpenRouterCompletion(activeKey, modelToUse, prompt);
      }

      if (orResp.ok) {
        const orData = await orResp.json();
        let rawContent = orData.choices?.[0]?.message?.content || '{}';
        rawContent = rawContent.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        const parsed = JSON.parse(rawContent);
        return { ok: true, result: { parsed, modelToUse } };
      }

      const errBody = await orResp.text();
      console.warn('OpenRouter API error:', orResp.status, errBody.slice(0, 200));
      return {
        ok: false,
        status: orResp.status,
        rotate: apiKeyPool.isQuotaOrAuthFailure(orResp.status, errBody),
        error: `OpenRouter HTTP ${orResp.status}`,
      };
    });

    if (rotatedOr.ok && rotatedOr.result) {
      const slotNote = rotatedOr.totalKeys > 1 ? ` · Key #${rotatedOr.usedSlot}/${rotatedOr.totalKeys}` : '';
      const parsedOut = rotatedOr.result.parsed || {};
      if (!parsedOut.rekomendasiJamUpload) {
        parsedOut.rekomendasiJamUpload = buildRecommendedUploadTimeText(
          payload?.videoDetails?.category || '',
          payload?.videoDetails?.title || payload?.video?.title || payload?.channelDetails?.title || payload?.keyword || '',
          payload?.videoDetails || {}
        );
      }
      return {
        success: true,
        provider: `OpenRouter AI (${rotatedOr.result.modelToUse}${slotNote})`,
        analysis: parsedOut,
      };
    }
    openRouterFailureNote = rotatedOr.error || 'OpenRouter gagal dihubungi';
  }

  // 2. Fallback to Gemini AI only when a valid Gemini API key client is configured
  if (geminiAi) {
    try {
      const response = await geminiAi.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });
      const parsed = JSON.parse(response.text || '{}');
      if (!parsed.rekomendasiJamUpload) {
        parsed.rekomendasiJamUpload = buildRecommendedUploadTimeText(
          payload?.videoDetails?.category || '',
          payload?.videoDetails?.title || payload?.video?.title || payload?.channelDetails?.title || payload?.keyword || '',
          payload?.videoDetails || {}
        );
      }
      return {
        success: true,
        provider: cleanOrKey ? 'Gemini AI (Fallback OpenRouter)' : 'Gemini AI Studio',
        analysis: parsed,
      };
    } catch (e) {
      console.warn('Gemini fallback analysis failed:', e.message);
    }
  }

  // 3. Data-driven Deep Deterministic Heuristics Fallback (uses ALL extracted video/channel deep metadata)
  const v = payload.video || {};
  const vd = payload.videoDetails || {};
  const ch = payload.channel || {};
  const cd = payload.channelDetails || {};
  const subjectTitle = vd.title || v.title || cd.title || ch.title || payload.keyword || 'Konten YouTube';
  const tagsList = Array.isArray(vd.tags) && vd.tags.length > 0
    ? vd.tags
    : (Array.isArray(cd.channelKeywords) && cd.channelKeywords.length > 0 ? cd.channelKeywords : []);
  const words = String(subjectTitle)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 6);
  const seoKeywords = Array.from(new Set([...tagsList.slice(0, 8), ...words])).slice(0, 12);

  if (type === 'channel') {
    const spikeMsg = cd.viralSpikeRatioText && cd.viralSpikeRatioText !== 'N/A'
      ? ` Rasio lonjakan viral mencapai ${cd.viralSpikeRatioText}, menandakan adanya topik/format spesifik yang dipromosikan kuat oleh Browse/Suggested YouTube.`
      : '';
    return {
      success: true,
      provider: 'Analis Deep-Data Lokal (Tambahkan OpenRouter / Gemini AI Key untuk Insight AI Generatif)',
      analysis: {
        ringkasanPerforma: `Channel "${subjectTitle}" (${cd.subscriberCountText || ch.subscriberCountText || 'N/A'}) memiliki ${cd.totalVideosText || 'daftar video aktif'} dengan akumulasi ${cd.totalViewsText || 'views aktif'}. Rata-rata performa video berada di kisaran ${cd.avgViewsText || 'N/A'} (median ${cd.medianViewsText || 'N/A'}).${spikeMsg}`,
        kekuatanJudulDanHook: `Pola penulisan judul pada video-video populer channel ini konsisten menonjolkan kata kunci inti (${words.join(', ') || subjectTitle}) sejak kata pertama agar mudah terbaca di layar HP dan memicu rasa ingin tahu.`,
        perilakuPenontonDanKomentar: `Audiens channel ini datang dengan ekspektasi format yang seragam (${cd.uploadPatternSummary || 'konsisten di satu tema'}). Penonton cenderung menonton lebih dari satu video ketika tema & suasana antar video terjaga.`,
        polaViralDanTrending: `Kunci ledakan views pada video top channel ini berasal dari konsistensi klaster topik yang sama sehingga algoritma YouTube mudah memetakan siapa target penonton idealnya. Saat satu video naik, video lainnya ikut terdorong di sidebar "Berikutnya" (Suggested Chain).`,
        pengaturanDanFormulaKreator: `Pengaturan channel memakai ${tagsList.length} channel keywords${cd.country && cd.country !== 'Tidak dicantumkan' ? ` dengan basis negara ${cd.country}` : ''}. ${cd.uploadPatternSummary || ''} Deskripsi profil channel dilengkapi ${cd.externalLinks?.length || 0} tautan pendukung & identitas niche yang jelas.`,
        rahasiaRetensiPenontonBetah: `Penonton dibuat betah dengan menjaga janji judul sejak detik awal, meminimalkan basa-basi pembuka, mempertahankan standar audio-visual yang nyaman, dan menata panjang durasi (${cd.avgDurationText || 'terukur'}) sesuai kebiasaan audiens niche ini.`,
        strategiPanenSubscriber: `Subscriber mengalir deras karena channel ini memposisikan diri sebagai "spesialis" di topik ${tagsList[0] || words[0] || subjectTitle}. Penonton baru merasa perlu subscribe agar tidak ketinggalan seri/rilisan berikutnya yang berkualitas serupa.`,
        rekomendasiJamUpload: buildRecommendedUploadTimeText(
          '',
          `${subjectTitle} ${tagsList.slice(0, 4).join(' ')}`,
          {}
        ),
        blueprintTiruDanUngguli: [
          `Fokuskan channel Anda pada sub-niche yang sama dengan keywords inti: ${seoKeywords.slice(0, 5).join(', ') || subjectTitle}`,
          `Gunakan durasi ideal mendekati rata-rata pemenang channel ini (${cd.avgDurationText || '8–20+ menit'}) agar Watch Time bersaing`,
          'Amati 3 video dengan views tertinggi di daftar, lalu buat versi terbaru dengan visual lebih tajam & audio lebih bersih',
          'Seragamkan gaya thumbnail (maksimal 2-3 elemen fokus + kontras warna tinggi) agar penonton langsung mengenali brand Anda',
          'Susun Playlist seri berkelanjutan dan arahkan End Screen ke video terkait untuk memicu binge-watching & panen subscriber',
        ],
        skorViralitas: {
          nilaiTotal: 84,
          ctrPotensial: 'Kuat (Judul & Niche Spesifik)',
          retensiPotensial: cd.avgDurationText ? `Target ${cd.avgDurationText}` : 'Tinggi',
          engagementRatio: cd.viralSpikeRatioText || 'Stabil',
          kecepatanTrending: cd.avgViewsText || 'Konsisten',
        },
        topikDanSudutKontenBaru: [
          `Kompilasi / Panduan Terlengkap Topik ${tagsList[0] || words[0] || subjectTitle}`,
          `Versi Pemula & Bedah Detail dari Video Populer ${subjectTitle}`,
          `Sudut Pandang Terbaru / Update 2026 di Niche ${tagsList[1] || words[0] || 'Ini'}`,
        ],
        rekomendasiJudul: [
          `${subjectTitle} Style: Panduan Lengkap & Praktis untuk Hasil Maksimal`,
          `Rahasia di Balik Tren ${tagsList[0] || words[0] || subjectTitle} yang Paling Banyak Dicari`,
          `Koleksi Terbaik ${tagsList[0] || subjectTitle} [Audio & Visual Kualitas Tinggi]`,
        ],
        kataKunciSEO: seoKeywords.length > 0 ? seoKeywords : ['youtube niche', 'strategi channel', 'konten viral'],
        strategiVisualDanAudio:
          'Pertahankan resolusi Full HD 1080p+, audio jernih tanpa clipping, transisi visual halus, dan konsistensi upload minimal 2-3 kali per minggu pada jam aktif audiens.',
      },
    };
  }

  const durSec = Number(vd.durationSec || v.durationSec || 0);
  const viewsNum = Number(vd.viewCount || v.viewCount || 0);
  const velNum = Number(vd.viewsPerDay || 0);
  const erVal = viewsNum > 0 ? ((Number(vd.likeCount || 0) + Number(vd.commentCount || 0)) / viewsNum) * 100 : 0;
  const viralScore = Math.min(97, Math.max(68, Math.round(70 + (velNum > 5000 ? 12 : velNum > 500 ? 7 : 3) + (erVal > 3 ? 10 : erVal > 1.5 ? 6 : 3) + (tagsList.length >= 8 ? 5 : 2))));

  return {
    success: true,
    provider: 'Analis Deep-Data Lokal (Tambahkan OpenRouter / Gemini AI Key untuk Insight AI Generatif)',
    analysis: {
      ringkasanPerforma: `Video "${subjectTitle}" meraih ${vd.viewCountText || v.viewCountText || 'views aktif'}${vd.viewsPerDay ? ` dengan kecepatan rata-rata ${formatCompactNumber(vd.viewsPerDay)} views/hari selama ${vd.ageDays} hari` : ''}. Engagement Rate tercatat ${vd.engagementRateText || '0%'} (${vd.likesPer1kText || '-'}) pada kategori ${vd.category || 'Umum'}.`,
      kekuatanJudulDanHook: `Judul menempatkan kata kunci utama (${words.slice(0, 4).join(', ') || subjectTitle}) di posisi depan untuk Search & Browse. Panjang judul terstruktur jelas sehingga langsung memberi alasan kuat bagi penonton untuk mengklik.`,
      perilakuPenontonDanKomentar: Array.isArray(payload.comments) && payload.comments.length > 0
        ? `Terdeteksi ${payload.comments.length} komentar sampel aktif (${vd.commentCount || payload.comments.length} total). Penonton antusias merespons isi konten, berbagi pengalaman pribadi, dan menanyakan kelanjutan topik.`
        : 'Audiens pada topik ini mencari kepuasan langsung (langsung ke inti tanpa intro bertele-tele) atau kenyamanan audio-visual untuk diputar dalam durasi panjang.',
      polaViralDanTrending: `Pemicu viral video ini menggabungkan relevansi topik kategori ${vd.category || 'Umum'}${vd.viewsPerDay ? ` (akselerasi ${formatCompactNumber(vd.viewsPerDay)} views/hari)` : ''}, sinyal interaksi awal (Like + Komentar), dan pemenuhan kata kunci SEO (${tagsList.length} tag terpasang + ${vd.hashtags?.length || 0} hashtag).`,
      pengaturanDanFormulaKreator: `Pengaturan teknis kreator: Kualitas stream maksimal ${vd.maxResolutionLabel || 'HD'} @ ${vd.fpsLabel || '30 fps'}${vd.loudnessDb ? `, loudness audio ${vd.loudnessDb}` : ''}, durasi ${vd.durationText || v.durationText || '-'}, memakai ${tagsList.length} video tags, ${vd.chapters?.length || 0} chapters timestamp, ${vd.captionLanguages?.length || 0} bahasa subtitle, dan ${vd.externalLinks?.length || 0} link funnel di deskripsi.`,
      rahasiaRetensiPenontonBetah: `${durSec >= 1200 ? 'Durasi panjang (>= 20 menit) memberi sinyal Watch Time masif kepada algoritma; cocok untuk sesi fokus/musik/pembahasan mendalam.' : 'Durasi terfokus menjaga ritme cepat agar persentase rata-rata tonton (AVD) tetap tinggi.'} ${vd.chapters?.length > 0 ? `Adanya ${vd.chapters.length} chapter timestamp memudahkan navigasi dan meningkatkan kepuasan penonton.` : 'Menambahkan chapter timestamp & transisi visual tiap beberapa menit akan menekan angka drop-off secara signifikan.'}`,
      strategiPanenSubscriber: `Kreator membangun kepercayaan lewat kualitas produksi (${vd.maxResolutionLabel || 'HD'} + audio rapi)${vd.channelSubscribersText ? ` di channel dengan ${vd.channelSubscribersText}` : ''}. CTA di deskripsi, konsistensi tema di channel, serta kepuasan emosi penonton menjadi mesin konversi viewer baru menjadi subscriber.`,
      rekomendasiJamUpload: buildRecommendedUploadTimeText(
        vd.category || '',
        `${subjectTitle} ${tagsList.slice(0, 4).join(' ')}`,
        vd
      ),
      blueprintTiruDanUngguli: [
        `Gunakan klaster kata kunci inti kreator ini: ${seoKeywords.slice(0, 6).join(', ') || subjectTitle}`,
        'Buat judul dengan hook emosional / manfaat spesifik yang lebih tajam namun tetap menempatkan keyword utama di awal',
        `Targetkan kualitas teknis setara atau lebih tinggi (${vd.maxResolutionLabel || '1080p'} / 60fps & audio seimbang tanpa noise)`,
        durSec >= 900 ? 'Tambahkan Chapters/Timestamps di deskripsi dan visual seamless loop agar penonton betah berjam-jam' : 'Potong intro bertele-tele, beri visual hook atau preview hasil akhir di 15 detik pertama',
        'Sematkan pertanyaan pemancing diskusi di Pin Comment + arahkan penonton ke playlist lanjutan di End Screen',
      ],
      skorViralitas: {
        nilaiTotal: viralScore,
        ctrPotensial: tagsList.length >= 5 ? 'Tinggi (SEO & Hook Kuat)' : 'Menengah–Tinggi',
        retensiPotensial: durSec >= 900 ? 'Sangat Tinggi (Long Watch Time)' : 'Tinggi',
        engagementRatio: vd.engagementRateText || 'Stabil',
        kecepatanTrending: vd.viewsPerDay ? `${formatCompactNumber(vd.viewsPerDay)} views/hari` : 'Stabil',
      },
      topikDanSudutKontenBaru: [
        `Versi Lebih Lengkap & Terstruktur: ${subjectTitle}`,
        `Kesalahan Terbesar & Trik Rahasia di Topik ${tagsList[0] || words[0] || 'Ini'}`,
        `Studi Kasus / Kompilasi Terbaik ${tagsList[1] || words[0] || subjectTitle}`,
      ],
      rekomendasiJudul: [
        `Rahasia ${subjectTitle} yang Jarang Diketahui Pemula (Wajib Coba!)`,
        `${subjectTitle} — Panduan Lengkap dari Nol Sampai Mahir`,
        `Kenapa ${tagsList[0] || words[0] || subjectTitle} Ini Bisa Viral? Bedah Strategi Lengkap`,
      ],
      kataKunciSEO: seoKeywords.length > 0 ? seoKeywords : ['youtube research', 'konten trending', 'strategi youtube'],
      strategiVisualDanAudio:
        `Render minimal ${vd.maxResolutionLabel || '1080p'} dengan thumbnail kontras tinggi (maksimal 3-4 kata hook besar), jaga loudness audio stabil sekitar -14 LUFS, serta lengkapi deskripsi dengan keyword alami & chapters.`,
    },
  };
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

function resolveDefaultDownloadFolder(customFolder) {
  if (customFolder && typeof customFolder === 'string' && customFolder.trim()) {
    const dir = customFolder.trim();
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
  }
  const fallback = path.join(os.homedir(), 'Videos', 'Loopizz Exports', 'YouTube Downloads');
  if (!fs.existsSync(fallback)) fs.mkdirSync(fallback, { recursive: true });
  return fallback;
}

function resolveStagingDownloadFolder() {
  const dir = path.join(os.tmpdir(), 'loopizz-yt-staging');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function startMediaDownload({
  videoId,
  url,
  title = 'youtube_media',
  format = 'mp4',
  quality = 'best',
  outputFolder = '',
  customOutputPath = '',
  youtubeCookie = '',
}) {
  if (!YtdlClass) {
    return {
      success: false,
      error: 'Modul downloader (@distube/ytdl-core) belum tersedia.',
    };
  }
  const targetUrl = url || (videoId ? `https://www.youtube.com/watch?v=${videoId}` : '');
  if (!targetUrl) {
    return { success: false, error: 'URL atau Video ID tidak valid.' };
  }

  const jobId = `ytdl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const safeBase = sanitizeFilename(title);
  const ext = format === 'mp3' ? 'mp3' : format === 'm4a' ? 'm4a' : 'mp4';

  const hasExplicitOutput = Boolean(
    (typeof customOutputPath === 'string' && customOutputPath.trim()) ||
      (typeof outputFolder === 'string' && outputFolder.trim())
  );

  let outputPath = '';
  let resolvedFolder = '';
  if (typeof customOutputPath === 'string' && customOutputPath.trim()) {
    outputPath = path.resolve(customOutputPath.trim());
    resolvedFolder = path.dirname(outputPath);
    if (!fs.existsSync(resolvedFolder)) fs.mkdirSync(resolvedFolder, { recursive: true });
  } else if (typeof outputFolder === 'string' && outputFolder.trim()) {
    resolvedFolder = resolveDefaultDownloadFolder(outputFolder);
    outputPath = path.join(resolvedFolder, `${safeBase}_${Date.now().toString().slice(-4)}.${ext}`);
  } else {
    const stagingDir = resolveStagingDownloadFolder();
    outputPath = path.join(stagingDir, `${safeBase}_${Date.now().toString().slice(-4)}.${ext}`);
    resolvedFolder = '';
  }

  const job = {
    jobId,
    videoId,
    title,
    format: ext,
    status: 'preparing',
    statusText: 'Menyiapkan koneksi unduhan YouTube...',
    progress: 5,
    outputPath,
    stagedPath: outputPath,
    outputFolder: resolvedFolder,
    savedToUserFolder: hasExplicitOutput,
    filename: path.basename(outputPath),
    fileSizeBytes: 0,
    durationSec: 0,
    error: null,
    logs: ['Menyiapkan koneksi unduhan YouTube...'],
  };
  downloadJobs.set(jobId, job);

  const parseFfmpegTimeSeconds = (chunkStr) => {
    const matches = [...String(chunkStr || '').matchAll(/time=(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/g)];
    if (matches.length === 0) return null;
    const last = matches[matches.length - 1];
    return Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]);
  };

  (async () => {
    try {
      const ytdl = createYtdlInstance(youtubeCookie);
      job.statusText = 'Mengambil informasi stream video/audio...';
      job.logs.push(job.statusText);
      const info = await ytdl.getInfo(targetUrl);
      const videoTitle = info?.videoDetails?.title || title;
      job.title = videoTitle;
      job.durationSec = Math.max(0, Number(info?.videoDetails?.lengthSeconds || 0) || 0);
      job.progress = 12;

      const ffmpegBin = resolveFfmpegPath();
      const formats = Array.isArray(info?.formats) ? info.formats : [];

      if (ext === 'mp3' || ext === 'm4a') {
        job.status = 'downloading';

        // Pick optimal audio-only stream:
        // - For M4A: prefer native mp4/mp4a audio-only so we can remux lossless (-c:a copy) in < 1 second
        // - For MP3: prefer highest-bitrate audio-only stream (mp4a/opus) without video overhead
        const audioOnlyFormats = formats.filter((f) => f.hasAudio && !f.hasVideo);
        const mp4AudioCandidates = audioOnlyFormats
          .filter((f) => f.container === 'mp4' || /mp4a/i.test(f.audioCodec || f.codecs || ''))
          .sort((a, b) => (b.audioBitrate || b.bitrate || 0) - (a.audioBitrate || a.bitrate || 0));
        const allAudioSorted = audioOnlyFormats
          .slice()
          .sort((a, b) => (b.audioBitrate || b.bitrate || 0) - (a.audioBitrate || a.bitrate || 0));

        const chosenAudioFmt =
          ext === 'm4a'
            ? mp4AudioCandidates[0] || allAudioSorted[0] || null
            : allAudioSorted[0] || null;

        const isNativeMp4Audio = Boolean(
          chosenAudioFmt &&
            (chosenAudioFmt.container === 'mp4' ||
              /mp4a/i.test(chosenAudioFmt.audioCodec || chosenAudioFmt.codecs || ''))
        );
        const dlEndPct = ext === 'm4a' && isNativeMp4Audio ? 88 : 62;
        const estBytes =
          Number(chosenAudioFmt?.contentLength || 0) ||
          (job.durationSec > 0 ? job.durationSec * 16500 : 8 * 1024 * 1024);

        const tmpAudio = path.join(os.tmpdir(), `lpz_yta_${jobId}.${isNativeMp4Audio ? 'm4a' : 'aud'}`);
        job.statusText = `Mengunduh stream audio (.${ext.toUpperCase()})...`;
        job.logs.push(job.statusText);

        try {
          const audioDownloadOpts = chosenAudioFmt
            ? { format: chosenAudioFmt }
            : {
                filter: [{ hasAudio: true, hasVideo: false }, { hasAudio: true }],
                quality: 'highestaudio',
              };

          const audioStream = ytdl.download(info, {
            ...audioDownloadOpts,
            chunkSize: 10 * 1024 * 1024,
            highWaterMark: 4 * 1024 * 1024,
            onProgress: (ev) => {
              const downloaded = Number(ev?.downloaded || 0);
              const total = Number(ev?.total || 0) || estBytes;
              if (downloaded > 0) {
                job.fileSizeBytes = downloaded;
                const ratio = total > 0 ? Math.min(1, downloaded / total) : 0.5;
                const nextPct = Math.min(dlEndPct, 12 + Math.round(ratio * (dlEndPct - 12)));
                if (nextPct > job.progress) job.progress = nextPct;
                const mb = (downloaded / (1024 * 1024)).toFixed(1);
                job.statusText = `Mengunduh audio (${mb} MB)...`;
              }
            },
          });

          await new Promise((resolve, reject) => {
            const ws = fs.createWriteStream(tmpAudio, { highWaterMark: 2 * 1024 * 1024 });
            let received = 0;
            audioStream.on('data', (chunk) => {
              received += chunk.length;
              if (received > job.fileSizeBytes) job.fileSizeBytes = received;
              const ratio = estBytes > 0 ? Math.min(1, received / estBytes) : 0.5;
              const nextPct = Math.min(dlEndPct, 12 + Math.round(ratio * (dlEndPct - 12)));
              if (nextPct > job.progress) job.progress = nextPct;
            });
            audioStream.on('error', (err) => {
              try { ws.destroy(); } catch {}
              reject(err);
            });
            ws.on('error', reject);
            ws.on('finish', resolve);
            audioStream.pipe(ws);
          });

          job.progress = Math.max(job.progress, dlEndPct);
          job.statusText =
            ext === 'm4a' && isNativeMp4Audio
              ? 'Mengemas M4A (Fast Remux)...'
              : `Mengonversi audio ke .${ext.toUpperCase()}...`;
          job.logs.push(job.statusText);

          const ffArgs =
            ext === 'mp3'
              ? [
                  '-y',
                  '-threads',
                  '0',
                  '-i',
                  tmpAudio,
                  '-vn',
                  '-c:a',
                  'libmp3lame',
                  '-b:a',
                  '320k',
                  '-compression_level',
                  '7',
                  outputPath,
                ]
              : isNativeMp4Audio
              ? ['-y', '-i', tmpAudio, '-vn', '-c:a', 'copy', '-movflags', '+faststart', outputPath]
              : ['-y', '-threads', '0', '-i', tmpAudio, '-vn', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', outputPath];

          await new Promise((resolve, reject) => {
            const proc = spawn(ffmpegBin, ffArgs, { windowsHide: true });
            let errLog = '';
            proc.stderr.on('data', (d) => {
              const s = d.toString();
              errLog += s;
              const currentTimeSec = parseFfmpegTimeSeconds(s);
              if (currentTimeSec !== null && job.durationSec > 0) {
                const ratio = Math.min(1, Math.max(0, currentTimeSec / job.durationSec));
                const nextPct = Math.min(99, dlEndPct + Math.round(ratio * (99 - dlEndPct)));
                if (nextPct > job.progress) job.progress = nextPct;
                const convPct = Math.round(ratio * 100);
                job.statusText =
                  ext === 'mp3'
                    ? `Mengonversi MP3 (320 kbps)... ${convPct}%`
                    : `Mengemas M4A... ${convPct}%`;
              } else if (job.progress < 97) {
                job.progress = Math.min(97, job.progress + 1);
              }
            });
            proc.on('close', (code) => {
              if (code === 0 && fs.existsSync(outputPath)) resolve();
              else reject(new Error(errLog.slice(-300) || `FFmpeg keluar dengan kode ${code}`));
            });
          });
        } finally {
          try { if (fs.existsSync(tmpAudio)) fs.unlinkSync(tmpAudio); } catch {}
        }
      } else {
        job.status = 'downloading';
        job.logs.push('Mengunduh stream video MP4 kualitas terbaik...');

        // Prefer combined mp4 stream first for maximum speed; fallback to audio+video mux via ffmpeg
        const formats = Array.isArray(info?.formats) ? info.formats : [];
        const combinedFormats = formats.filter(
          (f) => f.hasVideo && f.hasAudio && (f.container === 'mp4' || /mp4/i.test(f.mimeType || ''))
        );

        const maxHeight = quality === '720p' ? 720 : quality === '1080p' ? 1080 : 1080;
        const chosenCombined = combinedFormats
          .filter((f) => !f.height || f.height <= maxHeight)
          .sort((a, b) => (b.height || 0) - (a.height || 0))[0];

        if (chosenCombined && (!quality || quality === '720p' || (chosenCombined.height || 0) >= 720)) {
          const stream = ytdl.download(info, {
            format: chosenCombined,
          });
          await new Promise((resolve, reject) => {
            const ws = fs.createWriteStream(outputPath);
            let received = 0;
            stream.on('data', (chunk) => {
              received += chunk.length;
              job.fileSizeBytes = received;
              job.progress = Math.min(95, 20 + Math.floor((received / (15 * 1024 * 1024)) * 70));
            });
            stream.on('error', reject);
            ws.on('error', reject);
            ws.on('finish', resolve);
            stream.pipe(ws);
          });
        } else {
          // Pick best MP4 video-only (fallback any video-only) + best audio-only via ytdl-core v5 FormatCriteria
          const mp4VideoCandidates = formats
            .filter(
              (f) =>
                f.hasVideo &&
                !f.hasAudio &&
                (f.container === 'mp4' || /mp4/i.test(f.mimeType || '')) &&
                (!f.height || f.height <= maxHeight)
            )
            .sort((a, b) => (b.height || 0) - (a.height || 0) || (b.bitrate || 0) - (a.bitrate || 0));

          const chosenVideoFmt = mp4VideoCandidates[0] || null;
          const isMp4Video = chosenVideoFmt
            ? chosenVideoFmt.container === 'mp4' || /mp4/i.test(chosenVideoFmt.mimeType || '')
            : false;

          const tmpV = path.join(os.tmpdir(), `lpz_ytv_${jobId}.${isMp4Video ? 'mp4' : 'mkv'}`);
          const tmpA = path.join(os.tmpdir(), `lpz_yta_${jobId}.m4a`);
          job.logs.push('Mengunduh track video HD & audio secara paralel lalu menggabungkan...');

          const vStream = ytdl.download(
            info,
            chosenVideoFmt
              ? { format: chosenVideoFmt }
              : {
                  filter: [
                    (f) => f.hasVideo && !f.hasAudio && f.container === 'mp4' && (!f.height || f.height <= maxHeight),
                    (f) => f.hasVideo && !f.hasAudio && (!f.height || f.height <= maxHeight),
                    { hasVideo: true },
                  ],
                  quality: 'highestvideo',
                }
          );
          const aStream = ytdl.download(info, {
            filter: [{ hasAudio: true, hasVideo: false }, { hasAudio: true }],
            quality: 'highestaudio',
          });

          const pipeToFile = (readable, dest) =>
            new Promise((resolve, reject) => {
              const ws = fs.createWriteStream(dest);
              readable.on('data', (c) => {
                job.fileSizeBytes += c.length;
                job.progress = Math.min(82, job.progress + 1);
              });
              readable.on('error', reject);
              ws.on('error', reject);
              ws.on('finish', resolve);
              readable.pipe(ws);
            });

          await Promise.all([pipeToFile(vStream, tmpV), pipeToFile(aStream, tmpA)]);
          job.progress = 88;

          const muxArgs = isMp4Video
            ? ['-y', '-i', tmpV, '-i', tmpA, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', outputPath]
            : ['-y', '-i', tmpV, '-i', tmpA, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', outputPath];

          await new Promise((resolve, reject) => {
            const proc = spawn(ffmpegBin, muxArgs, { windowsHide: true });
            let errLog = '';
            proc.stderr.on('data', (d) => {
              const s = d.toString();
              errLog += s;
              const currentTimeSec = parseFfmpegTimeSeconds(s);
              if (currentTimeSec !== null && job.durationSec > 0) {
                const ratio = Math.min(1, Math.max(0, currentTimeSec / job.durationSec));
                const nextPct = Math.min(99, 88 + Math.round(ratio * 11));
                if (nextPct > job.progress) job.progress = nextPct;
              }
            });
            proc.on('close', (code) => {
              try { if (fs.existsSync(tmpV)) fs.unlinkSync(tmpV); } catch {}
              try { if (fs.existsSync(tmpA)) fs.unlinkSync(tmpA); } catch {}
              if (code === 0 && fs.existsSync(outputPath)) resolve();
              else reject(new Error(errLog.slice(-300) || `FFmpeg mux gagal (${code})`));
            });
          });
        }
      }

      const stat = fs.statSync(outputPath);
      job.fileSizeBytes = stat.size;
      job.status = 'completed';
      job.statusText = 'Download selesai! Silakan pilih folder penyimpanan.';
      job.progress = 100;
      job.logs.push(`Unduhan selesai: ${job.filename}`);
    } catch (err) {
      const msg = String(err?.message || err || 'Gagal mengunduh media YouTube.');
      const friendly =
        /bot|sign in|confirm/i.test(msg)
          ? 'YouTube memblokir unduhan langsung dari IP server cloud ini (Sign in to confirm you are not a bot). Pada aplikasi desktop PC (.exe) atau setelah menambahkan YouTube Cookie di Pengaturan, download berjalan langsung.'
          : msg;
      job.status = 'error';
      job.statusText = friendly;
      job.error = friendly;
      job.logs.push(`[ERROR] ${friendly}`);
    }
  })();

  return { success: true, jobId, job };
}

function getDownloadStatus(jobId) {
  const job = downloadJobs.get(jobId);
  if (!job) return { success: false, error: 'Job download tidak ditemukan.' };
  return { success: true, job };
}

function getDownloadFilePath(jobId) {
  const job = downloadJobs.get(jobId);
  if (!job || job.status !== 'completed') return null;
  if (job.outputPath && fs.existsSync(job.outputPath)) return job.outputPath;
  if (job.stagedPath && fs.existsSync(job.stagedPath)) return job.stagedPath;
  return null;
}

function saveStagedDownloadToFile(jobId, targetFilePath, fallbackStagedPath = '') {
  if (!targetFilePath || typeof targetFilePath !== 'string') {
    return { success: false, error: 'Path tujuan penyimpanan tidak valid.' };
  }
  const job = jobId ? downloadJobs.get(jobId) : null;
  const candidateSources = [
    job?.stagedPath,
    job?.outputPath,
    fallbackStagedPath,
  ].filter((p) => typeof p === 'string' && p.trim() && fs.existsSync(p));

  const srcPath = candidateSources[0];
  if (!srcPath) {
    return { success: false, error: 'File hasil unduhan tidak ditemukan di server lokal.' };
  }

  const resolvedTarget = path.resolve(targetFilePath.trim());
  const targetDir = path.dirname(resolvedTarget);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  if (path.resolve(srcPath) !== resolvedTarget) {
    fs.copyFileSync(srcPath, resolvedTarget);
  }

  if (job) {
    job.outputPath = resolvedTarget;
    job.outputFolder = targetDir;
    job.filename = path.basename(resolvedTarget);
    job.savedToUserFolder = true;
    job.statusText = `Tersimpan di ${resolvedTarget}`;
  }

  return {
    success: true,
    outputPath: resolvedTarget,
    outputFolder: targetDir,
    filename: path.basename(resolvedTarget),
  };
}

function getImageDimensions(buf) {
  if (!buf || buf.length < 24) return { width: 0, height: 0 };
  // PNG: width @ 16, height @ 20 (big-endian uint32)
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // WebP: RIFF....WEBP
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X' && buf.length >= 30) {
      const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return { width, height };
    }
    if (chunk === 'VP8 ' && buf.length >= 30) {
      return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    }
    if (chunk === 'VP8L' && buf.length >= 25) {
      const b0 = buf[21], b1 = buf[22], b2 = buf[23], b3 = buf[24];
      const width = 1 + (b0 | ((b1 & 0x3f) << 8));
      const height = 1 + (((b1 & 0xc0) >> 6) | (b2 << 2) | ((b3 & 0x0f) << 10));
      return { width, height };
    }
  }
  // JPEG: scan SOF0..SOF15 markers
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) {
        i++;
        continue;
      }
      while (i < buf.length && buf[i] === 0xff) i++;
      if (i >= buf.length) break;
      const marker = buf[i++];
      if (marker === 0xd9 || marker === 0xda) break;
      if (i + 2 > buf.length) break;
      const len = buf.readUInt16BE(i);
      if (len < 2 || i + len > buf.length) break;
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        return { height: buf.readUInt16BE(i + 3), width: buf.readUInt16BE(i + 5) };
      }
      i += len;
    }
  }
  return { width: 0, height: 0 };
}

function buildGoogleOriginalImageUrls(rawUrl) {
  const out = [];
  if (!rawUrl) return out;
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    if (host === 'yt3.ggpht.com' || host === 'yt3.googleusercontent.com' || host === 'lh3.googleusercontent.com') {
      // Request exact original full-resolution upload (=s0) without downscaling or cropping
      if (/=[sw]\d+[^/]*$/i.test(u.pathname)) {
        const origS0 = `${u.origin}${u.pathname.replace(/=[sw]\d+[^/]*$/i, '=s0')}`;
        out.push({ url: origS0, quality: 'ORIGINAL', minBytes: 1000 });
        if (/=w\d+/i.test(u.pathname)) {
          const wide2560 = `${u.origin}${u.pathname.replace(/=w\d+[^/]*$/i, '=w2560-fcrop64=1,00000000ffffffff-k-c0xffffffff-no-nd-rj')}`;
          out.push({ url: wide2560, quality: 'ORIGINAL-2560', minBytes: 1000 });
        }
      } else if (!/=[sw]/i.test(u.pathname)) {
        out.push({ url: `${u.origin}${u.pathname}=s0`, quality: 'ORIGINAL', minBytes: 1000 });
      }
    }
    out.push({ url: u.toString(), quality: 'ORIGINAL', minBytes: 200 });
  } catch {
    // Invalid URL
  }
  return out;
}

async function fetchYouTubeThumbnailBuffer({ videoId = '', url = '', title = '', isLive = false } = {}) {
  let cleanId = String(videoId || '').trim();
  const cleanUrl = String(url || '').trim();
  const safeBase = String(title || cleanId || 'youtube-thumbnail')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 72) || 'youtube-thumbnail';

  const allowedHosts = new Set([
    'i.ytimg.com',
    'i1.ytimg.com',
    'i2.ytimg.com',
    'i3.ytimg.com',
    'i4.ytimg.com',
    'i9.ytimg.com',
    'yt3.ggpht.com',
    'yt3.googleusercontent.com',
    'lh3.googleusercontent.com',
  ]);

  let validatedCleanUrl = '';
  if (cleanUrl) {
    try {
      const parsed = new URL(cleanUrl);
      if (parsed.protocol === 'https:' && allowedHosts.has(parsed.hostname.toLowerCase())) {
        validatedCleanUrl = parsed.toString();
        // Also extract videoId if user/caller only passed an i.ytimg.com thumbnail URL
        if (!cleanId && /ytimg\.com$/i.test(parsed.hostname)) {
          const idMatch = parsed.pathname.match(/^\/(?:vi|vi_webp)\/([a-zA-Z0-9_-]{6,20})\//);
          if (idMatch?.[1]) cleanId = idMatch[1];
        }
      }
    } catch {
      // Invalid URL
    }
  }

  const candidates = [];
  const seenUrls = new Set();
  const pushCandidate = (cand) => {
    if (!cand?.url || seenUrls.has(cand.url)) return;
    seenUrls.add(cand.url);
    candidates.push(cand);
  };

  if (cleanId && /^[a-zA-Z0-9_-]{6,20}$/.test(cleanId)) {
    if (isLive) {
      pushCandidate({ url: `https://i.ytimg.com/vi/${cleanId}/maxresdefault_live.jpg`, quality: 'HD-1280x720', minBytes: 4000, preferDirectReturn: true });
      pushCandidate({ url: `https://i.ytimg.com/vi/${cleanId}/hq720_live.jpg`, quality: 'HD-1280x720', minBytes: 4000, preferDirectReturn: true });
    }
    pushCandidate({ url: `https://i.ytimg.com/vi/${cleanId}/maxresdefault.jpg`, quality: 'HD-1280x720', minBytes: 4000, preferDirectReturn: true });
    pushCandidate({ url: `https://i.ytimg.com/vi/${cleanId}/hq720.jpg`, quality: 'HD-1280x720', minBytes: 4000, preferDirectReturn: true });
    if (!isLive) {
      pushCandidate({ url: `https://i.ytimg.com/vi/${cleanId}/maxresdefault_live.jpg`, quality: 'HD-1280x720', minBytes: 4000, preferDirectReturn: true });
      pushCandidate({ url: `https://i.ytimg.com/vi/${cleanId}/hq720_live.jpg`, quality: 'HD-1280x720', minBytes: 4000, preferDirectReturn: true });
    }
    // Original vertical Shorts HD thumbnail (720x1280) when 16:9 maxres isn't present
    pushCandidate({ url: `https://i.ytimg.com/vi/${cleanId}/oar2.jpg`, quality: 'SHORTS-HD', minBytes: 4000, preferDirectReturn: true });
    // Original WebP 1280x720 when JPEG maxres is missing
    pushCandidate({ url: `https://i.ytimg.com/vi_webp/${cleanId}/maxresdefault.webp`, quality: 'HD-WEBP', minBytes: 3000 });
    // Exact thumbnail URL extracted from YouTube watch page / API (strip ?sqp= resize first, then exact signed URL)
    if (validatedCleanUrl) {
      try {
        const pu = new URL(validatedCleanUrl);
        if (pu.searchParams.has('sqp')) {
          pushCandidate({ url: `${pu.origin}${pu.pathname}`, quality: 'ORIGINAL', minBytes: 2500 });
        }
      } catch {}
      pushCandidate({ url: validatedCleanUrl, quality: 'ORIGINAL', minBytes: 1500 });
    }
    pushCandidate({ url: `https://i.ytimg.com/vi/${cleanId}/sddefault.jpg`, quality: 'SD-640x480', minBytes: 2500 });
    pushCandidate({ url: `https://i.ytimg.com/vi/${cleanId}/hqdefault.jpg`, quality: 'HQ-480x360', minBytes: 1500 });
    pushCandidate({ url: `https://i.ytimg.com/vi/${cleanId}/mqdefault.jpg`, quality: 'MQ-320x180', minBytes: 500 });
  } else if (validatedCleanUrl) {
    for (const c of buildGoogleOriginalImageUrls(validatedCleanUrl)) {
      pushCandidate(c);
    }
  }

  const IMAGE_HEADERS = {
    'User-Agent': DESKTOP_HEADERS['User-Agent'],
    Accept: 'image/jpeg,image/png,image/webp,image/*;q=0.8,*/*;q=0.5',
  };

  let bestResult = null;
  let bestScore = -1;

  for (const cand of candidates) {
    try {
      const resp = await fetchWithTimeout(cand.url, { headers: IMAGE_HEADERS }, 10000);
      if (!resp.ok) continue;
      const contentType = (resp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
      if (!/^image\//i.test(contentType)) continue;
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length < cand.minBytes) continue;

      const dims = getImageDimensions(buf);
      // Reject YouTube's notorious 120x90 grey "no thumbnail" placeholder when served as 200 OK
      if (cleanId && dims.width > 0 && dims.height > 0 && dims.width <= 120 && dims.height <= 90) {
        continue;
      }

      const ext = /png/i.test(contentType) ? 'png' : /webp/i.test(contentType) ? 'webp' : 'jpg';
      const qualityLabel = dims.width > 0 && dims.height > 0 ? `${dims.width}x${dims.height}` : cand.quality;
      const candidateResult = {
        ok: true,
        buffer: buf,
        contentType,
        width: dims.width,
        height: dims.height,
        quality: qualityLabel,
        filename: `${safeBase} - thumbnail.${ext}`,
      };

      // Return immediately if we already got a genuine original HD+ image (1280x720+, 720x1280+ Shorts, or >= 800px channel original)
      const isTrueHdOriginal =
        (dims.width >= 1280 && dims.height >= 720) ||
        (dims.width >= 720 && dims.height >= 1280) ||
        (!cleanId && Math.max(dims.width, dims.height) >= 800);

      if (isTrueHdOriginal && (cand.preferDirectReturn || !cleanId)) {
        return candidateResult;
      }

      // Score by pixel area first (resolution clarity), then file size (less compression)
      const area = dims.width > 0 && dims.height > 0 ? dims.width * dims.height : buf.length;
      const score = area * 1000 + Math.min(buf.length, 999999);
      if (score > bestScore) {
        bestScore = score;
        bestResult = candidateResult;
      }
      // If we hit a full 1280x720+ image (e.g. WebP original), no need to check lower SD/HQ fallbacks
      if (isTrueHdOriginal) {
        return candidateResult;
      }
    } catch {
      // Try next resolution candidate
    }
  }

  if (bestResult) return bestResult;
  return { ok: false, error: 'Thumbnail tidak tersedia untuk diunduh.' };
}

module.exports = {
  DEFAULT_OPENROUTER_MODEL,
  normalizeOpenRouterModel,
  searchVideos,
  searchChannels,
  refineResearchKeyword,
  enrichVideosWithChannelSubscribers,
  sortItemsBySubscriber,
  getVideoComments,
  getChannelTopVideos,
  getVideoDeepDetails,
  getChannelDeepDetails,
  getVideoTranscript,
  analyzeWithAI,
  startMediaDownload,
  getDownloadStatus,
  getDownloadFilePath,
  saveStagedDownloadToFile,
  fetchYouTubeThumbnailBuffer,
};
