import type { BeatRating, TrickId } from '../types';

/**
 * Zero-asset procedural WebAudio soundscape:
 * - Warm Japanese City-Pop / Chillhop Rhodes Maj7 progression synced to 112 BPM BeatClock
 * - Filtered urethane wheel rolling hum + coastal surf breeze
 * - Dynamic carve swoosh, push kick, deck pop/catch, and beat-sync sparkle chimes
 */
export class SkateAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  // Continuous rolling wheels + ocean breeze layers
  private wheelGain: GainNode | null = null;
  private wheelFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;

  private muted = false;
  private bgmEnabled = true;
  private initialized = false;

  // Fmaj7 -> Em7 -> Dm7 -> Cmaj7 (dreamy Kamakura sakura coast city-pop progression)
  private readonly chords: number[][] = [
    [174.61, 220.0, 261.63, 329.63, 392.0], // Fmaj9
    [164.81, 196.0, 246.94, 293.66, 392.0], // Em7
    [146.83, 174.61, 220.0, 261.63, 329.63], // Dm9
    [130.81, 164.81, 196.0, 246.94, 293.66], // Cmaj9
  ];

  private readonly bassNotes: number[] = [87.31, 82.41, 73.42, 65.41];
  private readonly pentatonicSparkle = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.72;
    this.masterGain.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.bgmEnabled ? 0.42 : 0;
    this.musicGain.connect(this.masterGain);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.78;
    this.sfxGain.connect(this.masterGain);

    this.setupContinuousBeds();
    this.initialized = true;
  }

  private createNoiseBuffer(seconds = 2): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      // Pink-ish warm noise for urethane wheels & ocean waves
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.2;
    }
    return buffer;
  }

  private setupContinuousBeds(): void {
    const ctx = this.ctx!;
    const noiseBuf = this.createNoiseBuffer(3);

    // 1. Urethane longboard wheels rolling on coastal asphalt
    const wheelSrc = ctx.createBufferSource();
    wheelSrc.buffer = noiseBuf;
    wheelSrc.loop = true;

    this.wheelFilter = ctx.createBiquadFilter();
    this.wheelFilter.type = 'bandpass';
    this.wheelFilter.frequency.value = 260;
    this.wheelFilter.Q.value = 1.4;

    this.wheelGain = ctx.createGain();
    this.wheelGain.gain.value = 0.0;

    wheelSrc.connect(this.wheelFilter);
    this.wheelFilter.connect(this.wheelGain);
    this.wheelGain.connect(this.sfxGain!);
    wheelSrc.start();

    // 2. Soft coastal ocean breeze & surf wash
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;

    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 540;

    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.05;

    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.sfxGain!);
    windSrc.start();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.05);
    }
  }

  public setBgmEnabled(enabled: boolean): void {
    this.bgmEnabled = enabled;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(enabled ? 0.42 : 0, this.ctx.currentTime, 0.08);
    }
  }

  public updateContinuous(
    speedMs: number,
    carveIntensity: number,
    airborne: boolean,
    isSliding = false,
    isGrinding = false
  ): void {
    if (!this.ctx || !this.wheelGain || !this.wheelFilter || !this.windGain || !this.windFilter) return;
    const now = this.ctx.currentTime;

    const rollVol = airborne
      ? 0.0
      : isGrinding
      ? 0.38
      : isSliding
      ? Math.min(0.42, 0.28 + speedMs * 0.008)
      : Math.min(0.28, (speedMs / 18) * 0.22 + carveIntensity * 0.14);
    const rollFreq = isGrinding
      ? 2350 + speedMs * 48 // crisp metallic 50-50 rail grind ring!
      : isSliding
      ? 920 + speedMs * 42 // gritty Coleman urethane slide hiss!
      : 200 + speedMs * 24 + carveIntensity * 340;
    this.wheelFilter.Q.setTargetAtTime(isGrinding ? 4.8 : 1.4, now, 0.04);
    this.wheelGain.gain.setTargetAtTime(rollVol, now, 0.05);
    this.wheelFilter.frequency.setTargetAtTime(rollFreq, now, 0.05);

    const breezeVol = 0.045 + Math.min(0.18, (speedMs / 22) * 0.12) + carveIntensity * 0.05;
    this.windGain.gain.setTargetAtTime(breezeVol, now, 0.12);
    this.windFilter.frequency.setTargetAtTime(420 + speedMs * 42, now, 0.12);
  }

  /**
   * Called every quarter-note beat from BeatClock (112 BPM) to drive the procedural City-Pop beat.
   */
  public onBeat(beatIndex: number): void {
    if (!this.ctx || !this.musicGain || this.muted || !this.bgmEnabled || this.ctx.state !== 'running') {
      return;
    }

    const now = this.ctx.currentTime;
    const stepInBar = beatIndex % 4;
    const chordIdx = Math.floor(beatIndex / 4) % this.chords.length;

    // 1. Warm Kick on 0 & 2
    if (stepInBar === 0 || stepInBar === 2) {
      this.playKick(now, stepInBar === 0 ? 0.48 : 0.36);
    }

    // 2. Crisp Lo-Fi Snare / Rim on 1 & 3
    if (stepInBar === 1 || stepInBar === 3) {
      this.playSnareRim(now, 0.24);
    }

    // 3. Soft Offbeat Hi-Hat shimmer
    this.playHiHat(now, 0.06);
    this.playHiHat(now + 60 / 112 / 2, 0.045);

    // 4. Warm Rhodes Electric Piano chord stab on beat 0 & gentle syncopation on beat 2.5
    if (stepInBar === 0) {
      this.playRhodesChord(now, this.chords[chordIdx], 1.7, 0.14);
      this.playBass(now, this.bassNotes[chordIdx], 0.9, 0.26);
    } else if (stepInBar === 2) {
      this.playRhodesChord(now + (60 / 112) * 0.5, this.chords[chordIdx], 0.75, 0.09);
      this.playBass(now, this.bassNotes[chordIdx] * 1.5, 0.42, 0.16);
    }
  }

  private playKick(time: number, gainAmt: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.12);
    g.gain.setValueAtTime(gainAmt, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
    osc.connect(g);
    g.connect(this.musicGain!);
    osc.start(time);
    osc.stop(time + 0.25);
  }

  private playSnareRim(time: number, gainAmt: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, time);
    osc.frequency.exponentialRampToValueAtTime(180, time + 0.05);
    g.gain.setValueAtTime(gainAmt, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
    osc.connect(g);
    g.connect(this.musicGain!);
    osc.start(time);
    osc.stop(time + 0.1);
  }

  private playHiHat(time: number, gainAmt: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = 6400 + Math.random() * 1400;
    filter.type = 'highpass';
    filter.frequency.value = 5000;
    g.gain.setValueAtTime(gainAmt, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain!);
    osc.start(time);
    osc.stop(time + 0.05);
  }

  private playRhodesChord(time: number, freqs: number[], duration: number, gainAmt: number): void {
    const ctx = this.ctx!;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1950, time);
    lp.frequency.exponentialRampToValueAtTime(750, time + duration);
    lp.connect(this.musicGain!);

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.value = f;
      const start = time + idx * 0.014; // dreamy Rhodes strum arpeggiation
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(gainAmt / freqs.length, start + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0008, start + duration);
      osc.connect(g);
      g.connect(lp);
      osc.start(start);
      osc.stop(start + duration + 0.04);
    });
  }

  private playBass(time: number, freq: number, duration: number, gainAmt: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    lp.type = 'lowpass';
    lp.frequency.value = 440;
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(gainAmt, time + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, time + duration);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.musicGain!);
    osc.start(time);
    osc.stop(time + duration + 0.04);
  }

  public playTrickTrigger(trickId: TrickId, rating: BeatRating, comboMult: number): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;

    // 1. Wood deck pop / step percussion
    const popOsc = this.ctx.createOscillator();
    const popGain = this.ctx.createGain();
    popOsc.type = 'triangle';
    const isAirTrick =
      trickId === 'frontflip' ||
      trickId === 'backflip' ||
      trickId === 'tiger_claw' ||
      trickId === 'bigspin' ||
      trickId === 'aero_grab' ||
      trickId === 'finger_flip' ||
      trickId === 'ghostride_kickflip' ||
      trickId === 'moonwalk_360';
    popOsc.frequency.setValueAtTime(isAirTrick ? 290 : 195, now);
    popOsc.frequency.exponentialRampToValueAtTime(isAirTrick ? 95 : 78, now + 0.09);
    popGain.gain.setValueAtTime(isAirTrick ? 0.34 : 0.2, now);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    popOsc.connect(popGain);
    popGain.connect(this.sfxGain);
    popOsc.start(now);
    popOsc.stop(now + 0.12);

    // 2. Pentatonic anime Flow chime scaled by multiplier & beat rating
    const noteIdx = Math.min(this.pentatonicSparkle.length - 1, (comboMult - 1) % this.pentatonicSparkle.length);
    const baseFreq = this.pentatonicSparkle[noteIdx] * (rating === 'PERFECT' ? 1.5 : 1.0);
    const chime = this.ctx.createOscillator();
    const chimeGain = this.ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(baseFreq, now);
    if (rating === 'PERFECT') {
      chime.frequency.setValueAtTime(baseFreq * 1.25, now + 0.065);
    }
    chimeGain.gain.setValueAtTime(rating === 'NONE' ? 0.08 : 0.19, now);
    chimeGain.gain.exponentialRampToValueAtTime(0.001, now + (rating === 'PERFECT' ? 0.36 : 0.22));
    chime.connect(chimeGain);
    chimeGain.connect(this.sfxGain);
    chime.start(now);
    chime.stop(now + 0.38);
  }

  public playPumpSwoosh(strength: number): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = ctxSafeGain(this.ctx);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(380 + strength * 140, now + 0.16);
    g.gain.setValueAtTime(0.07 * strength, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playRampLaunch(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.28);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playPetalCollect(indexInLine: number, lineDone: boolean): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const freq = this.pentatonicSparkle[indexInLine % this.pentatonicSparkle.length] * (lineDone ? 1.5 : 1.0);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(lineDone ? 0.22 : 0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (lineDone ? 0.45 : 0.22));
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  public playLineBonus(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 987.77, 1318.5].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      const t = now + i * 0.05;
      osc.type = 'triangle';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  public playWipeout(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Heavy body impact thump
    const thud = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(140, now);
    thud.frequency.exponentialRampToValueAtTime(34, now + 0.24);
    tg.gain.setValueAtTime(0.5, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    thud.connect(tg);
    tg.connect(this.sfxGain);
    thud.start(now);
    thud.stop(now + 0.3);

    // Clattering bamboo board bounces on asphalt (3 rapid clicks)
    [0.08, 0.24, 0.42].forEach((delay, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      const t = now + delay;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320 - idx * 55, t);
      osc.frequency.exponentialRampToValueAtTime(110, t + 0.06);
      g.gain.setValueAtTime(0.24 - idx * 0.05, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.09);
    });
  }

  public playNitroBoost(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.38);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1800, now);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  public playBulletTime(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.42);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  public playTurboPad(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    [440, 660, 880].forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      const t = now + idx * 0.04;
      osc.type = 'triangle';
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playBoulderSmash(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(155, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.24);
    g.gain.setValueAtTime(0.38, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playPowerup(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    [587.33, 880, 1174.66].forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      const t = now + idx * 0.045;
      osc.type = 'sine';
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  public playComboBank(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      const t = now + i * 0.055;
      osc.type = 'triangle';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}

function ctxSafeGain(ctx: AudioContext): GainNode {
  return ctx.createGain();
}
