// Live-Server für das Kemmler-Weihnachtsquiz (z. B. auf Render).
// Liefert die Webseiten aus und hält den Spielstand im Arbeitsspeicher.
// Handys und Beamer sind per WebSocket verbunden. Es gelten dieselben Regeln wie in firestore.rules.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 10000;
const ROOT = __dirname;
const PUBLIC = ['index.html', 'host.html', 'css/', 'js/', 'original/', 'favicon.ico'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

// ---------- Spielstand ----------
// games: gid -> { doc, players: Map(uid -> {name, joinedAt}), answers: Map('q_uid' -> {uid,q,a,at}), touched }
const games = new Map();
const MAX_GAMES = 200, GAME_TTL = 36 * 3600 * 1000;
function cleanup() { const now = Date.now(); for (const [gid, g] of games) if (now - g.touched > GAME_TTL) games.delete(gid); }
setInterval(cleanup, 3600 * 1000).unref();

const fillTs = o => { const r = {}; for (const k of Object.keys(o)) r[k] = o[k] && typeof o[k] === 'object' && o[k].__ts === 1 ? Date.now() : o[k]; return r; };
const err = (code, msg) => { const e = new Error(msg || code); e.code = code; return e; };
const str = (v, max) => typeof v === 'string' && v.length <= max;
const GID = /^[A-Z0-9]{4,12}$/;

function getGame(gid) { if (!str(gid, 12) || !GID.test(gid)) throw err('invalid-argument', 'Spiel-Code ungültig'); return games.get(gid) || null; }

const ops = {
  createGame(c, [gid, data]) {
    if (!GID.test(gid || '') || !data || typeof data !== 'object') throw err('invalid-argument');
    if (games.has(gid)) throw err('already-exists');
    if (games.size >= MAX_GAMES) { cleanup(); if (games.size >= MAX_GAMES) throw err('resource-exhausted', 'Zu viele Spiele'); }
    if (data.host !== c.uid) throw err('permission-denied');
    if (JSON.stringify(data).length > 20000) throw err('invalid-argument');
    games.set(gid, { doc: fillTs(data), players: new Map(), answers: new Map(), touched: Date.now() });
    push(gid, 'game');
  },
  getGame(c, [gid]) { const g = getGame(gid); return g ? g.doc : null; },
  updateGame(c, [gid, patch]) {
    const g = getGame(gid); if (!g) throw err('not-found');
    if (g.doc.host !== c.uid) throw err('permission-denied');
    if (!patch || typeof patch !== 'object' || ('host' in patch && patch.host !== c.uid)) throw err('permission-denied');
    if (JSON.stringify(patch).length > 200000) throw err('invalid-argument');
    Object.assign(g.doc, fillTs(patch)); g.touched = Date.now();
    push(gid, 'game');
  },
  join(c, [gid, name]) {
    const g = getGame(gid); if (!g) throw err('not-found');
    if (!str(name, 40) || !name.trim()) throw err('permission-denied', 'Name ungültig');
    if (!g.players.has(c.uid) && g.players.size >= 2000) throw err('resource-exhausted', 'Spiel ist voll');
    g.players.set(c.uid, { name: name.trim(), joinedAt: Date.now() }); g.touched = Date.now();
    push(gid, 'players');
  },
  getPlayer(c, [gid]) { const g = getGame(gid); return g && g.players.get(c.uid) || null; },
  answer(c, [gid, q, a]) {
    const g = getGame(gid); if (!g) throw err('not-found');
    if (!Number.isInteger(q) || !Number.isInteger(a) || a < 0 || a > 3) throw err('permission-denied');
    if (g.doc.phase !== 'question' || g.doc.q !== q) throw err('permission-denied', 'Frage ist geschlossen');
    const id = q + '_' + c.uid;
    if (g.answers.has(id)) throw err('permission-denied', 'Schon geantwortet');
    g.answers.set(id, { uid: c.uid, q, a, at: Date.now() });
    push(gid, 'answers', q);
  },
  getMyAnswer(c, [gid, q]) { const g = getGame(gid); return g && g.answers.get(q + '_' + c.uid) || null; },
  sub(c, [sid, kind, gid, q]) {
    if (!str(sid, 20) || c.subs.size > 20) throw err('invalid-argument');
    const g = getGame(gid);
    if (kind !== 'game') { if (!g) throw err('not-found'); if (g.doc.host !== c.uid) throw err('permission-denied'); }
    if (!['game', 'players', 'answers'].includes(kind)) throw err('invalid-argument');
    c.subs.set(sid, { kind, gid, q });
    send(c, { t: 'ev', sid, data: snapshot(kind, gid, q) });
  },
  unsub(c, [sid]) { c.subs.delete(sid); }
};

function snapshot(kind, gid, q) {
  const g = games.get(gid);
  if (kind === 'game') return g ? g.doc : null;
  if (!g) return [];
  if (kind === 'players') return Array.from(g.players, ([uid, p]) => ({ uid, ...p }));
  return Array.from(g.answers.values()).filter(a => a.q === q);
}

// Änderungen an alle Abonnenten schicken. Spielerliste und Antworten werden gebündelt (max. alle 250 ms).
const clients = new Set();
const pendingPush = new Map();
function push(gid, kind, q) {
  if (kind === 'game') return flush(gid, kind, q);
  const key = gid + '|' + kind + '|' + q;
  if (pendingPush.has(key)) return;
  pendingPush.set(key, setTimeout(() => { pendingPush.delete(key); flush(gid, kind, q); }, 250));
}
function flush(gid, kind, q) {
  let msg = null;
  for (const c of clients) for (const [sid, s] of c.subs) {
    if (s.gid !== gid || s.kind !== kind || (kind === 'answers' && s.q !== q)) continue;
    if (!msg) msg = JSON.stringify(snapshot(kind, gid, q));
    if (c.ws.readyState === 1) c.ws.send('{"t":"ev","sid":' + JSON.stringify(sid) + ',"data":' + msg + '}');
  }
}
function send(c, m) { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(m)); }

