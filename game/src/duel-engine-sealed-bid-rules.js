// duel-engine-sealed-bid-rules.js — BotArena engine: runDuel, validateBid, resolveOrder.
// Exact rules: 30 orders/leg, size 1-5, ceiling 8-28, 24 capacity per bot per leg,
// cost 3/unit, valid bid = integer > cost, <= ceiling, enough capacity; lowest valid
// bid wins, equal bids go to Seat A (fixed, shown), no valid bid -> nobody, winner
// spends capacity and earns bid-cost. Same 30 orders twice, seats swapped in leg 2.
'use strict';
const COST_PER_UNIT = 3, START_CAPACITY = 24, ORDERS_PER_LEG = 30, SEAT_PRIORITY = 'A';
const DUEL_RULES_TEXT = [
  '30 delivery orders per leg; each needs 1–5 capacity, ceiling 8–28 pts',
  'Each bot starts each leg with 24 capacity; cost is 3 pts per unit',
  'Both bots see size, ceiling and their OWN capacity, then bid hidden or pass',
  'Valid bid: integer, above cost, at or below ceiling, enough capacity left',
  'Lowest valid bid wins; equal bids go to Seat A (fixed seat priority)',
  'No valid bid → the order goes to nobody',
  'Winner spends the capacity and earns bid − cost',
  'Same 30 orders played twice with seats swapped; higher total wins, equal = draw',
];

