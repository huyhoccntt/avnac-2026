/**
 * Zero-dependency Web Audio API synthesizer for ANCAV World:
 * - Cute Emote & Train Whistle sound effects
 * - Soft Pomodoro completion bell
 * - Copyright-free Lofi Chill ambient chord + gentle rain generator for Study With Me
 */

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) {
    sharedCtx = new Ctor();
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

const SOUND_PREF_KEY = 'ancav_sound_enabled_v1';

export function isSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(SOUND_PREF_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export type EmoteSoundKind = 'heart' | 'idea' | 'question' | 'spark' | 'wave' | 'train' | 'bell';

export function playCuteSound(kind: EmoteSoundKind): void {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const playTone = (
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType = 'sine',
    peakGain = 0.08
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + startOffset);
    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration + 0.02);
  };

  switch (kind) {
    case 'heart':
      playTone(587.33, 0, 0.14, 'sine', 0.07); // D5
      playTone(880, 0.09, 0.22, 'sine', 0.08); // A5
      break;
    case 'spark':
      playTone(659.25, 0, 0.11, 'triangle', 0.07); // E5
      playTone(783.99, 0.07, 0.12, 'triangle', 0.07); // G5
      playTone(1046.5, 0.14, 0.24, 'sine', 0.08); // C6
      break;
    case 'idea':
      playTone(523.25, 0, 0.12, 'sine', 0.07); // C5
      playTone(783.99, 0.08, 0.2, 'sine', 0.07); // G5
      break;
    case 'question':
      playTone(440, 0, 0.12, 'sine', 0.06);
      playTone(493.88, 0.1, 0.16, 'sine', 0.06);
      break;
    case 'wave':
      playTone(523.25, 0, 0.1, 'sine', 0.06);
      playTone(659.25, 0.08, 0.1, 'sine', 0.06);
      playTone(783.99, 0.16, 0.16, 'sine', 0.06);
      break;
    case 'train':
      // Playful two-tone anime train whistle ("Toot-toot!")
      playTone(587.33, 0, 0.18, 'triangle', 0.06);
      playTone(739.99, 0, 0.18, 'sine', 0.05);
      playTone(587.33, 0.24, 0.26, 'triangle', 0.06);
      playTone(739.99, 0.24, 0.26, 'sine', 0.05);
      break;
    case 'bell':
      playTone(880, 0, 0.55, 'sine', 0.08);
      playTone(1318.5, 0.04, 0.5, 'sine', 0.04);
      break;
  }
}

/**
 * Lightweight copyright-free Lofi Chill synth (warm Rhodes-like chords + soft rain).
 */
export class LofiChillPlayer {
  private running = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private rainNode: AudioBufferSourceNode | null = null;
  private masterGain: GainNode | null = null;
  private chordIndex = 0;

  // Classic warm lofi progression: Fmaj7 -> Em7 -> Dm7 -> Cmaj7
  private readonly chords: number[][] = [
    [174.61, 220.0, 261.63, 329.63],
    [164.81, 196.0, 246.94, 293.66],
    [146.83, 174.61, 220.0, 261.63],
    [130.81, 164.81, 196.0, 246.94],
  ];

  public isPlaying(): boolean {
    return this.running;
  }

  public start(): void {
    if (this.running) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    this.running = true;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.06, ctx.currentTime);
    master.connect(ctx.destination);
    this.masterGain = master;

    // Soft filtered pink-ish rain noise
    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 0.35;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'lowpass';
    rainFilter.frequency.value = 820;

    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.25;

    noise.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(master);
    noise.start();
    this.rainNode = noise;

    const playChord = () => {
      if (!this.running || !this.masterGain) return;
      const now = ctx.currentTime;
      const freqs = this.chords[this.chordIndex % this.chords.length];
      this.chordIndex += 1;

      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now + idx * 0.05);
        filter.type = 'lowpass';
        filter.frequency.value = 640;

        gain.gain.setValueAtTime(0.0001, now + idx * 0.05);
        gain.gain.linearRampToValueAtTime(0.18, now + idx * 0.05 + 0.28);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain!);
        osc.start(now + idx * 0.05);
        osc.stop(now + 3.5);
      });
    };

    playChord();
    this.timer = setInterval(playChord, 3600);
  }

  public stop(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.rainNode) {
      try {
        this.rainNode.stop();
        this.rainNode.disconnect();
      } catch {
        // ignore
      }
      this.rainNode = null;
    }
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // ignore
      }
      this.masterGain = null;
    }
  }
}

export type RefluxSoundKind =
  | 'clink'
  | 'shuffle'
  | 'card'
  | 'reflux'
  | 'overkill'
  | 'coin'
  | 'achievement'
  | 'sin';

/**
 * Synthesized tavern audio effects for Pandemonium Reflux (zero external audio files).
 */
