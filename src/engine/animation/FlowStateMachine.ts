import {
  SIGNATURE_LINE_SEQUENCE,
  TRICK_DEFS,
  type BeatRating,
  type TrickId,
} from '../types';
import type { BeatClock } from '../audio/BeatClock';

export interface FlowCallbacks {
  onTrickStart?: (
    trickId: TrickId,
    points: number,
    rating: BeatRating,
    isSwitch: boolean,
    isAirBonus: boolean,
    multiplier: number,
    chain: string[]
  ) => void;
  onTrickLand?: (trickId: TrickId, impactStrength: number) => void;
  onLineBonus?: (title: string, zhName: string, bonusPoints: number, color: string) => void;
  onComboBank?: (score: number, multiplier: number, chainCount: number, totalScore: number) => void;
}

export interface FlowPoseState {
  activeTrick: TrickId | null;
  trickProgress: number;
  trickTime: number;
  isSwitch: boolean;
  stanceBlend: number;
  isAirborne: boolean;
  leanBias: number;
  manualActive: boolean;
  manualTime: number;
  lineAutoActive: boolean;
  comboScore: number;
  comboMultiplier: number;
  comboTimerNorm: number;
  totalScore: number;
  bestMultiplier: number;
  linesCompleted: number;
  lastBeatRating: BeatRating;
}

const COMBO_WINDOW_SEC = 3.8;

/**
 * V2 Longboard Dancing & Freestyle Flow State Machine:
 * - Full 12-trick repertoire + Nose Manual bridge + Fakie/Switch auto-mirroring
 * - Authentic "一条线 (Dancing Line)" & "社长级神仙一条线 (Master Line)" detection & bonus
 * - One-Key Auto Signature Line macro (Q) for seamless showcase flow
 * - Coleman Slide & Ramp Big Air combo integration
 */
export class FlowStateMachine {
  public activeTrick: TrickId | null = null;
  public trickElapsed = 0;
  public trickDuration = 0;
  public trickProgress = 0;

  public isSwitch = false;
  public stanceBlend = 0;
  public manualTime = 0;
  private manualScoreAccum = 0;
  private slideScoreAccum = 0;
  private grindScoreAccum = 0;
  private wallScoreAccum = 0;

  private bufferedTrick: TrickId | null = null;
  private autoQueue: TrickId[] = [];
  private stanceFlippedThisTrick = false;

  // Flow Combo & Line Bonus Tracking
  public comboScore = 0;
  public comboMultiplier = 1;
  public bestMultiplier = 1;
  public comboTimer = 0;
  public totalScore = 0;
  public bestLineScore = 0;
  public linesCompleted = 0;
  public lastBeatRating: BeatRating = 'NONE';
  private chainNames: string[] = [];
  private chainIds: TrickId[] = [];
  private lastTrickId: TrickId | null = null;
  private dancingLineAwardedInCombo = false;
  private masterLineAwardedInCombo = false;

  private readonly beatClock: BeatClock;
  private readonly callbacks: FlowCallbacks;

  constructor(beatClock: BeatClock, callbacks: FlowCallbacks = {}) {
    this.beatClock = beatClock;
    this.callbacks = callbacks;
  }

  public reset(): void {
    this.activeTrick = null;
    this.trickElapsed = 0;
    this.trickDuration = 0;
    this.trickProgress = 0;
    this.isSwitch = false;
    this.stanceBlend = 0;
    this.manualTime = 0;
    this.manualScoreAccum = 0;
    this.slideScoreAccum = 0;
    this.grindScoreAccum = 0;
    this.wallScoreAccum = 0;
    this.bufferedTrick = null;
    this.autoQueue = [];
    this.comboScore = 0;
    this.comboMultiplier = 1;
    this.bestMultiplier = 1;
    this.comboTimer = 0;
    this.totalScore = 0;
    this.bestLineScore = 0;
    this.linesCompleted = 0;
    this.lastBeatRating = 'NONE';
    this.chainNames = [];
    this.chainIds = [];
    this.lastTrickId = null;
    this.dancingLineAwardedInCombo = false;
    this.masterLineAwardedInCombo = false;
  }

  public addExternalBonus(points: number, tag?: string, bumpMult = false): void {
    if (this.comboTimer > 0 && bumpMult) {
      this.comboMultiplier = Math.min(10, this.comboMultiplier + 1);
      this.bestMultiplier = Math.max(this.bestMultiplier, this.comboMultiplier);
    }
    this.comboScore += points;
    this.comboTimer = COMBO_WINDOW_SEC;
    if (tag) this.chainNames.push(tag);
  }

