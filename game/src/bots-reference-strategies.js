// bots-reference-strategies.js — six deterministic reference bots + the bot interface contract.
// BOT INTERFACE: a bot is { id, name, tagline, color, bid(state) } where bid(state) returns an
// integer bid or null to pass. state = { botId, leg, seat, order:{index,size,ceiling,cost},
// ordersLeftInLeg, capacityLeft, score, history, rng } — only what the rules let a bot see:
// the order size, the ceiling and its OWN remaining capacity (plus revealed past orders).
// state.rng is a seeded function: use it (never Math.random) and the duel stays replayable.
'use strict';
function clampBid(state, wanted) { // keep a bot honest: null when no valid bid exists for it
  const { order, capacityLeft } = state;
  if (order.size > capacityLeft || order.ceiling <= order.cost) return null;
  return Math.max(order.cost + 1, Math.min(order.ceiling, Math.round(wanted)));
}
const REFERENCE_BOTS = [
  { id: 'sprint', name: 'Sprint', tagline: 'volume-low · bids low on small orders, skips big ones', color: '#e4572e', glyph: 'SP',
    bid(state) { const o = state.order; // volume means many small wins, not one capacity bonfire
      if (o.size >= 4 && state.ordersLeftInLeg > 6) return null;
      return clampBid(state, o.cost + (o.size === 1 ? 2 : 3)); } },
  { id: 'marge', name: 'Marge', tagline: 'margin · wants 75% of the headroom or passes', color: '#7b2d8b', glyph: 'MA',
    bid(state) { const o = state.order, head = o.ceiling - o.cost;
      if (head < 3) return null;
      return clampBid(state, o.cost + Math.ceil(head * 0.75)); } },
  { id: 'taktik', name: 'Taktik', tagline: 'adaptive · paces capacity against orders left', color: '#0f7a6d', glyph: 'TA',
    bid(state) { const o = state.order, pace = state.capacityLeft / state.ordersLeftInLeg; // 0.8 at the start
      if (state.ordersLeftInLeg <= 4) return clampBid(state, o.cost + 1); // endgame: spend it or lose it
      if (o.size >= 4 && pace < 1.0) return clampBid(state, o.cost + 6); // big orders must pay for their capacity
      if (pace >= 1.1) return clampBid(state, o.cost + 3);              // capacity to burn: bid low
      if (pace >= 0.65) return clampBid(state, o.cost + 4);             // on pace: modest margin
      return (o.ceiling - o.cost) >= 6 ? clampBid(state, o.cost + 5) : null; } }, // scarce: only rich orders
  { id: 'taktik-v2', name: 'Taktik v2', tagline: 'adaptive v2 · tighter pace, undercuts late', color: '#1450a0', glyph: 'T2',
    bid(state) { const o = state.order, pace = state.capacityLeft / state.ordersLeftInLeg;
      if (state.ordersLeftInLeg <= 6 && state.capacityLeft >= o.size) return clampBid(state, o.cost + 2);
      if (o.size >= 5 && state.ordersLeftInLeg > 6) return clampBid(state, o.cost + 7);
      if (pace >= 0.95) return clampBid(state, o.cost + 3);
      if (pace >= 0.55) return clampBid(state, o.cost + 3 + Math.ceil(o.size / 2));
      return (o.ceiling - o.cost) >= 5 ? clampBid(state, o.cost + 5) : null; } },
  { id: 'density', name: 'Density', tagline: 'profit per capacity unit, threshold 3.8', color: '#b8860b', glyph: 'DE',
    bid(state) { const o = state.order, want = o.cost + Math.ceil(o.size * 3.8);
      return want <= o.ceiling ? clampBid(state, want) : null; } },
  { id: 'zufall-fix', name: 'Zufall-fix', tagline: 'seeded pseudo-random · same seed, same bids', color: '#44546a', glyph: 'ZU',
    bid(state) { const o = state.order;
      if (state.rng() < (o.size >= 4 ? 0.45 : 0.15)) return null;
      return clampBid(state, o.cost + 1 + Math.floor(state.rng() * Math.max(1, o.ceiling - o.cost))); } },
];
function botById(id) { return REFERENCE_BOTS.find(b => b.id === id) || REFERENCE_BOTS[0]; }
function registerBot(bot) { // developer hook: add your own bot object, it joins every screen
  if (!bot || typeof bot.bid !== 'function' || !bot.id) throw new Error('A bot needs {id, name, bid(state)}.');
  REFERENCE_BOTS.push(Object.assign({ name: bot.id, tagline: 'custom bot', color: '#333333', glyph: '??' }, bot));
  return bot;
}