export function playRefluxSound(kind: RefluxSoundKind): void {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const tone = (
    freq: number,
    endFreq: number,
    offset: number,
    dur: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.08
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + offset);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + offset + dur);
    }
    gain.gain.setValueAtTime(0.0001, now + offset);
    gain.gain.linearRampToValueAtTime(gainPeak, now + offset + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + offset);
    osc.stop(now + offset + dur + 0.02);
  };

  switch (kind) {
    case 'clink':
      tone(1560, 1480, 0, 0.18, 'sine', 0.07);
      tone(2340, 2220, 0.01, 0.14, 'triangle', 0.045);
      break;
    case 'shuffle':
      tone(280, 520, 0, 0.08, 'triangle', 0.05);
      tone(340, 620, 0.11, 0.08, 'triangle', 0.05);
      tone(420, 740, 0.22, 0.09, 'triangle', 0.055);
      break;
    case 'card':
      tone(520, 780, 0, 0.09, 'triangle', 0.06);
      tone(780, 1040, 0.07, 0.14, 'sine', 0.05);
      break;
    case 'reflux':
      tone(260, 78, 0, 0.42, 'sawtooth', 0.075);
      tone(180, 64, 0.1, 0.36, 'square', 0.04);
      break;
    case 'overkill':
      tone(440, 110, 0, 0.5, 'sawtooth', 0.08);
      tone(880, 1320, 0.08, 0.24, 'triangle', 0.06);
      tone(1174, 1760, 0.22, 0.32, 'sine', 0.065);
      break;
    case 'coin':
      tone(987.77, 987.77, 0, 0.09, 'sine', 0.07);
      tone(1318.51, 1318.51, 0.08, 0.22, 'sine', 0.075);
      break;
    case 'achievement':
      tone(1046.5, 1046.5, 0, 0.14, 'triangle', 0.065);
      tone(1318.5, 1318.5, 0.08, 0.16, 'triangle', 0.065);
      tone(1567.98, 1567.98, 0.16, 0.18, 'sine', 0.07);
      tone(2093.0, 2093.0, 0.26, 0.34, 'sine', 0.075);
      break;
    case 'sin':
      tone(146.83, 110.0, 0, 0.45, 'sawtooth', 0.055);
      tone(220.0, 207.65, 0.04, 0.42, 'triangle', 0.05);
      tone(277.18, 293.66, 0.08, 0.38, 'sine', 0.045);
      break;
  }
}

export type PandemoniumMusicIntensity = 'lobby' | 'normal' | 'tension';

/**
 * Dedicated zero-dependency Web Audio soundtrack for Pandemonium Bar · Reflux.
 * Plays a 116 BPM 16-step dark gothic cabaret / electro-jazz groove in D minor
 * (Dm9 -> Bbmaj7 -> Gm9 -> A7b9) with dynamic lobby / normal / tension layers.
 */
export class PandemoniumMusicPlayer {
  private running = false;
  private muted = false;
  private volume = 0.38;
  private intensity: PandemoniumMusicIntensity = 'normal';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private stepIndex = 0;

  private readonly stepMs = Math.round((60 / 116 / 4) * 1000); // ~129ms per 16th note

  // 4-bar progression: Dm9 -> Bbmaj7 -> Gm9 -> A7b9 (bass roots + velvet chord voicings in Hz)
  private readonly bars: Array<{
    bass: number[];
    chord: number[];
    arp: number[];
    melody: Array<number | null>;
  }> = [
    {
      // Dm9
      bass: [73.42, 73.42, 87.31, 98.0],
      chord: [220.0, 261.63, 329.63, 349.23],
      arp: [293.66, 349.23, 440.0, 523.25],
      melody: [587.33, null, 523.25, 440.0, null, 523.25, 587.33, null],
    },
    {
      // Bbmaj7
      bass: [58.27, 58.27, 73.42, 82.41],
      chord: [233.08, 293.66, 349.23, 440.0],
      arp: [233.08, 293.66, 349.23, 440.0],
      melody: [523.25, null, 466.16, 440.0, 349.23, null, 440.0, null],
    },
    {
      // Gm9
      bass: [98.0, 98.0, 87.31, 73.42],
      chord: [196.0, 233.08, 293.66, 349.23],
      arp: [196.0, 233.08, 293.66, 440.0],
      melody: [466.16, null, 587.33, null, 523.25, 466.16, 440.0, null],
    },
    {
      // A7b9
      bass: [55.0, 55.0, 65.41, 69.3],
      chord: [220.0, 277.18, 329.63, 466.16],
      arp: [220.0, 277.18, 392.0, 466.16],
      melody: [440.0, null, 554.37, 466.16, 440.0, null, 329.63, null],
    },
  ];

