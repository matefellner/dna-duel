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
// Action roll is 2d4: [sum, ways out of 16].
var ACTION_ROLLS = [[2, 1], [3, 2], [4, 3], [5, 4], [6, 3], [7, 2], [8, 1]];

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
// State = { map, players, items, round, turn, actions, freeMoves, lastRoll, log, over, multi,
//           itemSeed, epicSeed, epics, shots, fx }
// Player = { id, name, isBot, human, node, hp, weapon, burst, speed, shield, epic, alive, profile, team }
// team: versus = id (teams of one), co-op = 0 (one team), teams = id % 2; see teamOf / sameTeam.
// items = { [oId]: { type: 'heal'|'weapon'|'burst'|'speed'|'shield', readyAt: number } }
// opts.mode: one of MODES, else 'versus': 'versus' (default) | 'coop' (zombie survival, see the co-op
// section) | 'teams' (2v2: seats 0/2 vs 1/3, starts by strand, see teamStarts). Every state has
// state.mode; a co-op state also has zombies, nextZombie, zombieSeed, zphase, drops, stats; a teams
// state has winTeam (null while running, the winning team at the end, see checkOver).
// An infection state ('infection', see the infection section) has winTeam, infectSeed, bites, stats;
// one seat (drawn from infectSeed) starts infected (team TEAM_I, INFECT_HP), the others are human (TEAM_H).
// A relay state ('relay', see the relay section) starts on relayStarts (same shuffle) and has relay;
// every player has home (its start node); the weapons go to the phosphates nobody starts on.
// opts.mode 'boss' (or 'coop' with opts.boss === true): a co-op state plus boss, stats.bossDmg and
// BOSS_START_MINES mine charges per player (see the boss section).
// The mode never changes the rng draws, so a seed gives the same starts / items in every mode (teams
// only reorders the shuffled starts, teamStarts).
function newGame(seq, rng, seats, opts) {
  var mode = opts && MODES.indexOf(opts.mode) >= 0 ? opts.mode : 'versus';
  // boss: a co-op game with state.boss (room mode 'boss', or mode 'coop' + boss: true)
  var boss = mode === 'boss' || (mode === 'coop' && !!opts && opts.boss === true);
  if (mode === 'boss') mode = 'coop';
  var map = buildMap(seq);
  var multi = !!(seats && seats.length);

  // Shuffle starts and assign to players (relay: its own 4 starts, the same 4-element shuffle → same rng draws)
  var startList = mode === 'relay' ? relayStarts(map) : map.starts;
  var startOrder = shuffleArr(startList.slice(), rng);
  if (mode === 'teams') startOrder = teamStarts(startOrder);   // reorder only: no rng draw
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
      mines: 0,             // normal mine charges (mine item)
      epic: null,
      alive: true,
      team: mode === 'teams' ? i % 2 : mode === 'coop' ? 0 : i
    });
  }

  // 16 spots: 4 weapons, one on a random O of each phosphate no player starts on;
  // the other 12 get 3 heal + 3 burst + 3 speed + 3 shield. Weapons never respawn.
  var items = {};
  var startSet = {};
  for (var si = 0; si < startList.length; si++) startSet[startList[si]] = true;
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
  var itemSeed = Math.floor(rng() * 4294967296);
  // epic stream derived from itemSeed: no extra rng draw, so seeded games keep their dice
  var epicSeed = Math.floor(makeRng((itemSeed ^ 0x5BD1E995) >>> 0)() * 4294967296);

  var state = {
    mode: mode,
    map: map,
    players: players,
    items: items,
    round: 1,
    turn: 0,
    actions: 0,
    freeMoves: 0,
    lastRoll: 0,
    lastDice: null,
    log: [],
    multi: multi,
    over: null,
    itemSeed: itemSeed,   // drives respawn types (state stays JSON-plain)
    epicSeed: epicSeed,   // drives epic items: node, tier, category, landing seat
    epics: [],
    mines: [],            // placed mines [{ owner, node, until, hidden }]
    shots: 0,             // shots fired in the current turn (silver burst epic)
    jumped: false,        // jump epic already used in the current turn
    struck: false,        // sword epic strike already used in the current turn
    fx: []
  };
  if (mode === 'teams') state.winTeam = null;
  if (mode === 'relay') {
    for (var hi = 0; hi < players.length; hi++) players[hi].home = players[hi].node;
    state.relay = { spot: 0, live: true, carrier: null, at: null, held: 0, score: [0, 0, 0, 0] };
  }
  if (mode === 'infection') {
    state.winTeam = null;
    // infection stream (first infected, respawn nodes), derived like zombieSeed: no extra rng draw
    state.infectSeed = Math.floor(makeRng((itemSeed ^ 0x3C6EF372) >>> 0)() * 4294967296);
    state.bites = 0;          // bites in the current turn (INFECT_BITE_CAP)
    var first = Math.floor(seedDraw(state, 'infectSeed') * players.length);
    state.stats = { firstInfected: first, infectedAt: {}, infectedBy: {}, lastVictim: null, kills: {}, bites: {}, roundsSurvived: 0 };
    for (var ii = 0; ii < players.length; ii++) {
      players[ii].team = ii === first ? TEAM_I : TEAM_H;
      if (ii === first) players[ii].hp = INFECT_HP;
      state.stats.infectedAt[ii] = ii === first ? 1 : null;
      state.stats.infectedBy[ii] = null;
      state.stats.kills[ii] = 0;
      state.stats.bites[ii] = 0;
    }
  }
  if (mode === 'coop') {
    state.zombies = [];       // [{ id, node, hp }], oldest (lowest id) first
    state.nextZombie = 1;
    // zombie stream (spawn nodes, 1d4 steps, drops), derived like epicSeed: no extra rng draw
    state.zombieSeed = Math.floor(makeRng((itemSeed ^ 0x2545F491) >>> 0)() * 4294967296);
    state.zphase = null;      // { queue: [zombie id] } while the zombie phase is running
    state.drops = [];         // zombie drops [{ node, type }], never respawn
    state.stats = { kills: {}, zombiesKilled: 0, roundsSurvived: 0, deaths: {} };
    for (var ki = 0; ki < 4; ki++) state.stats.kills[ki] = 0;
  }
  if (boss) {
    state.boss = { route: [], id: null, pos: 0, maxHp: 0, enter: null, stall: false, outcome: null };
    bossPickRoute(state, seedDraw(state, 'zombieSeed'));   // offline draw; the server redraws it
    state.stats.bossDmg = {};
    for (var bi = 0; bi < 4; bi++) { state.stats.bossDmg[bi] = 0; players[bi].mines = BOSS_START_MINES; }
  }
  return state;
}

// Respawned items are drawn from these (no weapon: only the 4 initial ones exist).
var RESPAWN_TYPES = ['heal', 'burst', 'speed', 'shield', 'mine'];
// At most this many of a type on the board at once (ready or counting down); others unlimited.
var ITEM_CAPS = { heal: 4, shield: 4, mine: 4 };

// nextItemType(state, slotId) -> type for slotId's respawn; one mulberry32 step on state.itemSeed
// (deterministic per game). Types at their cap (counting every other slot) are left out.
function nextItemType(state, slotId) {
  var have = {};
  for (var id in state.items) if (id !== slotId) have[state.items[id].type] = (have[state.items[id].type] || 0) + 1;
  var pool = RESPAWN_TYPES.filter(function(t) { return !(t in ITEM_CAPS) || (have[t] || 0) < ITEM_CAPS[t]; });
  return pool[Math.floor(seedDraw(state, 'itemSeed') * pool.length)];
}

// seedDraw(state, key) -> float in [0,1); one mulberry32 step on the seed stored in state[key]
// (keeps all in-game randomness after newGame on the JSON-plain state, so endTurn needs no rng).
function seedDraw(state, key) {
  var seed = (state[key] || 0) >>> 0;
  var x = makeRng(seed)();
  state[key] = (seed + 0x6D2B79F5) >>> 0;
  return x;
}

// --- epic items (silver / gold) ---
// One epic item every EPIC_EVERY rounds (lands in round 15, 30, …), announced EPIC_WARN rounds earlier.
// state.epics: [{ node, cat, tier, landRound, landSeat, landed }] — pending (warned) and on-board ones.
// player.epic: { cat, tier, until, ticks, left } | null — active while state.round < until.
// state.fx: JSON-plain event records for the UIs (drain with drainFx).
var EPIC_EVERY = 8;
var EPIC_WARN = 4;
var EPIC_ROUNDS = 8;
var EPIC_BOARD_ROUNDS = 10;   // an unpicked epic vanishes from the board in round landRound + 10
// 'sword' is gold only (kept last: a silver roll draws among the first 8)
var EPIC_CATS = ['heal', 'weapon', 'burst', 'speed', 'shield', 'camo', 'jump', 'mine', 'sword'];
var EPIC_JUMP_R = { silver: 200, gold: 320 };   // jump radius in map x/y units (rows are 200 apart)
var EPIC_GOLD_P = 0.3;
var EPIC_SHIELD_HITS = 3;
var FX_CAP = 300;   // undrained fx records kept at most; sized for a full zombie phase (16 zombies × ~7 fx + spawns)

function pushFx(state, rec) {
  if (!state.fx) state.fx = [];
  state.fx.push(rec);
  if (state.fx.length > FX_CAP) state.fx.splice(0, state.fx.length - FX_CAP);
}

// drainFx(state) -> array of fx records since the last drain; empties state.fx.
function drainFx(state) {
  var out = state.fx || [];
  state.fx = [];
  return out;
}

// epicOf(state, pid) -> the player's active epic or null (an expired one never applies).
function epicOf(state, pid) {
  var p = state.players[pid];
  var e = p && p.epic;
  return e && state.round < e.until ? e : null;
}

// epicAt(state, nodeId) -> the epic lying on nodeId (landed, not picked up, not vanished) or null.
function epicAt(state, nodeId) {
  var list = state.epics || [];
  for (var i = 0; i < list.length; i++) {
    var e = list[i];
    if (e.landed && e.node === nodeId && state.round < e.landRound + EPIC_BOARD_ROUNDS) return e;
  }
  return null;
}

// vanishEpics(state) — unpicked epics leave the board in round landRound + EPIC_BOARD_ROUNDS (fx 'epicVanish').
function vanishEpics(state) {
  var list = state.epics || [];
  for (var i = 0; i < list.length; i++) {
    var e = list[i];
    if (e.landed && state.round >= e.landRound + EPIC_BOARD_ROUNDS) {
      list.splice(i--, 1);
      pushFx(state, { type: 'epicVanish', node: e.node, cat: e.cat, tier: e.tier });
    }
  }
}

// epicBonus(ep, cat) -> 1 (silver) / 2 (gold) if ep is of category cat, else 0.
// weapon: range, camo: defence, speed: free moves per own turn.
function epicBonus(ep, cat) {
  return ep && ep.cat === cat ? (ep.tier === 'gold' ? 2 : 1) : 0;
}

// giveEpic(state, pid, ep) — pid now holds ep for EPIC_ROUNDS rounds (replaces any old one).
function giveEpic(state, pid, ep) {
  state.players[pid].epic = {
    cat: ep.cat, tier: ep.tier, until: state.round + EPIC_ROUNDS, ticks: 0,
    left: ep.cat === 'shield' && ep.tier === 'silver' ? EPIC_SHIELD_HITS :
          ep.cat === 'mine' ? EPIC_MINE_USES[ep.tier] : null
  };
}

function removeEpicEntry(state, ep) {
  var i = state.epics.indexOf(ep);
  if (i >= 0) state.epics.splice(i, 1);
}

// expireEpics(state) — drop every held epic whose time is up (fx only for living holders).
function expireEpics(state) {
  for (var i = 0; i < state.players.length; i++) {
    var p = state.players[i];
    if (p.epic && state.round >= p.epic.until) {
      var e = p.epic;
      p.epic = null;
      if (p.alive) {
        pushFx(state, { type: 'epicExpire', pid: p.id, cat: e.cat, tier: e.tier });
        swordCheck(state, i);
      }
    }
  }
}

// scheduleEpic(state) — warn now, land EPIC_WARN rounds later on a node that is no item slot
// and holds no other epic. Draws node, tier, category and landing seat from state.epicSeed.
function scheduleEpic(state) {
  if (!state.epics) state.epics = [];
  var taken = {};
  var slots = state.map.itemIds || [];
  for (var i = 0; i < slots.length; i++) taken[slots[i]] = true;
  for (var j = 0; j < state.epics.length; j++) taken[state.epics[j].node] = true;
  var cand = [];
  for (var id in state.map.nodes) if (!taken[id]) cand.push(id);
  if (!cand.length) return;
  var node = cand[Math.floor(seedDraw(state, 'epicSeed') * cand.length)];
  var tier = seedDraw(state, 'epicSeed') < EPIC_GOLD_P ? 'gold' : 'silver';
  var nCats = tier === 'gold' ? EPIC_CATS.length : EPIC_CATS.length - 1;   // no silver sword
  var cat = EPIC_CATS[Math.floor(seedDraw(state, 'epicSeed') * nCats)];
  var landSeat = Math.floor(seedDraw(state, 'epicSeed') * state.players.length);
  var ep = { node: node, cat: cat, tier: tier, landRound: state.round + EPIC_WARN, landSeat: landSeat, landed: false };
  state.epics.push(ep);
  pushFx(state, { type: 'epicWarn', node: node, cat: cat, tier: tier, landRound: ep.landRound });
}

