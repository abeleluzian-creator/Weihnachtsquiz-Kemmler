// Datenschicht: Firebase (echtes Live-Spiel) oder Demo (alles in einem Browser, zum Ausprobieren).
import { firebaseConfig } from './config.js';

const params = new URLSearchParams(location.search);

export async function getBackend() {
  if (params.has('emu')) return firebaseBackend({ apiKey: 'demo-key', projectId: 'demo-kemmler', authDomain: 'demo-kemmler.firebaseapp.com' }, true);
  if (firebaseConfig && !params.has('demo')) return firebaseBackend(firebaseConfig, false);
  return demoBackend();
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
