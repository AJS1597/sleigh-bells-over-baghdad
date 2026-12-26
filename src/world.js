import * as THREE from 'three';
import { REINDEER, ICE_DRIFT, DOME_CINE, CITIES, CITY_ORDER, drawFlagCanvas, drawSnowflake } from './config.js';
import {
  lambert, basic, addBox, addSphere, addCylinder, cylinderBetween, createPlayerRig,
  addFlagPole, glowSprite, createSnowGlobe, flagMaterial, flagTexture, createHouseModel,
  createDeliveryRing, UNIT_BOX, waterMaterial,
} from './models.js';
import { applySceneEnvironment, configureSunShadow } from './render.js';
import trainSlideUrl from './assets/slides/train.jpg';
import ringSlideUrl from './assets/slides/ring.jpg';
import missileSlideUrl from './assets/slides/missile.jpg';

// Projector slide images for the opening hangar briefing, captured from the
// real game scenes. They load in the background while the title screen shows.
const HANGAR_SLIDE_IMAGES = {};
for (const [name, url] of Object.entries({ train: trainSlideUrl, ring: ringSlideUrl, missile: missileSlideUrl })) {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  HANGAR_SLIDE_IMAGES[name] = img;
}

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function disposeScene(scene) {
  const geometries = new Set();
  const materials = new Set();
  scene.traverse((o) => {
    if (o.geometry && !o.geometry.userData.shared) geometries.add(o.geometry);
    const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    for (const m of mats) {
      if (m && !m.userData.shared) materials.add(m);
    }
  });
  for (const g of geometries) g.dispose();
  for (const m of materials) {
    for (const key of Object.keys(m)) {
      const value = m[key];
      if (value && value.isTexture && !value.userData.shared) value.dispose();
    }
    if (m.uniforms) {
      for (const u of Object.values(m.uniforms)) {
        if (u && u.value && u.value.isTexture && !u.value.userData.shared) u.value.dispose();
      }
    }
    m.dispose();
  }
  scene.clear();
  scene.fog = null;
  scene.environment = null;
  scene.userData.atmosphere = null;
  scene.userData.sunLight = null;
  scene.userData.sunDir = null;
  scene.userData.lightDir = null;
  scene.userData.envTarget = null;
}

// ---------------------------------------------------------------------------
// Sky, snow, ribbons
// ---------------------------------------------------------------------------

export function createSky({ top = 0x1b2c63, horizon = 0xf3a35b, sun = 0xffd9a0, sunDir = [-0.5, 0.18, -0.75], stars = 0.35 } = {}) {
  const sunVec = new THREE.Vector3(...sunDir).normalize();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color(top) },
      uHorizon: { value: new THREE.Color(horizon) },
      uSun: { value: new THREE.Color(sun) },
      uSunDir: { value: sunVec },
      uStars: { value: stars },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uSun;
      uniform vec3 uSunDir;
      uniform float uStars;
      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uTop, smoothstep(-0.02, 0.62, h));
        col = mix(col, uHorizon * 1.06, exp(-abs(h) * 12.0) * 0.35);
        col *= 1.3;
        float sd = max(dot(d, uSunDir), 0.0);
        col += uSun * (pow(sd, 520.0) * 5.0 + pow(sd, 26.0) * 0.7 + pow(sd, 5.0) * 0.18);
        // sparse stars above the horizon
        vec3 cell = floor(d * 170.0);
        float n = hash(cell);
        float star = smoothstep(0.9955, 1.0, n) * smoothstep(0.035, 0.3, h) * uStars;
        col += vec3(star) * (1.6 + 0.5 * sin(n * 90.0));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(2600, 32, 18), material);
  mesh.renderOrder = -100;
  mesh.frustumCulled = false;
  mesh.userData.ownGeometry = true;
  mesh.userData.ownMaterial = true;
  mesh.userData.noCastShadow = true;
  const sunSprite = glowSprite(`#${new THREE.Color(sun).getHexString()}`, 360, 'sky-sun');
  sunSprite.material = sunSprite.material.clone();
  sunSprite.material.color.setScalar(1.0);
  sunSprite.position.copy(sunVec).multiplyScalar(1900);
  return { mesh, sunSprite, material };
}

export function createSnowfall({ count = 700, radius = 520, height = 110, size = 1.35, opacity = 0.9, seed = 7, baseY = 0 } = {}) {
  const rng = mulberry32(seed);
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  const drift = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt(rng()) * radius;
    const a = rng() * Math.PI * 2;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = baseY + rng() * height;
    positions[i * 3 + 2] = Math.sin(a) * r;
    speeds[i] = 5 + rng() * 9;
    drift[i] = rng() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xffffff, size, transparent: true, opacity, depthWrite: false,
    sizeAttenuation: true, toneMapped: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.userData.ownGeometry = true;
  points.userData.ownMaterial = true;
  const state = { points, positions, speeds, drift, count, radius, height, baseY, geo, mat };
  state.update = (dt, t, visibleCount = count) => {
    const n = Math.min(count, Math.max(0, Math.floor(visibleCount)));
    geo.setDrawRange(0, n);
    for (let i = 0; i < n; i++) {
      const iy = i * 3 + 1;
      positions[iy] -= speeds[i] * dt;
      positions[i * 3] += Math.sin(t * 0.7 + drift[i]) * dt * 1.8;
      if (positions[iy] < baseY - 2) {
        positions[iy] = baseY + height + Math.random() * 8;
      }
    }
    geo.attributes.position.needsUpdate = true;
  };
  return state;
}

function flatRibbon(curve, width, y, material, segments = 50) {
  const pts = curve.getSpacedPoints(segments);
  const pos = [];
  const uvs = [];
  const idx = [];
  let length = 0;
  for (let i = 0; i <= segments; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(segments, i + 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const l = Math.hypot(tx, tz) || 1;
    const nx = -tz / l;
    const nz = tx / l;
    if (i > 0) length += p.distanceTo(pts[i - 1]);
    pos.push(p.x + nx * width / 2, y, p.z + nz * width / 2, p.x - nx * width / 2, y, p.z - nz * width / 2);
    const v = length / 12;
    uvs.push(0, v, 1, v);
    if (i < segments) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.userData.ownGeometry = true;
  return mesh;
}

// ---------------------------------------------------------------------------
// North Pole (title diorama and launch sequence)
// ---------------------------------------------------------------------------

function addPine(parent, x, z, s = 1, snowy = true) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const trunkMat = lambert(0x5b3a24);
  const green = lambert(0x1d5c3a);
  const snow = lambert(0xf7fbff);
  addCylinder(g, 0.5 * s, 0.72 * s, 3.2 * s, 6, trunkMat, 0, 1.6 * s, 0);
  for (let i = 0; i < 4; i++) {
    const r = (4.2 - i * 0.8) * s;
    const h = (4.8 - i * 0.35) * s;
    const y = (3.6 + i * 2.15) * s;
    addCylinder(g, 0.02, r, h, 7, green, 0, y + h / 2, 0);
    if (snowy) addCylinder(g, 0.01, r * 0.56, h * 0.34, 7, snow, 0, y + h * 0.82, 0);
  }
  parent.add(g);
  return g;
}

function addElf(parent, x, z, ry = 0, color = 0x2f9e5b) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  const green = lambert(color);
  const red = lambert(0xd62828);
  const skin = lambert(0xf0c9a0);
  const dark = lambert(0x2a2d34);
  addBox(g, 0.34, 0.8, 0.34, dark, -0.2, 0.4, 0);
  addBox(g, 0.34, 0.8, 0.34, dark, 0.2, 0.4, 0);
  addBox(g, 0.7, 0.9, 0.42, green, 0, 1.25, 0);
  addBox(g, 0.74, 0.16, 0.46, red, 0, 1.17, 0);
  addSphere(g, 0.27, skin, 0, 1.95, 0, 1, 1.05, 0.95, 7);
  // pointy hat
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.95, 6), green);
  hat.position.set(0.08, 2.52, 0);
  hat.rotation.z = -0.28;
  g.add(hat);
  addSphere(g, 0.12, basic(0xffd166, { toneMapped: false }), 0.22, 3.0, 0, 1, 1, 1, 6);
  addBox(g, 0.22, 0.72, 0.28, green, -0.46, 1.3, 0, 0, 0, -0.2);
  addBox(g, 0.22, 0.72, 0.28, green, 0.46, 1.3, 0, 0, 0, 0.2);
  parent.add(g);
  return g;
}

export function buildNorthPole(scene, renderer) {
  const root = new THREE.Group();
  scene.add(root);
  scene.background = new THREE.Color(0x0b1740);
  const skyCfg = { top: 0x07143c, horizon: 0x35559c, sun: 0xbfe1ff, sunDir: [0.3, 0.25, -0.9], stars: 1.0 };
  applySceneEnvironment(scene, renderer, skyCfg, { color: 0x1a2c63, near: 150, far: 640, strength: 0.6 }, { ground: 0xd6e4ff, intensity: 0.72 });

  const sky = createSky(skyCfg);
  root.add(sky.mesh, sky.sunSprite);
  root.add(new THREE.HemisphereLight(0x9bb8ff, 0x4a3d63, 0.85));
  const sun = new THREE.DirectionalLight(0xd7e5ff, 1.55);
  sun.position.set(-80, 120, 60);
  root.add(sun);
  root.add(sun.target);
  configureSunShadow(sun, { extent: 105 });
  scene.userData.sunLight = sun;
  scene.userData.sunDir = sun.position.clone().normalize();
  scene.userData.lightDir = scene.userData.sunDir.clone();
  scene.userData.shadowExtent = 105;
  const warm = new THREE.PointLight(0xffb05a, 900, 170, 1.6);
  warm.position.set(-20, 22, -10);
  root.add(warm);

  // Aurora ribbons behind the workshop
  const auroraMats = [];
  const auroraColors = [
    ['#41f0a3', '#3bc9ff', '#8c6bff'],
    ['#ff7ad9', '#5be7ff', '#64ffb4'],
  ];
  for (let k = 0; k < 2; k++) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uA: { value: new THREE.Color(auroraColors[k][0]) }, uB: { value: new THREE.Color(auroraColors[k][1]) }, uC: { value: new THREE.Color(auroraColors[k][2]) } },
      vertexShader: `
        uniform float uTime; varying vec2 vUv;
        void main() {
          vUv = uv; vec3 p = position;
          p.z += sin(p.x * 0.026 + uTime * 0.45 + p.y * 0.024 + ${k}.0) * 14.0;
          p.y += sin(p.x * 0.04 + uTime * 0.3 + ${k}.0) * 5.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform vec3 uC; varying vec2 vUv;
        void main() {
          float band = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.5, 1.0, vUv.y));
          float edge = smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
          float stripe = 0.55 + 0.45 * sin(vUv.x * 26.0 + uTime * 0.55 + vUv.y * 8.0 + ${k}.0);
          vec3 col = mix(uA, uB, smoothstep(0.1, 0.55, vUv.x));
          col = mix(col, uC, smoothstep(0.55, 0.95, vUv.x));
          gl_FragColor = vec4(col, band * edge * stripe * 0.42);
        }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    auroraMats.push(mat);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(330, 82, 36, 8), mat);
    plane.position.set(k === 0 ? 20 : -80, k === 0 ? 112 : 128, k === 0 ? -310 : -330);
    plane.rotation.x = -0.08;
    root.add(plane);
  }

  // Snowy ground
  const ground = new THREE.Mesh(new THREE.CircleGeometry(330, 40), lambert(0xe8f1ff, { kind: 'snow', repeat: 36 }));
  ground.rotation.x = -Math.PI / 2;
  ground.userData.noCastShadow = true;
  root.add(ground);
  // Icy runway strip toward the portal
  addBox(root, 24, 0.22, 280, lambert(0x7fa8da, { roughness: 0.22, envMapIntensity: 1.3 }), 0, 0.05, -112);
  addBox(root, 2.0, 0.26, 280, basic(0xfff3d0), -11, 0.08, -112);
  addBox(root, 2.0, 0.26, 280, basic(0xfff3d0), 11, 0.08, -112);

  // Snow mounds
  const moundMat = lambert(0xf4f8ff, { kind: 'snow' });
  for (const [x, z, r] of [[-70, 20, 26], [66, 10, 22], [-46, -80, 20], [78, -70, 24], [-90, -140, 32], [40, 68, 22], [100, 70, 30]]) {
    addSphere(root, r, moundMat, x, 0.5, z, 1.5, 0.35, 1.2, 12);
  }

  // Workshop
  const workshop = new THREE.Group();
  workshop.position.set(-46, 0, -34);
  workshop.rotation.y = 0.2;
  const red = lambert(0xb01824, { roughness: 0.5 });
  const darkRed = lambert(0x7f1019, { roughness: 0.5 });
  const cream = lambert(0xf3ead9, { kind: 'plaster' });
  const wood = lambert(0x5b3a24, { kind: 'wood' });
  const snowMat = lambert(0xf7fbff, { kind: 'snow' });
  const gold = lambert(0xf2b632, { kind: 'gold' });
  addBox(workshop, 42, 20, 28, red, 0, 10, 0);
  addBox(workshop, 44, 1.1, 30, wood, 0, 0.55, 0);
  // Stepped snow roof with solid red tiers so no layer floats
  addBox(workshop, 46, 1.0, 32, snowMat, 0, 20.5, 0);
  addBox(workshop, 30, 4.0, 20, red, 0, 23.0, 0);
  addBox(workshop, 32, 1.0, 22, snowMat, 0, 25.5, 0);
  addBox(workshop, 12, 2.0, 10, darkRed, 0, 27.0, 0);
  addBox(workshop, 14, 1.0, 12, snowMat, 0, 28.5, 0);
  addBox(workshop, 44, 0.8, 1.2, cream, 0, 16.5, 14.4);
  // Big doors
  addBox(workshop, 11, 12, 0.5, darkRed, 6, 6, 14.2);
  addBox(workshop, 0.4, 12, 0.6, gold, 6, 6, 14.5);
  addBox(workshop, 11, 0.45, 0.6, gold, 6, 12.1, 14.5);
  // Lit windows
  const winMat = basic(0xffd27a, { toneMapped: false });
  for (const x of [-16, -4, 17]) {
    for (const y of [5.5, 12.5]) {
      addBox(workshop, 5.2, 4.0, 0.3, winMat, x, y, 14.15);
      addBox(workshop, 0.3, 4.0, 0.4, wood, x, y, 14.35);
      addBox(workshop, 5.2, 0.3, 0.4, wood, x, y, 14.35);
    }
  }
  // Side windows
  for (const z of [-7, 3]) {
    for (const y of [6, 13]) addBox(workshop, 0.3, 3.8, 4.6, winMat, 21.15, y, z);
  }
  // Smoke stack
  addCylinder(workshop, 2.0, 2.5, 13, 8, darkRed, -15, 30, -5);
  addCylinder(workshop, 2.7, 2.2, 1.2, 8, snowMat, -15, 36.8, -5);
  // Giant wreath over the doors
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.85, 6, 16), lambert(0x1f8a4c, { kind: 'foliage' }));
  wreath.position.set(-8, 13.5, 14.6);
  workshop.add(wreath);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addSphere(workshop, 0.42, basic([0xffd166, 0xff5a4f, 0x58d68d][i % 3], { toneMapped: false }), -8 + Math.cos(a) * 3.2, 13.5 + Math.sin(a) * 3.2, 15.3, 1, 1, 1, 6);
  }
  root.add(workshop);

  // Gazebo / toy tower on the right
  addCylinder(root, 11, 12, 22, 8, lambert(0x2f6f8f), 58, 11, -38);
  addCylinder(root, 14, 14, 1.4, 8, snowMat, 58, 22.6, -38);
  addCylinder(root, 0.02, 14, 10, 8, lambert(0xb01824), 58, 28.2, -38);
  addCylinder(root, 1.0, 1.4, 6, 6, snowMat, 58, 36, -38);
  addSphere(root, 2.0, basic(0xffd166, { toneMapped: false }), 58, 39.5, -38, 1, 1, 1, 8);
  for (let i = 0; i < 4; i++) {
    addBox(root, 3.0, 5.2, 0.3, winMat, 58 + Math.cos(i * Math.PI / 2 + 0.5) * 10.4, 12, -38 + Math.sin(i * Math.PI / 2 + 0.5) * 10.4, -i * Math.PI / 2 - 0.5 + Math.PI / 2);
  }

  // Giant gifts near the workshop
  const giftCols = [0xd62828, 0x1f8a4c, 0x2f6fd0, 0xf2c14e, 0xe07a2f];
  const giftSpots = [[-76, 2, 6, 6, 5, 5], [-64, 3, 12, 5, 4, 5], [-20, 2.5, 8, 4.5, 4, 4.5], [-12, 2, 15, 3.5, 3, 3.5], [-88, 2.5, -8, 5.5, 5, 5], [26, 2.2, -8, 4.5, 4, 4.5], [36, 1.8, 2, 3.5, 3.2, 3.5]];
  giftSpots.forEach(([x, y, z, w, h, d], i) => {
    addBox(root, w, h, d, lambert(giftCols[i % giftCols.length]), x, y, z, i * 0.5);
    const ribbon = lambert(0xf2b632, { kind: 'gold' });
    addBox(root, w + 0.2, h + 0.2, 0.5, ribbon, x, y, z, i * 0.5);
    addBox(root, 0.5, h + 0.2, d + 0.2, ribbon, x, y, z, i * 0.5);
    addSphere(root, w * 0.22, ribbon, x, y + h / 2 + 0.4, z, 1.4, 0.55, 1.2, 7);
  });

  // Pines around the edges
  const rng = mulberry32(991);
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2 + rng() * 0.12;
    const r = 86 + rng() * 96;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r - 20;
    if (Math.abs(x) < 30 && z < 20) continue;
    addPine(root, x, z, 1.1 + rng() * 0.95);
  }
  addPine(root, -34, 24, 1.6);
  addPine(root, 36, 20, 1.4);
  addPine(root, -64, 58, 1.5);
  addPine(root, 72, 34, 1.6);

  // Candy arch gates over the runway
  function addRunwayArch(z, centerY, span) {
    const legH = centerY + 2.0;
    const segH = legH / 6;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        addCylinder(root, 1.15, 1.15, segH, 8, i % 2 ? cream : red, side * span, i * segH + segH / 2, z);
      }
      addSphere(root, 1.8, basic(0xffd166, { toneMapped: false }), side * span, centerY + 2.6, z, 1, 1, 1, 8);
    }
    addBox(root, span * 2, 1.6, 1.6, red, 0, centerY + 4.2, z);
    for (let i = -5; i <= 5; i++) {
      addSphere(root, 0.55, basic([0xffd166, 0x58d68d, 0xff5a4f, 0x5dade2][(i + 5) % 4], { toneMapped: false }), i * span * 0.18, centerY + 3.2, z + 0.6, 1, 1, 1, 6);
    }
  }
  addRunwayArch(-22, 24, 17);
  addRunwayArch(-112, 38, 19);

  // Bifrost portal at the far end
  const portal = new THREE.Group();
  portal.position.set(0, 60, -224);
  const rainbowCols = [0xff3b30, 0xff9f1c, 0xffe14d, 0x3ddc84, 0x34c3ff, 0x4d7cff, 0xb06bff];
  rainbowCols.forEach((c, i) => {
    const torus = new THREE.Mesh(new THREE.TorusGeometry(23 + i * 1.05, 0.62, 6, 56), basic(c, { toneMapped: false }));
    torus.position.z = -i * 0.12;
    portal.add(torus);
  });
  const portalDisc = new THREE.Mesh(
    new THREE.CircleGeometry(23, 40),
    new THREE.MeshBasicMaterial({ color: 0xc6f2ff, transparent: true, opacity: 0.4, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  );
  portal.add(portalDisc);
  const portalGlow = glowSprite('#9fe8ff', 130, 'portal');
  portal.add(portalGlow);
  root.add(portal);

  // North Pole signpost: candy pole and a gold star (no readable text needed)
  addCylinder(root, 0.5, 0.6, 12, 7, wood, 18, 6, 20);
  addBox(root, 13, 3.4, 0.8, red, 21, 10.5, 20);
  addBox(root, 14, 0.5, 0.9, cream, 21, 12.4, 20);
  addBox(root, 14, 0.5, 0.9, cream, 21, 8.6, 20);
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(1.8, 0), basic(0xffd166, { toneMapped: false }));
  star.position.set(21, 13.9, 20);
  root.add(star);

  // Elves
  const elfSpots = [[-20, 18, 3.3, 0x2f9e5b], [-14, 24, 2.8, 0xd62828], [26, 16, -0.4, 0x2f9e5b], [32, 24, -0.8, 0xd62828], [10, -4, 2.9, 0x2f9e5b], [-2, -10, 3.1, 0xd62828], [48, 8, -0.9, 0x2f9e5b]];
  elfSpots.forEach(([x, z, ry, c]) => addElf(root, x, z, ry, c));

  // Lamp posts with warm bulbs around the plaza
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    const x = Math.cos(a) * 36;
    const z = Math.sin(a) * 30 + 8;
    addCylinder(root, 0.18, 0.26, 7, 6, lambert(0x3a2a24), x, 3.5, z);
    addSphere(root, 0.55, basic(0xffdf9e, { toneMapped: false }), x, 7.3, z, 1, 1, 1, 7);
  }

  // Santa's rig as the centerpiece
  const rig = createPlayerRig();
  rig.group.position.set(0, 9.0, 12);
  root.add(rig.group);

  const snow = createSnowfall({ count: 1000, radius: 170, height: 110, size: 1.25, opacity: 0.92, seed: 4 });
  snow.points.position.set(0, 0, -30);
  root.add(snow.points);

  function tick(t, dt) {
    snow.update(dt, t);
    for (const m of auroraMats) m.uniforms.uTime.value = t;
    portal.rotation.z = t * 0.18;
    portalDisc.rotation.z = -t * 0.3;
    portalGlow.material.opacity = 0.8 + 0.15 * Math.sin(t * 2.2);
    // Gentle rig idle animation
    const alive = Object.fromEntries(REINDEER.map((r) => [r.id, true]));
    rig.animate(t, 0.25, alive, {});
  }

  return { root, rig, snow, tick, portal, sky };
}

// ---------------------------------------------------------------------------
// Bifrost passage
// ---------------------------------------------------------------------------

function helixRibbonGeometry(radius, width, turns, length, color, phase = 0, dir = 1) {
  const segs = 220;
  const positions = [];
  const indices = [];
  const zStart = 70;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const z = zStart - t * length;
    const a = phase + dir * t * turns * Math.PI * 2;
    const wobble = 1 + 0.06 * Math.sin(t * 26 + phase);
    const cx = Math.cos(a) * radius * wobble;
    const cy = Math.sin(a) * radius * wobble;
    // width across the ribbon, roughly radial
    const nx = Math.cos(a) * width * 0.5;
    const ny = Math.sin(a) * width * 0.5;
    positions.push(cx - nx, cy - ny, z, cx + nx, cy + ny, z);
    if (i < segs) {
      const k = i * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildBifrost(scene, renderer) {
  const root = new THREE.Group();
  scene.add(root);
  scene.background = new THREE.Color(0x04061a);
  applySceneEnvironment(scene, renderer, { top: 0x04061a, horizon: 0x1c1650, sun: 0x9fdcff, sunDir: [0, 0.35, -1], stars: 0.8 }, null, { ground: 0x0a0a24, intensity: 0.7 });
  scene.userData.sunLight = null;
  scene.userData.shadowExtent = 100;
  root.add(new THREE.AmbientLight(0xffffff, 1.0));
  const point = new THREE.PointLight(0x9fdcff, 350, 260, 1.3);
  point.position.set(0, 12, 10);
  root.add(point);

  const cameraRig = new THREE.Group();
  // Everything is built in world space along -Z; the camera travels from z=+20 to z=-630.
  const rainbow = [0xff3b30, 0xff9f1c, 0xffe14d, 0x3ddc84, 0x34c3ff, 0x4d7cff, 0xb06bff, 0xff7ad9];
  const ribbonGroup = new THREE.Group();
  root.add(ribbonGroup);
  rainbow.forEach((c, i) => {
    const geo = helixRibbonGeometry(22 + (i % 3) * 2.2, 3.4 + (i % 2) * 1.6, i % 2 ? 2.2 : 1.7, 760, c, (i / rainbow.length) * Math.PI * 2, i % 2 ? 1 : -1);
    const mat = new THREE.MeshBasicMaterial({
      color: c, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    ribbonGroup.add(mesh);
    // A second, thinner ribbon phase-shifted for density
    const geo2 = helixRibbonGeometry(22 + (i % 3) * 2.2, 1.3, i % 2 ? 2.2 : 1.7, 760, c, (i / rainbow.length) * Math.PI * 2 + Math.PI, i % 2 ? 1 : -1);
    const mesh2 = new THREE.Mesh(geo2, new THREE.MeshBasicMaterial({
      color: c, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    }));
    ribbonGroup.add(mesh2);
  });

  // Soft colored shell layers
  for (let i = 0; i < 5; i++) {
    const c = rainbow[(i * 2) % rainbow.length];
    const shell = new THREE.Mesh(
      new THREE.CylinderGeometry(27 + i * 2.4, 27 + i * 2.4, 780, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.035, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
    );
    shell.rotation.x = Math.PI / 2;
    shell.position.set(0, 0, 20 - 390);
    shell.userData.ownGeometry = true;
    root.add(shell);
  }

  // Passing crystal arches (white/gold) for speed cues
  const arches = [];
  for (let i = 0; i < 14; i++) {
    const a = new THREE.Group();
    const z = 30 - i * 58;
    a.position.set(0, 0, z);
    for (let k = 0; k < 3; k++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(17 - k * 1.1, 0.32, 5, 36), basic(k === 0 ? 0xffffff : 0xffe7a0, { transparent: true, opacity: k === 0 ? 0.85 : 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      ring.position.z = -k * 1.2;
      a.add(ring);
    }
    a.rotation.z = i * 0.5;
    root.add(a);
    arches.push({ group: a, baseZ: z, speed: 0 });
  }

  // Stars
  const rng = mulberry32(8821);
  const starCount = 2600;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const r = 12 + Math.pow(rng(), 0.6) * 150;
    const a = rng() * Math.PI * 2;
    starPos[i * 3] = Math.cos(a) * r;
    starPos[i * 3 + 1] = Math.sin(a) * r * 0.72;
    starPos[i * 3 + 2] = 80 - rng() * 940;
    const c = new THREE.Color().setHSL(0.55 + rng() * 0.25, 0.55, 0.75 + rng() * 0.25);
    starCol[i * 3] = c.r; starCol[i * 3 + 1] = c.g; starCol[i * 3 + 2] = c.b;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ size: 1.5, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  stars.frustumCulled = false;
  root.add(stars);

  // Speed sparkles hugging the camera path
  const speedCount = 380;
  const speedPos = new Float32Array(speedCount * 3);
  for (let i = 0; i < speedCount; i++) {
    const a = rng() * Math.PI * 2;
    const r = 3 + rng() * 14;
    speedPos[i * 3] = Math.cos(a) * r;
    speedPos[i * 3 + 1] = Math.sin(a) * r * 0.8;
    speedPos[i * 3 + 2] = 40 - rng() * 700;
  }
  const speedGeo = new THREE.BufferGeometry();
  speedGeo.setAttribute('position', new THREE.BufferAttribute(speedPos, 3));
  const speedMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.55, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const sparkles = new THREE.Points(speedGeo, speedMat);
  sparkles.frustumCulled = false;
  root.add(sparkles);

  // Bright exit glow
  const exitGlow = glowSprite('#fff2cc', 280, 'bifrost-exit');
  exitGlow.position.set(0, 2, -690);
  root.add(exitGlow);
  const exitCore = glowSprite('#ffffff', 120, 'bifrost-core');
  exitCore.position.set(0, 2, -660);
  root.add(exitCore);

  const tmpObj = new THREE.Object3D();
  function tick(elapsed, dt, steerX = 0, steerY = 0) {
    ribbonGroup.rotation.z = elapsed * 0.35;
    stars.rotation.z = elapsed * 0.035;
    sparkles.position.z = 120 - elapsed * 36;
    for (const a of arches) {
      a.group.rotation.z += dt * 0.35;
      // subtle breathing scale
      const s = 1 + 0.025 * Math.sin(elapsed * 6 + a.baseZ);
      a.group.scale.setScalar(s);
    }
    exitGlow.material.opacity = 0.7 + 0.25 * Math.sin(elapsed * 4);
  }

  return { root, tick };
}

// ---------------------------------------------------------------------------
// North Pole train run: foggy mountain track and frozen lake
// ---------------------------------------------------------------------------

function iceSurfaceTexture(rx, ry) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 512, 512);
  g.addColorStop(0, '#b9d6ee');
  g.addColorStop(0.5, '#9dbfdd');
  g.addColorStop(1, '#86aacb');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const rng = mulberry32(4411);
  for (let i = 0; i < 80; i++) {
    ctx.strokeStyle = `rgba(255,255,255,${0.04 + rng() * 0.11})`;
    ctx.lineWidth = 1 + rng() * 5;
    const x = rng() * 512, y = rng() * 512, len = 30 + rng() * 130, a = rng() * Math.PI;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
  for (let i = 0; i < 16; i++) {
    let x = rng() * 512, y = rng() * 512;
    ctx.strokeStyle = 'rgba(57,95,136,0.30)';
    ctx.lineWidth = 0.7 + rng() * 1.3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      x += (rng() - 0.5) * 95;
      y += (rng() - 0.5) * 95;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 45; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.05 + rng() * 0.09})`;
    ctx.beginPath();
    ctx.ellipse(rng() * 512, rng() * 512, 12 + rng() * 40, 5 + rng() * 14, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addIcePine(parent, x, z, s, mats, y = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  addCylinder(g, 0.4 * s, 0.55 * s, 2.6 * s, 5, mats.trunk, 0, 1.3 * s, 0);
  for (let i = 0; i < 3; i++) {
    const r = (3.9 - i * 0.9) * s, h = (4.5 - i * 0.35) * s, y = (2.7 + i * 2.0) * s;
    addCylinder(g, 0.02, r, h, 6, mats.leaf, 0, y + h / 2, 0);
    if (i > 0) addCylinder(g, 0.01, r * 0.55, h * 0.32, 6, mats.snow, 0, y + h * 0.82, 0);
  }
  parent.add(g);
  return g;
}

function addCargoElf(parent, x, y, z, color) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const green = lambert(color);
  const skin = lambert(0xf0c9a0);
  const dark = lambert(0x24262e);
  addBox(g, 0.28, 0.5, 0.28, dark, -0.14, 0.25, 0);
  addBox(g, 0.28, 0.5, 0.28, dark, 0.14, 0.25, 0);
  addBox(g, 0.6, 0.65, 0.38, green, 0, 0.85, 0);
  addBox(g, 0.64, 0.14, 0.42, lambert(0xd62828), 0, 0.78, 0);
  addSphere(g, 0.23, skin, 0, 1.4, 0, 1, 1.05, 0.95, 7);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.75, 6), green);
  hat.position.set(0.06, 2.0, 0);
  hat.rotation.z = -0.25;
  g.add(hat);
  addSphere(g, 0.1, basic(0xffd166, { toneMapped: false }), 0.18, 2.42, 0, 1, 1, 1, 5);
  parent.add(g);
}

