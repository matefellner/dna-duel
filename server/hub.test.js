'use strict';
const test   = require('node:test');
const assert = require('node:assert');
const { createHub, GRACE_MS, MAX_ROOMS } = require('./hub.js');
const { loadRules } = require('./rules.js');

const rules = loadRules();

// ---- helpers ----
function mkHub(rngFn) {
  return createHub({ rules, rng: rngFn || (() => Math.random()) });
}

function mkSend() {
  const msgs = [];
  const fn = obj => msgs.push(JSON.parse(JSON.stringify(obj))); // snapshot
  return { fn, msgs };
}

function last(msgs) { return msgs[msgs.length - 1]; }

// ---- tests ----

test('hello validates name', () => {
  const hub = mkHub();
  const { fn, msgs } = mkSend();
  const cid = hub.open(fn);

  hub.message(cid, { t: 'hello', token: 'tok1', name: 'ab' }); // too short
  assert.equal(last(msgs).t, 'error');
  assert.equal(last(msgs).code, 'name');

  hub.message(cid, { t: 'hello', token: 'tok1', name: '  xy ' }); // trimmed to 2 chars
  assert.equal(last(msgs).t, 'error');
  assert.equal(last(msgs).code, 'name');

  hub.message(cid, { t: 'hello', token: 'tok1', name: 'Alice' });
  // me is sent first, then lobby (to the new connection)
  const meMsg = msgs.find(m => m.t === 'me');
  assert.ok(meMsg, 'should receive me');
  assert.equal(meMsg.name, 'Alice');
});

test('create and lobby list', () => {
  const hub = mkHub();
  const { fn: s1, msgs: m1 } = mkSend();
  const { fn: s2, msgs: m2 } = mkSend();
  const c1 = hub.open(s1);
  const c2 = hub.open(s2);

  hub.message(c1, { t: 'hello', token: 'tok1', name: 'Alice' });
  hub.message(c2, { t: 'hello', token: 'tok2', name: 'Bob' });

  // c1 creates a public room
  hub.message(c1, { t: 'create', public: true });
  // c1 gets a room message
  assert.equal(last(m1).t, 'room');
  assert.equal(last(m1).status, 'waiting');
  // c2 gets a lobby update (public waiting room)
  const lobbyMsg = m2.filter(m => m.t === 'lobby').at(-1);
  assert.ok(lobbyMsg, 'c2 should receive lobby');
  assert.equal(lobbyMsg.rooms.length, 1);
  assert.equal(lobbyMsg.rooms[0].host, 'Alice');

  // c2 creates a private room
  const { fn: s3, msgs: m3 } = mkSend();
  const c3 = hub.open(s3);
  hub.message(c3, { t: 'hello', token: 'tok3', name: 'Carol' });
  hub.message(c3, { t: 'create', public: false });
  // lobby for c2 should still show only 1 public room (Alice's)
  const lobbyMsg2 = m2.filter(m => m.t === 'lobby').at(-1);
  assert.equal(lobbyMsg2.rooms.length, 1);
});

test('rejoin own waiting room – solo host: room survives', () => {
  const hub = mkHub();
  const { fn: s1, msgs: m1 } = mkSend();
  const c1 = hub.open(s1);
  hub.message(c1, { t: 'hello', token: 'tok1', name: 'Alice' });
  hub.message(c1, { t: 'create', public: true });
  const code = m1.filter(m => m.t === 'room').at(-1).code;

  // Simulate reload: new connection, same token, send hello then join
  const { fn: s2, msgs: m2 } = mkSend();
  const c2 = hub.open(s2);
  hub.message(c1, {}); // old conn still alive but we simulate a new one joining same code
  hub.message(c2, { t: 'hello', token: 'tok1', name: 'Alice' });
  // hello with same token should take over the seat; then client sends join
  hub.message(c2, { t: 'join', code });

  assert.equal(hub.roomCount(), 1, 'room must survive idempotent rejoin');
  const roomMsg = m2.filter(m => m.t === 'room').at(-1);
  assert.ok(roomMsg, 'must receive room state');
  assert.equal(roomMsg.seats.length, 1, 'no duplicate seat');
  assert.equal(roomMsg.hostSeat, 0, 'hostSeat unchanged');
});

test('rejoin own waiting room – 2-player: room survives, hostSeat unchanged', () => {
  const hub = mkHub();
  const { fn: s1, msgs: m1 } = mkSend();
  const { fn: s2, msgs: m2 } = mkSend();
  const c1 = hub.open(s1);
  const c2 = hub.open(s2);
  hub.message(c1, { t: 'hello', token: 'tok1', name: 'Alice' });
  hub.message(c2, { t: 'hello', token: 'tok2', name: 'Bob' });
  hub.message(c1, { t: 'create', public: true });
  const code = m1.filter(m => m.t === 'room').at(-1).code;
  hub.message(c2, { t: 'join', code });
  const afterJoin = m1.filter(m => m.t === 'room').at(-1);
  const originalHostSeat = afterJoin.hostSeat;

  // Bob sends duplicate join (simulates reconnect client resending join)
  hub.message(c2, { t: 'join', code });

  assert.equal(hub.roomCount(), 1, 'room must survive duplicate join');
  const roomMsg = m1.filter(m => m.t === 'room').at(-1);
  assert.equal(roomMsg.seats.length, 2, 'no duplicate seat for Bob');
  assert.equal(roomMsg.hostSeat, originalHostSeat, 'hostSeat unchanged');
});

test('join by code – happy path and errors', () => {
  const hub = mkHub();
  const { fn: s1, msgs: m1 } = mkSend();
  const { fn: s2, msgs: m2 } = mkSend();
  const c1 = hub.open(s1);
  const c2 = hub.open(s2);

  hub.message(c1, { t: 'hello', token: 'tok1', name: 'Alice' });
  hub.message(c2, { t: 'hello', token: 'tok2', name: 'Bob' });

  hub.message(c1, { t: 'create', public: true });
  const roomMsg = m1.filter(m => m.t === 'room').at(-1);
  const code = roomMsg.code;

  // nosuch
  hub.message(c2, { t: 'join', code: 'ZZZZ' });
  assert.equal(last(m2).t, 'error');
  assert.equal(last(m2).code, 'nosuch');

  // happy join
  hub.message(c2, { t: 'join', code });
  assert.equal(last(m2).t, 'room');
  assert.equal(last(m2).seats.length, 2);
  // c1 also gets updated room
  assert.equal(last(m1).t, 'room');
  assert.equal(last(m1).seats.length, 2);

  // fill room to 4
  for (let i = 3; i <= 4; i++) {
    const { fn, msgs } = mkSend();
    const c = hub.open(fn);
    hub.message(c, { t: 'hello', token: `tok${i}`, name: `Player${i}` });
    hub.message(c, { t: 'join', code });
  }

  // 5th person should get full error
  const { fn: s5, msgs: m5 } = mkSend();
  const c5 = hub.open(s5);
  hub.message(c5, { t: 'hello', token: 'tok5', name: 'Eve' });
  hub.message(c5, { t: 'join', code });
  assert.equal(last(m5).t, 'error');
  assert.equal(last(m5).code, 'full');
});

test('name suffix', () => {
  const hub = mkHub();
  const { fn: s1, msgs: m1 } = mkSend();
  const { fn: s2, msgs: m2 } = mkSend();
  const c1 = hub.open(s1);
  const c2 = hub.open(s2);

  hub.message(c1, { t: 'hello', token: 'tok1', name: 'Alice' });
  hub.message(c2, { t: 'hello', token: 'tok2', name: 'Alice' });

  hub.message(c1, { t: 'create', public: true });
  const code = m1.filter(m => m.t === 'room').at(-1).code;

  hub.message(c2, { t: 'join', code });
  const roomForC2 = m2.filter(m => m.t === 'room').at(-1);
  const c2Seat = roomForC2.seats.find(s => s.you);
  assert.equal(c2Seat.name, 'Alice 2');
});

test('host handover', () => {
  const hub = mkHub();
  const { fn: s1, msgs: m1 } = mkSend();
  const { fn: s2, msgs: m2 } = mkSend();
  const c1 = hub.open(s1);
  const c2 = hub.open(s2);

  hub.message(c1, { t: 'hello', token: 'tok1', name: 'Alice' });
  hub.message(c2, { t: 'hello', token: 'tok2', name: 'Bob' });

  hub.message(c1, { t: 'create', public: true });
  const code = m1.filter(m => m.t === 'room').at(-1).code;

  hub.message(c2, { t: 'join', code });

  // Alice (host, hostSeat=0) leaves
  hub.message(c1, { t: 'leave' });

  // Bob should now be the only one, hostSeat=0
  const roomAfter = m2.filter(m => m.t === 'room').at(-1);
  assert.equal(roomAfter.seats.length, 1);
  assert.equal(roomAfter.hostSeat, 0);
  assert.equal(roomAfter.seats[0].name, 'Bob');
});

test('waiting disconnect grace – back within 15s keeps seat', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });

  const hub = mkHub();
  const { fn: s1, msgs: m1 } = mkSend();
  const { fn: s2, msgs: m2 } = mkSend();
  const c1 = hub.open(s1);
  const c2 = hub.open(s2);

  hub.message(c1, { t: 'hello', token: 'tok1', name: 'Alice' });
  hub.message(c2, { t: 'hello', token: 'tok2', name: 'Bob' });
  hub.message(c1, { t: 'create', public: true });
  const code = m1.filter(m => m.t === 'room').at(-1).code;
  hub.message(c2, { t: 'join', code });

  // c2 disconnects
  hub.close(c2);

  // Advance to just before grace expiry (< GRACE_MS)
  t.mock.timers.tick(GRACE_MS - 1);

  // Reconnect c2 with same token
  const { fn: s2b, msgs: m2b } = mkSend();
  const c2b = hub.open(s2b);
  hub.message(c2b, { t: 'hello', token: 'tok2', name: 'Bob' });

  // Should get room message (not lobby)
  assert.equal(last(m2b).t, 'room');
  const roomMsg = last(m2b);
  assert.equal(roomMsg.seats.length, 2, 'both seats still present');
  const bobSeat = roomMsg.seats.find(s => s.you);
  assert.ok(bobSeat, 'Bob seat found');
  assert.equal(bobSeat.connected, true);
});

test('waiting disconnect grace – after 15s seat is freed', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });

  const hub = mkHub();
  const { fn: s1, msgs: m1 } = mkSend();
  const { fn: s2, msgs: m2 } = mkSend();
  const c1 = hub.open(s1);
  const c2 = hub.open(s2);

  hub.message(c1, { t: 'hello', token: 'tok1', name: 'Alice' });
  hub.message(c2, { t: 'hello', token: 'tok2', name: 'Bob' });
  hub.message(c1, { t: 'create', public: true });
  const code = m1.filter(m => m.t === 'room').at(-1).code;
  hub.message(c2, { t: 'join', code });

  // c2 disconnects
  hub.close(c2);

  // Advance past grace period
  t.mock.timers.tick(GRACE_MS + 1);

  // c1 should see only 1 seat now
  const roomAfter = m1.filter(m => m.t === 'room').at(-1);
  assert.equal(roomAfter.seats.length, 1);
  assert.equal(roomAfter.seats[0].name, 'Alice');
});

test('empty room deleted', () => {
  const hub = mkHub();
  const { fn: s1, msgs: m1 } = mkSend();
  const { fn: s2, msgs: m2 } = mkSend();
  const c1 = hub.open(s1);
  const c2 = hub.open(s2);

  hub.message(c1, { t: 'hello', token: 'tok1', name: 'Alice' });
  hub.message(c2, { t: 'hello', token: 'tok2', name: 'Bob' });
  hub.message(c1, { t: 'create', public: true });
  const code = m1.filter(m => m.t === 'room').at(-1).code;

  hub.message(c1, { t: 'leave' });

  // Room should be gone; c2 lobby should not list it
  const lobbyMsg = m2.filter(m => m.t === 'lobby').at(-1);
  assert.equal(lobbyMsg.rooms.length, 0);

  // Trying to join the now-deleted room should give nosuch
  hub.message(c2, { t: 'join', code });
  assert.equal(last(m2).t, 'error');
  assert.equal(last(m2).code, 'nosuch');
});

test('same token twice – old connection gets replaced', () => {
  const hub = mkHub();
  const { fn: s1, msgs: m1 } = mkSend();
  const { fn: s2, msgs: m2 } = mkSend();
  const c1 = hub.open(s1);

  hub.message(c1, { t: 'hello', token: 'shared-tok', name: 'Alice' });
  hub.message(c1, { t: 'create', public: true });

  // Second connection with same token
  const c2 = hub.open(s2);
  hub.message(c2, { t: 'hello', token: 'shared-tok', name: 'Alice' });

  // Old connection gets replaced error
  assert.ok(m1.some(m => m.t === 'error' && m.code === 'replaced'));

  // New connection gets me + room (since it took over the seat)
  assert.ok(m2.some(m => m.t === 'me'));
  assert.ok(m2.some(m => m.t === 'room'));
});

test('room limit', () => {
  // Fill MAX_ROOMS rooms, next create should fail
  const hub = mkHub();
  for (let i = 0; i < MAX_ROOMS; i++) {
    const { fn } = mkSend();
    const c = hub.open(fn);
    hub.message(c, { t: 'hello', token: `tok-${i}`, name: `Player${i}` });
    hub.message(c, { t: 'create', public: false });
  }
  const { fn: sfail, msgs: mfail } = mkSend();
  const cfail = hub.open(sfail);
  hub.message(cfail, { t: 'hello', token: 'tok-fail', name: 'Extra' });
  hub.message(cfail, { t: 'create', public: false });
  assert.equal(last(mfail).t, 'error');
  assert.equal(last(mfail).code, 'limit');
});

// ======================= Task 3: games, timers, bots =======================
const { TURN_MS, BOT_STEP_MS, ZOMBIE_STEP_MS, ZOMBIE_HIT_MS, ZOMBIE_BEAT_MAX_MS, ENDED_TTL_MS, ABANDON_MS } = require('./hub.js');

const NAMES = ['Alice', 'Bob', 'Carol', 'Dave'];
const statesOf = msgs => msgs.filter(m => m.t === 'state');
const eventsOf = msgs => statesOf(msgs).flatMap(m => m.events);
const lastOf   = (msgs, t) => msgs.filter(m => m.t === t).at(-1);
// Engine-usable state from a `state` message (map rebuilt from the board seq)
const full = msg => Object.assign({}, msg.state, { map: rules.buildMap('ACTG') });

// Room with nHumans humans (Alice hosts), mock timers on; not started.
function gameRoom(t, nHumans, seed = 7, rulesObj = rules) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const hub = createHub({ rules: rulesObj, rng: rules.makeRng(seed) });
  const ps = [];
  for (let i = 0; i < nHumans; i++) {
    const { fn, msgs } = mkSend();
    const cid = hub.open(fn);
    hub.message(cid, { t: 'hello', token: 'tok' + i, name: NAMES[i] });
    ps.push({ cid, msgs });
  }
  hub.message(ps[0].cid, { t: 'create', public: true });
  const code = lastOf(ps[0].msgs, 'room').code;
  for (let i = 1; i < nHumans; i++) hub.message(ps[i].cid, { t: 'join', code });
  return { hub, ps, code };
}

// MockTimers.tick does not run timers scheduled during the same tick, so
// advance in small steps to let setTimeout chains (bot loop) play out.
function advance(t, ms, step = 100) {
  for (let left = ms; left > 0; left -= step) t.mock.timers.tick(Math.min(step, left));
}

function startedGame(t, nHumans, seed) {
  const g = gameRoom(t, nHumans, seed);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  return g;
}

function stranger(hub, name = 'Zed') {
  const { fn, msgs } = mkSend();
  const cid = hub.open(fn);
  hub.message(cid, { t: 'hello', token: 'tok-' + name, name });
  return { cid, msgs };
}

test('lobby is pushed once per round, not once per turn', (t) => {
  const g = startedGame(t, 1, 11);
  const obs = stranger(g.hub);
  const lobbies = () => obs.msgs.filter(m => m.t === 'lobby').length;
  const turns = () => eventsOf(g.ps[0].msgs).filter(e => e.type === 'turn').length;
  const round = () => lastOf(g.ps[0].msgs, 'state').state.round;
  const l0 = lobbies(), t0 = turns(), r0 = round();
  advance(t, 3 * TURN_MS + 40 * BOT_STEP_MS);
  const st = lastOf(g.ps[0].msgs, 'state').state;
  const dl = lobbies() - l0, dt = turns() - t0, dr = round() - r0;
  assert.ok(dr >= 2, 'several rounds played: ' + dr);
  assert.ok(dt > dr + 1, 'more turns than rounds: ' + dt + ' vs ' + dr);
  assert.ok(dl <= dr + (st.over !== null ? 1 : 0), 'lobby pushes ' + dl + ' <= rounds ' + dr);
});

test('start fills bots', (t) => {
  const { hub, ps } = gameRoom(t, 2);
  const obs = stranger(hub);
  assert.equal(lastOf(obs.msgs, 'lobby').rooms.length, 1);

  hub.message(ps[0].cid, { t: 'start' });

  const room = lastOf(ps[0].msgs, 'room');
  assert.equal(room.status, 'playing');
  assert.deepEqual(room.seats.map(s => s.name),  ['Alice', 'Bob', 'Bot 1', 'Bot 2']);
  assert.deepEqual(room.seats.map(s => s.human), [true, true, false, false]);
  assert.deepEqual(room.seats.map(s => s.isBot), [false, false, true, true]);
  assert.deepEqual(room.seats.map(s => s.you),   [true, false, false, false]);
  assert.equal(lastOf(ps[1].msgs, 'room').seats[1].you, true);
  assert.equal(lastOf(obs.msgs, 'lobby').rooms.length, 0, 'playing room leaves the lobby');

  for (const p of ps) {
    const st = lastOf(p.msgs, 'state');
    assert.ok(st, 'state broadcast');
    assert.equal(st.state.map, undefined, 'no map on the wire');
    assert.deepEqual(st.state.players.map(pl => pl.name), ['Alice', 'Bob', 'Bot 1', 'Bot 2']);
    assert.equal(st.state.turn, 0);
    assert.equal(st.turnMs, TURN_MS);
    assert.deepEqual(st.events, [{ type: 'turn', pid: 0, roll: st.state.lastRoll, actions: st.state.actions }]);
  }
});

test('notHost', (t) => {
  const { hub, ps } = gameRoom(t, 2);
  hub.message(ps[1].cid, { t: 'start' });
  assert.equal(last(ps[1].msgs).t, 'error');
  assert.equal(last(ps[1].msgs).code, 'notHost');
  assert.equal(lastOf(ps[0].msgs, 'room').status, 'waiting');
  assert.equal(statesOf(ps[0].msgs).length, 0);

  const z = stranger(hub);
  hub.message(z.cid, { t: 'start' });
  assert.equal(last(z.msgs).code, 'invalid');
});

