// Rendering pipeline: procedural HDRI environment lighting, PBR detail maps,
// shadow setup, screen-space contact shadows + AO, aerial perspective,
// temporal anti-aliasing, velocity-based motion blur, bloom, ACES filmic
// tone mapping, FXAA and a light cinematic grade.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------------------
// Procedural PBR detail maps (tileable normal, roughness, and albedo maps)
// ---------------------------------------------------------------------------

export const PBR_PROFILES = {
  paint: { roughness: 0.62, metalness: 0.0, normalScale: 0.35, envMapIntensity: 0.9, repeat: 2 },
  plaster: { roughness: 0.88, metalness: 0.0, normalScale: 0.55, envMapIntensity: 0.6, repeat: 2 },
  concrete: { roughness: 0.9, metalness: 0.0, normalScale: 0.65, envMapIntensity: 0.5, repeat: 3 },
  sand: { roughness: 0.94, metalness: 0.0, normalScale: 0.6, envMapIntensity: 0.45, repeat: 2 },
  snow: { roughness: 0.8, metalness: 0.0, normalScale: 0.55, envMapIntensity: 0.8, repeat: 2 },
  road: { roughness: 0.86, metalness: 0.0, normalScale: 0.7, envMapIntensity: 0.5, repeat: 2 },
  wood: { roughness: 0.74, metalness: 0.0, normalScale: 0.5, envMapIntensity: 0.6, repeat: 2 },
  metal: { roughness: 0.36, metalness: 0.92, normalScale: 0.4, envMapIntensity: 1.3, repeat: 2 },
  gold: { roughness: 0.26, metalness: 0.96, normalScale: 0.35, envMapIntensity: 1.45, repeat: 2 },
  glass: { roughness: 0.06, metalness: 0.25, normalScale: 0.12, envMapIntensity: 1.7, repeat: 1 },
  fabric: { roughness: 0.9, metalness: 0.0, normalScale: 0.45, envMapIntensity: 0.5, repeat: 4 },
  foliage: { roughness: 0.76, metalness: 0.0, normalScale: 0.55, envMapIntensity: 0.5, repeat: 2 },
  fur: { roughness: 0.93, metalness: 0.0, normalScale: 0.5, envMapIntensity: 0.45, repeat: 3 },
  leather: { roughness: 0.68, metalness: 0.0, normalScale: 0.45, envMapIntensity: 0.6, repeat: 2 },
  rubber: { roughness: 0.82, metalness: 0.0, normalScale: 0.4, envMapIntensity: 0.5, repeat: 2 },
};

const FIELD_ALIAS = { glass: 'metal', gold: 'metal', rubber: 'concrete' };

const MAP_SIZE = 128;
const pbrFields = new Map();
const pbrTexCache = new Map();

