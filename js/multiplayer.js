/* ============================================================================
 * Multiplayer: friend codes, friends list, invites, party lobby.
 *
 * There is no game server. Players find each other through PeerJS (WebRTC with
 * a free public broker), loaded on demand. Every player owns a friend code; the
 * browser listens on the peer id `rrom1-<CODE>`. A friend is just a saved code:
 * "online" means that peer answered a ping. The party host's browser is the hub
 * of a star: guests connect to the host, the host relays between guests.
 *
 * Progress made in a party lives in its own save slot (see Game.enterProfile) and
 * is never mixed with the single-player save.
 * ========================================================================= */
const PEER_SRC = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
const PREFIX = 'rrom1-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MAX_PARTY = 4;

export function makeCode() { let c = ''; for (let i = 0; i < 6; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return c; }
export function cleanCode(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); }
export function makePartyId() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

let peerLoad = null;
export function loadPeerJS() {
  if (window.Peer) return Promise.resolve(window.Peer);
  if (!peerLoad) {
    peerLoad = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = PEER_SRC; s.async = true;
      s.onload = () => (window.Peer ? resolve(window.Peer) : reject(new Error('PeerJS missing')));
      s.onerror = () => { peerLoad = null; reject(new Error('Could not load the multiplayer library (offline?)')); };
      document.head.appendChild(s);
    });
  }
  return peerLoad;
}

export class Multiplayer {
  constructor(game) {
    this.game = game;
    this.peer = null; this.status = 'off'; this.error = '';
    this.role = 'none'; // none | host | guest
    this.party = null; // { id, name, hostCode, members:[{code,name}], started }
    this.hostConn = null; // guest -> host connection
    this.guestConns = new Map(); // host: code -> connection
    this.presence = new Map(); // friend code -> { online, lobby, name, at }
    this.invites = []; // pending incoming invites
    this.gameIn = null;
    this.probeTimer = null;
  }
  get data() { return this.game.solo.data.mp; }
  get code() { return this.data.code; }
  get myName() { return this.game.save.data.settings.playerName || 'Player'; }
  get inParty() { return this.role !== 'none'; }
  get active() { return this.inParty && !!this.party?.started; }
  changed() { this.game.ui.isOpen('mp') && this.game.ui.render('mp'); }

  /* ---------------- peer lifecycle ---------------- */
  async start() {
    if (this.status === 'ready' || this.status === 'starting') return;
    this.status = 'starting'; this.error = ''; this.changed();
    try {
      const Peer = await loadPeerJS();
      await new Promise((resolve, reject) => {
        const p = new Peer(PREFIX + this.code);
        this.peer = p;
        const t = setTimeout(() => reject(new Error('Could not reach the multiplayer broker')), 12000);
        p.on('open', () => { clearTimeout(t); resolve(); });
        p.on('error', (e) => {
          if (this.status === 'starting') { clearTimeout(t); reject(e.type === 'unavailable-id' ? new Error('This friend code is already open in another tab or device.') : e); }
          else if (e.type !== 'peer-unavailable') this.error = e.message || String(e.type);
        });
        p.on('connection', (c) => this.onIncoming(c));
        p.on('disconnected', () => { try { p.reconnect(); } catch (e) { /* ignore */ } });
      });
      this.status = 'ready';
      this.probeAll();
      clearInterval(this.probeTimer);
      this.probeTimer = setInterval(() => { if (this.game.ui.isOpen('mp')) this.probeAll(); }, 20000);
    } catch (e) {
      this.status = 'error'; this.error = e.message || 'Connection failed';
      try { this.peer && this.peer.destroy(); } catch (e2) { /* ignore */ }
      this.peer = null;
    }
    this.changed();
  }
  stop() {
    clearInterval(this.probeTimer);
    this.leave();
    try { this.peer && this.peer.destroy(); } catch (e) { /* ignore */ }
    this.peer = null; this.status = 'off';
  }

  /* ---------------- friends ---------------- */
  addFriend(code, name = '') {
    code = cleanCode(code);
    if (code.length !== 6) return 'A friend code is 6 letters/numbers.';
    if (code === this.code) return "That's your own code.";
    const d = this.data;
    const f = d.friends.find((x) => x.code === code);
    if (f) { if (name) f.name = name; this.game.solo.save(); return ''; }
    d.friends.push({ code, name: name || 'Friend ' + code });
    this.game.solo.save();
    this.probe(code);
    return '';
  }
  removeFriend(code) { const d = this.data; d.friends = d.friends.filter((f) => f.code !== code); this.presence.delete(code); this.game.solo.save(); }
  friendName(code) { return this.data.friends.find((f) => f.code === code)?.name || code; }
  probeAll() { for (const f of this.data.friends) this.probe(f.code); }
  probe(code) {
    if (this.status !== 'ready') return;
    const c = this.peer.connect(PREFIX + code, { reliable: true });
    let done = false;
    const fin = (v) => { if (done) return; done = true; clearTimeout(t); try { c.close(); } catch (e) { /* ignore */ } this.presence.set(code, { ...v, at: Date.now() }); this.changed(); };
    const t = setTimeout(() => fin({ online: false }), 5000);
    c.on('open', () => c.send({ t: 'ping', code: this.code, name: this.myName }));
    c.on('data', (m) => { if (m && m.t === 'pong') { fin({ online: true, lobby: m.lobby, name: m.name }); const f = this.data.friends.find((x) => x.code === code); if (f && m.name && f.name !== m.name) { f.name = m.name; this.game.solo.saveSoon(); } } });
    c.on('error', () => fin({ online: false }));
  }

