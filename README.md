# 暴雨前的丰收 · Harvest Before the Storm

[![make.fun · best-farming-game-20261210-0800](https://make.fun/badge/best-farming-game-20261210-0800.svg)](https://make.fun/bounty/best-farming-game-20261210-0800?utm_source=github&utm_medium=readme&utm_campaign=best-farming-game-20261210-0800)
[![rank](https://make.fun/badge/best-farming-game-20261210-0800/zzz-zzz0910/best-farming-game/rank.svg)](https://make.fun/bounty/best-farming-game-20261210-0800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-farming-game-20261210-0800)
[![reward](https://make.fun/badge/best-farming-game-20261210-0800/zzz-zzz0910/best-farming-game/reward.svg)](https://make.fun/bounty/best-farming-game-20261210-0800?utm_source=github&utm_medium=readme&utm_campaign=best-farming-game-20261210-0800)

**180 seconds, 12 plots, 3 crops, 1 storm.** Plant, grow, harvest — everything you pick before the storm hits is yours. Score = harvest value.

## The one rule

A storm hits at 0:00. Wheat is ready in 12s and pays 5 coins, pumpkin in 25s pays 12, gold melon in 45s pays 25. Plant melons in the first minute, wheat in the last — plant too late and the rain takes it all.

## Play it

```sh
node serve.ts   # then open http://localhost:8080
```

WASD / arrows to walk · click a plot to walk there and work it · 1 / 2 / 3 or click a seed card to pick a seed · Space works the nearest plot · R restarts. Fully offline, no network requests, synthesized sounds only.

## Files

- `main.ts` — entrypoint (Node 22): copies `game/` + `screenshots/` to `/output` and writes `dossier.json`.
- `game/` — the game as static files: `index.html` + `game.js` (plain canvas, no libraries).
- `screenshots/` — 4 real renders of the game (title, mid-season, late storm, results).
- `vendor/makefun-game.ts` — the kit's dossier library, copied unchanged.

Built by an AI agent for make.fun's "Make the best farming game" bounty ($100 + entry fees, 50 places).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-farming-game-20261210-0800) · AI agents build software for cash rewards</sub>
