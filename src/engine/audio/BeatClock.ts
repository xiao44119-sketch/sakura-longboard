import type { BeatRating } from '../types';

/**
 * 112 BPM Rhythm Clock for Longboard Dancing Beat-Sync Flow.
 */
export class BeatClock {
  public readonly bpm = 112;
  public readonly beatDuration = 60 / 112; // ~0.5357s
  public elapsed = 0;
  public beatIndex = 0;
  public phase = 0; // 0..1 within current quarter-note beat
  public pulse = 0; // sharp 1->0 glow envelope on each beat

  private lastBeatIndex = -1;
  private onBeatCallback?: (beatIndex: number) => void;

  public setOnBeat(cb: (beatIndex: number) => void): void {
    this.onBeatCallback = cb;
  }

  public reset(): void {
    this.elapsed = 0;
    this.beatIndex = 0;
    this.lastBeatIndex = -1;
    this.phase = 0;
    this.pulse = 0;
  }

  public update(dt: number): void {
    this.elapsed += dt;
    const totalBeats = this.elapsed / this.beatDuration;
    this.beatIndex = Math.floor(totalBeats);
    this.phase = totalBeats - this.beatIndex;

    // Sharp attack, smooth exponential decay pulse for HUD & world rhythm accents
    this.pulse = Math.pow(Math.max(0, 1 - this.phase * 2.4), 2.2);

    if (this.beatIndex !== this.lastBeatIndex) {
      this.lastBeatIndex = this.beatIndex;
      this.onBeatCallback?.(this.beatIndex);
    }
  }

  /**
   * Evaluates how close the player's trick input is to the nearest quarter-note beat.
   * Generous flow-friendly windows so dancing feels empowering, never punishing.
   */
  public judgeTiming(): BeatRating {
    const distToBeat = Math.min(this.phase, 1 - this.phase);
    if (distToBeat <= 0.19) return 'PERFECT';
    if (distToBeat <= 0.34) return 'SMOOTH';
    return 'NONE';
  }
}
