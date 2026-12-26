import { REINDEER, TITLE, flagSvg, FLIGHT } from './config.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICE_WHEEL_MAX = Math.PI * 5 / 6; // 150 degrees of wheel turn each way
const ICE_BRAKE_TRAVEL = 46; // pixels the lever knob moves when pulled

function rowHtml(action, label, cue = '›', extra = '') {
  return `<button type="button" class="row" data-action="${esc(action)}" ${extra}><span>${esc(label)}</span><span class="row-cue" aria-hidden="true">${cue}</span></button>`;
}

function starSvg(filled) {
  return `<svg class="star ${filled ? 'star-earned' : 'star-missed'}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.4l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.3l-5.9 3.1 1.2-6.5L2.5 9.3l6.6-.9z" ${filled ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"'}/></svg>`;
}

const CONTROL_LINES = [
  'Mouse: yaw and pitch. W and S: throttle. A and D: roll.',
  'Left click: blaster. Space: rocket. Ctrl: flare dust. V: view. H: Rudolph\'s light.',
];

export class UI {
  constructor({ uiRoot, hud, fade, tooltip, callbacks }) {
    this.uiRoot = uiRoot;
    this.hud = hud;
    this.fadeEl = fade;
    this.tooltip = tooltip;
    this.cb = callbacks || {};
    this.currentScreen = null;
    this.citiesData = null;
    this.settings = { volume: 70, sensitivity: 1.0, invertY: false };
    this.radio = null;
    this.cineRadio = null;
    this.cineCountEl = document.getElementById('cine-count');
    this.cineRadioEl = document.getElementById('cine-radio');
    this.hudCache = {};
    this._hitTimer = 0;
    this._radioToken = 0;
    this.buildHUD();
    this.bindEvents();
  }

  // -------------------------------------------------------------------------
  // Fader
  // -------------------------------------------------------------------------

  fadeTo(target, ms = 260) {
    return new Promise((resolve) => {
      const el = this.fadeEl;
      el.style.transitionDuration = `${ms}ms`;
      el.classList.toggle('visible', target > 0.5);
      setTimeout(resolve, ms + 20);
    });
  }

  // -------------------------------------------------------------------------
  // Menus and overlays
  // -------------------------------------------------------------------------

  setScreen(name, html, focus = true) {
    this.currentScreen = name;
    this.uiRoot.innerHTML = html;
    this.uiRoot.classList.remove('hidden');
    this.hideTooltip();
    if (focus) {
      requestAnimationFrame(() => {
        const el = this.uiRoot.querySelector('[data-primary]') || this.uiRoot.querySelector('button');
        if (el) el.focus({ preventScroll: true });
      });
    }
  }

  hideMenus() {
    this.currentScreen = null;
    this.uiRoot.innerHTML = '';
    this.uiRoot.classList.add('hidden');
    this.hideTooltip();
  }

  showLoading() {
    this.setScreen('loading', `
      <section class="screen screen-loading" aria-label="Loading">
        <div class="loading-box">
          <p class="loading-label">Loading</p>
          <div class="loading-track" role="progressbar" aria-label="Loading"><div class="loading-fill"></div></div>
        </div>
      </section>`, false);
  }

  showTitle(data) {
    const primary = data.primary;
    const citiesRow = data.showCities ? rowHtml('open-cities', 'Cities', '›') : '';
    this.setScreen('title', `
      <section class="screen screen-title" role="dialog" aria-modal="true" aria-labelledby="title-heading">
        <div class="panel panel-title">
          <h1 id="title-heading" class="game-title">${esc(TITLE)}</h1>
          <div class="menu-group">
            <button type="button" class="btn-primary" data-primary data-action="${esc(primary.action)}" ${primary.city ? `data-city="${esc(primary.city)}"` : ''}>${esc(primary.label)}</button>
            ${citiesRow}
            ${rowHtml('open-settings', 'Settings', '›')}
            ${rowHtml('clear-data', 'Clear data', '›')}
          </div>
        </div>
      </section>`);
  }

  showCities(data) {
    this.citiesData = { cities: data.cities.map((c) => ({ ...c })), selected: data.selected };
    const html = this.citiesHtml();
    this.setScreen('cities', html);
  }

  citiesHtml() {
    const data = this.citiesData;
    const selected = data.cities.find((c) => c.id === data.selected) || data.cities[0];
    const rows = data.cities.map((c) => {
      const sel = c.id === data.selected;
      return `<button type="button" class="row city-row ${sel ? 'selected' : ''}" role="option" aria-selected="${sel}" data-action="select-city" data-city="${esc(c.id)}">
        <span class="city-row-main">${flagSvg(c.flag, 'flag flag-small')}<span>${esc(c.name)}</span></span>
        <span class="row-cue ${sel ? 'row-cue-text' : ''}" aria-hidden="true">${sel ? 'Selected' : '›'}</span>
      </button>`;
    }).join('');
    const bestLine = selected.bestStars
      ? `<p class="meta" id="city-anchor-best">${selected.bestStars} of 3 stars · ${esc(Number(selected.bestScore).toLocaleString('en-US'))}</p>`
      : '';
    return `
      <section class="screen screen-cities" role="dialog" aria-modal="true" aria-labelledby="cities-heading">
        <div class="panel panel-cities">
          <h2 id="cities-heading" class="sr-only">Cities</h2>
          <div class="cities-layout">
            <div class="city-anchor" id="city-anchor">
              ${flagSvg(selected.flag, 'flag flag-large')}
              <h3 class="city-anchor-name" id="city-anchor-name">${esc(selected.name)}</h3>
              <div id="city-anchor-best-wrap">${bestLine}</div>
            </div>
            <div class="city-list" role="listbox" aria-label="Cities">${rows}</div>
          </div>
          <div class="menu-group">
            <button type="button" class="btn-primary" data-primary data-action="fly-selected" data-city="${esc(selected.id)}">Fly to ${esc(selected.name)}</button>
            ${rowHtml('back', 'Back', '›')}
          </div>
        </div>
      </section>`;
  }

