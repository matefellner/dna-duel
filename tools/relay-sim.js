#!/usr/bin/env node
// tools/relay-sim.js — headless Primer Relay measurement (plan dna-game-relay, "Sim and balance").
// 4 bots, the four profiles rotated over the seats (game g: seat i plays PROFILES[(i + g) % 4]), every seat
// flagged human, mode 'relay', game g on seed S + g. Each turn: rollActions, the seat's bot acts until it ends
// (cap 40 steps = failure), endTurn. Games end only at RELAY_WIN deliveries (no round cap, Máté 2026-12-12);
// ROUND_GUARD stops a stuck game so it shows in the 'max rounds' bar instead of hanging the sim.
// Counted from the moves: KO drops (the carrier before an action is dead after it, incl. a drop on a start
// phosphate that resets), jump drops (fx relayDrop cause 'jump'), hold-limit resets (fx relayReset from endTurn),
// pickups (fx relayPick); for each delivery the opponent turns played between the deliverer's pickup and the
// delivery (a knocked-out seat's respawn is not a turn, so every counted turn is actionable).
//
// Usage: node tools/relay-sim.js [--games N] [--seed S] [--dice K] [--staller]
//   --dice K     RELAY_CARRIER_DICE = K for this run (d4 count the carrier rolls; default 1)
//   --staller    seat 0 stalls: while it leads on score and carries the token it retreats (moves to the reachable
//                node farthest from the nearest enemy, then ends) instead of racing home; else the normal bot.
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');

const ROOT = path.join(__dirname, '..');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(ROOT, 'rules.js'), 'utf8'), ctx, { filename: 'rules.js' });
const PROFILES = Array.from(ctx.PROFILES);

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const GAMES = parseInt(opt('--games', '500'), 10);
const SEED0 = parseInt(opt('--seed', '1000'), 10), STEP_CAP = 40, ROUND_GUARD = 1000;
const STALLER = args.includes('--staller');
if (args.includes('--dice')) ctx.RELAY_CARRIER_DICE = parseInt(opt('--dice', '1'), 10);
const STARTS = Array.from(ctx.relayStarts(ctx.buildMap('ACTG')));

// the staller's retreat: the reachable node farthest from the nearest living enemy (ties: map order)
function retreat(s, pid) {
  const r = ctx.reachable(s, pid), foes = s.players.filter((p, i) => i !== pid && p.alive).map(p => ctx.distances(s.map, p.node));
  let best = null, bestD = -1;
  const here = foes.length ? Math.min(...foes.map(d => d[s.players[pid].node])) : 0;
  for (const id in r) {
    const d = foes.length ? Math.min(...foes.map(f => f[id])) : 0;
    if (d > bestD) { bestD = d; best = id; }
  }
  return best !== null && bestD > here ? { type: 'move', to: best } : { type: 'end' };
}

function playGame(seed, rot, times) {
  const rng = ctx.makeRng(seed);
  const s = ctx.newGame('ACTG', rng, [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'relay' });
  s.players.forEach((p, i) => { p.profile = PROFILES[(i + rot) % 4]; });
  const homes = s.players.map(p => p.home), profiles = s.players.map(p => p.profile);
  let failures = 0, koDrops = 0, jumpDrops = 0, holdResets = 0, pickups = 0, stallerLed = false;
  const deliveries = [];   // { pid, opp } opp = opponent turns since the deliverer's pickup
  let since = null;        // { pid, opp } for the current carry
  while (s.over === null && s.round <= ROUND_GUARD) {
    const pid = s.turn;
    if (since && since.pid !== pid) since.opp++;
    ctx.rollActions(s, rng);
    let steps = 0;
    for (; steps < STEP_CAP; steps++) {
      const sc = s.relay.score, lead = sc[0] > Math.max(sc[1], sc[2], sc[3]);
      if (STALLER && lead) stallerLed = true;
      const t0 = process.hrtime.bigint();
      const a = STALLER && pid === 0 && lead && s.relay.carrier === 0 ? retreat(s, pid) : ctx.botAction(s, pid);
      times.push(Number(process.hrtime.bigint() - t0) / 1e6);
      if (a.type === 'end') break;
      const carrier = s.relay.carrier;
      const ok = a.type === 'move' ? ctx.move(s, pid, a.to) : a.type === 'jump' ? ctx.jump(s, pid, a.to) :
        a.type === 'mine' ? ctx.placeMine(s, pid) : a.type === 'strike' ? ctx.swordStrike(s, pid, a.target) :
        ctx.shoot(s, pid, a.target, rng);
      if (carrier !== null && !s.players[carrier].alive) koDrops++;
      for (const f of ctx.drainFx(s)) {
        if (f.type === 'relayPick') { pickups++; since = { pid: f.pid, opp: 0 }; }
        if (f.type === 'relayDrop' && f.cause === 'jump') jumpDrops++;
        if (f.type === 'relayDeliver') { deliveries.push({ pid: f.pid, opp: since && since.pid === f.pid ? since.opp : 0 }); since = null; }
      }
      if (!ok) { failures++; break; }
      if (s.over !== null) break;
    }
    if (steps === STEP_CAP) failures++;
    if (s.over !== null) break;
    ctx.endTurn(s);
    for (const f of ctx.drainFx(s)) if (f.type === 'relayReset') holdResets++;
    if (s.relay.carrier === null) since = null;   // dropped / reset: the next pickup starts a new count
  }
  return { winner: s.over === null ? null : s.winner, rounds: s.round, deliveries, koDrops, jumpDrops, holdResets,
           pickups, homes, profiles, failures, stallerLed };
}

const res = [], times = [];
const t0 = Date.now();
for (let g = 0; g < GAMES; g++) res.push(playGame(SEED0 + g, g % 4, times));

