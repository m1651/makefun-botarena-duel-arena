// BotArena screens: arena (live duel), replay, leaderboard, version
// comparison and the developer page. Every number on every screen comes
// from the real duel engine — nothing here is hard-coded result data.
//
// A screen can be preset from the URL hash, which is also how the shipped
// screenshots were taken, e.g.:
//   index.html#arena&botA=sprint&botB=taktik-v2&seed=424242&step=39
//   index.html#replay&botA=marge&botB=zufall-fix&seed=424242&step=34
//   index.html#leaderboard&seed=1000
//   index.html#compare&x=taktik-v1&y=taktik-v2&seed=420685
(function (global) {
  'use strict';

  var BotArena = global.BotArena;
  var engine = BotArena.engine;
  var bots = BotArena.bots;

  function el(id) { return document.getElementById(id); }
  function esc(text) {
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function botLabel(bot) { return bot.name + ' ' + bot.version; }
  function bidText(bid) { return bid === null ? 'pass' : String(bid); }

  // ---- Screen navigation ----------------------------------------------------

  var screens = ['arena', 'replay', 'leaderboard', 'compare', 'developer'];
  function showScreen(name) {
    screens.forEach(function (screen) {
      el('screen-' + screen).classList.toggle('active', screen === name);
    });
    var buttons = el('main-nav').querySelectorAll('button');
    buttons.forEach(function (button) {
      button.classList.toggle('active', button.getAttribute('data-screen') === name);
    });
    // Re-render the duel views once visible so the replay table can scroll
    // its current order into view (it cannot measure itself while hidden).
    if (name === 'replay' && typeof replay !== 'undefined' && replay.log) replay.render();
    if (name === 'arena' && typeof arena !== 'undefined' && arena.log) arena.render();
  }
  el('main-nav').addEventListener('click', function (event) {
    var name = event.target.getAttribute('data-screen');
    if (name) showScreen(name);
  });

  // ---- Shared duel rendering --------------------------------------------------

  // Which bot sits in which seat at a step, and the names for explanations.
  function seatNames(log, step) {
    var nameById = {};
    nameById[log.botA.id] = log.botA.name + ' ' + versionOf(log.botA.id);
    nameById[log.botB.id] = log.botB.name + ' ' + versionOf(log.botB.id);
    return { seatA: nameById[step.seatAId], seatB: nameById[step.seatBId] };
  }
  function versionOf(botId) {
    var bot = bots.getBot(botId);
    return bot ? bot.version : '';
  }

  // State of one bot after `revealed` steps: capacity and playing score come
  // from the last revealed entry of the current playing; before any step of
  // a playing, capacity is the full 24.
  function botStateAt(log, steps, revealed, botId) {
    var total = revealed > 0
      ? (botId === log.botA.id ? steps[revealed - 1].totalA : steps[revealed - 1].totalB)
      : 0;
    var capacity = engine.START_CAPACITY;
    var playingScore = 0;
    var seat = '—';
    if (revealed > 0) {
      var step = steps[revealed - 1];
      var entry = step.entry;
      if (step.seatAId === botId) {
        seat = 'A'; capacity = entry.capacityA; playingScore = entry.scoreA;
      } else {
        seat = 'B'; capacity = entry.capacityB; playingScore = entry.scoreB;
      }
    } else {
      seat = botId === log.botA.id ? 'A' : 'B';
    }
    return { total: total, capacity: capacity, playingScore: playingScore, seat: seat };
  }

  function renderBotCard(cardEl, log, steps, revealed, botId, slot) {
    var bot = bots.getBot(botId);
    var name = bot ? botLabel(bot) : (botId === log.botA.id ? log.botA.name : log.botB.name);
    var state = botStateAt(log, steps, revealed, botId);
    var pct = Math.round(100 * state.capacity / engine.START_CAPACITY);
    cardEl.innerHTML =
      '<div class="seat">Seat ' + state.seat + ' this playing</div>' +
      '<div class="bot-name">' + esc(name) + '</div>' +
      '<div class="total">' + state.total + ' <span class="sub">duel points</span></div>' +
      '<div class="capbar"><div class="fill-' + slot + '" style="width:' + pct + '%"></div></div>' +
      '<div class="sub">Capacity left: <b>' + state.capacity + ' / ' + engine.START_CAPACITY +
      ' units</b> · this playing: ' + state.playingScore + ' pts</div>';
  }

  function verdictHtml(entry, seat) {
    var reason = seat === 'A' ? entry.reasonA : entry.reasonB;
    if (reason === null) {
      return entry.winnerSeat === seat
        ? '<div class="verdict ok">valid · wins +' + entry.earned + '</div>'
        : '<div class="verdict ok">valid bid</div>';
    }
    if (reason === 'passed') return '<div class="verdict pass">passed</div>';
    return '<div class="verdict bad">' + esc(engine.describeInvalidReason(reason, entry)) + '</div>';
  }

  function renderOrderCard(cardEl, log, steps, revealed) {
    if (revealed === 0) {
      cardEl.innerHTML = '<div class="ord-title">Ready</div>' +
        '<div class="ord-facts">30 orders · seats swap after order 30</div>' +
        '<div class="explain">Press Play or Step forward. Bids are hidden until ' +
        'both bots have handed theirs in.</div>';
      return;
    }
    var step = steps[revealed - 1];
    var entry = step.entry;
    var names = seatNames(log, step);
    var winClassA = entry.winnerSeat === 'A' ? (step.seatAId === log.botA.id ? ' win-a' : ' win-b') : '';
    var winClassB = entry.winnerSeat === 'B' ? (step.seatBId === log.botA.id ? ' win-a' : ' win-b') : '';
    cardEl.innerHTML =
      '<div class="ord-title">Playing ' + entry.playing + ' · Order ' + (entry.order + 1) + ' of 30</div>' +
      '<div class="ord-facts">Size ' + entry.size + ' units · ceiling ' + entry.ceiling +
      ' pts · cost ' + entry.cost + ' pts</div>' +
      '<div class="bids">' +
        '<div class="bid' + winClassA + '"><div class="who">Seat A · ' + esc(names.seatA) + '</div>' +
          '<div class="amt">' + bidText(entry.bidA) + '</div>' + verdictHtml(entry, 'A') + '</div>' +
        '<div class="bid' + winClassB + '"><div class="who">Seat B · ' + esc(names.seatB) + '</div>' +
          '<div class="amt">' + bidText(entry.bidB) + '</div>' + verdictHtml(entry, 'B') + '</div>' +
      '</div>' +
      '<div class="explain">' + esc(engine.explainOrderOutcome(entry, names.seatA, names.seatB)) + '</div>';
  }

  function stepLabelText(log, steps, revealed) {
    if (revealed === 0) return 'Step 0 / 60 · before order 1';
    var step = steps[revealed - 1];
    var text = 'Step ' + revealed + ' / 60 · Playing ' + step.playing +
      ' · Order ' + (step.order + 1) + ' of 30';
    if (revealed === 60) {
      text += ' · ' + (log.winnerBotId === null
        ? 'Draw ' + log.totals.botA + '–' + log.totals.botB
        : winnerName(log) + ' wins the duel ' +
          Math.max(log.totals.botA, log.totals.botB) + '–' +
          Math.min(log.totals.botA, log.totals.botB));
    }
    return text;
  }
  function winnerName(log) {
    var bot = bots.getBot(log.winnerBotId);
    if (bot) return botLabel(bot);
    return log.winnerBotId === log.botA.id ? log.botA.name : log.botB.name;
  }

  function orderRowHtml(log, step, isCurrent) {
    var entry = step.entry;
    var names = seatNames(log, step);
    var winner = entry.winnerSeat === null ? 'nobody'
      : (entry.winnerSeat === 'A' ? names.seatA : names.seatB);
    return '<tr' + (isCurrent ? ' class="current-row"' : '') + '>' +
      '<td>P' + entry.playing + ' · #' + (entry.order + 1) + '</td>' +
      '<td class="num">' + entry.size + '</td>' +
      '<td class="num">' + entry.ceiling + '</td>' +
      '<td class="num">' + entry.cost + '</td>' +
      '<td class="num">' + bidText(entry.bidA) + '</td>' +
      '<td class="num">' + bidText(entry.bidB) + '</td>' +
      '<td class="nowrap">' + esc(winner) + '</td>' +
      '<td class="num">' + (entry.winnerSeat ? '+' + entry.earned : '—') + '</td>' +
      '<td>' + esc(engine.explainOrderOutcome(entry, names.seatA, names.seatB)) + '</td></tr>';
  }

  // A step-through duel view: arena and replay share the mechanics and
  // differ only in which elements they render into.
  function makeDuelView(prefix) {
    var view = { log: null, steps: [], revealed: 0, timer: null };
    view.setDuel = function (log, revealed) {
      view.stop();
      view.log = log;
      view.steps = engine.flattenDuelSteps(log);
      view.revealed = Math.max(0, Math.min(60, revealed || 0));
      view.render();
    };
    view.stepBy = function (delta) {
      view.revealed = Math.max(0, Math.min(60, view.revealed + delta));
      if (view.revealed >= 60) view.stop();
      view.render();
    };
    view.playPause = function () {
      if (view.timer) { view.stop(); view.render(); return; }
      if (view.revealed >= 60) view.revealed = 0;
      view.timer = setInterval(function () { view.stepBy(1); }, 650);
      view.render();
    };
    view.stop = function () {
      if (view.timer) { clearInterval(view.timer); view.timer = null; }
    };
    view.render = function () {
      var log = view.log;
      el(prefix + '-seed-big').textContent = log.seed;
      el(prefix + '-hash-big').textContent = log.hash;
      el(prefix + '-step-label').textContent = stepLabelText(log, view.steps, view.revealed);
      el(prefix + '-play').textContent = view.timer ? 'Pause' : 'Play';
      el(prefix + '-back').disabled = view.revealed === 0;
      el(prefix + '-fwd').disabled = view.revealed === 60;
      renderBotCard(el(prefix + '-card-a'), log, view.steps, view.revealed, log.botA.id, 'a');
      renderBotCard(el(prefix + '-card-b'), log, view.steps, view.revealed, log.botB.id, 'b');
      renderOrderCard(el(prefix + '-order-card'), log, view.steps, view.revealed);
      var nameA = (bots.getBot(log.botA.id) ? botLabel(bots.getBot(log.botA.id)) : log.botA.name);
      var nameB = (bots.getBot(log.botB.id) ? botLabel(bots.getBot(log.botB.id)) : log.botB.name);
      el(prefix + '-th-bid-a').textContent = 'Seat A bid';
      el(prefix + '-th-bid-b').textContent = 'Seat B bid';
      if (prefix === 'arena') renderArenaExtras(view, nameA, nameB);
      if (prefix === 'replay') renderReplayExtras(view);
    };
    return view;
  }

  function renderArenaExtras(view, nameA, nameB) {
    var log = view.log;
    // Order chips: one row per playing, coloured by the winning bot.
    var html = '';
    [1, 2].forEach(function (playing) {
      html += '<div class="chips-row"><span class="row-label">Playing ' + playing +
        (playing === 2 ? ' (swap)' : '') + '</span>';
      view.steps.forEach(function (step) {
        if (step.playing !== playing) return;
        var cls = 'chip';
        if (step.step < view.revealed) {
          cls += step.entry.winnerBotId === log.botA.id ? ' won-a'
            : step.entry.winnerBotId === log.botB.id ? ' won-b' : ' nobody';
          if (step.step === view.revealed - 1) cls += ' current';
        } else {
          cls += ' future';
        }
        html += '<span class="' + cls + '">' + (step.order + 1) + '</span>';
      });
      html += '</div>';
    });
    html += '<div class="legend">Order winners:' +
      '<span class="swatch" style="background:var(--amber)"></span>' + esc(nameA) +
      '<span class="swatch" style="background:var(--teal)"></span>' + esc(nameB) +
      '<span class="swatch" style="background:#33415c"></span>nobody (no valid bid)' +
      ' · outlined = current order</div>';
    el('arena-chips').innerHTML = html;
    // The most recent revealed orders, newest last.
    var from = Math.max(0, view.revealed - 4);
    var rows = '';
    for (var i = from; i < view.revealed; i++) {
      rows += orderRowHtml(log, view.steps[i], i === view.revealed - 1);
    }
    el('arena-recent').innerHTML = rows ||
      '<tr><td colspan="9" class="hint">No orders played yet.</td></tr>';
  }

  function renderReplayExtras(view) {
    var log = view.log;
    el('replay-final-note').innerHTML =
      'Final: <b>' + esc(log.botA.name) + ' ' + log.totals.botA + ' – ' +
      log.totals.botB + ' ' + esc(log.botB.name) + '</b><br>' +
      (log.winnerBotId === null ? 'A draw.' : '<b>' + esc(winnerName(log)) + '</b> wins the duel.') +
      '<br>Equal bids: <b>Seat A</b> wins (fixed seat priority).';
    var rows = '';
    view.steps.forEach(function (step) {
      rows += orderRowHtml(log, step, step.step === view.revealed - 1);
    });
    el('replay-rows').innerHTML = rows;
    // Keep the current order in view inside the scrollable table.
    var wrap = el('replay-table-wrap');
    var current = wrap.querySelector('.current-row');
    if (current && wrap.clientHeight > 0) {
      var delta = current.getBoundingClientRect().top - wrap.getBoundingClientRect().top;
      wrap.scrollTop += delta - wrap.clientHeight / 2 + current.clientHeight / 2;
    }
  }

  // ---- Bot pickers --------------------------------------------------------------

  function fillBotPicker(selectEl, selectedId) {
    selectEl.innerHTML = bots.listBots().map(function (bot) {
      return '<option value="' + bot.id + '"' +
        (bot.id === selectedId ? ' selected' : '') + '>' + esc(botLabel(bot)) + '</option>';
    }).join('');
  }
  function pickedBot(selectEl) { return bots.getBot(selectEl.value); }
  function seedValue(inputEl, fallback) {
    var value = parseInt(inputEl.value, 10);
    return isFinite(value) ? value >>> 0 : fallback;
  }

  // ---- Arena wiring ---------------------------------------------------------------

  var arena = makeDuelView('arena');
  var replay = makeDuelView('replay');

  function startArenaDuel(revealed) {
    var log = engine.runDuel(pickedBot(el('arena-bot-a')), pickedBot(el('arena-bot-b')),
      seedValue(el('arena-seed'), 424242));
    arena.setDuel(log, revealed);
  }
  el('arena-new').addEventListener('click', function () { startArenaDuel(0); });
  el('arena-back').addEventListener('click', function () { arena.stop(); arena.stepBy(-1); });
  el('arena-fwd').addEventListener('click', function () { arena.stop(); arena.stepBy(1); });
  el('arena-play').addEventListener('click', function () { arena.playPause(); });
  el('arena-export').addEventListener('click', function () {
    showScreen('developer');
    exportCurrentDuel();
  });
  el('arena-import').addEventListener('click', function () { showScreen('developer'); });

  // ---- Replay wiring ----------------------------------------------------------------

  function startReplay(revealed) {
    var log = engine.runDuel(pickedBot(el('replay-bot-a')), pickedBot(el('replay-bot-b')),
      seedValue(el('replay-seed'), 424242));
    replay.setDuel(log, revealed);
  }
  el('replay-open').addEventListener('click', function () { startReplay(1); });
  el('replay-back').addEventListener('click', function () { replay.stop(); replay.stepBy(-1); });
  el('replay-fwd').addEventListener('click', function () { replay.stop(); replay.stepBy(1); });
  el('replay-play').addEventListener('click', function () { replay.playPause(); });

  // ---- Leaderboard --------------------------------------------------------------------

  function renderLeaderboard(baseSeed) {
    var league = BotArena.league.roundRobinLeaderboard(bots.listBots(), baseSeed);
    el('league-note').textContent = 'Base seed ' + league.baseSeed + ' · ' +
      league.duels.length + ' duels · every pair in both seat orders';
    el('league-rows').innerHTML = league.rows.map(function (row, index) {
      return '<tr' + (index === 0 ? ' class="rank-1"' : '') + '>' +
        '<td>' + (index === 0 ? '<span class="medal">1</span>' : index + 1) + '</td>' +
        '<td class="nowrap"><b>' + esc(botLabel(row.bot)) + '</b></td>' +
        '<td class="hint">' + esc(row.bot.description) + '</td>' +
        '<td class="num">' + row.played + '</td>' +
        '<td class="num">' + row.won + '</td>' +
        '<td class="num">' + row.drawn + '</td>' +
        '<td class="num">' + row.lost + '</td>' +
        '<td class="num"><b>' + row.points + '</b></td>' +
        '<td class="num">' + row.averageScore.toFixed(1) + '</td>' +
        '<td class="num">' + (row.scoreDifference >= 0 ? '+' : '') + row.scoreDifference + '</td></tr>';
    }).join('');
    el('league-detail').textContent =
      'Each pair duels twice — once with each bot named first (seeds ' + league.baseSeed +
      ' onwards) — and inside every duel the 30 orders are played twice with seats swapped. ' +
      'League points: 3 for a duel win, 1 for a draw, 0 for a loss. ' +
      'Any duel below replays exactly from its seed on the Replay screen.';
    el('league-duels').innerHTML = league.duels.map(function (log) {
      var a = bots.getBot(log.botA.id), b = bots.getBot(log.botB.id);
      return '<tr><td>' + esc(botLabel(a)) + ' vs ' + esc(botLabel(b)) + '</td>' +
        '<td class="num">' + log.seed + '</td>' +
        '<td class="num">' + log.totals.botA + ' – ' + log.totals.botB + '</td>' +
        '<td>' + (log.winnerBotId === null ? 'draw' : esc(winnerName(log)) + ' wins') + '</td>' +
        '<td>' + log.hash + '</td></tr>';
    }).join('');
  }
  el('league-run').addEventListener('click', function () {
    renderLeaderboard(seedValue(el('league-seed'), 1000));
  });

  // ---- Version comparison ----------------------------------------------------------------

  var COMPARE_OPPONENT_IDS = ['sprint', 'marge', 'zufall-fix'];
  function renderCompare() {
    var versionX = pickedBot(el('compare-x'));
    var versionY = pickedBot(el('compare-y'));
    var baseSeed = seedValue(el('compare-seed'), 420685);
    var opponents = COMPARE_OPPONENT_IDS
      .map(function (id) { return bots.getBot(id); })
      .filter(function (bot) { return bot && bot.id !== versionX.id && bot.id !== versionY.id; });
    var seeds = [baseSeed, (baseSeed + 1) >>> 0];
    var result = BotArena.league.compareBotVersions(versionX, versionY, opponents, seeds);

    el('compare-note').textContent = 'Same ' + opponents.length + ' opponents · same seeds ' +
      seeds.join(' & ') + ' · ' + result.changedOrders.length + ' orders changed';
    el('compare-th-x').textContent = botLabel(versionX) + ' score';
    el('compare-th-y').textContent = botLabel(versionY) + ' score';
    el('compare-th-bidx').textContent = 'Bid ' + versionX.version;
    el('compare-th-bidy').textContent = 'Bid ' + versionY.version;

    function summaryCard(summary, other, isY) {
      var diff = isY ? result.scoreDifference : -result.scoreDifference;
      var diffHtml = diff === 0 ? 'level on score'
        : '<span class="' + (diff > 0 ? 'diff-good' : 'diff-bad') + '">' +
          (diff > 0 ? '+' : '') + diff + ' points vs ' + esc(botLabel(other)) + '</span>';
      return '<div class="card summary-card">' +
        '<div class="seat" style="color:var(--muted);font-weight:700;letter-spacing:.8px">' +
          (isY ? 'VERSION Y' : 'VERSION X') + '</div>' +
        '<h2>' + esc(botLabel(summary.bot)) + '</h2>' +
        '<div class="big-score">' + summary.totalScore + ' <span class="hint">total points</span></div>' +
        '<div>' + summary.won + ' won · ' + summary.drawn + ' drawn · ' + summary.lost +
          ' lost · <b>' + summary.points + ' league points</b> over ' + summary.played + ' duels</div>' +
        '<div style="margin-top:4px">' + diffHtml + '</div></div>';
    }
    el('compare-summary').innerHTML =
      summaryCard(result.summaryX, versionY, false) +
      summaryCard(result.summaryY, versionX, true);

    el('compare-matchups').innerHTML = result.matchups.map(function (matchup) {
      function outcome(log) {
        return log.winnerBotId === null ? 'draw'
          : log.winnerBotId === log.botA.id ? 'win' : 'loss';
      }
      return '<tr><td>' + esc(botLabel(matchup.opponent)) + '</td>' +
        '<td class="num">' + matchup.seed + '</td>' +
        '<td class="num">' + matchup.logX.totals.botA + '</td>' +
        '<td class="num">' + matchup.logY.totals.botA + '</td>' +
        '<td class="num">' + matchup.logX.totals.botB + '</td>' +
        '<td class="num">' + matchup.logY.totals.botB + '</td>' +
        '<td>' + versionX.version + ': ' + outcome(matchup.logX) +
          ' · ' + versionY.version + ': ' + outcome(matchup.logY) + '</td></tr>';
    }).join('');

    // Biggest swings first; the full count is in the note above the table.
    var changed = result.changedOrders.slice().sort(function (a, b) {
      return Math.abs(b.swing) - Math.abs(a.swing);
    }).slice(0, 10);
    el('compare-changed').innerHTML = changed.map(function (change) {
      var swingCls = change.swing > 0 ? 'diff-good' : change.swing < 0 ? 'diff-bad' : '';
      return '<tr><td>' + esc(change.opponentName) + '</td>' +
        '<td class="num">' + change.seed + '</td>' +
        '<td>P' + change.playing + ' · #' + (change.order + 1) + '</td>' +
        '<td class="num">' + change.size + '</td>' +
        '<td class="num">' + change.ceiling + '</td>' +
        '<td class="num">' + bidText(change.bidX) + '</td>' +
        '<td class="num">' + bidText(change.bidY) + '</td>' +
        '<td class="num">' + bidText(change.opponentBidY) + '</td>' +
        '<td class="num">' + change.earnedX + ' &#8594; ' + change.earnedY + '</td>' +
        '<td class="num ' + swingCls + '">' + (change.swing > 0 ? '+' : '') + change.swing + '</td></tr>';
    }).join('') || '<tr><td colspan="10" class="hint">No order changed between these versions.</td></tr>';
  }
  el('compare-run').addEventListener('click', renderCompare);
  el('compare-to-dev').addEventListener('click', function () { showScreen('developer'); });

  // ---- Developer page -----------------------------------------------------------------------

  function renderDeveloperBotList() {
    el('dev-bot-list').innerHTML = '<h2 style="margin-top:12px">Built-in bots</h2>' +
      bots.listBots().map(function (bot) {
        return '<p class="hint" style="margin:4px 0"><b style="color:var(--text)">' +
          esc(botLabel(bot)) + '</b> (<code>' + bot.id + '</code>) — ' + esc(bot.description) + '</p>';
      }).join('');
  }

  function setDevStatus(text, ok) {
    var status = el('dev-status');
    status.textContent = text;
    status.className = 'status-note ' + (ok ? 'ok' : 'err');
  }

  function exportCurrentDuel() {
    el('dev-json').value = BotArena.duelLogJson.exportDuelLogJson(arena.log);
    setDevStatus('Exported duel seed ' + arena.log.seed + ', log hash ' + arena.log.hash +
      ' (' + esc(arena.log.botA.name) + ' vs ' + esc(arena.log.botB.name) + '). ' +
      'Paste it back any time to verify and replay it.', true);
  }
  el('dev-export').addEventListener('click', exportCurrentDuel);

  el('dev-import').addEventListener('click', function () {
    var result = BotArena.duelLogJson.importDuelLogJson(el('dev-json').value);
    if (!result.ok) {
      setDevStatus('Import refused: ' + result.error, false);
      return;
    }
    setDevStatus(result.note + ' Opening it on the Replay screen.', true);
    replay.setDuel(result.log, 1);
    showScreen('replay');
  });

  el('dev-download').addEventListener('click', function () {
    if (!el('dev-json').value) exportCurrentDuel();
    var blob = new Blob([el('dev-json').value], { type: 'application/json' });
    var link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'botarena-duel-seed-' + arena.log.seed + '-' + arena.log.hash + '.json';
    link.click();
    URL.revokeObjectURL(link.href);
  });

  // ---- Boot from URL hash ---------------------------------------------------------------------

  function parseHashParams() {
    var params = {};
    var hash = global.location.hash.replace(/^#/, '');
    hash.split('&').forEach(function (part, index) {
      if (!part) return;
      var eq = part.indexOf('=');
      if (eq === -1) { if (index === 0) params.screen = part; }
      else params[part.slice(0, eq)] = decodeURIComponent(part.slice(eq + 1));
    });
    return params;
  }

  function boot() {
    var params = parseHashParams();
    fillBotPicker(el('arena-bot-a'), params.botA || 'sprint');
    fillBotPicker(el('arena-bot-b'), params.botB || 'taktik-v2');
    fillBotPicker(el('replay-bot-a'), params.botA || 'marge');
    fillBotPicker(el('replay-bot-b'), params.botB || 'zufall-fix');
    fillBotPicker(el('compare-x'), params.x || 'taktik-v1');
    fillBotPicker(el('compare-y'), params.y || 'taktik-v2');
    if (params.seed) {
      el('arena-seed').value = params.seed;
      el('replay-seed').value = params.seed;
      el('league-seed').value = params.seed;
      el('compare-seed').value = params.seed;
    }
    var step = parseInt(params.step, 10);
    startArenaDuel(isFinite(step) ? step : 0);
    startReplay(isFinite(step) ? step : 34);
    renderLeaderboard(seedValue(el('league-seed'), 1000));
    renderCompare();
    renderDeveloperBotList();
    if (params.screen && screens.indexOf(params.screen) !== -1) showScreen(params.screen);
  }

  boot();
})(window);
