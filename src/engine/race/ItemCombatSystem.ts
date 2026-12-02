import * as THREE from 'three';
import {
  COMBAT_ITEM_DEFS,
  type CombatItemKind,
} from '../types';
import { getCircuitItemBoxes, sampleRampAt, type ItemBoxSpot } from '../physics/TrackFeatures';
import { isCircuitMode, trackToWorld, wrapTrackS } from '../physics/TrackSpline';
import { addInkOutline, createCelMaterial } from '../rendering/ToonMaterials';

export interface CombatTargetRef {
  id: string;
  name: string;
  isPlayer: boolean;
  s: number;
  lateral: number;
  airHeight: number;
  hasShield: boolean;
  nitroActive: boolean;
  isBailing: boolean;
  onHitMissile: (attackerName: string) => void;
  onHitBoulder: () => void;
  onHitSand: () => void;
  onHitEmp: (attackerName: string) => void;
  onShieldDeflect: (label: string) => void;
}

interface ActiveBox {
  spot: ItemBoxSpot;
  mesh: THREE.Group;
  cooldown: number;
}

interface HomingMissile {
  shooterId: string;
  shooterName: string;
  targetId: string;
  s: number;
  lateral: number;
  life: number;
  mesh: THREE.Group;
}

interface DroppedTrap {
  shooterId: string;
  kind: 'boulder' | 'sand';
  s: number; // wrapped track s!
  lateral: number;
  life: number;
  armDelay: number; // brief delay so shooter doesn't hit their own trap
  mesh: THREE.Object3D;
}

interface EmpRing {
  origin: THREE.Vector3;
  radius: number;
  maxRadius: number;
  mesh: THREE.Mesh;
}

const ALL_ITEMS: CombatItemKind[] = [
  'sakura_missile',
  'drop_boulder',
  'sand_trap',
  'emp_pulse',
  'combat_shield',
];

/**
 * V4.0 Mario-Kart-Style Longboard Combat Item System:
 * - Glowing floating "?" Item Boxes on Circuit Tracks (respawn every 4.5s)
 * - 5 Interactive Sabotage & Defense Items:
 *   1. Homing Sakura Cyclone Missile (tracks rival ahead with incoming lock-on alert!)
 *   2. Dropped Boulder Trap (trips chasing rivals, smashable with Nitro/Shield!)
 *   3. Dropped Sand Slick (drags chasing rivals!)
 *   4. EMP Shockwave Pulse (expanding cyan ring zapping rivals within 15m!)
 *   5. Sakura Aegis Shield (counters incoming missiles & boulders!)
 */
export class ItemCombatSystem {
  public readonly group = new THREE.Group();
  private enabled = false;
  private boxes: ActiveBox[] = [];
  private missiles: HomingMissile[] = [];
  private traps: DroppedTrap[] = [];
  private empRings: EmpRing[] = [];
  private time = 0;

