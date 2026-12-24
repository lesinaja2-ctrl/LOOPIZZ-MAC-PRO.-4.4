import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  ArrowUp,
  Eye,
  EyeOff,
  Activity,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import {
  parseApiKeyList,
  serializeApiKeyList,
  appendApiKeysToPool,
  maskApiKey,
} from '../utils/hwidKeyVault';

export type ApiKeyProviderId = 'kie' | 'openrouter' | 'youtube' | 'groq' | 'gemini';

export interface ApiKeyCheckSlotDetail {
  slot: number;
  masked: string;
  active: boolean;
  message: string;
  credits?: number;
}

export interface ApiKeyCheckState {
  checking: boolean;
  active: boolean | null;
  message: string;
  details?: ApiKeyCheckSlotDetail[];
}

interface MultiApiKeyEditorProps {
  provider: ApiKeyProviderId;
  title: string;
  description: string;
  placeholder: string;
  getKeyUrl: string;
  getKeyLabel: string;
  accentColor: 'rose' | 'emerald' | 'red' | 'orange' | 'cyan';
  icon: React.ReactNode;
  value: string;
  onChange: (serializedKeys: string) => void;
  draftInput?: string;
  onDraftInputChange?: (draft: string) => void;
  checkState?: ApiKeyCheckState;
  onCheck?: (effectiveSerializedKeys: string) => void;
  extraHeaderRight?: React.ReactNode;
  extraContentTop?: React.ReactNode;
  compact?: boolean;
}

const ACCENT_STYLES: Record<
  'rose' | 'emerald' | 'red' | 'orange' | 'cyan',
  {
    linkBtn: string;
    checkBtn: string;
    addBtn: string;
    borderFocus: string;
    slotPrimary: string;
  }
> = {
  rose: {
    linkBtn: 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border-rose-500/30',
    checkBtn: 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-500/35',
    addBtn: 'bg-rose-500 hover:bg-rose-400 text-white',
    borderFocus: 'focus:border-rose-500',
    slotPrimary: 'bg-rose-500/20 text-rose-200 border-rose-500/40',
  },
  emerald: {
    linkBtn: 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    checkBtn: 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/35',
    addBtn: 'bg-emerald-500 hover:bg-emerald-400 text-neutral-950',
    borderFocus: 'focus:border-emerald-500',
    slotPrimary: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40',
  },
  red: {
    linkBtn: 'bg-red-500/10 hover:bg-red-500/20 text-red-300 border-red-500/30',
    checkBtn: 'bg-red-500/15 hover:bg-red-500/25 text-red-300 border-red-500/35',
    addBtn: 'bg-red-500 hover:bg-red-400 text-white',
    borderFocus: 'focus:border-red-500',
    slotPrimary: 'bg-red-500/20 text-red-200 border-red-500/40',
  },
  orange: {
    linkBtn: 'bg-orange-500/10 hover:bg-orange-500/20 text-orange-300 border-orange-500/30',
    checkBtn: 'bg-orange-500/15 hover:bg-orange-500/25 text-orange-300 border-orange-500/35',
    addBtn: 'bg-orange-500 hover:bg-orange-400 text-neutral-950',
    borderFocus: 'focus:border-orange-500',
    slotPrimary: 'bg-orange-500/20 text-orange-200 border-orange-500/40',
  },
  cyan: {
    linkBtn: 'bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
    checkBtn: 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border-cyan-500/35',
    addBtn: 'bg-cyan-500 hover:bg-cyan-400 text-neutral-950',
    borderFocus: 'focus:border-cyan-500',
    slotPrimary: 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40',
  },
};

