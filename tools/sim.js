#!/usr/bin/env node
// tools/sim.js — headless bot measurement (design-v4 §2 "Mérés").
// Plays full games with no timers: each turn rollActions, then the seat's bot is asked
// for actions until it ends (cap 40 steps = failure), then endTurn. Game cap 200 rounds = draw.
// All seats are flagged human so the multiplayer end rule is "last one standing"
// (with no human seat the engine ends a game at the first shot); the profile is set per seat.
//
// Usage: node tools/sim.js [--games N] [--seed S] [--only a|b1|b2|<line-up name>] [--write]
//   SIM_WEIGHTS='{"rusher":{"danger":0.7}}' overrides weights for one run (tuning only).
//   --write  also writes tools/sim-results.md (date, seeds, commit).
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path'), cp = require('child_process');
const { installLegacy } = require('./legacy-bot.js');

const ROOT = path.join(__dirname, '..');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(ROOT, 'rules.js'), 'utf8'), ctx, { filename: 'rules.js' });
const legacy = installLegacy(ctx);
const PROFILES = Array.from(ctx.PROFILES);
// Tuning aid: SIM_WEIGHTS='{"cautious":{"danger":1.1}}' merges into BOT_WEIGHTS for this run only.
if (process.env.SIM_WEIGHTS) {
  const ov = JSON.parse(process.env.SIM_WEIGHTS);
  for (const p in ov) for (const k in ov[p]) {
    if (p === '_') ctx[k] = ov[p][k];                      // e.g. {"_":{"BOT_ATTR":1}}
    else if (typeof ov[p][k] === 'object') Object.assign(ctx.BOT_WEIGHTS[p][k], ov[p][k]);
    else ctx.BOT_WEIGHTS[p][k] = ov[p][k];
  }
}

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const GAMES = parseInt(opt('--games', '500'), 10);
const ONLY = opt('--only', null);
const WRITE = args.includes('--write');
const SEED0 = parseInt(opt('--seed', '1000'), 10), STEP_CAP = 40, ROUND_CAP = 200;

// line-ups: kinds per seat before rotation; 'legacy' or a profile name
const LINEUPS = [];
for (const p of PROFILES) LINEUPS.push({ group: 'a', name: p + ' + 3 legacy', kinds: [p, 'legacy', 'legacy', 'legacy'] });
LINEUPS.push({ group: 'b1', name: 'all four profiles', kinds: PROFILES.slice() });
for (const miss of PROFILES) {
  const three = PROFILES.filter(p => p !== miss);
  LINEUPS.push({ group: 'b2', name: three.join(' + ') + ' + legacy', kinds: three.concat(['legacy']) });
}

function playGame(seed, kinds, times) {
  const rng = ctx.makeRng(seed);
  const s = ctx.newGame('ACTG', rng, kinds.map((k, i) => ({ name: 'S' + i, human: true })));
  kinds.forEach((k, i) => { s.players[i].profile = k === 'legacy' ? null : k; });
  let failures = 0;
  while (s.over === null && s.round <= ROUND_CAP) {
    const pid = s.turn, kind = kinds[pid];
    ctx.rollActions(s, rng);
    let steps = 0;
    for (; steps < STEP_CAP; steps++) {
      const t0 = process.hrtime.bigint();
      const a = kind === 'legacy' ? legacy(s, pid) : ctx.botAction(s, pid);
      const dt = Number(process.hrtime.bigint() - t0) / 1e6;
      (kind === 'legacy' ? times.legacy : times.bot).push(dt);
      if (a.type === 'end') break;
      const ok = a.type === 'move' ? ctx.move(s, pid, a.to) : a.type === 'jump' ? ctx.jump(s, pid, a.to) :
        a.type === 'mine' ? ctx.placeMine(s, pid) : a.type === 'strike' ? ctx.swordStrike(s, pid, a.target) :
        ctx.shoot(s, pid, a.target, rng);
      if (!ok) { failures++; break; }            // rejected action: counted, turn ends
      if (s.over !== null) break;
    }
    if (steps === STEP_CAP) failures++;
    ctx.endTurn(s);
  }
  const winner = s.over !== null && s.winner !== null && s.winner !== undefined ? kinds[s.winner] : null;
  return { winner, rounds: Math.min(s.round, ROUND_CAP), failures };
}

function stats(arr) {
  if (!arr.length) return { avg: 0, p95: 0, max: 0 };
  const sorted = Float64Array.from(arr).sort();
  return { avg: arr.reduce((x, y) => x + y, 0) / arr.length, p95: sorted[Math.floor(sorted.length * 0.95)], max: sorted[sorted.length - 1] };
}

function runLineup(L) {
  const wins = {}, times = { bot: [], legacy: [] };
  let draws = 0, rounds = 0, failures = 0;
  for (let g = 0; g < GAMES; g++) {
    const rot = g % 4;                       // rotate seats so every kind plays every seat
    const kinds = L.kinds.map((_, i) => L.kinds[(i + rot) % 4]);
    const r = playGame(SEED0 + g, kinds, times);
    if (r.winner === null) draws++; else wins[r.winner] = (wins[r.winner] || 0) + 1;
    rounds += r.rounds; failures += r.failures;
  }
  return { L, wins, draws, failures, meanRounds: rounds / GAMES, t: stats(times.bot), tl: stats(times.legacy) };
}