const pct = (x, n) => n ? (100 * x / n).toFixed(1) + ' %' : '—';
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
const sum = f => res.reduce((x, r) => x + f(r), 0);
const decided = res.filter(r => r.winner !== null);
const unfinished = GAMES - decided.length;   // only a game stopped by ROUND_GUARD
const rs = res.map(r => r.rounds).sort((a, b) => a - b), q = f => rs[Math.min(rs.length - 1, Math.floor(rs.length * f))];
const zero = res.filter(r => r.deliveries.length === 0).length;
const dels = sum(r => r.deliveries.length), ko = sum(r => r.koDrops), jd = sum(r => r.jumpDrops);
const holds = sum(r => r.holdResets), picks = sum(r => r.pickups), failures = sum(r => r.failures);
const allDel = [].concat(...res.map(r => r.deliveries));
const quick = allDel.filter(d => d.opp < 2).length;
const two = res.filter(r => r.deliveries.length >= 2), repeat = two.filter(r => r.deliveries[0].pid === r.deliveries[1].pid).length;
const ts = times.slice().sort((a, b) => a - b);

console.log(`relay sim: ${GAMES} games, seeds ${SEED0}..${SEED0 + GAMES - 1}, 4 bots (profiles rotated), RELAY_CARRIER_DICE ${ctx.RELAY_CARRIER_DICE}` +
            `${STALLER ? ', staller seat 0' : ''}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
console.log('');
console.log('| metric | value |');
console.log('|-|-|');
console.log(`| unfinished (stopped by the ${ROUND_GUARD}-round guard) | ${unfinished} |`);
console.log(`| zero-delivery games | ${zero} (${pct(zero, GAMES)}) |`);
console.log(`| rounds: mean / p50 / p90 / max | ${mean(rs).toFixed(1)} / ${q(0.5)} / ${q(0.9)} / ${rs[rs.length - 1]} |`);
console.log(`| deliveries per game | ${(dels / GAMES).toFixed(2)} |`);
console.log(`| pickups per game | ${(picks / GAMES).toFixed(2)} |`);
console.log(`| KO drops / delivery | ${(ko / dels).toFixed(3)} (${ko} / ${dels}) |`);
console.log(`| jump drops / delivery | ${(jd / dels).toFixed(2)} (${jd}) |`);
console.log(`| hold-limit resets / pickup | ${pct(holds, picks)} (${holds} / ${picks}) |`);
console.log(`| opponent turns between pickup and delivery: mean / median | ${mean(allDel.map(d => d.opp)).toFixed(1)} / ${allDel.map(d => d.opp).sort((a, b) => a - b)[Math.floor(allDel.length / 2)]} |`);
console.log(`| deliveries with < 2 opponent turns after pickup | ${pct(quick, dels)} (${quick}) |`);
console.log(`| repeat score by the first scorer (games with 2+ deliveries) | ${pct(repeat, two.length)} (${repeat} / ${two.length}) |`);
console.log(`| failures (rejected / step cap) | ${failures} |`);
console.log(`| bot decision ms: avg / p95 / max | ${mean(times).toFixed(3)} / ${ts[Math.floor(ts.length * 0.95)].toFixed(3)} / ${ts[ts.length - 1].toFixed(2)} |`);
console.log('');
console.log('| profile | wins | win % |');
console.log('|-|-|-|');
const profWin = {};
for (const p of PROFILES) {
  const w = decided.filter(r => r.profiles[r.winner] === p).length;
  profWin[p] = w / GAMES;
  console.log(`| ${p} | ${w} | ${pct(w, GAMES)} |`);
}
console.log('');
console.log('| start | wins | share of decided games\' wins |');
console.log('|-|-|-|');
const startShare = {};
for (const st of STARTS) {
  const w = decided.filter(r => r.homes[r.winner] === st).length;
  startShare[st] = decided.length ? w / decided.length : 0;
  console.log(`| ${st} | ${w} | ${pct(w, decided.length)} |`);
}
if (STALLER) {
  const sw = decided.filter(r => r.winner === 0).length;
  const led = res.filter(r => r.stallerLed).length, ledWin = res.filter(r => r.stallerLed && r.winner === 0).length;
  console.log('');
  console.log('| staller (seat 0) | value |');
  console.log('|-|-|');
  console.log(`| wins | ${sw} (${pct(sw, GAMES)}) |`);
  console.log(`| games it led / wins among them | ${led} / ${ledWin} (${pct(ledWin, led)}) |`);
}
console.log('');
const mark = b => b ? 'PASS' : 'FAIL';
console.log('Measurement bar:');
for (const p of PROFILES) console.log(`- ${p} win % in 10–50 %: ${pct(profWin[p] * GAMES, GAMES)} ${mark(profWin[p] >= 0.1 && profWin[p] <= 0.5)}`);
console.log(`- max rounds ≤ 150: ${rs[rs.length - 1]} ${mark(rs[rs.length - 1] <= 150)}`);
console.log(`- KO drops / delivery ≥ 0.3: ${(ko / dels).toFixed(3)} ${mark(ko / dels >= 0.3)}`);
for (const st of STARTS) console.log(`- start ${st} 20–30 % of decided wins: ${pct(startShare[st] * decided.length, decided.length)} ${mark(startShare[st] >= 0.2 && startShare[st] <= 0.3)}`);
console.log(`- deliveries with < 2 opponent turns after pickup ≤ 30 %: ${pct(quick, dels)} ${mark(quick / dels <= 0.3)}`);
console.log(`- hold-limit resets ≤ 15 % of pickups: ${pct(holds, picks)} ${mark(holds / picks <= 0.15)}`);
console.log(`- failures 0: ${failures} ${mark(failures === 0)}`);
