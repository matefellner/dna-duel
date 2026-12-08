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
