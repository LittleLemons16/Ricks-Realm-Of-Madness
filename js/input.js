// =============================================================================
// input.js — Unified 3-in-1 Input Manager
//   • PC: Keyboard + Mouse (pointer-lock mouse look)
//   • Mobile: virtual left thumbstick, touch-drag camera look, action buttons
//   • Physical controllers via the HTML5 Gamepad API (Xbox, PlayStation,
//     GameSir / Backbone and other standard-mapping pads)
// Produces one action state per frame regardless of device, plus menu
// navigation edges for the UI focus system.
// =============================================================================

const DEADZONE = 0.18;
const TRIGGER = 0.35;
const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'jump', ShiftLeft: 'dodge', ShiftRight: 'dodge', KeyE: 'interact', KeyQ: 'special', KeyR: 'alt', KeyF: 'gadget',
  Tab: 'inventory', Escape: 'pause', KeyP: 'pause', KeyT: 'emote', Digit1: 'slot1', Digit2: 'slot2', Digit3: 'slot3', Digit4: 'slot4',
  Enter: 'confirm', NumpadEnter: 'confirm', Backspace: 'back', BracketLeft: 'tabL', BracketRight: 'tabR', PageUp: 'tabL', PageDown: 'tabR',
};
// standard gamepad mapping
const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };

function radial(x, y) {
  const m = Math.hypot(x, y);
  if (m < DEADZONE) return [0, 0];
  const k = Math.min(1, (m - DEADZONE) / (1 - DEADZONE)) / m;
  return [x * k, y * k];
}

export class InputManager {
  constructor(canvas, touchRoot) {
    this.canvas = canvas; this.touchRoot = touchRoot;
    this.keys = new Set(); this.keyEdges = new Set();
    this.mouse = { dx: 0, dy: 0, left: false, right: false, rightEdge: false, wheel: 0, locked: false };
    this.touch = { stick: null, look: null, held: new Set(), edges: new Set(), lookDx: 0, lookDy: 0 };
    this.pad = { index: -1, prev: [], id: '', type: 'xbox', connected: false, axes: [0, 0, 0, 0], repeat: {} };
    this.device = 'keyboard';
    this.touchCapable = ('ontouchstart' in window) || navigator.maxTouchPoints > 0 || (window.matchMedia && matchMedia('(pointer: coarse)').matches);
    // phones/tablets: no fine pointer at all → start in touch mode so glyphs + overlay are right immediately
    this.coarseOnly = this.touchCapable && !!window.matchMedia && !matchMedia('(any-pointer: fine)').matches;
    if (this.coarseOnly) this.device = 'touch';
    this.listeners = new Set();
    this.sensitivity = 1; this.invertY = false;
    this.state = this.blankState();
    this.menu = this.blankMenu();
    this.menuHeld = {};
    this.bind();
  }
  blankState() {
    return { move: { x: 0, y: 0 }, look: { x: 0, y: 0 }, attack: false, jumpHeld: false, interactHeld: false, aiming: false,
      jump: false, dodge: false, interact: false, special: false, alt: false, gadget: false, inventory: false, pause: false, emote: false, swap: 0, slot: null };
  }
  blankMenu() { return { up: false, down: false, left: false, right: false, confirm: false, back: false, tabL: false, tabR: false, any: false }; }
  onDevice(fn) { this.listeners.add(fn); }
  setDevice(d) {
    if (this.device === d) return;
    this.device = d;
    for (const fn of this.listeners) fn(d, this.pad.type);
  }
  get glyphSet() { return this.device === 'gamepad' ? this.pad.type : this.device; }

