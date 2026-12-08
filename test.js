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
  // Array.from converts vm-realm array to native for deepStrictEqual
  assert.deepStrictEqual(Array.from(m.starts), ['L0.OP3', 'L3.O3', 'R0.OP3', 'R3.O3']);
  assert.strictEqual(m.pIds.length, 8);
  assert.strictEqual(m.baseIds.length, 8);
});

test('path', () => {
  assert.deepStrictEqual(
    Array.from(G.shortestPath(m, 'L0.C1', 'R3.C1')),
    ['L0.C1', 'L0.B', 'R3.B', 'R3.C1']
  );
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
  assert.ok(Array.from(s.players).every(p => p.hp === 4), 'all hp = 4');
  const vals = Array.from(Object.values(s.items));
  assert.strictEqual(vals.filter(v => v === 'heal').length, 4, '4 heal items');
  assert.strictEqual(vals.filter(v => v === 'weapon').length, 4, '4 weapon items');
  assert.strictEqual(s.turn, 0);
  assert.strictEqual(s.actions, 0);
  assert.strictEqual(s.over, null);
});

test('roll', () => {
  const G2 = load();
  const rng = G2.makeRng(1);
  const s = G2.newGame('ACTG', rng);
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const r = G2.rollActions(s, rng);
    assert.ok(r >= 1 && r <= 6, `out of range: ${r}`);
    seen.add(r);
  }
  assert.strictEqual(seen.size, 6, 'all 6 faces seen');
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
  // path L0.OP3 -> L0.P -> L0.O5 -> L0.C5 (cost 3, L0.P is visited)
  s.players[0].node = 'L0.OP3';
  s.players[0].hp = 3;
  s.players[0].weapon = false;
  s.items = {};
  s.items['L0.P'] = 'heal';
  s.actions = 3;
  assert.strictEqual(G2.move(s, 0, 'L0.C5'), true);
  assert.strictEqual(s.players[0].hp, 4, 'heal applied');
  assert.strictEqual(s.items['L0.P'], undefined, 'heal item removed');

  // weapon pickup
  s.players[0].node = 'L0.OP3';
  s.players[0].weapon = false;
  s.items['L0.P'] = 'weapon';
  s.actions = 3;
  assert.strictEqual(G2.move(s, 0, 'L0.C5'), true);
  assert.strictEqual(s.players[0].weapon, true, 'weapon applied');
  assert.strictEqual(s.items['L0.P'], undefined, 'weapon item removed');
});

test('item stays', () => {
  const G2 = load();
  const rng = G2.makeRng(1);

  // heal stays when hp full
  const s1 = G2.newGame('ACTG', rng);
  s1.turn = 0;
  s1.players[0].node = 'L0.OP3';
  s1.items = {};
  s1.items['L0.P'] = 'heal';
  s1.players[0].hp = 4;
  s1.players[0].weapon = false;
  s1.actions = 3;
  G2.move(s1, 0, 'L0.C5');
  assert.strictEqual(s1.items['L0.P'], 'heal', 'heal stays when full hp');

  // weapon stays when already armed
  const s2 = G2.newGame('ACTG', rng);
  s2.turn = 0;
  s2.players[0].node = 'L0.OP3';
  s2.items = {};
  s2.items['L0.P'] = 'weapon';
  s2.players[0].weapon = true;
  s2.actions = 3;
  G2.move(s2, 0, 'L0.C5');
  assert.strictEqual(s2.items['L0.P'], 'weapon', 'weapon stays when already armed');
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
  // R3.O4 is at dist 3 from L0.B ('A'); shooter is an atom node
  s.players[0].node = 'R3.O4';
  s.players[0].weapon = false;
  s.players[1].node = 'L0.B'; // base 'A'
  assert.strictEqual(G2.hitChance(s, 0, 1), 2/6);
});

test('hit chance: shooter on T dist 3', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  // L2.B is 'T'; R1.O4 is at dist 3 from L2.B, not 'A'
  s.players[0].node = 'L2.B'; // base 'T'
  s.players[0].weapon = false;
  s.players[1].node = 'R1.O4';
  assert.strictEqual(G2.hitChance(s, 0, 1), 4/6);
});

