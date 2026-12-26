import * as THREE from 'three';
import { REINDEER, drawFlagCanvas, SLEIGHDAR } from './config.js';
import { PBR_PROFILES, getPbrMaps, waterMaps } from './render.js';

// ---------------------------------------------------------------------------
// Shared helpers and materials
// ---------------------------------------------------------------------------

const lambertCache = new Map();
const basicCache = new Map();
const flagCache = new Map();
const glowTexCache = new Map();
const glowMatCache = new Map();
let markerTex = null;

/**
 * Physically based surface material. The name is kept for call-site
 * compatibility; every surface gets normal and roughness maps from its
 * material family (opts.kind).
 */
export function lambert(color, opts = {}) {
  const kind = opts.kind || 'paint';
  const repeat = opts.repeat ?? '';
  const key = `${color}|${kind}|${repeat}|${opts.emissive ?? 0}|${opts.emissiveIntensity ?? 1}|${opts.opacity ?? 1}|${opts.transparent ? 1 : 0}|${opts.side ?? 0}|${opts.roughness ?? ''}|${opts.metalness ?? ''}|${opts.normalScale ?? ''}|${opts.envMapIntensity ?? ''}|${opts.flatShading === false ? 0 : 1}|${opts.depthWrite === false ? 0 : 1}`;
  if (!lambertCache.has(key)) {
    const p = PBR_PROFILES[kind] || PBR_PROFILES.paint;
    const maps = getPbrMaps(kind, opts.repeat ?? p.repeat ?? 2);
    const m = new THREE.MeshStandardMaterial({
      color,
      flatShading: opts.flatShading !== false,
      roughness: opts.roughness ?? p.roughness,
      metalness: opts.metalness ?? p.metalness,
      normalMap: maps.normalMap,
      normalScale: new THREE.Vector2().setScalar(opts.normalScale ?? p.normalScale),
      roughnessMap: maps.roughnessMap,
      map: maps.map,
      envMapIntensity: opts.envMapIntensity ?? p.envMapIntensity,
      emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.emissiveIntensity ?? 1,
      transparent: !!opts.transparent,
      opacity: opts.opacity ?? 1,
      side: opts.side ?? THREE.FrontSide,
      depthWrite: opts.depthWrite ?? true,
    });
    m.userData.shared = true;
    lambertCache.set(key, m);
  }
  return lambertCache.get(key);
}

export function basic(color, opts = {}) {
  const hdr = opts.toneMapped === false ? (opts.hdr ?? 1.7) : 1;
  const key = `${color}|${opts.opacity ?? 1}|${opts.transparent ? 1 : 0}|${opts.side ?? 0}|${opts.blending ?? 1}|${opts.depthWrite === false ? 0 : 1}|${opts.toneMapped === false ? 0 : 1}|${hdr}`;
  if (!basicCache.has(key)) {
    const m = new THREE.MeshBasicMaterial({
      color,
      transparent: !!opts.transparent,
      opacity: opts.opacity ?? 1,
      side: opts.side ?? THREE.FrontSide,
      blending: opts.blending ?? THREE.NormalBlending,
      depthWrite: opts.depthWrite ?? true,
      toneMapped: opts.toneMapped ?? true,
    });
    // Emissive/unlit pieces push into HDR so bloom and tone mapping pick them up.
    if (hdr !== 1) m.color.multiplyScalar(hdr);
    m.userData.shared = true;
    basicCache.set(key, m);
  }
  return basicCache.get(key);
}

/** Physically based water with HDRI reflections and animated ripple normals. */
export function waterMaterial({ color = 0x1d5c72, repeatX = 1, repeatY = 1, roughness = 0.07, opacity = 1 } = {}) {
  const maps = waterMaps(repeatX, repeatY);
  const m = new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness: 0.0,
    normalMap: maps.normalMap,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughnessMap: maps.roughnessMap,
    envMapIntensity: 1.65,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    ior: 1.333,
    transparent: opacity < 1,
    opacity,
    side: THREE.DoubleSide,
  });
  m.userData.shared = true;
  return { material: m, maps };
}

export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
UNIT_BOX.userData.shared = true;
export const HIT_MAT = new THREE.MeshBasicMaterial({ visible: false });
HIT_MAT.userData.shared = true;

export function addBox(parent, w, h, d, material, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
  const m = new THREE.Mesh(UNIT_BOX, material);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

export function addSphere(parent, radius, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, widthSeg = 8) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, widthSeg, Math.max(4, Math.floor(widthSeg * 0.75))), material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}

export function addCylinder(parent, rTop, rBottom, height, radial, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, height, radial), material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

export function cylinderBetween(parent, a, b, radius, material, radial = 5) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.8, radius, len, radial), material);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(m);
  return m;
}

export function hitbox(parent, w, h, d, x, y, z, part) {
  const m = new THREE.Mesh(UNIT_BOX, HIT_MAT);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.userData.part = part;
  parent.add(m);
  return m;
}

export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function flagTexture(kind) {
  if (!flagCache.has(kind)) {
    const tex = canvasTexture(240, 160, (ctx) => {
      const c = ctx.canvas;
      drawFlagCanvas(c, kind);
    });
    tex.userData.shared = true;
    flagCache.set(kind, tex);
  }
  return flagCache.get(kind);
}

export function flagMaterial(kind) {
  const key = `flagmat:${kind}`;
  if (!flagCache.has(key)) {
    const maps = getPbrMaps('fabric', 2);
    const m = new THREE.MeshStandardMaterial({
      map: flagTexture(kind),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.55,
      side: THREE.DoubleSide,
    });
    m.userData.shared = true;
    flagCache.set(key, m);
  }
  return flagCache.get(key);
}

/** Small physical flag attached to a unit or pole. */
export function addFlagPlane(parent, kind, w, h, x, y, z, ry = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flagMaterial(kind));
  m.position.set(x, y, z);
  m.rotation.y = ry;
  parent.add(m);
  return m;
}

export function addFlagPole(parent, kind, x, z, height = 11, flagW = 6, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  addCylinder(g, 0.12 * scale, 0.18 * scale, height, 6, lambert(0xcfd3d8), 0, height / 2, 0);
  addSphere(g, 0.28 * scale, basic(0xf2c14e), 0, height + 0.15, 0, 1, 1, 1, 6);
  addFlagPlane(g, kind, flagW, flagW * 0.66, flagW / 2 + 0.12, height - flagW * 0.36, 0, 0);
  parent.add(g);
  return g;
}

export function glowTexture(color = '#ffffff') {
  if (!glowTexCache.has(color)) {
    const tex = canvasTexture(64, 64, (ctx) => {
      const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, color);
      grad.addColorStop(0.22, color);
      grad.addColorStop(0.55, 'rgba(255,255,255,0.22)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    });
    tex.userData.shared = true;
    glowTexCache.set(color, tex);
  }
  return glowTexCache.get(color);
}

export function glowSprite(color = '#ff4a3a', size = 2, keySuffix = '') {
  const key = `${color}|${size}|${keySuffix}`;
  if (!glowMatCache.has(key)) {
    const m = new THREE.SpriteMaterial({
      map: glowTexture(color),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    m.color.setScalar(1.5);
    m.userData.shared = true;
    glowMatCache.set(key, m);
  }
  const sprite = new THREE.Sprite(glowMatCache.get(key));
  sprite.scale.setScalar(size);
  return sprite;
}

export function markerTexture() {
  if (!markerTex) {
    markerTex = canvasTexture(64, 64, (ctx) => {
      ctx.clearRect(0, 0, 64, 64);
      ctx.translate(32, 32);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = 'rgba(20,6,6,0.85)';
      ctx.fillRect(-19, -19, 38, 38);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-14, -14, 28, 28);
      ctx.fillStyle = 'rgba(20,6,6,0.85)';
      ctx.fillRect(-5, -5, 10, 10);
    });
    markerTex.userData.shared = true;
  }
  return markerTex;
}

export function markerSprite(color = '#ff3b30', size = 4) {
  const mat = new THREE.SpriteMaterial({
    map: markerTexture(),
    color,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const s = new THREE.Sprite(mat);
  s.scale.setScalar(size);
  s.renderOrder = 20;
  return s;
}

// ---------------------------------------------------------------------------
// Reindeer
// ---------------------------------------------------------------------------

export function createReindeerModel({ coat = 0x8a5130, harness = 0xd42a2a, isRudolph = false } = {}) {
  const g = new THREE.Group();
  const root = new THREE.Group();
  g.add(root);

  const coatMat = lambert(coat, { kind: 'fur' });
  const darkMat = lambert(0x4c2d1c, { kind: 'fur' });
  const creamMat = lambert(0xf4e6c8, { kind: 'fur' });
  const hoofMat = lambert(0x2a1d16, { kind: 'rubber' });
  const harnessMat = lambert(harness, { kind: 'leather' });
  const goldMat = basic(0xf6c84c);

  // Body and chest
  addSphere(root, 0.78, coatMat, 0, 0.15, 0.05, 0.95, 0.92, 1.6, 8);
  addSphere(root, 0.62, coatMat, 0, 0.28, -0.78, 1, 1, 1, 7);
  // Neck and head
  addCylinder(root, 0.3, 0.42, 0.95, 6, coatMat, 0, 0.78, -1.06, -0.52, 0, 0);
  addSphere(root, 0.42, coatMat, 0, 1.2, -1.48, 0.95, 1.02, 1.42, 8);
  addSphere(root, 0.3, creamMat, 0, 1.08, -1.95, 1, 0.88, 1.25, 7);
  addSphere(root, 0.17, hoofMat, 0, 1.12, -2.34, 1, 0.9, 0.9, 6);

  // Ears
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 5), coatMat);
    ear.position.set(side * 0.33, 1.48, -1.35);
    ear.rotation.set(-0.25, 0, side * -0.65);
    root.add(ear);
  }

  // Eyes
  const eyeMat = basic(0x16110e);
  for (const side of [-1, 1]) {
    addSphere(root, 0.075, eyeMat, side * 0.25, 1.3, -1.8, 1, 1, 1, 6);
  }

  // Antlers
  const antlerMat = lambert(0xe8d9b8, { kind: 'wood' });
  for (const side of [-1, 1]) {
    const a = new THREE.Group();
    a.position.set(side * 0.2, 1.5, -1.38);
    const base = new THREE.Vector3(0, 0, 0);
    const mid = new THREE.Vector3(side * 0.34, 0.62, 0.05);
    const tip = new THREE.Vector3(side * 0.58, 1.12, 0.28);
    cylinderBetween(a, base, mid, 0.075, antlerMat, 5);
    cylinderBetween(a, mid, tip, 0.06, antlerMat, 5);
    cylinderBetween(a, mid, new THREE.Vector3(side * 0.92, 0.86, -0.12), 0.052, antlerMat, 5);
    cylinderBetween(a, base.clone().lerp(mid, 0.55), new THREE.Vector3(side * 0.14, 0.72, -0.5), 0.05, antlerMat, 5);
    cylinderBetween(a, mid.clone().lerp(tip, 0.45), new THREE.Vector3(side * 0.95, 1.26, 0.12), 0.05, antlerMat, 5);
    root.add(a);
  }

  // Legs (pivot at shoulder / hip)
  const legs = [];
  for (const [x, z] of [[-0.4, -0.62], [0.4, -0.62], [-0.4, 0.68], [0.4, 0.68]]) {
    const leg = new THREE.Group();
    leg.position.set(x, -0.26, z);
    addCylinder(leg, 0.105, 0.085, 0.82, 5, coatMat, 0, -0.41, 0);
    addSphere(leg, 0.15, hoofMat, 0, -0.84, -0.02, 0.9, 0.8, 1.25, 6);
    root.add(leg);
    legs.push(leg);
  }

  // Harness, saddle, bell
  addBox(root, 1.42, 0.16, 1.08, harnessMat, 0, 0.8, 0.02);
  addBox(root, 1.48, 0.12, 0.2, goldMat, 0, 0.8, -0.48);
  addBox(root, 1.48, 0.12, 0.2, goldMat, 0, 0.8, 0.52);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.075, 5, 12), harnessMat);
  collar.position.set(0, 0.76, -1.0);
  collar.rotation.x = 1.05;
  root.add(collar);
  addSphere(root, 0.13, goldMat, 0, 0.47, -1.36, 1, 1, 1, 6);

  // Tail
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.55, 5), coatMat);
  tail.position.set(0, 0.47, 1.38);
  tail.rotation.x = 2.35;
  root.add(tail);

  let nose = null;
  let noseLight = null;
  let noseHalo = null;
  if (isRudolph) {
    const redMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false });
    nose = addSphere(root, 0.25, redMat, 0, 1.12, -2.38, 1, 1, 1, 10);
    noseHalo = glowSprite('#ff4a3a', 2.8, 'nose');
    noseHalo.position.set(0, 1.12, -2.48);
    root.add(noseHalo);
    noseLight = new THREE.PointLight(0xff3a2a, 26, 24, 1.8);
    noseLight.position.set(0, 1.15, -2.5);
    root.add(noseLight);
  }

  return { group: g, root, legs, nose, noseLight, noseHalo, isRudolph };
}