  /* ---------------- event binding ---------------- */
  bind() {
    window.addEventListener('keydown', (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') { if (e.code === 'Escape') e.target.blur(); return; }
      if (['Tab', 'Space', 'Enter', 'NumpadEnter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.keyEdges.add(e.code);
      this.keys.add(e.code);
      this.setDevice('keyboard');
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; });
    const c = this.canvas;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('mousedown', (e) => {
      if (e.button === 0) this.mouse.left = true;
      if (e.button === 2) { this.mouse.right = true; this.mouse.rightEdge = true; }
      this.setDevice('keyboard');
      if (this.wantLock && !this.mouse.locked) this.requestLock();
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.left = false; if (e.button === 2) this.mouse.right = false; });
    window.addEventListener('mousemove', (e) => {
      if (this.mouse.locked || (this.mouse.left && !this.lockSupported)) { this.mouse.dx += e.movementX || 0; this.mouse.dy += e.movementY || 0; }
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2 && this.device !== 'touch') this.setDevice('keyboard');
    });
    c.addEventListener('wheel', (e) => { this.mouse.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    this.lockSupported = 'pointerLockElement' in document;
    document.addEventListener('pointerlockchange', () => {
      const was = this.mouse.locked;
      this.mouse.locked = document.pointerLockElement === c;
      if (this.mouse.locked) this.lockFails = 0;
      if (was && !this.mouse.locked && this.onLockLost) this.onLockLost();
    });
    document.addEventListener('pointerlockerror', () => this.lockFailed());
    window.addEventListener('gamepadconnected', (e) => { this.pad.index = e.gamepad.index; this.detectPad(e.gamepad); this.setDevice('gamepad'); for (const fn of this.listeners) fn(this.device, this.pad.type); });
    window.addEventListener('gamepaddisconnected', (e) => { if (e.gamepad.index === this.pad.index) { this.pad.index = -1; this.pad.connected = false; } for (const fn of this.listeners) fn(this.device, this.pad.type); });
    this.bindTouch();
  }
  detectPad(gp) {
    this.pad.id = gp.id || '';
    this.pad.connected = true;
    const id = this.pad.id;
    // Xbox pads also report "Wireless Controller", so rule them out first (045e = Microsoft vendor id)
    this.pad.type = !/xbox|xinput|045e/i.test(id) && /054c|playstation|dualshock|dualsense|ps4|ps5|^wireless controller/i.test(id) ? 'playstation' : 'xbox';
  }
  requestLock(countFail = true) {
    if (!this.lockSupported || this.mouse.locked) return;
    this._countFail = countFail;
    try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => this.lockFailed()); } catch (e) { this.lockFailed(); }
  }
  /** Browsers refuse a re-lock right after Esc; only fall back to drag-look after repeated failures (e.g. sandboxed iframes). */
  lockFailed() { if (this._countFail === false) return; this.lockFails = (this.lockFails || 0) + 1; if (this.lockFails >= 3) this.lockSupported = false; }
  releaseLock() { if (document.pointerLockElement) document.exitPointerLock(); }
  setGameplayLock(want) { this.wantLock = want; if (!want) this.releaseLock(); }

  /* ---------------- touch ---------------- */
  releaseStick() {
    this.touch.stick = null;
    const els = this.stickEls;
    if (els) { els.stickBase.classList.remove('active'); els.knob.style.transform = 'translate(-50%,-50%)'; }
  }
  /** Drop every active touch (stick, look drag, held buttons). */
  resetTouch() {
    this.releaseStick();
    this.touch.look = null;
    this.touch.held.clear();
    if (this.touch.btnPointers) { for (const { btn } of this.touch.btnPointers.values()) btn.classList.remove('pressed'); this.touch.btnPointers.clear(); }
  }
  bindTouch() {
    const root = this.touchRoot;
    if (!root) return;
    const stickBase = root.querySelector('#stick-base'), knob = root.querySelector('#stick-knob');
    this.stickEls = { stickBase, knob };
    const isTouch = (e) => e.pointerType === 'touch' || e.pointerType === 'pen';
    root.addEventListener('pointerdown', (e) => {
      if (!isTouch(e)) return;
      e.preventDefault();
      this.setDevice('touch');
      const btn = e.target.closest('[data-action]');
      if (btn) {
        const a = btn.dataset.action;
        this.touch.held.add(a); this.touch.edges.add(a); btn.classList.add('pressed');
        btn._pid = e.pointerId; root.setPointerCapture?.(e.pointerId);
        (this.touch.btnPointers ||= new Map()).set(e.pointerId, { a, btn, lx: e.clientX, ly: e.clientY });
        return;
      }
      if (e.clientX < window.innerWidth * 0.45 && !this.touch.stick) {
        this.touch.stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 };
        stickBase.style.left = e.clientX + 'px'; stickBase.style.top = e.clientY + 'px';
        stickBase.classList.add('active'); knob.style.transform = 'translate(-50%,-50%)';
      } else if (!this.touch.look) {
        this.touch.look = { id: e.pointerId, lx: e.clientX, ly: e.clientY };
      }
      root.setPointerCapture?.(e.pointerId);
    }, { passive: false });
    root.addEventListener('pointermove', (e) => {
      if (!isTouch(e)) return;
      const s = this.touch.stick, l = this.touch.look;
      const bp = this.touch.btnPointers?.get(e.pointerId);
      // hold the fire button and slide the finger to keep shooting while turning the camera
      if (bp && bp.a === 'attack') { this.touch.lookDx += e.clientX - bp.lx; this.touch.lookDy += e.clientY - bp.ly; bp.lx = e.clientX; bp.ly = e.clientY; return; }
      if (s && s.id === e.pointerId) {
        const R = 56 * (this.stickScale || 1);
        let dx = e.clientX - s.ox, dy = e.clientY - s.oy;
        const m = Math.hypot(dx, dy);
        if (m > R) { dx *= R / m; dy *= R / m; }
        s.x = dx / R; s.y = dy / R;
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      } else if (l && l.id === e.pointerId) {
        this.touch.lookDx += e.clientX - l.lx; this.touch.lookDy += e.clientY - l.ly;
        l.lx = e.clientX; l.ly = e.clientY;
      }
    }, { passive: false });
    const end = (e) => {
      if (!isTouch(e)) return;
      const bp = this.touch.btnPointers?.get(e.pointerId);
      if (bp) { this.touch.held.delete(bp.a); bp.btn.classList.remove('pressed'); this.touch.btnPointers.delete(e.pointerId); }
      if (this.touch.stick && this.touch.stick.id === e.pointerId) this.releaseStick();
      if (this.touch.look && this.touch.look.id === e.pointerId) this.touch.look = null;
    };
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    root.addEventListener('lostpointercapture', end);
    // Safety nets: a finger lifted while the overlay was hidden (menu/dialog opened mid-drag), an app switch,
    // or a browser gesture can swallow pointerup. Without these the stick stays stuck in its last direction.
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    const allUp = (e) => { if (!e.touches || e.touches.length === 0) this.resetTouch(); };
    window.addEventListener('touchend', allUp, { passive: true });
    window.addEventListener('touchcancel', allUp, { passive: true });
    window.addEventListener('blur', () => this.resetTouch());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.resetTouch(); });
    window.addEventListener('touchstart', () => this.setDevice('touch'), { passive: true });
  }

  /* ---------------- per-frame poll ---------------- */
  pollGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = this.pad.index >= 0 ? pads[this.pad.index] : null;
    if (!gp) { for (const p of pads) if (p && p.connected) { gp = p; this.pad.index = p.index; this.detectPad(p); break; } }
    if (!gp) { this.pad.connected = false; return null; }
    this.pad.connected = true;
    const b = gp.buttons.map((x, i) => (i === PAD.LT || i === PAD.RT ? x.value > TRIGGER || x.pressed : x.pressed));
    const prev = this.pad.prev; // capture before overwriting, or every edge reads as 'already held'
    const edge = (i) => b[i] && !prev[i];
    const [lx, ly] = radial(gp.axes[0] || 0, gp.axes[1] || 0);
    const [rx, ry] = radial(gp.axes[2] || 0, gp.axes[3] || 0);
    if (b.some(Boolean) || lx || ly || rx || ry) this.setDevice('gamepad');
    const out = { b, edge, lx, ly, rx, ry };
    this.pad.prev = b;
    return out;
  }
  menuRepeat(key, active, dt) {
    const r = this.pad.repeat;
    if (!active) { r[key] = 0; return false; }
    if (!r[key]) { r[key] = 0.38; return true; }
    r[key] -= dt;
    if (r[key] <= 0) { r[key] = 0.11; return true; }
    return false;
  }
  update(dt) {
    const s = this.blankState(), m = this.blankMenu();
    const ke = (action) => { for (const c of this.keyEdges) if (KEYMAP[c] === action) return true; return false; };
    const held = (action) => { for (const c of this.keys) if (KEYMAP[c] === action) return true; return false; };
    // keyboard + mouse
    let mx = (held('right') ? 1 : 0) - (held('left') ? 1 : 0);
    let my = (held('up') ? 1 : 0) - (held('down') ? 1 : 0);
    s.attack = this.mouse.left && (this.mouse.locked || !this.lockSupported || this.device === 'keyboard');
    s.jumpHeld = held('jump'); s.interactHeld = held('interact');
    s.jump = ke('jump'); s.dodge = ke('dodge'); s.interact = ke('interact'); s.special = ke('special'); s.alt = ke('alt');
    s.gadget = ke('gadget'); if (this.mouse.right) s.aiming = true; s.inventory = ke('inventory'); s.pause = ke('pause'); s.emote = ke('emote');
    for (let i = 1; i <= 4; i++) if (ke('slot' + i)) s.slot = i - 1;
    if (this.mouse.wheel) { s.swap = this.mouse.wheel > 0 ? 1 : -1; }
    const sens = this.sensitivity;
    s.look.x += this.mouse.dx * 0.0024 * sens; s.look.y += this.mouse.dy * 0.0024 * sens;
    m.up = ke('up'); m.down = ke('down'); m.left = ke('left'); m.right = ke('right'); m.confirm = ke('confirm') || this.keyEdges.has('Space'); m.back = ke('back') || this.keyEdges.has('Escape'); m.tabL = ke('tabL') || this.keyEdges.has('KeyQ'); m.tabR = ke('tabR') || this.keyEdges.has('KeyE');
    // touch
    if (this.touch.stick) { mx += this.touch.stick.x; my += -this.touch.stick.y; }
    const th = this.touch.held, te = this.touch.edges;
    if (th.has('attack')) s.attack = true;
    if (th.has('jump')) s.jumpHeld = true;
    if (th.has('interact')) s.interactHeld = true;
    if (te.has('jump')) s.jump = true; if (te.has('dodge')) s.dodge = true; if (te.has('interact')) s.interact = true;
    if (th.has('aim')) s.aiming = true; if (te.has('special')) s.special = true; if (te.has('alt')) s.alt = true; if (te.has('gadget')) s.gadget = true;
    if (te.has('swap')) s.swap = 1; if (te.has('inventory')) s.inventory = true; if (te.has('pause')) s.pause = true; if (te.has('emote')) s.emote = true;
    const tsens = sens * (this.touchSens ?? 1);
    s.look.x += this.touch.lookDx * 0.0062 * tsens; s.look.y += this.touch.lookDy * 0.0062 * tsens;
    // gamepad
    const gp = this.pollGamepad();
    if (gp) {
      const { b, edge, lx, ly, rx, ry } = gp;
      mx += lx; my += -ly;
      s.look.x += rx * 2.8 * sens * dt; s.look.y += ry * 2.2 * sens * dt;
      if (b[PAD.RT]) s.attack = true;
      if (b[PAD.A]) s.jumpHeld = true;
      if (b[PAD.X]) s.interactHeld = true;
      if (b[PAD.LT]) s.aiming = true;
      if (edge(PAD.A)) s.jump = true; if (edge(PAD.B)) s.dodge = true; if (edge(PAD.X)) s.interact = true; if (edge(PAD.Y)) s.special = true;
      if (edge(PAD.RB)) s.alt = true; if (edge(PAD.LB)) s.gadget = true; if (edge(PAD.START)) s.pause = true; if (edge(PAD.BACK)) s.inventory = true; if (edge(PAD.R3)) s.emote = true;
      if (edge(PAD.RIGHT) || edge(PAD.UP)) s.swap = 1; if (edge(PAD.LEFT) || edge(PAD.DOWN)) s.swap = -1;
      m.up ||= this.menuRepeat('up', b[PAD.UP] || ly < -0.6, dt); m.down ||= this.menuRepeat('down', b[PAD.DOWN] || ly > 0.6, dt);
      m.left ||= this.menuRepeat('left', b[PAD.LEFT] || lx < -0.6, dt); m.right ||= this.menuRepeat('right', b[PAD.RIGHT] || lx > 0.6, dt);
      m.confirm ||= edge(PAD.A); m.back ||= edge(PAD.B); m.tabL ||= edge(PAD.LB); m.tabR ||= edge(PAD.RB);
      m.start = edge(PAD.START);
    }
    if (this.invertY) s.look.y = -s.look.y;
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    s.move.x = mx; s.move.y = my;
    m.any = m.up || m.down || m.left || m.right || m.confirm || m.back || m.tabL || m.tabR;
    this.state = s; this.menu = m;
    // clear accumulators/edges
    this.keyEdges.clear(); this.touch.edges.clear();
    this.mouse.dx = this.mouse.dy = 0; this.mouse.wheel = 0; this.mouse.rightEdge = false;
    this.touch.lookDx = this.touch.lookDy = 0;
    return s;
  }
  /** Whether the touch overlay should be visible (hidden while a physical controller is connected). */
  touchOverlayWanted() { return (this.device === 'touch' || this.coarseOnly) && !this.pad.connected && this.device !== 'gamepad'; }
}
