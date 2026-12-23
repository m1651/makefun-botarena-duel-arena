// The built-in reference bots. All four strategies from the brief, plus a
// second version of Taktik so version comparison has something real to
// compare. Every bot is deterministic: same visible state, same bid, with
// seeded chance only through visibleState.random.
//
//   Sprint      bids just above cost to win volume
//   Marge       bids for margin, taking a share of the headroom
//   Taktik v1   adapts its margin to capacity left vs orders left
//   Taktik v2   v1 plus endgame urgency and size-aware reserve keeping
//   Zufall-fix  seeded pseudo-random bids (fixed by the duel seed)
(function (global) {
  'use strict';

  var BotArena = global.BotArena = global.BotArena || {};
  var bots = BotArena.bots;

  // Sprint: the volume player. Always a near-floor bid — cost + 2, or
  // cost + 3 on big orders where two points is thin pay for 4-5 units of
  // capacity. It wins most orders it contests and earns little on each, so
  // it lives or dies by how much capacity it can spend.
  function sprintDecideBid(state) {
    if (state.capacityLeft < state.orderSize) return null;
    var margin = state.orderSize >= 4 ? 3 : 2;
    return bots.clampBid(state.cost + margin, state);
  }

  // Marge: the margin player. It asks for a solid share of the headroom
  // between cost and ceiling and passes thin orders entirely, saving its
  // 24 units for orders that pay properly. It wins less often than Sprint
  // but keeps far more points per unit spent.
  function margeDecideBid(state) {
    if (state.capacityLeft < state.orderSize) return null;
    var headroom = bots.bidHeadroom(state);
    if (headroom < 4) return null; // not worth the capacity
    var margin = Math.max(3, Math.round(headroom * 0.55));
    return bots.clampBid(state.cost + margin, state);
  }

  // Taktik v1: the adaptive player. It watches the ratio of capacity left
  // to orders left. Capacity-rich late in a playing, it drops its margin
  // to spend units before they expire worthless; capacity-poor, it raises
  // the margin and lets cheap orders go.
  function taktikV1DecideBid(state) {
    if (state.capacityLeft < state.orderSize) return null;
    var headroom = bots.bidHeadroom(state);
    if (headroom < 1) return null;
    var capacityPerOrder = state.capacityLeft / Math.max(1, state.ordersLeft);
    var margin;
    if (capacityPerOrder >= 1.6) margin = 1;                    // spend it or lose it
    else if (capacityPerOrder >= 1.0) margin = Math.max(2, Math.round(headroom * 0.3));
    else if (capacityPerOrder >= 0.6) margin = Math.max(3, Math.round(headroom * 0.45));
    else margin = Math.max(4, Math.round(headroom * 0.6));      // scarce: be picky
    if (margin > headroom) return null;
    return bots.clampBid(state.cost + margin, state);
  }

  // Taktik v2: v1 reworked after watching its replays. Three changes:
  //  1. Endgame urgency is explicit — in the last 6 orders any capacity
  //     that cannot plausibly be spent later is bid away at cost + 1.
  //  2. Early on it keeps a reserve for large orders: small orders must
  //     pay a better margin while more than half the playing remains.
  //  3. It prices per unit, not per order, so a 5-unit order must earn
  //     proportionally more than a 1-unit order to be worth contesting.
  function taktikV2DecideBid(state) {
    if (state.capacityLeft < state.orderSize) return null;
    var headroom = bots.bidHeadroom(state);
    if (headroom < 1) return null;

    var ordersAfterThis = state.ordersLeft - 1;
    // Capacity that would still be stranded even if every later order were
    // won at average size: bid it away now at the floor.
    var spendableLater = ordersAfterThis * 3;
    if (state.capacityLeft - state.orderSize > spendableLater && state.ordersLeft <= 8) {
      return bots.clampBid(state.cost + 1, state);
    }

    var capacityPerOrder = state.capacityLeft / Math.max(1, state.ordersLeft);
    var marginPerUnit;
    if (capacityPerOrder >= 1.8) marginPerUnit = 0.8;
    else if (capacityPerOrder >= 1.2) marginPerUnit = 1.3;
    else if (capacityPerOrder >= 0.8) marginPerUnit = 1.9;
    else marginPerUnit = 2.6;

    // Reserve keeping: early small orders pay extra or are skipped.
    if (state.orderIndex < 12 && state.orderSize <= 2 && capacityPerOrder < 1.2) {
      marginPerUnit += 0.7;
    }

    var margin = Math.max(1, Math.round(marginPerUnit * state.orderSize));
    if (margin > headroom) {
      // Only contest at the ceiling when capacity is plentiful.
      if (capacityPerOrder < 1.0) return null;
      margin = headroom;
    }
    return bots.clampBid(state.cost + margin, state);
  }

  // Zufall-fix: seeded pseudo-random. "Fix" because the randomness is fixed
  // by the duel seed through state.random — replaying the seed reproduces
  // every coin flip. It passes about one order in seven and otherwise bids
  // a random margin inside the headroom. A useful unpredictable opponent
  // for testing whether a strategy is robust or just tuned to one rival.
  function zufallFixDecideBid(state) {
    if (state.capacityLeft < state.orderSize) return null;
    var headroom = bots.bidHeadroom(state);
    if (headroom < 1) return null;
    if (state.random < 0.14) return null;
    var margin = 1 + Math.floor(state.random * headroom);
    return bots.clampBid(state.cost + margin, state);
  }

  bots.registerBot({
    id: 'sprint',
    name: 'Sprint',
    version: 'v1',
    description: 'Bids just above cost to win volume; earns little per order.',
    decideBid: sprintDecideBid
  });
  bots.registerBot({
    id: 'marge',
    name: 'Marge',
    version: 'v1',
    description: 'Bids for margin and passes thin orders; fewer, richer wins.',
    decideBid: margeDecideBid
  });
  bots.registerBot({
    id: 'taktik-v1',
    name: 'Taktik',
    version: 'v1',
    description: 'Adapts its margin to capacity left versus orders left.',
    decideBid: taktikV1DecideBid
  });
  bots.registerBot({
    id: 'taktik-v2',
    name: 'Taktik',
    version: 'v2',
    description: 'Taktik reworked: endgame urgency, reserve keeping, per-unit pricing.',
    decideBid: taktikV2DecideBid
  });
  bots.registerBot({
    id: 'zufall-fix',
    name: 'Zufall-fix',
    version: 'v1',
    description: 'Seeded pseudo-random bids; fixed and replayable by the duel seed.',
    decideBid: zufallFixDecideBid
  });
})(typeof window !== 'undefined' ? window : globalThis);