  /* ---------------- incoming connections ---------------- */
  onIncoming(c) {
    c.on('data', (m) => this.onData(c, m));
    c.on('close', () => this.onClose(c));
    c.on('error', () => this.onClose(c));
  }
  onData(c, m) {
    if (!m || typeof m !== 'object') return;
    switch (m.t) {
      case 'ping': c.send({ t: 'pong', name: this.myName, lobby: this.role === 'host' && !this.party.started }); break;
      case 'invite': this.onInvite(m); break;
      case 'join': this.onJoinRequest(c, m); break;
      case 'leave': this.dropGuest(c); break;
      case 'lobby': this.onLobby(m); break;
      case 'start': this.onStart(m); break;
      case 'kick': this.toastBad('The host removed you from the party.'); this.leave(); break;
      case 'full': this.toastBad(m.why || 'The party is not accepting players.'); this.leave(); break;
      case 'g': if (this.gameIn) { if (this.role === 'host') this.relay(m.m, c); this.gameIn(m.m); } break;
    }
  }
  onClose(c) {
    if (c === this.hostConn) { this.hostConn = null; if (this.inParty) { this.toastBad('The host closed the party.'); this.leave(); } return; }
    this.dropGuest(c);
  }
  toastBad(t) { this.game.toast(t, '#ff9a6a'); }

  /* ---------------- party: host side ---------------- */
  createParty({ partyId = null, name = '' } = {}) {
    if (this.status !== 'ready') return 'Multiplayer is not connected yet.';
    this.leave();
    const id = partyId || makePartyId();
    const known = this.data.parties[id];
    this.role = 'host';
    this.party = { id, name: name || known?.name || `${this.myName}'s party`, hostCode: this.code, members: [{ code: this.code, name: this.myName }], started: false };
    this.broadcastLobby();
    this.changed();
    return '';
  }
  broadcastLobby() {
    if (this.role !== 'host') return;
    const m = { t: 'lobby', id: this.party.id, name: this.party.name, hostCode: this.party.hostCode, members: this.party.members, started: this.party.started };
    for (const c of this.guestConns.values()) { try { c.send(m); } catch (e) { /* ignore */ } }
    this.changed();
  }
  onJoinRequest(c, m) {
    const code = cleanCode(m.code);
    if (this.role !== 'host' || !this.party) { c.send({ t: 'full', why: 'That player is not hosting a party right now.' }); return; }
    const existing = this.party.members.find((x) => x.code === code);
    if (this.party.started && !existing) { c.send({ t: 'full', why: 'That party already started.' }); return; }
    if (!existing && this.party.members.length >= MAX_PARTY) { c.send({ t: 'full', why: 'The party is full (4 players).' }); return; }
    if (existing) { this.guestConns.set(code, c); existing.name = m.name || existing.name; } else { this.party.members.push({ code, name: m.name || 'Player' }); this.guestConns.set(code, c); }
    c._code = code;
    this.game.toast(`${m.name || code} joined the lobby`, '#6cff4c');
    this.game.audio.play('revive');
    this.data.friends.some((f) => f.code === code) || code === this.code || this.data.friends.push({ code, name: m.name || 'Friend ' + code });
    this.game.solo.save();
    this.broadcastLobby();
  }
  dropGuest(c) {
    const code = c._code;
    if (!code || this.guestConns.get(code) !== c) return;
    this.guestConns.delete(code);
    if (this.role === 'host' && this.party) {
      const mem = this.party.members.find((x) => x.code === code);
      this.party.members = this.party.members.filter((x) => x.code !== code);
      if (mem) this.game.toast(`${mem.name} left the lobby`, '#ff9a6a');
      this.broadcastLobby();
    }
  }
  invite(code) {
    if (this.role !== 'host' || this.status !== 'ready') return;
    if (this.party.members.length >= MAX_PARTY) { this.toastBad('The party is full.'); return; }
    const c = this.peer.connect(PREFIX + code, { reliable: true });
    const t = setTimeout(() => { try { c.close(); } catch (e) { /* ignore */ } this.toastBad(`${this.friendName(code)} is offline or not on the Multiplayer screen.`); }, 6000);
    c.on('open', () => { clearTimeout(t); c.send({ t: 'invite', code: this.code, name: this.myName, hostCode: this.code, partyId: this.party.id, partyName: this.party.name }); this.game.toast(`Invite sent to ${this.friendName(code)}`, '#6cff4c'); setTimeout(() => { try { c.close(); } catch (e) { /* ignore */ } }, 800); });
    c.on('error', () => { clearTimeout(t); });
  }
  kick(code) {
    const c = this.guestConns.get(code);
    if (c) { try { c.send({ t: 'kick' }); } catch (e) { /* ignore */ } setTimeout(() => this.dropGuest(c), 100); }
  }
  startParty() {
    if (this.role !== 'host') return;
    this.party.started = true;
    for (const c of this.guestConns.values()) { try { c.send({ t: 'start', id: this.party.id, name: this.party.name, members: this.party.members }); } catch (e) { /* ignore */ } }
    this.enterParty();
  }

