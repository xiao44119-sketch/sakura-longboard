import * as THREE from 'three';
import type { DeckPreset, GriptapeStyleId } from '../types';

let cachedToonRamp3: THREE.DataTexture | null = null;
let cachedToonRamp4: THREE.DataTexture | null = null;

/**
 * Crisp 3-band anime cel-shading gradient map (NearestFilter for hard terminators).
 */
export function getToonRamp(bands: 3 | 4 = 3): THREE.DataTexture {
  if (bands === 3 && cachedToonRamp3) return cachedToonRamp3;
  if (bands === 4 && cachedToonRamp4) return cachedToonRamp4;

  const values = bands === 3 ? [118, 195, 255] : [102, 162, 218, 255];
  const data = new Uint8Array(values.length * 4);
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    data[i * 4 + 0] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = Math.min(255, Math.round(v * 1.04)); // subtle cool shadow lift
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, values.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;

  if (bands === 3) cachedToonRamp3 = tex;
  else cachedToonRamp4 = tex;
  return tex;
}

export interface CelMaterialOptions {
  color: THREE.ColorRepresentation;
  bands?: 3 | 4;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  map?: THREE.Texture | null;
  side?: THREE.Side;
  transparent?: boolean;
  opacity?: number;
  vertexColors?: boolean;
}

export function createCelMaterial(opts: CelMaterialOptions): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color: opts.color,
    gradientMap: getToonRamp(opts.bands ?? 3),
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    map: opts.map ?? null,
    side: opts.side ?? THREE.FrontSide,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    vertexColors: opts.vertexColors ?? false,
  });
}

const outlineMaterials = new Map<string, THREE.MeshBasicMaterial>();

export function getInkOutlineMaterial(color = '#1b1729'): THREE.MeshBasicMaterial {
  let mat = outlineMaterials.get(color);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.BackSide,
      depthWrite: true,
    });
    outlineMaterials.set(color, mat);
  }
  return mat;
}

/**
 * Adds a crisp inverted-hull anime ink outline child mesh.
 * Fast, WebGL2/WebGPU agnostic, zero Z-fighting on smooth stylized meshes.
 */
export function addInkOutline(
  mesh: THREE.Mesh,
  thickness = 0.016,
  color = '#1b1729',
  scaleFallback = false
): THREE.Mesh {
  let geo = mesh.geometry;
  let outlineMesh: THREE.Mesh;

  if (scaleFallback) {
    outlineMesh = new THREE.Mesh(geo, getInkOutlineMaterial(color));
    outlineMesh.scale.setScalar(1 + thickness);
  } else {
    // Extrude along smooth vertex normals in a cloned geometry for uniform anime line thickness
    const cloned = geo.clone();
    const pos = cloned.attributes.position;
    const norm = cloned.attributes.normal;
    if (pos && norm) {
      // Average normals per quantized vertex position so hard-edge boxes don't split!
      const avg = new Map<string, [number, number, number]>();
      for (let i = 0; i < pos.count; i++) {
        const key = `${Math.round(pos.getX(i) * 1000)}_${Math.round(pos.getY(i) * 1000)}_${Math.round(pos.getZ(i) * 1000)}`;
        const prev = avg.get(key);
        if (prev) {
          prev[0] += norm.getX(i);
          prev[1] += norm.getY(i);
          prev[2] += norm.getZ(i);
        } else {
          avg.set(key, [norm.getX(i), norm.getY(i), norm.getZ(i)]);
        }
      }
      for (let i = 0; i < pos.count; i++) {
        const key = `${Math.round(pos.getX(i) * 1000)}_${Math.round(pos.getY(i) * 1000)}_${Math.round(pos.getZ(i) * 1000)}`;
        const n = avg.get(key)!;
        const len = Math.hypot(n[0], n[1], n[2]) || 1;
        pos.setXYZ(
          i,
          pos.getX(i) + (n[0] / len) * thickness,
          pos.getY(i) + (n[1] / len) * thickness,
          pos.getZ(i) + (n[2] / len) * thickness
        );
      }
      pos.needsUpdate = true;
    }
    outlineMesh = new THREE.Mesh(cloned, getInkOutlineMaterial(color));
  }

  outlineMesh.name = `${mesh.name || 'mesh'}_ink`;
  outlineMesh.castShadow = false;
  outlineMesh.receiveShadow = false;
  mesh.add(outlineMesh);
  return outlineMesh;
}

