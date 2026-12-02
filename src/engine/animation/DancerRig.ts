import * as THREE from 'three';
import {
  addInkOutline,
  createCelMaterial,
  createDeckTopTexture,
} from '../rendering/ToonMaterials';
import {
  DECK_PRESETS,
  DECK_SHAPES,
  OUTFIT_PRESETS,
  TRUCK_STYLES,
  WHEEL_STYLES,
  type BackgearId,
  type BoardConfig,
  type DeckPreset,
  type DeckShapeDef,
  type HeadgearId,
  type OutfitPreset,
  type RiderAppearance,
  type VisorStyleId,
} from '../types';
import type { LongboardSim } from '../physics/LongboardSim';
import type { FlowPoseState } from './FlowStateMachine';

const DECK_Y = 0.105; // default deck surface height above road

interface LimbParts {
  upper: THREE.Group;
  lower: THREE.Group;
  end: THREE.Group;
  upperLen: number;
  lowerLen: number;
}

/**
 * Stylized Cel-Shaded Anime Longboard Dancer + 46"/48" Twin-Tip Flexing Longboard.
 * Features analytical Two-Bone IK for both legs & arms, Regular <-> Switch stance mirroring,
 * procedural wind-fluttering scarf, and decoupled BoardController for Tiger Claw / Shuvit / Pivot.
 */
export class DancerRig {
  public readonly root = new THREE.Group(); // Placed at sim.worldPos & sim.worldQuat
  private readonly somersaultPivot = new THREE.Group(); // Shopify-style center-of-mass somersault flip pivot!
  private readonly somersaultInner = new THREE.Group();
  private readonly boardFrame = new THREE.Group(); // Tilted by carve roll + pitch + trick spins
  private readonly riderFrame = new THREE.Group(); // Skater local space above board

  // Longboard parts (V4.0 Workshop customizable 3D shapes, trucks & glowing wheels!)
  private deckMesh!: THREE.Mesh;
  private deckBasePositions!: Float32Array;
  private deckMat!: THREE.MeshToonMaterial;
  private truckHangerMat!: THREE.MeshToonMaterial;
  private truckBaseMat!: THREE.MeshToonMaterial;
  private wheelMat!: THREE.MeshToonMaterial;
  private wheelGlowMat!: THREE.MeshBasicMaterial;
  private frontTruckPivot = new THREE.Group();
  private rearTruckPivot = new THREE.Group();
  private wheels: THREE.Mesh[] = [];
  private currentDeckTex: THREE.CanvasTexture | null = null;
  private currentDeckLength = 1.24;
  private currentDeckY = DECK_Y;

  // Character rig parts
  private pelvis = new THREE.Group();
  private torso = new THREE.Group();
  private head = new THREE.Group();
  private leftEye!: THREE.Mesh;
  private rightEye!: THREE.Mesh;
  private cyberBarMesh!: THREE.Mesh;
  private scarfRoot = new THREE.Group();
  private scarfSegments: THREE.Group[] = [];
  private backpackGroup = new THREE.Group();
  private headgearGroups!: Record<HeadgearId, THREE.Group>;
  private activeVisorStyle: VisorStyleId = 'pill_eyes';

  private legL!: LimbParts;
  private legR!: LimbParts;
  private armL!: LimbParts;
  private armR!: LimbParts;
  private shieldBubble!: THREE.Mesh;

  // Dynamic outfit materials (swappable live from Wardrobe UI!)
  private matHoodie!: THREE.MeshToonMaterial;
  private matHoodieAccent!: THREE.MeshToonMaterial;
  private matPants!: THREE.MeshToonMaterial;
  private matShoes!: THREE.MeshToonMaterial;
  private matScarf!: THREE.MeshToonMaterial;
  private matHeadphones!: THREE.MeshToonMaterial;
  private matVisorGlow!: THREE.MeshBasicMaterial;

  // Reusable scratch vectors for zero-GC 60fps IK solving
  private readonly vHipL = new THREE.Vector3();
  private readonly vHipR = new THREE.Vector3();
  private readonly vShdL = new THREE.Vector3();
  private readonly vShdR = new THREE.Vector3();
  private readonly vFootL = new THREE.Vector3();
  private readonly vFootR = new THREE.Vector3();
  private readonly vHandL = new THREE.Vector3();
  private readonly vHandR = new THREE.Vector3();
  private readonly vPoleL = new THREE.Vector3();
  private readonly vPoleR = new THREE.Vector3();
  private readonly vArmPoleL = new THREE.Vector3();
  private readonly vArmPoleR = new THREE.Vector3();
  private readonly vBoardWorldGrab = new THREE.Vector3();

  private readonly ikDir = new THREE.Vector3();
  private readonly ikAxis = new THREE.Vector3();
  private readonly ikBendDir = new THREE.Vector3();
  private readonly ikMid = new THREE.Vector3();
  private readonly ikSeg = new THREE.Vector3();
  private readonly downAxis = new THREE.Vector3(0, -1, 0);
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly torsoWorldMat = new THREE.Matrix4();

  // Landing bounce spring & blink timer
  private landSquash = 0;
  private landSquashVel = 0;
  private blinkTimer = 2.6;
  private time = 0;

  // Expose wheel world positions for ribbon trails
  public readonly rearLeftWheelWorld = new THREE.Vector3();
  public readonly rearRightWheelWorld = new THREE.Vector3();

  constructor(outfit: OutfitPreset, deck: DeckPreset) {
    this.root.name = 'DancerRigRoot';
    this.somersaultPivot.position.set(0, 0.95, 0);
    this.somersaultInner.position.set(0, -0.95, 0);
    this.somersaultPivot.add(this.somersaultInner);
    this.somersaultInner.add(this.boardFrame);
    this.somersaultInner.add(this.riderFrame);
    this.root.add(this.somersaultPivot);

    this.initMaterials(outfit, deck);
    this.buildLongboard(deck);
    this.buildCharacter();
  }

  private initMaterials(outfit: OutfitPreset, deck: DeckPreset): void {
    this.matHoodie = createCelMaterial({ color: outfit.hoodie });
    this.matHoodieAccent = createCelMaterial({ color: outfit.hoodieAccent });
    this.matPants = createCelMaterial({ color: outfit.pants });
    this.matShoes = createCelMaterial({ color: outfit.shoes });
    this.matScarf = createCelMaterial({ color: outfit.scarf });
    this.matHeadphones = createCelMaterial({ color: outfit.headphones });
    this.matVisorGlow = new THREE.MeshBasicMaterial({ color: outfit.visorGlow });
    this.truckHangerMat = createCelMaterial({ color: '#d8e2f0' });
    this.truckBaseMat = createCelMaterial({ color: '#94a3b8' });
    this.wheelMat = createCelMaterial({ color: deck.wheelColor });
    this.wheelGlowMat = new THREE.MeshBasicMaterial({ color: deck.wheelColor });
  }

  public applyOutfit(outfit: OutfitPreset): void {
    this.matHoodie.color.set(outfit.hoodie);
    this.matHoodieAccent.color.set(outfit.hoodieAccent);
    this.matPants.color.set(outfit.pants);
    this.matShoes.color.set(outfit.shoes);
    this.matScarf.color.set(outfit.scarf);
    this.matHeadphones.color.set(outfit.headphones);
    this.matVisorGlow.color.set(outfit.visorGlow);
  }

  public applyDeck(deck: DeckPreset): void {
    if (this.currentDeckTex) this.currentDeckTex.dispose();
    this.currentDeckTex = createDeckTopTexture(deck, 'clear_center');
    this.deckMat.map = this.currentDeckTex;
    this.deckMat.needsUpdate = true;
    this.wheelMat.color.set(deck.wheelColor);
    this.wheelGlowMat.color.set(deck.wheelColor);
  }