export const MultiApiKeyEditor: React.FC<MultiApiKeyEditorProps> = ({
  title,
  description,
  placeholder,
  getKeyUrl,
  getKeyLabel,
  accentColor,
  icon,
  value,
  onChange,
  draftInput,
  onDraftInputChange,
  checkState,
  onCheck,
  extraHeaderRight,
  extraContentTop,
  compact = false,
}) => {
  const [internalDraft, setInternalDraft] = useState('');
  const [revealedIndex, setRevealedIndex] = useState<number | null>(null);
  const [addedNotice, setAddedNotice] = useState('');

  const draft = draftInput !== undefined ? draftInput : internalDraft;
  const setDraft = (next: string) => {
    if (onDraftInputChange) onDraftInputChange(next);
    else setInternalDraft(next);
  };

  const styles = ACCENT_STYLES[accentColor];
  const keys = parseApiKeyList(value);
  const pendingNewKeys = parseApiKeyList(draft);

  const handleAddDraftKeys = () => {
    if (!draft.trim()) return;
    const { merged, addedCount } = appendApiKeysToPool(value, draft);
    onChange(merged);
    setDraft('');
    if (addedCount > 0) {
      setAddedNotice(`+${addedCount} API Key ditambahkan ke daftar rotasi!`);
      setTimeout(() => setAddedNotice(''), 2500);
    } else {
      setAddedNotice('API Key tersebut sudah ada di daftar.');
      setTimeout(() => setAddedNotice(''), 2500);
    }
  };

  const handleRemoveKey = (idxToRemove: number) => {
    const next = keys.filter((_, i) => i !== idxToRemove);
    onChange(serializeApiKeyList(next));
    if (revealedIndex === idxToRemove) setRevealedIndex(null);
  };

  const handleMoveToPrimary = (idx: number) => {
    if (idx <= 0 || idx >= keys.length) return;
    const next = [...keys];
    const [picked] = next.splice(idx, 1);
    next.unshift(picked);
    onChange(serializeApiKeyList(next));
  };

  const handleClearAll = () => {
    onChange('');
    setRevealedIndex(null);
  };

  const handleTriggerCheck = () => {
    if (!onCheck) return;
    // Include any unsaved keys typed in the draft box when checking
    const effective = draft.trim() ? appendApiKeysToPool(value, draft).merged : value;
    onCheck(effective);
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          {icon}
          <span className="font-semibold text-neutral-200 text-xs">{title}</span>
          {keys.length >= 2 ? (
            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-bold text-emerald-300 flex items-center gap-1">
              <RefreshCw className="w-2.5 h-2.5" />
              {keys.length} Key · Rotasi Otomatis
            </span>
          ) : keys.length === 1 ? (
            <span className="px-2 py-0.5 rounded-md bg-neutral-800 border border-neutral-700 text-[10px] font-semibold text-neutral-300">
              1 Key Tersimpan
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-md bg-neutral-900 border border-neutral-800 text-[10px] text-neutral-500">
              Belum Diisi
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {extraHeaderRight}
          <a
            href={getKeyUrl}
            target="_blank"
            rel="noreferrer"
            className={`flex items-center gap-1.5 px-2.5 py-1 border rounded-lg text-[11px] font-semibold transition-colors ${styles.linkBtn}`}
          >
            <span>{getKeyLabel}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Main Card */}
      <div className={`p-3 bg-neutral-950 rounded-xl border border-neutral-800 flex flex-col gap-2.5 ${compact ? 'text-[11px]' : 'text-xs'}`}>
        <span className="text-[11px] text-neutral-400 leading-relaxed">{description}</span>

        {extraContentTop}

        {/* Existing Keys Pool List */}
        {keys.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] text-neutral-400">
              <span className="font-semibold text-neutral-300">
                Daftar API Key Aktif ({keys.length}) — Urutan Rotasi Otomatis:
              </span>
              {keys.length > 1 && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="text-neutral-500 hover:text-red-400 underline"
                >
                  Hapus Semua
                </button>
              )}
            </div>

            <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
              {keys.map((keyStr, idx) => {
                const slotDetail = checkState?.details?.find((d) => d.slot === idx + 1);
                return (
                  <div
                    key={`${idx}_${keyStr.slice(0, 8)}`}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-neutral-900 border border-neutral-800"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 ${
                          idx === 0
                            ? styles.slotPrimary
                            : 'bg-neutral-800 text-neutral-400 border-neutral-700'
                        }`}
                      >
                        {idx === 0 ? '#1 Utama' : `#${idx + 1}`}
                      </span>
                      <code className="font-mono text-[11px] text-neutral-200 truncate select-all">
                        {revealedIndex === idx ? keyStr : maskApiKey(keyStr)}
                      </code>
                      {slotDetail && (
                        <span
                          className={`text-[10px] font-semibold truncate hidden sm:inline ${
                            slotDetail.active ? 'text-emerald-400' : 'text-red-400'
                          }`}
                          title={slotDetail.message}
                        >
                          · {slotDetail.message}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setRevealedIndex(revealedIndex === idx ? null : idx)}
                        className="p-1 text-neutral-500 hover:text-white rounded hover:bg-neutral-800 transition-colors"
                        title={revealedIndex === idx ? 'Sembunyikan' : 'Lihat Key'}
                      >
                        {revealedIndex === idx ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() => handleMoveToPrimary(idx)}
                          className="p-1 text-neutral-500 hover:text-amber-300 rounded hover:bg-neutral-800 transition-colors"
                          title="Jadikan Key #1 (Utama)"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveKey(idx)}
                        className="p-1 text-neutral-500 hover:text-red-400 rounded hover:bg-neutral-800 transition-colors"
                        title="Hapus API Key ini"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Bulk Multi-Key Input Area */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-neutral-300">
              Tambah 1 atau Banyak API Key Sekaligus (1 key per baris / pisah koma):
            </span>
            {pendingNewKeys.length > 0 && (
              <span className="text-[10px] font-mono text-amber-300">
                {pendingNewKeys.length} key siap ditambahkan
              </span>
            )}
          </div>
          <textarea
            rows={keys.length > 0 ? 2 : 3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={placeholder}
            className={`w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-white font-mono text-[11px] placeholder-neutral-600 focus:outline-none leading-relaxed ${styles.borderFocus}`}
          />
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[10px] text-neutral-500">
              Jika kuota Key #1 habis, aplikasi otomatis rotasi ke Key #2, #3, dst.
            </span>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={pendingNewKeys.length === 0}
                onClick={handleAddDraftKeys}
                className={`px-2.5 py-1.5 rounded-lg font-bold text-[11px] flex items-center gap-1 transition-colors disabled:opacity-40 ${styles.addBtn}`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {pendingNewKeys.length > 1
                    ? `Tambah ${pendingNewKeys.length} Key`
                    : 'Tambah ke Daftar'}
                </span>
              </button>

              {onCheck && (
                <button
                  type="button"
                  disabled={Boolean(checkState?.checking)}
                  onClick={handleTriggerCheck}
                  className={`px-2.5 py-1.5 border rounded-lg font-bold text-[11px] transition-colors shrink-0 flex items-center gap-1 disabled:opacity-60 ${styles.checkBtn}`}
                  title="Cek status aktif & kuota semua API Key di daftar ini"
                >
                  {checkState?.checking ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Activity className="w-3 h-3" />
                  )}
                  <span>Cek{keys.length > 1 ? ` (${keys.length})` : ''}</span>
                </button>
              )}
            </div>
          </div>

          {addedNotice && (
            <div className="text-[11px] text-emerald-400 font-semibold">{addedNotice}</div>
          )}
        </div>

        {/* Overall Check Result Banner */}
        {checkState?.message && (
          <div
            className={`px-2.5 py-2 rounded-lg border text-[11px] space-y-1.5 ${
              checkState.checking
                ? 'bg-neutral-900 border-neutral-700 text-neutral-300'
                : checkState.active
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-red-500/10 border-red-500/30 text-red-300'
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold">
              {checkState.checking ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : checkState.active ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
              )}
              <span>{checkState.message}</span>
            </div>

            {Array.isArray(checkState.details) && checkState.details.length > 1 && (
              <div className="grid grid-cols-1 gap-1 pt-1 border-t border-white/10">
                {checkState.details.map((d) => (
                  <div
                    key={d.slot}
                    className="flex items-center justify-between gap-2 text-[10px] font-mono"
                  >
                    <span className="text-neutral-300 shrink-0">
                      #{d.slot} ({d.masked})
                    </span>
                    <span className={d.active ? 'text-emerald-300 truncate' : 'text-red-300 truncate'}>
                      {d.message}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
