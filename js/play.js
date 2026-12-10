// Handy-Ansicht für die Mitspieler: Name eingeben, Fragen beantworten, eigenen Platz sehen.
import { getBackend, esc, ranking } from './backend.js';

const L = 'ABCD';
const $ = id => document.getElementById(id);
const main = $('main');
const params = new URLSearchParams(location.search);

let be, gid = (params.get('g') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
let game = null, me = null, lastKey = '', off = null, cd = { h: 0, end: 0 };
let mine = {}; // Frage-Nummer -> gewählte Antwort
let lock = null;

const saveMine = () => { try { localStorage.setItem('kq-ans-' + gid, JSON.stringify(mine)); } catch (e) {} };
const loadMine = () => { try { mine = JSON.parse(localStorage.getItem('kq-ans-' + gid)) || {}; } catch (e) { mine = {}; } };

(() => { let sh = ''; for (let i = 0; i < 26; i++) { const z = (2 + Math.random() * 4).toFixed(1); sh += `<i style="left:${(Math.random() * 100).toFixed(1)}%;width:${z}px;height:${z}px;--dx:${Math.round(Math.random() * 60 - 30)}px;animation-duration:${(10 + Math.random() * 12).toFixed(1)}s;animation-delay:-${(Math.random() * 20).toFixed(1)}s"></i>`; } $('snow').innerHTML = sh; })();

function screen(html) { main.innerHTML = html; }
function msg(title, text, spin) { screen(`<div class="center">${spin ? '<div class="spin"></div>' : ''}<h2>${title}</h2>${text ? `<p class="sub">${text}</p>` : ''}</div>`); }
async function wake() { try { if ('wakeLock' in navigator && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch (e) {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && me) wake(); });

async function boot() {
  try { be = await getBackend(); }
  catch (e) { msg('Keine Verbindung', 'Bitte WLAN oder mobile Daten prüfen und die Seite neu laden.'); console.error(e); return; }
  if (be.mode === 'demo' || be.mode === 'emulator') { const d = document.createElement('div'); d.className = 'demo'; d.textContent = be.mode === 'demo' ? 'Demo-Modus' : 'Emulator'; document.body.append(d); }
  if (!gid) return askCode();
  start();
}

function askCode(err) {
  screen(`<div class="center"><h1>Mitspielen</h1><p class="sub">Gib den Spiel-Code vom Beamer ein.</p>
  <form class="card full" id="fc"><label for="code">Spiel-Code<input class="field" id="code" autocomplete="off" autocapitalize="characters" maxlength="12" required></label><p class="err">${err || ''}</p><button class="btn pri big full">Weiter</button></form></div>`);
  $('fc').addEventListener('submit', e => { e.preventDefault(); gid = $('code').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (gid) { history.replaceState(null, '', '?' + new URLSearchParams({ ...Object.fromEntries(params), g: gid })); start(); } });
}

async function start() {
  msg('Einen Moment …', '', true);
  let g;
  try { g = await be.getGame(gid); } catch (e) { console.error(e); if (e.code === 'invalid-argument') return askCode('Dieses Spiel gibt es nicht. Bitte Code prüfen.'); return msg('Keine Verbindung', 'Bitte Seite neu laden.'); }
  if (!g) return askCode('Dieses Spiel gibt es nicht. Bitte Code prüfen.');
  loadMine();
  try { me = await be.getPlayer(gid); } catch (e) { me = null; }
  if (me) return play();
  askName();
}

function askName(err) {
  const saved = localStorage.getItem('kq-name') || '';
  screen(`<div class="center"><h1>Willkommen!</h1><p class="sub">Mit welchem Namen möchtest du auf der Rangliste stehen?</p>
  <form class="card full" id="fn"><label for="nm">Dein Name<input class="field" id="nm" maxlength="30" autocomplete="name" placeholder="Vorname Nachname" value="${esc(saved)}" required></label><p class="err">${err || ''}</p><button class="btn pri big full" id="bj">Mitspielen</button></form>
  <p class="sub" style="font-size:14px">Dein Name ist für alle auf dem Beamer zu sehen.</p></div>`);
  $('fn').addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('nm').value.replace(/\s+/g, ' ').trim().slice(0, 30);
    if (name.length < 2) return askName('Bitte mindestens 2 Zeichen eingeben.');
    $('bj').disabled = true; $('bj').textContent = 'Einen Moment …';
    try { await be.join(gid, name); localStorage.setItem('kq-name', name); me = { name }; wake(); play(); }
    catch (e2) { console.error(e2); askName('Das hat nicht geklappt. Bitte nochmal versuchen.'); }
  });
}

