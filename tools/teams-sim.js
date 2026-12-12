#!/usr/bin/env node
// tools/teams-sim.js — headless Teams 2v2 measurement (plan dna-game-teams, "Sim / balance").
// 4 bots (the four profiles), every seat flagged human, mode 'teams' (seats 0/2 vs 1/3). Each turn:
// rollActions, the seat's bot acts until it ends (cap 40 steps = failure), endTurn. Game cap 200 rounds = draw.
// Games come in pairs on one seed (same items, same profiles on the same physical start nodes): game B swaps
// the nodes and profiles of seats 0<->1 and 2<->3 right after newGame, so the layout is played once with
// each side acting first. Pair k uses seed S + k and line-up k mod 12 (3 profile pairings x team swap x
// in-team seat swap).
//
// Usage: node tools/teams-sim.js [--games N] [--seed S]   (N even, default 1000)
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');

const ROOT = path.join(__dirname, '..');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(ROOT, 'rules.js'), 'utf8'), ctx, { filename: 'rules.js' });
const PROFILES = Array.from(ctx.PROFILES);

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const GAMES = parseInt(opt('--games', '1000'), 10);
const SEED0 = parseInt(opt('--seed', '1000'), 10), STEP_CAP = 40, ROUND_CAP = 200;

// line-up k -> profiles for seats 0..3
const PAIRINGS = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]];
function lineup(k) {
  const c = k % 12, pr = PAIRINGS[c % 3], swapTeams = Math.floor(c / 3) % 2, swapSeats = Math.floor(c / 6) % 2;
  let t0 = pr[0].slice(), t1 = pr[1].slice();
  if (swapTeams) [t0, t1] = [t1, t0];
  if (swapSeats) { t0.reverse(); t1.reverse(); }
  return [t0[0], t1[0], t0[1], t1[1]].map(i => PROFILES[i]);
}

function playGame(seed, kinds, swap) {
  const rng = ctx.makeRng(seed);
  const s = ctx.newGame('ACTG', rng, [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'teams' });
  kinds.forEach((k, i) => { s.players[i].profile = k; });
  if (swap) for (const [a, b] of [[0, 1], [2, 3]]) {
    const pa = s.players[a], pb = s.players[b];
    [pa.node, pb.node] = [pb.node, pa.node];
    [pa.profile, pb.profile] = [pb.profile, pa.profile];
  }
  const starts = s.players.map(p => p.node), profiles = s.players.map(p => p.profile);
  let failures = 0, friendly = 0, turn = 0, firstKO = null;
  const deaths = [];   // { pid, turn, mover }
  const alive = () => s.players.map(p => p.alive);
  while (s.over === null && s.round <= ROUND_CAP) {
    const pid = s.turn;
    ctx.rollActions(s, rng);
    let steps = 0;
    for (; steps < STEP_CAP; steps++) {
      const a = ctx.botAction(s, pid);
      if (a.type === 'end') break;
      if ((a.type === 'shoot' || a.type === 'strike') && ctx.sameTeam(s, pid, a.target)) friendly++;
      if (a.type === 'move') { const v = ctx.strikeVictim(s, pid, a.to); if (v !== null && ctx.sameTeam(s, pid, v)) friendly++; }
      const before = alive();
      const ok = a.type === 'move' ? ctx.move(s, pid, a.to) : a.type === 'jump' ? ctx.jump(s, pid, a.to) :
        a.type === 'mine' ? ctx.placeMine(s, pid) : a.type === 'strike' ? ctx.swordStrike(s, pid, a.target) :
        ctx.shoot(s, pid, a.target, rng);
      for (const f of ctx.drainFx(s)) if (f.type === 'swordHit' && ctx.sameTeam(s, f.pid, f.target)) friendly++;
      s.players.forEach((p, i) => {
        if (before[i] && !p.alive) {
          deaths.push({ pid: i, turn, mover: pid });
          if (!firstKO) firstKO = { pid: i, team: i % 2, round: s.round, turn };
        }
      });
      if (!ok) { failures++; break; }
      if (s.over !== null) break;
    }
    if (steps === STEP_CAP) failures++;
    turn++;
    ctx.endTurn(s);
  }
  // both players of a team fell in the same enemy turn
  let wipe = false;
  for (const t of [0, 1]) {
    const d = deaths.filter(x => x.pid % 2 === t);
    if (d.length === 2 && d[0].turn === d[1].turn && d[0].mover % 2 !== t) wipe = true;
  }
  const endTurn = turn - 1;   // index of the last turn played (capped: the elapsed tail)
  return { winTeam: s.over !== null ? s.winTeam : null, capped: s.over === null, rounds: Math.min(s.round, ROUND_CAP),
           starts, profiles, firstKO, tail: firstKO ? endTurn - firstKO.turn : null, wipe, failures, friendly, turns: turn };
}