/** Animate a reindeer's legs and body. `phase` differs per animal. */
export function animateReindeer(rig, t, speed01 = 1, phase = 0, hurt = false) {
  const swing = (0.22 + speed01 * 0.32) * Math.sin(t * (6 + speed01 * 5) + phase);
  const [fl, fr, bl, br] = rig.legs;
  fl.rotation.x = swing;
  fr.rotation.x = -swing;
  bl.rotation.x = -swing;
  br.rotation.x = swing;
  rig.root.position.y = Math.sin(t * 4.2 + phase) * 0.06;
  rig.root.rotation.x = (hurt ? 0.07 : 0.02) + Math.sin(t * 2.2 + phase) * 0.025;
  rig.root.rotation.z = hurt ? 0.09 : 0;
  if (rig.noseHalo) {
    const pulse = 0.85 + 0.15 * Math.sin(t * 5.5);
    rig.noseHalo.scale.setScalar(2.8 * pulse);
  }
}

// ---------------------------------------------------------------------------
// Santa's sleigh rig (first-person visuals and team)
// ---------------------------------------------------------------------------

export function createPlayerRig() {
  const group = new THREE.Group();
  const visualRoot = new THREE.Group();
  group.add(visualRoot);

  const red = lambert(0xc1121f, { roughness: 0.38, envMapIntensity: 1.05 });
  const deepRed = lambert(0x8f0f1b, { roughness: 0.42 });
  const gold = lambert(0xf2b632, { kind: 'gold' });
  const dark = lambert(0x2a1c18, { kind: 'leather' });
  const leather = lambert(0x3a2418, { kind: 'leather' });
  const whiteFur = lambert(0xf7f2e8, { kind: 'fur' });
  const green = lambert(0x1f8a4c);

  // --- Sleigh shell -------------------------------------------------------
  const sleigh = new THREE.Group();
  visualRoot.add(sleigh);

  // Dash and nose panel (camera sits above and inside, looking over it)
  addBox(sleigh, 2.36, 1.0, 0.22, red, 0, -1.58, -4.85, 0, -0.16, 0);
  addBox(sleigh, 2.48, 0.13, 0.28, gold, 0, -1.02, -4.78, 0, -0.16, 0);
  addBox(sleigh, 1.16, 0.88, 0.06, deepRed, 0, -1.52, -4.71, 0, -0.16, 0);
  // Santa's coat hem at the bottom edge for a body anchor
  addBox(sleigh, 2.2, 1.15, 1.4, red, 0, -2.05, -1.0);
  addBox(sleigh, 2.24, 0.2, 1.45, whiteFur, 0, -1.48, -1.05);

  // Wooden floor spanning the whole sleigh well
  const floorMat = lambert(0x4a2c1d, { kind: 'wood' });
  addBox(sleigh, 2.36, 0.16, 3.95, floorMat, 0, -2.16, -2.72);
  for (const side of [-1, 1]) {
    addBox(sleigh, 0.1, 0.08, 3.55, gold, side * 1.1, -2.04, -2.72);
  }
  // Floor boards
  for (const x of [-0.7, -0.24, 0.24, 0.7]) {
    addBox(sleigh, 0.035, 0.03, 3.9, deepRed, x, -2.07, -2.72);
  }

  // Side panels and gold-rimmed rails
  for (const side of [-1, 1]) {
    addBox(sleigh, 0.16, 1.12, 2.7, red, side * 1.28, -1.66, -2.95);
    addBox(sleigh, 0.14, 0.14, 2.85, gold, side * 1.28, -1.07, -2.95);
    // Front corner connectors: join the side panels to the dash
    addBox(sleigh, 0.16, 1.12, 0.58, red, side * 1.23, -1.66, -4.52, side * 0.22, 0, 0);
    addBox(sleigh, 0.16, 0.14, 0.62, gold, side * 1.23, -1.07, -4.52, side * 0.22, 0, 0);
    const curvePts = [
      new THREE.Vector3(side * 1.28, -1.05, -1.4),
      new THREE.Vector3(side * 1.28, -0.9, -2.8),
      new THREE.Vector3(side * 1.24, -0.95, -4.2),
      new THREE.Vector3(side * 0.98, -0.82, -5.0),
      new THREE.Vector3(side * 0.46, -0.72, -5.45),
      new THREE.Vector3(0, -0.68, -5.55),
    ];
    const curve = new THREE.CatmullRomCurve3(curvePts);
    const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, 22, 0.085, 6, false), gold);
    sleigh.add(rail);
    // lower complementary rail
    const lowerPts = curvePts.map((p) => new THREE.Vector3(p.x * 1.03, p.y - 0.58, p.z));
    const lowerCurve = new THREE.CatmullRomCurve3(lowerPts);
    sleigh.add(new THREE.Mesh(new THREE.TubeGeometry(lowerCurve, 18, 0.05, 5, false), gold));

    // Festive garland along the top rail
    for (let i = 0; i < 7; i++) {
      const z = -1.8 - i * 0.55;
      const y = -0.98 - i * 0.02 + (i > 4 ? (i - 4) * 0.09 : 0);
      addSphere(sleigh, 0.13, basic(i % 2 ? 0xffd166 : 0xef3e36), side * 1.27, y + 0.2, z, 1, 1, 1, 6);
    }
  }

  // Toe kick joining the floor front edge to the dash underside
  addBox(sleigh, 2.36, 0.26, 0.18, deepRed, 0, -1.99, -4.68);

  // Front rail crossbar
  addSphere(sleigh, 0.16, gold, 0, -0.68, -5.55, 1.5, 1.5, 1.5, 7);

  // Hanging bells on the front rail
  for (const x of [-0.95, -0.55, 0.55, 0.95]) {
    addCylinder(sleigh, 0.025, 0.025, 0.28, 4, dark, x, -0.58, -5.35, 0.12, 0, 0);
    addSphere(sleigh, 0.15, basic(0xffd166), x, -0.76, -5.35, 1, 1.08, 1, 7);
  }

  // Sleighdar: a little green radar in a silver compass bezel on the dash.
  const radarCanvas = document.createElement('canvas');
  radarCanvas.width = 256;
  radarCanvas.height = 256;
  const radarCtx = radarCanvas.getContext('2d');
  const radarTexture = new THREE.CanvasTexture(radarCanvas);
  radarTexture.colorSpace = THREE.SRGBColorSpace;
  const radarGroup = new THREE.Group();
  radarGroup.position.set(0, -1.52, -4.66);
  radarGroup.rotation.set(-0.31, 0, 0);
  const silverMat = lambert(0xc9ced8, { kind: 'metal' });
  const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 32), silverMat);
  bezel.rotation.x = Math.PI / 2;
  bezel.position.z = -0.02;
  radarGroup.add(bezel);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.034, 8, 36), silverMat);
  rim.position.z = 0.03;
  radarGroup.add(rim);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    addSphere(radarGroup, 0.034, silverMat, Math.sin(a) * 0.35, Math.cos(a) * 0.35, 0.055, 1, 1, 1, 6);
  }
  const radarMat = new THREE.MeshBasicMaterial({ map: radarTexture, transparent: true, toneMapped: false, depthWrite: false });
  const radarFace = new THREE.Mesh(new THREE.CircleGeometry(0.335, 40), radarMat);
  radarFace.position.z = 0.022;
  radarGroup.add(radarFace);
  sleigh.add(radarGroup);

  const radarState = { sweep: 0, dots: [], houses: null, x: 0, z: 0, yaw: 0 };
  const TWO_PI = Math.PI * 2;

  function drawRadar(dt = 0) {
    radarState.sweep = (radarState.sweep + dt * SLEIGHDAR.sweepRate) % TWO_PI;
    const ctx = radarCtx;
    const S = 256, c = S / 2;
    ctx.clearRect(0, 0, S, S);
    // Silver compass rim with tick marks.
    const rimGrad = ctx.createLinearGradient(0, 0, S, S);
    rimGrad.addColorStop(0, '#f2f5f8');
    rimGrad.addColorStop(0.45, '#98a1ab');
    rimGrad.addColorStop(0.7, '#d9dfe6');
    rimGrad.addColorStop(1, '#7b8590');
    ctx.beginPath();
    ctx.arc(c, c, 124, 0, TWO_PI);
    ctx.fillStyle = rimGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,38,44,0.75)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 36; i++) {
      const a = i * Math.PI / 18;
      const big = i % 9 === 0;
      const r0 = big ? 107 : 113, r1 = 122;
      ctx.beginPath();
      ctx.moveTo(c + Math.sin(a) * r0, c - Math.cos(a) * r0);
      ctx.lineTo(c + Math.sin(a) * r1, c - Math.cos(a) * r1);
      ctx.stroke();
    }
    // Green scope face.
    const R = 102;
    const screenGrad = ctx.createRadialGradient(c, c, 8, c, c, R);
    screenGrad.addColorStop(0, '#1f7a48');
    screenGrad.addColorStop(0.65, '#0f5a34');
    screenGrad.addColorStop(1, '#063a21');
    ctx.beginPath();
    ctx.arc(c, c, R, 0, TWO_PI);
    ctx.fillStyle = screenGrad;
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, R, 0, TWO_PI);
    ctx.clip();
    // Range rings and crosshair.
    ctx.strokeStyle = 'rgba(130,255,175,0.22)';
    ctx.lineWidth = 1.5;
    for (const rr of [R * 0.33, R * 0.66]) {
      ctx.beginPath();
      ctx.arc(c, c, rr, 0, TWO_PI);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(c, c - R); ctx.lineTo(c, c + R);
    ctx.moveTo(c - R, c); ctx.lineTo(c + R, c);
    ctx.stroke();
    // Sweep wedge fading behind the sweep line.
    const sweep = radarState.sweep;
    const trail = 1.35;
    const conic = ctx.createConicGradient(sweep - Math.PI / 2 - trail, c, c);
    const trailF = trail / TWO_PI;
    conic.addColorStop(0, 'rgba(120,255,170,0)');
    conic.addColorStop(Math.max(0.001, trailF - 0.001), 'rgba(150,255,190,0.36)');
    conic.addColorStop(Math.min(0.999, trailF + 0.001), 'rgba(120,255,170,0)');
    conic.addColorStop(1, 'rgba(120,255,170,0)');
    ctx.fillStyle = conic;
    ctx.beginPath();
    ctx.arc(c, c, R, 0, TWO_PI);
    ctx.fill();
    ctx.strokeStyle = 'rgba(195,255,220,0.92)';
    ctx.lineWidth = 3;
    ctx.shadowColor = 'rgba(150,255,190,0.9)';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.lineTo(c + Math.sin(sweep) * R, c - Math.cos(sweep) * R);
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Present markers: up is the player's forward. Brightness follows the sweep.
    const houses = radarState.houses;
    const dots = [];
    if (houses && houses.length) {
      const { x: px, z: pz, yaw } = radarState;
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      for (const h of houses) {
        if (h.delivered) continue;
        const dx = h.x - px, dz = h.z - pz;
        const fwd = dx * fx + dz * fz;
        const right = dx * rx + dz * rz;
        const dist = Math.hypot(dx, dz);
        const ang = Math.atan2(right, fwd);
        const frac = Math.min(1, dist / SLEIGHDAR.range);
        const rr = frac * R * 0.9;
        const sx = c + Math.sin(ang) * rr;
        const sy = c - Math.cos(ang) * rr;
        let diff = (sweep - ang) % TWO_PI;
        if (diff < 0) diff += TWO_PI;
        const glow = Math.max(0, 1 - diff / TWO_PI);
        const alpha = 0.45 + 0.55 * Math.pow(glow, 2.0);
        const sz = 6.4 + glow * 2.4 - frac * 1.6;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(sx, sy);
        ctx.shadowColor = 'rgba(180,255,195,0.95)';
        ctx.shadowBlur = 4 + glow * 9;
        ctx.fillStyle = '#ffe38f';
        ctx.fillRect(-sz / 2, -sz / 2, sz, sz);
        ctx.fillStyle = '#ff7360';
        ctx.fillRect(-sz / 5, -sz / 2, sz * 0.4, sz);
        ctx.fillRect(-sz / 2, -sz / 5, sz, sz * 0.4);
        ctx.restore();
        dots.push({ x: h.x, z: h.z, sx, sy, angle: ang, dist, glow, alpha, onRim: dist > SLEIGHDAR.range });
      }
    }
    radarState.dots = dots;
    // Center sleigh marker with a tiny Rudolph nose ahead of it.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.arc(c, c, 17, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(c, c - 9, 3.4, 5, 0, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#ff5a4f';
    ctx.beginPath();
    ctx.arc(c, c - 14, 2.4, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    ctx.ellipse(c, c + 2, 4.2, 6.6, 0, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#c1121f';
    ctx.beginPath();
    ctx.ellipse(c, c + 2, 2.4, 3.8, 0, 0, TWO_PI);
    ctx.fill();
    ctx.strokeStyle = '#fff6dc';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(c - 4.6, c - 3); ctx.lineTo(c - 4.6, c + 7);
    ctx.moveTo(c + 4.6, c - 3); ctx.lineTo(c + 4.6, c + 7);
    ctx.stroke();
    ctx.restore();
    // Tiny compass notch at the top of the rim.
    ctx.fillStyle = '#2b3238';
    ctx.beginPath();
    ctx.moveTo(c, 2); ctx.lineTo(c - 6, 14); ctx.lineTo(c + 6, 14);
    ctx.closePath();
    ctx.fill();
  }
  drawRadar(0);

  const radar = {
    canvas: radarCanvas, ctx: radarCtx, texture: radarTexture, mesh: radarFace, state: radarState,
    update(houses, x, z, yaw, dt = 0) {
      radarState.houses = houses;
      radarState.x = x;
      radarState.z = z;
      radarState.yaw = yaw;
      drawRadar(dt);
      radarTexture.needsUpdate = true;
    },
    debug() {
      return { sweep: radarState.sweep, range: SLEIGHDAR.range, dots: radarState.dots.map((d) => ({ ...d })) };
    },
  };

  // Candy-striped blaster at lower right
  const blaster = new THREE.Group();
  blaster.position.set(0.86, -1.32, -3.1);
  const stripeRed = lambert(0xd62828, { roughness: 0.4 });
  const stripeWhite = lambert(0xf7f3ea, { roughness: 0.4 });
  for (let i = 0; i < 6; i++) {
    addCylinder(blaster, 0.1, 0.1, 0.24, 8, i % 2 ? stripeWhite : stripeRed, 0, 0, -0.6 - i * 0.24, Math.PI / 2, 0, 0);
  }
  addCylinder(blaster, 0.16, 0.13, 0.42, 8, dark, 0, -0.03, 0.1, Math.PI / 2, 0, 0);
  addBox(blaster, 0.18, 0.5, 0.22, gold, 0, -0.22, -0.35, 0, 0.25, 0);
  sleigh.add(blaster);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.3, -1.86);
  blaster.add(muzzle);
  const muzzleFlash = glowSprite('#fff2b0', 2.6, 'muzzle');
  muzzleFlash.position.copy(muzzle.position);
  muzzleFlash.visible = false;
  blaster.add(muzzleFlash);

  // --- Hands holding the reins -------------------------------------------
  const hands = new THREE.Group();
  visualRoot.add(hands);
  const handAnchors = { left: new THREE.Vector3(-0.62, -1.34, -2.72), right: new THREE.Vector3(0.62, -1.34, -2.72) };
  for (const side of [-1, 1]) {
    const h = new THREE.Group();
    h.position.set(side * 0.62, -1.46, -2.55);
    // fur cuff toward the camera
    addCylinder(h, 0.28, 0.3, 0.34, 8, whiteFur, 0, -0.02, 0.2, Math.PI / 2, 0, 0);
    // mitten
    const mitten = addSphere(h, 0.3, leather, 0, 0.04, -0.18, 1.05, 0.88, 1.42, 8);
    mitten.rotation.x = -0.1;
    // thumb wrapping under
    addSphere(h, 0.13, leather, side * -0.22, -0.1, -0.2, 1.3, 0.9, 1.25, 6);
    // knuckle seam
    addBox(h, 0.46, 0.05, 0.08, dark, 0, 0.18, -0.34);
    h.rotation.set(-0.18, side * 0.16, side * -0.2);
    hands.add(h);
  }

  // --- Reindeer -----------------------------------------------------------
  const reindeerRoot = new THREE.Group();
  visualRoot.add(reindeerRoot);
  const teamRigs = {};
  REINDEER.forEach((spec, idx) => {
    const rig = createReindeerModel({ coat: spec.coat, harness: spec.harness, isRudolph: !!spec.isRudolph });
    rig.group.position.set(...spec.pos);
    rig.group.scale.setScalar(spec.scale);
    rig.group.userData.reindeerId = spec.id;
    reindeerRoot.add(rig.group);
    teamRigs[spec.id] = { ...rig, spec, basePos: new THREE.Vector3(...spec.pos), phase: idx * 1.37 };
  });

  // --- Reins --------------------------------------------------------------
  const reinsRoot = new THREE.Group();
  visualRoot.add(reinsRoot);
  const reinMat = new THREE.LineBasicMaterial({ color: 0x3b2418 });
  const reinDefs = [
    { hand: 'left', target: 'dasher' },
    { hand: 'right', target: 'dancer' },
    { hand: 'left', target: 'rudolph' },
    { hand: 'right', target: 'rudolph' },
  ];
  const reins = reinDefs.map((def) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
    const line = new THREE.Line(geo, reinMat);
    line.frustumCulled = false;
    reinsRoot.add(line);
    return { ...def, line, geo, start: handAnchors[def.hand].clone() };
  });

  function refreshReins(aliveMap) {
    for (const r of reins) {
      const rig = teamRigs[r.target];
      const p = r.geo.attributes.position;
      p.setXYZ(0, r.start.x, r.start.y, r.start.z);
      if (rig && aliveMap[r.target]) {
        p.setXYZ(1, rig.basePos.x, rig.basePos.y + 0.92, rig.basePos.z + 0.35);
      } else {
        // slack rein droops toward the sleigh rail
        p.setXYZ(1, r.start.x * 0.85, r.start.y - 0.3, r.start.z - 0.55);
      }
      p.needsUpdate = true;
    }
  }
  refreshReins(Object.fromEntries(REINDEER.map((r) => [r.id, true])));

  // Rudolph's light: a forward spotlight and a brighter nose.
  const rudolphRig = teamRigs.rudolph;
  const beam = new THREE.SpotLight(0xffe0d4, 0, 430, 0.5, 0.85, 1.6);
  beam.position.set(0, -0.35, -37.6);
  beam.target.position.set(0, -2.8, -118);
  beam.visible = false;
  visualRoot.add(beam, beam.target);
  function setRudolphLight(on, alive = true) {
    const active = !!on && !!alive;
    beam.visible = active;
    beam.intensity = active ? 1500 : 0;
    if (rudolphRig) {
      if (rudolphRig.noseLight) {
        rudolphRig.noseLight.intensity = alive ? (active ? 150 : 22) : 0;
        rudolphRig.noseLight.distance = active ? 62 : 26;
        rudolphRig.noseLight.decay = active ? 1.65 : 1.8;
      }
      if (rudolphRig.noseHalo) rudolphRig.noseHalo.material.opacity = alive ? (active ? 1 : 0.72) : 0;
      if (rudolphRig.nose) rudolphRig.nose.visible = !!alive;
    }
  }
  setRudolphLight(false, true);
  // The rig never casts shadows: no harsh moving shadows on the sleigh and team.
  visualRoot.traverse((o) => { if (o.isMesh) o.userData.noCastShadow = true; });

  function setView(view) {
    visualRoot.visible = view === 'reins';
  }

  function animate(t, speed01, aliveMap, hurtMap) {
    for (const id of Object.keys(teamRigs)) {
      const rig = teamRigs[id];
      rig.group.visible = !!aliveMap[id];
      if (!rig.group.visible) continue;
      const hurt = hurtMap ? hurtMap[id] : false;
      animateReindeer(rig, t, speed01, rig.phase, hurt);
      // lean reindeer with the turn, mostly via the group's own rotation
      rig.group.rotation.z = Math.sin(t * 1.3 + rig.phase) * 0.035 + (hurt ? 0.06 : 0);
    }
  }

  return {
    group,
    visualRoot,
    sleigh,
    hands,
    reindeerRoot,
    reinsRoot,
    teamRigs,
    muzzle,
    muzzleFlash,
    beam,
    radar,
    refreshReins,
    setView,
    setRudolphLight,
    animate,
  };
}

