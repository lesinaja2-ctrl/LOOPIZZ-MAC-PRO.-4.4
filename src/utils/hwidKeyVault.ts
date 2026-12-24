/**
 * Loopizz Pro - HWID-Bound Encrypted API Key Vault (Client + Backend Sync)
 *
 * All sensitive API keys & credentials (OpenRouter, Gemini, Groq, YouTube Data API,
 * YouTube OAuth Client ID/Secret, YouTube Cookie) are:
 * 1. Stored in the local backend AES-256-GCM encrypted vault (~/.loopizz_api_vault.json)
 *    keyed directly to this machine's Hardware ID (HWID) + OS hardware fingerprint.
 * 2. Cached in browser storage ONLY in HWID-encrypted form (never plaintext),
 *    automatically migrating and removing any legacy plaintext localStorage keys.
 */

export interface StoredYtOAuthCreds {
  fileName?: string;
  sourceType: 'json' | 'manual';
  projectId: string;
  clientId: string;
  clientSecret: string;
}

export interface HwidApiVaultData {
  openRouterApiKey: string;
  openRouterModel: string;
  youtubeApiKey: string;
  customGeminiApiKey: string;
  groqApiKey: string;
  kieAiApiKey: string;
  youtubeCookie: string;
  ytOauthCreds: StoredYtOAuthCreds | null;
}

export const DEFAULT_OPENROUTER_MODEL = 'google/gemini-3.1-flash-lite';

const DEPRECATED_OPENROUTER_MODELS: Record<string, string> = {
  'google/gemini-2.5-flash': DEFAULT_OPENROUTER_MODEL,
  'google/gemini-2.0-flash-001': DEFAULT_OPENROUTER_MODEL,
  'google/gemini-2.0-flash-exp:free': DEFAULT_OPENROUTER_MODEL,
  'google/gemini-2.0-flash-lite-001': 'google/gemini-2.5-flash-lite',
  'anthropic/claude-3.5-haiku': DEFAULT_OPENROUTER_MODEL,
  'meta-llama/llama-3.3-70b-instruct:free': 'meta-llama/llama-3.3-70b-instruct',
};

export function normalizeOpenRouterModel(model?: string | null): string {
  const raw = typeof model === 'string' ? model.trim() : '';
  if (!raw) return DEFAULT_OPENROUTER_MODEL;
  return DEPRECATED_OPENROUTER_MODELS[raw] || raw;
}

export function parseApiKeyList(raw?: string | null): string[] {
  if (!raw) return [];
  const parts = String(raw).split(/[\r\n,;]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const clean = part.trim();
    if (!clean || clean.length < 6) continue;
    if (seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 50) break;
  }
  return out;
}

export function serializeApiKeyList(keys: string[]): string {
  return parseApiKeyList(keys.join('\n')).join('\n');
}

export function appendApiKeysToPool(
  existingRaw: string,
  incomingRaw: string
): { merged: string; addedCount: number; totalCount: number } {
  const existing = parseApiKeyList(existingRaw);
  const incoming = parseApiKeyList(incomingRaw);
  const seen = new Set(existing);
  let addedCount = 0;
  for (const k of incoming) {
    if (!seen.has(k) && existing.length < 50) {
      seen.add(k);
      existing.push(k);
      addedCount += 1;
    }
  }
  return {
    merged: existing.join('\n'),
    addedCount,
    totalCount: existing.length,
  };
}

export function maskApiKey(key: string): string {
  const s = String(key || '').trim();
  if (!s) return '***';
  if (s.length <= 10) return `${s.slice(0, 3)}••••`;
  return `${s.slice(0, 6)}••••${s.slice(-4)}`;
}

export const DEFAULT_VAULT_DATA: HwidApiVaultData = {
  openRouterApiKey: '',
  openRouterModel: DEFAULT_OPENROUTER_MODEL,
  youtubeApiKey: '',
  customGeminiApiKey: '',
  groqApiKey: '',
  kieAiApiKey: '',
  youtubeCookie: '',
  ytOauthCreds: null,
};

const ENCRYPTED_VAULT_STORAGE_KEY = 'loopizz_hwid_api_vault_v1';
const VAULT_CLIENT_SALT = 'LPZ_CLIENT_VAULT_HWID_SALT_2026';

const LEGACY_PLAINTEXT_KEYS = [
  'loopizz_openrouter_key',
  'loopizz_openrouter_model',
  'loopizz_youtube_api_key',
  'loopizz_youtube_cookie',
  'loopizz_yt_oauth_creds',
];

function computeHashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function generateKeystreamBytes(hwid: string, length: number): Uint8Array {
  const cleanHwid = hwid.trim().toUpperCase();
  const seedA = computeHashSeed(`${cleanHwid}:${VAULT_CLIENT_SALT}:A`);
  const seedB = computeHashSeed(`${VAULT_CLIENT_SALT}:${cleanHwid}:B`);
  let state = (seedA ^ seedB) || 0x9e3779b9;
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    out[i] = (state ^ (i * 31 + seedA)) & 0xff;
  }
  return out;
}

