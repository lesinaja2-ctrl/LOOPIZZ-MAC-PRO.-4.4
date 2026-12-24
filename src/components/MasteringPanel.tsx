import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Sliders,
  Scissors,
  Copy,
  ClipboardPaste,
  Trash2,
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Music,
  CloudRain,
  Sparkles,
  CheckCircle2,
  ZoomIn,
  ZoomOut,
  Plus,
  Upload,
  GripVertical,
  Edit3,
  Layers,
  Download,
  Loader2,
  Disc3,
  AlertTriangle,
} from 'lucide-react';
import { AudioTrack, SoundFxItem, AudioMasteringConfig, MasteringEqPreset } from '../types';
import { formatSecondsToTime, getEffectiveTrackDuration } from '../utils/timeFormat';
import { studioAudio } from '../utils/audioEngine';
import { getLocalFilePath } from '../utils/filePath';

interface MasteringPanelProps {
  audioTracks: AudioTrack[];
  currentAudioIndex: number;
  onSelectTrack: (index: number) => void;
  onUpdateAudioTracks: React.Dispatch<React.SetStateAction<AudioTrack[]>>;
  onAddTrack: (track: AudioTrack) => void;
  soundFxList: SoundFxItem[];
  onUpdateSoundFxList: React.Dispatch<React.SetStateAction<SoundFxItem[]>>;
  onAddCustomSoundFx: (sfx: SoundFxItem) => void;
  masteringConfig: AudioMasteringConfig;
  onUpdateMasteringConfig: (updated: Partial<AudioMasteringConfig>) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  currentTime: number;
  onSeekTimeline: (trackIndex: number, localOffsetSec: number) => void;
  onSendToSongMakerCover?: (payload: {
    localPath: string;
    filename: string;
    streamUrl: string;
    durationSec: number;
  }) => void;
}

type EqBandKey =
  | 'eq31'
  | 'eq62'
  | 'eq125'
  | 'eq250'
  | 'eq500'
  | 'eq1000'
  | 'eq2000'
  | 'eq4000'
  | 'eq8000'
  | 'eq16000';

const EQ_BANDS: { key: EqBandKey; freq: string; label: string }[] = [
  { key: 'eq31', freq: '31 Hz', label: 'Sub' },
  { key: 'eq62', freq: '62 Hz', label: 'Bass' },
  { key: 'eq125', freq: '125 Hz', label: 'Punch' },
  { key: 'eq250', freq: '250 Hz', label: 'Warm' },
  { key: 'eq500', freq: '500 Hz', label: 'Body' },
  { key: 'eq1000', freq: '1 kHz', label: 'Mid' },
  { key: 'eq2000', freq: '2 kHz', label: 'Vocal' },
  { key: 'eq4000', freq: '4 kHz', label: 'Clarity' },
  { key: 'eq8000', freq: '8 kHz', label: 'Crisp' },
  { key: 'eq16000', freq: '16 kHz', label: 'Air' },
];

type EqPresetDefinition = Record<EqBandKey, number> & {
  label: string;
  desc: string;
  stereoWidth: number;
};

const EQ_PRESETS: Record<Exclude<MasteringEqPreset, 'custom'>, EqPresetDefinition> = {
  flat: {
    label: 'Flat (Default)',
    desc: 'Netral 0 dB tanpa pewarnaan',
    eq31: 0, eq62: 0, eq125: 0, eq250: 0, eq500: 0, eq1000: 0, eq2000: 0, eq4000: 0, eq8000: 0, eq16000: 0,
    stereoWidth: 1.0,
  },
  warm_lofi: {
    label: 'Warm Lofi',
    desc: 'Hangat, lembut & nuansa vinyl santai',
    eq31: 3.0, eq62: 4.0, eq125: 3.0, eq250: 2.0, eq500: 0.5, eq1000: -1.5, eq2000: -2.0, eq4000: -3.0, eq8000: -4.0, eq16000: -4.5,
    stereoWidth: 1.25,
  },
  bass_boost: {
    label: 'Bass Punch',
    desc: 'Sub-bass dalam & hentakan drum bertenaga',
    eq31: 7.0, eq62: 6.5, eq125: 4.5, eq250: 2.0, eq500: -1.0, eq1000: -1.5, eq2000: 0.5, eq4000: 1.5, eq8000: 2.0, eq16000: 1.5,
    stereoWidth: 1.15,
  },
  vocal_clear: {
    label: 'Vocal Clear',
    desc: 'Vokal menonjol jernih & minim dengung',
    eq31: -3.5, eq62: -2.5, eq125: -1.5, eq250: -1.0, eq500: 1.0, eq1000: 2.5, eq2000: 4.5, eq4000: 5.0, eq8000: 3.0, eq16000: 2.0,
    stereoWidth: 1.0,
  },
  studio_bright: {
    label: 'Studio Master',
    desc: 'Seimbang, tajam & detail modern',
    eq31: 2.0, eq62: 2.5, eq125: 1.0, eq250: 0.0, eq500: -0.5, eq1000: 0.5, eq2000: 2.0, eq4000: 3.5, eq8000: 4.5, eq16000: 4.0,
    stereoWidth: 1.35,
  },
  deep_relax: {
    label: 'Deep Sleep / Relax',
    desc: 'Frekuensi tinggi diredam agar nyaman untuk tidur',
    eq31: 2.5, eq62: 3.0, eq125: 2.0, eq250: 1.5, eq500: 0.0, eq1000: -1.0, eq2000: -2.5, eq4000: -4.5, eq8000: -6.0, eq16000: -6.5,
    stereoWidth: 1.3,
  },
  acoustic_nature: {
    label: 'Acoustic & Alam',
    desc: 'Gitar akustik, piano & suasana alam organik',
    eq31: 0.5, eq62: 1.5, eq125: 2.0, eq250: 1.5, eq500: 1.0, eq1000: 0.5, eq2000: 2.0, eq4000: 3.0, eq8000: 3.5, eq16000: 2.5,
    stereoWidth: 1.4,
  },
  cinema_wide: {
    label: 'Cinema Score',
    desc: 'Luas megah ala soundtrack film',
    eq31: 5.0, eq62: 4.5, eq125: 2.5, eq250: 0.5, eq500: -1.0, eq1000: 0.5, eq2000: 2.0, eq4000: 3.0, eq8000: 3.5, eq16000: 4.5,
    stereoWidth: 1.55,
  },
  pop_modern: {
    label: 'Pop Modern (V-Curve)',
    desc: 'Bass empuk & treble cerah khas radio hits',
    eq31: 3.5, eq62: 4.5, eq125: 2.0, eq250: -1.0, eq500: -2.0, eq1000: -0.5, eq2000: 2.0, eq4000: 4.0, eq8000: 4.5, eq16000: 3.5,
    stereoWidth: 1.2,
  },
  jazz_cafe: {
    label: 'Jazz & Cafe',
    desc: 'Midrange halus, kontrabas & simbal lembut',
    eq31: 1.5, eq62: 3.0, eq125: 2.5, eq250: 2.0, eq500: 1.0, eq1000: 1.5, eq2000: 2.0, eq4000: 1.0, eq8000: 2.5, eq16000: 2.0,
    stereoWidth: 1.25,
  },
  electronic_edm: {
    label: 'Electronic / EDM',
    desc: 'Sub kick keras & synth high super crisp',
    eq31: 6.5, eq62: 5.5, eq125: 2.5, eq250: -1.5, eq500: -2.5, eq1000: 0.0, eq2000: 2.5, eq4000: 4.5, eq8000: 5.5, eq16000: 5.0,
    stereoWidth: 1.45,
  },
  rock_punch: {
    label: 'Rock / Live Band',
    desc: 'Gitar & snare bertenaga dengan low-end padat',
    eq31: 2.5, eq62: 4.0, eq125: 3.0, eq250: 1.0, eq500: -1.5, eq1000: 1.5, eq2000: 3.5, eq4000: 4.0, eq8000: 3.0, eq16000: 2.0,
    stereoWidth: 1.2,
  },
  classical_hall: {
    label: 'Classical Hall',
    desc: 'Ruang orkestra luas, dinamis & natural',
    eq31: 2.0, eq62: 1.5, eq125: 0.5, eq250: 0.0, eq500: 0.5, eq1000: 1.0, eq2000: 1.5, eq4000: 2.5, eq8000: 3.5, eq16000: 4.5,
    stereoWidth: 1.5,
  },
  radio_podcast: {
    label: 'Podcast / Voiceover',
    desc: 'Suara narasi fokus di tengah & bebas gemuruh',
    eq31: -6.0, eq62: -4.5, eq125: -2.0, eq250: 0.5, eq500: 2.0, eq1000: 3.5, eq2000: 5.0, eq4000: 4.5, eq8000: 2.0, eq16000: 1.0,
    stereoWidth: 0.9,
  },
  crystal_treble: {
    label: 'Crystal Treble',
    desc: 'Kilau detail tinggi untuk instrumen ambient/chimes',
    eq31: -1.0, eq62: -0.5, eq125: 0.0, eq250: 0.0, eq500: 0.5, eq1000: 1.5, eq2000: 3.0, eq4000: 5.0, eq8000: 6.5, eq16000: 7.0,
    stereoWidth: 1.35,
  },
  night_listen: {
    label: 'Night Listening',
    desc: 'Volume malam ramah telinga, bass lembut',
    eq31: 2.0, eq62: 2.5, eq125: 1.5, eq250: 0.5, eq500: 0.0, eq1000: -1.0, eq2000: -1.5, eq4000: -2.0, eq8000: -2.5, eq16000: -3.0,
    stereoWidth: 1.1,
  },
};

function formatPanLabel(pan = 0): string {
  const val = Number(pan || 0);
  if (Math.abs(val) < 0.03) return 'C';
  return val < 0 ? `L${Math.abs(Math.round(val * 100))}` : `R${Math.round(val * 100)}`;
}

// =========================================================================
// CUSTOM VERTICAL MANUAL EQUALIZER FADER (DRAG UP / DOWN)
// =========================================================================
interface VerticalEqFaderProps {
  freq: string;
  label: string;
  value: number;
  onChange: (val: number) => void;
}

