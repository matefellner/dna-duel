// Game.jsx — multiplayer game screen: board, side panel, event playback queue, end screen.
// The server is the only source of truth: clicks send intents (move / shoot / jump / mine / strike / end) and the
// next `state` message decides. Engine globals from /rules.js are used for display only.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { subscribe, getSnapshot, send, setRoomMode, setTeam } from './net.js';
import Theme, { LangSwitch, Title, ModeBadge, ModeSwitch } from './Theme.jsx';
import { createBoard, bonusList, describeNode, BASES, ITEMS, figColor, boltPath, chevronPath, crossPath, shieldPath, drawItem, drawEpic } from './board.js';
import { openTutorial } from './tutorial.js';
import { useLang } from './i18n.js';
import { coopResult, teamsResult, teamOutcome, infectionResult, infectionOutcome, infectionRows } from './teams.mjs';
import { relayResult, relayOutcome, relayRows, relayHud, relayHint } from './relay.mjs';
import { modeOf, bossResult, bossOutcome, bossRows, bossHud } from './boss.mjs';
import './game.css';

const G = globalThis;          // buildMap, baseAt, jumpTargets, canPlaceMine, epicOf, canSwordStrike (rules.js)
const MAX_SEATS = 4;           // match seats per game (matches GAME_SEATS on the server)
const MAX_QUEUE = 3;           // more queued states than this (background tab) → skip animations
const AUTO_END_MS = 450;       // nothing left to spend → end the turn, as index.html does
const LOG_MAX = 200;
const PIPS = 8;                // 2d4: at most 8 actions
const RECORD_KEY = 'dnaMp.coopBest';   // local co-op record (best rounds survived) of this browser
const isZid = tid => typeof tid === 'string' && tid[0] === 'z';
// Infection: pid is infected (alive or down) in state st (rules.js isInfected: team TEAM_I in mode 'infection').
const isInf = (st, pid) => !!st && !!G.isInfected && G.isInfected(st, pid);
// Infection: the human sharing the local infected's node that it may bite now, or -1.
const biteTarget = (st, me) => !st || !G.canBite ? -1 : st.players.findIndex(p => G.canBite(st, me, p.id));
// Knockout log line: relay players respawn (relayKo), elsewhere they are eliminated (elim).
const koEntry = (st, pid, who) => ({ tag: st.mode === 'relay' ? 'relayKo' : 'elim', data: { pid, who }, cls: 'big' });

function readRecord() {
  try { const r = JSON.parse(localStorage.getItem(RECORD_KEY) || 'null'); return r && typeof r.rounds === 'number' ? r : null; } catch { return null; }
}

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

// Player list order: teams mode groups the list (own team first with "Your team" / "Opponents" headers;
// spectators "Team 1" / "Team 2"); infection groups Humans, then Infected (faction from players[i].team);
// other modes keep seat order. Header rows are { head, team }.
function playerOrder(s, me, teams) {
  if (s.mode === 'infection') {
    const out = [];
    [0, 1].forEach(tm => {
      const ps = s.players.filter(p => (isInf(s, p.id) ? 1 : 0) === tm);
      if (ps.length) out.push({ head: tm ? 'inf_team_infected' : 'inf_team_humans', team: tm }, ...ps);
    });
    return out;
  }
  if (!teams) return s.players;
  const mine = me >= 0 && s.players[me] ? s.players[me].team : null;
  const first = mine === 1 ? 1 : 0;
  const out = [];
  [first, 1 - first].forEach(tm => {
    const ps = s.players.filter(p => (p.team === 1 ? 1 : 0) === tm);
    if (!ps.length) return;
    out.push({ head: mine === null ? (tm ? 'team_2' : 'team_1') : tm === mine ? 'team_yours' : 'team_opponents', team: tm });
    out.push(...ps);
  });
  return out;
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
  return !blocked && !!s && me >= 0 && s.over === null && !s.zphase && s.turn === me &&
    !!s.players[me] && s.players[me].alive && !s.players[me].isBot;
}

// What displayName needs, snapshotted when the event is logged, so a later language switch
// re-translates the name while "(bot)" / profile stay historically accurate.
function snap(st, pid) {
  if (isZid(pid)) return st && st.boss && st.boss.id !== null && 'z' + st.boss.id === pid ? { boss: true } : null;   // Polymerase
  const p = st && st.players[pid];
  return p ? { human: p.human, isBot: p.isBot, profile: p.profile, name: p.name } : null;
}

// Log entries and the die caption are data ({ tag, data }: event tag + pids + numbers + name
// snapshots). They are turned into plain text at render time with the current t (never HTML:
// player names are user input). ctx = { t, map, me, seats }.
// Roll text of a turn: the 2d4 pair "3+4=7" when known, then the shield penalty if any.
// Infected turns roll steps: 2d4 + INFECT_PLUS, shown as "3+2+1=6" (data.plus). A relay carrier's
// single d4 (RELAY_CARRIER_DICE) has no dice array: it shows as a plain die.
function rollText(data, tr) {
  const { roll, actions, shield, dice } = data;
  const r = !dice ? roll : data.plus !== undefined ? tr('dice_plus', { a: dice[0], b: dice[1], c: data.plus, sum: roll })
    : tr('dice_pair', { a: dice[0], b: dice[1], sum: roll });
  if (data.steps) return tr('log_roll_steps', { roll: r, n: actions });
  if (!shield) return dice ? tr('log_roll_dice', { roll: r, n: actions }) : tr('log_roll_plain', { n: actions });
  return actions < roll ? tr('log_roll_shield_reduced', { roll: r, n: actions }) : tr('log_roll_shield_min', { roll: r, n: actions });
}
const tierCat = (tr, d) => ({ tier: tr('epic_tier_' + d.tier), cat: tr('epic_cat_' + d.cat) });