// landEpics(state) — at the start of the current turn: every pending epic whose moment has come
// (round landRound and seat >= landSeat, or any later round) lands; a figure on the node takes it.
function landEpics(state) {
  var list = state.epics || [];
  for (var i = 0; i < list.length; i++) {
    var ep = list[i];
    if (ep.landed) continue;
    if (state.round < ep.landRound || (state.round === ep.landRound && state.turn < ep.landSeat)) continue;
    var holder = null;
    for (var k = 0; k < state.players.length; k++) {
      // infection: only a human takes it (an infected sharing the node, or alone there, never does)
      if (state.players[k].alive && state.players[k].node === ep.node && !isInfected(state, k)) holder = k;
    }
    if (holder !== null) { giveEpic(state, holder, ep); list.splice(i--, 1); }
    else ep.landed = true;
    pushFx(state, { type: 'epicLand', node: ep.node, cat: ep.cat, tier: ep.tier, pid: holder });
    if (holder !== null) swordCheck(state, holder);   // a new epic replaced a sword on a shared node
  }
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
// heal: hp < MAX_HP; weapon: !weapon; burst: burst < 9; speed: always true; shield: !shield;
// mine: charges < MINE_CHARGES.
function canTake(state, pid, type) {
  var p = state.players[pid];
  if (type === 'heal')   return p.hp < MAX_HP;
  if (type === 'weapon') return !p.weapon;
  if (type === 'burst')  return p.burst < 9;
  if (type === 'speed')  return true;
  if (type === 'shield') return !p.shield;
  if (type === 'mine')   return (p.mines || 0) < MINE_CHARGES;
  return false;
}

// rollActions(state, rng) -> number
// At start of player p's turn: decrement speed stacks, drop zeros, set freeMoves = speed.length,
// roll 2d4 (sum in state.lastRoll, pair in state.lastDice), apply shield penalty (actions = max(1, roll-1) if shield),
// set state.actions, return it.
// Epics: expired ones are dropped first; speed epic adds 1/2 free moves; heal epic ticks
// (+1 HP, fx 'epicHeal'); state.shots resets (silver burst doubles the turn's first shot).
function rollActions(state, rng) {
  if (state.zphase) return state.actions;   // I1: no roll while zombie phase is pending
  var p = state.players[state.turn];
  // Decrement speed stacks, drop those that reach 0
  var newSpeed = [];
  for (var i = 0; i < p.speed.length; i++) {
    p.speed[i]--;
    if (p.speed[i] > 0) newSpeed.push(p.speed[i]);
  }
  p.speed = newSpeed;
  expireEpics(state);
  state.shots = 0;
  state.jumped = false;
  state.struck = false;
  if (state.mode === 'infection') {
    state.bites = 0;
    if (isInfected(state, state.turn)) {
      // steps only: lone infected 2d4, a pack (2+ members, down ones included) 1d4+1; no speed / epic / shield effects
      var lone = infectedCount(state) <= 1;
      var nd = lone ? INFECT_LONE_DICE : INFECT_PACK_DICE, dice = [], sum = lone ? 0 : INFECT_PACK_PLUS;
      for (var di = 0; di < nd; di++) { var dv = Math.floor(rng() * 4) + 1; dice.push(dv); sum += dv; }
      state.freeMoves = 0;
      state.lastRoll = sum;
      state.lastDice = dice;
      state.actions = sum;
      return state.actions;
    }
  }
  var ep = epicOf(state, state.turn);
  state.freeMoves = p.speed.length + epicBonus(ep, 'speed');
  if (ep) {
    ep.ticks++;
    // heal epic: gold every own turn, silver every 2nd one
    if (ep.cat === 'heal' && (ep.tier === 'gold' || ep.ticks % 2 === 0) && p.alive && p.hp < MAX_HP) {
      p.hp++;
      pushFx(state, { type: 'epicHeal', pid: p.id });
    }
  }
  // 2d4 (2..8): two draws, sum = actions; the pair is kept for display
  var d1 = Math.floor(rng() * 4) + 1, d2 = Math.floor(rng() * 4) + 1;
  var roll = d1 + d2;
  state.lastRoll = roll;
  state.lastDice = [d1, d2];
  state.actions = p.shield ? Math.max(1, roll - 1) : roll;
  if (state.mode === 'relay' && state.relay.carrier === state.turn) state.actions = Math.max(1, state.actions - RELAY_CARRIER_SLOW);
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
// A sword holder that may strike also reaches the enemy nodes in strikeTargets (the move strikes there).
// Infection: an infected reaches the nodes that are free or hold exactly one figure, a human (no strikes).
function reachable(state, pid) {
  var player = state.players[pid];
  var dist = distances(state.map, player.node);
  var result = {};
  var budget = state.actions + (state.freeMoves || 0);
  var ids = Object.keys(dist);
  var inf = isInfected(state, pid);
  for (var i = 0; i < ids.length; i++) {
    var id = ids[i];
    var cost = dist[id];
    if (inf) {
      if (cost > 0 && cost <= budget && infectCanEnd(state, pid, id)) result[id] = cost;
      continue;
    }
    if (cost > 0 && cost <= budget && !occupied(state, id)) {
      result[id] = cost;
    }
  }
  var st = strikeTargets(state, pid);
  for (var sid in st) result[sid] = st[sid];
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
// Base range 3 + 1 if on T base (Távcső) + 1 if holding weapon + 1/2 for a silver/gold weapon epic.
function range(state, pid) {
  var base = baseAt(state, pid);
  var player = state.players[pid];
  return 3 + (base === 'T' ? 1 : 0) + (player.weapon ? 1 : 0) + epicBonus(epicOf(state, pid), 'weapon');
}

// hitChanceFrom(state, sid, fromNode, tid) -> number (0..1)
// Computes hit chance as if shooter stood on fromNode.
// Range and atk bonus are computed from fromNode; def bonus from target's actual node.
// Returns 0 if either player is dead or target is out of range from fromNode.
// 6 always hits; otherwise r + atk > dist + def.
// tid may be a zombie id ('z' + id, co-op) or an infected seat: no defence bonus at all; an infected shooter gives 0. A teammate (sameTeam, so also sid itself) gives 0.
function hitChanceFrom(state, sid, fromNode, tid) {
  if (!isZombieId(tid) && sameTeam(state, sid, tid)) return 0;   // friendly fire off
  if (isInfected(state, sid)) return 0;   // infected never shoot
  var shooter = state.players[sid];
  var tnode = targetNode(state, tid);
  if (!shooter.alive || tnode === null) return 0;
  var fromNodeObj = state.map.nodes[fromNode];
  var isT  = fromNodeObj && fromNodeObj.kind === 'base' && fromNodeObj.base === 'T';
  var rangeV = 3 + (isT ? 1 : 0) + (shooter.weapon ? 1 : 0) + epicBonus(epicOf(state, sid), 'weapon');
  var dist = distances(state.map, fromNode)[tnode];
  if (dist === undefined || dist > rangeV) return 0;
  var atk = (fromNodeObj && fromNodeObj.kind === 'base' && fromNodeObj.base === 'C') ? 1 : 0;
  var def = isZombieId(tid) || isInfected(state, tid) ? 0 : (baseAt(state, tid) === 'A' ? 1 : 0) + epicBonus(epicOf(state, tid), 'camo');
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

// targetNode(state, tid) -> node of a live target or null. tid: a player seat (any mode; friendly fire
// is filtered by the callers through sameTeam) or a zombie id 'z' + id (co-op).
function targetNode(state, tid) {
  if (isZombieId(tid)) { var z = zombieOf(state, tid); return z ? z.node : null; }
  if (!Number.isInteger(tid)) return null;
  var t = state.players[tid];
  return t && t.alive ? t.node : null;
}

// canShoot(state, sid, tid) -> boolean
// True iff: game not over, shooter's turn, actions >= 2, both alive,
//           target not on sid's team (so not sid itself), target within range. tid may be a zombie id ('z7').
function canShoot(state, sid, tid) {
  if (state.over !== null || state.zphase) return false;   // I1
  if (state.turn !== sid) return false;
  if (state.actions < 2) return false;
  if (sid === tid) return false;
  if (!isZombieId(tid) && sameTeam(state, sid, tid)) return false;   // friendly fire off
  if (isInfected(state, sid)) return false;   // infected never shoot
  var shooter = state.players[sid];
  if (!shooter.alive) return false;
  var tnode = targetNode(state, tid);
  if (tnode === null) return false;
  var dist = distances(state.map, shooter.node)[tnode];
  return dist !== undefined && dist <= range(state, sid);
}

// hitPlayer(state, tid, dmg) -> { damage, shielded, epicShield } — a hit (shot or mine) on tid:
// a shield epic absorbs first (silver: EPIC_SHIELD_HITS times, fx 'epicAbsorb'), then the normal
// shield (consumed); otherwise tid loses dmg HP and may die (a dead holder's epic: fx 'epicExpire' died;
// relay: a dead carrier drops the token, relayDrop 'ko').
function hitPlayer(state, tid, dmg) {
  var target = state.players[tid];
  var te = epicOf(state, tid);
  if (te && te.cat === 'shield') {
    pushFx(state, { type: 'epicAbsorb', pid: tid });
    if (te.tier === 'silver' && --te.left <= 0) {
      target.epic = null;
      pushFx(state, { type: 'epicExpire', pid: tid, cat: te.cat, tier: te.tier });
    }
    return { damage: 0, shielded: true, epicShield: true };
  }
  if (target.shield) {
    target.shield = false;
    return { damage: 0, shielded: true, epicShield: false };
  }
  target.hp -= dmg;
  if (target.hp <= 0) {
    target.alive = false;
    if (target.epic) {
      pushFx(state, { type: 'epicExpire', pid: tid, cat: target.epic.cat, tier: target.epic.tier, died: true });
      target.epic = null;
    }
    if (state.mode === 'relay' && state.relay.carrier === tid) relayDrop(state, tid, 'ko');
  }
  return { damage: dmg, shielded: false, epicShield: false };
}

// checkOver(state) — sets state.over (and state.winner in multiplayer) if the game has ended.
// Co-op: over ('end', winner null) once every player is dead. Boss variant: bossCheckOver (outcome
// killed / arrived / wiped; plays on while any player lives).
// Teams: over once at most one team has a living player: state.winTeam = that team (null: none, a draw),
// winner null; 'end' in multiplayer (bots finish the match, no human rule), single-player 'win' / 'lose'
// by P0's team (P0 dead with its teammate alive plays on).
// Infection: over ('end', winner null) once no TEAM_H player is left: winTeam TEAM_I, stats.roundsSurvived
// = the rounds fully played; the humans' survival win is set in advanceTurn. No real-human rule.
// Relay: never over by deaths (knocked-out players respawn).
function checkOver(state) {
  if (state.mode === 'relay') return;   // relay never ends by deaths (respawn): relayCheckWin / relayFinish
  if (state.mode === 'infection') {
    for (var hi0 = 0; hi0 < state.players.length; hi0++) if (teamOf(state, hi0) === TEAM_H) return;
    state.over = 'end';
    state.winner = null;
    state.winTeam = TEAM_I;
    state.stats.roundsSurvived = state.round - 1;
    return;
  }
  if (state.mode === 'teams') {
    var at = aliveTeams(state);
    if (at.length <= 1) {
      state.winTeam = at.length ? at[0] : null;
      state.winner = null;
      state.over = state.multi ? 'end' : (state.winTeam === teamOf(state, 0) ? 'win' : 'lose');
    }
    return;
  }
  if (state.mode === 'coop' && isBoss(state)) { bossCheckOver(state); return; }
  if (state.mode === 'coop') {
    // over when no living human remains; a game without humans (sims) ends when every player is dead
    var anyHuman = false;
    for (var hi = 0; hi < state.players.length; hi++) if (state.players[hi].human) anyHuman = true;
    for (var ci = 0; ci < state.players.length; ci++) {
      // a human who left for good (server: explicit leave, players[i].left) no longer keeps the game alive
      if (state.players[ci].alive && ((state.players[ci].human && !state.players[ci].left) || !anyHuman)) return;
    }
    state.over = 'end';
    state.winner = null;
    state.zphase = null;
    return;
  }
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
}

// --- mines (akna) ---
// state.mines: [{ owner, node, until, hidden }] — placed mines, gone in round `until` (placed + MINE_ROUNDS).
// player.mines: normal mine charges (a 'mine' item sets them to MINE_CHARGES). Normal mines are public;
// hidden ones come from the 'mine' epic and only their owner sees them (the server filters per recipient).
// A mine goes off on the next OTHER player whose move enters its node or who jumps onto it:
// MINE_DMG damage (shields absorb it like a hit) and that move stops on the node. Owners are immune.
var MINE_CHARGES = 3;
var MINE_LIMIT = 3;       // normal mines of one player on the board at once (hidden ones not counted)
var MINE_ROUNDS = 5;
var MINE_DMG = 1;
var EPIC_MINE_USES = { silver: 2, gold: 4 };

// mineAt(state, nodeId) -> the live mine on nodeId or null (at most one per node).
function mineAt(state, nodeId) {
  var list = state.mines || [];
  for (var i = 0; i < list.length; i++) if (list[i].node === nodeId && state.round < list[i].until) return list[i];
  return null;
}

// mineTrap(state, pid, nodeId) -> the mine that goes off when pid enters nodeId, or null: not pid's own
// nor a teammate's (sameTeam; co-op: every player is a teammate, mines never hurt players),
// and not under another standing figure (that one stays armed; the mover passes over it).
function mineTrap(state, pid, nodeId) {
  var m = mineAt(state, nodeId);
  if (!m || sameTeam(state, m.owner, pid)) return null;
  for (var k = 0; k < state.players.length; k++) {
    if (k !== pid && state.players[k].alive && state.players[k].node === nodeId) return null;
  }
  return m;
}

// canPlaceMine(state, pid) -> boolean — pid's turn, alive, game on, actions >= 1, no mine on its node,
// and either uses left on a 'mine' epic or a normal charge with fewer than MINE_LIMIT normal mines down.
function canPlaceMine(state, pid) {
  var p = state.players[pid];
  if (state.over !== null || state.zphase || state.turn !== pid || !p || !p.alive || state.actions < 1) return false;   // I1
  if (isInfected(state, pid)) return false;
  if (mineAt(state, p.node)) return false;
  var ep = epicOf(state, pid);
  if (ep && ep.cat === 'mine' && ep.left > 0) return true;
  if (!((p.mines || 0) > 0)) return false;
  var down = 0, list = state.mines || [];
  for (var i = 0; i < list.length; i++) if (list[i].owner === pid && !list[i].hidden && state.round < list[i].until) down++;
  return down < MINE_LIMIT;
}

// placeMine(state, pid) -> boolean — drops a mine on pid's node for 1 action (false, no change, unless
// canPlaceMine). A held 'mine' epic is used first (hidden mine; the epic ends when its uses run out,
// fx 'epicExpire'), else a normal charge. fx 'mineSet' { pid, node, hidden }.
function placeMine(state, pid) {
  if (!canPlaceMine(state, pid)) return false;
  var p = state.players[pid];
  var ep = epicOf(state, pid);
  var hidden = !!(ep && ep.cat === 'mine' && ep.left > 0);
  if (hidden) ep.left--;
  else p.mines--;
  state.actions -= 1;
  if (!state.mines) state.mines = [];
  state.mines.push({ owner: pid, node: p.node, until: state.round + MINE_ROUNDS, hidden: hidden });
  pushFx(state, { type: 'mineSet', pid: pid, node: p.node, hidden: hidden });
  state.log.push('P' + pid + ' mined ' + p.node + (hidden ? ' HIDDEN' : ''));
  if (hidden && ep.left <= 0) {
    p.epic = null;
    pushFx(state, { type: 'epicExpire', pid: pid, cat: ep.cat, tier: ep.tier });
  }
  return true;
}

// triggerMine(state, pid, nodeId) -> boolean — pid has just entered nodeId: sets off mineTrap's mine
// (removed; fx 'mineHit' { pid, owner, node, damage, shielded, hidden }). A mover killed by it has no
// actions left; the end condition is checked.
function triggerMine(state, pid, nodeId) {
  var m = mineTrap(state, pid, nodeId);
  if (!m) return false;
  state.mines.splice(state.mines.indexOf(m), 1);
  var hr = hitPlayer(state, pid, MINE_DMG);
  pushFx(state, { type: 'mineHit', pid: pid, owner: m.owner, node: nodeId, damage: hr.damage, shielded: hr.shielded, hidden: m.hidden });
  state.log.push('P' + pid + ' hit P' + m.owner + "'s mine at " + nodeId + ' dmg=' + hr.damage + (hr.shielded ? ' SHIELD' : ''));
  afterHit(state, pid, m.owner);
  if (!state.players[pid].alive) {
    state.actions = 0;
    state.freeMoves = 0;
    checkOver(state);
  }
  return true;
}

// expireDrops(state) — drops older than DROP_GONE_ROUNDS rounds leave the board (fx 'dropGone' { node, item }).
function expireDrops(state) {
  var list = state.drops || [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].round !== undefined && state.round >= list[i].round + DROP_GONE_ROUNDS) {
      var d = list.splice(i--, 1)[0];
      pushFx(state, { type: 'dropGone', node: d.node, item: d.type });
    }
  }
}

// expireMines(state) — mines whose round has come leave the board (fx 'mineGone' { owner, node, hidden }).
function expireMines(state) {
  var list = state.mines || [];
  for (var i = 0; i < list.length; i++) {
    if (state.round >= list[i].until) {
      var m = list.splice(i--, 1)[0];
      pushFx(state, { type: 'mineGone', owner: m.owner, node: m.node, hidden: m.hidden });
    }
  }
}

// --- sword (gold epic) ---
// The holder may END a move on a node where exactly one other live figure stands: the final step is the
// strike (paid like any step). The path may not pass THROUGH another figure (strikePath). Strike: no roll,
// distance / camo ignored, SWORD_DMG damage; the epic shield, then the normal shield absorb it (as for shots).
// The holder stays there (two figures share the node) while it holds the sword, and may strike the same
// figure again for 1 action without moving (swordStrike). At most 1 strike per own turn (state.struck).
// A node never holds more than 2 figures. When the sword ends while its holder shares a node, the holder
// is set down on the nearest free node (swordCheck, fx 'swordStep'). fx 'swordHit' { pid, target, damage, shielded }.
var SWORD_DMG = 2;

// hasSword(state, pid) -> boolean — pid holds an active sword epic.
function hasSword(state, pid) {
  var ep = epicOf(state, pid);
  return !!(ep && ep.cat === 'sword');
}

// figuresAt(state, nodeId, except) -> [pid] — live figures on nodeId other than `except`.
function figuresAt(state, nodeId, except) {
  var out = [];
  for (var i = 0; i < state.players.length; i++) {
    var p = state.players[i];
    if (i !== except && p.alive && p.node === nodeId) out.push(i);
  }
  return out;
}

// canStrikeNow(state, pid) — game on, pid's turn, alive, holds the sword, no strike yet this turn.
function canStrikeNow(state, pid) {
  var p = state.players[pid];
  return state.over === null && !state.zphase && state.turn === pid && !!p && p.alive && !state.struck && hasSword(state, pid) &&   // I1
    !isInfected(state, pid);
}

// strikeBfs(state, pid) -> { dist, prev } — BFS from pid's node that does not go THROUGH nodes with other
// live figures (it reaches them, but does not expand them); same neighbour order as shortestPath.
function strikeBfs(state, pid) {
  var from = state.players[pid].node;
  var dist = {}, prev = {};
  dist[from] = 0; prev[from] = null;
  var queue = [from];
  for (var qi = 0; qi < queue.length; qi++) {
    var cur = queue[qi];
    if (cur !== from && figuresAt(state, cur, pid).length) continue;
    var nb = state.map.adj[cur];
    for (var k = 0; k < nb.length; k++) {
      if (dist[nb[k]] === undefined) { dist[nb[k]] = dist[cur] + 1; prev[nb[k]] = cur; queue.push(nb[k]); }
    }
  }
  return { dist: dist, prev: prev };
}

// strikeTargets(state, pid) -> {[nodeId]: cost} — nodes a strike move can end on: exactly one other live
// figure there (not a teammate), not pid's own node, path cost (strikeBfs) <= actions + freeMoves. {} unless canStrikeNow.
// Co-op: the nodes of zombies (no player there), cost = shortest path (zombies never block a path).
function strikeTargets(state, pid) {
  var out = {};
  if (!canStrikeNow(state, pid)) return out;
  var budget = state.actions + (state.freeMoves || 0);
  var me = state.players[pid].node;
  var dist = null;
  if (state.mode === 'coop') {
    var zs = state.zombies || [];
    for (var zi = 0; zi < zs.length; zi++) {
      var zn = zs[zi].node;
      if (zn === me || out[zn] !== undefined || occupied(state, zn)) continue;
      if (!dist) dist = distances(state.map, me);
      var zc = dist[zn];
      if (zc !== undefined && zc > 0 && zc <= budget) out[zn] = zc;
    }
    return out;
  }
  for (var i = 0; i < state.players.length; i++) {
    var q = state.players[i];
    if (sameTeam(state, pid, i) || !q.alive || q.node === me || out[q.node] !== undefined) continue;   // no teammate (nor pid)
    if (figuresAt(state, q.node, pid).length !== 1) continue;
    if (!dist) dist = strikeBfs(state, pid).dist;
    var c = dist[q.node];
    if (c !== undefined && c > 0 && c <= budget) out[q.node] = c;
  }
  return out;
}

// movePath(state, pid, toId) -> [nodeId] | null — the path move() takes to toId before any cut (walkedPath):
// the strike path for a strike target, else shortestPath.
function movePath(state, pid, toId) {
  var from = state.players[pid].node;
  if (state.mode === 'coop' || strikeTargets(state, pid)[toId] === undefined) return shortestPath(state.map, from, toId);
  var prev = strikeBfs(state, pid).prev, path = [];
  for (var x = toId; x !== null; x = prev[x]) path.unshift(x);
  return path;
}

// walkedPath(state, pid, toId) -> [nodeId] | null — the nodes move() actually walks to toId: movePath cut at
// the first node whose mine goes off for pid (mineTrap) and, for a strike move, at the first node on the way
// with an epic lying there (taking it replaces the sword: no strike, the move ends on that node).
// Relay: every return then goes through relayWalkCut (a winning delivery ends the move on the carrier's home).
function walkedPath(state, pid, toId) {
  var path = movePath(state, pid, toId);
  if (!path) return path;
  var strike = strikeVictim(state, pid, toId) !== null;
  for (var t = 1; t < path.length; t++) {
    if (mineTrap(state, pid, path[t]) || (strike && t < path.length - 1 && epicAt(state, path[t]))) return relayWalkCut(state, pid, path.slice(0, t + 1));
  }
  return relayWalkCut(state, pid, path);
}

// strikeVictim(state, pid, toId) -> the target a move of pid ending on toId strikes, or null (no strike):
// versus: the other figure there (move() only ends on one through strikeTargets); infection: the same, only
// for a strikeTargets node (an infected may end on a human without a strike); co-op: the oldest zombie
// there when toId is in strikeTargets (a move onto a zombie's node without a strike left is a plain move).
function strikeVictim(state, pid, toId) {
  if (state.mode === 'coop') {
    if (strikeTargets(state, pid)[toId] === undefined) return null;
    var zs = zombiesAt(state, toId);
    return zs.length ? 'z' + zs[0].id : null;
  }
  // infection: an infected ending on a human's node is no strike (only strikeTargets are)
  if (state.mode === 'infection' && strikeTargets(state, pid)[toId] === undefined) return null;
  var f = figuresAt(state, toId, pid);
  return f.length ? f[0] : null;
}

// strikeHit(state, pid, tid) — the strike itself: SWORD_DMG through hitPlayer (shields absorb), uses the
// turn's strike, fx 'swordHit', log, end condition. A zombie tid: SWORD_DMG to it (fx swordHit, then
// zombieDie if it dies).
function strikeHit(state, pid, tid) {
  state.struck = true;
  if (isZombieId(tid)) {
    pushFx(state, { type: 'swordHit', pid: pid, target: tid, damage: SWORD_DMG, shielded: false });
    state.log.push('P' + pid + ' struck ' + tid + ' dmg=' + SWORD_DMG);
    hitZombie(state, zombieOf(state, tid), SWORD_DMG, pid);
    return { damage: SWORD_DMG, shielded: false, epicShield: false };
  }
  var hr = hitPlayer(state, tid, SWORD_DMG);
  pushFx(state, { type: 'swordHit', pid: pid, target: tid, damage: hr.damage, shielded: hr.shielded });
  state.log.push('P' + pid + ' struck P' + tid + ' dmg=' + hr.damage + (hr.shielded ? (hr.epicShield ? ' EPIC-SHIELD' : ' SHIELD') : ''));
  afterHit(state, tid, pid);
  checkOver(state);
  return { damage: hr.damage, shielded: hr.shielded, epicShield: hr.epicShield };
}

// canSwordStrike(state, pid, tid) -> boolean — in-place strike: canStrikeNow, actions >= 1 (free moves do
// not pay), tid is another live figure on pid's node and not a teammate.
function canSwordStrike(state, pid, tid) {
  if (!canStrikeNow(state, pid) || state.actions < 1) return false;
  if (isZombieId(tid)) { var z = zombieOf(state, tid); return !!z && z.node === state.players[pid].node; }
  if (sameTeam(state, pid, tid)) return false;   // friendly fire off (co-op: every player)
  var t = state.players[tid];
  return tid !== pid && !!t && t.alive && t.node === state.players[pid].node;
}

// swordStrike(state, pid, tid) -> null | { damage, shielded, epicShield } — strike the figure sharing
// pid's node for 1 action (null, no change, unless canSwordStrike).
// Relay: a strike knocking out the carrier drops the token on this node and the striker collects it.
function swordStrike(state, pid, tid) {
  if (!canSwordStrike(state, pid, tid)) return null;
  state.actions -= 1;
  var wasCarrier = state.mode === 'relay' && state.relay.carrier === tid;
  var hr = strikeHit(state, pid, tid);
  var node = state.players[pid].node;
  if (wasCarrier && state.relay.at === node) relayVisit(state, pid, node);
  return hr;
}

// swordCheck(state, pid) — a live pid sharing a node while no one there holds a sword (its sword ended:
// expiry, replaced) is set down on the nearest free node: BFS distance, ties by map node order. This is
// no move: no cost, no pickup, no mine goes off. fx 'swordStep' { pid, from, to }.
function swordCheck(state, pid) {
  var p = state.players[pid];
  if (!p || !p.alive) return;
  var others = figuresAt(state, p.node, pid);
  if (!others.length || hasSword(state, pid)) return;
  for (var o = 0; o < others.length; o++) if (hasSword(state, others[o])) return;
  // infection: a human and an infected may share a node (the infected walked onto it)
  if (isInfected(state, pid)) return;
  for (var o2 = 0; o2 < others.length; o2++) if (isInfected(state, others[o2])) return;
  var dist = distances(state.map, p.node), best = null, bestD = Infinity;
  for (var id in state.map.nodes) {
    var d = dist[id];
    if (d !== undefined && d > 0 && d < bestD && !occupied(state, id)) { best = id; bestD = d; }
  }
  if (best === null) return;
  var from = p.node;
  p.node = best;
  pushFx(state, { type: 'swordStep', pid: pid, from: from, to: best });
  state.log.push('P' + pid + ' stepped off ' + from + ' -> ' + best);
}

// shoot(state, sid, tid, rng) -> null | { roll, hit, damage, burst, shielded }
// Returns null (no state change) if !canShoot.
// Spends 2 actions, rolls d6, applies damage if hit, checks end condition.
// If target has shield on a hit: damage=0, shield consumed, burst charge still spent;
// hit stays true, shielded:true; log suffix ' SHIELD'.
// Epics: camo adds to def; a burst epic doubles the shot (gold: every shot, silver: the turn's
// first shot) and then no normal burst charge is spent (epicBurst:true; burst = charge spent);
// a shield epic absorbs before the normal shield (epicShield:true, fx 'epicAbsorb'); silver's
// 3rd absorb ends it (fx 'epicExpire'). Damage is never more than double.
// A zombie tid ('z7', co-op): def 0, no shields; a kill (fx 'zombieDie') adds killed:true to the result.
function shoot(state, sid, tid, rng) {
  if (!canShoot(state, sid, tid)) return null;
  var shooter = state.players[sid];
  var zt = isZombieId(tid) ? zombieOf(state, tid) : null;
  var roll    = Math.floor(rng() * 6) + 1;
  var atk  = baseAt(state, sid) === 'C' ? 1 : 0;
  var def  = zt || isInfected(state, tid) ? 0 : (baseAt(state, tid) === 'A' ? 1 : 0) + epicBonus(epicOf(state, tid), 'camo');
  var dist = distances(state.map, shooter.node)[targetNode(state, tid)];
  var hit  = (roll === 6 || roll + atk > dist + def);
  var damage = 0;
  var se = epicOf(state, sid);
  var epicBurst = !!(se && se.cat === 'burst' && (se.tier === 'gold' || !(state.shots > 0)));
  var burstActive = !epicBurst && shooter.burst > 0;
  var shielded = false, epicShield = false, killed = false;
  state.actions -= 2;
  state.shots = (state.shots || 0) + 1;
  if (hit && zt) {
    var G0 = baseAt(state, sid) === 'G' ? 1 : 0;
    damage = (1 + G0) * (burstActive || epicBurst ? 2 : 1);
    killed = hitZombie(state, zt, damage, sid).killed;
  } else if (hit) {
    // shields absorb (damage 0, burst charge still spent by the shooter)
    var G = baseAt(state, sid) === 'G' ? 1 : 0;
    var hr = hitPlayer(state, tid, (1 + G) * (burstActive || epicBurst ? 2 : 1));
    damage = hr.damage;
    shielded = hr.shielded;
    epicShield = hr.epicShield;
    afterHit(state, tid, sid);
  }
  if (burstActive) shooter.burst--;
  state.log.push('P' + sid + ' shot ' + (zt ? tid : 'P' + tid) + ' roll=' + roll + (hit ? ' HIT dmg=' + damage : ' MISS') + (burstActive ? ' BURST' : '') +
    (epicBurst ? ' EPIC-BURST' : '') + (shielded ? (epicShield ? ' EPIC-SHIELD' : ' SHIELD') : ''));
  checkOver(state);
  var res = { roll: roll, hit: hit, damage: damage, burst: burstActive, shielded: shielded,
              epicBurst: epicBurst, epicShield: epicShield };
  if (zt) res.killed = killed;
  return res;
}

// endTurn(state) — no-op if over; else advance to next alive player, reset actions/freeMoves.
// Increments state.round when the next player's id <= current (wrap around).
// Epics (no rng: drawn from state.epicSeed): expired ones drop; entering round 9, 24, … schedules
// the next epic (fx 'epicWarn'); a pending epic whose moment has come lands (fx 'epicLand').
// Co-op: when the last living player of the round ends, the zombie phase starts first (startZombiePhase);
// by default it runs to the end right here (every zombie acts, then the next round starts: spawns, epics).
// opts.zombieSteps = true leaves it pending (state.zphase) for the caller to drive with zombieStep(state)
// one zombie at a time (server / UI pacing); endTurn while a phase is pending runs the rest of it.
function endTurn(state, opts) {
  if (state.over !== null) return;
  var stepwise = !!(opts && opts.zombieSteps);
  if (state.zphase) return;   // I1: no-op while zombie phase is pending; caller drives with zombieStep()
  if (state.mode === 'relay') relayHoldTick(state);
  if (state.mode === 'coop' && wrapsRound(state)) {
    startZombiePhase(state);
    if (!stepwise) zombiePhase(state);
    return;
  }
  advanceTurn(state);
}

// wrapsRound(state) -> boolean — the next living player's seat is <= the current one (the round ends).
function wrapsRound(state) {
  var n = state.players.length;
  for (var i = 1; i <= n; i++) {
    var next = (state.turn + i) % n;
    if (seatActs(state, next)) return next <= state.turn;
  }
  return false;
}

// advanceTurn(state) — the turn passes to the next living player (the pre-co-op endTurn); a new round
// in co-op also spawns zombies (spawnZombies) and updates stats.roundsSurvived.
// Infection: a down infected seat also gets its turn (seatActs) and respawns at its start (respawnInfected,
// before the epics land); the wrap into round INFECT_ROUNDS + 1 ends the game first (humans win).
function advanceTurn(state) {
  if (state.mode === 'relay') { relayAdvance(state); return; }
  var n = state.players.length;
  for (var i = 1; i <= n; i++) {
    var next = (state.turn + i) % n;
    if (seatActs(state, next)) {
      var advanced = next <= state.turn;
      if (advanced) state.round++;
      if (advanced && state.mode === 'infection' && state.round > INFECT_ROUNDS) {
        state.round = INFECT_ROUNDS;
        state.actions = 0;
        state.freeMoves = 0;
        state.over = 'end';
        state.winner = null;
        state.winTeam = TEAM_H;
        state.stats.roundsSurvived = INFECT_ROUNDS;
        return;
      }
      state.turn = next;
      state.actions = 0;
      state.freeMoves = 0;
      state.shots = 0;
      state.jumped = false;
      state.struck = false;
      expireEpics(state);
      vanishEpics(state);
      expireMines(state);
      if (advanced && state.mode === 'coop') expireDrops(state);
      if (advanced && state.mode === 'coop') {
        state.stats.roundsSurvived = state.round - 1;
        spawnZombies(state);
      }
      if (advanced && (state.round + EPIC_WARN) % EPIC_EVERY === 0) scheduleEpic(state);
      if (state.mode === 'infection') {
        state.bites = 0;
        if (!state.players[next].alive) respawnInfected(state, next);
      }
      landEpics(state);
      return;
    }
  }
}

// pickupAt(state, pid, nodeId) — pid visits nodeId: takes a ready item it can use (heal only if
// hp < MAX_HP, weapon only if none, …; the rest stay) and any epic lying there (always taken,
// replaces the held one; a speed epic's free moves apply at once).
// Co-op: then every zombie drop lying there that pid can use (fx 'dropPick' { pid, node, item }).
// Infection: an infected takes nothing (items, drops and epics stay).
function pickupAt(state, pid, nodeId) {
  if (isInfected(state, pid)) return;
  var itype = itemAt(state, nodeId);
  if (itype !== null && canTake(state, pid, itype)) {
    applyItem(state, pid, itype);
    state.items[nodeId].readyAt = state.round + RESPAWN_ROUNDS;
    state.items[nodeId].type = nextItemType(state, nodeId);
  }
  var drops = state.drops;
  if (drops) {
    for (var di = 0; di < drops.length; di++) {
      if (drops[di].node !== nodeId || !canTake(state, pid, drops[di].type)) continue;
      var dt = drops.splice(di--, 1)[0].type;
      applyItem(state, pid, dt);
      pushFx(state, { type: 'dropPick', pid: pid, node: nodeId, item: dt });
    }
  }
  var ep = epicAt(state, nodeId);
  if (ep) {
    giveEpic(state, pid, ep);
    removeEpicEntry(state, ep);
    state.freeMoves = (state.freeMoves || 0) + epicBonus(ep, 'speed');
    pushFx(state, { type: 'epicPick', pid: pid, node: nodeId, cat: ep.cat, tier: ep.tier });
  }
  if (state.mode === 'relay') relayVisit(state, pid, nodeId);
}

// applyItem(state, pid, type) — the effect of taking a normal item (slot or drop).
function applyItem(state, pid, itype) {
  var player = state.players[pid];
  if (itype === 'heal')        player.hp += 1;
  else if (itype === 'weapon') player.weapon = true;
  else if (itype === 'burst')  player.burst = Math.min(9, player.burst + 3);
  else if (itype === 'speed')  {
    player.speed.push(5);
    state.freeMoves = (state.freeMoves || 0) + 1;
  }
  else if (itype === 'shield') player.shield = true;
  else if (itype === 'mine')   player.mines = MINE_CHARGES;
}

// jumpTargets(state, pid) -> [nodeId] — legal jump targets: pid's turn, game not over, holds an
// active jump epic, has not jumped this turn, actions >= 1; every unoccupied node whose map x/y is
// within EPIC_JUMP_R[tier] of the current node (straight line, bonds ignored). [] if none.
function jumpTargets(state, pid) {
  var out = [];
  if (state.over !== null || state.zphase || state.turn !== pid || state.jumped || state.actions < 1) return out;   // I1
  var p = state.players[pid];
  var ep = epicOf(state, pid);
  if (!p.alive || !ep || ep.cat !== 'jump' || isInfected(state, pid)) return out;
  var R = EPIC_JUMP_R[ep.tier] || 0;
  var from = state.map.nodes[p.node];
  for (var id in state.map.nodes) {
    if (id === p.node) continue;
    var n = state.map.nodes[id];
    var dx = n.x - from.x, dy = n.y - from.y;
    if (dx * dx + dy * dy <= R * R && !occupied(state, id)) out.push(id);
  }
  return out;
}

// jump(state, pid, toId) -> boolean — jump epic action: false (no change) unless toId is in
// jumpTargets; costs 1 action (not a free move), at most once per own turn; picks up only what is
// on the landing node.
function jump(state, pid, toId) {
  if (jumpTargets(state, pid).indexOf(toId) < 0) return false;
  var player = state.players[pid];
  var from = player.node;
  state.actions -= 1;
  state.jumped = true;
  if (state.mode === 'relay' && state.relay.carrier === pid) relayDrop(state, pid, 'jump');   // dropped at takeoff
  player.node = toId;
  state.log.push('P' + pid + ' jumped ' + from + ' -> ' + toId);
  triggerMine(state, pid, toId);
  if (player.alive) pickupAt(state, pid, toId);
  return true;
}

// move(state, pid, toId) -> boolean
// Returns false (no change) if:
//   - game is over
//   - not pid's turn
//   - toId not in reachable
// Otherwise follows shortestPath, picks up items and epics on every node after start (pickupAt),
// subtracts cost from actions, logs, returns true.
// Mines: the first node of the path with a mine that goes off for pid (mineTrap) ends the move there;
// only those steps are paid, the mine goes off (triggerMine), then that node's pickup (if still alive).
// Sword: toId in strikeTargets = a strike move (movePath avoids the other figures); on arrival the figure
// there is struck (strikeHit), then (game still on) the node's pickup, then swordCheck. A mine on the way
// stops the move before the target: no strike. An epic on the way replaces the sword: the move ends on that
// node (its pickup), no strike, only the steps walked are paid (walkedPath gives the walked nodes).
// Pickup rules: heal taken only if hp < MAX_HP (hp+1); weapon only if !weapon.
// Items that don't apply stay in place. An epic lying on a visited node is always taken
// (replaces the held one, fx 'epicPick').
function move(state, pid, toId) {
  if (state.over !== null || state.zphase) return false;   // I1
  if (state.turn !== pid) return false;
  var r = reachable(state, pid);
  if (r[toId] === undefined) return false;

  var player = state.players[pid];
  // ending on another figure's node (co-op: a zombie's node) is a sword strike (versus: path around the others)
  var victim = strikeVictim(state, pid, toId);
  // a mine (or, for a strike move, an epic) on the way ends the move there: only the steps walked are paid
  var path = walkedPath(state, pid, toId);
  var end = path[path.length - 1];
  var trapped = path.length > 1 && !!mineTrap(state, pid, end);
  var cost = path.length - 1;

  // Pay cost first (freeMoves before actions); pickup effects do not retroactively cover this move
  var fromFree = Math.min(cost, state.freeMoves || 0);
  state.freeMoves = (state.freeMoves || 0) - fromFree;
  state.actions -= (cost - fromFree);

  // Apply item pickups on every node visited after the start
  var strike = !trapped && end === toId && victim !== null;
  for (var i = 1; i < path.length - (trapped || strike ? 1 : 0); i++) pickupAt(state, pid, path[i]);

  player.node = end;
  state.log.push('P' + pid + ' moved to ' + player.node + ' (cost ' + cost + ')');
  if (trapped) {
    triggerMine(state, pid, player.node);
    if (player.alive) pickupAt(state, pid, player.node);
  } else if (strike) {
    // the strike, then (game still on) the target node's pickup; if that replaced the sword, the holder steps off
    strikeHit(state, pid, victim);
    if (state.over === null) {
      pickupAt(state, pid, player.node);
      swordCheck(state, pid);
    }
  }
  return true;
}

// --- teams (generic, every mode) ---
// MODES: the game modes newGame knows. Every player has a team (newGame): versus team = id (FFA),
// co-op 0 (all one team), teams id % 2, infection TEAM_H / TEAM_I (changes on conversion). Friendly fire (shots, strikes, mines) and the bots' mine
// knowledge go through sameTeam; zombies are on no team.
var MODES = ['versus', 'coop', 'teams', 'infection', 'relay', 'boss'];   // 'boss': co-op + state.boss (see the boss section)

// teamOf(state, pid) -> number — players[pid].team; without the field (hand-built or pre-team saved
// states) 0 in co-op and pid otherwise, so an old co-op state never turns allies hostile.
function teamOf(state, pid) {
  var t = state.players[pid].team;
  if (t !== undefined && t !== null) return t;
  return state.mode === 'coop' ? 0 : pid;
}

// sameTeam(state, a, b) -> boolean — both are integer seats in range and on the same team (a === b: true).
// Zombie ids, -1, null, strings and out-of-range seats: false.
function sameTeam(state, a, b) {
  var n = state.players.length;
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= n || b >= n) return false;
  return a === b || teamOf(state, a) === teamOf(state, b);
}

// teamStarts(order) -> [4 nodes] — teams mode: the shuffled starts reordered by strand without any
// rng draw: seat 0 keeps order[0], seat 2 gets the other start on its strand, seats 1 and 3 the other
// strand's starts in shuffle order.
function teamStarts(order) {
  var side = order[0].charAt(0), a = [], b = [];
  for (var i = 0; i < order.length; i++) (order[i].charAt(0) === side ? a : b).push(order[i]);
  return [a[0], b[0], a[1], b[1]];
}

// aliveTeams(state) -> [team] — the distinct teams with a living player, ascending.
function aliveTeams(state) {
  var out = [];
  for (var i = 0; i < state.players.length; i++) {
    if (!state.players[i].alive) continue;
    var t = teamOf(state, i);
    if (out.indexOf(t) < 0) out.push(t);
  }
  return out.sort(function(x, y) { return x - y; });
}

// --- relay (Primer Relay, FFA: carry the primer token home) ---
// state.mode 'relay': one primer token lies on one of the two middle bases (relaySpots); whoever visits it
// (every node pickupAt visits) carries it, and visiting their own start phosphate (player.home, passing
// through counts) delivers it: +1 score, the token appears on the other spot, live from the next turn on.
// state.relay = { spot: 0|1 (index into relaySpots), live, carrier: null|pid, at: null|nodeId (dropped),
// held: own turn ends of the carrier, score: [per seat] }. All relay data is public; no relay seed, no rng draw.
var RELAY_WIN = 2;            // deliveries to win
var RELAY_ROUNDS = 24;        // round cap
var RELAY_HOLD = 5;           // a carrier ending this many own turns still holding loses the token (reset to its spot)
var RELAY_CARRIER_SLOW = 1;   // carrier's step penalty (tuning lever; 1: tools/relay-sim.js KO drops/delivery was 0.295 < 0.3 at 0, seed 1000)

// relayK(map) -> k = floor((n-1)/2), n = nucleotides per strand.
function relayK(map) {
  return Math.floor((map.pIds.length / 2 - 1) / 2);
}

// relayStarts(map) -> [Lk.P, L(n-1).P, Rk.P, R(n-1).P] — the relay start phosphates (ACTG: L1.P, L3.P, R1.P, R3.P).
function relayStarts(map) {
  var k = relayK(map), last = map.pIds.length / 2 - 1;
  return ['L' + k + '.P', 'L' + last + '.P', 'R' + k + '.P', 'R' + last + '.P'];
}

// relaySpots(map) -> [Lk.B, Rk.B] — the two middle bases the token alternates between (ACTG: L1.B, R1.B).
function relaySpots(map) {
  var k = relayK(map);
  return ['L' + k + '.B', 'R' + k + '.B'];
}

// relayPickups(state) -> [nodeId] — where the token can be picked up now: [] unless relay, live and not
// carried; [relay.at] when dropped; else [the current spot].
function relayPickups(state) {
  var r = state.relay;
  if (state.mode !== 'relay' || !r || !r.live || r.carrier !== null) return [];
  if (r.at !== null) return [r.at];
  return [relaySpots(state.map)[r.spot]];
}

// relayTarget(state) -> nodeId | null — the carrier's home (where the token is delivered), null if not carried.
function relayTarget(state) {
  var r = state.relay;
  if (state.mode !== 'relay' || !r || r.carrier === null) return null;
  return state.players[r.carrier].home;
}

// relayWalkCut(state, pid, path) -> path — relay only (else path unchanged): with the carry simulated along
// the path (pid carries already, or picks it up on a node of relayPickups), the path ends at pid's home
// when the delivery there makes pid's score reach RELAY_WIN (nothing later on the path happens).
function relayWalkCut(state, pid, path) {
  var r = state.relay;
  if (state.mode !== 'relay' || !r || !path || r.score[pid] + 1 < RELAY_WIN) return path;
  var home = state.players[pid].home, carry = r.carrier === pid, picks = relayPickups(state);
  for (var t = 1; t < path.length; t++) {
    if (!carry && picks.indexOf(path[t]) >= 0) carry = true;
    if (carry && path[t] === home) return path.slice(0, t + 1);
  }
  return path;
}

// relayVisit(state, pid, nodeId) — pid visits nodeId (from pickupAt): picks the token up if it lies there
// (fx 'relayPick' { pid, node }), then delivers if pid carries it and nodeId is pid's home: score +1
// (fx 'relayDeliver' { pid, node, score }), the token moves to the other spot, not live until the next
// turn (fx 'relaySpot' { node, next }), then relayCheckWin.
function relayVisit(state, pid, nodeId) {
  var r = state.relay;
  if (state.mode !== 'relay' || !r) return;
  if (relayPickups(state).indexOf(nodeId) >= 0) {
    r.carrier = pid;
    r.at = null;
    r.held = 0;
    pushFx(state, { type: 'relayPick', pid: pid, node: nodeId });
    state.log.push('P' + pid + ' picked up the primer at ' + nodeId);
  }
  if (r.carrier !== pid || nodeId !== state.players[pid].home) return;
  r.score[pid]++;
  pushFx(state, { type: 'relayDeliver', pid: pid, node: nodeId, score: r.score[pid] });
  state.log.push('P' + pid + ' delivered the primer (' + r.score[pid] + ')');
  if (r.score[pid] >= RELAY_WIN) {
    r.carrier = null;
    r.at = null;
    relayCheckWin(state);
    return;
  }
  r.spot = 1 - r.spot;
  r.live = false;
  r.carrier = null;
  r.at = null;
  r.held = 0;
  var spots = relaySpots(state.map);
  pushFx(state, { type: 'relaySpot', node: spots[r.spot], next: spots[1 - r.spot] });
  relayCheckWin(state);
}

// relayReset(state) — the token goes back to its current spot (not carried, not dropped); fx 'relayReset' { node }.
function relayReset(state) {
  var r = state.relay;
  r.carrier = null;
  r.at = null;
  r.held = 0;
  var node = relaySpots(state.map)[r.spot];
  pushFx(state, { type: 'relayReset', node: node });
  state.log.push('primer reset to ' + node);
}

// relayHoldTick(state) — endTurn: the ending player carries the token → held++; at RELAY_HOLD it resets.
function relayHoldTick(state) {
  var r = state.relay;
  if (!r || r.carrier === null || r.carrier !== state.turn) return;
  if (++r.held >= RELAY_HOLD) relayReset(state);
}

// relayCheckWin(state) — a score of RELAY_WIN ends the game: multiplayer 'end' + winner; single-player
// 'win' if P0 scored it, else 'lose'.
function relayCheckWin(state) {
  var sc = state.relay.score;
  for (var i = 0; i < sc.length; i++) {
    if (sc[i] < RELAY_WIN) continue;
    if (state.multi) {
      state.over = 'end';
      state.winner = i;
    } else {
      state.over = i === 0 ? 'win' : 'lose';
    }
    return;
  }
}

// relayDrop(state, pid, cause) — the carrier pid loses the token on its node (cause 'ko' | 'jump', before the
// jump's move): it lies there (relay.at; fx 'relayDrop' { pid, node, cause }), or, on any start phosphate,
// resets to its spot (relayReset).
function relayDrop(state, pid, cause) {
  var r = state.relay, node = state.players[pid].node;
  if (relayStarts(state.map).indexOf(node) >= 0) { relayReset(state); return; }
  r.carrier = null;
  r.at = node;
  r.held = 0;
  pushFx(state, { type: 'relayDrop', pid: pid, node: node, cause: cause });
  state.log.push('P' + pid + ' dropped the primer at ' + node + ' (' + cause + ')');
}

// relayRespawn(state, pid) — the knocked-out pid's turn is spent respawning: alive, MAX_HP, items kept, on its
// home or (occupied) the nearest free node (BFS distance, ties by map node order). No move: no pickup, no
// delivery; an enemy mine there goes off (triggerMine). fx 'relayRespawn' { pid, node }.
function relayRespawn(state, pid) {
  var p = state.players[pid], node = p.home;
  if (occupied(state, node)) {
    var dist = distances(state.map, p.home), bestD = Infinity;
    for (var id in state.map.nodes) {
      var d = dist[id];
      if (d !== undefined && d > 0 && d < bestD && !occupied(state, id)) { node = id; bestD = d; }
    }
  }
  p.node = node;
  p.alive = true;
  p.hp = MAX_HP;
  pushFx(state, { type: 'relayRespawn', pid: pid, node: node });
  state.log.push('P' + pid + ' respawned at ' + node);
  triggerMine(state, pid, node);
}

// relayFinish(state) — the round cap: a unique top score wins, an equal top score is a draw (winner null);
// multiplayer 'end' + winner; single-player 'win' / 'lose' / 'draw'.
function relayFinish(state) {
  var sc = state.relay.score, top = -1, winner = null;
  for (var i = 0; i < sc.length; i++) {
    if (sc[i] > top) { top = sc[i]; winner = i; }
    else if (sc[i] === top) winner = null;
  }
  state.actions = 0;
  state.freeMoves = 0;
  if (state.multi) {
    state.over = 'end';
    state.winner = winner;
  } else {
    state.over = winner === null ? 'draw' : winner === 0 ? 'win' : 'lose';
  }
  state.log.push('round cap: ' + (winner === null ? 'draw' : 'P' + winner + ' wins'));
}

// relayAdvance(state) — advanceTurn in relay: a cursor steps one seat at a time from state.turn. Stepping onto
// seat 0 is a wrap: at round RELAY_ROUNDS the game ends (relayFinish, round unchanged), else round++ and the
// round's effects (expiry, vanish, epic schedule) before any respawn of that round. A knocked-out seat
// respawns (relayRespawn) and the cursor moves on; the first alive seat gets the turn (per-turn resets and effects as in advanceTurn; the token goes live). Respawned seats
// are alive, so it ends within 2·n steps even with every player down.
function relayAdvance(state) {
  var n = state.players.length, seat = state.turn;
  // The loop cannot fall through: respawned seats are alive and mines are consumed on detonation, so an alive seat is always found within 2n+1 steps.
  for (var step = 0; step <= 2 * n; step++) {
    seat = (seat + 1) % n;
    if (seat === 0) {
      if (state.round >= RELAY_ROUNDS) { relayFinish(state); return; }
      state.round++;
      // the round's effects in advanceTurn's order (scheduleEpic reads state.epics); rerun at the turn: no-ops
      expireEpics(state);
      vanishEpics(state);
      expireMines(state);
      if ((state.round + EPIC_WARN) % EPIC_EVERY === 0) scheduleEpic(state);
    }
    if (!state.players[seat].alive) { relayRespawn(state, seat); continue; }
    state.turn = seat;
    state.actions = 0;
    state.freeMoves = 0;
    state.shots = 0;
    state.jumped = false;
    state.struck = false;
    expireEpics(state);
    vanishEpics(state);
    expireMines(state);
    state.relay.live = true;   // a spot set by a delivery goes live with the next turn
    landEpics(state);
    return;
  }
}

// --- infection (asymmetric 4-seat mode) ---
// state.mode 'infection': one seat starts infected (newGame, drawn from state.infectSeed); humans (TEAM_H) win
// by surviving INFECT_ROUNDS rounds (advanceTurn), the infected (TEAM_I) by converting every human (checkOver).
// Infected: steps only (rollActions: lone 2d4, a pack 1d4+1), walk (reachable: free nodes or a node with exactly
// one human) and bite (bite, at most INFECT_BITE_CAP a turn); no shots, mines, jumps, strikes, pickups, epics,
// base bonuses or shields. A human at 0 HP converts on the spot (convertPlayer); an infected at 0 HP goes down
// (afterHit) and respawns at the start of its own next turn (respawnInfected), never nearer than it fell.
// All infection randomness after newGame comes from state.infectSeed (seedDraw); the step dice from the passed rng.
// fx: bite { pid, target, damage, shielded, converted } · infect { pid, by, node } · infectDown { pid, by, node }
//     · infectRise { pid, node } · mineGone { owner, node, hidden, conv: true } (a convert's mines).
var INFECT_ROUNDS = 17;   // tools/infection-sim.js: humans win 60-63 % on both seeds (plan Execution log)
var INFECT_HP = 4;
var INFECT_BITE_CAP = 2;
var INFECT_LONE_DICE = 2;      // d4 count while the infected team has 1 member
var INFECT_PACK_DICE = 1;      // d4 count with 2+ members (down ones included) ...
var INFECT_PACK_PLUS = 1;      // ... plus this
var INFECT_RESPAWN_D = 3;      // respawn at least this far from the nearest human (and never nearer than at death)
var TEAM_H = 0;
var TEAM_I = 1;

// isInfected(state, pid) -> boolean — infection mode, pid an integer seat in range on TEAM_I (alive or down).
function isInfected(state, pid) {
  if (state.mode !== 'infection' || !Number.isInteger(pid) || pid < 0 || pid >= state.players.length) return false;
  return teamOf(state, pid) === TEAM_I;
}

// infectedCount(state) -> number of TEAM_I members, down ones included.
function infectedCount(state) {
  var n = 0;
  for (var i = 0; i < state.players.length; i++) if (isInfected(state, i)) n++;
  return n;
}

// seatActs(state, i) -> boolean — seat i gets its turn: alive, or a down infected (it respawns first).
// Equal to players[i].alive outside infection.
function seatActs(state, i) {
  return state.players[i].alive || isInfected(state, i);
}

// infectCanEnd(state, pid, nodeId) -> boolean — an infected pid may end a move on nodeId: no other live
// figure there, or exactly one, a human.
function infectCanEnd(state, pid, nodeId) {
  var f = figuresAt(state, nodeId, pid);
  return f.length === 0 || (f.length === 1 && teamOf(state, f[0]) === TEAM_H);
}

// humanDists(state) -> [distances map] from every living TEAM_H player.
function humanDists(state) {
  var out = [];
  for (var i = 0; i < state.players.length; i++) {
    var p = state.players[i];
    if (p.alive && teamOf(state, i) === TEAM_H) out.push(distances(state.map, p.node));
  }
  return out;
}

// nearestHumanD(dists, nodeId) -> BFS distance from nodeId to the nearest human (Infinity: none).
function nearestHumanD(dists, nodeId) {
  var best = Infinity;
  for (var i = 0; i < dists.length; i++) if (dists[i][nodeId] !== undefined && dists[i][nodeId] < best) best = dists[i][nodeId];
  return best;
}

// respawnInfected(state, pid) -> node — the down infected pid rises (alive, INFECT_HP; fx 'infectRise').
// Node: an empty node (no live figure, item slot, live mine or landed epic) whose distance to the nearest
// human is in [lo, lo + 1], lo = max(INFECT_RESPAWN_D, deathD), drawn from infectSeed; else one >= lo (drawn);
// else the empty node farthest from the humans (first in map order); no empty node at all: where it fell.
function respawnInfected(state, pid) {
  var p = state.players[pid];
  var blocked = {}, slots = state.map.itemIds || [], mines = state.mines || [], epics = state.epics || [];
  for (var s = 0; s < slots.length; s++) blocked[slots[s]] = true;
  for (var m = 0; m < mines.length; m++) if (state.round < mines[m].until) blocked[mines[m].node] = true;
  for (var e = 0; e < epics.length; e++) if (epics[e].landed) blocked[epics[e].node] = true;
  for (var k = 0; k < state.players.length; k++) if (state.players[k].alive) blocked[state.players[k].node] = true;
  var dists = humanDists(state);
  var lo = Math.max(INFECT_RESPAWN_D, p.deathD || 0);
  var win = [], beyond = [], far = null, farD = -1;
  for (var id in state.map.nodes) {
    if (blocked[id]) continue;
    var d = nearestHumanD(dists, id);
    if (d >= lo && d <= lo + 1) win.push(id);
    if (d >= lo) beyond.push(id);
    if (d > farD) { far = id; farD = d; }
  }
  var node = win.length ? win[Math.floor(seedDraw(state, 'infectSeed') * win.length)] :
             beyond.length ? beyond[Math.floor(seedDraw(state, 'infectSeed') * beyond.length)] :
             far !== null ? far : p.node;
  p.node = node;
  p.alive = true;
  p.hp = INFECT_HP;
  delete p.deathD;
  pushFx(state, { type: 'infectRise', pid: pid, node: node });
  state.log.push('P' + pid + ' rose at ' + node);
  return node;
}

// canBite(state, pid, tid) -> boolean — infection, game on, no zombie phase, pid's turn, pid an alive infected,
// actions >= 1, fewer than INFECT_BITE_CAP bites this turn, tid (integer seat in range) an alive human on pid's node.
function canBite(state, pid, tid) {
  var n = state.players.length;
  if (state.mode !== 'infection' || !Number.isInteger(pid) || !Number.isInteger(tid)) return false;
  if (pid < 0 || pid >= n || tid < 0 || tid >= n || tid === pid) return false;
  if (state.over !== null || state.zphase || state.turn !== pid) return false;
  var p = state.players[pid], t = state.players[tid];
  if (!isInfected(state, pid) || !p.alive || state.actions < 1 || (state.bites || 0) >= INFECT_BITE_CAP) return false;
  return t.alive && teamOf(state, tid) === TEAM_H && t.node === p.node;
}

// bite(state, pid, tid) -> null | { damage, shielded, epicShield, converted } — 1 action, 1 damage through
// hitPlayer (shield epic, then shield absorb; an absorbed bite still counts); fx 'bite'; a kill converts tid
// (convertPlayer), then the end condition. null (no change) unless canBite.
function bite(state, pid, tid) {
  if (!canBite(state, pid, tid)) return null;
  state.actions -= 1;
  state.bites = (state.bites || 0) + 1;
  state.stats.bites[pid] = (state.stats.bites[pid] || 0) + 1;
  var hr = hitPlayer(state, tid, 1);
  var converted = !state.players[tid].alive;
  pushFx(state, { type: 'bite', pid: pid, target: tid, damage: hr.damage, shielded: hr.shielded, converted: converted });
  state.log.push('P' + pid + ' bit P' + tid + ' dmg=' + hr.damage + (hr.shielded ? (hr.epicShield ? ' EPIC-SHIELD' : ' SHIELD') : '') + (converted ? ' CONVERTED' : ''));
  if (converted) {
    convertPlayer(state, tid, pid);
    checkOver(state);
  }
  return { damage: hr.damage, shielded: hr.shielded, epicShield: hr.epicShield, converted: converted };
}

// convertPlayer(state, pid, by) — human pid (at 0 HP) becomes infected on its node: TEAM_I, alive, INFECT_HP,
// weapon / burst / speed / shield / mine charges cleared, no drop; its placed mines leave the board
// (fx 'mineGone' conv: true); fx 'infect' { pid, by, node }; stats infectedAt / infectedBy / lastVictim.
function convertPlayer(state, pid, by) {
  var p = state.players[pid];
  p.team = TEAM_I;
  p.alive = true;
  p.hp = INFECT_HP;
  p.weapon = false;
  p.burst = 0;
  p.speed = [];
  p.shield = false;
  p.mines = 0;
  if (p.epic) {   // hitPlayer already ended it on death; a convert never keeps one
    pushFx(state, { type: 'epicExpire', pid: pid, cat: p.epic.cat, tier: p.epic.tier, died: true });
    p.epic = null;
  }
  var list = state.mines || [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].owner !== pid) continue;
    var m = list.splice(i--, 1)[0];
    pushFx(state, { type: 'mineGone', owner: m.owner, node: m.node, hidden: m.hidden, conv: true });
  }
  state.stats.infectedAt[pid] = state.round;
  state.stats.infectedBy[pid] = Number.isInteger(by) ? by : null;
  state.stats.lastVictim = pid;
  pushFx(state, { type: 'infect', pid: pid, by: by, node: p.node });
  state.log.push('P' + pid + ' infected by P' + by + ' at ' + p.node);
}

