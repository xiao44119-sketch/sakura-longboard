import * as THREE from 'three';
import type { InputState } from '../types';
import { SAFE_LATERAL_LIMIT, sampleTrack, type TrackSample } from './TrackSpline';
import { getPetalLineForSegment, sampleRampAt, type PetalOrb } from './TrackFeatures';

export interface SimCallbacks {
  onPumpBoost?: (strength: number) => void;
  onPushKick?: () => void;
  onGuardrailTouch?: () => void;
  onRampLaunch?: (launchVelY: number) => void;
  onRampLand?: (impactSpeed: number) => void;
  onSlideStart?: () => void;
  onBail?: (reason: string) => void;
  onBailRecover?: () => void;
  onStopChange?: (stopped: boolean) => void;
  onPetalCollect?: (orb: PetalOrb, lineCompleted: boolean) => void;
}

/**
 * Pure TypeScript V2 Kinematic Longboard Physics Engine:
 * - Downhill Carving & S-curve Pumping acceleration
 * - 48" Bamboo Deck Flex spring-damper
 * - Coleman Glove-Down Drift Slide (Shift + A/D -> 62deg sideways slide + sparks + smooth speed check!)
 * - 3D Coastal Ramp Launch & Parabolic Big Air
 * - S-Curve Sakura Petal Ribbon Collection
 */
export class LongboardSim {
  public s = 0;
  public lateral = 0.6;
  public speed = 11.8; // m/s
  public headingOffset = 0;

  // Carving & Deck Flex
  public lean = 0;
  public leanVel = 0;
  public deckFlex = 0;
  public deckFlexVel = 0;
  public wheelSpin = 0;
  public truckSteer = 0;

  // Coleman Glove-Down Drift Slide state
  public isSliding = false;
  public slideBlend = 0; // 0..1 smooth entry/exit
  public slideAngle = 0; // visual board yaw kickout up to ~62deg (1.08 rad)
  public slideDir = 1; // +1 right slide, -1 left slide
  public slideTime = 0;

  // 3D Coastal Ramp & Big Air state
  public airHeight = 0; // vertical offset above road surface
  public airVelY = 0;
  public isRampAir = false;
  public rampPitch = 0; // board pitch angle while climbing kicker ramp
  private onRampId = -1;
  private lastRampSlope = 0;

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

  // Wipeout / Bail physics state (board separates & tumbles on asphalt while skater rolls!)
  public isBailing = false;
  public bailElapsed = 0;
  public readonly bailDuration = 1.65;
  public bailDir = 1;
  public readonly bailBoardOffset = new THREE.Vector3();
  public readonly bailBoardVel = new THREE.Vector3();
  public readonly bailBoardRot = new THREE.Vector3();

  // Collected sakura petal orbs (by orb.id)
  public readonly collectedOrbIds = new Set<number>();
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
  private readonly callbacks: SimCallbacks;

  constructor(callbacks: SimCallbacks = {}) {
    this.callbacks = callbacks;
    this.syncWorldPose();
  }

  public reset(): void {
    this.s = 0;
    this.lateral = 0.6;
    this.speed = 11.8;
    this.headingOffset = 0;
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
    this.lastRampSlope = 0;
    this.collectedOrbIds.clear();
    this.lineCounts.clear();
    this.petalsCollectedTotal = 0;
    this.syncWorldPose();
  }

  public triggerFlexImpulse(amount: number): void {
    this.deckFlexVel += amount;
  }

  /**
   * Triggers a stylized Wipeout / Bail: rider tumbles on asphalt while 48" board launches & clatters ahead!
   */
  public triggerBail(reason = '重心失衡扑街', dir = 1): void {
    if (this.isBailing) return;
    this.isBailing = true;
    this.bailElapsed = 0;
    this.bailDir = dir >= 0 ? 1 : -1;
    this.isSliding = false;
    this.slideBlend = 0;
    this.isRampAir = false;
    this.airHeight = Math.max(0, this.airHeight);
    this.airVelY = 0;
    this.isStopped = false;

    // Launch decoupled board spinning forward-outward from rider
    this.bailBoardOffset.set(0, 0.14, 0);
    this.bailBoardVel.set(this.bailDir * (1.8 + Math.random() * 1.4), 3.4, -4.2 - Math.random() * 2.2);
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
    this.speed = Math.max(this.speed, 9.8);
    this.lateral = THREE.MathUtils.clamp(this.lateral, -SAFE_LATERAL_LIMIT + 0.8, SAFE_LATERAL_LIMIT - 0.8);
    this.callbacks.onBailRecover?.();
  }

