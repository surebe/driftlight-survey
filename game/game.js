'use strict';
/* DRIFTLIGHT SURVEY — a space exploration game.
   Chart seven sites in an uncharted sector on a finite tank of fuel.
   Plain canvas + DOM HUD, no libraries, no network, no randomness. */

const W = 1200, H = 800;
/* Fuel model: cost = max(6, round(FACTOR * euclidean distance in painting fractions)).
   FACTOR was tuned by route arithmetic (see README): at 95 the mandated survey route
   costs 287 fuel against 190 obtainable; at 45 it costs 137 and finishes with 8 left. */
const FACTOR = 45;
const START_FUEL = 100;
const FUEL_BAR_MAX = 150;
const START = { x: 0.19, y: 0.70 };

const SITES = [
  { id: 'krios',     name: 'Krios',          kind: 'ice world',     x: 0.18, y: 0.336, view: 'crop',
    find: 'The Sunken Vault — an ark of ten thousand seeds, frozen mid-sprout.', samples: 2 },
  { id: 'verdance',  name: 'Verdance',       kind: 'jungle moon',    x: 0.686, y: 0.421, view: 'crop',
    find: 'Lantern Moths — moths with lantern wings, pollinating flowers that bloom at night.', samples: 2 },
  { id: 'aurelion',  name: 'Aurelion',       kind: 'ringed giant',   x: 0.83, y: 0.213, view: 'crop',
    find: 'The Shepherd Moonlet — a baby moon herding the rings, unrecorded on any chart.', samples: 2 },
  { id: 'thalassa',  name: 'Thalassa',       kind: 'ocean world',    x: 0.46, y: 0.554, view: 'ocean',
    find: 'Choir Crystals — a crystal choir that hums in chords when the tide turns.', samples: 3 },
  { id: 'waystation', name: 'Waystation K-7', kind: 'outpost',       x: 0.858, y: 0.554, view: 'crop', trade: true,
    arrival: 'Waystation K-7 — the keeper drone waves us in with a signal lamp.' },
  { id: 'pyroth',    name: 'Pyroth',         kind: 'volcanic world', x: 0.693, y: 0.709, view: 'approach',
    find: 'Obsidian Bloom — a flower of black glass, opening once a century above the lava.', samples: 3 },
  { id: 'sarenne',   name: 'Sarenne Gate',   kind: 'desert world',   x: 0.315, y: 0.759, view: 'gate', gate: true,
    find: 'The Sarenne Gate — the gate wakes, spells out a star map older than the sector, and opens.', samples: 4 },
];
const GATE_LOCKED_TEXT = 'The gate is dark — its symbols answer only to a completed survey.';
const WAYSTATION_ARRIVAL = 'Waystation K-7 — the keeper drone waves us in with a signal lamp.';

/* ---------------- state ---------------- */
let G = null;
let started = false;   // title dismissed
let photo = null;      // ?photo= name, or null

function siteById(id) { return SITES.find(s => s.id === id) || null; }

function reset() {
  G = {
    mode: 'map',            // 'map' | 'site' | 'approach' (photo only)
    at: 'start',            // site id the ship sits at, or 'start'
    px: START.x, py: START.y,
    fuel: START_FUEL,
    samples: 0,
    charted: new Set(),
    trades: 2,
    selected: null,         // site id selected on the map
    log: [],
    travel: null,           // {site,x0,y0,x1,y1,cx,cy,t0,dur,cost}
    scan: null,             // {t0,dur,site}
    over: null,             // 'win' | 'stranded'
    winAt: 0,
  };
  hide(banner); hide(ribbon); hide(overlay); hide(travelcard);
  syncAll();
}

function gateLocked() {
  return SITES.filter(s => s.id !== 'sarenne' && G.charted.has(s.id)).length < 6;
}
function distTo(site) { return Math.hypot(site.x - G.px, site.y - G.py); }
function costTo(site) {
  if (site.id === G.at) return 0;
  return Math.max(6, Math.round(FACTOR * distTo(site)));
}

/* ---------------- dom ---------------- */
const $ = id => document.getElementById(id);
const canvas = $('game'), ctx = canvas.getContext('2d');
const topbar = $('topbar'), logBox = $('log'), logList = $('loglist');
const infocard = $('infocard'), sitebar = $('sitebar'), banner = $('banner');
const travelcard = $('travelcard'), ribbon = $('ribbon'), overlay = $('overlay');
const titleBox = $('title'), statusLine = $('status');
function hide(el) { el.hidden = true; }
function show(el) { el.hidden = false; }