// afterHit(state, tid, by) — infection, after a hit (shot, strike, mine; by = shooter / striker / mine owner)
// left seat tid dead: an infected goes down (deathD = distance to the nearest human, kill credit to by,
// fx 'infectDown'); a human converts (convertPlayer). No-op in other modes or if tid is alive.
function afterHit(state, tid, by) {
  if (state.mode !== 'infection' || !Number.isInteger(tid)) return;
  var p = state.players[tid];
  if (!p || p.alive) return;
  if (!isInfected(state, tid)) { convertPlayer(state, tid, by); return; }
  var d = nearestHumanD(humanDists(state), p.node);
  p.deathD = d === Infinity ? 0 : d;
  if (Number.isInteger(by) && state.stats.kills[by] !== undefined) state.stats.kills[by]++;
  pushFx(state, { type: 'infectDown', pid: tid, by: by, node: p.node });
  state.log.push('P' + tid + ' down at ' + p.node);
}

// infectTarget(state, node, skipNode) -> { pid, dist, path } | null — like zombieTarget, for an infected on node:
// the nearest living human (BFS; ties: lowest seat) whose node can take the mover (no other figure there;
// a human on node itself counts), skipping humans on skipNode (e.g. the mover's node once its bites are used).
// Fallback: the nearest such human ignoring the "can take" rule (the mover then waits next to it).
function infectTarget(state, node, skipNode) {
  var dist = distances(state.map, node), best = null, any = null;
  for (var i = 0; i < state.players.length; i++) {
    var p = state.players[i];
    if (!p.alive || teamOf(state, i) !== TEAM_H || p.node === skipNode || dist[p.node] === undefined) continue;
    var d = dist[p.node];
    if (!any || d < any.dist) any = { pid: i, dist: d };
    if ((p.node === node || figuresAt(state, p.node, i).length === 0) && (!best || d < best.dist)) best = { pid: i, dist: d };
  }
  best = best || any;
  if (best) best.path = shortestPath(state.map, node, state.players[best.pid].node);
  return best;
}

