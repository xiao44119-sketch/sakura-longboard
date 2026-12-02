import { create } from 'zustand';
import type {
  BeatRating,
  BoardConfig,
  CameraMode,
  ControlStyle,
  GameMode,
  QualityMode,
  RiderAppearance,
  StageId,
  TrickId,
} from '../engine/types';
import type { RoomPeerInfo } from '../engine/race/MultiplayerSync';

export interface TrickCallout {
  id: number;
  trickId?: TrickId;
  title: string;
  zhName: string;
  points: number;
  rating: BeatRating;
  isSwitch: boolean;
  isSpecialBanner?: boolean;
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

export interface RaceStandingsRow {
  id: string;
  name: string;
  color: string;
  isPlayer: boolean;
  finishTimeSec?: number;
  score?: number;
  bestLineScore?: number;
}

export interface RaceSummary {
  mode: GameMode;
  stageId: StageId;
  stageName: string;
  timeSec: number;
  rank: number;
  totalRacers: number;
  medal: 'GOLD' | 'SILVER' | 'BRONZE' | 'CLEAR';
  isNewPb: boolean;
  prevBestSec: number | null;
  totalScore: number;
  bestLineScore: number;
  standings: RaceStandingsRow[];
}

interface GameUIState {
  started: boolean;
  hideAllUi: boolean;
  customizerOpen: boolean;
  panelOpen: boolean;
  roomModalOpen: boolean;
  muted: boolean;
  bgmEnabled: boolean;
  cameraMode: CameraMode;
  gameMode: GameMode;
  stageId: StageId;
  controlStyle: ControlStyle;
  qualityMode: QualityMode;
  dockTab: 'dancing' | 'freestyle';

  // V4.0 Deep Longboard Workshop & Rider Appearance
  outfitId: string;
  deckId: string;
  boardConfig: BoardConfig;
  riderAppearance: RiderAppearance;

  // Progression & Best Records
  bestScore: number;
  bestChallengeScore: number;
  bestCombo: number;
  stageBestTimes: Partial<Record<StageId, number>>;

  // Multiplayer Room UI state
  roomCode: string;
  roomNickname: string;
  roomOnline: boolean;
  roomPeers: RoomPeerInfo[];

  // Ephemeral UI overlays
  lastCallout: TrickCallout | null;
  lastBank: ComboBankEvent | null;
  comboChain: string[];
  challengeResult: ChallengeSummary | null;
  raceResult: RaceSummary | null;