  /**
   * Triggers the signature Longboard Dancing "一条线" sequence (Q key)!
   */
  public triggerSignatureLine(): void {
    this.autoQueue = [...SIGNATURE_LINE_SEQUENCE];
    const first = this.autoQueue.shift()!;
    this.requestTrick(first, false);
  }

  public requestTrick(
    trickId: TrickId,
    isRampAir = false,
    extraScoreMult = 1.0,
    speedMult = 1.0
  ): void {
    if (trickId === 'manual') return;

    if (this.activeTrick && this.activeTrick !== 'manual') {
      if (this.trickProgress >= 0.48) {
        this.bufferedTrick = trickId;
      }
      return;
    }

    this.startTrick(trickId, isRampAir, extraScoreMult, speedMult);
  }

  private startTrick(
    trickId: TrickId,
    isRampAir: boolean,
    extraScoreMult = 1.0,
    speedMult = 1.0
  ): void {
    const def = TRICK_DEFS[trickId];
    this.activeTrick = trickId;
    this.trickElapsed = 0;
    this.trickDuration = def.duration / Math.max(0.75, speedMult);
    this.trickProgress = 0;
    this.bufferedTrick = null;
    this.stanceFlippedThisTrick = false;

    const rating = this.beatClock.judgeTiming();
    this.lastBeatRating = rating;

    const isFresh = this.lastTrickId !== trickId;
    const ratingMult = rating === 'PERFECT' ? 1.5 : rating === 'SMOOTH' ? 1.2 : 1.0;
    const fakieMult = this.isSwitch ? 1.3 : 1.0;
    const airBonus = isRampAir && Boolean(def.airFriendly);
    const airMult = airBonus ? 1.6 : 1.0;
    const points = Math.round(
      def.baseScore *
        ratingMult *
        fakieMult *
        airMult *
        extraScoreMult *
        (isFresh ? 1.0 : 0.72)
    );

    if (this.comboTimer > 0) {
      this.comboMultiplier = Math.min(
        10,
        this.comboMultiplier + (isFresh ? 1 : rating === 'PERFECT' ? 1 : 0)
      );
    } else {
      this.comboMultiplier = rating === 'PERFECT' ? 2 : 1;
      this.chainNames = [];
      this.chainIds = [];
      this.dancingLineAwardedInCombo = false;
      this.masterLineAwardedInCombo = false;
    }
    this.bestMultiplier = Math.max(this.bestMultiplier, this.comboMultiplier);

    this.comboScore += points;
    this.comboTimer = COMBO_WINDOW_SEC;
    this.lastTrickId = trickId;
    this.chainIds.push(trickId);

    const prefix = airBonus ? 'AIR ' : this.isSwitch ? 'FAKIE ' : '';
    this.chainNames.push(`${prefix}${def.zhName}`);

    this.callbacks.onTrickStart?.(
      trickId,
      points,
      rating,
      this.isSwitch,
      airBonus,
      this.comboMultiplier,
      this.chainNames
    );

    this.checkSignatureLines();
  }

  private checkSignatureLines(): void {
    // 1. Dancing 一条线: 3+ distinct Dancing footwork moves in one combo!
    const distinctDancing = new Set(
      this.chainIds.filter((id) => TRICK_DEFS[id].category === 'dancing')
    );
    const distinctFreestyle = new Set(
      this.chainIds.filter((id) => TRICK_DEFS[id].category === 'freestyle')
    );
    const hasStanceFlip = this.chainIds.some((id) => TRICK_DEFS[id].flipsStance);

    if (!this.dancingLineAwardedInCombo && distinctDancing.size >= 3) {
      this.dancingLineAwardedInCombo = true;
      this.linesCompleted++;
      this.comboScore += 600;
      this.comboMultiplier = Math.min(10, this.comboMultiplier + 1);
      this.bestMultiplier = Math.max(this.bestMultiplier, this.comboMultiplier);
      this.callbacks.onLineBonus?.(
        'DANCING FLOW LINE!',
        '🌸 樱花长板「一条线」达成',
        600,
        '#ff6ba9'
      );
    } else if (
      !this.masterLineAwardedInCombo &&
      distinctDancing.size >= 2 &&
      distinctFreestyle.size >= 2 &&
      hasStanceFlip
    ) {
      this.masterLineAwardedInCombo = true;
      this.linesCompleted++;
      this.comboScore += 1200;
      this.comboMultiplier = Math.min(10, this.comboMultiplier + 2);
      this.bestMultiplier = Math.max(this.bestMultiplier, this.comboMultiplier);
      this.callbacks.onLineBonus?.(
        'PRESIDENT MASTER LINE!!',
        '✨ 社长级神仙一条线（走板+Fakie+平花）',
        1200,
        '#f59e0b'
      );
    }
  }

