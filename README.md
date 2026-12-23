# BotArena — a replayable duel arena for autonomous bots

[![make.fun competition](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![make.fun rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/m1651/makefun-botarena-duel-arena/rank.svg)](https://make.fun/leaderboard)
[![make.fun reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/m1651/makefun-botarena-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a complete, offline browser app where two autonomous bot
strategies duel over sealed-bid delivery orders. Developers use it to watch a
duel live, replay a loss move by move, rank the built-in bots in a
round-robin league, and compare two versions of their own bot on identical
tasks.

## How to open

No build step, no network, no sign-in. Either:

- open `game/index.html` directly in a desktop browser, or
- serve the folder with any static file server, e.g.
  `python3 -m http.server --directory game 8080`, then visit
  `http://localhost:8080`.

Everything is plain HTML and classic scripts with relative paths, so it also
works from `file://`. A screen can be preset from the URL hash, for example
`index.html#replay&botA=marge&botB=zufall-fix&seed=424242&step=34`.

## The duel

- A duel is exactly **30 delivery orders**. Each needs **1–5 capacity units**
  and pays at most **8–28 points** (its price ceiling), generated from the
  duel seed.
- Each bot starts each playing with **24 capacity units**.
- On every order both bots see the order size, the price ceiling and their
  own remaining capacity, then each submits one hidden whole-number bid, or
  passes.
- A bid is valid only **above cost** (3 points per capacity unit), **at or
  below the ceiling**, and with **enough capacity left**.
- The **lowest valid bid wins**; on equal bids **Seat A** wins by fixed seat
  priority (shown on screen). The winner spends the capacity and earns
  `bid − cost`. An order with no valid bid goes to nobody.
- The same 30 orders are then played again with **seats swapped**, each bot
  back at 24 units. The higher total score wins the duel; equal totals draw.

The same seed and the same two bots always produce exactly the same duel
log. The seed and a short hash of the log are shown large on the arena and
replay screens so two people can confirm they are looking at the same duel.

## Screens

1. **Arena** — pick bot A, bot B and a seed; play, pause, and step forward
   and back order by order with both bids, the winner, capacity left and
   running score visible.
2. **Replay** — reopen any finished duel from its seed and step through all
   60 orders (both playings), with a plain sentence for why each order was
   won or lost: lower bid, tie to seat priority, invalid bid, both passed.
3. **Leaderboard** — round-robin of all built-in bots, each pair in both
   seat orders, with wins/draws/losses, league points (3/1/0) and average
   score, reproducible from one base seed.
4. **Version compare** — run version X and version Y (Taktik v1 vs v2 by
   default) against the same three opponents on the same seeds; see the
   score/points difference and the orders where the result changed.
5. **Developer** — the bot interface, plus JSON export/import of a full
   duel log. Import re-runs the duel from its seed and verifies the log
   hash before replaying, so an edited log is caught.

## Built-in bots

All deterministic; seeded chance only through `visibleState.random`.

- **Sprint** — bids just above cost to win volume.
- **Marge** — bids for margin, passes thin orders.
- **Taktik v1** — adapts its margin to capacity left vs orders left.
- **Taktik v2** — v1 reworked: endgame urgency, reserve keeping, per-unit
  pricing.
- **Zufall-fix** — seeded pseudo-random bids, fixed by the duel seed.

## The bot interface

A bot is a JavaScript object with one function:

```js
registerBot({
  id: 'my-bot',            // stable, unique
  name: 'My Bot',          // shown on every screen
  version: 'v1',
  description: 'One line about the strategy.',
  decideBid: function (visibleState) {
    // Return a whole-number bid, or null to pass.
    if (visibleState.capacityLeft < visibleState.orderSize) return null;
    return visibleState.cost + 2;
  }
});
```

`visibleState` is everything a bot may see on one order — never the
opponent's hidden bid:

| field | meaning |
|---|---|
| `seed` | the duel seed |
| `playing` | 1 or 2 (seats swap between playings) |
| `seat` | `'A'` or `'B'`, this bot's seat this playing |
| `orderIndex` / `ordersTotal` / `ordersLeft` | 0–29 / 30 / remaining incl. this one |
| `orderSize` | capacity units needed (1–5) |
| `priceCeiling` | most points the order can pay (8–28) |
| `costPerUnit` / `cost` | 3 / `orderSize * 3` — a bid must be above cost |
| `capacityLeft` | own units remaining (starts at 24 per playing) |
| `scoreSoFar` | own points earned this playing |
| `random` | seeded value in [0, 1) for this exact decision |

### How to add a bot

1. Write the object above in `game/builtin-bots.js`, or in a new file loaded
   after `game/bot-interface.js` in `game/index.html`.
2. Call `BotArena.bots.registerBot(myBot)`.
3. Reload — the bot appears in the arena and replay pickers, the
   leaderboard and version comparison.

Keep bots deterministic (same visible state, same answer); use
`visibleState.random` instead of `Math.random()` so duels replay exactly.
Helpers `BotArena.bots.clampBid(bid, visibleState)` and
`BotArena.bots.bidHeadroom(visibleState)` keep bids inside the valid window.

## Duel-log JSON

Export (Developer page, or the arena strip) produces a self-contained JSON
document: seed, both bots, the 30 orders, every bid and outcome in both
playings, totals and the log hash. Import validates the shape, re-runs the
duel from the seed when both bots are built in, and refuses the log if the
hash does not reproduce.

## Repository layout

- `game/index.html` — the app page (structure and styles)
- `game/duel-engine.js` — seeded orders, bid validation, duel runner, log
  hash, outcome explanations
- `game/bot-interface.js` — the bot contract and registry
- `game/builtin-bots.js` — Sprint, Marge, Taktik v1/v2, Zufall-fix
- `game/duel-log-json.js` — duel-log JSON export/import with verification
- `game/league-and-compare.js` — round-robin leaderboard, version comparison
- `game/arena-app.js` — the five screens
- `main.ts` — Node 22 program that copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` (locally:
  `MAKEFUN_OUTPUT_DIR=out node main.ts`)
- `vendor/makefun-game.ts` — make.fun's game library, used unchanged for
  `buildDossier`
- `screenshots/` — real captures of the running app

## License

MIT — see `LICENSE`. The vendored `vendor/makefun-game.ts` is make.fun's
game library, included unchanged as the competition kit requires.