test('hit chance: dist 4 out of range', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  // L1.P is at dist 4 from L0.C1; range = 3 (no C, no weapon)
  s.players[0].node = 'L0.C1';
  s.players[0].weapon = false;
  s.players[1].node = 'L1.P';
  assert.strictEqual(G2.hitChance(s, 0, 1), 0);
});

test('hit chance: shooter on C dist 4', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  // L1.B is 'C' (range=4); L1.O3 is at dist 4 from L1.B, not 'A'
  s.players[0].node = 'L1.B'; // base 'C'
  s.players[0].weapon = false;
  s.players[1].node = 'L1.O3';
  assert.strictEqual(G2.hitChance(s, 0, 1), 2/6);
});

test('hit chance: shooter C+weapon target A dist 5', () => {
  const G2 = load();
  // Custom minimal map: C_node --(5 edges)--> A_node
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
      {id:0, name:'Player', isBot:false, node:'C_node', hp:4, weapon:true,  alive:true},
      {id:1, name:'Bot 1',  isBot:true,  node:'A_node', hp:4, weapon:false, alive:true},
      {id:2, name:'Bot 2',  isBot:true,  node:'other',  hp:4, weapon:false, alive:true},
      {id:3, name:'Bot 3',  isBot:true,  node:'other',  hp:4, weapon:false, alive:true},
    ],
    items: {}, turn: 0, actions: 2, log: [], over: null
  };
  // range=5, dist=5, atk=0 (C not T), def=1 (target on A)
  // r+0 > 5+1 → r>6: never; only r===6 hits → 1/6
  assert.strictEqual(G2.hitChance(s, 0, 1), 1/6);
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
  s.players[1].node = 'L3.C1'; // dist 1 from L3.B
  s.players[1].hp = 4;
  s.players[1].alive = true;
  s.turn = 0;
  s.actions = 2;
  const result = G2.shoot(s, 0, 1, () => 0.99); // rng→0.99 → roll 6 → always hits
  assert.ok(result !== null, 'shot fired');
  assert.strictEqual(result.roll, 6, 'roll is 6');
  assert.strictEqual(result.hit, true, 'hit');
  assert.strictEqual(result.damage, 2, 'G bonus: damage = 2');
  assert.strictEqual(s.players[1].hp, 2, 'target hp 4 → 2');
});

test('human death ends game', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  // P0 (human) at L0.C1, hp=1; P1 (bot) at L0.C2 (dist 1)
  s.players[0].node = 'L0.C1';
  s.players[0].hp = 1;
  s.players[0].alive = true;
  s.players[1].node = 'L0.C2';
  s.players[1].alive = true;
  s.players[2].node = 'R0.OP3';
  s.players[3].node = 'R3.O3';
  s.turn = 1;  // P1's turn
  s.actions = 2;
  // P1 shoots P0; roll 6 hits; damage 1 → P0.hp=0 → dead → over='lose'
  G2.shoot(s, 1, 0, () => 0.99);
  assert.strictEqual(s.over, 'lose', 'over is lose');
  assert.strictEqual(G2.canShoot(s, 1, 2), false, 'canShoot false when game over');
  s.actions = 2; // restore for move test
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
  G2.shoot(s, 0, 1, () => 0.99); // roll 6 → P1 dies → only human alive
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
  // P1 (bot) at L0.C1, P0 at L0.C3 (dist 2 via C2), actions 2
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
  // P1 at L0.C3, P0 at R3.C1 (dist 5 via L0.C2→L0.C1→L0.B→R3.B→R3.C1 = 5)
  // actions 4; rule 2 fires: L0.C1 (cost 2) is within range 3 of R3.C1 with hitChance > 0
  s.players[0].node = 'R3.C1';
  s.players[1].node = 'L0.C3';
  s.players[2].alive = false;
  s.players[3].alive = false;
  s.turn = 1;
  s.actions = 4;
  s.items = {};
  const a = G2.botAction(s, 1);
  assert.strictEqual(a.type, 'move', 'type is move');
  // The move target must be within range 3 of R3.C1 and cost <= 2
  const dists = G2.distances(s.map, a.to);
  assert.ok(dists['R3.C1'] <= 3, 'target node within range 3 of enemy');
  assert.ok(G2.distances(s.map, 'L0.C3')[a.to] <= 2, 'move cost <= 2');
});