  selectCity(id) {
    if (!this.citiesData) return;
    const city = this.citiesData.cities.find((c) => c.id === id);
    if (!city) return;
    this.citiesData.selected = id;
    this.uiRoot.querySelectorAll('.city-row').forEach((row) => {
      const sel = row.dataset.city === id;
      row.classList.toggle('selected', sel);
      row.setAttribute('aria-selected', String(sel));
      const cue = row.querySelector('.row-cue');
      if (cue) {
        cue.textContent = sel ? 'Selected' : '›';
        cue.classList.toggle('row-cue-text', sel);
      }
    });
    const anchor = this.uiRoot.querySelector('#city-anchor');
    if (anchor) {
      anchor.innerHTML = `${flagSvg(city.flag, 'flag flag-large')}<h3 class="city-anchor-name" id="city-anchor-name">${esc(city.name)}</h3><div id="city-anchor-best-wrap">${city.bestStars ? `<p class="meta" id="city-anchor-best">${city.bestStars} of 3 stars · ${esc(Number(city.bestScore).toLocaleString('en-US'))}</p>` : ''}</div>`;
    }
    const primary = this.uiRoot.querySelector('[data-primary]');
    if (primary) {
      primary.textContent = `Fly to ${city.name}`;
      primary.dataset.city = city.id;
    }
    if (this.cb.onHover) this.cb.onHover();
  }

  showBrief(data) {
    const c = data.city;
    const controls = CONTROL_LINES.map((line) => `<p>${esc(line)}</p>`).join('');
    this.setScreen('brief', `
      <section class="screen screen-brief" role="dialog" aria-modal="true" aria-labelledby="brief-heading">
        <div class="panel panel-brief">
          <div class="brief-anchor">${flagSvg(c.flag, 'flag flag-large')}</div>
          <h2 id="brief-heading">${esc(c.name)}</h2>
          <p class="brief-objective">${esc(c.objective)}</p>
          <div class="control-hint">${controls}</div>
          <div class="menu-group">
            <button type="button" class="btn-primary" data-primary data-action="fly-city" data-city="${esc(c.id)}">Fly to ${esc(c.name)}</button>
            ${rowHtml('back', 'Back', '›')}
          </div>
        </div>
      </section>`);
  }

  showPause(data) {
    this.setScreen('pause', `
      <section class="screen screen-pause scrim" role="dialog" aria-modal="true" aria-labelledby="pause-heading">
        <div class="panel panel-compact">
          <h2 id="pause-heading">Paused</h2>
          <div class="menu-group">
            <button type="button" class="btn-primary" data-primary data-action="resume">Resume</button>
            ${rowHtml('restart-city', `Restart ${data.city.name}`, '›', `data-city="${esc(data.city.id)}"`)}
            ${rowHtml('quit-title', 'Quit to title', '›')}
          </div>
          <p class="hint">Click Resume to steer again.</p>
        </div>
      </section>`);
  }

  showSettings(data) {
    this.settings = { ...data.settings };
    const s = this.settings;
    this.setScreen('settings', `
      <section class="screen screen-settings scrim" role="dialog" aria-modal="true" aria-labelledby="settings-heading">
        <div class="panel panel-settings">
          <h2 id="settings-heading">Settings</h2>
          <div class="settings-group">
            <div class="setting-row" data-tooltip="Music, effects, and radio.">
              <label for="set-volume">Sound</label>
              <div class="setting-control">
                <input id="set-volume" type="range" min="0" max="100" step="1" value="${s.volume}" data-setting="volume" aria-describedby="tip-volume" />
                <output id="out-volume" for="set-volume">${s.volume}</output>
              </div>
            </div>
            <div class="setting-row" data-tooltip="How far the mouse turns the sleigh.">
              <label for="set-sensitivity">Mouse sensitivity</label>
              <div class="setting-control">
                <input id="set-sensitivity" type="range" min="0.4" max="2" step="0.05" value="${Number(s.sensitivity).toFixed(2)}" data-setting="sensitivity" />
                <output id="out-sensitivity" for="set-sensitivity">${Number(s.sensitivity).toFixed(2)}×</output>
              </div>
            </div>
            <div class="setting-row" data-tooltip="Flips mouse pitch.">
              <span id="set-invert-label">Invert Y</span>
              <div class="setting-control">
                <button type="button" id="set-invert" class="toggle" role="switch" aria-checked="${s.invertY ? 'true' : 'false'}" aria-labelledby="set-invert-label" data-action="toggle-setting" data-setting="invertY"><span>${s.invertY ? 'On' : 'Off'}</span></button>
              </div>
            </div>
          </div>
          <div class="menu-group">
            <button type="button" class="btn-primary" data-primary data-action="close-settings">Done</button>
          </div>
        </div>
      </section>`);
  }

  showResult(data) {
    const stars = [0, 1, 2].map((i) => starSvg(i < data.stars)).join('');
    const bestLine = data.bestLine ? `<p class="meta">${esc(data.bestLine)}</p>` : '';
    const campaignLine = data.campaignComplete ? '<p class="campaign-done">Campaign complete.</p>' : '';
    const quiet = data.quiet ? rowHtml(data.quiet.action, data.quiet.label, '›', data.quiet.city ? `data-city="${esc(data.quiet.city)}"` : '') : '';
    this.setScreen('result', `
      <section class="screen screen-result scrim" role="dialog" aria-modal="true" aria-labelledby="result-heading">
        <div class="panel result-panel">
          <h2 id="result-heading">${esc(data.city.name)} complete</h2>
          <div class="stars" role="img" aria-label="${data.stars} of 3 stars">${stars}</div>
          <div class="score-line" data-tooltip="${esc(data.breakdown)}" tabindex="0" aria-label="Score ${esc(data.breakdown)}">Score ${esc(Number(data.score).toLocaleString('en-US'))}</div>
          ${bestLine}
          ${campaignLine}
          <div class="menu-group">
            <button type="button" class="btn-primary" data-primary data-action="${esc(data.primary.action)}" ${data.primary.city ? `data-city="${esc(data.primary.city)}"` : ''}>${esc(data.primary.label)}</button>
            ${quiet}
          </div>
        </div>
      </section>`);
  }

