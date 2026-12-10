// Beamer-Ansicht für die Spielleitung: Spiel anlegen, QR-Code zeigen, Fragen steuern, Rangliste.
import { getBackend, esc, ranking } from './backend.js';
import { ROUNDS } from './questions.js';

const FLAT = [];
ROUNDS.forEach((r, ri) => r.q.forEach((q, qi) => FLAT.push({ ...q, ri, qi, no: FLAT.length + 1, last: qi === r.q.length - 1 })));
const NQ = FLAT.length, L = 'ABCD';
const $ = id => document.getElementById(id);
const stage = $('stage');
const sleep = ms => new Promise(r => setTimeout(r, ms));

let be, LS, gid = null, game = null, players = [], answers = [], ansQ = null;
let offGame = null, offPlayers = null, offAns = null;
let lastKey = '', pressedKey = '', busy = false, showFull = false, qrBig = false;
let tm = { h: 0, left: 0, total: 0, done: false };
let autoT = 0, autoLeft = 0, allTimer = 0;

// ---------- Hilfen ----------
function toast(msg) { const e = $('err'); e.textContent = msg; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 7000); }
function fail(e) { console.error(e); toast('Fehler: ' + (e && (e.code || e.message) || e) + '. Bitte Internetverbindung prüfen.'); }
async function upd(patch) { try { await be.updateGame(gid, patch); } catch (e) { pressedKey = ''; fail(e); } }
const nameOf = () => { const m = {}; players.forEach(p => { m[p.uid] = p.name; }); return m; };
function joinUrl() {
  const u = new URL('index.html', location.href);
  u.search = ''; u.hash = '';
  u.searchParams.set('g', gid);
  const p = new URLSearchParams(location.search);
  if (p.has('demo')) u.searchParams.set('demo', '1');
  if (p.has('emu')) u.searchParams.set('emu', '1');
  return u.toString();
}
function qrSvg(text) {
  const q = window.qrcode(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true, alt: 'QR-Code zum Mitspielen' });
}
function newCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const r = crypto.getRandomValues(new Uint8Array(6)); return Array.from(r, x => A[x % A.length]).join(''); }

const G = [['or', '#ff7b7b', '#b3121f'], ['og', '#ffe28f', '#c98a00'], ['ob', '#a8d6ff', '#1f63b8'], ['ow', '#ffffff', '#a9bfb4']].map(([k, a, c]) => `<radialGradient id="${k}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${c}"/></radialGradient>`).join('');
const garland = seed => {
  let s = seed, b = ''; const r = () => (s = s * 16807 % 2147483647) / 2147483647, C = ['or', 'og', 'ob', 'ow'];
  for (let x = 34; x < 2390; x += 62) {
    const k = Math.min(3, Math.floor((x + 20) / 610)), t = (x + 20 - k * 610) / 610, y = 10 + 160 * t * (1 - t), ln = 14 + r() * 46, rad = 13 + r() * 11, cy = y + ln + 8 + rad, c = C[Math.floor(r() * 4)];
    b += `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + ln}" stroke="#f4b81c" stroke-width="1.5" opacity=".7"/><rect x="${x - 5}" y="${y + ln}" width="10" height="9" rx="2" fill="#f4b81c"/><circle cx="${x}" cy="${cy}" r="${rad}" fill="url(#${c})"/><ellipse cx="${x - rad * .35}" cy="${cy - rad * .4}" rx="${rad * .28}" ry="${rad * .18}" fill="#fff" opacity=".55"/>`;
  }
  const d = 'M-20 10Q285 90 590 10Q895 90 1200 10Q1505 90 1810 10Q2115 90 2420 10';
  return `<svg class="garland" viewBox="0 0 2400 180" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><defs>${G}</defs>${b}<path d="${d}" fill="none" stroke="#1d6b4c" stroke-width="12" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#3a9a6f" stroke-width="4" stroke-dasharray="2 7" stroke-linecap="round"/></svg>`;
};
const bauble = n => `<svg class="bb" viewBox="0 0 200 240" aria-hidden="true"><defs><radialGradient id="bbg" cx=".33" cy=".3" r=".9"><stop offset="0" stop-color="#ff8080"/><stop offset=".5" stop-color="#e2333f"/><stop offset="1" stop-color="#7d0c16"/></radialGradient></defs><circle cx="100" cy="13" r="9" fill="none" stroke="#f4b81c" stroke-width="5"/><rect x="74" y="22" width="52" height="28" rx="6" fill="#f4b81c"/><rect x="74" y="42" width="52" height="8" fill="#c98a00"/><circle cx="100" cy="144" r="94" fill="url(#bbg)"/><path d="M24 92Q100 114 176 92M32 204Q100 224 168 204" stroke="#f4b81c" stroke-width="5" fill="none" opacity=".85"/><ellipse cx="58" cy="112" rx="18" ry="11" fill="#fff" opacity=".3" transform="rotate(-35 58 112)"/><text x="100" y="178" text-anchor="middle" font-family="Fredoka,Nunito,sans-serif" font-weight="700" font-size="96" fill="#fff">${n}</text></svg>`;
(() => { let sh = ''; for (let i = 0; i < 46; i++) { const z = (2 + Math.random() * 5).toFixed(1); sh += `<i style="left:${(Math.random() * 100).toFixed(1)}%;width:${z}px;height:${z}px;--dx:${Math.round(Math.random() * 80 - 40)}px;animation-duration:${(9 + Math.random() * 12).toFixed(1)}s;animation-delay:-${(Math.random() * 20).toFixed(1)}s"></i>`; } $('snow').innerHTML = sh; })();

