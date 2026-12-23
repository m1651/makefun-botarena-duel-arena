// BotArena duel engine: the sealed-bid delivery-order rules, exactly as briefed.
//
// A duel is 30 delivery orders. Each order needs 1 to 5 capacity units and
// pays at most 8 to 28 points (its price ceiling). Each bot starts each
// playing with 24 capacity units. On every order both bots see the order
// size, the price ceiling and their own remaining capacity, then each hands
// in one hidden whole-number bid, or passes. A bid is valid only above the
// bot's cost (3 points per capacity unit), not above the ceiling, and with
// enough capacity left. The lowest valid bid wins; on equal bids Seat A (the
// first seat of the playing) has fixed priority. The winner spends the
// capacity and earns its bid minus its cost. An order with no valid bid goes
// to nobody. The same 30 orders are then played again with the seats swapped
// and both bots back at 24 units; the higher total score wins the duel and
// equal totals are a draw.
//
// Everything here is deterministic: the order sequence comes from a seeded
// PRNG (mulberry32), so the same seed and the same two bots always produce
// exactly the same duel log, byte for byte.
(function (global) {
  'use strict';

  var BotArena = global.BotArena = global.BotArena || {};

  // ---- The fixed numbers of the discipline --------------------------------
  var ORDERS_PER_DUEL = 30;      // delivery orders in one sequence
  var START_CAPACITY = 24;       // capacity units per bot, per playing
  var COST_PER_UNIT = 3;         // points of cost per capacity unit
  var MIN_ORDER_SIZE = 1;        // capacity units, smallest order
  var MAX_ORDER_SIZE = 5;        // capacity units, largest order
  var MIN_CEILING = 8;           // points, lowest price ceiling
  var MAX_CEILING = 28;          // points, highest price ceiling
  var SEAT_PRIORITY = 'A';       // fixed tie-break: Seat A wins equal bids

  // ---- Seeded randomness ---------------------------------------------------

  // mulberry32: a tiny, fast, well-distributed 32-bit seeded PRNG. The same
  // seed always yields the same stream, in every browser and in Node.
  function mulberry32(seed) {
    var state = seed >>> 0;
    return function nextRandom() {
      state = (state + 0x6D2B79F5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // A stable 32-bit string hash (FNV-1a), used for the duel-log hash and for
  // deriving per-decision random values for bots that want seeded chance.
  function fnv1aHash(text, seed) {
    var hash = (seed === undefined ? 0x811c9dc5 : seed) >>> 0;
    for (var i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i) & 0xff;
      hash = Math.imul(hash, 0x01000193) >>> 0;
      // Fold the high byte in too, so non-ASCII names still mix well.
      hash ^= (text.charCodeAt(i) >> 8) & 0xff;
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }

  // The deterministic "coin" a bot may use on one decision: a value in
  // [0, 1) derived only from the duel seed, the playing, the order index
  // and the bot's own id. It does not depend on call order, so replays and
  // re-runs always agree.
  function decisionRandom(seed, playing, orderIndex, botId) {
    var key = seed + '|' + playing + '|' + orderIndex + '|' + botId;
    return mulberry32(fnv1aHash(key))();
  }

  // ---- Order sequence -------------------------------------------------------

  // The 30 orders of a duel, generated from the seed alone. Size first, then
  // ceiling, order by order; this exact draw order is part of the format, so
  // a seed means the same sequence forever.
  function generateOrders(seed) {
    var random = mulberry32(seed >>> 0);
    var orders = [];
    for (var i = 0; i < ORDERS_PER_DUEL; i++) {
      var size = MIN_ORDER_SIZE + Math.floor(random() * (MAX_ORDER_SIZE - MIN_ORDER_SIZE + 1));
      var ceiling = MIN_CEILING + Math.floor(random() * (MAX_CEILING - MIN_CEILING + 1));
      orders.push({ index: i, size: size, ceiling: ceiling, cost: size * COST_PER_UNIT });
    }
    return orders;
  }

  // ---- Bid validation --------------------------------------------------------

  // Why a bid does not count, or null when it is valid. Passing (null) is
  // reported separately by the caller; it is a choice, not an error.
  // Reasons: 'not-whole' | 'at-or-below-cost' | 'above-ceiling' | 'no-capacity'
  function invalidBidReason(bid, order, capacityLeft) {
    if (typeof bid !== 'number' || !isFinite(bid) || Math.floor(bid) !== bid) return 'not-whole';
    if (capacityLeft < order.size) return 'no-capacity';
    if (bid <= order.cost) return 'at-or-below-cost';
    if (bid > order.ceiling) return 'above-ceiling';
    return null;
  }

  function describeInvalidReason(reason, order) {
    if (reason === 'at-or-below-cost') return 'invalid: bid \u2264 cost (' + order.cost + ')';
    if (reason === 'above-ceiling') return 'invalid: bid > ceiling (' + order.ceiling + ')';
    if (reason === 'no-capacity') return 'invalid: not enough capacity for ' + order.size + ' units';
    if (reason === 'not-whole') return 'invalid: bid is not a whole number';
    return 'invalid';
  }

  // ---- Playing one sequence ---------------------------------------------------

  // The visible state handed to a bot for one decision. This is the whole
  // bot interface: a bot sees its own capacity and score, the order, and how
  // much of the playing is left. It never sees the opponent's bid.
  function makeVisibleState(context) {
    return {
      seed: context.seed,
      playing: context.playing,               // 1 or 2 (seats swap in 2)
      seat: context.seat,                     // 'A' or 'B' this playing
      orderIndex: context.order.index,        // 0..29
      ordersTotal: ORDERS_PER_DUEL,
      ordersLeft: ORDERS_PER_DUEL - context.order.index, // including this one
      orderSize: context.order.size,          // capacity units needed
      priceCeiling: context.order.ceiling,    // most points the order pays
      costPerUnit: COST_PER_UNIT,
      cost: context.order.cost,               // orderSize * costPerUnit
      capacityLeft: context.capacityLeft,     // own units remaining
      scoreSoFar: context.scoreSoFar,         // own points this playing
      random: decisionRandom(context.seed, context.playing, context.order.index, context.botId)
    };
  }

  // Ask one bot for its bid. A bot returns a whole-number bid, or null (also
  // undefined / 'pass') to pass. A bot that throws is treated as passing, so
  // one broken bot can never stall a duel; the log records the pass.
  function askBotForBid(bot, visibleState) {
    var answer;
    try {
      answer = bot.decideBid(visibleState);
    } catch (err) {
      return null;
    }
    if (answer === null || answer === undefined || answer === 'pass') return null;
    return answer;
  }

  // Play the 30 orders once, with seatA in Seat A and seatB in Seat B.
  // Returns one log entry per order plus the playing's scores.
  function playOnePlaying(orders, seatA, seatB, seed, playing) {
    var capacity = { A: START_CAPACITY, B: START_CAPACITY };
    var score = { A: 0, B: 0 };
    var entries = [];

    for (var i = 0; i < orders.length; i++) {
      var order = orders[i];
      var bidA = askBotForBid(seatA, makeVisibleState({
        seed: seed, playing: playing, seat: 'A', order: order,
        capacityLeft: capacity.A, scoreSoFar: score.A, botId: seatA.id
      }));
      var bidB = askBotForBid(seatB, makeVisibleState({
        seed: seed, playing: playing, seat: 'B', order: order,
        capacityLeft: capacity.B, scoreSoFar: score.B, botId: seatB.id
      }));

      var reasonA = bidA === null ? 'passed' : invalidBidReason(bidA, order, capacity.A);
      var reasonB = bidB === null ? 'passed' : invalidBidReason(bidB, order, capacity.B);
      var validA = reasonA === null;
      var validB = reasonB === null;

      // Lowest valid bid wins; equal valid bids go to the priority seat.
      var winnerSeat = null;
      if (validA && validB) {
        if (bidA < bidB) winnerSeat = 'A';
        else if (bidB < bidA) winnerSeat = 'B';
        else winnerSeat = SEAT_PRIORITY;
      } else if (validA) {
        winnerSeat = 'A';
      } else if (validB) {
        winnerSeat = 'B';
      }

      var earned = 0;
      if (winnerSeat !== null) {
        var winningBid = winnerSeat === 'A' ? bidA : bidB;
        earned = winningBid - order.cost;
        capacity[winnerSeat] -= order.size;
        score[winnerSeat] += earned;
      }

      entries.push({
        playing: playing,
        order: order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost: order.cost,
        bidA: bidA,
        bidB: bidB,
        validA: validA,
        validB: validB,
        reasonA: reasonA,   // null when valid, else 'passed' or an invalid reason
        reasonB: reasonB,
        winnerSeat: winnerSeat,
        winnerBotId: winnerSeat === 'A' ? seatA.id : winnerSeat === 'B' ? seatB.id : null,
        earned: earned,
        capacityA: capacity.A,   // after this order
        capacityB: capacity.B,
        scoreA: score.A,         // running score this playing, after this order
        scoreB: score.B
      });
    }

    return { entries: entries, scoreA: score.A, scoreB: score.B };
  }

  // ---- The full duel -----------------------------------------------------------

  // Run a whole duel: the seeded 30 orders played twice, seats swapped, each
  // bot restarting at 24 capacity units in the second playing. The returned
  // log is the complete, exportable record of the duel.
  function runDuel(botA, botB, seed) {
    seed = seed >>> 0;
    var orders = generateOrders(seed);
    var first = playOnePlaying(orders, botA, botB, seed, 1);
    var second = playOnePlaying(orders, botB, botA, seed, 2); // seats swapped

    // Totals are per bot, across both playings. In playing 2 botA sat in
    // Seat B, so its score there is second.scoreB.
    var totalA = first.scoreA + second.scoreB;
    var totalB = first.scoreB + second.scoreA;
    var winnerBotId = totalA > totalB ? botA.id : totalB > totalA ? botB.id : null;

    var log = {
      app: 'BotArena',
      logVersion: 1,
      seed: seed,
      seatPriority: SEAT_PRIORITY,
      ordersPerDuel: ORDERS_PER_DUEL,
      startCapacity: START_CAPACITY,
      costPerUnit: COST_PER_UNIT,
      botA: { id: botA.id, name: botA.name },
      botB: { id: botB.id, name: botB.name },
      orders: orders,
      playings: [
        { playing: 1, seatA: botA.id, seatB: botB.id, entries: first.entries },
        { playing: 2, seatA: botB.id, seatB: botA.id, entries: second.entries }
      ],
      playingScores: [
        { playing: 1, scoreA: first.scoreA, scoreB: first.scoreB },
        { playing: 2, scoreA: second.scoreA, scoreB: second.scoreB }
      ],
      totals: { botA: totalA, botB: totalB },
      winnerBotId: winnerBotId,   // null means a draw
      result: winnerBotId === null ? 'draw' : 'win'
    };
    log.hash = hashDuelLog(log);
    return log;
  }

  // A short, stable fingerprint of a duel log: two FNV-1a passes over the
  // canonical JSON of everything that defines the duel (seed, bots, orders,
  // every bid and outcome, totals). Shown large on the arena and replay
  // screens so two people can check they are looking at the same duel.
  function hashDuelLog(log) {
    var canonical = JSON.stringify({
      seed: log.seed,
      botA: log.botA.id,
      botB: log.botB.id,
      orders: log.orders,
      playings: log.playings,
      totals: log.totals,
      winnerBotId: log.winnerBotId
    });
    var h1 = fnv1aHash(canonical, 0x811c9dc5);
    var h2 = fnv1aHash(canonical, 0x01000193 ^ 0x9e3779b9);
    return ('0000000' + h1.toString(16)).slice(-8) + ('0000' + h2.toString(16)).slice(-4);
  }

  // ---- Explaining an outcome -----------------------------------------------------

  // One plain sentence for why an order ended the way it did. This is what
  // the replay screen shows at every step: lower bid, tie to seat priority,
  // the other bid invalid, or nobody took the order.
  function explainOrderOutcome(entry, seatAName, seatBName) {
    var nameOf = function (seat) { return seat === 'A' ? seatAName : seatBName; };
    if (entry.winnerSeat === null) {
      if (entry.reasonA === 'passed' && entry.reasonB === 'passed') {
        return 'Both bots passed \u2014 order goes to nobody.';
      }
      var parts = [];
      if (entry.reasonA !== null) parts.push(seatAName + ' ' + sideOutcome(entry.reasonA, entry));
      if (entry.reasonB !== null) parts.push(seatBName + ' ' + sideOutcome(entry.reasonB, entry));
      return 'No valid bid (' + parts.join('; ') + ') \u2014 order goes to nobody.';
    }
    var winner = entry.winnerSeat;
    var loser = winner === 'A' ? 'B' : 'A';
    var winnerBid = winner === 'A' ? entry.bidA : entry.bidB;
    var loserBid = loser === 'A' ? entry.bidA : entry.bidB;
    var loserReason = loser === 'A' ? entry.reasonA : entry.reasonB;
    var head = nameOf(winner) + ' wins with ' + winnerBid +
      ' (earns ' + entry.earned + ' = bid \u2212 cost ' + entry.cost + '): ';
    if (loserReason === 'passed') return head + nameOf(loser) + ' passed.';
    if (loserReason !== null) {
      return head + nameOf(loser) + '\u2019s bid ' + loserBid + ' was ' +
        describeInvalidReason(loserReason, entry) + '.';
    }
    if (winnerBid === loserBid) {
      return head + 'equal bids ' + winnerBid + ' = ' + loserBid +
        ', tie goes to Seat ' + SEAT_PRIORITY + ' by fixed seat priority.';
    }
    return head + 'lower bid, ' + winnerBid + ' < ' + loserBid + '.';
  }

  function sideOutcome(reason, entry) {
    if (reason === 'passed') return 'passed';
    return describeInvalidReason(reason, entry);
  }

  // Flatten a duel log into the 60 steps the arena and replay step through:
  // playing 1 orders 1..30, then playing 2 orders 1..30, each step carrying
  // the running duel totals (per bot) after that order.
  function flattenDuelSteps(log) {
    var steps = [];
    var running = { botA: 0, botB: 0 };
    log.playings.forEach(function (playing) {
      playing.entries.forEach(function (entry) {
        if (entry.winnerBotId === log.botA.id) running.botA += entry.earned;
        else if (entry.winnerBotId === log.botB.id) running.botB += entry.earned;
        steps.push({
          step: steps.length,               // 0..59
          playing: entry.playing,
          order: entry.order,
          entry: entry,
          seatAId: playing.seatA,
          seatBId: playing.seatB,
          totalA: running.botA,             // duel total for botA after this step
          totalB: running.botB
        });
      });
    });
    return steps;
  }

  BotArena.engine = {
    ORDERS_PER_DUEL: ORDERS_PER_DUEL,
    START_CAPACITY: START_CAPACITY,
    COST_PER_UNIT: COST_PER_UNIT,
    MIN_ORDER_SIZE: MIN_ORDER_SIZE,
    MAX_ORDER_SIZE: MAX_ORDER_SIZE,
    MIN_CEILING: MIN_CEILING,
    MAX_CEILING: MAX_CEILING,
    SEAT_PRIORITY: SEAT_PRIORITY,
    mulberry32: mulberry32,
    fnv1aHash: fnv1aHash,
    decisionRandom: decisionRandom,
    generateOrders: generateOrders,
    invalidBidReason: invalidBidReason,
    describeInvalidReason: describeInvalidReason,
    makeVisibleState: makeVisibleState,
    playOnePlaying: playOnePlaying,
    runDuel: runDuel,
    hashDuelLog: hashDuelLog,
    explainOrderOutcome: explainOrderOutcome,
    flattenDuelSteps: flattenDuelSteps
  };
})(typeof window !== 'undefined' ? window : globalThis);
