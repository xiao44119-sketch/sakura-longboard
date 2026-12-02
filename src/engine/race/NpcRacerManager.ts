import * as THREE from 'three';
import {
  DECK_PRESETS,
  OUTFIT_PRESETS,
  type BoardConfig,
  type CombatItemKind,
  type RiderAppearance,
  type TrickId,
} from '../types';
import { DancerRig } from '../animation/DancerRig';
import { LongboardSim } from '../physics/LongboardSim';
import type { FlowPoseState } from '../animation/FlowStateMachine';
import { sampleTrack, type TrackSample } from '../physics/TrackSpline';

export interface NpcRacer {
  id: string;
  name: string;
  color: string;
  rig: DancerRig;
  sim: LongboardSim;
  markerMesh: THREE.Mesh;
  baseSpeed: number;
  preferredLane: number;
  weaveFreq: number;
  weavePhase: number;
  heldItem: CombatItemKind | null;
  itemUseCooldown: number;
  trickTimer: number;
  activeTrick: TrickId | null;
  trickElapsed: number;
  finished: boolean;
  finishTimeSec: number;
}

interface NpcProfile {
  id: string;
  name: string;
  color: string;
  baseSpeed: number;
  lane: number;
  weaveFreq: number;
  board: BoardConfig;
  rider: RiderAppearance;
}

const NPC_PROFILES: NpcProfile[] = [
  {
    id: 'npc_sakura',
    name: '樱吹雪 · 舞神',
    color: '#ff6ba9',
    baseSpeed: 16.4,
    lane: -1.8,
    weaveFreq: 0.55,
    board: {
      shapeId: 'dancer_48',
      deckId: 'sakura_bloom',
      griptapeId: 'sakura_cutout',
      truckId: 'sakura_pink',
      wheelId: 'sakura_72',
    },
    rider: {
      outfitId: 'sakura_cream',
      headgearId: 'sakura_ribbons',
      visorId: 'happy_arcs',
      backgearId: 'scarf',
    },
  },
  {
    id: 'npc_shonan',
    name: '湘南风神 · 速降',
    color: '#38bdf8',
    baseSpeed: 17.1,
    lane: 1.9,
    weaveFreq: 0.42,
    board: {
      shapeId: 'downhill_39',
      deckId: 'shonan_wave',
      griptapeId: 'full_race',
      truckId: 'electric_cyan',
      wheelId: 'cyan_glow',
    },
    rider: {
      outfitId: 'cyber_midnight',
      headgearId: 'cap',
      visorId: 'cyber_bar',
      backgearId: 'minimal',
    },
  },
  {
    id: 'npc_blaze',
    name: '落日赤月 · 平花',
    color: '#fb923c',
    baseSpeed: 16.7,
    lane: 0.2,
    weaveFreq: 0.72,
    board: {
      shapeId: 'freestyle_42',
      deckId: 'crimson_moon',
      griptapeId: 'clear_center',
      truckId: 'stealth_gold',
      wheelId: 'amber_race',
    },
    rider: {
      outfitId: 'sunset_coral',
      headgearId: 'beanie',
      visorId: 'pill_eyes',
      backgearId: 'board_pack',
    },
  },
];

const NPC_TRICKS: TrickId[] = ['cross_step', 'peter_pan', 'bigspin', 'pivot_180', 'aero_grab'];

/**
 * Manages 3 stylized AI rival longboarders for Grand Prix Circuit Races!
 * Uses real customized DancerRigs + simplified track-following kinematics + fair rubber-banding + item usage.
 */
export class NpcRacerManager {
  public readonly group = new THREE.Group();
  public readonly racers: NpcRacer[] = [];
  private active = false;
  private time = 0;
  private readonly tSample: TrackSample = sampleTrack(0);

  private readonly dummyFlow: FlowPoseState = {
    activeTrick: null,
    trickProgress: 0,
    trickTime: 0,
    isSwitch: false,
    stanceBlend: 0,
    isAirborne: false,
    leanBias: 0,
    manualActive: false,
    manualTime: 0,
    lineAutoActive: false,
    comboScore: 0,
    comboMultiplier: 1,
    comboTimerNorm: 0,
    totalScore: 0,
    bestMultiplier: 1,
    linesCompleted: 0,
    lastBeatRating: 'NONE',
  };

  constructor() {
    this.group.name = 'NpcRacersGroup';
    this.group.visible = false;

    for (let i = 0; i < NPC_PROFILES.length; i++) {
      const prof = NPC_PROFILES[i];
      const outfit = OUTFIT_PRESETS.find((o) => o.id === prof.rider.outfitId) ?? OUTFIT_PRESETS[0];
      const deck = DECK_PRESETS.find((d) => d.id === prof.board.deckId) ?? DECK_PRESETS[0];
      const rig = new DancerRig(outfit, deck);
      rig.applyBoardConfig(prof.board);
      rig.applyRiderAppearance(prof.rider);

      // Colored floating diamond chevron above each NPC's helmet so players can track rivals afar!
      const markerMesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22, 0),
        new THREE.MeshBasicMaterial({ color: prof.color })
      );
      markerMesh.position.set(0, 2.22, 0);
      rig.root.add(markerMesh);

      const sim = new LongboardSim();
      this.group.add(rig.root);