test('intent out of turn', (t) => {
  const { hub, ps } = startedGame(t, 2);
  const z = stranger(hub);
  const st0 = lastOf(ps[0].msgs, 'state');
  const someNode = Object.keys(rules.reachable(full(st0), 0))[0];
  const before = ps.map(p => statesOf(p.msgs).length);

  const bad = [
    [ps[1], { t: 'move', to: someNode }],      // Bob, not on turn
    [ps[1], { t: 'shoot', target: 0 }],
    [ps[1], { t: 'end' }],
    [z,     { t: 'move', to: someNode }],      // not in a game
    [z,     { t: 'end' }],
    [ps[0], { t: 'move', to: 42 }],            // malformed from the player on turn
    [ps[0], { t: 'move' }],
    [ps[0], { t: 'move', to: '__proto__' }],
    [ps[0], { t: 'move', to: 'constructor' }],
    [ps[0], { t: 'move', to: 'nope' }],
    [ps[0], { t: 'shoot', target: 'x' }],
    [ps[0], { t: 'shoot', target: 0 }],        // self
    [ps[0], { t: 'shoot', target: 1 }],        // out of range
    [ps[0], { t: 'shoot', target: 9 }],
  ];
  for (const [p, intent] of bad) {
    hub.message(p.cid, intent);
    assert.equal(last(p.msgs).t, 'error', JSON.stringify(intent));
    assert.equal(last(p.msgs).code, 'invalid', JSON.stringify(intent));
  }
  assert.deepEqual(ps.map(p => statesOf(p.msgs).length), before, 'no state change broadcast');

  // Timers unchanged: Alice still times out at exactly TURN_MS.
  t.mock.timers.tick(TURN_MS - 1);
  assert.deepEqual(ps.map(p => statesOf(p.msgs).length), before);
  t.mock.timers.tick(1);
  const st = lastOf(ps[1].msgs, 'state');
  assert.deepEqual(st.events[0], { type: 'timeout', pid: 0 });
  assert.equal(st.state.actions, st.events[1].actions);
});

test('move and shot events', (t) => {
  const { hub, ps } = startedGame(t, 1, 3);
  const alice = ps[0];

  // Human move: event carries the shortest path and real pickups.
  const st0 = lastOf(alice.msgs, 'state');
  const s0  = full(st0);
  const from = s0.players[0].node;
  const reach = rules.reachable(s0, 0);
  // prefer a destination whose path crosses an available item
  const dest = Object.keys(reach).find(id =>
    rules.shortestPath(s0.map, from, id).slice(1).some(n => rules.itemAt(s0, n) !== null)
  ) || Object.keys(reach)[0];
  const path = rules.shortestPath(s0.map, from, dest);
  hub.message(alice.cid, { t: 'move', to: dest });
  const st1 = lastOf(alice.msgs, 'state');
  assert.notEqual(st1, st0);
  assert.equal(st1.events.length, 1);
  const mv = st1.events[0];
  assert.equal(mv.type, 'move');
  assert.equal(mv.pid, 0);
  assert.deepEqual(mv.path, Array.from(path));
  assert.equal(st1.state.players[0].node, dest);
  for (const pk of mv.pickups) {
    assert.ok(path.includes(pk.id) && pk.id !== from);
    assert.equal(pk.item, rules.itemAt(s0, pk.id));
    assert.ok(st1.state.items[pk.id].readyAt > s0.items[pk.id].readyAt, 'item actually taken');
  }
  assert.equal(st1.turnMs, TURN_MS, 'own action does not reset the clock');

  // Play on: Alice shoots whenever she can, else ends; bots act on their own.
  let humanShot = null;
  for (let i = 0; i < 5000 && !humanShot; i++) {
    const st = lastOf(alice.msgs, 'state');
    if (st.state.over !== null) break;
    if (st.state.turn === 0) {
      const s = full(st);
      const target = [1, 2, 3].find(tid => rules.canShoot(s, 0, tid));
      if (target !== undefined) {
        hub.message(alice.cid, { t: 'shoot', target });
        humanShot = lastOf(alice.msgs, 'state').events[0];
        assert.equal(humanShot.target, target);
      } else {
        // Close in on the nearest enemy (standing still lets the bots win before she ever shoots).
        const me = s.players[0].node;
        const gap = id => Math.min(...s.players.filter(p => p.id !== 0 && p.alive)
          .map(p => rules.shortestPath(s.map, id, p.node).length));
        const dest = Object.keys(rules.reachable(s, 0)).reduce((b, id) => gap(id) < gap(b) ? id : b, me);
        if (dest !== me) hub.message(alice.cid, { t: 'move', to: dest });
        else hub.message(alice.cid, { t: 'end' });
      }
    } else {
      t.mock.timers.tick(BOT_STEP_MS);
    }
  }
  assert.ok(humanShot, 'Alice got a shot in');
  assert.equal(humanShot.type, 'shot');
  assert.equal(humanShot.pid, 0);
  assert.ok(humanShot.roll >= 1 && humanShot.roll <= 6);
  for (const k of ['hit', 'burst', 'shielded']) assert.equal(typeof humanShot[k], 'boolean');
  assert.equal(typeof humanShot.damage, 'number');

  const botShot = eventsOf(alice.msgs).find(e => e.type === 'shot' && e.pid !== 0);
  assert.ok(botShot, 'bots shoot too');
});

test('turn timeout', (t) => {
  const { ps } = startedGame(t, 2);
  const n = statesOf(ps[1].msgs).length;
  t.mock.timers.tick(TURN_MS - 1);
  assert.equal(statesOf(ps[1].msgs).length, n);
  t.mock.timers.tick(1);
  const st = lastOf(ps[1].msgs, 'state');
  assert.equal(statesOf(ps[1].msgs).length, n + 1);
  assert.deepEqual(st.events.map(e => e.type), ['timeout', 'turn']);
  assert.deepEqual(st.events[0], { type: 'timeout', pid: 0 });
  assert.equal(st.events[1].pid, 1);
  assert.equal(st.state.turn, 1);
  assert.equal(st.turnMs, TURN_MS);
});

test('stale turn timer', (t) => {
  const { hub, ps } = startedGame(t, 2);
  t.mock.timers.tick(TURN_MS - 100);              // 59.9 s
  hub.message(ps[0].cid, { t: 'end' });
  const afterEnd = lastOf(ps[1].msgs, 'state');
  assert.deepEqual(afterEnd.events.map(e => e.type), ['turn']);
  assert.equal(afterEnd.state.turn, 1);
  const n = statesOf(ps[1].msgs).length;

  t.mock.timers.tick(100);                        // old 60 s timer would fire here
  assert.equal(statesOf(ps[1].msgs).length, n, 'old timer is a no-op');
  t.mock.timers.tick(TURN_MS - 101);
  assert.equal(statesOf(ps[1].msgs).length, n);
  t.mock.timers.tick(1);                          // Bob's own 60 s
  const st = lastOf(ps[1].msgs, 'state');
  assert.deepEqual(st.events[0], { type: 'timeout', pid: 1 });
  assert.equal(eventsOf(ps[1].msgs).filter(e => e.type === 'timeout').length, 1);
});

test('bot steps paced', (t) => {
  const { hub, ps } = startedGame(t, 1);
  const alice = ps[0];
  hub.message(alice.cid, { t: 'end' });
  const st = lastOf(alice.msgs, 'state');
  assert.equal(st.state.turn, 1);
  assert.equal(st.turnMs, null, 'bot turn has no clock');

  for (let step = 0; step < 3; step++) {
    const n = statesOf(alice.msgs).length;
    t.mock.timers.tick(BOT_STEP_MS - 1);
    assert.equal(statesOf(alice.msgs).length, n, 'no step before 700 ms');
    t.mock.timers.tick(1);
    assert.equal(statesOf(alice.msgs).length, n + 1, 'exactly one step per 700 ms');
    const ev = lastOf(alice.msgs, 'state').events;
    assert.ok(ev.length >= 1);
    if (ev[0].type !== 'turn') assert.ok(['move', 'shot'].includes(ev[0].type));
  }
});

test('disconnect mid-turn', (t) => {
  const { hub, ps } = startedGame(t, 2);
  const bob = ps[1];
  hub.close(ps[0].cid);
  assert.equal(lastOf(bob.msgs, 'room').seats[0].connected, false);

  t.mock.timers.tick(GRACE_MS - 1);
  assert.ok(!eventsOf(bob.msgs).some(e => e.type === 'botTakeover'));
  t.mock.timers.tick(1);
  const st = lastOf(bob.msgs, 'state');
  assert.deepEqual(st.events, [{ type: 'botTakeover', pid: 0 }]);
  assert.equal(st.turnMs, null);
  assert.equal(st.state.players[0].isBot, true);
  const room = lastOf(bob.msgs, 'room');
  assert.equal(room.seats[0].isBot, true);
  assert.equal(room.seats[0].human, true);

  const n = statesOf(bob.msgs).length;
  t.mock.timers.tick(BOT_STEP_MS - 1);
  assert.equal(statesOf(bob.msgs).length, n);
  t.mock.timers.tick(1);
  assert.equal(statesOf(bob.msgs).length, n + 1, 'bot continues the turn');
  const ev = lastOf(bob.msgs, 'state').events[0];
  assert.ok(ev.pid === 0 || (ev.type === 'turn' && ev.pid === 1));

  // Alice's 60 s timer was cancelled: no timeout for pid 0, ever.
  advance(t, TURN_MS * 2);
  assert.ok(eventsOf(bob.msgs).some(e => e.type === 'timeout' && e.pid === 1), 'game went on');
  assert.ok(!eventsOf(bob.msgs).some(e => e.type === 'timeout' && e.pid === 0));
});

test('reconnect restores', (t) => {
  const { hub, ps } = startedGame(t, 2, 5);
  const bob = ps[1];
  const start = lastOf(bob.msgs, 'state');
  hub.close(ps[0].cid);
  t.mock.timers.tick(GRACE_MS);                   // takeover
  t.mock.timers.tick(BOT_STEP_MS);                // one bot step
  const mid = lastOf(bob.msgs, 'state');
  assert.equal(mid.events[0].type, 'move', 'bot made a step');
  assert.equal(mid.state.turn, 0, 'still Alice\'s turn: next bot step would end it');
  assert.notEqual(mid.state.players[0].node, start.state.players[0].node);

  // Alice comes back with her token mid bot loop.
  const { fn, msgs } = mkSend();
  const cid = hub.open(fn);
  hub.message(cid, { t: 'hello', token: 'tok0', name: 'Alice' });
  const room = lastOf(msgs, 'room');
  assert.equal(room.status, 'playing');
  assert.equal(room.seats[0].you, true);
  assert.equal(room.seats[0].isBot, false);
  assert.equal(room.seats[0].connected, true);
  const back = lastOf(msgs, 'state');
  assert.deepEqual(back.events, [{ type: 'humanBack', pid: 0 }]);
  assert.equal(back.turnMs, TURN_MS, 'fresh clock for the remaining actions');
  assert.equal(back.state.actions + back.state.freeMoves, mid.state.actions + mid.state.freeMoves);
  assert.equal(back.state.players[0].isBot, false);

  // One driver only: the bot loop is gone, the human clock runs.
  const n = statesOf(msgs).length;
  advance(t, TURN_MS - 1);
  assert.equal(statesOf(msgs).length, n, 'no bot step after reconnect');
  t.mock.timers.tick(1);
  assert.deepEqual(lastOf(msgs, 'state').events[0], { type: 'timeout', pid: 0 });

  assert.ok(eventsOf(bob.msgs).some(e => e.type === 'humanBack'));
});

test('join running', (t) => {
  const { hub, ps, code } = startedGame(t, 2);
  // With spectator-join, a stranger joins as a spectator (open room).
  // The 'full' error fires when all 4 slots are taken by humans; 'running' is unreachable.
  // Test the idempotent Bob-reconnect path which is the main intent of this test.
  const z = stranger(hub, 'Carol');
  hub.message(z.cid, { t: 'join', code });
  assert.equal(lastOf(z.msgs, 'room').status, 'playing', 'Carol joins as spectator');

  // Bob drops and comes back: seat restored via hello, join is idempotent.
  hub.close(ps[1].cid);
  const { fn, msgs } = mkSend();
  const cid = hub.open(fn);
  hub.message(cid, { t: 'hello', token: 'tok1', name: 'Bob' });
  hub.message(cid, { t: 'join', code });
  const room = lastOf(msgs, 'room');
  assert.equal(room.t, 'room');
  assert.equal(room.seats.length, 5, '4 match seats + Carol spectator');
  assert.deepEqual(room.seats.slice(0, 4).map(s => s.you), [false, true, false, false]);
  assert.equal(room.seats[1].connected, true);
  assert.ok(lastOf(msgs, 'state'), 'reconnected player gets the game state');
});

// Tick until the game is over (Alice never acts: her turns time out).
function playOut(t, msgs) {
  for (let i = 0; i < 100000; i++) {
    const over = eventsOf(msgs).find(e => e.type === 'over');
    if (over) return over;
    t.mock.timers.tick(BOT_STEP_MS);
  }
  return null;
}

test('game ends to waiting', (t) => {
  const { hub, ps, code } = startedGame(t, 1);
  const alice = ps[0];
  const over = playOut(t, alice.msgs);
  assert.ok(over, 'game ended');

  const fin = statesOf(alice.msgs).find(m => m.events.some(e => e.type === 'over'));
  assert.equal(fin.state.over, 'end');
  const alive = fin.state.players.filter(p => p.alive);
  if (over.winner === null) {
    assert.ok(!alive.some(p => p.human), 'no human alive');
    assert.ok(alive.length >= 2, 'ended immediately, not a bot-only game');
  } else {
    assert.deepEqual(alive.map(p => p.id), [over.winner]);
  }
  assert.equal(fin.turnMs, null);

  const room = lastOf(alice.msgs, 'room');
  assert.equal(room.status, 'ended');
  assert.equal(room.winner, over.winner);
  assert.equal(room.seats.length, 4);

  // no more steps after the end
  const n = statesOf(alice.msgs).length;
  advance(t, TURN_MS * 3);
  assert.equal(statesOf(alice.msgs).length, n);

  // an ended public room is listed again (joinable: see `join ended room`)
  const z = stranger(hub, 'Carol');
  assert.deepEqual(lastOf(z.msgs, 'lobby').rooms, [{ code, host: 'Alice', humans: 1, max: 4, mode: 'versus' }]);

  // host starts again
  hub.message(alice.cid, { t: 'start' });
  const room2 = lastOf(alice.msgs, 'room');
  assert.equal(room2.status, 'playing');
  assert.equal(room2.winner, null);
  assert.deepEqual(room2.seats.map(s => s.name), ['Alice', 'Bot 1', 'Bot 2', 'Bot 3']);
  const st = lastOf(alice.msgs, 'state');
  assert.equal(st.state.over, null);
  assert.equal(st.state.round, 1);
  assert.equal(st.events[0].type, 'turn');

  // the restarted game is not killed by the old game's TTL
  advance(t, ENDED_TTL_MS, 1000);
  assert.equal(hub.roomCount(), 1);
});

test('ended room expires', (t) => {
  const { hub, ps } = startedGame(t, 1);
  assert.ok(playOut(t, ps[0].msgs));
  t.mock.timers.tick(ENDED_TTL_MS - 1);
  assert.equal(hub.roomCount(), 1);
  t.mock.timers.tick(1);
  assert.equal(hub.roomCount(), 0);
  assert.equal(last(ps[0].msgs).t, 'lobby', 'member is back in the lobby');
});

test('abandon cleanup', (t) => {
  // count engine calls to prove no timer keeps working after deletion
  let calls = 0;
  const counted = {};
  for (const k of Object.keys(rules)) {
    counted[k] = typeof rules[k] === 'function'
      ? (...a) => { calls++; return rules[k](...a); }
      : rules[k];
  }
  const { hub, ps } = gameRoom(t, 2, 7, counted);
  hub.message(ps[0].cid, { t: 'start' });
  const obs = stranger(hub);
  hub.close(ps[0].cid);
  hub.close(ps[1].cid);

  advance(t, ABANDON_MS - 1);
  assert.equal(hub.roomCount(), 1, 'kept while bots play it out');
  assert.ok(calls > 100, 'bots really played meanwhile: ' + calls);
  t.mock.timers.tick(1);
  assert.equal(hub.roomCount(), 0);

  const c = calls, m = obs.msgs.length;
  t.mock.timers.runAll();
  advance(t, ENDED_TTL_MS * 2, 1000);
  assert.equal(calls, c, 'no game work after deletion');
  assert.equal(obs.msgs.length, m);
});

// ======================= final review fixes =======================

test('hello takeover leaves the room this connection was in', () => {
  const hub = mkHub();
  const a = mkSend(), b = mkSend();
  const c1 = hub.open(a.fn), c2 = hub.open(b.fn);
  hub.message(c1, { t: 'hello', token: 'tok1', name: 'Alice' });
  hub.message(c1, { t: 'create', public: true });
  const codeA = lastOf(a.msgs, 'room').code;
  hub.message(c2, { t: 'hello', token: 'tok2', name: 'Bob' });
  hub.message(c2, { t: 'create', public: true });
  assert.equal(hub.roomCount(), 2);

  // conn 2 adopts conn 1's token (and seat): room B must not linger
  hub.message(c2, { t: 'hello', token: 'tok1', name: 'Alice' });
  assert.equal(hub.roomCount(), 1, 'room B deleted, not left with a dead seat');
  const obs = stranger(hub);
  assert.deepEqual(lastOf(obs.msgs, 'lobby').rooms.map(r => r.code), [codeA]);
  const room = lastOf(b.msgs, 'room');
  assert.equal(room.code, codeA);
  assert.deepEqual(room.seats.map(s => [s.name, s.you, s.connected]), [['Alice', true, true]]);

  // repeating cannot fill MAX_ROOMS
  for (let i = 0; i < 5; i++) {
    const s = mkSend();
    const c = hub.open(s.fn);
    hub.message(c, { t: 'hello', token: 'x' + i, name: 'Xavier' });
    hub.message(c, { t: 'create', public: true });
    hub.message(c, { t: 'hello', token: 'tok1', name: 'Alice' });
  }
  assert.equal(hub.roomCount(), 1);
});

