#!/usr/bin/env node
// tools/infection-sim.js — headless infection measurement (plan dna-game-infection, "Tests" / "Balance").
// 4 bots (the four profiles, rotated per game), every seat flagged human, mode 'infection'. Each turn:
// rollActions, the seat's bot acts until it ends (move / bite / shoot / strike / mine / jump; cap 40 steps =
// failure), endTurn. Two passes over the same seeds:
//   1. normal games (INFECT_ROUNDS as in rules.js): humans win %;
//   2. horizon games (INFECT_ROUNDS overridden to --horizon, default 60): the round of the last conversion
//      (quantiles) and humans win % at N = 12..20 (= share of games whose last conversion comes after round N;
//      a game is identical to the normal one up to its survival check, so @INFECT_ROUNDS equals pass 1).
// Bar: humans win 50–65 % at INFECT_ROUNDS on both seeds, 0 rejected actions / step caps.
//
// Usage: node tools/infection-sim.js [--games N] [--seed S] [--horizon H]   (default 400 games, seed 1000, H 60)
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');

const ROOT = path.join(__dirname, '..');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(ROOT, 'rules.js'), 'utf8'), ctx, { filename: 'rules.js' });
const PROFILES = Array.from(ctx.PROFILES);
const ROUNDS = ctx.INFECT_ROUNDS;

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const GAMES = parseInt(opt('--games', '400'), 10);
const SEED0 = parseInt(opt('--seed', '1000'), 10);
const HORIZON = parseInt(opt('--horizon', '60'), 10), STEP_CAP = 40;

function playGame(seed, rot, times) {
  const rng = ctx.makeRng(seed);
  const s = ctx.newGame('ACTG', rng, [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'infection' });
  const kinds = [0, 1, 2, 3].map(i => PROFILES[(i + rot) % 4]);
  kinds.forEach((k, i) => { s.players[i].profile = k; });
  let failures = 0, strikes = 0, shots = 0, mineHits = 0;
  while (s.over === null) {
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
        a.type === 'bite' ? ctx.bite(s, pid, a.target) : ctx.shoot(s, pid, a.target, rng);
      for (const f of ctx.drainFx(s)) {
        if (f.type === 'swordHit') strikes++;
        if (f.type === 'mineHit') mineHits++;
      }
      if (!ok) { failures++; break; }
      if (a.type === 'shoot') shots++;
      if (s.over !== null) break;
    }
    if (steps === STEP_CAP) failures++;
    if (s.over !== null) break;
    ctx.endTurn(s);
    ctx.drainFx(s);
  }
  const st = s.stats;
  const conv = Object.keys(st.infectedAt).filter(k => +k !== st.firstInfected && st.infectedAt[k] !== null).map(k => st.infectedAt[k]);
  return {
    humansWon: s.winTeam === ctx.TEAM_H,
    lastConv: s.winTeam === ctx.TEAM_I ? st.infectedAt[st.lastVictim] : Infinity,   // Infinity: humans survived the horizon
    firstConv: conv.length ? Math.min(...conv) : Infinity,
    conversions: conv.length,
    kills: Object.values(st.kills).reduce((x, y) => x + y, 0),
    bites: Object.values(st.bites).reduce((x, y) => x + y, 0),
    firstSeat: st.firstInfected,
    failures, strikes, shots, mineHits
  };
}

function run(rounds) {
  ctx.INFECT_ROUNDS = rounds;
  const times = [], res = [];
  const t0 = Date.now();
  for (let g = 0; g < GAMES; g++) res.push(playGame(SEED0 + g, g % 4, times));
  ctx.INFECT_ROUNDS = ROUNDS;
  return { res, times, secs: (Date.now() - t0) / 1000 };
}

const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : NaN; };
const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const pct = (x, n) => (100 * x / n).toFixed(1) + ' %';
const fmt = x => x === Infinity ? `>${HORIZON}` : String(x);

const A = run(ROUNDS);
const B = run(HORIZON);
const won = A.res.filter(r => r.humansWon).length;
const failures = A.res.reduce((x, r) => x + r.failures, 0) + B.res.reduce((x, r) => x + r.failures, 0);

console.log(`infection sim: ${GAMES} games, seeds ${SEED0}..${SEED0 + GAMES - 1}, 4 bots (profiles rotated), ` +
  `INFECT_ROUNDS ${ROUNDS}, horizon ${HORIZON}, ${(A.secs + B.secs).toFixed(1)} s`);
console.log('');
console.log('| metric | value |');
console.log('|-|-|');
console.log(`| humans win at INFECT_ROUNDS = ${ROUNDS} | ${won} (${pct(won, GAMES)}) |`);
const last = B.res.map(r => r.lastConv), first = B.res.map(r => r.firstConv);
console.log(`| last-conversion round, horizon run: p25 / median / p75 | ${fmt(q(last, 0.25))} / ${fmt(q(last, 0.5))} / ${fmt(q(last, 0.75))} |`);
console.log(`| horizon games not over by round ${HORIZON} | ${last.filter(x => x === Infinity).length} |`);
console.log(`| first-conversion round (horizon run): p25 / median / p75 | ${fmt(q(first, 0.25))} / ${fmt(q(first, 0.5))} / ${fmt(q(first, 0.75))} |`);
console.log(`| per game (normal run): conversions / infected put down / bites | ${mean(A.res.map(r => r.conversions)).toFixed(2)} / ` +
  `${mean(A.res.map(r => r.kills)).toFixed(2)} / ${mean(A.res.map(r => r.bites)).toFixed(2)} |`);
console.log(`| per game (normal run): shots / sword hits / mine hits | ${mean(A.res.map(r => r.shots)).toFixed(2)} / ${mean(A.res.map(r => r.strikes)).toFixed(2)} / ${mean(A.res.map(r => r.mineHits)).toFixed(2)} |`);
console.log(`| rejected / step-cap (both runs) | ${failures} |`);
console.log('');
const Ns = []; for (let N = 12; N <= 20; N++) Ns.push(N);
console.log('| humans win @N (horizon run) | ' + Ns.join(' | ') + ' |');
console.log('|-|' + Ns.map(() => '-').join('|') + '|');
console.log('| % | ' + Ns.map(N => (100 * last.filter(x => x > N).length / GAMES).toFixed(1)).join(' | ') + ' |');
console.log('');
console.log('| first infected seat | games | humans win @' + ROUNDS + ' |');
console.log('|-|-|-|');
for (let k = 0; k < 4; k++) {
  const g = A.res.filter(r => r.firstSeat === k);
  console.log(`| ${k} | ${g.length} | ${g.length ? pct(g.filter(r => r.humansWon).length, g.length) : '—'} |`);
}
console.log('');
const consistent = won === last.filter(x => x > ROUNDS).length;
const tSorted = Float64Array.from(A.times.concat(B.times)).sort();
console.log(`horizon @${ROUNDS} equals the normal run: ${consistent ? 'yes' : 'NO'}`);
console.log(`bot decision ms: avg ${mean(Array.from(tSorted)).toFixed(2)}, p95 ${q(Array.from(tSorted), 0.95).toFixed(2)}, max ${tSorted[tSorted.length - 1].toFixed(2)}`);
console.log('');
console.log('Measurement bar:');
console.log(`- rejected actions 0: ${failures === 0 ? 'PASS' : 'MISS'}`);
console.log(`- humans win % in 50–65 % at ${ROUNDS}: ${pct(won, GAMES)} ${won / GAMES >= 0.5 && won / GAMES <= 0.65 ? 'PASS' : 'MISS'}`);