let ac = null;
function audio() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) { ac = null; } }
function gong() { if (!ac) return; try { const t = ac.currentTime; [523.25, 659.25, 783.99].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), s = t + i * .12; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(.25, s + .02); g.gain.exponentialRampToValueAtTime(.001, s + 1.2); o.connect(g).connect(ac.destination); o.start(s); o.stop(s + 1.3); }); } catch (e) {} }

// ---------- Start ----------
async function boot() {
  try { be = await getBackend(); } catch (e) { $('boot').textContent = 'Keine Verbindung zur Datenbank: ' + (e.code || e.message) + '. Ist „Anonyme Anmeldung“ in Firebase eingeschaltet?'; return; }
  if (be.mode === 'demo' || be.mode === 'emulator') { const d = document.createElement('div'); d.className = 'demo'; d.textContent = be.mode === 'demo' ? 'Demo-Modus: nur in diesem Browser' : 'Test mit Emulator'; document.body.append(d); }
  LS = 'kq-host-game-' + be.mode;
  const saved = localStorage.getItem(LS);
  if (saved) {
    try { const g = await be.getGame(saved); if (g && g.host === be.uid) { attach(saved); return; } } catch (e) { console.warn(e); }
    localStorage.removeItem(LS);
  }
  renderSetup();
}

function renderSetup() {
  $('bNew').hidden = true; $('bQr').hidden = true; $('info').textContent = ''; $('pos').textContent = '';
  $('snow').hidden = false;
  stage.innerHTML = `<div class="scr">${garland(11)}<div class="setup"><h2>Neues Spiel anlegen</h2>
  <p class="note">${be.mode === 'demo' ? 'Demo-Modus: Es ist noch keine Firebase-Datenbank eingetragen. Zum Ausprobieren öffnest du die Mitspieler-Seite in weiteren Tabs dieses Browsers. Für die Feier bitte js/config.js ausfüllen (siehe README).' : 'Nach dem Anlegen erscheint der QR-Code. Alle scannen ihn mit dem Handy und geben ihren Namen ein.'}</p>
  <label for="sT">Ab wie vielen Mitspielern startet das Quiz automatisch?<input class="field" id="sT" type="number" min="1" max="1000" value="300"></label>
  <label for="sS">Sekunden pro Frage<input class="field" id="sS" type="number" min="5" max="120" value="30"></label>
  <label for="sA" style="display:flex;align-items:center;gap:12px;font-weight:800"><input id="sA" type="checkbox" checked style="width:26px;height:26px;accent-color:#f4b81c">Automatisch weiter (Auflösung und Top 10 je 8 Sekunden, dann die nächste Frage)</label>
  <p class="note">Du kannst jederzeit vorher mit „Jetzt starten“ beginnen. Jede richtige Antwort gibt 1 Punkt. Bei Gleichstand liegt vorne, wer schneller richtig geantwortet hat.</p>
  <div class="ctl"><button class="btn pri big" data-act="create">Spiel anlegen</button></div></div></div>`;
}

