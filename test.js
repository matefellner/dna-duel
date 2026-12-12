const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), vm = require('vm'), path = require('path');
function load() {
  const ctx = vm.createContext({});
  const p = path.join(__dirname, 'rules.js');
  if (fs.existsSync(p)) vm.runInContext(fs.readFileSync(p, 'utf8'), ctx, { filename: 'rules.js' });
  return ctx;
}

// --- Task 1: map.js tests ---
const G = load();
const m = G.buildMap('ACTG');

test('map size', () => {
  assert.strictEqual(Object.keys(m.nodes).length, 98);
  const totalDirEdges = Object.keys(m.adj).reduce((s, id) => s + m.adj[id].length, 0);
  assert.strictEqual(totalDirEdges / 2, 108);
});

test('base pairs', () => {
  assert.strictEqual(m.nodes['R3.B'].base, 'T');
  assert.strictEqual(m.nodes['R0.B'].base, 'C');
  assert.ok(m.adj['L0.B'].includes('R3.B'));
});

test('crossing costs 3', () => {
  assert.strictEqual(G.distances(m, 'L0.C1')['R3.C1'], 3);
});

test('dead ends', () => {
  assert.strictEqual(m.adj['L0.OP1'].length, 1);
  assert.strictEqual(m.adj['L3.O3'].length, 1);
  assert.strictEqual(m.nodes['L3.O3'].label, 'OH');
});

test('starts and items', () => {
  // v2: starts on P nodes; floor(4/2)=2
  assert.deepStrictEqual(Array.from(m.starts), ['L0.P', 'L2.P', 'R0.P', 'R2.P']);
  assert.strictEqual(m.pIds.length, 8);
  assert.strictEqual(m.baseIds.length, 8);
  assert.strictEqual(m.itemIds.length, 16);
});

test('path', () => {
  assert.deepStrictEqual(
    Array.from(G.shortestPath(m, 'L0.C1', 'R3.C1')),
    ['L0.C1', 'L0.B', 'R3.B', 'R3.C1']
  );
});

// --- v2 map tests ---

test('item spots', () => {
  const m2 = G.buildMap('ACTG');
  assert.strictEqual(m2.itemIds.length, 16, '16 item spots');
  for (var i = 0; i < m2.itemIds.length; i++) {
    var id = m2.itemIds[i];
    assert.ok(id.endsWith('.OP1') || id.endsWith('.OP2'), id + ' is OP1 or OP2');
    assert.ok(!id.endsWith('.OP3'), id + ' is not OP3');
  }
  // Type distribution 4/3/3/3/3
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  const vals = Array.from(Object.values(s.items));
  assert.strictEqual(vals.filter(v => v.type === 'heal').length, 3, '3 heal');
  assert.strictEqual(vals.filter(v => v.type === 'weapon').length, 4, '4 weapon');
  assert.strictEqual(vals.filter(v => v.type === 'burst').length, 3, '3 burst');
  assert.strictEqual(vals.filter(v => v.type === 'speed').length, 3, '3 speed');
  assert.strictEqual(vals.filter(v => v.type === 'shield').length, 3, '3 shield');
});

test('starts on P', () => {
  const m2 = G.buildMap('ACTG');
  const startsArr = Array.from(m2.starts);
  assert.deepStrictEqual(startsArr, ['L0.P', 'L2.P', 'R0.P', 'R2.P']);
  for (var i = 0; i < startsArr.length; i++) {
    assert.strictEqual(m2.nodes[startsArr[i]].kind, 'p', startsArr[i] + ' is kind p');
  }
});

// --- Task 2: engine.js tests ---

test('new game', () => {
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  const startsArr = Array.from(s.map.starts);
  const nodesArr = Array.from(s.players).map(p => p.node);
  assert.strictEqual(nodesArr.length, 4);
  assert.ok(nodesArr.every(n => startsArr.includes(n)), 'all players start on a start node');
  assert.strictEqual(new Set(nodesArr).size, 4, 'all start nodes distinct');
  assert.ok(Array.from(s.players).every(p => p.hp === G.MAX_HP), 'all hp = MAX_HP');
  const vals = Array.from(Object.values(s.items));
  assert.strictEqual(vals.filter(v => v.type === 'heal').length, 3, '3 heal items');
  assert.strictEqual(vals.filter(v => v.type === 'weapon').length, 4, '4 weapon items');
  assert.strictEqual(vals.filter(v => v.type === 'burst').length, 3, '3 burst items');
  assert.strictEqual(vals.filter(v => v.type === 'speed').length, 3, '3 speed items');
  assert.strictEqual(vals.filter(v => v.type === 'shield').length, 3, '3 shield items');
  assert.strictEqual(s.round, 1, 'round starts at 1');
  assert.strictEqual(s.turn, 0);
  assert.strictEqual(s.actions, 0);
  assert.strictEqual(s.freeMoves, 0, 'freeMoves starts at 0');
  assert.strictEqual(s.over, null);
  assert.ok(Array.from(s.players).every(p => p.burst === 0), 'all burst = 0');
  assert.ok(Array.from(s.players).every(p => Array.isArray(p.speed) && p.speed.length === 0), 'all speed = []');
  assert.ok(Array.from(s.players).every(p => p.shield === false), 'all shield = false');
  assert.strictEqual(s.lastRoll, 0, 'lastRoll starts at 0');
});

test('roll', () => {
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  const seen = new Map();
  for (let i = 0; i < 1600; i++) {
    const r = G2.rollActions(s, rng);
    assert.ok(r >= 2 && r <= 8, `out of range: ${r}`);
    const d = Array.from(s.lastDice);
    assert.ok(d.every(x => x >= 1 && x <= 4) && d[0] + d[1] === s.lastRoll, '2d4 pair sums to lastRoll');
    seen.set(r, (seen.get(r) || 0) + 1);
  }
  assert.strictEqual(seen.size, 7, 'all sums 2..8 seen');
  assert.ok(seen.get(5) > seen.get(2) * 2 && seen.get(5) > seen.get(8) * 2, 'bell shape: 5 far likelier than 2 or 8');
});

test('move spends cost', () => {
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  s.players[0].node = 'L0.C1';
  s.actions = 3;
  s.turn = 0;
  const ok = G2.move(s, 0, 'R3.B');
  assert.strictEqual(ok, true);
  assert.strictEqual(s.actions, 1);
  assert.strictEqual(s.players[0].node, 'R3.B');
});

test('move rejects', () => {
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  s.turn = 0;
  s.actions = 3;
  s.players[0].node = 'L0.C1';
  s.players[1].node = 'R3.B'; // occupy target

  // target occupied
  assert.strictEqual(G2.move(s, 0, 'R3.B'), false, 'occupied target rejected');
  assert.strictEqual(s.players[0].node, 'L0.C1');
  assert.strictEqual(s.actions, 3);

  // cost > actions
  s.players[1].node = 'L2.B';
  s.actions = 1;
  assert.strictEqual(G2.move(s, 0, 'R3.B'), false, 'too far rejected');
  assert.strictEqual(s.players[0].node, 'L0.C1');
  assert.strictEqual(s.actions, 1);

  // wrong player (P1 on P0's turn)
  s.actions = 3;
  assert.strictEqual(G2.move(s, 1, 'L2.C1'), false, 'wrong player rejected');

  // game over
  s.over = 'win';
  assert.strictEqual(G2.move(s, 0, 'R3.B'), false, 'game over rejected');
  s.over = null;
});

test('pass-through', () => {
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  s.turn = 0;
  s.actions = 3;
  s.players[0].node = 'L0.C1';
  s.players[1].node = 'L0.B'; // occupy intermediate node
  const ok = G2.move(s, 0, 'R3.B');
  assert.strictEqual(ok, true, 'pass-through allowed');
  assert.strictEqual(s.actions, 1); // cost was 2
  assert.strictEqual(s.players[0].node, 'R3.B');
});

test('item pickup', () => {
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  s.turn = 0;
  // path L0.P -> L0.OP1 (cost 1); L0.OP1 is visited (destination)
  s.players[0].node = 'L0.P';
  s.players[0].hp = 3;
  s.players[0].weapon = false;
  s.players[0].burst = 0;
  s.items = {};
  s.items['L0.OP1'] = { type: 'heal', readyAt: 1 };
  s.round = 1;
  s.actions = 1;
  assert.strictEqual(G2.move(s, 0, 'L0.OP1'), true);
  assert.strictEqual(s.players[0].hp, 4, 'heal applied');
  assert.strictEqual(G2.itemAt(s, 'L0.OP1'), null, 'heal item not available after pickup');
  assert.strictEqual(s.items['L0.OP1'].readyAt, 5, 'readyAt = round+4 = 5');

  // weapon pickup
  s.players[0].node = 'L0.P';
  s.players[0].weapon = false;
  s.items['L0.OP1'] = { type: 'weapon', readyAt: 1 };
  s.round = 1;
  s.actions = 1;
  assert.strictEqual(G2.move(s, 0, 'L0.OP1'), true);
  assert.strictEqual(s.players[0].weapon, true, 'weapon applied');
  assert.strictEqual(G2.itemAt(s, 'L0.OP1'), null, 'weapon item not available after pickup');
});

test('item stays', () => {
  const G2 = load();
  const rng = G2.makeRng(1);

  // heal stays when hp full
  const s1 = G2.newGame('ACTG', rng);
  s1.turn = 0;
  s1.players[0].node = 'L0.P';
  s1.items = {};
  s1.items['L0.OP1'] = { type: 'heal', readyAt: 1 };
  s1.round = 1;
  s1.players[0].hp = G2.MAX_HP;
  s1.players[0].weapon = false;
  s1.actions = 1;
  G2.move(s1, 0, 'L0.OP1');
  assert.strictEqual(G2.itemAt(s1, 'L0.OP1'), 'heal', 'heal stays when full hp');

  // weapon stays when already armed
  const s2 = G2.newGame('ACTG', rng);
  s2.turn = 0;
  s2.players[0].node = 'L0.P';
  s2.items = {};
  s2.items['L0.OP1'] = { type: 'weapon', readyAt: 1 };
  s2.round = 1;
  s2.players[0].weapon = true;
  s2.actions = 1;
  G2.move(s2, 0, 'L0.OP1');
  assert.strictEqual(G2.itemAt(s2, 'L0.OP1'), 'weapon', 'weapon stays when already armed');
});

// --- v2 engine tests ---

test('pickup sets timer', () => {
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  s.turn = 0;
  s.round = 2;
  s.players[0].node = 'L0.P';
  s.players[0].hp = 3;
  s.items = {};
  s.items['L0.OP1'] = { type: 'heal', readyAt: 1 };
  s.actions = 1;
  G2.move(s, 0, 'L0.OP1');
  assert.strictEqual(s.items['L0.OP1'].readyAt, 6, 'readyAt = round + 4 = 6');
  assert.strictEqual(G2.itemAt(s, 'L0.OP1'), null, 'itemAt null after pickup');
  assert.strictEqual(G2.itemCountdown(s, 'L0.OP1'), 4, 'countdown = 4');
});

test('respawn', () => {
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  s.round = 1;
  s.turn = 0;
  s.players[0].node = 'L0.P';
  s.players[1].node = 'L0.OP1';
  s.players[2].node = 'L2.P';
  s.players[3].node = 'R0.P';
  s.players[0].hp = 3;
  s.items = {};
  s.items['L0.OP2'] = { type: 'heal', readyAt: 1 };
  s.actions = 1;
  // Pick up: L0.P -> L0.OP2 (cost 1)
  G2.move(s, 0, 'L0.OP2');
  assert.strictEqual(G2.itemAt(s, 'L0.OP2'), null, 'not available after pickup');
  assert.strictEqual(s.items['L0.OP2'].readyAt, 5, 'readyAt = 1+4 = 5');
  // Advance 4 full rounds (16 endTurns with 4 alive players, each wrap increments round)
  for (var i = 0; i < 16; i++) G2.endTurn(s);
  assert.strictEqual(s.round, 5, 'round = 5 after 4 full rounds');
  assert.ok(['heal', 'burst', 'speed', 'shield', 'mine'].includes(G2.itemAt(s, 'L0.OP2')), 'a non-weapon item is available after 4 rounds');
  assert.strictEqual(G2.itemCountdown(s, 'L0.OP2'), 0, 'countdown 0 when ready');
});

test('respawn under figure', () => {
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  s.round = 1;
  s.turn = 0;
  s.players[0].node = 'L0.P';
  s.players[1].node = 'L0.OP2'; // P1 standing on the item spot
  s.players[2].node = 'L2.P';
  s.players[3].node = 'R0.P';
  s.players[1].hp = 3;
  s.items = {};
  s.items['L0.OP2'] = { type: 'heal', readyAt: 5 }; // not ready yet at round=1
  assert.strictEqual(G2.itemAt(s, 'L0.OP2'), null, 'not available at round=1');
  // Advance 4 full rounds (16 endTurns)
  for (var i = 0; i < 16; i++) G2.endTurn(s);
  assert.strictEqual(s.round, 5, 'round = 5');
  // Item is now available but P1 is still there: no auto-pickup happened
  assert.strictEqual(G2.itemAt(s, 'L0.OP2'), 'heal', 'item available after respawn');
  assert.strictEqual(s.players[1].hp, 3, 'P1 hp unchanged (no auto-pickup on respawn)');
});

test('round with dead P0', () => {
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  s.round = 1;
  s.turn = 3;
  s.players[0].alive = false; // P0 dead
  s.players[1].alive = true;
  s.players[2].alive = true;
  s.players[3].alive = true;
  // endTurn from P3: next alive after P3 -> P0 dead -> P1 (id=1); 1 <= 3 -> wrap -> round++
  G2.endTurn(s);
  assert.strictEqual(s.turn, 1, 'skips dead P0, lands on P1');
  assert.strictEqual(s.round, 2, 'round incremented on wrap even with P0 dead');
});

test('burst pickup', () => {
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  s.turn = 0;
  s.round = 1;
  s.players[0].node = 'L0.P';
  s.players[0].burst = 0;
  s.items = {};
  s.items['L0.OP1'] = { type: 'burst', readyAt: 1 };
  s.actions = 1;
  G2.move(s, 0, 'L0.OP1');
  assert.strictEqual(s.players[0].burst, 3, 'burst set to 3 after pickup');
  assert.strictEqual(G2.itemAt(s, 'L0.OP1'), null, 'burst item not available after pickup');

  // burst not taken when already at cap (9)
  s.players[0].node = 'L0.P';
  s.items['L0.OP1'] = { type: 'burst', readyAt: 1 };
  s.actions = 1;
  s.players[0].burst = 9;
  G2.move(s, 0, 'L0.OP1');
  assert.strictEqual(s.players[0].burst, 9, 'burst stays 9 when already at cap');
  assert.strictEqual(G2.itemAt(s, 'L0.OP1'), 'burst', 'burst item stays when player full');
});

test('speed pickup', () => {
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  s.turn = 0;
  s.round = 1;
  s.players[0].node = 'L0.P';
  s.players[0].hp = G2.MAX_HP;
  s.items = {};
  s.items['L0.OP1'] = { type: 'speed', readyAt: 1 };
  s.actions = 1;
  s.freeMoves = 0;
  // Move to L0.OP1 (cost 1); action spent, speed grants freeMoves+1
  G2.move(s, 0, 'L0.OP1');
  assert.strictEqual(s.freeMoves, 1, 'freeMoves = 1 after speed pickup');
  assert.strictEqual(s.actions, 0, 'actions spent on the move');
  assert.strictEqual(G2.itemAt(s, 'L0.OP1'), null, 'speed item not available after pickup');

  // freeMoves used before actions: actions=2, freeMoves=1, move cost 1 -> free move used, actions stays 2
  s.players[0].node = 'L0.P';
  s.turn = 0;
  s.actions = 2;
  s.freeMoves = 1;
  s.items = {};
  G2.move(s, 0, 'L0.OP1'); // cost 1, freeMoves 1->0, actions stays 2
  assert.strictEqual(s.freeMoves, 0, 'freeMoves decremented');
  assert.strictEqual(s.actions, 2, 'actions unchanged when free move covered cost');
});

test("free moves can't shoot", () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].node = 'L0.C1';
  s.players[1].node = 'L0.C2'; // dist 1
  s.turn = 0;
  s.actions = 1;
  s.freeMoves = 1; // actions+freeMoves=2 but actions alone=1
  assert.strictEqual(G2.canShoot(s, 0, 1), false, 'canShoot false with actions=1 even with freeMoves=1');
  assert.strictEqual(G2.shoot(s, 0, 1, () => 0.99), null, 'shoot null with actions=1');
});

test('freeMoves reset on endTurn', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.turn = 0;
  s.freeMoves = 2;
  G2.endTurn(s);
  assert.strictEqual(s.freeMoves, 0, 'freeMoves reset to 0 on endTurn');
});

// --- Task 3: shooting, bonuses, turns, game end ---

test('hit chance: dist 1 no bonuses', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  // L0.C1 and L0.C2 are adjacent ring atoms (dist 1), neither is a base
  s.players[0].node = 'L0.C1';
  s.players[0].weapon = false;
  s.players[1].node = 'L0.C2';
  assert.strictEqual(G2.hitChance(s, 0, 1), 5/6);
});

test('hit chance: dist 3 no bonuses', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  // L0.C1 to R3.C1 is dist 3 (from path test)
  s.players[0].node = 'L0.C1';
  s.players[0].weapon = false;
  s.players[1].node = 'R3.C1';
  assert.strictEqual(G2.hitChance(s, 0, 1), 3/6);
});

test('hit chance: dist 3 target on A', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].node = 'R3.O4';
  s.players[0].weapon = false;
  s.players[1].node = 'L0.B'; // base 'A'
  assert.strictEqual(G2.hitChance(s, 0, 1), 2/6);
});

test('hit chance: shooter on T dist 3', () => {
  // v4: T = Távcső (range+1, not atk). range=4, atk=0, dist=3 -> roll>3 -> 3/6.
  // Before v4: T = Találat (atk+1). range=3, atk=1, dist=3 -> roll+1>3 -> 4/6.
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].node = 'L2.B'; // base 'T'
  s.players[0].weapon = false;
  s.players[1].node = 'R1.O4';
  assert.strictEqual(G2.hitChance(s, 0, 1), 3/6);
});

test('hit chance: dist 4 out of range', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].node = 'L0.C1';
  s.players[0].weapon = false;
  s.players[1].node = 'L1.P';
  assert.strictEqual(G2.hitChance(s, 0, 1), 0);
});

test('hit chance: shooter on C dist 4', () => {
  // v4: C = Célzás (atk+1, not range). range=3, dist=4 -> out of range -> 0.
  // Before v4: C = Céltávcső (range+1). range=4, atk=0, dist=4 -> roll>4 -> 2/6.
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].node = 'L1.B'; // base 'C'
  s.players[0].weapon = false;
  s.players[1].node = 'L1.O3';
  assert.strictEqual(G2.hitChance(s, 0, 1), 0);
});

test('hit chance: shooter C+weapon target A dist 5', () => {
  const G2 = load();
  const customMap = {
    nodes: {
      'C_node': {id:'C_node', kind:'base', label:'C', x:0, y:0, base:'C'},
      'm1': {id:'m1', kind:'atom', label:'', x:0, y:0},
      'm2': {id:'m2', kind:'atom', label:'', x:0, y:0},
      'm3': {id:'m3', kind:'atom', label:'', x:0, y:0},
      'm4': {id:'m4', kind:'atom', label:'', x:0, y:0},
      'A_node': {id:'A_node', kind:'base', label:'A', x:0, y:0, base:'A'},
      'other': {id:'other', kind:'atom', label:'', x:0, y:0},
    },
    adj: {
      'C_node': ['m1'], 'm1': ['C_node','m2'], 'm2': ['m1','m3'],
      'm3': ['m2','m4'], 'm4': ['m3','A_node'], 'A_node': ['m4'], 'other': [],
    },
    starts: [], baseIds: ['C_node','A_node'], pIds: []
  };
  const s = {
    map: customMap,
    players: [
      {id:0, name:'Player', isBot:false, node:'C_node', hp:G2.MAX_HP, weapon:true,  burst:0, alive:true},
      {id:1, name:'Bot 1',  isBot:true,  node:'A_node', hp:G2.MAX_HP, weapon:false, burst:0, alive:true},
      {id:2, name:'Bot 2',  isBot:true,  node:'other',  hp:G2.MAX_HP, weapon:false, burst:0, alive:true},
      {id:3, name:'Bot 3',  isBot:true,  node:'other',  hp:G2.MAX_HP, weapon:false, burst:0, alive:true},
    ],
    items: {}, round: 1, freeMoves: 0, turn: 0, actions: 2, log: [], over: null
  };
  // v4: C = Célzás (atk+1, not range). range = 3+0+1(weapon)=4; dist=5 -> out of range -> 0.
  // Before v4: C = Céltávcső (range+1). range=3+1+1=5; atk=0; dist=5; def=1(A) -> roll>6 impossible, roll=6 -> 1/6.
  assert.strictEqual(G2.hitChance(s, 0, 1), 0);
});

// --- Task 4 (v4): T = Távcső (range+1), C = Célzás (atk+1) ---

test('telescope range: T=4 no-weapon, T+weapon=5, C=3', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].weapon = false;
  s.players[0].node = 'L2.B'; // base 'T'
  assert.strictEqual(G2.range(s, 0), 4, 'T base, no weapon: range 4');
  s.players[0].weapon = true;
  assert.strictEqual(G2.range(s, 0), 5, 'T base + weapon: range 5');
  s.players[0].weapon = false;
  s.players[0].node = 'L1.B'; // base 'C'
  assert.strictEqual(G2.range(s, 0), 3, 'C base: no range bonus, range 3');
});

test('crosshair attack: C=atk+1 in hitChanceFrom, T=no atk', () => {
  const G2 = load();
  // Map: C_node --m1--m2-- t_node (C_node to t_node: dist=3)
  //      T_node -- t_node        (T_node to t_node: dist=1)
  const customMap = {
    nodes: {
      'C_node': {id:'C_node', kind:'base', label:'C', x:0, y:0, base:'C'},
      'm1':     {id:'m1',     kind:'atom', label:'', x:0, y:0},
      'm2':     {id:'m2',     kind:'atom', label:'', x:0, y:0},
      't_node': {id:'t_node', kind:'atom', label:'', x:0, y:0},
      'T_node': {id:'T_node', kind:'base', label:'T', x:0, y:0, base:'T'},
      'other':  {id:'other',  kind:'atom', label:'', x:0, y:0},
    },
    adj: {
      'C_node': ['m1'], 'm1': ['C_node','m2'], 'm2': ['m1','t_node'],
      't_node': ['m2','T_node'], 'T_node': ['t_node'], 'other': [],
    },
    starts: [], baseIds: ['C_node','T_node'], pIds: []
  };
  const baseState = {
    map: customMap,
    players: [
      {id:0, name:'Player', isBot:false, node:'C_node', hp:G2.MAX_HP, weapon:false, burst:0, alive:true},
      {id:1, name:'Bot 1',  isBot:true,  node:'t_node', hp:G2.MAX_HP, weapon:false, burst:0, alive:true},
      {id:2, name:'Bot 2',  isBot:true,  node:'other',  hp:G2.MAX_HP, weapon:false, burst:0, alive:true},
      {id:3, name:'Bot 3',  isBot:true,  node:'other',  hp:G2.MAX_HP, weapon:false, burst:0, alive:true},
    ],
    items: {}, round: 1, freeMoves: 0, turn: 0, actions: 2, log: [], over: null
  };
  // Shooter on C (atk+1), target at dist=3, no def: range=3, atk=1
  // hit when roll+1>3 -> roll>2 -> rolls 3,4,5,6 = 4/6
  assert.strictEqual(G2.hitChanceFrom(baseState, 0, 'C_node', 1), 4/6, 'C atk+1 dist=3: 4/6');

  // Shooter on T (range+1, no atk), target at dist=1: range=4, atk=0
  // hit when roll+0>1 -> roll>1 -> rolls 2,3,4,5,6 = 5/6
  assert.strictEqual(G2.hitChanceFrom(baseState, 0, 'T_node', 1), 5/6, 'T range+1, no atk: dist=1 -> 5/6');
});

test('crosshair attack: C=atk+1 in shoot', () => {
  const G2 = load();
  // Custom map: C_node --m1--m2-- t_node (dist=3), no def bonus
  const customMap = {
    nodes: {
      'C_node': {id:'C_node', kind:'base', label:'C', x:0, y:0, base:'C'},
      'm1':     {id:'m1',     kind:'atom', label:'', x:0, y:0},
      'm2':     {id:'m2',     kind:'atom', label:'', x:0, y:0},
      't_node': {id:'t_node', kind:'atom', label:'', x:0, y:0},
      'other':  {id:'other',  kind:'atom', label:'', x:0, y:0},
    },
    adj: {
      'C_node': ['m1'], 'm1': ['C_node','m2'], 'm2': ['m1','t_node'], 't_node': ['m2'],
      'other': [],
    },
    starts: [], baseIds: ['C_node'], pIds: []
  };
  const s = {
    map: customMap,
    players: [
      {id:0, name:'Player', isBot:false, node:'C_node', hp:G2.MAX_HP, weapon:false, burst:0, alive:true},
      {id:1, name:'Bot 1',  isBot:true,  node:'t_node', hp:G2.MAX_HP, weapon:false, burst:0, alive:true},
      {id:2, name:'Bot 2',  isBot:true,  node:'other',  hp:G2.MAX_HP, weapon:false, burst:0, alive:true},
      {id:3, name:'Bot 3',  isBot:true,  node:'other',  hp:G2.MAX_HP, weapon:false, burst:0, alive:true},
    ],
    items: {}, round: 1, freeMoves: 0, turn: 0, actions: 2, log: [], over: null
  };
  // dist C_node->t_node = 3; range = 3 (C=atk not range); atk=1
  // roll=3 (rng()=2/6): 3+1=4 > 3+0 -> hit
  const result = G2.shoot(s, 0, 1, () => 2/6); // floor(2/6*6)+1 = floor(2)+1 = 3
  assert.ok(result !== null, 'shot accepted (in range with C atk+1)');
  assert.strictEqual(result.roll, 3, 'roll=3');
  assert.strictEqual(result.hit, true, 'hit: 3+atk(1)=4 > dist(3)+def(0)');
});

test('shoot rejects', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].node = 'L0.C1';
  s.players[0].weapon = false;
  s.players[0].alive = true;
  s.players[1].node = 'L0.C2'; // dist 1
  s.players[1].alive = true;
  s.turn = 0;

  // actions < 2
  s.actions = 1;
  assert.strictEqual(G2.shoot(s, 0, 1, () => 0.99), null, 'actions=1 rejected');
  assert.strictEqual(s.actions, 1, 'actions unchanged after actions=1 reject');

  // target out of range (L1.P is dist 4 from L0.C1, range=3)
  s.actions = 2;
  s.players[1].node = 'L1.P';
  assert.strictEqual(G2.shoot(s, 0, 1, () => 0.99), null, 'out of range rejected');
  assert.strictEqual(s.actions, 2, 'actions unchanged after out-of-range reject');

  // target dead
  s.players[1].node = 'L0.C2';
  s.players[1].alive = false;
  assert.strictEqual(G2.shoot(s, 0, 1, () => 0.99), null, 'target dead rejected');
  assert.strictEqual(s.actions, 2, 'actions unchanged after dead-target reject');
});

test('damage: G bonus', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].node = 'L3.B'; // base 'G'
  s.players[0].weapon = false;
  s.players[0].burst = 0;
  s.players[1].node = 'L3.C1'; // dist 1 from L3.B
  s.players[1].hp = G2.MAX_HP;
  s.players[1].alive = true;
  s.turn = 0;
  s.actions = 2;
  const result = G2.shoot(s, 0, 1, () => 0.99); // rng->0.99 -> roll 6 -> always hits
  assert.ok(result !== null, 'shot fired');
  assert.strictEqual(result.roll, 6, 'roll is 6');
  assert.strictEqual(result.hit, true, 'hit');
  assert.strictEqual(result.damage, 2, 'G bonus: damage = 2');
  assert.strictEqual(result.burst, false, 'no burst active');
  assert.strictEqual(s.players[1].hp, G2.MAX_HP - 2, 'target hp MAX_HP -> MAX_HP-2');
});

test('burst damage', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].node = 'L0.C1';
  s.players[0].weapon = false;
  s.players[0].burst = 3;
  s.players[1].node = 'L0.C2'; // dist 1
  s.players[1].hp = G2.MAX_HP;
  s.players[1].alive = true;
  s.turn = 0;
  s.actions = 2;
  // roll 6, burst=3, no G: damage = (1+0)*2 = 2
  const result = G2.shoot(s, 0, 1, () => 0.99);
  assert.ok(result !== null, 'shot fired');
  assert.strictEqual(result.roll, 6);
  assert.strictEqual(result.hit, true);
  assert.strictEqual(result.damage, 2, 'burst: damage = 2');
  assert.strictEqual(result.burst, true, 'burst flag true');
  assert.strictEqual(s.players[0].burst, 2, 'burst charge 3->2');
  assert.ok(s.log[0].includes('BURST'), 'log includes BURST');

  // on G: burst=2, roll 6: damage = (1+1)*2 = 4
  s.players[0].node = 'L3.B'; // base 'G'
  s.players[1].node = 'L3.C1'; // dist 1 from L3.B
  s.players[1].hp = G2.MAX_HP;
  s.players[0].burst = 2;
  s.turn = 0;
  s.actions = 2;
  const result2 = G2.shoot(s, 0, 1, () => 0.99);
  assert.ok(result2 !== null, 'shot fired');
  assert.strictEqual(result2.damage, 4, 'burst + G: damage = 4');
  assert.strictEqual(s.players[0].burst, 1, 'burst charge 2->1');
});

test('burst miss', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  // L0.C1 -> L0.B (base A, def+1), dist=1
  // roll=1, atk=0 (C1 is not a C base), def=1 -> 1>2? No; 1===6? No -> miss
  s.players[0].node = 'L0.C1';
  s.players[0].burst = 1;
  s.players[0].weapon = false;
  s.players[1].node = 'L0.B'; // base A, dist 1 from L0.C1
  s.players[1].alive = true;
  s.players[1].hp = G2.MAX_HP;
  s.turn = 0;
  s.actions = 2;
  const result = G2.shoot(s, 0, 1, () => 0); // rng=0 -> roll = floor(0*6)+1 = 1
  assert.ok(result !== null, 'shot fired');
  assert.strictEqual(result.roll, 1);
  assert.strictEqual(result.hit, false, 'miss');
  assert.strictEqual(result.damage, 0, 'no damage on miss');
  assert.strictEqual(result.burst, true, 'burst flag true on miss');
  assert.strictEqual(s.players[0].burst, 0, 'burst charge decremented on miss');
  assert.ok(s.log[s.log.length - 1].includes('BURST'), 'BURST in log on miss');
  assert.strictEqual(s.players[1].hp, G2.MAX_HP, 'target hp unchanged on miss');
});

test('human death ends game', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].node = 'L0.C1';
  s.players[0].hp = 1;
  s.players[0].alive = true;
  s.players[1].node = 'L0.C2';
  s.players[1].alive = true;
  s.players[2].node = 'R0.OP3';
  s.players[3].node = 'R3.O3';
  s.turn = 1;  // P1's turn
  s.actions = 2;
  G2.shoot(s, 1, 0, () => 0.99);
  assert.strictEqual(s.over, 'lose', 'over is lose');
  assert.strictEqual(G2.canShoot(s, 1, 2), false, 'canShoot false when game over');
  s.actions = 2;
  assert.strictEqual(G2.move(s, 1, 'L0.C3'), false, 'move false when game over');
});

test('win: last bot killed', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].node = 'L0.C1';
  s.players[0].weapon = false;
  s.players[1].node = 'L0.C2'; // last alive bot, hp=1
  s.players[1].hp = 1;
  s.players[1].alive = true;
  s.players[2].alive = false;
  s.players[3].alive = false;
  s.turn = 0;
  s.actions = 2;
  G2.shoot(s, 0, 1, () => 0.99);
  assert.strictEqual(s.over, 'win', 'over is win');
});

test('endTurn skips dead', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.turn = 0;
  s.players[1].alive = false; // P1 dead
  G2.endTurn(s);
  assert.strictEqual(s.turn, 2, 'skipped dead P1, landed on P2');
  assert.strictEqual(s.actions, 0, 'actions reset to 0');
});

// --- Task 4: bot.js tests ---

test('bot shoots in range', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].node = 'L0.C3';
  s.players[1].node = 'L0.C1';
  s.players[2].alive = false;
  s.players[3].alive = false;
  s.turn = 1;
  s.actions = 2;
  s.items = {};
  const a = G2.botAction(s, 1);
  assert.strictEqual(a.type, 'shoot', 'type is shoot');
  assert.strictEqual(a.target, 0, 'target is P0');
});

test('bot moves into range', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].node = 'R3.C1';
  s.players[1].node = 'L0.C3';
  s.players[2].alive = false;
  s.players[3].alive = false;
  s.turn = 1;
  s.actions = 4;
  s.items = {};
  const a = G2.botAction(s, 1);
  assert.strictEqual(a.type, 'move', 'type is move');
  const dists = G2.distances(s.map, a.to);
  assert.ok(dists['R3.C1'] <= 3, 'target node within range 3 of enemy');
  assert.ok(G2.distances(s.map, 'L0.C3')[a.to] <= 2, 'move cost <= 2');
});

test('bot approaches', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].node = 'L3.O3';
  s.players[1].node = 'L0.OP3';
  s.players[2].alive = false;
  s.players[3].alive = false;
  s.turn = 1;
  s.actions = 1;
  s.items = {};
  const curDist = G2.distances(s.map, 'L0.OP3')['L3.O3'];
  const a = G2.botAction(s, 1);
  assert.strictEqual(a.type, 'move', 'type is move');
  const newDist = G2.distances(s.map, a.to)['L3.O3'];
  assert.ok(newDist < curDist, 'moved to node strictly closer to enemy');
});

test('boxed-in bot ends', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].node = 'R3.O3'; // far away
  s.players[1].node = 'L0.OP1';
  s.players[2].node = 'L0.P';  // blocks only exit
  s.players[3].alive = false;
  s.turn = 1;
  s.actions = 1;
  s.items = {};
  const a = G2.botAction(s, 1);
  assert.strictEqual(a.type, 'end', 'boxed-in bot ends turn');
});

test('full bot game terminates', () => {
  const G2 = load();
  const rng = G2.makeRng(42);
  const s = G2.newGame('ACTG', rng);
  for (let i = 0; i < 4; i++) s.players[i].isBot = true;

  let turns = 0;
  let done = false;

  function aliveCount() {
    return Array.from(s.players).filter(p => p.alive).length;
  }

  while (!done && turns < 500) {
    G2.rollActions(s, rng);
    let actionsThisTurn = 0;
    while (true) {
      const a = G2.botAction(s, s.turn);
      if (a.type === 'end') break;
      let result;
      if (a.type === 'shoot') {
        result = G2.shoot(s, s.turn, a.target, rng);
        assert.ok(result !== null, `bot shoot returned null (turn ${turns})`);
      } else if (a.type === 'mine') {
        assert.ok(G2.placeMine(s, s.turn), `bot mine rejected (turn ${turns})`);
      } else if (a.type === 'jump') {
        assert.ok(G2.jump(s, s.turn, a.to), `bot jump rejected (turn ${turns})`);
      } else if (a.type === 'strike') {
        assert.ok(G2.swordStrike(s, s.turn, a.target), `bot strike rejected (turn ${turns})`);
      } else {
        result = G2.move(s, s.turn, a.to);
        assert.ok(result !== false, `bot move returned false (turn ${turns})`);
      }
      actionsThisTurn++;
      assert.ok(actionsThisTurn <= 20, `too many actions in turn ${turns}`);
      if (s.over !== null || aliveCount() <= 1) { done = true; break; }
    }
    if (!done) {
      G2.endTurn(s);
      turns++;
      if (s.over !== null || aliveCount() <= 1) done = true;
    }
  }

  assert.ok(done, 'game ended (over set or one player alive)');
  assert.ok(turns < 500, `game ended within 500 turns (took ${turns})`);
});

// --- Finding 3: hitChanceFrom tests ---

test('hitChanceFrom: own node equals hitChance; different node gives expected value', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].node = 'L0.C1';
  s.players[0].weapon = false;
  s.players[1].node = 'R3.C1';
  assert.strictEqual(G2.hitChanceFrom(s, 0, 'L0.C1', 1), G2.hitChance(s, 0, 1), 'own node equals hitChance');
  s.players[0].node = 'R3.C1';
  s.players[1].node = 'L0.C2';
  assert.strictEqual(G2.hitChanceFrom(s, 0, 'R3.C1', 1), 0, 'from R3.C1 out of range -> 0');
  assert.strictEqual(G2.hitChanceFrom(s, 0, 'L0.C1', 1), 5/6, 'from L0.C1 dist=1 -> 5/6');
});

// --- v4 bot tests (utility scoring, profiles) ---

// Small corridor map used by the item tests: P - n1 - n2 - n3 - n4 - n5 - E
function corridorState(items, profile) {
  const ids = ['P', 'n1', 'n2', 'n3', 'n4', 'n5', 'E'];
  const nodes = {}, adj = {};
  ids.forEach((id, i) => {
    nodes[id] = { id: id, kind: 'atom', label: '', x: 0, y: 0 };
    adj[id] = [];
    if (i > 0) { adj[id].push(ids[i - 1]); adj[ids[i - 1]].push(id); }
  });
  const pl = (id, node, alive, prof) => ({ id: id, name: 'P' + id, isBot: id !== 0, human: id === 0,
    node: node, hp: G.MAX_HP, weapon: false, burst: 0, speed: [], shield: false, alive: alive, profile: prof });
  return {
    map: { nodes: nodes, adj: adj, starts: ['P', 'E'], baseIds: [], pIds: [], itemIds: Object.keys(items) },
    players: [pl(0, 'E', true, null), pl(1, 'P', true, profile), pl(2, 'P', false, 'hunter'), pl(3, 'P', false, 'hunter')],
    items: items, round: 1, freeMoves: 0, turn: 1, actions: 3, log: [], over: null, multi: false
  };
}

// Runs the bot's whole turn on s; returns the list of actions taken.
function playBotTurn(G2, s, rng) {
  const pid = s.turn, taken = [];
  for (let step = 0; step < 40; step++) {
    const a = G2.botAction(s, pid);
    taken.push(a);
    if (a.type === 'end') return taken;
    if (a.type === 'move') assert.ok(G2.move(s, pid, a.to), 'move accepted');
    else if (a.type === 'jump') assert.ok(G2.jump(s, pid, a.to), 'jump accepted');
    else if (a.type === 'mine') assert.ok(G2.placeMine(s, pid), 'mine accepted');
    else if (a.type === 'strike') assert.ok(G2.swordStrike(s, pid, a.target), 'strike accepted');
    else assert.ok(G2.shoot(s, pid, a.target, rng), 'shoot accepted');
    if (s.over !== null) return taken;
  }
  assert.fail('bot turn did not end within 40 steps');
}

// Replaces 'bot ignores unneeded item node preference' (old rule-3 detour rule):
// an item the bot cannot use must not change its decision at all.
test('unneeded item does not change the plan', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    const withHeal = corridorState({ 'n2': { type: 'heal', readyAt: 1 } }, prof);  // hp MAX_HP: heal useless
    const without  = corridorState({}, prof);
    assert.deepStrictEqual(G2.botAction(withHeal, 1), G2.botAction(without, 1), prof + ': same action');
  }
});

// Replaces 'bot prefers takeable burst' (old "≤ 1 further than closest" rule):
// every profile picks up a useful item it can reach this turn.
test('bot takes a useful item in reach', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    const s = corridorState({ 'n2': { type: 'burst', readyAt: 1 } }, prof);
    playBotTurn(G2, s, G2.makeRng(3));
    assert.ok(s.players[1].burst > 0, prof + ' took the burst');
  }
});

// Real-map staging: only the listed players alive, items cleared.
function staged(G2, spec) {
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.items = {};
  s.players.forEach(p => { p.alive = false; p.hp = G2.MAX_HP; p.weapon = false; p.burst = 0; p.speed = []; p.shield = false; });
  spec.players.forEach(([pid, node, hp]) => { const p = s.players[pid]; p.alive = true; p.node = node; p.hp = hp; });
  s.turn = spec.turn; s.actions = spec.actions; s.freeMoves = 0;
  s.players[spec.turn].profile = spec.profile;
  return s;
}

test('kill shot first', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    // P1 on L1.C4: P2 (hp 1) at distance 3 → 1/2 chance; P3 (hp MAX_HP) at distance 1 → 5/6 chance.
    const s = staged(G2, { turn: 1, actions: 2, profile: prof,
      players: [[1, 'L1.C4', G2.MAX_HP], [2, 'L2.P', 1], [3, 'L1.C5', G2.MAX_HP]] });
    assert.strictEqual(G2.distances(s.map, 'L1.C4')['L2.P'], 3);
    assert.ok(G2.hitChance(s, 1, 3) > G2.hitChance(s, 1, 2), 'full-hp target has the better chance');
    assert.deepStrictEqual(Object.assign({}, G2.botAction(s, 1)), { type: 'shoot', target: 2 }, prof + ' shoots the 1-hp target');
  }
});

// Same start for both: P1 on L1.P, lone enemy P0 on L2.P six steps away, 6 actions.
function rangeDuel(G2, prof) {
  return staged(G2, { turn: 1, actions: 6, profile: prof, players: [[0, 'L2.P', G2.MAX_HP], [1, 'L1.P', G2.MAX_HP]] });
}

test('sniper keeps range', () => {
  const G2 = load();
  const s = rangeDuel(G2, 'sniper');
  const a = G2.botAction(s, 1);
  assert.strictEqual(a.type, 'move');
  G2.move(s, 1, a.to);
  const d = G2.distances(s.map, a.to)['L2.P'];
  assert.strictEqual(d, G2.range(s, 1), 'sniper stops at the edge of its range');
  assert.deepStrictEqual(Object.assign({}, G2.botAction(s, 1)), { type: 'shoot', target: 0 }, 'then shoots');
});

test('rusher closes in', () => {
  const G2 = load();
  const sn = rangeDuel(G2, 'sniper'), ru = rangeDuel(G2, 'rusher');
  const aS = G2.botAction(sn, 1), aR = G2.botAction(ru, 1);
  assert.strictEqual(aR.type, 'move');
  const dS = G2.distances(sn.map, aS.to)['L2.P'], dR = G2.distances(ru.map, aR.to)['L2.P'];
  assert.ok(dR < dS, 'rusher ends strictly closer (' + dR + ') than the sniper (' + dS + ')');
  G2.move(ru, 1, aR.to);
  assert.deepStrictEqual(Object.assign({}, G2.botAction(ru, 1)), { type: 'shoot', target: 0 }, 'then shoots');
});

test('cautious retreats', () => {
  const G2 = load();
  // Cautious P1 at 1 hp on L1.O5, healthy enemy P0 two steps away on L1.C4.
  const s = staged(G2, { turn: 1, actions: 3, profile: 'cautious', players: [[0, 'L1.C4', 4], [1, 'L1.O5', 1]] });
  const before = G2.distances(s.map, 'L1.O5')['L1.C4'];
  const a = G2.botAction(s, 1);
  assert.strictEqual(a.type, 'move', 'moves instead of trading shots');
  const after = G2.distances(s.map, a.to)['L1.C4'];
  assert.ok(after > before, 'ends farther from the threat (' + before + ' → ' + after + ')');
  // Contrast: the rusher in the very same spot (1 hp, same enemy, same actions) stays in the fight.
  const r = staged(G2, { turn: 1, actions: 3, profile: 'rusher', players: [[0, 'L1.C4', 4], [1, 'L1.O5', 1]] });
  const ar = G2.botAction(r, 1);
  assert.ok(ar.type === 'shoot' || (ar.type === 'move' && G2.distances(r.map, ar.to)['L1.C4'] <= before),
    'rusher engages instead of retreating: ' + JSON.stringify(ar));
  // With a heal or shield within reach it takes it on the way out.
  const s2 = staged(G2, { turn: 1, actions: 3, profile: 'cautious', players: [[0, 'L1.C4', 4], [1, 'L1.O5', 1]] });
  s2.items = { 'L1.OP1': { type: 'shield', readyAt: 1 } };
  playBotTurn(G2, s2, G2.makeRng(5));
  assert.ok(s2.players[1].shield, 'takes the shield');
});

// Fuzz: ≥ 2000 states from seeded random games; every profile's action is accepted
// and a full bot turn ends within 40 steps.
test('bot fuzz', () => {
  const G2 = load();
  const PROF = ['sniper', 'rusher', 'cautious', 'hunter', null];
  let states = 0;
  for (let g = 0; states < 2000; g++) {
    const rng = G2.makeRng(7000 + g);
    const s = G2.newGame('ACTG', rng, [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })));
    for (let turn = 0; turn < 120 && s.over === null; turn++) {
      G2.rollActions(s, rng);
      // random partial turn so states include spent actions, free moves, pickups
      for (let k = 0; k < 6 && s.over === null; k++) {
        if (rng() < 0.35) break;
        const pid = s.turn, foes = [0, 1, 2, 3].filter(t => G2.canShoot(s, pid, t));
        if (foes.length && rng() < 0.5) { G2.shoot(s, pid, foes[Math.floor(rng() * foes.length)], rng); continue; }
        const r = Object.keys(G2.reachable(s, pid));
        if (!r.length) break;
        G2.move(s, pid, r[Math.floor(rng() * r.length)]);
      }
      if (s.over !== null) break;
      // snapshot: bot plays the rest of this turn on a copy, every profile in rotation
      const copy = JSON.parse(JSON.stringify(Object.assign({}, s, { map: null })));
      copy.map = s.map;
      copy.players[copy.turn].profile = PROF[states % PROF.length];
      const pid = copy.turn, trng = G2.makeRng(states);
      let ended = false;
      for (let step = 0; step < 40; step++) {
        const a = G2.botAction(copy, pid);
        if (a.type === 'end') { ended = true; break; }
        if (a.type === 'move') {
          assert.ok(G2.reachable(copy, pid)[a.to] !== undefined, 'move rejected: ' + JSON.stringify(a));
          G2.move(copy, pid, a.to);
        } else if (a.type === 'jump') {
          assert.ok(G2.jump(copy, pid, a.to), 'jump rejected: ' + JSON.stringify(a));
        } else if (a.type === 'mine') {
          assert.ok(G2.placeMine(copy, pid), 'mine rejected: ' + JSON.stringify(a));
        } else if (a.type === 'strike') {
          assert.ok(G2.swordStrike(copy, pid, a.target), 'strike rejected: ' + JSON.stringify(a));
        } else {
          assert.strictEqual(a.type, 'shoot', 'unknown action ' + JSON.stringify(a));
          assert.ok(G2.canShoot(copy, pid, a.target), 'shoot rejected: ' + JSON.stringify(a));
          G2.shoot(copy, pid, a.target, trng);
        }
        if (copy.over !== null) { ended = true; break; }
      }
      assert.ok(ended, 'bot turn ended within 40 steps (state ' + states + ')');
      states++;
      // advance the real game with a random-ish finish of the turn
      G2.endTurn(s);
    }
  }
  assert.ok(states >= 2000);
});

// Replaces 'bot uses free move when actions=0' (old: always step toward the nearest enemy).
// The invariant kept: with actions = 0 the bot still spends free moves when a better node exists
// (here: a weapon one step away), and ends when it already stands on the best node.
test('bot uses free move when useful', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    const s = corridorState({ 'n1': { type: 'weapon', readyAt: 1 } }, prof);
    s.actions = 0; s.freeMoves = 1;
    const a = G2.botAction(s, 1);
    assert.deepStrictEqual(Object.assign({}, a), { type: 'move', to: 'n1' }, prof + ' grabs the weapon with its free move');
    G2.move(s, 1, 'n1');
    assert.ok(s.players[1].weapon, 'weapon taken');
    assert.strictEqual(G2.botAction(s, 1).type, 'end', 'no budget left → end');
  }
});

// --- v3 engine tests ---

test('burst cap', () => {
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  s.turn = 0;
  s.round = 1;
  s.players[0].node = 'L0.P';
  s.items = {};
  s.items['L0.OP1'] = { type: 'burst', readyAt: 1 };

  // burst=8 → picks up 3 capped at 9
  s.players[0].burst = 8;
  s.actions = 1;
  G2.move(s, 0, 'L0.OP1');
  assert.strictEqual(s.players[0].burst, 9, 'burst 8+3 capped at 9');

  // burst=9 → cannot take
  s.players[0].node = 'L0.P';
  s.items['L0.OP1'] = { type: 'burst', readyAt: 1 };
  s.actions = 1;
  s.players[0].burst = 9;
  G2.move(s, 0, 'L0.OP1');
  assert.strictEqual(s.players[0].burst, 9, 'burst stays 9 when already at cap');
  assert.strictEqual(G2.itemAt(s, 'L0.OP1'), 'burst', 'burst item stays when player at cap');
});

test('shield pickup', () => {
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  s.turn = 0;
  s.round = 1;
  s.players[0].node = 'L0.P';
  s.players[0].shield = false;
  s.items = {};
  s.items['L0.OP1'] = { type: 'shield', readyAt: 1 };
  s.actions = 1;
  G2.move(s, 0, 'L0.OP1');
  assert.strictEqual(s.players[0].shield, true, 'shield set after pickup');
  assert.strictEqual(G2.itemAt(s, 'L0.OP1'), null, 'shield item not available after pickup');

  // shield not taken when already has one
  s.players[0].node = 'L0.P';
  s.items['L0.OP1'] = { type: 'shield', readyAt: 1 };
  s.actions = 1;
  s.players[0].shield = true;
  G2.move(s, 0, 'L0.OP1');
  assert.strictEqual(s.players[0].shield, true, 'shield unchanged when already has one');
  assert.strictEqual(G2.itemAt(s, 'L0.OP1'), 'shield', 'shield item stays when player has shield');
});

test('shield absorbs burst', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  // Shooter on G base (+1 dmg), burst=3
  s.players[0].node = 'L3.B'; // base 'G'
  s.players[0].burst = 3;
  s.players[0].weapon = false;
  s.players[1].node = 'L3.C1'; // dist 1 from L3.B
  s.players[1].hp = G2.MAX_HP;
  s.players[1].alive = true;
  s.players[1].shield = true;
  s.turn = 0;
  s.actions = 2;
  const result = G2.shoot(s, 0, 1, () => 0.99); // roll 6, always hits
  assert.ok(result !== null, 'shot fired');
  assert.strictEqual(result.hit, true, 'hit');
  assert.strictEqual(result.damage, 0, 'shield absorbs: damage = 0');
  assert.strictEqual(result.shielded, true, 'shielded flag true');
  assert.strictEqual(s.players[1].hp, G2.MAX_HP, 'target hp unchanged');
  assert.strictEqual(s.players[1].shield, false, 'target shield consumed');
  assert.strictEqual(s.players[0].burst, 2, 'shooter burst charge still spent');
  assert.ok(s.log[s.log.length - 1].includes('SHIELD'), 'SHIELD in log');
});

test('shield min 1', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].shield = true;
  s.turn = 0;
  // rng returns 0 → 2d4 = 1+1 = 2 (the minimum); shield: max(1, 2-1) = 1
  G2.rollActions(s, () => 0);
  assert.strictEqual(s.actions, 1, 'shield with the minimum roll gives 1 action (not 0)');
  assert.strictEqual(s.lastRoll, 2, 'lastRoll set to 2');
});

test('speed stacks', () => {
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  s.turn = 0;
  s.round = 1;
  // Place all players on distinct far-away nodes to avoid occupancy conflicts
  s.players[0].node = 'L0.P';
  s.players[1].node = 'R0.P';
  s.players[2].node = 'L2.P';
  s.players[3].node = 'R2.P';
  s.players[0].speed = [];
  s.players[0].shield = false;
  s.items = {};
  s.items['L0.OP1'] = { type: 'speed', readyAt: 1 };
  s.items['L0.OP2'] = { type: 'speed', readyAt: 1 };
  s.actions = 4;
  s.freeMoves = 0;

  // Pick up first speed (cost 1 action): speed=[5], freeMoves=1
  G2.move(s, 0, 'L0.OP1');
  assert.deepStrictEqual(Array.from(s.players[0].speed), [5], 'first stack pushed');
  assert.strictEqual(s.freeMoves, 1, 'freeMoves=1 after first speed pickup');

  // Go back to P (using freemove), then pick up second speed
  G2.move(s, 0, 'L0.P'); // cost 1, uses freemove
  assert.strictEqual(s.freeMoves, 0, 'freeMoves consumed going back to P');
  assert.strictEqual(s.actions, 3, 'actions unchanged (freemove used)');

  G2.move(s, 0, 'L0.OP2'); // cost 1 (action), pickup: speed=[5,5], freeMoves=1
  assert.deepStrictEqual(Array.from(s.players[0].speed), [5, 5], 'two stacks after second pickup');
  assert.strictEqual(s.freeMoves, 1, 'freeMoves=1 after second pickup (prior freemove was spent)');

  // Now simulate two stacks at different levels to test independent expiry
  // (as if one was picked up a few turns earlier)
  s.players[0].speed = [5, 3];
  G2.rollActions(s, () => 0.5); // roll=4; decrement: [4, 2], freeMoves=2
  assert.deepStrictEqual(Array.from(s.players[0].speed), [4, 2], 'both stacks decremented');
  assert.strictEqual(s.freeMoves, 2, 'freeMoves=2 from two active stacks');

  G2.rollActions(s, () => 0.5); // [3, 1], freeMoves=2
  assert.strictEqual(s.freeMoves, 2, 'freeMoves=2 on second rollActions');
  G2.rollActions(s, () => 0.5); // [2, 0] → drop zero → [2], freeMoves=1
  assert.deepStrictEqual(Array.from(s.players[0].speed), [2], 'smaller stack expired first');
  assert.strictEqual(s.freeMoves, 1, 'freeMoves=1 after one stack expires');

  G2.rollActions(s, () => 0.5); // [1]
  G2.rollActions(s, () => 0.5); // [0] → []
  assert.deepStrictEqual(Array.from(s.players[0].speed), [], 'all stacks expired');
  assert.strictEqual(s.freeMoves, 0, 'freeMoves=0 when all stacks expired');
});

test('speed lasts 5 turns', () => {
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  s.turn = 0;
  s.round = 1;
  s.players[0].node = 'L0.P';
  s.players[0].speed = [];
  s.players[0].shield = false;
  s.items = {};
  s.items['L0.OP1'] = { type: 'speed', readyAt: 1 };
  s.actions = 1;
  s.freeMoves = 0;

  // Turn 1: pickup speed; speed=[5], freeMoves=1 immediately
  G2.move(s, 0, 'L0.OP1');
  assert.deepStrictEqual(Array.from(s.players[0].speed), [5], 'stack [5] created on pickup');
  assert.strictEqual(s.freeMoves, 1, 'freeMoves=1 on pickup turn (turn 1)');

  // Turn 2 start: rollActions decrements → [4], freeMoves=1
  G2.rollActions(s, () => 0.5);
  assert.deepStrictEqual(Array.from(s.players[0].speed), [4], 'stack [4] on turn 2');
  assert.strictEqual(s.freeMoves, 1, 'freeMoves=1 on turn 2');

  // Turn 3: → [3]
  G2.rollActions(s, () => 0.5);
  assert.strictEqual(s.freeMoves, 1, 'freeMoves=1 on turn 3');

  // Turn 4: → [2]
  G2.rollActions(s, () => 0.5);
  assert.strictEqual(s.freeMoves, 1, 'freeMoves=1 on turn 4');

  // Turn 5: → [1], still active
  G2.rollActions(s, () => 0.5);
  assert.deepStrictEqual(Array.from(s.players[0].speed), [1], 'stack [1] on turn 5');
  assert.strictEqual(s.freeMoves, 1, 'freeMoves=1 on turn 5 (last active)');

  // Turn 6: [1]→[0] → drop → [], freeMoves=0 (expired)
  G2.rollActions(s, () => 0.5);
  assert.deepStrictEqual(Array.from(s.players[0].speed), [], 'stack expired on turn 6');
  assert.strictEqual(s.freeMoves, 0, 'freeMoves=0 on turn 6 (stack expired)');
});

// --- Task 1 multiplayer: seats and end condition ---

test('seats', () => {
  const G2 = load();
  const seats = [
    { name: 'Alice', human: true },
    { name: 'Bob',   human: true },
    { name: 'Bot1',  human: false },
    { name: 'Bot2',  human: false }
  ];
  const s = G2.newGame('ACTG', G2.makeRng(1), seats);
  assert.strictEqual(s.multi, true, 'multi true with seats');
  for (let i = 0; i < 4; i++) {
    assert.strictEqual(s.players[i].name,  seats[i].name,    'name set [' + i + ']');
    assert.strictEqual(s.players[i].human, seats[i].human,   'human set [' + i + ']');
    assert.strictEqual(s.players[i].isBot, !seats[i].human,  'isBot = !human [' + i + ']');
  }
});

test('no seats unchanged', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  assert.strictEqual(s.multi, false, 'multi false without seats');
  const p = s.players;
  assert.strictEqual(p[0].name,  'Player', 'P0 name');
  assert.strictEqual(p[0].isBot, false,    'P0 isBot');
  assert.strictEqual(p[0].human, true,     'P0 human');
  for (let i = 1; i < 4; i++) {
    assert.strictEqual(p[i].name,  'Bot ' + i, 'Bot ' + i + ' name');
    assert.strictEqual(p[i].isBot, true,        'Bot ' + i + ' isBot');
    assert.strictEqual(p[i].human, false,       'Bot ' + i + ' human');
  }
});

test('last standing wins', () => {
  const G2 = load();
  const seats = [
    { name: 'Alice', human: true  },
    { name: 'Bot1',  human: false },
    { name: 'Bot2',  human: false },
    { name: 'Bot3',  human: false }
  ];
  const s = G2.newGame('ACTG', G2.makeRng(1), seats);
  s.players[1].alive = false;
  s.players[2].alive = false;
  s.players[3].node = 'L0.C2';  // dist 1 from L0.C1
  s.players[3].hp = 1;
  s.players[3].alive = true;
  s.players[3].shield = false;
  s.players[0].node = 'L0.C1';
  s.turn = 0;
  s.actions = 2;
  G2.shoot(s, 0, 3, () => 0.99);  // roll 6, always hits; P3 hp 1→0 → dead
  assert.strictEqual(s.players[3].alive, false, 'P3 killed');
  assert.strictEqual(s.over,   'end', 'over is end');
  assert.strictEqual(s.winner, 0,     'winner is P0 (last standing human)');
});

test('bots only ends', () => {
  const G2 = load();
  const seats = [
    { name: 'Alice', human: true  },
    { name: 'Bob',   human: true  },
    { name: 'Bot2',  human: false },
    { name: 'Bot3',  human: false }
  ];
  const s = G2.newGame('ACTG', G2.makeRng(1), seats);
  s.players[0].alive = false;  // human dead
  s.players[1].alive = false;  // human dead
  s.players[2].node = 'L0.C1';
  s.players[3].node = 'L0.C2';  // dist 1
  s.players[3].hp = G2.MAX_HP;    // won't die from one hit
  s.players[3].shield = false;
  s.turn = 2;
  s.actions = 2;
  G2.shoot(s, 2, 3, () => 0.99);  // roll 6, hits; both bots still alive
  assert.strictEqual(s.over,   'end', 'over is end when no humans alive');
  assert.strictEqual(s.winner, null,  'winner null when only bots remain (>1)');
});

test('single-player unchanged', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));  // no seats → single-player
  s.players[0].node = 'L0.C1';
  s.players[0].hp = 1;
  s.players[0].alive = true;
  s.players[1].node = 'L0.C2';
  s.players[1].alive = true;
  s.turn = 1;
  s.actions = 2;
  G2.shoot(s, 1, 0, () => 0.99);  // kill P0
  assert.strictEqual(s.over, 'lose', 'over is lose (single-player logic)');
  assert.strictEqual(s.winner, undefined, 'no winner field in single-player');
});

test('bot for pid 0', () => {
  const G2 = load();
  const seats = [
    { name: 'Bot0',  human: false },
    { name: 'Alice', human: true  },
    { name: 'Bot2',  human: false },
    { name: 'Bot3',  human: false }
  ];
  const s = G2.newGame('ACTG', G2.makeRng(1), seats);
  s.turn = 0;
  s.actions = 0;
  s.freeMoves = 0;
  const a = G2.botAction(s, 0);
  assert.ok(['move', 'shoot', 'end'].includes(a.type), 'botAction(0) returns legal action type');
});

// --- Task 2: profiles tests ---

test('profiles assigned', () => {
  const G2 = load();
  const PROFILES = ['sniper', 'rusher', 'cautious', 'hunter'];

  // Single-player: P0 null, P1-3 each have a distinct profile from PROFILES
  const s = G2.newGame('ACTG', G2.makeRng(1));
  assert.strictEqual(s.players[0].profile, null, 'human P0 has null profile');
  for (let i = 1; i <= 3; i++) {
    assert.ok(PROFILES.includes(s.players[i].profile), 'bot P' + i + ' has valid profile');
  }
  const botProfiles = [s.players[1].profile, s.players[2].profile, s.players[3].profile];
  assert.strictEqual(new Set(botProfiles).size, 3, 'bot profiles are distinct');

  // With seats: human seats get null, bot seats get distinct profiles
  const seats = [
    { name: 'Alice', human: true  },
    { name: 'Bot1',  human: false },
    { name: 'Bob',   human: true  },
    { name: 'Bot3',  human: false },
  ];
  const s2 = G2.newGame('ACTG', G2.makeRng(5), seats);
  assert.strictEqual(s2.players[0].profile, null, 'human seat 0 has null profile');
  assert.strictEqual(s2.players[2].profile, null, 'human seat 2 has null profile');
  assert.ok(PROFILES.includes(s2.players[1].profile), 'bot seat 1 has valid profile');
  assert.ok(PROFILES.includes(s2.players[3].profile), 'bot seat 3 has valid profile');
  assert.notStrictEqual(s2.players[1].profile, s2.players[3].profile, 'bot profiles distinct');
});

test('profiles seeded', () => {
  const G2 = load();
  const a = G2.newGame('ACTG', G2.makeRng(99));
  const b = G2.newGame('ACTG', G2.makeRng(99));
  assert.deepStrictEqual(
    a.players.map(p => p.profile),
    b.players.map(p => p.profile),
    'same seed → same profiles'
  );
});

// Same {placeholder} set and the same number of '|' segments per key in hu and en
// (tutorial rows are split by '|' and read pairwise). Recurses into arrays/objects; skips non-strings.
function assertI18nParity(hu, en, where) {
  const ph = v => [...new Set((v.match(/\{(\w+)\}/g) || []))].sort();
  const pipes = v => v.split('|').length;
  (function walk(a, b, k) {
    if (typeof a === 'string' && typeof b === 'string') {
      assert.deepStrictEqual(ph(a), ph(b), `${where} ${k}: placeholder sets differ`);
      assert.equal(pipes(a), pipes(b), `${where} ${k}: '|' segment counts differ`);
    } else if (a && b && typeof a === 'object' && typeof b === 'object') {
      assert.deepStrictEqual(Object.keys(a).sort(), Object.keys(b).sort(), `${where} ${k}: shape differs`);
      Object.keys(a).forEach(x => walk(a[x], b[x], k + '.' + x));
    }
  })(hu, en, '');
}

test('i18n keys match (single)', () => {
  const fs = require('fs');
  const src = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const start = src.indexOf('/*I18N-START*/');
  const end = src.indexOf('/*I18N-END*/');
  assert.ok(start !== -1 && end !== -1, 'I18N markers found');
  // Extract the var declaration between the markers
  const block = src.slice(start + '/*I18N-START*/'.length, end).trim();
  // Evaluate the I18N block in a sandboxed context
  let I18N;
  // eslint-disable-next-line no-new-func
  const fn = new Function(block + '\nreturn I18N;');
  I18N = fn();
  assert.ok(I18N && I18N.hu && I18N.en, 'I18N has hu and en');
  const huKeys = Object.keys(I18N.hu).sort();
  const enKeys = Object.keys(I18N.en).sort();
  assert.deepStrictEqual(huKeys, enKeys, 'hu and en have identical key sets');
  // No empty strings
  huKeys.forEach(k => {
    assert.ok(I18N.hu[k] !== '', `hu.${k} is not empty`);
    assert.ok(I18N.en[k] !== '', `en.${k} is not empty`);
  });
  assertI18nParity(I18N.hu, I18N.en, 'single');
});

test('single: teams 2v2 texts and controls in index.html', () => {
  const fs = require('fs');
  const src = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const block = src.slice(src.indexOf('/*I18N-START*/') + '/*I18N-START*/'.length, src.indexOf('/*I18N-END*/')).trim();
  const I18N = new Function(block + '\nreturn I18N;')();
  ['btn_new_teams', 'btn_new_teams_short', 'btn_new_teams_title', 'team_yours', 'team_opponents', 'teams_you_out',
    'tip_mine_ally', 'tip_mine_own_hidden_team', 'log_mine_set_hidden_team', 'log_mine_gone_hidden_team',
    'log_gameover_team_win', 'log_gameover_team_lose', 'ov_team_win_title', 'ov_team_win_text', 'ov_team_lose_title',
    'ov_team_lose_text', 'tut10_title', 'tut10_text', 'tut10_lbl'].forEach(k => {
    assert.ok(I18N.hu[k] && I18N.en[k], 'index.html I18N has ' + k);
  });
  assert.strictEqual(I18N.en.btn_new_teams_short, '2v2');
  assert.ok(/id="btn-teams"/.test(src) && /id="ov-teams"/.test(src), 'start buttons present');
  assert.ok(/newGameUI\('teams'\)/.test(src), 'teams start wired');
});

test('single: infection texts and controls in index.html', () => {
  const fs = require('fs');
  const src = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const block = src.slice(src.indexOf('/*I18N-START*/') + '/*I18N-START*/'.length, src.indexOf('/*I18N-END*/')).trim();
  const I18N = new Function(block + '\nreturn I18N;')();
  ['btn_new_infection', 'btn_new_infection_short', 'btn_new_infection_title', 'inf_role_human', 'inf_role_infected',
    'inf_status', 'inf_chip', 'inf_team_humans', 'inf_team_infected', 'inf_down', 'inf_down_you',
    'tip_infected', 'btn_bite', 'btn_bite_title', 'tip_bite', 'tip_bite_cap', 'tip_inf_walk', 'shot_bite', 'shot_bite_shielded',
    'log_bite', 'log_bite_shielded', 'log_bite_epic_shielded', 'log_infect', 'log_infect_you', 'log_inf_down', 'log_inf_down_you',
    'log_inf_rise', 'log_inf_rise_you', 'inf_end_humans', 'inf_end_infected', 'inf_end_you_won', 'inf_end_you_lost', 'inf_res_row',
    'inf_res_human', 'inf_res_infected_at', 'inf_res_first', 'status_your_turn_inf', 'log_roll_steps', 'lbl_steps', 'kills_inf_title',
    'tut11_title', 'tut11_text', 'tut11_lbl'].forEach(k => {
    assert.ok(I18N.hu[k] && I18N.en[k], 'index.html I18N has ' + k);
  });
  // the round count is read from rules.js (INFECT_ROUNDS), never written into a text
  Object.keys(I18N.en).filter(k => /inf|tut11/.test(k)).forEach(k => {
    assert.ok(!/\b1[57]\b/.test(I18N.en[k] + I18N.hu[k]), k + ' has no hard-coded round count');
  });
  assert.ok(/id="btn-infection"/.test(src) && /id="ov-infection"/.test(src) && /id="btn-bite"/.test(src), 'infection controls present');
  assert.ok(/newGameUI\('infection'\)/.test(src), 'infection start wired');
  assert.ok(/infectWon\(/.test(src), 'end screen reads won[] from rules.infectWon');
});

test('single: relay texts and controls in index.html', () => {
  const fs = require('fs');
  const src = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const block = src.slice(src.indexOf('/*I18N-START*/') + '/*I18N-START*/'.length, src.indexOf('/*I18N-END*/')).trim();
  const I18N = new Function(block + '\nreturn I18N;')();
  ['btn_new_relay', 'btn_new_relay_short', 'btn_new_relay_title', 'relay_primer_at', 'relay_primer_dropped', 'relay_primer_pending',
    'relay_carrier', 'relay_next', 'relay_round', 'relay_hold', 'relay_hold_title', 'relay_scores_title', 'relay_hint_pick',
    'relay_hint_carry', 'relay_hint_stop', 'relay_end_win', 'relay_res_row', 'relay_ko_you', 'relay_ko_waiting',
    'relay_down', 'relay_pending_tip', 'tip_relay_token', 'tip_relay_home', 'tip_relay_target', 'tip_relay_next', 'tip_relay_carrier',
    'log_relay_ko', 'log_relay_ko_you', 'log_relay_pick', 'log_relay_pick_you', 'log_relay_drop', 'log_relay_drop_you',
    'log_relay_drop_jump', 'log_relay_drop_jump_you', 'log_relay_deliver', 'log_relay_deliver_you', 'log_relay_spot',
    'log_relay_reset', 'log_relay_respawn', 'log_relay_respawn_you', 'relay_end_you_win', 'relay_end_other_win',
    'log_relay_over_you', 'log_relay_over_other'].forEach(k => {
    assert.ok(I18N.hu[k] && I18N.en[k], 'index.html I18N has ' + k);
  });
  // no round cap (Máté 2026-12-12): the draw / round-cap end texts are gone
  ['relay_end_cap', 'relay_end_draw'].forEach(k => assert.ok(!(k in I18N.hu) && !(k in I18N.en), k + ' removed'));
  // the win / hold numbers are read from rules.js (RELAY_WIN / RELAY_HOLD), never written into a text
  Object.keys(I18N.en).filter(k => /relay/.test(k)).forEach(k => {
    assert.ok(!/\b(2|5|24)\b/.test(I18N.en[k] + I18N.hu[k]), k + ' has no hard-coded relay constant');
  });
  assert.ok(/id="btn-relay"/.test(src) && /id="ov-relay"/.test(src) && /id="relay-hud"/.test(src) && /id="layer-relay"/.test(src),
    'relay controls present');
  assert.ok(/newGameUI\('relay'\)/.test(src), 'relay start wired');
  assert.ok(/mode === 'relay'/.test(src) && /relaySpots\(/.test(src), 'relay mode accepted and spots read from rules.js');
  assert.ok(!/RELAY_ROUNDS/.test(src) && !/relay_end_draw|relay_end_cap/.test(src), 'no relay round cap / draw left');
});

test('single: Polymerase boss texts and controls in index.html', () => {
  const fs = require('fs');
  const src = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const block = src.slice(src.indexOf('/*I18N-START*/') + '/*I18N-START*/'.length, src.indexOf('/*I18N-END*/')).trim();
  const I18N = new Function(block + '\nreturn I18N;')();
  const web = require('./web/src/i18n.json');
  ['btn_new_boss', 'btn_new_boss_short', 'btn_new_boss_title'].forEach(k => {
    assert.ok(I18N.hu[k] && I18N.en[k], 'index.html I18N has ' + k);
  });
  assert.equal(I18N.hu.btn_new_boss_short, 'Polimeráz');
  assert.equal(I18N.en.btn_new_boss_short, 'Polymerase');
  // both UIs say the same: these texts are mirrored verbatim from web/src/i18n.json
  ['boss_name', 'boss_bar_aria', 'boss_enters', 'boss_enter_mark', 'boss_route', 'boss_goal', 'boss_stalled', 'boss_stalled_next',
    'boss_round', 'boss_adds', 'boss_my_dmg', 'tip_boss_segs', 'tip_boss_moves', 'tip_boss_route', 'tip_boss_goal', 'tip_boss_entry',
    'log_boss_enter', 'log_boss_shed', 'log_boss_move', 'log_boss_skip', 'log_boss_stall', 'log_boss_mine', 'log_boss_mine_you',
    'log_boss_attack', 'log_boss_attack_you', 'log_boss_die', 'log_boss_die_you', 'log_boss_die_mine', 'log_boss_die_mine_you',
    'boss_end_killed', 'boss_end_arrived', 'boss_end_wiped', 'boss_res_hp', 'boss_res_row', 'tut_boss_title', 'tut_boss_body',
    'tut_boss_lbl', 'dead_spectating'].forEach(k => {
    ['hu', 'en'].forEach(l => assert.equal(I18N[l][k], web[l][k], 'index.html ' + l + '.' + k + ' matches web/src/i18n.json'));
  });
  assert.ok(/id="btn-boss"/.test(src) && /id="ov-boss"/.test(src) && /id="boss-bar"/.test(src) && /id="layer-route"/.test(src),
    'boss controls present');
  assert.ok(/newGameUI\('boss'\)/.test(src), 'boss start wired');
  // newGameUI keeps 'boss' (MODE_KEY restores it) and hands it to the engine, which gives a co-op state with state.boss
  const m = /function newGameUI\(mode\) \{\n\s*mode = ([^;]+);/.exec(src);
  assert.ok(m && /'boss'/.test(m[1]), 'newGameUI coerces boss through');
  const coerce = new Function('mode', 'return ' + m[1] + ';');
  assert.equal(coerce('boss'), 'boss');
  assert.equal(coerce('nonsense'), 'versus');
  const s = G.newGame('ACTG', G.makeRng(7), null, { mode: coerce('boss') });
  assert.equal(s.mode, 'coop');
  assert.ok(s.boss && Array.isArray(s.boss.route) && s.boss.route.length === 25, 'first state has state.boss');
  assert.ok(/BOSS_SEG/.test(src) && /BOSS_ENTRY_ROUND/.test(src), 'boss numbers read from rules.js');
});

test('i18n keys match (web)', () => {
  const dict = require('./web/src/i18n.json');
  const { hu, en } = dict;
  assert.ok(hu && en, 'i18n.json has hu and en');
  const huKeys = Object.keys(hu).sort();
  const enKeys = Object.keys(en).sort();
  assert.deepStrictEqual(huKeys, enKeys, 'hu and en have identical key sets');
  huKeys.forEach(k => {
    assert.ok(hu[k] !== '', `hu.${k} is not empty`);
    assert.ok(en[k] !== '', `en.${k} is not empty`);
  });
  assertI18nParity(hu, en, 'web');
});

// --- weapon limit: 4 weapons, one per non-start phosphate, never respawned ---

test('weapons: one on each non-start phosphate', () => {
  const G2 = load();
  for (let seed = 1; seed <= 50; seed++) {
    const s = G2.newGame('ACTG', G2.makeRng(seed));
    const starts = Array.from(s.map.starts);
    const weaponIds = Object.keys(s.items).filter(id => s.items[id].type === 'weapon');
    assert.strictEqual(weaponIds.length, 4, 'seed ' + seed + ': 4 weapons');
    const phos = weaponIds.map(id => id.replace(/OP[12]$/, 'P')).sort();
    const expected = Array.from(s.map.pIds).filter(p => !starts.includes(p)).sort();
    assert.deepStrictEqual(phos, expected, 'seed ' + seed + ': one weapon per non-start phosphate');
  }
});

test('respawn never brings a weapon back', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(7));
  const seen = new Set();
  for (let k = 0; k < 200; k++) {
    s.turn = 0; s.round = 1; s.actions = 1; s.freeMoves = 0;
    s.players[0].node = 'L0.P';
    s.players[0].weapon = false; s.players[0].hp = 1; s.players[0].burst = 0; s.players[0].shield = false; s.players[0].mines = 0;
    s.items['L0.OP1'] = { type: k === 0 ? 'weapon' : s.items['L0.OP1'].type, readyAt: 1 };
    assert.strictEqual(G2.move(s, 0, 'L0.OP1'), true);
    const t = s.items['L0.OP1'].type;
    assert.ok(['heal', 'burst', 'speed', 'shield', 'mine'].includes(t), 'respawned as ' + t);
    seen.add(t);
  }
  assert.strictEqual(seen.size, 5, 'all five non-weapon types appear on respawn');
});

test('respawn type is deterministic per game seed', () => {
  const G2 = load();
  const run = () => {
    const s = G2.newGame('ACTG', G2.makeRng(3));
    const out = [];
    for (let k = 0; k < 10; k++) {
      s.turn = 0; s.round = 1; s.actions = 1; s.players[0].node = 'L0.P'; s.players[0].hp = 1;
      s.items['L0.OP1'] = { type: 'heal', readyAt: 1 };
      G2.move(s, 0, 'L0.OP1');
      out.push(s.items['L0.OP1'].type);
    }
    return out.join(',');
  };
  assert.strictEqual(run(), run());
});

// --- caps: at most 4 heal and 4 shield on the board at once (ready or counting down) ---
test('respawn keeps heal and shield at 4 or fewer', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(11));
  const ids = Object.keys(s.items);
  const count = type => ids.filter(id => s.items[id].type === type).length;
  let sawFourHeal = false, sawFourShield = false;
  for (let k = 0; k < 2000; k++) {
    const id = ids[k % ids.length];
    const pf = id.replace(/OP[12]$/, '');
    s.turn = 0; s.round = 1; s.actions = 1; s.freeMoves = 0;
    Object.assign(s.players[0], { node: pf + 'P', hp: 1, weapon: false, burst: 0, shield: false, speed: [] });
    s.items[id].readyAt = 1;
    assert.strictEqual(G2.move(s, 0, id), true);
    assert.ok(count('heal') <= 4, 'heal ' + count('heal'));
    assert.ok(count('shield') <= 4, 'shield ' + count('shield'));
    if (count('heal') === 4) sawFourHeal = true;
    if (count('shield') === 4) sawFourShield = true;
  }
  assert.ok(sawFourHeal && sawFourShield, 'caps are reached, not just never approached');
});

// --- epic items (silver / gold) ---

// endTurn until (round, turn) is reached; returns [{ round, turn, fx }] for every turn change.
function advanceTo(G2, s, round, turn) {
  const out = [];
  for (let k = 0; k < 1000 && !(s.round === round && s.turn === turn); k++) {
    G2.endTurn(s);
    out.push({ round: s.round, turn: s.turn, fx: Array.from(G2.drainFx(s)) });
  }
  assert.ok(s.round === round && s.turn === turn, 'reached round ' + round + ' turn ' + turn);
  return out;
}

function epicEntry(node, cat, tier, extra) {
  return Object.assign({ node: node, cat: cat, tier: tier, landRound: 15, landSeat: 0, landed: true }, extra || {});
}

test('epic: newGame fields', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  assert.strictEqual(s.epics.length, 0);
  assert.strictEqual(s.fx.length, 0);
  assert.strictEqual(s.shots, 0);
  assert.strictEqual(typeof s.epicSeed, 'number');
  assert.ok(s.players.every(p => p.epic === null), 'no epic held');
});

test('epic: warn in round 4, land in round 8, next warn in round 12', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const G2 = load();
    const s = G2.newGame('ACTG', G2.makeRng(seed));
    const log = advanceTo(G2, s, 17, 0);
    const warns = [], lands = [];
    for (const step of log) for (const f of step.fx) {
      if (f.type === 'epicWarn') warns.push({ step, f });
      if (f.type === 'epicLand') lands.push({ step, f });
    }
    assert.strictEqual(warns.length, 2, 'two warnings by round 17');
    assert.deepStrictEqual([warns[0].step.round, warns[0].step.turn, warns[0].f.landRound], [4, 0, 8]);
    assert.deepStrictEqual([warns[1].step.round, warns[1].step.turn, warns[1].f.landRound], [12, 0, 16]);
    assert.strictEqual(lands.length, 2, 'two landings by round 17');
    // first turn of the landing round whose seat >= landSeat (all seats alive here)
    const seat0 = Array.from(log).find(x => x.fx.some(f => f.type === 'epicLand'));
    assert.strictEqual(seat0.round, 8);
    assert.strictEqual(lands[1].step.round, 16);
    for (const w of warns) {
      assert.ok(['silver', 'gold'].includes(w.f.tier));
      assert.ok(Array.from(G2.EPIC_CATS).includes(w.f.cat));
    }
  }
});

test('epic: lands at the start of the first turn with seat >= landSeat', () => {
  const G2 = load();
  for (let seat = 0; seat < 4; seat++) {
    const s = G2.newGame('ACTG', G2.makeRng(1));
    s.round = 14; s.turn = 3;
    s.epics = [epicEntry('L0.C1', 'weapon', 'gold', { landSeat: seat, landed: false })];
    const log = advanceTo(G2, s, 16, 0);
    const at = log.find(x => x.fx.some(f => f.type === 'epicLand'));
    assert.deepStrictEqual([at.round, at.turn], [15, seat], 'landSeat ' + seat);
  }
  // seat 3 is dead: lands at the next round's first turn
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[3].alive = false;
  s.round = 15; s.turn = 1;
  s.epics = [epicEntry('L0.C1', 'weapon', 'gold', { landSeat: 3, landed: false })];
  const log = advanceTo(G2, s, 16, 1);
  const at = log.find(x => x.fx.some(f => f.type === 'epicLand'));
  assert.deepStrictEqual([at.round, at.turn], [16, 0]);
});

test('epic: node is never an item slot nor another epic\'s node', () => {
  const G2 = load();
  for (const seed of [1, 2, 3]) {
    const s = G2.newGame('ACTG', G2.makeRng(seed));
    const slots = new Set(Array.from(s.map.itemIds));
    for (let k = 0; k < 60; k++) G2.scheduleEpic(s);
    const nodes = Array.from(s.epics).map(e => e.node);
    assert.strictEqual(nodes.length, 60);
    assert.strictEqual(new Set(nodes).size, 60, 'all distinct');
    assert.ok(nodes.every(n => !slots.has(n) && s.map.nodes[n]), 'no item slot');
  }
});

test('epic: tier and category distribution', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(9));
  const N = 6000, tiers = { silver: 0, gold: 0 }, cats = { silver: {}, gold: {} };
  for (let k = 0; k < N; k++) {
    s.epics = [];
    G2.scheduleEpic(s);
    const e = s.epics[0];
    tiers[e.tier]++;
    cats[e.tier][e.cat] = (cats[e.tier][e.cat] || 0) + 1;
    assert.ok(e.landSeat >= 0 && e.landSeat <= 3);
  }
  assert.ok(Math.abs(tiers.gold / N - 0.3) < 0.03, 'gold ~30 %: ' + tiers.gold);
  // silver: 8 categories (never a sword); gold: all 9, sword included
  assert.strictEqual(Object.keys(cats.silver).length, 8);
  assert.ok(!cats.silver.sword, 'no silver sword');
  for (const c in cats.silver) assert.ok(Math.abs(cats.silver[c] / tiers.silver - 1 / 8) < 0.03, c + ' ~1/8 of silver');
  assert.strictEqual(Object.keys(cats.gold).length, 9);
  assert.ok(cats.gold.sword > 0);
  for (const c in cats.gold) assert.ok(Math.abs(cats.gold[c] / tiers.gold - 1 / 9) < 0.04, c + ' ~1/9 of gold');
});

test('epic: landing on an occupied node grants it to the occupant', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[1].node = 'L0.C1';
  s.round = 15; s.turn = 0;
  s.epics = [epicEntry('L0.C1', 'weapon', 'gold', { landSeat: 2, landed: false })];
  G2.endTurn(s);   // turn 1: not yet
  assert.strictEqual(s.epics.length, 1);
  assert.strictEqual(s.epics[0].landed, false);
  G2.endTurn(s);   // turn 2: lands on P1
  assert.strictEqual(s.epics.length, 0, 'taken at once');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(s.players[1].epic)), { cat: 'weapon', tier: 'gold', until: 23, ticks: 0, left: null });
  const fx = Array.from(G2.drainFx(s));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(fx)), [{ type: 'epicLand', node: 'L0.C1', cat: 'weapon', tier: 'gold', pid: 1 }]);
});

test('epic: lies on the board until someone moves through', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].node = 'L0.P';
  s.players.slice(1).forEach(p => { p.node = 'R3.P'; });
  s.round = 15; s.turn = 3;
  s.epics = [epicEntry('L0.O5', 'camo', 'silver', { landSeat: 0, landed: false })];
  G2.endTurn(s);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(G2.drainFx(s))), [{ type: 'epicLand', node: 'L0.O5', cat: 'camo', tier: 'silver', pid: null }]);
  assert.strictEqual(G2.epicAt(s, 'L0.O5').cat, 'camo');
  s.round = 24;   // last round before it vanishes: still there, and can be taken
  assert.ok(G2.epicAt(s, 'L0.O5'));
  s.turn = 0; s.actions = 2; s.freeMoves = 0;
  assert.strictEqual(G2.move(s, 0, 'L0.C5'), true);   // L0.P -> L0.O5 -> L0.C5
  assert.strictEqual(s.players[0].epic.cat, 'camo');
  assert.strictEqual(s.players[0].epic.until, 32);
  assert.strictEqual(s.epics.length, 0);
  assert.strictEqual(G2.epicAt(s, 'L0.O5'), null);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(G2.drainFx(s))), [{ type: 'epicPick', pid: 0, node: 'L0.O5', cat: 'camo', tier: 'silver' }]);
});

test('epic: a pending (warned) epic cannot be picked up', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players[0].node = 'L0.P';
  s.epics = [epicEntry('L0.O5', 'camo', 'silver', { landRound: 15, landed: false })];
  s.round = 12; s.turn = 0; s.actions = 2;
  assert.strictEqual(G2.move(s, 0, 'L0.C5'), true);
  assert.strictEqual(s.players[0].epic, null);
  assert.strictEqual(s.epics.length, 1);
});

test('epic: expires 8 rounds after pickup', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.round = 15;
  G2.giveEpic(s, 2, { cat: 'weapon', tier: 'silver' });
  assert.strictEqual(s.players[2].epic.until, 23);
  s.players[2].node = 'L0.C1';
  s.round = 22;
  assert.ok(G2.epicOf(s, 2), 'active in round 22');
  assert.strictEqual(G2.range(s, 2), 4);
  s.round = 23;
  assert.strictEqual(G2.epicOf(s, 2), null, 'inactive from round 23 even before the sweep');
  assert.strictEqual(G2.range(s, 2), 3);
  s.round = 22; s.turn = 3;
  G2.drainFx(s);
  G2.endTurn(s);   // wraps into round 23
  assert.strictEqual(s.round, 23);
  assert.strictEqual(s.players[2].epic, null, 'removed');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(G2.drainFx(s))), [{ type: 'epicExpire', pid: 2, cat: 'weapon', tier: 'silver' }]);
});

test('epic: a new pickup replaces the held one', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.round = 15;
  G2.giveEpic(s, 0, { cat: 'weapon', tier: 'silver' });
  s.round = 18;
  s.players[0].node = 'L0.P';
  s.epics = [epicEntry('L0.O5', 'camo', 'gold')];
  s.turn = 0; s.actions = 1;
  assert.strictEqual(G2.move(s, 0, 'L0.O5'), true);
  assert.deepStrictEqual([s.players[0].epic.cat, s.players[0].epic.tier, s.players[0].epic.until], ['camo', 'gold', 26]);
});

// shooter P0, target P1 (others far away), round 15, P0's turn
function duel(G2, sNode, tNode) {
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players.forEach(p => { p.weapon = false; p.burst = 0; p.shield = false; p.speed = []; p.hp = G2.MAX_HP; });
  s.players[0].node = sNode; s.players[1].node = tNode;
  s.players[2].node = 'R0.OP3'; s.players[3].node = 'R1.OP1';
  s.round = 15; s.turn = 0; s.actions = 6; s.shots = 0;
  return s;
}
const ROLL6 = () => 0.99, ROLL3 = () => 0.4;

test('epic weapon: +1 / +2 range, up to 7', () => {
  const G2 = load();
  const s = duel(G2, 'L0.C1', 'R3.C4');   // dist 5
  assert.strictEqual(G2.range(s, 0), 3);
  assert.strictEqual(G2.hitChance(s, 0, 1), 0);
  assert.strictEqual(G2.canShoot(s, 0, 1), false);
  G2.giveEpic(s, 0, { cat: 'weapon', tier: 'silver' });
  assert.strictEqual(G2.range(s, 0), 4);
  assert.strictEqual(G2.hitChance(s, 0, 1), 0);
  G2.giveEpic(s, 0, { cat: 'weapon', tier: 'gold' });
  assert.strictEqual(G2.range(s, 0), 5);
  assert.ok(Math.abs(G2.hitChance(s, 0, 1) - 1 / 6) < 1e-9, 'only a 6 hits at 5');
  assert.strictEqual(G2.canShoot(s, 0, 1), true);
  assert.ok(G2.shoot(s, 0, 1, ROLL6).hit);
  // max: T base + weapon + gold = 7
  const s2 = duel(G2, 'L2.B', 'L3.C5');   // dist 7 from L2.B (T)
  s2.players[0].weapon = true;
  G2.giveEpic(s2, 0, { cat: 'weapon', tier: 'gold' });
  assert.strictEqual(G2.range(s2, 0), 7);
  assert.ok(G2.hitChance(s2, 0, 1) > 0);
});

test('epic camo: defence +1 / +2 in hit chance and shoot; a 6 still hits', () => {
  const G2 = load();
  const s = duel(G2, 'L0.C1', 'L0.C2');   // dist 1
  const hc = () => G2.hitChance(s, 0, 1) * 6;
  assert.strictEqual(Math.round(hc()), 5);
  G2.giveEpic(s, 1, { cat: 'camo', tier: 'silver' });
  assert.strictEqual(Math.round(hc()), 4);
  G2.giveEpic(s, 1, { cat: 'camo', tier: 'gold' });
  assert.strictEqual(Math.round(hc()), 3);
  assert.strictEqual(G2.shoot(s, 0, 1, ROLL3).hit, false, 'roll 3 vs dist 1 + gold camo 2: miss');
  s.players[1].epic = null;
  assert.strictEqual(G2.shoot(s, 0, 1, ROLL3).hit, true, 'roll 3 vs dist 1: hit');
  // on A at dist 3 with gold camo: only a 6
  const s2 = duel(G2, 'L0.C4', 'L0.B');
  G2.giveEpic(s2, 1, { cat: 'camo', tier: 'gold' });
  assert.ok(Math.abs(G2.hitChance(s2, 0, 1) - 1 / 6) < 1e-9);
  assert.strictEqual(G2.shoot(s2, 0, 1, ROLL6).hit, true);
});

test('epic burst silver: first shot of each own turn doubled, no burst charge spent', () => {
  const G2 = load();
  const s = duel(G2, 'L0.C1', 'L0.C2');
  s.players[1].hp = 20;
  G2.giveEpic(s, 0, { cat: 'burst', tier: 'silver' });
  let r = G2.shoot(s, 0, 1, ROLL6);
  assert.deepStrictEqual([r.damage, r.epicBurst, r.burst], [2, true, false]);
  r = G2.shoot(s, 0, 1, ROLL6);
  assert.deepStrictEqual([r.damage, r.epicBurst, r.burst], [1, false, false], 'second shot normal');
  // next own turn: first shot doubled again; with a burst charge it is not spent on the epic shot
  s.players[0].burst = 3;
  G2.rollActions(s, ROLL6);
  r = G2.shoot(s, 0, 1, ROLL6);
  assert.deepStrictEqual([r.damage, r.epicBurst, r.burst, s.players[0].burst], [2, true, false, 3], 'never more than double');
  r = G2.shoot(s, 0, 1, ROLL6);
  assert.deepStrictEqual([r.damage, r.epicBurst, r.burst, s.players[0].burst], [2, false, true, 2], 'normal burst on shot 2');
  // a missed first shot still uses up the epic's double for this turn
  G2.rollActions(s, ROLL6);
  s.players[0].burst = 0;
  r = G2.shoot(s, 0, 1, () => 0);   // roll 1 vs dist 1: miss
  assert.deepStrictEqual([r.hit, r.epicBurst], [false, true]);
  assert.strictEqual(G2.shoot(s, 0, 1, ROLL6).damage, 1);
});

test('epic burst gold: every shot doubled, G base caps at 4, charges kept', () => {
  const G2 = load();
  const s = duel(G2, 'L3.B', 'L3.C1');   // G base, dist 1
  s.players[1].hp = 20;
  s.players[0].burst = 3;
  G2.giveEpic(s, 0, { cat: 'burst', tier: 'gold' });
  for (let k = 0; k < 3; k++) {
    const r = G2.shoot(s, 0, 1, ROLL6);
    assert.deepStrictEqual([r.damage, r.epicBurst, r.burst], [4, true, false]);
  }
  assert.strictEqual(s.players[0].burst, 3, 'no charge spent');
});

test('epic shield silver: absorbs 3 hits then ends, normal shield is the backup', () => {
  const G2 = load();
  const s = duel(G2, 'L0.C1', 'L0.C2');
  s.actions = 20;
  s.players[1].shield = true;
  s.players[0].burst = 3;
  G2.giveEpic(s, 1, { cat: 'shield', tier: 'silver' });
  assert.strictEqual(s.players[1].epic.left, 3);
  for (let k = 0; k < 3; k++) {
    const r = G2.shoot(s, 0, 1, ROLL6);
    assert.deepStrictEqual([r.hit, r.damage, r.shielded, r.epicShield], [true, 0, true, true]);
  }
  assert.strictEqual(s.players[0].burst, 0, 'burst charges still spent on absorbed hits');
  assert.strictEqual(s.players[1].epic, null, 'silver shield gone after 3 absorbs');
  assert.strictEqual(s.players[1].shield, true, 'normal shield untouched');
  const types = Array.from(G2.drainFx(s)).map(f => f.type);
  assert.deepStrictEqual(types, ['epicAbsorb', 'epicAbsorb', 'epicAbsorb', 'epicExpire']);
  let r = G2.shoot(s, 0, 1, ROLL6);
  assert.deepStrictEqual([r.shielded, r.epicShield, s.players[1].shield], [true, false, false], 'normal shield next');
  r = G2.shoot(s, 0, 1, ROLL6);
  assert.strictEqual(r.damage, 1);
  // misses do not use up the epic
  G2.giveEpic(s, 1, { cat: 'shield', tier: 'silver' });
  G2.shoot(s, 0, 1, () => 0);
  assert.strictEqual(s.players[1].epic.left, 3);
});

test('epic shield gold: absorbs every hit, no action penalty', () => {
  const G2 = load();
  const s = duel(G2, 'L0.C1', 'L0.C2');
  s.actions = 30;
  G2.giveEpic(s, 1, { cat: 'shield', tier: 'gold' });
  for (let k = 0; k < 12; k++) assert.strictEqual(G2.shoot(s, 0, 1, ROLL6).epicShield, true);
  assert.strictEqual(s.players[1].hp, G2.MAX_HP);
  assert.ok(s.players[1].epic);
  s.turn = 1;
  assert.strictEqual(G2.rollActions(s, ROLL6), 8, 'epic shield: no -1 (2d4 = 4+4)');
});

test('epic heal: silver every 2nd own turn, gold every own turn, cap MAX_HP', () => {
  const G2 = load();
  const s = duel(G2, 'L0.C1', 'L0.C2');
  s.players[0].hp = 1;
  G2.giveEpic(s, 0, { cat: 'heal', tier: 'silver' });
  const hp = [];
  for (let k = 0; k < 4; k++) { G2.rollActions(s, ROLL3); hp.push(s.players[0].hp); }
  assert.deepStrictEqual(hp, [1, 2, 2, 3]);
  assert.strictEqual(Array.from(G2.drainFx(s)).filter(f => f.type === 'epicHeal' && f.pid === 0).length, 2);
  s.players[0].hp = 3;
  G2.giveEpic(s, 0, { cat: 'heal', tier: 'gold' });
  const hp2 = [];
  for (let k = 0; k < 4; k++) { G2.rollActions(s, ROLL3); hp2.push(s.players[0].hp); }
  assert.deepStrictEqual(hp2, [4, 5, 5, 5]);
  assert.strictEqual(Array.from(G2.drainFx(s)).filter(f => f.type === 'epicHeal').length, 2, 'no fx at full HP');
});

test('epic speed: +1 / +2 free moves each own turn, also on pickup', () => {
  const G2 = load();
  const s = duel(G2, 'L0.C1', 'L0.C2');
  G2.giveEpic(s, 0, { cat: 'speed', tier: 'silver' });
  G2.rollActions(s, ROLL3);
  assert.strictEqual(s.freeMoves, 1);
  G2.giveEpic(s, 0, { cat: 'speed', tier: 'gold' });
  s.players[0].speed = [3];
  G2.rollActions(s, ROLL3);
  assert.strictEqual(s.freeMoves, 3, 'gold 2 + one speed stack');
  // pickup: free moves at once
  const s2 = duel(G2, 'L0.P', 'R3.P');
  s2.epics = [epicEntry('L0.O5', 'speed', 'gold')];
  s2.actions = 1; s2.freeMoves = 0;
  assert.strictEqual(G2.move(s2, 0, 'L0.O5'), true);
  assert.deepStrictEqual([s2.actions, s2.freeMoves], [0, 2]);
});

test('epic: dead holder loses it', () => {
  const G2 = load();
  const s = duel(G2, 'L0.C1', 'L0.C2');
  s.players[1].hp = 1;
  G2.giveEpic(s, 1, { cat: 'weapon', tier: 'gold' });
  G2.drainFx(s);
  G2.shoot(s, 0, 1, ROLL6);
  assert.strictEqual(s.players[1].alive, false);
  assert.strictEqual(s.players[1].epic, null);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(G2.drainFx(s))),
    [{ type: 'epicExpire', pid: 1, cat: 'weapon', tier: 'gold', died: true }]);
  // no epic held: no fx on death
  const s2 = duel(G2, 'L0.C1', 'L0.C2');
  s2.players[1].hp = 1;
  G2.shoot(s2, 0, 1, ROLL6);
  assert.strictEqual(G2.drainFx(s2).length, 0);
});

test('epic: an unpicked one vanishes in round landRound + 10, not before', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  s.players.forEach(p => { p.node = 'R3.P'; });
  s.players[0].node = 'L0.P';
  s.round = 15; s.turn = 0;
  s.epics = [epicEntry('L0.O5', 'burst', 'gold', { landRound: 15, landSeat: 2, landed: true })];
  const log = advanceTo(G2, s, 25, 1);
  const at = log.filter(x => x.fx.some(f => f.type === 'epicVanish'));
  assert.strictEqual(at.length, 1, 'vanishes once');
  assert.deepStrictEqual([at[0].round, at[0].turn], [25, 0], 'at the start of round 25');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(at[0].fx.find(f => f.type === 'epicVanish'))),
    { type: 'epicVanish', node: 'L0.O5', cat: 'burst', tier: 'gold' });
  assert.ok(Array.from(s.epics).every(e => e.node !== 'L0.O5'), 'removed (round 24 scheduled a new pending one)');
  assert.strictEqual(G2.epicAt(s, 'L0.O5'), null);
  // round 24 it was still there (and epicAt ignores it from round 25 even before the sweep)
  const s2 = G2.newGame('ACTG', G2.makeRng(1));
  s2.epics = [epicEntry('L0.O5', 'burst', 'gold', { landRound: 15 })];
  s2.round = 24; assert.ok(G2.epicAt(s2, 'L0.O5'));
  s2.round = 25; assert.strictEqual(G2.epicAt(s2, 'L0.O5'), null);
  s2.turn = 0; s2.actions = 2; s2.players[0].node = 'L0.P';
  assert.strictEqual(G2.move(s2, 0, 'L0.C5'), true);
  assert.strictEqual(s2.players[0].epic, null, 'a vanished epic cannot be picked up');
  // a pending one does not vanish early, and a picked-up one emits no vanish
  const s3 = G2.newGame('ACTG', G2.makeRng(1));
  s3.players.forEach(p => { p.node = 'R3.P'; });
  s3.round = 9; s3.turn = 3;
  s3.epics = [epicEntry('L0.O5', 'camo', 'silver', { landRound: 15, landSeat: 0, landed: false })];
  const log3 = advanceTo(G2, s3, 24, 3);
  assert.ok(log3.every(x => x.fx.every(f => f.type !== 'epicVanish')));
  assert.ok(G2.epicAt(s3, 'L0.O5'), 'still there in round 24');
});

test('bot ignores an epic that vanishes before its next turn', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    const near = corridorState({}, prof);
    near.round = 24;
    near.epics = [epicEntry('n5', 'weapon', 'gold', { landRound: 15 })];   // out of reach this turn, gone in 25
    const none = corridorState({}, prof);
    none.round = 24;
    assert.deepStrictEqual(G2.botAction(near, 1), G2.botAction(none, 1), prof);
  }
});

test('epic: deterministic per seed, state survives a JSON round trip', () => {
  const G2 = load();
  const run = (roundTripAt) => {
    let s = G2.newGame('ACTG', G2.makeRng(77));
    const fx = [];
    for (let k = 0; k < 4 * 50; k++) {
      if (k === roundTripAt) s = JSON.parse(JSON.stringify(s));
      G2.endTurn(s);
      for (const f of G2.drainFx(s)) fx.push(f);
    }
    const copy = Object.assign({}, s); delete copy.map;
    return JSON.stringify({ copy, fx });
  };
  const a = run(-1);
  assert.strictEqual(a, run(-1), 'same seed, same epics');
  assert.strictEqual(a, run(70), 'JSON round trip mid-game changes nothing');
  assert.ok(a.includes('epicWarn') && a.includes('epicLand'));
  const other = G2.newGame('ACTG', G2.makeRng(78));
  assert.notStrictEqual(other.epicSeed, G2.newGame('ACTG', G2.makeRng(77)).epicSeed);
});

test('epic: fx cap and drain', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  for (let k = 0; k < G2.FX_CAP + 50; k++) G2.pushFx(s, { type: 'epicHeal', pid: k });
  assert.strictEqual(s.fx.length, G2.FX_CAP);
  assert.strictEqual(s.fx[s.fx.length - 1].pid, G2.FX_CAP + 49, 'newest kept');
  assert.strictEqual(G2.drainFx(s).length, G2.FX_CAP);
  assert.strictEqual(s.fx.length, 0);
});

test('bot: epic value gold > silver > 0, replacing costs', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    const w = G2.BOT_WEIGHTS[prof];
    const me = { hp: G2.MAX_HP, weapon: true, burst: 9, shield: true, epic: null };
    for (const cat of Array.from(G2.EPIC_CATS)) {
      const sv = G2.botItemValue(w, { cat, tier: 'silver' }, me), gv = G2.botItemValue(w, { cat, tier: 'gold' }, me);
      assert.ok(sv > 0 && gv > sv, prof + ' ' + cat + ': gold > silver > 0');
      const held = Object.assign({}, me, { epic: { cat: 'weapon', tier: 'gold' } });
      assert.ok(G2.botItemValue(w, { cat, tier: 'gold' }, held) < gv, 'replacing an epic is worth less');
    }
  }
  // category-dependent: the sniper prizes the weapon epic most
  const ws = G2.BOT_WEIGHTS.sniper;
  assert.ok(G2.botItemValue(ws, { cat: 'weapon', tier: 'silver' }, {}) > G2.botItemValue(ws, { cat: 'speed', tier: 'silver' }, {}));
});

test('bot: estimates include epic effects', () => {
  const G2 = load();
  const sh = { weapon: false, burst: 0, shield: false, free: 0, base: null };
  const base = G2.botExpDmg(sh, 2, 0, 0);
  assert.ok(Math.abs(G2.botExpDmg(Object.assign({}, sh, { dbl: 2 }), 2, 0, 0) - 2 * base) < 1e-9, 'gold burst doubles');
  const silver = G2.botExpDmg(Object.assign({}, sh, { dbl: 1 }), 2, 0, 0);
  assert.ok(silver > base && silver < 2 * base, 'silver burst in between');
  assert.ok(G2.botExpDmg(sh, 2, 2, 0) < base, 'camo lowers it');
  assert.strictEqual(G2.botExpDmg(sh, 2, 0, 9), 0, 'gold shield: nothing gets through');
  assert.strictEqual(G2.botExpDmg(sh, 2, 0, true), G2.botExpDmg(sh, 2, 0, 1), 'boolean shield = 1 absorb');
  assert.ok(G2.botExpDmg(Object.assign({}, sh, { rng: 2 }), 9, 0, 0) > G2.botExpDmg(sh, 9, 0, 0), 'weapon epic reaches farther');
  // E[min(Bin(n,p), k)] against brute force
  for (const [n, p, k] of [[3, 0.5, 2], [3, 1 / 6, 2], [2, 0.7, 1], [3, 0.3, 3], [1, 0.4, 2]]) {
    let e = 0;
    for (let m = 0; m < (1 << n); m++) {
      let hits = 0, pr = 1;
      for (let b = 0; b < n; b++) { if (m & (1 << b)) { hits++; pr *= p; } else pr *= 1 - p; }
      e += pr * Math.min(hits, k);
    }
    assert.ok(Math.abs(G2.botAbsorbed(n, p, k) - e) < 1e-9, n + ',' + p + ',' + k);
  }
});

test('bot takes an epic in reach', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    for (const tier of ['silver', 'gold']) {
      const s = corridorState({}, prof);
      s.epics = [epicEntry('n2', 'weapon', tier)];
      playBotTurn(G2, s, G2.makeRng(3));
      assert.ok(s.players[1].epic && s.players[1].epic.cat === 'weapon', prof + ' took the ' + tier + ' epic');
    }
  }
});

test('bot does not shoot into a gold epic shield', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    const s = corridorState({}, prof);
    s.players[0].node = 'n2'; s.players[0].hp = 1;   // P0 two steps away, one hit from death
    s.actions = 4;
    assert.strictEqual(G2.botAction(s, 1).type, 'shoot', prof + ': kill shot without the shield');
    G2.giveEpic(s, 0, { cat: 'shield', tier: 'gold' });
    const acts = playBotTurn(G2, s, G2.makeRng(3));
    assert.ok(acts.every(a => a.type !== 'shoot'), prof + ': no shot into a gold shield');
  }
});

test('bot uses the epic weapon range', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    const s = corridorState({}, prof);
    s.players[1].node = 'n1';          // E is 5 steps away
    s.players[0].hp = 1;
    s.actions = 2;
    G2.giveEpic(s, 1, { cat: 'weapon', tier: 'gold' });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(G2.botAction(s, 1))), { type: 'shoot', target: 0 }, prof);
  }
});

test('bot fuzz with epics on the board and held', () => {
  const G2 = load();
  let epicFx = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const rng = G2.makeRng(seed);
    const s = G2.newGame('ACTG', rng, [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })));
    s.players.forEach((p, i) => { p.profile = G2.PROFILES[i]; });
    s.round = 8;   // epics start early
    while (s.over === null && s.round < 60) {
      G2.rollActions(s, rng);
      playBotTurn(G2, s, rng);
      G2.endTurn(s);
      epicFx += Array.from(G2.drainFx(s)).length;
    }
  }
  assert.ok(epicFx > 0, 'epics happened');
});

// --- jump epic: straight-line radius 200 (silver) / 320 (gold), 1 action, once per own turn ---

test('jump: targets within the straight-line radius, bonds ignored', () => {
  const G2 = load();
  const s = duel(G2, 'L1.C1', 'R3.P');
  assert.deepStrictEqual(Array.from(G2.jumpTargets(s, 0)), [], 'no epic: no jump');
  G2.giveEpic(s, 0, { cat: 'jump', tier: 'silver' });
  const t = Array.from(G2.jumpTargets(s, 0));
  assert.ok(t.includes('L0.C1'), 'exactly 200 away: in');
  assert.ok(t.includes('L2.B'), '197 away (3 bonds) : in');
  assert.ok(!t.includes('L0.C3'), '214.7 away: out');
  assert.ok(!t.includes('L1.C1'), 'not the own node');
  const from = s.map.nodes['L1.C1'];
  for (const id of t) {
    const n = s.map.nodes[id];
    assert.ok(Math.hypot(n.x - from.x, n.y - from.y) <= 200, id);
  }
  G2.giveEpic(s, 0, { cat: 'jump', tier: 'gold' });
  const g = Array.from(G2.jumpTargets(s, 0));
  assert.ok(g.includes('L3.O4'), 'exactly 320: in');
  assert.ok(g.includes('R1.B') && g.includes('L0.C3'));
  assert.ok(!g.includes('L0.P'), '322.2: out');
});

test('jump: occupied nodes, turn, actions and the once-per-turn limit', () => {
  const G2 = load();
  const s = duel(G2, 'L1.C1', 'L0.C1');   // P1 on a node 200 away
  G2.giveEpic(s, 0, { cat: 'jump', tier: 'silver' });
  assert.ok(!Array.from(G2.jumpTargets(s, 0)).includes('L0.C1'), 'occupied: out');
  assert.strictEqual(G2.jump(s, 0, 'L0.C1'), false);
  assert.strictEqual(G2.jump(s, 0, 'L0.C3'), false, 'out of radius');
  assert.strictEqual(G2.jump(s, 1, 'L2.C1'), false, 'not your turn');
  s.actions = 0; s.freeMoves = 2;
  assert.strictEqual(G2.jump(s, 0, 'L2.C1'), false, 'free moves do not pay for a jump');
  s.actions = 3;
  assert.strictEqual(G2.jump(s, 0, 'L2.C1'), true);
  assert.deepStrictEqual([s.players[0].node, s.actions, s.freeMoves, s.jumped], ['L2.C1', 2, 2, true]);
  assert.deepStrictEqual(Array.from(G2.jumpTargets(s, 0)), [], 'once per turn');
  assert.strictEqual(G2.jump(s, 0, 'L1.C1'), false);
  // next own turn: jump again
  G2.endTurn(s); s.turn = 0; G2.rollActions(s, ROLL3);
  assert.strictEqual(s.jumped, false);
  assert.strictEqual(G2.jump(s, 0, 'L1.C1'), true);
});

test('jump: expires with the epic', () => {
  const G2 = load();
  const s = duel(G2, 'L1.C1', 'R3.P');
  G2.giveEpic(s, 0, { cat: 'jump', tier: 'gold' });   // until 23
  s.round = 22;
  assert.ok(G2.jumpTargets(s, 0).length > 0);
  s.round = 23;
  assert.strictEqual(G2.jumpTargets(s, 0).length, 0);
  assert.strictEqual(G2.jump(s, 0, 'L2.C1'), false);
});

test('jump: picks up only the landing node\'s item and epic', () => {
  const G2 = load();
  const s = duel(G2, 'L1.C1', 'R3.P');
  s.players[0].hp = 3;
  G2.giveEpic(s, 0, { cat: 'jump', tier: 'gold' });
  // a heal on L1.OP2 (285 away) and burst on L1.OP1; landing on L1.OP2 must not take L1.OP1's item
  s.items['L1.OP1'] = { type: 'burst', readyAt: 1 };
  s.items['L1.OP2'] = { type: 'heal', readyAt: 1 };
  assert.strictEqual(G2.jump(s, 0, 'L1.OP2'), true);
  assert.strictEqual(s.players[0].hp, 4, 'heal taken');
  assert.strictEqual(s.players[0].burst, 0, 'nothing else taken');
  assert.strictEqual(s.items['L1.OP2'].readyAt, 15 + G2.RESPAWN_ROUNDS);
  // epic on the landing node: taken (replaces the jump epic); one on the straight line in between: not
  const s2 = duel(G2, 'L1.C1', 'R3.P');
  G2.giveEpic(s2, 0, { cat: 'jump', tier: 'gold' });
  s2.epics = [epicEntry('L1.O3', 'weapon', 'silver'), epicEntry('L2.B', 'camo', 'gold')];
  assert.strictEqual(G2.jump(s2, 0, 'L2.B'), true);
  assert.deepStrictEqual([s2.players[0].epic.cat, s2.players[0].epic.tier], ['camo', 'gold']);
  assert.deepStrictEqual(Array.from(s2.epics).map(e => e.node), ['L1.O3']);
});

test('bot jumps when it helps', () => {
  const G2 = load();
  // gold jump with 1 action: the epic is out of walking reach but within the jump radius
  const s = duel(G2, 'L1.C1', 'R3.P');
  s.players[0].profile = 'sniper';
  s.actions = 1;
  G2.giveEpic(s, 0, { cat: 'jump', tier: 'gold' });
  s.epics = [epicEntry('L3.O4', 'weapon', 'gold')];   // 320 away in a straight line, far by bonds
  assert.ok(G2.distances(s.map, 'L1.C1')['L3.O4'] > 1);
  const a = G2.botAction(s, 0);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), { type: 'jump', to: 'L3.O4' });
});

// --- mines (akna) ---
// 4 humans (multiplayer end rule), no items/epics, P0 to move in round 3 with 6 actions.
function mineState(G2) {
  const s = G2.newGame('ACTG', G2.makeRng(1), [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })));
  s.items = {}; s.epics = []; s.fx = [];
  ['L0.P', 'R0.P', 'L2.P', 'R2.P'].forEach((n, i) => { s.players[i].node = n; });
  s.round = 3; s.turn = 0; s.actions = 6; s.freeMoves = 0;
  return s;
}
const plain = x => JSON.parse(JSON.stringify(x));
// path L0.P -> L1.P: L0.P, L0.O5, L0.C5, L0.C4, L0.C3, L0.O3, L1.P

test('mine: newGame fields, respawn pool and cap, initial slots unchanged', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  assert.deepStrictEqual(plain(s.mines), []);
  for (const p of s.players) assert.strictEqual(p.mines, 0);
  assert.ok(Array.from(G2.RESPAWN_TYPES).includes('mine'));
  assert.strictEqual(G2.ITEM_CAPS.mine, 4);
  const types = Object.values(s.items).map(i => i.type);
  assert.strictEqual(types.filter(t => t === 'mine').length, 0, 'no mine among the initial 16');
  for (const t of ['heal', 'burst', 'speed', 'shield']) assert.strictEqual(types.filter(x => x === t).length, 3);
  // cap: 4 mine items elsewhere -> never a mine; 3 elsewhere -> mines still come
  const ids = Array.from(s.map.itemIds);
  const fill = n => { s.items = {}; ids.slice(0, 8).forEach((id, k) => { s.items[id] = { type: k < n ? 'mine' : 'speed', readyAt: 1 }; }); };
  fill(4);
  for (let k = 0; k < 300; k++) assert.notStrictEqual(G2.nextItemType(s, ids[7]), 'mine');
  fill(3);
  let seen = 0;
  for (let k = 0; k < 300; k++) if (G2.nextItemType(s, ids[7]) === 'mine') seen++;
  assert.ok(seen > 0, 'mine in the pool below the cap');
});

test('mine: item pickup gives 3 charges, only below the cap', () => {
  const G2 = load();
  const s = mineState(G2);
  s.items['L0.O5'] = { type: 'mine', readyAt: 1 };
  assert.strictEqual(G2.canTake(s, 0, 'mine'), true);
  assert.ok(G2.move(s, 0, 'L0.O5'));
  assert.strictEqual(s.players[0].mines, 3);
  assert.strictEqual(s.items['L0.O5'].readyAt, 7, 'taken: respawns');
  assert.strictEqual(G2.canTake(s, 0, 'mine'), false, 'full at 3');
  s.items['L0.C5'] = { type: 'mine', readyAt: 1 };
  assert.ok(G2.move(s, 0, 'L0.C5'));
  assert.strictEqual(s.items['L0.C5'].readyAt, 1, 'left in place when full');
  s.players[0].mines = 1;
  s.items['L0.C4'] = { type: 'mine', readyAt: 1 };
  assert.ok(G2.move(s, 0, 'L0.C4'));
  assert.strictEqual(s.players[0].mines, 3, 'refills to 3, never above');
});

test('mine: placing costs 1 action and a charge, one per node, needs turn / actions / charges', () => {
  const G2 = load();
  const s = mineState(G2);
  assert.strictEqual(G2.placeMine(s, 0), false, 'no charges');
  s.players[0].mines = 3;
  assert.strictEqual(G2.placeMine(s, 1), false, 'not your turn');
  assert.strictEqual(G2.placeMine(s, 0), true);
  assert.strictEqual(s.actions, 5);
  assert.strictEqual(s.players[0].mines, 2);
  assert.deepStrictEqual(plain(s.mines), [{ owner: 0, node: 'L0.P', until: 8, hidden: false }]);
  assert.deepStrictEqual(plain(G2.drainFx(s)), [{ type: 'mineSet', pid: 0, node: 'L0.P', hidden: false }]);
  assert.strictEqual(G2.canPlaceMine(s, 0), false, 'already a mine here');
  assert.strictEqual(G2.placeMine(s, 0), false);
  s.freeMoves = 1;
  assert.ok(G2.move(s, 0, 'L0.O5'));   // own mine never triggers (start node is not entered anyway)
  s.actions = 0;
  assert.strictEqual(G2.placeMine(s, 0), false, 'free moves cannot pay');
  s.over = 'end'; s.actions = 3;
  assert.strictEqual(G2.placeMine(s, 0), false, 'game over');
});

test('mine: at most 3 normal mines of a player on the board', () => {
  const G2 = load();
  const s = mineState(G2);
  s.players[0].mines = 3; s.actions = 20;
  for (const n of ['L0.O5', 'L0.C5', 'L0.C4']) { assert.ok(G2.move(s, 0, n)); assert.ok(G2.placeMine(s, 0)); }
  s.players[0].mines = 3;
  assert.ok(G2.move(s, 0, 'L0.C3'));
  assert.strictEqual(G2.canPlaceMine(s, 0), false, 'limit 3');
  s.mines.splice(0, 1);   // one gone -> room again
  assert.strictEqual(G2.placeMine(s, 0), true);
});

test('mine: goes off for others, not the owner; 1 damage, the move stops there, only walked steps paid', () => {
  const G2 = load();
  const s = mineState(G2);
  s.mines = [{ owner: 1, node: 'L0.C4', until: 8, hidden: false }];
  s.items['L0.C3'] = { type: 'burst', readyAt: 1 };   // beyond the mine: not reached
  s.items['L0.C4'] = { type: 'heal', readyAt: 1 };    // on the mine node: taken after the blast
  s.items['L0.O5'] = { type: 'speed', readyAt: 1 };   // before it: taken
  assert.ok(G2.move(s, 0, 'L1.P'));
  assert.strictEqual(s.players[0].node, 'L0.C4', 'stopped on the mine');
  assert.strictEqual(s.players[0].hp, 5, '5 - 1 + heal');
  assert.strictEqual(s.actions, 6 - 3, 'only the 3 steps walked are paid');
  assert.strictEqual(s.freeMoves, 1, 'speed pickup before the mine');
  assert.strictEqual(s.items['L0.C3'].readyAt, 1, 'burst untouched');
  assert.deepStrictEqual(plain(s.mines), []);
  const fx = plain(G2.drainFx(s));
  assert.deepStrictEqual(fx, [{ type: 'mineHit', pid: 0, owner: 1, node: 'L0.C4', damage: 1, shielded: false, hidden: false }]);
  // the owner walks over its own mine
  const s2 = mineState(G2);
  s2.mines = [{ owner: 0, node: 'L0.C4', until: 8, hidden: false }];
  assert.ok(G2.move(s2, 0, 'L1.P'));
  assert.strictEqual(s2.players[0].node, 'L1.P');
  assert.strictEqual(s2.mines.length, 1);
  assert.strictEqual(s2.players[0].hp, 5);
});

test('mine: damage is always 1 and shields absorb it like a hit', () => {
  const G2 = load();
  const s = mineState(G2);
  s.players[0].burst = 3;   // no effect on mines
  s.mines = [{ owner: 1, node: 'L0.O5', until: 8, hidden: false }];
  G2.move(s, 0, 'L0.C5');
  assert.strictEqual(s.players[0].hp, 4);
  // normal shield
  const s2 = mineState(G2);
  s2.players[0].shield = true;
  s2.mines = [{ owner: 1, node: 'L0.O5', until: 8, hidden: false }];
  G2.move(s2, 0, 'L0.C5');
  assert.strictEqual(s2.players[0].hp, 5);
  assert.strictEqual(s2.players[0].shield, false, 'shield used up');
  assert.strictEqual(s2.players[0].node, 'L0.O5', 'still stops');
  assert.strictEqual(plain(G2.drainFx(s2))[0].shielded, true);
  // epic shield absorbs before the normal one
  const s3 = mineState(G2);
  s3.players[0].shield = true;
  s3.players[0].epic = { cat: 'shield', tier: 'silver', until: 11, ticks: 0, left: 3 };
  s3.mines = [{ owner: 1, node: 'L0.O5', until: 8, hidden: false }];
  G2.move(s3, 0, 'L0.C5');
  assert.strictEqual(s3.players[0].hp, 5);
  assert.strictEqual(s3.players[0].shield, true, 'normal shield kept');
  assert.strictEqual(s3.players[0].epic.left, 2);
  assert.deepStrictEqual(plain(G2.drainFx(s3)).map(f => f.type), ['epicAbsorb', 'mineHit']);
});

test('mine: a kill by mine ends the mover\'s actions and checks the end', () => {
  const G2 = load();
  const s = mineState(G2);
  s.players[0].hp = 1;
  s.players[2].alive = false; s.players[3].alive = false;
  s.mines = [{ owner: 1, node: 'L0.O5', until: 8, hidden: false }];
  assert.ok(G2.move(s, 0, 'L0.C5'));
  assert.strictEqual(s.players[0].alive, false);
  assert.strictEqual(s.actions, 0);
  assert.strictEqual(s.freeMoves, 0);
  assert.strictEqual(s.over, 'end');
  assert.strictEqual(s.winner, 1);
});

test('mine: under a standing figure it stays armed, the mover passes over', () => {
  const G2 = load();
  const s = mineState(G2);
  s.players[1].node = 'L0.C4';
  s.mines = [{ owner: 1, node: 'L0.C4', until: 8, hidden: false }];
  assert.ok(G2.move(s, 0, 'L1.P'));
  assert.strictEqual(s.players[0].node, 'L1.P');
  assert.strictEqual(s.mines.length, 1);
});

test('mine: jumping onto one sets it off', () => {
  const G2 = load();
  const s = mineState(G2);
  s.players[0].epic = { cat: 'jump', tier: 'gold', until: 11, ticks: 0, left: null };
  const to = Array.from(G2.jumpTargets(s, 0))[0];
  s.mines = [{ owner: 2, node: to, until: 8, hidden: true }];
  s.items[to] = { type: 'heal', readyAt: 1 };
  assert.ok(G2.jump(s, 0, to));
  assert.strictEqual(s.players[0].hp, 5, '-1 then heal');
  assert.strictEqual(s.mines.length, 0);
  assert.deepStrictEqual(plain(G2.drainFx(s)), [{ type: 'mineHit', pid: 0, owner: 2, node: to, damage: 1, shielded: false, hidden: true }]);
});

test('mine: an untriggered one disappears 5 rounds after placing', () => {
  const G2 = load();
  const s = mineState(G2);
  s.players[0].mines = 1;
  G2.placeMine(s, 0);   // round 3 -> until 8
  G2.drainFx(s);
  while (s.round < 7 || s.turn !== 3) G2.endTurn(s);
  assert.strictEqual(s.mines.length, 1, 'still there in round 7');
  assert.ok(G2.mineAt(s, 'L0.P'));
  G2.endTurn(s);   // round 8
  assert.strictEqual(s.round, 8);
  assert.strictEqual(s.mines.length, 0);
  assert.deepStrictEqual(plain(G2.drainFx(s)).filter(f => f.type === 'mineGone'), [{ type: 'mineGone', owner: 0, node: 'L0.P', hidden: false }]);
});

test('mine epic: silver 2 / gold 4 hidden mines, used before charges, not counted in the limit, then it ends', () => {
  const G2 = load();
  assert.ok(Array.from(G2.EPIC_CATS).includes('mine'));
  for (const [tier, uses] of [['silver', 2], ['gold', 4]]) {
    const s = mineState(G2);
    s.actions = 30;
    s.players[0].mines = 3;
    s.epics = [epicEntry('L0.O5', 'mine', tier)];
    assert.ok(G2.move(s, 0, 'L0.O5'));
    assert.strictEqual(s.players[0].epic.left, uses);
    G2.drainFx(s);
    const path = ['L0.C5', 'L0.C4', 'L0.C3', 'L0.O3', 'L1.P', 'L1.O5', 'L1.C5', 'L1.C4'];
    let k = 0;
    for (; k < uses; k++) {
      assert.ok(G2.move(s, 0, path[k]));
      assert.ok(G2.placeMine(s, 0));
      assert.strictEqual(s.mines.at(-1).hidden, true);
      assert.strictEqual(s.players[0].mines, 3, 'no charge used');
    }
    assert.strictEqual(s.players[0].epic, null, 'used up: the epic ends');
    const fx = plain(G2.drainFx(s));
    assert.strictEqual(fx.filter(f => f.type === 'mineSet' && f.hidden).length, uses);
    assert.deepStrictEqual(fx.at(-1), { type: 'epicExpire', pid: 0, cat: 'mine', tier: tier });
    // normal charges now: 3 more despite the hidden ones on the board
    for (let j = 0; j < 3; j++) {
      assert.ok(G2.move(s, 0, path[k + j]));
      assert.ok(G2.placeMine(s, 0), 'normal mine ' + j);
      assert.strictEqual(s.mines.at(-1).hidden, false);
    }
    assert.strictEqual(s.players[0].mines, 0);
  }
});

test('mine: state survives a JSON round trip and still goes off', () => {
  const G2 = load();
  const s = mineState(G2);
  s.players[1].mines = 2;
  s.mines = [{ owner: 1, node: 'L0.C4', until: 8, hidden: true }];
  const c = JSON.parse(JSON.stringify(Object.assign({}, s, { map: null })));
  c.map = s.map;
  assert.deepStrictEqual(plain(c.mines), plain(s.mines));
  assert.strictEqual(c.players[1].mines, 2);
  assert.ok(G2.move(c, 0, 'L1.P'));
  assert.strictEqual(c.players[0].node, 'L0.C4');
  assert.strictEqual(c.players[0].hp, 4);
});

test('bot: values mine items, avoids public enemy mines, ignores hidden ones, places mines', () => {
  const G2 = load();
  const w = G2.BOT_WEIGHTS.hunter;
  assert.ok(G2.botItemValue(w, 'mine', { mines: 0 }) > 0);
  assert.strictEqual(G2.botItemValue(w, 'mine', { mines: 3 }), 0);
  // avoid: every move the bot picks must not cross a public enemy mine
  for (const prof of G2.PROFILES) {
    const s = mineState(G2);
    s.players[0].profile = prof;
    const free = Object.keys(s.map.nodes).filter(id => !s.players.some(p => p.node === id));
    s.mines = free.filter((_, k) => k % 3 === 0).map(node => ({ owner: 1, node, until: 8, hidden: false }));
    const mined = new Set(s.mines.map(m => m.node));
    for (let step = 0; step < 10; step++) {
      const a = G2.botAction(s, 0);
      if (a.type !== 'move') break;
      const path = Array.from(G2.shortestPath(s.map, s.players[0].node, a.to)).slice(1);
      assert.ok(!path.some(n => mined.has(n)), prof + ': path avoids a known mine');
      G2.move(s, 0, a.to);
    }
  }
  // no hidden info: another player's hidden mines never change the decision
  for (const prof of G2.PROFILES) {
    const a = mineState(G2), b = mineState(G2);
    a.players[0].profile = b.players[0].profile = prof;
    b.mines = Object.keys(b.map.nodes).filter(id => id !== 'L0.P').map(node => ({ owner: 1, node, until: 8, hidden: true }));
    assert.deepStrictEqual(G2.botAction(a, 0), G2.botAction(b, 0), prof);
  }
  // places a mine with an action to spare on a likely path (near an item slot / enemy)
  let placed = false;
  for (const prof of G2.PROFILES) {
    const c = mineState(G2);
    c.players[0].profile = prof; c.players[0].mines = 3;
    c.players[1].node = 'L0.C3';   // enemy close by
    c.actions = 3;
    for (let step = 0; step < 10; step++) {
      const a = G2.botAction(c, 0);
      if (a.type === 'end') break;
      if (a.type === 'mine') { placed = true; assert.ok(G2.placeMine(c, 0)); }
      else if (a.type === 'move') assert.ok(G2.move(c, 0, a.to));
      else if (a.type === 'shoot') assert.ok(G2.shoot(c, 0, a.target, G2.makeRng(1)));
      if (c.over !== null) break;
    }
  }
  assert.ok(placed, 'some profile drops a mine with a spare action');
});

// --- sword (gold epic, Addendum D) ---
// P0 holds a gold sword on L0.C1, P1 on L0.C3 (ring C1-C2-C3-C4-O4), others far away; no items.
function swordState(G2, extra) {
  const s = duel(G2, 'L0.C1', 'L0.C3');
  s.items = {}; s.epics = []; s.mines = []; s.fx = [];
  G2.giveEpic(s, 0, { cat: 'sword', tier: 'gold' });   // round 15 -> until 23
  Object.assign(s, extra || {});
  return s;
}

test('sword: gold-only category, held 8 rounds', () => {
  const G2 = load();
  assert.ok(Array.from(G2.EPIC_CATS).includes('sword'));
  assert.strictEqual(G2.EPIC_CATS[G2.EPIC_CATS.length - 1], 'sword', 'last: silver draws among the first 8');
  const s = swordState(G2);
  assert.deepStrictEqual(plain(s.players[0].epic), { cat: 'sword', tier: 'gold', until: 23, ticks: 0, left: null });
  assert.strictEqual(G2.hasSword(s, 0), true);
  s.round = 23;
  assert.strictEqual(G2.hasSword(s, 0), false);
  assert.deepStrictEqual(plain(G2.strikeTargets(s, 0)), {});
});

test('sword: a move ending on an enemy strikes it: 2 damage, no roll, step cost, holder stays', () => {
  const G2 = load();
  const s = swordState(G2);
  G2.giveEpic(s, 1, { cat: 'camo', tier: 'gold' }); // camo does not matter
  assert.deepStrictEqual(plain(G2.strikeTargets(s, 0)), { 'L0.C3': 2 });
  assert.strictEqual(G2.reachable(s, 0)['L0.C3'], 2, 'reach includes the strike node');
  assert.strictEqual(G2.reachable(s, 2)['L0.C3'], undefined, 'not for a figure without a sword');
  G2.drainFx(s);
  s.freeMoves = 1;
  assert.strictEqual(G2.move(s, 0, 'L0.C3'), true);
  assert.strictEqual(s.players[0].node, 'L0.C3', 'the holder stays on the node');
  assert.strictEqual(s.players[1].node, 'L0.C3');
  assert.strictEqual(s.players[1].hp, 3);
  assert.deepStrictEqual([s.actions, s.freeMoves, s.struck], [5, 0, true], 'the 2 steps: free move first');
  assert.deepStrictEqual(plain(G2.drainFx(s)), [{ type: 'swordHit', pid: 0, target: 1, damage: 2, shielded: false }]);
  assert.ok(G2.occupied(s, 'L0.C3'));
  // one strike per own turn: no more strike moves, no in-place strike
  assert.deepStrictEqual(plain(G2.strikeTargets(s, 0)), {});
  assert.strictEqual(G2.canSwordStrike(s, 0, 1), false);
  assert.strictEqual(G2.swordStrike(s, 0, 1), null);
  // a non-holder never ends on an occupied node
  s.players[2].node = 'L0.C2';
  assert.strictEqual(G2.reachable(s, 2)['L0.C3'], undefined);
});

test('sword: the strike path may not pass through another figure', () => {
  const G2 = load();
  const s = swordState(G2);
  s.players[2].node = 'L0.C2';                   // blocks C1-C2-C3
  assert.strictEqual(G2.strikeTargets(s, 0)['L0.C3'], 3, 'around: C1-O4-C4-C3');
  assert.deepStrictEqual(Array.from(G2.movePath(s, 0, 'L0.C3')), ['L0.C1', 'L0.O4', 'L0.C4', 'L0.C3']);
  assert.deepStrictEqual(Array.from(G2.movePath(s, 0, 'L0.C4')), ['L0.C1', 'L0.O4', 'L0.C4'], 'normal move: shortest path');
  assert.strictEqual(G2.strikeTargets(s, 0)['L0.C2'], 1, 'the blocker itself is a target');
  s.actions = 2;
  assert.strictEqual(G2.strikeTargets(s, 0)['L0.C3'], undefined, 'too far around');
  assert.strictEqual(G2.move(s, 0, 'L0.C3'), false);
  s.actions = 3;
  assert.ok(G2.move(s, 0, 'L0.C3'));
  assert.deepStrictEqual([s.actions, s.players[1].hp, s.players[2].hp], [0, 3, 5]);
});

test('sword: shields absorb the strike (epic shield first, then the normal one)', () => {
  const G2 = load();
  const s = swordState(G2);
  s.players[1].shield = true;
  G2.giveEpic(s, 1, { cat: 'shield', tier: 'silver' });
  assert.ok(G2.move(s, 0, 'L0.C3'));
  assert.deepStrictEqual([s.players[1].hp, s.players[1].shield, s.players[1].epic.left], [5, true, 2]);
  assert.deepStrictEqual(plain(G2.drainFx(s)), [{ type: 'epicAbsorb', pid: 1 },
    { type: 'swordHit', pid: 0, target: 1, damage: 0, shielded: true }]);
  // next own turn: in-place strike for 1 action; the epic shield takes it again
  s.struck = false;
  s.players[1].epic = null;
  assert.ok(G2.swordStrike(s, 0, 1));
  assert.deepStrictEqual([s.players[1].hp, s.players[1].shield], [5, false], 'normal shield used up');
  assert.deepStrictEqual(plain(G2.drainFx(s)), [{ type: 'swordHit', pid: 0, target: 1, damage: 0, shielded: true }]);
});

test('sword: staying on the node, in-place strike next turn for 1 action, the target may walk away', () => {
  const G2 = load();
  const s = swordState(G2);
  assert.ok(G2.move(s, 0, 'L0.C3'));
  assert.strictEqual(s.players[1].hp, 3);
  // P1's turn: the shared node is distance 0; it may leave
  G2.endTurn(s); assert.strictEqual(s.turn, 1);
  s.actions = 4;
  assert.strictEqual(G2.distances(s.map, s.players[1].node)[s.players[0].node], 0);
  assert.strictEqual(G2.hitChance(s, 1, 0), 1, 'point-blank: every roll hits');
  s.turn = 0; s.round = 16; G2.rollActions(s, ROLL3);   // P0's next turn
  assert.strictEqual(s.struck, false);
  assert.ok(!Array.from(G2.jumpTargets(s, 0)).includes('L0.C3'));
  s.actions = 1; s.freeMoves = 2;
  assert.strictEqual(G2.canSwordStrike(s, 0, 1), true);
  assert.strictEqual(G2.canSwordStrike(s, 0, 2), false, 'not on our node');
  assert.strictEqual(G2.canSwordStrike(s, 0, 0), false);
  const r = G2.swordStrike(s, 0, 1);
  assert.deepStrictEqual(plain(r), { damage: 2, shielded: false, epicShield: false });
  assert.deepStrictEqual([s.players[1].hp, s.actions, s.freeMoves], [1, 0, 2]);
  s.struck = false;
  assert.strictEqual(G2.canSwordStrike(s, 0, 1), false, 'free moves do not pay an in-place strike');
  // the target walks away; the holder is alone again
  s.turn = 1; s.actions = 3; s.freeMoves = 0;
  assert.ok(G2.move(s, 1, 'L0.O3'));
  assert.strictEqual(s.players[0].node, 'L0.C3');
  assert.deepStrictEqual(Array.from(G2.figuresAt(s, 'L0.C3', 0)), []);
});

test('sword: a node never holds a third figure', () => {
  const G2 = load();
  const s = swordState(G2);
  assert.ok(G2.move(s, 0, 'L0.C3'));
  // P2 holds a sword too: the shared node is no strike target
  s.turn = 2; s.struck = false; s.actions = 8;
  s.players[2].node = 'L0.C2';
  G2.giveEpic(s, 2, { cat: 'sword', tier: 'gold' });
  assert.strictEqual(G2.strikeTargets(s, 2)['L0.C3'], undefined);
  assert.strictEqual(G2.move(s, 2, 'L0.C3'), false);
});

test('sword: when it ends on a shared node the holder steps to the nearest free node', () => {
  const G2 = load();
  // expiry
  const s = swordState(G2);
  assert.ok(G2.move(s, 0, 'L0.C3'));
  s.players[2].node = 'L0.C2';                  // nearest: C2 (taken), C4, O3 (distance 1) -> C4 by node order
  G2.drainFx(s);
  s.round = 22; s.turn = 3;
  G2.endTurn(s);                                // round 23: the sword expires
  assert.strictEqual(s.players[0].epic, null);
  assert.strictEqual(s.players[0].node, 'L0.C4');
  const fx = plain(G2.drainFx(s));
  assert.deepStrictEqual(fx.filter(f => f.type === 'epicExpire' || f.type === 'swordStep'), [
    { type: 'epicExpire', pid: 0, cat: 'sword', tier: 'gold' },
    { type: 'swordStep', pid: 0, from: 'L0.C3', to: 'L0.C4' }]);
  // replaced by an epic landing on the shared node (the last figure there, P1, takes it)
  const s3 = swordState(G2);
  s3.players[0].node = 'L0.C3';
  G2.giveEpic(s3, 0, { cat: 'camo', tier: 'silver' });
  G2.giveEpic(s3, 1, { cat: 'sword', tier: 'gold' });
  s3.turn = 1; s3.struck = false;
  s3.players[1].node = 'L0.C2';
  assert.ok(G2.move(s3, 1, 'L0.C3'));            // P1 (sword) on P0's node
  s3.epics = [epicEntry('L0.C3', 'heal', 'gold', { landed: false, landRound: 16, landSeat: 0 })];
  s3.round = 15; s3.turn = 3;
  G2.drainFx(s3);
  G2.endTurn(s3);                                // round 16: lands on L0.C3, P1 (last there) takes it
  assert.strictEqual(s3.players[1].epic.cat, 'heal');
  assert.notStrictEqual(s3.players[1].node, 'L0.C3', 'stepped off');
  assert.strictEqual(s3.players[0].node, 'L0.C3');
  assert.ok(plain(G2.drainFx(s3)).some(f => f.type === 'swordStep' && f.pid === 1 && f.from === 'L0.C3'));
  // replaced by an epic picked up on the strike node itself
  const s4 = swordState(G2);
  s4.epics = [epicEntry('L0.C3', 'weapon', 'silver')];
  assert.ok(G2.move(s4, 0, 'L0.C3'));
  assert.strictEqual(s4.players[1].hp, 3, 'strike first');
  assert.strictEqual(s4.players[0].epic.cat, 'weapon', 'then the pickup');
  assert.notStrictEqual(s4.players[0].node, 'L0.C3', 'no sword: off the shared node');
  assert.deepStrictEqual(plain(G2.drainFx(s4)).map(f => f.type), ['swordHit', 'epicPick', 'swordStep']);
});

test('sword: an epic on the way replaces the sword: the move ends there, no strike, steps walked paid', () => {
  const G2 = load();
  const s = swordState(G2);
  s.epics = [epicEntry('L0.C2', 'weapon', 'silver')];
  assert.deepStrictEqual(Array.from(G2.movePath(s, 0, 'L0.C3')), ['L0.C1', 'L0.C2', 'L0.C3']);
  assert.deepStrictEqual(Array.from(G2.walkedPath(s, 0, 'L0.C3')), ['L0.C1', 'L0.C2'], 'cut at the epic');
  assert.ok(G2.move(s, 0, 'L0.C3'));
  assert.deepStrictEqual([s.players[0].node, s.players[0].epic.cat, s.players[1].hp, s.struck, s.actions],
    ['L0.C2', 'weapon', 5, false, 5]);
  assert.deepStrictEqual(plain(G2.drainFx(s)).map(f => f.type), ['epicPick']);
  // a plain move is not cut by an epic on the way (it is picked up as usual)
  const s2 = swordState(G2);
  s2.epics = [epicEntry('L0.C2', 'weapon', 'silver')];
  s2.players[1].node = 'L0.P';
  assert.deepStrictEqual(Array.from(G2.walkedPath(s2, 0, 'L0.C3')), ['L0.C1', 'L0.C2', 'L0.C3']);
  // the bot does not plan a strike through an epic
  const s3 = swordState(G2);
  s3.epics = [epicEntry('L0.C2', 'weapon', 'silver')];
  s3.players[0].isBot = true; s3.players[0].profile = 'hunter';
  s3.players[1].hp = 2; s3.actions = 2;
  const a = plain(G2.botAction(s3, 0));
  assert.ok(!(a.type === 'move' && a.to === 'L0.C3'), 'no strike move through the epic: ' + JSON.stringify(a));
});

test('sword: holder death leaves the target alone; the victim can die too', () => {
  const G2 = load();
  const s = swordState(G2);
  assert.ok(G2.move(s, 0, 'L0.C3'));
  s.turn = 1; s.actions = 6; s.players[0].hp = 1;
  G2.drainFx(s);
  assert.ok(G2.shoot(s, 1, 0, ROLL3).hit, 'point-blank');
  assert.strictEqual(s.players[0].alive, false);
  assert.ok(plain(G2.drainFx(s)).some(f => f.type === 'epicExpire' && f.died));
  assert.strictEqual(G2.occupied(s, 'L0.C3'), true);
  assert.deepStrictEqual(Array.from(G2.figuresAt(s, 'L0.C3', 1)), []);
});

test('sword: mines and items on the way and on the target node', () => {
  const G2 = load();
  // a mine on the target node stays armed (a figure stands on it); an item there is picked up after the strike
  const s = swordState(G2);
  s.mines = [{ owner: 1, node: 'L0.C3', until: 20, hidden: false }];
  s.items['L0.C3'] = { type: 'burst', readyAt: 1 };
  s.items['L0.C2'] = { type: 'shield', readyAt: 1 };
  assert.ok(G2.move(s, 0, 'L0.C3'));
  assert.deepStrictEqual([s.players[0].hp, s.players[0].burst, s.players[0].shield, s.players[1].hp], [5, 3, true, 3]);
  assert.strictEqual(s.mines.length, 1, 'still armed');
  assert.deepStrictEqual(plain(G2.drainFx(s)).map(f => f.type), ['swordHit']);
  // a mine on the way stops the move before the target: no strike, the strike stays available
  const s2 = swordState(G2);
  s2.mines = [{ owner: 2, node: 'L0.C2', until: 20, hidden: true }];
  assert.ok(G2.move(s2, 0, 'L0.C3'));
  assert.deepStrictEqual([s2.players[0].node, s2.players[0].hp, s2.players[1].hp, s2.struck, s2.actions], ['L0.C2', 4, 5, false, 5]);
  assert.strictEqual(G2.strikeTargets(s2, 0)['L0.C3'], 1, 'one more step strikes');
});

test('sword: a killing strike ends the game; state survives a JSON round trip', () => {
  const G2 = load();
  const s = swordState(G2);
  s.players[2].alive = false; s.players[3].alive = false;
  s.players[1].hp = 2;
  const c = JSON.parse(JSON.stringify(s));
  c.map = s.map;
  assert.ok(G2.move(c, 0, 'L0.C3'));
  assert.strictEqual(c.players[1].alive, false);
  assert.strictEqual(c.over, 'win');
  assert.strictEqual(G2.move(c, 0, 'L0.C4'), false, 'over');
  // after the winning strike nothing more runs: no pickup, no step-off
  const s2 = swordState(G2);
  s2.players[2].alive = false; s2.players[3].alive = false;
  s2.players[1].hp = 2;
  s2.epics = [epicEntry('L0.C3', 'weapon', 'silver')];
  assert.ok(G2.move(s2, 0, 'L0.C3'));
  assert.strictEqual(s2.over, 'win');
  assert.deepStrictEqual([s2.players[0].node, s2.players[0].epic.cat, s2.epics.length], ['L0.C3', 'sword', 1]);
  assert.deepStrictEqual(plain(G2.drainFx(s2)).map(f => f.type), ['swordHit']);
  // multiplayer: the last other figure falls to an in-place strike
  const m = mineState(G2);
  m.round = 15; m.players[2].alive = false; m.players[3].alive = false;
  m.players[1].node = 'L0.P'; m.players[1].hp = 1;
  G2.giveEpic(m, 0, { cat: 'sword', tier: 'gold' });
  assert.ok(G2.swordStrike(m, 0, 1));
  assert.deepStrictEqual([m.over, m.winner], ['end', 0]);
});

test('bot: values the sword, strikes in reach (prefers a kill), strikes in place', () => {
  const G2 = load();
  const w = G2.BOT_WEIGHTS.hunter;
  assert.ok(G2.botEpicValue(w, { cat: 'sword', tier: 'gold' }, null) > 1);
  // P0 (bot, hunter) with a sword; P1 weak within 2 steps, P2 healthy and nearer
  const s = swordState(G2);
  s.players[0].isBot = true; s.players[0].profile = 'hunter';
  s.players[1].hp = 2;
  s.players[2].node = 'L0.O4';
  s.actions = 3;
  assert.deepStrictEqual(plain(G2.botAction(s, 0)), { type: 'move', to: 'L0.C3' }, 'the kill');
  assert.ok(G2.move(s, 0, 'L0.C3'));
  assert.strictEqual(s.players[1].alive, false);
  // in place: P1 shares the node, actions 1 (no shot possible)
  const s2 = swordState(G2);
  s2.players[0].profile = 'rusher';
  s2.players[0].node = 'L0.C3';
  s2.actions = 1; s2.players[1].hp = 2;
  assert.deepStrictEqual(plain(G2.botAction(s2, 0)), { type: 'strike', target: 1 });
  // the danger of a sword holder next to us is counted
  const sh = { weapon: false, burst: 0, shield: false, free: 0, base: null };
  assert.ok(G2.botExpDmg(Object.assign({ sword: 1 }, sh), 2, 0, 0) > G2.botExpDmg(sh, 2, 0, 0));
  assert.ok(G2.botExpDmg(sh, 0, 0, 0) > 0, 'point-blank shots count');
});

// --- co-op (zombie survival) ---
// coopState: 4 human seats, no items / epics / mines, P0 L0.P, P1 R0.P, P2 L2.P, P3 R2.P, round 5, P0 to act.
function coopState(G2) {
  const s = G2.newGame('ACTG', G2.makeRng(1), [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'coop' });
  s.items = {}; s.epics = []; s.mines = []; s.fx = []; s.drops = [];
  ['L0.P', 'R0.P', 'L2.P', 'R2.P'].forEach((n, i) => { s.players[i].node = n; });
  s.players.forEach(p => { p.weapon = false; p.burst = 0; p.shield = false; p.speed = []; p.hp = G2.MAX_HP; });
  s.round = 5; s.turn = 0; s.actions = 6; s.freeMoves = 0; s.shots = 0;
  return s;
}
function addZ(s, node, hp) {
  const id = s.nextZombie++;
  s.zombies.push({ id: id, node: node, hp: hp || 6 });
  return 'z' + id;
}
// a zombieSeed whose next draw rolls k (1..4) zombie steps
function stepSeed(G2, k) {
  for (let x = 1; ; x++) if (Math.floor(G2.makeRng(x)() * 4) + 1 === k) return x;
}
// run one zombie's action with k steps
function zAct(G2, s, tid, k) {
  s.zombieSeed = stepSeed(G2, k);
  G2.zombieAct(s, G2.zombieOf(s, tid));
  return plain(G2.drainFx(s));
}

test('coop: newGame fields; versus has none and no zombies', () => {
  const G2 = load();
  const c = G2.newGame('ACTG', G2.makeRng(7), null, { mode: 'coop' });
  assert.strictEqual(c.mode, 'coop');
  assert.deepStrictEqual(plain([c.zombies, c.drops, c.zphase, c.nextZombie]), [[], [], null, 1]);
  assert.deepStrictEqual(plain(c.stats), { kills: { 0: 0, 1: 0, 2: 0, 3: 0 }, zombiesKilled: 0, roundsSurvived: 0, deaths: {} });
  assert.strictEqual(typeof c.zombieSeed, 'number');
  const v = G2.newGame('ACTG', G2.makeRng(7));
  assert.strictEqual(v.mode, 'versus');
  for (const k of ['zombies', 'drops', 'zphase', 'stats', 'zombieSeed']) assert.ok(!(k in v), 'versus has no ' + k);
  // same seed: same starts, items, profiles, item / epic streams
  assert.deepStrictEqual(plain(c.players.map(p => [p.node, p.profile])), plain(v.players.map(p => [p.node, p.profile])));
  assert.deepStrictEqual(plain(c.items), plain(v.items));
  assert.deepStrictEqual([c.itemSeed, c.epicSeed], [v.itemSeed, v.epicSeed]);
  // a versus game never gets zombies, its round wraps without a phase
  const rng = G2.makeRng(3);
  for (let t = 0; t < 40; t++) { G2.rollActions(v, rng); G2.endTurn(v); }
  assert.strictEqual(v.round, 11);
  assert.ok(!('zombies' in v) && !('zphase' in v));
  assert.strictEqual(G2.canShoot(v, v.turn, 'z1'), false);
});

test('coop: spawn schedule and cap', () => {
  const G2 = load();
  const want = { 1: 0, 2: 0, 3: 4, 4: 1, 5: 1, 13: 1, 14: 2, 23: 2, 24: 3, 33: 3, 34: 4 };
  for (const r in want) assert.strictEqual(G2.zombieSpawnCount(+r), want[r], 'round ' + r);
  // play from round 1: none in rounds 1-2, four at the start of round 3, then one
  const s = G2.newGame('ACTG', G2.makeRng(11), [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'coop' });
  const rng = G2.makeRng(4);
  const counts = {};
  while (s.round <= 4) {
    counts[s.round] = s.zombies.length;
    G2.rollActions(s, rng); G2.endTurn(s);
  }
  counts[s.round] = s.zombies.length;
  assert.deepStrictEqual(counts, { 1: 0, 2: 0, 3: 4, 4: 5, 5: 6 });
  assert.deepStrictEqual(plain(s.zombies.map(z => z.id)), [1, 2, 3, 4, 5, 6], 'ids in spawn order');
  // cap 16
  const c = coopState(G2);
  for (let i = 0; i < 15; i++) addZ(c, 'L1.OP3' + i);
  c.round = 6; G2.spawnZombies(c);
  assert.strictEqual(c.zombies.length, 16);
  G2.spawnZombies(c);
  assert.strictEqual(c.zombies.length, 16, 'full board: no spawn');
});

test('coop: spawn nodes are empty, no item slot, >= 3 steps from every living player, seeded', () => {
  const G2 = load();
  for (let seed = 1; seed <= 30; seed++) {
    const s = G2.newGame('ACTG', G2.makeRng(seed), null, { mode: 'coop' });
    s.players[seed % 4].alive = false;   // a dead player does not count
    s.round = 3;
    addZ(s, 'L1.C2');
    G2.spawnZombies(s);
    const fx = plain(G2.drainFx(s)).filter(f => f.type === 'zombieSpawn');
    assert.strictEqual(fx.length, 4);
    const nodes = fx.map(f => f.node);
    assert.strictEqual(new Set(nodes.concat('L1.C2')).size, 5, 'distinct, not on a zombie');
    for (const n of nodes) {
      assert.ok(!(n in s.items), n + ' is no item slot');
      for (const p of s.players) {
        if (!p.alive) continue;
        assert.notStrictEqual(p.node, n);
        assert.ok(G2.distances(s.map, p.node)[n] >= 3, n + ' far enough');
      }
    }
    // same seed, same nodes
    const t = G2.newGame('ACTG', G2.makeRng(seed), null, { mode: 'coop' });
    t.players[seed % 4].alive = false; t.round = 3; addZ(t, 'L1.C2');
    G2.spawnZombies(t);
    assert.deepStrictEqual(plain(t.zombies), plain(s.zombies));
  }
  // no node qualifies: the spawns are skipped
  const s = coopState(G2);
  for (const id in s.map.nodes) s.items[id] = { type: 'heal', readyAt: 99 };
  s.round = 3; G2.spawnZombies(s);
  assert.strictEqual(s.zombies.length, 0);
});

test('coop: zombie heads for the nearest living player (ties: lowest seat), walks its steps', () => {
  const G2 = load();
  const s = coopState(G2);
  const z = addZ(s, 'L0.C5');   // 2 steps from P0 (L0.P)
  let fx = zAct(G2, s, z, 1);
  assert.deepStrictEqual(fx, [{ type: 'zombieMove', id: 1, path: ['L0.C5', 'L0.O5'], steps: 1, target: 0 }]);
  assert.strictEqual(G2.zombieOf(s, z).node, 'L0.O5');
  assert.strictEqual(s.players[0].hp, 5);
  // tie at distance 1: seat 0 before seat 1 (either way round)
  for (const [a, b] of [['L0.O5', 'L0.C4'], ['L0.C4', 'L0.O5']]) {
    const t = coopState(G2);
    t.players[0].node = a; t.players[1].node = b;
    const tz = addZ(t, 'L0.C5');
    assert.strictEqual(zAct(G2, t, tz, 1)[0].target, 0);
  }
  // a dead player is no target
  const d = coopState(G2);
  d.players[0].alive = false;
  const dz = addZ(d, 'L0.C5');
  const f2 = zAct(G2, d, dz, 1)[0];
  assert.notStrictEqual(f2.target, 0);
  assert.deepStrictEqual(plain(f2.path), plain(G2.shortestPath(d.map, 'L0.C5', d.players[f2.target].node)).slice(0, 2));
});

test('coop: steps left after reaching the player are 1-damage attacks; the zombie stays on that node', () => {
  const G2 = load();
  const s = coopState(G2);
  const z = addZ(s, 'L0.C5');
  const fx = zAct(G2, s, z, 4);   // 2 steps walked, 2 attacks
  assert.deepStrictEqual(fx.map(f => f.type), ['zombieMove', 'zombieHit', 'zombieHit']);
  assert.deepStrictEqual(plain(fx[0].path), ['L0.C5', 'L0.O5', 'L0.P']);
  assert.deepStrictEqual(fx[1], { type: 'zombieHit', id: 1, pid: 0, damage: 1, shielded: false, killed: false });
  assert.strictEqual(s.players[0].hp, 3);
  assert.strictEqual(G2.zombieOf(s, z).node, 'L0.P', 'shares the player node');
  // exact reach: no attack
  const e = coopState(G2);
  const ez = addZ(e, 'L0.C5');
  assert.deepStrictEqual(zAct(G2, e, ez, 2).map(f => f.type), ['zombieMove']);
  assert.strictEqual(e.players[0].hp, 5);
  // starts on the player: every step is an attack
  const o = coopState(G2);
  const oz = addZ(o, 'L0.P');
  const of = zAct(G2, o, oz, 3);
  assert.deepStrictEqual(plain(of[0].path), ['L0.P']);
  assert.strictEqual(of.filter(f => f.type === 'zombieHit').length, 3);
  assert.strictEqual(o.players[0].hp, 2);
  // the player walked away: walk again, then attack with the rest
  const w = coopState(G2);
  const wz = addZ(w, 'L0.P');
  w.players[0].node = 'L0.C5';
  const wf = zAct(G2, w, wz, 3);
  assert.deepStrictEqual(plain(wf[0].path), ['L0.P', 'L0.O5', 'L0.C5']);
  assert.strictEqual(w.players[0].hp, 4);
  // attacks stop when the victim dies
  const k = coopState(G2);
  k.players[0].hp = 2;
  const kz = addZ(k, 'L0.P');
  const kf = zAct(G2, k, kz, 4);
  assert.deepStrictEqual(kf.filter(f => f.type === 'zombieHit').map(f => f.killed), [false, true]);
  assert.strictEqual(k.players[0].alive, false);
  assert.strictEqual(k.stats.deaths[0], 5);
  // zombies ignore items on the way
  const it = coopState(G2);
  it.items['L0.O5'] = { type: 'heal', readyAt: 1 };
  const iz = addZ(it, 'L0.C5');
  zAct(G2, it, iz, 1);
  assert.strictEqual(G2.itemAt(it, 'L0.O5'), 'heal');
});

test('coop: shields absorb zombie attacks one at a time', () => {
  const G2 = load();
  const s = coopState(G2);
  s.players[0].shield = true;
  const z = addZ(s, 'L0.P');
  const fx = zAct(G2, s, z, 4);
  assert.deepStrictEqual(fx.filter(f => f.type === 'zombieHit').map(f => [f.damage, f.shielded]), [[0, true], [1, false], [1, false], [1, false]]);
  assert.deepStrictEqual([s.players[0].hp, s.players[0].shield], [2, false]);
  // silver shield epic: 3 absorbs, then the normal shield, then damage
  const e = coopState(G2);
  e.players[0].shield = true;
  G2.giveEpic(e, 0, { cat: 'shield', tier: 'silver' });
  const ez = addZ(e, 'L0.P');
  const ef = zAct(G2, e, ez, 4);
  assert.deepStrictEqual(ef.map(f => f.type), ['zombieMove', 'epicAbsorb', 'zombieHit', 'epicAbsorb', 'zombieHit',
    'epicAbsorb', 'epicExpire', 'zombieHit', 'zombieHit']);
  assert.deepStrictEqual([e.players[0].hp, e.players[0].shield, e.players[0].epic], [5, false, null]);
});

test('coop: zombies set off player mines (1 damage, stop); mines never hurt players', () => {
  const G2 = load();
  const s = coopState(G2);
  s.mines.push({ owner: 2, node: 'L0.O5', until: 99, hidden: true });
  const z = addZ(s, 'L0.C5');
  const fx = zAct(G2, s, z, 4);
  assert.deepStrictEqual(fx, [
    { type: 'zombieMove', id: 1, path: ['L0.C5', 'L0.O5'], steps: 4, target: 0 },
    { type: 'zombieMine', id: 1, owner: 2, node: 'L0.O5', damage: 1, hidden: true }]);
  assert.deepStrictEqual([G2.zombieOf(s, z).node, G2.zombieOf(s, z).hp, s.mines.length, s.players[0].hp], ['L0.O5', 5, 0, 5]);
  // I2: mine on player's own node is exempt — zombie passes through and attacks
  const o = coopState(G2);
  o.mines.push({ owner: 0, node: 'L0.P', until: 99, hidden: false });
  const oz = addZ(o, 'L0.C5');
  // zombie walks 2 steps (C5→O5→P), no mine stop (player on mine's node), 2 attack steps
  assert.deepStrictEqual(zAct(G2, o, oz, 4).map(f => f.type), ['zombieMove', 'zombieHit', 'zombieHit']);
  assert.strictEqual(o.players[0].hp, 3, 'P0 hit twice');
  assert.strictEqual(o.mines.length, 1, 'mine stays (never triggered)');
  // a mine kill counts for its owner, the zombie drops an item
  const k = coopState(G2);
  k.mines.push({ owner: 3, node: 'L0.O5', until: 99, hidden: false });
  const kz = addZ(k, 'L0.C5', 1);
  const kf = zAct(G2, k, kz, 2);
  assert.deepStrictEqual(kf.map(f => f.type), ['zombieMove', 'zombieMine', 'zombieDie']);
  assert.strictEqual(kf[2].by, 3);
  assert.deepStrictEqual([k.zombies.length, k.stats.kills[3], k.stats.zombiesKilled], [0, 1, 1]);
  // a player walks over another player's mine: nothing happens
  const p = coopState(G2);
  p.mines.push({ owner: 1, node: 'L0.O5', until: 99, hidden: false });
  assert.ok(G2.move(p, 0, 'L0.C5'));
  assert.deepStrictEqual([p.players[0].node, p.players[0].hp, p.mines.length, p.actions], ['L0.C5', 5, 1, 4]);
});

test('coop: friendly fire is off (shots, sword, hit chance)', () => {
  const G2 = load();
  const s = coopState(G2);
  s.players[1].node = 'L0.C5';   // 2 steps from P0
  assert.strictEqual(G2.canShoot(s, 0, 1), false);
  assert.strictEqual(G2.shoot(s, 0, 1, () => 0.99), null);
  assert.strictEqual(G2.hitChance(s, 0, 1), 0);
  assert.strictEqual(s.actions, 6);
  G2.giveEpic(s, 0, { cat: 'sword', tier: 'gold' });
  assert.deepStrictEqual(plain(G2.strikeTargets(s, 0)), {});
  assert.strictEqual(G2.reachable(s, 0)['L0.C5'], undefined, 'players never share a node');
  assert.strictEqual(G2.canSwordStrike(s, 0, 1), false);
  assert.strictEqual(G2.swordStrike(s, 0, 1), null);
});

test('coop: shots at zombies (no defence bonus, burst, G base, kill, drop)', () => {
  const G2 = load();
  const s = coopState(G2);
  s.players[0].node = 'L0.C1';
  const z = addZ(s, 'L0.B');   // an A base: no def for zombies
  assert.strictEqual(G2.hitChance(s, 0, z), 5 / 6);
  assert.ok(G2.canShoot(s, 0, z));
  assert.strictEqual(G2.canShoot(s, 0, 'z99'), false);
  let r = G2.shoot(s, 0, z, () => 0.2);   // roll 2 > dist 1
  assert.deepStrictEqual(plain(r), { roll: 2, hit: true, damage: 1, burst: false, shielded: false, epicBurst: false, epicShield: false, killed: false });
  assert.strictEqual(G2.zombieOf(s, z).hp, 5);
  s.players[0].burst = 3;
  r = G2.shoot(s, 0, z, () => 0.2);
  assert.deepStrictEqual([r.damage, r.burst, s.players[0].burst, G2.zombieOf(s, z).hp], [2, true, 2, 3]);
  s.actions = 6;
  r = G2.shoot(s, 0, z, () => 0.0);   // roll 1: miss
  assert.deepStrictEqual([r.hit, G2.zombieOf(s, z).hp], [false, 3]);
  // the kill: zombieDie with a drop on its node, kill credited
  G2.zombieOf(s, z).hp = 2;
  G2.drainFx(s);
  r = G2.shoot(s, 0, z, () => 0.99);
  assert.strictEqual(r.killed, true);
  const fx = plain(G2.drainFx(s));
  assert.deepStrictEqual(fx.map(f => f.type), ['zombieDie']);
  assert.deepStrictEqual([fx[0].id, fx[0].node, fx[0].by], [1, 'L0.B', 0]);
  assert.ok(Array.from(G2.DROP_TYPES).includes(fx[0].drop));
  assert.deepStrictEqual(plain(s.drops), [{ node: 'L0.B', type: fx[0].drop, round: 5 }]);
  assert.deepStrictEqual([s.zombies.length, s.stats.kills[0], s.stats.zombiesKilled], [0, 1, 1]);
  assert.strictEqual(G2.canShoot(s, 0, z), false, 'a dead zombie is no target');
  // G base doubles the base damage
  const g = coopState(G2);
  g.players[0].node = 'L3.B';   // G
  const gz = addZ(g, 'L3.C1');
  assert.strictEqual(G2.shoot(g, 0, gz, () => 0.99).damage, 2);
});

test('coop: sword strikes onto a zombie node and in place; a plain move onto a zombie node', () => {
  const G2 = load();
  const s = coopState(G2);
  s.players[0].node = 'L0.C1';
  const z = addZ(s, 'L0.C3');   // 2 steps
  // no sword: walking onto the zombie's node is a plain move
  const p = plain(s);
  assert.strictEqual(G2.reachable(p, 0)['L0.C3'], 2);
  assert.ok(G2.move(p, 0, 'L0.C3'));
  assert.deepStrictEqual([p.zombies[0].hp, p.players[0].node], [6, 'L0.C3']);
  G2.giveEpic(s, 0, { cat: 'sword', tier: 'gold' });
  assert.deepStrictEqual(plain(G2.strikeTargets(s, 0)), { 'L0.C3': 2 });
  assert.strictEqual(G2.strikeVictim(s, 0, 'L0.C3'), z);
  assert.deepStrictEqual(plain(G2.walkedPath(s, 0, 'L0.C3')), ['L0.C1', 'L0.C2', 'L0.C3']);
  assert.ok(G2.move(s, 0, 'L0.C3'));
  assert.deepStrictEqual(plain(G2.drainFx(s)), [{ type: 'swordHit', pid: 0, target: z, damage: 2, shielded: false }]);
  assert.deepStrictEqual([G2.zombieOf(s, z).hp, s.players[0].node, s.actions, s.struck], [4, 'L0.C3', 4, true]);
  assert.strictEqual(G2.swordStrike(s, 0, z), null, 'one strike per turn');
  s.struck = false;
  assert.ok(G2.canSwordStrike(s, 0, z));
  G2.zombieOf(s, z).hp = 2;
  // force 'heal' drop (not usable at max hp) so I3 doesn't emit dropPick here
  for (let x = 1; ; x++) if (G2.DROP_TYPES[Math.floor(G2.makeRng(x)() * 6)] === 'heal') { s.zombieSeed = x; break; }
  assert.ok(G2.swordStrike(s, 0, z));
  assert.deepStrictEqual(plain(G2.drainFx(s)).map(f => f.type), ['swordHit', 'zombieDie']);
  assert.strictEqual(s.actions, 3);
  // a strike move that kills: the drop on that node is taken at once (if usable)
  const k = coopState(G2);
  k.players[0].node = 'L0.C1'; k.players[0].hp = 3;
  G2.giveEpic(k, 0, { cat: 'sword', tier: 'gold' });
  addZ(k, 'L0.C3', 2);
  // find a zombieSeed whose drop draw is 'heal'
  for (let x = 1; ; x++) if (G2.DROP_TYPES[Math.floor(G2.makeRng(x)() * 6)] === 'heal') { k.zombieSeed = x; break; }
  assert.ok(G2.move(k, 0, 'L0.C3'));
  assert.deepStrictEqual(plain(G2.drainFx(k)).map(f => f.type), ['swordHit', 'zombieDie', 'dropPick']);
  assert.deepStrictEqual([k.players[0].hp, k.drops.length], [4, 0]);
});

test('coop: drops are picked up like slot items, usable ones only, never respawn', () => {
  const G2 = load();
  const s = coopState(G2);
  s.players[0].weapon = true;
  s.drops = [{ node: 'L0.C5', type: 'weapon' }, { node: 'L0.C5', type: 'burst' }, { node: 'L0.O5', type: 'shield' }];
  assert.deepStrictEqual(plain(G2.dropsAt(s, 'L0.C5')), ['weapon', 'burst']);
  assert.ok(G2.move(s, 0, 'L0.C5'));   // passes L0.O5
  assert.deepStrictEqual(plain(G2.drainFx(s)), [
    { type: 'dropPick', pid: 0, node: 'L0.O5', item: 'shield' },
    { type: 'dropPick', pid: 0, node: 'L0.C5', item: 'burst' }]);
  assert.deepStrictEqual([s.players[0].shield, s.players[0].burst], [true, 3]);
  assert.deepStrictEqual(plain(s.drops), [{ node: 'L0.C5', type: 'weapon' }], 'the unusable weapon stays');
  // speed drop: a free move at once
  s.drops.push({ node: 'L0.C4', type: 'speed' });
  assert.ok(G2.move(s, 0, 'L0.C4'));
  assert.deepStrictEqual([s.freeMoves, s.players[0].speed.length], [1, 1]);
  // a picked-up drop is gone for good
  for (let r = 0; r < 8; r++) { s.round++; }
  assert.deepStrictEqual(plain(G2.dropsAt(s, 'L0.O5')), []);
  // a weapon drop does not count as a slot weapon (the board keeps its slot weapons)
  const w = coopState(G2);
  w.drops = [{ node: 'L0.O5', type: 'weapon' }];
  assert.ok(G2.move(w, 0, 'L0.O5'));
  assert.strictEqual(w.players[0].weapon, true);
});

test('coop: zombie phase after the last living player, stepwise API, round start spawns', () => {
  const G2 = load();
  const s = coopState(G2);
  s.players[3].alive = false;   // seat 2 is the last living one
  s.round = 2;
  const a = addZ(s, 'L1.C2'), b = addZ(s, 'R1.C2');
  G2.endTurn(s, { zombieSteps: true });
  assert.deepStrictEqual([s.turn, s.zphase], [1, null], 'no phase between players');
  G2.endTurn(s, { zombieSteps: true });
  assert.strictEqual(s.turn, 2);
  G2.drainFx(s);
  G2.endTurn(s, { zombieSteps: true });
  assert.deepStrictEqual(plain(s.zphase), { queue: [1, 2] });
  assert.deepStrictEqual([s.turn, s.round, s.actions, G2.inZombiePhase(s)], [2, 2, 0, true]);
  assert.deepStrictEqual(plain(G2.drainFx(s)), [{ type: 'zombiePhase', round: 2, queue: [1, 2] }]);
  assert.deepStrictEqual(plain(G2.botAction(s, 2)), { type: 'end' });
  // one zombie per call, then one call that starts the next round
  assert.ok(G2.zombieStep(s));
  assert.deepStrictEqual(plain(G2.drainFx(s)).map(f => f.type + (f.id || '')), ['zombieMove1']);
  // JSON round trip mid-phase: both copies end the same
  const copy = plain(s);
  assert.ok(G2.zombieStep(s));
  assert.ok(G2.zombieStep(copy));
  assert.ok(G2.inZombiePhase(s));
  assert.ok(G2.zombieStep(s));
  assert.ok(G2.zombieStep(copy));
  assert.deepStrictEqual(plain(copy), plain(s));
  assert.strictEqual(G2.zombieStep(s), false);
  assert.deepStrictEqual([s.round, s.turn, s.zphase, s.stats.roundsSurvived], [3, 0, null, 2]);
  const fx = plain(G2.drainFx(s));
  assert.deepStrictEqual(fx.filter(f => f.type === 'zombieMove').map(f => f.id), [2]);
  assert.strictEqual(fx.filter(f => f.type === 'zombieSpawn').length, 4, 'round 3 wave');
  // without opts endTurn runs the whole phase
  const t = coopState(G2);
  t.turn = 3; addZ(t, 'L1.C2');
  G2.endTurn(t);
  assert.deepStrictEqual([t.round, t.turn, t.zphase], [6, 0, null]);
  assert.strictEqual(t.zombies.length, 2, 'one old + 1 spawned in round 6');
  // a zombie killed earlier in the phase is skipped
  const u = coopState(G2);
  u.turn = 3; addZ(u, 'L1.C2'); addZ(u, 'R1.C2');
  G2.endTurn(u, { zombieSteps: true });
  u.zombies.shift();
  assert.ok(G2.zombieStep(u));
  assert.deepStrictEqual(plain(G2.drainFx(u)).filter(f => f.type === 'zombieMove').map(f => f.id), [2]);
});

test('coop: game over when every player is dead, with stats', () => {
  const G2 = load();
  const s = coopState(G2);
  s.round = 9;
  s.players[1].alive = false; s.players[2].alive = false; s.stats.deaths = { 1: 7, 2: 8 };
  s.players[0].hp = 1; s.players[3].hp = 1;
  s.stats.kills[0] = 3; s.stats.zombiesKilled = 3; s.stats.roundsSurvived = 8;
  addZ(s, 'L0.P'); addZ(s, 'R2.P');
  s.turn = 3;
  G2.endTurn(s, { zombieSteps: true });
  // each zombie starts on its player's node: its first step already kills (hp 1)
  assert.ok(G2.zombieStep(s));
  assert.strictEqual(s.over, null, 'one player is still alive');
  assert.ok(G2.zombieStep(s));
  assert.deepStrictEqual([s.over, s.winner, s.zphase], ['end', null, null]);
  assert.deepStrictEqual(plain(s.stats), { kills: { 0: 3, 1: 0, 2: 0, 3: 0 }, zombiesKilled: 3, roundsSurvived: 8, deaths: { 0: 9, 1: 7, 2: 8, 3: 9 } });
  assert.strictEqual(G2.zombieStep(s), false);
  const r0 = s.round;
  G2.endTurn(s);
  assert.strictEqual(s.round, r0, 'over: endTurn is a no-op');
});

test('coop: over when no living human remains (bots alive); a game without humans plays on until all are dead', () => {
  const G2 = load();
  const mk = humans => {
    const s = coopState(G2);
    s.players.forEach((p, i) => { p.human = humans[i]; p.isBot = !humans[i]; });
    s.players[0].hp = 1;
    addZ(s, 'L0.P');
    s.turn = 3;
    G2.endTurn(s, { zombieSteps: true });
    assert.ok(G2.zombieStep(s));
    assert.strictEqual(s.players[0].alive, false);
    return s;
  };
  const a = mk([true, false, false, false]);
  assert.deepStrictEqual([a.over, a.winner, a.zphase], ['end', null, null]);
  assert.ok(a.players.slice(1).every(p => p.alive), 'bots still alive');
  const b = mk([false, false, false, false]);
  assert.strictEqual(b.over, null, 'no humans: bots play on');
  const c = mk([true, true, false, false]);
  assert.strictEqual(c.over, null, 'P1 (human) still alive');
});

function coopGame(G2, seed, rounds) {
  const rng = G2.makeRng(seed);
  const s = G2.newGame('ACTG', rng, [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'coop' });
  s.players.forEach((p, i) => { p.profile = G2.PROFILES[i]; });
  const acts = [];
  while (s.over === null && s.round <= rounds) {
    G2.rollActions(s, rng);
    for (const a of playBotTurn(G2, s, rng)) acts.push(a);
    G2.endTurn(s);
  }
  return { s, acts };
}

test('coop: deterministic per seed; a JSON round trip mid-game plays on the same', () => {
  const G2 = load();
  const a = coopGame(G2, 21, 12), b = coopGame(G2, 21, 12);
  assert.deepStrictEqual(plain(a.s), plain(b.s));
  assert.ok(a.s.zombies.length + a.s.stats.zombiesKilled > 4);
  // round trip: continue the original and a JSON copy with equal rngs
  const s = coopGame(G2, 22, 6).s, c = plain(s);
  for (const st of [s, c]) {
    const rng = G2.makeRng(99);
    while (st.over === null && st.round <= 10) { G2.rollActions(st, rng); playBotTurn(G2, st, rng); G2.endTurn(st); }
  }
  assert.deepStrictEqual(plain(c), plain(s));
});

test('coop bots: shoot zombies, never allies; value drops; keep out of zombie reach', () => {
  const G2 = load();
  // fuzz: 8 short games, every shot / strike targets a zombie
  for (let seed = 30; seed < 38; seed++) {
    const { acts } = coopGame(G2, seed, 14);
    for (const a of acts) if (a.type === 'shoot' || a.type === 'strike') assert.ok(G2.isZombieId(a.target), 'target ' + a.target);
    assert.ok(acts.some(a => a.type === 'shoot'), 'bots do shoot');
  }
  // a zombie in range: shoot it
  const s = coopState(G2);
  s.players[0].isBot = true; s.players[0].profile = 'sniper';
  s.players[0].node = 'L0.C1';
  addZ(s, 'L0.C3');
  assert.strictEqual(G2.botAction(s, 0).type, 'shoot');
  assert.strictEqual(G2.botAction(s, 0).target, 'z1');
  // a drop in reach, no zombie: go and take it
  const d = coopState(G2);
  d.players[0].profile = 'hunter';
  d.drops = [{ node: 'L0.C4', type: 'weapon' }];
  d.actions = 3;
  assert.deepStrictEqual(plain(G2.botAction(d, 0)), { type: 'move', to: 'L0.C4' });
  // a wounded ally within cheap reach: end the turn near it (no ally term when it is unhurt)
  for (const [hp, near] of [[1, true], [5, false]]) {
    const a = coopState(G2);
    a.players[0].profile = 'hunter';
    a.players[1].node = 'L0.C1'; a.players[1].hp = hp;
    a.actions = 2;
    const act = plain(G2.botAction(a, 0));
    const end = act.type === 'move' ? act.to : 'L0.P';
    assert.strictEqual(G2.distances(a.map, 'L0.C1')[end] <= 3, near, 'hp ' + hp + ': ' + JSON.stringify(act));
  }
  // expected zombie damage: 1d4 - distance, absorbs subtracted
  assert.deepStrictEqual([G2.botZombieDmg(0, 0), G2.botZombieDmg(1, 0), G2.botZombieDmg(3, 0), G2.botZombieDmg(4, 0), G2.botZombieDmg(1, 1)], [2.5, 1.5, 0.25, 0, 0.75]);
  // a cautious bot next to a zombie with no shot to make (1 action) ends its turn (nearly) out of reach
  const c = coopState(G2);
  c.players[0].profile = 'cautious';
  c.players[0].node = 'L0.C5';
  addZ(c, 'L0.C4', 6);
  c.actions = 1; c.freeMoves = 4;
  playBotTurn(G2, c, G2.makeRng(1));
  // (it may trade a 1-in-4 chance of one hit for a good base: distance 3 = 0.25 expected damage)
  assert.ok(G2.distances(c.map, 'L0.C4')[c.players[0].node] >= 3, 'ended at ' + c.players[0].node);
});

// --- Fix round: I1, I2, I3, item4 ---

test('I1: player actions refused during zombie phase; endTurn is a no-op', () => {
  const G2 = load();
  const s = coopState(G2);
  // start a paced phase
  s.turn = 3; addZ(s, 'L1.C2');
  G2.endTurn(s, { zombieSteps: true });
  assert.ok(G2.inZombiePhase(s), 'phase pending');
  // rollActions must not change state
  const beforeActions = s.actions;
  G2.rollActions(s, G2.makeRng(1));
  assert.strictEqual(s.actions, beforeActions, 'rollActions no-op during phase');
  // move refused
  assert.strictEqual(G2.move(s, 0, 'L0.C5'), false, 'move refused during phase');
  // canShoot false
  s.players[0].node = 'L0.C1'; addZ(s, 'L0.C3');
  assert.strictEqual(G2.canShoot(s, 0, 'z2'), false, 'canShoot false during phase');
  // jump refused (actions=0 already, but zphase guard runs first)
  s.actions = 6; G2.giveEpic(s, 0, { cat: 'jump', tier: 'gold' });
  assert.deepStrictEqual(plain(G2.jumpTargets(s, 0)), [], 'jumpTargets empty during phase');
  s.actions = 0;
  // canPlaceMine false
  s.players[0].mines = 2;
  assert.strictEqual(G2.canPlaceMine(s, 0), false, 'canPlaceMine false during phase');
  // canSwordStrike false
  G2.giveEpic(s, 0, { cat: 'sword', tier: 'gold' });
  s.players[0].node = s.zombies[0].node = 'L0.P';   // co-locate
  assert.strictEqual(G2.canSwordStrike(s, 0, 'z1'), false, 'canSwordStrike false during phase');
  // endTurn is a no-op (phase still pending after the call)
  G2.endTurn(s);
  assert.ok(G2.inZombiePhase(s), 'phase still pending after endTurn no-op');
});

test('I2: mine exempt for zombie when living player stands on that node; bot skips mine-on-stay', () => {
  const G2 = load();
  // zombie walks to player on mine's node: mine does NOT trigger
  const s = coopState(G2);
  s.mines.push({ owner: 0, node: 'L0.P', until: 99, hidden: false });
  const z = addZ(s, 'L0.C5');
  // 4 steps, dist=2 → 2 attack steps (no mine stop)
  const fx = zAct(G2, s, z, 4);
  assert.deepStrictEqual(fx.map(f => f.type), ['zombieMove', 'zombieHit', 'zombieHit']);
  assert.strictEqual(s.players[0].hp, 3, 'attacked twice');
  assert.strictEqual(s.mines.length, 1, 'mine stays');
  // mine on an empty node STILL triggers normally
  const e = coopState(G2);
  e.mines.push({ owner: 0, node: 'L0.O5', until: 99, hidden: false });  // L0.O5 has no player
  const ez = addZ(e, 'L0.C5');
  const efx = zAct(G2, e, ez, 4);
  assert.ok(efx.some(f => f.type === 'zombieMine'), 'mine on empty node triggers');
  assert.strictEqual(e.mines.length, 0, 'mine consumed');
  // bot: in coop, only place mine when planning to move off (spare + act=move)
  const b = coopState(G2);
  b.players[0].profile = 'cautious'; b.players[0].mines = 2;
  addZ(b, 'L0.C4');   // zombie 1 step away from L0.P
  b.actions = 7;
  // with no good move, bot ends → spare but act=end → no mine
  const noMoveAct = G2.botAction(b, 0);
  // Regardless of whether mine is chosen, verify bots never stand-mine into the zombie
  for (let i = 0; i < 20; i++) {
    const r = G2.botAction(b, 0);
    if (r.type === 'mine') {
      // the NEXT action should be a move (not 'end')
      G2.placeMine(b, 0);
      const next = G2.botAction(b, 0);
      assert.ok(next.type === 'move', 'bot moves after placing mine in coop');
      break;
    }
  }
});

test('I3: zombie drop goes to standing player on zombie death; fx dropPick', () => {
  const G2 = load();
  const s = coopState(G2);
  // P0 at L0.P, zombie killed at L0.P by a shot
  s.players[0].node = 'L0.P'; s.players[0].hp = 3;
  const z = addZ(s, 'L0.P', 1);
  // force 'heal' drop (usable: hp=3 < 5)
  for (let x = 1; ; x++) if (G2.DROP_TYPES[Math.floor(G2.makeRng(x)() * 6)] === 'heal') { s.zombieSeed = x; break; }
  s.players[0].node = 'L0.C1';
  G2.shoot(s, 0, z, () => 0.99);
  // zombie died at L0.P; P0 is NOT at L0.P (at L0.C1) → drop stays on node
  s.players[0].node = 'L0.P';
  // reset and test with P0 on the death node
  const s2 = coopState(G2);
  s2.players[0].node = 'L0.P'; s2.players[0].hp = 3;
  const z2 = addZ(s2, 'L0.P', 1);
  for (let x = 1; ; x++) if (G2.DROP_TYPES[Math.floor(G2.makeRng(x)() * 6)] === 'heal') { s2.zombieSeed = x; break; }
  G2.drainFx(s2);
  G2.hitZombie(s2, G2.zombieOf(s2, z2), 6, 0);
  const fx = plain(G2.drainFx(s2));
  assert.ok(fx.some(f => f.type === 'zombieDie'), 'zombieDie emitted');
  assert.ok(fx.some(f => f.type === 'dropPick'), 'I3: dropPick for standing player');
  assert.strictEqual(fx.find(f => f.type === 'dropPick').pid, 0);
  assert.strictEqual(s2.players[0].hp, 4, 'heal applied');
  assert.strictEqual(s2.drops.length, 0, 'drop consumed');
  // zombie killed at a node where NO player stands: drop stays
  const s3 = coopState(G2);
  const z3 = addZ(s3, 'L0.C5', 1);
  for (let x = 1; ; x++) if (G2.DROP_TYPES[Math.floor(G2.makeRng(x)() * 6)] === 'heal') { s3.zombieSeed = x; break; }
  G2.drainFx(s3);
  G2.hitZombie(s3, G2.zombieOf(s3, z3), 6, 0);
  assert.strictEqual(s3.drops.length, 1, 'drop stays on empty node');
  assert.ok(!plain(G2.drainFx(s3)).some(f => f.type === 'dropPick'), 'no dropPick on empty node');
});

test('item4: drops expire after 10 rounds (dropGone fx); spawns avoid mines and epics; strict zombie id', () => {
  const G2 = load();
  // drops expire
  const s = coopState(G2);
  s.drops = [{ node: 'L0.C5', type: 'burst', round: 5 }];
  s.round = 14;   // 5 + 10 - 1 = 14: not expired yet
  G2.expireDrops(s);
  assert.strictEqual(s.drops.length, 1, 'not expired at round 14');
  s.round = 15;   // 5 + 10 = 15: expired
  G2.expireDrops(s);
  assert.strictEqual(s.drops.length, 0, 'expired at round 15');
  const fx = plain(G2.drainFx(s));
  assert.deepStrictEqual(fx, [{ type: 'dropGone', node: 'L0.C5', item: 'burst' }]);
  // drops without round never expire
  const s2 = coopState(G2);
  s2.drops = [{ node: 'L0.C5', type: 'heal' }];
  s2.round = 100; G2.expireDrops(s2);
  assert.strictEqual(s2.drops.length, 1, 'no-round drop never expires');
  // spawns avoid mine nodes
  const sp = coopState(G2);
  sp.round = 10; sp.zombies = []; sp.nextZombie = 1;
  sp.mines.push({ owner: 0, node: 'L0.P', until: 99, hidden: false });
  G2.spawnZombies(sp);
  assert.ok(!sp.zombies.some(z => z.node === 'L0.P'), 'no spawn on mine node');
  // spawns avoid epic nodes
  const se = coopState(G2);
  se.round = 10; se.zombies = []; se.nextZombie = 1;
  se.epics = [{ node: 'L0.P', cat: 'weapon', tier: 'gold', landRound: 8, landed: true }];
  se.items = {};
  G2.spawnZombies(se);
  assert.ok(!se.zombies.some(z => z.node === 'L0.P'), 'no spawn on epic node');
  // strict zombie id: 'z0', 'z 1', 'Z1', 'z1x' are all invalid
  for (const bad of ['z0', 'z 1', 'Z1', 'z1x', '', 'z', '1']) {
    assert.strictEqual(G2.isZombieId(bad), false, 'bad id: ' + bad);
  }
  for (const good of ['z1', 'z9', 'z10', 'z999999999']) {
    assert.strictEqual(G2.isZombieId(good), true, 'good id: ' + good);
  }
  assert.strictEqual(G2.isZombieId('z1000000000'), false, '10-digit id rejected');
});

test('coop checkOver: a human seat marked left no longer keeps the game alive; others still do', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(3), [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: i < 2 })), { mode: 'coop' });
  s.players[1].alive = false;
  G2.checkOver(s);
  assert.strictEqual(s.over, null, 'human 0 alive');
  s.players[0].left = true;
  G2.checkOver(s);
  assert.strictEqual(s.over, 'end', 'only bots and a departed human alive');
  const u = G2.newGame('ACTG', G2.makeRng(3), [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: i < 2 })), { mode: 'coop' });
  u.players[0].left = true;
  G2.checkOver(u);
  assert.strictEqual(u.over, null, 'human 1 still alive');
});

// --- teams plan, Task 1: generic team concept (player.team, teamOf, sameTeam, aliveTeams) ---
// versus = teams of one (team = id), co-op = one team (0). Friendly-fire checks go through sameTeam;
// the generic tests below make P0 and P2 teammates on a versus state by hand.
function pairState(G2, sNode, tNode, mNode) {   // P0 on sNode, teammate P2 on mNode, enemy P1 on tNode
  const s = duel(G2, sNode, tNode);
  s.items = {}; s.epics = []; s.mines = []; s.fx = [];
  s.players[2].node = mNode;
  s.players[2].team = 0;
  return s;
}

test('teams: team field per mode, MODES exported', () => {
  const G2 = load();
  assert.deepStrictEqual(Array.from(G2.MODES), ['versus', 'coop', 'teams', 'infection', 'relay', 'boss']);
  const v = G2.newGame('ACTG', G2.makeRng(5));
  assert.deepStrictEqual(Array.from(v.players, p => p.team), [0, 1, 2, 3]);
  const c = G2.newGame('ACTG', G2.makeRng(5), null, { mode: 'coop' });
  assert.deepStrictEqual(Array.from(c.players, p => p.team), [0, 0, 0, 0]);
  const m = G2.newGame('ACTG', G2.makeRng(5), [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: i === 0 })));
  assert.deepStrictEqual(Array.from(m.players, p => p.team), [0, 1, 2, 3]);
  // the team field draws no rng: the next draws after newGame match a stream with the same draws
  const r1 = G2.makeRng(77), r2 = G2.makeRng(77);
  const a = G2.newGame('ACTG', r1), b = G2.newGame('ACTG', r2, null, { mode: 'coop' });
  assert.deepStrictEqual(plain(a.items), plain(b.items));
  assert.strictEqual(a.itemSeed, b.itemSeed);
  assert.deepStrictEqual([r1(), r1(), r1()], [r2(), r2(), r2()]);
});

test('teams: sameTeam / teamOf / aliveTeams', () => {
  const G2 = load();
  const v = G2.newGame('ACTG', G2.makeRng(5));
  assert.strictEqual(G2.sameTeam(v, 0, 0), true, 'a === b');
  assert.strictEqual(G2.sameTeam(v, 0, 1), false);
  for (const bad of ['z1', -1, null, undefined, 4, 1.5, '0', NaN]) {
    assert.strictEqual(G2.sameTeam(v, 0, bad), false, 'bad b: ' + String(bad));
    assert.strictEqual(G2.sameTeam(v, bad, 0), false, 'bad a: ' + String(bad));
  }
  v.players[2].team = 0;
  assert.strictEqual(G2.sameTeam(v, 0, 2), true);
  assert.strictEqual(G2.sameTeam(v, 2, 0), true);
  assert.deepStrictEqual(Array.from(G2.aliveTeams(v)), [0, 1, 3]);
  v.players[0].alive = false;
  assert.deepStrictEqual(Array.from(G2.aliveTeams(v)), [0, 1, 3], 'P2 still holds team 0');
  v.players[2].alive = false; v.players[3].alive = false;
  assert.deepStrictEqual(Array.from(G2.aliveTeams(v)), [1]);
  // fallback without team fields: pid in versus, 0 in co-op
  const old = G2.newGame('ACTG', G2.makeRng(5));
  old.players.forEach(p => { delete p.team; });
  assert.deepStrictEqual([0, 1, 2, 3].map(i => G2.teamOf(old, i)), [0, 1, 2, 3]);
  assert.strictEqual(G2.sameTeam(old, 0, 1), false);
  const oc = G2.newGame('ACTG', G2.makeRng(5), null, { mode: 'coop' });
  oc.players.forEach(p => { delete p.team; });
  assert.deepStrictEqual([0, 1, 2, 3].map(i => G2.teamOf(oc, i)), [0, 0, 0, 0]);
  assert.strictEqual(G2.sameTeam(oc, 0, 3), true);
  assert.strictEqual(G2.sameTeam(oc, 0, 'z1'), false, 'zombies are never teammates');
});

test('teams: friendly fire off (shot, hit chance, strike targets, reachable, in-place strike); enemies still valid', () => {
  const G2 = load();
  // shots: teammate P2 one step away (L0.O4), enemy P1 two (L0.C3)
  const s = pairState(G2, 'L0.C1', 'L0.C3', 'L0.O4');
  assert.ok(G2.distances(s.map, 'L0.C1')['L0.O4'] <= 3, 'teammate in range');
  assert.strictEqual(G2.canShoot(s, 0, 2), false);
  assert.strictEqual(G2.hitChance(s, 0, 2), 0);
  assert.strictEqual(G2.hitChanceFrom(s, 0, 'L0.C1', 2), 0);
  assert.strictEqual(G2.shoot(s, 0, 2, ROLL6), null);
  assert.strictEqual(s.players[2].hp, G2.MAX_HP);
  assert.strictEqual(G2.canShoot(s, 0, 1), true, 'enemy still a target');
  assert.ok(G2.hitChance(s, 0, 1) > 0);
  // same layout without the team link: P2 is a target again
  const u = pairState(G2, 'L0.C1', 'L0.C3', 'L0.O4');
  u.players[2].team = 2;
  assert.strictEqual(G2.canShoot(u, 0, 2), true);
  // strike moves: the teammate's node is never a strike target nor reachable
  const w = pairState(G2, 'L0.C1', 'L0.C3', 'L0.C5');
  G2.giveEpic(w, 0, { cat: 'sword', tier: 'gold' });
  const st = G2.strikeTargets(w, 0);
  assert.ok(st['L0.C3'] !== undefined, 'enemy node is a strike target');
  assert.strictEqual(st['L0.C5'], undefined, 'teammate node is not');
  const re = G2.reachable(w, 0);
  assert.ok(re['L0.C3'] !== undefined);
  assert.strictEqual(re['L0.C5'], undefined);
  assert.strictEqual(G2.move(w, 0, 'L0.C5'), false, 'cannot strike-move onto a teammate');
  // in-place strike: a teammate sharing the node is not a target, an enemy there is
  const x = pairState(G2, 'L0.C1', 'L0.C3', 'L0.C1');
  G2.giveEpic(x, 0, { cat: 'sword', tier: 'gold' });
  assert.strictEqual(G2.canSwordStrike(x, 0, 2), false);
  assert.strictEqual(G2.swordStrike(x, 0, 2), null);
  x.players[1].node = 'L0.C1';
  assert.strictEqual(G2.canSwordStrike(x, 0, 1), true);
  // co-op: players stay no targets (all team 0), zombies are
  const c = G2.newGame('ACTG', G2.makeRng(3), null, { mode: 'coop' });
  c.players[0].node = 'L0.C1'; c.players[1].node = 'L0.C3'; c.actions = 6;
  c.zombies = [{ id: 1, node: 'L0.C2', hp: 4 }];
  assert.strictEqual(G2.canShoot(c, 0, 1), false);
  assert.strictEqual(G2.hitChance(c, 0, 1), 0);
  assert.strictEqual(G2.canShoot(c, 0, 'z1'), true);
});

test('teams: teammate mines spare (normal and hidden), enemy mines hit', () => {
  const G2 = load();
  for (const hidden of [false, true]) {
    const s = mineState(G2);   // P0 L0.P, P1 R0.P, P2 L2.P, P3 R2.P; path L0.P -> L1.P crosses L0.C4
    s.players[2].team = 0;
    s.mines = [{ owner: 2, node: 'L0.C4', until: 8, hidden }];
    assert.strictEqual(G2.mineTrap(s, 0, 'L0.C4'), null, 'teammate mine, hidden=' + hidden);
    assert.deepStrictEqual(Array.from(G2.walkedPath(s, 0, 'L1.P')), Array.from(G2.shortestPath(s.map, 'L0.P', 'L1.P')));
    assert.ok(G2.move(s, 0, 'L1.P'));
    assert.strictEqual(s.players[0].node, 'L1.P');
    assert.strictEqual(s.players[0].hp, 5);
    assert.strictEqual(s.mines.length, 1, 'still armed');
    // an enemy's mine on the same spot goes off
    const e = mineState(G2);
    e.players[2].team = 0;
    e.mines = [{ owner: 1, node: 'L0.C4', until: 8, hidden }];
    assert.ok(G2.mineTrap(e, 0, 'L0.C4'));
    assert.ok(G2.move(e, 0, 'L1.P'));
    assert.strictEqual(e.players[0].node, 'L0.C4');
    assert.strictEqual(e.players[0].hp, 4);
  }
});

test('teams: bots walk over a teammate\'s public mines (trap ignores them)', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    const a = mineState(G2), b = mineState(G2);
    for (const s of [a, b]) { s.players[0].profile = prof; s.players[2].team = 0; }
    b.mines = Object.keys(b.map.nodes).filter(id => !b.players.some(p => p.node === id))
      .map(node => ({ owner: 2, node, until: 8, hidden: false }));
    assert.deepStrictEqual(G2.botAction(a, 0), G2.botAction(b, 0), prof);
  }
});

test('teams: restored co-op state without team fields keeps allies friendly', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(3), null, { mode: 'coop' });
  const r = JSON.parse(JSON.stringify(s));
  r.players.forEach(p => { delete p.team; });
  r.players[0].node = 'L0.C1'; r.players[1].node = 'L0.C3'; r.actions = 6; r.turn = 0;
  assert.strictEqual(G2.canShoot(r, 0, 1), false);
  r.mines = [{ owner: 1, node: 'L0.C2', until: 99, hidden: false }];
  assert.strictEqual(G2.mineTrap(r, 0, 'L0.C2'), null);
  G2.giveEpic(r, 0, { cat: 'sword', tier: 'gold' });
  r.players[1].node = 'L0.C1';
  assert.strictEqual(G2.canSwordStrike(r, 0, 1), false);
});

// --- teams plan, Task 2: teams mode (starts by strand, elimination, bots) ---
// playBots(G2, seed, mode, onAction) — a full seeded bot game, every seat flagged human (the sims' setup)
// with the four profiles in seat order; onAction(state, pid, action) sees each bot action before it is
// applied. Cap 200 rounds, 40 steps per turn. Returns the final state.
function playBots(G2, seed, mode, onAction) {
  const rng = G2.makeRng(seed);
  const s = G2.newGame('ACTG', rng, [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode });
  s.players.forEach((p, i) => { p.profile = G2.PROFILES[(i + seed) % 4]; });
  while (s.over === null && s.round <= 200) {
    const pid = s.turn;
    G2.rollActions(s, rng);
    for (let steps = 0; steps < 40; steps++) {
      const a = G2.botAction(s, pid);
      if (onAction) onAction(s, pid, a);
      if (a.type === 'end') break;
      const ok = a.type === 'move' ? G2.move(s, pid, a.to) : a.type === 'jump' ? G2.jump(s, pid, a.to) :
        a.type === 'mine' ? G2.placeMine(s, pid) : a.type === 'strike' ? G2.swordStrike(s, pid, a.target) :
        G2.shoot(s, pid, a.target, rng);
      if (!ok || s.over !== null) break;
    }
    G2.endTurn(s);
  }
  return s;
}

function botGamesHash(G2, mode, seeds) {
  const h = require('crypto').createHash('sha256');
  for (const seed of seeds) {
    const s = playBots(G2, seed, mode, (st, pid, a) => { h.update(st.round + ':' + pid + ':' + JSON.stringify(a) + ';'); });
    h.update('|' + s.over + ':' + s.winner + ':' + s.round + '|');
  }
  return h.digest('hex');
}

// teamsState(G2, multi) — a teams game (seats human in multi, P0 human + 3 bots otherwise) with an empty
// board: P0 L0.P, P1 R0.P, P2 L2.P, P3 R2.P (teams 0/2 vs 1/3), round 3, P0 to move with 6 actions.
function teamsState(G2, multi) {
  const seats = multi ? [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })) : null;
  const s = G2.newGame('ACTG', G2.makeRng(1), seats, { mode: 'teams' });
  s.items = {}; s.epics = []; s.mines = []; s.fx = [];
  ['L0.P', 'R0.P', 'L2.P', 'R2.P'].forEach((n, i) => { s.players[i].node = n; });
  s.round = 3; s.turn = 0; s.actions = 6; s.freeMoves = 0;
  return s;
}

test('versus bots unchanged: 20 seeded bot games hash to the pre-teams recording', () => {
  const G2 = load();
  // recorded on cee857e (before the team concept) and 466adae; any change to versus bot play changes it
  const seeds = Array.from({ length: 20 }, (_, i) => 4000 + i);
  assert.strictEqual(botGamesHash(G2, 'versus', seeds), '6a3c3ea4f953afe7b7512887272b21464b85f98ce3361ec254fcaf9a54ab284e');
});

test('teams: mode parse, team = id % 2, winTeam null', () => {
  const G2 = load();
  const t = G2.newGame('ACTG', G2.makeRng(5), null, { mode: 'teams' });
  assert.strictEqual(t.mode, 'teams');
  assert.deepStrictEqual(Array.from(t.players, p => p.team), [0, 1, 0, 1]);
  assert.strictEqual(t.winTeam, null);
  assert.strictEqual(G2.newGame('ACTG', G2.makeRng(5), null, { mode: 'nope' }).mode, 'versus');
  assert.strictEqual(G2.newGame('ACTG', G2.makeRng(5)).winTeam, undefined, 'versus has no winTeam');
});

test('teams: starts by strand, rng unchanged', () => {
  const G2 = load();
  assert.deepStrictEqual(Array.from(G2.teamStarts(['R2.P', 'L0.P', 'R0.P', 'L2.P'])), ['R2.P', 'L0.P', 'R0.P', 'L2.P']);
  assert.deepStrictEqual(Array.from(G2.teamStarts(['L2.P', 'R0.P', 'L0.P', 'R2.P'])), ['L2.P', 'R0.P', 'L0.P', 'R2.P']);
  assert.deepStrictEqual(Array.from(G2.teamStarts(['L0.P', 'L2.P', 'R2.P', 'R0.P'])), ['L0.P', 'R2.P', 'L2.P', 'R0.P']);
  const seen = {};
  for (let seed = 1; seed <= 50; seed++) {
    const r1 = G2.makeRng(seed), r2 = G2.makeRng(seed);
    const v = G2.newGame('ACTG', r1), t = G2.newGame('ACTG', r2, null, { mode: 'teams' });
    const nodes = Array.from(t.players, p => p.node);
    assert.strictEqual(nodes[0][0], nodes[2][0], 'seats 0/2 share a strand');
    assert.strictEqual(nodes[1][0], nodes[3][0], 'seats 1/3 share a strand');
    assert.notStrictEqual(nodes[0][0], nodes[1][0]);
    assert.deepStrictEqual(nodes.slice().sort(), ['L0.P', 'L2.P', 'R0.P', 'R2.P']);
    assert.strictEqual(nodes[0], v.players[0].node, 'seat 0 keeps the shuffled first start');
    seen[nodes[0]] = true;
    assert.deepStrictEqual(plain(t.items), plain(v.items));
    assert.strictEqual(t.itemSeed, v.itemSeed);
    assert.strictEqual(t.epicSeed, v.epicSeed);
    assert.deepStrictEqual(Array.from(t.players, p => p.profile), Array.from(v.players, p => p.profile));
    const d1 = [], d2 = [];
    for (let k = 0; k < 10; k++) { d1.push(r1()); d2.push(r2()); }
    assert.deepStrictEqual(d2, d1);
  }
  // both strands and both roles (front L2/R2, back L0/R0) for seat 0
  assert.deepStrictEqual(Object.keys(seen).sort(), ['L0.P', 'L2.P', 'R0.P', 'R2.P']);
});

test('teams: friendly fire off and teammate mines spare on a real teams state', () => {
  const G2 = load();
  const s = teamsState(G2, true);
  s.players[0].node = 'L0.C1'; s.players[2].node = 'L0.O4'; s.players[1].node = 'L0.C3';
  assert.strictEqual(G2.canShoot(s, 0, 2), false);
  assert.strictEqual(G2.hitChance(s, 0, 2), 0);
  assert.strictEqual(G2.canShoot(s, 0, 1), true);
  const m = teamsState(G2, true);
  m.mines = [{ owner: 2, node: 'L0.C4', until: 8, hidden: true }];
  assert.strictEqual(G2.mineTrap(m, 0, 'L0.C4'), null);
  m.mines = [{ owner: 3, node: 'L0.C4', until: 8, hidden: true }];
  assert.ok(G2.mineTrap(m, 0, 'L0.C4'));
});

test('teams: elimination (multiplayer)', () => {
  const G2 = load();
  for (const how of ['shot', 'strike', 'mine']) {
    const s = teamsState(G2, true);
    s.players[3].alive = false; s.players[3].hp = 0;
    G2.checkOver(s);
    assert.strictEqual(s.over, null, '2v1 is not over');
    s.players[1].hp = 1;
    if (how === 'shot') {
      s.players[0].node = 'L0.C1'; s.players[1].node = 'L0.C2';
      assert.ok(G2.shoot(s, 0, 1, ROLL6));
    } else if (how === 'strike') {
      s.players[0].node = 'L0.C1'; s.players[1].node = 'L0.C3';
      G2.giveEpic(s, 0, { cat: 'sword', tier: 'gold' });
      assert.ok(G2.move(s, 0, 'L0.C3'));
    } else {
      s.turn = 1; s.mines = [{ owner: 0, node: 'R0.O5', until: 8, hidden: false }];
      assert.ok(G2.mineTrap(s, 1, 'R0.O5'), 'enemy mine next to P1');
      assert.ok(G2.move(s, 1, 'R0.O5'));
    }
    assert.strictEqual(s.players[1].alive, false, how);
    assert.strictEqual(s.over, 'end', how);
    assert.strictEqual(s.winTeam, 0, how);
    assert.strictEqual(s.winner, null, how);
  }
  // team 0 eliminated -> winTeam 1
  const t = teamsState(G2, true);
  t.players[0].alive = false; t.players[2].alive = false;
  G2.checkOver(t);
  assert.strictEqual(t.over, 'end');
  assert.strictEqual(t.winTeam, 1);
});

test('teams: single-player result keyed to P0\'s team, not to P0 alive', () => {
  const G2 = load();
  const s = teamsState(G2, false);
  s.players[0].alive = false;
  G2.checkOver(s);
  assert.strictEqual(s.over, null, 'P0 dead, teammate alive: the game goes on');
  s.players[1].alive = false; s.players[3].alive = false;
  G2.checkOver(s);
  assert.strictEqual(s.over, 'win', 'team 1 eliminated');
  assert.strictEqual(s.winTeam, 0);
  const l = teamsState(G2, false);
  l.players[0].alive = false; l.players[2].alive = false;
  G2.checkOver(l);
  assert.strictEqual(l.over, 'lose');
  assert.strictEqual(l.winTeam, 1);
  // P0 alive but its team lost is impossible; P0 alive with the teammate dead plays on
  const a = teamsState(G2, false);
  a.players[2].alive = false; a.players[1].alive = false;
  G2.checkOver(a);
  assert.strictEqual(a.over, null);
});

test('teams: no living human does not end a multiplayer teams game', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1), [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: i < 2 })), { mode: 'teams' });
  s.players[0].alive = false; s.players[1].alive = false;
  G2.checkOver(s);
  assert.strictEqual(s.over, null, 'bots on both teams play on');
  // the versus rule still applies in versus
  const v = G2.newGame('ACTG', G2.makeRng(1), [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: i < 2 })));
  v.players[0].alive = false; v.players[1].alive = false;
  G2.checkOver(v);
  assert.strictEqual(v.over, 'end');
});

test('teams: P0 dies on its own move / jump onto an enemy mine (single-player): game goes on, turn passes', () => {
  const G2 = load();
  for (const how of ['move', 'jump']) {
    const s = teamsState(G2, false);
    s.players[0].hp = 1;
    s.mines = [{ owner: 1, node: 'L0.O5', until: 8, hidden: true }];
    if (how === 'jump') {
      G2.giveEpic(s, 0, { cat: 'jump', tier: 'silver' });
      assert.ok(G2.jumpTargets(s, 0).indexOf('L0.O5') >= 0);
      assert.ok(G2.jump(s, 0, 'L0.O5'));
    } else {
      assert.ok(G2.move(s, 0, 'L0.O5'));
    }
    assert.strictEqual(s.players[0].alive, false, how);
    assert.strictEqual(s.over, null, how);
    assert.strictEqual(G2.botAction(s, 0).type, 'end');
    G2.endTurn(s);
    assert.strictEqual(s.turn, 1, how);
    s.players[1].alive = false; s.players[3].alive = false;   // skip to the teammate
    s.turn = 1; G2.endTurn(s);
    assert.strictEqual(s.turn, 2, 'the teammate gets its turn');
  }
});

test('teams: strike moves — an enemy behind a teammate\'s mine is struck; an epic on the way ends the move', () => {
  const G2 = load();
  const s = teamsState(G2, true);
  s.players[0].node = 'L0.C1'; s.players[1].node = 'L0.C3';
  G2.giveEpic(s, 0, { cat: 'sword', tier: 'gold' });
  s.mines = [{ owner: 2, node: 'L0.C2', until: 8, hidden: false }];
  assert.deepStrictEqual(Array.from(G2.walkedPath(s, 0, 'L0.C3')), ['L0.C1', 'L0.C2', 'L0.C3']);
  assert.ok(G2.move(s, 0, 'L0.C3'));
  assert.strictEqual(s.players[1].hp, G2.MAX_HP - G2.SWORD_DMG, 'struck');
  assert.strictEqual(s.players[0].hp, G2.MAX_HP, 'teammate mine spared');
  assert.ok(G2.drainFx(s).some(f => f.type === 'swordHit' && f.target === 1));
  const e = teamsState(G2, true);
  e.players[0].node = 'L0.C1'; e.players[1].node = 'L0.C3';
  G2.giveEpic(e, 0, { cat: 'sword', tier: 'gold' });
  e.epics = [{ node: 'L0.C2', cat: 'heal', tier: 'silver', landed: true, landRound: 3 }];
  assert.ok(G2.move(e, 0, 'L0.C3'));
  assert.strictEqual(e.players[0].node, 'L0.C2', 'the epic ends the move');
  assert.strictEqual(e.players[1].hp, G2.MAX_HP, 'no strike');
});

test('teams: deterministic per seed; a JSON round trip mid-game plays on the same', () => {
  const G2 = load();
  const a = playBots(G2, 7, 'teams'), b = playBots(G2, 7, 'teams');
  assert.deepStrictEqual(plain(a), plain(b));
  assert.notStrictEqual(a.over, null);
  // round trip: stop mid-game, continue the original and a JSON copy with equal rngs
  const rng = G2.makeRng(8);
  const s = G2.newGame('ACTG', rng, [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'teams' });
  s.players.forEach((p, i) => { p.profile = G2.PROFILES[i]; });
  const turn = (st, r) => {
    G2.rollActions(st, r);
    for (let k = 0; k < 40; k++) {
      const x = G2.botAction(st, st.turn), pid = st.turn;
      if (x.type === 'end') break;
      const ok = x.type === 'move' ? G2.move(st, pid, x.to) : x.type === 'jump' ? G2.jump(st, pid, x.to) :
        x.type === 'mine' ? G2.placeMine(st, pid) : x.type === 'strike' ? G2.swordStrike(st, pid, x.target) : G2.shoot(st, pid, x.target, r);
      if (!ok || st.over !== null) break;
    }
    G2.endTurn(st);
  };
  while (s.round <= 6 && s.over === null) turn(s, rng);
  const c = plain(s);
  for (const st of [s, c]) { const r = G2.makeRng(99); while (st.over === null && st.round <= 40) turn(st, r); }
  assert.deepStrictEqual(plain(c), plain(s));
});

test('teams bots: never target a teammate (40 seeded games)', () => {
  const G2 = load();
  let shots = 0, strikes = 0, overs = 0;
  for (let seed = 200; seed < 240; seed++) {
    const s = playBots(G2, seed, 'teams', (st, pid, a) => {
      if (a.type === 'shoot') { shots++; assert.ok(!G2.sameTeam(st, pid, a.target), 'shot at a teammate'); }
      if (a.type === 'strike') { strikes++; assert.ok(!G2.sameTeam(st, pid, a.target), 'strike at a teammate'); }
      if (a.type === 'move') {
        const v = G2.strikeVictim(st, pid, a.to);
        if (v !== null) { strikes++; assert.ok(!G2.sameTeam(st, pid, v), 'strike move onto a teammate'); }
      }
      for (const f of st.fx) if (f.type === 'swordHit') assert.ok(!G2.sameTeam(st, f.pid, f.target), 'swordHit on a teammate');
      st.fx.length = 0;
    });
    if (s.over === 'end') { overs++; assert.ok(s.winTeam === 0 || s.winTeam === 1); }
  }
  assert.ok(shots > 100, 'bots do shoot');
  assert.ok(overs >= 38, 'games end by elimination');
});

test('teams bots: skip enemy public mines, walk over a teammate\'s', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    const base = teamsState(G2, true);
    base.players[0].profile = prof;
    const free = Object.keys(base.map.nodes).filter(id => !base.players.some(p => p.node === id));
    const mate = plain(base), foe = plain(base);
    mate.mines = free.map(node => ({ owner: 2, node, until: 8, hidden: false }));
    foe.mines = free.map(node => ({ owner: 1, node, until: 8, hidden: false }));
    const a0 = G2.botAction(base, 0);
    assert.deepStrictEqual(G2.botAction(mate, 0), a0, prof + ': teammate mines change nothing');
    assert.strictEqual(a0.type, 'move', prof + ': walks on an empty board');
    // every free node holds an enemy mine: any walk would cross one, so the bot does not walk
    assert.notStrictEqual(G2.botAction(foe, 0).type, 'move', prof + ': no walk through enemy mines');
  }
});

// --- teams 2v2: web client result helpers (web/src/teams.mjs, pure ESM) ---
const loadTeamsUi = () => import('./web/src/teams.mjs');

test('web: co-op record ignores a teams result', async () => {
  const { coopResult } = await loadTeamsUi();
  const coopState = { mode: 'coop', players: [{ id: 0 }, { id: 1 }], stats: { roundsSurvived: 7, zombiesKilled: 3, kills: { 0: 2, 1: 1 } } };
  // a co-op result from the server is used as is
  const res = { mode: 'coop', rounds: 9, zombiesKilled: 4, kills: [3, 1] };
  assert.deepStrictEqual(coopResult({ result: res }, coopState), res);
  // a teams result (host switched the rematch to co-op) never becomes a co-op record
  const teams = { mode: 'teams', winTeam: 1, teams: [0, 1, 0, 1] };
  assert.strictEqual(coopResult({ result: teams }, null), null);
  assert.strictEqual(coopResult({ result: teams }, coopState), null);
  // a result without mode / without numeric rounds is not a co-op result either
  assert.strictEqual(coopResult({ result: { rounds: 'x', mode: 'coop' } }, null), null);
  assert.strictEqual(coopResult({ result: { rounds: 4 } }, null), null);
  // no server result yet: built from the co-op state's stats, but never from a non-co-op state
  assert.deepStrictEqual(coopResult({ result: null }, coopState), { rounds: 7, zombiesKilled: 3, kills: [2, 1] });
  assert.strictEqual(coopResult({ result: null }, { mode: 'teams', players: [], stats: { roundsSurvived: 2 } }), null);
  assert.strictEqual(coopResult({}, null), null);
});

test('web: teams outcome from result.teams, not seat.team', async () => {
  const { teamsResult, teamOutcome } = await loadTeamsUi();
  const res = { mode: 'teams', winTeam: 1, teams: [0, 1, 0, 1] };
  // room.result wins; a co-op / null room.result falls back to the over state
  assert.deepStrictEqual(teamsResult({ result: res }, null), res);
  const st = { mode: 'teams', over: 'end', winTeam: 0, players: [{ team: 0 }, { team: 1 }, { team: 0 }, { team: 1 }] };
  assert.deepStrictEqual(teamsResult({ result: null }, st), { mode: 'teams', winTeam: 0, teams: [0, 1, 0, 1] });
  assert.deepStrictEqual(teamsResult({ result: { mode: 'coop', rounds: 3 } }, st), { mode: 'teams', winTeam: 0, teams: [0, 1, 0, 1] });
  assert.strictEqual(teamsResult({ result: null }, { mode: 'teams', over: null, winTeam: null, players: [] }), null);
  assert.strictEqual(teamsResult({ result: { mode: 'coop', rounds: 3 } }, null), null);
  // match seats: win / lose by their team in the result
  assert.deepStrictEqual(teamOutcome(res, 1), { key: 'end_team_win', n: 2 });
  assert.deepStrictEqual(teamOutcome(res, 3), { key: 'end_team_win', n: 2 });
  assert.deepStrictEqual(teamOutcome(res, 0), { key: 'end_team_lose', n: 2 });
  // spectators / newcomers (no match seat): "Team n won"
  assert.deepStrictEqual(teamOutcome(res, -1), { key: 'end_team_n_win', n: 2 });
  assert.deepStrictEqual(teamOutcome(res, 5), { key: 'end_team_n_win', n: 2 });
  // no winner (cannot happen in play) / no result
  assert.deepStrictEqual(teamOutcome({ mode: 'teams', winTeam: null, teams: [0, 1, 0, 1] }, 0), { key: 'end_match_over', n: 0 });
  assert.strictEqual(teamOutcome(null, 0), null);
  assert.strictEqual(teamOutcome({ mode: 'coop', rounds: 2 }, 0), null);
});

test('web: room team groups', async () => {
  const { teamGroups } = await loadTeamsUi();
  const s = (name, team, you) => ({ name, team, you: !!you });
  const g = teamGroups([s('A', 0, true), s('B', 1), s('C', 0)]);
  assert.deepStrictEqual(g.map(x => x.seats.map(y => y && y.name)), [['A', 'C'], ['B', null]]);
  assert.deepStrictEqual(g.map(x => x.mine), [true, false]);
  assert.deepStrictEqual(g.map(x => x.over), [false, false]);
  // re-pairing: a group may hold 3 (over-full), the other shows two bot slots; null / missing team counts as team 0
  const h = teamGroups([s('A', 0), s('B', 0), s('C', 0, true), s('D', null)]);
  assert.deepStrictEqual(h.map(x => x.seats.map(y => y && y.name)), [['A', 'B', 'C', 'D'], [null, null]]);
  assert.deepStrictEqual(h.map(x => x.over), [true, false]);
  assert.deepStrictEqual(h.map(x => x.team), [0, 1]);
});

// --- infection: web client result helpers (web/src/teams.mjs) ---
test('web: infection result read in its own mode; outcome from won[seat]', async () => {
  const { infectionResult, infectionOutcome, isInfectionResult, coopResult, teamsResult } = await loadTeamsUi();
  const res = { mode: 'infection', winTeam: 1, rounds: 9, firstInfected: 2, lastVictim: 0, won: [false, true, true, true],
    teams: [1, 1, 1, 1], infectedAt: [10, 6, 1, 4], kills: [0, 3, 1, 2], bites: [0, 4, 6, 2] };
  assert.ok(isInfectionResult(res));
  assert.deepStrictEqual(infectionResult({ result: res }, null), res);
  // a stored infection result is never read as co-op / teams (host switched the next match's mode)
  assert.strictEqual(coopResult({ result: res }, null), null);
  assert.strictEqual(teamsResult({ result: res }, null), null);
  // and a co-op / teams result is not an infection result
  assert.strictEqual(infectionResult({ result: { mode: 'teams', winTeam: 0, teams: [0, 1, 0, 1] } }, null), null);
  // infected win: title in the round of the final bite (the last victim's infectedAt); per seat won[]
  assert.deepStrictEqual(infectionOutcome(res, 1), { key: 'inf_end_infected', n: 10, you: 'inf_end_you_won' });
  assert.deepStrictEqual(infectionOutcome(res, 0), { key: 'inf_end_infected', n: 10, you: 'inf_end_you_lost' });
  // spectators: no personal line
  assert.deepStrictEqual(infectionOutcome(res, -1), { key: 'inf_end_infected', n: 10, you: null });
  assert.deepStrictEqual(infectionOutcome(res, 4), { key: 'inf_end_infected', n: 10, you: null });
  // humans win: n = rounds survived; a converted seat lost
  const hum = { mode: 'infection', winTeam: 0, rounds: 17, firstInfected: 3, lastVictim: 1, won: [true, false, true, false],
    teams: [0, 1, 0, 1], infectedAt: [null, 8, null, 1], kills: [2, 0, 3, 0], bites: [0, 1, 0, 5] };
  assert.deepStrictEqual(infectionOutcome(hum, 2), { key: 'inf_end_humans', n: 17, you: 'inf_end_you_won' });
  assert.deepStrictEqual(infectionOutcome(hum, 1), { key: 'inf_end_humans', n: 17, you: 'inf_end_you_lost' });
  assert.strictEqual(infectionOutcome(null, 0), null);
  assert.strictEqual(infectionOutcome({ mode: 'teams', winTeam: 0, teams: [0, 1, 0, 1] }, 0), null);
  // no server result yet: built from an over infection state (won as rules.infectWon)
  const st = { mode: 'infection', over: 'end', winTeam: 1, round: 10,
    players: [{ id: 0, team: 1 }, { id: 1, team: 1 }, { id: 2, team: 1 }, { id: 3, team: 1 }],
    stats: { firstInfected: 2, lastVictim: 0, roundsSurvived: 9, infectedAt: { 0: 10, 1: 6, 2: 1, 3: 4 },
      kills: { 0: 0, 1: 3, 2: 1, 3: 2 }, bites: { 0: 0, 1: 4, 2: 6, 3: 2 } } };
  assert.deepStrictEqual(infectionResult({ result: null }, st), res);
  assert.strictEqual(infectionResult({ result: null }, Object.assign({}, st, { over: null })), null);
  assert.strictEqual(infectionResult({ result: null }, Object.assign({}, st, { mode: 'coop' })), null);
});

test('web: infection end rows ranked by rounds survived as human', async () => {
  const { infectionRows } = await loadTeamsUi();
  const hum = { mode: 'infection', winTeam: 0, rounds: 17, firstInfected: 3, lastVictim: 1, won: [true, false, true, false],
    teams: [0, 1, 0, 1], infectedAt: [null, 8, null, 1], kills: [2, 0, 3, 0], bites: [0, 1, 0, 5] };
  const rows = infectionRows(hum);
  assert.deepStrictEqual(rows.map(r => r.pid), [0, 2, 1, 3]);
  assert.deepStrictEqual(rows.map(r => r.survived), [17, 17, 7, 0]);
  assert.deepStrictEqual(rows[2], { pid: 1, team: 1, infectedAt: 8, survived: 7, kills: 0, bites: 1, won: false, first: false });
  assert.strictEqual(rows[3].first, true);
  assert.deepStrictEqual(infectionRows(null), []);
});

// --- relay: web client helpers (web/src/relay.mjs) ---
const loadRelayUi = () => import('./web/src/relay.mjs');

test('web: relay result read in its own mode; winner (no cap / draw)', async () => {
  const { isRelayResult, relayResult, relayWinner, relayOutcome, relayRows } = await loadRelayUi();
  const { coopResult, teamsResult, infectionResult } = await loadTeamsUi();
  const win = { mode: 'relay', score: [0, 2, 1, 0], rounds: 11 };
  assert.ok(isRelayResult(win));
  assert.deepStrictEqual(relayResult({ result: win }, null, 2), win);
  // a relay result is never read as another mode, nor another mode's result as relay
  assert.strictEqual(coopResult({ result: win }, null), null);
  assert.strictEqual(teamsResult({ result: win }, null), null);
  assert.strictEqual(infectionResult({ result: win }, null), null);
  assert.strictEqual(relayResult({ result: { mode: 'teams', winTeam: 0, teams: [0, 1, 0, 1] } }, null, 2), null);
  assert.strictEqual(relayWinner(win), 1);
  assert.deepStrictEqual(relayOutcome(win), { winner: 1, key: 'relay_end_win', n: 2 });
  // a late win (no round cap): still relay_end_win with the deliveries
  const late = { mode: 'relay', score: [2, 1, 1, 0], rounds: 40 };
  assert.deepStrictEqual(relayOutcome(late), { winner: 0, key: 'relay_end_win', n: 2 });
  assert.strictEqual(relayOutcome(null), null);
  assert.deepStrictEqual(relayRows(win).map(r => [r.pid, r.score, r.won]), [[1, 2, true], [2, 1, false], [0, 0, false], [3, 0, false]]);
  // no server result yet: built from an over relay state
  const st = { mode: 'relay', over: 'end', round: 40, relay: { score: [2, 1, 1, 0] }, players: [] };
  assert.deepStrictEqual(relayResult({ result: null }, st, 2), late);
  assert.strictEqual(relayResult({ result: null }, Object.assign({}, st, { over: null }), 2), null);
  // the engine's result for the same state matches the client's
  const s2 = G.newGame('ACTG', G.makeRng(1), [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'relay' });
  s2.relay.score = [0, 0, 2, 0]; s2.over = 'end'; s2.winner = 2;
  assert.deepStrictEqual(JSON.parse(JSON.stringify(relayResult({ result: null }, s2, G.RELAY_WIN))), { mode: 'relay', score: [0, 0, 2, 0], rounds: s2.round });
});

test('web: relay HUD and hint from the state', async () => {
  const { relayHud, relayHint } = await loadRelayUi();
  const spots = ['L1.B', 'R1.B'];
  const players = [{ id: 0, home: 'L1.P' }, { id: 1, home: 'R3.P' }, { id: 2, home: 'L3.P' }, { id: 3, home: 'R1.P' }];
  const mk = r => ({ mode: 'relay', players, relay: Object.assign({ spot: 0, live: true, carrier: null, at: null, held: 0, score: [0, 0, 0, 0] }, r) });
  assert.deepStrictEqual(relayHud(mk({}), spots), { kind: 'spot', node: 'L1.B', next: 'R1.B', carrier: null, held: 0, score: [0, 0, 0, 0] });
  assert.strictEqual(relayHud(mk({ spot: 1, live: false }), spots).kind, 'pending');
  assert.strictEqual(relayHud(mk({ spot: 1, live: false }), spots).node, 'R1.B');
  assert.strictEqual(relayHud(mk({ spot: 1, live: false }), spots).next, 'L1.B');
  assert.deepStrictEqual(relayHud(mk({ at: 'L2.C1' }), spots).kind, 'dropped');
  assert.strictEqual(relayHud(mk({ at: 'L2.C1' }), spots).node, 'L2.C1');
  const c = relayHud(mk({ carrier: 1, held: 3 }), spots);
  assert.deepStrictEqual([c.kind, c.node, c.carrier, c.held], ['carried', 'R3.P', 1, 3]);
  assert.strictEqual(relayHud({ mode: 'versus', players }, spots), null);
  assert.strictEqual(relayHint(mk({}), 0), 'relay_hint_pick');
  assert.strictEqual(relayHint(mk({ carrier: 0 }), 0), 'relay_hint_carry');
  assert.strictEqual(relayHint(mk({ carrier: 2 }), 0), 'relay_hint_stop');
  assert.strictEqual(relayHint(mk({}), -1), null);
  // the engine's spots and homes are what the HUD is given
  const s = G.newGame('ACTG', G.makeRng(1), [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'relay' });
  const h = relayHud(s, G.relaySpots(s.map));
  assert.deepStrictEqual([h.kind, h.node, h.next], ['spot', 'L1.B', 'R1.B']);
});

// --- polymerase boss: web client helpers (web/src/boss.mjs) ---
const loadBossUi = () => import('./web/src/boss.mjs');

test('web: boss modeOf, result read only for boss, outcome titles, rows', async () => {
  const { modeOf, isBossResult, bossResult, bossOutcome, bossRows } = await loadBossUi();
  const { coopResult } = await loadTeamsUi();
  assert.strictEqual(modeOf(null), null);
  assert.strictEqual(modeOf({ mode: 'coop', boss: { id: null } }), 'boss');
  assert.strictEqual(modeOf({ mode: 'coop', boss: null }), 'coop');
  assert.strictEqual(modeOf({ mode: 'relay' }), 'relay');
  const res = { mode: 'coop', rounds: 9, zombiesKilled: 3, kills: [1, 0, 2, 0], deaths: [null, null, null, null], round: 9,
    boss: { outcome: 'killed', hp: 0, maxHp: 36, pos: 14, len: 25, dmg: [10, 4, 20, 2] } };
  assert.ok(isBossResult(res));
  assert.ok(!isBossResult({ mode: 'coop', rounds: 3, zombiesKilled: 0, kills: [] }));
  assert.deepStrictEqual(bossResult({ result: res }, null, 9), res);
  assert.strictEqual(bossResult({ result: { mode: 'coop', rounds: 3, zombiesKilled: 0, kills: [] } }, null, 9), null);
  // a boss result is still a co-op shaped result (coopResult reads it), so callers check boss first
  assert.ok(coopResult({ result: res }, null));
  assert.deepStrictEqual(bossOutcome(res), { key: 'boss_end_killed', n: 9, won: true });
  assert.deepStrictEqual(bossOutcome({ ...res, boss: { ...res.boss, outcome: 'arrived' } }), { key: 'boss_end_arrived', n: 9, won: false });
  assert.deepStrictEqual(bossOutcome({ ...res, boss: { ...res.boss, outcome: 'wiped' } }), { key: 'boss_end_wiped', n: 9, won: false });
  assert.strictEqual(bossOutcome(null), null);
  assert.deepStrictEqual(bossRows(res).map(r => [r.pid, r.dmg, r.kills]), [[2, 20, 2], [0, 10, 1], [1, 4, 0], [3, 2, 0]]);
  assert.deepStrictEqual(bossRows(null), []);
});

test('web: boss result from an over engine state matches the server shape; HUD and bar cells', async () => {
  const { bossResult, bossHud, bossCells, bossSegsLeft } = await loadBossUi();
  const s = G.newGame('ACTG', G.makeRng(3), [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'boss' });
  assert.strictEqual(s.mode, 'coop');
  // before entry: planned HP, no progress
  let h = bossHud(s, G.BOSS_HP_PER, G.BOSS_SEG, G.BOSS_ENTRY_ROUND);
  assert.deepStrictEqual([h.entered, h.hp, h.maxHp, h.pos, h.last, h.segsLeft, h.cells.length, h.enterRound],
    [false, 36, 36, 0, 24, 4, 4, 3]);
  assert.strictEqual(bossHud({ mode: 'coop', players: [] }, 9, 9, 3), null);
  // entered: hp from the zombie, pos on the route
  s.boss.id = 7; s.boss.maxHp = 36; s.boss.pos = 12; s.boss.enter = 3; s.boss.stall = true;
  s.zombies = [{ id: 7, node: s.boss.route[12], hp: 20, boss: true }, { id: 8, node: s.boss.route[12], hp: 4 }];
  h = bossHud(s, G.BOSS_HP_PER, G.BOSS_SEG, G.BOSS_ENTRY_ROUND);
  assert.deepStrictEqual([h.entered, h.hp, h.pos, h.progress, h.stall, h.adds, h.segsLeft], [true, 20, 12, 0.5, true, 1, 3]);
  assert.deepStrictEqual(h.cells.map(c => Math.round(c.fill * 9)), [9, 9, 2, 0]);
  assert.deepStrictEqual(bossCells(27, 27, 9).length, 3);
  assert.deepStrictEqual(bossCells(5, 10, 9).map(c => [c.size, c.fill]), [[9, 5 / 9], [1, 0]]);
  assert.deepStrictEqual(bossCells(5, 0, 9), []);
  assert.strictEqual(bossSegsLeft(0, 9), 0);
  assert.strictEqual(bossSegsLeft(28, 9), 4);
  // not over → no client result; over → same shape as server getResult
  assert.strictEqual(bossResult({ result: null }, s, G.BOSS_HP_PER), null);
  s.over = 'end'; s.boss.outcome = 'arrived'; s.stats.bossDmg[1] = 16;
  const r = bossResult({ result: null }, s, G.BOSS_HP_PER);
  assert.deepStrictEqual(Object.keys(r).sort(), ['boss', 'kills', 'mode', 'round', 'rounds', 'zombiesKilled']);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r.boss)), { outcome: 'arrived', hp: 20, maxHp: 36, pos: 12, len: 25, dmg: [0, 16, 0, 0] });
  assert.strictEqual(r.round, s.round);
});

// --- infection (asymmetric: one infected seat, converts humans) ---
// infectionState: 4 human seats, mode infection, no items / epics / mines; seats in `inf` are infected
// (team 1, INFECT_HP), the rest human (team 0, MAX_HP); P0 L0.P, P1 R0.P, P2 L2.P, P3 R2.P, round 5, P0 to act.
function infectionState(G2, inf) {
  inf = inf || [0];
  const s = G2.newGame('ACTG', G2.makeRng(1), [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'infection' });
  s.items = {}; s.epics = []; s.mines = []; s.fx = [];
  ['L0.P', 'R0.P', 'L2.P', 'R2.P'].forEach((n, i) => { s.players[i].node = n; });
  s.players.forEach((p, i) => {
    p.weapon = false; p.burst = 0; p.shield = false; p.speed = []; p.mines = 0; p.epic = null; p.alive = true;
    p.team = inf.includes(i) ? G2.TEAM_I : G2.TEAM_H;
    p.hp = inf.includes(i) ? G2.INFECT_HP : G2.MAX_HP;
  });
  s.round = 5; s.turn = 0; s.actions = 6; s.freeMoves = 0; s.shots = 0; s.bites = 0;
  return s;
}
const seq = vals => { let i = 0; return () => vals[i++ % vals.length]; };
const fxTypes = s => plain(G.drainFx(s)).map(f => f.type);

test('infection: constants and MODES', () => {
  const G2 = load();
  assert.deepStrictEqual(Array.from(G2.MODES), ['versus', 'coop', 'teams', 'infection', 'relay', 'boss']);
  // INFECT_DICE / INFECT_PLUS replaced the lone 2d4 / pack 1d4+1 split (Máté 2026-12-12: every infected turn 2d4+1)
  assert.deepStrictEqual([G2.INFECT_ROUNDS, G2.INFECT_HP, G2.INFECT_BITE_CAP, G2.INFECT_DICE,
    G2.INFECT_PLUS, G2.INFECT_RESPAWN_D, G2.TEAM_H, G2.TEAM_I], [11, 4, 2, 2, 1, 3, 0, 1]);   // INFECT_ROUNDS 11 (was 17), Máté 2026-12-12
  assert.strictEqual(G2.INFECT_LONE_DICE, undefined);
  assert.strictEqual(G2.INFECT_PACK_DICE, undefined);
  assert.strictEqual(G2.INFECT_PACK_PLUS, undefined);
});

test('infection: newGame: one infected seat from infectSeed, teams set; all 4 seats occur over 40 seeds; same seed → same seat; versus/coop rng draws unchanged', () => {
  const G2 = load();
  const seen = {};
  for (let seed = 1; seed <= 40; seed++) {
    const s = G2.newGame('ACTG', G2.makeRng(seed), null, { mode: 'infection' });
    assert.strictEqual(s.mode, 'infection');
    const inf = s.players.filter(p => p.team === G2.TEAM_I).map(p => p.id);
    assert.strictEqual(inf.length, 1, 'one infected');
    assert.strictEqual(s.stats.firstInfected, inf[0]);
    seen[inf[0]] = true;
    s.players.forEach(p => {
      assert.strictEqual(p.hp, p.team === G2.TEAM_I ? G2.INFECT_HP : G2.MAX_HP);
      assert.ok(p.alive);
      assert.ok(p.team === G2.TEAM_I || p.team === G2.TEAM_H);
    });
    assert.strictEqual(typeof s.infectSeed, 'number');
    assert.strictEqual(s.winTeam, null);
    assert.strictEqual(s.bites, 0);
    const again = G2.newGame('ACTG', G2.makeRng(seed), null, { mode: 'infection' });
    assert.deepStrictEqual(plain(again.players.map(p => p.team)), plain(s.players.map(p => p.team)), 'same seed, same seat');
    // starts / items / profiles / item and epic streams as versus, and the rng is left at the same point
    const r1 = G2.makeRng(seed), r2 = G2.makeRng(seed);
    const v = G2.newGame('ACTG', r1), i2 = G2.newGame('ACTG', r2, null, { mode: 'infection' });
    assert.deepStrictEqual(plain(i2.players.map(p => [p.node, p.profile])), plain(v.players.map(p => [p.node, p.profile])));
    assert.deepStrictEqual(plain(i2.items), plain(v.items));
    assert.deepStrictEqual([i2.itemSeed, i2.epicSeed], [v.itemSeed, v.epicSeed]);
    assert.deepStrictEqual([r1(), r1()], [r2(), r2()]);
  }
  assert.deepStrictEqual(Object.keys(seen).sort(), ['0', '1', '2', '3'], 'every seat occurs');
  const s = G2.newGame('ACTG', G2.makeRng(3), null, { mode: 'infection' });
  const f = s.stats.firstInfected;
  assert.deepStrictEqual(plain(s.stats), {
    firstInfected: f, infectedAt: { 0: f === 0 ? 1 : null, 1: f === 1 ? 1 : null, 2: f === 2 ? 1 : null, 3: f === 3 ? 1 : null },
    infectedBy: { 0: null, 1: null, 2: null, 3: null }, lastVictim: null,
    kills: { 0: 0, 1: 0, 2: 0, 3: 0 }, bites: { 0: 0, 1: 0, 2: 0, 3: 0 }, roundsSurvived: 0 });
  // other modes carry no infection fields
  for (const mode of ['versus', 'coop', 'teams']) {
    const o = G2.newGame('ACTG', G2.makeRng(3), null, { mode });
    for (const k of ['infectSeed', 'bites']) assert.ok(!(k in o), mode + ' has no ' + k);
  }
});

test('infection: isInfected / infectedCount / seatActs', () => {
  const G2 = load();
  const s = infectionState(G2, [0, 2]);
  assert.deepStrictEqual([0, 1, 2, 3, -1, 4, 'z1', null].map(i => G2.isInfected(s, i)), [true, false, true, false, false, false, false, false]);
  assert.strictEqual(G2.infectedCount(s), 2);
  s.players[2].alive = false;
  assert.strictEqual(G2.infectedCount(s), 2, 'a down member counts');
  assert.strictEqual(G2.seatActs(s, 2), true, 'a down infected still acts');
  s.players[1].alive = false;
  assert.strictEqual(G2.seatActs(s, 1), false);
  // teams mode: team 1 is no infection
  const t = G2.newGame('ACTG', G2.makeRng(3), null, { mode: 'teams' });
  assert.strictEqual(G2.isInfected(t, 1), false);
  t.players[1].alive = false;
  assert.strictEqual(G2.seatActs(t, 1), false);
});

// was: 1 member 2d4, 2+ members 1d4+1; now 2d4+1 = 3..9 whatever the team size (Máté 2026-12-12)
test('infection: dice: 2d4+1 = 3..9 for 1, 2 and 3 members (a down member counts); mid-turn conversion keeps the rolled steps', () => {
  const G2 = load();
  const s = infectionState(G2);
  assert.strictEqual(G2.rollActions(s, seq([0.0, 0.99])), 6);
  assert.deepStrictEqual(plain([s.lastDice, s.lastRoll, s.actions, s.freeMoves]), [[1, 4], 6, 6, 0]);
  // a human rolls 2d4 as today
  s.turn = 1;
  G2.rollActions(s, seq([0.5, 0.5]));
  assert.deepStrictEqual(plain([s.lastDice, s.actions]), [[3, 3], 6]);
  // 1, 2 and 3 members: the same 2d4 + 1
  for (const inf of [[0], [0, 1], [0, 1, 2]]) {
    const p = infectionState(G2, inf);
    assert.strictEqual(G2.rollActions(p, () => 0.0), 3);
    assert.deepStrictEqual(plain(p.lastDice), [1, 1]);
    assert.strictEqual(G2.rollActions(p, () => 0.99), 9);
    assert.deepStrictEqual(plain([p.lastDice, p.lastRoll, p.freeMoves]), [[4, 4], 9, 0]);
    const rng = G2.makeRng(9), got = {};
    for (let k = 0; k < 400; k++) got[G2.rollActions(p, rng)] = true;
    assert.deepStrictEqual(Object.keys(got).sort(), ['3', '4', '5', '6', '7', '8', '9']);
  }
  const d = infectionState(G2, [0, 3]);
  d.players[3].alive = false;
  G2.rollActions(d, () => 0.99);
  assert.deepStrictEqual(plain([d.lastDice, d.actions]), [[4, 4], 9], 'a down member: same dice');
  // the lone infected rolls 9, converts a human with its first bite: its steps stay
  const c = infectionState(G2);
  c.players[1].node = 'L0.P'; c.players[1].hp = 1;
  G2.rollActions(c, () => 0.99);
  assert.strictEqual(c.actions, 9);
  assert.ok(G2.bite(c, 0, 1).converted);
  assert.strictEqual(G2.infectedCount(c), 2);
  assert.deepStrictEqual(plain([c.actions, c.lastDice]), [8, [4, 4]]);
});

test('infection: infected cannot shoot, mine, jump, strike or pick up items/drops/epics; epic landing on a node with an infected and a human goes to the human, either seat order', () => {
  const G2 = load();
  const s = infectionState(G2);
  s.players[1].node = 'L0.C5';   // dist 2
  assert.strictEqual(G2.canShoot(s, 0, 1), false);
  assert.strictEqual(G2.shoot(s, 0, 1, ROLL6), null);
  assert.strictEqual(G2.hitChance(s, 0, 1), 0);
  s.players[0].mines = 3;
  assert.strictEqual(G2.canPlaceMine(s, 0), false);
  assert.strictEqual(G2.placeMine(s, 0), false);
  G2.giveEpic(s, 0, { cat: 'jump', tier: 'gold' });
  const jt = G2.jumpTargets(s, 0);
  assert.ok(Array.isArray(jt) && jt.length === 0, 'jumpTargets is []');
  assert.strictEqual(G2.jump(s, 0, 'L0.C4'), false);
  G2.giveEpic(s, 0, { cat: 'sword', tier: 'gold' });
  assert.strictEqual(G2.canStrikeNow(s, 0), false);
  assert.deepStrictEqual(plain(G2.strikeTargets(s, 0)), {});
  s.players[1].node = 'L0.P';
  assert.strictEqual(G2.canSwordStrike(s, 0, 1), false);
  assert.strictEqual(G2.swordStrike(s, 0, 1), null);
  assert.strictEqual(s.over, null, 'game still on');
  assert.strictEqual(s.actions, 6);
  s.players[0].epic = null; s.players[1].node = 'R0.P';
  // items, drops and epics on the way are left lying
  s.players[0].hp = 3;
  s.items['L0.O5'] = { type: 'heal', readyAt: 1 };
  s.items['L0.C5'] = { type: 'weapon', readyAt: 1 };
  s.drops = [{ node: 'L0.C5', type: 'shield', round: 5 }];
  s.epics = [{ node: 'L0.C4', cat: 'weapon', tier: 'gold', landRound: 4, landSeat: 0, landed: true }];
  assert.ok(G2.move(s, 0, 'L0.C4'));
  assert.deepStrictEqual(plain([s.players[0].hp, s.players[0].weapon, s.players[0].shield, s.players[0].epic]), [3, false, false, null]);
  assert.deepStrictEqual(plain([s.items['L0.O5'].readyAt, s.items['L0.C5'].readyAt, s.drops.length]), [1, 1, 1]);
  assert.ok(G2.epicAt(s, 'L0.C4'), 'the epic stays');
  // landing: infected + human on the node -> the human, whatever the seat order
  for (const [inf, hum] of [[0, 1], [1, 0]]) {
    const l = infectionState(G2, [inf]);
    l.players[inf].node = 'L0.C4'; l.players[hum].node = 'L0.C4';
    l.epics = [{ node: 'L0.C4', cat: 'weapon', tier: 'silver', landRound: 5, landSeat: 0, landed: false }];
    G2.landEpics(l);
    assert.strictEqual(l.players[hum].epic.cat, 'weapon');
    assert.strictEqual(l.players[inf].epic, null);
    assert.deepStrictEqual(plain([l.players[inf].node, l.players[hum].node]), ['L0.C4', 'L0.C4'], 'nobody stepped off');
  }
  // an infected alone: the epic lies on the node
  const a = infectionState(G2);
  a.players[0].node = 'L0.C4';
  a.epics = [{ node: 'L0.C4', cat: 'weapon', tier: 'silver', landRound: 5, landSeat: 0, landed: false }];
  G2.landEpics(a);
  assert.strictEqual(a.players[0].epic, null);
  assert.strictEqual(a.epics[0].landed, true);
});

test('infection: reachable for infected: free + exactly-one-human nodes; not 2-figure or infected-only nodes', () => {
  const G2 = load();
  const s = infectionState(G2, [0, 3]);
  s.actions = 2;
  s.players[1].node = 'L0.C5';    // human, dist 2
  s.players[2].node = 'L0.OP1';   // human, dist 1
  s.players[3].node = 'L0.OP2';   // infected, dist 1
  let r = plain(G2.reachable(s, 0));
  assert.deepStrictEqual(r, { 'L0.OP1': 1, 'L0.OP3': 1, 'L0.O5': 1, 'L0.C5': 2 });
  s.players[3].node = 'L0.OP1';   // human + infected
  r = plain(G2.reachable(s, 0));
  assert.deepStrictEqual(r, { 'L0.OP2': 1, 'L0.OP3': 1, 'L0.O5': 1, 'L0.C5': 2 });
  assert.strictEqual(G2.move(s, 0, 'L0.OP1'), false);
  // a human still never ends on an occupied node (no sword)
  s.turn = 1; s.actions = 6;
  const h = plain(G2.reachable(s, 1));
  for (const n of ['L0.OP1', 'L0.P']) assert.strictEqual(h[n], undefined, n);
});

test('infection: infected move onto a human across an epic: no swordHit, human HP, state.struck and bites unchanged', () => {
  const G2 = load();
  const s = infectionState(G2);
  s.actions = 3;
  s.players[1].node = 'L0.C5';
  s.epics = [{ node: 'L0.O5', cat: 'sword', tier: 'gold', landRound: 4, landSeat: 0, landed: true }];
  assert.strictEqual(G2.strikeVictim(s, 0, 'L0.C5'), null);
  assert.deepStrictEqual(plain(G2.walkedPath(s, 0, 'L0.C5')), ['L0.P', 'L0.O5', 'L0.C5']);
  assert.ok(G2.move(s, 0, 'L0.C5'));
  assert.strictEqual(s.players[0].node, 'L0.C5');
  assert.deepStrictEqual(plain([s.players[1].hp, s.players[1].node, s.struck, s.bites, s.actions]), [G2.MAX_HP, 'L0.C5', false, 0, 1]);
  const t = fxTypes(s);
  assert.ok(!t.includes('swordHit') && !t.includes('epicPick'), t.join());
  assert.ok(G2.epicAt(s, 'L0.O5'));
});

test('infection: bite: 1 step, 1 dmg, shield epic then shield absorb and count, cap 2, same node only; steps left usable after', () => {
  const G2 = load();
  const s = infectionState(G2);
  s.actions = 4;
  s.players[1].node = 'L0.P';
  s.players[2].node = 'L0.O5';
  assert.strictEqual(G2.canBite(s, 0, 2), false, 'not on its node');
  for (const bad of ['1', -1, 4, null, undefined, 1.5, 'z1', 0]) assert.strictEqual(G2.canBite(s, 0, bad), false, String(bad));
  assert.strictEqual(G2.bite(s, 0, 2), null);
  assert.ok(G2.canBite(s, 0, 1));
  assert.deepStrictEqual(plain(G2.bite(s, 0, 1)), { damage: 1, shielded: false, epicShield: false, converted: false });
  assert.deepStrictEqual(plain([s.players[1].hp, s.actions, s.bites, s.stats.bites[0]]), [G2.MAX_HP - 1, 3, 1, 1]);
  assert.deepStrictEqual(plain(G2.drainFx(s)), [{ type: 'bite', pid: 0, target: 1, damage: 1, shielded: false, converted: false }]);
  // the silver shield epic absorbs and the bite still counts
  G2.giveEpic(s, 1, { cat: 'shield', tier: 'silver' });
  assert.deepStrictEqual(plain(G2.bite(s, 0, 1)), { damage: 0, shielded: true, epicShield: true, converted: false });
  assert.deepStrictEqual(plain([s.players[1].hp, s.actions, s.bites]), [G2.MAX_HP - 1, 2, 2]);
  assert.strictEqual(G2.canBite(s, 0, 1), false, 'cap 2');
  assert.strictEqual(G2.bite(s, 0, 1), null);
  // steps left: the infected walks on
  assert.ok(G2.move(s, 0, 'L0.C5'));
  assert.strictEqual(s.actions, 0);
  // next turn (counter resets with the roll): the normal shield absorbs, counted
  s.turn = 1; G2.endTurn(s);
  while (s.turn !== 0) G2.endTurn(s);
  assert.strictEqual(s.bites, 0);
  s.players[0].node = 'L0.P'; s.players[1].epic = null; s.players[1].shield = true;
  G2.rollActions(s, () => 0.5);
  assert.strictEqual(s.bites, 0);
  assert.deepStrictEqual(plain(G2.bite(s, 0, 1)), { damage: 0, shielded: true, epicShield: false, converted: false });
  assert.deepStrictEqual(plain([s.players[1].shield, s.players[1].hp, s.bites]), [false, G2.MAX_HP - 1, 1]);
  // no bite with 0 steps, out of turn, on an infected, by a human
  s.actions = 0;
  assert.strictEqual(G2.canBite(s, 0, 1), false);
  s.actions = 3; s.turn = 1;
  assert.strictEqual(G2.canBite(s, 0, 1), false, 'not its turn');
  assert.strictEqual(G2.canBite(s, 1, 0), false, 'a human cannot bite');
  const v = infectionState(G2, [0, 1]);
  v.players[1].node = 'L0.P';
  assert.strictEqual(G2.canBite(v, 0, 1), false, 'no bite on an infected');
  // other modes: never
  const c = coopState(G2);
  c.players[1].node = 'L0.P';
  assert.strictEqual(G2.canBite(c, 0, 1), false);
});

test('infection: bite kill converts: alive, team I, hp 4, items/charges cleared, epic expired, own mines removed (fx mineGone conv), fx infect', () => {
  const G2 = load();
  const s = infectionState(G2);
  const v = s.players[1];
  v.node = 'L0.P'; v.hp = 1; v.weapon = true; v.burst = 3; v.speed = [3]; v.mines = 2;
  G2.giveEpic(s, 1, { cat: 'weapon', tier: 'gold' });
  s.mines = [{ owner: 1, node: 'R0.O5', until: 9, hidden: false }, { owner: 2, node: 'L2.O5', until: 9, hidden: true },
             { owner: 1, node: 'R1.O5', until: 9, hidden: true }];
  const r = G2.bite(s, 0, 1);
  assert.deepStrictEqual(plain(r), { damage: 1, shielded: false, epicShield: false, converted: true });
  assert.deepStrictEqual(plain([v.alive, v.team, v.hp, v.weapon, v.burst, v.speed, v.shield, v.mines, v.epic, v.node]),
    [true, G2.TEAM_I, G2.INFECT_HP, false, 0, [], false, 0, null, 'L0.P']);
  assert.deepStrictEqual(plain(s.mines), [{ owner: 2, node: 'L2.O5', until: 9, hidden: true }], 'only its own mines removed');
  assert.deepStrictEqual(plain(G2.drainFx(s)), [
    { type: 'epicExpire', pid: 1, cat: 'weapon', tier: 'gold', died: true },
    { type: 'bite', pid: 0, target: 1, damage: 1, shielded: false, converted: true },
    { type: 'mineGone', owner: 1, node: 'R0.O5', hidden: false, conv: true },
    { type: 'mineGone', owner: 1, node: 'R1.O5', hidden: true, conv: true },
    { type: 'infect', pid: 1, by: 0, node: 'L0.P' }]);
  assert.deepStrictEqual(plain([s.stats.infectedAt[1], s.stats.infectedBy[1], s.stats.lastVictim, s.stats.bites[0]]), [5, 0, 1, 1]);
  assert.strictEqual(s.over, null);
  assert.strictEqual(G2.isInfected(s, 1), true);
  assert.strictEqual(G2.canBite(s, 0, 1), false, 'now a teammate');
});

test('infection: final bite on the last human: over, winTeam I, lastVictim set, won[] false for lastVictim, roundsSurvived set, no further turn/roll', () => {
  const G2 = load();
  const s = infectionState(G2, [0, 1, 2]);
  s.round = 7;
  s.players[3].node = 'L0.P'; s.players[3].hp = 2;
  assert.strictEqual(G2.bite(s, 0, 3).converted, false);
  assert.strictEqual(s.over, null);
  assert.strictEqual(G2.bite(s, 0, 3).converted, true);
  assert.deepStrictEqual(plain([s.over, s.winTeam, s.winner, s.stats.lastVictim, s.stats.roundsSurvived]), ['end', G2.TEAM_I, null, 3, 6]);
  assert.deepStrictEqual(plain(G2.infectWon(s)), [true, true, true, false]);
  assert.strictEqual(G2.canBite(s, 0, 3), false);
  const before = plain([s.turn, s.round, s.actions]);
  G2.endTurn(s);
  assert.deepStrictEqual(plain([s.turn, s.round, s.actions]), before, 'no further turn');
  assert.strictEqual(G2.move(s, 0, 'L0.O5'), false);
  // multiplayer flag does not matter, nor real humans being alive
  const m = infectionState(G2, [1, 2, 3]);
  m.multi = false;
  m.turn = 1; m.players[0].node = 'R0.P'; m.players[0].hp = 1;
  G2.bite(m, 1, 0);
  assert.deepStrictEqual(plain([m.over, m.winTeam]), ['end', G2.TEAM_I]);
  assert.strictEqual(G2.infectWon(infectionState(G2)), null, 'no result while running');
});

test('infection: survival: round INFECT_ROUNDS fully played with a human left → winTeam H, round INFECT_ROUNDS; a down infected in seat 0 does not respawn at that wrap', () => {
  const G2 = load();
  const mk = round => {
    const s = infectionState(G2);
    s.round = round; s.turn = 3;
    s.players[0].alive = false; s.players[0].hp = 0; s.players[0].deathD = 3;
    s.epics = [{ node: 'L1.C4', cat: 'heal', tier: 'gold', landRound: round + 1, landSeat: 0, landed: false }];
    return s;
  };
  const s = mk(G2.INFECT_ROUNDS);
  G2.endTurn(s);
  assert.deepStrictEqual(plain([s.over, s.winTeam, s.winner, s.round, s.stats.roundsSurvived]), ['end', G2.TEAM_H, null, G2.INFECT_ROUNDS, G2.INFECT_ROUNDS]);
  assert.strictEqual(s.players[0].alive, false, 'no respawn');
  assert.strictEqual(s.epics[0].landed, false, 'no landing');
  assert.ok(!fxTypes(s).includes('infectRise'));
  assert.deepStrictEqual(plain(G2.infectWon(s)), [false, true, true, true]);
  // one round earlier: the wrap respawns seat 0, which plays
  const e = mk(G2.INFECT_ROUNDS - 1);
  G2.endTurn(e);
  assert.deepStrictEqual(plain([e.over, e.round, e.turn, e.players[0].alive]), [null, G2.INFECT_ROUNDS, 0, true]);
  assert.ok(fxTypes(e).includes('infectRise'));
  // humans (team H) of a versus game never end it this way
  const v = G2.newGame('ACTG', G2.makeRng(2));
  v.round = G2.INFECT_ROUNDS; v.turn = 3; G2.endTurn(v);
  assert.deepStrictEqual([v.over, v.round], [null, G2.INFECT_ROUNDS + 1]);
});

test('infection: converted seat acts later in the same round as infected with 2d4+1', () => {
  const G2 = load();
  const s = infectionState(G2);
  s.players[2].node = 'L0.P'; s.players[2].hp = 1;
  assert.ok(G2.bite(s, 0, 2).converted);
  G2.endTurn(s);
  assert.strictEqual(s.turn, 1);
  G2.rollActions(s, seq([0.0, 0.99]));
  assert.deepStrictEqual(plain(s.lastDice), [1, 4], 'human: 2d4');
  G2.endTurn(s);
  assert.deepStrictEqual([s.turn, s.round], [2, 5]);
  G2.rollActions(s, () => 0.99);
  assert.deepStrictEqual(plain([s.lastDice, s.actions]), [[4, 4], 9]);   // was [[4], 5] (pack 1d4+1)
  assert.strictEqual(G2.reachable(s, 2)['L0.OP1'], 1, 'moves as infected');
});

test('infection: down/respawn: fx infectDown with kill credit (shot, strike, mine owner); respawn at its next turn in [max(3,deathD), +1] of the nearest human, empty node, seeded', () => {
  const G2 = load();
  // shot
  const s = infectionState(G2);
  s.players[0].hp = 1; s.turn = 1; s.players[1].node = 'L0.C5';
  const r = G2.shoot(s, 1, 0, ROLL6);
  assert.strictEqual(r.damage, 1);
  assert.deepStrictEqual(plain([s.players[0].alive, s.players[0].deathD, s.stats.kills[1], s.over]), [false, 2, 1, null]);
  assert.deepStrictEqual(plain(G2.drainFx(s)).filter(f => f.type === 'infectDown'), [{ type: 'infectDown', pid: 0, by: 1, node: 'L0.P' }]);
  // a down infected is no target
  s.actions = 6;
  assert.strictEqual(G2.canShoot(s, 1, 0), false);
  // strike
  const k = infectionState(G2);
  k.turn = 1; k.players[1].node = 'L0.C5'; k.players[0].node = 'L0.O5'; k.players[0].hp = 2;
  G2.giveEpic(k, 1, { cat: 'sword', tier: 'gold' });
  assert.ok(G2.move(k, 1, 'L0.O5'));
  assert.deepStrictEqual(plain([k.players[0].alive, k.stats.kills[1], k.players[1].node]), [false, 1, 'L0.O5']);
  assert.deepStrictEqual(plain(G2.drainFx(k)).filter(f => f.type === 'infectDown'), [{ type: 'infectDown', pid: 0, by: 1, node: 'L0.O5' }]);
  // mine: credit to its owner, the move stops there, no steps left
  const m = infectionState(G2);
  m.players[0].hp = 1;
  m.mines = [{ owner: 2, node: 'L0.O5', until: 9, hidden: true }];
  assert.ok(G2.move(m, 0, 'L0.C5'));
  assert.deepStrictEqual(plain([m.players[0].alive, m.players[0].node, m.stats.kills[2], m.actions, m.over]), [false, 'L0.O5', 1, 0, null]);
  assert.deepStrictEqual(plain(G2.drainFx(m)).filter(f => f.type === 'infectDown'), [{ type: 'infectDown', pid: 0, by: 2, node: 'L0.O5' }]);
  // respawn at its own next turn (seatActs: the down seat is not skipped)
  for (const deathD of [2, 3, 7]) {
    const t = infectionState(G2, [3]);
    t.players[3].alive = false; t.players[3].hp = 0; t.players[3].deathD = deathD;
    t.turn = 2;
    t.mines = [{ owner: 1, node: 'L1.C4', until: 9, hidden: false }];
    t.epics = [{ node: 'L1.C3', cat: 'heal', tier: 'gold', landRound: 4, landSeat: 0, landed: true }];
    const copy = plain(t);
    G2.endTurn(t);
    assert.deepStrictEqual([t.turn, t.round], [3, 5]);
    const p = t.players[3];
    assert.deepStrictEqual(plain([p.alive, p.hp]), [true, G2.INFECT_HP]);
    assert.ok(!('deathD' in p), 'deathD cleared');
    const lo = Math.max(3, deathD);
    const near = Math.min(...[0, 1, 2].map(i => G2.distances(t.map, t.players[i].node)[p.node]));
    assert.ok(near >= lo && near <= lo + 1, 'deathD ' + deathD + ': ' + near);
    assert.ok(!t.map.itemIds.includes(p.node) && p.node !== 'L1.C4' && p.node !== 'L1.C3');
    assert.ok([0, 1, 2].every(i => t.players[i].node !== p.node));
    assert.deepStrictEqual(plain(G2.drainFx(t)).filter(f => f.type === 'infectRise'), [{ type: 'infectRise', pid: 3, node: p.node }]);
    // seeded: the same state gives the same node; another infectSeed may not
    G2.endTurn(copy);
    assert.strictEqual(copy.players[3].node, p.node);
  }
  const nodes = {};
  for (let seed = 1; seed <= 20; seed++) {
    const t = infectionState(G2, [3]);
    t.players[3].alive = false; t.players[3].deathD = 0; t.turn = 2; t.infectSeed = seed;
    G2.endTurn(t);
    nodes[t.players[3].node] = true;
  }
  assert.ok(Object.keys(nodes).length > 1, 'drawn from infectSeed');
  // respawnInfected directly; fallback when nothing lies in the window: farther nodes are fine
  const f = infectionState(G2, [0]);
  f.players[0].alive = false; f.players[0].deathD = 40;
  const node = G2.respawnInfected(f, 0);
  assert.strictEqual(f.players[0].node, node);
  const fd = Math.min(...[1, 2, 3].map(i => G2.distances(f.map, f.players[i].node)[node]));
  const empty = Object.keys(f.map.nodes).filter(id => !f.map.itemIds.includes(id) && [1, 2, 3].every(i => f.players[i].node !== id));
  const far = Math.max(...empty.map(id => Math.min(...[1, 2, 3].map(i => G2.distances(f.map, f.players[i].node)[id]))));
  assert.strictEqual(fd, far, 'farthest empty node');
});

test('infection: humans cannot shoot/strike each other; human mines hurt infected only; infected stops on a mine, keeps remaining steps; mine under a standing human stays armed', () => {
  const G2 = load();
  const s = infectionState(G2);
  s.turn = 1; s.players[1].node = 'L0.C5'; s.players[2].node = 'L0.C4';
  assert.strictEqual(G2.canShoot(s, 1, 2), false);
  assert.strictEqual(G2.hitChance(s, 1, 2), 0);
  s.players[0].node = 'L1.P';
  G2.giveEpic(s, 1, { cat: 'sword', tier: 'gold' });
  assert.strictEqual(G2.strikeTargets(s, 1)['L0.C4'], undefined);
  // a human walks over another human's mine
  s.mines = [{ owner: 1, node: 'L0.O5', until: 9, hidden: false }];
  s.turn = 2; s.actions = 6;
  assert.ok(G2.move(s, 2, 'L0.P'));
  assert.deepStrictEqual(plain([s.players[2].hp, s.mines.length]), [G2.MAX_HP, 1]);
  // the infected stops on it, keeps its other steps
  const t = infectionState(G2);
  t.mines = [{ owner: 1, node: 'L0.O5', until: 9, hidden: true }];
  t.actions = 5;
  assert.ok(G2.move(t, 0, 'L0.C4'));
  assert.deepStrictEqual(plain([t.players[0].node, t.players[0].hp, t.actions, t.mines.length]), ['L0.O5', G2.INFECT_HP - 1, 4, 0]);
  assert.ok(G2.move(t, 0, 'L0.C4'), 'steps left are usable');
  assert.strictEqual(t.actions, 2);
  // a mine under a standing human: the infected joins the human, the mine stays armed
  const u = infectionState(G2);
  u.players[1].node = 'L0.O5';
  u.mines = [{ owner: 1, node: 'L0.O5', until: 9, hidden: false }];
  assert.ok(G2.move(u, 0, 'L0.O5'));
  assert.deepStrictEqual(plain([u.players[0].node, u.players[0].hp, u.mines.length]), ['L0.O5', G2.INFECT_HP, 1]);
});

test('infection: swordCheck leaves a human sharing with an infected in place when its epic expires', () => {
  const G2 = load();
  const s = infectionState(G2);
  s.players[1].node = 'L0.P';
  G2.giveEpic(s, 1, { cat: 'sword', tier: 'gold' });
  s.round = s.players[1].epic.until;
  G2.expireEpics(s);
  assert.deepStrictEqual(plain([s.players[0].node, s.players[1].node, s.players[1].epic]), ['L0.P', 'L0.P', null]);
  assert.ok(!fxTypes(s).includes('swordStep'));
});

test('infection: hitChance vs an infected on an A base: no defence bonus', () => {
  const G2 = load();
  const s = infectionState(G2);
  s.turn = 1; s.players[1].node = 'L0.C1'; s.players[0].node = 'L0.B';   // L0.B: A base, dist 1
  assert.strictEqual(G2.hitChance(s, 1, 0), 5 / 6);
  const r = G2.shoot(s, 1, 0, () => 0.2);   // roll 2: hits only without the A bonus
  assert.strictEqual(r.hit, true);
  assert.strictEqual(s.players[0].hp, G2.INFECT_HP - 1);
  // a human on an A base keeps the bonus (versus)
  const v = duel(G2, 'L0.C1', 'L0.B');
  assert.strictEqual(G2.hitChance(v, 0, 1), 4 / 6);
});

// --- infection bots ---
// applyBot(G2, s, pid, a, rng) -> boolean — apply a botAction result the way botStep / the sims do
function applyBot(G2, s, pid, a, rng) {
  return !!(a.type === 'move' ? G2.move(s, pid, a.to) : a.type === 'jump' ? G2.jump(s, pid, a.to) :
    a.type === 'mine' ? G2.placeMine(s, pid) : a.type === 'strike' ? G2.swordStrike(s, pid, a.target) :
    a.type === 'bite' ? G2.bite(s, pid, a.target) : G2.shoot(s, pid, a.target, rng));
}

test('infection: infectTarget: nearest human whose node takes the mover; skipNode skips its humans in the fallback too', () => {
  const G2 = load();
  // P1 + P2 (humans) share L0.C5: the nearest node is full, P3 (R2.P) is the target
  const s = infectionState(G2);
  s.players[1].node = 'L0.C5'; s.players[2].node = 'L0.C5';
  assert.strictEqual(G2.infectTarget(s, 'L0.P', null).pid, 3);
  // every human on a full node: the nearest one at all (fallback), with its path
  const f = infectionState(G2, [0, 3]);
  f.players[1].node = 'L0.C5'; f.players[2].node = 'L0.C5'; f.players[3].node = 'L0.C4';
  assert.deepStrictEqual(plain(G2.infectTarget(f, 'L0.P', null)), { pid: 1, dist: 2, path: ['L0.P', 'L0.O5', 'L0.C5'] });
  // a human on the mover's own node counts (dist 0) unless skipped
  const k = infectionState(G2, [0, 3]);
  k.players[1].node = 'L0.P'; k.players[2].node = 'L0.C5'; k.players[3].node = 'L0.C5';
  assert.deepStrictEqual(plain(G2.infectTarget(k, 'L0.P', null)), { pid: 1, dist: 0, path: ['L0.P'] });
  // skipped (bites used up): the fallback heads for the next human (P2, full node), not the skipped one
  assert.deepStrictEqual(plain(G2.infectTarget(k, 'L0.P', 'L0.P')), { pid: 2, dist: 2, path: ['L0.P', 'L0.O5', 'L0.C5'] });
  // only skipped humans left: null
  const o = infectionState(G2, [0, 2, 3]);
  o.players[1].node = 'L0.P';
  assert.strictEqual(G2.infectTarget(o, 'L0.P', 'L0.P'), null);
});

test('infection: respawn middle fallback: no empty node in [lo, lo+1] but farther ones exist → drawn from those >= lo', () => {
  const G2 = load();
  const make = seed => {
    const t = infectionState(G2, [0]);
    t.players[0].alive = false; t.players[0].deathD = 4; t.infectSeed = seed;
    // block every node at nearest-human distance 4 or 5 with a live public mine
    const near = id => Math.min(...[1, 2, 3].map(i => G2.distances(t.map, t.players[i].node)[id]));
    t.mines = Object.keys(t.map.nodes).filter(id => near(id) === 4 || near(id) === 5).map(id => ({ owner: 1, node: id, until: 99, hidden: false }));
    return { t, near };
  };
  const nodes = {};
  for (let seed = 1; seed <= 20; seed++) {
    const { t, near } = make(seed);
    const node = G2.respawnInfected(t, 0);
    assert.ok(near(node) >= 6, 'beyond the window: ' + node + ' at ' + near(node));
    assert.ok(!t.map.itemIds.includes(node) && !t.mines.some(m => m.node === node));
    nodes[node] = true;
  }
  assert.ok(Object.keys(nodes).length > 1, 'drawn, not the single farthest node');
});

test('infection: infected bot: walks to the nearest human, bites twice, then heads for the next human; prefers a reachable second human over a blocked nearest one; waits next to a full node; same decisions with hidden mines added/removed; never returns a move to its own node', () => {
  const G2 = load();
  // chase, bite x2, then on toward P2 with the step left
  const s = infectionState(G2);
  s.players[1].node = 'L0.C4'; s.players[2].node = 'L0.C1';
  s.actions = 6;
  assert.deepStrictEqual(plain(G2.botAction(s, 0)), { type: 'move', to: 'L0.C4' });
  assert.ok(G2.move(s, 0, 'L0.C4'));
  assert.deepStrictEqual(plain(G2.botAction(s, 0)), { type: 'bite', target: 1 });
  assert.ok(G2.bite(s, 0, 1));
  assert.deepStrictEqual(plain(G2.botAction(s, 0)), { type: 'bite', target: 1 });
  assert.ok(G2.bite(s, 0, 1));
  assert.strictEqual(s.actions, 1);
  const a = G2.botAction(s, 0);
  assert.strictEqual(a.type, 'move');
  const path = G2.shortestPath(s.map, 'L0.C4', 'L0.C1');
  assert.strictEqual(a.to, path[1], 'one step toward P2');
  assert.ok(G2.move(s, 0, a.to));
  assert.deepStrictEqual(plain(G2.botAction(s, 0)), { type: 'end' });
  // the nearest human shares its node with another human: go for the reachable one
  const r = infectionState(G2);
  r.players[1].node = 'L0.C5'; r.players[3].node = 'L0.C5'; r.players[2].node = 'L0.C4';
  assert.deepStrictEqual(plain(G2.botAction(r, 0)), { type: 'move', to: 'L0.C4' });
  // every human on a full node: walk next to the nearest and wait
  const w = infectionState(G2, [0, 3]);
  w.players[1].node = 'L0.C5'; w.players[2].node = 'L0.C5'; w.players[3].node = 'L0.C4';
  assert.deepStrictEqual(plain(G2.botAction(w, 0)), { type: 'move', to: 'L0.O5' });
  assert.ok(G2.move(w, 0, 'L0.O5'));
  assert.deepStrictEqual(plain(G2.botAction(w, 0)), { type: 'end' });
  // too far to reach this turn: the farthest legal node on the path
  const f = infectionState(G2);
  f.actions = 3;
  const fa = G2.botAction(f, 0), fp = G2.shortestPath(f.map, 'L0.P', G2.infectTarget(f, 'L0.P', null).path.slice(-1)[0]);
  assert.deepStrictEqual(plain(fa), { type: 'move', to: fp[3] });
  // mines (hidden or public) change nothing
  for (const st of [infectionState(G2), r, f]) {
    const before = plain(G2.botAction(st, 0));
    st.mines = ['L0.O5', 'L0.C5', 'L0.C4', fp[2]].map((node, i) => ({ owner: 1, node, until: 99, hidden: i % 2 === 0 }));
    assert.deepStrictEqual(plain(G2.botAction(st, 0)), before);
  }
  // bites used up, the only human on its node: end (never a move to its own node)
  const o = infectionState(G2, [0, 2, 3]);
  o.players[1].node = 'L0.P'; o.bites = G2.INFECT_BITE_CAP;
  assert.deepStrictEqual(plain(G2.botAction(o, 0)), { type: 'end' });
  // every profile plays the same infected
  for (const prof of G2.PROFILES) {
    const t = infectionState(G2);
    t.players[0].profile = prof; t.players[1].node = 'L0.C4';
    assert.deepStrictEqual(plain(G2.botAction(t, 0)), { type: 'move', to: 'L0.C4' });
  }
});

test('infection: human bots: 2 alive infected do not throw (no sh); all infected down → bot still moves/collects', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    const s = infectionState(G2, [0, 2]);
    s.turn = 1; s.players[1].profile = prof; s.players[1].node = 'L0.C3';
    s.players[0].node = 'L0.C5'; s.players[2].node = 'L0.O3';
    const a = G2.botAction(s, 1);
    assert.ok(['shoot', 'move', 'end', 'mine'].includes(a.type), prof + ' ' + a.type);
    if (a.type === 'shoot') assert.ok(G2.isInfected(s, a.target), 'shoots an infected');
    assert.ok(applyBot(G2, s, 1, a, ROLL6) || a.type === 'end');
    // all infected down: no enemies, still takes the item in reach
    const d = infectionState(G2, [0]);
    d.turn = 1; d.players[1].profile = prof; d.players[1].hp = 2;
    d.players[0].alive = false; d.players[0].deathD = 3;
    d.items['R0.OP1'] = { type: 'heal', readyAt: 1 };
    assert.deepStrictEqual(plain(G2.botAction(d, 1)), { type: 'move', to: 'R0.OP1' }, prof);
  }
});

test('infection: bots legal: 50 seeded 4-bot infection games, every botAction accepted, each game ends', () => {
  const G2 = load();
  let bites = 0, conversions = 0, downs = 0, infectedWins = 0;
  for (let seed = 500; seed < 550; seed++) {
    const rng = G2.makeRng(seed);
    const s = G2.newGame('ACTG', rng, [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'infection' });
    s.players.forEach((p, i) => { p.profile = G2.PROFILES[(i + seed) % 4]; });
    let turns = 0;
    while (s.over === null) {
      assert.ok(++turns < 200, 'game ends');
      const pid = s.turn;
      G2.rollActions(s, rng);
      let steps = 0;
      for (; steps < 40; steps++) {
        const node = s.players[pid].node, inf = G2.isInfected(s, pid);
        const a = G2.botAction(s, pid);
        if (a.type === 'end') break;
        if (inf) {
          assert.ok(a.type === 'move' || a.type === 'bite', 'infected: ' + a.type);
          if (a.type === 'move') assert.notStrictEqual(a.to, node, 'no move to its own node');
        } else if (a.target !== undefined) assert.ok(G2.isInfected(s, a.target), 'humans only target infected');
        assert.ok(applyBot(G2, s, pid, a, rng), 'seed ' + seed + ' P' + pid + ' ' + JSON.stringify(a));
        if (s.over !== null) break;
      }
      assert.ok(steps < 40, 'step cap');
      for (const f of G2.drainFx(s)) {
        if (f.type === 'bite') bites++;
        if (f.type === 'infect') conversions++;
        if (f.type === 'infectDown') downs++;
      }
      G2.endTurn(s);
    }
    assert.strictEqual(s.over, 'end');
    if (s.winTeam === G2.TEAM_I) infectedWins++;
  }
  assert.ok(bites > 0 && conversions > 0 && downs > 0, [bites, conversions, downs].join(' '));
  assert.ok(infectedWins > 0 && infectedWins < 50, 'both sides win: ' + infectedWins);
});

test('infection: botZombieDmg(D, shc, dice, cap[, plus]): co-op (1, Infinity) equals the old formula; infection dice and bite cap', () => {
  const G2 = load();
  for (let D = 0; D <= 6; D++) for (let shc = 0; shc <= 2; shc++) {
    let e = 0;
    for (let st = 1; st <= 4; st++) e += Math.max(0, st - D - shc);
    assert.strictEqual(G2.botZombieDmg(D, shc, 1, Infinity), e / 4, D + '/' + shc);
    assert.strictEqual(G2.botZombieDmg(D, shc), e / 4, 'defaults');
  }
  // lone 2d4 on our node, cap 2: always 2 bites; 1 absorbed → 1
  assert.strictEqual(G2.botZombieDmg(0, 0, 2, 2), 2);
  assert.strictEqual(G2.botZombieDmg(0, 1, 2, 2), 1);
  // 2d4 from 7 away: sum 8 → 1 bite (1/16); sum 9+ impossible
  assert.strictEqual(G2.botZombieDmg(7, 0, 2, 2), 1 / 16);
  // pack 1d4+1 = 2..5 from 3 away: 4 → 1, 5 → 2 → 3/4
  assert.strictEqual(G2.botZombieDmg(3, 0, 1, 2, 1), 0.75);
});

// --- relay (Primer Relay: carry the primer token home) ---
// relayState: 4 human seats, relay, items/epics/mines cleared, P0 L1.P, P1 L3.P, P2 R1.P, P3 R3.P, token live on L1.B
function relayState(G2) {
  const s = G2.newGame('ACTG', G2.makeRng(1), [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'relay' });
  s.items = {}; s.epics = []; s.mines = []; s.fx = [];
  ['L1.P', 'L3.P', 'R1.P', 'R3.P'].forEach((n, i) => { s.players[i].node = n; s.players[i].home = n; });
  s.players.forEach(p => { p.weapon = false; p.burst = 0; p.shield = false; p.speed = []; p.mines = 0; p.epic = null; p.alive = true; p.hp = G2.MAX_HP; });
  s.relay = { spot: 0, live: true, carrier: null, at: null, held: 0, score: [0, 0, 0, 0] };
  s.round = 3; s.turn = 0; s.actions = 6; s.freeMoves = 0; s.shots = 0;
  return s;
}
// L1.B -> L1.P (P0's home) is 6 bonds: L1.B L1.C1 L1.O4 L1.C4 L1.C5 L1.O5 L1.P; L0.O3 lies one bond beyond L1.P
const toHome = ['L1.B', 'L1.C1', 'L1.O4', 'L1.C4', 'L1.C5', 'L1.O5', 'L1.P'];

test('relay: constants and MODES', () => {
  const G2 = load();
  assert.deepStrictEqual(Array.from(G2.MODES), ['versus', 'coop', 'teams', 'infection', 'relay', 'boss']);
  assert.deepStrictEqual([G2.RELAY_WIN, G2.RELAY_HOLD, G2.RELAY_CARRIER_DICE], [2, 5, 1]);   // RELAY_CARRIER_DICE replaced RELAY_CARRIER_SLOW (2026-12-12)
  assert.strictEqual(G2.RELAY_ROUNDS, undefined, 'no round cap (Máté 2026-12-12)');
  assert.strictEqual(G2.RELAY_CARRIER_SLOW, undefined);
});

test('relay: newGame fields', () => {
  const G2 = load();
  for (let seed = 1; seed <= 20; seed++) {
    const r1 = G2.makeRng(seed), r2 = G2.makeRng(seed);
    const v = G2.newGame('ACTG', r1), s = G2.newGame('ACTG', r2, null, { mode: 'relay' });
    assert.strictEqual(s.mode, 'relay');
    assert.deepStrictEqual(plain(s.players.map(p => p.node)).sort(), ['L1.P', 'L3.P', 'R1.P', 'R3.P']);
    s.players.forEach(p => { assert.strictEqual(p.home, p.node); assert.strictEqual(p.team, p.id); });
    // one weapon on an O of each phosphate nobody starts on (L0, L2, R0, R2)
    const weapons = Object.keys(s.items).filter(k => s.items[k].type === 'weapon').map(k => k.split('.')[0]).sort();
    assert.deepStrictEqual(weapons, ['L0', 'L2', 'R0', 'R2']);
    assert.deepStrictEqual(plain(s.relay), { spot: 0, live: true, carrier: null, at: null, held: 0, score: [0, 0, 0, 0] });
    // same draws as versus: profiles, item / epic streams and the rng left at the same point
    assert.deepStrictEqual(plain(s.players.map(p => p.profile)), plain(v.players.map(p => p.profile)));
    assert.deepStrictEqual([s.itemSeed, s.epicSeed], [v.itemSeed, v.epicSeed]);
    assert.deepStrictEqual([r1(), r1()], [r2(), r2()]);
    // the same seat permutation as versus (relayStarts[i] in place of map.starts[i])
    const vs = Array.from(v.map.starts), rs = Array.from(G2.relayStarts(s.map));
    assert.deepStrictEqual(plain(s.players.map(p => rs.indexOf(p.node))), plain(v.players.map(p => vs.indexOf(p.node))));
  }
  for (const mode of ['versus', 'coop', 'teams', 'infection']) {
    const o = G2.newGame('ACTG', G2.makeRng(3), null, { mode });
    assert.ok(!('relay' in o), mode + ' has no relay');
    o.players.forEach(p => assert.ok(!('home' in p), mode + ' player has no home'));
  }
});

test('relay: versus/coop/teams/infection starts, items, profiles and the next 20 dice identical to before relay', () => {
  const G2 = load();
  const crypto = require('crypto');
  // digests taken at HEAD c7ded62 (before relay) with the same recipe
  const want = { 'versus:1': 'e7358f3dd7176640', 'versus:7': 'e36938a8e57dc43f', 'versus:42': 'ec86f4b4fb560ddf',
    'coop:1': '66f0bdb8f2d55479', 'coop:7': '013d04bf2e7513a5', 'coop:42': 'fbd9df190811de8b',
    'teams:1': 'f726d9033d1338a8', 'teams:7': 'b0c1f7d7f94732df', 'teams:42': '6be400b9a3c5b0e8',
    'infection:1': '3a62f41ea6407791', 'infection:7': 'a00e45f44a0debe8', 'infection:42': '4ceb168e49a4550d' };
  for (const key in want) {
    const [mode, seed] = key.split(':');
    const rng = G2.makeRng(+seed);
    const s = G2.newGame('ACTG', rng, null, { mode });
    const dice = [];
    for (let t = 0; t < 20; t++) { G2.rollActions(s, rng); dice.push(Array.from(s.lastDice)); G2.endTurn(s); }
    const snap = JSON.stringify([s.players.map(p => [p.node, p.profile, p.team, p.hp]), s.items, s.itemSeed, s.epicSeed, dice, rng()]);
    assert.strictEqual(crypto.createHash('sha256').update(snap).digest('hex').slice(0, 16), want[key], key);
  }
});

test('relay: spots and distances', () => {
  const G2 = load();
  const map = G2.buildMap('ACTG');
  assert.deepStrictEqual(Array.from(G2.relayStarts(map)), ['L1.P', 'L3.P', 'R1.P', 'R3.P']);
  assert.deepStrictEqual(Array.from(G2.relaySpots(map)), ['L1.B', 'R1.B']);
  const d = h => [G2.distances(map, h)['L1.B'], G2.distances(map, h)['R1.B']];
  assert.deepStrictEqual([d('L1.P'), d('L3.P'), d('R1.P'), d('R3.P')], [[6, 13], [11, 6], [13, 6], [6, 11]]);
  // general n: k = floor((n-1)/2)
  const m6 = G2.buildMap('ACTGAC');
  assert.deepStrictEqual(Array.from(G2.relayStarts(m6)), ['L2.P', 'L5.P', 'R2.P', 'R5.P']);
  assert.deepStrictEqual(Array.from(G2.relaySpots(m6)), ['L2.B', 'R2.B']);
});

test('relay: pickup and pass-through home delivery', () => {
  const G2 = load();
  const s = relayState(G2);
  assert.deepStrictEqual(plain(G2.relayPickups(s)), ['L1.B']);
  assert.strictEqual(G2.relayTarget(s), null);
  assert.ok(G2.move(s, 0, 'L1.B'));
  assert.deepStrictEqual(plain(s.relay), { spot: 0, live: true, carrier: 0, at: null, held: 0, score: [0, 0, 0, 0] });
  assert.deepStrictEqual(plain(G2.relayPickups(s)), []);
  assert.strictEqual(G2.relayTarget(s), 'L1.P');
  assert.deepStrictEqual(plain(G2.drainFx(s)), [{ type: 'relayPick', pid: 0, node: 'L1.B' }]);
  // next own turn: carry it through home (L1.P) on to L0.O3: delivered on the way, the move goes on
  s.turn = 0; s.actions = 7;
  assert.ok(G2.move(s, 0, 'L0.O3'));
  assert.strictEqual(s.players[0].node, 'L0.O3');
  assert.strictEqual(s.actions, 0);
  assert.deepStrictEqual(plain(s.relay), { spot: 1, live: false, carrier: null, at: null, held: 0, score: [1, 0, 0, 0] });
  assert.deepStrictEqual(plain(G2.drainFx(s)), [
    { type: 'relayDeliver', pid: 0, node: 'L1.P', score: 1 },
    { type: 'relaySpot', node: 'R1.B', next: 'L1.B' }]);
  assert.strictEqual(s.over, null);
  // the new spot is not live until the next turn starts
  assert.deepStrictEqual(plain(G2.relayPickups(s)), []);
  G2.endTurn(s);
  assert.strictEqual(s.relay.live, true);
  assert.deepStrictEqual(plain(G2.relayPickups(s)), ['R1.B']);
  // P2 collects on R1.B and ends on its home R1.P: spots alternate back to L1.B
  s.turn = 2; s.actions = 6;
  assert.ok(G2.move(s, 2, 'R1.B'));
  assert.strictEqual(s.relay.carrier, 2);
  s.actions = 6;
  assert.ok(G2.move(s, 2, 'R1.P'));
  assert.deepStrictEqual(plain(s.relay), { spot: 0, live: false, carrier: null, at: null, held: 0, score: [1, 0, 1, 0] });
  G2.endTurn(s);
  assert.deepStrictEqual(plain(G2.relayPickups(s)), ['L1.B']);
});

test('relay: delivering elsewhere does nothing', () => {
  const G2 = load();
  const s = relayState(G2);
  s.turn = 1; s.players[1].node = 'L1.B'; s.relay.carrier = 1; s.actions = 7;
  // P1 (home L3.P) carries it through P0's home L1.P (P0 standing there) to L0.O3
  assert.ok(G2.move(s, 1, 'L0.O3'));
  assert.deepStrictEqual(plain(s.relay), { spot: 0, live: true, carrier: 1, at: null, held: 0, score: [0, 0, 0, 0] });
  assert.deepStrictEqual(fxTypes(s), []);
  // a non-carrier visiting its own home is no delivery either
  s.turn = 0; s.players[0].node = 'L0.O3'; s.players[1].node = 'L3.P'; s.actions = 1;
  assert.ok(G2.move(s, 0, 'L1.P'));
  assert.deepStrictEqual(plain(s.relay.score), [0, 0, 0, 0]);
});

test('relay: a dropped token (relay.at) is picked up by the next visitor, who carries it to their own home', () => {
  const G2 = load();
  const s = relayState(G2);
  s.relay.at = 'L1.C4';
  assert.deepStrictEqual(plain(G2.relayPickups(s)), ['L1.C4']);
  s.turn = 1; s.players[1].node = 'L1.C1'; s.actions = 2;
  assert.ok(G2.move(s, 1, 'L1.C4'));
  assert.deepStrictEqual([s.relay.carrier, s.relay.at], [1, null]);
  assert.strictEqual(G2.relayTarget(s), 'L3.P');
});

test('relay: winning delivery emits no relaySpot fx and sets over', () => {
  const G2 = load();
  const s = relayState(G2);
  s.players[0].node = 'L1.B'; s.relay.carrier = 0; s.relay.score = [1, 0, 0, 0];
  assert.ok(G2.move(s, 0, 'L1.P'));
  assert.ok(!fxTypes(s).includes('relaySpot'), 'no relaySpot fx on winning delivery');
  assert.ok(s.over !== null, 'over is set after winning delivery');
  // multi: same
  const m = relayState(G2);
  m.players[0].node = 'L1.B'; m.relay.carrier = 0; m.relay.score = [1, 0, 0, 0];
  assert.ok(G2.move(m, 0, 'L1.P'));
  assert.ok(!fxTypes(m).includes('relaySpot'), 'no relaySpot fx on winning delivery (multi)');
  assert.deepStrictEqual([m.over, m.winner], ['end', 0]);
});

test('relay: winning delivery ends the move', () => {
  const G2 = load();
  // lethal enemy mine and a heal beyond home: final node home, cost 6, no mine fx, no pickup, winner set
  const s = relayState(G2);
  s.players[0].node = 'L1.B'; s.relay.carrier = 0; s.relay.score = [1, 0, 0, 0];
  s.players[0].hp = 1; s.actions = 8;
  s.mines = [{ owner: 1, node: 'L0.O3', until: 99, hidden: false }];
  s.items = { 'L0.O3': { type: 'heal', readyAt: 1 } };
  assert.deepStrictEqual(plain(G2.walkedPath(s, 0, 'L0.O3')), toHome);
  assert.deepStrictEqual(plain(G2.movePath(s, 0, 'L0.O3')), toHome.concat('L0.O3'));
  assert.ok(G2.move(s, 0, 'L0.O3'));
  assert.strictEqual(s.players[0].node, 'L1.P');
  assert.strictEqual(s.actions, 2);
  assert.strictEqual(s.players[0].hp, 1);
  assert.strictEqual(s.mines.length, 1, 'the mine beyond stays');
  assert.strictEqual(s.items['L0.O3'].readyAt, 1, 'the heal beyond stays');
  assert.deepStrictEqual(plain(s.relay.score), [2, 0, 0, 0]);
  assert.deepStrictEqual([s.over, s.winner], ['end', 0]);
  assert.ok(!fxTypes(s).includes('mineHit'));
  // single player: P0's win is 'win', a bot's is 'lose'
  const w = relayState(G2); w.multi = false;
  w.players[0].node = 'L1.B'; w.relay.carrier = 0; w.relay.score = [1, 0, 0, 0];
  assert.ok(G2.move(w, 0, 'L1.P'));
  assert.strictEqual(w.over, 'win');
  const l = relayState(G2); l.multi = false;
  l.turn = 2; l.players[2].node = 'R1.B'; l.relay.carrier = 2; l.relay.score = [0, 0, 1, 0];
  assert.ok(G2.move(l, 2, 'R1.P'));
  assert.strictEqual(l.over, 'lose');
  // a pickup on the way counts: a carrier-to-be collecting L1.B then passing home with score 1 is cut at home
  const p = relayState(G2);
  p.relay.at = 'L1.C1'; p.players[0].node = 'L1.B'; p.relay.score = [1, 0, 0, 0]; p.actions = 8;
  assert.deepStrictEqual(plain(G2.walkedPath(p, 0, 'L0.O3')), toHome);
  // a non-carrier's path is never cut
  const n = relayState(G2);
  n.players[0].node = 'L1.B'; n.relay.live = false; n.relay.score = [1, 0, 0, 0]; n.actions = 8;
  assert.deepStrictEqual(plain(G2.walkedPath(n, 0, 'L0.O3')), toHome.concat('L0.O3'));
});

test('relay: winning delivery ends a strike move at home (no strike)', () => {
  const G2 = load();
  const s = relayState(G2);
  s.players[0].node = 'L1.B'; s.relay.carrier = 0; s.relay.score = [1, 0, 0, 0]; s.actions = 8;
  s.players[3].node = 'L0.O3';
  G2.giveEpic(s, 0, { cat: 'sword', tier: 'gold' });
  assert.ok(G2.strikeTargets(s, 0)['L0.O3'] !== undefined, 'L0.O3 is a strike target');
  const path = plain(G2.walkedPath(s, 0, 'L0.O3'));
  assert.strictEqual(path[path.length - 1], 'L1.P');
  assert.ok(G2.move(s, 0, 'L0.O3'));
  assert.strictEqual(s.players[0].node, 'L1.P');
  assert.strictEqual(s.players[3].hp, G2.MAX_HP, 'no strike');
  assert.strictEqual(s.actions, 8 - (path.length - 1));
  assert.deepStrictEqual([s.over, s.winner], ['end', 0]);
  assert.ok(!fxTypes(s).includes('swordHit'));
});

test('relay: occupied home', () => {
  const G2 = load();
  const s = relayState(G2);
  s.players[0].node = 'L1.B'; s.relay.carrier = 0; s.actions = 7;
  s.players[3].node = 'L1.P';
  assert.strictEqual(G2.reachable(s, 0)['L1.P'], undefined, 'occupied home is no move end');
  assert.ok(G2.move(s, 0, 'L0.O3'));
  assert.strictEqual(s.players[0].node, 'L0.O3');
  assert.deepStrictEqual(plain(s.relay.score), [1, 0, 0, 0]);
  assert.strictEqual(s.relay.carrier, null);
});

test('relay: mine on/after the winning home', () => {
  const G2 = load();
  // non-lethal enemy mine on home: the mine goes off first, the carrier survives and delivers (win)
  const a = relayState(G2);
  a.players[0].node = 'L1.B'; a.relay.carrier = 0; a.relay.score = [1, 0, 0, 0]; a.actions = 8;
  a.mines = [{ owner: 1, node: 'L1.P', until: 99, hidden: false }];
  assert.ok(G2.move(a, 0, 'L0.O3'));
  assert.strictEqual(a.players[0].node, 'L1.P');
  assert.strictEqual(a.players[0].hp, G2.MAX_HP - 1);
  assert.deepStrictEqual(fxTypes(a), ['mineHit', 'relayDeliver']);
  assert.deepStrictEqual([a.over, a.winner], ['end', 0]);
  // lethal enemy mine on home: the carrier dies first, no delivery
  const b = relayState(G2);
  b.players[0].node = 'L1.B'; b.relay.carrier = 0; b.relay.score = [1, 0, 0, 0]; b.actions = 8; b.players[0].hp = 1;
  b.mines = [{ owner: 1, node: 'L1.P', until: 99, hidden: false }];
  assert.ok(G2.move(b, 0, 'L0.O3'));
  assert.strictEqual(b.players[0].node, 'L1.P');
  assert.strictEqual(b.players[0].alive, false);
  assert.deepStrictEqual(plain(b.relay.score), [1, 0, 0, 0]);
  assert.strictEqual(b.winner, undefined);
  const bfx = plain(G2.drainFx(b));
  assert.ok(!bfx.some(f => f.type === 'relayDeliver'));
  // the knockout on a start phosphate resets the token to its spot
  assert.deepStrictEqual([b.relay.carrier, b.relay.at], [null, null]);
  assert.deepStrictEqual(plain(G2.relayPickups(b)), ['L1.B']);
  assert.ok(bfx.some(f => f.type === 'relayReset' && f.node === 'L1.B'));
});

test('relay: hold limit counts the carrier\'s own turn ends', () => {
  const G2 = load();
  const s = relayState(G2);
  s.relay.carrier = 0; s.players[0].node = 'L1.C1';
  for (let k = 1; k < G2.RELAY_HOLD; k++) {
    s.turn = 0; G2.endTurn(s);
    assert.strictEqual(s.relay.held, k);
    G2.endTurn(s);   // other seats' turn ends do not count
    assert.strictEqual(s.relay.held, k);
  }
  s.turn = 0; G2.drainFx(s); G2.endTurn(s);
  assert.deepStrictEqual(plain(s.relay), { spot: 0, live: true, carrier: null, at: null, held: 0, score: [0, 0, 0, 0] });
  assert.deepStrictEqual(plain(G2.drainFx(s)).filter(f => f.type === 'relayReset'), [{ type: 'relayReset', node: 'L1.B' }]);
  // a pickup resets the counter
  const p = relayState(G2);
  p.relay.at = 'L1.C1'; p.relay.held = 3; p.players[0].node = 'L1.B'; p.actions = 1;
  assert.ok(G2.move(p, 0, 'L1.C1'));
  assert.deepStrictEqual([p.relay.carrier, p.relay.held], [0, 0]);
});

// --- relay T2: drops, respawn, round cap, win/draw, carrier slow ---
test('relay: knockout drops on the node; plain hit and shield absorb do not', () => {
  const G2 = load();
  const s = relayState(G2);
  s.relay.carrier = 1; s.players[1].node = 'L1.C4';
  G2.hitPlayer(s, 1, 1);
  assert.strictEqual(s.relay.carrier, 1, 'plain hit keeps it');
  s.players[1].shield = true; G2.hitPlayer(s, 1, 9);
  assert.strictEqual(s.relay.carrier, 1, 'shield absorb keeps it');
  G2.giveEpic(s, 1, { cat: 'shield', tier: 'gold' }); G2.hitPlayer(s, 1, 9);
  assert.strictEqual(s.relay.carrier, 1, 'epic shield absorb keeps it');
  s.players[1].epic = null; G2.drainFx(s);
  s.players[1].hp = 1; G2.hitPlayer(s, 1, 1);
  assert.strictEqual(s.players[1].alive, false);
  assert.deepStrictEqual(plain(s.relay), { spot: 0, live: true, carrier: null, at: 'L1.C4', held: 0, score: [0, 0, 0, 0] });
  assert.deepStrictEqual(plain(G2.drainFx(s)).filter(f => f.type.startsWith('relay')), [{ type: 'relayDrop', pid: 1, node: 'L1.C4', cause: 'ko' }]);
  assert.deepStrictEqual(plain(G2.relayPickups(s)), ['L1.C4']);
  // another player picks it up and must take it to their own home
  s.players[0].node = 'L1.O4'; s.actions = 1;
  assert.ok(G2.move(s, 0, 'L1.C4'));
  assert.strictEqual(s.relay.carrier, 0);
  assert.strictEqual(G2.relayTarget(s), 'L1.P');
  // a knockout on any start phosphate resets the token to its spot
  const r = relayState(G2);
  r.relay.carrier = 1; r.relay.held = 2; r.players[1].node = 'R3.P'; r.players[3].node = 'R3.C1'; r.players[1].hp = 1;
  G2.hitPlayer(r, 1, 1);
  assert.deepStrictEqual(plain(r.relay), { spot: 0, live: true, carrier: null, at: null, held: 0, score: [0, 0, 0, 0] });
  assert.deepStrictEqual(plain(G2.drainFx(r)).filter(f => f.type.startsWith('relay')), [{ type: 'relayReset', node: 'L1.B' }]);
  // a non-carrier's knockout touches nothing
  const n = relayState(G2);
  n.relay.carrier = 2; n.players[1].hp = 1; G2.hitPlayer(n, 1, 1);
  assert.deepStrictEqual([n.relay.carrier, n.relay.at], [2, null]);
});

test('relay: a strike move knocking out the carrier collects the token', () => {
  const G2 = load();
  const s = relayState(G2);
  s.relay.carrier = 1; s.players[1].node = 'L1.C1'; s.players[1].hp = 2;
  G2.giveEpic(s, 0, { cat: 'sword', tier: 'gold' });
  assert.ok(G2.strikeTargets(s, 0)['L1.C1'] !== undefined);
  assert.ok(G2.move(s, 0, 'L1.C1'));
  assert.strictEqual(s.players[1].alive, false);
  assert.deepStrictEqual([s.relay.carrier, s.relay.at], [0, null]);
});

test('relay: jump drops the token at takeoff', () => {
  const G2 = load();
  const setup = () => {
    const s = relayState(G2);
    s.relay.carrier = 0; s.players[0].node = 'L1.C4';
    G2.giveEpic(s, 0, { cat: 'jump', tier: 'gold' });
    return s;
  };
  const starts = Array.from(G2.relayStarts(G2.buildMap('ACTG')));
  const s = setup();
  const T = Array.from(G2.jumpTargets(s, 0)).find(id => !starts.includes(id) && !G2.relaySpots(s.map).includes(id));
  assert.ok(T, 'a jump target');
  G2.drainFx(s);
  assert.ok(G2.jump(s, 0, T));
  assert.strictEqual(s.players[0].node, T);
  assert.deepStrictEqual([s.relay.carrier, s.relay.at], [null, 'L1.C4']);
  assert.deepStrictEqual(plain(G2.drainFx(s)).filter(f => f.type.startsWith('relay')), [{ type: 'relayDrop', pid: 0, node: 'L1.C4', cause: 'jump' }]);
  // an invalid jump keeps the token
  const i = setup();
  assert.strictEqual(G2.jump(i, 0, 'L1.C4'), false);
  assert.deepStrictEqual([i.relay.carrier, i.relay.at], [0, null]);
  // a carrier's lethal landing on an enemy mine leaves the token at takeoff
  const k = setup();
  k.players[0].hp = 1; k.mines = [{ owner: 2, node: T, until: 99, hidden: false }];
  assert.ok(G2.jump(k, 0, T));
  assert.strictEqual(k.players[0].alive, false);
  assert.deepStrictEqual([k.relay.carrier, k.relay.at], [null, 'L1.C4']);
  // a non-carrier's lethal landing on the token leaves it there; a surviving landing collects it
  const d = setup();
  d.relay.carrier = null; d.relay.at = T; d.players[0].hp = 1; d.mines = [{ owner: 2, node: T, until: 99, hidden: false }];
  assert.ok(G2.jump(d, 0, T));
  assert.deepStrictEqual([d.players[0].alive, d.relay.carrier, d.relay.at], [false, null, T]);
  const c = setup();
  c.relay.carrier = null; c.relay.at = T;
  assert.ok(G2.jump(c, 0, T));
  assert.deepStrictEqual([c.relay.carrier, c.relay.at], [0, null]);
  // jumping off a start phosphate (another player's home) resets the token
  const p = setup();
  p.players[0].node = 'L3.P'; p.players[1].node = 'L3.C1';
  const T2 = Array.from(G2.jumpTargets(p, 0))[0];
  assert.ok(G2.jump(p, 0, T2));
  assert.deepStrictEqual([p.relay.carrier, p.relay.at], [null, null]);
  assert.deepStrictEqual(plain(G2.relayPickups(p)), ['L1.B']);
});

test('relay: in-place sword strike', () => {
  const G2 = load();
  const setup = (hp) => {
    const s = relayState(G2);
    s.players[0].node = 'L1.C4'; s.players[1].node = 'L1.C4'; s.players[1].hp = hp; s.relay.carrier = 1;
    G2.giveEpic(s, 0, { cat: 'sword', tier: 'gold' });
    return s;
  };
  const s = setup(2);
  G2.drainFx(s);
  assert.ok(G2.swordStrike(s, 0, 1));
  assert.strictEqual(s.players[1].alive, false);
  assert.deepStrictEqual([s.relay.carrier, s.relay.at, s.relay.held], [0, null, 0]);
  assert.deepStrictEqual(plain(G2.drainFx(s)).filter(f => f.type.startsWith('relay')).map(f => f.type), ['relayDrop', 'relayPick']);
  const nl = setup(G2.MAX_HP);
  assert.ok(G2.swordStrike(nl, 0, 1));
  assert.deepStrictEqual([nl.relay.carrier, nl.relay.at], [1, null], 'non-lethal keeps it');
  const sh = setup(2); sh.players[1].shield = true;
  assert.ok(G2.swordStrike(sh, 0, 1));
  assert.deepStrictEqual([sh.relay.carrier, sh.relay.at], [1, null], 'shielded keeps it');
  // a lethal in-place strike on a start phosphate: the token resets, the striker gets nothing
  const ph = setup(2); ph.players[0].node = 'R3.P'; ph.players[1].node = 'R3.P'; ph.players[3].node = 'R3.C1';
  assert.ok(G2.swordStrike(ph, 0, 1));
  assert.deepStrictEqual([ph.relay.carrier, ph.relay.at], [null, null]);
  // a lethal strike on a non-carrier leaves a dropped token elsewhere alone
  const o = setup(2); o.relay.carrier = null; o.relay.at = 'L1.C4';
  assert.ok(G2.swordStrike(o, 0, 1));
  assert.deepStrictEqual([o.relay.carrier, o.relay.at], [null, 'L1.C4']);
});

test('relay: respawn skips the turn, home or nearest free node, full HP, items kept', () => {
  const G2 = load();
  const s = relayState(G2);
  const p1 = s.players[1];
  p1.alive = false; p1.hp = 0; p1.node = 'L1.C4'; p1.weapon = true; p1.mines = 2; p1.burst = 3;
  s.items = { 'L3.P': { type: 'heal', readyAt: 1 } };
  G2.drainFx(s);
  G2.endTurn(s);
  assert.deepStrictEqual([s.turn, s.round], [2, 3]);
  assert.deepStrictEqual([p1.alive, p1.hp, p1.node, p1.weapon, p1.mines, p1.burst], [true, G2.MAX_HP, 'L3.P', true, 2, 3]);
  assert.strictEqual(s.items['L3.P'].readyAt, 1, 'respawn is no pickup');
  assert.deepStrictEqual(plain(G2.drainFx(s)).filter(f => f.type === 'relayRespawn'), [{ type: 'relayRespawn', pid: 1, node: 'L3.P' }]);
  // home occupied: nearest free node
  const o = relayState(G2);
  o.players[1].alive = false; o.players[1].node = 'R1.C4'; o.players[3].node = 'L3.P';
  G2.endTurn(o);
  const n1 = o.players[1].node;
  assert.notStrictEqual(n1, 'L3.P');
  assert.strictEqual(G2.distances(o.map, 'L3.P')[n1], 1);
  assert.strictEqual(o.turn, 2);
  // a wrap through dead seats: P3 and P0 respawn, round +1, P1 plays
  const w = relayState(G2);
  w.turn = 2; w.players[3].alive = false; w.players[0].alive = false;
  G2.endTurn(w);
  assert.deepStrictEqual([w.turn, w.round, w.players[3].alive, w.players[0].alive], [1, 4, true, true]);
  // a taken-over seat respawns too
  const b = relayState(G2);
  b.players[1].human = false; b.players[1].isBot = true; b.players[1].alive = false;
  G2.endTurn(b);
  assert.deepStrictEqual([b.turn, b.players[1].alive], [2, true]);
});

test('relay: all four dead (the last living dies on an enemy mine)', () => {
  const G2 = load();
  const s = relayState(G2);
  s.turn = 3; s.actions = 1;
  [0, 1, 2].forEach(i => { s.players[i].alive = false; s.players[i].hp = 0; });
  s.players[3].hp = 1;
  const next = s.map.adj['R3.P'][0];
  s.mines = [{ owner: 0, node: next, until: 99, hidden: false }];
  assert.ok(G2.move(s, 3, next));
  assert.strictEqual(s.players[3].alive, false);
  assert.strictEqual(s.over, null, 'relay never ends by deaths');
  G2.endTurn(s);
  // 0 respawns (round 4), 1, 2, 3 respawn, the wrap to 0 starts round 5 and P0 plays
  assert.deepStrictEqual([s.turn, s.round, s.over], [0, 5, null]);
  assert.ok(s.players.every(p => p.alive && p.hp === G2.MAX_HP));
});

test('relay: respawn onto an enemy mine sets it off', () => {
  const G2 = load();
  const s = relayState(G2);
  s.players[1].alive = false; s.players[1].node = 'L1.C4';
  s.mines = [{ owner: 2, node: 'L3.P', until: 99, hidden: true }];
  G2.drainFx(s);
  G2.endTurn(s);
  assert.deepStrictEqual([s.players[1].node, s.players[1].hp, s.mines.length, s.turn], ['L3.P', G2.MAX_HP - 1, 0, 2]);
  const fx = plain(G2.drainFx(s)).filter(f => f.type === 'relayRespawn' || f.type === 'mineHit');
  assert.deepStrictEqual(fx.map(f => f.type), ['relayRespawn', 'mineHit']);
  assert.strictEqual(fx[1].hidden, true);
  // an own mine there does not go off
  const m = relayState(G2);
  m.players[1].alive = false; m.mines = [{ owner: 1, node: 'L3.P', until: 99, hidden: false }];
  G2.endTurn(m);
  assert.deepStrictEqual([m.players[1].hp, m.mines.length], [G2.MAX_HP, 1]);
});

test('relay: deaths never end the game (checkOver)', () => {
  const G2 = load();
  const s = relayState(G2);
  [0, 1, 2, 3].forEach(i => { s.players[i].alive = false; });
  G2.checkOver(s);
  assert.strictEqual(s.over, null);
  const sp = relayState(G2); sp.multi = false;
  sp.players[0].alive = false; G2.checkOver(sp);
  assert.strictEqual(sp.over, null);
});

test('relay: no round cap — play passes round 24, over only at RELAY_WIN deliveries', () => {
  const G2 = load();
  // round 24 -> 25 (the old cap) and on: the game keeps going whatever the score
  [[1, 0, 0, 0], [1, 1, 0, 0], [0, 0, 0, 0]].forEach(score => {
    [true, false].forEach(multi => {
      const s = relayState(G2);
      s.round = 24; s.turn = 3; s.relay.score = score.slice(); s.multi = multi;
      G2.endTurn(s);
      assert.deepStrictEqual([s.over, s.round, s.turn], [null, 25, 0], JSON.stringify(score) + ' multi ' + multi);
      for (let i = 0; i < 4 * 30; i++) G2.endTurn(s);   // 30 more rounds of empty turns
      assert.deepStrictEqual([s.over, s.round], [null, 55]);
    });
  });
  // a delivery to RELAY_WIN in round 60 ends it: multiplayer 'end' + winner, single-player 'win' / 'lose'
  [[true, 2, 'end'], [false, 2, 'lose']].forEach(([multi, pid, over]) => {
    const s = relayState(G2);
    s.round = 60; s.multi = multi; s.turn = pid; s.players[pid].node = 'R1.B'; s.relay.carrier = pid;
    s.relay.score = [1, 1, G2.RELAY_WIN - 1, 1]; s.actions = 6;
    assert.ok(G2.move(s, pid, 'R1.P'));
    assert.deepStrictEqual([s.over, s.round, s.relay.score[pid]], [over, 60, G2.RELAY_WIN]);
    if (multi) assert.strictEqual(s.winner, pid);
  });
  // one short of RELAY_WIN for everyone: a delivery that leaves the score below it does not end the game
  const s = relayState(G2);
  s.round = 30; s.turn = 2; s.players[2].node = 'R1.B'; s.relay.carrier = 2; s.actions = 6;
  assert.ok(G2.move(s, 2, 'R1.P'));
  assert.deepStrictEqual([s.over, s.relay.score[2]], [null, 1]);
});

test('relay: 2 deliveries end the game in round 24', () => {
  const G2 = load();
  const s = relayState(G2);
  s.round = 24; s.turn = 2; s.players[2].node = 'R1.B'; s.relay.carrier = 2; s.relay.score = [0, 0, 1, 0]; s.actions = 6;
  assert.ok(G2.move(s, 2, 'R1.P'));
  assert.deepStrictEqual([s.over, s.winner, s.round], ['end', 2, 24]);
});

test('relay: winning delivery passing an occupied home ends there', () => {
  const G2 = load();
  const s = relayState(G2);
  s.players[0].node = 'L1.B'; s.relay.carrier = 0; s.relay.score = [1, 0, 0, 0]; s.actions = 7;
  s.players[3].node = 'L1.P';
  assert.deepStrictEqual(plain(G2.walkedPath(s, 0, 'L0.O3')), toHome);
  assert.ok(G2.move(s, 0, 'L0.O3'));
  assert.strictEqual(s.players[0].node, 'L1.P');
  assert.strictEqual(s.actions, 1);
  assert.deepStrictEqual([s.over, s.winner], ['end', 0]);
});

// was 'relay: carrier slow' (2d4 - RELAY_CARRIER_SLOW); the carrier rolls RELAY_CARRIER_DICE d4 since 2026-12-12
test('relay: carrier dice', () => {
  const G2 = load();
  const roll = (carrier, nd, rv, shield) => {
    const s = relayState(G2);
    s.relay.carrier = carrier; s.players[0].shield = !!shield;
    const keep = G2.RELAY_CARRIER_DICE;
    if (nd !== undefined) G2.RELAY_CARRIER_DICE = nd;
    let draws = 0;
    const a = G2.rollActions(s, () => { draws++; return rv; });
    G2.RELAY_CARRIER_DICE = keep;
    return [a, Array.from(s.lastDice), s.lastRoll, draws];
  };
  assert.deepStrictEqual(roll(0, undefined, 0.99), [4, [4], 4, 1], 'default 1d4: one draw, lastDice holds the one die');
  assert.deepStrictEqual(roll(0, undefined, 0), [1, [1], 1, 1]);
  assert.deepStrictEqual(roll(0, 2, 0.99), [8, [4, 4], 8, 2], '2: same as anyone');
  assert.deepStrictEqual(roll(1, undefined, 0.99), [8, [4, 4], 8, 2], 'a non-carrier rolls 2d4');
  assert.deepStrictEqual(roll(0, undefined, 0.99, true), [3, [4], 4, 1], 'shield: max(1, roll - 1)');
  assert.deepStrictEqual(roll(0, undefined, 0, true), [1, [1], 1, 1], 'shield never below 1');
  // speed still adds free moves to the carrier
  const s = relayState(G2);
  s.relay.carrier = 0; s.players[0].speed = [3];
  G2.rollActions(s, () => 0.5);
  assert.deepStrictEqual([s.actions, s.freeMoves], [3, 1]);
  const rng = G2.makeRng(4), got = {};
  for (let k = 0; k < 200; k++) { s.players[0].speed = []; got[G2.rollActions(s, rng)] = true; }
  assert.deepStrictEqual(Object.keys(got).sort(), ['1', '2', '3', '4']);
});

// --- relay bots ---
test('relay bots: other modes\' bot games hash to the pre-relay-bot recording', () => {
  const G2 = load();
  // recorded at 5e475ac (before the relay bot code) with botGamesHash; any change to their bot play changes them.
  // coop re-recorded with the boss bots (Task 2): the plan (a) spare fix (sx.target !== -1, zombie targets are
  // 'z<id>') changes co-op play; with that one line reverted the old hash 965faa24… still matches.
  const seeds = Array.from({ length: 20 }, (_, i) => 4000 + i);
  assert.strictEqual(botGamesHash(G2, 'coop', seeds), '96121d5c90329de5e176f73b0b77503dda44e3861a09360b22a2ce95903de03d');
  assert.strictEqual(botGamesHash(G2, 'teams', seeds), 'ddc241e91b7e8ed675a3a799782cac7a59fb0b591cec4bf695f3326e2fb24b79');
  // infection re-recorded 2026-12-12 for the 2d4+1 infected dice (was fed86168… with lone 2d4 / pack 1d4+1),
  // then again for INFECT_ROUNDS 11 (was f514feb8… at 17; Máté 2026-12-12: games now stop at round 11)
  assert.strictEqual(botGamesHash(G2, 'infection', seeds), '31ff7fa1fcbddc4453968854bfc031120fe2c780b6b481da617620f0fdf2d785');
});

test('relay bots: constants and profile weights', () => {
  const G2 = load();
  assert.strictEqual(G2.RELAY_DELIVER_V, 12);
  assert.strictEqual(G2.RELAY_WIN_V, 50);
  assert.strictEqual(G2.RELAY_SHOT_MUL, 1.6);
  const want = { sniper: [0.3, 0.05, 0.25], rusher: [0.45, 0.3, 0.05], cautious: [0.3, 0.05, 0.3], hunter: [0.4, 0.3, 0.1] };
  for (const p of G2.PROFILES) {
    const r = G2.BOT_WEIGHTS[p].relay;
    assert.deepStrictEqual([r.goal, r.chase, r.guard], want[p], p);
  }
});

test('relay bots: objective terms (botRelayCtx / botRelayValue)', () => {
  const G2 = load();
  const s = relayState(G2);
  s.players[0].profile = 'hunter';
  const geo = G2.botGeo(s.map), D = (a, b) => geo.D[geo.idx[a] * geo.n + geo.idx[b]], I = id => geo.idx[id];
  const mk = () => ({ geo, w: G2.BOT_WEIGHTS.hunter, pid: 0, relay: G2.botRelayCtx(s, 0, geo) });
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);
  // free token on L1.B: rem = D(y, L1.B) + D(L1.B, L1.P)
  let c = mk();
  assert.deepStrictEqual([c.relay.pickup, c.relay.carrier, c.relay.spot, c.relay.next], [I('L1.B'), null, I('L1.B'), I('R1.B')]);
  assert.deepStrictEqual(Array.from(c.relay.homeOf), ['L1.P', 'L3.P', 'R1.P', 'R3.P'].map(I));
  near(G2.botRelayValue(c, I('L1.C1'), { carry: false }), -0.4 * (1 + 6));
  // standing on the pickup without visiting it: step off and back (+2)
  near(G2.botRelayValue(c, I('L1.B'), { carry: false }), -0.4 * (2 + 6));
  // carrying (picked up on the walk): rem = D(y, home); doubled on the last held turn
  near(G2.botRelayValue(c, I('L1.C4'), { carry: true }), -0.4 * D('L1.C4', 'L1.P'));
  s.relay.carrier = 0; s.relay.held = G2.RELAY_HOLD - 1;
  c = mk();
  near(G2.botRelayValue(c, I('L1.C4'), { carry: true }), -0.8 * D('L1.C4', 'L1.P'));
  s.relay.held = 0;
  // enemy carrier P1 (home L3.P) on L1.C1: chase it and guard its home
  s.relay.carrier = 1; s.players[1].node = 'L1.C1';
  c = mk();
  near(G2.botRelayValue(c, I('L2.C1'), { carry: false }), -0.3 * D('L2.C1', 'L1.C1') - 0.1 * D('L2.C1', 'L3.P'));
  // token not live (delivered earlier this turn): pre-position on the current spot; delivered on the walk: the next spot
  s.relay.carrier = null; s.relay.live = false;
  c = mk();
  near(G2.botRelayValue(c, I('L1.C1'), { carry: false }), -0.1 * D('L1.C1', 'L1.B'));
  s.relay.live = true;
  c = mk();
  near(G2.botRelayValue(c, I('L1.C1'), { carry: false, relayDone: true }), -0.1 * D('L1.C1', 'R1.B'));
  // not relay: null ctx
  assert.strictEqual(G2.botRelayCtx(G2.newGame('ACTG', G2.makeRng(1)), 0, geo), null);
});

test('relay bots: a carrier target is worth RELAY_SHOT_MUL more (botShots) and gets shot first', () => {
  const G2 = load();
  const geo = G2.botGeo(G2.buildMap('ACTG'));
  const w = G2.BOT_WEIGHTS.hunter, me = { hp: 5, weapon: false, burst: 0, shield: false, epic: null };
  const xi = geo.idx['L1.C1'], ti = geo.idx['L1.C4'];
  const en = carrier => [{ pid: 1, i: ti, hp: 3, shield: 0, def: 0, carrier }];
  const plainV = G2.botShots({ geo, w, enemies: en(false), firstShot: true }, xi, 2, me).val;
  const carV = G2.botShots({ geo, w, enemies: en(true), firstShot: true }, xi, 2, me).val;
  assert.ok(plainV > 0);
  assert.ok(Math.abs(carV - 1.6 * plainV) < 1e-9);
  // two equal targets, one carries: the bot shoots the carrier
  const s = relayState(G2);
  s.players[0].node = 'L1.C4'; s.actions = 2;
  s.players[1].node = 'L1.C1'; s.players[2].node = 'L1.C5';
  s.players[3].node = 'R3.P';
  for (const carrier of [1, 2]) {
    s.relay.carrier = carrier;
    const a = G2.botAction(s, 0);
    assert.deepStrictEqual(plain(a), { type: 'shoot', target: carrier }, 'carrier ' + carrier);
  }
});

// play P0's turns alone (others idle, never act): botAction until 'end', then the hold tick; returns the turns used
function relaySolo(G2, s, maxTurns, actions) {
  const score0 = s.relay.score[0];
  for (let t = 1; t <= maxTurns; t++) {
    s.turn = 0; s.actions = actions; s.freeMoves = 0; s.shots = 0; s.jumped = false; s.struck = false; s.relay.live = true;
    for (let k = 0; k < 40; k++) {
      const a = G2.botAction(s, 0);
      if (a.type === 'end') break;
      const ok = a.type === 'move' ? G2.move(s, 0, a.to) : a.type === 'jump' ? G2.jump(s, 0, a.to) :
        a.type === 'mine' ? G2.placeMine(s, 0) : a.type === 'strike' ? G2.swordStrike(s, 0, a.target) : G2.shoot(s, 0, a.target, () => 0.5);
      assert.ok(ok, 'action accepted: ' + JSON.stringify(a));
      if (s.over !== null) return t;
    }
    G2.relayHoldTick(s);
    if (s.relay.score[0] > score0) return t;
  }
  return null;
}

test('relay bots: pick up and deliver with nobody in range (others knocked out: no early end)', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    const s = relayState(G2);
    s.players[0].profile = prof;
    for (let i = 1; i < 4; i++) s.players[i].alive = false;
    const t = relaySolo(G2, s, 6, 4);
    assert.ok(t !== null && t <= 4, prof + ': delivered within 4 turns (' + t + ')');
    assert.deepStrictEqual(plain(s.relay.score), [1, 0, 0, 0]);
  }
});

test('relay bots: pick up and deliver with the others far away', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    const s = relayState(G2);
    s.players[0].profile = prof;
    s.players[1].node = 'R0.P'; s.players[2].node = 'R2.P'; s.players[3].node = 'R3.P';
    const t = relaySolo(G2, s, 6, 4);
    assert.ok(t !== null && t <= 5, prof + ': delivered within 5 turns (' + t + ')');
    assert.strictEqual(s.relay.score[0], 1);
  }
});

test('relay bots: the winning delivery is taken (walkPath carry incl. the cut), also through an occupied home', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    // pick up on the walk and win in one move: the token dropped on L1.C4, on the way from L1.B home
    for (const occupiedHome of [false, true]) {
      const s = relayState(G2);
      s.players[0].profile = prof;
      s.players[0].node = 'L1.B'; s.relay.at = 'L1.C4'; s.relay.score = [1, 0, 0, 0];
      s.actions = occupiedHome ? 7 : 6;   // occupied: the move must end beyond home (L0.O3, 7 away)
      s.players[1].node = 'R0.P'; s.players[2].node = 'R2.P'; s.players[3].node = occupiedHome ? 'L1.P' : 'R3.P';
      const a = G2.botAction(s, 0);
      assert.strictEqual(a.type, 'move', prof);
      assert.deepStrictEqual(plain(G2.walkedPath(s, 0, a.to)), toHome, prof + ': the walk is cut at home');
      assert.ok(G2.move(s, 0, a.to));
      assert.deepStrictEqual([s.over, s.winner, s.players[0].node], ['end', 0, 'L1.P'], prof + (occupiedHome ? ' (home occupied)' : ''));
    }
    // two legs in one turn: back onto the token, then home
    const s = relayState(G2);
    s.players[0].profile = prof;
    s.players[0].node = 'L1.C1'; s.relay.score = [1, 0, 0, 0];
    s.players[1].node = 'R0.P'; s.players[2].node = 'R2.P'; s.players[3].node = 'R3.P';
    assert.strictEqual(relaySolo(G2, s, 1, 7), 1, prof + ': won this turn');
    assert.deepStrictEqual([s.over, s.winner, s.players[0].node], ['end', 0, 'L1.P']);
  }
});

test('relay bots: a carrier never plans a jump; a non-carrier may jump onto the token', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    for (let acts = 1; acts <= 8; acts++) {
      const s = relayState(G2);
      s.players[0].profile = prof;
      s.players[0].node = 'L1.B'; s.relay.carrier = 0; s.actions = acts;
      G2.giveEpic(s, 0, { cat: 'jump', tier: 'gold' });
      assert.ok(G2.jumpTargets(s, 0).length > 0);
      assert.notStrictEqual(G2.botAction(s, 0).type, 'jump', prof + ' ' + acts);
    }
  }
  // the token lies within the jump radius but far by bonds: 1 action, the jump picks it up
  const s = relayState(G2);
  s.players[0].node = 'L1.C1'; s.actions = 1; s.relay.at = 'L3.O4';
  G2.giveEpic(s, 0, { cat: 'jump', tier: 'gold' });
  assert.ok(G2.jumpTargets(s, 0).includes('L3.O4'));
  assert.deepStrictEqual(plain(G2.botAction(s, 0)), { type: 'jump', to: 'L3.O4' });
});

test('relay bots: 4 bots finish games (20 seeds, no step cap, no rejected action, deliveries in most)', () => {
  const G2 = load();
  let withDelivery = 0;
  for (let seed = 7000; seed < 7020; seed++) {
    const rng = G2.makeRng(seed);
    const s = G2.newGame('ACTG', rng, [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'relay' });
    s.players.forEach((p, i) => { p.profile = G2.PROFILES[(i + seed) % 4]; });
    while (s.over === null && s.round <= 150) {   // no round cap: 150 is a stuck-game guard
      const pid = s.turn;
      G2.rollActions(s, rng);
      let steps = 0;
      for (; steps < 40; steps++) {
        const a = G2.botAction(s, pid);
        if (a.type === 'end') break;
        const ok = a.type === 'move' ? G2.move(s, pid, a.to) : a.type === 'jump' ? G2.jump(s, pid, a.to) :
          a.type === 'mine' ? G2.placeMine(s, pid) : a.type === 'strike' ? G2.swordStrike(s, pid, a.target) :
          G2.shoot(s, pid, a.target, rng);
        assert.ok(ok, 'seed ' + seed + ': accepted ' + JSON.stringify(a));
        if (s.over !== null) break;
      }
      assert.ok(steps < 40, 'seed ' + seed + ': step cap');
      G2.endTurn(s);
    }
    // no round cap: every game ends by a RELAY_WIN delivery (no draw, no cap)
    assert.ok(s.over !== null, 'seed ' + seed + ': ended by round 150');
    assert.strictEqual(s.relay.score.filter(x => x >= G2.RELAY_WIN).length, 1, 'seed ' + seed + ': one seat at RELAY_WIN');
    if (s.relay.score.some(x => x > 0)) withDelivery++;
  }
  assert.ok(withDelivery >= 15, 'games with a delivery: ' + withDelivery + ' / 20');
});

// --- polymerase boss (co-op variant), Task 1: engine ---
// bossState: a 'boss' game with the L route, 4 human seats on the R phosphates (far from the route),
// no items / epics / mines / drops, round 5, P0 to act; addBoss puts the boss on route[pos].
function bossState(G2) {
  const s = G2.newGame('ACTG', G2.makeRng(1), [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'boss' });
  s.items = {}; s.epics = []; s.mines = []; s.fx = []; s.drops = [];
  s.boss.route = G2.bossRoute(s.map, 'L');
  ['R0.P', 'R1.P', 'R2.P', 'R3.P'].forEach((n, i) => { s.players[i].node = n; });
  s.players.forEach(p => { p.weapon = false; p.burst = 0; p.shield = false; p.speed = []; p.hp = G2.MAX_HP; p.mines = 0; });
  s.round = 5; s.turn = 0; s.actions = 6; s.freeMoves = 0; s.shots = 0;
  return s;
}
function addBoss(s, pos, hp) {
  const id = s.nextZombie++;
  s.zombies.push({ id: id, node: s.boss.route[pos], hp: hp || 36, boss: true });
  Object.assign(s.boss, { id: id, pos: pos, maxHp: 36, enter: 3 });
  return 'z' + id;
}

test('boss: newGame fields; versus/coop seeds unchanged', () => {
  const G2 = load();
  assert.ok(G2.MODES.includes('boss'));
  for (const seed of [1, 7, 42]) {
    const b = G2.newGame('ACTG', G2.makeRng(seed), null, { mode: 'boss' });
    const b2 = G2.newGame('ACTG', G2.makeRng(seed), null, { mode: 'coop', boss: true });
    const c = G2.newGame('ACTG', G2.makeRng(seed), null, { mode: 'coop' });
    assert.deepStrictEqual(plain(b), plain(b2), 'mode boss = coop + boss: true');
    assert.strictEqual(b.mode, 'coop');
    assert.ok(G2.isBoss(b) && !G2.isBoss(c));
    assert.ok(!('boss' in c), 'plain co-op has no boss');
    const r = b.boss.route;
    assert.strictEqual(r.length, 25);
    const side = r[0][0];
    assert.ok(side === 'L' || side === 'R');
    assert.strictEqual(r[0], side + '0.OP3');
    assert.strictEqual(r[24], side + '3.O3');
    for (let i = 1; i < r.length; i++) assert.ok(b.map.adj[r[i - 1]].includes(r[i]), r[i - 1] + '-' + r[i]);
    assert.deepStrictEqual(plain(Object.assign({}, b.boss, { route: null })),
      { route: null, id: null, pos: 0, maxHp: 0, enter: null, stall: false, outcome: null });
    assert.deepStrictEqual(plain(b.stats.bossDmg), { 0: 0, 1: 0, 2: 0, 3: 0 });
    assert.ok(b.players.every(p => p.mines === 1));
    assert.ok(c.players.every(p => p.mines === 0));
    const strip = s => plain(s.players.map(p => Object.assign({}, p, { mines: 0 })));
    assert.deepStrictEqual(strip(b), strip(c));
    assert.deepStrictEqual(plain(b.items), plain(c.items));
    assert.deepStrictEqual([b.itemSeed, b.epicSeed], [c.itemSeed, c.epicSeed]);
    assert.deepStrictEqual(Object.keys(plain(b)).filter(k => k !== 'boss').sort(), Object.keys(plain(c)).sort());
  }
  // the side follows the draw; both sides occur over seeds
  const sides = new Set();
  for (let seed = 1; seed <= 20; seed++) sides.add(G2.newGame('ACTG', G2.makeRng(seed), null, { mode: 'boss' }).boss.route[0][0]);
  assert.deepStrictEqual([...sides].sort(), ['L', 'R']);
  const s = bossState(G2);
  G2.bossPickRoute(s, 0.7);
  assert.strictEqual(s.boss.route[0], 'R0.OP3');
  G2.bossPickRoute(s, 0.2);
  assert.deepStrictEqual(plain(s.boss.route).slice(0, 8), ['L0.OP3', 'L0.P', 'L0.O5', 'L0.C5', 'L0.C4', 'L0.C3', 'L0.O3', 'L1.P']);
  assert.strictEqual(G2.bossOf(s), null);
});

test('boss: enters at round 3 with 9 HP per living player; no normal waves', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(11), [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'boss' });
  const rng = G2.makeRng(4);
  const counts = {};
  let entry = null;
  while (s.over === null && s.round <= 5) {
    counts[s.round] = s.zombies.length;
    G2.rollActions(s, rng);
    G2.endTurn(s);
    const fx = plain(G2.drainFx(s));
    if (!entry) entry = fx.filter(f => f.type === 'zombieSpawn')[0] || null;
  }
  assert.deepStrictEqual(counts, { 1: 0, 2: 0, 3: 1, 4: 1, 5: 1 });
  const z = s.zombies[0];
  assert.strictEqual(z.boss, true);
  assert.deepStrictEqual(entry, { type: 'zombieSpawn', id: z.id, node: s.boss.route[0], boss: true, hp: 36 });
  assert.deepStrictEqual([s.boss.id, s.boss.maxHp, s.boss.enter], [z.id, 36, 3]);
  assert.strictEqual(G2.bossOf(s), z);
  // 3 living players at entry: 27 HP; a mine on route[0] does not go off at entry
  const t = bossState(G2);
  t.players[2].alive = false;
  t.round = 3;
  t.mines = [{ owner: 0, node: t.boss.route[0], until: 8, hidden: false }];
  G2.spawnZombies(t);
  assert.deepStrictEqual(plain(t.zombies), [{ id: 1, node: 'L0.OP3', hp: 27, boss: true }]);
  assert.strictEqual(t.boss.maxHp, 27);
  assert.strictEqual(t.mines.length, 1, 'entry is no move');
});

test('boss: sheds 2 zombies on its node every 3 rounds after entry; cap', () => {
  const G2 = load();
  const s = bossState(G2);
  const b = addBoss(s, 4);
  const got = {};
  for (let r = 4; r <= 10; r++) {
    s.round = r;
    G2.spawnZombies(s);
    got[r] = s.zombies.length;
  }
  assert.deepStrictEqual(got, { 4: 1, 5: 1, 6: 3, 7: 3, 8: 3, 9: 5, 10: 5 });
  const adds = s.zombies.filter(z => !z.boss);
  assert.ok(adds.every(z => z.hp === 4 && z.node === 'L0.C4' && !z.boss));
  s.zombies = s.zombies.filter(z => z.boss); G2.drainFx(s);
  s.round = 6; G2.spawnZombies(s);
  assert.deepStrictEqual(plain(G2.drainFx(s)).filter(f => f.type === 'zombieSpawn'), [
    { type: 'zombieSpawn', id: 6, node: 'L0.C4', from: +b.slice(1) },
    { type: 'zombieSpawn', id: 7, node: 'L0.C4', from: +b.slice(1) }]);
  // cap 16, boss included
  const c = bossState(G2);
  addBoss(c, 2);
  for (let i = 0; i < 14; i++) c.zombies.push({ id: c.nextZombie++, node: 'R1.OP1', hp: 4 });
  c.round = 6; G2.spawnZombies(c);
  assert.strictEqual(c.zombies.length, 16);
  c.round = 9; G2.spawnZombies(c);
  assert.strictEqual(c.zombies.length, 16);
});

test('boss: walks 1d4 along the route; passing / adjacent players take 1, once each; shields absorb', () => {
  const G2 = load();
  const s = bossState(G2);
  const b = addBoss(s, 1);   // L0.P; 3 steps -> L0.O5, L0.C5, L0.C4
  s.players[0].node = 'L0.O5';   // passed
  s.players[1].node = 'L0.C5';   // passed and 1 bond from the stop: once
  s.players[2].node = 'L0.C3';   // 1 bond from the stop
  s.players[3].node = 'L0.C2';   // 2 bonds: safe
  const fx = zAct(G2, s, b, 3);
  assert.deepStrictEqual(fx[0], { type: 'zombieMove', id: 1, path: ['L0.P', 'L0.O5', 'L0.C5', 'L0.C4'], steps: 3, boss: true });
  assert.deepStrictEqual(fx.slice(1), [0, 1, 2].map(pid => ({ type: 'zombieHit', id: 1, pid, damage: 1, shielded: false, killed: false, boss: true })));
  assert.deepStrictEqual(plain(s.players.map(p => p.hp)), [4, 4, 4, 5]);
  assert.deepStrictEqual([G2.bossOf(s).node, s.boss.pos], ['L0.C4', 4]);
  // a player on the stop node is hit; shields absorb (epic first, then normal)
  const t = bossState(G2);
  const tb = addBoss(t, 1);
  t.players[0].node = 'L0.C5'; t.players[0].shield = true;
  t.players[1].node = 'L0.C4';   // 1 bond from the stop
  G2.giveEpic(t, 1, { cat: 'shield', tier: 'gold' });
  t.players[1].shield = true;
  t.players[2].node = 'L0.C5'; t.players[2].hp = 1;   // shares the stop node
  const f2 = zAct(G2, t, tb, 2);   // L0.P -> L0.O5 -> L0.C5
  assert.deepStrictEqual(f2.map(f => f.type), ['zombieMove', 'zombieHit', 'epicAbsorb', 'zombieHit', 'zombieHit']);
  assert.deepStrictEqual(f2.filter(f => f.type === 'zombieHit').map(f => [f.pid, f.damage, f.shielded, f.killed]),
    [[0, 0, true, false], [1, 0, true, false], [2, 1, false, true]]);
  assert.deepStrictEqual([t.players[0].shield, t.players[1].shield, t.players[2].alive], [false, true, false]);
  assert.strictEqual(t.stats.deaths[2], 5);
  assert.strictEqual(t.over, null);
  // the walk stops at the route's end
  const u = bossState(G2);
  const ub = addBoss(u, 23);
  const f3 = zAct(G2, u, ub, 4);
  assert.deepStrictEqual(f3[0].path, ['L3.C3', 'L3.O3']);
  assert.strictEqual(u.boss.pos, 24);
});

test('boss: a mine stops it for the round (1 dmg, owner credit); a mine under a standing player is passed', () => {
  const G2 = load();
  const s = bossState(G2);
  const b = addBoss(s, 1);
  s.mines = [{ owner: 2, node: 'L0.C5', until: 9, hidden: true }, { owner: 1, node: 'L0.C4', until: 9, hidden: false }];
  s.players[3].node = 'L0.C4';   // adjacent to the stop: still hit after a mine
  const fx = zAct(G2, s, b, 4);
  assert.deepStrictEqual(fx, [
    { type: 'zombieMove', id: 1, path: ['L0.P', 'L0.O5', 'L0.C5'], steps: 4, boss: true },
    { type: 'zombieMine', id: 1, owner: 2, node: 'L0.C5', damage: 1, hidden: true, boss: true },
    { type: 'zombieHit', id: 1, pid: 3, damage: 1, shielded: false, killed: false, boss: true }]);
  assert.deepStrictEqual([G2.bossOf(s).hp, s.boss.pos, s.stats.bossDmg[2], s.mines.length], [35, 3, 1, 1]);
  // mine under a standing player: passed over (and that player, entered, takes 1)
  const t = bossState(G2);
  const tb = addBoss(t, 1);
  t.mines = [{ owner: 0, node: 'L0.O5', until: 9, hidden: false }];
  t.players[1].node = 'L0.O5';
  const f2 = zAct(G2, t, tb, 3);
  assert.deepStrictEqual(f2.map(f => f.type), ['zombieMove', 'zombieHit']);
  assert.deepStrictEqual(plain(f2[0].path), ['L0.P', 'L0.O5', 'L0.C5', 'L0.C4']);
  assert.deepStrictEqual([G2.bossOf(t).hp, t.mines.length, t.players[1].hp], [36, 1, 4]);
  // a mine off the route is never touched; normal zombies still ignore the boss
  const u = bossState(G2);
  addBoss(u, 1);
  const zz = addZ(u, 'L0.O5', 4);
  const f3 = zAct(G2, u, zz, 1);
  assert.notStrictEqual(f3[0].target, null);
  assert.ok(typeof f3[0].target === 'number');
});

test('boss: crossing a segment line stalls the next action; no stacking; a 2-line hit gives one stall', () => {
  const G2 = load();
  const s = bossState(G2);
  const b = addBoss(s, 1, 28);
  const z = G2.bossOf(s);
  G2.hitZombie(s, z, 1, 0);   // 28 -> 27: crosses 4 -> 3
  assert.deepStrictEqual(plain(G2.drainFx(s)), [{ type: 'bossStall', id: 1, hp: 27 }]);
  assert.strictEqual(s.boss.stall, true);
  G2.hitZombie(s, z, 9, 1);   // 27 -> 18: crosses again, no stacking
  assert.strictEqual(s.boss.stall, true);
  assert.deepStrictEqual(plain(s.stats.bossDmg), { 0: 1, 1: 9, 2: 0, 3: 0 });
  s.players[0].node = 'L0.O5';
  let fx = zAct(G2, s, b, 4);
  assert.deepStrictEqual(fx, [{ type: 'zombieMove', id: 1, path: ['L0.P'], steps: 0, boss: true, stalled: true }]);
  assert.deepStrictEqual([s.boss.stall, s.boss.pos, s.players[0].hp], [false, 1, 5]);
  fx = zAct(G2, s, b, 1);
  assert.deepStrictEqual(fx.map(f => f.type), ['zombieMove', 'zombieHit']);
  assert.strictEqual(s.boss.pos, 2);
  // no crossing: no stall
  G2.hitZombie(s, z, 1, 0);   // 18 -> 17
  assert.strictEqual(s.boss.stall, false);
  // a 2-line hit gives one stall (one fx)
  z.hp = 19;
  G2.drainFx(s);
  G2.hitZombie(s, z, 11, 0);   // 19 -> 8: 3 -> 1
  assert.deepStrictEqual(plain(G2.drainFx(s)), [{ type: 'bossStall', id: 1, hp: 8 }]);
  // a mine that crosses a line during the boss's own action: this action goes on, the next is stalled
  const t = bossState(G2);
  const tb = addBoss(t, 1, 28);
  t.mines = [{ owner: 0, node: 'L0.O5', until: 9, hidden: false }];
  const f2 = zAct(G2, t, tb, 3);
  assert.deepStrictEqual(f2.map(f => f.type), ['zombieMove', 'zombieMine', 'bossStall']);
  assert.strictEqual(t.boss.stall, true);
  assert.strictEqual(zAct(G2, t, tb, 3)[0].stalled, true);
});

test('boss: kill mid-turn ends the game (outcome killed, no drop) — by shot, by sword strike move, by in-place swordStrike, by mine in the zombie phase with adds still queued (no add acts after it, no next turn, one over)', () => {
  const G2 = load();
  const done = (s, by, node) => {
    assert.deepStrictEqual([s.over, s.winner, s.zphase, s.boss.outcome, s.boss.stall], ['end', null, null, 'killed', false]);
    assert.strictEqual(G2.bossOf(s), null);
    assert.deepStrictEqual(plain(s.drops), [], 'no boss drop');
    assert.deepStrictEqual([s.stats.zombiesKilled, s.stats.kills[by]], [1, 1]);
    const die = plain(s.fx).filter(f => f.type === 'zombieDie');
    assert.deepStrictEqual(die, [{ type: 'zombieDie', id: 1, node: node, by: by, drop: null, boss: true }]);
  };
  // by shot (credit capped at the HP left)
  const a = bossState(G2);
  const ab = addBoss(a, 1, 2);
  a.boss.stall = true;   // a kill clears a pending stall
  a.players[0].node = 'L0.O5';
  a.players[0].burst = 1;
  const r = G2.shoot(a, 0, ab, () => 0.99);
  assert.ok(r.hit && r.killed);
  done(a, 0, 'L0.P');
  assert.strictEqual(a.stats.bossDmg[0], 2);
  assert.strictEqual(G2.move(a, 0, 'L0.P'), false, 'game over: no more actions');
  // by sword strike move
  const b = bossState(G2);
  const bb = addBoss(b, 3, 2);   // L0.C5
  b.players[0].node = 'L0.P';
  G2.giveEpic(b, 0, { cat: 'sword', tier: 'gold' });
  assert.strictEqual(G2.strikeVictim(b, 0, 'L0.C5'), bb);
  assert.ok(G2.move(b, 0, 'L0.C5'));
  done(b, 0, 'L0.C5');
  // by in-place swordStrike
  const c = bossState(G2);
  const cb = addBoss(c, 3, 1);
  c.players[1].node = 'L0.C5'; c.turn = 1;
  G2.giveEpic(c, 1, { cat: 'sword', tier: 'gold' });
  assert.ok(G2.swordStrike(c, 1, cb));
  done(c, 1, 'L0.C5');
  // by a mine in the zombie phase, adds still queued
  const d = bossState(G2);
  addBoss(d, 1, 1);
  addZ(d, 'L0.P', 4); addZ(d, 'L0.P', 4);
  d.players.forEach((p, i) => { p.node = ['R0.P', 'R1.P', 'R2.P', 'R3.P'][i]; });
  d.mines = [{ owner: 3, node: 'L0.O5', until: 9, hidden: false }];
  d.turn = 3;
  G2.endTurn(d, { zombieSteps: true });
  assert.deepStrictEqual(plain(d.zphase), { queue: [1, 2, 3] });
  assert.ok(G2.zombieStep(d));
  done(d, 3, 'L0.O5');
  assert.strictEqual(G2.zombieStep(d), false);
  G2.endTurn(d);
  const moves = plain(d.fx).filter(f => f.type === 'zombieMove');
  assert.deepStrictEqual(moves.map(f => f.id), [1], 'no add acts after the kill');
  assert.deepStrictEqual([d.round, d.turn], [5, 3], 'no next turn');
  // the same through the non-stepwise endTurn
  const e = bossState(G2);
  addBoss(e, 1, 1); addZ(e, 'L0.P', 4);
  e.mines = [{ owner: 3, node: 'L0.O5', until: 9, hidden: false }];
  e.zombieSeed = stepSeed(G2, 2);
  e.turn = 3;
  G2.endTurn(e);
  done(e, 3, 'L0.O5');
  assert.deepStrictEqual([e.round, e.turn], [5, 3]);
});

test('boss: outcome precedence — lethal mine on the last node = killed; arrival that kills the last player = arrived; all players dead = wiped; the raid plays on after the only human dies; every human left = wiped', () => {
  const G2 = load();
  // lethal mine on the last node: killed
  const a = bossState(G2);
  const ab = addBoss(a, 23, 1);
  a.mines = [{ owner: 0, node: 'L3.O3', until: 9, hidden: false }];
  a.players[0].node = 'L3.C3'; a.players[0].hp = 1;
  zAct(G2, a, ab, 2);
  assert.deepStrictEqual([a.over, a.boss.outcome, a.players[0].alive], ['end', 'killed', true]);
  // a surviving boss that arrives: arrived (also when its hits kill the last player)
  const b = bossState(G2);
  const bb = addBoss(b, 23);
  [1, 2, 3].forEach(i => { b.players[i].alive = false; });
  b.players[0].node = 'L3.C3'; b.players[0].hp = 1;
  const fx = zAct(G2, b, bb, 1);
  assert.deepStrictEqual(fx.map(f => f.type), ['zombieMove', 'zombieHit']);
  assert.deepStrictEqual([b.over, b.winner, b.boss.outcome, b.players[0].alive], ['end', null, 'arrived', false]);
  const b2 = bossState(G2);
  const b2b = addBoss(b2, 22);
  zAct(G2, b2, b2b, 4);
  assert.deepStrictEqual([b2.over, b2.boss.outcome, b2.boss.pos], ['end', 'arrived', 24]);
  // all players dead (boss still on its way): wiped
  const c = bossState(G2);
  const cb = addBoss(c, 1);
  [1, 2, 3].forEach(i => { c.players[i].alive = false; });
  c.players[0].node = 'L0.C5'; c.players[0].hp = 1;
  zAct(G2, c, cb, 1);
  assert.deepStrictEqual([c.over, c.boss.outcome, c.zphase], ['end', 'wiped', null]);
  // the only human dies, the bots play on (unlike survival co-op)
  const d = bossState(G2);
  const db = addBoss(d, 1);
  d.players.forEach((p, i) => { p.human = i === 0; p.isBot = i !== 0; });
  d.players[0].node = 'L0.C5'; d.players[0].hp = 1;
  zAct(G2, d, db, 1);
  assert.deepStrictEqual([d.players[0].alive, d.over, d.boss.outcome], [false, null, null]);
  // every human left for good: wiped; one still here: plays on
  const e = bossState(G2);
  addBoss(e, 1);
  e.players.forEach((p, i) => { p.human = i < 2; p.isBot = i >= 2; });
  e.players[0].left = true;
  G2.checkOver(e);
  assert.strictEqual(e.over, null, 'human 1 is still here');
  e.players[1].left = true; e.players[1].alive = false;
  G2.checkOver(e);
  assert.deepStrictEqual([e.over, e.boss.outcome], ['end', 'wiped']);
  G2.checkOver(e);
  assert.deepStrictEqual([e.over, e.boss.outcome], ['end', 'wiped'], 'idempotent');
  // all-bot game (sims): the left clause never applies
  const f = bossState(G2);
  addBoss(f, 1);
  f.players.forEach(p => { p.human = false; p.isBot = true; });
  G2.checkOver(f);
  assert.strictEqual(f.over, null);
});

test('boss: every boss action emits one zombieMove first (stalled: path [node], steps 0)', () => {
  const G2 = load();
  for (let k = 1; k <= 4; k++) {
    const s = bossState(G2);
    const b = addBoss(s, 5);
    s.players[0].node = 'L1.P';
    s.mines = [{ owner: 1, node: 'L0.O3', until: 9, hidden: false }];
    const fx = zAct(G2, s, b, k);
    assert.strictEqual(fx[0].type, 'zombieMove');
    assert.strictEqual(fx.filter(f => f.type === 'zombieMove').length, 1);
    assert.deepStrictEqual([fx[0].boss, fx[0].steps, fx[0].path[0]], [true, k, 'L0.C3']);
  }
  const s = bossState(G2);
  const b = addBoss(s, 7);
  s.boss.stall = true;
  assert.deepStrictEqual(zAct(G2, s, b, 2), [{ type: 'zombieMove', id: 1, path: ['L1.P'], steps: 0, boss: true, stalled: true }]);
});

test('boss: sword strike on the boss node hits the boss before shed adds', () => {
  const G2 = load();
  const s = bossState(G2);
  const b = addBoss(s, 3);
  s.round = 6; G2.spawnZombies(s);
  assert.strictEqual(G2.zombiesAt(s, 'L0.C5').length, 3);
  s.players[0].node = 'L0.P';
  G2.giveEpic(s, 0, { cat: 'sword', tier: 'gold' });
  assert.strictEqual(G2.strikeVictim(s, 0, 'L0.C5'), b);
  assert.ok(G2.move(s, 0, 'L0.C5'));
  assert.strictEqual(G2.bossOf(s).hp, 34);
  assert.ok(s.zombies.filter(z => !z.boss).every(z => z.hp === 4));
  assert.strictEqual(s.stats.bossDmg[0], 2);
});

function bossGame(G2, seed, rounds) {
  const rng = G2.makeRng(seed);
  const s = G2.newGame('ACTG', rng, [0, 1, 2, 3].map(i => ({ name: 'S' + i, human: true })), { mode: 'boss' });
  s.players.forEach((p, i) => { p.profile = G2.PROFILES[i]; });
  while (s.over === null && s.round <= rounds) {
    G2.rollActions(s, rng);
    playBotTurn(G2, s, rng);
    G2.endTurn(s);
  }
  return s;
}

test('boss: deterministic per seed; JSON round trip mid-game plays on the same', () => {
  const G2 = load();
  const a = bossGame(G2, 21, 12), b = bossGame(G2, 21, 12);
  assert.deepStrictEqual(plain(a), plain(b));
  assert.ok(a.boss.id !== null, 'the boss entered');
  assert.ok(a.boss.pos > 0 || a.over !== null, 'the boss acted');
  const s = bossGame(G2, 22, 5), c = plain(s);
  for (const st of [s, c]) {
    const rng = G2.makeRng(99);
    while (st.over === null && st.round <= 12) { G2.rollActions(st, rng); playBotTurn(G2, st, rng); G2.endTurn(st); }
  }
  assert.deepStrictEqual(plain(c), plain(s));
});

// --- polymerase boss, Task 2: bots ---
const bAct = a => JSON.parse(JSON.stringify(a));   // vm-realm object -> plain (deepStrictEqual)
test('boss bots: shoot the boss (HP clamp: a 36-HP target still has value); never target allies', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    const s = bossState(G2);
    const bz = addBoss(s, 1, 36);   // L0.P
    s.players[0].node = 'L0.C5'; s.players[0].profile = prof; s.actions = 4;
    const taken = playBotTurn(G2, s, G2.makeRng(2));
    assert.ok(taken.some(t => t.type === 'shoot' && t.target === bz), prof + ': shot the boss');
    assert.ok(taken.every(t => t.type !== 'shoot' || t.target === bz), prof + ': no ally shot');
  }
});

test('boss bots: lay a mine ahead of the boss (on the spot / after a short walk), then step off', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    // standing on route[pos+2] with a charge: mine first, then off the node
    let s = bossState(G2);
    addBoss(s, 1, 36);
    s.players[0].node = 'L0.C5'; s.players[0].profile = prof; s.players[0].mines = 1;
    assert.deepStrictEqual(bAct(G2.botAction(s, 0)), { type: 'mine' }, prof);
    let taken = playBotTurn(G2, s, G2.makeRng(3));
    assert.ok(G2.mineAt(s, 'L0.C5') && G2.mineAt(s, 'L0.C5').owner === 0, prof + ': mine on L0.C5');
    assert.notStrictEqual(s.players[0].node, 'L0.C5', prof + ': stepped off its mine');
    assert.ok(taken.every(t => t.type !== 'shoot' || typeof t.target === 'string'), prof + ': no ally shot');
    // two steps off the route: walk to the nearest node ahead (route[pos+3] = L0.C4), mine, step off
    s = bossState(G2);
    addBoss(s, 1, 36);
    s.players[0].node = 'L0.C2'; s.players[0].profile = prof; s.players[0].mines = 1;
    assert.deepStrictEqual(bAct(G2.botAction(s, 0)), { type: 'move', to: 'L0.C4' }, prof);
    taken = playBotTurn(G2, s, G2.makeRng(3));
    assert.ok(taken.some(t => t.type === 'mine'), prof + ': planted');
    assert.ok(G2.mineAt(s, 'L0.C4') && G2.mineAt(s, 'L0.C4').owner === 0, prof + ': mine on L0.C4');
    assert.notStrictEqual(s.players[0].node, 'L0.C4', prof + ': stepped off its mine');
  }
});

test('boss bots: no mine without a free exit; none on the last node; none with a mine already ahead', () => {
  const G2 = load();
  // both neighbours of L0.O5 held by allies, 2 actions: after the mine 1 action, no free node in reach
  let s = bossState(G2);
  addBoss(s, 0, 36);
  s.players[0].node = 'L0.O5'; s.players[1].node = 'L0.P'; s.players[2].node = 'L0.C5';
  s.players[0].mines = 1; s.actions = 2;
  assert.notDeepStrictEqual(bAct(G2.botAction(s, 0)), { type: 'mine' });
  // the boss two nodes before the end: only route[last-1] is a blocking node; standing on the last node: no mine
  s = bossState(G2);
  const r = s.boss.route, last = r.length - 1;
  addBoss(s, last - 2, 36);
  s.players[0].node = r[last]; s.players[0].mines = 1; s.actions = 6;
  assert.notDeepStrictEqual(bAct(G2.botAction(s, 0)), { type: 'mine' });
  // an ally's mine already on route[pos+1..pos+3]: no blocking plan (the bot does not walk to the route)
  s = bossState(G2);
  addBoss(s, 1, 36);
  s.mines.push({ owner: 1, node: 'L0.C4', until: s.round + 5, hidden: false });
  s.players[0].node = 'L0.C5'; s.players[0].mines = 1; s.actions = 6;
  assert.ok(G2.botBossBlock(s, 0) === null);
});

test('boss bots: a move leaving exactly 2 actions for a boss shot is not spent on a mine (spare uses target !== -1)', () => {
  const G2 = load();
  for (const prof of G2.PROFILES) {
    const s = bossState(G2);
    const bz = addBoss(s, 1, 36);   // L0.P
    // an ally's mine on L0.O5 cuts the boss walk (and turns the blocking plan off)
    s.mines.push({ owner: 1, node: 'L0.O5', until: s.round + 5, hidden: false });
    s.players[0].node = 'L0.O4'; s.players[0].profile = prof; s.players[0].mines = 1; s.actions = 3;
    const taken = playBotTurn(G2, s, G2.makeRng(5));
    assert.deepStrictEqual(bAct(taken[0]), { type: 'move', to: 'L0.C4' }, prof);
    assert.deepStrictEqual(bAct(taken[1]), { type: 'shoot', target: bz }, prof);
    assert.ok(!taken.some(t => t.type === 'mine'), prof + ': no mine');
  }
});

test('boss bots: botBossDanger — 1d4 walk, entered or within 1 bond; cut at a mine; 0 when stalled or shielded', () => {
  const G2 = load();
  const s = bossState(G2);
  addBoss(s, 1, 36);   // L0.P; ahead O5, C5, C4, C3
  const geo = G2.botGeo(s.map), I = id => geo.idx[id];
  assert.strictEqual(G2.botBossDanger(s, geo, I('L0.O5'), 0), 1);      // every roll enters it
  assert.strictEqual(G2.botBossDanger(s, geo, I('L0.C3'), 0), 0.5);    // roll 4 enters, roll 3 ends next to it
  assert.strictEqual(G2.botBossDanger(s, geo, I('L0.O3'), 0), 0.25);   // roll 4 ends next to it
  assert.strictEqual(G2.botBossDanger(s, geo, I('L0.C3'), 1), 0);
  s.mines.push({ owner: 1, node: 'L0.C5', until: s.round + 5, hidden: true });
  assert.strictEqual(G2.botBossDanger(s, geo, I('L0.C3'), 0), 0);      // every walk stops on C5
  assert.strictEqual(G2.botBossDanger(s, geo, I('L0.C4'), 0), 0.75);   // rolls 2-4 end on C5, next to C4
  s.boss.stall = true;
  assert.strictEqual(G2.botBossDanger(s, geo, I('L0.O5'), 0), 0);
});

test('boss bots: 4 bots finish boss games (20 seeds, no step cap, no rejected action, a boss outcome each)', () => {
  const G2 = load();
  let kills = 0;
  for (let seed = 7000; seed < 7020; seed++) {
    const s = bossGame(G2, seed, 60);
    assert.ok(s.over === 'end' && ['killed', 'arrived', 'wiped'].includes(s.boss.outcome), 'seed ' + seed);
    if (s.boss.outcome === 'killed') kills++;
  }
  assert.ok(kills >= 3, 'boss kills: ' + kills + ' / 20');
});