test('hello with a new token leaves the room even if the old token is not live', () => {
  const hub = mkHub();
  const b = mkSend();
  const c2 = hub.open(b.fn);
  hub.message(c2, { t: 'hello', token: 'tok2', name: 'Bob' });
  hub.message(c2, { t: 'create', public: true });
  hub.message(c2, { t: 'hello', token: 'tok9', name: 'Bob' });
  assert.equal(hub.roomCount(), 0);
  assert.equal(last(b.msgs).t, 'lobby');
});

test('re-hello with another token drops the stale token mapping', () => {
  const hub = mkHub();
  const a = mkSend(), b = mkSend();
  const c1 = hub.open(a.fn);
  hub.message(c1, { t: 'hello', token: 'tok-a', name: 'Alice' });
  hub.message(c1, { t: 'hello', token: 'tok-b', name: 'Alice' });
  const c2 = hub.open(b.fn);
  hub.message(c2, { t: 'hello', token: 'tok-a', name: 'Anna' });
  assert.ok(!a.msgs.some(m => m.code === 'replaced'), 'conn 1 no longer owns tok-a');
  hub.message(c1, { t: 'create', public: true });
  assert.equal(last(a.msgs).t, 'room', 'conn 1 still alive');
});

test('join ended room', (t) => {
  const { hub, ps, code } = startedGame(t, 2);
  assert.ok(playOut(t, ps[0].msgs));
  const carol = stranger(hub, 'Carol');
  assert.equal(lastOf(carol.msgs, 'lobby').rooms[0].humans, 2);
  hub.message(carol.cid, { t: 'join', code });

  const r = last(carol.msgs);
  assert.equal(r.t, 'room');
  assert.equal(r.status, 'ended');
  assert.equal(r.seats.length, 5, '4 match seats + the newcomer');
  assert.deepEqual(r.seats.map(s => s.you),  [false, false, false, false, true]);
  assert.deepEqual(r.seats.map(s => s.next), [true, true, false, false, true]);
  assert.equal(r.seats[4].name, 'Carol');
  assert.ok(!carol.msgs.some(m => m.t === 'state'), 'newcomer gets no old game state');
  assert.equal(lastOf(ps[0].msgs, 'room').seats.length, 5, 'members see the newcomer');
  assert.equal(lastOf(stranger(hub, 'Obs').msgs, 'lobby').rooms[0].humans, 3);

  // reconnect of a match player does not leak game state to the newcomer
  hub.close(ps[1].cid);
  const nb = mkSend();
  const cb = hub.open(nb.fn);
  hub.message(cb, { t: 'hello', token: 'tok1', name: 'Bob' });
  assert.ok(lastOf(nb.msgs, 'state'), 'Bob gets the final state back');
  assert.ok(!carol.msgs.some(m => m.t === 'state'));

  // 4 humans hold seats → full, and no longer listed
  const dave = stranger(hub, 'Dave');
  hub.message(dave.cid, { t: 'join', code });
  assert.equal(last(dave.msgs).t, 'room');
  assert.equal(lastOf(stranger(hub, 'Obs2').msgs, 'lobby').rooms.length, 0);
  const eve = stranger(hub, 'Eve');
  hub.message(eve.cid, { t: 'join', code });
  assert.equal(last(eve.msgs).code, 'full');

  // a newcomer leaving an ended room frees the seat entirely
  hub.message(dave.cid, { t: 'leave' });
  assert.equal(lastOf(ps[0].msgs, 'room').seats.length, 5);
  assert.equal(last(dave.msgs).t, 'lobby');
});

test('ended private room is joinable by code but not listed', (t) => {
  const g = gameRoom(t, 1);
  // recreate as private
  g.hub.message(g.ps[0].cid, { t: 'create', public: false });
  const code = lastOf(g.ps[0].msgs, 'room').code;
  g.hub.message(g.ps[0].cid, { t: 'start' });
  assert.ok(playOut(t, g.ps[0].msgs));
  const z = stranger(g.hub, 'Carol');
  assert.equal(lastOf(z.msgs, 'lobby').rooms.length, 0);
  g.hub.message(z.cid, { t: 'join', code });
  assert.equal(last(z.msgs).status, 'ended');
});

test('rematch includes newcomer', (t) => {
  const { hub, ps, code } = startedGame(t, 2);
  assert.ok(playOut(t, ps[0].msgs));
  hub.message(ps[1].cid, { t: 'leave' });           // Bob leaves after the match
  const carol = stranger(hub, 'Carol');
  hub.message(carol.cid, { t: 'join', code });
  assert.deepEqual(last(carol.msgs).seats.map(s => s.next), [true, false, false, false, true]);

  hub.message(ps[0].cid, { t: 'start' });
  const r = lastOf(carol.msgs, 'room');
  assert.equal(r.status, 'playing');
  assert.deepEqual(r.seats.map(s => s.name), ['Alice', 'Carol', 'Bot 1', 'Bot 2']);
  assert.deepEqual(r.seats.map(s => s.you),  [false, true, false, false]);
  const st = lastOf(carol.msgs, 'state');
  assert.ok(st, 'newcomer receives the new game');
  assert.deepEqual(st.state.players.map(p => p.name), ['Alice', 'Carol', 'Bot 1', 'Bot 2']);
  assert.equal(lastOf(ps[0].msgs, 'room').hostSeat, 0);
});

test('newcomer becomes host when no match player is connected', (t) => {
  const { hub, ps, code } = startedGame(t, 1);
  assert.ok(playOut(t, ps[0].msgs));
  hub.close(ps[0].cid);
  const carol = stranger(hub, 'Carol');
  hub.message(carol.cid, { t: 'join', code });
  assert.equal(last(carol.msgs).hostSeat, 4);
  advance(t, ABANDON_MS + 1000, 1000);
  assert.equal(hub.roomCount(), 1, 'a connected newcomer cancels the abandon timer');
  hub.message(carol.cid, { t: 'start' });
  const r = lastOf(carol.msgs, 'room');
  assert.equal(r.status, 'playing');
  assert.deepEqual(r.seats.map(s => s.name), ['Alice', 'Carol', 'Bot 1', 'Bot 2']);
  assert.equal(r.hostSeat, 1);
});

function throwingRules(key) {
  const r = Object.assign({}, rules);
  r[key] = () => { throw new Error('boom ' + key); };
  return r;
}

test('exception in a game timer is contained', (t) => {
  const errs = [];
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const hub = createHub({ rules: throwingRules('botAction'), rng: rules.makeRng(7), log: e => errs.push(e) });
  const a = mkSend();
  const c = hub.open(a.fn);
  hub.message(c, { t: 'hello', token: 'tok0', name: 'Alice' });
  hub.message(c, { t: 'create', public: true });
  const other = stranger(hub, 'Bob');
  hub.message(other.cid, { t: 'create', public: true });   // an unrelated room
  hub.message(c, { t: 'start' });
  hub.message(c, { t: 'end' });                               // → bot turn
  assert.doesNotThrow(() => advance(t, BOT_STEP_MS * 3));
  assert.equal(errs.length, 1);
  assert.equal(hub.roomCount(), 1, 'only the broken room is deleted');
  assert.equal(last(a.msgs).t, 'lobby', 'its member is back in the lobby');
});

test('exception in a message handler is contained', (t) => {
  const errs = [];
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const hub = createHub({ rules: throwingRules('reachable'), rng: rules.makeRng(7), log: e => errs.push(e) });
  const a = mkSend();
  const c = hub.open(a.fn);
  hub.message(c, { t: 'hello', token: 'tok0', name: 'Alice' });
  hub.message(c, { t: 'create', public: true });
  hub.message(c, { t: 'start' });
  assert.doesNotThrow(() => hub.message(c, { t: 'move', to: 'x' }));
  assert.equal(errs.length, 1);
  assert.equal(hub.roomCount(), 0);
  assert.equal(last(a.msgs).t, 'lobby');
  hub.message(c, { t: 'create', public: true });
  assert.equal(last(a.msgs).t, 'room', 'connection still usable');
});

test('takeover profile', (t) => {
  const { hub, ps } = startedGame(t, 2);
  const alice = ps[0];
  const bob   = ps[1];
  const startState = lastOf(bob.msgs, 'state').state;

  // Human seats start with null profile
  assert.strictEqual(startState.players[0].profile, null, 'Alice (human) profile is null');
  assert.strictEqual(startState.players[1].profile, null, 'Bob (human) profile is null');

  // Disconnect Alice → bot takeover after GRACE_MS
  hub.close(alice.cid);
  t.mock.timers.tick(GRACE_MS);
  const afterTakeover = lastOf(bob.msgs, 'state').state;
  assert.strictEqual(afterTakeover.players[0].profile, 'cautious', 'taken-over seat gets cautious');

  // Alice reconnects → humanBack clears profile
  const { fn, msgs } = mkSend();
  const cid = hub.open(fn);
  hub.message(cid, { t: 'hello', token: 'tok0', name: 'Alice' });
  const afterBack = lastOf(msgs, 'state').state;
  assert.strictEqual(afterBack.players[0].profile, null, 'returned human seat gets null profile');
});

test('lobby lists active games', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const hub = createHub({ rules, rng: rules.makeRng(7) });

  // observer outside any room
  const obs = stranger(hub);
  assert.ok(Array.isArray(lastOf(obs.msgs, 'lobby').active), 'lobby has active field');
  assert.equal(lastOf(obs.msgs, 'lobby').active.length, 0, 'no active games initially');

  // create a public room with 2 humans (Alice hosts, Bob joins)
  const a = mkSend(), ac = hub.open(a.fn);
  hub.message(ac, { t: 'hello', token: 'ta', name: 'Alice' });
  hub.message(ac, { t: 'create', public: true });
  const pubCode = lastOf(a.msgs, 'room').code;

  const p2 = mkSend(), p2c = hub.open(p2.fn);
  hub.message(p2c, { t: 'hello', token: 'tb2', name: 'Bob' });
  hub.message(p2c, { t: 'join', code: pubCode });

  // waiting: not in active
  assert.equal(lastOf(obs.msgs, 'lobby').active.length, 0, 'waiting not in active');

  hub.message(ac, { t: 'start' });

  // playing: in active with correct fields
  const afterStart = lastOf(obs.msgs, 'lobby');
  assert.equal(afterStart.active.length, 1, 'public playing room in active');
  const entry = afterStart.active[0];
  assert.equal(entry.code, pubCode, 'code matches');
  assert.equal(entry.humans, 2, 'humans count (both connected)');
  assert.equal(entry.bots, 2, 'bots count');
  assert.equal(typeof entry.round, 'number', 'round is a number');

  // private game: not in active
  const priv = mkSend(), pc = hub.open(priv.fn);
  hub.message(pc, { t: 'hello', token: 'tp', name: 'Carol' });
  hub.message(pc, { t: 'create', public: false });
  hub.message(pc, { t: 'start' });
  assert.equal(lastOf(obs.msgs, 'lobby').active.filter(r => r.code !== pubCode).length, 0, 'private not in active');

  // human disconnect: humans count drops in active entry
  hub.close(ac);
  const afterDisconnect = lastOf(obs.msgs, 'lobby');
  assert.equal(afterDisconnect.active.length, 1, 'room still active after Alice disconnect');
  assert.equal(afterDisconnect.active[0].humans, 1, 'humans drops to 1 after disconnect');
  assert.equal(afterDisconnect.active[0].bots, 3, 'disconnected seat counts as bot (seats − humans)');

  // game over: removed from active (use Bob's connection which stays open)
  const over = playOut(t, p2.msgs);
  assert.ok(over, 'game ended');
  const afterOver = lastOf(obs.msgs, 'lobby');
  assert.equal(afterOver.active.some(r => r.code === pubCode), false, 'ended not in active');
});

// ======================= Task: spectator join mid-match =======================

test('join while playing – open room, spectator appended, receives state', (t) => {
  const { hub, ps, code } = startedGame(t, 2);   // Alice + Bob + 2 bots
  const dave = stranger(hub, 'Dave');
  hub.message(dave.cid, { t: 'join', code });

  const r = lastOf(dave.msgs, 'room');
  assert.ok(r, 'spectator gets a room msg');
  assert.equal(r.status, 'playing');
  assert.equal(r.seats.length, 5, '4 match seats + spectator');
  assert.equal(r.seats[4].name, 'Dave');
  assert.ok(r.seats[4].you, 'Dave is at index 4');
  assert.ok(dave.msgs.some(m => m.t === 'state'), 'spectator receives current game state');

  // existing players see the newcomer
  assert.equal(lastOf(ps[0].msgs, 'room').seats.length, 5, 'Alice sees 5 seats');
});

test('join while playing – full room (4 humans) is rejected', (t) => {
  const { hub, ps, code } = startedGame(t, 4);   // 4 humans, no bot slots
  const dave = stranger(hub, 'Dave');
  hub.message(dave.cid, { t: 'join', code });

  const r = last(dave.msgs);
  assert.equal(r.t, 'error');
  assert.equal(r.code, 'full');
});

test('spectator intent rejected', (t) => {
  const { hub, ps, code } = startedGame(t, 2);
  const dave = stranger(hub, 'Dave');
  hub.message(dave.cid, { t: 'join', code });

  hub.message(dave.cid, { t: 'move', to: 'some-node' });
  assert.equal(last(dave.msgs).t, 'error');
  assert.equal(last(dave.msgs).code, 'invalid');
});

test('spectator disconnect – no takeover, no crash, seat marked disconnected', (t) => {
  const { hub, ps, code } = startedGame(t, 2);
  const dave = stranger(hub, 'Dave');
  hub.message(dave.cid, { t: 'join', code });
  assert.equal(lastOf(ps[0].msgs, 'room').seats.length, 5);

  hub.close(dave.cid);
  assert.equal(hub.roomCount(), 1, 'room survives spectator disconnect');
  // No crash; spectator seat marked disconnected but not taken over
  const r = lastOf(ps[0].msgs, 'room');
  assert.equal(r.seats.length, 5, 'spectator seat still tracked (just disconnected)');
  assert.equal(r.seats[4].connected, false, 'seat is disconnected');
});

test('spectator explicit leave – seat removed immediately, no crash', (t) => {
  const { hub, ps, code } = startedGame(t, 2);
  const dave = stranger(hub, 'Dave');
  hub.message(dave.cid, { t: 'join', code });

  hub.message(dave.cid, { t: 'leave' });
  assert.equal(hub.roomCount(), 1, 'room survives spectator leave');
  const r = lastOf(ps[0].msgs, 'room');
  assert.equal(r.seats.length, 4, 'spectator seat removed');
  assert.equal(last(dave.msgs).t, 'lobby', 'Dave gets sent to lobby');
});

test('spectator gets next match seat replacing a bot', (t) => {
  const { hub, ps, code } = startedGame(t, 2);   // Alice + Bob + 2 bots
  const dave = stranger(hub, 'Dave');
  hub.message(dave.cid, { t: 'join', code });

  assert.ok(playOut(t, ps[0].msgs), 'game ended');

  hub.message(ps[0].cid, { t: 'start' });
  const r = lastOf(dave.msgs, 'room');
  assert.equal(r.status, 'playing');
  const daveIdx = r.seats.findIndex(s => s.you);
  assert.ok(daveIdx >= 0 && daveIdx < 4, 'Dave got a match seat (index < 4)');
  assert.ok(lastOf(dave.msgs, 'state'), 'Dave gets new game state');
});

test('spectator receives game state broadcasts', (t) => {
  // Use 1 human so bots hold 3 of 4 seats; advance past a human turn so bots run.
  const { hub, ps, code } = startedGame(t, 1);
  const dave = stranger(hub, 'Dave');
  hub.message(dave.cid, { t: 'join', code });

  const statesBefore = dave.msgs.filter(m => m.t === 'state').length;
  // Advance past the first human turn (TURN_MS) so bots get to move.
  advance(t, TURN_MS + BOT_STEP_MS * 5);
  const statesAfter = dave.msgs.filter(m => m.t === 'state').length;
  assert.ok(statesAfter > statesBefore, 'spectator receives subsequent game state broadcasts');
});

test('active list open flag', (t) => {
  const { hub, ps, code } = startedGame(t, 2);   // 2 humans + 2 bot slots → open
  const obs = stranger(hub, 'Obs');
  const lobby = lastOf(obs.msgs, 'lobby');
  assert.equal(lobby.active.length, 1);
  assert.equal(lobby.active[0].open, true, 'room with bot slots has open=true');

  // Fill the remaining 2 spectator slots
  const c3 = stranger(hub, 'Carol');
  hub.message(c3.cid, { t: 'join', code });
  const c4 = stranger(hub, 'Dave');
  hub.message(c4.cid, { t: 'join', code });

  const obs2 = stranger(hub, 'Obs2');
  const lobby2 = lastOf(obs2.msgs, 'lobby');
  assert.equal(lobby2.active[0].open, false, 'full playing room has open=false');
});

// --- probe reproductions (I1–I3, M1) ---

test('I1: spectator join cancels pending abandon timer', (t) => {
  const { hub, ps, code } = startedGame(t, 1);
  hub.close(ps[0].cid);                    // last human gone → abandon timer starts
  const dave = stranger(hub, 'Dave');
  hub.message(dave.cid, { t: 'join', code });
  assert.equal(lastOf(dave.msgs, 'room').status, 'playing', 'spectator joined');
  advance(t, ABANDON_MS + 1000);
  assert.equal(hub.roomCount(), 1, 'room survives after ABANDON_MS when spectator joined');
});

test('I2: disconnected spectator removed after grace, slot freed', (t) => {
  const { hub, ps, code } = startedGame(t, 3);  // Alice + Bob + Carol + 1 bot
  const dave = stranger(hub, 'Dave');
  hub.message(dave.cid, { t: 'join', code });   // spectator
  hub.close(dave.cid);                          // ghost disconnect

  // Before grace expires: slot still held
  const obs = stranger(hub, 'Obs');
  const lobby1 = lastOf(obs.msgs, 'lobby');
  assert.equal(lobby1.active[0].open, false, 'slot still held immediately after disconnect');

  // After grace: spectator removed, slot freed
  advance(t, GRACE_MS + 100);
  const obs2 = stranger(hub, 'Obs2');
  const lobby2 = lastOf(obs2.msgs, 'lobby');
  assert.equal(lobby2.active[0].open, true, 'slot freed after spectator grace expires');

  // A new joiner now succeeds
  const eve = stranger(hub, 'Eve');
  hub.message(eve.cid, { t: 'join', code });
  assert.equal(lastOf(eve.msgs, 'room').status, 'playing', 'new spectator can join freed slot');
});

