// =============================================================================
// touch_layout.js — customizable on-screen touch buttons.
// Drag any button to move it, pick one to resize it, set overall size/opacity,
// reset to defaults. The layout is stored in the save's settings.touchLayout.
// =============================================================================
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class TouchLayout {
  constructor(game) {
    this.game = game;
    this.editing = false;
    this.selected = null;
    this.root = document.getElementById('touch-ui');
    this.bar = document.getElementById('layout-bar');
    this.drag = null;
    this.bindEditor();
  }
  get data() {
    const s = this.game.save.data.settings;
    if (!s.touchLayout || typeof s.touchLayout !== 'object') s.touchLayout = { scale: 1, opacity: 1, btn: {} };
    s.touchLayout.btn ||= {};
    return s.touchLayout;
  }
  buttons() { return [...this.root.querySelectorAll('.tbtn[data-action]')]; }

  /** Apply the saved layout to the buttons (called at startup and after every edit). */
  apply() {
    const L = this.data;
    this.root.style.setProperty('--topacity', this.editing ? 1 : clamp(L.opacity ?? 1, 0.2, 1));
    for (const el of this.buttons()) {
      const b = L.btn[el.dataset.action] || {};
      el.style.translate = b.dx || b.dy ? `${b.dx || 0}px ${b.dy || 0}px` : '';
      const sc = clamp((L.scale ?? 1) * (b.s ?? 1), 0.5, 2);
      el.style.scale = sc === 1 ? '' : String(sc);
    }
  }
  save() { this.game.save.save(); }

  enter() {
    this.editing = true; this.selected = null;
    document.body.classList.add('editing-layout');
    this.root.classList.remove('hidden');
    this.bar.classList.remove('hidden');
    this.syncBar(); this.apply();
  }
  exit() {
    this.editing = false; this.selected = null; this.drag = null;
    document.body.classList.remove('editing-layout');
    this.bar.classList.add('hidden');
    for (const el of this.buttons()) el.classList.remove('selected');
    this.save(); this.apply();
    this.game.ui.updateTouchVisibility();
    this.game.ui.openScreen('settings');
  }
  reset() {
    const s = this.game.save.data.settings;
    s.touchLayout = { scale: 1, opacity: 1, btn: {} };
    this.selected = null; this.syncBar(); this.apply(); this.save();
  }
  select(action) {
    this.selected = action;
    for (const el of this.buttons()) el.classList.toggle('selected', el.dataset.action === action);
    this.syncBar();
  }
  syncBar() {
    const L = this.data, q = (id) => this.bar.querySelector(id);
    q('#lay-scale').value = L.scale ?? 1;
    q('#lay-opacity').value = L.opacity ?? 1;
    const one = q('#lay-one-row');
    one.classList.toggle('hidden', !this.selected);
    if (this.selected) q('#lay-one').value = (L.btn[this.selected]?.s) ?? 1;
    q('#lay-sel').textContent = this.selected ? this.selected.toUpperCase() : 'none';
  }

  /** Keep a button fully on-screen after moving it. */
  keepOnScreen(el, b) {
    const r = el.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
    let ax = 0, ay = 0;
    if (r.left < 4) ax = 4 - r.left; else if (r.right > W - 4) ax = W - 4 - r.right;
    if (r.top < 4) ay = 4 - r.top; else if (r.bottom > H - 4) ay = H - 4 - r.bottom;
    if (ax || ay) { const k = this.parentScale(el); b.dx += ax / k; b.dy += ay / k; }
  }
  parentScale(el) {
    const p = el.offsetParent; if (!p || !p.offsetWidth) return 1;
    return p.getBoundingClientRect().width / p.offsetWidth || 1;
  }

  bindEditor() {
    // capture phase + stopImmediatePropagation: while editing, buttons are dragged instead of firing game actions
    const down = (e) => {
      if (!this.editing) return;
      const btn = e.target.closest('.tbtn[data-action]');
      e.stopImmediatePropagation(); e.preventDefault();
      if (!btn) { this.select(null); return; }
      const a = btn.dataset.action, L = this.data;
      const b = (L.btn[a] ||= { dx: 0, dy: 0, s: 1 }); b.dx ||= 0; b.dy ||= 0; b.s ??= 1;
      this.select(a);
      this.drag = { id: e.pointerId, a, el: btn, x: e.clientX, y: e.clientY, b, k: this.parentScale(btn) };
      try { this.root.setPointerCapture(e.pointerId); } catch {}
    };
    const move = (e) => {
      if (!this.editing || !this.drag || this.drag.id !== e.pointerId) return;
      e.stopImmediatePropagation(); e.preventDefault();
      const d = this.drag;
      d.b.dx += (e.clientX - d.x) / d.k; d.b.dy += (e.clientY - d.y) / d.k;
      d.x = e.clientX; d.y = e.clientY;
      this.apply(); this.keepOnScreen(d.el, d.b); this.apply();
    };
    const up = (e) => {
      if (!this.editing || !this.drag || this.drag.id !== e.pointerId) return;
      e.stopImmediatePropagation();
      this.drag = null; this.save();
    };
    for (const [t, f] of [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up]]) this.root.addEventListener(t, f, { capture: true, passive: false });

    const q = (id) => this.bar.querySelector(id);
    q('#lay-scale').addEventListener('input', (e) => { this.data.scale = +e.target.value; this.apply(); });
    q('#lay-opacity').addEventListener('input', (e) => { this.data.opacity = +e.target.value; this.apply(); });
    q('#lay-one').addEventListener('input', (e) => {
      if (!this.selected) return;
      const b = (this.data.btn[this.selected] ||= { dx: 0, dy: 0, s: 1 }); b.s = +e.target.value;
      this.apply(); const el = this.buttons().find((x) => x.dataset.action === this.selected); if (el) { this.keepOnScreen(el, b); this.apply(); }
    });
    for (const id of ['#lay-scale', '#lay-opacity', '#lay-one']) q(id).addEventListener('change', () => this.save());
    q('#lay-reset').addEventListener('click', () => this.reset());
    q('#lay-done').addEventListener('click', () => this.exit());
    window.addEventListener('resize', () => { if (this.editing) for (const el of this.buttons()) { const b = this.data.btn[el.dataset.action]; if (b) this.keepOnScreen(el, b); } this.apply(); });
  }
}