  showFail(data) {
    this.setScreen('fail', `
      <section class="screen screen-fail scrim" role="dialog" aria-modal="true" aria-labelledby="fail-heading">
        <div class="panel panel-compact">
          <h2 id="fail-heading">Sleigh down</h2>
          <p class="reason">${esc(data.reason)}</p>
          <div class="menu-group">
            <button type="button" class="btn-primary" data-primary data-action="retry-city" data-city="${esc(data.city.id)}">Retry ${esc(data.city.name)}</button>
            ${rowHtml('quit-title', 'Quit to title', '›')}
          </div>
        </div>
      </section>`);
  }

  showCineRadio(text, voiceDuration = 0, hold = 2.6) {
    const line = this.cineRadioEl;
    if (!line) return;
    this.cineRadio = null;
    line.textContent = '';
    line.classList.remove('hidden');
    const rate = Math.max(22, text.length / Math.max(0.45, voiceDuration || text.length / 34));
    this.cineRadio = { text, t: 0, shown: 0, rate, hold, phase: 'typing', holdT: 0, fadeT: 0 };
    requestAnimationFrame(() => line.classList.add('visible'));
  }

  clearCineRadio() {
    const line = this.cineRadioEl;
    this.cineRadio = null;
    if (!line) return;
    line.classList.remove('visible');
    line.classList.add('hidden');
    line.textContent = '';
  }

  setCineCount(text) {
    const el = this.cineCountEl;
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('visible', !!text);
  }

  clearCine() {
    this.clearCineRadio();
    this.setCineCount('');
  }

  tickCineRadio(dt) {
    const r = this.cineRadio;
    const line = this.cineRadioEl;
    if (!r || !line) return;
    r.t += dt;
    if (r.phase === 'typing') {
      const chars = Math.min(r.text.length, Math.floor(r.t * r.rate));
      if (chars !== r.shown) {
        r.shown = chars;
        line.textContent = r.text.slice(0, chars);
      }
      if (chars >= r.text.length) {
        r.phase = 'hold';
        r.holdT = 0;
        line.textContent = r.text;
      }
    } else if (r.phase === 'hold') {
      r.holdT += dt;
      if (r.holdT >= r.hold) {
        r.phase = 'fade';
        r.fadeT = 0;
        line.classList.remove('visible');
      }
    } else if (r.phase === 'fade') {
      r.fadeT += dt;
      if (r.fadeT >= 0.38) {
        line.classList.add('hidden');
        line.textContent = '';
        this.cineRadio = null;
      }
    }
  }

  // -------------------------------------------------------------------------
  // HUD construction and updates
  // -------------------------------------------------------------------------

