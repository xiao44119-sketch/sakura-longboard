import * as THREE from 'three';
import { BIOME_ORDER, type BiomeId } from '../types';

export const BIOME_LENGTH_M = 340; // Each biome spans ~340m with smooth 55m atmospheric cross-fades!
const TRANSITION_M = 55;

export interface BiomePalette {
  id: BiomeId;
  skyZenith: THREE.Color;
  skyMid: THREE.Color;
  skyHorizon: THREE.Color;
  fogColor: THREE.Color;
  oceanShallow: THREE.Color;
  oceanMid: THREE.Color;
  oceanDeep: THREE.Color;
  roadTint: THREE.Color;
  cliffColor: THREE.Color;
  bluffColor: THREE.Color;
  particleA: THREE.Color;
  particleB: THREE.Color;
  grip: number; // 1.0 crisp asphalt, 0.58 slippery snow/ice
  slopeMult: number; // gravity plunge intensity (canyon = 1.58x!)
  dragMult: number;
}

const PALETTES: Record<BiomeId, BiomePalette> = {
  sakura: {
    id: 'sakura',
    skyZenith: new THREE.Color('#2873e6'),
    skyMid: new THREE.Color('#6bc2fa'),
    skyHorizon: new THREE.Color('#ffd9e0'),
    fogColor: new THREE.Color('#f4dfec'),
    oceanShallow: new THREE.Color('#29c2e0'),
    oceanMid: new THREE.Color('#1a80d9'),
    oceanDeep: new THREE.Color('#144dad'),
    roadTint: new THREE.Color('#ffffff'),
    cliffColor: new THREE.Color('#58b368'),
    bluffColor: new THREE.Color('#d7c3a8'),
    particleA: new THREE.Color('#ff8fb8'),
    particleB: new THREE.Color('#ffe8f3'),
    grip: 1.0,
    slopeMult: 1.05,
    dragMult: 1.0,
  },
  beach: {
    id: 'beach',
    skyZenith: new THREE.Color('#3b4db8'),
    skyMid: new THREE.Color('#ff8e72'),
    skyHorizon: new THREE.Color('#ffe09e'),
    fogColor: new THREE.Color('#ffe2be'),
    oceanShallow: new THREE.Color('#24d1c2'),
    oceanMid: new THREE.Color('#1c7cb8'),
    oceanDeep: new THREE.Color('#1f3b82'),
    roadTint: new THREE.Color('#fff0db'),
    cliffColor: new THREE.Color('#e6c281'),
    bluffColor: new THREE.Color('#f2d08f'),
    particleA: new THREE.Color('#ffd480'),
    particleB: new THREE.Color('#fff2cc'),
    grip: 0.9,
    slopeMult: 1.0,
    dragMult: 1.05,
  },
  canyon: {
    id: 'canyon',
    skyZenith: new THREE.Color('#1e2d6e'),
    skyMid: new THREE.Color('#d95b5b'),
    skyHorizon: new THREE.Color('#ffb87a'),
    fogColor: new THREE.Color('#f0c2a8'),
    oceanShallow: new THREE.Color('#1c99a6'),
    oceanMid: new THREE.Color('#17588c'),
    oceanDeep: new THREE.Color('#122a5c'),
    roadTint: new THREE.Color('#e3d3cc'),
    cliffColor: new THREE.Color('#b85c42'),
    bluffColor: new THREE.Color('#8a4b3c'),
    particleA: new THREE.Color('#ff9d5c'),
    particleB: new THREE.Color('#ffd1a6'),
    grip: 1.06,
    slopeMult: 1.58, // Thrilling steep cliffside canyon plunge!
    dragMult: 0.92,
  },
  snow: {
    id: 'snow',
    skyZenith: new THREE.Color('#163f94'),
    skyMid: new THREE.Color('#5cb2f2'),
    skyHorizon: new THREE.Color('#c2e4ff'),
    fogColor: new THREE.Color('#cfe8fc'),
    oceanShallow: new THREE.Color('#32bce3'),
    oceanMid: new THREE.Color('#1b68bd'),
    oceanDeep: new THREE.Color('#123273'),
    roadTint: new THREE.Color('#d2e8ff'),
    cliffColor: new THREE.Color('#e6f2fc'),
    bluffColor: new THREE.Color('#accbe6'),
    particleA: new THREE.Color('#ffffff'),
    particleB: new THREE.Color('#cceeff'),
    grip: 0.58, // Glossy icy alpine drift feel!
    slopeMult: 1.38,
    dragMult: 0.84, // Ultra-fast alpine snow glide!
  },
};

export interface BiomeSample {
  primaryId: BiomeId;
  skyZenith: THREE.Color;
  skyMid: THREE.Color;
  skyHorizon: THREE.Color;
  fogColor: THREE.Color;
  oceanShallow: THREE.Color;
  oceanMid: THREE.Color;
  oceanDeep: THREE.Color;
  roadTint: THREE.Color;
  cliffColor: THREE.Color;
  bluffColor: THREE.Color;
  particleA: THREE.Color;
  particleB: THREE.Color;
  grip: number;
  slopeMult: number;
  dragMult: number;
}

