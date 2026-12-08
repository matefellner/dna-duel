// rules.js — merged game rules (map + engine + bot)
// Top-level declarations: function and var only (browser + vm compatibility)

// --- map section ---
// DNA structural-formula graph builder

var COMPLEMENT_MAP = { A: 'T', T: 'A', C: 'G', G: 'C' };

var PROFILES = ['sniper', 'rusher', 'cautious', 'hunter'];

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
      hp: 4,
      weapon: false,
      burst: 0,
      speed: [],
      shield: false,
      alive: true
    });
  }

  // 4 heal + 3 weapon + 3 burst + 3 speed + 3 shield = 16 spots
  var itemTypes = ['heal','heal','heal','heal',
                   'weapon','weapon','weapon',
                   'burst','burst','burst',
                   'speed','speed','speed',
                   'shield','shield','shield'];
  shuffleArr(itemTypes, rng);
  var items = {};

  // Assign distinct profiles to bot seats (after all existing shuffles to preserve seeded outcomes)
  var profilePool = shuffleArr(PROFILES.slice(), rng);
  var poolIdx = 0;
  for (var pi = 0; pi < 4; pi++) {
    players[pi].profile = players[pi].isBot ? profilePool[poolIdx++] : null;
  }
  for (var j = 0; j < map.itemIds.length; j++) {
    items[map.itemIds[j]] = { type: itemTypes[j], readyAt: 1 };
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
    over: null
  };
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
// heal: hp < 4; weapon: !weapon; burst: burst < 9; speed: always true; shield: !shield.
function canTake(state, pid, type) {
  var p = state.players[pid];
  if (type === 'heal')   return p.hp < 4;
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
  var rng  = 3 + (isT ? 1 : 0) + (shooter.weapon ? 1 : 0);
  var dist = distances(state.map, fromNode)[target.node];
  if (dist === undefined || dist > rng) return 0;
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
// Pickup rules: heal taken only if hp < 4 (hp+1); weapon only if !weapon.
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
    }
  }

  player.node = toId;
  state.log.push('P' + pid + ' moved to ' + toId + ' (cost ' + cost + ')');
  return true;
}

// --- bot section ---
// Bot decision logic.
// No document/window access. botAction is deterministic (no rng needed).

// botAction(state, pid) -> { type: 'shoot', target } | { type: 'move', to } | { type: 'end' }
// Pure: decides only, does not modify state.
// Rules (in priority order):
//   1. actions >= 2 and hitChance > 0 from current pos → shoot best enemy
//   2. Else (actions >= 2): move to reachable node where actions-cost >= 2 and
//      max hit chance on any enemy is best (tie: lower cost)
//   3. Else: move to reachable node strictly closer to nearest alive enemy;
//      prefer base/item node at most 1 further than min-dist node
//   4. actions < 1 → end (also fires when nothing reachable in rule 3)

function botAction(state, pid) {
  var player = state.players[pid];
  var map = state.map;

  // Rule 4: no actions and no free moves → end immediately
  if (state.actions < 1 && (state.freeMoves || 0) < 1) return { type: 'end' };

  if (state.actions >= 2) {
    // Rule 1: some enemy has hitChance > 0 from current position → shoot best
    var bestTarget = -1;
    var bestChance = 0;
    var bestHp = 999;
    for (var i = 0; i < state.players.length; i++) {
      if (i === pid) continue;
      var enemy = state.players[i];
      if (!enemy.alive) continue;
      var ch = hitChanceFrom(state, pid, player.node, i);
      if (ch > 0) {
        // ascending iteration order gives id tie-break implicitly
        if (ch > bestChance ||
            (ch === bestChance && enemy.hp < bestHp)) {
          bestTarget = i;
          bestChance = ch;
          bestHp = enemy.hp;
        }
      }
    }
    if (bestTarget >= 0) return { type: 'shoot', target: bestTarget };

    // Rule 2: among reachable nodes with actions-cost >= 2, pick one with best
    // max hit chance on any alive enemy (tie: lower cost)
    var reach2 = reachable(state, pid);
    var ids2 = Object.keys(reach2);
    var bestNode2 = null;
    var bestChance2 = 0;
    var bestCost2 = 999;
    for (var j = 0; j < ids2.length; j++) {
      var nid = ids2[j];
      var cost = reach2[nid];
      var freeMoves2 = state.freeMoves || 0;
      var actionsAfterMove = state.actions - Math.max(0, cost - freeMoves2);
      if (actionsAfterMove < 2) continue;
      var maxCh = 0;
      for (var k = 0; k < state.players.length; k++) {
        if (k === pid) continue;
        if (!state.players[k].alive) continue;
        var c = hitChanceFrom(state, pid, nid, k);
        if (c > maxCh) maxCh = c;
      }
      if (maxCh > bestChance2 ||
          (maxCh === bestChance2 && maxCh > 0 && cost < bestCost2)) {
        bestNode2 = nid;
        bestChance2 = maxCh;
        bestCost2 = cost;
      }
    }
    if (bestNode2 !== null && bestChance2 > 0) return { type: 'move', to: bestNode2 };
  }

  // Rule 3: approach nearest alive enemy
  var reach3 = reachable(state, pid);
  var ids3 = Object.keys(reach3);
  if (ids3.length === 0) return { type: 'end' };

  // Find nearest alive enemy from current position
  var curDists = distances(map, player.node);
  var nearestEnemyPid = -1;
  var nearestEnemyDist = Infinity;
  for (var i = 0; i < state.players.length; i++) {
    if (i === pid) continue;
    var enemy = state.players[i];
    if (!enemy.alive) continue;
    var d = curDists[enemy.node];
    if (d !== undefined && d < nearestEnemyDist) {
      nearestEnemyDist = d;
      nearestEnemyPid = i;
    }
  }
  if (nearestEnemyPid === -1) return { type: 'end' }; // no alive enemies

  var enemyNode = state.players[nearestEnemyPid].node;

  // For each reachable node compute dist to nearest enemy (cache for two passes)
  var nodeEnemyDist = {};
  for (var j = 0; j < ids3.length; j++) {
    var nid = ids3[j];
    var nd = distances(map, nid)[enemyNode];
    nodeEnemyDist[nid] = (nd !== undefined) ? nd : Infinity;
  }

  // Find minimum dist among strictly-closer nodes
  var bestNode3 = null;
  var bestDist3 = Infinity;
  for (var j = 0; j < ids3.length; j++) {
    var nid = ids3[j];
    var d = nodeEnemyDist[nid];
    if (d >= nearestEnemyDist) continue; // must be strictly closer than current
    if (d < bestDist3) {
      bestDist3 = d;
      bestNode3 = nid;
    }
  }
  if (bestNode3 === null) return { type: 'end' }; // no strictly closer node

  // Prefer base or item node (only if the item can actually be picked up) that is
  // at most 1 further than bestDist3 (still must be strictly closer than current position)
  var preferredNode = null;
  var preferredDist = Infinity;
  for (var j = 0; j < ids3.length; j++) {
    var nid = ids3[j];
    var d = nodeEnemyDist[nid];
    if (d >= nearestEnemyDist || d > bestDist3 + 1) continue;
    var node = map.nodes[nid];
    var isBase = node && node.kind === 'base';
    var itype = itemAt(state, nid);
    var canPickup = itype !== null && canTake(state, pid, itype);
    var isItem = canPickup;
    if (!isBase && !isItem) continue;
    if (d < preferredDist) {
      preferredDist = d;
      preferredNode = nid;
    }
  }

  return { type: 'move', to: preferredNode !== null ? preferredNode : bestNode3 };
}
