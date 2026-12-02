import * as THREE from 'three';
import type { CircuitShapeParams, StageDef } from './StageRegistry';
import type { TrackSample } from './TrackSpline';

const LUT_SAMPLES = 768;
const _up = new THREE.Vector3(0, 1, 0);

/**
 * C2-continuous Closed 3D Coastal Bay Circuit Spline with exact arc-length lookup!
 * Clockwise around (0, 0, 0) so +right ALWAYS faces inward toward the shimmering ocean bay
 * and -right ALWAYS faces outward toward scenic cliffs/trees/wallrides!
 * Features real periodic uphill climbs (grade > 0) and exhilarating downhill plunges (grade < 0).
 */
export class CircuitSpline {
  public readonly stage: StageDef;
  public readonly totalLength: number;

  private readonly uTable: Float32Array;
  private readonly sTable: Float32Array;
  private readonly posX: Float32Array;
  private readonly posY: Float32Array;
  private readonly posZ: Float32Array;
  private readonly tanX: Float32Array;
  private readonly tanY: Float32Array;
  private readonly tanZ: Float32Array;
  private readonly curvTable: Float32Array;

  constructor(stage: StageDef) {
    this.stage = stage;
    const p = stage.shape;

    this.uTable = new Float32Array(LUT_SAMPLES + 1);
    this.sTable = new Float32Array(LUT_SAMPLES + 1);
    this.posX = new Float32Array(LUT_SAMPLES + 1);
    this.posY = new Float32Array(LUT_SAMPLES + 1);
    this.posZ = new Float32Array(LUT_SAMPLES + 1);
    this.tanX = new Float32Array(LUT_SAMPLES + 1);
    this.tanY = new Float32Array(LUT_SAMPLES + 1);
    this.tanZ = new Float32Array(LUT_SAMPLES + 1);
    this.curvTable = new Float32Array(LUT_SAMPLES + 1);

    let accumS = 0;
    let prevX = 0;
    let prevY = 0;
    let prevZ = 0;

    for (let i = 0; i <= LUT_SAMPLES; i++) {
      const u = (i / LUT_SAMPLES) * Math.PI * 2;
      this.uTable[i] = u;
      const [x, y, z] = evalPos(p, u);
      const [dx, dy, dz] = evalDeriv(p, u);
      const [ddx, , ddz] = evalSecondDeriv(p, u);

      this.posX[i] = x;
      this.posY[i] = y;
      this.posZ[i] = z;

      const len = Math.hypot(dx, dy, dz) || 1;
      this.tanX[i] = dx / len;
      this.tanY[i] = dy / len;
      this.tanZ[i] = dz / len;

      // Signed horizontal curvature: positive = curving right (+right)
      const hLenSq = dx * dx + dz * dz + 1e-6;
      const crossY = dx * ddz - dz * ddx;
      this.curvTable[i] = crossY / Math.pow(hLenSq, 1.5);

      if (i > 0) {
        accumS += Math.hypot(x - prevX, y - prevY, z - prevZ);
      }
      this.sTable[i] = accumS;
      prevX = x;
      prevY = y;
      prevZ = z;
    }

    this.totalLength = accumS;
  }

  public wrapS(s: number): number {
    const L = this.totalLength;
    return ((s % L) + L) % L;
  }

  public sample(sInput: number, out: TrackSample): TrackSample {
    const s = this.wrapS(sInput);

    // Binary search in sTable for exact arc-length meter interpolation
    let lo = 0;
    let hi = LUT_SAMPLES;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (this.sTable[mid] <= s) lo = mid;
      else hi = mid;
    }

    const s0 = this.sTable[lo];
    const s1 = this.sTable[hi];
    const t = s1 > s0 ? (s - s0) / (s1 - s0) : 0;

    const px = this.posX[lo] + (this.posX[hi] - this.posX[lo]) * t;
    const py = this.posY[lo] + (this.posY[hi] - this.posY[lo]) * t;
    const pz = this.posZ[lo] + (this.posZ[hi] - this.posZ[lo]) * t;

    const tx = this.tanX[lo] + (this.tanX[hi] - this.tanX[lo]) * t;
    const ty = this.tanY[lo] + (this.tanY[hi] - this.tanY[lo]) * t;
    const tz = this.tanZ[lo] + (this.tanZ[hi] - this.tanZ[lo]) * t;

    const curv = this.curvTable[lo] + (this.curvTable[hi] - this.curvTable[lo]) * t;

    out.s = sInput;
    out.position.set(px, py, pz);
    out.tangent.set(tx, ty, tz).normalize();
    out.right.crossVectors(out.tangent, _up).normalize();
    out.normal.crossVectors(out.right, out.tangent).normalize();
    out.grade = out.tangent.y; // + uphill, - downhill!
    out.curvature = curv;
    return out;
  }
}

function evalPos(p: CircuitShapeParams, u: number): [number, number, number] {
  const x =
    -p.rx * Math.cos(u) +
    p.ax2 * Math.cos(2 * u + p.px2) +
    p.ax3 * Math.sin(3 * u + p.px3);
  const z =
    -p.rz * Math.sin(u) +
    p.az2 * Math.sin(2 * u + p.pz2) +
    p.az3 * Math.cos(3 * u + p.pz3);
  const y =
    p.baseY +
    p.h1 * Math.sin(u + p.py1) +
    p.h2 * Math.sin(2 * u + p.py2) +
    p.h3 * Math.cos(3 * u + p.py3);
  return [x, y, z];
}

function evalDeriv(p: CircuitShapeParams, u: number): [number, number, number] {
  const dx =
    p.rx * Math.sin(u) -
    2 * p.ax2 * Math.sin(2 * u + p.px2) +
    3 * p.ax3 * Math.cos(3 * u + p.px3);
  const dz =
    -p.rz * Math.cos(u) +
    2 * p.az2 * Math.cos(2 * u + p.pz2) -
    3 * p.az3 * Math.sin(3 * u + p.pz3);
  const dy =
    p.h1 * Math.cos(u + p.py1) +
    2 * p.h2 * Math.cos(2 * u + p.py2) -
    3 * p.h3 * Math.sin(3 * u + p.py3);
  return [dx, dy, dz];
}

function evalSecondDeriv(p: CircuitShapeParams, u: number): [number, number, number] {
  const ddx =
    p.rx * Math.cos(u) -
    4 * p.ax2 * Math.cos(2 * u + p.px2) -
    9 * p.ax3 * Math.sin(3 * u + p.px3);
  const ddz =
    p.rz * Math.sin(u) -
    4 * p.az2 * Math.sin(2 * u + p.pz2) -
    9 * p.az3 * Math.cos(3 * u + p.pz3);
  const ddy =
    -p.h1 * Math.sin(u + p.py1) -
    4 * p.h2 * Math.sin(2 * u + p.py2) -
    9 * p.h3 * Math.cos(3 * u + p.py3);
  return [ddx, ddy, ddz];
}
