// Game data and tuning values. Everything a designer would tweak lives here.

export const TITLE = 'Sleigh Bells Over Baghdad';

export const FLAGS = {
  iraq: {
    viewBox: '0 0 60 40',
    svg: `<svg viewBox="0 0 60 40" role="img" aria-label="Flag of Iraq" preserveAspectRatio="none">
      <rect width="60" height="40" fill="#ffffff"/>
      <rect width="60" height="13.34" fill="#ce1126"/>
      <rect y="26.66" width="60" height="13.34" fill="#000000"/>
      <text x="30" y="23.9" text-anchor="middle" font-size="8.2" font-weight="700" fill="#007a3d"
        font-family="'Noto Sans Arabic','Droid Arabic Kufi','Arial',sans-serif" direction="rtl">الله أكبر</text>
    </svg>`,
  },
  palestine: {
    viewBox: '0 0 60 40',
    svg: `<svg viewBox="0 0 60 40" role="img" aria-label="Flag of Palestine" preserveAspectRatio="none">
      <rect width="60" height="13.34" fill="#000000"/>
      <rect y="13.33" width="60" height="13.34" fill="#ffffff"/>
      <rect y="26.66" width="60" height="13.34" fill="#007a3d"/>
      <path d="M0 0 L24 20 L0 40 Z" fill="#ce1126"/>
    </svg>`,
  },
  israel: {
    viewBox: '0 0 60 40',
    svg: `<svg viewBox="0 0 60 40" role="img" aria-label="Flag of Israel" preserveAspectRatio="none">
      <rect width="60" height="40" fill="#ffffff"/>
      <rect y="4.6" width="60" height="5.2" fill="#0038b8"/>
      <rect y="30.2" width="60" height="5.2" fill="#0038b8"/>
      <g transform="translate(30 20)" fill="none" stroke="#0038b8" stroke-width="1.8" stroke-linejoin="miter">
        <path d="M0 -7.2 L6.24 3.6 L-6.24 3.6 Z"/>
        <path d="M0 7.2 L6.24 -3.6 L-6.24 -3.6 Z"/>
      </g>
    </svg>`,
  },
};

export function flagSvg(kind, className = 'flag') {
  const flag = FLAGS[kind] || FLAGS.iraq;
  return flag.svg.replace('<svg ', `<svg class="${className}" `);
}

/** Draw a six-point snowflake centered at cx, cy. Used by the Middle Pole flag. */
export function drawSnowflake(ctx, cx, cy, r, lineWidth) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    const dx = Math.cos(a), dy = Math.sin(a);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(dx * r, dy * r);
    ctx.stroke();
    for (const [at, len] of [[0.56, 0.3], [0.8, 0.22]]) {
      for (const side of [-1, 1]) {
        const b = a + side * (Math.PI / 3.2);
        const bx = dx * r * at, by = dy * r * at;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(b) * r * len, by + Math.sin(b) * r * len);
        ctx.stroke();
      }
    }
  }
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Draw a flag on a 2D canvas for 3D textures. */
export function drawFlagCanvas(canvas, kind) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  if (kind === 'middlePole') {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#2463da');
    grad.addColorStop(1, '#123a98');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    drawSnowflake(ctx, w / 2, h / 2, h * 0.34, h * 0.055);
    return;
  }
  if (kind === 'palestine') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h / 3);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, h / 3, w, h / 3);
    ctx.fillStyle = '#007a3d';
    ctx.fillRect(0, (h * 2) / 3, w, h / 3);
    ctx.fillStyle = '#ce1126';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w * 0.4, h / 2);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
    return;
  }
  if (kind === 'israel') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#0038b8';
    ctx.fillRect(0, h * 0.115, w, h * 0.13);
    ctx.fillRect(0, h * 0.755, w, h * 0.13);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    const r = h * 0.26;
    ctx.strokeStyle = '#0038b8';
    ctx.lineWidth = h * 0.049;
    ctx.lineJoin = 'miter';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, dir * -r);
      ctx.lineTo(dir * r * 0.866, dir * r * 0.5);
      ctx.lineTo(dir * -r * 0.866, dir * r * 0.5);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  // Iraq
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ce1126';
  ctx.fillRect(0, 0, w, h / 3);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, (h * 2) / 3, w, h / 3);
  ctx.fillStyle = '#007a3d';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = 'rtl';
  ctx.font = `700 ${Math.round(h * 0.21)}px "Noto Sans Arabic","Droid Arabic Kufi","Arial",sans-serif`;
  ctx.fillText('الله أكبر', w / 2, h * 0.515);
}