function renderLogEntry(entry, ctx) {
  const { t: tr, map, me, seats } = ctx;
  const { tag, data } = entry;
  const nm = (pid, sn) => isZid(pid) ? (sn && sn.boss ? tr('boss_name') : tr('zombie_name', { n: pid.slice(1) })) : displayName(sn, seats[pid], pid, me, tr);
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
  // teams: the owner's hidden-mine lines say "only your team sees it"
  if (tag === 'mineSet') return tr(data.hidden && data.team && data.pid === me ? 'log_mine_set_hidden_team'
    : you(data.hidden ? 'log_mine_set_hidden' : 'log_mine_set', data.pid), { name: nm(data.pid, data.who), node });
  if (tag === 'mineGone') return tr(data.hidden && data.team && data.owner === me ? 'log_mine_gone_hidden_team'
    : you(data.hidden ? 'log_mine_gone_hidden' : 'log_mine_gone', data.owner), { name: nm(data.owner, data.ow), node });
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
  // infection
  if (tag === 'bite') {
    const outcome = !data.shielded ? tr('log_sword_dmg', { dmg: data.damage }) : tr(data.epicShield ? 'log_bite_epic_shielded' : 'log_bite_shielded');
    return tr('log_bite', { name: nm(data.pid, data.who), target: nm(data.target, data.tgt), outcome });
  }
  if (tag === 'infect') return data.pid === me ? tr('log_infect_you') : tr('log_infect', { name: nm(data.pid, data.who) });
  if (tag === 'infDown') return tr(you('log_inf_down', data.pid), { name: nm(data.pid, data.who), by: nm(data.by, data.bw) });
  if (tag === 'infRise') return data.pid === me ? tr('log_inf_rise_you') : tr('log_inf_rise', { name: nm(data.pid, data.who) });
  if (tag === 'overInf') return tr(data.key, { n: data.n });
  // relay
  if (tag === 'relayKo') return tr(you('log_relay_ko', data.pid), { name: nm(data.pid, data.who) });
  if (tag === 'relayPick') return tr(you('log_relay_pick', data.pid), { name: nm(data.pid, data.who), node });
  if (tag === 'relayDrop') return tr(you(data.cause === 'jump' ? 'log_relay_drop_jump' : 'log_relay_drop', data.pid), { name: nm(data.pid, data.who), node });
  if (tag === 'relayDeliver') return tr(you('log_relay_deliver', data.pid), { name: nm(data.pid, data.who), s: data.score, w: G.RELAY_WIN });
  if (tag === 'relaySpot') return tr('log_relay_spot', { node });
  if (tag === 'relayReset') return tr('log_relay_reset', { node });
  if (tag === 'relayRespawn') return tr(you('log_relay_respawn', data.pid), { name: nm(data.pid, data.who), node });
  if (tag === 'overRelay') {
    const head = data.winner === null ? '' : (data.winner === me ? tr('log_over_you') : tr('log_over_other', { name: nm(data.winner, data.who) })) + ' ';
    return head + tr(data.key, { n: data.n });
  }
  if (tag === 'overTeam') return data.winTeam === 0 || data.winTeam === 1 ? tr('log_over_team', { n: data.winTeam + 1 }) : tr('end_match_over');
  if (tag === 'newmatch') return tr('log_newmatch_mp', { you: tr('you') });
  // co-op: zombie lines (one per attacking zombie, spawns / vanished drops merged per message)
  if (tag === 'zphase') return tr('log_z_phase', { n: data.n });
  if (tag === 'zattack') {
    const parts = [];
    if (data.dmg) parts.push(tr('z_out_dmg', { dmg: data.dmg }));
    if (data.shielded) parts.push(tr('z_out_shield', { n: data.shielded }));
    const outcome = parts.join(', ') || tr('z_out_none');
    if (data.boss) return data.pid === me ? tr('log_boss_attack_you', { outcome }) : tr('log_boss_attack', { name: nm(data.pid, data.who), outcome });
    return data.pid === me ? tr('log_z_attack_you', { n: data.id, outcome }) : tr('log_z_attack', { n: data.id, name: nm(data.pid, data.who), outcome });
  }
  if (tag === 'zmine' && data.boss) return tr(data.owner === me ? 'log_boss_mine_you' : 'log_boss_mine', { owner: nm(data.owner, data.ow), node });
  if (tag === 'zmine') return tr(data.owner === me ? 'log_z_mine_you' : 'log_z_mine', { n: data.id, owner: nm(data.owner, data.ow), node });
  if (tag === 'zdie') {
    const drop = data.drop ? tr('log_z_drop', { item: tr('item_' + data.drop + '_name') }) : '';
    if (data.boss) return data.mine ? tr(data.by === me ? 'log_boss_die_mine_you' : 'log_boss_die_mine', { name: nm(data.by, data.bw) })
      : tr(data.by === me ? 'log_boss_die_you' : 'log_boss_die', { name: nm(data.by, data.bw) });
    if (data.mine) return tr(data.by === me ? 'log_z_die_mine_you' : 'log_z_die_mine', { n: data.id, name: nm(data.by, data.bw), drop });
    return tr(data.by === me ? 'log_z_die_you' : 'log_z_die', { n: data.id, name: nm(data.by, data.bw), drop });
  }
  if (tag === 'zspawn') return tr('log_z_spawn', { n: data.n });
  // Polymerase (boss variant)
  if (tag === 'bossEnter') return tr('log_boss_enter', { hp: data.hp });
  if (tag === 'bossShed') return tr('log_boss_shed', { n: data.n });
  if (tag === 'bossMove') return tr('log_boss_move', { n: data.n, pos: data.pos, len: data.len });
  if (tag === 'bossSkip') return tr('log_boss_skip');
  if (tag === 'bossStall') return tr('log_boss_stall', { hp: data.hp });
  if (tag === 'overBoss') return tr(data.key, { n: data.n });
  if (tag === 'dpick') return tr(you('log_drop_pick', data.pid), { name: nm(data.pid, data.who), item: tr('item_' + data.item + '_name') });
  if (tag === 'dgone') return tr('log_drop_gone', { n: data.n });
  if (tag === 'zover') return tr('log_z_over', { n: data.rounds, k: data.zombiesKilled });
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
  const [bossFlash, setBossFlash] = useState(0);   // bumped by each bossStall fx: the boss bar flashes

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
      onBite: pid => intent({ t: 'bite', target: pid }),
      onStrike: pid => { L.strikeMode = false; setStrikeMode(false); intent({ t: 'strike', target: pid }); },
      onJump: id => { L.jumpMode = false; setJumpMode(false); intent({ t: 'jump', to: id }); }
    });
    // Space / "Mine" button: drop a mine on the own node (rules.canPlaceMine decides, the server too).
    L.mine = () => { if (canAct() && G.canPlaceMine && G.canPlaceMine(shown, L.me)) intent({ t: 'mine' }); };
    L.canMine = () => canAct() && !!G.canPlaceMine && G.canPlaceMine(shown, L.me);
    // B / "Bite" button (infection): bite the human sharing the own node (rules.canBite decides, the server too).
    L.bite = () => { if (!canAct()) return; const tid = biteTarget(shown, L.me); if (tid >= 0) intent({ t: 'bite', target: tid }); };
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
    // Co-op log merging: one line per attacking zombie (its hits summed), spawns and vanished drops per message.
    let zacc = null, zspawn = 0, bshed = 0, dgone = 0, zmineAt = {};
    function flushAttack() {
      if (!zacc) return;
      const a = zacc;
      zacc = null;
      pushLog([{ tag: 'zattack', data: a, cls: a.dmg ? 'hit' : '' }]);
      if (a.killed) pushLog([{ tag: 'elim', data: { pid: a.pid, who: a.who }, cls: 'big' }]);
    }
    function flushZ() {
      flushAttack();
      if (zspawn) { pushLog([{ tag: 'zspawn', data: { n: zspawn }, cls: 'sys' }]); zspawn = 0; }
      if (bshed) { pushLog([{ tag: 'bossShed', data: { n: bshed }, cls: 'sys' }]); bshed = 0; }
      if (dgone) { pushLog([{ tag: 'dgone', data: { n: dgone }, cls: 'sys' }]); dgone = 0; }
    }

    // Log lines + die caption for one event, stored as data (translated at render time).
    function describe(ev, st) {
      const pid = ev.pid;
      const who = snap(st, pid);
      if (ev.type !== 'zombieHit' && ev.type !== 'epicAbsorb' && ev.type !== 'epicExpire') flushAttack();
      if (ev.type === 'turn' || ev.type === 'over') flushZ();
      if (ev.type === 'zombiePhase') {
        if (ev.queue && ev.queue.length) pushLog([{ tag: 'zphase', data: { n: ev.queue.length }, cls: 'sys' }]);
        return;
      }
      if (ev.type === 'zombieHit') {
        if (!zacc || zacc.id !== ev.id || zacc.pid !== pid) { flushAttack(); zacc = { id: ev.id, pid, who, hits: 0, dmg: 0, shielded: 0, killed: false, boss: !!ev.boss }; }
        zacc.hits++;
        zacc.dmg += ev.damage || 0;
        if (ev.shielded) zacc.shielded++;
        delete absorbed[pid];
        if (ev.killed) { zacc.killed = true; flushAttack(); }
        return;
      }
      if (ev.type === 'zombieMine') {
        zmineAt[ev.id] = true;
        pushLog([{ tag: 'zmine', data: { id: ev.id, owner: ev.owner, ow: snap(st, ev.owner), node: ev.node, boss: !!ev.boss }, cls: 'hit' }]);
        return;
      }
      if (ev.type === 'zombieDie') {
        const mine = !!zmineAt[ev.id];
        delete zmineAt[ev.id];
        pushLog([{ tag: 'zdie', data: { id: ev.id, by: ev.by, bw: snap(st, ev.by), drop: ev.drop || null, mine, boss: !!ev.boss }, cls: ev.boss || ev.by === L.me ? 'big' : 'hit' }]);
        return;
      }
      if (ev.type === 'zombieSpawn' && ev.boss) { pushLog([{ tag: 'bossEnter', data: { hp: ev.hp }, cls: 'big' }]); return; }
      if (ev.type === 'zombieSpawn' && ev.from !== undefined && ev.from !== null) { bshed++; return; }
      if (ev.type === 'zombieSpawn') { zspawn++; return; }
      if (ev.type === 'zombieMove' && ev.boss) {
        const path = ev.path || [], route = (st.boss && st.boss.route) || [];
        if (ev.stalled) pushLog([{ tag: 'bossSkip', data: {}, cls: 'sys' }]);
        else pushLog([{ tag: 'bossMove', data: { n: Math.max(0, path.length - 1), pos: route.indexOf(path[path.length - 1]), len: route.length - 1 }, cls: 'sys' }]);
        return;
      }
      if (ev.type === 'bossStall') { pushLog([{ tag: 'bossStall', data: { hp: ev.hp }, cls: 'big' }]); setBossFlash(f => f + 1); return; }
      if (ev.type === 'dropGone') { dgone++; return; }
      if (ev.type === 'dropPick') { pushLog([{ tag: 'dpick', data: { pid, who, item: ev.item }, cls: 'sys' }]); return; }
      if (ev.type === 'turn') {
        const p = st.players[pid];
        const inf = isInf(st, pid);
        const shield = !inf && (!!(p && p.shield) || ev.actions < ev.roll);
        const ld = Array.isArray(st.lastDice) ? st.lastDice : [];
        const plus = inf ? (G.INFECT_PLUS || 1) : 0;
        const dice = ld.length === 2 && ld[0] + ld[1] + plus === ev.roll ? ld.slice() : null;
        const data = { pid, who, roll: ev.roll, actions: ev.actions, shield, dice, steps: inf, plus: dice && inf ? plus : undefined };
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
        if (ev.kills && st.mode !== 'infection') pushLog([koEntry(st, ev.target, tgt)]);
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
        // co-op: hidden mines are seen by the whole team, so the log does not say "only you see it"
        pushLog([{ tag: 'mineSet', data: { pid, who, node: ev.node, hidden: !!ev.hidden && st.mode !== 'coop', team: st.mode === 'teams' || st.mode === 'infection' }, cls: 'sys' }]);
      } else if (ev.type === 'mineGone') {
        pushLog([{ tag: 'mineGone', data: { owner: ev.owner, ow: snap(st, ev.owner), node: ev.node, hidden: !!ev.hidden && st.mode !== 'coop', team: st.mode === 'teams' || st.mode === 'infection' }, cls: 'sys' }]);
      } else if (ev.type === 'swordHit') {
        const tgt = snap(st, ev.target);
        const data = { pid, who, target: ev.target, tgt, damage: ev.damage, shielded: !!ev.shielded, epicShield: !!absorbed[ev.target] };
        delete absorbed[ev.target];
        pushLog([{ tag: 'swordHit', data, cls: ev.shielded ? '' : 'hit' }]);
        if (ev.kills && st.mode !== 'infection') pushLog([koEntry(st, ev.target, tgt)]);
      } else if (ev.type === 'swordStep') {
        pushLog([{ tag: 'swordStep', data: { pid, who, to: ev.to }, cls: 'sys' }]);
      } else if (ev.type === 'mineHit') {
        const data = { pid, who, owner: ev.owner, ow: snap(st, ev.owner), node: ev.node, damage: ev.damage,
          shielded: !!ev.shielded, hidden: !!ev.hidden, epicShield: !!absorbed[pid] };
        delete absorbed[pid];
        pushLog([{ tag: 'mineHit', data, cls: ev.shielded ? '' : 'hit' }]);
        if (ev.kills && st.mode !== 'infection') pushLog([koEntry(st, pid, who)]);
      } else if (ev.type === 'timeout') {
        pushLog([{ tag: 'timeout', data: { pid, who }, cls: 'sys' }]);
      } else if (ev.type === 'botTakeover') {
        pushLog([{ tag: 'takeover', data: { pid, who }, cls: 'sys' }]);
      } else if (ev.type === 'humanBack') {
        pushLog([{ tag: 'humanBack', data: { pid, who }, cls: 'sys' }]);
      } else if (ev.type === 'over' && ev.result && ev.result.mode === 'coop' && ev.result.boss) {
        const o = bossOutcome(ev.result);
        if (o) pushLog([{ tag: 'overBoss', data: { key: o.key, n: o.n }, cls: 'big' }]);
      } else if (ev.type === 'over' && ev.result && ev.result.mode === 'coop') {
        pushLog([{ tag: 'zover', data: { rounds: ev.result.rounds, zombiesKilled: ev.result.zombiesKilled }, cls: 'big' }]);
      } else if (ev.type === 'bite') {
        const tgt = snap(st, ev.target);
        pushLog([{ tag: 'bite', data: { pid, who, target: ev.target, tgt, damage: ev.damage, shielded: !!ev.shielded, epicShield: !!absorbed[ev.target] }, cls: ev.shielded ? '' : 'hit' }]);
        delete absorbed[ev.target];
      } else if (ev.type === 'infect') {
        pushLog([{ tag: 'infect', data: { pid, who }, cls: 'big' }]);
      } else if (ev.type === 'infectDown') {
        pushLog([{ tag: 'infDown', data: { pid, who, by: ev.by, bw: snap(st, ev.by) }, cls: ev.by === L.me ? 'big' : 'hit' }]);
      } else if (ev.type === 'infectRise') {
        pushLog([{ tag: 'infRise', data: { pid, who }, cls: 'sys' }]);
      } else if (ev.type === 'relayPick' || ev.type === 'relayDrop' || ev.type === 'relayDeliver' || ev.type === 'relayRespawn') {
        const tag = ev.type;
        pushLog([{ tag, data: { pid, who, node: ev.node, cause: ev.cause, score: ev.score }, cls: tag === 'relayDeliver' ? 'big' : tag === 'relayDrop' ? 'hit' : 'sys' }]);
      } else if (ev.type === 'relaySpot' || ev.type === 'relayReset') {
        pushLog([{ tag: ev.type, data: { node: ev.node }, cls: 'sys' }]);
      } else if (ev.type === 'over' && ev.result && ev.result.mode === 'relay') {
        const o = relayOutcome(ev.result);
        if (o) pushLog([{ tag: 'overRelay', data: { key: o.key, n: o.n, winner: o.winner, who: o.winner !== null ? snap(st, o.winner) : null }, cls: 'big' }]);
      } else if (ev.type === 'over' && ev.result && ev.result.mode === 'infection') {
        const o = infectionOutcome(ev.result, L.me);
        if (o) pushLog([{ tag: 'overInf', data: { key: o.key, n: o.n }, cls: 'big' }]);
      } else if (ev.type === 'over' && ev.result && ev.result.mode === 'teams') {
        pushLog([{ tag: 'overTeam', data: { winTeam: ev.result.winTeam }, cls: 'big' }]);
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
        if (fresh) { setLog([]); setDie(null); setBossFlash(0); }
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
          zmineAt = {};
          for (const ev of events) {
            if (!alive) return;
            describe(ev, st);
            // Short-circuit: with a backlog (background tab, slow frames) only log, don't animate.
            if (prev && !fresh && queue.length < MAX_QUEUE) await board.play(ev);
          }
          flushZ();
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
      L.bite = null;
    };
  }, [map]);   // not lang: a switch must not reset the session (log, pending, auto-end)

  // Language switch: re-translate the board in place; log, die and status re-render from data.
  useEffect(() => { if (boardRef.current) boardRef.current.relabel(t); }, [lang]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Re-evaluate highlights whenever an input gate changes (tutorial, room status, seat).
  useEffect(() => { if (live.current.gateChanged) live.current.gateChanged(); }, [tutOpen, room.status, me, busy, pending, jumpMode, strikeMode]);

  // Keys: Space = mine (intercepted only while a mine can be placed; otherwise a focused button gets it),
  // J = jump toggle, K = strike toggle, B = bite (infection), Esc = leave jump / strike mode.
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
      else if ((e.key === 'b' || e.key === 'B') && !e.repeat) { if (live.current.bite) live.current.bite(); }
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

  // Co-op local record (best rounds survived), evaluated once when a match of a seated player ends.
  const [record, setRecord] = useState(null);   // { best, isNew } for the ended match
  const recDone = useRef(false);
  const vs = view ? view.state : null;
  const overNow = room.status === 'ended' || (vs && vs.over !== null);
  const coopOver = !!overNow && ((vs ? modeOf(vs) : room.mode) === 'coop');   // survival co-op only (no Polymerase record)
  useEffect(() => {
    if (!coopOver) { recDone.current = false; setRecord(null); return; }
    if (recDone.current || me < 0) return;
    const res = coopResult(room, vs);
    if (!res) return;
    recDone.current = true;
    const prevRec = readRecord();
    // the record remembers which match set it, so a reload on the end screen still says "New record!"
    const game = room.gameId ? room.code + '/' + room.gameId : null;
    if (prevRec && game && prevRec.game === game) { setRecord({ best: prevRec.rounds, isNew: true }); return; }
    const isNew = !prevRec || res.rounds > prevRec.rounds;
    if (isNew) { try { localStorage.setItem(RECORD_KEY, JSON.stringify({ rounds: res.rounds, kills: res.zombiesKilled, at: Date.now(), game })); } catch {} }
    setRecord({ best: isNew ? res.rounds : prevRec.rounds, isNew });
  }, [coopOver, me, room, vs]);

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
    ? Object.keys(G.strikeTargets(s, me)).length + s.players.filter(p => p.id !== me && G.canSwordStrike(s, me, p.id)).length +
      (s.zombies || []).filter(z => G.canSwordStrike(s, me, 'z' + z.id)).length : 0;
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
  // mode for badges / panels: a live Polymerase game is engine mode 'coop' + state.boss (modeOf says 'boss')
  const gmode = (s ? modeOf(s) : room.mode) || 'versus';
  const boss = gmode === 'boss';
  const coop = gmode === 'coop' || boss;   // the co-op rules (zombies, kills, drops) hold in the boss variant too
  const teams = gmode === 'teams';
  const infection = gmode === 'infection';
  // infection: the local seat's faction now (players[me].team, never room seat.team), the bite on offer, the end result
  const infMe = infection && me >= 0 && isInf(s, me);
  const biteTid = infMe && myTurnOpen ? biteTarget(s, me) : -1;
  const biteCap = G.INFECT_BITE_CAP || 2;
  const humanHere = infMe && myP && myP.alive && s.players.some(p => p.id !== me && p.alive && !isInf(s, p.id) && p.node === myP.node);
  const infRes = infection && isOver ? infectionResult(room, s) : null;
  const infOut = infRes ? infectionOutcome(infRes, me) : null;
  // relay: the end result (score per seat, cap / draw) and the HUD (primer whereabouts, scores, hold)
  const relay = gmode === 'relay';
  const relRes = relay && isOver ? relayResult(room, s, G.RELAY_WIN) : null;
  const relOut = relRes ? relayOutcome(relRes) : null;
  const zphase = !!(s && s.zphase && s.over === null);
  const result = coop && !boss && isOver ? coopResult(room, s) : null;
  // Polymerase: the raid result (outcome, round, boss HP, damage per seat) and the HUD bar
  const bRes = boss && isOver ? bossResult(room, s, G.BOSS_HP_PER) : null;
  const bOut = bRes ? bossOutcome(bRes) : null;
  const bh = boss && s ? bossHud(s, G.BOSS_HP_PER, G.BOSS_SEG, G.BOSS_ENTRY_ROUND) : null;
  // teams: outcome from the match result's teams (seat.team may already be changed for the rematch)
  const teamOut = teams && isOver ? teamOutcome(teamsResult(room, s), me) : null;
  const endTitle = isOver
    ? (boss ? (bOut ? t(bOut.key, { n: bOut.n }) : t('end_match_over'))
       : coop ? t('coop_end_title', { n: result ? result.rounds : 0 })
       : teams ? (teamOut ? t(teamOut.key, { n: teamOut.n }) : t('end_match_over'))
       : infection ? (infOut ? t(infOut.key, { n: infOut.n }) : t('end_match_over'))
       : relay ? (!relOut ? t('end_match_over') : relOut.winner === null ? t('relay_end_draw', { n: relOut.n })
         : relOut.winner === me ? t('end_you_win') : t('end_other_win', { name: pname(relOut.winner) }))
       : winner === null || winner === undefined ? t('end_bots_win')
       : winner === me ? t('end_you_win')
       : t('end_other_win', { name: pname(winner) }))
    : '';
  const showEnd = isOver && !busy && !endHidden;
  const meDead = s && me >= 0 && s.players[me] && !s.players[me].alive;
  const myTeam = s && me >= 0 && s.players[me] ? s.players[me].team : null;
  const mateAlive = teams && meDead && s.players.some(p => p.id !== me && p.alive && p.team === myTeam);
  const nextPlayers = room.status === 'ended' ? room.seats.filter(x => x.next) : [];
  const nextLine = nextPlayers.length
    ? t('next_match_line', { players: nextPlayers.map(x => (x.you ? t('you').toLowerCase() : x.name)).join(', '), bots: nextPlayers.length < 4 ? t('next_match_bots') : '' })
    : '';

  let status = '';
  if (s) {
    if (isOver) status = endTitle + '.';
    else if (zphase) status = t('status_zombies');
    else if (s.turn === me) status = myTurnOpen ? (jumpOn ? t('status_jump_mode') : strikeOn ? t('status_strike_mode') : t(infMe ? 'status_your_turn_inf' : 'status_your_turn')) : t('status_your_turn_wait');
    else status = t('status_their_turn', { name: pname(s.turn) });
  }
  const secs = deadline !== null ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
  const timerMine = s && s.turn === me;

  function newMatch() { send({ t: 'start' }); }
  // Host: mode of the next match (only while the room is not playing).
  const modeSwitch = isHost && room.status === 'ended'
    ? <ModeSwitch mode={room.mode} onPick={m => setRoomMode(m)} /> : null;
  // Teams rematch: own team for the next match (room seat; only while it holds a seat for it).
  const nextSeat = room.status === 'ended' && myIdx >= 0 ? room.seats[myIdx] : null;
  const nextTeam = nextSeat && nextSeat.next ? (nextSeat.team === 1 ? 1 : 0) : null;
  const teamPick = room.mode === 'teams' && nextTeam !== null ? (
    <div className="team-pick">
      <span className="meta">{t('team_yours')}:</span>
      <span className={'team-name t' + nextTeam}>{t(nextTeam ? 'team_2' : 'team_1')}</span>
      <button type="button" className="secondary btn btn-sm btn-secondary" onClick={() => setTeam(1 - nextTeam)}>{t('team_switch')}</button>
    </div>
  ) : null;
  const myKills = coop && s && s.stats && me >= 0 ? (s.stats.kills && s.stats.kills[me]) || 0 : null;
  const myBossDmg = boss && s && s.stats && me >= 0 ? (s.stats.bossDmg && s.stats.bossDmg[me]) || 0 : null;
  // Boss bar: top of the board (pointer-events none, visible on phones too): segmented HP (BOSS_SEG HP per
  // cell) with the HP number, then the route progress pos / last with the 3' goal at the right.
  const bossBar = bh && !isOver ? (
    <div className={'boss-bar' + (bh.stall ? ' stalled' : '') + (bh.entered ? '' : ' waiting')} key={'bb' + bossFlash}
      data-flash={bossFlash ? '1' : undefined} aria-label={t('boss_bar_aria', { hp: bh.hp, max: bh.maxHp, pos: bh.pos, len: bh.last })}>
      <div className="boss-bar-head">
        <b>{t('boss_name')}</b>
        <span className="boss-hp-num">{t('z_hp', { n: bh.hp, max: bh.maxHp })}</span>
        {bh.stall && <span className="boss-stall-chip">{t('boss_stalled')}</span>}
        {!bh.entered && <span className="boss-wait">{t('boss_enters', { n: bh.enterRound })}</span>}
      </div>
      <div className="boss-cells">
        {bh.cells.map((c, i) => (
          <span key={i} className="boss-cell" style={{ flexGrow: c.size }}><i style={{ width: Math.round(c.fill * 100) + '%' }} /></span>
        ))}
      </div>
      <div className="boss-route-bar" title={t('boss_route', { pos: bh.pos, len: bh.last })}>
        <i style={{ width: Math.round(bh.progress * 100) + '%' }} />
        <span className="boss-goal-mark">{t('boss_goal')}</span>
      </div>
    </div>
  ) : null;
  function doBite() { if (live.current.bite) live.current.bite(); }
  const infCount = infection && s ? s.players.filter(p => isInf(s, p.id)).length : 0;
  function endTurn() { if (live.current.intent) live.current.intent({ t: 'end' }); }
  // Relay HUD: where the primer is (its spot / pending spot / dropped / carried, bonds from the carrier's
  // home), the next spot, deliveries per seat, round / RELAY_ROUNDS, the carrier's hold count; then the
  // local player's hint (desktop only; phones keep one compact line above the bottom bar).
  let relayHudEl = null;
  const rh = relay && s && !isOver ? relayHud(s, G.relaySpots(map)) : null;
  if (rh) {
    const nodeTxt = id => describeNode(map, id, t);
    const bonds = pid => { const p = s.players[pid]; return p ? G.distances(map, p.node)[p.home] : 0; };
    const where = rh.kind === 'carried'
      ? (rh.carrier === me ? t('relay_hint_carry', { n: bonds(me) }) : t('relay_carrier', { name: pname(rh.carrier), n: bonds(rh.carrier) }))
      : t(rh.kind === 'dropped' ? 'relay_primer_dropped' : rh.kind === 'pending' ? 'relay_primer_pending' : 'relay_primer_at', { node: nodeTxt(rh.node) });
    const hk = relayHint(s, me);
    const hint = !hk || hk === 'relay_hint_carry' || spectator ? null
      : t(hk, { name: rh.carrier !== null ? pname(rh.carrier) : '' });
    const holdMax = G.RELAY_HOLD || 5;
    relayHudEl = (
      <div className="relay-hud">
        <div className="relay-line">
          <span className="relay-where" title={where}>{where}</span>
          <span className="relay-next">{t('relay_next', { node: nodeTxt(rh.next) })}</span>
          <span className="relay-scores" title={t('relay_scores_title', { w: G.RELAY_WIN })}>
            {rh.score.map((sc, pid) => (
              <span key={pid} className={'relay-score' + (rh.carrier === pid ? ' carrier' : '')} style={{ background: figColor(pid) }}
                title={pname(pid)}>{sc}<small>/{G.RELAY_WIN}</small></span>
            ))}
          </span>
          <span className="relay-round">{t('relay_round', { r: s.round, n: G.RELAY_ROUNDS })}</span>
          {rh.carrier !== null && (
            <span className={'relay-hold' + (rh.held >= holdMax - 1 ? ' warn' : '')} title={t('relay_hold_title', { max: holdMax })}>
              {t('relay_hold', { n: rh.held, max: holdMax })}
            </span>
          )}
        </div>
        {hint && <div className="relay-hint">{hint}</div>}
      </div>
    );
  }

  return (
    <div className="page game-page">
      <header>
        <Title sub={<>{code}<ModeBadge mode={gmode} /></>} />
        <div className="hdr-right">
          <button type="button" className="rules-btn" ref={rulesBtnRef} aria-haspopup="dialog" onClick={() => openRules()}>{t('tut0_title')}</button>
          <LangSwitch />
          <Theme />
          <button type="button" className="btn btn-secondary btn-sm" onClick={onLeave}>{t('btn_leave')}</button>
        </div>
      </header>
      <main className="game-main">
        <div className={'board-wrap' + (busy ? ' busy' : '') + (zphase ? ' zphase' : '') + (bossBar ? ' has-boss' : '')}>
          <svg ref={svgRef} className="board-svg" xmlns="http://www.w3.org/2000/svg" aria-label={t('game_loading')} />
          {!s && <p className="muted board-wait">{t('game_loading')}</p>}
          {bossBar}
        </div>
        <aside className="game-aside">
          <div className={'status' + (zphase ? ' zphase' : '')} role="status">{status}</div>
          {boss && s && s.stats && bh && (
            <div className="coop-stats boss-stats">
              <span>{t('boss_round')} <b>{s.round}</b></span>
              <span className="zcount">{t('boss_adds')} <b>{bh.adds}</b></span>
              <span>{t('coop_team_kills')} <b>{s.stats.zombiesKilled || 0}</b></span>
              {myBossDmg !== null && <span>{t('boss_my_dmg')} <b>{myBossDmg}</b></span>}
            </div>
          )}
          {coop && !boss && s && s.stats && (
            <div className="coop-stats">
              <span>{t('coop_survived')} <b>{s.stats.roundsSurvived || 0}</b></span>
              <span className="zcount">{t('coop_zombies')} <b>{(s.zombies || []).length}</b></span>
              <span>{t('coop_team_kills')} <b>{s.stats.zombiesKilled || 0}</b></span>
              {myKills !== null && <span>{t('coop_my_kills')} <b>{myKills}</b></span>}
            </div>
          )}
          {infection && s && !isOver && (
            <>
              {me >= 0 && s.players[me] && (
                <div className={'inf-role' + (infMe ? ' infected' : '')}>{infMe ? t('inf_role_infected') : t('inf_role_human', { n: G.INFECT_ROUNDS })}</div>
              )}
              <div className="coop-stats inf-stats">
                <span>{t('inf_status', { r: s.round, n: G.INFECT_ROUNDS, h: s.players.length - infCount, i: infCount })}</span>
                <span className="zcount">{t('inf_chip')}</span>
              </div>
            </>
          )}
          {meDead && !isOver && <div className="meta">{t(relay ? 'relay_ko_you' : infMe ? 'inf_down_you' : mateAlive ? 'teams_you_out' : 'dead_spectating')}</div>}
          {spectator && !isOver && <div className="meta">{t('spectating')}</div>}
          {/* actbar: the turn controls. Desktop: display: contents (same layout as before, ordered by CSS);
              phones: a fixed bottom bar (portrait) or a sticky panel footer (landscape). */}
          <div className="actbar" ref={actbarRef}>
          {relayHudEl}
          {secs !== null && (
            <div className={'timer' + (timerMine ? ' mine' : '') + (secs <= 10 ? ' low' : '')}>
              {timerMine ? t('timer_mine') : t('timer_theirs', { name: pname(s.turn) })}<b> {t('timer_secs', { n: secs })}</b>
            </div>
          )}
          <div className="row">
            {die && die.tag === 'turn' && die.data.dice && die.data.plus !== undefined ? (
              <div className="dice-pair pop" key={die.n} aria-label={t('dice_plus', { a: die.data.dice[0], b: die.data.dice[1], c: die.data.plus, sum: die.value })}>
                <div className="die small">{die.data.dice[0]}</div>
                <span className="dice-sum">+</span>
                <div className="die small">{die.data.dice[1]}</div>
                <span className="dice-sum">+{die.data.plus} = <b>{die.value}</b></span>
              </div>
            ) : die && die.tag === 'turn' && die.data.dice ? (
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
              <div className="actions">{t(infection && isInf(s, s.turn) ? 'lbl_steps' : 'lbl_actions')} <b>{s.actions}</b>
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
            {!spectator && humanHere && (
              <button type="button" className="bite-btn" disabled={biteTid < 0} onClick={doBite} title={t('btn_bite_title')}>
                {t('btn_bite', { n: Math.max(0, biteCap - (s.bites || 0)) })}<kbd>B</kbd>
              </button>
            )}
            {!spectator && !infMe && hasJump && (
              <button type="button" className="toggle" aria-pressed={jumpOn} disabled={!myTurnOpen || !jumpable.length}
                onClick={toggleJump} title={t('btn_jump_title')}>{t('btn_jump')}<kbd>J</kbd></button>
            )}
            {!spectator && !infMe && hasSword && (
              <button type="button" className="toggle" aria-pressed={strikeOn} disabled={!myTurnOpen || !strikeable}
                onClick={toggleStrike} title={t('btn_strike_title')}>{t('btn_strike')}<kbd>K</kbd></button>
            )}
            {!spectator && !infMe && mineCount > 0 && (
              <button type="button" disabled={!canMine} onClick={placeMine} title={t('btn_mine_title')}>
                {t('btn_mine', { n: mineCount })}<kbd>{t('key_space')}</kbd>
              </button>
            )}
            {!spectator && <button type="button" className="end-turn" disabled={!myTurnOpen} onClick={endTurn}>{t('lbl_end_turn')}</button>}
          </div>
          </div>
          {s && (
            <ul className="players">
              {playerOrder(s, me, teams).map(p => {
                if (p.head) return <li key={'h' + p.head} className={'team-head t' + p.team}>{t(p.head)}</li>;
                const seat = room.seats[p.id];
                const active = p.alive && s.over === null && s.turn === p.id;
                const b = p.alive ? G.baseAt(s, p.id) : null;
                const extras = [];
                if (b) extras.push(t('base_' + b + '_bonus') + ': ' + t('base_' + b + '_eff'));
                const pInf = infection && isInf(s, p.id);
                if (!p.alive) extras.push(t(pInf ? 'inf_down' : relay ? 'relay_down' : 'player_dead'));
                const chips = bonusList(s, p, t, me);
                const h = Math.max(0, p.hp);
                return (
                  <li key={p.id} className={!p.alive ? 'dead' : active ? 'active' : ''}>
                    <span className={'chip' + (teams && (p.team === 0 || p.team === 1) ? ' team-' + p.team : '') + (pInf ? ' inf' : '')} style={{ background: figColor(p.id) }}>{p.id === me ? t('you') : p.id + 1}</span>
                    <div>
                      <div>
                        {pname(p.id)}
                        {p.id === me && p.name ? <span className="meta"> ({p.name})</span> : null}
                        {p.human && !p.isBot && seat && !seat.connected ? <span className="meta"> {t('reconnecting_tag')}</span> : null}
                        {coop && s.stats ? <span className="kills" title={t('kills_title')}>{t('kills_short', { n: (s.stats.kills && s.stats.kills[p.id]) || 0 })}</span> : null}
                        {relay && s.relay ? <span className="kills" title={t('relay_scores_title', { w: G.RELAY_WIN })}>{s.relay.score[p.id]}/{G.RELAY_WIN}</span> : null}
                        {infection && s.stats ? <span className="kills" title={t('kills_inf_title')}>{t('kills_short', { n: (s.stats.kills && s.stats.kills[p.id]) || 0 })}</span> : null}
                      </div>
                      <div className="bonuses">
                        {chips.map(x => (
                          <span key={x.type} className={'bchip bchip-' + x.type + (x.tier ? ' ' + x.tier : '')} title={x.title}><BonusIcon b={x} />{x.chip}</span>
                        ))}
                        {extras.length ? <span className="meta">{extras.join(' · ')}</span> : null}
                        {!chips.length && !extras.length ? <span className="meta">{' '}</span> : null}
                      </div>
                    </div>
                    <span className="hp" title={t('hp_title', { n: h })}>{'♥'.repeat(h)}<span className="empty">{'♥'.repeat(Math.max(0, (pInf ? G.INFECT_HP || 4 : G.MAX_HP || 5) - h))}</span></span>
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
              {modeSwitch}
              {teamPick}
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
            {boss && bRes ? (
              <>
                {bOut && !bOut.won && <p>{t('boss_res_hp', { hp: bRes.boss.hp, max: bRes.boss.maxHp })}</p>}
                <ul className="coop-result boss-result">
                  {bossRows(bRes).map(r => (
                    <li key={r.pid}>
                      <span><span className="chip" style={{ background: figColor(r.pid), display: 'inline-flex', verticalAlign: 'middle', marginRight: 6 }}>{r.pid === me ? t('you') : r.pid + 1}</span>{r.pid === me ? ((room.seats[r.pid] && room.seats[r.pid].name) || pname(r.pid)) : pname(r.pid)}</span>
                      <b>{t('boss_res_row', { d: r.dmg, k: r.kills })}</b>
                    </li>
                  ))}
                </ul>
              </>
            ) : coop && result ? (
              <>
                <p>{t('coop_end_killed', { n: result.zombiesKilled })}</p>
                <ul className="coop-result">
                  {(result.kills || []).map((k, pid) => (
                    <li key={pid}><span><span className="chip" style={{ background: figColor(pid), display: 'inline-flex', verticalAlign: 'middle', marginRight: 6 }}>{pid === me ? t('you') : pid + 1}</span>{pid === me ? ((room.seats[pid] && room.seats[pid].name) || pname(pid)) : pname(pid)}</span><b>{t('kills_short', { n: k })}</b></li>
                  ))}
                </ul>
                {record && <p className={'coop-record' + (record.isNew ? ' new' : '')}>{record.isNew ? t('coop_new_record', { n: record.best }) : t('coop_record', { n: record.best })}</p>}
              </>
            ) : infection && infRes ? (
              <>
                {infOut && infOut.you && <p className={'inf-you' + (infRes.won[me] ? ' won' : '')}>{t(infOut.you)}</p>}
                <ul className="coop-result inf-result">
                  {infectionRows(infRes).map(r => (
                    <li key={r.pid} className={r.won ? 'won' : ''}>
                      <span>
                        <span className={'chip' + (r.team === 1 ? ' inf' : '')} style={{ background: figColor(r.pid), display: 'inline-flex', verticalAlign: 'middle', marginRight: 6 }}>{r.pid === me ? t('you') : r.pid + 1}</span>
                        {r.pid === me ? ((room.seats[r.pid] && room.seats[r.pid].name) || pname(r.pid)) : pname(r.pid)}
                        <span className="meta"> · {r.first ? t('inf_res_first') : r.infectedAt !== null ? t('inf_res_infected_at', { r: r.infectedAt }) : t('inf_res_human')}</span>
                      </span>
                      <b>{t('inf_res_row', { s: r.survived, k: r.kills, b: r.bites })}</b>
                    </li>
                  ))}
                </ul>
              </>
            ) : relay && relRes ? (
              <>
                {relOut && relOut.winner !== null && <p>{t(relOut.key, { n: relOut.n })}</p>}
                <ul className="coop-result relay-result">
                  {relayRows(relRes).map(r => (
                    <li key={r.pid} className={r.won ? 'won' : ''}>
                      <span><span className="chip" style={{ background: figColor(r.pid), display: 'inline-flex', verticalAlign: 'middle', marginRight: 6 }}>{r.pid === me ? t('you') : r.pid + 1}</span>{r.pid === me ? ((room.seats[r.pid] && room.seats[r.pid].name) || pname(r.pid)) : pname(r.pid)}</span>
                      <b>{t('relay_res_row', { s: r.score, w: G.RELAY_WIN })}</b>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>{meDead ? t('end_you_dead') : t('end_match_over')} {s ? t('end_round', { n: s.round }) : ''}</p>
            )}
            {modeSwitch && <div className="ov-mode"><span className="meta">{t('mode_next')}</span> {modeSwitch}</div>}
            {teamPick}
            {errMsg && <p className="field-error" role="alert">{errMsg}</p>}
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