  /**
   * V4.0 Real-Time 3D Longboard Workshop Applier:
   * Morphs deck 3D geometry (48" Dancer / 42" Freestyle / 39" Drop-Through Downhill / 44" Surf Pintail),
   * updates griptape cutout artwork, truck colors/wheelbase, and wheel radius/glow!
   */
  public applyBoardConfig(config: BoardConfig): void {
    const shape = DECK_SHAPES.find((s) => s.id === config.shapeId) ?? DECK_SHAPES[0];
    const deck = DECK_PRESETS.find((d) => d.id === config.deckId) ?? DECK_PRESETS[0];
    const truck = TRUCK_STYLES.find((t) => t.id === config.truckId) ?? TRUCK_STYLES[0];
    const wheel = WHEEL_STYLES.find((w) => w.id === config.wheelId) ?? WHEEL_STYLES[0];

    this.currentDeckLength = shape.lengthM;
    this.currentDeckY = shape.dropThrough ? DECK_Y - 0.024 : DECK_Y;

    // 1. Rebuild sculpted 3D deck mesh for exact shape silhouette!
    const newGeo = this.createSculptedDeckGeometry(shape);
    if (this.deckMesh) {
      this.boardFrame.remove(this.deckMesh);
      this.deckMesh.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();
      });
    }
    if (this.currentDeckTex) this.currentDeckTex.dispose();
    this.currentDeckTex = createDeckTopTexture(deck, config.griptapeId);
    this.deckMat.map = this.currentDeckTex;
    this.deckMat.needsUpdate = true;

    this.deckMesh = new THREE.Mesh(newGeo, this.deckMat);
    this.deckMesh.name = 'LongboardDeck';
    this.deckMesh.position.y = this.currentDeckY;
    this.deckMesh.castShadow = true;
    this.deckMesh.receiveShadow = true;
    addInkOutline(this.deckMesh, 0.009, '#191528');
    this.boardFrame.add(this.deckMesh);

    // 2. Update trucks wheelbase & anodized colors
    this.truckHangerMat.color.set(truck.hangerColor);
    this.truckBaseMat.color.set(truck.baseColor);
    const wb = shape.lengthM * 0.34;
    this.frontTruckPivot.position.set(0, DECK_Y - 0.042, -wb);
    this.rearTruckPivot.position.set(0, DECK_Y - 0.042, wb);

    // 3. Update wheel colors, size scale, & glowing neon bloom material!
    this.wheelMat.color.set(wheel.color);
    this.wheelGlowMat.color.set(wheel.color);
    const rScale = wheel.radius / 0.036;
    const wScale = wheel.width / 0.048;
    for (const wMesh of this.wheels) {
      wMesh.material = wheel.glow ? this.wheelGlowMat : this.wheelMat;
      wMesh.scale.set(rScale, wScale, rScale);
    }
  }

  public applyRiderAppearance(app: RiderAppearance): void {
    const outfit = OUTFIT_PRESETS.find((o) => o.id === app.outfitId) ?? OUTFIT_PRESETS[0];
    this.applyOutfit(outfit);

    if (this.headgearGroups) {
      (Object.keys(this.headgearGroups) as HeadgearId[]).forEach((k) => {
        this.headgearGroups[k].visible = k === app.headgearId;
      });
    }

    this.activeVisorStyle = app.visorId;
    if (this.cyberBarMesh) {
      this.cyberBarMesh.visible = app.visorId === 'cyber_bar';
      this.leftEye.visible = app.visorId !== 'cyber_bar';
      this.rightEye.visible = app.visorId !== 'cyber_bar';
    }

    this.applyBackgear(app.backgearId);
  }

  private applyBackgear(id: BackgearId): void {
    this.scarfRoot.visible = id === 'scarf';
    this.backpackGroup.visible = id === 'board_pack';
  }

  private createSculptedDeckGeometry(shape: DeckShapeDef): THREE.BoxGeometry {
    const segZ = 20;
    const segX = 4;
    const geo = new THREE.BoxGeometry(shape.widthM, 0.018, shape.lengthM, segX, 1, segZ);
    const pos = geo.attributes.position;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      const z = pos.getZ(i);
      const zn = z / (shape.lengthM * 0.5); // -1 (nose) to +1 (tail)
      const az = Math.abs(zn);

      let widthScale = 1.0;
      if (shape.pintail) {
        // Classic 44" Surf Pintail: wide surf nose (-0.3) tapering elegantly to a sharp tail (+1)!
        if (zn < -0.55) {
          const t = (-zn - 0.55) / 0.45;
          widthScale = Math.max(0.24, Math.cos(t * Math.PI * 0.48));
        } else if (zn > 0.15) {
          const t = (zn - 0.15) / 0.85;
          widthScale = Math.max(0.14, 1 - t * t * 0.86);
        }
      } else if (shape.dropThrough) {
        // 39" Downhill Drop-Through: aggressive deep wheel cutouts + narrow aerodynamic waist!
        if (az > 0.78) {
          const t = (az - 0.78) / 0.22;
          widthScale = Math.max(0.42, 1 - t * 0.58);
        } else if (az > 0.54 && az <= 0.78) {
          widthScale = 0.66; // deep drop-through cutout neck!
        } else {
          widthScale = 0.94 + Math.cos(zn * Math.PI) * 0.06;
        }
      } else {
        // Twin-Tip Dancer / Freestyle High-Kick symmetrical taper & wheel-well flare
        if (az > 0.68) {
          const t = (az - 0.68) / 0.32;
          widthScale = Math.max(0.32, Math.cos(t * Math.PI * 0.48));
        } else if (az > 0.52 && az < 0.68) {
          widthScale = 0.92;
        }
      }
      x *= widthScale;

      const concave = Math.pow(Math.abs(x) / (shape.widthM * 0.5), 2) * (shape.dropThrough ? 0.014 : 0.008);
      const kickStart = shape.pintail ? 0.8 : 0.72;
      const kick =
        az > kickStart && (!shape.pintail || zn > 0)
          ? Math.pow((az - kickStart) / (1 - kickStart), 1.8) * shape.kickHeight
          : 0;
      const camber = shape.dropThrough
        ? -Math.cos(zn * Math.PI * 0.5) * 0.012 // dropped racing rocker!
        : Math.cos(zn * Math.PI * 0.5) * 0.012;
      y += concave + kick + camber;

      pos.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    this.deckBasePositions = new Float32Array(pos.array.length);
    this.deckBasePositions.set(pos.array as Float32Array);
    return geo;
  }

  public triggerLandingSquash(strength: number): void {
    this.landSquashVel += strength * 1.4;
  }

  private buildLongboard(deck: DeckPreset): void {
    const defaultShape = DECK_SHAPES[0];
    this.currentDeckLength = defaultShape.lengthM;
    this.currentDeckY = DECK_Y;
    const geo = this.createSculptedDeckGeometry(defaultShape);

    this.currentDeckTex = createDeckTopTexture(deck, 'clear_center');
    this.deckMat = createCelMaterial({
      color: 0xffffff,
      map: this.currentDeckTex,
    });

    this.deckMesh = new THREE.Mesh(geo, this.deckMat);
    this.deckMesh.name = 'LongboardDeck';
    this.deckMesh.position.y = DECK_Y;
    this.deckMesh.castShadow = true;
    this.deckMesh.receiveShadow = true;
    addInkOutline(this.deckMesh, 0.009, '#191528');
    this.boardFrame.add(this.deckMesh);

    const buildTruck = (zPos: number, pivot: THREE.Group) => {
      pivot.position.set(0, DECK_Y - 0.042, zPos);

      const baseplate = new THREE.Mesh(
        new THREE.BoxGeometry(0.065, 0.025, 0.085),
        this.truckBaseMat
      );
      baseplate.position.y = 0.022;
      pivot.add(baseplate);

      const hanger = new THREE.Mesh(
        new THREE.CylinderGeometry(0.014, 0.014, 0.24, 10),
        this.truckHangerMat
      );
      hanger.rotation.z = Math.PI / 2;
      hanger.position.y = -0.016;
      addInkOutline(hanger, 0.005, '#191528');
      pivot.add(hanger);

      for (const side of [-1, 1]) {
        const wheel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.036, 0.036, 0.048, 16),
          this.wheelMat
        );
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(side * 0.125, -0.022, 0);
        wheel.castShadow = true;
        addInkOutline(wheel, 0.007, '#191528');

        const hub = new THREE.Mesh(
          new THREE.BoxGeometry(0.052, 0.022, 0.012),
          this.matHoodieAccent
        );
        wheel.add(hub);

        pivot.add(wheel);
        this.wheels.push(wheel);
      }

      this.boardFrame.add(pivot);
    };

    buildTruck(-0.42, this.frontTruckPivot);
    buildTruck(0.42, this.rearTruckPivot);
  }

  private buildCharacter(): void {
    const skinMat = createCelMaterial({ color: '#ffe1cf' });
    const darkVisorMat = createCelMaterial({ color: '#1b1b2f' });
    const soleMat = createCelMaterial({ color: '#f8fafc' });

    // --- Pelvis ---
    this.pelvis.position.set(0, 0.96, 0);
    const hipMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.06, 6, 12), this.matPants);
    hipMesh.rotation.z = Math.PI / 2;
    hipMesh.castShadow = true;
    addInkOutline(hipMesh, 0.012);
    this.pelvis.add(hipMesh);
    this.riderFrame.add(this.pelvis);

    // --- Torso (Oversized anime streetwear hoodie!) ---
    this.torso.position.set(0, 0.08, 0);
    this.pelvis.add(this.torso);

    const chestGeo = new THREE.CapsuleGeometry(0.155, 0.25, 8, 14);
    const chestMesh = new THREE.Mesh(chestGeo, this.matHoodie);
    chestMesh.position.set(0, 0.24, 0);
    chestMesh.scale.set(1.08, 1.0, 0.88);
    chestMesh.castShadow = true;
    addInkOutline(chestMesh, 0.015);
    this.torso.add(chestMesh);

    // Hoodie white chest stripe & front pocket
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.11, 0.06), this.matHoodieAccent);
    pocket.position.set(0, 0.14, -0.125);
    addInkOutline(pocket, 0.008);
    this.torso.add(pocket);

    // Draped hood collar on back
    const hoodBack = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), this.matHoodie);
    hoodBack.scale.set(1.15, 0.72, 0.85);
    hoodBack.position.set(0, 0.42, 0.12);
    addInkOutline(hoodBack, 0.012);
    this.torso.add(hoodBack);

    // --- Backgear A: Flowing Animated Sakura Scarf ---
    this.torso.add(this.scarfRoot);
    const scarfCollar = new THREE.Mesh(
      new THREE.TorusGeometry(0.125, 0.042, 8, 16),
      this.matScarf
    );
    scarfCollar.rotation.x = Math.PI / 2;
    scarfCollar.position.set(0, 0.46, 0);
    addInkOutline(scarfCollar, 0.009);
    this.scarfRoot.add(scarfCollar);

    let prevScarfParent: THREE.Object3D = this.scarfRoot;
    for (let i = 0; i < 4; i++) {
      const segGroup = new THREE.Group();
      segGroup.position.set(i === 0 ? 0.04 : 0, i === 0 ? 0.44 : 0, i === 0 ? 0.11 : 0.14);
      const segMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.095 - i * 0.012, 0.022, 0.16),
        this.matScarf
      );
      segMesh.position.z = 0.07;
      segMesh.castShadow = true;
      addInkOutline(segMesh, 0.007);
      segGroup.add(segMesh);
      prevScarfParent.add(segGroup);
      this.scarfSegments.push(segGroup);
      prevScarfParent = segGroup;
    }

    // --- Backgear B: Streetwear Skate Backpack ---
    this.backpackGroup.visible = false;
    const packBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.31, 0.13),
      this.matScarf
    );
    packBody.position.set(0, 0.25, 0.175);
    packBody.castShadow = true;
    addInkOutline(packBody, 0.01);
    const packPocket = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.13, 0.05),
      this.matHoodieAccent
    );
    packPocket.position.set(0, 0.17, 0.245);
    addInkOutline(packPocket, 0.007);
    this.backpackGroup.add(packBody, packPocket);
    this.torso.add(this.backpackGroup);

    // --- Head + 4 Swappable Headgear Styles & 3 Visor Styles ---
    this.head.position.set(0, 0.56, 0);
    this.torso.add(this.head);

    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 14), this.matHeadphones);
    headMesh.position.y = 0.1;
    headMesh.scale.set(1.02, 0.96, 1.0);
    headMesh.castShadow = true;
    addInkOutline(headMesh, 0.015);
    this.head.add(headMesh);

    const visor = new THREE.Mesh(
      new THREE.SphereGeometry(
        0.142,
        14,
        12,
        Math.PI * 0.65,
        Math.PI * 0.7,
        Math.PI * 0.3,
        Math.PI * 0.42
      ),
      darkVisorMat
    );
    visor.position.set(0, 0.09, -0.035);
    this.head.add(visor);

    // Pill / Happy Eyes + Cyber Bar Visor
    const eyeGeo = new THREE.CapsuleGeometry(0.016, 0.024, 4, 8);
    this.leftEye = new THREE.Mesh(eyeGeo, this.matVisorGlow);
    this.leftEye.position.set(-0.048, 0.102, -0.162);
    this.head.add(this.leftEye);

    this.rightEye = new THREE.Mesh(eyeGeo, this.matVisorGlow);
    this.rightEye.position.set(0.048, 0.102, -0.162);
    this.head.add(this.rightEye);

    this.cyberBarMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.17, 0.026, 0.024),
      this.matVisorGlow
    );
    this.cyberBarMesh.position.set(0, 0.105, -0.164);
    this.cyberBarMesh.visible = false;
    this.head.add(this.cyberBarMesh);

    // Headgear 1: Cat-Ear Headphones Helmet (default)
    const catHelmet = new THREE.Group();
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.175, 0.024, 8, 18, Math.PI),
      this.matHoodieAccent
    );
    band.position.y = 0.11;
    addInkOutline(band, 0.007);
    catHelmet.add(band);
    for (const side of [-1, 1]) {
      const cup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.062, 0.062, 0.045, 14),
        this.matHoodie
      );
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * 0.172, 0.105, 0);
      addInkOutline(cup, 0.008);
      catHelmet.add(cup);

      const antenna = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.12, 8), this.matScarf);
      antenna.position.set(side * 0.135, 0.255, 0.02);
      antenna.rotation.z = -side * 0.25;
      addInkOutline(antenna, 0.006);
      catHelmet.add(antenna);
    }

    // Headgear 2: Cozy Streetwear Knit Beanie
    const beanie = new THREE.Group();
    beanie.visible = false;
    const beanieCrown = new THREE.Mesh(
      new THREE.SphereGeometry(0.175, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      this.matScarf
    );
    beanieCrown.position.y = 0.135;
    addInkOutline(beanieCrown, 0.012);
    const beanieCuff = new THREE.Mesh(
      new THREE.TorusGeometry(0.168, 0.036, 8, 18),
      this.matHoodieAccent
    );
    beanieCuff.rotation.x = Math.PI / 2;
    beanieCuff.position.y = 0.155;
    addInkOutline(beanieCuff, 0.008);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), this.matHoodieAccent);
    pom.position.y = 0.315;
    addInkOutline(pom, 0.007);
    beanie.add(beanieCrown, beanieCuff, pom);

    // Headgear 3: Backward Streetwear Cap
    const cap = new THREE.Group();
    cap.visible = false;
    const capDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.174, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      this.matHoodie
    );
    capDome.position.y = 0.125;
    addInkOutline(capDome, 0.01);
    const capBrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.022, 0.16),
      this.matScarf
    );
    capBrim.position.set(0, 0.14, 0.175); // backward facing brim!
    capBrim.rotation.x = 0.14;
    addInkOutline(capBrim, 0.007);
    cap.add(capDome, capBrim);

    // Headgear 4: Twin Sakura Hair-Ribbons
    const ribbons = new THREE.Group();
    ribbons.visible = false;
    const hairBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.17, 0.02, 8, 18, Math.PI),
      this.matScarf
    );
    hairBand.position.y = 0.115;
    ribbons.add(hairBand);
    for (const side of [-1, 1]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.24, 0.02), this.matScarf);
      tail.position.set(side * 0.16, 0.06, 0.12);
      tail.rotation.z = side * 0.35;
      tail.rotation.x = 0.28;
      addInkOutline(tail, 0.007);
      ribbons.add(tail);
    }

    this.headgearGroups = {
      cat_helmet: catHelmet,
      beanie,
      cap,
      sakura_ribbons: ribbons,
    };
    this.head.add(catHelmet, beanie, cap, ribbons);

    // --- Two-Bone IK Limbs ---
    this.legL = this.createLegLimb(soleMat);
    this.legR = this.createLegLimb(soleMat);
    this.armL = this.createArmLimb(skinMat);
    this.armR = this.createArmLimb(skinMat);

    // --- V3.0 Sakura Protective Shield Bubble (visible when sim.hasShield) ---
    const shieldMat = new THREE.MeshBasicMaterial({
      color: '#ff79c6',
      transparent: true,
      opacity: 0.14,
      wireframe: false,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.shieldBubble = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 1), shieldMat);
    this.shieldBubble.position.set(0, 0.96, 0);
    this.shieldBubble.visible = false;
    const shieldWire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.07, 1),
      new THREE.MeshBasicMaterial({
        color: '#ffd6ec',
        wireframe: true,
        transparent: true,
        opacity: 0.28,
      })
    );
    this.shieldBubble.add(shieldWire);
    this.root.add(this.shieldBubble);
  }

  private createLegLimb(soleMat: THREE.MeshToonMaterial): LimbParts {
    const upperLen = 0.42;
    const lowerLen = 0.42;

    const upper = new THREE.Group();
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, upperLen - 0.1, 6, 12), this.matPants);
    thigh.position.y = -upperLen * 0.5;
    thigh.castShadow = true;
    addInkOutline(thigh, 0.013);
    upper.add(thigh);
    this.riderFrame.add(upper);

    const lower = new THREE.Group();
    // Baggy flared streetwear lower pant leg
    const shin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.102, lowerLen * 0.88, 12),
      this.matPants
    );
    shin.position.y = -lowerLen * 0.46;
    shin.castShadow = true;
    addInkOutline(shin, 0.013);
    lower.add(shin);
    this.riderFrame.add(lower);

    // Chunky skate sneaker!
    const end = new THREE.Group();
    const shoeUpper = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.068, 0.245), this.matShoes);
    shoeUpper.position.set(0, 0.048, -0.045);
    shoeUpper.castShadow = true;
    addInkOutline(shoeUpper, 0.01);
    end.add(shoeUpper);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.122, 0.024, 0.255), soleMat);
    sole.position.set(0, 0.012, -0.045);
    addInkOutline(sole, 0.006);
    end.add(sole);

    this.riderFrame.add(end);
    return { upper, lower, end, upperLen, lowerLen };
  }

  private createArmLimb(skinMat: THREE.MeshToonMaterial): LimbParts {
    const upperLen = 0.29;
    const lowerLen = 0.27;

    const upper = new THREE.Group();
    const sleeveUpper = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.064, upperLen - 0.08, 6, 10),
      this.matHoodie
    );
    sleeveUpper.position.y = -upperLen * 0.5;
    sleeveUpper.castShadow = true;
    addInkOutline(sleeveUpper, 0.011);
    upper.add(sleeveUpper);
    this.riderFrame.add(upper);

    const lower = new THREE.Group();
    const sleeveLower = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.06, lowerLen - 0.08, 6, 10),
      this.matHoodie
    );
    sleeveLower.position.y = -lowerLen * 0.5;
    sleeveLower.castShadow = true;
    addInkOutline(sleeveLower, 0.011);
    lower.add(sleeveLower);

    // White hoodie cuff
    const cuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.048, 0.045, 10),
      this.matHoodieAccent
    );
    cuff.position.y = -lowerLen + 0.025;
    lower.add(cuff);
    this.riderFrame.add(lower);

    const end = new THREE.Group();
    // Stylized streetwear hand with white Longboard Coleman Slide Puck Glove!
    const gloveMat = createCelMaterial({ color: '#24293b' });
    const puckMat = createCelMaterial({ color: '#ffffff' });
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), gloveMat);
    addInkOutline(hand, 0.008);
    end.add(hand);

    const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.014, 12), puckMat);
    puck.position.set(0, -0.036, 0);
    end.add(puck);
    this.riderFrame.add(end);

    return { upper, lower, end, upperLen, lowerLen };
  }

  /**
   * Analytical Two-Bone Inverse Kinematics Solver (zero GC allocations).
   */
  private solveTwoBoneIK(
    limb: LimbParts,
    origin: THREE.Vector3,
    target: THREE.Vector3,
    poleDir: THREE.Vector3
  ): void {
    const L1 = limb.upperLen;
    const L2 = limb.lowerLen;

    this.ikDir.subVectors(target, origin);
    let dist = this.ikDir.length();
    const minDist = Math.abs(L1 - L2) + 0.04;
    const maxDist = L1 + L2 - 0.015;
    dist = THREE.MathUtils.clamp(dist, minDist, maxDist);
    this.ikDir.normalize();

    // Law of cosines for bend angle at origin
    const cosAngle = THREE.MathUtils.clamp(
      (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist),
      -1,
      1
    );
    const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

    // Orthogonalize pole direction against ikDir
    this.ikBendDir
      .copy(poleDir)
      .addScaledVector(this.ikDir, -poleDir.dot(this.ikDir));
    if (this.ikBendDir.lengthSq() < 1e-5) {
      this.ikBendDir.set(0, 0, -1);
    } else {
      this.ikBendDir.normalize();
    }

    // Joint (knee / elbow) position
    this.ikMid
      .copy(origin)
      .addScaledVector(this.ikDir, L1 * cosAngle)
      .addScaledVector(this.ikBendDir, L1 * sinAngle);

    // Orient upper segment (local -Y points from origin to mid)
    limb.upper.position.copy(origin);
    this.ikSeg.subVectors(this.ikMid, origin).normalize();
    limb.upper.quaternion.setFromUnitVectors(this.downAxis, this.ikSeg);

    // Orient lower segment (local -Y points from mid to target)
    limb.lower.position.copy(this.ikMid);
    this.ikSeg.subVectors(target, this.ikMid).normalize();
    limb.lower.quaternion.setFromUnitVectors(this.downAxis, this.ikSeg);

    // Place end effector cleanly at clamped wrist/ankle endpoint (never detaches on extreme grabs!)
    limb.end.position.copy(origin).addScaledVector(this.ikDir, dist);
  }

  /**
   * Deforms the 48-inch bamboo deck vertices live according to sim.deckFlex!
   */
  private updateDeckFlex(flex: number): void {
    const pos = this.deckMesh.geometry.attributes.position;
    const base = this.deckBasePositions;
    const maxDip = flex * 0.036;
    const halfLen = this.currentDeckLength * 0.5;
    for (let i = 0; i < pos.count; i++) {
      const bz = base[i * 3 + 2];
      const by = base[i * 3 + 1];
      const zn = bz / halfLen;
      const weight = Math.max(0, Math.cos((zn / 0.75) * Math.PI * 0.5));
      pos.setY(i, by - maxDip * weight * weight);
    }
    pos.needsUpdate = true;
  }

  public update(dt: number, sim: LongboardSim, flow: FlowPoseState): void {
    this.time += dt;

    // 1. Root transform locked to kinematic road pose
    this.root.position.copy(sim.worldPos);
    this.root.quaternion.copy(sim.worldQuat);

    // Reset somersault pivot & rider frame baseline each frame
    this.somersaultPivot.position.set(0, 0.95, 0);
    this.somersaultPivot.rotation.set(0, 0, sim.wallRoll); // Banks smoothly onto 40deg left wallrides!
    this.riderFrame.position.set(0, 0, 0);
    this.riderFrame.rotation.set(0, 0, 0);

    // Update Sakura Shield aura bubble
    this.shieldBubble.visible = sim.hasShield && !sim.isBailing;
    if (this.shieldBubble.visible) {
      this.shieldBubble.rotation.y = this.time * 1.4;
      this.shieldBubble.rotation.x = Math.sin(this.time * 1.1) * 0.25;
      const pulse = 1.0 + Math.sin(this.time * 5.2) * 0.04;
      this.shieldBubble.scale.setScalar(pulse);
    }

    // === WIPEOUT / BAIL TUMBLE ANIMATION (board flies free, skater rolls & sprawls on asphalt!) ===
    if (sim.isBailing) {
      const bt = Math.min(1, sim.bailElapsed / sim.bailDuration);
      const recoverT = bt > 0.78 ? (bt - 0.78) / 0.22 : 0; // smooth spring-back onto deck in last 22%
      const bailAmt = 1 - recoverT * recoverT;

      // Board flies & tumbles freely using sim.bailBoardOffset / bailBoardRot!
      this.boardFrame.position.copy(sim.bailBoardOffset).multiplyScalar(bailAmt);
      this.boardFrame.rotation.set(
        sim.bailBoardRot.x * bailAmt,
        sim.bailBoardRot.y * bailAmt,
        sim.bailBoardRot.z * bailAmt
      );

      // Skater tumbles forward onto asphalt, performs 1 shoulder roll, then sprawls flat!
      const rollPhase = Math.min(1, bt / 0.45);
      const rollEase = 1 - Math.pow(1 - rollPhase, 3);
      this.riderFrame.position.set(0, 0.22 * bailAmt, 0.12 * bailAmt);
      this.riderFrame.rotation.order = 'YXZ';
      this.riderFrame.rotation.set(
        -1.46 * bailAmt, // flat on asphalt!
        sim.bailDir * 0.45 * bailAmt,
        sim.bailDir * rollEase * Math.PI * 2 * bailAmt
      );

      this.pelvis.position.set(0, 0.88 - 0.08 * bailAmt, 0);
      this.pelvis.rotation.set(0, 0, 0);
      this.torso.rotation.set(-0.18 * bailAmt, 0, Math.sin(this.time * 12) * 0.12 * bailAmt);
      this.head.rotation.set(0.25 * bailAmt, Math.sin(this.time * 16) * 0.35 * bailAmt, 0);

      // Comical dizzy wide/squinted X-eyes!
      this.leftEye.scale.set(1.6, 0.32, 1);
      this.rightEye.scale.set(1.6, 0.32, 1);
      this.leftEye.rotation.z = this.time * 10;
      this.rightEye.rotation.z = -this.time * 10;

      // Sprawled arms & legs during tumble
      const flail = Math.sin(this.time * 15) * 0.18 * (1 - bt);
      this.vFootL.set(-0.28, 0.14 + flail, -0.35);
      this.vFootR.set(0.28, 0.14 - flail, 0.38);
      this.vHandL.set(-0.56, 1.18 + flail, -0.32);
      this.vHandR.set(0.56, 1.12 - flail, 0.25);

      this.pelvis.updateMatrix();
      this.torso.updateMatrix();
      this.riderFrame.updateMatrixWorld(true);

      this.vHipL.set(-0.095, -0.02, 0).applyMatrix4(this.pelvis.matrix);
      this.vHipR.set(0.095, -0.02, 0).applyMatrix4(this.pelvis.matrix);
      this.vPoleL.set(-0.3, 0.1, -1.0);
      this.vPoleR.set(0.3, 0.1, -1.0);
      this.solveTwoBoneIK(this.legL, this.vHipL, this.vFootL, this.vPoleL);
      this.solveTwoBoneIK(this.legR, this.vHipR, this.vFootR, this.vPoleR);

      this.torsoWorldMat.multiplyMatrices(this.pelvis.matrix, this.torso.matrix);
      this.vShdL.set(-0.185, 0.39, 0).applyMatrix4(this.torsoWorldMat);
      this.vShdR.set(0.185, 0.39, 0).applyMatrix4(this.torsoWorldMat);
      this.vArmPoleL.set(-0.5, -0.3, 0.8);
      this.vArmPoleR.set(0.5, -0.3, 0.8);
      this.solveTwoBoneIK(this.armL, this.vShdL, this.vHandL, this.vArmPoleL);
      this.solveTwoBoneIK(this.armR, this.vShdR, this.vHandR, this.vArmPoleR);

      this.boardFrame.updateMatrixWorld(true);
      this.rearLeftWheelWorld.set(-0.125, 0.036, 0.42).applyMatrix4(this.boardFrame.matrixWorld);
      this.rearRightWheelWorld.set(0.125, 0.036, 0.42).applyMatrix4(this.boardFrame.matrixWorld);
      return;
    }

    // Restore crisp normal eye shape/rotation when riding
    this.leftEye.scale.set(1, 1, 1);
    this.rightEye.scale.set(1, 1, 1);
    this.leftEye.rotation.z = 0;
    this.rightEye.rotation.z = 0;

    // Landing squash spring-damper
    const squashAcc = -this.landSquash * 120 - this.landSquashVel * 15;
    this.landSquashVel += squashAcc * dt;
    this.landSquash = THREE.MathUtils.clamp(this.landSquash + this.landSquashVel * dt, -0.05, 0.24);

    // 2. Deck flex, wheel spin, & kingpin truck turn
    this.updateDeckFlex(sim.deckFlex);
    this.frontTruckPivot.rotation.y = -sim.truckSteer;
    this.rearTruckPivot.rotation.y = sim.truckSteer;
    for (const w of this.wheels) {
      w.rotation.x = -sim.wheelSpin;
    }

    // 3. Stance sign: +1 = Regular (facing +X ocean side), -1 = Switch (facing -X cliff side)
    const stanceSign = 1 - 2 * flow.stanceBlend;
    const p = flow.trickProgress;
    const trick = flow.activeTrick;

    // 4. Independent BoardController (Carve Roll + Ramp Pitch + Coleman Slide + ALL 12 Dancing/Freestyle Tricks!)
    let boardPosX = 0;
    let boardPosY = 0;
    let boardPosZ = 0;
    let boardPitch = sim.rampPitch; // follows coastal ramp incline & parabolic nose pitch!
    let boardYaw = sim.slideAngle; // kicks out ~61deg during Coleman Glove-Down Slide!
    let boardRoll = -sim.lean * 0.34;

    // Rider global jump / body spin / crouch directives
    let riderJumpY = 0;
    let riderSpinYaw = sim.slideAngle * 0.82;
    let crouchExtra = sim.isRampAir ? 0.12 : 0;
    let hipOffsetX = sim.lean * 0.18;
    let hipOffsetZ = 0;
    let torsoLeanZ = -sim.lean * 0.38;
    let torsoPitchX = -0.14 - Math.min(0.14, sim.speed * 0.008);
    let headLookBackYaw = 0;

    // Default surfboard/longboard stance targets in rider local space (Y measured from road = 0)
    const footYBase = this.currentDeckY + 0.012 - sim.deckFlex * 0.022;
    this.vFootL.set(0.015 * stanceSign, footYBase, -0.27); // Front foot near nose
    this.vFootR.set(-0.015 * stanceSign, footYBase, 0.27); // Back foot near tail

    // Default wide flowy arms
    const armSwing = Math.sin(this.time * 2.4) * 0.05;
    this.vHandL.set(-0.32 * stanceSign + sim.lean * 0.14, 1.08 + armSwing, -0.44);
    this.vHandR.set(0.28 * stanceSign + sim.lean * 0.12, 1.04 - armSwing, 0.42);

    // Foot yaw angles
    let footLYaw = -stanceSign * 1.15;
    let footRYaw = -stanceSign * 1.38;
    let torsoYaw = -stanceSign * 1.12;

    // --- V3.0 50-50 & Boardslide Grind Rail Stances ---
    if (sim.isGrinding && !trick) {
      const bal = sim.grindBalance;
      crouchExtra = 0.22;
      torsoPitchX = -0.24;
      torsoLeanZ = -bal * 0.34;
      if (sim.grindStyle === 'boardslide') {
        // 90deg perpendicular Boardslide across the rail!
        boardYaw = stanceSign * Math.PI * 0.5;
        riderSpinYaw = stanceSign * Math.PI * 0.46;
        torsoYaw = -stanceSign * 0.45;
      } else {
        // Crisp parallel 50-50 truck lock!
        boardYaw = 0;
        boardRoll = bal * 0.14;
      }
      this.vFootL.set(0.02 * stanceSign, footYBase, -0.34);
      this.vFootR.set(-0.02 * stanceSign, footYBase, 0.34);
      this.vHandL.set(-0.56 * stanceSign, 1.24 + bal * 0.22, -0.28);
      this.vHandR.set(0.56 * stanceSign, 1.24 - bal * 0.22, 0.28);
    } else if (sim.nitroActive && !trick && sim.slideBlend < 0.1) {
      // Blazing Nitro Downhill Aero-Tuck!
      crouchExtra = 0.28;
      torsoPitchX = -0.58;
      torsoYaw = -stanceSign * 0.55;
      this.vFootL.set(0, footYBase, -0.34);
      this.vFootR.set(0, footYBase, 0.3);
      this.vHandL.set(-0.22 * stanceSign, 0.78, -0.18);
      this.vHandR.set(0.24 * stanceSign, 0.84, 0.48);
    } else if (sim.slideBlend > 0.05 && !trick) {
      const sb = sim.slideBlend;
      const sd = sim.slideDir; // +1 right slide, -1 left slide
      crouchExtra += sb * 0.34;
      hipOffsetX = sd * sb * 0.24;
      torsoPitchX = -0.45 * sb - 0.14 * (1 - sb);
      torsoLeanZ = -sd * 0.42 * sb;
      this.vFootL.set(0.02, footYBase, -0.32);
      this.vFootR.set(-0.02, footYBase, 0.32);
      // Inner hand plants white slide puck directly onto the coastal asphalt!
      if (sd > 0) {
        this.vHandR.set(0.46 * sb + 0.28 * (1 - sb), 0.045 * sb + 1.04 * (1 - sb), 0.05);
        this.vHandL.set(-0.42, 1.18 - sb * 0.12, -0.34);
      } else {
        this.vHandL.set(-0.46 * sb - 0.32 * (1 - sb), 0.045 * sb + 1.08 * (1 - sb), 0.05);
        this.vHandR.set(0.42, 1.18 - sb * 0.12, 0.34);
      }
    } else if (sim.isPushing && !trick) {
      const ph = sim.pushPhase;
      const stride = Math.sin(ph * Math.PI * 2);
      const lift = Math.max(0, -Math.sin(ph * Math.PI * 2));
      this.vFootL.set(0, footYBase, -0.14);
      footLYaw = 0;
      this.vFootR.set(
        -0.27 * stanceSign,
        0.025 + lift * 0.18,
        -0.18 + stride * 0.34
      );
      footRYaw = 0;
      torsoYaw = -stanceSign * 0.25;
      crouchExtra = 0.08 + Math.max(0, stride) * 0.05;
      torsoPitchX = -0.28;
      this.vHandL.set(-0.24, 1.02, -0.34 - stride * 0.18);
      this.vHandR.set(0.24, 1.02, 0.12 + stride * 0.24);
    } else if (sim.isBraking && !trick) {
      this.vFootL.set(0, footYBase, -0.18);
      footLYaw = 0;
      this.vFootR.set(-0.28 * stanceSign, 0.025, 0.15);
      footRYaw = 0;
      torsoYaw = -stanceSign * 0.3;
      crouchExtra = 0.12;
    }

    // --- 12 Signature Longboard Dancing & Freestyle Tricks! ---
    if (trick === 'cross_step') {
      const s1 = Math.sin(p * Math.PI);
      const stepArc = Math.sin(Math.min(1, p * 2.0) * Math.PI);
      const stepArc2 = Math.sin(Math.max(0, p * 2.0 - 1.0) * Math.PI);
      this.vFootR.set(
        -0.08 * stanceSign * stepArc,
        footYBase + stepArc * 0.13,
        THREE.MathUtils.lerp(0.28, -0.45, s1)
      );
      this.vFootL.set(
        0.07 * stanceSign * stepArc2,
        footYBase + stepArc2 * 0.11,
        THREE.MathUtils.lerp(-0.26, 0.18, s1 * 0.85)
      );
      hipOffsetZ = THREE.MathUtils.lerp(0.05, -0.22, s1);
      crouchExtra = 0.05 * s1;
      torsoYaw = -stanceSign * (1.2 + Math.sin(p * Math.PI * 2) * 0.32);
      boardRoll += Math.sin(p * Math.PI * 2) * 0.16;
      this.vHandL.set(-0.46 * stanceSign, 1.24 + s1 * 0.12, hipOffsetZ - 0.36);
      this.vHandR.set(0.46 * stanceSign, 1.18 + s1 * 0.14, hipOffsetZ + 0.36);
    } else if (trick === 'look_back') {
      // 回眸交叉步 (Look Back): elegant cross-step to nose while twisting torso & gazing back over shoulder!
      const s1 = Math.sin(p * Math.PI);
      const stepArc = Math.sin(Math.min(1, p * 2.0) * Math.PI);
      this.vFootR.set(
        -0.09 * stanceSign * stepArc,
        footYBase + stepArc * 0.14,
        THREE.MathUtils.lerp(0.28, -0.46, s1)
      );
      this.vFootL.set(
        0.06 * stanceSign,
        footYBase + Math.sin(Math.max(0, p * 2 - 1) * Math.PI) * 0.09,
        THREE.MathUtils.lerp(-0.26, 0.1, s1 * 0.8)
      );
      hipOffsetZ = THREE.MathUtils.lerp(0.04, -0.26, s1);
      torsoYaw = -stanceSign * 1.1 + stanceSign * s1 * 1.35; // dramatic backward shoulder twist!
      headLookBackYaw = stanceSign * s1 * 1.25;
      boardRoll += s1 * 0.18 * stanceSign;
      this.vHandL.set(-0.52 * stanceSign, 1.3 + s1 * 0.14, hipOffsetZ - 0.28);
      this.vHandR.set(0.42 * stanceSign, 1.12, hipOffsetZ + 0.45);
    } else if (trick === 'peter_pan') {
      const w = p * Math.PI * 4;
      const lLift = Math.max(0, Math.sin(w));
      const rLift = Math.max(0, -Math.sin(w));
      const walkZ = -0.12 * Math.sin(p * Math.PI);
      this.vFootL.set(
        Math.cos(w) * 0.11,
        footYBase + lLift * 0.12,
        walkZ - 0.24 + Math.sin(w * 0.5) * 0.16
      );
      this.vFootR.set(
        -Math.cos(w) * 0.11,
        footYBase + rLift * 0.12,
        walkZ + 0.22 - Math.sin(w * 0.5) * 0.16
      );
      boardRoll += Math.cos(w) * 0.22;
      hipOffsetX += Math.cos(w) * 0.08;
      hipOffsetZ = walkZ;
      torsoYaw = -stanceSign * 0.95 + Math.sin(w) * 0.28;
      this.vHandL.set(-0.48 * stanceSign, 1.18 + lLift * 0.14, walkZ - 0.3);
      this.vHandR.set(0.48 * stanceSign, 1.18 + rLift * 0.14, walkZ + 0.3);
    } else if (trick === 'walk_the_dog') {
      // 遛狗步 (Walk the Dog): brisk 6-step nimble rhythmic dance down nose & back with subtle deck micro-seesaw!
      const w = p * Math.PI * 6;
      const lLift = Math.max(0, Math.sin(w));
      const rLift = Math.max(0, -Math.sin(w));
      const travel = Math.sin(p * Math.PI) * 0.26;
      this.vFootL.set(0.05 * Math.cos(w), footYBase + lLift * 0.11, -0.18 - travel + Math.sin(w) * 0.12);
      this.vFootR.set(-0.05 * Math.cos(w), footYBase + rLift * 0.11, 0.22 - travel - Math.sin(w) * 0.12);
      boardPitch += Math.sin(w * 0.5) * 0.09;
      boardRoll += Math.cos(w) * 0.14;
      hipOffsetZ = -travel * 0.85;
      torsoYaw = -stanceSign * 0.72 + Math.sin(w * 0.5) * 0.24;
      this.vHandL.set(-0.46 * stanceSign, 1.2 + rLift * 0.12, hipOffsetZ - 0.32);
      this.vHandR.set(0.46 * stanceSign, 1.2 + lLift * 0.12, hipOffsetZ + 0.32);
    } else if (trick === 'pivot_180') {
      const liftEnv = Math.sin(p * Math.PI);
      const smoothP = p * p * (3 - 2 * p);
      boardPitch -= liftEnv * 0.42;
      boardPosY = liftEnv * 0.085;
      boardYaw += smoothP * Math.PI;
      riderSpinYaw += smoothP * Math.PI;

      this.vFootL.set(0, footYBase + liftEnv * 0.02, -0.39);
      this.vFootR.set(0, footYBase + liftEnv * 0.16, 0.24);
      hipOffsetZ = -0.18 * liftEnv;
      crouchExtra = 0.09 * liftEnv;
      this.vHandL.set(-0.45 * stanceSign, 1.2 + liftEnv * 0.12, -0.35);
      this.vHandR.set(0.45 * stanceSign, 1.16 + liftEnv * 0.12, 0.35);
    } else if (trick === 'pirouette') {
      const smoothP = p * p * (3 - 2 * p);
      const hop = Math.sin(p * Math.PI) * 0.14;
      riderSpinYaw += smoothP * Math.PI * 2;
      riderJumpY = hop;
      const stepL = Math.sin(p * Math.PI * 2) * 0.12;
      this.vFootL.set(0.06, footYBase + hop + Math.max(0, stepL), -0.16);
      this.vFootR.set(-0.06, footYBase + hop + Math.max(0, -stepL), 0.16);
      const armSpread = 0.52 + Math.sin(p * Math.PI) * 0.18;
      this.vHandL.set(-armSpread, 1.32 + hop, -0.12);
      this.vHandR.set(armSpread, 1.32 + hop, 0.12);
      torsoPitchX = -0.06;
    } else if (trick === 'bigspin') {
      // BIGSPIN (大旋板): Rider hops & spins 180° while the 48" deck whips 360° same direction -> lands Fakie/Switch!
      const airT = THREE.MathUtils.clamp((p - 0.12) / 0.76, 0, 1);
      const airArc = Math.sin(airT * Math.PI);
      const smoothAir = airT * airT * (3 - 2 * airT);
      riderJumpY = airArc * 0.52;
      riderSpinYaw += smoothAir * Math.PI; // Rider turns 180°
      boardYaw += smoothAir * Math.PI * 2; // Deck whips full 360°!
      boardPosY = airArc * 0.24;
      boardPitch += Math.sin(airT * Math.PI) * 0.18;

      this.vFootL.set(0.03, footYBase + riderJumpY + 0.15 * airArc, -0.25);
      this.vFootR.set(-0.03, footYBase + riderJumpY + 0.15 * airArc, 0.25);
      crouchExtra = p < 0.12 ? (p / 0.12) * 0.15 : p > 0.88 ? (1 - (p - 0.88) / 0.12) * 0.16 : 0;
      this.vHandL.set(-0.5 * stanceSign, 1.32 + riderJumpY, -0.24);
      this.vHandR.set(0.5 * stanceSign, 1.32 + riderJumpY, 0.24);
    } else if (trick === 'moonwalk_360') {
      // 圆月旋板 (No-Comply 360°): Front foot plants on asphalt, back foot scoops 48" board in a crescent-moon 360° arc!
      const scoopT = THREE.MathUtils.clamp((p - 0.15) / 0.7, 0, 1);
      const scoopArc = Math.sin(scoopT * Math.PI);
      const smoothScoop = scoopT * scoopT * (3 - 2 * scoopT);
      // Board sweeps gracefully out in a wide crescent arc beside rider and spins 360° back under feet!
      boardPosX = Math.sin(scoopT * Math.PI) * 0.36 * stanceSign;
      boardPosY = scoopArc * 0.26;
      boardYaw += smoothScoop * Math.PI * 2 * stanceSign;
      boardRoll += scoopArc * 0.35 * stanceSign;

      if (p < 0.42) {
        // Front foot plants firmly onto asphalt while back leg scoops!
        const plantEnv = Math.sin((p / 0.42) * Math.PI);
        this.vFootL.set(-0.26 * stanceSign, 0.025 + (1 - plantEnv) * 0.08, -0.18);
        this.vFootR.set(0.12 * stanceSign * plantEnv, footYBase + plantEnv * 0.22, 0.32);
        crouchExtra = 0.14 * plantEnv;
      } else {
        // Light hop back onto returning board!
        const hopT = (p - 0.42) / 0.58;
        const hopArc = Math.sin(hopT * Math.PI);
        riderJumpY = hopArc * 0.34;
        this.vFootL.set(0, footYBase + riderJumpY + 0.08 * hopArc, -0.26);
        this.vFootR.set(0, footYBase + riderJumpY + 0.08 * hopArc, 0.26);
      }
      this.vHandL.set(-0.48 * stanceSign, 1.18 + riderJumpY, -0.3);
      this.vHandR.set(0.48 * stanceSign, 1.24 + riderJumpY, 0.28);
    } else if (trick === 'aero_grab') {
      // 手抓板 (Aero Grab / Early Grab): Crouch, grab the rail tightly with right hand, leap high holding board to sneakers!
      const airT = THREE.MathUtils.clamp((p - 0.14) / 0.72, 0, 1);
      const airArc = Math.sin(airT * Math.PI);
      riderJumpY = airArc * 0.62;
      boardPosY = airArc * 0.58;
      boardRoll += airArc * 0.28 * stanceSign;
      boardPitch += airArc * 0.16;

      this.vFootL.set(0.02, footYBase + boardPosY + 0.02, -0.27);
      this.vFootR.set(-0.02, footYBase + boardPosY + 0.02, 0.27);
      crouchExtra = p < 0.14 ? (p / 0.14) * 0.24 : airArc * 0.22;
      torsoPitchX = -0.42 * airArc - 0.16;

      // Right hand locks squarely onto the lifted longboard rail!
      this.vBoardWorldGrab.set(0.11 * stanceSign, DECK_Y + boardPosY + 0.04, 0.02);
      this.vHandR.copy(this.vBoardWorldGrab);
      // Left hand extends high & back for steezy anime grab silhouette!
      this.vHandL.set(-0.56 * stanceSign, 1.46 + riderJumpY, -0.25);
    } else if (trick === 'finger_flip') {
      // 小鲤鱼 (Koi Finger Flip): Pop tail up -> hand flicks nose -> board leaps & flips forward like a leaping carp!
      const airT = THREE.MathUtils.clamp((p - 0.15) / 0.72, 0, 1);
      const airArc = Math.sin(airT * Math.PI);
      riderJumpY = airArc * 0.56;

      if (p < 0.18) {
        const t = p / 0.18;
        boardPitch += t * 0.75; // sharp tail stomp lifts nose right toward hand!
        crouchExtra = t * 0.2;
        this.vHandL.set(0.0, DECK_Y + 0.35 * t + 0.15, -0.45);
      } else if (p < 0.87) {
        const flipT = (p - 0.18) / 0.69;
        const flipArc = Math.sin(flipT * Math.PI);
        // Carp-leap trajectory: arcs upward & slightly forward while doing crisp pitch+roll 360° flip!
        boardPosY = flipArc * 0.54 + 0.04;
        boardPosZ = -flipArc * 0.22;
        boardPitch += flipT * Math.PI * 2;
        boardRoll += flipT * Math.PI * 2 * stanceSign;

        this.vFootL.set(-0.06, footYBase + riderJumpY + 0.18 * airArc, -0.24);
        this.vFootR.set(0.06, footYBase + riderJumpY + 0.18 * airArc, 0.24);
        // Flick hand follows through gracefully upward!
        this.vHandL.set(-0.34 * stanceSign, 1.38 + riderJumpY, -0.42);
        this.vHandR.set(0.46 * stanceSign, 1.28 + riderJumpY, 0.26);
        torsoPitchX = -0.26 * airArc;
      } else {
        const landT = (p - 0.87) / 0.13;
        crouchExtra = Math.sin(landT * Math.PI) * 0.18;
      }
    } else if (trick === 'tiger_claw') {
      const airT = THREE.MathUtils.clamp((p - 0.12) / 0.76, 0, 1);
      const airArc = Math.sin(airT * Math.PI);
      riderJumpY = airArc * 0.56;

      if (p < 0.16) {
        const t = p / 0.16;
        boardPitch += t * 0.55;
        crouchExtra = t * 0.15;
      } else if (p < 0.86) {
        const grabPhase = (p - 0.16) / 0.7;
        const grabArc = Math.sin(grabPhase * Math.PI);
        boardPosY = 0.52 * grabArc + 0.06;
        boardPosX = 0.22 * stanceSign * grabArc;
        boardPitch += grabPhase * Math.PI * 2;
        boardYaw += grabArc * 0.45 * stanceSign;
        boardRoll += grabArc * 0.42 * stanceSign;

        this.vFootL.set(-0.08 * stanceSign, footYBase + riderJumpY + 0.16 * airArc, -0.24);
        this.vFootR.set(0.08 * stanceSign, footYBase + riderJumpY + 0.22 * airArc, 0.24);

        this.vBoardWorldGrab.set(boardPosX, DECK_Y + boardPosY, boardPosZ);
        this.vHandR.copy(this.vBoardWorldGrab);
        this.vHandL.set(-0.48 * stanceSign, 1.48 + riderJumpY, -0.18);
        torsoPitchX = -0.32 * airArc;
      } else {
        const landT = (p - 0.86) / 0.14;
        crouchExtra = Math.sin(landT * Math.PI) * 0.18;
      }
    } else if (trick === 'ghostride_kickflip') {
      // 鬼步踢翻 (Ghostride Kickflip): Hop off deck -> jog 2 quick steps beside board -> flick 360° barrel roll -> jump back on!
      const sideEnv = Math.sin(p * Math.PI);
      const stepOffX = -0.44 * stanceSign * Math.min(1, sideEnv * 1.6);
      hipOffsetX = stepOffX;

      if (p > 0.16 && p < 0.84) {
        // Two lively jogging steps on the asphalt beside the rolling 48" board!
        const runT = (p - 0.16) / 0.68;
        const runWave = runT * Math.PI * 4;
        this.vFootL.set(stepOffX - 0.06, 0.03 + Math.max(0, Math.sin(runWave)) * 0.16, -0.15 + Math.cos(runWave) * 0.2);
        this.vFootR.set(stepOffX + 0.06, 0.03 + Math.max(0, -Math.sin(runWave)) * 0.16, 0.15 - Math.cos(runWave) * 0.2);
        torsoYaw = -stanceSign * 0.2;
        footLYaw = 0;
        footRYaw = 0;
        // Board does crisp longitudinal 360° kickflip at runT 0.35..0.85!
        if (runT > 0.32 && runT < 0.88) {
          const fl = (runT - 0.32) / 0.56;
          boardPosY = Math.sin(fl * Math.PI) * 0.34;
          boardRoll += fl * Math.PI * 2 * stanceSign;
        }
        this.vHandL.set(stepOffX - 0.28, 1.08, -0.22 - Math.cos(runWave) * 0.18);
        this.vHandR.set(stepOffX + 0.28, 1.08, 0.12 + Math.cos(runWave) * 0.18);
      } else {
        // Light hop off / back onto the deck
        const hop = Math.sin(p * Math.PI) * 0.25;
        riderJumpY = hop;
        this.vFootL.set(stepOffX * 0.4, footYBase + hop, -0.26);
        this.vFootR.set(stepOffX * 0.4, footYBase + hop, 0.26);
      }
    } else if (trick === 'frontflip' || trick === 'backflip') {
      // AERIAL FRONTFLIP (V) & BACKFLIP (X): Full 360° somersault around center of mass!
      const airT = THREE.MathUtils.clamp((p - 0.1) / 0.78, 0, 1);
      const airArc = Math.sin(airT * Math.PI);
      const smoothFlip = airT * airT * (3 - 2 * airT);
      const flipSign = trick === 'frontflip' ? -1 : 1; // -X pitches nose forward (Frontflip), +X pitches back (Backflip)

      // Elevate entire somersaultPivot dramatically into the sky for unmistakable upside-down hangtime!
      const liftY = sim.isRampAir ? airArc * 0.65 : airArc * 1.42;
      this.somersaultPivot.position.y = 0.95 + liftY;
      this.somersaultPivot.rotation.x = flipSign * smoothFlip * Math.PI * 2;

      // Stylish tucked somersault posture with board glued cleanly under sneakers!
      crouchExtra = p < 0.1 ? (p / 0.1) * 0.24 : airArc * 0.26;
      torsoPitchX = trick === 'frontflip' ? -0.48 * airArc - 0.14 : 0.28 * airArc - 0.08;
      this.vFootL.set(0.02, footYBase + 0.04 * airArc, -0.27);
      this.vFootR.set(-0.02, footYBase + 0.04 * airArc, 0.27);
      if (trick === 'frontflip') {
        // Tight aerodynamic grab/tuck arms
        this.vHandL.set(-0.32 * stanceSign, 0.92, -0.34);
        this.vHandR.set(0.32 * stanceSign, 0.92, 0.28);
      } else {
        // Wide layout backflip anime arms!
        this.vHandL.set(-0.56 * stanceSign, 1.38, -0.22);
        this.vHandR.set(0.56 * stanceSign, 1.38, 0.22);
      }
    } else if (trick === 'manual') {
      const wobble = Math.sin(flow.manualTime * 5.6) * 0.05 + Math.cos(flow.manualTime * 3.1) * 0.03;
      boardPitch = -0.31 + wobble;
      boardPosY = 0.095;
      this.vFootL.set(0, footYBase + 0.01, -0.4);
      this.vFootR.set(0, footYBase + 0.21, 0.18);
      hipOffsetZ = -0.22;
      crouchExtra = 0.05;
      this.vHandL.set(-0.54 * stanceSign, 1.24 + wobble * 1.4, -0.38);
      this.vHandR.set(0.54 * stanceSign, 1.2 - wobble * 1.4, 0.22);
    }

    // 5. Apply Board Transform
    this.boardFrame.position.set(boardPosX, boardPosY, boardPosZ);
    this.boardFrame.rotation.order = 'YXZ';
    this.boardFrame.rotation.set(boardPitch, boardYaw, boardRoll);

    // 6. Apply Pelvis / Torso / Head Procedural Pose (with landing squash!)
    const pelvisY = 0.94 + riderJumpY - crouchExtra - this.landSquash * 0.28 - Math.abs(sim.lean) * 0.05;
    this.riderFrame.rotation.y = riderSpinYaw;

    this.pelvis.position.set(hipOffsetX, pelvisY, hipOffsetZ);
    this.pelvis.rotation.set(0, torsoYaw, torsoLeanZ * 0.55);

    this.torso.rotation.order = 'YXZ';
    this.torso.rotation.set(torsoPitchX - this.landSquash * 0.25, 0, torsoLeanZ * 0.65);

    // Head looks ahead down the coastal curve (or glances gracefully back during Look Back!)
    this.head.rotation.order = 'YXZ';
    this.head.rotation.set(0.08, -torsoYaw * 0.85 - sim.lean * 0.28 + headLookBackYaw, -torsoLeanZ * 0.4);

    // Periodic cute anime blink (adapts to pill_eyes vs happy_arcs!)
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) this.blinkTimer = 2.4 + Math.random() * 2.5;
    const blinking = this.blinkTimer < 0.11;
    if (this.activeVisorStyle === 'happy_arcs') {
      this.leftEye.scale.set(1.45, blinking ? 0.14 : 0.45, 1);
      this.rightEye.scale.set(1.45, blinking ? 0.14 : 0.45, 1);
    } else {
      this.leftEye.scale.set(1, blinking ? 0.15 : 1.0, 1);
      this.rightEye.scale.set(1, blinking ? 0.15 : 1.0, 1);
    }

    // 7. Wind-fluttering coastal sakura scarf physics
    const windSpeed = 8 + sim.speed * 0.7;
    for (let i = 0; i < this.scarfSegments.length; i++) {
      const seg = this.scarfSegments[i];
      const wave = Math.sin(this.time * windSpeed - i * 1.15);
      const lift = Math.min(0.65, sim.speed * 0.032);
      seg.rotation.x = lift * (i === 0 ? 0.45 : 0.15) + wave * (0.14 + i * 0.05);
      seg.rotation.y = -sim.lean * 0.26 + Math.cos(this.time * (windSpeed * 0.7) - i) * 0.16;
    }

    // 8. Compute exact hip & shoulder origins in riderFrame space and run Two-Bone IK!
    this.pelvis.updateMatrix();
    this.torso.updateMatrix();
    this.riderFrame.updateMatrixWorld(true);

    // Transform local hip sockets to riderFrame space
    this.vHipL.set(-0.095, -0.02, 0).applyMatrix4(this.pelvis.matrix);
    this.vHipR.set(0.095, -0.02, 0).applyMatrix4(this.pelvis.matrix);

    // Knee bend poles point forward-outward relative to rider torso facing
    this.vPoleL.set(-0.35, 0.1, -1.0).applyAxisAngle(this.upAxis, torsoYaw);
    this.vPoleR.set(0.35, 0.1, -1.0).applyAxisAngle(this.upAxis, torsoYaw);

    this.solveTwoBoneIK(this.legL, this.vHipL, this.vFootL, this.vPoleL);
    this.solveTwoBoneIK(this.legR, this.vHipR, this.vFootR, this.vPoleR);
    this.legL.end.rotation.set(0, footLYaw, boardRoll * 0.5);
    this.legR.end.rotation.set(0, footRYaw, boardRoll * 0.5);

    // Transform shoulder sockets through pelvis -> torso to riderFrame space
    this.torsoWorldMat.multiplyMatrices(this.pelvis.matrix, this.torso.matrix);
    this.vShdL.set(-0.185, 0.39, 0).applyMatrix4(this.torsoWorldMat);
    this.vShdR.set(0.185, 0.39, 0).applyMatrix4(this.torsoWorldMat);

    this.vArmPoleL.set(-0.5, -0.3, 0.8).applyAxisAngle(this.upAxis, torsoYaw);
    this.vArmPoleR.set(0.5, -0.3, 0.8).applyAxisAngle(this.upAxis, torsoYaw);

    this.solveTwoBoneIK(this.armL, this.vShdL, this.vHandL, this.vArmPoleL);
    this.solveTwoBoneIK(this.armR, this.vShdR, this.vHandR, this.vArmPoleR);

    // Keep track of rear wheels world positions for carving flow ribbons
    this.boardFrame.updateMatrixWorld(true);
    this.rearLeftWheelWorld.set(-0.125, 0.036, 0.42).applyMatrix4(this.boardFrame.matrixWorld);
    this.rearRightWheelWorld.set(0.125, 0.036, 0.42).applyMatrix4(this.boardFrame.matrixWorld);
  }

  public dispose(): void {
    if (this.currentDeckTex) this.currentDeckTex.dispose();
  }
}