// ---------- HTTP: Webseiten ausliefern ----------
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let p = decodeURIComponent(url.pathname);
  if (p === '/healthz') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }
  if (p === '/api/config') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return res.end('{"server":true}'); }
  if (p === '/' || p === '') p = '/index.html';
  if (p === '/host' || p === '/beamer') p = '/host.html';
  const rel = path.posix.normalize(p).replace(/^\/+/, '');
  if (rel.includes('..') || !PUBLIC.some(x => x.endsWith('/') ? rel.startsWith(x) : rel === x)) { res.writeHead(404); return res.end('Nicht gefunden'); }
  const file = path.join(ROOT, rel);
  fs.readFile(file, (e, buf) => {
    if (e) { res.writeHead(404); return res.end('Nicht gefunden'); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': rel.endsWith('.html') ? 'no-cache' : 'public, max-age=300', 'x-content-type-options': 'nosniff' });
    res.end(buf);
  });
});

// ---------- WebSocket ----------
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 256 * 1024 });
wss.on('connection', ws => {
  const c = { ws, uid: null, subs: new Map(), alive: true };
  clients.add(c);
  ws.on('pong', () => { c.alive = true; });
  ws.on('close', () => clients.delete(c));
  ws.on('error', () => {});
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (m.t === 'hello') {
      // Geheimer Schlüssel des Geräts -> öffentliche Kennung. Andere sehen nur die Kennung.
      if (!str(m.key, 100) || m.key.length < 16) return ws.close(4000, 'bad key');
      c.uid = crypto.createHash('sha256').update('kq:' + m.key).digest('hex').slice(0, 20);
      return send(c, { t: 'hello', uid: c.uid });
    }
    if (!c.uid || typeof m.id !== 'number' || !ops[m.op] || !Array.isArray(m.args)) return;
    try { const res = ops[m.op](c, m.args); send(c, { t: 'res', id: m.id, ok: true, res: res === undefined ? null : res }); }
    catch (e) { send(c, { t: 'res', id: m.id, ok: false, code: e.code || 'internal', msg: e.message }); }
  });
});
// Tote Verbindungen erkennen
// Zusätzlich ein Lebenszeichen auf Anwendungsebene, damit Handys hängende Verbindungen bemerken.
setInterval(() => { for (const c of clients) { if (!c.alive) { c.ws.terminate(); clients.delete(c); continue; } c.alive = false; try { c.ws.ping(); if (c.ws.readyState === 1) c.ws.send('{"t":"hb"}'); } catch (e) {} } }, 20000).unref();

server.listen(PORT, () => console.log('Weihnachtsquiz läuft auf Port ' + PORT));