async function create() {
  const clamp = (v, a, b, d) => { v = parseInt(v, 10); return isNaN(v) ? d : Math.max(a, Math.min(b, v)); };
  const target = clamp($('sT').value, 1, 1000, 300), secs = clamp($('sS').value, 5, 120, 30), auto = $('sA').checked;
  const id = newCode();
  try {
    await be.createGame(id, { host: be.uid, created: be.ts(), phase: 'lobby', q: -1, ri: 0, target, secs, auto, top: [], scores: {}, scoredQ: -1, fin: 0, players: 0, cur: null, rev: null, podium: null });
    localStorage.setItem(LS, id); attach(id);
  } catch (e) { fail(e); }
}

function detach() { [offGame, offPlayers, offAns].forEach(f => f && f()); offGame = offPlayers = offAns = null; ansQ = null; answers = []; players = []; game = null; lastKey = ''; stopTimer(); clearAuto(); }

function attach(id) {
  detach(); gid = id;
  $('bNew').hidden = false; $('bQr').hidden = false;
  offPlayers = be.watchPlayers(gid, list => { players = list; onPlayers(); }, fail);
  offGame = be.watchGame(gid, g => { game = g; onGame(); }, fail);
}

// ---------- Reaktion auf Daten ----------
function onGame() {
  if (!game) { toast('Spiel nicht gefunden.'); localStorage.removeItem(LS); detach(); renderSetup(); return; }
  if (['question', 'closing', 'reveal'].includes(game.phase) && ansQ !== game.q) {
    if (offAns) offAns();
    ansQ = game.q; answers = [];
    offAns = be.watchAnswers(gid, game.q, list => { answers = list; onAnswers(); }, fail);
  }
  const key = [game.phase, game.q, game.ri, game.fin, !!game.rev].join('|');
  if (key !== lastKey) {
    const was = lastKey; lastKey = key; showFull = false;
    if (game.phase !== 'question') stopTimer();
    render();
    armAdvance();
    if (game.phase === 'question' && !was.startsWith('question|' + game.q + '|')) startTimer();
  }
  if (game.phase === 'closing') finalize();
  if (game.auto !== lastAuto) { lastAuto = game.auto; armAdvance(); }
  info();
}
// Automatisch weiter: Runde 5 s, Auflösung 8 s, Top 10 8 s, Podest 4 s je Platz.
let advT = 0, advLeft = 0, lastAuto;
function armAdvance() {
  clearInterval(advT); advT = 0;
  const btn = $('bAuto'); if (btn) { btn.hidden = !game || game.phase === 'lobby'; btn.textContent = game && game.auto ? 'Automatisch: an' : 'Automatisch: aus'; }
  const el = () => $('adv');
  if (!game || !game.auto) { if (el()) el().textContent = ''; return; }
  const d = { round: 5, reveal: 8, board: 8, final: game.fin < 3 ? 4 : 0 }[game.phase];
  if (!d) { if (el()) el().textContent = ''; return; }
  advLeft = d; const key = lastKey;
  const show = () => { if (el()) el().textContent = `weiter in ${advLeft} s`; };
  show();
  advT = setInterval(() => { advLeft--; show(); if (advLeft <= 0) { clearInterval(advT); advT = 0; if (lastKey === key) next(); } }, 1000);
}

function onPlayers() {
  info();
  if (!game) return;
  if (game.phase === 'lobby') {
    lobbyUpdate();
    if (players.length >= game.target && !autoT) startAuto();
  } else onAnswers();
}

