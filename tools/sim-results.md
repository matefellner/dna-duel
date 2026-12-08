# DNA Duel v4 — bot measurement

- Date: 2026-12-08
- Ran on: commit `2a10fe1` + uncommitted rules.js/tools changes; rules.js blob `aaafc68454e531c2b7c468311af132bf742d9fea` (check with `git hash-object rules.js`)
- Command: `node tools/sim.js --write`
- Games per line-up: 500; seeds 1000…1499 (game g uses seed 1000 + g); seats rotated by g mod 4.
- Map `ACTG`; every seat flagged human so a game runs to the last one standing; cap 200 rounds (= draw), 40 bot steps per turn.
- legacy = botAction from commit 66a49d0 (tools/legacy-bot.js) running on the current engine.
- (a) 1 profile + 3 legacy; (b1) all four profiles; (b2) a 3-profile subset + 1 legacy bot in the 4th seat (standing in for the single-player human).
- Decision time: wall clock per botAction call on this machine (new bots / legacy).

| group | line-up | games | sniper | rusher | cautious | hunter | legacy | draws | step-cap/rejected | mean rounds | bot ms avg / p95 / max | legacy ms avg / p95 |
|-|-|-|-|-|-|-|-|-|-|-|-|-|
| a | sniper + 3 legacy | 500 | 307 (61.4 %) |  |  |  | 193 (38.6 %) | 0 | 0 | 9.2 | 0.247 / 0.843 / 7.10 | 0.068 / 0.373 |
| a | rusher + 3 legacy | 500 |  | 303 (60.6 %) |  |  | 197 (39.4 %) | 0 | 0 | 8.0 | 0.267 / 1.705 / 3.75 | 0.066 / 0.364 |
| a | cautious + 3 legacy | 500 |  |  | 306 (61.2 %) |  | 194 (38.8 %) | 0 | 0 | 9.4 | 0.240 / 0.861 / 3.11 | 0.067 / 0.367 |
| a | hunter + 3 legacy | 500 |  |  |  | 284 (56.8 %) | 216 (43.2 %) | 0 | 0 | 8.2 | 0.268 / 1.744 / 3.72 | 0.070 / 0.381 |
| b1 | all four profiles | 500 | 158 (31.6 %) | 85 (17.0 %) | 167 (33.4 %) | 88 (17.6 %) |  | 2 | 0 | 25.6 | 0.181 / 0.526 / 3.92 | — |
| b2 | rusher + cautious + hunter + legacy | 500 |  | 162 (32.4 %) | 184 (36.8 %) | 133 (26.6 %) | 21 (4.2 %) | 0 | 0 | 16.1 | 0.193 / 0.582 / 5.26 | 0.085 / 0.433 |
| b2 | sniper + cautious + hunter + legacy | 500 | 204 (40.8 %) |  | 168 (33.6 %) | 110 (22.0 %) | 17 (3.4 %) | 1 | 0 | 24.3 | 0.176 / 0.502 / 4.37 | 0.078 / 0.394 |
| b2 | sniper + rusher + hunter + legacy | 500 | 210 (42.0 %) | 135 (27.0 %) |  | 138 (27.6 %) | 17 (3.4 %) | 0 | 0 | 14.1 | 0.197 / 0.585 / 3.85 | 0.080 / 0.420 |
| b2 | sniper + rusher + cautious + legacy | 500 | 188 (37.6 %) | 125 (25.0 %) | 173 (34.6 %) |  | 11 (2.2 %) | 3 | 0 | 22.6 | 0.174 / 0.493 / 3.83 | 0.076 / 0.393 |

Measurement bar:
- (a) sniper vs 3 legacy: 61.4 % — bar ≥ 40 %: PASS
- (a) rusher vs 3 legacy: 60.6 % — bar ≥ 40 %: PASS
- (a) cautious vs 3 legacy: 61.2 % — bar ≥ 40 %: PASS
- (a) hunter vs 3 legacy: 56.8 % — bar ≥ 40 %: PASS
- (b1) all four profiles — sniper: win rate 31.6 % [PASS] — bar 10–50 %
- (b1) all four profiles — rusher: win rate 17.0 % [PASS] — bar 10–50 %
- (b1) all four profiles — cautious: win rate 33.4 % [PASS] — bar 10–50 %
- (b1) all four profiles — hunter: win rate 17.6 % [PASS] — bar 10–50 %
- (b2) rusher + cautious + hunter + legacy — rusher: win rate 32.4 % [PASS], share of the new bots' wins 33.8 % [PASS] — bar 10–50 %
- (b2) rusher + cautious + hunter + legacy — cautious: win rate 36.8 % [PASS], share of the new bots' wins 38.4 % [PASS] — bar 10–50 %
- (b2) rusher + cautious + hunter + legacy — hunter: win rate 26.6 % [PASS], share of the new bots' wins 27.8 % [PASS] — bar 10–50 %
- (b2) sniper + cautious + hunter + legacy — sniper: win rate 40.8 % [PASS], share of the new bots' wins 42.3 % [PASS] — bar 10–50 %
- (b2) sniper + cautious + hunter + legacy — cautious: win rate 33.6 % [PASS], share of the new bots' wins 34.9 % [PASS] — bar 10–50 %
- (b2) sniper + cautious + hunter + legacy — hunter: win rate 22.0 % [PASS], share of the new bots' wins 22.8 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + hunter + legacy — sniper: win rate 42.0 % [PASS], share of the new bots' wins 43.5 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + hunter + legacy — rusher: win rate 27.0 % [PASS], share of the new bots' wins 28.0 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + hunter + legacy — hunter: win rate 27.6 % [PASS], share of the new bots' wins 28.6 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + cautious + legacy — sniper: win rate 37.6 % [PASS], share of the new bots' wins 38.7 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + cautious + legacy — rusher: win rate 25.0 % [PASS], share of the new bots' wins 25.7 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + cautious + legacy — cautious: win rate 34.6 % [PASS], share of the new bots' wins 35.6 % [PASS] — bar 10–50 %

