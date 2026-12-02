import * as THREE from 'three';
import {
  addInkOutline,
  createAnimeOceanMaterial,
  createAnimeSkyMaterial,
  createCelMaterial,
  createCoastalRoadTexture,
  createTurboPadTexture,
} from '../rendering/ToonMaterials';
import {
  getActiveLapLength,
  isCircuitMode,
  ROAD_HALF_WIDTH,
  sampleTrack,
  wrapTrackS,
  type TrackSample,
} from '../physics/TrackSpline';
import {
  evaluateRailPoint,
  getPetalLineForSegment,
  getSetpieceForSegment,
  PETAL_LINE_INTERVAL_M,
  SETPIECE_INTERVAL_M,
  type BankedWall,
  type CoastalRamp,
  type GrindRail,
  type PowerupOrb,
  type RoadHazard,
  type TurboPad,
} from '../physics/TrackFeatures';
import { getBiomeIdAt, type BiomeSample } from './BiomeSystem';

const CHUNK_LEN = 26;
const CHUNK_SUBDIV = 10;
const CHUNK_COUNT = 14; // 364m of endless coastal highway

interface RoadChunk {
  index: number;
  group: THREE.Group;
  roadGeo: THREE.BufferGeometry;
  cliffGeo: THREE.BufferGeometry;
  bluffGeo: THREE.BufferGeometry;
  guardrailTopGeo: THREE.BufferGeometry;
  propsGroup: THREE.Group;
}

interface PetalParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotSpeed: THREE.Vector3;
  scale: number;
  phase: number;
  burstLife: number;
}

interface FxParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  life: number;
  maxLife: number;
  scale: number;
}

/**
 * Endless Streaming V3.0 Grand Coastal Odyssey World:
 * - 4 Seamlessly Interpolated Biomes (Sakura Coast / Golden Sunset Beach / Red Canyon / Alpine Snow)
 * - Biome-tailored trees & landmarks (Sakura, Palms, Canyon Spires, Snow Pines, Torii)
 * - 50-50 Metallic Grind Rails, Standard & Mega Kickers, 40deg Banked Wallrides, Neon Turbo Pads
 * - Boulders (destructible!), Golden Sand Drifts, Glossy Ice Sheets, & Spinning Powerup Orbs
 * - Dual-color Nitro Flame Plume, Rail Metal Spark Fountain, & Exploding Rock Debris VFX
 */
export class SakuraCoastWorld {
  public readonly group = new THREE.Group();
  public readonly sunDirection = new THREE.Vector3(0.68, 0.44, -0.58).normalize();

  private readonly skyMesh: THREE.Mesh;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly oceanMesh: THREE.Mesh;
  private readonly oceanMat: THREE.ShaderMaterial;
  private readonly distantScenery = new THREE.Group();

  private readonly roadTex: THREE.CanvasTexture;
  private readonly turboTex: THREE.CanvasTexture;
  private readonly roadMat: THREE.MeshToonMaterial;
  private readonly cliffMat: THREE.MeshToonMaterial;
  private readonly bluffMat: THREE.MeshToonMaterial;
  private readonly railMat: THREE.MeshToonMaterial;
  private readonly trunkMat: THREE.MeshToonMaterial;
  private readonly sakuraMats: THREE.MeshToonMaterial[];
  private readonly palmLeafMat: THREE.MeshToonMaterial;
  private readonly pineLeafMat: THREE.MeshToonMaterial;
  private readonly snowCapMat: THREE.MeshToonMaterial;
  private readonly canyonRockMat: THREE.MeshToonMaterial;
  private readonly poleMat: THREE.MeshToonMaterial;
  private readonly mirrorOrangeMat: THREE.MeshToonMaterial;
  private readonly woodMat: THREE.MeshToonMaterial;
  private readonly toriiRedMat: THREE.MeshToonMaterial;
  private readonly hazardYellowMat: THREE.MeshToonMaterial;

  // Setpiece materials
  private readonly rampSurfaceMat: THREE.MeshToonMaterial;
  private readonly rampSideMat: THREE.MeshToonMaterial;
  private readonly megaSideMat: THREE.MeshToonMaterial;
  private readonly grindMetalMat: THREE.MeshToonMaterial;
  private readonly grindGlowMat: THREE.MeshBasicMaterial;
  private readonly wallSurfaceMat: THREE.MeshToonMaterial;
  private readonly wallStripeMat: THREE.MeshBasicMaterial;
  private readonly turboMat: THREE.MeshBasicMaterial;
  private readonly sandMat: THREE.MeshToonMaterial;
  private readonly iceMat: THREE.MeshToonMaterial;
  private readonly boulderMat: THREE.MeshToonMaterial;
  private readonly powerupMats: Record<'shield' | 'magnet' | 'nitro_can', THREE.MeshBasicMaterial>;

  private readonly chunks: RoadChunk[] = [];
  private readonly circuitChunks: RoadChunk[] = [];
  private readonly circuitLandmarksGroup = new THREE.Group();
  private activeMinChunk = -9999;
  private isBuiltForCircuit = false;

  // Ambient weather particles (Sakura petals -> Beach gold motes -> Canyon embers -> Snowflakes!)
  private readonly petalCount = 720;
  private readonly petalMesh: THREE.InstancedMesh;
  private readonly petalMat: THREE.MeshBasicMaterial;
  private readonly petals: PetalParticle[] = [];
  private readonly dummyObj = new THREE.Object3D();

  // Coleman Slide & 50-50 Rail Grind Sparks
  private readonly sparkCount = 220;
  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly sparks: FxParticle[] = [];

  // Nitro Dual-Color Flame Plume (Hot Pink & Electric Cyan)
  private readonly flameCount = 120;
  private readonly flameMesh: THREE.InstancedMesh;
  private readonly flames: FxParticle[] = [];

  // Exploding Boulder Smash Debris
  private readonly debrisCount = 90;
  private readonly debrisMesh: THREE.InstancedMesh;
  private readonly debris: FxParticle[] = [];

  // Streaming Setpieces & Collectibles
  private readonly setpieceGroup = new THREE.Group();
  private readonly renderedSetpieces = new Map<number, THREE.Group>();
  private readonly boulderMeshes = new Map<number, THREE.Object3D>();
  private readonly powerupMeshes = new Map<
    number,
    { mesh: THREE.Group; baseY: number; phase: number; segIndex: number }
  >();

  private readonly collectGroup = new THREE.Group();
  private readonly orbMeshes = new Map<number, { mesh: THREE.Group; basePos: THREE.Vector3; phase: number }>();
  private renderedPetalLines = new Set<number>();
  private readonly orbRingGeo = new THREE.TorusGeometry(0.46, 0.085, 8, 20);
  private readonly orbCoreGeo = new THREE.OctahedronGeometry(0.22, 0);
  private readonly orbRingMat = new THREE.MeshBasicMaterial({ color: '#ff96d0' });
  private readonly orbCoreMat = new THREE.MeshBasicMaterial({ color: '#fff3a8' });

  // Dynamic rear-wheel Flow Ribbons
  private readonly trailPoints = 36;
  private readonly trailLHistory: THREE.Vector3[] = [];
  private readonly trailRHistory: THREE.Vector3[] = [];
  private readonly trailGeoL: THREE.BufferGeometry;
  private readonly trailGeoR: THREE.BufferGeometry;
  private readonly trailMat: THREE.MeshBasicMaterial;
  private readonly trailMeshL: THREE.Mesh;
  private readonly trailMeshR: THREE.Mesh;

  private readonly sSample: TrackSample = sampleTrack(0);
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpVec2 = new THREE.Vector3();
  private time = 0;

  constructor() {
    this.group.name = 'SakuraCoastWorld';

    // 1. Anime Sky Dome
    this.skyMat = createAnimeSkyMaterial(this.sunDirection);
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(750, 28, 20), this.skyMat);
    this.skyMesh.frustumCulled = false;
    this.group.add(this.skyMesh);

    // 2. Sparkling Anime Ocean
    this.oceanMat = createAnimeOceanMaterial(this.sunDirection);
    const oceanGeo = new THREE.PlaneGeometry(1100, 1100, 56, 56);
    oceanGeo.rotateX(-Math.PI / 2);
    this.oceanMesh = new THREE.Mesh(oceanGeo, this.oceanMat);
    this.oceanMesh.receiveShadow = false;
    this.group.add(this.oceanMesh);

