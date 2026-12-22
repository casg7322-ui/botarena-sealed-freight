// app-screens-arena-replay-season.js — six screens, all driven by the real engine:
// renderArenaLiveDuel, renderReplayWithDeterminismProof, renderSeasonLeagueLeaderboard,
// renderVersionComparisonAB, renderRulesAndBotRoster, renderDeveloperPage.
'use strict';
const Q = new URLSearchParams(location.search);
const S = { screen: Q.get('screen') || 'arena', a: Q.get('a') || 'taktik', b: Q.get('b') || 'marge',
  seed: Q.get('seed') || '424242', step: Math.max(1, Math.min(60, +(Q.get('step') || 17))),
  x: Q.get('x') || 'taktik', y: Q.get('y') || 'taktik-v2',
  seasons: Math.max(1, Math.min(10, +(Q.get('seasons') || 5))),
  playing: false, timer: null, speed: 650, imported: null,
  custom: { marginPct: 55, minHeadroom: 4, maxSize: 4, endgameOrders: 5 } };
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const signed = n => (n > 0 ? '+' : '') + n;
let leagueCache = null, compareCache = null;
function getLeague() { // cached: 5 seasons x 90 duels recomputed only when inputs change
  const key = S.seed + '|' + S.seasons + '|' + REFERENCE_BOTS.length;
  if (!leagueCache || leagueCache.key !== key)
    leagueCache = { key, data: runSeasons(S.seed, S.seasons) };
  return leagueCache.data;
}
function getCompare() {
  const key = S.x + '|' + S.y + '|' + S.seed + '|' + REFERENCE_BOTS.length;
  if (!compareCache || compareCache.key !== key)
    compareCache = { key, data: compareVersionsAB(S.x, S.y, S.seed, 5, 4) };
  return compareCache.data;
}
function botOptions(sel) { return REFERENCE_BOTS.map(b =>
  '<option value="' + b.id + '"' + (b.id === sel ? ' selected' : '') + '>' + esc(b.name) + '</option>').join(''); }