  buildHUD() {
    this.iceHud = document.getElementById('ice-hud');
    if (this.iceHud) {
      this.iceHud.innerHTML = `
        <div class="ice-top">
          <div class="ice-goal"><span>North Pole</span></div>
          <div class="ice-track">
            <div class="ice-track-fill" id="ice-progress-fill"></div>
            <div class="ice-track-marker" id="ice-progress-marker"></div>
          </div>
        </div>
        <div id="ice-warning" class="ice-warning hidden">Ice breaking behind</div>
        <div class="ice-bottom">
          <span class="ice-hint">A and D: steer. Space: handbrake.</span>
          <span class="ice-speed"><span id="ice-speed-value">0</span> m/s</span>
        </div>
        <div id="ice-touch" aria-hidden="true">
          <div id="ice-wheel">
            <svg viewBox="-60 -60 120 120" aria-hidden="true">
              <circle cx="0" cy="0" r="50" fill="none" stroke="rgba(10,10,16,0.55)" stroke-width="16"/>
              <circle cx="0" cy="0" r="50" fill="none" stroke="#f5f1e8" stroke-width="10"/>
              <path d="M -46 0 L -12 0 M 12 0 L 46 0 M 0 12 L 0 46" fill="none" stroke="#f5f1e8" stroke-width="8" stroke-linecap="round"/>
              <circle cx="0" cy="0" r="14" fill="#262833" stroke="#f5f1e8" stroke-width="5"/>
              <rect x="-7" y="-58" width="14" height="10" rx="5" fill="#ffd166"/>
            </svg>
          </div>
          <div id="ice-brake">
            <div id="ice-brake-slot">
              <div id="ice-brake-knob"></div>
            </div>
            <span class="ice-brake-label">Handbrake</span>
          </div>
        </div>`;
      this.iceEl = {
        root: this.iceHud,
        fill: this.iceHud.querySelector('#ice-progress-fill'),
        marker: this.iceHud.querySelector('#ice-progress-marker'),
        warning: this.iceHud.querySelector('#ice-warning'),
        speed: this.iceHud.querySelector('#ice-speed-value'),
        wheel: this.iceHud.querySelector('#ice-wheel'),
        brake: this.iceHud.querySelector('#ice-brake'),
        brakeKnob: this.iceHud.querySelector('#ice-brake-knob'),
      };
      this._iceTouch = { wheelId: null, wheelLast: 0, wheelAngle: 0, brakeId: null, brakeStartY: 0, brakePull: 0, brakeOn: false };
    }
    const rows = REINDEER.map((r) => `
      <div class="reindeer-row" data-id="${r.id}">
        <span class="reindeer-name">${esc(r.name)}</span>
        <span class="reindeer-state">
          <span class="bar"><span class="bar-fill"></span></span>
          <span class="lost-label">Lost</span>
        </span>
      </div>`).join('');
    this.hud.innerHTML = `
      <div class="hud-group hud-objectives" aria-label="City objectives">
        <div class="hud-city"><span id="hud-flag"></span><span id="hud-city-name"></span></div>
        <div class="hud-counts">
          <div class="hud-count"><span>Presents</span><span id="hud-presents">0/0</span></div>
          <div class="hud-count"><span>Threats</span><span id="hud-threats">0/0</span></div>
        </div>
        <div id="hud-turnback" class="hud-warning" hidden>Turn back</div>
      </div>
      <div id="reticle" aria-hidden="true">
        <svg viewBox="-60 -60 120 120">
          <g fill="none" stroke="rgba(0,0,0,0.55)" stroke-width="4.2" stroke-linecap="round">
            <line x1="-17" y1="0" x2="-6" y2="0"/><line x1="6" y1="0" x2="17" y2="0"/>
            <line x1="0" y1="-17" x2="0" y2="-6"/><line x1="0" y1="6" x2="0" y2="17"/>
          </g>
          <g fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round">
            <line x1="-17" y1="0" x2="-6" y2="0"/><line x1="6" y1="0" x2="17" y2="0"/>
            <line x1="0" y1="-17" x2="0" y2="-6"/><line x1="0" y1="6" x2="0" y2="17"/>
          </g>
          <circle cx="0" cy="0" r="1.5" fill="#ffffff" stroke="rgba(0,0,0,0.55)" stroke-width="1.5"/>
          <circle id="heat-ring" cx="0" cy="0" r="27" fill="none" stroke="#ffffff" stroke-width="2.4" pathLength="100" stroke-dasharray="0 100" transform="rotate(-90)" opacity="0"/>
          <path id="missile-arc" d="M -23 -34 A 42 42 0 0 1 23 -34" fill="none" stroke="#ff5a4f" stroke-width="3.6" stroke-linecap="round" opacity="0"/>
          <g id="hit-marker" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" opacity="0">
            <line x1="-15" y1="-15" x2="-7" y2="-7"/><line x1="15" y1="-15" x2="7" y2="-7"/>
            <line x1="-15" y1="15" x2="-7" y2="7"/><line x1="15" y1="15" x2="7" y2="7"/>
          </g>
        </svg>
      </div>
      <div id="lock-marker" class="hidden" aria-hidden="true">
        <svg viewBox="-48 -48 96 96">
          <circle cx="0" cy="0" r="36" fill="none" stroke="#ffffff" stroke-width="2" pathLength="100" stroke-dasharray="0 100" opacity="0.35" transform="rotate(-90)" id="lock-progress"/>
          <path id="lock-brackets" d="" fill="none" stroke="#ffc857" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </div>
      <div id="lead-pip" class="hidden" aria-hidden="true"></div>
      <div id="radio-line" class="hidden" role="status" aria-live="polite"></div>
      <div class="hud-group hud-reindeer" id="hud-reindeer" aria-label="Reindeer health">${rows}</div>
      <div class="hud-group hud-resources" aria-label="Sleigh resources">
        <div class="resource"><span class="resource-label">Sleigh</span><span class="bar bar-sleigh"><span class="bar-fill" id="hud-sleigh-fill"></span></span></div>
        <div class="resource-count"><span>Flare dust</span><span id="hud-dust">2</span></div>
        <div class="resource-count"><span>Rockets</span><span id="hud-rockets">4</span></div>
      </div>
      <div id="touch-controls" aria-hidden="true">
        <div id="touch-stick"><div id="touch-knob"></div></div>
        <div id="touch-buttons">
          <button type="button" class="touch-btn" data-touch-action="fire">Fire</button>
          <button type="button" class="touch-btn" data-touch-action="rocket">Rocket</button>
          <button type="button" class="touch-btn" data-touch-action="dust">Flare dust</button>
          <button type="button" class="touch-btn" data-touch-action="view">View</button>
          <button type="button" class="touch-btn touch-btn-pause" data-touch-action="pause">Pause</button>
        </div>
        <div id="touch-throttle" aria-hidden="true">
          <div id="touch-throttle-ticks"></div>
          <div id="touch-throttle-track">
            <div id="touch-throttle-fill"></div>
            <div id="touch-throttle-knob"></div>
          </div>
          <div id="touch-throttle-value">0.00</div>
        </div>
      </div>`;

    const q = (sel) => this.hud.querySelector(sel);
    this.el = {
      flag: q('#hud-flag'), cityName: q('#hud-city-name'), presents: q('#hud-presents'), threats: q('#hud-threats'),
      turnBack: q('#hud-turnback'), reticle: q('#reticle'), heatRing: q('#heat-ring'), missileArc: q('#missile-arc'), hitMarker: q('#hit-marker'),
      lockMarker: q('#lock-marker'), lockBrackets: q('#lock-brackets'), lockProgress: q('#lock-progress'), leadPip: q('#lead-pip'),
      radioLine: q('#radio-line'), reindeer: q('#hud-reindeer'), sleighFill: q('#hud-sleigh-fill'), dust: q('#hud-dust'), rockets: q('#hud-rockets'),
      touchStick: q('#touch-stick'), touchKnob: q('#touch-knob'), touchButtons: q('#touch-buttons'),
      touchThrottle: q('#touch-throttle'), touchThrottleTicks: q('#touch-throttle-ticks'), touchThrottleTrack: q('#touch-throttle-track'),
      touchThrottleFill: q('#touch-throttle-fill'), touchThrottleKnob: q('#touch-throttle-knob'), touchThrottleValue: q('#touch-throttle-value'),
    };
    // 100 throttle ticks: 0.00 at the bottom, 1.00 at the top, major ticks every 0.10.
    if (this.el.touchThrottleTicks) {
      const frag = document.createDocumentFragment();
      for (let i = 0; i < 100; i++) {
        const tick = document.createElement('span');
        tick.className = i % 10 === 0 ? 'touch-tick touch-tick-major' : 'touch-tick';
        frag.appendChild(tick);
      }
      this.el.touchThrottleTicks.appendChild(frag);
    }
    this.reindeerEls = {};
    REINDEER.forEach((r) => {
      const row = this.el.reindeer.querySelector(`[data-id="${r.id}"]`);
      this.reindeerEls[r.id] = { row, fill: row.querySelector('.bar-fill'), lost: false, lastPct: -1, lastClass: '' };
    });
  }