    // 3. Shared Stylized Materials
    this.roadTex = createCoastalRoadTexture();
    this.turboTex = createTurboPadTexture();
    this.roadMat = createCelMaterial({ color: 0xffffff, map: this.roadTex });
    this.cliffMat = createCelMaterial({ color: '#58b368' });
    this.bluffMat = createCelMaterial({ color: '#d7c3a8' });
    this.railMat = createCelMaterial({ color: '#f4f7fc', side: THREE.DoubleSide });
    this.trunkMat = createCelMaterial({ color: '#5b4048' });
    this.sakuraMats = [
      createCelMaterial({ color: '#ff8fb8' }),
      createCelMaterial({ color: '#ffb7d5' }),
      createCelMaterial({ color: '#ffd9eb' }),
    ];
    this.palmLeafMat = createCelMaterial({ color: '#38b56b', side: THREE.DoubleSide });
    this.pineLeafMat = createCelMaterial({ color: '#2b6a64' });
    this.snowCapMat = createCelMaterial({ color: '#f2f9ff' });
    this.canyonRockMat = createCelMaterial({ color: '#c45d43' });
    this.poleMat = createCelMaterial({ color: '#d4dce8' });
    this.mirrorOrangeMat = createCelMaterial({ color: '#ff7a2f' });
    this.woodMat = createCelMaterial({ color: '#9c6848' });
    this.toriiRedMat = createCelMaterial({ color: '#e64545' });
    this.hazardYellowMat = createCelMaterial({ color: '#facc15' });

    // Setpiece materials
    this.rampSurfaceMat = createCelMaterial({ color: '#f4c794' });
    this.rampSideMat = createCelMaterial({ color: '#ff6ba9' });
    this.megaSideMat = createCelMaterial({ color: '#0ea5e9' });
    this.grindMetalMat = createCelMaterial({ color: '#e2ecf8' });
    this.grindGlowMat = new THREE.MeshBasicMaterial({ color: '#38f2ff' });
    this.wallSurfaceMat = createCelMaterial({ color: '#e5d4c0', side: THREE.DoubleSide });
    this.wallStripeMat = new THREE.MeshBasicMaterial({ color: '#ff6ba9', side: THREE.DoubleSide });
    this.turboMat = new THREE.MeshBasicMaterial({ map: this.turboTex });
    this.sandMat = createCelMaterial({ color: '#f2c97d', side: THREE.DoubleSide });
    this.iceMat = createCelMaterial({
      color: '#a8e6ff',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    });
    this.boulderMat = createCelMaterial({ color: '#7d6c68' });
    this.powerupMats = {
      shield: new THREE.MeshBasicMaterial({ color: '#ff79c6' }),
      magnet: new THREE.MeshBasicMaterial({ color: '#ffd166' }),
      nitro_can: new THREE.MeshBasicMaterial({ color: '#22f2ff' }),
    };

    this.group.add(this.setpieceGroup, this.collectGroup, this.circuitLandmarksGroup);

    // 4. Distant Enoshima-inspired coastal island, lighthouse & sailboats
    this.buildDistantScenery();

    // 5. Pool of recyclable coastal road chunks
    for (let i = 0; i < CHUNK_COUNT; i++) {
      const chunk = this.createEmptyChunk();
      this.chunks.push(chunk);
      this.group.add(chunk.group);
    }
    this.updateStreamingChunks(0);

    // 6. Instanced Weather Particles (Petals / Motes / Embers / Snowflakes)
    const petalGeo = new THREE.PlaneGeometry(0.145, 0.095);
    this.petalMat = new THREE.MeshBasicMaterial({
      color: '#ffb7d5',
      side: THREE.DoubleSide,
    });
    this.petalMesh = new THREE.InstancedMesh(petalGeo, this.petalMat, this.petalCount);
    this.petalMesh.frustumCulled = false;
    const c1 = new THREE.Color('#ffffff');
    const c2 = new THREE.Color('#ffe2ee');
    const c3 = new THREE.Color('#ffd0e5');
    for (let i = 0; i < this.petalCount; i++) {
      this.petalMesh.setColorAt(i, i % 3 === 0 ? c1 : i % 3 === 1 ? c2 : c3);
      this.petals.push({
        pos: new THREE.Vector3(
          (Math.random() - 0.5) * 34,
          Math.random() * 14,
          -Math.random() * 110
        ),
        vel: new THREE.Vector3(0.8 + Math.random() * 1.4, -0.7 - Math.random() * 0.8, 0),
        rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        rotSpeed: new THREE.Vector3(
          (Math.random() - 0.5) * 4,
          (Math.random() - 0.5) * 4,
          (Math.random() - 0.5) * 4
        ),
        scale: 0.7 + Math.random() * 0.85,
        phase: Math.random() * Math.PI * 2,
        burstLife: 0,
      });
    }
    if (this.petalMesh.instanceColor) this.petalMesh.instanceColor.needsUpdate = true;
    this.group.add(this.petalMesh);