const pct = (x, n) => (100 * x / n).toFixed(1) + ' %';
const selected = LINEUPS.filter(L => !ONLY || L.group === ONLY || L.name === ONLY);
const results = [];
for (const L of selected) {
  const r = runLineup(L);
  results.push(r);
  process.stderr.write('done: ' + L.name + '\n');
}

// --- table ---
const lines = [];
lines.push('| group | line-up | games | ' + PROFILES.join(' | ') + ' | legacy | draws | step-cap/rejected | mean rounds | bot ms avg / p95 / max | legacy ms avg / p95 |');
lines.push('|-|-|-|' + PROFILES.map(() => '-|').join('') + '-|-|-|-|-|-|');
for (const r of results) {
  const cell = k => r.L.kinds.includes(k) ? (r.wins[k] || 0) + ' (' + pct(r.wins[k] || 0, GAMES) + ')' : '';
  lines.push('| ' + r.L.group + ' | ' + r.L.name + ' | ' + GAMES + ' | ' + PROFILES.map(cell).join(' | ') + ' | ' + cell('legacy') +
    ' | ' + r.draws + ' | ' + r.failures + ' | ' + r.meanRounds.toFixed(1) + ' | ' +
    r.t.avg.toFixed(3) + ' / ' + r.t.p95.toFixed(3) + ' / ' + r.t.max.toFixed(2) + ' | ' +
    (r.L.kinds.includes('legacy') ? r.tl.avg.toFixed(3) + ' / ' + r.tl.p95.toFixed(3) : '—') + ' |');
}

// --- bar check ---
const bar = [];
for (const r of results) {
  if (r.L.group === 'a') {
    const p = r.L.kinds[0], wr = (r.wins[p] || 0) / GAMES;
    bar.push('- (a) ' + p + ' vs 3 legacy: ' + pct(r.wins[p] || 0, GAMES) + ' — bar ≥ 40 %: ' + (wr >= 0.4 ? 'PASS' : 'MISS'));
  } else {
    const profs = r.L.kinds.filter(k => k !== 'legacy');
    const newWins = profs.reduce((x, p) => x + (r.wins[p] || 0), 0);
    for (const p of profs) {
      const wr = (r.wins[p] || 0) / GAMES, share = newWins ? (r.wins[p] || 0) / newWins : 0;
      const ok = v => v <= 0.5 && v >= 0.1 ? 'PASS' : 'MISS';
      bar.push('- (' + r.L.group + ') ' + r.L.name + ' — ' + p + ': win rate ' + pct(r.wins[p] || 0, GAMES) + ' [' + ok(wr) + ']' +
        (r.L.group === 'b2' ? ', share of the new bots\' wins ' + (100 * share).toFixed(1) + ' % [' + ok(share) + ']' : '') +
        ' — bar 10–50 %');
    }
  }
}

const out = (process.env.SIM_WEIGHTS ? 'SIM_WEIGHTS override: ' + process.env.SIM_WEIGHTS + '\n\n' : '') + lines.join('\n') + '\n\nMeasurement bar:\n' + bar.join('\n') + '\n';
console.log(out);

if (WRITE) {
  let commit = 'unknown';
  try { commit = cp.execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim(); } catch (e) { /* no git */ }
  let dirty = '', blob = 'unknown';
  try { dirty = cp.execSync('git status --porcelain rules.js tools/sim.js tools/legacy-bot.js', { cwd: ROOT }).toString().trim() ? ' + uncommitted rules.js/tools changes' : ''; } catch (e) { /* ignore */ }
  try { blob = cp.execSync('git hash-object rules.js', { cwd: ROOT }).toString().trim(); } catch (e) { /* ignore */ }
  const md = '# DNA Duel v4 — bot measurement\n\n' +
    '- Date: ' + new Date().toISOString().slice(0, 10) + '\n' +
    '- Ran on: commit `' + commit + '`' + dirty + '; rules.js blob `' + blob + '` (check with `git hash-object rules.js`)\n' +
    '- Command: `node tools/sim.js --write' + (GAMES !== 500 ? ' --games ' + GAMES : '') + (SEED0 !== 1000 ? ' --seed ' + SEED0 : '') + '`\n' +
    '- Games per line-up: ' + GAMES + '; seeds ' + SEED0 + '…' + (SEED0 + GAMES - 1) + ' (game g uses seed ' + SEED0 + ' + g); seats rotated by g mod 4.\n' +
    '- Map `ACTG`; every seat flagged human so a game runs to the last one standing; cap ' + ROUND_CAP + ' rounds (= draw), ' + STEP_CAP + ' bot steps per turn.\n' +
    '- legacy = botAction from commit 66a49d0 (tools/legacy-bot.js) running on the current engine.\n' +
    '- (a) 1 profile + 3 legacy; (b1) all four profiles; (b2) a 3-profile subset + 1 legacy bot in the 4th seat (standing in for the single-player human).\n' +
    '- Decision time: wall clock per botAction call on this machine (new bots / legacy).\n\n' +
    out;
  fs.writeFileSync(path.join(__dirname, 'sim-results.md'), md);
}
