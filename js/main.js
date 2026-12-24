// =============================================================================
// main.js — Core Three.js scene setup, cel-shaded toon renderer, lighting,
// game loop, state machine, camera, interactions, loot flow and the
// localStorage save manager. Glues every module together.
// =============================================================================
import { Fun, funDefaults, dailyOf } from './fun.js';
import * as THREE from 'three';
import { InputManager } from './input.js';
import { World, DIMENSIONS, makePortal, SHARED_TIME } from './world.js';
import { FX } from './fx.js';
import { CameraRig, Cinema } from './camera.js';
import { TitleStage } from './stage.js';
import { Player, CombatSystem, BotBrain, CHARACTERS, CHARACTER_ORDER, GADGETS, ARMORS, LOOT_WEAPONS, makeItem, rollLoot, itemName, scrapValue, RARITIES, vArr, itemReqLevel, ABILITY_UNLOCKS, MAX_LEVEL, xpToNext, levelFromXp } from './combat.js';
import { EnemyManager } from './enemies.js';
import { AudioFX, Music, QuestManager, RunManager, CoopSession, STORY, BOUNTIES } from './story_multiplayer.js';
import { UI } from './ui.js';
import { gfx, setTier, atmosState, syncAtmos, QUALITY_ORDER, QUALITY_NAMES } from './gfx.js';
import { PostFX } from './postfx.js';
import { Environment, sunVector } from './environment.js';
import { Multiplayer, makeCode, cleanCode } from './multiplayer.js';
import { TouchLayout } from './touch_layout.js';
import { settingDefaults } from './settings_schema.js';
import { setModelDetail, buildProp, G, toonMaterial, makeRng, clamp, damp, TAU } from './models.js';
import { buildCharacter, blinkRig, viewer } from './cast.js';
import { loadModels } from './assets.js';
import { upgradeSave, SAVE_VERSION } from './save_upgrade.js';

/* ----------------------------------------------------------------------------
 * localStorage save manager
 * ------------------------------------------------------------------------- */
const SAVE_KEY = 'rrom_save_v1';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export class SaveManager {
  /** key: storage slot. Party slots borrow the solo settings object so options are shared but progress never is. */
  constructor(key = SAVE_KEY, soloSettings = null) { this.key = key; this.soloSettings = soloSettings; this.data = this.load(); this._t = null; }
  defaults() {
    const pistol = makeItem('weapon', 'plasma_pistol', 0);
    const defaultWs = location.protocol === 'https:' ? `wss://${location.host}/ws` : `ws://${location.hostname || 'localhost'}:8787/ws`;
    return {
      version: SAVE_VERSION, glints: 0, starSeeds: 0, parts: 0,
      unlocked: { wren: true, tumbler: true }, selectedChar: 'wren',
      upgrades: { hp: 0, damage: 0, cooldown: 0, luck: 0, weapons: {} },
      stash: [pistol], loadout: { weapons: [pistol.uid], gadget: null, armor: null },
      mp: { code: '', friends: [], parties: {} },
      fun: funDefaults(), level: 1, xp: 0, bounties: {}, story: { chapter: 0, keycards: [], rescued: [], complete: false },
      stats: { runs: 0, deaths: 0, kills: 0, bestDepth: 0 },
      settings: { ...settingDefaults(), soloDefault: true, master: 0.8, music: 0.35, sens: 1, invertY: false, bots: 0, quality: 'high', shadows: true, showFps: false, fullscreen: true, coopMode: 'local', coopUrl: defaultWs, coopRoom: 'lantern', coopRtc: true, playerName: 'Lantern-' + Math.floor(Math.random() * 900 + 100) },
    };
  }
  load() {
    const d = this.defaults();
    try {
      const raw = localStorage.getItem(this.key);
      if (!raw) return this.finish(d);
      const s = upgradeSave(JSON.parse(raw));
      const merge = (base, over) => { for (const k in over) { if (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) && base[k] && typeof base[k] === 'object') merge(base[k], over[k]); else if (over[k] !== undefined) base[k] = over[k]; } return base; };
      const out = merge(d, s);
      if (!(s.settings && s.settings.soloDefault)) { out.settings.bots = 0; out.settings.soloDefault = true; }
      if (s.level === undefined) { const l = levelFromXp((s.stats?.kills || 0) * 9); out.level = l.level; out.xp = l.xp; }
      if ((s.settings?.uiv || 0) < 2) { out.settings.uiv = 2; out.settings.hudScale = 0.8; out.settings.crosshairSize = 1; if (out.settings.fov === 62) out.settings.fov = 72; }
      // the story grew: a save that had finished it carries on with the first new chapter
      if (out.story.complete && out.story.chapter < STORY.length - 1) { out.story.chapter++; out.story.complete = false; }
      return this.finish(out);
    } catch (e) { return this.finish(d); }
  }
  finish(d) {
    if (this.soloSettings) { d.settings = this.soloSettings; delete d.mp; } else if (!d.mp.code) { d.mp.code = makeCode(); }
    return d;
  }
  save() { clearTimeout(this._t); this._t = null; try { localStorage.setItem(this.key, JSON.stringify(this.soloSettings ? { ...this.data, settings: undefined } : this.data)); } catch (e) { /* storage full or disabled */ } }
  saveSoon() { if (!this._t) this._t = setTimeout(() => this.save(), 1500); }
  reset() { this.data = this.defaults(); this.save(); }
}

/* ----------------------------------------------------------------------------
 * Game
 * ------------------------------------------------------------------------- */