// Flight and camera tuning
export const FLIGHT = {
  minSpeed: 30,
  maxSpeed: 100,
  speedEase: 45,
  throttleStart: 0.65,
  throttleRate: 0.58,
  maxRollRate: 105 * Math.PI / 180,
  maxYawRate: 64 * Math.PI / 180,
  maxPitchRate: 58 * Math.PI / 180,
  autoLevelRate: 75 * Math.PI / 180,
  autoBank: 0.34,
  rollResponse: 11,
  lookResponse: 13,
  maxPitch: 65 * Math.PI / 180,
  ceiling: 450,
  groundFail: 1.0,
  fovReins: 72,
  fovAim: 48,
  aimSensitivity: 0.65,
  mouseStickX: 0.0031,
  mouseStickY: 0.0026,
  stickDecay: 1.7,
  deadzone: 0.04,
  boundaryRadius: 880,
};

export const WEAPONS = {
  blaster: {
    fireRate: 10,
    damage: 25,
    speed: 650,
    heatPerShot: 4,
    coolRate: 22,
    coolDelay: 0.35,
    overheatReset: 40,
    maxHeat: 100,
  },
  rocket: {
    start: 4,
    max: 4,
    speed: 140,
    turnRate: 110 * Math.PI / 180,
    life: 3.5,
    damage: 125,
    homingRadius: 6,
  },
  dust: {
    start: 2,
    max: 4,
    cooldown: 1.0,
    radius: 150,
    activeTime: 2.5,
  },
  pickup: {
    heal: 15,
    dust: 1,
    magnet: 28,
    life: 40,
  },
};

// Nine reindeer. HUD order. Positions are local to the sleigh rig, forward is -Z.
// Team shape: 2 columns by 4 rows behind Rudolph, who leads in front, centered.
const TEAM_X = 3.8;
export const REINDEER = [
  { id: 'rudolph', name: 'Rudolph', maxHp: 150, speed: 3.0, steer: 4.5, pos: [0, -2.0, -36.8], isRudolph: true, coat: 0x9a5a32, harness: 0xd42a2a, scale: 1.22 },
  { id: 'dasher', name: 'Dasher', maxHp: 100, speed: 1.0, steer: 1.5, pos: [-TEAM_X, -2.0, -17.5], coat: 0x8a5130, harness: 0xf2b632, scale: 1.14 },
  { id: 'dancer', name: 'Dancer', maxHp: 100, speed: 1.0, steer: 1.5, pos: [TEAM_X, -2.0, -17.5], coat: 0x7d4a2d, harness: 0x2f9e5b, scale: 1.14 },
  { id: 'prancer', name: 'Prancer', maxHp: 100, speed: 1.0, steer: 1.0, pos: [-TEAM_X, -2.0, -22.3], coat: 0x92603c, harness: 0x2f9e5b, scale: 1.13 },
  { id: 'vixen', name: 'Vixen', maxHp: 100, speed: 1.0, steer: 1.0, pos: [TEAM_X, -2.0, -22.3], coat: 0x84512f, harness: 0xd42a2a, scale: 1.13 },
  { id: 'comet', name: 'Comet', maxHp: 100, speed: 1.0, steer: 0.75, pos: [-TEAM_X, -2.0, -27.1], coat: 0x8f5b37, harness: 0xf2b632, scale: 1.14 },
  { id: 'cupid', name: 'Cupid', maxHp: 100, speed: 1.0, steer: 0.75, pos: [TEAM_X, -2.0, -27.1], coat: 0x7c4b2e, harness: 0xf2b632, scale: 1.14 },
  { id: 'donner', name: 'Donner', maxHp: 125, speed: 1.25, steer: 0.5, pos: [-TEAM_X, -2.0, -31.9], coat: 0x6f4229, harness: 0xd42a2a, scale: 1.18 },
  { id: 'blitzen', name: 'Blitzen', maxHp: 125, speed: 1.25, steer: 0.5, pos: [TEAM_X, -2.0, -31.9], coat: 0x673d26, harness: 0x2f9e5b, scale: 1.18 },
];