    // 6B. Glowing Slide & 50-50 Rail Sparks
    const sparkGeo = new THREE.BoxGeometry(0.05, 0.05, 0.28);
    const sparkMat = new THREE.MeshBasicMaterial({ color: '#ffea94' });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, this.sparkCount);
    this.sparkMesh.frustumCulled = false;
    this.initParticlePool(this.sparks, this.sparkMesh, this.sparkCount);
    this.group.add(this.sparkMesh);

    // 6C. Dual-Color Nitro Jet Flames (Electric Cyan & Hot Sakura Pink)
    const flameGeo = new THREE.OctahedronGeometry(0.13, 0);
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.flameMesh = new THREE.InstancedMesh(flameGeo, flameMat, this.flameCount);
    this.flameMesh.frustumCulled = false;
    const fc1 = new THREE.Color('#22f2ff');
    const fc2 = new THREE.Color('#ff5ca8');
    const fc3 = new THREE.Color('#fff5a8');
    for (let i = 0; i < this.flameCount; i++) {
      this.flameMesh.setColorAt(i, i % 3 === 0 ? fc1 : i % 3 === 1 ? fc2 : fc3);
    }
    if (this.flameMesh.instanceColor) this.flameMesh.instanceColor.needsUpdate = true;
    this.initParticlePool(this.flames, this.flameMesh, this.flameCount);
    this.group.add(this.flameMesh);

    // 6D. Boulder Smash Rock Debris Shards
    const debrisGeo = new THREE.DodecahedronGeometry(0.24, 0);
    this.debrisMesh = new THREE.InstancedMesh(debrisGeo, this.boulderMat, this.debrisCount);
    this.debrisMesh.frustumCulled = false;
    this.initParticlePool(this.debris, this.debrisMesh, this.debrisCount);
    this.group.add(this.debrisMesh);

    // 7. Dual Rear-Wheel Anime Flow Ribbons
    for (let i = 0; i < this.trailPoints; i++) {
      this.trailLHistory.push(new THREE.Vector3());
      this.trailRHistory.push(new THREE.Vector3());
    }
    this.trailGeoL = this.createRibbonGeometry();
    this.trailGeoR = this.createRibbonGeometry();
    this.trailMat = new THREE.MeshBasicMaterial({
      color: '#ff7eb6',
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.trailMeshL = new THREE.Mesh(this.trailGeoL, this.trailMat);
    this.trailMeshR = new THREE.Mesh(this.trailGeoR, this.trailMat);
    this.trailMeshL.frustumCulled = false;
    this.trailMeshR.frustumCulled = false;
    this.group.add(this.trailMeshL, this.trailMeshR);
  }

  private initParticlePool(arr: FxParticle[], mesh: THREE.InstancedMesh, count: number): void {
    for (let i = 0; i < count; i++) {
      arr.push({
        pos: new THREE.Vector3(0, -999, 0),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        life: 0,
        maxLife: 0.4,
        scale: 1,
      });
      this.dummyObj.position.set(0, -999, 0);
      this.dummyObj.scale.setScalar(0.001);
      this.dummyObj.updateMatrix();
      mesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  private createRibbonGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(this.trailPoints * 2 * 3);
    const indices: number[] = [];
    for (let i = 0; i < this.trailPoints - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    return geo;
  }

  private buildDistantScenery(): void {
    const islandMat = createCelMaterial({ color: '#4d9291' });
    const islandBase = new THREE.Mesh(new THREE.ConeGeometry(52, 26, 9), islandMat);
    islandBase.scale.set(1.6, 1, 1.1);
    islandBase.position.set(190, -2, -230);
    this.distantScenery.add(islandBase);

    const islandPeak = new THREE.Mesh(new THREE.ConeGeometry(28, 22, 8), islandMat);
    islandPeak.position.set(170, 5, -215);
    this.distantScenery.add(islandPeak);

    const lh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 2.4, 16, 10),
      createCelMaterial({ color: '#ffffff' })
    );
    lh.position.set(172, 20, -216);
    this.distantScenery.add(lh);

    const lhCap = new THREE.Mesh(new THREE.ConeGeometry(2.3, 3.2, 10), this.toriiRedMat);
    lhCap.position.set(172, 29, -216);
    this.distantScenery.add(lhCap);

    for (let i = 0; i < 3; i++) {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 1.1, 6.2),
        createCelMaterial({ color: '#fff8f0' })
      );
      const sail = new THREE.Mesh(
        new THREE.ConeGeometry(3.2, 8.8, 3),
        createCelMaterial({ color: '#ffffff' })
      );
      sail.position.set(0, 5.2, 0);
      sail.scale.set(0.25, 1, 1);
      boat.add(hull, sail);
      boat.position.set(78 + i * 38, -13.2, -90 - i * 85);
      boat.rotation.y = 0.4 + i * 0.6;
      this.distantScenery.add(boat);
    }

    this.group.add(this.distantScenery);
  }

  private createEmptyChunk(): RoadChunk {
    const group = new THREE.Group();
    const vertsPerStrip = (CHUNK_SUBDIV + 1) * 2;

    const makeStripGeo = () => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(vertsPerStrip * 3), 3)
      );
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vertsPerStrip * 2), 2));
      const idx: number[] = [];
      for (let i = 0; i < CHUNK_SUBDIV; i++) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        idx.push(a, b, c, b, d, c);
      }
      geo.setIndex(idx);
      return geo;
    };

    const roadGeo = makeStripGeo();
    const roadMesh = new THREE.Mesh(roadGeo, this.roadMat);
    roadMesh.receiveShadow = true;
    group.add(roadMesh);

    const cliffGeo = makeStripGeo();
    const cliffMesh = new THREE.Mesh(cliffGeo, this.cliffMat);
    cliffMesh.receiveShadow = true;
    group.add(cliffMesh);

    const bluffGeo = makeStripGeo();
    const bluffMesh = new THREE.Mesh(bluffGeo, this.bluffMat);
    bluffMesh.receiveShadow = true;
    group.add(bluffMesh);

    const guardrailTopGeo = makeStripGeo();
    const railMesh = new THREE.Mesh(guardrailTopGeo, this.railMat);
    railMesh.castShadow = true;
    group.add(railMesh);

    const propsGroup = new THREE.Group();
    group.add(propsGroup);

    return {
      index: -9999,
      group,
      roadGeo,
      cliffGeo,
      bluffGeo,
      guardrailTopGeo,
      propsGroup,
    };
  }

  private populateChunk(chunk: RoadChunk, chunkIndex: number, customLen = CHUNK_LEN): void {
    chunk.index = chunkIndex;
    const sStart = chunkIndex * customLen;
    const biomeId = getBiomeIdAt(sStart + customLen * 0.5);

    const roadPos = chunk.roadGeo.attributes.position as THREE.BufferAttribute;
    const roadUv = chunk.roadGeo.attributes.uv as THREE.BufferAttribute;
    const cliffPos = chunk.cliffGeo.attributes.position as THREE.BufferAttribute;
    const bluffPos = chunk.bluffGeo.attributes.position as THREE.BufferAttribute;
    const railPos = chunk.guardrailTopGeo.attributes.position as THREE.BufferAttribute;

    for (let i = 0; i <= CHUNK_SUBDIV; i++) {
      const t = i / CHUNK_SUBDIV;
      const s = sStart + t * customLen;
      sampleTrack(s, this.sSample);
      const { position: p, right: r, normal: n } = this.sSample;

      const lx = p.x - r.x * ROAD_HALF_WIDTH;
      const ly = p.y - r.y * ROAD_HALF_WIDTH;
      const lz = p.z - r.z * ROAD_HALF_WIDTH;
      const rx = p.x + r.x * ROAD_HALF_WIDTH;
      const ry = p.y + r.y * ROAD_HALF_WIDTH;
      const rz = p.z + r.z * ROAD_HALF_WIDTH;

      roadPos.setXYZ(i * 2, lx, ly, lz);
      roadPos.setXYZ(i * 2 + 1, rx, ry, rz);
      roadUv.setXY(i * 2, 0, t * 2);
      roadUv.setXY(i * 2 + 1, 1, t * 2);

      // Left cliff height & drama scales up in canyon/snow biomes!
      const cliffRise = biomeId === 'canyon' ? 16.5 : biomeId === 'beach' ? 6.5 : 11.5;
      const cliffHighX = lx - r.x * 22;
      const cliffHighY = ly + cliffRise + Math.sin(s * 0.08) * 1.8;
      const cliffHighZ = lz - r.z * 22;
      cliffPos.setXYZ(i * 2, cliffHighX, cliffHighY, cliffHighZ);
      cliffPos.setXYZ(i * 2 + 1, lx + r.x * 0.15, ly - 0.18, lz + r.z * 0.15);

      bluffPos.setXYZ(i * 2, rx - r.x * 0.12, ry - 0.12, rz - r.z * 0.12);
      bluffPos.setXYZ(i * 2 + 1, rx + r.x * 16, ry - 15.0, rz + r.z * 16);

      const railX = rx + r.x * 0.15;
      const railY = ry + 0.58;
      const railZ = rz + r.z * 0.15;
      railPos.setXYZ(i * 2, railX + n.x * 0.24, railY + 0.24, railZ + n.z * 0.24);
      railPos.setXYZ(i * 2 + 1, railX, railY - 0.14, railZ);
    }

    roadPos.needsUpdate = true;
    roadUv.needsUpdate = true;
    chunk.roadGeo.computeVertexNormals();
    chunk.roadGeo.computeBoundingSphere();

    cliffPos.needsUpdate = true;
    chunk.cliffGeo.computeVertexNormals();
    chunk.cliffGeo.computeBoundingSphere();

    bluffPos.needsUpdate = true;
    chunk.bluffGeo.computeVertexNormals();
    chunk.bluffGeo.computeBoundingSphere();

    railPos.needsUpdate = true;
    chunk.guardrailTopGeo.computeVertexNormals();
    chunk.guardrailTopGeo.computeBoundingSphere();

    while (chunk.propsGroup.children.length > 0) {
      const child = chunk.propsGroup.children[0];
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
      chunk.propsGroup.remove(child);
    }

    const seed = (n: number) => {
      const x = Math.sin((chunkIndex * 73.13 + n * 19.71) * 12.9898) * 43758.5453;
      return x - Math.floor(x);
    };

    // 1. Biome-Tailored Left Roadside Trees / Spires (3 per chunk)
    const propCount = 3;
    for (let k = 0; k < propCount; k++) {
      const s = sStart + ((k + 0.45) / propCount) * customLen;
      sampleTrack(s, this.sSample);
      const rVal = seed(k + 1);
      const prop =
        biomeId === 'beach'
          ? this.buildPalmTree(rVal)
          : biomeId === 'canyon'
          ? this.buildCanyonSpire(rVal)
          : biomeId === 'snow'
          ? this.buildSnowPine(rVal)
          : this.buildSakuraTree(rVal);

      const offsetOut = ROAD_HALF_WIDTH + 1.35 + seed(k + 10) * 1.5;
      prop.position.copy(this.sSample.position).addScaledVector(this.sSample.right, -offsetOut);
      prop.position.y += 0.3;
      const roadAngle = Math.atan2(-this.sSample.tangent.x, -this.sSample.tangent.z);
      prop.rotation.y = roadAngle + (seed(k + 20) - 0.5) * 0.6;
      chunk.propsGroup.add(prop);
    }

    // 2. Ocean-side Guardrail Posts every ~6.5m
    for (let k = 0; k < 4; k++) {
      const s = sStart + k * (customLen / 4);
      sampleTrack(s, this.sSample);
      const postMat = biomeId === 'canyon' && k % 2 === 0 ? this.hazardYellowMat : this.railMat;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.92, 8), postMat);
      post.position
        .copy(this.sSample.position)
        .addScaledVector(this.sSample.right, ROAD_HALF_WIDTH + 0.12);
      post.position.y += 0.42;
      chunk.propsGroup.add(post);
    }

    // 3. Coastal Landmarks
    const mod = ((chunkIndex % 4) + 4) % 4;
    sampleTrack(sStart + customLen * 0.5, this.sSample);
    const yaw = Math.atan2(-this.sSample.tangent.x, -this.sSample.tangent.z);

    if (mod === 0) {
      const mirror = this.buildJapaneseCurveMirror();
      mirror.position
        .copy(this.sSample.position)
        .addScaledVector(this.sSample.right, ROAD_HALF_WIDTH + 0.32);
      mirror.rotation.y = yaw;
      chunk.propsGroup.add(mirror);
    } else if (mod === 1) {
      const lamp = this.buildCoastalLamp();
      lamp.position
        .copy(this.sSample.position)
        .addScaledVector(this.sSample.right, ROAD_HALF_WIDTH + 0.25);
      lamp.rotation.y = yaw;
      chunk.propsGroup.add(lamp);
    } else if (mod === 2 && (biomeId === 'sakura' || biomeId === 'snow')) {
      const torii = this.buildSeasideTorii();
      torii.position
        .copy(this.sSample.position)
        .addScaledVector(this.sSample.right, -(ROAD_HALF_WIDTH + 3.4));
      torii.position.y += 1.2;
      torii.rotation.y = yaw + Math.PI * 0.5;
      chunk.propsGroup.add(torii);
    } else {
      const deck = this.buildLookoutDeck();
      deck.position
        .copy(this.sSample.position)
        .addScaledVector(this.sSample.right, ROAD_HALF_WIDTH + 1.8);
      deck.rotation.y = yaw;
      chunk.propsGroup.add(deck);
    }
  }

  private buildSakuraTree(r: number): THREE.Group {
    const g = new THREE.Group();
    const scale = 0.88 + r * 0.42;

    const trunk1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.34, 3.8, 7),
      this.trunkMat
    );
    trunk1.position.set(0.4, 1.8, 0);
    trunk1.rotation.z = -0.22;
    trunk1.castShadow = true;
    addInkOutline(trunk1, 0.035, '#2b1c26');
    g.add(trunk1);

    const branch1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.2, 3.2, 6),
      this.trunkMat
    );
    branch1.position.set(1.9, 4.1, 0.2);
    branch1.rotation.z = -0.75;
    branch1.castShadow = true;
    g.add(branch1);

    const puffs: [number, number, number, number, number][] = [
      [1.2, 4.9, 0.0, 2.15, 0],
      [2.8, 5.1, 0.5, 1.85, 1],
      [3.7, 4.6, -0.4, 1.55, 2],
      [-0.2, 4.4, -0.6, 1.7, 1],
      [1.9, 5.8, -0.2, 1.5, 2],
    ];
    for (const [x, y, z, rad, matIdx] of puffs) {
      const puff = new THREE.Mesh(
        new THREE.DodecahedronGeometry(rad, 1),
        this.sakuraMats[matIdx]
      );
      puff.position.set(x, y, z);
      puff.scale.set(1.15, 0.72, 1.05);
      puff.castShadow = true;
      addInkOutline(puff, 0.06, '#5c2d4b', false);
      g.add(puff);
    }
    g.scale.setScalar(scale);
    return g;
  }

  private buildPalmTree(r: number): THREE.Group {
    const g = new THREE.Group();
    const scale = 0.92 + r * 0.38;

    const seg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 3.4, 7), this.woodMat);
    seg1.position.set(0.35, 1.65, 0);
    seg1.rotation.z = -0.2;
    seg1.castShadow = true;
    addInkOutline(seg1, 0.03, '#3b2419');
    g.add(seg1);

    const seg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 3.2, 7), this.woodMat);
    seg2.position.set(1.15, 4.65, 0);
    seg2.rotation.z = -0.34;
    seg2.castShadow = true;
    addInkOutline(seg2, 0.025, '#3b2419');
    g.add(seg2);

    // 6 stylish anime palm fronds fanning out from crown
    const crownX = 1.65;
    const crownY = 6.1;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + r;
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.58, 3.2, 4), this.palmLeafMat);
      frond.position.set(crownX + Math.cos(a) * 1.15, crownY - 0.15, Math.sin(a) * 1.15);
      frond.rotation.order = 'YXZ';
      frond.rotation.y = -a + Math.PI * 0.5;
      frond.rotation.x = 1.15;
      frond.scale.set(1.0, 1.0, 0.28);
      frond.castShadow = true;
      g.add(frond);
    }
    g.scale.setScalar(scale);
    return g;
  }

  private buildCanyonSpire(r: number): THREE.Group {
    const g = new THREE.Group();
    const h = 5.5 + r * 4.5;
    const spire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 1.9 + r * 0.6, h, 6),
      this.canyonRockMat
    );
    spire.position.set(-0.3, h * 0.45, 0);
    spire.rotation.z = -0.08 + r * 0.16;
    spire.castShadow = true;
    addInkOutline(spire, 0.05, '#361a16');
    g.add(spire);

    const sub = new THREE.Mesh(new THREE.DodecahedronGeometry(1.35, 0), this.canyonRockMat);
    sub.position.set(0.85, 0.9, 0.4);
    sub.scale.set(1.2, 0.8, 1.1);
    addInkOutline(sub, 0.04, '#361a16');
    g.add(sub);
    return g;
  }

  private buildSnowPine(r: number): THREE.Group {
    const g = new THREE.Group();
    const scale = 0.9 + r * 0.45;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 2.2, 7), this.trunkMat);
    trunk.position.y = 1.1;
    g.add(trunk);

    const tiers: [number, number, number][] = [
      [2.2, 2.5, 2.0],
      [3.9, 2.1, 1.55],
      [5.3, 1.7, 1.05],
    ];
    for (const [y, h, rad] of tiers) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(rad, h, 8), this.pineLeafMat);
      cone.position.y = y;
      cone.castShadow = true;
      addInkOutline(cone, 0.04, '#1b2c3d');
      g.add(cone);

      const snowCap = new THREE.Mesh(
        new THREE.ConeGeometry(rad * 0.72, h * 0.48, 8),
        this.snowCapMat
      );
      snowCap.position.y = y + h * 0.28;
      g.add(snowCap);
    }
    g.scale.setScalar(scale);
    return g;
  }

  private buildJapaneseCurveMirror(): THREE.Group {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.065, 3.6, 8),
      this.mirrorOrangeMat
    );
    pole.position.y = 1.8;
    pole.castShadow = true;
    addInkOutline(pole, 0.015);
    g.add(pole);

    const hood = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.14, 16),
      this.mirrorOrangeMat
    );
    hood.rotation.x = Math.PI / 2;
    hood.position.set(-0.22, 3.35, 0);
    addInkOutline(hood, 0.02);
    g.add(hood);

    const glass = new THREE.Mesh(
      new THREE.CircleGeometry(0.36, 16),
      new THREE.MeshBasicMaterial({ color: '#d8f3ff' })
    );
    glass.position.set(-0.22, 3.35, 0.08);
    g.add(glass);
    return g;
  }

  private buildCoastalLamp(): THREE.Group {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 5.6, 8), this.poleMat);
    pole.position.y = 2.8;
    pole.castShadow = true;
    g.add(pole);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.09, 0.09), this.poleMat);
    arm.position.set(-0.7, 5.5, 0);
    g.add(arm);

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 8),
      new THREE.MeshBasicMaterial({ color: '#fff4cf' })
    );
    bulb.position.set(-1.35, 5.38, 0);
    g.add(bulb);
    return g;
  }

  private buildSeasideTorii(): THREE.Group {
    const g = new THREE.Group();
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.22, 4.6, 10),
        this.toriiRedMat
      );
      pillar.position.set(side * 1.6, 2.3, 0);
      pillar.castShadow = true;
      addInkOutline(pillar, 0.03);
      g.add(pillar);
    }
    const kasagi = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.34, 0.42), this.toriiRedMat);
    kasagi.position.set(0, 4.55, 0);
    addInkOutline(kasagi, 0.035);
    g.add(kasagi);

    const nuki = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.24, 0.28), this.toriiRedMat);
    nuki.position.set(0, 3.75, 0);
    addInkOutline(nuki, 0.025);
    g.add(nuki);
    return g;
  }

  private buildLookoutDeck(): THREE.Group {
    const g = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 7.5), this.woodMat);
    deck.position.set(0, -0.05, 0);
    deck.receiveShadow = true;
    addInkOutline(deck, 0.025);
    g.add(deck);

    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.45, 2.2), this.woodMat);
    bench.position.set(0.3, 0.25, 0);
    addInkOutline(bench, 0.02);
    g.add(bench);
    return g;
  }

  /**
   * Rebuilds road chunks, Start/Finish Checkered Gantry Arch, and Checkpoint Gates
   * cleanly whenever switching between Endless Highway and Closed 3D Circuit Stages!
   */
  public rebuildTrackTopology(): void {
    // 1. Clear previous circuit chunks & landmarks
    for (const c of this.circuitChunks) {
      c.roadGeo.dispose();
      c.cliffGeo.dispose();
      c.bluffGeo.dispose();
      c.guardrailTopGeo.dispose();
      c.propsGroup.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();
      });
      this.group.remove(c.group);
    }
    this.circuitChunks.length = 0;

    while (this.circuitLandmarksGroup.children.length > 0) {
      const ch = this.circuitLandmarksGroup.children[0];
      ch.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();
      });
      this.circuitLandmarksGroup.remove(ch);
    }

    // 2. Clear cached setpieces & petal orbs so fresh stage props spawn cleanly
    for (const [, g] of this.renderedSetpieces) {
      g.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();
      });
      this.setpieceGroup.remove(g);
    }
    this.renderedSetpieces.clear();
    this.boulderMeshes.clear();
    this.powerupMeshes.clear();
    for (const entry of this.orbMeshes.values()) {
      this.collectGroup.remove(entry.mesh);
    }
    this.orbMeshes.clear();
    this.renderedPetalLines.clear();

    const circuit = isCircuitMode();
    this.isBuiltForCircuit = circuit;

    for (const c of this.chunks) {
      c.group.visible = !circuit;
    }

    if (circuit) {
      const lapLen = getActiveLapLength();
      const count = Math.max(20, Math.round(lapLen / CHUNK_LEN));
      const exactLen = lapLen / count;
      for (let i = 0; i < count; i++) {
        const chunk = this.createEmptyChunk();
        this.populateChunk(chunk, i, exactLen);
        this.circuitChunks.push(chunk);
        this.group.add(chunk.group);
      }
      // Build iconic Start/Finish Checkered Gantry Arch at s = 0 + 3 Checkpoint Gates!
      this.circuitLandmarksGroup.add(this.buildGantryArch(0, true));
      for (const frac of [0.25, 0.5, 0.75]) {
        this.circuitLandmarksGroup.add(this.buildGantryArch(lapLen * frac, false));
      }
    } else {
      this.activeMinChunk = -9999;
      this.updateStreamingChunks(0);
    }
  }

  private buildGantryArch(s: number, isStartFinish: boolean): THREE.Group {
    const g = new THREE.Group();
    sampleTrack(s, this.sSample);
    g.position.copy(this.sSample.position);
    // Align arch cleanly perpendicular to road tangent
    const rotMat = new THREE.Matrix4().makeBasis(
      this.sSample.right,
      this.sSample.normal,
      this.sSample.tangent.clone().negate()
    );
    g.quaternion.setFromRotationMatrix(rotMat);

    const pillarMat = isStartFinish
      ? createCelMaterial({ color: '#1e1b33' })
      : createCelMaterial({ color: '#38bdf8' });
    const h = isStartFinish ? 7.2 : 5.8;

    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, h, 0.55),
        pillarMat
      );
      pillar.position.set(side * (ROAD_HALF_WIDTH + 0.35), h * 0.5, 0);
      pillar.castShadow = true;
      addInkOutline(pillar, 0.03);
      g.add(pillar);
    }

    if (isStartFinish) {
      // Bold Checkered Start/Finish Overhead Banner + Painted Checkered Road Line!
      const banner = new THREE.Mesh(
        new THREE.BoxGeometry(ROAD_HALF_WIDTH * 2 + 1.2, 1.35, 0.45),
        new THREE.MeshBasicMaterial({ color: '#ff5ca8' })
      );
      banner.position.set(0, h - 0.55, 0);
      addInkOutline(banner, 0.035);
      g.add(banner);

      // Alternating crisp black/white checkered tiles across banner & road start line!
      const tileW = (ROAD_HALF_WIDTH * 2) / 10;
      const whiteMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
      const blackMat = new THREE.MeshBasicMaterial({ color: '#181426' });
      for (let i = 0; i < 10; i++) {
        const x = -ROAD_HALF_WIDTH + (i + 0.5) * tileW;
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(tileW * 0.96, 0.04, 1.35),
          i % 2 === 0 ? whiteMat : blackMat
        );
        stripe.position.set(x, 0.045, 0);
        g.add(stripe);

        const flagTile = new THREE.Mesh(
          new THREE.BoxGeometry(tileW * 0.92, 0.42, 0.52),
          i % 2 === 0 ? whiteMat : blackMat
        );
        flagTile.position.set(x, h - 1.35, 0);
        g.add(flagTile);
      }
    } else {
      // Sleek Cyan Neon Checkpoint Arch
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(ROAD_HALF_WIDTH * 2 + 0.9, 0.42, 0.35),
        new THREE.MeshBasicMaterial({ color: '#38f2ff' })
      );
      bar.position.set(0, h - 0.2, 0);
      addInkOutline(bar, 0.025);
      g.add(bar);
    }

    return g;
  }

  private updateStreamingChunks(riderS: number): void {
    if (this.isBuiltForCircuit) return;
    const targetMinChunk = Math.floor(riderS / CHUNK_LEN) - 2;
    if (targetMinChunk === this.activeMinChunk) return;
    this.activeMinChunk = targetMinChunk;

    const needed = new Set<number>();
    for (let i = 0; i < CHUNK_COUNT; i++) {
      needed.add(targetMinChunk + i);
    }

    const freeChunks: RoadChunk[] = [];
    for (const c of this.chunks) {
      if (needed.has(c.index)) {
        needed.delete(c.index);
      } else {
        freeChunks.push(c);
      }
    }

    let idx = 0;
    for (const chunkIdx of needed) {
      this.populateChunk(freeChunks[idx++], chunkIdx);
    }
  }

  private updateStreamingFeatures(
    riderS: number,
    collectedOrbIds: Set<number>,
    smashedBoulderIds: Set<number>,
    collectedPowerupIds: Set<number>
  ): void {
    const circuit = isCircuitMode();
    const sWrapped = wrapTrackS(riderS);
    // 1. V3.0/V4.0 Micro-Setpieces (In Circuit mode, render ALL setpieces on the closed loop at once!)
    const wantedSegs = new Set<number>();
    if (circuit) {
      const maxSeg = Math.floor((getActiveLapLength() - 62) / SETPIECE_INTERVAL_M);
      for (let seg = 0; seg <= maxSeg; seg++) wantedSegs.add(seg);
    } else {
      const curSeg = Math.floor((sWrapped - 26) / SETPIECE_INTERVAL_M);
      for (let seg = Math.max(0, curSeg - 1); seg <= curSeg + 4; seg++) wantedSegs.add(seg);
    }
    for (const seg of wantedSegs) {
      if (!this.renderedSetpieces.has(seg)) {
        const sp = getSetpieceForSegment(seg);
        if (sp) {
          const g = new THREE.Group();
          for (const ramp of sp.ramps) g.add(this.buildRampMesh(ramp));
          for (const rail of sp.rails) g.add(this.buildGrindRailMesh(rail));
          for (const wall of sp.walls) g.add(this.buildBankedWallMesh(wall));
          for (const pad of sp.turbos) g.add(this.buildTurboPadMesh(pad));
          for (const hz of sp.hazards) {
            const hzObj = this.buildHazardMesh(hz);
            g.add(hzObj);
            if (hz.kind === 'boulder') {
              hzObj.visible = !smashedBoulderIds.has(hz.id);
              this.boulderMeshes.set(hz.id, hzObj);
            }
          }
          for (const pu of sp.powerups) {
            const puObj = this.buildPowerupMesh(pu);
            puObj.visible = !collectedPowerupIds.has(pu.id);
            g.add(puObj);
            this.powerupMeshes.set(pu.id, {
              mesh: puObj,
              baseY: puObj.position.y,
              phase: pu.id * 0.7,
              segIndex: seg,
            });
          }
          this.renderedSetpieces.set(seg, g);
          this.setpieceGroup.add(g);
        }
      }
    }

    // Recycle old setpiece groups cleanly
    for (const [segId, g] of this.renderedSetpieces) {
      if (!wantedSegs.has(segId)) {
        g.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();
        });
        this.setpieceGroup.remove(g);
        this.renderedSetpieces.delete(segId);
        // Clean tracked references belonging to recycled segment
        const sp = getSetpieceForSegment(segId);
        if (sp) {
          for (const hz of sp.hazards) {
            if (hz.kind === 'boulder') this.boulderMeshes.delete(hz.id);
          }
          for (const pu of sp.powerups) {
            this.powerupMeshes.delete(pu.id);
          }
        }
      }
    }

    // Sync smashed boulder visibility (restores automatically on new lap when set clears!)
    for (const [bId, mesh] of this.boulderMeshes) {
      mesh.visible = !smashedBoulderIds.has(bId);
    }

    // Animate spinning powerup orbs & hide collected ones
    for (const [puId, entry] of this.powerupMeshes) {
      if (collectedPowerupIds.has(puId)) {
        entry.mesh.visible = false;
        continue;
      }
      entry.mesh.visible = true;
      entry.mesh.rotation.y = this.time * 2.8 + entry.phase;
      entry.mesh.position.y = entry.baseY + Math.sin(this.time * 3.6 + entry.phase) * 0.16;
    }

    // 2. Glowing S-Curve Sakura Petal Collection Lines
    const wantedLines = new Set<number>();
    if (circuit) {
      const maxLine = Math.floor((getActiveLapLength() - 78) / PETAL_LINE_INTERVAL_M);
      for (let li = 0; li <= maxLine; li++) wantedLines.add(li);
    } else {
      const curLine = Math.floor((sWrapped - 35) / PETAL_LINE_INTERVAL_M);
      for (let li = Math.max(0, curLine); li <= curLine + 2; li++) wantedLines.add(li);
    }
    for (const li of wantedLines) {
      if (!this.renderedPetalLines.has(li)) {
        this.renderedPetalLines.add(li);
        for (const orb of getPetalLineForSegment(li)) {
          if (collectedOrbIds.has(orb.id)) continue;
          sampleTrack(orb.s, this.sSample);
          const wp = this.sSample.position
            .clone()
            .addScaledVector(this.sSample.right, orb.lateral)
            .addScaledVector(this.sSample.normal, orb.heightOffset);
          const g = new THREE.Group();
          const ring = new THREE.Mesh(this.orbRingGeo, this.orbRingMat);
          const core = new THREE.Mesh(this.orbCoreGeo, this.orbCoreMat);
          g.add(ring, core);
          g.position.copy(wp);
          this.collectGroup.add(g);
          this.orbMeshes.set(orb.id, { mesh: g, basePos: wp, phase: orb.indexInLine * 0.7 });
        }
      }
    }

    for (const [orbId, entry] of this.orbMeshes) {
      const lineId = Math.floor(orbId / 16);
      if (collectedOrbIds.has(orbId) || !wantedLines.has(lineId)) {
        this.collectGroup.remove(entry.mesh);
        this.orbMeshes.delete(orbId);
        continue;
      }
      entry.mesh.rotation.y = this.time * 2.4 + entry.phase;
      entry.mesh.position.y = entry.basePos.y + Math.sin(this.time * 3.4 + entry.phase) * 0.14;
    }
    for (const li of [...this.renderedPetalLines]) {
      if (!wantedLines.has(li)) this.renderedPetalLines.delete(li);
    }
  }

  private buildRampMesh(ramp: CoastalRamp): THREE.Group {
    const { sStart, length, lateralCenter: latCenter, halfWidth: halfW, height, kind } = ramp;
    const g = new THREE.Group();
    const steps = 10;
    const verts: number[] = [];
    const indices: number[] = [];
    const sideVerts: number[] = [];
    const sideIdx: number[] = [];

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const s = sStart + t * length;
      const h = height * Math.pow(t, 1.65);
      sampleTrack(s, this.sSample);
      const { position: p, right: r, normal: n } = this.sSample;

      const lx = p.x + r.x * (latCenter - halfW);
      const ly = p.y + r.y * (latCenter - halfW);
      const lz = p.z + r.z * (latCenter - halfW);
      const rx = p.x + r.x * (latCenter + halfW);
      const ry = p.y + r.y * (latCenter + halfW);
      const rz = p.z + r.z * (latCenter + halfW);

      verts.push(lx + n.x * h, ly + n.y * h + 0.03, lz + n.z * h);
      verts.push(rx + n.x * h, ry + n.y * h + 0.03, rz + n.z * h);

      sideVerts.push(lx, ly, lz, lx + n.x * h, ly + n.y * h + 0.03, lz + n.z * h);
      sideVerts.push(rx, ry, rz, rx + n.x * h, ry + n.y * h + 0.03, rz + n.z * h);
    }

    for (let i = 0; i < steps; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);

      const s0 = i * 4;
      const s1 = (i + 1) * 4;
      sideIdx.push(s0, s1, s0 + 1, s0 + 1, s1, s1 + 1);
      sideIdx.push(s0 + 2, s0 + 3, s1 + 2, s0 + 3, s1 + 3, s1 + 2);
    }

    const topGeo = new THREE.BufferGeometry();
    topGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    topGeo.setIndex(indices);
    topGeo.computeVertexNormals();
    const topMesh = new THREE.Mesh(topGeo, this.rampSurfaceMat);
    topMesh.receiveShadow = true;
    topMesh.castShadow = true;
    g.add(topMesh);

    const sideGeo = new THREE.BufferGeometry();
    sideGeo.setAttribute('position', new THREE.Float32BufferAttribute(sideVerts, 3));
    sideGeo.setIndex(sideIdx);
    sideGeo.computeVertexNormals();
    const sideMesh = new THREE.Mesh(
      sideGeo,
      kind === 'mega' ? this.megaSideMat : this.rampSideMat
    );
    sideMesh.castShadow = true;
    g.add(sideMesh);

    sampleTrack(sStart + length, this.sSample);
    const lip = new THREE.Mesh(
      new THREE.BoxGeometry(halfW * 2.04, 0.14, 0.36),
      new THREE.MeshBasicMaterial({ color: kind === 'mega' ? '#22f2ff' : '#ff85c0' })
    );
    lip.position
      .copy(this.sSample.position)
      .addScaledVector(this.sSample.right, latCenter)
      .addScaledVector(this.sSample.normal, height + 0.02);
    lip.rotation.y = Math.atan2(-this.sSample.tangent.x, -this.sSample.tangent.z);
    g.add(lip);

    return g;
  }

  private buildGrindRailMesh(rail: GrindRail): THREE.Group {
    const g = new THREE.Group();
    const pts: THREE.Vector3[] = [];
    const samples = 14;

    for (let i = 0; i <= samples; i++) {
      const s = rail.sStart + (i / samples) * rail.length;
      const pt = evaluateRailPoint(rail, s);
      sampleTrack(s, this.sSample);
      const wp = this.sSample.position
        .clone()
        .addScaledVector(this.sSample.right, pt.lateral)
        .addScaledVector(this.sSample.normal, pt.height);
      pts.push(wp);
    }

    const curve = new THREE.CatmullRomCurve3(pts);
    // Main polished steel 50-50 tubular grind bar
    const tubeGeo = new THREE.TubeGeometry(curve, 26, 0.085, 8, false);
    const tubeMesh = new THREE.Mesh(tubeGeo, this.grindMetalMat);
    tubeMesh.castShadow = true;
    addInkOutline(tubeMesh, 0.022, '#181426');
    g.add(tubeMesh);

    // Subtle neon cyan entry guide ring at front of rail so players spot it effortlessly!
    const entryGlow = new THREE.Mesh(
      new THREE.TorusGeometry(0.19, 0.032, 6, 14),
      this.grindGlowMat
    );
    entryGlow.position.copy(pts[0]);
    entryGlow.lookAt(pts[1]);
    g.add(entryGlow);

    // Vertical steel support posts bolted cleanly to road
    const postCount = Math.max(3, Math.round(rail.length / 4.8));
    for (let i = 0; i <= postCount; i++) {
      const s = rail.sStart + (i / postCount) * rail.length;
      const pt = evaluateRailPoint(rail, s);
      sampleTrack(s, this.sSample);
      const h = Math.max(0.18, pt.height);
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.048, 0.058, h, 8),
        this.poleMat
      );
      post.position
        .copy(this.sSample.position)
        .addScaledVector(this.sSample.right, pt.lateral)
        .addScaledVector(this.sSample.normal, h * 0.5);
      post.castShadow = true;
      addInkOutline(post, 0.014, '#181426');
      g.add(post);
    }

    return g;
  }

  private buildBankedWallMesh(wall: BankedWall): THREE.Group {
    const g = new THREE.Group();
    const stepsS = 14;
    const stepsU = 5;
    const verts: number[] = [];
    const indices: number[] = [];
    const innerEdge = wall.lateralOuter + wall.width;

    for (let is = 0; is <= stepsS; is++) {
      const ts = is / stepsS;
      const s = wall.sStart + ts * wall.length;
      const endBlend = Math.min(
        1,
        Math.min((s - wall.sStart) / 2.6, (wall.sStart + wall.length - s) / 2.6)
      );
      sampleTrack(s, this.sSample);
      const { position: p, right: r, normal: n } = this.sSample;

      for (let iu = 0; iu <= stepsU; iu++) {
        const u = iu / stepsU; // 0 = inner road edge, 1 = outer top wall edge
        const lat = innerEdge - u * wall.width;
        const h = wall.maxHeight * Math.pow(u, 1.45) * endBlend;
        verts.push(
          p.x + r.x * lat + n.x * (h + 0.03),
          p.y + r.y * lat + n.y * (h + 0.03),
          p.z + r.z * lat + n.z * (h + 0.03)
        );
      }
    }

    const row = stepsU + 1;
    for (let is = 0; is < stepsS; is++) {
      for (let iu = 0; iu < stepsU; iu++) {
        const a = is * row + iu;
        const b = a + 1;
        const c = (is + 1) * row + iu;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.wallSurfaceMat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    g.add(mesh);

    // Neon top coping stripe along top edge of wallride
    const stripePts: THREE.Vector3[] = [];
    for (let is = 0; is <= stepsS; is++) {
      const s = wall.sStart + (is / stepsS) * wall.length;
      const endBlend = Math.min(
        1,
        Math.min((s - wall.sStart) / 2.6, (wall.sStart + wall.length - s) / 2.6)
      );
      sampleTrack(s, this.sSample);
      const wp = this.sSample.position
        .clone()
        .addScaledVector(this.sSample.right, wall.lateralOuter + 0.08)
        .addScaledVector(this.sSample.normal, wall.maxHeight * endBlend + 0.08);
      stripePts.push(wp);
    }
    const coping = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(stripePts), 20, 0.075, 6, false),
      this.wallStripeMat
    );
    g.add(coping);

    return g;
  }

  private buildTurboPadMesh(pad: TurboPad): THREE.Group {
    const g = new THREE.Group();
    const steps = 6;
    const verts: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const s = pad.sStart + t * pad.length;
      sampleTrack(s, this.sSample);
      const { position: p, right: r, normal: n } = this.sSample;

      const lx = p.x + r.x * (pad.lateral - pad.halfWidth) + n.x * 0.04;
      const ly = p.y + r.y * (pad.lateral - pad.halfWidth) + n.y * 0.04;
      const lz = p.z + r.z * (pad.lateral - pad.halfWidth) + n.z * 0.04;
      const rx = p.x + r.x * (pad.lateral + pad.halfWidth) + n.x * 0.04;
      const ry = p.y + r.y * (pad.lateral + pad.halfWidth) + n.y * 0.04;
      const rz = p.z + r.z * (pad.lateral + pad.halfWidth) + n.z * 0.04;

      verts.push(lx, ly, lz, rx, ry, rz);
      uvs.push(0, t * 2, 1, t * 2);
    }
    for (let i = 0; i < steps; i++) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.turboMat);
    g.add(mesh);
    return g;
  }

  private buildHazardMesh(hz: RoadHazard): THREE.Object3D {
    if (hz.kind === 'boulder') {
      const g = new THREE.Group();
      sampleTrack(hz.s, this.sSample);
      const wp = this.sSample.position
        .clone()
        .addScaledVector(this.sSample.right, hz.lateral);
      g.position.copy(wp);

      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(hz.radius, 0),
        this.boulderMat
      );
      rock.scale.set(1.08, 0.82, 0.96);
      rock.position.y = hz.radius * 0.62;
      rock.rotation.set(hz.id * 0.5, hz.id * 1.1, hz.id * 0.3);
      rock.castShadow = true;
      rock.receiveShadow = true;
      addInkOutline(rock, 0.045, '#1a1426');
      g.add(rock);

      // Subtle red-orange warning rim pebbles around boulder base for crisp readability at 90 km/h!
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(hz.radius * 0.92, hz.radius * 1.14, 16),
        new THREE.MeshBasicMaterial({
          color: '#ff6b4a',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.55,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.045;
      g.add(ring);

      return g;
    }

    // Road-conforming surface strip for 'sand' drift or 'ice' sheet
    const steps = 10;
    const verts: number[] = [];
    const indices: number[] = [];
    const sStart = hz.s - hz.length * 0.5;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const s = sStart + t * hz.length;
      // Taper width smoothly at start & end so patches look organic!
      const edgeTaper = Math.sin(Math.min(1, Math.max(0, t)) * Math.PI);
      const hw = hz.halfWidth * (0.35 + 0.65 * Math.pow(edgeTaper, 0.45));
      sampleTrack(s, this.sSample);
      const { position: p, right: r, normal: n } = this.sSample;
      const yLift = 0.032;
      verts.push(
        p.x + r.x * (hz.lateral - hw) + n.x * yLift,
        p.y + r.y * (hz.lateral - hw) + n.y * yLift,
        p.z + r.z * (hz.lateral - hw) + n.z * yLift,
        p.x + r.x * (hz.lateral + hw) + n.x * yLift,
        p.y + r.y * (hz.lateral + hw) + n.y * yLift,
        p.z + r.z * (hz.lateral + hw) + n.z * yLift
      );
    }
    for (let i = 0; i < steps; i++) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, hz.kind === 'sand' ? this.sandMat : this.iceMat);
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildPowerupMesh(pu: PowerupOrb): THREE.Group {
    const g = new THREE.Group();
    sampleTrack(pu.s, this.sSample);
    const wp = this.sSample.position
      .clone()
      .addScaledVector(this.sSample.right, pu.lateral)
      .addScaledVector(this.sSample.normal, pu.height);
    g.position.copy(wp);

    const mat = this.powerupMats[pu.kind];
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.07, 8, 22), mat);
    g.add(outerRing);

    const coreGeo =
      pu.kind === 'shield'
        ? new THREE.IcosahedronGeometry(0.32, 0)
        : pu.kind === 'magnet'
        ? new THREE.TorusGeometry(0.24, 0.09, 8, 16)
        : new THREE.OctahedronGeometry(0.34, 0);
    const core = new THREE.Mesh(coreGeo, mat);
    addInkOutline(core, 0.02, '#1b1528');
    g.add(core);
    return g;
  }

  public emitSlideSparks(
    wheelL: THREE.Vector3,
    wheelR: THREE.Vector3,
    backwardDir: THREE.Vector3,
    count = 6,
    spread = 3.8
  ): void {
    let emitted = 0;
    for (let i = 0; i < this.sparks.length && emitted < count; i++) {
      const sp = this.sparks[i];
      if (sp.life <= 0) {
        const src = emitted % 2 === 0 ? wheelL : wheelR;
        sp.pos.copy(src);
        sp.pos.y += 0.03;
        sp.vel
          .copy(backwardDir)
          .multiplyScalar(5.5 + Math.random() * 7.5)
          .add(
            new THREE.Vector3(
              (Math.random() - 0.5) * spread,
              1.6 + Math.random() * 3.4,
              (Math.random() - 0.5) * spread
            )
          );
        sp.maxLife = 0.25 + Math.random() * 0.26;
        sp.life = sp.maxLife;
        emitted++;
      }
    }
  }

  public emitNitroFlames(
    tailL: THREE.Vector3,
    tailR: THREE.Vector3,
    backwardDir: THREE.Vector3,
    count = 8
  ): void {
    let emitted = 0;
    for (let i = 0; i < this.flames.length && emitted < count; i++) {
      const fl = this.flames[i];
      if (fl.life <= 0) {
        const src = emitted % 2 === 0 ? tailL : tailR;
        fl.pos.copy(src);
        fl.pos.y += 0.08 + Math.random() * 0.08;
        fl.vel
          .copy(backwardDir)
          .multiplyScalar(7.5 + Math.random() * 7.0)
          .add(
            new THREE.Vector3(
              (Math.random() - 0.5) * 1.6,
              0.4 + Math.random() * 1.2,
              (Math.random() - 0.5) * 1.6
            )
          );
        fl.maxLife = 0.16 + Math.random() * 0.14;
        fl.life = fl.maxLife;
        fl.scale = 0.9 + Math.random() * 0.9;
        emitted++;
      }
    }
  }

  public burstBoulderDebris(worldPos: THREE.Vector3, count = 28): void {
    let spawned = 0;
    for (let i = 0; i < this.debris.length && spawned < count; i++) {
      const d = this.debris[i];
      if (d.life <= 0) {
        const a = (spawned / count) * Math.PI * 2 + Math.random() * 0.5;
        const spd = 4.0 + Math.random() * 7.5;
        d.pos.copy(worldPos);
        d.vel.set(Math.cos(a) * spd, 3.5 + Math.random() * 5.8, Math.sin(a) * spd);
        d.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        d.maxLife = 0.9 + Math.random() * 0.55;
        d.life = d.maxLife;
        d.scale = 0.7 + Math.random() * 1.1;
        spawned++;
      }
    }
  }

  public burstPetals(worldPos: THREE.Vector3, count = 28): void {
    let spawned = 0;
    for (let i = 0; i < this.petals.length && spawned < count; i++) {
      const p = this.petals[i];
      if (p.burstLife <= 0) {
        const angle = (spawned / count) * Math.PI * 2 + Math.random() * 0.4;
        const speed = 2.0 + Math.random() * 3.8;
        p.pos.set(
          worldPos.x + Math.cos(angle) * 0.45,
          worldPos.y + 0.2 + Math.random() * 0.5,
          worldPos.z + Math.sin(angle) * 0.45
        );
        p.vel.set(
          Math.cos(angle) * speed,
          1.4 + Math.random() * 2.4,
          Math.sin(angle) * speed
        );
        p.burstLife = 1.6 + Math.random() * 0.9;
        p.scale = 1.1 + Math.random() * 0.7;
        spawned++;
      }
    }
  }

  private updateRibbons(
    leftWheelPos: THREE.Vector3,
    rightWheelPos: THREE.Vector3,
    intensity: number,
    comboMult: number,
    nitroActive: boolean,
    isGrinding: boolean
  ): void {
    for (let i = this.trailPoints - 1; i > 0; i--) {
      this.trailLHistory[i].copy(this.trailLHistory[i - 1]);
      this.trailRHistory[i].copy(this.trailRHistory[i - 1]);
    }
    this.trailLHistory[0].copy(leftWheelPos);
    this.trailRHistory[0].copy(rightWheelPos);

    const fillRibbon = (geo: THREE.BufferGeometry, hist: THREE.Vector3[]) => {
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < this.trailPoints; i++) {
        const pt = hist[i];
        const taper = (1 - i / (this.trailPoints - 1)) * (nitroActive ? 0.11 : 0.068);
        pos.setXYZ(i * 2, pt.x - taper, pt.y + 0.02, pt.z);
        pos.setXYZ(i * 2 + 1, pt.x + taper, pt.y + 0.02, pt.z);
      }
      pos.needsUpdate = true;
    };

    fillRibbon(this.trailGeoL, this.trailLHistory);
    fillRibbon(this.trailGeoR, this.trailRHistory);

    const targetOpacity = nitroActive
      ? 0.88
      : isGrinding
      ? 0.82
      : Math.min(0.72, intensity * 0.55 + (comboMult > 1 ? 0.22 : 0));
    this.trailMat.opacity += (targetOpacity - this.trailMat.opacity) * 0.16;
    if (nitroActive) {
      this.trailMat.color.set('#22f2ff');
    } else if (isGrinding) {
      this.trailMat.color.set('#ffe066');
    } else if (comboMult >= 4) {
      this.trailMat.color.set('#4fd1ff');
    } else {
      this.trailMat.color.set('#ff7eb6');
    }
  }

  public resetTrails(pos: THREE.Vector3): void {
    for (let i = 0; i < this.trailPoints; i++) {
      this.trailLHistory[i].copy(pos);
      this.trailRHistory[i].copy(pos);
    }
    for (const entry of this.orbMeshes.values()) {
      this.collectGroup.remove(entry.mesh);
    }
    this.orbMeshes.clear();
    this.renderedPetalLines.clear();

    // Restore visibility on any smashed boulders or picked powerups
    for (const mesh of this.boulderMeshes.values()) mesh.visible = true;
    for (const entry of this.powerupMeshes.values()) entry.mesh.visible = true;
  }

  public update(
    dt: number,
    riderS: number,
    riderPos: THREE.Vector3,
    camPos: THREE.Vector3,
    leftWheelPos: THREE.Vector3,
    rightWheelPos: THREE.Vector3,
    carveIntensity: number,
    comboMult: number,
    collectedOrbIds: Set<number>,
    smashedBoulderIds: Set<number>,
    collectedPowerupIds: Set<number>,
    biome: BiomeSample,
    sceneFog: THREE.Fog | null,
    isSliding = false,
    isGrinding = false,
    nitroActive = false,
    riderForward?: THREE.Vector3
  ): void {
    this.time += dt;

    // 0. Smooth live V3.0 Biome Atmosphere & Palette Sync!
    this.skyMat.uniforms.uZenith.value.copy(biome.skyZenith);
    this.skyMat.uniforms.uMid.value.copy(biome.skyMid);
    this.skyMat.uniforms.uHorizon.value.copy(biome.skyHorizon);

    this.oceanMat.uniforms.uShallow.value.copy(biome.oceanShallow);
    this.oceanMat.uniforms.uMidSea.value.copy(biome.oceanMid);
    this.oceanMat.uniforms.uDeepSea.value.copy(biome.oceanDeep);
    this.oceanMat.uniforms.uFog.value.copy(biome.fogColor);

    if (sceneFog) sceneFog.color.copy(biome.fogColor);
    this.roadMat.color.copy(biome.roadTint);
    this.cliffMat.color.copy(biome.cliffColor);
    this.bluffMat.color.copy(biome.bluffColor);
    this.petalMat.color.copy(biome.particleA);

    // Animate scrolling neon chevrons on Turbo Boost Pads!
    this.turboTex.offset.y -= dt * 2.4;

    // 1. Stream road chunks & V3.0 setpieces
    this.updateStreamingChunks(riderS);
    this.updateStreamingFeatures(
      riderS,
      collectedOrbIds,
      smashedBoulderIds,
      collectedPowerupIds
    );

    // 2. Sparks (Coleman Slide + intense Shopify-style 50-50 Rail Grind Spark Fountain!)
    if ((isSliding || isGrinding) && riderForward) {
      this.tmpVec.copy(riderForward).negate();
      if (isGrinding) {
        // Spray dense blazing metal sparks from right under center board trucks!
        this.tmpVec2.copy(leftWheelPos).lerp(rightWheelPos, 0.5);
        this.emitSlideSparks(this.tmpVec2, rightWheelPos, this.tmpVec, 12, 4.6);
      } else {
        this.emitSlideSparks(leftWheelPos, rightWheelPos, this.tmpVec, 7, 3.8);
      }
    }

    for (let i = 0; i < this.sparks.length; i++) {
      const sp = this.sparks[i];
      if (sp.life > 0) {
        sp.life -= dt;
        sp.vel.y -= 13.0 * dt;
        sp.pos.addScaledVector(sp.vel, dt);
        const s = Math.max(0.01, sp.life / sp.maxLife);
        this.dummyObj.position.copy(sp.pos);
        this.dummyObj.lookAt(sp.pos.x + sp.vel.x, sp.pos.y + sp.vel.y, sp.pos.z + sp.vel.z);
        this.dummyObj.scale.set(s, s, s * 1.5);
      } else {
        this.dummyObj.position.set(0, -999, 0);
        this.dummyObj.scale.setScalar(0.001);
      }
      this.dummyObj.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;

    // 2B. Nitro Dual-Color Flame Plume!
    if (nitroActive && riderForward) {
      this.tmpVec.copy(riderForward).negate();
      this.emitNitroFlames(leftWheelPos, rightWheelPos, this.tmpVec, 9);
    }
    for (let i = 0; i < this.flames.length; i++) {
      const fl = this.flames[i];
      if (fl.life > 0) {
        fl.life -= dt;
        fl.pos.addScaledVector(fl.vel, dt);
        const s = Math.max(0.01, (fl.life / fl.maxLife) * fl.scale);
        this.dummyObj.position.copy(fl.pos);
        this.dummyObj.rotation.set(this.time * 8, this.time * 6, 0);
        this.dummyObj.scale.set(s, s, s * 1.9);
      } else {
        this.dummyObj.position.set(0, -999, 0);
        this.dummyObj.scale.setScalar(0.001);
      }
      this.dummyObj.updateMatrix();
      this.flameMesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    this.flameMesh.instanceMatrix.needsUpdate = true;

    // 2C. Exploding Rock Debris
    for (let i = 0; i < this.debris.length; i++) {
      const d = this.debris[i];
      if (d.life > 0) {
        d.life -= dt;
        d.vel.y -= 16.5 * dt;
        d.pos.addScaledVector(d.vel, dt);
        d.rot.x += dt * 7;
        d.rot.y += dt * 5;
        const s = Math.max(0.01, (d.life / d.maxLife) * d.scale);
        this.dummyObj.position.copy(d.pos);
        this.dummyObj.rotation.copy(d.rot);
        this.dummyObj.scale.setScalar(s);
      } else {
        this.dummyObj.position.set(0, -999, 0);
        this.dummyObj.scale.setScalar(0.001);
      }
      this.dummyObj.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;

    // 3. Sky Dome, Sparkling Ocean & Central Bay Island (fixed scenic bay in Circuit mode!)
    this.skyMat.uniforms.uTime.value = this.time;
    this.skyMesh.position.copy(camPos);

    this.oceanMat.uniforms.uTime.value = this.time;
    this.oceanMat.uniforms.uCamPos.value.copy(camPos);
    if (this.isBuiltForCircuit) {
      this.oceanMesh.position.set(0, -4.5, 0);
      // Place Enoshima Lighthouse Island right in the shimmering center of the 360deg bay!
      this.distantScenery.position.set(-180, -3.5, 220);
    } else {
      this.oceanMesh.position.set(riderPos.x + 220, riderPos.y - 14.5, riderPos.z - 140);
      this.distantScenery.position.set(riderPos.x, riderPos.y, riderPos.z);
    }

    // 4. Animate 720 Weather Particles (omnidirectional surround volume so 360deg loops always have rich weather!)
    const isSnow = biome.primaryId === 'snow';
    const fallMult = isSnow ? 2.1 : 1.0;
    for (let i = 0; i < this.petalCount; i++) {
      const p = this.petals[i];
      if (p.burstLife > 0) {
        p.burstLife -= dt;
        p.vel.y -= 3.2 * dt;
        p.vel.multiplyScalar(1 - dt * 1.4);
        p.pos.addScaledVector(p.vel, dt);
      } else {
        const sway = Math.sin(this.time * (isSnow ? 3.2 : 2.2) + p.phase) * (isSnow ? 1.4 : 0.9);
        p.pos.x += (p.vel.x + sway * 0.5) * dt;
        p.pos.y += (p.vel.y * fallMult + Math.cos(this.time * 1.8 + p.phase) * 0.25) * dt;
        p.pos.z += Math.sin(this.time * 1.4 + p.phase) * 0.4 * dt;

        const dz = p.pos.z - riderPos.z;
        const dy = p.pos.y - riderPos.y;
        const dx = p.pos.x - riderPos.x;
        const outOfBounds = this.isBuiltForCircuit
          ? Math.abs(dx) > 46 || Math.abs(dz) > 46 || dy < -6 || dy > 18
          : dz > 14 || dz < -96 || dy < -4 || Math.abs(dx) > 26;
        if (outOfBounds) {
          if (this.isBuiltForCircuit) {
            p.pos.set(
              riderPos.x + (Math.random() - 0.5) * 84,
              riderPos.y + 1.5 + Math.random() * 14,
              riderPos.z + (Math.random() - 0.5) * 84
            );
          } else {
            p.pos.set(
              riderPos.x - 12 + Math.random() * 24,
              riderPos.y + 1.5 + Math.random() * 11.5,
              riderPos.z + 4 - Math.random() * 92
            );
          }
          p.scale = (isSnow ? 0.95 : 0.7) + Math.random() * 0.85;
        }
      }

      p.rot.x += p.rotSpeed.x * dt;
      p.rot.y += p.rotSpeed.y * dt;
      p.rot.z += p.rotSpeed.z * dt;

      this.dummyObj.position.copy(p.pos);
      this.dummyObj.rotation.copy(p.rot);
      this.dummyObj.scale.setScalar(p.scale);
      this.dummyObj.updateMatrix();
      this.petalMesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    this.petalMesh.instanceMatrix.needsUpdate = true;

    // 5. Update carving / nitro / grind flow ribbons
    this.updateRibbons(
      leftWheelPos,
      rightWheelPos,
      carveIntensity,
      comboMult,
      nitroActive,
      isGrinding
    );
  }

  public dispose(): void {
    this.roadTex.dispose();
    this.turboTex.dispose();
    this.skyMat.dispose();
    this.oceanMat.dispose();
    this.trailGeoL.dispose();
    this.trailGeoR.dispose();
    this.trailMat.dispose();
  }
}
