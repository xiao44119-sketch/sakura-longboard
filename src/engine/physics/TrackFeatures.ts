import { getBiomeIdAt } from '../world/BiomeSystem';
import type { BiomeId, PowerupKind } from '../types';
import { getActiveLapLength, isCircuitMode, wrapTrackS } from './TrackSpline';

export interface ItemBoxSpot {
  id: number;
  s: number;
  lateral: number;
  height: number;
}

export interface CoastalRamp {
  id: number;
  kind: 'standard' | 'mega';
  sStart: number;
  length: number;
  lateralCenter: number;
  halfWidth: number;
  height: number;
}

export interface GrindRail {
  id: number;
  sStart: number;
  length: number;
  lateralStart: number;
  lateralEnd: number;
  heightStart: number;
  heightMid: number;
  heightEnd: number;
}

export interface BankedWall {
  id: number;
  sStart: number;
  length: number;
  lateralOuter: number; // left cliff edge (~ -5.75)
  width: number; // extends rightward toward road (~ 2.25m -> inner edge -3.5)
  maxHeight: number;
}

export interface TurboPad {
  id: number;
  sStart: number;
  length: number;
  lateral: number;
  halfWidth: number;
}

export interface RoadHazard {
  id: number;
  kind: 'boulder' | 'sand' | 'ice';
  s: number; // center s
  lateral: number; // center lateral
  radius: number; // boulder collision radius
  length: number; // patch length along s
  halfWidth: number; // patch half-width
}

export interface PowerupOrb {
  id: number;
  kind: PowerupKind;
  s: number;
  lateral: number;
  height: number;
}

export interface PetalOrb {
  id: number;
  lineId: number;
  indexInLine: number;
  lineSize: number;
  s: number;
  lateral: number;
  heightOffset: number;
}

export interface TrackSetpiece {
  segIndex: number;
  biomeId: BiomeId;
  sBase: number;
  ramps: CoastalRamp[];
  rails: GrindRail[];
  walls: BankedWall[];
  turbos: TurboPad[];
  hazards: RoadHazard[];
  powerups: PowerupOrb[];
}

// 340m / 68m = EXACTLY 5 setpieces per biome! Warping to any biome immediately showcases its terrain!
export const SETPIECE_INTERVAL_M = 68;
export const PETAL_LINE_INTERVAL_M = 92;

const setpieceCache = new Map<number, TrackSetpiece>();

export function clearSetpieceCache(): void {
  setpieceCache.clear();
}

/**
 * Glowing Combat Item Boxes placed in 3-lane rows around closed Circuit tracks!
 */
export function getCircuitItemBoxes(): ItemBoxSpot[] {
  if (!isCircuitMode()) return [];
  const L = getActiveLapLength();
  const fractions = [0.14, 0.44, 0.74];
  const lanes = [-2.5, 0.0, 2.5];
  const list: ItemBoxSpot[] = [];
  let id = 1;
  for (const frac of fractions) {
    const s = frac * L;
    for (const lat of lanes) {
      list.push({ id: id++, s, lateral: lat, height: 0.92 });
    }
  }
  return list;
}

/**
 * Evaluates a GrindRail's lateral offset and height at longitudinal distance s.
 */
export function evaluateRailPoint(
  rail: GrindRail,
  s: number
): { t: number; lateral: number; height: number; slopeDyDs: number } {
  const t = Math.max(0, Math.min(1, (s - rail.sStart) / rail.length));
  const lateral = rail.lateralStart + (rail.lateralEnd - rail.lateralStart) * t;
  // Smooth quadratic Bezier height arch: (1-t)^2*h0 + 2(1-t)t*hm + t^2*h1
  const omt = 1 - t;
  const height =
    omt * omt * rail.heightStart + 2 * omt * t * rail.heightMid + t * t * rail.heightEnd;
  const dHdt =
    2 * omt * (rail.heightMid - rail.heightStart) + 2 * t * (rail.heightEnd - rail.heightMid);
  return { t, lateral, height, slopeDyDs: dHdt / rail.length };
}

/**
 * Deterministic Micro-Setpiece Director (V3.0 Grand Coastal Odyssey):
 * Every 68m generates a biome-tailored skate playground guaranteeing >= 1 safe lane + >= 1 stunt line!
 */