function play() {
  $('me').textContent = me.name;
  wake();
  if (off) off();
  off = be.watchGame(gid, g => { game = g; onGame(); }, e => { console.error(e); msg('Verbindung unterbrochen', 'Bitte Seite neu laden.'); });
}

function myRank() {
  const list = ranking(game.scores), i = list.findIndex(r => r.uid === be.uid);
  return { place: i + 1, of: list.length, p: i >= 0 ? list[i].p : 0 };
}
function stat() { const r = myRank(); return `<div class="stat"><div><b>${r.p}</b><span>${r.p === 1 ? 'Punkt' : 'Punkte'}</span></div><div><b>${r.place ? r.place + '.' : '–'}</b><span>Platz von ${r.of}</span></div></div>`; }

function onGame() {
  if (!game) return msg('Spiel beendet', 'Die Spielleitung hat das Spiel geschlossen.');
  const key = [game.phase, game.q, game.ri, game.fin, !!game.rev].join('|');
  if (key === lastKey) return;
  const prev = lastKey; lastKey = key;
  clearInterval(cd.h);
  $('snow').hidden = !(game.phase === 'lobby' || game.phase === 'final');
  const ph = game.phase;
  if (ph === 'lobby') return msg(`Du bist dabei, ${esc(me.name)}!`, 'Gleich geht\'s los. Lass diese Seite einfach offen – die Fragen erscheinen hier automatisch.');
  if (ph === 'round') return screen(`<div class="center"><p class="sub">Runde ${game.ri + 1} von ${game.nr || 4}</p><h1>${esc(game.rn || '')}</h1><p class="sub">Gleich kommt die erste Frage. Schau auf den Beamer!</p></div>`);
  if (ph === 'question') return question(!prev.startsWith('question|' + game.q + '|'));
  if (ph === 'closing') return msg('Zeit ist um!', 'Die Antworten werden ausgewertet …', true);
  if (ph === 'reveal') return reveal();
  if (ph === 'board') return board();
  if (ph === 'final') return final();
}

function question(fresh) {
  const c = game.cur, q = game.q;
  if (!c) return;
  const done = mine[q] !== undefined ? mine[q] : null;
  screen(`<div class="meta"><span>${esc(c.rn)} · <b>Frage ${c.no} von ${c.nq || 20}</b></span><span class="cd" id="cd"></span></div>
  <h2 class="qt">${esc(c.t)}</h2>
  <div class="choices" id="ch">${c.a.map((a, i) => `<button class="choice a${i}${done === i ? ' sel' : ''}" data-i="${i}"${done !== null ? ' disabled' : ''}><span class="l">${L[i]}</span><span>${esc(a)}</span></button>`).join('')}</div>
  <p class="sub" id="st" style="text-align:center;font-weight:800">${done !== null ? 'Antwort gespeichert. Warte auf die Auflösung …' : 'Tippe auf deine Antwort. Du hast nur einen Versuch!'}</p>`);
  // Countdown: nach Serverzeit, falls die Handy-Uhr stark abweicht nach Empfangszeit.
  const secs = game.secs || 30, now = Date.now(), qs = game.qStart || now;
  cd.end = Math.abs(now - qs) < secs * 1000 ? qs + secs * 1000 : now + secs * 1000;
  const tick = () => { const el = $('cd'); if (!el) return; const l = Math.max(0, Math.ceil((cd.end - Date.now()) / 1000)); el.textContent = l + ' s'; el.classList.toggle('low', l <= 5); if (!l) clearInterval(cd.h); };
  tick(); cd.h = setInterval(tick, 250);
  $('ch').addEventListener('click', e => { const b = e.target.closest('.choice'); if (b && !b.disabled) pick(q, +b.dataset.i); });
  if (done === null && fresh) be.getMyAnswer(gid, q).then(a => { if (a && game.q === q && mine[q] === undefined) { mine[q] = a.a; saveMine(); lastKey = ''; onGame(); } }).catch(() => {});
}

