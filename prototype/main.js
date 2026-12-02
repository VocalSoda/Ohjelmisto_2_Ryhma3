// main.js - UI glue. Talks to game.js only via game.setThrottle(), game.state, onRowChange, onFinish.
// If the Flask server is unreachable it falls back to sample_level.json (offline demo).
import { createGame } from './game.js';

const $ = (s) => document.querySelector(s);
const setScreen = (name) => { document.body.dataset.screen = name; };

// API client
let offline = false;
async function api(path, body) {
  const res = await fetch('/api' + path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON error body */ }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}

const DEMO_AIRPORTS = [
  { icao: 'EFHK', name: 'Helsinki-Vantaa', completed: false, best_score: 0 },
  { icao: 'EGLL', name: 'London Heathrow', completed: false, best_score: 0 },
  { icao: 'KJFK', name: 'New York JFK', completed: false, best_score: 0 },
];

// State
const game = createGame($('#game'));
let selected = null;
let current = null;        // { gameId, icao }
let lastPing = 0;
let playerName = '';

// Menu
async function loadAirports() {
  let list;
  try { list = await api('/airports'); offline = false; }
  catch { list = DEMO_AIRPORTS; offline = true; }
  $('#menu-note').textContent = offline ? 'Server not reachable. Playing an offline demo.' : '';
  const box = $('#airport-list');
  box.replaceChildren();
  for (const a of list) {
    const b = document.createElement('button');
    b.className = 'airport-card';
    b.type = 'button';
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', 'false');
    b.dataset.icao = a.icao;
    b.innerHTML = `<span class="code"></span><span class="name"></span><span class="meta"></span>`;
    b.querySelector('.code').textContent = a.icao;
    b.querySelector('.name').textContent = a.name;
    b.querySelector('.meta').textContent = a.completed ? 'Completed ✓ ' : '';
    if (a.best_score) b.querySelector('.meta').textContent += `Best ${a.best_score}`;
    b.addEventListener('click', () => select(a.icao));
    box.append(b);
  }
  if (list[0]) select(list[0].icao);
}
function select(icao) {
  selected = icao;
  document.querySelectorAll('.airport-card').forEach((c) =>
    c.setAttribute('aria-selected', String(c.dataset.icao === icao)));
  $('#start-btn').disabled = false;
}

// Run lifecycle
async function startRun(icao) {
  setScreen('loading');
  $('#loading').textContent = 'Loading level…';
  try {
    let level;
    if (offline) level = await (await fetch('./sample_level.json')).json();
    else level = await api('/games', { icao, player_name: playerName });
    current = { gameId: level.game_id, icao };
    lastPing = 0;
    game.load({ ...level, icao });
    $('#hud-airport').textContent = icao;
    $('#hud-rows').textContent = game.state.rows - 1;
    game.start();
    setScreen('playing');
    requestAnimationFrame(hudLoop);
  } catch (err) {
    $('#loading').textContent = `Could not start: ${err.message}. Back to menu…`;
    setTimeout(() => setScreen('menu'), 2000);
  }
}

game.onRowChange = (row) => {
  // progress ping every 5 rows (not every row)
  if (!offline && row % 5 === 0 && row > lastPing) {
    lastPing = row;
    api(`/games/${current.gameId}/progress`, {
      row, hops: game.state.hops, battery: Math.round(game.state.battery),
    }).catch(() => {});
  }
};

game.onFinish = async (r) => {
  let res;
  const score = r.maxRow * 10 + r.batteryLeft * 5 + (r.status === 'won' ? 200 : 0);
  try {
    if (offline) res = { score, status: r.status, best_score: score };
    else res = await api(`/games/${current.gameId}/finish`, {
      row: r.row, hops: r.hops, seconds: r.seconds, battery_left: r.batteryLeft,
    });
  } catch { res = { score, status: r.status, best_score: score }; }
  $('#result-title').textContent =
    r.status === 'won' ? 'Departure plane reached!'
    : r.reason === 'crash' ? 'Collision on the apron'
    : 'Out of battery';
  $('#result-score').textContent = res.score;
  $('#result-best').textContent = res.best_score;
  $('#result-row').textContent = r.maxRow;
  $('#result-time').textContent = `${r.seconds.toFixed(1)}s`;
  setScreen('result');
  $('#retry-btn').focus();
};