function buildIceTrain() {
  const train = new THREE.Group();
  const red = lambert(0xb01824, { roughness: 0.42, metalness: 0.2 });
  const darkRed = lambert(0x7a1019, { roughness: 0.45 });
  const green = lambert(0x1f6b45, { roughness: 0.45 });
  const dark = lambert(0x24262e, { roughness: 0.55, metalness: 0.4 });
  const gold = lambert(0xf2b632, { kind: 'gold' });
  const snow = lambert(0xf7fbff, { kind: 'snow' });
  const winMat = basic(0xffd27a, { toneMapped: false });
  const cargoCols = [0xd62828, 0x1f8a4c, 0x2f6fd0, 0xf2c14e, 0xe07a2f, 0x8e44ad];

  const engine = new THREE.Group();
  engine.position.set(0, 0, -7.2);
  train.add(engine);
  addBox(engine, 3.5, 0.8, 7.0, dark, 0, 1.15, 0);
  const boiler = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.65, 5.0, 10), red);
  boiler.rotation.x = Math.PI / 2;
  boiler.position.set(0, 2.55, -0.85);
  engine.add(boiler);
  for (const z of [-2.6, -0.9, 0.8]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(1.58, 0.11, 5, 12), gold);
    band.position.set(0, 2.55, z);
    engine.add(band);
  }
  addCylinder(engine, 1.28, 1.28, 0.8, 10, dark, 0, 2.55, -3.55, Math.PI / 2);
  addCylinder(engine, 0.62, 0.9, 1.7, 8, dark, 0, 4.65, -2.8);
  addCylinder(engine, 0.85, 0.7, 0.35, 8, gold, 0, 5.55, -2.8);
  addSphere(engine, 0.45, snow, 0, 5.85, -2.8, 1.2, 0.5, 1.2, 7);
  addCylinder(engine, 0.45, 0.6, 0.65, 8, gold, 0, 4.25, -1.1);
  addSphere(engine, 0.3, gold, 0, 4.75, -1.1, 1, 1, 1, 7);
  addBox(engine, 3.5, 3.4, 2.8, darkRed, 0, 3.05, 2.25);
  addBox(engine, 4.0, 0.4, 3.2, snow, 0, 4.95, 2.25);
  addBox(engine, 2.0, 1.25, 0.16, winMat, 0, 3.8, 3.67);
  addBox(engine, 0.16, 1.15, 1.5, winMat, -1.77, 3.8, 2.25);
  addBox(engine, 0.16, 1.15, 1.5, winMat, 1.77, 3.8, 2.25);
  addBox(engine, 2.4, 0.55, 0.22, gold, 0, 2.45, 3.67);
  addSphere(engine, 0.5, snow, -1.35, 5.2, 2.0, 1.4, 0.45, 1.3, 7);
  for (const z of [-2.6, -0.5, 1.6]) {
    for (const x of [-1.95, 1.95]) {
      addCylinder(engine, 0.82, 0.82, 0.34, 10, dark, x, 0.85, z, 0, 0, Math.PI / 2);
      addCylinder(engine, 0.36, 0.36, 0.4, 8, gold, x, 0.85, z, 0, 0, Math.PI / 2);
    }
  }
  addBox(engine, 3.0, 0.75, 0.55, gold, 0, 1.0, -3.92, 0, 0.35, 0);
  addCylinder(engine, 0.55, 0.55, 0.45, 8, gold, 0, 3.0, -4.02, Math.PI / 2);
  const lamp = glowSprite('#ffe7a0', 7, 'ice-lamp');
  lamp.position.set(0, 3.0, -4.45);
  engine.add(lamp);
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(6.5, 28, 12, 1, true),
    basic(0xffe7a0, { transparent: true, opacity: 0.04, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
  );
  beam.rotation.x = -Math.PI / 2;
  beam.position.set(0, 2.4, -18.5);
  engine.add(beam);

  const carSpecs = [
    { z: -0.2, body: green },
    { z: 5.0, body: red },
    { z: 10.2, body: green },
  ];
  carSpecs.forEach((spec, ci) => {
    const car = new THREE.Group();
    car.position.set(0, 0, spec.z);
    train.add(car);
    addBox(car, 3.6, 0.65, 5.0, dark, 0, 1.35, 0);
    addBox(car, 3.5, 0.4, 4.9, spec.body, 0, 1.85, 0);
    addBox(car, 3.5, 0.5, 0.22, gold, 0, 2.2, -2.4);
    addBox(car, 3.5, 0.5, 0.22, gold, 0, 2.2, 2.4);
    addBox(car, 0.5, 0.34, 1.0, dark, 0, 1.4, -2.85);
    for (const zz of [-1.5, 1.5]) {
      for (const xx of [-1.9, 1.9]) {
        addCylinder(car, 0.7, 0.7, 0.3, 9, dark, xx, 0.75, zz, 0, 0, Math.PI / 2);
        addCylinder(car, 0.3, 0.3, 0.34, 7, gold, xx, 0.75, zz, 0, 0, Math.PI / 2);
      }
    }
    const cols = [cargoCols[(ci * 2) % 6], cargoCols[(ci * 2 + 2) % 6], cargoCols[(ci * 2 + 4) % 6]];
    const gifts = [
      [-0.95, 2.95, -0.95, 1.4, 1.4, 1.4, 0.3, 0],
      [0.95, 2.72, -0.8, 1.2, 1.0, 1.2, -0.2, 1],
      [-0.25, 2.75, 1.05, 1.5, 1.1, 1.3, 0.15, 2],
      [1.15, 3.25, 1.0, 1.0, 1.7, 1.0, 0.4, 1],
    ];
    gifts.forEach((g) => {
      addBox(car, g[3], g[4], g[5], lambert(cols[g[7]], { roughness: 0.5 }), g[0], g[1], g[2], g[6]);
      addBox(car, g[3] + 0.05, g[4] + 0.05, 0.24, gold, g[0], g[1], g[2], g[6]);
      addBox(car, 0.24, g[4] + 0.05, g[5] + 0.05, gold, g[0], g[1], g[2], g[6]);
      addSphere(car, 0.27, gold, g[0], g[1] + g[4] / 2 + 0.2, g[2], 1.2, 0.6, 1.2, 6);
    });
    addBox(car, 3.72, 0.14, 0.45, snow, 0, 2.08, 2.35);
    addSphere(car, 0.42, snow, -1.35, 2.95, 0.5, 1.3, 0.45, 1.1, 7);
    if (ci === 0) addCargoElf(car, -1.05, 2.05, 1.75, 0x2f9e5b);
    if (ci === 1) addCargoElf(car, 1.05, 2.05, -1.7, 0xd62828);
    if (ci === 2) addCargoElf(car, -1.05, 2.05, 1.8, 0x2f9e5b);
  });
  return train;
}

// Random open-water holes scattered across the frozen lake. Every run gets a
// fresh field. Holes cluster unevenly, leaving open lanes the player can pick.
function generateIceField(seed, count = ICE_DRIFT.holeCount) {
  const rng = mulberry32(seed >>> 0);
  const HALF = ICE_DRIFT.halfWidth;
  const LEN = ICE_DRIFT.length;
  const COUNT = count;
  const MIN_R = ICE_DRIFT.holeMin;
  const MAX_R = ICE_DRIFT.holeMax;
  const PAD = 7;
  const START_CLEAR = 95;
  const FINISH_CLEAR = 78;
  const AREA_Z = LEN - START_CLEAR - FINISH_CLEAR;
  const minGap = ICE_DRIFT.holeGap || 10;
  const holes = [];
  const zMax = -(LEN - FINISH_CLEAR);
  const fits = (x, z, r) => {
    if (Math.abs(x) + r > HALF - PAD) return false;
    if (z > -START_CLEAR + r || z < zMax - r) return false;
    for (const h of holes) {
      const dx = x - h.x, dz = z - h.z;
      const d = r + h.r + minGap;
      if (dx * dx + dz * dz < d * d) return false;
    }
    return true;
  };
  let guard = COUNT * 60;
  while (holes.length < COUNT && guard-- > 0) {
    const roll = rng();
    const r = roll < 0.16 ? MAX_R - rng() * 1.8
      : roll < 0.5 ? (MIN_R + MAX_R) * 0.5 + rng() * 2.2
        : MIN_R + rng() * 2.6;
    let x, z;
    if (holes.length > 6 && rng() < 0.34) {
      const base = holes[Math.floor(rng() * holes.length)];
      const a = rng() * Math.PI * 2;
      const d = base.r + r + minGap + 4 + rng() * 18;
      x = base.x + Math.cos(a) * d;
      z = base.z + Math.sin(a) * d;
    } else {
      x = (rng() * 2 - 1) * (HALF - PAD - r);
      z = -(START_CLEAR + rng() * AREA_Z);
    }
    if (fits(x, z, r)) holes.push({ x, z, r });
  }
  return holes;
}