// infectWon(state) -> [boolean per seat] | null (game running / not infection). Humans won: the seats still
// human; the infection won: every infected seat except the last victim (converted by the final bite).
function infectWon(state) {
  if (state.mode !== 'infection' || state.over === null) return null;
  var out = [];
  for (var i = 0; i < state.players.length; i++) {
    out.push(state.winTeam === TEAM_H ? teamOf(state, i) === TEAM_H :
             state.winTeam === TEAM_I && teamOf(state, i) === TEAM_I && i !== state.stats.lastVictim);
  }
  return out;
}

// --- co-op (zombie survival) ---
// state.mode 'coop': up to 4 players against zombies; over when no living human remains, or (no humans at all) every player is dead (checkOver).
// Friendly fire is off: players are no shot / strike targets, mines never hurt players (only zombies).
// Zombies: state.zombies [{ id, node, hp }] (oldest first); target id 'z' + id in canShoot / shoot /
// hitChance / swordStrike / strikeVictim. Fixed ZOMBIE_HP, no shields, no defence bonus, no pickups.
// Zombie phase: after the last living player's turn of a round (endTurn), each zombie in id order rolls
// 1d4 steps and walks the shortest path toward the nearest living player (BFS distance, ties: lowest
// seat); the steps left once it stands on that player's node are attacks (1 damage each; the shield epic,
// then the normal shield absorb one each), and it stays on that node. Entering a node with a live mine
// sets the mine off (MINE_DMG to the zombie) and the zombie stops (its other steps are lost).
// Spawns at the start of a round (zombieSpawnCount), on random nodes with no player, zombie or item slot,
// >= ZOMBIE_SPAWN_D steps from every living player; at most ZOMBIE_CAP on the board.
// A dead zombie drops one random normal item on its node (state.drops, picked up by pickupAt, never respawns).
// All zombie randomness comes from state.zombieSeed (seedDraw), so games stay deterministic per seed.
// fx: zombieSpawn { id, node } · zombiePhase { round, queue } · zombieMove { id, path, steps, target }
//     (once per acting zombie; path [node] = no walk) · zombieMine { id, owner, node, damage, hidden }
//     · zombieHit { id, pid, damage, shielded, killed } · zombieDie { id, node, by, drop } · dropPick.
var ZOMBIE_HP = 4;
var ZOMBIE_CAP = 16;
var ZOMBIE_STEPS = 4;          // 1d4
var ZOMBIE_SPAWN_D = 3;
var ZOMBIE_FIRST_ROUND = 3;
var ZOMBIE_FIRST_WAVE = 4;
var ZOMBIE_RAMP = 10;          // +1 zombie per round every ZOMBIE_RAMP rounds after the first wave
var ZOMBIE_DROP_P = 1;         // chance that a dead zombie drops an item
var DROP_TYPES = ['heal', 'weapon', 'burst', 'speed', 'shield', 'mine'];
var DROP_GONE_ROUNDS = 10;     // a drop vanishes DROP_GONE_ROUNDS rounds after it was dropped (fx dropGone)

