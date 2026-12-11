// rules.js — merged game rules (map + engine + bot)
// Top-level declarations: function and var only (browser + vm compatibility)

// --- map section ---
// DNA structural-formula graph builder

var COMPLEMENT_MAP = { A: 'T', T: 'A', C: 'G', G: 'C' };

var PROFILES = ['sniper', 'rusher', 'cautious', 'hunter'];

var MAX_HP = 5;

function complement(seq) {
  var result = '';
  for (var i = 0; i < seq.length; i++) {
    result += COMPLEMENT_MAP[seq[i]];
  }
  return result;
}

// buildMap(seq) — left strand 5'→3' top-to-bottom (e.g. 'ACTG')
// Returns { nodes, adj, starts, baseIds, pIds }
// Node: { id, kind, label, x, y, base? }
function buildMap(seq) {
  var n = seq.length;
  var nodes = {};
  var adj = {};
  var pIds = [];
  var baseIds = [];
  var itemIds = [];

  // Right strand: complement reversed so Rj pairs with L(n-1-j)
  var rightSeq = complement(seq).split('').reverse().join('');

  function addNode(id, kind, label, x, y, base) {
    var node = { id: id, kind: kind, label: label, x: x, y: y };
    if (base !== undefined) node.base = base;
    nodes[id] = node;
    adj[id] = [];
  }

  function addEdge(a, b) {
    adj[a].push(b);
    adj[b].push(a);
  }

  // Layout constants (SVG coordinate space, y increases downward)
  var ROW_H   = 200;  // vertical distance between base-pair rows
  var ROW_OFF = 150;  // y of visual row 0

  // ----------------------------------------------------------------
  // LEFT strand: L0 at visual row 0 (top), L(n-1) at row n-1 (bottom)
  // Backbone runs left-side: P at x≈100, sugar ring to the right, base at x≈430
  // ----------------------------------------------------------------
  for (var i = 0; i < n; i++) {
    var yc  = ROW_OFF + i * ROW_H;
    var pf  = 'L' + i + '.';
    var isFirstL = (i === 0);
    var isLastL  = (i === n - 1);

    addNode(pf + 'P',   'p',    'P',   100, yc);
    addNode(pf + 'OP1', 'atom', 'O',    30, yc - 50);
    addNode(pf + 'OP2', 'atom', 'O⁻', 30, yc + 50);  // O⁻
    if (isFirstL) addNode(pf + 'OP3', 'atom', 'O', 30, yc - 100);
    addNode(pf + 'O5',  'atom', 'O',   165, yc);
    addNode(pf + 'C5',  'atom', '',    215, yc - 50);
    addNode(pf + 'C4',  'atom', '',    270, yc - 70);
    addNode(pf + 'O4',  'atom', 'O',   315, yc - 40);
    addNode(pf + 'C1',  'atom', '',    315, yc + 40);
    addNode(pf + 'C2',  'atom', '',    270, yc + 70);
    addNode(pf + 'C3',  'atom', '',    215, yc + 50);
    addNode(pf + 'B',   'base', seq[i], 430, yc, seq[i]);
    baseIds.push(pf + 'B');
    addNode(pf + 'O3',  'atom', isLastL ? 'OH' : 'O', 165, yc + 80);
    pIds.push(pf + 'P');

    // Intra-nucleotide bonds
    addEdge(pf + 'P',  pf + 'OP1');
    addEdge(pf + 'P',  pf + 'OP2');
    if (isFirstL) addEdge(pf + 'P', pf + 'OP3');
    addEdge(pf + 'P',  pf + 'O5');
    addEdge(pf + 'O5', pf + 'C5');
    addEdge(pf + 'C5', pf + 'C4');
    addEdge(pf + 'C4', pf + 'O4');
    addEdge(pf + 'O4', pf + 'C1');
    addEdge(pf + 'C1', pf + 'C2');
    addEdge(pf + 'C2', pf + 'C3');
    addEdge(pf + 'C3', pf + 'C4');
    addEdge(pf + 'C1', pf + 'B');
    addEdge(pf + 'C3', pf + 'O3');
    itemIds.push(pf + 'OP1');
    itemIds.push(pf + 'OP2');

    // Inter-nucleotide: P[i] bonded to O3[i-1]
    if (!isFirstL) addEdge(pf + 'P', 'L' + (i - 1) + '.O3');
  }

  // ----------------------------------------------------------------
  // RIGHT strand: antiparallel — R0 at visual row n-1 (bottom, 5' end),
  // R(n-1) at visual row 0 (top, 3' end).
  // Backbone runs right-side: P at x≈900, sugar ring to the left, base at x≈570
  // O3 of Rj points UPWARD (toward R(j+1) at smaller y).
  // ----------------------------------------------------------------
  for (var j = 0; j < n; j++) {
    var vRow = n - 1 - j;          // visual row for Rj
    var yc   = ROW_OFF + vRow * ROW_H;
    var pf   = 'R' + j + '.';
    var isFirstR = (j === 0);      // 5' end, bottom
    var isLastR  = (j === n - 1);  // 3' end, top

    addNode(pf + 'P',   'p',    'P',   900, yc);
    addNode(pf + 'OP1', 'atom', 'O',   970, yc - 50);
    addNode(pf + 'OP2', 'atom', 'O⁻', 970, yc + 50);  // O⁻
    if (isFirstR) addNode(pf + 'OP3', 'atom', 'O', 970, yc + 100); // 5' end goes downward
    addNode(pf + 'O5',  'atom', 'O',   835, yc);
    addNode(pf + 'C5',  'atom', '',    785, yc - 50);
    addNode(pf + 'C4',  'atom', '',    730, yc - 70);
    addNode(pf + 'O4',  'atom', 'O',   685, yc - 40);
    addNode(pf + 'C1',  'atom', '',    685, yc + 40);
    addNode(pf + 'C2',  'atom', '',    730, yc + 70);
    addNode(pf + 'C3',  'atom', '',    785, yc + 50);
    addNode(pf + 'B',   'base', rightSeq[j], 570, yc, rightSeq[j]);
    baseIds.push(pf + 'B');
    addNode(pf + 'O3',  'atom', isLastR ? 'OH' : 'O', 835, yc - 80);
    pIds.push(pf + 'P');

    // Intra-nucleotide bonds
    addEdge(pf + 'P',  pf + 'OP1');
    addEdge(pf + 'P',  pf + 'OP2');
    if (isFirstR) addEdge(pf + 'P', pf + 'OP3');
    addEdge(pf + 'P',  pf + 'O5');
    addEdge(pf + 'O5', pf + 'C5');
    addEdge(pf + 'C5', pf + 'C4');
    addEdge(pf + 'C4', pf + 'O4');
    addEdge(pf + 'O4', pf + 'C1');
    addEdge(pf + 'C1', pf + 'C2');
    addEdge(pf + 'C2', pf + 'C3');
    addEdge(pf + 'C3', pf + 'C4');
    addEdge(pf + 'C1', pf + 'B');
    addEdge(pf + 'C3', pf + 'O3');
    itemIds.push(pf + 'OP1');
    itemIds.push(pf + 'OP2');

    // Inter-nucleotide: P[j] bonded to O3[j-1]
    if (!isFirstR) addEdge(pf + 'P', 'R' + (j - 1) + '.O3');
  }

  // Base-pair hydrogen bonds: L{i}.B — R{n-1-i}.B
  for (var i = 0; i < n; i++) {
    addEdge('L' + i + '.B', 'R' + (n - 1 - i) + '.B');
  }

  // v2: four phosphate start positions
  var half = Math.floor(n / 2);
  var starts = [
    'L0.P',
    'L' + half + '.P',
    'R0.P',
    'R' + half + '.P'
  ];

  return { nodes: nodes, adj: adj, starts: starts, baseIds: baseIds, pIds: pIds, itemIds: itemIds };
}