function hash2(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function vnoise(x, y, px, py, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const x0 = ((xi % px) + px) % px;
  const x1 = (x0 + 1) % px;
  const y0 = ((yi % py) + py) % py;
  const y1 = (y0 + 1) % py;
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  const u = smooth(fx);
  const v = smooth(fy);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(u, v, base, octaves, seed, stretchX = 1, stretchY = 1) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = base;
  for (let o = 0; o < octaves; o++) {
    sum += vnoise(u * freq * stretchX, v * freq * stretchY, freq * stretchX, freq * stretchY, seed + o * 53) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

const FIELD_FUNCS = {
  paint: (u, v) => 0.55 * fbm(u, v, 8, 3, 11) + 0.45 * vnoise(u * 48, v * 48, 48, 48, 99),
  plaster: (u, v) => 0.62 * fbm(u, v, 5, 4, 21) + 0.22 * fbm(u, v, 17, 2, 7) + 0.16 * vnoise(u * 64, v * 64, 64, 64, 3),
  concrete: (u, v) => 0.48 * fbm(u, v, 6, 4, 31) + 0.36 * fbm(u, v, 14, 3, 17) + 0.16 * vnoise(u * 64, v * 64, 64, 64, 9),
  sand: (u, v) => 0.52 * fbm(u, v, 12, 4, 41) + 0.24 * (0.5 + 0.5 * Math.sin((u * 5 + fbm(u, v, 4, 2, 5) * 2) * Math.PI * 2)) + 0.24 * vnoise(u * 64, v * 64, 64, 64, 13),
  snow: (u, v) => 0.68 * fbm(u, v, 6, 4, 51) + 0.2 * fbm(u, v, 18, 2, 77) + 0.12 * vnoise(u * 64, v * 64, 64, 64, 4),
  road: (u, v) => 0.44 * fbm(u, v, 8, 4, 61) + 0.4 * vnoise(u * 64, v * 64, 64, 64, 23) + 0.16 * fbm(u, v, 24, 2, 9),
  wood: (u, v) => 0.58 * fbm(u, v, 3, 3, 71, 1, 4) + 0.42 * Math.abs(Math.sin((v * 6 + fbm(u, v, 4, 2, 73) * 1.6) * Math.PI)),
  metal: (u, v) => 0.5 * fbm(u, v, 4, 3, 83, 1, 10) + 0.3 * fbm(u, v, 9, 2, 85) + 0.2 * vnoise(u * 64, v * 64, 64, 64, 87),
  fabric: (u, v) => 0.42 * (0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 24) * Math.sin(v * Math.PI * 2 * 24)) + 0.4 * fbm(u, v, 16, 2, 81) + 0.18 * vnoise(u * 64, v * 64, 64, 64, 5),
  water: (u, v) => 0.58 * fbm(u, v, 5, 3, 91) + 0.42 * fbm(u, v, 11, 2, 93),
  foliage: (u, v) => 0.5 * fbm(u, v, 10, 3, 101) + 0.5 * vnoise(u * 48, v * 48, 48, 48, 29),
  fur: (u, v) => 0.48 * fbm(u, v, 16, 2, 111, 1, 2) + 0.52 * vnoise(u * 64, v * 64, 64, 64, 31),
  leather: (u, v) => 0.5 * fbm(u, v, 14, 3, 121) + 0.5 * vnoise(u * 56, v * 56, 56, 56, 37),
};

const FIELD_PARAMS = {
  paint: { normal: 3.2, roughLo: 0.82, roughHi: 1.0, albedo: 0.12 },
  plaster: { normal: 9.0, roughLo: 0.82, roughHi: 1.0, albedo: 0.2 },
  concrete: { normal: 10.0, roughLo: 0.8, roughHi: 1.0, albedo: 0.22 },
  sand: { normal: 7.0, roughLo: 0.82, roughHi: 1.0, albedo: 0.16 },
  snow: { normal: 6.0, roughLo: 0.85, roughHi: 1.0, albedo: 0.1 },
  road: { normal: 11.0, roughLo: 0.78, roughHi: 1.0, albedo: 0.24 },
  wood: { normal: 8.0, roughLo: 0.78, roughHi: 1.0, albedo: 0.2 },
  metal: { normal: 4.5, roughLo: 0.7, roughHi: 1.0, albedo: 0.1 },
  fabric: { normal: 6.5, roughLo: 0.82, roughHi: 1.0, albedo: 0.16 },
  water: { normal: 5.5, roughLo: 0.8, roughHi: 1.0, albedo: 0.06 },
  foliage: { normal: 7.0, roughLo: 0.78, roughHi: 1.0, albedo: 0.22 },
  fur: { normal: 7.0, roughLo: 0.82, roughHi: 1.0, albedo: 0.2 },
  leather: { normal: 7.0, roughLo: 0.75, roughHi: 1.0, albedo: 0.18 },
};

function buildField(kind) {
  if (pbrFields.has(kind)) return pbrFields.get(kind);
  const fn = FIELD_FUNCS[kind] || FIELD_FUNCS.paint;
  const n = MAP_SIZE;
  const height = new Float32Array(n * n);
  const rough = new Float32Array(n * n);
  let hMin = Infinity;
  let hMax = -Infinity;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n;
      const v = (y + 0.5) / n;
      const h = fn(u, v);
      height[y * n + x] = h;
      if (h < hMin) hMin = h;
      if (h > hMax) hMax = h;
      rough[y * n + x] = fbm(u, v, 7, 3, 211 + (kind.length * 31), 1, 1) * 0.65 + vnoise(u * 40, v * 40, 40, 40, 223) * 0.35;
    }
  }
  const span = Math.max(1e-5, hMax - hMin);
  for (let i = 0; i < n * n; i++) height[i] = (height[i] - hMin) / span;
  const field = { n, height, rough, kind };
  pbrFields.set(kind, field);
  return field;
}

