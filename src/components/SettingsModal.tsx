import React, { useState, useEffect } from 'react';
import {
  Settings,
  Palette,
  HardDrive,
  X,
  Check,
  Info,
  Zap,
  Sparkles,
  Search,
  Cookie,
  ShieldCheck,
  Loader2,
  Activity,
  Music,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { AppTheme } from '../types';
import {
  DEFAULT_OPENROUTER_MODEL,
  normalizeOpenRouterModel,
  appendApiKeysToPool,
} from '../utils/hwidKeyVault';
import {
  MultiApiKeyEditor,
  ApiKeyProviderId,
  ApiKeyCheckState,
} from './MultiApiKeyEditor';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentTheme: AppTheme;
  onChangeTheme: (theme: AppTheme) => void;
  hwid?: string;
  vaultEncryptionInfo?: string;
  groqApiKey?: string;
  onUpdateGroqApiKey?: (key: string) => void;
  customGeminiApiKey?: string;
  onUpdateCustomGeminiApiKey?: (key: string) => void;
  openRouterApiKey?: string;
  onUpdateOpenRouterApiKey?: (key: string) => void;
  openRouterModel?: string;
  onUpdateOpenRouterModel?: (model: string) => void;
  youtubeApiKey?: string;
  onUpdateYoutubeApiKey?: (key: string) => void;
  youtubeCookie?: string;
  onUpdateYoutubeCookie?: (cookie: string) => void;
  kieAiApiKey?: string;
  onUpdateKieAiApiKey?: (key: string) => void;
}

