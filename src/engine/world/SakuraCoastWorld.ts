import * as THREE from 'three';
import {
  addInkOutline,
  createAnimeOceanMaterial,
  createAnimeSkyMaterial,
  createCelMaterial,
  createCoastalRoadTexture,
} from '../rendering/ToonMaterials';
import {
  ROAD_HALF_WIDTH,
  sampleTrack,
  type TrackSample,
} from '../physics/TrackSpline';
import {
  getPetalLineForSegment,
  getRampForSegment,
  PETAL_LINE_INTERVAL_M,
  RAMP_INTERVAL_M,
} from '../physics/TrackFeatures';

const CHUNK_LEN = 26;
const CHUNK_SUBDIV = 10;
const CHUNK_COUNT = 14; // 364m of coastal avenue streamed seamlessly!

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

interface SparkParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

/**
 * Endless Streaming Sakura Coast Downhill World.
 * Features cel-shaded Shinkai sky dome, sparkling Pacific ocean shader,
 * overhanging sakura cherry blossom avenue, Japanese coastal props,
 * 750 instanced drifting & wake-reactive sakura petals, and carving flow ribbons.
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
  private readonly roadMat: THREE.MeshToonMaterial;
  private readonly cliffMat: THREE.MeshToonMaterial;
  private readonly bluffMat: THREE.MeshToonMaterial;
  private readonly railMat: THREE.MeshToonMaterial;
  private readonly trunkMat: THREE.MeshToonMaterial;
  private readonly sakuraMats: THREE.MeshToonMaterial[];
  private readonly poleMat: THREE.MeshToonMaterial;
  private readonly mirrorOrangeMat: THREE.MeshToonMaterial;
  private readonly woodMat: THREE.MeshToonMaterial;
  private readonly toriiRedMat: THREE.MeshToonMaterial;

  private readonly chunks: RoadChunk[] = [];
  private activeMinChunk = -9999;

  // Instanced fluttering sakura petals
  private readonly petalCount = 720;
  private readonly petalMesh: THREE.InstancedMesh;
  private readonly petals: PetalParticle[] = [];
  private readonly dummyObj = new THREE.Object3D();

  // Coleman Slide glowing friction sparks
  private readonly sparkCount = 140;
  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly sparks: SparkParticle[] = [];

  // Streaming Coastal Launch Ramps & Glowing Sakura Collect Lines
  private readonly rampsGroup = new THREE.Group();
  private readonly renderedRampIds = new Map<number, THREE.Group>();
  private readonly rampSurfaceMat: THREE.MeshToonMaterial;
  private readonly rampSideMat: THREE.MeshToonMaterial;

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
    this.roadMat = createCelMaterial({ color: 0xffffff, map: this.roadTex });
    this.cliffMat = createCelMaterial({ color: '#58b368' }); // lush anime coastal hillside
    this.bluffMat = createCelMaterial({ color: '#d7c3a8' }); // sunlit coastal sandstone/retaining slope
    this.railMat = createCelMaterial({ color: '#f4f7fc', side: THREE.DoubleSide }); // crisp white coastal guardrail
    this.trunkMat = createCelMaterial({ color: '#5b4048' }); // warm sakura bark
    this.sakuraMats = [
      createCelMaterial({ color: '#ff8fb8' }),
      createCelMaterial({ color: '#ffb7d5' }),
      createCelMaterial({ color: '#ffd9eb' }),
    ];
    this.poleMat = createCelMaterial({ color: '#d4dce8' });
    this.mirrorOrangeMat = createCelMaterial({ color: '#ff7a2f' });
    this.woodMat = createCelMaterial({ color: '#9c6848' });
    this.toriiRedMat = createCelMaterial({ color: '#e64545' });
    this.rampSurfaceMat = createCelMaterial({ color: '#f4c794' });
    this.rampSideMat = createCelMaterial({ color: '#ff6ba9' });

    this.group.add(this.rampsGroup, this.collectGroup);

    // 4. Distant Enoshima-inspired coastal island, lighthouse & sailboats
    this.buildDistantScenery();

    // 5. Pool of recyclable coastal road chunks
    for (let i = 0; i < CHUNK_COUNT; i++) {
      const chunk = this.createEmptyChunk();
      this.chunks.push(chunk);
      this.group.add(chunk.group);
    }
    this.updateStreamingChunks(0);

    // 6. Instanced Sakura Petals
    const petalGeo = new THREE.PlaneGeometry(0.14, 0.085);
    const petalMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    });
    this.petalMesh = new THREE.InstancedMesh(petalGeo, petalMat, this.petalCount);
    this.petalMesh.frustumCulled = false;
    const c1 = new THREE.Color('#ff8fb8');
    const c2 = new THREE.Color('#ffc4de');
    const c3 = new THREE.Color('#fff0f7');
    for (let i = 0; i < this.petalCount; i++) {
      const col = i % 3 === 0 ? c1 : i % 3 === 1 ? c2 : c3;
      this.petalMesh.setColorAt(i, col);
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

    // 6B. Glowing Coleman Slide Sparks (shimmers beautifully under Cinema HDR Bloom!)
    const sparkGeo = new THREE.BoxGeometry(0.045, 0.045, 0.24);
    const sparkMat = new THREE.MeshBasicMaterial({ color: '#ffe896' });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, this.sparkCount);
    this.sparkMesh.frustumCulled = false;
    for (let i = 0; i < this.sparkCount; i++) {
      this.sparks.push({
        pos: new THREE.Vector3(0, -999, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.4,
      });
      this.dummyObj.position.set(0, -999, 0);
      this.dummyObj.scale.setScalar(0.001);
      this.dummyObj.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.sparkMesh);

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
    // Enoshima-like misty green island out on the Pacific horizon (+X, -Z)
    const islandMat = createCelMaterial({ color: '#4d9291' });
    const islandBase = new THREE.Mesh(new THREE.ConeGeometry(52, 26, 9), islandMat);
    islandBase.scale.set(1.6, 1, 1.1);
    islandBase.position.set(190, -2, -230);
    this.distantScenery.add(islandBase);

    const islandPeak = new THREE.Mesh(new THREE.ConeGeometry(28, 22, 8), islandMat);
    islandPeak.position.set(170, 5, -215);
    this.distantScenery.add(islandPeak);

    // Iconic white coastal lighthouse on the island
    const lh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 2.4, 16, 10),
      createCelMaterial({ color: '#ffffff' })
    );
    lh.position.set(172, 20, -216);
    this.distantScenery.add(lh);

    const lhCap = new THREE.Mesh(
      new THREE.ConeGeometry(2.3, 3.2, 10),
      this.toriiRedMat
    );
    lhCap.position.set(172, 29, -216);
    this.distantScenery.add(lhCap);

    // Distant stylized white sailboats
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
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertsPerStrip * 3), 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vertsPerStrip * 2), 2));
      const idx: number[] = [];
      for (let i = 0; i < CHUNK_SUBDIV; i++) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        // Correct upward (+Y) CCW winding: (b - a) x (c - a) = (+X) x (-Z) = +Y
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

  private populateChunk(chunk: RoadChunk, chunkIndex: number): void {
    chunk.index = chunkIndex;
    const sStart = chunkIndex * CHUNK_LEN;

    const roadPos = chunk.roadGeo.attributes.position as THREE.BufferAttribute;
    const roadUv = chunk.roadGeo.attributes.uv as THREE.BufferAttribute;
    const cliffPos = chunk.cliffGeo.attributes.position as THREE.BufferAttribute;
    const bluffPos = chunk.bluffGeo.attributes.position as THREE.BufferAttribute;
    const railPos = chunk.guardrailTopGeo.attributes.position as THREE.BufferAttribute;

    for (let i = 0; i <= CHUNK_SUBDIV; i++) {
      const t = i / CHUNK_SUBDIV;
      const s = sStart + t * CHUNK_LEN;
      sampleTrack(s, this.sSample);
      const { position: p, right: r, normal: n } = this.sSample;

      // Road strip: left (-ROAD_HALF_WIDTH) to right (+ROAD_HALF_WIDTH)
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

      // Left terraced green coastal cliff tucked tightly beneath left road curb (zero ocean seam gap!)
      const cliffHighX = lx - r.x * 22;
      const cliffHighY = ly + 11.5 + Math.sin(s * 0.08) * 1.6;
      const cliffHighZ = lz - r.z * 22;
      cliffPos.setXYZ(i * 2, cliffHighX, cliffHighY, cliffHighZ);
      cliffPos.setXYZ(i * 2 + 1, lx + r.x * 0.15, ly - 0.18, lz + r.z * 0.15);

      // Right coastal bluff tucked tightly beneath right road edge dropping down to the Pacific
      bluffPos.setXYZ(i * 2, rx - r.x * 0.12, ry - 0.12, rz - r.z * 0.12);
      bluffPos.setXYZ(i * 2 + 1, rx + r.x * 16, ry - 15.0, rz + r.z * 16);

      // Continuous crisp white ocean-side coastal guardrail ribbon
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

    // Clear & dispose old chunk props cleanly so infinite coastal cruising never leaks GPU memory
    while (chunk.propsGroup.children.length > 0) {
      const child = chunk.propsGroup.children[0];
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
      chunk.propsGroup.remove(child);
    }

    // Deterministic pseudo-random per chunk index
    const seed = (n: number) => {
      const x = Math.sin((chunkIndex * 73.13 + n * 19.71) * 12.9898) * 43758.5453;
      return x - Math.floor(x);
    };

    // 1. Overhanging Sakura Cherry Blossom Trees on cliff side (2–3 lush trees per 26m!)
    const treeCount = 3;
    for (let k = 0; k < treeCount; k++) {
      const s = sStart + ((k + 0.45) / treeCount) * CHUNK_LEN;
      sampleTrack(s, this.sSample);
      const tree = this.buildSakuraTree(seed(k + 1));
      const offsetOut = ROAD_HALF_WIDTH + 1.15 + seed(k + 10) * 1.4;
      tree.position
        .copy(this.sSample.position)
        .addScaledVector(this.sSample.right, -offsetOut);
      tree.position.y += 0.35;
      // Orient leaning gracefully over the coastal road!
      const roadAngle = Math.atan2(-this.sSample.tangent.x, -this.sSample.tangent.z);
      tree.rotation.y = roadAngle + (seed(k + 20) - 0.5) * 0.6;
      chunk.propsGroup.add(tree);
    }

    // 2. Ocean-side Guardrail Posts every 6.5m
    for (let k = 0; k < 4; k++) {
      const s = sStart + k * (CHUNK_LEN / 4);
      sampleTrack(s, this.sSample);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.92, 8), this.railMat);
      post.position
        .copy(this.sSample.position)
        .addScaledVector(this.sSample.right, ROAD_HALF_WIDTH + 0.12);
      post.position.y += 0.42;
      chunk.propsGroup.add(post);
    }

    // 3. Japanese Coastal Landmarks (Curved orange mirror / Coastal lamp / Torii Overlook)
    const mod = ((chunkIndex % 4) + 4) % 4;
    sampleTrack(sStart + CHUNK_LEN * 0.5, this.sSample);
    const yaw = Math.atan2(-this.sSample.tangent.x, -this.sSample.tangent.z);

    if (mod === 0) {
      // Classic Japanese curved orange coastal traffic mirror (カーブミラー)!
      const mirror = this.buildJapaneseCurveMirror();
      mirror.position
        .copy(this.sSample.position)
        .addScaledVector(this.sSample.right, ROAD_HALF_WIDTH + 0.32);
      mirror.rotation.y = yaw;
      chunk.propsGroup.add(mirror);
    } else if (mod === 1) {
      // Retro coastal streetlamp overhanging the sea lane
      const lamp = this.buildCoastalLamp();
      lamp.position
        .copy(this.sSample.position)
        .addScaledVector(this.sSample.right, ROAD_HALF_WIDTH + 0.25);
      lamp.rotation.y = yaw;
      chunk.propsGroup.add(lamp);
    } else if (mod === 2) {
      // Seaside Vermilion Torii Gate overlooking the Pacific cliffside!
      const torii = this.buildSeasideTorii();
      torii.position
        .copy(this.sSample.position)
        .addScaledVector(this.sSample.right, -(ROAD_HALF_WIDTH + 3.2));
      torii.position.y += 1.2;
      torii.rotation.y = yaw + Math.PI * 0.5;
      chunk.propsGroup.add(torii);
    } else {
      // Coastal wooden viewing deck & stone lantern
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

    // Graceful leaning trunk arching toward the coastal avenue (+X local)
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

    // Multi-puff stylized cel-shaded sakura blossom clouds!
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

  private buildJapaneseCurveMirror(): THREE.Group {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 3.6, 8), this.mirrorOrangeMat);
    pole.position.y = 1.8;
    pole.castShadow = true;
    addInkOutline(pole, 0.015);
    g.add(pole);

    const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 16), this.mirrorOrangeMat);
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
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 4.6, 10), this.toriiRedMat);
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

    // Wooden bench facing the Pacific ocean!
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.45, 2.2), this.woodMat);
    bench.position.set(0.3, 0.25, 0);
    addInkOutline(bench, 0.02);
    g.add(bench);
    return g;
  }

  private updateStreamingChunks(riderS: number): void {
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

  private updateStreamingFeatures(riderS: number, collectedOrbIds: Set<number>): void {
    // 1. Coastal Launch Ramps
    const curRampSeg = Math.floor(riderS / RAMP_INTERVAL_M);
    const wantedRamps = new Set<number>();
    for (let seg = Math.max(1, curRampSeg - 1); seg <= curRampSeg + 2; seg++) {
      wantedRamps.add(seg);
      if (!this.renderedRampIds.has(seg)) {
        const ramp = getRampForSegment(seg);
        if (ramp) {
          const g = this.buildRampMesh(ramp.sStart, ramp.length, ramp.lateralCenter, ramp.halfWidth, ramp.height);
          this.renderedRampIds.set(seg, g);
          this.rampsGroup.add(g);
        }
      }
    }
    for (const [id, g] of this.renderedRampIds) {
      if (!wantedRamps.has(id)) {
        g.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();
        });
        this.rampsGroup.remove(g);
        this.renderedRampIds.delete(id);
      }
    }

    // 2. Glowing S-Curve Sakura Petal Collection Lines
    const curLine = Math.floor((riderS - 35) / PETAL_LINE_INTERVAL_M);
    const wantedLines = new Set<number>();
    for (let li = Math.max(0, curLine); li <= curLine + 2; li++) {
      wantedLines.add(li);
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

    // Animate active orbs & remove collected or far-behind orbs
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

  private buildRampMesh(
    sStart: number,
    length: number,
    latCenter: number,
    halfW: number,
    height: number
  ): THREE.Group {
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

      // Top riding deck
      verts.push(lx + n.x * h, ly + n.y * h + 0.03, lz + n.z * h);
      verts.push(rx + n.x * h, ry + n.y * h + 0.03, rz + n.z * h);

      // Left & right side panels
      sideVerts.push(lx, ly, lz, lx + n.x * h, ly + n.y * h + 0.03, lz + n.z * h);
      sideVerts.push(rx, ry, rz, rx + n.x * h, ry + n.y * h + 0.03, rz + n.z * h);
    }

    for (let i = 0; i < steps; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);

      // Left skirt (4 verts per step: 0=Lbot, 1=Ltop, 2=Rbot, 3=Rtop)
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
    const sideMesh = new THREE.Mesh(sideGeo, this.rampSideMat);
    sideMesh.castShadow = true;
    g.add(sideMesh);

    // Bold glowing sakura chevron lip strip at the ramp takeoff edge!
    sampleTrack(sStart + length, this.sSample);
    const lip = new THREE.Mesh(
      new THREE.BoxGeometry(halfW * 2.02, 0.12, 0.32),
      new THREE.MeshBasicMaterial({ color: '#ff85c0' })
    );
    lip.position
      .copy(this.sSample.position)
      .addScaledVector(this.sSample.right, latCenter)
      .addScaledVector(this.sSample.normal, height + 0.02);
    lip.rotation.y = Math.atan2(-this.sSample.tangent.x, -this.sSample.tangent.z);
    g.add(lip);

    return g;
  }

  public emitSlideSparks(wheelL: THREE.Vector3, wheelR: THREE.Vector3, backwardDir: THREE.Vector3, count = 6): void {
    let emitted = 0;
    for (let i = 0; i < this.sparks.length && emitted < count; i++) {
      const sp = this.sparks[i];
      if (sp.life <= 0) {
        const src = emitted % 2 === 0 ? wheelL : wheelR;
        sp.pos.copy(src);
        sp.pos.y += 0.03;
        sp.vel
          .copy(backwardDir)
          .multiplyScalar(5.0 + Math.random() * 6.5)
          .add(new THREE.Vector3((Math.random() - 0.5) * 3.8, 1.4 + Math.random() * 2.8, (Math.random() - 0.5) * 3.8));
        sp.maxLife = 0.24 + Math.random() * 0.22;
        sp.life = sp.maxLife;
        emitted++;
      }
    }
  }

  /**
   * Triggers a stylized swirl burst of sakura petals around the longboard when landing tricks or pumping!
   */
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
    comboMult: number
  ): void {
    // Shift trail history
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
        const taper = (1 - i / (this.trailPoints - 1)) * 0.065;
        pos.setXYZ(i * 2, pt.x - taper, pt.y + 0.02, pt.z);
        pos.setXYZ(i * 2 + 1, pt.x + taper, pt.y + 0.02, pt.z);
      }
      pos.needsUpdate = true;
    };

    fillRibbon(this.trailGeoL, this.trailLHistory);
    fillRibbon(this.trailGeoR, this.trailRHistory);

    const targetOpacity = Math.min(0.72, intensity * 0.55 + (comboMult > 1 ? 0.22 : 0));
    this.trailMat.opacity += (targetOpacity - this.trailMat.opacity) * 0.14;
    if (comboMult >= 4) {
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
    // Clear cached petal lines so reset runs immediately respawn all glowing petal rings
    for (const entry of this.orbMeshes.values()) {
      this.collectGroup.remove(entry.mesh);
    }
    this.orbMeshes.clear();
    this.renderedPetalLines.clear();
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
    isSliding = false,
    riderForward?: THREE.Vector3
  ): void {
    this.time += dt;

    // 1. Stream infinite sakura coastal chunks + ramps + glowing petal collection lines
    this.updateStreamingChunks(riderS);
    this.updateStreamingFeatures(riderS, collectedOrbIds);

    // Emit Coleman Slide friction sparks!
    if (isSliding && riderForward) {
      this.tmpVec.copy(riderForward).negate();
      this.emitSlideSparks(leftWheelPos, rightWheelPos, this.tmpVec, 7);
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
        this.dummyObj.scale.set(s, s, s * 1.4);
      } else {
        this.dummyObj.position.set(0, -999, 0);
        this.dummyObj.scale.setScalar(0.001);
      }
      this.dummyObj.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;

    // 2. Keep sky dome, ocean plane & distant Enoshima silhouette tracking smoothly with rider
    this.skyMat.uniforms.uTime.value = this.time;
    this.skyMesh.position.copy(camPos);

    this.oceanMat.uniforms.uTime.value = this.time;
    this.oceanMat.uniforms.uCamPos.value.copy(camPos);
    this.oceanMesh.position.set(riderPos.x + 220, riderPos.y - 14.5, riderPos.z - 140);
    this.distantScenery.position.set(riderPos.x, riderPos.y, riderPos.z);

    // 3. Animate 720 fluttering & wake-reactive sakura petals
    for (let i = 0; i < this.petalCount; i++) {
      const p = this.petals[i];
      if (p.burstLife > 0) {
        p.burstLife -= dt;
        p.vel.y -= 3.2 * dt;
        p.vel.multiplyScalar(1 - dt * 1.4);
        p.pos.addScaledVector(p.vel, dt);
      } else {
        // Coastal breeze blows sakura petals from cliffside (-X) gently across the road toward the ocean (+X)
        const sway = Math.sin(this.time * 2.2 + p.phase) * 0.9;
        p.pos.x += (p.vel.x + sway * 0.5) * dt;
        p.pos.y += (p.vel.y + Math.cos(this.time * 1.8 + p.phase) * 0.25) * dt;
        p.pos.z += Math.sin(this.time * 1.4 + p.phase) * 0.4 * dt;

        // Recycle petals cleanly into the volume ahead of the skater
        const dz = p.pos.z - riderPos.z;
        const dy = p.pos.y - riderPos.y;
        const dx = p.pos.x - riderPos.x;
        if (dz > 14 || dz < -96 || dy < -4 || Math.abs(dx) > 26) {
          p.pos.set(
            riderPos.x - 12 + Math.random() * 24,
            riderPos.y + 1.5 + Math.random() * 11.5,
            riderPos.z + 4 - Math.random() * 92
          );
          p.scale = 0.7 + Math.random() * 0.85;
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

    // 4. Update carving flow ribbons
    this.updateRibbons(leftWheelPos, rightWheelPos, carveIntensity, comboMult);
  }

  public dispose(): void {
    this.roadTex.dispose();
    this.skyMat.dispose();
    this.oceanMat.dispose();
    this.trailGeoL.dispose();
    this.trailGeoR.dispose();
    this.trailMat.dispose();
  }
}