function makeTexture(data, n, srgb) {
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildBaseMaps(kind) {
  const fieldKind = FIELD_ALIAS[kind] || kind;
  const key = `base:${fieldKind}`;
  if (pbrTexCache.has(key)) return pbrTexCache.get(key);
  const field = buildField(fieldKind);
  const p = FIELD_PARAMS[fieldKind] || FIELD_PARAMS.paint;
  const { n, height, rough } = field;
  const normalData = new Uint8Array(n * n * 4);
  const roughData = new Uint8Array(n * n * 4);
  const albedoData = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    const y0 = (y - 1 + n) % n;
    const y1 = (y + 1) % n;
    for (let x = 0; x < n; x++) {
      const x0 = (x - 1 + n) % n;
      const x1 = (x + 1) % n;
      const i = y * n + x;
      const dx = (height[y * n + x1] - height[y * n + x0]) * p.normal;
      const dy = (height[y1 * n + x] - height[y0 * n + x]) * p.normal;
      const len = Math.hypot(dx, dy, 1);
      const o = i * 4;
      normalData[o] = Math.round((-dx / len * 0.5 + 0.5) * 255);
      normalData[o + 1] = Math.round((-dy / len * 0.5 + 0.5) * 255);
      normalData[o + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
      normalData[o + 3] = 255;
      const rv = Math.round(clamp(lerp(p.roughLo, p.roughHi, rough[i]), 0.2, 1) * 255);
      roughData[o] = rv; roughData[o + 1] = rv; roughData[o + 2] = rv; roughData[o + 3] = 255;
      const av = Math.round(clamp(0.93 + (height[i] - 0.5) * p.albedo * 2 + (rough[i] - 0.5) * p.albedo, 0.7, 1) * 255);
      albedoData[o] = av; albedoData[o + 1] = av; albedoData[o + 2] = av; albedoData[o + 3] = 255;
    }
  }
  const maps = {
    normalMap: makeTexture(normalData, n, false),
    roughnessMap: makeTexture(roughData, n, false),
    map: makeTexture(albedoData, n, true),
  };
  pbrTexCache.set(key, maps);
  return maps;
}

/** Get shared tiling PBR detail maps for a material family. */
export function getPbrMaps(kind = 'paint', repeat = 2, unique = false) {
  const fieldKind = FIELD_ALIAS[kind] || kind;
  const rx = Array.isArray(repeat) ? repeat[0] : repeat;
  const ry = Array.isArray(repeat) ? repeat[1] : repeat;
  const key = `${fieldKind}:${rx}:${ry}`;
  if (!unique && pbrTexCache.has(key)) return pbrTexCache.get(key);
  const base = buildBaseMaps(kind);
  let maps;
  if (rx === 1 && ry === 1) {
    maps = base;
  } else {
    maps = {
      normalMap: base.normalMap.clone(),
      roughnessMap: base.roughnessMap.clone(),
      map: base.map.clone(),
    };
  }
  maps.normalMap.repeat.set(rx, ry);
  maps.roughnessMap.repeat.set(rx, ry);
  maps.map.repeat.set(rx, ry);
  maps.normalMap.needsUpdate = true;
  maps.roughnessMap.needsUpdate = true;
  maps.map.needsUpdate = true;
  if (!unique) pbrTexCache.set(key, maps);
  return maps;
}

export function waterMaps(repeatX = 1, repeatY = 1) {
  const base = buildBaseMaps('water');
  const normalMap = base.normalMap.clone();
  const roughnessMap = base.roughnessMap.clone();
  normalMap.repeat.set(repeatX, repeatY);
  roughnessMap.repeat.set(repeatX, repeatY);
  normalMap.needsUpdate = true;
  roughnessMap.needsUpdate = true;
  return { normalMap, roughnessMap };
}

// ---------------------------------------------------------------------------
// Procedural HDRI sky environment (float equirectangular -> PMREM)
// ---------------------------------------------------------------------------

const envCache = new Map();
let sharedPmrem = null;

function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function envKey(sky, opts) {
  return [sky.top, sky.horizon, sky.sun, (sky.sunDir || []).join(','), sky.stars ?? 0, opts.ground ?? 'auto', opts.gain ?? 1].join('|');
}

function buildEquirect(sky, opts) {
  const W = 256;
  const H = 128;
  const data = new Uint16Array(W * H * 4);
  const top = new THREE.Color(sky.top);
  const hor = new THREE.Color(sky.horizon);
  const sunC = new THREE.Color(sky.sun);
  const ground = new THREE.Color(opts.ground ?? sky.ground ?? 0x5c5148);
  const sunDir = new THREE.Vector3(...(sky.sunDir || [-0.5, 0.2, -0.8])).normalize();
  const gain = opts.gain ?? 1;
  const stars = sky.stars ?? 0;
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    const el = (v - 0.5) * Math.PI;
    const sy = Math.sin(el);
    const ce = Math.cos(el);
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const az = (u - 0.5) * Math.PI * 2;
      const dx = ce * Math.cos(az);
      const dz = ce * Math.sin(az);
      const dy = sy;
      let r;
      let g;
      let b;
      const upF = smoothstep(-0.02, 0.62, dy);
      r = lerp(hor.r * 1.25, top.r * 1.12, upF);
      g = lerp(hor.g * 1.25, top.g * 1.12, upF);
      b = lerp(hor.b * 1.25, top.b * 1.12, upF);
      // warm band on the horizon, matching the sky shader
      const band = Math.exp(-Math.abs(dy) * 11.0) * 0.3;
      r = lerp(r, hor.r * 1.32, band);
      g = lerp(g, hor.g * 1.32, band);
      b = lerp(b, hor.b * 1.32, band);
      // sun glow and HDR disc
      const sd = Math.max(dx * sunDir.x + dy * sunDir.y + dz * sunDir.z, 0);
      const glow = Math.pow(sd, 420) * 42 + Math.pow(sd, 24) * 1.9 + Math.pow(sd, 5) * 0.3;
      r += sunC.r * glow;
      g += sunC.g * glow;
      b += sunC.b * glow;
      // ground bounce below the horizon
      if (dy < 0.01) {
        const gm = smoothstep(0.01, -0.07, dy);
        const gc = 0.34 + 0.22 * smoothstep(-0.9, 0, dy);
        r = lerp(r, ground.r * gc, gm);
        g = lerp(g, ground.g * gc, gm);
        b = lerp(b, ground.b * gc, gm);
      }
      // faint stars up high
      if (stars > 0 && dy > 0.12) {
        const cx = Math.floor((az / (Math.PI * 2) + 0.5) * 220);
        const cy = Math.floor((el / Math.PI + 0.5) * 110);
        const h = hash2(cx, cy, 901);
        if (h > 0.9968) {
          const s = (h - 0.9968) / 0.0032 * stars * 1.8;
          r += s * 0.8; g += s * 0.86; b += s;
        }
      }
      r *= gain; g *= gain; b *= gain;
      const o = (y * W + x) * 4;
      data[o] = THREE.DataUtils.toHalfFloat(r);
      data[o + 1] = THREE.DataUtils.toHalfFloat(g);
      data[o + 2] = THREE.DataUtils.toHalfFloat(b);
      data[o + 3] = THREE.DataUtils.toHalfFloat(1);
    }
  }
  return { data, W, H };
}

/**
 * Build (or reuse) a PMREM environment map from a procedural HDR sky.
 * Returns the cached WebGLRenderTarget whose texture feeds scene.environment.
 */
export function getSkyEnvironment(renderer, sky, opts = {}) {
  const key = envKey(sky, opts);
  if (envCache.has(key)) return envCache.get(key);
  const { data, W, H } = buildEquirect(sky, opts);
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  if (!sharedPmrem) {
    sharedPmrem = new THREE.PMREMGenerator(renderer);
    sharedPmrem.compileEquirectangularShader();
  }
  const target = sharedPmrem.fromEquirectangular(tex);
  tex.dispose();
  envCache.set(key, target);
  return target;
}