test('I3: active list humans/bots counts only match seats, not spectators', (t) => {
  const { hub, ps, code } = startedGame(t, 1);  // 1 human + 3 bots
  // Add 3 spectators
  for (const n of ['Xa1', 'Xb2', 'Xc3']) {
    const s = stranger(hub, n);
    hub.message(s.cid, { t: 'join', code });
  }
  const obs = stranger(hub, 'Obs');
  const entry = lastOf(obs.msgs, 'lobby').active[0];
  assert.equal(entry.humans, 1, 'humans = only connected human match seats');
  assert.equal(entry.bots, 3, 'bots = GAME_SEATS - humans (match seats only)');
});

test('M1: hostSeat reindexed correctly when earlier spectator seat leaves', (t) => {
  const { hub, ps, code } = startedGame(t, 1);
  const s1 = stranger(hub, 'Sone');
  hub.message(s1.cid, { t: 'join', code });   // idx 4
  hub.close(ps[0].cid);                        // match host disconnects → Sone becomes host (idx 4)
  const s2 = stranger(hub, 'Stwo');
  hub.message(s2.cid, { t: 'join', code });   // idx 5

  // Sone explicitly leaves — Stwo (idx 5) should become host (now idx 4)
  hub.message(s1.cid, { t: 'leave' });
  const r = lastOf(s2.msgs, 'room');
  assert.equal(r.seats[r.hostSeat].name, 'Stwo', 'hostSeat adjusted after earlier spectator leaves');
});

// ======================= Task 2: epic items / fx / jump (server) =======================

test('snapshot omits itemSeed, epicSeed, fx, and landSeat in epics', (t) => {
  // Inject an epic entry with landSeat into the game state so we can verify it's stripped.
  let once = false;
  const injectEpic = Object.assign({}, rules, {
    endTurn(state) {
      rules.endTurn(state);
      if (!once) {
        once = true;
        const nodes = Object.keys(state.map.nodes);
        const slots = new Set(state.map.itemIds || []);
        const node = nodes.find(id => !slots.has(id)) || nodes[0];
        if (!state.epics) state.epics = [];
        state.epics.push({ node, cat: 'heal', tier: 'silver', landRound: 999, landSeat: 2, landed: false });
      }
    }
  });
  const g = gameRoom(t, 1, 7, injectEpic);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const alice = g.ps[0];

  // Initial snapshot: seeds and fx absent
  const s0 = lastOf(alice.msgs, 'state').state;
  assert.equal(s0.itemSeed, undefined, 'itemSeed not sent');
  assert.equal(s0.epicSeed, undefined, 'epicSeed not sent');
  assert.equal(s0.fx, undefined, 'fx not sent');

  // End Alice's turn → endTurn fires → epic injected; bot starts its first step
  g.hub.message(alice.cid, { t: 'end' });
  t.mock.timers.tick(BOT_STEP_MS);

  const s1 = lastOf(alice.msgs, 'state').state;
  assert.equal(s1.itemSeed, undefined, 'itemSeed absent after turn change');
  assert.equal(s1.epicSeed, undefined, 'epicSeed absent after turn change');
  assert.equal(s1.fx, undefined, 'fx absent after turn change');
  const injectedEpic = (s1.epics || []).find(e => e.landRound === 999);
  assert.ok(injectedEpic, 'injected epic visible in snapshot');
  assert.equal(injectedEpic.landSeat, undefined, 'landSeat stripped from epic in snapshot');
});

test('server redraws epicSeed from its own rng after newGame', (t) => {
  // The hub/server calls state.epicSeed = Math.floor(rng() * 4294967296) right after newGame,
  // so the epicSeed must differ from the value rules.newGame derived from itemSeed.
  // We capture both values via a property setter on the state object returned by newGame.
  let derivedEpicSeed = null;  // what rules.newGame set
  let serverEpicSeed  = null;  // what the server then overwrote with
  let seenCount = 0;
  const recordRules = Object.assign({}, rules, {
    newGame(seq, rng, players) {
      const st = rules.newGame(seq, rng, players);
      derivedEpicSeed = st.epicSeed;
      let _epicSeed = st.epicSeed;
      Object.defineProperty(st, 'epicSeed', {
        configurable: true, enumerable: true,
        get() { return _epicSeed; },
        set(v) { _epicSeed = v; seenCount++; if (seenCount === 1) serverEpicSeed = v; }
      });
      return st;
    }
  });
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const hub = createHub({ rules: recordRules, rng: rules.makeRng(999) });
  const { fn: fn0, msgs: msgs0 } = mkSend();
  const c0 = hub.open(fn0);
  hub.message(c0, { t: 'hello', token: 'tok0', name: 'Alice' });
  hub.message(c0, { t: 'create', public: true });
  hub.message(c0, { t: 'start' });
  assert.ok(derivedEpicSeed !== null, 'rules.newGame was called');
  assert.ok(serverEpicSeed !== null, 'server set epicSeed after newGame');
  assert.notStrictEqual(serverEpicSeed, derivedEpicSeed, 'server epicSeed differs from derived value');
});

test('shot event carries epicBurst and epicShield fields', (t) => {
  const { hub, ps } = startedGame(t, 1);
  const alice = ps[0];
  hub.message(alice.cid, { t: 'end' });
  advance(t, TURN_MS + BOT_STEP_MS * 300);
  const shot = eventsOf(alice.msgs).find(e => e.type === 'shot');
  assert.ok(shot, 'at least one shot event exists');
  assert.equal(typeof shot.epicBurst, 'boolean', 'epicBurst is boolean');
  assert.equal(typeof shot.epicShield, 'boolean', 'epicShield is boolean');
});

test('jump intent rejected when player has no jump epic', (t) => {
  const { hub, ps } = startedGame(t, 2);
  const alice = ps[0];
  hub.message(alice.cid, { t: 'jump', to: 'L1.A1' });
  assert.equal(last(alice.msgs).t, 'error');
  assert.equal(last(alice.msgs).code, 'invalid');
});

test('jump intent accepted and rejected on second use same turn', (t) => {
  // Inject a jump epic for pid 0 on their first turn start.
  const withJump = Object.assign({}, rules, {
    rollActions(state, rng) {
      const r = rules.rollActions(state, rng);
      if (state.turn === 0 && !state.players[0].epic) {
        state.players[0].epic = { cat: 'jump', tier: 'gold', until: state.round + 8, ticks: 0, left: null };
      }
      return r;
    }
  });
  const g = gameRoom(t, 2, 7, withJump);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const alice = g.ps[0];

  const st = lastOf(alice.msgs, 'state');
  assert.ok(st.state.players[0].epic, 'alice has injected jump epic');

  // Find a valid jump target using the reconstructed map.
  const s = full(st);
  const targets = rules.jumpTargets(s, 0);
  if (!targets.length) return;   // no targets from start node — skip (map geometry)

  const dest = targets[0];
  g.hub.message(g.ps[0].cid, { t: 'jump', to: dest });
  const st2 = lastOf(alice.msgs, 'state');
  assert.notEqual(st2, st);
  const ev = st2.events[0];
  assert.equal(ev.type, 'jump');
  assert.equal(ev.pid, 0);
  assert.equal(ev.to, dest);
  assert.equal(typeof ev.from, 'string');
  assert.ok(Array.isArray(ev.pickups));

  // Second jump same turn is rejected (state.jumped = true after first).
  g.hub.message(g.ps[0].cid, { t: 'jump', to: dest });
  assert.equal(last(alice.msgs).t, 'error', 'second jump rejected');
  assert.equal(last(alice.msgs).code, 'invalid');
});

test('bot jump executes when botAction returns jump', (t) => {
  // Inject jump epic for bot pid 1 and override botAction to prefer jumping.
  const botJumps = Object.assign({}, rules, {
    rollActions(state, rng) {
      const r = rules.rollActions(state, rng);
      if (state.turn === 1 && !state.players[1].epic) {
        state.players[1].epic = { cat: 'jump', tier: 'gold', until: state.round + 8, ticks: 0, left: null };
      }
      return r;
    },
    botAction(state, pid) {
      if (pid === 1) {
        const targets = rules.jumpTargets(state, pid);
        if (targets.length > 0) return { type: 'jump', to: targets[0] };
      }
      return rules.botAction(state, pid);
    }
  });
  const g = gameRoom(t, 1, 7, botJumps);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const alice = g.ps[0];

  // End Alice's turn so bot 1 goes.
  g.hub.message(alice.cid, { t: 'end' });
  t.mock.timers.tick(BOT_STEP_MS);

  const allEvts = eventsOf(alice.msgs);
  const jumpEvt = allEvts.find(e => e.type === 'jump' && e.pid === 1);
  if (jumpEvt) {
    assert.equal(typeof jumpEvt.from, 'string');
    assert.equal(typeof jumpEvt.to, 'string');
    assert.ok(Array.isArray(jumpEvt.pickups));
  } else {
    // Bot start node may have no targets; check at minimum no crash occurred.
    const lastMsg = last(alice.msgs);
    assert.ok(lastMsg.t === 'state' || lastMsg.t === 'room', 'game still running after bot turn');
  }
});

test('epic fx drain into broadcast events on endTurn', (t) => {
  // Override endTurn to push a fake epicWarn fx on the first turn change.
  let once = false;
  const withFx = Object.assign({}, rules, {
    endTurn(state) {
      rules.endTurn(state);
      if (!once) {
        once = true;
        if (!state.fx) state.fx = [];
        state.fx.push({ type: 'epicWarn', node: 'TEST', cat: 'jump', tier: 'gold', landRound: 999 });
      }
    }
  });
  const g = gameRoom(t, 2, 7, withFx);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const alice = g.ps[0];

  // End Alice's turn → endTurn fires → fake epicWarn pushed into state.fx → drained into events.
  g.hub.message(alice.cid, { t: 'end' });

  const allEvts = eventsOf(alice.msgs);
  const warn = allEvts.find(e => e.type === 'epicWarn' && e.node === 'TEST');
  assert.ok(warn, 'epicWarn from fx drain appears in broadcast events');
  assert.equal(warn.cat, 'jump');
  assert.equal(warn.tier, 'gold');
  assert.equal(warn.landRound, 999);
});

// ---- mines ----
// rules with charges / an epic injected for `pid` at its turn start
function withMineKit(pid, kit) {
  return Object.assign({}, rules, {
    rollActions(state, rng) {
      const r = rules.rollActions(state, rng);
      if (state.turn === pid && !state.players[pid].kitDone) {
        state.players[pid].kitDone = true;
        if (kit.mines) state.players[pid].mines = kit.mines;
        if (kit.epic) state.players[pid].epic = Object.assign({ until: state.round + 8, ticks: 0 }, kit.epic);
      }
      return r;
    }
  });
}

test('mine intent rejected without charges', (t) => {
  const g0 = startedGame(t, 2);
  g0.hub.message(g0.ps[0].cid, { t: 'mine' });
  assert.equal(last(g0.ps[0].msgs).code, 'invalid', 'no charges');
});

test('mine intent accepted with charges (public mine, mineSet to all)', (t) => {
  const g = gameRoom(t, 2, 7, withMineKit(0, { mines: 3 }));
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;
  const before = lastOf(alice.msgs, 'state').state;
  g.hub.message(alice.cid, { t: 'mine' });
  const st = lastOf(alice.msgs, 'state');
  assert.equal(st.state.actions, before.actions - 1);
  assert.equal(st.state.players[0].mines, 2);
  assert.deepEqual(st.state.mines, [{ owner: 0, node: before.players[0].node, until: before.round + 5, hidden: false }]);
  assert.deepEqual(st.events, [{ type: 'mineSet', pid: 0, node: before.players[0].node, hidden: false }]);
  const sb = lastOf(bob.msgs, 'state');
  assert.equal(sb.state.mines.length, 1, 'normal mines are public');
  assert.equal(sb.events[0].type, 'mineSet');
  g.hub.message(alice.cid, { t: 'mine' });
  assert.equal(last(alice.msgs).code, 'invalid', 'one mine per node');
});

test('hidden epic mine: only the owner gets it (state and mineSet); others and spectators do not', (t) => {
  const g = gameRoom(t, 2, 7, withMineKit(0, { epic: { cat: 'mine', tier: 'gold', left: 4 } }));
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;
  const dave = stranger(g.hub, 'Dave');
  g.hub.message(dave.cid, { t: 'join', code: g.code });
  assert.equal(lastOf(dave.msgs, 'state').state.players[0].epic.left, null, 'spectator: no uses count');
  g.hub.message(alice.cid, { t: 'mine' });
  const sa = lastOf(alice.msgs, 'state');
  assert.equal(sa.state.mines.length, 1);
  assert.equal(sa.state.mines[0].hidden, true);
  assert.equal(sa.state.players[0].epic.left, 3, 'owner sees its uses');
  assert.ok(sa.events.some(e => e.type === 'mineSet' && e.hidden));
  for (const who of [bob, dave]) {
    const s = lastOf(who.msgs, 'state');
    assert.notEqual(s, undefined);
    assert.deepEqual(s.state.mines, [], 'no foreign hidden mine');
    assert.ok(!s.events.some(e => e.type === 'mineSet'), 'no mineSet');
    assert.equal(s.state.players[0].epic.left, null, 'uses left hidden');
    assert.equal(s.state.players[0].epic.cat, 'mine', 'badge still public');
  }
  // full state on a seat takeover (same token, new connection) is per recipient too
  const bob2 = mkSend();
  const cb = g.hub.open(bob2.fn);
  g.hub.message(cb, { t: 'hello', token: 'tok1', name: 'Bob' });
  assert.deepEqual(lastOf(bob2.msgs, 'state').state.mines, [], 'Bob again: none');
  const alice2 = mkSend();
  const ca = g.hub.open(alice2.fn);
  g.hub.message(ca, { t: 'hello', token: 'tok0', name: 'Alice' });
  assert.equal(lastOf(alice2.msgs, 'state').state.mines.length, 1, 'Alice again: her hidden mine');
});

test('bot mine action is applied by botStep (public mine reaches everyone)', (t) => {
  const botMines = Object.assign({}, withMineKit(1, { mines: 3 }), {
    botAction(state, pid) {
      if (pid === 1 && rules.canPlaceMine(state, pid)) return { type: 'mine' };
      return rules.botAction(state, pid);
    }
  });
  const g = gameRoom(t, 1, 7, botMines);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const alice = g.ps[0];
  g.hub.message(alice.cid, { t: 'end' });
  t.mock.timers.tick(BOT_STEP_MS);
  const ev = eventsOf(alice.msgs).find(e => e.type === 'mineSet');
  assert.ok(ev, 'mineSet broadcast');
  assert.equal(ev.pid, 1);
  const st = lastOf(alice.msgs, 'state').state;
  assert.ok(st.mines.some(m => m.owner === 1 && m.node === ev.node));
});

test('a human killed by a mine on its own move: the turn passes on', (t) => {
  // P1's mine on a node next to Alice; Alice has 1 HP
  let once = false;
  const trap = Object.assign({}, rules, {
    rollActions(state, rng) {
      const r = rules.rollActions(state, rng);
      if (!once && state.turn === 0) {
        once = true;
        const me = state.players[0];
        me.hp = 1;
        const to = state.map.adj[me.node].find(id => !rules.occupied(state, id));
        state.mines = [{ owner: 1, node: to, until: state.round + 5, hidden: false }];
        state.trapNode = to;
      }
      return r;
    }
  });
  const g = gameRoom(t, 2, 7, trap);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;
  const to = lastOf(alice.msgs, 'state').state.trapNode;
  g.hub.message(alice.cid, { t: 'move', to });
  const evs = eventsOf(bob.msgs);
  const hit = evs.find(e => e.type === 'mineHit');
  assert.deepEqual(hit, { type: 'mineHit', pid: 0, owner: 1, node: to, damage: 1, shielded: false, hidden: false });
  const mv = evs.find(e => e.type === 'move');
  assert.deepEqual(mv.path.at(-1), to);
  const st = lastOf(bob.msgs, 'state').state;
  assert.equal(st.players[0].alive, false);
  assert.notEqual(st.turn, 0, 'turn moved on');
});

// ---- sword (gold epic) ----
// rules that, at `pid`'s first turn start, hand it a gold sword, put `victim` at `place(state)` and set actions
function withSword(pid, victim, place, actions = 6) {
  let done = false;
  return Object.assign({}, rules, {
    rollActions(state, rng) {
      const r = rules.rollActions(state, rng);
      if (!done && state.turn === pid) {
        done = true;
        state.players[pid].epic = { cat: 'sword', tier: 'gold', until: state.round + 8, ticks: 0, left: null };
        state.players[victim].node = place(state);
        state.actions = actions;
      }
      return r;
    }
  });
}
// a free node two steps from P0
const twoAway = s => {
  const d = rules.distances(s.map, s.players[0].node);
  return Object.keys(d).find(id => d[id] === 2 && !rules.occupied(s, id));
};

test('sword: a move intent ending on an enemy strikes it (move event, then swordHit to everyone)', (t) => {
  const g = gameRoom(t, 2, 7, withSword(0, 1, twoAway));
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;
  const before = lastOf(alice.msgs, 'state').state;
  const to = before.players[1].node;
  assert.equal(rules.distances(rules.buildMap('ACTG'), before.players[0].node)[to], 2);
  g.hub.message(alice.cid, { t: 'move', to });
  for (const who of [alice, bob]) {
    const st = lastOf(who.msgs, 'state');
    assert.deepEqual(st.events.map(e => e.type), ['move', 'swordHit']);
    assert.deepEqual([st.events[0].path.length, st.events[0].path[0], st.events[0].path[2]], [3, before.players[0].node, to]);
    assert.deepEqual(st.events[1], { type: 'swordHit', pid: 0, target: 1, damage: 2, shielded: false });
    assert.equal(st.state.players[1].hp, before.players[1].hp - 2);
    assert.equal(st.state.players[0].node, to, 'holder stays');
    assert.equal(st.state.actions, 4);
    assert.equal(st.state.struck, true);
  }
  g.hub.message(alice.cid, { t: 'strike', target: 1 });
  assert.equal(last(alice.msgs).code, 'invalid', 'one strike per turn');
});

// withSword plus a landed epic on node `at(path)` of the strike path (path = movePath to the victim)
function withSwordEpic(at) {
  const base = withSword(0, 1, twoAway);
  let done = false;
  return Object.assign({}, base, {
    rollActions(state, rng) {
      const r = base.rollActions(state, rng);
      if (!done && state.turn === 0) {
        done = true;
        const path = Array.from(rules.movePath(state, 0, state.players[1].node));
        state.epics = [{ node: at(path), cat: 'weapon', tier: 'silver', landRound: state.round, landSeat: 0, landed: true }];
      }
      return r;
    }
  });
}

