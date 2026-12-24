import React from 'react';
import {
  Settings,
  Youtube,
  PlayCircle,
  Database,
  Key,
  Film,
  Sliders,
  Cpu,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  Layers,
  Disc3,
  ListMusic,
  Wand2,
  Music,
} from 'lucide-react';
import { AppTheme, LicenseInfo } from '../types';
import { isTrialTier } from '../utils/licenseManager';

export type MainAppTab = 'workspace' | 'mastering' | 'merger' | 'metadata' | 'render' | 'research' | 'suno' | 'downloads' | 'overstem' | 'song_maker' | 'youtube';

interface TopBarProps {
  activeTab: MainAppTab;
  setActiveTab: (tab: MainAppTab) => void;
  onOpenSettings: () => void;
  onOpenYouTube: () => void;
  onOpenLicense: () => void;
  onOpenSystemSpecs: () => void;
  licenseInfo: LicenseInfo;
  injectMetadata: boolean;
  onToggleInjectMetadata: (enabled: boolean) => void;
  currentTheme: AppTheme;
  mediaCount: number;
  audioCount: number;
  metadataCount: number;
  unusedMetadataCount: number;
  downloadCount?: number;
  isRendering?: boolean;
  renderProgress?: number;
  specsPassed?: boolean | null;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  setActiveTab,
  onOpenSettings,
  onOpenYouTube,
  onOpenLicense,
  onOpenSystemSpecs,
  licenseInfo,
  mediaCount,
  unusedMetadataCount,
  downloadCount = 0,
  isRendering = false,
  renderProgress = 0,
  specsPassed = null,
}) => {
  const [nowMs, setNowMs] = React.useState(() => Date.now());
  React.useEffect(() => {
    const isTrial =
      licenseInfo.isActivated &&
      isTrialTier(licenseInfo.tier) &&
      !licenseInfo.isExpired;
    if (!isTrial) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [licenseInfo.isActivated, licenseInfo.tier, licenseInfo.isExpired]);

  const navItems: Array<{
    id: MainAppTab;
    label: string;
    badge?: number;
    icon: (isActive: boolean) => React.ReactNode;
    activeClass: string;
    idleClass: string;
    indicatorClass: string;
  }> = [
    {
      id: 'workspace',
      label: 'Workspace',
      badge: mediaCount > 0 ? mediaCount : undefined,
      icon: (isActive) => (
        <Film className={`w-4 h-4 shrink-0 ${isActive ? 'text-amber-300' : 'text-amber-400'}`} />
      ),
      activeClass:
        'bg-gradient-to-b from-amber-500/20 to-amber-500/5 text-white border border-amber-400/60 shadow-[0_2px_12px_-3px_rgba(245,158,11,0.4)]',
      idleClass:
        'bg-neutral-900/75 text-neutral-200 border border-neutral-800 hover:text-white hover:bg-neutral-800/90 hover:border-amber-500/40',
      indicatorClass: 'bg-amber-400',
    },
    {
      id: 'mastering',
      label: 'Mastering',
      icon: (isActive) => (
        <Sliders className={`w-4 h-4 shrink-0 ${isActive ? 'text-cyan-300' : 'text-cyan-400'}`} />
      ),
      activeClass:
        'bg-gradient-to-b from-cyan-500/20 to-cyan-500/5 text-cyan-100 border border-cyan-400/60 shadow-[0_2px_12px_-3px_rgba(6,182,212,0.4)]',
      idleClass:
        'bg-neutral-900/75 text-neutral-200 border border-neutral-800 hover:text-cyan-100 hover:bg-neutral-800/90 hover:border-cyan-500/40',
      indicatorClass: 'bg-cyan-400',
    },
    {
      id: 'merger',
      label: 'Merger Audio',
      icon: (isActive) => (
        <Layers className={`w-4 h-4 shrink-0 ${isActive ? 'text-sky-300' : 'text-sky-400'}`} />
      ),
      activeClass:
        'bg-gradient-to-b from-sky-500/20 to-sky-500/5 text-sky-100 border border-sky-400/60 shadow-[0_2px_12px_-3px_rgba(56,189,248,0.4)]',
      idleClass:
        'bg-neutral-900/75 text-neutral-200 border border-neutral-800 hover:text-sky-100 hover:bg-neutral-800/90 hover:border-sky-500/40',
      indicatorClass: 'bg-sky-400',
    },
    {
      id: 'metadata',
      label: 'Metadata',
      badge: unusedMetadataCount > 0 ? unusedMetadataCount : undefined,
      icon: (isActive) => (
        <Database className={`w-4 h-4 shrink-0 ${isActive ? 'text-violet-300' : 'text-violet-400'}`} />
      ),
      activeClass:
        'bg-gradient-to-b from-violet-500/20 to-violet-500/5 text-violet-100 border border-violet-400/60 shadow-[0_2px_12px_-3px_rgba(139,92,246,0.4)]',
      idleClass:
        'bg-neutral-900/75 text-neutral-200 border border-neutral-800 hover:text-violet-100 hover:bg-neutral-800/90 hover:border-violet-500/40',
      indicatorClass: 'bg-violet-400',
    },
    {
      id: 'render',
      label: isRendering ? `Render (${renderProgress}%)` : 'Render',
      icon: (isActive) =>
        isRendering && !isActive ? (
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping shrink-0" />
        ) : (
          <PlayCircle className={`w-4 h-4 shrink-0 ${isActive ? 'text-neutral-950' : 'text-amber-400'}`} />
        ),
      activeClass:
        'bg-gradient-to-r from-amber-500 to-orange-500 text-neutral-950 border border-amber-300 shadow-[0_3px_14px_-2px_rgba(245,158,11,0.55)]',
      idleClass: isRendering
        ? 'bg-emerald-500/15 text-emerald-200 border border-emerald-400/50 hover:bg-emerald-500/25'
        : 'bg-amber-500/10 text-amber-200 border border-amber-500/35 hover:text-white hover:bg-amber-500/20 hover:border-amber-400/60',
      indicatorClass: 'bg-white',
    },
    {
      id: 'research',
      label: 'Riset YT',
      icon: (isActive) => (
        <TrendingUp className={`w-4 h-4 shrink-0 ${isActive ? 'text-neutral-950' : 'text-emerald-400'}`} />
      ),
      activeClass:
        'bg-gradient-to-r from-emerald-500 to-teal-400 text-neutral-950 border border-emerald-300 shadow-[0_3px_14px_-2px_rgba(16,185,129,0.5)]',
      idleClass:
        'bg-emerald-500/10 text-emerald-200 border border-emerald-500/30 hover:text-white hover:bg-emerald-500/20 hover:border-emerald-400/60',
      indicatorClass: 'bg-white',
    },
    {
      id: 'suno',
      label: 'Suno DL',
      icon: (isActive) => (
        <Disc3 className={`w-4 h-4 shrink-0 ${isActive ? 'text-neutral-950' : 'text-fuchsia-400'}`} />
      ),
      activeClass:
        'bg-gradient-to-r from-fuchsia-500 to-pink-400 text-neutral-950 border border-fuchsia-300 shadow-[0_3px_14px_-2px_rgba(217,70,239,0.5)]',
      idleClass:
        'bg-fuchsia-500/10 text-fuchsia-200 border border-fuchsia-500/30 hover:text-white hover:bg-fuchsia-500/20 hover:border-fuchsia-400/60',
      indicatorClass: 'bg-white',
    },
    {
      id: 'downloads',
      label: 'List Download',
      badge: downloadCount > 0 ? downloadCount : undefined,
      icon: (isActive) => (
        <ListMusic className={`w-4 h-4 shrink-0 ${isActive ? 'text-neutral-950' : 'text-cyan-400'}`} />
      ),
      activeClass:
        'bg-gradient-to-r from-cyan-400 to-sky-400 text-neutral-950 border border-cyan-300 shadow-[0_3px_14px_-2px_rgba(34,211,238,0.5)]',
      idleClass:
        'bg-cyan-500/10 text-cyan-200 border border-cyan-500/30 hover:text-white hover:bg-cyan-500/20 hover:border-cyan-400/60',
      indicatorClass: 'bg-white',
    },
    {
      id: 'overstem',
      label: 'Overstem',
      icon: (isActive) => (
        <Layers className={`w-4 h-4 shrink-0 ${isActive ? 'text-neutral-950' : 'text-violet-400'}`} />
      ),
      activeClass:
        'bg-gradient-to-r from-violet-400 to-teal-400 text-neutral-950 border border-violet-300 shadow-[0_3px_14px_-2px_rgba(139,92,246,0.5)]',
      idleClass:
        'bg-violet-500/10 text-violet-200 border border-violet-500/30 hover:text-white hover:bg-violet-500/20 hover:border-violet-400/60',
      indicatorClass: 'bg-white',
    },
    {
      id: 'song_maker',
      label: 'Buat Lagu',
      icon: (isActive) => (
        <Music className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-rose-400'}`} />
      ),
      activeClass:
        'bg-gradient-to-r from-rose-500 to-orange-500 text-white border border-rose-300 shadow-[0_3px_14px_-2px_rgba(244,63,94,0.5)]',
      idleClass:
        'bg-rose-500/10 text-rose-200 border border-rose-500/30 hover:text-white hover:bg-rose-500/20 hover:border-rose-400/60',
      indicatorClass: 'bg-white',
    },
  ];

  const studioTabs = navItems.slice(0, 5);
  const toolTabs = navItems.slice(5);

  const renderNavButton = (item: (typeof navItems)[number], keyPrefix = '') => {
    const isActive = activeTab === item.id;
    return (
      <button
        key={`${keyPrefix}${item.id}`}
        type="button"
        onClick={() => setActiveTab(item.id)}
        className={`relative px-2.5 sm:px-3 py-1.5 text-xs font-bold tracking-tight rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
          isActive ? item.activeClass : item.idleClass
        }`}
      >
        {item.icon(isActive)}
        <span>{item.label}</span>
        {typeof item.badge === 'number' && (
          <span
            className={`ml-0.5 px-1.5 py-0.5 text-[10px] font-mono font-extrabold rounded tabular-nums leading-none ${
              isActive
                ? 'bg-black/30 text-current'
                : 'bg-neutral-800 text-neutral-100 border border-neutral-700'
            }`}
          >
            {item.badge}
          </span>
        )}
        {isActive && item.id !== 'render' && item.id !== 'research' && item.id !== 'suno' && item.id !== 'downloads' && item.id !== 'overstem' && item.id !== 'song_maker' && (
          <span
            aria-hidden="true"
            className={`absolute bottom-0.5 left-2.5 right-2.5 h-[2px] rounded-full ${item.indicatorClass}`}
          />
        )}
      </button>
    );
  };

  return (
    <header className="bg-neutral-950/95 border-b border-neutral-800/90 backdrop-blur-md sticky top-0 z-40 w-full">
      {/* Row 1: Brand + Pinned Quick Actions (Settings & System Controls always visible on every viewport width) */}
      <div className="flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-5 py-2 max-w-[1720px] mx-auto">
        {/* Zone 1: Brand Logo & Title */}
        <div className="flex items-center gap-2.5 shrink-0 min-w-0">
          <div
            onClick={() => setActiveTab('workspace')}
            className="relative group cursor-pointer select-none active:scale-95 transition-transform shrink-0"
            title="Loopizz Pro Studio"
          >
            <img
              src="/assets/aistudio/Logo__L__Biru_dengan_Ikon_Loop_Video_61ce2235.png"
              alt="Loopizz Pro"
              className="w-8 h-8 rounded-xl object-cover shadow-lg shadow-sky-500/20 ring-1 ring-sky-400/40 group-hover:ring-sky-300/70 transition-all"
            />
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('workspace')}
            className="flex items-center gap-1.5 text-left hover:opacity-90 transition-opacity shrink-0"
          >
            <span className="text-sm sm:text-base font-extrabold tracking-tight text-white whitespace-nowrap bg-gradient-to-r from-amber-400 via-amber-200 to-white bg-clip-text text-transparent">
              Loopizz Pro
            </span>
            <span className="hidden sm:inline-flex px-1.5 py-0.5 bg-amber-500/15 border border-amber-500/35 text-[10px] font-mono text-amber-300 font-bold rounded tabular-nums">
              v3.0
            </span>
          </button>
        </div>

        {/* Zone 2: Quick Actions — Pinned right, never overflows or covers Pengaturan */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 min-w-0">
          <button
            type="button"
            onClick={onOpenYouTube}
            className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-red-500/10 text-red-400 hover:text-red-300 hover:bg-red-500/20 border border-red-500/25 transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/60"
            title="YouTube Auto Upload & AI Thumbnail"
          >
            <Youtube className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Upload YT</span>
          </button>

          <button
            type="button"
            onClick={onOpenSystemSpecs}
            className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
              specsPassed === true
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/20'
                : specsPassed === false
                ? 'bg-red-500/15 text-red-200 border-red-500/45 hover:bg-red-500/25'
                : 'bg-neutral-900 text-neutral-300 border-neutral-700 hover:text-white hover:bg-neutral-800'
            }`}
            title={
              specsPassed === true
                ? 'Sistem Siap Digunakan · Klik untuk melihat spesifikasi PC & panduan install'
                : specsPassed === false
                ? 'Belum Bisa Digunakan · Klik untuk melihat alasan & panduan install FFmpeg'
                : 'Memeriksa kesiapan sistem PC & FFmpeg...'
            }
          >
            {specsPassed === true ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : specsPassed === false ? (
              <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
            ) : (
              <Cpu className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            )}
            <span className="hidden md:inline">
              {specsPassed === true
                ? 'Siap Digunakan'
                : specsPassed === false
                ? 'Belum Siap'
                : 'Cek Sistem'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenLicense}
            className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
              licenseInfo.isExpired
                ? 'bg-red-500/20 text-red-300 border-red-500/40 animate-pulse'
                : licenseInfo.isActivated && isTrialTier(licenseInfo.tier)
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/35 hover:bg-amber-500/25'
                : licenseInfo.isActivated
                ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30 hover:bg-cyan-500/20'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25 animate-pulse'
            }`}
            title="Buka menu lisensi & aktivasi Hardware ID (HWID)"
          >
            <Key className="w-3.5 h-3.5 shrink-0" />
            <span>
              {licenseInfo.isExpired
                ? 'PAKET HABIS'
                : licenseInfo.isActivated && isTrialTier(licenseInfo.tier)
                ? `PAKET · ${(() => {
                    const ms = licenseInfo.expiresAt ? Math.max(0, new Date(licenseInfo.expiresAt).getTime() - nowMs) : 0;
                    const s = Math.floor(ms / 1000);
                    const d = Math.floor(s / 86400);
                    const h = Math.floor((s % 86400) / 3600);
                    const m = Math.floor((s % 3600) / 60);
                    const sec = s % 60;
                    if (d > 0) return `${d}h ${String(h).padStart(2, '0')}j`;
                    return h > 0 ? `${h}j ${String(m).padStart(2, '0')}m` : `${String(m).padStart(2, '0')}m ${String(sec).padStart(2, '0')}d`;
                  })()}`
                : licenseInfo.isActivated
                ? 'LIFETIME'
                : 'AKTIVASI'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-neutral-100 hover:text-white bg-neutral-900 hover:bg-neutral-800 rounded-lg transition-all border border-neutral-700/90 hover:border-amber-500/50 shrink-0 whitespace-nowrap shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
            title="Pengaturan Aplikasi, Tema & API Key"
            aria-label="Pengaturan"
          >
            <Settings className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="hidden sm:inline">Pengaturan</span>
          </button>
        </div>
      </div>

      {/* Row 2: Dedicated Responsive Studio Navigation Bar (always cleanly separated, never hides Settings when window shrinks) */}
      <div className="border-t border-neutral-800/80 bg-neutral-900/75">
        <nav
          aria-label="Navigasi Modul Studio"
          className="flex items-center justify-start lg:justify-center gap-1.5 px-3 sm:px-5 py-1.5 max-w-[1720px] mx-auto overflow-x-auto"
        >
          <div className="flex items-center gap-1.5 shrink-0">
            {studioTabs.map((item) => renderNavButton(item, 'nav_'))}
          </div>
          <span aria-hidden="true" className="h-5 w-px bg-neutral-800 mx-1 shrink-0" />
          <div className="flex items-center gap-1.5 shrink-0">
            {toolTabs.map((item) => renderNavButton(item, 'nav_'))}
          </div>
        </nav>
      </div>
    </header>
  );
};