let lockedBiomeOverride: BiomeId | null = null;

export function setBiomeOverride(biomeId: BiomeId | null): void {
  lockedBiomeOverride = biomeId;
}

export function getBiomeIdAt(s: number): BiomeId {
  if (lockedBiomeOverride) return lockedBiomeOverride;
  const safeS = Math.max(0, s);
  const idx = Math.floor(safeS / BIOME_LENGTH_M) % BIOME_ORDER.length;
  return BIOME_ORDER[idx];
}

export function getBiomeStartS(biomeId: BiomeId): number {
  const idx = BIOME_ORDER.indexOf(biomeId);
  return Math.max(0, idx) * BIOME_LENGTH_M + 12;
}

export function createBiomeSample(): BiomeSample {
  const p = PALETTES.sakura;
  return {
    primaryId: 'sakura',
    skyZenith: p.skyZenith.clone(),
    skyMid: p.skyMid.clone(),
    skyHorizon: p.skyHorizon.clone(),
    fogColor: p.fogColor.clone(),
    oceanShallow: p.oceanShallow.clone(),
    oceanMid: p.oceanMid.clone(),
    oceanDeep: p.oceanDeep.clone(),
    roadTint: p.roadTint.clone(),
    cliffColor: p.cliffColor.clone(),
    bluffColor: p.bluffColor.clone(),
    particleA: p.particleA.clone(),
    particleB: p.particleB.clone(),
    grip: p.grip,
    slopeMult: p.slopeMult,
    dragMult: p.dragMult,
  };
}

/**
 * Smoothly blends all visual & physical parameters across biome transitions.
 */
export function sampleBiome(s: number, out: BiomeSample): BiomeSample {
  if (lockedBiomeOverride) {
    const p = PALETTES[lockedBiomeOverride];
    out.primaryId = p.id;
    out.skyZenith.copy(p.skyZenith);
    out.skyMid.copy(p.skyMid);
    out.skyHorizon.copy(p.skyHorizon);
    out.fogColor.copy(p.fogColor);
    out.oceanShallow.copy(p.oceanShallow);
    out.oceanMid.copy(p.oceanMid);
    out.oceanDeep.copy(p.oceanDeep);
    out.roadTint.copy(p.roadTint);
    out.cliffColor.copy(p.cliffColor);
    out.bluffColor.copy(p.bluffColor);
    out.particleA.copy(p.particleA);
    out.particleB.copy(p.particleB);
    out.grip = p.grip;
    out.slopeMult = p.slopeMult;
    out.dragMult = p.dragMult;
    return out;
  }

  const safeS = Math.max(0, s);
  const seg = Math.floor(safeS / BIOME_LENGTH_M);
  const localS = safeS - seg * BIOME_LENGTH_M;

  const curId = BIOME_ORDER[seg % BIOME_ORDER.length];
  const nextId = BIOME_ORDER[(seg + 1) % BIOME_ORDER.length];
  const a = PALETTES[curId];
  const b = PALETTES[nextId];

  const blendStart = BIOME_LENGTH_M - TRANSITION_M;
  const rawT = localS > blendStart ? (localS - blendStart) / TRANSITION_M : 0;
  const t = rawT * rawT * (3 - 2 * rawT);

  out.primaryId = t > 0.5 ? nextId : curId;
  out.skyZenith.copy(a.skyZenith).lerp(b.skyZenith, t);
  out.skyMid.copy(a.skyMid).lerp(b.skyMid, t);
  out.skyHorizon.copy(a.skyHorizon).lerp(b.skyHorizon, t);
  out.fogColor.copy(a.fogColor).lerp(b.fogColor, t);
  out.oceanShallow.copy(a.oceanShallow).lerp(b.oceanShallow, t);
  out.oceanMid.copy(a.oceanMid).lerp(b.oceanMid, t);
  out.oceanDeep.copy(a.oceanDeep).lerp(b.oceanDeep, t);
  out.roadTint.copy(a.roadTint).lerp(b.roadTint, t);
  out.cliffColor.copy(a.cliffColor).lerp(b.cliffColor, t);
  out.bluffColor.copy(a.bluffColor).lerp(b.bluffColor, t);
  out.particleA.copy(a.particleA).lerp(b.particleA, t);
  out.particleB.copy(a.particleB).lerp(b.particleB, t);
  out.grip = THREE.MathUtils.lerp(a.grip, b.grip, t);
  out.slopeMult = THREE.MathUtils.lerp(a.slopeMult, b.slopeMult, t);
  out.dragMult = THREE.MathUtils.lerp(a.dragMult, b.dragMult, t);

  return out;
}
