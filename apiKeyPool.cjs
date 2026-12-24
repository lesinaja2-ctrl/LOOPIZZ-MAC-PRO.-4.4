/**
 * Loopizz Pro - Multi-API-Key Pool & Automatic Quota Rotation Engine
 *
 * Supports multiple API keys per provider (newline, comma, or semicolon separated)
 * with automatic failover & rotation whenever a key runs out of quota, credits,
 * hits rate limits, or fails authentication.
 */

const activeSlotByProvider = new Map();
const MAX_KEYS_PER_PROVIDER = 50;

function parseKeyPool(rawInput) {
  if (!rawInput) return [];
  const items = Array.isArray(rawInput)
    ? rawInput
    : String(rawInput).split(/[\r\n,;]+/);
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const clean = String(item || '').trim();
    if (!clean || clean.length < 6) continue;
    if (seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= MAX_KEYS_PER_PROVIDER) break;
  }
  return out;
}

function mergeKeyPools(...rawSources) {
  const seen = new Set();
  const out = [];
  for (const src of rawSources) {
    for (const key of parseKeyPool(src)) {
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(key);
      if (out.length >= MAX_KEYS_PER_PROVIDER) break;
    }
  }
  return out;
}

function maskKey(key) {
  const s = String(key || '').trim();
  if (!s) return '***';
  if (s.length <= 10) return `${s.slice(0, 3)}••••`;
  return `${s.slice(0, 6)}••••${s.slice(-4)}`;
}

function isQuotaOrAuthFailure(status, message) {
  const code = Number(status) || 0;
  if (code === 401 || code === 402 || code === 403 || code === 429) {
    return true;
  }
  const msg = String(message || '').toLowerCase();
  if (!msg) return false;
  return (
    msg.includes('quota') ||
    msg.includes('rate limit') ||
    msg.includes('ratelimit') ||
    msg.includes('too many requests') ||
    msg.includes('insufficient') ||
    msg.includes('credit') ||
    msg.includes('balance') ||
    msg.includes('exceeded') ||
    msg.includes('daily limit') ||
    msg.includes('payment required') ||
    msg.includes('unauthorized') ||
    msg.includes('invalid api key') ||
    msg.includes('api key not valid') ||
    msg.includes('invalid_api_key') ||
    msg.includes('expired') ||
    msg.includes('forbidden') ||
    msg.includes('billing') ||
    msg.includes('limit reached')
  );
}

/**
 * Executes an async operation across all keys in a provider pool, starting from
 * the last known healthy slot and automatically rotating on quota/credit/auth errors.
 *
 * executor(apiKey, slotIndex, totalKeys) should return:
 *   { ok: true, result: any }
 *   or { ok: false, rotate?: boolean, status?: number, error?: string, result?: any }
 */
async function runWithKeyRotation(provider, rawKeyInput, executor) {
  const keys = parseKeyPool(rawKeyInput);
  if (keys.length === 0) {
    return {
      ok: false,
      triedCount: 0,
      totalKeys: 0,
      error: 'API Key belum diisi.',
    };
  }

  const startIdx = (activeSlotByProvider.get(provider) || 0) % keys.length;
  let lastError = '';
  let lastResult = null;
  let triedCount = 0;

  for (let offset = 0; offset < keys.length; offset++) {
    const idx = (startIdx + offset) % keys.length;
    const apiKey = keys[idx];
    triedCount += 1;

    try {
      const outcome = await executor(apiKey, idx, keys.length);
      if (outcome && outcome.ok) {
        activeSlotByProvider.set(provider, idx);
        return {
          ok: true,
          result: outcome.result,
          usedSlot: idx + 1,
          totalKeys: keys.length,
          usedKey: apiKey,
        };
      }

      const errMsg = String(outcome?.error || 'Permintaan API gagal.');
      lastError = errMsg;
      lastResult = outcome?.result || null;

      const shouldRotate =
        outcome?.rotate === true ||
        isQuotaOrAuthFailure(outcome?.status, errMsg);

      if (shouldRotate && offset + 1 < keys.length) {
        const nextIdx = (idx + 1) % keys.length;
        activeSlotByProvider.set(provider, nextIdx);
        continue;
      }

      if (!shouldRotate) {
        // Non-quota validation/business error (e.g., bad prompt/params): do not burn other keys
        return {
          ok: false,
          triedCount,
          totalKeys: keys.length,
          usedSlot: idx + 1,
          error: errMsg,
          result: lastResult,
        };
      }
    } catch (err) {
      const errMsg = err?.message || 'Koneksi ke server API gagal.';
      lastError = errMsg;
      const shouldRotate = isQuotaOrAuthFailure(err?.status, errMsg);
      if (shouldRotate && offset + 1 < keys.length) {
        const nextIdx = (idx + 1) % keys.length;
        activeSlotByProvider.set(provider, nextIdx);
        continue;
      }
      if (!shouldRotate) {
        return {
          ok: false,
          triedCount,
          totalKeys: keys.length,
          usedSlot: idx + 1,
          error: errMsg,
        };
      }
    }
  }

  return {
    ok: false,
    triedCount,
    totalKeys: keys.length,
    error:
      keys.length > 1
        ? `Semua ${keys.length} API Key telah dicoba (kuota habis / tidak valid). Error terakhir: ${lastError}`
        : lastError || 'API Key gagal digunakan.',
    result: lastResult,
  };
}

