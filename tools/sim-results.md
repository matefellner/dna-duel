# DNA Duel v4 — bot measurement

- Date: 2026-12-08
- Ran on: commit `a575481` + uncommitted rules.js/tools changes; rules.js blob `f7d0560a68447a0a94003f7f69e9b1f1a248755f` (check with `git hash-object rules.js`)
- Command: `node tools/sim.js --write`
- Games per line-up: 500; seeds 1000…1499 (game g uses seed 1000 + g); seats rotated by g mod 4.
- Map `ACTG`; every seat flagged human so a game runs to the last one standing; cap 200 rounds (= draw), 40 bot steps per turn.
- legacy = botAction from commit 66a49d0 (tools/legacy-bot.js) running on the current engine.
- (a) 1 profile + 3 legacy; (b1) all four profiles; (b2) a 3-profile subset + 1 legacy bot in the 4th seat (standing in for the single-player human).
- Decision time: wall clock per botAction call on this machine (new bots / legacy).

| group | line-up | games | sniper | rusher | cautious | hunter | legacy | draws | step-cap/rejected | mean rounds | bot ms avg / p95 / max | legacy ms avg / p95 |
|-|-|-|-|-|-|-|-|-|-|-|-|-|
| a | sniper + 3 legacy | 500 | 308 (61.6 %) |  |  |  | 192 (38.4 %) | 0 | 0 | 9.2 | 0.270 / 1.028 / 8.48 | 0.076 / 0.408 |
| a | rusher + 3 legacy | 500 |  | 303 (60.6 %) |  |  | 197 (39.4 %) | 0 | 0 | 8.1 | 0.281 / 1.748 / 4.18 | 0.070 / 0.383 |
| a | cautious + 3 legacy | 500 |  |  | 295 (59.0 %) |  | 205 (41.0 %) | 0 | 0 | 9.5 | 0.254 / 0.944 / 3.72 | 0.071 / 0.386 |
| a | hunter + 3 legacy | 500 |  |  |  | 281 (56.2 %) | 219 (43.8 %) | 0 | 0 | 8.2 | 0.267 / 1.767 / 3.85 | 0.070 / 0.388 |
| b1 | all four profiles | 500 | 183 (36.6 %) | 93 (18.6 %) | 135 (27.0 %) | 85 (17.0 %) |  | 4 | 0 | 26.0 | 0.187 / 0.540 / 5.15 | — |
| b2 | rusher + cautious + hunter + legacy | 500 |  | 177 (35.4 %) | 164 (32.8 %) | 136 (27.2 %) | 23 (4.6 %) | 0 | 0 | 16.6 | 0.183 / 0.543 / 3.86 | 0.078 / 0.402 |
| b2 | sniper + cautious + hunter + legacy | 500 | 217 (43.4 %) |  | 142 (28.4 %) | 121 (24.2 %) | 18 (3.6 %) | 2 | 0 | 23.6 | 0.176 / 0.498 / 3.91 | 0.076 / 0.396 |
| b2 | sniper + rusher + hunter + legacy | 500 | 206 (41.2 %) | 139 (27.8 %) |  | 136 (27.2 %) | 19 (3.8 %) | 0 | 0 | 14.5 | 0.194 / 0.576 / 3.99 | 0.081 / 0.422 |
| b2 | sniper + rusher + cautious + legacy | 500 | 194 (38.8 %) | 152 (30.4 %) | 145 (29.0 %) |  | 7 (1.4 %) | 2 | 0 | 22.8 | 0.174 / 0.502 / 3.97 | 0.078 / 0.401 |

Measurement bar:
- (a) sniper vs 3 legacy: 61.6 % — bar ≥ 40 %: PASS
- (a) rusher vs 3 legacy: 60.6 % — bar ≥ 40 %: PASS
- (a) cautious vs 3 legacy: 59.0 % — bar ≥ 40 %: PASS
- (a) hunter vs 3 legacy: 56.2 % — bar ≥ 40 %: PASS
- (b1) all four profiles — sniper: win rate 36.6 % [PASS] — bar 10–50 %
- (b1) all four profiles — rusher: win rate 18.6 % [PASS] — bar 10–50 %
- (b1) all four profiles — cautious: win rate 27.0 % [PASS] — bar 10–50 %
- (b1) all four profiles — hunter: win rate 17.0 % [PASS] — bar 10–50 %
- (b2) rusher + cautious + hunter + legacy — rusher: win rate 35.4 % [PASS], share of the new bots' wins 37.1 % [PASS] — bar 10–50 %
- (b2) rusher + cautious + hunter + legacy — cautious: win rate 32.8 % [PASS], share of the new bots' wins 34.4 % [PASS] — bar 10–50 %
- (b2) rusher + cautious + hunter + legacy — hunter: win rate 27.2 % [PASS], share of the new bots' wins 28.5 % [PASS] — bar 10–50 %
- (b2) sniper + cautious + hunter + legacy — sniper: win rate 43.4 % [PASS], share of the new bots' wins 45.2 % [PASS] — bar 10–50 %
- (b2) sniper + cautious + hunter + legacy — cautious: win rate 28.4 % [PASS], share of the new bots' wins 29.6 % [PASS] — bar 10–50 %
- (b2) sniper + cautious + hunter + legacy — hunter: win rate 24.2 % [PASS], share of the new bots' wins 25.2 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + hunter + legacy — sniper: win rate 41.2 % [PASS], share of the new bots' wins 42.8 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + hunter + legacy — rusher: win rate 27.8 % [PASS], share of the new bots' wins 28.9 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + hunter + legacy — hunter: win rate 27.2 % [PASS], share of the new bots' wins 28.3 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + cautious + legacy — sniper: win rate 38.8 % [PASS], share of the new bots' wins 39.5 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + cautious + legacy — rusher: win rate 30.4 % [PASS], share of the new bots' wins 31.0 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + cautious + legacy — cautious: win rate 29.0 % [PASS], share of the new bots' wins 29.5 % [PASS] — bar 10–50 %