function duelTotalsUpTo(log, step) { // running duel totals (both legs) after `step` of 60
  const rows = flattenDuelRows(log); let X = 0, Y = 0;
  rows.slice(0, step).forEach(r => {
    if (r.winnerBotId === log.bots.X) X += r.profit;
    if (r.winnerBotId === log.bots.Y) Y += r.profit; });
  return { X, Y };
}
function certStrip(log, note) { // seed + log hash in giant type: readable in a thumbnail
  return '<div class="cert"><span class="lab">SEED</span><span class="big">' + esc(log.seed) + '</span>' +
    '<span class="lab">LOG&nbsp;HASH</span><span class="big">#' + log.hash + '</span>' +
    '<span class="note">' + note + '</span></div>';
}
function rulesRibbon() { // the exact duel rules, explicit on the live screen
  return '<div class="rulesribbon"><b>Rules:</b> 30 orders/leg · size 1–5 · ceiling 8–28 pts · ' +
    '24 capacity per bot per leg · cost 3/unit · valid bid = integer <b>above cost</b>, ' +
    '<b>at/below ceiling</b>, enough capacity · <b>lowest valid bid wins</b> · equal bids → ' +
    '<b>Seat A</b> · no valid bid → nobody · winner earns bid − cost · same 30 orders twice, seats swapped.</div>';
}
function timelineHTML(log, step) { // 60-cell scrub timeline: click any order to jump there
  const rows = flattenDuelRows(log);
  return '<div class="tl-lab"><span>LEG 1 — ' + esc(botById(log.bots.X).name) +
    ' in Seat A (tie priority) · click a cell to scrub</span>' +
    '<span>LEG 2 — seats swapped, same 30 orders</span></div><div class="timeline">' +
    rows.map((r, i) => '<button data-step="' + (i + 1) + '" class="' +
      (i < step && !r.winnerBotId ? 'none' : '') + (i === step - 1 ? ' now' : '') +
      (r.leg === 2 ? ' leg2' : '') + '" style="' +
      (i < step && r.winnerBotId ? 'background:' + botById(r.winnerBotId).color : '') +
      '" title="Leg ' + r.leg + ' order ' + r.order + (r.winnerBotId ? ' — ' + esc(botById(r.winnerBotId).name) + ' +' + r.profit : '') + '"></button>').join('') + '</div>';
}
function validityChecksHTML(row, seat) { // per-bid rule checklist, recomputed from the row
  const info = seat === 'A' ? row.seatA : row.seatB;
  const capBefore = row.capacityAfter[seat] + (row.winnerSeat === seat ? row.size : 0);
  const checks = validateBid(info.bid, { size: row.size, ceiling: row.ceiling, cost: row.cost }, capBefore).checks;
  return '<div class="checks">' + checks.map(c =>
    '<span class="' + (c.ok ? 'ok' : 'no') + '">' + (c.ok ? '✓' : '✗') + '</span> ' + esc(c.label)).join(' · ') + '</div>';
}
function botPanel(log, row, seat, totals, showChecks) {
  const info = seat === 'A' ? row.seatA : row.seatB, bot = botById(info.botId);
  const won = row.winnerSeat === seat, cap = row.capacityAfter[seat];
  const duelTotal = info.botId === log.bots.X ? totals.X : totals.Y;
  return '<div class="botcard' + (won ? ' win' : '') + '" style="border-top-color:' + bot.color + '">' +
    '<div class="seat">SEAT ' + seat + (seat === 'A' ? ' · WINS TIES' : '') + '</div><h2>' + esc(bot.name) + '</h2>' +
    '<div class="tag">' + esc(bot.tagline) + '</div>' +
    '<div class="bidrow"><span class="bidnum" style="color:' + bot.color + '">' +
    (info.bid === null ? 'PASS' : info.bid) + '</span>' +
    '<span class="bidlab">sealed bid<br>' +
    (info.valid ? 'valid · profit if won: ' + (info.bid - row.cost) : esc(info.reason)) + '</span></div>' +
    '<div class="verdict">' + (won ? '★ WINS this order · +' + row.profit + ' pts'
      : row.winnerSeat ? 'loses this order' : 'no winner') + '</div>' +
    '<div class="capbar"><i style="width:' + (cap / 24 * 100) + '%;background:' + bot.color + '"></i></div>' +
    '<div class="capscore"><span>capacity left <b>' + cap + '</b>/24</span><span>duel score <b>' + duelTotal + '</b></span></div>' +
    (showChecks ? validityChecksHTML(row, seat) : '') + '</div>';
}
function orderCard(row, step) {
  return '<div class="ordercard"><div class="lab">LEG ' + row.leg + ' OF 2 · ORDER ' + step + ' OF 60</div>' +
    '<div class="onum">#' + row.order + '</div><div class="orderfacts">' +
    '<div><b>' + row.size + '</b><span>capacity<br>needed</span></div>' +
    '<div><b>' + row.ceiling + '</b><span>price<br>ceiling</span></div>' +
    '<div><b>' + row.cost + '</b><span>cost<br>3 × ' + row.size + '</span></div></div></div>';
}
function controlsHTML(extra) {
  return '<div class="controls"><label>Bot A <select id="selA">' + botOptions(S.a) + '</select></label>' +
    '<label>Bot B <select id="selB">' + botOptions(S.b) + '</select></label>' +
    '<label>Seed <input id="inSeed" value="' + esc(S.seed) + '"></label>' +
    '<button class="btn" id="btnRun">Run duel</button>' + (extra || '') + '</div>';
}
function bindDuelControls() {
  $('btnRun').onclick = () => { S.a = $('selA').value; S.b = $('selB').value;
    S.seed = $('inSeed').value.trim() || '1'; S.imported = null; render(); };
}
function stepControls() {
  return '<button class="btn alt" id="btnFirst">⏮</button>' +
    '<button class="btn alt" id="btnBack">◀ Step back</button>' +
    '<button class="btn" id="btnPlay">' + (S.playing ? '❚❚ Pause' : '▶ Play') + '</button>' +
    '<button class="btn alt" id="btnFwd">Step forward ▶</button>' +
    '<button class="btn alt" id="btnLast">⏭</button>' +
    '<label>Jump <input class="jump" id="inJump" type="number" min="1" max="60" value="' + S.step + '"></label>' +
    '<span class="small">arrow keys step</span>';
}
function sliderRow() {
  return '<div class="sliderow"><span class="small"><b>Scrub</b> 1</span>' +
    '<input type="range" id="rngStep" min="1" max="60" value="' + S.step + '">' +
    '<b class="mono">' + S.step + '/60</b></div>';
}
function bindStepControls() {
  const go = n => { S.step = Math.max(1, Math.min(60, n)); render(); };
  $('btnBack').onclick = () => go(S.step - 1);
  $('btnFwd').onclick = () => go(S.step + 1);
  $('btnFirst').onclick = () => go(1);
  $('btnLast').onclick = () => go(60);
  $('inJump').onchange = e => go(+e.target.value || 1);
  $('rngStep').oninput = e => go(+e.target.value);
  document.querySelectorAll('.timeline button').forEach(b => b.onclick = () => go(+b.dataset.step));
  $('btnPlay').onclick = () => { S.playing = !S.playing;
    if (S.playing) { if (S.step >= 60) S.step = 1;
      S.timer = setInterval(() => { if (S.step >= 60) { S.playing = false; clearInterval(S.timer); }
        else S.step++; render(); }, S.speed); }
    else clearInterval(S.timer);
    render(); };
}
function currentLog() { return S.imported || runDuel(botById(S.a), botById(S.b), S.seed); }
function momentumSVG(log, step) { // score-difference sparkline up to the current order
  const rows = flattenDuelRows(log); let diff = 0; const pts = [0];
  rows.forEach(r => { if (r.winnerBotId === log.bots.X) diff += r.profit;
    if (r.winnerBotId === log.bots.Y) diff -= r.profit; pts.push(diff); });
  const max = Math.max(10, ...pts.map(Math.abs));
  const xy = pts.map((d, i) => (i / 60 * 560).toFixed(1) + ',' + (34 - d / max * 30).toFixed(1)).join(' ');
  const cx = (step / 60 * 560).toFixed(1), cy = (34 - pts[step] / max * 30).toFixed(1);
  return '<svg width="560" height="68" viewBox="0 0 560 68" role="img" aria-label="score difference">' +
    '<line x1="0" y1="34" x2="560" y2="34" stroke="#b9ac8d" stroke-dasharray="4 3"/>' +
    '<line x1="280" y1="2" x2="280" y2="66" stroke="#d9cdb4"/>' +
    '<polyline points="' + xy + '" fill="none" stroke="#16283f" stroke-width="2.5"/>' +
    '<circle cx="' + cx + '" cy="' + cy + '" r="5" fill="#e4572e"/></svg>';
}
function renderArenaLiveDuel() {
  const log = currentLog(), rows = flattenDuelRows(log), row = rows[S.step - 1];
  const totals = duelTotalsUpTo(log, S.step);
  const recent = rows.slice(Math.max(0, S.step - 4), S.step).reverse();
  const sx = duelStatsForBot(log, log.bots.X), sy = duelStatsForBot(log, log.bots.Y);
  $('screen').innerHTML = certStrip(log, 'Same seed + same bots = this exact log, every time. Proof on the Replay tab.') +
    rulesRibbon() + controlsHTML(stepControls()) +
    '<div class="duelgrid">' + botPanel(log, row, 'A', totals) + orderCard(row, S.step) +
    botPanel(log, row, 'B', totals) + '</div>' +
    '<div class="why"><b>Why:</b> ' + esc(row.why) + '</div>' +
    timelineHTML(log, S.step) + sliderRow() +
    '<div class="grid2" style="grid-template-columns:1.35fr 1fr"><table class="compact">' +
    '<tr><th>Leg · order</th><th class="num">Size</th><th class="num">Ceiling</th><th class="num">Seat A bid</th>' +
    '<th class="num">Seat B bid</th><th>Winner</th><th class="num">Profit</th></tr>' +
    recent.map(r => '<tr' + (r === row ? ' class="hl"' : '') + '><td>L' + r.leg + ' · #' + r.order +
      '</td><td class="num">' + r.size + '</td><td class="num">' + r.ceiling +
      '</td><td class="num">' + (r.seatA.bid ?? 'pass') + '</td><td class="num">' + (r.seatB.bid ?? 'pass') +
      '</td><td>' + (r.winnerBotId ? esc(botById(r.winnerBotId).name) : '— nobody —') +
      '</td><td class="num">' + (r.profit || '—') + '</td></tr>').join('') + '</table>' +
    '<div class="panel"><h3>Momentum — score difference (' + esc(botById(log.bots.X).name) +
    ' − ' + esc(botById(log.bots.Y).name) + ')</h3>' + momentumSVG(log, S.step) +
    '<div class="small">Full duel: ' + esc(botById(log.bots.X).name) + ' won ' + sx.won +
    ' orders (' + sx.profitPerUnit.toFixed(2) + ' pts/capacity unit) · ' +
    esc(botById(log.bots.Y).name) + ' won ' + sy.won + ' (' + sy.profitPerUnit.toFixed(2) +
    '/unit). Final ' + log.totals.X + '–' + log.totals.Y + '.</div></div></div>';
  bindDuelControls(); bindStepControls();
}
function renderReplayWithDeterminismProof() {
  const log = currentLog(), rows = flattenDuelRows(log), row = rows[S.step - 1];
  const totals = duelTotalsUpTo(log, S.step);
  const proof = proveDeterminism(botById(log.bots.X), botById(log.bots.Y), log.seed);
  const winner = log.winnerBotId ? botById(log.winnerBotId).name + ' wins the duel' : 'the duel is a draw';
  $('screen').innerHTML = certStrip(log, 'Replay certificate — re-enter this seed with these bots and the hash must match.') +
    controlsHTML(stepControls() +
      '<button class="btn alt" id="btnExport">Export JSON</button>') +
    '<div class="duelgrid">' + botPanel(log, row, 'A', totals, true) + orderCard(row, S.step) +
    botPanel(log, row, 'B', totals, true) + '</div>' +
    '<div class="why"><b>Order #' + row.order + ' (leg ' + row.leg + ') — why:</b> ' + esc(row.why) +
    ' <span class="small">Final: ' + esc(botById(log.bots.X).name) + ' ' + log.totals.X + ' — ' +
    log.totals.Y + ' ' + esc(botById(log.bots.Y).name) + ' · ' + winner + ' · leg 1 ' +
    log.legs[0].scoreA + ':' + log.legs[0].scoreB + ', leg 2 (seats swapped) ' +
    log.legs[1].scoreA + ':' + log.legs[1].scoreB + '</span></div>' +
    timelineHTML(log, S.step) + sliderRow() +
    '<div class="proof">' +
    '<div class="cell"><b>DETERMINISM PROOF — run 1</b><br>seed ' + esc(proof.seed) +
    '<br><span class="hash">#' + proof.hashRun1 + '</span></div>' +
    '<div class="cell"><b>RUN 2 — recomputed from seed</b><br>seed ' + esc(proof.seed) +
    '<br><span class="hash">#' + proof.hashRun2 + '</span> <span class="pass">' +
    (proof.sameSeedSameHash ? '✓ IDENTICAL LOG' : '✗ MISMATCH') + '</span></div>' +
    '<div class="cell"><b>NEIGHBOUR SEED</b><br>seed ' + esc(proof.otherSeed) +
    '<br><span class="hash">#' + proof.hashOtherSeed + '</span> <span class="pass">' +
    (proof.differentSeedDiffers ? '✓ DIFFERENT DUEL' : '✗ SAME') + '</span></div>' +
    '<div class="cell"><b>STRUCTURE CHECKS</b><br><span class="pass">' +
    (proof.ordersSameBothLegs ? '✓' : '✗') + '</span> same 30 orders both legs · <span class="pass">' +
    (proof.seatsSwapped ? '✓' : '✗') + '</span> seats swapped<br><span class="pass">' +
    (proof.totalsAreLegSums ? '✓' : '✗') + '</span> totals = leg sums · no clock, no Math.random</div></div>';
  bindDuelControls(); bindStepControls();
  $('btnExport').onclick = () => downloadDuelLog(log);
}

