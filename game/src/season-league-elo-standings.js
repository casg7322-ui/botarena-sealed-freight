// season-league-elo-standings.js — multi-season round-robin league with persistent standings.
// runSeason: every pair in both seat orders (10 bots = 90 duels). Seasons accumulate:
// W/D/L, league points (3/1), average score, order win %, profit per capacity unit and
// a sequential Elo rating (K=24, start 1500) carried across every duel of every season.
'use strict';
function emptyStanding(bot) {
  return { bot, p: 0, w: 0, d: 0, l: 0, pts: 0, score: 0, against: 0,
    ordersWon: 0, ordersPlayed: 0, capacitySpent: 0, elo: 1500, form: [] };
}
function applyDuelToStandings(table, log) { // fold one finished duel into the standings
  const X = table[log.bots.X], Y = table[log.bots.Y];
  if (!X || !Y) return;
  X.p++; Y.p++;
  X.score += log.totals.X; Y.score += log.totals.Y;
  X.against += log.totals.Y; Y.against += log.totals.X;
  const sx = duelStatsForBot(log, log.bots.X), sy = duelStatsForBot(log, log.bots.Y);
  X.ordersWon += sx.won; Y.ordersWon += sy.won;
  X.ordersPlayed += 60; Y.ordersPlayed += 60;
  X.capacitySpent += sx.spent; Y.capacitySpent += sy.spent;
  let scoreX = 0.5; // Elo actual score for X
  if (!log.winnerBotId) { X.d++; Y.d++; X.pts += 1; Y.pts += 1; X.form.push('D'); Y.form.push('D'); }
  else if (log.winnerBotId === log.bots.X) { X.w++; Y.l++; X.pts += 3; X.form.push('W'); Y.form.push('L'); scoreX = 1; }
  else { Y.w++; X.l++; Y.pts += 3; Y.form.push('W'); X.form.push('L'); scoreX = 0; }
  const expectedX = 1 / (1 + Math.pow(10, (Y.elo - X.elo) / 400));
  const delta = 24 * (scoreX - expectedX);
  X.elo += delta; Y.elo -= delta;
}
function runSeason(baseSeed, seasonIndex, bots) {
  // One season: each pair meets in both seat orders on its own deterministic seed.
  const roster = bots || REFERENCE_BOTS;
  const duels = [];
  for (let i = 0; i < roster.length; i++) for (let j = i + 1; j < roster.length; j++) {
    const A = roster[i], B = roster[j];
    for (const [first, second] of [[A, B], [B, A]])
      duels.push(runDuel(first, second,
        baseSeed + '-s' + seasonIndex + '-' + A.id + '-' + B.id + '-' + first.id));
  }
  return duels;
}
function runSeasons(baseSeed, seasonCount, bots) {
  // Accumulate `seasonCount` seasons into one persistent table; champion per season.
  const roster = bots || REFERENCE_BOTS;
  const table = {}; roster.forEach(b => { table[b.id] = emptyStanding(b); });
  const champions = []; let duelCount = 0;
  for (let s = 1; s <= seasonCount; s++) {
    const seasonTable = {}; roster.forEach(b => { seasonTable[b.id] = emptyStanding(b); });
    const duels = runSeason(baseSeed, s, roster);
    duelCount += duels.length;
    for (const log of duels) { applyDuelToStandings(table, log); applyDuelToStandings(seasonTable, log); }
    const champ = Object.values(seasonTable).sort((a, b) => b.pts - a.pts || b.score - a.score)[0];
    champions.push({ season: s, botId: champ.bot.id, name: champ.bot.name, pts: champ.pts });
  }
  const rows = Object.values(table).sort((a, b) =>
    b.pts - a.pts || b.elo - a.elo || b.score - a.score);
  rows.forEach(r => {
    r.avgScore = r.p ? r.score / r.p : 0;
    r.orderWinPct = r.ordersPlayed ? r.ordersWon / r.ordersPlayed * 100 : 0;
    r.profitPerUnit = r.capacitySpent ? r.score / r.capacitySpent : 0;
    r.last5 = r.form.slice(-5).join('');
  });
  return { rows, champions, duelCount, seasonCount, baseSeed: String(baseSeed) };
}
function exportSeasonStandingsJSON(league) { // standings snapshot for the Developer page
  return JSON.stringify({ format: 'botarena-season-standings/v2', baseSeed: league.baseSeed,
    seasons: league.seasonCount, duels: league.duelCount,
    champions: league.champions,
    standings: league.rows.map(r => ({ bot: r.bot.id, played: r.p, w: r.w, d: r.d, l: r.l,
      pts: r.pts, avgScore: +r.avgScore.toFixed(2), elo: Math.round(r.elo),
      orderWinPct: +r.orderWinPct.toFixed(1), profitPerUnit: +r.profitPerUnit.toFixed(3) })) }, null, 2);
}
