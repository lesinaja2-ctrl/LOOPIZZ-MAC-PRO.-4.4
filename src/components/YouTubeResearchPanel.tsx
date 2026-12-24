import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  TrendingUp,
  Radio,
  Compass,
  Bookmark,
  Search,
  Sparkles,
  FileText,
  Download,
  ExternalLink,
  Copy,
  Check,
  X,
  FolderOpen,
  Users,
  Eye,
  MessageSquare,
  ThumbsUp,
  Settings,
  AlertCircle,
  Loader2,
  Trash2,
  Play,
  Film,
  Music,
  RotateCcw,
  Send,
  CheckCircle2,
  ListMusic,
  ArrowRight,
  Flame,
  Sliders,
  Clock,
  Award,
  Hash,
  Tag,
  ListChecks,
  Link2,
  BarChart3,
  Save,
  Plus,
  Layers,
  Languages,
  Wand2,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
} from 'lucide-react';
import {
  AudioTrack,
  YouTubeResearchVideo,
  YouTubeResearchChannel,
  YouTubeTranscriptLine,
  YouTubeCommentItem,
  YouTubeAnalysisResult,
  YouTubeDeepVideoDetails,
  YouTubeDeepChannelDetails,
  YouTubeSavedResearchItem,
} from '../types';
import { deriveFolderPath, openLocalFolder } from '../utils/openFolder';
import {
  SubscriberSortOrder,
  KeywordSuggestionItem,
  refineKeywordClient,
} from '../utils/ytKeywordEnhancer';

export interface YouTubeDownloadHistoryItem {
  id: string;
  jobId: string;
  videoId: string;
  title: string;
  channelTitle?: string;
  thumbnail?: string;
  format: 'mp4' | 'mp3' | 'm4a';
  filename: string;
  outputPath: string;
  outputFolder: string;
  savedToUserFolder?: boolean;
  fileSizeBytes: number;
  durationSec: number;
  downloadedAt: string;
}

interface YouTubeResearchPanelProps {
  openRouterApiKey: string;
  openRouterModel: string;
  youtubeApiKey: string;
  youtubeCookie: string;
  customGeminiApiKey?: string;
  defaultOutputFolder: string;
  workspaceAudioCount?: number;
  onSendAudioToWorkspace?: (track: AudioTrack) => void;
  onOpenWorkspaceAudio?: () => void;
  onOpenSettings: () => void;
  onOpenQuickApiModal?: () => void;
  onClearYoutubeCookie?: () => void;
  downloadHistory?: YouTubeDownloadHistoryItem[];
  onAddDownloadHistory?: (item: YouTubeDownloadHistoryItem) => void;
  onUpdateDownloadHistory?: (jobId: string, updates: Partial<YouTubeDownloadHistoryItem>) => void;
  onRemoveDownloadHistory?: (id: string) => void;
  onClearDownloadHistory?: () => void;
  onOpenUnifiedDownloads?: () => void;
  totalUnifiedDownloads?: number;
  onSendToOverstem?: (payload: { url: string; title: string; durationSec: number }) => void;
}

const REGION_OPTIONS = [
  { code: 'WORLDWIDE', label: 'Worldwide (Global)' },
  { code: 'ID', label: 'Indonesia (ID)' },
  { code: 'US', label: 'Amerika Serikat (US)' },
  { code: 'GB', label: 'Inggris (UK)' },
  { code: 'JP', label: 'Jepang (JP)' },
  { code: 'KR', label: 'Korea Selatan (KR)' },
  { code: 'MY', label: 'Malaysia (MY)' },
  { code: 'SG', label: 'Singapura (SG)' },
  { code: 'IN', label: 'India (IN)' },
  { code: 'AU', label: 'Australia (AU)' },
  { code: 'CA', label: 'Kanada (CA)' },
  { code: 'DE', label: 'Jerman (DE)' },
  { code: 'FR', label: 'Prancis (FR)' },
  { code: 'BR', label: 'Brasil (BR)' },
  { code: 'TH', label: 'Thailand (TH)' },
  { code: 'VN', label: 'Vietnam (VN)' },
  { code: 'PH', label: 'Filipina (PH)' },
  { code: 'SA', label: 'Arab Saudi (SA)' },
  { code: 'AE', label: 'Uni Emirat Arab (AE)' },
  { code: 'NL', label: 'Belanda (NL)' },
  { code: 'ES', label: 'Spanyol (ES)' },
  { code: 'IT', label: 'Italia (IT)' },
  { code: 'TR', label: 'Turki (TR)' },
  { code: 'TW', label: 'Taiwan (TW)' },
  { code: 'RU', label: 'Rusia (RU)' },
];

const CATEGORY_OPTIONS = [
  { id: 'all', label: 'Semua Kategori' },
  { id: '10', label: 'Musik & Audio' },
  { id: 'lofi_ambient', label: 'Lofi, Ambient & Relaksasi' },
  { id: 'nature_sleep', label: 'Suara Alam & Tidur (Sleep)' },
  { id: 'asmr_study', label: 'ASMR & Study With Me' },
  { id: '20', label: 'Gaming & Esports' },
  { id: '24', label: 'Entertainment & Hiburan' },
  { id: '27', label: 'Edukasi & Pembelajaran' },
  { id: '28', label: 'Sains & Teknologi' },
  { id: 'ai_coding', label: 'AI, Coding & Pemrograman' },
  { id: 'review_gadget', label: 'Review Gadget & Tech' },
  { id: '26', label: 'Tutorial, Gaya & How-To' },
  { id: 'finance_biz', label: 'Bisnis, Keuangan & Investasi' },
  { id: 'podcast_talk', label: 'Podcast & Talkshow' },
  { id: '22', label: 'Vlog & People' },
  { id: '1', label: 'Film & Animasi' },
  { id: '25', label: 'Berita & Politik' },
  { id: '23', label: 'Komedi & Sketsa' },
  { id: '17', label: 'Olahraga' },
  { id: '19', label: 'Travel, Alam & Kuliner' },
  { id: '2', label: 'Otomotif' },
  { id: '15', label: 'Hewan & Peliharaan' },
  { id: 'health_fit', label: 'Kesehatan & Fitness' },
  { id: 'kids_edu', label: 'Anak & Keluarga' },
  { id: 'motivation', label: 'Motivasi & Pengembangan Diri' },
];

const DURATION_OPTIONS = [
  { id: 'all', label: 'Semua Durasi' },
  { id: 'short', label: 'Pendek (< 4 menit)' },
  { id: 'medium', label: 'Sedang (4 - 20 menit)' },
  { id: 'long', label: 'Panjang (> 20 menit)' },
];

const UPLOAD_TIME_OPTIONS = [
  { id: 'any', label: 'Kapan Saja' },
  { id: 'hour', label: '1 Jam Terakhir' },
  { id: 'today', label: 'Hari Ini (24 Jam)' },
  { id: 'week', label: 'Minggu Ini' },
  { id: 'month', label: 'Bulan Ini' },
  { id: 'year', label: 'Tahun Ini' },
];

const SORT_OPTIONS = [
  { id: 'relevance', label: 'Relevan' },
  { id: 'date', label: 'Terbaru (Upload)' },
  { id: 'viewCount', label: 'View Terbanyak' },
  { id: 'rating', label: 'Rating Tertinggi' },
];

const SUBSCRIBER_SORT_OPTIONS: Array<{ id: SubscriberSortOrder; label: string }> = [
  { id: 'relevant', label: 'Relevan' },
  { id: 'most', label: 'Terbanyak' },
  { id: 'least', label: 'Tersedikit' },
];

const SAVED_STORAGE_KEY = 'loopizz_yt_research_saved_v1';
const DOWNLOAD_HISTORY_KEY = 'loopizz_yt_download_history_v1';

