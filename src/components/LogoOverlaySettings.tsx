import React, { useRef, useState } from 'react';
import { Image as ImageIcon, Upload, Trash2, Move, Eye, EyeOff, RotateCcw, Maximize2 } from 'lucide-react';
import { LogoOverlayConfig } from '../types';
import { getLocalFilePath } from '../utils/filePath';

interface LogoOverlaySettingsProps {
  logoConfig: LogoOverlayConfig;
  onChangeLogoConfig: (updates: Partial<LogoOverlayConfig>) => void;
  onRemoveLogo: () => void;
}

export const LogoOverlaySettings: React.FC<LogoOverlaySettingsProps> = ({
  logoConfig,
  onChangeLogoConfig,
  onRemoveLogo,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFileSelected = (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);

    const isImage =
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name);

    if (!isImage) {
      setUploadError('Format file harus berupa gambar (PNG, JPG, WebP, GIF, atau SVG).');
      return;
    }

    const url = URL.createObjectURL(file);
    const localPath = getLocalFilePath(file);

    const img = new Image();
    img.onload = () => {
      const ratio =
        img.naturalWidth > 0 && img.naturalHeight > 0
          ? img.naturalWidth / img.naturalHeight
          : 1;
      onChangeLogoConfig({
        enabled: true,
        name: file.name,
        url,
        localPath,
        file,
        aspectRatio: ratio,
      });
    };
    img.onerror = () => {
      onChangeLogoConfig({
        enabled: true,
        name: file.name,
        url,
        localPath,
        file,
        aspectRatio: 1,
      });
    };
    img.src = url;
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    handleFileSelected(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    handleFileSelected(file);
  };

  const snapPresets = [
    {
      label: 'Kiri Atas',
      apply: () => onChangeLogoConfig({ x: 3, y: 4 }),
    },
    {
      label: 'Kanan Atas',
      apply: () =>
        onChangeLogoConfig({
          x: Math.max(2, Math.round(97 - logoConfig.widthPercent)),
          y: 4,
        }),
    },
    {
      label: 'Kiri Bawah',
      apply: () => {
        const estHeightPct = (logoConfig.widthPercent * (16 / 9)) / Math.max(0.2, logoConfig.aspectRatio || 1);
        onChangeLogoConfig({
          x: 3,
          y: Math.max(4, Math.min(92, Math.round(96 - estHeightPct))),
        });
      },
    },
    {
      label: 'Kanan Bawah',
      apply: () => {
        const estHeightPct = (logoConfig.widthPercent * (16 / 9)) / Math.max(0.2, logoConfig.aspectRatio || 1);
        onChangeLogoConfig({
          x: Math.max(2, Math.round(97 - logoConfig.widthPercent)),
          y: Math.max(4, Math.min(92, Math.round(96 - estHeightPct))),
        });
      },
    },
    {
      label: 'Tengah',
      apply: () => {
        const estHeightPct = (logoConfig.widthPercent * (16 / 9)) / Math.max(0.2, logoConfig.aspectRatio || 1);
        onChangeLogoConfig({
          x: Math.max(2, Math.round(50 - logoConfig.widthPercent / 2)),
          y: Math.max(2, Math.round(50 - estHeightPct / 2)),
        });
      },
    },
  ];

  const hasLogo = Boolean(logoConfig.url);

  return (
    <div className="flex flex-col gap-3 p-4 bg-neutral-900 border border-neutral-800 rounded-xl">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-neutral-800 rounded-md text-amber-400">
            <ImageIcon className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-neutral-100">Logo & Watermark Video</h3>
            <p className="text-[11px] text-neutral-400">
              Upload logo PNG/JPG lalu geser & ubah ukurannya langsung di layar preview
            </p>
          </div>
        </div>

        {hasLogo && (
          <button
            type="button"
            onClick={() => onChangeLogoConfig({ enabled: !logoConfig.enabled })}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
              logoConfig.enabled
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
                : 'bg-neutral-800 text-neutral-400 border-neutral-700 hover:text-neutral-200'
            }`}
          >
            {logoConfig.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{logoConfig.enabled ? 'Aktif' : 'Sembunyi'}</span>
          </button>
        )}
      </div>

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
        onChange={handleInputChange}
        className="hidden"
      />

      {uploadError && (
        <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
          {uploadError}
        </div>
      )}

      {/* Upload Dropzone or Uploaded Preview Card */}
      {!hasLogo ? (
        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-neutral-700 hover:border-amber-500/70 bg-neutral-950/70 hover:bg-neutral-950 cursor-pointer transition-all text-center"
        >
          <div className="p-2.5 rounded-full bg-amber-500/10 text-amber-400">
            <Upload className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-neutral-200">
              Klik atau seret file Logo ke sini
            </p>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              Mendukung PNG transparan (disarankan), JPG, WebP, GIF, SVG
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {/* Logo Info & Actions */}
          <div className="flex items-center gap-3 p-2.5 rounded-xl bg-neutral-950 border border-neutral-800">
            <div className="w-14 h-14 rounded-lg border border-neutral-700 bg-neutral-900 bg-[radial-gradient(#404040_1px,transparent_1px)] [background-size:8px_8px] flex items-center justify-center overflow-hidden shrink-0 p-1">
              <img
                src={logoConfig.url}
                alt={logoConfig.name}
                className="max-w-full max-h-full object-contain"
              />
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-neutral-100 truncate">{logoConfig.name}</p>
              <p className="text-[11px] text-amber-400 flex items-center gap-1 mt-0.5">
                <Move className="w-3 h-3 shrink-0" />
                <span>Geser & tarik sudut logo langsung di layar preview</span>
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-medium transition-colors"
                title="Ganti file logo"
              >
                Ganti
              </button>
              <button
                type="button"
                onClick={onRemoveLogo}
                className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 transition-colors"
                title="Hapus logo"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Quick Position Presets */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-neutral-400">Posisi Cepat (atau geser bebas di preview)</span>
              <button
                type="button"
                onClick={() =>
                  onChangeLogoConfig({ x: 82, y: 4, widthPercent: 14, opacity: 0.92 })
                }
                className="flex items-center gap-1 text-[10px] text-neutral-400 hover:text-amber-400 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>
            <div className="grid grid-cols-5 gap-1">
              {snapPresets.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={preset.apply}
                  className="px-1.5 py-1.5 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-[10px] font-medium text-neutral-300 hover:text-white transition-colors text-center"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Size & Opacity Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-neutral-950 border border-neutral-800">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-neutral-300 font-medium flex items-center gap-1">
                  <Maximize2 className="w-3 h-3 text-amber-400" />
                  Ukuran Logo
                </span>
                <span className="font-mono text-amber-400 font-semibold">{Math.round(logoConfig.widthPercent)}%</span>
              </div>
              <input
                type="range"
                min={4}
                max={55}
                step={1}
                value={logoConfig.widthPercent}
                onChange={(e) => onChangeLogoConfig({ widthPercent: Number(e.target.value) })}
                className="w-full accent-amber-500 cursor-pointer"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-neutral-300 font-medium">Opasitas / Transparansi</span>
                <span className="font-mono text-amber-400 font-semibold">{Math.round(logoConfig.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.02}
                value={logoConfig.opacity}
                onChange={(e) => onChangeLogoConfig({ opacity: Number(e.target.value) })}
                className="w-full accent-amber-500 cursor-pointer"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-neutral-400">Posisi Horizontal (X)</span>
                <span className="font-mono text-neutral-300">{Math.round(logoConfig.x)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={95}
                step={1}
                value={logoConfig.x}
                onChange={(e) => onChangeLogoConfig({ x: Number(e.target.value) })}
                className="w-full accent-amber-500 cursor-pointer"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-neutral-400">Posisi Vertikal (Y)</span>
                <span className="font-mono text-neutral-300">{Math.round(logoConfig.y)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={95}
                step={1}
                value={logoConfig.y}
                onChange={(e) => onChangeLogoConfig({ y: Number(e.target.value) })}
                className="w-full accent-amber-500 cursor-pointer"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
