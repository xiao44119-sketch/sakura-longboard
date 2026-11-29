import { create } from 'zustand';
import type { BeatRating, CameraMode, GameMode, QualityMode, TrickId } from '../engine/types';

export interface TrickCallout {
  id: number;
  trickId?: TrickId;
  title: string;
  zhName: string;
  points: number;
  rating: BeatRating;
  isSwitch: boolean;
  isSpecialBanner?: boolean; // e.g., 一条线 LINE BONUS / RAMP BIG AIR / COLEMAN SLIDE
  color: string;
}

export interface ComboBankEvent {
  id: number;
  score: number;
  multiplier: number;
  chainCount: number;
}

export interface ChallengeSummary {
  score: number;
  bestMultiplier: number;
  petalsCollected: number;
  linesCompleted: number;
  distanceM: number;
  rank: 'S+' | 'S' | 'A' | 'B';
}

interface GameUIState {
  started: boolean;
  hideAllUi: boolean;
  customizerOpen: boolean;
  panelOpen: boolean; // Hotkey (Tab/Esc) or stop-triggered full trick & controls panel!
  muted: boolean;
  bgmEnabled: boolean;
  cameraMode: CameraMode;
  gameMode: GameMode;
  qualityMode: QualityMode;
  dockTab: 'dancing' | 'freestyle';
  outfitId: string;
  deckId: string;
  bestScore: number;
  bestChallengeScore: number;
  bestCombo: number;
  lastCallout: TrickCallout | null;
  lastBank: ComboBankEvent | null;
  comboChain: string[];
  challengeResult: ChallengeSummary | null;

  setStarted: (v: boolean) => void;
  setHideAllUi: (v: boolean) => void;
  setCustomizerOpen: (v: boolean) => void;
  setPanelOpen: (v: boolean) => void;
  togglePanelOpen: () => void;
  toggleMuted: () => void;
  toggleBgm: () => void;
  cycleCameraMode: () => void;
  setCameraMode: (m: CameraMode) => void;
  setGameMode: (m: GameMode) => void;
  toggleQualityMode: () => void;
  setQualityMode: (q: QualityMode) => void;
  setDockTab: (tab: 'dancing' | 'freestyle') => void;
  setOutfitId: (id: string) => void;
  setDeckId: (id: string) => void;
  pushCallout: (callout: Omit<TrickCallout, 'id'>, chain?: string[]) => void;
  bankCombo: (score: number, multiplier: number, chainCount: number, totalScore: number) => void;
  finishChallenge: (summary: ChallengeSummary) => void;
  clearChallengeResult: () => void;
  clearChain: () => void;
}

let calloutSeq = 1;
let bankSeq = 1;

const loadSaved = (key: string, fallback: number): number => {
  try {
    const val = Number(localStorage.getItem(key));
    return Number.isFinite(val) && val > 0 ? val : fallback;
  } catch {
    return fallback;
  }
};

const defaultQuality: QualityMode =
  typeof window !== 'undefined' && window.innerWidth <= 768 ? 'lite' : 'cinema';

export const useGameStore = create<GameUIState>((set) => ({
  started: false,
  hideAllUi: false,
  customizerOpen: false,
  panelOpen: false,
  muted: false,
  bgmEnabled: true,
  cameraMode: 'chase',
  gameMode: 'cruise',
  qualityMode: defaultQuality,
  dockTab: 'dancing',
  outfitId: 'kamakura_blue',
  deckId: 'sakura_bloom',
  bestScore: loadSaved('sakura_lb_best_score', 0),
  bestChallengeScore: loadSaved('sakura_lb_best_challenge', 0),
  bestCombo: loadSaved('sakura_lb_best_combo', 0),
  lastCallout: null,
  lastBank: null,
  comboChain: [],
  challengeResult: null,

  setStarted: (started) => set({ started, panelOpen: false }),
  setHideAllUi: (hideAllUi) => set({ hideAllUi }),
  setCustomizerOpen: (customizerOpen) => set({ customizerOpen }),
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  togglePanelOpen: () => set((s) => ({ panelOpen: !s.panelOpen })),
  toggleMuted: () => set((s) => ({ muted: !s.muted })),
  toggleBgm: () => set((s) => ({ bgmEnabled: !s.bgmEnabled })),
  cycleCameraMode: () =>
    set((s) => {
      const order: CameraMode[] = ['chase', 'side', 'low', 'extreme'];
      const next = order[(order.indexOf(s.cameraMode) + 1) % order.length];
      return { cameraMode: next };
    }),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  setGameMode: (gameMode) => set({ gameMode, challengeResult: null }),
  toggleQualityMode: () =>
    set((s) => ({ qualityMode: s.qualityMode === 'cinema' ? 'lite' : 'cinema' })),
  setQualityMode: (qualityMode) => set({ qualityMode }),
  setDockTab: (dockTab) => set({ dockTab }),
  setOutfitId: (outfitId) => set({ outfitId }),
  setDeckId: (deckId) => set({ deckId }),

  pushCallout: (callout, chain) =>
    set((s) => ({
      lastCallout: { ...callout, id: calloutSeq++ },
      comboChain: chain ? chain.slice(-7) : s.comboChain,
    })),

  bankCombo: (score, multiplier, chainCount, totalScore) =>
    set((s) => {
      const bestScore = Math.max(s.bestScore, totalScore);
      const bestCombo = Math.max(s.bestCombo, score);
      try {
        localStorage.setItem('sakura_lb_best_score', String(bestScore));
        localStorage.setItem('sakura_lb_best_combo', String(bestCombo));
      } catch {
        // ignore storage errors
      }
      return {
        bestScore,
        bestCombo,
        comboChain: [],
        lastBank: {
          id: bankSeq++,
          score,
          multiplier,
          chainCount,
        },
      };
    }),

  finishChallenge: (summary) =>
    set((s) => {
      const bestChallengeScore = Math.max(s.bestChallengeScore, summary.score);
      const bestScore = Math.max(s.bestScore, summary.score);
      try {
        localStorage.setItem('sakura_lb_best_challenge', String(bestChallengeScore));
        localStorage.setItem('sakura_lb_best_score', String(bestScore));
      } catch {
        // ignore storage errors
      }
      return {
        bestChallengeScore,
        bestScore,
        challengeResult: summary,
      };
    }),

  clearChallengeResult: () => set({ challengeResult: null }),
  clearChain: () => set({ comboChain: [] }),
}));