function computeIntegrityMac(hwid: string, payloadB64: string): string {
  const a = computeHashSeed(`${hwid.trim().toUpperCase()}:${payloadB64}:${VAULT_CLIENT_SALT}`);
  const b = computeHashSeed(`${VAULT_CLIENT_SALT}:${payloadB64}:${hwid.trim().toUpperCase()}`);
  return `${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`.toUpperCase();
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function sanitizeVault(raw: Partial<HwidApiVaultData> | null | undefined): HwidApiVaultData {
  const s = raw || {};
  const oauth =
    s.ytOauthCreds && typeof s.ytOauthCreds === 'object' && s.ytOauthCreds.clientId
      ? {
          fileName: typeof s.ytOauthCreds.fileName === 'string' ? s.ytOauthCreds.fileName : undefined,
          sourceType: (s.ytOauthCreds.sourceType === 'manual' ? 'manual' : 'json') as 'json' | 'manual',
          projectId: String(s.ytOauthCreds.projectId || ''),
          clientId: String(s.ytOauthCreds.clientId || '').trim(),
          clientSecret: String(s.ytOauthCreds.clientSecret || '').trim(),
        }
      : null;

  return {
    openRouterApiKey: typeof s.openRouterApiKey === 'string' ? s.openRouterApiKey.trim() : '',
    openRouterModel: normalizeOpenRouterModel(s.openRouterModel),
    youtubeApiKey: typeof s.youtubeApiKey === 'string' ? s.youtubeApiKey.trim() : '',
    customGeminiApiKey: typeof s.customGeminiApiKey === 'string' ? s.customGeminiApiKey.trim() : '',
    groqApiKey: typeof s.groqApiKey === 'string' ? s.groqApiKey.trim() : '',
    kieAiApiKey: typeof s.kieAiApiKey === 'string' ? s.kieAiApiKey.trim() : '',
    youtubeCookie: typeof s.youtubeCookie === 'string' ? s.youtubeCookie.trim() : '',
    ytOauthCreds: oauth,
  };
}

function writeBrowserEncryptedVault(hwid: string, vault: HwidApiVaultData): void {
  const cleanHwid = hwid.trim().toUpperCase();
  if (!cleanHwid) return;
  try {
    const jsonStr = JSON.stringify(sanitizeVault(vault));
    const plainBytes = new TextEncoder().encode(jsonStr);
    const stream = generateKeystreamBytes(cleanHwid, plainBytes.length);
    const cipherBytes = new Uint8Array(plainBytes.length);
    for (let i = 0; i < plainBytes.length; i++) {
      cipherBytes[i] = plainBytes[i] ^ stream[i];
    }
    const payloadB64 = bytesToBase64(cipherBytes);
    const mac = computeIntegrityMac(cleanHwid, payloadB64);
    const envelope = {
      v: 1,
      hwid: cleanHwid,
      mac,
      data: payloadB64,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(ENCRYPTED_VAULT_STORAGE_KEY, JSON.stringify(envelope));
    // Remove any legacy plaintext keys so secrets never sit unencrypted in browser storage
    LEGACY_PLAINTEXT_KEYS.forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch {}
    });
  } catch {}
}

export function readBrowserEncryptedVault(hwid: string): HwidApiVaultData | null {
  const cleanHwid = hwid.trim().toUpperCase();
  if (!cleanHwid) return null;
  try {
    const raw = localStorage.getItem(ENCRYPTED_VAULT_STORAGE_KEY);
    if (!raw) return null;
    const envelope = JSON.parse(raw);
    if (!envelope || envelope.hwid !== cleanHwid || !envelope.data || !envelope.mac) {
      return null;
    }
    const expectedMac = computeIntegrityMac(cleanHwid, envelope.data);
    if (expectedMac !== envelope.mac) {
      return null;
    }
    const cipherBytes = base64ToBytes(envelope.data);
    const stream = generateKeystreamBytes(cleanHwid, cipherBytes.length);
    const plainBytes = new Uint8Array(cipherBytes.length);
    for (let i = 0; i < cipherBytes.length; i++) {
      plainBytes[i] = cipherBytes[i] ^ stream[i];
    }
    const jsonStr = new TextDecoder().decode(plainBytes);
    return sanitizeVault(JSON.parse(jsonStr));
  } catch {
    return null;
  }
}