function parseDurationTextClient(text?: string): number {
  if (!text) return 0;
  const parts = text
    .trim()
    .split(':')
    .map((n) => parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

const MUSIC_CONTENT_REGEX =
  /\b(music|musik|lagu|song|official\s*(music\s*)?video|official\s*mv|official\s*audio|lyric|lyrics|lirik|mv|cover|acoustic|akustik|karaoke|instrumental|remix|lofi|lo-fi|jazz|pop|rock|dangdut|koplo|band|feat\.?|ft\.?|vevo|topic|ost|soundtrack|singing|singer|penyanyi|piano|guitar|gitar|saxophone|violin|biola|beat|rap|hip[\s-]?hop|r&b|ballad|balada|indie|folk|melody|melodi|chord|chorus|album|single|orchestra|orkestra|acapella|sholawat|nasyid|qasidah|campursari|keroncong|dj|edm|trap|chillhop|symphony|duet|unplugged|live\s*session|music\s*video|audio\s*resmi)\b/i;

function isOverstemEligibleMusicVideo(video: YouTubeResearchVideo, activeCategoryId: string): boolean {
  if (!video || video.isLive) return false;
  const durSec = video.durationSec || parseDurationTextClient(video.durationText);
  if (!durSec || durSec <= 0 || durSec >= 600) return false;

  if (video.categoryId === '10') return true;
  if (activeCategoryId === '10' || activeCategoryId === 'lofi_ambient' || activeCategoryId === 'nature_sleep') {
    return true;
  }

  const combinedText = [
    video.title || '',
    video.channelTitle || '',
    video.descriptionSnippet || '',
    Array.isArray(video.tags) ? video.tags.join(' ') : '',
  ].join(' ');

  if (MUSIC_CONTENT_REGEX.test(combinedText)) return true;
  if (/\b(records|music|musik|vevo)\b/i.test(video.channelTitle || '') || /-\s*topic$/i.test(video.channelTitle || '')) {
    return true;
  }
  return false;
}

const LAST_YT_SAVE_FOLDER_KEY = 'loopizz_yt_last_save_folder_v1';
const YT_RESEARCH_SESSION_KEY = 'loopizz_yt_research_session_v1';

function loadYtResearchSession(): Record<string, any> {
  try {
    const raw = sessionStorage.getItem(YT_RESEARCH_SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {}
  return {};
}

export const YouTubeResearchPanel: React.FC<YouTubeResearchPanelProps> = ({
  openRouterApiKey,
  openRouterModel,
  youtubeApiKey,
  youtubeCookie,
  customGeminiApiKey = '',
  defaultOutputFolder,
  workspaceAudioCount = 0,
  onSendAudioToWorkspace,
  onOpenWorkspaceAudio,
  onOpenSettings,
  onOpenQuickApiModal,
  onClearYoutubeCookie,
  downloadHistory: downloadHistoryProp,
  onAddDownloadHistory,
  onUpdateDownloadHistory,
  onRemoveDownloadHistory,
  onClearDownloadHistory,
  onOpenUnifiedDownloads,
  totalUnifiedDownloads,
  onSendToOverstem,
}) => {
  const initialSessionRef = useRef<Record<string, any> | null>(null);
  if (initialSessionRef.current === null) {
    initialSessionRef.current = loadYtResearchSession();
  }
  const initSess = initialSessionRef.current;

  const [subTab, setSubTab] = useState<'trending' | 'live' | 'niche' | 'saved' | 'downloads'>(
    () => initSess.subTab || 'trending'
  );

  // Shared Search Filters (Trending & Live Terbaru)
  const [keyword, setKeyword] = useState(() => String(initSess.keyword || ''));
  const [region, setRegion] = useState(() => String(initSess.region || 'ID'));
  const [categoryId, setCategoryId] = useState(() => String(initSess.categoryId || 'all'));
  const [duration, setDuration] = useState(() => String(initSess.duration || 'all'));
  const [uploadTime, setUploadTime] = useState(() => String(initSess.uploadTime || 'any'));
  const [order, setOrder] = useState(() => String(initSess.order || 'relevance'));
  const [subscriberSort, setSubscriberSort] = useState<SubscriberSortOrder>(() =>
    initSess.subscriberSort === 'most' || initSess.subscriberSort === 'least' ? initSess.subscriberSort : 'relevant'
  );
  const [autoRefineKeyword, setAutoRefineKeyword] = useState<boolean>(() =>
    initSess.autoRefineKeyword === undefined ? true : Boolean(initSess.autoRefineKeyword)
  );
  const [popularKeywordsPanelMode, setPopularKeywordsPanelMode] = useState<'auto' | 'open' | 'closed'>('auto');
  const [remoteRefinedText, setRemoteRefinedText] = useState<string>('');
  const [remoteRefinedNote, setRemoteRefinedNote] = useState<string>('');
  const [liveYoutubeSuggestions, setLiveYoutubeSuggestions] = useState<string[]>([]);
  const [isTranslatingKeyword, setIsTranslatingKeyword] = useState<boolean>(false);
  const [isFetchingLiveSuggestions, setIsFetchingLiveSuggestions] = useState<boolean>(false);
  const [isEnrichingSubscribers, setIsEnrichingSubscribers] = useState<boolean>(false);
  const [lastEffectiveQuery, setLastEffectiveQuery] = useState<string>('');

  // Results States
  const [trendingVideos, setTrendingVideos] = useState<YouTubeResearchVideo[]>(() =>
    Array.isArray(initSess.trendingVideos) ? initSess.trendingVideos : []
  );
  const [liveVideos, setLiveVideos] = useState<YouTubeResearchVideo[]>(() =>
    Array.isArray(initSess.liveVideos) ? initSess.liveVideos : []
  );
  const [hasSearchedTrending, setHasSearchedTrending] = useState(() => Boolean(initSess.hasSearchedTrending));
  const [hasSearchedLive, setHasSearchedLive] = useState(() => Boolean(initSess.hasSearchedLive));
  const [searchEngineNote, setSearchEngineNote] = useState<string | null>(() => initSess.searchEngineNote ?? null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [cookieResetNotice, setCookieResetNotice] = useState<string | null>(null);
  const [copiedVideoLinkId, setCopiedVideoLinkId] = useState<string | null>(null);
  const [downloadingThumbKey, setDownloadingThumbKey] = useState<string | null>(null);
  const [downloadedThumbKey, setDownloadedThumbKey] = useState<string | null>(null);
  const [downloadedThumbQuality, setDownloadedThumbQuality] = useState<string | null>(null);

  const handleDownloadThumbnail = async (opts: {
    videoId?: string;
    url?: string;
    title?: string;
    isLive?: boolean;
    key: string;
  }) => {
    if (downloadingThumbKey) return;
    setDownloadingThumbKey(opts.key);
    try {
      const params = new URLSearchParams();
      if (opts.videoId) params.set('videoId', opts.videoId);
      if (opts.url) params.set('url', opts.url);
      if (opts.title) params.set('title', opts.title);
      if (opts.isLive) params.set('isLive', '1');

      const resp = await fetch(`/api/yt-research/download-thumbnail?${params.toString()}`);
      if (!resp.ok) throw new Error('Gagal mengunduh thumbnail');
      const blob = await resp.blob();
      const qualityHeader = resp.headers.get('x-thumbnail-quality') || '';
      const disp = resp.headers.get('content-disposition') || '';
      const fnMatch = disp.match(/filename="([^"]+)"/i);
      const fallbackName = `${(opts.title || opts.videoId || 'youtube')
        .replace(/[<>:"/\\|?*]/g, ' ')
        .trim()
        .slice(0, 60) || 'youtube'} - thumbnail.jpg`;
      const filename = fnMatch?.[1] || fallbackName;

      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);

      setDownloadedThumbKey(opts.key);
      setDownloadedThumbQuality(qualityHeader || null);
      window.setTimeout(() => {
        setDownloadedThumbKey((prev) => (prev === opts.key ? null : prev));
        setDownloadedThumbQuality(null);
      }, 3000);
    } catch {
      // Fallback: open direct original-resolution YouTube link (never downgrade to blurry hqdefault)
      const fallbackHref = opts.videoId
        ? `https://i.ytimg.com/vi/${opts.videoId}/${opts.isLive ? 'maxresdefault_live' : 'maxresdefault'}.jpg`
        : opts.url
        ? opts.url.replace(/=[sw]\d+[^/]*$/i, '=s0')
        : '';
      if (fallbackHref) {
        const a = document.createElement('a');
        a.href = fallbackHref;
        a.target = '_blank';
        a.rel = 'noreferrer';
        a.download = `${opts.videoId || 'youtube'}-thumbnail.jpg`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } finally {
      setDownloadingThumbKey(null);
    }
  };

  const handleCopyVideoLink = (video: YouTubeResearchVideo) => {
    const link = video.url || `https://www.youtube.com/watch?v=${video.videoId}`;
    try {
      navigator.clipboard.writeText(link);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = link;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch {}
      document.body.removeChild(ta);
    }
    setCopiedVideoLinkId(video.videoId);
    setTimeout(() => {
      setCopiedVideoLinkId((prev) => (prev === video.videoId ? null : prev));
    }, 2000);
  };

  // Niche Finder States
  const [nicheKeyword, setNicheKeyword] = useState(() => String(initSess.nicheKeyword || ''));
  const [nicheRegion, setNicheRegion] = useState(() => String(initSess.nicheRegion || 'WORLDWIDE'));
  const [nicheSubscriberSort, setNicheSubscriberSort] = useState<SubscriberSortOrder>(() =>
    initSess.nicheSubscriberSort === 'most' || initSess.nicheSubscriberSort === 'least'
      ? initSess.nicheSubscriberSort
      : 'relevant'
  );
  const [nicheChannels, setNicheChannels] = useState<YouTubeResearchChannel[]>(() =>
    Array.isArray(initSess.nicheChannels) ? initSess.nicheChannels : []
  );
  const [nicheSummary, setNicheSummary] = useState<YouTubeAnalysisResult | null>(() => initSess.nicheSummary ?? null);
  const [nicheSummaryProvider, setNicheSummaryProvider] = useState(() => String(initSess.nicheSummaryProvider || ''));
  const [isSearchingNiche, setIsSearchingNiche] = useState(false);
  const [nicheError, setNicheError] = useState<string | null>(null);

  // Live Keyword Refinement & ID -> EN Auto-Translate preview (Trending / Live)
  const localKeywordRefinement = useMemo(
    () => refineKeywordClient(keyword, region, categoryId),
    [keyword, region, categoryId]
  );

  // Live Keyword Refinement preview for Niche Finder
  const localNicheRefinement = useMemo(
    () => refineKeywordClient(nicheKeyword, nicheRegion, 'all'),
    [nicheKeyword, nicheRegion]
  );

  // Debounced server-side keyword refinement, ID -> EN translation, and LIVE YouTube Autocomplete suggestions for ALL keywords
  useEffect(() => {
    const clean = keyword.trim();
    if (clean.length < 2) {
      setRemoteRefinedText('');
      setRemoteRefinedNote('');
      setLiveYoutubeSuggestions([]);
      setIsTranslatingKeyword(false);
      setIsFetchingLiveSuggestions(false);
      return;
    }

    let cancelled = false;
    const needsTranslateNow = autoRefineKeyword && region !== 'ID' && localKeywordRefinement.needsRemoteTranslate;
    if (needsTranslateNow) setIsTranslatingKeyword(true);
    setIsFetchingLiveSuggestions(true);

    const timer = window.setTimeout(async () => {
      try {
        const resp = await fetch('/api/yt-research/refine-keyword', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            keyword: clean,
            region,
            categoryId,
            autoRefine: autoRefineKeyword,
          }),
        });
        const data = await resp.json();
        if (!cancelled && data?.success) {
          if (needsTranslateNow && data.refined && data.wasRefined) {
            setRemoteRefinedText(String(data.refined));
            setRemoteRefinedNote(String(data.reason || ''));
          } else {
            setRemoteRefinedText('');
            setRemoteRefinedNote('');
          }
          if (Array.isArray(data.liveSuggestions)) {
            setLiveYoutubeSuggestions(data.liveSuggestions.map((s: unknown) => String(s || '').trim()).filter(Boolean));
          } else {
            setLiveYoutubeSuggestions([]);
          }
        } else if (!cancelled) {
          setRemoteRefinedText('');
          setRemoteRefinedNote('');
          setLiveYoutubeSuggestions([]);
        }
      } catch {
        if (!cancelled) {
          setRemoteRefinedText('');
          setRemoteRefinedNote('');
          setLiveYoutubeSuggestions([]);
        }
      } finally {
        if (!cancelled) {
          setIsTranslatingKeyword(false);
          setIsFetchingLiveSuggestions(false);
        }
      }
    }, 360);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [keyword, region, categoryId, autoRefineKeyword, localKeywordRefinement.needsRemoteTranslate]);

  const effectivePreviewKeyword = useMemo(() => {
    if (!autoRefineKeyword) return keyword.trim();
    if (remoteRefinedText) return remoteRefinedText;
    return localKeywordRefinement.refined || keyword.trim();
  }, [autoRefineKeyword, keyword, remoteRefinedText, localKeywordRefinement.refined]);

  const effectivePreviewChanged =
    autoRefineKeyword &&
    keyword.trim().length > 0 &&
    effectivePreviewKeyword.toLowerCase() !== keyword.trim().toLowerCase();

  // Show popular keywords automatically for ANY typed keyword (len >= 2) OR ANY chosen category, unless user collapsed it
  const shouldAutoShowPopularKeywords = useMemo(() => {
    if (popularKeywordsPanelMode === 'open') return true;
    if (popularKeywordsPanelMode === 'closed') return false;
    return keyword.trim().length >= 2 || categoryId !== 'all';
  }, [popularKeywordsPanelMode, keyword, categoryId]);

  // Merge LIVE YouTube Autocomplete popular queries + category/dynamic curated suggestions
  const mergedPopularSuggestions = useMemo<KeywordSuggestionItem[]>(() => {
    const clean = keyword.trim();
    const seen = new Set<string>();
    const out: KeywordSuggestionItem[] = [];

    if (clean.length >= 2 && liveYoutubeSuggestions.length > 0) {
      for (const s of liveYoutubeSuggestions.slice(0, 6)) {
        const key = s.toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push({
          keyword: s,
          label: 'Populer YT',
          note:
            region === 'ID'
              ? `Pencarian real-time populer di YouTube Indonesia untuk "${clean}"`
              : `Real-time popular YouTube search suggestion (${region})`,
          isLive: true,
        });
      }
    }

    for (const item of localKeywordRefinement.suggestions) {
      const key = item.keyword.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(item);
      if (out.length >= 9) break;
    }

    return out;
  }, [keyword, liveYoutubeSuggestions, localKeywordRefinement.suggestions, region]);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        YT_RESEARCH_SESSION_KEY,
        JSON.stringify({
          subTab,
          keyword,
          region,
          categoryId,
          duration,
          uploadTime,
          order,
          subscriberSort,
          autoRefineKeyword,
          trendingVideos: trendingVideos.slice(0, 60),
          liveVideos: liveVideos.slice(0, 60),
          hasSearchedTrending,
          hasSearchedLive,
          searchEngineNote,
          nicheKeyword,
          nicheRegion,
          nicheSubscriberSort,
          nicheChannels: nicheChannels.slice(0, 50),
          nicheSummary,
          nicheSummaryProvider,
        })
      );
    } catch {}
  }, [
    subTab,
    keyword,
    region,
    categoryId,
    duration,
    uploadTime,
    order,
    subscriberSort,
    autoRefineKeyword,
    trendingVideos,
    liveVideos,
    hasSearchedTrending,
    hasSearchedLive,
    searchEngineNote,
    nicheKeyword,
    nicheRegion,
    nicheSubscriberSort,
    nicheChannels,
    nicheSummary,
    nicheSummaryProvider,
  ]);

  // Saved Bookmarks
  const [savedItems, setSavedItems] = useState<YouTubeSavedResearchItem[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedItems));
    } catch {}
  }, [savedItems]);

  const savedVideoIds = useMemo(
    () => new Set(savedItems.filter((s) => s.kind === 'video' && s.video).map((s) => s.video!.videoId)),
    [savedItems]
  );
  const savedChannelIds = useMemo(
    () => new Set(savedItems.filter((s) => s.kind === 'channel' && s.channel).map((s) => s.channel!.channelId)),
    [savedItems]
  );

  // Analysis Modal State
  const [analysisModal, setAnalysisModal] = useState<{
    open: boolean;
    kind: 'video' | 'channel';
    video?: YouTubeResearchVideo | null;
    title: string;
    subtitle: string;
    loading: boolean;
    error: string | null;
    provider: string;
    result: YouTubeAnalysisResult | null;
    comments: YouTubeCommentItem[];
    channelVideos: any[];
    videoDetails: YouTubeDeepVideoDetails | null;
    channelDetails: YouTubeDeepChannelDetails | null;
  }>({
    open: false,
    kind: 'video',
    video: null,
    title: '',
    subtitle: '',
    loading: false,
    error: null,
    provider: '',
    result: null,
    comments: [],
    channelVideos: [],
    videoDetails: null,
    channelDetails: null,
  });
  const [copiedKw, setCopiedKw] = useState(false);
  const [copiedTags, setCopiedTags] = useState(false);
  const [copiedDesc, setCopiedDesc] = useState(false);

  // Transcript Modal State
  const [transcriptModal, setTranscriptModal] = useState<{
    open: boolean;
    video: YouTubeResearchVideo | null;
    loading: boolean;
    error: string | null;
    language: string;
    lines: YouTubeTranscriptLine[];
    fullText: string;
    searchQuery: string;
    copied: boolean;
  }>({
    open: false,
    video: null,
    loading: false,
    error: null,
    language: '',
    lines: [],
    fullText: '',
    searchQuery: '',
    copied: false,
  });

  // Download History (List Download)
  const [localDownloadHistory, setLocalDownloadHistory] = useState<YouTubeDownloadHistoryItem[]>(() => {
    try {
      const raw = localStorage.getItem(DOWNLOAD_HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const activeDownloadHistory = downloadHistoryProp ?? localDownloadHistory;
  const [sentToWorkspaceIds, setSentToWorkspaceIds] = useState<Record<string, boolean>>({});
  const [workspaceNotice, setWorkspaceNotice] = useState<string | null>(null);
  const [folderNoticeError, setFolderNoticeError] = useState<string | null>(null);

  useEffect(() => {
    if (downloadHistoryProp !== undefined) return;
    try {
      localStorage.setItem(DOWNLOAD_HISTORY_KEY, JSON.stringify(localDownloadHistory));
    } catch {}
  }, [downloadHistoryProp, localDownloadHistory]);

  const [lastYtSaveFolder, setLastYtSaveFolder] = useState<string>(() => {
    try {
      return localStorage.getItem(LAST_YT_SAVE_FOLDER_KEY) || '';
    } catch {
      return '';
    }
  });
  const [isSavingToFolder, setIsSavingToFolder] = useState(false);
  const [pendingSaveNotification, setPendingSaveNotification] = useState<{
    jobId: string;
    title: string;
    filename: string;
    format: 'mp4' | 'mp3' | 'm4a';
    outputPath: string;
    outputFolder: string;
    savedToUserFolder: boolean;
  } | null>(null);
  const completedJobRecordedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    try {
      if (lastYtSaveFolder) localStorage.setItem(LAST_YT_SAVE_FOLDER_KEY, lastYtSaveFolder);
    } catch {}
  }, [lastYtSaveFolder]);

  // Download Modal State
  const [downloadModal, setDownloadModal] = useState<{
    open: boolean;
    video: YouTubeResearchVideo | null;
    format: 'mp4' | 'mp3' | 'm4a';
    quality: '1080p' | '720p';
    starting: boolean;
    jobId: string | null;
    status: string;
    statusText?: string;
    progress: number;
    filename: string;
    outputPath: string;
    outputFolder: string;
    savedToUserFolder: boolean;
    fileSizeBytes: number;
    durationSec: number;
    error: string | null;
  }>({
    open: false,
    video: null,
    format: 'mp4',
    quality: '1080p',
    starting: false,
    jobId: null,
    status: '',
    statusText: '',
    progress: 0,
    filename: '',
    outputPath: '',
    outputFolder: '',
    savedToUserFolder: false,
    fileSizeBytes: 0,
    durationSec: 0,
    error: null,
  });

  // Poll active download job
  useEffect(() => {
    if (!downloadModal.open || !downloadModal.jobId) return;
    if (downloadModal.status === 'completed' || downloadModal.status === 'error') return;

    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/yt-research/download-status/${downloadModal.jobId}`);
        const data = await res.json();
        if (data?.success && data.job) {
          const j = data.job;
          const resolvedDur =
            Math.max(
              0,
              Number(j.durationSec || 0) ||
                downloadModal.video?.durationSec ||
                parseDurationTextClient(downloadModal.video?.durationText) ||
                0
            );
          const resolvedPath = j.outputPath || downloadModal.outputPath || '';
          const resolvedFolder = j.outputFolder || '';
          const resolvedFilename = j.filename || downloadModal.filename || '';
          const isSavedFlag = Boolean(j.savedToUserFolder);

          setDownloadModal((prev) => ({
            ...prev,
            status: j.status,
            statusText: j.statusText || (Array.isArray(j.logs) && j.logs.length > 0 ? j.logs[j.logs.length - 1] : prev.statusText),
            progress: j.progress ?? prev.progress,
            filename: resolvedFilename,
            outputPath: resolvedPath || prev.outputPath,
            outputFolder: resolvedFolder,
            savedToUserFolder: prev.savedToUserFolder || isSavedFlag,
            fileSizeBytes: j.fileSizeBytes || 0,
            durationSec: resolvedDur || prev.durationSec,
            error: j.error || null,
          }));

          if (j.status === 'completed' && (resolvedPath || resolvedFilename) && !completedJobRecordedRef.current.has(j.jobId)) {
            completedJobRecordedRef.current.add(j.jobId);
            const fmt = ((j.format as 'mp4' | 'mp3' | 'm4a') || downloadModal.format);
            const itemTitle = j.title || downloadModal.video?.title || resolvedFilename;
            const newItem: YouTubeDownloadHistoryItem = {
              id: j.jobId || `dl_${Date.now()}`,
              jobId: j.jobId || downloadModal.jobId || '',
              videoId: j.videoId || downloadModal.video?.videoId || '',
              title: itemTitle,
              channelTitle: downloadModal.video?.channelTitle || '',
              thumbnail: downloadModal.video?.thumbnail || '',
              format: fmt,
              filename: resolvedFilename,
              outputPath: resolvedPath,
              outputFolder: resolvedFolder,
              savedToUserFolder: isSavedFlag,
              fileSizeBytes: j.fileSizeBytes || 0,
              durationSec: resolvedDur,
              downloadedAt: new Date().toISOString(),
            };
            if (onAddDownloadHistory) {
              onAddDownloadHistory(newItem);
            } else {
              setLocalDownloadHistory((prev) => {
                const filtered = prev.filter(
                  (it) => it.jobId !== newItem.jobId && (!newItem.outputPath || it.outputPath !== newItem.outputPath)
                );
                return [newItem, ...filtered].slice(0, 100);
              });
            }

            setPendingSaveNotification({
              jobId: newItem.jobId,
              title: itemTitle,
              filename: resolvedFilename,
              format: fmt,
              outputPath: resolvedPath,
              outputFolder: resolvedFolder,
              savedToUserFolder: isSavedFlag,
            });
          }
        }
      } catch {}
    }, 900);

    return () => clearInterval(timer);
  }, [
    downloadModal.open,
    downloadModal.jobId,
    downloadModal.status,
    downloadModal.video,
    downloadModal.format,
    downloadModal.outputPath,
    downloadModal.filename,
    onAddDownloadHistory,
  ]);

  // Execute Video Search (Trending or Live Terbaru)
  const handleRunVideoSearch = async (targetMode: 'trending' | 'live', overrideFilters?: {
    keyword?: string;
    region?: string;
    categoryId?: string;
    duration?: string;
    uploadTime?: string;
    order?: string;
    subscriberSort?: SubscriberSortOrder;
    autoRefineKeyword?: boolean;
  }) => {
    setIsSearching(true);
    setSearchError(null);
    setSearchEngineNote(null);

    try {
      const effectiveSubSort = overrideFilters?.subscriberSort ?? subscriberSort;
      const effectiveAutoRefine = overrideFilters?.autoRefineKeyword ?? autoRefineKeyword;
      const rawKw = overrideFilters?.keyword ?? keyword;

      const resp = await fetch('/api/yt-research/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyword: rawKw,
          region: overrideFilters?.region ?? region,
          categoryId: overrideFilters?.categoryId ?? categoryId,
          duration: overrideFilters?.duration ?? duration,
          uploadTime: overrideFilters?.uploadTime ?? uploadTime,
          order: overrideFilters?.order ?? order,
          subscriberSort: effectiveSubSort,
          autoRefineKeyword: effectiveAutoRefine,
          mode: targetMode,
          maxResults: 50,
          youtubeApiKey,
        }),
      });
      const rawText = await resp.text();
      let data: any = null;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(`Respon server tidak valid (HTTP ${resp.status}). Pastikan server internal aktif.`);
      }
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || `Gagal mengambil data riset YouTube (HTTP ${resp.status}).`);
      }

      const list: YouTubeResearchVideo[] = Array.isArray(data.videos) ? data.videos : [];
      if (targetMode === 'live') {
        setLiveVideos(list);
        setHasSearchedLive(true);
      } else {
        setTrendingVideos(list);
        setHasSearchedTrending(true);
      }

      if (data.keywordRefined && data.effectiveKeyword) {
        setLastEffectiveQuery(String(data.effectiveKeyword));
      } else {
        setLastEffectiveQuery('');
      }

      const queryNote =
        data.keywordRefined && data.effectiveKeyword
          ? ` · Keyword dipakai: "${data.effectiveKeyword}"`
          : '';
      const subNote =
        effectiveSubSort === 'most'
          ? ' · Urut Subscriber: Terbanyak'
          : effectiveSubSort === 'least'
          ? ' · Urut Subscriber: Tersedikit'
          : '';
      setSearchEngineNote(
        data.warning || `Sumber data: ${data.engine} (${list.length} hasil ditemukan)${queryNote}${subNote}`
      );
    } catch (err: any) {
      setSearchError(err.message || 'Terjadi kesalahan saat mencari video YouTube.');
    } finally {
      setIsSearching(false);
    }
  };

  // Enrich subscriber counts on-the-fly when user changes Subscriber sort on already loaded results
  const handleSubscriberSortChange = async (nextSort: SubscriberSortOrder) => {
    setSubscriberSort(nextSort);
    if (nextSort === 'relevant') return;

    const targetList = subTab === 'live' ? liveVideos : trendingVideos;
    if (targetList.length === 0) return;

    const alreadyHasSubData = targetList.some(
      (v) => typeof v.channelSubscriberCount === 'number' && v.channelSubscriberCount > 0
    );
    if (alreadyHasSubData) return;

    setIsEnrichingSubscribers(true);
    try {
      const resp = await fetch('/api/yt-research/enrich-subscribers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videos: targetList,
          subscriberSort: nextSort,
          youtubeApiKey,
        }),
      });
      const data = await resp.json();
      if (resp.ok && data?.success && Array.isArray(data.videos)) {
        if (subTab === 'live') {
          setLiveVideos(data.videos);
        } else {
          setTrendingVideos(data.videos);
        }
      }
    } catch {
      // Keep current list silently if enrichment fails
    } finally {
      setIsEnrichingSubscribers(false);
    }
  };

  // Clear YouTube Cookies & reset research cache to fetch clean realtime data
  const handleResetCookiesAndCache = async () => {
    if (onClearYoutubeCookie) {
      onClearYoutubeCookie();
    }
    setTrendingVideos([]);
    setLiveVideos([]);
    setNicheChannels([]);
    setNicheSummary(null);
    setSearchError(null);
    setSearchEngineNote(null);
    setCookieResetNotice(
      'Cookie YouTube & cache pencarian berhasil dihapus. Data riset kini mengambil hasil realtime bersih sesuai Lokasi/Negara yang dipilih.'
    );
    setTimeout(() => setCookieResetNotice(null), 5000);

    if (subTab === 'trending' || subTab === 'live') {
      await handleRunVideoSearch(subTab);
    }
  };

  // Execute Niche Finder Search + AI Niche Overview
  const handleRunNicheFinder = async () => {
    const clean = nicheKeyword.trim();
    if (!clean) {
      setNicheError('Masukkan kata kunci niche terlebih dahulu (contoh: Tutorial Coding, Review Gadget).');
      return;
    }

    setIsSearchingNiche(true);
    setNicheError(null);
    setNicheSummary(null);

    try {
      const resp = await fetch('/api/yt-research/channels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyword: clean,
          region: nicheRegion,
          subscriberSort: nicheSubscriberSort,
          autoRefineKeyword,
          maxResults: 30,
          youtubeApiKey,
        }),
      });
      const data = await resp.json();
      if (!data?.success) {
        throw new Error(data?.error || 'Gagal mencari channel pada niche tersebut.');
      }

      const channels: YouTubeResearchChannel[] = Array.isArray(data.channels) ? data.channels : [];
      setNicheChannels(channels);

      // Run AI overview analysis for the niche
      try {
        const aiResp = await fetch('/api/yt-research/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'niche',
            keyword: data.effectiveKeyword || clean,
            region: nicheRegion,
            channels,
            openRouterApiKey,
            openRouterModel,
            youtubeApiKey,
          }),
        });
        const aiJson = await aiResp.json();
        if (aiJson?.success && aiJson.analysis) {
          setNicheSummary(aiJson.analysis);
          setNicheSummaryProvider(aiJson.provider || '');
        }
      } catch {}
    } catch (err: any) {
      setNicheError(err.message || 'Gagal menganalisis niche.');
    } finally {
      setIsSearchingNiche(false);
    }
  };

  // Analyze Single Video
  const handleAnalyzeVideo = async (video: YouTubeResearchVideo) => {
    setAnalysisModal({
      open: true,
      kind: 'video',
      video,
      title: video.title,
      subtitle: `${video.channelTitle} · ${video.viewCountText}`,
      loading: true,
      error: null,
      provider: '',
      result: null,
      comments: [],
      channelVideos: [],
      videoDetails: null,
      channelDetails: null,
    });

    try {
      const resp = await fetch('/api/yt-research/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'video',
          video,
          openRouterApiKey,
          openRouterModel,
          youtubeApiKey,
        }),
      });
      const data = await resp.json();
      if (!data?.success) throw new Error(data?.error || 'Gagal menganalisis video.');
      setAnalysisModal((prev) => ({
        ...prev,
        loading: false,
        provider: data.provider || '',
        result: data.analysis || null,
        comments: Array.isArray(data.comments) ? data.comments : [],
        videoDetails: data.videoDetails || null,
      }));
    } catch (err: any) {
      setAnalysisModal((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Gagal melakukan analisa AI.',
      }));
    }
  };

  // Analyze Single Channel
  const handleAnalyzeChannel = async (channel: YouTubeResearchChannel) => {
    setAnalysisModal({
      open: true,
      kind: 'channel',
      title: channel.title,
      subtitle: `${channel.subscriberCountText} ${channel.handle ? `· ${channel.handle}` : ''}`,
      loading: true,
      error: null,
      provider: '',
      result: null,
      comments: [],
      channelVideos: [],
      videoDetails: null,
      channelDetails: null,
    });

    try {
      const resp = await fetch('/api/yt-research/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'channel',
          channel,
          openRouterApiKey,
          openRouterModel,
          youtubeApiKey,
        }),
      });
      const data = await resp.json();
      if (!data?.success) throw new Error(data?.error || 'Gagal menganalisis channel.');
      setAnalysisModal((prev) => ({
        ...prev,
        loading: false,
        provider: data.provider || '',
        result: data.analysis || null,
        channelVideos: Array.isArray(data.channelVideos) ? data.channelVideos : [],
        channelDetails: data.channelDetails || null,
      }));
    } catch (err: any) {
      setAnalysisModal((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Gagal menganalisis channel.',
      }));
    }
  };

  // Fetch Transcript
  const handleOpenTranscript = async (video: YouTubeResearchVideo) => {
    setTranscriptModal({
      open: true,
      video,
      loading: true,
      error: null,
      language: '',
      lines: [],
      fullText: '',
      searchQuery: '',
      copied: false,
    });

    try {
      const resp = await fetch('/api/yt-research/transcript', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoId: video.videoId,
          youtubeCookie,
          lang: 'id',
        }),
      });
      const data = await resp.json();
      if (!data?.success && (!Array.isArray(data?.lines) || data.lines.length === 0)) {
        setTranscriptModal((prev) => ({
          ...prev,
          loading: false,
          error: data?.error || 'Transkrip tidak tersedia untuk video ini.',
        }));
        return;
      }

      setTranscriptModal((prev) => ({
        ...prev,
        loading: false,
        language: data.language || 'Auto',
        lines: data.lines || [],
        fullText: data.fullText || '',
      }));
    } catch (err: any) {
      setTranscriptModal((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Gagal mengambil transkrip video.',
      }));
    }
  };

  const handleCopyTranscript = () => {
    const text = transcriptModal.lines
      .map((l) => `[${l.startFormatted}] ${l.text}`)
      .join('\n');
    navigator.clipboard.writeText(text).then(() => {
      setTranscriptModal((prev) => ({ ...prev, copied: true }));
      setTimeout(() => setTranscriptModal((prev) => ({ ...prev, copied: false })), 1800);
    });
  };

  const handleDownloadTranscriptFile = (ext: 'txt' | 'srt') => {
    if (transcriptModal.lines.length === 0) return;
    let content = '';
    if (ext === 'txt') {
      content = transcriptModal.lines.map((l) => `[${l.startFormatted}] ${l.text}`).join('\n');
    } else {
      const toSrtTime = (sec: number) => {
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const s = Math.floor(sec % 60);
        const ms = Math.floor((sec % 1) * 1000);
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
      };
      content = transcriptModal.lines
        .map((l, idx) => `${idx + 1}\n${toSrtTime(l.startSec)} --> ${toSrtTime(l.endSec)}\n${l.text}\n`)
        .join('\n');
    }

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Transkrip_${(transcriptModal.video?.title || 'youtube').replace(/[^a-zA-Z0-9]/g, '_').slice(0, 35)}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Toggle Save Video or Channel
  const handleToggleSaveVideo = (video: YouTubeResearchVideo) => {
    setSavedItems((prev) => {
      const exists = prev.some((item) => item.kind === 'video' && item.video?.videoId === video.videoId);
      if (exists) {
        return prev.filter((item) => !(item.kind === 'video' && item.video?.videoId === video.videoId));
      }
      return [
        {
          id: `vid_${video.videoId}`,
          kind: 'video',
          savedAt: new Date().toISOString(),
          video,
        },
        ...prev,
      ];
    });
  };

  const handleToggleSaveChannel = (channel: YouTubeResearchChannel) => {
    setSavedItems((prev) => {
      const exists = prev.some((item) => item.kind === 'channel' && item.channel?.channelId === channel.channelId);
      if (exists) {
        return prev.filter((item) => !(item.kind === 'channel' && item.channel?.channelId === channel.channelId));
      }
      return [
        {
          id: `ch_${channel.channelId}`,
          kind: 'channel',
          savedAt: new Date().toISOString(),
          channel,
        },
        ...prev,
      ];
    });
  };

  // Open & Start Fast Video/Audio Download (stages first, notifies user to choose save folder when done)
  const handleOpenDownload = (video: YouTubeResearchVideo) => {
    setFolderNoticeError(null);
    setDownloadModal({
      open: true,
      video,
      format: 'mp4',
      quality: '1080p',
      starting: false,
      jobId: null,
      status: '',
      progress: 0,
      filename: '',
      outputPath: '',
      outputFolder: '',
      savedToUserFolder: false,
      fileSizeBytes: 0,
      durationSec: video.durationSec || parseDurationTextClient(video.durationText) || 0,
      error: null,
    });
  };

  const handleStartDownload = async () => {
    if (!downloadModal.video) return;
    setFolderNoticeError(null);
    setDownloadModal((prev) => ({
      ...prev,
      starting: true,
      error: null,
      status: 'preparing',
      statusText: 'Menyiapkan koneksi unduhan YouTube...',
      progress: 5,
      savedToUserFolder: false,
      outputFolder: '',
    }));

    try {
      const resp = await fetch('/api/yt-research/download-start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoId: downloadModal.video.videoId,
          url: downloadModal.video.url,
          title: downloadModal.video.title,
          format: downloadModal.format,
          quality: downloadModal.quality,
          outputFolder: '',
          youtubeCookie,
        }),
      });
      const data = await resp.json();
      if (!data?.success) {
        throw new Error(data?.error || 'Gagal memulai proses unduhan.');
      }
      setDownloadModal((prev) => ({
        ...prev,
        starting: false,
        jobId: data.jobId,
        status: data.job?.status || 'downloading',
        progress: data.job?.progress || 10,
        outputPath: data.job?.outputPath || prev.outputPath,
        outputFolder: '',
        savedToUserFolder: false,
        filename: data.job?.filename || '',
      }));
    } catch (err: any) {
      setDownloadModal((prev) => ({
        ...prev,
        starting: false,
        status: 'error',
        error: err.message || 'Gagal mengunduh media.',
      }));
    }
  };

  const handleChooseFolderAndSave = async (params: {
    jobId: string;
    title: string;
    filename: string;
    format: 'mp4' | 'mp3' | 'm4a';
    stagedPath?: string;
  }) => {
    setFolderNoticeError(null);
    setIsSavingToFolder(true);

    const applySavedUpdate = (savedPath: string, savedFolder: string, savedFilename: string) => {
      if (savedFolder) setLastYtSaveFolder(savedFolder);

      if (downloadModal.jobId === params.jobId) {
        setDownloadModal((prev) => ({
          ...prev,
          outputPath: savedPath,
          outputFolder: savedFolder,
          filename: savedFilename || prev.filename,
          savedToUserFolder: true,
        }));
      }

      if (pendingSaveNotification?.jobId === params.jobId) {
        setPendingSaveNotification((prev) =>
          prev
            ? {
                ...prev,
                outputPath: savedPath,
                outputFolder: savedFolder,
                filename: savedFilename || prev.filename,
                savedToUserFolder: true,
              }
            : null
        );
      }

      if (onUpdateDownloadHistory) {
        onUpdateDownloadHistory(params.jobId, {
          outputPath: savedPath,
          outputFolder: savedFolder,
          filename: savedFilename || params.filename,
          savedToUserFolder: true,
        });
      } else {
        setLocalDownloadHistory((prev) =>
          prev.map((it) =>
            it.jobId === params.jobId
              ? {
                  ...it,
                  outputPath: savedPath,
                  outputFolder: savedFolder,
                  filename: savedFilename || it.filename,
                  savedToUserFolder: true,
                }
              : it
          )
        );
      }
    };

    try {
      const desktopBridge = (window as any).loopizzDesktop;
      const dialogPayload = {
        title: params.title || params.filename || 'YouTube Media',
        extension: params.format || 'mp4',
        initialFolder: lastYtSaveFolder || defaultOutputFolder || '',
      };

      let dlgData: any = null;
      if (desktopBridge && typeof desktopBridge.sunoSaveDialog === 'function') {
        dlgData = await desktopBridge.sunoSaveDialog(dialogPayload);
      } else {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 20000);
        try {
          const dlgResp = await fetch('/api/yt-research/save-dialog', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(dialogPayload),
            signal: controller.signal,
          });
          dlgData = dlgResp.ok ? await dlgResp.json() : { success: false, headless: true };
        } catch {
          dlgData = { success: false, headless: true };
        } finally {
          window.clearTimeout(timeoutId);
        }
      }

      if (dlgData?.canceled) {
        return;
      }

      if (dlgData?.success && dlgData.filePath) {
        const saveResp = await fetch('/api/yt-research/save-to-folder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jobId: params.jobId,
            targetPath: dlgData.filePath,
            stagedPath: params.stagedPath || '',
          }),
        });
        const saveData = await saveResp.json();
        if (!saveResp.ok || !saveData?.success) {
          throw new Error(saveData?.error || 'Gagal menyimpan file ke folder pilihan.');
        }
        applySavedUpdate(saveData.outputPath, saveData.outputFolder, saveData.filename);
      } else {
        // Cloud / browser fallback: trigger direct browser download prompt
        const dlUrl = `/api/yt-research/download-file/${encodeURIComponent(params.jobId)}`;
        const link = document.createElement('a');
        link.href = dlUrl;
        link.download = params.filename || `${params.title || 'youtube_media'}.${params.format}`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        applySavedUpdate(params.stagedPath || '', 'Browser Downloads', params.filename);
      }
    } catch (err: any) {
      setFolderNoticeError(err?.message || 'Gagal menyimpan file ke folder.');
    } finally {
      setIsSavingToFolder(false);
    }
  };

  const handleSendDownloadToWorkspace = (params: {
    idKey: string;
    title: string;
    filename: string;
    outputPath: string;
    jobId?: string;
    durationSec?: number;
    channelTitle?: string;
  }) => {
    if (!onSendAudioToWorkspace) return;
    const streamUrl = params.outputPath
      ? `/api/yt-research/stream-local?filePath=${encodeURIComponent(params.outputPath)}`
      : params.jobId
      ? `/api/yt-research/download-file/${encodeURIComponent(params.jobId)}`
      : '';
    if (!streamUrl) return;

    const cleanName = (params.title || params.filename || 'YouTube Audio').replace(/\.(mp4|mp3|m4a)$/i, '');
    const estDur = params.durationSec && params.durationSec > 0 ? Math.round(params.durationSec) : 180;

    const newTrack: AudioTrack = {
      id: `yt_audio_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      artist: params.channelTitle || undefined,
      url: streamUrl,
      localPath: params.outputPath || undefined,
      duration: estDur,
      volume: 1.0,
      isMuted: false,
      order: workspaceAudioCount,
    };

    onSendAudioToWorkspace(newTrack);
    setSentToWorkspaceIds((prev) => ({ ...prev, [params.idKey]: true }));
    setWorkspaceNotice(`"${cleanName}" berhasil dikirim ke Workspace Audio.`);
    setTimeout(() => {
      setWorkspaceNotice((curr) => (curr?.includes(cleanName) ? null : curr));
    }, 5000);
  };

  const handleOpenFolder = async (folderPath: string, filePath?: string) => {
    setFolderNoticeError(null);
    const res = await openLocalFolder(folderPath, filePath);
    if (!res.success) {
      setFolderNoticeError(res.error || 'Gagal membuka folder penyimpanan di Explorer.');
    }
  };

  const currentVideos = useMemo(() => {
    const rawList = subTab === 'live' ? liveVideos : trendingVideos;
    if (subscriberSort === 'relevant' || rawList.length <= 1) return rawList;
    return rawList
      .map((item, idx) => ({ item, idx }))
      .sort((a, b) => {
        const aCount = Number(a.item.channelSubscriberCount || 0);
        const bCount = Number(b.item.channelSubscriberCount || 0);
        const aKnown = Number.isFinite(aCount) && aCount > 0;
        const bKnown = Number.isFinite(bCount) && bCount > 0;
        if (aKnown && !bKnown) return -1;
        if (!aKnown && bKnown) return 1;
        if (!aKnown && !bKnown) return a.idx - b.idx;
        if (subscriberSort === 'most') {
          return bCount !== aCount ? bCount - aCount : a.idx - b.idx;
        }
        return aCount !== bCount ? aCount - bCount : a.idx - b.idx;
      })
      .map((entry) => entry.item);
  }, [subTab, liveVideos, trendingVideos, subscriberSort]);

  const sortedNicheChannels = useMemo(() => {
    if (nicheSubscriberSort === 'relevant' || nicheChannels.length <= 1) return nicheChannels;
    return nicheChannels
      .map((item, idx) => ({ item, idx }))
      .sort((a, b) => {
        const aCount = Number(a.item.subscriberCount || 0);
        const bCount = Number(b.item.subscriberCount || 0);
        const aKnown = Number.isFinite(aCount) && aCount > 0;
        const bKnown = Number.isFinite(bCount) && bCount > 0;
        if (aKnown && !bKnown) return -1;
        if (!aKnown && bKnown) return 1;
        if (!aKnown && !bKnown) return a.idx - b.idx;
        if (nicheSubscriberSort === 'most') {
          return bCount !== aCount ? bCount - aCount : a.idx - b.idx;
        }
        return aCount !== bCount ? aCount - bCount : a.idx - b.idx;
      })
      .map((entry) => entry.item);
  }, [nicheChannels, nicheSubscriberSort]);

  return (
    <div className="max-w-[1600px] w-full mx-auto px-4 lg:px-6 py-4 flex flex-col gap-5 pb-16">
      {/* Top Research Header */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 lg:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2.5">
            <TrendingUp className="w-5 h-5 text-emerald-400" />
            <h1 className="text-lg font-bold text-white tracking-tight">
              Riset YouTube &amp; Strategi Konten Realtime
            </h1>
          </div>
          <p className="text-xs text-neutral-400 max-w-3xl">
            Cari video trending hingga 50 hasil realtime, pantau siaran Live, temukan channel niche potensial, ekstrak transkrip, analisa perilaku penonton dengan AI, dan unduh video/audio dengan cepat.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs shrink-0">
          <div className="px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-neutral-300 flex items-center gap-2">
            <Sparkles className={`w-3.5 h-3.5 ${openRouterApiKey ? 'text-emerald-400' : 'text-amber-400'}`} />
            <span>
              AI Engine:{' '}
              <strong className="text-white">
                {openRouterApiKey ? `OpenRouter (${openRouterModel.split('/')[1] || openRouterModel})` : 'Gemini / Lokal Fallback'}
              </strong>
            </span>
          </div>

          <button
            onClick={handleResetCookiesAndCache}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30 rounded-lg font-semibold transition-colors whitespace-nowrap"
            title="Hapus Session Cookie YouTube & reset cache hasil agar pencarian 100% realtime sesuai lokasi"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Hapus Cookie &amp; Reset</span>
          </button>

          <button
            type="button"
            onClick={onOpenQuickApiModal || onOpenSettings}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-emerald-500/20 to-amber-500/20 hover:from-emerald-500/30 hover:to-amber-500/30 text-amber-200 border border-amber-400/45 rounded-lg font-bold transition-colors whitespace-nowrap shadow-sm"
            title="Tambahkan API Key OpenRouter dan YouTube Data API v3 (bisa banyak key sekaligus untuk rotasi otomatis & langsung tersimpan ke Pengaturan)"
          >
            <Plus className="w-3.5 h-3.5 text-emerald-300" />
            <span>Tambahkan API Key OpenRouter &amp; YouTube API v3</span>
            {(() => {
              const orCount = openRouterApiKey ? openRouterApiKey.split(/[\r\n,;]+/).filter((k) => k.trim().length >= 6).length : 0;
              const ytCount = youtubeApiKey ? youtubeApiKey.split(/[\r\n,;]+/).filter((k) => k.trim().length >= 6).length : 0;
              const total = orCount + ytCount;
              return total > 0 ? (
                <span className="px-1.5 py-0.5 rounded bg-black/40 text-[10px] font-mono text-emerald-300">
                  {orCount} OR · {ytCount} YT
                </span>
              ) : null;
            })()}
          </button>

          <button
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg font-semibold transition-colors whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5 text-amber-400" />
            <span>Pengaturan</span>
          </button>
        </div>
      </div>

      {cookieResetNotice && (
        <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>{cookieResetNotice}</span>
          </div>
          <button
            onClick={() => setCookieResetNotice(null)}
            className="text-neutral-400 hover:text-white p-0.5"
            aria-label="Tutup notifikasi"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Notifikasi Simpan Folder Setelah Download Cepat Selesai */}
      {pendingSaveNotification && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-3 ${
            pendingSaveNotification.savedToUserFolder
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
              : 'bg-amber-500/10 border-amber-500/40 text-amber-200'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {pendingSaveNotification.savedToUserFolder ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <FolderOpen className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0">
              <div className="font-bold">
                {pendingSaveNotification.savedToUserFolder
                  ? `File ${pendingSaveNotification.format.toUpperCase()} Berhasil Disimpan ke Folder Pilihan!`
                  : `Download ${pendingSaveNotification.format.toUpperCase()} Selesai! Pilih Folder Penyimpanan`}
              </div>
              <div className="text-[11px] font-mono opacity-85 truncate">
                {pendingSaveNotification.savedToUserFolder
                  ? pendingSaveNotification.outputPath || pendingSaveNotification.filename
                  : pendingSaveNotification.filename || pendingSaveNotification.title}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!pendingSaveNotification.savedToUserFolder ? (
              <button
                type="button"
                disabled={isSavingToFolder}
                onClick={() =>
                  handleChooseFolderAndSave({
                    jobId: pendingSaveNotification.jobId,
                    title: pendingSaveNotification.title,
                    filename: pendingSaveNotification.filename,
                    format: pendingSaveNotification.format,
                    stagedPath: pendingSaveNotification.outputPath,
                  })
                }
                className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold rounded-lg transition-colors disabled:opacity-60"
              >
                {isSavingToFolder ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Simpan ke Folder...</span>
              </button>
            ) : (
              pendingSaveNotification.outputFolder &&
              pendingSaveNotification.outputFolder !== 'Browser Downloads' && (
                <button
                  type="button"
                  onClick={() =>
                    handleOpenFolder(
                      deriveFolderPath(pendingSaveNotification.outputFolder, pendingSaveNotification.outputPath),
                      pendingSaveNotification.outputPath
                    )
                  }
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-bold rounded-lg transition-colors"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Buka Folder</span>
                </button>
              )
            )}
            <button
              type="button"
              onClick={() => setPendingSaveNotification(null)}
              className="p-1 text-neutral-400 hover:text-white rounded"
              aria-label="Tutup notifikasi simpan folder"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Sub-tabs Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-neutral-900 border border-neutral-800 rounded-xl overflow-x-auto">
          <button
            onClick={() => setSubTab('trending')}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
              subTab === 'trending'
                ? 'bg-emerald-500 text-neutral-950 shadow-sm'
                : 'text-neutral-300 hover:text-white hover:bg-neutral-800/60'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Trending (Max 50 Video)</span>
          </button>

          <button
            onClick={() => setSubTab('live')}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
              subTab === 'live'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-neutral-300 hover:text-white hover:bg-neutral-800/60'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>Live Terbaru</span>
          </button>

          <button
            onClick={() => setSubTab('niche')}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
              subTab === 'niche'
                ? 'bg-amber-500 text-neutral-950 shadow-sm'
                : 'text-neutral-300 hover:text-white hover:bg-neutral-800/60'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Niche Finder</span>
          </button>

          <button
            onClick={() => setSubTab('saved')}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
              subTab === 'saved'
                ? 'bg-neutral-100 text-neutral-950 shadow-sm'
                : 'text-neutral-300 hover:text-white hover:bg-neutral-800/60'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>Tersimpan ({savedItems.length})</span>
          </button>

          <button
            onClick={() => {
              if (onOpenUnifiedDownloads) {
                onOpenUnifiedDownloads();
              } else {
                setSubTab('downloads');
              }
            }}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
              subTab === 'downloads'
                ? 'bg-cyan-500 text-neutral-950 shadow-sm'
                : 'text-neutral-300 hover:text-white hover:bg-neutral-800/60'
            }`}
          >
            <ListMusic className="w-3.5 h-3.5" />
            <span>List Download ({totalUnifiedDownloads ?? activeDownloadHistory.length})</span>
          </button>
        </div>

        {searchEngineNote && (subTab === 'trending' || subTab === 'live') && (
          <span className="text-[11px] font-mono text-neutral-400 tabular-nums">
            {searchEngineNote}
          </span>
        )}
      </div>

      {/* ================================================================= */}
      {/* TAB A & B: TRENDING & LIVE TERBARU                                 */}
      {/* ================================================================= */}
      {(subTab === 'trending' || subTab === 'live') && (
        <div className="flex flex-col gap-4">
          {/* Filter Panel */}
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 flex flex-col gap-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
              <div className="md:col-span-5 flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold text-neutral-300">
                    Kata Kunci / Keyword Riset:
                  </label>
                  <div className="flex items-center gap-2">
                    <label
                      className="inline-flex items-center gap-1 text-[10px] text-emerald-300 cursor-pointer select-none"
                      title="Sempurnakan kata kunci umum otomatis & terjemahkan ke Bahasa Inggris saat lokasi di luar Indonesia"
                    >
                      <input
                        type="checkbox"
                        checked={autoRefineKeyword}
                        onChange={(e) => setAutoRefineKeyword(e.target.checked)}
                        className="accent-emerald-500 w-3 h-3 rounded"
                      />
                      <span>Sempurnakan Otomatis</span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setPopularKeywordsPanelMode((prev) => {
                          const currentlyOpen =
                            prev === 'open' || (prev === 'auto' && (keyword.trim().length >= 2 || categoryId !== 'all'));
                          return currentlyOpen ? 'closed' : 'open';
                        })
                      }
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300 hover:text-amber-200 transition-colors"
                      title="Lihat daftar & keterangan keyword populer untuk semua kata kunci & semua kategori"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Keyword Populer</span>
                      {shouldAutoShowPopularKeywords ? (
                        <ChevronUp className="w-3 h-3" />
                      ) : (
                        <ChevronDown className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleRunVideoSearch(subTab);
                    }}
                    placeholder={
                      subTab === 'live'
                        ? 'Ketik topik apa saja: musik, berita, game, coding, kajian, olahraga...'
                        : 'Ketik kata kunci apa saja: musik, kuliner, saham, excel, kucing, gadget...'
                    }
                    className="w-full pl-9 pr-3 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-white placeholder-neutral-500 focus:outline-none focus:border-emerald-500 text-xs"
                  />
                </div>
              </div>

              <div className="md:col-span-3 flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-neutral-300">Lokasi / Negara:</label>
                <select
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className="px-2.5 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-neutral-100 text-xs focus:outline-none focus:border-emerald-500"
                >
                  {REGION_OPTIONS.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-4 flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-neutral-300">Kategori Konten:</label>
                <select
                  value={categoryId}
                  onChange={(e) => {
                    setCategoryId(e.target.value);
                    if (e.target.value !== 'all') {
                      setPopularKeywordsPanelMode('auto');
                    }
                  }}
                  className="px-2.5 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-neutral-100 text-xs focus:outline-none focus:border-emerald-500"
                >
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Auto-Refinement & Auto-Translate Preview Bar */}
            {(effectivePreviewChanged || isTranslatingKeyword) && (
              <div className="px-3 py-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  {region !== 'ID' ? (
                    <Languages className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  )}
                  <span className="text-neutral-300">
                    {region !== 'ID' ? 'Auto-Translate (ID → EN):' : 'Penyempurnaan Otomatis:'}
                  </span>
                  {isTranslatingKeyword ? (
                    <span className="inline-flex items-center gap-1 text-sky-300 font-medium">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Menerjemahkan kata kunci...
                    </span>
                  ) : (
                    <>
                      <strong className="text-emerald-300 font-semibold">
                        &ldquo;{effectivePreviewKeyword}&rdquo;
                      </strong>
                      {(remoteRefinedNote || localKeywordRefinement.reason) && (
                        <span className="text-neutral-400 hidden sm:inline">
                          — {remoteRefinedNote || localKeywordRefinement.reason}
                        </span>
                      )}
                    </>
                  )}
                </div>
                {!isTranslatingKeyword && effectivePreviewKeyword && (
                  <button
                    type="button"
                    onClick={() => {
                      setKeyword(effectivePreviewKeyword);
                      handleRunVideoSearch(subTab, { keyword: effectivePreviewKeyword });
                    }}
                    className="px-2.5 py-1 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/40 rounded-md font-semibold transition-colors whitespace-nowrap"
                  >
                    Pakai &amp; Cari
                  </button>
                )}
              </div>
            )}

            {/* Keterangan Keyword Populer yang Sering Dipakai (SEMUA Kata Kunci & SEMUA Kategori/Niche) */}
            {shouldAutoShowPopularKeywords && (
              <div className="p-3 bg-neutral-950/90 border border-neutral-800 rounded-lg flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>{localKeywordRefinement.topicLabel} — Keyword yang Sering Dicari:</span>
                    {isFetchingLiveSuggestions && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-normal text-sky-300">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Memuat tren YouTube...
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-neutral-400">
                    {region === 'ID'
                      ? 'Klik keyword untuk langsung memakai & meriset di YouTube Indonesia'
                      : 'Lokasi luar Indonesia aktif — keyword otomatis menyesuaikan Bahasa Inggris'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                  {mergedPopularSuggestions.map((item) => (
                    <button
                      key={item.keyword}
                      type="button"
                      onClick={() => {
                        setKeyword(item.keyword);
                        handleRunVideoSearch(subTab, { keyword: item.keyword });
                      }}
                      className="text-left p-2 bg-neutral-900 hover:bg-neutral-800/90 border border-neutral-800 hover:border-emerald-500/45 rounded-lg transition-colors group flex flex-col gap-0.5"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] font-semibold text-emerald-300 group-hover:text-emerald-200 truncate">
                          {item.keyword}
                        </span>
                        <span
                          className={`text-[9px] font-mono shrink-0 uppercase ${
                            item.isLive ? 'text-sky-400 font-semibold' : 'text-neutral-500'
                          }`}
                        >
                          {item.label}
                        </span>
                      </div>
                      <span className="text-[10px] text-neutral-400 leading-snug line-clamp-1">
                        {item.note}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 text-xs items-end">
              <div className="lg:col-span-2 flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-neutral-300">Durasi Video:</label>
                <select
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  className="px-2.5 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-neutral-100 text-xs focus:outline-none focus:border-emerald-500"
                >
                  {DURATION_OPTIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2 flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-neutral-300">Waktu Upload:</label>
                <select
                  value={uploadTime}
                  onChange={(e) => setUploadTime(e.target.value)}
                  className="px-2.5 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-neutral-100 text-xs focus:outline-none focus:border-emerald-500"
                >
                  {UPLOAD_TIME_OPTIONS.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-3 flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-neutral-300">Urutkan Berdasarkan:</label>
                <select
                  value={order}
                  onChange={(e) => setOrder(e.target.value)}
                  className="px-2.5 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-neutral-100 text-xs focus:outline-none focus:border-emerald-500"
                >
                  {SORT_OPTIONS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2 flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-neutral-300 flex items-center justify-between gap-1">
                  <span>Subscriber:</span>
                  {isEnrichingSubscribers && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-normal">
                      <Loader2 className="w-2.5 h-2.5 animate-spin" />
                      Memuat...
                    </span>
                  )}
                </label>
                <select
                  value={subscriberSort}
                  onChange={(e) => handleSubscriberSortChange(e.target.value as SubscriberSortOrder)}
                  className="px-2.5 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-neutral-100 text-xs focus:outline-none focus:border-emerald-500"
                >
                  {SUBSCRIBER_SORT_OPTIONS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-3 flex items-center gap-2">
                <button
                  disabled={isSearching}
                  onClick={() => handleRunVideoSearch(subTab)}
                  className={`w-full py-2.5 px-4 font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
                    subTab === 'live'
                      ? 'bg-red-600 hover:bg-red-500 text-white'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-neutral-950'
                  } disabled:opacity-60`}
                >
                  {isSearching ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Mencari Realtime...</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4" />
                      <span>{subTab === 'live' ? 'Riset Live Sekarang' : 'Riset'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {lastEffectiveQuery && !effectivePreviewChanged && (
              <div className="text-[11px] text-neutral-400 flex items-center gap-1.5">
                <Wand2 className="w-3 h-3 text-emerald-400 shrink-0" />
                <span>
                  Hasil terakhir memakai kata kunci yang disempurnakan:{' '}
                  <strong className="text-emerald-300">&ldquo;{lastEffectiveQuery}&rdquo;</strong>
                </span>
              </div>
            )}

            {searchError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-xs text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{searchError}</span>
              </div>
            )}
          </div>

          {/* Results Grid */}
          {isSearching ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-neutral-900 border border-neutral-800 rounded-xl p-3 flex flex-col gap-3 animate-pulse"
                >
                  <div className="aspect-video w-full bg-neutral-800 rounded-lg" />
                  <div className="h-4 bg-neutral-800 rounded w-4/5" />
                  <div className="h-3 bg-neutral-800 rounded w-1/2" />
                </div>
              ))}
            </div>
          ) : currentVideos.length === 0 ? (
            <div className="bg-neutral-900/60 border border-neutral-800 rounded-xl p-10 text-center flex flex-col items-center gap-2.5">
              {subTab === 'live' ? (
                <Radio className="w-8 h-8 text-red-400" />
              ) : (
                <TrendingUp className="w-8 h-8 text-emerald-400" />
              )}
              <h3 className="text-sm font-bold text-white">
                {(subTab === 'live' ? hasSearchedLive : hasSearchedTrending)
                  ? subTab === 'live'
                    ? 'Tidak Ada Siaran Live Ditemukan untuk Filter Ini'
                    : 'Tidak Ada Video Ditemukan untuk Filter Ini'
                  : subTab === 'live'
                  ? 'Siap Memantau Channel YouTube yang Sedang Live'
                  : 'Siap Melakukan Riset Video Trending YouTube'}
              </h3>
              <p className="text-xs text-neutral-400 max-w-md">
                {(subTab === 'live' ? hasSearchedLive : hasSearchedTrending) ? (
                  'Coba ubah kata kunci atau klik tombol di bawah untuk mereset filter dan mencari ulang secara global/realtime.'
                ) : (
                  <>
                    Atur kata kunci, negara, kategori, durasi, waktu upload, dan urutan di atas, lalu klik{' '}
                    <strong>{subTab === 'live' ? 'Riset Live Sekarang' : 'Riset'}</strong> untuk memuat hingga 50 video realtime.
                  </>
                )}
              </p>
              {(subTab === 'live' ? hasSearchedLive : hasSearchedTrending) && (
                <button
                  type="button"
                  onClick={() => {
                    setKeyword('');
                    setCategoryId('all');
                    setDuration('all');
                    setUploadTime('any');
                    setOrder('relevance');
                    setSubscriberSort('relevant');
                    handleRunVideoSearch(subTab, {
                      keyword: '',
                      categoryId: 'all',
                      duration: 'all',
                      uploadTime: 'any',
                      order: 'relevance',
                      subscriberSort: 'relevant',
                    });
                  }}
                  className="mt-1 px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-white border border-neutral-700 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Reset Filter &amp; Cari Ulang</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {currentVideos.map((v, idx) => {
                const isSaved = savedVideoIds.has(v.videoId);
                return (
                  <article
                    key={v.videoId}
                    className="bg-neutral-900 border border-neutral-800 hover:border-neutral-700 rounded-xl overflow-hidden flex flex-col transition-colors"
                  >
                    {/* Thumbnail */}
                    <div className="relative aspect-video bg-neutral-950 overflow-hidden group">
                      <img
                        src={v.thumbnail}
                        alt={v.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent pointer-events-none" />
                      <div className="absolute top-2.5 left-2.5 text-[11px] font-mono font-bold text-white bg-black/75 px-2 py-0.5 rounded tabular-nums">
                        #{idx + 1}
                      </div>
                      <div
                        className={`absolute bottom-2.5 right-2.5 text-[11px] font-mono font-bold px-2 py-0.5 rounded tabular-nums ${
                          v.isLive ? 'bg-red-600 text-white' : 'bg-black/80 text-neutral-100'
                        }`}
                      >
                        {v.isLive ? 'LIVE' : v.durationText}
                      </div>
                      <a
                        href={v.url}
                        target="_blank"
                        rel="noreferrer"
                        className="absolute bottom-2.5 left-2.5 text-[11px] font-semibold text-white/90 hover:text-white bg-black/65 px-2 py-0.5 rounded flex items-center gap-1"
                      >
                        <Play className="w-3 h-3" />
                        <span>Tonton</span>
                      </a>
                    </div>

                    {/* Content */}
                    <div className="p-3.5 flex flex-col gap-2.5 flex-1 justify-between">
                      <div className="flex flex-col gap-1.5">
                        <h3 className="text-sm font-semibold text-white leading-snug line-clamp-2">
                          {v.title}
                        </h3>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-400 tabular-nums">
                          <a
                            href={v.channelUrl || v.url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-neutral-200 hover:text-emerald-300 truncate max-w-[170px]"
                          >
                            {v.channelTitle}
                          </a>
                          {v.channelSubscriberCountText && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-amber-300/95 font-medium">
                                <Users className="w-3 h-3 shrink-0" />
                                {v.channelSubscriberCountText}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{v.viewCountText}</span>
                          {v.publishedText && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{v.publishedText}</span>
                            </>
                          )}
                        </div>

                        {v.descriptionSnippet && (
                          <p className="text-[11px] text-neutral-500 line-clamp-2 leading-relaxed">
                            {v.descriptionSnippet}
                          </p>
                        )}
                      </div>

                      {/* Open & Copy Link Row */}
                      <div className="pt-2 border-t border-neutral-800 flex flex-col gap-1.5 text-[11px]">
                        <div className="grid grid-cols-2 gap-1.5">
                          <a
                            href={v.url || `https://www.youtube.com/watch?v=${v.videoId}`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center justify-center gap-1.5 px-2 py-1.5 bg-neutral-800/90 hover:bg-neutral-700 text-neutral-100 border border-neutral-700 rounded-lg font-semibold transition-colors whitespace-nowrap"
                            title="Buka video ini langsung di YouTube"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0 text-emerald-400" />
                            <span>Buka Video</span>
                          </a>

                          <button
                            type="button"
                            onClick={() => handleCopyVideoLink(v)}
                            className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg font-semibold border transition-colors whitespace-nowrap ${
                              copiedVideoLinkId === v.videoId
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : 'bg-neutral-800/90 hover:bg-neutral-700 text-neutral-100 border-neutral-700'
                            }`}
                            title="Salin link URL video YouTube ke clipboard"
                          >
                            {copiedVideoLinkId === v.videoId ? (
                              <>
                                <Check className="w-3 h-3 shrink-0" />
                                <span>Link Tersalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3 shrink-0 text-sky-400" />
                                <span>Salin Link</span>
                              </>
                            )}
                          </button>
                        </div>

                        {/* 4 Required Action Buttons: Analis, Transkip, Simpan, Download Video/Audio */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          <button
                            onClick={() => handleAnalyzeVideo(v)}
                            className="flex items-center justify-center gap-1 px-2 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg font-semibold transition-colors whitespace-nowrap"
                            title="Analisa video, tren, kata kunci & komentar penonton dengan AI"
                          >
                            <Sparkles className="w-3 h-3 shrink-0" />
                            <span>Analis</span>
                          </button>

                          <button
                            onClick={() => handleOpenTranscript(v)}
                            className="flex items-center justify-center gap-1 px-2 py-1.5 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 rounded-lg font-semibold transition-colors whitespace-nowrap"
                            title="Ambil transkrip / subtitle video"
                          >
                            <FileText className="w-3 h-3 shrink-0" />
                            <span>Transkip</span>
                          </button>

                          <button
                            onClick={() => handleToggleSaveVideo(v)}
                            className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg font-semibold border transition-colors whitespace-nowrap ${
                              isSaved
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border-neutral-700'
                            }`}
                          >
                            <Bookmark className="w-3 h-3 shrink-0" />
                            <span>{isSaved ? 'Tersimpan' : 'Simpan'}</span>
                          </button>

                          <button
                            onClick={() => handleOpenDownload(v)}
                            className="flex items-center justify-center gap-1 px-2 py-1.5 bg-neutral-800 hover:bg-emerald-600 hover:text-neutral-950 text-neutral-100 border border-neutral-700 hover:border-emerald-500 rounded-lg font-semibold transition-colors whitespace-nowrap"
                            title="Download Video MP4 atau Audio MP3/M4A dengan cepat"
                          >
                            <Download className="w-3 h-3 shrink-0" />
                            <span>Download</span>
                          </button>
                        </div>

                        {onSendToOverstem && isOverstemEligibleMusicVideo(v, categoryId) && (
                          <button
                            type="button"
                            onClick={() =>
                              onSendToOverstem({
                                url: v.url || `https://www.youtube.com/watch?v=${v.videoId}`,
                                title: v.title,
                                durationSec: v.durationSec || parseDurationTextClient(v.durationText),
                              })
                            }
                            className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-gradient-to-r from-violet-500/20 to-teal-500/20 hover:from-violet-500/35 hover:to-teal-500/35 text-violet-200 border border-violet-400/45 rounded-lg font-bold transition-colors whitespace-nowrap"
                            title="Kirim link YouTube musik (< 10 menit) ini langsung ke menu Overstem untuk pisah stem, RVC & lirik"
                          >
                            <Layers className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                            <span>Overstem</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB C: NICHE FINDER                                               */}
      {/* ================================================================= */}
      {subTab === 'niche' && (
        <div className="flex flex-col gap-4">
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 flex flex-col gap-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs items-end">
              <div className="md:col-span-5 flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-neutral-300">
                  Masukkan Keyword Niche Target:
                </label>
                <div className="relative">
                  <Compass className="w-3.5 h-3.5 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={nicheKeyword}
                    onChange={(e) => setNicheKeyword(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleRunNicheFinder();
                    }}
                    placeholder="Contoh: musik, Tutorial Coding, Review Gadget, Lofi Relaxing Music..."
                    className="w-full pl-9 pr-3 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-white placeholder-neutral-500 focus:outline-none focus:border-amber-500 text-xs"
                  />
                </div>
              </div>

              <div className="md:col-span-2 flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-neutral-300">Region / Negara:</label>
                <select
                  value={nicheRegion}
                  onChange={(e) => setNicheRegion(e.target.value)}
                  className="px-2.5 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-neutral-100 text-xs focus:outline-none focus:border-amber-500"
                >
                  {REGION_OPTIONS.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2 flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-neutral-300">Subscriber:</label>
                <select
                  value={nicheSubscriberSort}
                  onChange={(e) => setNicheSubscriberSort(e.target.value as SubscriberSortOrder)}
                  className="px-2.5 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-neutral-100 text-xs focus:outline-none focus:border-amber-500"
                >
                  {SUBSCRIBER_SORT_OPTIONS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <button
                  disabled={isSearchingNiche}
                  onClick={handleRunNicheFinder}
                  className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-neutral-950 font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  {isSearchingNiche ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Menganalisis Niche...</span>
                    </>
                  ) : (
                    <>
                      <Compass className="w-4 h-4" />
                      <span>Analisis Niche</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {autoRefineKeyword &&
              localNicheRefinement.wasRefined &&
              localNicheRefinement.refined.toLowerCase() !== nicheKeyword.trim().toLowerCase() && (
                <div className="px-3 py-1.5 bg-amber-500/10 border border-amber-500/30 rounded-lg flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 text-amber-200">
                    {nicheRegion !== 'ID' ? (
                      <Languages className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    ) : (
                      <Wand2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    )}
                    <span>
                      {nicheRegion !== 'ID' ? 'Auto-Translate (ID → EN):' : 'Disempurnakan Otomatis:'}{' '}
                      <strong className="text-white">&ldquo;{localNicheRefinement.refined}&rdquo;</strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNicheKeyword(localNicheRefinement.refined)}
                    className="px-2 py-0.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 rounded font-semibold"
                  >
                    Pakai
                  </button>
                </div>
              )}

            {nicheKeyword.trim().length >= 2 && localNicheRefinement.suggestions.length > 0 && (
              <div className="p-2.5 bg-neutral-950/90 border border-neutral-800 rounded-lg flex flex-col gap-1.5">
                <span className="text-[10px] font-semibold text-amber-300 flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  {localNicheRefinement.topicLabel} — Contoh Keyword Niche Populer:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {localNicheRefinement.suggestions.slice(0, 6).map((item) => (
                    <button
                      key={item.keyword}
                      type="button"
                      onClick={() => setNicheKeyword(item.keyword)}
                      title={item.note}
                      className="px-2 py-1 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 hover:border-amber-500/40 rounded text-[11px] text-emerald-300 transition-colors"
                    >
                      {item.keyword}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-400">
              <span>Ide cepat:</span>
              {['lagu populer terbaru Indonesia', 'Tutorial Coding', 'Review Gadget', 'Lofi Study Beats', 'Suara Hujan Tidur', 'Bisnis & AI'].map(
                (preset) => (
                  <button
                    key={preset}
                    onClick={() => setNicheKeyword(preset)}
                    className="px-2.5 py-1 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-md text-neutral-300 transition-colors"
                  >
                    {preset}
                  </button>
                )
              )}
            </div>

            {nicheError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-xs text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{nicheError}</span>
              </div>
            )}
          </div>

          {/* Niche AI Market Overview */}
          {nicheSummary && (
            <div className="bg-neutral-900 border border-amber-500/30 rounded-xl p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800 pb-2.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-bold text-white">
                    Analisa Peluang Niche: {nicheKeyword}
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-amber-300">{nicheSummaryProvider}</span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
                <div className="flex flex-col gap-1">
                  <span className="font-semibold text-neutral-300">Potensi &amp; Persaingan Pasar</span>
                  <p className="text-neutral-400 leading-relaxed">{nicheSummary.ringkasanPerforma}</p>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="font-semibold text-neutral-300">Sub-Niche Potensial</span>
                  <ul className="space-y-1 text-neutral-400">
                    {(nicheSummary.topikDanSudutKontenBaru || []).map((t, i) => (
                      <li key={i}>• {t}</li>
                    ))}
                  </ul>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="font-semibold text-neutral-300">Kata Kunci Niche Disarankan</span>
                  <p className="text-emerald-300 font-mono text-[11px] leading-relaxed">
                    {(nicheSummary.kataKunciSEO || []).join(' · ')}
                  </p>
                </div>
              </div>

              {nicheSummary.rekomendasiJamUpload && (
                <div className="p-3 bg-neutral-950 border border-amber-500/25 rounded-lg flex flex-col gap-1 text-xs">
                  <span className="font-semibold text-amber-300 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" /> Rekomendasi Jam &amp; Hari Upload Terbaik (WIB)
                  </span>
                  <p className="text-neutral-300 leading-relaxed">{nicheSummary.rekomendasiJamUpload}</p>
                </div>
              )}
            </div>
          )}

          {/* Channels Grid */}
          {nicheChannels.length === 0 && !isSearchingNiche ? (
            <div className="bg-neutral-900/60 border border-neutral-800 rounded-xl p-10 text-center flex flex-col items-center gap-2">
              <Users className="w-8 h-8 text-amber-400" />
              <h3 className="text-sm font-bold text-white">Temukan Channel Kompetitor &amp; Peluang Niche</h3>
              <p className="text-xs text-neutral-400 max-w-md">
                Masukkan keyword niche seperti <em>Tutorial Coding</em> atau <em>Review Gadget</em> lalu klik <strong>Analisis Niche</strong> untuk melihat daftar channel aktif beserta analisa AI-nya.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {sortedNicheChannels.map((ch) => {
                const isSaved = savedChannelIds.has(ch.channelId);
                return (
                  <div
                    key={ch.channelId}
                    className="bg-neutral-900 border border-neutral-800 hover:border-neutral-700 rounded-xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-12 h-12 rounded-full bg-neutral-800 overflow-hidden shrink-0 flex items-center justify-center border border-neutral-700">
                        {ch.avatar ? (
                          <img
                            src={ch.avatar}
                            alt={ch.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Users className="w-5 h-5 text-neutral-400" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-bold text-white truncate">{ch.title}</h3>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-400 tabular-nums mt-0.5">
                          <span className="text-amber-300 font-semibold">{ch.subscriberCountText}</span>
                          {ch.handle && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{ch.handle}</span>
                            </>
                          )}
                          {ch.videoCountText && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{ch.videoCountText}</span>
                            </>
                          )}
                        </div>
                        {ch.description && (
                          <p className="text-[11px] text-neutral-500 line-clamp-2 mt-1.5 leading-relaxed">
                            {ch.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-neutral-800 flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5">
                        <a
                          href={ch.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 px-2.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg font-medium transition-colors"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Buka</span>
                        </a>
                        <button
                          onClick={() => handleToggleSaveChannel(ch)}
                          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium border transition-colors ${
                            isSaved
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border-neutral-700'
                          }`}
                        >
                          <Bookmark className="w-3 h-3" />
                          <span>{isSaved ? 'Disimpan' : 'Simpan'}</span>
                        </button>
                      </div>

                      <button
                        onClick={() => handleAnalyzeChannel(ch)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Analisa Channel</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB D: TERSIMPAN (SAVED VIDEOS & CHANNELS)                        */}
      {/* ================================================================= */}
      {subTab === 'saved' && (
        <div className="flex flex-col gap-3">
          {savedItems.length === 0 ? (
            <div className="bg-neutral-900/60 border border-neutral-800 rounded-xl p-10 text-center flex flex-col items-center gap-2">
              <Bookmark className="w-8 h-8 text-neutral-500" />
              <h3 className="text-sm font-bold text-white">Belum Ada Data Riset Tersimpan</h3>
              <p className="text-xs text-neutral-400">
                Klik tombol <strong>Simpan</strong> pada video Trending, Live, atau Channel di Niche Finder untuk menyimpannya di sini.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {savedItems.map((item) => {
                if (item.kind === 'video' && item.video) {
                  const v = item.video;
                  return (
                    <div
                      key={item.id}
                      className="bg-neutral-900 border border-neutral-800 rounded-xl p-3.5 flex flex-col gap-2.5 justify-between"
                    >
                      <div className="flex gap-3">
                        <img
                          src={v.thumbnail}
                          alt={v.title}
                          referrerPolicy="no-referrer"
                          className="w-28 h-16 object-cover rounded-lg shrink-0 bg-neutral-950"
                        />
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xs font-bold text-white line-clamp-2">{v.title}</h4>
                          <p className="text-[11px] text-neutral-400 mt-1 truncate">
                            {v.channelTitle} · {v.viewCountText}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-neutral-800 text-[11px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            onClick={() => handleAnalyzeVideo(v)}
                            className="px-2.5 py-1 bg-amber-500/15 text-amber-300 border border-amber-500/30 rounded font-semibold"
                          >
                            Analis
                          </button>
                          <button
                            onClick={() => handleOpenTranscript(v)}
                            className="px-2.5 py-1 bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 rounded font-semibold"
                          >
                            Transkip
                          </button>
                          <button
                            onClick={() => handleOpenDownload(v)}
                            className="px-2.5 py-1 bg-neutral-800 text-neutral-200 border border-neutral-700 rounded font-semibold"
                          >
                            Download
                          </button>
                          {onSendToOverstem && isOverstemEligibleMusicVideo(v, 'all') && (
                            <button
                              type="button"
                              onClick={() =>
                                onSendToOverstem({
                                  url: v.url || `https://www.youtube.com/watch?v=${v.videoId}`,
                                  title: v.title,
                                  durationSec: v.durationSec || parseDurationTextClient(v.durationText),
                                })
                              }
                              className="px-2.5 py-1 bg-violet-500/20 hover:bg-violet-500/35 text-violet-200 border border-violet-400/45 rounded font-bold flex items-center gap-1"
                            >
                              <Layers className="w-3 h-3 text-teal-300" />
                              <span>Overstem</span>
                            </button>
                          )}
                        </div>
                        <button
                          onClick={() => handleToggleSaveVideo(v)}
                          className="p-1.5 text-neutral-500 hover:text-red-400"
                          title="Hapus dari tersimpan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                }

                if (item.kind === 'channel' && item.channel) {
                  const ch = item.channel;
                  return (
                    <div
                      key={item.id}
                      className="bg-neutral-900 border border-neutral-800 rounded-xl p-3.5 flex flex-col gap-2.5 justify-between"
                    >
                      <div className="flex items-center gap-3">
                        <img
                          src={ch.avatar}
                          alt={ch.title}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-full object-cover bg-neutral-950 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xs font-bold text-white truncate">{ch.title}</h4>
                          <p className="text-[11px] text-amber-300 mt-0.5">{ch.subscriberCountText}</p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-neutral-800 text-[11px]">
                        <button
                          onClick={() => handleAnalyzeChannel(ch)}
                          className="px-3 py-1 bg-amber-500 text-neutral-950 font-bold rounded"
                        >
                          Analisa Channel
                        </button>
                        <button
                          onClick={() => handleToggleSaveChannel(ch)}
                          className="p-1.5 text-neutral-500 hover:text-red-400"
                          title="Hapus dari tersimpan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                }
                return null;
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB E: LIST DOWNLOAD (AUTO-SAVED TO LOCAL DRIVE + SEND TO AUDIO)  */}
      {/* ================================================================= */}
      {subTab === 'downloads' && (
        <div className="flex flex-col gap-4">
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-col gap-0.5">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <ListMusic className="w-4 h-4 text-cyan-400" />
                <span>Daftar File Download Tersimpan di Lokal Drive</span>
              </h2>
              <p className="text-neutral-400">
                Setiap hasil unduhan otomatis disimpan ke folder lokal Anda. Klik <strong className="text-neutral-200">Kirim ke Workspace (Audio)</strong> untuk langsung memakainya sebagai musik/audio track.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {onOpenWorkspaceAudio && (
                <button
                  type="button"
                  onClick={onOpenWorkspaceAudio}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 border border-neutral-700 rounded-lg font-semibold transition-colors"
                >
                  <span>Buka Workspace Audio ({workspaceAudioCount})</span>
                  <ArrowRight className="w-3.5 h-3.5 text-emerald-400" />
                </button>
              )}
              {activeDownloadHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (onClearDownloadHistory) onClearDownloadHistory();
                    else setLocalDownloadHistory([]);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30 rounded-lg font-semibold transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Bersihkan List</span>
                </button>
              )}
            </div>
          </div>

          {folderNoticeError && (
            <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-300 flex items-center justify-between gap-2">
              <span>{folderNoticeError}</span>
              <button type="button" onClick={() => setFolderNoticeError(null)} className="text-[11px] font-semibold hover:underline">
                Tutup
              </button>
            </div>
          )}

          {workspaceNotice && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>{workspaceNotice}</span>
              </div>
              {onOpenWorkspaceAudio && (
                <button
                  type="button"
                  onClick={onOpenWorkspaceAudio}
                  className="px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-bold rounded-md text-[11px] flex items-center gap-1"
                >
                  <span>Lihat di Workspace Audio</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {activeDownloadHistory.length === 0 ? (
            <div className="bg-neutral-900/60 border border-neutral-800 rounded-xl p-10 text-center flex flex-col items-center gap-2">
              <Download className="w-8 h-8 text-cyan-400/70" />
              <h3 className="text-sm font-bold text-white">Belum Ada File di List Download</h3>
              <p className="text-xs text-neutral-400 max-w-md">
                Unduh Video MP4 atau Audio MP3/M4A dari tab <strong>Trending</strong> atau <strong>Live Terbaru</strong>. File otomatis masuk ke daftar ini dan siap dikirim ke Workspace Audio.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {activeDownloadHistory.map((item) => {
                const isSent = Boolean(sentToWorkspaceIds[item.id]);
                const durMin = Math.floor((item.durationSec || 0) / 60);
                const durSec = Math.floor((item.durationSec || 0) % 60);
                const durLabel = item.durationSec > 0 ? `${durMin}:${String(durSec).padStart(2, '0')}` : null;
                return (
                  <div
                    key={item.id}
                    className="bg-neutral-900 border border-neutral-800 hover:border-neutral-700 rounded-xl p-3.5 flex flex-col gap-3 justify-between"
                  >
                    <div className="flex gap-3">
                      {item.thumbnail ? (
                        <img
                          src={item.thumbnail}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-28 h-16 object-cover rounded-lg shrink-0 bg-neutral-950"
                        />
                      ) : (
                        <div className="w-28 h-16 rounded-lg bg-neutral-950 border border-neutral-800 flex items-center justify-center shrink-0">
                          {item.format === 'mp4' ? (
                            <Film className="w-5 h-5 text-cyan-400" />
                          ) : (
                            <Music className="w-5 h-5 text-emerald-400" />
                          )}
                        </div>
                      )}
                      <div className="min-w-0 flex-1 flex flex-col gap-1">
                        <h4 className="text-xs font-bold text-white line-clamp-2 leading-snug">{item.title}</h4>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-400 font-mono tabular-nums">
                          <span className="text-cyan-300 font-bold uppercase">{item.format}</span>
                          {item.fileSizeBytes > 0 && (
                            <>
                              <span>·</span>
                              <span>{(item.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB</span>
                            </>
                          )}
                          {durLabel && (
                            <>
                              <span>·</span>
                              <span>{durLabel}</span>
                            </>
                          )}
                        </div>
                        <div
                          className="text-[10px] font-mono text-neutral-500 truncate"
                          title={item.outputPath || item.filename}
                        >
                          {item.outputPath || item.filename}
                        </div>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {onSendAudioToWorkspace && (
                          <button
                            type="button"
                            onClick={() =>
                              handleSendDownloadToWorkspace({
                                idKey: item.id,
                                title: item.title,
                                filename: item.filename,
                                outputPath: item.outputPath,
                                jobId: item.jobId,
                                durationSec: item.durationSec,
                                channelTitle: item.channelTitle,
                              })
                            }
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-colors whitespace-nowrap ${
                              isSent
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : 'bg-emerald-500 hover:bg-emerald-400 text-neutral-950'
                            }`}
                          >
                            {isSent ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Terkirim (+Kirim Lagi)</span>
                              </>
                            ) : (
                              <>
                                <Send className="w-3.5 h-3.5" />
                                <span>Kirim ke Workspace (Audio)</span>
                              </>
                            )}
                          </button>
                        )}

                        {item.savedToUserFolder === false && item.jobId ? (
                          <button
                            type="button"
                            disabled={isSavingToFolder}
                            onClick={() =>
                              handleChooseFolderAndSave({
                                jobId: item.jobId,
                                title: item.title,
                                filename: item.filename,
                                format: item.format,
                                stagedPath: item.outputPath,
                              })
                            }
                            className="flex items-center gap-1.5 px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold rounded-lg transition-colors"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>Simpan ke Folder</span>
                          </button>
                        ) : (item.outputFolder || item.outputPath) ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenFolder(
                                deriveFolderPath(item.outputFolder, item.outputPath),
                                item.outputPath
                              )
                            }
                            className="flex items-center gap-1.5 px-2.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg font-semibold transition-colors"
                          >
                            <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                            <span>Buka Folder</span>
                          </button>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          if (onRemoveDownloadHistory) onRemoveDownloadHistory(item.id);
                          else setLocalDownloadHistory((prev) => prev.filter((x) => x.id !== item.id));
                        }}
                        className="p-1.5 text-neutral-500 hover:text-red-400 rounded-lg hover:bg-neutral-800"
                        title="Hapus dari daftar riwayat (file lokal tetap aman)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 1: SUPER COMPLETE DEEP AI ANALYSIS (VIDEO & CHANNEL)        */}
      {/* ================================================================= */}
      {analysisModal.open && (
        <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-5xl bg-neutral-900 border border-neutral-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 bg-neutral-950/60 gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                  <h3 className="text-sm font-bold text-white truncate">
                    Intelijen Lengkap &amp; Pola Kreator ({analysisModal.kind === 'channel' ? 'Channel' : 'Video'})
                  </h3>
                </div>
                <p className="text-xs text-neutral-400 truncate mt-0.5">
                  {analysisModal.title} · {analysisModal.subtitle}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!analysisModal.loading && analysisModal.videoDetails?.videoId && (
                  <button
                    type="button"
                    disabled={downloadingThumbKey === `video-${analysisModal.videoDetails.videoId}`}
                    onClick={() =>
                      handleDownloadThumbnail({
                        videoId: analysisModal.videoDetails!.videoId,
                        url: analysisModal.videoDetails!.thumbnailUrl || analysisModal.video?.thumbnail,
                        title: analysisModal.videoDetails!.title || analysisModal.title,
                        isLive: Boolean(analysisModal.videoDetails!.isLiveContent),
                        key: `video-${analysisModal.videoDetails!.videoId}`,
                      })
                    }
                    className="px-3 py-1.5 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-60"
                    title="Unduh File Thumbnail Asli Resolusi Tertinggi (Jernih / Tanpa Kompresi)"
                  >
                    {downloadingThumbKey === `video-${analysisModal.videoDetails.videoId}` ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : downloadedThumbKey === `video-${analysisModal.videoDetails.videoId}` ? (
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {downloadedThumbKey === `video-${analysisModal.videoDetails.videoId}`
                        ? `Terunduh${downloadedThumbQuality ? ` (${downloadedThumbQuality})` : '!'}`
                        : 'Download Thumbnail Asli'}
                    </span>
                  </button>
                )}
                <button
                  onClick={() => setAnalysisModal((p) => ({ ...p, open: false }))}
                  className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto flex flex-col gap-4 text-xs">
              {analysisModal.loading ? (
                <div className="py-12 flex flex-col items-center gap-3 text-neutral-300">
                  <Loader2 className="w-7 h-7 text-amber-400 animate-spin" />
                  <span>Mengumpulkan data lengkap, tags asli, rasio viral, komentar, dan membedah pola kreator...</span>
                </div>
              ) : analysisModal.error ? (
                <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-300">
                  {analysisModal.error}
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between flex-wrap gap-2 text-[11px] text-neutral-400">
                    <span>Mesin Analis: <strong className="text-emerald-300">{analysisModal.provider}</strong></span>
                    {!openRouterApiKey && (
                      <button
                        onClick={() => {
                          setAnalysisModal((p) => ({ ...p, open: false }));
                          onOpenSettings();
                        }}
                        className="text-amber-300 hover:underline"
                      >
                        Tambahkan OpenRouter AI Key di Pengaturan &rarr;
                      </button>
                    )}
                  </div>

                  {/* SECTION 1A: VIDEO DEEP METADATA & SPECS */}
                  {analysisModal.videoDetails && (
                    <div className="p-4 bg-neutral-950 border border-cyan-500/30 rounded-xl flex flex-col gap-3">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="font-bold text-cyan-300 flex items-center gap-1.5 text-xs">
                          <BarChart3 className="w-4 h-4" /> Data Teknis &amp; Statistik Lengkap Video
                        </span>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            disabled={downloadingThumbKey === `video-${analysisModal.videoDetails.videoId}`}
                            onClick={() =>
                              handleDownloadThumbnail({
                                videoId: analysisModal.videoDetails!.videoId,
                                url: analysisModal.videoDetails!.thumbnailUrl || analysisModal.video?.thumbnail,
                                title: analysisModal.videoDetails!.title || analysisModal.title,
                                isLive: Boolean(analysisModal.videoDetails!.isLiveContent),
                                key: `video-${analysisModal.videoDetails!.videoId}`,
                              })
                            }
                            className="text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 flex items-center gap-1 transition-colors disabled:opacity-60"
                          >
                            {downloadingThumbKey === `video-${analysisModal.videoDetails.videoId}` ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : downloadedThumbKey === `video-${analysisModal.videoDetails.videoId}` ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <ImageIcon className="w-3 h-3" />
                            )}
                            <span>
                              {downloadedThumbKey === `video-${analysisModal.videoDetails.videoId}`
                                ? `Tersimpan${downloadedThumbQuality ? ` (${downloadedThumbQuality})` : '!'}`
                                : 'Download Thumbnail Asli'}
                            </span>
                          </button>
                          <a
                            href={analysisModal.videoDetails.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[11px] text-sky-400 hover:underline flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" /> Buka di YouTube
                          </a>
                        </div>
                      </div>

                      {/* Thumbnail Preview & 1-Click Original HD Download Strip */}
                      {analysisModal.videoDetails.videoId && (
                        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 p-2.5 bg-neutral-900/70 border border-neutral-800 rounded-lg">
                          <img
                            src={`https://i.ytimg.com/vi/${analysisModal.videoDetails.videoId}/${analysisModal.videoDetails.isLiveContent ? 'maxresdefault_live' : 'maxresdefault'}.jpg`}
                            alt={analysisModal.videoDetails.title}
                            onError={(e) => {
                              const img = e.currentTarget;
                              const step = Number(img.dataset.fbStep || '0');
                              const vid = analysisModal.videoDetails?.videoId || '';
                              const fallbacks = [
                                `https://i.ytimg.com/vi/${vid}/maxresdefault.jpg`,
                                `https://i.ytimg.com/vi/${vid}/hq720.jpg`,
                                analysisModal.videoDetails?.thumbnailUrl || analysisModal.video?.thumbnail || '',
                                `https://i.ytimg.com/vi/${vid}/sddefault.jpg`,
                                `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
                              ].filter((u) => u && u !== img.src);
                              if (step < fallbacks.length) {
                                img.dataset.fbStep = String(step + 1);
                                img.src = fallbacks[step];
                              }
                            }}
                            className="w-36 sm:w-44 aspect-video object-cover rounded-md border border-neutral-700 shrink-0 bg-neutral-950"
                          />
                          <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                            <span className="text-xs font-bold text-white line-clamp-2 leading-snug">
                              {analysisModal.videoDetails.title}
                            </span>
                            <span className="text-[10px] text-neutral-400">
                              Unduh langsung file thumbnail asli dari YouTube tanpa kompresi ulang (otomatis kualitas tertinggi 1280×720 HD / file original).
                            </span>
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              <button
                                type="button"
                                disabled={downloadingThumbKey === `video-${analysisModal.videoDetails.videoId}`}
                                onClick={() =>
                                  handleDownloadThumbnail({
                                    videoId: analysisModal.videoDetails!.videoId,
                                    url: analysisModal.videoDetails!.thumbnailUrl || analysisModal.video?.thumbnail,
                                    title: analysisModal.videoDetails!.title || analysisModal.title,
                                    isLive: Boolean(analysisModal.videoDetails!.isLiveContent),
                                    key: `video-${analysisModal.videoDetails!.videoId}`,
                                  })
                                }
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px] rounded-md flex items-center gap-1.5 transition-colors disabled:opacity-60"
                              >
                                {downloadingThumbKey === `video-${analysisModal.videoDetails.videoId}` ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : downloadedThumbKey === `video-${analysisModal.videoDetails.videoId}` ? (
                                  <Check className="w-3.5 h-3.5" />
                                ) : (
                                  <Download className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {downloadingThumbKey === `video-${analysisModal.videoDetails.videoId}`
                                    ? 'Mengunduh File Asli...'
                                    : downloadedThumbKey === `video-${analysisModal.videoDetails.videoId}`
                                    ? `Thumbnail Terunduh${downloadedThumbQuality ? ` (${downloadedThumbQuality})` : ''}`
                                    : 'Download Thumbnail Asli (HD)'}
                                </span>
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div className="p-2.5 bg-neutral-900/80 border border-neutral-800 rounded-lg">
                          <span className="block text-[10px] text-neutral-400">Total Views &amp; Kecepatan</span>
                          <span className="font-bold text-white">{analysisModal.videoDetails.viewCount.toLocaleString('id-ID')}</span>
                          <span className="block text-[10px] text-emerald-300 font-mono">
                            {analysisModal.videoDetails.viewsPerDay > 0
                              ? `${analysisModal.videoDetails.viewsPerDay.toLocaleString('id-ID')} views/hari`
                              : analysisModal.videoDetails.viewCountText}
                          </span>
                        </div>

                        <div className="p-2.5 bg-neutral-900/80 border border-neutral-800 rounded-lg">
                          <span className="block text-[10px] text-neutral-400">Likes &amp; Komentar</span>
                          <span className="font-bold text-white">
                            {analysisModal.videoDetails.likeCount.toLocaleString('id-ID')} Like · {analysisModal.videoDetails.commentCount.toLocaleString('id-ID')} Komentar
                          </span>
                          <span className="block text-[10px] text-amber-300 font-mono">
                            ER: {analysisModal.videoDetails.engagementRateText} ({analysisModal.videoDetails.likesPer1kText})
                          </span>
                        </div>

                        <div className="p-2.5 bg-neutral-900/80 border border-amber-500/30 rounded-lg flex flex-col gap-0.5">
                          <span className="text-[10px] text-neutral-400 flex items-center gap-1">
                            <Clock className="w-3 h-3 text-amber-400" /> Tanggal &amp; Jam Upload (WIB)
                          </span>
                          <span className="font-bold text-white leading-snug">
                            {analysisModal.videoDetails.publishDateFormatted || analysisModal.videoDetails.publishDate || '-'}
                          </span>
                          <span
                            className={`text-[11px] font-semibold leading-snug ${
                              analysisModal.videoDetails.publishHasExactTime ? 'text-amber-300' : 'text-neutral-400'
                            }`}
                            title={analysisModal.videoDetails.publishTimeDetail || undefined}
                          >
                            {analysisModal.videoDetails.publishTimeWib || 'Jam tidak dipublikasikan'}
                          </span>
                          {analysisModal.videoDetails.publishHasExactTime && analysisModal.videoDetails.publishTimeDetail && (
                            <span className="text-[10px] text-sky-300/90 font-mono leading-snug">
                              {analysisModal.videoDetails.publishTimeDetail}
                            </span>
                          )}
                          {analysisModal.videoDetails.publishTimePeriod && (
                            <span className="text-[10px] text-emerald-300 leading-snug">
                              Periode: {analysisModal.videoDetails.publishTimePeriod}
                            </span>
                          )}
                          <span className="text-[10px] text-neutral-400">
                            {analysisModal.videoDetails.ageDays > 0 ? `Umur ${analysisModal.videoDetails.ageDays} hari` : 'Baru / Live'} · {analysisModal.videoDetails.category}
                          </span>
                        </div>

                        <div className="p-2.5 bg-neutral-900/80 border border-neutral-800 rounded-lg">
                          <span className="block text-[10px] text-neutral-400">Kualitas, FPS &amp; Audio</span>
                          <span className="font-bold text-white">
                            {analysisModal.videoDetails.maxResolutionLabel} @ {analysisModal.videoDetails.fpsLabel}
                          </span>
                          <span className="block text-[10px] text-cyan-300 font-mono">
                            Durasi {analysisModal.videoDetails.durationText}
                            {analysisModal.videoDetails.loudnessDb ? ` · ${analysisModal.videoDetails.loudnessDb}` : ''}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-300 pt-1">
                        <span className="px-2 py-0.5 bg-neutral-900 border border-neutral-800 rounded">
                          Channel: <strong>{analysisModal.videoDetails.channelTitle}</strong>
                          {analysisModal.videoDetails.channelSubscribersText ? ` (${analysisModal.videoDetails.channelSubscribersText})` : ''}
                          {analysisModal.videoDetails.channelVerified ? ' ✓' : ''}
                        </span>
                        <span className="px-2 py-0.5 bg-neutral-900 border border-neutral-800 rounded">
                          Subtitle/CC:{' '}
                          {analysisModal.videoDetails.captionLanguages.length > 0
                            ? analysisModal.videoDetails.captionLanguages.slice(0, 4).join(', ')
                            : 'Tidak terdeteksi'}
                        </span>
                        {analysisModal.videoDetails.isFamilySafe !== null && (
                          <span className="px-2 py-0.5 bg-neutral-900 border border-neutral-800 rounded">
                            Family Safe: {analysisModal.videoDetails.isFamilySafe ? 'Ya' : 'Tidak / Terbatas'}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* SECTION 1B: CHANNEL DEEP METADATA & SPECS */}
                  {analysisModal.channelDetails && (
                    <div className="p-4 bg-neutral-950 border border-cyan-500/30 rounded-xl flex flex-col gap-3">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="font-bold text-cyan-300 flex items-center gap-1.5 text-xs">
                          <BarChart3 className="w-4 h-4" /> Profil &amp; Statistik Lengkap Channel
                        </span>
                        <div className="flex items-center gap-3">
                          {(analysisModal.channelDetails.bannerUrl || analysisModal.channelDetails.avatar) && (
                            <button
                              type="button"
                              disabled={downloadingThumbKey === `ch-${analysisModal.channelDetails.channelId}`}
                              onClick={() =>
                                handleDownloadThumbnail({
                                  url: analysisModal.channelDetails!.bannerUrl || analysisModal.channelDetails!.avatar,
                                  title: `${analysisModal.channelDetails!.title || 'channel'}-${analysisModal.channelDetails!.bannerUrl ? 'banner' : 'avatar'}`,
                                  key: `ch-${analysisModal.channelDetails!.channelId}`,
                                })
                              }
                              className="text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 flex items-center gap-1 transition-colors disabled:opacity-60"
                            >
                              {downloadingThumbKey === `ch-${analysisModal.channelDetails.channelId}` ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : downloadedThumbKey === `ch-${analysisModal.channelDetails.channelId}` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Download className="w-3 h-3" />
                              )}
                              <span>
                                {downloadedThumbKey === `ch-${analysisModal.channelDetails.channelId}`
                                  ? 'Tersimpan!'
                                  : analysisModal.channelDetails.bannerUrl
                                  ? 'Download Banner'
                                  : 'Download Avatar'}
                              </span>
                            </button>
                          )}
                          {analysisModal.channelDetails.url && (
                            <a
                              href={analysisModal.channelDetails.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] text-sky-400 hover:underline flex items-center gap-1"
                            >
                              <ExternalLink className="w-3 h-3" /> Buka Channel
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div className="p-2.5 bg-neutral-900/80 border border-neutral-800 rounded-lg">
                          <span className="block text-[10px] text-neutral-400">Subscriber &amp; Negara</span>
                          <span className="font-bold text-white">{analysisModal.channelDetails.subscriberCountText}</span>
                          <span className="block text-[10px] text-neutral-400">
                            {analysisModal.channelDetails.country || '-'} · {analysisModal.channelDetails.joinedDateText || '-'}
                          </span>
                        </div>

                        <div className="p-2.5 bg-neutral-900/80 border border-neutral-800 rounded-lg">
                          <span className="block text-[10px] text-neutral-400">Total Akumulasi Channel</span>
                          <span className="font-bold text-white">{analysisModal.channelDetails.totalViewsText}</span>
                          <span className="block text-[10px] text-cyan-300">{analysisModal.channelDetails.totalVideosText}</span>
                        </div>

                        <div className="p-2.5 bg-neutral-900/80 border border-neutral-800 rounded-lg">
                          <span className="block text-[10px] text-neutral-400">Rata-Rata &amp; Median Views</span>
                          <span className="font-bold text-white">{analysisModal.channelDetails.avgViewsText}</span>
                          <span className="block text-[10px] text-emerald-300">Median: {analysisModal.channelDetails.medianViewsText}</span>
                        </div>

                        <div className="p-2.5 bg-neutral-900/80 border border-neutral-800 rounded-lg">
                          <span className="block text-[10px] text-neutral-400">Rasio Lonjakan Viral</span>
                          <span className="font-bold text-amber-300">{analysisModal.channelDetails.viralSpikeRatioText}</span>
                          <span className="block text-[10px] text-neutral-400">Durasi rata²: {analysisModal.channelDetails.avgDurationText}</span>
                        </div>
                      </div>

                      <div className="p-2.5 bg-neutral-900/60 border border-neutral-800 rounded-lg text-[11px] text-neutral-300">
                        <strong className="text-amber-300">Pola Format Video:</strong> {analysisModal.channelDetails.uploadPatternSummary}
                      </div>
                    </div>
                  )}

                  {/* SECTION 2: VIRALITY SCORE & PARAMETERS */}
                  {analysisModal.result?.skorViralitas && (
                    <div className="p-4 bg-gradient-to-r from-amber-500/10 via-neutral-950 to-emerald-500/10 border border-amber-500/35 rounded-xl flex flex-col gap-2.5">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="font-bold text-amber-300 flex items-center gap-1.5">
                          <Award className="w-4 h-4" /> Skor Potensi Viralitas &amp; Algoritma
                        </span>
                        <span className="px-2.5 py-0.5 bg-amber-500/20 border border-amber-400/40 text-amber-200 font-mono font-extrabold rounded-full text-xs">
                          SKOR: {analysisModal.result.skorViralitas.nilaiTotal}/100
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                        <div className="p-2 bg-neutral-900/70 rounded-lg border border-neutral-800">
                          <span className="text-neutral-400 block text-[10px]">CTR Potensial</span>
                          <span className="text-white font-semibold">{analysisModal.result.skorViralitas.ctrPotensial}</span>
                        </div>
                        <div className="p-2 bg-neutral-900/70 rounded-lg border border-neutral-800">
                          <span className="text-neutral-400 block text-[10px]">Retensi Potensial</span>
                          <span className="text-white font-semibold">{analysisModal.result.skorViralitas.retensiPotensial}</span>
                        </div>
                        <div className="p-2 bg-neutral-900/70 rounded-lg border border-neutral-800">
                          <span className="text-neutral-400 block text-[10px]">Engagement Ratio</span>
                          <span className="text-emerald-300 font-semibold">{analysisModal.result.skorViralitas.engagementRatio}</span>
                        </div>
                        <div className="p-2 bg-neutral-900/70 rounded-lg border border-neutral-800">
                          <span className="text-neutral-400 block text-[10px]">Kecepatan Trending</span>
                          <span className="text-amber-300 font-semibold">{analysisModal.result.skorViralitas.kecepatanTrending}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SECTION 3: CORE AI PERFORMANCE + CREATOR VIRAL & RETENTION PATTERNS */}
                  {analysisModal.result && (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-1.5">
                          <span className="font-bold text-amber-300 flex items-center gap-1.5">
                            <Eye className="w-3.5 h-3.5" /> Ringkasan Performa &amp; Tren
                          </span>
                          <p className="text-neutral-300 leading-relaxed">{analysisModal.result.ringkasanPerforma}</p>
                        </div>

                        <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-1.5">
                          <span className="font-bold text-cyan-300 flex items-center gap-1.5">
                            <ThumbsUp className="w-3.5 h-3.5" /> Kekuatan Judul &amp; Hook
                          </span>
                          <p className="text-neutral-300 leading-relaxed">{analysisModal.result.kekuatanJudulDanHook}</p>
                        </div>
                      </div>

                      {/* CREATOR SECRET PATTERNS GRID */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {analysisModal.result.polaViralDanTrending && (
                          <div className="p-3.5 bg-gradient-to-br from-rose-950/30 to-neutral-950 border border-rose-500/30 rounded-xl flex flex-col gap-1.5">
                            <span className="font-bold text-rose-300 flex items-center gap-1.5">
                              <Flame className="w-3.5 h-3.5" /> Pola Viral, Views Tinggi &amp; Trending
                            </span>
                            <p className="text-neutral-200 leading-relaxed">{analysisModal.result.polaViralDanTrending}</p>
                          </div>
                        )}

                        {analysisModal.result.pengaturanDanFormulaKreator && (
                          <div className="p-3.5 bg-gradient-to-br from-violet-950/30 to-neutral-950 border border-violet-500/30 rounded-xl flex flex-col gap-1.5">
                            <span className="font-bold text-violet-300 flex items-center gap-1.5">
                              <Sliders className="w-3.5 h-3.5" /> Pengaturan &amp; Formula Konten Kreator
                            </span>
                            <p className="text-neutral-200 leading-relaxed">{analysisModal.result.pengaturanDanFormulaKreator}</p>
                          </div>
                        )}

                        {analysisModal.result.rahasiaRetensiPenontonBetah && (
                          <div className="p-3.5 bg-gradient-to-br from-sky-950/30 to-neutral-950 border border-sky-500/30 rounded-xl flex flex-col gap-1.5">
                            <span className="font-bold text-sky-300 flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5" /> Rahasia Penonton Betah Nonton (Retensi Tinggi)
                            </span>
                            <p className="text-neutral-200 leading-relaxed">{analysisModal.result.rahasiaRetensiPenontonBetah}</p>
                          </div>
                        )}

                        {analysisModal.result.strategiPanenSubscriber && (
                          <div className="p-3.5 bg-gradient-to-br from-emerald-950/30 to-neutral-950 border border-emerald-500/30 rounded-xl flex flex-col gap-1.5">
                            <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                              <Users className="w-3.5 h-3.5" /> Strategi Meraih Subscribe yang Banyak
                            </span>
                            <p className="text-neutral-200 leading-relaxed">{analysisModal.result.strategiPanenSubscriber}</p>
                          </div>
                        )}
                      </div>

                      {/* DEDICATED CLEAR UPLOAD TIME ANALYSIS & SCHEDULE RECOMMENDATION */}
                      {analysisModal.result.rekomendasiJamUpload && (
                        <div className="p-3.5 bg-gradient-to-r from-amber-950/35 via-neutral-950 to-sky-950/30 border border-amber-500/40 rounded-xl flex flex-col gap-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-amber-300 flex items-center gap-1.5">
                              <Clock className="w-4 h-4" /> Analisis &amp; Rekomendasi Jam Upload Terbaik (WIB)
                            </span>
                            {analysisModal.videoDetails?.publishHasExactTime && (
                              <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[10px] font-mono font-bold text-amber-200">
                                Upload Aktual: {analysisModal.videoDetails.publishDateFormatted} · {analysisModal.videoDetails.publishTimeWib}
                              </span>
                            )}
                          </div>
                          <p className="text-neutral-200 leading-relaxed">
                            {analysisModal.result.rekomendasiJamUpload}
                          </p>
                        </div>
                      )}

                      {/* STEP-BY-STEP BLUEPRINT */}
                      {Array.isArray(analysisModal.result.blueprintTiruDanUngguli) &&
                        analysisModal.result.blueprintTiruDanUngguli.length > 0 && (
                          <div className="p-3.5 bg-neutral-950 border border-amber-500/30 rounded-xl flex flex-col gap-2">
                            <span className="font-bold text-amber-300 flex items-center gap-1.5">
                              <ListChecks className="w-4 h-4" /> Blueprint Aksi: Terapkan &amp; Ungguli Pola Kreator Ini
                            </span>
                            <ol className="space-y-1.5 text-neutral-200">
                              {analysisModal.result.blueprintTiruDanUngguli.map((step, i) => (
                                <li key={i} className="flex items-start gap-2">
                                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px] font-bold shrink-0">
                                    {i + 1}
                                  </span>
                                  <span className="leading-relaxed">{step}</span>
                                </li>
                              ))}
                            </ol>
                          </div>
                        )}

                      <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-1.5">
                        <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                          <MessageSquare className="w-3.5 h-3.5" /> Perilaku Penonton &amp; Insight Komentar
                        </span>
                        <p className="text-neutral-300 leading-relaxed">
                          {analysisModal.result.perilakuPenontonDanKomentar}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-1.5">
                          <span className="font-bold text-white">Rekomendasi Judul Konten Baru</span>
                          <ul className="space-y-1 text-neutral-300">
                            {(analysisModal.result.rekomendasiJudul || []).map((j, i) => (
                              <li key={i}>• {j}</li>
                            ))}
                          </ul>
                        </div>

                        <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-1.5">
                          <span className="font-bold text-white">Sudut Topik &amp; Ide Konten</span>
                          <ul className="space-y-1 text-neutral-300">
                            {(analysisModal.result.topikDanSudutKontenBaru || []).map((t, i) => (
                              <li key={i}>• {t}</li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-white">Kata Kunci / Keyword SEO Rekomendasi</span>
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText((analysisModal.result?.kataKunciSEO || []).join(', '));
                              setCopiedKw(true);
                              setTimeout(() => setCopiedKw(false), 1600);
                            }}
                            className="flex items-center gap-1 text-[11px] text-emerald-300 hover:underline"
                          >
                            {copiedKw ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedKw ? 'Tersalin!' : 'Salin Semua Keyword'}</span>
                          </button>
                        </div>
                        <p className="font-mono text-[11px] text-emerald-300">
                          {(analysisModal.result.kataKunciSEO || []).join(', ')}
                        </p>
                        <span className="font-semibold text-neutral-300 pt-1">Strategi Visual &amp; Audio:</span>
                        <p className="text-neutral-400 leading-relaxed">{analysisModal.result.strategiVisualDanAudio}</p>
                      </div>
                    </>
                  )}

                  {/* SECTION 4: ORIGINAL CREATOR TAGS, HASHTAGS, CHAPTERS, FULL DESCRIPTION & LINKS */}
                  {(() => {
                    const origTags =
                      analysisModal.videoDetails?.tags ||
                      analysisModal.channelDetails?.channelKeywords ||
                      [];
                    const hashtags = analysisModal.videoDetails?.hashtags || [];
                    const chapters = analysisModal.videoDetails?.chapters || [];
                    const fullDesc =
                      analysisModal.videoDetails?.fullDescription ||
                      analysisModal.channelDetails?.fullDescription ||
                      '';
                    const extLinks =
                      analysisModal.videoDetails?.externalLinks ||
                      analysisModal.channelDetails?.externalLinks ||
                      [];

                    return (
                      <>
                        {(origTags.length > 0 || hashtags.length > 0) && (
                          <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-2">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-cyan-300 flex items-center gap-1.5">
                                <Tag className="w-3.5 h-3.5" /> Tags Asli Kreator ({origTags.length})
                              </span>
                              {origTags.length > 0 && (
                                <button
                                  onClick={() => {
                                    navigator.clipboard.writeText(origTags.join(', '));
                                    setCopiedTags(true);
                                    setTimeout(() => setCopiedTags(false), 1600);
                                  }}
                                  className="flex items-center gap-1 text-[11px] text-cyan-300 hover:underline"
                                >
                                  {copiedTags ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                  <span>{copiedTags ? 'Tersalin!' : 'Salin Semua Tag'}</span>
                                </button>
                              )}
                            </div>
                            {origTags.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {origTags.map((t, idx) => (
                                  <span
                                    key={idx}
                                    className="px-2 py-0.5 bg-neutral-900 border border-neutral-700/80 rounded-md text-[11px] text-neutral-200 font-mono"
                                  >
                                    {t}
                                  </span>
                                ))}
                              </div>
                            )}
                            {hashtags.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                <Hash className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                {hashtags.map((h, idx) => (
                                  <span key={idx} className="text-[11px] text-amber-300 font-mono">
                                    {h}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {chapters.length > 0 && (
                          <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-2">
                            <span className="font-bold text-neutral-200 flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-amber-400" /> Chapters / Timestamps Video ({chapters.length})
                            </span>
                            <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                              {chapters.map((ch, idx) => (
                                <div key={idx} className="flex items-center gap-2 text-[11px] bg-neutral-900/60 px-2 py-1 rounded">
                                  <span className="font-mono text-amber-300 shrink-0">{ch.timeText}</span>
                                  <span className="text-neutral-200 truncate">{ch.title}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {fullDesc && (
                          <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-2">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-neutral-200 flex items-center gap-1.5">
                                <FileText className="w-3.5 h-3.5 text-emerald-400" /> Deskripsi Lengkap
                              </span>
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(fullDesc);
                                  setCopiedDesc(true);
                                  setTimeout(() => setCopiedDesc(false), 1600);
                                }}
                                className="flex items-center gap-1 text-[11px] text-emerald-300 hover:underline"
                              >
                                {copiedDesc ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                <span>{copiedDesc ? 'Tersalin!' : 'Salin Deskripsi'}</span>
                              </button>
                            </div>
                            <pre className="max-h-44 overflow-y-auto whitespace-pre-wrap font-sans text-[11px] text-neutral-300 bg-neutral-900/70 p-3 rounded-lg border border-neutral-800 leading-relaxed">
                              {fullDesc}
                            </pre>
                          </div>
                        )}

                        {extLinks.length > 0 && (
                          <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-1.5">
                            <span className="font-bold text-neutral-200 flex items-center gap-1.5">
                              <Link2 className="w-3.5 h-3.5 text-sky-400" /> Link Funnel / Eksternal ({extLinks.length})
                            </span>
                            <div className="max-h-28 overflow-y-auto space-y-1">
                              {extLinks.map((lnk, idx) => (
                                <a
                                  key={idx}
                                  href={lnk}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="block text-[11px] text-sky-400 hover:underline truncate"
                                >
                                  {lnk}
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {analysisModal.comments.length > 0 && (
                    <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-2">
                      <span className="font-bold text-neutral-200">
                        Sampel Komentar Penonton Realtime ({analysisModal.comments.length})
                      </span>
                      <div className="max-h-40 overflow-y-auto divide-y divide-neutral-800/70">
                        {analysisModal.comments.slice(0, 12).map((c, idx) => (
                          <div key={idx} className="py-2">
                            <div className="flex items-center justify-between text-[10px] text-neutral-500">
                              <span className="font-semibold text-neutral-300">{c.author}</span>
                              <span>{c.likes} likes · {c.publishedText}</span>
                            </div>
                            <p className="text-neutral-300 mt-0.5">{c.text}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {analysisModal.channelVideos.length > 0 && (
                    <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-2">
                      <span className="font-bold text-neutral-200">
                        Video Terbaru / Populer di Channel Ini ({analysisModal.channelVideos.length})
                      </span>
                      <div className="max-h-40 overflow-y-auto divide-y divide-neutral-800/70">
                        {analysisModal.channelVideos.map((cv: any, idx: number) => (
                          <div key={idx} className="py-1.5 flex items-center justify-between gap-2">
                            <span className="text-neutral-200 truncate">{cv.title}</span>
                            <span className="text-[10px] font-mono text-neutral-400 shrink-0">
                              {cv.viewCountText || cv.publishedAt?.slice(0, 10) || ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 2: TRANSCRIPT VIEWER & EXPORTER                             */}
      {/* ================================================================= */}
      {transcriptModal.open && (
        <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl bg-neutral-900 border border-neutral-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[86vh]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 bg-neutral-950/60 gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-cyan-400 shrink-0" />
                  <h3 className="text-sm font-bold text-white truncate">
                    Transkrip Video {transcriptModal.language ? `(${transcriptModal.language})` : ''}
                  </h3>
                </div>
                <p className="text-xs text-neutral-400 truncate mt-0.5">{transcriptModal.video?.title}</p>
              </div>
              <button
                onClick={() => setTranscriptModal((p) => ({ ...p, open: false }))}
                className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex flex-col gap-3 text-xs">
              {transcriptModal.loading ? (
                <div className="py-12 flex flex-col items-center gap-3 text-neutral-300">
                  <Loader2 className="w-7 h-7 text-cyan-400 animate-spin" />
                  <span>Mengambil subtitle &amp; transkrip YouTube...</span>
                </div>
              ) : transcriptModal.error ? (
                <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-300 leading-relaxed">
                  {transcriptModal.error}
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      type="text"
                      value={transcriptModal.searchQuery}
                      onChange={(e) => setTranscriptModal((p) => ({ ...p, searchQuery: e.target.value }))}
                      placeholder="Cari kata di dalam transkrip..."
                      className="px-3 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white text-xs flex-1 min-w-[200px]"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={handleCopyTranscript}
                        className="flex items-center gap-1 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg font-semibold"
                      >
                        {transcriptModal.copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{transcriptModal.copied ? 'Tersalin!' : 'Salin'}</span>
                      </button>
                      <button
                        onClick={() => handleDownloadTranscriptFile('txt')}
                        className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg font-semibold"
                      >
                        Download .TXT
                      </button>
                      <button
                        onClick={() => handleDownloadTranscriptFile('srt')}
                        className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-cyan-300 border border-cyan-500/30 rounded-lg font-semibold"
                      >
                        Download .SRT
                      </button>
                    </div>
                  </div>

                  <div className="bg-neutral-950 border border-neutral-800 rounded-xl divide-y divide-neutral-800/60 max-h-[50vh] overflow-y-auto">
                    {transcriptModal.lines
                      .filter((l) =>
                        !transcriptModal.searchQuery.trim()
                          ? true
                          : l.text.toLowerCase().includes(transcriptModal.searchQuery.toLowerCase())
                      )
                      .map((l, i) => (
                        <div key={i} className="px-3.5 py-2 flex items-start gap-3">
                          <span className="font-mono text-[11px] text-cyan-400 font-bold shrink-0 tabular-nums w-14">
                            {l.startFormatted}
                          </span>
                          <span className="text-neutral-200 leading-relaxed">{l.text}</span>
                        </div>
                      ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 3: FAST VIDEO / AUDIO DOWNLOADER                            */}
      {/* ================================================================= */}
      {downloadModal.open && downloadModal.video && (
        <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-neutral-900 border border-neutral-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 bg-neutral-950/60 gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Download className="w-4 h-4 text-emerald-400 shrink-0" />
                <h3 className="text-sm font-bold text-white truncate">Download Cepat Video / Audio YouTube</h3>
              </div>
              <button
                onClick={() => setDownloadModal((p) => ({ ...p, open: false }))}
                className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 flex flex-col gap-4 text-xs">
              <div className="flex gap-3 items-center">
                <img
                  src={downloadModal.video.thumbnail}
                  alt={downloadModal.video.title}
                  referrerPolicy="no-referrer"
                  className="w-24 h-14 rounded-lg object-cover bg-neutral-950 shrink-0"
                />
                <div className="min-w-0">
                  <div className="font-bold text-white line-clamp-2">{downloadModal.video.title}</div>
                  <div className="text-[11px] text-neutral-400 mt-0.5">{downloadModal.video.channelTitle}</div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={Boolean(downloadModal.jobId) && downloadModal.status !== 'error'}
                  onClick={() => setDownloadModal((p) => ({ ...p, format: 'mp4' }))}
                  className={`p-3 rounded-xl border text-center flex flex-col items-center gap-1 transition-colors ${
                    downloadModal.format === 'mp4'
                      ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                      : 'bg-neutral-950 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                  }`}
                >
                  <Film className="w-4 h-4" />
                  <span className="font-bold">Video MP4</span>
                  <span className="text-[10px] text-neutral-400">HD + Audio</span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(downloadModal.jobId) && downloadModal.status !== 'error'}
                  onClick={() => setDownloadModal((p) => ({ ...p, format: 'mp3' }))}
                  className={`p-3 rounded-xl border text-center flex flex-col items-center gap-1 transition-colors ${
                    downloadModal.format === 'mp3'
                      ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                      : 'bg-neutral-950 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                  }`}
                >
                  <Music className="w-4 h-4" />
                  <span className="font-bold">Audio MP3</span>
                  <span className="text-[10px] text-neutral-400">320 kbps</span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(downloadModal.jobId) && downloadModal.status !== 'error'}
                  onClick={() => setDownloadModal((p) => ({ ...p, format: 'm4a' }))}
                  className={`p-3 rounded-xl border text-center flex flex-col items-center gap-1 transition-colors ${
                    downloadModal.format === 'm4a'
                      ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                      : 'bg-neutral-950 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                  }`}
                >
                  <Music className="w-4 h-4" />
                  <span className="font-bold">Audio M4A</span>
                  <span className="text-[10px] text-neutral-400">AAC 256k</span>
                </button>
              </div>

              {downloadModal.format === 'mp4' && (
                <div className="flex items-center justify-between bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2">
                  <span className="text-neutral-400">Kualitas Maksimal Video:</span>
                  <select
                    value={downloadModal.quality}
                    onChange={(e) => setDownloadModal((p) => ({ ...p, quality: e.target.value as '1080p' | '720p' }))}
                    className="bg-neutral-900 border border-neutral-700 rounded px-2.5 py-1 text-white"
                  >
                    <option value="1080p">Full HD 1080p</option>
                    <option value="720p">HD 720p (Super Cepat)</option>
                  </select>
                </div>
              )}

              {downloadModal.jobId && (
                <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-neutral-200 truncate">
                      {downloadModal.status === 'completed'
                        ? 'Download Selesai!'
                        : downloadModal.status === 'error'
                        ? 'Gagal Mengunduh'
                        : downloadModal.statusText || 'Sedang Mengunduh & Mengemas...'}
                    </span>
                    <span className="font-mono text-emerald-400 font-bold tabular-nums shrink-0">
                      {downloadModal.progress}%
                    </span>
                  </div>
                  <div className="w-full h-2 bg-neutral-900 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        downloadModal.status === 'error' ? 'bg-red-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${downloadModal.progress}%` }}
                    />
                  </div>
                  {downloadModal.fileSizeBytes > 0 && (
                    <span className="text-[10px] font-mono text-neutral-400">
                      Ukuran: {(downloadModal.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB · {downloadModal.filename}
                    </span>
                  )}
                </div>
              )}

              {downloadModal.error && (
                <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-[11px] text-red-300 leading-relaxed">
                  {downloadModal.error}
                </div>
              )}

              {downloadModal.status === 'completed' && downloadModal.jobId ? (
                <div className="flex flex-col gap-3">
                  {/* Notifikasi Simpan Folder Setelah Download Selesai */}
                  {!downloadModal.savedToUserFolder ? (
                    <div className="p-3.5 bg-amber-500/10 border border-amber-500/40 rounded-xl text-[11px] text-amber-200 flex flex-col gap-2">
                      <div className="flex items-center gap-1.5 font-bold text-amber-300">
                        <FolderOpen className="w-4 h-4 shrink-0" />
                        <span>Notifikasi Simpan Folder: Download Selesai!</span>
                      </div>
                      <p className="text-neutral-300 leading-relaxed">
                        File tidak langsung dikunci ke satu folder tetap. Silakan pilih folder tujuan Anda untuk menyimpan file{' '}
                        <strong className="text-white">{downloadModal.filename}</strong>.
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={isSavingToFolder}
                          onClick={() =>
                            handleChooseFolderAndSave({
                              jobId: downloadModal.jobId!,
                              title: downloadModal.video?.title || downloadModal.filename,
                              filename: downloadModal.filename,
                              format: downloadModal.format,
                              stagedPath: downloadModal.outputPath,
                            })
                          }
                          className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold rounded-lg transition-colors disabled:opacity-60"
                        >
                          {isSavingToFolder ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Save className="w-4 h-4" />
                          )}
                          <span>Pilih Folder &amp; Simpan...</span>
                        </button>

                        <a
                          href={`/api/yt-research/download-file/${encodeURIComponent(downloadModal.jobId)}`}
                          download={downloadModal.filename || `${downloadModal.video?.title || 'youtube'}.${downloadModal.format}`}
                          className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 border border-neutral-700 rounded-lg font-semibold transition-colors"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Simpan File ({downloadModal.format.toUpperCase()})</span>
                        </a>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-[11px] text-emerald-200 flex flex-col gap-1.5">
                      <div className="flex items-center gap-1.5 font-bold text-emerald-300">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Berhasil Tersimpan di Folder Pilihan &amp; Masuk List Download</span>
                      </div>
                      <div className="font-mono text-[10px] text-neutral-300 break-all">
                        {downloadModal.outputPath || downloadModal.filename}
                      </div>
                    </div>
                  )}

                  {folderNoticeError && (
                    <div className="p-2.5 bg-red-500/10 border border-red-500/30 rounded-lg text-[11px] text-red-300">
                      {folderNoticeError}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {downloadModal.savedToUserFolder &&
                      (downloadModal.outputFolder || downloadModal.outputPath) &&
                      downloadModal.outputFolder !== 'Browser Downloads' && (
                        <button
                          type="button"
                          onClick={() =>
                            handleOpenFolder(
                              deriveFolderPath(downloadModal.outputFolder, downloadModal.outputPath),
                              downloadModal.outputPath
                            )
                          }
                          className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg font-semibold"
                        >
                          <FolderOpen className="w-4 h-4 text-amber-400" />
                          <span>Buka Folder</span>
                        </button>
                      )}

                    {downloadModal.savedToUserFolder && (
                      <button
                        type="button"
                        disabled={isSavingToFolder}
                        onClick={() =>
                          handleChooseFolderAndSave({
                            jobId: downloadModal.jobId!,
                            title: downloadModal.video?.title || downloadModal.filename,
                            filename: downloadModal.filename,
                            format: downloadModal.format,
                            stagedPath: downloadModal.outputPath,
                          })
                        }
                        className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg font-semibold"
                      >
                        <Save className="w-3.5 h-3.5 text-amber-300" />
                        <span>Simpan ke Folder Lain</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setDownloadModal((p) => ({ ...p, open: false }));
                        if (onOpenUnifiedDownloads) {
                          onOpenUnifiedDownloads();
                        } else {
                          setSubTab('downloads');
                        }
                      }}
                      className="flex items-center gap-1.5 px-3 py-2 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 rounded-lg font-semibold"
                    >
                      <ListMusic className="w-4 h-4" />
                      <span>List Download ({totalUnifiedDownloads ?? activeDownloadHistory.length})</span>
                    </button>

                    {onSendAudioToWorkspace && (
                      <button
                        type="button"
                        onClick={() =>
                          handleSendDownloadToWorkspace({
                            idKey: downloadModal.jobId || 'modal_item',
                            title: downloadModal.video?.title || downloadModal.filename,
                            filename: downloadModal.filename,
                            outputPath: downloadModal.outputPath,
                            jobId: downloadModal.jobId || undefined,
                            durationSec: downloadModal.durationSec,
                            channelTitle: downloadModal.video?.channelTitle,
                          })
                        }
                        className={`flex items-center gap-1.5 px-4 py-2 font-bold rounded-lg transition-colors ${
                          sentToWorkspaceIds[downloadModal.jobId || 'modal_item']
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-emerald-500 hover:bg-emerald-400 text-neutral-950'
                        }`}
                      >
                        {sentToWorkspaceIds[downloadModal.jobId || 'modal_item'] ? (
                          <>
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Terkirim ke Workspace Audio</span>
                          </>
                        ) : (
                          <>
                            <Send className="w-4 h-4" />
                            <span>Kirim ke Workspace (Audio)</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-end gap-2">
                  <button
                    onClick={() => setDownloadModal((p) => ({ ...p, open: false }))}
                    className="px-4 py-2 text-neutral-400 hover:text-white font-medium"
                  >
                    Tutup
                  </button>
                  <button
                    disabled={downloadModal.starting || downloadModal.status === 'downloading'}
                    onClick={handleStartDownload}
                    className="flex items-center gap-2 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-neutral-950 font-bold rounded-lg transition-colors"
                  >
                    {downloadModal.starting || downloadModal.status === 'downloading' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Memproses...</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4" />
                        <span>Mulai Download Sekarang</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