// isZombieId(tid) -> boolean — strict /^z[1-9]\d{0,8}$/ (matches the server validation)
var ZOMBIE_ID_RE = /^z[1-9]\d{0,8}$/;
function isZombieId(tid) { return typeof tid === 'string' && ZOMBIE_ID_RE.test(tid); }

// zombieOf(state, tid) -> the live zombie with target id tid ('z7') or null
function zombieOf(state, tid) {
  if (!isZombieId(tid)) return null;
  var id = +tid.slice(1), zs = state.zombies || [];
  for (var i = 0; i < zs.length; i++) if (zs[i].id === id) return zs[i];
  return null;
}

// zombiesAt(state, nodeId) -> [zombie] on nodeId, oldest first
function zombiesAt(state, nodeId) {
  return (state.zombies || []).filter(function(z) { return z.node === nodeId; });
}

// dropsAt(state, nodeId) -> [type] of the zombie drops lying on nodeId
function dropsAt(state, nodeId) {
  return (state.drops || []).filter(function(d) { return d.node === nodeId; }).map(function(d) { return d.type; });
}

// zombieSpawnCount(round) -> zombies spawned at the start of that round: 0 before round 3, 4 in round 3,
// 1 in rounds 4-13, 2 in 14-23, 3 in 24-33, … (+1 every ZOMBIE_RAMP rounds).
function zombieSpawnCount(round) {
  if (round < ZOMBIE_FIRST_ROUND) return 0;
  if (round === ZOMBIE_FIRST_ROUND) return ZOMBIE_FIRST_WAVE;
  return Math.floor((round - ZOMBIE_FIRST_ROUND - 1) / ZOMBIE_RAMP) + 1;
}

// spawnZombies(state) — this round's spawns (fx 'zombieSpawn'); skipped when no node qualifies.
function spawnZombies(state) {
  if (isBoss(state)) { spawnBoss(state); return; }   // boss: entry and shed adds, no normal waves
  var want = Math.min(zombieSpawnCount(state.round), ZOMBIE_CAP - state.zombies.length);
  if (want <= 0) return;
  var blocked = {}, dists = [];
  for (var id0 in state.items) blocked[id0] = true;
  for (var z0 = 0; z0 < state.zombies.length; z0++) blocked[state.zombies[z0].node] = true;
  // also avoid nodes that hold a live mine or a landed epic
  for (var mi = 0; mi < (state.mines || []).length; mi++) blocked[state.mines[mi].node] = true;
  for (var ei = 0; ei < (state.epics || []).length; ei++) if (state.epics[ei].landed) blocked[state.epics[ei].node] = true;
  for (var i = 0; i < state.players.length; i++) {
    var p = state.players[i];
    if (!p.alive) continue;
    blocked[p.node] = true;
    dists.push(distances(state.map, p.node));
  }
  var cand = [];
  for (var id in state.map.nodes) {
    if (blocked[id]) continue;
    var ok = true;
    for (var d = 0; d < dists.length; d++) if (dists[d][id] !== undefined && dists[d][id] < ZOMBIE_SPAWN_D) { ok = false; break; }
    if (ok) cand.push(id);
  }
  for (var k = 0; k < want && cand.length; k++) {
    var node = cand.splice(Math.floor(seedDraw(state, 'zombieSeed') * cand.length), 1)[0];
    var zid = state.nextZombie++;
    state.zombies.push({ id: zid, node: node, hp: ZOMBIE_HP });
    pushFx(state, { type: 'zombieSpawn', id: zid, node: node });
    state.log.push('z' + zid + ' spawned at ' + node);
  }
}

// hitZombie(state, z, dmg, by) -> { damage, killed } — dmg to zombie z (no shields); by = the player
// credited with a kill (shooter, striker, mine owner).
function hitZombie(state, z, dmg, by) {
  if (z.boss) bossHit(state, z, dmg, by);   // damage credit, segment stall
  z.hp -= dmg;
  if (z.hp > 0) return { damage: dmg, killed: false };
  killZombie(state, z, by);
  return { damage: dmg, killed: true };
}

// killZombie(state, z, by) — z leaves the board, drops a random normal item on its node, stats; fx 'zombieDie'.
// The boss: no drop; the game ends at once (boss.outcome 'killed', checkOver) whatever killed it.
function killZombie(state, z, by) {
  state.zombies.splice(state.zombies.indexOf(z), 1);
  var drop = null;
  if (!z.boss && (ZOMBIE_DROP_P >= 1 || seedDraw(state, 'zombieSeed') < ZOMBIE_DROP_P)) {
    drop = DROP_TYPES[Math.floor(seedDraw(state, 'zombieSeed') * DROP_TYPES.length)];
    state.drops.push({ node: z.node, type: drop, round: state.round });
  }
  state.stats.zombiesKilled++;
  if (typeof by === 'number' && state.stats.kills[by] !== undefined) state.stats.kills[by]++;
  if (z.boss) {
    pushFx(state, { type: 'zombieDie', id: z.id, node: z.node, by: by, drop: null, boss: true });
    state.log.push('z' + z.id + ' (boss) died at ' + z.node);
    state.boss.outcome = 'killed';
    state.boss.stall = false;
    checkOver(state);   // the single finalization point: shot, both sword paths, mine
    return;
  }
  pushFx(state, { type: 'zombieDie', id: z.id, node: z.node, by: by, drop: drop });
  state.log.push('z' + z.id + ' died at ' + z.node + (drop ? ' drop=' + drop : ''));
  // I3: if a living player stands on the drop node, give the drop at once (fx dropPick)
  if (drop) {
    for (var pi = 0; pi < state.players.length; pi++) {
      if (state.players[pi].alive && state.players[pi].node === z.node) { pickupAt(state, pi, z.node); break; }
    }
  }
}

// inZombiePhase(state) -> boolean — a zombie phase is pending (no player may act).
function inZombiePhase(state) { return !!state.zphase; }

// startZombiePhase(state) — queue every zombie (oldest first); no player acts until it is over.
function startZombiePhase(state) {
  state.actions = 0;
  state.freeMoves = 0;
  state.zphase = { queue: state.zombies.map(function(z) { return z.id; }) };
  pushFx(state, { type: 'zombiePhase', round: state.round, queue: state.zphase.queue.slice() });
}

// zombieStep(state) -> boolean — one beat of a pending zombie phase: the next queued zombie that is still
// alive acts (zombieAct); with none left, the phase ends and the next round starts (advanceTurn: spawns,
// epics, the first living player's turn). false if no phase is pending. Each call is one paced beat:
// N zombies = N + 1 calls. A phase in which the last player dies ends the game (state.zphase = null).
function zombieStep(state) {
  if (!state.zphase) return false;
  if (state.over !== null) { state.zphase = null; return false; }
  var q = state.zphase.queue;
  while (q.length) {
    var z = zombieOf(state, 'z' + q.shift());
    if (!z) continue;
    zombieAct(state, z);
    if (state.over !== null) state.zphase = null;
    return true;
  }
  state.zphase = null;
  advanceTurn(state);
  return true;
}

// zombiePhase(state) — run a pending zombie phase to its end.
function zombiePhase(state) {
  while (state.zphase) zombieStep(state);
}

// zombieTarget(state, node) -> { pid, dist, path } of the nearest living player (BFS; ties: lowest seat) or null
function zombieTarget(state, node) {
  var dist = distances(state.map, node), best = null;
  for (var i = 0; i < state.players.length; i++) {
    var p = state.players[i];
    if (!p.alive || dist[p.node] === undefined) continue;
    if (!best || dist[p.node] < best.dist) best = { pid: i, dist: dist[p.node] };
  }
  if (best) best.path = shortestPath(state.map, node, state.players[best.pid].node);
  return best;
}

// zombieAct(state, z) — z rolls 1d4 and walks / attacks (see the section comment).
function zombieAct(state, z) {
  if (z.boss) return bossAct(state, z);
  var tg = zombieTarget(state, z.node);
  var steps = Math.floor(seedDraw(state, 'zombieSeed') * ZOMBIE_STEPS) + 1;
  if (!tg) { pushFx(state, { type: 'zombieMove', id: z.id, path: [z.node], steps: steps, target: null }); return; }
  var walk = Math.min(steps, tg.dist), walked = [z.node], mine = null;
  for (var t = 1; t <= walk; t++) {
    walked.push(tg.path[t]);
    var nm = mineAt(state, tg.path[t]);
    // I2: a mine on a node where a living player stands is exempt (same as versus mineTrap)
    if (nm && !occupied(state, tg.path[t])) { mine = nm; break; }
  }
  z.node = walked[walked.length - 1];
  pushFx(state, { type: 'zombieMove', id: z.id, path: walked, steps: steps, target: tg.pid });
  if (walked.length > 1) state.log.push('z' + z.id + ' moved to ' + z.node + ' (steps ' + steps + ')');
  if (mine) {
    state.mines.splice(state.mines.indexOf(mine), 1);
    pushFx(state, { type: 'zombieMine', id: z.id, owner: mine.owner, node: z.node, damage: MINE_DMG, hidden: mine.hidden });
    state.log.push('z' + z.id + " hit P" + mine.owner + "'s mine at " + z.node);
    hitZombie(state, z, MINE_DMG, mine.owner);
    return;
  }
  if (walk < tg.dist) return;
  var victim = state.players[tg.pid];
  for (var a = steps - tg.dist; a > 0 && victim.alive; a--) {
    var hr = hitPlayer(state, tg.pid, 1);
    var killed = !victim.alive;
    pushFx(state, { type: 'zombieHit', id: z.id, pid: tg.pid, damage: hr.damage, shielded: hr.shielded, killed: killed });
    state.log.push('z' + z.id + ' hit P' + tg.pid + ' dmg=' + hr.damage + (hr.shielded ? (hr.epicShield ? ' EPIC-SHIELD' : ' SHIELD') : '') + (killed ? ' KILLED' : ''));
    if (killed) state.stats.deaths[tg.pid] = state.round;
  }
  checkOver(state);
}

// --- polymerase boss (co-op variant) ---
// Room mode 'boss' ("Polymerase"): newGame turns it into a co-op game (state.mode 'coop') with
// state.boss, so every co-op rule holds (friendly fire off, mines never hurt players, no respawn, drops,
// epics, sword). The boss is one zombie ({ id, node, hp, boss: true }, target id 'z' + id) that walks a
// fixed public route: one strand's backbone 5' to 3' (bossRoute). It enters on route[0] at the start of
// round BOSS_ENTRY_ROUND with BOSS_HP_PER HP per living player; its HP bar is cut into segments of
// BOSS_SEG: damage that crosses a segment line (the boss survives) stalls its next action (no stacking).
// Boss action (zombie phase; the boss is the oldest zombie, it acts first): unless stalled, 1d4 route
// nodes forward; every living player it enters or that stands within 1 bond of its stop takes 1 (once
// per action, shields absorb). A live mine on the way (any owner, hidden too) stops it there: MINE_DMG
// to the boss, credited to the owner; a mine under a standing living player is passed over (I2).
// Every BOSS_SHED_EVERY rounds after entry it sheds BOSS_SHED normal zombies on its node (ZOMBIE_CAP
// counts the boss); no normal spawn waves. Players start with BOSS_START_MINES mine charge(s).
// Over (checkOver): boss dead → 'killed'; boss on the route's last node after its action → 'arrived';
// every player dead, or every human seat left for good → 'wiped'. Precedence killed > arrived > wiped;
// the raid plays on while any player (bot included) lives. over 'end', winner null; outcome in boss.outcome.
// state.boss = { route: [nodeId], id: null|number, pos, maxHp, enter: null|round, stall, outcome }
// (outcome null | 'killed' | 'arrived' | 'wiped'); state.stats.bossDmg { pid: damage dealt to the boss }.
// All boss randomness comes from state.zombieSeed (no main-rng draw: versus / co-op seeds unchanged).
// fx: the zombie ones with boss: true — zombieSpawn { id, node, boss, hp } (entry) · zombieSpawn
//     { id, node, from } (shed add) · zombieMove { id, path, steps, boss[, stalled] } (exactly one per
//     boss action, first) · zombieMine { …, boss } · zombieHit { …, boss } · zombieDie { …, drop: null,
//     boss } — plus bossStall { id, hp } (a segment line crossed, the stall newly set).
var BOSS_ENTRY_ROUND = 3;
var BOSS_HP_PER = 9;        // HP per living player at entry
var BOSS_SEG = 9;           // HP per bar segment
var BOSS_STEPS = 4;         // 1d4
var BOSS_SHED_EVERY = 3;
var BOSS_SHED = 2;
var BOSS_START_MINES = 1;