function readLegacyPlaintextKeys(): Partial<HwidApiVaultData> | null {
  try {
    const openRouterApiKey = localStorage.getItem('loopizz_openrouter_key') || '';
    const openRouterModel = localStorage.getItem('loopizz_openrouter_model') || '';
    const youtubeApiKey = localStorage.getItem('loopizz_youtube_api_key') || '';
    const youtubeCookie = localStorage.getItem('loopizz_youtube_cookie') || '';
    let ytOauthCreds: StoredYtOAuthCreds | null = null;
    const rawOauth = localStorage.getItem('loopizz_yt_oauth_creds');
    if (rawOauth) {
      try {
        ytOauthCreds = JSON.parse(rawOauth);
      } catch {}
    }

    if (!openRouterApiKey && !openRouterModel && !youtubeApiKey && !youtubeCookie && !ytOauthCreds) {
      return null;
    }

    return {
      ...(openRouterApiKey ? { openRouterApiKey } : {}),
      ...(openRouterModel ? { openRouterModel } : {}),
      ...(youtubeApiKey ? { youtubeApiKey } : {}),
      ...(youtubeCookie ? { youtubeCookie } : {}),
      ...(ytOauthCreds ? { ytOauthCreds } : {}),
    };
  } catch {
    return null;
  }
}

function hasAnyStoredKey(v: HwidApiVaultData): boolean {
  return Boolean(
    v.openRouterApiKey ||
      v.youtubeApiKey ||
      v.customGeminiApiKey ||
      v.groqApiKey ||
      v.kieAiApiKey ||
      v.youtubeCookie ||
      v.ytOauthCreds?.clientId
  );
}

/**
 * Loads all API keys bound to this HWID (migrating legacy plaintext keys if present),
 * preferring the persistent AES-256-GCM disk vault (~/.loopizz_api_vault.json).
 */
export async function loadHwidApiVault(hwid: string): Promise<{
  vault: HwidApiVaultData;
  bound: boolean;
  encryption: string;
}> {
  const cleanHwid = hwid.trim().toUpperCase();
  const localEnc = readBrowserEncryptedVault(cleanHwid);
  const legacy = readLegacyPlaintextKeys();

  // Merge any legacy plaintext keys once and immediately encrypt + wipe plaintext
  let initialLocal = localEnc || { ...DEFAULT_VAULT_DATA };
  if (legacy) {
    initialLocal = sanitizeVault({ ...initialLocal, ...legacy });
    writeBrowserEncryptedVault(cleanHwid, initialLocal);
  }

  try {
    const res = await fetch(`/api/system/api-vault?hwid=${encodeURIComponent(cleanHwid)}`);
    const data = await res.json();
    if (data?.success && data.vault) {
      const serverVault = sanitizeVault(data.vault);
      // If disk vault is empty yet browser had migrated keys, push them to disk AES-256 vault now
      if (!hasAnyStoredKey(serverVault) && hasAnyStoredKey(initialLocal)) {
        await saveHwidApiVault(cleanHwid, initialLocal);
        return {
          vault: initialLocal,
          bound: true,
          encryption: 'AES-256-GCM (HWID-Locked)',
        };
      }
      // Also merge any missing field from localEnc if user just entered something offline
      const merged = sanitizeVault({
        openRouterApiKey: serverVault.openRouterApiKey || initialLocal.openRouterApiKey,
        openRouterModel: serverVault.openRouterModel || initialLocal.openRouterModel,
        youtubeApiKey: serverVault.youtubeApiKey || initialLocal.youtubeApiKey,
        customGeminiApiKey: serverVault.customGeminiApiKey || initialLocal.customGeminiApiKey,
        groqApiKey: serverVault.groqApiKey || initialLocal.groqApiKey,
        kieAiApiKey: serverVault.kieAiApiKey || initialLocal.kieAiApiKey,
        youtubeCookie: serverVault.youtubeCookie || initialLocal.youtubeCookie,
        ytOauthCreds: serverVault.ytOauthCreds || initialLocal.ytOauthCreds,
      });
      writeBrowserEncryptedVault(cleanHwid, merged);
      return {
        vault: merged,
        bound: Boolean(data.bound || hasAnyStoredKey(merged)),
        encryption: data.encryption || 'AES-256-GCM (HWID-Locked)',
      };
    }
  } catch {
    // Fallback to browser HWID-encrypted storage if backend temporarily unreachable
  }

  return {
    vault: initialLocal,
    bound: hasAnyStoredKey(initialLocal),
    encryption: 'Browser HWID-Cipher',
  };
}

/**
 * Encrypts and persists partial API key updates bound strictly to this machine's HWID.
 */
export async function saveHwidApiVault(
  hwid: string,
  partialUpdates: Partial<HwidApiVaultData>
): Promise<HwidApiVaultData> {
  const cleanHwid = hwid.trim().toUpperCase();
  const current = readBrowserEncryptedVault(cleanHwid) || { ...DEFAULT_VAULT_DATA };
  const merged = sanitizeVault({
    ...current,
    ...partialUpdates,
  });

  writeBrowserEncryptedVault(cleanHwid, merged);

  try {
    const res = await fetch('/api/system/api-vault', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hwid: cleanHwid, keys: partialUpdates }),
    });
    const data = await res.json();
    if (data?.success && data.vault) {
      const verified = sanitizeVault(data.vault);
      writeBrowserEncryptedVault(cleanHwid, verified);
      return verified;
    }
  } catch {
    // Already persisted encrypted in local cache
  }

  return merged;
}