// distances(map, fromId) — BFS distances from fromId to all reachable nodes
function distances(map, fromId) {
  var dist = {};
  var queue = [fromId];
  dist[fromId] = 0;
  for (var qi = 0; qi < queue.length; qi++) {
    var cur = queue[qi];
    var neighbors = map.adj[cur];
    for (var k = 0; k < neighbors.length; k++) {
      var nb = neighbors[k];
      if (dist[nb] === undefined) {
        dist[nb] = dist[cur] + 1;
        queue.push(nb);
      }
    }
  }
  return dist;
}

// shortestPath(map, fromId, toId) — BFS shortest path, inclusive, deterministic
function shortestPath(map, fromId, toId) {
  if (fromId === toId) return [fromId];
  var prev = {};
  var dist = {};
  var queue = [fromId];
  dist[fromId] = 0;
  prev[fromId] = null;
  for (var qi = 0; qi < queue.length; qi++) {
    var cur = queue[qi];
    if (cur === toId) break;
    var neighbors = map.adj[cur];
    for (var k = 0; k < neighbors.length; k++) {
      var nb = neighbors[k];
      if (dist[nb] === undefined) {
        dist[nb] = dist[cur] + 1;
        prev[nb] = cur;
        queue.push(nb);
      }
    }
  }
  if (prev[toId] === undefined) return null;
  var path = [];
  var node = toId;
  while (node !== null) {
    path.unshift(node);
    node = prev[node];
  }
  return path;
}

// --- engine section ---
// Game state, dice, movement, items.
// No document/window access; randomness only via rng argument.

var RESPAWN_ROUNDS = 4;

