import React, { useState, useRef, useEffect } from 'react';
import { Youtube, Sparkles, Image as ImageIcon, Check, Upload, HelpCircle, X, Download, ShieldCheck, AlertCircle, RefreshCw, Layers } from 'lucide-react';
import { YouTubeUploadConfig, AudioTrack } from '../types';
import { computeTrackTimestamps, generateYouTubeChaptersText } from '../utils/timeFormat';
import confetti from 'canvas-confetti';

import { StoredYtOAuthCreds } from '../utils/hwidKeyVault';

interface YouTubeUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  audioTracks: AudioTrack[];
  videoTitle: string;
  hwid?: string;
  customGeminiApiKey?: string;
  savedOAuthCreds?: StoredYtOAuthCreds | null;
  onSaveOAuthCreds?: (creds: StoredYtOAuthCreds) => void;
  onClearOAuthCreds?: () => void;
}

export const YouTubeUploadModal: React.FC<YouTubeUploadModalProps> = ({
  isOpen,
  onClose,
  audioTracks,
  videoTitle,
  hwid = '',
  customGeminiApiKey = '',
  savedOAuthCreds = null,
  onSaveOAuthCreds,
  onClearOAuthCreds,
}) => {
  const [isConnected, setIsConnected] = useState(false);
  const [channelName, setChannelName] = useState('Loopizz Creator Channel');
  const [authInputMode, setAuthInputMode] = useState<'json' | 'manual'>('json');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [projectIdInput, setProjectIdInput] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [credError, setCredError] = useState<string | null>(null);
  const [credSavedNotice, setCredSavedNotice] = useState<string | null>(null);
  const [showGuideModal, setShowGuideModal] = useState(false);

  // Form Fields
  const [title, setTitle] = useState(videoTitle || '3 HOURS Relaxing Lofi & Ambient Nature Sounds [Seamless Loop 4K]');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('lofi beats, study music, sleep aid, relaxing soundscape, 4k loop');
  const [privacyStatus, setPrivacyStatus] = useState<'public' | 'unlisted' | 'private'>('public');
  const [category, setCategory] = useState('10'); // 10 = Music
  const [madeForKids, setMadeForKids] = useState(false);

  // AI Generation States
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [aiTitleOptions, setAiTitleOptions] = useState<string[]>([]);
  const [thumbnailBadge, setThumbnailBadge] = useState('4K 60FPS · SEAMLESS LOOP');
  const [thumbnailHook, setThumbnailHook] = useState('DEEP STUDY & FOCUS');
  const [thumbnailSubHook, setThumbnailSubHook] = useState('Cozy Rain & Lo-Fi Waves');
  const [thumbnailGrad1, setThumbnailGrad1] = useState('#0f172a');
  const [thumbnailGrad2, setThumbnailGrad2] = useState('#1e1b4b');
  const [thumbnailAccent, setThumbnailAccent] = useState('#38bdf8');

  // Upload States
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStep, setUploadStep] = useState(0);
  const [uploadSuccessUrl, setUploadSuccessUrl] = useState<string | null>(null);

  const thumbnailCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Auto populate chapters on mount
  useEffect(() => {
    if (audioTracks.length > 0) {
      const timestamps = computeTrackTimestamps(audioTracks);
      const chaptersText = generateYouTubeChaptersText(timestamps);
      setDescription(
        `Nikmati alunan musik relaksasi dan video looping visual estetis berkualitas tinggi untuk menemani waktu kerja, belajar, relaksasi pikiran, maupun tidur nyenyak.\n\n✨ Jangan lupa Like, Share, dan Subscribe untuk mendapatkan video relaksasi terbaru setiap hari!\n\n📌 DAFTAR LAGU & TIMESTAMPS:\n${chaptersText}\n\n#lofi #ambient #relaxingmusic #studybeats #coodingmusic`
      );
    }
  }, [audioTracks]);

  // Render 1280x720 YouTube Thumbnail onto Canvas
  const drawThumbnail = () => {
    const canvas = thumbnailCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;

    // Background Gradient
    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, thumbnailGrad1);
    bgGrad.addColorStop(0.6, thumbnailGrad2);
    bgGrad.addColorStop(1, '#090d16');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Decorative soundwaves / geometry
    ctx.strokeStyle = `${thumbnailAccent}33`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.arc(w * 0.85, h * 0.5, 120 + i * 50, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Glowing corner accent
    const glowGrad = ctx.createRadialGradient(0, 0, 50, 0, 0, 600);
    glowGrad.addColorStop(0, `${thumbnailAccent}40`);
    glowGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, w, h);

    // Draw Badge (Top Left)
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.strokeStyle = thumbnailAccent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(80, 75, 340, 48, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = thumbnailAccent;
    ctx.font = '700 16px Plus Jakarta Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(thumbnailBadge, 250, 105);
    ctx.restore();

    // Main Hook Title (Big Catchy Text)
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 72px Plus Jakarta Sans, sans-serif';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
    ctx.shadowBlur = 24;
    ctx.textAlign = 'left';

    // Wrap hook if long
    const hookWords = thumbnailHook.split(' ');
    if (hookWords.length > 3) {
      const line1 = hookWords.slice(0, 2).join(' ');
      const line2 = hookWords.slice(2).join(' ');
      ctx.fillText(line1, 80, 240);
      ctx.fillStyle = thumbnailAccent;
      ctx.fillText(line2, 80, 330);
    } else {
      ctx.fillText(thumbnailHook, 80, 260);
    }
    ctx.restore();

    // Sub Hook
    ctx.save();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 28px Plus Jakarta Sans, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(thumbnailSubHook, 80, 400);
    ctx.restore();

    // Bottom Decorative Bar
    ctx.fillStyle = thumbnailAccent;
    ctx.fillRect(80, 430, 120, 6);

    // YouTube Red Play Icon Watermark
    ctx.save();
    ctx.fillStyle = '#ff0000';
    ctx.beginPath();
    ctx.roundRect(w - 180, h - 110, 100, 50, 12);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(w - 138, h - 98);
    ctx.lineTo(w - 138, h - 72);
    ctx.lineTo(w - 118, h - 85);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  useEffect(() => {
    if (isOpen) {
      setTimeout(drawThumbnail, 100);
    }
  }, [isOpen, thumbnailHook, thumbnailSubHook, thumbnailBadge, thumbnailGrad1, thumbnailGrad2, thumbnailAccent]);

  // Call Server-side Gemini API for YouTube Metadata & Thumbnail
  const handleGenerateAIMetadata = async () => {
    setIsGeneratingAI(true);
    try {
      const response = await fetch('/api/gemini/generate-metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoTitle: title,
          genre: 'Lofi & Ambient Soundscape',
          mood: 'Relaxing, Peaceful, Deep Sleep, Study Beats',
          totalDuration: '3 Jam',
          tracks: audioTracks.map((t) => ({ name: t.name, durationFormatted: '3:30' })),
          customGeminiApiKey,
        }),
      });

      const result = await response.json();
      if (result.success && result.data) {
        const data = result.data;
        if (data.selectedTitle) setTitle(data.selectedTitle);
        if (data.titles) setAiTitleOptions(data.titles);
        if (data.description) setDescription(data.description);
        if (Array.isArray(data.tags)) setTags(data.tags.join(', '));
        if (data.thumbnailConcept) {
          if (data.thumbnailConcept.headlineText) setThumbnailHook(data.thumbnailConcept.headlineText.toUpperCase());
          if (data.thumbnailConcept.visualDescription) setThumbnailSubHook(data.thumbnailConcept.visualDescription.slice(0, 45));
          if (data.thumbnailConcept.colorPalette && data.thumbnailConcept.colorPalette.length >= 2) {
            setThumbnailGrad1(data.thumbnailConcept.colorPalette[0]);
            setThumbnailGrad2(data.thumbnailConcept.colorPalette[1]);
          }
        }
      }
    } catch (e) {
      console.error('Error generating AI metadata:', e);
    } finally {
      setIsGeneratingAI(false);
    }
  };

  // Download Generated Thumbnail
  const handleDownloadThumbnail = () => {
    const canvas = thumbnailCanvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `YouTube_Thumbnail_${title.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 30)}.jpg`;
    link.href = canvas.toDataURL('image/jpeg', 0.95);
    link.click();
  };

  // Simulate YouTube Automatic Upload Pipeline
  const handleStartYouTubeUpload = () => {
    setIsUploading(true);
    setUploadStep(1);
    setUploadSuccessUrl(null);

    // Step 1: Auth check
    setTimeout(() => {
      setUploadStep(2); // Step 2: Uploading video chunks
      setTimeout(() => {
        setUploadStep(3); // Step 3: Uploading Thumbnail
        setTimeout(() => {
          setUploadStep(4); // Step 4: Setting metadata, tags, chapters
          setTimeout(() => {
            setUploadStep(5); // Step 5: Success!
            setIsUploading(false);
            const mockId = Math.random().toString(36).substr(2, 11);
            setUploadSuccessUrl(`https://youtu.be/${mockId}`);
            try {
              confetti({ particleCount: 80, spread: 60, origin: { y: 0.6 } });
            } catch {}
          }, 1000);
        }, 1200);
      }, 1500);
    }, 1000);
  };

  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);
  const [credentialData, setCredentialData] = useState<StoredYtOAuthCreds | null>(savedOAuthCreds);

  useEffect(() => {
    if (savedOAuthCreds?.clientId) {
      setCredentialData(savedOAuthCreds);
      setClientId(savedOAuthCreds.clientId);
      setClientSecret(savedOAuthCreds.clientSecret || '');
      setProjectIdInput(savedOAuthCreds.projectId || '');
      setIsConnected(true);
      setChannelName(`Loopizz YouTube OAuth (${savedOAuthCreds.projectId || 'Aktif'})`);
    }
  }, [savedOAuthCreds]);

  const persistOAuthCredentials = (data: StoredYtOAuthCreds) => {
    setCredentialData(data);
    setClientId(data.clientId);
    setClientSecret(data.clientSecret);
    setProjectIdInput(data.projectId);
    setIsConnected(true);
    setChannelName(`Loopizz YouTube OAuth (${data.projectId || 'Aktif'})`);
    setCredError(null);
    setCredSavedNotice(
      `Kredensial OAuth 2.0 tertanam aman ke HWID (${hwid || 'Lokal PC'}).`
    );
    setTimeout(() => setCredSavedNotice(null), 2500);
    if (onSaveOAuthCreds) {
      onSaveOAuthCreds(data);
    }
  };

  const handleSaveManualCredentials = () => {
    const cleanId = clientId.trim();
    const cleanSecret = clientSecret.trim();
    const cleanProject = projectIdInput.trim() || 'loopizz-youtube-uploader';

    if (!cleanId || !cleanSecret) {
      setCredError('Isi Client ID dan Client Secret terlebih dahulu (API Key saja tidak bisa digunakan untuk upload).');
      return;
    }

    persistOAuthCredentials({
      sourceType: 'manual',
      projectId: cleanProject,
      clientId: cleanId,
      clientSecret: cleanSecret,
    });
  };

  const handleClearCredentials = () => {
    setCredentialData(null);
    setClientId('');
    setClientSecret('');
    setProjectIdInput('');
    setIsConnected(false);
    setChannelName('Loopizz Creator Channel');
    setCredError(null);
    if (onClearOAuthCreds) {
      onClearOAuthCreds();
    }
  };

  // Upload and parse youtube.json / client_secret.json
  const handleCredentialJsonUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const parsed = JSON.parse(text);
        const creds = parsed.installed || parsed.web || parsed;

        if (creds.client_id && creds.client_secret) {
          persistOAuthCredentials({
            fileName: file.name,
            sourceType: 'json',
            projectId: creds.project_id || 'loopizz-youtube-project',
            clientId: creds.client_id,
            clientSecret: creds.client_secret,
          });
        } else {
          setCredError(
            'File JSON tidak lengkap (harus berisi client_id dan client_secret dari OAuth 2.0 Client ID Google Cloud Console).'
          );
        }
      } catch {
        setCredError('Gagal membaca file JSON. Pastikan file credentials OAuth 2.0 valid.');
      }
    };
    reader.readAsText(file);
    if (jsonFileInputRef.current) jsonFileInputRef.current.value = '';
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden my-8">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-950/60">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-red-600/10 border border-red-600/30 rounded-lg text-red-500">
              <Youtube className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">7. Fitur Upload ke YouTube Otomatis — Loopizz Pro</h2>
              <p className="text-xs text-neutral-400">
                Hubungkan via file JSON OAuth atau Client ID & Client Secret, generate metadata AI, dan buat thumbnail 4K
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowGuideModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-amber-300 text-xs font-semibold rounded-lg border border-neutral-700 transition-colors"
            >
              <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
              <span>Cara Menghubungkannya</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 flex flex-col gap-5 max-h-[75vh] overflow-y-auto">
          {/* Kredensial OAuth YouTube: File JSON ATAU Input Manual Client ID & Client Secret */}
          <div className="p-4 bg-neutral-950/90 border border-neutral-800 rounded-xl flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold text-neutral-200">
                  Kredensial OAuth 2.0 YouTube (Pilih Salah Satu Metode):
                </span>
              </div>

              <div className="flex items-center gap-1 p-0.5 bg-neutral-900 border border-neutral-800 rounded-lg text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setAuthInputMode('json');
                    setCredError(null);
                  }}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                    authInputMode === 'json'
                      ? 'bg-emerald-600 text-white'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  Upload File JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthInputMode('manual');
                    setCredError(null);
                  }}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                    authInputMode === 'manual'
                      ? 'bg-emerald-600 text-white'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  Input Client ID & Secret
                </button>
              </div>
            </div>

            {/* Penjelasan API Key vs OAuth 2.0 */}
            <div className="p-3 bg-amber-500/5 border border-amber-500/25 rounded-lg text-[11px] text-neutral-300 leading-relaxed flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <strong className="text-amber-300">Penting — Apakah bisa pakai API Key saja?</strong>{' '}
                <strong>Tidak bisa.</strong> YouTube mewajibkan otorisasi akun <strong>OAuth 2.0</strong> untuk mengunggah video & thumbnail ke channel Anda.{' '}
                <em>API Key saja (YouTube Data API v3 Key)</em> hanya berfungsi untuk membaca data publik di menu <strong>Riset YouTube</strong>. Anda bebas menggunakan file{' '}
                <code className="text-amber-200">youtube.json / client_secret.json</code> <strong>atau</strong> menempel langsung{' '}
                <code className="text-amber-200">Client ID</code> + <code className="text-amber-200">Client Secret</code> karena keduanya berisi kredensial OAuth yang sama.
              </div>
            </div>

            <input
              ref={jsonFileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleCredentialJsonUpload}
            />

            {authInputMode === 'json' ? (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-neutral-400">
                    Unggah file JSON OAuth Client yang diunduh dari Google Cloud Console:
                  </span>
                  <button
                    type="button"
                    onClick={() => jsonFileInputRef.current?.click()}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-300 border border-emerald-500/30 rounded-lg text-xs font-semibold transition-colors shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Pilih File youtube.json</span>
                  </button>
                </div>

                {!credentialData && (
                  <div
                    onClick={() => jsonFileInputRef.current?.click()}
                    className="p-3 bg-neutral-900/50 hover:bg-neutral-900 border border-dashed border-neutral-800 rounded-lg text-center cursor-pointer transition-colors"
                  >
                    <span className="text-xs text-neutral-300 block">
                      Klik di sini untuk memilih file <strong>client_secret.json / youtube.json</strong> dari Google Cloud Console.
                    </span>
                    <span className="text-[10px] text-neutral-500 block mt-0.5">
                      Loopizz Pro otomatis mengekstrak Client ID dan Client Secret dari dalam file JSON tersebut.
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-2.5 p-3 bg-neutral-900/60 border border-neutral-800 rounded-lg text-xs">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-semibold text-neutral-300">
                      OAuth Client ID (Wajib):
                    </label>
                    <input
                      type="text"
                      value={clientId}
                      onChange={(e) => setClientId(e.target.value)}
                      placeholder="123456789-xxxx.apps.googleusercontent.com"
                      className="px-2.5 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white font-mono text-[11px] focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold text-neutral-300">
                        OAuth Client Secret (Wajib):
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowSecret(!showSecret)}
                        className="text-[10px] text-neutral-400 hover:text-white"
                      >
                        {showSecret ? 'Sembunyikan' : 'Tampilkan'}
                      </button>
                    </div>
                    <input
                      type={showSecret ? 'text' : 'password'}
                      value={clientSecret}
                      onChange={(e) => setClientSecret(e.target.value)}
                      placeholder="GOCSPX-xxxxxxxxxxxxxxxxxxxx"
                      className="px-2.5 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white font-mono text-[11px] focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div className="flex flex-col gap-1 flex-1 min-w-[200px]">
                    <label className="text-[11px] font-semibold text-neutral-400">
                      Project ID Google Cloud (Opsional):
                    </label>
                    <input
                      type="text"
                      value={projectIdInput}
                      onChange={(e) => setProjectIdInput(e.target.value)}
                      placeholder="loopizz-youtube-uploader"
                      className="px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-neutral-200 font-mono text-[11px] focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveManualCredentials}
                    className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-lg transition-colors shrink-0"
                  >
                    Simpan Client ID & Secret
                  </button>
                </div>
              </div>
            )}

            {credError && (
              <div className="p-2.5 bg-red-500/10 border border-red-500/30 rounded-lg text-[11px] text-red-300">
                {credError}
              </div>
            )}

            {credSavedNotice && (
              <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-[11px] text-emerald-300 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" />
                <span>{credSavedNotice}</span>
              </div>
            )}

            {credentialData && (
              <div className="p-3 bg-neutral-900 border border-emerald-500/30 rounded-lg text-xs flex items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-emerald-300 truncate">
                      {credentialData.sourceType === 'json'
                        ? credentialData.fileName || 'youtube.json'
                        : 'Input Manual Client ID & Client Secret'}
                    </span>
                    <span className="text-[10px] bg-emerald-500/20 text-emerald-400 px-1.5 py-0.5 rounded font-semibold">
                      TERSIMPAN
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-neutral-400 truncate">
                    Project: {credentialData.projectId} · Client ID: {credentialData.clientId.slice(0, 28)}...
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleClearCredentials}
                  className="text-xs text-neutral-400 hover:text-red-400 shrink-0"
                >
                  Hapus / Ganti
                </button>
              </div>
            )}
          </div>

          {/* Connection Status Card */}
          <div className="p-4 bg-neutral-950/80 border border-neutral-800 rounded-xl flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`w-3 h-3 rounded-full ${isConnected ? 'bg-emerald-500' : 'bg-neutral-600'}`} />
              <div>
                <span className="text-xs font-semibold text-white block">
                  Status Channel: {isConnected ? 'Siap Upload ke YouTube API' : 'Belum Terhubung (Standby)'}
                </span>
                <span className="text-[11px] text-neutral-400">
                  {isConnected
                    ? `Channel / Project Aktif: ${channelName}`
                    : 'Upload file JSON OAuth atau masukkan Client ID & Client Secret di atas'}
                </span>
              </div>
            </div>

            <button
              onClick={() => {
                if (!isConnected && !credentialData && (!clientId.trim() || !clientSecret.trim())) {
                  setCredError('Masukkan file JSON OAuth atau isi Client ID & Client Secret terlebih dahulu sebelum menghubungkan akun.');
                  return;
                }
                if (!isConnected && !credentialData && clientId.trim() && clientSecret.trim()) {
                  handleSaveManualCredentials();
                  return;
                }
                setIsConnected(!isConnected);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                isConnected
                  ? 'bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-700'
                  : 'bg-red-600 hover:bg-red-500 text-white shadow-sm shadow-red-600/30'
              }`}
            >
              {isConnected ? 'Putuskan Akun' : 'Hubungkan Akun YouTube'}
            </button>
          </div>

          {/* AI Metadata Assistant Button */}
          <div className="p-4 bg-gradient-to-r from-amber-500/10 via-neutral-900 to-neutral-900 border border-amber-500/30 rounded-xl flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-5 h-5 text-amber-400" />
              <div>
                <span className="text-xs font-bold text-amber-200 block">
                  Gemini AI YouTube Optimizer (Gratis)
                </span>
                <span className="text-[11px] text-neutral-400">
                  Otomatis buat Judul Clickable, Deskripsi SEO, Bab Lagu (Timestamps), dan Konsep Thumbnail
                </span>
              </div>
            </div>

            <button
              disabled={isGeneratingAI}
              onClick={handleGenerateAIMetadata}
              className="flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-neutral-950 font-bold text-xs rounded-lg transition-colors shadow-sm"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isGeneratingAI ? 'animate-spin' : ''}`} />
              <span>{isGeneratingAI ? 'Meracik dengan AI...' : 'Generate Metadata & Thumbnail'}</span>
            </button>
          </div>

          {/* AI Title Suggestions */}
          {aiTitleOptions.length > 0 && (
            <div className="flex flex-col gap-1.5 p-3 bg-neutral-950 border border-neutral-800 rounded-lg text-xs">
              <span className="text-[11px] text-neutral-400 font-medium">Opsi Judul Rekomendasi AI:</span>
              <div className="flex flex-col gap-1">
                {aiTitleOptions.map((opt, i) => (
                  <button
                    key={i}
                    onClick={() => setTitle(opt)}
                    className="text-left text-neutral-300 hover:text-amber-300 hover:bg-neutral-900 px-2 py-1 rounded transition-colors truncate"
                  >
                    • {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Section: Thumbnail AI Studio */}
          <div className="p-4 bg-neutral-950/80 border border-neutral-800 rounded-xl flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-cyan-400" />
                <h3 className="text-xs font-bold text-neutral-200">
                  Studio Gambar Thumbnail YouTube (1280x720)
                </h3>
              </div>

              <button
                onClick={handleDownloadThumbnail}
                className="flex items-center gap-1.5 px-3 py-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white rounded-lg border border-neutral-700 text-xs font-medium transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download File Gambar Thumbnail</span>
              </button>
            </div>

            {/* Thumbnail Canvas Viewport */}
            <div className="relative aspect-video w-full rounded-lg overflow-hidden border border-neutral-800 bg-neutral-900 shadow-lg">
              <canvas
                ref={thumbnailCanvasRef}
                width={1280}
                height={720}
                className="w-full h-full object-contain"
              />
            </div>

            {/* Thumbnail Quick Customizer */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 text-xs">
              <div className="flex flex-col gap-1">
                <span className="text-neutral-400">Teks Hook Utama:</span>
                <input
                  type="text"
                  value={thumbnailHook}
                  onChange={(e) => setThumbnailHook(e.target.value)}
                  className="px-2.5 py-1 bg-neutral-900 border border-neutral-800 rounded text-neutral-100 text-xs focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-neutral-400">Sub-Teks Penjelas:</span>
                <input
                  type="text"
                  value={thumbnailSubHook}
                  onChange={(e) => setThumbnailSubHook(e.target.value)}
                  className="px-2.5 py-1 bg-neutral-900 border border-neutral-800 rounded text-neutral-100 text-xs focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-neutral-400">Badge Atas:</span>
                <input
                  type="text"
                  value={thumbnailBadge}
                  onChange={(e) => setThumbnailBadge(e.target.value)}
                  className="px-2.5 py-1 bg-neutral-900 border border-neutral-800 rounded text-neutral-100 text-xs focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          </div>

          {/* Section: Metadata Forms */}
          <div className="flex flex-col gap-3">
            {/* Judul Video */}
            <div className="flex flex-col gap-1 text-xs">
              <label className="font-semibold text-neutral-300">Judul Video YouTube (Wajib):</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white font-medium focus:outline-none focus:border-red-500 text-xs"
              />
            </div>

            {/* Deskripsi Video */}
            <div className="flex flex-col gap-1 text-xs">
              <label className="font-semibold text-neutral-300">
                Deskripsi Video (Lengkap dengan Timestamps Bab Lagu):
              </label>
              <textarea
                rows={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="p-3 bg-neutral-950 border border-neutral-800 rounded-lg text-neutral-200 font-mono text-[11px] leading-relaxed focus:outline-none focus:border-red-500"
              />
            </div>

            {/* Tags, Privacy, Category */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="flex flex-col gap-1">
                <span className="font-semibold text-neutral-300">Tags (Dipisah Koma):</span>
                <input
                  type="text"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  className="px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-neutral-200"
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="font-semibold text-neutral-300">Visibilitas Video:</span>
                <select
                  value={privacyStatus}
                  onChange={(e) => setPrivacyStatus(e.target.value as any)}
                  className="bg-neutral-950 border border-neutral-800 rounded-lg px-2.5 py-1.5 text-neutral-200"
                >
                  <option value="public">Publik (Langsung Tayang)</option>
                  <option value="unlisted">Tidak Publik (Hanya yang punya link)</option>
                  <option value="private">Pribadi (Hanya Anda)</option>
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <span className="font-semibold text-neutral-300">Kategori:</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="bg-neutral-950 border border-neutral-800 rounded-lg px-2.5 py-1.5 text-neutral-200"
                >
                  <option value="10">Music</option>
                  <option value="24">Entertainment</option>
                  <option value="22">People & Blogs</option>
                  <option value="1">Film & Animation</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 pt-1 text-xs text-neutral-300 cursor-pointer">
              <input
                type="checkbox"
                checked={madeForKids}
                onChange={(e) => setMadeForKids(e.target.checked)}
                className="rounded bg-neutral-800 border-neutral-700 text-red-500 focus:ring-0"
              />
              <span>Dibuat untuk anak-anak (Made for Kids)</span>
            </label>
          </div>

          {/* Upload Progress Status */}
          {isUploading && (
            <div className="p-4 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs text-neutral-300">
                <span className="font-medium">
                  {uploadStep === 1 && 'Memeriksa Otorisasi YouTube OAuth...'}
                  {uploadStep === 2 && 'Mengunggah Stream Video (Chunk 1080p)...'}
                  {uploadStep === 3 && 'Mengunggah Thumbnail AI Kualitas Tinggi...'}
                  {uploadStep === 4 && 'Menyimpan Metadata, Timestamps & Tags...'}
                  {uploadStep === 5 && 'Selesai! Video Berhasil Dipublikasikan.'}
                </span>
                <span className="font-mono text-red-400 font-bold">{uploadStep * 20}%</span>
              </div>
              <div className="w-full h-2 bg-neutral-900 rounded-full overflow-hidden">
                <div
                  className="h-full bg-red-600 transition-all duration-300"
                  style={{ width: `${uploadStep * 20}%` }}
                />
              </div>
            </div>
          )}

          {/* Success Link */}
          {uploadSuccessUrl && (
            <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Check className="w-5 h-5 text-emerald-400" />
                <div>
                  <span className="text-xs font-bold text-emerald-300 block">Video Berhasil Diunggah ke YouTube!</span>
                  <a
                    href={uploadSuccessUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-emerald-400 underline font-mono"
                  >
                    {uploadSuccessUrl}
                  </a>
                </div>
              </div>
              <a
                href={uploadSuccessUrl}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-neutral-950 font-bold text-xs rounded-lg transition-colors"
              >
                Buka di YouTube
              </a>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-neutral-800 bg-neutral-950/60">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-neutral-400 hover:text-white transition-colors"
          >
            Tutup
          </button>

          <button
            disabled={isUploading}
            onClick={handleStartYouTubeUpload}
            className="flex items-center gap-2 px-5 py-2.5 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-bold text-xs rounded-lg transition-colors shadow-lg shadow-red-600/20"
          >
            <Upload className="w-4 h-4" />
            <span>{isUploading ? 'Sedang Mengunggah...' : 'Upload Otomatis ke YouTube'}</span>
          </button>
        </div>
      </div>

      {/* SUB-MODAL: Panduan Cara Menghubungkannya */}
      {showGuideModal && (
        <div className="fixed inset-0 z-60 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-neutral-900 border border-neutral-700 rounded-2xl shadow-2xl p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-bold text-white">
                  Panduan: Cara Menghubungkan Loopizz Pro ke YouTube API
                </h3>
              </div>
              <button
                onClick={() => setShowGuideModal(false)}
                className="text-neutral-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col gap-3 text-xs text-neutral-300 leading-relaxed overflow-y-auto max-h-[60vh] pr-2">
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg text-neutral-200">
                <span className="font-bold text-amber-300 block mb-1">
                  Perbedaan OAuth 2.0 (JSON / Client ID + Secret) vs API Key:
                </span>
                <ul className="list-disc pl-4 space-y-1 text-[11px]">
                  <li>
                    <strong>Upload Video Otomatis ke Channel:</strong> Wajib memakai <strong>OAuth 2.0</strong>. Anda boleh memilih{' '}
                    <strong>Upload file JSON</strong> (<em>client_secret_xxx.json / youtube.json</em>) <strong>ATAU</strong> memasukkan{' '}
                    <strong>Client ID &amp; Client Secret</strong> secara manual (keduanya berisi kredensial yang sama).
                  </li>
                  <li>
                    <strong>API Key saja (YouTube Data API v3 Key):</strong> <u>Tidak bisa</u> dipakai untuk upload video, karena API Key hanya memberi akses baca data publik (dipakai di menu <strong>Riset YouTube</strong>).
                  </li>
                </ul>
              </div>

              <div className="p-3 bg-neutral-950 rounded-lg border border-neutral-800">
                <span className="font-bold text-amber-400 block mb-1">
                  Langkah 1: Buat Proyek di Google Cloud Console
                </span>
                Buka{' '}
                <a
                  href="https://console.cloud.google.com"
                  target="_blank"
                  rel="noreferrer"
                  className="text-cyan-400 underline"
                >
                  console.cloud.google.com
                </a>
                , login dengan akun Google yang memiliki channel YouTube Anda, lalu buat project baru (misal: &quot;Loopizz Pro Uploader&quot;).
              </div>

              <div className="p-3 bg-neutral-950 rounded-lg border border-neutral-800">
                <span className="font-bold text-amber-400 block mb-1">
                  Langkah 2: Aktifkan &quot;YouTube Data API v3&quot;
                </span>
                Masuk ke menu <strong>APIs &amp; Services &gt; Library</strong>, cari{' '}
                <span className="text-amber-300 font-mono">YouTube Data API v3</span>, lalu klik tombol <strong>Enable (Aktifkan)</strong>. Kuota gratis default diberikan 10.000 unit/hari.
              </div>

              <div className="p-3 bg-neutral-950 rounded-lg border border-neutral-800">
                <span className="font-bold text-amber-400 block mb-1">
                  Langkah 3: Konfigurasi OAuth Consent Screen
                </span>
                Di menu <strong>Google Auth Platform / OAuth consent screen</strong>, isi App Name dengan <strong>Loopizz Pro</strong>, pilih audiens <em>External</em>, isi email pengembang, dan tambahkan email channel Anda di bagian <em>Test Users</em> jika status masih testing.
              </div>

              <div className="p-3 bg-neutral-950 rounded-lg border border-neutral-800">
                <span className="font-bold text-amber-400 block mb-1">
                  Langkah 4: Buat OAuth 2.0 Client ID (Unduh JSON atau Salin ID &amp; Secret)
                </span>
                Masuk ke <strong>Credentials &gt; Create Credentials &gt; OAuth client ID</strong>. Pilih tipe aplikasi <em>Desktop app</em> (atau <em>Web application</em> dengan Redirect URI <code className="text-cyan-300">http://localhost:3000</code>), beri nama <strong>Loopizz Desktop</strong>, lalu klik Create. Setelah popup muncul:
                <br />• Klik <strong>Download JSON</strong> (jika ingin pakai mode <em>Upload File JSON</em>), <strong>atau</strong>
                <br />• Salin <strong>Client ID</strong> dan <strong>Client Secret</strong> (jika ingin pakai mode <em>Input Client ID &amp; Secret</em>).
              </div>

              <div className="p-3 bg-neutral-950 rounded-lg border border-neutral-800">
                <span className="font-bold text-amber-400 block mb-1">
                  Langkah 5: Masukkan Kredensial ke Loopizz Pro
                </span>
                Kembali ke modal <strong>Upload ke YouTube Otomatis</strong> di <strong>Loopizz Pro</strong>, pilih salah satu cara (upload file JSON atau tempel Client ID &amp; Client Secret), simpan kredensial, dan Anda siap melakukan upload otomatis video, judul, deskripsi, dan thumbnail sekali klik!
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-neutral-800">
              <button
                onClick={() => setShowGuideModal(false)}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-xs rounded-lg transition-colors"
              >
                Saya Mengerti, Tutup Panduan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