  showHUD(show) {
    this.hud.classList.toggle('hidden', !show);
    this.hud.setAttribute('aria-hidden', show ? 'false' : 'true');
    if (!show) {
      this.clearRadio();
      this.updateLock(null);
      this.setLeadPip(null);
      this.setMissileArc(null);
      this.setTurnBack(false);
      this._hitTimer = 0;
      this.el.hitMarker.setAttribute('opacity', '0');
    }
  }

  setTouchMode(on) {
    document.body.classList.toggle('touch', !!on);
  }

  showIceHud(show) {
    if (!this.iceEl) return;
    this.resetIceTouch();
    this.iceEl.root.classList.toggle('hidden', !show);
    this.iceEl.root.setAttribute('aria-hidden', show ? 'false' : 'true');
    if (!show) {
      this.iceEl.warning.classList.add('hidden');
      this.iceEl.root.classList.remove('danger');
    }
  }

  // Touch steering wheel and pull lever for the train run.
  resetIceTouch() {
    const t = this._iceTouch;
    const el = this.iceEl;
    if (t) {
      t.wheelId = null;
      t.wheelLast = 0;
      t.wheelAngle = 0;
      t.brakeId = null;
      t.brakeStartY = 0;
      t.brakePull = 0;
      t.brakeOn = false;
    }
    if (el) {
      if (el.wheel) {
        el.wheel.style.transform = 'rotate(0deg)';
        el.wheel.classList.remove('dragging');
      }
      if (el.brake) el.brake.classList.remove('dragging', 'engaged');
      if (el.brakeKnob) el.brakeKnob.style.transform = 'translate(-50%, 0px)';
    }
    if (this.cb.onIceSteer) this.cb.onIceSteer(0);
    if (this.cb.onIceHandbrake) this.cb.onIceHandbrake(false);
  }

  applyIceSteer() {
    const t = this._iceTouch;
    if (!t) return;
    if (this.iceEl && this.iceEl.wheel) {
      this.iceEl.wheel.style.transform = `rotate(${(t.wheelAngle * 180 / Math.PI).toFixed(2)}deg)`;
    }
    if (this.cb.onIceSteer) this.cb.onIceSteer(t.wheelAngle / ICE_WHEEL_MAX);
  }

  updateIceHud({ progress = 0, speed = 0, danger = false } = {}) {
    if (!this.iceEl) return;
    const p = Math.max(0, Math.min(1, progress));
    const pct = `${(p * 100).toFixed(1)}%`;
    if (this.hudCache.icePct !== pct) {
      this.hudCache.icePct = pct;
      this.iceEl.fill.style.width = pct;
      this.iceEl.marker.style.left = pct;
    }
    const sp = String(Math.round(speed));
    if (this.hudCache.iceSpeed !== sp) {
      this.hudCache.iceSpeed = sp;
      this.iceEl.speed.textContent = sp;
    }
    if (this.hudCache.iceDanger !== danger) {
      this.hudCache.iceDanger = danger;
      this.iceEl.warning.classList.toggle('hidden', !danger);
      this.iceEl.root.classList.toggle('danger', !!danger);
    }
  }

  setTouchThrottle(value) {
    if (this._setTouchThrottle) this._setTouchThrottle(value, false);
  }

  setHudBanner(city) {
    this.el.flag.innerHTML = flagSvg(city.flag, 'flag flag-hud');
    this.el.cityName.textContent = city.name;
  }

  setHudCity(city) {
    this.setHudBanner(city);
    // A new city starts with a clean HUD cache so every value is written again.
    this.hudCache = {};
    this._hitTimer = 0;
    this.clearRadio();
    this.updateLock(null);
    this.setLeadPip(null);
    this.setMissileArc(null);
    this.el.turnBack.hidden = true;
    this.el.hitMarker.setAttribute('opacity', '0');
    this.el.heatRing.setAttribute('opacity', '0');
    for (const r of REINDEER) {
      const el = this.reindeerEls[r.id];
      el.lost = false;
      el.lastPct = -1;
      el.lastClass = '';
      el.row.classList.remove('lost');
      el.fill.classList.remove('warn', 'bad');
      el.fill.classList.add('good');
      el.fill.style.width = '100%';
    }
  }

  setObjectives(presents, presentsTotal, threats, threatsTotal) {
    const p = `${presents}/${presentsTotal}`;
    const t = `${threats}/${threatsTotal}`;
    if (this.hudCache.presents !== p) { this.el.presents.textContent = p; this.hudCache.presents = p; }
    if (this.hudCache.threats !== t) { this.el.threats.textContent = t; this.hudCache.threats = t; }
  }

  updateReindeer(team) {
    for (const r of REINDEER) {
      const state = team[r.id];
      if (!state) continue;
      const el = this.reindeerEls[r.id];
      const lost = !state.alive || state.hp <= 0;
      if (el.lost !== lost) {
        el.lost = lost;
        el.row.classList.toggle('lost', lost);
      }
      if (lost) continue;
      const pct = Math.max(0, Math.min(100, Math.round((state.hp / state.maxHp) * 100)));
      if (pct !== el.lastPct) {
        el.lastPct = pct;
        el.fill.style.width = `${pct}%`;
        const cls = pct > 50 ? 'good' : pct >= 25 ? 'warn' : 'bad';
        if (cls !== el.lastClass) {
          el.lastClass = cls;
          el.fill.classList.remove('good', 'warn', 'bad');
          el.fill.classList.add(cls);
        }
      }
    }
  }

