import * as THREE from 'three';
import {
  DECK_PRESETS,
  OUTFIT_PRESETS,
  type BoardConfig,
  type CombatItemKind,
  type GameMode,
  type RiderAppearance,
  type StageId,
  type TrickId,
} from '../types';
import { DancerRig } from '../animation/DancerRig';
import { LongboardSim } from '../physics/LongboardSim';
import type { FlowPoseState } from '../animation/FlowStateMachine';

export interface MpCombatEvent {
  eventId: string;
  shooterId: string;
  shooterName: string;
  item: CombatItemKind;
  s: number;
  lateral: number;
}

export interface RemotePlayerSnapshot {
  id: string;
  name: string;
  color: string;
  mode: GameMode;
  stageId: StageId;
  s: number;
  lateral: number;
  airHeight: number;
  lean: number;
  heading: number;
  speed: number;
  score: number;
  bestLineScore: number;
  activeTrick: TrickId | null;
  trickProgress: number;
  isSliding: boolean;
  isGrinding: boolean;
  isBailing: boolean;
  hasShield: boolean;
  nitroActive: boolean;
  finished: boolean;
  finishTimeSec: number;
  board: BoardConfig;
  rider: RiderAppearance;
  updatedAt: number;
}

export interface RoomPeerInfo {
  id: string;
  name: string;
  color: string;
  score: number;
  bestLineScore: number;
  s: number;
  finished: boolean;
  finishTimeSec: number;
  isSelf: boolean;
}

const PEER_COLORS = ['#38f2ff', '#ff6ba9', '#ffe066', '#4ade80', '#c084fc', '#fb923c'];
const ONLINE_RELAY_PATH = '/api/sakura-room';
const FALLBACK_ONLINE_ORIGIN = 'https://sooty-sigma-44.vercel.app';

function resolveRelayUrl(): string {
  if (typeof window === 'undefined') return '';
  if (window.location.hostname === 'sooty-sigma-44.vercel.app') {
    return `${window.location.origin}${ONLINE_RELAY_PATH}`;
  }
  if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
    return `${FALLBACK_ONLINE_ORIGIN}${ONLINE_RELAY_PATH}`;
  }
  return '';
}

interface RemoteAvatarEntry {
  snapshot: RemotePlayerSnapshot;
  rig: DancerRig;
  sim: LongboardSim;
  marker: THREE.Mesh;
  appliedBoardKey: string;
  appliedRiderKey: string;
}

/**
 * V4.0 Real-Time Multiplayer Room Sync & Remote 3D Skater Avatar Renderer:
 * - Instant zero-latency same-browser multi-tab sync via BroadcastChannel (works offline too!)
 * - Cross-device online sync via lightweight Vercel Room Relay (/api/sakura-room)
 * - Syncs both Race Mode (circuit placement + item sabotage!) and 90s Style / 一条线 Battle Mode!
 */
export class MultiplayerSync {
  public readonly group = new THREE.Group();
  public readonly localId: string;
  public localName = '滑手';
  public localColor: string;
  public roomCode = '';
  public connected = false;
  public onlineActive = false;

  private channel: BroadcastChannel | null = null;
  private readonly peers = new Map<string, RemoteAvatarEntry>();
  private readonly seenEvents = new Set<string>();
  private readonly outboundEvents: MpCombatEvent[] = [];

  private syncAccum = 0;
  private onlineAccum = 0;
  private onlineCooldown = 0;
  private onlineInFlight = false;
  private time = 0;

  private readonly onRemoteItemEvent?: (ev: MpCombatEvent) => void;
  private readonly onPeersChange?: (peers: RoomPeerInfo[]) => void;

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

  constructor(opts: {
    onRemoteItemEvent?: (ev: MpCombatEvent) => void;
    onPeersChange?: (peers: RoomPeerInfo[]) => void;
  } = {}) {
    this.group.name = 'MultiplayerAvatars';
    this.localId = `p_${Math.random().toString(36).slice(2, 9)}`;
    this.localColor = PEER_COLORS[Math.floor(Math.random() * PEER_COLORS.length)];
    this.localName = `社长#${Math.floor(100 + Math.random() * 899)}`;
    this.onRemoteItemEvent = opts.onRemoteItemEvent;
    this.onPeersChange = opts.onPeersChange;
  }

  public joinRoom(code: string, nickname?: string): string {
    this.leaveRoom();
    const clean = (code || String(Math.floor(1000 + Math.random() * 9000)))
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6);
    this.roomCode = clean || '8848';
    if (nickname && nickname.trim()) {
      this.localName = nickname.trim().slice(0, 12);
    }
    this.connected = true;
    this.onlineActive = false;

