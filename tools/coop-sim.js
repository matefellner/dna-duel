#!/usr/bin/env node
// tools/coop-sim.js — headless co-op (zombie survival) measurement: 4 bot players (the four profiles,
// rotated per game) play seeded games to the end (every player dead). Each turn: rollActions, the seat's
// bot acts until it ends (cap 40 steps = failure), endTurn (runs the zombie phase at the round's end).
// Game cap 200 rounds.
//
// Usage: node tools/coop-sim.js [--games N] [--seed S]
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');

const ROOT = path.join(__dirname, '..');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(ROOT, 'rules.js'), 'utf8'), ctx, { filename: 'rules.js' });
const PROFILES = Array.from(ctx.PROFILES);

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const GAMES = parseInt(opt('--games', '300'), 10);
const SEED0 = parseInt(opt('--seed', '1000'), 10), STEP_CAP = 40, ROUND_CAP = 200;

function playGame(seed, rot, times) {
  const rng = ctx.makeRng(seed);
  const s = ctx.newGame('ACTG', rng, [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'coop' });
  const kinds = [0, 1, 2, 3].map(i => PROFILES[(i + rot) % 4]);
  kinds.forEach((k, i) => { s.players[i].profile = k; });
  let failures = 0, mineHits = 0, shieldSaves = 0, strikes = 0;
  const deathCause = {};   // pid -> 'zombie' | 'other'
  const scan = () => {
    for (const f of ctx.drainFx(s)) {
      if (f.type === 'zombieHit' && f.killed) deathCause[f.pid] = 'zombie';
      if (f.type === 'zombieHit' && f.shielded) shieldSaves++;
      if (f.type === 'zombieMine') mineHits++;
      if (f.type === 'swordHit') strikes++;
    }
  };
  while (s.over === null && s.round <= ROUND_CAP) {
    const pid = s.turn;
    ctx.rollActions(s, rng);
    let steps = 0;
    for (; steps < STEP_CAP; steps++) {
      const t0 = process.hrtime.bigint();
      const a = ctx.botAction(s, pid);
      times.push(Number(process.hrtime.bigint() - t0) / 1e6);
      if (a.type === 'end') break;
      const ok = a.type === 'move' ? ctx.move(s, pid, a.to) : a.type === 'jump' ? ctx.jump(s, pid, a.to) :
        a.type === 'mine' ? ctx.placeMine(s, pid) : a.type === 'strike' ? ctx.swordStrike(s, pid, a.target) :
        ctx.shoot(s, pid, a.target, rng);
      scan();
      if (!ok) { failures++; break; }
      if (s.over !== null) break;
    }
    if (steps === STEP_CAP) failures++;
    ctx.endTurn(s);
    scan();
  }
  const deaths = s.players.map((p, i) => ({ kind: kinds[i], round: s.stats.deaths[i], cause: deathCause[i] || (p.alive ? 'alive' : 'other') }));
  return { rounds: s.stats.roundsSurvived, capped: s.over === null, killed: s.stats.zombiesKilled, kills: s.stats.kills,
           kinds, deaths, failures, mineHits, shieldSaves, strikes, onBoard: s.zombies.length };
}

const q = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);

const times = [], res = [];
const t0 = Date.now();
for (let g = 0; g < GAMES; g++) res.push(playGame(SEED0 + g, g % 4, times));
const rounds = res.map(r => r.rounds).sort((a, b) => a - b);
const killed = res.map(r => r.killed).sort((a, b) => a - b);
const tSorted = Float64Array.from(times).sort();

console.log(`co-op sim: ${GAMES} games, seeds ${SEED0}..${SEED0 + GAMES - 1}, 4 bots (profiles rotated), ${((Date.now() - t0) / 1000).toFixed(1)} s`);
console.log('');
console.log('| metric | median | mean | p10 | p90 | min | max |');
console.log('|-|-|-|-|-|-|-|');
for (const [name, a] of [['rounds survived', rounds], ['zombies killed', killed]]) {
  console.log(`| ${name} | ${q(a, 0.5)} | ${mean(a).toFixed(1)} | ${q(a, 0.1)} | ${q(a, 0.9)} | ${a[0]} | ${a[a.length - 1]} |`);
}
console.log('');
// deaths by round bucket and cause
const buckets = {}, causes = {};
const byKind = {};
for (const r of res) for (const d of r.deaths) {
  causes[d.cause] = (causes[d.cause] || 0) + 1;
  if (d.round !== undefined) {
    const b = d.round <= 5 ? '1-5' : d.round <= 10 ? '6-10' : d.round <= 15 ? '11-15' : d.round <= 20 ? '16-20' : d.round <= 25 ? '21-25' : '26+';
    buckets[b] = (buckets[b] || 0) + 1;
  }
  (byKind[d.kind] = byKind[d.kind] || { death: [], kills: 0 }).death.push(d.round === undefined ? 999 : d.round);
}
res.forEach(r => r.kinds.forEach((k, i) => { byKind[k].kills += r.kills[i]; }));
const order = ['1-5', '6-10', '11-15', '16-20', '21-25', '26+'];
console.log('| deaths by round | ' + order.join(' | ') + ' |');
console.log('|-|' + order.map(() => '-').join('|') + '|');
console.log('| players | ' + order.map(b => buckets[b] || 0).join(' | ') + ' |');
console.log('');
console.log('cause of deaths: ' + Object.keys(causes).map(c => `${c} ${causes[c]}`).join(', '));
console.log('');
console.log('| profile | median death round | kills / game |');
console.log('|-|-|-|');
for (const k of PROFILES) {
  const d = byKind[k].death.slice().sort((a, b) => a - b);
  console.log(`| ${k} | ${q(d, 0.5)} | ${(byKind[k].kills / GAMES).toFixed(2)} |`);
}
console.log('');
console.log(`per game: zombie mine hits ${mean(res.map(r => r.mineHits)).toFixed(2)}, shield absorbs ${mean(res.map(r => r.shieldSaves)).toFixed(2)}, ` +
  `sword strikes ${mean(res.map(r => r.strikes)).toFixed(2)}, zombies on board at the end ${mean(res.map(r => r.onBoard)).toFixed(1)}`);
console.log(`round cap hit: ${res.filter(r => r.capped).length}, rejected / step-cap: ${res.reduce((x, r) => x + r.failures, 0)}`);
console.log(`bot decision ms: avg ${mean(times).toFixed(2)}, p95 ${q(tSorted, 0.95).toFixed(2)}, max ${tSorted[tSorted.length - 1].toFixed(2)}`);