      this.racers.push({
        id: prof.id,
        name: prof.name,
        color: prof.color,
        rig,
        sim,
        markerMesh,
        baseSpeed: prof.baseSpeed,
        preferredLane: prof.lane,
        weaveFreq: prof.weaveFreq,
        weavePhase: i * 2.1,
        heldItem: null,
        itemUseCooldown: 3.5 + i * 1.4,
        trickTimer: 2.5 + i * 1.8,
        activeTrick: null,
        trickElapsed: 0,
        finished: false,
        finishTimeSec: 0,
      });
    }
  }

  public setEnabled(enabled: boolean): void {
    this.active = enabled;
    this.group.visible = enabled;
  }

  public resetForRace(): void {
    const startOffsets: [number, number][] = [
      [3.5, -2.4],
      [6.5, 2.2],
      [1.8, 1.9],
    ];
    for (let i = 0; i < this.racers.length; i++) {
      const r = this.racers[i];
      r.sim.reset();
      r.sim.s = startOffsets[i][0];
      r.sim.lateral = startOffsets[i][1];
      r.sim.speed = 12.2;
      r.sim.syncWorldPose();
      r.heldItem = null;
      r.itemUseCooldown = 4.0 + i * 1.5;
      r.trickTimer = 2.4 + i * 1.6;
      r.activeTrick = null;
      r.trickElapsed = 0;
      r.finished = false;
      r.finishTimeSec = 0;
    }
  }

  public update(
    dt: number,
    playerS: number,
    totalRaceDist: number,
    raceElapsedSec: number,
    onNpcUseItem?: (npc: NpcRacer, item: CombatItemKind) => void
  ): void {
    if (!this.active) return;
    this.time += dt;

    for (const r of this.racers) {
      r.markerMesh.rotation.y = this.time * 3.0;
      r.markerMesh.position.y = 2.2 + Math.sin(this.time * 4 + r.weavePhase) * 0.08;

      // Handle NPC bail recovery cleanly
      if (r.sim.isBailing) {
        r.sim.step(dt, { steer: 0, push: false, brake: false, slide: false, manual: false });
        this.dummyFlow.activeTrick = null;
        r.rig.update(dt, r.sim, this.dummyFlow);
        continue;
      }

      sampleTrack(r.sim.s, this.tSample);
      const grade = this.tSample.grade;

      // Fair, exciting arcade rubber-banding so rivals stay competitive without feeling rigged!
      const deltaS = r.sim.s - playerS;
      const rubberMult =
        deltaS > 48
          ? 0.87
          : deltaS > 22
          ? 0.94
          : deltaS < -48
          ? 1.15
          : deltaS < -20
          ? 1.08
          : 1.0;

      // Real uphill/downhill speed curve matching track topography
      const slopeFactor = grade < 0 ? 1.0 + -grade * 2.2 : Math.max(0.74, 1.0 - grade * 1.8);
      const sandPenalty = r.sim.externalSandTimer > 0 ? 0.62 : 1.0;
      const targetSpeed = THREE.MathUtils.clamp(
        r.baseSpeed * rubberMult * slopeFactor * sandPenalty,
        9.2,
        26.2
      );

      if (r.sim.externalSandTimer > 0) {
        r.sim.externalSandTimer = Math.max(0, r.sim.externalSandTimer - dt);
      }

      r.sim.speed += (targetSpeed - r.sim.speed) * Math.min(1, dt * 2.6);
      r.sim.s += r.sim.speed * dt;

      // Smooth carving lane weave
      const targetLat = THREE.MathUtils.clamp(
        r.preferredLane + Math.sin(this.time * r.weaveFreq + r.weavePhase) * 1.9,
        -4.2,
        4.2
      );
      const latErr = targetLat - r.sim.lateral;
      r.sim.lateral += THREE.MathUtils.clamp(latErr * 2.4, -3.2, 3.2) * dt;
      r.sim.lean += (THREE.MathUtils.clamp(latErr * 0.55, -0.9, 0.9) - r.sim.lean) * Math.min(1, dt * 7);
      r.sim.headingOffset = THREE.MathUtils.clamp(latErr * 0.14, -0.35, 0.35);
      r.sim.wheelSpin += (r.sim.speed / 0.036) * dt;
      r.sim.syncWorldPose();

      // Occasional expressive AI tricks!
      r.trickTimer -= dt;
      if (r.activeTrick) {
        r.trickElapsed += dt;
        const p = Math.min(1, r.trickElapsed / 0.95);
        this.dummyFlow.activeTrick = r.activeTrick;
        this.dummyFlow.trickProgress = p;
        if (p >= 1) {
          r.activeTrick = null;
          r.trickElapsed = 0;
        }
      } else {
        this.dummyFlow.activeTrick = null;
        this.dummyFlow.trickProgress = 0;
        if (r.trickTimer <= 0) {
          r.trickTimer = 3.2 + Math.random() * 4.0;
          r.activeTrick = NPC_TRICKS[Math.floor(Math.random() * NPC_TRICKS.length)];
          r.trickElapsed = 0;
        }
      }

      r.rig.update(dt, r.sim, this.dummyFlow);

      // AI item firing logic
      if (r.heldItem) {
        r.itemUseCooldown -= dt;
        if (r.itemUseCooldown <= 0) {
          const item = r.heldItem;
          r.heldItem = null;
          r.itemUseCooldown = 5.0 + Math.random() * 4.0;
          onNpcUseItem?.(r, item);
        }
      }

      if (!r.finished && r.sim.s >= totalRaceDist) {
        r.finished = true;
        r.finishTimeSec = raceElapsedSec;
      }
    }
  }

  public dispose(): void {
    for (const r of this.racers) r.rig.dispose();
  }
}