test('bot approaches', () => {
  const G2 = load();
  const s = G2.newGame('ACTG', G2.makeRng(1));
  // P1 (bot) at L0.OP3 (dead end), P0 at L3.O3, only action 1
  // Only reachable node: L0.P (1 step closer to L3.O3)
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
  // P1 at L0.OP1 (dead end), P2 at L0.P (only neighbor) — nothing reachable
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
  // All players are bots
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
  s.players[1].node = 'R3.C1'; // dist 3 via L0.B→R3.B
  // from own node must equal hitChance
  assert.strictEqual(G2.hitChanceFrom(s, 0, 'L0.C1', 1), G2.hitChance(s, 0, 1), 'own node equals hitChance');
  // shooter moves to R3.C1; L0.C2 is dist 4 from R3.C1 (out of range 3) → 0,
  // but dist 1 from L0.C1 (no bonuses) → 5/6
  s.players[0].node = 'R3.C1';
  s.players[1].node = 'L0.C2';
  assert.strictEqual(G2.hitChanceFrom(s, 0, 'R3.C1', 1), 0, 'from R3.C1 out of range → 0');
  assert.strictEqual(G2.hitChanceFrom(s, 0, 'L0.C1', 1), 5/6, 'from L0.C1 dist=1 → 5/6');
});

// --- Finding 5: bot item-node preference only when usable ---

test('bot ignores unneeded item node preference', () => {
  const G2 = load();
  // Custom map: P → n1 → n2(p,heal) → n3 → n4 → n5 → E (chain of 6 steps)
  // Bot at P with actions=3, hp=4 (full). n2 is kind='p' with heal item.
  // dist(P→E)=6, bestDist3=3 (n3), n2 at dist=4=bestDist3+1 qualifies as preferred candidate.
  // Without fix: bot prefers n2 (item node). With fix: canPickup=false (full hp) → moves to n3.
  const customMap = {
    nodes: {
      'P':  {id:'P',  kind:'atom', label:'', x:0, y:0},
      'n1': {id:'n1', kind:'atom', label:'', x:0, y:0},
      'n2': {id:'n2', kind:'p',    label:'P', x:0, y:0},
      'n3': {id:'n3', kind:'atom', label:'', x:0, y:0},
      'n4': {id:'n4', kind:'atom', label:'', x:0, y:0},
      'n5': {id:'n5', kind:'atom', label:'', x:0, y:0},
      'E':  {id:'E',  kind:'atom', label:'', x:0, y:0},
    },
    adj: {
      'P':  ['n1'],
      'n1': ['P', 'n2'],
      'n2': ['n1', 'n3'],
      'n3': ['n2', 'n4'],
      'n4': ['n3', 'n5'],
      'n5': ['n4', 'E'],
      'E':  ['n5'],
    },
    starts: ['P', 'E'], baseIds: [], pIds: ['n2']
  };
  const s = {
    map: customMap,
    players: [
      {id:0, name:'Player', isBot:false, node:'E', hp:4, weapon:false, alive:true},
      {id:1, name:'Bot 1',  isBot:true,  node:'P', hp:4, weapon:false, alive:true},
      {id:2, name:'Bot 2',  isBot:true,  node:'P', hp:4, weapon:false, alive:false},
      {id:3, name:'Bot 3',  isBot:true,  node:'P', hp:4, weapon:false, alive:false},
    ],
    items: {'n2': 'heal'}, turn: 1, actions: 3, log: [], over: null
  };
  // Rule 2 can't fire: from n1 (cost=1, actions-cost=2), dist(n1→E)=5 > range=3 → hitChance=0
  // Rule 3: bestNode3=n3 (dist=3 from E), n2 at dist=4=bestDist3+1 is item but bot full hp
  const a = G2.botAction(s, 1);
  assert.strictEqual(a.type, 'move', 'type is move');
  assert.strictEqual(a.to, 'n3', 'bot moves to bestNode3, not unneeded heal item node');
});
