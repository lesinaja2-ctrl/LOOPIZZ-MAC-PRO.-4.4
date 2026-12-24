import { AudioMasteringConfig } from '../types';
import { MurotalAudioDspEngine, MurotalLiveDspParams } from './murotalAudioEffects';

// Web Audio API engine for real-time spectrum analysis, procedural sound fx, local uploaded SFX & audio mastering
class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;

  // Lightweight 10-Band Mastering Nodes
  private musicPanNode: StereoPannerNode | null = null;
  private eqBands: { key: keyof AudioMasteringConfig; node: BiquadFilterNode }[] = [];
  private pannerNode: StereoPannerNode | null = null;
  private widthGainSame: GainNode | null = null;
  private widthGainCross: GainNode | null = null;
  private masteringGainNode: GainNode | null = null;
  private limiterNode: DynamicsCompressorNode | null = null;
  private pendingMastering: AudioMasteringConfig | null = null;
  private murotalDsp: MurotalAudioDspEngine = new MurotalAudioDspEngine();
  private pendingMurotalEffect: MurotalLiveDspParams | null = null;

  // Active procedural ambient nodes
  private ambientSources: {
    [key: string]: { source?: AudioNode; gain: GainNode; panNode?: StereoPannerNode; stop?: () => void };
  } = {};

  // Active custom uploaded Sound FX players (by SFX id)
  private customSfxPlayers: {
    [id: string]: {
      audio: HTMLAudioElement;
      source?: MediaElementAudioSourceNode;
      gain?: GainNode;
      panNode?: StereoPannerNode;
      url: string;
    };
  } = {};

  // Track primary music audio element source
  private mediaElementSource: MediaElementAudioSourceNode | null = null;
  private audioElement: HTMLAudioElement | null = null;

  private isInitialized = false;

  public init() {
    if (this.isInitialized && this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1.0;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 1.0;

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0.85;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.8;

      // 10-Band Graphic EQ
      const bandSpecs: { key: keyof AudioMasteringConfig; freq: number; type: BiquadFilterType }[] = [
        { key: 'eq31', freq: 31.5, type: 'lowshelf' },
        { key: 'eq62', freq: 62.5, type: 'peaking' },
        { key: 'eq125', freq: 125, type: 'peaking' },
        { key: 'eq250', freq: 250, type: 'peaking' },
        { key: 'eq500', freq: 500, type: 'peaking' },
        { key: 'eq1000', freq: 1000, type: 'peaking' },
        { key: 'eq2000', freq: 2000, type: 'peaking' },
        { key: 'eq4000', freq: 4000, type: 'peaking' },
        { key: 'eq8000', freq: 8000, type: 'peaking' },
        { key: 'eq16000', freq: 16000, type: 'highshelf' },
      ];
      this.eqBands = bandSpecs.map((spec) => {
        const filter = this.ctx!.createBiquadFilter();
        filter.type = spec.type;
        filter.frequency.value = spec.freq;
        if (spec.type === 'peaking') filter.Q.value = 1.4;
        return { key: spec.key, node: filter };
      });

      // Stereo Panner + M/S Stereo Pad Width Matrix
      this.pannerNode = this.ctx.createStereoPanner();
      const splitter = this.ctx.createChannelSplitter(2);
      const merger = this.ctx.createChannelMerger(2);
      this.widthGainSame = this.ctx.createGain();
      this.widthGainSame.gain.value = 1.0;
      this.widthGainCross = this.ctx.createGain();
      this.widthGainCross.gain.value = 0.0;

      // Right channel mirrors same/cross gains
      const widthSameR = this.widthGainSame;
      const widthCrossR = this.ctx.createGain();
      widthCrossR.gain.value = 0.0;
      const widthSameRNode = this.ctx.createGain();
      widthSameRNode.gain.value = 1.0;

      this.masteringGainNode = this.ctx.createGain();
      this.masteringGainNode.gain.value = 1.0;

      this.limiterNode = this.ctx.createDynamicsCompressor();
      this.limiterNode.threshold.value = -1.0;
      this.limiterNode.knee.value = 3.0;
      this.limiterNode.ratio.value = 12.0;
      this.limiterNode.attack.value = 0.003;
      this.limiterNode.release.value = 0.15;

      // Per-music-clip stereo balance node
      this.musicPanNode = this.ctx.createStereoPanner();
      this.musicPanNode.pan.value = 0;

      // Signal graph:
      // music -> musicPanNode -> murotalDsp -> analyser; ambient -> analyser -> EQ(10 bands) -> panner -> stereo width -> masteringGain -> limiter -> masterGain -> destination
      this.musicGain.connect(this.musicPanNode);
      const dspAttached = this.murotalDsp.attachToNodePair(this.ctx, this.musicPanNode, this.analyser);
      if (!dspAttached) {
        this.musicPanNode.connect(this.analyser);
      }
      this.ambientGain.connect(this.analyser);

      let prevNode: AudioNode = this.analyser;
      for (const band of this.eqBands) {
        prevNode.connect(band.node);
        prevNode = band.node;
      }
      prevNode.connect(this.pannerNode);

      // M/S matrix nodes
      this.pannerNode.connect(splitter);
      const lDirect = this.ctx.createGain();
      const lCross = this.ctx.createGain();
      const rDirect = this.ctx.createGain();
      const rCross = this.ctx.createGain();
      lDirect.gain.value = 1.0;
      lCross.gain.value = 0.0;
      rDirect.gain.value = 1.0;
      rCross.gain.value = 0.0;

      // Store combined references for applyMasteringConfig
      (this as any)._msNodes = { lDirect, lCross, rDirect, rCross };

      splitter.connect(lDirect, 0);
      splitter.connect(lCross, 1);
      splitter.connect(rDirect, 1);
      splitter.connect(rCross, 0);

      lDirect.connect(merger, 0, 0);
      lCross.connect(merger, 0, 0);
      rDirect.connect(merger, 0, 1);
      rCross.connect(merger, 0, 1);

      merger.connect(this.masteringGainNode);
      this.masteringGainNode.connect(this.limiterNode);
      this.limiterNode.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      void widthSameR;
      void widthCrossR;
      void widthSameRNode;

      this.isInitialized = true;
      if (this.pendingMastering) {
        this.applyMasteringConfig(this.pendingMastering);
      }
      if (this.pendingMurotalEffect) {
        this.murotalDsp.applyParams(this.pendingMurotalEffect);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch (e) {
      console.warn('AudioContext failed to initialize:', e);
    }
  }

  public applyMasteringConfig(config: AudioMasteringConfig) {
    this.pendingMastering = config;
    if (!this.ctx || !this.isInitialized) return;

    const now = this.ctx.currentTime;
    const active = Boolean(config.enabled);

    for (const band of this.eqBands) {
      const val = Number((config as any)[band.key] ?? 0);
      band.node.gain.setValueAtTime(active ? val : 0, now);
    }
    this.pannerNode?.pan.setValueAtTime(active ? Math.max(-1, Math.min(1, config.stereoPan)) : 0, now);

    // M/S Stereo Pad Width: w = 1.0 -> normal, w = 0 -> mono, w > 1 -> wide stereo pad
    const w = active ? Math.max(0, Math.min(2, config.stereoWidth)) : 1.0;
    const directVal = 1 + (w - 1) * 0.5;
    const crossVal = -(w - 1) * 0.5;
    const ms = (this as any)._msNodes;
    if (ms) {
      ms.lDirect.gain.setValueAtTime(directVal, now);
      ms.rDirect.gain.setValueAtTime(directVal, now);
      ms.lCross.gain.setValueAtTime(crossVal, now);
      ms.rCross.gain.setValueAtTime(crossVal, now);
    }

    const db = active ? Math.max(-12, Math.min(12, config.masterGainDb)) : 0;
    const linearGain = Math.pow(10, db / 20);
    this.masteringGainNode?.gain.setValueAtTime(linearGain, now);

    if (this.limiterNode) {
      const limitOn = active && config.limiterEnabled;
      this.limiterNode.threshold.setValueAtTime(limitOn ? -1.0 : 0.0, now);
      this.limiterNode.ratio.setValueAtTime(limitOn ? 14.0 : 1.0, now);
    }
  }

  public applyMurotalAudioEffect(params: MurotalLiveDspParams) {
    this.pendingMurotalEffect = params;
    if (!this.ctx || !this.isInitialized) return;
    this.murotalDsp.applyParams(params);
  }

  public getAnalyser(): AnalyserNode | null {
    if (!this.isInitialized) this.init();
    return this.analyser;
  }

  public getAudioData(dataArray: Uint8Array): void {
    if (this.analyser) {
      this.analyser.getByteFrequencyData(dataArray as any);
    } else {
      dataArray.fill(0);
    }
  }

  public getEnergyLevels(): { bass: number; mid: number; treble: number; overall: number } {
    if (!this.analyser) return { bass: 0, mid: 0, treble: 0, overall: 0 };

    const buffer = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(buffer as any);

    const bassCount = Math.floor(buffer.length * 0.15);
    const midCount = Math.floor(buffer.length * 0.45);

    let bassSum = 0;
    for (let i = 0; i < bassCount; i++) bassSum += buffer[i];

    let midSum = 0;
    for (let i = bassCount; i < midCount; i++) midSum += buffer[i];

    let trebleSum = 0;
    for (let i = midCount; i < buffer.length; i++) trebleSum += buffer[i];

    const totalSum = bassSum + midSum + trebleSum;

    return {
      bass: bassCount > 0 ? (bassSum / bassCount) / 255 : 0,
      mid: (midCount - bassCount) > 0 ? (midSum / (midCount - bassCount)) / 255 : 0,
      treble: (buffer.length - midCount) > 0 ? (trebleSum / (buffer.length - midCount)) / 255 : 0,
      overall: buffer.length > 0 ? (totalSum / buffer.length) / 255 : 0,
    };
  }

  public setMasterVolume(val: number) {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(Math.max(0, Math.min(val, 2)), this.ctx.currentTime);
    }
  }

  public setMusicVolume(val: number) {
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setValueAtTime(Math.max(0, Math.min(val, 2)), this.ctx.currentTime);
    }
  }

  public setMusicPan(pan: number) {
    if (this.musicPanNode && this.ctx) {
      this.musicPanNode.pan.setValueAtTime(Math.max(-1, Math.min(1, pan || 0)), this.ctx.currentTime);
    }
  }

  public setAmbientVolume(val: number) {
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setValueAtTime(Math.max(0, Math.min(val, 2)), this.ctx.currentTime);
    }
  }

  public connectAudioElement(audioEl: HTMLAudioElement) {
    if (!this.ctx || !this.musicGain) this.init();
    if (!this.ctx || !this.musicGain) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (this.audioElement === audioEl && this.mediaElementSource) {
      return;
    }

    try {
      this.audioElement = audioEl;
      this.mediaElementSource = this.ctx.createMediaElementSource(audioEl);
      this.mediaElementSource.connect(this.musicGain);
    } catch (e) {
      console.debug('MediaElementSource attach:', e);
    }
  }

  // Play or sync a locally uploaded Sound FX file strictly to its timeline position (no infinite loop past clip end)
  public playCustomSoundFx(
    id: string,
    url: string,
    volume = 0.6,
    pan = 0,
    speed = 1.0,
    localTimeSec?: number,
    loopClip = false
  ) {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    const existing = this.customSfxPlayers[id];
    if (existing && existing.url === url) {
      existing.audio.loop = loopClip;
      if (existing.gain && this.ctx) {
        existing.gain.gain.setValueAtTime(Math.max(0, Math.min(volume, 2)), this.ctx.currentTime);
      } else {
        existing.audio.volume = Math.max(0, Math.min(volume, 1));
      }
      if (existing.panNode && this.ctx) {
        existing.panNode.pan.setValueAtTime(Math.max(-1, Math.min(1, pan || 0)), this.ctx.currentTime);
      }
      try {
        existing.audio.playbackRate = Math.max(0.25, Math.min(4, speed || 1));
      } catch {}
      if (
        typeof localTimeSec === 'number' &&
        Number.isFinite(localTimeSec) &&
        Math.abs(existing.audio.currentTime - localTimeSec) > 0.45
      ) {
        try {
          existing.audio.currentTime = Math.max(0, localTimeSec);
        } catch {}
      }
      if (existing.audio.paused) {
        existing.audio.play().catch((err) => {
          console.warn('Custom SFX resume error:', err);
        });
      }
      return;
    }

    // Dispose old if URL changed
    if (existing) {
      this.disposeCustomSoundFx(id);
    }

    const audio = new Audio();
    audio.src = url;
    audio.loop = loopClip;
    audio.preload = 'auto';
    audio.defaultPlaybackRate = Math.max(0.25, Math.min(4, speed || 1));
    audio.playbackRate = Math.max(0.25, Math.min(4, speed || 1));
    if (typeof localTimeSec === 'number' && Number.isFinite(localTimeSec) && localTimeSec > 0) {
      audio.addEventListener(
        'loadedmetadata',
        () => {
          try {
            if (localTimeSec < (audio.duration || Infinity)) {
              audio.currentTime = localTimeSec;
            }
          } catch {}
        },
        { once: true }
      );
    }

    let source: MediaElementAudioSourceNode | undefined;
    let gain: GainNode | undefined;
    let panNode: StereoPannerNode | undefined;

    if (this.ctx && this.ambientGain) {
      try {
        source = this.ctx.createMediaElementSource(audio);
        gain = this.ctx.createGain();
        gain.gain.setValueAtTime(Math.max(0, Math.min(volume, 2)), this.ctx.currentTime);
        panNode = this.ctx.createStereoPanner();
        panNode.pan.setValueAtTime(Math.max(-1, Math.min(1, pan || 0)), this.ctx.currentTime);
        source.connect(gain);
        gain.connect(panNode);
        panNode.connect(this.ambientGain);
      } catch (e) {
        console.warn('WebAudio attach fallback for custom SFX:', e);
        audio.volume = Math.max(0, Math.min(volume, 1));
      }
    } else {
      audio.volume = Math.max(0, Math.min(volume, 1));
    }

    this.customSfxPlayers[id] = { audio, source, gain, panNode, url };

    audio.play().catch((err) => {
      console.warn('Custom SFX autoplay blocked/error:', err);
    });
  }

  public updateCustomSoundFxVolume(id: string, volume: number) {
    const player = this.customSfxPlayers[id];
    if (!player) return;

    if (player.gain && this.ctx) {
      player.gain.gain.setValueAtTime(Math.max(0, Math.min(volume, 2)), this.ctx.currentTime);
    } else {
      player.audio.volume = Math.max(0, Math.min(volume, 1));
    }
  }

  public updateCustomSoundFxPan(id: string, pan: number) {
    const player = this.customSfxPlayers[id];
    if (player?.panNode && this.ctx) {
      player.panNode.pan.setValueAtTime(Math.max(-1, Math.min(1, pan || 0)), this.ctx.currentTime);
    }
  }

  public updateCustomSoundFxSpeed(id: string, speed: number) {
    const player = this.customSfxPlayers[id];
    if (player) {
      try {
        player.audio.playbackRate = Math.max(0.25, Math.min(4, speed || 1));
      } catch {}
    }
  }

  public stopCustomSoundFx(id: string) {
    const player = this.customSfxPlayers[id];
    if (!player) return;
    try {
      player.audio.pause();
    } catch {}
  }

  public disposeCustomSoundFx(id: string) {
    const player = this.customSfxPlayers[id];
    if (!player) return;
    try {
      player.audio.pause();
      player.audio.src = '';
      player.source?.disconnect();
      player.gain?.disconnect();
      player.panNode?.disconnect();
    } catch {}
    delete this.customSfxPlayers[id];
  }

  // Synthesize procedural nature sound (keyed by sfx id or type for independent volume/pan)
  public playSynthesizedSound(
    type: 'rain' | 'waves' | 'campfire' | 'stream' | 'vinyl_crackle',
    volume = 0.5,
    pan = 0,
    instanceKey?: string
  ) {
    if (!this.ctx || !this.ambientGain) this.init();
    if (!this.ctx || !this.ambientGain) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    const key = instanceKey || type;
    if (this.ambientSources[key]) {
      this.updateSynthesizedVolume(key, volume);
      this.updateSynthesizedPan(key, pan);
      return;
    }

    const soundGain = this.ctx.createGain();
    soundGain.gain.setValueAtTime(volume, this.ctx.currentTime);
    const panNode = this.ctx.createStereoPanner();
    panNode.pan.setValueAtTime(Math.max(-1, Math.min(1, pan || 0)), this.ctx.currentTime);
    soundGain.connect(panNode);
    panNode.connect(this.ambientGain);

    if (type === 'rain' || type === 'stream') {
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }

      const whiteNoise = this.ctx.createBufferSource();
      whiteNoise.buffer = noiseBuffer;
      whiteNoise.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = type === 'rain' ? 'lowpass' : 'bandpass';
      filter.frequency.value = type === 'rain' ? 1200 : 800;

      whiteNoise.connect(filter);
      filter.connect(soundGain);
      whiteNoise.start();

      this.ambientSources[key] = {
        source: whiteNoise,
        gain: soundGain,
        panNode,
        stop: () => {
          try {
            whiteNoise.stop();
            whiteNoise.disconnect();
            panNode.disconnect();
          } catch {}
        }
      };
    } else if (type === 'waves') {
      const bufferSize = this.ctx.sampleRate * 3;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        output[i] = (b0 + b1 + b2) * 0.25;
      }

      const pinkNoise = this.ctx.createBufferSource();
      pinkNoise.buffer = noiseBuffer;
      pinkNoise.loop = true;

      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.15;
      const modGain = this.ctx.createGain();
      modGain.gain.value = 0.4;
      lfo.connect(modGain.gain);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 650;

      pinkNoise.connect(filter);
      filter.connect(modGain);
      modGain.connect(soundGain);

      pinkNoise.start();
      lfo.start();

      this.ambientSources[key] = {
        source: pinkNoise,
        gain: soundGain,
        panNode,
        stop: () => {
          try {
            pinkNoise.stop();
            lfo.stop();
            panNode.disconnect();
          } catch {}
        }
      };
    } else if (type === 'campfire' || type === 'vinyl_crackle') {
      const bufferSize = this.ctx.sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        if (Math.random() > (type === 'campfire' ? 0.994 : 0.997)) {
          data[i] = (Math.random() * 2 - 1) * 0.8;
        } else {
          data[i] = (Math.random() * 2 - 1) * 0.02;
        }
      }

      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 400;

      source.connect(filter);
      filter.connect(soundGain);
      source.start();

      this.ambientSources[key] = {
        source,
        gain: soundGain,
        panNode,
        stop: () => {
          try {
            source.stop();
            panNode.disconnect();
          } catch {}
        }
      };
    }
  }

  public updateSynthesizedVolume(key: string, volume: number) {
    const node = this.ambientSources[key];
    if (node && node.gain && this.ctx) {
      node.gain.gain.setValueAtTime(Math.max(0, Math.min(volume, 2)), this.ctx.currentTime);
    }
  }

  public updateSynthesizedPan(key: string, pan: number) {
    const node = this.ambientSources[key];
    if (node && node.panNode && this.ctx) {
      node.panNode.pan.setValueAtTime(Math.max(-1, Math.min(1, pan || 0)), this.ctx.currentTime);
    }
  }

  public stopSynthesizedSound(key: string) {
    if (this.ambientSources[key]) {
      this.ambientSources[key].stop?.();
      delete this.ambientSources[key];
    }
  }

  public stopAllAmbient() {
    Object.keys(this.ambientSources).forEach(key => this.stopSynthesizedSound(key));
    Object.keys(this.customSfxPlayers).forEach(id => this.stopCustomSoundFx(id));
  }
}

export const studioAudio = new StudioAudioEngine();
