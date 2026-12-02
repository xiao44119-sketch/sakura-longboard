import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { hudBridge, type RacerProgressPin } from './hudBridge';
import {
  BIOME_DEFS,
  COMBAT_ITEM_DEFS,
  DECK_PRESETS,
  DECK_SHAPES,
  OUTFIT_PRESETS,
  TRICK_DEFS,
  type BiomeId,
  type CameraMode,
  type CombatItemKind,
  type GameMode,
  type InputState,
  type QualityMode,
  type StageId,
  type TrickId,
} from './types';
import { LongboardSim } from './physics/LongboardSim';
import {
  getActiveLapLength,
  isCircuitMode,
  setActiveTrackCircuit,
  setActiveTrackEndless,
  wrapTrackS,
} from './physics/TrackSpline';
import { STAGE_DEFS } from './physics/StageRegistry';
import { clearSetpieceCache } from './physics/TrackFeatures';
import { setBiomeOverride } from './world/BiomeSystem';
import { FlowStateMachine } from './animation/FlowStateMachine';
import { DancerRig } from './animation/DancerRig';
import { SakuraCoastWorld } from './world/SakuraCoastWorld';
import { FollowCam } from './camera/FollowCam';
import { DirectorCamera, type DirectorShotType } from './director/DirectorCamera';
import { BeatClock } from './audio/BeatClock';
import { SkateAudio } from './audio/SkateAudio';
import { ProComboInput } from './input/ProComboInput';
import {
  buildPacerGhost,
  decodeGhostShareCode,
  encodeGhostShareCode,
  GhostRacerMesh,
  GhostRecorder,
  loadBestGhost,
  saveBestGhost,
  type SavedGhostRun,
} from './race/GhostSystem';
import { NpcRacerManager } from './race/NpcRacerManager';
import { ItemCombatSystem, type CombatTargetRef } from './race/ItemCombatSystem';
import { MultiplayerSync } from './race/MultiplayerSync';
import { useGameStore, type RaceStandingsRow } from '../store/gameStore';

const PIXEL_BUDGET = 8_294_400;
const FIXED_DT = 1 / 120;
const CHALLENGE_DURATION_SEC = 60.0;
const BATTLE_DURATION_SEC = 90.0;

export interface DirectorHandle {
  step: (realDt: number) => void;
  setShot: (shot: DirectorShotType, duration?: number, snap?: boolean) => void;
  setTimeScale: (scale: number) => void;
  setInput: (partial: Partial<InputState>) => void;
  triggerTrick: (trickId: TrickId) => void;
  triggerLine: () => void;
  activateSkill: () => void;
  warpToBiome: (biomeId: BiomeId) => void;
  setOutfit: (id: string) => void;
  setDeck: (id: string) => void;
  setUiMode: (mode: 'clean' | 'hud' | 'title') => void;
  setQuality: (mode: QualityMode) => void;
  burstPetals: (count?: number) => void;
  setSpeed: (speedMs: number) => void;
  reset: () => void;
  getCanvasJpeg: (quality?: number) => string;
  getTelemetry: () => typeof hudBridge;
}

declare global {
  interface Window {
    __director?: DirectorHandle;
  }
}

function isCircuitGameMode(mode: GameMode): boolean {
  return (
    mode === 'time_trial' ||
    mode === 'grand_prix' ||
    mode === 'mp_race' ||
    mode === 'mp_battle'
  );
}

/**
 * V4.0 Complete Longboard Dancing, Circuit Racing, Ghost Shadow, NPC Item Combat,
 * Longboard Workshop, Pro Multi-Key Combos, & Multiplayer Sync Engine!
 */
export class SakuraLongboardEngine {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly scene: THREE.Scene;
  private readonly sceneFog: THREE.Fog;
  private readonly sunLight: THREE.DirectionalLight;

  private readonly beatClock: BeatClock;
  private readonly audio: SkateAudio;
  private readonly world: SakuraCoastWorld;
  private readonly sim: LongboardSim;
  private readonly flow: FlowStateMachine;
  private readonly rig: DancerRig;
  private readonly cam: FollowCam;
  private readonly directorCam: DirectorCamera;

  // V4.0 Subsystems
  private readonly proInput = new ProComboInput();
  private readonly ghostRecorder = new GhostRecorder();
  private readonly ghostRacer = new GhostRacerMesh();
  private readonly npcManager = new NpcRacerManager();
  private readonly itemCombat = new ItemCombatSystem();
  private readonly mpSync: MultiplayerSync;

  private readonly isDirector: boolean;
  private qualityMode: QualityMode;
  private timeScale = 1.0;

  private challengeTimeLeft = CHALLENGE_DURATION_SEC;
  private challengeFinished = false;
  private raceElapsedSec = 0;
  private raceFinished = false;
  private playerFinishTimeSec = 0;
  private heldItem: CombatItemKind | null = null;
  private importedGhostOverride: SavedGhostRun | null = null;
  private activeBoardTrickScoreMult = 1.15;
  private activeBoardTrickSpeedMult = 1.0;

  private readonly keys = new Set<string>();
  private readonly input: InputState = {
    steer: 0,
    push: false,
    brake: false,
    slide: false,
    manual: false,
  };
  private touchSteer = 0;
  private touchPush = false;
  private touchManual = false;
  private touchSlide = false;

  private rafId = 0;
  private lastTime = 0;
  private accumulator = 0;
  private demoAutoTimer = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private disposed = false;

  private unsubscribeStore: () => void;