  setStarted: (v: boolean) => void;
  setHideAllUi: (v: boolean) => void;
  setCustomizerOpen: (v: boolean) => void;
  setPanelOpen: (v: boolean) => void;
  togglePanelOpen: () => void;
  setRoomModalOpen: (v: boolean) => void;
  toggleMuted: () => void;
  toggleBgm: () => void;
  cycleCameraMode: () => void;
  setCameraMode: (m: CameraMode) => void;
  setGameMode: (m: GameMode) => void;
  setStageId: (s: StageId) => void;
  setControlStyle: (c: ControlStyle) => void;
  toggleControlStyle: () => void;
  toggleQualityMode: () => void;
  setQualityMode: (q: QualityMode) => void;
  setDockTab: (tab: 'dancing' | 'freestyle') => void;
  setOutfitId: (id: string) => void;
  setDeckId: (id: string) => void;
  updateBoardConfig: (partial: Partial<BoardConfig>) => void;
  updateRiderAppearance: (partial: Partial<RiderAppearance>) => void;
  setRoomState: (code: string, nickname: string, online: boolean, peers: RoomPeerInfo[]) => void;
  pushCallout: (callout: Omit<TrickCallout, 'id'>, chain?: string[]) => void;
  bankCombo: (score: number, multiplier: number, chainCount: number, totalScore: number) => void;
  finishChallenge: (summary: ChallengeSummary) => void;
  finishRace: (summary: RaceSummary) => void;
  clearChallengeResult: () => void;
  clearRaceResult: () => void;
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

const loadStageBestTimes = (): Partial<Record<StageId, number>> => {
  try {
    const raw = localStorage.getItem('sakura_lb_stage_best_times');
    return raw ? (JSON.parse(raw) as Partial<Record<StageId, number>>) : {};
  } catch {
    return {};
  }
};

const defaultQuality: QualityMode =
  typeof window !== 'undefined' && window.innerWidth <= 768 ? 'lite' : 'cinema';

const DEFAULT_BOARD: BoardConfig = {
  shapeId: 'dancer_48',
  deckId: 'sakura_bloom',
  griptapeId: 'clear_center',
  truckId: 'silver',
  wheelId: 'sakura_72',
};

const DEFAULT_RIDER: RiderAppearance = {
  outfitId: 'kamakura_blue',
  headgearId: 'cat_helmet',
  visorId: 'pill_eyes',
  backgearId: 'scarf',
};

export const useGameStore = create<GameUIState>((set) => ({
  started: false,
  hideAllUi: false,
  customizerOpen: false,
  panelOpen: false,
  roomModalOpen: false,
  muted: false,
  bgmEnabled: true,
  cameraMode: 'chase',
  gameMode: 'cruise',
  stageId: 'sakura_loop',
  controlStyle: 'arcade',
  qualityMode: defaultQuality,
  dockTab: 'dancing',

  outfitId: DEFAULT_RIDER.outfitId,
  deckId: DEFAULT_BOARD.deckId,
  boardConfig: { ...DEFAULT_BOARD },
  riderAppearance: { ...DEFAULT_RIDER },

  bestScore: loadSaved('sakura_lb_best_score', 0),
  bestChallengeScore: loadSaved('sakura_lb_best_challenge', 0),
  bestCombo: loadSaved('sakura_lb_best_combo', 0),
  stageBestTimes: loadStageBestTimes(),

  roomCode: '',
  roomNickname: '长板社社长',
  roomOnline: false,
  roomPeers: [],

  lastCallout: null,
  lastBank: null,
  comboChain: [],
  challengeResult: null,
  raceResult: null,

  setStarted: (started) => set({ started, panelOpen: false }),
  setHideAllUi: (hideAllUi) => set({ hideAllUi }),
  setCustomizerOpen: (customizerOpen) => set({ customizerOpen }),
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  togglePanelOpen: () => set((s) => ({ panelOpen: !s.panelOpen })),
  setRoomModalOpen: (roomModalOpen) => set({ roomModalOpen }),
  toggleMuted: () => set((s) => ({ muted: !s.muted })),
  toggleBgm: () => set((s) => ({ bgmEnabled: !s.bgmEnabled })),
  cycleCameraMode: () =>
    set((s) => {
      const order: CameraMode[] = ['chase', 'side', 'low', 'extreme'];
      const next = order[(order.indexOf(s.cameraMode) + 1) % order.length];
      return { cameraMode: next };
    }),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  setGameMode: (gameMode) => set({ gameMode, challengeResult: null, raceResult: null }),
  setStageId: (stageId) => set({ stageId, raceResult: null }),
  setControlStyle: (controlStyle) => set({ controlStyle }),
  toggleControlStyle: () =>
    set((s) => ({ controlStyle: s.controlStyle === 'arcade' ? 'pro' : 'arcade' })),
  toggleQualityMode: () =>
    set((s) => ({ qualityMode: s.qualityMode === 'cinema' ? 'lite' : 'cinema' })),
  setQualityMode: (qualityMode) => set({ qualityMode }),
  setDockTab: (dockTab) => set({ dockTab }),

  setOutfitId: (outfitId) =>
    set((s) => ({ outfitId, riderAppearance: { ...s.riderAppearance, outfitId } })),
  setDeckId: (deckId) =>
    set((s) => ({ deckId, boardConfig: { ...s.boardConfig, deckId } })),
  updateBoardConfig: (partial) =>
    set((s) => {
      const next = { ...s.boardConfig, ...partial };
      return { boardConfig: next, deckId: next.deckId };
    }),
  updateRiderAppearance: (partial) =>
    set((s) => {
      const next = { ...s.riderAppearance, ...partial };
      return { riderAppearance: next, outfitId: next.outfitId };
    }),
  setRoomState: (roomCode, roomNickname, roomOnline, roomPeers) =>
    set({ roomCode, roomNickname, roomOnline, roomPeers }),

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
        // ignore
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
        // ignore
      }
      return { bestChallengeScore, bestScore, challengeResult: summary };
    }),

  finishRace: (summary) =>
    set((s) => {
      const nextBestTimes = { ...s.stageBestTimes };
      if (
        (summary.mode === 'time_trial' || summary.mode === 'grand_prix' || summary.mode === 'mp_race') &&
        summary.timeSec > 0
      ) {
        const prev = nextBestTimes[summary.stageId];
        if (prev === undefined || summary.timeSec < prev) {
          nextBestTimes[summary.stageId] = summary.timeSec;
          try {
            localStorage.setItem('sakura_lb_stage_best_times', JSON.stringify(nextBestTimes));
          } catch {
            // ignore
          }
        }
      }
      return { stageBestTimes: nextBestTimes, raceResult: summary };
    }),

  clearChallengeResult: () => set({ challengeResult: null }),
  clearRaceResult: () => set({ raceResult: null }),
  clearChain: () => set({ comboChain: [] }),
}));
