// =============================================================================
// ui.js — HUD, menus (title, character select, inventory/gear, workshop
// stations, co-op lobby, settings, controls, quest log), dynamic button prompts
// that auto-switch between Keyboard / Touch / Xbox / PlayStation glyphs, and a
// spatial focus system so every menu is navigable with a controller.
// =============================================================================
import * as THREE from 'three';
import { CHARACTERS, CHARACTER_ORDER, WEAPONS, GADGETS, ARMORS, RARITIES, itemDef, itemName, scrapValue, itemReqLevel, ABILITY_UNLOCKS, xpToNext, MAX_LEVEL, ITEM_LEVELS } from './combat.js';
import { STORY, BOUNTIES } from './story_multiplayer.js';
import { BOSS_TYPES } from './enemies.js';
import { SETTING_TABS, SETTING_DEFS } from './settings_schema.js';
import { icon, hasIcon, withIcons, iconize, installIcons } from './icons.js';
import { portrait, weaponThumb } from './thumbs.js';

export const GLYPHS = {
  keyboard: { attack: 'LMB', aim: 'RMB', gadget: 'F', dodge: 'Shift', jump: 'Space', interact: 'E', special: 'Q', alt: 'R', inventory: 'Tab', pause: 'Esc', swap: '1-4', confirm: 'Enter', back: 'Esc', tabs: '[ ]', move: 'WASD', look: 'Mouse' },
  xbox: { attack: 'RT', aim: 'LT', gadget: 'LB', dodge: 'B', jump: 'A', interact: 'X', special: 'Y', alt: 'RB', inventory: 'View', pause: 'Menu', swap: 'D-Pad', confirm: 'A', back: 'B', tabs: 'LB/RB', move: 'LS', look: 'RS' },
  playstation: { attack: 'R2', aim: 'L2', gadget: 'L1', dodge: '○', jump: '✕', interact: '□', special: '△', alt: 'R1', inventory: 'Share', pause: 'Options', swap: 'D-Pad', confirm: '✕', back: '○', tabs: 'L1/R1', move: 'L', look: 'R' },
  touch: { attack: 'FIRE', aim: 'AIM', gadget: 'GADGET', dodge: 'DASH', jump: 'JUMP', interact: 'USE', special: 'SKILL', alt: 'ALT', inventory: 'BAG', pause: '❚❚', swap: 'SWAP', confirm: 'Tap', back: 'Back', tabs: 'Tabs', move: 'Stick', look: 'Drag' },
};
const FACE = { xbox: { A: 'a', B: 'b', X: 'x', Y: 'y' }, playstation: { '✕': 'a', '○': 'b', '□': 'x', '△': 'y' } };
export function glyphHTML(action, set) {
  const label = (GLYPHS[set] || GLYPHS.keyboard)[action] || action;
  const face = FACE[set]?.[label];
  return `<span class="glyph g-${set}${face ? ' face face-' + face : ''}">${label}</span>`;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const BUFF_ICON = { flask: 'flask', speed: 'bolt', haste: 'fast', gourd_dmg: 'lucky_gourd', gourd_shield: 'shield', soar: 'launch' };
const TIPS = ['Hold aim to steady your shots and see further.', 'Shoot red barrels and crystals: the blast hurts everything nearby.', 'Dodge through an attack to take no damage.', 'Clear every camp to wake the Realm Boss.', 'Scrap spare gear for parts, then spend them at the Workbench.', 'Stronger gear unlocks as your level goes up.', 'Hold jump while falling to glide.', 'Your head start in every fight: shoot first, from range.'];

export class UI {
  constructor(game) {
    this.game = game;
    this.$ = (id) => document.getElementById(id);
    this.stack = [];
    this.numbers = []; this.speech = [];
    this.worldLayer = this.$('world-text');
    this.cache = {};
    this.qtT = 0; this.invState = { slot: 0, tab: 'items', detail: null };
    this.announceQ = []; this.announceT = 0;
    this.v = new THREE.Vector3();
    installIcons(); iconize(document.body);
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-cmd]');
      if (el && !el.disabled) { this.game.audio.play('uiSelect'); this.game.uiCommand(el.dataset.cmd, el.dataset.arg, el); }
    });
    document.addEventListener('mouseover', (e) => { const el = e.target.closest('.focusable'); if (el && this.stack.length && this.screenEl(this.top())?.contains(el)) this.focus(el, false); });
    document.addEventListener('input', (e) => { const el = e.target; if (el.dataset.setting) this.game.uiCommand('setting', el.dataset.setting, el); });
  }

  /* ---------------- glyphs ---------------- */
  get glyphSet() { return this.game.input.glyphSet; }
  refreshGlyphs() {
    const set = this.glyphSet;
    document.querySelectorAll('[data-glyph]').forEach((el) => { el.innerHTML = glyphHTML(el.dataset.glyph, set); });
    document.body.dataset.device = set;
    this.updateTouchVisibility();
  }
  updateTouchVisibility() {
    if (this.game.touchLayout?.editing) { this.$('touch-ui').classList.remove('hidden'); return; }
    const want = this.game.input.touchOverlayWanted() && this.game.state === 'play' && !this.stack.length;
    this.$('touch-ui').classList.toggle('hidden', !want);
    if (!want) this.game.input.resetTouch();
  }

  /* ---------------- screens + focus ---------------- */
  screenEl(id) { return this.$('screen-' + id); }
  top() { return this.stack[this.stack.length - 1]; }
  isOpen(id) { return this.stack.includes(id); }
  openScreen(id, data) {
    if (this.top() === id) { this.render(id, data); return; }
    const prev = this.top();
    if (prev && id !== 'confirm') this.screenEl(prev).classList.remove('open'); // confirm pop-ups sit on top of the screen below
    this.stack.push(id);
    const el = this.screenEl(id);
    el.classList.add('open');
    this.render(id, data);
    this.focusFirst();
    this.game.onMenuStateChanged();
    this.updateTouchVisibility();
  }
  closeScreen() {
    const id = this.stack.pop();
    if (id) this.screenEl(id).classList.remove('open');
    const t = this.top();
    if (t) { this.screenEl(t).classList.add('open'); this.render(t); this.focusFirst(); }
    this.game.audio.play('uiBack');
    this.game.onMenuStateChanged();
    this.updateTouchVisibility();
  }
  closeAll() { while (this.stack.length) { const id = this.stack.pop(); this.screenEl(id).classList.remove('open'); } this.game.onMenuStateChanged(); this.updateTouchVisibility(); }
  focusables() { const el = this.screenEl(this.top()); return el ? [...el.querySelectorAll('.focusable')].filter((f) => !f.disabled && f.offsetParent !== null) : []; }
  focus(el, sound = true) {
    if (!el) return;
    document.querySelectorAll('.focused').forEach((f) => f.classList.remove('focused'));
    el.classList.add('focused');
    if (document.activeElement !== el && el.focus) el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (sound) this.game.audio.play('uiMove');
    if (el.dataset.hover) this.game.uiCommand('hover', el.dataset.hover, el);
  }
  focusFirst() {
    const list = this.focusables();
    const pref = list.find((f) => f.classList.contains('default-focus')) || list[0];
    this.focus(pref, false);
  }
  currentFocus() { const f = this.screenEl(this.top())?.querySelector('.focused'); return f && f.offsetParent !== null ? f : null; }
  navigate(dx, dy) {
    const list = this.focusables();
    if (!list.length) return;
    const cur = this.currentFocus();
    if (!cur) { this.focus(list[0]); return; }
    if (cur.type === 'range' && dx) { const step = parseFloat(cur.step || '0.05'); cur.value = Math.min(parseFloat(cur.max), Math.max(parseFloat(cur.min), parseFloat(cur.value) + dx * step)); cur.dispatchEvent(new Event('input', { bubbles: true })); return; }
    const r = cur.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let best = null, bs = Infinity;
    for (const el of list) {
      if (el === cur) continue;
      const b = el.getBoundingClientRect();
      const ex = b.left + b.width / 2, ey = b.top + b.height / 2;
      const ddx = ex - cx, ddy = ey - cy;
      const along = dx ? ddx * dx : ddy * dy;
      if (along <= 2) continue;
      const perp = dx ? Math.abs(ddy) : Math.abs(ddx);
      const score = along + perp * 2.2;
      if (score < bs) { bs = score; best = el; }
    }
    if (!best) { // wrap around in list order
      const i = list.indexOf(cur);
      best = list[(i + (dx + dy > 0 ? 1 : -1) + list.length) % list.length];
    }
    this.focus(best);
  }
  menuUpdate() {
    const m = this.game.input.menu;
    if (!this.stack.length || !m.any && !m.start) return;
    if (m.up) this.navigate(0, -1); else if (m.down) this.navigate(0, 1); else if (m.left) this.navigate(-1, 0); else if (m.right) this.navigate(1, 0);
    if (m.tabL || m.tabR) this.game.uiCommand('tab', m.tabR ? 1 : -1);
    if (m.confirm) { const f = this.currentFocus(); if (f) { if (f.type === 'checkbox') { f.checked = !f.checked; f.dispatchEvent(new Event('input', { bubbles: true })); } else if (f.tagName === 'INPUT' && f.type === 'text') f.focus(); else f.click(); } }
    if (m.back || m.start) { const top = this.top(); if (top !== 'title' && top !== 'phoenix' && top !== 'victory') { this.game.uiCommand('back'); } }
  }

  /* ---------------- screen renderers ---------------- */
  render(id, data) {
    const fn = this['render_' + id];
    if (fn) fn.call(this, data);
    this.refreshGlyphs(); iconize(this.screenEl(id));
  }
  render_confirm(d) {
    if (!d) return;
    this.$('confirm-title').textContent = d.title || 'Are you sure?';
    this.$('confirm-body').innerHTML = d.body || '';
    const y = this.$('confirm-yes'); y.textContent = d.yes || 'Yes'; y.classList.toggle('danger', !!d.danger);
    this.$('confirm-no').textContent = d.no || 'No';
  }
  render_title() {
    const save = this.game.save.data, sr = save.suspendedRun;
    const cont = this.$('title-continue'), play = this.$('title-play');
    cont.classList.toggle('hidden', !sr);
    cont.classList.toggle('default-focus', !!sr); play.classList.toggle('default-focus', !sr);
    play.classList.toggle('primary', !sr);
    if (sr) cont.textContent = `⏵ Continue Run — ${sr.dimName || 'Run'} · Depth ${sr.spec.depth}`;
    this.$('title-sub').textContent = save.story.complete ? `Level ${save.level || 1} · Every lantern lit. Endless madness awaits.` : `Level ${save.level || 1} · Story: ${STORY[Math.min(save.story.chapter, STORY.length - 1)].title}`;
    this.$('title-char').textContent = CHARACTERS[save.selectedChar].name;
    { const mp = this.game.mp; this.$('title-coop').textContent = mp.inParty ? `· ${mp.party.members.length}/4 in lobby` : '· friends & private parties'; }
  }
  render_chars(data) {
    const save = this.game.save.data;
    const grid = this.$('char-grid');
    const sel = data?.focus || this.charFocus || save.selectedChar;
    grid.innerHTML = CHARACTER_ORDER.map((id) => {
      const c = CHARACTERS[id], unlocked = !!save.unlocked[id];
      return `<button class="char-card focusable ${id === save.selectedChar ? 'selected default-focus' : ''} ${unlocked ? '' : 'locked'}" data-cmd="charPick" data-arg="${id}" data-hover="char:${id}" style="--accent:${c.color}">
        <div class="face">${this.face(id)}</div><div class="char-name">${esc(c.name)}</div><div class="char-title">${esc(c.title)}</div>
        ${unlocked ? (id === save.selectedChar ? '<div class="char-tag">SELECTED</div>' : '') : `<div class="char-tag lock">🔒 ${c.unlock?.seeds || 0} Star Seeds${c.unlock?.rescue ? ' or rescue' : ''}</div>`}</button>`;
    }).join('');
    this.renderCharDetail(sel);
  }
  renderCharDetail(id) {
    this.charFocus = id;
    const c = CHARACTERS[id], save = this.game.save.data, unlocked = !!save.unlocked[id];
    const bar = (label, v, max) => `<div class="stat"><span>${label}</span><div class="sbar"><i style="width:${Math.min(100, (v / max) * 100)}%"></i></div></div>`;
    this.$('char-detail').innerHTML = `<h2 style="color:${c.color}">${esc(c.name)}</h2><p class="muted">${esc(c.desc)}</p>
      ${bar('Health', c.hp, 140)}${bar('Speed', c.speed, 8.5)}${bar('Tech', c.tech, 1.4)}${bar('Melee', c.melee, 1.4)}${bar('Luck', c.luck, 2.2)}
      <ul class="abil-list"><li><b>${glyphHTML('dodge', this.glyphSet)} ${esc(c.dodgeName)}</b></li>
      <li><b>${glyphHTML('special', this.glyphSet)} ${esc(c.special.name)}</b> <span class="muted">(${c.special.cd}s)</span></li>
      <li><b>${glyphHTML('alt', this.glyphSet)} ${esc(c.alt.name)}</b> <span class="muted">(${c.alt.cd}s)</span></li>
      <li class="muted">Passive: ${esc(c.passive)}</li>${c.signature ? `<li class="muted">Signature weapon: ${esc(WEAPONS[c.signature].name)}</li>` : ''}</ul>
      <p class="muted">Star Seeds: <b>${save.starSeeds}</b></p>`;
    const btn = this.$('char-confirm');
    btn.dataset.arg = id;
    btn.textContent = unlocked ? (save.selectedChar === id ? 'Selected ✓' : 'Select Character') : `Unlock (${c.unlock?.seeds} Star Seeds)`;
    btn.disabled = !unlocked && save.starSeeds < (c.unlock?.seeds || 0);
    this.game.previewCharacter(id);
  }
  render_inventory() {
    const g = this.game, inv = g.inventoryView();
    const st = this.invState;
    const slot = (it, cls, cmd, arg, label, selected) => {
      if (!it) return `<button class="inv-slot focusable empty ${selected ? 'sel' : ''}" data-cmd="${cmd}" data-arg="${arg}" data-hover="slot:${arg}"><span class="slot-label">${label}</span><span class="muted">Empty</span></button>`;
      const r = RARITIES[it.rarity];
      return `<button class="inv-slot focusable ${cls} ${selected ? 'sel' : ''}" data-cmd="${cmd}" data-arg="${arg}" data-hover="item:${it.uid}" style="--rc:${r.color}"><span class="slot-label">${label}</span><span class="iname">${this.itemPic(it)}${esc(itemDef(it).name)}</span><span class="rarity">${it.signature ? 'Signature' : r.name}${this.lvTag(it)}</span></button>`;
    };
    this.$('inv-loadout').innerHTML = `<h3>Equipped</h3>
      <div class="slots">${[0, 1, 2, 3].map((i) => slot(inv.weapons[i], 'weapon', 'invSlot', i, 'Weapon ' + (i + 1), st.slot === i)).join('')}</div>
      <div class="slots two">${slot(inv.gadget, 'gadget', 'invUnequip', 'gadget', 'Gadget')}${slot(inv.armor, 'armor', 'invUnequip', 'armor', 'Armor')}</div>
      <p class="muted small">Select a weapon slot, then pick a weapon to place it there. ${inv.inRun ? 'Items found this run are <b>lost on death</b> unless you take the way home.' : 'Your stash is safe in the Yard.'}</p>`;
    const items = inv.items;
    this.$('inv-items').innerHTML = `<h3>${inv.inRun ? 'Backpack (this run)' : 'Yard Stash'} <span class="muted">${items.length} items</span></h3>
      <div class="item-list">${items.length ? items.map((it) => {
        const r = RARITIES[it.rarity];
        return `<div class="item-row"><button class="item focusable ${itemReqLevel(it) > g.playerLevel() ? 'lvlocked' : ''}" data-cmd="invEquip" data-arg="${it.uid}" data-hover="item:${it.uid}" style="--rc:${r.color}"><span class="kind">${it.kind}</span> ${it.kind === 'weapon' ? '' : icon(it.id)} ${esc(itemName(it))}</button><button class="scrap focusable" data-cmd="invScrap" data-arg="${it.uid}" data-hover="item:${it.uid}" title="Scrap for parts">⚙ ${scrapValue(it)}</button></div>`;
      }).join('') : '<p class="muted">Nothing here yet. Smash props, open chests and beat bosses for loot!</p>'}</div>`;
    this.renderItemDetail(st.detail);
  }
  lvTag(it) { const n = itemReqLevel(it); return n > 1 ? ` · <b class="${n > this.game.playerLevel() ? 'lvbad' : 'ok'}">Lv ${n}</b>` : ''; }
  renderItemDetail(uid) {
    const it = uid ? this.game.findItem(uid) : null;
    const el = this.$('inv-detail');
    if (!it) { el.innerHTML = '<p class="muted">Highlight an item to inspect it.</p>'; return; }
    const d = itemDef(it), r = RARITIES[it.rarity];
    let stats = '';
    if (it.kind === 'weapon') {
      const lvl = this.game.save.data.upgrades.weapons?.[it.id] || 0;
      const dmg = (d.dmg ?? d.dps) * r.mult * (1 + 0.1 * lvl);
      stats = `<div class="kv"><span>${d.type === 'beam' ? 'DPS' : 'Damage'}</span><b>${dmg.toFixed(0)}</b></div><div class="kv"><span>Fire interval</span><b>${d.rate}s</b></div><div class="kv"><span>Type</span><b>${d.type}${d.tech ? ' · tech' : ''}${d.melee ? ' · melee' : ''}</b></div><div class="kv"><span>Workbench level</span><b>${lvl}</b></div>`;
    } else if (it.kind === 'gadget') stats = `<div class="kv"><span>Cooldown</span><b>${(d.cd * (1 - 0.06 * it.rarity)).toFixed(1)}s</b></div><div class="kv"><span>Power</span><b>×${r.mult}</b></div>`;
    else stats = `<div class="kv"><span>Defense</span><b>${Math.round(d.dr * r.mult * 100)}%</b></div>${d.shield ? `<div class="kv"><span>Shield</span><b>${Math.round(d.shield * r.mult)}</b></div>` : ''}${d.crit ? `<div class="kv"><span>Crit</span><b>+${Math.round(d.crit * r.mult * 100)}%</b></div>` : ''}${d.hpBonus ? `<div class="kv"><span>Max HP</span><b>+${Math.round(d.hpBonus * r.mult)}</b></div>` : ''}`;
    el.innerHTML = `<h3 style="color:${r.color}">${esc(itemName(it))}</h3><p class="muted">${esc(d.desc)}</p>${stats}<div class="kv"><span>Required level</span><b class="${itemReqLevel(it) > this.game.playerLevel() ? 'lvbad' : 'ok'}">${itemReqLevel(it)}</b></div>`;
  }
  render_pause() {
    const inRun = this.game.run.active;
    const home = this.$('pause-home');
    home.dataset.confirm = ''; home.textContent = inRun ? "🏠 Home (lose run loot)" : '🏠 Home';
    home.title = inRun ? 'Leave the run and go back to the Lantern Yard. Use the way home after the boss to keep loot.' : '';
    const g = this.game, lv = g.playerLevel();
    const nexts = [...Object.values(ABILITY_UNLOCKS), ...Object.values(ITEM_LEVELS)].filter((n) => n > lv);
    const hint = lv >= MAX_LEVEL ? 'Max level!' : `Level ${lv} · ${g.save.data.xp}/${xpToNext(lv)} XP${nexts.length ? ` · next unlock at level ${Math.min(...nexts)}` : ''}`;
    this.$('pause-sub').textContent = `${inRun ? `${g.world.dim.name} · Depth ${g.run.depth}` : 'The Lantern Yard'} — ${hint}`;
  }
  render_upgrades() {
    const g = this.game, save = g.save.data, up = save.upgrades;
    const rows = g.upgradeList().map((u) => `<div class="up-row"><div><b>${esc(u.name)}</b> <span class="muted">Lv ${u.level}/${u.max}</span><div class="muted small">${esc(u.desc)}</div></div>
      <button class="focusable buy" data-cmd="buyUpgrade" data-arg="${u.key}" ${u.level >= u.max || save.glints < u.cost || save.parts < u.parts ? 'disabled' : ''}>${u.level >= u.max ? 'MAX' : `${u.cost} 🪙${u.parts ? ` + ${u.parts} ⚙` : ''}`}</button></div>`).join('');
    this.$('upgrade-list').innerHTML = rows;
    this.$('upgrade-wallet').innerHTML = `🪙 <b>${save.glints}</b> Glints &nbsp; ⚙ <b>${save.parts}</b> Parts &nbsp; 🌱 <b>${save.starSeeds}</b> Star Seeds`;
  }
  render_fun() { const h = this.game.fun.html(); this.$('fun-title').textContent = h.title; this.$('fun-body').innerHTML = withIcons(h.body); this.focusFirst(); }
  /** One line at the top of the screen while a yard game is running. */
  funHud(t) { if (t === this._fh) return; this._fh = t; let el = this.$('fun-hud'); if (!el) { if (!t) return; el = document.createElement('div'); el.id = 'fun-hud'; this.worldLayer.parentElement.appendChild(el); } el.textContent = t || ''; el.style.display = t ? '' : 'none'; }
  render_missions() {
    const g = this.game, save = g.save.data;
    const list = STORY.map((ch, i) => {
      const done = i < save.story.chapter || (save.story.complete && i === STORY.length - 1);
      const can = g.quests.canStartChapter(i);
      const boss = BOSS_TYPES[ch.boss];
      const lockMsg = ch.requires && save.story.keycards.length < ch.requires ? `Requires ${ch.requires} Spire Keys` : 'Locked';
      return `<button class="mission focusable ${done ? 'done' : ''} ${i === save.story.chapter && !save.story.complete ? 'default-focus' : ''}" data-cmd="startStory" data-arg="${i}" ${can ? '' : 'disabled'}>
        <div class="m-title">${esc(ch.title)} ${done ? '✓' : ''}</div><div class="muted small">${esc(ch.intro)}</div><div class="m-boss">Boss: ${esc(boss.name)}${ch.keycard ? ` · Reward: ${esc(ch.keycard)}` : ''}${can ? '' : ` · 🔒 ${lockMsg}`}</div></button>`;
    }).join('');
    const lv = g.playerLevel();
    const bounties = '<h3 class="m-sec">🎯 Side Bounties <span class="muted small">repeatable, unlocked by level</span></h3>' + BOUNTIES.map((b, i) => {
      const can = lv >= b.minLevel, n = (save.bounties || {})[b.id] || 0;
      return `<button class="mission focusable ${n ? 'done' : ''}" data-cmd="startBounty" data-arg="${i}" ${can ? '' : 'disabled'}><div class="m-title">${esc(b.title)} ${n ? `✓×${n}` : ''}</div><div class="muted small">${esc(b.intro)}</div><div class="m-boss">Boss: ${esc(BOSS_TYPES[b.boss].name)} · Reward: 🪙${b.glints}${b.seeds ? ` 🌱${b.seeds}` : ''}${can ? '' : ` · 🔒 Level ${b.minLevel}`}</div></button>`;
    }).join('');
    this.$('mission-list').innerHTML = withIcons(g.fun.dailyCard()) + list + bounties + `<button class="mission endless focusable" data-cmd="startEndless"><div class="m-title">♾ Endless Run</div><div class="muted small">Randomised realms, waves and bosses. How deep can you go? Best depth: ${save.stats.bestDepth}</div></button>`;
  }
  render_mp() {
    const g = this.game, mp = g.mp, d = mp.data, party = mp.party, host = mp.role === 'host';
    const dot = (c) => { const p = mp.presence.get(c); return p?.online ? '<i class="dot on"></i>' : '<i class="dot"></i>'; };
    const st = mp.status;
    const net = st === 'ready' ? '<span class="ok">● Online</span>' : st === 'starting' ? '<span class="muted">Connecting…</span>' : st === 'error' ? `<span class="bad">● ${esc(mp.error)}</span> <button class="focusable" data-cmd="mpRetry">Retry</button>` : '<span class="muted">Offline</span>';
    const ready = st === 'ready';
    const started = !!party?.started;
    const left = [];
    left.push(`<div class="panel inset"><div class="row"><span class="lbl">Your friend code</span><b class="mp-code">${esc(d.code)}</b><button class="focusable" data-cmd="mpCopy">Copy</button><button class="focusable" data-cmd="mpLink">Copy join link</button></div>
      <div class="row"><span class="lbl">Your name</span><input id="mp-name" class="focusable" type="text" data-setting="playerName" maxlength="18" value="${esc(g.save.data.settings.playerName)}" /></div><div class="row">${net}</div></div>`);
    if (party) {
      const rows = party.members.map((m) => `<li><span>${m.code === party.hostCode ? '👑 ' : ''}<b>${esc(m.name)}</b> <span class="muted small">${esc(m.code)}</span></span>${host && m.code !== d.code && !started ? `<button class="focusable ghost" data-cmd="mpKick" data-arg="${m.code}">Remove</button>` : ''}</li>`).join('');
      left.push(`<div class="panel inset"><h3>${esc(party.name)} — ${party.members.length}/4</h3><ul class="mp-list">${rows || '<li class="muted">Connecting to the host…</li>'}</ul>
        ${host ? `<div class="row"><button class="focusable primary default-focus" data-cmd="mpStart" ${started ? 'disabled' : ''}>▶ Play — go to the Lantern Yard</button></div><p class="muted small">Progress in this party (levels, gear, story, bounties) is saved only with this group and never touches your single-player save.</p>` : '<p class="muted small">Waiting for the host to press Play…</p>'}
        <div class="row"><button class="focusable" data-cmd="mpLeave">${started ? 'Leave party' : 'Leave lobby'}</button></div></div>`);
    } else {
      const saved = Object.entries(d.parties).sort((a, b) => b[1].last - a[1].last);
      left.push(`<div class="panel inset"><div class="row"><button class="focusable primary default-focus" data-cmd="mpCreate" ${ready ? '' : 'disabled'}>＋ Create a lobby</button></div>
        <div class="row"><span class="lbl">Join a code</span><input id="mp-join" class="focusable" type="text" maxlength="6" placeholder="FRIEND CODE" spellcheck="false" /><button class="focusable" data-cmd="mpJoin" ${ready ? '' : 'disabled'}>Join</button></div></div>`);
      if (saved.length) left.push(`<div class="panel inset"><h3>Saved parties</h3><ul class="mp-list">${saved.map(([id, p]) => `<li><span><b>${esc(p.name)}</b> <span class="muted small">${p.members.map((m) => esc(m.name)).join(', ')}</span></span><span><button class="focusable" data-cmd="mpContinue" data-arg="${id}" ${ready ? '' : 'disabled'}>Continue</button><button class="focusable ghost" data-cmd="mpForget" data-arg="${id}">✕</button></span></li>`).join('')}</ul></div>`);
    }
    const inv = mp.invites.map((i, n) => `<li><span><b>${esc(i.from)}</b> invited you to ${esc(i.partyName || 'a party')}</span><span><button class="focusable primary" data-cmd="${n ? 'mpDecline' : 'mpAccept'}">Join</button><button class="focusable" data-cmd="mpDecline">✕</button></span></li>`).join('');
    const fr = d.friends.map((f) => {
      const p = mp.presence.get(f.code);
      const canInvite = host && !started && !party.members.some((m) => m.code === f.code);
      const canJoin = !party && p?.lobby;
      return `<li><span>${dot(f.code)} <b>${esc(f.name)}</b> <span class="muted small">${esc(f.code)}${p?.online ? (p.lobby ? ' · hosting' : ' · online') : ''}</span></span><span>${canJoin ? `<button class="focusable primary" data-cmd="mpJoinFriend" data-arg="${f.code}">Join</button>` : ''}${canInvite ? `<button class="focusable" data-cmd="mpInvite" data-arg="${f.code}">Invite</button>` : ''}<button class="focusable ghost" data-cmd="mpRemove" data-arg="${f.code}">✕</button></span></li>`;
    }).join('');
    const ae = document.activeElement, keep = ae && ae.tagName === 'INPUT' && this.$('mp-body').contains(ae) && ae.id ? { id: ae.id, v: ae.value, a: ae.selectionStart } : null;
    this.$('mp-body').innerHTML = `<div class="coop-grid"><div>${left.join('')}</div><div><div class="panel inset"><h3>Friends</h3>
      ${inv ? `<ul class="mp-list inv">${inv}</ul>` : ''}
      <div class="row"><input id="mp-add" class="focusable" type="text" maxlength="6" placeholder="FRIEND CODE" spellcheck="false" /><button class="focusable" data-cmd="mpAdd">Add friend</button></div>
      <ul class="mp-list">${fr || '<li class="muted">No friends yet. Swap friend codes with someone, then add theirs here.</li>'}</ul>
      <p class="muted small">Friends show as online while they have this Multiplayer screen open. Everyone needs the game open at the same time; there is no server.</p></div>
      <div class="row"><button class="focusable ghost" data-cmd="coop">Advanced: same-device / relay co-op</button></div></div></div>`;
    if (keep) { const el = this.$(keep.id); if (el) { el.value = keep.v; el.focus(); try { el.setSelectionRange(keep.a, keep.a); } catch (e) { /* ignore */ } } }
  }
  render_coop() {
    const g = this.game, s = g.save.data.settings, net = g.coop.net;
    const connected = g.coop.connected;
    this.$('coop-mode-local').classList.toggle('sel', s.coopMode !== 'websocket');
    this.$('coop-mode-ws').classList.toggle('sel', s.coopMode === 'websocket');
    this.$('coop-url-row').classList.toggle('hidden', s.coopMode !== 'websocket');
    this.$('coop-url').value = s.coopUrl; this.$('coop-room').value = s.coopRoom; this.$('coop-name').value = s.playerName; this.$('coop-rtc').checked = s.coopRtc;
    this.$('coop-bots').textContent = s.bots;
    this.$('coop-connect').textContent = connected ? 'Disconnect' : 'Connect';
    this.$('coop-connect').dataset.cmd = connected ? 'coopDisconnect' : 'coopConnect';
    const peers = net.peerList();
    this.$('coop-status').innerHTML = connected
      ? `<b class="ok">Connected</b> to room <b>${esc(net.room)}</b> as ${net.isHost ? '<b>HOST</b>' : 'client'} via ${net.mode === 'websocket' ? 'WebSocket relay' : 'BroadcastChannel'}.<ul>${peers.map((p) => `<li>${esc(p.name)} ${p.host ? '👑' : ''} ${p.p2p ? '<span class="ok">P2P</span>' : '<span class="muted">relay</span>'}</li>`).join('') || '<li class="muted">Waiting for players… open another tab/device with the same room.</li>'}</ul>`
      : '<span class="muted">Offline — single player. Up to 4 players can join one room.</span>';
  }
  /* ---- settings screen: built from settings_schema.js ---- */
  buildSettings() {
    if (this._setBuilt) return;
    this._setBuilt = true;
    this.setTab = this.setTab || 'video';
    this.$('settings-tabs').innerHTML = SETTING_TABS.map((t) => `<button class="focusable seg set-tab" data-cmd="settingsTab" data-arg="${t.id}" data-tab="${t.id}">${t.label}</button>`).join('');
    const panes = SETTING_TABS.map((t) => {
      const rows = SETTING_DEFS.filter((d) => d.tab === t.id).map((d) => {
        if (d.type === 'heading') return `<h3 class="set-h">${d.label}</h3>`;
        if (d.type === 'note') return `<p class="muted small">${d.text}</p>`;
        const hint = d.hint ? `<small class="hint">${d.hint}</small>` : '';
        const label = `<span class="lbl">${d.label}${hint}</span>`;
        if (d.type === 'range') return `<div class="row set-row">${label}<input id="set-${d.key}" class="focusable" type="range" min="${d.min}" max="${d.max}" step="${d.step}" data-setting="${d.key}" /><b id="val-${d.key}" class="num"></b></div>`;
        if (d.type === 'toggle') return `<div class="row set-row">${label}<input id="set-${d.key}" class="focusable" type="checkbox" data-setting="${d.key}" /></div>`;
        if (d.type === 'bots') return `<div class="row set-row">${label}<button class="focusable" data-cmd="botsMinus">−</button><b id="set-bots" class="num">0</b><button class="focusable" data-cmd="botsPlus">+</button></div>`;
        if (d.type === 'button') return `<div class="row set-row">${label}<button id="setbtn-${d.cmd}" class="focusable ${d.danger ? 'danger' : ''}" data-cmd="${d.cmd}"></button></div>`;
        return '';
      }).join('');
      return `<div class="set-pane" data-pane="${t.id}">${rows}</div>`;
    }).join('');
    this.$('settings-body').innerHTML = panes;
    this.$('import-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) this.game.importSave(f); });
  }
  setSettingsTab(id) {
    this.setTab = id;
    for (const b of document.querySelectorAll('#settings-tabs .set-tab')) b.classList.toggle('active', b.dataset.tab === id);
    for (const p of document.querySelectorAll('#settings-body .set-pane')) p.classList.toggle('hidden', p.dataset.pane !== id);
    this.$('settings-body').scrollTop = 0;
  }
  cycleSettingsTab(dir) { const ids = SETTING_TABS.map((t) => t.id); this.setSettingsTab(ids[(ids.indexOf(this.setTab) + (dir > 0 ? 1 : -1) + ids.length) % ids.length]); }
  syncSettingValues() {
    const s = this.game.save.data.settings;
    for (const d of SETTING_DEFS) {
      if (d.type === 'range') { const el = this.$('set-' + d.key); if (el) { const v = s[d.key] ?? d.def; el.value = v; this.$('val-' + d.key).textContent = d.fmt(+v); } }
      else if (d.type === 'toggle') { const el = this.$('set-' + d.key); if (el) el.checked = (s[d.key] ?? d.def) !== false; }
      else if (d.type === 'button') { const el = this.$('setbtn-' + d.cmd); if (el) el.innerHTML = withIcons(esc(d.text(s))); }
    }
    const bots = this.$('set-bots'); if (bots) bots.textContent = s.bots;
  }
  render_settings() {
    this.buildSettings();
    this.syncSettingValues();
    this.setSettingsTab(this.setTab || 'video');
  }
  render_controls() {}
  render_quests() {
    const save = this.game.save.data;
    this.$('quest-log').innerHTML = STORY.map((ch, i) => {
      const done = i < save.story.chapter || (save.story.complete && i === STORY.length - 1);
      return `<div class="qlog ${done ? 'done' : ''} ${i === save.story.chapter ? 'cur' : ''}"><b>${esc(ch.title)}</b> ${done ? '✓' : i === save.story.chapter ? '◀ current' : ''}<p class="muted small">${esc(ch.intro)}</p></div>`;
    }).join('') + `<p class="muted">Spire Keys: ${Math.min(4, save.story.keycards.length)}/4 · Allies rescued: ${save.story.rescued.length}/3 · Deaths: ${save.stats.deaths} · Best endless depth: ${save.stats.bestDepth}</p><button class="focusable" data-cmd="back">Back</button>`;
  }
  render_phoenix(d) {
    if (!d) return;
    this.$('phoenix-stats').innerHTML = `<div class="kv"><span>Depth reached</span><b>${d.depth}</b></div><div class="kv"><span>Enemies defeated</span><b>${d.kills}</b></div><div class="kv"><span>Glints collected (kept)</span><b>${d.glints}</b></div><div class="kv"><span>Star Seeds collected (kept)</span><b>${d.starSeeds}</b></div><div class="kv"><span>Run items lost</span><b>${d.lost}</b></div>`;
  }
  render_victory() { const [t, p] = this.victoryText || STORY[STORY.length - 1].end; this.$('victory-title').innerHTML = withIcons(`🏆 ${esc(t)} 🏆`); this.$('victory-text').textContent = p; }

  /* ---------------- HUD ---------------- */
  show(el, on) { const e = typeof el === 'string' ? this.$(el) : el; e.classList.toggle('hidden', !on); }
  setHudVisible(on) { document.body.classList.toggle('playing', !!on); this.show('hud', on); this.updateTouchVisibility(); }
  set(id, value, prop = 'textContent') { if (this.cache[id + prop] === value) return; this.cache[id + prop] = value; const el = this.$(id); if (el) el[prop] = value; }
  setStyle(id, prop, value) { const k = id + '.' + prop; if (this.cache[k] === value) return; this.cache[k] = value; const el = this.$(id); if (el) { if (prop.startsWith('--')) el.style.setProperty(prop, value); else el.style[prop] = value; } }
  weaponChanged() { this.cache.weapons = null; }
  hurtFlash(k) {
    const st = this.game.save.data.settings;
    if (st.haptics !== false && navigator.vibrate) { try { navigator.vibrate(Math.min(120, 25 + k * 300)); } catch {} }
    if (st.hurtFlash === false) return; const v = this.$('hurt-vignette'); v.style.opacity = Math.min(0.85, 0.25 + k * 2.5); clearTimeout(this._hv); this._hv = setTimeout(() => { v.style.opacity = 0; }, 140); }
  update(dt) {
    const g = this.game, p = g.localPlayer;
    this.updateWorldText(dt);
    this.updateAnnounce(dt);
    if (!p || g.state !== 'play') return;
    const st = p.stats;
    this.set('pf-name', `${p.def.name} · Lv ${g.playerLevel()}${g.coop.connected ? ' — ' + g.save.data.settings.playerName : ''}`);
    { const lv = g.playerLevel(); this.setStyle('xp-fill', 'width', `${lv >= MAX_LEVEL ? 100 : Math.min(100, (g.save.data.xp / xpToNext(lv)) * 100)}%`); }
    const hpK = Math.max(0, Math.min(1, p.hp / st.maxHp));
    this.setStyle('hp-fill', 'width', `${hpK * 100}%`);
    this.setStyle('hp-trail', 'width', `${hpK * 100}%`);
    if (this.cache.face !== p.charId) { this.cache.face = p.charId; this.$('pf-emoji').innerHTML = this.face(p.charId); }
    this.setStyle('pf-portrait', '--pc', p.def.color);
    const hpBand = hpK <= 0.3 ? 'low' : hpK <= 0.6 ? 'mid' : '';
    if (this.cache.hpBand !== hpBand) { this.cache.hpBand = hpBand; const pf = this.$('player-frame'); pf.classList.toggle('low', hpBand === 'low'); pf.classList.toggle('mid', hpBand === 'mid'); }
    this.set('hp-text', `${Math.ceil(p.hp)} / ${st.maxHp}`);
    this.show('shield-bar', st.shieldMax > 0 || p.shield > 0);
    this.setStyle('shield-fill', 'width', `${Math.min(100, (p.shield / Math.max(1, st.shieldMax || 60)) * 100)}%`);
    this.show('rage-bar', p.armor?.id === 'thorn');
    this.setStyle('rage-fill', 'width', `${p.rageT > 0 ? (p.rageT / 8) * 100 : p.rage}%`);
    this.$('rage-bar').classList.toggle('raging', p.rageT > 0);
    const buffs = [];
    if (p.charId === 'tumbler' && p.hp < st.maxHp * 0.4) buffs.push('⚡ Overclock');
    if (p.rageT > 0) buffs.push('😡 Rage');
    if (p.carT > 0) buffs.push(`🚗 ${p.carT.toFixed(0)}s`);
    if (p.bulkT > 0) buffs.push(`⛰ ${p.bulkT.toFixed(0)}s`);
    if (p.clawsT > 0) buffs.push(`🗡️ ${p.clawsT.toFixed(0)}s`);
    for (const [k, b] of Object.entries(p.buffs)) buffs.push(`${icon(BUFF_ICON[k] || 'spark')} ${b.t.toFixed(0)}s`);
    this.set('buffs', buffs.map((b) => `<span>${withIcons(b)}</span>`).join(''), 'innerHTML');
    // abilities
    const abs = [['dodge', p.def.dodge, p.def.dodgeName, p.cd.dodge, p.cdMax.dodge], ['special', p.def.special.id, p.def.special.name, p.cd.special, p.cdMax.special], ['alt', p.def.alt.id, p.def.alt.name, p.cd.alt, p.cdMax.alt], ['gadget', p.gadget?.id, p.gadget ? GADGETS[p.gadget.id].name : 'No Gadget', p.gadget ? p.cd.gadget : 0, p.cdMax.gadget]];
    for (const [key, ab, name, cd, max] of abs) {
      const ic = hasIcon(ab) ? icon(ab) : '', k = Math.max(0, Math.min(1, cd / Math.max(0.01, max)));
      const kStr = k.toFixed(3), tStr = cd > 0 ? cd.toFixed(cd < 3 ? 1 : 0) : '';
      const locked = !g.abilityUnlocked(key);
      for (const el of [this.$(`ab-${key}`), this.$(`tb-${key}-cd`)?.parentElement]) if (el && el.classList.contains('locked') !== locked) el.classList.toggle('locked', locked);
      const empty = key === 'gadget' && !p.gadget;
      this.set(`ab-${key}-icon`, ic, 'innerHTML');
      this.set(`ab-${key}-name`, locked ? `Lv ${ABILITY_UNLOCKS[key]}` : name);
      this.setStyle(`ab-${key}`, '--cd', kStr);
      this.set(`ab-${key}-t`, tStr);
      this.set(`tb-${key}-icon`, ic || icon('box'), 'innerHTML');
      this.setStyle(`tb-${key}-cd`, '--cd', kStr);
      this.set(`tb-${key}-t`, tStr);
      const state = empty ? 'empty' : cd > 0 ? 'cooling' : 'ready';
      const prev = this.cache['abState' + key];
      if (prev !== state) {
        this.cache['abState' + key] = state;
        for (const el of [this.$(`ab-${key}`), this.$(`tb-${key}-cd`)?.parentElement]) {
          if (!el) continue;
          el.classList.toggle('cooling', state !== 'ready');
          el.classList.toggle('ready', state === 'ready');
          if (prev === 'cooling' && state === 'ready') { el.classList.remove('ready-flash'); void el.offsetWidth; el.classList.add('ready-flash'); }
        }
      }
    }
    const cw = p.weapons[p.wIndex];
    this.set('tb-swap-name', cw ? WEAPONS[cw.id].name.split(' ').slice(-1)[0].toUpperCase() : 'SWAP');
    // weapons
    const wkey = p.weapons.map((w) => w.uid).join() + '|' + p.wIndex + '|' + this.glyphSet;
    if (this.cache.weapons !== wkey) {
      this.cache.weapons = wkey;
      this.$('weapon-slots').innerHTML = [0, 1, 2, 3].map((i) => {
        const w = p.weapons[i];
        if (!w) return `<div class="wslot empty"><span class="wnum">${i + 1}</span></div>`;
        return `<div class="wslot ${i === p.wIndex ? 'active' : ''}" style="--rc:${RARITIES[w.rarity].color}">${this.weaponPic(w.id)}<span class="wnum">${i + 1}</span><span class="wname">${esc(WEAPONS[w.id].name)}</span></div>`;
      }).join('') + `<div class="wswap">${glyphHTML('swap', this.glyphSet)}</div>`;
    }
    // currencies
    const s = g.save.data;
    this.set('cur-schm', String(s.glints)); this.set('cur-seeds', String(s.starSeeds)); this.set('cur-parts', String(s.parts));
    this.set('dim-label', g.world.kind === 'hub' ? 'The Lantern Yard' : `${g.world.dim.name} · Depth ${g.run.depth}`);
    // quest tracker
    this.qtT -= dt;
    if (this.qtT <= 0) {
      this.qtT = 0.4;
      const q = g.quests.tracker();
      this.set('qt-title', q.title);
      this.set('qt-lines', q.lines.map((l) => `<li class="${l.done ? 'done' : ''}">${l.done ? icon('check') : icon('camp')} ${esc(l.text)}</li>`).join(''), 'innerHTML');
    }
    // boss bar
    const boss = g.enemies.boss && !g.enemies.boss.dead ? g.enemies.boss : null;
    this.show('boss-bar', !!boss);
    if (boss) {
      this.set('boss-name', boss.def.name); this.set('boss-title', boss.def.title);
      const bk = `${Math.max(0, boss.hp / boss.maxHp) * 100}%`;
      this.setStyle('boss-fill', 'width', bk);
      this.setStyle('boss-trail', 'width', bk);
      this.$('boss-bar').classList.toggle('invuln', boss.invulnerable);
      this.set('boss-phase', `Phase ${boss.phase + 1} / ${boss.def.phases.length}`);
      this.set('boss-pips', boss.def.phases.slice(1).map((th) => `<i style="left:${th * 100}%"></i>`).join(''), 'innerHTML');
    }
    // party frames
    const others = g.party.filter((m) => m !== p);
    const pkey = others.map((m) => `${m.netId}:${Math.ceil(m.hp)}:${m.downed}:${m.dead}:${(m.reviveProgress * 10) | 0}`).join('|');
    if (this.cache.party !== pkey) {
      this.cache.party = pkey;
      this.$('party-frames').innerHTML = others.map((m) => `<div class="pframe ${m.downed ? 'downed' : ''} ${m.dead ? 'dead' : ''}" style="--accent:${m.def.color}"><span class="pname">${m.isBot ? icon('bot') : icon('user')} ${esc(m.kind === 'remote' ? m.name : m.def.name)}</span><div class="pbar"><i style="width:${(m.hp / m.stats.maxHp) * 100}%"></i></div>${m.downed ? `<span class="pdown">DOWNED ${m.reviveProgress > 0 ? Math.round(m.reviveProgress * 100) + '%' : ''}</span>` : ''}</div>`).join('');
    }
    { const p2 = Math.hypot(p.vel.x, p.vel.z), rest = (p.onGround ? Math.min(3, p2 * 0.3) : 4) * (1 - (g.aimK || 0)); this._sp = Math.max(0, (this._sp || 0) * Math.exp(-11 * dt)); this.setStyle('crosshair', '--sp', (rest + this._sp).toFixed(1)); }
    this.updateCompass();
    this.set('fps', g.save.data.settings.showFps ? `${g.fps.toFixed(0)} fps` : '');
  }
  updateCompass() {
    const g = this.game, p = g.localPlayer;
    const yaw = g.camYaw;
    const strip = this.$('compass-markers');
    const marks = [['N', 0, 0, 1], ['E', -1, 0, 0], ['S', 0, 0, -1], ['W', 1, 0, 0]].map(([l, x, , z]) => ({ label: l, x: p.pos.x + x * 1000, z: p.pos.z + z * 1000, cls: 'cardinal' }));
    for (const o of g.objectiveMarkers()) marks.push(o);
    const html = marks.map((m) => {
      const a = Math.atan2(m.x - p.pos.x, m.z - p.pos.z);
      let d = a - yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      if (Math.abs(d) > 1.35) return '';
      const x = 50 - (d / 1.35) * 50;
      const dist = m.cls === 'cardinal' ? '' : `<small>${Math.round(Math.hypot(m.x - p.pos.x, m.z - p.pos.z))}m</small>`;
      return `<div class="cmark ${m.cls}" style="left:${x.toFixed(1)}%">${withIcons(m.label)}${dist}</div>`;
    }).join('');
    this.set('compass-markers', html, 'innerHTML');
  }
  setPrompt(text, action = 'interact', progress = null) {
    const el = this.$('interact-prompt');
    const use = this.$('tb-use');
    if (!text) { el.classList.add('hidden'); if (use) use.classList.remove('lit'); return; }
    el.classList.remove('hidden');
    if (use) use.classList.add('lit');
    const key = text + action + this.glyphSet;
    if (this.cache.prompt !== key) { this.cache.prompt = key; this.$('interact-text').innerHTML = `${glyphHTML(action, this.glyphSet)} ${esc(text)}`; }
    this.setStyle('interact-progress', 'width', progress != null ? `${progress * 100}%` : '0%');
  }
  rhythm(on, beat = 0, total = 16) {
    const el = this.$('rhythm');
    el.classList.toggle('hidden', !on);
    if (!on) return;
    el.innerHTML = `<div class="rh-title">RING IT BACK TO ME!</div><div class="rh-beats">${Array.from({ length: total }, (_, i) => `<i class="${i < beat ? 'past' : i === beat ? 'now' : ''} ${i % 2 === 0 ? 'ring' : ''}"></i>`).join('')}</div><div class="rh-hint">${glyphHTML('jump', this.glyphSet)} Jump the rings!</div>`;
  }

  /* ---------------- announcements & toasts ---------------- */
  announce(title, sub = '') { this.announceQ.push({ title, sub }); if (this.announceQ.length > 3) this.announceQ.shift(); }
  updateAnnounce(dt) {
    const el = this.$('announce');
    this.announceT -= dt;
    if (this.announceT <= 0 && this.announceQ.length) {
      const a = this.announceQ.shift();
      el.innerHTML = `<div class="a-title">${withIcons(esc(a.title))}</div>${a.sub ? `<div class="a-sub">${withIcons(esc(a.sub))}</div>` : ''}`;
      el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
      this.announceT = 2.6;
    }
    if (this.announceT <= 0) el.classList.remove('show');
  }
  savedFlash(text = 'Saved') {
    const el = this.$('save-flash'); if (!el) return;
    el.querySelector('span').textContent = text;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  }
  toast(text, color = '#e8f6ff') {
    const box = this.$('toasts');
    const el = document.createElement('div');
    el.className = 'toast'; el.style.setProperty('--tc', color); el.innerHTML = withIcons(esc(text));
    box.prepend(el);
    while (box.children.length > 6) box.lastChild.remove();
    setTimeout(() => el.classList.add('fade'), 3800);
    setTimeout(() => el.remove(), 4500);
  }
  /** Large lower-third title used when a place or a boss is introduced. */
  titleCard({ kicker = '', title, sub = '', boss = false }) {
    const el = this.$('titlecard'); clearTimeout(this._tc); clearTimeout(this._tc2);
    el.innerHTML = `<div class="tc-k">${esc(kicker)}</div><div class="tc-t">${esc(title)}</div><div class="tc-l"></div>${sub ? `<div class="tc-s">${esc(sub)}</div>` : ''}`;
    el.className = boss ? 'boss' : ''; void el.offsetWidth; el.classList.add('show');
    this.announceT = Math.max(this.announceT, 3.2); // queued announcements wait for the card
    this._tc = setTimeout(() => this.hideCard(true), boss ? 3300 : 4300);
  }
  hideCard() { const el = this.$('titlecard'); if (!el.classList.contains('show') || el.classList.contains('out')) return; el.classList.add('out'); clearTimeout(this._tc); this._tc2 = setTimeout(() => { el.className = ''; el.innerHTML = ''; }, 460); }
  /** Confirms a hit at the crosshair: white, gold for a critical, red for a kill. */
  hitmarker(kind = '') { if (this.game.save.data.settings.crosshair === false) return; const el = this.$('hitmark'), now = performance.now(); if (kind !== 'kill' && this._hmKill > now) return; if (kind === 'kill') this._hmKill = now + 260; el.className = ''; void el.offsetWidth; el.className = `show ${kind}`; }
  /** Red arc on the side an attack came from. */
  hurtFrom(pos) {
    const g = this.game, p = g.localPlayer, box = this.$('hit-dir'); if (!p || box.children.length > 4) return;
    const a = g.camYaw - Math.atan2(pos.x - p.pos.x, pos.z - p.pos.z), i = document.createElement('i'); i.style.transform = `rotate(${a}rad)`; box.append(i); setTimeout(() => i.remove(), 1100);
  }
  spread(k) { this._sp = Math.min(9, (this._sp || 0) + 2.2 + k * 2.4); }
  face(id) { const u = portrait(this.game.renderer, id); return u ? `<img src="${u}" alt="">` : icon('user'); }
  weaponPic(id) { const u = weaponThumb(this.game.renderer, id); return u ? `<img class="wthumb" src="${u}" alt="">` : ''; }
  itemPic(it) { return it.kind === 'weapon' ? this.weaponPic(it.id) : icon(it.id) + ' '; }
  showLoading(text) {
    this.$('load-tip').textContent = TIPS[Math.floor(Math.random() * TIPS.length)]; this.$('loading-text').textContent = text; this.$('loading').classList.add('open'); }
  hideLoading() { this.$('loading').classList.remove('open'); }

  /* ---------------- world-anchored text ---------------- */
  number(pos, amount, o = {}) {
    if (this.game.save.data.settings.damageNumbers === false) return;
    if (this.numbers.length > 40) { const old = this.numbers.shift(); old.el.remove(); }
    const el = document.createElement('div');
    el.className = 'dmg-num' + (o.crit ? ' crit' : '') + (o.big ? ' big' : '');
    el.innerHTML = withIcons(esc((o.prefix || '') + amount + (o.crit ? '!' : '')));
    if (o.color) el.style.color = typeof o.color === 'number' ? hex(o.color) : o.color;
    this.worldLayer.appendChild(el);
    this.numbers.push({ el, pos: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.2, (Math.random() - 0.5) * 0.6)), t: 0, max: 0.9, vy: 2.2 });
  }
  say(text, anchor, color = '#ffffff') {
    if (this.speech.length > 8) { const old = this.speech.shift(); old.el.remove(); }
    for (const s of this.speech) if (s.anchor === anchor && anchor && anchor.isPlayer) { s.el.remove(); s.t = 99; }
    const el = document.createElement('div');
    el.className = 'speech'; el.textContent = text; el.style.setProperty('--sc', color);
    this.worldLayer.appendChild(el);
    this.speech.push({ el, anchor, t: 0, max: 2.4 });
  }
  updateWorldText(dt) {
    const cam = this.game.camera, v = this.v, W = window.innerWidth, H = window.innerHeight;
    const place = (el, p) => {
      v.copy(p).project(cam);
      if (v.z > 1 || v.z < -1) { el.style.display = 'none'; return; }
      el.style.display = '';
      el.style.transform = `translate(-50%,-50%) translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px)`;
    };
    for (let i = this.numbers.length - 1; i >= 0; i--) {
      const n = this.numbers[i];
      n.t += dt; n.pos.y += n.vy * dt; n.vy *= 0.94;
      if (n.t > n.max) { n.el.remove(); this.numbers.splice(i, 1); continue; }
      n.el.style.opacity = n.t > n.max * 0.6 ? 1 - (n.t - n.max * 0.6) / (n.max * 0.4) : 1;
      place(n.el, n.pos);
    }
    for (let i = this.speech.length - 1; i >= 0; i--) {
      const s = this.speech[i];
      s.t += dt;
      if (s.t > s.max) { s.el.remove(); this.speech.splice(i, 1); continue; }
      const a = s.anchor;
      const pos = a && a.pos ? v.set(a.pos.x, a.pos.y + (a.height || 2) + 0.5, a.pos.z).clone() : null;
      if (!pos) { s.el.style.display = 'none'; continue; }
      s.el.style.opacity = s.t > s.max - 0.4 ? (s.max - s.t) / 0.4 : 1;
      place(s.el, pos);
    }
  }
  clearWorldText() {
    for (const n of this.numbers) n.el.remove(); for (const s of this.speech) s.el.remove(); this.numbers = []; this.speech = [];
    this.announceQ = []; this.announceT = 0; this.$('announce').classList.remove('show'); this.rhythm(false);
  }
}