  constructor(container: HTMLElement) {
    this.container = container;
    this.isDirector =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('director') === '1';

    const initStore = useGameStore.getState();
    this.qualityMode = initStore.qualityMode;
    this.proInput.style = initStore.controlStyle;
    const isMobile =
      typeof window !== 'undefined' && window.innerWidth <= 768 && !this.isDirector;

    // 1. WebGL2 Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: this.isDirector,
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // 2. Scene & Dynamic Biome Fog
    this.scene = new THREE.Scene();
    this.sceneFog = new THREE.Fog('#f4dfec', 95, 340);
    this.scene.fog = this.sceneFog;

    // 3. World & Lighting
    this.world = new SakuraCoastWorld();
    this.scene.add(this.world.group);
    this.scene.add(this.ghostRacer.root);
    this.scene.add(this.npcManager.group);
    this.scene.add(this.itemCombat.group);

    this.mpSync = new MultiplayerSync({
      onRemoteItemEvent: (ev) => {
        const allTargets = this.buildCombatTargets();
        const shooter = allTargets.find((t) => t.id === ev.shooterId);
        if (shooter) {
          this.itemCombat.fireItem(ev.item, shooter, allTargets);
        }
      },
      onPeersChange: (peers) => {
        const s = useGameStore.getState();
        if (this.mpSync.connected) {
          s.setRoomState(
            this.mpSync.roomCode,
            this.mpSync.localName,
            this.mpSync.onlineActive,
            peers
          );
        }
      },
    });
    this.scene.add(this.mpSync.group);

    const hemiLight = new THREE.HemisphereLight('#bfe4ff', '#9f87bd', 1.18);
    this.scene.add(hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff2db', 2.05);
    this.sunLight.castShadow = true;
    const shadowRes = isMobile ? 1024 : 2048;
    this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 90;
    const d = 24;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 4. Rhythm Clock & Procedural WebAudio
    this.beatClock = new BeatClock();
    this.audio = new SkateAudio();
    this.beatClock.setOnBeat((idx) => this.audio.onBeat(idx));

    // 5. Kinematic Longboard Simulation
    this.sim = new LongboardSim({
      onPumpBoost: (strength) => {
        this.audio.playPumpSwoosh(strength);
        this.world.burstPetals(this.sim.worldPos, 18);
      },
      onPushKick: () => {
        this.world.burstPetals(this.sim.worldPos, 8);
      },
      onLapComplete: (completedLap) => {
        this.handleLapComplete(completedLap);
      },
      onBiomeChange: (biomeId) => {
        const def = BIOME_DEFS[biomeId];
        if (useGameStore.getState().started && !isCircuitMode()) {
          useGameStore.getState().pushCallout({
            title: def.id.toUpperCase(),
            zhName: `${def.badge} · 地形切换`,
            points: 0,
            rating: 'NONE',
            isSwitch: this.flow.isSwitch,
            isSpecialBanner: true,
            color: def.accent,
          });
        }
      },
      onSlideStart: () => {
        this.flow.addExternalBonus(180, '科尔曼漂移', false);
        if (useGameStore.getState().started) {
          useGameStore.getState().pushCallout({
            title: 'COLEMAN SLIDE',
            zhName: '🧤 科尔曼手套漂移',
            points: 180,
            rating: 'NONE',
            isSwitch: this.flow.isSwitch,
            isSpecialBanner: true,
            color: '#f97316',
          });
        }
      },
      onGrindStart: (style) => {
        this.audio.playPumpSwoosh(1.0);
        this.world.burstPetals(this.sim.worldPos, 28);
        this.flow.addExternalBonus(260, style === 'boardslide' ? '横板滑杆' : '50-50 滑杆', true);
        if (useGameStore.getState().started) {
          useGameStore.getState().pushCallout({
            title: style === 'boardslide' ? 'BOARDSLIDE!' : '50-50 GRIND!',
            zhName: style === 'boardslide' ? '⚡ 横板滑杆 (L切换)' : '⚡ 50-50 滑杆 (L切横板)',
            points: 260,
            rating: 'PERFECT',
            isSwitch: this.flow.isSwitch,
            isSpecialBanner: true,
            color: '#38f2ff',
          });
        }
      },
      onGrindStyleToggle: (style) => {
        this.audio.playPumpSwoosh(0.8);
        this.flow.addExternalBonus(160, style === 'boardslide' ? '横板滑杆' : '50-50', false);
        if (useGameStore.getState().started) {
          useGameStore.getState().pushCallout({
            title: style === 'boardslide' ? 'BOARDSLIDE' : '50-50',
            zhName: style === 'boardslide' ? '⚡ 切横板 Boardslide' : '⚡ 切双桥 50-50',
            points: 160,
            rating: 'SMOOTH',
            isSwitch: this.flow.isSwitch,
            color: '#38f2ff',
          });
        }
      },
      onGrindEnd: (dur, popped) => {
        if (popped && dur > 0.35) {
          this.audio.playRampLaunch();
          this.flow.addExternalBonus(180, '杆尾飞跃', false);
        }
      },
      onWallCarveStart: () => {
        this.audio.playPumpSwoosh(0.95);
        this.flow.addExternalBonus(220, '大弯墙滑行', true);
        if (useGameStore.getState().started) {
          useGameStore.getState().pushCallout({
            title: 'WALL CARVE!',
            zhName: '🧱 40° 弯墙贴壁极速过弯',
            points: 220,
            rating: 'SMOOTH',
            isSwitch: this.flow.isSwitch,
            isSpecialBanner: true,
            color: '#ff6ba9',
          });
        }
      },
      onTurboPad: () => {
        this.audio.playTurboPad();
        this.cam.triggerShake(0.16);
        this.world.burstPetals(this.sim.worldPos, 30);
        this.flow.addExternalBonus(200, '能量加速带', false);
        if (useGameStore.getState().started) {
          useGameStore.getState().pushCallout({
            title: 'TURBO PAD!',
            zhName: '⚡ 加速带弹射 +24% 氮气',
            points: 200,
            rating: 'PERFECT',
            isSwitch: this.flow.isSwitch,
            color: '#22d3ee',
          });
        }
      },
      onBoulderSmash: (boulderPos, shieldUsed) => {
        this.audio.playBoulderSmash();
        this.cam.triggerShake(0.32);
        this.world.burstBoulderDebris(boulderPos, 34);
        this.flow.addExternalBonus(320, shieldUsed ? '护盾碎石' : '氮气碎石', true);
        if (useGameStore.getState().started) {
          useGameStore.getState().pushCallout({
            title: shieldUsed ? 'SHIELD SAVE!' : 'BOULDER SMASH!',
            zhName: shieldUsed ? '🛡️ 护盾格挡撞碎乱石!' : '💥 氮气霸体撞碎乱石!',
            points: 320,
            rating: 'PERFECT',
            isSwitch: this.flow.isSwitch,
            isSpecialBanner: true,
            color: shieldUsed ? '#ff79c6' : '#fb923c',
          });
        }
      },
      onPowerupCollect: (kind) => {
        this.audio.playPowerup();
        this.world.burstPetals(this.sim.worldPos, 36);
        const label =
          kind === 'shield'
            ? '🛡️ 樱花护盾 (抵挡1次撞击)'
            : kind === 'magnet'
            ? '🧲 8秒樱花磁铁生效'
            : '⚡ 氮气瞬间满槽 (按E喷射)';
        const col = kind === 'shield' ? '#ff79c6' : kind === 'magnet' ? '#ffd166' : '#22f2ff';
        this.flow.addExternalBonus(150, undefined, false);
        if (useGameStore.getState().started) {
          useGameStore.getState().pushCallout({
            title: kind.toUpperCase(),
            zhName: label,
            points: 150,
            rating: 'PERFECT',
            isSwitch: this.flow.isSwitch,
            color: col,
          });
        }
      },
      onNitroStart: () => {
        this.audio.playNitroBoost();
        this.cam.triggerShake(0.24);
        this.world.burstPetals(this.sim.worldPos, 38);
        if (useGameStore.getState().started) {
          useGameStore.getState().pushCallout({
            title: 'NITRO BOOST!',
            zhName: '🔥 氮气喷射 · 爬坡碎石霸体!',
            points: 120,
            rating: 'PERFECT',
            isSwitch: this.flow.isSwitch,
            isSpecialBanner: true,
            color: '#22f2ff',
          });
        }
      },
      onBulletTimeStart: () => {
        this.audio.playBulletTime();
        if (useGameStore.getState().started) {
          useGameStore.getState().pushCallout({
            title: 'BULLET TIME',
            zhName: '⏱️ 空中子弹时间 · 慢镜连招',
            points: 100,
            rating: 'PERFECT',
            isSwitch: this.flow.isSwitch,
            color: '#c084fc',
          });
        }
      },
      onRampLaunch: (_velY, isMega) => {
        this.audio.playRampLaunch();
        this.world.burstPetals(this.sim.worldPos, isMega ? 52 : 35);
        this.flow.addExternalBonus(isMega ? 380 : 250, isMega ? '巨坡大飞跃' : '跳台飞跃', true);
        if (useGameStore.getState().started) {
          useGameStore.getState().pushCallout({
            title: isMega ? 'MEGA AIR!' : 'BIG AIR!',
            zhName: isMega ? '🚀 巨型冲坡飞跃 · E子弹时间!' : '🌊 跳台飞跃 · 空中可接空翻!',
            points: isMega ? 380 : 250,
            rating: 'PERFECT',
            isSwitch: this.flow.isSwitch,
            isSpecialBanner: true,
            color: isMega ? '#22f2ff' : '#38bdf8',
          });
        }
      },
      onRampLand: (impact) => {
        if (this.flow.isMidFlip()) {
          if (this.sim.hasShield) {
            this.sim.hasShield = false;
            this.audio.playPowerup();
            this.rig.triggerLandingSquash(1.5);
            if (useGameStore.getState().started) {
              useGameStore.getState().pushCallout({
                title: 'SHIELD SAVE',
                zhName: '🛡️ 护盾稳住空翻落地!',
                points: 200,
                rating: 'SMOOTH',
                isSwitch: this.flow.isSwitch,
                color: '#ff79c6',
              });
            }
            return;
          }
          this.sim.triggerBail('空翻未回正扑街', Math.sign(this.sim.lean || 1));
          return;
        }
        this.rig.triggerLandingSquash(Math.min(2.2, impact * 0.25));
        this.world.burstPetals(this.sim.worldPos, 46);
      },
      onBail: (reason) => {
        this.audio.playWipeout();
        this.cam.triggerShake(0.42);
        this.world.burstPetals(this.sim.worldPos, 54);
        const lost = this.flow.cancelComboOnBail();
        if (useGameStore.getState().started) {
          useGameStore.getState().clearChain();
          useGameStore.getState().pushCallout({
            title: 'WIPEOUT!',
            zhName: lost > 0 ? `💥 ${reason} (-${lost})` : `💥 ${reason}`,
            points: 0,
            rating: 'NONE',
            isSwitch: this.flow.isSwitch,
            isSpecialBanner: true,
            color: '#ef4444',
          });
        }
      },
      onStopChange: (stopped) => {
        if (!this.isDirector && useGameStore.getState().started) {
          useGameStore.getState().setPanelOpen(stopped);
        }
      },
      onPetalCollect: (orb, lineDone) => {
        this.audio.playPetalCollect(orb.indexInLine, lineDone);
        this.world.burstPetals(this.sim.worldPos, lineDone ? 42 : 12);
        if (lineDone) {
          this.flow.addExternalBonus(450, '樱花收割线', true);
          if (useGameStore.getState().started) {
            useGameStore.getState().pushCallout({
              title: 'SAKURA LINE CLEAR!',
              zhName: '🌸 樱花压弯线全收 · 加速充能',
              points: 450,
              rating: 'PERFECT',
              isSwitch: this.flow.isSwitch,
              isSpecialBanner: true,
              color: '#ff6ba9',
            });
          }
        } else {
          this.flow.addExternalBonus(80);
        }
      },
    });

    // 6. Flow State Machine
    this.flow = new FlowStateMachine(this.beatClock, {
      onTrickStart: (trickId, points, rating, isSwitch, isAirBonus, mult, chain) => {
        const def = TRICK_DEFS[trickId];
        const isPro = this.proInput.style === 'pro';
        this.sim.addNitro((def.category === 'freestyle' ? 12 : 8.5) * (isPro ? 1.6 : 1.0));
        this.audio.playTrickTrigger(trickId, rating, mult);
        this.world.burstPetals(this.sim.worldPos, def.category === 'freestyle' ? 44 : 24);
        if (useGameStore.getState().started) {
          const titlePrefix = isAirBonus ? 'AIR ' : isSwitch ? 'FAKIE ' : isPro ? 'PRO ' : '';
          const zhPrefix = isPro ? '🎯 硬核 · ' : isAirBonus ? '腾空 · ' : isSwitch ? 'Fakie · ' : '';
          useGameStore.getState().pushCallout(
            {
              trickId,
              title: `${titlePrefix}${def.name}`,
              zhName: `${zhPrefix}${def.zhName}`,
              points,
              rating,
              isSwitch,
              color: isPro ? '#f59e0b' : def.color,
            },
            chain
          );
        }
      },
      onTrickLand: (trickId, impact) => {
        this.sim.triggerFlexImpulse(impact);
        this.rig.triggerLandingSquash(impact * 0.28);
        if (TRICK_DEFS[trickId].category === 'freestyle') {
          this.world.burstPetals(this.sim.worldPos, 36);
        }
      },
      onLineBonus: (title, zhName, bonusPoints, color) => {
        this.sim.addNitro(28);
        this.audio.playLineBonus();
        this.world.burstPetals(this.sim.worldPos, 65);
        if (useGameStore.getState().started) {
          useGameStore.getState().pushCallout({
            title,
            zhName,
            points: bonusPoints,
            rating: 'PERFECT',
            isSwitch: this.flow.isSwitch,
            isSpecialBanner: true,
            color,
          });
        }
      },
      onComboBank: (score, mult, chainCount, total) => {
        if (useGameStore.getState().started) {
          this.audio.playComboBank();
          useGameStore.getState().bankCombo(score, mult, chainCount, total);
        }
      },
    });

    // 7. Cel-Shaded Two-Bone IK Dancer & Workshop-Customized 3D Longboard
    const initOutfit = OUTFIT_PRESETS.find((o) => o.id === initStore.outfitId) ?? OUTFIT_PRESETS[0];
    const initDeck = DECK_PRESETS.find((dk) => dk.id === initStore.deckId) ?? DECK_PRESETS[0];
    this.rig = new DancerRig(initOutfit, initDeck);
    this.applyWorkshopToEngine(initStore.boardConfig, initStore.riderAppearance);
    this.scene.add(this.rig.root);

    // 8. Cameras
    const rect = container.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    this.cam = new FollowCam(w / h);
    this.cam.mode = initStore.started ? initStore.cameraMode : 'side';
    this.directorCam = new DirectorCamera();

    // 9. Selective HDR Cinema Bloom Post-Processing Pipeline
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.cam.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.17, 0.42, 0.95);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.world.resetTrails(this.sim.worldPos);

    // 10. Subscribe to discrete Zustand settings
    this.unsubscribeStore = useGameStore.subscribe((next, prev) => {
      if (next.boardConfig !== prev.boardConfig || next.riderAppearance !== prev.riderAppearance) {
        this.applyWorkshopToEngine(next.boardConfig, next.riderAppearance);
      }
      if (next.controlStyle !== prev.controlStyle) {
        this.proInput.style = next.controlStyle;
        this.proInput.reset();
      }
      if (next.muted !== prev.muted) this.audio.setMuted(next.muted);
      if (next.bgmEnabled !== prev.bgmEnabled) this.audio.setBgmEnabled(next.bgmEnabled);
      if (next.qualityMode !== prev.qualityMode) this.qualityMode = next.qualityMode;
      if (next.cameraMode !== prev.cameraMode && next.started) {
        this.cam.mode = next.cameraMode;
      }
      if ((next.gameMode !== prev.gameMode || next.stageId !== prev.stageId) && next.started) {
        this.startNewRun(next.gameMode, next.stageId);
      }
      if (next.started && !prev.started && !this.isDirector) {
        this.audio.unlock();
        this.cam.mode = next.cameraMode;
        this.startNewRun(next.gameMode, next.stageId);
      }
    });

    this.handleResize();
    window.addEventListener('resize', this.handleResize);

    if (this.isDirector) {
      this.installDirectorApi();
      this.stepSimulation(1 / 60, true);
    } else {
      window.addEventListener('keydown', this.handleKeyDown);
      window.addEventListener('keyup', this.handleKeyUp);
      window.addEventListener('blur', this.handleBlur);
      this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);
      this.lastTime = performance.now();
      this.loop(this.lastTime);
    }
  }

  private applyWorkshopToEngine(
    boardConfig: ReturnType<typeof useGameStore.getState>['boardConfig'],
    riderApp: ReturnType<typeof useGameStore.getState>['riderAppearance']
  ): void {
    this.rig.applyBoardConfig(boardConfig);
    this.rig.applyRiderAppearance(riderApp);
    const shape = DECK_SHAPES.find((s) => s.id === boardConfig.shapeId) ?? DECK_SHAPES[0];
    this.sim.setBoardStats(shape.speedMult, shape.pumpMult);
    this.activeBoardTrickScoreMult = shape.trickScoreMult;
    this.activeBoardTrickSpeedMult = shape.trickSpeedMult;
  }

  private installDirectorApi(): void {
    window.__director = {
      step: (realDt: number) => this.stepSimulation(realDt, true),
      setShot: (shot: DirectorShotType, duration = 4.0, snap = true) =>
        this.directorCam.setShot(shot, duration, snap),
      setTimeScale: (scale: number) => {
        this.timeScale = Math.max(0.05, Math.min(3.0, scale));
      },
      setInput: (partial: Partial<InputState>) => {
        Object.assign(this.input, partial);
      },
      triggerTrick: (trickId: TrickId) => this.flow.requestTrick(trickId, this.sim.isRampAir),
      triggerLine: () => this.flow.triggerSignatureLine(),
      activateSkill: () => this.sim.activateSkill(),
      warpToBiome: (biomeId: BiomeId) => this.warpToBiome(biomeId),
      setOutfit: (id: string) => useGameStore.getState().setOutfitId(id),
      setDeck: (id: string) => useGameStore.getState().setDeckId(id),
      setUiMode: (mode: 'clean' | 'hud' | 'title') => {
        const s = useGameStore.getState();
        if (mode === 'clean') {
          s.setHideAllUi(true);
          s.setStarted(true);
        } else if (mode === 'hud') {
          s.setHideAllUi(false);
          s.setStarted(true);
        } else {
          s.setHideAllUi(false);
          s.setStarted(false);
        }
      },
      setQuality: (mode: QualityMode) => {
        this.qualityMode = mode;
        useGameStore.getState().setQualityMode(mode);
      },
      burstPetals: (count = 40) => this.world.burstPetals(this.sim.worldPos, count),
      setSpeed: (speedMs: number) => {
        this.sim.speed = speedMs;
      },
      reset: () => this.startNewRun('cruise'),
      getCanvasJpeg: (quality = 0.93) =>
        this.renderer.domElement.toDataURL('image/jpeg', quality).slice(23),
      getTelemetry: () => hudBridge,
    };
  }

  public startNewRun(mode?: GameMode, stageId?: StageId): void {
    if (!this.isDirector) this.audio.unlock();
    const store = useGameStore.getState();
    const activeMode = mode ?? store.gameMode;
    const activeStage = stageId ?? store.stageId;
    const circuit = isCircuitGameMode(activeMode);

    // 1. Configure Track Topology (Endless Highway vs Closed 3D Circuit Stage!)
    clearSetpieceCache();
    if (circuit) {
      setActiveTrackCircuit(activeStage);
      setBiomeOverride(STAGE_DEFS[activeStage].biomeId);
    } else {
      setActiveTrackEndless();
      setBiomeOverride(null);
    }
    this.world.rebuildTrackTopology();

    // 2. Reset Core Simulation & Flow
    this.sim.reset();
    this.flow.reset();
    this.beatClock.reset();
    this.proInput.reset();
    this.cam.reset();
    this.world.resetTrails(this.sim.worldPos);

    this.challengeTimeLeft =
      activeMode === 'mp_battle' ? BATTLE_DURATION_SEC : CHALLENGE_DURATION_SEC;
    this.challengeFinished = false;
    this.raceElapsedSec = 0;
    this.raceFinished = false;
    this.playerFinishTimeSec = 0;
    this.heldItem = null;

    // 3. Configure Mode Subsystems (Ghost / NPCs / Combat Items)
    this.ghostRecorder.reset();
    if (activeMode === 'time_trial') {
      const stageDef = STAGE_DEFS[activeStage];
      const totalDist = getActiveLapLength() * stageDef.laps;
      const saved =
        this.importedGhostOverride && this.importedGhostOverride.stageId === activeStage
          ? this.importedGhostOverride
          : loadBestGhost(activeStage) ??
            buildPacerGhost(activeStage, totalDist, stageDef.silverTimeSec);
      this.ghostRacer.loadRun(saved);
    } else {
      this.ghostRacer.loadRun(null);
    }

    const useNpcs = activeMode === 'grand_prix';
    this.npcManager.setEnabled(useNpcs);
    if (useNpcs) this.npcManager.resetForRace();

    const useCombat = activeMode === 'grand_prix' || activeMode === 'mp_race';
    this.itemCombat.configure(useCombat);

    store.clearChallengeResult();
    store.clearRaceResult();
    store.clearChain();
    hudBridge.gameMode = activeMode;
    hudBridge.stageId = activeStage;
    hudBridge.isCircuit = circuit;
  }

  public joinMultiplayerRoom(
    code: string,
    nickname: string,
    mode: 'mp_race' | 'mp_battle',
    stageId: StageId
  ): string {
    const joined = this.mpSync.joinRoom(code, nickname);
    const store = useGameStore.getState();
    store.setRoomState(joined, this.mpSync.localName, this.mpSync.onlineActive, [
      {
        id: this.mpSync.localId,
        name: this.mpSync.localName,
        color: this.mpSync.localColor,
        score: 0,
        bestLineScore: 0,
        s: 0,
        finished: false,
        finishTimeSec: 0,
        isSelf: true,
      },
    ]);
    store.setRoomModalOpen(false);
    store.setStageId(stageId);
    store.setGameMode(mode);
    store.setStarted(true);
    this.startNewRun(mode, stageId);
    return joined;
  }

  public leaveMultiplayerRoom(): void {
    this.mpSync.leaveRoom();
    const store = useGameStore.getState();
    store.setRoomState('', store.roomNickname, false, []);
  }

  public exportBestGhostCode(stageId: StageId): string | null {
    const best = loadBestGhost(stageId);
    if (!best) return null;
    return encodeGhostShareCode(best);
  }

  public importGhostCode(rawCode: string): { ok: boolean; stageId?: StageId; timeSec?: number } {
    const parsed = decodeGhostShareCode(rawCode);
    if (!parsed) return { ok: false };
    this.importedGhostOverride = parsed;
    const store = useGameStore.getState();
    store.setStageId(parsed.stageId);
    store.setGameMode('time_trial');
    store.setStarted(true);
    this.startNewRun('time_trial', parsed.stageId);
    return { ok: true, stageId: parsed.stageId, timeSec: parsed.bestTimeSec };
  }

  public useCombatItem(): void {
    if (!this.heldItem || this.sim.isBailing || this.raceFinished) return;
    this.audio.unlock();
    const item = this.heldItem;
    this.heldItem = null;

    if (item === 'combat_shield') {
      this.sim.hasShield = true;
      this.sim.speed = Math.min(29 * this.sim.boardSpeedMult, this.sim.speed + 3.5);
      this.audio.playPowerup();
      useGameStore.getState().pushCallout({
        title: 'AEGIS SHIELD!',
        zhName: '🛡️ 开启反制樱花盾 + 微加速',
        points: 120,
        rating: 'PERFECT',
        isSwitch: this.flow.isSwitch,
        color: '#c084fc',
      });
      return;
    }

    const targets = this.buildCombatTargets();
    const selfTarget = targets[0];
    const res = this.itemCombat.fireItem(item, selfTarget, targets);
    if (this.mpSync.connected) {
      this.mpSync.emitCombatEvent(item, this.sim.s, this.sim.lateral);
    }

    if (item === 'emp_pulse') {
      this.audio.playNitroBoost();
      this.cam.triggerShake(0.26);
      if (res.empHits > 0) this.sim.addNitro(res.empHits * 22);
      useGameStore.getState().pushCallout({
        title: 'EMP SHOCKWAVE!',
        zhName: res.empHits > 0 ? `⚡ 电磁波命中 ${res.empHits} 名对手!` : '⚡ 释放电磁干扰脉冲',
        points: 180,
        rating: 'PERFECT',
        isSwitch: this.flow.isSwitch,
        color: '#22d3ee',
      });
    } else if (item === 'sakura_missile') {
      this.audio.playRampLaunch();
      useGameStore.getState().pushCallout({
        title: 'SAKURA MISSILE!',
        zhName: res.missileTargetName
          ? `🌸 樱花追踪弹锁定 → ${res.missileTargetName}!`
          : '🌸 发射樱花追踪弹!',
        points: 160,
        rating: 'PERFECT',
        isSwitch: this.flow.isSwitch,
        color: '#ff5ca8',
      });
    } else if (item === 'drop_boulder') {
      this.audio.playBoulderSmash();
      useGameStore.getState().pushCallout({
        title: 'ROCK TRAP!',
        zhName: '🪨 向后丢出路障巨石陷阱!',
        points: 120,
        rating: 'SMOOTH',
        isSwitch: this.flow.isSwitch,
        color: '#d97706',
      });
    } else if (item === 'sand_trap') {
      this.audio.playPumpSwoosh(1.0);
      useGameStore.getState().pushCallout({
        title: 'SAND SLICK!',
        zhName: '🏖️ 后方铺设强阻尼流沙带!',
        points: 120,
        rating: 'SMOOTH',
        isSwitch: this.flow.isSwitch,
        color: '#eab308',
      });
    }
  }

  private handleLapComplete(completedLap: number): void {
    const store = useGameStore.getState();
    const mode = store.gameMode;
    if (mode !== 'time_trial' && mode !== 'grand_prix' && mode !== 'mp_race') return;

    const stageDef = STAGE_DEFS[store.stageId];
    if (completedLap < stageDef.laps) {
      this.audio.playLineBonus();
      store.pushCallout({
        title: `LAP ${completedLap + 1}/${stageDef.laps}`,
        zhName:
          completedLap + 1 === stageDef.laps
            ? `🏁 最后一圈 FINAL LAP! (${this.formatTime(this.raceElapsedSec)})`
            : `🏁 进入第 ${completedLap + 1} 圈 (${this.formatTime(this.raceElapsedSec)})`,
        points: 300,
        rating: 'PERFECT',
        isSwitch: this.flow.isSwitch,
        isSpecialBanner: true,
        color: '#ffe066',
      });
      return;
    }

    if (this.raceFinished) return;
    this.raceFinished = true;
    this.playerFinishTimeSec = this.raceElapsedSec;
    this.flow.forceBankNow();
    this.audio.playLineBonus();

    // Save PB Ghost in Time Trial!
    const prevBest = store.stageBestTimes[stageDef.id] ?? null;
    const isNewPb = prevBest === null || this.playerFinishTimeSec < prevBest;
    if (mode === 'time_trial') {
      this.ghostRecorder.record(
        this.raceElapsedSec,
        this.sim.s,
        this.sim.lateral,
        this.sim.airHeight,
        this.sim.lean,
        this.sim.headingOffset,
        this.flow.activeTrick,
        this.flow.trickProgress,
        this.flow.isSwitch,
        this.sim.isSliding,
        this.sim.isGrinding,
        this.sim.grindStyle === 'boardslide',
        this.sim.nitroActive,
        true
      );
      const run = this.ghostRecorder.finalize(
        stageDef.id,
        this.playerFinishTimeSec,
        store.boardConfig.shapeId
      );
      saveBestGhost(run);
    }

    const medal: 'GOLD' | 'SILVER' | 'BRONZE' | 'CLEAR' =
      this.playerFinishTimeSec <= stageDef.goldTimeSec
        ? 'GOLD'
        : this.playerFinishTimeSec <= stageDef.silverTimeSec
        ? 'SILVER'
        : this.playerFinishTimeSec <= stageDef.bronzeTimeSec
        ? 'BRONZE'
        : 'CLEAR';

    // Build podium standings
    const standings: RaceStandingsRow[] = [
      {
        id: 'player',
        name: this.mpSync.connected ? this.mpSync.localName : '你 (玩家)',
        color: '#ff6ba9',
        isPlayer: true,
        finishTimeSec: this.playerFinishTimeSec,
        score: this.flow.totalScore,
        bestLineScore: this.flow.bestLineScore,
      },
    ];

    if (mode === 'grand_prix') {
      const totalDist = getActiveLapLength() * stageDef.laps;
      for (const npc of this.npcManager.racers) {
        const estTime = npc.finished
          ? npc.finishTimeSec
          : this.playerFinishTimeSec + Math.max(0.15, (totalDist - npc.sim.s) / Math.max(10, npc.sim.speed));
        standings.push({
          id: npc.id,
          name: npc.name,
          color: npc.color,
          isPlayer: false,
          finishTimeSec: estTime,
        });
      }
      standings.sort((a, b) => (a.finishTimeSec ?? 999) - (b.finishTimeSec ?? 999));
    } else if (mode === 'mp_race') {
      const totalDist = getActiveLapLength() * stageDef.laps;
      for (const peer of this.mpSync.getRemoteEntries()) {
        const snap = peer.snapshot;
        const estTime = snap.finished
          ? snap.finishTimeSec
          : this.playerFinishTimeSec + Math.max(0.2, (totalDist - snap.s) / Math.max(10, snap.speed));
        standings.push({
          id: snap.id,
          name: snap.name,
          color: snap.color,
          isPlayer: false,
          finishTimeSec: estTime,
        });
      }
      standings.sort((a, b) => (a.finishTimeSec ?? 999) - (b.finishTimeSec ?? 999));
    }

    const playerRank = Math.max(1, standings.findIndex((r) => r.isPlayer) + 1);
    store.finishRace({
      mode,
      stageId: stageDef.id,
      stageName: stageDef.name,
      timeSec: this.playerFinishTimeSec,
      rank: playerRank,
      totalRacers: standings.length,
      medal,
      isNewPb,
      prevBestSec: prevBest,
      totalScore: this.flow.totalScore,
      bestLineScore: this.flow.bestLineScore,
      standings,
    });
  }

  private buildCombatTargets(): CombatTargetRef[] {
    const list: CombatTargetRef[] = [
      {
        id: this.mpSync.connected ? this.mpSync.localId : 'player',
        name: this.mpSync.connected ? this.mpSync.localName : '你',
        isPlayer: true,
        s: this.sim.s,
        lateral: this.sim.lateral,
        airHeight: this.sim.airHeight,
        hasShield: this.sim.hasShield,
        nitroActive: this.sim.nitroActive,
        isBailing: this.sim.isBailing,
        onHitMissile: (attacker) => {
          this.sim.triggerBail(`被 ${attacker} 的樱花弹击飞!`, 1);
        },
        onHitBoulder: () => {
          this.sim.triggerBail('踩中对手落石陷阱!', -1);
        },
        onHitSand: () => {
          this.sim.applySandTrap(1.8);
        },
        onHitEmp: (attacker) => {
          this.sim.applyEmpShock();
          this.cam.triggerShake(0.3);
          useGameStore.getState().pushCallout({
            title: 'EMP HIT!',
            zhName: `⚡ 遭 ${attacker} 电磁脉冲干扰!`,
            points: 0,
            rating: 'NONE',
            isSwitch: this.flow.isSwitch,
            color: '#22d3ee',
          });
        },
        onShieldDeflect: (label) => {
          if (this.sim.hasShield && !this.sim.nitroActive) this.sim.hasShield = false;
          this.audio.playPowerup();
          useGameStore.getState().pushCallout({
            title: 'DEFLECTED!',
            zhName: label,
            points: 200,
            rating: 'PERFECT',
            isSwitch: this.flow.isSwitch,
            color: '#ff79c6',
          });
        },
      },
    ];

    if (useGameStore.getState().gameMode === 'grand_prix') {
      for (const npc of this.npcManager.racers) {
        list.push({
          id: npc.id,
          name: npc.name,
          isPlayer: false,
          s: npc.sim.s,
          lateral: npc.sim.lateral,
          airHeight: npc.sim.airHeight,
          hasShield: npc.sim.hasShield,
          nitroActive: false,
          isBailing: npc.sim.isBailing,
          onHitMissile: () => {
            npc.sim.triggerBail('被樱花追踪弹击中', 1);
            this.world.burstPetals(npc.sim.worldPos, 40);
          },
          onHitBoulder: () => {
            npc.sim.triggerBail('撞中落石陷阱', -1);
            this.world.burstBoulderDebris(npc.sim.worldPos, 24);
          },
          onHitSand: () => {
            npc.sim.applySandTrap(2.0);
          },
          onHitEmp: () => {
            npc.sim.applyEmpShock();
          },
          onShieldDeflect: () => {
            npc.sim.hasShield = false;
          },
        });
      }
    }

    // Sort by track distance s descending so rollItemForRank knows live race rank!
    list.sort((a, b) => b.s - a.s);
    return list;
  }

  public warpToBiome(biomeId: BiomeId): void {
    this.audio.unlock();
    const store = useGameStore.getState();
    if (!store.started) store.setStarted(true);
    if (store.panelOpen) store.setPanelOpen(false);
    if (isCircuitMode()) {
      // In Circuit mode, warping a biome jumps directly to that biome's circuit stage!
      const map: Record<BiomeId, StageId> = {
        sakura: 'sakura_loop',
        beach: 'beach_loop',
        canyon: 'canyon_loop',
        snow: 'snow_loop',
      };
      store.setStageId(map[biomeId]);
      this.startNewRun(store.gameMode, map[biomeId]);
      return;
    }
    this.sim.warpToBiome(biomeId);
    this.cam.reset();
    this.world.resetTrails(this.sim.worldPos);
  }

  public activateSkill(): void {
    this.audio.unlock();
    const store = useGameStore.getState();
    if (!store.started) store.setStarted(true);
    if (store.panelOpen) store.setPanelOpen(false);
    if (this.sim.isStopped) this.sim.resumeFromStop();
    this.sim.activateSkill();
  }

  public triggerTrick(trickId: TrickId, extraMult = 1.0): void {
    this.audio.unlock();
    const store = useGameStore.getState();
    if (!store.started) store.setStarted(true);
    if (this.sim.isStopped) this.sim.resumeFromStop();
    if (store.panelOpen) store.setPanelOpen(false);
    if (this.sim.isBailing) return;

    if (this.sim.isGrinding) {
      if (trickId === 'pivot_180') {
        this.sim.toggleGrindStyle();
        return;
      }
      if (TRICK_DEFS[trickId].airFriendly) {
        this.sim.popOffRail(7.2);
      } else {
        return;
      }
    }

    if (
      (trickId === 'frontflip' || trickId === 'backflip') &&
      !this.sim.isRampAir &&
      this.sim.speed < 6.8
    ) {
      this.sim.triggerBail('速度太慢空翻扑街', 1);
      return;
    }
    this.flow.requestTrick(
      trickId,
      this.sim.isRampAir,
      extraMult * this.activeBoardTrickScoreMult,
      this.activeBoardTrickSpeedMult
    );
  }

  public triggerBail(): void {
    this.audio.unlock();
    if (useGameStore.getState().panelOpen) useGameStore.getState().setPanelOpen(false);
    if (this.sim.isStopped) this.sim.resumeFromStop();
    this.sim.triggerBail('花式翻车扑街', Math.sign(this.sim.lean || 1));
  }

  public resumeFromPause(): void {
    useGameStore.getState().setPanelOpen(false);
    if (this.sim.isStopped) this.sim.resumeFromStop();
  }

  public triggerSignatureLine(): void {
    this.audio.unlock();
    const store = useGameStore.getState();
    if (!store.started) store.setStarted(true);
    if (this.sim.isStopped) this.sim.resumeFromStop();
    if (store.panelOpen) store.setPanelOpen(false);
    if (this.sim.isBailing) return;
    if (this.proInput.style === 'pro') {
      store.pushCallout({
        title: 'PRO MODE',
        zhName: '🎯 硬核模式需手动搓招连出「一条线」!',
        points: 0,
        rating: 'NONE',
        isSwitch: this.flow.isSwitch,
        color: '#f59e0b',
      });
      return;
    }
    this.flow.triggerSignatureLine();
  }

  public setTouchSteer(val: number): void {
    this.audio.unlock();
    this.touchSteer = THREE.MathUtils.clamp(val, -1, 1);
  }

  public setTouchPush(active: boolean): void {
    this.touchPush = active;
  }

  public setTouchManual(active: boolean): void {
    this.audio.unlock();
    this.touchManual = active;
  }

  public setTouchSlide(active: boolean): void {
    this.audio.unlock();
    this.touchSlide = active;
  }

  public setCameraMode(mode: CameraMode): void {
    this.cam.mode = mode;
    useGameStore.getState().setCameraMode(mode);
  }

  private formatTime(sec: number): string {
    const mins = Math.floor(sec / 60);
    const rem = sec - mins * 60;
    return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
  }

  private handleContextMenu = (e: MouseEvent): void => {
    if (!useGameStore.getState().started) return;
    e.preventDefault();
    this.useCombatItem();
  };

  private handleResize = (): void => {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const maxDpr = this.isDirector ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const budgetDpr = Math.sqrt(PIXEL_BUDGET / (w * h));
    const dpr = Math.min(maxDpr, budgetDpr);

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
    this.cam.setAspect(w / h);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const code = e.code;
    this.audio.unlock();

    const store = useGameStore.getState();
    if (!store.started) {
      if (code === 'Space' || code === 'Enter') {
        e.preventDefault();
        store.setStarted(true);
      }
      return;
    }

    if (
      code === 'Space' ||
      code === 'Tab' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    this.keys.add(code);
    if (e.repeat) return;

    if (code === 'Tab' || code === 'Escape') {
      store.togglePanelOpen();
      return;
    }

    if (this.sim.isBailing) {
      if (code === 'Space' || code === 'KeyW') this.sim.recoverFromBail();
      return;
    }

    if (
      store.panelOpen &&
      (code === 'KeyW' || code === 'ArrowUp' || code === 'KeyA' || code === 'KeyD')
    ) {
      store.setPanelOpen(false);
      if (this.sim.isStopped) this.sim.resumeFromStop();
    }

    if (code === 'Space' && this.sim.isGrinding) {
      this.sim.popOffRail(6.8);
      return;
    }

    // Dedicated Combat Item Trigger (T key or Right-Click!)
    if (code === 'KeyT') {
      this.useCombatItem();
      return;
    }

    if (code === 'KeyE') {
      this.activateSkill();
      return;
    }
    if (code === 'KeyZ') {
      this.triggerBail();
      return;
    }
    if (code === 'KeyQ') {
      this.triggerSignatureLine();
      return;
    }
    if (code === 'KeyC') {
      store.cycleCameraMode();
      return;
    }
    if (code === 'KeyR') {
      this.startNewRun();
      return;
    }
    if (code === 'KeyM') {
      store.toggleMuted();
      return;
    }
    if ((code === 'KeyL' || code === 'Digit3') && this.sim.isGrinding) {
      this.sim.toggleGrindStyle();
      return;
    }

    // Route all trick keys through Arcade / Pro Dual-Style Input Processor!
    const res = this.proInput.handleKey(
      code,
      this.keys,
      this.sim.isRampAir || this.sim.isGrinding
    );
    if (res.action === 'trigger' && res.trickId) {
      this.triggerTrick(res.trickId, res.scoreMult ?? 1.0);
    } else if (res.action === 'stumble' && res.hintMessage) {
      this.sim.applyStumble(3.8);
      this.audio.playPumpSwoosh(0.5);
      store.pushCallout({
        title: 'STUMBLE!',
        zhName: res.hintMessage,
        points: 0,
        rating: 'NONE',
        isSwitch: this.flow.isSwitch,
        color: '#f97316',
      });
    } else if (res.action === 'hint' && res.hintMessage) {
      store.pushCallout({
        title: 'PRO COMBO',
        zhName: res.hintMessage,
        points: 0,
        rating: 'NONE',
        isSwitch: this.flow.isSwitch,
        color: '#f59e0b',
      });
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.touchSteer = 0;
    this.touchPush = false;
    this.touchManual = false;
    this.touchSlide = false;
  };

  private readInput(dt: number, started: boolean): void {
    if (!started) {
      this.demoAutoTimer += dt;
      this.input.steer = Math.sin(this.demoAutoTimer * 0.85) * 0.65;
      this.input.push = false;
      this.input.brake = false;
      this.input.slide = false;
      this.input.manual = false;
      if (Math.floor(this.demoAutoTimer / 3.4) !== Math.floor((this.demoAutoTimer - dt) / 3.4)) {
        const demos: TrickId[] = [
          'cross_step',
          'look_back',
          'peter_pan',
          'pivot_180',
          'bigspin',
          'finger_flip',
          'moonwalk_360',
        ];
        const pick = demos[Math.floor(this.demoAutoTimer / 3.4) % demos.length];
        this.flow.requestTrick(pick, false);
      }
      return;
    }

    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;
    const keySteer = right - left;

    this.input.steer = keySteer !== 0 ? keySteer : this.touchSteer;
    this.input.push = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touchPush;
    this.input.brake = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    this.input.slide =
      this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSlide;
    this.input.manual = this.keys.has('Space') || this.touchManual;
  }

  private stepSimulation(realDt: number, useDirectorCam: boolean): void {
    this.sim.tickRealTimers(realDt);
    const effectiveScale = this.isDirector
      ? this.timeScale
      : this.sim.bulletTimeActive
      ? 0.42
      : 1.0;
    const simDt = realDt * effectiveScale;
    this.beatClock.update(realDt);

    const store = useGameStore.getState();
    const mode = store.gameMode;
    const stageDef = STAGE_DEFS[store.stageId];

    // Advance Race Stopwatch in Circuit modes
    if (!this.isDirector && store.started && isCircuitMode() && !this.raceFinished) {
      this.raceElapsedSec += realDt;
    }

    // 60s Endless Flow Challenge OR 90s Multiplayer Style/Line Battle countdown
    if (
      !this.isDirector &&
      store.started &&
      (mode === 'challenge' || mode === 'mp_battle') &&
      !this.challengeFinished
    ) {
      this.challengeTimeLeft = Math.max(0, this.challengeTimeLeft - realDt);
      if (this.challengeTimeLeft <= 0) {
        this.challengeFinished = true;
        this.flow.forceBankNow();
        if (mode === 'challenge') {
          const sc = this.flow.totalScore;
          const rank: 'S+' | 'S' | 'A' | 'B' =
            sc >= 18000 ? 'S+' : sc >= 11000 ? 'S' : sc >= 6000 ? 'A' : 'B';
          store.finishChallenge({
            score: sc,
            bestMultiplier: this.flow.bestMultiplier,
            petalsCollected: this.sim.petalsCollectedTotal,
            linesCompleted: this.flow.linesCompleted,
            distanceM: Math.round(this.sim.s),
            rank,
          });
        } else {
          // Finish 90s Multiplayer Style & Dancing Line Showdown!
          const peers = this.mpSync.buildPeerList({
            score: this.flow.totalScore,
            bestLineScore: this.flow.bestLineScore,
            s: this.sim.s,
            finished: true,
            finishTimeSec: BATTLE_DURATION_SEC,
          });
          // Sort by Total Flow Score descending (tiebreak by Best Single Line!)
          peers.sort(
            (a, b) => b.score - a.score || b.bestLineScore - a.bestLineScore
          );
          const standings: RaceStandingsRow[] = peers.map((p) => ({
            id: p.id,
            name: p.isSelf ? `${p.name} (你)` : p.name,
            color: p.color,
            isPlayer: p.isSelf,
            score: p.score,
            bestLineScore: p.bestLineScore,
          }));
          const myRank = Math.max(1, standings.findIndex((r) => r.isPlayer) + 1);
          store.finishRace({
            mode: 'mp_battle',
            stageId: stageDef.id,
            stageName: `${stageDef.name} · 斗舞一条线赛`,
            timeSec: BATTLE_DURATION_SEC,
            rank: myRank,
            totalRacers: standings.length,
            medal: myRank === 1 ? 'GOLD' : myRank === 2 ? 'SILVER' : 'BRONZE',
            isNewPb: false,
            prevBestSec: null,
            totalScore: this.flow.totalScore,
            bestLineScore: this.flow.bestLineScore,
            standings,
          });
        }
      }
    }

    const flowPose = this.flow.update(
      simDt,
      this.input.manual && !this.sim.isBailing && !this.sim.isStopped,
      this.sim.carveIntensity,
      this.sim.isSliding,
      this.sim.isRampAir,
      this.sim.isGrinding,
      this.sim.isWallCarving
    );

    if (
      !this.isDirector &&
      flowPose.manualActive &&
      flowPose.manualTime > 5.6 &&
      !this.sim.isBailing
    ) {
      this.sim.triggerBail('翘板过久失衡扑街', Math.sign(this.sim.lean || 1));
    }

    this.accumulator += simDt;
    while (this.accumulator >= FIXED_DT) {
      this.sim.step(
        FIXED_DT,
        this.input,
        flowPose.leanBias,
        flowPose.activeTrick === 'manual' ? 0.94 : 1.0,
        flowPose.activeTrick !== null
      );
      this.accumulator -= FIXED_DT;
    }

    // Update Ghost Recorder & Holographic Shadow Racer in Time Trial!
    if (store.started && mode === 'time_trial' && !this.raceFinished) {
      this.ghostRecorder.record(
        this.raceElapsedSec,
        this.sim.s,
        this.sim.lateral,
        this.sim.airHeight,
        this.sim.lean,
        this.sim.headingOffset,
        flowPose.activeTrick,
        flowPose.trickProgress,
        flowPose.isSwitch,
        this.sim.isSliding,
        this.sim.isGrinding,
        this.sim.grindStyle === 'boardslide',
        this.sim.nitroActive
      );
      this.ghostRacer.update(realDt, this.raceElapsedSec);
    }

    // Update NPC Rivals in Grand Prix!
    const totalRaceDist = isCircuitMode() ? getActiveLapLength() * stageDef.laps : 1000;
    if (store.started && mode === 'grand_prix') {
      this.npcManager.update(simDt, this.sim.s, totalRaceDist, this.raceElapsedSec, (npc, item) => {
        if (item === 'combat_shield') {
          npc.sim.hasShield = true;
          return;
        }
        const targets = this.buildCombatTargets();
        const shooter = targets.find((t) => t.id === npc.id);
        if (shooter) {
          this.itemCombat.fireItem(item, shooter, targets);
        }
      });
    }

    // Update Item Combat System (Item Boxes, Homing Missiles, Dropped Traps, EMP!)
    let threat = { incomingThreat: false, incomingThreatLabel: '' };
    if (store.started && (mode === 'grand_prix' || mode === 'mp_race')) {
      const targets = this.buildCombatTargets();
      threat = this.itemCombat.update(simDt, targets, (target, rolledItem) => {
        if (target.isPlayer) {
          if (!this.heldItem) {
            this.heldItem = rolledItem;
            this.audio.playPowerup();
            const def = COMBAT_ITEM_DEFS[rolledItem];
            store.pushCallout({
              title: def.name,
              zhName: `${def.icon} 获得道具：${def.zhName} (右键/T释放)`,
              points: 100,
              rating: 'SMOOTH',
              isSwitch: this.flow.isSwitch,
              color: def.color,
            });
          }
        } else {
          const npc = this.npcManager.racers.find((r) => r.id === target.id);
          if (npc && !npc.heldItem) npc.heldItem = rolledItem;
        }
      });
    }

    // Update Multiplayer Sync (local BroadcastChannel + Online Vercel Relay!)
    if (this.mpSync.connected && store.started) {
      this.mpSync.update(realDt, {
        mode,
        stageId: store.stageId,
        s: this.sim.s,
        lateral: this.sim.lateral,
        airHeight: this.sim.airHeight,
        lean: this.sim.lean,
        heading: this.sim.headingOffset,
        speed: this.sim.speed,
        score: this.flow.totalScore + Math.round(this.flow.comboScore * this.flow.comboMultiplier),
        bestLineScore: Math.max(
          this.flow.bestLineScore,
          Math.round(this.flow.comboScore * this.flow.comboMultiplier)
        ),
        activeTrick: flowPose.activeTrick,
        trickProgress: flowPose.trickProgress,
        isSliding: this.sim.isSliding,
        isGrinding: this.sim.isGrinding,
        isBailing: this.sim.isBailing,
        hasShield: this.sim.hasShield,
        nitroActive: this.sim.nitroActive,
        finished: this.raceFinished,
        finishTimeSec: this.playerFinishTimeSec,
        board: store.boardConfig,
        rider: store.riderAppearance,
      });
    }

    this.rig.update(simDt, this.sim, flowPose);

    if (useDirectorCam) {
      this.directorCam.update(realDt, this.cam.camera, this.sim, flowPose);
    } else {
      this.cam.update(realDt, this.sim, flowPose);
    }

    this.sunLight.position
      .copy(this.sim.worldPos)
      .addScaledVector(this.world.sunDirection, 38);
    this.sunLight.target.position.copy(this.sim.worldPos);
    this.sunLight.target.updateMatrixWorld();

    this.world.update(
      simDt,
      this.sim.s,
      this.sim.worldPos,
      this.cam.camera.position,
      this.rig.rearLeftWheelWorld,
      this.rig.rearRightWheelWorld,
      this.sim.carveIntensity,
      flowPose.comboMultiplier,
      this.sim.collectedOrbIds,
      this.sim.smashedBoulderIds,
      this.sim.collectedPowerupIds,
      this.sim.biome,
      this.sceneFog,
      this.sim.isSliding,
      this.sim.isGrinding,
      this.sim.nitroActive,
      this.sim.worldForward
    );

    if (!this.isDirector) {
      this.audio.updateContinuous(
        this.sim.speed,
        this.sim.carveIntensity,
        (flowPose.isAirborne || this.sim.isBailing) && !this.sim.isGrinding,
        this.sim.isSliding,
        this.sim.isGrinding
      );
    }

    // Build Racer Pins & Live Rank for Circuit / Multiplayer HUD
    const pins: RacerProgressPin[] = [];
    let rank = 1;
    let totalRacers = 1;
    if (isCircuitMode()) {
      const myProg = THREE.MathUtils.clamp(this.sim.s / Math.max(1, totalRaceDist), 0, 1);
      pins.push({
        id: 'self',
        label: '你',
        color: '#ff5ca8',
        progressNorm: myProg,
        isPlayer: true,
      });
      if (mode === 'time_trial' && this.ghostRacer.activeRun) {
        pins.push({
          id: 'ghost',
          label: '👻',
          color: '#38f2ff',
          progressNorm: THREE.MathUtils.clamp(
            this.ghostRacer.currentS / Math.max(1, totalRaceDist),
            0,
            1
          ),
          isPlayer: false,
          isGhost: true,
        });
      } else if (mode === 'grand_prix') {
        totalRacers = 1 + this.npcManager.racers.length;
        for (const npc of this.npcManager.racers) {
          if (npc.sim.s > this.sim.s) rank++;
          pins.push({
            id: npc.id,
            label: npc.name.slice(0, 1),
            color: npc.color,
            progressNorm: THREE.MathUtils.clamp(npc.sim.s / Math.max(1, totalRaceDist), 0, 1),
            isPlayer: false,
          });
        }
      } else if (mode === 'mp_race') {
        const remotes = this.mpSync.getRemoteEntries();
        totalRacers = 1 + remotes.length;
        for (const r of remotes) {
          if (r.snapshot.s > this.sim.s) rank++;
          pins.push({
            id: r.snapshot.id,
            label: r.snapshot.name.slice(0, 1),
            color: r.snapshot.color,
            progressNorm: THREE.MathUtils.clamp(r.snapshot.s / Math.max(1, totalRaceDist), 0, 1),
            isPlayer: false,
          });
        }
      }
    }

    const proState = this.proInput.update(realDt);
    const speedKmh = this.sim.speed * 3.6;
    const speedLineTarget = this.sim.nitroActive
      ? 0.95
      : this.cam.mode === 'extreme'
      ? THREE.MathUtils.clamp((speedKmh - 50) / 36, 0, 0.85)
      : THREE.MathUtils.clamp((speedKmh - 65) / 30, 0, 0.72);
    hudBridge.speedLineIntensity +=
      (speedLineTarget - hudBridge.speedLineIntensity) * Math.min(1, realDt * 7.5);

    hudBridge.speedMs = this.sim.speed;
    hudBridge.speedKmh = speedKmh;
    hudBridge.distanceM = this.sim.s;
    hudBridge.gradePct = this.sim.gradePct;
    hudBridge.leanNorm = this.sim.lean;
    hudBridge.deckFlex = this.sim.deckFlex;
    hudBridge.biomeId = this.sim.biome.primaryId;
    hudBridge.stageId = store.stageId;
    hudBridge.isCircuit = isCircuitMode();
    hudBridge.isSwitch = flowPose.isSwitch;
    hudBridge.isSliding = this.sim.isSliding;
    hudBridge.isRampAir = this.sim.isRampAir;
    hudBridge.isGrinding = this.sim.isGrinding;
    hudBridge.grindStyle = this.sim.grindStyle;
    hudBridge.isWallCarving = this.sim.isWallCarving;
    hudBridge.onSand = this.sim.onSand;
    hudBridge.onIce = this.sim.onIce;
    hudBridge.isBailing = this.sim.isBailing;
    hudBridge.isStopped = this.sim.isStopped;
    hudBridge.airHeight = this.sim.airHeight;

    hudBridge.raceElapsedSec = this.raceElapsedSec;
    hudBridge.currentLap = Math.min(stageDef.laps, this.sim.currentLap);
    hudBridge.totalLaps = stageDef.laps;
    hudBridge.lapProgressNorm = isCircuitMode()
      ? wrapTrackS(this.sim.s) / Math.max(1, getActiveLapLength())
      : 0;
    hudBridge.raceRank = rank;
    hudBridge.totalRacers = totalRacers;
    hudBridge.ghostActive = mode === 'time_trial' && this.ghostRacer.activeRun !== null;
    hudBridge.ghostDeltaSec = hudBridge.ghostActive
      ? this.ghostRacer.computeDeltaAtPlayerS(this.sim.s, this.raceElapsedSec)
      : 0;
    hudBridge.racerPins = pins;

    hudBridge.heldItem = this.heldItem;
    hudBridge.incomingThreat = threat.incomingThreat;
    hudBridge.incomingThreatLabel = threat.incomingThreatLabel;

    hudBridge.controlStyle = this.proInput.style;
    hudBridge.proPromptText = proState.promptText;
    hudBridge.proPromptProgress = proState.promptProgress;

    hudBridge.nitroEnergy = this.sim.nitroEnergy;
    hudBridge.nitroActive = this.sim.nitroActive;
    hudBridge.bulletTimeActive = this.sim.bulletTimeActive;
    hudBridge.hasShield = this.sim.hasShield;
    hudBridge.magnetLeft = this.sim.magnetTimer;
    hudBridge.activeTrick = flowPose.activeTrick;
    hudBridge.trickProgress = flowPose.trickProgress;
    hudBridge.comboScore = flowPose.comboScore;
    hudBridge.comboMultiplier = flowPose.comboMultiplier;
    hudBridge.comboTimerNorm = flowPose.comboTimerNorm;
    hudBridge.totalScore = flowPose.totalScore;
    hudBridge.bestLineScore = Math.max(
      this.flow.bestLineScore,
      Math.round(flowPose.comboScore * flowPose.comboMultiplier)
    );
    hudBridge.petalsCollected = this.sim.petalsCollectedTotal;
    hudBridge.lineAutoActive = flowPose.lineAutoActive;
    hudBridge.gameMode = mode;
    hudBridge.challengeTimeLeft = this.challengeTimeLeft;
    hudBridge.beatPhase = this.beatClock.phase;
    hudBridge.beatPulse = this.beatClock.pulse;
    hudBridge.pumpCharge = this.sim.pumpCharge;
    hudBridge.lastBeatRating = flowPose.lastBeatRating;
    if (this.isDirector) hudBridge.fps = 60;

    if (this.qualityMode === 'cinema') {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.cam.camera);
    }
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      hudBridge.fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    const started = useGameStore.getState().started;
    this.readInput(rawDt, started);
    this.stepSimulation(rawDt, false);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.unsubscribeStore();
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    if (this.isDirector) delete window.__director;

    this.mpSync.dispose();
    this.npcManager.dispose();
    this.world.dispose();
    this.rig.dispose();
    this.audio.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