  /* ---------------- party: guest side ---------------- */
  onInvite(m) {
    if (this.inParty) return;
    if (this.invites.some((i) => i.hostCode === m.hostCode && i.partyId === m.partyId)) return;
    this.invites.push({ from: m.name, hostCode: cleanCode(m.hostCode), partyId: m.partyId, partyName: m.partyName });
    this.game.onInvitesChanged();
  }
  declineInvite(i) { this.invites.splice(i, 1); this.game.onInvitesChanged(); }
  acceptInvite(i) { const inv = this.invites[i]; this.invites = []; this.game.onInvitesChanged(); if (inv) this.joinHost(inv.hostCode, inv.partyId, inv.partyName); }
  joinHost(hostCode, partyId = null, partyName = '') {
    hostCode = cleanCode(hostCode);
    if (this.status !== 'ready') return 'Multiplayer is not connected yet.';
    if (hostCode.length !== 6 || hostCode === this.code) return 'Enter your friend\'s 6-character code.';
    this.leave();
    this.role = 'guest';
    this.party = { id: partyId, name: partyName || 'Joining…', hostCode, members: [], started: false };
    const c = this.peer.connect(PREFIX + hostCode, { reliable: true });
    this.hostConn = c;
    const t = setTimeout(() => { if (this.hostConn === c && !this.party.members.length) { this.toastBad('Could not reach that player. Are they hosting a lobby?'); this.leave(); } }, 8000);
    c.on('open', () => { clearTimeout(t); c.send({ t: 'join', code: this.code, name: this.myName }); });
    c.on('data', (m) => this.onData(c, m));
    c.on('close', () => this.onClose(c));
    c.on('error', () => { clearTimeout(t); if (this.hostConn === c) { this.toastBad('Could not reach that player.'); this.leave(); } });
    this.changed();
    return '';
  }
  onLobby(m) {
    if (this.role !== 'guest') return;
    this.party = { id: m.id, name: m.name, hostCode: m.hostCode, members: m.members, started: this.party?.started || false };
    this.changed();
  }
  onStart(m) {
    if (this.role !== 'guest') return;
    this.party = { id: m.id, name: m.name, hostCode: this.party.hostCode, members: m.members, started: true };
    this.enterParty();
  }

  /* ---------------- shared ---------------- */
  enterParty() {
    const p = this.party;
    this.data.parties[p.id] = { name: p.name, members: p.members.map((x) => ({ ...x })), last: Date.now() };
    this.game.solo.save();
    this.game.beginPartySession(p);
  }
  leave() {
    const was = this.inParty && this.party?.started;
    if (was) this.game.coop.disconnect();
    if (this.hostConn) { try { this.hostConn.send({ t: 'leave' }); this.hostConn.close(); } catch (e) { /* ignore */ } }
    this.hostConn = null;
    for (const c of this.guestConns.values()) { try { c.close(); } catch (e) { /* ignore */ } }
    this.guestConns.clear();
    this.role = 'none'; this.party = null; this.gameIn = null;
    if (was) this.game.endPartySession();
    this.changed();
  }
  /** Game messages: guests send to the host, the host fans out. Receivers drop messages addressed to others. */
  sendGame(m) {
    const w = { t: 'g', m };
    if (this.role === 'host') for (const c of this.guestConns.values()) { try { c.send(w); } catch (e) { /* ignore */ } }
    else if (this.hostConn) { try { this.hostConn.send(w); } catch (e) { /* ignore */ } }
  }
  relay(m, from) { for (const c of this.guestConns.values()) if (c !== from) { try { c.send({ t: 'g', m }); } catch (e) { /* ignore */ } } }
  /** Factory handed to CoopNetwork so the game sync rides on the party connections. */
  transportFactory() {
    const mp = this;
    return (id, onMsg) => ({
      open() { mp.gameIn = (m) => { if (!m || m.from === id || (m.to && m.to !== id)) return; onMsg(m); }; return Promise.resolve(); },
      send(m) { mp.sendGame(m); },
      close() { mp.gameIn = null; },
    });
  }
}