// makeRng(seed) — mulberry32 PRNG, returns () => number in [0,1)
function makeRng(seed) {
  var s = seed >>> 0;
  return function() {
    s = (s + 0x6D2B79F5) >>> 0;
    var t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fisher-Yates shuffle (in place, returns arr)
function shuffleArr(arr, rng) {
  for (var i = arr.length - 1; i > 0; i--) {
    var j = Math.floor(rng() * (i + 1));
    var tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

// newGame(seq, rng, seats?) -> State
// seats: optional array of 4 {name, human} — enables multiplayer mode.
//   Each player gets name/human from seats[i]; isBot = !human; state.multi = true.
//   Without seats: P0 human 'Player', Bots 1-3 isBot; state.multi = false.
// State = { map, players, items, round, turn, actions, freeMoves, lastRoll, log, over, multi }
// Player = { id, name, isBot, human, node, hp, weapon, burst, speed, shield, alive }
// items = { [oId]: { type: 'heal'|'weapon'|'burst'|'speed'|'shield', readyAt: number } }
function newGame(seq, rng, seats) {
  var map = buildMap(seq);
  var multi = !!(seats && seats.length);

  // Shuffle starts and assign to players
  var startOrder = shuffleArr(map.starts.slice(), rng);
  var players = [];
  for (var i = 0; i < 4; i++) {
    var isBot  = seats ? !seats[i].human : (i !== 0);
    var human  = seats ? !!seats[i].human : (i === 0);
    var name   = seats ? seats[i].name : (i === 0 ? 'Player' : 'Bot ' + i);
    players.push({
      id: i,
      name: name,
      isBot: isBot,
      human: human,
      node: startOrder[i],
      hp: MAX_HP,
      weapon: false,
      burst: 0,
      speed: [],
      shield: false,
      alive: true
    });
  }

  // 16 spots: 4 weapons, one on a random O of each phosphate no player starts on;
  // the other 12 get 3 heal + 3 burst + 3 speed + 3 shield. Weapons never respawn.
  var items = {};
  var startSet = {};
  for (var si = 0; si < map.starts.length; si++) startSet[map.starts[si]] = true;
  for (var wi = 0; wi < map.pIds.length; wi++) {
    var pid0 = map.pIds[wi];
    if (startSet[pid0]) continue;
    var pf0 = pid0.slice(0, -1);   // 'L1.P' -> 'L1.'
    items[pf0 + (rng() < 0.5 ? 'OP1' : 'OP2')] = { type: 'weapon', readyAt: 1 };
  }
  var itemTypes = shuffleArr(['heal','heal','heal','burst','burst','burst',
                              'speed','speed','speed','shield','shield','shield'], rng);

  // Assign distinct profiles to bot seats (after all existing shuffles to preserve seeded outcomes)
  var profilePool = shuffleArr(PROFILES.slice(), rng);
  var poolIdx = 0;
  for (var pi = 0; pi < 4; pi++) {
    players[pi].profile = players[pi].isBot ? profilePool[poolIdx++] : null;
  }
  for (var j = 0, k = 0; j < map.itemIds.length; j++) {
    if (!items[map.itemIds[j]]) items[map.itemIds[j]] = { type: itemTypes[k++], readyAt: 1 };
  }

  return {
    map: map,
    players: players,
    items: items,
    round: 1,
    turn: 0,
    actions: 0,
    freeMoves: 0,
    lastRoll: 0,
    log: [],
    multi: multi,
    over: null,
    itemSeed: Math.floor(rng() * 4294967296)   // drives respawn types (state stays JSON-plain)
  };
}

// Respawned items are drawn from these (no weapon: only the 4 initial ones exist).
var RESPAWN_TYPES = ['heal', 'burst', 'speed', 'shield'];
// At most this many of a type on the board at once (ready or counting down); others unlimited.
var ITEM_CAPS = { heal: 4, shield: 4 };

// nextItemType(state, slotId) -> type for slotId's respawn; one mulberry32 step on state.itemSeed
// (deterministic per game). Types at their cap (counting every other slot) are left out.
function nextItemType(state, slotId) {
  var have = {};
  for (var id in state.items) if (id !== slotId) have[state.items[id].type] = (have[state.items[id].type] || 0) + 1;
  var pool = RESPAWN_TYPES.filter(function(t) { return !(t in ITEM_CAPS) || (have[t] || 0) < ITEM_CAPS[t]; });
  var seed = (state.itemSeed || 0) >>> 0;
  var x = makeRng(seed)();
  state.itemSeed = (seed + 0x6D2B79F5) >>> 0;
  return pool[Math.floor(x * pool.length)];
}

// itemAt(state, nodeId) -> type|null
// Returns item type if the item exists and is available (round >= readyAt), else null.
function itemAt(state, nodeId) {
  var item = state.items[nodeId];
  if (!item) return null;
  return state.round >= item.readyAt ? item.type : null;
}

// itemCountdown(state, nodeId) -> number
// Returns rounds left until item respawns (0 if ready or no item).
function itemCountdown(state, nodeId) {
  var item = state.items[nodeId];
  if (!item) return 0;
  var left = item.readyAt - state.round;
  return left > 0 ? left : 0;
}

// canTake(state, pid, type) -> boolean
// heal: hp < MAX_HP; weapon: !weapon; burst: burst < 9; speed: always true; shield: !shield.
function canTake(state, pid, type) {
  var p = state.players[pid];
  if (type === 'heal')   return p.hp < MAX_HP;
  if (type === 'weapon') return !p.weapon;
  if (type === 'burst')  return p.burst < 9;
  if (type === 'speed')  return true;
  if (type === 'shield') return !p.shield;
  return false;
}

// rollActions(state, rng) -> number
// At start of player p's turn: decrement speed stacks, drop zeros, set freeMoves = speed.length,
// roll d6 (stored in state.lastRoll), apply shield penalty (actions = max(1, roll-1) if shield),
// set state.actions, return it.
function rollActions(state, rng) {
  var p = state.players[state.turn];
  // Decrement speed stacks, drop those that reach 0
  var newSpeed = [];
  for (var i = 0; i < p.speed.length; i++) {
    p.speed[i]--;
    if (p.speed[i] > 0) newSpeed.push(p.speed[i]);
  }
  p.speed = newSpeed;
  state.freeMoves = p.speed.length;
  var roll = Math.floor(rng() * 6) + 1;
  state.lastRoll = roll;
  state.actions = p.shield ? Math.max(1, roll - 1) : roll;
  return state.actions;
}

// occupied(state, nodeId) -> boolean — true if any alive figure is on nodeId
function occupied(state, nodeId) {
  var players = state.players;
  for (var i = 0; i < players.length; i++) {
    if (players[i].alive && players[i].node === nodeId) return true;
  }
  return false;
}

// reachable(state, pid) -> {[nodeId]: cost}
// Nodes with 0 < cost <= actions+freeMoves that are not occupied.
// Distances computed ignoring occupancy (pass-through allowed).
function reachable(state, pid) {
  var player = state.players[pid];
  var dist = distances(state.map, player.node);
  var result = {};
  var budget = state.actions + (state.freeMoves || 0);
  var ids = Object.keys(dist);
  for (var i = 0; i < ids.length; i++) {
    var id = ids[i];
    var cost = dist[id];
    if (cost > 0 && cost <= budget && !occupied(state, id)) {
      result[id] = cost;
    }
  }
  return result;
}

// baseAt(state, pid) -> 'A'|'T'|'C'|'G'|null
// Returns the base letter if the player is standing on a base node, null otherwise.
function baseAt(state, pid) {
  var node = state.map.nodes[state.players[pid].node];
  if (node && node.kind === 'base') return node.base;
  return null;
}

// range(state, pid) -> number
// Base range 3 + 1 if on T base (Távcső) + 1 if holding weapon.
function range(state, pid) {
  var base = baseAt(state, pid);
  var player = state.players[pid];
  return 3 + (base === 'T' ? 1 : 0) + (player.weapon ? 1 : 0);
}

// hitChanceFrom(state, sid, fromNode, tid) -> number (0..1)
// Computes hit chance as if shooter stood on fromNode.
// Range and atk bonus are computed from fromNode; def bonus from target's actual node.
// Returns 0 if either player is dead or target is out of range from fromNode.
// 6 always hits; otherwise r + atk > dist + def.
function hitChanceFrom(state, sid, fromNode, tid) {
  var shooter = state.players[sid];
  var target  = state.players[tid];
  if (!shooter.alive || !target.alive) return 0;
  var fromNodeObj = state.map.nodes[fromNode];
  var isT  = fromNodeObj && fromNodeObj.kind === 'base' && fromNodeObj.base === 'T';
  var rangeV = 3 + (isT ? 1 : 0) + (shooter.weapon ? 1 : 0);
  var dist = distances(state.map, fromNode)[target.node];
  if (dist === undefined || dist > rangeV) return 0;
  var atk = (fromNodeObj && fromNodeObj.kind === 'base' && fromNodeObj.base === 'C') ? 1 : 0;
  var def = baseAt(state, tid) === 'A' ? 1 : 0;
  var hits = 0;
  for (var r = 1; r <= 6; r++) {
    if (r === 6 || r + atk > dist + def) hits++;
  }
  return hits / 6;
}

// hitChance(state, sid, tid) -> number  (0..1)
// Returns 0 if either player is dead or target is out of range.
// Delegates to hitChanceFrom using the shooter's current node.
function hitChance(state, sid, tid) {
  var shooter = state.players[sid];
  if (!shooter.alive) return 0;
  return hitChanceFrom(state, sid, shooter.node, tid);
}

// canShoot(state, sid, tid) -> boolean
// True iff: game not over, shooter's turn, actions >= 2, both alive,
//           sid !== tid, target within range.
function canShoot(state, sid, tid) {
  if (state.over !== null) return false;
  if (state.turn !== sid) return false;
  if (state.actions < 2) return false;
  if (sid === tid) return false;
  var shooter = state.players[sid];
  var target  = state.players[tid];
  if (!shooter.alive || !target.alive) return false;
  var dist = distances(state.map, shooter.node)[target.node];
  return dist !== undefined && dist <= range(state, sid);
}

// shoot(state, sid, tid, rng) -> null | { roll, hit, damage, burst, shielded }
// Returns null (no state change) if !canShoot.
// Spends 2 actions, rolls d6, applies damage if hit, checks end condition.
// If target has shield on a hit: damage=0, shield consumed, burst charge still spent;
// hit stays true, shielded:true; log suffix ' SHIELD'.
function shoot(state, sid, tid, rng) {
  if (!canShoot(state, sid, tid)) return null;
  var shooter = state.players[sid];
  var target  = state.players[tid];
  var roll    = Math.floor(rng() * 6) + 1;
  var atk  = baseAt(state, sid) === 'C' ? 1 : 0;
  var def  = baseAt(state, tid) === 'A' ? 1 : 0;
  var dist = distances(state.map, shooter.node)[target.node];
  var hit  = (roll === 6 || roll + atk > dist + def);
  var damage = 0;
  var burstActive = shooter.burst > 0;
  var shielded = false;
  state.actions -= 2;
  if (hit) {
    if (target.shield) {
      // Shield absorbs: damage stays 0, shield consumed, burst charge still spent by shooter
      target.shield = false;
      shielded = true;
    } else {
      var G = baseAt(state, sid) === 'G' ? 1 : 0;
      damage = (1 + G) * (burstActive ? 2 : 1);
      target.hp -= damage;
      if (target.hp <= 0) target.alive = false;
    }
  }
  if (burstActive) shooter.burst--;
  state.log.push('P' + sid + ' shot P' + tid + ' roll=' + roll + (hit ? ' HIT dmg=' + damage : ' MISS') + (burstActive ? ' BURST' : '') + (shielded ? ' SHIELD' : ''));
  // End condition
  if (state.multi) {
    // Multiplayer: alive ≤ 1 or no alive human → 'end'; winner = single alive id or null
    var aliveCount = 0;
    var aliveId = null;
    var anyHumanAlive = false;
    for (var i = 0; i < state.players.length; i++) {
      if (state.players[i].alive) {
        aliveCount++;
        aliveId = state.players[i].id;
        if (state.players[i].human) anyHumanAlive = true;
      }
    }
    if (aliveCount <= 1 || !anyHumanAlive) {
      state.over = 'end';
      state.winner = aliveCount === 1 ? aliveId : null;
    }
  } else {
    // Single-player: human (P0) dead → lose; no bots alive → win
    if (!state.players[0].alive) {
      state.over = 'lose';
    } else {
      var anyBotAlive = false;
      for (var i = 1; i < state.players.length; i++) {
        if (state.players[i].isBot && state.players[i].alive) { anyBotAlive = true; break; }
      }
      if (!anyBotAlive) state.over = 'win';
    }
  }
  return { roll: roll, hit: hit, damage: damage, burst: burstActive, shielded: shielded };
}

// endTurn(state) — no-op if over; else advance to next alive player, reset actions/freeMoves.
// Increments state.round when the next player's id <= current (wrap around).
function endTurn(state) {
  if (state.over !== null) return;
  var n = state.players.length;
  for (var i = 1; i <= n; i++) {
    var next = (state.turn + i) % n;
    if (state.players[next].alive) {
      if (next <= state.turn) state.round++;
      state.turn = next;
      state.actions = 0;
      state.freeMoves = 0;
      return;
    }
  }
}

// move(state, pid, toId) -> boolean
// Returns false (no change) if:
//   - game is over
//   - not pid's turn
//   - toId not in reachable
// Otherwise follows shortestPath, picks up items on every node after start,
// subtracts cost from actions, logs, returns true.
// Pickup rules: heal taken only if hp < MAX_HP (hp+1); weapon only if !weapon.
// Items that don't apply stay in place.
function move(state, pid, toId) {
  if (state.over !== null) return false;
  if (state.turn !== pid) return false;
  var r = reachable(state, pid);
  if (r[toId] === undefined) return false;

  var player = state.players[pid];
  var path = shortestPath(state.map, player.node, toId);
  var cost = path.length - 1;

  // Pay cost first (freeMoves before actions); pickup effects do not retroactively cover this move
  var fromFree = Math.min(cost, state.freeMoves || 0);
  state.freeMoves = (state.freeMoves || 0) - fromFree;
  state.actions -= (cost - fromFree);

  // Apply item pickups on every node visited after the start
  for (var i = 1; i < path.length; i++) {
    var nodeId = path[i];
    var itype = itemAt(state, nodeId);
    if (itype !== null && canTake(state, pid, itype)) {
      if (itype === 'heal')        player.hp += 1;
      else if (itype === 'weapon') player.weapon = true;
      else if (itype === 'burst')  player.burst = Math.min(9, player.burst + 3);
      else if (itype === 'speed')  {
        player.speed.push(5);
        state.freeMoves = (state.freeMoves || 0) + 1;
      }
      else if (itype === 'shield') player.shield = true;
      state.items[nodeId].readyAt = state.round + RESPAWN_ROUNDS;
      state.items[nodeId].type = nextItemType(state, nodeId);
    }
  }

  player.node = toId;
  state.log.push('P' + pid + ' moved to ' + toId + ' (cost ' + cost + ')');
  return true;
}

// --- bot section ---
// Utility bot (design-v4 §2). No document/window access; deterministic, no rng.
//
// Every call scores whole-turn plans and returns the first action of the best one:
//   (a) move to X (any reachable node, or stay), then shoot from X with what is left;
//   (b) shoot k times from here, then move to Y (or stay).
// Score = dealt damage + kill chance + item/base value + next-turn opportunity
//         - danger (expected damage the others can do to the end node before our next turn)
//         - distance-preference penalty; the profile supplies the weights.
// The next call re-plans from the new state, so the plan is never stored.

// Per-profile weights. dmg/kill/weak: shooting value; danger/hurt: risk aversion
// (hurt scales danger up as hp drops); opp: value of a good firing spot for next turn;
// pref: preferred end distance ('range' = edge of own range to the nearest enemy, 'range+1' = one
// step beyond it, 'weak' = own range to the weakest enemy, number = fixed distance to the nearest);
// close/far: penalty per step closer/farther than pref (far grows with the round, BOT_PRESSURE);
// items/near: value of an item picked up now / reachable later; base: value of ending on that base.
// Risk order (spec: rusher takes risks, cautious avoids them): danger and hurt are
// rusher < sniper = hunter < cautious. Tuned with tools/sim.js (results in tools/sim-results.md).
var BOT_WEIGHTS = {
  sniper:   { dmg: 1.0, kill: 2.5, weak: 0.3, danger: 0.9, hurt: 0.7, opp: 0.5, pref: 'range', close: 0.6, far: 0.1, near: 0.5,
              items: { heal: 0.7, weapon: 2.0, burst: 0.6, speed: 0.4, shield: 0.5 }, base: { A: 0.2, T: 0.6, C: 0.2, G: 0.1 } },
  rusher:   { dmg: 1.3, kill: 2.5, weak: 0.2, danger: 0.75, hurt: 0.5, opp: 0.9, pref: 2, close: 0.0, far: 0.05, near: 0.5,
              items: { heal: 0.6, weapon: 0.8, burst: 1.5, speed: 1.0, shield: 0.3 }, base: { A: 0.1, T: 0.1, C: 0.2, G: 0.6 } },
  cautious: { dmg: 0.9, kill: 2.5, weak: 0.2, danger: 1.05, hurt: 1.0, opp: 0.3, pref: 'range+1', close: 0.3, far: 0.35, near: 0.6,
              items: { heal: 1.2, weapon: 0.8, burst: 0.5, speed: 0.5, shield: 1.2 }, base: { A: 0.6, T: 0.2, C: 0.1, G: 0.1 } },
  hunter:   { dmg: 1.0, kill: 3.5, weak: 0.8, danger: 0.9, hurt: 0.7, opp: 0.7, pref: 'weak', close: 0.0, far: 0.15, near: 0.5,
              items: { heal: 0.7, weapon: 1.0, burst: 1.0, speed: 0.5, shield: 0.5 }, base: { A: 0.2, T: 0.2, C: 0.6, G: 0.3 } }
};

// share of an enemy's threat attributed to us: T_me^ATTR / sum over its targets of T^ATTR
var BOT_ATTR = 2;

// rounds after which the 'too far' penalty has doubled
var BOT_PRESSURE = 15;

var BOT_GEO_CACHE = (typeof WeakMap === 'function') ? new WeakMap() : null;

// botGeo(map) -> { ids, idx, n, D, base } — all-pairs distances, computed once per map object.
function botGeo(map) {
  if (BOT_GEO_CACHE) {
    var cached = BOT_GEO_CACHE.get(map);
    if (cached) return cached;
  }
  var ids = Object.keys(map.adj);
  var n = ids.length;
  var idx = {};
  for (var i = 0; i < n; i++) idx[ids[i]] = i;
  var D = new Array(n * n);
  for (var k = 0; k < n * n; k++) D[k] = 999;
  var base = new Array(n);
  for (var a = 0; a < n; a++) {
    var da = distances(map, ids[a]);
    for (var id in da) D[a * n + idx[id]] = da[id];
    var node = map.nodes[ids[a]];
    base[a] = (node && node.kind === 'base') ? node.base : null;
  }
  var g = { ids: ids, idx: idx, n: n, D: D, base: base };
  if (BOT_GEO_CACHE) BOT_GEO_CACHE.set(map, g);
  return g;
}

// botHitP(d, atk, def) — engine hit rule: 6 always hits, else roll + atk > d + def.
function botHitP(d, atk, def) {
  var h = 0;
  for (var r = 1; r <= 6; r++) if (r === 6 || r + atk > d + def) h++;
  return h / 6;
}

// botExpDmg(sh, D, def, tShield) — expected damage a shooter does next turn to a target
// D steps away, averaged over its d6 (shield penalty, surviving free moves included).
// sh = { weapon, burst, shield, free, base } where base is the shooter's current base letter
// (it only counts if the shooter does not move). Moves are assumed to go straight at the target.
function botExpDmg(sh, D, def, tShield) {
  var total = 0;
  var burstMul = sh.burst > 0 ? 2 : 1;
  for (var roll = 1; roll <= 6; roll++) {
    var a = sh.shield ? Math.max(1, roll - 1) : roll;
    var best = 0;
    for (var m = 0; m <= a + sh.free; m++) {
      var d = D - m;
      if (d < 1) break;
      var shots = Math.floor((a - Math.max(0, m - sh.free)) / 2);
      if (shots < 1) { if (m >= sh.free) break; else continue; }
      var stay = (m === 0);
      var rangeV = 3 + (sh.weapon ? 1 : 0) + (stay && sh.base === 'T' ? 1 : 0);
      if (d > rangeV) continue;
      var p = botHitP(d, (stay && sh.base === 'C') ? 1 : 0, def);
      var dmg = (1 + (stay && sh.base === 'G' ? 1 : 0)) * burstMul;
      var ev = dmg * (shots * p - (tShield ? 1 - Math.pow(1 - p, shots) : 0));
      if (ev > best) best = ev;
    }
    total += best;
  }
  return total / 6;
}

// botItemValue(w, type, me) — value of picking up `type` given our (simulated) state, 0 if useless.
function botItemValue(w, type, me) {
  if (type === 'heal')   return me.hp < MAX_HP ? w.items.heal * (1 + (MAX_HP - me.hp) * 0.5) : 0;
  if (type === 'weapon') return me.weapon ? 0 : w.items.weapon;
  if (type === 'burst')  return me.burst >= 9 ? 0 : w.items.burst * (me.burst === 0 ? 1 : 0.4);
  if (type === 'speed')  return w.items.speed;
  if (type === 'shield') return me.shield ? 0 : w.items.shield;
  return 0;
}

// botShots(...) — value of n shots from node xi with our stats `me`; picks the best primary target,
// spare shots after a kill go to the best other target. Returns { val, target, kill }.
function botShots(ctx, xi, n, me) {
  var res = { val: 0, target: -1, kill: 0 };
  if (n < 1) return res;
  var g = ctx.geo, w = ctx.w;
  var xb = g.base[xi];
  var rngX = 3 + (me.weapon ? 1 : 0) + (xb === 'T' ? 1 : 0);
  var atk = xb === 'C' ? 1 : 0;
  var baseDmg = 1 + (xb === 'G' ? 1 : 0);
  var ps = [];
  for (var e = 0; e < ctx.enemies.length; e++) {
    var t = ctx.enemies[e];
    var d = g.D[xi * g.n + t.i];
    ps.push(d <= rngX ? botHitP(d, atk, t.def) : 0);
  }
  for (var e1 = 0; e1 < ctx.enemies.length; e1++) {
    var p = ps[e1];
    if (p === 0) continue;
    var tg = ctx.enemies[e1];
    var weakMul = 1 + w.weak * (MAX_HP - tg.hp) / (MAX_HP - 1);
    // spare-shot value: best single shot at someone else
    var spare = 0;
    for (var e2 = 0; e2 < ctx.enemies.length; e2++) {
      if (e2 === e1 || ps[e2] === 0) continue;
      var v2 = w.dmg * ps[e2] * baseDmg * (1 + w.weak * (MAX_HP - ctx.enemies[e2].hp) / (MAX_HP - 1));
      if (v2 > spare) spare = v2;
    }
    var dist = [{ hp: tg.hp, sh: tg.shield, bu: me.burst, pr: 1 }];
    var exp = 0, left = 0;
    for (var s = 0; s < n; s++) {
      var next = [];
      for (var q = 0; q < dist.length; q++) {
        var st = dist[q];
        if (st.hp <= 0) { left += st.pr; next.push(st); continue; }
        var dm = baseDmg * (st.bu > 0 ? 2 : 1);
        var nb = st.bu > 0 ? st.bu - 1 : 0;
        if (st.sh) next.push({ hp: st.hp, sh: false, bu: nb, pr: st.pr * p });
        else {
          exp += st.pr * p * Math.min(dm, st.hp);
          next.push({ hp: st.hp - dm, sh: false, bu: nb, pr: st.pr * p });
        }
        next.push({ hp: st.hp, sh: st.sh, bu: nb, pr: st.pr * (1 - p) });
      }
      dist = next;
    }
    var kill = 0;
    for (var q2 = 0; q2 < dist.length; q2++) if (dist[q2].hp <= 0) kill += dist[q2].pr;
    var val = w.dmg * weakMul * exp + w.kill * kill + left * spare;
    if (val > res.val) { res.val = val; res.target = tg.pid; res.kill = kill; }
  }
  return res;
}

// botEndValue(ctx, yi, me, killed, killP, taken) — value of ending the turn on node yi:
// danger, next-turn opportunity, distance preference, base, nearby items (not the ones `taken` on the way).
function botEndValue(ctx, yi, me, killed, killP, taken) {
  var g = ctx.geo, w = ctx.w, st = ctx.state;
  var yb = g.base[yi];
  var def = yb === 'A' ? 1 : 0;
  var hpEff = Math.max(1, me.hp);
  var danger = 0, opp = 0, nearest = 999, weakD = 999, weakHp = 99;
  for (var e = 0; e < ctx.enemies.length; e++) {
    var t = ctx.enemies[e];
    var alive = t.pid === killed ? 1 - killP : 1;
    var D = g.D[t.i * g.n + yi];
    if (D < nearest) nearest = D;
    if (t.hp < weakHp || (t.hp === weakHp && D < weakD)) { weakHp = t.hp; weakD = D; }
    var key = e * 4096 + D * 4 + def * 2 + (me.shield ? 1 : 0);
    var T = ctx.memo[key];
    if (T === undefined) { T = botExpDmg(t.sh, D, def, me.shield); ctx.memo[key] = T; }
    if (T > 0) {
      var Ta = Math.pow(T, BOT_ATTR);
      danger += alive * T * Ta / (Ta + t.others);
    }
    // our own chances from here next turn (we stay on yi's base only if we do not move)
    var okey = 'o' + e + '_' + D + '_' + yb + '_' + (me.weapon ? 1 : 0) + (me.burst > 0 ? 1 : 0) + (me.shield ? 1 : 0);
    var O = ctx.memo[okey];
    if (O === undefined) {
      O = botExpDmg({ weapon: me.weapon, burst: me.burst, shield: me.shield, free: ctx.nextFree, base: yb }, D, t.def, t.shield);
      ctx.memo[okey] = O;
    }
    var ov = alive * O * (1 + w.weak * (MAX_HP - t.hp) / (MAX_HP - 1));
    if (ov > opp) opp = ov;
  }
  var score = -w.danger * danger * (1 + w.hurt * (MAX_HP - hpEff) / hpEff) + w.opp * opp;
  var myRange = 3 + (me.weapon ? 1 : 0) + (yb === 'T' ? 1 : 0);
  var pref = w.pref === 'range' ? myRange : w.pref === 'range+1' ? myRange + 1 : w.pref === 'weak' ? myRange : w.pref;
  var refD = w.pref === 'weak' ? weakD : nearest;
  if (refD < 999) {
    if (refD < pref) score -= w.close * (pref - refD);
    // engagement pressure grows with the round so bots never sit out of reach forever
    var far = w.far * (1 + (st.round || 1) / BOT_PRESSURE);
    if (refD > pref) score -= far * (refD - pref);
  }
  if (yb) score += w.base[yb] || 0;
  // nearby items we could use next turn
  var bestNear = 0;
  for (var k = 0; k < ctx.itemNodes.length; k++) {
    var it = ctx.itemNodes[k];
    if (taken && taken[it.i]) continue;
    var v = botItemValue(w, it.type, me);
    if (v <= 0) continue;
    var dI = g.D[yi * g.n + it.i];
    if (dI === 0) continue;
    var nv = v / (1 + dI);
    if (nv > bestNear) bestNear = nv;
  }
  return score + w.near * bestNear;
}

// botAction(state, pid) -> { type: 'shoot', target } | { type: 'move', to } | { type: 'end' }
// Pure: decides only, does not modify state. Profile = state.players[pid].profile || 'hunter'.
function botAction(state, pid) {
  var player = state.players[pid];
  var free = state.freeMoves || 0;
  if (state.over !== null || !player.alive) return { type: 'end' };
  if (state.actions < 1 && free < 1) return { type: 'end' };

  var w = BOT_WEIGHTS[player.profile] || BOT_WEIGHTS.hunter;
  var geo = botGeo(state.map);
  var n = geo.n;
  var ci = geo.idx[player.node];

  // enemies with their public stats
  var enemies = [];
  for (var i = 0; i < state.players.length; i++) {
    var q = state.players[i];
    if (i === pid || !q.alive) continue;
    var f = 0;
    for (var s = 0; s < (q.speed || []).length; s++) if (q.speed[s] > 1) f++;
    var qi = geo.idx[q.node];
    enemies.push({ pid: i, i: qi, hp: q.hp, shield: !!q.shield, def: geo.base[qi] === 'A' ? 1 : 0,
                   sh: { weapon: q.weapon, burst: q.burst, shield: q.shield, free: f, base: geo.base[qi] }, others: 0 });
  }
  if (enemies.length === 0) return { type: 'end' };
  // each enemy's threat on the other enemies (fixed this call) for threat attribution
  for (var a = 0; a < enemies.length; a++) {
    var sum = 0;
    for (var b = 0; b < enemies.length; b++) {
      if (a === b) continue;
      var Tb = botExpDmg(enemies[a].sh, geo.D[enemies[a].i * n + enemies[b].i], enemies[b].def, enemies[b].shield);
      sum += Math.pow(Tb, BOT_ATTR);
    }
    enemies[a].others = sum;
  }

  var myFree = 0;
  for (var s2 = 0; s2 < (player.speed || []).length; s2++) if (player.speed[s2] > 1) myFree++;
  var itemNodes = [];
  for (var itId in state.items) {
    if (itemAt(state, itId) !== null && geo.idx[itId] !== undefined) itemNodes.push({ i: geo.idx[itId], type: state.items[itId].type });
  }
  var ctx = { state: state, geo: geo, w: w, enemies: enemies, memo: {}, nextFree: myFree, itemNodes: itemNodes };

  // occupied nodes and BFS tree from our node (same neighbour order as shortestPath → same paths)
  var occ = {};
  for (var o = 0; o < state.players.length; o++) if (state.players[o].alive) occ[state.players[o].node] = true;
  var prev = {};
  prev[player.node] = null;
  var queue = [player.node];
  for (var qh = 0; qh < queue.length; qh++) {
    var nb = state.map.adj[queue[qh]];
    for (var k = 0; k < nb.length; k++) if (prev[nb[k]] === undefined) { prev[nb[k]] = queue[qh]; queue.push(nb[k]); }
  }
  var budget = state.actions + free;
  var me0 = { hp: player.hp, weapon: player.weapon, burst: player.burst, shield: player.shield };

  // walk the path to `to`, simulating pickups; returns { me, items (value), taken (node index set) }
  function walk(to) {
    var path = [];
    for (var x = to; x !== player.node; x = prev[x]) path.unshift(x);
    var me = { hp: me0.hp, weapon: me0.weapon, burst: me0.burst, shield: me0.shield };
    var val = 0, taken = {};
    for (var p = 0; p < path.length; p++) {
      var it = itemAt(state, path[p]);
      if (it === null) continue;
      var v = botItemValue(w, it, me);
      if (it === 'heal' && me.hp < MAX_HP) me.hp++;
      else if (it === 'weapon' && !me.weapon) me.weapon = true;
      else if (it === 'burst' && me.burst < 9) me.burst = Math.min(9, me.burst + 3);
      else if (it === 'speed') { /* free move: valued via botItemValue */ }
      else if (it === 'shield' && !me.shield) me.shield = true;
      else continue;
      taken[geo.idx[path[p]]] = true;
      val += v;
    }
    return { me: me, items: val, taken: taken };
  }

  var best = { score: -Infinity, act: { type: 'end' } };
  function consider(score, act) {
    if (score > best.score + 1e-9) { best.score = score; best.act = act; }
  }

  var maxShotsHere = Math.floor(state.actions / 2);
  // (b) shoot k times here, then move to Y (k = 0 with Y = here is "stay / end")
  for (var kk = maxShotsHere; kk >= 0; kk--) {
    var shot = botShots(ctx, ci, kk, me0);
    if (kk > 0 && shot.target < 0) continue;
    var left = state.actions - 2 * kk + free;
    var firstAct = kk > 0 ? { type: 'shoot', target: shot.target } : { type: 'end' };
    consider(shot.val + botEndValue(ctx, ci, me0, shot.target, shot.kill), firstAct);
    if (kk === 0) break;   // k = 0 moves are covered by plan (a)
    for (var yid in prev) {
      var yi = geo.idx[yid];
      var cy = geo.D[ci * n + yi];
      if (cy === 0 || cy > left || occ[yid]) continue;
      var wy = walk(yid);
      consider(shot.val + wy.items + botEndValue(ctx, yi, wy.me, shot.target, shot.kill, wy.taken) - 0.01 * cy, firstAct);
    }
  }
  // (a) move to X, then shoot from X with what is left
  for (var xid in prev) {
    var xi = geo.idx[xid];
    var cx = geo.D[ci * n + xi];
    if (cx === 0 || cx > budget || occ[xid]) continue;
    var wx = walk(xid);
    var actLeft = state.actions - Math.max(0, cx - free);
    var sx = botShots(ctx, xi, Math.floor(actLeft / 2), wx.me);
    consider(sx.val + wx.items + botEndValue(ctx, xi, wx.me, sx.target, sx.kill, wx.taken) - 0.01 * cx, { type: 'move', to: xid });
  }

  var act = best.act;
  if (act.type === 'shoot' && !canShoot(state, pid, act.target)) return { type: 'end' };
  return act;
}
