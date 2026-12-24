import { MurotalAudioEffectPreset } from '../types';

export type MurotalAudioPresetCategory =
  | 'original'
  | 'masjid'
  | 'merdu'
  | 'jernih'
  | 'gema_luas';

export interface MurotalAudioPresetSpec {
  id: MurotalAudioEffectPreset;
  name: string;
  shortName: string;
  category: MurotalAudioPresetCategory;
  categoryLabel: string;
  badge: string;
  description: string;
  // Recommended slider defaults when user picks this preset
  defaultReverbMix: number; // 0..100
  defaultClarity: number; // -6..8 dB
  defaultWarmth: number; // -6..8 dB
  defaultStereoWidth: number; // 0..100
  // Live Web Audio DSP acoustic signature
  dsp: {
    hpHz: number;
    lowShelfGain: number;
    midPresenceHz: number;
    midPresenceGain: number;
    highShelfGain: number;
    decaySec: number; // reverb impulse decay
    preDelayMs: number;
    dampingHz: number; // wet reverb lowpass warmth
    echoDelayMs: number; // optional distinct echo tap (0 = off)
    echoFeedback: number; // 0..0.55
    echoLevel: number; // 0..0.45
    compThreshold: number;
    compRatio: number;
  };
}

export const MUROTAL_AUDIO_CATEGORIES: Array<{
  id: 'all' | MurotalAudioPresetCategory;
  label: string;
}> = [
  { id: 'all', label: 'Semua (18)' },
  { id: 'masjid', label: 'Gema Masjid & Kubah' },
  { id: 'merdu', label: 'Merdu & Syahdu' },
  { id: 'jernih', label: 'Jernih & Studio' },
  { id: 'gema_luas', label: 'Gema Luas & 3D' },
];

