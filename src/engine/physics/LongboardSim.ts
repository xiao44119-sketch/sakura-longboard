import * as THREE from 'three';
import type { BiomeId, GrindStyle, InputState, PowerupKind } from '../types';
import {
  createBiomeSample,
  getBiomeStartS,
  sampleBiome,
  type BiomeSample,
} from '../world/BiomeSystem';
import {
  getActiveLapLength,
  isCircuitMode,
  SAFE_LATERAL_LIMIT,
  sampleTrack,
  trackToWorld,
  wrapTrackS,
  type TrackSample,
} from './TrackSpline';
import {
  evaluateRailPoint,
  findRailSnapCandidate,
  getPetalLineForSegment,
  sampleBankedWallAt,
  sampleRampAt,
  sampleTrackInteractionsAt,
  type GrindRail,
  type PetalOrb,
} from './TrackFeatures';

export interface SimCallbacks {
  onPumpBoost?: (strength: number) => void;
  onPushKick?: () => void;
  onGuardrailTouch?: () => void;
  onRampLaunch?: (launchVelY: number, isMega: boolean) => void;
  onRampLand?: (impactSpeed: number) => void;
  onSlideStart?: () => void;
  onBail?: (reason: string) => void;
  onBailRecover?: () => void;
  onStopChange?: (stopped: boolean) => void;
  onPetalCollect?: (orb: PetalOrb, lineCompleted: boolean) => void;
  // V3.0 Grand Odyssey callbacks
  onBiomeChange?: (biomeId: BiomeId) => void;
  onGrindStart?: (style: GrindStyle) => void;
  onGrindStyleToggle?: (style: GrindStyle) => void;
  onGrindEnd?: (duration: number, popped: boolean) => void;
  onWallCarveStart?: () => void;
  onTurboPad?: () => void;
  onBoulderSmash?: (worldPos: THREE.Vector3, shieldUsed: boolean) => void;
  onPowerupCollect?: (kind: PowerupKind) => void;
  onNitroStart?: () => void;
  onBulletTimeStart?: () => void;
  // V4.0 Circuit & Combat callbacks
  onLapComplete?: (completedLap: number) => void;
}

/**
 * Pure TypeScript V3.0 Grand Coastal Odyssey Longboard Physics Engine:
 * - 4 Seamless Biomes with live grip, gravity plunge slope, and drag interpolation
 * - 50-50 & Boardslide Grind Rails (Shopify-style magnetic spline lock-on + end pop-off)
 * - 40deg Left Banked Wallrides, Mega Kickers, Turbo Boost Pads, Sand/Ice/Boulder Hazards
 * - Flow Nitro Boost (ground E), Air Bullet-Time (air E), Sakura Shield, & Petal Magnet
 */
export class LongboardSim {
  public s = 0;
  public lateral = 0.6;
  public speed = 12.2; // m/s
  public headingOffset = 0;
  public gradePct = -5.0; // + uphill %, - downhill %
  public currentLap = 1;

  // V4.0 Board Shape Stat Multipliers (from Longboard Workshop!)
  public boardSpeedMult = 1.0;
  public boardPumpMult = 1.0;

  // V4.0 Combat trap debuff timers
  public externalSandTimer = 0;
  public stumbleTimer = 0;

  // Live Biome Physics & Palette Sample
  public readonly biome: BiomeSample = createBiomeSample();
  private lastBiomeId: BiomeId = 'sakura';

  // Carving & Deck Flex
  public lean = 0;
  public leanVel = 0;
  public deckFlex = 0;
  public deckFlexVel = 0;
  public wheelSpin = 0;
  public truckSteer = 0;

  // Coleman Glove-Down Drift Slide state
  public isSliding = false;
  public slideBlend = 0;
  public slideAngle = 0;
  public slideDir = 1;
  public slideTime = 0;

  // 3D Coastal Ramp & Big Air state
  public airHeight = 0;
  public airVelY = 0;
  public isRampAir = false;
  public rampPitch = 0;
  private onRampId = -1;
  private onRampIsMega = false;
  private lastRampSlope = 0;

  // V3.0 50-50 / Boardslide Rail Grinding state
  public isGrinding = false;
  public grindStyle: GrindStyle = '50_50';
  public grindTime = 0;
  public grindBalance = 0;
  private activeRail: GrindRail | null = null;
  private ignoreRailId = -1;
  private ignoreRailTimer = 0;

  // V3.0 Left Banked Wallride state
  public isWallCarving = false;
  public wallRoll = 0;
  private wasWallCarving = false;

  // V3.0 Terrain Surfaces
  public onSand = false;
  public onIce = false;
  private lastTurboPadId = -1;

  // V3.0 Skills & Power-ups
  public nitroEnergy = 60; // 0..100 (starts charged so player can blast Nitro early!)
  public nitroActive = false;
  public nitroTimer = 0;
  public bulletTimeActive = false;
  public bulletTimeTimer = 0;
  public hasShield = false;
  public magnetTimer = 0;

  // Pumping rhythm state
  public pumpCharge = 0;
  private lastCarveSign = 0;
  private carveHoldTime = 0;
  private pumpCooldown = 0;

  // Pushing / braking / full stop state
  public isPushing = false;
  public pushPhase = 0;
  public isBraking = false;
  public isStopped = false;
  public carveIntensity = 0;

