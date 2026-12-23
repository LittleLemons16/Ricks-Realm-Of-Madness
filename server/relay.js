#!/usr/bin/env node
// =============================================================================
// server/relay.js — zero-dependency static file server + WebSocket co-op relay
// for Rick's Realm of Madness.
//
//   node server/relay.js            → http://localhost:8787  (game)
//                                     ws://localhost:8787/ws (co-op relay)
//   PORT=9000 HOST=0.0.0.0 node server/relay.js
//
// Relay protocol (JSON text frames):
//   client → {type:'join', room, from}            joins a room
//   client → {type, data, from, to?}              relayed to everyone else in
//                                                 the room, or only to `to`
//   server → {type:'bye', from} on disconnect     so peers drop the player
// The relay never inspects game data; the host client is authoritative.
// =============================================================================
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = parseInt(process.env.PORT || '8787', 10);
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = path.resolve(__dirname, '..');
const MAX_PAYLOAD = 1 << 20; // 1 MiB per message
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};

/* ---------------------------------------------------------------- static */
const server = http.createServer((req, res) => {
  let urlPath;
  try { urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); res.end('Bad request'); return; }
  if (urlPath === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, rooms: rooms.size, clients: clients.size })); return; }
  if (urlPath.endsWith('/')) urlPath += 'index.html';
  const file = path.resolve(ROOT, '.' + urlPath);
  if (!file.startsWith(ROOT + path.sep) || /[\\/]\.(git|env)/.test(file) || file.includes(`${path.sep}node_modules${path.sep}`)) { res.writeHead(403); res.end('Forbidden'); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache' });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
});

/* ---------------------------------------------------------------- websocket */
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const rooms = new Map();   // room -> Set<client>
const clients = new Set();

server.on('upgrade', (req, socket) => {
  const pathname = (req.url || '').split('?')[0];
  const key = req.headers['sec-websocket-key'];
  if (pathname !== '/ws' || !key || String(req.headers.upgrade).toLowerCase() !== 'websocket') {
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return;
  }
  const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
  socket.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${accept}`, '', ''].join('\r\n'));
  socket.setNoDelay(true);
  const client = { socket, buf: Buffer.alloc(0), frag: null, room: null, id: null, alive: true };
  clients.add(client);
  socket.on('data', (chunk) => { client.buf = Buffer.concat([client.buf, chunk]); parseFrames(client); });
  socket.on('close', () => drop(client));
  socket.on('error', () => drop(client));
});

function parseFrames(c) {
  while (c.buf.length >= 2) {
    const b0 = c.buf[0], b1 = c.buf[1];
    const fin = (b0 & 0x80) !== 0, op = b0 & 0x0f, masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f, off = 2;
    if (len === 126) { if (c.buf.length < 4) return; len = c.buf.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (c.buf.length < 10) return; const hi = c.buf.readUInt32BE(2); len = hi * 2 ** 32 + c.buf.readUInt32BE(6); off = 10; }
    if (len > MAX_PAYLOAD) { closeClient(c, 1009); return; }
    if (!masked) { closeClient(c, 1002); return; } // clients must mask
    if (c.buf.length < off + 4 + len) return;
    const mask = c.buf.subarray(off, off + 4);
    const payload = Buffer.from(c.buf.subarray(off + 4, off + 4 + len));
    for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
    c.buf = c.buf.subarray(off + 4 + len);
    if (op === 0x8) { closeClient(c, 1000); return; }
    if (op === 0x9) { sendFrame(c, payload, 0xA); continue; }
    if (op === 0xA) { c.alive = true; continue; }
    if (op === 0x1 || op === 0x2) { if (fin) onMessage(c, payload); else c.frag = [payload]; continue; }
    if (op === 0x0 && c.frag) {
      c.frag.push(payload);
      const total = c.frag.reduce((s, b) => s + b.length, 0);
      if (total > MAX_PAYLOAD) { closeClient(c, 1009); return; }
      if (fin) { const all = Buffer.concat(c.frag); c.frag = null; onMessage(c, all); }
    }
  }
}

function sendFrame(c, data, op = 0x1) {
  if (c.socket.destroyed) return;
  const payload = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const n = payload.length;
  let header;
  if (n < 126) { header = Buffer.from([0x80 | op, n]); }
  else if (n < 65536) { header = Buffer.alloc(4); header[0] = 0x80 | op; header[1] = 126; header.writeUInt16BE(n, 2); }
  else { header = Buffer.alloc(10); header[0] = 0x80 | op; header[1] = 127; header.writeUInt32BE(Math.floor(n / 2 ** 32), 2); header.writeUInt32BE(n >>> 0, 6); }
  c.socket.write(Buffer.concat([header, payload]));
}

function onMessage(c, payload) {
  let m;
  try { m = JSON.parse(payload.toString('utf8')); } catch (e) { return; }
  if (!m || typeof m !== 'object' || typeof m.type !== 'string') return;
  if (m.type === 'join') {
    const room = String(m.room || 'lantern').slice(0, 64);
    leaveRoom(c);
    c.room = room; c.id = String(m.from || '').slice(0, 32) || ('anon' + Math.random().toString(36).slice(2, 8));
    if (!rooms.has(room)) rooms.set(room, new Set());
    rooms.get(room).add(c);
    log(`+ ${c.id} joined "${room}" (${rooms.get(room).size} in room)`);
    return;
  }
  if (!c.room) return;
  m.from = c.id; // never trust a spoofed sender id
  const text = JSON.stringify(m);
  for (const other of rooms.get(c.room) || []) {
    if (other === c) continue;
    if (m.to && other.id !== m.to) continue;
    sendFrame(other, text);
  }
}

function leaveRoom(c) {
  if (!c.room) return;
  const set = rooms.get(c.room);
  if (set) {
    set.delete(c);
    const bye = JSON.stringify({ type: 'bye', data: {}, from: c.id });
    for (const other of set) sendFrame(other, bye);
    if (!set.size) rooms.delete(c.room);
  }
  log(`- ${c.id} left "${c.room}"`);
  c.room = null;
}

function closeClient(c, code = 1000) {
  try { const b = Buffer.alloc(2); b.writeUInt16BE(code, 0); sendFrame(c, b, 0x8); } catch (e) { /* ignore */ }
  try { c.socket.end(); } catch (e) { /* ignore */ }
  drop(c);
}
function drop(c) {
  if (!clients.has(c)) return;
  clients.delete(c);
  leaveRoom(c);
  try { c.socket.destroy(); } catch (e) { /* ignore */ }
}

// keep-alive: ping every 20s, drop clients that never answer
setInterval(() => {
  for (const c of clients) {
    if (!c.alive) { drop(c); continue; }
    c.alive = false;
    sendFrame(c, Buffer.alloc(0), 0x9);
  }
}, 20000).unref();

function log(s) { if (!process.env.QUIET) console.log(`[relay ${new Date().toISOString().slice(11, 19)}] ${s}`); }

server.listen(PORT, HOST, () => {
  console.log(`Rick's Realm of Madness`);
  console.log(`  Game:        http://localhost:${PORT}/`);
  console.log(`  Co-op relay: ws://localhost:${PORT}/ws`);
  console.log(`  (LAN players: use http://<this-machine-ip>:${PORT}/ — the relay URL defaults to the same host)`);
});