function onAnswers() {
  const el = $('answered');
  if (!game || !el) return;
  const n = new Set(answers.map(a => a.uid)).size;
  el.innerHTML = `<b>${n}</b> von ${players.length} haben geantwortet`;
  if (game.phase === 'question' && players.length > 0 && n >= players.length && !allTimer) {
    allTimer = setTimeout(() => { allTimer = 0; if (game.phase === 'question') { el.innerHTML = '<b>Alle haben geantwortet!</b>'; closeQuestion(); } }, 1200);
  }
}

function info() {
  if (!game) return;
  $('info').innerHTML = `Spiel-Code <b>${esc(gid)}</b> · <b>${players.length}</b> Mitspieler`;
  $('pos').textContent = game.phase === 'question' || game.phase === 'reveal' || game.phase === 'closing' ? `Frage ${game.q + 1} von ${NQ}` : game.phase === 'lobby' ? 'Warten auf Mitspieler' : game.phase === 'final' ? 'Siegerehrung' : `Runde ${game.ri + 1} von ${ROUNDS.length}`;
}

// ---------- Ansichten ----------
function render() {
  $('snow').hidden = !(game.phase === 'lobby' || game.phase === 'final');
  const V = { lobby: vLobby, round: vRound, question: vQuestion, closing: vQuestion, reveal: vQuestion, board: vBoard, final: vFinal };
  stage.innerHTML = (V[game.phase] || vLobby)();
  if (game.phase === 'lobby') lobbyUpdate();
  if (['question', 'closing', 'reveal'].includes(game.phase)) { onAnswers(); drawTimer(); }
  if (qrBig) showQr();
}

function vLobby() {
  const url = joinUrl();
  return `<div class="scr"><div class="lobby"><div class="qr" id="qr">${qrSvg(url)}</div><div class="lob">
  <h1>Handy raus und mitspielen!</h1>
  <p class="url">QR-Code scannen oder öffnen:<br><b>${esc(url)}</b></p>
  <div class="count" id="cnt">0 <small>von ${game.target}</small></div>
  <div class="meter"><i id="mtr" style="width:0"></i></div>
  <div class="auto" id="auto"></div>
  <div class="names" id="names"></div>
  <div class="ctl"><button class="btn pri big" data-act="start">Jetzt starten</button></div></div></div></div>`;
}
function lobbyUpdate() {
  const c = $('cnt'); if (!c) return;
  c.innerHTML = `${players.length} <small>von ${game.target} Mitspielern</small>`;
  $('mtr').style.width = Math.min(100, players.length / game.target * 100).toFixed(1) + '%';
  const recent = players.slice().sort((a, b) => (b.joinedAt || 0) - (a.joinedAt || 0)).slice(0, 40);
  $('names').innerHTML = recent.map(p => `<span>${esc(p.name)}</span>`).join('');
  $('auto').textContent = autoT ? `Alle da! Das Quiz startet in ${autoLeft} …` : `Das Quiz startet automatisch bei ${game.target} Mitspielern.`;
}

function vRound() {
  const r = ROUNDS[game.ri];
  return `<div class="scr">${garland(29 + game.ri * 7)}<div class="hero">${bauble(game.ri + 1)}<h1>${esc(r.n)}</h1><p class="sub">Runde ${game.ri + 1} von ${ROUNDS.length} mit ${r.q.length} Fragen</p><div><button class="btn pri big" data-act="next">Erste Frage</button></div></div></div>`;
}

