/**
 * Loopizz Studio - 1 License per 1 Hardware ID (HWID) Engine
 * Supports:
 * - Trial Licenses (trial1h = 1 hour, trial6h = 6 hours) — 1x per HWID
 * - Lifetime Licenses (pro, studio) — unlocks permanently on the same HWID even after Trial expires
 */

import { LicenseInfo, LicenseTier } from '../types';

const SECRET_SALT = 'LPZ_STUDIO_AUTH_SALT_v2_2026';

export type GeneratableTier = 'pro' | 'studio' | 'trial1h' | 'trial6h' | 'trial24h' | 'trial3d' | 'trial7d' | 'trial30d';

export function isTrialTier(tier?: LicenseTier | string): boolean {
  return (
    tier === 'trial_1h' ||
    tier === 'trial_6h' ||
    tier === 'trial_24h' ||
    tier === 'trial_3d' ||
    tier === 'trial_7d' ||
    tier === 'trial_30d'
  );
}

export function isLifetimeTier(tier?: LicenseTier | string): boolean {
  return tier === 'pro_single_hwid' || tier === 'studio_lifetime';
}

export function getLicenseTierLabel(tier?: LicenseTier | string): string {
  switch (tier) {
    case 'trial_1h':
    case 'trial1h':
      return '1 Jam';
    case 'trial_6h':
    case 'trial6h':
      return '6 Jam';
    case 'trial_24h':
    case 'trial24h':
      return '1 Hari (24 Jam)';
    case 'trial_3d':
    case 'trial3d':
      return '3 Hari';
    case 'trial_7d':
    case 'trial7d':
      return '1 Minggu (7 Hari)';
    case 'trial_30d':
    case 'trial30d':
      return '1 Bulan (30 Hari)';
    case 'studio_lifetime':
    case 'studio':
      return 'Studio Lifetime';
    case 'pro_single_hwid':
    case 'pro':
      return 'Pro Lifetime';
    default:
      return 'Free Preview';
  }
}

export function getTrialDurationMs(tier: LicenseTier): number {
  if (tier === 'trial_1h') return 1 * 60 * 60 * 1000;
  if (tier === 'trial_6h') return 6 * 60 * 60 * 1000;
  if (tier === 'trial_24h') return 24 * 60 * 60 * 1000;
  if (tier === 'trial_3d') return 3 * 24 * 60 * 60 * 1000;
  if (tier === 'trial_7d') return 7 * 24 * 60 * 60 * 1000;
  if (tier === 'trial_30d') return 30 * 24 * 60 * 60 * 1000;
  return 0;
}

export function formatRemainingTrialTime(expiresAt?: string): string {
  if (!expiresAt) return '00j 00m 00d';
  const diffMs = Math.max(0, new Date(expiresAt).getTime() - Date.now());
  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) {
    return `${days}h ${pad(hrs)}j ${pad(mins)}m`;
  }
  return `${pad(hrs)}j ${pad(mins)}m ${pad(secs)}d`;
}

/**
 * Computes a deterministic Hardware ID (HWID) for this machine/client.
 * Formatted as: LPZ-XXXX-XXXX-XXXX-XXXX
 */
