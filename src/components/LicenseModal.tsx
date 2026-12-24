import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Cpu,
  Copy,
  Check,
  X,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Mail,
} from 'lucide-react';
import { LicenseInfo } from '../types';
import {
  activateLicenseWithServer,
  isTrialTier,
  isLifetimeTier,
  formatRemainingTrialTime,
  getLicenseTierLabel,
} from '../utils/licenseManager';

interface LicenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  licenseInfo: LicenseInfo;
  onUpdateLicense: (info: LicenseInfo) => void;
}

export const LicenseModal: React.FC<LicenseModalProps> = ({
  isOpen,
  onClose,
  licenseInfo,
  onUpdateLicense,
}) => {
  const [inputEmail, setInputEmail] = useState(licenseInfo.email || '');
  const [inputKey, setInputKey] = useState(licenseInfo.licenseKey || '');
  const [activationResult, setActivationResult] = useState<{ success: boolean; message: string } | null>(null);
  const [isCopiedHWID, setIsCopiedHWID] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [remainingText, setRemainingText] = useState(() => formatRemainingTrialTime(licenseInfo.expiresAt));

  useEffect(() => {
    setInputKey(licenseInfo.licenseKey || '');
    setInputEmail(licenseInfo.email || '');
  }, [licenseInfo.licenseKey, licenseInfo.email, isOpen]);

  useEffect(() => {
    if (!isOpen || !isTrialTier(licenseInfo.tier) || !licenseInfo.expiresAt) return;
    setRemainingText(formatRemainingTrialTime(licenseInfo.expiresAt));
    const timer = setInterval(() => {
      setRemainingText(formatRemainingTrialTime(licenseInfo.expiresAt));
    }, 1000);
    return () => clearInterval(timer);
  }, [isOpen, licenseInfo.tier, licenseInfo.expiresAt]);

  if (!isOpen) return null;

  const isLifetime = isLifetimeTier(licenseInfo.tier) && licenseInfo.isActivated;
  const isTrialActive = isTrialTier(licenseInfo.tier) && licenseInfo.isActivated && !licenseInfo.isExpired;
  const isTrialExpired = Boolean(licenseInfo.isExpired);

  const trialDurationLabel = getLicenseTierLabel(licenseInfo.tier);

  const handleCopyHWID = () => {
    navigator.clipboard.writeText(licenseInfo.hwid);
    setIsCopiedHWID(true);
    setTimeout(() => setIsCopiedHWID(false), 2000);
  };

  const handleActivate = async () => {
    setIsSubmitting(true);
    try {
      const result = await activateLicenseWithServer(
        licenseInfo.hwid,
        inputKey,
        licenseInfo,
        inputEmail.trim()
      );
      if (result.success && result.licenseInfo) {
        onUpdateLicense(result.licenseInfo);
        setActivationResult({ success: true, message: result.message });
      } else {
        setActivationResult({ success: false, message: result.message });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="relative w-full max-w-lg bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-950/70">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white">Sistem Lisensi 1 Hardware ID (HWID)</h2>
                {isLifetime ? (
                  <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-full text-[10px] font-bold">
                    LIFETIME AKTIF
                  </span>
                ) : isTrialActive ? (
                  <span className="px-2 py-0.5 bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 rounded-full text-[10px] font-bold">
                    PAKET {trialDurationLabel.toUpperCase()}
                  </span>
                ) : isTrialExpired ? (
                  <span className="px-2 py-0.5 bg-red-500/20 text-red-300 border border-red-500/30 rounded-full text-[10px] font-bold">
                    PAKET HABIS
                  </span>
                ) : (
                  <span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-full text-[10px] font-bold">
                    BELUM AKTIVASI
                  </span>
                )}
              </div>
              <p className="text-xs text-neutral-400">
                Lisensi resmi terkunci unik ke Hardware ID komputer Anda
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

        {/* Content Body */}
        <div className="p-6 flex flex-col gap-4 text-xs">
          {/* HWID Card */}
          <div className="p-4 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-neutral-300 font-semibold">
                <Cpu className="w-4 h-4 text-cyan-400" />
                <span>Hardware ID (HWID) Komputer Ini:</span>
              </div>
              <span className="text-[10px] text-neutral-500 font-mono">Real Machine Fingerprint</span>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex-1 px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg font-mono text-amber-300 font-bold text-sm tracking-wider select-all">
                {licenseInfo.hwid}
              </div>
              <button
                onClick={handleCopyHWID}
                className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg border border-neutral-700 transition-colors font-medium shrink-0"
              >
                {isCopiedHWID ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span className="text-emerald-300 font-semibold">Tersalin!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Salin HWID</span>
                  </>
                )}
              </button>
            </div>

            <p className="text-[11px] text-neutral-400 leading-relaxed">
              Salin <strong>Hardware ID</strong> di atas dan kirimkan kepada admin/penjual resmi Loopizz Pro untuk mendapatkan Kunci Lisensi <strong>1 Jam / 6 Jam / 1 Hari (24 Jam) / Lifetime</strong> yang valid untuk komputer ini.
            </p>
          </div>

          {/* Buyer Email & License Input */}
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-col gap-1">
              <label className="font-semibold text-neutral-200 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-cyan-400" />
                <span>Email Pembeli:</span>
              </label>
              <input
                type="email"
                value={inputEmail}
                onChange={(e) => setInputEmail(e.target.value)}
                placeholder="emailanda@gmail.com"
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-700 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex flex-col gap-1">
              <span className="font-semibold text-neutral-200">Masukkan Kunci Lisensi Resmi:</span>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={inputKey}
                  onChange={(e) => setInputKey(e.target.value.toUpperCase())}
                  placeholder="LPZ-TRIAL24H-XXXX-XXXX-XXXXXX atau LPZ-PRO-..."
                  className="flex-1 px-3 py-2.5 bg-neutral-950 border border-neutral-700 rounded-xl font-mono text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-500"
                />
                <button
                  onClick={handleActivate}
                  disabled={isSubmitting}
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-neutral-950 font-bold rounded-xl transition-colors shadow-sm shrink-0"
                >
                  {isSubmitting ? 'Memeriksa...' : 'Aktivasi Sekarang'}
                </button>
              </div>
            </div>
          </div>

          {/* Activation Result Notification */}
          {activationResult && (
            <div
              className={`p-3 rounded-xl border flex items-start gap-2.5 ${
                activationResult.success
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-red-500/10 border-red-500/30 text-red-300'
              }`}
            >
              {activationResult.success ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
              )}
              <span className="text-xs leading-relaxed">{activationResult.message}</span>
            </div>
          )}

          {/* Status Box */}
          <div className="p-3.5 bg-neutral-950/60 border border-neutral-800 rounded-xl flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <span className="text-[11px] text-neutral-400">Status Lisensi Perangkat:</span>
              <span className="text-xs font-bold text-white">
                {isLifetime
                  ? licenseInfo.tier === 'studio_lifetime'
                    ? 'Aktif Penuh (Loopizz Studio Lifetime)'
                    : 'Aktif Penuh (Loopizz Pro Lifetime)'
                  : isTrialActive
                  ? `Paket ${trialDurationLabel} Sedang Berjalan`
                  : isTrialExpired
                  ? 'Masa Aktif Paket Berakhir (Terkunci)'
                  : 'Belum Teraktivasi'}
              </span>
              {licenseInfo.email && (
                <span className="text-[10px] text-neutral-400 mt-0.5">
                  Terdaftar: {licenseInfo.email}
                </span>
              )}
            </div>

            {isLifetime ? (
              <span className="text-[11px] text-emerald-400 font-mono flex items-center gap-1 font-semibold">
                <Check className="w-3.5 h-3.5" /> Permanen (Lifetime)
              </span>
            ) : isTrialActive ? (
              <span className="text-[11px] text-cyan-300 font-mono flex items-center gap-1.5 font-semibold">
                <Clock className="w-3.5 h-3.5 text-cyan-400" /> Sisa: {remainingText}
              </span>
            ) : isTrialExpired ? (
              <span className="text-[11px] text-red-400 font-mono font-semibold">
                Butuh Lisensi Baru / Lifetime
              </span>
            ) : null}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-neutral-800 bg-neutral-950/70 text-xs">
          <span className="text-[11px] text-neutral-500">
            1 HWID &bull; Uji Coba / 1 Hari / Lifetime &bull; Loopizz Pro
          </span>

          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-white font-medium text-xs rounded-lg transition-colors"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};

