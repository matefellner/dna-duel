// boss.mjs — pure Polymerase (boss raid) helpers for the multiplayer client (no DOM, no React), tested by test.js.
// A boss game is a co-op game: state.mode === 'coop' plus state.boss { route, id, pos, maxHp, enter, stall, outcome };
// the boss's live HP is on its zombie object (state.zombies, boss: true). The server's result is the co-op
// result plus round and boss { outcome, hp, maxHp, pos, len, dmg } (server/game.js getResult).

// Mode of a live game for badges / panels: the engine says 'coop', the client says 'boss'.
export const modeOf = s => (!s ? null : s.boss ? 'boss' : s.mode);

export const isBossResult = r => !!r && r.mode === 'coop' && !!r.boss && typeof r.boss.outcome !== 'undefined';

// The boss zombie of a state (or null before entry / after the kill).
export function bossZombie(s) {
  if (!s || !s.boss || s.boss.id === null || s.boss.id === undefined) return null;
  return (s.zombies || []).find(z => z.id === s.boss.id) || null;
}

// Boss result: the server's room.result, else built from an over boss state (as server getResult). hpPer = BOSS_HP_PER.
export function bossResult(room, s, hpPer) {
  const r = room && room.result;
  if (r) return isBossResult(r) ? r : null;
  if (!s || !s.boss || !s.stats || s.over === null || s.over === undefined) return null;
  const b = s.boss, st = s.stats;
  const living = s.players.filter(p => p.alive).length;
  const maxHp = b.maxHp > 0 ? b.maxHp : (hpPer || 9) * living;
  const bz = bossZombie(s);
  const hp = b.maxHp > 0 ? (bz ? bz.hp : 0) : maxHp;
  return {
    mode: 'coop', rounds: st.roundsSurvived || 0, zombiesKilled: st.zombiesKilled || 0,
    kills: s.players.map((p, i) => (st.kills && st.kills[i]) || 0),
    round: s.round,
    boss: { outcome: b.outcome, hp, maxHp, pos: b.pos, len: b.route ? b.route.length : 25,
      dmg: s.players.map((p, i) => (st.bossDmg && st.bossDmg[i]) || 0) }
  };
}

// End line { key, n, won }: killed → boss_end_killed (n = round); arrived → boss_end_arrived; else boss_end_wiped.
export function bossOutcome(res) {
  if (!isBossResult(res)) return null;
  const o = res.boss.outcome;
  if (o === 'killed') return { key: 'boss_end_killed', n: res.round, won: true };
  if (o === 'arrived') return { key: 'boss_end_arrived', n: res.round, won: false };
  return { key: 'boss_end_wiped', n: res.round, won: false };
}

// End screen rows: seats by boss damage (then kills, then seat).
export function bossRows(res) {
  if (!isBossResult(res)) return [];
  const dmg = res.boss.dmg || [];
  return (res.kills || dmg).map((_, pid) => ({ pid, dmg: dmg[pid] || 0, kills: (res.kills && res.kills[pid]) || 0 }))
    .sort((a, b) => b.dmg - a.dmg || b.kills - a.kills || a.pid - b.pid);
}

// HP bar cells: one cell per seg HP (the last one shorter if maxHp is not a multiple); fill 0..1 each.
export function bossCells(hp, maxHp, seg) {
  const out = [];
  if (!(maxHp > 0) || !(seg > 0)) return out;
  const h = Math.max(0, Math.min(hp, maxHp));
  for (let lo = 0; lo < maxHp; lo += seg) {
    const size = Math.min(seg, maxHp - lo);
    out.push({ size, fill: Math.max(0, Math.min(1, (h - lo) / size)) });
  }
  return out;
}

// Segments left (a cell with any HP in it counts).
export const bossSegsLeft = (hp, seg) => (hp > 0 && seg > 0 ? Math.ceil(hp / seg) : 0);

// HUD: null outside the boss variant. entered: the boss is on the board; before entry hp = maxHp =
// hpPer × living players (what it will enter with). last = the route's last index (the goal); progress 0..1.
// adds = living normal zombies.
export function bossHud(s, hpPer, seg, entryRound) {
  if (!s || !s.boss) return null;
  const b = s.boss;
  const z = bossZombie(s);
  const living = s.players.filter(p => p.alive).length;
  const entered = b.id !== null && b.id !== undefined && b.maxHp > 0;
  const maxHp = entered ? b.maxHp : (hpPer || 9) * living;
  const hp = entered ? (z ? Math.max(0, z.hp) : 0) : maxHp;
  const last = b.route ? b.route.length - 1 : 24;
  return {
    entered, hp, maxHp, pos: entered ? b.pos : 0, last, progress: entered && last > 0 ? b.pos / last : 0,
    stall: !!b.stall, enterRound: entryRound || 3, cells: bossCells(hp, maxHp, seg), segsLeft: bossSegsLeft(hp, seg),
    adds: (s.zombies || []).filter(q => !q.boss).length
  };
}
