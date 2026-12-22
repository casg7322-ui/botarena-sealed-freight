// replay-export-import-json-verify.js — export a full duel log as JSON, import + verify.
// exportDuelLogJSON / importDuelLogJSON (hash check, tamper rejected) /
// verifyImportedLogByReplay (re-run from seed) / downloadDuelLog (local Blob, no network).
'use strict';
function exportDuelLogJSON(log) { return JSON.stringify(log, null, 2); }
function importDuelLogJSON(text) { // parse + shape-check + hash-check; throws readable reason
  let log;
  try { log = JSON.parse(text); } catch (e) { throw new Error('Not valid JSON: ' + e.message); }
  if (!log || (log.format !== 'botarena-duel-log/v2' && log.format !== 'botarena-duel-log/v1'))
    throw new Error('Missing format "botarena-duel-log/v2".');
  if (!Array.isArray(log.orders) || log.orders.length !== 30) throw new Error('Log must carry exactly 30 orders.');
  if (!Array.isArray(log.legs) || log.legs.length !== 2) throw new Error('Log must carry both seat-swapped legs.');
  for (const leg of log.legs) if (!Array.isArray(leg.rows) || leg.rows.length !== 30)
    throw new Error('Each leg must carry 30 order rows.');
  for (const o of log.orders)
    if (!(o.size >= 1 && o.size <= 5 && o.ceiling >= 8 && o.ceiling <= 28))
      throw new Error('Order #' + o.index + ' breaks the rules (size 1–5, ceiling 8–28).');
  const claimed = log.hash, copy = Object.assign({}, log); delete copy.hash;
  const recomputed = hashDuelLog(copy);
  if (claimed !== recomputed)
    throw new Error('Hash mismatch: log says #' + claimed + ', contents hash to #' + recomputed + '.');
  return log;
}
function verifyImportedLogByReplay(log) { // strongest check: re-run from seed, compare hash
  const fresh = runDuel(botById(log.bots.X), botById(log.bots.Y), log.seed);
  return { matches: fresh.hash === log.hash, freshHash: fresh.hash, importedHash: log.hash };
}
function downloadTextFile(filename, text) { // local Blob download — no network request
  const blob = new Blob([text], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function downloadDuelLog(log) {
  downloadTextFile('botarena-duel-seed-' + log.seed + '-' + log.hash + '.json', exportDuelLogJSON(log));
}