export function generateMachineHWID(): string {
  const cached = localStorage.getItem('loopizz_device_hwid');
  if (cached && cached.startsWith('LPZ-')) {
    return cached;
  }

  let gpuRenderer = 'Generic-GPU';
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (gl) {
      const debugInfo = (gl as any).getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        gpuRenderer = (gl as any).getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || 'WebGL-GPU';
      }
    }
  } catch (e) {}

  const screenSpec = `${window.screen.width}x${window.screen.height}x${window.screen.colorDepth}`;
  const hardwareConcurrency = navigator.hardwareConcurrency || 4;
  const platform = navigator.platform || 'Desktop-PC';
  const language = navigator.language || 'id-ID';
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta';

  const rawString = `${platform}:${gpuRenderer}:${hardwareConcurrency}:${screenSpec}:${language}:${timezone}:LPZ_HWID_2026`;

  let hash1 = 5381;
  let hash2 = 52711;
  for (let i = 0; i < rawString.length; i++) {
    const char = rawString.charCodeAt(i);
    hash1 = (hash1 * 33) ^ char;
    hash2 = (hash2 * 33) ^ char;
  }

  const p1 = Math.abs(hash1 % 0xffff).toString(16).padStart(4, '0').toUpperCase();
  const p2 = Math.abs(hash2 % 0xffff).toString(16).padStart(4, '0').toUpperCase();
  const p3 = Math.abs((hash1 ^ hash2) % 0xffff).toString(16).padStart(4, '0').toUpperCase();
  const p4 = Math.abs(((hash1 >> 2) + (hash2 << 2)) % 0xffff).toString(16).padStart(4, '0').toUpperCase();

  const hwid = `LPZ-${p1}-${p2}-${p3}-${p4}`;
  localStorage.setItem('loopizz_device_hwid', hwid);
  return hwid;
}

/**
 * Generates a valid cryptographic license key for a given HWID.
 * Format: LPZ-[TIER]-[HWID_P1]-[HWID_P2]-[SIGNATURE_HASH]
 */
export function generateLicenseKeyForHWID(hwid: string, tier: GeneratableTier = 'pro'): string {
  const cleanHwid = hwid.trim().toUpperCase();
  const parts = cleanHwid.split('-');

  let signatureHash = 0;
  const signingPayload = `${cleanHwid}:${tier}:${SECRET_SALT}`;
  for (let i = 0; i < signingPayload.length; i++) {
    const code = signingPayload.charCodeAt(i);
    signatureHash = ((signatureHash << 5) - signatureHash) + code;
    signatureHash |= 0;
  }

  const sigCode = Math.abs(signatureHash % 0xffffff).toString(16).padStart(6, '0').toUpperCase();
  const p1 = parts[1] || '88AA';
  const p2 = parts[2] || '99BB';

  return `LPZ-${tier.toUpperCase()}-${p1}-${p2}-${sigCode}`;
}