/** Apply environment lighting and aerial-perspective settings to a scene. */
export function applySceneEnvironment(scene, renderer, sky, fog, opts = {}) {
  const env = getSkyEnvironment(renderer, sky, opts);
  scene.environment = env.texture;
  scene.environmentIntensity = opts.intensity ?? 0.8;
  scene.userData.envTarget = env;
  scene.userData.atmosphere = fog ? {
    color: new THREE.Color(fog.color),
    near: fog.near,
    far: fog.far,
    sunColor: new THREE.Color(sky.sun),
    sunDir: new THREE.Vector3(...(sky.sunDir || [-0.5, 0.2, -0.8])).normalize(),
    strength: fog.strength ?? 0.6,
  } : null;
  scene.fog = null;
}

// ---------------------------------------------------------------------------
// Shadow setup
// ---------------------------------------------------------------------------

export function configureSunShadow(light, { mapSize = 2048, extent = 110, near = 20, far = 620 } = {}) {
  light.castShadow = true;
  light.shadow.mapSize.set(mapSize, mapSize);
  light.shadow.bias = -0.0005;
  light.shadow.normalBias = 0.09;
  light.shadow.radius = 2;
  const cam = light.shadow.camera;
  cam.left = -extent; cam.right = extent; cam.top = extent; cam.bottom = -extent;
  cam.near = near; cam.far = far;
  cam.updateProjectionMatrix();
}

// ---------------------------------------------------------------------------
// Post-processing shaders
// ---------------------------------------------------------------------------

const FS_VERT = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const AO_ATMOS_FRAG = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tColor;
  uniform sampler2D tDepth;
  uniform mat4 uInvProj;
  uniform mat4 uProj;
  uniform mat4 uCamWorld;
  uniform vec3 uCamPos;
  uniform vec2 uResolution;
  uniform float uNear;
  uniform float uFar;
  uniform float uProjScale;
  uniform vec3 uLightDirView;
  uniform vec3 uSunDirWorld;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uFogStrength;
  uniform float uLocalFog;
  uniform float uAOStrength;
  uniform float uContactStrength;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  vec3 viewPosAt(vec2 uv, out float depth) {
    depth = texture2D(tDepth, uv).x;
    vec4 ndc = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 p = uInvProj * ndc;
    return p.xyz / p.w;
  }

  void main() {
    float depth;
    vec3 vp = viewPosAt(vUv, depth);
    vec3 col = texture2D(tColor, vUv).rgb;
    if (depth >= 0.99999) {
      gl_FragColor = vec4(col, 1.0);
      return;
    }

    vec3 n = normalize(cross(dFdx(vp), dFdy(vp)));
    if (n.z < 0.0) n = -n;

    float dist = length(vp);
    float worldPerPixel = max(0.0005, -vp.z / max(1.0, uProjScale));

    // Screen-space ambient occlusion (spiral taps around the pixel).
    float aoRadius = 1.7;
    float radiusPx = clamp(aoRadius / worldPerPixel, 2.0, 30.0);
    float rot = hash12(gl_FragCoord.xy) * 6.2831853;
    float occ = 0.0;
    for (int i = 0; i < 8; i++) {
      float fi = float(i) + 0.5;
      float ang = fi * 2.3999632 + rot;
      float rr = sqrt(fi / 8.0) * radiusPx;
      vec2 uv2 = vUv + vec2(cos(ang), sin(ang)) * rr / uResolution;
      float d2;
      vec3 sp = viewPosAt(uv2, d2);
      if (d2 >= 0.99999) continue;
      vec3 diff = sp - vp;
      float dl = length(diff);
      if (dl < 0.02 || dl > aoRadius * 3.5) continue;
      float nd = dot(diff / dl, n);
      occ += smoothstep(0.08, 0.65, nd) * (1.0 - smoothstep(aoRadius * 0.9, aoRadius * 3.5, dl));
    }
    float ao = 1.0 - clamp(occ * 0.4 * uAOStrength, 0.0, 0.72);

    // Screen-space contact shadows: march from the surface toward the sun.
    float contact = 1.0;
    if (uContactStrength > 0.001) {
      float jitter = hash12(gl_FragCoord.xy + 7.3);
      float tRay = 0.32 + jitter * 0.3;
      for (int i = 0; i < 9; i++) {
        vec3 p = vp + uLightDirView * tRay;
        vec4 clip = uProj * vec4(p, 1.0);
        if (clip.w <= 0.001) break;
        vec2 uv2 = clip.xy / clip.w * 0.5 + 0.5;
        if (uv2.x < 0.0 || uv2.x > 1.0 || uv2.y < 0.0 || uv2.y > 1.0) break;
        float d2 = texture2D(tDepth, uv2).x;
        if (d2 < 0.99999) {
          float sz = (uNear * uFar) / ((uFar - uNear) * d2 - uFar);
          float dz = sz - p.z;
          if (dz > 0.14 + tRay * 0.05 && dz < 7.0 + tRay) {
            contact = 0.0;
            break;
          }
        }
        tRay *= 1.42;
        if (tRay > 42.0) break;
      }
    }
    col *= ao * mix(1.0, 0.5, (1.0 - contact) * uContactStrength);

    // Aerial perspective with sun in-scattering, plus dense local fog pockets.
    if (uFogStrength > 0.001 || uLocalFog > 0.001) {
      vec3 worldPos = (uCamWorld * vec4(vp, 1.0)).xyz;
      vec3 wdir = normalize(worldPos - uCamPos);
      float fogF = clamp((dist - uFogNear) / max(1.0, uFogFar - uFogNear), 0.0, 1.0);
      float sunScatter = pow(max(dot(wdir, uSunDirWorld), 0.0), 5.0);
      vec3 fogCol = uFogColor * 1.05 + uSunColor * sunScatter * 0.5;
      float local = uLocalFog * (1.0 - exp(-dist * 0.03));
      vec3 mistCol = uFogColor * 1.7 + vec3(0.025, 0.032, 0.055);
      float totalF = clamp(max(fogF * uFogStrength, local * 0.94), 0.0, 0.97);
      col = mix(col, mix(fogCol, mistCol, smoothstep(0.0, 1.0, local)), totalF);
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

const TAA_FRAG = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tCurrent;
  uniform sampler2D tHistory;
  uniform sampler2D tDepth;
  uniform mat4 uInvVP;
  uniform mat4 uPrevVP;
  uniform vec2 uResolution;
  uniform float uBlend;
  uniform float uReset;

  vec3 toYCoCg(vec3 c) {
    return vec3(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * c.r - 0.5 * c.b, -0.25 * c.r + 0.5 * c.g - 0.25 * c.b);
  }
  vec3 fromYCoCg(vec3 c) {
    return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z);
  }

  void main() {
    vec3 cur = texture2D(tCurrent, vUv).rgb;
    if (uReset > 0.5) {
      gl_FragColor = vec4(cur, 1.0);
      return;
    }
    float d = texture2D(tDepth, vUv).x;
    vec4 ndc = vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    vec4 wp = uInvVP * ndc;
    vec3 world = wp.xyz / wp.w;
    vec4 pc = uPrevVP * vec4(world, 1.0);
    vec2 prevUv = (pc.xy / max(pc.w, 1e-5)) * 0.5 + 0.5;
    bool valid = pc.w > 0.0 && prevUv.x >= 0.0 && prevUv.x <= 1.0 && prevUv.y >= 0.0 && prevUv.y <= 1.0;
    vec3 hist = texture2D(tHistory, prevUv).rgb;

    vec2 px = 1.0 / uResolution;
    vec3 m1 = vec3(0.0);
    vec3 m2 = vec3(0.0);
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 c = toYCoCg(texture2D(tCurrent, vUv + vec2(float(x), float(y)) * px).rgb);
        m1 += c;
        m2 += c * c;
      }
    }
    vec3 mean = m1 / 9.0;
    vec3 sigma = sqrt(max(m2 / 9.0 - mean * mean, 0.0));
    vec3 h = toYCoCg(hist);
    h = clamp(h, mean - sigma * 1.35, mean + sigma * 1.35);
    hist = fromYCoCg(h);

    float move = length(prevUv - vUv);
    float alpha = valid ? clamp(uBlend + move * 3.0, uBlend, 0.6) : 1.0;
    gl_FragColor = vec4(mix(hist, cur, alpha), 1.0);
  }