/**
 * Checks every API key in a pool in bounded parallel batches (max 5 concurrent)
 * and returns a structured summary + per-slot breakdown.
 */
async function checkApiKeyPool(providerLabel, rawKeyInput, singleChecker) {
  const keys = parseKeyPool(rawKeyInput);
  if (keys.length === 0) {
    return {
      success: true,
      active: false,
      totalKeys: 0,
      activeCount: 0,
      details: [],
      message: `${providerLabel} API Key masih kosong.`,
    };
  }

  const details = [];
  const batchSize = 5;
  for (let i = 0; i < keys.length; i += batchSize) {
    const batch = keys.slice(i, i + batchSize);
    const batchRes = await Promise.all(
      batch.map(async (key, bIdx) => {
        const slot = i + bIdx + 1;
        try {
          const r = await singleChecker(key, slot);
          return {
            slot,
            masked: maskKey(key),
            active: Boolean(r?.active),
            message: String(r?.message || (r?.active ? 'Aktif' : 'Tidak aktif')),
            ...(typeof r?.credits === 'number' ? { credits: r.credits } : {}),
          };
        } catch (err) {
          return {
            slot,
            masked: maskKey(key),
            active: false,
            message: err?.message || 'Gagal menghubungi server API.',
          };
        }
      })
    );
    details.push(...batchRes);
  }

  const activeItems = details.filter((d) => d.active);
  const activeCount = activeItems.length;
  const hasCredits = details.some((d) => typeof d.credits === 'number');
  const totalCredits = hasCredits
    ? details.reduce((sum, d) => sum + (d.active && typeof d.credits === 'number' ? d.credits : 0), 0)
    : undefined;

  let message = '';
  if (keys.length === 1) {
    message = details[0].message;
  } else if (activeCount > 0) {
    const creditPart = typeof totalCredits === 'number' ? ` · Total sisa kredit: ${totalCredits}` : '';
    message = `${activeCount}/${keys.length} ${providerLabel} API Key AKTIF (Rotasi Otomatis Siap)${creditPart}`;
  } else {
    message = `0/${keys.length} ${providerLabel} API Key aktif. (${details[0]?.message || 'Semua key tidak valid / kuota habis'})`;
  }

  return {
    success: true,
    active: activeCount > 0,
    totalKeys: keys.length,
    activeCount,
    ...(typeof totalCredits === 'number' ? { credits: totalCredits } : {}),
    details,
    message,
  };
}

function resetProviderRotationForTest(provider) {
  if (provider) activeSlotByProvider.delete(provider);
  else activeSlotByProvider.clear();
}

module.exports = {
  parseKeyPool,
  mergeKeyPools,
  maskKey,
  isQuotaOrAuthFailure,
  runWithKeyRotation,
  checkApiKeyPool,
  resetProviderRotationForTest,
};