  // Wipeout / Bail physics state
  public isBailing = false;
  public bailElapsed = 0;
  public readonly bailDuration = 1.65;
  public bailDir = 1;
  public readonly bailBoardOffset = new THREE.Vector3();
  public readonly bailBoardVel = new THREE.Vector3();
  public readonly bailBoardRot = new THREE.Vector3();

  // Persistent world collection / destruction sets
  public readonly collectedOrbIds = new Set<number>();
  public readonly smashedBoulderIds = new Set<number>();
  public readonly collectedPowerupIds = new Set<number>();
  private readonly lineCounts = new Map<number, number>();
  public petalsCollectedTotal = 0;

  // Derived world pose
  public readonly worldPos = new THREE.Vector3();
  public readonly worldQuat = new THREE.Quaternion();
  public readonly worldForward = new THREE.Vector3(0, 0, -1);
  public readonly worldRight = new THREE.Vector3(1, 0, 0);
  public readonly worldUp = new THREE.Vector3(0, 1, 0);

  private readonly trackSample: TrackSample = sampleTrack(0);
  private readonly rotMat = new THREE.Matrix4();
  private readonly tmpVec = new THREE.Vector3();
  private readonly boulderPos = new THREE.Vector3();
  private readonly callbacks: SimCallbacks;

  constructor(callbacks: SimCallbacks = {}) {
    this.callbacks = callbacks;
    sampleBiome(0, this.biome);
    this.lastBiomeId = this.biome.primaryId;
    this.syncWorldPose();
  }

  public reset(): void {
    this.s = 0;
    this.lateral = 0.6;
    this.speed = 12.2;
    this.headingOffset = 0;
    this.gradePct = -5.0;
    this.currentLap = 1;
    this.externalSandTimer = 0;
    this.stumbleTimer = 0;
    this.lean = 0;
    this.leanVel = 0;
    this.deckFlex = 0;
    this.deckFlexVel = 0;
    this.pumpCharge = 0;
    this.lastCarveSign = 0;
    this.carveHoldTime = 0;
    this.isPushing = false;
    this.pushPhase = 0;
    this.isBraking = false;
    this.isStopped = false;
    this.isBailing = false;
    this.bailElapsed = 0;
    this.bailBoardOffset.set(0, 0, 0);
    this.bailBoardVel.set(0, 0, 0);
    this.bailBoardRot.set(0, 0, 0);
    this.isSliding = false;
    this.slideBlend = 0;
    this.slideAngle = 0;
    this.slideTime = 0;
    this.airHeight = 0;
    this.airVelY = 0;
    this.isRampAir = false;
    this.rampPitch = 0;
    this.onRampId = -1;
    this.onRampIsMega = false;
    this.lastRampSlope = 0;
    this.isGrinding = false;
    this.grindStyle = '50_50';
    this.grindTime = 0;
    this.grindBalance = 0;
    this.activeRail = null;
    this.ignoreRailId = -1;
    this.ignoreRailTimer = 0;
    this.isWallCarving = false;
    this.wasWallCarving = false;
    this.wallRoll = 0;
    this.onSand = false;
    this.onIce = false;
    this.lastTurboPadId = -1;
    this.nitroEnergy = 60;
    this.nitroActive = false;
    this.nitroTimer = 0;
    this.bulletTimeActive = false;
    this.bulletTimeTimer = 0;
    this.hasShield = false;
    this.magnetTimer = 0;
    this.collectedOrbIds.clear();
    this.smashedBoulderIds.clear();
    this.collectedPowerupIds.clear();
    this.lineCounts.clear();
    this.petalsCollectedTotal = 0;
    sampleBiome(0, this.biome);
    this.lastBiomeId = this.biome.primaryId;
    this.syncWorldPose();
  }

  /**
   * Teleports skater cleanly to the start of any of the 4 coastal biomes!
   */
  public warpToBiome(biomeId: BiomeId): void {
    this.s = getBiomeStartS(biomeId);
    this.lateral = 0.4;
    this.speed = 13.8;
    this.headingOffset = 0;
    this.lean = 0;
    this.leanVel = 0;
    this.isBailing = false;
    this.isStopped = false;
    this.isSliding = false;
    this.slideBlend = 0;
    this.isRampAir = false;
    this.airHeight = 0;
    this.airVelY = 0;
    this.rampPitch = 0;
    this.onRampId = -1;
    this.isGrinding = false;
    this.activeRail = null;
    this.isWallCarving = false;
    this.wasWallCarving = false;
    this.wallRoll = 0;
    this.bulletTimeActive = false;
    this.bulletTimeTimer = 0;
    this.nitroEnergy = Math.max(this.nitroEnergy, 70);
    sampleBiome(this.s, this.biome);
    this.lastBiomeId = this.biome.primaryId;
    this.syncWorldPose();
    this.callbacks.onBiomeChange?.(this.biome.primaryId);
  }

  public addNitro(amount: number): void {
    if (this.nitroActive) return;
    this.nitroEnergy = THREE.MathUtils.clamp(this.nitroEnergy + amount, 0, 100);
  }