  private readonly boxOuterMat = new THREE.MeshBasicMaterial({
    color: '#ffe066',
    transparent: true,
    opacity: 0.72,
  });
  private readonly boxWireMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    wireframe: true,
  });
  private readonly boxCoreMat = new THREE.MeshBasicMaterial({ color: '#ff5ca8' });
  private readonly trapRockMat = createCelMaterial({ color: '#8f523d' });
  private readonly trapSandMat = createCelMaterial({
    color: '#facc15',
    transparent: true,
    opacity: 0.84,
    side: THREE.DoubleSide,
  });
  private readonly tmpPos = new THREE.Vector3();

  constructor() {
    this.group.name = 'ItemCombatSystem';
    this.group.visible = false;
  }

  public configure(enabled: boolean): void {
    this.enabled = enabled && isCircuitMode();
    this.group.visible = this.enabled;
    this.clearDynamic();
    this.rebuildBoxes();
  }

  private clearDynamic(): void {
    for (const m of this.missiles) this.group.remove(m.mesh);
    this.missiles = [];
    for (const t of this.traps) this.group.remove(t.mesh);
    this.traps = [];
    for (const r of this.empRings) this.group.remove(r.mesh);
    this.empRings = [];
  }

  private rebuildBoxes(): void {
    for (const b of this.boxes) this.group.remove(b.mesh);
    this.boxes = [];
    if (!this.enabled) return;

    const spots = getCircuitItemBoxes();
    for (const spot of spots) {
      const g = new THREE.Group();
      const cube = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.86, 0.86), this.boxOuterMat);
      const wire = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.92), this.boxWireMat);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), this.boxCoreMat);
      g.add(cube, wire, core);
      const rampLift = sampleRampAt(spot.s, spot.lateral)?.height ?? 0;
      trackToWorld(spot.s, spot.lateral, spot.height + rampLift, g.position);
      this.group.add(g);
      this.boxes.push({ spot, mesh: g, cooldown: 0 });
    }
  }

  public rollItemForRank(rank: number, totalRacers: number): CombatItemKind {
    // Trailing racers slightly favor offensive catch-up items; leaders favor defensive/rear traps!
    const r = Math.random();
    if (rank === 1 && totalRacers > 1) {
      if (r < 0.34) return 'drop_boulder';
      if (r < 0.62) return 'sand_trap';
      if (r < 0.86) return 'combat_shield';
      return 'emp_pulse';
    }
    if (rank >= totalRacers && totalRacers > 1) {
      if (r < 0.45) return 'sakura_missile';
      if (r < 0.72) return 'emp_pulse';
      if (r < 0.88) return 'combat_shield';
      return 'drop_boulder';
    }
    return ALL_ITEMS[Math.floor(r * ALL_ITEMS.length)];
  }

  /**
   * Fires a Combat Item from a shooter (Player, NPC, or Remote Multiplayer friend)!
   */
  public fireItem(
    kind: CombatItemKind,
    shooter: CombatTargetRef,
    allTargets: CombatTargetRef[]
  ): { empHits: number; missileTargetName?: string } {
    if (!this.enabled) return { empHits: 0 };

    if (kind === 'sakura_missile') {
      // Lock onto closest rival ahead (or closest rival overall if in 1st!)
      const candidates = allTargets.filter((t) => t.id !== shooter.id);
      const ahead = candidates
        .filter((t) => t.s > shooter.s)
        .sort((a, b) => a.s - b.s);
      const target = ahead[0] ?? candidates.sort((a, b) => Math.abs(a.s - shooter.s) - Math.abs(b.s - shooter.s))[0];
      if (!target) return { empHits: 0 };

      const g = new THREE.Group();
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.38, 1),
        new THREE.MeshBasicMaterial({ color: '#ff4fa8' })
      );
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.08, 6, 18),
        new THREE.MeshBasicMaterial({ color: '#ffe066' })
      );
      ring.rotation.x = Math.PI * 0.5;
      g.add(orb, ring);
      trackToWorld(shooter.s + 2.0, shooter.lateral, 0.95, g.position);
      this.group.add(g);

      this.missiles.push({
        shooterId: shooter.id,
        shooterName: shooter.name,
        targetId: target.id,
        s: shooter.s + 2.0,
        lateral: shooter.lateral,
        life: 6.5,
        mesh: g,
      });
      return { empHits: 0, missileTargetName: target.name };
    }

    if (kind === 'drop_boulder') {
      const dropS = wrapTrackS(shooter.s - 2.6);
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), this.trapRockMat);
      rock.scale.set(1.05, 0.82, 0.95);
      addInkOutline(rock, 0.04, '#1b1426');
      trackToWorld(dropS, shooter.lateral, 0.6, rock.position);
      this.group.add(rock);
      this.traps.push({
        shooterId: shooter.id,
        kind: 'boulder',
        s: dropS,
        lateral: shooter.lateral,
        life: 24,
        armDelay: 0.45,
        mesh: rock,
      });
      return { empHits: 0 };
    }

    if (kind === 'sand_trap') {
      const dropS = wrapTrackS(shooter.s - 3.0);
      const slick = new THREE.Mesh(new THREE.CircleGeometry(2.35, 16), this.trapSandMat);
      slick.rotation.x = -Math.PI * 0.5;
      trackToWorld(dropS, shooter.lateral, 0.06, slick.position);
      this.group.add(slick);
      this.traps.push({
        shooterId: shooter.id,
        kind: 'sand',
        s: dropS,
        lateral: shooter.lateral,
        life: 20,
        armDelay: 0.45,
        mesh: slick,
      });
      return { empHits: 0 };
    }

    if (kind === 'emp_pulse') {
      const origin = trackToWorld(shooter.s, shooter.lateral, 0.65, new THREE.Vector3());
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.0, 0.14, 8, 28),
        new THREE.MeshBasicMaterial({
          color: '#22f2ff',
          transparent: true,
          opacity: 0.9,
        })
      );
      ring.rotation.x = Math.PI * 0.5;
      ring.position.copy(origin);
      this.group.add(ring);
      this.empRings.push({ origin, radius: 1.0, maxRadius: 16.0, mesh: ring });

      let empHits = 0;
      for (const t of allTargets) {
        if (t.id === shooter.id) continue;
        if (Math.abs(t.s - shooter.s) < 16.5) {
          if (t.hasShield) {
            t.onShieldDeflect('🛡️ 护盾抵消电磁脉冲!');
          } else {
            t.onHitEmp(shooter.name);
            empHits++;
          }
        }
      }
      return { empHits };
    }

    // combat_shield handled directly on caller
    return { empHits: 0 };
  }

  public update(
    dt: number,
    allTargets: CombatTargetRef[],
    onBoxPickup: (target: CombatTargetRef, item: CombatItemKind) => void
  ): { incomingThreat: boolean; incomingThreatLabel: string } {
    this.time += dt;
    if (!this.enabled) return { incomingThreat: false, incomingThreatLabel: '' };

    // 1. Animate & check Item Boxes
    for (const b of this.boxes) {
      if (b.cooldown > 0) {
        b.cooldown -= dt;
        b.mesh.visible = b.cooldown <= 0;
        continue;
      }
      b.mesh.visible = true;
      b.mesh.rotation.y = this.time * 2.2 + b.spot.id;
      b.mesh.rotation.x = Math.sin(this.time * 2.6 + b.spot.id) * 0.32;

      for (let idx = 0; idx < allTargets.length; idx++) {
        const t = allTargets[idx];
        const ts = wrapTrackS(t.s);
        if (Math.abs(ts - b.spot.s) < 1.9 && Math.abs(t.lateral - b.spot.lateral) < 1.45 && t.airHeight < 1.8) {
          b.cooldown = 4.5;
          b.mesh.visible = false;
          const rolled = this.rollItemForRank(idx + 1, allTargets.length);
          onBoxPickup(t, rolled);
          break;
        }
      }
    }

    // 2. Update Homing Sakura Cyclone Missiles
    let incomingThreat = false;
    let incomingThreatLabel = '';
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.life -= dt;
      const target = allTargets.find((t) => t.id === m.targetId);
      if (!target || m.life <= 0) {
        this.group.remove(m.mesh);
        this.missiles.splice(i, 1);
        continue;
      }

      const dir = target.s >= m.s ? 1 : -1;
      const chaseSpeed = 36.0;
      m.s += dir * chaseSpeed * dt;
      m.lateral += (target.lateral - m.lateral) * Math.min(1, dt * 8.5);
      trackToWorld(m.s, m.lateral, 0.95, m.mesh.position);
      m.mesh.rotation.y = this.time * 9.0;

      const distS = Math.abs(target.s - m.s);
      if (target.isPlayer && distS < 42) {
        incomingThreat = true;
        incomingThreatLabel = `⚠️ ${m.shooterName} 的 ${COMBAT_ITEM_DEFS.sakura_missile.icon} 追踪弹锁定 (${Math.round(distS)}m)!`;
      }

      if (distS < 1.65 && Math.abs(target.lateral - m.lateral) < 1.35) {
        if (target.airHeight > 1.75) {
          // Stylish jump dodge right over the missile!
          continue;
        }
        if (target.hasShield) {
          target.onShieldDeflect(`🛡️ 护盾弹飞 ${m.shooterName} 的追踪弹!`);
        } else {
          target.onHitMissile(m.shooterName);
        }
        this.group.remove(m.mesh);
        this.missiles.splice(i, 1);
      }
    }

    // 3. Update Dropped Boulder & Sand Traps
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const tr = this.traps[i];
      tr.life -= dt;
      if (tr.armDelay > 0) tr.armDelay -= dt;
      if (tr.life <= 0) {
        this.group.remove(tr.mesh);
        this.traps.splice(i, 1);
        continue;
      }
      if (tr.armDelay > 0) continue;

      let destroyed = false;
      for (const t of allTargets) {
        if (t.isBailing) continue;
        const ts = wrapTrackS(t.s);
        const ds = Math.abs(ts - tr.s);
        const dl = Math.abs(t.lateral - tr.lateral);
        if (tr.kind === 'boulder' && ds < 1.35 && dl < 1.25 && t.airHeight < 1.05) {
          if (t.nitroActive || t.hasShield) {
            t.onShieldDeflect(t.nitroActive ? '💥 氮气撞碎路障陷阱!' : '🛡️ 护盾撞碎落石陷阱!');
          } else {
            t.onHitBoulder();
          }
          destroyed = true;
          break;
        } else if (tr.kind === 'sand' && ds < 2.2 && dl < 2.2 && t.airHeight < 0.25) {
          t.onHitSand();
        }
      }
      if (destroyed) {
        this.group.remove(tr.mesh);
        this.traps.splice(i, 1);
      }
    }

    // 4. Expand & fade EMP Rings
    for (let i = this.empRings.length - 1; i >= 0; i--) {
      const er = this.empRings[i];
      er.radius += dt * 34;
      er.mesh.scale.setScalar(er.radius);
      const mat = er.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 1 - er.radius / er.maxRadius);
      if (er.radius >= er.maxRadius) {
        this.group.remove(er.mesh);
        this.empRings.splice(i, 1);
      }
    }

    void this.tmpPos;
    return { incomingThreat, incomingThreatLabel };
  }
}