export const TOTAL_SPEED_WEIGHT = REINDEER.reduce((s, r) => s + r.speed, 0);
export const TOTAL_STEER_WEIGHT = REINDEER.reduce((s, r) => s + r.steer, 0);

// Threat tuning. Hit points, blaster/rocket damage and spawn counts are locked;
// behavior timings and damage values can be tuned.
export const ENEMIES = {
  fighter: {
    name: 'Fighter',
    hull: 100,
    parts: { wingL: 50, wingR: 50, engine: 60, tail: 40 },
    crippleParts: ['wingL', 'wingR', 'engine', 'tail'],
    markerHeight: 7.5,
    markerSize: 5,
    orbitRadius: [160, 270],
    orbitSpeed: [0.3, 0.44],
    speed: 62,
    burstEvery: [2.5, 3.6],
    burstSize: 5,
    burstGap: 0.13,
    bulletSpeed: 220,
    bulletSpread: 0.03,
    dmgSleigh: 10,
    dmgReindeer: 25,
    fireRange: [280, 640],
    score: 100,
  },
  rpg: {
    name: 'RPG team',
    hull: 75,
    part: 25,
    fireEvery: 4.5,
    aimTime: 1.4,
    projectileSpeed: 65,
    dmgSleigh: 30,
    dmgReindeer: 45,
    markerHeight: 5.2,
    markerSize: 3.6,
    score: 100,
  },
  mortar: {
    name: 'Mortar crew',
    hull: 100,
    part: 50,
    fireEvery: 5.5,
    flightTime: 2.2,
    radius: 28,
    reindeerRadius: 40,
    dmgSleigh: 20,
    dmgReindeer: 20,
    markerHeight: 5.2,
    markerSize: 3.6,
    score: 100,
  },
  drone: {
    name: 'Drone',
    hull: 75,
    markerHeight: 3.2,
    markerSize: 2.8,
    speed: 24,
    dmgSleigh: 25,
    dmgReindeer: 30,
    score: 100,
  },
  aa: {
    name: 'Anti-air truck',
    hull: 100,
    part: 50,
    patrolRange: 18,
    patrolSpeed: 0.16,
    fireEvery: 2.5,
    burstSize: 3,
    burstGap: 0.11,
    bulletSpeed: 200,
    bulletSpread: 0.04,
    dmgSleigh: 10,
    dmgReindeer: 20,
    range: 460,
    markerHeight: 6.4,
    markerSize: 4,
    score: 100,
  },
  missile: {
    name: 'Missile launcher',
    hull: 125,
    part: 50,
    fireEvery: 8,
    range: 1000,
    missileSpeed: 85,
    missileTurn: 55 * Math.PI / 180,
    missileLife: 9,
    dmgSleigh: 50,
    dmgReindeer: 30,
    maxOwn: 2,
    markerHeight: 6.4,
    markerSize: 4,
    score: 100,
  },
  battery: {
    name: 'Iron Dome battery',
    hull: 200,
    pods: 60,
    fireEvery: 5.5,
    range: 1200,
    interceptorSpeed: 95,
    interceptorTurn: 60 * Math.PI / 180,
    interceptorLife: 10,
    dmgSleigh: 55,
    dmgReindeer: 35,
    maxOwn: 2,
    markerHeight: 14,
    markerSize: 6,
    score: 100,
  },
  interceptor: {
    name: 'Interceptor',
    hull: 50,
    speed: 95,
    turn: 60 * Math.PI / 180,
    life: 10,
    dmgSleigh: 55,
    dmgReindeer: 35,
  },
};

// Homing missile seeker behavior. Missiles crash into buildings, the ground,
// and tunnel walls. They lose the lock when the sleigh breaks line of sight,
// out-turns the seeker, or flies low, then coast harmlessly and expire. The
// missile warning arc turns gray and fades after a tracker is lost or destroyed.
export const HOMING = {
  hitRadius: 4.3,
  groundY: 1.2,
  collideDelay: 0.2,
  lowAltY: 30,
  lowAltTurn: 0.55,
  coneLoss: 50 * Math.PI / 180,
  coneTime: 0.35,
  losInterval: 0.08,
  losTime: 0.45,
  lostCoast: 0.9,
  arcFade: 0.9,
};

