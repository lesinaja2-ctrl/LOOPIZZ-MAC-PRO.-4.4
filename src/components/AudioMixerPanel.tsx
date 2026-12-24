import React, { useRef } from 'react';
import { Music, CloudRain, Flame, Waves, Trees, Droplets, Disc, Volume2, VolumeX, Plus, Trash2, ArrowUp, ArrowDown, Upload, FileAudio, Clock } from 'lucide-react';
import { AudioTrack, SoundFxItem, IntroAudioStartMode } from '../types';
import { formatSecondsToTime } from '../utils/timeFormat';
import { studioAudio } from '../utils/audioEngine';
import { getLocalFilePath } from '../utils/filePath';

interface AudioMixerPanelProps {
  audioTracks: AudioTrack[];
  currentAudioIndex: number;
  onSelectTrack: (index: number) => void;
  onAddTrack: (track: AudioTrack) => void;
  onUpdateTrack: (id: string, updates: Partial<AudioTrack>) => void;
  onRemoveTrack: (id: string) => void;
  onReorderTrack: (fromIndex: number, toIndex: number) => void;
  
  soundFxList: SoundFxItem[];
  onToggleSoundFx: (id: string, enabled: boolean) => void;
  onUpdateSoundFxVolume: (id: string, volume: number) => void;
  onAddCustomSoundFx: (sfx: SoundFxItem) => void;
  onRemoveCustomSoundFx: (id: string) => void;
  isPreviewPlaying?: boolean;

  hasIntroMedia?: boolean;
  introDurationSec?: number;
  audioStartMode?: IntroAudioStartMode;
  onChangeAudioStartMode?: (mode: IntroAudioStartMode) => void;
  sfxStartMode?: IntroAudioStartMode;
  onChangeSfxStartMode?: (mode: IntroAudioStartMode) => void;
}