class Game {
  constructor() {
    this.canvas = document.getElementById('game');
    this.save = new SaveManager();
    const S = this.save.data.settings;
    this.coarse = !!(matchMedia?.('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches);
    if (S.gfxv !== 1) { S.gfxv = 1; if (S.quality !== 'low') S.quality = this.coarse ? 'medium' : 'high'; } // first run of the new renderer: pick a tier for the device
    setTier(S.quality); setModelDetail(this.coarse ? Math.min(gfx.detail, 0.7) : gfx.detail);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !gfx.post, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = S.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.post = new PostFX(this.renderer);
    this.env = new Environment();
    this.camRig = new CameraRig(this); this.cinema = new Cinema(this);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 1400);
    this.scene.add(this.camera);
    // lighting (cel-shaded via MeshToonMaterial gradient ramps)
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.5);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.35);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(gfx.shadow, gfx.shadow);
    Object.assign(this.sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 220 });
    this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.05; this.sun.shadow.radius = 2.2;
    this.scene.add(this.hemi, this.ambient, this.sun, this.sun.target);
    this.applyQuality();

    this.input = new InputManager(this.canvas, document.getElementById('touch-ui'));
    this.input.sensitivity = S.sens; this.input.invertY = S.invertY;
    this.audio = new AudioFX(); this.audio.setVolumes({ master: S.master, music: S.music });
    this.music = new Music(this.audio);
    this.fx = new FX(this.scene);
    this.fx.groundAt = (x, z) => this.world.heightAt(x, z);
    this.fx.onShock = (pos, k, dur, size) => this.post.shockwave(pos, k, dur, size);
    this.fun = new Fun(this);
    this.world = new World(this);
    this.combat = new CombatSystem(this);
    this.enemies = new EnemyManager(this);
    this.run = new RunManager(this);
    this.quests = new QuestManager(this);
    this.coop = new CoopSession(this);
    this.mp = new Multiplayer(this);
    this.ui = new UI(this);

    this.party = []; this.localPlayer = null; this.brains = new Map(); this.remote = new Map();
    this.state = 'boot'; this.time = 0; this.fps = 60; this.last = performance.now();
    this.camYaw = Math.PI; this.camPitch = 0.32; this.shakeAmt = 0; this.pendingMission = null; this.bossHandled = false;
    this.blockBackUntil = 0; this.aimOnTarget = false;
    this._tmp = new THREE.Vector3(); this._dir = new THREE.Vector3();
    this.buildPreviewScene();

    this.touchLayout = new TouchLayout(this); this.touchLayout.apply();
    this.applyAllSettings();
    this.input.onDevice(() => this.ui.refreshGlyphs());
    this.input.onLockLost = () => { if (this.state === 'play' && !this.ui.stack.length) { this.ui.openScreen('pause'); this.blockBackUntil = performance.now() + 350; } };
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => { this.resize(); setTimeout(() => this.resize(), 250); setTimeout(() => this.resize(), 800); });
    window.visualViewport?.addEventListener('resize', () => this.resize());
    document.addEventListener('fullscreenchange', () => setTimeout(() => this.resize(), 100));
    const unlockAudio = () => { this.audio.init(); this.music.start(); };
    // Fullscreen needs a user gesture: enter it on the first tap/click/key and again on any later one
    // after the player leaves fullscreen (e.g. with Esc). pointerup/touchend count as gestures on mobile.
    const goFullscreen = (e) => { if (e.type !== 'keydown' || e.key !== 'Escape') this.enterFullscreen(); };
    for (const ev of ['pointerup', 'touchend', 'keydown']) window.addEventListener(ev, goFullscreen, { passive: true });
    window.addEventListener('pointerdown', unlockAudio); window.addEventListener('keydown', unlockAudio); window.addEventListener('gamepadconnected', unlockAudio);
    const autoSave = () => { if (this.state !== 'play') return; this.suspendRun(); this.save.save(); };
    setInterval(() => { if (this.save.data.settings.autosave !== false && this.state === 'play' && !this.ui.stack.length) { autoSave(); this.ui.savedFlash('Auto-saved'); } }, 30000);
    document.addEventListener('visibilitychange', () => { if (document.hidden) autoSave(); });
    window.addEventListener('pagehide', autoSave);
    window.addEventListener('beforeunload', () => { autoSave(); this.coop.disconnect(); });
    this.resize();
    this.save.save(); // persists the friend code on first run
    this.toTitle();
    this.checkJoinLink();
    requestAnimationFrame((t) => this.loop(t));
  }
  /** Request browser fullscreen (with webkit fallback) and lock phones to landscape. Safe to call often. */
  enterFullscreen() {
    if (!this.save.data.settings.fullscreen) return;
    const d = document, el = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) return;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return; // e.g. iPhone Safari: use "Add to Home Screen" instead
    try {
      const p = req.call(el, { navigationUI: 'hide' });
      const lock = () => { try { screen.orientation?.lock?.('landscape')?.catch(() => {}); } catch (e) { /* unsupported */ } };
      if (p && p.then) p.then(lock).catch(() => {}); else lock();
    } catch (e) { /* not allowed right now; the next tap retries */ }
  }
  /** Apply the current quality tier to the renderer (geometry-side settings take effect with the next dimension). */
  applyQuality() {
    const S = this.save.data.settings;
    setTier(S.quality);
    this.pixelCap = gfx.pixelRatio;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, gfx.pixelRatio) * (S.resolution ?? 1));
    if (this.sun.shadow.mapSize.x !== gfx.shadow) { this.sun.shadow.mapSize.set(gfx.shadow, gfx.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.post.configure(gfx); this.fx?.syncLights();
  }
  /** Dynamic resolution: trade pixels for frame rate so busy fights stay smooth. */
  tuneResolution(raw) {
    const S = this.save.data.settings;
    if (S.autoRes === false || document.hidden || raw > 0.4) { this._slow = 0; return; }
    this._ft = (this._ft ?? raw) * 0.93 + raw * 0.07; this._drT = (this._drT || 0) + raw;
    if (this._drT < 1.2) return;
    this._drT = 0;
    const cur = this.post.enabled ? this.post.scale : (this._directScale || 1), target = this.coarse ? 1 / 45 : 1 / 55;
    let next = cur;
    if (this._ft > target * 1.12) next = cur - (this._ft > target * 1.6 ? 0.15 : 0.08); else if (this._ft < target * 0.8 || this._ft < 1 / 58) next = cur + 0.04;
    if (next < cur) { this._cap = clamp(next, 0.55, 1); this._capT = this.time + 20; } // remember what was too much, so the picture does not keep pulsing between two sizes
    else if (this.time < (this._capT || 0)) next = Math.min(next, this._cap);
    next = clamp(next, 0.55, 1);
    if (Math.abs(next - cur) > 0.01) {
      if (this.post.enabled) this.post.setScale(next); else { this._directScale = next; this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, gfx.pixelRatio) * (S.resolution ?? 1) * next); }
    }
    // still too slow at the lowest resolution: step the whole tier down once it has been bad for a while
    this._slow = next <= 0.56 && this._ft > 1 / 24 ? (this._slow || 0) + 1 : 0;
    if (this._slow >= 5 && S.quality !== 'low' && this.state === 'play') {
      this._slow = 0; S.quality = QUALITY_ORDER[QUALITY_ORDER.indexOf(S.quality) - 1]; this.applyQuality(); this.resize(); this.save.save();
      this.toast(`Graphics set to ${QUALITY_NAMES[S.quality]} to keep the game smooth. You can change it in Settings.`, '#9ee6ff');
    }
  }
  resize() {
    // Use the *visible* viewport: on phones innerHeight/100vh can include browser bars that hide part of the screen.
    const vv = window.visualViewport;
    const w = Math.round(vv?.width || innerWidth), h = Math.round(vv?.height || innerHeight);
    const root = document.documentElement.style;
    root.setProperty('--app-w', w + 'px'); root.setProperty('--app-h', h + 'px');
    // scale the HUD with the screen so it fits small phones and big monitors alike
    const ui = Math.max(0.7, Math.min(1.25, Math.min(w / 900, h / 440)));
    root.setProperty('--ui-scale', ui.toFixed(3));
    this.renderer.setSize(w, h, false);
    this.post.resize();
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.previewCam) { this.previewCam.aspect = w / h; this.previewCam.updateProjectionMatrix(); }
  }
  get isAuthority() { return this.coop.isHost; }
  difficulty() {
    const size = this.party.filter((p) => !p.isBot).length + this.party.filter((p) => p.isBot).length * 0.5;
    const d = this.run.difficulty(Math.max(1, size));
    if (this.party.length === 1) { d.hp *= 0.9; d.dmg *= 0.8; } // solo: no one can revive you
    return d;
  }
  sceneKey() { return this.world.kind === 'dimension' ? 'd' + this.run.seed : 'hub'; }

  /* ---------------- atmosphere ---------------- */
  setAtmosphere(L) {
    this.look = L;
    this.scene.fog = new THREE.Fog(L.fog, L.near, L.far);
    this.scene.background = null; // the sky dome covers the whole view
    this.hemi.color.set(L.hemi[0]); this.hemi.groundColor.set(L.hemi[1]); this.hemi.intensity = L.hemiI; this.ambient.intensity = 0.22;
    this.sun.color.set(L.sunColor); this.sun.intensity = L.sunI;
    this.fx.setLook(L); this._atmos = null; this.useLook(L);
  }
  /** Point the shared haze, light direction and colour grade at a look (the world and the title stage each have one). */
  useLook(L) {
    if (this._atmos === L) return; this._atmos = L;
    const a = atmosState;
    a.sunDir.copy(sunVector(L.sun)); a.sunHaze.set(L.haze); a.zenithHaze.set(L.zenith); a.sunStrength = L.hazeK;
    [a.falloff, a.density, a.baseY] = L.height; a.maxHaze = L.maxHaze; a.cloudStrength = L.cloudShadow;
    this.post.setGrade(L.grade, true);
  }

  /* ---------------- title / character preview scene ---------------- */
  buildPreviewScene() {
    this.stage = new TitleStage(makePortal);
    this.previewScene = this.stage.scene; this.previewCam = this.stage.cam;
    this.previewCharacter(this.save.data.selectedChar);
  }
  previewCharacter(id) {
    if (this.previewId === id && this.previewRig) return;
    if (this.previewRig) { this.previewScene.remove(this.previewRig.root); this.previewRig.dispose(); }
    this.previewId = id;
    this.previewRig = buildCharacter(id);
    const h = this.previewRig.dims.height;
    this.previewRig.root.scale.setScalar(Math.min(1.25, 2.1 / h));
    this.previewRig.root.position.set(0, 0, 0);
    this.previewScene.add(this.previewRig.root);
  }
  animatePreview(dt) {
    if (!this.previewRig) return;
    const r = this.previewRig, b = r.bones, t = this.time;
    const inChars = this.ui.isOpen('chars');
    this.stage.update(dt, t, inChars ? 'chars' : 'title');
    r.root.rotation.y = (inChars ? 0.25 : -0.42) + Math.sin(t * 0.35) * 0.16;
    b.armL.rotation.z = 0.15 + Math.sin(t * 2) * 0.05; b.armR.rotation.z = -0.15 - Math.sin(t * 2) * 0.05;
    b.armR.rotation.x = Math.sin(t * 1.3) * 0.2; b.head.rotation.y = Math.sin(t * 0.55) * 0.22; b.head.rotation.x = Math.sin(t * 0.4) * 0.06;
    b.torso.position.y = Math.sin(t * 2.2) * 0.015;
    if (b.foreL) { b.foreL.rotation.x = -0.2 - Math.sin(t * 1.7) * 0.06; b.foreR.rotation.x = -0.25 + Math.sin(t * 1.3) * 0.12; }
    blinkRig(r, t, 2);
    SHARED_TIME.value += dt; // keeps the swirling portal shader animated
  }

  /* ---------------- state transitions ---------------- */
  toTitle() {
    this.state = 'title';
    this.onInvitesChanged();
    this.ui.closeAll(); this.ui.setHudVisible(false);
    this.ui.openScreen('title');
    this.input.setGameplayLock(false);
    this.music.setTrack({ root: 45, mode: 'dorian', bpm: 92 }, 0);
  }
  enterHub() {
    this.ui.closeAll();
    this.loadHub({});
    this.state = 'play';
    this.ui.setHudVisible(true);
    this.onMenuStateChanged();
    this.cinema.arrival({ kicker: 'Between the realms', title: 'The Lantern Yard', sub: 'Walk to a station and interact' });
  }
  loadHub({ phoenix = false } = {}) {
    this.combat.clear(); this.enemies.clear(); this.fx.clear(); this.ui.clearWorldText();
    this.audio.stopAllLoops(); this.cinema.clear(); this.camRig.snap();
    this.world.loadHub();
    this.pendingMission = null;
    this.ensureParty();
    const spawn = phoenix ? this.world.podPos : this.world.spawn;
    this.placeParty(spawn, true);
    this.localPlayer.applyLook(); // each save has its own wardrobe
    this.camYaw = Math.PI; this.camPitch = 0.3;
    this.music.setTrack(this.world.dim.music, 0); this.audio.setSpace(6);
    if (phoenix) { this.fx.smoke(spawn.clone(), 20, 0xffe2b0, 1.2); this.fx.burst(spawn.clone().add(new THREE.Vector3(0, 1, 0)), 0xffb85a, 40, 8); }
  }
  ensureParty() {
    const sel = this.save.data.selectedChar;
    if (!this.localPlayer || this.localPlayer.charId !== sel) {
      if (this.localPlayer) { this.localPlayer.dispose(); this.party = this.party.filter((p) => p !== this.localPlayer); }
      this.localPlayer = new Player(this, { kind: 'local', charId: sel, name: this.save.data.settings.playerName, loadout: this.stashLoadout() });
      this.party.unshift(this.localPlayer);
    }
    this.refreshBots();
  }
  stashLoadout() {
    const s = this.save.data;
    const byId = (uid) => s.stash.find((i) => i.uid === uid) || null;
    const weapons = (s.loadout.weapons || []).map(byId).filter(Boolean);
    return { weapons, gadget: byId(s.loadout.gadget), armor: byId(s.loadout.armor) };
  }
  refreshBots() {
    for (const p of this.party.filter((m) => m.isBot)) { p.dispose(); this.brains.delete(p); }
    this.party = this.party.filter((m) => !m.isBot);
    if (this.coop.active && !this.coop.isHost) return;
    const humans = 1 + this.remote.size;
    const n = clamp(this.save.data.settings.bots, 0, 4 - humans);
    const pool = CHARACTER_ORDER.filter((c) => c !== this.localPlayer.charId);
    const rng = makeRng(Date.now() & 0xffff);
    for (let i = 0; i < n; i++) {
      const charId = pool[i % pool.length];
      const depth = this.run.depth || 1;
      const wpool = ['plasma_pistol', 'freeze_ray', 'serpent_launcher', 'laser_whip', 'shrink_ray', 'prism_bracer'];
      const weapons = [makeItem('weapon', rng.pick(wpool), Math.min(3, Math.floor(depth / 3)))];
      const bot = new Player(this, { kind: 'bot', charId, name: CHARACTERS[charId].name + ' (AI)', loadout: { weapons, gadget: makeItem('gadget', rng.pick(Object.keys(GADGETS)), 0), armor: rng() < 0.5 ? makeItem('armor', rng.pick(Object.keys(ARMORS)), 0) : null } });
      bot.pos.copy(this.localPlayer.pos).add(new THREE.Vector3((i - 1) * 2, 0, -2));
      bot.pos.y = this.world.heightAt(bot.pos.x, bot.pos.z);
      this.party.push(bot);
      this.brains.set(bot, new BotBrain(this, bot));
    }
  }
  removeOwnBots() { for (const p of this.party.filter((m) => m.isBot)) { p.dispose(); this.brains.delete(p); } this.party = this.party.filter((m) => !m.isBot); }
  placeParty(spawn, fullHeal = false) {
    let i = 0;
    for (const p of this.party) {
      if (p.kind === 'remote') continue;
      const a = (i++ / 4) * TAU;
      p.pos.set(spawn.x + Math.sin(a) * (i > 1 ? 2 : 0), 0, spawn.z + Math.cos(a) * (i > 1 ? 2 : 0));
      p.pos.y = this.world.heightAt(p.pos.x, p.pos.z);
      p.vel.set(0, 0, 0);
      if (p.dead || p.downed) { p.dead = false; p.downed = false; p.hp = p.stats.maxHp * 0.5; }
      if (fullHeal) p.hp = p.stats.maxHp;
      p.yaw = Math.PI; p.syncRoot();
      p.stopBeam(); p.carT = 0; p.bulkT = 0; p.clawsT = 0; p.grapple = null;
    }
  }

  /* ---------------- runs ---------------- */
  startRun(mode, chapter = 0) {
    if (this.coop.active && !this.coop.isHost) { this.toast('Only the host can open the rift — wait for them!', '#ffb030'); return; }
    if (this.save.data.suspendedRun) this.toast('Your saved run was replaced by this new one.', '#ffb030');
    this.save.data.suspendedRun = null;
    const spec = this.run.start(mode, chapter);
    this.save.data.stats.runs++; this.save.save();
    this.enterDimension(spec);
  }
  enterDimension(spec, opts = {}) {
    if (opts.fromNet) {
      if (this.world.kind === 'dimension' && this.run.seed === spec.seed) return;
      const wasActive = this.run.active;
      this.run.applySpec(spec);
      if (!wasActive) this.run.backpack = [];
    }
    this.state = 'transition';
    this.ui.closeAll();
    this.ui.showLoading(`Rift to ${DIMENSIONS[spec.dimId].name}…`);
    this.audio.play('portal');
    this.input.setGameplayLock(false);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      try {
        this.fun.reset(); this.combat.clear(); this.enemies.clear(); this.fx.clear(); this.ui.clearWorldText(); this.audio.stopAllLoops(); this.cinema.clear(); this.camRig.snap();
        this.world.loadDimension(spec.dimId, spec.seed, { depth: spec.depth, cells: spec.cells });
        this.ensureParty();
        this.placeParty(this.world.spawn);
        this.bossHandled = false; this.run.bossDefeated = false; this.run.keycardCollected = false;
        if (opts.objectives) this.applyObjectiveState(opts.objectives);
        this.music.setTrack(DIMENSIONS[spec.dimId].music, 1); this.audio.setSpace(this.look.style);
        this.camYaw = Math.PI; this.camPitch = 0.3;
        if (this.coop.active && this.coop.isHost && !opts.fromNet) this.coop.send('load', { spec });
      } finally {
        this.ui.hideLoading();
        this.state = 'play';
        this.ui.setHudVisible(true);
        this.onMenuStateChanged();
      }
      const d = DIMENSIONS[spec.dimId];
      if (spec.mode === 'story') { const ch = STORY[spec.chapter]; this.cinema.arrival({ kicker: ch.title, title: d.name, sub: 'Clear the camps, then face the boss' }); this.toast(ch.intro, '#9ee6ff'); }
      else if (spec.mode === 'bounty') { const bt = BOUNTIES[spec.chapter]; this.cinema.arrival({ kicker: `Bounty: ${bt.title}`, title: d.name, sub: 'Hunt the target' }); this.toast(bt.intro, '#ffd040'); }
      else if (spec.mode === 'daily') { const t = dailyOf(spec.day); this.cinema.arrival({ kicker: 'Daily Challenge', title: t.twists.map((x) => x.name).join(' + '), sub: t.twists.map((x) => x.text).join(' · ') }); }
      else this.cinema.arrival({ kicker: `Endless Run · Depth ${spec.depth}`, title: d.name, sub: 'Clear the camps, then face the boss' });
    }));
  }
  goDeeper() {
    if (this.run.mode !== 'endless') { this.returnToHub({ banked: true }); return; }
    if (this.coop.active && !this.coop.isHost) { this.toast('The host controls the rift.', '#ffb030'); return; }
    this.save.data.stats.bestDepth = Math.max(this.save.data.stats.bestDepth, this.run.depth);
    const spec = this.run.advance();
    this.enterDimension(spec);
  }
  returnToHub({ banked = false, phoenix = false, fromNet = false } = {}) {
    this.save.data.suspendedRun = null;
    if (this.run.active) {
      if (this.run.mode !== 'daily') this.save.data.stats.bestDepth = Math.max(this.save.data.stats.bestDepth, this.run.depth);
      if (banked) this.bankRunLoot(); else this.loseRunLoot();
    }
    this.run.active = false;
    if (this.coop.active && this.coop.isHost && !fromNet) this.coop.send('hub', { banked });
    this.state = 'transition';
    this.ui.closeAll();
    this.ui.showLoading(phoenix ? 'Relighting your lantern…' : 'Heading home…');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      try { this.loadHub({ phoenix }); }
      finally {
        this.ui.hideLoading(); this.state = 'play'; this.ui.setHudVisible(true); this.onMenuStateChanged();
        this.save.save();
        if (banked) this.ui.announce('Loot banked!', 'Run items moved to your stash in the Yard');
        if (phoenix && this._phoenix) { this.audio.play('phoenix'); this.ui.openScreen('phoenix', this._phoenix); }
      }
    }));
  }
  bankRunLoot() {
    const s = this.save.data, p = this.localPlayer;
    const inStash = (uid) => s.stash.some((i) => i.uid === uid);
    for (const it of this.run.backpack) if (!inStash(it.uid)) s.stash.push(it);
    for (const it of [...p.weapons, p.gadget, p.armor]) if (it && !it.signature && !inStash(it.uid)) s.stash.push(it);
    s.loadout = { weapons: p.weapons.filter((w) => !w.signature).map((w) => w.uid), gadget: p.gadget?.uid || null, armor: p.armor?.uid || null };
    this.run.backpack = [];
  }
  loseRunLoot() {
    const p = this.localPlayer;
    this._lostCount = this.run.backpack.length + [...p.weapons, p.gadget, p.armor].filter((it) => it && !it.signature && !this.save.data.stash.some((s) => s.uid === it.uid)).length;
    this.run.backpack = [];
    p.weapons = []; p.wIndex = 0;
    p.setLoadout(this.stashLoadout());
  }

  /* ---------------- objectives ---------------- */
  onCampCleared(camp) { this.applyObjective({ k: 'camp', id: camp.id }); if (this.coop.active) this.coop.send('obj', { k: 'camp', id: camp.id }); }
  applyObjective(d) {
    const w = this.world;
    if (w.kind !== 'dimension') return;
    if (d.k === 'camp') {
      const camp = w.camps[d.id]; if (!camp || camp._rewarded) return;
      camp.state = 'cleared'; camp._rewarded = true;
      const pos = camp.pos.clone().add(new THREE.Vector3(-3, 0, 2)); pos.y = w.heightAt(pos.x, pos.z);
      w.addChest(pos, 0, 1);
      this.addXp(45);
      this.ui.announce('Camp cleared!', camp.cell ? 'Free the captive!' : 'A reward chest appeared');
      this.audio.play('victory');
      if (camp.cell) { const it = w.interactables.find((i) => i.cell === camp.cell); if (it) it.enabled = true; }
      if (this.campsDone()) this.ui.announce('The Realm Boss awaits!', w.cells.length && !w.cells.every((c) => c.freed) ? 'Free every captive first' : 'Head to the red arena ☠');
    } else if (d.k === 'cell') {
      const cell = w.cells[d.id]; if (cell && !cell.freed) this.freeCell(cell, true);
    }
  }
  campsDone() { return this.world.camps.every((c) => c.state === 'cleared'); }
  objectiveState() { return { camps: this.world.camps.map((c) => c.state === 'cleared' ? 1 : 0), cells: this.world.cells.map((c) => c.freed ? 1 : 0) }; }
  applyObjectiveState(s) {
    s.camps?.forEach((v, i) => { if (v) this.applyObjective({ k: 'camp', id: i }); });
    s.cells?.forEach((v, i) => { if (v) this.applyObjective({ k: 'cell', id: i }); });
  }
  freeCell(cell, remote = false) {
    if (cell.freed) return;
    cell.freed = true;
    const it = this.world.interactables.find((i) => i.cell === cell); if (it) it.enabled = false;
    this.fx.burst(cell.prop.pos.clone().add(new THREE.Vector3(0, 1.5, 0)), 0xffb85a, 40, 8);
    this.combat.flashPortal(cell.rig.root.position.clone(), 0);
    this.world.root.remove(cell.rig.root);
    this.audio.play('keycard');
    this.quests.onAllyRescued(cell.allyId);
    this.ui.announce(`${CHARACTERS[cell.allyId].name} rescued!`, 'Now playable from the Wake Lantern');
    if (!remote && this.coop.active) this.coop.send('obj', { k: 'cell', id: cell.id });
  }
  checkBossTrigger() {
    const w = this.world, a = w.bossArena;
    if (!this.isAuthority || !a || a.triggered || this.run.bossDefeated) return;
    if (!this.campsDone() || (w.cells.length && !w.cells.every((c) => c.freed))) return;
    if (!this.party.some((p) => p.canAct && Math.hypot(p.pos.x - a.pos.x, p.pos.z - a.pos.z) < a.radius + 2)) return;
    a.triggered = true;
    this.enemies.spawnBoss(this.run.bossType, a.pos.clone(), { arenaR: a.radius - 2 });
  }
  onBossSpawned(boss, puppet = false) {
    this.world.bossArena && (this.world.bossArena.triggered = true);
    this.cinema.boss(boss); this.fun.sayT = 0; setTimeout(() => this.fun.chat('boss'), 4200);
    this.music.setIntensity(2);
  }
  onBossDefeated(boss, remote = false) {
    if (this.bossHandled) return;
    this.bossHandled = true;
    this.run.bossDefeated = true;
    this.music.setIntensity(1);
    const w = this.world, a = w.bossArena;
    const at = boss?.parts?.[0]?.pos?.clone() || a.pos.clone();
    at.y = w.heightAt(at.x, at.z);
    this.ui.announce('REALM BOSS DEFEATED!', this.run.mode === 'story' ? (STORY[this.run.chapter].post ? (STORY[this.run.chapter].keycard ? 'Grab the postmark' : 'The letter is yours') : STORY[this.run.chapter].keycard ? 'Grab the Spire Key' : 'The spire goes quiet') : this.run.mode === 'bounty' ? 'Bounty complete — take the exit rift to collect' : 'Rift Compass charged — go deeper or bank your loot');
    this.audio.play('victory');
    this.shake(1.2, at); this.cinema.bossKill(at.clone().add(new THREE.Vector3(0, 2, 0)));
    // shared loot: every peer rolls its own boss drop
    const rng = makeRng((this.run.seed ^ 0xb055) >>> 0);
    const loot = rollLoot(rng, { luck: this.localPlayer.stats.luck, depth: this.run.depth, boss: true });
    this.grantLoot(loot, at);
    this.addXp(220 + (this.run.mode === 'story' ? this.run.chapter * 40 : this.run.mode === 'bounty' ? this.run.bounty.minLevel * 35 : this.run.depth * 25));
    if (this.run.mode === 'bounty') {
      const bt = this.run.bounty, sv = this.save.data;
      sv.bounties = sv.bounties || {}; sv.bounties[bt.id] = (sv.bounties[bt.id] || 0) + 1;
      this.grantLoot({ items: [], glints: bt.glints, parts: 4, health: 1, starseed: bt.seeds }, at);
      this.toast(`Bounty reward: ${bt.glints} Glints${bt.seeds ? ` and ${bt.seeds} Star Seed${bt.seeds > 1 ? 's' : ''}` : ''}`, '#ffd040');
      this.save.save();
    }
    if (this.run.mode === 'daily') this.fun.dailyDone();
    this.localPlayer.mood('joy', 4);
    if (this.run.mode === 'story') {
      const ch = STORY[this.run.chapter];
      if (ch.keycard) w.spawnPickup('keycard', at.clone().add(new THREE.Vector3(0, 1, 0)), 1);
      else { this.quests.onBossDefeated(this.run); this.ui.victoryText = ch.end; setTimeout(() => this.state === 'play' && this.ui.openScreen('victory'), 3500); }
    }
    w.openExitPortal(a.pos.clone().add(new THREE.Vector3(0, 0, -6)));
    const exit = w.interactables.find((i) => i.id === 'exitportal');
    if (exit && this.run.mode !== 'endless') exit.label = 'Enter the Rift — Return to the Yard';
    if (this.coop.active && this.coop.isHost && !remote) this.coop.send('bossdown', {});
  }

  /* ---------------- loot / pickups ---------------- */
  addItem(item) {
    if (this.run.active) this.run.backpack.push(item); else this.save.data.stash.push(item);
    const r = RARITIES[item.rarity]; this.fun.onLoot(item);
    this.toast(`Loot: ${itemName(item)}`, r.color);
  }
  grantLoot(loot, pos) {
    for (const it of loot.items) this.addItem(it);
    if (loot.glints) { const coins = Math.min(8, Math.ceil(loot.glints / 10)); for (let i = 0; i < coins; i++) this.world.spawnPickup('glints', pos, Math.ceil(loot.glints / coins)); }
    for (let i = 0; i < loot.parts; i++) this.world.spawnPickup('parts', pos, 1);
    if (loot.health) this.world.spawnPickup('health', pos, 25);
    if (loot.starseed) this.world.spawnPickup('starseed', pos, loot.starseed);
  }
  openChest(chest, remote = false) {
    if (!remote) this.localPlayer?.mood('wow', 1);
    if (!remote) this.addXp(10);
    if (chest.opened) return;
    this.world.openChestVisual(chest);
    this.audio.play('chest', { pos: chest.pos });
    const rng = makeRng(Math.floor(Math.random() * 1e9));
    const loot = rollLoot(rng, { luck: this.localPlayer.stats.luck, depth: this.run.depth || 1, bonus: chest.bonus });
    this.grantLoot(loot, chest.pos.clone().add(new THREE.Vector3(0, 1, 0)));
    this.run.stats.chests++;
    if (!remote && this.coop.active) this.coop.send('chest', { id: chest.id, seed: this.run.seed });
  }
  onPickup(kind, amount, pos) {
    const s = this.save.data, p = this.localPlayer;
    this.fun.petXp(kind === 'starseed' ? 5 : 1); if (kind === 'glints') { amount = Math.round(amount * (this.fun.mods.glints || 1));
      s.glints += amount; this.run.stats.glints += amount; this.audio.play('coin'); this.damageNumber(p.center(), amount, { color: '#ffd040', prefix: '+🪙' }); }
    else if (kind === 'parts') { s.parts += amount; this.run.stats.parts += amount; this.audio.play('pickup'); this.damageNumber(p.center(), amount, { color: '#c8d0d8', prefix: '+⚙' }); }
    else if (kind === 'health') { p.heal(amount); this.audio.play('heal'); }
    else if (kind === 'starseed') { s.starSeeds += amount; this.run.stats.starSeeds += amount; this.audio.play('keycard'); this.ui.announce('Star Seed!', 'Spend Star Seeds at the Wake Lantern to unlock characters'); }
    else if (kind === 'keycard') {
      this.run.keycardCollected = true;
      this.quests.onBossDefeated(this.run);
      this.audio.play('keycard');
      const ch = STORY[this.run.chapter];
      this.ui.announce(`${ch.keycard} acquired!`, ch.post ? 'Head home to continue' : `${this.quests.keys}/4 Spire Keys — head home to continue`);
    }
    this.save.saveSoon();
  }
  onPropBroken(prop, byLocal) {
    this.run.stats.props++;
    if (byLocal && this.coop.active) this.coop.send('prop', { id: prop.id, seed: this.run.seed });
  }
  /** Abilities and gear are earned by level: the dodge is yours from the start, the rest unlock as you level up. */
  abilityUnlocked(key) { return (this.save.data.level || 1) >= (ABILITY_UNLOCKS[key] || 1); }
  playerLevel() { return this.save.data.level || 1; }
  addXp(amount, at = null) {
    const s = this.save.data;
    if (s.level >= MAX_LEVEL) return;
    amount = Math.max(1, Math.round(amount));
    s.xp += amount;
    if (at) this.damageNumber(at, amount, { color: '#7fd8ff', prefix: '+' });
    let up = false;
    while (s.level < MAX_LEVEL && s.xp >= xpToNext(s.level)) { s.xp -= xpToNext(s.level); s.level++; up = true; this.onLevelUp(s.level); }
    if (s.level >= MAX_LEVEL) s.xp = 0;
    if (up) { this.localPlayer?.setLoadout({}); this.localPlayer && (this.localPlayer.hp = this.localPlayer.stats.maxHp); this.save.saveSoon(); }
  }
  onLevelUp(L) {
    const p = this.localPlayer;
    const gains = [];
    for (const [key, need] of Object.entries(ABILITY_UNLOCKS)) if (need === L && key !== 'dodge') gains.push(key === 'gadget' ? 'Spore Jar' : p.def[key].name);
    if (ABILITY_UNLOCKS.gadget === L) {
      const s = this.save.data;
      if (!p.gadget && !s.stash.some((i) => i.kind === 'gadget')) { const box = makeItem('gadget', 'spore_jar', 0); s.stash.push(box); s.loadout.gadget = box.uid; p.setLoadout({ gadget: box }); }
    }
    this.ui.announce(`LEVEL ${L}!`, gains.length ? `New ability: ${gains.join(', ')}` : 'Health and damage up — check your gear for new unlocks');
    this.audio.play('keycard'); this.save.save();
  }
  onEnemyKilled(e, killer) {
    this.save.data.stats.kills++; this.run.stats.kills++;
    this.addXp((Math.round(e.def.hp / 7) + 3) * (e.elite ? 2.5 : 1));
    this.fun.onKill(e); this.world.dropLoot(e.pos, e.def.drops);
    if (Math.random() < 0.025 * (this.localPlayer?.stats.luck || 1) * (e.elite ? 4 : 1)) {
      const loot = rollLoot(makeRng(Math.floor(Math.random() * 1e9)), { luck: this.localPlayer.stats.luck, depth: this.run.depth, items: 1 });
      for (const it of loot.items) this.addItem(it);
    }
    if (this.coop.active && this.coop.isHost) this.coop.send('ekill', { id: e.id, p: vArr(e.pos), t: e.type });
  }

  /* ---------------- death / revive / relight ---------------- */
  onPlayerDowned(p) {
    const others = this.party.filter((m) => m !== p && m.canAct);
    p.setDowned(others.length ? 25 : 0.6);
    if (p === this.localPlayer) this.ui.announce(others.length ? 'DOWNED!' : 'YOU DIED', others.length ? 'Hold on — a teammate can revive you' : 'Your lantern is going out…');
    else this.toast(`${p.kind === 'remote' ? p.name : p.def.name} is down! Revive them!`, '#ff6a6a');
  }
  onPlayerBledOut(p) { p.downed = false; p.dead = true; p.root.visible = false; }
  checkWipe() {
    if (this.world.kind !== 'dimension' || this.state !== 'play') return;
    const members = this.party;
    if (!members.length || members.some((m) => m.canAct)) return;
    if (members.some((m) => m.downed && m.downT > 0 && members.some((o) => o !== m && o.canAct))) return;
    if (this.coop.active && !this.coop.isHost) return; // host decides
    this.relight();
  }
  relight() {
    const s = this.save.data;
    s.stats.deaths++;
    const p = this.localPlayer;
    const lost = this.run.backpack.length + [...p.weapons, p.gadget, p.armor].filter((it) => it && !it.signature && !s.stash.some((x) => x.uid === it.uid)).length;
    this._phoenix = { depth: this.run.depth, kills: this.run.stats.kills, glints: this.run.stats.glints, starSeeds: this.run.stats.starSeeds, lost };
    this.returnToHub({ banked: false, phoenix: true });
  }

  /* ---------------- multiplayer parties (own save slot) ---------------- */
  get solo() { return this._solo || this.save; }
  /** The party starts: switch to its private save slot, link up and go to the Lantern Yard. */
  beginPartySession(p) {
    this.audio.init();
    this.ui.closeAll();
    this._solo = this.save; this._solo.save();
    this.save = new SaveManager('rrom_party_' + p.id, this._solo.data.settings);
    this.save.save();
    this.dropLocalPlayer();
    this.run.reset(); this.pendingMission = null;
    this.coop.connect({ mode: 'peer', room: p.id, name: this.save.data.settings.playerName, rtc: false, transport: this.mp.transportFactory() })
      .catch((e) => this.toast('Party link failed: ' + e.message, '#ff6a6a'))
      .then(() => { this.enterHub(); this.toast(`Party "${p.name}" — progress here is saved only with this group.`, '#6cff4c'); });
  }
  endPartySession() {
    if (this._solo) { this.save.save(); this.save = this._solo; this._solo = null; }
    this.dropLocalPlayer();
    this.removeRemoteParty();
    this.run.reset(); this.combat.clear(); this.enemies.clear(); this.audio.stopAllLoops();
    this.previewCharacter(this.save.data.selectedChar);
    this.toTitle();
  }
  dropLocalPlayer() { if (this.localPlayer) { this.localPlayer.dispose(); this.party = this.party.filter((p) => p !== this.localPlayer); this.localPlayer = null; } for (const b of this.party.filter((m) => m.isBot && m.kind !== 'remote')) { b.dispose(); this.brains.delete(b); } this.party = this.party.filter((m) => !m.isBot || m.kind === 'remote'); }
  onInvitesChanged() {
    const el = document.getElementById('invite-pop'); if (!el) return;
    const inv = this.mp.invites;
    const show = inv.length > 0 && this.state === 'title';
    el.classList.toggle('hidden', !show);
    if (inv.length && this.state !== 'title') this.toast(`${inv[0].from} invited you to a party — open Multiplayer from the title screen.`, '#6cff4c');
    if (show) el.innerHTML = `<b>${esc(inv[0].from)}</b> invited you to <b>${esc(inv[0].partyName || 'a party')}</b><div class="row"><button class="focusable primary" data-cmd="mpAccept">Join</button><button class="focusable" data-cmd="mpDecline">Decline</button></div>`;
    if (this.ui.isOpen('mp')) this.ui.render('mp');
  }
  checkJoinLink() {
    const code = cleanCode(new URLSearchParams(location.search).get('join'));
    if (code.length !== 6) return;
    history.replaceState(null, '', location.pathname);
    this.openMultiplayer().then(() => { const err = this.mp.joinHost(code); if (err) this.toast(err, '#ffb030'); });
  }
  async openMultiplayer() { this.ui.openScreen('mp'); await this.mp.start(); }

  /* ---------------- co-op glue ---------------- */
  ownedPartyStates() { return this.party.filter((p) => p.kind !== 'remote').map((p) => p.getNetState()); }
  applyRemoteParty(peer, d) {
    const same = d.s === this.sceneKey();
    const seen = new Set();
    for (const st of d.l) {
      const key = peer + ':' + st.id;
      seen.add(key);
      let p = this.remote.get(key);
      if (!same) { if (p) this.removeRemote(key); continue; }
      if (!p || p.charId !== st.c) {
        if (p) this.removeRemote(key);
        p = new Player(this, { kind: 'remote', charId: st.c, name: st.n, netId: st.id, owner: peer });
        p.isBot = !!st.b;
        this.remote.set(key, p); this.party.push(p);
        this.onCoopChanged();
      }
      p.applyNetState(st);
    }
    for (const [key] of this.remote) if (key.startsWith(peer + ':') && !seen.has(key)) this.removeRemote(key);
  }
  removeRemote(key) { const p = this.remote.get(key); if (!p) return; p.dispose(); this.remote.delete(key); this.party = this.party.filter((m) => m !== p); }
  removeRemoteParty(peer = null) { for (const key of [...this.remote.keys()]) if (!peer || key.startsWith(peer + ':')) this.removeRemote(key); }
  onCoopChanged() {
    if (this.ui.isOpen('coop')) this.ui.render('coop');
    if (this.localPlayer && this.state === 'play') {
      const wantBots = !(this.coop.active && !this.coop.isHost);
      const botCount = this.party.filter((p) => p.isBot && p.kind !== 'remote').length;
      const humans = 1 + new Set([...this.remote.values()].filter((p) => !p.isBot).map((p) => p.owner)).size;
      const target = wantBots ? clamp(this.save.data.settings.bots, 0, 4 - humans) : 0;
      if (botCount !== target) this.refreshBots();
    }
  }
  remoteFx(d) {
    if (d.sk && d.sk !== this.sceneKey()) return;
    if (d.k === 'melee') this.combat.arcVisual(new THREE.Vector3(...d.p), d.y, d.r, d.a, d.c, d.h);
    else if (d.k === 'beam') { const b = this.combat.createBeam(d.c); this.combat.updateBeam(b, new THREE.Vector3(...d.a), new THREE.Vector3(...d.b)); setTimeout(() => this.combat.removeBeam(b), 110); }
    else if (d.k === 'gadget') {
      const pos = new THREE.Vector3(...d.p);
      this.fx.burst(pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xffb85a, 16, 5);
      if (d.id === 'sand_dial' && this.isAuthority) { const owner = [...this.remote.values()].find((p) => p.pos.distanceTo(pos) < 3); if (owner) this.combat.addTimeZone(owner, 14, 6); }
      if (d.id === 'spore_jar') this.audio.play('sporeling', { pos });
    } else if (d.k === 'ability') this.fx.burst(new THREE.Vector3(...d.p).add(new THREE.Vector3(0, 1, 0)), 0xffffff, 12, 5);
  }

  /** Screen and sound mood from the hero's condition: low health drains colour, tightens the vignette and muffles the world. */
  updateMood(dt, p) {
    const hp = p.hp / p.stats.maxHp, low = this.state === 'play' && this.world.kind === 'dimension' ? clamp((0.36 - hp) / 0.36, 0, 1) : 0, fx = this.post.fx;
    this.lowK = damp(this.lowK || 0, p.downed || p.dead ? 1 : low, 4, dt);
    const beat = Math.pow(Math.max(0, Math.sin(this.time * (5 + this.lowK * 2.5))), 6);
    fx.danger = this.lowK * (0.55 + 0.35 * beat); fx.saturation = 1 - this.lowK * 0.5;
    this.audio.setMood(this.lowK); this.audio.tickAmbience(dt);
    // the score follows the fight
    let near = 0; for (const e of this.enemies.list) if (e.aggro && e.hp > 0 && e.pos.distanceToSquared(p.pos) < 1600) near++;
    const want = Math.min(1, near / 3); this.music.heat = damp(this.music.heat, want, want > this.music.heat ? 2 : 0.35, dt);
  }
  /** The local player's shot or swing connected. */
  onHit(target, amount, opts = {}) {
    const killed = target.hp <= 0;
    this.ui.hitmarker(killed ? 'kill' : opts.crit ? 'crit' : '');
    this.audio.play(killed ? 'killTick' : 'hitTick', { pitch: opts.crit ? 1.35 : 1 });
    if (opts.melee) { this.cinema.hitstop(opts.heavy ? 0.085 : 0.045); this.shake(opts.heavy ? 0.42 : 0.2); }
    if (killed && !target.isBoss) { if (target.elite) { this.cinema.hitstop(0.1); this.shake(0.4); } else if (opts.crit) this.cinema.hitstop(0.05); }
  }

  /* ---------------- feedback helpers ---------------- */
  say(text, anchor, color) { this.ui.say(text, anchor, color); }
  damageNumber(pos, amount, opts = {}) { if (amount > 0) this.ui.number(pos, amount, opts); if (opts.crit) this.audio.play('crit'); }
  announce(t, s) { this.ui.announce(t, s); }
  toast(t, c) { this.ui.toast(t, c); }
  shake(a, pos = null) {
    let k = a;
    if (pos && this.localPlayer) k *= 1 / (1 + Math.pow(this.localPlayer.pos.distanceTo(pos) / 16, 2));
    k *= this.save.data.settings.shake ?? 1;
    this.shakeAmt = Math.min(1.5, Math.max(this.shakeAmt, k));
  }

  /* ---------------- inventory / upgrades / characters ---------------- */
  inventoryView() {
    const p = this.localPlayer, s = this.save.data;
    const equipped = new Set([...p.weapons.map((w) => w.uid), p.gadget?.uid, p.armor?.uid]);
    const items = this.run.active ? this.run.backpack : s.stash.filter((i) => !equipped.has(i.uid));
    return { inRun: this.run.active, weapons: p.weapons, gadget: p.gadget, armor: p.armor, items };
  }
  findItem(uid) {
    const p = this.localPlayer;
    return [...p.weapons, p.gadget, p.armor, ...this.run.backpack, ...this.save.data.stash].find((i) => i && i.uid === uid) || null;
  }
  takeFromList(uid) {
    const list = this.run.active ? this.run.backpack : null;
    if (list) { const i = list.findIndex((x) => x.uid === uid); if (i >= 0) return list.splice(i, 1)[0]; }
    return this.save.data.stash.find((x) => x.uid === uid) || null;
  }
  returnToList(item) { if (!item || item.signature) return; if (this.run.active) { if (!this.save.data.stash.some((x) => x.uid === item.uid)) this.run.backpack.push(item); } }
  invEquip(uid) {
    const p = this.localPlayer;
    const peek = this.findItem(uid);
    if (peek && itemReqLevel(peek) > this.playerLevel()) { this.toast(`Needs level ${itemReqLevel(peek)} (you are ${this.playerLevel()})`, '#ff6a6a'); this.audio.play('swap'); return; }
    const item = this.takeFromList(uid);
    if (!item) return;
    const st = this.ui.invState;
    const lo = { weapons: [...p.weapons], gadget: p.gadget, armor: p.armor };
    if (item.kind === 'weapon') {
      let i = st.slot;
      if (lo.weapons[i]?.signature) i = lo.weapons.length < 4 ? lo.weapons.length : (i + 1) % 4;
      if (i >= lo.weapons.length) lo.weapons.push(item); else { this.returnToList(lo.weapons[i]); lo.weapons[i] = item; }
    } else if (item.kind === 'gadget') { this.returnToList(lo.gadget); lo.gadget = item; }
    else { this.returnToList(lo.armor); lo.armor = item; }
    p.weapons = lo.weapons; p.setLoadout(lo);
    this.syncLoadoutSave();
    this.audio.play('swap'); this.ui.render('inventory');
  }
  invUnequip(slot) {
    const p = this.localPlayer;
    if (slot === 'gadget' && p.gadget) { this.returnToList(p.gadget); p.setLoadout({ gadget: null }); }
    else if (slot === 'armor' && p.armor) { this.returnToList(p.armor); p.setLoadout({ armor: null }); }
    else if (typeof slot === 'number') {
      const w = p.weapons[slot];
      if (!w || w.signature || p.weapons.length <= 1) return;
      this.returnToList(w); p.weapons.splice(slot, 1); p.setLoadout({});
    }
    this.syncLoadoutSave(); this.ui.render('inventory');
  }
  invScrap(uid) {
    const s = this.save.data;
    let item = null;
    if (this.run.active) { const i = this.run.backpack.findIndex((x) => x.uid === uid); if (i >= 0) item = this.run.backpack.splice(i, 1)[0]; }
    if (!item) { const i = s.stash.findIndex((x) => x.uid === uid); if (i >= 0) item = s.stash.splice(i, 1)[0]; }
    if (!item) return;
    s.parts += scrapValue(item);
    this.toast(`Scrapped ${itemName(item)} → ${scrapValue(item)} parts`, '#c8d0d8');
    this.audio.play('shatter');
    this.save.save(); this.ui.invState.detail = null; this.ui.render('inventory');
  }
  syncLoadoutSave() {
    if (this.run.active) return;
    const p = this.localPlayer, s = this.save.data;
    s.loadout = { weapons: p.weapons.filter((w) => !w.signature).map((w) => w.uid), gadget: p.gadget?.uid || null, armor: p.armor?.uid || null };
    this.save.save();
  }
  upgradeList() {
    const up = this.save.data.upgrades;
    const base = [
      { key: 'hp', name: 'Hearty Gourd Stew', desc: '+10% max health', max: 10, c: 40 },
      { key: 'damage', name: 'Hand-Cut Focus Crystal', desc: '+8% damage with everything', max: 10, c: 50 },
      { key: 'cooldown', name: 'Kiln-Fired Battery', desc: '-5% ability & gadget cooldowns', max: 8, c: 65 },
      { key: 'luck', name: 'Barnaby\'s Spare Dice', desc: '+0.15 luck (better loot, bigger magnet)', max: 6, c: 80 },
    ].map((u) => ({ ...u, level: up[u.key], cost: Math.round(u.c * Math.pow(up[u.key] + 1, 1.25)), parts: Math.floor(up[u.key] / 2) }));
    const weapons = LOOT_WEAPONS.map((id) => { const lvl = up.weapons[id] || 0; return { key: 'w:' + id, name: `Workbench: ${id.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}`, desc: '+10% damage for this weapon type', max: 5, level: lvl, cost: 80 * (lvl + 1), parts: 2 * (lvl + 1) }; });
    return [...base, ...weapons];
  }
  buyUpgrade(key) {
    const u = this.upgradeList().find((x) => x.key === key);
    const s = this.save.data;
    if (!u || u.level >= u.max || s.glints < u.cost || s.parts < u.parts) return;
    s.glints -= u.cost; s.parts -= u.parts;
    if (key.startsWith('w:')) s.upgrades.weapons[key.slice(2)] = u.level + 1; else s.upgrades[key]++;
    this.localPlayer.setLoadout({});
    this.audio.play('chest'); this.toast(`Upgraded ${u.name} → Lv ${u.level + 1}`, '#6cff4c');
    this.save.save(); this.ui.render('upgrades');
  }
  selectCharacter(id) {
    const s = this.save.data;
    if (!s.unlocked[id]) {
      const cost = CHARACTERS[id].unlock?.seeds || 0;
      if (s.starSeeds < cost) { this.toast('Not enough Star Seeds!', '#ff6a6a'); return; }
      s.starSeeds -= cost; s.unlocked[id] = true;
      this.toast(`${CHARACTERS[id].name} unlocked!`, '#6cff4c'); this.audio.play('keycard');
    }
    s.selectedChar = id; this.save.save();
    if (this.state === 'play' && this.localPlayer && this.localPlayer.charId !== id) {
      const pos = this.localPlayer.pos.clone();
      this.ensureParty();
      this.localPlayer.pos.copy(pos); this.localPlayer.syncRoot();
      this.fx.smoke(pos.clone(), 16, 0xffe2b0, 1); this.audio.play('phoenix');
    }
    this.ui.render('chars', { focus: id });
  }

  /* ---------------- UI commands ---------------- */
  /** Yes/No pop-up for anything that spends or destroys something. */
  confirm(opts, onYes) { this._confirmFn = onYes; this.audio.play('uiMove'); this.ui.openScreen('confirm', opts); }
  uiCommand(cmd, arg, el) {
    const ui = this.ui, s = this.save.data;
    switch (cmd) {
      case 'play': this.audio.init(); this.enterHub(); break;
      case 'chars': ui.openScreen('chars'); break;
      case 'coop': ui.openScreen('coop'); break;
      case 'mp': if (this.state === 'play' && !this.mp.inParty) { this.toast('Save & Quit to the title screen to start multiplayer.', '#ffb030'); break; } this.openMultiplayer(); break;
      case 'mpRetry': this.mp.status = 'off'; this.mp.start(); break;
      case 'mpCreate': { const e = this.mp.createParty(); if (e) this.toast(e, '#ffb030'); break; }
      case 'mpContinue': { const e = this.mp.createParty({ partyId: arg, name: this.solo.data.mp.parties[arg]?.name }); if (e) this.toast(e, '#ffb030'); break; }
      case 'mpForget': delete this.solo.data.mp.parties[arg]; this.solo.save(); ui.render('mp'); break;
      case 'mpAdd': { const v = document.getElementById('mp-add'); const e = this.mp.addFriend(v.value); if (e) this.toast(e, '#ffb030'); else { v.value = ''; ui.render('mp'); } break; }
      case 'mpRemove': this.mp.removeFriend(arg); ui.render('mp'); break;
      case 'mpInvite': this.mp.invite(arg); break;
      case 'mpJoinFriend': { const e = this.mp.joinHost(arg); if (e) this.toast(e, '#ffb030'); break; }
      case 'mpJoin': { const e = this.mp.joinHost(document.getElementById('mp-join').value); if (e) this.toast(e, '#ffb030'); break; }
      case 'mpStart': this.mp.startParty(); break;
      case 'mpLeave': this.mp.leave(); break;
      case 'mpKick': this.mp.kick(arg); break;
      case 'mpAccept': this.mp.acceptInvite(0); ui.openScreen('mp'); break;
      case 'mpDecline': this.mp.declineInvite(0); break;
      case 'mpCopy': navigator.clipboard?.writeText(this.mp.code).then(() => this.toast('Friend code copied', '#6cff4c'), () => this.toast('Your code: ' + this.mp.code, '#6cff4c')); break;
      case 'mpLink': { const u = `${location.origin}${location.pathname}?join=${this.mp.code}`; navigator.clipboard?.writeText(u).then(() => this.toast('Join link copied — friends who open it join your lobby while you host.', '#6cff4c'), () => this.toast(u, '#6cff4c')); break; }
      case 'settings': ui.openScreen('settings'); break;
      case 'controls': ui.openScreen('controls'); break;
      case 'quests': ui.openScreen('quests'); break;
      case 'inventory': ui.openScreen('inventory'); break;
      case 'back': if (performance.now() < this.blockBackUntil) return; if (ui.top() === 'title') return; if (ui.top() === 'mp' && this.mp.inParty && !this.mp.party.started) this.mp.leave(); ui.closeScreen(); break;
      case 'resume': ui.closeAll(); break;
      case 'home': this.goHome(el); break;
      case 'saveQuit': this.saveAndQuit(); break;
      case 'continueRun': this.continueRun(); break;
      case 'hover':
        if (arg.startsWith('char:')) ui.renderCharDetail(arg.slice(5));
        else if (arg.startsWith('item:')) { ui.invState.detail = arg.slice(5); ui.renderItemDetail(ui.invState.detail); }
        break;
      case 'charPick': ui.renderCharDetail(arg); if (s.unlocked[arg]) this.selectCharacter(arg); break;
      case 'charConfirm': { const id = arg || ui.charFocus, ch = CHARACTERS[id]; if (!s.unlocked[id] && ch?.unlock?.seeds) { this.confirm({ title: `Unlock ${ch.name}?`, body: `Costs 🌱 <b>${ch.unlock.seeds}</b> Star Seeds (you have ${s.starSeeds}).`, yes: 'Yes, unlock', no: 'No' }, () => this.selectCharacter(id)); } else this.selectCharacter(id); break; }
      case 'invSlot': { const i = +arg; if (ui.invState.slot === i && this.localPlayer.weapons[i]) this.invUnequip(i); else { ui.invState.slot = i; ui.render('inventory'); } break; }
      case 'invEquip': this.invEquip(arg); break;
      case 'invUnequip': this.invUnequip(arg); break;
      case 'invScrap': { const it = this.findItem(arg); if (!it) break; this.confirm({ title: 'Scrap this item?', body: `Scrap <b>${esc(itemName(it))}</b> for <b>${scrapValue(it)} parts</b>? This can't be undone.`, yes: 'Yes, scrap it', no: 'No, keep it', danger: true }, () => this.invScrap(arg)); break; }
      case 'confirmYes': { const fn = this._confirmFn; this._confirmFn = null; ui.closeScreen(); if (fn) fn(); break; }
      case 'confirmNo': this._confirmFn = null; ui.closeScreen(); break;
      case 'buyUpgrade': { const u = this.upgradeList().find((x) => x.key === arg); if (!u) break; this.confirm({ title: 'Buy this upgrade?', body: `<b>${esc(u.name)}</b> → Lv ${u.level + 1}<br>Cost: 🪙 <b>${u.cost}</b>${u.parts ? ` and ⚙ <b>${u.parts}</b>` : ''}`, yes: 'Yes, buy it', no: 'No' }, () => this.buyUpgrade(arg)); break; }
      case 'startStory': ui.closeAll(); this.armMission('story', +arg); break;
      case 'startBounty': { const bt = BOUNTIES[+arg]; if (bt && this.playerLevel() >= bt.minLevel) { ui.closeAll(); this.armMission('bounty', +arg); } else this.toast(`Needs level ${bt?.minLevel}`, '#ff6a6a'); break; }
      case 'startDaily': ui.closeAll(); this.armMission('daily', clamp(Math.ceil(this.playerLevel() / 5), 1, 5)); break;
      case 'emote': this.fun.emote(arg); break;
      case 'card': this.fun.cardCmd(arg); break;
      case 'funTab': this.fun.tab = arg; ui.render('fun'); break;
      case 'funPick': this.fun.choose(...arg.split(':')); break;
      case 'startEndless': ui.closeAll(); this.armMission('endless', 0); break;
      case 'coopMode': s.settings.coopMode = arg; this.save.save(); ui.render('coop'); break;
      case 'coopConnect': this.connectCoop(); break;
      case 'coopDisconnect': this.coop.disconnect(); this.refreshBotsIfPlaying(); ui.render('coop'); break;
      case 'genRoom': s.settings.coopRoom = 'wren-' + Math.random().toString(36).slice(2, 7); this.save.save(); ui.render('coop'); break;
      case 'botsMinus': s.settings.bots = clamp(s.settings.bots - 1, 0, 3); this.save.save(); this.refreshBotsIfPlaying(); ui.render(ui.top()); break;
      case 'botsPlus': s.settings.bots = clamp(s.settings.bots + 1, 0, 3); this.save.save(); this.refreshBotsIfPlaying(); ui.render(ui.top()); break;
      case 'settingsTab': ui.setSettingsTab(arg); break;
      case 'resetSettings': { const keep = ['playerName', 'coopMode', 'coopUrl', 'coopRoom', 'coopRtc', 'soloDefault', 'bots', 'touchLayout']; const d = this.save.defaults().settings, cur = this.save.data.settings; for (const k of Object.keys(d)) if (!keep.includes(k)) cur[k] = d[k]; this.applyAllSettings(); this.save.save(); ui.render('settings'); this.toast('Settings reset to defaults.', '#6cff4c'); break; }
      case 'exportSave': this.exportSave(); break;
      case 'importSave': document.getElementById('import-file').click(); break;
      case 'editLayout': ui.closeAll(); this.touchLayout.enter(); break;
      case 'quality': s.settings.quality = QUALITY_ORDER[(QUALITY_ORDER.indexOf(s.settings.quality) + 1) % QUALITY_ORDER.length]; this.applyQuality(); this.applyAllSettings(); this.save.save(); ui.render('settings'); break;
      case 'resetSave':
        if (el && el.dataset.confirm !== '1') { el.dataset.confirm = '1'; el.textContent = 'Press again to ERASE everything'; return; }
        this.save.reset(); location.reload(); break;
      case 'phoenixContinue': case 'victoryContinue': ui.closeAll(); if (cmd === 'victoryContinue' && this.run.active) this.returnToHub({ banked: true }); break;
      case 'setting': this.applySetting(arg, el); break;
      case 'tab': if (ui.top() === 'settings') ui.cycleSettingsTab(arg); break;
    }
  }
  /** Snapshot the current run (dimension seed, depth, backpack, gear) so it can be continued later. */
  suspendRun() {
    const s = this.save.data, p = this.localPlayer;
    if (!this.run.active || this.world.kind !== 'dimension' || !p || (this.coop.active && !this.coop.isHost)) return false;
    s.suspendedRun = {
      spec: this.run.spec(), backpack: this.run.backpack.slice(), stats: { ...this.run.stats },
      loadout: { weapons: p.weapons.filter((w) => !w.signature), gadget: p.gadget, armor: p.armor },
      dimName: this.world.dim.name, savedAt: Date.now(),
    };
    return true;
  }
  continueRun() {
    const r = this.save.data.suspendedRun;
    if (!r) return;
    if (this.coop.active && !this.coop.isHost) { this.toast('Only the host can continue a run.', '#ffb030'); return; }
    this.save.data.suspendedRun = null;
    this.audio.init();
    this.ui.closeAll();
    this.run.reset(); this.run.applySpec(r.spec);
    this.run.backpack = r.backpack || []; Object.assign(this.run.stats, r.stats || {});
    this.ensureParty();
    this.localPlayer.weapons = [];
    this.localPlayer.setLoadout({ weapons: r.loadout.weapons, gadget: r.loadout.gadget, armor: r.loadout.armor });
    this.save.save();
    this.enterDimension(r.spec);
  }
  saveAndQuit() {
    const kept = this.suspendRun();
    if (this.run.active) { this.loseRunLoot(); this.run.active = false; } // the run lives on in the save, not in the Yard
    this.combat.clear(); this.enemies.clear(); this.audio.stopAllLoops();
    this.save.save();
    if (this.mp.inParty) this.mp.leave();
    this.toTitle();
    this.toast(kept ? 'Game saved — choose Continue Run to pick up where you left off.' : 'Game saved.', '#6cff4c');
  }
  goHome(el) {
    if (this.world.kind === 'hub') { this.ui.closeAll(); this.placeParty(this.world.spawn); return; }
    if (this.coop.active && !this.coop.isHost) { this.toast('Only the host can take the party home.', '#ffb030'); return; }
    if (el && el.dataset.confirm !== '1') { el.dataset.confirm = '1'; el.textContent = "Press again — this run's loot will be lost"; return; }
    this.ui.closeAll();
    this.returnToHub({ banked: false });
  }
  returnToHubSilently() {
    if (this.run.active) this.loseRunLoot();
    this.run.active = false;
    this.combat.clear(); this.enemies.clear(); this.audio.stopAllLoops();
  }
  refreshBotsIfPlaying() { if (this.state === 'play' && this.localPlayer) { this.refreshBots(); for (const b of this.party.filter((m) => m.isBot)) { b.pos.copy(this.localPlayer.pos).add(new THREE.Vector3(Math.random() * 4 - 2, 0, Math.random() * 4 - 2)); b.pos.y = this.world.heightAt(b.pos.x, b.pos.z); } } }
  applySetting(key, el) {
    const s = this.save.data.settings;
    if (el.type === 'range') s[key] = parseFloat(el.value);
    else if (el.type === 'checkbox') s[key] = el.checked;
    else if (key === 'coopUrl') s.coopUrl = el.value.trim();
    else if (key === 'coopRoom') s.coopRoom = el.value.trim() || 'lantern';
    else if (key === 'playerName') s.playerName = el.value.trim().slice(0, 18) || 'Player';
    if (key === 'fullscreen') { if (s.fullscreen) this.enterFullscreen(); else if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
    this.applyAllSettings();
    this.ui.syncSettingValues?.();
    this.save.saveSoon();
  }
  /** Push every saved setting into the live game (audio, camera, HUD, input, rendering). */
  applyAllSettings() {
    const s = this.save.data.settings, root = document.documentElement.style, cl = document.body.classList;
    this.audio.setVolumes({ master: s.master, music: s.music, sfx: s.sfx ?? 0.9 });
    this.input.sensitivity = s.sens; this.input.invertY = s.invertY;
    this.input.touchSens = s.touchSens ?? 1; this.input.stickScale = s.stickSize ?? 1;
    root.setProperty('--stick-scale', String(s.stickSize ?? 1));
    root.setProperty('--hud-scale', String((s.hudScale ?? 0.8) * (matchMedia('(pointer: coarse)').matches ? 0.8 : 1)));
    root.setProperty('--xh-scale', String(s.crosshairSize ?? 1));
    cl.toggle('no-compass', s.compass === false);
    cl.toggle('no-quest', s.questTracker === false);
    cl.toggle('no-hints', s.hints === false);
    cl.toggle('no-crosshair', s.crosshair === false);
    this.baseFov = s.fov;
    if (this.camera && !this.cinema?.shot) { this.camera.fov = s.fov; this.camera.updateProjectionMatrix(); } // so the slider previews while paused
    if (this.renderer) {
      if (this.renderer.shadowMap.enabled !== s.shadows) { this.renderer.shadowMap.enabled = s.shadows; this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); }
      const pr = Math.min(devicePixelRatio || 1, gfx.pixelRatio) * (s.resolution ?? 1);
      if (Math.abs(this.renderer.getPixelRatio() - pr) > 0.01) { this.renderer.setPixelRatio(pr); this.resize(); }
    }
  }
  exportSave() {
    this.suspendRun?.(); this.save.save();
    const blob = new Blob([localStorage.getItem('rrom_save_v1') || JSON.stringify(this.save.data)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'realm-of-madness-save.json';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    this.toast('Save exported.', '#6cff4c');
  }
  async importSave(file) {
    try {
      const data = JSON.parse(await file.text());
      if (!data || typeof data !== 'object' || !data.settings || !data.story) throw new Error('not a Realm of Madness save');
      localStorage.setItem('rrom_save_v1', JSON.stringify(data)); location.reload();
    } catch (e) { this.toast('Import failed: ' + e.message, '#ff6a6a'); }
  }
  async connectCoop() {
    const s = this.save.data.settings;
    try {
      await this.coop.connect({ mode: s.coopMode, url: s.coopUrl, room: s.coopRoom, name: s.playerName, rtc: s.coopRtc });
    } catch (e) {
      this.toast(`Co-op connection failed: ${e.message}. Is the relay running? (node server/relay.js)`, '#ff6a6a');
    }
    this.ui.render('coop');
  }
  armMission(mode, chapter) {
    if (this.coop.active && !this.coop.isHost) { this.toast('Only the host can choose the mission.', '#ffb030'); return; }
    this.pendingMission = { mode, chapter };
    this.world.setHubPortalOpen(true);
    this.audio.play('portal', { pos: this.world.hubPortal.pos });
    this.ui.announce('Rift open!', mode === 'story' ? STORY[chapter].title : mode === 'bounty' ? `Bounty: ${BOUNTIES[chapter].title}` : mode === 'daily' ? 'Daily Challenge' : 'Endless Run');
  }
  onMenuStateChanged() {
    const playing = this.state === 'play' && !this.ui.stack.length;
    this.input.setGameplayLock(playing && this.input.device === 'keyboard');
    if (playing && this.input.device === 'keyboard' && !this.input.touchCapable) this.input.requestLock(false);
    document.body.classList.toggle('menu-open', this.ui.stack.length > 0);
  }

  /* ---------------- aiming ---------------- */
  computeAim(camPos, dir) {
    const p = this.localPlayer;
    const startDist = camPos.distanceTo(p.center()) * 0.9;
    const origin = camPos.clone().addScaledVector(dir, startDist);
    const hit = this.combat.hitscan(origin, dir, 120, 'party');
    this.aimOnTarget = !!hit?.actor;
    if (hit?.actor) return hit.actor.center().clone();
    // aim assist for controller / touch
    if (this.input.device !== 'keyboard') {
      let best = null, bs = this.input.device === 'touch' ? 0.2 : 0.14;
      for (const t of this.combat.targetsOf('party')) {
        if (t.targetable === false) continue;
        const v = this._tmp.copy(t.center()).sub(camPos);
        const d = v.length(); if (d > 60) continue;
        const ang = Math.acos(clamp(v.dot(dir) / d, -1, 1));
        if (ang < bs) { bs = ang; best = t; }
      }
      if (best) { this.aimOnTarget = true; return best.center().clone(); }
    }
    return hit ? hit.point : origin.addScaledVector(dir, 80);
  }

  /* ---------------- per-frame interaction ---------------- */
  updateInteract(act) {
    const p = this.localPlayer, w = this.world;
    if (p.downed) { this.ui.setPrompt(`Downed! ${p.downT > 0 ? `Bleeding out ${p.downT.toFixed(0)}s — wait for a revive` : ''}`, 'interact', p.reviveProgress); return; }
    if (!p.canAct) { this.ui.setPrompt('Spectating — your team must finish the realm'); return; }
    const downed = this.party.find((m) => m !== p && m.downed && !m.dead && m.pos.distanceTo(p.pos) < 2.6);
    if (downed) { this.ui.setPrompt(`Hold to revive ${downed.kind === 'remote' ? downed.name : downed.def.name}`, 'interact', downed.reviveProgress); return; }
    let best = null, bd = Infinity;
    for (const it of w.interactables) {
      if (!it.enabled) continue;
      const d = Math.hypot(p.pos.x - it.pos.x, p.pos.z - it.pos.z);
      if (d < it.radius && d < bd) { bd = d; best = it; }
    }
    if (!best) { this.ui.setPrompt(null); return; }
    this.ui.setPrompt(best.label);
    if (act.interact) this.interact(best);
  }
  interact(it) {
    switch (it.kind) {
      case 'station': this.ui.openScreen({ upgrades: 'upgrades', inventory: 'inventory', characters: 'chars', coop: 'coop', missions: 'missions' }[it.action]); break;
      case 'hubportal': this.launchPending(); break;
      case 'flavor': { it.n = (it.n ?? Math.floor(Math.random() * it.lines.length)) + 1; this.toast(it.lines[it.n % it.lines.length], '#ffe08a'); this.audio.play('uiSelect'); break; }
      case 'fun': this.fun.interact(it.id); break;
      case 'chest': this.openChest(it.chest); break;
      case 'cell': this.freeCell(it.cell); break;
      case 'exitportal': this.goDeeper(); break;
      case 'homeportal': this.returnToHub({ banked: true }); break;
    }
  }
  launchPending() { if (!this.pendingMission) return; const m = this.pendingMission; this.pendingMission = null; this.startRun(m.mode, m.chapter); }
  objectiveMarkers() {
    const w = this.world, out = [];
    if (w.kind === 'hub') {
      if (w.hubPortal?.open) out.push({ label: '◎', x: w.hubPortal.pos.x, z: w.hubPortal.pos.z, cls: 'portal' });
      else out.push({ label: '⌬', x: 5.2, z: -8.6, cls: 'objective' });
      const rm = this.fun.marker(); if (rm) return [rm];
      if (!w.roomAt(this.localPlayer.pos)) out.push({ label: '⌂', x: -35.7, z: 12, cls: 'camp' });
      return out;
    }
    for (const c of w.camps) if (c.state !== 'cleared') out.push({ label: '◆', x: c.pos.x, z: c.pos.z, cls: 'camp' });
    for (const c of w.cells) if (!c.freed && c.camp.state === 'cleared') out.push({ label: '⛓', x: c.prop.pos.x, z: c.prop.pos.z, cls: 'cell' });
    if (this.campsDone() && !this.run.bossDefeated && w.bossArena) out.push({ label: '☠', x: w.bossArena.pos.x, z: w.bossArena.pos.z, cls: 'boss' });
    if (w.exitPortal) out.push({ label: '◎', x: w.exitPortal.pos.x, z: w.exitPortal.pos.z, cls: 'portal' });
    for (const pk of w.pickups) if (pk.kind === 'keycard') out.push({ label: '🔑', x: pk.pos.x, z: pk.pos.z, cls: 'objective' });
    for (const m of this.party) if (m !== this.localPlayer && m.downed) out.push({ label: '✚', x: m.pos.x, z: m.pos.z, cls: 'downed' });
    return out;
  }

  /* ---------------- main loop ---------------- */
  loop(t) {
    requestAnimationFrame((tt) => this.loop(tt));
    const raw = Math.max(0.0001, (t - this.last) / 1000), dt = Math.min(0.05, raw);
    this.tuneResolution(raw);
    this.env.tick(dt); this.post.update(dt);
    this.last = t;
    this.fps = this.fps * 0.95 + (1 / dt) * 0.05;
    const s = this.input.update(dt);
    const menuWasOpen = this.ui.stack.length > 0;
    if (menuWasOpen && performance.now() >= this.blockBackUntil) this.ui.menuUpdate();
    if (this.state === 'play') {
      const editing = this.touchLayout.editing;
      if (!menuWasOpen && !editing) {
        if (s.pause) { this.ui.openScreen('pause'); this.blockBackUntil = performance.now() + 200; }
        else if (s.emote) { this.fun.openEmotes(); this.blockBackUntil = performance.now() + 200; }
        else if (s.inventory) { this.ui.openScreen('inventory'); this.blockBackUntil = performance.now() + 200; }
      } else if (s.inventory && this.ui.top() === 'inventory' && performance.now() >= this.blockBackUntil) this.ui.closeScreen();
      const paused = (this.ui.stack.length > 0 && !this.coop.active) || editing;
      if (!paused) {
        const inp = this.ui.stack.length ? null : s;
        this.cinema.update(dt, inp);
        this.simulate(this.cinema.time(dt), this.cinema.locked ? null : inp, dt);
      }
      if (this.ui.isOpen('chars')) { this.time += paused ? dt : 0; this.animatePreview(dt); this.renderPreview(); }
      else this.renderWorld();
    } else if (this.state === 'title' || this.state === 'transition') {
      this.time += dt;
      this.animatePreview(dt);
      this.renderPreview();
    }
    this.ui.update(dt);
  }
  renderWorld() {
    this.useLook(this.look);
    syncAtmos(this.time, this.localPlayer?.pos, this.post.enabled);
    this.env.follow(this.camera);
    this.post.render(this.scene, this.camera, { sunDir: atmosState.sunDir, sunK: this.world.kind === 'hub' ? 0.5 : 1 });
  }
  renderPreview() { this.useLook(this.stage.look); syncAtmos(this.time, null, this.post.enabled); this.post.render(this.previewScene, this.previewCam, { sunDir: atmosState.sunDir, sunK: 0.8 }); }
  /** One step of the game. dt is game time (slowed by hit-stop / slow motion), rdt is real time for the camera. */
  simulate(dt, s, rdt = dt) {
    this.time += dt;
    const p = this.localPlayer, rig = this.camRig, xh = document.getElementById('crosshair');
    // aim down sights: smoothly zoom in, slow the camera a little, pull the camera in and tighten the crosshair
    this.aimK = damp(this.aimK || 0, s && s.aiming && this.state === 'play' ? 1 : 0, 11, rdt);
    xh.classList.toggle('ads', this.aimK > 0.5);
    if (s) {
      s.look.x *= 1 - 0.45 * this.aimK; s.look.y *= 1 - 0.45 * this.aimK;
      this.camYaw -= s.look.x;
      this.camPitch = clamp(this.camPitch + s.look.y, -0.6, 1.15);
    }
    rig.update(rdt, p);
    const { f, right, aimDir } = rig, camPos = rig.pos;
    const weight = this.cinema.mix(rig);
    rig.apply(rdt, this.camera, this.cinema._p, this.cinema._l, weight);
    viewer.copy(this.camera.position);
    // local actions (camera-relative movement)
    const act = { move: { x: 0, z: 0 }, aimPoint: null, attack: false, jump: false, jumpHeld: false, dodge: false, special: false, alt: false, gadget: false, interact: false, interactHeld: false, swap: 0, slot: null, aiming: false };
    if (s) {
      act.move.x = f.x * s.move.y + right.x * s.move.x; act.move.z = f.z * s.move.y + right.z * s.move.x;
      Object.assign(act, { attack: s.attack, jump: s.jump, jumpHeld: s.jumpHeld, dodge: s.dodge, special: s.special, alt: s.alt, gadget: s.gadget, interact: s.interact, interactHeld: s.interactHeld, swap: s.swap, slot: s.slot, aiming: s.aiming });
    }
    act.aimPoint = this.computeAim(camPos, aimDir);
    xh.classList.toggle('on-target', this.aimOnTarget);
    // hub: no combat aiming lock needed; still allow testing weapons
    p.update(dt, act);
    for (const m of this.party) {
      if (m === p) continue;
      if (m.kind === 'bot') m.update(dt, this.brains.get(m).think(dt));
      else m.update(dt, null);
    }
    this.combat.update(dt);
    this.enemies.update(dt); this.fx.drawBars(this.enemies.list, dt);
    this.world.update(dt);
    this.fun.update(dt);
    this.fx.update(dt);
    // sun follows the player for crisp local shadows
    { // the shadow box leads the camera a little and moves in whole texels, so shadow edges never crawl
      const texel = 84 / gfx.shadow, sd = atmosState.sunDir, tx = p.pos.x + f.x * 16, tz = p.pos.z + f.z * 16;
      this.sun.target.position.set(Math.round(tx / texel) * texel, Math.round(p.pos.y * 2) / 2, Math.round(tz / texel) * texel);
      this.sun.position.copy(this.sun.target.position).addScaledVector(sd, 95);
    }
    this.audio.setListener(camPos, this.camYaw);
    this.updateMood(rdt, p);
    if (s) this.updateInteract(act); else this.ui.setPrompt(null);
    if (this.world.kind === 'hub' && this.world.hubPortal?.open && this.pendingMission && Math.hypot(p.pos.x - this.world.hubPortal.pos.x, p.pos.z - this.world.hubPortal.pos.z) < 1.6) this.launchPending();
    if (this.world.kind === 'dimension') { this.checkBossTrigger(); this.checkWipe(); }
    this.coop.update(dt);
  }
}

/* ----------------------------------------------------------------------------
 * Boot
 * ------------------------------------------------------------------------- */
function showBootError(msg) {
  const el = document.getElementById('boot-error');
  if (!el) return;
  el.classList.remove('hidden');
  el.innerHTML = `<h2>Something broke.</h2><pre>${String(msg).replace(/</g, '&lt;')}</pre><p>Make sure you serve the folder over HTTP (not file://) and that cdn.jsdelivr.net is reachable for Three.js.</p>`;
}
window.addEventListener('error', (e) => { if (!window.__game) showBootError(e.message); });
// The sculpted models arrive first (one compressed file); then the game starts.
const bootBar = document.getElementById('boot-load');
loadModels((k) => bootBar?.style.setProperty('--k', k.toFixed(3))).then(() => {
  window.__game = new Game();
  window.game = window.__game;
  bootBar?.classList.add('done'); setTimeout(() => bootBar?.remove(), 600);
}).catch((e) => {
  console.error(e); bootBar?.remove();
  showBootError(e.stack || e.message);
});
// Installable app (Add to Home Screen / Install): register the pass-through service worker.
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