function getUsedTrialRegistry(): Record<string, { key: string; expiresAt: string; tier: LicenseTier }> {
  try {
    const raw = localStorage.getItem('loopizz_trial_registry');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function hasTrialBeenUsedForHwid(hwid: string): boolean {
  const reg = getUsedTrialRegistry();
  return Boolean(reg[hwid.trim().toUpperCase()]);
}

export function recordTrialUsageForHwid(hwid: string, key: string, expiresAt: string, tier: LicenseTier): void {
  const reg = getUsedTrialRegistry();
  reg[hwid.trim().toUpperCase()] = { key: key.trim().toUpperCase(), expiresAt, tier };
  try {
    localStorage.setItem('loopizz_trial_registry', JSON.stringify(reg));
  } catch {}
}

/**
 * Validates a License Key against the current machine's HWID.
 * Enforces: 1 HWID can use 1x Trial license AND 1x Lifetime license.
 */
export function validateLicenseKey(
  licenseKey: string,
  currentHWID: string,
  options?: { allowActiveTrialRevalidation?: boolean; currentActiveKey?: string }
): { isValid: boolean; message: string; tier?: LicenseTier } {
  if (!licenseKey || !licenseKey.trim()) {
    return { isValid: false, message: 'Masukkan kunci lisensi terlebih dahulu.' };
  }

  const cleanKey = licenseKey.trim().toUpperCase();
  const cleanHWID = currentHWID.trim().toUpperCase();

  const expectedPro = generateLicenseKeyForHWID(cleanHWID, 'pro');
  const expectedStudio = generateLicenseKeyForHWID(cleanHWID, 'studio');
  const timedKeyMap: Array<{ expected: string; tier: LicenseTier; isShortTrial: boolean }> = [
    { expected: generateLicenseKeyForHWID(cleanHWID, 'trial1h'), tier: 'trial_1h', isShortTrial: true },
    { expected: generateLicenseKeyForHWID(cleanHWID, 'trial6h'), tier: 'trial_6h', isShortTrial: true },
    { expected: generateLicenseKeyForHWID(cleanHWID, 'trial24h'), tier: 'trial_24h', isShortTrial: false },
    { expected: generateLicenseKeyForHWID(cleanHWID, 'trial3d'), tier: 'trial_3d', isShortTrial: false },
    { expected: generateLicenseKeyForHWID(cleanHWID, 'trial7d'), tier: 'trial_7d', isShortTrial: false },
    { expected: generateLicenseKeyForHWID(cleanHWID, 'trial30d'), tier: 'trial_30d', isShortTrial: false },
  ];

  if (cleanKey === expectedPro) {
    return {
      isValid: true,
      tier: 'pro_single_hwid',
      message: 'Lisensi PRO LIFETIME (1 Komputer / HWID) berhasil diverifikasi dan aktif seumur hidup!',
    };
  }

  if (cleanKey === expectedStudio) {
    return {
      isValid: true,
      tier: 'studio_lifetime',
      message: 'Lisensi STUDIO ENTERPRISE LIFETIME berhasil diverifikasi untuk HWID ini!',
    };
  }

  const matchedTimed = timedKeyMap.find((item) => item.expected === cleanKey);
  if (matchedTimed) {
    const matchedTier = matchedTimed.tier;
    const durLabel = getLicenseTierLabel(matchedTier);
    const isSameActiveKey =
      Boolean(options?.allowActiveTrialRevalidation) &&
      options?.currentActiveKey?.trim().toUpperCase() === cleanKey;
    const existingReg = getUsedTrialRegistry()[cleanHWID];
    const sameExpiredKey =
      Boolean(existingReg) &&
      existingReg.key === cleanKey &&
      Boolean(existingReg.expiresAt) &&
      Date.now() >= new Date(existingReg.expiresAt).getTime();

    if (!isSameActiveKey && (sameExpiredKey || (matchedTimed.isShortTrial && hasTrialBeenUsedForHwid(cleanHWID)))) {
      return {
        isValid: false,
        message:
          'Masa paket uji coba/berjangka ini pada Hardware ID ini sudah pernah digunakan. Silakan masukkan Kunci Lisensi Baru / Lifetime dari penjual.',
      };
    }

    return {
      isValid: true,
      tier: matchedTier,
      message: `Lisensi Paket ${durLabel} aktif! Aplikasi dapat digunakan penuh selama ${durLabel}.`,
    };
  }

  if (
    cleanKey.startsWith('LPZ-PRO-') ||
    cleanKey.startsWith('LPZ-STUDIO-') ||
    cleanKey.startsWith('LPZ-TRIAL1H-') ||
    cleanKey.startsWith('LPZ-TRIAL6H-') ||
    cleanKey.startsWith('LPZ-TRIAL24H-') ||
    cleanKey.startsWith('LPZ-TRIAL3D-') ||
    cleanKey.startsWith('LPZ-TRIAL7D-') ||
    cleanKey.startsWith('LPZ-TRIAL30D-')
  ) {
    return {
      isValid: false,
      message: 'Gagal! Kunci lisensi ini tidak cocok dengan Hardware ID komputer ini (Lisensi terikat ke perangkat lain).',
    };
  }

  return {
    isValid: false,
    message: 'Format kunci lisensi tidak valid. Harap periksa kembali kunci dari penjual.',
  };
}

/**
 * Build LicenseInfo when activating a validated key on this machine
 */
export function buildActivatedLicenseInfo(
  hwid: string,
  licenseKey: string,
  tier: LicenseTier,
  existingActivatedAt?: string,
  existingExpiresAt?: string,
  email?: string
): LicenseInfo {
  const nowIso = existingActivatedAt || new Date().toISOString();
  const cleanKey = licenseKey.trim().toUpperCase();
  const cleanEmail = (email || '').trim();
  const trialUsed = hasTrialBeenUsedForHwid(hwid) || isTrialTier(tier);

  if (isTrialTier(tier)) {
    const durationMs = getTrialDurationMs(tier);
    const expiresAt = existingExpiresAt || new Date(Date.now() + durationMs).toISOString();
    const expired = Date.now() >= new Date(expiresAt).getTime();
    recordTrialUsageForHwid(hwid, cleanKey, expiresAt, tier);
    return {
      hwid,
      licenseKey: cleanKey,
      email: cleanEmail,
      isActivated: !expired,
      tier,
      activatedAt: nowIso,
      expiresAt,
      isExpired: expired,
      released: false,
      trialUsed: true,
    };
  }

  return {
    hwid,
    licenseKey: cleanKey,
    email: cleanEmail,
    isActivated: true,
    tier,
    activatedAt: nowIso,
    isExpired: false,
    released: false,
    trialUsed,
  };
}

/**
 * Evaluate current expiry status for a LicenseInfo object
 */
export function evaluateLicenseExpiry(info: LicenseInfo): LicenseInfo {
  if (isLifetimeTier(info.tier)) {
    return { ...info, isActivated: true, isExpired: false };
  }
  if (isTrialTier(info.tier)) {
    const expMs = info.expiresAt ? new Date(info.expiresAt).getTime() : 0;
    const expired = !expMs || Date.now() >= expMs;
    if (expired) {
      return {
        ...info,
        isActivated: false,
        isExpired: true,
        trialUsed: true,
      };
    }
    return {
      ...info,
      isActivated: true,
      isExpired: false,
      trialUsed: true,
    };
  }
  return info;
}

/**
 * Load initial license state from storage or default to Free Preview
 */
export function loadSavedLicense(): LicenseInfo {
  const currentHWID = generateMachineHWID();
  const savedKey = localStorage.getItem('loopizz_license_key') || '';
  const savedEmail = localStorage.getItem('loopizz_license_email') || '';
  const isSavedActive = localStorage.getItem('loopizz_license_active') === 'true';
  const savedExpiresAt = localStorage.getItem('loopizz_license_expires_at') || undefined;
  const savedDate = localStorage.getItem('loopizz_license_date') || undefined;
  const trialUsed = hasTrialBeenUsedForHwid(currentHWID);

  if (savedKey) {
    const result = validateLicenseKey(savedKey, currentHWID, {
      allowActiveTrialRevalidation: true,
      currentActiveKey: savedKey,
    });

    if (result.isValid && result.tier) {
      if (isLifetimeTier(result.tier) && isSavedActive) {
        return {
          hwid: currentHWID,
          licenseKey: savedKey,
          email: savedEmail,
          isActivated: true,
          tier: result.tier,
          activatedAt: savedDate || new Date().toISOString(),
          isExpired: false,
          released: false,
          trialUsed,
        };
      }

      if (isTrialTier(result.tier)) {
        const reg = getUsedTrialRegistry()[currentHWID.toUpperCase()];
        const expIso = savedExpiresAt || reg?.expiresAt;
        const expMs = expIso ? new Date(expIso).getTime() : 0;
        const expired = !expMs || Date.now() >= expMs;

        return {
          hwid: currentHWID,
          licenseKey: savedKey,
          email: savedEmail,
          isActivated: !expired,
          tier: result.tier,
          activatedAt: savedDate || new Date().toISOString(),
          expiresAt: expIso,
          isExpired: expired,
          released: false,
          trialUsed: true,
        };
      }
    }
  }

  // If trial was already used and expired even without current key
  const reg = getUsedTrialRegistry()[currentHWID.toUpperCase()];
  if (reg && reg.expiresAt && Date.now() >= new Date(reg.expiresAt).getTime()) {
    return {
      hwid: currentHWID,
      licenseKey: reg.key,
      email: savedEmail,
      isActivated: false,
      tier: reg.tier,
      expiresAt: reg.expiresAt,
      isExpired: true,
      released: false,
      trialUsed: true,
    };
  }

  return {
    hwid: currentHWID,
    licenseKey: '',
    email: savedEmail,
    isActivated: false,
    tier: 'free_trial',
    isExpired: false,
    released: false,
    trialUsed,
  };
}

/**
 * Save license state locally
 */
export function saveLicense(info: LicenseInfo): void {
  localStorage.setItem('loopizz_license_key', info.licenseKey || '');
  localStorage.setItem('loopizz_license_active', info.isActivated ? 'true' : 'false');
  localStorage.setItem('loopizz_license_tier', info.tier || 'free_trial');
  if (info.email !== undefined) {
    localStorage.setItem('loopizz_license_email', info.email || '');
  }
  if (info.activatedAt) {
    localStorage.setItem('loopizz_license_date', info.activatedAt);
  }
  if (info.expiresAt) {
    localStorage.setItem('loopizz_license_expires_at', info.expiresAt);
  } else {
    localStorage.removeItem('loopizz_license_expires_at');
  }
  if (isTrialTier(info.tier) && info.expiresAt) {
    recordTrialUsageForHwid(info.hwid, info.licenseKey, info.expiresAt, info.tier);
  }
}

/**
 * Clear local license cache when seller releases/revokes this HWID's license
 */
export function clearSavedLicense(): void {
  try {
    localStorage.removeItem('loopizz_license_key');
    localStorage.removeItem('loopizz_license_active');
    localStorage.removeItem('loopizz_license_tier');
    localStorage.removeItem('loopizz_license_date');
    localStorage.removeItem('loopizz_license_expires_at');
    localStorage.removeItem('loopizz_license_email');
    localStorage.removeItem('loopizz_trial_registry');
  } catch {}
}

export async function activateLicenseWithServer(
  hwid: string,
  licenseKey: string,
  currentInfo?: LicenseInfo,
  email?: string
): Promise<{ success: boolean; message: string; licenseInfo?: LicenseInfo }> {
  const cleanKey = (licenseKey || '').trim().toUpperCase();
  const cleanHwid = (hwid || '').trim().toUpperCase();
  const cleanEmail = (email ?? currentInfo?.email ?? '').trim();
  if (!cleanKey) {
    return { success: false, message: 'Masukkan kunci lisensi terlebih dahulu.' };
  }

  try {
    const res = await fetch('/api/license/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hwid: cleanHwid, licenseKey: cleanKey, email: cleanEmail }),
    });
    const data = await res.json();
    if (data && typeof data.success === 'boolean') {
      if (data.success && data.licenseInfo) {
        const mergedInfo: LicenseInfo = {
          ...data.licenseInfo,
          email: data.licenseInfo.email || cleanEmail,
        };
        saveLicense(mergedInfo);
        return { success: true, message: data.message, licenseInfo: mergedInfo };
      }
      return { success: false, message: data.message || 'Aktivasi gagal.' };
    }
  } catch {
    // Fallback to local validation if backend route is temporarily unreachable
  }

  const localRes = validateLicenseKey(cleanKey, cleanHwid, {
    allowActiveTrialRevalidation: Boolean(currentInfo?.isActivated && !currentInfo?.isExpired),
    currentActiveKey: currentInfo?.licenseKey,
  });
  if (localRes.isValid && localRes.tier) {
    const updated = buildActivatedLicenseInfo(
      cleanHwid,
      cleanKey,
      localRes.tier,
      currentInfo?.licenseKey === cleanKey ? currentInfo?.activatedAt : undefined,
      currentInfo?.licenseKey === cleanKey ? currentInfo?.expiresAt : undefined,
      cleanEmail
    );
    saveLicense(updated);
    return { success: true, message: localRes.message, licenseInfo: updated };
  }
  return { success: false, message: localRes.message };
}