`;

const MOTION_BLUR_FRAG = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tColor;
  uniform sampler2D tDepth;
  uniform mat4 uInvVP;
  uniform mat4 uPrevVP;
  uniform vec2 uResolution;
  uniform float uScale;
  uniform float uMaxPx;
  uniform float uNear;
  uniform float uFar;
  uniform float uReset;

  void main() {
    vec3 center = texture2D(tColor, vUv).rgb;
    if (uReset > 0.5) {
      gl_FragColor = vec4(center, 1.0);
      return;
    }
    float d = texture2D(tDepth, vUv).x;
    // Foreground rig / chase-view geometry is locked to the camera: no camera-motion blur.
    float viewZ = (uNear * uFar) / ((uFar - uNear) * d - uFar);
    if (d < 0.99999 && -viewZ < 38.0) {
      gl_FragColor = vec4(center, 1.0);
      return;
    }
    vec4 ndc = vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    vec4 wp = uInvVP * ndc;
    vec3 world = wp.xyz / wp.w;
    vec4 pc = uPrevVP * vec4(world, 1.0);
    if (pc.w <= 0.0) {
      gl_FragColor = vec4(center, 1.0);
      return;
    }
    vec2 prevUv = (pc.xy / pc.w) * 0.5 + 0.5;
    vec2 vel = (vUv - prevUv) * uResolution;
    float speed = length(vel);
    if (speed < 0.35) {
      gl_FragColor = vec4(center, 1.0);
      return;
    }
    vel *= (min(speed, uMaxPx) / speed) * uScale;
    if (length(vel) < 0.4) {
      gl_FragColor = vec4(center, 1.0);
      return;
    }
    float rot = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      float t = (float(i) + rot) / 8.0 - 0.5;
      vec2 uv2 = vUv + vel * t / uResolution;
      acc += texture2D(tColor, uv2).rgb;
    }
    gl_FragColor = vec4(acc / 8.0, 1.0);
  }
`;

const COPY_FRAG = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tDiffuse;
  void main() { gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb, 1.0); }
