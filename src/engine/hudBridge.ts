import type {
  BeatRating,
  BiomeId,
  CombatItemKind,
  ControlStyle,
  GameMode,
  GrindStyle,
  StageId,
  TrickId,
} from './types';

export interface RacerProgressPin {
  id: string;
  label: string;
  color: string;
  progressNorm: number; // 0..1 across full race distance
  isPlayer: boolean;
  isGhost?: boolean;
}

/**
 * Shopify Skate-inspired zero-re-render mutable telemetry bridge (V4.0 Circuit / Ghost / Combat / Pro / MP).
 */
export interface HudTelemetry {
  speedKmh: number;
  speedMs: number;
  distanceM: number;
  gradePct: number; // + uphill %, - downhill %
  leanNorm: number;
  deckFlex: number;
  biomeId: BiomeId;
  stageId: StageId;
  isCircuit: boolean;
  isSwitch: boolean;
  isSliding: boolean;
  isRampAir: boolean;
  isGrinding: boolean;
  grindStyle: GrindStyle;
  isWallCarving: boolean;
  onSand: boolean;
  onIce: boolean;
  isBailing: boolean;
  isStopped: boolean;
  airHeight: number;

  // V4.0 Circuit Timing, Placement & Ghost Delta
  raceElapsedSec: number;
  currentLap: number;
  totalLaps: number;
  lapProgressNorm: number; // 0..1
  raceRank: number; // 1..4 (or 1..N in MP)
  totalRacers: number;
  ghostActive: boolean;
  ghostDeltaSec: number; // negative = ahead of PB ghost, positive = behind!
  racerPins: RacerProgressPin[];

  // V4.0 Combat Items & Incoming Missile Warning
  heldItem: CombatItemKind | null;
  incomingThreat: boolean;
  incomingThreatLabel: string;

  // V4.0 Pro Combo Mode Live Step Indicator
  controlStyle: ControlStyle;
  proPromptText: string; // e.g., "[A+J ✓] → [D+K ●] 交叉步"
  proPromptProgress: number; // 0..1 remaining window

  // Skills & Power-ups
  nitroEnergy: number; // 0..100
  nitroActive: boolean;
  bulletTimeActive: boolean;
  hasShield: boolean;
  magnetLeft: number;
  speedLineIntensity: number;

  // Trick & Flow
  activeTrick: TrickId | null;
  trickProgress: number;
  comboScore: number;
  comboMultiplier: number;
  comboTimerNorm: number;
  totalScore: number;
  bestLineScore: number;
  petalsCollected: number;
  lineAutoActive: boolean;
  gameMode: GameMode;
  challengeTimeLeft: number;
  beatPhase: number;
  beatPulse: number;
  pumpCharge: number;
  lastBeatRating: BeatRating;
  fps: number;
}

export const hudBridge: HudTelemetry = {
  speedKmh: 0,
  speedMs: 0,
  distanceM: 0,
  gradePct: -5,
  leanNorm: 0,
  deckFlex: 0,
  biomeId: 'sakura',
  stageId: 'sakura_loop',
  isCircuit: false,
  isSwitch: false,
  isSliding: false,
  isRampAir: false,
  isGrinding: false,
  grindStyle: '50_50',
  isWallCarving: false,
  onSand: false,
  onIce: false,
  isBailing: false,
  isStopped: false,
  airHeight: 0,

  raceElapsedSec: 0,
  currentLap: 1,
  totalLaps: 2,
  lapProgressNorm: 0,
  raceRank: 1,
  totalRacers: 1,
  ghostActive: false,
  ghostDeltaSec: 0,
  racerPins: [],

  heldItem: null,
  incomingThreat: false,
  incomingThreatLabel: '',

  controlStyle: 'arcade',
  proPromptText: '',
  proPromptProgress: 0,

  nitroEnergy: 60,
  nitroActive: false,
  bulletTimeActive: false,
  hasShield: false,
  magnetLeft: 0,
  speedLineIntensity: 0,

  activeTrick: null,
  trickProgress: 0,
  comboScore: 0,
  comboMultiplier: 1,
  comboTimerNorm: 0,
  totalScore: 0,
  bestLineScore: 0,
  petalsCollected: 0,
  lineAutoActive: false,
  gameMode: 'cruise',
  challengeTimeLeft: 60,
  beatPhase: 0,
  beatPulse: 0,
  pumpCharge: 0,
  lastBeatRating: 'NONE',
  fps: 60,
};