    // 1. Instant local BroadcastChannel (enables zero-setup local multi-tab testing + offline LAN feel!)
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`sakura_lb_room_${this.roomCode}`);
      this.channel.onmessage = (e) => {
        const msg = e.data as {
          type: 'state' | 'event' | 'leave';
          snapshot?: RemotePlayerSnapshot;
          event?: MpCombatEvent;
          id?: string;
        };
        if (!msg) return;
        if (msg.type === 'state' && msg.snapshot && msg.snapshot.id !== this.localId) {
          this.ingestSnapshot(msg.snapshot);
        } else if (msg.type === 'event' && msg.event && msg.event.shooterId !== this.localId) {
          this.ingestEvent(msg.event);
        } else if (msg.type === 'leave' && msg.id) {
          this.removePeer(msg.id);
        }
      };
    }

    return this.roomCode;
  }

  public leaveRoom(): void {
    if (this.channel) {
      try {
        this.channel.postMessage({ type: 'leave', id: this.localId });
        this.channel.close();
      } catch {
        // ignore
      }
      this.channel = null;
    }
    for (const id of [...this.peers.keys()]) {
      this.removePeer(id);
    }
    this.connected = false;
    this.onlineActive = false;
    this.roomCode = '';
    this.outboundEvents.length = 0;
    this.onPeersChange?.([]);
  }

  public emitCombatEvent(item: CombatItemKind, s: number, lateral: number): void {
    if (!this.connected) return;
    const ev: MpCombatEvent = {
      eventId: `${this.localId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      shooterId: this.localId,
      shooterName: this.localName,
      item,
      s,
      lateral,
    };
    this.seenEvents.add(ev.eventId);
    this.outboundEvents.push(ev);
    try {
      this.channel?.postMessage({ type: 'event', event: ev });
    } catch {
      // ignore
    }
  }

  public getRemoteEntries(): RemoteAvatarEntry[] {
    return [...this.peers.values()];
  }

  public buildPeerList(selfSnapshot: {
    score: number;
    bestLineScore: number;
    s: number;
    finished: boolean;
    finishTimeSec: number;
  }): RoomPeerInfo[] {
    const list: RoomPeerInfo[] = [
      {
        id: this.localId,
        name: this.localName,
        color: this.localColor,
        score: selfSnapshot.score,
        bestLineScore: selfSnapshot.bestLineScore,
        s: selfSnapshot.s,
        finished: selfSnapshot.finished,
        finishTimeSec: selfSnapshot.finishTimeSec,
        isSelf: true,
      },
    ];
    for (const entry of this.peers.values()) {
      const p = entry.snapshot;
      list.push({
        id: p.id,
        name: p.name,
        color: p.color,
        score: p.score,
        bestLineScore: p.bestLineScore,
        s: p.s,
        finished: p.finished,
        finishTimeSec: p.finishTimeSec,
        isSelf: false,
      });
    }
    return list;
  }

  private ingestSnapshot(snap: RemotePlayerSnapshot): void {
    snap.updatedAt = performance.now();
    let entry = this.peers.get(snap.id);
    if (!entry) {
      const outfit = OUTFIT_PRESETS.find((o) => o.id === snap.rider.outfitId) ?? OUTFIT_PRESETS[0];
      const deck = DECK_PRESETS.find((d) => d.id === snap.board.deckId) ?? DECK_PRESETS[0];
      const rig = new DancerRig(outfit, deck);
      const marker = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        new THREE.MeshBasicMaterial({ color: snap.color || '#38f2ff' })
      );
      marker.position.set(0, 2.26, 0);
      rig.root.add(marker);
      const sim = new LongboardSim();
      sim.s = snap.s;
      sim.lateral = snap.lateral;
      sim.airHeight = snap.airHeight;
      sim.syncWorldPose();

      entry = {
        snapshot: snap,
        rig,
        sim,
        marker,
        appliedBoardKey: '',
        appliedRiderKey: '',
      };
      this.peers.set(snap.id, entry);
      this.group.add(rig.root);
    } else {
      entry.snapshot = snap;
    }

    const bKey = JSON.stringify(snap.board);
    if (bKey !== entry.appliedBoardKey) {
      entry.appliedBoardKey = bKey;
      entry.rig.applyBoardConfig(snap.board);
    }
    const rKey = JSON.stringify(snap.rider);
    if (rKey !== entry.appliedRiderKey) {
      entry.appliedRiderKey = rKey;
      entry.rig.applyRiderAppearance(snap.rider);
    }
  }

  private ingestEvent(ev: MpCombatEvent): void {
    if (this.seenEvents.has(ev.eventId)) return;
    this.seenEvents.add(ev.eventId);
    if (this.seenEvents.size > 160) {
      const first = this.seenEvents.values().next().value;
      if (first) this.seenEvents.delete(first);
    }
    this.onRemoteItemEvent?.(ev);
  }

  private removePeer(id: string): void {
    const entry = this.peers.get(id);
    if (!entry) return;
    this.group.remove(entry.rig.root);
    entry.rig.dispose();
    this.peers.delete(id);
  }

  public update(dt: number, localSnapshot: Omit<RemotePlayerSnapshot, 'id' | 'name' | 'color' | 'updatedAt'>): void {
    this.time += dt;
    if (!this.connected) return;

    const fullSnap: RemotePlayerSnapshot = {
      ...localSnapshot,
      id: this.localId,
      name: this.localName,
      color: this.localColor,
      updatedAt: performance.now(),
    };

    // 1. Broadcast local snapshot at 20Hz over BroadcastChannel
    this.syncAccum += dt;
    if (this.syncAccum >= 0.05) {
      this.syncAccum = 0;
      try {
        this.channel?.postMessage({ type: 'state', snapshot: fullSnap });
      } catch {
        // ignore
      }
      this.onPeersChange?.(
        this.buildPeerList({
          score: fullSnap.score,
          bestLineScore: fullSnap.bestLineScore,
          s: fullSnap.s,
          finished: fullSnap.finished,
          finishTimeSec: fullSnap.finishTimeSec,
        })
      );
    }

    // 2. Cross-device Online Relay Heartbeat (~7Hz) when online (smart backoff if unavailable)
    this.onlineAccum += dt;
    if (this.onlineCooldown > 0) this.onlineCooldown = Math.max(0, this.onlineCooldown - dt);
    if (
      this.onlineAccum >= 0.14 &&
      this.onlineCooldown <= 0 &&
      !this.onlineInFlight &&
      typeof navigator !== 'undefined' &&
      navigator.onLine
    ) {
      const url = resolveRelayUrl();
      if (url) {
        this.onlineAccum = 0;
        this.onlineInFlight = true;
        const eventsToSend = this.outboundEvents.splice(0, 6);
        fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            room: this.roomCode,
            player: fullSnap,
            events: eventsToSend,
          }),
        })
          .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
          .then((data: { players?: RemotePlayerSnapshot[]; events?: MpCombatEvent[] } | null) => {
            if (!data || !this.connected) return;
            this.onlineActive = true;
            this.onlineCooldown = 0;
            if (Array.isArray(data.players)) {
              for (const p of data.players) {
                if (p && p.id && p.id !== this.localId) this.ingestSnapshot(p);
              }
            }
            if (Array.isArray(data.events)) {
              for (const ev of data.events) {
                if (ev && ev.shooterId !== this.localId) this.ingestEvent(ev);
              }
            }
          })
          .catch(() => {
            // Silently fall back to BroadcastChannel and back off 8s to keep console clean!
            this.onlineActive = false;
            this.onlineCooldown = 8.0;
          })
          .finally(() => {
            this.onlineInFlight = false;
          });
      }
    }

    // 3. Smoothly interpolate & animate remote 3D skater avatars!
    const nowMs = performance.now();
    for (const [id, entry] of this.peers) {
      if (nowMs - entry.snapshot.updatedAt > 9000) {
        this.removePeer(id);
        continue;
      }
      const snap = entry.snapshot;
      const alpha = 1 - Math.exp(-dt * 12);
      entry.sim.s += (snap.s - entry.sim.s) * alpha;
      entry.sim.lateral += (snap.lateral - entry.sim.lateral) * alpha;
      entry.sim.airHeight += (snap.airHeight - entry.sim.airHeight) * alpha;
      entry.sim.lean += (snap.lean - entry.sim.lean) * alpha;
      entry.sim.headingOffset += (snap.heading - entry.sim.headingOffset) * alpha;
      entry.sim.speed = snap.speed;
      entry.sim.isSliding = snap.isSliding;
      entry.sim.slideBlend = snap.isSliding ? 1 : 0;
      entry.sim.isGrinding = snap.isGrinding;
      entry.sim.isBailing = snap.isBailing;
      entry.sim.hasShield = snap.hasShield;
      entry.sim.nitroActive = snap.nitroActive;
      entry.sim.wheelSpin += (snap.speed / 0.036) * dt;
      entry.sim.syncWorldPose();

      this.dummyFlow.activeTrick = snap.activeTrick;
      this.dummyFlow.trickProgress = snap.trickProgress;
      entry.rig.update(dt, entry.sim, this.dummyFlow);

      entry.marker.rotation.y = this.time * 3.2;
      entry.marker.position.y = 2.26 + Math.sin(this.time * 4.5) * 0.08;
    }
  }

  public dispose(): void {
    this.leaveRoom();
  }
}