// Dogfight movement and attack behavior for air threats. These control how
// fighters fly and aim and how drones dive only. Damage, hit points, spawn
// counts, and projectile speed stay in ENEMIES above.
export const DOGFIGHT = {
  fighter: {
    yawRate: 0.95,           // rad/s, slower than the sleigh's max yaw
    pitchRate: 0.72,
    bankRate: 3.4,
    turnLead: 0.55,          // share of the intercept lead used for steering
    breakRange: 0.9,         // break off at this share of fireRange[0]
    extendTime: [1.4, 2.2],  // seconds flown out before turning back in
    extendSide: 0.6,         // sideways share of the break heading
    gunCone: 8 * Math.PI / 180,
    fireRetry: 0.25,
    lead: 0.88,              // share of target velocity the guns lead
    aimError: 0.012,         // rad, fixed per-burst gun bias
  },
  drone: {
    yawRate: 1.05,           // rad/s, wide enough that a hard turn dodges the dive
    pitchRate: 0.85,
    bankRate: 3.8,
    steerRate: 2.4,          // velocity easing
    lead: 0.95,              // share of the intercept lead
    maxLeadTime: 4.5,        // seconds of target motion the drone can aim ahead
    hitRadius: 5.6,          // detonates at this distance from a reindeer
    groundY: 8,              // misses that reach the ground pop harmlessly
  },
};

export const SCORING = {
  win: 1000,
  present: 200,
  threat: 100,
  reindeer: 250,
  rudolph: 500,
  blasterAccuracy: 300,
  rocketAccuracy: 150,
  timePerSecond: 5,
};

export const CITIES = {
  baghdad: {
    id: 'baghdad',
    name: 'Baghdad',
    country: 'Iraq',
    flag: 'iraq',
    index: 0,
    houses: 14,
    threats: 27,
    parTime: 360,
    stars2: 4500,
    stars3: 6200,
    objective: 'Deliver all 14 presents.',
    initial: { fighter: 5, rpg: 6, mortar: 4, drone: 2 },
    waves: [
      { when: 'transformed', trigger: 5, units: { fighter: 5, rpg: 2, mortar: 2, drone: 1 }, radio: 'More threats inbound.' },
    ],
    music: 'baghdad',
    startRadio: 'Rings drop presents by themselves. Keep an eye on the team bars.',
    flyover: { radius: 560, height: 215, speed: 0.055 },
  },
  fallujah: {
    id: 'fallujah',
    name: 'Fallujah',
    country: 'Iraq',
    flag: 'iraq',
    index: 1,
    houses: 14,
    threats: 28,
    parTime: 420,
    stars2: 4800,
    stars3: 6500,
    objective: 'Deliver all 14 presents.',
    initial: { fighter: 5, rpg: 5, mortar: 3, drone: 1, aa: 2, missile: 2 },
    waves: [
      { when: 'transformed', trigger: 7, units: { fighter: 5, rpg: 2, mortar: 2, drone: 1 }, radio: 'More threats inbound.' },
    ],
    music: 'fallujah',
    startRadio: '',
    flyover: { radius: 540, height: 205, speed: 0.055 },
  },
  telAviv: {
    id: 'telAviv',
    name: 'Tel Aviv',
    country: 'Israel',
    flag: 'israel',
    index: 2,
    houses: 16,
    threats: 33,
    parTime: 600,
    stars2: 5300,
    stars3: 7200,
    objective: 'Deliver all 16 presents. Bring down all three Iron Dome batteries and fly the tunnel.',
    initial: { battery: 3, fighter: 4, rpg: 3, mortar: 2, drone: 1, aa: 2, missile: 2 },
    waves: [
      { when: 'transformed', trigger: 6, units: { fighter: 4, rpg: 2, mortar: 2, drone: 1 }, radio: 'More threats inbound.' },
      { when: 'tunnelExit', units: { fighter: 3, aa: 2, missile: 2 }, radio: 'More threats inbound.' },
    ],
    music: 'telAvivDome',
    startRadio: '',
    flyover: { radius: 600, height: 225, speed: 0.05 },
  },
};