  public activateSkill(): 'nitro' | 'bullet_time' | 'empty' {
    if (this.isBailing || this.isStopped) return 'empty';

    // Mid-air -> Cinematic Air Bullet-Time Slow-Mo!
    if (this.isRampAir && !this.isGrinding) {
      if (this.bulletTimeActive) {
        this.bulletTimeActive = false;
        this.bulletTimeTimer = 0;
        return 'empty';
      }
      if (this.nitroEnergy < 20) return 'empty';
      this.nitroEnergy = Math.max(0, this.nitroEnergy - 24);
      this.bulletTimeActive = true;
      this.bulletTimeTimer = 2.2;
      this.callbacks.onBulletTimeStart?.();
      return 'bullet_time';
    }

    // Ground / Rail / Wallride -> Blazing Nitro Boost!
    if (this.nitroActive) return 'empty';
    if (this.nitroEnergy < 28) return 'empty';
    this.nitroActive = true;
    this.nitroTimer = 1.45 + (this.nitroEnergy / 100) * 1.15; // up to 2.6s full surge!
    this.speed = Math.max(this.speed + 5.5, 23.5);
    this.deckFlexVel += 3.5;
    this.callbacks.onNitroStart?.();
    return 'nitro';
  }

  /**
   * Real-time (unscaled) countdown for Air Bullet-Time so slow-mo lasts exact real seconds.
   */
  public tickRealTimers(realDt: number): void {
    if (this.bulletTimeActive) {
      this.bulletTimeTimer -= realDt;
      if (this.bulletTimeTimer <= 0 || !this.isRampAir) {
        this.bulletTimeActive = false;
        this.bulletTimeTimer = 0;
      }
    }
  }

  public toggleGrindStyle(): void {
    if (!this.isGrinding) return;
    this.grindStyle = this.grindStyle === '50_50' ? 'boardslide' : '50_50';
    this.callbacks.onGrindStyleToggle?.(this.grindStyle);
  }

  public popOffRail(extraVelY = 6.6): boolean {
    if (!this.isGrinding || !this.activeRail) return false;
    const dur = this.grindTime;
    this.ignoreRailId = this.activeRail.id;
    this.ignoreRailTimer = 0.48;
    this.isGrinding = false;
    this.activeRail = null;
    this.grindTime = 0;
    this.isRampAir = true;
    this.airVelY = extraVelY;
    this.speed = Math.min(28.5, this.speed + 1.4);
    this.callbacks.onGrindEnd?.(dur, true);
    return true;
  }

  public setBoardStats(speedMult: number, pumpMult: number): void {
    this.boardSpeedMult = speedMult;
    this.boardPumpMult = pumpMult;
  }

  public applyStumble(speedDrop = 4.2): void {
    this.stumbleTimer = 0.55;
    this.speed = Math.max(5.5, this.speed - speedDrop);
    this.deckFlexVel += 3.8;
  }

  public applyEmpShock(): void {
    if (this.hasShield) {
      this.hasShield = false;
      return;
    }
    this.speed = Math.max(6.2, this.speed - 5.2);
    this.nitroEnergy = Math.max(0, this.nitroEnergy - 28);
    if (this.isGrinding) this.popOffRail(3.2);
    this.deckFlexVel += 4.5;
  }

  public applySandTrap(duration = 1.8): void {
    if (this.nitroActive || this.hasShield) return;
    this.externalSandTimer = Math.max(this.externalSandTimer, duration);
  }

  public triggerFlexImpulse(amount: number): void {
    this.deckFlexVel += amount;
  }

  public triggerBail(reason = '重心失衡扑街', dir = 1): void {
    if (this.isBailing) return;
    this.isBailing = true;
    this.bailElapsed = 0;
    this.bailDir = dir >= 0 ? 1 : -1;
    this.isSliding = false;
    this.slideBlend = 0;
    this.isRampAir = false;
    this.isGrinding = false;
    this.activeRail = null;
    this.isWallCarving = false;
    this.wallRoll = 0;
    this.nitroActive = false;
    this.nitroTimer = 0;
    this.bulletTimeActive = false;
    this.bulletTimeTimer = 0;
    this.airHeight = Math.max(0, this.airHeight);
    this.airVelY = 0;
    this.isStopped = false;

    this.bailBoardOffset.set(0, 0.14, 0);
    this.bailBoardVel.set(
      this.bailDir * (1.8 + Math.random() * 1.4),
      3.4,
      -4.2 - Math.random() * 2.2
    );
    this.bailBoardRot.set(0, 0, 0);

    this.callbacks.onBail?.(reason);
  }

  public recoverFromBail(): void {
    if (!this.isBailing) return;
    this.isBailing = false;
    this.bailElapsed = 0;
    this.bailBoardOffset.set(0, 0, 0);
    this.bailBoardVel.set(0, 0, 0);
    this.bailBoardRot.set(0, 0, 0);
    this.headingOffset = 0;
    this.lean = 0;
    this.leanVel = 0;
    this.speed = Math.max(this.speed, 10.2);
    this.lateral = THREE.MathUtils.clamp(
      this.lateral,
      -SAFE_LATERAL_LIMIT + 0.8,
      SAFE_LATERAL_LIMIT - 0.8
    );
    this.callbacks.onBailRecover?.();
  }

  public resumeFromStop(): void {
    if (!this.isStopped) return;
    this.isStopped = false;
    this.speed = Math.max(this.speed, 9.6);
    this.callbacks.onStopChange?.(false);
  }

