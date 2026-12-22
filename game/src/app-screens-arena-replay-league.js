// app-screens-arena-replay-league.js — the five screens, all driven by runDuel() from the engine:
// renderArenaLiveDuel, renderReplayFromSeed, renderLeaderboardRoundRobin,
// renderVersionComparison, renderDeveloperPage (bot interface + JSON export/import).
'use strict';
const Q = new URLSearchParams(location.search);
const S = { screen: Q.get('screen') || 'arena', a: Q.get('a') || 'taktik', b: Q.get('b') || 'marge',
  seed: Q.get('seed') || '424242', step: Math.max(1, Math.min(60, +(Q.get('step') || 37))),
  x: Q.get('x') || 'taktik', y: Q.get('y') || 'taktik-v2', playing: false, timer: null, imported: null };
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function botOptions(sel) { return REFERENCE_BOTS.map(b =>
  '<option value="' + b.id + '"' + (b.id === sel ? ' selected' : '') + '>' + esc(b.name) + '</option>').join(''); }
function duelTotalsUpTo(log, step) { // running duel totals (both legs) after `step` of 60 orders
  const rows = flattenDuelRows(log); let X = 0, Y = 0;
  rows.slice(0, step).forEach(r => { if (r.winnerBotId === log.bots.X) X += r.profit; if (r.winnerBotId === log.bots.Y) Y += r.profit; });
  return { X, Y };
}
function certStrip(log, note) { // seed + log hash in giant type: readable even in a thumbnail
  return '<div class="cert"><span class="lab">SEED</span><span class="big">' + esc(log.seed) + '</span>' +
    '<span class="lab">LOG&nbsp;HASH</span><span class="big">#' + log.hash + '</span>' +
    '<span class="note">' + note + '</span></div>';
}
function timelineHTML(log, step) {
  const rows = flattenDuelRows(log);
  return '<div class="tl-lab"><span>LEG 1 — ' + esc(botById(log.bots.X).name) + ' in Seat A (tie priority)</span>' +
    '<span>LEG 2 — seats swapped, same 30 orders</span></div><div class="timeline">' +
    rows.map((r, i) => '<i class="' + (i >= step ? '' : r.winnerBotId ? '' : 'none') + (i === step - 1 ? ' now' : '') +
      (r.leg === 2 ? ' leg2' : '') + '" style="' + (i < step && r.winnerBotId ? 'background:' + botById(r.winnerBotId).color : '') +
      '" title="Leg ' + r.leg + ' order ' + r.order + '"></i>').join('') + '</div>';
}
function botPanel(log, row, seat, totals) {
  const info = seat === 'A' ? row.seatA : row.seatB, bot = botById(info.botId);
  const won = row.winnerSeat === seat, cap = row.capacityAfter[seat];
  const duelTotal = info.botId === log.bots.X ? totals.X : totals.Y;
  return '<div class="botcard' + (won ? ' win' : '') + '" style="border-top-color:' + bot.color + '">' +
    '<div class="seat">SEAT ' + seat + (seat === 'A' ? ' · WINS TIES' : '') + '</div><h2>' + esc(bot.name) + '</h2>' +
    '<div class="tag">' + esc(bot.tagline) + '</div>' +
    '<div class="bidrow"><span class="bidnum" style="color:' + bot.color + '">' + (info.bid === null ? 'PASS' : info.bid) + '</span>' +
    '<span class="bidlab">sealed bid<br>' + (info.valid ? 'valid · profit if won: ' + (info.bid - row.cost) : esc(info.reason)) + '</span></div>' +
    '<div class="verdict">' + (won ? '★ WINS this order · +' + row.profit + ' pts' : row.winnerSeat ? 'loses this order' : 'no winner') + '</div>' +
    '<div class="capbar"><i style="width:' + (cap / 24 * 100) + '%;background:' + bot.color + '"></i></div>' +
    '<div class="capscore"><span>capacity left <b>' + cap + '</b>/24</span><span>duel score <b>' + duelTotal + '</b></span></div></div>';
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
  $('btnRun').onclick = () => { S.a = $('selA').value; S.b = $('selB').value; S.seed = $('inSeed').value.trim() || '1'; S.imported = null; render(); };
}
function stepControls() {
  return '<button class="btn alt" id="btnBack">◀ Step back</button><button class="btn" id="btnPlay">' +
    (S.playing ? '❚❚ Pause' : '▶ Play') + '</button><button class="btn alt" id="btnFwd">Step forward ▶</button>' +
    '<input type="range" id="rngStep" min="1" max="60" value="' + S.step + '"><b class="mono">' + S.step + '/60</b>';
}
function bindStepControls() {
  const go = n => { S.step = Math.max(1, Math.min(60, n)); render(); };
  $('btnBack').onclick = () => go(S.step - 1); $('btnFwd').onclick = () => go(S.step + 1);
  $('rngStep').oninput = e => go(+e.target.value);
  $('btnPlay').onclick = () => { S.playing = !S.playing;
    if (S.playing) { if (S.step >= 60) S.step = 1; S.timer = setInterval(() => { if (S.step >= 60) { S.playing = false; clearInterval(S.timer); } else S.step++; render(); }, 650); }
    else clearInterval(S.timer); render(); };
}
function currentLog() { return S.imported || runDuel(botById(S.a), botById(S.b), S.seed); }
function renderArenaLiveDuel() {
  const log = currentLog(), rows = flattenDuelRows(log), row = rows[S.step - 1], totals = duelTotalsUpTo(log, S.step);
  const recent = rows.slice(Math.max(0, S.step - 5), S.step).reverse();
  $('screen').innerHTML = certStrip(log, 'Same seed + same bots = this exact log, every time. Replay it below or on the Replay tab.') +
    controlsHTML(stepControls()) +
    '<div class="duelgrid">' + botPanel(log, row, 'A', totals) + orderCard(row, S.step) + botPanel(log, row, 'B', totals) + '</div>' +
    '<div class="why"><b>Why:</b> ' + esc(row.why) + ' &nbsp;·&nbsp; Valid bid = integer above cost ' + row.cost +
    ', at or below ceiling ' + row.ceiling + ', with ' + row.size + ' capacity free. Lowest valid bid wins.</div>' +
    timelineHTML(log, S.step) +
    '<table><tr><th>Leg · order</th><th class="num">Size</th><th class="num">Ceiling</th><th class="num">Seat A bid</th><th class="num">Seat B bid</th><th>Winner</th><th class="num">Profit</th></tr>' +
    recent.map(r => '<tr' + (r === row ? ' class="hl"' : '') + '><td>L' + r.leg + ' · #' + r.order + '</td><td class="num">' + r.size +
      '</td><td class="num">' + r.ceiling + '</td><td class="num">' + (r.seatA.bid ?? 'pass') + '</td><td class="num">' + (r.seatB.bid ?? 'pass') +
      '</td><td>' + (r.winnerBotId ? esc(botById(r.winnerBotId).name) : '— nobody —') + '</td><td class="num">' + (r.profit || '—') + '</td></tr>').join('') + '</table>';
  bindDuelControls(); bindStepControls();
}
function renderReplayFromSeed() {
  const log = currentLog(), rows = flattenDuelRows(log), row = rows[S.step - 1], totals = duelTotalsUpTo(log, S.step);
  const final = log.totals, winner = log.winnerBotId ? botById(log.winnerBotId).name + ' wins the duel' : 'the duel is a draw';
  $('screen').innerHTML = certStrip(log, 'Replay certificate — re-enter this seed with these bots and the hash must match.') +
    controlsHTML(stepControls()) +
    '<div class="duelgrid">' + botPanel(log, row, 'A', totals) + orderCard(row, S.step) + botPanel(log, row, 'B', totals) + '</div>' +
    '<div class="why" style="font-size:22px"><b>Order #' + row.order + ' (leg ' + row.leg + ') — why:</b> ' + esc(row.why) +
    '<br><span class="small">Final: ' + esc(botById(log.bots.X).name) + ' ' + final.X + ' — ' + final.Y + ' ' +
    esc(botById(log.bots.Y).name) + ' · ' + winner + ' · leg 1 ' + log.legs[0].scoreA + ':' + log.legs[0].scoreB +
    ', leg 2 (seats swapped) ' + log.legs[1].scoreA + ':' + log.legs[1].scoreB + '</span></div>' +
    timelineHTML(log, S.step) +
    '<div class="rules"><div><b>Step</b> through all 60 orders (30 × 2 legs) with ◀ ▶ or the slider.</div>' +
    '<div><b>Determinism:</b> orders and bot randomness come only from the seed — no clock, no Math.random.</div>' +
    '<div><b>Seat priority:</b> Seat A wins equal bids, fixed; swapping seats for leg 2 balances it.</div>' +
    '<div><b>No valid bid</b> (e.g. ceiling at or below cost) — the order goes to nobody.</div></div>';
  bindDuelControls(); bindStepControls();
}
function runRoundRobinLeague(baseSeed) { // every pair, both seat orders; 3 pts a win, 1 a draw
  const table = {}; REFERENCE_BOTS.forEach(b => table[b.id] = { bot: b, p: 0, w: 0, d: 0, l: 0, pts: 0, score: 0 });
  const results = [];
  for (let i = 0; i < REFERENCE_BOTS.length; i++) for (let j = i + 1; j < REFERENCE_BOTS.length; j++) {
    const X = REFERENCE_BOTS[i], Y = REFERENCE_BOTS[j];
    for (const [first, second] of [[X, Y], [Y, X]]) { // both seat orders
      const log = runDuel(first, second, baseSeed + '-' + X.id + '-' + Y.id + '-' + first.id);
      results.push(log);
      const tF = table[first.id], tS = table[second.id]; tF.p++; tS.p++;
      tF.score += log.totals.X; tS.score += log.totals.Y;
      if (!log.winnerBotId) { tF.d++; tS.d++; tF.pts++; tS.pts++; }
      else if (log.winnerBotId === first.id) { tF.w++; tS.l++; tF.pts += 3; }
      else { tS.w++; tF.l++; tS.pts += 3; }
    }
  }
  const matrix = {}; // matrix[row][col] = league points row took from col (both seat orders)
  REFERENCE_BOTS.forEach(b => { matrix[b.id] = {}; REFERENCE_BOTS.forEach(c => matrix[b.id][c.id] = 0); });
  for (const log of results) {
    if (!log.winnerBotId) { matrix[log.bots.X][log.bots.Y]++; matrix[log.bots.Y][log.bots.X]++; }
    else matrix[log.winnerBotId][log.winnerBotId === log.bots.X ? log.bots.Y : log.bots.X] += 3;
  }
  return { rows: Object.values(table).sort((p, q) => q.pts - p.pts || q.score - p.score), duels: results.length, matrix };
}
function renderLeaderboardRoundRobin() {
  const league = runRoundRobinLeague(S.seed);
  $('screen').innerHTML =
    '<div class="controls"><label>League seed <input id="inSeed" value="' + esc(S.seed) + '"></label>' +
    '<button class="btn" id="btnRun">Re-run league</button><span class="small">Round-robin: ' + REFERENCE_BOTS.length +
    ' bots, every pair in both seat orders = ' + league.duels + ' duels, each 30 orders × 2 seat-swapped legs. ' +
    'League points: 3 per win, 1 per draw.</span></div>' +
    '<table class="big"><tr><th>#</th><th>Bot</th><th>Strategy</th><th class="num">Played</th><th class="num">W</th><th class="num">D</th>' +
    '<th class="num">L</th><th class="num">League pts</th><th class="num">Avg score / duel</th><th>Form (pts)</th></tr>' +
    league.rows.map((r, i) => '<tr' + (i === 0 ? ' class="hl"' : '') + '><td>' + (i + 1) + '</td><td><span class="dot" style="background:' +
      r.bot.color + '"></span><b style="font-size:20px">' + esc(r.bot.name) + '</b></td><td class="small">' + esc(r.bot.tagline) +
      '</td><td class="num">' + r.p + '</td><td class="num">' + r.w + '</td><td class="num">' + r.d + '</td><td class="num">' + r.l +
      '</td><td class="num" style="font-size:24px"><b>' + r.pts + '</b></td><td class="num" style="font-size:20px">' +
      (r.score / r.p).toFixed(1) + '</td><td><div class="capbar" style="width:170px"><i style="width:' +
      (r.pts / (r.p * 3) * 100) + '%;background:' + r.bot.color + '"></i></div></td></tr>').join('') + '</table>' +
    '<div class="rules"><div><b>Reading it:</b> Sprint wins volume cheaply; margin bots win fewer, richer orders.</div>' +
    '<div><b>Capacity is the real currency:</b> 24 units per leg for 30 orders — nobody can take everything.</div>' +
    '<div><b>Deterministic:</b> re-run with the same league seed and every duel hash repeats exactly.</div></div>' +
    '<div class="grid2" style="grid-template-columns:1.25fr 1fr"><div><h3 class="sec">Head-to-head league points (row vs column, both seat orders)</h3>' +
    '<table class="matrix"><tr><th></th>' + REFERENCE_BOTS.map(b => '<th>' + esc(b.name) + '</th>').join('') + '</tr>' +
    REFERENCE_BOTS.map(r => '<tr><th style="text-align:left"><span class="dot" style="background:' + r.color + '"></span>' + esc(r.name) + '</th>' +
      REFERENCE_BOTS.map(c => '<td>' + (r.id === c.id ? '·' : league.matrix[r.id][c.id]) + '</td>').join('') + '</tr>').join('') + '</table></div>' +
    '<div><h3 class="sec">How to read this league</h3><div class="rules" style="flex-direction:column">' +
    '<div><b>6 points</b> in a cell = won both seat orders against that bot. 3 = split. 0 = swept.</div>' +
    '<div><b>Seat order matters:</b> Seat A wins ties, so every pair plays both ways round — and each duel already swaps seats between its two legs.</div>' +
    '<div><b>Try it:</b> change the league seed and re-run; the same seed always reproduces this exact table.</div></div></div></div>' +
    '<div class="devstrip"><span>Developer:</span><code>bid(state) → integer bid | null</code>' +
    '<span>full duel-log JSON export / import with hash verification — Developer tab.</span></div>';
  $('btnRun').onclick = () => { S.seed = $('inSeed').value.trim() || '1'; render(); };
}
function compareVersions(xId, yId, baseSeed) { // X and Y vs the same 3 opponents on the same seeds
  const opponents = REFERENCE_BOTS.filter(b => b.id !== xId && b.id !== yId).slice(0, 3);
  const matches = opponents.map(opp => {
    const seed = baseSeed + '-vs-' + opp.id;
    const logX = runDuel(botById(xId), opp, seed), logY = runDuel(botById(yId), opp, seed);
    const rowsX = flattenDuelRows(logX), rowsY = flattenDuelRows(logY), changed = [];
    rowsX.forEach((rx, i) => { const ry = rowsY[i];
      const catX = rx.winnerBotId === xId ? 'won' : rx.winnerBotId ? 'lost' : 'nobody';
      const catY = ry.winnerBotId === yId ? 'won' : ry.winnerBotId ? 'lost' : 'nobody';
      if (catX !== catY || (catX === 'won' && rx.profit !== ry.profit))
        changed.push({ leg: rx.leg, order: rx.order, size: rx.size, ceiling: rx.ceiling, catX, catY,
          profitX: catX === 'won' ? rx.profit : 0, profitY: catY === 'won' ? ry.profit : 0 }); });
    return { opp, seed, logX, logY, changed };
  });
  return { opponents, matches,
    totalX: matches.reduce((n, m) => n + m.logX.totals.X, 0), totalY: matches.reduce((n, m) => n + m.logY.totals.X, 0) };
}
function renderVersionComparison() {
  const cmp = compareVersions(S.x, S.y, S.seed), X = botById(S.x), Y = botById(S.y);
  const diff = cmp.totalY - cmp.totalX;
  const allChanged = []; // interleave opponents so the list shows all three match-ups
  for (let i = 0; cmp.matches.some(m => m.changed[i]); i++)
    for (const m of cmp.matches) if (m.changed[i]) allChanged.push({ opp: m.opp, ...m.changed[i] });
  $('screen').innerHTML =
    '<div class="controls"><label>Version X <select id="selX">' + botOptions(S.x) + '</select></label>' +
    '<label>Version Y <select id="selY">' + botOptions(S.y) + '</select></label>' +
    '<label>Seed <input id="inSeed" value="' + esc(S.seed) + '"></label><button class="btn" id="btnRun">Compare</button>' +
    '<span class="small">Same three opponents, same seed per opponent — only the version changes.</span></div>' +
    '<div class="duelgrid" style="grid-template-columns:1fr 300px 1fr">' +
    '<div class="botcard" style="border-top-color:' + X.color + '"><div class="seat">VERSION X</div><h2>' + esc(X.name) +
    '</h2><div class="tag">' + esc(X.tagline) + '</div><div class="bidnum" style="color:' + X.color + '">' + cmp.totalX +
    '</div><div class="small">total pts vs the 3 opponents</div></div>' +
    '<div class="ordercard"><div class="lab">DIFFERENCE (Y − X)</div><div class="onum">' + (diff > 0 ? '+' : '') + diff +
    '</div><div class="small" style="color:#cfd9e6">' + allChanged.length + ' orders changed result<br>seed ' + esc(S.seed) + '</div></div>' +
    '<div class="botcard" style="border-top-color:' + Y.color + '"><div class="seat">VERSION Y</div><h2>' + esc(Y.name) +
    '</h2><div class="tag">' + esc(Y.tagline) + '</div><div class="bidnum" style="color:' + Y.color + '">' + cmp.totalY +
    '</div><div class="small">total pts vs the 3 opponents</div></div></div>' +
    '<div class="grid2"><div><table class="big"><tr><th>Opponent (same seed)</th><th class="num">X score</th><th class="num">Y score</th><th class="num">Diff</th><th class="num">Changed</th></tr>' +
    cmp.matches.map(m => '<tr><td><span class="dot" style="background:' + m.opp.color + '"></span><b>' + esc(m.opp.name) +
      '</b> <span class="small mono">' + esc(m.seed) + '</span></td><td class="num">' + m.logX.totals.X + '–' + m.logX.totals.Y +
      '</td><td class="num">' + m.logY.totals.X + '–' + m.logY.totals.Y + '</td><td class="num"><b>' +
      (m.logY.totals.X - m.logX.totals.X > 0 ? '+' : '') + (m.logY.totals.X - m.logX.totals.X) + '</b></td><td class="num">' +
      m.changed.length + '</td></tr>').join('') + '</table>' +
    '<div class="rules" style="margin-top:10px"><div><b>Fair test:</b> identical opponents, identical seeds, identical order sequences — the only variable is the bot version.</div>' +
    '<div><b>Changed order</b> = winner flipped, or same winner at a different profit.</div></div></div>' +
    '<div class="changed" style="max-height:340px"><table><tr><th>Orders where the result changed</th><th class="num">X</th><th class="num">Y</th></tr>' +
    allChanged.slice(0, 11).map(c => '<tr><td>vs ' + esc(c.opp.name) + ' · L' + c.leg + ' #' + c.order + ' (size ' + c.size +
      ', ceiling ' + c.ceiling + ')</td><td class="num">' + c.catX + (c.profitX ? ' +' + c.profitX : '') +
      '</td><td class="num">' + c.catY + (c.profitY ? ' +' + c.profitY : '') + '</td></tr>').join('') + '</table></div></div>' +
    '<div class="devstrip"><span>Developer:</span><code>bid(state) → integer bid | null</code>' +
    '<span>export / import the full duel log as JSON, hash-verified — Developer tab.</span></div>';
  $('btnRun').onclick = () => { S.x = $('selX').value; S.y = $('selY').value; S.seed = $('inSeed').value.trim() || '1'; render(); };
}
function renderDeveloperPage() {
  const log = currentLog();
  $('screen').innerHTML = '<div class="grid2"><div><h3 class="sec">Bot interface — a bot is one function</h3>' +
    '<pre>// state: only what the rules let a bot see\n' +
    'const myBot = {\n  id: \'my-bot\', name: \'My Bot\',\n  bid(state) {\n' +
    '    // state.order {index,size,ceiling,cost}\n    // state.capacityLeft (own), state.score\n' +
    '    // state.ordersLeftInLeg, state.leg, state.seat\n    // state.history (revealed orders), state.rng (seeded)\n' +
    '    if (state.order.size > state.capacityLeft) return null; // pass\n' +
    '    return state.order.cost + 2; // integer bid, or null\n  }\n};\nregisterBot(myBot); // joins Arena, League, Compare</pre>' +
    '<p class="small">Valid bid: integer &gt; cost (3/unit), ≤ ceiling, enough capacity. Lowest valid wins; Seat A wins ties. ' +
    'Use <span class="mono">state.rng()</span>, never Math.random, or your duels stop being replayable. ' +
    'Add a bot by appending it in <span class="mono">src/bots-reference-strategies.js</span> or calling registerBot().</p></div>' +
    '<div><h3 class="sec">Duel log — JSON export / import</h3>' +
    '<p class="small">Current duel: ' + esc(botById(log.bots.X).name) + ' vs ' + esc(botById(log.bots.Y).name) +
    ' · seed <b class="mono">' + esc(log.seed) + '</b> · hash <b class="mono">#' + log.hash + '</b></p>' +
    '<textarea id="logText">' + esc(exportDuelLogJSON(log).slice(0, 4000)) + '\n… (full log via Download)</textarea>' +
    '<div class="controls" style="margin-top:8px"><button class="btn" id="btnDl">Download full JSON</button>' +
    '<button class="btn alt" id="btnImport">Import + verify hash</button><span id="impMsg" class="small"></span></div>' +
    '<p class="small">Import re-hashes the contents and replays the seed: a tampered log is rejected, ' +
    'a genuine one opens in Replay exactly as exported.</p></div></div>' +
    '<h3 class="sec">Reference bots shipped with the app</h3><div class="rules">' +
    REFERENCE_BOTS.map(b => '<div><span class="dot" style="background:' + b.color + '"></span><b>' + esc(b.name) +
      '</b><br>' + esc(b.tagline) + '</div>').join('') + '</div>' +
    '<div class="rules"><div><b>Determinism contract:</b> same seed + same bots = identical log and hash, on any machine.</div>' +
    '<div><b>Seat priority:</b> Seat A wins equal bids — fixed, shown, and balanced by the seat-swapped second leg.</div>' +
    '<div><b>No network:</b> this page loads only its own files; export is a local Blob download.</div></div>';
  $('btnDl').onclick = () => downloadDuelLog(log);
  $('btnImport').onclick = () => { try {
      const imported = importDuelLogJSON($('logText').value);
      const check = verifyImportedLogByReplay(imported);
      S.imported = imported; S.a = imported.bots.X; S.b = imported.bots.Y; S.seed = imported.seed; S.screen = 'replay'; S.step = 1;
      $('impMsg').textContent = 'Hash OK; replay-from-seed ' + (check.matches ? 'matches.' : 'differs (custom bot?).') + ' Opening Replay…';
      setTimeout(render, 600);
    } catch (e) { $('impMsg').textContent = 'Import rejected: ' + e.message; } };
}
function render() {
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.screen === S.screen));
  ({ arena: renderArenaLiveDuel, replay: renderReplayFromSeed, league: renderLeaderboardRoundRobin,
     compare: renderVersionComparison, dev: renderDeveloperPage })[S.screen]();
}
document.querySelectorAll('nav button').forEach(b => b.onclick = () => { S.screen = b.dataset.screen; S.playing = false; clearInterval(S.timer); render(); });
render();