test('sword: the move event carries the whole strike path when the sword is replaced on the target node', (t) => {
  // an epic on the target node: strike, pickup, step off; the move path still ends on the victim's node
  const g = gameRoom(t, 2, 7, withSwordEpic(path => path[path.length - 1]));
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;
  const before = lastOf(alice.msgs, 'state').state;
  const to = before.players[1].node;
  const full = Array.from(rules.movePath(Object.assign({}, before, { map: rules.buildMap('ACTG') }), 0, to));
  g.hub.message(alice.cid, { t: 'move', to });
  for (const who of [alice, bob]) {
    const st = lastOf(who.msgs, 'state');
    assert.deepEqual(st.events.map(e => e.type), ['move', 'swordHit', 'epicPick', 'swordStep']);
    assert.deepEqual(st.events[0].path, full, 'whole strike path, not cut by the step-off');
    assert.equal(st.events[3].from, to);
    assert.notEqual(st.state.players[0].node, to, 'stepped off');
    assert.equal(st.state.actions, 4);
  }
});

test('sword: an epic on a strike\'s way ends the move there; the move event path stops on it', (t) => {
  const g2 = gameRoom(t, 2, 7, withSwordEpic(path => path[1]));
  g2.hub.message(g2.ps[0].cid, { t: 'start' });
  const a2 = g2.ps[0];
  const b2 = lastOf(a2.msgs, 'state').state;
  const to2 = b2.players[1].node;
  const mid = Array.from(rules.movePath(Object.assign({}, b2, { map: rules.buildMap('ACTG') }), 0, to2))[1];
  g2.hub.message(a2.cid, { t: 'move', to: to2 });
  const st2 = lastOf(a2.msgs, 'state');
  assert.deepEqual(st2.events.map(e => e.type), ['move', 'epicPick']);
  assert.deepEqual(st2.events[0].path, [b2.players[0].node, mid]);
  assert.equal(st2.state.players[0].node, mid);
  assert.equal(st2.state.players[1].hp, b2.players[1].hp, 'no strike');
  assert.equal(st2.state.actions, 5);
  assert.equal(st2.state.struck, false);
});

test('sword: in-place strike intent for 1 action; bad / repeated / sword-less strikes are invalid', (t) => {
  const g = gameRoom(t, 2, 7, withSword(0, 1, s => s.players[0].node, 3));
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;
  g.hub.message(alice.cid, { t: 'strike', target: '1' });
  assert.equal(last(alice.msgs).code, 'invalid', 'target must be an integer');
  g.hub.message(alice.cid, { t: 'strike', target: 2 });
  assert.equal(last(alice.msgs).code, 'invalid', 'not on our node');
  g.hub.message(alice.cid, { t: 'strike', target: 1 });
  const st = lastOf(bob.msgs, 'state');
  assert.deepEqual(st.events, [{ type: 'swordHit', pid: 0, target: 1, damage: 2, shielded: false }]);
  assert.equal(st.state.actions, 2);
  g.hub.message(alice.cid, { t: 'strike', target: 1 });
  assert.equal(last(alice.msgs).code, 'invalid', 'second strike');
  // Bob has no sword
  g.hub.message(alice.cid, { t: 'end' });
  g.hub.message(bob.cid, { t: 'strike', target: 0 });
  assert.equal(last(bob.msgs).code, 'invalid', 'no sword');
});

test('sword: a bot strike action is applied by botStep', (t) => {
  const r = withSword(1, 0, s => s.players[1].node, 4);
  const botSword = Object.assign({}, r, {
    botAction(state, pid) {
      if (pid === 1 && rules.canSwordStrike(state, 1, 0)) return { type: 'strike', target: 0 };
      return rules.botAction(state, pid);
    }
  });
  const g = gameRoom(t, 1, 7, botSword);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const alice = g.ps[0];
  g.hub.message(alice.cid, { t: 'end' });
  t.mock.timers.tick(BOT_STEP_MS);
  const ev = eventsOf(alice.msgs).find(e => e.type === 'swordHit');
  assert.deepEqual(ev, { type: 'swordHit', pid: 1, target: 0, damage: 2, shielded: false });
});

// ---- co-op (zombie survival) ----
function coopRoom(t, nHumans, seed = 7, rulesObj = rules) {
  const g = gameRoom(t, nHumans, seed, rulesObj);
  g.hub.message(g.ps[0].cid, { t: 'mode', mode: 'coop' });
  return g;
}
// rules that, at P0's first turn start, run `setup(state)` (state is the engine state, map included)
function withSetup(setup) {
  let done = false;
  return Object.assign({}, rules, {
    rollActions(state, rng) {
      const r = rules.rollActions(state, rng);
      if (!done && state.turn === 0) { done = true; setup(state); }
      return r;
    }
  });
}
const addZombie = (state, node, hp = 6) => {
  const id = state.nextZombie++;
  state.zombies.push({ id, node, hp });
  return 'z' + id;
};
const coopEnded = msgs => eventsOf(msgs).find(e => e.type === 'over');

test('coop: mode on create, host mode change while waiting, shown in room and lobby; bad values rejected', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const hub = mkHub();
  const a = stranger(hub, 'Alice');
  const b = stranger(hub, 'Bob');
  const obs = stranger(hub, 'Zed');
  hub.message(a.cid, { t: 'create', public: true, mode: 'zombies' });
  assert.equal(last(a.msgs).code, 'invalid', 'unknown mode');
  assert.equal(hub.roomCount(), 0);
  hub.message(a.cid, { t: 'create', public: true, mode: 'coop' });
  const room = lastOf(a.msgs, 'room');
  assert.equal(room.mode, 'coop');
  assert.equal(room.result, null);
  assert.equal(lastOf(obs.msgs, 'lobby').rooms[0].mode, 'coop');
  hub.message(b.cid, { t: 'join', code: room.code });
  assert.equal(lastOf(b.msgs, 'room').mode, 'coop');

  hub.message(b.cid, { t: 'mode', mode: 'versus' });
  assert.equal(last(b.msgs).code, 'notHostMode', 'own error text, not the start one');
  hub.message(a.cid, { t: 'mode', mode: 'pvp' });
  assert.equal(last(a.msgs).code, 'invalid');
  hub.message(a.cid, { t: 'mode', mode: 'versus' });
  assert.equal(lastOf(a.msgs, 'room').mode, 'versus');
  assert.equal(lastOf(b.msgs, 'room').mode, 'versus');
  assert.equal(lastOf(obs.msgs, 'lobby').rooms[0].mode, 'versus');
  hub.message(a.cid, { t: 'mode', mode: 'coop' });
  hub.message(a.cid, { t: 'start' });
  assert.equal(lastOf(obs.msgs, 'lobby').active[0].mode, 'coop');
  hub.message(a.cid, { t: 'mode', mode: 'versus' });
  assert.equal(last(a.msgs).code, 'running', 'no mode change while playing');

  // default: versus
  const c = stranger(hub, 'Carol');
  hub.message(c.cid, { t: 'create', public: false });
  assert.equal(lastOf(c.msgs, 'room').mode, 'versus');
  hub.dispose();
});

test('coop: start passes the mode; snapshot has no seeds; empty zombie phases cost no beat; 4 zombies in round 3', (t) => {
  const g = coopRoom(t, 4);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const alice = g.ps[0];
  const st0 = lastOf(alice.msgs, 'state').state;
  assert.equal(st0.mode, 'coop');
  for (const k of ['zombieSeed', 'itemSeed', 'epicSeed', 'fx']) assert.ok(!(k in st0), k + ' stripped');
  assert.deepEqual(st0.zombies, []);
  // rounds 1 and 2: every seat ends; the empty phase ends at once with the next turn
  for (let r = 1; r <= 2; r++) {
    for (let pid = 0; pid < 4; pid++) g.hub.message(g.ps[pid].cid, { t: 'end' });
    const st = lastOf(alice.msgs, 'state');
    assert.equal(st.state.round, r + 1);
    assert.equal(st.state.turn, 0);
    assert.equal(st.state.zphase, null);
    assert.ok(st.events.some(e => e.type === 'zombiePhase') && st.events.at(-1).type === 'turn');
  }
  const st3 = lastOf(alice.msgs, 'state');
  assert.equal(st3.state.zombies.length, 4);
  assert.equal(st3.events.filter(e => e.type === 'zombieSpawn').length, 4);
  assert.ok(!('zombieSeed' in st3.state));
});

test('coop: zombie phase is paced (one zombieMove per beat); intents mid-phase are invalid; then the next round', (t) => {
  const g = coopRoom(t, 4);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, , , dave] = g.ps;
  for (let r = 1; r <= 2; r++) for (let pid = 0; pid < 4; pid++) g.hub.message(g.ps[pid].cid, { t: 'end' });
  for (let pid = 0; pid < 3; pid++) g.hub.message(g.ps[pid].cid, { t: 'end' });
  const n0 = lastOf(alice.msgs, 'state').state.zombies.length;
  assert.equal(n0, 4);
  g.hub.message(dave.cid, { t: 'end' });
  const ph = lastOf(alice.msgs, 'state');
  assert.deepEqual(ph.events.map(e => e.type), ['zombiePhase']);
  assert.equal(ph.state.turn, 3);
  assert.equal(ph.turnMs, null, 'no clock in the zombie phase');
  assert.ok(ph.state.zphase);
  const s = full(ph);
  const bad = [{ t: 'end' }, { t: 'move', to: Object.keys(rules.reachable(Object.assign(s, { actions: 6, zphase: null }), 3))[0] },
    { t: 'shoot', target: 'z1' }, { t: 'mine' }];
  for (const intent of bad) {
    g.hub.message(dave.cid, intent);
    assert.equal(last(dave.msgs).code, 'invalid', JSON.stringify(intent));
  }
  for (let beat = 0; beat < n0; beat++) {
    const n = statesOf(alice.msgs).length;
    t.mock.timers.tick(ZOMBIE_STEP_MS - 1);
    assert.equal(statesOf(alice.msgs).length, n, 'no step before a beat');
    t.mock.timers.tick(1);
    assert.equal(statesOf(alice.msgs).length, n + 1, 'one message per beat');
    const st = lastOf(alice.msgs, 'state');
    assert.equal(st.events.filter(e => e.type === 'zombieMove').length, 1, 'one zombie per beat');
    assert.equal(st.events.find(e => e.type === 'zombieMove').id, beat + 1, 'oldest first');
    assert.ok(!st.events.some(e => e.type === 'turn'));
  }
  t.mock.timers.tick(ZOMBIE_STEP_MS);
  const nx = lastOf(alice.msgs, 'state');
  assert.equal(nx.state.round, 4);
  assert.equal(nx.state.zphase, null);
  assert.equal(nx.events.at(-1).type, 'turn');
  assert.equal(nx.events.at(-1).pid, 0);
  assert.equal(nx.turnMs, TURN_MS);
  assert.ok(!nx.events.some(e => e.type === 'zombieMove'));
});

test('coop: shoot / strike a zombie accepted; friendly fire and bad zombie ids invalid', (t) => {
  const r = withSetup(state => {
    const me = state.players[0];
    state.zombies.length = 0;
    addZombie(state, state.map.adj[me.node][0], 1);
    me.epic = { cat: 'sword', tier: 'gold', until: state.round + 8, ticks: 0, left: null };
    addZombie(state, me.node, 6);
    state.players[1].node = state.map.adj[me.node].find(id => !rules.occupied(state, id) && id !== state.zombies[0].node) || state.players[1].node;
    state.actions = 6;
  });
  const g = coopRoom(t, 2, 7, r);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;
  const s = full(lastOf(alice.msgs, 'state'));
  assert.ok(rules.canShoot(s, 0, 'z1'));
  for (const target of [1, 'z', 'z0', 'Z1', 'z1x', ' z1', 'z99', '1']) {
    g.hub.message(alice.cid, { t: 'shoot', target });
    assert.equal(last(alice.msgs).code, 'invalid', 'shoot ' + JSON.stringify(target));
  }
  g.hub.message(alice.cid, { t: 'strike', target: 1 });
  assert.equal(last(alice.msgs).code, 'invalid', 'no friendly strike');
  g.hub.message(alice.cid, { t: 'strike', target: 'z2' });
  const ss = lastOf(bob.msgs, 'state');
  assert.deepEqual(ss.events[0], { type: 'swordHit', pid: 0, target: 'z2', damage: 2, shielded: false });
  assert.equal(ss.state.zombies.find(z => z.id === 2).hp, 4);
  g.hub.message(alice.cid, { t: 'shoot', target: 'z1' });
  const sh = lastOf(bob.msgs, 'state');
  const shot = sh.events[0];
  assert.equal(shot.type, 'shot');
  assert.equal(shot.target, 'z1');
  assert.equal(shot.killed, shot.hit);
  if (shot.hit) {
    assert.equal(sh.events[1].type, 'zombieDie');
    assert.ok(!sh.state.zombies.some(z => z.id === 1));
    assert.equal(sh.state.stats.kills[0], 1);
  }
});

test('coop: over when the last human dies (bots alive): over event and room carry the result; timers stop', (t) => {
  const r = withSetup(state => {
    const me = state.players[0];
    me.hp = 1; me.shield = false; me.epic = null;
    addZombie(state, me.node, 99);
  });
  const g = coopRoom(t, 1, 7, r);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const alice = g.ps[0];
  g.hub.message(alice.cid, { t: 'end' });
  advance(t, 3 * 40 * BOT_STEP_MS + 2 * ZOMBIE_STEP_MS);
  const over = coopEnded(alice.msgs);
  assert.ok(over, 'game over');
  const fin = statesOf(alice.msgs).find(m => m.events.some(e => e.type === 'over'));
  assert.equal(fin.state.over, 'end');
  assert.equal(fin.state.players[0].alive, false);
  assert.ok(fin.state.players.slice(1).every(p => p.alive), 'bots alive');
  assert.ok(fin.events.some(e => e.type === 'zombieHit' && e.pid === 0 && e.killed));
  assert.equal(over.winner, null);
  assert.deepEqual(over.result, { mode: 'coop', rounds: 0, zombiesKilled: 0, kills: [0, 0, 0, 0], deaths: [1, null, null, null] });
  const room = lastOf(alice.msgs, 'room');
  assert.equal(room.status, 'ended');
  assert.deepEqual(room.result, over.result);
  const n = statesOf(alice.msgs).length;
  advance(t, 10 * ZOMBIE_STEP_MS + 10 * BOT_STEP_MS);
  assert.equal(statesOf(alice.msgs).length, n, 'no more beats');
  // rematch clears the result
  g.hub.message(alice.cid, { t: 'start' });
  assert.equal(lastOf(alice.msgs, 'room').result, null);
});

test('coop: room deleted mid zombie phase disposes the phase timer', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const errs = [];
  const hub = createHub({ rules: withSetup(state => { addZombie(state, state.map.adj[state.players[0].node][0]); }),
    rng: rules.makeRng(7), log: e => errs.push(e) });
  const a = stranger(hub, 'Alice');
  hub.message(a.cid, { t: 'create', public: true, mode: 'coop' });
  hub.message(a.cid, { t: 'start' });
  hub.message(a.cid, { t: 'end' });
  for (let i = 0; i < 400 && !lastOf(a.msgs, 'state').state.zphase; i++) t.mock.timers.tick(100);
  assert.ok(lastOf(a.msgs, 'state').state.zphase, 'in the zombie phase');
  hub.message(a.cid, { t: 'leave' });
  assert.equal(hub.roomCount(), 0);
  const n = a.msgs.length;
  advance(t, 20 * ZOMBIE_STEP_MS);
  assert.equal(a.msgs.length, n);
  assert.deepEqual(errs, []);
});

test('versus: room mode versus, state mode versus, no zombies, shot events have no killed field', (t) => {
  const g = startedGame(t, 1, 3);
  assert.equal(lastOf(g.ps[0].msgs, 'room').mode, 'versus');
  const st = lastOf(g.ps[0].msgs, 'state').state;
  assert.equal(st.mode, 'versus');
  assert.equal(st.zombies, undefined);
  g.hub.message(g.ps[0].cid, { t: 'end' });
  advance(t, 40 * BOT_STEP_MS);
  const evs = eventsOf(g.ps[0].msgs);
  assert.ok(!evs.some(e => /^zombie/.test(e.type)));
  for (const e of evs.filter(e => e.type === 'shot')) assert.ok(!('killed' in e));
});

test('host reload with a spectator watching: host goes back to the returning match player', (t) => {
  const { hub, ps, code } = startedGame(t, 1);   // Alice + 3 bots
  const zed = stranger(hub, 'Zed');
  hub.message(zed.cid, { t: 'join', code });
  assert.equal(lastOf(zed.msgs, 'room').hostSeat, 0);
  hub.close(ps[0].cid);
  assert.equal(lastOf(zed.msgs, 'room').hostSeat, 4, 'only the spectator is connected: it holds host meanwhile');
  const { fn, msgs } = mkSend();
  const cid = hub.open(fn);
  hub.message(cid, { t: 'hello', token: 'tok0', name: 'Alice' });
  assert.equal(lastOf(msgs, 'room').hostSeat, 0, 'the returning match player regains host');
  assert.equal(lastOf(zed.msgs, 'room').hostSeat, 0);
  hub.dispose();
});

test('coop: a human who leaves for good stops counting as living; the game ends when no other human lives', (t) => {
  const r = withSetup(state => { const b = state.players[1]; b.hp = 0; b.alive = false; state.stats.deaths[1] = 1; });
  const g = coopRoom(t, 2, 7, r);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;
  assert.equal(lastOf(bob.msgs, 'state').state.over, null, 'Alice alive: game on');
  g.hub.message(alice.cid, { t: 'leave' });
  assert.equal(g.hub.roomCount(), 1, 'Bob (dead) still in the room');
  const over = coopEnded(bob.msgs);
  assert.ok(over, 'over at once: Alice\'s bot does not keep the game alive');
  assert.equal(lastOf(bob.msgs, 'room').status, 'ended');
  assert.ok(lastOf(bob.msgs, 'state').state.players[0].alive, 'Alice\'s figure is still alive');
  g.hub.dispose();
});

test('coop: a disconnect (grace, takeover) still counts as a living human', (t) => {
  const r = withSetup(state => { const b = state.players[1]; b.hp = 0; b.alive = false; });
  const g = coopRoom(t, 2, 7, r);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;
  g.hub.close(alice.cid);
  advance(t, GRACE_MS + 5 * BOT_STEP_MS);
  assert.ok(!coopEnded(bob.msgs), 'Alice may come back: game goes on');
  assert.equal(lastOf(bob.msgs, 'room').status, 'playing');
  g.hub.dispose();
});