export const MUROTAL_AUDIO_PRESETS: MurotalAudioPresetSpec[] = [
  {
    id: 'original',
    name: 'Original (Tanpa Efek)',
    shortName: 'Original',
    category: 'original',
    categoryLabel: 'Original',
    badge: 'Asli',
    description: 'Suara asli audio murotal tanpa tambahan gema atau perubahan karakter suara.',
    defaultReverbMix: 0,
    defaultClarity: 0,
    defaultWarmth: 0,
    defaultStereoWidth: 0,
    dsp: {
      hpHz: 20,
      lowShelfGain: 0,
      midPresenceGain: 0,
      midPresenceHz: 2500,
      highShelfGain: 0,
      decaySec: 0.1,
      preDelayMs: 0,
      dampingHz: 8000,
      echoDelayMs: 0,
      echoFeedback: 0,
      echoLevel: 0,
      compThreshold: -6,
      compRatio: 1,
    },
  },

  // === GEMA MASJID & KUBAH ===
  {
    id: 'masjid_nabawi',
    name: 'Masjid Nabawi (Kubah Megah)',
    shortName: 'Masjid Nabawi',
    category: 'masjid',
    categoryLabel: 'Gema Masjid',
    badge: 'Populer',
    description: 'Gema kubah luas yang khusyuk, hangat, halus, dan menyentuh hati khas imam Madinah.',
    defaultReverbMix: 58,
    defaultClarity: 2,
    defaultWarmth: 2,
    defaultStereoWidth: 55,
    dsp: {
      hpHz: 80,
      lowShelfGain: 1.5,
      midPresenceHz: 2600,
      midPresenceGain: 2.0,
      highShelfGain: 2.0,
      decaySec: 3.1,
      preDelayMs: 38,
      dampingHz: 3800,
      echoDelayMs: 210,
      echoFeedback: 0.2,
      echoLevel: 0.16,
      compThreshold: -18,
      compRatio: 2.8,
    },
  },
  {
    id: 'masjidil_haram',
    name: 'Masjidil Haram (Gema Agung)',
    shortName: 'Masjidil Haram',
    category: 'masjid',
    categoryLabel: 'Gema Masjid',
    badge: 'Megah',
    description: 'Gaung pelataran dan kubah agung bertingkat khas Makkah dengan kejernihan vokal tajam.',
    defaultReverbMix: 68,
    defaultClarity: 3,
    defaultWarmth: 1,
    defaultStereoWidth: 70,
    dsp: {
      hpHz: 90,
      lowShelfGain: 1.0,
      midPresenceHz: 3000,
      midPresenceGain: 2.8,
      highShelfGain: 2.8,
      decaySec: 4.0,
      preDelayMs: 55,
      dampingHz: 4600,
      echoDelayMs: 295,
      echoFeedback: 0.28,
      echoLevel: 0.22,
      compThreshold: -19,
      compRatio: 3.2,
    },
  },
  {
    id: 'masjid_agung',
    name: 'Masjid Agung Kubah Besar',
    shortName: 'Masjid Agung',
    category: 'masjid',
    categoryLabel: 'Gema Masjid',
    badge: 'Seimbang',
    description: 'Gema ruang masjid besar yang seimbang antara pantulan kubah dan kejelasan tajwid.',
    defaultReverbMix: 48,
    defaultClarity: 2,
    defaultWarmth: 1.5,
    defaultStereoWidth: 45,
    dsp: {
      hpHz: 85,
      lowShelfGain: 1.2,
      midPresenceHz: 2400,
      midPresenceGain: 1.8,
      highShelfGain: 1.5,
      decaySec: 2.4,
      preDelayMs: 28,
      dampingHz: 3400,
      echoDelayMs: 165,
      echoFeedback: 0.16,
      echoLevel: 0.12,
      compThreshold: -18,
      compRatio: 2.6,
    },
  },
  {
    id: 'mushola_hangat',
    name: 'Mushola Hangat & Intim',
    shortName: 'Mushola Hangat',
    category: 'masjid',
    categoryLabel: 'Gema Masjid',
    badge: 'Lembut',
    description: 'Gema ruang ibadah sedang yang dekat, hangat, dan sangat nyaman didengar lama.',
    defaultReverbMix: 34,
    defaultClarity: 1,
    defaultWarmth: 2.5,
    defaultStereoWidth: 30,
    dsp: {
      hpHz: 75,
      lowShelfGain: 2.2,
      midPresenceHz: 2200,
      midPresenceGain: 1.2,
      highShelfGain: 0.8,
      decaySec: 1.45,
      preDelayMs: 16,
      dampingHz: 3100,
      echoDelayMs: 0,
      echoFeedback: 0,
      echoLevel: 0,
      compThreshold: -17,
      compRatio: 2.3,
    },
  },
  {
    id: 'cathedral_deep',
    name: 'Aula Kubah Dalam (Deep Hall)',
    shortName: 'Kubah Dalam',
    category: 'masjid',
    categoryLabel: 'Gema Masjid',
    badge: 'Gema Panjang',
    description: 'Ekor gema panjang yang dalam, penuh wibawa, dan dramatis untuk bacaan tartil pelan.',
    defaultReverbMix: 74,
    defaultClarity: 1.5,
    defaultWarmth: 2.5,
    defaultStereoWidth: 75,
    dsp: {
      hpHz: 70,
      lowShelfGain: 2.4,
      midPresenceHz: 2300,
      midPresenceGain: 1.5,
      highShelfGain: 1.5,
      decaySec: 4.8,
      preDelayMs: 48,
      dampingHz: 2900,
      echoDelayMs: 260,
      echoFeedback: 0.3,
      echoLevel: 0.2,
      compThreshold: -20,
      compRatio: 3.0,
    },
  },

  // === MERDU, SYAHDU & EMOSIONAL ===
  {
    id: 'qari_merdu',
    name: 'Qari Merdu & Lembut (Silky)',
    shortName: 'Qari Merdu',
    category: 'merdu',
    categoryLabel: 'Merdu & Syahdu',
    badge: 'Merdu',
    description: 'Membuat vokal qari terdengar lebih empuk, halus, manis, dengan gema sutera yang merdu.',
    defaultReverbMix: 46,
    defaultClarity: 2.5,
    defaultWarmth: 2.5,
    defaultStereoWidth: 50,
    dsp: {
      hpHz: 85,
      lowShelfGain: 2.4,
      midPresenceHz: 3200,
      midPresenceGain: 2.2,
      highShelfGain: 2.6,
      decaySec: 2.5,
      preDelayMs: 26,
      dampingHz: 4200,
      echoDelayMs: 145,
      echoFeedback: 0.14,
      echoLevel: 0.1,
      compThreshold: -19,
      compRatio: 3.0,
    },
  },
  {
    id: 'tahajud_syahdu',
    name: 'Tahajud Malam Syahdu',
    shortName: 'Tahajud Syahdu',
    category: 'merdu',
    categoryLabel: 'Merdu & Syahdu',
    badge: 'Menyentuh',
    description: 'Nuansa hening sepertiga malam — suara lembut, adem, syahdu, dengan gema melayang.',
    defaultReverbMix: 60,
    defaultClarity: 1.5,
    defaultWarmth: 3.0,
    defaultStereoWidth: 65,
    dsp: {
      hpHz: 75,
      lowShelfGain: 3.0,
      midPresenceHz: 2500,
      midPresenceGain: 1.0,
      highShelfGain: 1.8,
      decaySec: 3.5,
      preDelayMs: 40,
      dampingHz: 3200,
      echoDelayMs: 230,
      echoFeedback: 0.22,
      echoLevel: 0.15,
      compThreshold: -20,
      compRatio: 2.8,
    },
  },
  {
    id: 'angelic_shimmer',
    name: 'Kilau Syahdu (Angelic Air)',
    shortName: 'Kilau Syahdu',
    category: 'merdu',
    categoryLabel: 'Merdu & Syahdu',
    badge: 'Bercahaya',
    description: 'Tambahan kilau udara lembut pada nada tinggi + gema lebar yang menyentuh jiwa.',
    defaultReverbMix: 62,
    defaultClarity: 4.5,
    defaultWarmth: 1.0,
    defaultStereoWidth: 80,
    dsp: {
      hpHz: 95,
      lowShelfGain: 0.8,
      midPresenceHz: 3800,
      midPresenceGain: 2.5,
      highShelfGain: 4.5,
      decaySec: 3.6,
      preDelayMs: 36,
      dampingHz: 6500,
      echoDelayMs: 190,
      echoFeedback: 0.2,
      echoLevel: 0.14,
      compThreshold: -18,
      compRatio: 2.8,
    },
  },
  {
    id: 'warm_velvet',
    name: 'Beludru Hangat (Warm Velvet)',
    shortName: 'Beludru Hangat',
    category: 'merdu',
    categoryLabel: 'Merdu & Syahdu',
    badge: 'Tebal & Adem',
    description: 'Suara vokal lebih bulat, tebal, berwibawa, meredam nada cempreng dengan gema hangat.',
    defaultReverbMix: 40,
    defaultClarity: -1,
    defaultWarmth: 4.5,
    defaultStereoWidth: 40,
    dsp: {
      hpHz: 65,
      lowShelfGain: 4.2,
      midPresenceHz: 1800,
      midPresenceGain: 1.2,
      highShelfGain: -1.0,
      decaySec: 2.1,
      preDelayMs: 22,
      dampingHz: 2400,
      echoDelayMs: 0,
      echoFeedback: 0,
      echoLevel: 0,
      compThreshold: -19,
      compRatio: 3.0,
    },
  },
  {
    id: 'subuh_damai',
    name: 'Subuh Damai (Morning Mist)',
    shortName: 'Subuh Damai',
    category: 'merdu',
    categoryLabel: 'Merdu & Syahdu',
    badge: 'Sejuk',
    description: 'Suara bersih, sejuk, dan tenang seperti lantunan ayat suci saat fajar menyingsing.',
    defaultReverbMix: 44,
    defaultClarity: 3.0,
    defaultWarmth: 1.5,
    defaultStereoWidth: 55,
    dsp: {
      hpHz: 85,
      lowShelfGain: 1.4,
      midPresenceHz: 2900,
      midPresenceGain: 2.0,
      highShelfGain: 3.0,
      decaySec: 2.3,
      preDelayMs: 30,
      dampingHz: 4800,
      echoDelayMs: 155,
      echoFeedback: 0.15,
      echoLevel: 0.1,
      compThreshold: -18,
      compRatio: 2.5,
    },
  },

  // === JERNIH, STUDIO & BROADCAST ===
  {
    id: 'crystal_clear',
    name: 'Jernih Kristal (HD Clarity)',
    shortName: 'Jernih Kristal',
    category: 'jernih',
    categoryLabel: 'Jernih & Studio',
    badge: 'Super Bening',
    description: 'Memperjelas makhraj huruf & artikulasi, membuang suara mendem sehingga super jernih.',
    defaultReverbMix: 18,
    defaultClarity: 5.5,
    defaultWarmth: 0.5,
    defaultStereoWidth: 25,
    dsp: {
      hpHz: 105,
      lowShelfGain: -0.5,
      midPresenceHz: 3400,
      midPresenceGain: 3.6,
      highShelfGain: 5.0,
      decaySec: 0.9,
      preDelayMs: 12,
      dampingHz: 6800,
      echoDelayMs: 0,
      echoFeedback: 0,
      echoLevel: 0,
      compThreshold: -18,
      compRatio: 3.2,
    },
  },
  {
    id: 'studio_qari_pro',
    name: 'Studio Rekaman Qari Pro',
    shortName: 'Studio Qari Pro',
    category: 'jernih',
    categoryLabel: 'Jernih & Studio',
    badge: 'Profesional',
    description: 'Kualitas rekaman studio profesional — padat, fokus, bersih, dengan sentuhan ruang tipis.',
    defaultReverbMix: 26,
    defaultClarity: 3.5,
    defaultWarmth: 2.0,
    defaultStereoWidth: 35,
    dsp: {
      hpHz: 90,
      lowShelfGain: 2.0,
      midPresenceHz: 3000,
      midPresenceGain: 2.6,
      highShelfGain: 3.2,
      decaySec: 1.3,
      preDelayMs: 18,
      dampingHz: 4800,
      echoDelayMs: 0,
      echoFeedback: 0,
      echoLevel: 0,
      compThreshold: -21,
      compRatio: 3.8,
    },
  },
  {
    id: 'podcast_dakwah',
    name: 'Radio & Podcast Dakwah',
    shortName: 'Radio Dakwah',
    category: 'jernih',
    categoryLabel: 'Jernih & Studio',
    badge: 'Stabil',
    description: 'Vokal bulat, lantang merata, bebas dengung rendah — cocok untuk murotal & tadabbur.',
    defaultReverbMix: 12,
    defaultClarity: 3.0,
    defaultWarmth: 3.0,
    defaultStereoWidth: 15,
    dsp: {
      hpHz: 95,
      lowShelfGain: 3.0,
      midPresenceHz: 2800,
      midPresenceGain: 2.8,
      highShelfGain: 2.5,
      decaySec: 0.65,
      preDelayMs: 8,
      dampingHz: 4200,
      echoDelayMs: 0,
      echoFeedback: 0,
      echoLevel: 0,
      compThreshold: -23,
      compRatio: 4.5,
    },
  },
  {
    id: 'de_noise_clean',
    name: 'Bersih Anti-Mendem & Cerah',
    shortName: 'Anti-Mendem',
    category: 'jernih',
    categoryLabel: 'Jernih & Studio',
    badge: 'Bersih',
    description: 'Membersihkan gemuruh frekuensi rendah dan mencerahkan rekaman murotal lama/mendem.',
    defaultReverbMix: 22,
    defaultClarity: 4.5,
    defaultWarmth: -1.5,
    defaultStereoWidth: 25,
    dsp: {
      hpHz: 130,
      lowShelfGain: -2.0,
      midPresenceHz: 3600,
      midPresenceGain: 3.4,
      highShelfGain: 4.2,
      decaySec: 1.0,
      preDelayMs: 14,
      dampingHz: 5500,
      echoDelayMs: 0,
      echoFeedback: 0,
      echoLevel: 0,
      compThreshold: -20,
      compRatio: 3.4,
    },
  },

  // === GEMA LUAS & ATMOSFER 3D ===
  {
    id: 'gua_hira',
    name: 'Gema Gua Hira (Deep Echo)',
    shortName: 'Gua Hira',
    category: 'gema_luas',
    categoryLabel: 'Gema Luas & 3D',
    badge: 'Echo Dalam',
    description: 'Pantulan gema batu alami berulang yang dalam, sakral, dan penuh keteduhan.',
    defaultReverbMix: 72,
    defaultClarity: 1.0,
    defaultWarmth: 2.5,
    defaultStereoWidth: 70,
    dsp: {
      hpHz: 80,
      lowShelfGain: 2.2,
      midPresenceHz: 2100,
      midPresenceGain: 1.5,
      highShelfGain: 0.6,
      decaySec: 3.8,
      preDelayMs: 65,
      dampingHz: 2600,
      echoDelayMs: 360,
      echoFeedback: 0.38,
      echoLevel: 0.3,
      compThreshold: -19,
      compRatio: 2.8,
    },
  },
  {
    id: 'lembah_gema',
    name: 'Lembah Gema (Canyon Echo)',
    shortName: 'Lembah Gema',
    category: 'gema_luas',
    categoryLabel: 'Gema Luas & 3D',
    badge: 'Sinematik',
    description: 'Gema jarak jauh berlapis luas yang sinematik — sangat cocok untuk video alam & langit.',
    defaultReverbMix: 78,
    defaultClarity: 2.0,
    defaultWarmth: 1.5,
    defaultStereoWidth: 85,
    dsp: {
      hpHz: 90,
      lowShelfGain: 1.2,
      midPresenceHz: 2700,
      midPresenceGain: 2.0,
      highShelfGain: 2.0,
      decaySec: 4.6,
      preDelayMs: 85,
      dampingHz: 3600,
      echoDelayMs: 470,
      echoFeedback: 0.44,
      echoLevel: 0.34,
      compThreshold: -19,
      compRatio: 3.0,
    },
  },
  {
    id: 'epic_stadium_3d',
    name: '3D Spatial Wide & Megah',
    shortName: '3D Spatial Wide',
    category: 'gema_luas',
    categoryLabel: 'Gema Luas & 3D',
    badge: '3D Stereo',
    description: 'Efek ruang stereo 3D super lebar yang mengelilingi telinga — terdengar mewah di headset.',
    defaultReverbMix: 65,
    defaultClarity: 3.5,
    defaultWarmth: 2.0,
    defaultStereoWidth: 95,
    dsp: {
      hpHz: 85,
      lowShelfGain: 2.0,
      midPresenceHz: 3100,
      midPresenceGain: 2.4,
      highShelfGain: 3.4,
      decaySec: 3.4,
      preDelayMs: 45,
      dampingHz: 5200,
      echoDelayMs: 245,
      echoFeedback: 0.25,
      echoLevel: 0.22,
      compThreshold: -20,
      compRatio: 3.2,
    },
  },
];