// Speedometer (top-left, below the HUD bar). Built here so index.html / style.css stay untouched.
const speedo = document.createElement('div');
speedo.id = 'speedo';
speedo.innerHTML = `<div class="sp-num"><span id="sp-val">0</span><small>km/h</small></div>
  <div class="sp-bar"><i id="sp-fill"></i><b id="sp-mark"></b></div>
  <div id="sp-tag"></div>`;
document.body.append(speedo);
const spStyle = document.createElement('style');
spStyle.textContent = `
#speedo { display: none; position: fixed; top: 74px; left: 12px; width: 210px; padding: 10px 14px 12px;
  background: rgba(27,35,48,.88); border-radius: 10px; border-bottom: 4px solid var(taxi, #f2c230); pointer-events: none; }
body[data-screen="playing"] #speedo { display: block; }
#speedo .sp-num { font: 700 2.6rem/1 "Barlow Condensed", "Arial Narrow", sans-serif; }
#speedo small { font: 500 .95rem "Barlow", system-ui, sans-serif; color: #9fb0c5; margin-left: 6px; }
#speedo .sp-bar { position: relative; height: 12px; margin: 8px 0 6px; background: var(asphalt-2, #2a3445); border-radius: 6px; overflow: hidden; }
#speedo .sp-bar i { position: absolute; inset: 0 auto 0 0; width: 0; background: #7ccf7a; transition: background-color .2s; }
#speedo .sp-bar b { position: absolute; top: 0; bottom: 0; width: 3px; background: #fff; }
#speedo #sp-tag { font-size: .9rem; color: #c9d2de; min-height: 1.2em; }
#speedo.hot .sp-bar i { background: #f2c230; }
#speedo.fly .sp-bar i { background: #3ec6ff; }
#speedo.fly #sp-tag { color: #3ec6ff; font-weight: 700; }`;
document.head.append(spStyle);

// HUD (reads game.state every frame)
function hudLoop() {
  if (document.body.dataset.screen !== 'playing') return;
  const s = game.state;
  $('#hud-row').textContent = s.row;
  const fill = $('#hud-battery');
  fill.style.width = `${s.battery}%`;
  fill.classList.toggle('low', s.battery < 25);
  const kmh = s.speed, to = s.takeoffSpeed;
  $('#sp-val').textContent = kmh;
  $('#sp-fill').style.width = `${Math.min(100, (kmh / s.maxSpeed) * 100)}%`;
  $('#sp-mark').style.left = `calc(${(to / s.maxSpeed) * 100}% - 3px)`;
  speedo.classList.toggle('hot', !s.airborne && kmh >= to * 0.9);
  speedo.classList.toggle('fly', s.airborne);
  $('#sp-tag').textContent = s.airborne ? 'Airborne! Traffic can’t hit you'
    : kmh >= to * 0.9 ? 'Lift-off speed…' : kmh === 0 ? 'Hold ↑ / W / Space to roll' : `Reach ${to} km/h to lift off`;
  requestAnimationFrame(hudLoop);
}

// Input: hold PgUp / W / Space (or press and hold the screen) to roll forward, release to brake.
const THROTTLE_KEYS = new Set(['ArrowUp', 'w', 'W', ' ']);
addEventListener('keydown', (e) => {
  if (document.body.dataset.screen !== 'playing' || !THROTTLE_KEYS.has(e.key)) return;
  e.preventDefault();                  // stop arrows / space from scrolling the page
  game.setThrottle(true);
});
addEventListener('keyup', (e) => { if (THROTTLE_KEYS.has(e.key)) game.setThrottle(false); });
addEventListener('blur', () => game.setThrottle(false));
const stage = $('#game');
stage.addEventListener('pointerdown', () => game.setThrottle(true));
['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => stage.addEventListener(t, () => game.setThrottle(false)));

// Best effort: tell the server where we got to if the tab closes mid-run
addEventListener('pagehide', () => {
  if (offline || !current || game.state.status !== 'playing') return;
  const blob = new Blob([JSON.stringify({
    row: game.state.maxRow, hops: game.state.hops, battery: Math.round(game.state.battery),
  })], { type: 'application/json' });
  navigator.sendBeacon(`/api/games/${current.gameId}/progress`, blob);
});

// Buttons
$('#player-name').addEventListener('input', (e) => { playerName = e.target.value.trim(); });
$('#start-btn').addEventListener('click', () => selected && startRun(selected));
$('#retry-btn').addEventListener('click', () => startRun(current.icao));
$('#menu-btn').addEventListener('click', () => { setScreen('menu'); loadAirports(); });

loadAirports();