// ---------------------------------------------------------------------------
// Houses, delivery rings, presents
// ---------------------------------------------------------------------------

export function createHouseModel({ palette = [0xf2e6d0, 0xe8d3ad, 0xf7f2ea], flag = 'iraq', variant = 0 } = {}) {
  const g = new THREE.Group();
  const w = 12 + (variant % 3) * 1.6;
  const h = 7.2 + ((variant * 37) % 5) * 0.55;
  const d = 9.6 + ((variant * 13) % 3) * 1.0;
  const bodyColor = palette[variant % palette.length];
  const bodyMat = lambert(bodyColor, { kind: 'plaster' });
  const trimMat = lambert(variant % 2 ? 0xb88f62 : 0xd9c7ad, { kind: 'plaster' });
  const roofMat = lambert(0xa98460, { kind: 'concrete' });
  const darkMat = lambert(0x3c2c24, { kind: 'wood' });
  const windowMat = basic(0xffd58a);
  const coolWindowMat = basic(0xffe8ba);

  addBox(g, w, h, d, bodyMat, 0, h / 2, 0);
  addBox(g, w + 0.7, 0.45, d + 0.7, roofMat, 0, h + 0.22, 0);
  // Parapet corner posts
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    addBox(g, 0.6, 0.9, 0.6, trimMat, sx * (w / 2 - 0.1), h + 0.65, sz * (d / 2 - 0.1));
  }
  // Decorative band
  addBox(g, w + 0.12, 0.22, d + 0.12, trimMat, 0, h - 0.7, 0);

  // Door and step (front is +Z)
  addBox(g, 1.7, 3.0, 0.26, darkMat, -w * 0.18, 1.5, d / 2 + 0.13);
  addBox(g, 1.35, 2.75, 0.12, lambert(0x7a4a2c, { kind: 'wood' }), -w * 0.18, 1.45, d / 2 + 0.3);
  addBox(g, 2.3, 0.26, 1.1, trimMat, -w * 0.18, 0.13, d / 2 + 0.55);
  addSphere(g, 0.1, basic(0xf2c14e), -w * 0.18 + 0.48, 1.48, d / 2 + 0.38, 1, 1, 1, 6);

  // Windows: front and sides, two floors
  const rows = h > 9 ? [2.3, 5.6] : [2.6, h - 2.2];
  for (const y of rows) {
    for (const x of [-w * 0.34, w * 0.08, w * 0.32]) {
      addBox(g, 1.35, 1.65, 0.18, (variant + Math.round(x)) % 3 === 0 ? coolWindowMat : windowMat, x, y, d / 2 + 0.12);
      addBox(g, 0.09, 1.65, 0.14, darkMat, x, y, d / 2 + 0.25);
    }
    for (const side of [-1, 1]) {
      for (const z of [-d * 0.28, d * 0.12]) {
        addBox(g, 0.18, 1.5, 1.25, windowMat, side * (w / 2 + 0.12), y, z);
        addBox(g, 0.14, 1.5, 0.09, darkMat, side * (w / 2 + 0.25), y, z);
      }
    }
  }

  // Chimney and roof vent
  addBox(g, 1.15, 2.1, 1.15, lambert(0x8d6b52, { kind: 'plaster' }), w * 0.27, h + 1.3, -d * 0.18);
  addBox(g, 1.4, 0.28, 1.4, roofMat, w * 0.27, h + 2.44, -d * 0.18);
  addBox(g, 1.4, 0.7, 1.4, lambert(0xb7a58d, { kind: 'plaster' }), -w * 0.25, h + 0.8, d * 0.15);

  // Host flag on a short pole
  addCylinder(g, 0.06, 0.08, 3.6, 5, lambert(0xd6d9dd, { kind: 'metal' }), -w / 2 + 0.3, h + 2.1, d / 2 - 0.4);
  addFlagPlane(g, flag, 2.4, 1.6, -w / 2 + 1.5, h + 3.25, d / 2 - 0.4, 0);

  // Snow cap, shown after delivery
  const snowMat = lambert(0xfbfdff, { kind: 'snow' });
  const snowCap = new THREE.Group();
  addBox(snowCap, w + 1.0, 0.34, d + 1.0, snowMat, 0, h + 0.58, 0);
  addBox(snowCap, w * 0.7, 0.25, d * 0.55, snowMat, -w * 0.1, h + 0.86, d * 0.12);
  addBox(snowCap, 1.45, 0.24, 1.45, snowMat, w * 0.27, h + 2.68, -d * 0.18);
  snowCap.visible = false;
  g.add(snowCap);

  // Holiday string lights, hidden until delivery
  const lights = new THREE.Group();
  const bulbColors = [0xff5a4f, 0x58d68d, 0xffd166, 0x5dade2, 0xff8fb1];
  const lightMats = bulbColors.map((c) => basic(c, { toneMapped: false }));
  const bulbGeo = new THREE.SphereGeometry(0.17, 6, 4);
  let bi = 0;
  // Roofline bulbs front and back
  for (const z of [d / 2 + 0.45, -d / 2 - 0.45]) {
    const count = Math.round(w * 1.2);
    for (let i = 0; i < count; i++) {
      const x = -w / 2 - 0.1 + (i / (count - 1)) * (w + 0.2);
      const bulb = new THREE.Mesh(bulbGeo, lightMats[bi++ % lightMats.length]);
      bulb.position.set(x, h + 0.16 - Math.abs(Math.sin(i * 1.7)) * 0.28, z);
      lights.add(bulb);
    }
  }
  // Strings across the front face
  for (let s = 0; s < 3; s++) {
    const yBase = h - 1.4 - s * 0.0;
    const x0 = -w * 0.42 + s * w * 0.32;
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const bulb = new THREE.Mesh(bulbGeo, lightMats[bi++ % lightMats.length]);
      bulb.position.set(x0 + t * 2.6, h - 0.8 - Math.sin(t * Math.PI) * 0.6 - s * 0.25, d / 2 + 0.35);
      lights.add(bulb);
    }
  }
  // Warm doorway glow panel
  addBox(lights, 1.5, 0.16, 0.16, basic(0xffe7a8, { toneMapped: false }), -w * 0.18, 3.16, d / 2 + 0.38);
  lights.visible = false;
  g.add(lights);

  // Wreath on door
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.15, 5, 10), lambert(0x1f8a4c, { kind: 'foliage' }));
  wreath.position.set(-w * 0.18, 2.15, d / 2 + 0.46);
  g.add(wreath);
  addSphere(g, 0.13, basic(0xd62828), -w * 0.18, 2.15, d / 2 + 0.62, 1, 1, 1, 6);

  return { group: g, snowCap, lights, width: w, height: h, depth: d };
}

