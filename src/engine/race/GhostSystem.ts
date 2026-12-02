import * as THREE from 'three';
import { sampleTrack, type TrackSample } from '../physics/TrackSpline';
import type { DeckShapeId, StageId, TrickId } from '../types';
import { TRICK_ORDER } from '../types';

/**
 * Compact 9-number tuple per 15Hz keyframe for lightweight localStorage & shareable ghost codes:
 * [t, s, lateral, airHeight, lean, heading, trickIdx(-1=none), trickProgress, flags]
 * flags bitmask: 1=isSwitch, 2=isSliding, 4=isGrinding, 8=boardslide, 16=nitro
 */
export type GhostTuple = [number, number, number, number, number, number, number, number, number];

export interface SavedGhostRun {
  stageId: StageId;
  bestTimeSec: number;
  label: string;
  boardShapeId: DeckShapeId;
  frames: GhostTuple[];
  isBuiltInPacer?: boolean;
}

const STORAGE_PREFIX = 'sakura_lb_ghost_v4_';
const SAMPLE_INTERVAL_SEC = 1 / 15;

export function loadBestGhost(stageId: StageId): SavedGhostRun | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${stageId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedGhostRun;
    if (!parsed || !Array.isArray(parsed.frames) || parsed.frames.length < 2) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveBestGhost(run: SavedGhostRun): boolean {
  try {
    const existing = loadBestGhost(run.stageId);
    if (existing && !existing.isBuiltInPacer && existing.bestTimeSec <= run.bestTimeSec) {
      return false;
    }
    localStorage.setItem(`${STORAGE_PREFIX}${run.stageId}`, JSON.stringify(run));
    return true;
  } catch {
    return false;
  }
}

export function encodeGhostShareCode(run: SavedGhostRun): string {
  // Downsample every 2nd frame for compact clipboard challenge code
  const slim: SavedGhostRun = {
    ...run,
    frames: run.frames.filter((_, idx) => idx % 2 === 0 || idx === run.frames.length - 1),
  };
  const json = JSON.stringify(slim);
  return 'SKG4:' + btoa(unescape(encodeURIComponent(json)));
}

export function decodeGhostShareCode(code: string): SavedGhostRun | null {
  try {
    const trimmed = code.trim();
    if (!trimmed.startsWith('SKG4:')) return null;
    const json = decodeURIComponent(escape(atob(trimmed.slice(5))));
    const parsed = JSON.parse(json) as SavedGhostRun;
    if (!parsed.stageId || !Array.isArray(parsed.frames) || parsed.frames.length < 2) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Generates a built-in silver-pace holographic shadow for first-time players before they set their own PB!
 */
export function buildPacerGhost(
  stageId: StageId,
  totalDistance: number,
  targetTimeSec: number
): SavedGhostRun {
  const frames: GhostTuple[] = [];
  const steps = Math.max(40, Math.round(targetTimeSec * 4));
  for (let i = 0; i <= steps; i++) {
    const frac = i / steps;
    const t = Number((frac * targetTimeSec).toFixed(2));
    const s = Number((frac * totalDistance).toFixed(2));
    const lateral = Number((Math.sin(frac * Math.PI * 10) * 1.9).toFixed(2));
    frames.push([t, s, lateral, 0, Math.cos(frac * Math.PI * 10) * 0.4, 0, -1, 0, 0]);
  }
  return {
    stageId,
    bestTimeSec: targetTimeSec,
    label: '领航幽灵',
    boardShapeId: 'dancer_48',
    frames,
    isBuiltInPacer: true,
  };
}

/**
 * Records the player's current circuit run at 15Hz with zero GC spikes.
 */
export class GhostRecorder {
  private frames: GhostTuple[] = [];
  private nextSampleTime = 0;

  public reset(): void {
    this.frames = [];
    this.nextSampleTime = 0;
  }

  public record(
    t: number,
    s: number,
    lateral: number,
    airHeight: number,
    lean: number,
    heading: number,
    activeTrick: TrickId | null,
    trickProgress: number,
    isSwitch: boolean,
    isSliding: boolean,
    isGrinding: boolean,
    isBoardslide: boolean,
    nitroActive: boolean,
    force = false
  ): void {
    if (!force && t < this.nextSampleTime) return;
    this.nextSampleTime = t + SAMPLE_INTERVAL_SEC;
    const trickIdx = activeTrick ? TRICK_ORDER.indexOf(activeTrick) : -1;
    const flags =
      (isSwitch ? 1 : 0) |
      (isSliding ? 2 : 0) |
      (isGrinding ? 4 : 0) |
      (isBoardslide ? 8 : 0) |
      (nitroActive ? 16 : 0);
    this.frames.push([
      Number(t.toFixed(2)),
      Number(s.toFixed(2)),
      Number(lateral.toFixed(2)),
      Number(airHeight.toFixed(2)),
      Number(lean.toFixed(2)),
      Number(heading.toFixed(2)),
      trickIdx,
      Number(trickProgress.toFixed(2)),
      flags,
    ]);
  }

  public finalize(stageId: StageId, finishTimeSec: number, boardShapeId: DeckShapeId): SavedGhostRun {
    return {
      stageId,
      bestTimeSec: Number(finishTimeSec.toFixed(3)),
      label: '最佳影子 PB',
      boardShapeId,
      frames: this.frames,
      isBuiltInPacer: false,
    };
  }
}

/**
 * Translucent Holographic 3D Ghost Rider & Longboard that races side-by-side against the player!
 */
export class GhostRacerMesh {
  public readonly root = new THREE.Group();
  private readonly boardGroup = new THREE.Group();
  private readonly bodyGroup = new THREE.Group();
  private readonly haloRing: THREE.Mesh;

  public activeRun: SavedGhostRun | null = null;
  public currentS = 0;
  public currentLateral = 0;

  private readonly trackSample: TrackSample = sampleTrack(0);
  private readonly rotMat = new THREE.Matrix4();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);
  private readonly worldFwd = new THREE.Vector3(0, 0, -1);
  private readonly worldRight = new THREE.Vector3(1, 0, 0);
  private readonly tmpNeg = new THREE.Vector3();
  private time = 0;

  constructor() {
    this.root.name = 'GhostShadowRacer';
    this.root.visible = false;

    const holoFill = new THREE.MeshBasicMaterial({
      color: '#38f2ff',
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const holoWire = new THREE.MeshBasicMaterial({
      color: '#e0faff',
      wireframe: true,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const deckHolo = new THREE.MeshBasicMaterial({
      color: '#c084fc',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });

    // Stylized Holographic Longboard
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.025, 1.2), deckHolo);
    deck.position.y = 0.105;
    const deckEdge = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.028, 1.21), holoWire);
    deckEdge.position.y = 0.105;
    this.boardGroup.add(deck, deckEdge);
    this.root.add(this.boardGroup);

    // Stylized Holographic Skater Silhouette (sleek anime proportions)
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.34, 6, 12), holoFill);
    torso.position.y = 1.15;
    const torsoWire = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.35, 6, 10), holoWire);
    torsoWire.position.y = 1.15;

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), holoFill);
    head.position.y = 1.62;
    const headWire = new THREE.Mesh(new THREE.SphereGeometry(0.176, 10, 8), holoWire);
    headWire.position.y = 1.62;

    const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.62, 5, 8), holoFill);
    legL.position.set(0.02, 0.52, -0.24);
    const legR = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.62, 5, 8), holoFill);
    legR.position.set(-0.02, 0.52, 0.24);

    const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.44, 5, 8), holoFill);
    armL.position.set(-0.28, 1.16, -0.2);
    armL.rotation.z = 0.55;
    const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.44, 5, 8), holoFill);
    armR.position.set(0.28, 1.16, 0.2);
    armR.rotation.z = -0.55;

    this.bodyGroup.add(torso, torsoWire, head, headWire, legL, legR, armL, armR);
    this.root.add(this.bodyGroup);

    // Floating Crown Halo above Ghost head so you can spot your shadow far ahead around bends!
    this.haloRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.038, 6, 18),
      new THREE.MeshBasicMaterial({ color: '#38f2ff', transparent: true, opacity: 0.85 })
    );
    this.haloRing.rotation.x = Math.PI * 0.5;
    this.haloRing.position.y = 2.08;
    this.root.add(this.haloRing);
  }

  public loadRun(run: SavedGhostRun | null): void {
    this.activeRun = run;
    this.currentS = 0;
    this.currentLateral = 0;
    this.root.visible = run !== null;
  }

  /**
   * Computes signed delta in seconds vs Ghost at player's current `s`:
   * Negative = player is AHEAD of PB ghost (e.g. -0.45s green), Positive = BEHIND (+0.32s red).
   */
  public computeDeltaAtPlayerS(playerS: number, currentRaceTime: number): number {
    if (!this.activeRun || this.activeRun.frames.length < 2) return 0;
    const frames = this.activeRun.frames;
    // Binary search ghost time when ghost reached `playerS`
    if (playerS <= frames[0][1]) return currentRaceTime - frames[0][0];
    const last = frames[frames.length - 1];
    if (playerS >= last[1]) return currentRaceTime - last[0];

    let lo = 0;
    let hi = frames.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (frames[mid][1] <= playerS) lo = mid;
      else hi = mid;
    }
    const f0 = frames[lo];
    const f1 = frames[hi];
    const ds = f1[1] - f0[1];
    const frac = ds > 0.001 ? (playerS - f0[1]) / ds : 0;
    const ghostTimeAtS = f0[0] + (f1[0] - f0[0]) * frac;
    return currentRaceTime - ghostTimeAtS;
  }

  public update(dt: number, raceElapsedSec: number): void {
    this.time += dt;
    if (!this.activeRun || this.activeRun.frames.length < 2) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;

    const frames = this.activeRun.frames;
    const lastIdx = frames.length - 1;

    // Binary search by elapsed time
    let lo = 0;
    let hi = lastIdx;
    if (raceElapsedSec >= frames[lastIdx][0]) {
      lo = lastIdx;
      hi = lastIdx;
    } else if (raceElapsedSec > frames[0][0]) {
      while (lo < hi - 1) {
        const mid = (lo + hi) >> 1;
        if (frames[mid][0] <= raceElapsedSec) lo = mid;
        else hi = mid;
      }
    }

    const a = frames[lo];
    const b = frames[hi];
    const dtSpan = b[0] - a[0];
    const u = dtSpan > 0.0001 ? THREE.MathUtils.clamp((raceElapsedSec - a[0]) / dtSpan, 0, 1) : 0;

    const s = a[1] + (b[1] - a[1]) * u;
    const lat = a[2] + (b[2] - a[2]) * u;
    const airH = a[3] + (b[3] - a[3]) * u;
    const lean = a[4] + (b[4] - a[4]) * u;
    const heading = a[5] + (b[5] - a[5]) * u;
    const trickIdx = a[6];
    const trickProg = a[7];
    const flags = a[8];

    this.currentS = s;
    this.currentLateral = lat;

    sampleTrack(s, this.trackSample);
    this.root.position
      .copy(this.trackSample.position)
      .addScaledVector(this.trackSample.right, lat)
      .addScaledVector(this.trackSample.normal, airH);

    this.worldUp.copy(this.trackSample.normal);
    this.worldFwd
      .copy(this.trackSample.tangent)
      .applyAxisAngle(this.worldUp, -heading)
      .normalize();
    this.worldRight.crossVectors(this.worldFwd, this.worldUp).normalize();
    this.tmpNeg.copy(this.worldFwd).negate();
    this.rotMat.makeBasis(this.worldRight, this.worldUp, this.tmpNeg);
    this.root.quaternion.setFromRotationMatrix(this.rotMat);

    // Expressive ghost animation for carves, slides, grinds, & flips!
    const isSliding = (flags & 2) !== 0;
    const isBoardslide = (flags & 8) !== 0;
    this.boardGroup.rotation.set(0, isBoardslide ? Math.PI * 0.5 : isSliding ? 0.95 : 0, -lean * 0.34);

    let spinY = 0;
    let flipX = 0;
    let bobY = Math.sin(this.time * 5.0) * 0.04;
    if (trickIdx >= 0) {
      const id = TRICK_ORDER[trickIdx];
      if (id === 'frontflip') flipX = -trickProg * Math.PI * 2;
      else if (id === 'backflip') flipX = trickProg * Math.PI * 2;
      else if (id === 'pirouette' || id === 'bigspin') spinY = trickProg * Math.PI * 2;
      bobY += Math.sin(trickProg * Math.PI) * 0.25;
    }

    this.bodyGroup.position.y = bobY;
    this.bodyGroup.rotation.set(flipX, spinY, -lean * 0.28);
    this.haloRing.rotation.z = this.time * 2.5;
    this.haloRing.position.y = 2.08 + Math.sin(this.time * 4.2) * 0.08;
  }
}
