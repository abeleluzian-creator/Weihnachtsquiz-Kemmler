// Datenschicht: Firebase (echtes Live-Spiel) oder Demo (alles in einem Browser, zum Ausprobieren).
import { firebaseConfig } from './config.js';

const params = new URLSearchParams(location.search);

export async function getBackend() {
  if (params.has('emu')) return firebaseBackend({ apiKey: 'demo-key', projectId: 'demo-kemmler', authDomain: 'demo-kemmler.firebaseapp.com' }, true);
  if (firebaseConfig && !params.has('demo')) return firebaseBackend(firebaseConfig, false);
  if (!params.has('demo') && await hasServer()) return serverBackend();
  return demoBackend();
}

// Läuft die Seite auf unserem eigenen Server (z. B. Render)? Dann gibt es /api/config.
async function hasServer() {
  if (!/^https?:$/.test(location.protocol)) return false;
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(new URL('api/config', location.href), { signal: ctl.signal, cache: 'no-store' });
    clearTimeout(t);
    return r.ok && (await r.json()).server === true;
  } catch (e) { return false; }
}

// Eigener Server: eine WebSocket-Verbindung, verbindet sich bei Abbruch automatisch neu.
async function serverBackend() {
  let key = localStorage.getItem('kq-key');
  if (!key) { key = Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem('kq-key', key); }
  const url = new URL('ws', location.href); url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  let ws = null, uid = null, nextId = 1, nextSub = 1, retry = 0, okReady;
  let isReady = false, ready = new Promise(r => { okReady = r; });
  const calls = new Map(), subs = new Map();
  let lastMsg = Date.now();
  const status = on => { document.documentElement.classList.toggle('offline', !on); };
  function connect() {
    {
      const resolve = () => okReady();
      ws = new WebSocket(url);
      ws.onmessage = ev => {
        lastMsg = Date.now();
        const m = JSON.parse(ev.data);
        if (m.t === 'hello') {
          uid = m.uid; retry = 0; status(true); isReady = true; resolve();
          for (const [sid, s] of subs) ws.send(JSON.stringify({ t: 'req', id: nextId++, op: 'sub', args: [sid, s.kind, s.gid, s.q] }));
        } else if (m.t === 'res') {
          const c = calls.get(m.id); if (!c) return; calls.delete(m.id);
          if (m.ok) c.res(m.res); else { const e = new Error(m.msg || m.code); e.code = m.code; c.rej(e); }
        } else if (m.t === 'ev') { const s = subs.get(m.sid); if (s) s.cb(m.data); }
      };
      ws.onopen = () => { lastMsg = Date.now(); ws.send(JSON.stringify({ t: 'hello', key })); };
      ws.onclose = () => {
        ws.onclose = ws.onmessage = null;
        if (isReady) { isReady = false; ready = new Promise(r => { okReady = r; }); }
        status(false);
        for (const [, c] of calls) { const e = new Error('Verbindung unterbrochen'); e.code = 'unavailable'; c.rej(e); }
        calls.clear();
        retry = Math.min(retry + 1, 6);
        setTimeout(connect, 300 * retry * retry);
      };
    }
    return ready;
  }
  // Hängende Verbindung (z. B. nach gesperrtem Handy-Bildschirm): kein Lebenszeichen seit 45 s -> neu verbinden.
  const stale = () => { if (ws && ws.readyState === 1 && Date.now() - lastMsg > 45000) { const old = ws, h = old.onclose; try { old.close(); } catch (e) {} if (h) h(); } };
  setInterval(stale, 5000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') stale(); });
  await Promise.race([connect(), new Promise((_, rej) => setTimeout(() => rej(new Error('Server nicht erreichbar')), 60000))]);
  const call = async (op, ...args) => {
    while (!ws || ws.readyState !== 1) await ready.then(() => new Promise(r => setTimeout(r, 0)));
    return new Promise((res, rej) => { const id = nextId++; calls.set(id, { res, rej }); ws.send(JSON.stringify({ t: 'req', id, op, args })); });
  };
  const sub = (kind, gid, q, cb, err) => {
    const sid = 's' + nextSub++; subs.set(sid, { kind, gid, q, cb });
    call('sub', sid, kind, gid, q).catch(e => { if (e.code !== 'unavailable' && err) err(e); });
    return () => { subs.delete(sid); if (ws && ws.readyState === 1) call('unsub', sid).catch(() => {}); };
  };
  return {
    mode: 'server', get uid() { return uid; },
    ts: () => ({ __ts: 1 }),
    createGame: (gid, d) => call('createGame', gid, d),
    getGame: gid => call('getGame', gid),
    watchGame: (gid, cb, err) => sub('game', gid, null, cb, err),
    updateGame: (gid, patch) => call('updateGame', gid, patch),
    join: (gid, name) => call('join', gid, name),
    getPlayer: gid => call('getPlayer', gid),
    watchPlayers: (gid, cb, err) => sub('players', gid, null, cb, err),
    answer: (gid, q, a) => call('answer', gid, q, a),
    getMyAnswer: (gid, q) => call('getMyAnswer', gid, q),
    watchAnswers: (gid, q, cb, err) => sub('answers', gid, q, cb, err)
  };
}

// Firestore-Zeitstempel in Millisekunden umwandeln (auch verschachtelt).
function plain(v) {
  if (v && typeof v.toMillis === 'function') return v.toMillis();
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === 'object') { const o = {}; for (const k in v) o[k] = plain(v[k]); return o; }
  return v;
}