  public isMidFlip(): boolean {
    return (
      (this.activeTrick === 'frontflip' || this.activeTrick === 'backflip') &&
      this.trickProgress > 0.14 &&
      this.trickProgress < 0.78
    );
  }

  public cancelComboOnBail(): number {
    const lost = Math.round(this.comboScore * this.comboMultiplier);
    this.activeTrick = null;
    this.trickElapsed = 0;
    this.trickProgress = 0;
    this.bufferedTrick = null;
    this.autoQueue = [];
    this.comboScore = 0;
    this.comboMultiplier = 1;
    this.comboTimer = 0;
    this.chainNames = [];
    this.chainIds = [];
    this.lastTrickId = null;
    this.dancingLineAwardedInCombo = false;
    this.masterLineAwardedInCombo = false;
    return lost;
  }

  public forceBankNow(): void {
    if (this.comboScore > 0) {
      const banked = Math.round(this.comboScore * this.comboMultiplier);
      const mult = this.comboMultiplier;
      const count = this.chainNames.length;
      this.totalScore += banked;
      this.bestLineScore = Math.max(this.bestLineScore, banked);
      this.comboScore = 0;
      this.comboMultiplier = 1;
      this.comboTimer = 0;
      this.chainNames = [];
      this.chainIds = [];
      this.lastTrickId = null;
      this.callbacks.onComboBank?.(banked, mult, count, this.totalScore);
    }
  }

