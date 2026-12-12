#!/usr/bin/env node
// tools/coop-sim.js — headless co-op (zombie survival) measurement: 4 bot players (the four profiles,
// rotated per game) play seeded games to the end (every player dead). Each turn: rollActions, the seat's
// bot acts until it ends (cap 40 steps = failure), endTurn (runs the zombie phase at the round's end).
// Game cap 200 rounds.
//
// Usage: node tools/coop-sim.js [--games N] [--seed S] [--boss [--solo] [--rush entry|goal] [--chain] [--urge U]]
// --boss: the Polymerase boss variant instead (see playBoss below): outcome shares, end rounds, boss metrics;
//   --urge U overrides the bot weight BOT_BOSS_URGE for tuning.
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
const BOSS = args.includes('--boss'), SOLO = args.includes('--solo'), CHAIN = args.includes('--chain'), RUSH = opt('--rush', null);
if (RUSH !== null && RUSH !== 'entry' && RUSH !== 'goal') { console.error('--rush entry|goal'); process.exit(2); }
if (opt('--urge', null) !== null) ctx.BOT_BOSS_URGE = parseFloat(opt('--urge'));   // tuning knob (bot weight only)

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

// --- --boss: the Polymerase boss variant (room mode 'boss'). Same turn loop; ends on the boss outcome.
//   --solo          seat 0 is the only human (the raid plays on after it dies: should equal the all-bot run)
//   --rush entry|goal  rounds before the entry: every bot walks toward route[0] / the route's last node
//                   (one legal move at a time to the reachable node nearest the target), then ends
//   --chain         rounds before the entry: seat i walks to route[1 + i] and plants its mine (placeMine)
function playBoss(seed, rot, times) {
  const rng = ctx.makeRng(seed);
  const s = ctx.newGame('ACTG', rng, [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'boss' });
  const kinds = [0, 1, 2, 3].map(i => PROFILES[(i + rot) % 4]);
  kinds.forEach((k, i) => { s.players[i].profile = k; });
  if (SOLO) s.players.forEach((p, i) => { p.human = i === 0; });
  const route = s.boss.route;
  const m = { failures: 0, mineStops: 0, stalls: 0, hits: 0, absorbed: 0, shed: 0, mineSets: 0 };
  const scan = () => {
    for (const f of ctx.drainFx(s)) {
      if (f.type === 'zombieMine' && f.boss) m.mineStops++;
      if (f.type === 'bossStall') m.stalls++;
      if (f.type === 'zombieHit' && f.boss) { m.hits++; if (f.shielded) m.absorbed++; }
      if (f.type === 'zombieSpawn' && f.from !== undefined) m.shed++;
      if (f.type === 'mineSet') m.mineSets++;
    }
  };
  // pre-entry scripted play (--rush / --chain): toward target node, legal moves only
  const toward = (pid, tgt) => {
    const p = s.players[pid], dd = ctx.distances(s.map, tgt), rr = ctx.reachable(s, pid);
    let cur = dd[p.node], bn = null;
    for (const nd in rr) if (dd[nd] < cur) { cur = dd[nd]; bn = nd; }
    return bn ? { type: 'move', to: bn } : { type: 'end' };
  };
  const scripted = pid => {
    if (s.round >= ctx.BOSS_ENTRY_ROUND) return null;
    if (RUSH) return toward(pid, RUSH === 'entry' ? route[0] : route[route.length - 1]);
    if (CHAIN) {
      const tgt = route[1 + pid];
      if (s.players[pid].node === tgt) return ctx.canPlaceMine(s, pid) ? { type: 'mine' } : { type: 'end' };
      return toward(pid, tgt);
    }
    return null;
  };
  while (s.over === null && s.round <= ROUND_CAP) {
    const pid = s.turn;
    ctx.rollActions(s, rng);
    let steps = 0;
    for (; steps < STEP_CAP; steps++) {
      const t0 = process.hrtime.bigint();
      const a = scripted(pid) || ctx.botAction(s, pid);
      times.push(Number(process.hrtime.bigint() - t0) / 1e6);
      if (a.type === 'end') break;
      const ok = a.type === 'move' ? ctx.move(s, pid, a.to) : a.type === 'jump' ? ctx.jump(s, pid, a.to) :
        a.type === 'mine' ? ctx.placeMine(s, pid) : a.type === 'strike' ? ctx.swordStrike(s, pid, a.target) :
        ctx.shoot(s, pid, a.target, rng);
      scan();
      if (!ok) { m.failures++; break; }
      if (s.over !== null) break;
    }
    if (steps === STEP_CAP) m.failures++;
    ctx.endTurn(s);
    scan();
  }
  const b = ctx.bossOf(s);
  return Object.assign(m, { outcome: s.boss.outcome || 'capped', round: s.round, hpLeft: b ? b.hp : 0, maxHp: s.boss.maxHp,
    deaths: s.players.filter(p => !p.alive).length, bossDmg: Object.values(s.stats.bossDmg).reduce((x, y) => x + y, 0) });
}

function bossReport() {
  const times = [], res = [];
  const t0 = Date.now();
  for (let g = 0; g < GAMES; g++) res.push(playBoss(SEED0 + g, g % 4, times));
  const med = a => { const x = a.slice().sort((p, q2) => p - q2); return x.length ? x[Math.floor(x.length / 2)] : '-'; };
  const pct = k => (100 * res.filter(r => r.outcome === k).length / GAMES).toFixed(1);
  const col = k => res.map(r => r[k]);
  const wins = res.filter(r => r.outcome === 'killed'), losses = res.filter(r => r.outcome !== 'killed');
  const tSorted = Float64Array.from(times).sort();
  const variant = [SOLO ? 'solo (seat 0 human)' : 'all seats human', RUSH ? 'rush ' + RUSH : '', CHAIN ? 'chain' : ''].filter(Boolean).join(', ');
  console.log(`boss sim: ${GAMES} games, seeds ${SEED0}..${SEED0 + GAMES - 1}, 4 bots (profiles rotated), ${variant}, BOT_BOSS_URGE ${ctx.BOT_BOSS_URGE}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  console.log('');
  console.log(`win ${pct('killed')} %, arrived ${pct('arrived')} %, wiped ${pct('wiped')} %` + (pct('capped') !== '0.0' ? `, capped ${pct('capped')} %` : ''));
  console.log(`end round median ${med(col('round'))} (wins ${med(wins.map(r => r.round))}, losses ${med(losses.map(r => r.round))}), mean ${mean(col('round')).toFixed(1)}`);
  console.log(`boss max HP mean ${mean(col('maxHp')).toFixed(1)}, damage dealt mean ${mean(col('bossDmg')).toFixed(1)}, HP left at loss median ${med(losses.map(r => r.hpLeft))}`);
  console.log(`per game: mine stops ${mean(col('mineStops')).toFixed(2)}, stalls ${mean(col('stalls')).toFixed(2)}, boss hits ${mean(col('hits')).toFixed(2)} ` +
    `(absorbed ${mean(col('absorbed')).toFixed(2)}), deaths ${mean(col('deaths')).toFixed(2)}, shed ${mean(col('shed')).toFixed(2)}, mines set ${mean(col('mineSets')).toFixed(2)}`);
  console.log(`rejected / step-cap: ${res.reduce((x, r) => x + r.failures, 0)}`);
  console.log(`bot decision ms: avg ${mean(times).toFixed(2)}, p95 ${q(tSorted, 0.95).toFixed(2)}, max ${tSorted[tSorted.length - 1].toFixed(2)}`);
}

if (BOSS) { bossReport(); process.exit(0); }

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