export function getSetpieceForSegment(segIndex: number): TrackSetpiece | null {
  if (segIndex < 0) return null;
  if (isCircuitMode()) {
    const maxSeg = Math.floor((getActiveLapLength() - 62) / SETPIECE_INTERVAL_M);
    if (segIndex > maxSeg) return null;
  }
  const cached = setpieceCache.get(segIndex);
  if (cached) return cached;

  const sBase = segIndex * SETPIECE_INTERVAL_M + 26;
  const biomeId = getBiomeIdAt(sBase + 10);
  const localIdx = ((segIndex % 5) + 5) % 5;

  const ramps: CoastalRamp[] = [];
  const rails: GrindRail[] = [];
  const walls: BankedWall[] = [];
  const turbos: TurboPad[] = [];
  const hazards: RoadHazard[] = [];
  const powerups: PowerupOrb[] = [];

  const baseId = segIndex * 32;

  // Opening warm-up segment (s = 26..86): inviting Turbo Pad + glossy 50-50 rail + nitro orb!
  if (segIndex === 0) {
    turbos.push({
      id: baseId + 1,
      sStart: sBase + 2,
      length: 6.5,
      lateral: 1.6,
      halfWidth: 1.35,
    });
    rails.push({
      id: baseId + 2,
      sStart: sBase + 24,
      length: 25,
      lateralStart: 2.1,
      lateralEnd: 1.35,
      heightStart: 0.24,
      heightMid: 0.85,
      heightEnd: 0.52,
    });
    powerups.push({
      id: baseId + 3,
      kind: 'nitro_can',
      s: sBase + 16,
      lateral: -1.6,
      height: 0.88,
    });
  } else if (biomeId === 'sakura') {
    if (localIdx === 0) {
      rails.push({
        id: baseId + 1,
        sStart: sBase + 12,
        length: 26,
        lateralStart: 2.2,
        lateralEnd: 1.2,
        heightStart: 0.24,
        heightMid: 0.88,
        heightEnd: 0.54,
      });
      turbos.push({
        id: baseId + 2,
        sStart: sBase + 4,
        length: 6.5,
        lateral: -1.8,
        halfWidth: 1.35,
      });
      powerups.push({
        id: baseId + 3,
        kind: 'nitro_can',
        s: sBase + 25,
        lateral: 1.7,
        height: 1.72,
      });
    } else if (localIdx === 1) {
      ramps.push({
        id: baseId + 1,
        kind: 'standard',
        sStart: sBase + 8,
        length: 7.4,
        lateralCenter: 1.8,
        halfWidth: 1.75,
        height: 1.48,
      });
      walls.push({
        id: baseId + 2,
        sStart: sBase + 22,
        length: 26,
        lateralOuter: -5.85,
        width: 2.35,
        maxHeight: 2.2,
      });
      powerups.push({
        id: baseId + 3,
        kind: 'magnet',
        s: sBase + 17,
        lateral: 1.8,
        height: 2.45,
      });
    } else if (localIdx === 2) {
      // Kicker -> Elevated Arch Rail combo!
      ramps.push({
        id: baseId + 1,
        kind: 'standard',
        sStart: sBase + 4,
        length: 7.0,
        lateralCenter: -1.7,
        halfWidth: 1.7,
        height: 1.35,
      });
      rails.push({
        id: baseId + 2,
        sStart: sBase + 14.5,
        length: 24,
        lateralStart: -1.7,
        lateralEnd: -0.6,
        heightStart: 1.25,
        heightMid: 1.78,
        heightEnd: 0.88,
      });
      turbos.push({
        id: baseId + 3,
        sStart: sBase + 22,
        length: 6.5,
        lateral: 2.1,
        halfWidth: 1.35,
      });
    } else if (localIdx === 3) {
      ramps.push({
        id: baseId + 1,
        kind: 'mega',
        sStart: sBase + 10,
        length: 9.4,
        lateralCenter: 1.5,
        halfWidth: 1.9,
        height: 2.32,
      });
      rails.push({
        id: baseId + 2,
        sStart: sBase + 14,
        length: 24,
        lateralStart: -2.2,
        lateralEnd: -1.6,
        heightStart: 0.24,
        heightMid: 0.78,
        heightEnd: 0.48,
      });
      powerups.push({
        id: baseId + 3,
        kind: 'shield',
        s: sBase + 6,
        lateral: -2.2,
        height: 0.88,
      });
    } else {
      turbos.push({
        id: baseId + 1,
        sStart: sBase + 4,
        length: 6.5,
        lateral: 0.0,
        halfWidth: 1.45,
      });
      rails.push({
        id: baseId + 2,
        sStart: sBase + 18,
        length: 28,
        lateralStart: -1.6,
        lateralEnd: 1.6,
        heightStart: 0.25,
        heightMid: 0.95,
        heightEnd: 0.56,
      });
    }
  } else if (biomeId === 'beach') {
    if (localIdx === 0) {
      // Wide golden sand drift on left + 50-50 boardwalk rail soaring past on right!
      hazards.push({
        id: baseId + 1,
        kind: 'sand',
        s: sBase + 22,
        lateral: -1.6,
        radius: 0,
        length: 22,
        halfWidth: 2.8,
      });
      rails.push({
        id: baseId + 2,
        sStart: sBase + 10,
        length: 26,
        lateralStart: 2.1,
        lateralEnd: 1.9,
        heightStart: 0.24,
        heightMid: 0.92,
        heightEnd: 0.54,
      });
      powerups.push({
        id: baseId + 3,
        kind: 'nitro_can',
        s: sBase + 6,
        lateral: 2.1,
        height: 0.88,
      });
    } else if (localIdx === 1) {
      // Turbo -> Ramp launching right OVER a wide beach sand dune!
      turbos.push({
        id: baseId + 1,
        sStart: sBase + 2,
        length: 6.2,
        lateral: 0.4,
        halfWidth: 1.4,
      });
      ramps.push({
        id: baseId + 2,
        kind: 'standard',
        sStart: sBase + 10,
        length: 7.4,
        lateralCenter: 0.4,
        halfWidth: 1.8,
        height: 1.52,
      });
      hazards.push({
        id: baseId + 3,
        kind: 'sand',
        s: sBase + 27,
        lateral: 0.5,
        radius: 0,
        length: 16,
        halfWidth: 3.1,
      });
      powerups.push({
        id: baseId + 4,
        kind: 'magnet',
        s: sBase + 21,
        lateral: 0.4,
        height: 2.7,
      });
    } else if (localIdx === 2) {
      // Sand on right -> Left Banked Wallride bypass!
      hazards.push({
        id: baseId + 1,
        kind: 'sand',
        s: sBase + 24,
        lateral: 2.0,
        radius: 0,
        length: 22,
        halfWidth: 2.8,
      });
      walls.push({
        id: baseId + 2,
        sStart: sBase + 12,
        length: 26,
        lateralOuter: -5.85,
        width: 2.35,
        maxHeight: 2.25,
      });
      powerups.push({
        id: baseId + 3,
        kind: 'shield',
        s: sBase + 10,
        lateral: -2.8,
        height: 0.9,
      });
    } else if (localIdx === 3) {
      ramps.push({
        id: baseId + 1,
        kind: 'mega',
        sStart: sBase + 8,
        length: 9.4,
        lateralCenter: -1.6,
        halfWidth: 1.9,
        height: 2.38,
      });
      hazards.push({
        id: baseId + 2,
        kind: 'sand',
        s: sBase + 26,
        lateral: 1.8,
        radius: 0,
        length: 18,
        halfWidth: 2.6,
      });
      hazards.push({
        id: baseId + 3,
        kind: 'boulder',
        s: sBase + 29,
        lateral: -1.4,
        radius: 1.05,
        length: 2.1,
        halfWidth: 1.05,
      });
    } else {
      rails.push({
        id: baseId + 1,
        sStart: sBase + 10,
        length: 26,
        lateralStart: -2.0,
        lateralEnd: 1.8,
        heightStart: 0.26,
        heightMid: 1.05,
        heightEnd: 0.58,
      });
      hazards.push({
        id: baseId + 2,
        kind: 'sand',
        s: sBase + 24,
        lateral: 0.0,
        radius: 0,
        length: 16,
        halfWidth: 2.7,
      });
      turbos.push({
        id: baseId + 3,
        sStart: sBase + 40,
        length: 6.5,
        lateral: 1.6,
        halfWidth: 1.35,
      });
    }
  } else if (biomeId === 'canyon') {
    if (localIdx === 0) {
      // Dramatic Red Canyon Boulder Slalom + Elevated Overhead Grind Rail + Shield pickup!
      powerups.push({
        id: baseId + 1,
        kind: 'shield',
        s: sBase + 4,
        lateral: 0.0,
        height: 0.9,
      });
      hazards.push(
        { id: baseId + 2, kind: 'boulder', s: sBase + 16, lateral: -2.1, radius: 1.15, length: 2.3, halfWidth: 1.15 },
        { id: baseId + 3, kind: 'boulder', s: sBase + 25, lateral: 1.6, radius: 1.25, length: 2.5, halfWidth: 1.25 },
        { id: baseId + 4, kind: 'boulder', s: sBase + 34, lateral: -1.4, radius: 1.1, length: 2.2, halfWidth: 1.1 }
      );
      rails.push({
        id: baseId + 5,
        sStart: sBase + 10,
        length: 28,
        lateralStart: 2.2,
        lateralEnd: 1.5,
        heightStart: 0.26,
        heightMid: 1.38,
        heightEnd: 0.6,
      });
    } else if (localIdx === 1) {
      // Left 40deg Canyon Banked Wallride curving around center-right boulders + Nitro Can!
      walls.push({
        id: baseId + 1,
        sStart: sBase + 10,
        length: 28,
        lateralOuter: -5.85,
        width: 2.4,
        maxHeight: 2.4,
      });
      hazards.push(
        { id: baseId + 2, kind: 'boulder', s: sBase + 18, lateral: 0.4, radius: 1.18, length: 2.3, halfWidth: 1.18 },
        { id: baseId + 3, kind: 'boulder', s: sBase + 28, lateral: 2.4, radius: 1.28, length: 2.5, halfWidth: 1.28 }
      );
      turbos.push({
        id: baseId + 4,
        sStart: sBase + 3,
        length: 6.5,
        lateral: -2.4,
        halfWidth: 1.35,
      });
      powerups.push({
        id: baseId + 5,
        kind: 'nitro_can',
        s: sBase + 24,
        lateral: -3.9,
        height: 1.55,
      });
    } else if (localIdx === 2) {
      // Mega Kicker vaulting cleanly OVER a 3-boulder canyon rockslide!
      turbos.push({
        id: baseId + 1,
        sStart: sBase + 2,
        length: 6.0,
        lateral: 0.2,
        halfWidth: 1.4,
      });
      ramps.push({
        id: baseId + 2,
        kind: 'mega',
        sStart: sBase + 9,
        length: 9.2,
        lateralCenter: 0.2,
        halfWidth: 1.85,
        height: 2.4,
      });
      hazards.push(
        { id: baseId + 3, kind: 'boulder', s: sBase + 24, lateral: -0.9, radius: 1.15, length: 2.3, halfWidth: 1.15 },
        { id: baseId + 4, kind: 'boulder', s: sBase + 25.5, lateral: 1.3, radius: 1.2, length: 2.4, halfWidth: 1.2 }
      );
      powerups.push({
        id: baseId + 5,
        kind: 'magnet',
        s: sBase + 24,
        lateral: 0.2,
        height: 3.4,
      });
    } else if (localIdx === 3) {
      // Dual-Line Canyon: Left 50-50 Rail vs Right Nitro Smash Gauntlet!
      rails.push({
        id: baseId + 1,
        sStart: sBase + 10,
        length: 27,
        lateralStart: -2.2,
        lateralEnd: -1.8,
        heightStart: 0.24,
        heightMid: 0.96,
        heightEnd: 0.55,
      });
      hazards.push(
        { id: baseId + 2, kind: 'boulder', s: sBase + 20, lateral: 1.9, radius: 1.15, length: 2.3, halfWidth: 1.15 },
        { id: baseId + 3, kind: 'boulder', s: sBase + 32, lateral: 0.6, radius: 1.12, length: 2.2, halfWidth: 1.12 }
      );
      powerups.push({
        id: baseId + 4,
        kind: 'nitro_can',
        s: sBase + 6,
        lateral: 1.9,
        height: 0.88,
      });
    } else {
      ramps.push({
        id: baseId + 1,
        kind: 'standard',
        sStart: sBase + 6,
        length: 7.2,
        lateralCenter: -1.8,
        halfWidth: 1.75,
        height: 1.48,
      });
      rails.push({
        id: baseId + 2,
        sStart: sBase + 16,
        length: 25,
        lateralStart: -1.8,
        lateralEnd: 1.2,
        heightStart: 1.3,
        heightMid: 1.85,
        heightEnd: 0.9,
      });
      hazards.push({
        id: baseId + 3,
        kind: 'boulder',
        s: sBase + 28,
        lateral: 2.1,
        radius: 1.2,
        length: 2.4,
        halfWidth: 1.2,
      });
    }
  } else {
    // 'snow' (❄️ 雪山海湾冰坡 — glossy ice sheets, huge snow kickers, long sweeping alpine rails!)
    if (localIdx === 0) {
      hazards.push({
        id: baseId + 1,
        kind: 'ice',
        s: sBase + 20,
        lateral: 0.0,
        radius: 0,
        length: 28,
        halfWidth: 4.3,
      });
      ramps.push({
        id: baseId + 2,
        kind: 'mega',
        sStart: sBase + 18,
        length: 9.6,
        lateralCenter: 1.6,
        halfWidth: 1.95,
        height: 2.48,
      });
      powerups.push({
        id: baseId + 3,
        kind: 'nitro_can',
        s: sBase + 10,
        lateral: 1.6,
        height: 0.88,
      });
    } else if (localIdx === 1) {
      hazards.push({
        id: baseId + 1,
        kind: 'ice',
        s: sBase + 22,
        lateral: -0.4,
        radius: 0,
        length: 26,
        halfWidth: 4.0,
      });
      rails.push({
        id: baseId + 2,
        sStart: sBase + 8,
        length: 30,
        lateralStart: 2.2,
        lateralEnd: -1.4,
        heightStart: 0.24,
        heightMid: 1.05,
        heightEnd: 0.56,
      });
      powerups.push({
        id: baseId + 3,
        kind: 'magnet',
        s: sBase + 23,
        lateral: 0.4,
        height: 1.9,
      });
    } else if (localIdx === 2) {
      hazards.push(
        { id: baseId + 1, kind: 'ice', s: sBase + 22, lateral: 0.0, radius: 0, length: 24, halfWidth: 4.2 },
        { id: baseId + 2, kind: 'boulder', s: sBase + 20, lateral: 2.1, radius: 1.15, length: 2.3, halfWidth: 1.15 },
        { id: baseId + 3, kind: 'boulder', s: sBase + 31, lateral: 0.7, radius: 1.1, length: 2.2, halfWidth: 1.1 }
      );
      walls.push({
        id: baseId + 4,
        sStart: sBase + 10,
        length: 28,
        lateralOuter: -5.85,
        width: 2.4,
        maxHeight: 2.35,
      });
      powerups.push({
        id: baseId + 5,
        kind: 'shield',
        s: sBase + 8,
        lateral: -2.4,
        height: 0.9,
      });
    } else if (localIdx === 3) {
      turbos.push({
        id: baseId + 1,
        sStart: sBase + 2,
        length: 6.5,
        lateral: -1.5,
        halfWidth: 1.4,
      });
      ramps.push({
        id: baseId + 2,
        kind: 'mega',
        sStart: sBase + 10,
        length: 9.2,
        lateralCenter: -1.5,
        halfWidth: 1.85,
        height: 2.35,
      });
      rails.push({
        id: baseId + 3,
        sStart: sBase + 24,
        length: 24,
        lateralStart: -1.4,
        lateralEnd: 1.2,
        heightStart: 1.35,
        heightMid: 1.72,
        heightEnd: 0.8,
      });
    } else {
      hazards.push({
        id: baseId + 1,
        kind: 'ice',
        s: sBase + 20,
        lateral: 0.2,
        radius: 0,
        length: 26,
        halfWidth: 4.4,
      });
      rails.push({
        id: baseId + 2,
        sStart: sBase + 12,
        length: 25,
        lateralStart: -2.1,
        lateralEnd: -1.5,
        heightStart: 0.24,
        heightMid: 0.9,
        heightEnd: 0.5,
      });
      turbos.push({
        id: baseId + 3,
        sStart: sBase + 18,
        length: 6.5,
        lateral: 2.0,
        halfWidth: 1.4,
      });
    }
  }

  const sp: TrackSetpiece = {
    segIndex,
    biomeId,
    sBase,
    ramps,
    rails,
    walls,
    turbos,
    hazards,
    powerups,
  };
  setpieceCache.set(segIndex, sp);
  // Keep cache bounded for infinite runs
  if (setpieceCache.size > 60) {
    const firstKey = setpieceCache.keys().next().value;
    if (firstKey !== undefined) setpieceCache.delete(firstKey);
  }
  return sp;
}

