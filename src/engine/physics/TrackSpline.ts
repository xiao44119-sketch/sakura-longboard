import * as THREE from 'three';
import type { StageId } from '../types';
import { STAGE_DEFS, type StageDef } from './StageRegistry';
import { CircuitSpline } from './CircuitSpline';

export interface TrackSample {
  s: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  normal: THREE.Vector3;
  grade: number; // dy/ds (+ uphill, - downhill)
  curvature: number; // signed horizontal curvature
}

export const ROAD_WIDTH = 12.0;
export const ROAD_HALF_WIDTH = ROAD_WIDTH * 0.5;
export const SAFE_LATERAL_LIMIT = ROAD_HALF_WIDTH - 1.15;

// Active track state: Endless Highway OR Closed 3D Circuit Stage!
const circuitCache = new Map<StageId, CircuitSpline>();
let activeCircuit: CircuitSpline | null = null;

export function setActiveTrackEndless(): void {
  activeCircuit = null;
}

export function setActiveTrackCircuit(stageId: StageId): CircuitSpline {
  let c = circuitCache.get(stageId);
  if (!c) {
    c = new CircuitSpline(STAGE_DEFS[stageId]);
    circuitCache.set(stageId, c);
  }
  activeCircuit = c;
  return c;
}

export function isCircuitMode(): boolean {
  return activeCircuit !== null;
}

export function getActiveCircuit(): CircuitSpline | null {
  return activeCircuit;
}

export function getActiveStageDef(): StageDef | null {
  return activeCircuit ? activeCircuit.stage : null;
}

export function getActiveLapLength(): number {
  return activeCircuit ? activeCircuit.totalLength : Infinity;
}

export function wrapTrackS(s: number): number {
  return activeCircuit ? activeCircuit.wrapS(s) : s;
}

/**
 * Analytical infinite Sakura Coast downhill spline (Endless Cruise & 60s Flow modes).
 */
export function trackCenterX(s: number): number {
  return (
    26.0 * Math.sin(s * 0.0082) +
    11.5 * Math.sin(s * 0.0175 + 1.15) +
    4.0 * Math.cos(s * 0.031 - 0.5)
  );
}

export function trackCenterY(s: number): number {
  return -s * 0.052 + 1.55 * Math.sin(s * 0.014) + 0.55 * Math.cos(s * 0.029);
}

export function trackCenterDX(s: number): number {
  return (
    26.0 * 0.0082 * Math.cos(s * 0.0082) +
    11.5 * 0.0175 * Math.cos(s * 0.0175 + 1.15) -
    4.0 * 0.031 * Math.sin(s * 0.031 - 0.5)
  );
}

export function trackCenterDY(s: number): number {
  return (
    -0.052 +
    1.55 * 0.014 * Math.cos(s * 0.014) -
    0.55 * 0.029 * Math.sin(s * 0.029)
  );
}

export function trackCenterDDX(s: number): number {
  return (
    -26.0 * 0.0082 * 0.0082 * Math.sin(s * 0.0082) -
    11.5 * 0.0175 * 0.0175 * Math.sin(s * 0.0175 + 1.15) -
    4.0 * 0.031 * 0.031 * Math.cos(s * 0.031 - 0.5)
  );
}

const _up = new THREE.Vector3(0, 1, 0);

export function sampleTrack(s: number, out?: TrackSample): TrackSample {
  const target: TrackSample = out ?? {
    s: 0,
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    right: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    grade: 0,
    curvature: 0,
  };

  if (activeCircuit) {
    return activeCircuit.sample(s, target);
  }

  const x = trackCenterX(s);
  const y = trackCenterY(s);
  const z = -s;

  const dx = trackCenterDX(s);
  const dy = trackCenterDY(s);
  const dz = -1.0;

  target.s = s;
  target.position.set(x, y, z);
  target.tangent.set(dx, dy, dz).normalize();

  target.right.crossVectors(target.tangent, _up).normalize();
  target.normal.crossVectors(target.right, target.tangent).normalize();

  target.grade = dy;
  target.curvature = trackCenterDDX(s);
  return target;
}

export function trackToWorld(
  s: number,
  lateral: number,
  upOffset = 0,
  out = new THREE.Vector3(),
  scratch?: TrackSample
): THREE.Vector3 {
  const sample = sampleTrack(s, scratch);
  out
    .copy(sample.position)
    .addScaledVector(sample.right, lateral)
    .addScaledVector(sample.normal, upOffset);
  return out;
}
