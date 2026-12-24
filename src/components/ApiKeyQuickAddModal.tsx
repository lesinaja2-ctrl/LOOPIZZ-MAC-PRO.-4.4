import React, { useState, useEffect } from 'react';
import {
  X,
  Key,
  Check,
  Sparkles,
  Search,
  Zap,
  Music,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import {
  MultiApiKeyEditor,
  ApiKeyProviderId,
  ApiKeyCheckState,
} from './MultiApiKeyEditor';
import {
  appendApiKeysToPool,
  DEFAULT_OPENROUTER_MODEL,
  normalizeOpenRouterModel,
} from '../utils/hwidKeyVault';

export interface QuickApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  providers: ApiKeyProviderId[];
  kieAiApiKey: string;
  openRouterApiKey: string;
  openRouterModel: string;
  youtubeApiKey: string;
  groqApiKey: string;
  customGeminiApiKey?: string;
  onSaveKeys: (updates: {
    kieAiApiKey?: string;
    openRouterApiKey?: string;
    openRouterModel?: string;
    youtubeApiKey?: string;
    groqApiKey?: string;
    customGeminiApiKey?: string;
  }) => void;
  onOpenFullSettings?: () => void;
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

export const ApiKeyQuickAddModal: React.FC<QuickApiKeyModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  providers,
  kieAiApiKey,
  openRouterApiKey,
  openRouterModel,
  youtubeApiKey,
  groqApiKey,
  customGeminiApiKey = '',
  onSaveKeys,
  onOpenFullSettings,
}) => {
  const [localValues, setLocalValues] = useState<Record<ApiKeyProviderId, string>>({
    kie: kieAiApiKey,
    openrouter: openRouterApiKey,
    youtube: youtubeApiKey,
    groq: groqApiKey,
    gemini: customGeminiApiKey,
  });
  const [draftInputs, setDraftInputs] = useState<Record<ApiKeyProviderId, string>>({
    kie: '',
    openrouter: '',
    youtube: '',
    groq: '',
    gemini: '',
  });
  const [localOrModel, setLocalOrModel] = useState(normalizeOpenRouterModel(openRouterModel));
  const [savedNotice, setSavedNotice] = useState(false);
  const [checks, setChecks] = useState<Record<ApiKeyProviderId, ApiKeyCheckState>>({
    kie: { checking: false, active: null, message: '' },
    openrouter: { checking: false, active: null, message: '' },
    youtube: { checking: false, active: null, message: '' },
    groq: { checking: false, active: null, message: '' },
    gemini: { checking: false, active: null, message: '' },
  });

  useEffect(() => {
    if (isOpen) {
      setLocalValues({
        kie: kieAiApiKey,
        openrouter: openRouterApiKey,
        youtube: youtubeApiKey,
        groq: groqApiKey,
        gemini: customGeminiApiKey,
      });
      setDraftInputs({ kie: '', openrouter: '', youtube: '', groq: '', gemini: '' });
      setLocalOrModel(normalizeOpenRouterModel(openRouterModel || DEFAULT_OPENROUTER_MODEL));
      setSavedNotice(false);
      setChecks({
        kie: { checking: false, active: null, message: '' },
        openrouter: { checking: false, active: null, message: '' },
        youtube: { checking: false, active: null, message: '' },
        groq: { checking: false, active: null, message: '' },
        gemini: { checking: false, active: null, message: '' },
      });
    }
  }, [isOpen, kieAiApiKey, openRouterApiKey, openRouterModel, youtubeApiKey, groqApiKey, customGeminiApiKey]);

  if (!isOpen) return null;

  const handleCheckProvider = async (provider: ApiKeyProviderId, effectiveKeys: string) => {
    setChecks((prev) => ({
      ...prev,
      [provider]: { checking: true, active: null, message: 'Memeriksa semua API Key...' },
    }));
    try {
      const resp = await fetch('/api/settings/check-api-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, apiKey: effectiveKeys }),
      });
      const data = await resp.json();
      setChecks((prev) => ({
        ...prev,
        [provider]: {
          checking: false,
          active: Boolean(data?.active),
          message: data?.message || (data?.active ? 'API Key Aktif' : 'API Key Tidak Aktif'),
          details: Array.isArray(data?.details) ? data.details : undefined,
        },
      }));
    } catch (err: unknown) {
      setChecks((prev) => ({
        ...prev,
        [provider]: {
          checking: false,
          active: false,
          message: err instanceof Error ? err.message : 'Gagal memeriksa status API Key.',
        },
      }));
    }
  };

  const handleSave = () => {
    const updates: {
      kieAiApiKey?: string;
      openRouterApiKey?: string;
      openRouterModel?: string;
      youtubeApiKey?: string;
      groqApiKey?: string;
      customGeminiApiKey?: string;
    } = {};

    const resolveFinal = (p: ApiKeyProviderId) => {
      const base = localValues[p];
      const draft = draftInputs[p];
      return draft.trim() ? appendApiKeysToPool(base, draft).merged : base;
    };

    if (providers.includes('kie')) updates.kieAiApiKey = resolveFinal('kie');
    if (providers.includes('openrouter')) {
      updates.openRouterApiKey = resolveFinal('openrouter');
      updates.openRouterModel = normalizeOpenRouterModel(localOrModel);
    }
    if (providers.includes('youtube')) updates.youtubeApiKey = resolveFinal('youtube');
    if (providers.includes('groq')) updates.groqApiKey = resolveFinal('groq');
    if (providers.includes('gemini')) updates.customGeminiApiKey = resolveFinal('gemini');

    onSaveKeys(updates);
    setSavedNotice(true);
    setTimeout(() => {
      setSavedNotice(false);
      onClose();
    }, 850);
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="relative w-full max-w-2xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 bg-neutral-950/70">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-400">
              <Key className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-white">{title}</h2>
              <p className="text-[11px] text-neutral-400">
                {subtitle || 'Bisa input banyak API Key sekaligus untuk rotasi kuota otomatis · Tersinkron otomatis ke Pengaturan'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 max-h-[72vh] overflow-y-auto">
          <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-200 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              Semua API Key yang ditambahkan di sini <strong>otomatis masuk ke Halaman Pengaturan</strong> dan dienkripsi ke Hardware ID PC Anda.
            </span>
          </div>

          {providers.includes('kie') && (
            <MultiApiKeyEditor
              provider="kie"
              title="API Key Kie.ai (Buat Lagu & Buat Cover Suno AI)"
              description="Masukkan 1 atau banyak API Key Kie.ai. Jika kredit akun pertama habis, aplikasi otomatis rotasi ke API Key berikutnya."
              placeholder={"Tempel 1 atau banyak API Key Kie.ai (1 per baris):\nkie_key_akun_1\nkie_key_akun_2"}
              getKeyUrl="https://kie.ai/api-key"
              getKeyLabel="Dapatkan Kie.ai Key"
              accentColor="rose"
              icon={<Music className="w-4 h-4 text-rose-400" />}
              value={localValues.kie}
              onChange={(val) => setLocalValues((p) => ({ ...p, kie: val }))}
              draftInput={draftInputs.kie}
              onDraftInputChange={(d) => setDraftInputs((p) => ({ ...p, kie: d }))}
              checkState={checks.kie}
              onCheck={(eff) => handleCheckProvider('kie', eff)}
            />
          )}

          {providers.includes('openrouter') && (
            <MultiApiKeyEditor
              provider="openrouter"
              title="API Key OpenRouter AI (Riset YouTube & Bantu Lirik AI)"
              description="Masukkan 1 atau banyak API Key OpenRouter. Jika kuota / kredit API Key pertama habis, otomatis pindah ke key cadangan."
              placeholder={"sk-or-v1-key-pertama...\nsk-or-v1-key-kedua..."}
              getKeyUrl="https://openrouter.ai/keys"
              getKeyLabel="Dapatkan OpenRouter Key"
              accentColor="emerald"
              icon={<Sparkles className="w-4 h-4 text-emerald-400" />}
              value={localValues.openrouter}
              onChange={(val) => setLocalValues((p) => ({ ...p, openrouter: val }))}
              draftInput={draftInputs.openrouter}
              onDraftInputChange={(d) => setDraftInputs((p) => ({ ...p, openrouter: d }))}
              checkState={checks.openrouter}
              onCheck={(eff) => handleCheckProvider('openrouter', eff)}
              extraContentTop={
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] text-neutral-400 font-medium">Model AI OpenRouter:</span>
                  <select
                    value={OPENROUTER_MODELS.some((m) => m.id === localOrModel) ? localOrModel : DEFAULT_OPENROUTER_MODEL}
                    onChange={(e) => setLocalOrModel(e.target.value)}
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
          )}

          {providers.includes('youtube') && (
            <MultiApiKeyEditor
              provider="youtube"
              title="YouTube Data API v3 Key (Riset YouTube Akurat)"
              description="Kuota gratis Google YouTube Data API v3 adalah 10.000 unit/hari per project. Masukkan beberapa API Key agar otomatis rotasi saat kuota harian habis."
              placeholder={"AIzaSy_key_project_1...\nAIzaSy_key_project_2..."}
              getKeyUrl="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
              getKeyLabel="Google Cloud Console"
              accentColor="red"
              icon={<Search className="w-4 h-4 text-red-400" />}
              value={localValues.youtube}
              onChange={(val) => setLocalValues((p) => ({ ...p, youtube: val }))}
              draftInput={draftInputs.youtube}
              onDraftInputChange={(d) => setDraftInputs((p) => ({ ...p, youtube: d }))}
              checkState={checks.youtube}
              onCheck={(eff) => handleCheckProvider('youtube', eff)}
            />
          )}

          {providers.includes('groq') && (
            <MultiApiKeyEditor
              provider="groq"
              title="API Key Groq (Auto Lirik & Transkrip Cepat)"
              description="Masukkan 1 atau banyak API Key Groq gratis. Jika limit harian/menit key pertama tercapai, otomatis rotasi ke key berikutnya."
              placeholder={"gsk_key_akun_1...\ngsk_key_akun_2..."}
              getKeyUrl="https://console.groq.com/keys"
              getKeyLabel="Dapatkan Groq Key Gratis"
              accentColor="orange"
              icon={<Zap className="w-4 h-4 text-orange-400" />}
              value={localValues.groq}
              onChange={(val) => setLocalValues((p) => ({ ...p, groq: val }))}
              draftInput={draftInputs.groq}
              onDraftInputChange={(d) => setDraftInputs((p) => ({ ...p, groq: d }))}
              checkState={checks.groq}
              onCheck={(eff) => handleCheckProvider('groq', eff)}
            />
          )}

          {providers.includes('gemini') && (
            <MultiApiKeyEditor
              provider="gemini"
              title="API Key Gemini AI (Overstem Lirik & Metadata AI)"
              description="Digunakan di menu Overstem untuk ekstrak lirik dari MP3 dan membuat lirik baru per tema/genre/suasana saat dijalankan di PC Desktop. Bisa input banyak key untuk rotasi kuota otomatis."
              placeholder={"AIzaSy_gemini_key_1...\nAIzaSy_gemini_key_2..."}
              getKeyUrl="https://aistudio.google.com/apikey"
              getKeyLabel="Dapatkan Gemini Key Gratis"
              accentColor="cyan"
              icon={<Sparkles className="w-4 h-4 text-cyan-400" />}
              value={localValues.gemini}
              onChange={(val) => setLocalValues((p) => ({ ...p, gemini: val }))}
              draftInput={draftInputs.gemini}
              onDraftInputChange={(d) => setDraftInputs((p) => ({ ...p, gemini: d }))}
              checkState={checks.gemini}
              onCheck={(eff) => handleCheckProvider('gemini', eff)}
            />
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-t border-neutral-800 bg-neutral-950/70 flex-wrap">
          {onOpenFullSettings ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFullSettings();
              }}
              className="text-[11px] font-semibold text-neutral-400 hover:text-amber-300 flex items-center gap-1.5 transition-colors"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Buka Pengaturan Lengkap</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            {savedNotice && (
              <span className="text-xs text-emerald-400 font-semibold flex items-center gap-1">
                <Check className="w-3.5 h-3.5" /> Tersimpan ke Pengaturan!
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold text-xs rounded-lg transition-colors"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-extrabold text-xs rounded-lg transition-colors flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Simpan API Key</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
