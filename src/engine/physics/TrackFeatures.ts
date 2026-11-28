export interface CoastalRamp {
  id: number;
  sStart: number;
  length: number;
  lateralCenter: number;
  halfWidth: number;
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

export const RAMP_INTERVAL_M = 138;
export const PETAL_LINE_INTERVAL_M = 92;

/**
 * Deterministic procedural Coastal Launch Ramp every ~138m.
 * Placed smoothly off-center so players can either charge onto it for Big Air
 * or carve past it gracefully for continuous flatland Dancing!
 */
export function getRampForSegment(segIndex: number): CoastalRamp | null {
  if (segIndex < 1) return null; // Keep first ~138m wide open for smooth cruising start
  const sStart = segIndex * RAMP_INTERVAL_M;
  const side = segIndex % 2 === 1 ? 1.7 : -1.8;
  return {
    id: segIndex,
    sStart,
    length: 7.4,
    lateralCenter: side,
    halfWidth: 1.75,
    height: 1.45,
  };
}

/**
 * Evaluates ramp surface height & slope at (s, lateral).
 * Returns null if outside any ramp footprint.
 */
export function sampleRampAt(
  s: number,
  lateral: number
): { ramp: CoastalRamp; height: number; progress: number; slopeDyDs: number } | null {
  const seg = Math.floor(s / RAMP_INTERVAL_M);
  for (let idx = seg - 1; idx <= seg + 1; idx++) {
    const ramp = getRampForSegment(idx);
    if (!ramp) continue;
    if (s >= ramp.sStart && s <= ramp.sStart + ramp.length) {
      if (Math.abs(lateral - ramp.lateralCenter) <= ramp.halfWidth) {
        const t = (s - ramp.sStart) / ramp.length;
        // Smooth concave kicker curve: h(t) = H * t^1.65
        const h = ramp.height * Math.pow(t, 1.65);
        const slopeDyDs = (ramp.height * 1.65 * Math.pow(Math.max(0.02, t), 0.65)) / ramp.length;
        return { ramp, height: h, progress: t, slopeDyDs };
      }
    }
  }
  return null;
}

/**
 * Generates an S-curve Sakura Petal Collection Line (6 glowing petals) every ~92m,
 * guiding players along an ideal carving & pumping rhythm line!
 */
export function getPetalLineForSegment(lineIndex: number): PetalOrb[] {
  if (lineIndex < 0) return [];
  const sBase = 48 + lineIndex * PETAL_LINE_INTERVAL_M;
  const count = 6;
  const spacing = 5.2;
  const flip = lineIndex % 2 === 0 ? 1 : -1;
  const orbs: PetalOrb[] = [];
  for (let i = 0; i < count; i++) {
    const phase = (i / (count - 1)) * Math.PI;
    const lateral = Math.sin(phase) * 3.1 * flip - flip * 0.4;
    // Slightly elevated arc on center orb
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