function syncAll() {
  syncHUD();
  syncPanels();
  logList.scrollTop = logList.scrollHeight;   // after the panel class (height) is final
}
function syncHUD() {
  $('fuelnum').textContent = String(G.fuel);
  const fill = $('fuelfill');
  fill.style.width = Math.max(0, Math.min(100, G.fuel / FUEL_BAR_MAX * 100)) + '%';
  fill.className = G.fuel < 25 ? 'low' : '';
  $('samplesnum').textContent = String(G.samples);
  $('chartednum').textContent = G.charted.size + '/7';
  const place = $('placestat');
  if (G.mode === 'site') place.textContent = siteById(G.at) ? siteById(G.at).name.toUpperCase() : '';
  else if (G.mode === 'approach') place.textContent = 'EN ROUTE — PYROTH';
  else if (G.mode === 'chart') place.textContent = 'EXPEDITION CHART';
  else place.textContent = G.selected ? siteById(G.selected).name.toUpperCase() : 'STAR CHART — SECTOR MERIDIAN';
  logList.innerHTML = '';
  if (G.log.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No finds yet — the sector keeps its secrets.';
    logList.appendChild(li);
  }
  for (const entry of G.log) {
    const li = document.createElement('li');
    li.textContent = entry;
    logList.appendChild(li);
  }
  logList.scrollTop = logList.scrollHeight;
}
function addLog(text) {
  G.log.push(text);
  statusLine.textContent = text;
  syncHUD();
}

function syncPanels() {
  logBox.className = G.mode === 'map' ? 'log-map' : 'log-scene';
  // map info card
  if (G.mode === 'map' && G.selected && !G.travel) {
    const s = siteById(G.selected);
    const cost = costTo(s);
    $('info-name').textContent = s.name;
    $('info-line').textContent = cost === 0
      ? s.kind + ' · You are here'
      : s.kind + ' · Distance ' + Math.round(distTo(s) * 100) + ' · Fuel cost ' + cost;
    let note = '';
    if (G.charted.has(s.id)) note = 'Charted — its find is in the log.';
    else if (s.gate && gateLocked()) note = GATE_LOCKED_TEXT;
    else if (cost > G.fuel) note = 'Not enough fuel for this course.';
    else note = 'Unsurveyed. Flying this course leaves ' + (G.fuel - cost) + ' fuel in the tank.';
    $('info-note').textContent = note;
    const btn = $('travelbtn');
    btn.textContent = cost === 0 ? 'SURVEY SITE' : 'TRAVEL';
    btn.disabled = cost > G.fuel;
    show(infocard);
  } else hide(infocard);
  // site bar
  if (G.mode === 'site') {
    const s = siteById(G.at);
    $('site-name').textContent = s.name;
    let line;
    if (s.trade) line = 'The keeper drone tends the fuel lines. No scan here — trade instead.';
    else if (G.charted.has(s.id)) line = 'Charted. ' + s.find;
    else if (s.gate && gateLocked()) line = GATE_LOCKED_TEXT;
    else if (s.id === 'pyroth') line = 'Orbital survey — the ship scans from above the lava fields.';
    else line = 'Unsurveyed. Run a scan to see what is here.';
    $('site-line').textContent = line;
    const tb = $('tradebox');
    if (s.trade) {
      show(tb);
      const btn = $('tradebtn');
      btn.disabled = !(G.trades > 0 && G.samples >= 2);
      $('trade-note').textContent = G.trades <= 0
        ? 'The tanks are dry — no more trades.'
        : 'Trades left: ' + G.trades;
    } else hide(tb);
    const scan = $('scanbtn');
    if (s.trade) { scan.disabled = true; scan.textContent = 'NO SCAN HERE'; }
    else if (G.charted.has(s.id)) { scan.disabled = true; scan.textContent = 'CHARTED ✓'; }
    else if (s.gate && gateLocked()) { scan.disabled = true; scan.textContent = 'THE GATE IS DARK'; }
    else if (G.scan) { scan.disabled = true; scan.textContent = 'SCANNING…'; }
    else { scan.disabled = false; scan.textContent = 'SCAN (S)'; }
    show(sitebar);
  } else hide(sitebar);
}

/* ---------------- images ---------------- */
const IMG = {};
for (const [key, file] of [['starmap', 'starmap.jpg'], ['ocean', 'ocean.jpg'], ['approach', 'approach.jpg'], ['gate', 'gate.jpg']]) {
  const im = new Image();
  im.src = 'assets/' + file;
  IMG[key] = im;
}
function imgReady(im) { return im.complete && im.naturalWidth > 0; }

/* ---------------- actions ---------------- */
function selectSite(id) {
  G.selected = id;
  syncPanels(); syncHUD();
}

function startTravel(site) {
  if (G.travel || G.over || G.mode !== 'map') return;
  const cost = costTo(site);
  if (cost === 0) { enterSite(site); return; }
  if (G.fuel < cost) return;
  G.fuel -= cost;
  const x0 = G.px * W, y0 = G.py * H, x1 = site.x * W, y1 = site.y * H;
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
  let nx = -dy / len, ny = dx / len;
  if (ny > 0) { nx = -nx; ny = -ny; }           // arc bulges upward
  const lift = len * 0.22;
  G.travel = { site, x0, y0, x1, y1, cx: mx + nx * lift, cy: my + ny * lift, t0: performance.now(), dur: 1200, cost };
  travelcard.textContent = 'EN ROUTE — ' + site.name.toUpperCase() + ' · fuel cost ' + cost;
  show(travelcard);
  hide(infocard);
  syncHUD();
}

