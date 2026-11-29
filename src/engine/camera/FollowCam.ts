import * as THREE from 'three';
import type { CameraMode } from '../types';
import type { LongboardSim } from '../physics/LongboardSim';
import type { FlowPoseState } from '../animation/FlowStateMachine';

/**
 * Cinematic Longboard Filming Camera with 4 modes (V3.0):
 * - chase:   Wide coastal chase camera leaning smoothly with carves + speed FOV
 * - side:    Signature longboard dancing "follow-filmer" 3/4 side angle
 * - low:     Low deck-level skate video fisheye-style angle
 * - extreme: Adrenaline ground-skimming wide-angle FOV (74–85deg) + aggressive bank roll!
 */
export class FollowCam {
  public readonly camera: THREE.PerspectiveCamera;
  public mode: CameraMode = 'chase';

  private readonly currentPos = new THREE.Vector3();
  private readonly currentLook = new THREE.Vector3();
  private readonly targetPos = new THREE.Vector3();
  private readonly targetLook = new THREE.Vector3();
  private initialized = false;
  private currentFov = 62;
  private rollAngle = 0;
  private shakeIntensity = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.1, 1200);
  }

  public triggerShake(amount = 0.35): void {
    this.shakeIntensity = Math.min(0.65, this.shakeIntensity + amount);
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public reset(): void {
    this.initialized = false;
  }

  public update(dt: number, sim: LongboardSim, flow: FlowPoseState): void {
    const pos = sim.worldPos;
    const fwd = sim.worldForward;
    const right = sim.worldRight;
    const up = sim.worldUp;

    let backDist = 4.6;
    let height = 2.05;
    let sideOffset = sim.lean * 0.72;
    let lookAhead = 3.2;
    let lookHeight = 1.08;
    let targetFov = 60 + Math.max(0, sim.speed - 9) * 1.05 + (flow.comboMultiplier > 2 ? 3.0 : 0);

    if (this.mode === 'side') {
      backDist = 2.4;
      height = 1.55;
      sideOffset = -3.4;
      lookAhead = 1.0;
      lookHeight = 0.95;
      targetFov = 54 + Math.max(0, sim.speed - 10) * 0.6;
    } else if (this.mode === 'low') {
      backDist = 2.95;
      height = 0.92;
      sideOffset = -1.15 + sim.lean * 0.45;
      lookAhead = 1.6;
      lookHeight = 0.85;
      targetFov = 70 + Math.max(0, sim.speed - 10) * 0.9;
    } else if (this.mode === 'extreme') {
      // V3.0 Thrilling Extreme Ground-Skimming Speed Camera!
      backDist = 2.75;
      height = 0.82;
      sideOffset = sim.lean * 0.95;
      lookAhead = 4.8;
      lookHeight = 0.96;
      targetFov = 74 + Math.max(0, sim.speed - 10) * 0.95;
    }

    // Dynamic cinematic punch on Tricks, Grinding, Wallride, Nitro Boost, & Bullet-Time!
    if (flow.activeTrick === 'frontflip' || flow.activeTrick === 'backflip') {
      backDist *= 1.12;
      height += 0.25;
      targetFov += 5.5;
    } else if (
      flow.activeTrick === 'tiger_claw' ||
      flow.activeTrick === 'pirouette' ||
      flow.activeTrick === 'finger_flip' ||
      flow.activeTrick === 'bigspin'
    ) {
      backDist *= 0.9;
      targetFov += 4;
    }

    if (sim.isGrinding) {
      height *= 0.86;
      backDist *= 0.92;
      sideOffset += this.mode === 'chase' ? -0.65 : 0;
      targetFov += 4.5;
    }
    if (sim.isWallCarving) {
      height += 0.32;
      sideOffset += 0.85;
      targetFov += 4.0;
    }
    if (sim.nitroActive) {
      backDist *= 0.92;
      targetFov += 8.5;
    }
    if (sim.bulletTimeActive) {
      backDist *= 0.84;
      targetFov -= 5.0;
    }
    if (sim.isBailing) {
      backDist += 0.9;
      height = Math.max(1.3, height * 0.85);
      lookHeight = 0.45;
    }
    if (sim.isSliding) {
      height *= 0.82;
      backDist *= 0.92;
      targetFov += 4.5;
    }
    if (sim.isRampAir) {
      backDist += Math.min(1.6, sim.airHeight * 0.42);
      targetFov += 5.5;
    }

    targetFov = THREE.MathUtils.clamp(targetFov, 48, 88);

    this.targetPos
      .copy(pos)
      .addScaledVector(fwd, -backDist)
      .addScaledVector(up, height)
      .addScaledVector(right, sideOffset);

    this.targetLook
      .copy(pos)
      .addScaledVector(fwd, lookAhead)
      .addScaledVector(up, lookHeight)
      .addScaledVector(right, sim.lean * 0.25);

    if (!this.initialized) {
      this.currentPos.copy(this.targetPos);
      this.currentLook.copy(this.targetLook);
      this.initialized = true;
    } else {
      const posAlpha = 1 - Math.exp(-dt * (this.mode === 'extreme' ? 10.5 : 8.2));
      const lookAlpha = 1 - Math.exp(-dt * 11.5);
      this.currentPos.lerp(this.targetPos, posAlpha);
      this.currentLook.lerp(this.targetLook, lookAlpha);
    }

    this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 6.0);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.currentPos);
    const liveShake = this.shakeIntensity + (sim.nitroActive ? 0.032 : sim.isGrinding ? 0.016 : 0);
    if (liveShake > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * liveShake;
      this.camera.position.y += (Math.random() - 0.5) * liveShake;
      this.shakeIntensity *= Math.exp(-dt * 7.5);
    }
    this.camera.lookAt(this.currentLook);

    const targetRoll =
      this.mode === 'extreme'
        ? -sim.lean * 0.13 + sim.wallRoll * 0.36
        : this.mode === 'chase'
        ? -sim.lean * 0.055 + sim.wallRoll * 0.24
        : 0;
    this.rollAngle += (targetRoll - this.rollAngle) * Math.min(1, dt * 6.5);
    this.camera.rotation.z += this.rollAngle;
  }
}