  public isPlaying(): boolean {
    return this.running;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public ensureUnlocked(): void {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  }

  public setIntensity(intensity: PandemoniumMusicIntensity): void {
    this.intensity = intensity;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncMasterGain();
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.syncMasterGain();
  }

  public getVolume(): number {
    return this.volume;
  }

  public getIntensity(): PandemoniumMusicIntensity {
    return this.intensity;
  }

  private syncMasterGain(): void {
    const ctx = getAudioContext();
    if (!ctx || !this.masterGain) return;
    const target = this.muted ? 0.0001 : Math.max(0.0001, this.volume * 0.24);
    try {
      this.masterGain.gain.cancelScheduledValues(ctx.currentTime);
      this.masterGain.gain.setTargetAtTime(target, ctx.currentTime, 0.05);
    } catch {
      // ignore
    }
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const len = Math.floor(ctx.sampleRate * 0.12);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private triggerStep(): void {
    if (!this.running || !this.masterGain) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    const step = this.stepIndex % 16;
    const barIdx = Math.floor(this.stepIndex / 16) % this.bars.length;
    const bar = this.bars[barIdx];
    const now = ctx.currentTime;
    const master = this.masterGain;

    // 1. Warm kick on beats 1 & 3 (and light syncopation in tension)
    if (step === 0 || step === 8 || (this.intensity === 'tension' && step === 14)) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(118, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
      gain.gain.setValueAtTime(0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + 0.22);
    }

    // 2. Light rimshot on beats 2 & 4
    if (step === 4 || step === 12) {
      const src = ctx.createBufferSource();
      src.buffer = this.ensureNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1850;
      filter.Q.value = 2.4;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start(now);
      src.stop(now + 0.075);
    }

    // 3. Brushed cabaret hi-hat on swung 8th notes
    if (step % 2 === 0) {
      const src = ctx.createBufferSource();
      src.buffer = this.ensureNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 5400;
      const gain = ctx.createGain();
      const peak = step % 4 === 2 ? 0.09 : 0.045;
      gain.gain.setValueAtTime(peak, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start(now);
      src.stop(now + 0.06);
    }

    // 4. Walking triangle bass
    if (step % 4 === 0) {
      const freq = bar.bass[Math.floor(step / 4) % bar.bass.length];
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.value = 340;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.32, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + 0.46);
    }

    // 5. Velvet electric-piano chords on bar downbeat & upbeat comp
    if (step === 0 || step === 10) {
      const dur = step === 0 ? 1.15 : 0.55;
      const peak = step === 0 ? 0.095 : 0.06;
      bar.chord.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(f, now + idx * 0.012);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.012);
        gain.gain.linearRampToValueAtTime(peak, now + idx * 0.012 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        osc.connect(gain);
        gain.connect(master);
        osc.start(now + idx * 0.012);
        osc.stop(now + dur + 0.04);
      });
    }

    // 6. Sultry gothic cabaret lead melody (normal & tension)
    if (this.intensity !== 'lobby' && step % 2 === 0) {
      const note = bar.melody[Math.floor(step / 2) % bar.melody.length];
      if (note) {
        const osc = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(note, now);
        lfo.type = 'sine';
        lfo.frequency.value = 5.4;
        lfoGain.gain.value = 4.2;
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        filter.type = 'lowpass';
        filter.frequency.value = 1800;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.095, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(master);
        lfo.start(now);
        osc.start(now);
        lfo.stop(now + 0.36);
        osc.stop(now + 0.36);
      }
    }

    // 7. Pulsing crimson synth arpeggio layer in tension mode
    if (this.intensity === 'tension') {
      const arpFreq = bar.arp[step % bar.arp.length] * (step >= 8 ? 2 : 1);
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(arpFreq, now);
      filter.type = 'lowpass';
      filter.frequency.value = 1450;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.032, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + 0.12);
    }

    // Advance with slight swing feel on odd steps
    this.stepIndex = (this.stepIndex + 1) % (this.bars.length * 16);
    const swingDelay = step % 2 === 0 ? this.stepMs + 14 : Math.max(80, this.stepMs - 14);
    this.timer = setTimeout(() => this.triggerStep(), swingDelay);
  }

  public start(): void {
    if (this.running) {
      this.ensureUnlocked();
      return;
    }
    const ctx = getAudioContext();
    if (!ctx) return;

    this.running = true;
    const master = ctx.createGain();
    const initial = this.muted ? 0.0001 : Math.max(0.0001, this.volume * 0.24);
    master.gain.setValueAtTime(initial, ctx.currentTime);
    master.connect(ctx.destination);
    this.masterGain = master;
    this.stepIndex = 0;
    this.triggerStep();
  }

  public stop(): void {
    this.running = false;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.masterGain) {
      const node = this.masterGain;
      this.masterGain = null;
      const ctx = getAudioContext();
      if (ctx) {
        try {
          node.gain.cancelScheduledValues(ctx.currentTime);
          node.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04);
          setTimeout(() => {
            try {
              node.disconnect();
            } catch {
              // ignore
            }
          }, 120);
          return;
        } catch {
          // fall through
        }
      }
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    }
  }
}