let _ringGlowTex = null;
function ringGlowTexture() {
  if (_ringGlowTex) return _ringGlowTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const gr = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,0.5)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.26)');
  gr.addColorStop(0.8, 'rgba(255,255,255,0.08)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  _ringGlowTex = tex;
  return tex;
}

export function createDeliveryRing(radius = 24) {
  const group = new THREE.Group();
  const goldMat = basic(0xffd76a, { toneMapped: false });
  const whiteMat = basic(0xfff6dc, { toneMapped: false });
  // Vertical ring. The group's +Z axis is its glowing face; the world turns
  // the group toward the camera every frame so the glow faces the player.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.72, 6, 56), goldMat);
  group.add(ring);
  const inner = new THREE.Mesh(new THREE.TorusGeometry(radius - 4.2, 0.26, 5, 44), whiteMat);
  group.add(inner);
  // Four gap marks on the main ring
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    addBox(group, 1.8, 2.6, 0.5, basic(0xffffff, { toneMapped: false }), Math.cos(a) * radius, Math.sin(a) * radius, 0, 0, 0, a);
  }
  // Soft glowing portal face, shown only from the player side
  const glowMat = new THREE.MeshBasicMaterial({
    map: ringGlowTexture(),     color: 0xffe6a8, transparent: true, opacity: 0.5, side: THREE.FrontSide,
    depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const glow = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.965, 48), glowMat);
  glow.position.z = -0.45;
  group.add(glow);
  // Center ornament: a flat six-point snowflake in the ring plane
  const orn = new THREE.Group();
  orn.position.z = 0.5;
  for (let i = 0; i < 3; i++) {
    const bar = addBox(orn, 7.5, 0.34, 0.42, basic(0xffffff, { toneMapped: false }), 0, 0, 0, 0, 0, (i * Math.PI) / 3);
    bar.material = whiteMat;
  }
  addSphere(orn, 0.9, goldMat, 0, 0, 0, 1, 1, 1, 8);
  group.add(orn);
  return { group, ring, inner, glow, ornament: orn, materials: { goldMat, whiteMat, glowMat } };
}

export function createPresentModel() {
  const g = new THREE.Group();
  const boxMat = lambert(0xd62828);
  const ribbon = basic(0xf6c84c, { toneMapped: false });
  addBox(g, 1.1, 0.85, 1.0, boxMat, 0, 0, 0);
  addBox(g, 1.16, 0.86, 0.18, ribbon, 0, 0, 0);
  addBox(g, 0.18, 0.86, 1.06, ribbon, 0, 0, 0);
  addBox(g, 0.5, 0.2, 0.5, ribbon, 0, 0.52, 0, 0, 0, 0.5);
  addBox(g, 0.5, 0.2, 0.5, ribbon, 0, 0.52, 0, 0, 0, -0.5);
  return g;
}

export function createCheerPickupModel() {
  const g = new THREE.Group();
  const white = basic(0xfff7db, { toneMapped: false });
  const gold = basic(0xffcf4a, { toneMapped: false });
  for (let i = 0; i < 3; i++) {
    addBox(g, 6.2, 0.55, 0.9, white, 0, 0, 0, 0, 0, (i * Math.PI) / 3);
    addBox(g, 2.2, 0.42, 0.5, gold, 0, 0, 0, 0, 0, (i * Math.PI) / 3 + Math.PI / 6);
  }
  addSphere(g, 1.15, gold, 0, 0, 0, 1, 1, 1, 8);
  const halo = glowSprite('#ffe7a0', 11, 'pickup');
  g.add(halo);
  return g;
}

// ---------------------------------------------------------------------------
// Threat models (all face -Z unless noted; ground models sit with feet at y=0)
// ---------------------------------------------------------------------------