function hashSeedString(text) { // FNV-1a 32-bit over the seed text -> uint32
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
function seededRng(seedText) { // mulberry32: same seed text -> same stream, everywhere
  let a = hashSeedString(String(seedText));
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function generateOrders(seed) { // the 30 delivery orders for a seed; identical in both legs
  const rng = seededRng('orders:' + seed);
  const headroomPool = [-3, 3, 5, 6, 7, 8, 9, 10, 11, 12, 14]; // ceiling-cost; rare dead order
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    const size = [1, 1, 1, 2, 2, 2, 3, 3, 4, 5][Math.floor(rng() * 10)]; // 1..5, small commoner
    const cost = COST_PER_UNIT * size;
    const headroom = headroomPool[Math.floor(rng() * headroomPool.length)];
    const ceiling = Math.max(8, Math.min(28, cost + headroom)); // 8..28 points, per the brief
    orders.push({ index: i + 1, size, ceiling, cost });
  }
  return orders;
}
function validateBid(rawBid, order, capacityLeft) { // -> {bid, valid, reason, checks[]}
  const checks = [];
  if (rawBid === null || rawBid === undefined || rawBid === 'pass')
    return { bid: null, valid: false, reason: 'pass', checks: [{ label: 'submitted a bid', ok: false }] };
  checks.push({ label: 'integer bid', ok: Number.isInteger(rawBid) });
  checks.push({ label: 'above cost ' + order.cost, ok: rawBid > order.cost });
  checks.push({ label: 'at/below ceiling ' + order.ceiling, ok: rawBid <= order.ceiling });
  checks.push({ label: order.size + ' capacity free (' + capacityLeft + ' left)', ok: order.size <= capacityLeft });
  if (!Number.isInteger(rawBid)) return { bid: rawBid, valid: false, reason: 'not an integer', checks };
  if (order.size > capacityLeft)
    return { bid: rawBid, valid: false, reason: 'not enough capacity (' + capacityLeft + ' left, needs ' + order.size + ')', checks };
  if (rawBid <= order.cost) return { bid: rawBid, valid: false, reason: 'bid ' + rawBid + ' is not above cost ' + order.cost, checks };
  if (rawBid > order.ceiling) return { bid: rawBid, valid: false, reason: 'bid ' + rawBid + ' is above ceiling ' + order.ceiling, checks };
  return { bid: rawBid, valid: true, reason: 'valid', checks };
}
function resolveOrder(order, seatA, seatB) { // seatA/seatB: validateBid results; Seat A wins ties
  if (!seatA.valid && !seatB.valid) return { winnerSeat: null, why: 'No valid bid — the order goes to nobody.' };
  if (seatA.valid && !seatB.valid) return { winnerSeat: 'A', why: 'Only Seat A bid validly (' + seatA.bid + '); Seat B: ' + seatB.reason + '.' };
  if (!seatA.valid && seatB.valid) return { winnerSeat: 'B', why: 'Only Seat B bid validly (' + seatB.bid + '); Seat A: ' + seatA.reason + '.' };
  if (seatA.bid < seatB.bid) return { winnerSeat: 'A', why: 'Seat A bid lower: ' + seatA.bid + ' beats ' + seatB.bid + ' (lowest valid bid wins).' };
  if (seatB.bid < seatA.bid) return { winnerSeat: 'B', why: 'Seat B bid lower: ' + seatB.bid + ' beats ' + seatA.bid + ' (lowest valid bid wins).' };
  return { winnerSeat: SEAT_PRIORITY, why: 'Equal bids at ' + seatA.bid + ' — fixed seat priority gives the order to Seat A.' };
}
function visibleStateForBot(bot, order, leg, seat, capacityLeft, score, history, rng) {
  // Exactly what a bot may see: the order, its own capacity/score, revealed history.
  // Never the rival's current bid, never future orders.
  return { botId: bot.id, leg, seat,
    order: { index: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost },
    ordersLeftInLeg: ORDERS_PER_LEG - order.index + 1, capacityLeft, score, history, rng };
}
function playLeg(orders, botSeatA, botSeatB, seed, leg) { // one playing; fresh 24 capacity each
  const seats = { A: { bot: botSeatA, capacity: START_CAPACITY, score: 0 },
                  B: { bot: botSeatB, capacity: START_CAPACITY, score: 0 } };
  const rngs = { A: seededRng(seed + ':leg' + leg + ':' + botSeatA.id),
                 B: seededRng(seed + ':leg' + leg + ':' + botSeatB.id) };
  const history = [], rows = [];
  for (const order of orders) {
    const checked = {};
    for (const seat of ['A', 'B']) {
      const s = seats[seat];
      let raw = null;
      try { raw = s.bot.bid(visibleStateForBot(s.bot, order, leg, seat, s.capacity, s.score, history.slice(), rngs[seat])); }
      catch (err) { raw = null; } // a throwing bot passes; the duel never crashes
      checked[seat] = validateBid(raw, order, s.capacity);
    }
    const verdict = resolveOrder(order, checked.A, checked.B);
    let profit = 0;
    if (verdict.winnerSeat) {
      const w = seats[verdict.winnerSeat];
      profit = checked[verdict.winnerSeat].bid - order.cost;
      w.capacity -= order.size; w.score += profit;
    }
    const row = { leg, order: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost,
      seatA: { botId: botSeatA.id, bid: checked.A.bid, valid: checked.A.valid, reason: checked.A.reason },
      seatB: { botId: botSeatB.id, bid: checked.B.bid, valid: checked.B.valid, reason: checked.B.reason },
      winnerSeat: verdict.winnerSeat,
      winnerBotId: verdict.winnerSeat ? seats[verdict.winnerSeat].bot.id : null,
      profit, why: verdict.why,
      capacityAfter: { A: seats.A.capacity, B: seats.B.capacity },
      scoreAfter: { A: seats.A.score, B: seats.B.score } };
    rows.push(row); history.push(row);
  }
  return { leg, seatA: botSeatA.id, seatB: botSeatB.id, rows,
    scoreA: seats.A.score, scoreB: seats.B.score,
    capacityLeftA: seats.A.capacity, capacityLeftB: seats.B.capacity };
}
function hashDuelLog(logWithoutHash) { // short stable hash of the canonical log (10 hex chars)
  const text = JSON.stringify(logWithoutHash);
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    h1 ^= text.charCodeAt(i); h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2 ^ text.charCodeAt(i), 0x85ebca6b);
  }
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).slice(0, 10);
}
function runDuel(botX, botY, seed) { // full duel: leg 1 X in Seat A, leg 2 seats swapped, same orders
  const cleanSeed = String(seed).trim() || '1';
  const orders = generateOrders(cleanSeed);
  const leg1 = playLeg(orders, botX, botY, cleanSeed, 1);
  const leg2 = playLeg(orders, botY, botX, cleanSeed, 2);
  const totalX = leg1.scoreA + leg2.scoreB, totalY = leg1.scoreB + leg2.scoreA;
  const log = { format: 'botarena-duel-log/v2', seed: cleanSeed, seatPriority: SEAT_PRIORITY,
    rules: { ordersPerLeg: ORDERS_PER_LEG, startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT },
    bots: { X: botX.id, Y: botY.id }, orders, legs: [leg1, leg2],
    totals: { X: totalX, Y: totalY },
    winnerBotId: totalX === totalY ? null : (totalX > totalY ? botX.id : botY.id) };
  log.hash = hashDuelLog(log);
  return log;
}
function flattenDuelRows(log) { // 60 rows in play order
  const rows = [];
  for (const leg of log.legs) for (const r of leg.rows) rows.push(r);
  return rows;
}
function duelStatsForBot(log, botId) { // orders won, capacity spent, profit per capacity unit
  let won = 0, spent = 0, profit = 0, validBids = 0, passes = 0;
  for (const r of flattenDuelRows(log)) {
    const mine = r.seatA.botId === botId ? r.seatA : r.seatB.botId === botId ? r.seatB : null;
    if (!mine) continue;
    if (mine.valid) validBids++; else if (mine.bid === null) passes++;
    if (r.winnerBotId === botId) { won++; spent += r.size; profit += r.profit; }
  }
  return { won, spent, profit, validBids, passes,
    profitPerUnit: spent ? profit / spent : 0, capacityUsedPct: spent / (2 * START_CAPACITY) * 100 };
}
function proveDeterminism(botX, botY, seed) {
  // Re-run the duel from scratch twice and once with a neighbouring seed.
  // Same seed must hash identically; a different seed must (almost surely) differ.
  const run1 = runDuel(botX, botY, seed);
  const run2 = runDuel(botX, botY, seed);
  const numeric = /^-?\d+$/.test(String(seed).trim());
  const otherSeed = numeric ? String(Number(seed) + 1) : String(seed) + '-next';
  const other = runDuel(botX, botY, otherSeed);
  const ordersSameBothLegs = run1.legs[0].rows.every((r, i) => {
    const s = run1.legs[1].rows[i];
    return r.size === s.size && r.ceiling === s.ceiling && r.order === s.order;
  });
  const totalsAreLegSums =
    run1.totals.X === run1.legs[0].scoreA + run1.legs[1].scoreB &&
    run1.totals.Y === run1.legs[0].scoreB + run1.legs[1].scoreA;
  const seatsSwapped = run1.legs[0].seatA === run1.legs[1].seatB && run1.legs[0].seatB === run1.legs[1].seatA;
  return { seed: run1.seed, hashRun1: run1.hash, hashRun2: run2.hash,
    sameSeedSameHash: run1.hash === run2.hash && JSON.stringify(run1) === JSON.stringify(run2),
    otherSeed, hashOtherSeed: other.hash, differentSeedDiffers: other.hash !== run1.hash,
    ordersSameBothLegs, totalsAreLegSums, seatsSwapped, log: run1 };
}