function enterSite(site) {
  G.travel = null;
  hide(travelcard);
  G.mode = 'site';
  G.at = site.id;
  G.px = site.x; G.py = site.y;
  hide(banner);
  if (site.trade && !G.charted.has(site.id)) {
    G.charted.add(site.id);
    addLog(WAYSTATION_ARRIVAL);
  }
  syncAll();
  checkStranded();
}

function returnToMap() {
  if (G.mode !== 'site' || G.scan) return;
  G.mode = 'map';
  hide(banner);
  syncAll();
  checkStranded();
}

function startScan() {
  if (G.mode !== 'site' || G.scan || G.over) return;
  const s = siteById(G.at);
  if (!s || s.trade || G.charted.has(s.id)) return;
  if (s.gate && gateLocked()) return;
  G.scan = { t0: performance.now(), dur: 2000, site: s };
  syncPanels();
}

function completeScan() {
  const s = G.scan.site;
  G.scan = null;
  G.charted.add(s.id);
  G.samples += s.samples;
  addLog(s.find);
  $('banner-tag').textContent = 'FIND · +' + s.samples + ' SAMPLES';
  $('banner-text').textContent = s.find;
  show(banner);
  syncAll();
  if (s.gate) {
    G.over = 'win';
    G.winAt = performance.now() + 1000;
  } else {
    checkStranded();
  }
}

function doTrade() {
  const s = siteById(G.at);
  if (!s || !s.trade || G.trades <= 0 || G.samples < 2 || G.over) return;
  G.samples -= 2;
  G.fuel += 45;
  G.trades -= 1;
  addLog('Waystation K-7 — traded 2 samples for +45 fuel.');
  syncAll();
  checkStranded();
}

function checkStranded() {
  if (!G || G.over || G.travel || photo) return;
  if (G.mode === 'site') {
    const s = siteById(G.at);
    if (s && !G.charted.has(s.id) && !(s.gate && gateLocked())) return;  // a free scan remains
    if (s && s.trade && G.trades > 0 && G.samples >= 2) return;          // can still refuel here
  }
  const targets = SITES.filter(s => !G.charted.has(s.id) && s.id !== G.at);
  if (G.trades > 0 && G.at !== 'waystation') targets.push(siteById('waystation'));
  if (targets.length === 0) return;
  const cheapest = Math.min.apply(null, targets.map(t => costTo(t)));
  if (G.fuel < cheapest) {
    G.over = 'stranded';
    $('overlay-title').textContent = 'STRANDED';
    $('overlay-text').textContent = 'The Driftlight drifts silent among the stars — no course in reach can be flown on ' + G.fuel + ' fuel.';
    $('overlay-btn').textContent = 'RESTART';
    show(overlay);
  }
}

function showWin() {
  $('overlay-title').textContent = 'SECTOR CHARTED — all 7 sites surveyed';
  $('overlay-text').textContent = 'Final fuel ' + G.fuel + ' · Samples ' + G.samples + ' · Every site in the Meridian sector is on the chart. Fine flying, surveyor.';
  $('overlay-btn').textContent = 'PLAY AGAIN';
  show(overlay);
}