export function createFighterModel(flag = 'iraq') {
  const group = new THREE.Group();
  const hullMat = lambert(0x565b55, { roughness: 0.5 });
  const darkMat = lambert(0x2f3433, { roughness: 0.55 });
  const metalMat = lambert(0x7d837c, { kind: 'metal' });
  const coalMat = lambert(0x222425, { kind: 'rubber' });
  const redMat = lambert(0xd62828, { roughness: 0.45 });
  const glassMat = lambert(0x1d5c66, { kind: 'glass', emissive: 0x0e3238, emissiveIntensity: 0.7 });
  const gold = lambert(0xe0a93a, { kind: 'gold' });

  const parts = { hull: [], wingL: [], wingR: [], engine: [], tail: [] };
  const hb = [];

  // Fuselage
  const body = addCylinder(group, 0.78, 0.6, 6.2, 6, hullMat, 0, 0, 0.5, Math.PI / 2, 0, 0);
  parts.hull.push(body);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2.6, 6), hullMat);
  nose.position.set(0, 0, -3.9);
  nose.rotation.x = -Math.PI / 2;
  group.add(nose);
  parts.hull.push(nose);
  const canopy = addSphere(group, 0.5, glassMat, 0, 0.58, -1.65, 0.95, 0.8, 1.9, 8);
  parts.hull.push(canopy);
  // Cockpit frame
  addBox(group, 0.7, 0.12, 1.8, darkMat, 0, 0.86, -1.6);

  // Wings (swept boxes; model-part names map to damage logic)
  const wingGeo = new THREE.BoxGeometry(5.3, 0.2, 2.7);
  const wingL = new THREE.Mesh(wingGeo, hullMat);
  wingL.position.set(-3.15, -0.1, 0.55);
  wingL.rotation.y = 0.34;
  group.add(wingL);
  parts.wingL.push(wingL);
  const wingR = new THREE.Mesh(wingGeo, hullMat);
  wingR.position.set(3.15, -0.1, 0.55);
  wingR.rotation.y = -0.34;
  group.add(wingR);
  parts.wingR.push(wingR);
  // Wing stripes and navigation lights
  addBox(group, 3.4, 0.24, 0.5, redMat, -3.0, -0.09, 1.0, 0.34);
  addBox(group, 3.4, 0.24, 0.5, redMat, 3.0, -0.09, 1.0, -0.34);
  addSphere(group, 0.16, basic(0xff3b30), -5.6, -0.08, 1.35, 1, 1, 1, 6);
  addSphere(group, 0.16, basic(0x35d07f), 5.6, -0.08, 1.35, 1, 1, 1, 6);

  // Engine
  const engine = addCylinder(group, 0.8, 0.95, 3.0, 7, darkMat, 0, -0.04, 3.6, Math.PI / 2, 0, 0);
  parts.engine.push(engine);
  addCylinder(group, 0.62, 0.78, 0.3, 7, coalMat, 0, -0.04, 5.07, Math.PI / 2, 0, 0);
  const flame = addCylinder(group, 0.06, 0.52, 1.6, 6, basic(0xffa23a, { toneMapped: false }), 0, -0.04, 5.95, Math.PI / 2, 0, 0);
  parts.engine.push(flame);

  // Tail fin and stabilizers
  const fin = addBox(group, 0.22, 2.8, 2.0, hullMat, 0, 1.72, 3.0, 0, -0.22, 0);
  parts.tail.push(fin);
  addBox(group, 0.28, 0.5, 0.55, redMat, 0, 2.75, 3.28, 0, -0.22, 0);
  addBox(group, 0.28, 0.5, 0.55, coalMat, 0, 2.25, 3.1, 0, -0.22, 0);
  addBox(group, 4.3, 0.16, 1.4, hullMat, 0, 0.95, 3.35);
  parts.tail.push(...group.children.slice(-1));
  // Small host flags on both sides of the tail fin
  addFlagPlane(group, flag, 1.55, 1.03, 0.133, 1.85, 2.92, Math.PI / 2);
  addFlagPlane(group, flag, 1.55, 1.03, -0.133, 1.85, 2.92, -Math.PI / 2);
  // Red-and-black checker band around rear fuselage
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addBox(group, 0.34, 0.52, 0.42, i % 2 ? redMat : coalMat, Math.cos(a) * 0.82, Math.sin(a) * 0.82, 2.1, 0, 0, a);
  }
  // Underwing pods / armament
  for (const side of [-1, 1]) {
    addCylinder(group, 0.2, 0.2, 1.7, 5, darkMat, side * 2.2, -0.34, 0.45, Math.PI / 2, 0, 0);
    addSphere(group, 0.2, redMat, side * 2.2, -0.34, -0.48, 1, 1, 1.3, 6);
  }

  // Hitboxes (generous for readable aim)
  hb.push(hitbox(group, 2.5, 2.3, 8.6, 0, 0, 0.35, 'hull'));
  hb.push(hitbox(group, 1.8, 1.1, 2.4, 0, 0.68, -1.6, 'hull'));
  hb.push(hitbox(group, 5.2, 1.0, 3.1, -3.2, -0.05, 0.65, 'wingL'));
  hb.push(hitbox(group, 5.2, 1.0, 3.1, 3.2, -0.05, 0.65, 'wingR'));
  hb.push(hitbox(group, 2.2, 2.1, 2.9, 0, -0.02, 3.65, 'engine'));
  hb.push(hitbox(group, 4.7, 3.2, 2.2, 0, 1.75, 3.2, 'tail'));

  group.scale.setScalar(1.18);
  return {
    group,
    hitboxes: hb,
    parts,
    emitPoint: new THREE.Vector3(0, 0.1, -4.4),
    flag,
  };
}

function addCrewFigure(parent, x, z, ry, { kneeling = false, carrier = false, launcherMat } = {}) {
  const fig = new THREE.Group();
  fig.position.set(x, 0, z);
  fig.rotation.y = ry;
  const coat = lambert(0x37414a, { kind: 'fabric' });
  const pants = lambert(0x252d35, { kind: 'fabric' });
  const skin = lambert(0xc99672);
  const cap = lambert(0x1d242b, { kind: 'fabric' });
  const red = lambert(0xd62828);
  const s = kneeling ? 0.72 : 1.0;
  // legs
  addBox(fig, 0.3, 0.9 * s, 0.34, pants, -0.22, 0.45 * s, 0);
  addBox(fig, 0.3, 0.9 * s, 0.34, pants, 0.22, 0.45 * s, 0);
  addBox(fig, 0.34, 0.22, 0.55, lambert(0x17191c), -0.22, 0.1, -0.08);
  addBox(fig, 0.34, 0.22, 0.55, lambert(0x17191c), 0.22, 0.1, -0.08);
  // torso with padded coat
  addCylinder(fig, 0.4, 0.46, 1.0 * s, 6, coat, 0, 1.45 * s, 0);
  addBox(fig, 0.88, 0.16, 0.55, coat, 0, 1.92 * s, 0);
  // red armband / checker patch
  addBox(fig, 0.9, 0.14, 0.5, red, 0, 1.62 * s, 0);
  // head with plain cap and scarf (no facial detail, no stereotypes)
  addSphere(fig, 0.28, skin, 0, 2.26 * s, 0, 1, 1.05, 0.95, 8);
  addSphere(fig, 0.31, cap, 0, 2.43 * s, 0.02, 1, 0.65, 1.0, 8);
  addBox(fig, 0.62, 0.2, 0.24, lambert(0xb3362f), 0, 2.05 * s, 0.22);
  // arms
  if (carrier && launcherMat) {
    // held launcher tube pointing up and forward
    const tube = new THREE.Group();
    tube.position.set(0.42, 1.78 * s, -0.18);
    tube.rotation.set(-0.62, 0.2, -0.12);
    addCylinder(tube, 0.16, 0.2, 2.5, 7, launcherMat, 0, 0, -0.4, Math.PI / 2, 0, 0);
    addCylinder(tube, 0.26, 0.16, 0.45, 7, launcherMat, 0, 0, -1.82, Math.PI / 2, 0, 0);
    addCylinder(tube, 0.24, 0.24, 0.2, 7, lambert(0x1d1f20), 0, 0, -1.94, Math.PI / 2, 0, 0);
    addBox(tube, 0.1, 0.5, 0.7, lambert(0x25292b), 0, -0.2, 0.55);
    addCylinder(tube, 0.12, 0.12, 0.42, 6, red, 0.28, 0.14, -0.75, Math.PI / 2, 0, 0);
    fig.add(tube);
    fig.userData.launcher = tube;
    addBox(fig, 0.25, 0.25, 0.65, coat, 0.46, 1.76 * s, 0.05);
    addBox(fig, 0.25, 0.25, 0.7, coat, -0.2, 1.64 * s, -0.25, 0.35);
  } else {
    addBox(fig, 0.24, 0.84 * s, 0.3, coat, -0.5, 1.44 * s, -0.05, 0, 0, -0.12);
    addBox(fig, 0.24, 0.84 * s, 0.3, coat, 0.5, 1.44 * s, -0.05, 0, 0, 0.12);
  }
  parent.add(fig);
  return fig;
}

function addSandbagRing(parent, radius = 3.3, count = 14, y = 0.45) {
  const bagMat = lambert(0xb9a07a, { kind: 'fabric' });
  const geo = new THREE.SphereGeometry(0.7, 6, 4);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const bag = new THREE.Mesh(geo, bagMat);
    bag.position.set(Math.cos(a) * radius, y, Math.sin(a) * radius);
    bag.scale.set(1.2, 0.65, 0.85);
    bag.rotation.y = -a;
    parent.add(bag);
    if (i % 2 === 0) {
      const top = new THREE.Mesh(geo, bagMat);
      top.position.set(Math.cos(a + 0.15) * radius, y + 0.55, Math.sin(a + 0.15) * radius);
      top.scale.set(1.15, 0.6, 0.8);
      top.rotation.y = -a;
      parent.add(top);
    }
  }
}

function addBasePoleFlag(parent, flag, x = -3.6, z = 2.8, height = 6, w = 3.2) {
  addCylinder(parent, 0.06, 0.08, height, 5, lambert(0xb9bec5, { kind: 'metal' }), x, height / 2, z);
  addFlagPlane(parent, flag, w, w * 0.66, x + w / 2 + 0.05, height - w * 0.34, z, 0);
}

export function createRpgTeamModel(flag = 'iraq') {
  const group = new THREE.Group();
  const hb = [];
  const launcherMat = lambert(0x4c523e, { kind: 'metal', roughness: 0.55 });
  addSandbagRing(group, 3.2, 14, 0.45);
  addCrewFigure(group, -0.4, 0.2, -0.2, { carrier: true, launcherMat });
  addCrewFigure(group, -1.7, 1.3, 0.6, { kneeling: true });
  addCrewFigure(group, 1.6, -0.5, 2.2, {});
  // Ammo crate
  addBox(group, 1.3, 0.8, 0.9, lambert(0x44513f), 1.2, 0.4, 1.2);
  addBox(group, 0.9, 0.14, 0.94, lambert(0xd62828), 1.2, 0.84, 1.2);
  addBasePoleFlag(group, flag, -3.5, 2.6, 6, 3.2);
  hb.push(hitbox(group, 7.4, 5.2, 5.8, 0, 2.6, 0.1, 'hull'));
  hb.push(hitbox(group, 3.0, 2.6, 3.0, 0.3, 4.2, 0.5, 'weapon'));
  const aimGlow = glowSprite('#ffb347', 3.2, 'rpgaim');
  aimGlow.position.set(0.5, 4.2, 0.4);
  aimGlow.visible = false;
  group.add(aimGlow);
  return { group, hitboxes: hb, emitPoint: new THREE.Vector3(0.5, 4.3, 0.3), aimGlow, flag };
}

export function createMortarCrewModel(flag = 'iraq') {
  const group = new THREE.Group();
  const hb = [];
  const metal = lambert(0x4c523e, { kind: 'metal', roughness: 0.55 });
  const dark = lambert(0x24282b, { kind: 'metal' });
  addSandbagRing(group, 3.3, 16, 0.45);
  addCrewFigure(group, -1.7, 0.8, 0.7, { kneeling: true });
  addCrewFigure(group, 1.5, 1.0, -0.6, {});
  addCrewFigure(group, 0.1, -2.0, 2.9, {});
  // Mortar tube and bipod
  const mortar = new THREE.Group();
  mortar.position.set(0, 0.1, 0);
  mortar.rotation.set(-0.38, 0, 0);
  addCylinder(mortar, 0.28, 0.36, 3.4, 8, metal, 0, 2.2, 0);
  addCylinder(mortar, 0.24, 0.24, 0.14, 8, dark, 0, 3.92, 0);
  addCylinder(mortar, 0.1, 0.1, 1.1, 5, metal, 0, 1.1, 0.45, 0.5, 0, 0);
  addCylinder(mortar, 0.1, 0.1, 1.1, 5, metal, 0, 1.1, -0.45, -0.5, 0, 0);
  addBox(mortar, 1.6, 0.16, 0.8, metal, 0, 0.08, 0);
  group.add(mortar);
  // Shell crates
  addBox(group, 1.4, 0.8, 0.9, lambert(0x56604a), -1.8, 0.4, -1.2);
  addBox(group, 0.9, 0.14, 0.94, lambert(0xd62828), -1.8, 0.84, -1.2);
  addBasePoleFlag(group, flag, -3.6, 2.7, 6, 3.2);
  hb.push(hitbox(group, 7.4, 5.2, 6.0, 0, 2.6, 0.0, 'hull'));
  hb.push(hitbox(group, 2.7, 4.3, 2.7, 0, 4.0, -0.3, 'weapon'));
  return { group, hitboxes: hb, emitPoint: new THREE.Vector3(0, 5.0, -0.4), flag };
}

