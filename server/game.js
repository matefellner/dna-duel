'use strict';

// Per-room game runner: engine state, turn timer, bot step loop.
// The hub owns connections, rooms and seats; it calls start / intent /
// takeover / humanBack / flush / dispose. All timers here are tied to a
// turn token, so a late fire after a turn change (or dispose) is a no-op.

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// seats: the room's 4 seat objects (index = pid); game writes seat.isBot.
// broadcast(msg): send to every connected seat. onOver(winner): game ended.
// onError(err): a timer callback threw (default: rethrow).
function createGame({ rules, rng, seq, seats, turnMs, botStepMs, broadcast, onOver, onError, onRound }) {
  let state    = null;
  let events   = [];
  let token    = 0;     // bumped on every turn change / driver change / dispose
  let turnTimer = null;
  let botTimer  = null;
  let deadline  = null; // Date.now() ms when the current human turn times out
  let disposed  = false;

  function snapshot() {
    const copy = Object.assign({}, state);
    delete copy.map;
    delete copy.log;
    return JSON.parse(JSON.stringify(copy));
  }

  function stateMsg(evts) {
    return {
      t: 'state',
      state: snapshot(),
      events: evts,
      turnMs: deadline === null ? null : Math.max(0, deadline - Date.now())
    };
  }

  // Send pending events (possibly none) with the current state to the room.
  function flush() {
    if (!state) return;
    const evts = events;
    events = [];
    broadcast(stateMsg(evts));
  }

  function stopTimers() {
    token++;
    if (turnTimer) { clearTimeout(turnTimer); turnTimer = null; }
    if (botTimer)  { clearTimeout(botTimer);  botTimer  = null; }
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
    events.push({ type: 'turn', pid, roll: state.lastRoll, actions: state.actions });
    if (seats[pid].isBot) scheduleBotStep();
    else startHumanTimer();
    flush();
  }

  function nextTurn() {
    const before = state.round;
    rules.endTurn(state);
    if (onRound && state.round !== before) onRound(state.round);   // once per round, not per turn
    beginTurn();
  }

  function getRound() { return state ? state.round : 0; }

  function finish() {
    stopTimers();
    const winner = state.winner === undefined ? null : state.winner;
    events.push({ type: 'over', winner });
    flush();
    onOver(winner);
  }

  // Returns true if the engine accepted the move.
  function doMove(pid, to) {
    if (typeof to !== 'string' || !hasOwn(rules.reachable(state, pid), to)) return false;
    const path = Array.from(rules.shortestPath(state.map, state.players[pid].node, to));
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
    return true;
  }

  function doShoot(pid, target) {
    if (!Number.isInteger(target) || target < 0 || target >= state.players.length) return false;
    const r = rules.shoot(state, pid, target, rng);
    if (!r) return false;
    events.push({
      type: 'shot', pid, target,
      roll: r.roll, hit: r.hit, damage: r.damage, burst: r.burst, shielded: r.shielded
    });
    return true;
  }

  function botStep() {
    const pid = state.turn;
    const act = rules.botAction(state, pid);
    let ok = false;
    if (act.type === 'move')       ok = doMove(pid, act.to);
    else if (act.type === 'shoot') ok = doShoot(pid, act.target);
    if (state.over !== null) { finish(); return; }
    if (!ok) { nextTurn(); return; }   // 'end' or engine rejected: never loop
    flush();
    scheduleBotStep();
  }

  // ---- interface ----

  function start() {
    state = rules.newGame(seq, rng, seats.map(s => ({ name: s.name, human: s.human })));
    beginTurn();
  }

  // Intent from seat pid. Returns true if accepted (state broadcast), false if invalid.
  function intent(pid, obj) {
    if (disposed || !state || state.over !== null) return false;
    if (state.turn !== pid || seats[pid].isBot || !state.players[pid].alive) return false;
    if (obj.t === 'end') { nextTurn(); return true; }
    let ok = false;
    if (obj.t === 'move')       ok = doMove(pid, obj.to);
    else if (obj.t === 'shoot') ok = doShoot(pid, obj.target);
    if (!ok) return false;
    if (state.over !== null) finish();
    else flush();
    return true;
  }

  // Bot takes the seat (after disconnect grace / leave). Caller flushes.
  function takeover(pid) {
    if (disposed || !state || state.over !== null || seats[pid].isBot) return;
    seats[pid].isBot = true;
    state.players[pid].isBot = true;
    state.players[pid].profile = 'cautious';
    events.push({ type: 'botTakeover', pid });
    if (state.turn === pid) {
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
    if (state.turn === pid) {
      stopTimers();          // pending bot step never runs: one driver only
      startHumanTimer();     // fresh TURN_MS for the remaining actions
    }
  }

  function dispose() {
    disposed = true;
    stopTimers();
  }

  return { start, intent, takeover, humanBack, flush, stateMsg, dispose, getRound };
}

module.exports = { createGame };