  setSleighHealth(health) {
    const pct = Math.max(0, Math.min(100, Math.round(health)));
    if (this.hudCache.sleigh === pct) return;
    this.hudCache.sleigh = pct;
    this.el.sleighFill.style.width = `${pct}%`;
    this.el.sleighFill.classList.remove('good', 'warn', 'bad');
    this.el.sleighFill.classList.add(pct > 50 ? 'good' : pct >= 25 ? 'warn' : 'bad');
  }

  setResources(dust, rockets) {
    if (this.hudCache.dust !== dust) { this.el.dust.textContent = String(dust); this.hudCache.dust = dust; }
    if (this.hudCache.rockets !== rockets) { this.el.rockets.textContent = String(rockets); this.hudCache.rockets = rockets; }
  }

  updateHeat(heat, overheated) {
    const rounded = Math.round(heat);
    if (this.hudCache.heat === rounded && this.hudCache.overheated === overheated) return;
    this.hudCache.heat = rounded;
    this.hudCache.overheated = overheated;
    const ring = this.el.heatRing;
    if (rounded <= 1) {
      ring.setAttribute('opacity', '0');
      return;
    }
    ring.setAttribute('opacity', '0.95');
    ring.setAttribute('stroke-dasharray', `${Math.min(100, rounded)} 100`);
    ring.setAttribute('stroke', overheated ? '#ff5a4f' : rounded >= 75 ? '#ffc857' : '#ffffff');
  }

  flashHit(strong = false) {
    this.el.hitMarker.setAttribute('opacity', '1');
    this.el.hitMarker.setAttribute('stroke-width', strong ? '3.2' : '2.2');
    this._hitTimer = 0.095;
  }

  updateLock(info) {
    const m = this.el.lockMarker;
    if (!info) {
      if (!m.classList.contains('hidden')) m.classList.add('hidden');
      return;
    }
    m.classList.remove('hidden');
    m.style.left = `${info.x}px`;
    m.style.top = `${info.y}px`;
    const p = Math.max(0, Math.min(1, info.progress));
    const gap = 13 - p * 4.5;
    const arm = 9;
    const d = `M ${-gap} ${-gap - arm} L ${-gap} ${-gap} L ${-gap - arm} ${-gap} ` +
      `M ${gap} ${-gap - arm} L ${gap} ${-gap} L ${gap + arm} ${-gap} ` +
      `M ${-gap} ${gap + arm} L ${-gap} ${gap} L ${-gap - arm} ${gap} ` +
      `M ${gap} ${gap + arm} L ${gap} ${gap} L ${gap + arm} ${gap}`;
    this.el.lockBrackets.setAttribute('d', d);
    this.el.lockBrackets.setAttribute('stroke', info.locked ? '#ffffff' : '#ffc857');
    this.el.lockProgress.setAttribute('stroke-dasharray', `${info.locked ? 100 : p * 100} 100`);
    this.el.lockProgress.setAttribute('opacity', info.locked ? '0.9' : '0.55');
  }

  setLeadPip(point) {
    const pip = this.el.leadPip;
    if (!point) {
      if (!pip.classList.contains('hidden')) pip.classList.add('hidden');
      return;
    }
    pip.classList.remove('hidden');
    pip.style.left = `${point.x}px`;
    pip.style.top = `${point.y}px`;
  }

  setMissileArc(angleDeg, color = '#ff5a4f', opacity = 1) {
    const arc = this.el.missileArc;
    if (angleDeg === null || angleDeg === undefined) {
      arc.setAttribute('opacity', '0');
      return;
    }
    const a = Math.max(0, Math.min(1, opacity));
    if (this.hudCache.missileArcColor !== color) {
      this.hudCache.missileArcColor = color;
      arc.setAttribute('stroke', color);
    }
    arc.setAttribute('opacity', a.toFixed(3));
    arc.setAttribute('transform', `rotate(${angleDeg.toFixed(1)})`);
  }

  setTurnBack(show) {
    if (this.hudCache.turnBack === show) return;
    this.hudCache.turnBack = show;
    this.el.turnBack.hidden = !show;
  }

  showRadio(text, voiceDuration = 0) {
    if (!text) return;
    const line = this.el.radioLine;
    line.classList.remove('hidden');
    line.textContent = '';
    const rate = Math.max(22, text.length / Math.max(0.45, voiceDuration || text.length / 34));
    this.radio = { text, t: 0, shown: 0, rate, voiceDuration, hold: 3.5, phase: 'typing', holdT: 0, fadeT: 0 };
    requestAnimationFrame(() => line.classList.add('visible'));
  }

  clearRadio() {
    const line = this.el.radioLine;
    this.radio = null;
    if (!line) return;
    line.classList.remove('visible');
    line.classList.add('hidden');
    line.textContent = '';
  }