export function createDroneModel(flag = 'iraq') {
  const group = new THREE.Group();
  const hb = [];
  const bodyMat = lambert(0x3a3f45, { roughness: 0.5 });
  const dark = lambert(0x1d2024, { kind: 'metal' });
  const red = lambert(0xd62828);
  addSphere(group, 0.85, bodyMat, 0, 0, 0, 1.2, 0.72, 1.35, 8);
  addBox(group, 1.9, 0.28, 0.9, red, 0, 0.1, 0.35);
  addSphere(group, 0.24, basic(0xff3b30, { toneMapped: false }), 0, -0.08, -1.06, 1, 1, 1, 7);
  const rotors = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    addBox(group, 0.24, 0.18, 0.24, bodyMat, sx * 1.75, 0.05, sz * 1.45);
    const armStart = new THREE.Vector3(0, 0.05, 0);
    cylinderBetween(group, armStart, new THREE.Vector3(sx * 1.75, 0.05, sz * 1.45), 0.12, bodyMat, 5);
    addCylinder(group, 0.22, 0.3, 0.4, 6, dark, sx * 1.75, 0.2, sz * 1.45);
    const rotor = new THREE.Group();
    rotor.position.set(sx * 1.75, 0.48, sz * 1.45);
    addBox(rotor, 2.5, 0.06, 0.22, dark, 0, 0, 0);
    addBox(rotor, 0.22, 0.06, 2.5, dark, 0, 0, 0);
    group.add(rotor);
    rotors.push(rotor);
  }
  // Underslung little host flag
  addFlagPlane(group, flag, 1.75, 1.16, 0, -0.72, 0.25, 0);
  hb.push(hitbox(group, 4.8, 2.3, 4.8, 0, 0.1, 0, 'hull'));
  return { group, hitboxes: hb, rotors, emitPoint: new THREE.Vector3(0, -0.25, -1.2), flag };
}

function addTruckBase(group, { bodyColor = 0x5c634d, flag = 'iraq', bedLength = 5.0 } = {}) {
  const bodyMat = lambert(bodyColor, { roughness: 0.48 });
  const dark = lambert(0x23272b, { kind: 'metal' });
  const glass = lambert(0x1d414a, { kind: 'glass', emissive: 0x0c262c, emissiveIntensity: 0.6 });
  const red = lambert(0xd62828, { roughness: 0.45 });
  const wheelMat = lambert(0x17191c, { kind: 'rubber' });
  const wheels = [];
  // chassis and cab (front is -Z)
  addBox(group, 3.0, 0.55, 8.8, dark, 0, 1.05, 0);
  addBox(group, 3.1, 2.1, 2.6, bodyMat, 0, 2.35, -3.0);
  addBox(group, 2.6, 0.9, 0.16, glass, 0, 2.85, -4.32, 0, -0.12, 0);
  addBox(group, 2.85, 0.8, 0.2, bodyMat, 0, 1.95, -4.32);
  addBox(group, 3.15, 0.34, 2.7, red, 0, 3.3, -3.0);
  addBox(group, 0.24, 0.5, 0.22, basic(0xffe8a8, { toneMapped: false }), -1.0, 1.95, -4.45);
  addBox(group, 0.24, 0.5, 0.22, basic(0xffe8a8, { toneMapped: false }), 1.0, 1.95, -4.45);
  // cargo bed
  addBox(group, 3.2, 0.34, bedLength, bodyMat, 0, 1.48, 1.6);
  addBox(group, 0.2, 0.95, bedLength, bodyMat, -1.55, 1.98, 1.6);
  addBox(group, 0.2, 0.95, bedLength, bodyMat, 1.55, 1.98, 1.6);
  addBox(group, 3.2, 0.95, 0.2, bodyMat, 0, 1.98, 1.6 + bedLength / 2);
  // checker stripe on the sides
  for (let i = 0; i < 5; i++) {
    addBox(group, 3.22, 0.3, 0.42, i % 2 ? red : dark, 0, 1.54, -0.2 + i * 0.5);
  }
  // wheels
  for (const z of [-3.1, 1.2, 2.9]) {
    for (const side of [-1, 1]) {
      const w = addCylinder(group, 0.68, 0.68, 0.55, 10, wheelMat, side * 1.62, 0.68, z, 0, 0, Math.PI / 2);
      addCylinder(group, 0.28, 0.28, 0.58, 6, lambert(0x9a9fa6, { kind: 'metal' }), side * 1.64, 0.68, z, 0, 0, Math.PI / 2);
      wheels.push(w);
    }
  }
  // tail lights
  addBox(group, 0.3, 0.22, 0.12, basic(0xff3b30, { toneMapped: false }), -1.15, 1.6, 4.14);
  addBox(group, 0.3, 0.22, 0.12, basic(0xff3b30, { toneMapped: false }), 1.15, 1.6, 4.14);
  // host flag on a short bed pole
  addCylinder(group, 0.05, 0.06, 3.4, 5, lambert(0xb9bec5), -1.2, 3.3, 3.3);
  addFlagPlane(group, flag, 2.2, 1.47, -0.05, 4.25, 3.3, 0);
  return { wheels };
}

export function createAaTruckModel(flag = 'iraq') {
  const group = new THREE.Group();
  const hb = [];
  const { wheels } = addTruckBase(group, { bodyColor: 0x5d644d, flag, bedLength: 4.8 });
  const metal = lambert(0x434a3f);
  const dark = lambert(0x202326);
  const red = lambert(0xd62828);
  // Turret base
  addCylinder(group, 1.35, 1.5, 0.65, 8, metal, 0, 2.15, 0.9);
  // Twin flak guns pointing up and forward
  for (const side of [-1, 1]) {
    const barrel = new THREE.Group();
    barrel.position.set(side * 0.55, 2.55, 0.7);
    barrel.rotation.x = -0.55;
    addCylinder(barrel, 0.13, 0.17, 3.6, 6, dark, 0, 0, -1.2, Math.PI / 2, 0, 0);
    addCylinder(barrel, 0.24, 0.2, 0.7, 7, red, 0, 0, -2.7, Math.PI / 2, 0, 0);
    barrel.position.y = 2.9;
    group.add(barrel);
  }
  addBox(group, 2.1, 1.0, 1.9, metal, 0, 3.0, 1.1);
  addBox(group, 1.7, 0.7, 0.12, lambert(0x5b6b58), 0, 3.05, 0.14);
  addBox(group, 2.2, 0.24, 0.6, red, 0, 3.58, 1.1);
  addBox(group, 1.2, 0.7, 1.0, metal, 1.2, 2.65, 2.0);
  hb.push(hitbox(group, 4.0, 4.0, 9.0, 0, 2.0, 0, 'hull'));
  hb.push(hitbox(group, 4.0, 3.0, 4.4, 0, 4.6, 0.9, 'weapon'));
  return { group, hitboxes: hb, emitPoint: new THREE.Vector3(0, 5.2, 0.2), wheels, flag };
}

export function createMissileLauncherModel(flag = 'iraq') {
  const group = new THREE.Group();
  const hb = [];
  const { wheels } = addTruckBase(group, { bodyColor: 0x545b49, flag, bedLength: 4.7 });
  const metal = lambert(0x3f463f);
  const dark = lambert(0x202326);
  const red = lambert(0xd62828);
  // Elevated launch rack
  const rack = new THREE.Group();
  rack.position.set(0, 3.7, 1.4);
  rack.rotation.x = -0.5;
  addBox(rack, 3.2, 2.2, 4.1, metal, 0, 0, 0);
  addBox(rack, 3.3, 0.34, 4.25, red, 0, 1.15, 0);
  // four launch tubes
  for (const x of [-0.82, 0.82]) {
    for (const y of [-0.52, 0.52]) {
      addCylinder(rack, 0.38, 0.38, 4.6, 9, dark, x, y, -2.25, Math.PI / 2, 0, 0);
      addCylinder(rack, 0.31, 0.31, 0.1, 9, lambert(0x5f2a24), x, y, -4.56, Math.PI / 2, 0, 0);
      addCylinder(rack, 0.43, 0.38, 0.25, 9, metal, x, y, -1.7, Math.PI / 2, 0, 0);
    }
  }
  group.add(rack);
  addBox(group, 2.4, 0.9, 1.4, metal, 0, 2.4, 0.6);
  // Small radar dish
  addCylinder(group, 0.08, 0.1, 1.9, 5, metal, -1.2, 3.0, 3.2);
  const dish = addCylinder(group, 0.95, 0.15, 0.45, 8, lambert(0xc8c4b7), -1.2, 4.05, 3.0, 0.75, 0.4, 0);
  hb.push(hitbox(group, 4.0, 4.0, 9.0, 0, 2.0, 0, 'hull'));
  hb.push(hitbox(group, 4.2, 4.6, 4.6, 0, 4.6, 0.4, 'weapon'));
  return { group, hitboxes: hb, emitPoint: new THREE.Vector3(0, 5.6, -0.6), wheels, dish, flag };
}

export function createIronDomeBatteryModel(flag = 'israel') {
  const group = new THREE.Group();
  const hb = [];
  const metal = lambert(0x4c5452);
  const dark = lambert(0x23282b);
  const pale = lambert(0xaeb6b4);
  const red = lambert(0xd62828);
  // Base trailer
  addBox(group, 10.5, 1.0, 10.5, dark, 0, 0.75, 0);
  addBox(group, 9.4, 0.9, 9.4, metal, 0, 1.65, 0);
  // Stabilizer legs
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    addBox(group, 1.0, 0.5, 1.0, metal, sx * 5.6, 0.6, sz * 5.6);
    addCylinder(group, 0.18, 0.24, 2.2, 5, pale, sx * 5.6, 1.2, sz * 5.6);
  }
  // Two interceptor pods, tilted skyward
  const podEmit = {};
  for (const side of [-1, 1]) {
    const pod = new THREE.Group();
    pod.position.set(side * 2.6, 2.1, 0.2);
    pod.rotation.x = -0.72;
    addBox(pod, 3.3, 3.4, 4.0, metal, 0, 1.7, 0);
    addBox(pod, 3.4, 0.4, 4.1, red, 0, 3.45, 0);
    for (const px of [-0.85, 0.85]) {
      for (const py of [0.85, 2.15]) {
        addCylinder(pod, 0.44, 0.44, 4.6, 9, dark, px, py, -0.7, Math.PI / 2, 0, 0);
        addCylinder(pod, 0.36, 0.36, 0.1, 9, lambert(0x7d1e1e), px, py, -3.02, Math.PI / 2, 0, 0);
        addCylinder(pod, 0.5, 0.44, 0.28, 9, pale, px, py, -0.1, Math.PI / 2, 0, 0);
      }
    }
    // side number stripes
    addBox(pod, 3.36, 0.32, 0.6, pale, 0, 2.75, 1.4);
    addBox(pod, 3.36, 0.32, 0.6, pale, 0, 2.75, -1.5);
    group.add(pod);
    podEmit[side < 0 ? 'L' : 'R'] = new THREE.Vector3(side * 2.6, 5.0, -2.3);
  }
  // Radar mast at the back
  addBox(group, 2.0, 2.4, 1.8, metal, 0, 2.9, 3.9);
  addCylinder(group, 0.22, 0.3, 2.2, 6, pale, 0, 5.0, 3.9);
  const radar = addBox(group, 3.0, 1.4, 0.35, lambert(0xd6d9d2), 0, 6.5, 3.9, 0.5, 0.2, 0);
  const beacon = addSphere(group, 0.42, basic(0xff3b30, { toneMapped: false }), 0, 7.5, 3.9, 1, 1, 1, 7);
  // Flag on a mast
  addCylinder(group, 0.07, 0.09, 5.0, 5, pale, -4.6, 4.8, 4.3);
  addFlagPlane(group, flag, 3.0, 2.0, -2.95, 6.5, 4.3, 0);
  // Checker band around base
  for (let i = 0; i < 6; i++) {
    addBox(group, 1.1, 0.4, 0.3, i % 2 ? red : dark, -4.6 + i * 1.84, 1.35, -5.3);
  }
  // Hitboxes
  hb.push(hitbox(group, 10.4, 6.6, 10.4, 0, 3.3, 0, 'hull'));
  hb.push(hitbox(group, 4.2, 4.6, 4.6, -2.8, 4.8, 0.2, 'podL'));
  hb.push(hitbox(group, 4.2, 4.6, 4.6, 2.8, 4.8, 0.2, 'podR'));
  // Domes are made by the game for fading; keep references
  return { group, hitboxes: hb, emitPoints: podEmit, radar, beacon, parts: { podL: 'L', podR: 'R' }, flag };
}