export const AudioMixerPanel: React.FC<AudioMixerPanelProps> = ({
  audioTracks,
  currentAudioIndex,
  onSelectTrack,
  onAddTrack,
  onUpdateTrack,
  onRemoveTrack,
  onReorderTrack,
  soundFxList,
  onToggleSoundFx,
  onUpdateSoundFxVolume,
  onAddCustomSoundFx,
  onRemoveCustomSoundFx,
  isPreviewPlaying = false,
  hasIntroMedia = false,
  introDurationSec = 0,
  audioStartMode = 'from_start',
  onChangeAudioStartMode,
  sfxStartMode = 'from_start',
  onChangeSfxStartMode,
}) => {
  const musicFileInputRef = useRef<HTMLInputElement | null>(null);
  const sfxFileInputRef = useRef<HTMLInputElement | null>(null);

  // Music upload handler (local files)
  const handleMusicUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    Array.from(files).forEach((file) => {
      const url = URL.createObjectURL(file);
      const localPath = getLocalFilePath(file);
      const newTrack: AudioTrack = {
        id: `track_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
        name: file.name.replace(/\.[^/.]+$/, ''),
        url,
        localPath,
        file,
        duration: 180,
        volume: 1.0,
        isMuted: false,
        order: audioTracks.length,
      };

      let added = false;
      const audio = new Audio();
      audio.src = url;
      audio.onloadedmetadata = () => {
        if (added) return;
        added = true;
        newTrack.duration = Math.round(audio.duration) || 180;
        onAddTrack(newTrack);
      };
      audio.onerror = () => {
        if (added) return;
        added = true;
        onAddTrack(newTrack);
      };
    });

    if (musicFileInputRef.current) musicFileInputRef.current.value = '';
  };

  // Sound FX upload handler (local files) - immediately audible in preview!
  const handleSfxUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    studioAudio.init();

    Array.from(files).forEach((file) => {
      const url = URL.createObjectURL(file);
      const localPath = getLocalFilePath(file);
      const newSfx: SoundFxItem = {
        id: `sfx_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
        name: file.name.replace(/\.[^/.]+$/, ''),
        type: 'custom',
        url,
        localPath,
        file,
        duration: 30,
        trimStartSec: 0,
        volume: 0.7,
        isMuted: false,
        isSynthesized: false,
      };

      let added = false;
      const tempAudio = new Audio();
      tempAudio.src = url;
      tempAudio.onloadedmetadata = () => {
        if (added) return;
        added = true;
        const dur = Math.max(1, Math.round(tempAudio.duration) || 30);
        newSfx.duration = dur;
        newSfx.trimEndSec = dur;
        onAddCustomSoundFx(newSfx);
        if (isPreviewPlaying) {
          studioAudio.playCustomSoundFx(newSfx.id, url, newSfx.volume, newSfx.pan || 0, newSfx.speed || 1);
        }
      };
      tempAudio.onerror = () => {
        if (added) return;
        added = true;
        onAddCustomSoundFx(newSfx);
        if (isPreviewPlaying) {
          studioAudio.playCustomSoundFx(newSfx.id, url, newSfx.volume, newSfx.pan || 0, newSfx.speed || 1);
        }
      };
    });

    if (sfxFileInputRef.current) sfxFileInputRef.current.value = '';
  };

  const getSfxIcon = (type: string) => {
    switch (type) {
      case 'rain': return <CloudRain className="w-4 h-4 text-sky-400" />;
      case 'campfire': return <Flame className="w-4 h-4 text-amber-500" />;
      case 'waves': return <Waves className="w-4 h-4 text-cyan-400" />;
      case 'forest_birds': return <Trees className="w-4 h-4 text-emerald-400" />;
      case 'stream': return <Droplets className="w-4 h-4 text-blue-400" />;
      case 'vinyl_crackle': return <Disc className="w-4 h-4 text-orange-400" />;
      default: return <FileAudio className="w-4 h-4 text-emerald-400" />;
    }
  };

  const totalDuration = audioTracks.reduce((sum, t) => sum + (t.duration || 0), 0);

  return (
    <div className="flex flex-col gap-3 p-3.5 bg-neutral-900 border border-neutral-800 rounded-xl">
      {/* Section 1: Music Tracks */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-neutral-800 rounded-md text-amber-400">
              <Music className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-semibold text-neutral-100">2. Input Audio & Musik</h3>
              <p className="text-[10px] text-neutral-400">
                {audioTracks.length} Lagu · Total Durasi: {formatSecondsToTime(totalDuration, true)}
              </p>
            </div>
          </div>

          <input
            ref={musicFileInputRef}
            type="file"
            accept="audio/*"
            multiple
            className="hidden"
            onChange={handleMusicUpload}
          />

          <button
            onClick={() => musicFileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-xs font-medium rounded-lg border border-neutral-700 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Upload Musik Lokal</span>
          </button>
        </div>

        {/* Pengaturan Waktu Mulai Musik Saat Ada Intro */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 bg-neutral-950/70 border border-neutral-800 rounded-lg text-[11px]">
          <div className="flex items-center gap-1.5 text-neutral-300">
            <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>
              Mulai Musik {hasIntroMedia ? `(Intro ${Number(introDurationSec || 0).toFixed(1)}s)` : '(Saat Ada Intro)'}:
            </span>
          </div>
          <div className="flex items-center gap-1 bg-neutral-900 p-0.5 rounded-md border border-neutral-800">
            <button
              type="button"
              onClick={() => onChangeAudioStartMode?.('from_start')}
              className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-all ${
                audioStartMode === 'from_start'
                  ? 'bg-amber-500 text-neutral-950'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Detik Pertama (Bersama Intro)
            </button>
            <button
              type="button"
              onClick={() => onChangeAudioStartMode?.('after_intro')}
              className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-all ${
                audioStartMode === 'after_intro'
                  ? 'bg-cyan-500 text-neutral-950'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Setelah Intro{hasIntroMedia ? ` (+${Number(introDurationSec || 0).toFixed(1)}s)` : ''}
            </button>
          </div>
        </div>

        {/* Music Track List */}
        <div className="flex flex-col gap-2 max-h-[190px] overflow-y-auto pr-1">
          {audioTracks.length === 0 ? (
            <div className="py-7 px-4 text-center text-xs text-neutral-500 border border-dashed border-neutral-800 rounded-lg flex flex-col items-center justify-center gap-1">
              <Music className="w-6 h-6 text-neutral-700" />
              <span>Belum ada file audio. Silakan klik tombol <strong>Upload Musik Lokal</strong> di atas.</span>
            </div>
          ) : (
            audioTracks.map((track, idx) => {
              const isActive = idx === currentAudioIndex;
              return (
                <div
                  key={track.id}
                  onClick={() => onSelectTrack(idx)}
                  className={`p-2.5 rounded-lg border transition-all cursor-pointer flex flex-col gap-2 ${
                    isActive
                      ? 'bg-neutral-800/90 border-amber-500/50'
                      : 'bg-neutral-950/50 border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-xs font-bold text-amber-400 w-5">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs font-medium text-neutral-200 truncate">{track.name}</span>
                        <span className="text-[10px] text-neutral-500 font-mono">
                          {formatSecondsToTime(track.duration)} · Vol: {Math.round(track.volume * 100)}%
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        disabled={idx === 0}
                        onClick={() => onReorderTrack(idx, idx - 1)}
                        className="p-1 text-neutral-500 hover:text-neutral-300 disabled:opacity-30"
                        title="Geser ke atas"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        disabled={idx === audioTracks.length - 1}
                        onClick={() => onReorderTrack(idx, idx + 1)}
                        className="p-1 text-neutral-500 hover:text-neutral-300 disabled:opacity-30"
                        title="Geser ke bawah"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onRemoveTrack(track.id)}
                        className="p-1 text-neutral-500 hover:text-red-400 transition-colors"
                        title="Hapus Lagu"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Volume Slider & Mute Toggle */}
                  <div className="flex items-center gap-3 pt-1 border-t border-neutral-800/60" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => onUpdateTrack(track.id, { isMuted: !track.isMuted })}
                      className="text-neutral-400 hover:text-white"
                      title={track.isMuted ? 'Unmute' : 'Mute'}
                    >
                      {track.isMuted ? <VolumeX className="w-3.5 h-3.5 text-red-400" /> : <Volume2 className="w-3.5 h-3.5" />}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.05}
                      value={track.isMuted ? 0 : track.volume}
                      onChange={(e) => onUpdateTrack(track.id, { volume: parseFloat(e.target.value), isMuted: false })}
                      className="w-full h-1 bg-neutral-800 rounded appearance-none accent-amber-500 cursor-pointer"
                    />
                    <span className="text-[10px] font-mono text-neutral-400 w-10 text-right">
                      {Math.round(track.volume * 100)}%
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Section 2: Sound FX & Suara Alam (With Local Upload Support) */}
      <div className="flex flex-col gap-2.5 pt-2.5 border-t border-neutral-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-neutral-800 rounded-md text-cyan-400">
              <CloudRain className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-semibold text-neutral-100">3. Sound FX & Suara Alam</h3>
              <p className="text-[10px] text-neutral-400">Suara sintetis alam & upload sound FX dari komputer</p>
            </div>
          </div>

          <input
            ref={sfxFileInputRef}
            type="file"
            accept="audio/*"
            multiple
            className="hidden"
            onChange={handleSfxUpload}
          />

          {/* Requirement 4: Upload Sound FX from local */}
          <button
            onClick={() => sfxFileInputRef.current?.click()}
            className="flex items-center gap-1 px-2.5 py-1 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 rounded-lg text-[11px] font-medium transition-colors"
            title="Upload file efek suara atau rekaman dari komputer"
          >
            <Upload className="w-3 h-3" />
            <span>Upload SFX Lokal</span>
          </button>
        </div>

        {/* Pengaturan Waktu Mulai Audio FX Saat Ada Intro */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 bg-neutral-950/70 border border-neutral-800 rounded-lg text-[11px]">
          <div className="flex items-center gap-1.5 text-neutral-300">
            <Clock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>
              Mulai Audio FX {hasIntroMedia ? `(Intro ${Number(introDurationSec || 0).toFixed(1)}s)` : '(Saat Ada Intro)'}:
            </span>
          </div>
          <div className="flex items-center gap-1 bg-neutral-900 p-0.5 rounded-md border border-neutral-800">
            <button
              type="button"
              onClick={() => onChangeSfxStartMode?.('from_start')}
              className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-all ${
                sfxStartMode === 'from_start'
                  ? 'bg-amber-500 text-neutral-950'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Detik Pertama (Bersama Intro)
            </button>
            <button
              type="button"
              onClick={() => onChangeSfxStartMode?.('after_intro')}
              className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-all ${
                sfxStartMode === 'after_intro'
                  ? 'bg-cyan-500 text-neutral-950'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Setelah Intro{hasIntroMedia ? ` (+${Number(introDurationSec || 0).toFixed(1)}s)` : ''}
            </button>
          </div>
        </div>

        {/* Ambient Grid Tiles */}
        <div className="grid grid-cols-2 gap-2 max-h-[220px] overflow-y-auto pr-1">
          {soundFxList.map((sfx) => {
            const isPlayingSynth = !sfx.isMuted;
            const isCustom = sfx.type === 'custom';

            return (
              <div
                key={sfx.id}
                className={`p-2.5 rounded-lg border flex flex-col gap-1.5 transition-all ${
                  isPlayingSynth
                    ? 'bg-neutral-800/80 border-cyan-500/50 shadow-sm'
                    : 'bg-neutral-950/40 border-neutral-800'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {getSfxIcon(sfx.type)}
                    <span className="text-xs font-medium text-neutral-200 truncate">{sfx.name}</span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => {
                        studioAudio.init();
                        const nextState = sfx.isMuted;
                        onToggleSoundFx(sfx.id, nextState);
                        if (!nextState) {
                          if (sfx.isSynthesized) {
                            studioAudio.stopSynthesizedSound(sfx.id);
                            studioAudio.stopSynthesizedSound(sfx.type);
                          } else {
                            studioAudio.stopCustomSoundFx(sfx.id);
                          }
                        } else if (isPreviewPlaying) {
                          if (sfx.isSynthesized) {
                            studioAudio.playSynthesizedSound(sfx.type as any, sfx.volume, sfx.pan || 0, sfx.id);
                          } else if (sfx.url) {
                            studioAudio.playCustomSoundFx(sfx.id, sfx.url, sfx.volume, sfx.pan || 0, sfx.speed || 1);
                          }
                        }
                      }}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                        isPlayingSynth
                          ? 'bg-cyan-500 text-neutral-950'
                          : 'bg-neutral-800 text-neutral-400 hover:text-white'
                      }`}
                    >
                      {isPlayingSynth ? 'ON' : 'OFF'}
                    </button>

                    {isCustom && (
                      <button
                        onClick={() => {
                          studioAudio.disposeCustomSoundFx(sfx.id);
                          onRemoveCustomSoundFx(sfx.id);
                        }}
                        className="p-1 text-neutral-500 hover:text-red-400 transition-colors"
                        title="Hapus SFX"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Volume slider */}
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={sfx.volume}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      onUpdateSoundFxVolume(sfx.id, val);
                      if (!sfx.isMuted) {
                        if (sfx.isSynthesized) {
                          studioAudio.updateSynthesizedVolume(sfx.id, val);
                        } else if (sfx.url) {
                          studioAudio.updateCustomSoundFxVolume(sfx.id, val);
                        }
                      }
                    }}
                    className="w-full h-1 bg-neutral-800 rounded appearance-none accent-cyan-400 cursor-pointer"
                  />
                  <span className="text-[10px] font-mono text-neutral-400 w-7 text-right">
                    {Math.round(sfx.volume * 100)}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