  tick(dt) {
    if (this._hitTimer > 0) {
      this._hitTimer -= dt;
      if (this._hitTimer <= 0) {
        this._hitTimer = 0;
        this.el.hitMarker.setAttribute('opacity', '0');
      }
    }
    this.tickCineRadio(dt);
    const r = this.radio;
    if (!r) return;
    r.t += dt;
    const line = this.el.radioLine;
    if (r.phase === 'typing') {
      const chars = Math.min(r.text.length, Math.floor(r.t * r.rate));
      if (chars !== r.shown) {
        r.shown = chars;
        line.textContent = r.text.slice(0, chars);
      }
      if (chars >= r.text.length) {
        r.phase = 'hold';
        r.holdT = 0;
        line.textContent = r.text;
      }
    } else if (r.phase === 'hold') {
      r.holdT += dt;
      if (r.holdT >= r.hold) {
        r.phase = 'fade';
        r.fadeT = 0;
        line.classList.remove('visible');
      }
    } else if (r.phase === 'fade') {
      r.fadeT += dt;
      if (r.fadeT >= 0.38) {
        line.classList.add('hidden');
        line.textContent = '';
        this.radio = null;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Events, tooltips, focus, touch
  // -------------------------------------------------------------------------

  bindEvents() {
    const ui = this.uiRoot;

    ui.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn || !ui.contains(btn) || btn.disabled) return;
      const action = btn.dataset.action;
      if (action === 'select-city') {
        if (this.cb.onHover) this.cb.onHover();
        this.selectCity(btn.dataset.city);
        return;
      }
      if (action === 'toggle-setting') {
        if (this.cb.onClick) this.cb.onClick();
        const key = btn.dataset.setting;
        const next = btn.getAttribute('aria-checked') !== 'true';
        btn.setAttribute('aria-checked', String(next));
        const span = btn.querySelector('span');
        if (span) span.textContent = next ? 'On' : 'Off';
        this.settings[key] = next;
        if (this.cb.onSettingChange) this.cb.onSettingChange(key, next);
        return;
      }
      if (this.cb.onClick) this.cb.onClick();
      if (this.cb.onAction) this.cb.onAction(action, { ...btn.dataset });
    });

    ui.addEventListener('input', (e) => {
      const input = e.target.closest('input[data-setting]');
      if (!input) return;
      const key = input.dataset.setting;
      let value = parseFloat(input.value);
      if (key === 'volume') value = Math.round(value);
      this.settings[key] = value;
      const out = input.parentElement ? input.parentElement.querySelector('output') : null;
      if (out) out.textContent = key === 'sensitivity' ? `${value.toFixed(2)}×` : String(value);
      if (this.cb.onSettingChange) this.cb.onSettingChange(key, value);
    });

    // Hover sound for interactive menu controls only
    ui.addEventListener('pointerover', (e) => {
      const btn = e.target.closest('button.row, button.btn-primary, button.toggle, button.city-row');
      if (btn && !btn.contains(e.relatedTarget) && this.cb.onHover) this.cb.onHover();
    });

    // Tooltips (hover and keyboard focus)
    ui.addEventListener('pointerover', (e) => {
      const el = e.target.closest('[data-tooltip]');
      if (el && !el.contains(e.relatedTarget)) this.showTooltipFor(el);
    });
    ui.addEventListener('pointerout', (e) => {
      const el = e.target.closest('[data-tooltip]');
      if (el && !el.contains(e.relatedTarget)) this.hideTooltip();
    });
    ui.addEventListener('focusin', (e) => {
      const el = e.target.closest('[data-tooltip]');
      if (el) this.showTooltipFor(el);
    });
    ui.addEventListener('focusout', (e) => {
      this.hideTooltip();
    });
    window.addEventListener('scroll', () => this.hideTooltip(), true);
    window.addEventListener('resize', () => this.hideTooltip());

    document.addEventListener('keydown', (e) => {
      if (!this.currentScreen) return;
      if (e.key === 'Escape') {
        if (this.cb.onEscape) {
          const handled = this.cb.onEscape(this.currentScreen);
          if (handled) e.preventDefault();
        }
        return;
      }
      if (e.key === 'Tab') {
        const items = [...ui.querySelectorAll('button:not([disabled]), input:not([disabled]), [tabindex="0"]')]
          .filter((n) => n.offsetParent !== null);
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });

    // Touch controls (best effort, hidden on desktop)
    const stick = this.el.touchStick;
    const knob = this.el.touchKnob;
    let stickId = null;
    const updateStick = (e) => {
      const r = stick.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      let dx = (e.clientX - cx) / (r.width / 2);
      let dy = (e.clientY - cy) / (r.height / 2);
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      const lim = r.width / 2 - 24;
      knob.style.transform = `translate(calc(-50% + ${dx * lim}px), calc(-50% + ${dy * lim}px))`;
      if (this.cb.onTouchStick) this.cb.onTouchStick(dx, dy);
    };
    stick.addEventListener('pointerdown', (e) => {
      stickId = e.pointerId;
      try { stick.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      updateStick(e);
      e.preventDefault();
    });
    stick.addEventListener('pointermove', (e) => {
      if (e.pointerId === stickId) updateStick(e);
    });
    const endStick = (e) => {
      if (e.pointerId !== stickId) return;
      stickId = null;
      knob.style.transform = 'translate(-50%, -50%)';
      if (this.cb.onTouchStick) this.cb.onTouchStick(0, 0);
    };
    stick.addEventListener('pointerup', endStick);
    stick.addEventListener('pointercancel', endStick);

    this.el.touchButtons.addEventListener('pointerdown', (e) => {
      const btn = e.target.closest('[data-touch-action]');
      if (!btn) return;
      e.preventDefault();
      const action = btn.dataset.touchAction;
      if (action === 'fire') {
        try { btn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      }
      if (this.cb.onTouchAction) this.cb.onTouchAction(action, 'down');
    });
    const endFire = (e) => {
      const btn = e.target.closest('[data-touch-action]');
      if (btn && btn.dataset.touchAction === 'fire' && this.cb.onTouchAction) this.cb.onTouchAction('fire', 'up');
    };
    this.el.touchButtons.addEventListener('pointerup', endFire);
    this.el.touchButtons.addEventListener('pointercancel', endFire);

    // Touch throttle: a vertical slider with 100 steps, 0.00 at the bottom and 1.00 at the top.
    const throttle = this.el.touchThrottle;
    const track = this.el.touchThrottleTrack;
    const setThrottle = (value, notify = true) => {
      const v = Math.round(Math.min(1, Math.max(0, Number(value) || 0)) * 100) / 100;
      this.el.touchThrottleFill.style.height = `${v * 100}%`;
      this.el.touchThrottleKnob.style.bottom = `${v * 100}%`;
      this.el.touchThrottleValue.textContent = v.toFixed(2);
      if (notify && this.cb.onTouchThrottle) this.cb.onTouchThrottle(v);
    };
    this._setTouchThrottle = setThrottle;
    let throttleId = null;
    const updateThrottle = (e) => {
      const r = track.getBoundingClientRect();
      const t = 1 - (e.clientY - r.top) / Math.max(1, r.height);
      setThrottle(Math.round(Math.min(1, Math.max(0, t)) * 100) / 100);
    };
    if (throttle) {
      throttle.addEventListener('pointerdown', (e) => {
        throttleId = e.pointerId;
        try { throttle.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        updateThrottle(e);
        e.preventDefault();
      });
      throttle.addEventListener('pointermove', (e) => {
        if (e.pointerId === throttleId) updateThrottle(e);
      });
      const endThrottle = (e) => {
        if (e.pointerId !== throttleId) return;
        throttleId = null;
      };
      throttle.addEventListener('pointerup', endThrottle);
      throttle.addEventListener('pointercancel', endThrottle);
      setThrottle(0, false);
    }

    // Train steering wheel: turn it around its hub like a real wheel.
    const wheel = this.iceEl && this.iceEl.wheel;
    if (wheel) {
      const angleOf = (e) => {
        const r = wheel.getBoundingClientRect();
        return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
      };
      wheel.addEventListener('pointerdown', (e) => {
        const t = this._iceTouch;
        if (!t) return;
        t.wheelId = e.pointerId;
        t.wheelLast = angleOf(e);
        try { wheel.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        wheel.classList.add('dragging');
        e.preventDefault();
      });
      wheel.addEventListener('pointermove', (e) => {
        const t = this._iceTouch;
        if (!t || e.pointerId !== t.wheelId) return;
        const a = angleOf(e);
        let d = a - t.wheelLast;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        t.wheelLast = a;
        t.wheelAngle = Math.max(-ICE_WHEEL_MAX, Math.min(ICE_WHEEL_MAX, t.wheelAngle + d));
        this.applyIceSteer();
        e.preventDefault();
      });
      const endWheel = (e) => {
        const t = this._iceTouch;
        if (!t || e.pointerId !== t.wheelId) return;
        t.wheelId = null;
        t.wheelAngle = 0;
        wheel.classList.remove('dragging');
        this.applyIceSteer();
      };
      wheel.addEventListener('pointerup', endWheel);
      wheel.addEventListener('pointercancel', endWheel);
    }

    // Train handbrake lever: pull the knob down toward you to hold the brake.
    const brake = this.iceEl && this.iceEl.brake;
    if (brake) {
      const knob = this.iceEl.brakeKnob;
      const setBrake = (pull, dragging) => {
        const t = this._iceTouch;
        if (!t) return;
        t.brakePull = Math.max(0, Math.min(1, pull));
        if (knob) knob.style.transform = `translate(-50%, ${(t.brakePull * ICE_BRAKE_TRAVEL).toFixed(1)}px)`;
        const on = t.brakePull >= 0.5;
        brake.classList.toggle('engaged', on);
        if (dragging !== undefined) brake.classList.toggle('dragging', !!dragging);
        if (on !== t.brakeOn) {
          t.brakeOn = on;
          if (this.cb.onIceHandbrake) this.cb.onIceHandbrake(on);
        }
      };
      brake.addEventListener('pointerdown', (e) => {
        const t = this._iceTouch;
        if (!t) return;
        t.brakeId = e.pointerId;
        t.brakeStartY = e.clientY - t.brakePull * ICE_BRAKE_TRAVEL;
        try { brake.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        brake.classList.add('dragging');
        e.preventDefault();
      });
      brake.addEventListener('pointermove', (e) => {
        const t = this._iceTouch;
        if (!t || e.pointerId !== t.brakeId) return;
        setBrake((e.clientY - t.brakeStartY) / ICE_BRAKE_TRAVEL, true);
        e.preventDefault();
      });
      const endBrake = (e) => {
        const t = this._iceTouch;
        if (!t || e.pointerId !== t.brakeId) return;
        t.brakeId = null;
        setBrake(0, false);
      };
      brake.addEventListener('pointerup', endBrake);
      brake.addEventListener('pointercancel', endBrake);
    }
  }

  showTooltipFor(el) {
    const text = el.getAttribute('data-tooltip');
    if (!text) return;
    const tip = this.tooltip;
    tip.textContent = text;
    tip.hidden = false;
    tip.classList.add('visible');
    const r = el.getBoundingClientRect();
    const tr = tip.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = document.documentElement.clientHeight || window.innerHeight;
    let left = r.left + r.width / 2 - tr.width / 2;
    let top = r.bottom + 8;
    if (el.classList.contains('setting-row') && r.right + 10 + tr.width <= vw - 12) {
      // Setting tooltips sit beside the row so they do not cover the controls or Done.
      left = r.right + 10;
      top = r.top + (r.height - tr.height) / 2;
    } else {
      if (top + tr.height > vh - 12) top = r.top - tr.height - 8;
      const panel = el.closest('.panel');
      const buttons = panel ? [...panel.querySelectorAll('button')] : [];
      const covers = (t) => buttons.some((b) => {
        const br = b.getBoundingClientRect();
        return left < br.right && left + tr.width > br.left && t < br.bottom && t + tr.height > br.top;
      });
      if (covers(top)) {
        const pr = panel ? panel.getBoundingClientRect() : null;
        const besideTop = r.top + (r.height - tr.height) / 2;
        if (pr && pr.right + 12 + tr.width <= vw - 12) {
          left = pr.right + 12;
          top = besideTop;
        } else if (pr && pr.left - 12 - tr.width >= 12) {
          left = pr.left - 12 - tr.width;
          top = besideTop;
        } else if (pr && pr.bottom + 10 + tr.height <= vh - 12) {
          left = pr.left + (pr.width - tr.width) / 2;
          top = pr.bottom + 10;
        } else if (r.top - tr.height - 8 >= 8) {
          top = r.top - tr.height - 8;
        }
      }
    }
    left = Math.max(12, Math.min(vw - tr.width - 12, left));
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(Math.max(8, top))}px`;
    this._tooltipEl = el;
  }

  hideTooltip() {
    if (this.tooltip) {
      this.tooltip.hidden = true;
      this.tooltip.classList.remove('visible');
    }
    this._tooltipEl = null;
  }
}