const res = [];
const t0 = Date.now();
for (let g = 0; g < GAMES; g++) {
  const k = Math.floor(g / 2);
  res.push(playGame(SEED0 + k, lineup(k), g % 2 === 1));
}

const pct = (x, n) => n ? (100 * x / n).toFixed(1) + ' %' : '—';
const mean = a => a.length ? (a.reduce((x, y) => x + y, 0) / a.length) : NaN;
const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : NaN; };
const team0 = res.filter(r => r.winTeam === 0).length;
const draws = res.filter(r => r.winTeam === null).length;
const failures = res.reduce((x, r) => x + r.failures, 0), friendly = res.reduce((x, r) => x + r.friendly, 0);
const lWins = res.filter(r => r.winTeam !== null && r.starts[r.winTeam][0] === 'L').length;
const ROLE = { 'L0.P': 'L back', 'L2.P': 'L front', 'R0.P': 'R back', 'R2.P': 'R front' };

console.log(`teams sim: ${GAMES} games (${GAMES / 2} seed pairs), seeds ${SEED0}..${SEED0 + GAMES / 2 - 1}, 4 bots, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
console.log('');
console.log('| metric | value |');
console.log('|-|-|');
console.log(`| team 0 (first mover) wins | ${team0} (${pct(team0, GAMES)}) |`);
console.log(`| team 1 wins | ${GAMES - team0 - draws} (${pct(GAMES - team0 - draws, GAMES)}) |`);
console.log(`| L-strand team wins | ${lWins} (${pct(lWins, GAMES)}) |`);
console.log(`| draws (round cap) | ${draws} (${pct(draws, GAMES)}) |`);
console.log(`| mean rounds | ${mean(res.map(r => r.rounds)).toFixed(1)} |`);
const ko = res.filter(r => r.firstKO);
console.log(`| games with a KO | ${ko.length} |`);
console.log(`| mean first-KO round / turn | ${mean(ko.map(r => r.firstKO.round)).toFixed(1)} / ${mean(ko.map(r => r.firstKO.turn)).toFixed(1)} |`);
const koRes = ko.filter(r => !r.capped);
const comeback = koRes.filter(r => r.winTeam === r.firstKO.team).length;
console.log(`| comeback (team hit first wins), resolved KO games | ${comeback} / ${koRes.length} (${pct(comeback, koRes.length)}) |`);
const tails = koRes.map(r => r.tail);
console.log(`| tail after first KO, turns (resolved): mean / median / p90 / max | ${mean(tails).toFixed(1)} / ${q(tails, 0.5)} / ${q(tails, 0.9)} / ${Math.max(...tails)} |`);
const capKO = ko.filter(r => r.capped);
console.log(`| capped games with a KO: count / mean elapsed tail turns | ${capKO.length} / ${capKO.length ? mean(capKO.map(r => r.tail)).toFixed(1) : '—'} |`);
const wipes = res.filter(r => r.wipe).length;
console.log(`| both of a team fell in the same enemy turn | ${wipes} (${pct(wipes, GAMES)}) |`);
console.log(`| failures (rejected / step cap) | ${failures} |`);
console.log(`| friendly targets | ${friendly} |`);
console.log('');
console.log('| seat 0 start | games | team 0 wins |');
console.log('|-|-|-|');
for (const node of ['L0.P', 'L2.P', 'R0.P', 'R2.P']) {
  const g = res.filter(r => r.starts[0] === node);
  console.log(`| ${node} (${ROLE[node]}) | ${g.length} | ${pct(g.filter(r => r.winTeam === 0).length, g.length)} |`);
}
console.log('');
console.log('| profile | win % (its team won) |');
console.log('|-|-|');
for (const p of PROFILES) {
  const w = res.filter(r => r.winTeam !== null && (r.profiles[r.winTeam] === p || r.profiles[r.winTeam + 2] === p)).length;
  console.log(`| ${p} | ${pct(w, GAMES)} |`);
}
console.log('');
const inBar = x => x >= 0.42 && x <= 0.58;
console.log('Measurement bar:');
console.log(`- failures 0: ${failures === 0 ? 'PASS' : 'MISS'}`);
console.log(`- friendly targets 0: ${friendly === 0 ? 'PASS' : 'MISS'}`);
console.log(`- draws < 2 %: ${pct(draws, GAMES)} ${draws / GAMES < 0.02 ? 'PASS' : 'MISS'}`);
console.log(`- team 0 win % in 42–58 %: ${pct(team0, GAMES)} ${inBar(team0 / GAMES) ? 'PASS' : 'MISS'}`);
console.log(`- L-strand win % in 42–58 %: ${pct(lWins, GAMES)} ${inBar(lWins / GAMES) ? 'PASS' : 'MISS'}`);