function vQuestion() {
  const q = FLAT[game.q], rev = game.phase === 'reveal' && game.rev, counts = rev ? game.rev.counts : [0, 0, 0, 0];
  const total = Math.max(1, counts.reduce((a, b) => a + b, 0));
  const btn = game.phase === 'reveal' ? `<span class="answered" id="adv"></span><button class="btn pri" data-act="next">Top 10 zeigen</button>`
    : game.phase === 'closing' ? '<button class="btn" disabled>Auswertung …</button>'
    : '<button class="btn red" data-act="next">Auflösen</button>';
  return `<div class="scr q${rev ? ' rev' : ''}"><div class="chipw"><span class="chip">${esc(ROUNDS[q.ri].n)}<b>Frage ${q.no} von ${NQ}</b></span><span class="answered" id="answered"></span></div>
  <h2 class="qt">${esc(q.t)}</h2>
  <div class="timer" id="tmr"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" class="bg"/><circle cx="50" cy="50" r="44" class="fg"/></svg><div class="n">${game.secs}</div></div>
  <div class="ans">${q.a.map((a, i) => `<div class="a a${i}${i === q.c && rev ? ' ok' : ''}"><span class="fill" style="width:${rev ? (counts[i] / total * 100).toFixed(1) : 0}%"></span><span class="l">${L[i]}</span><span class="tx">${esc(a)}</span><span class="vote">${rev ? counts[i] + ' · ' + Math.round(counts[i] / total * 100) + ' %' : ''}</span></div>`).join('')}</div>
  <p class="fact">${rev ? `<b>Lösung ${L[q.c]}: ${esc(q.a[q.c])}</b> · ${rev.right} von ${rev.total} richtig${rev.fast ? ` · am schnellsten richtig: <b>${esc(rev.fast.n)}</b> (${esc(rev.fast.s)} s)` : ''}<br>${esc(q.f)}` : ''}</p>
  <div class="ctl ctlq">${btn}</div></div>`;
}

function vBoard() {
  const top = game.top || [], q = FLAT[game.q], label = game.q === NQ - 1 ? 'Zur Siegerehrung' : q.last ? 'Nächste Runde' : 'Nächste Frage';
  return `<div class="scr board"><div class="head"><div><h2>Top 10 nach Frage ${q.no} von ${NQ}</h2><p class="sub">${game.players || 0} Mitspieler · auf dem Handy sieht jeder seinen eigenen Platz</p></div></div>
  <div class="top10">${top.map((r, i) => `<div class="tr${i < 3 ? ' m' + (i + 1) : ''}"><span class="pc">${i + 1}.</span><span class="rn">${esc(r.n)}</span><span class="p">${r.p} ${r.p === 1 ? 'Punkt' : 'Punkte'}</span></div>`).join('') || '<p class="sub">Noch keine Punkte.</p>'}</div>
  <div class="ctl"><span class="answered" id="adv"></span><button class="btn pri" data-act="next">${label}</button></div></div>`;
}

function vFinal() {
  if (showFull) {
    const list = ranking(game.scores), names = nameOf();
    return `<div class="scr full"><div class="head"><div><h2>Gesamte Rangliste</h2><p class="sub">${list.length} Mitspieler · bei Gleichstand entscheidet die Antwortzeit</p></div><div class="ctl" style="margin:0"><button class="btn" data-act="csv">Als Excel-Liste (CSV) speichern</button><button class="btn" data-act="podium">Zurück zum Podest</button></div></div>
    <div class="rank">${list.map((r, i) => `<div class="rk${i < 3 ? ' top' : ''}"><span class="pc">${i + 1}.</span><span class="rn">${esc(names[r.uid] || '–')}</span><span class="p">${r.p}</span><span class="t">${(r.ms / 1000).toFixed(1)} s</span></div>`).join('')}</div></div>`;
  }
  const pod = game.podium || [], cls = ['p2', 'p1', 'p3'], need = [2, 3, 1], place = [2, 1, 3], order = [pod[1], pod[0], pod[2]];
  return `<div class="scr fin"><h2 class="ft">${game.fin >= 3 ? 'Frohe Weihnachten!' : 'Und die Gewinner sind …'}</h2><div class="pod">${order.map((e, i) => { const show = game.fin >= need[i]; e = e || { n: '–', p: '' }; return `<div class="pl ${cls[i]}${show ? '' : ' hid'}"><div class="who">${show ? esc(e.n) : '?'}</div><div class="pts">${show && e.p !== '' ? esc(e.p) + ' Punkte' : ''}</div><div class="blk">${place[i]}</div></div>`; }).join('')}</div>
  <div class="ctl">${game.fin < 3 ? `<button class="btn pri" data-act="next">${['Platz 3 aufdecken', 'Platz 2 aufdecken', 'Sieger aufdecken'][game.fin]}</button>` : '<button class="btn pri" data-act="fullrank">Gesamte Rangliste</button>'}</div></div>`;
}