// isBoss(state) -> boolean — a co-op state in the boss variant.
function isBoss(state) { return state.mode === 'coop' && !!state.boss; }

// bossRoute(map, side) -> [nodeId] — strand side ('L' | 'R') backbone from its 5' OP3 to its 3' O3:
// X0.OP3, then per nucleotide P, O5, C5, C4, C3, O3 (sugar via the direct C4–C3 bond).
function bossRoute(map, side) {
  var n = map.pIds.length / 2, out = [side + '0.OP3'];
  for (var i = 0; i < n; i++) {
    var pf = side + i + '.';
    out.push(pf + 'P', pf + 'O5', pf + 'C5', pf + 'C4', pf + 'C3', pf + 'O3');
  }
  return out;
}

// bossPickRoute(state, u) — u in [0,1): the L strand below 0.5, else R; sets state.boss.route.
function bossPickRoute(state, u) {
  state.boss.route = bossRoute(state.map, u < 0.5 ? 'L' : 'R');
}

// bossOf(state) -> the live boss zombie or null
function bossOf(state) {
  return state.boss && state.boss.id !== null ? zombieOf(state, 'z' + state.boss.id) : null;
}

// spawnBoss(state) — spawnZombies in the boss variant: the entry (from BOSS_ENTRY_ROUND, once), then
// every BOSS_SHED_EVERY rounds after it BOSS_SHED adds on the boss's node (cap ZOMBIE_CAP, boss included).
function spawnBoss(state) {
  var bs = state.boss;
  if (bs.id === null) {
    if (state.round < BOSS_ENTRY_ROUND) return;
    var alive = 0;
    for (var i = 0; i < state.players.length; i++) if (state.players[i].alive) alive++;
    var hp = BOSS_HP_PER * alive, id = state.nextZombie++, node = bs.route[0];
    state.zombies.push({ id: id, node: node, hp: hp, boss: true });
    bs.id = id; bs.pos = 0; bs.maxHp = hp; bs.enter = state.round;
    pushFx(state, { type: 'zombieSpawn', id: id, node: node, boss: true, hp: hp });
    state.log.push('z' + id + ' (boss) entered at ' + node + ' hp=' + hp);
    return;
  }
  var b = bossOf(state);
  if (!b || state.round <= bs.enter || (state.round - bs.enter) % BOSS_SHED_EVERY !== 0) return;
  var want = Math.min(BOSS_SHED, ZOMBIE_CAP - state.zombies.length);
  for (var k = 0; k < want; k++) {
    var zid = state.nextZombie++;
    state.zombies.push({ id: zid, node: b.node, hp: ZOMBIE_HP });
    pushFx(state, { type: 'zombieSpawn', id: zid, node: b.node, from: b.id });
    state.log.push('z' + zid + ' shed by z' + b.id + ' at ' + b.node);
  }
}

// bossHit(state, z, dmg, by) — hitZombie's boss part before the HP change: damage credit (at most the
// HP left) and the segment stall (fx bossStall, only when the stall is newly set and the boss survives).
function bossHit(state, z, dmg, by) {
  var before = z.hp, after = before - dmg;
  if (typeof by === 'number' && state.stats.bossDmg[by] !== undefined) state.stats.bossDmg[by] += Math.min(dmg, before);
  if (after > 0 && Math.ceil(before / BOSS_SEG) > Math.ceil(after / BOSS_SEG) && !state.boss.stall) {
    state.boss.stall = true;
    pushFx(state, { type: 'bossStall', id: z.id, hp: after });
    state.log.push('z' + z.id + ' (boss) stalled at hp=' + after);
  }
}

// bossWalk(state, from, steps) -> { walked: [from, …route nodes entered], mine: the live mine it stops on | null }
// — the boss walk of `steps` route nodes from boss.pos (capped at the last node), cut at the first live mine
// that is not under a living player (I2). Pure; bossAct and the bots (botBossDanger) share it.
function bossWalk(state, from, steps) {
  var bs = state.boss, last = bs.route.length - 1, walked = [from], mine = null;
  for (var t = 1; t <= steps && bs.pos + t <= last; t++) {
    var nid = bs.route[bs.pos + t];
    walked.push(nid);
    var nm = mineAt(state, nid);
    // I2: a mine on a node where a living player stands is exempt (same as the zombies)
    if (nm && !occupied(state, nid)) { mine = nm; break; }
  }
  return { walked: walked, mine: mine };
}

// bossAct(state, z) — the boss's zombie-phase action (see the section comment): exactly one zombieMove
// fx first, then the mine, then the hits; ends with checkOver.
function bossAct(state, z) {
  var bs = state.boss;
  if (bs.stall) {
    bs.stall = false;
    pushFx(state, { type: 'zombieMove', id: z.id, path: [z.node], steps: 0, boss: true, stalled: true });
    state.log.push('z' + z.id + ' (boss) stalled');
    return;
  }
  var steps = Math.floor(seedDraw(state, 'zombieSeed') * BOSS_STEPS) + 1;
  var last = bs.route.length - 1, wk = bossWalk(state, z.node, steps), walked = wk.walked, mine = wk.mine;
  bs.pos += walked.length - 1;
  z.node = walked[walked.length - 1];
  pushFx(state, { type: 'zombieMove', id: z.id, path: walked, steps: steps, boss: true });
  if (walked.length > 1) state.log.push('z' + z.id + ' (boss) moved to ' + z.node + ' (steps ' + steps + ')');
  if (mine) {
    state.mines.splice(state.mines.indexOf(mine), 1);
    pushFx(state, { type: 'zombieMine', id: z.id, owner: mine.owner, node: z.node, damage: MINE_DMG, hidden: mine.hidden, boss: true });
    state.log.push('z' + z.id + " (boss) hit P" + mine.owner + "'s mine at " + z.node);
    if (hitZombie(state, z, MINE_DMG, mine.owner).killed) return;   // killZombie finalized the game
  }
  if (bs.pos === last) bs.outcome = 'arrived';   // before the hits: arrived beats wiped
  var entered = {}, dist = distances(state.map, z.node);
  for (var w = 1; w < walked.length; w++) entered[walked[w]] = true;
  for (var i = 0; i < state.players.length; i++) {
    var p = state.players[i];
    if (!p.alive || !(entered[p.node] || dist[p.node] <= 1)) continue;
    var hr = hitPlayer(state, i, 1);
    var killed = !p.alive;
    pushFx(state, { type: 'zombieHit', id: z.id, pid: i, damage: hr.damage, shielded: hr.shielded, killed: killed, boss: true });
    state.log.push('z' + z.id + ' (boss) hit P' + i + ' dmg=' + hr.damage + (hr.shielded ? (hr.epicShield ? ' EPIC-SHIELD' : ' SHIELD') : '') + (killed ? ' KILLED' : ''));
    if (killed) state.stats.deaths[i] = state.round;
  }
  checkOver(state);
}

