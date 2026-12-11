// Game.jsx — multiplayer game screen: board, side panel, event playback queue, end screen.
// The server is the only source of truth: clicks send intents (move / shoot / jump / mine / strike / end) and the
// next `state` message decides. Engine globals from /rules.js are used for display only.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { subscribe, getSnapshot, send } from './net.js';
import Theme, { LangSwitch, Title } from './Theme.jsx';
import { createBoard, bonusList, describeNode, BASES, ITEMS, figColor, boltPath, chevronPath, crossPath, shieldPath, drawItem, drawEpic } from './board.js';
import { openTutorial } from './tutorial.js';
import { useLang } from './i18n.js';
import './game.css';

const G = globalThis;          // buildMap, baseAt, jumpTargets, canPlaceMine, epicOf, canSwordStrike (rules.js)
const MAX_SEATS = 4;           // match seats per game (matches GAME_SEATS on the server)
const MAX_QUEUE = 3;           // more queued states than this (background tab) → skip animations
const AUTO_END_MS = 450;       // nothing left to spend → end the turn, as index.html does
const LOG_MAX = 200;
const PIPS = 8;                // 2d4: at most 8 actions

// Icons drawn with the board's SVG helpers (mine item, tier-framed epic) for the side panel.
function DrawnIcon({ draw, cls }) {
  return <svg viewBox="-16 -16 32 32" aria-hidden="true" className={cls} ref={n => { if (n) { n.textContent = ''; draw(n); } }} />;
}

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
  if (type === 'mine') return <DrawnIcon draw={n => drawItem(n, 'mine', 0, 0)} />;
  return null;
}
function BonusIcon({ b }) {
  if (b.type === 'epic') return <DrawnIcon cls="big" draw={n => drawEpic(n, b.cat, b.tier, 0, 0, 1)} />;
  return <Icon type={b.type} />;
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

// What displayName needs, snapshotted when the event is logged, so a later language switch
// re-translates the name while "(bot)" / profile stay historically accurate.
function snap(st, pid) {
  const p = st && st.players[pid];
  return p ? { human: p.human, isBot: p.isBot, profile: p.profile, name: p.name } : null;
}

// Log entries and the die caption are data ({ tag, data }: event tag + pids + numbers + name
// snapshots). They are turned into plain text at render time with the current t (never HTML:
// player names are user input). ctx = { t, map, me, seats }.
// Roll text of a turn: the 2d4 pair "3+4=7" when known, then the shield penalty if any.
function rollText(data, tr) {
  const { roll, actions, shield, dice } = data;
  const r = dice ? tr('dice_pair', { a: dice[0], b: dice[1], sum: roll }) : roll;
  if (!shield) return dice ? tr('log_roll_dice', { roll: r, n: actions }) : tr('log_roll_plain', { n: actions });
  return actions < roll ? tr('log_roll_shield_reduced', { roll: r, n: actions }) : tr('log_roll_shield_min', { roll: r, n: actions });
}
const tierCat = (tr, d) => ({ tier: tr('epic_tier_' + d.tier), cat: tr('epic_cat_' + d.cat) });

function renderLogEntry(entry, ctx) {
  const { t: tr, map, me, seats } = ctx;
  const { tag, data } = entry;
  const nm = (pid, sn) => displayName(sn, seats[pid], pid, me, tr);
  if (tag === 'turn') {
    const rollTxt = rollText(data, tr);
    return data.pid === me
      ? tr('log_turn_you', { rollTxt })
      : tr('log_turn_bot', { name: nm(data.pid, data.who), rollTxt });
  }
  if (tag === 'move') {
    return tr('log_move', { name: nm(data.pid, data.who), node: describeNode(map, data.destId, tr), cost: data.cost });
  }
  if (tag === 'pickup') {
    return tr('log_pickup', { name: nm(data.pid, data.who), item: tr('item_' + data.item + '_name') });
  }
  if (tag === 'shot') {
    const { roll, hit, shielded, damage, burst } = data;
    const outcome = shielded
      ? tr(data.epicShield ? 'log_shot_epic_shielded_outcome' : 'log_shot_shielded_outcome')
      : hit
        ? tr('log_shot_hit_outcome', { dmg: damage, burst: data.epicBurst ? tr('log_epic_burst_suffix') : burst ? tr('log_burst_suffix') : '' })
        : tr('log_shot_miss_outcome');
    return tr('log_shot_mp', { who: nm(data.pid, data.who), target: nm(data.target, data.tgt), roll, outcome });
  }
  // epic / mine lines: a separate "_you" key when the local player is the subject (as log_elim_you)
  const you = (key, pid) => (pid === me ? key + '_you' : key);
  if (tag === 'jump') return tr(you('log_jump', data.pid), { name: nm(data.pid, data.who), node: describeNode(map, data.to, tr) });
  const node = data.node !== undefined ? describeNode(map, data.node, tr) : '';
  if (tag === 'epicWarn') return tr('log_epic_warn', { ...tierCat(tr, data), node, n: data.n });
  if (tag === 'epicLand') return data.pid === null || data.pid === undefined
    ? tr('log_epic_land', { ...tierCat(tr, data), node })
    : tr(data.pid === me ? 'log_epic_land_you' : 'log_epic_land_pid', { ...tierCat(tr, data), node, name: nm(data.pid, data.who) });
  if (tag === 'epicPick') return tr(you('log_epic_pick', data.pid), { ...tierCat(tr, data), name: nm(data.pid, data.who) });
  if (tag === 'epicHeal') return tr(you('log_epic_heal', data.pid), { name: nm(data.pid, data.who) });
  if (tag === 'epicExpire') return tr(you('log_epic_expire', data.pid), { ...tierCat(tr, data), name: nm(data.pid, data.who) });
  if (tag === 'epicVanish') return tr('log_epic_vanish', { ...tierCat(tr, data), node });
  if (tag === 'mineSet') return tr(you(data.hidden ? 'log_mine_set_hidden' : 'log_mine_set', data.pid), { name: nm(data.pid, data.who), node });
  if (tag === 'mineGone') return tr(you(data.hidden ? 'log_mine_gone_hidden' : 'log_mine_gone', data.owner), { name: nm(data.owner, data.ow), node });
  if (tag === 'swordHit') {
    const outcome = !data.shielded ? tr('log_sword_dmg', { dmg: data.damage })
      : data.epicShield ? tr('log_sword_epic_shielded') : tr('log_sword_shielded');
    const key = data.pid === me ? 'log_sword_hit_you' : data.target === me ? 'log_sword_hit_on_you' : 'log_sword_hit';
    return tr(key, { name: nm(data.pid, data.who), target: nm(data.target, data.tgt), outcome });
  }
  if (tag === 'swordStep') return tr(you('log_sword_step', data.pid), { name: nm(data.pid, data.who), node: describeNode(map, data.to, tr) });
  if (tag === 'mineHit') {
    const outcome = !data.shielded ? tr('log_mine_dmg', { dmg: data.damage })
      : data.epicShield ? tr('log_mine_epic_shielded') : tr('log_mine_shielded');
    const base = data.hidden ? 'log_mine_hit_hidden' : 'log_mine_hit';
    const key = data.pid === me ? base + '_you' : data.owner === me ? (data.hidden ? 'log_mine_hit_own_hidden' : 'log_mine_hit_own') : base;
    return tr(key, { name: nm(data.pid, data.who), owner: nm(data.owner, data.ow), node, outcome });
  }
  const mine = data.pid === me;
  if (tag === 'elim') return mine ? tr('log_elim_you') : tr('log_elim_bot', { name: nm(data.pid, data.who) });
  if (tag === 'timeout') return mine ? tr('log_timeout_you') : tr('log_timeout', { name: nm(data.pid, data.who) });
  if (tag === 'takeover') return mine ? tr('log_takeover_you') : tr('log_takeover', { name: nm(data.pid, data.who) });
  if (tag === 'humanBack') return mine ? tr('log_humanback_you') : tr('log_humanback', { name: nm(data.pid, data.who) });
  if (tag === 'over') {
    const w = data.winner;
    if (w === null || w === undefined) return tr('log_over_bots');
    if (w === me) return tr('log_over_you');
    return tr('log_over_other', { name: nm(w, data.who) });
  }
  if (tag === 'newmatch') return tr('log_newmatch_mp', { you: tr('you') });
  return '';
}

// Die caption from the stored die event: the turn line + roll text, or the shot line.
function dieCaption(die, ctx) {
  const line = renderLogEntry(die, ctx);
  if (die.tag !== 'turn') return line;
  return <>{line}<br />{rollText(die.data, ctx.t)}</>;
}

export default function Game({ room, code, onLeave }) {
  const net = useSyncExternalStore(subscribe, getSnapshot);
  const [lang, , t] = useLang();
  const myIdx = room.seats.findIndex(s => s.you);
  // A seat at index >= MAX_SEATS is a spectator: treat as -1 for all game logic
  // (no own figure, no actions, 3rd-person logs, no turn checks).
  const spectator = myIdx >= MAX_SEATS;
  const me = spectator ? -1 : myIdx;
  const map = useMemo(() => G.buildMap(room.seq), [room.seq]);

  const [view, setView] = useState(null);        // { state, deadline } — what the board shows
  const [busy, setBusy] = useState(false);       // animations playing
  const [pending, setPending] = useState(false); // intent sent, waiting for the server
  const [tutOpen, setTutOpen] = useState(false);
  const [log, setLog] = useState([]);            // [{ tag, data, cls, n }]
  const [die, setDie] = useState(null);          // { value, tag, data, n } — caption built at render time
  const [errCode, setErrCode] = useState(null);  // server error code, translated at render time
  const [endHidden, setEndHidden] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [jumpMode, setJumpMode] = useState(false);   // "Jump" toggle: board shows only jump targets
  const [strikeMode, setStrikeMode] = useState(false);   // "Strike" toggle (K): board shows only strike targets

  const svgRef = useRef(null);
  const rulesBtnRef = useRef(null);
  const boardRef = useRef(null);
  const tutCloseRef = useRef(null);
  const actbarRef = useRef(null);
  // Latest values for the long-lived closures (board callbacks, playback queue).
  const live = useRef({});
  live.current.room = room;
  live.current.me = me;
  live.current.tutOpen = tutOpen;
  live.current.t = t;
  live.current.jumpMode = jumpMode;
  live.current.strikeMode = strikeMode;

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
    setPending(false);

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
      jumpMode: () => !!L.jumpMode,
      strikeMode: () => !!L.strikeMode,
      onNode: id => { if (L.strikeMode) { L.strikeMode = false; setStrikeMode(false); } intent({ t: 'move', to: id }); },
      onFig: pid => intent({ t: 'shoot', target: pid }),
      onStrike: pid => { L.strikeMode = false; setStrikeMode(false); intent({ t: 'strike', target: pid }); },
      onJump: id => { L.jumpMode = false; setJumpMode(false); intent({ t: 'jump', to: id }); }
    });
    // Space / "Mine" button: drop a mine on the own node (rules.canPlaceMine decides, the server too).
    L.mine = () => { if (canAct() && G.canPlaceMine && G.canPlaceMine(shown, L.me)) intent({ t: 'mine' }); };
    L.canMine = () => canAct() && !!G.canPlaceMine && G.canPlaceMine(shown, L.me);
    boardRef.current = board;

    function pushLog(entries) {
      if (!entries.length) return;
      setLog(l => {
        const out = l.concat(entries.map(e => ({ ...e, n: ++logN })));
        return out.length > LOG_MAX ? out.slice(out.length - LOG_MAX) : out;
      });
    }
    function showDie(tag, data) { setDie({ value: data.roll, tag, data, n: ++dieN }); }
    let absorbed = {};   // pid -> an epic shield absorbed the hit that the next shot / mineHit line reports

    // Log lines + die caption for one event, stored as data (translated at render time).
    function describe(ev, st) {
      const pid = ev.pid;
      const who = snap(st, pid);
      if (ev.type === 'turn') {
        const p = st.players[pid];
        const shield = !!(p && p.shield) || ev.actions < ev.roll;
        const dice = Array.isArray(st.lastDice) && st.lastDice.length === 2 && st.lastDice[0] + st.lastDice[1] === ev.roll ? st.lastDice.slice() : null;
        const data = { pid, who, roll: ev.roll, actions: ev.actions, shield, dice };
        pushLog([{ tag: 'turn', data, cls: 'sys' }]);
        showDie('turn', data);
      } else if (ev.type === 'move') {
        const path = ev.path || [];
        pushLog([{ tag: 'move', data: { pid, who, destId: path[path.length - 1], cost: path.length - 1 }, cls: '' }]);
        (ev.pickups || []).forEach(pu => {
          if (ITEMS[pu.item]) pushLog([{ tag: 'pickup', data: { pid, who, item: pu.item }, cls: 'sys' }]);
        });
      } else if (ev.type === 'shot') {
        const tgt = snap(st, ev.target);
        const data = { pid, who, target: ev.target, tgt, roll: ev.roll, hit: ev.hit, shielded: ev.shielded, damage: ev.damage, burst: ev.burst,
          epicBurst: !!ev.epicBurst, epicShield: !!ev.epicShield };
        pushLog([{ tag: 'shot', data, cls: ev.hit && !ev.shielded ? 'hit' : '' }]);
        if (ev.kills) pushLog([{ tag: 'elim', data: { pid: ev.target, who: tgt }, cls: 'big' }]);
        showDie('shot', data);
        delete absorbed[ev.target];
      } else if (ev.type === 'jump') {
        pushLog([{ tag: 'jump', data: { pid, who, to: ev.to }, cls: '' }]);
        (ev.pickups || []).forEach(pu => {
          if (ITEMS[pu.item]) pushLog([{ tag: 'pickup', data: { pid, who, item: pu.item }, cls: 'sys' }]);
        });
      } else if (ev.type === 'epicWarn') {
        pushLog([{ tag: 'epicWarn', data: { node: ev.node, cat: ev.cat, tier: ev.tier, n: ev.landRound - st.round }, cls: 'sys' }]);
      } else if (ev.type === 'epicLand') {
        const has = pid !== null && pid !== undefined;
        pushLog([{ tag: 'epicLand', data: { node: ev.node, cat: ev.cat, tier: ev.tier, pid: has ? pid : null, who: has ? who : null }, cls: has ? 'big' : 'sys' }]);
      } else if (ev.type === 'epicPick') {
        pushLog([{ tag: 'epicPick', data: { pid, who, cat: ev.cat, tier: ev.tier }, cls: 'big' }]);
      } else if (ev.type === 'epicHeal') {
        pushLog([{ tag: 'epicHeal', data: { pid, who }, cls: 'sys' }]);
      } else if (ev.type === 'epicAbsorb') {
        absorbed[pid] = true;   // reported by the shot / mineHit line that caused it
      } else if (ev.type === 'epicExpire') {
        if (!ev.died) pushLog([{ tag: 'epicExpire', data: { pid, who, cat: ev.cat, tier: ev.tier }, cls: 'sys' }]);
      } else if (ev.type === 'epicVanish') {
        pushLog([{ tag: 'epicVanish', data: { node: ev.node, cat: ev.cat, tier: ev.tier }, cls: 'sys' }]);
      } else if (ev.type === 'mineSet') {
        pushLog([{ tag: 'mineSet', data: { pid, who, node: ev.node, hidden: !!ev.hidden }, cls: 'sys' }]);
      } else if (ev.type === 'mineGone') {
        pushLog([{ tag: 'mineGone', data: { owner: ev.owner, ow: snap(st, ev.owner), node: ev.node, hidden: !!ev.hidden }, cls: 'sys' }]);
      } else if (ev.type === 'swordHit') {
        const tgt = snap(st, ev.target);
        const data = { pid, who, target: ev.target, tgt, damage: ev.damage, shielded: !!ev.shielded, epicShield: !!absorbed[ev.target] };
        delete absorbed[ev.target];
        pushLog([{ tag: 'swordHit', data, cls: ev.shielded ? '' : 'hit' }]);
        if (ev.kills) pushLog([{ tag: 'elim', data: { pid: ev.target, who: tgt }, cls: 'big' }]);
      } else if (ev.type === 'swordStep') {
        pushLog([{ tag: 'swordStep', data: { pid, who, to: ev.to }, cls: 'sys' }]);
      } else if (ev.type === 'mineHit') {
        const data = { pid, who, owner: ev.owner, ow: snap(st, ev.owner), node: ev.node, damage: ev.damage,
          shielded: !!ev.shielded, hidden: !!ev.hidden, epicShield: !!absorbed[pid] };
        delete absorbed[pid];
        pushLog([{ tag: 'mineHit', data, cls: ev.shielded ? '' : 'hit' }]);
        if (ev.kills) pushLog([{ tag: 'elim', data: { pid, who }, cls: 'big' }]);
      } else if (ev.type === 'timeout') {
        pushLog([{ tag: 'timeout', data: { pid, who }, cls: 'sys' }]);
      } else if (ev.type === 'botTakeover') {
        pushLog([{ tag: 'takeover', data: { pid, who }, cls: 'sys' }]);
      } else if (ev.type === 'humanBack') {
        pushLog([{ tag: 'humanBack', data: { pid, who }, cls: 'sys' }]);
      } else if (ev.type === 'over') {
        const w = ev.winner;
        pushLog([{ tag: 'over', data: { winner: w, who: w != null ? snap(st, w) : null }, cls: 'big' }]);
      }
    }

    // Mark the shot / mine / sword strike that eliminated a player (last unshielded hit on someone who died in this batch).
    function annotate(events, st, prev) {
      const victim = ev => ev.type === 'shot' && ev.hit && !ev.shielded ? ev.target
        : ev.type === 'mineHit' && !ev.shielded ? ev.pid
        : ev.type === 'swordHit' && !ev.shielded ? ev.target : null;
      const lastHit = {};
      events.forEach((ev, i) => { const v = victim(ev); if (v !== null) lastHit[v] = i; });
      return events.map((ev, i) => {
        const v = victim(ev);
        return (v !== null && lastHit[v] === i && prev && prev.players[v] && prev.players[v].alive &&
          st.players[v] && !st.players[v].alive) ? Object.assign({}, ev, { kills: true }) : ev;
      });
    }

    function apply(item) {
      const st = item.msg.state;
      const fresh = shown && shown.over !== null && st.over === null;   // host started a new match
      if (!shown || fresh) {
        setEndHidden(false);
        if (fresh) { setLog([]); setDie(null); }
        if (st.round === 1 && st.over === null && live.current.me >= 0) pushLog([{ tag: 'newmatch', data: {}, cls: 'sys' }]);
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
          absorbed = {};   // clear per-message so a shot's epicAbsorb never taints a later mineHit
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
      setErrCode(null);
      pump();
    }

    // Every `state` message, in order (the React snapshot alone could coalesce two of them).
    const unsub = subscribe(store => {
      if (store.gameState && store.gameState !== lastMsg) { lastMsg = store.gameState; enqueue(lastMsg); }
      if (store.error !== lastErr) {
        lastErr = store.error;
        if (store.error) {
          if (store.error.code !== 'replaced') setErrCode(store.error.code || 'unknown');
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
      L.mine = null;
    };
  }, [map]);   // not lang: a switch must not reset the session (log, pending, auto-end)

  // Language switch: re-translate the board in place; log, die and status re-render from data.
  useEffect(() => { if (boardRef.current) boardRef.current.relabel(t); }, [lang]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Re-evaluate highlights whenever an input gate changes (tutorial, room status, seat).
  useEffect(() => { if (live.current.gateChanged) live.current.gateChanged(); }, [tutOpen, room.status, me, busy, pending, jumpMode, strikeMode]);

  // Keys: Space = mine (intercepted only while a mine can be placed; otherwise a focused button gets it),
  // J = jump toggle, K = strike toggle, Esc = leave jump / strike mode.
  useEffect(() => {
    const isSpace = e => e.code === 'Space' || e.key === ' ';
    const skip = e => {
      const tg = e.target;
      return live.current.tutOpen || e.ctrlKey || e.metaKey || e.altKey ||
        (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.isContentEditable));
    };
    function down(e) {
      if (skip(e)) return;
      if (isSpace(e)) {
        // Only intercept Space for mine placement when it is possible. Otherwise let it
        // fall through so focused buttons (Leave, theme, language, end-screen) still activate.
        const canMineNow = live.current.canMine && live.current.canMine();
        if (canMineNow) { e.preventDefault(); if (!e.repeat && live.current.mine) live.current.mine(); }
      } else if ((e.key === 'j' || e.key === 'J') && !e.repeat) { if (live.current.toggleJump) live.current.toggleJump(); }
      else if ((e.key === 'k' || e.key === 'K') && !e.repeat) { if (live.current.toggleStrike) live.current.toggleStrike(); }
      else if (e.key === 'Escape' && live.current.jumpMode) { live.current.jumpMode = false; setJumpMode(false); }
      else if (e.key === 'Escape' && live.current.strikeMode) { live.current.strikeMode = false; setStrikeMode(false); }
    }
    function up(e) {
      if (isSpace(e) && !skip(e) && live.current.canMine && live.current.canMine()) e.preventDefault();
    }
    document.addEventListener('keydown', down);
    document.addEventListener('keyup', up);
    return () => { document.removeEventListener('keydown', down); document.removeEventListener('keyup', up); };
  }, []);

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
  // Phone bottom bar: publish its height so the page can pad for it (CSS --actbar-h).
  useEffect(() => {
    const bar = actbarRef.current;
    if (!bar || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty('--actbar-h', bar.offsetHeight + 'px'));
    ro.observe(bar);
    return () => { ro.disconnect(); root.style.removeProperty('--actbar-h'); };
  }, []);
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
  // Jump epic / mines of the local player (display only; the server validates the intents).
  const myP = s && me >= 0 ? s.players[me] : null;
  const myEpic = myP && G.epicOf ? G.epicOf(s, me) : null;
  const hasJump = !!(myEpic && myEpic.cat === 'jump');
  const jumpable = hasJump && canActFor(s, me, room.status !== 'playing') && G.jumpTargets ? G.jumpTargets(s, me) : [];
  const epicMines = myEpic && myEpic.cat === 'mine' && myEpic.left > 0 ? myEpic.left : 0;
  const mineCount = myP && myP.alive ? (myP.mines || 0) + epicMines : 0;
  const canMine = myTurnOpen && !!G.canPlaceMine && G.canPlaceMine(s, me);
  const jumpOn = jumpMode && jumpable.length > 0;
  function toggleJump() {
    const on = !live.current.jumpMode && myTurnOpen && jumpable.length > 0;
    live.current.jumpMode = on;
    setJumpMode(on);
    if (on && live.current.strikeMode) { live.current.strikeMode = false; setStrikeMode(false); }
  }
  live.current.toggleJump = toggleJump;
  // Jump mode ends by itself when there is nothing left to jump to (jumped, turn over, epic gone).
  useEffect(() => {
    if (jumpMode && !jumpable.length) { live.current.jumpMode = false; setJumpMode(false); }
  }, [jumpMode, jumpable.length]);
  function placeMine() { if (live.current.mine) live.current.mine(); }
  // Sword epic: the "Strike" toggle (K). In strike mode the board offers only the strike targets (strike
  // moves and the in-place strike); outside it a click on an enemy shoots.
  const hasSword = !!(myEpic && myEpic.cat === 'sword');
  const strikeOpen = hasSword && canActFor(s, me, room.status !== 'playing');
  const strikeable = strikeOpen && G.strikeTargets && G.canSwordStrike
    ? Object.keys(G.strikeTargets(s, me)).length + s.players.filter(p => p.id !== me && G.canSwordStrike(s, me, p.id)).length : 0;
  const strikeOn = strikeMode && strikeable > 0;
  function toggleStrike() {
    const on = !live.current.strikeMode && myTurnOpen && strikeable > 0;
    live.current.strikeMode = on;
    setStrikeMode(on);
    if (on && live.current.jumpMode) { live.current.jumpMode = false; setJumpMode(false); }
  }
  live.current.toggleStrike = toggleStrike;
  // Strike mode ends by itself when nothing is left to strike (struck, turn over, sword gone).
  useEffect(() => {
    if (strikeMode && !strikeable) { live.current.strikeMode = false; setStrikeMode(false); }
  }, [strikeMode, strikeable]);
  const pname = pid => displayName(s && s.players[pid], room.seats[pid], pid, me, t);
  const logCtx = { t, map, me, seats: room.seats };
  const errMsg = errCode ? (t('error_' + errCode) === 'error_' + errCode ? t('error_unknown') : t('error_' + errCode)) : '';
  const isOver = room.status === 'ended' || (s && s.over !== null);
  const winner = room.status === 'ended' ? room.winner : (s && s.winner !== undefined ? s.winner : null);
  const isHost = me >= 0 && room.hostSeat === me;
  const endTitle = isOver
    ? (winner === null || winner === undefined ? t('end_bots_win')
       : winner === me ? t('end_you_win')
       : t('end_other_win', { name: pname(winner) }))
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
    else if (s.turn === me) status = myTurnOpen ? (jumpOn ? t('status_jump_mode') : strikeOn ? t('status_strike_mode') : t('status_your_turn')) : t('status_your_turn_wait');
    else status = t('status_their_turn', { name: pname(s.turn) });
  }
  const secs = deadline !== null ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
  const timerMine = s && s.turn === me;

  function newMatch() { send({ t: 'start' }); }
  function endTurn() { if (live.current.intent) live.current.intent({ t: 'end' }); }

  return (
    <div className="page game-page">
      <header>
        <Title sub={code} />
        <div className="hdr-right">
          <button type="button" className="rules-btn" ref={rulesBtnRef} aria-haspopup="dialog" onClick={() => openRules()}>{t('tut0_title')}</button>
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
          {spectator && !isOver && <div className="meta">{t('spectating')}</div>}
          {/* actbar: the turn controls. Desktop: display: contents (same layout as before, ordered by CSS);
              phones: a fixed bottom bar (portrait) or a sticky panel footer (landscape). */}
          <div className="actbar" ref={actbarRef}>
          {secs !== null && (
            <div className={'timer' + (timerMine ? ' mine' : '') + (secs <= 10 ? ' low' : '')}>
              {timerMine ? t('timer_mine') : t('timer_theirs', { name: pname(s.turn) })}<b> {t('timer_secs', { n: secs })}</b>
            </div>
          )}
          <div className="row">
            {die && die.tag === 'turn' && die.data.dice ? (
              <div className="dice-pair pop" key={die.n} aria-label={t('dice_pair', { a: die.data.dice[0], b: die.data.dice[1], sum: die.value })}>
                <div className="die small">{die.data.dice[0]}</div>
                <span className="dice-sum">+</span>
                <div className="die small">{die.data.dice[1]}</div>
                <span className="dice-sum">= <b>{die.value}</b></span>
              </div>
            ) : (
              <div className={'die' + (die ? ' pop' : '')} key={die ? die.n : 0}>{die ? die.value : '–'}</div>
            )}
            <div className="die-cap">{die ? dieCaption(die, logCtx) : t('die_initial')}</div>
          </div>
          {s && (
            <div className="row between">
              <div className="actions">{t('lbl_actions')} <b>{s.actions}</b>
                <span className="pips">
                  {Array.from({ length: Math.max(PIPS, s.actions) }, (_, i) => <i key={i} className={i < s.actions ? 'on' : ''} />)}
                  {Array.from({ length: s.freeMoves || 0 }, (_, i) => <i key={'f' + i} className="free" title={t('pip_free_title')} />)}
                </span>
                <span className="free-txt">{s.freeMoves > 0 ? t('free_moves', { n: s.freeMoves }) : ''}</span>
              </div>
              <div className="round">{t('lbl_round')} <b>{s.round}</b></div>
            </div>
          )}
          <div className="buttons">
            {!spectator && hasJump && (
              <button type="button" className="toggle" aria-pressed={jumpOn} disabled={!myTurnOpen || !jumpable.length}
                onClick={toggleJump} title={t('btn_jump_title')}>{t('btn_jump')}<kbd>J</kbd></button>
            )}
            {!spectator && hasSword && (
              <button type="button" className="toggle" aria-pressed={strikeOn} disabled={!myTurnOpen || !strikeable}
                onClick={toggleStrike} title={t('btn_strike_title')}>{t('btn_strike')}<kbd>K</kbd></button>
            )}
            {!spectator && mineCount > 0 && (
              <button type="button" disabled={!canMine} onClick={placeMine} title={t('btn_mine_title')}>
                {t('btn_mine', { n: mineCount })}<kbd>{t('key_space')}</kbd>
              </button>
            )}
            {!spectator && <button type="button" className="end-turn" disabled={!myTurnOpen} onClick={endTurn}>{t('lbl_end_turn')}</button>}
          </div>
          </div>
          {s && (
            <ul className="players">
              {s.players.map(p => {
                const seat = room.seats[p.id];
                const active = p.alive && s.over === null && s.turn === p.id;
                const b = p.alive ? G.baseAt(s, p.id) : null;
                const extras = [];
                if (b) extras.push(t('base_' + b + '_bonus') + ': ' + t('base_' + b + '_eff'));
                if (!p.alive) extras.push(t('player_dead'));
                const chips = bonusList(s, p, t, me);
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
                          <span key={x.type} className={'bchip bchip-' + x.type + (x.tier ? ' ' + x.tier : '')} title={x.title}><BonusIcon b={x} />{x.chip}</span>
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
          <div className="log-title">{t('lbl_log')}</div>
          <ul className="log">
            {log.slice().reverse().map(x => (
              <li key={x.n} className={x.cls}>{renderLogEntry(x, logCtx)}</li>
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