test('coop: a beat with zombie hits waits longer than a plain one', (t) => {
  const r = withSetup(state => {
    const me = state.players[0];
    me.hp = 99; me.shield = false; me.epic = null;
    state.zombies.length = 0;
    addZombie(state, me.node, 99);   // stands on Alice: every step it rolls is a hit
  });
  const g = coopRoom(t, 4, 7, r);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const alice = g.ps[0];
  for (let pid = 0; pid < 4; pid++) g.hub.message(g.ps[pid].cid, { t: 'end' });
  assert.ok(lastOf(alice.msgs, 'state').state.zphase, 'in the zombie phase');
  t.mock.timers.tick(ZOMBIE_STEP_MS);   // plain first beat: the zombie acts
  const zb = lastOf(alice.msgs, 'state');
  const hits = zb.events.filter(e => e.type === 'zombieHit').length;
  assert.ok(hits >= 1, 'the zombie hit Alice');
  const wait = Math.min(ZOMBIE_BEAT_MAX_MS, ZOMBIE_STEP_MS + hits * ZOMBIE_HIT_MS);
  assert.ok(wait > ZOMBIE_STEP_MS);
  const n = statesOf(alice.msgs).length;
  t.mock.timers.tick(wait - 1);
  assert.equal(statesOf(alice.msgs).length, n, 'the hit beat is not cut at the base beat');
  t.mock.timers.tick(1);
  assert.equal(statesOf(alice.msgs).length, n + 1);
  assert.equal(lastOf(alice.msgs, 'state').state.zphase, null, 'phase over: next round');
  g.hub.dispose();
});

test('coop: hidden epic mines are seen by teammates and spectators (state and mineSet)', (t) => {
  const g = coopRoom(t, 2, 7, withMineKit(0, { epic: { cat: 'mine', tier: 'gold', left: 4 } }));
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;
  const dave = stranger(g.hub, 'Dave');
  g.hub.message(dave.cid, { t: 'join', code: g.code });
  g.hub.message(alice.cid, { t: 'mine' });
  for (const who of [alice, bob, dave]) {
    const s = lastOf(who.msgs, 'state');
    assert.equal(s.state.mines.length, 1, 'the team sees the hidden mine');
    assert.equal(s.state.mines[0].hidden, true);
    assert.ok(s.events.some(e => e.type === 'mineSet' && e.hidden), 'mineSet reaches everyone');
    assert.equal(s.state.players[0].epic.left, 3, 'uses left shown');
  }
  g.hub.dispose();
});

test('room carries a per-match gameId (null before the first start, unique per match)', (t) => {
  const g = coopRoom(t, 1);
  assert.equal(lastOf(g.ps[0].msgs, 'room').gameId, null);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const id1 = lastOf(g.ps[0].msgs, 'room').gameId;
  assert.equal(typeof id1, 'string');
  const z = stranger(g.hub, 'Zed');   // another match on the same server, same (mocked) clock
  g.hub.message(z.cid, { t: 'create', public: false, mode: 'coop' });
  g.hub.message(z.cid, { t: 'start' });
  const id2 = lastOf(z.msgs, 'room').gameId;
  assert.equal(typeof id2, 'string');
  assert.notEqual(id2, id1);
  g.hub.dispose();
});

// ---- teams (2v2) ----
function teamsRoom(t, nHumans, seed = 7, rulesObj = rules) {
  const g = gameRoom(t, nHumans, seed, rulesObj);
  g.hub.message(g.ps[0].cid, { t: 'mode', mode: 'teams' });
  return g;
}
const teamsOf = room => room.seats.map(s => s.team);

test('teams room: default team balancing, team message, mode switch', (t) => {
  const g = gameRoom(t, 4);
  const [alice, bob, carol, dave] = g.ps;
  assert.deepEqual(teamsOf(lastOf(alice.msgs, 'room')), [0, 1, 0, 1], 'join order fills the smaller team, ties → 0');
  // the host switches to teams; the picks are kept
  g.hub.message(alice.cid, { t: 'mode', mode: 'teams' });
  assert.equal(lastOf(bob.msgs, 'room').mode, 'teams');
  assert.deepEqual(teamsOf(lastOf(bob.msgs, 'room')), [0, 1, 0, 1]);
  // no cap on the pick: a team may hold 3 while waiting
  g.hub.message(carol.cid, { t: 'team', team: 1 });
  assert.deepEqual(teamsOf(lastOf(alice.msgs, 'room')), [0, 1, 1, 1]);
  for (const bad of [2, -1, '1', null, undefined, 0.5]) {
    g.hub.message(carol.cid, { t: 'team', team: bad });
    assert.equal(last(carol.msgs).code, 'invalid', 'team ' + bad);
  }
  assert.deepEqual(teamsOf(lastOf(alice.msgs, 'room')), [0, 1, 1, 1]);
  // a leaver frees nothing else; a disconnected (grace) seat still counts for the default
  g.hub.message(dave.cid, { t: 'leave' });
  g.hub.close(bob.cid);
  assert.deepEqual(teamsOf(lastOf(alice.msgs, 'room')), [0, 1, 1]);
  const eve = stranger(g.hub, 'Eve');
  g.hub.message(eve.cid, { t: 'join', code: g.code });
  assert.deepEqual(teamsOf(lastOf(eve.msgs, 'room')), [0, 1, 1, 0], '1 vs 2 → Eve on team 0');
  // not in a room → invalid
  const zed = stranger(g.hub, 'Zed');
  g.hub.message(zed.cid, { t: 'team', team: 1 });
  assert.equal(last(zed.msgs).code, 'invalid');
  // create in teams mode directly; listed with its mode
  const cid = stranger(g.hub, 'Cid');
  g.hub.message(cid.cid, { t: 'create', public: true, mode: 'teams' });
  const r = lastOf(cid.msgs, 'room');
  assert.equal(r.mode, 'teams');
  assert.deepEqual(teamsOf(r), [0]);
  assert.ok(lastOf(zed.msgs, 'lobby').rooms.some(x => x.code === r.code && x.mode === 'teams'));
  g.hub.dispose();
});

test('teams start: refused while a team has 3 (teamUnbalanced); four humans re-pair in two moves, seated by team', (t) => {
  const g = teamsRoom(t, 4);
  const [alice, bob, carol] = g.ps;
  g.hub.message(carol.cid, { t: 'team', team: 1 });   // move 1: team 1 has 3
  const nState = statesOf(alice.msgs).length;
  g.hub.message(alice.cid, { t: 'start' });
  assert.equal(last(alice.msgs).t, 'error');
  assert.equal(last(alice.msgs).code, 'teamUnbalanced');
  assert.equal(lastOf(alice.msgs, 'room').status, 'waiting');
  assert.deepEqual(teamsOf(lastOf(alice.msgs, 'room')), [0, 1, 1, 1], 'nobody moved silently');
  assert.equal(statesOf(alice.msgs).length, nState, 'no game');
  g.hub.message(bob.cid, { t: 'team', team: 0 });     // move 2: Alice+Bob vs Carol+Dave
  g.hub.message(alice.cid, { t: 'start' });
  const room = lastOf(alice.msgs, 'room');
  assert.equal(room.status, 'playing');
  assert.deepEqual(room.seats.map(s => s.name), ['Alice', 'Carol', 'Bob', 'Dave']);
  assert.deepEqual(teamsOf(room), [0, 1, 0, 1]);
  assert.equal(lastOf(carol.msgs, 'room').seats[1].you, true);
  const st = lastOf(carol.msgs, 'state').state;
  assert.equal(st.mode, 'teams');
  assert.deepEqual(st.players.map(p => p.name), ['Alice', 'Carol', 'Bob', 'Dave']);
  assert.deepEqual(st.players.map(p => p.team), [0, 1, 0, 1]);
  assert.equal(st.winTeam, null);
  // no team change while playing
  g.hub.message(bob.cid, { t: 'team', team: 1 });
  assert.equal(last(bob.msgs).code, 'invalid');
  g.hub.dispose();
});

test('teams start: two friends on one team get bots as opponents; rematch keeps teams, a newcomer fills the smaller team', (t) => {
  const g = teamsRoom(t, 2, 5);
  const [alice, bob] = g.ps;
  g.hub.message(bob.cid, { t: 'team', team: 0 });
  g.hub.message(alice.cid, { t: 'start' });
  const room = lastOf(alice.msgs, 'room');
  assert.deepEqual(room.seats.map(s => s.name), ['Alice', 'Bot 1', 'Bob', 'Bot 2']);
  assert.deepEqual(room.seats.map(s => s.human), [true, false, true, false]);
  assert.deepEqual(teamsOf(room), [0, 1, 0, 1]);
  assert.equal(lastOf(bob.msgs, 'room').seats[2].you, true);
  assert.equal(room.hostSeat, 0);
  assert.ok(playOut(t, alice.msgs), 'game ended');
  assert.equal(lastOf(alice.msgs, 'room').status, 'ended');
  // a newcomer in the ended room: team 0 has 2 humans → team 1
  const zed = stranger(g.hub, 'Zed');
  g.hub.message(zed.cid, { t: 'join', code: g.code });
  assert.equal(lastOf(zed.msgs, 'room').seats.at(-1).team, 1);
  g.hub.message(zed.cid, { t: 'team', team: 1 });     // allowed in an ended room
  assert.equal(last(zed.msgs).t, 'room');
  g.hub.message(alice.cid, { t: 'start' });
  const room2 = lastOf(alice.msgs, 'room');
  assert.equal(room2.status, 'playing');
  assert.deepEqual(room2.seats.map(s => s.name), ['Alice', 'Zed', 'Bob', 'Bot 1']);
  assert.deepEqual(teamsOf(room2), [0, 1, 0, 1]);
  g.hub.dispose();
});

test('teams snapshot: hidden mine to owner + teammate only (state, mineSet, uses left); not to opponent or spectator', (t) => {
  const g = teamsRoom(t, 3, 7, withMineKit(0, { epic: { cat: 'mine', tier: 'gold', left: 4 } }));
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob, carol] = g.ps;
  assert.deepEqual(lastOf(alice.msgs, 'room').seats.map(s => s.name), ['Alice', 'Bob', 'Carol', 'Bot 1']);
  const dave = stranger(g.hub, 'Dave');
  g.hub.message(dave.cid, { t: 'join', code: g.code });
  assert.equal(lastOf(dave.msgs, 'room').seats[4].team, 1, 'spectator holds a pick for the rematch');
  g.hub.message(dave.cid, { t: 'team', team: 0 });
  assert.equal(last(dave.msgs).code, 'invalid', 'no pick while playing');
  assert.equal(lastOf(carol.msgs, 'state').state.players[0].epic.left, 4, 'teammate sees the uses before any mine');
  g.hub.message(alice.cid, { t: 'mine' });
  for (const who of [alice, carol]) {
    const s = lastOf(who.msgs, 'state');
    assert.equal(s.state.mines.length, 1);
    assert.equal(s.state.mines[0].hidden, true);
    assert.equal(s.state.mines[0].owner, 0);
    assert.ok(s.events.some(e => e.type === 'mineSet' && e.hidden));
    assert.equal(s.state.players[0].epic.left, 3);
  }
  for (const who of [bob, dave]) {
    const s = lastOf(who.msgs, 'state');
    assert.deepEqual(s.state.mines, [], 'no enemy hidden mine');
    assert.ok(!s.events.some(e => e.type === 'mineSet'), 'no mineSet');
    assert.equal(s.state.players[0].epic.left, null, 'uses hidden');
  }
  // reconnect (same token, new connection): still per recipient
  const carol2 = mkSend();
  const cc = g.hub.open(carol2.fn);
  g.hub.message(cc, { t: 'hello', token: 'tok2', name: 'Carol' });
  assert.equal(lastOf(carol2.msgs, 'state').state.mines.length, 1, 'Carol again: her teammate\'s mine');
  g.hub.dispose();
});

test('teams snapshot: mineGone of a hidden mine reaches the owner\'s team only', (t) => {
  const setup = withSetup(state => {
    const node = Object.keys(state.map.adj).find(id => !rules.occupied(state, id) && !rules.itemAt(state, id));
    state.mines = [{ owner: 0, node, until: state.round + 1, hidden: true }];
  });
  const g = teamsRoom(t, 4, 7, setup);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob, carol, dave] = g.ps;
  assert.equal(lastOf(carol.msgs, 'state').state.mines.length, 1);
  assert.equal(lastOf(bob.msgs, 'state').state.mines.length, 0);
  for (const p of g.ps) g.hub.message(p.cid, { t: 'end' });
  assert.equal(lastOf(alice.msgs, 'state').state.round, 2);
  for (const who of [alice, carol]) assert.ok(eventsOf(who.msgs).some(e => e.type === 'mineGone' && e.owner === 0 && e.hidden));
  for (const who of [bob, dave]) assert.ok(!eventsOf(who.msgs).some(e => e.type === 'mineGone'));
  g.hub.dispose();
});

test('teams over: result {mode, winTeam, teams}, winner null; the match runs to a team elimination', (t) => {
  const g = teamsRoom(t, 1, 3);
  const alice = g.ps[0];
  g.hub.message(alice.cid, { t: 'start' });
  const over = playOut(t, alice.msgs);
  assert.ok(over, 'game ended');
  assert.equal(over.winner, null);
  assert.equal(over.result.mode, 'teams');
  assert.ok(over.result.winTeam === 0 || over.result.winTeam === 1);
  assert.deepEqual(over.result.teams, [0, 1, 0, 1]);
  const fin = statesOf(alice.msgs).find(m => m.events.some(e => e.type === 'over'));
  assert.equal(fin.state.over, 'end');
  assert.equal(fin.state.winTeam, over.result.winTeam);
  const alive = fin.state.players.filter(p => p.alive);
  assert.ok(alive.length >= 1 && alive.every(p => p.team === over.result.winTeam), 'the other team is wiped out');
  const room = lastOf(alice.msgs, 'room');
  assert.equal(room.status, 'ended');
  assert.equal(room.winner, null);
  assert.deepEqual(room.result, over.result);
  g.hub.message(alice.cid, { t: 'start' });
  assert.equal(lastOf(alice.msgs, 'room').result, null, 'rematch clears the result');
  g.hub.dispose();
});

test('teams leave mid-game: a bot keeps the seat and its team, the game goes on', (t) => {
  const g = teamsRoom(t, 2, 9);
  const [alice, bob] = g.ps;
  g.hub.message(alice.cid, { t: 'start' });
  assert.deepEqual(lastOf(alice.msgs, 'room').seats.map(s => s.name), ['Alice', 'Bob', 'Bot 1', 'Bot 2']);
  g.hub.message(bob.cid, { t: 'leave' });
  const room = lastOf(alice.msgs, 'room');
  assert.equal(room.status, 'playing');
  assert.equal(room.seats[1].isBot, true);
  assert.equal(room.seats[1].team, 1);
  const st = lastOf(alice.msgs, 'state');
  assert.equal(st.state.over, null);
  assert.equal(st.state.players[1].isBot, true);
  assert.equal(st.state.players[1].team, 1);
  assert.ok(st.events.some(e => e.type === 'botTakeover' && e.pid === 1));
  const over = playOut(t, alice.msgs);
  assert.ok(over, 'played to the end');
  assert.deepEqual(over.result.teams, [0, 1, 0, 1]);
  g.hub.dispose();
});

test('versus: the result stays null; humans first, then bots (team picks ignored)', (t) => {
  const g = gameRoom(t, 2, 4);
  const [alice, bob] = g.ps;
  g.hub.message(bob.cid, { t: 'team', team: 0 });
  g.hub.message(alice.cid, { t: 'start' });
  assert.deepEqual(lastOf(alice.msgs, 'room').seats.map(s => s.name), ['Alice', 'Bob', 'Bot 1', 'Bot 2']);
  assert.equal(lastOf(alice.msgs, 'state').state.mode, 'versus');
  const over = playOut(t, alice.msgs);
  assert.ok(over);
  assert.equal(over.result, undefined);
  assert.equal(lastOf(alice.msgs, 'room').result, null);
  g.hub.dispose();
});

// ======================= infection =======================
const { TEAM_H: H, TEAM_I: I } = rules;
function infectionRoom(t, nHumans, seed = 7, rulesObj = rules) {
  const g = gameRoom(t, nHumans, seed, rulesObj);
  g.hub.message(g.ps[0].cid, { t: 'mode', mode: 'infection' });
  return g;
}
// rules that, at P0's first turn start, force the seat teams (H / I) and stats to match, then run extra(state)
function withInfection(teams, extra) {
  return withSetup(state => {
    teams.forEach((tm, i) => {
      const p = state.players[i];
      p.team = tm;
      if (tm === I) Object.assign(p, { hp: rules.INFECT_HP, weapon: false, burst: 0, shield: false, mines: 0, epic: null });
      state.stats.infectedAt[i] = tm === I ? 1 : null;
    });
    state.stats.firstInfected = teams.indexOf(I);
    if (extra) extra(state);
  });
}
// a human about to fall: 1 HP, no shields
const frail = p => Object.assign(p, { hp: 1, shield: false, epic: null });
const freeNode = (state, not = []) => Object.keys(state.map.adj).find(id =>
  !rules.occupied(state, id) && !rules.itemAt(state, id) && !not.includes(id) && !(state.mines || []).some(m => m.node === id));
const tryUntil = (t, pred, n = 400) => { for (let i = 0; i < n && !pred(); i++) t.mock.timers.tick(100); return pred(); };

test('infection room: create with mode, listed; start passes the mode; infectSeed stripped and redrawn', (t) => {
  let made = null;
  const rec = Object.assign({}, rules, {
    newGame(...a) { const st = rules.newGame(...a); made = { st, derived: st.infectSeed }; return st; }
  });
  const g = gameRoom(t, 1, 7, rec);
  const zed = stranger(g.hub, 'Zed');
  const cid = stranger(g.hub, 'Cid');
  g.hub.message(cid.cid, { t: 'create', public: true, mode: 'infection' });
  assert.equal(lastOf(cid.msgs, 'room').mode, 'infection');
  assert.ok(lastOf(zed.msgs, 'lobby').rooms.some(x => x.mode === 'infection'));
  g.hub.message(g.ps[0].cid, { t: 'mode', mode: 'infection' });
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const st = lastOf(g.ps[0].msgs, 'state').state;
  assert.equal(st.mode, 'infection');
  for (const k of ['infectSeed', 'zombieSeed', 'itemSeed', 'epicSeed', 'fx']) assert.ok(!(k in st), k + ' stripped');
  assert.equal(st.players.filter(p => p.team === I).length, 1, 'one first infected');
  assert.equal(st.winTeam, null);
  assert.equal(made.st.mode, 'infection');
  assert.ok(Number.isInteger(made.st.infectSeed) && made.st.infectSeed !== made.derived, 'server redrew infectSeed');
  g.hub.dispose();
});