/**
 * Generates a stylized Japanese coastal asphalt road texture with center dashes,
 * coastal blue bike/skate lane borders, subtle aggregate grain, and scattered sakura petals.
 */
export function createCoastalRoadTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Warm sun-baked coastal lavender-slate asphalt
  ctx.fillStyle = '#4c566e';
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical coastal concrete bands
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, '#626d87');
  grad.addColorStop(0.09, '#4c566e');
  grad.addColorStop(0.5, '#525d77');
  grad.addColorStop(0.91, '#4c566e');
  grad.addColorStop(1.0, '#68748f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Fine stylized asphalt speckles
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const alpha = Math.random() * 0.08;
    ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(24,28,45,${alpha})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Left & Right crisp white edge shoulders
  ctx.fillStyle = '#f4f7ff';
  ctx.fillRect(w * 0.075, 0, w * 0.016, h);
  ctx.fillRect(w * 0.909, 0, w * 0.016, h);

  // Seaward (Right) Kamakura-style sky-blue coastal skate lane stripe
  ctx.fillStyle = 'rgba(72, 186, 255, 0.42)';
  ctx.fillRect(w * 0.84, 0, w * 0.065, h);

  // Crisp Japanese dashed center line
  ctx.fillStyle = '#fff5e4';
  const dashCount = 4;
  const dashPitch = h / dashCount;
  for (let i = 0; i < dashCount; i++) {
    ctx.fillRect(w * 0.493, i * dashPitch + dashPitch * 0.16, w * 0.014, dashPitch * 0.52);
  }

  // Subtle painted dancing lane chevrons on right lane
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 7;
  for (let i = 0; i < 2; i++) {
    const cy = i * (h / 2) + h * 0.25;
    ctx.beginPath();
    ctx.moveTo(w * 0.855, cy + 28);
    ctx.lineTo(w * 0.872, cy);
    ctx.lineTo(w * 0.89, cy + 28);
    ctx.stroke();
  }

  // Scattered fallen sakura petals near cliffside edge (left) & across road
  for (let i = 0; i < 190; i++) {
    const bias = Math.random() < 0.65 ? Math.pow(Math.random(), 2.1) * 0.42 : Math.random();
    const px = bias * w;
    const py = Math.random() * h;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.random() * Math.PI * 2);
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255, 179, 212, 0.72)' : 'rgba(255, 218, 234, 0.75)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 5 + Math.random() * 4, 2.5 + Math.random() * 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates V4.0 rich hand-crafted longboard top deck graphics (8 patterns) + 3 griptape cutout styles!
 */