  public step(
    dt: number,
    input: InputState,
    trickLeanBias = 0,
    trickSpeedDamp = 1.0,
    isTrickActive = false
  ): void {
    sampleTrack(this.s, this.trackSample);
    sampleBiome(this.s, this.biome);
    this.gradePct = this.trackSample.grade * 100;

    if (this.externalSandTimer > 0) {
      this.externalSandTimer = Math.max(0, this.externalSandTimer - dt);
    }
    if (this.stumbleTimer > 0) {
      this.stumbleTimer = Math.max(0, this.stumbleTimer - dt);
    }

    if (this.biome.primaryId !== this.lastBiomeId) {
      this.lastBiomeId = this.biome.primaryId;
      this.callbacks.onBiomeChange?.(this.biome.primaryId);
    }

    if (this.ignoreRailTimer > 0) {
      this.ignoreRailTimer = Math.max(0, this.ignoreRailTimer - dt);
      if (this.ignoreRailTimer === 0) this.ignoreRailId = -1;
    }

    if (this.magnetTimer > 0) {
      this.magnetTimer = Math.max(0, this.magnetTimer - dt);
    }

    // Drain Nitro smoothly while active
    if (this.nitroActive) {
      this.nitroTimer -= dt;
      this.nitroEnergy = Math.max(0, this.nitroEnergy - dt * 39);
      if (this.nitroTimer <= 0 || this.nitroEnergy <= 0) {
        this.nitroActive = false;
        this.nitroTimer = 0;
      }
    }

    // 0A. Wipeout / Bail tumble physics
    if (this.isBailing) {
      this.bailElapsed += dt;
      if (this.airHeight > 0) {
        this.airVelY -= 18.0 * dt;
        this.airHeight = Math.max(0, this.airHeight + this.airVelY * dt);
      }
      this.speed = Math.max(0, this.speed - 9.2 * dt);
      const forwardStep = Math.cos(this.headingOffset) * this.speed * dt;
      const arcRate = Math.hypot(
        this.trackSample.tangent.x,
        this.trackSample.tangent.y,
        this.trackSample.tangent.z
      );
      this.s += forwardStep / Math.max(0.5, arcRate);

      this.bailBoardVel.y -= 15.5 * dt;
      this.bailBoardOffset.addScaledVector(this.bailBoardVel, dt);
      if (this.bailBoardOffset.y < 0.04) {
        this.bailBoardOffset.y = 0.04;
        this.bailBoardVel.y = this.bailBoardVel.y < -0.5 ? -this.bailBoardVel.y * 0.42 : 0;
        this.bailBoardVel.x *= 1 - dt * 3.2;
        this.bailBoardVel.z *= 1 - dt * 3.2;
      }
      const spinDecay = Math.max(0.15, 1 - this.bailElapsed / this.bailDuration);
      this.bailBoardRot.x += dt * 7.5 * spinDecay;
      this.bailBoardRot.y += dt * 9.2 * this.bailDir * spinDecay;
      this.bailBoardRot.z += dt * 11.0 * spinDecay;

      this.lean *= 1 - dt * 6;
      this.carveIntensity = 0;
      this.syncWorldPose();

      if (this.bailElapsed >= this.bailDuration) {
        this.recoverFromBail();
      }
      return;
    }

    // 0B. Full-stop idle state
    if (this.isStopped) {
      if (input.push || Math.abs(input.steer) > 0.3) {
        this.resumeFromStop();
      } else {
        this.speed = 0;
        this.lean *= 1 - dt * 8;
        this.carveIntensity = 0;
        this.syncWorldPose();
        return;
      }
    }

    // === 0C. 50-50 / BOARDSLIDE GRIND RAIL STATE ===
    if (this.isGrinding && this.activeRail) {
      this.grindTime += dt;
      this.isSliding = false;
      this.slideBlend = Math.max(0, this.slideBlend - dt * 8);
      this.isWallCarving = false;
      this.wallRoll += (0 - this.wallRoll) * Math.min(1, dt * 10);
      this.onSand = false;
      this.onIce = false;

      // Subtle sway balance for expressive arms on rail
      this.grindBalance =
        Math.sin(this.grindTime * 5.2) * 0.35 + input.steer * 0.55;
      this.lean += (input.steer * 0.45 - this.lean) * Math.min(1, dt * 10);

      // Rail speed stays lively & exciting (+ Nitro turbo works on rails too!)
      const targetRailSpeed = this.nitroActive ? 27.5 : Math.max(14.5, this.speed);
      this.speed += (targetRailSpeed - this.speed) * Math.min(1, dt * 2.5);
      this.speed = THREE.MathUtils.clamp(this.speed, 13.5, 28.5);
      this.addNitro(dt * 14); // Grinding supercharges Nitro energy!

      const arcRate = Math.hypot(
        this.trackSample.tangent.x,
        this.trackSample.tangent.y,
        this.trackSample.tangent.z
      );
      this.s += (this.speed * dt) / Math.max(0.5, arcRate);
      this.checkLapProgress();

      const wrappedS = wrapTrackS(this.s);
      if (
        wrappedS >= this.activeRail.sStart + this.activeRail.length ||
        wrappedS < this.activeRail.sStart - 2.0
      ) {
        this.popOffRail(Math.max(5.4, this.speed * 0.31));
      } else {
        const pt = evaluateRailPoint(this.activeRail, wrappedS);
        this.lateral = pt.lateral;
        this.airHeight = pt.height;
        const railHeading = Math.atan2(
          this.activeRail.lateralEnd - this.activeRail.lateralStart,
          this.activeRail.length
        );
        this.headingOffset += (railHeading - this.headingOffset) * Math.min(1, dt * 16);
        this.rampPitch += (Math.atan(pt.slopeDyDs) - this.rampPitch) * Math.min(1, dt * 16);

        this.checkCollections();
      }

      this.carveIntensity = 0.85;
      this.deckFlex = THREE.MathUtils.lerp(this.deckFlex, 0.25, Math.min(1, dt * 10));
      this.syncWorldPose();
      return;
    }

    // 1. Sample Terrain Interactions (Sand, Ice, Turbo Pads, Boulders, Powerups)
    const interact = sampleTrackInteractionsAt(
      this.s,
      this.lateral,
      this.airHeight,
      this.smashedBoulderIds,
      this.collectedPowerupIds
    );
    this.onSand = interact.onSand || this.externalSandTimer > 0;
    this.onIce = interact.onIce;

    // Powerup orb pickup
    if (interact.pickupPowerup) {
      const pu = interact.pickupPowerup;
      this.collectedPowerupIds.add(pu.id);
      if (pu.kind === 'shield') this.hasShield = true;
      else if (pu.kind === 'magnet') this.magnetTimer = 8.5;
      else if (pu.kind === 'nitro_can') this.nitroEnergy = 100;
      this.callbacks.onPowerupCollect?.(pu.kind);
    }

    // Turbo boost pad surge
    if (interact.turboPad && interact.turboPad.id !== this.lastTurboPadId) {
      this.lastTurboPadId = interact.turboPad.id;
      this.speed = Math.min(28.5, this.speed + 5.8);
      this.addNitro(24);
      this.deckFlexVel += 3.2;
      this.callbacks.onTurboPad?.();
    }

    // Boulder collision check (Nitro or Shield -> SMASH! Normal -> WIPEOUT!)
    if (interact.hitBoulder) {
      const bz = interact.hitBoulder;
      trackToWorld(bz.s, bz.lateral, 0.55, this.boulderPos);
      if (this.nitroActive) {
        this.smashedBoulderIds.add(bz.id);
        this.callbacks.onBoulderSmash?.(this.boulderPos.clone(), false);
      } else if (this.hasShield) {
        this.hasShield = false;
        this.smashedBoulderIds.add(bz.id);
        this.callbacks.onBoulderSmash?.(this.boulderPos.clone(), true);
      } else {
        const dir = this.lateral >= bz.lateral ? 1 : -1;
        this.triggerBail('猛撞峡谷乱石扑街', dir);
        return;
      }
    }

    // Effective lateral grip (snow biome & ice sheets -> slippery glossy alpine drift!)
    const effectiveGrip = this.onIce
      ? Math.min(this.biome.grip, 0.42)
      : this.biome.grip;

    // 2. Coleman Slide (Shift + Steering while grounded)
    const wantSlide = input.slide && !this.isRampAir && !isTrickActive && this.speed > 7.2;
    if (wantSlide) {
      if (!this.isSliding) {
        this.isSliding = true;
        this.slideDir =
          Math.abs(input.steer) > 0.12 ? Math.sign(input.steer) : Math.sign(this.lean || 1);
        this.slideTime = 0;
        this.callbacks.onSlideStart?.();
      }
      this.slideTime += dt;
      this.addNitro(dt * 11);
      if (Math.abs(input.steer) > 0.25) {
        this.slideDir = Math.sign(input.steer);
      }
      this.slideBlend = Math.min(1, this.slideBlend + dt * 6.5);
    } else {
      this.isSliding = false;
      this.slideBlend = Math.max(0, this.slideBlend - dt * 5.8);
    }
    const targetSlideAngle = this.slideBlend * this.slideDir * (this.onIce ? 1.18 : 1.06);
    this.slideAngle += (targetSlideAngle - this.slideAngle) * Math.min(1, dt * 12);

    // 3. Carve lean spring-damper
    const steerEffective = this.isSliding ? this.slideDir * 0.95 : input.steer;
    const targetLean = THREE.MathUtils.clamp(steerEffective + trickLeanBias * 0.42, -1, 1);
    const leanStiffness = this.isRampAir ? 14.0 : 28.0 * (0.65 + effectiveGrip * 0.35);
    const leanDamping = this.isRampAir ? 6.0 : 9.2 * (0.65 + effectiveGrip * 0.35);
    const leanAcc = (targetLean - this.lean) * leanStiffness - this.leanVel * leanDamping;
    this.leanVel += leanAcc * dt;
    this.lean = THREE.MathUtils.clamp(this.lean + this.leanVel * dt, -1.15, 1.15);

    // 4. Authentic Longboard Pumping
    this.pumpCooldown = Math.max(0, this.pumpCooldown - dt);
    const absSteer = Math.abs(input.steer);
    if (absSteer > 0.35 && !input.brake && !this.isSliding && !this.isRampAir) {
      const sign = Math.sign(input.steer);
      if (
        this.lastCarveSign !== 0 &&
        sign !== this.lastCarveSign &&
        this.carveHoldTime > 0.22 &&
        this.pumpCooldown <= 0
      ) {
        const boost = Math.min(1.0, this.carveHoldTime * 1.15);
        // Uphill pumping gets an extra tactile boost + Pintail Surf board bonus!
        const uphillBonus = this.trackSample.grade > 0.01 ? 1.38 : 1.0;
        this.speed = Math.min(
          25.5 * this.boardSpeedMult,
          this.speed + 1.65 * boost * this.boardPumpMult * uphillBonus
        );
        this.pumpCharge = Math.min(1.0, this.pumpCharge + 0.36 * boost);
        this.addNitro(7.5 * boost);
        this.deckFlexVel += 3.2 * boost;
        this.pumpCooldown = 0.3;
        this.carveHoldTime = 0;
        this.callbacks.onPumpBoost?.(boost);
      } else {
        this.carveHoldTime += dt;
      }
      this.lastCarveSign = sign;
    } else {
      this.carveHoldTime = Math.max(0, this.carveHoldTime - dt * 1.5);
    }
    this.pumpCharge = Math.max(0, this.pumpCharge - dt * 0.16);

    // 5. Pushing & Footbraking (pushing shines on real uphill climbs!)
    const canPush =
      input.push &&
      !input.brake &&
      !this.isSliding &&
      !this.isRampAir &&
      !isTrickActive &&
      this.speed < 22.8 * this.boardSpeedMult;
    if (canPush) {
      const prevPhase = this.pushPhase;
      this.isPushing = true;
      this.pushPhase = (this.pushPhase + dt * 1.75) % 1.0;
      if (prevPhase < 0.38 && this.pushPhase >= 0.38) {
        const climbKick = this.trackSample.grade > 0.01 ? 2.8 : 2.2;
        this.speed = Math.min(24.5 * this.boardSpeedMult, this.speed + climbKick);
        this.deckFlexVel += 2.6;
        this.callbacks.onPushKick?.();
      }
      this.speed += (this.trackSample.grade > 0.01 ? 2.6 : 1.7) * dt;
    } else {
      this.isPushing = false;
      this.pushPhase = THREE.MathUtils.lerp(this.pushPhase, 0, Math.min(1, dt * 8));
    }

    this.isBraking = input.brake && !isTrickActive && !this.isSliding && !this.isRampAir;

    // 6. V4.0 Real Uphill & Downhill Gravity + Board Shape Stat Dynamics!
    const grade = this.trackSample.grade; // + uphill, - downhill
    const slopeAccel = this.isRampAir
      ? 0.12
      : grade < 0
      ? 9.81 * -grade * 1.24 * this.biome.slopeMult
      : -9.81 * grade * (this.nitroActive ? 0.25 : 0.72); // real climb resistance!
    const nitroAccel = this.nitroActive ? 15.2 * this.boardSpeedMult : 0;
    const sandDrag = this.onSand && !this.nitroActive ? 5.2 : 0;
    const wallAccel = this.isWallCarving ? 2.0 : 0;
    const rollingDrag = this.isRampAir
      ? 0.02
      : (0.088 + Math.abs(this.lean) * 0.038) * this.biome.dragMult * (this.onIce ? 0.55 : 1.0);
    const airDrag =
      (0.002 / Math.max(0.9, this.boardSpeedMult)) *
      this.speed *
      this.speed *
      (this.nitroActive ? 0.42 : 1.0);
    const slideDecel = this.isSliding
      ? this.onIce || this.biome.primaryId === 'snow'
        ? 1.85
        : 4.5
      : 0;
    const brakeDecel = this.isBraking ? 9.8 : 0;

    this.speed +=
      (slopeAccel +
        nitroAccel +
        wallAccel -
        rollingDrag -
        airDrag -
        sandDrag -
        brakeDecel -
        slideDecel) *
      dt;

    const baseMax = this.nitroActive
      ? 29.0
      : this.biome.primaryId === 'canyon' || this.biome.primaryId === 'snow'
      ? 25.8
      : 23.8;
    const maxSpeed = baseMax * this.boardSpeedMult;
    const minCruise = this.isBraking
      ? 0.0
      : this.onSand && !this.nitroActive
      ? 5.6
      : grade > 0.025 && !this.nitroActive
      ? 6.4 // steeper climbs demand Pumping (A/D), Pushing (W), Turbo Pads or Nitro (E)!
      : this.isSliding
      ? 6.5
      : 8.8;
    this.speed = THREE.MathUtils.clamp(
      this.speed * (1 - (1 - trickSpeedDamp) * dt * 0.2),
      minCruise,
      maxSpeed
    );

    if (this.isBraking && this.speed < 0.75) {
      this.speed = 0;
      this.isStopped = true;
      this.isBraking = false;
      this.callbacks.onStopChange?.(true);
      this.syncWorldPose();
      return;
    }

    // 7. Steering & Heading Offset (with ice drift inertia!)
    const turnScale = this.isRampAir
      ? 0.24
      : this.isSliding
      ? 0.72
      : this.onIce
      ? 0.85
      : 1.0;
    const turnRate = this.lean * (1.3 + Math.min(this.speed, 18) * 0.026) * turnScale;
    const autoAlign = -this.headingOffset * (absSteer < 0.1 ? 2.4 * effectiveGrip : 0.85 * effectiveGrip);
    const roadCurveComp = -this.trackSample.curvature * this.speed * 0.52;

    this.headingOffset += (turnRate + autoAlign + roadCurveComp) * dt;
    this.headingOffset = THREE.MathUtils.clamp(this.headingOffset, -0.74, 0.74);

    const forwardStep = Math.cos(this.headingOffset) * this.speed * dt;
    const lateralStep = Math.sin(this.headingOffset) * this.speed * dt;

    const arcRate = Math.hypot(
      this.trackSample.tangent.x,
      this.trackSample.tangent.y,
      this.trackSample.tangent.z
    );
    this.s += forwardStep / Math.max(0.5, arcRate);
    this.lateral += lateralStep;
    this.checkLapProgress();

    // Check Banked Wall on left edge BEFORE clamping left guardrail!
    const wallHit = !this.isRampAir ? sampleBankedWallAt(this.s, this.lateral) : null;
    const leftLimit = wallHit ? -5.52 : -SAFE_LATERAL_LIMIT;

    if (this.lateral > SAFE_LATERAL_LIMIT) {
      const over = this.lateral - SAFE_LATERAL_LIMIT;
      this.lateral = SAFE_LATERAL_LIMIT;
      if (this.speed > 15.2 && this.headingOffset > 0.38 && !this.isRampAir && !this.nitroActive) {
        if (this.hasShield) {
          this.hasShield = false;
          this.headingOffset = -0.22;
          this.callbacks.onGuardrailTouch?.();
        } else {
          this.headingOffset = -0.15;
          this.triggerBail('高速猛撞海岸护栏', -1);
          return;
        }
      }
      if (this.headingOffset > 0.04) {
        this.headingOffset = -Math.min(0.22, this.headingOffset * 0.45);
        if (over > 0.02) this.callbacks.onGuardrailTouch?.();
      }
    } else if (this.lateral < leftLimit) {
      const over = leftLimit - this.lateral;
      this.lateral = leftLimit;
      if (!wallHit && this.speed > 15.2 && this.headingOffset < -0.38 && !this.isRampAir && !this.nitroActive) {
        if (this.hasShield) {
          this.hasShield = false;
          this.headingOffset = 0.22;
          this.callbacks.onGuardrailTouch?.();
        } else {
          this.headingOffset = 0.15;
          this.triggerBail('高速刮蹭岩壁护沿', 1);
          return;
        }
      }
      if (this.headingOffset < -0.04) {
        this.headingOffset = Math.min(0.22, -this.headingOffset * 0.45);
        if (over > 0.02) this.callbacks.onGuardrailTouch?.();
      }
    }

    // 8. Check 50-50 Grind Rail Magnetic Lock-On!
    const railSnap = findRailSnapCandidate(
      this.s,
      this.lateral,
      this.airHeight,
      this.airVelY,
      this.ignoreRailId
    );
    if (railSnap) {
      this.isGrinding = true;
      this.activeRail = railSnap.rail;
      this.grindTime = 0;
      this.grindStyle = Math.abs(input.steer) > 0.55 ? 'boardslide' : '50_50';
      this.isRampAir = false;
      this.onRampId = -1;
      this.airVelY = 0;
      this.bulletTimeActive = false;
      this.lateral = railSnap.lateral;
      this.airHeight = railSnap.height;
      this.rampPitch = Math.atan(railSnap.slopeDyDs);
      this.callbacks.onGrindStart?.(this.grindStyle);
      this.syncWorldPose();
      return;
    }

    // 9. 3D Coastal & Mega Launch Ramps + Banked Wallrides + Parabolic Big Air!
    const rampHit = sampleRampAt(this.s, this.lateral);
    if (!this.isRampAir) {
      if (rampHit) {
        this.onRampId = rampHit.ramp.id;
        this.onRampIsMega = rampHit.ramp.kind === 'mega';
        this.airHeight = rampHit.height;
        this.lastRampSlope = rampHit.slopeDyDs;
        const targetPitch = Math.atan(rampHit.slopeDyDs);
        this.rampPitch += (targetPitch - this.rampPitch) * Math.min(1, dt * 16);
        this.isWallCarving = false;
        this.wallRoll += (0 - this.wallRoll) * Math.min(1, dt * 10);
      } else if (this.onRampId !== -1) {
        // Launched cleanly off ramp lip!
        const isMega = this.onRampIsMega;
        this.onRampId = -1;
        this.onRampIsMega = false;
        this.isRampAir = true;
        const baseLaunch = isMega ? 10.6 : 7.1;
        const nitroBonus = this.nitroActive ? 1.24 : 1.0;
        this.airVelY = Math.max(
          baseLaunch,
          this.speed * Math.max(0.4, this.lastRampSlope) * (isMega ? 1.28 : 1.18) * nitroBonus
        );
        this.speed = Math.min(28.5, this.speed + (isMega ? 2.6 : 1.8));
        this.addNitro(isMega ? 16 : 10);
        this.callbacks.onRampLaunch?.(this.airVelY, isMega);
      } else if (wallHit && wallHit.wallFrac > 0.14) {
        this.isWallCarving = true;
        this.airHeight = wallHit.height;
        this.wallRoll += (wallHit.rollAngle - this.wallRoll) * Math.min(1, dt * 14);
        this.rampPitch += (0 - this.rampPitch) * Math.min(1, dt * 12);
        this.addNitro(dt * 9);
        if (!this.wasWallCarving) {
          this.callbacks.onWallCarveStart?.();
        }
      } else {
        this.isWallCarving = false;
        this.airHeight = 0;
        this.wallRoll += (0 - this.wallRoll) * Math.min(1, dt * 10);
        this.rampPitch += (0 - this.rampPitch) * Math.min(1, dt * 12);
      }
      this.wasWallCarving = this.isWallCarving;
    } else {
      // Airborne parabola
      const gravity = 15.6;
      this.airVelY -= gravity * dt;
      this.airHeight += this.airVelY * dt;
      this.rampPitch +=
        (THREE.MathUtils.clamp(this.airVelY * 0.045, -0.22, 0.36) - this.rampPitch) *
        Math.min(1, dt * 8);
      this.wallRoll += (0 - this.wallRoll) * Math.min(1, dt * 10);
      this.isWallCarving = false;
      this.wasWallCarving = false;

      const groundFloor = rampHit ? rampHit.height : 0;
      if (this.airHeight <= groundFloor && this.airVelY < 0) {
        const impact = Math.abs(this.airVelY);
        this.airHeight = groundFloor;
        this.airVelY = 0;
        this.isRampAir = false;
        this.bulletTimeActive = false;
        this.bulletTimeTimer = 0;
        this.deckFlexVel += Math.min(8.5, impact * 0.65);
        this.callbacks.onRampLand?.(impact);
      }
    }

    // 10. Check Glowing Sakura Petal Lines (with Petal Magnet range boost!)
    this.checkCollections();

    // 11. Bamboo Deck Flex spring-damper
    const targetFlex = this.isRampAir
      ? -0.05
      : Math.abs(this.lean) * 0.35 + (this.isPushing ? 0.25 : 0) + this.slideBlend * 0.42;
    const flexAcc = (targetFlex - this.deckFlex) * 145.0 - this.deckFlexVel * 14.0;
    this.deckFlexVel += flexAcc * dt;
    this.deckFlex = THREE.MathUtils.clamp(this.deckFlex + this.deckFlexVel * dt, -0.15, 1.0);

    if (!this.isRampAir) {
      this.wheelSpin += (this.speed / 0.036) * (this.isSliding ? 0.35 : 1.0) * dt;
    }
    this.truckSteer = this.lean * 0.28;
    this.carveIntensity = THREE.MathUtils.clamp(
      Math.abs(this.lean) * (this.speed / 14.0) +
        this.slideBlend * 0.75 +
        (this.nitroActive ? 0.65 : 0) +
        (this.isWallCarving ? 0.5 : 0),
      0,
      1
    );

    this.syncWorldPose();
  }

