'use strict';
const test      = require('node:test');
const assert    = require('node:assert');
const http      = require('http');
const WebSocket = require('ws');
const { startServer } = require('./index.js');

// ---- helpers ----

function wsConnect(port) {
  return new Promise((resolve, reject) => {
    const ws   = new WebSocket(`ws://localhost:${port}/ws`);
    const msgs = [];
    ws.on('message', data => msgs.push(JSON.parse(data)));
    ws.on('open',  () => resolve({ ws, msgs }));
    ws.on('error', reject);
  });
}

// Wait (polling) until msgs contains a message matching pred.
function waitMsg(msgs, pred, timeout = 3000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    function check() {
      const m = msgs.find(pred);
      if (m) return resolve(m);
      if (Date.now() - start > timeout) return reject(new Error('timeout waiting for message: ' + pred.toString()));
      setTimeout(check, 20);
    }
    check();
  });
}

function sendMsg(ws, obj) {
  return new Promise((resolve, reject) =>
    ws.send(JSON.stringify(obj), err => err ? reject(err) : resolve())
  );
}

function closeWs(ws) {
  return new Promise(resolve => {
    if (ws.readyState === WebSocket.CLOSED) return resolve();
    ws.once('close', resolve);
    ws.close();
  });
}

function httpGet(url) {
  return new Promise((resolve, reject) => {
    http.get(url, res => {
      let body = '';
      res.on('data', d => body += d);
      res.on('end',  () => resolve({ status: res.statusCode, type: res.headers['content-type'] || '', body }));
    }).on('error', reject);
  });
}

// ---- tests ----

test('e2e: hello → create → join → start → end → turn advances, both receive state', async () => {
  const { port, close } = await startServer(0);

  const c1 = await wsConnect(port);
  const c2 = await wsConnect(port);

  // hello
  await sendMsg(c1.ws, { t: 'hello', token: 'e2e-tok1', name: 'Alice' });
  await sendMsg(c2.ws, { t: 'hello', token: 'e2e-tok2', name: 'Bob' });
  await waitMsg(c1.msgs, m => m.t === 'me');
  await waitMsg(c2.msgs, m => m.t === 'me');

  // create
  await sendMsg(c1.ws, { t: 'create', public: true });
  const roomMsg = await waitMsg(c1.msgs, m => m.t === 'room' && m.status === 'waiting');
  const code = roomMsg.code;
  assert.ok(typeof code === 'string' && code.length === 4, 'room code is 4 chars');

  // join
  await sendMsg(c2.ws, { t: 'join', code });
  await waitMsg(c2.msgs, m => m.t === 'room' && m.seats.length === 2);

  // start (Alice is host)
  await sendMsg(c1.ws, { t: 'start' });

  // Both receive initial state at turn 0
  const st0_c1 = await waitMsg(c1.msgs, m => m.t === 'state');
  await waitMsg(c2.msgs, m => m.t === 'state');

  assert.equal(st0_c1.state.map, undefined, 'map not on the wire');
  assert.equal(st0_c1.state.log, undefined, 'log not on the wire');
  assert.equal(st0_c1.state.turn, 0, 'Alice goes first');
  assert.ok(st0_c1.turnMs > 0, 'turnMs > 0 for human turn');

  // Alice ends her turn
  await sendMsg(c1.ws, { t: 'end' });

  // Both receive a new state where turn has advanced past 0
  const stAdv_c1 = await waitMsg(c1.msgs, m => m.t === 'state' && m.state.turn !== 0);
  const stAdv_c2 = await waitMsg(c2.msgs, m => m.t === 'state' && m.state.turn !== 0);

  assert.ok(stAdv_c1.state.turn > 0, 'turn advanced for c1');
  assert.ok(stAdv_c2.state.turn > 0, 'turn advanced for c2');
  // Events include the turn event for the new turn
  assert.ok(stAdv_c1.events.some(e => e.type === 'turn'), 'turn event in events');

  await closeWs(c1.ws);
  await closeWs(c2.ws);
  await close();
});

test('e2e: /solo/ returns 200 HTML (single-player page)', async () => {
  const { port, close } = await startServer(0);
  const r = await httpGet(`http://localhost:${port}/solo/`);
  assert.equal(r.status, 200);
  assert.ok(r.type.includes('text/html'), '/solo/ content-type is html');
  assert.ok(r.body.includes('<html') || r.body.includes('<!DOCTYPE'), '/solo/ body is HTML');
  await close();
});

test('e2e: /rules.js returns 200', async () => {
  const { port, close } = await startServer(0);
  const r = await httpGet(`http://localhost:${port}/rules.js`);
  assert.equal(r.status, 200, '/rules.js should be 200');
  await close();
});

test('e2e: / returns 200 or 503 depending on web/dist (build-independent)', async () => {
  const { port, close } = await startServer(0);
  const r = await httpGet(`http://localhost:${port}/`);
  // 200 if web/dist exists, 503 if it doesn't — never a crash
  assert.ok(r.status === 200 || r.status === 503, `/ returned ${r.status} (expected 200 or 503)`);
  await close();
});

test('e2e: bad JSON closes the websocket', async () => {
  const { port, close } = await startServer(0);
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  await new Promise(r => ws.once('open', r));
  ws.send('not json at all');
  const code = await new Promise(resolve => ws.once('close', (c) => resolve(c)));
  assert.ok(code !== undefined, 'socket closed after bad JSON');
  await close();
});

test('e2e: abrupt TCP teardown does not crash the server (error handler)', async () => {
  const { port, close } = await startServer(0);

  // Open a first client and connect it normally.
  const c1 = await wsConnect(port);
  await sendMsg(c1.ws, { t: 'hello', token: 'err-tok1', name: 'Alice' });
  await waitMsg(c1.msgs, m => m.t === 'me');

  // Open a second client and destroy its underlying TCP socket mid-flight,
  // which causes the server-side ws to emit 'error' (ECONNRESET / broken pipe).
  const c2 = new WebSocket(`ws://localhost:${port}/ws`);
  await new Promise(r => c2.once('open', r));
  // Destroy the raw socket — bypasses the WebSocket close handshake.
  c2._socket.destroy();
  // Give the server a moment to process the error/close event.
  await new Promise(r => setTimeout(r, 100));

  // Server must still be up: c1 can still exchange messages.
  await sendMsg(c1.ws, { t: 'create', public: true });
  const roomMsg = await waitMsg(c1.msgs, m => m.t === 'room' && m.status === 'waiting');
  assert.ok(roomMsg.code, 'server still responds after abrupt client teardown');

  await closeWs(c1.ws);
  await close();
});
