// version-compare-ab-statistics.js — A/B version comparison with real sample size.
// compareVersionsAB: version X and version Y each face the SAME 5 opponents on the
// SAME 4 seeds per opponent (20 duels per version, 40 total). Reports totals, mean,
// W/D/L, order win %, profit/unit, per-opponent diff and every changed order.
'use strict';
function compareVersionsAB(xId, yId, baseSeed, opponentCount, seedsPerOpponent) {
  const nOpp = opponentCount || 5, nSeeds = seedsPerOpponent || 4;
  const opponents = REFERENCE_BOTS.filter(b => b.id !== xId && b.id !== yId).slice(0, nOpp);
  const agg = id => ({ id, duels: 0, w: 0, d: 0, l: 0, score: 0, against: 0,
    ordersWon: 0, capacitySpent: 0 });
  const totalX = agg(xId), totalY = agg(yId);
  const matches = [], allChanged = [];
  for (const opp of opponents) {
    const per = { opp, xScore: 0, yScore: 0, xWins: 0, yWins: 0, draws: 0, changed: [] };
    for (let k = 1; k <= nSeeds; k++) {
      const seed = baseSeed + '-vs-' + opp.id + '-' + k; // identical seed for X and Y
      const logX = runDuel(botById(xId), opp, seed);
      const logY = runDuel(botById(yId), opp, seed);
      for (const [log, tot, mine] of [[logX, totalX, xId], [logY, totalY, yId]]) {
        tot.duels++; tot.score += log.totals.X; tot.against += log.totals.Y;
        const st = duelStatsForBot(log, mine);
        tot.ordersWon += st.won; tot.capacitySpent += st.spent;
        if (!log.winnerBotId) tot.d++; else if (log.winnerBotId === mine) tot.w++; else tot.l++;
      }
      per.xScore += logX.totals.X; per.yScore += logY.totals.X;
      if (!logX.winnerBotId || !logY.winnerBotId) per.draws += (!logX.winnerBotId) + (!logY.winnerBotId);
      if (logX.winnerBotId === xId) per.xWins++;
      if (logY.winnerBotId === yId) per.yWins++;
      const rowsX = flattenDuelRows(logX), rowsY = flattenDuelRows(logY);
      rowsX.forEach((rx, i) => { const ry = rowsY[i];
        const catX = rx.winnerBotId === xId ? 'won' : rx.winnerBotId ? 'lost' : 'nobody';
        const catY = ry.winnerBotId === yId ? 'won' : ry.winnerBotId ? 'lost' : 'nobody';
        if (catX !== catY || (catX === 'won' && rx.profit !== ry.profit)) {
          const c = { oppId: opp.id, oppName: opp.name, seed, leg: rx.leg, order: rx.order,
            size: rx.size, ceiling: rx.ceiling, catX, catY,
            profitX: catX === 'won' ? rx.profit : 0, profitY: catY === 'won' ? ry.profit : 0 };
          per.changed.push(c); allChanged.push(c);
        } });
    }
    matches.push(per);
  }
  for (const t of [totalX, totalY]) {
    t.mean = t.duels ? t.score / t.duels : 0;
    t.winPct = t.duels ? t.w / t.duels * 100 : 0;
    t.orderWinPct = t.duels ? t.ordersWon / (t.duels * 60) * 100 : 0;
    t.profitPerUnit = t.capacitySpent ? t.score / t.capacitySpent : 0;
  }
  return { xId, yId, baseSeed: String(baseSeed), opponents, matches, allChanged,
    totalX, totalY, diff: totalY.score - totalX.score,
    meanDiff: totalY.mean - totalX.mean, duelsPerVersion: totalX.duels };
}
