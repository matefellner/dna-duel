// demoDriver.js — client-only demo game loop for the landing page.
// Source of truth for event shapes: server/game.js (mirror, do not import).
// Globals from /rules.js: newGame, makeRng, botAction, buildMap,
// reachable, shortestPath, itemAt, move, shoot, jump, placeMine, drainFx, endTurn, rollActions, PROFILES.
// Engine fx (epics, mines) are drained after every step and played like the server's events;
// hidden (epic) mines stay hidden, as for a spectator.

const G = globalThis;
const SEQ = 'ACTG';
const STEP_MS = 350;    // ms between bot actions
const PAUSE_MS = 3000;  // ms pause after game over before restarting

// startDemo(board, { onPlayers }) — start the demo loop.
// board: a createBoard() instance; it must already be mounted in the DOM.
// onPlayers(players, state): called after each game init with state.players (and the state), so the
//   caller can update a legend. Optional.
// Returns a cleanup function: call it on unmount.
export function startDemo(board, { onPlayers } = {}) {
  let cancelled = false;
  let currentTimeout = null;
  let visibilityResolve = null;

  function cleanup() {
    cancelled = true;
    if (currentTimeout) { clearTimeout(currentTimeout); currentTimeout = null; }
    document.removeEventListener('visibilitychange', handleVisibility);
    // Unblock any pending waitVisible
    if (visibilityResolve) { visibilityResolve(); visibilityResolve = null; }
  }

  function handleVisibility() {
    if (!document.hidden && visibilityResolve) {
      const r = visibilityResolve;
      visibilityResolve = null;
      r();
    }
  }
  document.addEventListener('visibilitychange', handleVisibility);

  async function waitVisible() {
    while (!cancelled && document.hidden) {
      await new Promise(r => { visibilityResolve = r; });
    }
  }

  async function wait(ms) {
    if (cancelled) return;
    await waitVisible();
    if (cancelled) return;
    await new Promise(r => { currentTimeout = setTimeout(() => { currentTimeout = null; r(); }, ms); });
    await waitVisible();
  }

  // Play the engine's fx records (mineHit / mineSet / epicLand animate; the rest is state only).
  async function playFx(state) {
    const fx = G.drainFx ? G.drainFx(state) : [];
    for (const ev of fx) {
      if (cancelled) return;
      if ((ev.type === 'mineSet' || ev.type === 'mineGone') && ev.hidden) continue;
      const victim = ev.type === 'mineHit' ? ev.pid : ev.type === 'swordHit' ? ev.target : -1;
      const e = victim >= 0 && !ev.shielded && !state.players[victim].alive ? Object.assign({}, ev, { kills: true }) : ev;
      await board.play(e);
    }
  }

  async function runGame(seed) {
    const rng = G.makeRng(seed);
    // 4 bot seats, one per profile position; newGame shuffles the profile pool
    const seatDefs = G.PROFILES.map((_, i) => ({ name: 'Bot ' + (i + 1), human: false }));
    const state = G.newGame(SEQ, rng, seatDefs);

    board.render(state, -1);
    if (onPlayers) onPlayers(state.players.slice(), state);
    if (cancelled) return;

    // Turn loop
    while (!cancelled && state.over === null) {
      await waitVisible();
      if (cancelled) return;

      const pid = state.turn;

      // Roll + emit 'turn' (fx first: epics land / expire at the turn change, as on the server)
      G.rollActions(state, rng);
      await playFx(state);
      if (cancelled) return;
      await board.play({ type: 'turn', pid, roll: state.lastRoll, actions: state.actions });
      if (cancelled) return;
      board.render(state, -1);

      // Bot step loop for this turn (mirrors server/game.js botStep)
      while (!cancelled && state.over === null) {
        await wait(STEP_MS);
        if (cancelled) return;

        const act = G.botAction(state, pid);
        let applied = false;

        if (act.type === 'move') {
          const path = Array.from(G.movePath(state, pid, act.to));   // a sword strike walks around figures
          const before = path.slice(1).map(id => ({
            id,
            item: G.itemAt(state, id),
            readyAt: state.items[id] ? state.items[id].readyAt : null
          }));
          if (G.move(state, pid, act.to)) {
            path.length = path.indexOf(state.players[pid].node) + 1;   // a mine stops the walk early
            const pickups = before
              .filter(b => b.item !== null && state.items[b.id].readyAt !== b.readyAt)
              .map(b => ({ id: b.id, item: b.item }));
            await board.play({ type: 'move', pid, path, pickups });
            if (cancelled) return;
            await playFx(state);
            if (cancelled) return;
            board.render(state, -1);
            applied = true;
          }
        } else if (act.type === 'jump') {
          const from = state.players[pid].node;
          const item = G.itemAt(state, act.to);
          const readyAt = state.items[act.to] ? state.items[act.to].readyAt : null;
          if (G.jump(state, pid, act.to)) {
            const pickups = item !== null && state.items[act.to].readyAt !== readyAt ? [{ id: act.to, item }] : [];
            await board.play({ type: 'jump', pid, from, to: act.to, pickups });
            if (cancelled) return;
            await playFx(state);
            if (cancelled) return;
            board.render(state, -1);
            applied = true;
          }
        } else if (act.type === 'strike') {
          if (G.swordStrike(state, pid, act.target)) {
            await playFx(state);
            if (cancelled) return;
            board.render(state, -1);
            applied = true;
          }
        } else if (act.type === 'mine') {
          if (G.placeMine(state, pid)) {
            await playFx(state);
            if (cancelled) return;
            board.render(state, -1);
            applied = true;
          }
        } else if (act.type === 'shoot') {
          const r = G.shoot(state, pid, act.target, rng);
          if (r) {
            await board.play({
              type: 'shot', pid, target: act.target,
              roll: r.roll, hit: r.hit, damage: r.damage, burst: r.burst, shielded: r.shielded,
              epicBurst: r.epicBurst, epicShield: r.epicShield
            });
            if (cancelled) return;
            await playFx(state);
            if (cancelled) return;
            board.render(state, -1);
            applied = true;
          }
        }

        if (state.over !== null) break;

        if (!applied) {
          // 'end' action or engine rejected → advance turn (mirrors game.js nextTurn)
          G.endTurn(state);
          break;
        }
      }
    }

    // Emit 'over' and final render
    if (!cancelled) {
      const winner = state.winner !== undefined ? state.winner : null;
      await board.play({ type: 'over', winner });
      if (cancelled) return;
      board.render(state, -1);
    }
  }

  async function loop() {
    let seed = Date.now();
    while (!cancelled) {
      await runGame(seed++);
      if (cancelled) return;
      await wait(PAUSE_MS);
    }
  }

  // Under prefers-reduced-motion: render one static board and stop
  const reduced = typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduced) {
    const rng = G.makeRng(1);
    const seatDefs = G.PROFILES.map((_, i) => ({ name: 'Bot ' + (i + 1), human: false }));
    const state = G.newGame(SEQ, rng, seatDefs);
    board.render(state, -1);
    if (onPlayers) onPlayers(state.players.slice(), state);
    // No loop, cleanup still removes the visibilitychange listener
  } else {
    loop();
  }

  return cleanup;
}