async function firebaseBackend(cfg, emu) {
  const F = await import('./vendor/firebase.js');
  const app = F.initializeApp(cfg);
  const auth = F.getAuth(app);
  const db = F.initializeFirestore(app, { localCache: F.memoryLocalCache(), experimentalAutoDetectLongPolling: true });
  if (emu) {
    F.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    F.connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  const user = await new Promise((res, rej) => {
    const off = F.onAuthStateChanged(auth, u => { if (u) { off(); res(u); } });
    F.signInAnonymously(auth).catch(e => { off(); rej(e); });
  });
  const uid = user.uid;
  const g = gid => F.doc(db, 'games', gid);
  const data = s => (s.exists() ? plain(s.data({ serverTimestamps: 'estimate' })) : null);
  return {
    mode: emu ? 'emulator' : 'firebase', uid,
    ts: () => F.serverTimestamp(),
    createGame: (gid, d) => F.setDoc(g(gid), d),
    getGame: async gid => data(await F.getDoc(g(gid))),
    watchGame: (gid, cb, err) => F.onSnapshot(g(gid), s => cb(data(s)), e => err && err(e)),
    updateGame: (gid, patch) => F.updateDoc(g(gid), patch),
    join: (gid, name) => F.setDoc(F.doc(db, 'games', gid, 'players', uid), { name, joinedAt: F.serverTimestamp() }),
    getPlayer: async gid => data(await F.getDoc(F.doc(db, 'games', gid, 'players', uid))),
    watchPlayers: (gid, cb, err) => F.onSnapshot(F.collection(db, 'games', gid, 'players'),
      s => cb(s.docs.map(d => ({ uid: d.id, ...plain(d.data({ serverTimestamps: 'estimate' })) }))), e => err && err(e)),
    answer: (gid, q, a) => F.setDoc(F.doc(db, 'games', gid, 'answers', q + '_' + uid), { uid, q, a, at: F.serverTimestamp() }),
    getMyAnswer: async (gid, q) => data(await F.getDoc(F.doc(db, 'games', gid, 'answers', q + '_' + uid))),
    watchAnswers: (gid, q, cb, err) => F.onSnapshot(F.query(F.collection(db, 'games', gid, 'answers'), F.where('q', '==', q)),
      s => cb(s.docs.filter(d => !d.metadata.hasPendingWrites).map(d => plain(d.data({ serverTimestamps: 'estimate' })))), e => err && err(e))
  };
}

// Demo: speichert alles im localStorage dieses Browsers. Jeder Tab ist eine eigene Person.
function demoBackend() {
  const KEY = 'kq-demo-db';
  let uid = sessionStorage.getItem('kq-demo-uid');
  if (!uid) { uid = 'u' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('kq-demo-uid', uid); }
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { games: {} }; } catch (e) { return { games: {} }; } };
  const subs = new Set();
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel(KEY) : null;
  const fire = () => subs.forEach(f => f());
  if (bc) bc.onmessage = fire;
  window.addEventListener('storage', e => { if (e.key === KEY) fire(); });
  const write = fn => { const d = load(); fn(d); localStorage.setItem(KEY, JSON.stringify(d)); if (bc) bc.postMessage(1); setTimeout(fire, 0); };
  const TS = { __ts: 1 };
  const fill = o => { const r = {}; for (const k in o) r[k] = o[k] && o[k].__ts ? Date.now() : o[k]; return r; };
  const watch = (get, cb) => { let last; const f = () => { const v = JSON.stringify(get(load())); if (v !== last) { last = v; cb(JSON.parse(v)); } }; subs.add(f); setTimeout(f, 0); return () => subs.delete(f); };
  const G = (d, gid) => d.games[gid];
  return {
    mode: 'demo', uid,
    ts: () => TS,
    createGame: async (gid, doc) => write(d => { d.games[gid] = { doc: fill(doc), players: {}, answers: {} }; }),
    getGame: async gid => { const x = G(load(), gid); return x ? x.doc : null; },
    watchGame: (gid, cb) => watch(d => (G(d, gid) ? G(d, gid).doc : null), cb),
    updateGame: async (gid, patch) => write(d => { const x = G(d, gid); if (!x) throw new Error('not-found'); Object.assign(x.doc, fill(patch)); }),
    join: async (gid, name) => write(d => { const x = G(d, gid); if (!x) throw new Error('not-found'); x.players[uid] = { name, joinedAt: Date.now() }; }),
    getPlayer: async gid => { const x = G(load(), gid); return x && x.players[uid] ? x.players[uid] : null; },
    watchPlayers: (gid, cb) => watch(d => (G(d, gid) ? Object.entries(G(d, gid).players).map(([u, p]) => ({ uid: u, ...p })) : []), cb),
    answer: async (gid, q, a) => {
      const d = load(), x = G(d, gid), id = q + '_' + uid;
      if (!x || x.doc.phase !== 'question' || x.doc.q !== q || x.answers[id]) { const e = new Error('permission-denied'); e.code = 'permission-denied'; throw e; }
      write(dd => { G(dd, gid).answers[id] = { uid, q, a, at: Date.now() }; });
    },
    getMyAnswer: async (gid, q) => { const x = G(load(), gid); return x ? x.answers[q + '_' + uid] || null : null; },
    watchAnswers: (gid, q, cb) => watch(d => (G(d, gid) ? Object.values(G(d, gid).answers).filter(a => a.q === q) : []), cb)
  };
}

export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Rangliste aus dem scores-Objekt: mehr Punkte zuerst, bei Gleichstand schnellere Gesamtzeit.
export function ranking(scores) {
  return Object.entries(scores || {}).map(([uid, s]) => ({ uid, p: s.p || 0, ms: s.ms || 0 }))
    .sort((a, b) => b.p - a.p || a.ms - b.ms || (a.uid < b.uid ? -1 : 1));
}