export function sampleRampAt(
  sRaw: number,
  lateral: number
): { ramp: CoastalRamp; height: number; progress: number; slopeDyDs: number } | null {
  const s = wrapTrackS(sRaw);
  const seg = Math.floor((s - 26) / SETPIECE_INTERVAL_M);
  for (let idx = Math.max(0, seg - 1); idx <= seg + 1; idx++) {
    const sp = getSetpieceForSegment(idx);
    if (!sp) continue;
    for (const ramp of sp.ramps) {
      if (s >= ramp.sStart && s <= ramp.sStart + ramp.length) {
        if (Math.abs(lateral - ramp.lateralCenter) <= ramp.halfWidth) {
          const t = (s - ramp.sStart) / ramp.length;
          const h = ramp.height * Math.pow(t, 1.65);
          const slopeDyDs =
            (ramp.height * 1.65 * Math.pow(Math.max(0.02, t), 0.65)) / ramp.length;
          return { ramp, height: h, progress: t, slopeDyDs };
        }
      }
    }
  }
  return null;
}

export function findRailSnapCandidate(
  sRaw: number,
  lateral: number,
  airHeight: number,
  airVelY: number,
  ignoreRailId: number
): { rail: GrindRail; lateral: number; height: number; t: number; slopeDyDs: number } | null {
  const s = wrapTrackS(sRaw);
  const seg = Math.floor((s - 26) / SETPIECE_INTERVAL_M);
  for (let idx = Math.max(0, seg - 1); idx <= seg + 1; idx++) {
    const sp = getSetpieceForSegment(idx);
    if (!sp) continue;
    for (const rail of sp.rails) {
      if (rail.id === ignoreRailId) continue;
      if (s >= rail.sStart - 0.5 && s <= rail.sStart + rail.length - 1.4) {
        const pt = evaluateRailPoint(rail, s);
        const latDist = Math.abs(lateral - pt.lateral);
        const hDiff = airHeight - pt.height;
        const entryAtFront = pt.t < 0.2 && pt.height < 0.55 && airHeight < 0.65 && latDist < 0.92;
        const landingOnRail =
          latDist < 0.98 &&
          ((airVelY <= 1.2 && hDiff >= -0.45 && hDiff <= 0.85) ||
            (airHeight < 0.35 && pt.height < 0.72 && latDist < 0.82));
        if (entryAtFront || landingOnRail) {
          return { rail, ...pt };
        }
      }
    }
  }
  return null;
}