function compareSummaryHTML(cmp) { // compact A/B verdict, reused on the season screen
  const X = botById(cmp.xId), Y = botById(cmp.yId);
  return '<div class="panel"><h3>Version A/B — ' + esc(X.name) + ' → ' + esc(Y.name) + '</h3>' +
    '<div style="display:flex;gap:12px;align-items:baseline;flex-wrap:wrap">' +
    '<span><b style="font-size:36px;color:' + X.color + '" class="mono">' + cmp.totalX.score + '</b> ' + esc(X.name) + '</span>' +
    '<span class="mono" style="font-size:22px">→</span>' +
    '<span><b style="font-size:36px;color:' + Y.color + '" class="mono">' + cmp.totalY.score + '</b> ' + esc(Y.name) + '</span></div>' +
    '<div style="margin-top:4px"><span class="chip">' + signed(cmp.diff) + ' pts (' +
    signed(+cmp.meanDiff.toFixed(1)) + '/duel)</span></div>' +
    '<div class="small" style="margin-top:5px">Same 5 opponents × same 4 seeds each = ' +
    cmp.duelsPerVersion + ' duels per version. ' + esc(X.name) + ' ' + cmp.totalX.w + 'W-' +
    cmp.totalX.d + 'D-' + cmp.totalX.l + 'L, ' + cmp.totalX.profitPerUnit.toFixed(2) + ' pts/unit → ' +
    esc(Y.name) + ' ' + cmp.totalY.w + 'W-' + cmp.totalY.d + 'D-' + cmp.totalY.l + 'L, ' +
    cmp.totalY.profitPerUnit.toFixed(2) + ' pts/unit. ' + cmp.allChanged.length +
    ' of ' + (cmp.duelsPerVersion * 60) + ' orders changed result. Full diff: Version A/B tab.</div></div>';
}
function renderSeasonLeagueLeaderboard() {
  const league = getLeague(), cmp = getCompare();
  $('screen').innerHTML =
    '<div class="controls"><label>League seed <input id="inSeed" value="' + esc(S.seed) + '"></label>' +
    '<label>Seasons <select id="selSeasons">' +
    [1, 3, 5, 10].map(n => '<option value="' + n + '"' + (n === S.seasons ? ' selected' : '') + '>' + n + '</option>').join('') +
    '</select></label><button class="btn" id="btnRun">Re-run league</button>' +
    '<button class="btn alt" id="btnAddSeason">+ Add a season</button>' +
    '<span class="small">' + REFERENCE_BOTS.length + ' bots · every pair in both seat orders = 90 duels/season · ' +
    league.seasonCount + ' seasons accumulated = <b>' + league.duelCount + ' duels</b> · ' +
    '3 pts/win, 1/draw · Elo K=24 carried across all duels. Standings persist as seasons are added.</span></div>' +
    '<div class="chips"><span class="small"><b>Season champions:</b></span>' +
    league.champions.map(c => '<span class="chip">S' + c.season + ' · ' + esc(c.name) + ' ' + c.pts + ' pts</span>').join('') + '</div>' +
    '<div class="grid-season"><table class="big"><tr><th>#</th><th>Bot</th><th class="num">P</th>' +
    '<th class="num">W-D-L</th><th class="num">Pts</th><th class="num">Elo</th><th class="num">Avg</th>' +
    '<th class="num">Order win %</th><th class="num">Pts/unit</th><th>Last 5</th></tr>' +
    league.rows.map((r, i) => '<tr' + (i === 0 ? ' class="hl"' : '') + '><td>' + (i + 1) +
      '</td><td><span class="dot" style="background:' + r.bot.color + '"></span><b style="font-size:16.5px">' +
      esc(r.bot.name) + '</b></td><td class="num">' + r.p + '</td><td class="num">' + r.w + '-' + r.d + '-' + r.l +
      '</td><td class="num" style="font-size:19px"><b>' + r.pts + '</b></td><td class="num">' + Math.round(r.elo) +
      '</td><td class="num">' + r.avgScore.toFixed(1) + '</td><td class="num">' + r.orderWinPct.toFixed(1) +
      '</td><td class="num">' + r.profitPerUnit.toFixed(2) + '</td><td class="form">' + r.last5 + '</td></tr>').join('') +
    '</table><div style="display:flex;flex-direction:column;gap:9px">' + compareSummaryHTML(cmp) +
    '<div class="panel"><h3>How to read it</h3><div class="small" style="font-size:14px;line-height:1.5">' +
    '<b>Capacity is the currency:</b> 24 units for 30 orders — selective bots (Density, Marge) ' +
    'earn more per unit; volume bots (Sprint) win the most orders but cheaply.<br>' +
    '<b>Rank is by league points;</b> Elo (sequential, K=24) is the secondary strength rating, ' +
    'so a bot can lead on Elo while trailing on points.<br>' +
    '<b>Deterministic:</b> same league seed + same seasons = this exact table, every duel hash repeats.<br>' +
    '<b>Seat order:</b> Seat A wins ties, so every pair plays both ways — and each duel swaps seats between legs.</div></div>' +
    '</div></div>' +
    '<div class="statgrid">' +
    '<div class="cell"><b>' + league.duelCount + '</b><span>duels accumulated (' +
    league.seasonCount + ' seasons × 90)</span></div>' +
    '<div class="cell"><b>' + (league.duelCount * 60).toLocaleString('en-US') + '</b><span>orders resolved, each replayable</span></div>' +
    '<div class="cell"><b>' + league.rows[0].bot.name + '</b><span>league leader, ' +
    league.rows[0].pts + ' pts</span></div>' +
    '<div class="cell"><b>seed ' + esc(league.baseSeed) + '</b><span>re-run reproduces this table exactly</span></div></div>' +
    '<div class="devstrip"><span>Developer:</span><code>bid(state) → integer bid | null</code>' +
    '<span>registerBot() joins this league · duel-log JSON export/import, hash-verified · custom-bot builder — Developer tab.</span></div>';
  $('btnRun').onclick = () => { S.seed = $('inSeed').value.trim() || '1';
    S.seasons = +$('selSeasons').value; render(); };
  $('btnAddSeason').onclick = () => { S.seed = $('inSeed').value.trim() || '1';
    S.seasons = Math.min(10, S.seasons + 1); render(); };
}
function renderVersionComparisonAB() {
  const cmp = getCompare(), X = botById(cmp.xId), Y = botById(cmp.yId);
  const changed = cmp.allChanged.slice(0, 12);
  $('screen').innerHTML =
    '<div class="controls"><label>Version X <select id="selX">' + botOptions(S.x) + '</select></label>' +
    '<label>Version Y <select id="selY">' + botOptions(S.y) + '</select></label>' +
    '<label>Seed <input id="inSeed" value="' + esc(S.seed) + '"></label>' +
    '<button class="btn" id="btnRun">Compare A/B</button>' +
    '<span class="small">Fair test: same 5 opponents, same 4 seeds per opponent, identical order ' +
    'sequences — ' + cmp.duelsPerVersion + ' duels per version, only the version changes.</span></div>' +
    '<div class="duelgrid" style="grid-template-columns:1fr 300px 1fr">' +
    '<div class="botcard" style="border-top-color:' + X.color + '"><div class="seat">VERSION X</div><h2>' +
    esc(X.name) + '</h2><div class="tag">' + esc(X.tagline) + '</div>' +
    '<div class="bidnum" style="color:' + X.color + '">' + cmp.totalX.score + '</div>' +
    '<div class="small">total pts · mean ' + cmp.totalX.mean.toFixed(1) + '/duel · ' +
    cmp.totalX.w + 'W-' + cmp.totalX.d + 'D-' + cmp.totalX.l + 'L</div></div>' +
    '<div class="ordercard"><div class="lab">DIFFERENCE (Y − X)</div><div class="onum">' +
    signed(cmp.diff) + '</div><div class="small" style="color:#cfd9e6">' +
    signed(+cmp.meanDiff.toFixed(1)) + ' pts/duel · ' + cmp.allChanged.length + ' orders changed<br>seed ' +
    esc(S.seed) + '</div></div>' +
    '<div class="botcard" style="border-top-color:' + Y.color + '"><div class="seat">VERSION Y</div><h2>' +
    esc(Y.name) + '</h2><div class="tag">' + esc(Y.tagline) + '</div>' +
    '<div class="bidnum" style="color:' + Y.color + '">' + cmp.totalY.score + '</div>' +
    '<div class="small">total pts · mean ' + cmp.totalY.mean.toFixed(1) + '/duel · ' +
    cmp.totalY.w + 'W-' + cmp.totalY.d + 'D-' + cmp.totalY.l + 'L</div></div></div>' +
    '<div class="statgrid">' +
    '<div class="cell"><b>' + cmp.totalX.winPct.toFixed(0) + '% → ' + cmp.totalY.winPct.toFixed(0) + '%</b><span>duel win rate X → Y</span></div>' +
    '<div class="cell"><b>' + cmp.totalX.orderWinPct.toFixed(1) + '% → ' + cmp.totalY.orderWinPct.toFixed(1) + '%</b><span>orders won X → Y</span></div>' +
    '<div class="cell"><b>' + cmp.totalX.profitPerUnit.toFixed(2) + ' → ' + cmp.totalY.profitPerUnit.toFixed(2) + '</b><span>pts per capacity unit</span></div>' +
    '<div class="cell"><b>' + cmp.allChanged.length + ' / ' + (cmp.duelsPerVersion * 60) + '</b><span>orders changed result</span></div></div>' +
    '<div class="grid2"><table class="compact"><tr><th>Opponent (4 shared seeds)</th><th class="num">X pts</th>' +
    '<th class="num">Y pts</th><th class="num">Diff</th><th class="num">X wins</th><th class="num">Y wins</th>' +
    '<th class="num">Changed</th></tr>' +
    cmp.matches.map(m => '<tr><td><span class="dot" style="background:' + m.opp.color + '"></span><b>' +
      esc(m.opp.name) + '</b></td><td class="num">' + m.xScore + '</td><td class="num">' + m.yScore +
      '</td><td class="num"><b>' + signed(m.yScore - m.xScore) + '</b></td><td class="num">' + m.xWins +
      '/4</td><td class="num">' + m.yWins + '/4</td><td class="num">' + m.changed.length + '</td></tr>').join('') +
    '</table><div class="changed"><table class="compact"><tr><th>Orders where the result changed (first 12)</th>' +
    '<th class="num">X</th><th class="num">Y</th></tr>' +
    changed.map(c => '<tr><td>vs ' + esc(c.oppName) + ' · L' + c.leg + ' #' + c.order +
      ' (size ' + c.size + ', ceiling ' + c.ceiling + ')</td><td class="num">' + c.catX +
      (c.profitX ? ' +' + c.profitX : '') + '</td><td class="num">' + c.catY +
      (c.profitY ? ' +' + c.profitY : '') + '</td></tr>').join('') + '</table></div></div>';
  $('btnRun').onclick = () => { S.x = $('selX').value; S.y = $('selY').value;
    S.seed = $('inSeed').value.trim() || '1'; render(); };
}
function renderRulesAndBotRoster() {
  const league = getLeague();
  const standing = {}; league.rows.forEach((r, i) => { standing[r.bot.id] = { rank: i + 1, pts: r.pts, elo: Math.round(r.elo) }; });
  $('screen').innerHTML =
    '<div class="grid-rules"><div class="panel"><h3>The duel rules — exactly as implemented</h3>' +
    '<ol class="ruleslist">' + DUEL_RULES_TEXT.map(t => '<li>' + esc(t) + '</li>').join('') + '</ol>' +
    '<div class="why" style="margin-top:10px;font-size:16px"><b>Worked example:</b> order size 2, ceiling 20, ' +
    'cost 6. Bids 11 vs 17 → both valid (integer, &gt;6, ≤20, capacity free), lowest wins: ' +
    '11 takes it, spends 2 capacity, earns 11 − 6 = <b>+5 pts</b>. Equal bids at 11 → Seat A. ' +
    'Ceiling 6 (= cost) → no valid bid exists → nobody.</div>' +
    '<div class="small" style="margin-top:8px">Determinism: orders and bot randomness come only from the ' +
    'seed (mulberry32). Same seed + same bots = identical log and <span class="mono">#hash</span>, ' +
    'proven live on the Replay tab. No network, no clock, no Math.random.</div></div>' +
    '<div><h3 class="sec">Bot roster — ' + REFERENCE_BOTS.length + ' deterministic strategies ' +
    '<span class="small">(rank/pts/Elo from the ' + league.seasonCount + '-season, ' + league.duelCount + '-duel league)</span></h3>' +
    '<div class="roster">' + REFERENCE_BOTS.map(b => { const st = standing[b.id];
      return '<div class="bot" style="border-left-color:' + b.color + '"><b>' + esc(b.name) + '</b> ' +
        '<span class="stat">' + (st ? '#' + st.rank + ' · ' + st.pts + ' pts · Elo ' + st.elo : 'not in league yet') + '</span>' +
        '<span>' + esc(b.tagline) + '</span></div>'; }).join('') + '</div></div></div>' +
    '<div class="devstrip"><span>Developer:</span><code>bid(state) → integer bid | null</code>' +
    '<span>state = order, own capacity/score, revealed history, seeded rng — never the rival bid. ' +
    'registerBot() or the parameter builder adds yours to every screen.</span></div>';
}
function renderDeveloperPage() {
  const log = currentLog(), league = getLeague();
  const p = S.custom;
  $('screen').innerHTML = '<div class="grid2"><div><h3 class="sec">Bot interface — a bot is one function</h3>' +
    '<pre>// state: only what the rules let a bot see\n' +
    'const myBot = {\n  id: \'my-bot\', name: \'My Bot\',\n  bid(state) {\n' +
    '    // state.order {index,size,ceiling,cost}\n    // state.capacityLeft (own), state.score\n' +
    '    // state.ordersLeftInLeg, state.leg, state.seat\n    // state.history (revealed), state.rng (seeded)\n' +
    '    if (state.order.size > state.capacityLeft) return null; // pass\n' +
    '    return state.order.cost + 2; // integer bid, or null\n  }\n};\n' +
    'registerBot(myBot); // joins Arena, Season, A/B, Rules</pre>' +
    '<div class="panel" style="margin-top:9px"><h3>Custom-bot builder (no eval)</h3>' +
    '<div class="controls"><label>Margin % <input id="cuMargin" type="number" min="5" max="95" value="' + p.marginPct + '"></label>' +
    '<label>Min headroom <input id="cuHead" type="number" min="1" max="14" value="' + p.minHeadroom + '"></label>' +
    '<label>Max size <input id="cuSize" type="number" min="1" max="5" value="' + p.maxSize + '"></label>' +
    '<label>Endgame ≤ <input id="cuEnd" type="number" min="0" max="15" value="' + p.endgameOrders + '"></label></div>' +
    '<div class="controls" style="margin-top:8px"><button class="btn" id="btnTestBot">Test vs field (10 duels)</button>' +
    '<button class="btn alt" id="btnAddBot">Add to roster + league</button><span id="botMsg" class="small"></span></div>' +
    '<div class="small">Valid bid: integer &gt; cost (3/unit), ≤ ceiling, enough capacity. Lowest valid wins; ' +
    'Seat A wins ties. Use <span class="mono">state.rng()</span>, never Math.random.</div></div></div>' +
    '<div><h3 class="sec">Duel log — JSON export / import</h3>' +
    '<p class="small">Current duel: ' + esc(botById(log.bots.X).name) + ' vs ' + esc(botById(log.bots.Y).name) +
    ' · seed <b class="mono">' + esc(log.seed) + '</b> · hash <b class="mono">#' + log.hash + '</b></p>' +
    '<textarea id="logText">' + esc(exportDuelLogJSON(log).slice(0, 3500)) + '\n… (full log via Download)</textarea>' +
    '<div class="controls" style="margin-top:8px"><button class="btn" id="btnDl">Download duel JSON</button>' +
    '<button class="btn alt" id="btnImport">Import + verify</button>' +
    '<button class="btn alt" id="btnDlLeague">Download standings JSON</button>' +
    '<span id="impMsg" class="small"></span></div>' +
    '<p class="small">Import re-hashes the contents (tampered logs are rejected, rule-breaking orders too) ' +
    'and replays the seed: a genuine log opens in Replay exactly as exported. ' +
    'Standings export: ' + league.seasonCount + ' seasons, ' + league.duelCount + ' duels, seed ' +
    esc(league.baseSeed) + '.</p>' +
    '<div class="panel"><h3>Deep links (reproducible states)</h3><div class="small mono">' +
    '?screen=arena&amp;seed=424242&amp;step=17<br>?screen=replay&amp;seed=424242&amp;step=37<br>' +
    '?screen=season&amp;seed=424242&amp;seasons=5 · ?screen=rules · ?screen=compare · ?screen=dev</div></div>' +
    '</div></div>';
  $('btnDl').onclick = () => downloadDuelLog(log);
  $('btnDlLeague').onclick = () => downloadTextFile(
    'botarena-standings-seed-' + league.baseSeed + '-' + league.seasonCount + 'seasons.json',
    exportSeasonStandingsJSON(league));
  $('btnImport').onclick = () => { try {
      const imported = importDuelLogJSON($('logText').value);
      const check = verifyImportedLogByReplay(imported);
      S.imported = imported; S.a = imported.bots.X; S.b = imported.bots.Y;
      S.seed = imported.seed; S.screen = 'replay'; S.step = 1;
      $('impMsg').textContent = 'Hash OK; replay-from-seed ' +
        (check.matches ? 'matches.' : 'differs (custom bot?).') + ' Opening Replay…';
      setTimeout(render, 600);
    } catch (e) { $('impMsg').textContent = 'Import rejected: ' + e.message; } };
  const readParams = () => { S.custom = { marginPct: +$('cuMargin').value || 55,
    minHeadroom: +$('cuHead').value || 4, maxSize: +$('cuSize').value || 4,
    endgameOrders: +$('cuEnd').value || 0 }; return S.custom; };
  $('btnTestBot').onclick = () => {
    const bot = makeParameterBot(Object.assign({ id: 'custom-test', name: 'Custom' }, readParams()));
    let w = 0, d = 0, l = 0, score = 0;
    for (const opp of REFERENCE_BOTS) {
      const t = runDuel(bot, opp, S.seed + '-custom-vs-' + opp.id);
      score += t.totals.X;
      if (!t.winnerBotId) d++; else if (t.winnerBotId === bot.id) w++; else l++;
    }
    $('botMsg').textContent = 'Custom vs ' + REFERENCE_BOTS.length + ' bots: ' + w + 'W-' + d +
      'D-' + l + 'L, avg ' + (score / REFERENCE_BOTS.length).toFixed(1) + ' pts/duel (seed ' + S.seed + ').';
  };
  $('btnAddBot').onclick = () => { try {
      const n = REFERENCE_BOTS.filter(b => b.id.startsWith('custom')).length + 1;
      registerBot(makeParameterBot(Object.assign(
        { id: 'custom-' + n, name: 'Custom ' + n }, readParams())));
      leagueCache = null; compareCache = null;
      $('botMsg').textContent = 'Added — it now appears in Arena, Season league, A/B and Rules.';
    } catch (e) { $('botMsg').textContent = e.message; } };
}
function render() {
  document.querySelectorAll('nav button').forEach(b =>
    b.classList.toggle('on', b.dataset.screen === S.screen));
  ({ arena: renderArenaLiveDuel, replay: renderReplayWithDeterminismProof,
     season: renderSeasonLeagueLeaderboard, compare: renderVersionComparisonAB,
     rules: renderRulesAndBotRoster, dev: renderDeveloperPage })[S.screen]();
}
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  S.screen = b.dataset.screen; S.playing = false; clearInterval(S.timer); render(); });
document.addEventListener('keydown', e => {
  if (S.screen !== 'arena' && S.screen !== 'replay') return;
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' ||
      e.target.tagName === 'SELECT')) return;
  if (e.key === 'ArrowRight') { S.step = Math.min(60, S.step + 1); render(); }
  if (e.key === 'ArrowLeft') { S.step = Math.max(1, S.step - 1); render(); }
});
render();
