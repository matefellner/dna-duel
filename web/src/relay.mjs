// relay.mjs — pure Primer Relay helpers for the multiplayer client (no DOM, no React), tested by test.js.
// The server's relay result is { mode: 'relay', score: [per seat], rounds, cap, draw }; it is only read in
// its own mode (as teams.mjs does for the other modes). win = RELAY_WIN (rules.js), passed in by the caller.

export const isRelayResult = r => !!r && r.mode === 'relay' && Array.isArray(r.score);

// Relay result: the server's room.result, else built from an over relay state (as server getResult).
export function relayResult(room, s, win) {
  const r = room && room.result;
  if (isRelayResult(r)) return r;
  if (!s || s.mode !== 'relay' || !s.relay || s.over === null || s.over === undefined) return null;
  const score = s.relay.score.slice();
  return { mode: 'relay', score, rounds: s.round, cap: !score.some(x => x >= win), draw: relayTop(score) === null };
}

// Seat with the unique top score, or null (tie).
function relayTop(score) {
  let top = -1, w = null;
  score.forEach((x, i) => { if (x > top) { top = x; w = i; } else if (x === top) w = null; });
  return w;
}

// The winning seat of a relay result (null on a draw).
export function relayWinner(res) {
  if (!isRelayResult(res) || res.draw) return null;
  return relayTop(res.score);
}

// End line { winner, key, n }: a draw → relay_end_draw (n = rounds); a round-cap win → relay_end_cap
// (n = rounds); else relay_end_win (n = the winner's deliveries).
export function relayOutcome(res) {
  if (!isRelayResult(res)) return null;
  const winner = relayWinner(res);
  if (winner === null) return { winner, key: 'relay_end_draw', n: res.rounds };
  if (res.cap) return { winner, key: 'relay_end_cap', n: res.rounds };
  return { winner, key: 'relay_end_win', n: res.score[winner] };
}

// End screen rows: seats by score (then seat), the winner marked.
export function relayRows(res) {
  if (!isRelayResult(res)) return [];
  const w = relayWinner(res);
  return res.score.map((score, pid) => ({ pid, score, won: pid === w }))
    .sort((a, b) => b.score - a.score || a.pid - b.pid);
}

// HUD: where the primer is now. spots = rules.relaySpots(map).
// kind 'carried' (node = the carrier's home), 'dropped' (node = where it lies), 'pending' (node = the spot it
// goes live on next turn) or 'spot'; next = the other spot; held = the carrier's own turn ends so far.
export function relayHud(s, spots) {
  const r = s && s.mode === 'relay' ? s.relay : null;
  if (!r || !spots) return null;
  const base = { carrier: r.carrier, next: spots[1 - r.spot], held: r.held || 0, score: r.score.slice() };
  if (r.carrier !== null && r.carrier !== undefined) {
    const p = s.players[r.carrier];
    return Object.assign(base, { kind: 'carried', node: p ? p.home : null });
  }
  if (r.at !== null && r.at !== undefined) return Object.assign(base, { kind: 'dropped', node: r.at });
  return Object.assign(base, { kind: r.live ? 'spot' : 'pending', node: spots[r.spot] });
}

// Hint key for seat me: carry it home / stop the carrier / pick it up (null for spectators).
export function relayHint(s, me) {
  const r = s && s.mode === 'relay' ? s.relay : null;
  if (!r || me < 0 || !s.players[me]) return null;
  if (r.carrier === me) return 'relay_hint_carry';
  if (r.carrier !== null && r.carrier !== undefined) return 'relay_hint_stop';
  return 'relay_hint_pick';
}