## Hold-out check (`node tools/sim.js --seed 90000`, seeds 90000…90499)

Weights were tuned on 100–200-game runs from seed 1000 (overlapping the canonical seeds above), so the same line-ups were replayed on fresh seeds with the same rules.js:

| group | line-up | games | sniper | rusher | cautious | hunter | legacy | draws | step-cap/rejected | mean rounds | bot ms avg / p95 / max | legacy ms avg / p95 |
|-|-|-|-|-|-|-|-|-|-|-|-|-|
| a | sniper + 3 legacy | 500 | 307 (61.4 %) |  |  |  | 193 (38.6 %) | 0 | 0 | 9.4 | 0.241 / 0.791 / 7.20 | 0.067 / 0.365 |
| a | rusher + 3 legacy | 500 |  | 297 (59.4 %) |  |  | 203 (40.6 %) | 0 | 0 | 8.1 | 0.265 / 1.681 / 3.63 | 0.065 / 0.365 |
| a | cautious + 3 legacy | 500 |  |  | 297 (59.4 %) |  | 203 (40.6 %) | 0 | 0 | 9.7 | 0.229 / 0.729 / 3.74 | 0.064 / 0.359 |
| a | hunter + 3 legacy | 500 |  |  |  | 268 (53.6 %) | 232 (46.4 %) | 0 | 0 | 8.3 | 0.260 / 1.705 / 3.58 | 0.068 / 0.378 |
| b1 | all four profiles | 500 | 145 (29.0 %) | 88 (17.6 %) | 171 (34.2 %) | 91 (18.2 %) |  | 5 | 0 | 25.4 | 0.180 / 0.525 / 3.42 | — |
| b2 | rusher + cautious + hunter + legacy | 500 |  | 134 (26.8 %) | 226 (45.2 %) | 125 (25.0 %) | 15 (3.0 %) | 0 | 0 | 16.5 | 0.190 / 0.563 / 3.82 | 0.079 / 0.413 |
| b2 | sniper + cautious + hunter + legacy | 500 | 198 (39.6 %) |  | 185 (37.0 %) | 108 (21.6 %) | 8 (1.6 %) | 1 | 0 | 24.3 | 0.170 / 0.479 / 3.88 | 0.077 / 0.397 |
| b2 | sniper + rusher + hunter + legacy | 500 | 209 (41.8 %) | 139 (27.8 %) |  | 131 (26.2 %) | 21 (4.2 %) | 0 | 0 | 13.0 | 0.198 / 0.583 / 4.12 | 0.080 / 0.420 |
| b2 | sniper + rusher + cautious + legacy | 500 | 196 (39.2 %) | 125 (25.0 %) | 166 (33.2 %) |  | 10 (2.0 %) | 3 | 0 | 22.3 | 0.175 / 0.507 / 3.58 | 0.079 / 0.402 |

Measurement bar:
- (a) sniper vs 3 legacy: 61.4 % — bar ≥ 40 %: PASS
- (a) rusher vs 3 legacy: 59.4 % — bar ≥ 40 %: PASS
- (a) cautious vs 3 legacy: 59.4 % — bar ≥ 40 %: PASS
- (a) hunter vs 3 legacy: 53.6 % — bar ≥ 40 %: PASS
- (b1) all four profiles — sniper: win rate 29.0 % [PASS] — bar 10–50 %
- (b1) all four profiles — rusher: win rate 17.6 % [PASS] — bar 10–50 %
- (b1) all four profiles — cautious: win rate 34.2 % [PASS] — bar 10–50 %
- (b1) all four profiles — hunter: win rate 18.2 % [PASS] — bar 10–50 %
- (b2) rusher + cautious + hunter + legacy — rusher: win rate 26.8 % [PASS], share of the new bots' wins 27.6 % [PASS] — bar 10–50 %
- (b2) rusher + cautious + hunter + legacy — cautious: win rate 45.2 % [PASS], share of the new bots' wins 46.6 % [PASS] — bar 10–50 %
- (b2) rusher + cautious + hunter + legacy — hunter: win rate 25.0 % [PASS], share of the new bots' wins 25.8 % [PASS] — bar 10–50 %
- (b2) sniper + cautious + hunter + legacy — sniper: win rate 39.6 % [PASS], share of the new bots' wins 40.3 % [PASS] — bar 10–50 %
- (b2) sniper + cautious + hunter + legacy — cautious: win rate 37.0 % [PASS], share of the new bots' wins 37.7 % [PASS] — bar 10–50 %
- (b2) sniper + cautious + hunter + legacy — hunter: win rate 21.6 % [PASS], share of the new bots' wins 22.0 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + hunter + legacy — sniper: win rate 41.8 % [PASS], share of the new bots' wins 43.6 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + hunter + legacy — rusher: win rate 27.8 % [PASS], share of the new bots' wins 29.0 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + hunter + legacy — hunter: win rate 26.2 % [PASS], share of the new bots' wins 27.3 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + cautious + legacy — sniper: win rate 39.2 % [PASS], share of the new bots' wins 40.2 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + cautious + legacy — rusher: win rate 25.0 % [PASS], share of the new bots' wins 25.7 % [PASS] — bar 10–50 %
- (b2) sniper + rusher + cautious + legacy — cautious: win rate 33.2 % [PASS], share of the new bots' wins 34.1 % [PASS] — bar 10–50 %

