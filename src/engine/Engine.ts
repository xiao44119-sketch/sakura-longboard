import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { hudBridge } from './hudBridge';
import {
  BIOME_DEFS,
  DECK_PRESETS,
  OUTFIT_PRESETS,
  TRICK_DEFS,
  type BiomeId,
  type CameraMode,
  type GameMode,
  type InputState,
  type QualityMode,
  type TrickId,
} from './types';
import { LongboardSim } from './physics/LongboardSim';
import { FlowStateMachine } from './animation/FlowStateMachine';
import { DancerRig } from './animation/DancerRig';
import { SakuraCoastWorld } from './world/SakuraCoastWorld';
import { FollowCam } from './camera/FollowCam';
import { DirectorCamera, type DirectorShotType } from './director/DirectorCamera';
import { BeatClock } from './audio/BeatClock';
import { SkateAudio } from './audio/SkateAudio';
import { useGameStore } from '../store/gameStore';

const PIXEL_BUDGET = 8_294_400;
const FIXED_DT = 1 / 120;
const CHALLENGE_DURATION_SEC = 60.0;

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

/**
 * V3.0 Grand Coastal Odyssey Pure TypeScript 3D Longboard Engine:
 * - 4 Seamless Cycling Biomes (Sakura / Sunset Beach / Red Canyon / Alpine Snow) + Instant Warp
 * - 50-50 & Boardslide Grind Rails, Mega Kickers, 40deg Banked Wallrides, Turbo Pads, Boulders/Sand/Ice
 * - Flow Nitro Boost (E on ground) + Air Bullet-Time Focus (E in mid-air) + Shield / Magnet / Nitro Canister
 * - Selective HDR Cinema Bloom Post-Processing + 14 Dancing/Freestyle/Flip Tricks + Wipeouts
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

  private readonly isDirector: boolean;
  private qualityMode: QualityMode;
  private timeScale = 1.0;

  private challengeTimeLeft = CHALLENGE_DURATION_SEC;
  private challengeFinished = false;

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

    // 5. V3.0 Kinematic Longboard Simulation
    this.sim = new LongboardSim({
      onPumpBoost: (strength) => {
        this.audio.playPumpSwoosh(strength);
        this.world.burstPetals(this.sim.worldPos, 18);
      },
      onPushKick: () => {
        this.world.burstPetals(this.sim.worldPos, 8);
      },
      onBiomeChange: (biomeId) => {
        const def = BIOME_DEFS[biomeId];
        if (useGameStore.getState().started) {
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
            zhName: '🔥 氮气喷射 · 霸体碎石!',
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
        this.sim.addNitro(def.category === 'freestyle' ? 12 : 8.5);
        this.audio.playTrickTrigger(trickId, rating, mult);
        this.world.burstPetals(this.sim.worldPos, def.category === 'freestyle' ? 44 : 24);
        if (useGameStore.getState().started) {
          const titlePrefix = isAirBonus ? 'AIR ' : isSwitch ? 'FAKIE ' : '';
          const zhPrefix = isAirBonus ? '腾空 · ' : isSwitch ? 'Fakie · ' : '';
          useGameStore.getState().pushCallout(
            {
              trickId,
              title: `${titlePrefix}${def.name}`,
              zhName: `${zhPrefix}${def.zhName}`,
              points,
              rating,
              isSwitch,
              color: def.color,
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

    // 7. Cel-Shaded Two-Bone IK Dancer & 48" Longboard
    const initOutfit = OUTFIT_PRESETS.find((o) => o.id === initStore.outfitId) ?? OUTFIT_PRESETS[0];
    const initDeck = DECK_PRESETS.find((dk) => dk.id === initStore.deckId) ?? DECK_PRESETS[0];
    this.rig = new DancerRig(initOutfit, initDeck);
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
      if (next.outfitId !== prev.outfitId) {
        const found = OUTFIT_PRESETS.find((o) => o.id === next.outfitId);
        if (found) this.rig.applyOutfit(found);
      }
      if (next.deckId !== prev.deckId) {
        const found = DECK_PRESETS.find((dk) => dk.id === next.deckId);
        if (found) this.rig.applyDeck(found);
      }
      if (next.muted !== prev.muted) this.audio.setMuted(next.muted);
      if (next.bgmEnabled !== prev.bgmEnabled) this.audio.setBgmEnabled(next.bgmEnabled);
      if (next.qualityMode !== prev.qualityMode) this.qualityMode = next.qualityMode;
      if (next.cameraMode !== prev.cameraMode && next.started) {
        this.cam.mode = next.cameraMode;
      }
      if (next.gameMode !== prev.gameMode && next.started) {
        this.startNewRun(next.gameMode);
      }
      if (next.started && !prev.started && !this.isDirector) {
        this.audio.unlock();
        this.cam.mode = next.cameraMode;
        this.startNewRun(next.gameMode);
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
      this.lastTime = performance.now();
      this.loop(this.lastTime);
    }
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

  public startNewRun(mode?: GameMode): void {
    if (!this.isDirector) this.audio.unlock();
    const activeMode = mode ?? useGameStore.getState().gameMode;
    this.sim.reset();
    this.flow.reset();
    this.beatClock.reset();
    this.cam.reset();
    this.world.resetTrails(this.sim.worldPos);
    this.challengeTimeLeft = CHALLENGE_DURATION_SEC;
    this.challengeFinished = false;
    useGameStore.getState().clearChallengeResult();
    useGameStore.getState().clearChain();
    hudBridge.gameMode = activeMode;
  }

  public warpToBiome(biomeId: BiomeId): void {
    this.audio.unlock();
    const store = useGameStore.getState();
    if (!store.started) store.setStarted(true);
    if (store.panelOpen) store.setPanelOpen(false);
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

  public triggerTrick(trickId: TrickId): void {
    this.audio.unlock();
    const store = useGameStore.getState();
    if (!store.started) store.setStarted(true);
    if (this.sim.isStopped) this.sim.resumeFromStop();
    if (store.panelOpen) store.setPanelOpen(false);
    if (this.sim.isBailing) return;

    // Pop off rail straight into aerial flips/grabs!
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
    this.flow.requestTrick(trickId, this.sim.isRampAir);
  }

  public triggerBail(): void {
    this.audio.unlock();
    if (useGameStore.getState().panelOpen) {
      useGameStore.getState().setPanelOpen(false);
    }
    if (this.sim.isStopped) this.sim.resumeFromStop();
    this.sim.triggerBail('花式翻车扑街', Math.sign(this.sim.lean || 1));
  }

  public resumeFromPause(): void {
    useGameStore.getState().setPanelOpen(false);
    if (this.sim.isStopped) {
      this.sim.resumeFromStop();
    }
  }

  public triggerSignatureLine(): void {
    this.audio.unlock();
    const store = useGameStore.getState();
    if (!store.started) store.setStarted(true);
    if (this.sim.isStopped) this.sim.resumeFromStop();
    if (store.panelOpen) store.setPanelOpen(false);
    if (this.sim.isBailing) return;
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
      if (code === 'Space' || code === 'KeyW') {
        this.sim.recoverFromBail();
      }
      return;
    }

    if (
      store.panelOpen &&
      (code === 'KeyW' || code === 'ArrowUp' || code === 'KeyA' || code === 'KeyD')
    ) {
      store.setPanelOpen(false);
      if (this.sim.isStopped) this.sim.resumeFromStop();
    }

    // Space pops cleanly off a 50-50 Grind Rail!
    if (code === 'Space' && this.sim.isGrinding) {
      this.sim.popOffRail(6.8);
      return;
    }

    switch (code) {
      case 'KeyE':
        this.activateSkill();
        break;
      case 'KeyJ':
      case 'Digit1':
        this.triggerTrick('cross_step');
        break;
      case 'KeyH':
      case 'Digit7':
        this.triggerTrick('look_back');
        break;
      case 'KeyK':
      case 'Digit2':
        this.triggerTrick('peter_pan');
        break;
      case 'KeyN':
      case 'Digit8':
        this.triggerTrick('walk_the_dog');
        break;
      case 'KeyL':
      case 'Digit3':
        if (this.sim.isGrinding) this.sim.toggleGrindStyle();
        else this.triggerTrick('pivot_180');
        break;
      case 'KeyU':
      case 'Digit4':
        this.triggerTrick('pirouette');
        break;
      case 'KeyB':
      case 'Digit9':
        this.triggerTrick('bigspin');
        break;
      case 'KeyY':
      case 'Digit0':
        this.triggerTrick('moonwalk_360');
        break;
      case 'KeyG':
        this.triggerTrick('aero_grab');
        break;
      case 'KeyF':
        this.triggerTrick('finger_flip');
        break;
      case 'KeyI':
      case 'Digit5':
        this.triggerTrick('tiger_claw');
        break;
      case 'KeyP':
      case 'KeyO':
      case 'Digit6':
        this.triggerTrick('ghostride_kickflip');
        break;
      case 'KeyV':
        this.triggerTrick('frontflip');
        break;
      case 'KeyX':
        this.triggerTrick('backflip');
        break;
      case 'KeyZ':
        this.triggerBail();
        break;
      case 'KeyQ':
        this.triggerSignatureLine();
        break;
      case 'KeyC':
        store.cycleCameraMode();
        break;
      case 'KeyR':
        this.startNewRun();
        break;
      case 'KeyM':
        store.toggleMuted();
        break;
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

    // 60s Flow Challenge countdown
    if (
      !this.isDirector &&
      store.started &&
      store.gameMode === 'challenge' &&
      !this.challengeFinished
    ) {
      this.challengeTimeLeft = Math.max(0, this.challengeTimeLeft - realDt);
      if (this.challengeTimeLeft <= 0) {
        this.challengeFinished = true;
        this.flow.forceBankNow();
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
    hudBridge.leanNorm = this.sim.lean;
    hudBridge.deckFlex = this.sim.deckFlex;
    hudBridge.biomeId = this.sim.biome.primaryId;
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
    hudBridge.petalsCollected = this.sim.petalsCollectedTotal;
    hudBridge.lineAutoActive = flowPose.lineAutoActive;
    hudBridge.gameMode = store.gameMode;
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
    if (this.isDirector) delete window.__director;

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
