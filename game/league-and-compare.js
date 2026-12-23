// League and version comparison: the two batch views over the duel engine.
//
// roundRobinLeaderboard plays every built-in bot against every other, each
// pair in both seat orders, and ranks them by league points (3 for a duel
// win, 1 for a draw, 0 for a loss), then average score.
//
// compareBotVersions runs version X and version Y of a bot against the same
// opponents on the same seeds and lists every order whose result changed —
// the exact orders a developer replays to see what their change did.
(function (global) {
  'use strict';

  var BotArena = global.BotArena = global.BotArena || {};
  var engine = BotArena.engine;

  var LEAGUE_POINTS_WIN = 3;
  var LEAGUE_POINTS_DRAW = 1;

  // Round-robin over the given bots. Each unordered pair duels twice: once
  // with the first bot named as bot A, once swapped, on neighbouring seeds
  // derived from baseSeed — so the whole table is reproducible from the one
  // seed shown on screen. (Inside each duel the seats already swap between
  // the two playings; the pair of duels also swaps who is "bot A" overall
  // and gives each pairing two different order sequences.)
  function roundRobinLeaderboard(botList, baseSeed) {
    var table = {};
    botList.forEach(function (bot) {
      table[bot.id] = {
        bot: bot, played: 0, won: 0, drawn: 0, lost: 0,
        points: 0, scoreFor: 0, scoreAgainst: 0
      };
    });
    var duels = [];
    var pairIndex = 0;
    for (var i = 0; i < botList.length; i++) {
      for (var j = i + 1; j < botList.length; j++) {
        var home = botList[i];
        var away = botList[j];
        var legs = [
          engine.runDuel(home, away, (baseSeed + pairIndex * 2) >>> 0),
          engine.runDuel(away, home, (baseSeed + pairIndex * 2 + 1) >>> 0)
        ];
        legs.forEach(function (log) {
          duels.push(log);
          recordDuelResult(table, log);
        });
        pairIndex++;
      }
    }
    var rows = botList.map(function (bot) {
      var row = table[bot.id];
      row.averageScore = row.played ? row.scoreFor / row.played : 0;
      row.scoreDifference = row.scoreFor - row.scoreAgainst;
      return row;
    });
    rows.sort(function (a, b) {
      return b.points - a.points ||
        b.averageScore - a.averageScore ||
        b.scoreDifference - a.scoreDifference ||
        (a.bot.id < b.bot.id ? -1 : 1);
    });
    return { baseSeed: baseSeed >>> 0, rows: rows, duels: duels };
  }

  function recordDuelResult(table, log) {
    var rowA = table[log.botA.id];
    var rowB = table[log.botB.id];
    rowA.played++; rowB.played++;
    rowA.scoreFor += log.totals.botA; rowA.scoreAgainst += log.totals.botB;
    rowB.scoreFor += log.totals.botB; rowB.scoreAgainst += log.totals.botA;
    if (log.winnerBotId === null) {
      rowA.drawn++; rowB.drawn++;
      rowA.points += LEAGUE_POINTS_DRAW; rowB.points += LEAGUE_POINTS_DRAW;
    } else if (log.winnerBotId === log.botA.id) {
      rowA.won++; rowB.lost++; rowA.points += LEAGUE_POINTS_WIN;
    } else {
      rowB.won++; rowA.lost++; rowB.points += LEAGUE_POINTS_WIN;
    }
  }

  // Version X vs version Y against the same opponents on the same seeds.
  // For every opponent and seed both versions duel that opponent from the
  // same seat assignment; then the two logs are compared order by order and
  // every order where the version bot's outcome changed is listed.
  function compareBotVersions(versionX, versionY, opponents, seeds) {
    var matchups = [];
    var changedOrders = [];
    var summary = {
      x: emptyVersionSummary(versionX),
      y: emptyVersionSummary(versionY)
    };

    opponents.forEach(function (opponent) {
      seeds.forEach(function (seed) {
        var logX = engine.runDuel(versionX, opponent, seed);
        var logY = engine.runDuel(versionY, opponent, seed);
        matchups.push({ opponent: opponent, seed: seed, logX: logX, logY: logY });
        addToVersionSummary(summary.x, logX);
        addToVersionSummary(summary.y, logY);
        collectChangedOrders(changedOrders, opponent, seed, logX, logY);
      });
    });

    return {
      versionX: versionX,
      versionY: versionY,
      opponents: opponents,
      seeds: seeds,
      matchups: matchups,
      changedOrders: changedOrders,
      summaryX: summary.x,
      summaryY: summary.y,
      scoreDifference: summary.y.totalScore - summary.x.totalScore,
      pointsDifference: summary.y.points - summary.x.points
    };
  }

  function emptyVersionSummary(bot) {
    return { bot: bot, played: 0, won: 0, drawn: 0, lost: 0, points: 0, totalScore: 0 };
  }

  function addToVersionSummary(summary, log) {
    summary.played++;
    summary.totalScore += log.totals.botA; // the version bot is always bot A here
    if (log.winnerBotId === null) { summary.drawn++; summary.points += LEAGUE_POINTS_DRAW; }
    else if (log.winnerBotId === log.botA.id) { summary.won++; summary.points += LEAGUE_POINTS_WIN; }
    else { summary.lost++; }
  }

  // Walk both logs in lockstep (same orders, same seats) and record each
  // order where the version bot's fate differed: won it under one version
  // and not the other, or earned a different number of points.
  function collectChangedOrders(out, opponent, seed, logX, logY) {
    for (var p = 0; p < 2; p++) {
      var entriesX = logX.playings[p].entries;
      var entriesY = logY.playings[p].entries;
      for (var i = 0; i < entriesX.length; i++) {
        var ex = entriesX[i];
        var ey = entriesY[i];
        var earnedX = ex.winnerBotId === logX.botA.id ? ex.earned : 0;
        var earnedY = ey.winnerBotId === logY.botA.id ? ey.earned : 0;
        var wonX = ex.winnerBotId === logX.botA.id;
        var wonY = ey.winnerBotId === logY.botA.id;
        if (wonX !== wonY || earnedX !== earnedY) {
          out.push({
            opponentName: opponent.name + ' ' + opponent.version,
            seed: seed,
            playing: p + 1,
            order: ex.order,
            size: ex.size,
            ceiling: ex.ceiling,
            cost: ex.cost,
            bidX: versionBotBid(ex, logX),
            bidY: versionBotBid(ey, logY),
            opponentBidX: opponentBid(ex, logX),
            opponentBidY: opponentBid(ey, logY),
            earnedX: earnedX,
            earnedY: earnedY,
            swing: earnedY - earnedX
          });
        }
      }
    }
  }

  // The version bot is bot A of the duel, but sits in Seat B in playing 2.
  function versionBotBid(entry, log) {
    return entry.playing === 1 ? entry.bidA : entry.bidB;
  }

  function opponentBid(entry, log) {
    return entry.playing === 1 ? entry.bidB : entry.bidA;
  }

  BotArena.league = {
    LEAGUE_POINTS_WIN: LEAGUE_POINTS_WIN,
    LEAGUE_POINTS_DRAW: LEAGUE_POINTS_DRAW,
    roundRobinLeaderboard: roundRobinLeaderboard,
    compareBotVersions: compareBotVersions
  };
})(typeof window !== 'undefined' ? window : globalThis);
