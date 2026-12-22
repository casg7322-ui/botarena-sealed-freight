// bots-ten-reference-strategies.js — ten deterministic reference bots + bot interface.
// BOT INTERFACE: a bot is { id, name, tagline, color, bid(state) }; bid(state) returns an
// integer bid or null to pass. state = { botId, leg, seat, order:{index,size,ceiling,cost},
// ordersLeftInLeg, capacityLeft, score, history (revealed orders), rng (seeded) }.
// A bot sees only the order, the ceiling and its OWN capacity — never the rival's bid.
'use strict';
function clampBid(state, wanted) { // keep a bot honest: null when no valid bid exists for it
  const { order, capacityLeft } = state;
  if (order.size > capacityLeft || order.ceiling <= order.cost) return null;
  return Math.max(order.cost + 1, Math.min(order.ceiling, Math.round(wanted)));
}
function rivalHistory(state) { // revealed rival bids from this leg's history rows
  return state.history.map(r => (r.seatA.botId === state.botId ? r.seatB : r.seatA));
}
const REFERENCE_BOTS = [
  { id: 'sprint', name: 'Sprint', tagline: 'volume-low · cheap on small orders, skips big ones', color: '#e4572e', glyph: 'SP',
    bid(state) { const o = state.order; // volume means many small wins, not one capacity bonfire
      if (o.size >= 4 && state.ordersLeftInLeg > 6) return null;
      return clampBid(state, o.cost + (o.size === 1 ? 2 : 3)); } },
  { id: 'marge', name: 'Marge', tagline: 'margin · wants 75% of the headroom or passes', color: '#7b2d8b', glyph: 'MA',
    bid(state) { const o = state.order, head = o.ceiling - o.cost;
      if (head < 3) return null;
      return clampBid(state, o.cost + Math.ceil(head * 0.75)); } },
  { id: 'marge-v2', name: 'Marge v2', tagline: 'margin v2 · 68% headroom, undercuts late', color: '#a03d8f', glyph: 'M2',
    bid(state) { const o = state.order, head = o.ceiling - o.cost;
      if (head < 2) return null;
      if (state.ordersLeftInLeg <= 5) return clampBid(state, o.cost + Math.max(2, Math.ceil(head * 0.4)));
      return clampBid(state, o.cost + Math.ceil(head * 0.68)); } },
  { id: 'taktik', name: 'Taktik', tagline: 'adaptive · paces capacity against orders left', color: '#0f7a6d', glyph: 'TA',
    bid(state) { const o = state.order, pace = state.capacityLeft / state.ordersLeftInLeg; // 0.8 at start
      if (state.ordersLeftInLeg <= 4) return clampBid(state, o.cost + 1); // endgame: spend it or lose it
      if (o.size >= 4 && pace < 1.0) return clampBid(state, o.cost + 6);
      if (pace >= 1.1) return clampBid(state, o.cost + 3);
      if (pace >= 0.65) return clampBid(state, o.cost + 4);
      return (o.ceiling - o.cost) >= 6 ? clampBid(state, o.cost + 5) : null; } },
  { id: 'taktik-v2', name: 'Taktik v2', tagline: 'adaptive v2 · tighter pace, undercuts late', color: '#1450a0', glyph: 'T2',
    bid(state) { const o = state.order, pace = state.capacityLeft / state.ordersLeftInLeg;
      if (state.ordersLeftInLeg <= 6 && state.capacityLeft >= o.size) return clampBid(state, o.cost + 2);
      if (o.size >= 5 && state.ordersLeftInLeg > 6) return clampBid(state, o.cost + 7);
      if (pace >= 0.95) return clampBid(state, o.cost + 3);
      if (pace >= 0.55) return clampBid(state, o.cost + 3 + Math.ceil(o.size / 2));
      return (o.ceiling - o.cost) >= 5 ? clampBid(state, o.cost + 5) : null; } },
  { id: 'density', name: 'Density', tagline: 'profit per capacity unit, threshold 4.2', color: '#b8860b', glyph: 'DE',
    bid(state) { const o = state.order, want = o.cost + Math.ceil(o.size * 4.2);
      return want <= o.ceiling ? clampBid(state, want) : null; } },
  { id: 'sniper', name: 'Sniper', tagline: 'patient · rich orders only, 45% of headroom', color: '#8c2f1b', glyph: 'SN',
    bid(state) { const o = state.order, head = o.ceiling - o.cost;
      if (state.ordersLeftInLeg <= 8) return clampBid(state, o.cost + 2); // dump leftover capacity
      if (head < 6 || (o.size < 2 && head < 9)) return null; // wait for a target worth it
      return clampBid(state, o.cost + Math.ceil(head * 0.45)); } },
  { id: 'reserve', name: 'Reserve', tagline: 'hoards capacity early, dumps it in the last 10', color: '#3d6b35', glyph: 'RE',
    bid(state) { const o = state.order, head = o.ceiling - o.cost;
      if (state.ordersLeftInLeg > 10) // early: only bargains with fat headroom
        return head >= 9 ? clampBid(state, o.cost + Math.ceil(head * 0.5)) : null;
      return clampBid(state, o.cost + 2); // late: capacity left over is worth zero
    } },
  { id: 'undercut', name: 'Undercut', tagline: 'learns rival margin from revealed bids, bids 1 under', color: '#0e6e8c', glyph: 'UN',
    bid(state) { const o = state.order;
      const seen = rivalHistory(state).filter(b => b.valid);
      if (!seen.length) return clampBid(state, o.cost + 4);
      // rival's typical profit margin on orders of similar size, from revealed history
      const margins = state.history
        .map(r => ({ row: r, rival: r.seatA.botId === state.botId ? r.seatB : r.seatA }))
        .filter(x => x.rival.valid)
        .map(x => x.rival.bid - x.row.cost);
      const avgMargin = margins.reduce((a, b) => a + b, 0) / margins.length;
      return clampBid(state, o.cost + Math.max(2, Math.round(avgMargin) - 1));
    } },
  { id: 'zufall-fix', name: 'Zufall-fix', tagline: 'seeded pseudo-random · same seed, same bids', color: '#44546a', glyph: 'ZU',
    bid(state) { const o = state.order;
      if (state.rng() < (o.size >= 4 ? 0.45 : 0.15)) return null;
      return clampBid(state, o.cost + 1 + Math.floor(state.rng() * Math.max(1, o.ceiling - o.cost))); } },
];
function botById(id) { return REFERENCE_BOTS.find(b => b.id === id) || REFERENCE_BOTS[0]; }
function registerBot(bot) { // developer hook: your bot joins Arena, Season, Compare, Rules
  if (!bot || typeof bot.bid !== 'function' || !bot.id) throw new Error('A bot needs {id, name, bid(state)}.');
  if (REFERENCE_BOTS.some(b => b.id === bot.id)) throw new Error('Bot id "' + bot.id + '" is already registered.');
  REFERENCE_BOTS.push(Object.assign({ name: bot.id, tagline: 'custom bot', color: '#333333', glyph: '??' }, bot));
  return bot;
}
function makeParameterBot(params) {
  // Developer playground bot without eval: margin %, min headroom, max size, endgame.
  const p = Object.assign({ id: 'custom', name: 'Custom', marginPct: 50, minHeadroom: 3,
    maxSize: 5, endgameOrders: 4, endgameMargin: 2 }, params || {});
  return { id: p.id, name: p.name, color: '#222222', glyph: 'CU',
    tagline: 'custom · ' + p.marginPct + '% margin, headroom ≥' + p.minHeadroom + ', size ≤' + p.maxSize,
    bid(state) { const o = state.order, head = o.ceiling - o.cost;
      if (o.size > p.maxSize && state.ordersLeftInLeg > p.endgameOrders) return null;
      if (state.ordersLeftInLeg <= p.endgameOrders) return clampBid(state, o.cost + p.endgameMargin);
      if (head < p.minHeadroom) return null;
      return clampBid(state, o.cost + Math.max(1, Math.ceil(head * p.marginPct / 100)));
    } };
}