`;

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uVignette: { value: 0.3 },
    uGrain: { value: 0.02 },
    uChroma: { value: 0.0022 },
    uContrast: { value: 0.14 },
    uSaturation: { value: 1.1 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uResolution;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uChroma;
    uniform float uContrast;
    uniform float uSaturation;
    float hash(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 dir = c * r2 * uChroma * 4.0;
      vec3 col = vec3(
        texture2D(tDiffuse, vUv - dir).r,
        texture2D(tDiffuse, vUv).g,
        texture2D(tDiffuse, vUv + dir).b
      );
      // Gentle filmic contrast and saturation lift after AgX.
      col = mix(col, col * col * (3.0 - 2.0 * col), uContrast);
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      float vig = smoothstep(0.92, 0.18, r2 * 1.95);
      col *= mix(1.0, vig, uVignette);
      float n = hash(vUv * uResolution + fract(uTime) * 137.0) - 0.5;
      col += n * uGrain;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

// ---------------------------------------------------------------------------
// Scene + temporal post-processing pass
// ---------------------------------------------------------------------------

const HALTON = (() => {
  const out = [];
  const halton = (i, base) => {
    let f = 1;
    let r = 0;
    let n = i;
    while (n > 0) {
      f /= base;
      r += f * (n % base);
      n = Math.floor(n / base);
    }
    return r;
  };
  for (let i = 0; i < 16; i++) out.push([halton(i + 1, 2), halton(i + 1, 3)]);
  return out;
})();

class ScenePostPass extends Pass {
  constructor(renderer, width, height) {
    super();
    this.renderer = renderer;
    this.needsSwap = true;
    this.width = Math.max(2, width);
    this.height = Math.max(2, height);
    this.scene = null;
    this.camera = null;

    this.sceneRT = this.makeSceneRT(this.width, this.height);
    this.aoRT = this.makeRT(this.width, this.height);
    this.histA = this.makeRT(this.width, this.height);
    this.histB = this.makeRT(this.width, this.height);
    this.mbRT = this.makeRT(this.width, this.height);
    this.histRead = this.histA;
    this.histWrite = this.histB;

    this.quad = new FullScreenQuad(null);

    this.aoMat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: null }, tDepth: { value: null },
        uInvProj: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uNear: { value: 0.2 }, uFar: { value: 4200 }, uProjScale: { value: 500 },
        uLightDirView: { value: new THREE.Vector3(0, 1, 0) },
        uSunDirWorld: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color(1, 1, 1) },
        uFogColor: { value: new THREE.Color(0.5, 0.5, 0.5) },
        uFogNear: { value: 150 }, uFogFar: { value: 1500 }, uFogStrength: { value: 0 }, uLocalFog: { value: 0 },
        uAOStrength: { value: 1.0 }, uContactStrength: { value: 1.0 },
      },
      vertexShader: FS_VERT,
      fragmentShader: AO_ATMOS_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.taaMat = new THREE.ShaderMaterial({
      uniforms: {
        tCurrent: { value: null }, tHistory: { value: null }, tDepth: { value: null },
        uInvVP: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uBlend: { value: 0.1 }, uReset: { value: 1 },
      },
      vertexShader: FS_VERT,
      fragmentShader: TAA_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.mbMat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: null }, tDepth: { value: null },
        uInvVP: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uScale: { value: 0.5 }, uMaxPx: { value: 22 }, uNear: { value: 0.2 }, uFar: { value: 4200 }, uReset: { value: 0 },
      },
      vertexShader: FS_VERT,
      fragmentShader: MOTION_BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.copyMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: FS_VERT,
      fragmentShader: COPY_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.forceReset = true;
    this.frame = 0;
    this.prevVP = new THREE.Matrix4();
    this.curVP = new THREE.Matrix4();
    this.invVP = new THREE.Matrix4();
    this.prevCamPos = new THREE.Vector3();
    this.prevForward = new THREE.Vector3(0, 0, -1);
    this.prevProj00 = 0;
    this.prevAspect = 0;
    this.havePrev = false;
    this.quality = { ao: 1.0, contact: 1.0, mb: 0.5 };
  }

  makeRT(w, h) {
    const rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    });
    rt.texture.name = 'sb.rt';
    return rt;
  }

  makeSceneRT(w, h) {
    const rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      generateMipmaps: false,
    });
    const depth = new THREE.DepthTexture(w, h);
    depth.minFilter = THREE.NearestFilter;
    depth.magFilter = THREE.NearestFilter;
    rt.depthTexture = depth;
    rt.texture.name = 'sb.scene';
    return rt;
  }

  setSize(width, height) {
    const w = Math.max(2, Math.floor(width));
    const h = Math.max(2, Math.floor(height));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.sceneRT.setSize(w, h);
    this.aoRT.setSize(w, h);
    this.histA.setSize(w, h);
    this.histB.setSize(w, h);
    this.mbRT.setSize(w, h);
    this.aoMat.uniforms.uResolution.value.set(w, h);
    this.taaMat.uniforms.uResolution.value.set(w, h);
    this.mbMat.uniforms.uResolution.value.set(w, h);
    this.resetHistory();
  }

  resetHistory() {
    this.forceReset = true;
    this.havePrev = false;
  }

  dispose() {
    for (const rt of [this.sceneRT, this.aoRT, this.histA, this.histB, this.mbRT]) rt.dispose();
    for (const m of [this.aoMat, this.taaMat, this.mbMat, this.copyMat]) m.dispose();
    this.quad.dispose();
  }

  render(renderer, writeBuffer, readBuffer) {
    const scene = this.scene;
    const camera = this.camera;
    if (!scene || !camera) {
      this.copyMat.uniforms.tDiffuse.value = readBuffer.texture;
      this.quad.material = this.copyMat;
      renderer.setRenderTarget(writeBuffer);
      this.quad.render(renderer);
      return;
    }
    const W = this.width;
    const H = this.height;
    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();

    // Unjittered projection and view-projection matrices.
    const proj = _proj.copy(camera.projectionMatrix);
    const invProj = _invProj.copy(proj).invert();
    const curVP = this.curVP.multiplyMatrices(proj, camera.matrixWorldInverse);
    const invVP = this.invVP.copy(curVP).invert();

    // Detect cuts/teleports so history and motion blur never smear across them.
    const camPos = camera.position;
    const forward = _v1.set(0, 0, -1).applyQuaternion(camera.quaternion);
    let reset = this.forceReset || !this.havePrev;
    if (!reset) {
      if (camPos.distanceTo(this.prevCamPos) > 32) reset = true;
      else if (forward.dot(this.prevForward) < 0.8) reset = true;
      else if (Math.abs(proj.elements[0] - this.prevProj00) > 1e-3) reset = true;
      else if (Math.abs(camera.aspect - this.prevAspect) > 1e-4) reset = true;
    }
    this.forceReset = false;

    // --- 1. Scene render at jittered projection into an HDR target ---
    const j = HALTON[this.frame % HALTON.length];
    this.frame++;
    camera.projectionMatrix.elements[8] += (j[0] - 0.5) * 2.0 / W;
    camera.projectionMatrix.elements[9] += (j[1] - 0.5) * 2.0 / H;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    renderer.setRenderTarget(this.sceneRT);
    renderer.clear(true, true, true);
    renderer.render(scene, camera);
    camera.projectionMatrix.copy(proj);
    camera.projectionMatrixInverse.copy(invProj);

    // --- 2. AO, contact shadows, and aerial perspective ---
    const atmo = scene.userData.atmosphere;
    const au = this.aoMat.uniforms;
    au.tColor.value = this.sceneRT.texture;
    au.tDepth.value = this.sceneRT.depthTexture;
    au.uInvProj.value.copy(invProj);
    au.uProj.value.copy(proj);
    au.uCamWorld.value.copy(camera.matrixWorld);
    au.uCamPos.value.copy(camPos);
    au.uResolution.value.set(W, H);
    au.uNear.value = camera.near;
    au.uFar.value = camera.far;
    au.uProjScale.value = H * 0.5 * proj.elements[5];
    if (atmo) {
      au.uSunDirWorld.value.copy(atmo.sunDir);
      au.uSunColor.value.copy(atmo.sunColor);
      au.uFogColor.value.copy(atmo.color);
      au.uFogNear.value = atmo.near;
      au.uFogFar.value = atmo.far;
      au.uFogStrength.value = atmo.strength;
      au.uLocalFog.value = atmo.localFog || 0;
    } else {
      au.uFogStrength.value = 0;
      au.uLocalFog.value = 0;
    }
    if (scene.userData.lightDir) _sunDir.copy(scene.userData.lightDir);
    else if (atmo) _sunDir.copy(atmo.sunDir);
    else _sunDir.set(0, 1, 0);
    au.uLightDirView.value.copy(_sunDir).transformDirection(camera.matrixWorldInverse);
    au.uAOStrength.value = this.quality.ao;
    au.uContactStrength.value = this.quality.contact;
    this.quad.material = this.aoMat;
    renderer.setRenderTarget(this.aoRT);
    this.quad.render(renderer);

    // --- 3. Temporal anti-aliasing ---
    const tu = this.taaMat.uniforms;
    tu.tCurrent.value = this.aoRT.texture;
    tu.tHistory.value = this.histRead.texture;
    tu.tDepth.value = this.sceneRT.depthTexture;
    tu.uInvVP.value.copy(invVP);
    tu.uPrevVP.value.copy(this.prevVP);
    tu.uReset.value = reset ? 1 : 0;
    this.quad.material = this.taaMat;
    renderer.setRenderTarget(this.histWrite);
    this.quad.render(renderer);
    const tmp = this.histRead;
    this.histRead = this.histWrite;
    this.histWrite = tmp;

    // --- 4. Velocity-based motion blur (camera reprojection) ---
    const mu = this.mbMat.uniforms;
    mu.tColor.value = this.histRead.texture;
    mu.tDepth.value = this.sceneRT.depthTexture;
    mu.uInvVP.value.copy(invVP);
    mu.uPrevVP.value.copy(this.prevVP);
    mu.uReset.value = reset ? 1 : 0;
    mu.uScale.value = this.quality.mb;
    mu.uNear.value = camera.near;
    mu.uFar.value = camera.far;
    this.quad.material = this.mbMat;
    renderer.setRenderTarget(this.mbRT);
    this.quad.render(renderer);

    // --- 5. Hand the resolved HDR frame to the composer ---
    this.copyMat.uniforms.tDiffuse.value = this.mbRT.texture;
    this.quad.material = this.copyMat;
    renderer.setRenderTarget(writeBuffer);
    this.quad.render(renderer);

    this.prevVP.copy(curVP);
    this.prevCamPos.copy(camPos);
    this.prevForward.copy(forward);
    this.prevProj00 = proj.elements[0];
    this.prevAspect = camera.aspect;
    this.havePrev = true;
  }
}

const _proj = new THREE.Matrix4();
const _invProj = new THREE.Matrix4();
const _v1 = new THREE.Vector3();
const _sunDir = new THREE.Vector3();
const _focus = new THREE.Vector3();
const _lightDir = new THREE.Vector3();

export class RenderPipeline {
  constructor(renderer) {
    this.renderer = renderer;
    const size = renderer.getSize(new THREE.Vector2());
    this.cssW = Math.max(2, size.x);
    this.cssH = Math.max(2, size.y);
    this.basePR = renderer.getPixelRatio();
    this.qualityScale = 1;

    this.composer = new EffectComposer(renderer);
    this.scenePass = new ScenePostPass(renderer, this.cssW * this.basePR, this.cssH * this.basePR);
    this.composer.addPass(this.scenePass);

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(this.cssW, this.cssH), 0.11, 0.3, 1.35);
    this.composer.addPass(this.bloomPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.fxaaPass = new FXAAPass();
    this.composer.addPass(this.fxaaPass);

    this.gradePass = new ShaderPass(GradeShader);
    this.composer.addPass(this.gradePass);

    this.scene = null;
    this.camera = null;
    this._prepScene = null;

    // Adaptive resolution state.
    this._lastNow = 0;
    this._avgMs = 16.7;
    this._lastAdjust = 0;
    this._startedAt = 0;
    this._lowFrames = 0;
    this._highFrames = 0;
    this._lastShadowScan = 0;
  }

  resetHistory() {
    this.scenePass.resetHistory();
  }

  resize(width, height, devicePixelRatio = 1) {
    const w = Math.max(2, Math.floor(width));
    const h = Math.max(2, Math.floor(height));
    this.cssW = w;
    this.cssH = h;
    // Cap internal resolution (~1920x1200 equivalent) to keep the HDR pipeline fast.
    const maxPixels = 1920 * 1200;
    const cappedPR = Math.sqrt(maxPixels / Math.max(1, w * h));
    const basePR = Math.max(0.6, Math.min(devicePixelRatio || 1, 2, cappedPR));
    this.basePR = basePR;
    this.renderer.setPixelRatio(basePR);
    this.renderer.setSize(w, h, false);
    this.applyInternalSize();
  }

  applyInternalSize() {
    this.composer.setPixelRatio(this.basePR * this.qualityScale);
    this.composer.setSize(this.cssW, this.cssH);
    this.gradePass.uniforms.uResolution.value.set(this.cssW * this.basePR * this.qualityScale, this.cssH * this.basePR * this.qualityScale);
    this.scenePass.resetHistory();
  }

  /** Give every lit mesh shadow flags; new dynamic objects are picked up incrementally. */
  tagShadows(obj) {
    let added = 0;
    obj.traverse((o) => {
      if (!o.isMesh || !o.material || o.userData.shadowReady) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const lit = mats.some((m) => (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) && !m.transparent && m.visible !== false);
      o.castShadow = lit && !o.userData.noCastShadow;
      o.receiveShadow = lit;
      if (o.isInstancedMesh && lit) {
        o.frustumCulled = true;
        o.computeBoundingSphere?.();
      }
      o.userData.shadowReady = true;
      added++;
    });
    return added;
  }

  refreshDynamicShadows(scene) {
    const n = this.tagShadows(scene);
    if (n > 0) this.scenePass.resetHistory();
  }

  /** Mark the current scene as new: refresh shadows and reset temporal history. */
  prepareScene(scene) {
    this.tagShadows(scene);
    this.scenePass.resetHistory();
    this._startedAt = 0;
    this._lowFrames = 0;
    this._highFrames = 0;
    this._lastShadowScan = 0;
  }

  updateShadow(scene, camera) {
    const light = scene.userData.sunLight;
    if (!light) return;
    const dir = scene.userData.sunDir || _lightDir.set(0, 1, 0);
    const extent = scene.userData.shadowExtent || 115;
    const cam = light.shadow.camera;
    let lightDist = 240;
    if (extent > 200) {
      // Wide overview shots (city flyover): center on the city and widen the depth range.
      _focus.set(0, 15, 0);
      lightDist = 430;
    } else {
      camera.getWorldDirection(_v1);
      _focus.copy(camera.position).addScaledVector(_v1, extent * 0.28);
      _focus.y = Math.min(Math.max(_focus.y, 0), 60);
    }
    if (light.userData.snapExtent !== extent) {
      cam.left = -extent; cam.right = extent; cam.top = extent; cam.bottom = -extent;
      cam.near = 20;
      cam.far = extent > 200 ? 1000 : 640;
      cam.updateProjectionMatrix();
      light.userData.snapExtent = extent;
    }
    light.target.position.copy(_focus);
    light.position.copy(_focus).addScaledVector(dir, lightDist);
    light.target.updateMatrixWorld();
  }

  render(scene, camera, opts = {}) {
    const now = performance.now();
    // Adaptive internal resolution: drop scale when frame time stays high, recover when idle.
    if (this._startedAt === 0) this._startedAt = now;
    if (this._lastNow > 0) {
      const delta = now - this._lastNow;
      if (delta > 0 && delta < 500) this._avgMs = lerp(this._avgMs, delta, 0.06);
    }
    this._lastNow = now;
    if (now - this._startedAt > 1500 && now - this._lastAdjust > 900) {
      if (this._avgMs > 24 && this.qualityScale > 0.6) {
        this._lowFrames++;
        this._highFrames = 0;
        if (this._lowFrames >= 2) {
          this.qualityScale = Math.max(0.6, this.qualityScale - 0.1);
          this._lowFrames = 0;
          this._lastAdjust = now;
          this.applyInternalSize();
        }
      } else if (this._avgMs < 17 && this.qualityScale < 0.999) {
        this._highFrames++;
        this._lowFrames = 0;
        if (this._highFrames >= 4) {
          this.qualityScale = Math.min(1, this.qualityScale + 0.08);
          this._highFrames = 0;
          this._lastAdjust = now;
          this.applyInternalSize();
        }
      } else {
        this._lowFrames = 0;
        this._highFrames = 0;
      }
    }

    if (this._prepScene !== scene || opts.prepare) {
      this.prepareScene(scene);
      this._prepScene = scene;
    } else if (now - this._lastShadowScan > 250) {
      // Pick up enemies, pickups, and projectiles spawned during play.
      this._lastShadowScan = now;
      this.refreshDynamicShadows(scene);
    }
    scene.userData.shadowExtent = opts.shadowExtent ?? (scene.userData.shadowExtent || 115);
    this.updateShadow(scene, camera);

    const pass = this.scenePass;
    pass.scene = scene;
    pass.camera = camera;
    this.gradePass.uniforms.uTime.value += opts.dt || 0.016;
    this.composer.render(opts.dt || 0.016);
  }
}
