'use strict';

// Per-room game runner: engine state, turn timer, bot step loop.
// The hub owns connections, rooms and seats; it calls start / intent /
// takeover / humanBack / flush / dispose. All timers here are tied to a
// turn token, so a late fire after a turn change (or dispose) is a no-op.

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// seats: the room's 4 seat objects (index = pid); game writes seat.isBot.
// broadcast(msgFor): send msgFor(viewer) to every connected seat, viewer = its pid (0..3) or -1 for
// spectators — state messages are per recipient (hidden epic mines). onOver(winner): game ended.
// onError(err): a timer callback threw (default: rethrow).
// mode: 'versus' (default) | 'coop' | 'teams' | 'infection' | 'relay' | 'boss' (rules.MODES). 'boss' creates a co-op game with state.boss.
// In co-op (and boss) the zombie phase after each round is paced: one
// rules.zombieStep per zombieStepMs beat, flushed each time; no turn starts and no intent is accepted meanwhile.
// zombieHitMs / zombieBeatMaxMs: a beat lasts zombieStepMs plus zombieHitMs per hit, mine step-on and death it
// showed (capped at zombieBeatMaxMs), so clients have time to animate a busy beat.
function createGame({ rules, rng, seq, seats, turnMs, botStepMs, zombieStepMs, zombieHitMs, zombieBeatMaxMs, mode, broadcast, onOver, onError, onRound }) {
  if (zombieStepMs === undefined) zombieStepMs = botStepMs;
  if (zombieHitMs === undefined) zombieHitMs = 0;
  if (zombieBeatMaxMs === undefined) zombieBeatMaxMs = zombieStepMs;
  let state    = null;
  let events   = [];
  let token    = 0;     // bumped on every turn change / driver change / dispose
  let turnTimer = null;
  let botTimer  = null;
  let zombieTimer = null;
  let deadline  = null; // Date.now() ms when the current human turn times out
  let disposed  = false;

  if (!rules.MODES.includes(mode)) mode = 'versus';
  // viewer (pid, or -1 for a spectator) is pid or pid's teammate (teams mode; versus teams are of one).
  const ownSide = (pid, viewer) => pid === viewer || (viewer >= 0 && rules.sameTeam(state, pid, viewer));
  // Hidden (epic) mines are seen by their owner and the owner's teammate only, until the game is over.
  // Co-op has no enemy to hide them from: everyone (teammates, spectators) sees them.
  // Infection: every mine is a human mine; hidden ones are seen by the viewers who are human (TEAM_H) right now,
  // never by the infected (a convert stops seeing them) or spectators.
  const infection = () => state.mode === 'infection';
  const humanViewer = viewer => viewer >= 0 && rules.teamOf(state, viewer) === rules.TEAM_H;
  const ownSideOf = (pid, viewer) => infection() ? humanViewer(viewer) : ownSide(pid, viewer);
  const seesMine = (m, viewer) => !m.hidden || ownSideOf(m.owner, viewer) || state.over !== null || state.mode === 'coop';
  // mineSet / mineGone of a hidden mine go to the owner's side only (mineHit reveals it to everyone).
  // Infection: a conversion's mineGone (conv) goes to human viewers only, even when the final bite ended the game.
  const seesEvent = (e, viewer) => {
    if (e.type === 'mineGone' && e.conv && e.hidden && infection()) return humanViewer(viewer);
    return !((e.type === 'mineSet' || e.type === 'mineGone') && e.hidden) ||
      ownSideOf(e.type === 'mineSet' ? e.pid : e.owner, viewer) || state.over !== null || state.mode === 'coop';
  };

  function snapshot(viewer) {
    const copy = Object.assign({}, state);
    delete copy.map;
    delete copy.log;
    const snap = JSON.parse(JSON.stringify(copy));
    // Security: do not expose seeds or internal fx to clients — they would
    // allow predicting future epic spawns and item respawn types.
    delete snap.itemSeed;
    delete snap.epicSeed;
    delete snap.zombieSeed;
    delete snap.infectSeed;
    delete snap.fx;
    if (snap.epics) snap.epics.forEach(e => delete e.landSeat);
    // per recipient: the opponents' hidden mines, and how many uses their mine epic has left
    if (snap.mines) snap.mines = snap.mines.filter(m => seesMine(m, viewer));
    if (state.over === null && state.mode !== 'coop') {
      snap.players.forEach((p, i) => { if (!ownSideOf(i, viewer) && p.epic && p.epic.cat === 'mine') p.epic.left = null; });
    }
    return snap;
  }

  // viewer: recipient pid (0..3), -1 (or omitted) for a spectator.
  function stateMsg(evts, viewer = -1) {
    return {
      t: 'state',
      state: snapshot(viewer),
      events: evts.filter(e => seesEvent(e, viewer)),
      turnMs: deadline === null ? null : Math.max(0, deadline - Date.now())
    };
  }

  // Send pending events (possibly none) with the current state to the room.
  function flush() {
    if (!state) return;
    const evts = events;
    events = [];
    broadcast(viewer => stateMsg(evts, viewer));
  }

  function stopTimers() {
    token++;
    if (turnTimer) { clearTimeout(turnTimer); turnTimer = null; }
    if (botTimer)  { clearTimeout(botTimer);  botTimer  = null; }
    if (zombieTimer) { clearTimeout(zombieTimer); zombieTimer = null; }
    deadline = null;
  }

  // Timer callbacks run outside any caller's try/catch: report, don't crash.
  function guarded(fn) {
    return () => {
      try { fn(); }
      catch (err) { if (onError) onError(err); else throw err; }
    };
  }

  function startHumanTimer() {
    const my = token;
    deadline  = Date.now() + turnMs;
    turnTimer = setTimeout(guarded(() => {
      if (my !== token || disposed) return;
      turnTimer = null;
      events.push({ type: 'timeout', pid: state.turn });
      nextTurn();
    }), turnMs);
  }

  function scheduleBotStep() {
    const my = token;
    botTimer = setTimeout(guarded(() => {
      if (my !== token || disposed) return;
      botTimer = null;
      botStep();
    }), botStepMs);
  }

  function beginTurn() {
    stopTimers();
    const pid = state.turn;
    rules.rollActions(state, rng);
    events.push(...rules.drainFx(state));
    events.push({ type: 'turn', pid, roll: state.lastRoll, actions: state.actions });
    if (seats[pid].isBot) scheduleBotStep();
    else startHumanTimer();
    flush();
  }

  function nextTurn() {
    stopTimers();
    const before = state.round;
    rules.endTurn(state, { zombieSteps: true });   // co-op: a zombie phase stays pending (paced below)
    events.push(...rules.drainFx(state));
    // an empty phase (no zombies yet) needs no beat: end it now
    if (rules.inZombiePhase(state) && state.zphase.queue.length === 0) {
      rules.zombieStep(state);
      events.push(...rules.drainFx(state));
    }
    afterStep(before);
  }

  // After an endTurn / zombieStep: game over, next zombie beat, or the next turn.
  function afterStep(before) {
    if (state.over !== null) { finish(); return; }
    if (rules.inZombiePhase(state)) { const ms = beatMs(events); flush(); scheduleZombieStep(before, ms); return; }
    if (onRound && state.round !== before) onRound(state.round);   // once per round, not per turn
    beginTurn();
  }

  // One zombie acts per beat (N zombies = N + 1 beats; the last one starts the next round).
  // Beat length for the events a beat just showed: base + per hit / mine step-on / death, capped.
  function beatMs(evts) {
    let n = 0;
    for (const e of evts) {
      if (e.type === 'zombieHit') n += e.killed ? 2 : 1;
      else if (e.type === 'zombieMine' || e.type === 'zombieDie') n++;
      else if (e.type === 'bossStall') n++;
    }
    return Math.max(zombieStepMs, Math.min(zombieBeatMaxMs, zombieStepMs + n * zombieHitMs));
  }

  function scheduleZombieStep(before, ms) {
    const my = token;
    zombieTimer = setTimeout(guarded(() => {
      if (my !== token || disposed) return;
      zombieTimer = null;
      rules.zombieStep(state);
      events.push(...rules.drainFx(state));
      afterStep(before);
    }), ms);
  }

  function getRound() { return state ? state.round : 0; }

  // Match result, null in versus. Co-op: rounds survived, zombies killed, per-player kills and death rounds.
  // Teams: the winning team (null: none) and every seat's team. Infection: winTeam, rounds survived by the humans,
  // first infected / last victim, and per seat won (rules.infectWon), final team, round infected (null: never),
  // infected put down, bites. All carry mode.
  function getResult() {
    if (!state) return null;
    if (state.mode === 'infection') {
      const st = state.stats;
      const per = o => state.players.map(p => o[p.id] || 0);
      return {
        mode: 'infection',
        winTeam: state.winTeam,
        rounds: st.roundsSurvived,
        firstInfected: st.firstInfected,
        lastVictim: st.lastVictim,
        won: rules.infectWon(state),
        teams: state.players.map(p => p.team),
        infectedAt: state.players.map(p => st.infectedAt[p.id] ?? null),
        kills: per(st.kills),
        bites: per(st.bites)
      };
    }
    if (state.mode === 'teams') {
      return { mode: 'teams', winTeam: state.winTeam, teams: state.players.map(p => p.team) };
    }
    if (state.mode === 'relay') {
      const r = state.relay;
      const cap = !r.score.some(s => s >= rules.RELAY_WIN);
      // relayCheckWin (single-player) sets only state.over, not state.winner — guard for undefined
      const w = state.winner === undefined ? null : state.winner;
      return {
        mode: 'relay',
        score: r.score.slice(),
        rounds: state.round,
        cap,
        draw: w === null
      };
    }
    if (state.mode !== 'coop') return null;
    const st = state.stats;
    const result = {
      mode: 'coop',
      rounds: st.roundsSurvived,
      zombiesKilled: st.zombiesKilled,
      kills: state.players.map(p => st.kills[p.id] || 0),
      deaths: state.players.map(p => hasOwn(st.deaths, p.id) ? st.deaths[p.id] : null)
    };
    if (state.boss) {
      const b = state.boss;
      // hp is on the zombie object (not state.boss); look it up by id
      const bz = b.id !== null ? state.zombies.find(z => z.id === b.id) : null;
      // before entry: maxHp is 0; report planned HP = 9 × currently living players
      const living = state.players.filter(p => p.alive).length;
      const maxHp = b.maxHp > 0 ? b.maxHp : rules.BOSS_HP_PER * living;
      const hp = b.maxHp > 0 ? (bz ? bz.hp : 0) : maxHp;
      result.round = state.round;
      result.boss = {
        outcome: b.outcome,
        hp,
        maxHp,
        pos: b.pos,
        len: b.route ? b.route.length : 25,
        dmg: state.players.map(p => st.bossDmg[p.id] || 0)
      };
    }
    return result;
  }

  // Shot / strike target: a player index, or a zombie id 'z<n>' (co-op; the engine rejects allies).
  const validTarget = t => (Number.isInteger(t) && t >= 0 && t < state.players.length) ||
    (typeof t === 'string' && /^z[1-9][0-9]{0,8}$/.test(t));

  function finish() {
    stopTimers();
    const winner = state.winner === undefined ? null : state.winner;
    const result = getResult();
    events.push(result ? { type: 'over', winner, result } : { type: 'over', winner });
    flush();
    onOver(winner, result);
  }

  // Returns true if the engine accepted the move.
  function doMove(pid, to) {
    if (typeof to !== 'string' || !hasOwn(rules.reachable(state, pid), to)) return false;
    // walkedPath: the nodes the move will walk (a sword strike walks around the other figures; a mine, or an
    // epic on a strike's way, ends it early); fx swordHit / swordStep follow the move event
    const path = Array.from(rules.walkedPath(state, pid, to));
    const before = path.slice(1).map(id => ({
      id,
      item: rules.itemAt(state, id),
      readyAt: state.items[id] ? state.items[id].readyAt : null
    }));
    if (!rules.move(state, pid, to)) return false;
    const pickups = before
      .filter(b => b.item !== null && state.items[b.id].readyAt !== b.readyAt)
      .map(b => ({ id: b.id, item: b.item }));
    events.push({ type: 'move', pid, path, pickups });
    events.push(...rules.drainFx(state));
    return true;
  }

  function doShoot(pid, target) {
    if (!validTarget(target)) return false;
    const r = rules.shoot(state, pid, target, rng);
    if (!r) return false;
    const ev = {
      type: 'shot', pid, target,
      roll: r.roll, hit: r.hit, damage: r.damage, burst: r.burst, shielded: r.shielded,
      epicBurst: r.epicBurst, epicShield: r.epicShield
    };
    if (typeof target === 'string') ev.killed = !!r.killed;   // zombie shot; zombieDie fx follows
    events.push(ev);
    events.push(...rules.drainFx(state));
    return true;
  }

  // Returns true if the engine accepted the jump.
  function doJump(pid, to) {
    if (typeof to !== 'string') return false;
    if (rules.jumpTargets(state, pid).indexOf(to) < 0) return false;
    const from = state.players[pid].node;
    const beforeItem = rules.itemAt(state, to);
    const beforeReadyAt = state.items[to] ? state.items[to].readyAt : null;
    if (!rules.jump(state, pid, to)) return false;
    const pickups = [];
    if (beforeItem !== null && state.items[to] && state.items[to].readyAt !== beforeReadyAt) {
      pickups.push({ id: to, item: beforeItem });
    }
    events.push({ type: 'jump', pid, from, to, pickups });
    events.push(...rules.drainFx(state));
    return true;
  }

  // Returns true if the engine placed a mine on pid's node.
  function doMine(pid) {
    if (!rules.placeMine(state, pid)) return false;
    events.push(...rules.drainFx(state));   // mineSet (hidden ones reach the owner only)
    return true;
  }

  // Infection: returns true if the engine accepted pid's bite on seat target (fx bite, then any conversion fx).
  function doBite(pid, target) {
    if (!Number.isInteger(target)) return false;
    if (!rules.bite(state, pid, target)) return false;
    events.push(...rules.drainFx(state));
    return true;
  }

  // Returns true if the engine accepted the in-place sword strike on target (fx swordHit).
  function doStrike(pid, target) {
    if (!validTarget(target)) return false;
    if (!rules.swordStrike(state, pid, target)) return false;
    events.push(...rules.drainFx(state));
    return true;
  }

  function botStep() {
    const pid = state.turn;
    const act = rules.botAction(state, pid);
    let ok = false;
    if (act.type === 'move')       ok = doMove(pid, act.to);
    else if (act.type === 'shoot') ok = doShoot(pid, act.target);
    else if (act.type === 'jump')  ok = doJump(pid, act.to);
    else if (act.type === 'mine')  ok = doMine(pid);
    else if (act.type === 'strike') ok = doStrike(pid, act.target);
    else if (act.type === 'bite')  ok = doBite(pid, act.target);
    if (state.over !== null) { finish(); return; }
    if (!ok) { nextTurn(); return; }   // 'end' or engine rejected: never loop
    flush();
    scheduleBotStep();
  }

  // ---- interface ----

  function start() {
    state = rules.newGame(seq, rng, seats.map(s => ({ name: s.name, human: s.human })), { mode });
    // Redraw epicSeed from the server's own rng so it cannot be derived from itemSeed
    // by an observer of item respawns (M1 security: epicSeed was deterministically derived
    // from itemSeed in rules.newGame; server rng has advanced past the client's view).
    state.epicSeed = Math.floor(rng() * 4294967296);
    // zombieSeed is derived from itemSeed too: redraw it the same way (co-op only, versus rng unchanged)
    if (state.mode === 'coop') state.zombieSeed = Math.floor(rng() * 4294967296);
    // boss: re-pick the route with an independent server draw so it is not derived from zombieSeed
    if (state.boss) rules.bossPickRoute(state, rng());
    // infectSeed too (infection only). The first infected seat is already drawn from the derived value; the
    // redraw keeps respawn nodes unpredictable to an observer who knows itemSeed.
    if (state.mode === 'infection') state.infectSeed = Math.floor(rng() * 4294967296);
    beginTurn();
  }

  // Intent from seat pid. Returns true if accepted (state broadcast), false if invalid.
  function intent(pid, obj) {
    if (disposed || !state || state.over !== null) return false;
    if (state.turn !== pid || seats[pid].isBot || !state.players[pid].alive) return false;
    if (rules.inZombiePhase(state)) return false;   // zombies are moving: no player acts
    if (obj.t === 'end') { nextTurn(); return true; }
    let ok = false;
    if (obj.t === 'move')       ok = doMove(pid, obj.to);
    else if (obj.t === 'shoot') ok = doShoot(pid, obj.target);
    else if (obj.t === 'jump')  ok = doJump(pid, obj.to);
    else if (obj.t === 'mine')  ok = doMine(pid);
    else if (obj.t === 'strike') ok = doStrike(pid, obj.target);
    else if (obj.t === 'bite')  ok = doBite(pid, obj.target);
    if (!ok) return false;
    if (state.over !== null) finish();
    else if (!state.players[pid].alive) nextTurn();   // killed by a mine on its own move
    else flush();
    return true;
  }

  // Bot takes the seat (after disconnect grace / leave). Caller flushes.
  // left: the human left for good (explicit leave). In co-op that seat no longer keeps the game alive
  // (checkOver ignores it), so the game may end right here.
  function takeover(pid, left) {
    if (disposed || !state || state.over !== null) return;
    if (left && state.mode === 'coop' && !state.players[pid].left) {
      state.players[pid].left = true;
      rules.checkOver(state);
      if (state.over !== null) { finish(); return; }
    }
    if (seats[pid].isBot) return;
    seats[pid].isBot = true;
    state.players[pid].isBot = true;
    state.players[pid].profile = 'cautious';
    events.push({ type: 'botTakeover', pid });
    if (state.turn === pid && !rules.inZombiePhase(state)) {   // mid-phase: the phase timer runs on
      stopTimers();          // cancels the human turn timer
      scheduleBotStep();     // bot finishes the remaining actions
    }
  }

  // Human is back on a bot-driven seat. Caller flushes.
  function humanBack(pid) {
    if (disposed || !state || state.over !== null || !seats[pid].isBot || !seats[pid].human) return;
    seats[pid].isBot = false;
    state.players[pid].isBot = false;
    state.players[pid].profile = null;
    events.push({ type: 'humanBack', pid });
    if (state.turn === pid && !rules.inZombiePhase(state)) {
      stopTimers();          // pending bot step never runs: one driver only
      startHumanTimer();     // fresh TURN_MS for the remaining actions
    }
  }

  function dispose() {
    disposed = true;
    stopTimers();
  }

  return { start, intent, takeover, humanBack, flush, stateMsg, dispose, getRound, getResult };
}

module.exports = { createGame };
