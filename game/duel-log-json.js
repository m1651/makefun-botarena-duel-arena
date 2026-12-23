// Duel-log JSON export and import.
//
// Export turns a finished duel into a self-contained JSON document: seed,
// both bots, the 30 orders, every bid and outcome in both playings, totals
// and the log hash. Import reads such a document back, checks it really is
// a BotArena log, re-runs the duel from its seed when both bots are known,
// and verifies the hash — so an imported log that was edited by hand is
// caught instead of silently replayed as truth. The replay screen then
// steps through the imported duel order by order.
(function (global) {
  'use strict';

  var BotArena = global.BotArena = global.BotArena || {};
  var engine = BotArena.engine;

  // Serialize a duel log for copying, saving or sending to another developer.
  function exportDuelLogJson(log) {
    return JSON.stringify(log, null, 2);
  }

  // Parse and validate an exported duel log. Returns
  // { ok: true, log, verified, note } or { ok: false, error }.
  // "verified" means re-running seed + bots reproduced the identical hash.
  function importDuelLogJson(text) {
    var parsed;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      return { ok: false, error: 'Not valid JSON: ' + err.message };
    }
    var problem = validateDuelLogShape(parsed);
    if (problem) return { ok: false, error: problem };

    var botA = BotArena.bots.getBot(parsed.botA.id);
    var botB = BotArena.bots.getBot(parsed.botB.id);
    if (botA && botB) {
      var rerun = engine.runDuel(botA, botB, parsed.seed);
      if (rerun.hash === parsed.hash) {
        return {
          ok: true, log: rerun, verified: true,
          note: 'Verified: seed + bots re-ran to the identical log hash ' + rerun.hash + '.'
        };
      }
      return {
        ok: false,
        error: 'Hash mismatch: the imported log claims ' + parsed.hash +
          ' but seed ' + parsed.seed + ' with these bots produces ' + rerun.hash +
          '. The log was edited or comes from different bot versions.'
      };
    }
    // Unknown bots (e.g. a colleague's custom bot): the log still replays
    // from its recorded bids, it just cannot be re-derived from the seed.
    var recomputed = engine.hashDuelLog(parsed);
    if (recomputed !== parsed.hash) {
      return { ok: false, error: 'Hash mismatch inside the log itself; it may be corrupted.' };
    }
    return {
      ok: true, log: parsed, verified: false,
      note: 'Imported as recorded (bots not built in, so the seed could not be re-run; internal hash checks out).'
    };
  }

  // Structural checks before trusting an imported document: right app, a
  // numeric seed, two named bots, 30 orders, two playings of 30 entries.
  function validateDuelLogShape(log) {
    if (!log || typeof log !== 'object') return 'The document is not a duel log object.';
    if (log.app !== 'BotArena') return 'Missing "app": "BotArena" — not a BotArena duel log.';
    if (typeof log.seed !== 'number' || log.seed < 0) return 'The log has no valid numeric seed.';
    if (!log.botA || !log.botA.id || !log.botB || !log.botB.id) return 'The log does not name both bots.';
    if (!Array.isArray(log.orders) || log.orders.length !== engine.ORDERS_PER_DUEL) {
      return 'The log must contain exactly ' + engine.ORDERS_PER_DUEL + ' orders.';
    }
    if (!Array.isArray(log.playings) || log.playings.length !== 2) {
      return 'The log must contain both playings (seats swapped).';
    }
    for (var i = 0; i < 2; i++) {
      var playing = log.playings[i];
      if (!playing || !Array.isArray(playing.entries) ||
          playing.entries.length !== engine.ORDERS_PER_DUEL) {
        return 'Playing ' + (i + 1) + ' must contain ' + engine.ORDERS_PER_DUEL + ' order entries.';
      }
    }
    if (!log.totals || typeof log.totals.botA !== 'number' || typeof log.totals.botB !== 'number') {
      return 'The log has no numeric totals.';
    }
    if (typeof log.hash !== 'string' || log.hash.length === 0) return 'The log has no hash.';
    return null;
  }

  BotArena.duelLogJson = {
    exportDuelLogJson: exportDuelLogJson,
    importDuelLogJson: importDuelLogJson,
    validateDuelLogShape: validateDuelLogShape
  };
})(typeof window !== 'undefined' ? window : globalThis);
