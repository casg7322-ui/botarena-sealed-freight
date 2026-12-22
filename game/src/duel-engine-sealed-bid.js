// duel-engine-sealed-bid.js — the real BotArena engine. Every screen is driven by runDuel().
// Rules (exact): 30 orders, size 1-5, ceiling 8-28, each bot starts each leg with 24 capacity,
// cost = 3/unit, a valid bid is an integer > cost, <= ceiling, with enough capacity left.
// Lowest valid bid wins; equal bids go to Seat A (fixed seat priority, shown in the UI).
// Winner spends the capacity and earns bid - cost. The same 30 orders are played twice with
// seats swapped (two legs); higher combined total wins the duel, equal totals are a draw.
// An order with no valid bid goes to nobody.
'use strict';
const COST_PER_UNIT = 3, START_CAPACITY = 24, ORDERS_PER_LEG = 30, SEAT_PRIORITY = 'A';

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
  const headroomPool = [-3, 3, 5, 6, 7, 8, 9, 10, 11, 12, 14]; // ceiling minus cost; rare dead order (ceiling <= cost)
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    const size = [1, 1, 1, 2, 2, 2, 3, 3, 4, 5][Math.floor(rng() * 10)]; // 1..5, small orders commoner
    const cost = COST_PER_UNIT * size;
    const headroom = headroomPool[Math.floor(rng() * headroomPool.length)];
    const ceiling = Math.max(8, Math.min(28, cost + headroom));   // 8..28 points, per the brief
    orders.push({ index: i + 1, size, ceiling, cost });
  }
  return orders;
}
function validateBid(rawBid, order, capacityLeft) { // -> {bid, valid, reason}
  if (rawBid === null || rawBid === undefined || rawBid === 'pass') return { bid: null, valid: false, reason: 'pass' };
  if (!Number.isInteger(rawBid)) return { bid: rawBid, valid: false, reason: 'not an integer' };
  if (order.size > capacityLeft) return { bid: rawBid, valid: false, reason: 'not enough capacity (' + capacityLeft + ' left, needs ' + order.size + ')' };
  if (rawBid <= order.cost) return { bid: rawBid, valid: false, reason: 'bid ' + rawBid + ' is not above cost ' + order.cost };
  if (rawBid > order.ceiling) return { bid: rawBid, valid: false, reason: 'bid ' + rawBid + ' is above ceiling ' + order.ceiling };
  return { bid: rawBid, valid: true, reason: 'valid' };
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
  // Exactly what a bot may see: the order, its own capacity/score, revealed history. Never the rival's bid.
  return { botId: bot.id, leg, seat, order: { index: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost },
    ordersLeftInLeg: ORDERS_PER_LEG - order.index + 1, capacityLeft, score, history, rng };
}
function playLeg(orders, botSeatA, botSeatB, seed, leg) { // one playing of the 30 orders; fresh 24 capacity each
  const seats = { A: { bot: botSeatA, capacity: START_CAPACITY, score: 0 }, B: { bot: botSeatB, capacity: START_CAPACITY, score: 0 } };
  const rngs = { A: seededRng(seed + ':leg' + leg + ':' + botSeatA.id), B: seededRng(seed + ':leg' + leg + ':' + botSeatB.id) };
  const history = [], rows = [];
  for (const order of orders) {
    const checked = {};
    for (const seat of ['A', 'B']) {
      const s = seats[seat];
      let raw = null;
      try { raw = s.bot.bid(visibleStateForBot(s.bot, order, leg, seat, s.capacity, s.score, history.slice(), rngs[seat])); }
      catch (err) { raw = null; }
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
      winnerSeat: verdict.winnerSeat, winnerBotId: verdict.winnerSeat ? seats[verdict.winnerSeat].bot.id : null,
      profit, why: verdict.why,
      capacityAfter: { A: seats.A.capacity, B: seats.B.capacity }, scoreAfter: { A: seats.A.score, B: seats.B.score } };
    rows.push(row); history.push(row);
  }
  return { leg, seatA: botSeatA.id, seatB: botSeatB.id, rows,
    scoreA: seats.A.score, scoreB: seats.B.score, capacityLeftA: seats.A.capacity, capacityLeftB: seats.B.capacity };
}
function hashDuelLog(logWithoutHash) { // short stable hash of the canonical log (FNV-1a, 8 hex chars)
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
  const log = { format: 'botarena-duel-log/v1', seed: cleanSeed, seatPriority: SEAT_PRIORITY,
    rules: { ordersPerLeg: ORDERS_PER_LEG, startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT },
    bots: { X: botX.id, Y: botY.id }, orders, legs: [leg1, leg2],
    totals: { X: totalX, Y: totalY }, winnerBotId: totalX === totalY ? null : (totalX > totalY ? botX.id : botY.id) };
  log.hash = hashDuelLog(log);
  return log;
}
function flattenDuelRows(log) { // 60 rows in play order, each tagged with the X/Y view for the UI
  const rows = [];
  for (const leg of log.legs) for (const r of leg.rows) rows.push(r);
  return rows;
}