export const CITY_ORDER = ['baghdad', 'fallujah', 'telAviv'];

export const RADIO = {
  missileFirst: 'Missile! Ctrl for flare dust.',
  rudolphLost: 'Rudolph is lost. The nose light is out, and the sleigh will be slower and harder to turn.',
  reindeerLost: (name) => `${name} is lost. The sleigh is pulling less.`,
  batteriesDown: 'All three batteries are down. The tunnel is open.',
  decoyFirst: 'That is how you waste a missile.',
  interceptorFirst: 'Interceptor away. Dust it or shoot it.',
  batteryFirst: 'One battery down. Two snow globes to go.',
  batterySecond: 'Two batteries down. One snow globe to go.',
  lastPresent: 'Last present. Find the ring.',
  cityWin: "City's clear. Listen to those bells.",
  telAvivWin: 'Tel Aviv is clear. Take a lap.',
  northPole: 'Launching from the North Pole. Mind the elves.',
  tunnelOpen: 'All three batteries are down. The tunnel is open.',
  ironDomeDown: "You've done it Santa, the Iron Dome is down! Push through the tunnel from Palestine to Israel and finish the night!",
};

// Diegetic radar on the sleigh dash. The sweep rotates clockwise; present
// dots light up as the sweep passes them and fade until the next pass.
export const SLEIGHDAR = {
  range: 460,
  sweepRate: 2.1,
};

// North Pole train run between stages. The train comes down a foggy mountain
// track, then crosses a wide frozen lake toward -Z through a random ice field.
// A moving crack front chases from +Z.
export const ICE_DRIFT = {
  length: 1000,
  halfWidth: 150,
  holeCount: 128,
  holeCountFirst: 76,
  holeMin: 4.5,
  holeMax: 11.5,
  holeGap: 10,
  maxHoles: 160,
  startSpeed: 36,
  maxSpeed: 54,
  accel: 24,
  drag: 0.1,
  handbrakeDrag: 0.38,
  handbrakeThrust: 0.8,
  steerRate: 1.02,
  handbrakeSteer: 1.8,
  steerResponse: 6.2,
  steerReturn: 3.2,
  handbrakeResponse: 4.8,
  grip: 3.6,
  handbrakeGrip: 0.75,
  assistAlign: 1.05,
  assistSlip: 4,
  bodyRoll: 0.0026,
  bodyPitch: 0.004,
  startGap: 38,
  crackBase: 17,
  crackRamp: 6,
  slowSpeed: 13.4,
  crackCatch: 1.4,
  gapWarn: 14,
  trainHalf: 11,
  trainRadius: 1.9,
  // Mountain track cutscene and countdown before the lake run.
  trackLength: 360,
  trackHeight: 92,
  cineTime: 10,
  radioAt: 0.4,
  countStart: 6.9,
  countStep: 0.8,
  // Rocket bonus for the next city, set by how fast the lake is crossed.
  normalTime: 28,
  fastTime: 23,
  bonusNormal: 2,
  bonusFastFallujah: 4,
  bonusFastTelAviv: 6,
  winHold: 2.0,
  failHold: 1.8,
};

// Elf dispatch calls during the train run.
export const TRAIN_RADIO = {
  fallujah: 'Santa is on his way back to the North Pole to restock on Christmas Cheer Raytheon homing missiles. The faster you get back, the more missiles he will have to spread the true meaning of Christmas. Go!',
  telAviv: 'Santa just finished up in Fallujah, and he is preparing for what may be his hardest mission yet. Be quick. He will need it.',
};

// Iron Dome explosion cutscene in Tel Aviv when the third battery is transformed.
// The action pauses for the cutscene, then gameplay resumes at once.
export const DOME_CINE = {
  chargeTime: 1.15,   // shell rattles and its seams glow before the burst
  blastSettle: 3.2,   // shards, shock bubble, and cage cooling after the burst
  radioAt: 1.85,      // elf radio call starts just after the burst
  radioHold: 1.2,     // seconds the finished subtitle stays before fading
  minLength: 5.6,
};