// bossCheckOver(state) — checkOver in the boss variant: an outcome already set ends the game; otherwise
// no living player, or (a human seat exists and every human seat left for good) → 'wiped'. Idempotent.
function bossCheckOver(state) {
  var bs = state.boss;
  if (!bs.outcome) {
    var anyAlive = false, anyHuman = false, allLeft = true;
    for (var i = 0; i < state.players.length; i++) {
      var p = state.players[i];
      if (p.alive) anyAlive = true;
      if (p.human) { anyHuman = true; if (!p.left) allLeft = false; }
    }
    if (anyAlive && !(anyHuman && allLeft)) return;
    bs.outcome = 'wiped';
  }
  state.over = 'end';
  state.winner = null;
  state.zphase = null;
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
// relay (Primer Relay only, botRelayValue): goal = weight of the steps left to deliver, chase / guard = weight of the
// distance to an enemy carrier / to its home (rusher, hunter race and chase; sniper, cautious guard the home);
// items/near: value of an item picked up now / reachable later; base: value of ending on that base.
// Risk order (spec: rusher takes risks, cautious avoids them): danger and hurt are
// rusher < sniper = hunter < cautious. Tuned with tools/sim.js (results in tools/sim-results.md).
// sniper far 0.1 -> 0.15 (= hunter) after 2d4 + mines: it won too often by waiting out of reach.
var BOT_WEIGHTS = {
  sniper:   { dmg: 1.0, kill: 2.5, weak: 0.3, danger: 0.9, hurt: 0.7, opp: 0.5, pref: 'range', close: 0.6, far: 0.15, near: 0.5,
              items: { heal: 0.7, weapon: 2.0, burst: 0.6, speed: 0.4, shield: 0.5, mine: 0.3 }, base: { A: 0.2, T: 0.6, C: 0.2, G: 0.1 },
              relay: { goal: 0.3, chase: 0.05, guard: 0.25 } },
  rusher:   { dmg: 1.3, kill: 2.5, weak: 0.2, danger: 0.75, hurt: 0.5, opp: 0.9, pref: 2, close: 0.0, far: 0.05, near: 0.5,
              items: { heal: 0.6, weapon: 0.8, burst: 1.5, speed: 1.0, shield: 0.3, mine: 0.3 }, base: { A: 0.1, T: 0.1, C: 0.2, G: 0.6 },
              relay: { goal: 0.45, chase: 0.3, guard: 0.05 } },
  cautious: { dmg: 0.9, kill: 2.5, weak: 0.2, danger: 1.05, hurt: 1.0, opp: 0.3, pref: 'range+1', close: 0.3, far: 0.35, near: 0.6,
              items: { heal: 1.2, weapon: 0.8, burst: 0.5, speed: 0.5, shield: 1.2, mine: 0.3 }, base: { A: 0.6, T: 0.2, C: 0.1, G: 0.1 },
              relay: { goal: 0.3, chase: 0.05, guard: 0.3 } },
  hunter:   { dmg: 1.0, kill: 3.5, weak: 0.8, danger: 0.9, hurt: 0.7, opp: 0.7, pref: 'weak', close: 0.0, far: 0.15, near: 0.5,
              items: { heal: 0.7, weapon: 1.0, burst: 1.0, speed: 0.5, shield: 0.5, mine: 0.3 }, base: { A: 0.2, T: 0.2, C: 0.6, G: 0.3 },
              relay: { goal: 0.4, chase: 0.3, guard: 0.1 } }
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

// botEpicFx(ep) — bot view of an epic ({cat, tier[, left]} or null): range / def / free-move bonus,
// dbl (0 none, 1 the turn's first shot doubles, 2 every shot doubles), absorb (hits it soaks up).
function botEpicFx(ep) {
  return {
    rng: epicBonus(ep, 'weapon'), def: epicBonus(ep, 'camo'), free: epicBonus(ep, 'speed'),
    dbl: ep && ep.cat === 'burst' ? (ep.tier === 'gold' ? 2 : 1) : 0,
    absorb: ep && ep.cat === 'shield' ? (ep.tier === 'gold' ? 9 : (ep.left || 0)) : 0,
    sword: ep && ep.cat === 'sword' ? 1 : 0
  };
}

// botAbsorbed(n, p, k) — expected hits soaked up by k absorbs out of n shots hitting with p each:
// E[min(X, k)], X ~ Bin(n, p).
function botAbsorbed(n, p, k) {
  if (k <= 0) return 0;
  if (k === 1) return 1 - Math.pow(1 - p, n);
  if (k >= n) return n * p;
  var pmf = [1];
  for (var s = 0; s < n; s++) {
    var nx = [];
    for (var j = 0; j <= s + 1; j++) nx.push((j <= s ? pmf[j] * (1 - p) : 0) + (j > 0 ? pmf[j - 1] * p : 0));
    pmf = nx;
  }
  var e = 0, tail = 1;
  for (var j2 = 1; j2 <= k; j2++) { tail -= pmf[j2 - 1]; e += tail; }
  return e;
}

// botExpDmg(sh, D, def, tShield) — expected damage a shooter does next turn to a target
// D steps away, averaged over its 2d4 action roll (shield penalty, surviving free moves included).
// sh = { weapon, burst, shield, free, base[, rng, dbl, sword] } where base is the shooter's current base letter
// (it only counts if the shooter does not move); rng / dbl / sword come from its epic (botEpicFx).
// D = 0 (same node, a sword holder and its victim): point-blank shots. A sword holder may instead walk
// onto the target (or strike in place) for SWORD_DMG and shoot point-blank with the rest (path blocking ignored).
// tShield = hits the target can absorb (normal shield + shield epic; true counts as 1).
// Moves are assumed to go straight at the target.
function botExpDmg(sh, D, def, tShield) {
  var total = 0;
  var k = +tShield || 0;
  var burstMul = sh.burst > 0 || sh.dbl === 2 ? 2 : 1;
  for (var ri = 0; ri < ACTION_ROLLS.length; ri++) {
    var roll = ACTION_ROLLS[ri][0];
    var a = sh.shield ? Math.max(1, roll - 1) : roll;
    var best = 0;
    if (sh.sword) {
      var mv = D > 0 ? Math.max(0, D - sh.free) : 1;   // actions paying the approach / the in-place strike
      if (D <= a + sh.free && mv <= a) {
        var ns = Math.floor((a - mv) / 2), p0 = botHitP(0, 0, def);
        var sw = k > 0 ? 0 : SWORD_DMG;
        best = sw + burstMul * (ns * p0 - botAbsorbed(ns, p0, Math.max(0, k - 1)));
      }
    }
    for (var m = 0; m <= a + sh.free; m++) {
      var d = D - m;
      if (d < 0 || (d === 0 && m > 0)) break;
      var shots = Math.floor((a - Math.max(0, m - sh.free)) / 2);
      if (shots < 1) { if (m >= sh.free) break; else continue; }
      var stay = (m === 0);
      var rangeV = 3 + (sh.weapon ? 1 : 0) + (sh.rng || 0) + (stay && sh.base === 'T' ? 1 : 0);
      if (d > rangeV) continue;
      var p = botHitP(d, (stay && sh.base === 'C') ? 1 : 0, def);
      // silver burst epic without a burst charge: only the first of `shots` doubles
      var mul = burstMul === 1 && sh.dbl === 1 ? (shots + 1) / shots : burstMul;
      var dmg = (1 + (stay && sh.base === 'G' ? 1 : 0)) * mul;
      var ev = dmg * (shots * p - botAbsorbed(shots, p, k));
      if (ev > best) best = ev;
    }
    total += best * ACTION_ROLLS[ri][1];
  }
  return total / 16;
}

// value multiplier of an epic over the profile's weight for the matching normal item
var BOT_EPIC_TIER = { silver: 1.0, gold: 1.6 };

// botEpicValue(w, ep, me) — value of taking epic ep ({cat, tier}); camo is valued like a shield,
// jump like a speed item, the sword by the profile's damage weight.
// Replacing a held epic costs half of the held one's value.
function botEpicValue(w, ep, me) {
  var c = Math.max(0.6, ep.cat === 'camo' ? w.items.shield : ep.cat === 'jump' ? w.items.speed :
                        ep.cat === 'sword' ? w.dmg : w.items[ep.cat] || 0);
  var v = c * (BOT_EPIC_TIER[ep.tier] || 1);
  if (me && me.epic) v -= 0.5 * botEpicValue(w, me.epic, null);
  return Math.max(0, v);
}

// botItemValue(w, type, me) — value of picking up `type` given our (simulated) state, 0 if useless.
// type is an item type string, or an epic { cat, tier } (see botEpicValue).
function botItemValue(w, type, me) {
  if (type && typeof type === 'object') return botEpicValue(w, type, me);
  if (type === 'heal')   return me.hp < MAX_HP ? w.items.heal * (1 + (MAX_HP - me.hp) * 0.5) : 0;
  if (type === 'weapon') return me.weapon ? 0 : w.items.weapon;
  if (type === 'burst')  return me.burst >= 9 ? 0 : w.items.burst * (me.burst === 0 ? 1 : 0.4);
  if (type === 'speed')  return w.items.speed;
  if (type === 'shield') return me.shield ? 0 : w.items.shield;
  if (type === 'mine')   return (me.mines || 0) >= MINE_CHARGES ? 0 : (w.items.mine || 0);
  return 0;
}

// botShots(...) — value of n shots from node xi with our stats `me`; picks the best primary target,
// spare shots after a kill go to the best other target. Returns { val, target, kill }.
function botShots(ctx, xi, n, me) {
  var res = { val: 0, target: -1, kill: 0 };
  if (n < 1) return res;
  var g = ctx.geo, w = ctx.w;
  var xb = g.base[xi];
  var mf = botEpicFx(me.epic);
  var rngX = 3 + (me.weapon ? 1 : 0) + mf.rng + (xb === 'T' ? 1 : 0);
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
    var weakMul = 1 + w.weak * Math.max(0, MAX_HP - tg.hp) / (MAX_HP - 1);   // clamp: the boss has HP > MAX_HP
    // spare-shot value: best single shot at someone else
    var spare = 0;
    for (var e2 = 0; e2 < ctx.enemies.length; e2++) {
      if (e2 === e1 || ps[e2] === 0) continue;
      var v2 = w.dmg * ps[e2] * baseDmg * (1 + w.weak * Math.max(0, MAX_HP - ctx.enemies[e2].hp) / (MAX_HP - 1)) *
               (ctx.enemies[e2].boss ? botBossUrge(ctx.state) : 1);
      if (ctx.enemies[e2].carrier) v2 *= RELAY_SHOT_MUL;   // relay: the primer carrier
      if (v2 > spare) spare = v2;
    }
    var dist = [{ hp: tg.hp, sh: tg.shield, bu: me.burst, pr: 1 }];
    var exp = 0, left = 0;
    for (var s = 0; s < n; s++) {
      var next = [];
      for (var q = 0; q < dist.length; q++) {
        var st = dist[q];
        if (st.hp <= 0) { left += st.pr; next.push(st); continue; }
        // burst epic doubles (gold: every shot, silver: the turn's first) without spending a charge
        var ed = mf.dbl === 2 || (mf.dbl === 1 && s === 0 && ctx.firstShot);
        var dm = baseDmg * (ed || st.bu > 0 ? 2 : 1);
        var nb = ed ? st.bu : st.bu > 0 ? st.bu - 1 : 0;
        // st.sh = hits the target can still absorb (normal shield + shield epic)
        if (st.sh) next.push({ hp: st.hp, sh: st.sh - 1, bu: nb, pr: st.pr * p });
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
    var hv = w.dmg * weakMul * exp * (tg.boss ? botBossUrge(ctx.state) : 1) + w.kill * kill;
    if (tg.carrier) hv *= RELAY_SHOT_MUL;   // relay: the primer carrier
    var val = hv + left * spare;
    if (val > res.val) { res.val = val; res.target = tg.pid; res.kill = kill; }
  }
  return res;
}

// Primer Relay bot values: a delivery on the walk (> 0.45 x the largest steps-left term, about 26), the winning
// one on top; a shot at / a strike on the carrier counts RELAY_SHOT_MUL times (dmg and kill value).
var RELAY_DELIVER_V = 12;
var RELAY_WIN_V = 50;
var RELAY_SHOT_MUL = 1.6;
var RELAY_PREPOS = 0.1;   // token not live: per step to the spot it goes live on

// botRelayCtx(state, pid, geo) -> null (not relay) | { pickup: i|null, carrier: pid|null, carrierAt: i|null,
// homeOf: [i x seats], spot: i, next: i, held, live, score } — node indices for the relay terms (pure).
// pickup = relayPickups (a free / dropped token); spot = the current spot, next = the other one; score = pid's.
function botRelayCtx(state, pid, geo) {
  var r = state.relay;
  if (state.mode !== 'relay' || !r) return null;
  var picks = relayPickups(state), spots = relaySpots(state.map), homeOf = [];
  for (var i = 0; i < state.players.length; i++) homeOf.push(geo.idx[state.players[i].home]);
  return { pickup: picks.length ? geo.idx[picks[0]] : null, carrier: r.carrier, homeOf: homeOf,
           carrierAt: r.carrier !== null ? geo.idx[state.players[r.carrier].node] : null,
           spot: geo.idx[spots[r.spot]], next: geo.idx[spots[1 - r.spot]], held: r.held, live: r.live,
           score: r.score[pid] };
}

// botRelayValue(ctx, yi, me) -> the relay term of ending on yi (replaces the versus 'far' term). me.carry: we carry
// the token after the walk; me.relayDone: we delivered it on the walk (the token goes live on the next spot).
//   carrying: -goal * D(y, my home) (doubled on the last turn before the hold limit resets it);
//   token free / dropped: -goal * (D(y, pickup) + D(pickup, my home)) (standing on it without visiting: +2, step off and back);
//   an enemy carries it: -chase * D(y, carrier) - guard * D(y, carrier's home);
//   not live (delivered this turn): -RELAY_PREPOS * D(y, the spot it goes live on).
function botRelayValue(ctx, yi, me) {
  var rc = ctx.relay, g = ctx.geo, n = g.n, wr = ctx.w.relay, home = rc.homeOf[ctx.pid];
  if (me.carry) {
    var mul = rc.carrier === ctx.pid && rc.held >= RELAY_HOLD - 1 ? 2 : 1;
    return -wr.goal * mul * g.D[yi * n + home];
  }
  if (me.relayDone) return -RELAY_PREPOS * g.D[yi * n + rc.next];
  if (rc.pickup !== null) {
    var dp = yi === rc.pickup ? 2 : g.D[yi * n + rc.pickup];
    return -wr.goal * (dp + g.D[rc.pickup * n + home]);
  }
  if (rc.carrier !== null && rc.carrier !== ctx.pid) {
    return -wr.chase * g.D[yi * n + rc.carrierAt] - wr.guard * g.D[yi * n + rc.homeOf[rc.carrier]];
  }
  if (!rc.live) return -RELAY_PREPOS * g.D[yi * n + rc.spot];
  return 0;
}

// botEndValue(ctx, yi, me, killed, killP, taken) — value of ending the turn on node yi:
// danger, next-turn opportunity, distance preference, base, nearby items (not the ones `taken` on the way).
function botEndValue(ctx, yi, me, killed, killP, taken) {
  var g = ctx.geo, w = ctx.w, st = ctx.state;
  var yb = g.base[yi];
  var mf = botEpicFx(me.epic);
  var def = (yb === 'A' ? 1 : 0) + mf.def;
  var shc = (me.shield ? 1 : 0) + mf.absorb;   // hits we can absorb
  var ekey = me.epic ? me.epic.cat + me.epic.tier : '';
  var hpEff = Math.max(1, me.hp);
  var danger = 0, opp = 0, nearest = 999, weakD = 999, weakHp = 99;
  for (var e = 0; e < ctx.enemies.length; e++) {
    var t = ctx.enemies[e];
    var alive = t.pid === killed ? 1 - killP : 1;
    var D = g.D[t.i * g.n + yi];
    if (D < nearest) nearest = D;
    if (t.hp < weakHp || (t.hp === weakHp && D < weakD)) { weakHp = t.hp; weakD = D; }
    if (t.boss) {
      // the boss walks its route and hits whoever it passes or stops next to, not just the nearest
      danger += alive * botBossDanger(st, g, yi, shc);
    } else if (t.zombie) {
      // a zombie goes for its nearest player: us only if we are nearer than every ally (ties: lower seat)
      if (D < t.allyD || (D === t.allyD && ctx.pid < t.allySeat)) danger += alive * botZombieDmg(D, shc, ctx.zDice, ctx.zCap, ctx.zPlus);
    } else {
      var key = e * 65536 + D * 256 + def * 16 + shc;
      var T = ctx.memo[key];
      if (T === undefined) { T = botExpDmg(t.sh, D, def, shc); ctx.memo[key] = T; }
      if (T > 0) {
        var Ta = Math.pow(T, BOT_ATTR);
        danger += alive * T * Ta / (Ta + t.others);
      }
    }
    // our own chances from here next turn (we stay on yi's base only if we do not move)
    var okey = 'o' + e + '_' + D + '_' + yb + '_' + (me.weapon ? 1 : 0) + (me.burst > 0 ? 1 : 0) + (me.shield ? 1 : 0) + ekey;
    var O = ctx.memo[okey];
    if (O === undefined) {
      O = botExpDmg({ weapon: me.weapon, burst: me.burst, shield: me.shield, free: ctx.nextFree + mf.free, base: yb,
                      rng: mf.rng, dbl: mf.dbl, sword: mf.sword }, D, t.def, t.shield);
      ctx.memo[okey] = O;
    }
    var ov = alive * O * (1 + w.weak * Math.max(0, MAX_HP - t.hp) / (MAX_HP - 1)) * (t.boss ? botBossUrge(st) : 1);
    if (ov > opp) opp = ov;
  }
  var score = -w.danger * danger * (1 + w.hurt * (MAX_HP - hpEff) / hpEff) + w.opp * opp;
  var myRange = 3 + (me.weapon ? 1 : 0) + mf.rng + (yb === 'T' ? 1 : 0);
  var pref = w.pref === 'range' ? myRange : w.pref === 'range+1' ? myRange + 1 : w.pref === 'weak' ? myRange : w.pref;
  var refD = w.pref === 'weak' ? weakD : nearest;
  if (refD < 999) {
    if (refD < pref) score -= w.close * (pref - refD);
    // engagement pressure grows with the round so bots never sit out of reach forever
    var far = w.far * (ctx.pve ? 1 : 1 + (st.round || 1) / BOT_PRESSURE);   // co-op / infection: the chasers come to us
    if (refD > pref && !ctx.relay) score -= far * (refD - pref);   // relay: botRelayValue replaces it
  }
  if (ctx.relay) score += botRelayValue(ctx, yi, me);
  if (ctx.bossMine && ctx.bossMine[yi]) score -= BOT_BOSS_ON_MINE;   // boss: our own route mine is inert while we stand on it (I2)
  if (yb) score += w.base[yb] || 0;
  // co-op / infection: stay near wounded allies (a chaser goes for the nearest player, so we may draw it off them)
  if (ctx.pve) {
    for (var al = 0; al < ctx.allies.length; al++) {
      var ally = ctx.allies[al];
      if (ally.hp < MAX_HP && g.D[yi * g.n + ally.i] <= BOT_COOP_ALLY_D) score += BOT_COOP_ALLY * (MAX_HP - ally.hp) / MAX_HP;
    }
  }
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

// co-op: value of ending within BOT_COOP_ALLY_D steps of a wounded ally, scaled by its missing HP share
var BOT_COOP_ALLY = 0.3;
var BOT_COOP_ALLY_D = 3;

// botZombieDmg(D, shc, dice, cap, plus) — expected damage a chaser D steps away does to us on its next go if
// we are its target: `dice` d4 (+ plus) steps, each one left after reaching us is a 1-damage attack, at most
// `cap` of them; shc hits are absorbed. Co-op zombies: (1, Infinity, 0) (the defaults); infection: the
// infected's dice (lone 2d4, pack 1d4+1) and INFECT_BITE_CAP.
function botZombieDmg(D, shc, dice, cap, plus) {
  dice = dice || 1;
  if (cap === undefined) cap = Infinity;
  plus = plus || 0;
  var cnt = [1];   // cnt[s] = ways to roll sum s with the dice so far
  for (var k = 0; k < dice; k++) {
    var nx = [];
    for (var s0 = 0; s0 < cnt.length; s0++) {
      if (!cnt[s0]) continue;
      for (var f = 1; f <= ZOMBIE_STEPS; f++) nx[s0 + f] = (nx[s0 + f] || 0) + cnt[s0];
    }
    cnt = nx;
  }
  var e = 0, tot = 0;
  for (var st = 0; st < cnt.length; st++) {
    if (!cnt[st]) continue;
    e += cnt[st] * Math.max(0, Math.min(cap, st + plus - D) - shc);
    tot += cnt[st];
  }
  return e / tot;
}

// botMineSpot(state, geo, ci, enemies) -> boolean — is node ci worth a mine: within BOT_MINE_ITEM_D steps of
// an item slot (others walk there) or within BOT_MINE_FOE_D steps of an enemy (it may come this way).
var BOT_MINE_ITEM_D = 2;
var BOT_MINE_FOE_D = 4;
// Co-op / infection: within BOT_MINE_FOE_D steps of a zombie / an infected only (they never walk to items).
// Boss variant: also the next BOT_BOSS_MINE_AHEAD route nodes ahead of the boss.
function botMineSpot(state, geo, ci, enemies) {
  var n = geo.n;
  var bz = isBoss(state) ? bossOf(state) : null;
  if (bz) {
    var bs = state.boss, rEnd = Math.min(bs.route.length - 1, bs.pos + BOT_BOSS_MINE_AHEAD);
    for (var r = bs.pos + 1; r <= rEnd; r++) if (geo.idx[bs.route[r]] === ci) return true;
  }
  var slots = state.mode === 'coop' || state.mode === 'infection' ? [] : state.map.itemIds || [];
  for (var i = 0; i < slots.length; i++) {
    var si = geo.idx[slots[i]];
    if (si !== undefined && geo.D[ci * n + si] <= BOT_MINE_ITEM_D) return true;
  }
  for (var e = 0; e < enemies.length; e++) if (geo.D[ci * n + enemies[e].i] <= BOT_MINE_FOE_D) return true;
  return false;
}

// --- boss variant bot terms ---
// BOT_BOSS_URGE: weight of damage on the boss (botShots dmg / spare, botEndValue opportunity, sword value),
// times 1 + pos / (route length - 1): it grows to double as the boss nears the 3' end. Plan value 2 (32 HP
// prototype: 1 → 47 % wins, 2 → 64 %, 3 → 70 % with 10 % wipes); on the shipping code (36 HP, exit check,
// mine-aware danger, spare fix) 2 gave 53.5 % wins (band 38–52), 1.5 gives 49.5 / 48.5 % (tools/coop-sim.js
// --boss --games 400, seeds 1000 / 90000); more urge buys wipes, not wins (2.5: 12.5 % wiped). BOT_BOSS_ON_MINE: penalty for ending on our
// own route mine (inert under us). Blocking plan (botBossBlock): the next BOT_BOSS_BLOCK_AHEAD route nodes,
// walks of at most BOT_BOSS_BLOCK_COST; botMineSpot also takes the next BOT_BOSS_MINE_AHEAD route nodes.
var BOT_BOSS_URGE = 1.5;
var BOT_BOSS_ON_MINE = 10;
var BOT_BOSS_BLOCK_AHEAD = 3;
var BOT_BOSS_BLOCK_COST = 3;
var BOT_BOSS_MINE_AHEAD = 8;

// botBossUrge(state) -> damage-value multiplier for the boss (1 outside the boss variant)
function botBossUrge(state) {
  var bs = state && state.boss;
  return bs ? BOT_BOSS_URGE * (1 + bs.pos / (bs.route.length - 1)) : 1;
}

// botBossDanger(state, geo, yi, shc) -> probability (over the BOSS_STEPS rolls) that the boss's next action
// hits a player on node yi: entered on the walk or within 1 bond of its stop, each walk cut at the first live
// mine (bossWalk, as bossAct). 0 with an absorb (shc > 0), with the boss stalled, or with no live boss.
function botBossDanger(state, geo, yi, shc) {
  var b = isBoss(state) ? bossOf(state) : null;
  if (!b || shc > 0 || state.boss.stall) return 0;
  var n = geo.n, hit = 0;
  for (var r = 1; r <= BOSS_STEPS; r++) {
    var wk = bossWalk(state, b.node, r).walked, h = geo.D[geo.idx[wk[wk.length - 1]] * n + yi] <= 1;
    for (var t = 1; t < wk.length && !h; t++) if (geo.idx[wk[t]] === yi) h = true;
    if (h) hit++;
  }
  return hit / BOSS_STEPS;
}

// botBossBlock(state, pid) -> { type: 'mine' } | { type: 'move', to } | null — the boss variant's blocking plan,
// checked first in botAction: a bot holding a mine (charge or mine epic) with no live mine on
// route[pos+1 .. pos+BOT_BOSS_BLOCK_AHEAD] (never the last node) plants on such a node: standing on one with
// >= 2 actions + free moves → mine; else walks to the nearest free one (cost <= BOT_BOSS_BLOCK_COST, cost + 2 <=
// budget, an action left for the mine). Either way only if a free node lies within the budget left after the
// mine (the bot must step off: an occupied mine is inert, I2; allies can block the way). Pure.
function botBossBlock(state, pid) {
  var b = isBoss(state) ? bossOf(state) : null, p = state.players[pid];
  if (!b || !p.alive || state.zphase || state.over !== null || state.actions < 1) return null;
  var ep = epicOf(state, pid);
  if (!((p.mines || 0) > 0 || (ep && ep.cat === 'mine' && ep.left > 0))) return null;
  var bs = state.boss, rEnd = Math.min(bs.route.length - 2, bs.pos + BOT_BOSS_BLOCK_AHEAD), ahead = [];
  for (var r = bs.pos + 1; r <= rEnd; r++) {
    if (mineAt(state, bs.route[r])) return null;
    ahead.push(bs.route[r]);
  }
  if (!ahead.length) return null;
  var free = state.freeMoves || 0, budget = state.actions + free;
  // a node free for us (our own current node frees up when we leave it) within `left` steps of `node`
  function exitOk(node, left) {
    if (left < 1) return false;
    var d = distances(state.map, node);
    for (var id in d) if (d[id] > 0 && d[id] <= left && (id === p.node || !occupied(state, id))) return true;
    return false;
  }
  if (ahead.indexOf(p.node) >= 0) {
    return budget >= 2 && canPlaceMine(state, pid) && exitOk(p.node, budget - 1) ? { type: 'mine' } : null;
  }
  var rr = reachable(state, pid), bestN = null, bestC = 99;
  for (var a = 0; a < ahead.length; a++) {
    var c = rr[ahead[a]];
    if (c === undefined || c > BOT_BOSS_BLOCK_COST || c + 2 > budget || c >= bestC) continue;
    if (state.actions - Math.max(0, c - free) < 1 || !exitOk(ahead[a], budget - c - 1)) continue;
    bestC = c; bestN = ahead[a];
  }
  return bestN ? { type: 'move', to: bestN } : null;
}

// botAction(state, pid) -> { type: 'shoot', target } | { type: 'move', to } | { type: 'jump', to } | { type: 'mine' }
//                        | { type: 'strike', target } | { type: 'end' }
// ('jump' only while holding an active jump epic; apply it with jump(state, pid, to); 'mine': placeMine(state, pid);
// 'strike': swordStrike(state, pid, target) on the shared node. A sword holder's 'move' may end on an enemy = strike.)
// Paths over the others' public mines are skipped; hidden (epic) mines of others are never read.
// Pure: decides only, does not modify state. Profile = state.players[pid].profile || 'hunter'.
function botAction(state, pid) {
  if (isInfected(state, pid)) return infectedBotAction(state, pid);
  var player = state.players[pid];
  var free = state.freeMoves || 0;
  if (state.over !== null || !player.alive) return { type: 'end' };
  if (state.actions < 1 && free < 1) return { type: 'end' };
  if (state.boss) {   // boss variant: mine the route just ahead of the boss first (botBossBlock)
    var blk = botBossBlock(state, pid);
    if (blk) return blk;
  }

  var w = BOT_WEIGHTS[player.profile] || BOT_WEIGHTS.hunter;
  var geo = botGeo(state.map);
  var n = geo.n;
  var ci = geo.idx[player.node];

  // enemies with their public stats (co-op: the zombies; players are allies, never targets;
  // teams: the other team, the living teammate is an ally)
  // infection (a human bot): the alive infected, zombie-style entries with their seat as pid; allies: the other humans
  var coop = state.mode === 'coop', infection = state.mode === 'infection', pve = coop || infection;
  var rc = botRelayCtx(state, pid, geo);   // relay only, else null
  var enemies = [], allies = [];
  if (infection) {
    var ix = [];
    for (var hi = 0; hi < state.players.length; hi++) {
      var hp0 = state.players[hi];
      if (hi === pid || !hp0.alive) continue;
      if (isInfected(state, hi)) ix.push(hi);
      else allies.push({ pid: hi, i: geo.idx[hp0.node], hp: hp0.hp });
    }
    for (var ii = 0; ii < ix.length; ii++) {
      var ip = state.players[ix[ii]], xi0 = geo.idx[ip.node], iAllyD = 999, iAllySeat = 99;
      for (var a1 = 0; a1 < allies.length; a1++) {
        var dI = geo.D[xi0 * n + allies[a1].i];
        if (dI < iAllyD) { iAllyD = dI; iAllySeat = allies[a1].pid; }
      }
      enemies.push({ pid: ix[ii], i: xi0, node: ip.node, hp: ip.hp, shield: 0, def: 0, zombie: true,
                     allyD: iAllyD, allySeat: iAllySeat, others: 0 });
    }
  }
  if (coop) {
    for (var ai = 0; ai < state.players.length; ai++) {
      var ap = state.players[ai];
      if (ai !== pid && ap.alive) allies.push({ pid: ai, i: geo.idx[ap.node], hp: ap.hp });
    }
    var zl = state.zombies || [];
    for (var zi = 0; zi < zl.length; zi++) {
      var zx = geo.idx[zl[zi].node], allyD = 999, allySeat = 99;
      for (var a0 = 0; a0 < allies.length; a0++) {
        var dA = geo.D[zx * n + allies[a0].i];
        if (dA < allyD) { allyD = dA; allySeat = allies[a0].pid; }
      }
      enemies.push({ pid: 'z' + zl[zi].id, i: zx, node: zl[zi].node, hp: zl[zi].hp, shield: 0, def: 0, zombie: true,
                     boss: !!zl[zi].boss, allyD: allyD, allySeat: allySeat, others: 0 });
    }
  }
  // others: every living player but me, in seat order (node index, def, shield) — the targets an enemy
  // can hit instead of me
  var others = [];
  for (var i = 0; i < state.players.length && !pve; i++) {
    var q = state.players[i];
    if (i === pid || !q.alive) continue;
    var f = 0;
    for (var s = 0; s < (q.speed || []).length; s++) if (q.speed[s] > 1) f++;
    var qi = geo.idx[q.node];
    var qf = botEpicFx(epicOf(state, i));
    var rec = { pid: i, i: qi, shield: (q.shield ? 1 : 0) + qf.absorb, def: (geo.base[qi] === 'A' ? 1 : 0) + qf.def };
    others.push(rec);
    if (sameTeam(state, pid, i)) { allies.push({ pid: i, i: qi, hp: q.hp }); continue; }
    // shield = hits it can absorb (normal + epic); def and its own shooting include its epic
    enemies.push({ pid: i, i: qi, hp: q.hp, shield: rec.shield, def: rec.def, carrier: !!rc && rc.carrier === i,
                   sh: { weapon: q.weapon, burst: q.burst, shield: q.shield, free: f + qf.free, base: geo.base[qi],
                         rng: qf.rng, dbl: qf.dbl, sword: qf.sword }, others: 0 });
  }
  // infection: all infected down, still collect / heal; relay: the others all knocked out, still race the token home
  if (enemies.length === 0 && !pve && !rc) return { type: 'end' };
  // each enemy's threat on every other living player not on its team (fixed this call) for threat
  // attribution: in FFA the other enemies, in teams my teammate (so a bot next to it shares the danger)
  for (var a = 0; a < enemies.length && !pve; a++) {
    var sum = 0;
    for (var b = 0; b < others.length; b++) {
      if (sameTeam(state, enemies[a].pid, others[b].pid)) continue;
      var Tb = botExpDmg(enemies[a].sh, geo.D[enemies[a].i * n + others[b].i], others[b].def, others[b].shield);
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
  var boardEpics = state.epics || [];
  for (var be = 0; be < boardEpics.length; be++) {
    var bep = boardEpics[be];
    // skip epics gone before our next turn (vanish in round landRound + EPIC_BOARD_ROUNDS)
    if (bep.landed && state.round + 1 < bep.landRound + EPIC_BOARD_ROUNDS && geo.idx[bep.node] !== undefined) itemNodes.push({ i: geo.idx[bep.node], type: { cat: bep.cat, tier: bep.tier } });
  }
  var dropList = state.drops || [];
  for (var dr = 0; dr < dropList.length; dr++) {
    if (geo.idx[dropList[dr].node] !== undefined) itemNodes.push({ i: geo.idx[dropList[dr].node], type: dropList[dr].type });
  }
  var ctx = { state: state, geo: geo, w: w, enemies: enemies, memo: {}, nextFree: myFree, itemNodes: itemNodes,
              firstShot: !(state.shots > 0), coop: coop, pve: pve, pid: pid, allies: allies, relay: rc,
              // the chasers' next go (botZombieDmg): co-op zombies 1d4 uncapped; the infected their dice, bite cap
              zDice: 1, zCap: Infinity, zPlus: 0, bossMine: null };
  if (coop && isBoss(state) && bossOf(state)) {
    // our own live mines on the route ahead of the boss (botEndValue: don't end on them)
    var bsr = state.boss;
    for (var br = bsr.pos + 1; br < bsr.route.length; br++) {
      var bm = mineAt(state, bsr.route[br]);
      if (bm && bm.owner === pid) (ctx.bossMine = ctx.bossMine || {})[geo.idx[bsr.route[br]]] = true;
    }
  }
  if (infection) {
    var pack = infectedCount(state) > 1;
    ctx.zDice = pack ? INFECT_PACK_DICE : INFECT_LONE_DICE;
    ctx.zPlus = pack ? INFECT_PACK_PLUS : 0;
    ctx.zCap = INFECT_BITE_CAP;
  }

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
  var myEp = epicOf(state, pid);
  var me0 = { hp: player.hp, weapon: player.weapon, burst: player.burst, shield: player.shield, mines: player.mines || 0,
              epic: myEp ? { cat: myEp.cat, tier: myEp.tier, left: myEp.left } : null,
              carry: !!rc && rc.carrier === pid, relayDone: false };
  // mines the bot can know about: the enemies' normal (public) ones. Hidden epic mines of others are
  // never looked at (no hidden info); own and teammates' mines never go off for us.
  var trap = {};
  var mlist = state.mines || [];
  for (var mi = 0; mi < mlist.length; mi++) {
    var mm = mlist[mi];
    if (!sameTeam(state, mm.owner, pid) && !mm.hidden && state.round < mm.until) trap[mm.node] = true;   // teammates' (co-op: all) mines spare us
  }

  // walk the path to `to`, simulating pickups; returns { me, items (value), taken (node index set), win }
  // (relay: carry / delivery as in the engine; win = the winning delivery, which ends the walk at home)
  // (null if the path crosses a known enemy mine: such plans are skipped)
  function walk(to) {
    var path = [];
    for (var x = to; x !== player.node; x = prev[x]) { if (trap[x]) return null; path.unshift(x); }
    return walkPath(path);
  }
  // simulate pickups on the nodes of `path` (a jump passes just its landing node)
  function walkPath(path) {
    var me = { hp: me0.hp, weapon: me0.weapon, burst: me0.burst, shield: me0.shield, mines: me0.mines, epic: me0.epic,
               carry: me0.carry, relayDone: false };
    var val = 0, taken = {}, win = false;
    for (var p = 0; p < path.length; p++) {
      if (rc && !me.relayDone) {
        var pi = geo.idx[path[p]];
        if (!me.carry && pi === rc.pickup) me.carry = true;
        if (me.carry && pi === rc.homeOf[pid]) {
          me.carry = false;
          me.relayDone = true;   // the token goes live on the next spot next turn: no second pickup on this walk
          val += RELAY_DELIVER_V;
          if (rc.score + 1 >= RELAY_WIN) { val += RELAY_WIN_V; win = true; break; }
        }
      }
      if (coop) {
        var dts = dropsAt(state, path[p]);
        for (var dq = 0; dq < dts.length; dq++) {
          var dv = botItemValue(w, dts[dq], me);
          if (dv <= 0) continue;
          val += dv;
          if (dts[dq] === 'heal') me.hp++;
          else if (dts[dq] === 'weapon') me.weapon = true;
          else if (dts[dq] === 'burst') me.burst = Math.min(9, me.burst + 3);
          else if (dts[dq] === 'shield') me.shield = true;
          else if (dts[dq] === 'mine') me.mines = MINE_CHARGES;
          taken[geo.idx[path[p]]] = true;
        }
      }
      var ep = epicAt(state, path[p]);
      if (ep) {
        val += botEpicValue(w, ep, me);
        me.epic = { cat: ep.cat, tier: ep.tier, left: ep.cat === 'shield' && ep.tier === 'silver' ? EPIC_SHIELD_HITS : null };
        taken[geo.idx[path[p]]] = true;
        continue;
      }
      var it = itemAt(state, path[p]);
      if (it === null) continue;
      var v = botItemValue(w, it, me);
      if (it === 'heal' && me.hp < MAX_HP) me.hp++;
      else if (it === 'weapon' && !me.weapon) me.weapon = true;
      else if (it === 'burst' && me.burst < 9) me.burst = Math.min(9, me.burst + 3);
      else if (it === 'speed') { /* free move: valued via botItemValue */ }
      else if (it === 'shield' && !me.shield) me.shield = true;
      else if (it === 'mine' && me.mines < MINE_CHARGES) me.mines = MINE_CHARGES;
      else continue;
      taken[geo.idx[path[p]]] = true;
      val += v;
    }
    return { me: me, items: val, taken: taken, win: win };
  }

  // spare = actions the plan leaves unused (a mine can take one of them for free)
  var best = { score: -Infinity, act: { type: 'end' }, spare: 0 };
  function consider(score, act, spare) {
    if (score > best.score + 1e-9) { best.score = score; best.act = act; best.spare = spare || 0; }
  }

  var maxShotsHere = Math.floor(state.actions / 2);
  // (b) shoot k times here, then move to Y (k = 0 with Y = here is "stay / end")
  for (var kk = maxShotsHere; kk >= 0; kk--) {
    var shot = botShots(ctx, ci, kk, me0);
    if (kk > 0 && shot.target < 0) continue;
    var left = state.actions - 2 * kk + free;
    var firstAct = kk > 0 ? { type: 'shoot', target: shot.target } : { type: 'end' };
    consider(shot.val + botEndValue(ctx, ci, me0, shot.target, shot.kill), firstAct, state.actions - 2 * kk);
    if (kk === 0) break;   // k = 0 moves are covered by plan (a)
    for (var yid in prev) {
      var yi = geo.idx[yid];
      var cy = geo.D[ci * n + yi];
      if (cy === 0 || cy > left || occ[yid]) continue;
      var wy = walk(yid);
      if (!wy || wy.win) continue;   // a winning delivery: plan (a) moves first
      consider(shot.val + wy.items + botEndValue(ctx, yi, wy.me, shot.target, shot.kill, wy.taken) - 0.01 * cy, firstAct,
               state.actions - 2 * kk - Math.max(0, cy - free));
    }
  }
  // (a) move to X, then shoot from X with what is left
  for (var xid in prev) {
    var xi = geo.idx[xid];
    var cx = geo.D[ci * n + xi];
    if (cx === 0 || cx > budget || occ[xid]) continue;
    var wx = walk(xid);
    if (!wx) continue;
    if (wx.win) { consider(wx.items - 0.01 * cx, { type: 'move', to: xid }); continue; }   // the game ends at home
    var actLeft = state.actions - Math.max(0, cx - free);
    var sx = botShots(ctx, xi, Math.floor(actLeft / 2), wx.me);
    consider(sx.val + wx.items + botEndValue(ctx, xi, wx.me, sx.target, sx.kill, wx.taken) - 0.01 * cx, { type: 'move', to: xid },
             actLeft - (sx.target !== -1 ? 2 * Math.floor(actLeft / 2) : 0));   // !== -1: zombie targets are 'z<id>'
  }
  // (c) jump epic: jump to J (1 action), then shoot from J with what is left (free moves not planned)
  var jts = me0.carry ? [] : jumpTargets(state, pid);   // relay: a jump would drop the token, a carrier never jumps
  for (var jt = 0; jt < jts.length; jt++) {
    var ji = geo.idx[jts[jt]];
    if (ji === undefined || trap[jts[jt]]) continue;
    var wj = walkPath([jts[jt]]);
    var sj = botShots(ctx, ji, Math.floor((state.actions - 1) / 2), wj.me);
    consider(sj.val + wj.items + botEndValue(ctx, ji, wj.me, sj.target, sj.kill, wj.taken) - 0.03, { type: 'jump', to: jts[jt] });
  }

  // (d) sword: strike the enemy on our node (1 action) or walk onto an enemy's node (strike move), then
  // shoot point-blank with what is left. The strike: SWORD_DMG, no roll; a shield only gets stripped.
  if (canStrikeNow(state, pid)) {
    var sbfs = null, stg = coop ? strikeTargets(state, pid) : null, seenS = {};
    for (var se = 0; se < enemies.length; se++) {
      var vic = enemies[se];
      var vnode = coop ? vic.node : state.players[vic.pid].node;
      var wv, cost, aLeft, sAct;
      // co-op: a strike hits the oldest zombie on the node (enemies are in id order)
      if (coop) { if (seenS[vnode]) continue; seenS[vnode] = true; }
      if (vnode === player.node) {
        if (state.actions < 1) continue;
        wv = walkPath([]); cost = 0; aLeft = state.actions - 1;
        sAct = { type: 'strike', target: vic.pid };
      } else {
        var sprev;
        if (coop) {
          cost = stg[vnode];
          if (cost === undefined) continue;
          sprev = prev;   // co-op strike moves take the shortest path (same BFS tree as shortestPath)
        } else {
          if (figuresAt(state, vnode, pid).length !== 1) continue;
          if (!sbfs) sbfs = strikeBfs(state, pid);
          cost = sbfs.dist[vnode];
          if (cost === undefined || cost > budget) continue;
          sprev = sbfs.prev;
        }
        var spath = [], crossed = false;
        // an epic on the way would replace the sword before the strike (move() stops there): no strike plan
        for (var sx2 = sprev[vnode]; sx2 !== player.node; sx2 = sprev[sx2]) { if (trap[sx2] || epicAt(state, sx2)) crossed = true; spath.unshift(sx2); }
        if (crossed) continue;
        wv = walkPath(spath);
        if (wv.win) continue;   // the move would end at home (winning delivery) before the strike: plan (a)
        aLeft = state.actions - Math.max(0, cost - free);
        sAct = { type: 'move', to: vnode };
      }
      var absorbs = vic.shield > 0;
      var sDmg = absorbs ? 0 : Math.min(SWORD_DMG, vic.hp);
      var sKill = !absorbs && vic.hp <= SWORD_DMG ? 1 : 0;
      var sVal = w.dmg * (1 + w.weak * Math.max(0, MAX_HP - vic.hp) / (MAX_HP - 1)) * (vic.boss ? botBossUrge(state) : 1) * sDmg + w.kill * sKill + (absorbs ? 0.3 * w.dmg : 0);
      if (vic.carrier) sVal *= RELAY_SHOT_MUL;   // relay: the primer carrier
      // point-blank follow-up shots with the victim as the strike left it
      var en2 = [];
      for (var e3 = 0; e3 < enemies.length; e3++) {
        var t3 = enemies[e3];
        if (t3 !== vic) en2.push(t3);
        else if (!sKill) en2.push({ pid: t3.pid, i: t3.i, hp: t3.hp - sDmg, shield: absorbs ? t3.shield - 1 : 0, def: t3.def, sh: t3.sh, others: t3.others,
                                    carrier: t3.carrier, boss: t3.boss });
      }
      var vi = geo.idx[vnode];
      var fs = botShots({ geo: geo, w: w, enemies: en2, firstShot: ctx.firstShot, state: state }, vi, Math.floor(aLeft / 2), wv.me);
      var kp = sKill || (fs.target === vic.pid ? fs.kill : 0);
      consider(sVal + fs.val + wv.items + botEndValue(ctx, vi, wv.me, vic.pid, kp, wv.taken) - 0.01 * cost, sAct, 0);
    }
  }

  var act = best.act;
  if (act.type === 'shoot' && !canShoot(state, pid, act.target)) return { type: 'end' };
  if (act.type === 'strike' && !canSwordStrike(state, pid, act.target)) return { type: 'end' };
  // the plan leaves an action unused: drop a mine here first if this node lies on likely paths
  // I2: in coop, a mine placed at the bot's own node won't trigger while the bot stays; only place it if the bot plans to move off
  // (infection: same, a chaser walking onto a mined node where we stand does not set it off)
  if (best.spare >= 1 && canPlaceMine(state, pid) && botMineSpot(state, geo, ci, enemies) && (!pve || best.act.type === 'move')) return { type: 'mine' };
  return act;
}

// infectedBotAction(state, pid) -> { type: 'bite', target } | { type: 'move', to } | { type: 'end' } — the infected
// bot (every profile; pure, deterministic; never reads mines): bite a human on its node while bites are left;
// else chase infectTarget (its own node skipped once the bites are used up): onto the target's node if it is
// in reach and a legal end, else the farthest node on the path within reach that is a legal end.
// Apply 'bite' with bite(state, pid, target).
function infectedBotAction(state, pid) {
  var p = state.players[pid];
  if (state.over !== null || !p.alive || state.actions < 1) return { type: 'end' };
  for (var t = 0; t < state.players.length; t++) if (canBite(state, pid, t)) return { type: 'bite', target: t };
  var tg = infectTarget(state, p.node, (state.bites || 0) >= INFECT_BITE_CAP ? p.node : null);
  if (!tg || !tg.path) return { type: 'end' };
  var r = reachable(state, pid), tnode = state.players[tg.pid].node;
  if (tg.dist <= state.actions && r[tnode] !== undefined) return { type: 'move', to: tnode };
  for (var k = Math.min(state.actions, tg.path.length - 1); k >= 1; k--) {
    if (r[tg.path[k]] !== undefined) return { type: 'move', to: tg.path[k] };
  }
  return { type: 'end' };
}