export function createDeckTopTexture(
  preset: DeckPreset,
  griptapeId: GriptapeStyleId = 'clear_center'
): THREE.CanvasTexture {
  const w = 256;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // 1. Base bamboo / dark lacquer finish
  ctx.fillStyle = preset.baseColor;
  ctx.fillRect(0, 0, w, h);

  // Subtle wood grain
  ctx.strokeStyle = 'rgba(110, 75, 40, 0.14)';
  ctx.lineWidth = 2;
  for (let x = 16; x < w; x += 18) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + Math.sin(x) * 6, h);
    ctx.stroke();
  }

  // 2. Signature Artistic Centerpiece Pattern (8 distinct handcrafted styles!)
  ctx.save();
  if (preset.pattern === 'wave') {
    for (let y = 260; y < 760; y += 64) {
      ctx.strokeStyle = preset.accentA;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.35, y - 42, w * 0.65, y + 42, w, y);
      ctx.stroke();
      ctx.strokeStyle = preset.accentB;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, y + 16);
      ctx.bezierCurveTo(w * 0.35, y - 24, w * 0.65, y + 54, w, y + 16);
      ctx.stroke();
    }
  } else if (preset.pattern === 'cyber') {
    ctx.strokeStyle = preset.accentA;
    ctx.lineWidth = 4;
    for (let i = 0; i < 12; i++) {
      const yy = 240 + i * 48;
      ctx.beginPath();
      ctx.moveTo(24, yy);
      ctx.lineTo(w * 0.4, yy);
      ctx.lineTo(w * 0.55, yy + 22);
      ctx.lineTo(w - 24, yy + 22);
      ctx.stroke();
      ctx.fillStyle = i % 2 === 0 ? preset.accentB : preset.accentA;
      ctx.beginPath();
      ctx.arc(w * 0.55, yy + 22, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (preset.pattern === 'gold_zen') {
    // Kintsugi gold lacquer veins + zen circles
    ctx.strokeStyle = preset.accentA;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(w * 0.2, 240);
    ctx.lineTo(w * 0.55, 420);
    ctx.lineTo(w * 0.3, 610);
    ctx.lineTo(w * 0.78, 790);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.32)';
    ctx.lineWidth = 3;
    for (let r = 24; r <= 96; r += 24) {
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.5, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (preset.pattern === 'crimson_moon') {
    ctx.fillStyle = preset.accentA;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, 76, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = preset.baseColor;
    ctx.beginPath();
    ctx.arc(w * 0.58, h * 0.48, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = preset.accentB;
    ctx.lineWidth = 4;
    ctx.strokeRect(36, 290, w - 72, 444);
  } else if (preset.pattern === 'aurora') {
    const ag = ctx.createLinearGradient(0, 240, w, 780);
    ag.addColorStop(0, preset.accentA);
    ag.addColorStop(0.5, preset.accentB);
    ag.addColorStop(1, '#38bdf8');
    ctx.fillStyle = ag;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(0, 240, w, 544);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 340);
    ctx.lineTo(w * 0.78, h * 0.5);
    ctx.lineTo(w * 0.5, 684);
    ctx.lineTo(w * 0.22, h * 0.5);
    ctx.closePath();
    ctx.stroke();
  } else if (preset.pattern === 'sunset') {
    const sg = ctx.createLinearGradient(0, 250, 0, 770);
    sg.addColorStop(0, preset.accentA);
    sg.addColorStop(1, preset.accentB);
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, 78, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = preset.baseColor;
    for (let y = h * 0.5 + 12; y < h * 0.5 + 80; y += 16) {
      ctx.fillRect(40, y, w - 80, 6);
    }
  } else {
    // Classic sakura / bamboo dancing center stripe + 5-petal sakura bloom!
    ctx.fillStyle = preset.accentA;
    ctx.globalAlpha = 0.28;
    ctx.fillRect(w * 0.47, h * 0.28, w * 0.06, h * 0.44);
    ctx.globalAlpha = 1;
    ctx.translate(w * 0.5, h * 0.5);
    for (let i = 0; i < 5; i++) {
      ctx.rotate((Math.PI * 2) / 5);
      ctx.fillStyle = preset.accentA;
      ctx.beginPath();
      ctx.ellipse(0, -28, 13, 22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fff5d6';
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 3. Griptape Cutout Style Layer
  if (griptapeId === 'full_race') {
    ctx.fillStyle = 'rgba(24, 27, 38, 0.88)';
    ctx.fillRect(0, 0, w, h);
    // Bold racing center stripe + side pin stripes
    ctx.fillStyle = preset.accentA;
    ctx.fillRect(w * 0.45, 0, w * 0.1, h);
    ctx.fillStyle = preset.accentB;
    ctx.fillRect(w * 0.12, 0, 8, h);
    ctx.fillRect(w * 0.88 - 8, 0, 8, h);
  } else if (griptapeId === 'sakura_cutout') {
    ctx.fillStyle = '#1f2330';
    ctx.fillRect(0, 0, w, h * 0.26);
    ctx.fillRect(0, h * 0.74, w, h * 0.26);
    // Stylish diagonal geometric grip bands on flanks
    ctx.beginPath();
    ctx.moveTo(0, h * 0.26);
    ctx.lineTo(w * 0.34, h * 0.5);
    ctx.lineTo(0, h * 0.74);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(w, h * 0.26);
    ctx.lineTo(w * 0.66, h * 0.5);
    ctx.lineTo(w, h * 0.74);
    ctx.closePath();
    ctx.fill();
  } else {
    // Classic clear-center dancing griptape
    ctx.fillStyle = '#1f2330';
    ctx.fillRect(0, 0, w, h * 0.25);
    ctx.fillRect(0, h * 0.75, w, h * 0.25);
    ctx.fillRect(0, h * 0.25, w * 0.16, h * 0.5);
    ctx.fillRect(w * 0.84, h * 0.25, w * 0.16, h * 0.5);
  }

  // Accent chevron bands
  ctx.fillStyle = preset.accentA;
  ctx.fillRect(0, h * 0.23, w, 12);
  ctx.fillRect(0, h * 0.75 - 12, w, 12);
  ctx.fillStyle = preset.accentB;
  ctx.fillRect(0, h * 0.248, w, 6);
  ctx.fillRect(0, h * 0.752 - 6, w, 6);

  // Truck bolt dots
  ctx.fillStyle = '#ffffff';
  for (const ty of [h * 0.16, h * 0.84]) {
    for (const dx of [-18, 18]) {
      for (const dy of [-22, 22]) {
        ctx.beginPath();
        ctx.arc(w * 0.5 + dx, ty + dy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Glowing neon anime chevron booster strip texture for Turbo Boost Pads!
 */
export function createTurboPadTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#14172b';
  ctx.fillRect(0, 0, w, h);

  // Side neon borders
  ctx.fillStyle = '#22d3ee';
  ctx.fillRect(8, 0, 14, h);
  ctx.fillRect(w - 22, 0, 14, h);

  // 4 bold glowing cyan-pink chevrons pointing forward (-Z / top of canvas)
  for (let i = 0; i < 4; i++) {
    const cy = 65 + i * 120;
    ctx.strokeStyle = i % 2 === 0 ? '#38f2ff' : '#ff72b6';
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(46, cy + 48);
    ctx.lineTo(w * 0.5, cy - 22);
    ctx.lineTo(w - 46, cy + 48);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Anime Sky Dome shader with live V3.0 biome color uniforms (Sakura / Sunset Beach / Red Canyon / Snow).
 */
export function createAnimeSkyMaterial(sunDir: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
      uTime: { value: 0 },
      uZenith: { value: new THREE.Color('#2873e6') },
      uMid: { value: new THREE.Color('#6bc2fa') },
      uHorizon: { value: new THREE.Color('#ffd9e0') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.02;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, -0.2, 1.0);

        vec3 seaMist = mix(uHorizon, uMid, 0.35);

        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.32, h));
        col = mix(col, uZenith, smoothstep(0.28, 0.85, h));
        col = mix(seaMist, col, smoothstep(-0.12, 0.04, h));

        // Stylized warm sun glow & crisp anime sun disc
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        col += vec3(1.0, 0.78, 0.65) * pow(sunDot, 10.0) * 0.45;
        col += vec3(1.0, 0.95, 0.84) * smoothstep(0.9965, 0.9982, sunDot) * 1.05;

        // Billowing cel-shaded Shinkai cumulus clouds above horizon
        if (d.y > 0.02) {
          vec2 cloudUV = d.xz / (d.y + 0.22) * 1.45 + vec2(uTime * 0.008, -uTime * 0.004);
          float n = fbm(cloudUV);
          float cloudMask = smoothstep(0.50, 0.56, n) * smoothstep(0.02, 0.14, d.y) * smoothstep(0.85, 0.35, d.y);
          float cloudShade = smoothstep(0.54, 0.68, fbm(cloudUV + vec2(0.18, -0.12)));
          vec3 cloudShadowCol = mix(vec3(0.76, 0.82, 0.96), uHorizon, 0.26);
          vec3 cloudLitCol = vec3(1.0, 0.98, 0.99);
          vec3 cloudCol = mix(cloudShadowCol, cloudLitCol, cloudShade);
          cloudCol += uHorizon * pow(sunDot, 4.0) * 0.28;
          col = mix(col, cloudCol, cloudMask * 0.90);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Stylized cel-shaded sparkling anime Pacific ocean shader with live V3.0 biome tinting.
 */
export function createAnimeOceanMaterial(sunDir: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone().normalize() },
      uCamPos: { value: new THREE.Vector3() },
      uShallow: { value: new THREE.Color('#29c2e0') },
      uMidSea: { value: new THREE.Color('#1a80d9') },
      uDeepSea: { value: new THREE.Color('#144dad') },
      uFog: { value: new THREE.Color('#f4dfec') },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        wp.y += sin(wp.x * 0.09 + uTime * 1.3) * 0.22 + cos(wp.z * 0.07 + uTime * 1.1) * 0.18;
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uCamPos;
      uniform vec3 uShallow;
      uniform vec3 uMidSea;
      uniform vec3 uDeepSea;
      uniform vec3 uFog;
      varying vec3 vWorldPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float dist = length(p - uCamPos.xz);

        float wave1 = sin(p.x * 0.24 + p.y * 0.05 + uTime * 1.45);
        float wave2 = sin(p.x * 0.11 - p.y * 0.19 + uTime * 1.05 + sin(p.x * 0.07) * 1.8);
        float streak = sin(p.x * 0.55 + sin(p.y * 0.12 + uTime * 0.9) * 2.2 - uTime * 1.9);
        float w = (wave1 + wave2) * 0.5;

        float coastT = smoothstep(8.0, 120.0, vWorldPos.x - (uCamPos.x - 10.0));
        vec3 col = mix(uShallow, uMidSea, smoothstep(0.0, 0.42, coastT + w * 0.06));
        col = mix(col, uDeepSea, smoothstep(0.42, 1.0, coastT));

        float band = smoothstep(0.76, 0.84, streak) * (1.0 - smoothstep(40.0, 260.0, dist));
        col = mix(col, vec3(0.66, 0.94, 1.0), band * 0.36);

        float foamWave = sin(vWorldPos.x * 0.55 - uTime * 2.2 + sin(vWorldPos.z * 0.08) * 1.8);
        float foamMask = smoothstep(0.84, 0.92, foamWave) * (1.0 - smoothstep(10.0, 48.0, abs(vWorldPos.x - uCamPos.x)));
        col = mix(col, vec3(0.96, 0.99, 1.0), foamMask * 0.65);

        vec3 viewDir = normalize(uCamPos - vWorldPos);
        vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
        vec3 fakeN = normalize(vec3(wave1 * 0.10, 1.0, wave2 * 0.10));
        float spec = pow(max(dot(fakeN, halfVec), 0.0), 48.0);
        vec2 cell = floor(p * 1.15 + vec2(0.0, uTime * 1.1));
        float glint = step(0.86, hash(cell)) * smoothstep(0.06, 0.22, spec);
        col += vec3(1.0, 0.97, 0.88) * (glint * 0.9 + smoothstep(0.55, 0.68, spec) * 0.42);

        float fogT = smoothstep(120.0, 520.0, dist);
        col = mix(col, uFog, fogT);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}