  public resumeFromStop(): void {
    if (!this.isStopped) return;
    this.isStopped = false;
    this.speed = Math.max(this.speed, 9.2);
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

    // 0A. Wipeout / Bail tumble physics (rider slides & rolls down asphalt, board bounces free!)
    if (this.isBailing) {
      this.bailElapsed += dt;
      // Drop rider smoothly to ground if bailing from low air
      if (this.airHeight > 0) {
        this.airVelY -= 18.0 * dt;
        this.airHeight = Math.max(0, this.airHeight + this.airVelY * dt);
      }
      // Asphalt tumbling friction
      this.speed = Math.max(0, this.speed - 9.2 * dt);
      const forwardStep = Math.cos(this.headingOffset) * this.speed * dt;
      const arcRate = Math.hypot(
        this.trackSample.tangent.x,
        this.trackSample.tangent.y,
        this.trackSample.tangent.z
      );
      this.s += forwardStep / Math.max(0.5, arcRate);

      // Decoupled tumbling longboard bounce physics in rider-local space
      this.bailBoardVel.y -= 15.5 * dt;
      this.bailBoardOffset.addScaledVector(this.bailBoardVel, dt);
      if (this.bailBoardOffset.y < 0.04) {
        this.bailBoardOffset.y = 0.04;
        if (this.bailBoardVel.y < -0.5) {
          this.bailBoardVel.y = -this.bailBoardVel.y * 0.42;
        } else {
          this.bailBoardVel.y = 0;
        }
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

    // 0B. Full-stop idle state (braked cleanly to 0 km/h -> resumes smoothly on W/Push/Steer!)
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

    // 1. Coleman Slide (Shift + Steering while grounded & moving fast enough)
    const wantSlide = input.slide && !this.isRampAir && !isTrickActive && this.speed > 7.5;
    if (wantSlide) {
      if (!this.isSliding) {
        this.isSliding = true;
        this.slideDir = Math.abs(input.steer) > 0.12 ? Math.sign(input.steer) : Math.sign(this.lean || 1);
        this.slideTime = 0;
        this.callbacks.onSlideStart?.();
      }
      this.slideTime += dt;
      if (Math.abs(input.steer) > 0.25) {
        this.slideDir = Math.sign(input.steer);
      }
      this.slideBlend = Math.min(1, this.slideBlend + dt * 6.5);
    } else {
      this.isSliding = false;
      this.slideBlend = Math.max(0, this.slideBlend - dt * 5.8);
    }
    const targetSlideAngle = this.slideBlend * this.slideDir * 1.06; // ~61deg stylish urethane slide!
    this.slideAngle += (targetSlideAngle - this.slideAngle) * Math.min(1, dt * 12);

    // 2. Carve lean spring-damper
    const steerEffective = this.isSliding ? this.slideDir * 0.95 : input.steer;
    const targetLean = THREE.MathUtils.clamp(steerEffective + trickLeanBias * 0.42, -1, 1);
    const leanStiffness = this.isRampAir ? 14.0 : 28.0;
    const leanDamping = this.isRampAir ? 6.0 : 9.2;
    const leanAcc = (targetLean - this.lean) * leanStiffness - this.leanVel * leanDamping;
    this.leanVel += leanAcc * dt;
    this.lean = THREE.MathUtils.clamp(this.lean + this.leanVel * dt, -1.15, 1.15);

    // 3. Authentic Longboard Pumping (alternating smooth S-carves generate forward thrust!)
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
        this.speed = Math.min(21.5, this.speed + 1.45 * boost);
        this.pumpCharge = Math.min(1.0, this.pumpCharge + 0.36 * boost);
        this.deckFlexVel += 3.2 * boost;
        this.pumpCooldown = 0.32;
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

    // 4. Pushing & Footbraking
    const canPush =
      input.push && !input.brake && !this.isSliding && !this.isRampAir && !isTrickActive && this.speed < 20.5;
    if (canPush) {
      const prevPhase = this.pushPhase;
      this.isPushing = true;
      this.pushPhase = (this.pushPhase + dt * 1.65) % 1.0;
      if (prevPhase < 0.38 && this.pushPhase >= 0.38) {
        this.speed = Math.min(21.5, this.speed + 2.1);
        this.deckFlexVel += 2.6;
        this.callbacks.onPushKick?.();
      }
      this.speed += 1.45 * dt;
    } else {
      this.isPushing = false;
      this.pushPhase = THREE.MathUtils.lerp(this.pushPhase, 0, Math.min(1, dt * 8));
    }

    this.isBraking = input.brake && !isTrickActive && !this.isSliding && !this.isRampAir;

    // 5. Longitudinal downhill velocity dynamics
    const downhillAccel = this.isRampAir ? 0.1 : 9.81 * Math.max(0, -this.trackSample.grade) * 1.18;
    const rollingDrag = this.isRampAir ? 0.02 : 0.095 + Math.abs(this.lean) * 0.042;
    const airDrag = 0.0022 * this.speed * this.speed;
    const slideDecel = this.isSliding ? 4.8 : 0; // smooth controlled Coleman speed check!
    const brakeDecel = this.isBraking ? 9.5 : 0;

    this.speed += (downhillAccel - rollingDrag - airDrag - brakeDecel - slideDecel) * dt;
    const minCruise = this.isBraking ? 0.0 : this.isSliding ? 6.5 : 8.5;
    this.speed = THREE.MathUtils.clamp(
      this.speed * (1 - (1 - trickSpeedDamp) * dt * 0.2),
      minCruise,
      23.5
    );

    // Braking smoothly down to near-zero enters Full Stop & automatically wakes the Trick/Pause Panel!
    if (this.isBraking && this.speed < 0.75) {
      this.speed = 0;
      this.isStopped = true;
      this.isBraking = false;
      this.callbacks.onStopChange?.(true);
      this.syncWorldPose();
      return;
    }

    // 6. Steering & Heading Offset
    const turnScale = this.isRampAir ? 0.22 : this.isSliding ? 0.72 : 1.0;
    const turnRate = this.lean * (1.28 + Math.min(this.speed, 16) * 0.025) * turnScale;
    const autoAlign = -this.headingOffset * (absSteer < 0.1 ? 2.4 : 0.85);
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

    // Guardrail / Cliff edge contact: soft carve cushion at normal speed, WIPEOUT slam at high speed + steep angle!
    if (this.lateral > SAFE_LATERAL_LIMIT) {
      const over = this.lateral - SAFE_LATERAL_LIMIT;
      this.lateral = SAFE_LATERAL_LIMIT;
      if (this.speed > 14.4 && this.headingOffset > 0.36 && !this.isRampAir) {
        this.headingOffset = -0.15;
        this.triggerBail('高速猛撞海岸护栏', -1);
        return;
      }
      if (this.headingOffset > 0.04) {
        this.headingOffset = -Math.min(0.22, this.headingOffset * 0.45);
        if (over > 0.02) this.callbacks.onGuardrailTouch?.();
      }
    } else if (this.lateral < -SAFE_LATERAL_LIMIT) {
      const over = -SAFE_LATERAL_LIMIT - this.lateral;
      this.lateral = -SAFE_LATERAL_LIMIT;
      if (this.speed > 14.4 && this.headingOffset < -0.36 && !this.isRampAir) {
        this.headingOffset = 0.15;
        this.triggerBail('高速刮蹭樱花崖沿', 1);
        return;
      }
      if (this.headingOffset < -0.04) {
        this.headingOffset = Math.min(0.22, -this.headingOffset * 0.45);
        if (over > 0.02) this.callbacks.onGuardrailTouch?.();
      }
    }

    // 7. 3D Coastal Launch Ramps & Parabolic Big Air!
    const rampHit = sampleRampAt(this.s, this.lateral);
    if (!this.isRampAir) {
      if (rampHit) {
        this.onRampId = rampHit.ramp.id;
        this.airHeight = rampHit.height;
        this.lastRampSlope = rampHit.slopeDyDs;
        const targetPitch = Math.atan(rampHit.slopeDyDs);
        this.rampPitch += (targetPitch - this.rampPitch) * Math.min(1, dt * 16);
      } else if (this.onRampId !== -1) {
        // Just cleared the lip of the coastal ramp -> LAUNCH INTO BIG AIR!
        this.onRampId = -1;
        this.isRampAir = true;
        this.airVelY = Math.max(6.8, this.speed * Math.max(0.38, this.lastRampSlope) * 1.18);
        this.speed = Math.min(23.5, this.speed + 1.8);
        this.callbacks.onRampLaunch?.(this.airVelY);
      } else {
        this.airHeight = 0;
        this.rampPitch += (0 - this.rampPitch) * Math.min(1, dt * 12);
      }
    } else {
      // Airborne parabola with floaty arcade-cinema gravity!
      const gravity = 15.8;
      this.airVelY -= gravity * dt;
      this.airHeight += this.airVelY * dt;
      this.rampPitch += (THREE.MathUtils.clamp(this.airVelY * 0.045, -0.22, 0.35) - this.rampPitch) * Math.min(1, dt * 8);

      const groundFloor = rampHit ? rampHit.height : 0;
      if (this.airHeight <= groundFloor && this.airVelY < 0) {
        const impact = Math.abs(this.airVelY);
        this.airHeight = groundFloor;
        this.airVelY = 0;
        this.isRampAir = false;
        this.deckFlexVel += Math.min(8.0, impact * 0.65);
        this.callbacks.onRampLand?.(impact);
      }
    }

    // 8. Check Glowing Sakura Petal Line Collection!
    const lineIdx = Math.floor((this.s - 35) / 92);
    for (let li = Math.max(0, lineIdx); li <= lineIdx + 1; li++) {
      const orbs = getPetalLineForSegment(li);
      for (const orb of orbs) {
        if (this.collectedOrbIds.has(orb.id)) continue;
        const ds = Math.abs(this.s - orb.s);
        const dl = Math.abs(this.lateral - orb.lateral);
        const dh = Math.abs(this.airHeight + 0.85 - orb.heightOffset);
        if (ds < 1.9 && dl < 1.45 && dh < 1.85) {
          this.collectedOrbIds.add(orb.id);
          this.petalsCollectedTotal++;
          const prevCount = this.lineCounts.get(orb.lineId) ?? 0;
          const nextCount = prevCount + 1;
          this.lineCounts.set(orb.lineId, nextCount);
          const lineDone = nextCount >= orb.lineSize;
          if (lineDone) {
            this.speed = Math.min(23.5, this.speed + 1.8);
          }
          this.callbacks.onPetalCollect?.(orb, lineDone);
        }
      }
    }

    // 9. Bamboo Deck Flex spring-damper
    const targetFlex =
      this.isRampAir
        ? -0.05
        : Math.abs(this.lean) * 0.35 + (this.isPushing ? 0.25 : 0) + this.slideBlend * 0.42;
    const flexAcc = (targetFlex - this.deckFlex) * 145.0 - this.deckFlexVel * 14.0;
    this.deckFlexVel += flexAcc * dt;
    this.deckFlex = THREE.MathUtils.clamp(this.deckFlex + this.deckFlexVel * dt, -0.15, 1.0);

    // Wheel spin & carve telemetry
    if (!this.isRampAir) {
      this.wheelSpin += (this.speed / 0.036) * (this.isSliding ? 0.35 : 1.0) * dt;
    }
    this.truckSteer = this.lean * 0.28;
    this.carveIntensity = THREE.MathUtils.clamp(
      Math.abs(this.lean) * (this.speed / 14.0) + this.slideBlend * 0.75,
      0,
      1
    );

    this.syncWorldPose();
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
