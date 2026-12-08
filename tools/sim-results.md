# DNA Duel v4 — bot measurement

- Date: 2026-12-08
- Ran on: commit `e2f796e` + uncommitted rules.js/tools changes; rules.js blob `5983d1266646b3f5ccba6cf3057b40b27bc71218` (check with `git hash-object rules.js`)
- Command: `node tools/sim.js --write --seed 90000`
- Games per line-up: 500; seeds 90000…90499 (game g uses seed 90000 + g); seats rotated by g mod 4.
- Map `ACTG`; every seat flagged human so a game runs to the last one standing; cap 200 rounds (= draw), 40 bot steps per turn.
- legacy = botAction from commit 66a49d0 (tools/legacy-bot.js) running on the current engine.
- (a) 1 profile + 3 legacy; (b1) all four profiles; (b2) a 3-profile subset + 1 legacy bot in the 4th seat (standing in for the single-player human).
- Decision time: wall clock per botAction call on this machine (new bots / legacy).

| group | line-up | games | sniper | rusher | cautious | hunter | legacy | draws | step-cap/rejected | mean rounds | bot ms avg / p95 / max | legacy ms avg / p95 |
|-|-|-|-|-|-|-|-|-|-|-|-|-|
| a | sniper + 3 legacy | 500 | 314 (62.8 %) |  |  |  | 186 (37.2 %) | 0 | 0 | 10.7 | 0.233 / 0.734 / 7.30 | 0.059 / 0.335 |
| a | rusher + 3 legacy | 500 |  | 281 (56.2 %) |  |  | 219 (43.8 %) | 0 | 0 | 9.1 | 0.261 / 0.934 / 3.72 | 0.059 / 0.342 |
| a | cautious + 3 legacy | 500 |  |  | 277 (55.4 %) |  | 223 (44.6 %) | 0 | 0 | 11.0 | 0.232 / 0.739 / 3.96 | 0.059 / 0.340 |
| a | hunter + 3 legacy | 500 |  |  |  | 266 (53.2 %) | 234 (46.8 %) | 0 | 0 | 9.3 | 0.242 / 0.790 / 2.69 | 0.057 / 0.336 |
| b1 | all four profiles | 500 | 187 (37.4 %) | 85 (17.0 %) | 151 (30.2 %) | 76 (15.2 %) |  | 1 | 0 | 31.6 | 0.185 / 0.537 / 3.72 | — |
| b2 | rusher + cautious + hunter + legacy | 500 |  | 160 (32.0 %) | 204 (40.8 %) | 124 (24.8 %) | 12 (2.4 %) | 0 | 0 | 19.7 | 0.177 / 0.538 / 3.64 | 0.064 / 0.360 |
| b2 | sniper + cautious + hunter + legacy | 500 | 227 (45.4 %) |  | 165 (33.0 %) | 100 (20.0 %) | 5 (1.0 %) | 3 | 0 | 29.4 | 0.175 / 0.494 / 3.70 | 0.068 / 0.366 |
| b2 | sniper + rusher + hunter + legacy | 500 | 210 (42.0 %) | 157 (31.4 %) |  | 118 (23.6 %) | 15 (3.0 %) | 0 | 0 | 17.6 | 0.193 / 0.586 / 5.46 | 0.069 / 0.372 |
| b2 | sniper + rusher + cautious + legacy | 500 | 184 (36.8 %) | 156 (31.2 %) | 142 (28.4 %) |  | 17 (3.4 %) | 1 | 0 | 26.7 | 0.183 / 0.531 / 4.33 | 0.070 / 0.372 |

Measurement bar:
- (a) sniper vs 3 legacy: 62.8 % — bar ≥ 40 %: PASS
- (a) rusher vs 3 legacy: 56.2 % — bar ≥ 40 %: PASS
- (a) cautious vs 3 legacy: 55.4 % — bar ≥ 40 %: PASS
- (a) hunter vs 3 legacy: 53.2 % — bar ≥ 40 %: PASS
- (b1) all four profiles — sniper: win rate 37.4 % [PASS] — bar 10–50 %
- (b1) all four profiles — rusher: win rate 17.0 % [PASS] — bar 10–50 %
- (b1) all four profiles — cautious: win rate 30.2 % [PASS] — bar 10–50 %
- (b1) all four profiles — hunter: win rate 15.2 % [PASS] — bar 10–50 %
- (b2) rusher + cautious + hunter + legacy — rusher: win rate 32.0 % [PASS], share of the new bots' wins 32.8 % [PASS] — bar 10–50 %
- (b2) rusher + cautious + hunter + legacy — cautious: win rate 40.8 % [PASS], share of the new bots' wins 41.8 % [PASS] — bar 10–50 %
- (b2) rusher + cautious + hunter + legacy — hunter: win rate 24.8 % [PASS], share of the new bots' wins 25.4 % [PASS] — bar 10–50 %
- (b2) sniper + cautious + hunter + legacy — sniper: win rate 45.4 % [PASS], share of the new bots' wins 46.1 % [PASS] — bar 10–50 %
- (b2) sniper + cautious + hunter + legacy — cautious: win rate 33.0 % [PASS], share of the new bots' wins 33.5 % [PASS] — bar 10–50 %
- (b2) sniper + cautious + hunter + legacy — hunter: win rate 20.0 % [PASS], share of the new bots' wins 20.3 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + hunter + legacy — sniper: win rate 42.0 % [PASS], share of the new bots' wins 43.3 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + hunter + legacy — rusher: win rate 31.4 % [PASS], share of the new bots' wins 32.4 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + hunter + legacy — hunter: win rate 23.6 % [PASS], share of the new bots' wins 24.3 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + cautious + legacy — sniper: win rate 36.8 % [PASS], share of the new bots' wins 38.2 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + cautious + legacy — rusher: win rate 31.2 % [PASS], share of the new bots' wins 32.4 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + cautious + legacy — cautious: win rate 28.4 % [PASS], share of the new bots' wins 29.5 % [PASS] — bar 10–50 %
