// teams.mjs — pure result / team helpers for the multiplayer client (no DOM, no React), tested by test.js.
// Results from the server carry `mode` ('coop' | 'teams'); a result is only read in its own mode,
// so a Teams result shown after the host switched the rematch to Co-op never writes a co-op record.

export const isCoopResult = r => !!r && r.mode === 'coop' && typeof r.rounds === 'number';
export const isTeamsResult = r => !!r && r.mode === 'teams' && Array.isArray(r.teams);

// Co-op result: the server's (over event / room.result), else built from a co-op state's stats.
export function coopResult(room, s) {
  const r = room && room.result;
  if (r) return isCoopResult(r) ? r : null;
  if (!s || s.mode !== 'coop' || !s.stats) return null;
  const st = s.stats;
  return { rounds: st.roundsSurvived || 0, zombiesKilled: st.zombiesKilled || 0, kills: s.players.map((p, i) => (st.kills && st.kills[i]) || 0) };
}

// Teams result: the server's room.result, else built from an over teams state (before the room says ended).
export function teamsResult(room, s) {
  const r = room && room.result;
  if (isTeamsResult(r)) return r;
  if (!s || s.mode !== 'teams' || s.over === null || s.over === undefined) return null;
  return { mode: 'teams', winTeam: s.winTeam === 0 || s.winTeam === 1 ? s.winTeam : null, teams: s.players.map(p => p.team) };
}

// Outcome line for seat `seat` of the finished match (-1 / >= 4: not a match player): { key, n } with n the
// winning team's number (1 / 2). Read from result.teams, never from seat.team (that may change for the rematch).
export function teamOutcome(res, seat) {
  if (!isTeamsResult(res)) return null;
  if (res.winTeam !== 0 && res.winTeam !== 1) return { key: 'end_match_over', n: 0 };
  const n = res.winTeam + 1;
  const mine = seat >= 0 && seat < res.teams.length ? res.teams[seat] : undefined;
  if (mine !== 0 && mine !== 1) return { key: 'end_team_n_win', n };
  return { key: mine === res.winTeam ? 'end_team_win' : 'end_team_lose', n };
}

// Waiting room: the seats of the next match split into Team 1 / Team 2 (team !== 1 counts as team 0), each
// padded to 2 slots with null (= a bot). A group may hold more than 2 while players re-pair (over: start refused).
export function teamGroups(seats) {
  return [0, 1].map(team => {
    const mine = seats.filter(s => s && (team === 1 ? s.team === 1 : s.team !== 1));
    const padded = mine.slice();
    while (padded.length < 2) padded.push(null);
    return { team, seats: padded, mine: mine.some(s => s.you), over: mine.length > 2 };
  });
}