function randomIceSeed() {
  return (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
}

export function buildIceDrift(scene, renderer) {
  const root = new THREE.Group();
  scene.add(root);
  scene.background = new THREE.Color(0x081431);
  const LEN = ICE_DRIFT.length;
  const HALF = ICE_DRIFT.halfWidth;
  const skyCfg = { top: 0x06102c, horizon: 0x39588f, sun: 0xcfe6ff, sunDir: [-0.35, 0.38, -0.85], stars: 1.0 };
  applySceneEnvironment(scene, renderer, skyCfg, { color: 0x16264f, near: 100, far: 520, strength: 0.6 }, { ground: 0xd7e7ff, intensity: 0.8 });
  const sky = createSky(skyCfg);
  root.add(sky.mesh, sky.sunSprite);
  root.add(new THREE.HemisphereLight(0x9bb8ff, 0x31456b, 0.92));
  const moon = new THREE.DirectionalLight(0xd7e5ff, 1.45);
  moon.position.set(-80, 120, 60);
  root.add(moon, moon.target);
  scene.userData.sunLight = null;
  scene.userData.sunDir = new THREE.Vector3(...skyCfg.sunDir).normalize();
  scene.userData.lightDir = scene.userData.sunDir.clone();
  scene.userData.shadowExtent = 100;

  // Aurora ribbons that follow the run ahead of the camera.
  const auroraMats = [];
  const auroraGroup = new THREE.Group();
  root.add(auroraGroup);
  const auroraDefs = [
    ['#41f0a3', '#3bc9ff', '#8c6bff', -70, 150, 40],
    ['#ff7ad9', '#5be7ff', '#64ffb4', 75, 165, -30],
  ];
  auroraDefs.forEach(([a, b, c, x, y, z], k) => {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uC: { value: new THREE.Color(c) } },
      vertexShader: `
        uniform float uTime; varying vec2 vUv;
        void main() {
          vUv = uv; vec3 p = position;
          p.z += sin(p.x * 0.022 + uTime * 0.45 + p.y * 0.024 + ${k}.0) * 16.0;
          p.y += sin(p.x * 0.034 + uTime * 0.3 + ${k}.0) * 5.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform vec3 uC; varying vec2 vUv;
        void main() {
          float band = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.5, 1.0, vUv.y));
          float edge = smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
          float stripe = 0.55 + 0.45 * sin(vUv.x * 26.0 + uTime * 0.55 + vUv.y * 8.0 + ${k}.0);
          vec3 col = mix(uA, uB, smoothstep(0.1, 0.55, vUv.x));
          col = mix(col, uC, smoothstep(0.55, 0.95, vUv.x));
          gl_FragColor = vec4(col, band * edge * stripe * 0.42);
        }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    auroraMats.push(mat);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(520, 105, 26, 6), mat);
    plane.position.set(x, y, z);
    plane.rotation.x = -0.1;
    auroraGroup.add(plane);
  });

  // Frozen lake surface. It starts at the foot of the mountain track (z = 0).
  // The visible lake is far wider than the straight play lane.
  const LAKE_HALF = 640;
  const LAKE_W = LAKE_HALF * 2;
  const LAKE_START = 4;
  const iceTex = iceSurfaceTexture(34, 29);
  const iceMat = new THREE.MeshStandardMaterial({ map: iceTex, color: 0xdfeaf5, roughness: 0.42, metalness: 0.02, envMapIntensity: 0.55 });
  const ice = new THREE.Mesh(new THREE.PlaneGeometry(LAKE_W, LEN + 300), iceMat);
  ice.rotation.x = -Math.PI / 2;
  ice.position.set(0, 0, LAKE_START - (LEN + 300) / 2);
  root.add(ice);

  const rng = mulberry32(5507);
  const snowMat = lambert(0xf7fbff, { kind: 'snow' });
  const pineMats = { trunk: lambert(0x4d3322), leaf: lambert(0x1b4d36, { kind: 'foliage' }), snow: snowMat };
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  // Snowy, foggy mountain with a railway track that descends to the lake at
  // z = 0. The train starts at the top (s = trackLength) and barrels down.
  const TRACK_LEN = ICE_DRIFT.trackLength;
  const TRACK_H = ICE_DRIFT.trackHeight;
  const TRACK_CURVE = 15;
  const TRACK_W = 5.4;
  const CORRIDOR = 10.5;
  const trackU = (s) => clamp(s / TRACK_LEN, 0, 1);
  const trackX = (s) => {
    const u = trackU(s);
    return TRACK_CURVE * Math.sin(Math.PI * u) * Math.sin(Math.PI * 2 * u);
  };
  const trackX1 = (s) => {
    const u = trackU(s);
    const k = Math.PI / TRACK_LEN;
    return TRACK_CURVE * k * (Math.cos(Math.PI * u) * Math.sin(Math.PI * 2 * u) + 2 * Math.sin(Math.PI * u) * Math.cos(Math.PI * 2 * u));
  };
  const trackY = (s) => {
    const u = trackU(s);
    return TRACK_H * u * u * (3 - 2 * u);
  };
  const trackY1 = (s) => {
    const u = trackU(s);
    return TRACK_H * 6 * u * (1 - u) / TRACK_LEN;
  };
  function trackPoint(s) {
    s = clamp(s, 0, TRACK_LEN);
    const dx = trackX1(s), dy = trackY1(s);
    return {
      x: trackX(s), y: trackY(s) + 0.42, z: s,
      yaw: Math.atan2(dx, 1),
      pitch: Math.atan2(-dy, Math.sqrt(1 + dx * dx)),
    };
  }
  function terrainY(x, z) {
    const s = clamp(z, 0, TRACK_LEN);
    const shore = clamp(z / 40, 0, 1);
    const dx = Math.abs(x - trackX(s));
    let h = trackY(s) - 0.9;
    if (dx > CORRIDOR) {
      const d = dx - CORRIDOR;
      let wall = d * 0.58;
      wall += Math.sin(z * 0.05 + x * 0.031) * Math.min(d * 0.08, 7);
      wall += Math.sin(z * 0.019 - x * 0.047) * Math.min(d * 0.05, 4.5);
      wall += Math.sin(z * 0.085 + x * 0.13) * Math.min(d * 0.03, 1.6);
      h += Math.max(0, Math.min(wall, 96));
    }
    if (z > TRACK_LEN) {
      const b = clamp((z - TRACK_LEN) / 80, 0, 1);
      h += b * (34 + Math.sin(x * 0.022) * 10);
    }
    return lerp(-0.7, h, shore);
  }

  // Lake banks: big squished and stretched elliptical bays that bulge away
  // from the straight play lane, so the lake reads much wider than it plays.
  const SHORE_BASE = 10;
  const LOBES_L = [
    { c: -100, w: 85, amp: 95, p: 1.3 },
    { c: -320, w: 100, amp: 120, p: 1.25 },
    { c: -550, w: 85, amp: 85, p: 1.35 },
    { c: -770, w: 90, amp: 110, p: 1.3 },
    { c: -960, w: 60, amp: 55, p: 1.4 },
  ];
  const LOBES_R = [
    { c: -210, w: 85, amp: 110, p: 1.3 },
    { c: -430, w: 95, amp: 100, p: 1.3 },
    { c: -650, w: 90, amp: 115, p: 1.25 },
    { c: -860, w: 85, amp: 85, p: 1.35 },
  ];
  function shoreX(side, z) {
    let x = HALF + SHORE_BASE + 4 * Math.sin(z * 0.011 + side * 1.7) + 2 * Math.sin(z * 0.029 + side * 0.6);
    for (const l of (side < 0 ? LOBES_L : LOBES_R)) {
      const u = (z - l.c) / l.w;
      if (u > -1 && u < 1) x += l.amp * Math.pow(1 - u * u, l.p);
    }
    return x;
  }
  const bankY = (d) => (d <= 0 ? 0.04 : 3.0 * Math.pow(clamp(d / 36, 0, 1), 0.6));

  // Mountain terrain mesh.
  {
    const TX = 330, TZ0 = -2, TZ1 = TRACK_LEN + 160;
    const NX = 60, NZ = 56;
    const verts = new Float32Array((NX + 1) * (NZ + 1) * 3);
    const idx = [];
    for (let iz = 0; iz <= NZ; iz++) {
      const z = TZ0 + (TZ1 - TZ0) * (iz / NZ);
      for (let ix = 0; ix <= NX; ix++) {
        const x = -TX + (2 * TX) * (ix / NX);
        const k = (iz * (NX + 1) + ix) * 3;
        verts[k] = x; verts[k + 1] = terrainY(x, z); verts[k + 2] = z;
      }
    }
    for (let iz = 0; iz < NZ; iz++) {
      for (let ix = 0; ix < NX; ix++) {
        const a = iz * (NX + 1) + ix, b = a + 1, c = a + NX + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const terrain = new THREE.Mesh(geo, lambert(0xdfeaf8, { kind: 'snow' }));
    terrain.frustumCulled = false;
    terrain.userData.noCastShadow = true;
    root.add(terrain);
  }

  // Curving snow shelf that hugs every bay and hides the ice beyond the banks.
  {
    const Z0 = 4, Z1 = -LEN - 300, STEP = 12;
    const DS = [0, 4, 10, 20, 36, 70, 130, 240, 420, LAKE_HALF];
    const shelfMat = lambert(0xdfeaf8, { kind: 'snow', side: THREE.DoubleSide });
    for (const side of [-1, 1]) {
      const rows = Math.ceil((Z0 - Z1) / STEP) + 1;
      const pos = new Float32Array(rows * DS.length * 3);
      const idx = [];
      for (let iz = 0; iz < rows; iz++) {
        const z = Math.max(Z1, Z0 - iz * STEP);
        const base = shoreX(side, z);
        for (let j = 0; j < DS.length; j++) {
          const d = DS[j];
          const x = Math.min(LAKE_HALF, base + d);
          const k = (iz * DS.length + j) * 3;
          pos[k] = side * x;
          pos[k + 1] = j === 0 ? 0.045 : bankY(d);
          pos[k + 2] = z;
        }
      }
      for (let iz = 0; iz < rows - 1; iz++) {
        for (let j = 0; j < DS.length - 1; j++) {
          const a = iz * DS.length + j, b = a + 1, c = a + DS.length, d2 = c + 1;
          if (side > 0) idx.push(a, b, c, b, d2, c);
          else idx.push(a, c, b, b, c, d2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const shelf = new THREE.Mesh(geo, shelfMat);
      shelf.frustumCulled = false;
      shelf.userData.noCastShadow = true;
      root.add(shelf);
    }
  }

  // Railway: ballast bed, wooden sleepers, and two steel rails.
  {
    const ballastMat = lambert(0x566070, { roughness: 0.85 });
    const sleeperMat = lambert(0x4c382a, { roughness: 0.8 });
    const railMat = lambert(0xb9c4d2, { roughness: 0.28, metalness: 0.7 });
    const addTrackRibbon = (offset, halfW, yOff, mat) => {
      const SEG = 72;
      const pos = [], idx = [];
      for (let i = 0; i <= SEG; i++) {
        const s = TRACK_LEN * (i / SEG);
        const yaw = Math.atan2(trackX1(s), 1);
        const rx = Math.cos(yaw), rz = -Math.sin(yaw);
        const cx = trackX(s) + rx * offset, cz = s + rz * offset;
        const y = trackY(s) + yOff;
        pos.push(cx + rx * halfW, y, cz + rz * halfW, cx - rx * halfW, y, cz - rz * halfW);
      }
      for (let i = 0; i < SEG; i++) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        idx.push(a, b, c, b, d, c);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.userData.noCastShadow = true;
      root.add(mesh);
    };
    addTrackRibbon(0, TRACK_W, 0.09, ballastMat);
    addTrackRibbon(-1.92, 0.12, 0.41, railMat);
    addTrackRibbon(1.92, 0.12, 0.41, railMat);
    const sleeperGap = 3.2;
    const sleeperCount = Math.floor(TRACK_LEN / sleeperGap);
    const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(4.7, 0.24, 0.72), sleeperMat, sleeperCount);
    for (let i = 0; i < sleeperCount; i++) {
      const s = 1.6 + i * sleeperGap;
      const tp = trackPoint(s);
      dummy.position.set(tp.x, trackY(s) + 0.23, tp.z);
      dummy.rotation.set(tp.pitch, tp.yaw, 0, 'YXZ');
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      sleepers.setMatrixAt(i, dummy.matrix);
    }
    sleepers.instanceMatrix.needsUpdate = true;
    sleepers.frustumCulled = false;
    sleepers.userData.noCastShadow = true;
    root.add(sleepers);
  }

  // Rock outcrops on the mountain walls.
  {
    const rockCount = 70;
    const rocks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), lambert(0x46536a, { roughness: 0.9 }), rockCount);
    for (let i = 0; i < rockCount; i++) {
      const s = 20 + rng() * (TRACK_LEN + 110);
      const side = i % 2 ? 1 : -1;
      const off = 22 + rng() * 200;
      const x = trackX(Math.min(s, TRACK_LEN)) + side * off;
      const sc = 2.5 + rng() * 5.5;
      dummy.position.set(x, terrainY(x, s) + sc * 0.15, s);
      dummy.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
      dummy.scale.set(sc, sc * (0.6 + rng() * 0.7), sc);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    rocks.instanceMatrix.needsUpdate = true;
    rocks.frustumCulled = false;
    root.add(rocks);
  }

  // Billowing snow drifts that roll up from both banks, backed by hills.
  const driftGeo = new THREE.SphereGeometry(1, 10, 6);
  const driftMat = lambert(0xf2f8ff, { kind: 'snow' });
  const driftSpecs = [];
  const addDrift = (x, y, z, sx, sy, sz, ry, c) => driftSpecs.push({ x, y, z, sx, sy, sz, ry, c });
  // Low plowed snow ridges mark the straight edge of the cleared lane.
  for (const side of [-1, 1]) {
    for (let z = 6; z > -LEN - 20; z -= 13) {
      if (rng() < 0.2) continue;
      const sx = 2.4 + rng() * 3, sy = 0.5 + rng() * 0.5, sz = 4.5 + rng() * 4;
      addDrift(side * (HALF + 2 + sx * 0.7), sy * 0.25, z - rng() * 9, sx, sy, sz, rng() * Math.PI, 0.95 + rng() * 0.05);
    }
  }
  // Snowy banks that follow the bays.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 150; i++) {
      const z = 4 - rng() * (LEN + 274);
      const sx = 8 + rng() * 8, sy = 1.6 + rng() * 2.2, sz = 11 + rng() * 13;
      const d = 6 + sx * 0.8 + rng() * 8;
      addDrift(side * Math.min(LAKE_HALF - 20, shoreX(side, z) + d), bankY(d) + sy * 0.2, z, sx, sy, sz, rng() * Math.PI, 0.93 + rng() * 0.07);
    }
    for (let i = 0; i < 120; i++) {
      const z = 4 - rng() * (LEN + 314);
      const sx = 14 + rng() * 14, sy = 2.8 + rng() * 4.4, sz = 18 + rng() * 18;
      const d = 30 + sx * 0.7 + rng() * 30;
      addDrift(side * Math.min(LAKE_HALF - 20, shoreX(side, z) + d), bankY(d) + sy * 0.25, z, sx, sy, sz, rng() * Math.PI, 0.88 + rng() * 0.1);
    }
    for (let i = 0; i < 80; i++) {
      const z = 4 - rng() * (LEN + 354);
      const sx = 30 + rng() * 32, sy = 8 + rng() * 13, sz = 34 + rng() * 36;
      const d = 60 + sx * 0.6 + rng() * 90;
      addDrift(side * Math.min(LAKE_HALF - 30, shoreX(side, z) + d), bankY(d) + sy * 0.22, z, sx, sy, sz, rng() * Math.PI, 0.85 + rng() * 0.1);
    }
  }
  // Small snow islands with pines out in the wide bays, outside the play lane.
  const islands = [
    [-1, 208, -100, 18, 12, 3.0],
    [1, 214, -212, 20, 13, 3.2],
    [-1, 222, -320, 22, 14, 3.4],
    [1, 212, -432, 19, 12, 3.0],
    [-1, 206, -552, 18, 11, 2.8],
    [1, 214, -652, 20, 13, 3.2],
    [-1, 216, -772, 20, 13, 3.2],
    [1, 210, -862, 18, 12, 3.0],
  ];
  for (const [side, ax, z, rx, rz, h] of islands) {
    const cx = side * ax;
    addDrift(cx, h * 0.32, z, rx, h, rz, rng() * Math.PI, 0.96);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + rng() * 1.2;
      const rr = 0.45 + rng() * 0.2;
      addDrift(cx + Math.cos(a) * rx * rr, h * 0.24, z + Math.sin(a) * rz * rr, rx * 0.5, h * 0.72, rz * 0.52, rng() * Math.PI, 0.93 + rng() * 0.05);
    }
  }
  // Far snow hills behind the North Pole.
  for (let i = 0; i < 26; i++) {
    const sx = 34 + rng() * 36, sy = 10 + rng() * 18, sz = 34 + rng() * 40;
    addDrift((rng() * 2 - 1) * 300, sy * 0.2, -LEN - 190 - rng() * 130, sx, sy, sz, rng() * Math.PI, 0.84 + rng() * 0.1);
  }
  // Snowbanks hugging the mountain railway and rolling hills on its slopes.
  for (let s = 4; s < TRACK_LEN + 70; s += 8) {
    for (const side of [-1, 1]) {
      if (rng() < 0.78) {
        const yaw = Math.atan2(trackX1(s), 1);
        const rx = Math.cos(yaw), rz = -Math.sin(yaw);
        const off = 9.5 + rng() * 6;
        const sx = 2.2 + rng() * 2.8, sy = 0.7 + rng() * 1.1, sz = 4 + rng() * 5;
        addDrift(trackX(s) + rx * side * off, trackY(s) - 0.3, s + rz * side * off, sx, sy, sz, yaw + rng() * 0.6, 0.93 + rng() * 0.07);
      }
      if (rng() < 0.5) {
        const off = 26 + rng() * 120;
        const x = trackX(Math.min(s, TRACK_LEN)) + side * off;
        const sx = 14 + rng() * 20, sy = 4 + rng() * 7, sz = 16 + rng() * 22;
        addDrift(x, terrainY(x, s) + sy * 0.1, s, sx, sy, sz, rng() * Math.PI, 0.9 + rng() * 0.08);
      }
    }
  }
  const drifts = new THREE.InstancedMesh(driftGeo, driftMat, driftSpecs.length);
  driftSpecs.forEach((d, i) => {
    dummy.position.set(d.x, d.y, d.z);
    dummy.rotation.set(0, d.ry, 0);
    dummy.scale.set(d.sx, d.sy, d.sz);
    dummy.updateMatrix();
    drifts.setMatrixAt(i, dummy.matrix);
    drifts.setColorAt(i, tint.setRGB(d.c, d.c * 1.01, Math.min(1, d.c * 1.05)));
  });
  drifts.instanceMatrix.needsUpdate = true;
  if (drifts.instanceColor) drifts.instanceColor.needsUpdate = true;
  drifts.frustumCulled = false;
  root.add(drifts);

  // Billowing pine forest wrapping both shores and the North Pole clearing.
  const treeSpecs = [];
  const addTree = (x, z, s, y = 0) => treeSpecs.push({ x, z, y, s: Math.max(0.8, s), rot: rng() * Math.PI * 2, tint: rng() });
  const forestRows = [
    { off: 13, step: 6.0, chance: 0.95, lo: 1.5, hi: 2.4 },
    { off: 22, step: 6.8, chance: 0.9, lo: 1.6, hi: 2.6 },
    { off: 32, step: 7.6, chance: 0.82, lo: 1.7, hi: 2.8 },
    { off: 45, step: 9.0, chance: 0.7, lo: 1.8, hi: 2.9 },
    { off: 62, step: 11.0, chance: 0.6, lo: 1.9, hi: 3.0 },
    { off: 86, step: 14.0, chance: 0.5, lo: 2.0, hi: 3.1 },
    { off: 122, step: 18.0, chance: 0.4, lo: 2.1, hi: 3.2 },
    { off: 168, step: 24.0, chance: 0.3, lo: 2.2, hi: 3.3 },
  ];
  const forestEnd = -LEN - 24;
  for (const side of [-1, 1]) {
    for (const row of forestRows) {
      for (let z = 4; z > forestEnd; z -= row.step) {
        if (rng() > row.chance) continue;
        const wave = 1 + 0.26 * Math.sin(z * 0.028 + side * 1.5 + row.off * 0.11) + 0.14 * Math.sin(z * 0.009 + row.off * 0.05);
        const s = (row.lo + rng() * (row.hi - row.lo)) * wave;
        const off = row.off + (rng() - 0.5) * row.step * 0.7;
        const tz = z + (rng() - 0.5) * row.step * 0.8;
        addTree(side * (shoreX(side, tz) + off), tz, s, bankY(off));
      }
    }
  }
  // Thick pine forest climbing the foggy mountain on both sides of the track.
  {
    const mountainRows = [
      { off: 13, step: 4.8, chance: 0.95, lo: 1.25, hi: 2.0 },
      { off: 19, step: 5.4, chance: 0.92, lo: 1.5, hi: 2.5 },
      { off: 27, step: 6.0, chance: 0.88, lo: 1.7, hi: 2.8 },
      { off: 37, step: 6.8, chance: 0.82, lo: 1.9, hi: 3.0 },
      { off: 50, step: 8.0, chance: 0.74, lo: 2.0, hi: 3.1 },
      { off: 67, step: 9.6, chance: 0.62, lo: 2.1, hi: 3.2 },
      { off: 90, step: 12.0, chance: 0.52, lo: 2.2, hi: 3.3 },
      { off: 118, step: 15.0, chance: 0.44, lo: 2.3, hi: 3.4 },
      { off: 150, step: 18.0, chance: 0.42, lo: 2.4, hi: 3.5 },
      { off: 188, step: 21.0, chance: 0.38, lo: 2.5, hi: 3.6 },
      { off: 232, step: 25.0, chance: 0.34, lo: 2.6, hi: 3.7 },
      { off: 280, step: 29.0, chance: 0.3, lo: 2.7, hi: 3.8 },
    ];
    for (const side of [-1, 1]) {
      for (const row of mountainRows) {
        for (let s = 4; s < TRACK_LEN + 130; s += row.step) {
          if (rng() > row.chance) continue;
          const cx = trackX(Math.min(s, TRACK_LEN));
          const wob = Math.sin(s * 0.044 + side * 1.3 + row.off * 0.17) * Math.min(2.2, row.off * 0.05);
          const off = row.off + (rng() - 0.5) * row.step * 0.6 + wob;
          const x = cx + side * off;
          const z = s + (rng() - 0.5) * row.step * 0.7;
          const wave = 1 + 0.2 * Math.sin(s * 0.021 + side + row.off * 0.09);
          addTree(x, z, (row.lo + rng() * (row.hi - row.lo)) * wave, terrainY(x, z) - 0.3);
        }
      }
    }
  }
  // Forest wall behind the North Pole village.
  for (let i = 0; i < 420; i++) {
    const x = (rng() * 2 - 1) * 300;
    const z = -LEN - 118 - rng() * 140;
    if (Math.abs(x) < 130 && z > -LEN - 195) continue;
    const sd = Math.max(0, Math.abs(x) - shoreX(x < 0 ? -1 : 1, z));
    addTree(x, z, (2.0 + rng() * 1.1) * (1.12 + 0.22 * Math.sin(x * 0.03 + z * 0.02)), bankY(sd));
  }
  // Pines on the small snow islands out in the bays.
  for (const [side, ax, z, rx, rz, h] of islands) {
    const cx = side * ax;
    const n = 3 + Math.floor(rng() * 3);
    for (let k = 0; k < n; k++) {
      const a = rng() * Math.PI * 2, rr = rng() * 0.42;
      addTree(cx + Math.cos(a) * rx * rr, z + Math.sin(a) * rz * rr, 1.1 + rng() * 0.8, h * 0.98);
    }
  }
  const treeCount = treeSpecs.length;
  const trunkGeo = new THREE.CylinderGeometry(0.4, 0.55, 1, 5);
  const coneGeo = new THREE.ConeGeometry(1, 1, 6);
  const treeTrunks = new THREE.InstancedMesh(trunkGeo, pineMats.trunk, treeCount);
  const treeLeaves = new THREE.InstancedMesh(coneGeo, lambert(0xffffff, { kind: 'foliage' }), treeCount * 3);
  const treeCaps = new THREE.InstancedMesh(coneGeo, lambert(0xf7fbff, { kind: 'snow' }), treeCount * 2);
  let leafIdx = 0, capIdx = 0;
  treeSpecs.forEach((tr, i) => {
    const s = tr.s;
    const baseY = tr.y || 0;
    dummy.rotation.set(0, tr.rot, 0);
    dummy.position.set(tr.x, baseY + 1.3 * s, tr.z);
    dummy.scale.set(s, 2.6 * s, s);
    dummy.updateMatrix();
    treeTrunks.setMatrixAt(i, dummy.matrix);
    const g = 0.7 + tr.tint * 0.5;
    const leafCol = tint.setRGB(0.13 * g, 0.34 * g, 0.24 * g);
    for (let k = 0; k < 3; k++) {
      const r = (3.9 - k * 0.9) * s, h = (4.5 - k * 0.35) * s, y = (2.7 + k * 2.0) * s;
      dummy.position.set(tr.x, baseY + y + h / 2, tr.z);
      dummy.scale.set(r, h, r);
      dummy.updateMatrix();
      treeLeaves.setMatrixAt(leafIdx, dummy.matrix);
      treeLeaves.setColorAt(leafIdx, leafCol);
      leafIdx++;
      if (k > 0) {
        dummy.position.set(tr.x, baseY + y + h * 0.82, tr.z);
        dummy.scale.set(r * 0.55, h * 0.32, r * 0.55);
        dummy.updateMatrix();
        treeCaps.setMatrixAt(capIdx++, dummy.matrix);
      }
    }
  });
  treeTrunks.instanceMatrix.needsUpdate = true;
  treeLeaves.instanceMatrix.needsUpdate = true;
  if (treeLeaves.instanceColor) treeLeaves.instanceColor.needsUpdate = true;
  treeCaps.instanceMatrix.needsUpdate = true;
  for (const m of [treeTrunks, treeLeaves, treeCaps]) { m.frustumCulled = false; root.add(m); }

  // Lantern posts along both banks.
  const postMat = lambert(0x3a2a24);
  const lampMat = basic(0xffdf9e, { toneMapped: false });
  for (let i = 0; i < 16; i++) {
    const side = i % 2 ? 1 : -1;
    const z = -55 - i * 70;
    const d = 6;
    const x = side * (shoreX(side, z) + d);
    const base = bankY(d);
    addCylinder(root, 0.2, 0.3, 7.2, 6, postMat, x, base + 3.6, z);
    addSphere(root, 0.55, lampMat, x, base + 7.4, z, 1, 1, 1, 7);
    if (i % 2 === 0) {
      const glow = glowSprite('#ffdf9e', 4.5, 'ice-post');
      glow.position.set(x, base + 7.4, z);
      root.add(glow);
    }
  }

  // Open water holes (instanced discs + rims + shards).
  // The field is regenerated from a new random seed on every run.
  const MAX_HOLES = ICE_DRIFT.maxHoles;
  const holeWaterGeo = new THREE.CircleGeometry(1, 12);
  holeWaterGeo.rotateX(-Math.PI / 2);
  const holeWaterMat = new THREE.MeshStandardMaterial({ color: 0x030d1c, roughness: 0.32, metalness: 0.0, envMapIntensity: 0.12 });
  const holeRimGeo = new THREE.RingGeometry(0.97, 1.17, 12);
  holeRimGeo.rotateX(-Math.PI / 2);
  const holeRimMat = lambert(0xd9eeff, { roughness: 0.18, emissive: 0x1b3550, emissiveIntensity: 0.45 });
  const holeWater = new THREE.InstancedMesh(holeWaterGeo, holeWaterMat, MAX_HOLES);
  const holeRim = new THREE.InstancedMesh(holeRimGeo, holeRimMat, MAX_HOLES);
  holeWater.frustumCulled = false;
  holeRim.frustumCulled = false;
  root.add(holeWater, holeRim);
  const shardGeo = new THREE.BoxGeometry(1, 1, 1);
  const shardMat = lambert(0xdff2ff, { roughness: 0.16, emissive: 0x234b6d, emissiveIntensity: 0.45 });
  const shards = new THREE.InstancedMesh(shardGeo, shardMat, MAX_HOLES * 6);
  shards.frustumCulled = false;
  root.add(shards);
  let holes = [];
  let currentSeed = 0;
  function layoutField(seed, count) {
    holes = generateIceField(seed, count == null ? ICE_DRIFT.holeCount : count);
    const fieldRng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
    holes.forEach((h, i) => {
      dummy.position.set(h.x, 0.062, h.z);
      dummy.rotation.set(0, ((i * 47) % 360) * Math.PI / 180, 0);
      dummy.scale.set(h.r * 1.03, 1, h.r * 0.94);
      dummy.updateMatrix();
      holeWater.setMatrixAt(i, dummy.matrix);
      dummy.position.y = 0.072;
      dummy.scale.set(h.r * 1.02, 1, h.r * 0.94);
      dummy.updateMatrix();
      holeRim.setMatrixAt(i, dummy.matrix);
    });
    holeWater.count = holes.length;
    holeRim.count = holes.length;
    holeWater.instanceMatrix.needsUpdate = true;
    holeRim.instanceMatrix.needsUpdate = true;
    let si = 0;
    holes.forEach((h) => {
      for (let k = 0; k < 6; k++) {
        const a = fieldRng() * Math.PI * 2;
        const rr = h.r * 1.04 + fieldRng() * 1.2;
        dummy.position.set(h.x + Math.cos(a) * rr, 0.12 + fieldRng() * 0.2, h.z + Math.sin(a) * rr);
        dummy.rotation.set((fieldRng() - 0.5) * 0.5, fieldRng() * Math.PI, (fieldRng() - 0.5) * 0.5);
        dummy.scale.set(1.3 + fieldRng() * 1.8, 0.28 + fieldRng() * 0.38, 0.9 + fieldRng() * 1.4);
        dummy.updateMatrix();
        shards.setMatrixAt(si++, dummy.matrix);
      }
    });
    shards.count = si;
    shards.instanceMatrix.needsUpdate = true;
  }

  // The crack front chasing from behind.
  const crackGroup = new THREE.Group();
  crackGroup.position.set(0, 0, ICE_DRIFT.startGap);
  root.add(crackGroup);
  const crackWaterMat = new THREE.MeshStandardMaterial({ color: 0x041226, roughness: 0.25, metalness: 0.05, envMapIntensity: 0.2 });
  const crackWater = new THREE.Mesh(new THREE.PlaneGeometry(LAKE_W, 1500), crackWaterMat);
  crackWater.rotation.x = -Math.PI / 2;
  crackWater.position.set(0, 0.05, 750);
  crackGroup.add(crackWater);
  const foam = new THREE.Mesh(
    new THREE.PlaneGeometry(LAKE_W - 28, 2.2),
    basic(0xd8f1ff, { transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
  );
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(0, 0.075, 0.4);
  crackGroup.add(foam);
  const edgeGeo = new THREE.BoxGeometry(1, 1, 1);
  const edgeMat = lambert(0xe4f3ff, { roughness: 0.18, emissive: 0x234b6d, emissiveIntensity: 0.4 });
  const edgeCount = 560;
  const crackEdge = new THREE.InstancedMesh(edgeGeo, edgeMat, edgeCount);
  for (let i = 0; i < edgeCount; i++) {
    const floe = i >= 360;
    const x = (rng() - 0.5) * (LAKE_W - 12);
    const zz = floe ? 1.5 + rng() * 5 : (rng() - 0.5) * 3.0;
    dummy.position.set(x, floe ? 0.07 : 0.18 + rng() * 0.45, zz);
    dummy.rotation.set(floe ? (rng() - 0.5) * 0.12 : (rng() - 0.5) * 0.8, rng() * Math.PI, floe ? (rng() - 0.5) * 0.12 : (rng() - 0.5) * 0.8);
    dummy.scale.set(floe ? 1.4 + rng() * 3.2 : 1.0 + rng() * 2.8, floe ? 0.18 + rng() * 0.22 : 0.35 + rng() * 0.9, floe ? 1.2 + rng() * 2.8 : 0.8 + rng() * 1.8);
    dummy.updateMatrix();
    crackEdge.setMatrixAt(i, dummy.matrix);
  }
  crackGroup.add(crackEdge);
  for (let i = -16; i <= 16; i++) {
    const sp = glowSprite('#a8dcff', 7, 'ice-crack');
    sp.position.set(i * (LAKE_W / 34), 1.3, 0.6);
    crackGroup.add(sp);
  }

  // Finish gate, finish line markers, and North Pole workshop.
  const finishGate = new THREE.Group();
  finishGate.position.set(0, 0, -LEN - 1);
  root.add(finishGate);
  const redMat = lambert(0xb01824, { roughness: 0.5 });
  const creamMat = lambert(0xf3ead9, { kind: 'plaster' });
  const goldMat = lambert(0xf2b632, { kind: 'gold' });
  const warmMat = basic(0xffdf9e, { toneMapped: false });
  const ARCH = 34;
  for (const side of [-1, 1]) {
    const x = side * ARCH;
    for (let i = 0; i < 7; i++) addCylinder(finishGate, 1.0, 1.0, 3.8, 8, i % 2 ? creamMat : redMat, x, i * 3.8 + 1.9, 0);
    addSphere(finishGate, 1.6, goldMat, x, 27.4, 0, 1, 1, 1, 8);
  }
  addBox(finishGate, ARCH * 2, 2.6, 2.0, redMat, 0, 25.5, 0);
  addBox(finishGate, ARCH * 2, 0.45, 2.3, creamMat, 0, 24.0, 0);
  addBox(finishGate, ARCH * 2, 0.45, 2.3, creamMat, 0, 27.0, 0);
  // Low striped posts mark the finish line across the whole far shore.
  const markerCount = Math.floor((HALF - 12) / 14);
  for (let i = -markerCount; i <= markerCount; i++) {
    if (Math.abs(i) * 14 < ARCH + 5) continue;
    const x = i * 14;
    addCylinder(finishGate, 0.35, 0.45, 4.4, 6, i % 2 ? redMat : creamMat, x, 2.2, 0);
    addBox(finishGate, 2.2, 1.5, 0.22, i % 2 ? creamMat : redMat, x + 1.35, 3.65, 0);
  }
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(3.6, 0), basic(0xffd166, { toneMapped: false }));
  star.position.set(0, 31.5, 0);
  finishGate.add(star);
  const gateGlow = glowSprite('#ffe7a0', 45, 'ice-gate');
  gateGlow.position.set(0, 31.5, -1);
  finishGate.add(gateGlow);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(3.5, 10, 170, 12, 1, true),
    basic(0xffe2a0, { transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
  );
  beam.position.set(0, 74, -16);
  finishGate.add(beam);
  const warmLight = new THREE.PointLight(0xffb05a, 700, 220, 1.5);
  warmLight.position.set(0, 18, 8);
  finishGate.add(warmLight);

  // Expansive North Pole: grand workshop, clock tower, elf cottages, candy-cane
  // road, toy factory, giant tree and candy tower inside a snowy clearing.
  const shop = new THREE.Group();
  shop.position.set(0, 0, -98);
  finishGate.add(shop);
  addBox(shop, 54, 18, 26, redMat, 0, 9, 0);
  addBox(shop, 58, 1.3, 30, snowMat, 0, 18.6, 0);
  addBox(shop, 38, 5.2, 20, redMat, 0, 21.8, 0);
  addBox(shop, 42, 1.2, 24, snowMat, 0, 25.0, 0);
  addBox(shop, 15, 3.0, 12, lambert(0x7f1019), -6, 27.4, 0);
  addBox(shop, 18, 1.1, 15, snowMat, -6, 29.6, 0);
  addCylinder(shop, 2.2, 2.7, 15, 8, lambert(0x7f1019), 14, 28, -3);
  addCylinder(shop, 2.9, 2.4, 1.3, 8, snowMat, 14, 36, -3);
  // Clock tower.
  const towerMat = lambert(0x8f1420);
  addBox(shop, 12, 28, 12, towerMat, 27, 14, -2);
  addBox(shop, 14, 1.2, 14, snowMat, 27, 28.6, -2);
  addCylinder(shop, 0.4, 8.2, 11, 4, towerMat, 27, 34.6, -2);
  addCylinder(shop, 0.4, 8.6, 1.4, 4, snowMat, 27, 38.4, -2);
  addSphere(shop, 1.2, goldMat, 27, 41.2, -2);
  addCylinder(shop, 2.8, 2.8, 0.5, 16, creamMat, 27, 22.5, 4.3, Math.PI / 2);
  addBox(shop, 0.35, 2.0, 0.2, lambert(0x24262e), 27, 23.1, 4.7);
  addBox(shop, 1.5, 0.32, 0.2, lambert(0x24262e), 27.65, 22.5, 4.7);
  // Front windows, doors and porch.
  for (const x of [-19, -10, 10, 19]) {
    for (const y of [8.5, 13.5]) addBox(shop, 5, 3.6, 0.5, warmMat, x, y, 13.2);
  }
  addBox(shop, 9, 10.5, 0.6, lambert(0x7f1019), 0, 5.25, 13.3);
  addBox(shop, 10.4, 0.7, 0.9, goldMat, 0, 10.8, 13.4);
  addBox(shop, 0.7, 10.5, 0.9, goldMat, 0, 5.25, 13.4);
  addBox(shop, 42, 0.8, 9, snowMat, 0, 11.0, 17.4);
  for (const x of [-20, -10, 10, 20]) addCylinder(shop, 0.45, 0.55, 10.5, 6, postMat, x, 5.25, 21.6);
  for (const x of [-13.5, -4.5, 4.5, 13.5]) addBox(shop, 5, 3.8, 0.5, warmMat, x, 8.5, 13.2);
  const shopGlow = glowSprite('#ffdf9e', 75, 'ice-shop');
  shopGlow.position.set(0, 18, 18);
  shop.add(shopGlow);

  // Elf cottages line a road that runs from the finish into the village.
  const wallMats = [
    lambert(0xf3ead9, { kind: 'plaster' }),
    lambert(0xb3362b),
    lambert(0x2f6b4f),
    lambert(0x8a5a3a, { kind: 'plaster' }),
  ];
  const doorMat = lambert(0x5b3a24);
  const chimneyMat = lambert(0x7f1019);
  function addCottage(x, z, w, h, d, ry, wallMat) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    addBox(g, w, h, d, wallMat, 0, h / 2, 0);
    addBox(g, w + 0.9, 0.9, d + 0.9, snowMat, 0, h + 0.45, 0);
    addBox(g, w * 0.72, h * 0.55, d * 0.76, redMat, 0, h + 0.9 + h * 0.275, 0);
    addBox(g, w * 0.72 + 0.7, 0.6, d * 0.76 + 0.7, snowMat, 0, h + 0.9 + h * 0.55 + 0.3, 0);
    addBox(g, 1.6, 2.8, 0.35, doorMat, 0, 1.35, d / 2 + 0.06);
    for (const wx of [-w * 0.28, w * 0.28]) addBox(g, 1.3, 1.5, 0.24, warmMat, wx, h * 0.58, d / 2 + 0.07);
    for (const sz of [-1, 1]) addBox(g, 0.24, 1.4, 1.4, warmMat, sz * (w / 2 + 0.04), h * 0.58, 0);
    addCylinder(g, 0.5, 0.65, 3.8, 6, chimneyMat, w * 0.26, h + 2.0, -d * 0.2);
    addCylinder(g, 0.7, 0.55, 0.7, 6, snowMat, w * 0.26, h + 4.2, -d * 0.2);
    const glow = glowSprite('#ffdf9e', h * 2.2, 'ice-cottage');
    glow.position.set(0, h * 0.6, d / 2 + 2.0);
    g.add(glow);
    finishGate.add(g);
    return g;
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const z = -30 - i * 27 - rng() * 5;
      const x = side * (84 + (i % 2) * 14 + rng() * 6);
      addCottage(x, z, 11 + rng() * 4, 7 + rng() * 2.5, 10 + rng() * 3, side < 0 ? Math.PI / 2 : -Math.PI / 2, wallMats[(i + (side > 0 ? 1 : 0)) % wallMats.length]);
    }
  }

  // Striped candy-cane lamp posts along the road to the workshop.
  for (let i = 0; i < 5; i++) {
    const z = -12 - i * 18;
    for (const side of [-1, 1]) {
      const x = side * (17 + i * 1.6);
      for (let k = 0; k < 6; k++) addCylinder(finishGate, 0.3, 0.3, 1.1, 8, k % 2 ? creamMat : redMat, x, 0.55 + k * 1.1, z);
      addCylinder(finishGate, 0.3, 0.3, 1.5, 8, redMat, x - side * 0.72, 7.15, z, 0, 0, Math.PI / 2);
      const gl = glowSprite('#ffe7a0', 5.5, 'ice-road');
      gl.position.set(x, 6.6, z);
      finishGate.add(gl);
    }
  }

  // Toy factory with sawtooth roof and smoking chimney.
  const factory = new THREE.Group();
  factory.position.set(-84, 0, -152);
  finishGate.add(factory);
  const factoryMat = lambert(0x2f6b4f);
  addBox(factory, 44, 13, 24, factoryMat, 0, 6.5, 0);
  addBox(factory, 46, 1.0, 26, snowMat, 0, 13.5, 0);
  for (let i = 0; i < 4; i++) {
    addBox(factory, 11, 5.5, 24, redMat, -16.5 + i * 11, 16.6, 0, 0, 0, 0.5);
  }
  for (const x of [-13, -4, 5, 14]) addBox(factory, 4.6, 3.2, 0.4, warmMat, x, 7.5, 12.2);
  addBox(factory, 8, 8.5, 0.5, chimneyMat, 0, 4.25, 12.3);
  addCylinder(factory, 2.6, 3.2, 30, 8, chimneyMat, 17, 28, -7);
  addCylinder(factory, 3.4, 2.8, 1.4, 8, snowMat, 17, 43.6, -7);
  for (let i = 0; i < 4; i++) {
    addSphere(factory, 3.4 + i * 1.2, lambert(0xe8f1fb, { kind: 'snow' }), 17 + i * 4.5, 48 + i * 3.2, -7 - i * 1.5, 1.3, 0.85, 1.3, 7);
  }
  const factoryGlow = glowSprite('#ffdf9e', 40, 'ice-factory');
  factoryGlow.position.set(0, 9, 15);
  factory.add(factoryGlow);

  // Candy tower on the right side of the road.
  const tower = new THREE.Group();
  tower.position.set(88, 0, -148);
  finishGate.add(tower);
  for (let k = 0; k < 10; k++) {
    const r = 3.6 - k * 0.2;
    addCylinder(tower, r, r, 3.4, 10, k % 2 ? creamMat : redMat, 0, 1.7 + k * 3.4, 0);
  }
  addSphere(tower, 3.2, goldMat, 0, 36.2, 0, 1, 1, 1, 8);
  addCylinder(tower, 0.02, 2.8, 6.5, 8, redMat, 0, 40.4, 0);
  const towerGlow = glowSprite('#ffe7a0', 30, 'ice-tower');
  towerGlow.position.set(0, 38, 0);
  tower.add(towerGlow);

  // Giant Christmas tree behind the village, visible down the whole lake.
  const bigTree = new THREE.Group();
  bigTree.position.set(0, 0, -152);
  finishGate.add(bigTree);
  addCylinder(bigTree, 2.2, 3.0, 18, 8, lambert(0x4d3322), 0, 9, 0);
  const treeLeaf = lambert(0x1b6b44, { kind: 'foliage' });
  for (let k = 0; k < 6; k++) {
    const r = 21 - k * 3.0, h = 16 - k * 1.1, y = 12 + k * 9.6;
    addCylinder(bigTree, 0.15, r, h, 10, treeLeaf, 0, y + h / 2, 0);
    addCylinder(bigTree, 0.1, r * 0.6, h * 0.36, 10, snowMat, 0, y + h * 0.84, 0);
  }
  const bulbMat = basic(0xffe07a, { toneMapped: false });
  const bulbRed = basic(0xff5a4a, { toneMapped: false });
  for (let i = 0; i < 42; i++) {
    const t = i / 41;
    const rr = 22 * (1 - t) * (0.75 + 0.25 * Math.sin(i * 2.3));
    const a = i * 2.4;
    const y = 17 + t * 48;
    addSphere(bigTree, 0.8, i % 3 ? bulbMat : bulbRed, Math.cos(a) * rr, y, Math.sin(a) * rr, 1, 1, 1, 6);
  }
  const treeStar = new THREE.Mesh(new THREE.OctahedronGeometry(4.2, 0), basic(0xffd166, { toneMapped: false }));
  treeStar.position.set(0, 72, 0);
  bigTree.add(treeStar);
  const treeGlow = glowSprite('#ffe7a0', 60, 'ice-bigtree');
  treeGlow.position.set(0, 66, 0);
  bigTree.add(treeGlow);
  const treeLight = new THREE.PointLight(0xffc46a, 520, 190, 1.6);
  treeLight.position.set(0, 34, 14);
  bigTree.add(treeLight);

  // Plaza glow at the end of the road.
  const plazaLight = new THREE.PointLight(0xffb05a, 360, 150, 1.6);
  plazaLight.position.set(0, 14, -38);
  finishGate.add(plazaLight);

  for (const [side, z, s, off] of [[-1, -LEN - 30, 1.25, 10], [1, -LEN - 36, 1.4, 8], [-1, -LEN - 95, 1.5, 10], [1, -LEN - 90, 1.6, 8], [-1, -LEN - 60, 1.5, 14], [1, -LEN - 55, 1.45, 12]]) {
    addIcePine(root, side * (shoreX(side, z) + off), z, s, pineMats, bankY(off));
  }
  const giftCols = [0xd62828, 0x1f8a4c, 0x2f6fd0, 0xf2c14e, 0xe07a2f];
  for (let i = 0; i < 22; i++) {
    const nearVillage = i >= 10;
    const side = i % 2 ? 1 : -1;
    const w = 2.2 + rng() * 2.2, h = 2.0 + rng() * 2.2;
    let x, z, gy;
    if (nearVillage) {
      x = side * (34 + rng() * 34);
      z = -LEN - 14 - rng() * 70;
      gy = 0;
    } else {
      z = -LEN - 12 - rng() * 22;
      const d = 5 + rng() * 6;
      x = side * (shoreX(side, z) + d);
      gy = bankY(d);
    }
    addBox(root, w, h, w, lambert(giftCols[i % giftCols.length], { roughness: 0.5 }), x, gy + h / 2, z, rng());
    addBox(root, w + 0.12, h + 0.12, 0.35, goldMat, x, gy + h / 2, z, rng());
  }

  const train = buildIceTrain();
  root.add(train);

  const snow = createSnowfall({ count: 800, radius: 110, height: 70, size: 0.55, opacity: 0.82, seed: 13 });
  root.add(snow.points);

  // Drift spray points.
  const sprayCount = 48;
  const sprayPos = new Float32Array(sprayCount * 3);
  const sprayVel = new Float32Array(sprayCount * 3);
  const sprayLife = new Float32Array(sprayCount);
  for (let i = 0; i < sprayCount; i++) sprayPos[i * 3 + 1] = -100;
  const sprayGeo = new THREE.BufferGeometry();
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
  const sprayMat = new THREE.PointsMaterial({ color: 0xeaf6ff, size: 1.15, transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true });
  const sprayPts = new THREE.Points(sprayGeo, sprayMat);
  sprayPts.frustumCulled = false;
  root.add(sprayPts);
  let sprayT = 0;
  let sprayCursor = 0;

  function reset(seed, count) {
    currentSeed = seed == null ? randomIceSeed() : (seed >>> 0);
    layoutField(currentSeed, count);
    crackGroup.position.z = ICE_DRIFT.startGap;
    crackGroup.visible = true;
    train.position.set(0, 0, 0);
    train.rotation.set(0, 0, 0);
    auroraGroup.position.set(0, 0, 0);
    for (let i = 0; i < sprayCount; i++) {
      sprayLife[i] = 0;
      sprayPos[i * 3 + 1] = -100;
    }
    sprayGeo.attributes.position.needsUpdate = true;
    sprayT = 0;
  }

  function tick(t, dt, view = {}) {
    const trackS = typeof view.trackS === 'number' ? view.trackS : null;
    const x = view.x || 0, z = view.z || 0, yaw = view.yaw || 0;
    const vx = view.vx || 0, vz = view.vz || 0;
    const speed = view.speed || Math.hypot(vx, vz);
    const slip = view.slip || 0;
    const hb = !!view.handbrake;
    const sink = view.sink || 0;
    const bob = Math.sin(t * 9 + z * 0.15) * 0.045 * Math.min(1, speed / 20);
    const pitch = view.pitch || 0;
    const roll = typeof view.roll === 'number' ? view.roll : -slip * 0.022 * Math.min(1, speed / 18);
    if (trackS !== null) {
      const tp = trackPoint(trackS);
      train.position.set(tp.x, tp.y + Math.sin(t * 12.5) * 0.035, tp.z);
      train.rotation.set(tp.pitch + Math.sin(t * 7.3) * 0.008, tp.yaw, Math.sin(t * 5.1) * 0.022, 'YXZ');
      snow.points.position.set(tp.x, tp.y + 6, tp.z + 24);
      auroraGroup.position.set(tp.x * 0.2, 0, tp.z - 260);
      crackGroup.visible = false;
    } else {
      train.position.set(x, 0.02 + bob - sink, z);
      train.rotation.set(clamp(pitch + (hb ? 0.02 : 0) * Math.min(1, speed / 20), -0.09, 0.09), yaw, clamp(roll, -0.24, 0.24), 'YXZ');
      snow.points.position.set(x, 0, z + 24);
      auroraGroup.position.set(x * 0.2, 0, z - 300);
      crackGroup.visible = view.crackVisible !== false;
    }
    snow.update(dt, t);
    for (const m of auroraMats) m.uniforms.uTime.value = t;
    if (typeof view.crackZ === 'number') crackGroup.position.z = view.crackZ;
    const pulse = 1 + Math.sin(t * 2.2) * 0.06;
    gateGlow.scale.setScalar(45 * pulse);
    star.rotation.y = t * 0.8;
    treeStar.rotation.y = t * 0.6;
    treeGlow.scale.setScalar(60 * (1 + Math.sin(t * 1.7) * 0.08));

    // Snow spray kicked up while drifting or braking.
    sprayT -= dt;
    const emitting = trackS === null && speed > 10 && (hb || Math.abs(slip) > 3.5);
    if (emitting && sprayT <= 0) {
      sprayT = 0.02;
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const bx = Math.sin(yaw), bz = Math.cos(yaw);
      for (let k = 0; k < 2; k++) {
        let idx = -1;
        for (let i = 0; i < sprayCount; i++) if (sprayLife[i] <= 0) { idx = i; break; }
        if (idx < 0) { sprayCursor = (sprayCursor + 1) % sprayCount; idx = sprayCursor; }
        const sideSign = k === 0 ? -1 : 1;
        sprayPos[idx * 3] = x + bx * 7.8 + rx * sideSign * 1.8 + (Math.random() - 0.5) * 0.7;
        sprayPos[idx * 3 + 1] = 0.25 + Math.random() * 0.3;
        sprayPos[idx * 3 + 2] = z + bz * 7.8 + rz * sideSign * 1.8 + (Math.random() - 0.5) * 0.7;
        sprayVel[idx * 3] = -vx * 0.12 + rx * sideSign * (2 + Math.random() * 3) + (Math.random() - 0.5) * 2.5;
        sprayVel[idx * 3 + 1] = 2.5 + Math.random() * 4.5;
        sprayVel[idx * 3 + 2] = -vz * 0.12 + rz * sideSign * (2 + Math.random() * 3) + (Math.random() - 0.5) * 2.5;
        sprayLife[idx] = 0.4 + Math.random() * 0.35;
      }
    }
    for (let i = 0; i < sprayCount; i++) {
      if (sprayLife[i] > 0) {
        sprayLife[i] -= dt;
        sprayPos[i * 3] += sprayVel[i * 3] * dt;
        sprayPos[i * 3 + 1] += sprayVel[i * 3 + 1] * dt;
        sprayPos[i * 3 + 2] += sprayVel[i * 3 + 2] * dt;
        sprayVel[i * 3 + 1] -= 9 * dt;
        if (sprayLife[i] <= 0) sprayPos[i * 3 + 1] = -100;
      }
    }
    sprayGeo.attributes.position.needsUpdate = true;
  }

  return {
    root, train, crack: crackGroup, finishGate, reset, tick, trackPoint,
    trackLength: TRACK_LEN,
    get holes() { return holes; },
    get seed() { return currentSeed; },
  };
}

// ---------------------------------------------------------------------------
// North Pole hangar briefing: Santa's armchair, the projector, the big screen,
// and the open door onto the runway. First-person opening cutscene scene.
// ---------------------------------------------------------------------------

const HANGAR_SLIDE_W = 1280;
const HANGAR_SLIDE_H = 720;
const _hangarFlagCanvas = {};

function hangarFlagCanvas(kind) {
  if (!_hangarFlagCanvas[kind]) {
    const c = document.createElement('canvas');
    c.width = 600; c.height = 400;
    drawFlagCanvas(c, kind);
    _hangarFlagCanvas[kind] = c;
  }
  return _hangarFlagCanvas[kind];
}

function slideRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function buildHangar(scene, renderer) {
  const root = new THREE.Group();
  scene.add(root);
  const skyCfg = { top: 0x06143c, horizon: 0x3a62a8, sun: 0xd2e6ff, sunDir: [0.3, 0.3, -0.9], stars: 1.05 };
  scene.background = new THREE.Color(0x081431);
  applySceneEnvironment(scene, renderer, skyCfg, null, { ground: 0x1c2a4a, intensity: 0.55 });
  const sky = createSky(skyCfg);
  root.add(sky.mesh, sky.sunSprite);
  root.add(new THREE.HemisphereLight(0x94aee4, 0x4a3628, 0.62));
  const moon = new THREE.DirectionalLight(0xcfe2ff, 1.15);
  moon.position.set(70, 90, -30);
  root.add(moon, moon.target);
  scene.userData.sunLight = null;
  scene.userData.sunDir = new THREE.Vector3(...skyCfg.sunDir).normalize();
  scene.userData.lightDir = scene.userData.sunDir.clone();
  scene.userData.shadowExtent = 90;

  // Shared materials for the hangar shell and props.
  const wallMat = lambert(0x2c4250, { roughness: 0.62, metalness: 0.25 });
  const wallRib = lambert(0x223541, { roughness: 0.62, metalness: 0.3 });
  const trimWood = lambert(0x4c3322, { kind: 'wood' });
  const darkWood = lambert(0x33241a, { kind: 'wood' });
  const floorMat = lambert(0x5d4634, { kind: 'wood', repeat: 5 });
  const roofMat = lambert(0x4f3827, { kind: 'wood', repeat: 4 });
  const snowMat = lambert(0xf2f7ff, { kind: 'snow' });
  const gold = lambert(0xd9a441, { kind: 'gold' });
  const red = lambert(0xb2222a, { roughness: 0.5 });
  const darkRed = lambert(0x7c161d, { roughness: 0.5 });
  const steel = lambert(0x3a4048, { roughness: 0.45, metalness: 0.45 });
  const giftCols = [0xd62828, 0x1f8a4c, 0x2f6fd0, 0xf2c14e, 0xe07a2f, 0x8e44ad];

  const RX = 7.2, Z0 = -10.2, Z1 = 8.2, WALL_H = 6.5, RIDGE_H = 9.1;
  const DOOR_Z0 = 0.2, DOOR_Z1 = 5.6, DOOR_H = 5.0;
  const SCREEN_Y = 3.4, SCREEN_W = 10.0, SCREEN_H = 5.625, SCREEN_Z = Z0 + 0.38;

  // Floor and big woven rug.
  addBox(root, RX * 2 + 0.6, 0.2, Z1 - Z0 + 0.6, floorMat, 0, -0.1, (Z0 + Z1) / 2);
  addBox(root, 7.4, 0.04, 5.6, lambert(0x6f2427, { roughness: 0.9 }), 0.15, 0.03, 1.3);
  addBox(root, 6.3, 0.05, 4.5, lambert(0x8a3030, { roughness: 0.9 }), 0.15, 0.035, 1.3);
  addBox(root, 6.5, 0.06, 0.1, gold, 0.15, 0.04, -0.95);
  addBox(root, 6.5, 0.06, 0.1, gold, 0.15, 0.04, 3.55);
  addBox(root, 0.1, 0.06, 4.6, gold, -3.1, 0.04, 1.3);
  addBox(root, 0.1, 0.06, 4.6, gold, 3.4, 0.04, 1.3);

  // Corrugated walls with wood wainscot.
  addBox(root, RX * 2 + 0.6, WALL_H, 0.3, wallMat, 0, WALL_H / 2, Z0 - 0.15);
  addBox(root, RX * 2, 1.25, 0.12, trimWood, 0, 0.625, Z0 + 0.06);
  addBox(root, RX * 2, 0.12, 0.16, darkWood, 0, 1.31, Z0 + 0.08);
  for (let x = -6.6; x <= 6.61; x += 0.825) {
    addBox(root, 0.07, WALL_H - 1.4, 0.07, wallRib, x, 1.4 + (WALL_H - 1.4) / 2, Z0 + 0.04);
  }
  addBox(root, 0.3, WALL_H, Z1 - Z0, wallMat, -RX - 0.15, WALL_H / 2, (Z0 + Z1) / 2);
  addBox(root, 0.12, 1.25, Z1 - Z0, trimWood, -RX + 0.06, 0.625, (Z0 + Z1) / 2);
  addBox(root, 0.16, 0.12, Z1 - Z0, darkWood, -RX + 0.08, 1.31, (Z0 + Z1) / 2);
  for (let z = -9.6; z <= 7.9; z += 0.87) {
    addBox(root, 0.07, WALL_H - 1.4, 0.07, wallRib, -RX + 0.04, 1.4 + (WALL_H - 1.4) / 2, z);
  }
  // Right wall has the open hangar door onto the runway.
  const rightFrontLen = DOOR_Z0 - Z0;
  const rightBackLen = Z1 - DOOR_Z1;
  addBox(root, 0.3, WALL_H, rightFrontLen, wallMat, RX + 0.15, WALL_H / 2, (Z0 + DOOR_Z0) / 2);
  addBox(root, 0.3, WALL_H, rightBackLen, wallMat, RX + 0.15, WALL_H / 2, (DOOR_Z1 + Z1) / 2);
  addBox(root, 0.3, WALL_H - DOOR_H, DOOR_Z1 - DOOR_Z0, wallMat, RX + 0.15, DOOR_H + (WALL_H - DOOR_H) / 2, (DOOR_Z0 + DOOR_Z1) / 2);
  addBox(root, 0.12, 1.25, rightFrontLen, trimWood, RX - 0.06, 0.625, (Z0 + DOOR_Z0) / 2);
  addBox(root, 0.12, 1.25, rightBackLen, trimWood, RX - 0.06, 0.625, (DOOR_Z1 + Z1) / 2);
  for (let z = -9.6; z <= -0.3; z += 0.87) {
    addBox(root, 0.07, WALL_H - 1.4, 0.07, wallRib, RX - 0.04, 1.4 + (WALL_H - 1.4) / 2, z);
  }
  for (let z = 5.85; z <= 7.9; z += 0.68) {
    addBox(root, 0.07, WALL_H - 1.4, 0.07, wallRib, RX - 0.04, 1.4 + (WALL_H - 1.4) / 2, z);
  }
  addBox(root, RX * 2 + 0.6, WALL_H, 0.3, wallMat, 0, WALL_H / 2, Z1 + 0.15);
  addBox(root, RX * 2, 1.25, 0.12, trimWood, 0, 0.625, Z1 - 0.06);
  addBox(root, RX * 2, 0.12, 0.16, darkWood, 0, 1.31, Z1 - 0.08);
  for (let x = -6.6; x <= 6.61; x += 0.825) {
    addBox(root, 0.07, WALL_H - 1.4, 0.07, wallRib, x, 1.4 + (WALL_H - 1.4) / 2, Z1 - 0.04);
  }
  // Door frame, track, and the big sliding door pushed open to the side.
  addBox(root, 0.38, DOOR_H, 0.36, darkWood, RX + 0.04, DOOR_H / 2, DOOR_Z0 - 0.18);
  addBox(root, 0.38, DOOR_H, 0.36, darkWood, RX + 0.04, DOOR_H / 2, DOOR_Z1 + 0.18);
  addBox(root, 0.42, 0.38, DOOR_Z1 - DOOR_Z0 + 0.72, darkWood, RX + 0.04, DOOR_H + 0.19, (DOOR_Z0 + DOOR_Z1) / 2);
  addBox(root, 0.14, 0.16, 13.4, steel, RX + 0.46, DOOR_H + 0.44, 3.4);
  addBox(root, 0.18, DOOR_H, 5.5, red, RX + 0.62, DOOR_H / 2, DOOR_Z1 + 3.05);
  addBox(root, 0.2, 0.22, 5.5, gold, RX + 0.63, 0.95, DOOR_Z1 + 3.05);
  addBox(root, 0.2, 0.22, 5.5, gold, RX + 0.63, 4.05, DOOR_Z1 + 3.05);

  // Gable ends close the triangles under the roof.
  const gableMat = lambert(0x2c4250, { roughness: 0.62, metalness: 0.25, side: THREE.DoubleSide });
  const gableGeo = new THREE.BufferGeometry();
  gableGeo.setAttribute('position', new THREE.Float32BufferAttribute([-RX, WALL_H, 0, RX, WALL_H, 0, 0, RIDGE_H, 0], 3));
  gableGeo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  gableGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
  const gableFront = new THREE.Mesh(gableGeo, gableMat);
  gableFront.position.z = Z0 - 0.02;
  root.add(gableFront);
  const gableBack = new THREE.Mesh(gableGeo, gableMat);
  gableBack.position.z = Z1 + 0.02;
  root.add(gableBack);

  // Pitched timber roof and trusses.
  const slope = Math.atan2(RIDGE_H - WALL_H, RX);
  const slopeLen = Math.hypot(RX, RIDGE_H - WALL_H) + 0.5;
  const midY = (WALL_H + RIDGE_H) / 2;
  addBox(root, slopeLen, 0.26, Z1 - Z0 + 0.8, roofMat, -RX / 2, midY + 0.08, (Z0 + Z1) / 2, 0, 0, slope);
  addBox(root, slopeLen, 0.26, Z1 - Z0 + 0.8, roofMat, RX / 2, midY + 0.08, (Z0 + Z1) / 2, 0, 0, -slope);
  for (const z of [-8.0, -4.4, -0.8, 2.8, 6.4]) {
    addBox(root, RX * 2, 0.28, 0.26, trimWood, 0, WALL_H - 0.05, z);
    addBox(root, slopeLen - 0.7, 0.2, 0.22, trimWood, -RX / 2, midY - 0.2, z, 0, 0, slope);
    addBox(root, slopeLen - 0.7, 0.2, 0.22, trimWood, RX / 2, midY - 0.2, z, 0, 0, -slope);
    addBox(root, 0.2, RIDGE_H - WALL_H - 0.1, 0.22, trimWood, 0, midY - 0.1, z);
    addBox(root, 3.3, 0.16, 0.18, trimWood, -1.72, WALL_H + 0.62, z, 0, 0, -0.58);
    addBox(root, 3.3, 0.16, 0.18, trimWood, 1.72, WALL_H + 0.62, z, 0, 0, 0.58);
  }

  // Warm pendant lamps.
  const lampLights = [];
  for (const z of [-4.4, -0.8, 2.8]) {
    addCylinder(root, 0.03, 0.03, 1.25, 5, steel, 0, WALL_H - 0.68, z);
    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 0.44, 12, 1, true),
      lambert(0x23343c, { roughness: 0.5, metalness: 0.5, side: THREE.DoubleSide })
    );
    shade.position.set(0, WALL_H - 1.42, z);
    root.add(shade);
    addSphere(root, 0.15, basic(0xffe3ae, { toneMapped: false }), 0, WALL_H - 1.6, z, 1, 1, 1, 8);
    const light = new THREE.PointLight(0xffc37c, 78, 24, 1.6);
    light.position.set(0, WALL_H - 1.74, z);
    root.add(light);
    lampLights.push(light);
  }

  // Big projector screen on the front wall.
  addBox(root, SCREEN_W + 0.42, 0.2, 0.16, darkWood, 0, SCREEN_Y + SCREEN_H / 2 + 0.1, SCREEN_Z - 0.02);
  addBox(root, SCREEN_W + 0.42, 0.2, 0.16, darkWood, 0, SCREEN_Y - SCREEN_H / 2 - 0.1, SCREEN_Z - 0.02);
  addBox(root, 0.2, SCREEN_H + 0.4, 0.16, darkWood, -SCREEN_W / 2 - 0.1, SCREEN_Y, SCREEN_Z - 0.02);
  addBox(root, 0.2, SCREEN_H + 0.4, 0.16, darkWood, SCREEN_W / 2 + 0.1, SCREEN_Y, SCREEN_Z - 0.02);

  const slideCanvas = document.createElement('canvas');
  slideCanvas.width = HANGAR_SLIDE_W;
  slideCanvas.height = HANGAR_SLIDE_H;
  const sctx = slideCanvas.getContext('2d');
  const slideTex = new THREE.CanvasTexture(slideCanvas);
  slideTex.colorSpace = THREE.SRGBColorSpace;
  slideTex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4);
  const screenMat = new THREE.MeshBasicMaterial({ map: slideTex });
  screenMat.color.setScalar(1.12);
  const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN_W, SCREEN_H), screenMat);
  screenMesh.position.set(0, SCREEN_Y, SCREEN_Z);
  root.add(screenMesh);

  // Slideshow state: projector power, current slide, swap flash, and city reveals.
  const show = {
    power: 0, powerTarget: 0,
    slide: 'cities',
    swapT: 0,
    cityShown: { baghdad: 0, fallujah: 0, telAviv: 0 },
    cityTarget: { baghdad: 0, fallujah: 0, telAviv: 0 },
    panT: 0, panDraw: 0,
  };

  function drawCitiesSlide() {
    sctx.fillStyle = '#f2e8d5';
    sctx.fillRect(0, 0, HANGAR_SLIDE_W, HANGAR_SLIDE_H);
    const vig = sctx.createRadialGradient(640, 360, 180, 640, 360, 780);
    vig.addColorStop(0, 'rgba(255,252,244,0)');
    vig.addColorStop(1, 'rgba(84,56,28,0.2)');
    sctx.fillStyle = vig;
    sctx.fillRect(0, 0, HANGAR_SLIDE_W, HANGAR_SLIDE_H);
    sctx.strokeStyle = '#9c1f2a';
    sctx.lineWidth = 14;
    slideRoundRect(sctx, 30, 30, HANGAR_SLIDE_W - 60, HANGAR_SLIDE_H - 60, 26);
    sctx.stroke();
    sctx.strokeStyle = '#c99a3a';
    sctx.lineWidth = 4;
    slideRoundRect(sctx, 54, 54, HANGAR_SLIDE_W - 108, HANGAR_SLIDE_H - 108, 16);
    sctx.stroke();
    const colX = [248, 640, 1032];
    const fw = 228, fh = 152;
    CITY_ORDER.forEach((id, i) => {
      const amount = show.cityShown[id] || 0;
      if (amount <= 0.001) return;
      const city = CITIES[id];
      const ease = 1 - Math.pow(1 - Math.min(1, amount), 3);
      const scale = 0.86 + 0.14 * ease;
      sctx.save();
      sctx.globalAlpha = Math.min(1, ease * 1.3);
      sctx.translate(colX[i], 360 + (1 - ease) * 22);
      sctx.scale(scale, scale);
      // Flag with a soft drop shadow, clipped to rounded corners.
      sctx.fillStyle = 'rgba(40,26,12,0.22)';
      slideRoundRect(sctx, -fw / 2 + 6, -150 + 7, fw, fh, 10);
      sctx.fill();
      sctx.save();
      slideRoundRect(sctx, -fw / 2, -150, fw, fh, 8);
      sctx.clip();
      sctx.drawImage(hangarFlagCanvas(city.flag), -fw / 2, -150, fw, fh);
      sctx.restore();
      sctx.strokeStyle = '#2b2f3a';
      sctx.lineWidth = 5;
      slideRoundRect(sctx, -fw / 2, -150, fw, fh, 8);
      sctx.stroke();
      // City name under the flag.
      sctx.fillStyle = '#1c2742';
      sctx.font = '700 60px "Trebuchet MS", "Segoe UI", Arial, sans-serif';
      sctx.textAlign = 'center';
      sctx.textBaseline = 'middle';
      sctx.fillText(city.name, 0, 62);
      sctx.fillStyle = '#c99a3a';
      sctx.fillRect(-52, 104, 104, 5);
      sctx.restore();
    });
  }

  function drawImageSlide(name) {
    const img = HANGAR_SLIDE_IMAGES[name];
    if (!img || !img.complete || !img.naturalWidth) return;
    const zoom = 1.015 + Math.min(1, show.panT / 14) * 0.045;
    const iw = HANGAR_SLIDE_W * zoom;
    const ih = HANGAR_SLIDE_H * zoom;
    const ox = (HANGAR_SLIDE_W - iw) / 2 + Math.sin(show.panT * 0.18) * 8;
    const oy = (HANGAR_SLIDE_H - ih) / 2;
    sctx.drawImage(img, ox, oy, iw, ih);
    const vig = sctx.createRadialGradient(640, 360, 270, 640, 360, 790);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.36)');
    sctx.fillStyle = vig;
    sctx.fillRect(0, 0, HANGAR_SLIDE_W, HANGAR_SLIDE_H);
  }

  function drawFinSlide() {
    sctx.fillStyle = '#050505';
    sctx.fillRect(0, 0, HANGAR_SLIDE_W, HANGAR_SLIDE_H);
    // Worn film vignette.
    const vig = sctx.createRadialGradient(640, 360, 140, 640, 360, 780);
    vig.addColorStop(0, 'rgba(70,58,40,0.22)');
    vig.addColorStop(0.55, 'rgba(20,16,10,0.02)');
    vig.addColorStop(1, 'rgba(0,0,0,0.72)');
    sctx.fillStyle = vig;
    sctx.fillRect(0, 0, HANGAR_SLIDE_W, HANGAR_SLIDE_H);
    // Old playbill frame.
    sctx.strokeStyle = 'rgba(238,224,188,0.72)';
    sctx.lineWidth = 4;
    sctx.strokeRect(64, 64, HANGAR_SLIDE_W - 128, HANGAR_SLIDE_H - 128);
    sctx.strokeStyle = 'rgba(238,224,188,0.32)';
    sctx.lineWidth = 1.5;
    sctx.strokeRect(80, 80, HANGAR_SLIDE_W - 160, HANGAR_SLIDE_H - 160);
    // FIN in an old-style serif with wide letter spacing.
    sctx.font = 'italic 700 216px "Palatino Linotype", "Book Antiqua", "URW Palladio L", Georgia, "Times New Roman", serif';
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    const glyphs = ['F', 'I', 'N'];
    const gap = 46;
    const widths = glyphs.map((ch) => sctx.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0) + gap * (glyphs.length - 1);
    let gx = 640 - total / 2;
    for (let i = 0; i < glyphs.length; i++) {
      const cx = gx + widths[i] / 2;
      sctx.fillStyle = 'rgba(0,0,0,0.55)';
      sctx.fillText(glyphs[i], cx + 5, 360 + 6);
      sctx.fillStyle = '#f2e5c5';
      sctx.fillText(glyphs[i], cx, 360);
      gx += widths[i] + gap;
    }
    // Flourishes either side and a rule below.
    sctx.strokeStyle = 'rgba(238,224,188,0.7)';
    sctx.lineWidth = 3;
    sctx.beginPath();
    sctx.moveTo(190, 360); sctx.lineTo(345, 360);
    sctx.moveTo(935, 360); sctx.lineTo(1090, 360);
    sctx.stroke();
    sctx.fillStyle = '#f2e5c5';
    for (const [dx, dir] of [[345, 1], [935, -1]]) {
      sctx.beginPath();
      sctx.arc(dx + dir * 4, 360, 8, 0, Math.PI * 2);
      sctx.fill();
    }
    sctx.beginPath();
    sctx.moveTo(520, 500); sctx.lineTo(760, 500);
    sctx.stroke();
    sctx.beginPath();
    sctx.arc(640, 500, 6, 0, Math.PI * 2);
    sctx.fill();
    // Subtle specks for worn film.
    sctx.fillStyle = 'rgba(240,228,200,0.10)';
    let seed = 0x5eed;
    for (let i = 0; i < 70; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const sx = (seed / 4294967296) * HANGAR_SLIDE_W;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const sy = (seed / 4294967296) * HANGAR_SLIDE_H;
      sctx.fillRect(sx, sy, 2 + (i % 3), 1.2);
    }
  }

  function drawSlide() {
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.globalAlpha = 1;
    sctx.fillStyle = '#07070c';
    sctx.fillRect(0, 0, HANGAR_SLIDE_W, HANGAR_SLIDE_H);
    if (show.slide) {
      if (show.slide === 'cities') drawCitiesSlide();
      else if (show.slide === 'fin') drawFinSlide();
      else drawImageSlide(show.slide);
    }
    if (show.swapT > 0) {
      sctx.globalAlpha = Math.min(1, show.swapT * show.swapT * 0.85);
      sctx.fillStyle = '#fff6e2';
      sctx.fillRect(0, 0, HANGAR_SLIDE_W, HANGAR_SLIDE_H);
      sctx.globalAlpha = 1;
    }
    const dark = 1 - show.power;
    if (dark > 0.002) {
      sctx.fillStyle = `rgba(5, 6, 11, ${clamp(dark, 0, 1)})`;
      sctx.fillRect(0, 0, HANGAR_SLIDE_W, HANGAR_SLIDE_H);
    }
    slideTex.needsUpdate = true;
  }

  // Projector on its cart, aimed at the screen.
  const cartX = -1.18, cartZ = -0.25, cartTopY = 1.16;
  addBox(root, 1.35, 0.08, 0.85, darkWood, cartX, cartTopY, cartZ);
  for (const [dx, dz] of [[-0.58, -0.34], [0.58, -0.34], [-0.58, 0.34], [0.58, 0.34]]) {
    addBox(root, 0.08, cartTopY - 0.04, 0.08, steel, cartX + dx, (cartTopY - 0.04) / 2, cartZ + dz);
  }
  addBox(root, 1.15, 0.05, 0.66, darkWood, cartX, 0.42, cartZ);
  addCylinder(root, 0.27, 0.27, 0.09, 12, steel, cartX + 0.28, 0.5, cartZ + 0.04);
  const proj = new THREE.Group();
  proj.position.set(cartX, cartTopY + 0.04, cartZ);
  root.add(proj);
  addBox(proj, 0.66, 0.32, 0.5, steel, 0, 0.27, 0);
  addBox(proj, 0.5, 0.05, 0.4, darkWood, 0, 0.45, 0);
  addCylinder(proj, 0.2, 0.2, 0.06, 14, lambert(0x8d949c, { kind: 'metal' }), 0, 0.61, -0.02, 0, 0, Math.PI / 2);
  addCylinder(proj, 0.07, 0.07, 0.08, 8, darkWood, 0, 0.61, -0.02, 0, 0, Math.PI / 2);
  for (let i = 0; i < 4; i++) addBox(proj, 0.02, 0.16, 0.02, darkWood, -0.24 + i * 0.08, 0.2, -0.255);
  addCylinder(proj, 0.1, 0.12, 0.2, 10, steel, 0, 0.27, 0.33, Math.PI / 2, 0, 0);
  const lensMat = new THREE.MeshBasicMaterial({ color: 0xfff3d0, toneMapped: false });
  lensMat.color.setScalar(0.12);
  const lensMesh = new THREE.Mesh(new THREE.CircleGeometry(0.075, 12), lensMat);
  lensMesh.position.set(0, 0.27, 0.432);
  proj.add(lensMesh);
  addSphere(proj, 0.02, basic(0xff4a3f, { toneMapped: false }), 0.24, 0.4, 0.18, 1, 1, 1, 6);
  proj.lookAt(0, SCREEN_Y, SCREEN_Z);
  proj.updateMatrixWorld(true);
  const lensLocal = new THREE.Vector3(0, 0.27, 0.45);
  const lensWorld = lensLocal.clone().applyMatrix4(proj.matrixWorld);
  const lensGlow = glowSprite('#fff2cc', 1.5, 'hangar-proj');
  lensGlow.material = lensGlow.material.clone();
  lensGlow.material.userData = {};
  lensGlow.material.opacity = 0;
  lensGlow.position.copy(lensLocal);
  proj.add(lensGlow);

  // Visible light shaft from the lens to the screen, plus dust in the shaft.
  const beamDir = new THREE.Vector3(0, SCREEN_Y, SCREEN_Z).sub(lensWorld);
  const beamLen = beamDir.length();
  const beamCanvas = document.createElement('canvas');
  beamCanvas.width = 4;
  beamCanvas.height = 64;
  const bctx = beamCanvas.getContext('2d');
  const bgrad = bctx.createLinearGradient(0, 0, 0, 64);
  bgrad.addColorStop(0, 'rgba(255,245,220,0.85)');
  bgrad.addColorStop(0.3, 'rgba(255,238,200,0.32)');
  bgrad.addColorStop(0.68, 'rgba(255,238,200,0.05)');
  bgrad.addColorStop(1, 'rgba(255,238,200,0)');
  bctx.fillStyle = bgrad;
  bctx.fillRect(0, 0, 4, 64);
  const beamTex = new THREE.CanvasTexture(beamCanvas);
  beamTex.colorSpace = THREE.SRGBColorSpace;
  const beamGeo = new THREE.ConeGeometry(1.45, beamLen * 0.5, 28, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex, color: 0xffedc4, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.copy(lensWorld).addScaledVector(beamDir, 0.25);
  beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), beamDir.clone().normalize().negate());
  beam.renderOrder = 4;
  root.add(beam);
  const dustCount = 60;
  const dustBase = new Float32Array(dustCount * 3);
  const dustPhase = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    const k = 0.08 + Math.random() * 0.86;
    const sx = (Math.random() - 0.5) * SCREEN_W * 1.06;
    const sy = SCREEN_Y + (Math.random() - 0.5) * SCREEN_H * 1.06;
    dustBase[i * 3] = lerp(lensWorld.x, sx, k);
    dustBase[i * 3 + 1] = lerp(lensWorld.y, sy, k);
    dustBase[i * 3 + 2] = lerp(lensWorld.z, SCREEN_Z + 0.05, k);
    dustPhase[i] = Math.random() * Math.PI * 2;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustBase.slice(), 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xfff0cc, size: 0.05, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false, sizeAttenuation: true,
  });
  const dustPts = new THREE.Points(dustGeo, dustMat);
  dustPts.frustumCulled = false;
  root.add(dustPts);
  const screenLight = new THREE.PointLight(0xfff0d2, 0, 20, 1.6);
  screenLight.position.set(0, SCREEN_Y, SCREEN_Z + 1.4);
  root.add(screenLight);

  // Santa's armchair and the side table with the elf radio.
  const seatX = 0.35, seatZ = 2.35;
  addBox(root, 1.12, 0.42, 0.92, darkRed, seatX, 0.52, seatZ);
  addBox(root, 1.12, 1.18, 0.24, darkRed, seatX, 1.3, seatZ + 0.5);
  addBox(root, 0.24, 0.62, 1.0, darkRed, seatX - 0.64, 0.8, seatZ);
  addBox(root, 0.24, 0.62, 1.0, darkRed, seatX + 0.64, 0.8, seatZ);
  addBox(root, 1.0, 0.14, 0.86, lambert(0xd9c7ad, { roughness: 0.9 }), seatX, 0.78, seatZ - 0.02);
  for (const [dx, dz] of [[-0.48, -0.36], [0.48, -0.36], [-0.48, 0.36], [0.48, 0.36]]) {
    addBox(root, 0.1, 0.34, 0.1, darkWood, seatX + dx, 0.17, seatZ + dz);
  }
  const tableX = 1.82, tableZ = 2.05;
  addCylinder(root, 0.46, 0.46, 0.06, 14, trimWood, tableX, 0.8, tableZ);
  addCylinder(root, 0.07, 0.09, 0.78, 8, darkWood, tableX, 0.4, tableZ);
  addCylinder(root, 0.3, 0.34, 0.06, 12, darkWood, tableX, 0.04, tableZ);
  const radioGrp = new THREE.Group();
  radioGrp.position.set(tableX - 0.04, 0.83, tableZ);
  radioGrp.rotation.y = -Math.PI * 0.42;
  root.add(radioGrp);
  addBox(radioGrp, 0.5, 0.3, 0.2, lambert(0x3d2a1c, { kind: 'wood' }), 0, 0.16, 0);
  addBox(radioGrp, 0.42, 0.2, 0.03, lambert(0x241811, { kind: 'wood' }), 0, 0.16, 0.11);
  const dialMat = new THREE.MeshBasicMaterial({ color: 0xffb45a, toneMapped: false });
  dialMat.color.setRGB(1.0, 0.66, 0.3).multiplyScalar(0.3);
  const dial = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.08), dialMat);
  dial.position.set(-0.11, 0.2, 0.13);
  radioGrp.add(dial);
  for (let i = 0; i < 4; i++) addBox(radioGrp, 0.28, 0.02, 0.02, gold, 0.06, 0.11 + i * 0.035, 0.13);
  for (const x of [-0.13, 0.0, 0.13]) addCylinder(radioGrp, 0.032, 0.032, 0.035, 8, darkWood, x, 0.05, 0.12, Math.PI / 2, 0, 0);
  addCylinder(radioGrp, 0.012, 0.014, 0.72, 5, steel, 0.2, 0.64, -0.05, 0.12, 0, -0.16);
  const radioLight = new THREE.PointLight(0xffb066, 3.2, 4.5, 1.6);
  radioLight.position.set(tableX - 0.3, 1.15, tableZ - 0.2);
  root.add(radioLight);

  // Festive string lights framing the screen wall.
  const bulbCols = [0xffd166, 0xff5a4f, 0x58d68d, 0x5dade2, 0xffffff];
  for (let i = 0; i < 23; i++) {
    const x = -5.5 + i * 0.5;
    const y = 6.24 + 0.26 * Math.pow(x / 5.5, 2);
    addSphere(root, 0.065, basic(bulbCols[i % bulbCols.length], { toneMapped: false }), x, y, Z0 + 0.16, 1, 1, 1, 6);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 11; i++) {
      addSphere(root, 0.055, basic(bulbCols[(i + (side > 0 ? 2 : 0)) % bulbCols.length], { toneMapped: false }), side * 5.55, 0.95 + i * 0.5, Z0 + 0.16, 1, 1, 1, 6);
    }
  }
  // Wreath beside the screen.
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.21, 6, 18), lambert(0x1f8a4c, { kind: 'foliage' }));
  wreath.position.set(-6.15, 4.7, Z0 + 0.18);
  root.add(wreath);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addSphere(root, 0.1, basic(bulbCols[i % 3], { toneMapped: false }), -6.15 + Math.cos(a) * 0.82, 4.7 + Math.sin(a) * 0.82, Z0 + 0.36, 1, 1, 1, 6);
  }
  addBox(root, 0.42, 0.3, 0.16, red, -6.15, 3.9, Z0 + 0.4, 0, 0, 0.4);

  // Left wall: workbench, pegboard tools, shelves, and gifts.
  addBox(root, 1.15, 0.12, 4.4, trimWood, -6.42, 1.02, -3.2);
  for (const dz of [-2.0, 0, 2.0]) addBox(root, 0.12, 0.96, 0.12, darkWood, -6.42, 0.48, -3.2 + dz);
  addBox(root, 0.08, 2.2, 4.4, trimWood, -RX + 0.1, 3.1, -3.2);
  for (let i = 0; i < 6; i++) {
    const tz = -4.9 + i * 0.68;
    addBox(root, 0.06, 0.62 + (i % 2) * 0.2, 0.12, steel, -RX + 0.17, 3.25, tz);
    addBox(root, 0.08, 0.14, 0.3, steel, -RX + 0.17, 3.6 + (i % 2) * 0.2, tz);
  }
  for (const yy of [2.05, 1.85]) {
    addBox(root, 0.36, 0.06, 2.0, trimWood, -RX + 0.32, yy, 1.7);
  }
  for (let i = 0; i < 4; i++) {
    const w = 0.42 + (i % 2) * 0.14, h = 0.34 + (i % 3) * 0.08;
    const gx = -RX + 0.34, gz = 0.9 + i * 0.5;
    addBox(root, w, h, w, lambert(giftCols[i % giftCols.length], { roughness: 0.5 }), gx, 2.1 + h / 2, gz, i * 0.4);
    addBox(root, w + 0.04, h + 0.04, 0.07, gold, gx, 2.1 + h / 2, gz, i * 0.4);
  }
  // Gift stacks around the room.
  const giftSpots = [
    [-5.9, 0, -8.9, 1.5, 1.2, 1.4, 0.3], [-5.8, 1.25, -8.9, 1.05, 0.9, 1.0, 0.7], [-4.5, 0, -9.1, 1.1, 0.9, 1.1, 1.1],
    [5.9, 0, 7.3, 1.6, 1.3, 1.4, 0.2], [5.7, 1.35, 7.3, 1.05, 0.85, 1.0, 0.6], [4.5, 0, 7.4, 1.2, 0.95, 1.2, 1.2],
    [6.2, 0, -0.9, 1.25, 1.05, 1.2, 0.5], [6.05, 1.1, -0.9, 0.8, 0.7, 0.8, 0.9],
  ];
  giftSpots.forEach(([x, y, z, w, h, d, ry], i) => {
    addBox(root, w, h, d, lambert(giftCols[i % giftCols.length], { roughness: 0.5 }), x, y + h / 2, z, ry);
    addBox(root, w + 0.05, h + 0.05, 0.16, gold, x, y + h / 2, z, ry);
    addBox(root, 0.16, h + 0.05, d + 0.05, gold, x, y + h / 2, z, ry);
    addSphere(root, w * 0.16, gold, x, y + h + 0.1, z, 1.3, 0.6, 1.2, 6);
  });

  // Exterior: snowy yard, runway right outside the door, sleigh, and portal.
  const yard = new THREE.Mesh(new THREE.CircleGeometry(170, 40), snowMat);
  yard.rotation.x = -Math.PI / 2;
  yard.position.set(40, -0.06, -10);
  yard.userData.noCastShadow = true;
  root.add(yard);
  const runwayX = 18.6;
  addBox(root, 13, 0.2, 160, lambert(0x7fa8da, { roughness: 0.24, envMapIntensity: 1.2 }), runwayX, -0.02, -35);
  addBox(root, 0.9, 0.22, 160, basic(0xfff3d0), runwayX - 5.6, 0.02, -35);
  addBox(root, 0.9, 0.22, 160, basic(0xfff3d0), runwayX + 5.6, 0.02, -35);
  for (let z = 34; z >= -100; z -= 10) {
    addBox(root, 0.5, 0.22, 3.4, basic(0xfff3d0), runwayX, 0.02, z);
  }
  for (let z = 30; z >= -90; z -= 8) {
    addSphere(root, 0.19, basic(0x9fe8ff, { toneMapped: false }), runwayX - 6.4, 0.24, z, 1, 1, 1, 6);
    addSphere(root, 0.19, basic(0xffe3a0, { toneMapped: false }), runwayX + 6.4, 0.24, z, 1, 1, 1, 6);
  }
  // Snow banks framing the door exit.
  for (const [x, z, r] of [[9.2, -0.6, 2.6], [9.6, 7.4, 3.0], [13.5, -2.8, 3.2], [14.5, 8.6, 3.4], [33, 5, 4.5], [36, -18, 5]]) {
    addSphere(root, r, snowMat, x, -r * 0.55, z, 1.7, 0.45, 1.2, 10);
  }
  // Pines around the airfield.
  for (const [x, z, s] of [[32, 18, 1.4], [38, -10, 1.7], [46, 10, 1.5], [54, -24, 1.8], [60, 22, 1.6], [34, -34, 1.4], [45, 33, 1.3], [70, -4, 1.7], [50, -46, 1.5]]) {
    addPine(root, x, z, s);
  }
  // The Bifrost portal at the head of the runway.
  const portal = new THREE.Group();
  portal.position.set(runwayX, 43, -112);
  const rainbow = [0xff3b30, 0xff9f1c, 0xffe14d, 0x3ddc84, 0x34c3ff, 0x4d7cff, 0xb06bff];
  rainbow.forEach((c, i) => {
    const torus = new THREE.Mesh(new THREE.TorusGeometry(19 + i * 1.05, 0.55, 6, 48), basic(c, { toneMapped: false }));
    torus.position.z = -i * 0.14;
    portal.add(torus);
  });
  const portalDisc = new THREE.Mesh(
    new THREE.CircleGeometry(19, 36),
    new THREE.MeshBasicMaterial({ color: 0xc6f2ff, transparent: true, opacity: 0.36, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  );
  portal.add(portalDisc);
  const portalGlow = glowSprite('#9fe8ff', 118, 'hangar-portal');
  portalGlow.material = portalGlow.material.clone();
  portalGlow.material.userData = {};
  portal.add(portalGlow);
  root.add(portal);

  // A runway floodlight warms the snow and the parked sleigh by the door.
  {
    const fx = 12.9, fz = 7.9;
    addCylinder(root, 0.11, 0.15, 8.4, 6, steel, fx, 4.2, fz);
    addBox(root, 0.9, 0.1, 0.1, steel, fx + 0.35, 8.35, fz);
    addBox(root, 0.6, 0.24, 0.4, darkWood, fx + 0.8, 8.3, fz);
    addSphere(root, 0.14, basic(0xffe3ae, { toneMapped: false }), fx + 0.8, 8.14, fz, 1, 1, 1, 6);
    const glow = glowSprite('#ffe7bd', 6, 'hangar-flood');
    glow.position.set(fx + 0.8, 8.14, fz);
    root.add(glow);
    const flood = new THREE.PointLight(0xffe0b4, 95, 36, 1.6);
    flood.position.set(fx + 1.2, 8.0, 5.6);
    root.add(flood);
  }

  // The sleigh and team parked on the runway, waiting outside the door.
  const rig = createPlayerRig();
  rig.group.position.set(runwayX, 1.95, 2.8);
  rig.group.rotation.set(0, 0, 0, 'YXZ');
  rig.setView('reins');
  rig.setRudolphLight(true, true);
  root.add(rig.group);
  const allAlive = Object.fromEntries(REINDEER.map((r) => [r.id, true]));

  const snow = createSnowfall({ count: 700, radius: 65, height: 30, size: 0.55, opacity: 0.85, seed: 23, baseY: 0 });
  snow.points.position.set(26, 0, 0);
  root.add(snow.points);

  function setProjector(on) {
    show.powerTarget = on ? 1 : 0;
  }

  function setSlide(name) {
    show.slide = name;
    show.swapT = name ? 1 : 0;
    show.panT = 0;
    show.panDraw = 0;
    drawSlide();
  }

  function revealCity(cityId) {
    if (!(cityId in show.cityTarget) || show.cityTarget[cityId] >= 1) return;
    show.cityTarget[cityId] = 1;
  }

  function getSlideState() {
    return {
      slide: show.slide,
      power: Math.round(show.power * 1000) / 1000,
      projectorOn: show.powerTarget > 0.5,
      swapT: Math.round(show.swapT * 1000) / 1000,
      cities: Object.fromEntries(CITY_ORDER.map((id) => [id, Math.round((show.cityShown[id] || 0) * 1000) / 1000])),
    };
  }

  function tick(t, dt, view = {}) {
    snow.update(dt, t);
    portal.rotation.z = t * 0.12;
    portalDisc.rotation.z = -t * 0.2;
    portalGlow.material.opacity = 0.75 + 0.15 * Math.sin(t * 2.1);
    rig.animate(t, 0.18, allAlive, {});
    const speaking = !!view.speaking;
    dialMat.color.setRGB(1.0, 0.66, 0.3).multiplyScalar(0.28 + (speaking ? 0.4 + 0.08 * Math.sin(t * 16) : 0));
    radioLight.intensity = 2.6 + (speaking ? 1.4 + 0.4 * Math.sin(t * 16) : 0);
    for (let i = 0; i < lampLights.length; i++) lampLights[i].intensity = 78 * (0.97 + 0.03 * Math.sin(t * 1.9 + i * 2.1));

    // Projector power, slide swap flash, and city pair reveals.
    let dirty = false;
    if (Math.abs(show.power - show.powerTarget) > 0.0005) {
      const dir = Math.sign(show.powerTarget - show.power);
      show.power = clamp(show.power + dir * dt * 3.4, 0, 1);
      dirty = true;
    }
    if (show.swapT > 0) {
      show.swapT = Math.max(0, show.swapT - dt / 0.34);
      dirty = true;
    }
    for (const id of CITY_ORDER) {
      const cur = show.cityShown[id] || 0;
      if (show.cityTarget[id] > cur) {
        show.cityShown[id] = Math.min(1, cur + dt / 0.42);
        dirty = true;
      }
    }
    if (show.slide && show.slide !== 'cities' && show.powerTarget > 0.5) {
      show.panT += dt;
      if (show.panT - show.panDraw > 0.08) {
        show.panDraw = show.panT;
        dirty = true;
      }
    }
    if (dirty) drawSlide();

    const flick = show.power > 0 && show.power < 1 ? 0.78 + 0.22 * Math.sin(t * 71) : 1;
    const glow = show.power * flick;
    lensMat.color.setScalar(0.1 + 1.5 * glow);
    lensGlow.material.opacity = 0.85 * glow;
    beamMat.opacity = 0.26 * glow;
    beam.visible = glow > 0.01;
    dustMat.opacity = 0.7 * glow;
    dustPts.visible = glow > 0.01;
    screenLight.intensity = 20 * glow;
    if (dustPts.visible) {
      const pos = dustGeo.attributes.position.array;
      for (let i = 0; i < dustCount; i++) {
        const ph = dustPhase[i];
        pos[i * 3] = dustBase[i * 3] + Math.sin(t * 0.23 + ph) * 0.16;
        pos[i * 3 + 1] = dustBase[i * 3 + 1] + Math.sin(t * 0.31 + ph * 1.7) * 0.12;
        pos[i * 3 + 2] = dustBase[i * 3 + 2] + Math.cos(t * 0.19 + ph) * 0.12;
      }
      dustGeo.attributes.position.needsUpdate = true;
    }
  }

  drawSlide();

  const anchors = {
    seat: [0.35, 1.2, 2.0],
    screen: [0, SCREEN_Y, SCREEN_Z],
    stand: [0.35, 1.68, 1.78],
    doorLook: [17.8, 2.7, 2.7],
    runP1: [7.1, 1.72, 2.75],
    runEnd: [14.6, 1.74, 1.6],
    runLook: [runwayX, 4.4, -14],
  };

  return {
    root, rig, anchors, tick,
    setProjector, setSlide, revealCity, getSlideState,
  };
}

// ---------------------------------------------------------------------------
// Campaign finale: three flags merge into the Middle Pole, the Bah Humbug
// cloud breaks into the Christmas star, and the sleigh climbs home through
// the Bifrost beam while snow and dawn reach the three cities.
// ---------------------------------------------------------------------------

const FINALE_FLAG_X = [-48, 0, 48];
const FINALE_SKYLINE_X = [-104, 0, 104];
const FINALE_STAR = new THREE.Vector3(0, 82, -66);
const FINALE_CLOUD = new THREE.Vector3(0, 82, -62.5);
const FINALE_FLAG_Y = 80;
const FINALE_FLAG_Z = -58;
const FINALE_CLOUD_TOP = new THREE.Vector3(0, 80, -62);
const FINALE_FLAG_ASPECT = 620 / 768;
const FINALE_FLAG_W = 38;

function finaleFlagCard(kind, name) {
  const W = 768, H = 620;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const fx = 124, fy = 64, fw = 520, fh = 347;
  // Soft drop shadow behind the flag.
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  slideRoundRect(ctx, fx + 8, fy + 10, fw, fh, 16);
  ctx.fill();
  const tmp = document.createElement('canvas');
  tmp.width = 600; tmp.height = 400;
  drawFlagCanvas(tmp, kind);
  ctx.save();
  slideRoundRect(ctx, fx, fy, fw, fh, 14);
  ctx.clip();
  ctx.drawImage(tmp, fx, fy, fw, fh);
  const sheen = ctx.createLinearGradient(0, fy, 0, fy + fh);
  sheen.addColorStop(0, 'rgba(255,255,255,0.18)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = sheen;
  ctx.fillRect(fx, fy, fw, fh);
  ctx.restore();
  ctx.strokeStyle = kind === 'middlePole' ? '#dff1ff' : '#ffe6b0';
  ctx.lineWidth = 9;
  slideRoundRect(ctx, fx, fy, fw, fh, 14);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(10,16,34,0.85)';
  ctx.lineWidth = 3;
  slideRoundRect(ctx, fx - 7, fy - 7, fw + 14, fh + 14, 18);
  ctx.stroke();
  // Country or city name under the flag.
  ctx.font = '700 94px "Trebuchet MS", "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(4,8,22,0.75)';
  ctx.strokeText(name, W / 2 + 3, 512 + 4);
  ctx.fillStyle = '#fff4da';
  ctx.fillText(name, W / 2, 512);
  ctx.fillStyle = kind === 'middlePole' ? '#bfe2ff' : '#ffd166';
  ctx.fillRect(W / 2 - 90, 570, 180, 6);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildFinale(scene, renderer, timeline) {
  const root = new THREE.Group();
  scene.add(root);
  const nightSky = { top: 0x030818, horizon: 0x0e1c40, sun: 0x9cb6ff, sunDir: [-0.42, 0.55, -0.72], stars: 1.05 };
  const daySky = { top: 0x1f3f86, horizon: 0xffa85c, sun: 0xffd9a0, sunDir: [0.04, 0.08, -1], stars: 0.1 };
  scene.background = new THREE.Color(0x050a1c);
  applySceneEnvironment(scene, renderer, nightSky, { color: 0x0b1430, near: 170, far: 1100, strength: 0.55 }, { ground: 0x1e2a4a, intensity: 0.62 });
  const sky = createSky(nightSky);
  root.add(sky.mesh, sky.sunSprite);
  root.add(new THREE.HemisphereLight(0x9fb6e8, 0x20243a, 0.9));
  const keyLight = new THREE.DirectionalLight(0xcfe0ff, 1.15);
  keyLight.position.set(-70, 120, 80);
  root.add(keyLight, keyLight.target);
  const starLight = new THREE.PointLight(0xffe2a0, 0, 640, 1.35);
  starLight.position.set(0, 84, -70);
  root.add(starLight);
  scene.userData.sunLight = null;
  scene.userData.sunDir = new THREE.Vector3(...nightSky.sunDir).normalize();
  scene.userData.lightDir = scene.userData.sunDir.clone();
  scene.userData.shadowExtent = 120;
  const skyU = sky.material.uniforms;
  sky.sunSprite.material = sky.sunSprite.material.clone();
  sky.sunSprite.material.userData = {};
  sky.sunSprite.material.opacity = 0.2;
  const nightSunDir = new THREE.Vector3(...nightSky.sunDir).normalize();
  const daySunDir = new THREE.Vector3(...daySky.sunDir).normalize();
  const curSunDir = new THREE.Vector3();
  const colTopN = new THREE.Color(nightSky.top), colTopD = new THREE.Color(daySky.top);
  const colHorN = new THREE.Color(nightSky.horizon), colHorD = new THREE.Color(daySky.horizon);
  const colSunN = new THREE.Color(nightSky.sun), colSunD = new THREE.Color(daySky.sun);
  const fogN = new THREE.Color(0x0b1430), fogD = new THREE.Color(0x5c4e74);
  const groundN = new THREE.Color(0x141d38), groundD = new THREE.Color(0x9fb7dd);

  // Snowy dark ground below the three horizon cities.
  const groundMat = new THREE.MeshStandardMaterial({ color: groundN.clone(), roughness: 0.95, metalness: 0 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3200, 2000), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -3.5, -520);
  ground.userData.noCastShadow = true;
  root.add(ground);

  // Small Middle Pole flag texture for the three city flagpoles.
  const middlePoleSmallTex = (() => {
    const c = document.createElement('canvas');
    c.width = 300; c.height = 200;
    drawFlagCanvas(c, 'middlePole');
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const skylineSnowMat = lambert(0xc9d8f2, { roughness: 0.9 });
  const poleMat = lambert(0xcfd8ea, { roughness: 0.4, metalness: 0.4 });
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1b2542, roughness: 0.85, metalness: 0.05, flatShading: true });
  const windowDim = new THREE.Color(0x0b1228);
  const windowWarm = [new THREE.Color(0xffd58a), new THREE.Color(0xffb85c), new THREE.Color(0xffe2a2)];

  function buildSkyline(kind, x) {
    const g = new THREE.Group();
    g.position.set(x, -3.5, -150);
    const warmMat = new THREE.MeshBasicMaterial({ color: windowDim.clone(), toneMapped: false });
    const blds = kind === 'baghdad'
      ? [[-24, 10, 16, 8], [-13, 12, 22, 9], [-2, 12, 15, 9], [9, 10, 26, 8], [21, 12, 18, 9]]
      : kind === 'fallujah'
        ? [[-25, 11, 14, 8], [-13, 12, 19, 9], [0, 13, 13, 9], [11, 11, 22, 8], [23, 10, 16, 9]]
        : [[-24, 10, 24, 9], [-12, 11, 32, 9], [-1, 11, 40, 9], [10, 10, 28, 9], [21, 11, 36, 9]];
    for (const [dx, w, h, d] of blds) {
      addBox(g, w, h, d, bodyMat, dx, h / 2, 0);
      addBox(g, w + 0.8, 0.7, d + 0.8, skylineSnowMat, dx, h + 0.35, 0);
      const cols = 3;
      const rows = Math.max(1, Math.floor((h - 5) / 4));
      for (let r = 0; r < rows; r++) {
        for (let cI = 0; cI < cols; cI++) {
          const wx = dx - w / 2 + (cI + 0.5) * (w / cols);
          const wy = 3.2 + r * 4;
          addBox(g, (w / cols) * 0.45, 1.7, 0.12, warmMat, wx, wy, d / 2 + 0.09);
        }
      }
    }
    let poleX = 9, topY = 26;
    if (kind === 'baghdad') {
      addCylinder(g, 6.2, 6.6, 9, 14, bodyMat, -2, 4.5, 0);
      addSphere(g, 6.4, bodyMat, -2, 9, 0, 1, 0.8, 1, 14);
      addBox(g, 1.7, 31, 1.7, bodyMat, 16, 15.5, -1);
      addSphere(g, 1.6, bodyMat, 16, 31.6, -1, 1, 1.3, 1, 8);
      poleX = 9; topY = 26;
    } else if (kind === 'fallujah') {
      addBox(g, 48, 1.6, 4.2, bodyMat, 0, 5.9, 7);
      for (const px of [-20, 20]) addBox(g, 3.4, 5.2, 3.8, bodyMat, px, 2.6, 7);
      for (const ax of [-13, 0, 13]) {
        const arch = new THREE.Mesh(new THREE.TorusGeometry(6.2, 0.8, 5, 16, Math.PI), bodyMat);
        arch.position.set(ax, 0, 7);
        g.add(arch);
      }
      poleX = 11; topY = 22;
    } else {
      addCylinder(g, 0.14, 0.2, 10, 5, poleMat, -1, 45, 0);
      poleX = -1; topY = 40;
    }
    const poleH = 20;
    addCylinder(g, 0.16, 0.24, poleH, 6, poleMat, poleX, topY + poleH / 2, 0.2);
    const flagMat = new THREE.MeshBasicMaterial({ map: middlePoleSmallTex, transparent: true, toneMapped: false, side: THREE.DoubleSide });
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(10, 6.6), flagMat);
    flag.position.set(poleX + 5.2, topY + poleH - 3.8, 0.28);
    flag.visible = false;
    g.add(flag);
    const halo = glowSprite('#ffd88a', 110, 'finale-skyline');
    halo.material = halo.material.clone();
    halo.material.userData = {};
    halo.material.opacity = 0;
    halo.position.set(0, 12, -6);
    g.add(halo);
    root.add(g);
    return { group: g, warmMat, flag, halo, x, lit: 0 };
  }
  const skylines = [
    buildSkyline('baghdad', FINALE_SKYLINE_X[0]),
    buildSkyline('fallujah', FINALE_SKYLINE_X[1]),
    buildSkyline('telAviv', FINALE_SKYLINE_X[2]),
  ];

  // Three big flag cards in the sky: Baghdad, Fallujah, Tel Aviv.
  const cardDefs = [
    { kind: 'iraq', name: 'Baghdad' },
    { kind: 'iraq', name: 'Fallujah' },
    { kind: 'israel', name: 'Tel Aviv' },
  ];
  const flagCards = cardDefs.map((def, i) => {
    const mat = new THREE.MeshBasicMaterial({ map: finaleFlagCard(def.kind, def.name), transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(FINALE_FLAG_W, FINALE_FLAG_W * FINALE_FLAG_ASPECT), mat);
    mesh.position.set(FINALE_FLAG_X[i], FINALE_FLAG_Y, FINALE_FLAG_Z);
    mesh.renderOrder = 6;
    mesh.visible = false;
    root.add(mesh);
    return { mesh, mat, baseX: FINALE_FLAG_X[i], show: 0 };
  });
  const middleMat = new THREE.MeshBasicMaterial({ map: finaleFlagCard('middlePole', 'Middle Pole'), transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, opacity: 0 });
  const middleCard = new THREE.Mesh(new THREE.PlaneGeometry(FINALE_FLAG_W, FINALE_FLAG_W * FINALE_FLAG_ASPECT), middleMat);
  middleCard.position.set(0, FINALE_FLAG_Y, FINALE_FLAG_Z + 1.4);
  middleCard.renderOrder = 8;
  middleCard.visible = false;
  root.add(middleCard);
  const middleHalo = glowSprite('#ffe7b0', 52, 'finale-flag-halo');
  middleHalo.material = middleHalo.material.clone();
  middleHalo.material.userData = {};
  middleHalo.material.opacity = 0;
  middleHalo.position.set(0, FINALE_FLAG_Y, FINALE_FLAG_Z - 1);
  middleHalo.visible = false;
  root.add(middleHalo);

  // The Bah Humbug cloud that gathers over the flag and then breaks apart.
  const cloud = new THREE.Group();
  cloud.position.copy(FINALE_CLOUD);
  cloud.visible = false;
  root.add(cloud);
  const cloudMatA = new THREE.MeshStandardMaterial({ color: 0x241a40, roughness: 0.95, metalness: 0, flatShading: true });
  const cloudMatB = new THREE.MeshStandardMaterial({ color: 0x3d2c66, roughness: 0.95, metalness: 0, flatShading: true });
  const cloudBlobs = [];
  const blobDefs = [
    [0, 0, 0, 9], [-10, 2, 1, 7], [10, 1, 0, 7.5], [-18, -2, 2, 5.5], [18, -2, 1, 6],
    [-6, 6, -1, 6], [7, 6, 0, 6], [-3, -6, 2, 6.5], [12, -5, 2, 5], [-14, -4, 3, 4.5],
    [22, 3, -1, 4], [-23, 3, 0, 4.2], [0, 9, -2, 4.5], [4, -8, 1, 4],
  ];
  blobDefs.forEach(([bx, by, bz, r], i) => {
    const mesh = addSphere(cloud, r, i % 2 ? cloudMatA : cloudMatB, bx, by, bz, 1.15, 0.82, 0.9, 9);
    cloudBlobs.push({ mesh, bx, by, bz, ph: i * 1.7 });
  });
  const cloudGlows = [];
  for (const [gx, gy, gs] of [[0, 2, 78], [-16, -2, 55], [16, 3, 55], [0, -10, 50]]) {
    const spr = glowSprite('#3d2a7a', gs, 'finale-cloud');
    spr.material = spr.material.clone();
    spr.material.userData = {};
    spr.material.opacity = 0;
    spr.position.set(gx, gy, 6);
    cloud.add(spr);
    cloudGlows.push(spr);
  }

  // The Christmas star that replaces the cloud.
  const starGroup = new THREE.Group();
  starGroup.position.copy(FINALE_STAR);
  starGroup.visible = false;
  root.add(starGroup);
  function makeStarGeo() {
    const shape = new THREE.Shape();
    const N = 16;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + Math.PI / 2;
      const r = i % 4 === 0 ? 10.5 : (i % 4 === 2 ? 6.4 : 2.9);
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    shape.closePath();
    return new THREE.ShapeGeometry(shape);
  }
  const starMat = new THREE.MeshBasicMaterial({ color: 0xfff3cf, toneMapped: false, side: THREE.DoubleSide, transparent: true, opacity: 0 });
  const starMesh = new THREE.Mesh(makeStarGeo(), starMat);
  starMesh.scale.setScalar(0.001);
  starGroup.add(starMesh);
  const starCoreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, opacity: 0 });
  const starCore = new THREE.Mesh(makeStarGeo(), starCoreMat);
  starCore.position.z = 0.08;
  starCore.scale.setScalar(0.001);
  starGroup.add(starCore);
  const starGlowSizes = [30, 80, 125];
  const starGlows = [];
  [['#fff6d8', 'core'], ['#ffd98a', 'gold'], ['#9fd0ff', 'aura']].forEach(([col, key], i) => {
    const spr = glowSprite(col, starGlowSizes[i], 'finale-star-' + key);
    spr.material = spr.material.clone();
    spr.material.userData = {};
    spr.material.opacity = 0;
    starGroup.add(spr);
    starGlows.push(spr);
  });

  // Soft light pillar rising from the star.
  const beamCanvas = document.createElement('canvas');
  beamCanvas.width = 16; beamCanvas.height = 256;
  const bctx = beamCanvas.getContext('2d');
  const bgrad = bctx.createLinearGradient(0, 256, 0, 0);
  bgrad.addColorStop(0, 'rgba(255,244,214,0.75)');
  bgrad.addColorStop(0.35, 'rgba(255,233,178,0.26)');
  bgrad.addColorStop(1, 'rgba(255,233,178,0)');
  bctx.fillStyle = bgrad;
  bctx.fillRect(0, 0, 16, 256);
  const beamTex = new THREE.CanvasTexture(beamCanvas);
  beamTex.colorSpace = THREE.SRGBColorSpace;
  const beamMats = [];
  const beamGroup = new THREE.Group();
  beamGroup.position.set(FINALE_STAR.x, FINALE_STAR.y + 120, FINALE_STAR.z);
  for (const ry of [0, Math.PI / 2]) {
    const bm = new THREE.MeshBasicMaterial({ map: beamTex, color: 0xfff0c0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(24, 260), bm);
    plane.rotation.y = ry;
    plane.renderOrder = 5;
    beamGroup.add(plane);
    beamMats.push(bm);
  }
  beamGroup.visible = false;
  root.add(beamGroup);

  // Bifrost rainbow ribbons spiralling up around the beam for the climb home.
  const ribbonPivot = new THREE.Group();
  ribbonPivot.position.set(FINALE_STAR.x, FINALE_STAR.y + 2, FINALE_STAR.z);
  ribbonPivot.rotation.x = Math.PI / 2;
  ribbonPivot.visible = false;
  root.add(ribbonPivot);
  const ribbonInner = new THREE.Group();
  ribbonInner.position.z = -70;
  ribbonPivot.add(ribbonInner);
  const ribbonMats = [];
  const rainbow = [0xff3b30, 0xff9f1c, 0xffe14d, 0x3ddc84, 0x34c3ff, 0x4d7cff, 0xb06bff, 0xff7ad9];
  rainbow.forEach((c, i) => {
    const geo = helixRibbonGeometry(15 + (i % 2) * 2, 2.6, 1.35, 190, c, (i / rainbow.length) * Math.PI * 2, i % 2 ? 1 : -1);
    const mat = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 5;
    ribbonInner.add(mesh);
    ribbonMats.push(mat);
  });

  // Santa's sleigh and full team.
  const rig = createPlayerRig();
  rig.group.rotation.order = 'YXZ';
  rig.setView('reins');
  rig.setRudolphLight(true, true);
  root.add(rig.group);
  const allAlive = Object.fromEntries(REINDEER.map((r) => [r.id, true]));
  const hoverPos = new THREE.Vector3(-24, 25, 25);

  // Snow over the three cities once the star's light reaches them.
  const snow = createSnowfall({ count: 700, radius: 95, height: 110, size: 1.55, opacity: 0.9, seed: 31, baseY: 0 });
  snow.points.position.set(0, 0, -150);
  root.add(snow.points);

  const ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const easeOut = (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);
  const easeOutBack = (k) => { k = clamp(k, 0, 1); const c1 = 1.4, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };

  function tick(t, dt, camera) {
    const homeKEarly = ease(clamp((t - timeline.homeAt) / timeline.homeDur, 0, 1));
    curSunDir.copy(nightSunDir).lerp(daySunDir, homeKEarly).normalize();
    if (camera) {
      sky.mesh.position.set(camera.position.x, 0, camera.position.z);
      sky.sunSprite.position.copy(camera.position).setY(0).addScaledVector(curSunDir, 1900);
    }

    // Three flags appear, fade to black, slide together, and merge.
    const fadeK = ease(clamp((t - timeline.fadeBlackAt) / timeline.fadeBlackDur, 0, 1));
    const mergeK = ease(clamp((t - timeline.mergeAt) / timeline.mergeDur, 0, 1));
    const revealK = clamp((t - timeline.revealAt) / 0.55, 0, 1);
    const poleFade = 1 - ease(clamp((t - (timeline.cloudAt + 0.05)) / 0.7, 0, 1));
    for (let i = 0; i < flagCards.length; i++) {
      const card = flagCards[i];
      const showK = easeOut(clamp((t - timeline.flagRevealAt[i]) / 0.45, 0, 1));
      card.show = showK;
      if (showK <= 0.001 || t >= timeline.revealAt + 0.36) {
        card.mesh.visible = false;
        continue;
      }
      card.mesh.visible = true;
      let x = card.baseX;
      let y = FINALE_FLAG_Y + (1 - showK) * 3;
      let z = FINALE_FLAG_Z;
      let sc = lerp(0.78, 1, showK);
      let op = clamp(showK * 1.6, 0, 1);
      if (i !== 1) {
        x = lerp(card.baseX, 0, mergeK);
        y += Math.sin(mergeK * Math.PI) * 1.2;
        z = lerp(FINALE_FLAG_Z, FINALE_FLAG_Z - 1.4, mergeK);
        sc = lerp(sc, 0.86, mergeK);
        if (mergeK > 0.7) op *= 1 - clamp((mergeK - 0.7) / 0.3, 0, 1);
      } else {
        if (mergeK > 0.75) sc *= 1 + 0.05 * ease(clamp((mergeK - 0.75) / 0.25, 0, 1));
        z = lerp(FINALE_FLAG_Z, FINALE_FLAG_Z + 0.8, mergeK);
      }
      if (t >= timeline.revealAt) op *= 1 - clamp((t - timeline.revealAt) / 0.3, 0, 1);
      card.mat.opacity = op;
      card.mat.color.setScalar(1 - 0.997 * fadeK);
      card.mesh.position.set(x, y, z);
      card.mesh.scale.setScalar(sc);
    }

    // The merged flag becomes the blue Middle Pole flag with a white snowflake.
    const middleVisible = t >= timeline.revealAt && poleFade > 0.001;
    middleCard.visible = middleVisible;
    middleHalo.visible = middleVisible;
    if (middleVisible) {
      const pop = easeOutBack(revealK);
      middleMat.opacity = clamp(revealK * 2.2, 0, 1) * poleFade;
      middleCard.scale.setScalar(lerp(0.72, 1, pop));
      middleCard.position.y = FINALE_FLAG_Y + (1 - easeOut(revealK)) * 1.5;
      middleHalo.material.opacity = 0.38 * clamp(revealK * 2, 0, 1) * poleFade * (0.85 + 0.15 * Math.sin(t * 3.1));
      middleHalo.scale.setScalar(52 + 10 * Math.sin(revealK * Math.PI));
    } else {
      middleHalo.material.opacity = 0;
    }

    // Bah Humbug cloud gathers over the flag then breaks.
    const cloudVis = t >= timeline.cloudAt && t < timeline.burstAt;
    cloud.visible = cloudVis;
    if (cloudVis) {
      const k = ease(clamp((t - timeline.cloudAt) / timeline.cloudDur, 0, 1));
      cloud.scale.setScalar(0.15 + 0.85 * k);
      cloud.position.set(FINALE_CLOUD.x, FINALE_CLOUD.y + Math.sin(t * 1.1) * 1.2, FINALE_CLOUD.z);
      cloud.rotation.y = Math.sin(t * 0.5) * 0.25;
      cloud.rotation.z = t * 0.12;
      for (const b of cloudBlobs) {
        b.mesh.position.set(b.bx + Math.sin(t * 1.3 + b.ph) * 1.6, b.by + Math.cos(t * 1.7 + b.ph) * 1.1, b.bz);
      }
      for (const g of cloudGlows) g.material.opacity = 0.2 * k * (0.8 + 0.2 * Math.sin(t * 5 + g.position.x));
    }

    // The Christmas star.
    const su = t - timeline.burstAt;
    const starOn = su >= 0;
    const homeK = ease(clamp((t - timeline.homeAt) / timeline.homeDur, 0, 1));
    starGroup.visible = starOn;
    starLight.intensity = 0;
    if (starOn) {
      const burstK = clamp(su / 0.55, 0, 1);
      const popS = 0.1 + 0.9 * easeOutBack(burstK);
      starMesh.scale.setScalar(popS);
      starMesh.rotation.z = t * 0.06;
      starCore.scale.setScalar(0.55 * popS);
      starCore.rotation.z = -t * 0.09;
      const flareT = clamp((t - (timeline.homeAt + timeline.homeDur * 0.72)) / (timeline.homeDur * 0.28), 0, 1);
      const flare = 1 + 0.55 * flareT * flareT;
      const starVis = burstK * (0.9 + 0.1 * Math.sin(t * 2.6));
      starMat.opacity = burstK;
      starCoreMat.opacity = burstK;
      starGlows.forEach((g, i) => {
        g.material.opacity = starVis * (i === 0 ? 0.85 : i === 1 ? 0.4 : 0.22) * flare;
        g.scale.setScalar(starGlowSizes[i] * (0.75 + 0.25 * burstK) * flare);
      });
      starLight.intensity = 950 * burstK * (0.75 + 0.5 * homeK);
    }

    beamGroup.visible = starOn;
    if (starOn) {
      const bk = clamp(su / 0.55, 0, 1) * (0.55 + 0.45 * homeK);
      for (const bm of beamMats) bm.opacity = 0.34 * bk;
    }

    const ribK = clamp((t - timeline.homeAt) / 0.9, 0, 1);
    ribbonPivot.visible = ribK > 0.001;
    for (const rm of ribbonMats) rm.opacity = 0.62 * ease(ribK);
    ribbonInner.rotation.z = t * 0.65;

    // Sky turns from night to dawn during the climb.
    const dawnK = homeK;
    skyU.uTop.value.copy(colTopN).lerp(colTopD, dawnK);
    skyU.uHorizon.value.copy(colHorN).lerp(colHorD, dawnK);
    skyU.uSun.value.copy(colSunN).lerp(colSunD, dawnK);
    skyU.uSunDir.value.copy(curSunDir);
    skyU.uStars.value = lerp(nightSky.stars, daySky.stars, dawnK);
    scene.background.copy(colHorN).lerp(colHorD, dawnK * 0.5);
    groundMat.color.copy(groundN).lerp(groundD, dawnK * 0.75);
    sky.sunSprite.material.opacity = 0.2 + 0.7 * dawnK;
    sky.sunSprite.material.color.setScalar(0.7 + 0.7 * dawnK);
    sky.sunSprite.scale.setScalar(300 + 300 * dawnK);
    const atmo = scene.userData.atmosphere;
    if (atmo) {
      atmo.color.copy(fogN).lerp(fogD, dawnK);
      atmo.strength = lerp(0.55, 0.4, dawnK);
    }

    // Each skyline wakes when the star's light reaches it and raises its flag.
    skylines.forEach((s, i) => {
      const at = timeline.skylineAt + i * timeline.skylineStagger;
      const k = ease(clamp((t - at) / timeline.skylineDur, 0, 1));
      s.lit = k;
      s.warmMat.color.copy(windowDim).lerp(windowWarm[i], k);
      if (k > 0) s.warmMat.color.multiplyScalar(0.94 + 0.06 * Math.sin(t * 2.2 + i * 1.9));
      s.halo.material.opacity = 0.42 * k;
      s.flag.visible = k > 0.01;
      if (s.flag.visible) {
        const fk = clamp((t - at - 0.12) / 0.5, 0, 1);
        const pop = Math.max(0.001, easeOutBack(fk));
        s.flag.scale.set(pop, pop, 1);
      }
    });
    const snowK = ease(clamp((t - timeline.skylineAt) / (timeline.skylineStagger * 2 + timeline.skylineDur + 0.2), 0, 1));
    snow.update(dt, t, Math.floor(snow.count * snowK));

    // Sleigh hover, climb into the cloud, reappear below the star, climb home.
    let rx = hoverPos.x + Math.sin(t * 0.42) * 1.3;
    let ry = hoverPos.y + Math.sin(t * 0.9) * 0.9;
    let rz = hoverPos.z + Math.sin(t * 0.31 + 1) * 1.2;
    let pitch = 0.05 + Math.sin(t * 1.1) * 0.025;
    let yaw = -0.27;
    let bank = Math.sin(t * 0.6) * 0.06;
    let rscale = 1;
    let rspeed = 0.3;
    let rvis = true;
    if (t >= timeline.cloudAt && t < timeline.burstAt) {
      const u = ease(clamp((t - timeline.cloudAt) / (timeline.burstAt - timeline.cloudAt), 0, 1));
      rx = lerp(rx, FINALE_CLOUD_TOP.x, u);
      ry = lerp(ry, FINALE_CLOUD_TOP.y, u) + Math.sin(u * Math.PI) * 5;
      rz = lerp(rz, FINALE_CLOUD_TOP.z, u);
      rscale = lerp(1, 0.4, u);
      pitch = lerp(0.06, 0.7, u);
      yaw = lerp(-0.27, 0, u);
      bank = Math.sin(u * Math.PI) * 0.14;
      rspeed = 0.95;
      if (u > 0.97) rvis = false;
    } else if (t >= timeline.burstAt && t < timeline.homeAt) {
      const a = t - timeline.burstAt;
      rvis = a >= 0.22;
      rx = 0;
      ry = 68 + Math.sin(t * 1.4) * 1.1;
      rz = -60;
      rscale = 0.5;
      pitch = 0.06;
      yaw = 0;
      bank = Math.sin(t * 0.9) * 0.08;
      rspeed = 0.5;
    } else if (t >= timeline.homeAt) {
      const u = clamp((t - timeline.homeAt) / (timeline.homeDur * 0.78), 0, 1);
      const e = ease(u);
      rx = 0;
      ry = lerp(68, FINALE_STAR.y + 0.5, e);
      rz = lerp(-60, FINALE_STAR.z + 2, e);
      rscale = lerp(0.5, 0.045, e);
      pitch = lerp(0.06, 0.5, e);
      yaw = 0;
      bank = Math.sin(e * Math.PI) * 0.1;
      rspeed = 0.95;
      if (u >= 0.985) rvis = false;
    }
    rig.group.visible = rvis;
    if (rvis) {
      rig.group.position.set(rx, ry, rz);
      rig.group.rotation.set(pitch, yaw, bank, 'YXZ');
      rig.group.scale.setScalar(rscale);
      rig.animate(t, rspeed, allAlive, {});
      rig.setRudolphLight(true, true);
    }
  }

  function getState() {
    return {
      flags: flagCards.map((c) => ({ visible: c.mesh.visible, x: c.mesh.position.x, y: c.mesh.position.y, opacity: c.mat.opacity, gray: c.mat.color.r })),
      middlePole: { visible: middleCard.visible, opacity: middleMat.opacity, scale: middleCard.scale.x },
      cloud: cloud.visible,
      star: starGroup.visible,
      beam: beamGroup.visible,
      ribbons: ribbonPivot.visible,
      skylines: skylines.map((s) => ({ lit: s.lit, flag: s.flag.visible })),
      rig: { visible: rig.group.visible, x: rig.group.position.x, y: rig.group.position.y, z: rig.group.position.z, scale: rig.group.scale.x },
    };
  }

  return { root, rig, tick, getState };
}

// ---------------------------------------------------------------------------
// City layouts
// ---------------------------------------------------------------------------

export const CITY_LAYOUTS = {
  baghdad: {
    flag: 'iraq', seed: 1207, radius: 880, arrival: { x: 0, y: 158, z: 720 },
    sky: { top: 0x040a1d, horizon: 0x162a52, sun: 0xd2e2ff, sunDir: [-0.42, 0.55, -0.72], stars: 1.0 },
    fog: { color: 0x0d1730, near: 110, far: 1150, strength: 0.58 },
    ground: 0x4d5568, road: 0x24272e, palette: [0x6a6672, 0x5e6274, 0x746c78, 0x676a7c, 0x585c6e, 0x62647a],
    hemi: [0x6f86c8, 0x1c2238, 1.9], sunLight: [0xbcd0ff, 1.55], sunPos: [-180, 220, -260],
    river: {
      points: [[-940, -260], [-560, -190], [-200, -104], [0, -118], [120, -150], [360, -96], [450, -80], [900, -160]],
      width: 46,
    },
    bridges: [
      { x: 0, z: -116, w: 16, d: 94, top: 9 },
      { x: 360, z: -96, w: 16, d: 98, top: 9 },
    ],
    landmarks: [
      { type: 'tower', x: -230, z: 250, w: 22, d: 22, h: 90, color: 0x2a6f78, shape: 'box' },
      { type: 'plaza', x: 70, z: 10, r: 38, flag: 'iraq' },
      { type: 'plaza', x: -660, z: 430, r: 22, flag: 'iraq', small: true },
    ],
    houseSites: [
      { x: -500, z: 390, rot: 1 }, { x: -260, z: 500, rot: 0 }, { x: 250, z: 450, rot: 3 }, { x: 520, z: 300, rot: 2 },
      { x: 560, z: -320, rot: 0 }, { x: 260, z: -500, rot: 1 }, { x: -300, z: -520, rot: 3 }, { x: -560, z: -280, rot: 2 },
      { x: -680, z: 150, rot: 0 }, { x: -100, z: 620, rot: 2 }, { x: 480, z: 540, rot: 1 }, { x: 700, z: 70, rot: 3 },
      { x: 520, z: -560, rot: 0 }, { x: -40, z: -620, rot: 1 },
    ],
    groundSlots: [
      { type: 'rpg', x: -320, z: 260, rot: 0.7 },
      { type: 'rpg', x: 240, z: 580, rot: 2.6 },
      { type: 'rpg', x: 480, z: -180, rot: -1.2 },
      { type: 'rpg', x: 110, z: -350, rot: 3.0 },
      { type: 'mortar', x: -620, z: 30, rot: 0.4 },
      { type: 'mortar', x: 420, z: -430, rot: 1.8 },
      { type: 'rpg', x: -590, z: -440, rot: 0.9 },
      { type: 'mortar', x: 640, z: 170, rot: -0.8 },
      { type: 'rpg', x: 680, z: 450, rot: 1.2 },
      { type: 'rpg', x: -140, z: -340, rot: 2.0 },
      { type: 'rpg', x: 350, z: -680, rot: 0.4 },
      { type: 'mortar', x: -360, z: 90, rot: 0.6 },
      { type: 'mortar', x: 420, z: 120, rot: 1.6 },
      { type: 'mortar', x: -760, z: 180, rot: 0.2 },
    ],
  },
  fallujah: {
    flag: 'iraq', seed: 2203, radius: 880, arrival: { x: 0, y: 158, z: 700 },
    sky: { top: 0x050b1c, horizon: 0x182c52, sun: 0xd6e3ff, sunDir: [-0.45, 0.5, -0.74], stars: 1.1 },
    fog: { color: 0x0c162e, near: 100, far: 1100, strength: 0.6 },
    ground: 0x50566a, road: 0x25272c, palette: [0x686672, 0x5c6072, 0x706a7a, 0x656878, 0x565a6c, 0x606276],
    hemi: [0x6e86c6, 0x1e2438, 1.9], sunLight: [0xc0d2ff, 1.5], sunPos: [-200, 190, -250],
    river: {
      points: [[780, -950], [640, -470], [690, -190], [706, 20], [660, 300], [610, 470], [650, 720], [700, 950]],
      width: 44,
    },
    bridges: [
      { x: 696, z: 0, w: 112, d: 16, top: 9 },
    ],
    landmarks: [
      { type: 'plaza', x: 0, z: 0, r: 36, flag: 'iraq' },
      { type: 'waterTower', x: -560, z: 320 },
      { type: 'grove', x: -360, z: -260, r: 76, palms: 22 },
      { type: 'plaza', x: 430, z: -210, r: 20, flag: 'iraq', small: true },
    ],
    houseSites: [
      { x: -440, z: 270, rot: 1 }, { x: -250, z: 450, rot: 0 }, { x: 200, z: 390, rot: 3 }, { x: 360, z: 200, rot: 2 },
      { x: 330, z: -290, rot: 0 }, { x: 150, z: -540, rot: 1 }, { x: -270, z: -500, rot: 3 }, { x: -570, z: -130, rot: 2 },
      { x: -680, z: 220, rot: 0 }, { x: -40, z: 620, rot: 2 }, { x: 480, z: 540, rot: 1 }, { x: 620, z: 20, rot: 3 },
      { x: 560, z: -520, rot: 0 }, { x: -60, z: -660, rot: 1 },
    ],
    groundSlots: [
      { type: 'rpg', x: -590, z: -380, rot: 0.8 },
      { type: 'rpg', x: -130, z: 150, rot: 2.3 },
      { type: 'rpg', x: 310, z: 470, rot: 1.0 },
      { type: 'rpg', x: 450, z: -440, rot: -1.0 },
      { type: 'mortar', x: -600, z: 100, rot: 0.2 },
      { type: 'mortar', x: 90, z: -360, rot: 1.7 },
      { type: 'aa', x: 230, z: 220, rot: 0.1, ax: 0.5, az: 0.86 },
      { type: 'aa', x: -370, z: -620, rot: -0.4, ax: 0.9, az: 0.3 },
      { type: 'missile', x: -80, z: 320, rot: 0.5 },
      { type: 'missile', x: 430, z: 90, rot: 2.4 },
      { type: 'aa', x: 300, z: -160, rot: -0.2, ax: 0.7, az: 0.7 },
      { type: 'missile', x: -640, z: -540, rot: 0.9 },
      { type: 'rpg', x: -420, z: 120, rot: 0.4 },
      { type: 'rpg', x: 100, z: 540, rot: 1.4 },
      { type: 'rpg', x: 520, z: -560, rot: 2.2 },
      { type: 'mortar', x: -620, z: -230, rot: 0.8 },
      { type: 'mortar', x: -20, z: -690, rot: 1.8 },
      { type: 'mortar', x: 620, z: 200, rot: 0.3 },
    ],
  },
  telAviv: {
    flag: 'israel', seed: 3301, radius: 835, arrival: { x: 0, y: 160, z: 655 },
    final: { x: 1790, z: 0, radius: 390 },
    sky: { top: 0x060d22, horizon: 0x1b3158, sun: 0xd8e6ff, sunDir: [-0.62, 0.48, -0.62], stars: 1.15 },
    fog: { color: 0x0d1934, near: 110, far: 1150, strength: 0.55 },
    ground: 0x5b6274, road: 0x262a31, palette: [0x70768a, 0x676d80, 0x7a7f92, 0x606779, 0x6d7386, 0x757a8c],
    hemi: [0x7088cc, 0x232a46, 1.85], sunLight: [0xc4d4ff, 1.55], sunPos: [-260, 150, -160],
    houseSites: [
      { x: -520, z: 300, rot: 1, final: false }, { x: -280, z: 480, rot: 0, final: false }, { x: 120, z: 420, rot: 3, final: false },
      { x: 420, z: 280, rot: 2, final: false }, { x: -380, z: -260, rot: 0, final: false }, { x: 220, z: -420, rot: 1, final: false },
      { x: -680, z: 200, rot: 3, final: false }, { x: -60, z: 620, rot: 1, final: false }, { x: 480, z: 540, rot: 0, final: false },
      { x: 620, z: 20, rot: 2, final: false },
      { x: 1620, z: 170, rot: 2, final: true }, { x: 1650, z: -160, rot: 0, final: true }, { x: 1920, z: 180, rot: 1, final: true }, { x: 1960, z: -130, rot: 3, final: true },
      { x: 1720, z: 310, rot: 0, final: true }, { x: 1800, z: -320, rot: 2, final: true },
    ],
    landmarksMain: [
      { type: 'tower', x: 130, z: -160, w: 20, d: 20, h: 98, color: 0x2f6f8f, shape: 'round' },
      { type: 'plaza', x: -40, z: 70, r: 34, flag: 'israel' },
    ],
    landmarksFinal: [
      { type: 'plaza', x: 1810, z: 0, r: 24, flag: 'israel', small: true },
    ],
    groundSlots: [
      { type: 'battery', x: -430, z: 350, rot: 0.3 },
      { type: 'battery', x: 360, z: 370, rot: -0.4 },
      { type: 'battery', x: -420, z: -330, rot: 1.0 },
      { type: 'rpg', x: 60, z: 320, rot: 2.5 },
      { type: 'rpg', x: 480, z: -90, rot: 0.2 },
      { type: 'mortar', x: -80, z: -480, rot: 0.4 },
      { type: 'mortar', x: 560, z: 170, rot: 1.9 },
      { type: 'aa', x: -150, z: -130, rot: 0.0, ax: 0.8, az: 0.6 },
      { type: 'missile', x: 150, z: -300, rot: 0.6 },
      { type: 'rpg', x: 620, z: -330, rot: 1.0 },
      { type: 'mortar', x: -600, z: 40, rot: 0.2 },
      { type: 'aa', x: 1670, z: -260, rot: 0.3, ax: 0.7, az: 0.7 },
      { type: 'missile', x: 1850, z: 270, rot: 2.1 },
      { type: 'rpg', x: -660, z: -160, rot: 1.2 },
      { type: 'rpg', x: 140, z: 560, rot: 2.4 },
      { type: 'mortar', x: 300, z: -560, rot: 0.8 },
      { type: 'aa', x: -200, z: 560, rot: 0.5, ax: 0.6, az: 0.8 },
      { type: 'aa', x: 1480, z: 300, rot: 1.6, ax: 0.8, az: 0.6 },
      { type: 'missile', x: -260, z: -600, rot: 0.1 },
      { type: 'missile', x: 1720, z: -380, rot: 2.7 },
    ],
    tunnel: {
      controls: [[840, 0], [960, 0], [1070, -18], [1190, 14], [1310, 0], [1410, 0]],
      startX: 840,
    },
    sea: { x: -1280, width: 1000, beachX: -792, promenadeX: -712 },
  },
};

// ---------------------------------------------------------------------------
// City generation helpers
// ---------------------------------------------------------------------------

function scatterBuildings(opts) {
  const {
    center, radius, step, palette, rng, reserves, rectReserves, colliders, entries,
    skipRoads, westCut, minH = 9, maxH = 33, margin = 36,
  } = opts;
  const half = step / 2;
  for (let gx = center.x - radius; gx <= center.x + radius; gx += step) {
    for (let gz = center.z - radius; gz <= center.z + radius; gz += step) {
      const x = gx + (rng() - 0.5) * step * 0.34;
      const z = gz + (rng() - 0.5) * step * 0.34;
      const dc = Math.hypot(x - center.x, z - center.z);
      if (dc > radius - margin) continue;
      if (westCut !== undefined && x < westCut) continue;
      if (skipRoads && (Math.abs(x - center.x) < 17 || Math.abs(z - center.z) < 17)) continue;
      const w = 15 + rng() * 16;
      const d = 14 + rng() * 14;
      const halfDiag = Math.hypot(w, d) / 2;
      let blocked = false;
      for (const r of reserves) {
        const dx = x - r.x;
        const dz = z - r.z;
        const minD = r.r + halfDiag + 1.5;
        if (dx * dx + dz * dz < minD * minD) { blocked = true; break; }
      }
      if (blocked) continue;
      for (const rr of rectReserves) {
        if (x + w / 2 > rr.minX - 3 && x - w / 2 < rr.maxX + 3 && z + d / 2 > rr.minZ - 3 && z - d / 2 < rr.maxZ + 3) { blocked = true; break; }
      }
      if (blocked) continue;
      for (const e of entries) {
        const gapX = Math.abs(x - e.x) - (w + e.w) / 2;
        const gapZ = Math.abs(z - e.z) - (d + e.d) / 2;
        if (gapX < 2.5 && gapZ < 2.5) { blocked = true; break; }
      }
      if (blocked) continue;
      let h = minH + rng() * (maxH - minH);
      if (dc < 330) h += rng() * 8;
      h = Math.min(h, maxH + 6);
      const color = palette[Math.floor(rng() * palette.length)];
      entries.push({ x, z, w, d, h, color, rng: rng() });
      colliders.push({
        minX: x - w / 2 + 0.8, maxX: x + w / 2 - 0.8,
        minZ: z - d / 2 + 0.8, maxZ: z + d / 2 - 0.8,
        top: h, cx: x, cz: z, halfDiag,
      });
    }
  }
}

function createBuildingInstances(root, entries, rng) {
  const bodyMat = lambert(0xffffff, { kind: 'plaster', repeat: 2 });
  const bodies = new THREE.InstancedMesh(UNIT_BOX, bodyMat, entries.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const roofEntries = [];
  const windows = [];
  const darkWindow = new THREE.Color(0x1b2a3f);
  const warmWindows = [0xffd58a, 0xffe3ae, 0xffc36b, 0xfff0c7];
  const accentWindows = [0xff9a7a, 0x9fe3ff];
  const detailColors = [0xb6aca0, 0x8d8a82, 0xe4ded4, 0x8f7d68];

  entries.forEach((e, idx) => {
    dummy.position.set(e.x, e.h / 2, e.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(e.w, e.h, e.d);
    dummy.updateMatrix();
    bodies.setMatrixAt(idx, dummy.matrix);
    bodies.setColorAt(idx, color.setHex(e.color));

    // Rooftop details
    const roofCount = 1 + Math.floor(rng() * 2);
    for (let k = 0; k < roofCount; k++) {
      const rw = 2.4 + rng() * 3.0;
      const rd = 2.2 + rng() * 2.8;
      const rh = 1.2 + rng() * 2.2;
      roofEntries.push({
        x: e.x + (rng() - 0.5) * (e.w - rw - 3), z: e.z + (rng() - 0.5) * (e.d - rd - 3),
        y: e.h + rh / 2 - 0.12, w: rw, h: rh, d: rd, color: detailColors[Math.floor(rng() * detailColors.length)],
        ry: 0,
      });
    }

    // Windows on all four sides
    const floors = Math.max(1, Math.floor((e.h - 4) / 5.2));
    const rowGap = (e.h - 3.2) / floors;
    for (let f = 0; f < floors; f++) {
      const wy = 3.0 + f * rowGap;
      // front (+Z) and back (-Z)
      const colsZ = Math.max(1, Math.floor((e.w - 3.5) / 6.2));
      for (let c = 0; c < colsZ; c++) {
        const wx = -e.w / 2 + 3.1 + (c + (colsZ === 1 ? 0.0 : 0.0)) * ((e.w - 6.2) / Math.max(1, colsZ - 1 || 1));
        const x = colsZ === 1 ? e.x : e.x - e.w / 2 + 3.1 + c * ((e.w - 6.2) / (colsZ - 1));
        for (const s of [-1, 1]) {
          const lit = rng() < 0.62;
          windows.push({
            x, y: wy, z: e.z + s * (e.d / 2 + 0.16), w: 1.5, h: 2.0, d: 0.22,
            color: lit ? (rng() < 0.08 ? accentWindows[Math.floor(rng() * accentWindows.length)] : warmWindows[Math.floor(rng() * warmWindows.length)]) : darkWindow,
          });
        }
      }
      // left (-X) and right (+X)
      const colsX = Math.max(1, Math.floor((e.d - 3.5) / 6.2));
      for (let c = 0; c < colsX; c++) {
        const wz = colsX === 1 ? e.z : e.z - e.d / 2 + 3.1 + c * ((e.d - 6.2) / (colsX - 1));
        for (const s of [-1, 1]) {
          const lit = rng() < 0.62;
          windows.push({
            x: e.x + s * (e.w / 2 + 0.16), y: wy, z: wz, w: 0.22, h: 2.0, d: 1.5,
            color: lit ? (rng() < 0.08 ? accentWindows[Math.floor(rng() * accentWindows.length)] : warmWindows[Math.floor(rng() * warmWindows.length)]) : darkWindow,
          });
        }
      }
    }
  });
  bodies.instanceMatrix.needsUpdate = true;
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
  bodies.userData.ownMaterial = true;
  root.add(bodies);

  const roofMat = lambert(0xffffff, { kind: 'concrete', repeat: 2 });
  const roofs = new THREE.InstancedMesh(UNIT_BOX, roofMat, roofEntries.length);
  roofEntries.forEach((r, i) => {
    dummy.position.set(r.x, r.y, r.z);
    dummy.rotation.set(0, r.ry, 0);
    dummy.scale.set(r.w, r.h, r.d);
    dummy.updateMatrix();
    roofs.setMatrixAt(i, dummy.matrix);
    roofs.setColorAt(i, color.setHex(r.color));
  });
  roofs.instanceMatrix.needsUpdate = true;
  if (roofs.instanceColor) roofs.instanceColor.needsUpdate = true;
  roofs.userData.ownMaterial = true;
  root.add(roofs);

  const winMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  winMat.color.setScalar(2.0);
  const wins = new THREE.InstancedMesh(UNIT_BOX, winMat, windows.length);
  windows.forEach((w, i) => {
    dummy.position.set(w.x, w.y, w.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(w.w, w.h, w.d);
    dummy.updateMatrix();
    wins.setMatrixAt(i, dummy.matrix);
    wins.setColorAt(i, color.setHex(w.color));
  });
  wins.instanceMatrix.needsUpdate = true;
  if (wins.instanceColor) wins.instanceColor.needsUpdate = true;
  wins.userData.ownMaterial = true;
  root.add(wins);
}

function createPalms(root, palmSpots) {
  if (!palmSpots.length) return;
  const dummy = new THREE.Object3D();
  const q = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const trunkMat = lambert(0x8a5a34, { kind: 'wood' });
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.5, 7.2, 5);
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmSpots.length);
  const frondMats = [lambert(0x2f7d4a, { kind: 'foliage' }), lambert(0x3e9a5a, { kind: 'foliage' })];
  const frondGeo = new THREE.ConeGeometry(2.4, 5.6, 5);
  frondGeo.translate(0, -2.8, 0);
  const frondCount = palmSpots.length * 6;
  const frondsA = new THREE.InstancedMesh(frondGeo, frondMats[0], frondCount / 2);
  const frondsB = new THREE.InstancedMesh(frondGeo, frondMats[1], frondCount / 2);
  let ia = 0; let ib = 0;
  palmSpots.forEach((p, i) => {
    const s = p.s || 1;
    dummy.position.set(p.x, 3.6 * s, p.z);
    dummy.rotation.set(0, p.rot || 0, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + p.rot;
      const dir = new THREE.Vector3(Math.cos(a), -0.22 - (k % 2) * 0.12, Math.sin(a)).normalize();
      q.setFromUnitVectors(yAxis, dir);
      dummy.position.set(p.x + Math.cos(a) * 0.3, 7.1 * s, p.z + Math.sin(a) * 0.3);
      dummy.quaternion.copy(q);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      if (k % 2 === 0) frondsA.setMatrixAt(ia++, dummy.matrix);
      else frondsB.setMatrixAt(ib++, dummy.matrix);
    }
  });
  trunks.instanceMatrix.needsUpdate = true;
  frondsA.instanceMatrix.needsUpdate = true;
  frondsB.instanceMatrix.needsUpdate = true;
  root.add(trunks, frondsA, frondsB);
}

// ---------------------------------------------------------------------------
// Tunnel (Tel Aviv finale)
// ---------------------------------------------------------------------------

function widthAt(t) {
  return t < 0.75 ? lerp(16, 10, t / 0.75) : lerp(10, 6, (t - 0.75) / 0.25);
}

function heightAt(t) {
  return t < 0.75 ? lerp(26, 15, t / 0.75) : lerp(15, 11, (t - 0.75) / 0.25);
}

function buildTunnelData(controls) {
  const curve = new THREE.CatmullRomCurve3(controls.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'catmullrom', 0.5);
  const pts = curve.getSpacedPoints(140);
  const n = pts.length;
  const samples = [];
  let length = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(n - 1, i + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l; tz /= l;
    const t = i / (n - 1);
    if (i > 0) length += p.distanceTo(pts[i - 1]);
    samples.push({
      x: p.x, z: p.z, t, tx, tz, leftX: tz, leftZ: -tx,
      hw: widthAt(t), h: heightAt(t), s: length,
    });
  }
  return { samples, length };
}

function makeStrip(pointsA, pointsB, yA, yB, material) {
  const pos = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i < pointsA.length; i++) {
    pos.push(pointsA[i].x, yA(i), pointsA[i].z, pointsB[i].x, yB(i), pointsB[i].z);
    uv.push(0, i * 0.5, 1, i * 0.5);
    if (i < pointsA.length - 1) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.userData.ownGeometry = true;
  return mesh;
}

function buildTunnelVisual(root, data) {
  const S = data.samples;
  const n = S.length;
  const concrete = lambert(0x626b78, { side: THREE.DoubleSide, kind: 'concrete', repeat: [1, 1] });
  const ceilingMat = lambert(0x3f4652, { side: THREE.DoubleSide, kind: 'concrete', repeat: [1, 1] });
  const floorMat = lambert(0x343a45, { side: THREE.DoubleSide, kind: 'road', repeat: [1, 1] });

  const leftPts = S.map((s) => ({ x: s.x + s.leftX * s.hw, z: s.z + s.leftZ * s.hw }));
  const rightPts = S.map((s) => ({ x: s.x - s.leftX * s.hw, z: s.z - s.leftZ * s.hw }));
  // Walls
  root.add(makeStrip(leftPts, leftPts, () => 0.2, (i) => S[i].h, concrete));
  root.add(makeStrip(rightPts, rightPts, () => 0.2, (i) => S[i].h, concrete));
  // Ceiling and floor
  root.add(makeStrip(leftPts, rightPts, (i) => S[i].h, (i) => S[i].h, ceilingMat));
  const leftFloor = S.map((s) => ({ x: s.x + s.leftX * (s.hw + 1.0), z: s.z + s.leftZ * (s.hw + 1.0) }));
  const rightFloor = S.map((s) => ({ x: s.x - s.leftX * (s.hw + 1.0), z: s.z - s.leftZ * (s.hw + 1.0) }));
  root.add(makeStrip(leftFloor, rightFloor, () => 0.2, () => 0.2, floorMat));

  // Ribs / wall strip lights / ceiling lights / center guide lights
  const cyan = basic(0x7ff2d0, { toneMapped: false });
  const warmWhite = basic(0xfff0c0, { toneMapped: false });
  const green = basic(0x4dff9a, { toneMapped: false });
  for (let i = 4; i < n - 3; i += 3) {
    const s = S[i];
    const ry = Math.atan2(s.tx, s.tz);
    // wall light bars
    for (const side of [1, -1]) {
      const off = s.hw - 0.15;
      addBox(root, 0.22, 0.55, 2.2, cyan, s.x + s.leftX * off * side, s.h * 0.62, s.z + s.leftZ * off * side, ry);
    }
    // structural ribs at the top corners
    if (i % 6 === 1) {
      for (const side of [1, -1]) {
        const off = s.hw - 0.45;
        addBox(root, 0.8, 0.8, 0.7, lambert(0x505866, { side: THREE.DoubleSide }), s.x + s.leftX * off * side, s.h - 0.45, s.z + s.leftZ * off * side, ry);
      }
    }
  }
  for (let i = 6; i < n - 4; i += 7) {
    const s = S[i];
    const ry = Math.atan2(s.tx, s.tz);
    addBox(root, 3.4, 0.18, 1.0, warmWhite, s.x, s.h - 0.38, s.z, ry);
  }
  for (let i = 2; i < n - 1; i += 3) {
    const s = S[i];
    addSphere(root, 0.36 + (1 - s.t) * 0.18, green, s.x, 0.62, s.z, 1, 0.7, 1, 6);
  }

  // Entrance portal and gate
  const first = S[0];
  const gateGroup = new THREE.Group();
  gateGroup.position.set(first.x, 0, first.z);
  gateGroup.rotation.y = Math.atan2(first.tx, first.tz);
  const frameMat = lambert(0x767c86);
  for (const side of [-1, 1]) {
    addBox(gateGroup, 2.0, first.h + 4, 2.0, frameMat, side * (first.hw + 1.5), (first.h + 4) / 2, 0);
  }
  addBox(gateGroup, first.hw * 2 + 5, 2.0, 2.2, frameMat, 0, first.h + 4.2, 0);
  addBox(gateGroup, 12, 3.0, 2.4, lambert(0x9aa0a8), 0, first.h + 6.5, 0);
  // Closed gate panel
  const gatePanel = new THREE.Group();
  addBox(gatePanel, first.hw * 2 + 0.5, first.h + 0.5, 0.9, lambert(0x5b1a20), 0, (first.h + 0.5) / 2, 0.4);
  for (let k = 0; k < 5; k++) {
    addBox(gatePanel, 5.5, 0.8, 1.0, lambert(0xe8ddc8), -first.hw + 4 + k * 6.0, first.h * 0.5, 0.92, 0, 0, 0.62);
  }
  addBox(gatePanel, first.hw * 2 + 0.5, 0.9, 1.05, lambert(0xd62828), 0, first.h + 0.1, 0.55);
  gateGroup.add(gatePanel);
  // Green lamps, hidden until the tunnel is open
  const greenLamps = new THREE.Group();
  greenLamps.visible = false;
  for (const side of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      addSphere(greenLamps, 0.55, green, side * (first.hw + 0.15), 4 + k * 6.0, 1.0, 1, 1, 1, 7);
    }
  }
  for (let k = -3; k <= 3; k++) {
    addSphere(greenLamps, 0.55, green, k * (first.hw * 2 / 7), first.h + 3.0, 1.2, 1, 1, 1, 7);
  }
  gateGroup.add(greenLamps);
  root.add(gateGroup);

  // Exit frame at the tight doorway
  const last = S[n - 1];
  const exitFrame = new THREE.Group();
  exitFrame.position.set(last.x, 0, last.z);
  exitFrame.rotation.y = Math.atan2(last.tx, last.tz);
  const goldFrame = basic(0xffe8a6, { toneMapped: false });
  for (const side of [-1, 1]) {
    addBox(exitFrame, 1.5, last.h + 3, 1.5, goldFrame, side * (last.hw + 0.85), (last.h + 3) / 2, 0);
  }
  addBox(exitFrame, last.hw * 2 + 3.2, 1.5, 1.6, goldFrame, 0, last.h + 1.1, 0);
  const exitGlow = glowSprite('#fff2cc', 26, 'tunnel-exit');
  exitGlow.position.set(0, last.h * 0.52, 1.2);
  exitFrame.add(exitGlow);
  root.add(exitFrame);

  return { gateGroup, gatePanel, greenLamps, exitFrame, exitGlow, frameMat };
}

// ---------------------------------------------------------------------------
// City world
// ---------------------------------------------------------------------------

let _fogBlobTex = null;
function fogBlobTexture() {
  if (_fogBlobTex) return _fogBlobTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  // A few overlapping soft blobs give an irregular puff shape.
  const blobs = [[64, 64, 56], [40, 52, 34], [88, 60, 32], [60, 88, 34], [82, 90, 26], [30, 80, 24]];
  for (const [x, y, r] of blobs) {
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.5)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0.28)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  _fogBlobTex = tex;
  return tex;
}

export function buildCity(scene, renderer, cityId) {
  const layout = CITY_LAYOUTS[cityId] || CITY_LAYOUTS.baghdad;
  const rng = mulberry32(layout.seed);
  const root = new THREE.Group();
  scene.add(root);
  scene.background = new THREE.Color(layout.sky.top);
  applySceneEnvironment(scene, renderer, layout.sky, { ...layout.fog, strength: layout.fog.strength ?? 0.6 }, { ground: layout.ground, intensity: layout.envIntensity ?? 0.62 });

  // Sky and lights
  const sky = createSky(layout.sky);
  const sunDirVec = new THREE.Vector3(...layout.sky.sunDir).normalize();
  root.add(sky.mesh, sky.sunSprite);
  root.add(new THREE.HemisphereLight(layout.hemi[0], layout.hemi[1], layout.hemi[2] * (layout.hemiFactor ?? 0.42)));
  const sunLight = new THREE.DirectionalLight(layout.sunLight[0], layout.sunLight[1]);
  sunLight.position.set(...layout.sunPos);
  root.add(sunLight);
  root.add(sunLight.target);
  configureSunShadow(sunLight, { extent: 115 });
  const lightDirVec = new THREE.Vector3(...layout.sunPos).normalize();
  scene.userData.sunLight = sunLight;
  scene.userData.sunDir = lightDirVec;
  scene.userData.lightDir = lightDirVec.clone();
  scene.userData.shadowExtent = 115;

  // Ground plane (stops at the promenade on the coast so it never fights the sea)
  const groundMat = lambert(layout.ground, { side: THREE.DoubleSide, kind: 'sand', repeat: 85 });
  const groundMinX = layout.sea ? layout.sea.promenadeX + 32 : null;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(groundMinX !== null ? 3980 : 4600, 4600), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(groundMinX !== null ? groundMinX + 1990 : 0, 0, 0);
  ground.userData.noCastShadow = true;
  root.add(ground);
  const waterAnims = [];

  const colliders = [];
  const reserves = [];
  const rectReserves = [];
  reserves.push({ x: layout.arrival.x, z: layout.arrival.z, r: 44 });

  // River
  let riverSamples = [];
  if (layout.river) {
    const curve = new THREE.CatmullRomCurve3(layout.river.points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    root.add(flatRibbon(curve, layout.river.width + 16, 0.08, lambert(0xb99a70, { side: THREE.DoubleSide, kind: 'sand', repeat: 4 }), 72));
    const riverWater = waterMaterial({ color: 0x1d6a84, repeatX: 4, repeatY: 1 });
    const riverMesh = flatRibbon(curve, layout.river.width, 0.17, riverWater.material, 72);
    riverMesh.userData.noCastShadow = true;
    root.add(riverMesh);
    waterAnims.push({ ...riverWater.maps, ax: 0.007, ay: 0.014 });
    riverSamples = curve.getSpacedPoints(36);
    for (const p of riverSamples) reserves.push({ x: p.x, z: p.z, r: layout.river.width / 2 + 14 });
  }
  const nearRiver = (x, z, pad = 0) => !!layout.river && riverSamples.some((p) => Math.hypot(x - p.x, z - p.z) < layout.river.width / 2 + pad);

  // Sea, beach, and promenade for Tel Aviv
  if (layout.sea) {
    const sea = layout.sea;
    const seaWater = waterMaterial({ color: 0x1a5f84, repeatX: 70, repeatY: 190, roughness: 0.06 });
    // Sea ends at beachX - 22; beach, promenade, and ground tile edge to edge with no overlaps.
    const seaEdge = sea.beachX - 22;
    const seaMesh = addBox(root, 1040, 0.08, 2800, seaWater.material, seaEdge - 520, 0.07, 300);
    seaMesh.userData.noCastShadow = true;
    waterAnims.push({ ...seaWater.maps, ax: 0.004, ay: 0.009 });
    addBox(root, 64, 0.12, 2800, lambert(0xe8d3a4, { kind: 'sand', repeat: [3, 160] }), sea.beachX + 10, 0.1, 300);
    addBox(root, 72, 0.12, 2800, lambert(0xcdb99e, { kind: 'concrete', repeat: [5, 160] }), sea.promenadeX - 2, 0.13, 300);
    // White surf line along the shore
    addBox(root, 3.0, 0.1, 2800, basic(0xf4fbff, { toneMapped: false }), -803, 0.21, 300);
  }

  // Bridges and overpasses
  const stoneMat = lambert(0x8a8276, { kind: 'concrete' });
  const railMat = lambert(0xcfc6b7, { kind: 'plaster' });
  for (const b of (layout.bridges || [])) {
    addBox(root, b.w, 1.15, b.d, lambert(0x7a7266), b.x, b.top - 0.575, b.z);
    addBox(root, b.w + 0.8, 0.3, b.d + 0.8, railMat, b.x, b.top + 0.12, b.z);
    const spansX = b.w > b.d;
    if (spansX) {
      for (const sz of [-1, 1]) {
        addBox(root, b.w, 0.9, 0.45, railMat, b.x, b.top + 0.6, b.z + sz * (b.d / 2 - 0.25));
        for (let k = -2; k <= 2; k++) addSphere(root, 0.28, basic(k % 2 ? 0xffd166 : 0xff5a4f, { toneMapped: false }), b.x + k * b.w * 0.18, b.top + 1.3, b.z + sz * (b.d / 2 - 0.25), 1, 1, 1, 6);
      }
      for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) addCylinder(root, 1.5, 1.9, b.top - 0.8, 8, stoneMat, b.x + sx * b.w * 0.33, (b.top - 0.8) / 2, b.z + sz * (b.d / 2 - 2.2));
    } else {
      for (const sx of [-1, 1]) {
        addBox(root, 0.45, 0.9, b.d, railMat, b.x + sx * (b.w / 2 - 0.25), b.top + 0.6, b.z);
        for (let k = -2; k <= 2; k++) addSphere(root, 0.28, basic(k % 2 ? 0xffd166 : 0x58d68d, { toneMapped: false }), b.x + sx * (b.w / 2 - 0.25), b.top + 1.3, b.z + k * b.d * 0.18, 1, 1, 1, 6);
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 0, 1]) addCylinder(root, 1.5, 1.9, b.top - 0.8, 8, stoneMat, b.x + sx * (b.w / 2 - 2.2), (b.top - 0.8) / 2, b.z + sz * b.d * 0.33);
    }
    colliders.push({ minX: b.x - b.w / 2, maxX: b.x + b.w / 2, minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2, top: b.top + 0.6, cx: b.x, cz: b.z, halfDiag: Math.hypot(b.w, b.d) / 2 });
    rectReserves.push({ minX: b.x - b.w / 2 - 5, maxX: b.x + b.w / 2 + 5, minZ: b.z - b.d / 2 - 5, maxZ: b.z + b.d / 2 + 5 });
  }

  // Turf / plazas, water tower, groves, and towers
  const palmSpots = [];
  const glassMat = lambert(0x86cfe6, { kind: 'glass', emissive: 0x2f7f9e, emissiveIntensity: 0.6 });
  const flagPole = layout.flag;
  function addPlaza(lm) {
    const r = lm.r;
    reserves.push({ x: lm.x, z: lm.z, r: r + 12 });
    addCylinder(root, r, r + 1.2, 0.24, 28, lambert(layout.sea ? 0xd6c5ad : 0xcab795), lm.x, 0.12, lm.z);
    addFlagPole(root, lm.flag || flagPole, lm.x, lm.z, lm.small ? 9 : 16, lm.small ? 5.4 : 9.5, lm.small ? 0.85 : 1.35);
    const cols = [0xff5a4f, 0x58d68d, 0xffd166, 0x5dade2];
    const count = lm.small ? 8 : 14;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const px = lm.x + Math.cos(a) * (r - 2.6);
      const pz = lm.z + Math.sin(a) * (r - 2.6);
      addCylinder(root, 0.09, 0.12, 0.9, 5, lambert(0x4a4038), px, 0.55, pz);
      addSphere(root, 0.26, basic(cols[i % 4], { toneMapped: false }), px, 1.12, pz, 1, 1, 1, 6);
    }
  }
  function addTower(lm) {
    reserves.push({ x: lm.x, z: lm.z, r: Math.max(lm.w, lm.d) / 2 + 15 });
    colliders.push({ minX: lm.x - lm.w / 2 + 0.7, maxX: lm.x + lm.w / 2 - 0.7, minZ: lm.z - lm.d / 2 + 0.7, maxZ: lm.z + lm.d / 2 - 0.7, top: lm.h, cx: lm.x, cz: lm.z, halfDiag: Math.hypot(lm.w, lm.d) / 2 });
    const baseMat = lambert(lm.color);
    if (lm.shape === 'round') {
      addCylinder(root, lm.w * 0.46, lm.w * 0.52, lm.h, 12, baseMat, lm.x, lm.h / 2, lm.z);
      addCylinder(root, lm.w * 0.34, lm.w * 0.46, 5.5, 12, lambert(0xdbe7ec), lm.x, lm.h + 2.75, lm.z);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        const rad = lm.w * 0.49;
        addBox(root, 1.25, lm.h - 14, 0.5, glassMat, lm.x + Math.cos(a) * rad, lm.h * 0.56, lm.z + Math.sin(a) * rad, -a + Math.PI / 2);
      }
      addCylinder(root, 0.25, 0.55, 8, 6, lambert(0xcfd6da), lm.x, lm.h + 9, lm.z);
    } else {
      addBox(root, lm.w, lm.h, lm.d, baseMat, lm.x, lm.h / 2, lm.z);
      addBox(root, lm.w * 0.72, 5.5, lm.d * 0.72, baseMat, lm.x, lm.h + 2.75, lm.z);
      for (const sx of [-1, 1]) {
        addBox(root, 1.25, lm.h - 12, 0.35, glassMat, lm.x + sx * lm.w * 0.24, lm.h * 0.55, lm.z + lm.d / 2 + 0.12);
        addBox(root, 1.25, lm.h - 12, 0.35, glassMat, lm.x + sx * lm.w * 0.24, lm.h * 0.55, lm.z - lm.d / 2 - 0.12);
      }
      for (const sz of [-1, 1]) {
        addBox(root, 1.25, lm.h - 12, 0.35, glassMat, lm.x + lm.w / 2 + 0.12, lm.h * 0.55, lm.z + sz * lm.d * 0.22, Math.PI / 2);
        addBox(root, 1.25, lm.h - 12, 0.35, glassMat, lm.x - lm.w / 2 - 0.12, lm.h * 0.55, lm.z + sz * lm.d * 0.22, Math.PI / 2);
      }
      addCylinder(root, 0.25, 0.55, 7.5, 6, lambert(0xcfd6da), lm.x, lm.h + 9, lm.z);
    }
    addSphere(root, 0.75, basic(0xff3b30, { toneMapped: false }), lm.x, lm.h + (lm.shape === 'round' ? 13.4 : 13.2), lm.z, 1, 1, 1, 7);
    const beacon = glowSprite('#ff4a3a', 10, 'beacon');
    beacon.position.set(lm.x, lm.h + (lm.shape === 'round' ? 13.4 : 13.2), lm.z);
    root.add(beacon);
  }
  function addWaterTower(lm) {
    reserves.push({ x: lm.x, z: lm.z, r: 24 });
    colliders.push({ minX: lm.x - 8, maxX: lm.x + 8, minZ: lm.z - 8, maxZ: lm.z + 8, top: 55, cx: lm.x, cz: lm.z, halfDiag: 11 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addCylinder(root, 0.45, 0.6, 40, 6, lambert(0x8c8f90), lm.x + sx * 5, 20, lm.z + sz * 5);
    for (const sx of [-1, 1]) for (let k = 0; k < 5; k++) addBox(root, 0.25, 0.25, 11, lambert(0x8c8f90), lm.x + sx * 5, 6 + k * 7.5, lm.z, 0, 0.4, 0);
    addCylinder(root, 8, 8.2, 11, 12, lambert(0xcdd4d6), lm.x, 45.5, lm.z);
    addCylinder(root, 0.15, 9.0, 5.5, 12, lambert(0xa83a32), lm.x, 53.7, lm.z);
    addBox(root, 12.5, 1.0, 0.25, basic(0xd62828, { toneMapped: false }), lm.x, 46.5, lm.z + 8.25);
    addSphere(root, 0.55, basic(0xff3b30, { toneMapped: false }), lm.x, 57.3, lm.z, 1, 1, 1, 7);
    const beacon = glowSprite('#ff4a3a', 9, 'beacon');
    beacon.position.set(lm.x, 57.3, lm.z);
    root.add(beacon);
  }
  function addGrove(lm) {
    reserves.push({ x: lm.x, z: lm.z, r: lm.r + 10 });
    addCylinder(root, lm.r, lm.r + 1.5, 0.18, 28, lambert(0x6f8b4e), lm.x, 0.09, lm.z);
    addCylinder(root, lm.r * 0.72, lm.r * 0.74, 0.2, 24, lambert(0x7f9d58), lm.x, 0.1, lm.z);
    for (let i = 0; i < lm.palms; i++) {
      const a = rng() * Math.PI * 2;
      const rr = Math.sqrt(rng()) * (lm.r - 11);
      palmSpots.push({ x: lm.x + Math.cos(a) * rr, z: lm.z + Math.sin(a) * rr, s: 0.9 + rng() * 0.3, rot: rng() * 6.28 });
    }
  }
  for (const lm of [...(layout.landmarks || []), ...(layout.landmarksMain || []), ...(layout.landmarksFinal || [])]) {
    if (lm.type === 'tower') addTower(lm);
    else if (lm.type === 'plaza') addPlaza(lm);
    else if (lm.type === 'waterTower') addWaterTower(lm);
    else if (lm.type === 'grove') addGrove(lm);
  }

  // Tunnel data is computed early so buildings leave the corridor and exit clear.
  let tunData = null;
  if (layout.tunnel) {
    tunData = buildTunnelData(layout.tunnel.controls);
    for (let i = 0; i < tunData.samples.length; i += 2) {
      const s = tunData.samples[i];
      reserves.push({ x: s.x, z: s.z, r: s.hw + 26 });
    }
    reserves.push({ x: tunData.samples[tunData.samples.length - 1].x, z: 0, r: 48 });
  }

  // Reserve houses, threats, and final district sites before scattering buildings.
  layout.houseSites.forEach((s) => reserves.push({ x: s.x, z: s.z, r: 25 }));
  layout.groundSlots.forEach((s) => reserves.push({ x: s.x, z: s.z, r: s.type === 'battery' ? 29 : 22 }));

  const entries = [];
  scatterBuildings({
    center: { x: 0, z: 0 }, radius: layout.radius - 30, step: 56, palette: layout.palette, rng,
    reserves, rectReserves, colliders, entries, skipRoads: true,
    westCut: layout.sea ? layout.sea.promenadeX + 28 : undefined,
    margin: layout.final ? 22 : 36, minH: 9, maxH: 33,
  });
  if (layout.final) {
    // Keep the tunnel exit sight line clear, then fill the final neighborhood.
    reserves.push({ x: 1480, z: 0, r: 45 }, { x: 1525, z: 0, r: 32 });
    scatterBuildings({
      center: { x: layout.final.x + 20, z: layout.final.z }, radius: 315, step: 50, palette: layout.palette, rng,
      reserves, rectReserves, colliders, entries, skipRoads: false, margin: 20, minH: 8, maxH: 22,
    });
  }
  createBuildingInstances(root, entries, rng);

  // Roads and lane dashes
  const roadW = 15;
  const roadExtent = layout.radius - 30;
  const roadMat = lambert(layout.road, { side: THREE.DoubleSide, kind: 'road', repeat: [1, 1] });
  const hxMin = layout.sea ? layout.sea.promenadeX + 22 : -roadExtent;
  const hxMax = roadExtent;
  addBox(root, hxMax - hxMin, 0.11, roadW, roadMat, (hxMin + hxMax) / 2, 0.055, 0);
  // Two legs for the cross road so the junction has no overlapping road tops.
  const legLen = roadExtent - roadW / 2;
  addBox(root, roadW, 0.11, legLen, roadMat, 0, 0.055, roadW / 2 + legLen / 2);
  addBox(root, roadW, 0.11, legLen, roadMat, 0, 0.055, -roadW / 2 - legLen / 2);
  const dashList = [];
  for (let z = -roadExtent + 18; z < roadExtent - 18; z += 18) {
    if (Math.abs(z) < 34) continue;
    if (nearRiver(0, z, 5)) continue;
    dashList.push({ x: 0, z, w: 0.45, d: 5.6 });
  }
  for (let x = hxMin + 20; x < hxMax - 20; x += 18) {
    if (Math.abs(x) < 34) continue;
    if (nearRiver(x, 0, 5)) continue;
    dashList.push({ x, z: 0, w: 5.6, d: 0.45 });
  }
  if (dashList.length) {
    const dashMat = basic(0xffe8b0, { toneMapped: false });
    const dashes = new THREE.InstancedMesh(UNIT_BOX, dashMat, dashList.length);
    const dm = new THREE.Object3D();
    dashList.forEach((d, i) => {
      dm.position.set(d.x, 0.165, d.z);
      dm.rotation.set(0, 0, 0);
      dm.scale.set(d.w, 0.05, d.d);
      dm.updateMatrix();
      dashes.setMatrixAt(i, dm.matrix);
    });
    dashes.instanceMatrix.needsUpdate = true;
    root.add(dashes);
  }

  // Street lamps along the two main roads
  const lampSpots = [];
  for (let z = -roadExtent + 70; z < roadExtent - 70; z += 58) {
    if (Math.abs(z) < 36) continue;
    if (nearRiver(10.8, z, 7)) continue;
    lampSpots.push({ x: -10.8, z }, { x: 10.8, z });
  }
  for (let x = hxMin + 52; x < hxMax - 52; x += 58) {
    if (Math.abs(x) < 36) continue;
    if (nearRiver(x, 10.8, 7)) continue;
    lampSpots.push({ x, z: -10.8 }, { x, z: 10.8 });
  }
  if (lampSpots.length) {
    const poleGeo = new THREE.CylinderGeometry(0.13, 0.2, 6.2, 5);
    const bulbGeo = new THREE.SphereGeometry(0.34, 6, 5);
    const poles = new THREE.InstancedMesh(poleGeo, lambert(0x2c3038), lampSpots.length);
    const bulbs = new THREE.InstancedMesh(bulbGeo, basic(0xffe2a0, { toneMapped: false }), lampSpots.length);
    const lmObj = new THREE.Object3D();
    lampSpots.forEach((p, i) => {
      lmObj.position.set(p.x, 3.3, p.z);
      lmObj.scale.set(1, 1, 1);
      lmObj.updateMatrix();
      poles.setMatrixAt(i, lmObj.matrix);
      lmObj.position.set(p.x, 6.65, p.z);
      lmObj.updateMatrix();
      bulbs.setMatrixAt(i, lmObj.matrix);
    });
    poles.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;
    root.add(poles, bulbs);
  }

  // Palms along the river, groves, and the Tel Aviv promenade
  const clearOfBuildings = (x, z, pad = 4) => !entries.some((e) => Math.hypot(x - e.x, z - e.z) < Math.hypot(e.w, e.d) / 2 + pad);
  const clearOfSites = (x, z) => {
    for (const s of layout.houseSites) if (Math.hypot(x - s.x, z - s.z) < 24) return false;
    for (const s of layout.groundSlots) if (Math.hypot(x - s.x, z - s.z) < 18) return false;
    if (Math.hypot(x - layout.arrival.x, z - layout.arrival.z) < 38) return false;
    return true;
  };
  if (riverSamples.length) {
    for (let i = 2; i < riverSamples.length - 2; i += 2) {
      const p = riverSamples[i];
      const q = riverSamples[i + 1];
      let tx = q.x - p.x;
      let tz = q.z - p.z;
      const l = Math.hypot(tx, tz) || 1;
      tx /= l; tz /= l;
      for (const side of [-1, 1]) {
        const off = layout.river.width / 2 + 9 + (side > 0 ? 5 : 0);
        const x = p.x + tz * off * side;
        const z = p.z - tx * off * side;
        if (Math.hypot(x, z) > layout.radius - 35) continue;
        if (!clearOfBuildings(x, z, 4) || !clearOfSites(x, z)) continue;
        palmSpots.push({ x, z, s: 0.95 + rng() * 0.28, rot: rng() * 6.28 });
      }
    }
  }
  if (layout.sea) {
    for (const px of [layout.sea.promenadeX - 30, layout.sea.promenadeX + 6]) {
      for (let z = -700; z <= 700; z += 58) {
        const x = px + (rng() - 0.5) * 4;
        const zz = z + (rng() - 0.5) * 10;
        if (!clearOfBuildings(x, zz, 4) || !clearOfSites(x, zz)) continue;
        palmSpots.push({ x, z: zz, s: 0.95 + rng() * 0.3, rot: rng() * 6.28 });
      }
    }
  }
  let extraPalms = 0;
  for (let attempt = 0; attempt < 90 && extraPalms < 20; attempt++) {
    const a = rng() * Math.PI * 2;
    const r = 110 + rng() * (layout.radius - 200);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (nearRiver(x, z, 8)) continue;
    if (layout.sea && x < layout.sea.promenadeX + 60) continue;
    if (!clearOfBuildings(x, z, 6) || !clearOfSites(x, z)) continue;
    palmSpots.push({ x, z, s: 0.9 + rng() * 0.32, rot: rng() * 6.28 });
    extraPalms++;
  }
  createPalms(root, palmSpots);

  // Houses and delivery rings. Rings sit just above each roof.
  const houses = [];
  layout.houseSites.forEach((site, i) => {
    const model = createHouseModel({ palette: layout.palette, flag: layout.flag, variant: i + (site.final ? 2 : 0) });
    const rotY = (site.rot || 0) * Math.PI / 2;
    const ringY = model.height + 16;
    model.group.position.set(site.x, 0, site.z);
    model.group.rotation.y = rotY;
    root.add(model.group);
    const ring = createDeliveryRing(24);
    ring.group.position.set(site.x, ringY, site.z);
    root.add(ring.group);
    const odd = ((site.rot || 0) % 2) !== 0;
    const fw = odd ? model.depth : model.width;
    const fd = odd ? model.width : model.depth;
    const collider = {
      minX: site.x - fw / 2 + 0.8, maxX: site.x + fw / 2 - 0.8,
      minZ: site.z - fd / 2 + 0.8, maxZ: site.z + fd / 2 - 0.8,
      top: model.height + 2.7, cx: site.x, cz: site.z, halfDiag: Math.hypot(fw, fd) / 2,
    };
    colliders.push(collider);
    houses.push({
      index: i, x: site.x, z: site.z, rotY, ringY, model, ring, delivered: false,
      finalDistrict: !!site.final, collider, phase: i * 0.9 + 1.3,
    });
  });
  const mainHouseCount = houses.filter((h) => !h.finalDistrict).length;

  // Fog pockets: slow drifting mist banks. Rudolph's light clears them as you pass.
  const fogPockets = [];
  const fogSpots = [];
  layout.houseSites.forEach((s, i) => {
    if (i % 2 === 0) fogSpots.push({ x: s.x, z: s.z, r: 72 + rng() * 26 });
  });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.6 + rng() * 0.5;
    const rr = layout.radius * (0.35 + rng() * 0.5);
    const x = Math.cos(a) * rr;
    const z = Math.sin(a) * rr * (layout.final ? 0.8 : 1);
    if (layout.sea && x < layout.sea.promenadeX + 90) continue;
    fogSpots.push({ x, z, r: 66 + rng() * 40 });
  }
  if (layout.final) {
    fogSpots.push({ x: layout.final.x - 20, z: 0, r: 92 }, { x: layout.final.x + 40, z: 140, r: 78 });
  }
  const fogTex = fogBlobTexture();
  for (const spot of fogSpots) {
    const mat = new THREE.SpriteMaterial({ map: fogTex, color: 0x6f82ab, transparent: true, opacity: 0.5, depthWrite: false });
    const sprites = [];
    for (let i = 0; i < 14; i++) {
      const a = rng() * Math.PI * 2;
      const rr = Math.sqrt(rng()) * spot.r * 0.72;
      const bx = spot.x + Math.cos(a) * rr;
      const bz = spot.z + Math.sin(a) * rr;
      const by = 8 + rng() * 30;
      const sprite = new THREE.Sprite(mat);
      const sc = 42 + rng() * 46;
      sprite.scale.set(sc * (1.15 + rng() * 0.5), sc * (0.62 + rng() * 0.25), 1);
      sprite.position.set(bx, by, bz);
      sprite.renderOrder = 2;
      root.add(sprite);
      sprites.push({ sprite, bx, bz, ph: rng() * 6.28, sp: 0.05 + rng() * 0.08, ax: 6 + rng() * 12, az: 5 + rng() * 10 });
    }
    fogPockets.push({ x: spot.x, z: spot.z, r: spot.r, mat, baseOpacity: 0.5, clear: 1, sprites });
  }

  // Ground slots (filled in spawn order by the game; each holds at most one unit)
  const groundSlots = layout.groundSlots.map((s, i) => ({ ...s, index: i, used: false, unit: null }));

  // Tunnel visuals
  let tunnel = null;
  if (tunData) {
    const tv = buildTunnelVisual(root, tunData);
    tunnel = {
      open: false,
      data: tunData,
      samples: tunData.samples,
      gatePanel: tv.gatePanel,
      greenLamps: tv.greenLamps,
      gateGroup: tv.gateGroup,
      exitGlow: tv.exitGlow,
      entered: false,
      exited: false,
    };
    tunnel.nearest = (x, z) => {
      let best = tunData.samples[0];
      let bestIdx = 0;
      let bestD = Infinity;
      for (let i = 0; i < tunData.samples.length; i++) {
        const s = tunData.samples[i];
        const d = (x - s.x) * (x - s.x) + (z - s.z) * (z - s.z);
        if (d < bestD) { bestD = d; best = s; bestIdx = i; }
      }
      return { s: best, idx: bestIdx };
    };
    tunnel.corridorInfo = (pos) => {
      const { s, idx } = tunnel.nearest(pos.x, pos.z);
      const dx = pos.x - s.x;
      const dz = pos.z - s.z;
      const lat = dx * s.leftX + dz * s.leftZ;
      const fwd = dx * s.tx + dz * s.tz;
      let inRange = true;
      if (idx === 0 && fwd < -6) inRange = false;
      if (idx === tunData.samples.length - 1 && fwd > 6) inRange = false;
      return { s, idx, lat, fwd, inside: inRange && Math.abs(lat) <= s.hw + 12 };
    };
  }

  // Iron Dome shimmer domes for Tel Aviv batteries
  const domes = [];
  if (cityId === 'telAviv') {
    const domeMatTemplate = {
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        uniform float uTime; uniform float uOpacity; uniform vec3 uColor; varying vec2 vUv;
        void main() {
          float fx = abs(fract(vUv.x * 36.0) - 0.5);
          float fy = abs(fract(vUv.y * 11.0 - uTime * 0.045) - 0.5);
          float gx = smoothstep(0.43, 0.5, fx);
          float gy = smoothstep(0.44, 0.5, fy);
          float edge = smoothstep(0.0, 0.2, vUv.y) * (1.0 - smoothstep(0.82, 1.0, vUv.y) * 0.5);
          float scan = 0.5 + 0.5 * sin(vUv.y * 17.0 + uTime * 0.8);
          float alpha = (0.02 + 0.14 * gx + 0.11 * gy + 0.04 * scan) * edge;
          gl_FragColor = vec4(uColor * (0.85 + 0.25 * scan), alpha * uOpacity);
        }
      `,
    };
    for (const slot of groundSlots.filter((s) => s.type === 'battery')) {
      const material = new THREE.ShaderMaterial({
        ...domeMatTemplate,
        uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 }, uColor: { value: new THREE.Color(0x9fe8ff) } },
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(520, 30, 14, 0, Math.PI * 2, 0, Math.PI / 2), material);
      mesh.position.set(slot.x, 0.15, slot.z);
      mesh.renderOrder = 4;
      mesh.userData.ownGeometry = true;
      mesh.userData.ownMaterial = true;
      root.add(mesh);
      domes.push({ mesh, material, current: 1, target: 1, x: slot.x, z: slot.z, radius: 520 });
    }
  }

  // Literal iron dome over the second island (Tel Aviv final district).
  // It is a solid riveted iron shell while any battery is live, then folds
  // into an open iron cage over the island when all three batteries go down.
  let ironDome = null;
  if (layout.final) {
    const R = layout.final.radius - 20;
    const H = R * 0.62;
    const group = new THREE.Group();
    group.position.set(layout.final.x, 0, layout.final.z);
    root.add(group);

    // Riveted iron plate texture for the shell
    const plateCanvas = document.createElement('canvas');
    plateCanvas.width = 512; plateCanvas.height = 256;
    const pc = plateCanvas.getContext('2d');
    pc.fillStyle = '#6c737d';
    pc.fillRect(0, 0, 512, 256);
    const prng = mulberry32(layout.seed + 77);
    for (let py = 0; py < 8; py++) {
      for (let px = 0; px < 16; px++) {
        const shade = 92 + Math.floor(prng() * 26);
        pc.fillStyle = `rgb(${shade},${shade + 6},${shade + 14})`;
        pc.fillRect(px * 32 + 1, py * 32 + 1, 30, 30);
        pc.fillStyle = 'rgba(20,24,30,0.85)';
        pc.fillRect(px * 32, py * 32, 32, 2);
        pc.fillRect(px * 32, py * 32, 2, 32);
        pc.fillStyle = 'rgba(190,200,212,0.75)';
        for (const [rx, ry] of [[4, 4], [27, 4], [4, 27], [27, 27]]) {
          pc.beginPath(); pc.arc(px * 32 + rx, py * 32 + ry, 1.5, 0, Math.PI * 2); pc.fill();
        }
      }
    }
    const plateTex = new THREE.CanvasTexture(plateCanvas);
    plateTex.colorSpace = THREE.SRGBColorSpace;
    plateTex.wrapS = THREE.RepeatWrapping;
    plateTex.wrapT = THREE.ClampToEdgeWrapping;
    plateTex.repeat.set(6, 2);
    const shellMat = new THREE.MeshStandardMaterial({
      map: plateTex, color: 0xd6dde6, metalness: 0.72, roughness: 0.46,
      side: THREE.DoubleSide, transparent: true, opacity: 1,
    });
    const shellGeo = new THREE.SphereGeometry(1, 56, 28, 0, Math.PI * 2, 0, Math.PI / 2);
    shellGeo.scale(R, H, R);
    const shell = new THREE.Mesh(shellGeo, shellMat);
    shell.position.y = 0.2;
    shell.userData.ownGeometry = true;
    shell.userData.ownMaterial = true;
    shell.renderOrder = 3;
    group.add(shell);

    // Open iron cage: meridian ribs and latitude rings
    const cageMat = new THREE.MeshStandardMaterial({
      color: 0x434b56, metalness: 0.8, roughness: 0.42, transparent: true, opacity: 0,
      emissive: 0x0e141c, emissiveIntensity: 0.6,
    });
    const cage = new THREE.Group();
    cage.visible = false;
    const ribCount = 12;
    for (let i = 0; i < ribCount; i++) {
      const pts = [];
      for (let k = 0; k <= 32; k++) {
        const a = (k / 32) * Math.PI;
        pts.push(new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * H + 0.2, 0));
      }
      const ribCurve = new THREE.CatmullRomCurve3(pts);
      const rib = new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 48, 2.0, 6, false), cageMat);
      rib.rotation.y = (i / ribCount) * Math.PI * 2;
      rib.userData.ownGeometry = true;
      rib.userData.ownMaterial = true;
      cage.add(rib);
    }
    for (const lat of [0, 0.26, 0.5, 0.72, 0.89]) {
      const a = lat * Math.PI / 2;
      const ringR = R * Math.cos(a);
      const ringY = H * Math.sin(a) + 0.2;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(ringR, 1.9, 6, 72), cageMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = ringY;
      ring.userData.ownGeometry = true;
      ring.userData.ownMaterial = true;
      cage.add(ring);
    }
    group.add(cage);

    // Glowing seams that spread over the shell just before it bursts.
    const seamMat = new THREE.MeshBasicMaterial({
      color: 0xffd27a, wireframe: true, transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    const seamGeo = new THREE.SphereGeometry(1.004, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    seamGeo.scale(R, H, R);
    const seams = new THREE.Mesh(seamGeo, seamMat);
    seams.position.y = 0.2;
    seams.visible = false;
    seams.renderOrder = 5;
    group.add(seams);

    // Expanding shock bubble for the burst.
    const shockMat = new THREE.MeshBasicMaterial({
      color: 0xffc46a, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    });
    const shockGeo = new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    shockGeo.scale(R, H, R);
    const shock = new THREE.Mesh(shockGeo, shockMat);
    shock.position.y = 0.2;
    shock.visible = false;
    shock.renderOrder = 6;
    group.add(shock);

    // Warm light thrown out by the burst.
    const blastLight = new THREE.PointLight(0xffb060, 0, 2400, 1.4);
    blastLight.position.set(0, H * 0.55, 0);
    group.add(blastLight);

    // Curved shell plates that blow off the dome when it bursts.
    const fragMat = new THREE.MeshStandardMaterial({
      map: plateTex, color: 0xd6dde6, metalness: 0.72, roughness: 0.46,
      emissive: 0xff8a3c, emissiveIntensity: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0,
    });
    const fragRng = mulberry32(layout.seed + 911);
    const fragments = [];
    for (let i = 0; i < 30; i++) {
      const phi = (i / 30) * Math.PI * 2 + fragRng() * 0.3;
      const el = 0.16 + fragRng() * 1.18;
      const halfPhi = 0.11 + fragRng() * 0.09;
      const halfEl = 0.10 + fragRng() * 0.07;
      const theta = Math.max(0.04, el - halfEl);
      const thetaLen = Math.min(Math.PI / 2 - theta, halfEl * 2);
      const geo = new THREE.SphereGeometry(1.008, 2, 2, phi - halfPhi, halfPhi * 2, theta, thetaLen);
      geo.scale(R, H, R);
      geo.computeBoundingBox();
      const home = geo.boundingBox.getCenter(new THREE.Vector3());
      geo.translate(-home.x, -home.y, -home.z);
      const mesh = new THREE.Mesh(geo, fragMat);
      home.y += 0.2;
      mesh.position.copy(home);
      mesh.visible = false;
      mesh.renderOrder = 4;
      group.add(mesh);
      const dir = new THREE.Vector3(home.x / (R * R), (home.y - 0.2) / (H * H), home.z / (R * R)).normalize();
      const axis = new THREE.Vector3(fragRng() - 0.5, fragRng() - 0.5, fragRng() - 0.5).normalize();
      fragments.push({
        mesh, home, dir, axis,
        speed: 34 + fragRng() * 46,
        lift: 8 + fragRng() * 28,
        spin: 1.6 + fragRng() * 4.4,
        delay: fragRng() * 0.12,
      });
    }

    const baseCageEmissive = new THREE.Color(0x0e141c);
    const hotCageEmissive = new THREE.Color(0xffb04a);
    const baseShellColor = new THREE.Color(0xd6dde6);
    const hotShellColor = new THREE.Color(0xfff0c8);

    ironDome = {
      group, shell, shellMat, cage, cageMat, seams, seamMat, shock, shockMat, fragments, fragMat, blastLight,
      radius: R, height: H,
      current: 0, target: 0,
      exploding: false, exploded: false, blastT: 0,
      open() { if (!ironDome.exploding) ironDome.target = 1; },
      explode() {
        if (ironDome.exploding || ironDome.exploded) return;
        ironDome.exploding = true;
        ironDome.exploded = true;
        ironDome.blastT = 0;
        ironDome.target = 1;
      },
      // One-shot blast animation: charge glow and rattle, shell burst with
      // flying plates, then the open iron cage cools into its final state.
      tick(dt) {
        const id = ironDome;
        if (!id.exploding) {
          if (id.current !== id.target || id.current < 1) {
            id.current += (id.target - id.current) * Math.min(1, dt * 1.5);
            if (id.target === 1 && id.current > 0.995) id.current = 1;
            const o = id.current;
            id.shell.visible = o < 0.995;
            id.shellMat.opacity = 1 - o;
            id.cage.visible = o > 0.01;
            id.cageMat.opacity = o;
          }
          return;
        }
        const charge = DOME_CINE.chargeTime;
        const t = id.blastT;
        id.blastT += dt;
        if (t < charge) {
          const k = clamp(t / charge, 0, 1);
          const grow = k * k;
          id.shell.visible = true;
          id.shellMat.opacity = 1;
          id.shellMat.color.copy(baseShellColor).lerp(hotShellColor, grow * 0.55);
          id.shellMat.emissive.setHex(0xff7a2e);
          id.shellMat.emissiveIntensity = grow * 1.6;
          const jx = Math.sin(t * 47.0) * grow * 2.2;
          const jz = Math.cos(t * 53.0) * grow * 2.2;
          const jy = Math.abs(Math.sin(t * 31.0)) * grow * 1.2;
          const pulse = 1 + grow * 0.02 + Math.sin(t * 24.0) * grow * 0.006;
          id.shell.position.set(jx, 0.2 + jy, jz);
          id.shell.scale.setScalar(pulse);
          id.shell.rotation.z = Math.sin(t * 39.0) * grow * 0.006;
          id.seams.visible = true;
          id.seams.position.copy(id.shell.position);
          id.seams.scale.setScalar(pulse * 1.003);
          id.seams.rotation.z = id.shell.rotation.z;
          id.seamMat.opacity = Math.pow(k, 2.2) * 0.95 + (k > 0.2 ? Math.abs(Math.sin(t * 29.0)) * 0.15 * k : 0);
          id.cage.visible = false;
          id.cageMat.opacity = 0;
          id.shock.visible = false;
          id.blastLight.intensity = grow * 9000;
          return;
        }
        const b = t - charge;
        // Shell flares, swells, and vanishes.
        const e = clamp(b / 0.75, 0, 1);
        id.shell.visible = e < 1;
        id.shellMat.opacity = Math.pow(1 - e, 1.6);
        id.shellMat.emissiveIntensity = 2.4 * (1 - e) + 0.4;
        id.shell.scale.setScalar(1.02 + e * 0.16);
        id.shell.position.set(
          Math.sin(b * 71.0) * 3.5 * (1 - e),
          0.2 + Math.abs(Math.sin(b * 59.0)) * 2.2 * (1 - e),
          Math.cos(b * 67.0) * 3.5 * (1 - e)
        );
        // Seams blaze once and go out.
        const se = clamp(b / 0.55, 0, 1);
        id.seams.visible = se < 1;
        id.seams.position.copy(id.shell.position);
        id.seams.scale.setScalar(1.04 + se * 0.2);
        id.seamMat.opacity = (1 - se) * 1.0;
        // Shock bubble spreads out.
        const sk = clamp(b / 1.25, 0, 1);
        id.shock.visible = sk < 1;
        id.shock.scale.setScalar(1 + sk * 0.6);
        id.shockMat.opacity = Math.pow(1 - sk, 2) * 0.8;
        // The cage comes into view hot, then cools.
        const ck = clamp(b / 0.45, 0, 1);
        const cool = clamp(b / 2.0, 0, 1);
        id.cage.visible = ck > 0.01;
        id.cageMat.opacity = ck;
        id.cageMat.emissive.copy(hotCageEmissive).lerp(baseCageEmissive, cool);
        id.cageMat.emissiveIntensity = lerp(2.6, 0.6, cool);
        id.cage.scale.setScalar(1 + (1 - ck) * 0.045);
        // Shell plates tumble outward and fade.
        for (const f of fragments) {
          const fb = b - f.delay;
          const age = fb / 2.0;
          if (fb <= 0 || age >= 1) { f.mesh.visible = false; continue; }
          f.mesh.visible = true;
          const out = f.speed * (1 - Math.exp(-fb * 1.6));
          f.mesh.position.set(
            f.home.x + f.dir.x * out,
            f.home.y + f.dir.y * out + f.lift * fb - 16 * fb * fb,
            f.home.z + f.dir.z * out
          );
          f.mesh.quaternion.setFromAxisAngle(f.axis, f.spin * fb);
          f.mesh.scale.setScalar(Math.max(0.05, 1 - Math.pow(age, 3) * 0.85));
        }
        id.fragMat.opacity = clamp(1 - Math.max(0, (b - 1.15) / 0.85), 0, 1);
        id.blastLight.intensity = Math.max(0, 18000 * Math.exp(-b * 2.6) + 2500 * Math.exp(-b * 0.5));
        if (b >= DOME_CINE.blastSettle) {
          // Final open cage state.
          id.exploding = false;
          id.current = 1;
          id.target = 1;
          id.shell.visible = false;
          id.shellMat.opacity = 0;
          id.shellMat.emissiveIntensity = 0;
          id.shellMat.color.copy(baseShellColor);
          id.shell.position.set(0, 0.2, 0);
          id.shell.scale.setScalar(1);
          id.shell.rotation.z = 0;
          id.seams.visible = false;
          id.seamMat.opacity = 0;
          id.shock.visible = false;
          id.shockMat.opacity = 0;
          id.cage.visible = true;
          id.cageMat.opacity = 1;
          id.cageMat.emissive.copy(baseCageEmissive);
          id.cageMat.emissiveIntensity = 0.6;
          id.cage.scale.setScalar(1);
          id.fragMat.opacity = 0;
          for (const f of fragments) f.mesh.visible = false;
          id.blastLight.intensity = 0;
        }
      },
    };
  }

  // Snowfall and progressive snow dusting
  const snowMain = createSnowfall({ count: 860, radius: layout.radius - 30, height: 150, size: 1.45, opacity: 0.92, seed: layout.seed + 1 });
  root.add(snowMain.points);
  let snowFinal = null;
  if (layout.final) {
    snowFinal = createSnowfall({ count: 280, radius: layout.final.radius - 12, height: 125, size: 1.35, opacity: 0.92, seed: layout.seed + 2 });
    snowFinal.points.position.set(layout.final.x, 0, layout.final.z);
    root.add(snowFinal.points);
  }
  const cheerMatMain = new THREE.MeshBasicMaterial({ color: 0xf7fbff, transparent: true, opacity: 0, depthWrite: false });
  const cheerMain = new THREE.Mesh(new THREE.CircleGeometry(layout.final ? 822 : layout.radius - 10, 48), cheerMatMain);
  cheerMain.rotation.x = -Math.PI / 2;
  cheerMain.position.y = 0.36;
  cheerMain.renderOrder = 1;
  root.add(cheerMain);
  let cheerMatFinal = null;
  if (layout.final) {
    cheerMatFinal = new THREE.MeshBasicMaterial({ color: 0xf7fbff, transparent: true, opacity: 0, depthWrite: false });
    const fc = new THREE.Mesh(new THREE.CircleGeometry(layout.final.radius - 8, 40), cheerMatFinal);
    fc.rotation.x = -Math.PI / 2;
    fc.position.set(layout.final.x, 0.38, layout.final.z);
    fc.renderOrder = 1;
    root.add(fc);
  }

  // Boundary helpers
  const mainRadius = layout.radius;
  const finalCenter = layout.final ? { x: layout.final.x, z: layout.final.z, radius: layout.final.radius } : null;
  function isInsideBoundary(pos) {
    if (Math.hypot(pos.x, pos.z) <= mainRadius) return true;
    if (!finalCenter) return false;
    if (Math.hypot(pos.x - finalCenter.x, pos.z - finalCenter.z) <= finalCenter.radius) return true;
    if (tunnel && tunnel.open) {
      const info = tunnel.corridorInfo(pos);
      if (info.inside) return true;
    }
    return false;
  }
  function projectToBoundary(pos) {
    const candidates = [];
    let d = Math.hypot(pos.x, pos.z) || 1;
    candidates.push({
      x: (pos.x / d) * (mainRadius - 0.4), z: (pos.z / d) * (mainRadius - 0.4), kind: 'main',
      turnTarget: finalCenter ? { x: 0, z: 0 } : { x: 0, z: 0 },
    });
    if (finalCenter) {
      const fx = pos.x - finalCenter.x;
      const fz = pos.z - finalCenter.z;
      const fd = Math.hypot(fx, fz) || 1;
      candidates.push({
        x: finalCenter.x + (fx / fd) * (finalCenter.radius - 0.4), z: finalCenter.z + (fz / fd) * (finalCenter.radius - 0.4),
        kind: 'final', turnTarget: { x: finalCenter.x, z: finalCenter.z },
      });
      if (tunnel && tunnel.open) {
        const info = tunnel.corridorInfo(pos);
        const s = info.s;
        const lat = clamp(info.lat, -(s.hw - 3.0), s.hw - 3.0);
        const dir = pos.x < finalCenter.x ? 1 : -1;
        candidates.push({
          x: s.x + s.leftX * lat, z: s.z + s.leftZ * lat, kind: 'tunnel',
          turnTarget: { x: s.x + s.tx * 22 * dir, z: s.z + s.tz * 22 * dir },
        });
      }
    }
    let best = candidates[0];
    let bestD = Infinity;
    for (const c of candidates) {
      const dd = (c.x - pos.x) * (c.x - pos.x) + (c.z - pos.z) * (c.z - pos.z);
      if (dd < bestD) { bestD = dd; best = c; }
    }
    return best;
  }

  // Tunnel crash check; games calls this while in flight.
  function tunnelCrash(pos) {
    if (!tunnel || !tunnel.open) return null;
    const info = tunnel.corridorInfo(pos);
    if (!info.inside) return null;
    if (pos.y <= 1.05 || pos.y >= info.s.h - 1.7 || Math.abs(info.lat) >= info.s.hw - 1.8) return 'Crashed in the tunnel.';
    return null;
  }

  function buildingCrash(pos) {
    for (const c of colliders) {
      if (pos.x >= c.minX && pos.x <= c.maxX && pos.z >= c.minZ && pos.z <= c.maxZ && pos.y <= c.top + 0.8) return c;
    }
    return null;
  }

  function openTunnel() {
    if (!tunnel) return;
    tunnel.open = true;
    tunnel.gatePanel.visible = false;
    tunnel.greenLamps.visible = true;
    if (ironDome) ironDome.open();
  }

  function retireDome(index) {
    const dome = domes[index];
    if (dome) dome.target = 0;
  }
  function domesRemaining() {
    return domes.filter((d) => d.target > 0).length;
  }

  const world = {
    cityId, layout, root, sky, colliders, houses, mainHouseCount, groundSlots, tunnel, domes, ironDome, snowMain, snowFinal, cheerMain,
    mainRadius, finalCenter, rallyPoints: layout.tunnel ? layout.tunnel.controls.map(([x, z]) => ({ x, z })) : [],
    cheer: 0, cheerTarget: 0, localFog: 0,
    isInsideBoundary, projectToBoundary, tunnelCrash, buildingCrash, openTunnel, retireDome, domesRemaining,
    setCheer(v) { world.cheerTarget = clamp(v, 0, 1); },
    isTunnelOpen() { return !!(tunnel && tunnel.open); },
    tick(t, dt, camera, env) {
      // Sky follows the camera so the horizon stays fixed.
      if (camera) {
        sky.mesh.position.set(camera.position.x, 0, camera.position.z);
        sky.sunSprite.position.copy(camera.position).setY(0).addScaledVector(sunDirVec, 1900);
      }
      // Fog pockets drift; Rudolph's light thins them and clears the screen mist.
      const hasPlayer = !!(env && typeof env.x === 'number' && typeof env.z === 'number');
      const px = hasPlayer ? env.x : 0;
      const pz = hasPlayer ? env.z : 0;
      const lightOn = !!(env && env.rudolphOn);
      let localFog = 0;
      for (const pocket of fogPockets) {
        let inside = 0;
        let d = Infinity;
        if (hasPlayer) {
          d = Math.hypot(px - pocket.x, pz - pocket.z);
          inside = clamp(1 - Math.max(0, d - pocket.r * 0.5) / (pocket.r * 0.55), 0, 1);
        }
        const clearTarget = lightOn && d < pocket.r + 26 ? 0.1 : 1;
        pocket.clear += (clearTarget - pocket.clear) * Math.min(1, dt * 2.6);
        pocket.mat.opacity = pocket.baseOpacity * pocket.clear;
        pocket.mat.rotation = Math.sin(t * 0.1 + pocket.x * 0.013) * 0.3;
        if (inside > 0) localFog = Math.max(localFog, inside * (lightOn ? 0.12 : 1));
        for (const s of pocket.sprites) {
          s.sprite.position.x = s.bx + Math.sin(t * s.sp + s.ph) * s.ax;
          s.sprite.position.z = s.bz + Math.cos(t * s.sp * 0.8 + s.ph) * s.az;
        }
      }
      world.localFog = localFog;
      for (const w of waterAnims) {
        w.normalMap.offset.set((t * w.ax) % 1, (t * w.ay) % 1);
        w.roughnessMap.offset.set((t * w.ax * 0.6) % 1, (t * w.ay * 0.6) % 1);
      }
      world.cheer += (world.cheerTarget - world.cheer) * Math.min(1, dt * 1.8);
      const c = world.cheer;
      cheerMatMain.opacity = c * 0.30;
      if (cheerMatFinal) cheerMatFinal.opacity = c * 0.30;
      snowMain.update(dt, t, 90 + c * (snowMain.count - 90));
      if (snowFinal) snowFinal.update(dt, t, 24 + c * (snowFinal.count - 24));
      for (const h of houses) {
        if (h.delivered) continue;
        const pulse = 1 + Math.sin(t * 3.0 + h.phase) * 0.018;
        h.ring.group.scale.setScalar(pulse);
        // Turn the vertical ring so its glowing face always points at the player.
        if (camera) {
          const tx = camera.position.x - h.x;
          const tz = camera.position.z - h.z;
          if (tx * tx + tz * tz > 1e-6) h.ring.group.rotation.y = Math.atan2(tx, tz);
        }
        h.ring.ring.rotation.set(0, 0, t * 0.22 + h.phase);
        h.ring.inner.rotation.set(0, 0, -t * 0.3 + h.phase);
        h.ring.ornament.rotation.z = t * 0.8 + h.phase;
        h.ring.ornament.position.y = Math.sin(t * 2.2 + h.phase) * 0.7;
      }
      for (const d of domes) {
        if (d.current === d.target && d.current === 0) continue;
        d.current += (d.target - d.current) * Math.min(1, dt * 2.3);
        if (d.current < 0.01) d.current = 0;
        d.mesh.visible = d.current > 0.005;
        d.material.uniforms.uTime.value = t;
        d.material.uniforms.uOpacity.value = d.current;
      }
      if (ironDome) ironDome.tick(dt);
    },
  };
  return world;
}

