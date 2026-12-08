// Game.jsx — multiplayer game screen: board, side panel, event playback queue, end screen.
// The server is the only source of truth: clicks send intents (move / shoot / end) and the
// next `state` message decides. Engine globals from /rules.js are used for display only.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { subscribe, getSnapshot, send } from './net.js';
import Theme, { LangSwitch } from './Theme.jsx';
import { createBoard, bonusList, describeNode, BASES, ITEMS, figColor, boltPath, chevronPath, crossPath, shieldPath } from './board.js';
import { openTutorial } from './tutorial.js';
import { useLang } from './i18n.js';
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

// Shared display-name logic: profile name for pure bots, name+(bot) for taken-over seats.
function displayName(p, seat, pid, me, t) {
  if (pid === me) return t('you');
  if (p && p.human === false) return t('profile_' + p.profile);
  if (p && p.human && p.isBot) return ((p.name) || (seat && seat.name) || String(pid + 1)) + t('bot_tag');
  return (p && p.name) || (seat && seat.name) || String(pid + 1);
}

// Own turn, input open: the single gate for clicks, end-turn and auto-end.
function canActFor(s, me, blocked) {
  return !blocked && !!s && me >= 0 && s.over === null && s.turn === me &&
    !!s.players[me] && s.players[me].alive && !s.players[me].isBot;
}

// Render a structured log entry to HTML string.
function renderLogEntry(entry, t, map) {
  const tr = t || (k => k);
  const { tag, data } = entry;
  if (tag === 'turn') {
    const { pnName, roll, actions, shield } = data;
    const rollTxt = !shield
      ? tr('log_roll_plain', { n: actions })
      : actions < roll
        ? tr('log_roll_shield_reduced', { roll, n: actions })
        : tr('log_roll_shield_min', { roll, n: actions });
    return data.isMe
      ? tr('log_turn_you', { rollTxt })
      : tr('log_turn_bot', { name: pnName, rollTxt });
  }
  if (tag === 'move') {
    const { pnName, destId, cost, pickups } = data;
    const dest = describeNode(map, destId, tr);
    return tr('log_move', { name: pnName, node: dest, cost });
  }
  if (tag === 'pickup') {
    const { pnName, item } = data;
    return tr('log_pickup', { name: pnName, item: tr('item_' + item + '_name') });
  }
  if (tag === 'shot') {
    const { who, target, roll, hit, shielded, damage, burst } = data;
    const outcome = shielded
      ? tr('log_shot_shielded_outcome')
      : hit
        ? tr('log_shot_hit_outcome', { dmg: damage, burst: burst ? tr('log_burst_suffix') : '' })
        : tr('log_shot_miss_outcome');
    return tr('log_shot_mp', { who, target, roll, outcome });
  }
  if (tag === 'elim') {
    return data.isMe ? tr('log_elim_you') : tr('log_elim_bot', { name: data.name });
  }
  if (tag === 'timeout') {
    return data.isMe ? tr('log_timeout_you') : tr('log_timeout', { name: data.name });
  }
  if (tag === 'takeover') {
    return data.isMe ? tr('log_takeover_you') : tr('log_takeover', { name: data.name });
  }
  if (tag === 'humanBack') {
    return data.isMe ? tr('log_humanback_you') : tr('log_humanback', { name: data.name });
  }
  if (tag === 'over') {
    const { winner, me: myId, winnerName } = data;
    if (winner === null || winner === undefined) return tr('log_over_bots');
    if (winner === myId) return tr('log_over_you');
    return tr('log_over_other', { name: winnerName });
  }
  if (tag === 'newmatch') {
    return tr('log_newmatch_mp', { you: tr('you') });
  }
  return data.text || '';
}

