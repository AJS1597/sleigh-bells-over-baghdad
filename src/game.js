import * as THREE from 'three';
import {
  CITIES, CITY_ORDER, FLIGHT, WEAPONS, REINDEER, TOTAL_SPEED_WEIGHT, TOTAL_STEER_WEIGHT,
  ENEMIES, DOGFIGHT, HOMING, SCORING, RADIO, SETTINGS_DEFAULTS, ICE_DRIFT, TRAIN_RADIO, DOME_CINE,
  HANGAR, FINALE,
} from './config.js';
import { UI } from './ui.js';
import { AudioEngine } from './audio.js';
import {
  buildNorthPole, buildBifrost, buildCity, buildIceDrift, buildHangar, buildFinale, disposeScene, CITY_LAYOUTS,
} from './world.js';
import { RenderPipeline } from './render.js';
import * as Models from './models.js';

const FIXED = 1 / 60;
const SAVE_KEY = 'sleigh-bells-save-v1';
const UP = new THREE.Vector3(0, 1, 0);
const GROUND_TYPES = new Set(['rpg', 'mortar', 'aa', 'missile', 'battery']);
const PART_HP = {
  fighter: { hull: 100, wingL: 50, wingR: 50, engine: 60, tail: 40 },
  rpg: { hull: 75, weapon: 25 },
  mortar: { hull: 100, weapon: 50 },
  drone: { hull: 75 },
  aa: { hull: 100, weapon: 50 },
  missile: { hull: 125, weapon: 50 },
  battery: { hull: 200, podL: 60, podR: 60 },
};
const LOCK_Y = { fighter: 0, rpg: 2.7, mortar: 2.7, drone: 0, aa: 3.3, missile: 3.4, battery: 5.2 };
const HIT_RADIUS = { fighter: 5.6, rpg: 5.0, mortar: 5.0, drone: 3.0, aa: 6.0, missile: 6.0, battery: 8.6 };
const CONF_COLORS = [0xff5a4f, 0x58d68d, 0xffd166, 0x5dade2, 0xff8fb1, 0xffffff];
const CHEER_COLORS = [0xffd166, 0xff5a4f, 0x58d68d, 0x5dade2, 0xffffff, 0xff8fb1];
const KONAMI_BASE = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight'];
const KONAMI_SEQ = [...KONAMI_BASE, 'KeyB', 'KeyA'];
// Dev/testing variant: B and A are swapped at the end, so the ice drift run can be triggered on its own.
const KONAMI_SWAP_SEQ = [...KONAMI_BASE, 'KeyA', 'KeyB'];
// Testing variant: the whole Konami code entered backwards plays the finale on the title screen.
const KONAMI_REVERSE_SEQ = [...KONAMI_SEQ].reverse();
const ICE_MIST = { color: new THREE.Color(0xa8bcd8), near: 5, far: 105, strength: 0.92 };
const FINALE_SKY_X = [-104, 0, 104];
const FINALE_FLAG_POS = { x: 0, y: 80, z: -58 };
const FINALE_STAR_POS = { x: 0, y: 82, z: -66 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const fmt = (n) => Number(n).toLocaleString('en-US');
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

function approachAngle(cur, target, maxDelta) {
  let d = target - cur;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  if (Math.abs(d) <= maxDelta) return target;
  return cur + Math.sign(d) * maxDelta;
}

function wrapAngle(a) {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

function distPointSegmentSq(p, a, b) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z;
  const lenSq = abx * abx + aby * aby + abz * abz;
  let t = lenSq > 1e-8 ? (apx * abx + apy * aby + apz * abz) / lenSq : 0;
  t = clamp(t, 0, 1);
  const dx = apx - abx * t, dy = apy - aby * t, dz = apz - abz * t;
  return dx * dx + dy * dy + dz * dz;
}

function defaultSave() {
  return {
    version: 1,
    completed: { baghdad: false, fallujah: false, telAviv: false },
    unlocked: { baghdad: true, fallujah: false, telAviv: false },
    best: {},
    campaignComplete: false,
    launchSeen: false,
    trainWon: false,
    settings: { ...SETTINGS_DEFAULTS },
  };
}

function sanitizeSave(raw) {
  const base = defaultSave();
  if (!raw || typeof raw !== 'object') return base;
  const s = { ...base, ...raw };
  s.completed = { ...base.completed, ...(raw.completed || {}) };
  s.unlocked = { ...base.unlocked, ...(raw.unlocked || {}) };
  s.best = {};
  if (raw.best && typeof raw.best === 'object') {
    for (const id of CITY_ORDER) {
      const b = raw.best[id];
      if (b && typeof b.score === 'number' && isFinite(b.score)) {
        s.best[id] = { score: Math.max(0, Math.round(b.score)), stars: clamp(Math.round(b.stars || 1), 1, 3), time: Math.max(0, Number(b.time) || 0) };
      }
    }
  }
  s.settings = { ...SETTINGS_DEFAULTS, ...(raw.settings || {}) };
  s.settings.volume = clamp(Number(s.settings.volume) || 0, 0, 100);
  s.settings.sensitivity = clamp(Number(s.settings.sensitivity) || 1, 0.4, 2);
  s.settings.invertY = !!s.settings.invertY;
  s.campaignComplete = !!s.campaignComplete;
  s.launchSeen = !!s.launchSeen;
  s.trainWon = !!s.trainWon;
  // Keep unlocks consistent with completed cities.
  if (s.completed.baghdad) s.unlocked.fallujah = true;
  if (s.completed.fallujah) s.unlocked.telAviv = true;
  s.unlocked.baghdad = true;
  if (s.campaignComplete) s.unlocked = { baghdad: true, fallujah: true, telAviv: true };
  return s;
}

export class Game {
  constructor({ canvas, uiRoot, hud, fade, tooltip }) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1230);
    this.camera = new THREE.PerspectiveCamera(FLIGHT.fovReins, window.innerWidth / window.innerHeight, 0.35, 4200);
    this.scene.add(this.camera);
    this.pipeline = new RenderPipeline(this.renderer);
    this.sceneDirty = true;

    this.audio = new AudioEngine();
    this.save = this.loadSave();
    this.settings = { ...this.save.settings };
    this.state = 'loading';
    this.transitioning = false;
    this.time = 0;
    this.lastNow = performance.now();
    this.accumulator = 0;
    this.session = { baghdadStarted: false };
    this.debugMode = false;
    this.lockRequired = false;
    this.pointerLockSupported = typeof canvas.requestPointerLock === 'function';
    this.locked = false;
    this.expectUnlock = false;
    this.keys = new Set();
    this.mouseStick = { x: 0, y: 0 };
    this.touchStick = { x: 0, y: 0 };
    this.touchThrottle = null;
    this.fallbackMouse = { x: 0, y: 0 };
    this.firing = false;
    this.view = 'reins';
    this.shake = 0;
    this.menuAngle = 0;
    this.briefAngle = 0.4;
    this.noPointerFallback = false;

    // Shared rendering resources (never disposed between scenes).
    this.tracerGeo = new THREE.BoxGeometry(0.22, 0.22, 1);
    this.tracerGeo.userData.shared = true;
    this.particleGeo = new THREE.IcosahedronGeometry(0.3, 0);
    this.particleGeo.userData.shared = true;
    this.particleBoxGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
    this.particleBoxGeo.userData.shared = true;
    this.tracerMats = {};
    for (const [key, color] of [['blaster', 0xfff3d0], ['enemy', 0xffa24a], ['rpg', 0xff6a3d]]) {
      const m = new THREE.MeshBasicMaterial({ color, toneMapped: false });
      m.userData.shared = true;
      this.tracerMats[key] = m;
    }
    this.particleMats = new Map();
    this.flashMats = new Map();
    this.warnGeo = new THREE.TorusGeometry(28, 0.55, 6, 40);
    this.warnGeo.userData.shared = true;
    this.warnMat = new THREE.MeshBasicMaterial({ color: 0xff4a3f, transparent: true, opacity: 0.65, depthWrite: false, toneMapped: false });
    this.warnMat.userData.shared = true;

    this.initFields();

    this.ui = new UI({
      uiRoot, hud, fade, tooltip,
      callbacks: {
        onAction: (action, dataset) => this.onAction(action, dataset),
        onEscape: (screen) => this.onEscape(screen),
        onHover: () => this.audio.uiHover(),
        onClick: () => { this.ensureAudio(); this.audio.uiClick(); },
        onSettingChange: (key, value) => this.onSettingChange(key, value),
        onTouchStick: (x, y) => { this.touchStick.x = x; this.touchStick.y = y; },
        onTouchThrottle: (value) => { if (this.state === 'playing') this.touchThrottle = value; },
        onTouchAction: (action, phase) => this.onTouchAction(action, phase),
        onIceSteer: (v) => { if (this.ice) this.ice.touchSteer = clamp(v, -1, 1); },
        onIceHandbrake: (on) => { if (this.ice) this.ice.touchHandbrake = !!on; },
      },
    });
    this.ui.settings = { ...this.settings };
    this.ui.setTouchMode(window.matchMedia('(pointer: coarse)').matches);

    this.bindInput();
    this.exposeDebugApi();
    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  initFields() {
    this.cityId = null;
    this.city = null;
    this.cityWorld = null;
    this.root = null;
    this.northPole = null;
    this.bifrost = null;
    this.rig = null;
    this.player = null;
    this.team = null;
    this.enemies = [];
    this.enemyShots = [];
    this.homing = [];
    this.playerBullets = [];
    this.rockets = [];
    this.pickups = [];
    this.presentDrops = [];
    this.particles = [];
    this.flashes = [];
    this.cheerFliers = [];
    this.cheerAnims = [];
    this.snowGlobes = [];
    this.hitMeshes = [];
    this.waves = [];
    this.radioQueue = [];
    this.radioBusyUntil = 0;
    this.radioOrder = 0;
    this.stats = this.blankStats();
    this.lock = { candidate: null, candidateProgress: 0, target: null, locked: false, lostT: 0, hadCandidate: false };
    this.entitySeq = 0;
    this.batterySpawnCount = 0;
    this.reindeerWorld = {};
    this.speedFactor = 1;
    this.turnFactor = 1;
    this.rudolphAlive = true;
    this.rudolphLightOn = true;
    this.cityElapsed = 0;
    this.fireTimer = 0;
    this.heat = 0;
    this.overheated = false;
    this.timeSinceShot = 99;
    this.muzzleTimer = 0;
    this.dustCooldown = 0;
    this.dustTimer = 0;
    this.deliveryCooldown = 0;
    this.tunnelMood = false;
    this.missileArcAngle = null;
    this.missileArcGrayT = 0;
    this.secretCarol = false;
    this.secretTunnel = false;
    this.konamiStep = 0;
    this.konamiSwapStep = 0;
    this.konamiRevStep = 0;
    this.konamiUnlocked = false;
    this.iceNextCity = null;
    this.ice = null;
    this.hangar = null;
    this.hangarWorld = null;
    this.finale = null;
    this.finaleWorld = null;
    this.fin = null;
    this.domeCine = null;
    this.trainBonus = 0;
    this.trainBonusCity = null;
    this.pendingNextCity = null;
    this.depart = null;
    this.departT = 0;
    this.departEnding = false;
    this.entryCityId = null;
    this.briefReturn = 'title';
    this.briefCityId = null;
    this.outOfBounds = false;
    this.resultData = null;
    this.victoryT = 0;
    this.victoryDuration = 1;
    this.launchTime = 0;
    this.launchEnding = false;
    this.bifrostTime = 0;
    this.bifrostEnding = false;
    this.launchSteer = { x: 0, y: 0 };
    this.bifrostSteer = { x: 0, y: 0 };
    this._fastAdvance = false;
    this._tmp = {
      v1: new THREE.Vector3(), v2: new THREE.Vector3(), v3: new THREE.Vector3(), v4: new THREE.Vector3(),
      q1: new THREE.Quaternion(), q2: new THREE.Quaternion(), e1: new THREE.Euler(), e2: new THREE.Euler(), ray: new THREE.Raycaster(),
      color: new THREE.Color(), projected: new THREE.Vector3(),
    };
  }

  blankStats() {
    return {
      presents: 0, threatsTransformed: 0, blasterShots: 0, blasterHits: 0,
      rocketsFired: 0, rocketHits: 0, batteriesTransformed: 0,
      homingRadioPlayed: false, interceptorRadioPlayed: false, firstReindeerLost: false, decoyFirst: false,
    };
  }

  async init() {
    this.ui.showLoading();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    this.settings = { ...SETTINGS_DEFAULTS, ...this.save.settings };
    this.applySettings();
    this.buildTitleScene();
    this.state = 'title';
    this.showTitleMenu();
    document.body.classList.remove('playing');
    if (window.__SB) window.__SB.ready = true;
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.pipeline.resize(w, h, window.devicePixelRatio || 1);
  }

  ensureAudio() {
    this.audio.init();
    this.audio.setVolume(this.settings.volume);
    if (this.state === 'title' && this.audio.ctx && !this.audio.currentTrack) {
      this.audio.playMusic('title');
    }
  }

  // -------------------------------------------------------------------------
  // Save and settings
  // -------------------------------------------------------------------------

  loadSave() {
    try {
      const raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) return defaultSave();
      return sanitizeSave(JSON.parse(raw));
    } catch {
      return defaultSave();
    }
  }

  saveGame() {
    try {
      this.save.settings = { ...this.settings };
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(this.save));
    } catch { /* storage can be unavailable; the game still runs */ }
  }

  applySettings() {
    this.audio.setVolume(this.settings.volume);
    this.ui.settings = { ...this.settings };
  }

  onSettingChange(key, value) {
    this.settings[key] = value;
    this.save.settings = { ...this.settings };
    if (key === 'volume') this.audio.setVolume(value);
    this.saveGame();
  }

  clearSaveData() {
    try {
      window.localStorage.removeItem(SAVE_KEY);
    } catch { /* storage can be unavailable; the game still runs */ }
    this.save = defaultSave();
    this.settings = { ...SETTINGS_DEFAULTS };
    this.session.baghdadStarted = false;
    this.trainBonus = 0;
    this.trainBonusCity = null;
    this.applySettings();
    this.state = 'title';
    this.showTitleMenu();
  }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------

  bindInput() {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab') return;
      if (!e.repeat) this.trackKonami(e.code);
      if (this.state === 'ice' && this.ice && this.ice.phase === 'running' && !this.ui.currentScreen) {
        if (e.code === 'KeyA' || e.code === 'KeyD' || e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
          if (e.code === 'Space' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') e.preventDefault();
          this.keys.add(e.code);
          return;
        }
      }
      if (this.state === 'playing' && !this.ui.currentScreen) {
        if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) this.fireRocketAction(); return; }
        if (e.code === 'ControlLeft' || e.code === 'ControlRight') { e.preventDefault(); if (!e.repeat) this.useFlareDust(); return; }
        if (e.code === 'KeyV') { if (!e.repeat) this.toggleView(); return; }
        if (e.code === 'KeyH') { if (!e.repeat) this.toggleRudolphLight(); return; }
        if (e.code === 'KeyW' || e.code === 'KeyS' || e.code === 'KeyA' || e.code === 'KeyD') {
          this.keys.add(e.code);
        }
        if (e.code === 'KeyP') { e.preventDefault(); this.openPause(); return; }
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.firing = false;
      this.mouseStick.x = 0;
      this.mouseStick.y = 0;
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.openPause();
    });

    document.addEventListener('pointerlockchange', () => this.onPointerLockChange());
    document.addEventListener('pointerlockerror', () => this.onPointerLockError());

    document.addEventListener('mousemove', (e) => {
      if (this.locked && this.state === 'playing') {
        const aimScale = this.view === 'aim' ? FLIGHT.aimSensitivity : 1;
        const sens = this.settings.sensitivity * aimScale;
        this.mouseStick.x = clamp(this.mouseStick.x + e.movementX * FLIGHT.mouseStickX * sens, -1, 1);
        const iy = this.settings.invertY ? -1 : 1;
        this.mouseStick.y = clamp(this.mouseStick.y + e.movementY * FLIGHT.mouseStickY * sens * iy, -1, 1);
      } else if (!this.pointerLockSupported && !document.body.classList.contains('touch') && this.state === 'playing') {
        const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
        const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
        this.fallbackMouse.x = clamp(nx * 1.25, -1, 1);
        this.fallbackMouse.y = clamp(ny * 1.25 * (this.settings.invertY ? -1 : 1), -1, 1);
      }
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (this.state !== 'playing' || this.ui.currentScreen) return;
      if (this.lockRequired && this.pointerLockSupported && !this.locked) return;
      if (e.button === 0) {
        this.firing = true;
        e.preventDefault();
      } else if (e.button === 2) {
        this.fireRocketAction();
        e.preventDefault();
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.firing = false;
    });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });
  }

  trackKonamiCode(code, seq, prop, onComplete) {
    if (code === seq[this[prop]]) {
      this[prop] += 1;
      if (this[prop] === seq.length) {
        this[prop] = 0;
        onComplete();
      }
      return;
    }
    this[prop] = code === seq[0] ? 1 : 0;
  }

  trackKonami(code) {
    if (this.state !== 'title' || this.ui.currentScreen !== 'title') {
      this.konamiStep = 0;
      this.konamiSwapStep = 0;
      this.konamiRevStep = 0;
      return;
    }
    this.trackKonamiCode(code, KONAMI_SEQ, 'konamiStep', () => this.onKonamiComplete());
    this.trackKonamiCode(code, KONAMI_SWAP_SEQ, 'konamiSwapStep', () => this.onKonamiSwapComplete());
    this.trackKonamiCode(code, KONAMI_REVERSE_SEQ, 'konamiRevStep', () => this.onKonamiReverseComplete());
  }

  onKonamiReverseComplete() {
    if (this.state !== 'title' || this.transitioning) return;
    this.startFinale({ from: 'title', test: true });
  }

  onKonamiComplete() {
    if (!this.konamiUnlocked) {
      this.konamiUnlocked = true;
      this.save.unlocked = { baghdad: true, fallujah: true, telAviv: true };
      this.saveGame();
      this.showTitleMenu();
      return;
    }
    this.startSecretIsrael();
  }

  onKonamiSwapComplete() {
    if (this.state !== 'title' || this.transitioning) return;
    const nextCity = this.nextCityId();
    this.startTrainStage(nextCity && nextCity !== 'baghdad' ? nextCity : 'fallujah', 'title');
  }

  async startSecretIsrael() {
    if (this.state !== 'title' || this.transitioning) return;
    this.konamiStep = 0;
    this.secretCarol = true;
    this.secretTunnel = true;
    this.entryCityId = 'telAviv';
    this.transitioning = true;
    this.state = 'transition';
    this.lockRequired = !this.debugMode;
    if (this.lockRequired) this.requestLock();
    this.ui.hideMenus();
    this.ui.showHUD(false);
    document.body.classList.remove('playing');
    this.audio.setPaused(false);
    this.audio.setMissileProximity(0);
    this.ensureAudio();
    await this.ui.fadeTo(1, 180);
    this.clearGameplay();
    this.clearScene();
    this.setupBifrost();
    this.state = 'bifrost';
    this.bifrostTime = 0;
    this.bifrostEnding = false;
    this.bifrostSteer.x = 0;
    this.bifrostSteer.y = 0;
    this.transitioning = false;
    this.ensureAudio();
    this.audio.playMusic('bifrost', 'carolOfTheBells');
    await this.ui.fadeTo(0, 240);
  }

  onTouchAction(action, phase) {
    if (this.state !== 'playing' || this.ui.currentScreen) return;
    if (action === 'fire') { this.firing = phase === 'down'; return; }
    if (phase !== 'down') return;
    if (action === 'rocket') this.fireRocketAction();
    else if (action === 'dust') this.useFlareDust();
    else if (action === 'view') this.toggleView();
    else if (action === 'pause') this.openPause();
  }

  requestLock() {
    if (!this.pointerLockSupported) return false;
    this.expectUnlock = false;
    try {
      const p = this.canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') {
        p.catch(() => this.onPointerLockError());
      }
      return true;
    } catch {
      this.onPointerLockError();
      return false;
    }
  }

  exitLock() {
    if (document.pointerLockElement === this.canvas) {
      this.expectUnlock = true;
      document.exitPointerLock();
    }
  }

  onPointerLockChange() {
    const nowLocked = document.pointerLockElement === this.canvas;
    this.locked = nowLocked;
    if (nowLocked) return;
    this.firing = false;
    this.keys.clear();
    this.mouseStick.x = 0;
    this.mouseStick.y = 0;
    if (this.expectUnlock) {
      this.expectUnlock = false;
      return;
    }
    if (this.lockRequired && this.state === 'playing' && !this.ui.currentScreen) this.openPause();
  }

  onPointerLockError() {
    if (this.lockRequired && this.state === 'playing' && !this.ui.currentScreen) {
      this.locked = false;
      this.openPause();
    }
  }

  // -------------------------------------------------------------------------
  // Menu flow and actions
  // -------------------------------------------------------------------------

  hasAnyWin() {
    return this.save.campaignComplete || CITY_ORDER.some((id) => this.save.completed[id]);
  }

  nextCityId() {
    for (const id of CITY_ORDER) if (!this.save.completed[id]) return id;
    return null;
  }

  titlePrimary() {
    const next = this.nextCityId();
    if (!next) return { label: 'Play from Baghdad', action: 'play-baghdad' };
    return {
      label: this.hasAnyWin() ? `Continue to ${CITIES[next].name}` : `Fly to ${CITIES[next].name}`,
      action: 'play-next',
    };
  }

  showTitleMenu() {
    if (!this.northPole) this.buildTitleScene();
    const showCities = CITY_ORDER.some((id) => this.save.unlocked[id] && id !== 'baghdad') || Object.keys(this.save.best).length > 0;
    this.ui.showTitle({ primary: this.titlePrimary(), showCities });
  }

  citiesData() {
    const cities = CITY_ORDER.filter((id) => this.save.unlocked[id]).map((id) => {
      const b = this.save.best[id];
      return {
        id, name: CITIES[id].name, country: CITIES[id].country, flag: CITIES[id].flag,
        bestStars: b ? b.stars : 0, bestScore: b ? b.score : 0,
      };
    });
    let selected = this.nextCityId();
    if (!selected || !this.save.unlocked[selected]) selected = cities[cities.length - 1] ? cities[cities.length - 1].id : 'baghdad';
    return { cities, selected };
  }

  openCities() {
    this.state = 'title';
    this.ui.showCities(this.citiesData());
  }

  buildTitleScene() {
    this.clearGameplay();
    this.clearScene();
    this.northPole = buildNorthPole(this.scene, this.renderer);
    this.cityWorld = null;
    this.root = this.northPole.root;
    this.menuAngle = 0.35;
    this.setCameraFov(52);
    this.camera.position.set(Math.sin(this.menuAngle) * 37, 18, 4 + Math.cos(this.menuAngle) * 37);
    this.camera.lookAt(0, 12, -38);
  }

  returnToTitleMenu() {
    this.exitLock();
    this.secretCarol = false;
    this.secretTunnel = false;
    this.lockRequired = false;
    this.trainBonus = 0;
    this.trainBonusCity = null;
    this.pendingNextCity = null;
    this.depart = null;
    this.domeCine = null;
    this.hangar = null;
    this.hangarWorld = null;
    this.finale = null;
    this.finaleWorld = null;
    this.fin = null;
    if (this.ui && this.ui.fadeEl) {
      this.ui.fadeEl.style.background = '#070910';
      this.ui.fadeEl.style.transitionDuration = '0ms';
      this.ui.fadeEl.classList.remove('visible');
    }
    this.ui.clearCine();
    this.ui.hideMenus();
    this.ui.showHUD(false);
    document.body.classList.remove('playing');
    this.audio.setPaused(false);
    this.audio.setMissileProximity(0);
    this.bifrostEnding = false;
    this.launchEnding = false;
    this.transitioning = false;
    this.buildTitleScene();
    this.state = 'title';
    this.ensureAudio();
    this.audio.playMusic('title');
    this.showTitleMenu();
  }

  startBrief(cityId, returnTo = 'title') {
    if (!CITIES[cityId]) return;
    this.secretCarol = false;
    this.secretTunnel = false;
    this.exitLock();
    this.lockRequired = false;
    this.ui.hideMenus();
    this.ui.showHUD(false);
    document.body.classList.remove('playing');
    this.audio.setPaused(false);
    this.audio.setMissileProximity(0);
    this.state = 'brief';
    this.briefReturn = returnTo;
    this.briefCityId = cityId;
    this.clearGameplay();
    this.clearScene();
    this.cityWorld = buildCity(this.scene, this.renderer, cityId);
    this.root = this.cityWorld.root;
    this.briefAngle = 0.45;
    this.setCameraFov(54);
    const fly = CITIES[cityId].flyover;
    this.camera.position.set(Math.cos(this.briefAngle) * fly.radius, fly.height, Math.sin(this.briefAngle) * fly.radius);
    this.camera.lookAt(0, 28, 0);
    this.audio.playMusic('title');
    this.ui.showBrief({ city: CITIES[cityId] });
  }

  returnFromBrief() {
    if (this.briefReturn === 'cities') {
      this.exitLock();
      this.lockRequired = false;
      this.ui.hideMenus();
      this.clearGameplay();
      this.clearScene();
      this.northPole = buildNorthPole(this.scene, this.renderer);
      this.root = this.northPole.root;
      this.cityWorld = null;
      this.state = 'title';
      this.openCities();
      return;
    }
    this.returnToTitleMenu();
  }

  onAction(action, dataset = {}) {
    if (this.state === 'transition') return;
    switch (action) {
      case 'play-next': {
        const next = this.nextCityId() || 'baghdad';
        this.startBrief(next, 'title');
        break;
      }
      case 'play-baghdad': {
        this.ensureAudio();
        this.save.completed = { baghdad: false, fallujah: false, telAviv: false };
        this.save.campaignComplete = false;
        this.save.launchSeen = false;
        this.session.baghdadStarted = false;
        this.trainBonus = 0;
        this.trainBonusCity = null;
        this.saveGame();
        this.startBrief('baghdad', 'title');
        break;
      }
      case 'continue-next': {
        const next = dataset.city || this.nextCityId();
        if (!next) break;
        this.startFlyOff(next);
        break;
      }
      case 'open-cities':
        this.openCities();
        break;
      case 'open-settings':
        this.state = 'title';
        this.ui.showSettings({ settings: this.settings });
        break;
      case 'clear-data':
        this.clearSaveData();
        break;
      case 'close-settings':
        this.saveGame();
        this.showTitleMenu();
        break;
      case 'fly-selected': {
        const cityId = dataset.city;
        if (cityId) this.startBrief(cityId, 'cities');
        break;
      }
      case 'fly-city': {
        const cityId = dataset.city;
        if (!cityId) break;
        this.lockRequired = !this.debugMode;
        if (this.lockRequired) this.requestLock();
        this.enterCity(cityId);
        break;
      }
      case 'back':
        if (this.ui.currentScreen === 'brief') this.returnFromBrief();
        else if (this.ui.currentScreen === 'cities') { this.state = 'title'; this.showTitleMenu(); }
        else if (this.ui.currentScreen === 'settings') { this.saveGame(); this.state = 'title'; this.showTitleMenu(); }
        break;
      case 'resume':
        this.resume();
        break;
      case 'restart-city':
      case 'retry-city': {
        const cityId = dataset.city || this.entryCityId;
        if (!cityId) break;
        this.lockRequired = !this.debugMode;
        if (this.lockRequired) this.requestLock();
        this.startCityDirect(cityId);
        break;
      }
      case 'quit-title':
        this.quitToTitle();
        break;
      default:
        break;
    }
  }

  onEscape(screen) {
    if (screen === 'settings') {
      this.saveGame();
      this.state = 'title';
      this.showTitleMenu();
      return true;
    }
    if (screen === 'cities') {
      this.state = 'title';
      this.showTitleMenu();
      return true;
    }
    if (screen === 'brief') {
      this.returnFromBrief();
      return true;
    }
    if (screen === 'pause') {
      this.resume();
      return true;
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // Story entry: North Pole launch and Bifrost
  // -------------------------------------------------------------------------

  async enterCity(cityId) {
    if (this.transitioning) return;
    if (!CITIES[cityId]) return;
    this.secretCarol = false;
    this.secretTunnel = false;
    this.transitioning = true;
    this.entryCityId = cityId;
    this.state = 'transition';
    this.ui.hideMenus();
    this.ui.showHUD(false);
    document.body.classList.remove('playing');
    this.audio.setPaused(false);
    this.audio.setMissileProximity(0);

    await this.ui.fadeTo(1, 180);
    this.clearGameplay();
    const useLaunch = cityId === 'baghdad' && !this.save.launchSeen;
    if (useLaunch) {
      this.save.launchSeen = true;
      this.saveGame();
      this.clearScene();
      this.setupHangar();
      this.state = 'hangar';
      this.transitioning = false;
      await this.ui.fadeTo(0, 240);
    } else {
      this.clearScene();
      this.setupBifrost();
      this.state = 'bifrost';
      this.bifrostTime = 0;
      this.bifrostEnding = false;
      this.bifrostSteer.x = 0;
      this.bifrostSteer.y = 0;
      this.transitioning = false;
      this.ensureAudio();
      this.audio.playMusic('bifrost');
      await this.ui.fadeTo(0, 240);
    }
  }

  // -------------------------------------------------------------------------
  // Opening hangar briefing: first-person Santa in the North Pole hangar
  // watches the projector slideshow while the elf briefs him on the radio,
  // then stands up and sprints out the door to the runway for takeoff.
  // -------------------------------------------------------------------------

  setupHangar() {
    this.northPole = null;
    this.rig = null;
    this.cityWorld = null;
    this.bifrost = null;
    this.hangarWorld = buildHangar(this.scene, this.renderer);
    this.root = this.hangarWorld.root;
    this.setCameraFov(56);
    this.ensureAudio();
    this.audio.playMusic('title');
    this.ui.clearCine();
    this.hangar = {
      t: 0,
      phase: 'watch',       // watch -> stand -> run
      phaseT: 0,
      nextLineAt: HANGAR.firstLineAt,
      lineIndex: -1,
      line: null,
      lineT: 0,
      slide: null,
      projectorOn: false,
      projectorAt: -1,
      shown: {},
      footT: 0,
      ending: false,
      duration: 0,
    };
    this.updateHangar(0);
  }

  startHangarLine(h) {
    const script = HANGAR.script;
    h.lineIndex += 1;
    const entry = script[h.lineIndex];
    if (!entry) return false;
    // Slide changes land at the start of the line that follows them.
    if (entry.slide !== undefined) {
      const next = entry.slide;
      if (next === null) {
        h.projectorAt = -1;
        if (h.projectorOn) {
          h.projectorOn = false;
          this.hangarWorld.setProjector(false);
          this.audio.projectorOff();
        }
        h.slide = null;
      } else if (next !== h.slide) {
        h.slide = next;
        this.hangarWorld.setSlide(next);
        if (h.projectorOn) this.audio.projectorSlide();
      }
    }
    const cueWords = entry.cities ? CITY_ORDER.map((id) => CITIES[id].name) : null;
    const speech = this.audio.radioSpeech(entry.text, cueWords, !!this._fastAdvance);
    let duration = speech.duration;
    let cues = speech.cues || {};
    if (!duration) {
      // No audio context yet (for example a muted autoplay start): estimate
      // the same timing from the text so the slideshow still runs.
      duration = Math.max(2.0, entry.text.length / 24);
      cues = {};
      for (const word of (cueWords || [])) {
        const idx = entry.text.indexOf(word);
        if (idx >= 0) cues[word] = duration * (idx + word.length * 0.5) / entry.text.length;
      }
    }
    this.ui.showCineRadio(entry.text, duration, HANGAR.captionHold);
    h.line = { ...entry, duration, cues };
    h.lineT = 0;
    h.nextLineAt = h.t + duration + HANGAR.captionHold + 0.38 + HANGAR.lineGap;
    h.duration = Math.max(h.duration, h.nextLineAt);
    if (h.lineIndex === 0) h.projectorAt = h.t + HANGAR.projectorOnAt;
    return true;
  }

  updateHangar(dt) {
    const h = this.hangar;
    if (!h || !this.hangarWorld) return;
    if (dt > 0) h.t += dt;
    if (h.phase === 'watch') {
      // The projector lamp warms up partway into the first line.
      if (!h.projectorOn && h.projectorAt >= 0 && h.t >= h.projectorAt) {
        h.projectorOn = true;
        h.projectorAt = -1;
        this.hangarWorld.setProjector(true);
        this.audio.projectorOn();
      }
      if (h.line) {
        h.lineT += dt;
        if (h.line.cities) {
          for (const id of CITY_ORDER) {
            const name = CITIES[id].name;
            const at = h.line.cues[name];
            if (at !== undefined && !h.shown[id] && h.lineT >= at) {
              h.shown[id] = true;
              this.hangarWorld.revealCity(id);
              this.audio.slideDing();
            }
          }
        }
      }
      if (h.t >= h.nextLineAt) {
        if (h.lineIndex + 1 >= HANGAR.script.length) {
          h.phase = 'stand';
          h.phaseT = -HANGAR.standBeat;
          h.line = null;
          h.nextLineAt = Infinity;
        } else {
          this.startHangarLine(h);
        }
      }
    } else if (h.phase === 'stand') {
      h.phaseT += dt;
      if (h.phaseT >= HANGAR.standTime) {
        h.phase = 'run';
        h.phaseT = 0;
        h.footT = 0;
      }
    } else if (h.phase === 'run') {
      h.phaseT += dt;
      h.footT -= dt;
      if (h.footT <= 0) {
        h.footT = 0.29;
        this.audio.footstep();
      }
      if (h.phaseT >= HANGAR.runTime && !h.ending) this.finishHangar();
    }
    this.updateHangarCamera(h);
    this.hangarWorld.tick(this.time, dt, { speaking: !!(h.line && h.lineT < h.line.duration) });
  }

  updateHangarCamera(h) {
    const A = this.hangarWorld.anchors;
    const cam = this._tmp.v1;
    const look = this._tmp.v2;
    let fov = 56;
    if (h.phase === 'watch') {
      const t = h.t;
      // Seated POV: slow breathing and a small head drift toward the screen.
      cam.set(A.seat[0] + Math.sin(t * 0.62) * 0.012, A.seat[1] + Math.sin(t * 1.55) * 0.014, A.seat[2] + Math.sin(t * 0.37) * 0.02);
      look.set(A.screen[0] + Math.sin(t * 0.31) * 0.5, A.screen[1] + Math.sin(t * 0.43) * 0.16, A.screen[2]);
      this.camera.position.copy(cam);
      this.camera.lookAt(look);
      this.camera.rotateZ(Math.sin(t * 0.5) * 0.006);
      fov = 56;
    } else if (h.phase === 'stand') {
      const k = clamp(h.phaseT / HANGAR.standTime, 0, 1);
      const e = k * k * (3 - 2 * k);
      cam.set(lerp(A.seat[0], A.stand[0], e), lerp(A.seat[1], A.stand[1], e) + Math.sin(e * Math.PI) * 0.06, lerp(A.seat[2], A.stand[2], e));
      look.set(lerp(A.screen[0], A.doorLook[0], e), lerp(A.screen[1], A.doorLook[1], e), lerp(A.screen[2], A.doorLook[2], e));
      this.camera.position.copy(cam);
      this.camera.lookAt(look);
      this.camera.rotateZ(-Math.sin(k * Math.PI) * 0.02);
      fov = lerp(56, 62, e);
    } else {
      // Sprint out of the chair, through the open door, onto the runway.
      const u = clamp(h.phaseT / HANGAR.runTime, 0, 1);
      const s = u * 0.55 + (u * u * (3 - 2 * u)) * 0.45;
      const a = (1 - s) * (1 - s), b = 2 * (1 - s) * s, c = s * s;
      const px = a * A.stand[0] + b * A.runP1[0] + c * A.runEnd[0];
      const py = a * A.stand[1] + b * A.runP1[1] + c * A.runEnd[1];
      const pz = a * A.stand[2] + b * A.runP1[2] + c * A.runEnd[2];
      const step = Math.sin(u * Math.PI * 7.2) * (0.045 + 0.015 * Math.sin(u * 3));
      cam.set(px + Math.sin(u * 14) * 0.018, py + step, pz);
      const lookK = clamp((u - 0.12) / 0.5, 0, 1);
      const le = lookK * lookK * (3 - 2 * lookK);
      look.set(
        lerp(A.doorLook[0], A.runLook[0], le),
        lerp(A.doorLook[1], A.runLook[1], le) + Math.sin(u * Math.PI * 7.2 + 0.6) * 0.05,
        lerp(A.doorLook[2], A.runLook[2], le)
      );
      this.camera.position.copy(cam);
      this.camera.lookAt(look);
      this.camera.rotateZ(Math.sin(u * Math.PI * 7.2) * 0.012);
      fov = lerp(62, 68, clamp(u * 2.2, 0, 1));
    }
    this.setCameraFov(fov);
    this.camera.updateMatrixWorld(true);
    const atmo = this.scene.userData.atmosphere;
    if (atmo) atmo.localFog = 0;
  }

  async finishHangar() {
    const h = this.hangar;
    if (!h || h.ending || this.state !== 'hangar' || this.transitioning) return;
    h.ending = true;
    this.transitioning = true;
    await this.ui.fadeTo(1, 200);
    if (this.hangar !== h) {
      this.transitioning = false;
      return;
    }
    this.hangar = null;
    this.clearScene();
    this.setupLaunch();
    this.state = 'launch';
    this.launchTime = 0;
    this.launchEnding = false;
    this.launchSteer.x = 0;
    this.launchSteer.y = 0;
    this.transitioning = false;
    await this.ui.fadeTo(0, 240);
  }

  // -------------------------------------------------------------------------
  // Campaign finale: three flags become the Middle Pole, the storm breaks
  // into the Christmas star, then FIN and back to the title screen.
  // -------------------------------------------------------------------------

  async startFinale({ from = 'win' } = {}) {
    if (this.transitioning) return;
    this.transitioning = true;
    this.state = 'transition';
    this.exitLock();
    this.lockRequired = false;
    this.ui.hideMenus();
    this.ui.showHUD(false);
    this.ui.showIceHud(false);
    this.ui.clearCine();
    document.body.classList.remove('playing');
    this.audio.setPaused(false);
    this.audio.setMissileProximity(0);
    this.ensureAudio();
    const fadeEl = this.ui.fadeEl;
    fadeEl.style.background = '#070910';
    await this.ui.fadeTo(1, 420);
    if (this.state !== 'transition') {
      this.transitioning = false;
      return;
    }
    this.clearGameplay();
    this.clearScene();
    this.setupFinale({ from });
    this.state = 'finale';
    this.transitioning = false;
    this.ensureAudio();
    this.audio.playMusic('title', 'carolOfTheBells');
    await this.ui.fadeTo(0, 520);
  }

  setupFinale({ from = 'win' } = {}) {
    this.northPole = null;
    this.rig = null;
    this.cityWorld = null;
    this.bifrost = null;
    this.hangarWorld = null;
    const trainWon = !!this.save.trainWon;
    const lines = [];
    for (const entry of FINALE.script) {
      const text = entry.resupply ? `${trainWon ? entry.resupply : ''}${entry.text}` : entry.text;
      const cueWords = entry.cities ? CITY_ORDER.map((id) => CITIES[id].name) : null;
      const speech = this.audio.radioSpeech(text, cueWords, true);
      let duration = speech.duration || Math.max(2.0, text.length / 24);
      let cues = speech.cues || {};
      if (!speech.duration) {
        cues = {};
        for (const word of (cueWords || [])) {
          const idx = text.indexOf(word);
          if (idx >= 0) cues[word] = duration * (idx + word.length * 0.5) / text.length;
        }
      }
      lines.push({ id: entry.id, text, cues, duration, start: 0, end: 0, extra: entry.extra || 0, spoken: false });
    }
    let cursor = FINALE.firstLineAt;
    for (const line of lines) {
      line.start = cursor;
      line.end = cursor + line.duration;
      cursor = line.end + FINALE.captionHold + 0.38 + FINALE.lineGap + line.extra;
    }
    const byId = Object.fromEntries(lines.map((l) => [l.id, l]));
    const beatAfter = (line) => line.end + FINALE.captionHold + 0.38 + FINALE.lineGap;
    const hotspots = byId.hotspots;
    const flagRevealAt = ['baghdad', 'fallujah', 'telAviv'].map((id) => {
      const name = CITIES[id].name;
      const cue = hotspots && hotspots.cues && hotspots.cues[name];
      return hotspots.start + (cue !== undefined ? cue : 0.25);
    });
    const standBy = byId.standBy;
    const mergeAt = beatAfter(standBy) + 0.12;
    const mergeDur = 0.95;
    const firstBase = byId.firstBase;
    const cloudAt = beatAfter(firstBase);
    const cloudDur = 1.25;
    const burstAt = cloudAt + cloudDur;
    const homeLine = byId.home;
    const skylineAt = homeLine.start - 0.55;
    const homeAt = beatAfter(homeLine) + FINALE.homeDelay;
    const homeDur = FINALE.homeTime;
    const timeline = {
      flagRevealAt,
      fadeBlackAt: standBy.start,
      fadeBlackDur: 1.35,
      mergeAt, mergeDur,
      revealAt: byId.finally.start,
      cloudAt, cloudDur, burstAt,
      skylineAt, skylineStagger: 0.62, skylineDur: 0.55,
      homeAt, homeDur,
      endAt: homeAt + homeDur,
    };
    this.finaleWorld = buildFinale(this.scene, this.renderer, timeline);
    this.root = this.finaleWorld.root;
    this.setCameraFov(50);
    this.ensureAudio();
    this.finale = {
      t: 0, from, lines, timeline, trainWon,
      ending: false, duration: timeline.endAt,
      events: { reveal: false, burst: false, skyline: [false, false, false], home: false },
      sparkleT: 0, homeSparkT: 0,
    };
    this.updateFinale(0);
  }

  updateFinale(dt) {
    const f = this.finale;
    if (!f || !this.finaleWorld) return;
    if (dt > 0) f.t += dt;
    const t = f.t;
    const tl = f.timeline;
    const fast = !!this._fastAdvance;

    // Scheduled elf radio lines, one caption at a time.
    for (const line of f.lines) {
      if (!line.spoken && t >= line.start) {
        line.spoken = true;
        if (!fast) this.audio.radioSpeech(line.text, null, false);
        this.ui.showCineRadio(line.text, line.duration, FINALE.captionHold);
      }
    }

    if (!fast) {
      if (!f.events.reveal && t >= tl.revealAt) {
        f.events.reveal = true;
        this.audio.finaleReveal();
        this.spawnFlash(new THREE.Vector3(FINALE_FLAG_POS.x, FINALE_FLAG_POS.y, FINALE_FLAG_POS.z + 2), 0xfff2c8, 92, 0.75);
        this.spawnBurst(new THREE.Vector3(FINALE_FLAG_POS.x, FINALE_FLAG_POS.y, FINALE_FLAG_POS.z + 2), [0xfff6d8, 0xffd166, 0xffffff, 0x9fd0ff], 48, { speed: 46, size: 2.0, life: 1.5, gravity: 3, up: 5, drag: 0.5 });
      }
      if (!f.events.burst && t >= tl.burstAt) {
        f.events.burst = true;
        this.audio.finaleBurst();
        this.audio.playMusic('victory', 'jingleBells');
        this.spawnFlash(new THREE.Vector3(FINALE_STAR_POS.x, FINALE_STAR_POS.y, FINALE_STAR_POS.z), 0xffffff, 170, 0.95);
        this.spawnBurst(new THREE.Vector3(FINALE_STAR_POS.x, FINALE_STAR_POS.y, FINALE_STAR_POS.z), [0xffffff, 0xffd166, 0x9fd0ff, 0xb388ff, 0xff8fb1], 90, { speed: 72, size: 2.6, life: 2.2, gravity: 4, up: 10, drag: 0.45 });
        this.spawnBurst(new THREE.Vector3(FINALE_STAR_POS.x, FINALE_STAR_POS.y, FINALE_STAR_POS.z), [0xfff3cf, 0xffffff], 36, { speed: 26, size: 3.2, life: 2.6, gravity: 0.6, up: 14, drag: 0.8 });
      }
      for (let i = 0; i < 3; i++) {
        if (!f.events.skyline[i] && t >= tl.skylineAt + i * tl.skylineStagger) {
          f.events.skyline[i] = true;
          this.audio.slideDing();
          const x = FINALE_SKY_X[i];
          this.spawnFlash(new THREE.Vector3(x, 16, -146), 0xffd98a, 58, 0.65);
          this.spawnBurst(new THREE.Vector3(x, 18, -144), [0xffe7b0, 0xffffff, 0xbfe0ff], 20, { speed: 32, size: 1.9, life: 1.5, gravity: 1, up: 12, drag: 0.5 });
        }
      }
      if (!f.events.home && t >= tl.homeAt) {
        f.events.home = true;
        this.audio.playMusic('bifrost', 'jingleBells');
      }
      // Sparkles around the star while it hangs in the sky.
      if (f.events.burst && t >= tl.burstAt && t < tl.homeAt) {
        f.sparkleT -= dt;
        if (f.sparkleT <= 0) {
          f.sparkleT = 0.12;
          const a = Math.random() * Math.PI * 2;
          const rr = 14 + Math.random() * 22;
          const cols = [0xfff3cf, 0xffd166, 0xffffff, 0x9fd0ff];
          this.spawnParticle(new THREE.Vector3(FINALE_STAR_POS.x + Math.cos(a) * rr, FINALE_STAR_POS.y + Math.sin(a) * rr * 0.7, FINALE_STAR_POS.z + 2 + rand(-6, 6)), cols[(Math.random() * cols.length) | 0], 1.5, 1.4, 2.2, { grav: -1.5, up: 2, drag: 0.4 });
        }
      }
      // Sleigh trail while climbing home.
      if (t >= tl.homeAt && t < tl.homeAt + tl.homeDur * 0.8) {
        f.homeSparkT -= dt;
        const st = this.finaleWorld.getState();
        if (st.rig.visible && f.homeSparkT <= 0) {
          f.homeSparkT = 0.045;
          const cols = [0xfff3cf, 0xffd166, 0xffffff, 0xff8fb1, 0x9fd0ff];
          this.spawnParticle(new THREE.Vector3(st.rig.x + rand(-2.5, 2.5), st.rig.y - 1 + rand(-1.5, 1.5), st.rig.z + 3 + rand(0, 4)), cols[(Math.random() * cols.length) | 0], 1.7, 1.2, 2.6, { grav: 0.6, up: 1, drag: 0.5 });
        }
      }
    } else {
      if (!f.events.reveal && t >= tl.revealAt) f.events.reveal = true;
      if (!f.events.burst && t >= tl.burstAt) f.events.burst = true;
      for (let i = 0; i < 3; i++) if (!f.events.skyline[i] && t >= tl.skylineAt + i * tl.skylineStagger) f.events.skyline[i] = true;
      if (!f.events.home && t >= tl.homeAt) f.events.home = true;
    }

    this.updateFinaleCamera(f, t);
    this.finaleWorld.tick(t, dt, this.camera);
    this.updateParticles(dt);
    this.updateFlashes(dt);
    const atmo = this.scene.userData.atmosphere;
    if (atmo) atmo.localFog = 0;

    if (t >= tl.endAt && !f.ending) {
      f.ending = true;
      this.finishFinaleCutscene();
    }
  }

  updateFinaleCamera(f, t) {
    const tl = f.timeline;
    const hotspotsStart = f.lines[1] ? f.lines[1].start : 5;
    const keys = [
      { t: 0, cam: [0, 30, 112], look: [0, 34, -150], fov: 50 },
      { t: Math.max(1.4, hotspotsStart - 0.9), cam: [0, 33, 104], look: [0, 44, -130], fov: 50 },
      { t: hotspotsStart + 0.8, cam: [0, 35, 97], look: [0, 58, -94], fov: 50 },
      { t: tl.revealAt, cam: [0, 36, 93], look: [0, 59, -92], fov: 50 },
      { t: tl.cloudAt, cam: [0, 39, 88], look: [0, 66, -86], fov: 51 },
      { t: tl.burstAt + 1.0, cam: [0, 36, 86], look: [0, 56, -104], fov: 52 },
      { t: tl.homeAt, cam: [0, 39, 92], look: [0, 60, -100], fov: 52 },
      { t: tl.endAt, cam: [0, 47, 108], look: [0, 70, -84], fov: 58 },
    ];
    let a = keys[0], b = keys[keys.length - 1];
    for (let i = 0; i < keys.length - 1; i++) {
      if (t >= keys[i].t && t <= keys[i + 1].t) { a = keys[i]; b = keys[i + 1]; break; }
    }
    const span = Math.max(0.0001, b.t - a.t);
    const u = clamp((t - a.t) / span, 0, 1);
    const e = u * u * (3 - 2 * u);
    const cx = lerp(a.cam[0], b.cam[0], e) + Math.sin(t * 0.23) * 0.5;
    const cy = lerp(a.cam[1], b.cam[1], e) + Math.sin(t * 0.41) * 0.25;
    const cz = lerp(a.cam[2], b.cam[2], e);
    const lx = lerp(a.look[0], b.look[0], e);
    const ly = lerp(a.look[1], b.look[1], e);
    const lz = lerp(a.look[2], b.look[2], e);
    let shakeX = 0, shakeY = 0;
    if (t >= tl.burstAt) {
      const bt = t - tl.burstAt;
      const shake = 2.4 * Math.exp(-bt * 2.6) + 0.35 * Math.exp(-bt * 0.8);
      shakeX = Math.sin(t * 41) * shake;
      shakeY = Math.sin(t * 47 + 1.3) * shake * 0.7;
    }
    this.setCameraFov(lerp(a.fov, b.fov, e));
    this.camera.position.set(cx + shakeX, cy + shakeY, cz);
    this.camera.lookAt(lx, ly, lz);
    this.camera.rotateZ(Math.sin(t * 0.5) * 0.004);
    this.camera.updateMatrixWorld(true);
  }

  async finishFinaleCutscene() {
    const f = this.finale;
    if (!f || this.state !== 'finale' || this.transitioning) return;
    this.transitioning = true;
    const fadeEl = this.ui.fadeEl;
    fadeEl.style.background = '#fffdf4';
    await this.ui.fadeTo(1, 650);
    if (this.state !== 'finale' || this.finale !== f) {
      fadeEl.style.background = '#070910';
      this.transitioning = false;
      return;
    }
    this.audio.stopMusic(0.4);
    this.ui.clearCine();
    this.clearGameplay();
    this.clearScene();
    fadeEl.style.background = '#070910';
    fadeEl.style.transitionDuration = '0ms';
    fadeEl.classList.remove('visible');
    this.setupFin();
    this.state = 'fin';
    this.transitioning = false;
  }

  setupFin() {
    this.northPole = null;
    this.cityWorld = null;
    this.bifrost = null;
    this.rig = null;
    this.hangarWorld = buildHangar(this.scene, this.renderer);
    this.root = this.hangarWorld.root;
    this.hangarWorld.setProjector(true);
    this.hangarWorld.setSlide('fin');
    this.setCameraFov(42);
    this.ui.clearCine();
    this.audio.playMusic('result', 'jingleBells');
    this.fin = { t: 0, hold: FINALE.finHold, ending: false };
    this.updateFin(0);
  }

  updateFin(dt) {
    const fin = this.fin;
    if (!fin || !this.hangarWorld) return;
    if (dt > 0) fin.t += dt;
    const A = this.hangarWorld.anchors;
    const t = fin.t;
    this.camera.position.set(A.seat[0] + Math.sin(t * 0.62) * 0.008, A.seat[1] + 0.14 + Math.sin(t * 1.55) * 0.01, A.seat[2] + 0.04);
    this.camera.lookAt(A.screen[0], A.screen[1] + 0.04, A.screen[2]);
    this.camera.updateMatrixWorld(true);
    const atmo = this.scene.userData.atmosphere;
    if (atmo) atmo.localFog = 0;
    this.hangarWorld.tick(this.time, dt, {});
    if (fin.t >= fin.hold && !fin.ending) {
      fin.ending = true;
      this.finishFin();
    }
  }

  async finishFin() {
    const fin = this.fin;
    if (!fin || this.state !== 'fin' || this.fin !== fin || this.transitioning) return;
    this.transitioning = true;
    await this.ui.fadeTo(1, FINALE.finFade * 1000);
    if (this.state !== 'fin' || this.fin !== fin) {
      this.transitioning = false;
      return;
    }
    this.clearGameplay();
    this.returnToTitleMenu();
    // Hold the black frame over the new title scene, then fade it in.
    const fadeEl = this.ui.fadeEl;
    fadeEl.style.background = '#070910';
    fadeEl.style.transitionDuration = '0ms';
    fadeEl.classList.add('visible');
    void fadeEl.offsetWidth;
    await this.ui.fadeTo(0, 420);
    this.transitioning = false;
  }

  setupLaunch() {
    this.northPole = buildNorthPole(this.scene, this.renderer);
    this.root = this.northPole.root;
    this.cityWorld = null;
    this.rig = this.northPole.rig;
    this.rig.group.rotation.order = 'YXZ';
    this.rig.setView('reins');
    this.setCameraFov(74);
    this.audio.playMusic('title');
    this.ui.fadeEl.style.pointerEvents = 'none';
  }

  updateLaunch(dt) {
    if (this.launchEnding || !this.northPole) return;
    this.launchTime += dt;
    const t = this.launchTime;
    const total = 3.5;
    const u = clamp(t / total, 0, 1);
    const ease = u * u * (3 - 2 * u);
    const rig = this.northPole.rig;
    const x = this.launchSteer.x * 10 * ease;
    rig.group.position.set(x, 9.0 + Math.pow(u, 1.45) * 53, 34 - ease * 258);
    rig.group.rotation.set(-(0.02 + ease * 0.05), -this.launchSteer.x * 0.25, -this.launchSteer.x * 0.3, 'YXZ');
    rig.group.scale.setScalar(1 + ease * 0.25);
    this.camera.position.copy(rig.group.position);
    this.camera.quaternion.copy(rig.group.quaternion);
    this.camera.updateMatrixWorld(true);
    this.northPole.tick(t, dt);
    const alive = {};
    for (const r of REINDEER) alive[r.id] = true;
    rig.animate(t, clamp(0.35 + ease * 0.7, 0, 1), alive, {});
    if (Math.random() < dt * 26) {
      this.spawnParticle(this._tmp.v1.copy(rig.group.position).add(new THREE.Vector3(rand(-6, 6), rand(-2, 1), rand(-34, -8))), CONF_COLORS[(Math.random() * CONF_COLORS.length) | 0], 0.3, 1.2, 0.6, { grav: 8, up: 1 });
    }
    if (t >= total) {
      this.launchEnding = true;
      this.finishLaunch();
    }
  }

  async finishLaunch() {
    if (!this.root) return;
    await this.ui.fadeTo(1, 180);
    if (this.state !== 'launch' && this.state !== 'transition') return;
    this.clearScene();
    this.setupBifrost();
    this.state = 'bifrost';
    this.bifrostTime = 0;
    this.bifrostEnding = false;
    this.bifrostSteer.x = 0;
    this.bifrostSteer.y = 0;
    this.transitioning = false;
    this.ensureAudio();
    this.audio.playMusic('bifrost');
    await this.ui.fadeTo(0, 240);
  }

  setupBifrost() {
    this.northPole = null;
    this.rig = null;
    this.cityWorld = null;
    this.bifrost = buildBifrost(this.scene, this.renderer);
    this.root = this.bifrost.root;
    this.bifrostTime = 0;
    this.setCameraFov(80);
    this.camera.position.set(0, 0, 28);
    this.camera.rotation.set(0, 0, 0, 'YXZ');
    this.camera.updateMatrixWorld(true);
  }

  updateBifrost(dt) {
    if (this.bifrostEnding || !this.bifrost) return;
    this.bifrostTime += dt;
    const t = this.bifrostTime;
    const total = 5.2;
    const u = clamp(t / total, 0, 1);
    const ease = u * u * (3 - 2 * u);
    this.bifrostSteer.x = damp(this.bifrostSteer.x, this.getStick(true, dt).x, 4, dt);
    this.bifrostSteer.y = damp(this.bifrostSteer.y, this.getStick(true, dt).y, 4, dt);
    const sx = this.bifrostSteer.x;
    const sy = this.bifrostSteer.y;
    const z = 28 - ease * 596;
    const y = -sy * 2.6 + Math.sin(t * 1.7) * 0.35;
    this.camera.position.set(sx * 3.0, y, z);
    this.camera.rotation.set(sy * 0.05, -sx * 0.07, -sx * 0.3 + Math.sin(t * 1.3) * 0.02, 'YXZ');
    this.camera.updateMatrixWorld(true);
    this.bifrost.tick(t, dt, sx, -sy);
    if (Math.random() < dt * 20) {
      const col = [0xff5a4f, 0xffd166, 0x58d68d, 0x5dade2, 0xffffff, 0xff8fb1][(Math.random() * 6) | 0];
      this.spawnParticle(new THREE.Vector3(rand(-14, 14), this.camera.position.y + rand(-5, 5), z - rand(10, 50)), col, 0.5, 2.2, 1.0, { grav: 0, up: 0 });
    }
    if (t >= total) {
      this.bifrostEnding = true;
      this.finishBifrost();
    }
  }

  async finishBifrost() {
    const cityId = this.entryCityId || 'baghdad';
    this.transitioning = true;
    await this.ui.fadeTo(1, 180);
    this.clearScene();
    this.setupCity(cityId);
    await this.ui.fadeTo(0, 240);
    this.bifrostEnding = false;
    this.transitioning = false;
    this.beginPlayState();
  }

  // ---------------------------------------------------------------------------
  // North Pole train run between stages: Santa flies off, the train comes down
  // a foggy mountain track, then the frozen lake drift. No retry or win screens:
  // the only carry over to normal flight is the next city's rocket count.
  // ---------------------------------------------------------------------------

  async startFlyOff(nextCity) {
    if (this.transitioning) return;
    const next = nextCity && CITIES[nextCity] ? nextCity : this.nextCityId();
    if (!next && !this.cityWorld) return;
    const dest = next || 'fallujah';
    if (!this.cityWorld || !this.rig || !this.player) {
      this.startTrainStage(dest);
      return;
    }
    this.pendingNextCity = dest;
    this.ui.hideMenus();
    this.ui.showHUD(false);
    this.ui.showIceHud(false);
    this.ui.clearCine();
    document.body.classList.remove('playing');
    this.audio.setMissileProximity(0);
    this.audio.setPaused(false);
    this.ensureAudio();
    this.audio.playMusic('victory');
    this.exitLock();
    this.lockRequired = false;

    const f = new THREE.Vector3();
    this.camera.getWorldDirection(f);
    f.y = 0;
    if (f.lengthSq() < 1e-4) f.set(0, 0, -1);
    f.normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(f, up).normalize();
    const p = this.player;
    const start = new THREE.Vector3(p.pos.x, clamp(p.pos.y, 75, 135), p.pos.z);
    this.rig.setView('reins');
    this.rig.group.visible = true;
    this.depart = {
      f, right, up, start,
      yaw: Math.atan2(-f.x, -f.z),
      cam0: start.clone().addScaledVector(f, -54).addScaledVector(right, 13).addScaledVector(up, 9),
      pos: start.clone(),
    };
    this.departT = 0;
    this.departEnding = false;
    this.sparkT = 0;
    this.state = 'depart';
    this.setCameraFov(58);
    this.rig.setRudolphLight(this.rudolphLightOn, this.rudolphAlive);
    this.updateDepart(0);
  }

  updateDepart(dt) {
    const d = this.depart;
    if (!d) return;
    this.departT += dt;
    const t = this.departT;
    const fwd = t * 24 + t * t * 15;
    const climb = t * 8 + t * t * 11;
    d.pos.copy(d.start).addScaledVector(d.f, fwd).addScaledVector(d.up, climb);
    const rig = this.rig;
    if (rig) {
      rig.group.position.copy(d.pos);
      const pitch = clamp(0.1 + t * 0.11, 0, 0.52);
      const bank = Math.sin(t * 1.9) * 0.15;
      rig.group.rotation.set(pitch, d.yaw, bank, 'YXZ');
      rig.animate(this.time, 0.95, this.aliveMap(), this.hurtMap());
      rig.setRudolphLight(this.rudolphLightOn, this.rudolphAlive);
    }
    // The camera lingers low and watches the sleigh climb away.
    this.camera.position.copy(d.cam0)
      .addScaledVector(d.f, t * 7)
      .addScaledVector(d.up, t * 2.2)
      .addScaledVector(d.right, -t * 1.5);
    this.camera.lookAt(d.pos.x + d.f.x * 5, d.pos.y + 1.5, d.pos.z + d.f.z * 5);
    this.camera.rotateZ(Math.sin(t * 1.3) * 0.012);
    this.camera.updateMatrixWorld(true);
    this.sparkT -= dt;
    if (this.sparkT <= 0) {
      this.sparkT = 0.07;
      const sp = this._tmp.v1.copy(d.pos).addScaledVector(d.f, -9).addScaledVector(d.up, rand(-1.5, 2.5));
      sp.x += rand(-3, 3);
      sp.z += rand(-3, 3);
      this.spawnParticle(sp, CONF_COLORS[(Math.random() * CONF_COLORS.length) | 0], 0.45, 1.4, 0.8, { grav: 2.5, up: 0.4 });
    }
    if (this.cityWorld) {
      this.cityWorld.tick(this.time, dt, this.camera, { rudolphOn: this.rudolphLightOn, x: d.pos.x, z: d.pos.z });
      const atmo = this.scene.userData.atmosphere;
      if (atmo) atmo.localFog = 0;
    }
    this.updateCheerAnims(dt);
    this.updatePickups(dt);
    this.updatePresentDrops(dt);
    this.updateParticles(dt);
    this.updateFlashes(dt);
    if (t >= 3.3 && !this.departEnding) {
      this.departEnding = true;
      this.finishFlyOff();
    }
  }

  async finishFlyOff() {
    if (this.state !== 'depart') return;
    await this.ui.fadeTo(1, 260);
    if (this.state !== 'depart') return;
    this.depart = null;
    this.startTrainStage(this.pendingNextCity || 'fallujah');
  }

  async startTrainStage(nextCity = null, from = 'result') {
    if (this.transitioning) return;
    this.transitioning = true;
    this.state = 'transition';
    this.exitLock();
    this.lockRequired = false;
    this.ui.hideMenus();
    this.ui.showHUD(false);
    this.ui.showIceHud(false);
    this.ui.clearCine();
    document.body.classList.remove('playing');
    this.audio.setPaused(false);
    this.audio.setMissileProximity(0);
    this.ensureAudio();
    await this.ui.fadeTo(1, from === 'title' ? 180 : 120);
    this.clearGameplay();
    this.clearScene();
    this.setupIceDrift(nextCity, from);
    await this.ui.fadeTo(0, 240);
    this.transitioning = false;
  }

  setupIceDrift(nextCity = null, from = 'result') {
    const dest = (nextCity && CITIES[nextCity]) ? nextCity : (this.nextCityId() || 'baghdad');
    this.iceNextCity = dest;
    const stage = dest === 'telAviv' ? 2 : 1;
    const holeCount = stage === 2 ? ICE_DRIFT.holeCount : ICE_DRIFT.holeCountFirst;
    this.trainBonus = 0;
    this.trainBonusCity = null;
    const world = buildIceDrift(this.scene, this.renderer);
    this.root = world.root;
    this.northPole = null;
    this.bifrost = null;
    this.rig = null;
    this.cityWorld = null;
    this.city = null;
    this.cityId = null;
    this.setCameraFov(58);
    const atmo = this.scene.userData.atmosphere;
    const baseAtmo = atmo ? { color: atmo.color.clone(), near: atmo.near, far: atmo.far, strength: atmo.strength } : null;
    this.ice = {
      world, phase: 'cine', from, stage, holeCount,
      x: 0, z: 0, yaw: 0, vx: 0, vz: -ICE_DRIFT.startSpeed,
      steer: 0, handbrake: false, speed: ICE_DRIFT.startSpeed, slip: 0,
      touchSteer: 0, touchHandbrake: false,
      yawRate: 0, roll: 0, pitch: 0, shake: 0,
      crackZ: ICE_DRIFT.startGap, gap: ICE_DRIFT.startGap, time: 0,
      accumulator: 0, introT: 0, failT: 0, finishT: 0, warnCooldown: 0,
      camX: 0, camZ: 25, camY: 11.2, camLookX: 0, camLookZ: -26, camFov: 58, reason: null,
      baseAtmo, bonus: 0, cineT: 0, radioStarted: false, radioVoiceDur: 0,
      radioLine: stage === 2 ? TRAIN_RADIO.telAviv : TRAIN_RADIO.fallujah,
      countIndex: -2, goClearT: 0, ending: false, trackPos: world.trackPoint(world.trackLength),
    };
    this.resetIceRun(true);
    this.ice.phase = 'cine';
    this.state = 'ice';
    this.applyIceFog(1);
    this.ui.clearCine();
    this.audio.playMusic('iceDrift');
    this.updateIce(0);
  }

  resetIceRun(newField = true) {
    const ice = this.ice;
    if (!ice) return;
    ice.x = 0;
    ice.z = 0;
    ice.yaw = 0;
    ice.vx = 0;
    ice.vz = -ICE_DRIFT.startSpeed;
    ice.steer = 0;
    ice.handbrake = false;
    ice.touchSteer = 0;
    ice.touchHandbrake = false;
    ice.speed = ICE_DRIFT.startSpeed;
    ice.slip = 0;
    ice.yawRate = 0;
    ice.roll = 0;
    ice.pitch = 0;
    ice.shake = 0;
    ice.crackZ = ICE_DRIFT.startGap;
    ice.gap = ICE_DRIFT.startGap;
    ice.time = 0;
    ice.accumulator = 0;
    ice.introT = 0;
    ice.failT = 0;
    ice.finishT = 0;
    ice.warnCooldown = 0;
    ice.camX = 0;
    ice.camZ = 25;
    ice.camY = 11.2;
    ice.camLookX = 0;
    ice.camLookZ = -26;
    ice.camFov = 58;
    ice.reason = null;
    ice.bonus = 0;
    ice.ending = false;
    ice.goClearT = 0;
    if (newField && ice.world) ice.world.reset(undefined, ice.holeCount);
  }

  beginIceRun({ fromCine = false } = {}) {
    const ice = this.ice;
    if (!ice || this.transitioning) return;
    this.ensureAudio();
    this.ui.hideMenus();
    this.audio.setPaused(false);
    this.resetIceRun(!fromCine);
    ice.phase = 'running';
    if (!fromCine) {
      this.ui.clearCine();
      ice.radioStarted = true;
    } else {
      ice.goClearT = 0.7;
    }
    this.applyIceFog(0);
    this.audio.playMusic('iceDrift');
    this.keys.clear();
    document.body.classList.add('playing');
    this.ui.showIceHud(true);
    this.ui.updateIceHud({ progress: 0, speed: ice.speed, danger: false });
  }

  continueFromIce() {
    if (this.transitioning) return;
    this.exitLock();
    this.lockRequired = false;
    this.ui.hideMenus();
    this.ui.showIceHud(false);
    this.ui.clearCine();
    document.body.classList.remove('playing');
    const next = this.iceNextCity && CITIES[this.iceNextCity] ? this.iceNextCity : (this.nextCityId() || 'baghdad');
    this.startBrief(next, 'title');
  }

  computeTrainBonus(time, stage = 1) {
    const C = ICE_DRIFT;
    if (time <= C.fastTime) return stage === 2 ? C.bonusFastTelAviv : C.bonusFastFallujah;
    if (time <= C.normalTime) return C.bonusNormal;
    return 0;
  }

  async finishTrainStage() {
    const ice = this.ice;
    if (!ice || ice.ending || this.transitioning) return;
    ice.ending = true;
    this.transitioning = true;
    const next = this.iceNextCity && CITIES[this.iceNextCity] ? this.iceNextCity : (this.nextCityId() || 'baghdad');
    const bonus = ice.phase === 'won' ? (ice.bonus || 0) : 0;
    this.ui.showIceHud(false);
    await this.ui.fadeTo(1, 280);
    if (this.ice !== ice) {
      this.transitioning = false;
      return;
    }
    this.trainBonus = bonus;
    this.trainBonusCity = next;
    this.transitioning = false;
    this.continueFromIce();
    await this.ui.fadeTo(0, 240);
  }

  stepIce(dt) {
    const ice = this.ice;
    if (!ice || ice.phase !== 'running') return;
    const C = ICE_DRIFT;
    const keys = this.keys;
    const keySteer = ((keys.has('KeyD') || keys.has('ArrowRight')) ? 1 : 0) - ((keys.has('KeyA') || keys.has('ArrowLeft')) ? 1 : 0);
    const rawSteer = clamp(keySteer + (ice.touchSteer || 0), -1, 1);
    const hb = keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight') || !!ice.touchHandbrake;
    ice.steer = damp(ice.steer, rawSteer, rawSteer === 0 ? 8 : 11, dt);
    ice.handbrake = hb;
    const steer = clamp(ice.steer, -1, 1);

    // Weighty steering: yaw rate builds and releases instead of snapping.
    const speedBefore = -ice.vz;
    const speedFactor = clamp(0.35 + Math.max(0, speedBefore) / 18, 0.35, 1);
    const targetYawRate = -steer * (hb ? C.handbrakeSteer : C.steerRate) * speedFactor;
    if (rawSteer !== 0) {
      const response = hb ? C.handbrakeResponse : C.steerResponse;
      ice.yawRate += (targetYawRate - ice.yawRate) * (1 - Math.exp(-response * dt));
    } else {
      ice.yawRate *= Math.exp(-C.steerReturn * dt);
    }
    ice.yawRate = clamp(ice.yawRate, -C.handbrakeSteer * 1.15, C.handbrakeSteer * 1.15);
    ice.yaw = wrapAngle(ice.yaw + ice.yawRate * dt);

    // Slight drift assist: with the handbrake off the train eases back toward
    // the far shore and settles a slide, so small mistakes do not snowball.
    if (!hb) {
      if (rawSteer === 0) {
        ice.yaw = wrapAngle(ice.yaw + (-ice.yaw) * (1 - Math.exp(-C.assistAlign * dt)));
      }
      if (Math.abs(ice.slip) > C.assistSlip || rawSteer === 0) {
        const travelYaw = Math.atan2(-ice.vx, -ice.vz);
        const dYaw = wrapAngle(travelYaw - ice.yaw);
        const pull = rawSteer === 0 ? 1 : 0.55;
        ice.yaw = wrapAngle(ice.yaw + dYaw * (1 - Math.exp(-C.assistAlign * pull * dt)));
      }
    }

    const fx = -Math.sin(ice.yaw), fz = -Math.cos(ice.yaw);
    const rx = Math.cos(ice.yaw), rz = -Math.sin(ice.yaw);
    let vf = ice.vx * fx + ice.vz * fz;
    let vr = ice.vx * rx + ice.vz * rz;
    const prevVf = vf;
    const top = clamp(vf / C.maxSpeed, 0, 1);
    vf += C.accel * (hb ? C.handbrakeThrust : 1) * (1 - top * top * 0.55) * dt;
    vf *= Math.exp(-(hb ? C.handbrakeDrag : C.drag) * dt);
    if (vf > C.maxSpeed) vf = C.maxSpeed;
    vr *= Math.exp(-(hb ? C.handbrakeGrip : C.grip) * dt);
    ice.vx = fx * vf + rx * vr;
    ice.vz = fz * vf + rz * vr;
    const lim = C.halfWidth - 1.6;
    let hitSide = false;
    if (ice.x > lim) { ice.x = lim; hitSide = true; if (ice.vx > 0) ice.vx = -ice.vx * 0.22; }
    if (ice.x < -lim) { ice.x = -lim; hitSide = true; if (ice.vx < 0) ice.vx = -ice.vx * 0.22; }
    if (hitSide) {
      ice.vz *= 0.985;
      ice.shake = Math.max(ice.shake, clamp(Math.abs(ice.slip) / 22 + 0.25, 0, 1));
    }
    ice.x += ice.vx * dt;
    ice.z += ice.vz * dt;
    ice.speed = Math.hypot(ice.vx, ice.vz);
    ice.slip = vr;
    ice.time += dt;

    // Body weight transfer: roll into turns and pitch under braking and throttle.
    const accelLong = (vf - prevVf) / Math.max(dt, 1e-4);
    const latAccel = vf * ice.yawRate;
    ice.pitch = damp(ice.pitch, clamp(accelLong * C.bodyPitch, -0.055, 0.055), 5.5, dt);
    ice.roll = damp(ice.roll, clamp(-latAccel * C.bodyRoll, -0.17, 0.17), 6.5, dt);
    ice.shake = Math.max(0, ice.shake - dt * 2.2);

    const pts = [-C.trainHalf, -C.trainHalf / 2, 0, C.trainHalf / 2, C.trainHalf];
    for (const h of ice.world.holes) {
      if (Math.abs(h.z - ice.z) > C.trainHalf + 12) continue;
      const rr = h.r + C.trainRadius;
      for (const p of pts) {
        const wx = ice.x - fx * p;
        const wz = ice.z - fz * p;
        const dx = wx - h.x, dz = wz - h.z;
        if (dx * dx + dz * dz < rr * rr) {
          this.failIce('The train fell through the ice.');
          return;
        }
      }
    }

    const progress = clamp(-ice.z / C.length, 0, 1);
    const ps = -ice.vz;
    let crackSpeed = C.crackBase + progress * C.crackRamp + (ps < C.slowSpeed ? (C.slowSpeed - ps) * C.crackCatch : 0);
    if (ps < 0) crackSpeed += (-ps) * 0.5 + 8;
    ice.crackZ -= crackSpeed * dt;
    ice.gap = ice.crackZ - ice.z;
    if (ice.gap <= 0) {
      this.failIce('The ice broke away behind the train.');
      return;
    }
    if (ice.z <= -C.length) {
      this.winIce();
      return;
    }
    ice.warnCooldown = Math.max(0, ice.warnCooldown - dt);
    if (ice.gap < C.gapWarn && ice.warnCooldown <= 0) {
      ice.warnCooldown = 0.55;
      this.audio.iceCrack();
    }
  }

  failIce(reason) {
    const ice = this.ice;
    if (!ice || ice.phase !== 'running') return;
    ice.phase = 'failed';
    ice.reason = reason;
    ice.failT = 0;
    ice.bonus = 0;
    this.keys.clear();
    document.body.classList.remove('playing');
    this.ui.showIceHud(false);
    this.ui.setCineCount('');
    this.audio.crash();
    this.audio.iceCrack();
    this.audio.playMusic('fail');
  }

  winIce() {
    const ice = this.ice;
    if (!ice || ice.phase !== 'running') return;
    ice.phase = 'won';
    ice.finishT = 0;
    ice.bonus = this.computeTrainBonus(ice.time, ice.stage);
    if (!this.save.trainWon) {
      this.save.trainWon = true;
      this.saveGame();
    }
    this.keys.clear();
    document.body.classList.remove('playing');
    this.ui.showIceHud(false);
    this.ui.setCineCount('');
    this.audio.iceWin();
    this.audio.playMusic('victory');
  }

  updateIce(dt) {
    const ice = this.ice;
    if (!ice) return;
    const C = ICE_DRIFT;
    if (ice.phase === 'cine') {
      this.updateTrainCine(dt);
      return;
    }
    if (ice.phase === 'running') {
      ice.accumulator += dt;
      let steps = 0;
      while (ice.accumulator >= FIXED && steps < 4 && ice.phase === 'running') {
        this.stepIce(FIXED);
        ice.accumulator -= FIXED;
        steps++;
      }
      if (ice.accumulator > FIXED * 2) ice.accumulator = 0;
      if (ice.phase === 'running') {
        if (ice.goClearT > 0) {
          ice.goClearT -= dt;
          if (ice.goClearT <= 0) this.ui.setCineCount('');
        }
        this.ui.updateIceHud({
          progress: clamp(-ice.z / C.length, 0, 1),
          speed: ice.speed,
          danger: ice.gap < C.gapWarn,
        });
      }
    } else if (ice.phase === 'failed') {
      ice.failT += dt;
    } else if (ice.phase === 'won') {
      ice.finishT += dt;
    }
    const live = ice.phase === 'running' || ice.phase === 'won' || ice.phase === 'failed';
    ice.world.tick(this.time, dt, {
      x: ice.x,
      z: ice.z,
      yaw: live ? ice.yaw : 0,
      vx: live ? ice.vx : 0,
      vz: live ? ice.vz : 0,
      speed: live ? ice.speed : 0,
      slip: live ? ice.slip : 0,
      pitch: live ? ice.pitch : 0,
      roll: live ? ice.roll : 0,
      handbrake: live && ice.handbrake,
      crackZ: ice.crackZ,
      sink: ice.phase === 'failed' ? Math.min(7, ice.failT * 7) : 0,
    });
    this.applyIceCamera(dt);
    if (!ice.ending && !this.transitioning) {
      if (ice.phase === 'won' && ice.finishT >= C.winHold) this.finishTrainStage();
      else if (ice.phase === 'failed' && ice.failT >= C.failHold) this.finishTrainStage();
    }
  }

  updateTrainCine(dt) {
    const ice = this.ice;
    if (!ice) return;
    const C = ICE_DRIFT;
    if (dt > 0) ice.cineT += dt;
    const u = clamp(ice.cineT / C.cineTime, 0, 1);
    const s = C.trackLength * (1 - u);
    ice.trackPos = ice.world.trackPoint(s);
    if (!ice.radioStarted && ice.cineT >= C.radioAt) {
      ice.radioStarted = true;
      ice.radioVoiceDur = this.audio.radio(ice.radioLine) || 0;
      this.ui.showCineRadio(ice.radioLine, ice.radioVoiceDur);
    }
    const countWords = ['3', '2', '1', 'Go'];
    let ci = -1;
    for (let i = 0; i < countWords.length; i++) {
      if (ice.cineT >= C.countStart + i * C.countStep) ci = i;
    }
    if (ci !== ice.countIndex) {
      ice.countIndex = ci;
      this.ui.setCineCount(ci >= 0 ? countWords[ci] : '');
    }
    ice.world.tick(this.time, dt, { trackS: s, crackVisible: false });
    const b = clamp((u - 0.42) / 0.5, 0, 1);
    const ease = b * b * (3 - 2 * b);
    this.applyIceFog(1 - ease);
    this.applyIceCamera(dt);
    if (ice.cineT >= C.cineTime && !this.transitioning) {
      this.beginIceRun({ fromCine: true });
    }
  }

  applyIceFog(mixMist) {
    const ice = this.ice;
    const atmo = this.scene.userData && this.scene.userData.atmosphere;
    if (!ice || !atmo || !ice.baseAtmo) return;
    const b = ice.baseAtmo;
    const m = clamp(mixMist, 0, 1);
    if (m <= 0.001) {
      atmo.color.copy(b.color);
      atmo.near = b.near;
      atmo.far = b.far;
      atmo.strength = b.strength;
      return;
    }
    atmo.color.copy(b.color).lerp(ICE_MIST.color, m);
    atmo.near = lerp(b.near, ICE_MIST.near, m);
    atmo.far = lerp(b.far, ICE_MIST.far, m);
    atmo.strength = lerp(b.strength, ICE_MIST.strength, m);
  }

  applyIceCamera(dt) {
    const ice = this.ice;
    if (!ice) return;
    const C = ICE_DRIFT;
    if (ice.phase === 'cine') {
      const tp = ice.trackPos || ice.world.trackPoint(0);
      const t = ice.cineT;
      const fx = -Math.sin(tp.yaw), fz = -Math.cos(tp.yaw);
      const rx = Math.cos(tp.yaw), rz = -Math.sin(tp.yaw);
      const backY = ice.world.trackPoint(clamp(tp.z + 25, 0, C.trackLength));
      const trackBase = tp.y - 0.42;
      const chaseX = tp.x * 0.62;
      const chaseY = trackBase + 11.2 + Math.max(0, backY.y - tp.y - 4);
      const chaseZ = tp.z + 25;
      const chaseLookX = tp.x, chaseLookY = trackBase + 3.4, chaseLookZ = tp.z - 26;
      const cam = this._tmp.v1, look = this._tmp.v2;
      let fov = 62;
      if (t < 2.6) {
        // Front three-quarter shot from down the track, looking back up the mountain.
        const ahead = ice.world.trackPoint(clamp(tp.z - 44, 0, C.trackLength));
        const arx = Math.cos(ahead.yaw), arz = -Math.sin(ahead.yaw);
        const sway = 2.5 + Math.sin(t * 0.9) * 1.5;
        cam.set(ahead.x - arx * sway, ahead.y + 8.8, ahead.z - arz * sway);
        look.set(tp.x + fx * 4, tp.y + 3.4, tp.z + fz * 4);
      } else if (t < 4.7) {
        cam.set(tp.x - fx * 14 + rx * 8, tp.y + 6.4, tp.z - fz * 14 + rz * 8);
        look.set(tp.x + fx * 11, tp.y + 2.6, tp.z + fz * 11);
        fov = 60;
      } else if (t < 6.5) {
        // Rise over the pines and pull in to the chase camera behind the train.
        const a = this._tmp.v3, b = this._tmp.v4;
        a.set(tp.x - fx * 14 + rx * 8, tp.y + 6.4, tp.z - fz * 14 + rz * 8);
        b.set(tp.x + fx * 11, tp.y + 2.6, tp.z + fz * 11);
        const k = clamp((t - 4.7) / 1.8, 0, 1);
        const e = k * k * (3 - 2 * k);
        const eSide = 1 - Math.pow(1 - Math.min(1, k * 1.7), 2);
        cam.set(
          lerp(a.x, chaseX, eSide),
          lerp(a.y, chaseY, e) + Math.sin(e * Math.PI) * 5.5,
          lerp(a.z, chaseZ, eSide)
        );
        look.set(lerp(b.x, chaseLookX, e), lerp(b.y, chaseLookY, e), lerp(b.z, chaseLookZ, e));
        fov = lerp(60, 58, e);
      } else {
        cam.set(chaseX, chaseY, chaseZ);
        look.set(chaseLookX, chaseLookY, chaseLookZ);
        fov = 58;
      }
      this.setCameraFov(fov);
      this.camera.position.set(cam.x, cam.y + Math.sin(t * 13) * 0.045, cam.z);
      this.camera.lookAt(look.x, look.y, look.z);
      this.camera.rotateZ(Math.sin(t * 1.1) * 0.008);
    } else if (ice.phase === 'running') {
      const speed01 = clamp((ice.speed - C.startSpeed) / Math.max(1, C.maxSpeed - C.startSpeed), 0, 1);
      ice.camFov = damp(ice.camFov, 58 + speed01 * 14, 2.6, dt);
      this.setCameraFov(ice.camFov);
      // Springy chase camera gives the train weight.
      const k = dt > 0 ? 1 - Math.exp(-4.6 * dt) : 1;
      ice.camX += (ice.x * 0.62 - ice.camX) * k;
      ice.camZ += (ice.z + 25 + speed01 * 4 - ice.camZ) * k;
      const yTarget = 11.2 + Math.sin(ice.time * 11) * 0.045 - (ice.handbrake ? 0.4 : 0);
      ice.camY += (yTarget - ice.camY) * (dt > 0 ? 1 - Math.exp(-5 * dt) : 1);
      const lookK = dt > 0 ? 1 - Math.exp(-5.5 * dt) : 1;
      ice.camLookX += (ice.x + ice.vx * 0.16 - ice.camLookX) * lookK;
      ice.camLookZ += (ice.z - 18 - ice.speed * 0.22 - ice.camLookZ) * lookK;
      const danger = clamp(1 - ice.gap / C.gapWarn, 0, 1);
      const sh = danger * 0.38 + 0.025 * speed01 + (ice.shake || 0) * 0.22;
      const ox = (Math.random() - 0.5) * sh * 1.4;
      const oy = (Math.random() - 0.5) * sh;
      this.camera.position.set(ice.camX + ox, ice.camY + oy, ice.camZ);
      this.camera.lookAt(ice.camLookX, 3.4, ice.camLookZ);
      this.camera.rotateZ(clamp((ice.roll || 0) * 0.35 + (ice.yawRate || 0) * 0.045, -0.085, 0.085));
    } else if (ice.phase === 'won') {
      this.setCameraFov(60);
      const a = 0.7 + ice.finishT * 0.35;
      const r = 27;
      this.camera.position.set(ice.x + Math.sin(a) * r, 13 + Math.sin(ice.finishT) * 0.6, ice.z + Math.cos(a) * r);
      this.camera.lookAt(ice.x, 4, ice.z);
    } else {
      this.setCameraFov(60);
      const sh = Math.min(0.35, ice.failT * 0.9);
      this.camera.position.set(ice.camX + (Math.random() - 0.5) * sh, ice.camY + (Math.random() - 0.5) * sh, ice.camZ);
      this.camera.lookAt(ice.x * 0.85, 1.8, ice.z - 15);
    }
    this.camera.updateMatrixWorld(true);
  }

  async startCityDirect(cityId) {
    if (this.transitioning) return;
    if (!CITIES[cityId]) return;
    this.transitioning = true;
    this.entryCityId = cityId;
    this.state = 'transition';
    this.ui.hideMenus();
    this.ui.showHUD(false);
    document.body.classList.remove('playing');
    this.audio.setPaused(false);
    this.audio.setMissileProximity(0);
    await this.ui.fadeTo(1, 160);
    this.clearGameplay();
    this.clearScene();
    this.setupCity(cityId);
    await this.ui.fadeTo(0, 220);
    this.transitioning = false;
    this.beginPlayState();
  }

  beginPlayState() {
    this.state = 'playing';
    this.accumulator = 0;
    this.firing = false;
    this.keys.clear();
    this.mouseStick.x = 0;
    this.mouseStick.y = 0;
    this.touchStick.x = 0;
    this.touchStick.y = 0;
    document.body.classList.add('playing');
    this.audio.setPaused(false);
    this.ui.hideMenus();
    this.ui.setHudCity(this.hudBannerCity());
    this.ui.showHUD(true);
    this.refreshHUD(true);
    this.audio.playMusic(this.city.music, this.secretCarol && this.city.id === 'telAviv' ? 'carolOfTheBells' : null);
    if (this.city.id === 'baghdad' && this.city.startRadio && !this.session.baghdadStarted) {
      this.session.baghdadStarted = true;
      this.queueRadio(this.city.startRadio, 'start');
    }
    if (this.secretTunnel && this.city.id === 'telAviv') this.startSecretTunnelRun();
    if (this.lockRequired && this.pointerLockSupported && !this.locked) {
      this.openPause();
    }
  }

  startSecretTunnelRun() {
    const w = this.cityWorld;
    if (!w || !w.tunnel || !this.player) return;
    for (const e of this.enemies) {
      if (e.alive && e.type === 'battery') this.transformEnemy(e, 'secret');
    }
    w.openTunnel();
    this.tunnelMood = false;
    const s0 = w.tunnel.samples[0];
    const p = this.player;
    p.pos.set(s0.x - 80, clamp(s0.h * 0.58, 10, 26), s0.z);
    p.yaw = Math.atan2(-s0.tx, -s0.tz);
    p.pitch = 0;
    p.roll = 0;
    p.yawVel = 0;
    p.pitchVel = 0;
    p.rollVel = 0;
    p.rollHold = 0;
    p.speed = lerp(FLIGHT.minSpeed, FLIGHT.maxSpeed, p.throttle) * this.speedFactor;
    this.outOfBounds = false;
    this.shake = 0;
    this.pipeline.resetHistory();
    this.updateCameraRig(0);
    if (this.rig) this.rig.group.updateMatrixWorld(true);
    this.updateReindeerWorld();
    this.scene.updateMatrixWorld(true);
  }

  // -------------------------------------------------------------------------
  // Pause and quit
  // -------------------------------------------------------------------------

  openPause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.firing = false;
    this.keys.clear();
    this.mouseStick.x = 0;
    this.mouseStick.y = 0;
    this.touchStick.x = 0;
    this.touchStick.y = 0;
    document.body.classList.remove('playing');
    this.audio.setPaused(true);
    this.audio.setMissileProximity(0);
    this.ui.showHUD(false);
    this.ui.showPause({ city: this.city });
    this.exitLock();
  }

  resume() {
    if (this.state !== 'paused') return;
    this.ensureAudio();
    this.audio.setPaused(false);
    this.ui.hideMenus();
    this.ui.showHUD(true);
    this.refreshHUD(true);
    this.state = 'playing';
    this.firing = false;
    this.keys.clear();
    this.mouseStick.x = 0;
    this.mouseStick.y = 0;
    this.accumulator = 0;
    document.body.classList.add('playing');
    if (this.lockRequired && this.pointerLockSupported) {
      this.expectUnlock = false;
      this.requestLock();
    }
  }

  quitToTitle() {
    if (this.transitioning) return;
    this.returnToTitleMenu();
  }

  clearScene() {
    disposeScene(this.scene);
    this.scene.background = new THREE.Color(0x0b1230);
    this.northPole = null;
    this.bifrost = null;
    this.ice = null;
    this.hangar = null;
    this.hangarWorld = null;
    this.finale = null;
    this.finaleWorld = null;
    this.fin = null;
    this.domeCine = null;
    this.root = null;
    this.depart = null;
    this.sceneDirty = true;
    this.pipeline.resetHistory();
    if (this.ui) {
      this.ui.showIceHud(false);
      this.ui.clearCine();
    }
  }

  clearGameplay() {
    this.enemies = [];
    this.enemyShots = [];
    this.homing = [];
    this.playerBullets = [];
    this.rockets = [];
    this.pickups = [];
    this.presentDrops = [];
    this.particles = [];
    this.flashes = [];
    this.cheerFliers = [];
    this.cheerAnims = [];
    this.snowGlobes = [];
    this.domeCine = null;
    this.hangar = null;
    this.hangarWorld = null;
    this.finale = null;
    this.finaleWorld = null;
    this.fin = null;
    this.radioQueue = [];
    this.radioBusyUntil = 0;
    this.hitMeshes = [];
    this.waves = [];
    this.rig = null;
    this.player = null;
    this.team = null;
    this.cityWorld = null;
    this.cityId = null;
    this.city = null;
    this.lock = { candidate: null, candidateProgress: 0, target: null, locked: false, lostT: 0, hadCandidate: false };
    this.stats = this.blankStats();
    this.reindeerWorld = {};
    this.heat = 0;
    this.overheated = false;
    this.timeSinceShot = 99;
    this.firing = false;
    this.shake = 0;
    this.dustTimer = 0;
    this.dustCooldown = 0;
    this.muzzleTimer = 0;
    this.outOfBounds = false;
    this.tunnelMood = false;
    this.missileArcAngle = null;
    this.missileArcGrayT = 0;
    this.audio.setMissileProximity(0);
    if (this.ui) {
      this.ui.clearRadio();
      this.ui.updateLock(null);
      this.ui.setLeadPip(null);
      this.ui.setMissileArc(null);
      this.ui.setTurnBack(false);
      this.ui.showIceHud(false);
    }
  }

  // -------------------------------------------------------------------------
  // City setup
  // -------------------------------------------------------------------------

  setCameraFov(fov) {
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  getStick(decay = false, dt = 0) {
    if (decay && dt > 0) {
      const k = Math.exp(-FLIGHT.stickDecay * dt);
      this.mouseStick.x *= k;
      this.mouseStick.y *= k;
    }
    const fallback = !this.pointerLockSupported && !document.body.classList.contains('touch');
    const base = fallback ? this.fallbackMouse : this.mouseStick;
    let x = clamp(base.x + this.touchStick.x, -1, 1);
    let y = clamp(base.y + this.touchStick.y, -1, 1);
    if (Math.abs(x) < FLIGHT.deadzone) x = 0;
    if (Math.abs(y) < FLIGHT.deadzone) y = 0;
    return { x, y };
  }

  setupTeam() {
    this.team = {};
    for (const spec of REINDEER) {
      this.team[spec.id] = {
        id: spec.id, name: spec.name, maxHp: spec.maxHp, hp: spec.maxHp,
        alive: true, isRudolph: !!spec.isRudolph, spec,
      };
    }
    this.recalcTeam();
  }

  recalcTeam() {
    let sp = 0;
    let st = 0;
    for (const spec of REINDEER) {
      const t = this.team[spec.id];
      if (t && t.alive) { sp += spec.speed; st += spec.steer; }
    }
    this.rudolphAlive = !!(this.team.rudolph && this.team.rudolph.alive);
    this.speedFactor = 0.25 + 0.75 * clamp(sp / TOTAL_SPEED_WEIGHT, 0, 1);
    this.turnFactor = 0.2 + 0.8 * clamp(st / TOTAL_STEER_WEIGHT, 0, 1);
  }

  aliveMap() {
    const m = {};
    for (const spec of REINDEER) m[spec.id] = !!(this.team && this.team[spec.id] && this.team[spec.id].alive);
    return m;
  }

  hurtMap() {
    const m = {};
    for (const spec of REINDEER) {
      const t = this.team && this.team[spec.id];
      m[spec.id] = !!(t && t.alive && t.hp / t.maxHp < 0.5);
    }
    return m;
  }

  setupCity(cityId) {
    this.clearGameplay();
    this.cityId = cityId;
    this.city = CITIES[cityId];
    const layout = CITY_LAYOUTS[cityId] || CITY_LAYOUTS.baghdad;
    this.cityWorld = buildCity(this.scene, this.renderer, cityId);
    this.root = this.cityWorld.root;
    const atmo = this.scene.userData.atmosphere;
    if (atmo) {
      this.baseFog = { near: atmo.near, far: atmo.far, strength: atmo.strength };
    } else {
      this.baseFog = { near: 110, far: 1150, strength: 0.58 };
    }
    this.tunnelMood = false;

    this.rig = Models.createPlayerRig();
    this.rig.group.rotation.order = 'YXZ';
    this.rig.setView('reins');
    this.rig.muzzleFlash.visible = false;
    this.root.add(this.rig.group);

    this.setupTeam();
    const th = FLIGHT.throttleStart;
    const bonus = this.trainBonusCity === cityId ? (this.trainBonus || 0) : 0;
    this.player = {
      pos: new THREE.Vector3(layout.arrival.x, layout.arrival.y, layout.arrival.z),
      yaw: 0, pitch: 0, roll: 0,
      yawVel: 0, pitchVel: 0, rollVel: 0, rollHold: 0,
      throttle: th,
      speed: lerp(FLIGHT.minSpeed, FLIGHT.maxSpeed, th) * this.speedFactor,
      health: 100,
      rockets: WEAPONS.rocket.start + bonus,
      dust: WEAPONS.dust.start,
      inTunnel: false,
    };
    this.rig.group.position.copy(this.player.pos);
    this.touchThrottle = null;
    if (this.ui && this.ui.setTouchThrottle) this.ui.setTouchThrottle(th);

    this.stats = this.blankStats();
    this.waves = this.city.waves.map((w) => ({ ...w, spawned: false }));
    this.batterySpawnCount = 0;
    this.entitySeq = 0;
    this.view = 'reins';
    this.setCameraFov(FLIGHT.fovReins);
    this.heat = 0;
    this.overheated = false;
    this.timeSinceShot = 99;
    this.fireTimer = 0;
    this.dustCooldown = 0;
    this.dustTimer = 0;
    this.deliveryCooldown = 0;
    this.cityElapsed = 0;
    this.shake = 0;
    this.outOfBounds = false;
    this.radioBusyUntil = 0;
    this.radioQueue = [];
    this.lock = { candidate: null, candidateProgress: 0, target: null, locked: false, lostT: 0, hadCandidate: false };
    this.enemies = [];
    this.enemyShots = [];
    this.homing = [];
    this.playerBullets = [];
    this.rockets = [];
    this.pickups = [];
    this.presentDrops = [];
    this.cheerFliers = [];
    this.cheerAnims = [];
    this.snowGlobes = [];
    this.hitMeshes = [];
    this.particles = [];
    this.flashes = [];

    this.ui.setHudCity(this.hudBannerCity());
    this.spawnInitialEnemies();
    this.updateCameraRig(0);
    if (this.rig) this.rig.setRudolphLight(this.rudolphLightOn, this.rudolphAlive);
    if (this.rig && this.rig.radar) this.rig.radar.update(this.cityWorld.houses, this.player.pos.x, this.player.pos.z, this.player.yaw, 0);
    this.updateReindeerWorld();
    this.refreshHUD(true);
    this.ui.showHUD(false);
    this.cityWorld.tick(0, 0, this.camera, { rudolphOn: this.rudolphLightOn, x: this.player.pos.x, z: this.player.pos.z });
  }

  toggleView() {
    if (this.state !== 'playing') return;
    this.view = this.view === 'reins' ? 'aim' : 'reins';
    if (this.rig) this.rig.setView(this.view);
    this.setCameraFov(this.view === 'aim' ? FLIGHT.fovAim : FLIGHT.fovReins);
  }

  toggleRudolphLight() {
    if (this.state !== 'playing') return;
    this.rudolphLightOn = !this.rudolphLightOn;
    this.audio.uiClick();
    if (this.rig) this.rig.setRudolphLight(this.rudolphLightOn, this.rudolphAlive);
  }

  // -------------------------------------------------------------------------
  // Flight
  // -------------------------------------------------------------------------

  updateFlight(dt) {
    const p = this.player;
    const keys = this.keys;
    const thr = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
    if (thr !== 0) {
      this.touchThrottle = null;
      p.throttle = clamp(p.throttle + thr * FLIGHT.throttleRate * dt, 0, 1);
    } else if (this.touchThrottle !== null) {
      // Mobile throttle slider sets the throttle directly (0.00 to 1.00).
      p.throttle = clamp(this.touchThrottle, 0, 1);
    }
    const targetSpeed = lerp(FLIGHT.minSpeed, FLIGHT.maxSpeed, p.throttle) * this.speedFactor;
    p.speed += clamp(targetSpeed - p.speed, -FLIGHT.speedEase * dt, FLIGHT.speedEase * dt);

    const stick = this.getStick(true, dt);
    const sx = stick.x;
    const sy = stick.y;
    const rollInput = (keys.has('KeyA') ? 1 : 0) - (keys.has('KeyD') ? 1 : 0);
    const turnF = this.turnFactor;

    // Smoothed angular rates give the sleigh weight without input lag.
    const yawTarget = -sx * FLIGHT.maxYawRate * turnF;
    const pitchTarget = -sy * FLIGHT.maxPitchRate * turnF;
    p.yawVel = damp(p.yawVel, yawTarget, FLIGHT.lookResponse, dt);
    p.pitchVel = damp(p.pitchVel, pitchTarget, FLIGHT.lookResponse, dt);

    // Roll: A and D spin all the way round (full 360). With no roll input the
    // sleigh banks into turns and levels itself, snapping roll back to zero.
    if (rollInput !== 0) {
      p.rollVel = damp(p.rollVel, rollInput * FLIGHT.maxRollRate * turnF, FLIGHT.rollResponse, dt);
      p.roll = wrapAngle(p.roll + p.rollVel * dt);
      p.rollHold = 0.12;
    } else {
      p.rollVel = damp(p.rollVel, 0, 18, dt);
      p.rollHold = Math.max(0, p.rollHold - dt);
      if (p.rollHold > 0) {
        p.roll = wrapAngle(p.roll + p.rollVel * dt);
      } else {
        const bankTarget = clamp(-sx * FLIGHT.autoBank, -0.5, 0.5) * turnF;
        p.roll = wrapAngle(approachAngle(p.roll, bankTarget, FLIGHT.autoLevelRate * turnF * dt));
      }
    }

    // Mouse look uses the sleigh's own axes, so steering stays natural at any
    // roll angle, including inverted after a full roll.
    const q = this._tmp.q1.setFromEuler(this._tmp.e1.set(p.pitch, p.yaw, p.roll, 'YXZ'));
    this._tmp.q2.setFromEuler(this._tmp.e2.set(p.pitchVel * dt, p.yawVel * dt, 0, 'YXZ'));
    q.multiply(this._tmp.q2);
    this._tmp.e1.setFromQuaternion(q, 'YXZ');
    p.pitch = clamp(this._tmp.e1.x, -FLIGHT.maxPitch, FLIGHT.maxPitch);
    p.yaw = wrapAngle(this._tmp.e1.y);
    p.roll = wrapAngle(this._tmp.e1.z);

    q.setFromEuler(this._tmp.e1.set(p.pitch, p.yaw, p.roll, 'YXZ'));
    const fwd = this._tmp.v1.set(0, 0, -1).applyQuaternion(q);
    p.pos.addScaledVector(fwd, p.speed * dt);
    if (p.pos.y > FLIGHT.ceiling) {
      p.pos.y = FLIGHT.ceiling;
      if (p.pitch > 0) p.pitch = 0;
    }

    const inside = this.cityWorld.isInsideBoundary(p.pos);
    this.outOfBounds = !inside;
    if (!inside) {
      const proj = this.cityWorld.projectToBoundary(p.pos);
      p.pos.x = proj.x;
      p.pos.z = proj.z;
      const dx = proj.turnTarget.x - p.pos.x;
      const dz = proj.turnTarget.z - p.pos.z;
      const targetYaw = Math.atan2(-dx, -dz);
      p.yaw = approachAngle(p.yaw, targetYaw, 1.05 * dt);
    }

    this.checkFlightCrash();
    if (this.state !== 'playing') return;
    this.updateCameraRig(dt);
    this.updateReindeerWorld();
  }

  checkFlightCrash() {
    const w = this.cityWorld;
    const p = this.player;
    let tunnelInterior = false;
    let skipBuildings = false;
    if (w.tunnel && w.tunnel.open) {
      const info = w.tunnel.corridorInfo(p.pos);
      if (info.inside) {
        skipBuildings = true;
        const lastIdx = w.tunnel.samples.length - 1;
        tunnelInterior = info.idx >= 1 && info.idx <= lastIdx - 1;
        if (info.idx > 2) w.tunnel.entered = true;
        const reason = w.tunnelCrash(p.pos);
        if (reason && !this.god) { this.failCity(reason, { crash: true }); return; }
        if (reason) this.shake = Math.min(1.4, this.shake + 0.05);
      }
      if (w.tunnel.entered && !w.tunnel.exited) {
        const last = w.tunnel.samples[w.tunnel.samples.length - 1];
        if (p.pos.x > last.x + 2.5) {
          w.tunnel.exited = true;
          this.onTunnelExit();
        }
      }
    } else if (w.tunnel) {
      // Before the tunnel opens, keep the closed gate area from letting the sleigh slide through.
      const info = w.tunnel.corridorInfo(p.pos);
      if (info.inside) skipBuildings = true;
    }
    if (!skipBuildings && w.buildingCrash(p.pos) && !this.god) {
      this.failCity('Crashed into a building.', { crash: true });
      return;
    }
    if (p.pos.y <= FLIGHT.groundFail && !this.god) {
      this.failCity('Crashed into the ground.', { crash: true });
      return;
    }
    if (this.state !== 'playing') return;
    this.player.inTunnel = tunnelInterior;
    this.setTunnelMood(tunnelInterior);
  }

  setTunnelMood(on) {
    if (on === this.tunnelMood) return;
    this.tunnelMood = on;
    const atmo = this.scene.userData.atmosphere;
    if (!atmo) return;
    if (on) {
      atmo.near = 12;
      atmo.far = 980;
      atmo.strength = 0.32;
    } else {
      atmo.near = this.baseFog.near;
      atmo.far = this.baseFog.far;
      atmo.strength = this.baseFog.strength;
    }
  }

  hudBannerCity() {
    const c = this.city;
    if (c && c.id === 'telAviv') {
      const exited = !!(this.cityWorld && this.cityWorld.tunnel && this.cityWorld.tunnel.exited);
      return exited ? { ...c, flag: 'israel', name: 'Israel' } : { ...c, flag: 'palestine', name: 'Palestine' };
    }
    return c;
  }

  onTunnelExit() {
    if (this.state !== 'playing') return;
    this.audio.uiClick();
    this.spawnFlash(this.player.pos.clone(), 0xffe7a0, 26, 0.5);
    this.ui.setHudBanner(this.hudBannerCity());
    this.queueRadio('Final district. Watch for more threats.', 'medium');
    this.checkWaves();
  }

  updateCameraRig(dt) {
    const p = this.player;
    const q = this._tmp.q1.setFromEuler(this._tmp.e1.set(p.pitch, p.yaw, p.roll, 'YXZ'));
    if (this.rig) {
      this.rig.group.position.copy(p.pos);
      this.rig.group.quaternion.copy(q);
    }
    const camPos = this._tmp.v2.copy(p.pos);
    if (this.view === 'aim') camPos.y += 0.45;
    this.camera.position.copy(camPos);
    this.camera.quaternion.copy(q);
    if (this.shake > 0.001 && dt > 0) {
      const s = this.shake;
      this.camera.rotateX((Math.random() - 0.5) * s * 0.022);
      this.camera.rotateY((Math.random() - 0.5) * s * 0.022);
      this.camera.rotateZ((Math.random() - 0.5) * s * 0.026);
      this.shake = Math.max(0, s - dt * (2.0 + s * 3.5));
    }
    this.camera.updateMatrixWorld(true);
  }

  updateReindeerWorld() {
    if (!this.rig) return;
    for (const spec of REINDEER) {
      const tr = this.rig.teamRigs[spec.id];
      if (!tr) continue;
      const out = this.reindeerWorld[spec.id] || (this.reindeerWorld[spec.id] = new THREE.Vector3());
      out.set(0, 0, 0);
      tr.group.localToWorld(out);
    }
  }

  projectToScreen(world, out = {}) {
    const v = this._tmp.projected.copy(world).project(this.camera);
    out.x = (v.x * 0.5 + 0.5) * window.innerWidth;
    out.y = (-v.y * 0.5 + 0.5) * window.innerHeight;
    out.inFront = v.z > -1 && v.z < 1;
    out.onScreen = out.inFront && out.x >= -40 && out.x <= window.innerWidth + 40 && out.y >= -40 && out.y <= window.innerHeight + 40;
    return out;
  }

  // -------------------------------------------------------------------------
  // Houses and deliveries
  // -------------------------------------------------------------------------

  updateHouses(dt) {
    this.deliveryCooldown = Math.max(0, this.deliveryCooldown - dt);
    for (const h of this.cityWorld.houses) {
      if (h.delivered) continue;
      const dx = this.player.pos.x - h.x;
      const dz = this.player.pos.z - h.z;
      if (dx * dx + dz * dz <= 24 * 24 && Math.abs(this.player.pos.y - h.ringY) <= 12 && this.deliveryCooldown <= 0) {
        this.deliverHouse(h);
        if (this.state !== 'playing') return;
      }
    }
  }

  deliverHouse(h) {
    h.delivered = true;
    h.ring.group.visible = false;
    if (h.model.snowCap) h.model.snowCap.visible = true;
    if (h.model.lights) h.model.lights.visible = true;
    const mesh = Models.createPresentModel();
    mesh.scale.setScalar(2.3);
    mesh.position.copy(this.player.pos);
    this.root.add(mesh);
    this.presentDrops.push({
      mesh, start: this.player.pos.clone(), end: new THREE.Vector3(h.x, h.model.height + 2.6, h.z), t: 0, dur: 0.62, spin: rand(2, 4),
    });
    this.stats.presents++;
    this.deliveryCooldown = 0.75;
    this.audio.ringPass();
    this.shake = Math.min(1.0, this.shake + 0.2);
    this.spawnFlash(new THREE.Vector3(h.x, h.ringY, h.z), 0xffe7a0, 34, 0.45);
    this.spawnBurst(new THREE.Vector3(h.x, h.ringY, h.z), CHEER_COLORS, 26, { speed: 15, size: 1.2, life: 0.9, gravity: 6 });
    this.cityWorld.setCheer(this.computeCheer());
    this.refreshHUD();
    const remaining = this.city.houses - this.stats.presents;
    if (remaining === 1 && this.city.houses > 1) this.queueRadio(RADIO.lastPresent, 'low');
    this.checkWin();
  }

  computeCheer() {
    const pr = this.city.houses > 0 ? this.stats.presents / this.city.houses : 0;
    const th = this.city.threats > 0 ? this.stats.threatsTransformed / this.city.threats : 0;
    let c = 0.45 * pr + 0.35 * th;
    if (this.city.id === 'telAviv') c += 0.2 * clamp(this.stats.batteriesTransformed / 3, 0, 1);
    else c += 0.2 * th;
    return clamp(c, 0, 1);
  }

  updatePresentDrops(dt) {
    for (let i = this.presentDrops.length - 1; i >= 0; i--) {
      const d = this.presentDrops[i];
      d.t += dt;
      const u = clamp(d.t / d.dur, 0, 1);
      d.mesh.position.lerpVectors(d.start, d.end, u);
      d.mesh.position.y += Math.sin(u * Math.PI) * 16;
      d.mesh.rotation.y += dt * d.spin;
      d.mesh.rotation.x += dt * d.spin * 0.4;
      d.mesh.scale.setScalar(2.3 - u * 0.7);
      if (u >= 1) {
        this.root.remove(d.mesh);
        this.presentDrops.splice(i, 1);
        this.spawnFlash(d.end.clone(), 0xffe7a0, 16, 0.35);
        this.spawnBurst(d.end.clone(), CONF_COLORS, 14, { speed: 9, size: 0.9, life: 0.7, gravity: 5 });
      }
    }
  }

  // -------------------------------------------------------------------------
  // Lock-on and lead pip
  // -------------------------------------------------------------------------

  targetAlive(target) {
    if (!target) return false;
    const ref = target.ref;
    if (!ref) return false;
    if (target.kind === 'threat') return !!ref.alive;
    return target.kind === 'interceptor' && !!ref.alive && ref.kind === 'interceptor';
  }

  targetCenter(target, out) {
    const ref = target.ref;
    if (target.kind === 'threat') {
      out.copy(ref.group.position);
      out.y += ref.lockY;
    } else {
      out.copy(ref.pos);
    }
    return out;
  }

  targetVelocity(target, out) {
    if (target.kind === 'threat' && target.ref.vel) out.copy(target.ref.vel);
    else out.set(0, 0, 0);
    return out;
  }

  lineBlocked(a, b) {
    const w = this.cityWorld;
    if (!w || !w.colliders) return false;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const steps = 9;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = a.x + dx * t, y = a.y + dy * t, z = a.z + dz * t;
      if (y < 0.6) continue;
      for (const c of w.colliders) {
        if (x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ && y <= c.top) return true;
      }
    }
    return false;
  }

  clearLock() {
    this.lock.locked = false;
    this.lock.target = null;
    this.lock.candidate = null;
    this.lock.candidateProgress = 0;
    this.lock.lostT = 0;
    this.lock.hadCandidate = false;
    if (this.ui) this.ui.updateLock(null);
  }

  updateLockOn(dt) {
    const l = this.lock;
    const camPos = this.camera.position;
    const fwd = this._tmp.v1.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const to = this._tmp.v2;
    const center = this._tmp.v3;
    const aliveR = this.rudolphAlive;
    const range = aliveR ? 450 : 260;
    const coneDeg = aliveR ? 5 : 2.5;
    const coneCos = Math.cos(coneDeg * Math.PI / 180);
    const lockTime = aliveR ? 0.7 : 1.2;

    if (l.locked) {
      const target = l.target;
      let valid = this.targetAlive(target);
      if (valid) {
        this.targetCenter(target, center);
        to.copy(center).sub(camPos);
        const dist = to.length();
        if (dist < 0.01) valid = false;
        else {
          to.divideScalar(dist);
          const ang = Math.acos(clamp(to.dot(fwd), -1, 1)) * 180 / Math.PI;
          if (dist > range * 1.25 || ang > (aliveR ? 10 : 5.5)) valid = false;
          else if (this.lineBlocked(camPos, center)) valid = false;
        }
      }
      if (valid) {
        l.lostT = 0;
        const proj = this.projectToScreen(center, {});
        if (proj.onScreen) this.ui.updateLock({ x: proj.x, y: proj.y, progress: 1, locked: true });
        else this.ui.updateLock(null);
        this.updateLeadPip(fwd);
        return;
      }
      l.locked = false;
      l.target = null;
      l.candidate = null;
      l.candidateProgress = 0;
      l.lostT += dt;
      if (l.lostT > 0.2) {
        this.audio.lockLost();
        l.lostT = 0;
      }
      this.ui.updateLock(null);
    }

    let best = null;
    let bestDot = coneCos;
    const consider = (target, c) => {
      to.copy(c).sub(camPos);
      const dist = to.length();
      if (dist > range || dist < 8) return;
      to.divideScalar(dist);
      const dot = to.dot(fwd);
      if (dot < bestDot) return;
      if (this.lineBlocked(camPos, c)) return;
      bestDot = dot;
      best = target;
    };
    const c = this._tmp.v4;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      this.targetCenter({ kind: 'threat', ref: e }, c);
      consider({ kind: 'threat', ref: e }, c);
    }
    for (const m of this.homing) {
      if (!m.alive || m.kind !== 'interceptor') continue;
      c.copy(m.pos);
      consider({ kind: 'interceptor', ref: m }, c);
    }

    if (best) {
      const prev = l.candidate;
      const same = prev && prev.kind === best.kind && prev.ref === best.ref;
      if (!same) {
        if (prev && l.candidateProgress > 0.15) this.audio.lockLost();
        l.candidate = best;
        l.candidateProgress = 0;
        this.audio.lockTick();
      } else {
        l.candidateProgress += dt / lockTime;
      }
      if (l.candidateProgress >= 1) {
        l.candidateProgress = 1;
        l.locked = true;
        l.target = best;
        this.audio.lockOn();
      }
      this.targetCenter(best, center);
      const proj = this.projectToScreen(center, {});
      if (proj.onScreen) {
        this.ui.updateLock({ x: proj.x, y: proj.y, progress: l.locked ? 1 : clamp(l.candidateProgress, 0, 1), locked: l.locked });
      } else {
        this.ui.updateLock(null);
      }
    } else {
      if (l.candidate && l.candidateProgress > 0.25) this.audio.lockLost();
      l.candidate = null;
      l.candidateProgress = 0;
      this.ui.updateLock(null);
    }
    this.updateLeadPip(fwd);
  }

  updateLeadPip(fwd) {
    if (!this.rudolphAlive || !this.root) { this.ui.setLeadPip(null); return; }
    const camPos = this.camera.position;
    const to = this._tmp.v2;
    const center = this._tmp.v3;
    const cone = Math.cos(9 * Math.PI / 180);
    let best = null;
    let bestDot = cone;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      this.targetCenter({ kind: 'threat', ref: e }, center);
      to.copy(center).sub(camPos);
      const dist = to.length();
      if (dist > 800 || dist < 10) continue;
      to.divideScalar(dist);
      const dot = to.dot(fwd);
      if (dot <= bestDot) continue;
      if (this.lineBlocked(camPos, center)) continue;
      bestDot = dot;
      best = { enemy: e, dist, center: center.clone() };
    }
    if (!best) { this.ui.setLeadPip(null); return; }
    const tLead = best.dist / WEAPONS.blaster.speed;
    const vel = best.enemy.vel || to.set(0, 0, 0);
    const predicted = center.copy(best.center).addScaledVector(vel, tLead * 0.85);
    const proj = this.projectToScreen(predicted, {});
    if (proj.onScreen) this.ui.setLeadPip({ x: proj.x, y: proj.y });
    else this.ui.setLeadPip(null);
  }

  // -------------------------------------------------------------------------
  // Player weapons
  // -------------------------------------------------------------------------

  orientZ(mesh, dir) {
    mesh.quaternion.setFromUnitVectors(this._zAxis || (this._zAxis = new THREE.Vector3(0, 0, 1)), dir);
  }

  updateWeapons(dt) {
    this.timeSinceShot += dt;
    if (this.timeSinceShot > WEAPONS.blaster.coolDelay) {
      this.heat = Math.max(0, this.heat - WEAPONS.blaster.coolRate * dt);
    }
    if (this.overheated && this.heat <= WEAPONS.blaster.overheatReset) {
      this.overheated = false;
      this.audio.readyClick();
    }
    if (this.firing && !this.overheated) {
      this.fireTimer -= dt;
      let guard = 0;
      while (this.fireTimer <= 0 && !this.overheated && guard < 2) {
        this.fireBlaster();
        this.fireTimer += 1 / WEAPONS.blaster.fireRate;
        guard++;
      }
      if (this.fireTimer < 0) this.fireTimer = 0;
    } else {
      if (!this.firing) this.fireTimer = 0;
    }
    this.dustCooldown = Math.max(0, this.dustCooldown - dt);
    this.dustTimer = Math.max(0, this.dustTimer - dt);
    this.updatePlayerBullets(dt);
    if (this.state !== 'playing') return;
    this.updateRockets(dt);
    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0 && this.rig) this.rig.muzzleFlash.visible = false;
    }
    this.ui.updateHeat(this.heat, this.overheated);
  }

  fireBlaster() {
    const cam = this.camera;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const upV = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const origin = cam.position.clone().addScaledVector(fwd, 3.4).addScaledVector(right, 0.55).addScaledVector(upV, -0.4);
    const dir = fwd.clone().normalize();
    const mesh = new THREE.Mesh(this.tracerGeo, this.tracerMats.blaster);
    mesh.scale.set(0.34, 0.34, 7.5);
    mesh.position.copy(origin);
    this.orientZ(mesh, dir);
    this.root.add(mesh);
    this.playerBullets.push({ mesh, pos: origin, prevPos: origin.clone(), dir, speed: WEAPONS.blaster.speed, life: 1.8 });
    this.audio.blaster();
    this.stats.blasterShots++;
    this.heat += WEAPONS.blaster.heatPerShot;
    this.timeSinceShot = 0;
    if (this.heat >= WEAPONS.blaster.maxHeat) {
      this.heat = WEAPONS.blaster.maxHeat;
      this.overheated = true;
      this.audio.overheat();
    }
    this.muzzleTimer = 0.045;
    if (this.rig) {
      this.rig.muzzleFlash.visible = true;
      this.rig.muzzleFlash.scale.setScalar(rand(1.7, 2.6));
    }
    this.shake = Math.min(1, this.shake + 0.05);
  }

  removeBullet(index) {
    const b = this.playerBullets[index];
    if (!b) return;
    if (this.root) this.root.remove(b.mesh);
    this.playerBullets.splice(index, 1);
  }

  updatePlayerBullets(dt) {
    if (!this.playerBullets.length) return;
    this.scene.updateMatrixWorld(true);
    const ray = this._tmp.ray;
    for (let i = this.playerBullets.length - 1; i >= 0; i--) {
      const b = this.playerBullets[i];
      b.prevPos.copy(b.pos);
      b.pos.addScaledVector(b.dir, b.speed * dt);
      b.life -= dt;
      b.mesh.position.copy(b.pos);
      if (this.hitMeshes.length) {
        ray.set(b.prevPos, b.dir);
        ray.near = 0;
        ray.far = b.speed * dt + 1.0;
        const hits = ray.intersectObjects(this.hitMeshes, false);
        if (hits.length) {
          const hit = hits[0];
          const obj = hit.object;
          this.spawnBurst(hit.point.clone(), [0xfff0b0, 0xffffff, 0xffd166], 5, { speed: 7, size: 0.55, life: 0.35, gravity: 2 });
          if (obj.userData.enemy) {
            this.stats.blasterHits++;
            this.ui.flashHit(false);
            this.applyEnemyDamage(obj.userData.enemy, obj.userData.part, WEAPONS.blaster.damage, 'blaster', hit.point.clone());
          } else if (obj.userData.interceptor) {
            this.stats.blasterHits++;
            this.ui.flashHit(false);
            this.damageInterceptor(obj.userData.interceptor, WEAPONS.blaster.damage, 'blaster', hit.point.clone());
          }
          this.removeBullet(i);
          continue;
        }
      }
      if (b.life <= 0 || b.pos.y < 0.1 || b.pos.distanceToSquared(this.player.pos) > 1300 * 1300) this.removeBullet(i);
    }
  }

  fireRocketAction() {
    if (this.state !== 'playing' || !this.player) return;
    const l = this.lock;
    if (!l.locked || !this.targetAlive(l.target)) { this.audio.dryClick(); return; }
    if (this.player.rockets <= 0) { this.audio.dryClick(); return; }
    this.player.rockets--;
    this.stats.rocketsFired++;
    const cam = this.camera;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const upV = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const origin = cam.position.clone().addScaledVector(fwd, 2.6).addScaledVector(right, 0.6).addScaledVector(upV, -1.3);
    const mesh = Models.createPresentRocketMesh();
    mesh.position.copy(origin);
    this.orientZ(mesh, fwd);
    this.root.add(mesh);
    this.rockets.push({
      mesh, pos: origin, dir: fwd.clone(), speed: WEAPONS.rocket.speed, turnRate: WEAPONS.rocket.turnRate,
      life: WEAPONS.rocket.life, target: l.target, trailT: 0,
    });
    this.audio.rocketLaunch();
    this.shake = Math.min(1.2, this.shake + 0.22);
    this.clearLock();
    this.refreshHUD();
  }

  removeRocket(index) {
    const r = this.rockets[index];
    if (!r) return;
    if (this.root) this.root.remove(r.mesh);
    this.rockets.splice(index, 1);
  }

  updateRockets(dt) {
    if (!this.rockets.length) return;
    this.scene.updateMatrixWorld(true);
    const center = this._tmp.v1;
    const to = this._tmp.v2;
    const desired = this._tmp.v3;
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.life -= dt;
      let impacted = false;
      if (this.targetAlive(r.target)) {
        this.targetCenter(r.target, center);
        to.copy(center).sub(r.pos);
        const dist = to.length();
        const hitR = r.target.kind === 'interceptor' ? 5.5 : Math.max(6, r.target.ref.radius || 6);
        if (dist <= hitR) {
          const point = r.pos.clone();
          this.spawnBurst(point, CONF_COLORS, 28, { speed: 20, size: 1.4, life: 1.0, gravity: 6, up: 4 });
          this.spawnFlash(point, 0xffe7a0, 24, 0.35);
          this.audio.rocketImpact();
          this.shake = Math.min(1.2, this.shake + 0.18);
          if (r.target.kind === 'threat' && r.target.ref.alive) {
            const enemy = r.target.ref;
            this.applyEnemyDamage(enemy, 'hull', WEAPONS.rocket.damage, 'rocket', point);
            if (!enemy.alive) this.stats.rocketHits++;
          } else if (r.target.kind === 'interceptor' && r.target.ref.alive) {
            this.destroyInterceptor(r.target.ref, 'rocket');
            this.stats.rocketHits++;
          }
          this.ui.flashHit(true);
          impacted = true;
        } else if (dist > 0.001) {
          desired.copy(to).divideScalar(dist);
          const ang = Math.acos(clamp(r.dir.dot(desired), -1, 1));
          if (ang > 1e-4) {
            const step = Math.min(1, (r.turnRate * dt) / ang);
            r.dir.lerp(desired, step).normalize();
          }
        }
      }
      if (impacted) { this.removeRocket(i); continue; }
      r.pos.addScaledVector(r.dir, r.speed * dt);
      r.mesh.position.copy(r.pos);
      this.orientZ(r.mesh, r.dir);
      r.trailT -= dt;
      if (r.trailT <= 0) {
        r.trailT = 0.035;
        this.spawnParticle(r.pos.clone().addScaledVector(r.dir, -1.3), CONF_COLORS[(Math.random() * CONF_COLORS.length) | 0], 0.45, 0.5, 1.5, { grav: 0.5 });
      }
      if (r.life <= 0) this.removeRocket(i);
    }
  }

  useFlareDust() {
    if (this.state !== 'playing' || !this.player) return;
    if (this.dustCooldown > 0) return;
    if (this.player.dust <= 0) { this.audio.dryClick(); return; }
    this.player.dust--;
    this.dustCooldown = WEAPONS.dust.cooldown;
    this.dustTimer = WEAPONS.dust.activeTime;
    this.audio.flareDust();
    const fwd = this._tmp.v1.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const back = new THREE.Vector3(-fwd.x, -fwd.y, -fwd.z);
    let fooled = false;
    for (const m of this.homing) {
      if (!m.alive || m.decoyed) continue;
      if ((m.kind === 'missile' || m.kind === 'interceptor') && m.pos.distanceTo(this.player.pos) <= WEAPONS.dust.radius) {
        m.decoyed = true;
        m.decoyT = 0;
        m.decoyPoint = this.player.pos.clone().addScaledVector(back, 85).add(new THREE.Vector3(rand(-28, 28), rand(-18, 18), rand(-28, 28)));
        m.decoyPoint.y = clamp(m.decoyPoint.y, 25, 360);
        fooled = true;
      }
    }
    if (fooled) {
      this.audio.decoy();
      if (!this.stats.decoyFirst) {
        this.stats.decoyFirst = true;
        this.queueRadio(RADIO.decoyFirst, 'medium');
      }
    }
    const cloudPos = this.player.pos.clone().addScaledVector(back, 6).add(new THREE.Vector3(0, -1, 0));
    this.spawnBurst(cloudPos, [0xfff1cf, 0xffffff, 0xffd166, 0xffc0cb, 0xc8f0ff], 36, { speed: 11, size: 1.8, life: 1.3, gravity: 1.5 });
    this.spawnFlash(cloudPos, 0xffe7a0, 18, 0.5);
    this.refreshHUD();
  }

  // -------------------------------------------------------------------------
  // Threat damage and Christmas transformation
  // -------------------------------------------------------------------------

  applyEnemyDamage(enemy, part, amount, source, point) {
    if (!enemy || !enemy.alive) return;
    const pname = enemy.parts[part] ? part : 'hull';
    if (!enemy.parts[pname]) return;
    enemy.parts[pname].hp = Math.max(0, enemy.parts[pname].hp - amount);
    let transform = false;
    if (enemy.type === 'fighter') {
      if (enemy.parts.hull.hp <= 0) transform = true;
      else if (pname !== 'hull' && ENEMIES.fighter.crippleParts.includes(pname) && enemy.parts[pname].hp <= 0) transform = true;
    } else if (enemy.type === 'battery') {
      if (enemy.parts.hull.hp <= 0 || (enemy.parts.podL.hp <= 0 && enemy.parts.podR.hp <= 0)) transform = true;
    } else if (enemy.parts.hull.hp <= 0) {
      transform = true;
    }
    if (enemy.parts.weapon && enemy.parts.weapon.hp <= 0) enemy.weaponDown = true;
    if (transform) this.transformEnemy(enemy, source);
  }

  removeEnemyHitboxes(enemy) {
    for (const hb of enemy.hitboxes) {
      const idx = this.hitMeshes.indexOf(hb);
      if (idx >= 0) this.hitMeshes.splice(idx, 1);
      hb.userData.enemy = null;
    }
  }

  transformEnemy(enemy, source = 'blaster') {
    if (!enemy.alive) return;
    enemy.alive = false;
    enemy.transformed = true;
    const pos = enemy.group.position.clone();
    const rotY = enemy.group.rotation.y;
    this.removeEnemyHitboxes(enemy);
    if (this.root) this.root.remove(enemy.group);
    if ((this.lock.target && this.lock.target.ref === enemy) || (this.lock.candidate && this.lock.candidate.ref === enemy)) {
      this.clearLock();
    }
    const fxPos = pos.clone();
    if (GROUND_TYPES.has(enemy.type)) fxPos.y += enemy.type === 'battery' ? 5 : 3;
    this.spawnBurst(fxPos, CHEER_COLORS, 34, { speed: 20, size: 1.4, life: 1.05, gravity: 6, up: 5 });
    this.spawnFlash(fxPos, 0xffe7a0, enemy.type === 'battery' ? 42 : 24, 0.5);
    this.audio.transform(enemy.type);
    this.shake = Math.min(1.2, this.shake + (enemy.type === 'battery' ? 0.32 : 0.16));

    this.spawnCheerLeftover(enemy, pos, rotY);
    this.spawnPickup(enemy, pos);

    this.stats.threatsTransformed++;
    if (enemy.type === 'battery') {
      this.stats.batteriesTransformed++;
      this.cityWorld.retireDome(enemy.domeIndex);
      if (this.stats.batteriesTransformed === 1) {
        this.queueRadio(RADIO.batteryFirst, 'medium');
      } else if (this.stats.batteriesTransformed === 2) {
        this.queueRadio(RADIO.batterySecond, 'medium');
      } else if (this.stats.batteriesTransformed >= 3) {
        this.cityWorld.openTunnel();
        const s0 = this.cityWorld.tunnel.samples[0];
        this.spawnFlash(new THREE.Vector3(s0.x, 32, s0.z), 0xffe7a0, 55, 0.85);
        this.shake = Math.min(1.4, this.shake + 0.28);
        // In normal play the live dome bursts in a cutscene with the elf call.
        // The secret route and debug hooks skip it and keep the short radio line.
        const playDomeCine = !!this.cityWorld.ironDome && this.state === 'playing'
          && !this.debugMode && source !== 'secret' && !this.domeCine;
        if (!playDomeCine || !this.startDomeCutscene()) {
          this.queueRadio(RADIO.tunnelOpen, 'high');
        }
      }
    }
    this.cityWorld.setCheer(this.computeCheer());
    this.refreshHUD();
    this.checkWaves();
    if (this.state === 'playing') this.checkWin();
  }

  spawnCheerLeftover(enemy, pos, rotY) {
    const root = this.root;
    if (!root) return;
    switch (enemy.type) {
      case 'fighter': {
        const rig = Models.createFlyingReindeerModel(enemy.id);
        rig.group.scale.setScalar(1.72);
        rig.group.position.copy(pos);
        root.add(rig.group);
        const fc = this.cityWorld.finalCenter;
        let cx = 0, cz = 0;
        if (fc && pos.x > fc.x - fc.radius) { cx = fc.x; cz = fc.z; }
        const startAngle = Math.atan2(pos.z - cz, pos.x - cx);
        const startRadius = Math.max(80, Math.hypot(pos.x - cx, pos.z - cz));
        const targetRadius = clamp(startRadius + rand(-80, 80), 150, 420);
        this.cheerFliers.push({
          rig, cx, cz, startAngle, startRadius, targetRadius, startAlt: pos.y,
          targetAlt: clamp(pos.y + rand(-25, 20), 75, 185), angle: startAngle,
          speed: rand(0.3, 0.5), t: 0, phase: rand(0, 6),
        });
        break;
      }
      case 'rpg': {
        const g = Models.createCandyCaneArch();
        g.position.set(pos.x, 0, pos.z);
        g.rotation.y = rotY;
        g.scale.setScalar(1.1);
        root.add(g);
        this.cheerAnims.push({ type: 'candycane', group: g, t: rand(0, 6) });
        break;
      }
      case 'mortar': {
        const m = Models.createSnowMachine();
        m.group.position.set(pos.x, 0, pos.z);
        m.group.rotation.y = rotY;
        root.add(m.group);
        this.cheerAnims.push({ type: 'snowmachine', model: m, group: m.group, rotY, t: rand(0, 4), emitT: 0.1 });
        break;
      }
      case 'aa': {
        const c = Models.createToyCannon();
        c.group.position.set(pos.x, 0, pos.z);
        c.group.rotation.y = rotY;
        root.add(c.group);
        this.cheerAnims.push({ type: 'toycannon', model: c, group: c.group, rotY, t: rand(0, 6), fireT: rand(0.3, 0.9) });
        break;
      }
      case 'missile': {
        const n = Models.createNutcracker();
        n.group.position.set(pos.x, 0, pos.z);
        n.group.rotation.y = rotY;
        n.group.scale.setScalar(0.82);
        root.add(n.group);
        this.cheerAnims.push({ type: 'nutcracker', model: n, group: n.group, baseRot: rotY, t: rand(0, 5) });
        break;
      }
      case 'drone': {
        const top = Models.createSpinningTop();
        top.position.copy(pos);
        root.add(top);
        this.cheerAnims.push({ type: 'top', group: top, baseX: pos.x, baseY: pos.y, baseZ: pos.z, t: rand(0, 5), phase: rand(0, 6) });
        break;
      }
      case 'battery': {
        const globe = Models.createSnowGlobe();
        globe.group.position.set(pos.x, 0, pos.z);
        root.add(globe.group);
        this.snowGlobes.push(globe);
        break;
      }
      default: break;
    }
  }

  spawnPickup(enemy, pos) {
    const group = Models.createCheerPickupModel();
    group.position.copy(pos);
    if (GROUND_TYPES.has(enemy.type)) group.position.y += enemy.type === 'battery' ? 6 : 2.6;
    this.root.add(group);
    this.pickups.push({
      group, baseX: group.position.x, baseZ: group.position.z,
      targetY: clamp(this.player.pos.y + rand(-8, 8), 35, 90),
      state: 'rising', age: 0, t: rand(0, 6), life: WEAPONS.pickup.life,
    });
  }

  updatePickups(dt) {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const k = this.pickups[i];
      k.age += dt;
      k.t += dt;
      const p = k.group.position;
      let collect = false;
      if (k.state === 'rising') {
        p.y = damp(p.y, k.targetY, 1.8, dt);
        p.x = k.baseX + Math.sin(k.t * 0.9) * 2.0;
        p.z = k.baseZ + Math.cos(k.t * 0.8) * 2.0;
        if (k.age > 1.0) {
          const dx = this.player.pos.x - p.x;
          const dy = this.player.pos.y - p.y;
          const dz = this.player.pos.z - p.z;
          if (dx * dx + dy * dy + dz * dz < WEAPONS.pickup.magnet * WEAPONS.pickup.magnet) k.state = 'magnet';
        }
      } else {
        const dx = this.player.pos.x - p.x;
        const dy = this.player.pos.y - p.y;
        const dz = this.player.pos.z - p.z;
        const dist = Math.hypot(dx, dy, dz);
        const step = 42 * dt;
        if (dist <= 5 || step >= dist) collect = true;
        else {
          p.x += (dx / dist) * step;
          p.y += (dy / dist) * step;
          p.z += (dz / dist) * step;
        }
      }
      if (collect) {
        this.player.health = Math.min(100, this.player.health + WEAPONS.pickup.heal);
        this.player.dust = Math.min(WEAPONS.dust.max, this.player.dust + WEAPONS.pickup.dust);
        this.audio.pickup();
        this.spawnBurst(p.clone(), CHEER_COLORS, 16, { speed: 9, size: 0.9, life: 0.6, gravity: 2 });
        this.spawnFlash(p.clone(), 0xffe7a0, 13, 0.3);
        if (this.root) this.root.remove(k.group);
        this.pickups.splice(i, 1);
        this.refreshHUD();
        continue;
      }
      k.group.rotation.y += dt * 1.8;
      k.group.rotation.x = Math.sin(k.t * 1.4) * 0.15;
      k.group.scale.setScalar(0.95 + 0.08 * Math.sin(k.t * 3));
      if (k.age >= k.life) {
        if (this.root) this.root.remove(k.group);
        this.pickups.splice(i, 1);
      }
    }
  }

  updateCheerAnims(dt) {
    for (const f of this.cheerFliers) {
      f.t += dt;
      f.angle += f.speed * dt * 0.55;
      const settle = Math.min(1, f.t / 2.6);
      const ease = 1 - (1 - settle) * (1 - settle);
      const radius = lerp(f.startRadius, f.targetRadius, ease);
      const alt = lerp(f.startAlt, f.targetAlt, ease);
      const x = f.cx + Math.cos(f.angle) * radius;
      const z = f.cz + Math.sin(f.angle) * radius;
      f.rig.group.position.set(x, alt + Math.sin(f.t * 1.5 + f.phase) * 2.4, z);
      f.rig.group.rotation.set(0, Math.atan2(Math.sin(f.angle), -Math.cos(f.angle)), Math.sin(f.t * 1.2 + f.phase) * 0.12, 'YXZ');
      Models.animateReindeer(f.rig, f.t + f.phase, 0.85, f.phase, false);
    }
    for (const a of this.cheerAnims) {
      a.t += dt;
      if (a.type === 'candycane') {
        a.group.rotation.y += Math.sin(a.t * 0.4) * 0.0008;
      } else if (a.type === 'snowmachine') {
        a.group.rotation.y = a.rotY + Math.sin(a.t * 0.45) * 0.2;
        a.emitT -= dt;
        if (a.emitT <= 0 && this.particles.length < 700) {
          a.emitT = 0.085;
          a.group.updateMatrixWorld(true);
          const p = a.model.emitPoint.clone();
          a.group.localToWorld(p);
          this.spawnParticle(p, 0xffffff, rand(1.0, 1.8), rand(1.0, 1.7), 0, { vel: new THREE.Vector3(rand(-5, 5), rand(10, 16), rand(-5, 5)), grav: 5 });
        }
      } else if (a.type === 'toycannon') {
        a.group.rotation.y = a.rotY + Math.sin(a.t * 0.5) * 0.25;
        a.model.key.rotation.z += dt * 2.2;
        a.fireT -= dt;
        if (a.fireT <= 0) {
          a.fireT = 0.62;
          a.group.updateMatrixWorld(true);
          const p = a.model.emitPoint.clone();
          a.group.localToWorld(p);
          this.spawnBurst(p, CONF_COLORS, 12, { speed: 15, size: 0.95, life: 0.9, gravity: 5, up: 6 });
          this.spawnFlash(p, 0xffe7a0, 10, 0.3);
        }
      } else if (a.type === 'nutcracker') {
        a.group.rotation.y = a.baseRot + Math.sin(a.t * 0.6) * 0.12;
        a.model.jaw.rotation.x = Math.max(0, Math.sin(a.t * 3.1)) * 0.22;
      } else if (a.type === 'top') {
        a.group.rotation.y += dt * 6.5;
        a.group.position.set(a.baseX + Math.sin(a.t * 0.7 + a.phase) * 1.6, a.baseY + Math.sin(a.t * 1.8 + a.phase) * 1.0, a.baseZ + Math.cos(a.t * 0.6 + a.phase) * 1.6);
      }
    }
    for (const g of this.snowGlobes) {
      g.snow.rotation.y += dt * 0.6;
      g.snow.rotation.x = Math.sin(this.time * 0.3) * 0.16;
    }
  }

  // -------------------------------------------------------------------------
  // Pickups from transformed threats (helpers above in updatePickups)
  // -------------------------------------------------------------------------

  checkWaves() {
    if (!this.waves || !this.cityWorld) return;
    for (const w of this.waves) {
      if (w.spawned) continue;
      let ready = false;
      if (w.when === 'transformed' && this.stats.threatsTransformed >= w.trigger) ready = true;
      else if (w.when === 'tunnelExit' && this.cityWorld.tunnel && this.cityWorld.tunnel.exited) ready = true;
      if (!ready) continue;
      w.spawned = true;
      for (const [type, count] of Object.entries(w.units)) {
        for (let i = 0; i < count; i++) this.spawnEnemy(type, { wave: true });
      }
      if (w.radio) this.queueRadio(w.radio, 'medium');
      this.audio.sleighBell(0.07);
    }
  }

  // -------------------------------------------------------------------------
  // Iron Dome explosion cutscene (Tel Aviv, third battery transformed)
  // The whole action pauses while the dome bursts and the elf calls in.
  // -------------------------------------------------------------------------

  startDomeCutscene() {
    if (this.state !== 'playing' || !this.cityWorld) return false;
    const dome = this.cityWorld.ironDome;
    if (!dome || this.domeCine) return false;
    const fc = this.cityWorld.finalCenter;
    const cx = fc ? fc.x : dome.group.position.x;
    const cz = fc ? fc.z : dome.group.position.z;
    this.ensureAudio();
    this.state = 'dome';
    this.firing = false;
    this.keys.clear();
    this.mouseStick.x = 0;
    this.mouseStick.y = 0;
    this.touchStick.x = 0;
    this.touchStick.y = 0;
    this.clearLock();
    this.ui.showHUD(false);
    this.ui.clearRadio();
    this.ui.clearCine();
    this.radioQueue = [];
    this.radioBusyUntil = 0;
    document.body.classList.remove('playing');
    this.audio.setMissileProximity(0);
    this.audio.setPaused(false);
    const C = DOME_CINE;
    this.domeCine = {
      t: 0, cx, cz, radius: dome.radius, height: dome.height,
      blasted: false, radioStarted: false, radioVoiceDur: 0,
      line: RADIO.ironDomeDown, duration: C.minLength, ending: false,
    };
    this.audio.domeCharge(C.chargeTime);
    dome.explode();
    this.updateDomeCine(0);
    return true;
  }

  triggerDomeBlastFx(c) {
    this.audio.domeBlast();
    const top = new THREE.Vector3(c.cx, c.height * 0.62, c.cz);
    this.spawnFlash(top, 0xffe7a0, 240, 1.0);
    this.spawnFlash(new THREE.Vector3(c.cx, c.height * 0.45, c.cz + c.radius * 0.35), 0xfff3d0, 120, 0.6);
    const camAng = Math.atan2(this.camera.position.z - c.cz, this.camera.position.x - c.cx);
    for (let i = 0; i < 9; i++) {
      const a = camAng + rand(-1.25, 1.25);
      const el = rand(0.25, 1.15);
      const pos = new THREE.Vector3(
        c.cx + Math.cos(a) * c.radius * Math.sin(el),
        0.2 + Math.cos(el) * c.height,
        c.cz + Math.sin(a) * c.radius * Math.sin(el)
      );
      const warm = i % 3 === 0;
      this.spawnBurst(pos, warm ? [0xffe7a0, 0xffffff, 0xffb04a, 0xff8a3c] : CHEER_COLORS, 18, {
        speed: rand(110, 170), size: rand(16, 24), life: rand(1.3, 1.9), gravity: 26, up: rand(24, 44), drag: 0.55,
      });
      this.spawnFlash(pos, warm ? 0xffd27a : 0xfff3d0, rand(50, 80), rand(0.45, 0.7));
    }
    this.spawnBurst(top, [0xffe7a0, 0xffffff, 0xffc46a], 28, { speed: 190, size: 26, life: 2.1, gravity: 62, up: 85, drag: 0.5 });
  }

  updateDomeCine(dt) {
    const c = this.domeCine;
    if (!c || !this.cityWorld) return;
    const C = DOME_CINE;
    if (dt > 0) c.t += dt;
    const t = c.t;
    if (!c.blasted && t >= C.chargeTime) {
      c.blasted = true;
      this.triggerDomeBlastFx(c);
    }
    if (!c.radioStarted && t >= C.radioAt) {
      c.radioStarted = true;
      c.radioVoiceDur = this.audio.radio(c.line) || 0;
      this.ui.showCineRadio(c.line, c.radioVoiceDur, C.radioHold);
      c.duration = Math.max(C.minLength, t + c.radioVoiceDur + C.radioHold + 0.38 + 0.35);
    }
    // Slow orbit around the dome: push in for the burst, drift back for the call.
    const settle = clamp(t / 2.4, 0, 1);
    const ease = settle * settle * (3 - 2 * settle);
    const tail = clamp((t - Math.max(C.chargeTime + 1.4, c.duration * 0.55)) / 2.2, 0, 1);
    const tailEase = tail * tail * (3 - 2 * tail);
    const orbit = clamp(t / Math.max(0.001, c.duration), 0, 1);
    const ang = 2.66 - orbit * 0.24;
    const dist = lerp(920, 610, ease) + tailEase * 70;
    const camY = lerp(185, 124, ease) + tailEase * 44;
    const lookY = lerp(74, 104, ease);
    let jx = 0, jy = 0, jz = 0, shake = 0;
    const bt = t - C.chargeTime;
    if (bt >= 0) {
      shake = 5.2 * Math.exp(-bt * 2.1) + 1.3 * Math.exp(-bt * 0.7);
      const jt = t * 37;
      jx = Math.sin(jt * 1.31) * shake;
      jy = Math.sin(jt * 1.73 + 1.2) * shake * 0.7;
      jz = Math.cos(jt * 1.17 + 0.4) * shake;
    }
    const cam = this._tmp.v1;
    const look = this._tmp.v2;
    cam.set(c.cx + Math.cos(ang) * dist + jx, camY + jy, c.cz + Math.sin(ang) * dist + jz);
    look.set(c.cx, lookY, c.cz);
    this.setCameraFov(lerp(50, 54, ease));
    this.camera.position.copy(cam);
    this.camera.lookAt(look);
    if (shake > 0.001) this.camera.rotateZ(Math.sin(t * 43) * 0.012 * Math.min(1, shake / 3));
    this.camera.updateMatrixWorld(true);
    const atmo = this.scene.userData.atmosphere;
    if (atmo) atmo.localFog = 0;
    this.cityWorld.tick(this.time, dt, this.camera, this.player ? { rudolphOn: this.rudolphLightOn, x: this.player.pos.x, z: this.player.pos.z } : undefined);
    this.updateParticles(dt);
    this.updateFlashes(dt);
    if (c.radioStarted && t >= c.duration && !c.ending) {
      c.ending = true;
      this.finishDomeCine();
    }
  }

  finishDomeCine() {
    if (this.state !== 'dome') return;
    this.domeCine = null;
    this.ui.clearCine();
    this.ui.clearRadio();
    this.ui.showHUD(true);
    this.state = 'playing';
    this.accumulator = 0;
    this.firing = false;
    this.keys.clear();
    this.mouseStick.x = 0;
    this.mouseStick.y = 0;
    this.touchStick.x = 0;
    this.touchStick.y = 0;
    document.body.classList.add('playing');
    this.refreshHUD(true);
    this.updateCameraRig(0);
    if (this.lockRequired && this.pointerLockSupported && !this.locked) {
      this.openPause();
      return;
    }
    this.checkWin();
  }

  // -------------------------------------------------------------------------
  // Scoring, wins, failures, results
  // -------------------------------------------------------------------------

  calculateResult() {
    const s = this.stats;
    const presentPts = s.presents * SCORING.present;
    const threatPts = s.threatsTransformed * SCORING.threat;
    let reindeerPts = 0;
    for (const r of REINDEER) {
      const t = this.team[r.id];
      if (t && t.alive) reindeerPts += r.isRudolph ? SCORING.rudolph : SCORING.reindeer;
    }
    const blasterAcc = s.blasterShots > 0 ? Math.round(SCORING.blasterAccuracy * clamp(s.blasterHits / s.blasterShots, 0, 1)) : 0;
    const rocketAcc = s.rocketsFired > 0 ? Math.round(SCORING.rocketAccuracy * clamp(s.rocketHits / s.rocketsFired, 0, 1)) : 0;
    const accPts = blasterAcc + rocketAcc;
    const timePts = Math.max(0, Math.round((this.city.parTime - this.cityElapsed) * SCORING.timePerSecond));
    const score = SCORING.win + presentPts + threatPts + reindeerPts + accPts + timePts;
    const stars = score >= this.city.stars3 ? 3 : score >= this.city.stars2 ? 2 : 1;
    const breakdown = `Presents ${fmt(presentPts)} · Threats ${fmt(threatPts)} · Reindeer kept ${fmt(reindeerPts)} · Accuracy ${fmt(accPts)} · Time ${fmt(timePts)} · Win ${fmt(SCORING.win)}`;
    return { score, stars, time: this.cityElapsed, breakdown };
  }

  checkWin() {
    if (this.state !== 'playing' || !this.city) return;
    if (this.stats.presents >= this.city.houses) this.winCity();
  }

  clearCombatProjectiles() {
    if (this.root) {
      for (const s of this.enemyShots) {
        this.root.remove(s.mesh);
        if (s.warning) this.root.remove(s.warning);
      }
      for (const m of this.homing) {
        if (m.hitMesh) {
          const idx = this.hitMeshes.indexOf(m.hitMesh);
          if (idx >= 0) this.hitMeshes.splice(idx, 1);
        }
        m.alive = false;
        this.root.remove(m.mesh);
      }
      for (const r of this.rockets) this.root.remove(r.mesh);
      for (const b of this.playerBullets) this.root.remove(b.mesh);
    }
    this.enemyShots = [];
    this.homing = [];
    this.rockets = [];
    this.playerBullets = [];
  }

  winCity() {
    if (this.state !== 'playing') return;
    this.state = 'victory';
    this.victoryT = 0;
    this.victoryDuration = this.city.id === 'telAviv' ? 5.0 : 1.0;
    this.winBurstT = 0;
    this.firing = false;
    this.keys.clear();
    this.mouseStick.x = 0;
    this.mouseStick.y = 0;
    this.touchStick.x = 0;
    this.touchStick.y = 0;
    document.body.classList.remove('playing');
    this.audio.setMissileProximity(0);
    this.audio.setPaused(false);
    this.audio.playMusic('victory');
    this.ui.showHUD(false);
    this.clearLock();
    if (this.rig) this.rig.setView('aim');
    this.exitLock();
    this.lockRequired = false;
    this.clearCombatProjectiles();
    this.missileArcAngle = null;
    this.missileArcGrayT = 0;
    this.ui.setMissileArc(null);
    this.cityWorld.setCheer(1);
    this.setCameraFov(62);

    const result = this.calculateResult();
    const prevBest = this.save.best[this.city.id] ? { ...this.save.best[this.city.id] } : null;
    this.resultData = { result, prevBest };
    const idx = CITY_ORDER.indexOf(this.city.id);
    this.save.completed[this.city.id] = true;
    if (idx >= 0 && idx < CITY_ORDER.length - 1) this.save.unlocked[CITY_ORDER[idx + 1]] = true;
    if (!prevBest || result.score > prevBest.score) {
      this.save.best[this.city.id] = {
        score: result.score,
        stars: Math.max(result.stars, prevBest ? prevBest.stars : 0),
        time: result.time,
      };
    }
    if (this.city.id === 'telAviv') this.save.campaignComplete = true;
    this.saveGame();
    if (this.city.id === 'telAviv') this.startFinale({ from: 'win' });
  }

  updateVictory(dt) {
    if (!this.cityWorld) return;
    this.victoryT += dt;
    const v = this.victoryT;
    this.winBurstT -= dt;
    if (this.winBurstT <= 0) {
      this.winBurstT = 0.12;
      let pos;
      if (this.city.id === 'telAviv') {
        const a = Math.random() * Math.PI * 2;
        const r = rand(80, 380);
        pos = new THREE.Vector3(Math.cos(a) * r, rand(55, 150), Math.sin(a) * r);
      } else {
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
        pos = this.camera.position.clone().addScaledVector(fwd, rand(25, 70)).add(new THREE.Vector3(rand(-24, 24), rand(-10, 14), rand(-24, 24)));
      }
      this.spawnBurst(pos, CONF_COLORS, 8, { speed: 12, size: 1.2, life: 1.4, gravity: 6, up: 4 });
    }
    if (this.city.id === 'telAviv') {
      const a = v * 0.42 + 0.5;
      const r = 430;
      this.camera.position.set(Math.cos(a) * r, 172 + Math.sin(v * 0.7) * 20, Math.sin(a) * r);
      this.camera.lookAt(0, 26, 0);
      this.camera.updateMatrixWorld(true);
    } else {
      const p = this.player;
      const e = this._tmp.e1.set(p.pitch * 0.25, p.yaw, 0, 'YXZ');
      this.camera.quaternion.setFromEuler(e);
      const f = this._tmp.v1.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
      p.pos.addScaledVector(f, 22 * dt);
      p.pos.y = clamp(p.pos.y, 48, 130);
      this.camera.position.copy(p.pos);
      this.camera.updateMatrixWorld(true);
    }
    this.cityWorld.tick(this.time, dt, this.camera, this.player ? { rudolphOn: this.rudolphLightOn, x: this.player.pos.x, z: this.player.pos.z } : undefined);
    this.updateCheerAnims(dt);
    this.updatePickups(dt);
    this.updatePresentDrops(dt);
    this.updateParticles(dt);
    this.updateFlashes(dt);
    if (this.victoryT >= this.victoryDuration) this.showResultScreen();
  }

  showResultScreen() {
    if (this.state !== 'victory' || !this.resultData) return;
    const { result, prevBest } = this.resultData;
    this.state = 'result';
    this.audio.playMusic('result');
    const idx = CITY_ORDER.indexOf(this.city.id);
    const nextId = idx >= 0 && idx < CITY_ORDER.length - 1 ? CITY_ORDER[idx + 1] : null;
    const primary = nextId
      ? { label: `Continue to ${CITIES[nextId].name}`, action: 'continue-next', city: nextId }
      : { label: 'Back to title', action: 'quit-title' };
    const quiet = this.city.id === 'telAviv' ? null : { label: 'Back to title', action: 'quit-title' };
    const bestLine = prevBest && prevBest.score > result.score ? `Best ${fmt(prevBest.score)}` : '';
    this.ui.showResult({
      city: this.city, stars: result.stars, score: result.score, breakdown: result.breakdown,
      bestLine, primary, quiet, campaignComplete: this.city.id === 'telAviv',
    });
  }

  failCity(reason, opts = {}) {
    if (this.state !== 'playing') return;
    this.state = 'failed';
    this.firing = false;
    this.keys.clear();
    this.mouseStick.x = 0;
    this.mouseStick.y = 0;
    this.touchStick.x = 0;
    this.touchStick.y = 0;
    this.exitLock();
    this.lockRequired = false;
    document.body.classList.remove('playing');
    this.audio.setMissileProximity(0);
    this.audio.setPaused(false);
    this.audio.playMusic('fail');
    this.audio.crash();
    this.ui.showHUD(false);
    this.clearLock();
    this.ui.hideMenus();
    this.ui.showFail({ reason, city: this.city });
    if (opts.crash && this.player) {
      this.shake = 1.2;
      this.spawnBurst(this.player.pos.clone(), [0xffffff, 0xff5a4f, 0xffd166, 0x9a9a9a], 22, { speed: 18, size: 1.5, life: 1.1, gravity: 6 });
      this.spawnFlash(this.player.pos.clone(), 0xffb06a, 30, 0.5);
    }
  }

  // -------------------------------------------------------------------------
  // Damage to sleigh and reindeer
  // -------------------------------------------------------------------------

  damageSleigh(amount) {
    if (this.state !== 'playing' || !this.player || this.player.health <= 0) return;
    if (this.god) return;
    this.player.health = Math.max(0, this.player.health - amount);
    this.shake = Math.min(1.4, this.shake + 0.3 + amount * 0.004);
    this.audio.tone({ freq: 140, endFreq: 55, type: 'triangle', dur: 0.22, gain: 0.1 });
    const fwd = this._tmp.v1.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const p = this.camera.position.clone().addScaledVector(fwd, 1.8).addScaledVector(UP, -0.8);
    this.spawnBurst(p, [0xffd166, 0xff8a3c, 0xffffff], 8, { speed: 9, size: 0.8, life: 0.45, gravity: 4 });
    this.refreshHUD();
    if (this.player.health <= 0) this.failCity('Sleigh health reached zero.', { crash: true });
  }

  damageReindeer(id, amount) {
    if (this.state !== 'playing' || this.god) return;
    const r = this.team && this.team[id];
    if (!r || !r.alive) return;
    r.hp = Math.max(0, r.hp - amount);
    this.audio.reindeerHit();
    const wp = this.reindeerWorld[id];
    if (wp) this.spawnBurst(wp.clone(), [0xffffff, 0xe0c2a0, 0xff5a4f], 9, { speed: 7, size: 0.8, life: 0.6, gravity: 2 });
    this.shake = Math.min(1.2, this.shake + 0.22);
    this.refreshHUD();
    if (r.hp <= 0) this.loseReindeer(r);
  }

  loseReindeer(r) {
    if (!r.alive) return;
    r.alive = false;
    this.recalcTeam();
    const wp = this.reindeerWorld[r.id] ? this.reindeerWorld[r.id].clone() : null;
    if (this.rig) this.rig.refreshReins(this.aliveMap());
    if (wp) {
      this.spawnBurst(wp, [0xffffff, 0xf7f3ea, 0xffd166, 0xd9b38c], 18, { speed: 10, size: 1.1, life: 1.0, gravity: 2.5, up: 2 });
      this.spawnFlash(wp, 0xffffff, 16, 0.35);
    }
    this.audio.reindeerLost();
    if (r.isRudolph) {
      this.clearLock();
      this.queueRadio(RADIO.rudolphLost, 'high');
    } else if (!this.stats.firstReindeerLost) {
      this.stats.firstReindeerLost = true;
      this.queueRadio(RADIO.reindeerLost(r.name), 'high');
    }
    this.refreshHUD();
    const anyAlive = REINDEER.some((spec) => this.team[spec.id].alive);
    if (!anyAlive) this.failCity('All reindeer are lost.', { crash: false });
  }

  nearestLivingReindeer(point) {
    let best = null;
    let bestD = Infinity;
    for (const spec of REINDEER) {
      if (!this.team[spec.id].alive) continue;
      const wp = this.reindeerWorld[spec.id];
      if (!wp) continue;
      const d = wp.distanceToSquared(point);
      if (d < bestD) { bestD = d; best = spec.id; }
    }
    return best;
  }

  damageNearestReindeer(point, amount) {
    const id = this.nearestLivingReindeer(point);
    if (id) this.damageReindeer(id, amount);
  }

  // -------------------------------------------------------------------------
  // Radio
  // -------------------------------------------------------------------------

  queueRadio(text, priority = 'medium') {
    if (!text) return;
    const weights = { start: 0, low: 1, medium: 2, high: 3 };
    const p = weights[priority] !== undefined ? weights[priority] : 2;
    if (this.radioQueue.some((q) => q.text === text)) return;
    this.radioQueue.push({ text, p, order: this.radioOrder++ });
    if (this.radioQueue.length > 6) {
      this.radioQueue.sort((a, b) => (b.p - a.p) || (a.order - b.order));
      this.radioQueue.length = 6;
    }
  }

  pumpRadio() {
    if (this.state !== 'playing' || !this.city) return;
    if (this.cityElapsed < this.radioBusyUntil) return;
    if (!this.radioQueue.length) return;
    let bestIdx = 0;
    for (let i = 1; i < this.radioQueue.length; i++) {
      const a = this.radioQueue[i];
      const b = this.radioQueue[bestIdx];
      if (a.p > b.p || (a.p === b.p && a.order < b.order)) bestIdx = i;
    }
    const [item] = this.radioQueue.splice(bestIdx, 1);
    const voiceDur = this.audio.radio(item.text) || 0;
    const typeDur = Math.max(0.45, item.text.length / 36);
    const total = Math.max(voiceDur, typeDur);
    this.ui.showRadio(item.text, total);
    this.radioBusyUntil = this.cityElapsed + total + 3.5 + 0.45;
  }

  // -------------------------------------------------------------------------
  // HUD refresh
  // -------------------------------------------------------------------------

  refreshHUD(force = false) {
    if (!this.player || !this.city || !this.team) return;
    this.ui.setObjectives(this.stats.presents, this.city.houses, this.stats.threatsTransformed, this.city.threats);
    this.ui.updateReindeer(this.team);
    this.ui.setSleighHealth(this.player.health);
    this.ui.setResources(this.player.dust, this.player.rockets);
    this.ui.updateHeat(this.heat, this.overheated);
    this.ui.setTurnBack(this.outOfBounds);
  }

  // -------------------------------------------------------------------------
  // Enemy spawning
  // -------------------------------------------------------------------------

  spawnInitialEnemies() {
    for (const [type, count] of Object.entries(this.city.initial)) {
      for (let i = 0; i < count; i++) this.spawnEnemy(type, { wave: false });
    }
  }

  spawnEnemy(type, { wave = false } = {}) {
    const s = ENEMIES[type];
    if (!s || !this.cityWorld || !this.city) return null;
    const flag = this.city.flag;
    let model;
    let slot = null;
    if (GROUND_TYPES.has(type)) {
      slot = this.cityWorld.groundSlots.find((g) => g.type === type && !g.used);
      if (!slot) return null;
      slot.used = true;
    }
    switch (type) {
      case 'fighter': model = Models.createFighterModel(flag); break;
      case 'rpg': model = Models.createRpgTeamModel(flag); break;
      case 'mortar': model = Models.createMortarCrewModel(flag); break;
      case 'drone': model = Models.createDroneModel(flag); break;
      case 'aa': model = Models.createAaTruckModel(flag); break;
      case 'missile': model = Models.createMissileLauncherModel(flag); break;
      case 'battery': model = Models.createIronDomeBatteryModel(flag); break;
      default: return null;
    }
    const enemy = {
      id: ++this.entitySeq, kind: 'threat', type, alive: true, transformed: false,
      group: model.group, hitboxes: model.hitboxes, model, parts: {},
      vel: new THREE.Vector3(), lockY: LOCK_Y[type] ?? 0, radius: HIT_RADIUS[type] ?? 6,
      marker: null, emitPoint: null, burning: false, smokeT: 0,
    };
    const hpTable = PART_HP[type] || { hull: 100 };
    for (const [part, hp] of Object.entries(hpTable)) enemy.parts[part] = { hp, max: hp };

    const marker = Models.markerSprite('#ff3b30', s.markerSize);
    marker.position.set(0, s.markerHeight, 0);
    model.group.add(marker);
    enemy.marker = marker;

    if (slot) {
      enemy.home = new THREE.Vector3(slot.x, 0, slot.z);
      enemy.slot = slot;
      enemy.rotY = slot.rot || 0;
      model.group.position.copy(enemy.home);
      model.group.rotation.y = enemy.rotY;
      enemy.emitPoint = model.emitPoint ? model.emitPoint.clone() : new THREE.Vector3(0, 3, 0);
      if (type === 'rpg') {
        enemy.aimGlow = model.aimGlow;
        enemy.aiming = false;
        enemy.aimTimer = 0;
        enemy.fireTimer = rand(1.8, 3.4);
      } else if (type === 'mortar') {
        enemy.fireTimer = rand(2.4, 4.2);
      } else if (type === 'aa') {
        enemy.axis = new THREE.Vector3(slot.ax ?? 0.8, 0, slot.az ?? 0.6).normalize();
        enemy.phase = rand(0, Math.PI * 2);
        enemy.fireTimer = rand(1.8, 3.2);
        enemy.burstLeft = 0; enemy.burstGapT = 0; enemy.burstGap = 0.11; enemy.burstTarget = null; enemy.burstOpts = null;
      } else if (type === 'missile') {
        enemy.fireTimer = rand(2.8, 4.6);
      } else if (type === 'battery') {
        enemy.domeIndex = this.batterySpawnCount++;
        enemy.fireTimer = 2.2 + enemy.domeIndex * 1.25;
        enemy.nextPod = 'L';
        enemy.modelEmit = model.emitPoints;
        enemy.emitPoint = new THREE.Vector3(0, 5, -2);
      }
      if (wave) {
        this.spawnBurst(new THREE.Vector3(slot.x, 3, slot.z), [0xffd166, 0xffffff, 0xffa24a], 14, { speed: 12, size: 1.2, life: 0.7, gravity: 4, up: 4 });
      }
    } else {
      const isFighter = type === 'fighter';
      const p = this.player;
      let x, z, alt;
      if (isFighter) {
        const angle = rand(0, Math.PI * 2);
        const radius = rand(820, 940);
        x = Math.cos(angle) * radius;
        z = Math.sin(angle) * radius;
        alt = clamp(p.pos.y + rand(-10, 45), 100, 290);
      } else {
        // Kamikaze drones enter ahead of the sleigh so their slower speed still closes.
        const fwdX = -Math.sin(p.yaw), fwdZ = -Math.cos(p.yaw);
        const a = Math.atan2(fwdZ, fwdX) + rand(-0.22, 0.22);
        const radius = rand(420, 520);
        x = p.pos.x + Math.cos(a) * radius;
        z = p.pos.z + Math.sin(a) * radius;
        alt = clamp(p.pos.y + rand(-12, 14), 90, 320);
      }
      model.group.position.set(x, alt, z);
      enemy.home = new THREE.Vector3(0, alt, 0);
      enemy.emitPoint = model.emitPoint ? model.emitPoint.clone() : new THREE.Vector3(0, 0, -3);
      enemy.phase = rand(0, 6);
      enemy.group.rotation.order = 'YXZ';
      if (isFighter) {
        enemy.orbitR = rand(s.orbitRadius[0], s.orbitRadius[1]);
        enemy.orbitAngle = Math.atan2(z - p.pos.z, x - p.pos.x);
        enemy.orbitDir = Math.random() < 0.5 ? 1 : -1;
        enemy.orbitSpeed = rand(s.orbitSpeed[0], s.orbitSpeed[1]);
        enemy.orbitY = rand(-18, 24);
        enemy.burstLeft = 0; enemy.burstGapT = 0; enemy.burstGap = 0; enemy.burstTarget = null; enemy.burstOpts = null;
        enemy.burstTimer = rand(1.4, 2.6);
        enemy.group.rotation.y = Math.atan2(-(p.pos.x - x), -(p.pos.z - z));
        enemy.aiState = 'attack';
        enemy.aiTimer = 0;
        enemy.breakSide = enemy.orbitDir;
        enemy.breakDist = s.fireRange[0] * DOGFIGHT.fighter.breakRange;
      } else {
        enemy.ramTarget = this.chooseRamTarget();
        enemy.group.rotation.y = Math.atan2(-(p.pos.x - x), -(p.pos.z - z));
        enemy.group.rotation.x = clamp(Math.atan2(p.pos.y - alt, Math.hypot(p.pos.x - x, p.pos.z - z) || 1), -0.6, 0.6);
      }
      enemy.rotors = model.rotors || null;
      if (wave) this.spawnBurst(model.group.position.clone(), [0xffd166, 0xffffff, 0xffa24a], 10, { speed: 10, size: 1.0, life: 0.7, gravity: 2 });
    }
    model.group.updateMatrixWorld(true);
    this.root.add(model.group);
    for (const hb of model.hitboxes) {
      hb.userData.enemy = enemy;
      this.hitMeshes.push(hb);
    }
    this.enemies.push(enemy);
    return enemy;
  }

  getEmitWorld(e) {
    e.group.updateMatrixWorld(true);
    const p = e.emitPoint ? e.emitPoint.clone() : new THREE.Vector3(0, 2, 0);
    e.group.localToWorld(p);
    return p;
  }

  getEnemyAimCenter(e, out) {
    out.copy(e.group.position);
    out.y += e.lockY;
    return out;
  }

  // -------------------------------------------------------------------------
  // Enemy AI
  // -------------------------------------------------------------------------

  updateEnemyAI(dt) {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      switch (e.type) {
        case 'fighter': this.updateFighterAI(e, dt); break;
        case 'drone': this.updateDroneAI(e, dt); break;
        case 'rpg': this.updateRpgAI(e, dt); break;
        case 'mortar': this.updateMortarAI(e, dt); break;
        case 'aa': this.updateAaAI(e, dt); break;
        case 'missile': this.updateMissileLauncherAI(e, dt); break;
        case 'battery': this.updateBatteryAI(e, dt); break;
        default: break;
      }
      if (this.state !== 'playing') return;
      e.group.updateMatrixWorld(true);
      const hull = e.parts.hull;
      let smoking = hull && hull.hp <= hull.max * 0.5;
      if (e.type === 'fighter') {
        if (e.parts.engine.hp <= 0 || e.parts.wingL.hp <= 0 || e.parts.wingR.hp <= 0 || e.parts.tail.hp <= 0) smoking = true;
      }
      if (e.type === 'battery') smoking = hull.hp <= hull.max * 0.5 || e.parts.podL.hp <= 0 || e.parts.podR.hp <= 0;
      if (smoking) {
        e.smokeT -= dt;
        if (e.smokeT <= 0) {
          e.smokeT = 0.14;
          const p = e.group.position.clone();
          p.y += e.type === 'fighter' ? 0.4 : e.type === 'drone' ? 0 : 3.0;
          this.spawnParticle(p, 0x4a4a4a, rand(1.2, 2.1), rand(0.5, 0.9), 0, { grav: -2, vel: new THREE.Vector3(rand(-1, 1), rand(1.5, 3.5), rand(-1, 1)) });
        }
      }
    }
  }

  startEnemyBurst(e, opts) {
    e.burstLeft = opts.count;
    e.burstGap = opts.gap;
    e.burstGapT = 0;
    e.burstTarget = opts.target;
    e.burstOpts = opts;
  }

  updateEnemyBurst(e, dt) {
    if (e.burstLeft <= 0) return;
    e.burstGapT -= dt;
    let guard = 0;
    while (e.burstGapT <= 0 && e.burstLeft > 0 && guard < 3) {
      this.fireEnemyBullet(e, e.burstTarget, e.burstOpts);
      e.burstLeft--;
      e.burstGapT += e.burstGap;
      guard++;
      if (this.state !== 'playing') return;
    }
  }

  chooseBurstTarget(sleighChance) {
    if (Math.random() < sleighChance) return { kind: 'sleigh' };
    const ids = REINDEER.filter((spec) => this.team[spec.id].alive).map((spec) => spec.id);
    if (!ids.length) return { kind: 'sleigh' };
    return { kind: 'reindeer', id: ids[(Math.random() * ids.length) | 0] };
  }

  chooseRamTarget(avoidId = null) {
    const ids = REINDEER.filter((spec) => this.team[spec.id].alive).map((spec) => spec.id);
    if (!ids.length) return null;
    const pool = avoidId && ids.length > 1 ? ids.filter((id) => id !== avoidId) : ids;
    return pool[(Math.random() * pool.length) | 0];
  }

  enemyGunAngle(e, target, speed, lead) {
    const tp = this._tmp.v1;
    if (!this.getTargetPoint(target, tp)) return Infinity;
    const tv = this.playerVelocity(this._tmp.v2);
    const origin = this.getEmitWorld(e);
    const dist = origin.distanceTo(tp);
    tp.addScaledVector(tv, (dist / speed) * lead);
    const dx = tp.x - origin.x, dy = tp.y - origin.y, dz = tp.z - origin.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    const rot = e.group.rotation;
    const fx = -Math.sin(rot.y) * Math.cos(rot.x);
    const fy = Math.sin(rot.x);
    const fz = -Math.cos(rot.y) * Math.cos(rot.x);
    return Math.acos(clamp((fx * dx + fy * dy + fz * dz) / len, -1, 1));
  }

  updateFighterAI(e, dt) {
    const s = ENEMIES.fighter;
    const cfg = DOGFIGHT.fighter;
    const p = this.player;
    const g = e.group.position;
    const rot = e.group.rotation;
    const distP = g.distanceTo(p.pos);
    const spd = s.speed * (distP > 520 ? 1.45 : distP < 100 ? 1.2 : 1.0);

    if (e.aiState === 'extend') {
      e.aiTimer -= dt;
      if (e.aiTimer <= 0) e.aiState = 'attack';
    }

    const fx = -Math.sin(rot.y) * Math.cos(rot.x);
    const fy = Math.sin(rot.x);
    const fz = -Math.cos(rot.y) * Math.cos(rot.x);
    const targetY = clamp(p.pos.y + e.orbitY, 55, 370);
    let dx, dy, dz;
    if (e.aiState === 'extend') {
      // Fly out of the pass with a gentle break away from the sleigh.
      const rx = Math.cos(rot.y), rz = -Math.sin(rot.y);
      dx = fx + rx * e.breakSide * cfg.extendSide;
      dy = fy + clamp((targetY - g.y) / 140, -0.3, 0.45);
      dz = fz + rz * e.breakSide * cfg.extendSide;
    } else {
      // Lead pursuit: aim where the sleigh is going and set up a firing pass.
      const leadT = clamp(distP / s.speed, 0.15, 2.5) * cfg.turnLead;
      const pvx = -Math.sin(p.yaw) * p.speed;
      const pvz = -Math.cos(p.yaw) * p.speed;
      dx = p.pos.x + pvx * leadT - g.x;
      dy = targetY - g.y + Math.sin(this.time * 0.6 + e.phase) * 4;
      dz = p.pos.z + pvz * leadT - g.z;
    }
    const dl = Math.hypot(dx, dy, dz) || 1;
    const yawTarget = Math.atan2(-dx, -dz);
    let pitchTarget = clamp(Math.asin(clamp(dy / dl, -1, 1)), -0.6, 0.6);
    if (g.y < 55) pitchTarget = Math.max(pitchTarget, 0.2);
    rot.y = approachAngle(rot.y, yawTarget, cfg.yawRate * dt);
    rot.x = approachAngle(rot.x, pitchTarget, cfg.pitchRate * dt);
    rot.z = damp(rot.z, clamp(wrapAngle(yawTarget - rot.y) * 1.15, -0.7, 0.7), cfg.bankRate, dt);

    // The jet flies where its nose points, so every turn is a wide, visible arc.
    const nfx = -Math.sin(rot.y) * Math.cos(rot.x);
    const nfy = Math.sin(rot.x);
    const nfz = -Math.cos(rot.y) * Math.cos(rot.x);
    e.vel.set(nfx * spd, nfy * spd, nfz * spd);
    g.addScaledVector(e.vel, dt);
    if (g.y < 38) g.y = 38;
    if (g.y > 400) { g.y = 400; rot.x = Math.min(rot.x, 0); }

    const distNow = g.distanceTo(p.pos);
    if (e.aiState === 'attack' && distNow <= e.breakDist) {
      e.aiState = 'extend';
      e.aiTimer = rand(cfg.extendTime[0], cfg.extendTime[1]);
      e.breakSide = Math.random() < 0.5 ? 1 : -1;
    }

    e.burstTimer -= dt;
    if (e.burstLeft > 0) {
      this.updateEnemyBurst(e, dt);
    } else if (e.burstTimer <= 0) {
      let fired = false;
      if (e.aiState === 'attack' && distNow >= s.fireRange[0] && distNow <= s.fireRange[1]) {
        const target = this.chooseBurstTarget(0.55);
        if (this.enemyGunAngle(e, target, s.bulletSpeed, cfg.lead) <= cfg.gunCone) {
          e.burstTimer = rand(s.burstEvery[0], s.burstEvery[1]);
          this.startEnemyBurst(e, {
            count: s.burstSize, gap: s.burstGap, target,
            speed: s.bulletSpeed, spread: s.bulletSpread, dmgSleigh: s.dmgSleigh, dmgReindeer: s.dmgReindeer,
            sound: 0.022, tracerLen: 10, kind: 'bullet', hitR: 3.2,
            lead: cfg.lead, aimError: cfg.aimError,
          });
          fired = true;
        }
      }
      if (!fired) e.burstTimer = cfg.fireRetry;
    }
  }

  updateDroneAI(e, dt) {
    const s = ENEMIES.drone;
    const cfg = DOGFIGHT.drone;
    const p = this.player;
    const g = e.group.position;
    const rot = e.group.rotation;
    const tp = this._tmp.v1;

    // Drones have no guns. Each one picks a living reindeer and dives at it.
    if (!e.ramTarget || !this.getTargetPoint({ kind: 'reindeer', id: e.ramTarget }, tp)) {
      e.ramTarget = this.chooseRamTarget(e.ramTarget);
      if (!e.ramTarget || !this.getTargetPoint({ kind: 'reindeer', id: e.ramTarget }, tp)) {
        if (e.rotors) for (const r of e.rotors) r.rotation.y += dt * 34;
        e.vel.multiplyScalar(Math.exp(-cfg.steerRate * dt));
        g.addScaledVector(e.vel, dt);
        return;
      }
    }
    // Solve for the intercept point with the sleigh's full 3D velocity. A
    // slower drone can still meet a head-on sleigh, but a hard turn or climb
    // moves the meeting point and makes the dive miss.
    const cp = Math.cos(p.pitch);
    const tv = this._tmp.v2.set(-Math.sin(p.yaw) * cp, Math.sin(p.pitch), -Math.cos(p.yaw) * cp).multiplyScalar(p.speed);
    const rx = tp.x - g.x, ry = tp.y - g.y, rz = tp.z - g.z;
    const vd2 = s.speed * s.speed;
    const qa = tv.x * tv.x + tv.y * tv.y + tv.z * tv.z - vd2;
    const qb = 2 * (rx * tv.x + ry * tv.y + rz * tv.z);
    const qc = rx * rx + ry * ry + rz * rz;
    let leadT = 0;
    if (Math.abs(qa) < 1e-4) {
      if (qb < -1e-4) leadT = -qc / qb;
    } else {
      const disc = qb * qb - 4 * qa * qc;
      if (disc >= 0) {
        const sq = Math.sqrt(disc);
        const t1 = (-qb - sq) / (2 * qa);
        const t2 = (-qb + sq) / (2 * qa);
        const best = Math.min(...[t1, t2].filter((t) => t > 0.05));
        if (Number.isFinite(best)) leadT = best;
      }
    }
    leadT = Math.min(cfg.maxLeadTime, leadT * cfg.lead);
    const ax = tp.x + tv.x * leadT - g.x;
    const ay = tp.y + tv.y * leadT - g.y;
    const az = tp.z + tv.z * leadT - g.z;
    const hd = Math.hypot(ax, az) || 1;
    const yawTarget = Math.atan2(-ax, -az);
    const pitchTarget = clamp(Math.atan2(ay, hd), -0.85, 0.85);
    rot.y = approachAngle(rot.y, yawTarget, cfg.yawRate * dt);
    rot.x = approachAngle(rot.x, pitchTarget, cfg.pitchRate * dt);
    rot.z = damp(rot.z, clamp(wrapAngle(yawTarget - rot.y) * 1.1, -0.6, 0.6), cfg.bankRate, dt);

    const nfx = -Math.sin(rot.y) * Math.cos(rot.x);
    const nfy = Math.sin(rot.x);
    const nfz = -Math.cos(rot.y) * Math.cos(rot.x);
    const k = 1 - Math.exp(-cfg.steerRate * dt);
    e.vel.x += (nfx * s.speed - e.vel.x) * k;
    e.vel.y += (nfy * s.speed - e.vel.y) * k;
    e.vel.z += (nfz * s.speed - e.vel.z) * k;
    g.addScaledVector(e.vel, dt);
    if (e.rotors) for (const r of e.rotors) r.rotation.y += dt * 34;

    // Any reindeer in reach takes the hit. The drone then becomes a spinning top
    // so the threat still counts as transformed.
    let hitId = null;
    let bestD2 = cfg.hitRadius * cfg.hitRadius;
    for (const spec of REINDEER) {
      if (!this.team[spec.id].alive) continue;
      const wp = this.reindeerWorld[spec.id];
      if (!wp) continue;
      const d2 = g.distanceToSquared(wp);
      if (d2 <= bestD2) { bestD2 = d2; hitId = spec.id; }
    }
    if (hitId) {
      this.audio.droneRam();
      this.damageReindeer(hitId, s.dmgReindeer);
      this.transformEnemy(e, 'kamikaze');
      return;
    }
    // A drone that reaches the sleigh also pops into cheer and counts, even
    // if the hit ends the run, so it can never leave a threat uncounted.
    if (this.player.health > 0) {
      tp.copy(this.player.pos);
      tp.y -= 0.8;
      if (g.distanceToSquared(tp) <= cfg.hitRadius * cfg.hitRadius) {
        this.audio.droneRam();
        this.damageSleigh(s.dmgSleigh);
        this.transformEnemy(e, 'kamikaze');
        return;
      }
    }
    // A dive that reaches the ground pops into cheer with no damage.
    if (g.y <= cfg.groundY) {
      g.y = cfg.groundY;
      this.transformEnemy(e, 'kamikaze');
    }
  }

  updateRpgAI(e, dt) {
    const s = ENEMIES.rpg;
    if (e.parts.weapon.hp <= 0) {
      if (e.aimGlow) e.aimGlow.visible = false;
      e.aiming = false;
      return;
    }
    const g = e.group.position;
    const distP = g.distanceTo(this.player.pos);
    if (e.aiming) {
      e.aimTimer -= dt;
      if (e.aimGlow) {
        e.aimGlow.visible = true;
        e.aimGlow.scale.setScalar(3.2 * (1 + 0.22 * Math.sin(this.time * 22)));
      }
      if (e.aimTimer <= 0) {
        e.aiming = false;
        if (e.aimGlow) e.aimGlow.visible = false;
        e.fireTimer = s.fireEvery + rand(0, 1.3);
        this.fireEnemyProjectile(e, this.chooseBurstTarget(0.5), {
          kind: 'rpg', speed: s.projectileSpeed, dmgSleigh: s.dmgSleigh, dmgReindeer: s.dmgReindeer,
          spread: 0.012, tracerLen: 15, life: 8, hitR: 3.5,
        });
        this.audio.rpgLaunch();
      }
      return;
    }
    e.fireTimer -= dt;
    if (e.fireTimer <= 0) {
      const eye = g.clone();
      eye.y += 4.0;
      if (distP <= 800 && !this.lineBlocked(eye, this.player.pos)) {
        e.aiming = true;
        e.aimTimer = s.aimTime;
        if (e.aimGlow) { e.aimGlow.visible = true; e.aimGlow.scale.setScalar(3.2); }
      } else {
        e.fireTimer = 0.9;
      }
    }
  }

  updateMortarAI(e, dt) {
    const s = ENEMIES.mortar;
    if (e.parts.weapon.hp <= 0) return;
    e.fireTimer -= dt;
    if (e.fireTimer > 0) return;
    if (e.group.position.distanceTo(this.player.pos) > 950) { e.fireTimer = 0.9; return; }
    e.fireTimer = s.fireEvery + rand(0, 1.6);
    this.spawnMortarShell(e);
  }

  spawnMortarShell(e) {
    const s = ENEMIES.mortar;
    const p = this.player;
    const origin = this.getEmitWorld(e);
    const T = s.flightTime;
    const fwdX = -Math.sin(p.yaw), fwdZ = -Math.cos(p.yaw);
    const lead = p.speed * T * 0.85;
    const impact = new THREE.Vector3(
      p.pos.x + fwdX * lead + rand(-22, 22),
      clamp(p.pos.y + rand(-10, 10), 30, 340),
      p.pos.z + fwdZ * lead + rand(-22, 22),
    );
    const mesh = Models.createMortarShellMesh();
    mesh.position.copy(origin);
    this.root.add(mesh);
    const warning = new THREE.Mesh(this.warnGeo, this.warnMat);
    warning.rotation.x = Math.PI / 2;
    warning.position.copy(impact);
    warning.scale.setScalar(0.4);
    this.root.add(warning);
    this.enemyShots.push({
      kind: 'mortar', mesh, warning, start: origin.clone(), impact, t: 0, T, peak: 46 + rand(0, 18),
      radius: s.radius, reindeerRadius: s.reindeerRadius, dmgSleigh: s.dmgSleigh, dmgReindeer: s.dmgReindeer,
    });
    this.audio.mortarLaunch();
    this.audio.mortarWhistle(T);
  }

  updateAaAI(e, dt) {
    const s = ENEMIES.aa;
    if (e.parts.weapon.hp <= 0) return;
    const g = e.group.position;
    const off = Math.sin(this.time * s.patrolSpeed + e.phase) * s.patrolRange;
    g.x = e.home.x + e.axis.x * off;
    g.z = e.home.z + e.axis.z * off;
    g.y = 0;
    const v = Math.cos(this.time * s.patrolSpeed + e.phase) * s.patrolSpeed * s.patrolRange;
    e.vel.set(e.axis.x * v, 0, e.axis.z * v);
    if (Math.abs(v) > 0.04) {
      const sign = v > 0 ? 1 : -1;
      const yawTarget = Math.atan2(-e.axis.x * sign, -e.axis.z * sign);
      e.group.rotation.y = approachAngle(e.group.rotation.y, yawTarget, 1.0 * dt);
    }
    if (e.burstLeft > 0) this.updateEnemyBurst(e, dt);
    const distP = g.distanceTo(this.player.pos);
    if (distP <= s.range) {
      e.fireTimer -= dt;
      if (e.fireTimer <= 0) {
        e.fireTimer = s.fireEvery + rand(0, 0.8);
        this.startEnemyBurst(e, {
          count: s.burstSize, gap: s.burstGap, target: this.chooseBurstTarget(0.7),
          speed: s.bulletSpeed, spread: s.bulletSpread, dmgSleigh: s.dmgSleigh, dmgReindeer: s.dmgReindeer,
          sound: 0.024, tracerLen: 9, kind: 'bullet', hitR: 3.2,
        });
      }
    }
  }

  updateMissileLauncherAI(e, dt) {
    const s = ENEMIES.missile;
    if (e.parts.weapon.hp <= 0) return;
    e.fireTimer -= dt;
    if (e.fireTimer > 0) return;
    if (e.group.position.distanceTo(this.player.pos) > s.range) { e.fireTimer = 1.0; return; }
    const total = this.homing.filter((h) => h.kind === 'missile' && h.alive).length;
    const own = this.homing.filter((h) => h.kind === 'missile' && h.alive && h.ownerId === e.id).length;
    if (total >= 5 || own >= s.maxOwn) { e.fireTimer = 1.0; return; }
    e.fireTimer = s.fireEvery + rand(0, 1.5);
    const origin = this.getEmitWorld(e);
    this.spawnHoming({
      kind: 'missile', ownerId: e.id, origin, speed: s.missileSpeed, turnRate: s.missileTurn,
      life: s.missileLife, dmgSleigh: s.dmgSleigh, dmgReindeer: s.dmgReindeer,
    });
    this.audio.missileLaunch(false);
    if (!this.stats.homingRadioPlayed) {
      this.stats.homingRadioPlayed = true;
      this.queueRadio(RADIO.missileFirst, 'high');
    }
  }

  updateBatteryAI(e, dt) {
    const s = ENEMIES.battery;
    const livePods = ['podL', 'podR'].filter((k) => e.parts[k].hp > 0);
    if (!livePods.length) return;
    e.fireTimer -= dt;
    if (e.fireTimer > 0) return;
    if (e.group.position.distanceTo(this.player.pos) > s.range) { e.fireTimer = 1.0; return; }
    const total = this.homing.filter((h) => h.kind === 'interceptor' && h.alive).length;
    const own = this.homing.filter((h) => h.kind === 'interceptor' && h.alive && h.ownerId === e.id).length;
    if (total >= 3 || own >= s.maxOwn) { e.fireTimer = 0.8; return; }
    e.fireTimer = s.fireEvery + rand(0, 0.8);
    let pod = e.nextPod;
    if (!livePods.includes(pod)) pod = livePods[0];
    e.nextPod = pod === 'podL' ? 'podR' : 'podL';
    e.group.updateMatrixWorld(true);
    const origin = e.modelEmit[pod === 'podL' ? 'L' : 'R'].clone();
    e.group.localToWorld(origin);
    this.spawnHoming({
      kind: 'interceptor', ownerId: e.id, origin, speed: s.interceptorSpeed, turnRate: s.interceptorTurn,
      life: s.interceptorLife, dmgSleigh: s.dmgSleigh, dmgReindeer: s.dmgReindeer,
      hp: ENEMIES.interceptor.hull, shootable: true,
    });
    this.audio.missileLaunch(true);
    if (!this.stats.homingRadioPlayed) {
      this.stats.homingRadioPlayed = true;
      this.queueRadio(RADIO.missileFirst, 'high');
    }
    if (!this.stats.interceptorRadioPlayed) {
      this.stats.interceptorRadioPlayed = true;
      this.queueRadio(RADIO.interceptorFirst, 'medium');
    }
  }

  // -------------------------------------------------------------------------
  // Enemy projectiles
  // -------------------------------------------------------------------------

  playerVelocity(out) {
    const p = this.player;
    return out.set(-Math.sin(p.yaw), 0, -Math.cos(p.yaw)).multiplyScalar(p.speed);
  }

  getTargetPoint(target, out) {
    if (!target) return false;
    if (target.kind === 'sleigh') {
      out.copy(this.player.pos);
      out.y -= 0.8;
      return true;
    }
    const r = this.team && this.team[target.id];
    if (!r || !r.alive) return false;
    const wp = this.reindeerWorld[target.id];
    if (!wp) return false;
    out.copy(wp);
    return true;
  }

  addSpread(aim, origin, radius) {
    if (radius <= 0) return;
    const dir = this._tmp.v4.copy(aim).sub(origin).normalize();
    const r = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1));
    r.addScaledVector(dir, -r.dot(dir));
    if (r.lengthSq() < 1e-6) r.crossVectors(UP, dir);
    if (r.lengthSq() < 1e-6) r.crossVectors(new THREE.Vector3(1, 0, 0), dir);
    r.normalize().multiplyScalar(radius * Math.sqrt(Math.random()));
    aim.add(r);
  }

  fireEnemyBullet(e, target, opts) {
    if (!this.player || this.state !== 'playing' || !target) return;
    const tp = this._tmp.v1;
    if (!this.getTargetPoint(target, tp)) return;
    const tv = this.playerVelocity(this._tmp.v2);
    const origin = this.getEmitWorld(e);
    const dist = origin.distanceTo(tp);
    const leadT = dist / opts.speed;
    const aim = this._tmp.v3.copy(tp).addScaledVector(tv, leadT * (opts.lead === undefined ? 0.9 : opts.lead));
    if (opts.aimError) {
      if (!opts.aimBias) {
        opts.aimBias = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1));
        if (opts.aimBias.lengthSq() < 1e-6) opts.aimBias.set(0, 1, 0);
        opts.aimBias.normalize();
      }
      const dir = this._tmp.v4.copy(aim).sub(origin);
      if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
      dir.normalize();
      const bias = opts.aimBias.clone().addScaledVector(dir, -opts.aimBias.dot(dir));
      if (bias.lengthSq() < 1e-6) bias.crossVectors(UP, dir);
      if (bias.lengthSq() < 1e-6) bias.set(0, 1, 0);
      bias.normalize();
      aim.addScaledVector(bias, dist * opts.aimError);
    }
    this.addSpread(aim, origin, dist * opts.spread);
    const dir = aim.sub(origin).normalize();
    const kind = opts.kind || 'bullet';
    const mat = kind === 'rpg' ? this.tracerMats.rpg : this.tracerMats.enemy;
    const mesh = new THREE.Mesh(this.tracerGeo, mat);
    mesh.scale.set(kind === 'rpg' ? 0.6 : 0.28, kind === 'rpg' ? 0.6 : 0.28, opts.tracerLen || 9);
    mesh.position.copy(origin);
    this.orientZ(mesh, dir);
    this.root.add(mesh);
    this.enemyShots.push({
      kind, bolt: true, mesh, pos: origin.clone(), prev: origin.clone(), vel: dir.clone().multiplyScalar(opts.speed),
      target, life: opts.life || 3.0, dmgSleigh: opts.dmgSleigh, dmgReindeer: opts.dmgReindeer, hitR: opts.hitR || 3.1,
    });
    if (opts.sound) this.audio.enemyShot(opts.sound);
  }

  fireEnemyProjectile(e, target, opts) {
    if (!this.player || this.state !== 'playing' || !target) return;
    const tp = this._tmp.v1;
    if (!this.getTargetPoint(target, tp)) return;
    const tv = this.playerVelocity(this._tmp.v2);
    const origin = this.getEmitWorld(e);
    const dist = origin.distanceTo(tp);
    const aim = this._tmp.v3.copy(tp).addScaledVector(tv, (dist / opts.speed) * 0.85);
    this.addSpread(aim, origin, dist * opts.spread);
    const dir = aim.sub(origin).normalize();
    const mesh = new THREE.Mesh(this.tracerGeo, this.tracerMats.rpg);
    mesh.scale.set(0.62, 0.62, opts.tracerLen || 15);
    mesh.position.copy(origin);
    this.orientZ(mesh, dir);
    this.root.add(mesh);
    this.enemyShots.push({
      kind: 'rpg', bolt: true, mesh, pos: origin.clone(), prev: origin.clone(), vel: dir.multiplyScalar(opts.speed),
      target, life: opts.life || 8, dmgSleigh: opts.dmgSleigh, dmgReindeer: opts.dmgReindeer, hitR: opts.hitR || 3.5,
    });
  }

  removeEnemyShot(i) {
    const s = this.enemyShots[i];
    if (!s) return;
    if (this.root) {
      this.root.remove(s.mesh);
      if (s.warning) this.root.remove(s.warning);
    }
    this.enemyShots.splice(i, 1);
  }

  updateEnemyProjectiles(dt) {
    const shots = this.enemyShots;
    const tp = this._tmp.v1;
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      if (s.kind === 'mortar') {
        s.t += dt;
        const u = clamp(s.t / s.T, 0, 1);
        s.mesh.position.lerpVectors(s.start, s.impact, u);
        s.mesh.position.y += Math.sin(u * Math.PI) * s.peak;
        if (s.warning) s.warning.scale.setScalar(0.35 + u * 0.65);
        if (u >= 1) {
          const ip = s.impact.clone();
          this.spawnBurst(ip, [0xffa24a, 0xff5a4f, 0xffffff, 0x777777], 30, { speed: 20, size: 1.6, life: 0.9, gravity: 6, up: 5 });
          this.spawnFlash(ip, 0xffb06a, 30, 0.4);
          this.audio.mortarBurst();
          this.shake = Math.min(1.4, this.shake + 0.24);
          this.removeEnemyShot(i);
          if (this.player.pos.distanceTo(ip) <= s.radius && !this.lineBlocked(ip, this.player.pos)) {
            this.damageSleigh(s.dmgSleigh);
            if (this.state !== 'playing') return;
          }
          let nearId = null;
          let bestD = Infinity;
          for (const spec of REINDEER) {
            if (!this.team[spec.id].alive) continue;
            const wp = this.reindeerWorld[spec.id];
            if (!wp) continue;
            const d = wp.distanceTo(ip);
            if (d <= s.reindeerRadius && d < bestD) { bestD = d; nearId = spec.id; }
          }
          if (nearId && !this.lineBlocked(ip, this.reindeerWorld[nearId])) {
            this.damageReindeer(nearId, s.dmgReindeer);
            if (this.state !== 'playing') return;
          }
        }
        continue;
      }

      s.life -= dt;
      s.prev.copy(s.pos);
      s.pos.addScaledVector(s.vel, dt);
      if (s.life <= 0 || s.pos.y < 0.05) { this.removeEnemyShot(i); continue; }
      s.mesh.position.copy(s.pos);
      this.orientZ(s.mesh, s.vel);
      let hitPoint = null;
      if (s.target && this.getTargetPoint(s.target, tp)) {
        const hitR = s.target.kind === 'reindeer' ? Math.max(2.8, s.hitR) : s.hitR;
        if (distPointSegmentSq(tp, s.prev, s.pos) <= hitR * hitR) hitPoint = tp.clone();
      }
      if (hitPoint) {
        const rpg = s.kind === 'rpg';
        this.spawnBurst(hitPoint, rpg ? [0xffb06a, 0xff5a4f, 0xffffff, 0x666666] : [0xffd166, 0xff8a3c, 0xffffff], rpg ? 14 : 6, { speed: rpg ? 13 : 7, size: rpg ? 1.2 : 0.6, life: 0.5, gravity: 3 });
        if (rpg) {
          this.spawnFlash(hitPoint, 0xffb06a, 18, 0.35);
          this.shake = Math.min(1.4, this.shake + 0.28);
        }
        const target = s.target;
        const dS = s.dmgSleigh;
        const dR = s.dmgReindeer;
        this.removeEnemyShot(i);
        if (target.kind === 'sleigh') this.damageSleigh(dS);
        else this.damageReindeer(target.id, dR);
        if (this.state !== 'playing') return;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Homing missiles and interceptors
  // -------------------------------------------------------------------------

  spawnHoming({ kind, ownerId, origin, speed, turnRate, life, dmgSleigh, dmgReindeer, hp = 0, shootable = false }) {
    const group = Models.createHomingMissileMesh(kind);
    group.position.copy(origin);
    const dir = this.player.pos.clone().sub(origin);
    if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1);
    dir.normalize();
    this.orientZ(group, dir);
    group.updateMatrixWorld(true);
    this.root.add(group);
    const m = {
      kind, ownerId, mesh: group, pos: origin.clone(), prev: origin.clone(), dir,
      speed, turnRate, life, maxLife: life, age: 0, dmgSleigh, dmgReindeer,
      alive: true, decoyed: false, decoyT: 0, decoyPoint: null, trailT: 0,
      lost: false, lostT: 0, blockedT: 0, offT: 0, losT: 0,
      hp: hp || (kind === 'interceptor' ? ENEMIES.interceptor.hull : 999), hitMesh: null,
    };
    if (kind === 'interceptor') {
      const hb = Models.hitbox(group, 4.0, 4.0, 9.0, 0, 0, 0, 'hull');
      hb.userData.interceptor = m;
      this.hitMeshes.push(hb);
      m.hitMesh = hb;
    }
    this.homing.push(m);
    return m;
  }

  removeHomingAt(i) {
    const m = this.homing[i];
    if (!m) return;
    m.alive = false;
    if (m.hitMesh) {
      const idx = this.hitMeshes.indexOf(m.hitMesh);
      if (idx >= 0) this.hitMeshes.splice(idx, 1);
      m.hitMesh = null;
    }
    if (this.root) this.root.remove(m.mesh);
    this.homing.splice(i, 1);
    if (this.lock && ((this.lock.target && this.lock.target.ref === m) || (this.lock.candidate && this.lock.candidate.ref === m))) {
      this.clearLock();
    }
  }

  damageInterceptor(m, amount, source, point) {
    if (!m || !m.alive) return;
    m.hp -= amount;
    if (point) this.spawnBurst(point.clone(), [0x8fd3ff, 0xffffff, 0xffe7a0], 5, { speed: 7, size: 0.55, life: 0.35, gravity: 2 });
    if (m.hp <= 0) this.destroyInterceptor(m, source);
  }

  destroyInterceptor(m) {
    if (!m || !m.alive) return;
    const pos = m.pos.clone();
    m.alive = false;
    this.spawnBurst(pos, [0x8fd3ff, 0xffffff, 0xffe7a0, 0x5dade2, 0xffd166], 24, { speed: 16, size: 1.2, life: 0.9, gravity: 3 });
    this.spawnFlash(pos, 0xbfe9ff, 22, 0.4);
    this.audio.transform('interceptor');
    const idx = this.homing.indexOf(m);
    if (idx >= 0) this.removeHomingAt(idx);
  }

  loseHomingLock(m) {
    if (!m || !m.alive || m.lost) return;
    m.lost = true;
    m.lostT = HOMING.lostCoast;
  }

  homingLineBlocked(a, b) {
    const w = this.cityWorld;
    if (!w || !w.colliders) return false;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const dist = Math.hypot(dx, dy, dz);
    const steps = Math.max(9, Math.min(64, Math.ceil(dist / 8)));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = a.x + dx * t, y = a.y + dy * t, z = a.z + dz * t;
      if (y < 0.6) continue;
      for (const c of w.colliders) {
        if (x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ && y <= c.top) return true;
      }
    }
    return false;
  }

  homingCrashed(pos) {
    if (pos.y <= HOMING.groundY) return true;
    const w = this.cityWorld;
    if (!w) return false;
    if (w.tunnel && w.tunnel.open && w.tunnelCrash(pos)) return true;
    return !!w.buildingCrash(pos);
  }

  updateHoming(dt) {
    const tp = this._tmp.v1;
    const tv = this._tmp.v2;
    const to = this._tmp.v3;
    const desired = this._tmp.v4;
    for (let i = this.homing.length - 1; i >= 0; i--) {
      const m = this.homing[i];
      if (!m.alive) { this.removeHomingAt(i); continue; }
      m.age += dt;
      m.life -= dt;
      let targetPoint = null;
      if (m.lost) {
        m.lostT -= dt;
      } else if (m.decoyed) {
        m.decoyT += dt;
        targetPoint = m.decoyPoint;
      } else {
        targetPoint = tp.copy(this.player.pos);
        this.playerVelocity(tv);
        targetPoint.addScaledVector(tv, 0.12);
        targetPoint.y -= 0.6;
      }
      let dist = 0;
      if (targetPoint) {
        to.copy(targetPoint).sub(m.pos);
        dist = to.length();
        if (m.decoyed && (dist < 55 || m.decoyT > 3.4)) {
          this.spawnBurst(m.pos.clone(), [0xffffff, 0xffe7a0, 0xbfe9ff], 10, { speed: 8, size: 1.0, life: 0.6, gravity: 1 });
          this.removeHomingAt(i);
          if (this.state !== 'playing') return;
          continue;
        }
      }
      if (targetPoint && dist > 0.001) {
        desired.copy(to).divideScalar(dist);
        const ang = Math.acos(clamp(m.dir.dot(desired), -1, 1));
        if (!m.decoyed && !m.lost) {
          if (ang > HOMING.coneLoss) {
            m.offT += dt;
            if (m.offT >= HOMING.coneTime) this.loseHomingLock(m);
          } else {
            m.offT = Math.max(0, m.offT - dt * 2);
          }
          m.losT -= dt;
          if (m.losT <= 0 && !m.lost) {
            m.losT = HOMING.losInterval;
            if (this.homingLineBlocked(m.pos, targetPoint)) m.blockedT += HOMING.losInterval;
            else m.blockedT = 0;
            if (m.blockedT >= HOMING.losTime) this.loseHomingLock(m);
          }
        }
        if (!m.lost && ang > 1e-4) {
          const lowTarget = !m.decoyed && targetPoint.y <= HOMING.lowAltY;
          const turn = m.turnRate * (lowTarget ? HOMING.lowAltTurn : 1);
          const step = Math.min(1, (turn * dt) / ang);
          m.dir.lerp(desired, step).normalize();
        }
      }
      m.prev.copy(m.pos);
      const spd = m.kind === 'interceptor' ? m.speed * (m.age < 0.9 ? 0.65 + m.age * 0.4 : 1) : m.speed;
      m.pos.addScaledVector(m.dir, spd * dt);
      m.mesh.position.copy(m.pos);
      this.orientZ(m.mesh, m.dir);

      m.trailT -= dt;
      if (m.trailT <= 0) {
        m.trailT = 0.045;
        const c = m.kind === 'interceptor' ? [0xbfe9ff, 0xffffff][(Math.random() * 2) | 0] : [0xffc58f, 0xb0a89e, 0xffffff][(Math.random() * 3) | 0];
        const tail = m.pos.clone().addScaledVector(m.dir, -2.2);
        this.spawnParticle(tail, c, rand(0.7, 1.1), rand(0.35, 0.6), 0.8, { grav: -0.5 });
      }

      if (m.age > HOMING.collideDelay && this.homingCrashed(m.pos)) {
        this.spawnBurst(m.pos.clone(), [0xffffff, 0xffe7a0, 0xb0a89e], 12, { speed: 9, size: 1.0, life: 0.6, gravity: 3 });
        this.removeHomingAt(i);
        if (this.state !== 'playing') return;
        continue;
      }
      if (m.lost && m.lostT <= 0) {
        this.spawnBurst(m.pos.clone(), [0xffffff, 0xffe7a0], 6, { speed: 6, size: 0.7, life: 0.4, gravity: 1 });
        this.removeHomingAt(i);
        if (this.state !== 'playing') return;
        continue;
      }

      if (!m.decoyed && !m.lost) {
        if (m.age > 0.28) {
          tp.copy(this.player.pos);
          tp.y -= 0.6;
          if (distPointSegmentSq(tp, m.prev, m.pos) <= HOMING.hitRadius * HOMING.hitRadius) {
            const hitPoint = this.player.pos.clone();
            this.spawnBurst(hitPoint, [0xffb06a, 0xff5a4f, 0xffffff, 0xffd166], 24, { speed: 18, size: 1.5, life: 0.9, gravity: 5 });
            this.spawnFlash(hitPoint, 0xffb06a, 26, 0.4);
            this.audio.enemyMissileHit();
            this.shake = Math.min(1.5, this.shake + 0.6);
            const dS = m.dmgSleigh;
            const dR = m.dmgReindeer;
            this.removeHomingAt(i);
            this.damageSleigh(dS);
            if (this.state === 'playing') this.damageNearestReindeer(hitPoint, dR);
            if (this.state !== 'playing') return;
            continue;
          }
        }
      }
      if (m.life <= 0) {
        this.spawnBurst(m.pos.clone(), [0xffffff, 0xffe7a0], 6, { speed: 6, size: 0.7, life: 0.4, gravity: 1 });
        this.removeHomingAt(i);
        if (this.state !== 'playing') return;
      }
    }
  }

  updateMissileHUD(dt = 0) {
    let nearest = null;
    let bestD = Infinity;
    for (const m of this.homing) {
      if (!m.alive || m.decoyed || m.lost) continue;
      if (m.kind === 'missile' || m.kind === 'interceptor') {
        const d = m.pos.distanceTo(this.player.pos);
        if (d < bestD) { bestD = d; nearest = m; }
      }
    }
    if (nearest) {
      const local = this._tmp.v1.copy(nearest.pos).sub(this.camera.position).applyQuaternion(this._tmp.q1.copy(this.camera.quaternion).invert());
      const angle = Math.atan2(local.x, local.y) * 180 / Math.PI;
      this.missileArcAngle = angle;
      this.missileArcGrayT = 0;
      this.ui.setMissileArc(angle, '#ff5a4f', 1);
      this.audio.setMissileProximity(clamp(1 - (bestD - 55) / 365, 0, 1));
      return;
    }
    this.audio.setMissileProximity(0);
    if (this.missileArcAngle === null) {
      this.ui.setMissileArc(null);
      return;
    }
    this.missileArcGrayT += dt;
    const alpha = 1 - this.missileArcGrayT / HOMING.arcFade;
    if (alpha <= 0) {
      this.missileArcAngle = null;
      this.missileArcGrayT = 0;
      this.ui.setMissileArc(null);
    } else {
      this.ui.setMissileArc(this.missileArcAngle, '#8b9096', alpha);
    }
  }

  // -------------------------------------------------------------------------
  // Particles, flashes, and effects
  // -------------------------------------------------------------------------

  getParticleMat(color) {
    if (!this.particleMats.has(color)) {
      const m = new THREE.MeshBasicMaterial({ color, toneMapped: false });
      m.userData.shared = true;
      this.particleMats.set(color, m);
    }
    return this.particleMats.get(color);
  }

  spawnParticle(pos, color, size = 1, life = 1, speed = 6, opts = {}) {
    if (!this.root || this.particles.length > 900) return;
    const mesh = new THREE.Mesh(opts.box ? this.particleBoxGeo : this.particleGeo, this.getParticleMat(color));
    mesh.position.copy(pos);
    const sc = size * rand(0.8, 1.2);
    mesh.scale.setScalar(sc);
    mesh.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6));
    this.root.add(mesh);
    let vel;
    if (opts.vel) {
      vel = opts.vel.clone();
    } else {
      const a = Math.random() * Math.PI * 2;
      const z = rand(-1, 1);
      const rr = Math.sqrt(Math.max(0, 1 - z * z));
      vel = new THREE.Vector3(Math.cos(a) * rr, z, Math.sin(a) * rr).multiplyScalar(speed);
      if (opts.up) vel.y += opts.up;
    }
    this.particles.push({
      mesh, vel, life: life * rand(0.85, 1.15), age: 0, grav: opts.grav ?? 5,
      drag: opts.drag ?? 0.15, baseScale: sc, spinX: rand(-4, 4), spinY: rand(-4, 4), spinZ: rand(-4, 4),
    });
  }

  spawnBurst(pos, colors, count = 16, opts = {}) {
    if (!this.root) return;
    for (let i = 0; i < count; i++) {
      const color = colors[(Math.random() * colors.length) | 0];
      this.spawnParticle(pos, color, (opts.size ?? 1) * rand(0.7, 1.3), opts.life ?? 0.8, opts.speed ?? 10, {
        grav: opts.gravity ?? 5, up: opts.up ?? 0, drag: opts.drag ?? 0.2, box: Math.random() < 0.5,
      });
    }
  }

  spawnFlash(pos, color, size = 18, life = 0.4) {
    if (!this.root) return;
    const c = '#' + color.toString(16).padStart(6, '0');
    const mat = new THREE.SpriteMaterial({
      map: Models.glowTexture(c), transparent: true, opacity: 0.95, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(pos);
    sprite.scale.setScalar(size * 0.6);
    this.root.add(sprite);
    this.flashes.push({ sprite, mat, age: 0, life, size });
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        if (this.root) this.root.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.grav * dt;
      if (p.drag) p.vel.multiplyScalar(Math.exp(-p.drag * dt));
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.spinX * dt;
      p.mesh.rotation.y += p.spinY * dt;
      p.mesh.rotation.z += p.spinZ * dt;
      const k = 1 - p.age / p.life;
      p.mesh.scale.setScalar(p.baseScale * Math.min(1, k * 2.6));
    }
  }

  updateFlashes(dt) {
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.age += dt;
      if (f.age >= f.life) {
        if (this.root) this.root.remove(f.sprite);
        f.mat.dispose();
        this.flashes.splice(i, 1);
        continue;
      }
      const k = f.age / f.life;
      f.mat.opacity = Math.max(0, 0.95 * (1 - k));
      f.sprite.scale.setScalar(f.size * (0.55 + 0.45 * Math.min(1, f.age / 0.12)));
    }
  }

  // -------------------------------------------------------------------------
  // Per-step simulation
  // -------------------------------------------------------------------------

  stepSim(dt) {
    if (this.state !== 'playing') return;
    this.cityElapsed += dt;
    this.updateFlight(dt);
    if (this.state !== 'playing') return;
    this.updateHouses(dt);
    if (this.state !== 'playing') return;
    this.scene.updateMatrixWorld(true);
    this.updateLockOn(dt);
    this.updateWeapons(dt);
    if (this.state !== 'playing') return;
    this.updateEnemyAI(dt);
    if (this.state !== 'playing') return;
    this.scene.updateMatrixWorld(true);
    this.updateEnemyProjectiles(dt);
    if (this.state !== 'playing') return;
    this.updateHoming(dt);
    if (this.state !== 'playing') return;
    this.updatePickups(dt);
    if (this.state !== 'playing') return;
    this.updateCheerAnims(dt);
    this.updatePresentDrops(dt);
    this.updateParticles(dt);
    this.updateFlashes(dt);
    this.updateMissileHUD(dt);
    this.pumpRadio();
    this.refreshHUD();
  }

  updateVisuals(dt) {
    if (!this.rig || !this.team || !this.player) return;
    const speed01 = clamp(this.player.speed / FLIGHT.maxSpeed, 0, 1);
    this.rig.animate(this.time, speed01, this.aliveMap(), this.hurtMap());
    this.rig.setRudolphLight(this.rudolphLightOn, this.rudolphAlive);
    if (this.rig.radar) {
      const houses = this.cityWorld ? this.cityWorld.houses : null;
      this.rig.radar.update(houses, this.player.pos.x, this.player.pos.z, this.player.yaw, dt);
    }
  }

  updateMenuCamera(dt) {
    if (this.state === 'title' && this.northPole) {
      this.menuAngle += dt * 0.05;
      const a = this.menuAngle;
      this.camera.position.set(Math.sin(a) * 37, 18 + Math.sin(a * 0.7) * 1.5, 4 + Math.cos(a) * 37);
      this.camera.lookAt(0, 12, -38);
      this.camera.updateMatrixWorld(true);
      this.northPole.tick(this.time, dt);
    } else if (this.state === 'brief' && this.cityWorld) {
      const fly = (CITIES[this.briefCityId] && CITIES[this.briefCityId].flyover) || { radius: 560, height: 210, speed: 0.05 };
      this.briefAngle += dt * (fly.speed || 0.05);
      const a = this.briefAngle;
      this.camera.position.set(Math.cos(a) * fly.radius, fly.height + Math.sin(a * 1.3) * 10, Math.sin(a) * fly.radius);
      this.camera.lookAt(0, 28, 0);
      this.camera.updateMatrixWorld(true);
      this.cityWorld.tick(this.time, dt, this.camera);
    }
  }

  updateAmbientResult(dt) {
    if (!this.cityWorld) return;
    this.cityWorld.tick(this.time, dt, this.camera);
    const atmo = this.scene.userData.atmosphere;
    if (atmo) atmo.localFog = 0;
    this.updateCheerAnims(dt);
    this.updatePresentDrops(dt);
    this.updateParticles(dt);
    this.updateFlashes(dt);
  }

  // -------------------------------------------------------------------------
  // Main loop
  // -------------------------------------------------------------------------

  loop(now) {
    requestAnimationFrame(this.loop);
    const rawDt = (now - this.lastNow) / 1000;
    this.lastNow = now;
    const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0.016, 0, 0.05);
    this.time += dt;
    const st = this.state;
    if (st === 'playing') {
      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= FIXED && steps < 4 && this.state === 'playing') {
        this.stepSim(FIXED);
        this.accumulator -= FIXED;
        steps++;
      }
      if (this.accumulator > FIXED * 2) this.accumulator = 0;
      if (this.state === 'playing') {
        this.updateVisuals(dt);
        this.cityWorld.tick(this.time, dt, this.camera, { rudolphOn: this.rudolphLightOn, x: this.player.pos.x, z: this.player.pos.z });
        const atmo = this.scene.userData.atmosphere;
        if (atmo) atmo.localFog = this.cityWorld.localFog || 0;
      }
    } else if (st === 'launch') {
      this.updateLaunch(dt);
      this.updateParticles(dt);
      this.updateFlashes(dt);
    } else if (st === 'bifrost') {
      this.updateBifrost(dt);
      this.updateParticles(dt);
      this.updateFlashes(dt);
    } else if (st === 'ice') {
      this.updateIce(dt);
    } else if (st === 'depart') {
      this.updateDepart(dt);
    } else if (st === 'hangar') {
      this.updateHangar(dt);
    } else if (st === 'finale') {
      this.updateFinale(dt);
    } else if (st === 'fin') {
      this.updateFin(dt);
    } else if (st === 'dome') {
      this.updateDomeCine(dt);
    } else if (st === 'victory') {
      this.updateVictory(dt);
    } else if (st === 'title' || st === 'brief') {
      this.updateMenuCamera(dt);
    } else if (st === 'result') {
      this.updateAmbientResult(dt);
    }
    this.ui.tick(dt);
    const iceRunning = this.state === 'ice' && this.ice && this.ice.phase === 'running';
    const active = this.state === 'playing' || this.state === 'launch' || this.state === 'bifrost' || iceRunning;
    let flight01 = 0;
    if (this.state === 'playing' && this.player) {
      flight01 = clamp((this.player.speed - FLIGHT.minSpeed) / (FLIGHT.maxSpeed - FLIGHT.minSpeed), 0, 1);
    } else if (this.state === 'launch') flight01 = 0.7;
    else if (this.state === 'bifrost') flight01 = 0.5;
    else if (iceRunning) flight01 = clamp(this.ice.speed / ICE_DRIFT.maxSpeed, 0, 1);
    this.audio.update(dt, { active, flight01 });
    const st2 = this.state;
    const sceneExtent = this.scene.userData.shadowExtent || 115;
    const extent = st2 === 'brief' ? 230 : st2 === 'result' ? 150 : st2 === 'playing' || st2 === 'paused' || st2 === 'dome' ? 115 : st2 === 'launch' ? 120 : st2 === 'hangar' || st2 === 'fin' ? 80 : st2 === 'finale' ? 120 : 100;
    this.pipeline.render(this.scene, this.camera, {
      dt,
      shadowExtent: st2 === 'brief' ? 230 : Math.min(sceneExtent, extent),
      prepare: this.sceneDirty,
    });
    this.sceneDirty = false;
  }

  // -------------------------------------------------------------------------
  // Debug and test hooks (never shown in the interface)
  // -------------------------------------------------------------------------

  exposeDebugApi() {
    const g = this;
    const api = window.__SB || (window.__SB = {});
    Object.assign(api, {
      ready: false,
      game: g,
      startCity(cityId = 'baghdad', opts = {}) { return g.debugStart(cityId, opts); },
      getState() { return g.debugState(); },
      getHouses() {
        if (!g.cityWorld) return [];
        return g.cityWorld.houses.map((h) => ({ i: h.index, x: h.x, z: h.z, ringY: h.ringY, delivered: h.delivered, finalDistrict: h.finalDistrict }));
      },
      teleport(x, y, z, yaw = 0, pitch = 0) { return g.debugTeleport(x, y, z, yaw, pitch); },
      lookAt(x, y, z) { return g.debugLookAt(x, y, z); },
      lookAtEnemy(query) { return g.debugLookAtEnemy(query); },
      teleportNearEnemy(query, dist = 260) {
        const t = g.findEnemy(query);
        if (!t) return null;
        const c = g.targetCenter(t, new THREE.Vector3());
        return g.debugTeleport(c.x, Math.max(60, c.y + 28), c.z + dist, 0, 0) && g.debugLookAt(c.x, c.y, c.z);
      },
      damageEnemy(query, part = 'hull', amount = 100, source = 'blaster') { return g.debugDamageEnemy(query, part, amount, source); },
      transformAll(keepLast = 0) { return g.debugTransformAll(keepLast); },
      teleportHouse(i) { return g.debugTeleportHouse(i); },
      teleportSlot(type) { return g.debugTeleportSlot(type); },
      openTunnel() { return g.debugOpenTunnel(); },
      teleportTunnelStart() { return g.debugTeleportTunnelStart(); },
      teleportTunnelExit() { return g.debugTeleportTunnelExit(); },
      setGod(v) { g.god = !!v; return g.debugState(); },
      press(code, down = true) { if (down) g.keys.add(code); else g.keys.delete(code); },
      setFiring(v) { g.firing = !!v; },
      setStick(x, y) { g.touchStick.x = x; g.touchStick.y = y; },
      fireRocket() { g.fireRocketAction(); return g.debugState(); },
      dust() { g.useFlareDust(); return g.debugState(); },
      toggleView() { g.toggleView(); return g.debugState(); },
      toggleLight() { g.toggleRudolphLight(); return g.debugState(); },
      pause() { g.openPause(); return g.debugState(); },
      resume() { g.resume(); return g.debugState(); },
      hurtReindeer(id, amount) { g.damageReindeer(id, amount); return g.debugState(); },
      hurtSleigh(amount) { g.damageSleigh(amount); return g.debugState(); },
      launchHoming(kind = 'missile', dist = 300) {
        if (!g.player || !g.root || g.state !== 'playing') return g.debugState();
        const p = g.player;
        const origin = p.pos.clone().add(new THREE.Vector3(-Math.sin(p.yaw) * dist, 12, -Math.cos(p.yaw) * dist));
        const cfgs = {
          missile: { speed: ENEMIES.missile.missileSpeed, turnRate: ENEMIES.missile.missileTurn, life: ENEMIES.missile.missileLife, dmgSleigh: ENEMIES.missile.dmgSleigh, dmgReindeer: ENEMIES.missile.dmgReindeer },
          interceptor: { speed: ENEMIES.interceptor.speed, turnRate: ENEMIES.interceptor.turn, life: ENEMIES.interceptor.life, dmgSleigh: ENEMIES.interceptor.dmgSleigh, dmgReindeer: ENEMIES.interceptor.dmgReindeer },
        };
        const c = cfgs[kind] || cfgs.missile;
        g.spawnHoming({ kind, ownerId: -1, origin, speed: c.speed, turnRate: c.turnRate, life: c.life, dmgSleigh: c.dmgSleigh, dmgReindeer: c.dmgReindeer, hp: kind === 'interceptor' ? ENEMIES.interceptor.hull : 0, shootable: kind === 'interceptor' });
        return g.debugState();
      },
      advance(seconds = 1) {
        let remaining = Math.max(0, Math.min(30, seconds));
        while (remaining > 1e-6 && g.state === 'playing') {
          const step = Math.min(FIXED, remaining);
          g.stepSim(step);
          remaining -= step;
        }
        return g.debugState();
      },
      skipIntro(cityId) {
        if (g.state === 'launch' || g.state === 'bifrost') { g.entryCityId = cityId || g.entryCityId || 'baghdad'; }
      },
      startIceDrift(opts = {}) {
        g.debugMode = true;
        g.lockRequired = false;
        g.exitLock();
        g.transitioning = false;
        g.ui.fadeEl.classList.remove('visible');
        g.ui.fadeEl.style.pointerEvents = 'none';
        g.ui.hideMenus();
        g.ui.showHUD(false);
        g.ui.showIceHud(false);
        document.body.classList.remove('playing');
        g.audio.setPaused(false);
        g.audio.setMissileProximity(0);
        g.audio.init();
        g.clearGameplay();
        g.clearScene();
        g.iceNextCity = opts.nextCity || g.nextCityId() || 'fallujah';
        g.setupIceDrift(g.iceNextCity, 'debug');
        if (opts.autoStart) g.beginIceRun();
        return g.debugIceState();
      },
      beginIceRun() { g.beginIceRun(); return g.debugIceState(); },
      advanceIce(seconds = 1) {
        let remaining = Math.max(0, Math.min(120, seconds));
        if (g.ice && g.ice.phase === 'cine') {
          while (remaining > 1e-6 && g.ice && g.ice.phase === 'cine') {
            const step = Math.min(FIXED, remaining);
            g.updateIce(step);
            remaining -= step;
          }
          return g.debugIceState();
        }
        while (remaining > 1e-6 && g.ice && g.ice.phase === 'running') {
          const step = Math.min(FIXED, remaining);
          g.stepIce(step);
          remaining -= step;
        }
        if (g.ice) g.updateIce(0);
        return g.debugIceState();
      },
      iceState() { return g.debugIceState(); },
      startHangar() { return g.debugStartHangar(); },
      advanceHangar(seconds = 1) {
        g._fastAdvance = true;
        let remaining = Math.max(0, Math.min(120, seconds));
        while (remaining > 1e-6 && g.state === 'hangar' && g.hangar && !g.hangar.ending) {
          const step = Math.min(FIXED, remaining);
          g.updateHangar(step);
          remaining -= step;
        }
        g._fastAdvance = false;
        return g.debugState();
      },
      startDomeCutscene() { return g.debugStartDomeCutscene(); },
      advanceDome(seconds = 1) {
        let remaining = Math.max(0, Math.min(30, seconds));
        while (remaining > 1e-6 && g.state === 'dome') {
          const step = Math.min(FIXED, remaining);
          g.updateDomeCine(step);
          remaining -= step;
        }
        return g.debugState();
      },
      startFinale(opts = {}) { return g.debugStartFinale(opts); },
      advanceFinale(seconds = 1) {
        g._fastAdvance = true;
        let remaining = Math.max(0, Math.min(120, seconds));
        while (remaining > 1e-6 && g.state === 'finale' && g.finale && !g.finale.ending) {
          const step = Math.min(FIXED, remaining);
          g.updateFinale(step);
          remaining -= step;
        }
        g._fastAdvance = false;
        return g.debugState();
      },
      advanceFin(seconds = 1) {
        let remaining = Math.max(0, Math.min(60, seconds));
        while (remaining > 1e-6 && g.state === 'fin' && g.fin && !g.fin.ending) {
          const step = Math.min(FIXED, remaining);
          g.updateFin(step);
          remaining -= step;
        }
        return g.debugState();
      },
    });
  }

  debugStartFinale(opts = {}) {
    if (this.state === 'transition') return this.debugState();
    this.debugMode = true;
    this.lockRequired = false;
    this.exitLock();
    this.transitioning = false;
    this.ui.fadeEl.style.background = '#070910';
    this.ui.fadeEl.style.transitionDuration = '0ms';
    this.ui.fadeEl.classList.remove('visible');
    this.ui.hideMenus();
    this.ui.showHUD(false);
    this.ui.showIceHud(false);
    document.body.classList.remove('playing');
    this.audio.setPaused(false);
    this.audio.setMissileProximity(0);
    this.audio.init();
    this.clearGameplay();
    this.clearScene();
    this.setupFinale({ from: opts.from || 'debug' });
    this.state = 'finale';
    this.ensureAudio();
    this.audio.playMusic('title', 'carolOfTheBells');
    return this.debugState();
  }

  debugStartDomeCutscene() {
    if (!this.cityWorld || !this.cityWorld.ironDome) return this.debugState();
    if (this.state === 'playing') this.startDomeCutscene();
    return this.debugState();
  }

  debugStartHangar() {
    this.debugMode = true;
    this.lockRequired = false;
    this.exitLock();
    this.transitioning = false;
    this.bifrostEnding = false;
    this.launchEnding = false;
    this.ui.fadeEl.classList.remove('visible');
    this.ui.fadeEl.style.pointerEvents = 'none';
    this.ui.hideMenus();
    this.ui.showHUD(false);
    this.ui.showIceHud(false);
    document.body.classList.remove('playing');
    this.audio.setPaused(false);
    this.audio.setMissileProximity(0);
    this.audio.init();
    this.clearGameplay();
    this.clearScene();
    this.setupHangar();
    this.state = 'hangar';
    return this.debugState();
  }

  debugIceState() {
    const ice = this.ice;
    if (!ice) return null;
    return {
      state: this.state,
      phase: ice.phase,
      x: ice.x,
      z: ice.z,
      yaw: ice.yaw,
      vx: ice.vx,
      vz: ice.vz,
      speed: ice.speed,
      touchSteer: ice.touchSteer,
      touchHandbrake: ice.touchHandbrake,
      progress: clamp(-ice.z / ICE_DRIFT.length, 0, 1),
      gap: ice.gap,
      crackZ: ice.crackZ,
      time: ice.time,
      reason: ice.reason,
      nextCity: this.iceNextCity,
      stage: ice.stage,
      cineT: ice.cineT,
      bonus: ice.bonus,
      trackZ: ice.trackPos ? ice.trackPos.z : null,
      holes: ice.world ? ice.world.holes.length : 0,
      seed: ice.world ? ice.world.seed : null,
      trainBonus: this.trainBonus,
      trainBonusCity: this.trainBonusCity,
    };
  }

  debugStart(cityId = 'baghdad', opts = {}) {
    this.debugMode = true;
    this.lockRequired = false;
    this.exitLock();
    this.transitioning = false;
    this.bifrostEnding = false;
    this.launchEnding = false;
    this.god = !!opts.god;
    this.ui.fadeEl.classList.remove('visible');
    this.ui.fadeEl.style.pointerEvents = 'none';
    this.ui.hideMenus();
    this.ui.showHUD(false);
    document.body.classList.remove('playing');
    this.audio.setPaused(false);
    this.audio.setMissileProximity(0);
    this.audio.init();
    this.clearGameplay();
    this.clearScene();
    this.setupCity(cityId);
    this.state = 'playing';
    this.beginPlayState();
    return this.debugState();
  }

  debugTeleport(x, y, z, yaw = 0, pitch = 0) {
    if (!this.player) return null;
    this.player.pos.set(x, y, z);
    this.player.yaw = yaw;
    this.player.pitch = clamp(pitch, -FLIGHT.maxPitch, FLIGHT.maxPitch);
    this.player.roll = 0;
    this.player.yawVel = 0;
    this.player.pitchVel = 0;
    this.player.rollVel = 0;
    this.player.rollHold = 0;
    this.player.speed = 0;
    this.pipeline.resetHistory();
    this.shake = 0;
    this.outOfBounds = false;
    this.updateCameraRig(0);
    if (this.rig) this.rig.group.updateMatrixWorld(true);
    this.updateReindeerWorld();
    this.scene.updateMatrixWorld(true);
    return this.debugState();
  }

  debugLookAt(x, y, z) {
    if (!this.player) return null;
    const dx = x - this.player.pos.x;
    const dy = y - this.player.pos.y;
    const dz = z - this.player.pos.z;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.atan2(dy, Math.hypot(dx, dz));
    this.player.yaw = yaw;
    this.player.pitch = clamp(pitch, -FLIGHT.maxPitch, FLIGHT.maxPitch);
    this.player.roll = 0;
    this.player.yawVel = 0;
    this.player.pitchVel = 0;
    this.player.rollVel = 0;
    this.player.rollHold = 0;
    this.updateCameraRig(0);
    if (this.rig) this.rig.group.updateMatrixWorld(true);
    this.updateReindeerWorld();
    this.scene.updateMatrixWorld(true);
    return this.debugState();
  }

  findEnemy(query) {
    if (query === 'interceptor') {
      const m = this.homing.find((h) => h.alive && h.kind === 'interceptor');
      return m ? { kind: 'interceptor', ref: m } : null;
    }
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (typeof query === 'number' ? e.id === query : e.type === query) return { kind: 'threat', ref: e };
    }
    if (typeof query === 'number') {
      const e = this.enemies.find((x) => x.id === query);
      if (e) return { kind: 'threat', ref: e };
    }
    return null;
  }

  debugLookAtEnemy(query) {
    const t = this.findEnemy(query);
    if (!t) return null;
    const c = this.targetCenter(t, new THREE.Vector3());
    this.debugLookAt(c.x, c.y, c.z);
    return this.debugState();
  }

  debugDamageEnemy(query, part = 'hull', amount = 100, source = 'blaster') {
    const t = this.findEnemy(query);
    if (!t) return this.debugState();
    if (t.kind === 'interceptor') {
      if (source === 'rocket') { this.destroyInterceptor(t.ref, source); this.stats.rocketHits++; }
      else this.damageInterceptor(t.ref, amount, source, t.ref.pos.clone());
      return this.debugState();
    }
    const enemy = t.ref;
    const c = this.getEnemyAimCenter(enemy, new THREE.Vector3());
    this.applyEnemyDamage(enemy, part, amount, source, c);
    return this.debugState();
  }

  debugTransformAll(keepLast = 0) {
    const alive = this.enemies.filter((e) => e.alive);
    const limit = Math.max(0, alive.length - keepLast);
    for (let i = 0; i < limit; i++) {
      const e = alive[i];
      if (!e.alive) continue;
      const c = this.getEnemyAimCenter(e, new THREE.Vector3());
      this.applyEnemyDamage(e, 'hull', 9999, 'blaster', c);
    }
    return this.debugState();
  }

  debugTeleportHouse(i) {
    const h = this.cityWorld && this.cityWorld.houses[i];
    if (!h) return null;
    return this.debugTeleport(h.x, h.ringY, h.z, 0, 0);
  }

  debugTeleportSlot(type) {
    const slot = this.cityWorld && this.cityWorld.groundSlots.find((s) => s.type === type);
    if (!slot) return null;
    return this.debugTeleport(slot.x, 170, slot.z + 200, 0, 0);
  }

  debugOpenTunnel() {
    if (!this.cityWorld || !this.cityWorld.tunnel) return this.debugState();
    for (const e of this.enemies) {
      if (e.alive && e.type === 'battery') {
        this.applyEnemyDamage(e, 'hull', 9999, 'blaster', this.getEnemyAimCenter(e, new THREE.Vector3()));
      }
    }
    this.cityWorld.openTunnel();
    this.tunnelMood = false;
    return this.debugState();
  }

  debugTeleportTunnelStart() {
    if (!this.cityWorld || !this.cityWorld.tunnel) return null;
    const s = this.cityWorld.tunnel.samples[0];
    const y = (s.h || 18) * 0.55;
    return this.debugTeleport(s.x - 8, y, s.z, -Math.PI / 2, 0);
  }

  debugTeleportTunnelExit() {
    if (!this.cityWorld || !this.cityWorld.tunnel) return null;
    const samples = this.cityWorld.tunnel.samples;
    const last = samples[samples.length - 1];
    this.cityWorld.tunnel.entered = true;
    this.cityWorld.tunnel.exited = false;
    return this.debugTeleport(last.x + 8, 70, last.z, -Math.PI / 2, 0);
  }

  debugState() {
    const p = this.player;
    const el = this.ui.el;
    const team = {};
    if (this.team) {
      for (const spec of REINDEER) {
        const t = this.team[spec.id];
        team[spec.id] = { hp: t.hp, maxHp: t.maxHp, alive: t.alive };
      }
    }
    const tunnel = this.cityWorld && this.cityWorld.tunnel;
    return {
      state: this.state,
      screen: this.ui.currentScreen,
      cityId: this.cityId,
      time: this.time,
      elapsed: this.cityElapsed,
      god: !!this.god,
      pointerLocked: this.locked,
      player: p ? {
        x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, pitch: p.pitch, roll: p.roll,
        throttle: p.throttle, speed: p.speed, health: p.health, rockets: p.rockets, dust: p.dust,
      } : null,
      team,
      speedFactor: this.speedFactor,
      turnFactor: this.turnFactor,
      rudolphAlive: this.rudolphAlive,
      rudolphLightOn: this.rudolphLightOn,
      localFog: this.cityWorld ? this.cityWorld.localFog : 0,
      view: this.view,
      heat: this.heat,
      overheated: this.overheated,
      firing: this.firing,
      counts: {
        presents: this.stats.presents, houses: this.city ? this.city.houses : 0,
        threatsTransformed: this.stats.threatsTransformed, threats: this.city ? this.city.threats : 0,
        blasterShots: this.stats.blasterShots, blasterHits: this.stats.blasterHits,
        rocketsFired: this.stats.rocketsFired, rocketHits: this.stats.rocketHits,
        batteriesTransformed: this.stats.batteriesTransformed,
        wavesSpawned: this.waves.filter((w) => w.spawned).length,
        waveCount: this.waves.length,
        tunnelOpen: !!(tunnel && tunnel.open), tunnelEntered: !!(tunnel && tunnel.entered), tunnelExited: !!(tunnel && tunnel.exited),
        cheer: this.cityWorld ? this.cityWorld.cheer : 0,
      },
      waves: this.waves.map((w) => ({ when: w.when, spawned: w.spawned })),
      enemies: this.enemies.filter((e) => e.alive).map((e) => ({
        id: e.id, type: e.type, x: e.group.position.x, y: e.group.position.y, z: e.group.position.z,
        parts: Object.fromEntries(Object.entries(e.parts).map(([k, v]) => [k, v.hp])),
      })),
      transformedEnemyIds: this.enemies.filter((e) => e.transformed).map((e) => e.id),
      radar: this.rig && this.rig.radar ? this.rig.radar.debug() : null,
      homing: this.homing.map((h) => ({ kind: h.kind, ownerId: h.ownerId, alive: h.alive, decoyed: h.decoyed, lost: !!h.lost, x: h.pos.x, y: h.pos.y, z: h.pos.z, life: h.life, hp: h.hp })),
      enemyShots: this.enemyShots ? this.enemyShots.length : 0,
      rockets: this.rockets.map((r) => ({ target: r.target.kind, life: r.life, x: r.pos.x, y: r.pos.y, z: r.pos.z })),
      pickups: this.pickups.length,
      lock: {
        locked: this.lock.locked,
        candidateType: this.lock.candidate ? (this.lock.candidate.kind === 'threat' ? this.lock.candidate.ref.type : 'interceptor') : null,
        targetType: this.lock.target ? (this.lock.target.kind === 'threat' ? this.lock.target.ref.type : 'interceptor') : null,
        progress: this.lock.candidateProgress,
      },
      radioQueue: this.radioQueue.map((q) => q.text),
      radioLine: el ? el.radioLine.textContent : null,
      hud: {
        hidden: this.ui.hud.classList.contains('hidden'),
        cityName: el ? el.cityName.textContent : '',
        presents: el ? el.presents.textContent : '',
        threats: el ? el.threats.textContent : '',
        dust: el ? el.dust.textContent : '',
        rockets: el ? el.rockets.textContent : '',
        turnBack: el ? !el.turnBack.hidden : false,
        lockHidden: el ? el.lockMarker.classList.contains('hidden') : true,
        leadHidden: el ? el.leadPip.classList.contains('hidden') : true,
        missileArcOpacity: el ? el.missileArc.getAttribute('opacity') : '0',
        missileArcColor: el ? el.missileArc.getAttribute('stroke') : '',
        missileArcAngle: this.missileArcAngle,
        heatRingOpacity: el ? el.heatRing.getAttribute('opacity') : '0',
        hitOpacity: el ? el.hitMarker.getAttribute('opacity') : '0',
      },
      radioHidden: el ? el.radioLine.classList.contains('hidden') : true,
      screenText: this.ui.uiRoot ? this.ui.uiRoot.innerText : '',
      camera: { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z, fov: this.camera.fov },
      tunnelData: tunnel ? { open: tunnel.open, entered: tunnel.entered, exited: tunnel.exited } : null,
      ice: this.ice ? this.debugIceState() : null,
      domeCine: this.domeCine ? {
        t: this.domeCine.t, duration: this.domeCine.duration,
        blasted: this.domeCine.blasted, radioStarted: this.domeCine.radioStarted,
        radioVoiceDur: this.domeCine.radioVoiceDur, line: this.domeCine.line, ending: this.domeCine.ending,
      } : null,
      ironDome: this.cityWorld && this.cityWorld.ironDome ? {
        exploded: this.cityWorld.ironDome.exploded,
        exploding: this.cityWorld.ironDome.exploding,
        blastT: this.cityWorld.ironDome.blastT,
        current: this.cityWorld.ironDome.current,
        target: this.cityWorld.ironDome.target,
        cageOpacity: this.cityWorld.ironDome.cageMat.opacity,
        shellVisible: this.cityWorld.ironDome.shell.visible,
      } : null,
      hangar: this.hangar ? {
        t: this.hangar.t, phase: this.hangar.phase, phaseT: this.hangar.phaseT,
        lineIndex: this.hangar.lineIndex, lineId: this.hangar.line ? this.hangar.line.id : null,
        lineT: this.hangar.lineT, duration: this.hangar.duration,
        projectorOn: this.hangar.projectorOn, slide: this.hangar.slide,
        shown: { ...this.hangar.shown }, ending: this.hangar.ending,
      } : null,
      hangarSlide: this.hangarWorld ? this.hangarWorld.getSlideState() : null,
      finale: this.finale ? {
        t: this.finale.t, duration: this.finale.duration, from: this.finale.from,
        trainWon: this.finale.trainWon, ending: this.finale.ending,
        lines: this.finale.lines.map((l) => ({ id: l.id, text: l.text, start: l.start, duration: l.duration })),
        timeline: { ...this.finale.timeline, flagRevealAt: [...this.finale.timeline.flagRevealAt] },
        events: { reveal: this.finale.events.reveal, burst: this.finale.events.burst, skyline: [...this.finale.events.skyline], home: this.finale.events.home },
        world: this.finaleWorld ? this.finaleWorld.getState() : null,
      } : null,
      fin: this.fin ? { t: this.fin.t, hold: this.fin.hold, ending: this.fin.ending } : null,
      cineRadio: this.ui.cineRadioEl ? this.ui.cineRadioEl.textContent : '',
      cineRadioVisible: this.ui.cineRadioEl ? this.ui.cineRadioEl.classList.contains('visible') : false,
      result: this.resultData ? {
        score: this.resultData.result.score, stars: this.resultData.result.stars, time: this.resultData.result.time,
        breakdown: this.resultData.result.breakdown, prevBest: this.resultData.prevBest,
      } : null,
      save: {
        completed: { ...this.save.completed }, unlocked: { ...this.save.unlocked },
        campaignComplete: this.save.campaignComplete, launchSeen: this.save.launchSeen, trainWon: this.save.trainWon, best: { ...this.save.best },
        settings: { ...this.settings },
      },
    };
  }
}
