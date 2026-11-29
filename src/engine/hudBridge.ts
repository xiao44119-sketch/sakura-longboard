import type { BeatRating, BiomeId, GameMode, GrindStyle, TrickId } from './types';

/**
 * Shopify Skate-inspired zero-re-render mutable telemetry bridge (V3.0 Grand Odyssey).
 */
export interface HudTelemetry {
  speedKmh: number;
  speedMs: number;
  distanceM: number;
  leanNorm: number;
  deckFlex: number;
  biomeId: BiomeId;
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
  // Skills & Power-ups
  nitroEnergy: number; // 0..100
  nitroActive: boolean;
  bulletTimeActive: boolean;
  hasShield: boolean;
  magnetLeft: number; // seconds
  speedLineIntensity: number; // 0..1 drives radial anime speed lines!
  // Trick & Flow
  activeTrick: TrickId | null;
  trickProgress: number;
  comboScore: number;
  comboMultiplier: number;
  comboTimerNorm: number;
  totalScore: number;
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
  leanNorm: 0,
  deckFlex: 0,
  biomeId: 'sakura',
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
  nitroEnergy: 45,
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
