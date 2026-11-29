import type { BeatRating, GameMode, TrickId } from './types';

/**
 * Shopify Skate-inspired zero-re-render mutable telemetry bridge.
 */
export interface HudTelemetry {
  speedKmh: number;
  speedMs: number;
  distanceM: number;
  leanNorm: number; // -1..1
  deckFlex: number; // 0..1
  isSwitch: boolean; // Fakie / Switch stance
  isSliding: boolean; // Coleman Slide active
  isRampAir: boolean; // Airborne off coastal ramp
  isBailing: boolean; // Wipeout / falling animation active
  isStopped: boolean; // Rider braked to a full stop
  airHeight: number;
  activeTrick: TrickId | null;
  trickProgress: number;
  comboScore: number;
  comboMultiplier: number;
  comboTimerNorm: number;
  totalScore: number;
  petalsCollected: number;
  lineAutoActive: boolean;
  gameMode: GameMode;
  challengeTimeLeft: number; // seconds left in 60s Flow Challenge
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
  isSwitch: false,
  isSliding: false,
  isRampAir: false,
  isBailing: false,
  isStopped: false,
  airHeight: 0,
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