## Hold-out check

Command: `node tools/sim.js --seed 90000` (seeds 90000…90499, same rules.js). Weights were tuned on 200–300-game runs from seed 1000, which overlap the main seeds above, so the same line-ups were replayed on fresh seeds:

| group | line-up | games | sniper | rusher | cautious | hunter | legacy | draws | step-cap/rejected | mean rounds | bot ms avg / p95 / max | legacy ms avg / p95 |
|-|-|-|-|-|-|-|-|-|-|-|-|-|
| a | sniper + 3 legacy | 500 | 308 (61.6 %) |  |  |  | 192 (38.4 %) | 0 | 0 | 9.5 | 0.259 / 0.915 / 8.90 | 0.073 / 0.393 |
| a | rusher + 3 legacy | 500 |  | 301 (60.2 %) |  |  | 199 (39.8 %) | 0 | 0 | 8.1 | 0.278 / 1.689 / 3.74 | 0.070 / 0.382 |
| a | cautious + 3 legacy | 500 |  |  | 292 (58.4 %) |  | 208 (41.6 %) | 0 | 0 | 9.8 | 0.246 / 0.819 / 3.57 | 0.067 / 0.368 |
| a | hunter + 3 legacy | 500 |  |  |  | 271 (54.2 %) | 229 (45.8 %) | 0 | 0 | 8.3 | 0.258 / 1.688 / 3.78 | 0.067 / 0.367 |
| b1 | all four profiles | 500 | 171 (34.2 %) | 117 (23.4 %) | 126 (25.2 %) | 84 (16.8 %) |  | 2 | 0 | 24.7 | 0.185 / 0.535 / 3.59 | — |
| b2 | rusher + cautious + hunter + legacy | 500 |  | 176 (35.2 %) | 176 (35.2 %) | 127 (25.4 %) | 20 (4.0 %) | 1 | 0 | 16.2 | 0.180 / 0.530 / 3.53 | 0.072 / 0.382 |
| b2 | sniper + cautious + hunter + legacy | 500 | 217 (43.4 %) |  | 152 (30.4 %) | 120 (24.0 %) | 9 (1.8 %) | 2 | 0 | 23.7 | 0.169 / 0.478 / 3.82 | 0.075 / 0.384 |
| b2 | sniper + rusher + hunter + legacy | 500 | 206 (41.2 %) | 151 (30.2 %) |  | 129 (25.8 %) | 14 (2.8 %) | 0 | 0 | 14.2 | 0.190 / 0.560 / 3.27 | 0.078 / 0.406 |
| b2 | sniper + rusher + cautious + legacy | 500 | 219 (43.8 %) | 144 (28.8 %) | 127 (25.4 %) |  | 7 (1.4 %) | 3 | 0 | 22.3 | 0.176 / 0.513 / 3.68 | 0.077 / 0.390 |

Measurement bar:
- (a) sniper vs 3 legacy: 61.6 % — bar ≥ 40 %: PASS
- (a) rusher vs 3 legacy: 60.2 % — bar ≥ 40 %: PASS
- (a) cautious vs 3 legacy: 58.4 % — bar ≥ 40 %: PASS
- (a) hunter vs 3 legacy: 54.2 % — bar ≥ 40 %: PASS
- (b1) all four profiles — sniper: win rate 34.2 % [PASS] — bar 10–50 %
- (b1) all four profiles — rusher: win rate 23.4 % [PASS] — bar 10–50 %
- (b1) all four profiles — cautious: win rate 25.2 % [PASS] — bar 10–50 %
- (b1) all four profiles — hunter: win rate 16.8 % [PASS] — bar 10–50 %
- (b2) rusher + cautious + hunter + legacy — rusher: win rate 35.2 % [PASS], share of the new bots' wins 36.7 % [PASS] — bar 10–50 %
- (b2) rusher + cautious + hunter + legacy — cautious: win rate 35.2 % [PASS], share of the new bots' wins 36.7 % [PASS] — bar 10–50 %
- (b2) rusher + cautious + hunter + legacy — hunter: win rate 25.4 % [PASS], share of the new bots' wins 26.5 % [PASS] — bar 10–50 %
- (b2) sniper + cautious + hunter + legacy — sniper: win rate 43.4 % [PASS], share of the new bots' wins 44.4 % [PASS] — bar 10–50 %
- (b2) sniper + cautious + hunter + legacy — cautious: win rate 30.4 % [PASS], share of the new bots' wins 31.1 % [PASS] — bar 10–50 %
- (b2) sniper + cautious + hunter + legacy — hunter: win rate 24.0 % [PASS], share of the new bots' wins 24.5 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + hunter + legacy — sniper: win rate 41.2 % [PASS], share of the new bots' wins 42.4 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + hunter + legacy — rusher: win rate 30.2 % [PASS], share of the new bots' wins 31.1 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + hunter + legacy — hunter: win rate 25.8 % [PASS], share of the new bots' wins 26.5 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + cautious + legacy — sniper: win rate 43.8 % [PASS], share of the new bots' wins 44.7 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + cautious + legacy — rusher: win rate 28.8 % [PASS], share of the new bots' wins 29.4 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + cautious + legacy — cautious: win rate 25.4 % [PASS], share of the new bots' wins 25.9 % [PASS] — bar 10–50 %