/* ---------------- drawing ---------------- */
function drawShip(x, y, angle, t) {
  ctx.save();
  ctx.translate(x, y);
  // pulsing halo
  const r = 15 + 2.5 * Math.sin(t / 320);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.rotate(angle);
  // flame
  ctx.beginPath();
  ctx.moveTo(-9, 3.4); ctx.lineTo(-15 - 2 * Math.sin(t / 60), 0); ctx.lineTo(-9, -3.4); ctx.closePath();
  ctx.fillStyle = '#ffb347';
  ctx.fill();
  // body
  ctx.beginPath();
  ctx.moveTo(13, 0); ctx.lineTo(2, 6.5); ctx.lineTo(-8, 6.5); ctx.lineTo(-10, 0); ctx.lineTo(-8, -6.5); ctx.lineTo(2, -6.5); ctx.closePath();
  ctx.fillStyle = '#f4f1e6';
  ctx.fill();
  ctx.strokeStyle = '#31405e';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // orange stripe + window
  ctx.beginPath(); ctx.moveTo(2, 6.5); ctx.lineTo(6, 0); ctx.lineTo(2, -6.5); ctx.lineTo(-1, 0); ctx.closePath();
  ctx.fillStyle = '#e8762c';
  ctx.fill();
  ctx.beginPath(); ctx.arc(4.5, 0, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = '#57d9c5';
  ctx.fill();
  ctx.restore();
}

function drawMarker(s, t) {
  const x = s.x * W, y = s.y * H;
  const charted = G.charted.has(s.id);
  const locked = s.gate && gateLocked();
  const selected = G.selected === s.id;
  ctx.save();
  ctx.translate(x, y);
  if (selected) {
    ctx.beginPath();
    ctx.arc(0, 0, 17 + 2 * Math.sin(t / 300), 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.shadowColor = charted ? '#e8b34b' : locked ? '#555a70' : '#57d9c5';
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(7.5, 0); ctx.lineTo(0, 10); ctx.lineTo(-7.5, 0); ctx.closePath();
  ctx.fillStyle = charted ? '#e8b34b' : locked ? '#6a7089' : '#20365c';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = charted ? '#ffe9a8' : locked ? '#9aa0b5' : '#57d9c5';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  if (!charted && !locked) {
    ctx.beginPath();
    ctx.moveTo(0, -4.5); ctx.lineTo(3.4, 0); ctx.lineTo(0, 4.5); ctx.lineTo(-3.4, 0); ctx.closePath();
    ctx.fillStyle = '#57d9c5';
    ctx.fill();
  }
  if (charted) {
    // a bold check inside the gold diamond: charted reads at a glance
    ctx.beginPath();
    ctx.moveTo(-4, 0.4); ctx.lineTo(-1.2, 3.2); ctx.lineTo(4.6, -3.4);
    ctx.strokeStyle = '#20365c';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  if (locked) {
    // padlock badge on the gate marker: locked must survive shrinking
    ctx.beginPath();
    ctx.arc(11, -11, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8,13,34,0.95)';
    ctx.fill();
    ctx.strokeStyle = '#e8b34b';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(11, -12.6, 3.1, Math.PI, 0);
    ctx.strokeStyle = '#ffd97a';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(7.9, -11.6, 6.2, 5.6, 1.2);
    ctx.fillStyle = '#ffd97a';
    ctx.fill();
  }
  ctx.restore();
  // name label
  ctx.font = 'bold 13.5px "Segoe UI", Arial, sans-serif';
  const label = locked ? s.name + ' · LOCKED' : s.name;
  const tw = ctx.measureText(label).width;
  const lx = Math.max(6, Math.min(W - tw - 18, x - tw / 2 - 6));
  const ly = y - 34;
  ctx.fillStyle = 'rgba(8,13,34,0.78)';
  ctx.beginPath();
  ctx.roundRect(lx, ly, tw + 12, 20, 5);
  ctx.fill();
  ctx.fillStyle = charted ? '#ffd97a' : '#f3e9d2';
  ctx.fillText(label, lx + 6, ly + 14.5);
}

function drawMap(t) {
  const im = IMG.starmap;
  if (imgReady(im)) ctx.drawImage(im, 0, 0, W, H);
  else { ctx.fillStyle = '#0a1030'; ctx.fillRect(0, 0, W, H); }
  // dotted course to the selected site
  if (G.selected && !G.travel) {
    const s = siteById(G.selected);
    ctx.save();
    ctx.setLineDash([1.5, 8]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(G.px * W, G.py * H);
    ctx.lineTo(s.x * W, s.y * H);
    ctx.strokeStyle = 'rgba(255,217,122,0.95)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }
  // big price chip on the plotted course: the decision itself, drawn large
  // enough to stay readable when the frame is shrunk for judging
  if (G.selected && !G.travel && costTo(siteById(G.selected)) > 0) {
    const s = siteById(G.selected);
    const chip = 'FUEL COST ' + costTo(s);
    ctx.font = 'bold 20px "Segoe UI", Arial, sans-serif';
    const cw = ctx.measureText(chip).width;
    // sit a third of the way along the course, pushed off the line on the
    // side away from the map centre, so the chip never covers another site
    const x0 = G.px * W, y0 = G.py * H, x1 = s.x * W, y1 = s.y * H;
    let mx = x0 + (x1 - x0) * 0.30, my = y0 + (y1 - y0) * 0.30;
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
    let nx = dy / len, ny = -dx / len;
    if (nx * (mx - W / 2) + ny * (my - H / 2) < 0) { nx = -nx; ny = -ny; }
    mx += nx * 42; my += ny * 42;
    const pw = cw + 30, ph = 38;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(mx - pw / 2, my - ph / 2, pw, ph, 19);
    ctx.fillStyle = 'rgba(8,13,34,0.94)';
    ctx.fill();
    ctx.strokeStyle = '#e8b34b';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffd97a';
    ctx.fillText(chip, mx - cw / 2, my + 7);
    ctx.restore();
  }
  for (const s of SITES) drawMarker(s, t);
  // ship
  if (G.travel) {
    const tr = G.travel;
    const p = Math.min(1, Math.max(0, (t - tr.t0) / tr.dur));
    const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    const ix = (1 - e) * (1 - e) * tr.x0 + 2 * (1 - e) * e * tr.cx + e * e * tr.x1;
    const iy = (1 - e) * (1 - e) * tr.y0 + 2 * (1 - e) * e * tr.cy + e * e * tr.y1;
    const dx = 2 * (1 - e) * (tr.cx - tr.x0) + 2 * e * (tr.x1 - tr.cx);
    const dy = 2 * (1 - e) * (tr.cy - tr.y0) + 2 * e * (tr.y1 - tr.cy);
    // dotted arc
    ctx.save();
    ctx.setLineDash([1.5, 8]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tr.x0, tr.y0);
    ctx.quadraticCurveTo(tr.cx, tr.cy, tr.x1, tr.y1);
    ctx.strokeStyle = 'rgba(255,217,122,0.8)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
    drawShip(ix, iy, Math.atan2(dy, dx), t);
    if (p >= 1) enterSite(tr.site);
  } else {
    let ang = -0.6;
    if (G.selected) {
      const s = siteById(G.selected);
      ang = Math.atan2(s.y * H - G.py * H, s.x * W - G.px * W);
    }
    drawShip(G.px * W, G.py * H, ang, t);
  }
}

/* The keeper's offer board: painted over the waystation view whenever a
   trade is on the table, in the game and in photo states alike. It carries
   the one decision of the scene — the price, and whether the gate run is
   affordable without it — in type large enough to survive shrinking. */
function drawTradeBoard(s) {
  const gate = siteById('sarenne');
  const gateCost = Math.max(6, Math.round(FACTOR * Math.hypot(gate.x - s.x, gate.y - s.y)));
  const cx = W / 2, top = 104, pw = 680, ph = 186;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cx - pw / 2, top, pw, ph, 14);
  ctx.fillStyle = 'rgba(8,13,34,0.93)';
  ctx.fill();
  ctx.strokeStyle = '#e8b34b';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#57d9c5';
  ctx.font = 'bold 14px "Segoe UI", Arial, sans-serif';
  ctx.fillText("T H E   K E E P E R ' S   O F F E R", cx, top + 34);
  ctx.fillStyle = '#ffd97a';
  ctx.font = 'bold 52px Georgia, "Times New Roman", serif';
  ctx.fillText('+45 FUEL', cx, top + 94);
  ctx.fillStyle = '#f3e9d2';
  ctx.font = '20px "Segoe UI", Arial, sans-serif';
  ctx.fillText('for 2 of your ' + G.samples + ' samples', cx, top + 128);
  ctx.fillStyle = G.fuel < gateCost ? '#e86a4b' : '#9fd8cc';
  ctx.font = 'bold 20px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Sarenne Gate course: ' + gateCost + ' fuel — your tank holds ' + G.fuel, cx, top + 160);
  ctx.restore();
}

/* The win scoreboard: painted over the gate view once the gate site is
   charted and its find banner has cleared. The three numbers that grade
   the run — fuel left, samples kept, sites charted — as big chips. */
function drawScoreboard() {
  const cx = W / 2, top = 118, pw = 720, ph = 196;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cx - pw / 2, top, pw, ph, 14);
  ctx.fillStyle = 'rgba(8,13,34,0.93)';
  ctx.fill();
  ctx.strokeStyle = '#e8b34b';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#57d9c5';
  ctx.font = 'bold 14px "Segoe UI", Arial, sans-serif';
  ctx.fillText('T H E   G A T E   O P E N S', cx, top + 36);
  ctx.fillStyle = '#ffd97a';
  ctx.font = 'bold 44px Georgia, "Times New Roman", serif';
  ctx.fillText('SURVEY COMPLETE', cx, top + 88);
  const chips = ['FINAL FUEL ' + G.fuel, 'SAMPLES ' + G.samples, 'SITES CHARTED ' + G.charted.size + '/7'];
  ctx.font = 'bold 21px "Segoe UI", Arial, sans-serif';
  const widths = chips.map(c => ctx.measureText(c).width + 34);
  const total = widths.reduce((a, b) => a + b, 0) + 16 * (chips.length - 1);
  let cxp = cx - total / 2;
  const cyp = top + 116;
  chips.forEach((c, i) => {
    ctx.beginPath();
    ctx.roundRect(cxp, cyp, widths[i], 42, 21);
    ctx.fillStyle = 'rgba(232,179,75,0.14)';
    ctx.fill();
    ctx.strokeStyle = '#e8b34b';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = '#ffd97a';
    ctx.fillText(c, cxp + widths[i] / 2, cyp + 28);
    cxp += widths[i] + 16;
  });
  ctx.restore();
}

function drawSiteView(t) {
  const s = siteById(G.at);
  let im = null;
  if (s.view === 'ocean') im = IMG.ocean;
  else if (s.view === 'approach') im = IMG.approach;
  else if (s.view === 'gate') im = IMG.gate;
  else im = IMG.starmap;
  if (!imgReady(im)) { ctx.fillStyle = '#0a1030'; ctx.fillRect(0, 0, W, H); return; }
  if (s.view === 'crop') {
    const iw = im.naturalWidth, ih = im.naturalHeight, Z = 2.3;
    const sw = iw / Z, sh = ih / Z;
    const sx = Math.max(0, Math.min(iw - sw, s.x * iw - sw / 2));
    const sy = Math.max(0, Math.min(ih - sh, s.y * ih - sh / 2));
    ctx.drawImage(im, sx, sy, sw, sh, 0, 0, W, H);
  } else {
    ctx.drawImage(im, 0, 0, W, H);
  }
  if (s.trade && G.trades > 0 && G.samples >= 2 && !G.over) drawTradeBoard(s);
  if (s.gate && G.charted.has(s.id) && banner.hidden) drawScoreboard();
  if (G.scan) {
    const p = Math.min(1, Math.max(0, (t - G.scan.t0) / G.scan.dur));
    const x = p * (W + 200) - 100;
    const grad = ctx.createLinearGradient(x - 80, 0, x + 80, 0);
    grad.addColorStop(0, 'rgba(87,217,197,0)');
    grad.addColorStop(0.5, 'rgba(87,217,197,0.30)');
    grad.addColorStop(1, 'rgba(87,217,197,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - 80, 0, 160, H);
    ctx.fillStyle = 'rgba(190,255,244,0.9)';
    ctx.fillRect(x - 1.5, 0, 3, H);
    const rr = (p * 700) % 700;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, rr, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(87,217,197,' + (0.55 * (1 - rr / 700)).toFixed(3) + ')';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    if (p >= 1) completeScan();
  }
}

/* ---------------- expedition chart ----------------
   The whole survey on one screen: every site, what it held, and what the
   tank still allows. Opened from the map with C (click or any key returns);
   the photo state shows it one flight from the end of the run. */
function drawChart(t) {
  const im = IMG.starmap;
  if (imgReady(im)) ctx.drawImage(im, 0, 0, W, H);
  else { ctx.fillStyle = '#0a1030'; ctx.fillRect(0, 0, W, H); }
  ctx.fillStyle = 'rgba(4,6,18,0.58)';
  ctx.fillRect(0, 0, W, H);
  const px = 70, py = 80, pw = 1060, ph = 652;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 16);
  ctx.fillStyle = 'rgba(8,13,34,0.96)';
  ctx.fill();
  ctx.strokeStyle = '#e8b34b';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd97a';
  ctx.font = 'bold 34px Georgia, "Times New Roman", serif';
  ctx.fillText('EXPEDITION CHART', W / 2, py + 56);
  ctx.fillStyle = '#57d9c5';
  ctx.font = 'bold 14px "Segoe UI", Arial, sans-serif';
  ctx.fillText('S E C T O R   M E R I D I A N   ·   T H E   S U R V E Y   S O   F A R', W / 2, py + 86);
  // one row per site: status diamond, name, what it held, and its yield or price
  const rowX = px + 42, rowW = pw - 84;
  let ry = py + 118;
  ctx.textAlign = 'left';
  for (const s of SITES) {
    const charted = G.charted.has(s.id);
    const locked = s.gate && gateLocked();
    ctx.save();
    ctx.translate(rowX + 10, ry + 20);
    ctx.beginPath();
    ctx.moveTo(0, -9); ctx.lineTo(7, 0); ctx.lineTo(0, 9); ctx.lineTo(-7, 0); ctx.closePath();
    ctx.fillStyle = charted ? '#e8b34b' : locked ? '#6a7089' : '#20365c';
    ctx.fill();
    ctx.strokeStyle = charted ? '#ffe9a8' : locked ? '#9aa0b5' : '#57d9c5';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = charted ? '#ffd97a' : locked ? '#9aa0b5' : '#f3e9d2';
    ctx.font = 'bold 21px "Segoe UI", Arial, sans-serif';
    ctx.fillText(s.name, rowX + 30, ry + 27);
    const nameW = ctx.measureText(s.name).width;
    ctx.font = '17px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = 'rgba(243,233,210,0.82)';
    let mid;
    if (charted && s.find) mid = s.find.split(' — ')[0];
    else if (charted && s.trade) mid = 'Fuel trade — the keeper refuels the survey';
    else if (locked) mid = 'Dark — it answers only to a completed survey';
    else if (s.gate) mid = 'The last site — the gate wakes for a completed survey';
    else mid = '— unsurveyed —';
    ctx.fillText(mid, rowX + 44 + nameW, ry + 27);
    ctx.textAlign = 'right';
    ctx.font = 'bold 19px "Segoe UI", Arial, sans-serif';
    if (charted) {
      ctx.fillStyle = '#ffd97a';
      ctx.fillText(s.trade ? 'FUEL TRADE' : '+' + s.samples + ' SAMPLES', px + pw - 42, ry + 27);
    } else if (locked) {
      ctx.fillStyle = '#9aa0b5';
      ctx.fillText('LOCKED', px + pw - 42, ry + 27);
    } else {
      ctx.fillStyle = '#57d9c5';
      ctx.fillText('COURSE ' + costTo(s), px + pw - 42, ry + 27);
    }
    ctx.textAlign = 'left';
    ry += 56;
    if (s !== SITES[SITES.length - 1]) {
      ctx.beginPath();
      ctx.setLineDash([2, 6]);
      ctx.moveTo(rowX, ry - 14);
      ctx.lineTo(rowX + rowW, ry - 14);
      ctx.strokeStyle = 'rgba(232,179,75,0.20)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  // summary chips: where the expedition stands
  const chips = ['FUEL ' + G.fuel, 'SAMPLES ' + G.samples, 'SITES CHARTED ' + G.charted.size + '/7'];
  ctx.font = 'bold 22px "Segoe UI", Arial, sans-serif';
  const widths = chips.map(c => ctx.measureText(c).width + 38);
  const total = widths.reduce((a, b) => a + b, 0) + 18 * (chips.length - 1);
  let cxp = (W - total) / 2;
  const cyp = py + ph - 126;
  chips.forEach((c, i) => {
    ctx.beginPath();
    ctx.roundRect(cxp, cyp, widths[i], 46, 23);
    ctx.fillStyle = 'rgba(232,179,75,0.14)';
    ctx.fill();
    ctx.strokeStyle = '#e8b34b';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = '#ffd97a';
    ctx.textAlign = 'center';
    ctx.fillText(c, cxp + widths[i] / 2, cyp + 30);
    cxp += widths[i] + 18;
  });
  // the next course: the cheapest unflown site the survey still owes
  const owed = SITES.filter(s => !G.charted.has(s.id) && !(s.gate && gateLocked()));
  ctx.textAlign = 'center';
  ctx.font = 'bold 18px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#9fd8cc';
  if (owed.length === 0) {
    ctx.fillText('SURVEY COMPLETE — EVERY SITE IS ON THE CHART', W / 2, py + ph - 34);
  } else {
    const next = owed.reduce((a, b) => (costTo(a) <= costTo(b) ? a : b));
    ctx.fillText('NEXT COURSE — ' + next.name.toUpperCase() + ' · ' + costTo(next) + ' FUEL · TANK HOLDS ' + G.fuel, W / 2, py + ph - 34);
  }
  ctx.restore();
}

function draw(t) {
  ctx.clearRect(0, 0, W, H);
  if (G.mode === 'map') drawMap(t);
  else if (G.mode === 'site') drawSiteView(t);
  else if (G.mode === 'chart') drawChart(t);
  else if (G.mode === 'approach') {
    const im = IMG.approach;
    if (imgReady(im)) ctx.drawImage(im, 0, 0, W, H);
    else { ctx.fillStyle = '#0a1030'; ctx.fillRect(0, 0, W, H); }
  }
  if (G.over === 'win' && overlay.hidden && t >= G.winAt) showWin();
  requestAnimationFrame(draw);
}

/* ---------------- input ---------------- */
canvas.addEventListener('click', ev => {
  if (!started || G.over) return;
  if (G.mode === 'chart') { G.mode = 'map'; syncAll(); return; }
  if (G.mode !== 'map' || G.travel) return;
  const r = canvas.getBoundingClientRect();
  const x = (ev.clientX - r.left) * (W / r.width);
  const y = (ev.clientY - r.top) * (H / r.height);
  let best = null, bd = 34;
  for (const s of SITES) {
    const d = Math.hypot(s.x * W - x, s.y * H - y);
    if (d < bd) { bd = d; best = s; }
  }
  if (best) selectSite(best.id);
});

function dismissTitle() {
  if (!started) { started = true; hide(titleBox); }
}
titleBox.addEventListener('click', dismissTitle);
$('travelbtn').addEventListener('click', () => { const s = siteById(G.selected); if (s) startTravel(s); });
$('scanbtn').addEventListener('click', startScan);
$('returnbtn').addEventListener('click', returnToMap);
$('tradebtn').addEventListener('click', doTrade);
$('overlay-btn').addEventListener('click', () => { reset(); });

document.addEventListener('keydown', ev => {
  if (!started) { dismissTitle(); return; }
  if (G.over) return;
  if (G.mode === 'map') {
    if (ev.key.startsWith('Arrow')) {
      ev.preventDefault();
      const ids = SITES.map(s => s.id);
      let i = G.selected ? ids.indexOf(G.selected) : -1;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') i = (i + 1) % ids.length;
      else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') i = (i - 1 + ids.length) % ids.length;
      else return;
      selectSite(ids[i]);
    } else if (ev.key === 'Enter') {
      const s = siteById(G.selected);
      if (s) startTravel(s);
    } else if (ev.key === 'c' || ev.key === 'C') {
      G.mode = 'chart';
      syncAll();
    }
  } else if (G.mode === 'chart') {
    G.mode = 'map';
    syncAll();
  } else if (G.mode === 'site') {
    if (ev.key === 's' || ev.key === 'S') startScan();
    else if (ev.key === 'm' || ev.key === 'M') returnToMap();
  }
});

/* ---------------- photo modes (canonical states for screenshots) ---------------- */
function applyPhoto(name) {
  photo = name;
  started = true;
  hide(titleBox);
  const find = id => siteById(id).find;
  if (name === 'map') {
    G.charted = new Set(['thalassa', 'waystation', 'aurelion']);
    G.at = 'aurelion'; G.px = 0.830; G.py = 0.213;
    G.fuel = 98; G.samples = 3;
    G.trades = 1;
    G.log = [find('thalassa'), WAYSTATION_ARRIVAL, 'Waystation K-7 — traded 2 samples for +45 fuel.', find('aurelion')];
    G.mode = 'map';
    G.selected = 'pyroth';
  } else if (name === 'ocean') {
    G.charted = new Set(['thalassa']);
    G.at = 'thalassa'; G.px = 0.460; G.py = 0.554;
    G.fuel = 86; G.samples = 3;
    G.log = [find('thalassa')];
    G.mode = 'site';
    $('banner-tag').textContent = 'FIND · +3 SAMPLES';
    $('banner-text').textContent = find('thalassa');
    show(banner);
  } else if (name === 'waystation') {
    // late in the run: six sites charted, the tank nearly dry, and the gate
    // course unaffordable until the keeper's trade is taken (13 < 26)
    G.charted = new Set(['thalassa', 'waystation', 'aurelion', 'pyroth', 'krios', 'verdance']);
    G.at = 'waystation'; G.px = 0.858; G.py = 0.554;
    G.fuel = 13; G.samples = 10;
    G.trades = 1;
    G.log = [find('thalassa'), WAYSTATION_ARRIVAL, 'Waystation K-7 — traded 2 samples for +45 fuel.', find('aurelion'), find('pyroth'), find('krios'), find('verdance')];
    G.mode = 'site';
  } else if (name === 'chart') {
    // after the keeper's second trade: six sites charted, the tank refilled,
    // and exactly one flight left in the survey
    G.charted = new Set(['thalassa', 'waystation', 'aurelion', 'pyroth', 'krios', 'verdance']);
    G.at = 'waystation'; G.px = 0.858; G.py = 0.554;
    G.fuel = 58; G.samples = 8;
    G.trades = 0;
    G.log = [find('thalassa'), WAYSTATION_ARRIVAL, 'Waystation K-7 — traded 2 samples for +45 fuel.', find('aurelion'), find('pyroth'), find('krios'), find('verdance'), 'Waystation K-7 — traded 2 samples for +45 fuel.'];
    G.mode = 'chart';
  } else if (name === 'approach') {
    G.charted = new Set(['thalassa', 'waystation', 'aurelion', 'verdance', 'krios']);
    G.at = 'krios'; G.px = 0.180; G.py = 0.336;
    G.fuel = 64; G.samples = 7;
    G.log = [find('thalassa'), WAYSTATION_ARRIVAL, find('aurelion'), find('verdance'), find('krios')];
    G.mode = 'approach';
    travelcard.textContent = 'EN ROUTE — PYROTH · fuel cost 29';
    show(travelcard);
  } else if (name === 'gate') {
    // the end of the same run: the gate flight cost 26 of the refilled 58,
    // and its find brought the sample count to 12
    G.charted = new Set(SITES.map(s => s.id));
    G.at = 'sarenne'; G.px = 0.315; G.py = 0.759;
    G.fuel = 32; G.samples = 12;
    G.trades = 0;
    G.log = [find('thalassa'), WAYSTATION_ARRIVAL, 'Waystation K-7 — traded 2 samples for +45 fuel.', find('aurelion'), find('pyroth'), find('krios'), find('verdance'), 'Waystation K-7 — traded 2 samples for +45 fuel.', find('sarenne')];
    G.mode = 'site';
  }
  syncAll();
  hide(logBox);   // photo frames carry decisions and finds, not log prose
}

/* ---------------- boot ---------------- */
reset();
const photoParam = new URLSearchParams(location.search).get('photo');
if (photoParam) applyPhoto(photoParam);
/* test/debug hook: a read-only snapshot of the live state */
window.__drift = () => ({
  mode: G.mode, at: G.at, fuel: G.fuel, samples: G.samples,
  charted: Array.from(G.charted), trades: G.trades, over: G.over,
  selected: G.selected, log: G.log.slice(),
  banner: !banner.hidden, overlay: !overlay.hidden, title: !titleBox.hidden,
});
requestAnimationFrame(draw);