const VerticalEqFader: React.FC<VerticalEqFaderProps> = ({ freq, label, value, onChange }) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const clampStep = (rawDb: number) => {
    const clamped = Math.max(-12, Math.min(12, rawDb));
    return Math.round(clamped * 2) / 2;
  };

  const updateFromClientY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return;
    const ratioFromTop = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const db = 12 - ratioFromTop * 24;
    onChange(clampStep(db));
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setIsDragging(true);
    updateFromClientY(e.clientY);

    const onMove = (moveEvent: MouseEvent) => {
      updateFromClientY(moveEvent.clientY);
    };
    const onUp = () => {
      setIsDragging(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Position of thumb (0% = +12 dB top, 50% = 0 dB center, 100% = -12 dB bottom)
  const thumbPercent = ((12 - Math.max(-12, Math.min(12, value))) / 24) * 100;
  const fillTopPct = value >= 0 ? thumbPercent : 50;
  const fillHeightPct = Math.abs(value) / 24 * 100;

  return (
    <div
      className="flex flex-col items-center gap-1.5 px-1 py-2 bg-neutral-950/90 border border-neutral-800/90 rounded-lg select-none"
      onWheel={(e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.5 : -0.5;
        onChange(clampStep(value + delta));
      }}
    >
      {/* Numeric dB Readout */}
      <span
        className={`text-[10px] font-mono font-bold px-1 rounded ${
          value > 0
            ? 'text-amber-300'
            : value < 0
            ? 'text-cyan-300'
            : 'text-neutral-400'
        }`}
      >
        {value > 0 ? `+${value.toFixed(1)}` : value.toFixed(1)}
      </span>

      {/* Vertical Fader Rail */}
      <div className="relative flex items-center justify-center w-full h-40 py-2">
        {/* Tick marks on left & right of rail */}
        <div className="absolute inset-y-2 left-1 right-1 flex flex-col justify-between pointer-events-none">
          {[12, 6, 0, -6, -12].map((tick) => (
            <div key={tick} className="w-full flex items-center justify-between">
              <span className={`h-px w-1.5 ${tick === 0 ? 'bg-amber-400/70 w-2.5' : 'bg-neutral-700'}`} />
              <span className={`h-px w-1.5 ${tick === 0 ? 'bg-amber-400/70 w-2.5' : 'bg-neutral-700'}`} />
            </div>
          ))}
        </div>

        {/* Interactive Vertical Track */}
        <div
          ref={trackRef}
          onMouseDown={handleMouseDown}
          onDoubleClick={() => onChange(0)}
          title="Klik/seret atas-bawah untuk atur dB · Klik 2x reset ke 0 dB"
          className="relative w-2.5 h-full bg-neutral-900 border border-neutral-700/80 rounded-full cursor-ns-resize shadow-inner"
        >
          {/* Center 0 dB marker line */}
          <div className="absolute top-1/2 -left-1.5 -right-1.5 h-0.5 bg-neutral-600/80 -translate-y-1/2 pointer-events-none" />

          {/* Active Boost/Cut Level Bar from 0 dB */}
          {Math.abs(value) > 0.05 && (
            <div
              style={{ top: `${fillTopPct}%`, height: `${fillHeightPct}%` }}
              className={`absolute inset-x-0 rounded-full pointer-events-none transition-[background-color] ${
                value >= 0
                  ? 'bg-gradient-to-t from-amber-500 to-amber-300 shadow-[0_0_8px_rgba(245,158,11,0.5)]'
                  : 'bg-gradient-to-b from-cyan-500 to-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.45)]'
              }`}
            />
          )}

          {/* Physical Hardware Fader Cap */}
          <div
            style={{ top: `${thumbPercent}%` }}
            className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-3.5 rounded-sm border flex items-center justify-center transition-transform pointer-events-none ${
              isDragging
                ? 'scale-110 bg-amber-400 border-amber-200 shadow-[0_0_10px_rgba(251,191,36,0.8)]'
                : 'bg-gradient-to-b from-neutral-300 via-neutral-400 to-neutral-600 border-neutral-200/80 shadow-md'
            }`}
          >
            <span className="w-3.5 h-0.5 bg-neutral-900 rounded-full" />
          </div>
        </div>
      </div>

      {/* Frequency & Role Label */}
      <div className="text-center leading-tight">
        <span className="block text-[10px] font-bold text-white">{freq}</span>
        <span className="block text-[9px] text-neutral-500">{label}</span>
      </div>
    </div>
  );
};

// =========================================================================
// MAIN MASTERING PANEL
// =========================================================================
export const MasteringPanel: React.FC<MasteringPanelProps> = ({
  audioTracks,
  currentAudioIndex,
  onSelectTrack,
  onUpdateAudioTracks,
  onAddTrack,
  soundFxList,
  onUpdateSoundFxList,
  onAddCustomSoundFx,
  masteringConfig,
  onUpdateMasteringConfig,
  isPlaying,
  onTogglePlay,
  currentTime,
  onSeekTimeline,
  onSendToSongMakerCover,
}) => {
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<'mp3' | 'wav'>('mp3');
  const [exportScope, setExportScope] = useState<'all' | 'selected'>('all');
  const [isExportingMaster, setIsExportingMaster] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [masteredResult, setMasteredResult] = useState<{
    localPath: string;
    outputFilename: string;
    streamUrl: string;
    downloadUrl: string;
    durationSec: number;
    fileSize: number;
    format: string;
  } | null>(null);
  const [selectedTarget, setSelectedTarget] = useState<
    { kind: 'music'; index: number } | { kind: 'sfx'; id: string }
  >({ kind: 'music', index: currentAudioIndex });
  const [highlightInspector, setHighlightInspector] = useState(false);

  // Copy/Paste clipboard state for elements
  const [copiedClip, setCopiedClip] = useState<
    { kind: 'music'; track: AudioTrack } | { kind: 'sfx'; sfx: SoundFxItem } | null
  >(null);

  // Right-click Context Menu state
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    target: { kind: 'music'; index: number } | { kind: 'sfx'; id: string };
  } | null>(null);

  // Mouse Drag state for Track A1 & Track A2 (horizontal + vertical up/down lane transfer)
  const [draggedMusicIdx, setDraggedMusicIdx] = useState<number | null>(null);
  const [dropMusicIdx, setDropMusicIdx] = useState<number | null>(null);
  const [draggingSfxId, setDraggingSfxId] = useState<string | null>(null);
  const [verticalDragHint, setVerticalDragHint] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sfxInputRef = useRef<HTMLInputElement | null>(null);
  const timelineLaneRef = useRef<HTMLDivElement | null>(null);
  const inspectorRef = useRef<HTMLDivElement | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);

  const musicDragRef = useRef<{
    active: boolean;
    fromIdx: number;
    targetIdx: number | null;
    startX: number;
    startY: number;
    origLane: number;
    origOffset: number;
    laneWidth: number;
    totalDur: number;
    targetLaneDelta: number;
  } | null>(null);

  const sfxDragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origOffset: number;
    origLane: number;
    laneWidth: number;
    totalDur: number;
    moved: boolean;
    targetLaneDelta: number;
  } | null>(null);

  const notify = (msg: string) => {
    setStatusNote(msg);
    setTimeout(() => setStatusNote(null), 3200);
  };

  // All uploaded local Sound FX + any built-in ambient SFX currently active
  const timelineSfxItems = useMemo(
    () => soundFxList.filter((s) => s.type === 'custom' || !s.isSynthesized || !s.isMuted),
    [soundFxList]
  );

  // Close right-click context menu on click outside / Escape / scroll
  useEffect(() => {
    if (!contextMenu) return;
    const close = (e: MouseEvent) => {
      if (contextMenuRef.current && contextMenuRef.current.contains(e.target as Node)) return;
      setContextMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  // Keep valid selection if items change
  useEffect(() => {
    if (selectedTarget.kind === 'music') {
      if (audioTracks.length === 0 && timelineSfxItems.length > 0) {
        setSelectedTarget({ kind: 'sfx', id: timelineSfxItems[0].id });
      } else if (selectedTarget.index >= audioTracks.length && audioTracks.length > 0) {
        setSelectedTarget({ kind: 'music', index: audioTracks.length - 1 });
      }
    } else if (selectedTarget.kind === 'sfx') {
      const stillExists = soundFxList.some((s) => s.id === selectedTarget.id);
      if (!stillExists) {
        if (timelineSfxItems.length > 0) {
          setSelectedTarget({ kind: 'sfx', id: timelineSfxItems[0].id });
        } else if (audioTracks.length > 0) {
          setSelectedTarget({ kind: 'music', index: 0 });
        }
      }
    }
  }, [audioTracks.length, soundFxList, timelineSfxItems, selectedTarget]);

  // Group Music tracks by lane (0 = Track A1 Baris 1, 1 = Baris 2, etc.)
  const musicSegments = useMemo(() => {
    const laneCursors = new Map<number, number>();
    return audioTracks.map((track, idx) => {
      const lane = Math.max(0, Number(track.lane || 0));
      const effDur = getEffectiveTrackDuration(track);
      const cursor = laneCursors.get(lane) ?? Math.max(0, Number(track.startOffsetSec || 0));
      const start = cursor;
      const end = cursor + effDur;
      laneCursors.set(lane, end);
      return {
        track,
        index: idx,
        lane,
        timelineStart: start,
        timelineEnd: end,
        effectiveDuration: effDur,
      };
    });
  }, [audioTracks]);

  const musicLanes = useMemo(() => {
    const maxLane = musicSegments.reduce((mx, s) => Math.max(mx, s.lane), 0);
    const lanes: number[] = [];
    for (let l = 0; l <= maxLane; l++) {
      // Always show lane 0; show higher lanes if any track is on that lane
      if (l === 0 || musicSegments.some((s) => s.lane === l)) {
        lanes.push(l);
      }
    }
    return lanes;
  }, [musicSegments]);

  const totalMusicDuration = musicSegments.reduce((mx, s) => Math.max(mx, s.timelineEnd), 0);

  // Compute SFX segments & lanes
  const sfxSegments = useMemo(() => {
    return timelineSfxItems.map((sfx, idx) => {
      const rawDur = sfx.duration || 30;
      const effDur = sfx.isSynthesized
        ? Math.max(10, sfx.trimEndSec ? sfx.trimEndSec - (sfx.trimStartSec || 0) : Math.max(30, totalMusicDuration || 60))
        : getEffectiveTrackDuration({
            duration: rawDur,
            trimStartSec: sfx.trimStartSec,
            trimEndSec: sfx.trimEndSec,
            speed: sfx.speed,
          });
      const offset = Math.max(0, sfx.startOffsetSec || 0);
      const lane = Math.max(0, Number(sfx.lane || 0));
      return { sfx, idx, lane, rawDur, effectiveDuration: effDur, offset };
    });
  }, [timelineSfxItems, totalMusicDuration]);

  const sfxLanes = useMemo(() => {
    const uniqueLanes = Array.from(new Set(sfxSegments.map((s) => s.lane))).sort((a, b) => a - b);
    return uniqueLanes.length > 0 ? uniqueLanes : [0];
  }, [sfxSegments]);

  const totalTimelineDuration = Math.max(
    totalMusicDuration,
    sfxSegments.reduce((max, s) => Math.max(max, s.offset + s.effectiveDuration), 0),
    30
  );

  // Global playhead across timeline
  const currentSegment = musicSegments[currentAudioIndex];
  const currentClipTrimStart = currentSegment?.track.trimStartSec || 0;
  const currentClipSpeed = currentSegment?.track.speed || 1.0;
  const localElapsed = Math.max(0, (currentTime - currentClipTrimStart) / currentClipSpeed);
  const globalPlayheadSec = currentSegment
    ? Math.min(currentSegment.timelineEnd, currentSegment.timelineStart + localElapsed)
    : Math.max(0, currentTime);

  const selectedMusic = selectedTarget.kind === 'music' ? audioTracks[selectedTarget.index] || null : null;
  const selectedSfx = selectedTarget.kind === 'sfx'
    ? soundFxList.find((s) => s.id === selectedTarget.id) || null
    : null;
  const isCustomSfxSelected = Boolean(selectedSfx && !selectedSfx.isSynthesized);

  // =========================================================================
  // MOUSE DRAG HANDLERS: Horizontal + Vertical Up/Down Between Track Rows
  // =========================================================================
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      // Track A1 Music Drag (horizontal reorder + vertical up/down lane shift)
      if (musicDragRef.current?.active) {
        const drag = musicDragRef.current;
        const deltaY = e.clientY - drag.startY;
        const laneStep = Math.round(deltaY / 56);
        const nextLane = Math.max(0, drag.origLane + laneStep);
        drag.targetLaneDelta = nextLane - drag.origLane;

        if (nextLane !== drag.origLane) {
          setVerticalDragHint(
            nextLane > drag.origLane
              ? `↓ Lepas untuk memindahkan ke Baris Bawah (Track A1-${nextLane + 1})`
              : `↑ Lepas untuk memindahkan ke Baris Atas (Track A1-${nextLane + 1})`
          );
        } else {
          setVerticalDragHint(null);
        }

        const elems = document.querySelectorAll('[data-music-slot-idx]');
        let hoveredIdx: number | null = null;
        elems.forEach((el) => {
          const rect = el.getBoundingClientRect();
          if (e.clientX >= rect.left && e.clientX <= rect.right) {
            const idx = parseInt(el.getAttribute('data-music-slot-idx') || '-1', 10);
            if (idx >= 0) hoveredIdx = idx;
          }
        });
        if (hoveredIdx !== null) {
          drag.targetIdx = hoveredIdx;
          setDropMusicIdx(hoveredIdx);
        }
      }

      // Track A2 Sound FX Drag (horizontal timeline slide + vertical up/down lane shift)
      if (sfxDragRef.current) {
        const drag = sfxDragRef.current;
        const deltaX = e.clientX - drag.startX;
        const deltaY = e.clientY - drag.startY;
        if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 6) drag.moved = true;

        if (drag.moved && drag.laneWidth > 0) {
          const deltaSec = (deltaX / drag.laneWidth) * drag.totalDur;
          const nextOffset = Math.max(0, Math.round((drag.origOffset + deltaSec) * 2) / 2);

          const laneStep = Math.round(deltaY / 56);
          const nextLane = Math.max(0, drag.origLane + laneStep);
          drag.targetLaneDelta = nextLane - drag.origLane;

          if (nextLane !== drag.origLane) {
            setVerticalDragHint(
              nextLane > drag.origLane
                ? `↓ Pindah ke Baris Bawah (Track A2-${nextLane + 1})`
                : `↑ Pindah ke Baris Atas (Track A2-${nextLane + 1})`
            );
          } else {
            setVerticalDragHint(null);
          }

          onUpdateSoundFxList((prev) =>
            prev.map((s) =>
              s.id === drag.id ? { ...s, startOffsetSec: nextOffset, lane: nextLane } : s
            )
          );
        }
      }
    };

    const handleMouseUp = () => {
      if (musicDragRef.current?.active) {
        const drag = musicDragRef.current;
        const { fromIdx, targetIdx, origLane, targetLaneDelta } = drag;
        const nextLane = Math.max(0, origLane + targetLaneDelta);

        if (nextLane !== origLane) {
          onUpdateAudioTracks((prev) =>
            prev.map((t, i) => (i === fromIdx ? { ...t, lane: nextLane } : t))
          );
          setSelectedTarget({ kind: 'music', index: fromIdx });
          notify(`Klip musik dipindahkan ke Baris ${nextLane + 1}`);
        } else if (targetIdx !== null && targetIdx !== fromIdx && targetIdx >= 0 && targetIdx < audioTracks.length) {
          onUpdateAudioTracks((prev) => {
            const next = [...prev];
            const [moved] = next.splice(fromIdx, 1);
            next.splice(targetIdx, 0, moved);
            return next.map((t, i) => ({ ...t, order: i }));
          });
          onSelectTrack(targetIdx);
          setSelectedTarget({ kind: 'music', index: targetIdx });
          notify(`Posisi lagu digeser ke urutan #${targetIdx + 1}`);
        }
        musicDragRef.current = null;
        setDraggedMusicIdx(null);
        setDropMusicIdx(null);
        setVerticalDragHint(null);
      }

      if (sfxDragRef.current) {
        sfxDragRef.current = null;
        setDraggingSfxId(null);
        setVerticalDragHint(null);
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [audioTracks.length, onSelectTrack, onUpdateAudioTracks, onUpdateSoundFxList]);

  const startMusicMouseDrag = (e: React.MouseEvent, idx: number) => {
    if ((e.target as HTMLElement).closest('input, button, select')) return;
    if (e.button !== 0) return;
    setContextMenu(null);
    onSelectTrack(idx);
    setSelectedTarget({ kind: 'music', index: idx });
    const laneWidth = timelineLaneRef.current?.getBoundingClientRect().width || 700;
    musicDragRef.current = {
      active: true,
      fromIdx: idx,
      targetIdx: idx,
      startX: e.clientX,
      startY: e.clientY,
      origLane: Math.max(0, Number(audioTracks[idx]?.lane || 0)),
      origOffset: Math.max(0, Number(audioTracks[idx]?.startOffsetSec || 0)),
      laneWidth,
      totalDur: totalTimelineDuration,
      targetLaneDelta: 0,
    };
    setDraggedMusicIdx(idx);
    setDropMusicIdx(idx);
  };

  const startSfxMouseDrag = (e: React.MouseEvent, sfx: SoundFxItem) => {
    if ((e.target as HTMLElement).closest('input, button, select')) return;
    if (e.button !== 0) return;
    setContextMenu(null);
    setSelectedTarget({ kind: 'sfx', id: sfx.id });
    const laneWidth = timelineLaneRef.current?.getBoundingClientRect().width || 700;
    sfxDragRef.current = {
      id: sfx.id,
      startX: e.clientX,
      startY: e.clientY,
      origOffset: sfx.startOffsetSec || 0,
      origLane: Math.max(0, Number(sfx.lane || 0)),
      laneWidth,
      totalDur: totalTimelineDuration,
      moved: false,
      targetLaneDelta: 0,
    };
    setDraggingSfxId(sfx.id);
  };

  // Open floating right-click Context Menu on any audio/music/SFX clip
  const openClipContextMenu = (
    e: React.MouseEvent,
    target: { kind: 'music'; index: number } | { kind: 'sfx'; id: string }
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (target.kind === 'music') {
      onSelectTrack(target.index);
    }
    setSelectedTarget(target);

    // Clamp menu inside viewport
    const menuWidth = 236;
    const menuHeight = 360;
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - 12);
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - 12);
    setContextMenu({ x: Math.max(8, x), y: Math.max(8, y), target });
  };

  // Update per-track pan directly from card or inspector
  const handleMusicPanChange = (idx: number, pan: number) => {
    onUpdateAudioTracks((prev) => prev.map((t, i) => (i === idx ? { ...t, pan } : t)));
    if (idx === currentAudioIndex) {
      studioAudio.setMusicPan(pan);
    }
  };

  const handleSfxPanChange = (id: string, pan: number) => {
    const target = soundFxList.find((s) => s.id === id);
    onUpdateSoundFxList((prev) => prev.map((s) => (s.id === id ? { ...s, pan } : s)));
    if (target && !target.isMuted && isPlaying) {
      if (target.isSynthesized) studioAudio.updateSynthesizedPan(target.id, pan);
      else studioAudio.updateCustomSoundFxPan(id, pan);
    }
  };

  // Quick upload Music into Timeline A1
  const handleQuickUploadAudio = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    Array.from(files).forEach((file) => {
      const url = URL.createObjectURL(file);
      const localPath = getLocalFilePath(file);
      const track: AudioTrack = {
        id: `track_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name.replace(/\.[^/.]+$/, ''),
        url,
        localPath,
        file,
        duration: 180,
        trimStartSec: 0,
        pan: 0,
        lane: 0,
        volume: 1.0,
        isMuted: false,
        order: audioTracks.length,
      };
      const audio = new Audio();
      audio.src = url;
      let added = false;
      audio.onloadedmetadata = () => {
        if (added) return;
        added = true;
        track.duration = Math.max(1, Math.round(audio.duration) || 180);
        track.trimEndSec = track.duration;
        onAddTrack(track);
        setSelectedTarget({ kind: 'music', index: audioTracks.length });
      };
      audio.onerror = () => {
        if (added) return;
        added = true;
        onAddTrack(track);
      };
    });

    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Quick upload Sound FX into Timeline A2
  const handleQuickUploadSfx = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    // Place newly uploaded distinct SFX on next free lane if lane 0 already starts at 0
    const nextFreeLane = sfxSegments.some((s) => s.lane === 0 && s.offset < 1)
      ? Math.max(...sfxSegments.map((s) => s.lane), 0) + 1
      : 0;

    Array.from(files).forEach((file, fileOffset) => {
      const url = URL.createObjectURL(file);
      const localPath = getLocalFilePath(file);
      const sfx: SoundFxItem = {
        id: `sfx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name.replace(/\.[^/.]+$/, ''),
        type: 'custom',
        url,
        localPath,
        file,
        duration: 30,
        trimStartSec: 0,
        startOffsetSec: 0,
        lane: nextFreeLane + fileOffset,
        pan: 0,
        volume: 0.75,
        isMuted: false,
        isSynthesized: false,
      };
      const audio = new Audio();
      audio.src = url;
      let added = false;
      audio.onloadedmetadata = () => {
        if (added) return;
        added = true;
        const dur = Math.max(1, Math.round(audio.duration) || 30);
        sfx.duration = dur;
        sfx.trimEndSec = dur;
        onAddCustomSoundFx(sfx);
        setSelectedTarget({ kind: 'sfx', id: sfx.id });
        notify(`Sound FX "${sfx.name}" masuk ke Track A2 Timeline & siap diedit!`);
      };
      audio.onerror = () => {
        if (added) return;
        added = true;
        onAddCustomSoundFx(sfx);
        setSelectedTarget({ kind: 'sfx', id: sfx.id });
      };
    });

    if (sfxInputRef.current) sfxInputRef.current.value = '';
  };

  // Click on timeline ruler to move playhead
  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (totalTimelineDuration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetGlobalSec = ratio * totalTimelineDuration;

    if (musicSegments.length === 0) {
      onSeekTimeline(0, targetGlobalSec);
      return;
    }

    const hit =
      musicSegments.find((s) => targetGlobalSec >= s.timelineStart && targetGlobalSec <= s.timelineEnd) ||
      musicSegments[musicSegments.length - 1];

    const offsetWithinClip = Math.max(0, targetGlobalSec - hit.timelineStart);
    const speed = hit.track.speed || 1.0;
    const trimStart = hit.track.trimStartSec || 0;
    setSelectedTarget({ kind: 'music', index: hit.index });
    onSeekTimeline(hit.index, trimStart + offsetWithinClip * speed);
  };

  // =========================================================================
  // EDITING ACTIONS (SPLIT, DUPLICATE BESIDE, COPY/PASTE, MOVE UP/DOWN/LEFT/RIGHT, DELETE)
  // =========================================================================
  const handleSplitClip = (overrideTarget?: { kind: 'music'; index: number } | { kind: 'sfx'; id: string }) => {
    const tgt = overrideTarget || selectedTarget;

    if (tgt.kind === 'music') {
      const targetMusic = audioTracks[tgt.index];
      const seg = musicSegments[tgt.index];
      if (!targetMusic || !seg) return;

      const trimStart = targetMusic.trimStartSec || 0;
      const trimEnd =
        targetMusic.trimEndSec && targetMusic.trimEndSec > trimStart
          ? targetMusic.trimEndSec
          : targetMusic.duration;
      const speed = targetMusic.speed || 1.0;

      let splitRawSec = trimStart + Math.max(0, globalPlayheadSec - seg.timelineStart) * speed;
      if (splitRawSec <= trimStart + 0.5 || splitRawSec >= trimEnd - 0.5) {
        splitRawSec = trimStart + (trimEnd - trimStart) / 2;
      }

      if (trimEnd - trimStart < 1.2) {
        notify('Klip musik terlalu pendek untuk dipotong (minimal 1.2 detik).');
        return;
      }

      const part1: AudioTrack = {
        ...targetMusic,
        name: `${targetMusic.name} (Bag. 1)`,
        trimStartSec: Number(trimStart.toFixed(1)),
        trimEndSec: Number(splitRawSec.toFixed(1)),
      };
      const part2: AudioTrack = {
        ...targetMusic,
        id: `track_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: `${targetMusic.name} (Bag. 2)`,
        trimStartSec: Number(splitRawSec.toFixed(1)),
        trimEndSec: Number(trimEnd.toFixed(1)),
      };

      onUpdateAudioTracks((prev) => {
        const next = [...prev];
        next.splice(tgt.index, 1, part1, part2);
        return next.map((t, i) => ({ ...t, order: i }));
      });
      notify(`Musik dipotong di ${formatSecondsToTime(splitRawSec)} menjadi 2 bagian di sebelahnya!`);
      return;
    }

    if (tgt.kind === 'sfx') {
      const targetSfx = soundFxList.find((s) => s.id === tgt.id);
      if (!targetSfx) return;
      if (targetSfx.isSynthesized) {
        notify('Efek suara sintetis tidak dapat dipotong. Upload SFX lokal agar bisa di-Split / Trim.');
        return;
      }
      const rawDur = targetSfx.duration || 30;
      const trimStart = targetSfx.trimStartSec || 0;
      const trimEnd = targetSfx.trimEndSec && targetSfx.trimEndSec > trimStart ? targetSfx.trimEndSec : rawDur;
      if (trimEnd - trimStart < 1.2) {
        notify('Klip Sound FX terlalu pendek untuk dipotong (minimal 1.2 detik).');
        return;
      }
      const midSec = trimStart + (trimEnd - trimStart) / 2;

      const sfxPart1: SoundFxItem = {
        ...targetSfx,
        name: `${targetSfx.name} (Bag. 1)`,
        duration: rawDur,
        trimStartSec: Number(trimStart.toFixed(1)),
        trimEndSec: Number(midSec.toFixed(1)),
      };
      const sfxPart2: SoundFxItem = {
        ...targetSfx,
        id: `sfx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: `${targetSfx.name} (Bag. 2)`,
        duration: rawDur,
        trimStartSec: Number(midSec.toFixed(1)),
        trimEndSec: Number(trimEnd.toFixed(1)),
        lane: targetSfx.lane ?? 0,
        startOffsetSec: Number(
          ((targetSfx.startOffsetSec || 0) + (midSec - trimStart) / (targetSfx.speed || 1)).toFixed(1)
        ),
      };

      onUpdateSoundFxList((prev) => {
        const sfxIdx = prev.findIndex((s) => s.id === targetSfx.id);
        if (sfxIdx === -1) return prev;
        const next = [...prev];
        next.splice(sfxIdx, 1, sfxPart1, sfxPart2);
        return next;
      });
      notify(`Sound FX "${targetSfx.name}" dipotong menjadi 2 bagian bersebelahan!`);
    }
  };

  // Duplicate selected clip RIGHT BESIDE IT (di sebelahnya, pada baris/lane yang sama!)
  const handleDuplicateClip = (overrideTarget?: { kind: 'music'; index: number } | { kind: 'sfx'; id: string }) => {
    const tgt = overrideTarget || selectedTarget;

    if (tgt.kind === 'music') {
      const targetMusic = audioTracks[tgt.index];
      if (!targetMusic) return;
      const clone: AudioTrack = {
        ...targetMusic,
        id: `track_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: `${targetMusic.name} (Copy)`,
        lane: targetMusic.lane ?? 0,
      };
      onUpdateAudioTracks((prev) => {
        const next = [...prev];
        next.splice(tgt.index + 1, 0, clone);
        return next.map((t, i) => ({ ...t, order: i }));
      });
      onSelectTrack(tgt.index + 1);
      setSelectedTarget({ kind: 'music', index: tgt.index + 1 });
      notify(`Musik "${targetMusic.name}" diduplikat di sebelahnya!`);
      return;
    }

    if (tgt.kind === 'sfx') {
      const targetSfx = soundFxList.find((s) => s.id === tgt.id);
      if (!targetSfx) return;

      const segInfo = sfxSegments.find((s) => s.sfx.id === targetSfx.id);
      const clipEffDur = segInfo?.effectiveDuration || 30;
      const baseOffset = Math.max(0, targetSfx.startOffsetSec || 0);
      const targetLane = Math.max(0, Number(targetSfx.lane ?? 0));

      // Place duplicate immediately beside the original on the EXACT SAME lane!
      const besideOffset = Number((baseOffset + clipEffDur).toFixed(1));

      const clone: SoundFxItem = {
        ...targetSfx,
        id: `sfx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: `${targetSfx.name} (Copy)`,
        lane: targetLane,
        startOffsetSec: besideOffset,
        duration: targetSfx.duration || (targetSfx.isSynthesized ? clipEffDur : 30),
        trimStartSec: targetSfx.trimStartSec ?? 0,
        trimEndSec: targetSfx.trimEndSec ?? (targetSfx.duration || clipEffDur),
        isMuted: targetSfx.isMuted,
      };

      onUpdateSoundFxList((prev) => {
        const idx = prev.findIndex((s) => s.id === targetSfx.id);
        const next = [...prev];
        next.splice(idx + 1, 0, clone);
        return next;
      });
      setSelectedTarget({ kind: 'sfx', id: clone.id });
      notify(`"${targetSfx.name}" diduplikat tepat di sebelahnya (Track A2 Baris ${targetLane + 1})!`);
    }
  };

  // Copy & Paste helper
  const handleCopyClip = (overrideTarget?: { kind: 'music'; index: number } | { kind: 'sfx'; id: string }) => {
    const tgt = overrideTarget || selectedTarget;
    if (tgt.kind === 'music' && audioTracks[tgt.index]) {
      setCopiedClip({ kind: 'music', track: { ...audioTracks[tgt.index] } });
      notify(`"${audioTracks[tgt.index].name}" disalin ke clipboard!`);
    } else if (tgt.kind === 'sfx') {
      const sfx = soundFxList.find((s) => s.id === tgt.id);
      if (sfx) {
        setCopiedClip({ kind: 'sfx', sfx: { ...sfx } });
        notify(`"${sfx.name}" disalin ke clipboard!`);
      }
    }
  };

  const handlePasteClip = (overrideTarget?: { kind: 'music'; index: number } | { kind: 'sfx'; id: string }) => {
    if (!copiedClip) return;
    const tgt = overrideTarget || selectedTarget;

    if (copiedClip.kind === 'music') {
      const insertAt = tgt.kind === 'music' ? tgt.index + 1 : audioTracks.length;
      const targetLane = tgt.kind === 'music' ? (audioTracks[tgt.index]?.lane ?? 0) : (copiedClip.track.lane ?? 0);
      const clone: AudioTrack = {
        ...copiedClip.track,
        id: `track_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: `${copiedClip.track.name} (Paste)`,
        lane: targetLane,
      };
      onUpdateAudioTracks((prev) => {
        const next = [...prev];
        next.splice(insertAt, 0, clone);
        return next.map((t, i) => ({ ...t, order: i }));
      });
      onSelectTrack(insertAt);
      setSelectedTarget({ kind: 'music', index: insertAt });
      notify(`Musik ditempel di sebelahnya!`);
    } else if (copiedClip.kind === 'sfx') {
      const refSfx = tgt.kind === 'sfx' ? soundFxList.find((s) => s.id === tgt.id) : null;
      const refSeg = refSfx ? sfxSegments.find((s) => s.sfx.id === refSfx.id) : null;
      const besideOffset = refSeg
        ? Number((refSeg.offset + refSeg.effectiveDuration).toFixed(1))
        : Number(((copiedClip.sfx.startOffsetSec || 0) + (copiedClip.sfx.duration || 30)).toFixed(1));
      const targetLane = refSfx ? Math.max(0, refSfx.lane ?? 0) : Math.max(0, copiedClip.sfx.lane ?? 0);

      const clone: SoundFxItem = {
        ...copiedClip.sfx,
        id: `sfx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: `${copiedClip.sfx.name} (Paste)`,
        lane: targetLane,
        startOffsetSec: besideOffset,
      };
      onUpdateSoundFxList((prev) => [...prev, clone]);
      setSelectedTarget({ kind: 'sfx', id: clone.id });
      notify(`Sound FX ditempel di sebelahnya (Baris ${targetLane + 1})!`);
    }
  };

  // Move clip UP (-1) or DOWN (+1) between vertical rows/lanes
  const handleMoveLaneVertical = (
    dir: -1 | 1,
    overrideTarget?: { kind: 'music'; index: number } | { kind: 'sfx'; id: string }
  ) => {
    const tgt = overrideTarget || selectedTarget;
    if (tgt.kind === 'music') {
      const item = audioTracks[tgt.index];
      if (!item) return;
      const currLane = Math.max(0, Number(item.lane || 0));
      const nextLane = Math.max(0, currLane + dir);
      if (nextLane === currLane) {
        notify('Elemen sudah berada di baris paling atas.');
        return;
      }
      onUpdateAudioTracks((prev) =>
        prev.map((t, i) => (i === tgt.index ? { ...t, lane: nextLane } : t))
      );
      notify(`Musik "${item.name}" dipindah ke Baris ${nextLane + 1} (${dir > 0 ? 'Bawah' : 'Atas'}).`);
      return;
    }

    if (tgt.kind === 'sfx') {
      const item = soundFxList.find((s) => s.id === tgt.id);
      if (!item) return;
      const currLane = Math.max(0, Number(item.lane || 0));
      const nextLane = Math.max(0, currLane + dir);
      if (nextLane === currLane) {
        notify('Elemen sudah berada di baris paling atas.');
        return;
      }
      onUpdateSoundFxList((prev) =>
        prev.map((s) => (s.id === item.id ? { ...s, lane: nextLane } : s))
      );
      notify(`Sound FX "${item.name}" dipindah ke Baris ${nextLane + 1} (${dir > 0 ? 'Bawah' : 'Atas'}).`);
    }
  };

  // Move clip left / right
  const handleMoveClip = (
    dir: -1 | 1,
    overrideTarget?: { kind: 'music'; index: number } | { kind: 'sfx'; id: string }
  ) => {
    const tgt = overrideTarget || selectedTarget;
    if (tgt.kind === 'music') {
      const idx = tgt.index;
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= audioTracks.length) return;
      onUpdateAudioTracks((prev) => {
        const next = [...prev];
        const [moved] = next.splice(idx, 1);
        next.splice(targetIdx, 0, moved);
        return next.map((t, i) => ({ ...t, order: i }));
      });
      onSelectTrack(targetIdx);
      setSelectedTarget({ kind: 'music', index: targetIdx });
      return;
    }

    if (tgt.kind === 'sfx') {
      const item = soundFxList.find((s) => s.id === tgt.id);
      if (!item) return;
      const currentOffset = item.startOffsetSec || 0;
      const nextOffset = Math.max(0, Number((currentOffset + dir * 2).toFixed(1)));
      onUpdateSoundFxList((prev) =>
        prev.map((s) => (s.id === item.id ? { ...s, startOffsetSec: nextOffset } : s))
      );
    }
  };

  // Delete clip
  const handleDeleteClip = (overrideTarget?: { kind: 'music'; index: number } | { kind: 'sfx'; id: string }) => {
    const tgt = overrideTarget || selectedTarget;
    if (tgt.kind === 'music') {
      const idx = tgt.index;
      onUpdateAudioTracks((prev) => prev.filter((_, i) => i !== idx));
      const nextIdx = Math.max(0, idx - 1);
      onSelectTrack(nextIdx);
      setSelectedTarget({ kind: 'music', index: nextIdx });
      notify('Klip musik dihapus dari timeline.');
      return;
    }

    if (tgt.kind === 'sfx') {
      const item = soundFxList.find((s) => s.id === tgt.id);
      if (!item) return;
      if (item.isSynthesized && soundFxList.filter((s) => s.type === item.type).length === 1) {
        studioAudio.stopSynthesizedSound(item.id);
        studioAudio.stopSynthesizedSound(item.type);
        onUpdateSoundFxList((prev) => prev.map((s) => (s.id === item.id ? { ...s, isMuted: true } : s)));
        notify(`Efek sintetis "${item.name}" dinonaktifkan.`);
      } else {
        studioAudio.stopSynthesizedSound(item.id);
        studioAudio.disposeCustomSoundFx(item.id);
        onUpdateSoundFxList((prev) => prev.filter((s) => s.id !== item.id));
        if (audioTracks.length > 0) setSelectedTarget({ kind: 'music', index: 0 });
        notify(`Sound FX "${item.name}" dihapus dari timeline.`);
      }
    }
  };

  const handleUpdateSelectedMusic = (updates: Partial<AudioTrack>) => {
    if (!selectedMusic) return;
    const idx = selectedTarget.kind === 'music' ? selectedTarget.index : currentAudioIndex;
    onUpdateAudioTracks((prev) => prev.map((t, i) => (i === idx ? { ...t, ...updates } : t)));
  };

  const handleUpdateSelectedSfx = (updates: Partial<SoundFxItem>) => {
    if (!selectedSfx) return;
    const nextItem = { ...selectedSfx, ...updates };
    onUpdateSoundFxList((prev) => prev.map((s) => (s.id === selectedSfx.id ? nextItem : s)));
  };

  const applyPreset = (presetKey: Exclude<MasteringEqPreset, 'custom'>) => {
    const p = EQ_PRESETS[presetKey];
    onUpdateMasteringConfig({
      enabled: true,
      preset: presetKey,
      eq31: p.eq31,
      eq62: p.eq62,
      eq125: p.eq125,
      eq250: p.eq250,
      eq500: p.eq500,
      eq1000: p.eq1000,
      eq2000: p.eq2000,
      eq4000: p.eq4000,
      eq8000: p.eq8000,
      eq16000: p.eq16000,
      stereoWidth: p.stereoWidth,
    });
  };

  const stageClipIfNeeded = async (clip: {
    name: string;
    localPath?: string;
    file?: File;
    url?: string;
  }): Promise<string> => {
    if (clip.localPath && clip.localPath.trim()) return clip.localPath.trim();
    const rawName = /\.(mp3|wav|m4a|flac|ogg|aac)$/i.test(clip.name)
      ? clip.name
      : `${clip.name || 'audio'}.mp3`;
    let payload: Blob | null = clip.file || null;
    if (!payload && clip.url) {
      const resp = await fetch(clip.url);
      if (resp.ok) payload = await resp.blob();
    }
    if (!payload) {
      throw new Error(`Audio "${clip.name}" belum tersedia di disk lokal untuk diexport.`);
    }
    const stageResp = await fetch(`/api/ffmpeg/stage-file?filename=${encodeURIComponent(rawName)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Filename': encodeURIComponent(rawName),
      },
      body: payload,
    });
    const stageData = await stageResp.json();
    if (!stageResp.ok || !stageData?.success || !stageData?.localPath) {
      throw new Error(stageData?.error || `Gagal menyiapkan file "${clip.name}" untuk mastering.`);
    }
    return stageData.localPath;
  };

  const triggerMasteredDownload = async (downloadUrl: string, filename: string, fmt: string) => {
    const resp = await fetch(downloadUrl);
    if (!resp.ok) throw new Error(`Gagal mengunduh file hasil mastering (HTTP ${resp.status}).`);
    const buf = await resp.arrayBuffer();
    if (!buf || buf.byteLength < 512) throw new Error('File hasil mastering kosong.');
    const mime = fmt === 'wav' ? 'audio/wav' : 'audio/mpeg';
    const blobUrl = URL.createObjectURL(new Blob([buf], { type: mime }));
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
  };

  const handleExportMasteredAudio = async () => {
    setExportError(null);
    const activeMusicList =
      exportScope === 'selected' && selectedMusic
        ? [selectedMusic]
        : audioTracks.filter((t) => !t.isMuted);
    const activeCustomSfx =
      exportScope === 'selected'
        ? []
        : soundFxList.filter((s) => !s.isMuted && !s.isSynthesized);

    if (activeMusicList.length === 0 && activeCustomSfx.length === 0) {
      setExportError('Belum ada lagu aktif di Timeline Mastering untuk diexport/didownload.');
      return;
    }

    setIsExportingMaster(true);
    try {
      const preparedTracks = [];
      for (const tr of activeMusicList) {
        const lp = await stageClipIfNeeded(tr);
        preparedTracks.push({
          localPath: lp,
          name: tr.name,
          duration: tr.duration,
          trimStartSec: tr.trimStartSec ?? 0,
          trimEndSec: tr.trimEndSec,
          fadeInSec: tr.fadeInSec ?? 0,
          fadeOutSec: tr.fadeOutSec ?? 0,
          volume: tr.volume ?? 1.0,
          pan: tr.pan ?? 0,
          speed: tr.speed ?? 1.0,
          lane: tr.lane ?? 0,
          startOffsetSec: tr.startOffsetSec ?? 0,
          isMuted: false,
        });
      }

      const preparedSfx = [];
      for (const sfx of activeCustomSfx) {
        const lp = await stageClipIfNeeded(sfx);
        preparedSfx.push({
          localPath: lp,
          name: sfx.name,
          duration: sfx.duration || 30,
          trimStartSec: sfx.trimStartSec ?? 0,
          trimEndSec: sfx.trimEndSec,
          fadeInSec: sfx.fadeInSec ?? 0,
          fadeOutSec: sfx.fadeOutSec ?? 0,
          volume: sfx.volume ?? 0.75,
          pan: sfx.pan ?? 0,
          speed: sfx.speed ?? 1.0,
          startOffsetSec: sfx.startOffsetSec ?? 0,
          isMuted: false,
          isSynthesized: false,
        });
      }

      const baseOutputName =
        exportScope === 'selected' && selectedMusic
          ? selectedMusic.name
          : activeMusicList[0]?.name || activeCustomSfx[0]?.name || 'mastered_mix';

      const resp = await fetch('/api/mastering/export-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tracks: preparedTracks,
          soundFx: preparedSfx,
          masteringConfig,
          outputFormat: exportFormat,
          outputName: baseOutputName,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success || !data?.downloadUrl) {
        throw new Error(data?.error || 'Gagal merender lagu hasil mastering.');
      }

      setMasteredResult({
        localPath: data.localPath,
        outputFilename: data.outputFilename,
        streamUrl: data.streamUrl,
        downloadUrl: data.downloadUrl,
        durationSec: data.durationSec || 0,
        fileSize: data.fileSize || 0,
        format: data.format || exportFormat,
      });

      await triggerMasteredDownload(data.downloadUrl, data.outputFilename, data.format || exportFormat);
      notify(`Lagu hasil Mastering (${(data.format || exportFormat).toUpperCase()}) berhasil dirender & didownload!`);
    } catch (err: unknown) {
      setExportError(err instanceof Error ? err.message : 'Gagal mengexport audio hasil mastering.');
    } finally {
      setIsExportingMaster(false);
    }
  };

  const playheadPercent =
    totalTimelineDuration > 0
      ? Math.min(100, Math.max(0, (globalPlayheadSec / totalTimelineDuration) * 100))
      : 0;

  const customSfxCount = soundFxList.filter((s) => s.type === 'custom' || !s.isSynthesized).length;
  const activeAmbientCount = soundFxList.filter((s) => s.isSynthesized && !s.isMuted).length;

  // Resolve target item for Context Menu rendering
  const ctxTarget = contextMenu?.target;
  const ctxMusic = ctxTarget?.kind === 'music' ? audioTracks[ctxTarget.index] || null : null;
  const ctxSfx =
    ctxTarget?.kind === 'sfx' ? soundFxList.find((s) => s.id === ctxTarget.id) || null : null;

  return (
    <div className="flex flex-col gap-5 p-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <Sliders className="w-5 h-5 text-amber-400" />
            <span>Mastering Studio &amp; Timeline Audio + Sound FX</span>
          </h2>
          <p className="text-xs text-neutral-400 mt-1">
            Seret klip ke kiri/kanan atau atas/bawah dengan mouse · <strong>Klik Kanan</strong> pada elemen untuk Edit, Duplikat (muncul di sebelahnya), Split, Copy/Paste &amp; Pindah Baris.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            multiple
            className="hidden"
            onChange={handleQuickUploadAudio}
          />
          <input
            ref={sfxInputRef}
            type="file"
            accept="audio/*"
            multiple
            className="hidden"
            onChange={handleQuickUploadSfx}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-xs font-semibold rounded-lg border border-neutral-700 transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-amber-400" />
            <span>Tambah Musik</span>
          </button>

          <button
            onClick={() => sfxInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 text-xs font-semibold rounded-lg border border-cyan-500/35 transition-colors"
          >
            <Upload className="w-3.5 h-3.5 text-cyan-400" />
            <span>Tambah Sound FX</span>
          </button>

          <button
            onClick={() => onUpdateMasteringConfig({ enabled: !masteringConfig.enabled })}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-all ${
              masteringConfig.enabled
                ? 'bg-emerald-500 text-neutral-950 border-emerald-400 shadow-sm'
                : 'bg-neutral-900 text-neutral-400 border-neutral-700 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Mastering Master: {masteringConfig.enabled ? 'ON' : 'OFF'}</span>
          </button>

          {/* Export & Download Hasil Mastering Controls */}
          <div className="flex items-center gap-1.5 pl-2 border-l border-neutral-800">
            <select
              value={exportScope}
              onChange={(e) => setExportScope(e.target.value as 'all' | 'selected')}
              className="px-2 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-[11px] font-semibold text-neutral-200 focus:outline-none"
              title="Pilih cakupan audio yang akan didownload"
            >
              <option value="all">Semua Track Mix</option>
              <option value="selected" disabled={!selectedMusic}>
                Lagu Terpilih Saja
              </option>
            </select>
            <select
              value={exportFormat}
              onChange={(e) => setExportFormat(e.target.value as 'mp3' | 'wav')}
              className="px-2 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-[11px] font-mono font-bold text-neutral-200 focus:outline-none"
              title="Format audio download hasil mastering"
            >
              <option value="mp3">MP3 320k</option>
              <option value="wav">WAV 16-bit</option>
            </select>
            <button
              type="button"
              disabled={isExportingMaster || (audioTracks.length === 0 && customSfxCount === 0)}
              onClick={handleExportMasteredAudio}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-45 text-neutral-950 text-xs font-extrabold rounded-lg shadow-md shadow-emerald-500/20 transition-all"
              title="Render seluruh pengaturan EQ 10-Band, Trim, Speed, Volume, Pan & Sound FX lalu download lagu"
            >
              {isExportingMaster ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Merender Mastering...</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Hasil Mastering</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <div
        className={`px-3.5 py-2 rounded-lg border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
          masteringConfig.enabled
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
            : 'bg-neutral-900 border-neutral-800 text-neutral-300'
        }`}
      >
        <span>
          {masteringConfig.enabled ? (
            <>
              <strong className="text-emerald-300">Mastering ON (Manual 1 Loop):</strong> Atur posisi Audio &amp; Audio FX manual sepanjang{' '}
              <strong className="text-white font-mono">1 Loop ({formatSecondsToTime(totalMusicDuration > 0 ? totalMusicDuration : totalTimelineDuration)})</strong>
              {' '}(total durasi audio). Saat Render, 1 loop ini otomatis di-looping penuh ke Target Durasi.
            </>
          ) : (
            <>
              <strong className="text-amber-300">Mastering OFF (Auto-Loop Penuh):</strong> Semua Audio &amp; Audio FX aktif otomatis looping terus-menerus sepanjang Target Durasi Render. Aktifkan Mastering Master jika ingin mengatur posisi manual dalam 1 loop.
            </>
          )}
        </span>
      </div>

      {exportError && (
        <div className="px-3.5 py-2 bg-red-500/15 border border-red-500/40 rounded-lg text-xs text-red-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{exportError}</span>
        </div>
      )}

      {masteredResult && (
        <div className="p-3.5 bg-emerald-950/25 border border-emerald-500/40 rounded-xl flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-xs font-extrabold text-emerald-200 truncate">
                Hasil Mastering Siap: {masteredResult.outputFilename}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-700 text-[10px] font-mono text-neutral-300">
                {formatSecondsToTime(masteredResult.durationSec)} · {(masteredResult.fileSize / (1024 * 1024)).toFixed(2)} MB · {masteredResult.format.toUpperCase()}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  triggerMasteredDownload(
                    masteredResult.downloadUrl,
                    masteredResult.outputFilename,
                    masteredResult.format
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-extrabold flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Lagi ({masteredResult.format.toUpperCase()})</span>
              </button>
              {onSendToSongMakerCover && (
                <button
                  type="button"
                  onClick={() =>
                    onSendToSongMakerCover({
                      localPath: masteredResult.localPath,
                      filename: masteredResult.outputFilename,
                      streamUrl: masteredResult.streamUrl,
                      durationSec: masteredResult.durationSec,
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-500/40 text-fuchsia-200 text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <Disc3 className="w-3.5 h-3.5" />
                  <span>Kirim ke Buat Cover</span>
                </button>
              )}
            </div>
          </div>
          <audio controls src={masteredResult.streamUrl} className="w-full h-8" />
        </div>
      )}

      {statusNote && (
        <div className="px-3.5 py-2 bg-emerald-500/15 border border-emerald-500/40 rounded-lg text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusNote}</span>
        </div>
      )}

      {/* ================================================================= */}
      {/* SECTION 1: INTERACTIVE TIMELINE + RIGHT-CLICK MENU + PANNING      */}
      {/* ================================================================= */}
      <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-xl flex flex-col gap-3">
        {/* Timeline Transport & Editing Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-neutral-800">
          <div className="flex items-center gap-2">
            <button
              onClick={onTogglePlay}
              disabled={audioTracks.length === 0 && timelineSfxItems.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-neutral-950 font-bold text-xs rounded-lg transition-colors"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-neutral-950" />}
              <span>{isPlaying ? 'Stop / Pause Preview' : 'Play Preview'}</span>
            </button>

            <button
              onClick={() => audioTracks.length > 0 && onSeekTimeline(0, audioTracks[0].trimStartSec || 0)}
              disabled={audioTracks.length === 0}
              className="p-1.5 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40 text-neutral-300 rounded-lg"
              title="Kembali ke awal timeline (00:00)"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <span className="font-mono text-xs text-neutral-200 px-2 py-1 bg-neutral-950 border border-neutral-800 rounded">
              {formatSecondsToTime(globalPlayheadSec)}{' '}
              <span className="text-neutral-500">/ {formatSecondsToTime(totalTimelineDuration)}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => handleSplitClip()}
              disabled={!selectedMusic && !isCustomSfxSelected}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-neutral-800 hover:bg-amber-500 hover:text-neutral-950 disabled:opacity-40 text-neutral-100 text-xs font-semibold rounded-lg border border-neutral-700 transition-colors"
              title="Potong klip audio / Sound FX menjadi 2 bagian"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Potong (Split)</span>
            </button>

            <button
              onClick={() => handleDuplicateClip()}
              disabled={!selectedMusic && !selectedSfx}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-neutral-800 hover:bg-cyan-500 hover:text-neutral-950 disabled:opacity-40 text-neutral-100 text-xs font-semibold rounded-lg border border-neutral-700 transition-colors"
              title="Duplikat klip terpilih (muncul di sebelahnya)"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Duplikat</span>
            </button>

            <button
              onClick={() => handleMoveLaneVertical(-1)}
              disabled={!selectedMusic && !selectedSfx}
              className="p-1.5 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-30 text-neutral-300 rounded-lg border border-neutral-700"
              title="Pindah ke Baris Atas"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => handleMoveLaneVertical(1)}
              disabled={!selectedMusic && !selectedSfx}
              className="p-1.5 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-30 text-neutral-300 rounded-lg border border-neutral-700"
              title="Pindah ke Baris Bawah"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => handleMoveClip(-1)}
              disabled={!selectedMusic && !selectedSfx}
              className="p-1.5 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-30 text-neutral-300 rounded-lg border border-neutral-700"
              title="Geser ke kiri"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => handleMoveClip(1)}
              disabled={!selectedMusic && !selectedSfx}
              className="p-1.5 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-30 text-neutral-300 rounded-lg border border-neutral-700"
              title="Geser ke kanan"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => handleDeleteClip()}
              disabled={!selectedMusic && !selectedSfx}
              className="p-1.5 bg-neutral-800 hover:bg-red-600 hover:text-white disabled:opacity-30 text-neutral-400 rounded-lg border border-neutral-700 transition-colors"
              title="Hapus klip"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>

            <div className="flex items-center gap-1 pl-2 ml-1 border-l border-neutral-800">
              <button
                onClick={() => setTimelineZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                className="p-1 text-neutral-400 hover:text-white"
                title="Perkecil Timeline"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[10px] font-mono text-neutral-400 w-8 text-center">{timelineZoom}x</span>
              <button
                onClick={() => setTimelineZoom((z) => Math.min(6, Number((z + 0.5).toFixed(1))))}
                className="p-1 text-neutral-400 hover:text-white"
                title="Perbesar Timeline"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {verticalDragHint && (
          <div className="px-3 py-1.5 bg-amber-500/15 border border-amber-500/40 rounded-lg text-[11px] font-semibold text-amber-300 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" />
            <span>{verticalDragHint}</span>
          </div>
        )}

        {/* Scrollable Multi-Track Timeline */}
        <div className="overflow-x-auto bg-neutral-950 border border-neutral-800 rounded-lg p-3">
          {audioTracks.length === 0 && timelineSfxItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-neutral-500 flex flex-col items-center gap-2">
              <Music className="w-7 h-7 text-neutral-700" />
              <span>
                Timeline masih kosong. Upload Musik atau Sound FX di Studio Workspace atau klik <strong>Tambah Musik / Tambah Sound FX</strong> di atas.
              </span>
            </div>
          ) : (
            <div
              ref={timelineLaneRef}
              style={{ width: `${timelineZoom * 100}%`, minWidth: '100%' }}
              className="relative select-none flex flex-col gap-3"
            >
              {/* Time Ruler */}
              <div
                onClick={handleTimelineClick}
                className="h-6 border-b border-neutral-800 flex items-center justify-between text-[10px] font-mono text-neutral-500 cursor-pointer hover:bg-neutral-900/50 px-1"
                title="Klik untuk memindahkan garis Playhead"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((mark) => (
                  <span key={mark}>{formatSecondsToTime(totalTimelineDuration * mark)}</span>
                ))}
              </div>

              {/* TRACK A1: Musik Utama (Multi-Lane Horizontal Side-by-Side + Right-Click Menu + Pan) */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono text-amber-400/90 px-1">
                  <span>TRACK A1 · MUSIK UTAMA ({audioTracks.length} Elemen · {musicLanes.length} Baris)</span>
                  <span className="text-neutral-500">Klik Kanan = Menu Edit/Duplikat/Split · Drag atas/bawah = Pindah Baris</span>
                </div>

                {audioTracks.length === 0 ? (
                  <div className="h-14 rounded-lg border border-dashed border-neutral-800 flex items-center justify-center text-[11px] text-neutral-600">
                    Belum ada lagu musik di Track A1
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {musicLanes.map((laneNum) => {
                      const laneClips = musicSegments.filter((s) => s.lane === laneNum);
                      return (
                        <div
                          key={`music-lane-${laneNum}`}
                          className="relative min-h-[6.2rem] flex items-stretch gap-1.5 p-1 bg-neutral-900/35 rounded-lg border border-neutral-800/60"
                        >
                          {musicLanes.length > 1 && (
                            <span className="absolute -left-0.5 top-1 text-[8px] font-mono px-1 py-0.5 bg-amber-500/20 text-amber-300 rounded-r z-10 pointer-events-none">
                              A1-{laneNum + 1}
                            </span>
                          )}
                          {laneClips.map((seg) => {
                            const denom = totalTimelineDuration > 0 ? totalTimelineDuration : totalMusicDuration || 1;
                            const widthPct = Math.max(16, (seg.effectiveDuration / denom) * 100);
                            const isSelected = selectedTarget.kind === 'music' && selectedTarget.index === seg.index;
                            const isDragged = draggedMusicIdx === seg.index;
                            const isDropTarget =
                              dropMusicIdx === seg.index && draggedMusicIdx !== null && draggedMusicIdx !== seg.index;
                            const pan = seg.track.pan ?? 0;

                            return (
                              <div
                                key={seg.track.id}
                                data-music-slot-idx={seg.index}
                                onMouseDown={(e) => startMusicMouseDrag(e, seg.index)}
                                onContextMenu={(e) => openClipContextMenu(e, { kind: 'music', index: seg.index })}
                                style={{ width: `${widthPct}%`, minWidth: '165px' }}
                                className={`rounded-lg p-2 flex flex-col justify-between gap-1.5 overflow-hidden border transition-all ${
                                  isDragged
                                    ? 'cursor-grabbing scale-[1.02] ring-2 ring-amber-400 z-20 opacity-90'
                                    : 'cursor-grab'
                                } ${
                                  isDropTarget
                                    ? 'border-emerald-400 ring-2 ring-emerald-400/70'
                                    : seg.track.isMuted
                                    ? 'bg-neutral-900/70 border-neutral-800 opacity-55'
                                    : isSelected
                                    ? 'bg-gradient-to-b from-amber-500/25 to-amber-600/15 border-amber-400 shadow-md'
                                    : 'bg-cyan-500/10 border-cyan-500/30 hover:border-cyan-400/70'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <div className="flex items-center gap-1 min-w-0">
                                    <GripVertical className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                                    <span className="text-[11px] font-bold text-white truncate">
                                      {seg.index + 1}. {seg.track.name}
                                    </span>
                                  </div>
                                  <span className="text-[9px] font-mono text-neutral-300 shrink-0">
                                    {formatSecondsToTime(seg.effectiveDuration)}
                                  </span>
                                </div>

                                {/* Embedded Stereo Panning (L / R Balance) */}
                                <div
                                  className="flex items-center gap-1.5 px-1.5 py-1 bg-neutral-950/75 border border-neutral-800/80 rounded"
                                  onMouseDown={(e) => e.stopPropagation()}
                                >
                                  <span className="text-[9px] font-mono text-cyan-300 font-bold shrink-0">L</span>
                                  <input
                                    type="range"
                                    min={-1}
                                    max={1}
                                    step={0.05}
                                    value={pan}
                                    onChange={(e) => handleMusicPanChange(seg.index, parseFloat(e.target.value))}
                                    className="w-full h-1 accent-cyan-400 cursor-pointer"
                                    title="Stereo Panning (L / R Balance) untuk lagu ini"
                                  />
                                  <span className="text-[9px] font-mono text-amber-300 font-bold shrink-0">R</span>
                                  <button
                                    type="button"
                                    onClick={() => handleMusicPanChange(seg.index, 0)}
                                    className="text-[9px] font-mono px-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 min-w-[28px] text-center"
                                    title="Reset Balance ke Center (0%)"
                                  >
                                    {formatPanLabel(pan)}
                                  </button>
                                </div>

                                <div className="flex items-center justify-between text-[9px] font-mono text-neutral-400">
                                  <span>Vol {Math.round(seg.track.volume * 100)}%</span>
                                  <span>{seg.track.isMuted ? 'MUTE' : `${seg.track.speed || 1}x`}</span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* TRACK A2: Sound FX & Suara Alam (Same-Lane Side-by-Side + Vertical Up/Down Lanes + Right-Click Menu) */}
              <div className="flex flex-col gap-1.5 pt-2 border-t border-neutral-900">
                <div className="flex items-center justify-between text-[10px] font-mono text-emerald-400/90 px-1">
                  <span>
                    TRACK A2 · SOUND FX &amp; AMBIENT ({customSfxCount} Upload · {activeAmbientCount} Ambient · {sfxLanes.length} Baris)
                  </span>
                  <span className="text-neutral-500">Duplikat muncul di sebelahnya · Drag atas/bawah pindah baris · Klik Kanan = Menu</span>
                </div>

                {sfxSegments.length === 0 ? (
                  <div className="h-12 rounded-lg border border-dashed border-neutral-800/80 flex items-center justify-center text-[11px] text-neutral-600">
                    Upload Sound FX lokal atau aktifkan Efek Suara Alam untuk mengedit &amp; menggeser di Track A2
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {sfxLanes.map((laneNum) => {
                      const clipsInLane = sfxSegments.filter((s) => s.lane === laneNum);
                      return (
                        <div
                          key={`sfx-lane-${laneNum}`}
                          className="relative w-full h-[94px] bg-neutral-900/45 border border-neutral-800/70 rounded-lg overflow-hidden"
                        >
                          {sfxLanes.length > 1 && (
                            <span className="absolute left-0 top-1 text-[8px] font-mono px-1 py-0.5 bg-emerald-500/20 text-emerald-300 rounded-r z-10 pointer-events-none">
                              A2-{laneNum + 1}
                            </span>
                          )}

                          {clipsInLane.map(({ sfx, effectiveDuration, offset }) => {
                            const isSelected = selectedTarget.kind === 'sfx' && selectedTarget.id === sfx.id;
                            const isDragging = draggingSfxId === sfx.id;
                            const pan = sfx.pan ?? 0;
                            const denom = Math.max(1, totalTimelineDuration);
                            const leftPct = Math.min(92, (offset / denom) * 100);
                            const rawWidthPct = (effectiveDuration / denom) * 100;
                            const widthPct = Math.max(8, Math.min(100 - leftPct, rawWidthPct));

                            return (
                              <div
                                key={sfx.id}
                                onMouseDown={(e) => startSfxMouseDrag(e, sfx)}
                                onContextMenu={(e) => openClipContextMenu(e, { kind: 'sfx', id: sfx.id })}
                                style={{
                                  left: `${leftPct}%`,
                                  width: `${widthPct}%`,
                                  top: '4px',
                                  bottom: '4px',
                                }}
                                className={`absolute rounded-lg p-2 flex flex-col justify-between gap-1 border overflow-hidden transition-shadow ${
                                  isDragging
                                    ? 'cursor-grabbing ring-2 ring-emerald-400 shadow-lg z-30'
                                    : 'cursor-grab z-10'
                                } ${
                                  sfx.isMuted
                                    ? 'bg-neutral-900/90 border-neutral-800 opacity-65'
                                    : isSelected
                                    ? 'bg-gradient-to-b from-emerald-500/25 to-emerald-800/20 border-emerald-400 shadow-md z-20'
                                    : 'bg-emerald-500/15 border-emerald-500/35 hover:border-emerald-400/80'
                                }`}
                              >
                                {/* Top header */}
                                <div className="flex items-center justify-between gap-1 min-w-0">
                                  <div className="flex items-center gap-1 min-w-0">
                                    <GripVertical className="w-3 h-3 text-emerald-400 shrink-0" />
                                    <CloudRain className="w-3 h-3 text-emerald-400 shrink-0" />
                                    <span className="text-[11px] font-bold text-white truncate">{sfx.name}</span>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <span className="text-[9px] font-mono text-emerald-300 bg-neutral-950/80 px-1 py-0.5 rounded">
                                      {formatSecondsToTime(offset)}
                                    </span>
                                    <span
                                      className={`text-[8px] font-mono px-1 py-0.5 rounded font-bold ${
                                        sfx.isMuted ? 'bg-red-500/20 text-red-300' : 'bg-emerald-500/20 text-emerald-300'
                                      }`}
                                    >
                                      {sfx.isMuted ? 'MUTE' : 'ON'}
                                    </span>
                                  </div>
                                </div>

                                {/* Embedded Per-SFX Stereo Panning (L / R Balance) */}
                                <div
                                  className="flex items-center gap-1.5 px-1.5 py-0.5 bg-neutral-950/80 border border-neutral-800/80 rounded"
                                  onMouseDown={(e) => e.stopPropagation()}
                                >
                                  <span className="text-[9px] font-mono text-cyan-300 font-bold shrink-0">L</span>
                                  <input
                                    type="range"
                                    min={-1}
                                    max={1}
                                    step={0.05}
                                    value={pan}
                                    onChange={(e) => handleSfxPanChange(sfx.id, parseFloat(e.target.value))}
                                    className="w-full h-1 accent-emerald-400 cursor-pointer"
                                    title="Stereo Panning (L / R Balance) untuk Sound FX ini"
                                  />
                                  <span className="text-[9px] font-mono text-amber-300 font-bold shrink-0">R</span>
                                  <button
                                    type="button"
                                    onClick={() => handleSfxPanChange(sfx.id, 0)}
                                    className="text-[9px] font-mono px-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 min-w-[26px] text-center"
                                    title="Reset Balance ke Center (0%)"
                                  >
                                    {formatPanLabel(pan)}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Global Vertical Playhead Needle */}
              {totalTimelineDuration > 0 && (
                <div
                  style={{ left: `${playheadPercent}%` }}
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-400 pointer-events-none z-20 shadow-[0_0_8px_rgba(245,158,11,0.9)]"
                >
                  <div className="w-2.5 h-2.5 bg-amber-400 rotate-45 -translate-x-[4px] -translate-y-0.5" />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Selected Clip Precision Trim / Fade / Volume / Speed / Balance Inspector */}
        <div
          ref={inspectorRef}
          className={`transition-all rounded-lg ${highlightInspector ? 'ring-2 ring-amber-400' : ''}`}
        >
          {selectedMusic && (
            <div className="p-3 bg-neutral-950/80 border border-amber-500/30 rounded-lg flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-amber-300 flex items-center gap-1.5">
                  <Music className="w-3.5 h-3.5" /> Edit Musik (Track A1 Baris {(selectedMusic.lane || 0) + 1}): {selectedMusic.name}
                </span>
                <span className="font-mono text-neutral-400">
                  Durasi: {formatSecondsToTime(getEffectiveTrackDuration(selectedMusic))} · Balance: {formatPanLabel(selectedMusic.pan)}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-neutral-400">Trim Mulai (detik):</span>
                  <input
                    type="number"
                    min={0}
                    max={Math.max(0, (selectedMusic.trimEndSec || selectedMusic.duration) - 0.5)}
                    step={0.5}
                    value={selectedMusic.trimStartSec ?? 0}
                    onChange={(e) => {
                      const val = Math.max(0, parseFloat(e.target.value) || 0);
                      handleUpdateSelectedMusic({ trimStartSec: val });
                    }}
                    className="px-2 py-1 bg-neutral-900 border border-neutral-700 rounded font-mono text-white"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-neutral-400">Trim Selesai (detik):</span>
                  <input
                    type="number"
                    min={(selectedMusic.trimStartSec || 0) + 0.5}
                    max={selectedMusic.duration}
                    step={0.5}
                    value={selectedMusic.trimEndSec ?? selectedMusic.duration}
                    onChange={(e) => {
                      const val = Math.min(
                        selectedMusic.duration,
                        Math.max((selectedMusic.trimStartSec || 0) + 0.5, parseFloat(e.target.value) || selectedMusic.duration)
                      );
                      handleUpdateSelectedMusic({ trimEndSec: val });
                    }}
                    className="px-2 py-1 bg-neutral-900 border border-neutral-700 rounded font-mono text-white"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-neutral-400">Fade In (detik):</span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.5}
                    value={selectedMusic.fadeInSec ?? 0}
                    onChange={(e) => handleUpdateSelectedMusic({ fadeInSec: Math.max(0, parseFloat(e.target.value) || 0) })}
                    className="px-2 py-1 bg-neutral-900 border border-neutral-700 rounded font-mono text-white"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-neutral-400">Fade Out (detik):</span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.5}
                    value={selectedMusic.fadeOutSec ?? 0}
                    onChange={(e) => handleUpdateSelectedMusic({ fadeOutSec: Math.max(0, parseFloat(e.target.value) || 0) })}
                    className="px-2 py-1 bg-neutral-900 border border-neutral-700 rounded font-mono text-white"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-neutral-400">Volume ({Math.round(selectedMusic.volume * 100)}%):</span>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      onClick={() => handleUpdateSelectedMusic({ isMuted: !selectedMusic.isMuted })}
                      className="text-neutral-300 hover:text-white"
                    >
                      {selectedMusic.isMuted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.05}
                      value={selectedMusic.isMuted ? 0 : selectedMusic.volume}
                      onChange={(e) => handleUpdateSelectedMusic({ volume: parseFloat(e.target.value), isMuted: false })}
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-neutral-400">Balance L/R ({formatPanLabel(selectedMusic.pan)}):</span>
                  <div className="flex items-center gap-1 pt-1">
                    <span className="text-[9px] text-cyan-400 font-mono">L</span>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={selectedMusic.pan ?? 0}
                      onChange={(e) => handleUpdateSelectedMusic({ pan: parseFloat(e.target.value) })}
                      className="w-full accent-cyan-400 cursor-pointer"
                    />
                    <span className="text-[9px] text-amber-400 font-mono">R</span>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-neutral-400">Kecepatan ({selectedMusic.speed || 1}x):</span>
                  <select
                    value={String(Number(selectedMusic.speed || 1))}
                    onChange={(e) => handleUpdateSelectedMusic({ speed: parseFloat(e.target.value) })}
                    className="px-2 py-1 bg-neutral-900 border border-neutral-700 rounded text-white text-xs font-mono"
                  >
                    <option value="0.5">0.5x (Slow)</option>
                    <option value="0.75">0.75x</option>
                    <option value="0.9">0.9x</option>
                    <option value="1">1.0x (Normal)</option>
                    <option value="1.1">1.1x</option>
                    <option value="1.25">1.25x</option>
                    <option value="1.5">1.5x (Fast)</option>
                    <option value="1.75">1.75x</option>
                    <option value="2">2.0x</option>
                    <option value="2.5">2.5x</option>
                    <option value="3">3.0x (Max)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {selectedSfx && (
            <div className="p-3 bg-neutral-950/80 border border-emerald-500/30 rounded-lg flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                  <CloudRain className="w-3.5 h-3.5" /> Edit Sound FX (Track A2 Baris {(selectedSfx.lane || 0) + 1}): {selectedSfx.name}
                </span>
                <button
                  onClick={() => handleUpdateSelectedSfx({ isMuted: !selectedSfx.isMuted })}
                  className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                    selectedSfx.isMuted ? 'bg-red-500/20 text-red-300' : 'bg-emerald-500 text-neutral-950'
                  }`}
                >
                  {selectedSfx.isMuted ? 'Status: MUTE (Klik Aktifkan)' : 'Status: AKTIF'}
                </button>
              </div>

              {selectedSfx.isSynthesized ? (
                <div className="flex flex-wrap items-center gap-6 text-xs pt-1">
                  <div className="flex items-center gap-2">
                    <span className="text-neutral-400">Volume ({Math.round(selectedSfx.volume * 100)}%):</span>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      value={selectedSfx.isMuted ? 0 : selectedSfx.volume}
                      onChange={(e) => handleUpdateSelectedSfx({ volume: parseFloat(e.target.value), isMuted: false })}
                      className="w-40 accent-emerald-400 cursor-pointer"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-neutral-400">Balance L/R ({formatPanLabel(selectedSfx.pan)}):</span>
                    <span className="text-[10px] font-mono text-cyan-400">L</span>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={selectedSfx.pan ?? 0}
                      onChange={(e) => handleUpdateSelectedSfx({ pan: parseFloat(e.target.value) })}
                      className="w-40 accent-cyan-400 cursor-pointer"
                    />
                    <span className="text-[10px] font-mono text-amber-400">R</span>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] text-neutral-400">Mulai Timeline (dtk):</span>
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={selectedSfx.startOffsetSec ?? 0}
                      onChange={(e) => handleUpdateSelectedSfx({ startOffsetSec: Math.max(0, parseFloat(e.target.value) || 0) })}
                      className="px-2 py-1 bg-neutral-900 border border-neutral-700 rounded font-mono text-white"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] text-neutral-400">Trim Mulai (dtk):</span>
                    <input
                      type="number"
                      min={0}
                      max={Math.max(0, (selectedSfx.trimEndSec || selectedSfx.duration || 30) - 0.5)}
                      step={0.5}
                      value={selectedSfx.trimStartSec ?? 0}
                      onChange={(e) => handleUpdateSelectedSfx({ trimStartSec: Math.max(0, parseFloat(e.target.value) || 0) })}
                      className="px-2 py-1 bg-neutral-900 border border-neutral-700 rounded font-mono text-white"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] text-neutral-400">Trim Selesai (dtk):</span>
                    <input
                      type="number"
                      min={(selectedSfx.trimStartSec || 0) + 0.5}
                      max={selectedSfx.duration || 30}
                      step={0.5}
                      value={selectedSfx.trimEndSec ?? selectedSfx.duration ?? 30}
                      onChange={(e) => {
                        const maxDur = selectedSfx.duration || 30;
                        const val = Math.min(maxDur, Math.max((selectedSfx.trimStartSec || 0) + 0.5, parseFloat(e.target.value) || maxDur));
                        handleUpdateSelectedSfx({ trimEndSec: val });
                      }}
                      className="px-2 py-1 bg-neutral-900 border border-neutral-700 rounded font-mono text-white"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] text-neutral-400">Fade In / Out:</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={10}
                        step={0.5}
                        value={selectedSfx.fadeInSec ?? 0}
                        onChange={(e) => handleUpdateSelectedSfx({ fadeInSec: Math.max(0, parseFloat(e.target.value) || 0) })}
                        className="w-1/2 px-1.5 py-1 bg-neutral-900 border border-neutral-700 rounded font-mono text-white text-center"
                        title="Fade In (detik)"
                      />
                      <input
                        type="number"
                        min={0}
                        max={10}
                        step={0.5}
                        value={selectedSfx.fadeOutSec ?? 0}
                        onChange={(e) => handleUpdateSelectedSfx({ fadeOutSec: Math.max(0, parseFloat(e.target.value) || 0) })}
                        className="w-1/2 px-1.5 py-1 bg-neutral-900 border border-neutral-700 rounded font-mono text-white text-center"
                        title="Fade Out (detik)"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] text-neutral-400">Volume ({Math.round(selectedSfx.volume * 100)}%):</span>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        onClick={() => handleUpdateSelectedSfx({ isMuted: !selectedSfx.isMuted })}
                        className="text-neutral-300 hover:text-white"
                      >
                        {selectedSfx.isMuted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={1.5}
                        step={0.05}
                        value={selectedSfx.isMuted ? 0 : selectedSfx.volume}
                        onChange={(e) => handleUpdateSelectedSfx({ volume: parseFloat(e.target.value), isMuted: false })}
                        className="w-full accent-emerald-400 cursor-pointer"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] text-neutral-400">Balance L/R ({formatPanLabel(selectedSfx.pan)}):</span>
                    <div className="flex items-center gap-1 pt-1">
                      <span className="text-[9px] text-cyan-400 font-mono">L</span>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.05}
                        value={selectedSfx.pan ?? 0}
                        onChange={(e) => handleUpdateSelectedSfx({ pan: parseFloat(e.target.value) })}
                        className="w-full accent-cyan-400 cursor-pointer"
                      />
                      <span className="text-[9px] text-amber-400 font-mono">R</span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] text-neutral-400">Kecepatan ({selectedSfx.speed || 1}x):</span>
                    <select
                      value={String(Number(selectedSfx.speed || 1))}
                      onChange={(e) => handleUpdateSelectedSfx({ speed: parseFloat(e.target.value) })}
                      className="px-2 py-1 bg-neutral-900 border border-neutral-700 rounded text-white text-xs font-mono"
                    >
                      <option value="0.5">0.5x (Slow)</option>
                      <option value="0.75">0.75x</option>
                      <option value="0.9">0.9x</option>
                      <option value="1">1.0x (Normal)</option>
                      <option value="1.1">1.1x</option>
                      <option value="1.25">1.25x</option>
                      <option value="1.5">1.5x (Fast)</option>
                      <option value="1.75">1.75x</option>
                      <option value="2">2.0x</option>
                      <option value="2.5">2.5x</option>
                      <option value="3">3.0x (Max)</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* SECTION 2: 10-BAND MANUAL VERTICAL EQUALIZER + 16 CONTOH PRESET   */}
      {/* ================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Manual Graphic Equalizer */}
        <div className="lg:col-span-8 p-4 bg-neutral-900 border border-neutral-800 rounded-xl flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                10-Band Manual Mastering Equalizer
              </h3>
              <p className="text-[10px] text-neutral-400">
                Geser fader ke atas (+12 dB) atau bawah (-12 dB) secara manual · Klik 2x pada rail untuk reset 0 dB
              </p>
            </div>

            <button
              onClick={() => applyPreset('flat')}
              className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[10px] font-semibold border border-neutral-700"
            >
              Reset Flat (0 dB)
            </button>
          </div>

          {/* 16 Preset Examples Grid */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] font-mono text-neutral-400">
              Pilih Contoh Karakter Suara ({Object.keys(EQ_PRESETS).length} Preset Studio):
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.keys(EQ_PRESETS) as Exclude<MasteringEqPreset, 'custom'>[]).map((presetKey) => {
                const preset = EQ_PRESETS[presetKey];
                return (
                  <button
                    key={presetKey}
                    onClick={() => applyPreset(presetKey)}
                    title={preset.desc}
                    className={`px-2 py-1 rounded text-[10px] font-semibold border transition-colors ${
                      masteringConfig.preset === presetKey
                        ? 'bg-amber-500 text-neutral-950 border-amber-400 shadow-sm'
                        : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Vertical Faders Bank (Geser Atas / Bawah) */}
          <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5 pt-1">
            {EQ_BANDS.map((band) => {
              const val = Number((masteringConfig as any)[band.key] ?? 0);
              return (
                <VerticalEqFader
                  key={band.key}
                  freq={band.freq}
                  label={band.label}
                  value={val}
                  onChange={(nextDb) =>
                    onUpdateMasteringConfig({
                      enabled: true,
                      preset: 'custom',
                      [band.key]: nextDb,
                    })
                  }
                />
              );
            })}
          </div>
        </div>

        {/* Stereo Pad / Width, Master Pan & Output Gain */}
        <div className="lg:col-span-4 p-4 bg-neutral-900 border border-neutral-800 rounded-xl flex flex-col gap-3.5 justify-between">
          <div className="flex flex-col gap-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">Stereo Pad &amp; Master Balance</h3>
              <button
                onClick={() =>
                  onUpdateMasteringConfig({
                    stereoWidth: 1.0,
                    stereoPan: 0,
                    masterGainDb: 0,
                    limiterEnabled: true,
                  })
                }
                className="text-[10px] text-neutral-400 hover:text-white underline"
              >
                Reset Stereo
              </button>
            </div>

            {/* Stereo Pad Width */}
            <div className="flex flex-col gap-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-neutral-300 font-medium">Stereo Pad / Width:</span>
                <span className="font-mono font-bold text-cyan-400">
                  {Math.round(masteringConfig.stereoWidth * 100)}%
                  {masteringConfig.stereoWidth === 0 ? ' (Mono)' : masteringConfig.stereoWidth > 1.1 ? ' (Wide)' : ''}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={masteringConfig.stereoWidth}
                onChange={(e) => onUpdateMasteringConfig({ enabled: true, stereoWidth: parseFloat(e.target.value) })}
                className="w-full accent-cyan-400 cursor-pointer"
              />
              <div className="flex justify-between text-[9px] text-neutral-500 font-mono">
                <span>0% Mono</span>
                <span>100% Normal</span>
                <span>200% Wide Pad</span>
              </div>
            </div>

            {/* Master Stereo Panning L / R */}
            <div className="flex flex-col gap-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-neutral-300 font-medium">Master Panning (L / R):</span>
                <span className="font-mono font-bold text-amber-300">
                  {masteringConfig.stereoPan === 0
                    ? 'Center (0%)'
                    : masteringConfig.stereoPan < 0
                    ? `Kiri ${Math.abs(Math.round(masteringConfig.stereoPan * 100))}%`
                    : `Kanan ${Math.round(masteringConfig.stereoPan * 100)}%`}
                </span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={masteringConfig.stereoPan}
                onChange={(e) => onUpdateMasteringConfig({ enabled: true, stereoPan: parseFloat(e.target.value) })}
                className="w-full accent-amber-500 cursor-pointer"
              />
            </div>

            {/* Master Gain */}
            <div className="flex flex-col gap-1.5 text-xs pt-1 border-t border-neutral-800">
              <div className="flex items-center justify-between">
                <span className="text-neutral-300">Master Gain:</span>
                <span className="font-mono text-emerald-400 font-bold">
                  {masteringConfig.masterGainDb > 0 ? `+${masteringConfig.masterGainDb}` : masteringConfig.masterGainDb} dB
                </span>
              </div>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={masteringConfig.masterGainDb}
                onChange={(e) => onUpdateMasteringConfig({ enabled: true, masterGainDb: parseFloat(e.target.value) })}
                className="w-full accent-emerald-400 cursor-pointer"
              />
            </div>
          </div>

          <div className="flex items-center justify-between p-2.5 bg-neutral-950 border border-neutral-800 rounded-lg text-xs">
            <div>
              <span className="block font-semibold text-neutral-200">Studio Limiter</span>
              <span className="block text-[9px] text-neutral-500">Cegah distorsi / suara pecah saat render</span>
            </div>
            <input
              type="checkbox"
              checked={masteringConfig.limiterEnabled}
              onChange={(e) => onUpdateMasteringConfig({ enabled: true, limiterEnabled: e.target.checked })}
              className="w-4 h-4 accent-emerald-500 cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* FLOATING RIGHT-CLICK CONTEXT MENU FOR TRACK ELEMENTS              */}
      {/* ================================================================= */}
      {contextMenu && (ctxMusic || ctxSfx) && (
        <div
          ref={contextMenuRef}
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          className="fixed z-50 w-56 bg-neutral-900 border border-neutral-700 rounded-xl shadow-2xl py-1.5 text-xs text-neutral-200"
        >
          <div className="px-3 py-1.5 border-b border-neutral-800 flex items-center gap-1.5">
            {ctxMusic ? (
              <Music className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            ) : (
              <CloudRain className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            )}
            <span className="font-bold text-white truncate">
              {ctxMusic ? ctxMusic.name : ctxSfx?.name}
            </span>
          </div>

          <button
            onClick={() => {
              setSelectedTarget(contextMenu.target);
              setHighlightInspector(true);
              inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              setTimeout(() => setHighlightInspector(false), 1400);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-neutral-800 flex items-center gap-2"
          >
            <Edit3 className="w-3.5 h-3.5 text-amber-400" />
            <span>Edit Klip (Trim / Vol / Speed)</span>
          </button>

          {ctxMusic && (
            <button
              onClick={() => {
                const idx = contextMenu.target.kind === 'music' ? contextMenu.target.index : 0;
                onSeekTimeline(idx, ctxMusic.trimStartSec || 0);
                if (!isPlaying) onTogglePlay();
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-neutral-800 flex items-center gap-2"
            >
              <Play className="w-3.5 h-3.5 text-emerald-400" />
              <span>Putar dari Klip Ini</span>
            </button>
          )}

          <button
            onClick={() => {
              handleSplitClip(contextMenu.target);
              setContextMenu(null);
            }}
            disabled={Boolean(ctxSfx?.isSynthesized)}
            className="w-full px-3 py-1.5 text-left hover:bg-neutral-800 disabled:opacity-40 flex items-center gap-2"
          >
            <Scissors className="w-3.5 h-3.5 text-cyan-400" />
            <span>Potong / Split Klip</span>
          </button>

          <button
            onClick={() => {
              handleDuplicateClip(contextMenu.target);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-neutral-800 flex items-center gap-2"
          >
            <Copy className="w-3.5 h-3.5 text-cyan-400" />
            <span>Duplikat (Di Sebelahnya)</span>
          </button>

          <button
            onClick={() => {
              handleCopyClip(contextMenu.target);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-neutral-800 flex items-center gap-2"
          >
            <Copy className="w-3.5 h-3.5 text-neutral-400" />
            <span>Copy Klip</span>
          </button>

          {copiedClip && (
            <button
              onClick={() => {
                handlePasteClip(contextMenu.target);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-neutral-800 flex items-center gap-2 text-emerald-300"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Paste / Tempel di Sebelahnya</span>
            </button>
          )}

          <div className="my-1 border-t border-neutral-800" />

          <button
            onClick={() => {
              handleMoveLaneVertical(-1, contextMenu.target);
              setContextMenu(null);
            }}
            disabled={(ctxMusic ? ctxMusic.lane || 0 : ctxSfx?.lane || 0) === 0}
            className="w-full px-3 py-1.5 text-left hover:bg-neutral-800 disabled:opacity-40 flex items-center gap-2"
          >
            <ArrowUp className="w-3.5 h-3.5 text-amber-300" />
            <span>Pindah ke Baris Atas</span>
          </button>

          <button
            onClick={() => {
              handleMoveLaneVertical(1, contextMenu.target);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-neutral-800 flex items-center gap-2"
          >
            <ArrowDown className="w-3.5 h-3.5 text-amber-300" />
            <span>Pindah ke Baris Bawah</span>
          </button>

          <div className="grid grid-cols-2 border-t border-neutral-800 mt-1 pt-1">
            <button
              onClick={() => {
                handleMoveClip(-1, contextMenu.target);
                setContextMenu(null);
              }}
              className="px-3 py-1.5 hover:bg-neutral-800 flex items-center justify-center gap-1"
            >
              <ArrowLeft className="w-3 h-3" /> <span>Kiri</span>
            </button>
            <button
              onClick={() => {
                handleMoveClip(1, contextMenu.target);
                setContextMenu(null);
              }}
              className="px-3 py-1.5 hover:bg-neutral-800 flex items-center justify-center gap-1 border-l border-neutral-800"
            >
              <span>Kanan</span> <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="my-1 border-t border-neutral-800" />

          <button
            onClick={() => {
              if (ctxMusic && contextMenu.target.kind === 'music') {
                const idx = contextMenu.target.index;
                onUpdateAudioTracks((prev) => prev.map((t, i) => (i === idx ? { ...t, isMuted: !t.isMuted } : t)));
              } else if (ctxSfx) {
                onUpdateSoundFxList((prev) =>
                  prev.map((s) => (s.id === ctxSfx.id ? { ...s, isMuted: !s.isMuted } : s))
                );
              }
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-neutral-800 flex items-center gap-2"
          >
            {(ctxMusic?.isMuted || ctxSfx?.isMuted) ? (
              <>
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Unmute (Nyalakan Suara)</span>
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5 text-neutral-400" />
                <span>Mute (Matikan Suara)</span>
              </>
            )}
          </button>

          <button
            onClick={() => {
              if (ctxMusic && contextMenu.target.kind === 'music') {
                handleMusicPanChange(contextMenu.target.index, 0);
              } else if (ctxSfx) {
                handleSfxPanChange(ctxSfx.id, 0);
              }
              setContextMenu(null);
              notify('Stereo Panning direset ke Center (0%)');
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-neutral-800 flex items-center gap-2"
          >
            <RotateCcw className="w-3.5 h-3.5 text-neutral-400" />
            <span>Reset Balance Panning (Center)</span>
          </button>

          <button
            onClick={() => {
              handleDeleteClip(contextMenu.target);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-red-500/20 text-red-400 flex items-center gap-2"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Hapus Elemen</span>
          </button>
        </div>
      )}
    </div>
  );
};