test('infection: bite intent only on own turn, same node, integer seat, cap 2; exactly one bite event to everyone', (t) => {
  const r = withInfection([I, H, H, H], state => {
    const [a, b] = state.players;
    b.node = a.node;
    Object.assign(b, { hp: 4, shield: false, epic: null });
    state.actions = 4; state.bites = 0;
  });
  const g = infectionRoom(t, 3, 7, r);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;
  g.hub.message(bob.cid, { t: 'bite', target: 0 });
  assert.equal(last(bob.msgs).code, 'invalid', 'not his turn');
  for (const bad of [2, 0, '1', 1.5, null, undefined, 9]) {
    g.hub.message(alice.cid, { t: 'bite', target: bad });
    assert.equal(last(alice.msgs).code, 'invalid', 'target ' + bad);
  }
  g.hub.message(alice.cid, { t: 'shoot', target: 1 });
  assert.equal(last(alice.msgs).code, 'invalid', 'an infected cannot shoot');
  g.hub.message(alice.cid, { t: 'bite', target: 1 });
  for (const who of [alice, bob]) {
    const s = last(who.msgs);
    assert.equal(s.t, 'state');
    assert.deepEqual(s.events, [{ type: 'bite', pid: 0, target: 1, damage: 1, shielded: false, converted: false }]);
    assert.equal(s.state.players[1].hp, 3);
    assert.equal(s.state.actions, 3);
    assert.equal(s.state.bites, 1);
  }
  g.hub.message(alice.cid, { t: 'bite', target: 1 });
  assert.equal(last(alice.msgs).t, 'state');
  g.hub.message(alice.cid, { t: 'bite', target: 1 });
  assert.equal(last(alice.msgs).code, 'invalid', 'cap 2');
  g.hub.message(alice.cid, { t: 'end' });
  assert.equal(lastOf(alice.msgs, 'state').state.turn, 1);
  g.hub.dispose();
});

test('infection: hidden mines to human viewers only (snapshots and events); a convert stops seeing them, its conv mineGone goes to humans only; reconnect', (t) => {
  let bobMine = null;
  const r = withInfection([H, H, I, H], state => {
    const [a, b, c] = state.players;
    a.epic = { cat: 'mine', tier: 'gold', left: 4, until: state.round + 8, ticks: 0 };
    frail(b);
    b.node = c.node;
    bobMine = freeNode(state, [a.node]);
    state.mines = [{ owner: 1, node: bobMine, until: state.round + 5, hidden: true }];
  });
  const g = infectionRoom(t, 4, 7, r);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob, carol, dave] = g.ps;
  g.hub.message(alice.cid, { t: 'mine' });
  for (const who of [alice, bob, dave]) {
    const s = last(who.msgs);
    assert.equal(s.state.mines.length, 2, 'humans see both hidden mines');
    assert.ok(s.events.some(e => e.type === 'mineSet' && e.hidden));
    assert.equal(s.state.players[0].epic.left, 3);
  }
  for (const who of [carol]) {
    const s = last(who.msgs);
    assert.deepEqual(s.state.mines, [], 'infected: none');
    assert.ok(!s.events.some(e => e.type === 'mineSet'));
    assert.equal(s.state.players[0].epic.left, null);
  }
  g.hub.message(alice.cid, { t: 'end' });
  g.hub.message(bob.cid, { t: 'end' });
  assert.equal(lastOf(carol.msgs, 'state').state.turn, 2);
  g.hub.message(carol.cid, { t: 'bite', target: 1 });
  const ev = last(carol.msgs).events;
  assert.ok(ev.some(e => e.type === 'bite' && e.converted));
  assert.ok(ev.some(e => e.type === 'infect' && e.pid === 1 && e.by === 2));
  for (const who of [alice, dave]) {
    const s = last(who.msgs);
    assert.ok(s.events.some(e => e.type === 'mineGone' && e.conv && e.owner === 1 && e.node === bobMine));
    assert.equal(s.state.mines.length, 1, 'Alice\'s mine stays');
  }
  for (const who of [bob, carol]) {
    const s = last(who.msgs);
    assert.ok(!s.events.some(e => e.type === 'mineGone'), 'no conv mineGone');
    assert.ok(s.events.some(e => e.type === 'infect'));
    assert.deepEqual(s.state.mines, []);
    assert.equal(s.state.players[0].epic.left, null);
  }
  assert.equal(last(bob.msgs).state.players[1].team, I);
  assert.equal(last(bob.msgs).state.over, null, 'humans left: game on');
  // reconnect (close, then hello: attachSeat) — per current team
  for (const [who, tok, name, sees] of [[dave, 'tok3', 'Dave', true], [bob, 'tok1', 'Bob', false]]) {
    g.hub.close(who.cid);
    const again = mkSend();
    g.hub.message(g.hub.open(again.fn), { t: 'hello', token: tok, name });
    const s = lastOf(again.msgs, 'state').state;
    assert.equal(s.mines.length, sees ? 1 : 0, name);
    assert.equal(s.players[0].epic.left, sees ? 3 : null, name);
  }
  g.hub.dispose();
});

test('infection: conv mineGone for a public mine reaches infected viewers; hidden conv mineGone does not', (t) => {
  let bobPublicMine = null, bobHiddenMine = null;
  const r = withInfection([H, H, I, H], state => {
    const [a, b, c] = state.players;
    frail(b);
    b.node = c.node;
    bobPublicMine = freeNode(state, [a.node]);
    bobHiddenMine = freeNode(state, [a.node, bobPublicMine]);
    state.mines = [
      { owner: 1, node: bobPublicMine, until: state.round + 5, hidden: false },
      { owner: 1, node: bobHiddenMine, until: state.round + 5, hidden: true },
    ];
  });
  const g = infectionRoom(t, 4, 7, r);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob, carol, dave] = g.ps;
  g.hub.message(alice.cid, { t: 'end' });
  g.hub.message(bob.cid, { t: 'end' });
  assert.equal(lastOf(carol.msgs, 'state').state.turn, 2);
  g.hub.message(carol.cid, { t: 'bite', target: 1 });
  assert.ok(last(carol.msgs).events.some(e => e.type === 'infect' && e.pid === 1), 'bite converted bob');
  // humans get conv mineGone for both public and hidden mines
  for (const who of [alice, dave]) {
    const ev = last(who.msgs).events;
    assert.ok(ev.some(e => e.type === 'mineGone' && e.conv && e.owner === 1 && e.node === bobPublicMine), 'human sees public conv mineGone');
    assert.ok(ev.some(e => e.type === 'mineGone' && e.conv && e.owner === 1 && e.node === bobHiddenMine), 'human sees hidden conv mineGone');
  }
  // infected viewers get conv mineGone for the public mine, but NOT the hidden one
  for (const who of [carol, bob]) {
    const ev = last(who.msgs).events;
    assert.ok(ev.some(e => e.type === 'mineGone' && e.conv && e.owner === 1 && e.node === bobPublicMine), 'infected sees public conv mineGone');
    assert.ok(!ev.some(e => e.type === 'mineGone' && e.conv && e.owner === 1 && e.node === bobHiddenMine), 'infected does not see hidden conv mineGone');
  }
  g.hub.dispose();
});

test('infection: a spectator sees no hidden mine (state, mineSet, uses left); a human non-owner does', (t) => {
  const r = withInfection([H, H, I, H], state => {
    state.players[0].epic = { cat: 'mine', tier: 'gold', left: 4, until: state.round + 8, ticks: 0 };
  });
  const g = infectionRoom(t, 2, 7, r);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;
  const eve = stranger(g.hub, 'Eve');
  g.hub.message(eve.cid, { t: 'join', code: g.code });
  assert.equal(lastOf(eve.msgs, 'state').state.players[0].epic.left, null);
  g.hub.message(alice.cid, { t: 'mine' });
  const sb = last(bob.msgs), se = last(eve.msgs);
  assert.equal(sb.state.mines.length, 1);
  assert.ok(sb.events.some(e => e.type === 'mineSet' && e.hidden));
  assert.deepEqual(se.state.mines, []);
  assert.ok(!se.events.some(e => e.type === 'mineSet'));
  assert.equal(se.state.players[0].epic.left, null);
  g.hub.dispose();
});

test('infection: grace takeover of a human seat, it converts as bot and plays as infected; humanBack plays it as infected', (t) => {
  const r = withInfection([I, H, H, H], state => {
    const [a, b] = state.players;
    frail(b);
    b.node = a.node;
    state.actions = 4; state.bites = 0;
  });
  const g = infectionRoom(t, 2, 7, r);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;
  g.hub.close(bob.cid);
  advance(t, GRACE_MS);
  assert.equal(lastOf(alice.msgs, 'room').seats[1].isBot, true);
  g.hub.message(alice.cid, { t: 'bite', target: 1 });
  let s = last(alice.msgs).state;
  assert.equal(s.players[1].team, I);
  assert.equal(s.players[1].isBot, true);
  const from = alice.msgs.length;
  g.hub.message(alice.cid, { t: 'end' });
  assert.ok(tryUntil(t, () => lastOf(alice.msgs, 'state').state.turn === 2), 'bot seat 1 played its turn');
  const evs = eventsOf(alice.msgs.slice(from));
  const turn1 = evs.find(e => e.type === 'turn' && e.pid === 1);
  // was 2..5 (pack 1d4+1); every infected turn rolls 2d4+1 since 2026-12-12
  assert.ok(turn1.actions >= 3 && turn1.actions <= 9, 'infected dice 2d4+1: ' + turn1.actions);
  const acts = evs.filter(e => e.pid === 1 && ['move', 'shot', 'jump', 'mineSet', 'bite', 'swordHit'].includes(e.type));
  assert.ok(acts.every(e => e.type === 'move' || e.type === 'bite'), 'infected bot only moves / bites');
  // Bob is back: plays seat 1 as infected
  const bob2 = mkSend();
  const cb = g.hub.open(bob2.fn);
  g.hub.message(cb, { t: 'hello', token: 'tok1', name: 'Bob' });
  assert.ok(eventsOf(alice.msgs).some(e => e.type === 'humanBack' && e.pid === 1));
  assert.ok(tryUntil(t, () => lastOf(alice.msgs, 'state').state.turn === 0, 2000), 'back to Alice');
  g.hub.message(alice.cid, { t: 'end' });
  s = lastOf(bob2.msgs, 'state').state;
  assert.equal(s.turn, 1);
  assert.equal(s.players[1].isBot, false);
  assert.ok(s.actions >= 2 && s.actions <= 5);
  g.hub.message(cb, { t: 'shoot', target: 2 });
  assert.equal(last(bob2.msgs).code, 'invalid', 'an infected cannot shoot');
  g.hub.message(cb, { t: 'end' });
  assert.equal(lastOf(bob2.msgs, 'state').state.turn, 2);
  g.hub.dispose();
});

test('infection: explicit leave, then conversion: the bot keeps the seat for its new team, the game goes on', (t) => {
  const r = withInfection([I, H, H, H], state => {
    const [a, b] = state.players;
    frail(b);
    b.node = a.node;
    state.actions = 4; state.bites = 0;
  });
  const g = infectionRoom(t, 2, 7, r);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;
  g.hub.message(bob.cid, { t: 'leave' });
  let s = lastOf(alice.msgs, 'state');
  assert.ok(s.events.some(e => e.type === 'botTakeover' && e.pid === 1));
  assert.equal(s.state.players[1].team, H);
  g.hub.message(alice.cid, { t: 'bite', target: 1 });
  s = last(alice.msgs);
  assert.equal(s.state.players[1].team, I);
  assert.equal(s.state.over, null);
  g.hub.message(alice.cid, { t: 'end' });
  assert.ok(tryUntil(t, () => lastOf(alice.msgs, 'state').state.turn === 2), 'seat 1 played as bot');
  assert.equal(lastOf(alice.msgs, 'room').status, 'playing');
  g.hub.dispose();
});

test('infection: a real infected bot converts seat 0 via botStep', (t) => {
  const r = withInfection([H, I, H, H], state => {
    const [a, b] = state.players;
    frail(a);
    b.node = a.node;
  });
  const g = infectionRoom(t, 1, 7, r);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const alice = g.ps[0];
  g.hub.message(alice.cid, { t: 'end' });
  advance(t, BOT_STEP_MS);
  const s = last(alice.msgs);
  assert.ok(s.events.some(e => e.type === 'bite' && e.pid === 1 && e.target === 0 && e.converted));
  assert.ok(s.events.some(e => e.type === 'infect' && e.pid === 0 && e.by === 1));
  assert.equal(s.state.players[0].team, I);
  assert.equal(s.state.players[0].alive, true);
  assert.equal(s.state.players[0].hp, rules.INFECT_HP);
  assert.equal(s.state.over, null);
  g.hub.dispose();
});

test('infection: final bite: over with the result (mode, winTeam, won[]), victim\'s conv mineGone to nobody; a mode switch keeps the stored result; rematch is fresh incl. a promoted spectator', (t) => {
  const r = withInfection([I, H, I, I], state => {
    const [a, b] = state.players;
    frail(b);
    b.node = a.node;
    state.mines = [{ owner: 1, node: freeNode(state), until: state.round + 5, hidden: true }];
    state.actions = 4; state.bites = 0;
  });
  const g = infectionRoom(t, 2, 7, r);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;
  const eve = stranger(g.hub, 'Eve');
  g.hub.message(eve.cid, { t: 'join', code: g.code });
  assert.deepEqual(lastOf(bob.msgs, 'state').state.mines.length, 1, 'Bob sees his mine');
  g.hub.message(alice.cid, { t: 'bite', target: 1 });
  const expect = {
    mode: 'infection', winTeam: I, rounds: 0, firstInfected: 0, lastVictim: 1,
    won: [true, false, true, true], teams: [I, I, I, I], infectedAt: [1, 1, 1, 1],
    kills: [0, 0, 0, 0], bites: [1, 0, 0, 0]
  };
  for (const who of [alice, bob, eve]) {
    const s = lastOf(who.msgs, 'state');
    assert.ok(!s.events.some(e => e.type === 'mineGone'), 'no conv mineGone despite game over');
    assert.deepEqual(s.state.mines, []);
    const over = s.events.find(e => e.type === 'over');
    assert.ok(over, 'over event');
    assert.equal(over.winner, null);
    assert.deepEqual(over.result, expect);
    assert.equal(s.state.over, 'end');
  }
  let room = lastOf(alice.msgs, 'room');
  assert.equal(room.status, 'ended');
  assert.deepEqual(room.result, expect);
  g.hub.message(alice.cid, { t: 'mode', mode: 'versus' });
  room = lastOf(bob.msgs, 'room');
  assert.equal(room.mode, 'versus');
  assert.equal(room.result.mode, 'infection', 'stored result keeps its mode');
  g.hub.message(alice.cid, { t: 'mode', mode: 'infection' });
  g.hub.message(alice.cid, { t: 'start' });
  room = lastOf(alice.msgs, 'room');
  assert.deepEqual(room.seats.map(s => s.name), ['Alice', 'Bob', 'Eve', 'Bot 1']);
  assert.equal(room.result, null);
  const st = lastOf(eve.msgs, 'state').state;
  assert.equal(st.mode, 'infection');
  assert.equal(st.over, null);
  assert.equal(st.winTeam, null);
  assert.equal(st.players.filter(p => p.team === I).length, 1, 'fresh teams');
  assert.equal(st.stats.lastVictim, null);
  assert.ok(Object.values(st.stats.bites).every(n => n === 0) && Object.values(st.stats.kills).every(n => n === 0));
  g.hub.dispose();
});

test('infection: a played-out match ends with a result matching the final state', (t) => {
  const g = infectionRoom(t, 1, 3);
  const alice = g.ps[0];
  g.hub.message(alice.cid, { t: 'start' });
  const over = playOut(t, alice.msgs);
  assert.ok(over, 'game ended');
  const fin = statesOf(alice.msgs).find(m => m.events.some(e => e.type === 'over'));
  const st = full(fin);
  assert.equal(over.result.mode, 'infection');
  assert.equal(over.result.winTeam, st.winTeam);
  assert.deepEqual(over.result.won, rules.infectWon(st));
  assert.deepEqual(over.result.teams, st.players.map(p => p.team));
  assert.equal(over.result.rounds, st.stats.roundsSurvived);
  if (st.winTeam === H) assert.equal(over.result.rounds, rules.INFECT_ROUNDS);
  assert.deepEqual(lastOf(alice.msgs, 'room').result, over.result);
  g.hub.dispose();
});

// ======================= relay (Primer Relay) =======================
function relayRoom(t, nHumans, seed = 7, rulesObj = rules) {
  const g = gameRoom(t, nHumans, seed, rulesObj);
  g.hub.message(g.ps[0].cid, { t: 'mode', mode: 'relay' });
  return g;
}

test('relay: create/mode relay accepted; mode relay in room and lobby', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const hub = mkHub();
  const obs = stranger(hub, 'Zed');

  // create with mode relay directly
  const a = stranger(hub, 'Alice');
  hub.message(a.cid, { t: 'create', public: true, mode: 'relay' });
  assert.equal(lastOf(a.msgs, 'room').mode, 'relay', 'room.mode = relay on create');
  assert.ok(lastOf(obs.msgs, 'lobby').rooms.some(r => r.mode === 'relay'), 'lobby lists relay room');

  // mode switch to relay on a waiting room
  const b = stranger(hub, 'Bob');
  hub.message(b.cid, { t: 'create', public: true });
  hub.message(b.cid, { t: 'mode', mode: 'relay' });
  assert.equal(lastOf(b.msgs, 'room').mode, 'relay', 'mode switch to relay');

  hub.dispose();
});

test('relay: snapshot and stateMsg carry relay for owner, opponent, spectator', (t) => {
  const g = relayRoom(t, 2);
  const [alice, bob] = g.ps;
  g.hub.message(alice.cid, { t: 'start' });

  const dave = stranger(g.hub, 'Dave');
  g.hub.message(dave.cid, { t: 'join', code: g.code });   // spectator

  for (const [who, label] of [[alice, 'owner'], [bob, 'opponent']]) {
    const st = lastOf(who.msgs, 'state');
    assert.ok(st && st.state.relay, label + ' snapshot has relay');
    assert.strictEqual(st.state.relay.carrier, null, label + ' carrier null at start');
    assert.equal(typeof st.state.relay.spot, 'number', label + ' spot is number');
    assert.ok(Array.isArray(st.state.relay.score) && st.state.relay.score.length === 4, label + ' score[4]');
    assert.equal(typeof st.state.relay.live, 'boolean', label + ' live is boolean');
  }
  const dSt = lastOf(dave.msgs, 'state');
  assert.ok(dSt && dSt.state.relay, 'spectator snapshot has relay');

  g.hub.dispose();
});