async function pick(q, i) {
  if (mine[q] !== undefined) return;
  document.querySelectorAll('.choice').forEach(b => { b.disabled = true; b.classList.toggle('sel', +b.dataset.i === i); });
  $('st').textContent = 'Wird gesendet …';
  try {
    await be.answer(gid, q, i);
    mine[q] = i; saveMine();
    if (game.phase === 'question' && game.q === q) $('st').textContent = 'Antwort gespeichert. Warte auf die Auflösung …';
  } catch (e) {
    console.error(e);
    // Vielleicht ist die Antwort doch angekommen (nur die Bestätigung fehlte)?
    try { const got = await be.getMyAnswer(gid, q); if (got) { mine[q] = got.a; saveMine(); const st = $('st'); if (st && game.phase === 'question' && game.q === q) st.textContent = 'Antwort gespeichert. Warte auf die Auflösung …'; else { lastKey = ''; onGame(); } return; } } catch (e3) {}
    const late = game.phase !== 'question' || game.q !== q || String(e.code || e.message).includes('permission');
    if (late) { const st = $('st'); if (st) st.textContent = 'Zu spät – die Zeit war schon abgelaufen.'; }
    else { document.querySelectorAll('.choice').forEach(b => { b.disabled = false; b.classList.remove('sel'); }); $('st').textContent = 'Senden fehlgeschlagen. Bitte nochmal tippen.'; }
  }
}

function reveal() {
  const c = game.cur, r = game.rev, q = game.q;
  if (!c || !r) return msg('Auflösung …', '', true);
  const mineA = mine[q], ok = mineA === r.c;
  if (mineA === undefined && !reveal.checked[q]) { reveal.checked[q] = 1; be.getMyAnswer(gid, q).then(a => { if (a && mine[q] === undefined && game.q === q) { mine[q] = a.a; saveMine(); lastKey = ''; onGame(); } }).catch(() => {}); }
  const head = mineA === undefined ? '<div class="res no">Keine Antwort</div>' : ok ? '<div class="res ok">Richtig! +1</div>' : '<div class="res no">Leider falsch</div>';
  screen(`<div class="center">${head}
  <div class="sol a${r.c} full"><span class="l">${L[r.c]}</span><span>${esc(c.a[r.c])}</span></div>
  ${mineA !== undefined && !ok ? `<p class="sub">Du hattest ${L[mineA]}: ${esc(c.a[mineA])}</p>` : ''}
  <p class="sub" style="font-weight:800">${r.right || 0} von ${r.total || 0} richtig${r.fast ? ` · am schnellsten: ${esc(r.fast.n)} (${esc(r.fast.s)} s)` : ''}</p>
  <p class="fact">${esc(r.f || '')}</p>${stat()}</div>`);
}

reveal.checked = {};

function board() {
  const r = myRank(), top = game.top || [], c = game.cur || {};
  screen(`<h2 style="text-align:center">Top 10 nach Frage ${c.no || game.q + 1} von ${c.nq || 20}</h2>
  <div class="top10">${top.map((t, i) => `<div class="tr${i < 3 ? ' m' + (i + 1) : ''}"><span class="pc">${i + 1}.</span><span class="rn">${esc(t.n)}</span><span class="p">${t.p}</span></div>`).join('') || '<p class="sub">Noch keine Punkte.</p>'}</div>
  <p class="sub" style="text-align:center">Dein Platz</p>${stat()}`);
}

function final() {
  const r = myRank(), pod = game.podium || [], need = [3, 2, 1];
  const rows = [0, 1, 2].map(i => game.fin >= need[i] && pod[i] ? `<div><span><span class="m">${i + 1}.</span> ${esc(pod[i].n)}</span><span>${esc(pod[i].p)} P.</span></div>` : '').join('');
  screen(`<div class="center"><h1>${game.fin >= 3 ? 'Frohe Weihnachten!' : 'Siegerehrung'}</h1>
  <p class="sub">Dein Ergebnis</p><div class="big">${r.place ? r.place + '.' : '–'}</div><h2>Platz von ${r.of}</h2>${stat()}
  ${rows ? `<div class="pod">${rows}</div>` : '<p class="sub">Schau auf den Beamer – gleich wird das Podest aufgedeckt!</p>'}
  <p class="sub">Danke fürs Mitspielen!</p></div>`);
}

boot();