export function getMurotalAudioPreset(id: MurotalAudioEffectPreset): MurotalAudioPresetSpec {
  return MUROTAL_AUDIO_PRESETS.find((p) => p.id === id) || MUROTAL_AUDIO_PRESETS[0];
}

// ============================================================================
// REAL-TIME WEB AUDIO API DSP ENGINE FOR LIVE MUROTAL PREVIEW
// ============================================================================
export interface MurotalLiveDspParams {
  enabled: boolean;
  preset: MurotalAudioEffectPreset;
  reverbMix: number; // 0..100
  clarity: number; // -6..8 dB
  warmth: number; // -6..8 dB
  stereoWidth: number; // 0..100
}

// Track MediaElementAudioSourceNode per HTMLAudioElement so re-mounts never fail
const attachedSourceMap = new WeakMap<
  HTMLAudioElement,
  { ctx: AudioContext; source: MediaElementAudioSourceNode }
>();

function createProceduralImpulseBuffer(
  ctx: AudioContext,
  decaySec: number,
  dampingHz: number,
  preDelayMs: number,
  stereoSpread: number
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const preDelaySamples = Math.floor((Math.max(0, preDelayMs) / 1000) * sampleRate);
  const length = Math.max(
    Math.floor(sampleRate * 0.25),
    preDelaySamples + Math.floor(sampleRate * Math.min(5.5, Math.max(0.2, decaySec)))
  );
  const buffer = ctx.createBuffer(2, length, sampleRate);

  // Simple one-pole lowpass coefficient derived from dampingHz for natural warm air absorption
  const rc = 1 / (2 * Math.PI * Math.max(800, Math.min(12000, dampingHz)));
  const dt = 1 / sampleRate;
  const lpAlpha = dt / (rc + dt);
  const spread = Math.max(0, Math.min(1, stereoSpread));

  const chL = buffer.getChannelData(0);
  const chR = buffer.getChannelData(1);

  // Deterministic pseudo-random generator for clean, consistent stereo hall tail
  let seedL = 133791;
  let seedR = 918273;
  const randL = () => {
    seedL = (seedL * 16807) % 2147483647;
    return (seedL / 1073741823.5) - 1;
  };
  const randR = () => {
    seedR = (seedR * 48271) % 2147483647;
    return (seedR / 1073741823.5) - 1;
  };

  let filtL = 0;
  let filtR = 0;
  const tailLen = Math.max(1, length - preDelaySamples);

  for (let i = preDelaySamples; i < length; i++) {
    const t = (i - preDelaySamples) / tailLen;
    // Smooth natural exponential hall decay with gentle attack bloom
    const attack = Math.min(1, (i - preDelaySamples) / (sampleRate * 0.015));
    const env = attack * Math.pow(1 - t, 2.35);

    const nL = randL();
    const nR = randR();
    // Mix mono vs stereo decorrelation based on stereoSpread
    const rawL = nL;
    const rawR = nL * (1 - spread) + nR * spread;

    filtL += lpAlpha * (rawL - filtL);
    filtR += lpAlpha * (rawR - filtR);

    chL[i] = filtL * env * 0.9;
    chR[i] = filtR * env * 0.9;
  }

  // Inject distinct early reflections for realistic masjid dome sense of space
  const erTaps = [0.017, 0.029, 0.043, 0.061, 0.083];
  for (let k = 0; k < erTaps.length; k++) {
    const idxL = preDelaySamples + Math.floor(erTaps[k] * sampleRate);
    const idxR = preDelaySamples + Math.floor((erTaps[k] + 0.004 * spread) * sampleRate);
    const amp = 0.28 * Math.pow(0.78, k);
    if (idxL < length) chL[idxL] += amp * (k % 2 === 0 ? 1 : -1);
    if (idxR < length) chR[idxR] += amp * (k % 2 === 0 ? -1 : 1);
  }

  return buffer;
}