// ---------------------------------------------------------------------------
// Christmas transformations (scenery left behind after a threat transforms)
// ---------------------------------------------------------------------------

export function createFlyingReindeerModel(seed = 0) {
  const coats = [0x9a5a32, 0x7d4a2d, 0x8a5130, 0x6f4229, 0xa4693d];
  const harnesses = [0xd42a2a, 0x2f9e5b, 0xf2b632, 0xffffff];
  const rig = createReindeerModel({ coat: coats[seed % coats.length], harness: harnesses[seed % harnesses.length], isRudolph: false });
  rig.group.scale.setScalar(1.72);
  rig.group.visible = true;
  return rig;
}

function addCandyCane(parent, x, z, height, leanZ = 0, leanX = 0) {
  const red = lambert(0xd62828);
  const white = lambert(0xf7f3ea);
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.set(leanX, 0, leanZ);
  const segs = 8;
  const segH = height / segs;
  for (let i = 0; i < segs; i++) {
    addCylinder(g, 0.52, 0.52, segH + 0.02, 8, i % 2 ? white : red, 0, segH / 2 + i * segH, 0);
  }
  // Hook bends toward the center of the arch
  const hookSide = leanZ > 0 ? -1 : 1;
  const hook = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.52, 7, 16, Math.PI), red);
  hook.position.set(hookSide * -1.45, height, 0);
  // TorusGeometry arc lies in XY; rotate so the semicircle opens down and curls inward
  hook.rotation.z = 0;
  g.add(hook);
  // Re-color the hook in alternating bands by adding small white bands
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.35) / 4 * Math.PI;
    const band = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.535, 6, 3, 0.28), i % 2 ? red : white);
    band.position.copy(hook.position);
    band.rotation.z = a;
    g.add(band);
  }
  parent.add(g);
  return g;
}

export function createCandyCaneArch() {
  const group = new THREE.Group();
  // Two leaning candy canes meet above the old post to form an arch
  addCandyCane(group, -2.7, 0, 7.2, -0.34, 0);
  addCandyCane(group, 2.7, 0, 7.2, 0.34, 0);
  // Snow mound
  addSphere(group, 1.0, lambert(0xfbfdff, { kind: 'snow' }), 0, 0.25, 0, 5.6, 0.45, 2.8, 8);
  // Presents
  const giftDefs = [
    [-1.7, 0.55, 1.9, 1.5, 1.1, 1.3, 0x2f9e5b],
    [0.1, 0.75, 2.1, 1.8, 1.5, 1.5, 0xd62828],
    [1.8, 0.5, 1.7, 1.2, 1.0, 1.2, 0x3b7dd8],
    [2.4, 0.4, -1.3, 1.2, 0.8, 1.1, 0xf2b632],
  ];
  for (const [x, y, z, w, h, d, color] of giftDefs) {
    addBox(group, w, h, d, lambert(color), x, y, z);
    addBox(group, 0.16, h + 0.03, d + 0.03, basic(0xffd76a, { toneMapped: false }), x, y, z);
    addBox(group, w + 0.03, h + 0.03, 0.16, basic(0xffd76a, { toneMapped: false }), x, y, z);
    addBox(group, w * 0.45, 0.16, d * 0.45, basic(0xffd76a, { toneMapped: false }), x, y + h / 2 + 0.1, z, 0, 0, 0.55);
  }
  // Colorful bulbs strung across the arch
  const colors = [0xff5a4f, 0x58d68d, 0xffd166, 0x5dade2, 0xff8fb1];
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const x = -3.6 + t * 7.2;
    const y = 6.1 + Math.sin(t * Math.PI) * 3.0;
    addSphere(group, 0.24, basic(colors[i % colors.length], { toneMapped: false }), x, y, 0.9, 1, 1, 1, 6);
  }
  return group;
}

export function createSnowMachine() {
  const group = new THREE.Group();
  const red = lambert(0xd62828);
  const green = lambert(0x1f8a4c);
  const gold = lambert(0xf2b632, { kind: 'gold' });
  const white = lambert(0xf7f3ea);
  const dark = lambert(0x262b2f);
  // Wheeled cart
  addBox(group, 3.4, 0.8, 5.0, dark, 0, 1.15, 0);
  addBox(group, 3.1, 1.2, 3.8, red, 0, 2.1, 0.5);
  addBox(group, 3.2, 0.26, 3.9, white, 0, 2.8, 0.5);
  for (const sx of [-1, 1]) {
    for (const sz of [-1.4, 1.5]) {
      addCylinder(group, 0.72, 0.72, 0.5, 10, dark, sx * 1.75, 0.72, sz, 0, 0, Math.PI / 2);
      addCylinder(group, 0.3, 0.3, 0.54, 6, gold, sx * 1.76, 0.72, sz, 0, 0, Math.PI / 2);
    }
  }
  // Snow cannon barrel, angled up and forward
  const barrel = new THREE.Group();
  barrel.position.set(0, 3.3, -0.8);
  barrel.rotation.x = -0.72;
  addCylinder(barrel, 1.65, 1.05, 3.6, 12, red, 0, 0, -0.6, Math.PI / 2, 0, 0);
  addCylinder(barrel, 1.72, 1.72, 0.45, 12, white, 0, 0, -2.2, Math.PI / 2, 0, 0);
  addCylinder(barrel, 1.38, 1.38, 0.16, 12, lambert(0x2a3a4a), 0, 0, -2.44, Math.PI / 2, 0, 0);
  addCylinder(barrel, 1.75, 1.75, 0.3, 12, green, 0, 0, 0.6, Math.PI / 2, 0, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addSphere(barrel, 0.24, basic(0xffd166, { toneMapped: false }), Math.cos(a) * 1.72, Math.sin(a) * 1.72, -2.2, 1, 1, 1, 6);
  }
  group.add(barrel);
  // Exhaust stack
  addCylinder(group, 0.55, 0.65, 1.5, 7, green, -0.95, 3.5, 1.8);
  addCylinder(group, 0.7, 0.55, 0.3, 7, white, -0.95, 4.3, 1.8);
  // Lights along the sides
  for (let i = 0; i < 6; i++) {
    const c = i % 2 ? 0xffd166 : 0x58d68d;
    addSphere(group, 0.2, basic(c, { toneMapped: false }), -1.64, 2.45, -1.2 + i * 0.7, 1, 1, 1, 6);
    addSphere(group, 0.2, basic(c === 0xffd166 ? 0x58d68d : 0xffd166, { toneMapped: false }), 1.64, 2.45, -1.2 + i * 0.7, 1, 1, 1, 6);
  }
  // Snow pile
  addSphere(group, 0.9, lambert(0xfbfdff, { kind: 'snow' }), 1.4, 0.3, -2.2, 1.5, 0.5, 1.2, 8);
  return { group, emitPoint: new THREE.Vector3(0, 6.2, -4.4) };
}

export function createNutcracker() {
  const group = new THREE.Group();
  const blue = lambert(0x1f4e9c);
  const red = lambert(0xd62828);
  const gold = lambert(0xf2b632, { kind: 'gold' });
  const white = lambert(0xf7f3ea);
  const black = lambert(0x1c1c22);
  const skin = lambert(0xf0c9a0);
  // Boots and legs
  addBox(group, 1.5, 1.2, 2.5, black, -1.0, 0.6, -0.2);
  addBox(group, 1.5, 1.2, 2.5, black, 1.0, 0.6, -0.2);
  addCylinder(group, 0.62, 0.7, 2.7, 8, red, -0.95, 2.5, 0);
  addCylinder(group, 0.62, 0.7, 2.7, 8, red, 0.95, 2.5, 0);
  addBox(group, 1.4, 0.6, 1.7, gold, -0.95, 3.85, 0);
  addBox(group, 1.4, 0.6, 1.7, gold, 0.95, 3.85, 0);
  // Torso jacket
  addCylinder(group, 1.75, 1.55, 2.8, 8, blue, 0, 5.3, 0);
  addBox(group, 3.3, 0.45, 2.4, gold, 0, 4.2, 0);
  addBox(group, 0.55, 2.5, 0.25, red, 0, 5.4, 1.55);
  for (const y of [4.8, 5.6, 6.4]) addSphere(group, 0.18, gold, 0, y, 1.7, 1, 1, 1, 6);
  // Shoulder epaulettes and arms
  addBox(group, 4.8, 0.55, 1.9, gold, 0, 6.7, 0);
  addCylinder(group, 0.52, 0.6, 2.8, 7, blue, -2.15, 5.75, 0, 0, 0, -0.22);
  addCylinder(group, 0.52, 0.6, 2.8, 7, blue, 2.15, 5.75, 0, 0, 0, 0.22);
  addSphere(group, 0.58, white, -2.5, 4.4, 0, 1, 1, 1, 7);
  addSphere(group, 0.58, white, 2.5, 4.4, 0, 1, 1, 1, 7);
  // Head
  addBox(group, 2.0, 1.9, 1.8, skin, 0, 8.05, 0);
  addBox(group, 0.34, 0.62, 0.2, black, -0.5, 8.3, 0.92);
  addBox(group, 0.34, 0.62, 0.2, black, 0.5, 8.3, 0.92);
  addSphere(group, 0.28, lambert(0xe08a7a), 0, 7.95, 1.0, 1, 1.2, 0.8, 6);
  // Beard and hair
  addSphere(group, 0.95, white, 0, 7.0, 0.7, 1.5, 1.05, 0.85, 8);
  for (const sx of [-0.95, 0.95]) {
    addSphere(group, 0.52, white, sx, 7.55, 0.1, 0.85, 1.25, 1.0, 7);
  }
  // Smiling mouth / lower jaw group so the game can animate it
  const jaw = new THREE.Group();
  jaw.position.set(0, 7.22, 0.88);
  addBox(jaw, 1.15, 0.42, 0.4, red, 0, 0, 0);
  for (let i = 0; i < 4; i++) {
    addBox(jaw, 0.16, 0.2, 0.1, white, -0.42 + i * 0.28, 0.22, 0.18);
  }
  group.add(jaw);
  // Tall hat
  addCylinder(group, 1.15, 1.1, 1.6, 8, black, 0, 9.0, 0);
  addCylinder(group, 1.25, 1.25, 0.28, 8, gold, 0, 9.78, 0);
  addCylinder(group, 1.05, 1.15, 2.1, 8, red, 0, 10.9, 0);
  addBox(group, 1.3, 0.7, 0.25, white, 0, 10.5, 1.05);
  // Lights on the base
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    addSphere(group, 0.26, basic(i % 2 ? 0xffd166 : 0x58d68d, { toneMapped: false }), Math.cos(a) * 2.6, 0.45, Math.sin(a) * 2.0, 1, 1, 1, 6);
  }
  return { group, jaw };
}

