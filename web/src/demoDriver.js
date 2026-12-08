// demoDriver.js — client-only demo game loop for the landing page.
// Source of truth for event shapes: server/game.js (mirror, do not import).
// Globals from /rules.js: newGame, makeRng, botAction, buildMap,
// reachable, shortestPath, itemAt, move, shoot, endTurn, rollActions, PROFILES.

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

      // Roll + emit 'turn'
      G.rollActions(state, rng);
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
          const path = Array.from(G.shortestPath(state.map, state.players[pid].node, act.to));
          const before = path.slice(1).map(id => ({
            id,
            item: G.itemAt(state, id),
            readyAt: state.items[id] ? state.items[id].readyAt : null
          }));
          if (G.move(state, pid, act.to)) {
            const pickups = before
              .filter(b => b.item !== null && state.items[b.id].readyAt !== b.readyAt)
              .map(b => ({ id: b.id, item: b.item }));
            await board.play({ type: 'move', pid, path, pickups });
            if (cancelled) return;
            board.render(state, -1);
            applied = true;
          }
        } else if (act.type === 'shoot') {
          const r = G.shoot(state, pid, act.target, rng);
          if (r) {
            await board.play({
              type: 'shot', pid, target: act.target,
              roll: r.roll, hit: r.hit, damage: r.damage, burst: r.burst, shielded: r.shielded
            });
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
