// tools/legacy-bot.js — the pre-v4 bot, kept only as a sparring partner for tools/sim.js.
// The function text below is botAction from commit 66a49d0 (rules.js), renamed botActionLegacy.
// installLegacy(ctx) evaluates it inside a vm context that already holds the NEW rules.js,
// so the legacy bot plays with the current engine helpers (distances, reachable, hitChanceFrom...).
'use strict';
const vm = require('vm');

const SOURCE = String.raw`
function botActionLegacy(state, pid) {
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
`;

function installLegacy(ctx) {
  vm.runInContext(SOURCE, ctx, { filename: 'legacy-bot.js' });
  return ctx.botActionLegacy;
}

module.exports = { installLegacy, SOURCE };