  private checkLapProgress(): void {
    if (!isCircuitMode()) return;
    const lapLen = getActiveLapLength();
    const newLap = Math.floor(this.s / lapLen) + 1;
    if (newLap > this.currentLap) {
      const completed = this.currentLap;
      this.currentLap = newLap;
      // Refresh circuit obstacles, powerups, and petal ribbons for the fresh lap!
      this.smashedBoulderIds.clear();
      this.collectedPowerupIds.clear();
      this.collectedOrbIds.clear();
      this.lineCounts.clear();
      this.lastTurboPadId = -1;
      this.callbacks.onLapComplete?.(completed);
    }
  }

  private checkCollections(): void {
    const magnetOn = this.magnetTimer > 0;
    const dsLim = magnetOn ? 9.5 : 1.9;
    const dlLim = magnetOn ? 7.8 : 1.5;
    const dhLim = magnetOn ? 6.2 : 1.9;

    const sRef = wrapTrackS(this.s);
    const lineIdx = Math.floor((sRef - 35) / 92);
    for (let li = Math.max(0, lineIdx); li <= lineIdx + 1; li++) {
      const orbs = getPetalLineForSegment(li);
      for (const orb of orbs) {
        if (this.collectedOrbIds.has(orb.id)) continue;
        const ds = Math.abs(sRef - orb.s);
        const dl = Math.abs(this.lateral - orb.lateral);
        const dh = Math.abs(this.airHeight + 0.85 - orb.heightOffset);
        if (ds < dsLim && dl < dlLim && dh < dhLim) {
          this.collectedOrbIds.add(orb.id);
          this.petalsCollectedTotal++;
          this.addNitro(6.5);
          const prevCount = this.lineCounts.get(orb.lineId) ?? 0;
          const nextCount = prevCount + 1;
          this.lineCounts.set(orb.lineId, nextCount);
          const lineDone = nextCount >= orb.lineSize;
          if (lineDone) {
            this.speed = Math.min(29.0 * this.boardSpeedMult, this.speed + 2.0);
            this.addNitro(16);
          }
          this.callbacks.onPetalCollect?.(orb, lineDone);
        }
      }
    }
  }

  public syncWorldPose(): void {
    sampleTrack(this.s, this.trackSample);

    this.worldPos
      .copy(this.trackSample.position)
      .addScaledVector(this.trackSample.right, this.lateral)
      .addScaledVector(this.trackSample.normal, this.airHeight);

    this.worldUp.copy(this.trackSample.normal);
    this.worldForward
      .copy(this.trackSample.tangent)
      .applyAxisAngle(this.worldUp, -this.headingOffset)
      .normalize();
    this.worldRight.crossVectors(this.worldForward, this.worldUp).normalize();

    this.tmpVec.copy(this.worldForward).negate();
    this.rotMat.makeBasis(this.worldRight, this.worldUp, this.tmpVec);
    this.worldQuat.setFromRotationMatrix(this.rotMat);
  }
}