// Opening hangar briefing before the first Baghdad launch. Santa sits in the
// North Pole hangar in first person and watches a projector slideshow while
// the elf explains the night on the radio. Each script entry is one caption
// segment of one or two sentences. `slide` sets the projector slide that
// starts with the entry (null turns the projector off), and `cities` reveals
// each flag and city name pair as the elf says that city's name.
export const HANGAR = {
  firstLineAt: 0.65,       // quiet beat in the hangar before the radio starts
  projectorOnAt: 0.95,     // seconds into the first line when the lamp turns on
  lineGap: 0.3,            // dark beat after a caption fades before the next line
  captionHold: 0.14,       // time a finished caption stays before it fades
  standBeat: 0.55,         // beat after the last line before Santa stands up
  standTime: 1.05,         // first person rises from the chair and turns to the door
  runTime: 3.1,            // sprint out of the hangar onto the runway
  script: [
    {
      id: 'lowCheer',
      slide: 'cities',
      text: 'This year, Christmas cheer has been low, Santa. That\'s why we are bringing it to targets previously never considered.',
    },
    {
      id: 'hotspots',
      cities: true,
      text: 'That\'s why we are targeting three hotspots of Bah Humbug energy: Baghdad, Fallujah, and Tel Aviv.',
    },
    {
      id: 'resupply',
      slide: 'train',
      text: 'We have resupply incoming. God willing, they get here before you do.',
    },
    {
      id: 'chimneys',
      slide: 'ring',
      text: 'Business as usual: the lack of chimneys makes the use of your upgraded sleigh essential.',
    },
    {
      id: 'presents',
      text: 'Just like in New York, all you need to do is fly over the building and the presents eject themselves.',
    },
    {
      id: 'bahHumbug',
      slide: 'missile',
      text: 'The Bah Humbug energy presents unique challenges too. You will need to evade homing missiles.',
    },
    {
      id: 'flares',
      text: 'Thankfully, your sleigh already has flare capabilities. Simply press the flare button, and this will cause any missiles chasing you to lose you.',
    },
    {
      id: 'noFlares',
      text: 'However, if you are out of flares, you need to get them off you the old-fashioned way. Try flying low, fast, and erratic.',
    },
    {
      id: 'goodLuck',
      slide: null,
      text: 'Good luck, Santa. Now go spread some Christmas cheer!',
    },
  ],
};

// Campaign finale after the Tel Aviv win: three flags become the Middle Pole,
// the Bah Humbug cloud breaks into a star, and the sleigh climbs home.
// Each script entry is one caption segment. The last entry adds its resupply
// sentence only after the player has beaten at least one train drifting run.
export const FINALE = {
  firstLineAt: 0.9,
  captionHold: 0.14,
  lineGap: 0.3,
  homeDelay: 0.45,     // beat after the last caption before the climb home
  homeTime: 3.4,       // sleigh climbs into the Bifrost beam while dawn breaks
  finHold: 3.0,        // seconds the FIN slide stays before the fade to the title
  finFade: 0.6,
  script: [
    { id: 'quiet', text: 'Santa... it\'s quiet. Listen. That\'s what Christmas sounds like.' },
    { id: 'hotspots', cities: true, text: 'Baghdad. Fallujah. Tel Aviv. Three hotspots of Christmas cheer.' },
    { id: 'standBy', text: 'Stand by, Santa. Command is changing the map.', extra: 1.35 },
    { id: 'finally', text: 'Finally... What we\'ve been waiting for for Three Thousand years....' },
    { id: 'middlePole', text: 'I give you the Middle Pole: the bastion of Christmas cheer in this part of the world.' },
    { id: 'firstBase', text: 'It\'ll be our first in a series of forward operating bases, Santa.', extra: 1.5 },
    { id: 'goodJob', text: 'Good Job Santa! Bah Humbug energy is leaving the region. All of it.' },
    { id: 'home', resupply: 'Resupply got here before you did. ', text: 'Now come home, Santa. Christmas morning is waiting.' },
  ],
};

export const SETTINGS_DEFAULTS = { volume: 70, sensitivity: 1.0, invertY: false };
