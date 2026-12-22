// duel-log-export-import-json.js — export a full duel log as JSON, import it back, verify its hash.
// The exported log carries seed, both bots, all 30 orders, both seat-swapped legs (every bid,
// validity, winner, profit, capacity and score after each order), totals and the log hash.
'use strict';
function exportDuelLogJSON(log) { return JSON.stringify(log, null, 2); }
function importDuelLogJSON(text) { // parse + shape-check + hash-check; throws with a readable reason
  let log;
  try { log = JSON.parse(text); } catch (e) { throw new Error('Not valid JSON: ' + e.message); }
  if (!log || log.format !== 'botarena-duel-log/v1') throw new Error('Missing format "botarena-duel-log/v1".');
  if (!Array.isArray(log.orders) || log.orders.length !== 30) throw new Error('Log must carry exactly 30 orders.');
  if (!Array.isArray(log.legs) || log.legs.length !== 2) throw new Error('Log must carry both seat-swapped legs.');
  for (const leg of log.legs) if (!Array.isArray(leg.rows) || leg.rows.length !== 30)
    throw new Error('Each leg must carry 30 order rows.');
  const claimed = log.hash, copy = Object.assign({}, log); delete copy.hash;
  const recomputed = hashDuelLog(copy);
  if (claimed !== recomputed) throw new Error('Hash mismatch: log says #' + claimed + ', contents hash to #' + recomputed + '.');
  return log;
}
function verifyImportedLogByReplay(log) { // strongest check: re-run the duel from its seed and compare
  const fresh = runDuel(botById(log.bots.X), botById(log.bots.Y), log.seed);
  return { matches: fresh.hash === log.hash, freshHash: fresh.hash, importedHash: log.hash };
}
function downloadDuelLog(log) { // browser download of the exported JSON (no network, a Blob URL)
  const blob = new Blob([exportDuelLogJSON(log)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'botarena-duel-seed-' + log.seed + '-' + log.hash + '.json';
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
