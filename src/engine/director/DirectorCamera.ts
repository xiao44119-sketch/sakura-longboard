import * as THREE from 'three';
import type { LongboardSim } from '../physics/LongboardSim';
import type { FlowPoseState } from '../animation/FlowStateMachine';

export type DirectorShotType =
  | 'dive'
  | 'low_deck'
  | 'kamakura_side'
  | 'bullet_orbit'
  | 'chase_wide'
  | 'front_hero'
  | 'outro_drift';

/**
 * Cinema-grade procedural camera controller used ONLY in ?director=1 render mode.
 * Gives smooth real-3D crane dives, 22cm low deck follow shots, 3/4 Kamakura ocean tracking,
 * and 0.35x Bullet-Time Tiger Claw orbital sweeps.
 */
export class DirectorCamera {
  public shot: DirectorShotType = 'chase_wide';
  public shotTime = 0;
  public shotDuration = 4.0;

  private readonly pos = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly targetPos = new THREE.Vector3();
  private readonly targetLook = new THREE.Vector3();
  private initialized = false;
  private currentFov = 58;

  public setShot(shot: DirectorShotType, duration = 4.0, snap = true): void {
    this.shot = shot;
    this.shotTime = 0;
    this.shotDuration = Math.max(0.2, duration);
    if (snap) this.initialized = false;
  }

  public update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    sim: LongboardSim,
    flow: FlowPoseState
  ): void {
    this.shotTime += dt;
    const t = Math.min(1, this.shotTime / this.shotDuration);
    // Smooth cubic ease
    const ease = t * t * (3 - 2 * t);

    const p = sim.worldPos;
    const fwd = sim.worldForward;
    const right = sim.worldRight;
    const up = sim.worldUp;

    let backDist = 4.2;
    let height = 1.9;
    let side = 0;
    let lookAhead = 2.4;
    let lookHeight = 1.0;
    let fov = 56;
    let bankRoll = 0;

    if (this.shot === 'dive') {
      // Sweeping aerial dive from overhanging sakura tree canopy down to low coastal angle!
      backDist = THREE.MathUtils.lerp(7.8, 3.6, ease);
      height = THREE.MathUtils.lerp(6.4, 1.45, ease);
      side = THREE.MathUtils.lerp(-4.6, -1.6, ease);
      lookAhead = THREE.MathUtils.lerp(4.0, 2.2, ease);
      lookHeight = THREE.MathUtils.lerp(1.4, 0.92, ease);
      fov = THREE.MathUtils.lerp(52, 62, ease);
      bankRoll = -0.05 * (1 - ease);
    } else if (this.shot === 'low_deck') {
      // 24cm low skate-filmer deck close-up showcasing bamboo flex, pink wheel trails & IK feet!
      backDist = THREE.MathUtils.lerp(2.45, 2.15, ease);
      height = 0.56 + Math.sin(this.shotTime * 1.4) * 0.06;
      side = THREE.MathUtils.lerp(-1.55, 1.25, ease);
      lookAhead = 0.4;
      lookHeight = 0.58;
      fov = 66;
      bankRoll = -sim.lean * 0.08;
    } else if (this.shot === 'kamakura_side') {
      // Iconic Kamakura coastal 3/4 follow-filmer: sakura tunnel left, sparkling Pacific + Enoshima right!
      backDist = THREE.MathUtils.lerp(2.9, 1.8, ease);
      height = 1.52;
      side = THREE.MathUtils.lerp(-3.8, -3.1, ease);
      lookAhead = 1.4;
      lookHeight = 0.96;
      fov = 52;
    } else if (this.shot === 'bullet_orbit') {
      // 0.35x Bullet-Time dramatic 80-degree orbital wrap around mid-air Tiger Claw grab!
      const angle = THREE.MathUtils.lerp(-0.95, 0.72, ease); // swings from left-rear to right-front-ish
      const radius = THREE.MathUtils.lerp(3.2, 2.45, Math.sin(ease * Math.PI));
      backDist = Math.cos(angle) * radius;
      side = Math.sin(angle) * radius;
      height = THREE.MathUtils.lerp(1.25, 1.65, Math.sin(ease * Math.PI));
      lookAhead = 0.15;
      lookHeight = 1.05 + (flow.isAirborne ? 0.25 : 0);
      fov = THREE.MathUtils.lerp(54, 46, Math.sin(ease * Math.PI));
      bankRoll = 0.06 * Math.sin(ease * Math.PI);
    } else if (this.shot === 'front_hero') {
      // Leading camera looking BACK at the skater smiling/dancing with sakura tunnel receding behind!
      backDist = -THREE.MathUtils.lerp(3.3, 2.8, ease);
      height = 1.38;
      side = THREE.MathUtils.lerp(-1.6, 1.4, ease);
      lookAhead = -0.2;
      lookHeight = 0.98;
      fov = 52;
    } else if (this.shot === 'outro_drift') {
      // Dreamy slow pull-back & gentle crane rise as skater glides down the endless sakura slope!
      backDist = THREE.MathUtils.lerp(3.6, 9.2, ease);
      height = THREE.MathUtils.lerp(1.7, 4.4, ease);
      side = THREE.MathUtils.lerp(-1.8, -0.6, ease);
      lookAhead = 5.0;
      lookHeight = 1.25;
      fov = THREE.MathUtils.lerp(58, 50, ease);
    } else {
      // chase_wide: rhythmic coastal carving chase
      backDist = 4.1;
      height = 1.88;
      side = sim.lean * 0.85 - 0.35;
      lookAhead = 3.2;
      lookHeight = 1.06;
      fov = 60 + Math.abs(sim.lean) * 4;
      bankRoll = -sim.lean * 0.065;
    }

    this.targetPos
      .copy(p)
      .addScaledVector(fwd, -backDist)
      .addScaledVector(up, height)
      .addScaledVector(right, side);

    this.targetLook
      .copy(p)
      .addScaledVector(fwd, lookAhead)
      .addScaledVector(up, lookHeight);

    if (!this.initialized) {
      this.pos.copy(this.targetPos);
      this.look.copy(this.targetLook);
      this.currentFov = fov;
      this.initialized = true;
    } else {
      const a = 1 - Math.exp(-dt * 9.5);
      this.pos.lerp(this.targetPos, a);
      this.look.lerp(this.targetLook, 1 - Math.exp(-dt * 12));
      this.currentFov += (fov - this.currentFov) * Math.min(1, dt * 7);
    }

    camera.fov = this.currentFov;
    camera.updateProjectionMatrix();
    camera.position.copy(this.pos);
    camera.lookAt(this.look);
    camera.rotation.z += bankRoll;
  }
}
