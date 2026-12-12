// teams.mjs — pure result / team helpers for the multiplayer client (no DOM, no React), tested by test.js.
// Results from the server carry `mode` ('coop' | 'teams' | 'infection'); a result is only read in its own mode,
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

// ---- infection (asymmetric: humans TEAM 0 vs infected TEAM 1; the faction is players[i].team / result.teams,
// never room seat.team, which is the Teams-mode pick)
export const isInfectionResult = r => !!r && r.mode === 'infection' && Array.isArray(r.won) && Array.isArray(r.teams);

// Infection result: the server's room.result, else built from an over infection state (as server getResult).
export function infectionResult(room, s) {
  const r = room && room.result;
  if (isInfectionResult(r)) return r;
  if (!s || s.mode !== 'infection' || s.over === null || s.over === undefined || !s.stats) return null;
  const st = s.stats, per = o => s.players.map(p => (o && o[p.id]) || 0);
  const teams = s.players.map(p => p.team);
  return {
    mode: 'infection', winTeam: s.winTeam === 0 || s.winTeam === 1 ? s.winTeam : null, rounds: st.roundsSurvived || 0,
    firstInfected: st.firstInfected, lastVictim: st.lastVictim === undefined ? null : st.lastVictim,
    // rules.infectWon: humans won → the seats still human; infection won → every infected but the last victim
    won: teams.map((tm, i) => s.winTeam === 0 ? tm === 0 : s.winTeam === 1 && tm === 1 && i !== st.lastVictim),
    teams, infectedAt: s.players.map(p => (st.infectedAt && st.infectedAt[p.id] != null ? st.infectedAt[p.id] : null)),
    kills: per(st.kills), bites: per(st.bites)
  };
}

// End title { key, n } plus the personal line key for match seat `seat` (null for spectators / newcomers):
// humans win → n = rounds survived; infection wins → n = the round of the final bite.
export function infectionOutcome(res, seat) {
  if (!isInfectionResult(res)) return null;
  const lv = res.lastVictim, at = Array.isArray(res.infectedAt) && lv !== null && lv !== undefined ? res.infectedAt[lv] : null;
  const title = res.winTeam === 0 ? { key: 'inf_end_humans', n: res.rounds } : { key: 'inf_end_infected', n: at != null ? at : (res.rounds || 0) + 1 };
  const you = seat >= 0 && seat < res.won.length ? (res.won[seat] ? 'inf_end_you_won' : 'inf_end_you_lost') : null;
  return Object.assign(title, { you });
}

// End screen rows, ranked by rounds survived as a human (then seat): never infected → res.rounds,
// converted in round r → r - 1 (the first infected: 0).
export function infectionRows(res) {
  if (!isInfectionResult(res)) return [];
  return res.teams.map((team, pid) => {
    const at = res.infectedAt && res.infectedAt[pid] != null ? res.infectedAt[pid] : null;
    return { pid, team, infectedAt: at, survived: at === null ? res.rounds : Math.max(0, at - 1),
      kills: (res.kills && res.kills[pid]) || 0, bites: (res.bites && res.bites[pid]) || 0, won: !!res.won[pid], first: pid === res.firstInfected };
  }).sort((a, b) => b.survived - a.survived || a.pid - b.pid);
}