export default function Game({ room, code, onLeave }) {
  const net = useSyncExternalStore(subscribe, getSnapshot);
  const [lang, , t] = useLang();
  const me = room.seats.findIndex(s => s.you);
  const map = useMemo(() => G.buildMap(room.seq), [room.seq]);

  const [view, setView] = useState(null);        // { state, deadline } — what the board shows
  const [busy, setBusy] = useState(false);       // animations playing
  const [pending, setPending] = useState(false); // intent sent, waiting for the server
  const [tutOpen, setTutOpen] = useState(false);
  const [log, setLog] = useState([]);            // [{ tag, data, cls, n }]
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
  live.current.t = t;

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

    const tr = () => L.t || (k => k);
    const pn = (pid, s) => displayName(s && s.players[pid], L.room.seats[pid], pid, L.me, tr());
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
      t: L.t,
      seq: L.room.seq,
      name: pid => pn(pid, shown),
      canAct,
      onNode: id => intent({ t: 'move', to: id }),
      onFig: pid => intent({ t: 'shoot', target: pid })
    });
    boardRef.current = board;

    function pushLog(entries) {
      if (!entries.length) return;
      setLog(l => {
        const out = l.concat(entries.map(e => ({ ...e, n: ++logN })));
        return out.length > LOG_MAX ? out.slice(out.length - LOG_MAX) : out;
      });
    }
    function showDie(value, cap) { setDie({ value, cap, n: ++dieN }); }

    // Log lines + die caption for one event (using structured entries for re-translation).
    function describe(ev, st) {
      const a = pn(ev.pid, st);
      const tFn = tr();
      if (ev.type === 'turn') {
        const p = st.players[ev.pid];
        const shield = (p && p.shield) || ev.actions < ev.roll;
        pushLog([{ tag: 'turn', data: { pnName: a, roll: ev.roll, actions: ev.actions, shield, isMe: ev.pid === L.me }, cls: 'sys' }]);
        const rollTxt = !shield ? tFn('log_roll_plain', { n: ev.actions })
          : ev.actions < ev.roll ? tFn('log_roll_shield_reduced', { roll: ev.roll, n: ev.actions })
          : tFn('log_roll_shield_min', { roll: ev.roll, n: ev.actions });
        showDie(ev.roll, <>{ev.pid === L.me ? tFn('log_turn_you', { rollTxt }) : tFn('log_turn_bot', { name: a, rollTxt })}<br />{rollTxt}</>);
      } else if (ev.type === 'move') {
        const path = ev.path || [];
        const destId = path[path.length - 1];
        const cost = path.length - 1;
        pushLog([{ tag: 'move', data: { pnName: a, destId, cost }, cls: '' }]);
        (ev.pickups || []).forEach(pu => {
          if (ITEMS[pu.item]) pushLog([{ tag: 'pickup', data: { pnName: a, item: pu.item }, cls: 'sys' }]);
        });
      } else if (ev.type === 'shot') {
        const tgt = pn(ev.target, st);
        const hitEntry = { tag: 'shot', data: { who: a, target: tgt, roll: ev.roll, hit: ev.hit, shielded: ev.shielded, damage: ev.damage, burst: ev.burst }, cls: ev.hit && !ev.shielded ? 'hit' : '' };
        pushLog([hitEntry]);
        if (ev.kills) pushLog([{ tag: 'elim', data: { isMe: ev.target === L.me, name: tgt }, cls: 'big' }]);
        const outcome = ev.shielded
          ? tFn('log_shot_shielded_outcome')
          : ev.hit ? tFn('log_shot_hit_outcome', { dmg: ev.damage, burst: ev.burst ? tFn('log_burst_suffix') : '' })
          : tFn('log_shot_miss_outcome');
        showDie(ev.roll, <>{tFn('log_shot_mp', { who: a, target: tgt, roll: ev.roll, outcome })}</>);
      } else if (ev.type === 'timeout') {
        pushLog([{ tag: 'timeout', data: { isMe: ev.pid === L.me, name: a }, cls: 'sys' }]);
      } else if (ev.type === 'botTakeover') {
        pushLog([{ tag: 'takeover', data: { isMe: ev.pid === L.me, name: a }, cls: 'sys' }]);
      } else if (ev.type === 'humanBack') {
        pushLog([{ tag: 'humanBack', data: { isMe: ev.pid === L.me, name: a }, cls: 'sys' }]);
      } else if (ev.type === 'over') {
        const w = ev.winner;
        pushLog([{ tag: 'over', data: { winner: w, me: L.me, winnerName: w != null ? pn(w, st) : '' }, cls: 'big' }]);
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
        if (st.round === 1 && st.over === null) pushLog([{ tag: 'newmatch', data: {}, cls: 'sys' }]);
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
          if (store.error.code !== 'replaced') {
            const code = store.error.code || 'unknown';
            const tFn = L.t || (k => k);
            const key = 'error_' + code;
            const msg = tFn(key);
            setErrMsg(msg === key ? tFn('error_unknown') : msg);
          }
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
  }, [map, lang]);   // lang in deps → board + log rebuild on language switch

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

  // Tutorial: closed on unmount or language switch.
  useEffect(() => () => { if (tutCloseRef.current) tutCloseRef.current(); }, []);
  useEffect(() => {
    if (!tutCloseRef.current) return;
    const slide = tutCloseRef.current.getSlide ? tutCloseRef.current.getSlide() : 0;
    tutCloseRef.current();   // onClose fires, sets tutCloseRef.current = null and tutOpen = false
    openRules(slide);        // reopen in new language on the same slide
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);
  function openRules(startAt = 0) {
    if (boardRef.current) boardRef.current.clearHover();
    setTutOpen(true);
    live.current.tutOpen = true;
    tutCloseRef.current = openTutorial(rulesBtnRef.current, () => {
      tutCloseRef.current = null;
      live.current.tutOpen = false;
      setTutOpen(false);
    }, t, startAt);
  }

  // ---------------------------------------------------------------- derived view
  const s = view ? Object.assign({}, view.state, { map }) : null;
  const myTurnOpen = canActFor(s, me, busy || pending || tutOpen || room.status !== 'playing');
  const pname = pid => displayName(s && s.players[pid], room.seats[pid], pid, me, t);
  const isOver = room.status === 'ended' || (s && s.over !== null);
  const winner = room.status === 'ended' ? room.winner : (s && s.winner !== undefined ? s.winner : null);
  const isHost = me >= 0 && room.hostSeat === me;
  const endTitle = isOver
    ? (winner === null || winner === undefined ? t('end_bots_win')
       : winner === me ? t('end_you_win')
       : t('end_other_win', { name: nameOf(winner) }))
    : '';
  const showEnd = isOver && !busy && !endHidden;
  const meDead = s && me >= 0 && s.players[me] && !s.players[me].alive;
  const nextPlayers = room.status === 'ended' ? room.seats.filter(x => x.next) : [];
  const nextLine = nextPlayers.length
    ? t('next_match_line', { players: nextPlayers.map(x => (x.you ? t('you').toLowerCase() : x.name)).join(', '), bots: nextPlayers.length < 4 ? t('next_match_bots') : '' })
    : '';

  let status = '';
  if (s) {
    if (isOver) status = endTitle + '.';
    else if (s.turn === me) status = myTurnOpen ? t('status_your_turn') : t('status_your_turn_wait');
    else status = t('status_their_turn', { name: nameOf(s.turn) });
  }
  const secs = deadline !== null ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
  const timerMine = s && s.turn === me;

  function newMatch() { send({ t: 'start' }); }
  function endTurn() { if (live.current.intent) live.current.intent({ t: 'end' }); }

  return (
    <div className="page game-page">
      <header>
        <h1>DNS-párbaj / DNA Duel <small>{code}</small></h1>
        <div className="hdr-right">
          <button type="button" className="rules-btn" ref={rulesBtnRef} aria-haspopup="dialog" onClick={openRules}>{t('tut0_title')}</button>
          <LangSwitch />
          <Theme />
          <button type="button" className="btn btn-secondary btn-sm" onClick={onLeave}>{t('btn_leave')}</button>
        </div>
      </header>
      <main className="game-main">
        <div className={'board-wrap' + (busy ? ' busy' : '')}>
          <svg ref={svgRef} className="board-svg" xmlns="http://www.w3.org/2000/svg" aria-label={t('game_loading')} />
          {!s && <p className="muted board-wait">{t('game_loading')}</p>}
        </div>
        <aside className="game-aside">
          <div className="status" role="status">{status}</div>
          {meDead && !isOver && <div className="meta">{t('dead_spectating')}</div>}
          {secs !== null && (
            <div className={'timer' + (timerMine ? ' mine' : '') + (secs <= 10 ? ' low' : '')}>
              {timerMine ? t('timer_mine') : t('timer_theirs', { name: nameOf(s.turn) })}<b> {t('timer_secs', { n: secs })}</b>
            </div>
          )}
          <div className="row">
            <div className={'die' + (die ? ' pop' : '')} key={die ? die.n : 0}>{die ? die.value : '–'}</div>
            <div className="die-cap">{die ? die.cap : t('die_initial')}</div>
          </div>
          {s && (
            <div className="row between">
              <div className="actions">{t('lbl_actions')} <b>{s.actions}</b>
                <span className="pips">
                  {Array.from({ length: 6 }, (_, i) => <i key={i} className={i < s.actions ? 'on' : ''} />)}
                  {Array.from({ length: s.freeMoves || 0 }, (_, i) => <i key={'f' + i} className="free" title={t('pip_free_title')} />)}
                </span>
                <span className="free-txt">{s.freeMoves > 0 ? t('free_moves', { n: s.freeMoves }) : ''}</span>
              </div>
              <div className="round">{t('lbl_round')} <b>{s.round}</b></div>
            </div>
          )}
          {s && (
            <ul className="players">
              {s.players.map(p => {
                const seat = room.seats[p.id];
                const active = p.alive && s.over === null && s.turn === p.id;
                const b = p.alive ? G.baseAt(s, p.id) : null;
                const extras = [];
                if (b) extras.push(t('base_' + b + '_bonus') + ': ' + t('base_' + b + '_eff'));
                if (!p.alive) extras.push(t('player_dead'));
                const chips = bonusList(s, p, t);
                const h = Math.max(0, p.hp);
                return (
                  <li key={p.id} className={!p.alive ? 'dead' : active ? 'active' : ''}>
                    <span className="chip" style={{ background: figColor(p.id) }}>{p.id === me ? t('you') : p.id + 1}</span>
                    <div>
                      <div>
                        {pname(p.id)}
                        {p.id === me && p.name ? <span className="meta"> ({p.name})</span> : null}
                        {p.human && !p.isBot && seat && !seat.connected ? <span className="meta"> {t('reconnecting_tag')}</span> : null}
                      </div>
                      <div className="bonuses">
                        {chips.map(x => (
                          <span key={x.type} className={'bchip bchip-' + x.type} title={x.title}><Icon type={x.type} />{x.chip}</span>
                        ))}
                        {extras.length ? <span className="meta">{extras.join(' · ')}</span> : null}
                        {!chips.length && !extras.length ? <span className="meta">{' '}</span> : null}
                      </div>
                    </div>
                    <span className="hp" title={t('hp_title', { n: h })}>{'♥'.repeat(h)}<span className="empty">{'♥'.repeat(Math.max(0, (G.MAX_HP || 5) - h))}</span></span>
                  </li>
                );
              })}
            </ul>
          )}
          {errMsg && <p className="field-error" role="alert">{errMsg}</p>}
          {isOver && endHidden && (
            <div className="end-banner">
              <b>{endTitle}</b>
              {isHost ? <button type="button" className="btn btn-primary btn-sm" onClick={newMatch}>{t('btn_new_match')}</button>
                : <span className="meta">{t('in_game_nonhost')}</span>}
              {nextLine && <span className="meta">{nextLine}</span>}
            </div>
          )}
          <div className="buttons">
            <button type="button" disabled={!myTurnOpen} onClick={endTurn}>{t('lbl_end_turn')}</button>
          </div>
          <div className="log-title">{t('lbl_log')}</div>
          <ul className="log">
            {log.slice().reverse().map(x => (
              <li key={x.n} className={x.cls} dangerouslySetInnerHTML={{ __html: renderLogEntry(x, t, map) }} />
            ))}
          </ul>
        </aside>
      </main>
      {showEnd && (
        <div className="overlay show" role="dialog" aria-modal="true" aria-labelledby="ov-title">
          <div className="card">
            <h2 id="ov-title">{endTitle}</h2>
            <p>{meDead ? t('end_you_dead') : t('end_match_over')} {s ? t('end_round', { n: s.round }) : ''}</p>
            <div className="ov-buttons">
              {isHost && <button type="button" onClick={newMatch}>{t('btn_new_match')}</button>}
              <button type="button" className="secondary" onClick={() => setEndHidden(true)}>{t('back_room')}</button>
              <button type="button" className="secondary" onClick={onLeave}>{t('btn_leave')}</button>
            </div>
            {!isHost && <p className="ov-hint">{t('end_host_only')}</p>}
            {nextLine && <p className="ov-hint">{nextLine}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