const OPENROUTER_MODELS = [
  { id: 'google/gemini-3.1-flash-lite', label: 'Google Gemini 3.1 Flash Lite (Rekomendasi · Cepat & Hemat)' },
  { id: 'google/gemini-3.5-flash-lite', label: 'Google Gemini 3.5 Flash Lite (Cepat & Akurat)' },
  { id: 'google/gemini-3.8-flash', label: 'Google Gemini 3.8 Flash (Kualitas Terbaik)' },
  { id: 'google/gemini-3-flash-preview', label: 'Google Gemini 3 Flash Preview' },
  { id: 'google/gemini-2.5-flash-lite', label: 'Google Gemini 2.5 Flash Lite (Super Hemat)' },
  { id: 'openai/gpt-4o-mini', label: 'OpenAI GPT-4o Mini' },
  { id: 'deepseek/deepseek-chat', label: 'DeepSeek V3 Chat' },
  { id: 'meta-llama/llama-3.3-70b-instruct', label: 'Meta Llama 3.3 70B Instruct' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  currentTheme,
  onChangeTheme,
  hwid = '',
  vaultEncryptionInfo = 'AES-256-GCM (HWID-Locked)',
  groqApiKey = '',
  onUpdateGroqApiKey,
  customGeminiApiKey = '',
  onUpdateCustomGeminiApiKey,
  openRouterApiKey = '',
  onUpdateOpenRouterApiKey,
  openRouterModel = DEFAULT_OPENROUTER_MODEL,
  onUpdateOpenRouterModel,
  youtubeApiKey = '',
  onUpdateYoutubeApiKey,
  youtubeCookie = '',
  onUpdateYoutubeCookie,
  kieAiApiKey = '',
  onUpdateKieAiApiKey,
}) => {
  const [localGroqKey, setLocalGroqKey] = useState(groqApiKey);
  const [localGeminiKey, setLocalGeminiKey] = useState(customGeminiApiKey);
  const [localOpenRouterKey, setLocalOpenRouterKey] = useState(openRouterApiKey);
  const [localOpenRouterModel, setLocalOpenRouterModel] = useState(openRouterModel);
  const [localYoutubeApiKey, setLocalYoutubeApiKey] = useState(youtubeApiKey);
  const [localYoutubeCookie, setLocalYoutubeCookie] = useState(youtubeCookie);
  const [localKieAiKey, setLocalKieAiKey] = useState(kieAiApiKey);

  // Draft textarea values so pasting keys & directly clicking Simpan never loses entries
  const [drafts, setDrafts] = useState<Record<ApiKeyProviderId, string>>({
    kie: '',
    openrouter: '',
    youtube: '',
    groq: '',
    gemini: '',
  });

  const [ffmpegPath, setFfmpegPath] = useState('ffmpeg');
  const [sampleRate, setSampleRate] = useState('48000');
  const [savedNotification, setSavedNotification] = useState(false);
  const [showCookieGuide, setShowCookieGuide] = useState(false);
  const [isCheckingAll, setIsCheckingAll] = useState(false);
  const [keyChecks, setKeyChecks] = useState<Record<ApiKeyProviderId, ApiKeyCheckState>>({
    openrouter: { checking: false, active: null, message: '' },
    youtube: { checking: false, active: null, message: '' },
    groq: { checking: false, active: null, message: '' },
    kie: { checking: false, active: null, message: '' },
    gemini: { checking: false, active: null, message: '' },
  });

  // OS Temp folder (AppData\Local\Temp) cleanup state
  const [tempStats, setTempStats] = useState<{
    tempDir: string;
    totalBytes: number;
    totalFiles: number;
    totalDirs: number;
    breakdown: Array<{ name: string; bytes: number; files: number; isDir: boolean }>;
  } | null>(null);
  const [isLoadingTempStats, setIsLoadingTempStats] = useState(false);
  const [isCleaningTemp, setIsCleaningTemp] = useState(false);
  const [tempNotice, setTempNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const formatBytes = (bytes: number) => {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    let idx = 0;
    let val = bytes;
    while (val >= 1024 && idx < units.length - 1) {
      val /= 1024;
      idx += 1;
    }
    return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
  };

  const fetchTempStats = async () => {
    setIsLoadingTempStats(true);
    try {
      const resp = await fetch('/api/system/temp-stats');
      const data = await resp.json();
      if (data?.success) {
        setTempStats({
          tempDir: data.tempDir || '',
          totalBytes: Number(data.totalBytes) || 0,
          totalFiles: Number(data.totalFiles) || 0,
          totalDirs: Number(data.totalDirs) || 0,
          breakdown: Array.isArray(data.breakdown) ? data.breakdown : [],
        });
      }
    } catch {
      // ignore transient error
    } finally {
      setIsLoadingTempStats(false);
    }
  };

  const handleCleanupTemp = async () => {
    setIsCleaningTemp(true);
    setTempNotice(null);
    try {
      const resp = await fetch('/api/system/temp-cleanup', { method: 'POST' });
      const data = await resp.json();
      if (data?.success) {
        const freedLabel = formatBytes(Number(data.freedBytes) || 0);
        const filesCount = Number(data.deletedFiles) || 0;
        const dirsCount = Number(data.deletedDirs) || 0;
        const skipped = Number(data.skippedCount) || 0;
        const msg =
          filesCount === 0 && dirsCount === 0
            ? 'Folder Temp Loopizz sudah bersih (tidak ada file sampah tersisa).'
            : `Berhasil membersihkan ${freedLabel} (${filesCount} file, ${dirsCount} folder).${
                skipped > 0 ? ` ${skipped} item sedang dipakai sistem dan dilewati.` : ''
              }`;
        setTempNotice({ type: 'success', text: msg });
        await fetchTempStats();
      } else {
        setTempNotice({ type: 'error', text: data?.error || 'Gagal membersihkan folder Temp.' });
      }
    } catch (err: any) {
      setTempNotice({ type: 'error', text: err?.message || 'Gagal menghubungi server untuk membersihkan Temp.' });
    } finally {
      setIsCleaningTemp(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setLocalGroqKey(groqApiKey);
      setLocalGeminiKey(customGeminiApiKey);
      setLocalOpenRouterKey(openRouterApiKey);
      setLocalOpenRouterModel(normalizeOpenRouterModel(openRouterModel));
      setLocalYoutubeApiKey(youtubeApiKey);
      setLocalYoutubeCookie(youtubeCookie);
      setLocalKieAiKey(kieAiApiKey);
      setDrafts({ kie: '', openrouter: '', youtube: '', groq: '', gemini: '' });
      setTempNotice(null);
      setKeyChecks({
        openrouter: { checking: false, active: null, message: '' },
        youtube: { checking: false, active: null, message: '' },
        groq: { checking: false, active: null, message: '' },
        kie: { checking: false, active: null, message: '' },
        gemini: { checking: false, active: null, message: '' },
      });
      fetchTempStats();
    }
  }, [isOpen, groqApiKey, customGeminiApiKey, openRouterApiKey, openRouterModel, youtubeApiKey, youtubeCookie, kieAiApiKey]);

  const getEffectivePool = (provider: ApiKeyProviderId) => {
    const baseMap: Record<ApiKeyProviderId, string> = {
      kie: localKieAiKey,
      openrouter: localOpenRouterKey,
      youtube: localYoutubeApiKey,
      groq: localGroqKey,
      gemini: localGeminiKey,
    };
    const base = baseMap[provider];
    const draft = drafts[provider];
    return draft.trim() ? appendApiKeysToPool(base, draft).merged : base;
  };

  const handleCheckApiKey = async (provider: ApiKeyProviderId, explicitPool?: string) => {
    const poolStr = explicitPool !== undefined ? explicitPool : getEffectivePool(provider);
    setKeyChecks((prev) => ({
      ...prev,
      [provider]: { checking: true, active: null, message: 'Memeriksa semua API Key...' },
    }));
    try {
      const resp = await fetch('/api/settings/check-api-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, apiKey: poolStr }),
      });
      const data = await resp.json();
      setKeyChecks((prev) => ({
        ...prev,
        [provider]: {
          checking: false,
          active: Boolean(data?.active),
          message: data?.message || (data?.active ? 'API Key Aktif' : 'API Key Tidak Aktif'),
          details: Array.isArray(data?.details) ? data.details : undefined,
        },
      }));
    } catch (err: any) {
      setKeyChecks((prev) => ({
        ...prev,
        [provider]: {
          checking: false,
          active: false,
          message: err?.message || 'Gagal memeriksa status API Key.',
        },
      }));
    }
  };

  const handleCheckAllKeys = async () => {
    setIsCheckingAll(true);
    try {
      await Promise.all([
        handleCheckApiKey('gemini'),
        handleCheckApiKey('kie'),
        handleCheckApiKey('openrouter'),
        handleCheckApiKey('youtube'),
        handleCheckApiKey('groq'),
      ]);
    } finally {
      setIsCheckingAll(false);
    }
  };

  if (!isOpen) return null;

  const themes: { id: AppTheme; label: string; bg: string; accent: string; desc: string }[] = [
    { id: 'dark_studio', label: 'Dark Studio (Default)', bg: 'bg-neutral-950', accent: 'border-amber-500', desc: 'Tema gelap studio profesional dengan aksen emas hangat' },
    { id: 'cyber_slate', label: 'Cyber Slate', bg: 'bg-slate-950', accent: 'border-cyan-500', desc: 'Nuansa slate dingin dengan aksen neon cyan modern' },
    { id: 'oled_black', label: 'OLED Pure Black', bg: 'bg-black', accent: 'border-emerald-500', desc: 'Kontras tinggi hitam pekat hemat energi monitor OLED' },
    { id: 'midnight_blue', label: 'Midnight Blue', bg: 'bg-zinc-950', accent: 'border-indigo-500', desc: 'Nuansa malam gelap relaksasi dengan aksen indigo' },
  ];

  const handleSave = () => {
    const finalGemini = getEffectivePool('gemini');
    const finalKie = getEffectivePool('kie');
    const finalOr = getEffectivePool('openrouter');
    const finalYt = getEffectivePool('youtube');
    const finalGroq = getEffectivePool('groq');

    if (onUpdateCustomGeminiApiKey) onUpdateCustomGeminiApiKey(finalGemini);
    if (onUpdateKieAiApiKey) onUpdateKieAiApiKey(finalKie);
    if (onUpdateOpenRouterApiKey) onUpdateOpenRouterApiKey(finalOr);
    if (onUpdateOpenRouterModel) onUpdateOpenRouterModel(normalizeOpenRouterModel(localOpenRouterModel));
    if (onUpdateYoutubeApiKey) onUpdateYoutubeApiKey(finalYt);
    if (onUpdateGroqApiKey) onUpdateGroqApiKey(finalGroq);
    if (onUpdateYoutubeCookie) onUpdateYoutubeCookie(localYoutubeCookie.trim());

    setSavedNotification(true);
    setTimeout(() => {
      setSavedNotification(false);
      onClose();
    }, 950);
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="relative w-full max-w-2xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-950/60">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-neutral-800 rounded-lg text-amber-400">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">8. Pengaturan Aplikasi Loopizz Pro</h2>
              <p className="text-xs text-neutral-400">
                Multi-API Key dengan Rotasi Kuota Otomatis (Gemini, Kie.ai, OpenRouter, YouTube API v3, Groq) &amp; Tema
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 flex flex-col gap-6 max-h-[72vh] overflow-y-auto text-xs">
          {/* HWID Vault Security Banner */}
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="flex flex-col gap-0.5 leading-relaxed">
              <span className="font-semibold text-emerald-300">
                Brankas Multi-API Key Tertanam ke Hardware ID ({hwid || 'Lokal PC'}) &bull; {vaultEncryptionInfo}
              </span>
              <span className="text-[11px] text-neutral-300">
                Anda bisa memasukkan <strong>banyak API Key sekaligus</strong> (1 key per baris) di setiap layanan. Saat kuota/kredit Key #1 habis, aplikasi otomatis rotasi ke Key #2, #3, dst. Semua key tersinkron otomatis dari setiap tombol <strong>Tambahkan API Key</strong> di seluruh menu.
              </span>
            </div>
          </div>

          {/* Section 1: Tema Aplikasi */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-amber-400" />
                <span className="font-semibold text-neutral-200">Tema Visual Aplikasi:</span>
              </div>
              <button
                type="button"
                disabled={isCheckingAll}
                onClick={handleCheckAllKeys}
                className="flex items-center gap-1.5 px-2.5 py-1 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 rounded-lg text-[11px] font-semibold transition-colors disabled:opacity-60"
                title="Cek status aktif & kuota semua API Key di seluruh layanan"
              >
                {isCheckingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
                <span>Cek Semua API</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {themes.map((t) => (
                <button
                  key={t.id}
                  onClick={() => onChangeTheme(t.id)}
                  className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-all ${
                    currentTheme === t.id
                      ? `bg-neutral-800 ${t.accent} shadow-md`
                      : 'bg-neutral-950/60 border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-neutral-100">{t.label}</span>
                    {currentTheme === t.id && <Check className="w-4 h-4 text-amber-400" />}
                  </div>
                  <span className="text-[10px] text-neutral-400 leading-tight">{t.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Section: Gemini AI Multi-API Key (Overstem Lirik & Metadata Desktop) */}
          <div className="pt-3 border-t border-neutral-800">
            <MultiApiKeyEditor
              provider="gemini"
              title="API Key Gemini AI (Overstem Lirik & Metadata AI):"
              description="Wajib diisi saat dijalankan di PC Desktop (.exe) untuk mengekstrak lirik dari MP3, membuat lirik baru per tema/genre/suasana di menu Overstem, dan membuat metadata AI. Bisa input banyak key sekaligus agar otomatis rotasi saat kuota gratis habis."
              placeholder={"Tempel 1 atau banyak API Key Gemini (1 key per baris):\nAIzaSy_gemini_key_1\nAIzaSy_gemini_key_2"}
              getKeyUrl="https://aistudio.google.com/apikey"
              getKeyLabel="Dapatkan Gemini Key Gratis"
              accentColor="cyan"
              icon={<Sparkles className="w-4 h-4 text-cyan-400" />}
              value={localGeminiKey}
              onChange={setLocalGeminiKey}
              draftInput={drafts.gemini}
              onDraftInputChange={(d) => setDrafts((p) => ({ ...p, gemini: d }))}
              checkState={keyChecks.gemini}
              onCheck={(eff) => handleCheckApiKey('gemini', eff)}
            />
          </div>

          {/* Section: Kie.ai Multi-API Key */}
          <div className="pt-3 border-t border-neutral-800">
            <MultiApiKeyEditor
              provider="kie"
              title="API Key Kie.ai (Buat Lagu & Buat Cover AI Suno):"
              description="Digunakan di menu Buat Lagu & Buat Cover (engine Suno V3.5 / V4 / V4.5 / V4.5+ / V5 / V5.5 / V6 — 2 lagu per generate). Bisa masukkan banyak API Key sekaligus agar otomatis rotasi saat kredit akun pertama habis."
              placeholder={"Tempel 1 atau banyak API Key Kie.ai (1 key per baris):\nkie_key_1\nkie_key_2"}
              getKeyUrl="https://kie.ai/api-key"
              getKeyLabel="Dapatkan Kie.ai Key"
              accentColor="rose"
              icon={<Music className="w-4 h-4 text-rose-400" />}
              value={localKieAiKey}
              onChange={setLocalKieAiKey}
              draftInput={drafts.kie}
              onDraftInputChange={(d) => setDrafts((p) => ({ ...p, kie: d }))}
              checkState={keyChecks.kie}
              onCheck={(eff) => handleCheckApiKey('kie', eff)}
            />
          </div>

          {/* Section: OpenRouter Multi-API Key */}
          <div className="pt-3 border-t border-neutral-800">
            <MultiApiKeyEditor
              provider="openrouter"
              title="API Key OpenRouter AI (Riset YouTube & Bantu Lirik):"
              description="Digunakan untuk analisa video trending, komentar, SEO niche di Riset YouTube serta penulisan lirik orisinal. Bisa input banyak key untuk rotasi otomatis."
              placeholder={"sk-or-v1-key-1...\nsk-or-v1-key-2..."}
              getKeyUrl="https://openrouter.ai/keys"
              getKeyLabel="Dapatkan OpenRouter Key"
              accentColor="emerald"
              icon={<Sparkles className="w-4 h-4 text-emerald-400" />}
              value={localOpenRouterKey}
              onChange={setLocalOpenRouterKey}
              draftInput={drafts.openrouter}
              onDraftInputChange={(d) => setDrafts((p) => ({ ...p, openrouter: d }))}
              checkState={keyChecks.openrouter}
              onCheck={(eff) => handleCheckApiKey('openrouter', eff)}
              extraContentTop={
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] text-neutral-400 font-medium">Model AI OpenRouter:</span>
                  <select
                    value={OPENROUTER_MODELS.some((m) => m.id === localOpenRouterModel) ? localOpenRouterModel : DEFAULT_OPENROUTER_MODEL}
                    onChange={(e) => setLocalOpenRouterModel(e.target.value)}
                    className="px-2.5 py-1 bg-neutral-900 border border-neutral-700 rounded-lg text-neutral-200 text-[11px] focus:outline-none focus:border-emerald-500"
                  >
                    {OPENROUTER_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              }
            />
          </div>

          {/* Section: YouTube Data API v3 Multi-API Key */}
          <div className="pt-3 border-t border-neutral-800">
            <MultiApiKeyEditor
              provider="youtube"
              title="YouTube Data API v3 Key (Opsional untuk Riset YouTube):"
              description="Jika diisi, Riset YouTube memakai API resmi Google untuk statistik Like, Komentar, & Channel akurat. Masukkan beberapa key agar otomatis rotasi saat kuota 10.000 unit/hari habis."
              placeholder={"AIzaSy_key_1...\nAIzaSy_key_2..."}
              getKeyUrl="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
              getKeyLabel="Google Cloud Console"
              accentColor="red"
              icon={<Search className="w-4 h-4 text-red-400" />}
              value={localYoutubeApiKey}
              onChange={setLocalYoutubeApiKey}
              draftInput={drafts.youtube}
              onDraftInputChange={(d) => setDrafts((p) => ({ ...p, youtube: d }))}
              checkState={keyChecks.youtube}
              onCheck={(eff) => handleCheckApiKey('youtube', eff)}
            />
          </div>

          {/* Section: Groq Multi-API Key */}
          <div className="pt-3 border-t border-neutral-800">
            <MultiApiKeyEditor
              provider="groq"
              title="API Key Groq (Fitur Auto Lirik / Subtitle):"
              description="Groq menyediakan pemrosesan super cepat Whisper & Llama untuk transkrip lirik otomatis. Masukkan banyak key sekaligus untuk rotasi otomatis jika kena limit."
              placeholder={"gsk_key_1...\ngsk_key_2..."}
              getKeyUrl="https://console.groq.com/keys"
              getKeyLabel="Dapatkan API Key Groq Gratis"
              accentColor="orange"
              icon={<Zap className="w-4 h-4 text-orange-400" />}
              value={localGroqKey}
              onChange={setLocalGroqKey}
              draftInput={drafts.groq}
              onDraftInputChange={(d) => setDrafts((p) => ({ ...p, groq: d }))}
              checkState={keyChecks.groq}
              onCheck={(eff) => handleCheckApiKey('groq', eff)}
            />
          </div>

          {/* Section: Optional YouTube Cookie */}
          <div className="flex flex-col gap-2 pt-3 border-t border-neutral-800">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cookie className="w-4 h-4 text-amber-400" />
                <span className="font-semibold text-neutral-200">YouTube Session Cookie (Opsional — Download &amp; Transkrip):</span>
              </div>
              <button
                type="button"
                onClick={() => setShowCookieGuide((prev) => !prev)}
                className="flex items-center gap-1 px-2.5 py-1 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-[11px] font-semibold transition-colors shrink-0"
              >
                <Info className="w-3.5 h-3.5" />
                <span>{showCookieGuide ? 'Tutup Panduan' : 'Panduan Ambil Cookie'}</span>
              </button>
            </div>
            <div className="p-3 bg-neutral-950 rounded-xl border border-neutral-800 flex flex-col gap-2">
              <div className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-300 leading-relaxed">
                <strong>Info Penting Desktop (.exe):</strong> Jika dijalankan di PC/Laptop Windows (<strong>setup.exe</strong>), kolom ini <strong>TIDAK perlu diisi</strong> — unduhan MP4/MP3/M4A &amp; transkrip langsung berjalan memakai jaringan IP PC Anda. Cookie hanya opsional untuk server cloud atau video khusus usia 18+.
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  value={localYoutubeCookie}
                  onChange={(e) => setLocalYoutubeCookie(e.target.value)}
                  placeholder="Kosongkan untuk Desktop .exe, atau tempel Cookie (wajib memuat SAPISID=...)"
                  className="flex-1 px-3 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-white font-mono text-[11px] focus:outline-none focus:border-amber-500"
                />
                {localYoutubeCookie.trim().length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setLocalYoutubeCookie('');
                      if (onUpdateYoutubeCookie) onUpdateYoutubeCookie('');
                    }}
                    className="px-2.5 py-1.5 bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 rounded-lg text-[11px] font-semibold transition-colors shrink-0"
                    title="Hapus Session Cookie YouTube yang tersimpan"
                  >
                    Hapus Cookie
                  </button>
                )}
              </div>
              {showCookieGuide && (
                <div className="mt-1 p-3 rounded-lg bg-neutral-900/90 border border-amber-500/25 text-[11px] text-neutral-300 flex flex-col gap-1.5 leading-relaxed">
                  <div className="font-semibold text-amber-300">Cara Mengambil YouTube Session Cookie (Jika Dibutuhkan):</div>
                  <ol className="list-decimal list-inside space-y-1 text-neutral-300">
                    <li>Buka <strong className="text-white">www.youtube.com</strong> di Google Chrome / Edge dan pastikan sudah login.</li>
                    <li>Tekan tombol keyboard <kbd className="px-1.5 py-0.5 bg-neutral-800 border border-neutral-700 rounded text-[10px] font-mono text-white">F12</kbd> (atau klik kanan &rarr; <em>Inspect</em>), lalu pilih tab <strong className="text-white">Network</strong>.</li>
                    <li>Muat ulang halaman YouTube (<kbd className="px-1.5 py-0.5 bg-neutral-800 border border-neutral-700 rounded text-[10px] font-mono text-white">F5</kbd>), lalu klik salah satu baris request paling atas bernama <code className="px-1 py-0.5 bg-neutral-800 rounded text-amber-300">www.youtube.com</code> atau <code className="px-1 py-0.5 bg-neutral-800 rounded text-amber-300">browse</code>.</li>
                    <li>Buka bagian <strong className="text-white">Headers &rarr; Request Headers</strong>, gulir ke baris <code className="px-1 py-0.5 bg-neutral-800 rounded text-amber-300">cookie:</code>, lalu salin seluruh nilainya (pastikan memuat <code className="text-emerald-300">SAPISID=...</code> atau <code className="text-emerald-300">__Secure-3PAPISID=...</code>).</li>
                    <li>Tempel ke kolom di atas lalu klik <strong className="text-white">Simpan Pengaturan</strong>.</li>
                  </ol>
                </div>
              )}
            </div>
          </div>

          {/* Section: Pembersihan Sampah Folder Temp (AppData\Local\Temp) */}
          <div className="flex flex-col gap-3 pt-3 border-t border-neutral-800">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-rose-400" />
                <span className="font-semibold text-neutral-200">
                  Pembersihan Sampah Folder Temp (AppData\Local\Temp):
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isLoadingTempStats || isCleaningTemp}
                  onClick={fetchTempStats}
                  className="flex items-center gap-1 px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg text-[11px] font-semibold transition-colors disabled:opacity-50"
                  title="Perbarui ukuran sampah Loopizz di folder Temp"
                >
                  <RefreshCw className={`w-3 h-3 ${isLoadingTempStats ? 'animate-spin' : ''}`} />
                  <span>Scan Ulang</span>
                </button>
                <button
                  type="button"
                  disabled={isCleaningTemp || isLoadingTempStats}
                  onClick={handleCleanupTemp}
                  className="flex items-center gap-1.5 px-3 py-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 rounded-lg text-[11px] font-bold transition-colors disabled:opacity-50"
                  title="Hapus semua file & folder sementara milik Loopizz di folder Temp sistem"
                >
                  {isCleaningTemp ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>{isCleaningTemp ? 'Membersihkan...' : 'Bersihkan Sampah Temp'}</span>
                </button>
              </div>
            </div>

            <div className="p-3 bg-neutral-950 rounded-xl border border-neutral-800 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="text-[11px] text-neutral-400">Lokasi Folder Temp Sistem:</span>
                  <code className="text-[11px] font-mono text-amber-300 break-all">
                    {tempStats?.tempDir || 'Memindai folder Temp...'}
                  </code>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="px-2.5 py-1.5 rounded-lg bg-neutral-900 border border-neutral-800 text-right">
                    <div className="text-[10px] text-neutral-400">Ukuran Sampah Loopizz</div>
                    <div className="text-xs font-extrabold font-mono text-rose-300 tabular-nums">
                      {isLoadingTempStats
                        ? 'Memindai...'
                        : tempStats
                        ? `${formatBytes(tempStats.totalBytes)} (${tempStats.totalFiles} file)`
                        : '0 B (0 file)'}
                    </div>
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-neutral-400 leading-relaxed">
                Aman digunakan: hanya menghapus file &amp; folder sementara milik <strong className="text-neutral-200">Loopizz Pro</strong>{' '}
                (staging video, audio mastering, stems Overstem, cache render berawalan <code className="text-neutral-300">loopizz_*</code> / <code className="text-neutral-300">lpz_*</code>) tanpa menyentuh file aplikasi Windows lainnya.
              </p>

              {tempStats && tempStats.breakdown.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {tempStats.breakdown.slice(0, 6).map((item) => (
                    <span
                      key={item.name}
                      className="px-2 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-[10px] font-mono text-neutral-300"
                    >
                      {item.name}: {formatBytes(item.bytes)} ({item.files} file)
                    </span>
                  ))}
                  {tempStats.breakdown.length > 6 && (
                    <span className="px-2 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-[10px] font-mono text-neutral-400">
                      +{tempStats.breakdown.length - 6} lainnya
                    </span>
                  )}
                </div>
              )}

              {tempNotice && (
                <div
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border ${
                    tempNotice.type === 'success'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-red-500/10 border-red-500/30 text-red-300'
                  }`}
                >
                  {tempNotice.text}
                </div>
              )}
            </div>
          </div>

          {/* Section 4: Jalur Eksekusi FFmpeg & Audio Rate */}
          <div className="flex flex-col gap-3 pt-3 border-t border-neutral-800">
            <div className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-emerald-400" />
              <span className="font-semibold text-neutral-200">Sistem FFmpeg &amp; Audio Engine:</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <span className="text-neutral-400 font-medium">Binary Path FFmpeg:</span>
                <input
                  type="text"
                  value={ffmpegPath}
                  onChange={(e) => setFfmpegPath(e.target.value)}
                  className="px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-neutral-200 font-mono text-[11px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-neutral-400 font-medium">Sample Rate Master:</span>
                <select
                  value={sampleRate}
                  onChange={(e) => setSampleRate(e.target.value)}
                  className="bg-neutral-950 border border-neutral-800 rounded-lg px-2.5 py-1.5 text-neutral-200 text-xs"
                >
                  <option value="48000">48,000 Hz (Standar Video &amp; Broadcast)</option>
                  <option value="44100">44,100 Hz (Standar Audio CD)</option>
                  <option value="96000">96,000 Hz (Hi-Res Audio)</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-neutral-800 bg-neutral-950/60">
          <span className="text-[11px] text-neutral-500">Loopizz Pro Desktop v3.0</span>

          <div className="flex items-center gap-2">
            {savedNotification && (
              <span className="text-xs text-emerald-400 font-medium flex items-center gap-1">
                <Check className="w-3.5 h-3.5" /> Pengaturan disimpan!
              </span>
            )}
            <button
              onClick={handleSave}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-xs rounded-lg transition-colors"
            >
              Simpan Pengaturan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
