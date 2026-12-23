// The BotArena bot interface: what a bot is, and how to register one.
//
// A bot is a plain JavaScript object with one function:
//
//   {
//     id: 'my-bot',              // stable, unique, lowercase-with-dashes
//     name: 'My Bot',            // shown on every screen
//     version: 'v1',             // shown in version comparison
//     description: 'One line about the strategy.',
//     decideBid: function (visibleState) {
//       // Return a whole-number bid, or null to pass.
//     }
//   }
//
// visibleState is everything a bot may see on one order — never the
// opponent's hidden bid:
//
//   seed          the duel seed (the same seed always replays identically)
//   playing       1 or 2; the seats swap between the two playings
//   seat          'A' or 'B', this bot's seat in this playing
//   orderIndex    0..29, which of the 30 orders this is
//   ordersTotal   30
//   ordersLeft    orders remaining including this one
//   orderSize     capacity units this order needs (1..5)
//   priceCeiling  most points this order can pay (8..28)
//   costPerUnit   3 points per capacity unit
//   cost          orderSize * costPerUnit — a bid must be above this
//   capacityLeft  own capacity units remaining (starts at 24 per playing)
//   scoreSoFar    own points earned so far in this playing
//   random        a seeded value in [0, 1) for this exact decision; using
//                 it keeps a chance-based bot perfectly replayable
//
// A returned bid counts only when it is a whole number, above cost, at or
// below the price ceiling, and the bot still has capacityLeft >= orderSize.
// Anything else is recorded in the duel log as an invalid bid (or a pass)
// and the order can go to the opponent or to nobody. Bots must be
// deterministic: same visibleState, same answer. Math.random() would break
// replay, so use visibleState.random for seeded chance instead.
//
// To add a bot: write the object above in builtin-bots.js (or a new file
// loaded after this one) and call BotArena.bots.registerBot(myBot). It then
// appears in the arena pickers, the leaderboard and version comparison.
(function (global) {
  'use strict';

  var BotArena = global.BotArena = global.BotArena || {};

  var registry = {};   // id -> bot
  var order = [];      // ids in registration order, for stable pickers

  // Register a bot so every screen can offer it. Throws on a malformed bot,
  // because a silent half-registered bot is worse than a loud error while
  // developing. (During a duel the engine itself never throws on a bot.)
  function registerBot(bot) {
    if (!bot || typeof bot.id !== 'string' || bot.id.length === 0) {
      throw new Error('registerBot: a bot needs a non-empty string id');
    }
    if (typeof bot.decideBid !== 'function') {
      throw new Error('registerBot: bot "' + bot.id + '" needs decideBid(visibleState)');
    }
    if (!registry[bot.id]) order.push(bot.id);
    registry[bot.id] = {
      id: bot.id,
      name: bot.name || bot.id,
      version: bot.version || 'v1',
      description: bot.description || '',
      decideBid: bot.decideBid
    };
    return registry[bot.id];
  }

  function getBot(botId) {
    return registry[botId] || null;
  }

  function listBots() {
    return order.map(function (id) { return registry[id]; });
  }

  // The highest bid that could still be valid, and the lowest. Handy when
  // writing a bot: clampBid keeps a strategy inside the valid window.
  function lowestValidBid(visibleState) {
    return visibleState.cost + 1;
  }

  function clampBid(bid, visibleState) {
    if (visibleState.capacityLeft < visibleState.orderSize) return null;
    var low = lowestValidBid(visibleState);
    if (low > visibleState.priceCeiling) return null; // no valid bid exists
    return Math.max(low, Math.min(visibleState.priceCeiling, Math.round(bid)));
  }

  // Headroom: how many points sit between cost and ceiling on this order.
  // Zero or negative means even the lowest valid bid is above the ceiling.
  function bidHeadroom(visibleState) {
    return visibleState.priceCeiling - visibleState.cost;
  }

  BotArena.bots = {
    registerBot: registerBot,
    getBot: getBot,
    listBots: listBots,
    lowestValidBid: lowestValidBid,
    clampBid: clampBid,
    bidHeadroom: bidHeadroom
  };
})(typeof window !== 'undefined' ? window : globalThis);
