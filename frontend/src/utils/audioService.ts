export const AUDIO_ENABLED_STORAGE_KEY = 'chores_audio_enabled';

interface NoiseBurstOptions {
  duration: number;
  startTime?: number;
  filterType: BiquadFilterType;
  freqStart: number;
  freqEnd?: number;
  gainPeak: number;
  envelope?: 'flat' | 'decay' | 'sine';
}

export class AudioService {
  private ctx: AudioContext | null = null;
  private enabled: boolean = false;
  private lastScribbleTime: number = 0;

  constructor() {
    this.syncFromStorage();
  }

  public syncFromStorage(): void {
    if (typeof window !== 'undefined' && window.localStorage) {
      this.enabled = localStorage.getItem(AUDIO_ENABLED_STORAGE_KEY) === 'true';
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(AUDIO_ENABLED_STORAGE_KEY, enabled ? 'true' : 'false');
    }
    if (enabled && !this.ctx) {
      this.initContext();
    }
  }

  public toggle(): boolean {
    const next = !this.enabled;
    this.setEnabled(next);
    return next;
  }

  private initContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx && !this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        this.ctx = null;
      }
    }
    return this.ctx;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled) return null;
    const ctx = this.ctx || this.initContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  private playNoiseBurst(ctx: AudioContext, opts: NoiseBurstOptions): void {
    const startTime = opts.startTime ?? ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * opts.duration);
    if (bufferSize <= 0) return;

    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      let scale = 1;
      if (opts.envelope === 'decay') {
        scale = 1 - i / bufferSize;
      } else if (opts.envelope === 'sine') {
        scale = Math.sin((i / bufferSize) * Math.PI);
      }
      data[i] = (Math.random() * 2 - 1) * scale;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    if (opts.freqEnd !== undefined) {
      filter.frequency.setValueAtTime(opts.freqStart, startTime);
      filter.frequency.linearRampToValueAtTime(opts.freqEnd, startTime + opts.duration);
    } else {
      filter.frequency.value = opts.freqStart;
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(opts.gainPeak, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + opts.duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    noise.start(startTime);
    noise.stop(startTime + opts.duration);
  }

  /**
   * Triggers micro-haptic vibration when audio/tactile feedback is enabled.
   */
  public triggerHaptic(pattern: number | number[]): void {
    if (!this.enabled) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Gracefully ignore vibration errors
      }
    }
  }

  /**
   * Crisp wooden/tactile click impulse (replaces legacy soundEffects.playWoodClick).
   */
  public playClick(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(40, now + 0.08);

      gain.gain.setValueAtTime(0.35, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.08);
    } catch {
      // Gracefully ignore audio synthesis errors
    }
  }

  /**
   * Resonant stamp confirmation impact (~65Hz desk thud + ~1.6kHz snap) with [20, 40, 30] haptic.
   */
  public playStamp(velocity: number = 1.0): void {
    this.triggerHaptic([20, 40, 30]);
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const safeVelocity = Math.min(1.8, Math.max(0.4, velocity));

      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(65, now);
      osc.frequency.exponentialRampToValueAtTime(25, now + 0.09);

      oscGain.gain.setValueAtTime(0.45 * safeVelocity, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

      osc.connect(oscGain);
      oscGain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.09);

      const jitter = 1 + (Math.random() * 0.1 - 0.05);
      this.playNoiseBurst(ctx, {
        duration: 0.03,
        filterType: 'bandpass',
        freqStart: 1600 * jitter,
        gainPeak: 0.3 * safeVelocity,
        envelope: 'flat',
      });
    } catch {
      // Gracefully ignore audio synthesis errors
    }
  }

  /**
   * Soft navigation transition rustle (900Hz -> 2200Hz bandpass).
   */
  public playPageFlip(): void {
    this.triggerHaptic([10, 15, 10]);
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      this.playNoiseBurst(ctx, {
        duration: 0.15,
        filterType: 'bandpass',
        freqStart: 900,
        freqEnd: 2200,
        gainPeak: 0.2,
        envelope: 'decay',
      });
    } catch {
      // Gracefully ignore audio synthesis errors
    }
  }

  /**
   * Tactile pencil/check-off scribble with [12] micro-tick haptic.
   */
  public playPencilScribble(velocity: number = 1.0): void {
    this.triggerHaptic([12]);
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const nowMs = Date.now();
      const isRapid = nowMs - this.lastScribbleTime < 400;
      this.lastScribbleTime = nowMs;

      const pulseDuration = isRapid ? 0.035 : 0.04;
      const safeVelocity = Math.min(1.8, Math.max(0.4, velocity));

      for (let p = 0; p < 3; p++) {
        const startTime = now + p * (isRapid ? 0.038 : 0.045);
        const variation = isRapid ? 300 : 0;
        this.playNoiseBurst(ctx, {
          duration: pulseDuration,
          startTime,
          filterType: 'highpass',
          freqStart: 3200 + p * 200 + variation,
          gainPeak: 0.15 * safeVelocity,
          envelope: 'flat',
        });
      }
    } catch {
      // Gracefully ignore audio synthesis errors
    }
  }

  /**
   * Claim / peel micro-feedback with [12] haptic.
   */
  public playTapePeel(): void {
    this.triggerHaptic([12]);
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      this.playNoiseBurst(ctx, {
        duration: 0.12,
        filterType: 'bandpass',
        freqStart: 1800,
        freqEnd: 3600,
        gainPeak: 0.2,
        envelope: 'sine',
      });
    } catch {
      // Gracefully ignore audio synthesis errors
    }
  }

  /**
   * Soft eraser / undo / delete friction with [8, 12] haptic.
   */
  public playEraser(velocity: number = 1.0): void {
    this.triggerHaptic([8, 12]);
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const safeVelocity = Math.min(1.8, Math.max(0.4, velocity));
      this.playNoiseBurst(ctx, {
        duration: 0.09,
        filterType: 'bandpass',
        freqStart: 850,
        freqEnd: 1400,
        gainPeak: 0.18 * safeVelocity,
        envelope: 'sine',
      });
    } catch {
      // Gracefully ignore audio synthesis errors
    }
  }
}

export const audioService = new AudioService();
export default audioService;