  public update(
    dt: number,
    manualHeld: boolean,
    carveIntensity: number,
    isSliding = false,
    isRampAir = false,
    isGrinding = false,
    isWallCarving = false
  ): FlowPoseState {
    // Coleman Slide, 50-50 Rail Grind, and Banked Wallride feed live Flow combo continuously!
    if (isSliding) {
      this.comboTimer = Math.max(this.comboTimer, COMBO_WINDOW_SEC * 0.9);
      this.slideScoreAccum += dt * 190;
      if (this.slideScoreAccum >= 30) {
        this.comboScore += Math.floor(this.slideScoreAccum);
        this.slideScoreAccum -= Math.floor(this.slideScoreAccum);
      }
    }
    if (isGrinding) {
      this.comboTimer = Math.max(this.comboTimer, COMBO_WINDOW_SEC);
      this.grindScoreAccum += dt * 260;
      if (this.grindScoreAccum >= 25) {
        const add = Math.floor(this.grindScoreAccum);
        this.comboScore += add;
        this.grindScoreAccum -= add;
      }
    }
    if (isWallCarving) {
      this.comboTimer = Math.max(this.comboTimer, COMBO_WINDOW_SEC * 0.92);
      this.wallScoreAccum += dt * 170;
      if (this.wallScoreAccum >= 25) {
        const add = Math.floor(this.wallScoreAccum);
        this.comboScore += add;
        this.wallScoreAccum -= add;
      }
    }

    // Holdable Nose Manual (disabled while grinding/sliding/airborne)
    if (!this.activeTrick && manualHeld && !isSliding && !isRampAir && !isGrinding) {
      this.activeTrick = 'manual';
      this.trickElapsed = 0;
      this.trickDuration = 1.0;
      this.manualTime = 0;
      this.manualScoreAccum = 0;
      const rating = this.beatClock.judgeTiming();
      this.lastBeatRating = rating;
      const def = TRICK_DEFS.manual;
      if (this.comboTimer > 0) {
        this.comboMultiplier = Math.min(10, this.comboMultiplier + (this.lastTrickId !== 'manual' ? 1 : 0));
      } else {
        this.comboMultiplier = 1;
        this.chainNames = [];
        this.chainIds = [];
      }
      this.bestMultiplier = Math.max(this.bestMultiplier, this.comboMultiplier);
      this.comboScore += def.baseScore;
      this.comboTimer = COMBO_WINDOW_SEC;
      this.lastTrickId = 'manual';
      this.chainNames.push(this.isSwitch ? 'FAKIE 翘板滑行' : '翘板滑行');
      this.callbacks.onTrickStart?.(
        'manual',
        def.baseScore,
        rating,
        this.isSwitch,
        false,
        this.comboMultiplier,
        this.chainNames
      );
    }

    if (this.activeTrick === 'manual') {
      if (manualHeld && !isSliding && !isRampAir) {
        this.manualTime += dt;
        this.trickElapsed += dt;
        this.trickProgress = this.manualTime % 1.0;
        this.comboTimer = COMBO_WINDOW_SEC;
        this.manualScoreAccum += dt * 155;
        if (this.manualScoreAccum >= 25) {
          const add = Math.floor(this.manualScoreAccum);
          this.comboScore += add;
          this.manualScoreAccum -= add;
        }
      } else {
        this.callbacks.onTrickLand?.('manual', 1.4);
        this.activeTrick = null;
        this.manualTime = 0;
        this.trickProgress = 0;
      }
    } else if (this.activeTrick) {
      this.trickElapsed += dt;
      this.trickProgress = Math.min(1, this.trickElapsed / Math.max(0.01, this.trickDuration));

      // Flip Regular <-> Fakie/Switch smoothly at midpoint of Pivot 180 or Bigspin!
      const def = TRICK_DEFS[this.activeTrick];
      if (def.flipsStance && !this.stanceFlippedThisTrick && this.trickProgress >= 0.52) {
        this.isSwitch = !this.isSwitch;
        this.stanceFlippedThisTrick = true;
      }

      if (this.trickProgress >= 1) {
        const finished = this.activeTrick;
        const impact =
          finished === 'frontflip' ||
          finished === 'backflip' ||
          finished === 'tiger_claw' ||
          finished === 'finger_flip' ||
          finished === 'bigspin'
            ? 5.6
            : finished === 'aero_grab' || finished === 'ghostride_kickflip' || finished === 'moonwalk_360'
            ? 4.0
            : 1.6;
        this.callbacks.onTrickLand?.(finished, impact);
        this.activeTrick = null;
        this.trickProgress = 0;

        if (this.bufferedTrick) {
          const next = this.bufferedTrick;
          this.bufferedTrick = null;
          this.autoQueue = [];
          this.startTrick(next, isRampAir);
        } else if (this.autoQueue.length > 0) {
          const next = this.autoQueue.shift()!;
          this.startTrick(next, isRampAir);
        }
      }
    }

    // Smooth stance blend
    const targetStance = this.isSwitch ? 1 : 0;
    this.stanceBlend += (targetStance - this.stanceBlend) * Math.min(1, dt * 11);

    // Combo banking timer
    if (this.comboTimer > 0 && !this.activeTrick && !isSliding && !isRampAir && !isGrinding && !isWallCarving) {
      const decayScale = carveIntensity > 0.55 ? 0.65 : 1.0;
      this.comboTimer = Math.max(0, this.comboTimer - dt * decayScale);
      if (this.comboTimer === 0 && this.comboScore > 0) {
        this.forceBankNow();
      }
    }

    // Authentic deck lean bias driven by footwork weight-shift
    let leanBias = 0;
    const p = this.trickProgress;
    if (this.activeTrick === 'cross_step' || this.activeTrick === 'look_back') {
      leanBias = Math.sin(p * Math.PI * 2) * 0.62;
    } else if (this.activeTrick === 'peter_pan' || this.activeTrick === 'walk_the_dog') {
      leanBias = Math.sin(p * Math.PI * 4) * 0.72;
    } else if (this.activeTrick === 'pivot_180') {
      leanBias = Math.sin(p * Math.PI) * 0.35;
    }

    const isTrickAir =
      (this.activeTrick === 'frontflip' ||
        this.activeTrick === 'backflip' ||
        this.activeTrick === 'tiger_claw' ||
        this.activeTrick === 'bigspin' ||
        this.activeTrick === 'aero_grab' ||
        this.activeTrick === 'finger_flip') &&
      p > 0.12 &&
      p < 0.88;

    return {
      activeTrick: this.activeTrick,
      trickProgress: this.trickProgress,
      trickTime: this.trickElapsed,
      isSwitch: this.isSwitch,
      stanceBlend: this.stanceBlend,
      isAirborne: isTrickAir || isRampAir,
      leanBias,
      manualActive: this.activeTrick === 'manual',
      manualTime: this.manualTime,
      lineAutoActive: this.autoQueue.length > 0,
      comboScore: this.comboScore,
      comboMultiplier: this.comboMultiplier,
      comboTimerNorm: this.comboTimer / COMBO_WINDOW_SEC,
      totalScore: this.totalScore,
      bestMultiplier: this.bestMultiplier,
      linesCompleted: this.linesCompleted,
      lastBeatRating: this.lastBeatRating,
    };
  }
}