export class MurotalAudioDspEngine {
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private hpFilter: BiquadFilterNode | null = null;
  private lowShelf: BiquadFilterNode | null = null;
  private midPeak: BiquadFilterNode | null = null;
  private highShelf: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private dryGain: GainNode | null = null;
  private wetReverbGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private echoDelayL: DelayNode | null = null;
  private echoDelayR: DelayNode | null = null;
  private echoFeedback: GainNode | null = null;
  private echoFilter: BiquadFilterNode | null = null;
  private echoGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private lastIrKey = '';
  private connectedEl: HTMLAudioElement | null = null;

  private wireDspGraph(ctx: AudioContext, inputSource: AudioNode, outputDest: AudioNode): boolean {
    this.ctx = ctx;

    // Build studio vocal DSP chain
    this.hpFilter = ctx.createBiquadFilter();
    this.hpFilter.type = 'highpass';
    this.hpFilter.frequency.value = 20;

    this.lowShelf = ctx.createBiquadFilter();
    this.lowShelf.type = 'lowshelf';
    this.lowShelf.frequency.value = 220;

    this.midPeak = ctx.createBiquadFilter();
    this.midPeak.type = 'peaking';
    this.midPeak.frequency.value = 2800;
    this.midPeak.Q.value = 1.1;

    this.highShelf = ctx.createBiquadFilter();
    this.highShelf.type = 'highshelf';
    this.highShelf.frequency.value = 5800;

    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.knee.value = 18;
    this.compressor.attack.value = 0.008;
    this.compressor.release.value = 0.22;

    this.dryGain = ctx.createGain();
    this.dryGain.gain.value = 1.0;

    this.convolver = ctx.createConvolver();
    this.wetReverbGain = ctx.createGain();
    this.wetReverbGain.gain.value = 0.0;

    // Stereo echo tap loop for grand masjid / gua hira / lembah gema
    this.echoDelayL = ctx.createDelay(1.5);
    this.echoDelayR = ctx.createDelay(1.5);
    this.echoFeedback = ctx.createGain();
    this.echoFilter = ctx.createBiquadFilter();
    this.echoFilter.type = 'lowpass';
    this.echoFilter.frequency.value = 3200;
    this.echoGain = ctx.createGain();
    this.echoGain.gain.value = 0.0;

    const echoMerger = ctx.createChannelMerger(2);

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 1.0;

    // Wire main serial EQ -> Compressor
    inputSource.connect(this.hpFilter);
    this.hpFilter.connect(this.lowShelf);
    this.lowShelf.connect(this.midPeak);
    this.midPeak.connect(this.highShelf);
    this.highShelf.connect(this.compressor);

    // Dry path
    this.compressor.connect(this.dryGain);
    this.dryGain.connect(this.masterGain);

    // Wet Convolution Reverb path
    this.compressor.connect(this.convolver);
    this.convolver.connect(this.wetReverbGain);
    this.wetReverbGain.connect(this.masterGain);

    // Wet Stereo Echo path
    this.compressor.connect(this.echoDelayL);
    this.compressor.connect(this.echoDelayR);
    this.echoDelayL.connect(echoMerger, 0, 0);
    this.echoDelayR.connect(echoMerger, 0, 1);
    echoMerger.connect(this.echoFilter);
    this.echoFilter.connect(this.echoGain);
    this.echoGain.connect(this.masterGain);

    // Echo feedback loop
    this.echoFilter.connect(this.echoFeedback);
    this.echoFeedback.connect(this.echoDelayL);
    this.echoFeedback.connect(this.echoDelayR);

    this.masterGain.connect(outputDest);
    this.lastIrKey = '';
    return true;
  }

