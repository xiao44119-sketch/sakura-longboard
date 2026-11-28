import * as THREE from 'three';

export interface TrackSample {
  s: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  normal: THREE.Vector3;
  grade: number; // dy/ds (negative means downhill)
  curvature: number; // d^2x/ds^2 approx
}

export const ROAD_WIDTH = 12.0;
export const ROAD_HALF_WIDTH = ROAD_WIDTH * 0.5;
export const SAFE_LATERAL_LIMIT = ROAD_HALF_WIDTH - 1.15;

/**
 * Analytical infinite Sakura Coast downhill spline.
 * +s travels forward along -Z, sweeping in rhythmic carving S-curves
 * with a gentle continuous coastal slope (~5.2%) beside the ocean (+X right).
 */
export function trackCenterX(s: number): number {
  return (
    26.0 * Math.sin(s * 0.0082) +
    11.5 * Math.sin(s * 0.0175 + 1.15) +
    4.0 * Math.cos(s * 0.031 - 0.5)
  );
}

export function trackCenterY(s: number): number {
  // Continuous gentle downhill with smooth rollers so speed stays lively and dreamy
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

  const x = trackCenterX(s);
  const y = trackCenterY(s);
  const z = -s;

  const dx = trackCenterDX(s);
  const dy = trackCenterDY(s);
  const dz = -1.0;

  target.s = s;
  target.position.set(x, y, z);
  target.tangent.set(dx, dy, dz).normalize();

  // Keep lateral cross-section level so carving & guardrails feel crisp
  target.right.crossVectors(target.tangent, _up).normalize();
  target.normal.crossVectors(target.right, target.tangent).normalize();

  target.grade = dy;
  target.curvature = trackCenterDDX(s);
  return target;
}

/**
 * Computes a world-space point on the coastal road given longitudinal distance `s`,
 * lateral offset `lateral` (-left cliff, +right ocean), and vertical height `upOffset`.
 */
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
