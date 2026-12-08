// Game.jsx — multiplayer game screen: board, side panel, event playback queue, end screen.
// The server is the only source of truth: clicks send intents (move / shoot / end) and the
// next `state` message decides. Engine globals from /rules.js are used for display only.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { subscribe, getSnapshot, send } from './net.js';
import Theme from './Theme.jsx';
import { createBoard, bonusList, describeNode, BASES, ITEMS, figColor, boltPath, chevronPath, crossPath, shieldPath } from './board.js';
import { openTutorial } from './tutorial.js';
import './game.css';

const G = globalThis;          // buildMap, baseAt (rules.js)
const MAX_QUEUE = 3;           // more queued states than this (background tab) → skip animations
const AUTO_END_MS = 450;       // nothing left to spend → end the turn, as index.html does
const LOG_MAX = 200;

// Inline SVG icon for the side panel (24×24 viewBox around 0,0) — index.html iconSvg as JSX.
function Icon({ type }) {
  const box = { viewBox: '-12 -12 24 24', 'aria-hidden': true };
  if (type === 'weapon') return (
    <svg {...box}>
      <circle r="10" fill="var(--weapon)" stroke="var(--p)" strokeWidth="1.6" />
      <circle r="4.5" fill="none" stroke="var(--p)" strokeWidth="2" />
      <path d={crossPath(0, 0, 0.9)} stroke="var(--p)" strokeWidth="2" />
    </svg>
  );
  if (type === 'burst') return <svg {...box}><path d={boltPath(0, 0, 1.15)} fill="var(--burst-dark)" /></svg>;
  if (type === 'speed') return (
    <svg {...box}>
      <path d={chevronPath(0, 0, 1.25)} fill="none" stroke="var(--speed-ink)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  if (type === 'shield') return (
    <svg {...box}>
      <path d={shieldPath(0, 0, 0.9)} fill="var(--shield-shine)" stroke="var(--shield-edge)" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
  return null;
}

// Own turn, input open: the single gate for clicks, „Kör vége” and auto-end.
function canActFor(s, me, blocked) {
  return !blocked && !!s && me >= 0 && s.over === null && s.turn === me &&
    !!s.players[me] && s.players[me].alive && !s.players[me].isBot;
}

function winnerTitle(winner, me, nameOf) {
  if (winner === null || winner === undefined) return 'A botok nyertek';
  if (winner === me) return 'Te nyertél';
  return nameOf(winner) + ' nyert';
}

export default function Game({ room, code, onLeave }) {
  const net = useSyncExternalStore(subscribe, getSnapshot);
  const me = room.seats.findIndex(s => s.you);
  const map = useMemo(() => G.buildMap(room.seq), [room.seq]);

  const [view, setView] = useState(null);        // { state, deadline } — what the board shows
  const [busy, setBusy] = useState(false);       // animations playing
  const [pending, setPending] = useState(false); // intent sent, waiting for the server
  const [tutOpen, setTutOpen] = useState(false);
  const [log, setLog] = useState([]);            // [{ text, cls, n }]
  const [die, setDie] = useState(null);          // { value, cap, n }
  const [errMsg, setErrMsg] = useState('');
  const [endHidden, setEndHidden] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const svgRef = useRef(null);
  const rulesBtnRef = useRef(null);
  const boardRef = useRef(null);
  const tutCloseRef = useRef(null);
  // Latest values for the long-lived closures (board callbacks, playback queue).
  const live = useRef({});
  live.current.room = room;
  live.current.me = me;
  live.current.tutOpen = tutOpen;

  function nameOf(pid, s) {
    const st = s || (view && view.state);
    const p = st && st.players[pid];
    return (p && p.name) || (room.seats[pid] && room.seats[pid].name) || String(pid + 1);
  }

  // ---------------------------------------------------------------- playback queue + board
  useEffect(() => {
    const L = live.current;
    let alive = true;
    let shown = null;          // state of the last applied message
    const queue = [];          // [{ msg, deadline }]
    let running = false;
    let lastMsg = null;
    let lastErr = getSnapshot().error;
    let autoEndTimer = null;
    let autoEndKey = '';
    let logN = 0, dieN = 0;
    L.busy = false;
    L.pending = false;

    const pn = (pid, s) => {
      if (pid === L.me) return 'Te';
      const p = s && s.players[pid];
      const seat = L.room.seats[pid];
      return (p && p.name) || (seat && seat.name) || String(pid + 1);
    };
    const canAct = () => canActFor(shown, L.me, L.busy || L.pending || L.tutOpen || L.room.status !== 'playing');

    function intent(obj) {
      if (!canAct()) return;
      clearTimeout(autoEndTimer);
      L.pending = true;
      setPending(true);
      board.refresh();
      if (!send(obj)) { L.pending = false; setPending(false); board.refresh(); }
    }
    L.intent = intent;
    // An input gate changed (tutorial, room status, seat, busy/pending): re-highlight, re-check auto-end.
    L.gateChanged = () => { board.refresh(); if (!running) maybeAutoEnd(); };

    const board = createBoard(svgRef.current, {
      seq: L.room.seq,
      name: pid => pn(pid, shown),
      canAct,
      onNode: id => intent({ t: 'move', to: id }),
      onFig: pid => intent({ t: 'shoot', target: pid })
    });
    boardRef.current = board;

    function pushLog(lines) {
      if (!lines.length) return;
      setLog(l => {
        const out = l.concat(lines.map(x => ({ text: x[0], cls: x[1] || '', n: ++logN })));
        return out.length > LOG_MAX ? out.slice(out.length - LOG_MAX) : out;
      });
    }
    function showDie(value, cap) { setDie({ value, cap, n: ++dieN }); }

    // Log lines + die caption for one event (wording as index.html translateLog / pushLog).
    function describe(ev, st) {
      const a = pn(ev.pid, st);
      if (ev.type === 'turn') {
        const p = st.players[ev.pid];
        const shield = (p && p.shield) || ev.actions < ev.roll;
        // Shield cost: the server already applied it; the UI only explains the difference.
        const rollTxt = !shield ? 'dobás ' + ev.actions
          : ev.actions < ev.roll ? 'dobás ' + ev.roll + ', pajzs −1 → ' + ev.actions + ' akció'
          : 'dobás ' + ev.roll + ', pajzs (min. 1) → ' + ev.actions + ' akció';
        pushLog([[(ev.pid === L.me ? 'Te köröd' : a + ' köre') + ': ' + rollTxt, 'sys']]);
        showDie(ev.roll, <>Kördobás: <b>{a}</b><br />{shield ? rollTxt : ev.actions + ' akció'}</>);
      } else if (ev.type === 'move') {
        const path = ev.path || [];
        const lines = [[a + ' → ' + describeNode(map, path[path.length - 1]) + ' (' + (path.length - 1) + ' lépés)']];
        (ev.pickups || []).forEach(pu => {
          if (ITEMS[pu.item]) lines.push([a + ': ' + ITEMS[pu.item].name + ' felvéve', 'sys']);
        });
        pushLog(lines);
      } else if (ev.type === 'shot') {
        const t = pn(ev.target, st);
        const lines = [[a + ' → ' + t + ': lövés, dobás ' + ev.roll + ' — ' +
          (ev.shielded ? 'TALÁLT, de a pajzs elnyelte (pajzs elveszett)' : ev.hit ? 'TALÁLT (−' + ev.damage + ')' : 'mellé') +
          (ev.burst ? ' [burst ×2]' : ''), ev.hit && !ev.shielded ? 'hit' : '']];
        if (ev.kills) lines.push([ev.target === L.me ? 'Kiestél.' : t + ' kiesett.', 'big']);
        pushLog(lines);
        showDie(ev.roll, <>Lövés: <b>{a} → {t}</b><br />
          {ev.shielded ? <>Talált, de a <b>pajzs</b> elnyelte</> : ev.hit ? 'Talált, −' + ev.damage + ' élet' : 'Mellé'}
          {ev.burst ? <> <b>(burst ×2)</b></> : null}</>);
      } else if (ev.type === 'timeout') {
        pushLog([[ev.pid === L.me ? 'Lejárt az időd, a köröd véget ért.' : a + ': lejárt az idő, a kör véget ért.', 'sys']]);
      } else if (ev.type === 'botTakeover') {
        pushLog([[ev.pid === L.me ? 'A helyedet egy bot vette át.' : a + ' helyét egy bot vette át.', 'sys']]);
      } else if (ev.type === 'humanBack') {
        pushLog([[ev.pid === L.me ? 'Visszatértél, újra te irányítasz.' : a + ' visszatért.', 'sys']]);
      } else if (ev.type === 'over') {
        const w = ev.winner;
        pushLog([['A játék véget ért: ' + (w === null || w === undefined ? 'a botok nyertek.'
          : w === L.me ? 'győzelem.' : pn(w, st) + ' nyert.'), 'big']]);
      }
    }

    // Mark the shot that eliminated a player (last unshielded hit on someone who died in this batch).
    function annotate(events, st, prev) {
      const lastHit = {};
      events.forEach((ev, i) => { if (ev.type === 'shot' && ev.hit && !ev.shielded) lastHit[ev.target] = i; });
      return events.map((ev, i) => (ev.type === 'shot' && lastHit[ev.target] === i && prev &&
        prev.players[ev.target] && prev.players[ev.target].alive &&
        st.players[ev.target] && !st.players[ev.target].alive) ? Object.assign({}, ev, { kills: true }) : ev);
    }

    function apply(item) {
      const st = item.msg.state;
      const fresh = shown && shown.over !== null && st.over === null;   // host started a new match
      if (!shown || fresh) {
        setEndHidden(false);
        if (fresh) { setLog([]); setDie(null); }
        if (st.round === 1 && st.over === null) pushLog([['Új meccs. Te vagy a „Te” feliratú figura.', 'sys']]);
      }
      return fresh;
    }

    async function pump() {
      if (running) return;
      running = true;
      L.busy = true;
      setBusy(true);
      board.refresh();
      let item = null;   // message being played (fallback target if playback throws)
      try {
        while (alive && queue.length) {
          item = queue.shift();
          const st = item.msg.state;
          const prev = shown;
          const fresh = apply(item);
          const events = annotate(Array.isArray(item.msg.events) ? item.msg.events : [], st, fresh ? null : prev);
          if (!prev || fresh) board.render(st, L.me);   // nothing on the board to animate from yet
          for (const ev of events) {
            if (!alive) return;
            describe(ev, st);
            // Short-circuit: with a backlog (background tab, slow frames) only log, don't animate.
            if (prev && !fresh && queue.length < MAX_QUEUE) await board.play(ev);
          }
          if (!alive) return;
          shown = st;
          board.render(st, L.me);
          setView({ state: st, deadline: item.deadline });
        }
      } catch (e) {
        console.error('DNA Duel: state playback failed', e);   // never leave the input locked
        const last = queue.length ? queue[queue.length - 1] : item;   // newest known state
        queue.length = 0;
        if (alive && last) {
          shown = last.msg.state;
          setView({ state: shown, deadline: last.deadline });
          try { board.render(shown, L.me); } catch (e2) { console.error('DNA Duel: render failed', e2); }
        }
      } finally {
        running = false;
        if (alive) {
          L.busy = false;
          setBusy(false);
          board.refresh();
          maybeAutoEnd();
        }
      }
    }

    // Own turn with no actions and no free moves left: hand over automatically (as index.html).
    function maybeAutoEnd() {
      clearTimeout(autoEndTimer);
      const s = shown;
      if (!canAct() || s.actions > 0 || (s.freeMoves || 0) > 0) return;   // canAct() implies s is set
      const key = s.round + ':' + s.turn;
      if (key === autoEndKey) return;
      autoEndTimer = setTimeout(() => {
        if (!alive || !canAct() || shown !== s) return;
        autoEndKey = key;
        intent({ t: 'end' });
      }, AUTO_END_MS);
    }

    function enqueue(msg) {
      if (!msg || !msg.state || !Array.isArray(msg.state.players)) return;
      clearTimeout(autoEndTimer);
      queue.push({ msg, deadline: typeof msg.turnMs === 'number' ? Date.now() + msg.turnMs : null });
      if (L.pending) { L.pending = false; setPending(false); }
      setErrMsg('');
      pump();
    }

    // Every `state` message, in order (the React snapshot alone could coalesce two of them).
    const unsub = subscribe(store => {
      if (store.gameState && store.gameState !== lastMsg) { lastMsg = store.gameState; enqueue(lastMsg); }
      if (store.error !== lastErr) {
        lastErr = store.error;
        if (store.error) {
          if (store.error.code !== 'replaced') setErrMsg(store.error.msg || '');
          if (L.pending) { L.pending = false; setPending(false); board.refresh(); }
        }
      }
    });
    setLog([]);
    setDie(null);
    setView(null);
    const init = getSnapshot().gameState;
    if (init) { lastMsg = init; enqueue(init); }

    return () => {
      alive = false;
      clearTimeout(autoEndTimer);
      unsub();
      board.destroy();
      boardRef.current = null;
      L.intent = null;
      L.gateChanged = null;
    };
  }, [map]);

  // Re-evaluate highlights whenever an input gate changes (tutorial, room status, seat).
  useEffect(() => { if (live.current.gateChanged) live.current.gateChanged(); }, [tutOpen, room.status, me, busy, pending]);

  // Turn countdown: ticks only while a human turn has a deadline.
  const deadline = view && view.state.over === null ? view.deadline : null;
  useEffect(() => {
    if (deadline === null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [deadline]);

  // Tutorial: closed on unmount.
  useEffect(() => () => { if (tutCloseRef.current) tutCloseRef.current(); }, []);
  function openRules() {
    if (boardRef.current) boardRef.current.clearHover();
    setTutOpen(true);
    live.current.tutOpen = true;
    tutCloseRef.current = openTutorial(rulesBtnRef.current, () => {
      tutCloseRef.current = null;
      live.current.tutOpen = false;
      setTutOpen(false);
    });
  }

  // ---------------------------------------------------------------- derived view
  const s = view ? Object.assign({}, view.state, { map }) : null;
  const myTurnOpen = canActFor(s, me, busy || pending || tutOpen || room.status !== 'playing');
  const pname = pid => (pid === me ? 'Te' : nameOf(pid));
  const isOver = room.status === 'ended' || (s && s.over !== null);
  const winner = room.status === 'ended' ? room.winner : (s && s.winner !== undefined ? s.winner : null);
  const isHost = me >= 0 && room.hostSeat === me;
  const endTitle = isOver ? winnerTitle(winner, me, pid => nameOf(pid)) : '';
  const showEnd = isOver && !busy && !endHidden;
  const meDead = s && me >= 0 && s.players[me] && !s.players[me].alive;
  // Ended room: who holds a seat in the next match (newcomers sit after the 4 match seats).
  const nextLine = room.status === 'ended'
    ? 'Következő meccs: ' + room.seats.filter(x => x.next).map(x => (x.you ? 'te' : x.name)).join(', ')
      + (room.seats.filter(x => x.next).length < 4 ? ' + botok' : '') + '.'
    : '';

  let status = '';
  if (s) {
    if (isOver) status = endTitle + '.';
    else if (s.turn === me) status = myTurnOpen ? 'Te következel — lépj vagy lőj.' : 'Te következel…';
    else status = nameOf(s.turn) + ' köre…';
  }
  const secs = deadline !== null ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
  const timerMine = s && s.turn === me;

  function newMatch() { send({ t: 'start' }); }
  function endTurn() { if (live.current.intent) live.current.intent({ t: 'end' }); }

  return (
    <div className="page game-page">
      <header>
        <h1>DNS-párbaj <small>{code}</small></h1>
        <div className="hdr-right">
          <button type="button" className="rules-btn" ref={rulesBtnRef} aria-haspopup="dialog" onClick={openRules}>Szabályok</button>
          <Theme />
          <button type="button" className="btn btn-secondary btn-sm" onClick={onLeave}>Kilépés</button>
        </div>
      </header>
      <main className="game-main">
        <div className={'board-wrap' + (busy ? ' busy' : '')}>
          <svg ref={svgRef} className="board-svg" xmlns="http://www.w3.org/2000/svg" aria-label="Játéktábla" />
          {!s && <p className="muted board-wait">Játék betöltése…</p>}
        </div>
        <aside className="game-aside">
          <div className="status" role="status">{status}</div>
          {meDead && !isOver && <div className="meta">Kiestél — nézőként követed a meccset.</div>}
          {secs !== null && (
            <div className={'timer' + (timerMine ? ' mine' : '') + (secs <= 10 ? ' low' : '')}>
              {timerMine ? 'Hátralévő időd: ' : nameOf(s.turn) + ' ideje: '}<b>{secs} mp</b>
            </div>
          )}
          <div className="row">
            <div className={'die' + (die ? ' pop' : '')} key={die ? die.n : 0}>{die ? die.value : '–'}</div>
            <div className="die-cap">{die ? die.cap : 'Még nem volt dobás.'}</div>
          </div>
          {s && (
            <div className="row between">
              <div className="actions">Akciók: <b>{s.actions}</b>
                <span className="pips">
                  {Array.from({ length: 6 }, (_, i) => <i key={i} className={i < s.actions ? 'on' : ''} />)}
                  {Array.from({ length: s.freeMoves || 0 }, (_, i) => <i key={'f' + i} className="free" title="ingyen lépés" />)}
                </span>
                <span className="free-txt">{s.freeMoves > 0 ? '+' + s.freeMoves + ' ingyen lépés' : ''}</span>
              </div>
              <div className="round">Kör: <b>{s.round}</b></div>
            </div>
          )}
          {s && (
            <ul className="players">
              {s.players.map(p => {
                const seat = room.seats[p.id];
                const active = p.alive && s.over === null && s.turn === p.id;
                const b = p.alive ? G.baseAt(s, p.id) : null;
                const extras = [];
                if (b) extras.push(BASES[b].bonus + ': ' + BASES[b].eff);
                if (!p.alive) extras.push('kiesett');
                const chips = bonusList(s, p);
                const h = Math.max(0, p.hp);
                return (
                  <li key={p.id} className={!p.alive ? 'dead' : active ? 'active' : ''}>
                    <span className="chip" style={{ background: figColor(p.id) }}>{p.id === me ? 'Te' : p.id + 1}</span>
                    <div>
                      <div>
                        {pname(p.id)}
                        {p.id === me && p.name ? <span className="meta"> ({p.name})</span> : null}
                        {p.human && p.isBot ? <span className="meta"> (bot)</span> : null}
                        {p.human && !p.isBot && seat && !seat.connected ? <span className="meta"> (kapcsolódik…)</span> : null}
                      </div>
                      <div className="bonuses">
                        {chips.map(x => (
                          <span key={x.type} className={'bchip bchip-' + x.type} title={x.title}><Icon type={x.type} />{x.chip}</span>
                        ))}
                        {extras.length ? <span className="meta">{extras.join(' · ')}</span> : null}
                        {!chips.length && !extras.length ? <span className="meta">{' '}</span> : null}
                      </div>
                    </div>
                    <span className="hp" title={h + ' élet'}>{'♥'.repeat(h)}<span className="empty">{'♥'.repeat(Math.max(0, 4 - h))}</span></span>
                  </li>
                );
              })}
            </ul>
          )}
          {errMsg && <p className="field-error" role="alert">{errMsg}</p>}
          {isOver && endHidden && (
            <div className="end-banner">
              <b>{endTitle}</b>
              {isHost ? <button type="button" className="btn btn-primary btn-sm" onClick={newMatch}>Új meccs</button>
                : <span className="meta">A házigazda indíthat új meccset.</span>}
              {nextLine && <span className="meta">{nextLine}</span>}
            </div>
          )}
          <div className="buttons">
            <button type="button" disabled={!myTurnOpen} onClick={endTurn}>Kör vége</button>
          </div>
          <div className="log-title">Eseménynapló</div>
          <ul className="log">
            {log.slice().reverse().map(x => <li key={x.n} className={x.cls}>{x.text}</li>)}
          </ul>
        </aside>
      </main>
      {showEnd && (
        <div className="overlay show" role="dialog" aria-modal="true" aria-labelledby="ov-title">
          <div className="card">
            <h2 id="ov-title">{endTitle}</h2>
            <p>{meDead ? 'Kiestél.' : 'Vége a meccsnek.'} {s ? s.round + '. kör.' : ''}</p>
            <div className="ov-buttons">
              {isHost && <button type="button" onClick={newMatch}>Új meccs</button>}
              <button type="button" className="secondary" onClick={() => setEndHidden(true)}>Vissza a szobába</button>
              <button type="button" className="secondary" onClick={onLeave}>Kilépés</button>
            </div>
            {!isHost && <p className="ov-hint">Új meccset a házigazda indíthat.</p>}
            {nextLine && <p className="ov-hint">{nextLine}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