  public attachToNodePair(ctx: AudioContext, inputNode: AudioNode, outputNode: AudioNode): boolean {
    if (this.ctx === ctx && this.hpFilter && this.masterGain) {
      return true;
    }
    try {
      return this.wireDspGraph(ctx, inputNode, outputNode);
    } catch {
      return false;
    }
  }

  public attachToAudioElement(audioEl: HTMLAudioElement): boolean {
    if (this.connectedEl === audioEl && this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }

    try {
      const existing = attachedSourceMap.get(audioEl);
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = existing ? existing.ctx : new AudioCtx();
      const source = existing ? existing.source : ctx.createMediaElementSource(audioEl);
      if (!existing) {
        attachedSourceMap.set(audioEl, { ctx, source });
      } else {
        try {
          source.disconnect();
        } catch {}
      }

      this.source = source;
      this.connectedEl = audioEl;
      return this.wireDspGraph(ctx, source, ctx.destination);
    } catch {
      return false;
    }
  }

  public resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public applyParams(params: MurotalLiveDspParams) {
    if (
      !this.ctx ||
      !this.hpFilter ||
      !this.lowShelf ||
      !this.midPeak ||
      !this.highShelf ||
      !this.compressor ||
      !this.dryGain ||
      !this.wetReverbGain ||
      !this.convolver ||
      !this.echoDelayL ||
      !this.echoDelayR ||
      !this.echoFeedback ||
      !this.echoFilter ||
      !this.echoGain ||
      !this.masterGain
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const tc = 0.04;

    if (!params.enabled || params.preset === 'original') {
      this.hpFilter.frequency.setTargetAtTime(20, now, tc);
      this.lowShelf.gain.setTargetAtTime(0, now, tc);
      this.midPeak.gain.setTargetAtTime(0, now, tc);
      this.highShelf.gain.setTargetAtTime(0, now, tc);
      this.compressor.threshold.setTargetAtTime(0, now, tc);
      this.compressor.ratio.setTargetAtTime(1, now, tc);
      this.dryGain.gain.setTargetAtTime(1, now, tc);
      this.wetReverbGain.gain.setTargetAtTime(0, now, tc);
      this.echoGain.gain.setTargetAtTime(0, now, tc);
      this.echoFeedback.gain.setTargetAtTime(0, now, tc);
      this.masterGain.gain.setTargetAtTime(1, now, tc);
      return;
    }

    const spec = getMurotalAudioPreset(params.preset);
    const mixNorm = Math.max(0, Math.min(1, Number(params.reverbMix || 0) / 100));
    const clarityDb = Math.max(-6, Math.min(8, Number(params.clarity || 0)));
    const warmthDb = Math.max(-6, Math.min(8, Number(params.warmth || 0)));
    const widthNorm = Math.max(0, Math.min(1, Number(params.stereoWidth || 0) / 100));

    this.hpFilter.frequency.setTargetAtTime(spec.dsp.hpHz, now, tc);
    this.lowShelf.gain.setTargetAtTime(
      Math.max(-8, Math.min(10, spec.dsp.lowShelfGain * 0.5 + warmthDb)),
      now,
      tc
    );
    this.midPeak.frequency.setTargetAtTime(spec.dsp.midPresenceHz, now, tc);
    this.midPeak.gain.setTargetAtTime(
      Math.max(-6, Math.min(9, spec.dsp.midPresenceGain * 0.6 + clarityDb * 0.45)),
      now,
      tc
    );
    this.highShelf.gain.setTargetAtTime(
      Math.max(-8, Math.min(10, spec.dsp.highShelfGain * 0.5 + clarityDb * 0.85)),
      now,
      tc
    );

    this.compressor.threshold.setTargetAtTime(spec.dsp.compThreshold, now, tc);
    this.compressor.ratio.setTargetAtTime(spec.dsp.compRatio, now, tc);

    // Rebuild Impulse Response only when preset or stereoWidth bucket changes
    const widthBucket = Math.round(widthNorm * 10);
    const irKey = `${spec.id}_${widthBucket}`;
    if (irKey !== this.lastIrKey) {
      this.convolver.buffer = createProceduralImpulseBuffer(
        this.ctx,
        spec.dsp.decaySec,
        spec.dsp.dampingHz,
        spec.dsp.preDelayMs,
        widthNorm
      );
      this.lastIrKey = irKey;
    }

    // Smooth dry/wet balance so volume stays consistent and lush
    const dryLevel = 1 - mixNorm * 0.32;
    const wetReverbLevel = mixNorm * 0.92;
    this.dryGain.gain.setTargetAtTime(dryLevel, now, tc);
    this.wetReverbGain.gain.setTargetAtTime(wetReverbLevel, now, tc);

    if (spec.dsp.echoDelayMs > 0 && mixNorm > 0.02) {
      const baseSec = spec.dsp.echoDelayMs / 1000;
      const stereoOffset = 0.018 * widthNorm;
      this.echoDelayL.delayTime.setTargetAtTime(Math.max(0.02, baseSec - stereoOffset), now, tc);
      this.echoDelayR.delayTime.setTargetAtTime(Math.min(1.4, baseSec + stereoOffset), now, tc);
      this.echoFilter.frequency.setTargetAtTime(spec.dsp.dampingHz, now, tc);
      this.echoFeedback.gain.setTargetAtTime(
        Math.min(0.55, spec.dsp.echoFeedback * (0.5 + mixNorm * 0.5)),
        now,
        tc
      );
      this.echoGain.gain.setTargetAtTime(spec.dsp.echoLevel * mixNorm, now, tc);
    } else {
      this.echoFeedback.gain.setTargetAtTime(0, now, tc);
      this.echoGain.gain.setTargetAtTime(0, now, tc);
    }

    // Gentle output trim to prevent browser clipping on high clarity/reverb
    this.masterGain.gain.setTargetAtTime(0.92, now, tc);
  }
}