function showQr() {
  let o = $('qrov');
  if (!qrBig) { if (o) o.remove(); return; }
  if (!o) { o = document.createElement('div'); o.id = 'qrov'; o.dataset.act = 'qrsmall'; o.style.cssText = 'position:fixed;inset:0;z-index:25;background:rgba(3,18,12,.85);display:grid;place-items:center;text-align:center;gap:12px;padding:20px;cursor:pointer'; document.body.append(o); }
  const url = joinUrl();
  o.innerHTML = `<div><div class="qr" style="width:min(70vh,80vw);margin:0 auto">${qrSvg(url)}</div><p class="url" style="margin-top:14px">Noch nicht dabei? Scannen und mitspielen:<br><b>${esc(url)}</b></p><p class="sub" style="margin-top:8px">Klicken zum Schließen</p></div>`;
}

// ---------- Timer ----------
function startTimer() {
  stopTimer();
  tm.total = game.secs; tm.done = false;
  // Startzeit vom Server; weicht die Uhr dieses Laptops stark ab, ab jetzt zählen.
  const qs = game.qStart || Date.now(), t0 = Math.abs(Date.now() - qs) < tm.total * 1000 ? qs : Date.now();
  const tick = () => {
    const el = Math.max(0, Date.now() - t0);
    const l = Math.max(0, Math.ceil(tm.total - el / 1000));
    if (l !== tm.left) { tm.left = l; drawTimer(); }
    if (l === 0 && !tm.done) { tm.done = true; stopTimer(); gong(); closeQuestion(); }
  };
  tm.left = -1; tick(); tm.h = setInterval(tick, 200);
}
function stopTimer() { clearInterval(tm.h); tm.h = 0; clearTimeout(allTimer); allTimer = 0; }
function drawTimer() {
  const el = $('tmr'); if (!el || !game) return;
  const left = game.phase === 'question' ? Math.max(0, tm.left) : 0, total = game.secs || 30;
  el.querySelector('.fg').style.strokeDashoffset = (276.46 * (1 - left / total)).toFixed(2);
  el.querySelector('.n').textContent = left;
  el.classList.toggle('end', left === 0);
}