test('relay: getResult relay shape; room carries result', (t) => {
  const g = relayRoom(t, 1, 7);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const alice = g.ps[0];
  const over = playOut(t, alice.msgs);
  assert.ok(over, 'relay game ended');
  const r = over.result;
  assert.equal(r.mode, 'relay');
  assert.ok(Array.isArray(r.score) && r.score.length === 4, 'score array[4]');
  assert.ok(r.score.every(Number.isInteger), 'score entries are integers');
  assert.ok(Number.isInteger(r.rounds) && r.rounds >= 1, 'rounds is a positive integer');
  // no round cap: the result is { mode, score, rounds } only, and someone reached RELAY_WIN
  assert.deepEqual(Object.keys(r).sort(), ['mode', 'rounds', 'score'], 'no cap / draw fields');
  assert.ok(r.score.some(s => s >= rules.RELAY_WIN), 'someone reached RELAY_WIN');
  assert.deepEqual(lastOf(alice.msgs, 'room').result, r, 'room carries result');
  g.hub.dispose();
});

test('relay: co-op getResult unchanged', (t) => {
  const gc = coopRoom(t, 1, 7);
  gc.hub.message(gc.ps[0].cid, { t: 'start' });
  const overC = playOut(t, gc.ps[0].msgs);
  assert.ok(overC, 'coop game ended');
  assert.equal(overC.result.mode, 'coop', 'coop result mode unchanged');
  assert.ok(Array.isArray(overC.result.kills), 'coop kills array');
  gc.hub.dispose();
});

test('relay: disconnected carrier → bot takeover keeps the token', (t) => {
  // Set up: Alice (pid 0) is the carrier at her first turn
  const r = withSetup(state => {
    if (state.mode !== 'relay') return;
    state.relay.carrier = 0;
    state.relay.at = null;
    state.relay.live = false;
  });
  const g = relayRoom(t, 2, 7, r);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;

  // After rollActions fires setup, Alice is the carrier
  const st0 = lastOf(alice.msgs, 'state').state;
  assert.equal(st0.relay.carrier, 0, 'Alice is the carrier');

  // Alice disconnects
  g.hub.close(alice.cid);
  assert.equal(lastOf(bob.msgs, 'room').seats[0].connected, false, 'Alice seat disconnected');

  // Before grace: no takeover
  t.mock.timers.tick(GRACE_MS - 1);
  assert.ok(!eventsOf(bob.msgs).some(e => e.type === 'botTakeover' && e.pid === 0));

  // Grace expires: bot takes over
  t.mock.timers.tick(1);
  const st1 = lastOf(bob.msgs, 'state');
  assert.ok(st1.events.some(e => e.type === 'botTakeover' && e.pid === 0));
  // Token still with Alice's figure (pid 0 — now bot-driven)
  assert.equal(st1.state.relay.carrier, 0, 'token stays with seat 0 after takeover');

  g.hub.dispose();
});

test('relay: reconnect within grace while awaiting respawn', (t) => {
  // Kill Alice (pid 0) at her first turn via withSetup
  const r = withSetup(state => {
    if (state.mode !== 'relay') return;
    state.players[0].alive = false;
    state.players[0].hp = 0;
    // If Alice were the carrier, drop the token (relay ensures valid state)
    if (state.relay && state.relay.carrier === 0) {
      state.relay.carrier = null;
      state.relay.at = state.players[0].node;
    }
  });
  const g = relayRoom(t, 2, 7, r);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;

  // Alice's first turn fires setup: she's dead
  const st0 = lastOf(alice.msgs, 'state').state;
  assert.equal(st0.players[0].alive, false, 'Alice starts dead');

  // Alice disconnects
  g.hub.close(alice.cid);

  // Reconnect within grace: no takeover yet
  t.mock.timers.tick(GRACE_MS - 1);
  const { fn, msgs } = mkSend();
  const cid = g.hub.open(fn);
  g.hub.message(cid, { t: 'hello', token: 'tok0', name: 'Alice' });
  const rm = lastOf(msgs, 'room');
  assert.equal(rm.status, 'playing', 'room still playing');
  assert.equal(rm.seats[0].connected, true, 'Alice reconnected');
  assert.equal(rm.seats[0].isBot, false, 'Alice is human, not bot-taken-over');
  // No botTakeover for Alice
  assert.ok(!eventsOf(alice.msgs).some(e => e.type === 'botTakeover' && e.pid === 0));

  g.hub.dispose();
});

test('relay: last competing human leaves with spectator → match continues; nobody left → room deleted', (t) => {
  const g = relayRoom(t, 1);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const alice = g.ps[0];

  const dave = stranger(g.hub, 'Dave');
  g.hub.message(dave.cid, { t: 'join', code: g.code });
  assert.equal(lastOf(dave.msgs, 'room').seats.length, 5, 'Dave spectating');

  // Alice (last competing human) leaves
  g.hub.message(alice.cid, { t: 'leave' });
  assert.equal(g.hub.roomCount(), 1, 'room survives: Dave still there');
  assert.equal(lastOf(dave.msgs, 'room').status, 'playing', 'match still playing');

  // Dave also leaves → nobody left → abandon timer fires
  g.hub.message(dave.cid, { t: 'leave' });
  advance(t, ABANDON_MS + 1000, 1000);
  assert.equal(g.hub.roomCount(), 0, 'room deleted after everyone left');
});

test('relay: played-out match ends with relay result; winner consistent with final state (no round cap)', (t) => {
  // 1 human + 3 bots: plays to completion (multi=true so state.over is always 'end')
  const g = relayRoom(t, 1, 7);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const alice = g.ps[0];
  const over = playOut(t, alice.msgs);
  assert.ok(over, 'game ended');
  const r = over.result;
  assert.equal(r.mode, 'relay', 'relay mode on result');
  const finSt = alice.msgs.find(m => m.t === 'state' && m.events.some(e => e.type === 'over')).state;
  assert.equal(finSt.over, 'end', 'multiplayer: state.over is always end');
  // winner consistency
  assert.equal(finSt.winner, over.winner, 'finSt.winner matches over.winner');
  // no round cap: over only at RELAY_WIN deliveries, so there is always a winner and it holds RELAY_WIN
  assert.ok(Number.isInteger(over.winner), 'always a winner (no draw)');
  assert.equal(r.score[over.winner], rules.RELAY_WIN, 'the winner has RELAY_WIN deliveries');
  assert.ok(r.score.filter(s => s >= rules.RELAY_WIN).length === 1, 'exactly one seat reached RELAY_WIN');
  assert.deepEqual(lastOf(alice.msgs, 'room').result, r, 'room result matches over.result');
  g.hub.dispose();
});

test('relay: seat-0 online winner (2 deliveries)', (t) => {
  // Set up: Alice has 1 delivery, is the carrier, positioned one step from home.
  // A single move to home delivers the token → score[0]=2 → seat 0 wins.
  const r = withSetup(state => {
    if (state.mode !== 'relay') return;
    const home = state.players[0].home;
    // Place Alice at an unoccupied neighbor of home (Alice starts at home, so home is occupied by her)
    const neighbor = state.map.adj[home].find(id => !rules.occupied(state, id));
    if (!neighbor) return;
    state.players[0].node = neighbor;
    state.relay.carrier = 0;
    state.relay.at = null;
    state.relay.live = false;
    state.relay.score = [1, 0, 0, 0];
    state.actions = 4;   // withSetup runs after rollActions, so this overrides the rolled value
  });
  const g = relayRoom(t, 2, 7, r);
  const [alice, bob] = g.ps;
  g.hub.message(alice.cid, { t: 'start' });

  // After setup fires (Alice's first rollActions): Alice is a neighbor of home with the token
  const st0 = lastOf(alice.msgs, 'state').state;
  assert.equal(st0.relay.carrier, 0, 'setup: Alice is carrier');
  assert.deepEqual(st0.relay.score, [1, 0, 0, 0], 'setup: score[0]=1');
  const home = st0.players[0].home;

  // Alice moves to her home → delivery → score[0]=2 → win
  g.hub.message(alice.cid, { t: 'move', to: home });

  const over = eventsOf(alice.msgs).find(e => e.type === 'over');
  assert.ok(over, 'game over after delivery');
  assert.equal(over.winner, 0, 'seat 0 wins');
  assert.ok(over.result, 'result present');
  assert.equal(over.result.mode, 'relay');
  assert.equal(over.result.draw, undefined, 'no draw field (no round cap)');
  assert.equal(over.result.cap, undefined, 'no cap field (no round cap)');
  assert.equal(over.result.score[0], 2, 'score[0] = 2');

  g.hub.dispose();
});

// ======================= boss (Polymerase) =======================
function bossRoom(t, nHumans, seed = 7, rulesObj = rules) {
  const g = gameRoom(t, nHumans, seed, rulesObj);
  g.hub.message(g.ps[0].cid, { t: 'mode', mode: 'boss' });
  return g;
}

test('boss: create/mode boss accepted; lobby shows mode; mode switch works; unknown mode rejected', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const hub = mkHub();
  const obs = stranger(hub, 'Zed');

  // create with mode: 'boss' directly
  const a = stranger(hub, 'Alice');
  hub.message(a.cid, { t: 'create', public: true, mode: 'boss' });
  assert.equal(lastOf(a.msgs, 'room').mode, 'boss', 'room.mode = boss on create');
  assert.ok(lastOf(obs.msgs, 'lobby').rooms.some(r => r.mode === 'boss'), 'lobby lists boss room');

  // mode switch to boss on a waiting room
  const b = stranger(hub, 'Bob');
  hub.message(b.cid, { t: 'create', public: true });
  hub.message(b.cid, { t: 'mode', mode: 'boss' });
  assert.equal(lastOf(b.msgs, 'room').mode, 'boss', 'mode switch to boss');

  // unknown mode still rejected
  hub.message(b.cid, { t: 'mode', mode: 'raid' });
  assert.equal(last(b.msgs).code, 'invalid', 'unknown mode rejected');

  hub.dispose();
});

test('boss: rematch after mode change keeps new mode; second game has state.boss', (t) => {
  // bossRoom calls gameRoom which enables mock timers
  const g = bossRoom(t, 1);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const over = playOut(t, g.ps[0].msgs);
  assert.ok(over, 'game ended');
  g.hub.message(g.ps[0].cid, { t: 'mode', mode: 'versus' });
  assert.equal(lastOf(g.ps[0].msgs, 'room').mode, 'versus', 'mode change after game ends');
  g.hub.message(g.ps[0].cid, { t: 'mode', mode: 'boss' });
  assert.equal(lastOf(g.ps[0].msgs, 'room').mode, 'boss', 'switched back to boss');
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const st2 = lastOf(g.ps[0].msgs, 'state');
  assert.ok(st2.state.boss, 'second game also has state.boss');
  g.hub.dispose();
});

test('boss: game starts with state.boss; snapshots carry boss.route, co-op mines, no seeds/fx/landSeat', (t) => {
  const g = bossRoom(t, 2);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice, bob] = g.ps;

  // add a spectator
  const dave = stranger(g.hub, 'Dave');
  g.hub.message(dave.cid, { t: 'join', code: g.code });

  for (const [who, label] of [[alice, 'owner'], [bob, 'opponent'], [dave, 'spectator']]) {
    const st = lastOf(who.msgs, 'state').state;
    assert.ok(st.boss, label + ' has boss');
    assert.ok(Array.isArray(st.boss.route) && st.boss.route.length > 0, label + ' boss.route is non-empty array');
    // strips seeds and fx
    for (const k of ['zombieSeed', 'itemSeed', 'epicSeed', 'fx']) {
      assert.ok(!(k in st), label + ': ' + k + ' stripped');
    }
    // landSeat stripped from epics
    if (st.epics) st.epics.forEach(e => assert.ok(!('landSeat' in e), label + ': no landSeat on epic'));
    // co-op: every player starts with 1 mine charge (boss mode)
    assert.ok(st.players.every(p => p.mines >= 1), label + ': players have starting mines');
    // mode is coop engine-wise
    assert.equal(st.mode, 'coop', label + ': engine mode is coop');
  }

  g.hub.dispose();
});

test('boss: reconnect within grace gets snapshot with boss.route, co-op mines, no seeds/fx/landSeat', (t) => {
  const g = bossRoom(t, 2);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const [alice] = g.ps;

  // Alice disconnects and reconnects within grace
  g.hub.close(alice.cid);
  t.mock.timers.tick(GRACE_MS - 1);

  const alice2 = mkSend();
  const c2 = g.hub.open(alice2.fn);
  g.hub.message(c2, { t: 'hello', token: 'tok0', name: 'Alice' });

  const st = lastOf(alice2.msgs, 'state');
  assert.ok(st, 'reconnected Alice gets a state');
  const snap = st.state;
  assert.ok(snap.boss, 'boss present in reconnect snapshot');
  assert.ok(Array.isArray(snap.boss.route) && snap.boss.route.length > 0, 'boss.route non-empty');
  for (const k of ['zombieSeed', 'itemSeed', 'epicSeed', 'fx']) {
    assert.ok(!(k in snap), k + ' stripped from reconnect snapshot');
  }
  if (snap.epics) snap.epics.forEach(e => assert.ok(!('landSeat' in e), 'no landSeat on epic'));
  assert.ok(snap.players.every(p => p.mines >= 1), 'starting mines present in reconnect snapshot');

  g.hub.dispose();
});

test('boss: route is re-picked after zombieSeed redraw', (t) => {
  // We instrument bossPickRoute to verify it was called after the zombieSeed redraw.
  let pickCount = 0;
  let lastU = null;
  const rBoss = Object.assign({}, rules, {
    bossPickRoute(state, u) {
      pickCount++;
      lastU = u;
      return rules.bossPickRoute(state, u);
    }
  });
  const g = bossRoom(t, 1, 7, rBoss);
  // pickCount may be 0 or 1 from newGame itself (via seedDraw) — but that uses the internal engine call
  // Reset count before start
  pickCount = 0;
  g.hub.message(g.ps[0].cid, { t: 'start' });
  // The server should have called bossPickRoute(state, rng()) once for the route redraw
  assert.equal(pickCount, 1, 'bossPickRoute called once during start');
  assert.equal(typeof lastU, 'number', 'bossPickRoute called with a number');
  // The route in the snapshot should match L or R strand
  const st = lastOf(g.ps[0].msgs, 'state').state;
  const side = lastU < 0.5 ? 'L' : 'R';
  assert.ok(st.boss.route[0].startsWith(side + '0'), 'route strand matches pick');
  g.hub.dispose();
});

test('boss: played-out match result has round + boss fields; boss fields absent from survival co-op', (t) => {
  // Play a full boss game to get a result (bossRoom enables mock timers)
  const g = bossRoom(t, 1);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const alice = g.ps[0];
  const over = playOut(t, alice.msgs);
  assert.ok(over, 'boss game ended');
  const r = over.result;
  assert.equal(r.mode, 'coop', 'mode is coop');
  assert.equal(typeof r.round, 'number', 'result.round is a number');
  assert.ok(r.round >= 1, 'round >= 1');
  assert.ok(r.boss, 'result.boss present');
  assert.ok(['killed', 'arrived', 'wiped'].includes(r.boss.outcome), 'boss.outcome is valid');
  assert.equal(typeof r.boss.hp, 'number', 'boss.hp is number');
  assert.equal(typeof r.boss.maxHp, 'number', 'boss.maxHp is number');
  assert.equal(typeof r.boss.pos, 'number', 'boss.pos is number');
  assert.equal(typeof r.boss.len, 'number', 'boss.len is number');
  assert.ok(Array.isArray(r.boss.dmg) && r.boss.dmg.length === 4, 'boss.dmg is array[4]');
  assert.ok(r.boss.dmg.every(Number.isInteger), 'boss.dmg entries are integers');
  assert.deepEqual(lastOf(alice.msgs, 'room').result, r, 'room.result matches');
  g.hub.dispose();
});

test('boss: survival co-op result shape unchanged (no boss/round fields)', (t) => {
  // separate test: coopRoom would collide with mock timers in a bossRoom test
  const gc = coopRoom(t, 1, 7);
  gc.hub.message(gc.ps[0].cid, { t: 'start' });
  const overC = playOut(t, gc.ps[0].msgs);
  assert.ok(overC, 'coop game ended');
  assert.equal(overC.result.mode, 'coop', 'coop result mode');
  assert.ok(!('boss' in overC.result), 'no boss field in coop result');
  assert.ok(!('round' in overC.result), 'no round field in coop result');
  assert.ok(Array.isArray(overC.result.kills), 'coop kills array');
  gc.hub.dispose();
});

test('boss: leave before round 3 → wiped; result carries round + boss with hp = maxHp = 9 × living', (t) => {
  // We need a spectator to keep the room alive after the human leaves
  // (hub.js leaveGameSeat deletes empty room before takeover can run)
  const g = bossRoom(t, 1);
  g.hub.message(g.ps[0].cid, { t: 'start' });
  const alice = g.ps[0];

  // Add a spectator before Alice leaves
  const zed = stranger(g.hub, 'Zed');
  g.hub.message(zed.cid, { t: 'join', code: g.code });
  assert.ok(lastOf(zed.msgs, 'room'), 'Zed joined as spectator');

  // Confirm we are in round 1 (boss not yet entered)
  const st0 = lastOf(alice.msgs, 'state').state;
  assert.equal(st0.round, 1, 'round 1');
  assert.ok(!st0.boss.id, 'boss not yet spawned');

  // Alice leaves → wiped (all humans left); leaveGameSeat immediately calls takeover(left=true)
  // which sets player.left=true, checkOver→wiped, finish; the over event goes to Zed (spectator)
  // since Alice's cid is cleared by leaveGameSeat before broadcast
  g.hub.message(alice.cid, { t: 'leave' });

  // Over fires synchronously (checkOver in takeover, not after grace); check Zed's msgs
  const over = eventsOf(zed.msgs).find(e => e.type === 'over');
  assert.ok(over, 'game ended after leave (Zed received over event)');
  const r = over.result;
  assert.equal(r.mode, 'coop', 'mode coop');
  assert.equal(r.boss.outcome, 'wiped', 'outcome wiped');
  assert.ok(typeof r.round === 'number', 'round is number');
  // before entry: maxHp = 9 × living; all 4 seats are alive (nothing hurts before round 3)
  const finSt = statesOf(zed.msgs).find(m => m.events.some(e => e.type === 'over')).state;
  const living = finSt.players.filter(p => p.alive).length;
  assert.equal(r.boss.maxHp, 9 * living, 'maxHp = 9 × living');
  assert.equal(r.boss.hp, r.boss.maxHp, 'hp = maxHp before entry');

  g.hub.dispose();
});