export function sampleBankedWallAt(
  sRaw: number,
  lateral: number
): { wall: BankedWall; height: number; rollAngle: number; wallFrac: number } | null {
  const s = wrapTrackS(sRaw);
  const seg = Math.floor((s - 26) / SETPIECE_INTERVAL_M);
  for (let idx = Math.max(0, seg - 1); idx <= seg + 1; idx++) {
    const sp = getSetpieceForSegment(idx);
    if (!sp) continue;
    for (const wall of sp.walls) {
      if (s >= wall.sStart && s <= wall.sStart + wall.length) {
        const innerEdge = wall.lateralOuter + wall.width;
        if (lateral < innerEdge) {
          const u = Math.max(0, Math.min(1, (innerEdge - lateral) / wall.width));
          const endBlend = Math.min(
            1,
            Math.min((s - wall.sStart) / 2.6, (wall.sStart + wall.length - s) / 2.6)
          );
          const wallFrac = u * endBlend;
          const height = wall.maxHeight * Math.pow(u, 1.45) * endBlend;
          const rollAngle = -wallFrac * 0.74;
          return { wall, height, rollAngle, wallFrac };
        }
      }
    }
  }
  return null;
}

export function sampleTrackInteractionsAt(
  sRaw: number,
  lateral: number,
  airHeight: number,
  smashedBoulderIds: Set<number>,
  collectedPowerupIds: Set<number>
): {
  onSand: boolean;
  onIce: boolean;
  turboPad: TurboPad | null;
  hitBoulder: RoadHazard | null;
  pickupPowerup: PowerupOrb | null;
} {
  const s = wrapTrackS(sRaw);
  let onSand = false;
  let onIce = false;
  let turboPad: TurboPad | null = null;
  let hitBoulder: RoadHazard | null = null;
  let pickupPowerup: PowerupOrb | null = null;

  const seg = Math.floor((s - 26) / SETPIECE_INTERVAL_M);
  for (let idx = Math.max(0, seg - 1); idx <= seg + 1; idx++) {
    const sp = getSetpieceForSegment(idx);
    if (!sp) continue;

    if (airHeight < 0.25) {
      for (const pad of sp.turbos) {
        if (
          s >= pad.sStart &&
          s <= pad.sStart + pad.length &&
          Math.abs(lateral - pad.lateral) <= pad.halfWidth
        ) {
          turboPad = pad;
        }
      }
    }

    for (const hz of sp.hazards) {
      if (hz.kind === 'sand' && airHeight < 0.22) {
        if (
          Math.abs(s - hz.s) <= hz.length * 0.5 &&
          Math.abs(lateral - hz.lateral) <= hz.halfWidth
        ) {
          onSand = true;
        }
      } else if (hz.kind === 'ice' && airHeight < 0.22) {
        if (
          Math.abs(s - hz.s) <= hz.length * 0.5 &&
          Math.abs(lateral - hz.lateral) <= hz.halfWidth
        ) {
          onIce = true;
        }
      } else if (hz.kind === 'boulder' && !smashedBoulderIds.has(hz.id)) {
        // Check 3D clearance so jumping over or grinding above a boulder clears it cleanly!
        if (airHeight < hz.radius * 1.05) {
          const dist = Math.hypot(s - hz.s, lateral - hz.lateral);
          if (dist < hz.radius + 0.34) {
            hitBoulder = hz;
          }
        }
      }
    }

    for (const orb of sp.powerups) {
      if (collectedPowerupIds.has(orb.id)) continue;
      const ds = Math.abs(s - orb.s);
      const dl = Math.abs(lateral - orb.lateral);
      const dh = Math.abs(airHeight + 0.85 - orb.height);
      if (ds < 2.1 && dl < 1.55 && dh < 1.85) {
        pickupPowerup = orb;
      }
    }
  }

  return { onSand, onIce, turboPad, hitBoulder, pickupPowerup };
}

/**
 * Generates an S-curve Sakura Petal Collection Line (6 glowing petals) every ~92m.
 */
export function getPetalLineForSegment(lineIndex: number): PetalOrb[] {
  if (lineIndex < 0) return [];
  if (isCircuitMode()) {
    const maxLine = Math.floor((getActiveLapLength() - 78) / PETAL_LINE_INTERVAL_M);
    if (lineIndex > maxLine) return [];
  }
  const sBase = 48 + lineIndex * PETAL_LINE_INTERVAL_M;
  const count = 6;
  const spacing = 5.2;
  const flip = lineIndex % 2 === 0 ? 1 : -1;
  const orbs: PetalOrb[] = [];
  for (let i = 0; i < count; i++) {
    const phase = (i / (count - 1)) * Math.PI;
    const lateral = Math.sin(phase) * 3.1 * flip - flip * 0.4;
    const h = 0.72 + Math.sin(phase) * 0.25;
    orbs.push({
      id: lineIndex * 16 + i,
      lineId: lineIndex,
      indexInLine: i,
      lineSize: count,
      s: sBase + i * spacing,
      lateral,
      heightOffset: h,
    });
  }
  return orbs;
}