export function createToyCannon() {
  const group = new THREE.Group();
  const red = lambert(0xd62828);
  const yellow = lambert(0xf2c14e, { kind: 'gold' });
  const blue = lambert(0x2f6fd0);
  const white = lambert(0xf7f3ea);
  const green = lambert(0x2f9e5b);
  // Windscreen/toy base
  addBox(group, 2.8, 0.6, 3.6, blue, 0, 0.95, 0);
  addBox(group, 2.5, 0.45, 2.9, yellow, 0, 1.45, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1.05, 1.05]) {
      addCylinder(group, 0.62, 0.62, 0.36, 10, red, sx * 1.42, 0.65, sz, 0, 0, Math.PI / 2);
      addCylinder(group, 0.26, 0.26, 0.4, 6, yellow, sx * 1.44, 0.65, sz, 0, 0, Math.PI / 2);
    }
  }
  // Barrel pointing up and forward, striped
  const barrel = new THREE.Group();
  barrel.position.set(0, 2.15, -0.35);
  barrel.rotation.x = -0.55;
  for (let i = 0; i < 5; i++) {
    addCylinder(barrel, 0.45 + i * 0.09, 0.5 + i * 0.09, 0.62, 10, i % 2 ? red : yellow, 0, 0, -i * 0.6, Math.PI / 2, 0, 0);
  }
  addCylinder(barrel, 0.98, 0.98, 0.34, 10, blue, 0, 0, -3.1, Math.PI / 2, 0, 0);
  addCylinder(barrel, 0.72, 0.72, 0.12, 10, lambert(0x272b30), 0, 0, -3.3, Math.PI / 2, 0, 0);
  group.add(barrel);
  // Wind-up key at the rear
  const key = new THREE.Group();
  key.position.set(0, 2.4, 2.1);
  addCylinder(key, 0.16, 0.16, 1.1, 6, yellow, 0, 0, 0.5, Math.PI / 2, 0, 0);
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.17, 6, 14), yellow);
  bow.position.set(0, 0, 1.35);
  key.add(bow);
  addBox(key, 0.94, 0.18, 0.18, yellow, 0, 0, 1.35);
  group.add(key);
  // Lights
  for (let i = 0; i < 5; i++) {
    addSphere(group, 0.19, basic(i % 2 ? 0xffd166 : 0x58d68d, { toneMapped: false }), -1.3 + i * 0.65, 1.78, 1.2, 1, 1, 1, 6);
  }
  addSphere(group, 0.32, basic(0xfff1a8, { toneMapped: false }), -1.15, 1.4, 0, 1, 1, 1, 6);
  addSphere(group, 0.32, basic(0xff5a4f, { toneMapped: false }), 1.15, 1.4, 0, 1, 1, 1, 6);
  return { group, key, emitPoint: new THREE.Vector3(0, 4.9, -3.5) };
}

export function createSpinningTop() {
  const group = new THREE.Group();
  const red = lambert(0xd62828);
  const green = lambert(0x1f8a4c);
  const gold = lambert(0xf2b632, { kind: 'gold' });
  const white = lambert(0xf7f3ea);
  // Top hangs tip-down with its disc up
  const tip = new THREE.Mesh(new THREE.ConeGeometry(2.4, 3.2, 12), green);
  tip.position.y = -1.5;
  tip.rotation.x = Math.PI;
  group.add(tip);
  addCylinder(group, 1.4, 2.4, 0.7, 12, red, 0, 0.35);
  addCylinder(group, 1.55, 1.55, 0.32, 12, gold, 0, 0.86);
  addCylinder(group, 2.0, 1.45, 0.75, 12, green, 0, 1.35);
  addCylinder(group, 2.08, 2.08, 0.3, 12, white, 0, 1.95);
  addCylinder(group, 0.5, 0.7, 1.2, 8, gold, 0, 2.65);
  addSphere(group, 0.75, basic(0xffd166, { toneMapped: false }), 0, 3.35, 0, 1, 1, 1, 9);
  // Painted panels and lights
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addBox(group, 0.32, 1.9, 0.18, i % 2 ? white : red, Math.cos(a) * 2.05, -0.7, Math.sin(a) * 2.05, -a, 0, 0);
    addSphere(group, 0.26, basic(i % 2 ? 0xffd166 : 0x58d68d, { toneMapped: false }), Math.cos(a + 0.3) * 1.95, 1.95, Math.sin(a + 0.3) * 1.95, 1, 1, 1, 6);
  }
  return group;
}

export function createSnowGlobe() {
  const group = new THREE.Group();
  const gold = lambert(0xf2b632, { kind: 'gold' });
  const red = lambert(0xc1121f, { roughness: 0.4 });
  const green = lambert(0x1f8a4c, { kind: 'foliage' });
  const white = lambert(0xfbfdff, { kind: 'snow' });
  const centerY = 8.6;
  const radius = 7.4;
  // Base
  addCylinder(group, 7.0, 8.4, 1.2, 24, red, 0, 0.6, 0);
  addCylinder(group, 7.3, 7.3, 0.4, 24, gold, 0, 1.38, 0);
  addCylinder(group, 5.0, 6.2, 1.3, 24, green, 0, 2.1, 0);
  // Snow drift inside the base
  addCylinder(group, 5.2, 5.2, 0.5, 24, white, 0, 2.85, 0);
  // Glass dome
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbfe9ff, transparent: true, opacity: 0.24, roughness: 0.04, metalness: 0.0,
    ior: 1.5, clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 2.0,
    depthWrite: false, side: THREE.DoubleSide,
  });
  const glass = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 16), glassMat);
  glass.position.y = centerY;
  group.add(glass);
  // Highlight ring on the glass
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.74, 0.22, 6, 28), basic(0xffffff, { opacity: 0.55, transparent: true, depthWrite: false, toneMapped: false }));
  rim.position.y = centerY;
  rim.rotation.x = Math.PI / 2;
  group.add(rim);
  // Tiny cheerful city inside
  const inner = new THREE.Group();
  inner.position.y = 3.15;
  const cols = [0xd62828, 0x1f8a4c, 0xf2b632, 0xf7f3ea, 0x2f6fd0];
  const spots = [[-2.4, -0.8, 1.6, 2.4, 1.5, 1.4], [-0.7, -1.5, 1.2, 3.3, 1.2, 1.2], [0.9, -0.6, 1.4, 1.9, 1.3, 1.3], [2.5, -0.9, 1.3, 2.7, 1.2, 1.4], [0.2, 0.9, 1.5, 2.0, 1.4, 1.2], [-1.7, 1.1, 1.2, 2.8, 1.2, 1.2], [2.2, 1.3, 1.3, 2.2, 1.2, 1.3]];
  spots.forEach(([x, z, w, h, d], i) => {
    addBox(inner, w, h, d, lambert(cols[i % cols.length]), x, h / 2 + 0.25, z);
    addBox(inner, w + 0.15, 0.18, d + 0.15, gold, x, h + 0.32, z);
    addSphere(inner, 0.24, basic(i % 2 ? 0xffd166 : 0xfff1a8, { toneMapped: false }), x + w * 0.2, h + 0.62, z, 1, 1, 1, 6);
  });
  // A tiny tree
  addCylinder(inner, 0.16, 0.2, 1.5, 6, lambert(0x6b4226), 0, 0.9, 2.2);
  for (let i = 0; i < 3; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.3 - i * 0.28, 1.25, 7), green);
    cone.position.set(0, 2.0 + i * 0.8, 2.2);
    inner.add(cone);
  }
  addSphere(inner, 0.24, basic(0xffd166, { toneMapped: false }), 0, 4.2, 2.2, 1, 1, 1, 6);
  group.add(inner);
  // Swirling snow inside the globe
  const snowCount = 150;
  const snowPos = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i++) {
    const r = Math.cbrt(Math.random()) * (radius - 0.9);
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    snowPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    snowPos[i * 3 + 1] = centerY + r * Math.cos(phi);
    snowPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.42, transparent: true, opacity: 0.95, depthWrite: false }));
  group.add(snow);
  // Colored bulbs around the base
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    addSphere(group, 0.34, basic([0xffd166, 0x58d68d, 0xff5a4f, 0x5dade2][i % 4], { toneMapped: false }), Math.cos(a) * 7.75, 1.42, Math.sin(a) * 7.75, 1, 1, 1, 6);
  }
  return { group, glass, snow, centerY, radius };
}

// ---------------------------------------------------------------------------
// Projectiles
// ---------------------------------------------------------------------------

/** Present rocket. Points along +Z; align with velocity in the game. */
export function createPresentRocketMesh() {
  const g = new THREE.Group();
  const red = lambert(0xd62828);
  const green = lambert(0x1f8a4c);
  const gold = lambert(0xf2c14e, { kind: 'gold' });
  addCylinder(g, 0.32, 0.42, 1.5, 8, green, 0, 0, 0, Math.PI / 2, 0, 0);
  addCylinder(g, 0.36, 0.36, 0.34, 8, gold, 0, 0, 0.2, Math.PI / 2, 0, 0);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.95, 8), red);
  nose.position.z = 1.2;
  nose.rotation.x = Math.PI / 2;
  g.add(nose);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    addBox(g, 0.08, 0.7, 0.8, gold, Math.cos(a) * 0.42, Math.sin(a) * 0.42, -0.6, 0, 0, a);
  }
  const flame = glowSprite('#ffb347', 3.2, 'rocket');
  flame.position.z = -1.25;
  g.add(flame);
  return g;
}

/** Homing missile. Points along +Z. */
export function createHomingMissileMesh(kind = 'missile') {
  const g = new THREE.Group();
  const isInterceptor = kind === 'interceptor';
  const bodyMat = lambert(isInterceptor ? 0xe8edf2 : 0x4f574c, { kind: 'metal' });
  const dark = lambert(isInterceptor ? 0x2a5b9e : 0x1f2326, { kind: 'paint', roughness: 0.45 });
  const noseMat = lambert(isInterceptor ? 0x2f6fd0 : 0xd62828, { roughness: 0.4 });
  addCylinder(g, 0.3, 0.3, 2.8, 7, bodyMat, 0, 0, 0, Math.PI / 2, 0, 0);
  addCylinder(g, 0.31, 0.31, 0.5, 7, noseMat, 0, 0, 0.5, Math.PI / 2, 0, 0);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.0, 7), noseMat);
  nose.position.z = 1.9;
  nose.rotation.x = Math.PI / 2;
  g.add(nose);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    addBox(g, 0.08, 0.85, 0.7, dark, Math.cos(a) * 0.42, Math.sin(a) * 0.42, -1.15, 0, 0, a);
  }
  const flame = glowSprite(isInterceptor ? '#8fd3ff' : '#ff9a3c', 3.6, 'homing');
  flame.position.z = -1.9;
  g.add(flame);
  return g;
}

export function createMortarShellMesh() {
  const g = new THREE.Group();
  addSphere(g, 0.55, lambert(0x2a2d30, { kind: 'metal' }), 0, 0, 0, 1, 1.5, 1, 7);
  addSphere(g, 0.26, basic(0xff8a3c, { toneMapped: false }), 0, 0.55, 0, 1, 1, 1, 6);
  return g;
}


