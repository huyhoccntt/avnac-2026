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

export type RefluxSoundKind = 'clink' | 'shuffle' | 'card' | 'reflux' | 'overkill' | 'coin';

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
  }
}