// ---------- Spielablauf ----------
function clearAuto() { clearInterval(autoT); autoT = 0; }
function startAuto() {
  autoLeft = 5;
  autoT = setInterval(() => { autoLeft--; lobbyUpdate(); if (autoLeft <= 0) { clearAuto(); if (game && game.phase === 'lobby') start(); } }, 1000);
  lobbyUpdate();
}
async function start() {
  if (!players.length) { toast('Es hat sich noch niemand angemeldet.'); return; }
  clearAuto();
  await upd({ phase: 'round', ri: 0, rn: ROUNDS[0].n, nr: ROUNDS.length, players: players.length, startedAt: be.ts() });
}
function goQuestion(i) {
  const q = FLAT[i];
  return upd({ phase: 'question', q: i, ri: q.ri, cur: { t: q.t, a: q.a, no: q.no, nq: NQ, ri: q.ri, rn: ROUNDS[q.ri].n }, rev: null, qStart: be.ts() });
}
async function closeQuestion() {
  if (!game || game.phase !== 'question') return;
  stopTimer();
  await upd({ phase: 'closing' });
}
// Antworten auswerten: erst schließen (keine neuen Antworten mehr), kurz warten, dann zählen.
async function finalize() {
  if (busy) return; busy = true;
  try {
    await sleep(1800);
    if (!game || game.phase !== 'closing') return;
    const qi = game.q, q = FLAT[qi], counts = [0, 0, 0, 0], scores = {}, seen = new Set();
    for (const [u, s] of Object.entries(game.scores || {})) scores[u] = { p: s.p || 0, ms: s.ms || 0 };
    players.forEach(p => { if (!scores[p.uid]) scores[p.uid] = { p: 0, ms: 0 }; });
    const add = game.scoredQ !== qi;
    let fast = null;
    for (const a of answers) {
      if (a.q !== qi || seen.has(a.uid) || !(a.a >= 0 && a.a <= 3)) continue;
      seen.add(a.uid); counts[a.a]++;
      if (!scores[a.uid]) scores[a.uid] = { p: 0, ms: 0 };
      if (a.a === q.c) {
        const ms = Math.max(0, Math.min(game.secs * 1000 + 5000, (a.at || 0) - (game.qStart || 0)));
        if (!fast || ms < fast.ms) fast = { uid: a.uid, ms };
        if (add) { scores[a.uid].p += 1; scores[a.uid].ms += ms; }
      }
    }
    if (!add && game.rev) { busy = false; return upd({ phase: 'reveal' }); }
    const names = nameOf();
    const top = ranking(scores).slice(0, 10).map(r => ({ n: names[r.uid] || '–', p: r.p }));
    const rev = { c: q.c, f: q.f, counts, right: counts[q.c], total: seen.size, fast: fast ? { n: names[fast.uid] || '–', s: (fast.ms / 1000).toFixed(1).replace('.', ',') } : null };
    await upd({ phase: 'reveal', rev, scores, top, scoredQ: qi, players: players.length });
  } finally { busy = false; }
}
async function next() {
  // Pro angezeigtem Bildschirm zählt nur ein Weiter (verhindert Doppelklicks).
  if (!game || pressedKey === lastKey) return;
  pressedKey = lastKey;
  const ph = game.phase;
  if (ph === 'lobby') return start();
  if (ph === 'round') return goQuestion(FLAT.findIndex(q => q.ri === game.ri));
  if (ph === 'question') return closeQuestion();
  if (ph === 'reveal') return upd({ phase: 'board' });
  if (ph === 'board') {
    if (game.q < NQ - 1) return FLAT[game.q].last ? upd({ phase: 'round', ri: game.ri + 1, rn: ROUNDS[game.ri + 1].n, nr: ROUNDS.length }) : goQuestion(game.q + 1);
    const names = nameOf(), top = ranking(game.scores).slice(0, 3).map(r => ({ n: names[r.uid] || '–', p: r.p }));
    return upd({ phase: 'final', fin: 0, podium: top, players: players.length });
  }
  if (ph === 'final' && game.fin < 3) return upd({ fin: game.fin + 1 });
}
function csv() {
  const names = nameOf(), rows = [['Platz', 'Name', 'Punkte', 'Zeit für richtige Antworten (s)']];
  ranking(game.scores).forEach((r, i) => rows.push([i + 1, names[r.uid] || '', r.p, (r.ms / 1000).toFixed(1).replace('.', ',')]));
  const text = '﻿' + rows.map(r => r.map(v => { v = String(v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }).join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.download = 'Rangliste-Weihnachtsquiz.csv'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function full() { try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); } catch (e) {} }
function arm(b, fn) { if (b.dataset.armed) { fn(); return; } b.dataset.armed = '1'; const t = b.textContent; b.textContent = 'Wirklich? Nochmal klicken'; setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = t; } }, 4000); }

const act = {
  create, next, start, full, csv,
  fullrank: () => { showFull = true; render(); },
  podium: () => { showFull = false; render(); },
  qrsmall: () => { qrBig = !qrBig; showQr(); },
  autotoggle: () => game && upd({ auto: !game.auto }),
  newgame: b => arm(b, () => { localStorage.removeItem(LS); detach(); gid = null; renderSetup(); })
};
document.addEventListener('click', e => { audio(); const b = e.target.closest('[data-act]'); if (b && act[b.dataset.act] && !b.disabled) act[b.dataset.act](b); });
document.addEventListener('keydown', e => {
  if (e.target.closest('input,textarea,select')) return;
  const k = e.key; if ((k === 'Enter' || k === ' ') && e.target.closest('button')) return;
  audio();
  if (k === 'Escape' && qrBig) { qrBig = false; showQr(); return; }
  if (k === 'ArrowRight' || k === 'PageDown' || k === 'Enter') { e.preventDefault(); next(); }
  else if (k === 'f' || k === 'F') full();
});
document.addEventListener('fullscreenchange', () => { $('bFull').textContent = document.fullscreenElement ? 'Vollbild aus' : 'Vollbild'; });
boot();
