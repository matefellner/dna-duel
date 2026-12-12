// ponytail: copied from index.html — single player must stay one HTML + one JS
//
// SVG board for the multiplayer client. Drawing code is a port of index.html
// (el, icon paths, drawRoom/drawP/drawAtom/drawFigToken/drawItem/drawCountdown/
// drawBadge, buildBoard, renderBoard/Badges/Items/Reach, tooltips, tween, shot
// animation). Engine functions are the classic globals from /rules.js; they are
// only used for display (reach, hit chance, tooltips) — the server decides.
//
// createBoard(svg, { seq, t, onNode(id), onFig(pid), onJump(id)?, jumpMode()?, onStrike(pid)?, strikeMode()?, onBite(pid)?, name(pid), canAct() })
//   -> { render(state, me), refresh(), play(event) -> Promise, clearHover(), destroy() }
// canAct() is the caller's input gate (own turn, not animating, no intent in flight);
// refresh() re-applies reach/target highlights after that gate changes.
// Jump epic: jump targets get a dashed ring; a click on one that is not walkable sends onJump(id).
// jumpMode() true (the caller's "Jump" toggle) shows only the jump targets, so every click jumps.
// Sword epic: strikeMode() true (the caller's "Strike" toggle, K) shows only the strike targets (gold dashed
// rings on nodes and figures): a click strikes (a strike move via onNode, in place via onStrike), Shift+click
// on an enemy still shoots. Outside strike mode an enemy click shoots and its node is no walk target.
// t(key, params?) is the i18n translation function; falls back to English text if omitted.
// Co-op: zombies (state.zombies) are drawn as their own tokens with an HP bar; a click on one shoots it
// (onFig('z7')) or, in strike mode, strikes it (onNode / onStrike('z7')); allies are never targets.
// Zombie drops (state.drops) lie on the board with a vanish countdown.
// Infection: an infected player is drawn with the zombie skin (player size, HP bar, seat label) inside its
// seat ring; a down infected is hidden. For an infected actor, human nodes it can end on are walk targets
// (red ring), a click / tap on a reachable human token walks there (onNode) and on a co-located one bites
// (onBite(pid)). Humans shoot / strike the infected as usual, never each other.
// Relay: the primer token lies on its spot (or where it was dropped), the other spot carries a dimmed "next"
// marker, the carrier wears a primer badge, every player's home phosphate is outlined in its colour and the
// carrier's home glows (state.relay; the relay* fx update it during the animations).
// Polymerase (co-op + state.boss): its route is drawn under the figures (renderRoute), the boss is a larger
// zombie token (z.boss, no HP bar), the bossStall fx shows "Stalled!" on it.

const G = globalThis;   // buildMap, reachable, canShoot, hitChance, itemAt, ... (rules.js)

const SVGNS = 'http://www.w3.org/2000/svg';
// BASES: base letter → no translated text; use t('base_A_name') etc. via callers.
// Keys A/T/G/C used for CSS class lookups; colour handled by SVG gradients.
export const BASES = { A: {}, T: {}, G: {}, C: {} };
const RING = { C4: 1, O4: 1, C1: 1, C2: 1, C3: 1 };
const RING_ORDER = ['C4', 'O4', 'C1', 'C2', 'C3'];
export const STEP_MS = 150;   // figure animation per bond
export const SHOT_MS = 750;   // shot animation hold
export const JUMP_MS = 420;   // jump epic hop
export const Z_STEP_MS = 90;  // zombie walk per bond (a zombie beat is 500 ms on the server)
export const Z_HIT_MS = 170;  // one zombie attack
export const ZOMBIE_R = 15;   // zombie body radius (players are 24)
export const BOSS_R = 22;     // Polymerase boss body radius
const FIG_VAR = ['--f0', '--f1', '--f2', '--f3'];
const FIG_R = 24;             // figure body radius (atoms are 13, P is 17)
// ITEMS: type → colour only; display text fetched via t('item_TYPE_title') etc.
export const ITEMS = {
  heal:   { color: 'var(--heal)' },
  weapon: { color: 'var(--weapon)' },
  burst:  { color: 'var(--burst)' },
  speed:  { color: 'var(--speed)' },
  shield: { color: 'var(--shield-ring)' },
  mine:   { color: 'var(--mine)' }
};
// Countdown ring scale = RESPAWN_ROUNDS (rules.js).
export const ROOM_W = 100, ROOM_H = 112;

export function el(tag, attrs, parent, text) {
  const e = document.createElementNS(SVGNS, tag);
  for (const k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) e.setAttribute(k, attrs[k]);
  if (text !== undefined) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}
function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
export function figColor(pid) { return 'var(' + FIG_VAR[pid] + ')'; }

// Icon geometry shared by board items, figure badges and panel chips (k = scale, centred on x,y).
function P(x, y, k) { return (dx, dy) => (x + dx * k).toFixed(2) + ' ' + (y + dy * k).toFixed(2); }
export function boltPath(x, y, k) {
  const p = P(x, y, k);
  return 'M' + p(2, -9) + 'L' + p(-5, 1) + 'L' + p(-0.5, 1) + 'L' + p(-2, 9) + 'L' + p(5, -1.5) + 'L' + p(0.5, -1.5) + 'Z';
}
export function chevronPath(x, y, k) {
  const p = P(x, y, k);
  return 'M' + p(-6, -5) + 'L' + p(-1, 0) + 'L' + p(-6, 5) + 'M' + p(0.5, -5) + 'L' + p(5.5, 0) + 'L' + p(0.5, 5);
}
export function crossPath(x, y, k) {
  const p = P(x, y, k);
  return 'M' + p(-9, 0) + 'L' + p(9, 0) + 'M' + p(0, -9) + 'L' + p(0, 9);
}
// Heater shield: flat top, curved sides meeting in a point below.
export function shieldPath(x, y, k) {
  const p = P(x, y, k);
  return 'M' + p(-9, -10) + 'Q' + p(0, -13) + ' ' + p(9, -10) + 'L' + p(9, -1) +
         'Q' + p(8.5, 7) + ' ' + p(0, 12) + 'Q' + p(-8.5, 7) + ' ' + p(-9, -1) + 'Z';
}
// Mine spikes: 8 short rays around a body of radius ~7.
export function spikesPath(x, y, k) {
  let d = '';
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
    d += 'M' + (x + c * 6 * k).toFixed(2) + ' ' + (y + s * 6 * k).toFixed(2) + 'L' + (x + c * 11 * k).toFixed(2) + ' ' + (y + s * 11 * k).toFixed(2);
  }
  return d;
}
// Mine glyph (item, placed mine, epic icon): spiky dark body with a red light in the middle.
export function drawMine(g, x, y, k) {
  el('path', { d: spikesPath(x, y, k), 'class': 'mine-spikes', 'stroke-width': (2.6 * k).toFixed(2) }, g);
  el('circle', { cx: x, cy: y, r: 7 * k, 'class': 'mine-body' }, g);
  el('circle', { cx: x, cy: y, r: 2.4 * k, 'class': 'mine-light' }, g);
}

// ---------------------------------------------------------------- epic items
export const EPIC_CATS = ['heal', 'weapon', 'burst', 'speed', 'shield', 'camo', 'jump', 'mine', 'sword'];
// Category glyph in dark ink on the tier disc (k = scale, ~8 px half-size at k = 1).
export function drawEpicGlyph(g, cat, x, y, k) {
  const p = P(x, y, k);
  if (cat === 'heal') el('path', { d: crossPath(x, y, 0.75 * k), 'class': 'eg-line eg-heal', 'stroke-width': (3.6 * k).toFixed(2) }, g);
  else if (cat === 'weapon') {
    el('circle', { cx: x, cy: y, r: 4.2 * k, 'class': 'eg-line', 'stroke-width': (1.8 * k).toFixed(2) }, g);
    el('path', { d: crossPath(x, y, 0.85 * k), 'class': 'eg-line', 'stroke-width': (1.8 * k).toFixed(2) }, g);
  } else if (cat === 'burst') el('path', { d: boltPath(x, y, 0.85 * k), 'class': 'eg-fill' }, g);
  else if (cat === 'speed') el('path', { d: chevronPath(x, y, 0.95 * k), 'class': 'eg-line', 'stroke-width': (2.6 * k).toFixed(2) }, g);
  else if (cat === 'shield') el('path', { d: shieldPath(x, y, 0.72 * k), 'class': 'eg-fill' }, g);
  else if (cat === 'camo') {   // eye
    el('path', { d: 'M' + p(-9, 0) + 'Q' + p(0, -8) + ' ' + p(9, 0) + 'Q' + p(0, 8) + ' ' + p(-9, 0) + 'Z', 'class': 'eg-line', 'stroke-width': (1.8 * k).toFixed(2) }, g);
    el('circle', { cx: x, cy: y, r: 2.8 * k, 'class': 'eg-fill' }, g);
  } else if (cat === 'jump') {   // hop arc with an arrow head
    el('path', { d: 'M' + p(-8, 6) + 'Q' + p(0, -14) + ' ' + p(8, 6) + 'M' + p(3.5, 4.5) + 'L' + p(8, 6) + 'L' + p(9, 1), 'class': 'eg-line', 'stroke-width': (2.2 * k).toFixed(2) }, g);
  } else if (cat === 'mine') drawMine(g, x, y, 0.72 * k);
  else if (cat === 'sword') {   // diagonal blade with a cross-guard and pommel
    el('path', { d: 'M' + p(-6.5, 6.5) + 'L' + p(7.5, -7.5) + 'M' + p(-7.5, 2) + 'L' + p(-2, 7.5), 'class': 'eg-line', 'stroke-width': (2.4 * k).toFixed(2) }, g);
    el('circle', { cx: (x - 8.2 * k).toFixed(2), cy: (y + 8.2 * k).toFixed(2), r: (1.9 * k).toFixed(2), 'class': 'eg-fill' }, g);
  }
}
// Tier-framed epic token (k = 1: radius 15). Silver / gold disc + category glyph.
export function drawEpic(g, cat, tier, x, y, k) {
  k = k || 1;
  el('circle', { cx: x, cy: y, r: 15 * k, 'class': 'epic-disc epic-' + tier, 'stroke-width': (2.6 * k).toFixed(2) }, g);
  el('circle', { cx: x, cy: y, r: 11.5 * k, 'class': 'epic-inner', 'stroke-width': (1.2 * k).toFixed(2) }, g);
  drawEpicGlyph(g, cat, x, y, k);
}
// Small number bubble (epic warning / vanish countdown, own epic rounds left).
function drawBubble(g, x, y, txt, cls) {
  el('circle', { cx: x, cy: y, r: 8, 'class': 'bubble ' + (cls || '') }, g);
  el('text', { x, y: y + 0.5, 'class': 'bubble-text' }, g, txt);
}
// Pending epic: ghosted token, a tier-coloured ring that empties toward landing, rounds-left bubble.
export function drawEpicWarn(g, cat, tier, x, y, left) {
  const R = 21, C = 2 * Math.PI * R;
  const frac = Math.max(0, Math.min(1, left / (G.EPIC_WARN || 6)));
  el('circle', { cx: x, cy: y, r: R, 'class': 'cd-track epic-warn-track' }, g);
  el('circle', { cx: x, cy: y, r: R, 'class': 'cd-arc epic-warn-arc epic-' + tier,
    'stroke-dasharray': (C * frac).toFixed(2) + ' ' + C.toFixed(2), transform: 'rotate(-90 ' + x + ' ' + y + ')' }, g);
  const ghost = el('g', { 'class': 'epic-ghost' }, g);
  drawEpic(ghost, cat, tier, x, y, 0.85);
  drawBubble(g, x + 17, y - 17, left > 0 ? String(left) : '!', 'warn epic-' + tier);
}
// Landed epic: full token + rounds until it vanishes.
export function drawEpicItem(g, cat, tier, x, y, left) {
  el('circle', { cx: x, cy: y, r: 19, 'class': 'epic-glow epic-' + tier }, g);
  drawEpic(g, cat, tier, x, y, 1);
  if (left !== undefined) drawBubble(g, x + 17, y - 17, String(left), 'vanish');
}

// SVG drawing primitives shared by the board and the rules tutorial (so both look identical).
// drawRoom(g, base, x, y, t?) — t is the i18n function; falls back to key name.
export function drawRoom(g, base, x, y, t) {
  const tr = t || (k => k);
  el('rect', { x: x - ROOM_W / 2, y: y - ROOM_H / 2, width: ROOM_W, height: ROOM_H, rx: 22, 'class': 'room', fill: 'url(#grad-' + base + ')' }, g);
  el('text', { x, y: y - 30, 'class': 'room-letter' }, g, base);
  el('text', { x, y: y - 8, 'class': 'room-name' }, g, tr('base_' + base + '_name'));
  el('text', { x, y: y + 9, 'class': 'room-bonus' }, g, tr('base_' + base + '_bonus'));
}
export function drawP(g, x, y, hit) {
  el('circle', { cx: x, cy: y, r: 34, fill: 'url(#pglow)', 'pointer-events': 'none' }, g);
  if (hit) el('circle', { cx: x, cy: y, r: 24, 'class': 'hitarea' }, g);
  el('circle', { cx: x, cy: y, r: 17, 'class': 'patom' }, g);
  el('text', { x, y, 'class': 'p-text' }, g, 'P');
}
// label '' = unlabelled carbon corner (small dot)
export function drawAtom(g, x, y, label, hit) {
  if (label) {
    if (hit) el('circle', { cx: x, cy: y, r: 17, 'class': 'hitarea' }, g);
    el('circle', { cx: x, cy: y, r: 13, 'class': 'atom' }, g);
    el('text', { x, y, 'class': 'atom-text', style: label.length > 1 ? 'font-size:11px' : '' }, g, label);
  } else {
    if (hit) el('circle', { cx: x, cy: y, r: 14, 'class': 'hitarea' }, g);
    el('circle', { cx: x, cy: y, r: 5, 'class': 'carbon' }, g);
  }
}
export function drawFigToken(g, pid, label) {
  const token = el('g', { filter: 'url(#fig-shadow)' }, g);
  el('circle', { r: FIG_R, 'class': 'body', fill: figColor(pid) }, token);   // dark outer outline (CSS)
  el('circle', { r: FIG_R - 3.5, 'class': 'inner' }, token);                   // light inner ring
  el('text', { y: 0.5 }, token, label);
  return token;
}
// Polymerase boss token centred on 0,0: a violet clamp (ring with an open jaw gripping a strand) and two eyes.
// No HP bar: the HUD's boss bar is the bar.
export function drawBossToken(g) {
  const token = el('g', { filter: 'url(#fig-shadow)' }, g);
  el('circle', { r: BOSS_R, 'class': 'b-body' }, token);
  el('path', { d: 'M-13 9 A14 14 0 1 1 13 9', 'class': 'b-clamp' }, token);
  el('path', { d: 'M-19 12 H19', 'class': 'b-strand' }, token);
  el('circle', { cx: -6, cy: -4, r: 3.2, 'class': 'b-eye' }, token);
  el('circle', { cx: 6, cy: -4, r: 3.2, 'class': 'b-eye' }, token);
  return token;
}
// Zombie token centred on 0,0: a sickly green head with red eyes and a jagged mouth, HP bar below.
export function drawZombieToken(g, hp, maxHp) {
  const token = el('g', { filter: 'url(#fig-shadow)' }, g);
  el('circle', { r: ZOMBIE_R, 'class': 'z-body' }, token);
  el('path', { d: 'M-9 -7 L-2 -4 M9 -7 L2 -4', 'class': 'z-brow' }, token);
  el('circle', { cx: -5, cy: -1, r: 2.7, 'class': 'z-eye' }, token);
  el('circle', { cx: 5, cy: -1, r: 2.7, 'class': 'z-eye' }, token);
  el('path', { d: 'M-7 7 L-4.5 4.5 L-2 7 L0.5 4.5 L3 7 L5.5 4.5 L7 6.5', 'class': 'z-mouth' }, token);
  if (hp !== undefined) {
    const max = maxHp || 6, w = 4.2, gap = 0.9, tot = max * w + (max - 1) * gap, x0 = -tot / 2, y = ZOMBIE_R + 3.5;
    el('rect', { x: x0 - 1.3, y: y - 1.3, width: tot + 2.6, height: 5.6, rx: 2, 'class': 'z-hp-bg' }, g);
    for (let i = 0; i < max; i++) el('rect', { x: x0 + i * (w + gap), y, width: w, height: 3, 'class': 'z-hp' + (i < hp ? ' on' : '') }, g);
  }
  return token;
}
export function drawItem(g, type, x, y) {
  if (type === 'heal') {
    el('circle', { cx: x, cy: y, r: 12, 'class': 'item-heal' }, g);
    el('rect', { x: x - 2.2, y: y - 7, width: 4.4, height: 14, 'class': 'item-heal-cross' }, g);
    el('rect', { x: x - 7, y: y - 2.2, width: 14, height: 4.4, 'class': 'item-heal-cross' }, g);
  } else if (type === 'weapon') {
    el('circle', { cx: x, cy: y, r: 12, 'class': 'item-weapon' }, g);
    el('circle', { cx: x, cy: y, r: 5, 'class': 'item-weapon-mark' }, g);
    el('path', { d: 'M' + (x - 9) + ' ' + y + 'H' + (x + 9) + 'M' + x + ' ' + (y - 9) + 'V' + (y + 9), 'class': 'item-weapon-mark' }, g);
  } else if (type === 'burst') {
    el('circle', { cx: x, cy: y, r: 12, 'class': 'item-burst' }, g);
    el('path', { d: boltPath(x, y, 1), 'class': 'item-burst-bolt' }, g);   // lightning bolt
  } else if (type === 'speed') {
    el('circle', { cx: x, cy: y, r: 12, 'class': 'item-speed' }, g);
    el('path', { d: chevronPath(x, y, 1), 'class': 'item-speed-mark' }, g);   // double chevron »
  } else if (type === 'shield') {
    // steel heater shield (no disc behind it, so the silhouette reads differently from the round items)
    el('path', { d: shieldPath(x, y, 1.15), 'class': 'item-shield' }, g);
    el('path', { d: 'M' + x + ' ' + (y - 10) + 'V' + (y + 9.5) + 'M' + (x - 8.5) + ' ' + (y - 2.5) + 'H' + (x + 8.5), 'class': 'item-shield-mark' }, g);
  } else if (type === 'mine') {
    // a pale disc behind the spiky mine, so it reads as a pickup rather than a placed mine
    el('circle', { cx: x, cy: y, r: 12, 'class': 'item-mine' }, g);
    drawMine(g, x, y, 0.95);
  }
}
// Respawn countdown ring; scale = RESPAWN_ROUNDS (rules.js).
export function drawCountdown(g, x, y, left, type) {
  const R = 19, C = 2 * Math.PI * R;
  const frac = Math.min(1, left / G.RESPAWN_ROUNDS);
  el('circle', { cx: x, cy: y, r: R, 'class': 'cd-track' }, g);
  el('circle', { cx: x, cy: y, r: R, 'class': 'cd-arc', stroke: ITEMS[type].color,
    'stroke-dasharray': (C * frac).toFixed(2) + ' ' + C.toFixed(2), transform: 'rotate(-90 ' + x + ' ' + y + ')' }, g);
  el('circle', { cx: x, cy: y, r: 11, 'class': 'cd-cover' }, g);
  el('text', { x, y: y + 0.5, 'class': 'cd-text' }, g, String(left));
}
const BADGE_R = 10.5;
export function drawBadge(g, type, x, y, short) {
  if (type === 'weapon') {
    el('circle', { cx: x, cy: y, r: BADGE_R, 'class': 'badge-bg badge-weapon' }, g);
    el('circle', { cx: x, cy: y, r: 4, 'class': 'badge-weapon-mark' }, g);
    el('path', { d: crossPath(x, y, 0.8), 'class': 'badge-weapon-mark' }, g);
  } else if (type === 'shield') {
    el('path', { d: shieldPath(x, y, 1.05), 'class': 'badge-shield' }, g);
  } else {
    const w = 2 * BADGE_R + 10;  // pill: icon circle + count to the right
    el('rect', { x: x - BADGE_R, y: y - BADGE_R, width: w, height: 2 * BADGE_R, rx: BADGE_R, 'class': 'badge-bg badge-' + type }, g);
    if (type === 'burst') el('path', { d: boltPath(x - 0.5, y, 0.9), 'class': 'badge-burst-bolt' }, g);
    else el('path', { d: chevronPath(x - 0.5, y, 0.9), 'class': 'badge-speed-mark' }, g);
    el('text', { x: x + 7, y: y + 0.5, 'class': 'badge-n ' + type }, g, short);
  }
}

// Relay primer token: a short strand (pill with base rungs). k scales it; cls adds e.g. 'next' (dimmed).
export function drawPrimer(g, x, y, k, cls) {
  const w = 30 * k, h = 13 * k;
  const pg = el('g', { 'class': 'primer' + (cls ? ' ' + cls : '') }, g);
  el('rect', { x: x - w / 2, y: y - h / 2, width: w, height: h, rx: h / 2, 'class': 'primer-body' }, pg);
  [-1.5, -0.5, 0.5, 1.5].forEach(i => {
    const lx = x + i * 6 * k;
    el('line', { x1: lx, y1: y - h / 2 + 3 * k, x2: lx, y2: y + h / 2 - 3 * k, 'class': 'primer-rung' }, pg);
  });
  return pg;
}

// ---------------------------------------------------------------- names / text (shared with the panel)
// describeNode(map, id, t?) — t is the i18n function.
export function describeNode(map, id, t) {
  const tr = t || (k => k);
  const n = map.nodes[id];
  if (!n) return id;
  if (n.kind === 'base') return tr('node_base', { base: n.base, bonus: tr('base_' + n.base + '_bonus') });
  if (n.kind === 'p') return tr('node_phosphate');
  if (n.label === '') return tr('node_carbon');
  if (n.label === 'OH') return tr('node_oh');
  if (n.label === 'O⁻') return tr('node_ominus');
  return tr('node_oxygen');
}

// Speed stacks as "own turns still boosted": on the player's own turn the current turn counts
// (rules.js already decremented at turn start); off-turn a stack at 1 has no turn left and is hidden.
function speedLeft(s, p) {
  const own = s.over === null && s.turn === p.id;
  return (p.speed || []).map(v => own ? v : v - 1).filter(v => v > 0);
}

// bonusList(s, p, t?, me?) — t is the i18n function. Returns display list for a player's bonuses.
// [{ type, short (badge number or ''), chip (panel label), title (tooltip), panelOnly? }]
// type 'epic' entries also carry cat, tier, left (rounds left, holder only, else null).
// me = local seat (only the holder sees the epic's rounds left); omitted / -1 = nobody.
export function bonusList(s, p, t, me) {
  const tr = t || (k => k);
  const out = [];
  if (!p.alive) return out;
  if (p.weapon) out.push({ type: 'weapon', short: '', chip: tr('bonus_weapon_chip'), title: tr('bonus_weapon_title') });
  if (p.burst > 0) out.push({ type: 'burst', short: String(p.burst),
    chip: tr('bonus_burst_chip', { n: p.burst }),
    title: tr('bonus_burst_title', { n: p.burst }) });
  const sp = speedLeft(s, p);
  if (sp.length) {
    const minLeft = Math.min(...sp);
    out.push({ type: 'speed', short: String(sp.length),
      chip: tr('bonus_speed_chip', { n: sp.length, min: minLeft }),
      title: tr('bonus_speed_title', { n: sp.length, min: minLeft }) });
  }
  if (p.shield) out.push({ type: 'shield', short: '', chip: tr('bonus_shield_chip'), title: tr('bonus_shield_title') });
  if (p.mines > 0) out.push({ type: 'mine', short: String(p.mines), panelOnly: true,
    chip: tr('bonus_mine_chip', { n: p.mines }), title: tr('bonus_mine_title', { n: p.mines }) });
  const e = epicInfo(s, p, me, tr);
  if (e) out.push(e);
  return out;
}

// The player's active epic as a bonus entry, or null. Only the holder (me === p.id) gets the
// rounds-left number (and the shield / hidden-mine uses left); others see tier + category.
export function epicInfo(s, p, me, t) {
  const tr = t || (k => k);
  const ep = G.epicOf ? G.epicOf(s, p.id) : null;
  if (!ep) return null;
  const own = me === p.id;
  // teams: a teammate's mine epic also shows its uses left (the server sends them to the team only)
  const allyMine = !own && s.mode === 'teams' && ep.cat === 'mine' && me >= 0 && !!G.sameTeam && G.sameTeam(s, p.id, me);
  const tier = tr('epic_tier_' + ep.tier), cat = tr('epic_cat_' + ep.cat);
  const left = own ? Math.max(0, ep.until - s.round) : null;
  const uses = (own || allyMine) && ep.left !== null && ep.left !== undefined ? tr('bonus_epic_uses', { n: ep.left }) : '';
  return {
    type: 'epic', cat: ep.cat, tier: ep.tier, left, short: '',
    chip: own ? tr('bonus_epic_chip_own', { tier, cat, n: left }) + uses : tr('bonus_epic_chip', { tier, cat }) + uses,
    title: tr('bonus_epic_title', { tier, cat, desc: tr('epic_' + ep.cat + '_' + ep.tier) }) +
      (own ? ' ' + tr('bonus_epic_title_own', { n: left }) + uses : uses)
  };
}

const SVG_DEFS = `
  <radialGradient id="pglow"><stop offset="0%" class="pglow-stop0"/><stop offset="100%" class="pglow-stop1"/></radialGradient>
  <linearGradient id="grad-A" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" class="stopA0"/><stop offset="100%" class="stopA1"/></linearGradient>
  <linearGradient id="grad-T" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" class="stopT0"/><stop offset="100%" class="stopT1"/></linearGradient>
  <linearGradient id="grad-G" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" class="stopG0"/><stop offset="100%" class="stopG1"/></linearGradient>
  <linearGradient id="grad-C" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" class="stopC0"/><stop offset="100%" class="stopC1"/></linearGradient>
  <linearGradient id="grad-shield" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" class="shield-stop0"/><stop offset="100%" class="shield-stop1"/></linearGradient>
  <linearGradient id="grad-silver" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" class="silver-stop0"/><stop offset="100%" class="silver-stop1"/></linearGradient>
  <linearGradient id="grad-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" class="gold-stop0"/><stop offset="100%" class="gold-stop1"/></linearGradient>
  <filter id="fig-shadow" x="-50%" y="-50%" width="200%" height="200%">
    <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" flood-color="#000000" flood-opacity=".45"/>
  </filter>`;

// Small bonus badges around the figure, clear of its label: weapon top-left, burst top-right,
// speed bottom-right, shield bottom-left. Burst/speed are pills with a count extending outward.
// On a base room the figure stands under the room's bonus text, so the upper pair moves to the sides.
// A held epic sits bottom-centre (tier-framed disc); mine charges are shown in the panel only.
export const BADGE_POS = {   // offsets from the figure centre (body radius 24)
  node: { weapon: [-22.5, -22.5], burst: [22.5, -22.5], speed: [22.5, 22.5], shield: [-22.5, 22.5], epic: [0, 31] },
  base: { weapon: [-34, -2],      burst: [34, -2],      speed: [24, 24],     shield: [-24, 24],     epic: [0, 31] }
};
// Held-epic badge on a figure: small tier disc + glyph; the holder also gets the rounds-left bubble.
export function drawEpicBadge(g, cat, tier, x, y, left) {
  drawEpic(g, cat, tier, x, y, 0.72);
  if (left !== null && left !== undefined) drawBubble(g, x + 12, y + 8, String(left), 'own epic-' + tier);
}

// ---------------------------------------------------------------- board
export function createBoard(svg, opts) {
  const map = G.buildMap(opts.seq);
  // Read opts.t lazily so callers can update opts.t and call render() to re-translate.
  function tr(key, params) { return (opts.t || (k => k))(key, params); }
  const nodes = map.nodes;
  let S = null;            // board's own copy of the displayed state (with map); play() moves figures in it
  let me = -1;
  let destroyed = false;
  const nodeEls = {};
  let figEls = [];
  let itemEls = {};
  let epicEls = {};
  let zEls = {};           // zombie id -> token group
  const waits = new Set(); // pending sleeps / tweens: resolved at destroy so awaiting code unblocks

  // svg skeleton (index.html has these in the markup)
  svg.setAttribute('viewBox', '-12 15 1024 870');
  clear(svg);
  const defs = el('defs', {}, svg);
  defs.innerHTML = SVG_DEFS;   // static markup, no player data
  const L = {};
  ['sugar', 'bonds', 'nodes', 'route', 'relay', 'items', 'drops', 'mines', 'path', 'zombies', 'figs', 'fx'].forEach(k => { L[k] = el('g', {}, svg); });

  const tip = document.createElement('div');
  tip.className = 'tip';
  document.body.appendChild(tip);

  function sleep(ms) {
    return new Promise(resolve => {
      const w = { done: resolve };
      w.t = setTimeout(() => { waits.delete(w); resolve(); }, ms);
      waits.add(w);
    });
  }

  function nodePos(id) { const n = nodes[id]; return { x: n.x, y: n.y }; }
  // Figures on a base room stand in its lower part so the letter and bonus stay readable.
  function figPos(id) {
    const n = nodes[id];
    return n.kind === 'base' ? { x: n.x, y: n.y + 36 } : { x: n.x, y: n.y };
  }
  // Two figures on one node (sword): drawn side by side, a bit smaller (lower pid on the left).
  // Spaced so the badges of the two never touch (a corner badge reaches 43 units out at scale 1).
  const SHARE_DX = 28, SHARE_K = 0.7;
  const MINE_FIG_DY = 40;   // a mine under a standing figure is drawn this far above the node, outside the ring
  function figPlace(pid) {
    const p = S.players[pid], pos = figPos(p.node);
    const here = S.players.filter(q => q.alive && q.node === p.node).map(q => q.id);
    if (here.length < 2) return { x: pos.x, y: pos.y, k: 1 };
    return { x: pos.x + (here.indexOf(pid) ? SHARE_DX : -SHARE_DX), y: pos.y, k: SHARE_K };
  }
  function placeFigs() {
    S.players.forEach(p => { if (p.alive) setFig(p.id, figPlace(p.id)); });
    placeZombies();
  }
  // ---- zombies (co-op): several may share a node, also with a player (then they stand around the figure)
  const Z_AROUND = [-90, 180, 0, -150, -30, 150, 30, 90];   // degrees around a figure, clear of its corner badges
  const Z_AROUND_BASE = [180, 0, 150, 30, -160, -20, 120, 60];
  function isZ(tid) { return typeof tid === 'string' && tid[0] === 'z'; }
  function zById(tid) { const id = +String(tid).replace(/^z/, ''); return (S.zombies || []).find(z => z.id === id) || null; }
  function zPlace(z) {
    const pos = figPos(z.node);
    const here = S.zombies.filter(q => q.node === z.node);
    const i = here.indexOf(z), n = here.length;
    const fig = S.players.some(p => p.alive && p.node === z.node);
    if (!fig && n === 1) return { x: pos.x, y: pos.y, k: 1 };
    if (!fig && n === 2) return { x: pos.x + (i ? 13 : -13), y: pos.y, k: 0.8 };
    if (fig) {
      const around = nodes[z.node].kind === 'base' ? Z_AROUND_BASE : Z_AROUND;   // a base room: beside the figure, below its texts
      const a = (n <= around.length ? around[i] : -90 + i * 360 / n) * Math.PI / 180, R = 36;
      return { x: pos.x + R * Math.cos(a), y: pos.y + R * Math.sin(a), k: 0.62 };
    }
    const a = -Math.PI / 2 + i * 2 * Math.PI / n, R = 9 + 2.5 * n;
    return { x: pos.x + R * Math.cos(a), y: pos.y + R * Math.sin(a), k: Math.max(0.42, 0.8 - 0.04 * n) };
  }
  function setEl(g, pos) {
    g.setAttribute('transform', 'translate(' + pos.x + ' ' + pos.y + ')' + (pos.k && pos.k !== 1 ? ' scale(' + pos.k + ')' : ''));
  }
  function placeZombies() {
    (S.zombies || []).forEach(z => { if (zEls[z.id]) setEl(zEls[z.id], zPlace(z)); });
  }
  function renderZombies() {
    clear(L.zombies);
    zEls = {};
    (S.zombies || []).forEach(z => {
      const g = el('g', { 'class': 'zombie' + (z.boss ? ' boss' : ''), 'data-zid': z.id }, L.zombies);
      el('circle', { r: (z.boss ? BOSS_R : ZOMBIE_R) + 6, 'class': 'ring' }, g);
      if (z.boss) drawBossToken(g);
      else drawZombieToken(g, Math.max(0, z.hp), G.ZOMBIE_HP || 6);
      g.addEventListener('mouseenter', e => { if (!touchPtr) onZombieHover(z.id, e); });
      g.addEventListener('mousemove', e => { if (!touchPtr) moveTip(e); });
      g.addEventListener('mouseleave', () => { if (!touchPtr) clearHover(); });
      g.addEventListener('click', e => onZombieClick(z.id, e));
      zEls[z.id] = g;
      setEl(g, zPlace(z));
    });
  }
  // shot / strike target position and element: a player pid or a zombie id 'z7'
  function targetPlace(tid) { if (isZ(tid)) { const z = zById(tid); return z ? zPlace(z) : null; } return S.players[tid] ? figPlace(tid) : null; }
  function targetEl(tid) { if (isZ(tid)) { const z = zById(tid); return z ? zEls[z.id] : null; } return figEls[tid] || null; }
  // Zombie drops: small item icons in a node corner with the rounds until they vanish.
  function dropLeft(d) { return d.round === undefined ? null : d.round + (G.DROP_GONE_ROUNDS || 10) - S.round; }
  function renderDrops() {
    clear(L.drops);
    const by = {};
    (S.drops || []).forEach(d => { (by[d.node] = by[d.node] || []).push(d); });
    Object.keys(by).forEach(id => {
      const n = nodes[id];
      if (!n) return;
      by[id].forEach((d, i) => {
        const x = n.kind === 'base' ? n.x + 30 - i * 15 : n.x - 19 - i * 15, y = n.kind === 'base' ? n.y - 38 : n.y + 20;
        const g = el('g', { 'class': 'drop', 'pointer-events': 'none', transform: 'translate(' + x + ' ' + y + ') scale(0.75)' }, L.drops);
        el('circle', { r: 16, 'class': 'drop-halo' }, g);
        drawItem(g, d.type, 0, 0);
        const left = dropLeft(d);
        if (left !== null) drawBubble(g, 14, -14, String(Math.max(0, left)), 'vanish');
      });
    });
  }
  function strikeMode() { return !jumpMode() && !!(opts.strikeMode && opts.strikeMode()); }
  // strike moves offered now (strike mode only) / possible at all (for the "turn on strike mode" hint)
  function strikeAll() { return canAct() && !jumpMode() && G.strikeTargets ? G.strikeTargets(S, me) : {}; }
  function strikeSet() { return strikeMode() ? strikeAll() : {}; }
  // in-place sword strike: the enemy sharing our node
  function canStrikeAny(pid) { return canAct() && !jumpMode() && !!G.canSwordStrike && G.canSwordStrike(S, me, pid); }
  function canStrikeHere(pid) { return strikeMode() && canStrikeAny(pid); }
  function canAct() {
    return !destroyed && !!S && me >= 0 && S.over === null && S.turn === me && S.players[me].alive && opts.canAct();
  }
  function jumpMode() { return !!(opts.jumpMode && opts.jumpMode()); }
  // { nodeId: true } of legal jump targets while input is open (empty without a jump epic)
  function jumpSet() {
    const out = {};
    if (canAct() && !strikeMode() && G.jumpTargets && opts.onJump) G.jumpTargets(S, me).forEach(id => { out[id] = true; });
    return out;
  }
  // walk targets: strike mode = only the strike nodes; otherwise reachable without them (an enemy click shoots)
  function walkable() {
    if (!canAct() || jumpMode()) return {};
    if (strikeMode()) return strikeSet();
    const r = Object.assign({}, G.reachable(S, me));
    Object.keys(strikeAll()).forEach(id => { delete r[id]; });
    return r;
  }
  // Mines the local viewer may see (the server already strips foreign hidden ones; the demo does not).
  // Co-op and teams: teammates' hidden mines are shown too.
  function visibleMines() {
    return (S.mines || []).filter(m => S.round < m.until && (!m.hidden || m.owner === me || mateOf(m.owner) || S.over !== null || S.mode === 'coop'));
  }
  // pid is on the local player's team (me included); spectators (me = -1) have no team.
  function mateOf(pid) { return me >= 0 && (pid === me || (!!G.sameTeam && G.sameTeam(S, pid, me))); }
  // pid is a teammate other than me (ally tip, no target / strike hints)
  function allyOf(pid) { return pid !== me && mateOf(pid); }
  // Infection: pid is infected (alive or down); the local actor is; pid is a human it may bite now.
  function infected(pid) { return !!G.isInfected && G.isInfected(S, pid); }
  function meInfected() { return me >= 0 && infected(me); }
  function biteable(pid) { return canAct() && !jumpMode() && !!G.canBite && G.canBite(S, me, pid); }
  // an infected actor's walk onto the human pid's node (reachable cost) or undefined
  function walkOnto(pid) { return meInfected() && pid !== me && !infected(pid) ? walkable()[S.players[pid].node] : undefined; }
  // Relay: the token's state (null outside relay) and the two spots.
  function relay() { return S && S.mode === 'relay' && S.relay ? S.relay : null; }
  const spots = G.relaySpots ? G.relaySpots(map) : [];
  // node the token lies on (its spot, also before it goes live, or the drop node); null while carried
  function tokenNode() { const r = relay(); return !r || r.carrier !== null ? null : r.at !== null ? r.at : spots[r.spot]; }
  // Walk / strike preview: a visible mine on nid stops the local player (mirrors rules.js mineTrap:
  // not a teammate's mine, and no other living figure stands on it).
  function trapAt(nid, vm) {
    if (!vm.some(m => m.node === nid && !mateOf(m.owner))) return false;
    return !S.players.some(p => p.id !== me && p.alive && p.node === nid);
  }

  // ---------------------------------------------------------------- board build
  // sugar pentagons
  map.baseIds.forEach(bid => {
    const pf = bid.split('.')[0];
    const pts = RING_ORDER.map(s => { const n = nodes[pf + '.' + s]; return n.x + ',' + n.y; }).join(' ');
    el('polygon', { points: pts, 'class': 'sugar' }, L.sugar);
  });
  // bonds
  Object.keys(map.adj).forEach(a => {
    map.adj[a].forEach(b => {
      if (a >= b) return;
      const na = nodes[a], nb = nodes[b];
      if (na.kind === 'base' && nb.kind === 'base') {
        // hydrogen bonds: A–T two, G–C three dotted lines
        const cnt = (na.base === 'A' || na.base === 'T') ? 2 : 3;
        for (let k = 0; k < cnt; k++) {
          const dy = (k - (cnt - 1) / 2) * 14;
          el('line', { x1: na.x, y1: na.y + dy, x2: nb.x, y2: nb.y + dy, 'class': 'hbond' }, L.bonds);
        }
        return;
      }
      const pa = a.split('.'), pb = b.split('.');
      const ring = pa[0] === pb[0] && RING[pa[1]] && RING[pb[1]];
      el('line', { x1: na.x, y1: na.y, x2: nb.x, y2: nb.y, 'class': 'bond' + (ring ? ' ring' : '') }, L.bonds);
    });
  });
  // nodes
  Object.keys(nodes).forEach(id => {
    const n = nodes[id];
    const g = el('g', { 'class': 'node node-' + n.kind, 'data-id': id }, L.nodes);
    if (n.kind === 'base') {
      el('rect', { x: n.x - ROOM_W / 2 - 7, y: n.y - ROOM_H / 2 - 7, width: ROOM_W + 14, height: ROOM_H + 14, rx: 28, 'class': 'hitarea' }, g);
      drawRoom(g, n.base, n.x, n.y, tr);
    } else if (n.kind === 'p') {
      drawP(g, n.x, n.y, true);
    } else {
      drawAtom(g, n.x, n.y, n.label, true);
    }
    g.addEventListener('mouseenter', e => { if (!touchPtr) onNodeHover(id, e); });
    g.addEventListener('mousemove', e => { if (!touchPtr) moveTip(e); });
    g.addEventListener('mouseleave', () => { if (!touchPtr) clearHover(); });
    g.addEventListener('click', () => onNodeClick(id));
    nodeEls[id] = g;
  });
  // strand-end labels (5' / 3')
  const last = opts.seq.length - 1;
  [['L0.OP3', "5'"], ['L' + last + '.O3', "3'"], ['R0.OP3', "5'"], ['R' + last + '.O3', "3'"]].forEach(e => {
    const n = nodes[e[0]];
    if (!n) return;
    const dx = n.x < 500 ? 32 : -32;
    el('text', { x: n.x + dx, y: n.y + 5, 'class': 'end-label' }, L.nodes, e[1]);
  });

  // figures (rebuilt when the own seat changes: the label „Te” moves)
  function buildFigs() {
    clear(L.figs);
    figEls = S.players.map(p => {
      const g = el('g', { 'class': 'fig', 'data-pid': p.id }, L.figs);
      el('circle', { r: FIG_R + 7, 'class': 'ring', stroke: figColor(p.id) }, g);
      el('circle', { r: FIG_R + 3.5, 'class': 'team-ring' }, g);   // teams mode only (renderFigs)
      drawFigToken(g, p.id, p.id === me ? tr('you') : String(p.id + 1)).setAttribute('class', 'h-skin');
      el('g', { 'class': 'inf-skin zombie' }, g);   // infection: zombie skin of an infected player (renderFigs)
      el('g', { 'class': 'badges' }, g);   // filled by renderBadges; moves with the figure
      if (p.id === me) g.style.pointerEvents = 'none';  // own figure: clicks fall through to nothing
      g.addEventListener('mouseenter', e => { if (!touchPtr) onFigHover(p.id, e); });
      g.addEventListener('mousemove', e => { if (!touchPtr) moveTip(e); });
      g.addEventListener('mouseleave', () => { if (!touchPtr) clearHover(); });
      g.addEventListener('click', e => onFigClick(p.id, e));
      return g;
    });
  }
  function setFig(pid, pos) {
    figEls[pid].setAttribute('transform', 'translate(' + pos.x + ' ' + pos.y + ')' + (pos.k && pos.k !== 1 ? ' scale(' + pos.k + ')' : ''));
  }

  // ---------------------------------------------------------------- render
  function renderFigs() {
    S.players.forEach(p => {
      const g = figEls[p.id];
      g.style.display = p.alive ? '' : 'none';
      setFig(p.id, figPlace(p.id));
      g.classList.toggle('active', S.over === null && S.turn === p.id);
      const team = S.mode === 'teams' && G.teamOf ? G.teamOf(S, p.id) : null;
      const ring = g.querySelector('.team-ring');
      ring.setAttribute('class', 'team-ring' + (team === 0 || team === 1 ? ' t' + team : ''));
      ring.style.display = team === 0 || team === 1 ? '' : 'none';
      renderSkin(p);
      renderBadges(p);
    });
  }
  // Infection: an infected player wears the zombie skin at player size (HP bar of INFECT_HP, seat label).
  const INF_K = FIG_R / ZOMBIE_R;
  function renderSkin(p) {
    const g = figEls[p.id], inf = infected(p.id), skin = g.querySelector('.inf-skin');
    g.querySelector('.h-skin').style.display = inf ? 'none' : '';
    g.classList.toggle('infected', inf);
    clear(skin);
    if (!inf) return;
    drawZombieToken(el('g', { transform: 'scale(' + INF_K + ')' }, skin), Math.max(0, p.hp), G.INFECT_HP || 4);
    el('circle', { r: FIG_R + 1, 'class': 'inf-seat', stroke: figColor(p.id) }, skin);   // seat colour
    el('text', { y: FIG_R + 16, 'class': 'inf-label', style: 'fill:' + figColor(p.id) }, skin, p.id === me ? tr('you') : String(p.id + 1));
  }
  function renderBadges(p) {
    const g = figEls[p.id].querySelector('.badges');
    clear(g);
    const pos = BADGE_POS[nodes[p.node].kind === 'base' ? 'base' : 'node'];
    bonusList(S, p, tr, me).forEach(b => {
      if (b.panelOnly) return;
      const bg = el('g', { 'class': 'badge badge-' + b.type }, g);
      el('title', {}, bg, b.title);
      if (b.type === 'epic') drawEpicBadge(bg, b.cat, b.tier, pos.epic[0], pos.epic[1], b.left);
      else drawBadge(bg, b.type, pos[b.type][0], pos[b.type][1], b.short);
    });
    const r = relay();
    if (r && r.carrier === p.id) {   // relay: the carrier's primer badge above the figure
      const bg = el('g', { 'class': 'badge badge-primer' }, g);
      el('title', {}, bg, tr('tip_relay_carrier', { n: r.held || 0, max: G.RELAY_HOLD || 5 }));
      drawPrimer(bg, 0, -36, 0.85);
    }
  }
  // Polymerase (boss variant, state.boss): its fixed route as a dashed line along the backbone, the part ahead
  // of the boss brighter, the last node ringed as the goal (3' end); before entry the first node carries an
  // "enters in round N" marker. The board keeps its own copy of state.boss (spawn / move fx update it).
  function bossS() { return S && S.boss && Array.isArray(S.boss.route) && S.boss.route.length > 1 ? S.boss : null; }
  function renderRoute() {
    clear(L.route);
    const b = bossS();
    if (!b) return;
    const pts = ids => ids.filter(id => nodes[id]).map(id => { const q = nodePos(id); return q.x + ',' + q.y; }).join(' ');
    const entered = b.id !== null && b.id !== undefined;
    el('polyline', { points: pts(b.route), 'class': 'boss-route' }, L.route);
    el('polyline', { points: pts(b.route.slice(entered ? b.pos : 0)), 'class': 'boss-route ahead' }, L.route);
    const goal = nodes[b.route[b.route.length - 1]];
    // labels go on the board's inner side of the node (the strand ends sit at the left / right edges)
    const lbl = (n, dy, cls, txt) => {
      const inner = n.x < 500;
      el('text', { x: n.x + (inner ? 30 : -30), y: n.y + dy, 'class': cls, 'text-anchor': inner ? 'start' : 'end' }, L.route, txt);
    };
    if (goal) {
      el('circle', { cx: goal.x, cy: goal.y, r: 30, 'class': 'boss-goal' }, L.route);
      lbl(goal, -28, 'boss-goal-lbl', tr('boss_goal'));
    }
    const first = nodes[b.route[0]];
    if (!entered && first) {
      el('circle', { cx: first.x, cy: first.y, r: 28, 'class': 'boss-entry' }, L.route);
      lbl(first, -28, 'boss-entry-lbl', tr('boss_enter_mark', { n: G.BOSS_ENTRY_ROUND || 3 }));
    }
  }
  // Relay: every home outlined in its player's colour, the carrier's home glowing; the token on its node
  // (pending: dashed until it goes live), the other spot as a dimmed "next" marker.
  function renderRelay() {
    clear(L.relay);
    const r = relay();
    if (!r) return;
    S.players.forEach(p => {
      const n = nodes[p.home];
      if (!n) return;
      const target = r.carrier === p.id;
      el('circle', { cx: n.x, cy: n.y, r: target ? 30 : 27, 'class': 'relay-home' + (target ? ' target' : ''), stroke: figColor(p.id),
        fill: target ? figColor(p.id) : 'none' }, L.relay);
    });
    const tn = tokenNode(), next = spots[1 - r.spot];
    const mark = (id, cls) => {
      const n = nodes[id];
      if (!n) return;
      if (n.kind === 'base') {
        el('rect', { x: n.x - ROOM_W / 2 - 5, y: n.y - ROOM_H / 2 - 5, width: ROOM_W + 10, height: ROOM_H + 10, rx: 26, 'class': 'relay-spot ' + cls }, L.relay);
        drawPrimer(L.relay, n.x + 30, n.y - 44, cls === 'next' ? 0.8 : 1, cls);
      } else {
        el('circle', { cx: n.x, cy: n.y, r: 22, 'class': 'relay-drop ' + cls }, L.relay);
        drawPrimer(L.relay, n.x, n.y, 1.1, cls);
      }
    };
    if (next && next !== tn) mark(next, 'next');
    if (tn) mark(tn, r.live ? 'live' : 'pending');
  }
  function renderItems() {
    clear(L.items);
    itemEls = {};
    map.itemIds.forEach(id => {
      const n = nodes[id];
      const g = el('g', { 'pointer-events': 'none' }, L.items);
      itemEls[id] = g;
      const type = G.itemAt(S, id);
      if (type === null) {
        const left = G.itemCountdown(S, id);
        if (left <= 0 || !S.items[id]) return;
        drawCountdown(g, n.x, n.y, left, S.items[id].type);
        return;
      }
      drawItem(g, type, n.x, n.y);
    });
    // epics: pending ones as a warning (countdown to landRound), landed ones as tokens (rounds to vanish)
    epicEls = {};
    (S.epics || []).forEach(e => {
      const n = nodes[e.node];
      if (!n) return;
      const g = el('g', { 'pointer-events': 'none', 'class': 'epic' }, L.items);
      if (!e.landed) drawEpicWarn(g, e.cat, e.tier, n.x, n.y, e.landRound - S.round);
      else {
        const left = e.landRound + (G.EPIC_BOARD_ROUNDS || 10) - S.round;
        if (left <= 0) { g.remove(); return; }
        drawEpicItem(g, e.cat, e.tier, n.x, n.y, left);
        epicEls[e.node] = g;
      }
    });
  }
  // Placed mines: owner-coloured ring; own hidden (epic) mines are drawn ghosted and dashed.
  // Next to an item or epic on the same node they shrink into the lower-right corner.
  function drawPlacedMine(m) {
    const n = nodes[m.node];
    if (!n) return;
    const isBase = n.kind === 'base';
    const figHere = S.players.some(p => p.alive && p.node === m.node);
    const crowded = G.itemAt(S, m.node) !== null || (S.epics || []).some(e => e.node === m.node) || figHere || isBase;
    // Base room: its upper-left corner (clear of the letter, the texts and the figures standing low in it).
    // A figure (or two sharing the node) on it: above the figure(s), clear of the body, ring and badges.
    // Next to an item or epic: the lower-right corner.
    let x = n.x, y = n.y;
    const k = crowded ? 0.65 : 0.9;
    if (isBase) { x = n.x - 32; y = n.y - 38; }
    else if (figHere) y = n.y - MINE_FIG_DY;
    else if (crowded) { x = n.x + 14; y = n.y + 14; }
    const g = el('g', { 'class': 'mine' + (m.hidden ? ' mine-hidden' : ''), 'data-node': m.node }, L.mines);
    el('circle', { cx: x, cy: y, r: 13 * k, 'class': 'mine-ring', stroke: figColor(m.owner) }, g);
    drawMine(g, x, y, k);
  }
  function renderMines() {
    clear(L.mines);
    visibleMines().forEach(drawPlacedMine);
  }
  // Reach highlight + shootable targets: only on the own turn while input is open.
  function renderInteractive() {
    const act = canAct();
    const r = walkable();
    const j = jumpSet();
    const k = strikeSet();
    // infection: an infected actor's walk targets holding a human get a red ring
    const humanAt = {};
    if (act && meInfected()) S.players.forEach(p => { if (p.alive && p.id !== me && !infected(p.id)) humanAt[p.node] = true; });
    Object.keys(nodeEls).forEach(id => {
      const strike = k[id] !== undefined;
      const walk = r[id] !== undefined && !strike;
      nodeEls[id].classList.toggle('reach', walk);
      nodeEls[id].classList.toggle('reach-human', walk && !!humanAt[id]);
      nodeEls[id].classList.toggle('strike', strike);
      nodeEls[id].classList.toggle('jump', !walk && !strike && !!j[id]);
    });
    S.players.forEach(p => {
      const other = p.id !== me && act && p.alive;
      figEls[p.id].classList.toggle('target', other && !strikeMode() && G.canShoot(S, me, p.id));
      figEls[p.id].classList.toggle('strike', other && (k[p.node] !== undefined || canStrikeHere(p.id)));
      figEls[p.id].classList.toggle('bite', other && biteable(p.id));
      figEls[p.id].classList.toggle('walkto', other && !biteable(p.id) && walkOnto(p.id) !== undefined);
    });
    (S.zombies || []).forEach(z => {
      const g = zEls[z.id], tid = 'z' + z.id;
      if (!g) return;
      g.classList.toggle('target', act && !strikeMode() && G.canShoot(S, me, tid));
      g.classList.toggle('strike', act && (k[z.node] !== undefined || canStrikeHere(tid)));
    });
    if (!act) clear(L.path);
  }

  function render(state, mySeat) {
    if (destroyed) return;
    const players = state.players.map(p => Object.assign({}, p, { speed: (p.speed || []).slice() }));
    const zombies = (state.zombies || []).map(z => Object.assign({}, z));
    const drops = (state.drops || []).map(d => Object.assign({}, d));
    // relay: own copy too (the relay* fx and a walk over the token update it during the animations)
    const relayCopy = state.relay ? Object.assign({}, state.relay, { score: (state.relay.score || []).slice() }) : state.relay;
    const bossCopy = state.boss ? Object.assign({}, state.boss) : state.boss;
    S = Object.assign({}, state, { map, players, zombies, drops, relay: relayCopy, boss: bossCopy });
    if (mySeat !== me || figEls.length !== players.length) { me = mySeat; buildFigs(); }
    clear(L.fx);
    renderFigs();
    renderZombies();
    renderItems();
    renderDrops();
    renderMines();
    renderRelay();
    renderRoute();
    renderInteractive();
  }

  function refresh() {
    if (S && !destroyed) renderInteractive();
  }

  // Language switch: rewrite the translated texts in place (room names/bonuses drawn by drawRoom,
  // the own token's „Te”/"You" label, badge titles). Figures, fx and running animations stay untouched.
  function relabel(t) {
    if (destroyed) return;
    if (t) opts.t = t;
    Object.keys(nodeEls).forEach(id => {
      const n = nodes[id];
      if (n.kind !== 'base') return;
      const nameEl = nodeEls[id].querySelector('.room-name');
      const bonusEl = nodeEls[id].querySelector('.room-bonus');
      if (nameEl) nameEl.textContent = tr('base_' + n.base + '_name');
      if (bonusEl) bonusEl.textContent = tr('base_' + n.base + '_bonus');
    });
    if (S) {
      const own = me >= 0 && figEls[me] ? figEls[me].querySelector('text') : null;   // token label
      if (own) own.textContent = tr('you');
      S.players.forEach(p => { if (figEls[p.id]) { renderSkin(p); renderBadges(p); } });
    }
    hideTip();
  }

  // ---------------------------------------------------------------- tooltip / hover
  // Tooltip lines are arrays of parts: a string, or [cls, text] with cls 'b' (bold) or 'warn'.
  // Built with text nodes only: player names come from strangers.
  function showTip(lines, e) {
    clear(tip);
    lines.forEach((line, i) => {
      if (i) tip.appendChild(document.createElement('br'));
      line.forEach(part => {
        if (typeof part === 'string') { tip.appendChild(document.createTextNode(part)); return; }
        const n = document.createElement(part[0] === 'b' ? 'b' : 'span');
        if (part[0] === 'warn') n.className = 'warn';
        n.textContent = part[1];
        tip.appendChild(n);
      });
    });
    tip.style.display = 'block';
    moveTip(e);
  }
  function moveTip(e) {
    if (tip.style.display !== 'block') return;
    let x = e.clientX + 16, y = e.clientY + 14;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    if (x + w > window.innerWidth - 6) x = e.clientX - w - 12;
    if (y + h > window.innerHeight - 6) y = e.clientY - h - 12;
    if (touchPtr) {   // touch: centred above the finger, which would cover it
      x = Math.max(6, Math.min(e.clientX - w / 2, window.innerWidth - w - 6));
      y = e.clientY - h - 28;
      if (y < 6) y = e.clientY + 28;
    }
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  function hideTip() { tip.style.display = 'none'; }
  function clearHover() { hideTip(); clear(L.path); }

  function nodeInfo(id) {
    const n = nodes[id];
    const lines = [[['b', describeNode(map, id, tr)]]];
    if (n.kind === 'base') lines.push([tr('base_' + n.base + '_name') + ' — ' + tr('base_' + n.base + '_eff')]);
    if (S.items[id]) {
      const spot = S.items[id];
      const type = G.itemAt(S, id);
      if (type !== null) {
        lines.push([tr('tip_item').split('{title}')[0], ['b', tr('item_' + type + '_title') + ':'], ' ' + tr('item_' + type + '_desc')]);
        if (me >= 0 && S.turn === me && S.players[me].alive && !G.canTake(S, me, type)) lines.push([['warn', tr('tip_item_no', { reason: tr('item_' + type + '_no') })]]);
      } else {
        lines.push([tr('tip_item_slot', { name: tr('item_' + spot.type + '_name'), n: G.itemCountdown(S, id) })]);
      }
    }
    (S.epics || []).forEach(e => {
      if (e.node !== id) return;
      const tier = tr('epic_tier_' + e.tier), cat = tr('epic_cat_' + e.cat);
      const desc = tr('epic_' + e.cat + '_' + e.tier);
      if (!e.landed) {
        const n = e.landRound - S.round;
        lines.push([['b', tr('tip_epic_warn', { tier, cat }) + ':'], ' ' + desc]);
        lines.push([n > 0 ? tr('tip_epic_warn_in', { n }) : tr('tip_epic_warn_now')]);
      } else {
        lines.push([['b', tr('tip_epic_item', { tier, cat }) + ':'], ' ' + desc]);
        lines.push([tr('tip_epic_vanish', { n: Math.max(0, e.landRound + (G.EPIC_BOARD_ROUNDS || 10) - S.round) })]);
      }
    });
    const zs = (S.zombies || []).filter(z => z.node === id);
    if (zs.length) lines.push([['warn', tr('tip_node_zombies', { n: zs.length })]]);
    (S.drops || []).forEach(d => {
      if (d.node !== id) return;
      const left = dropLeft(d);
      lines.push([['b', tr('tip_drop', { name: tr('item_' + d.type + '_name') }) + ':'], ' ' + tr('item_' + d.type + '_desc') +
        (left !== null ? ' ' + tr('tip_drop_vanish', { n: Math.max(0, left) }) : '')]);
    });
    const bs = bossS();
    if (bs && bs.route.indexOf(id) >= 0) {
      const k = bs.route.indexOf(id), last = bs.route.length - 1;
      if (k === last) lines.push([['warn', tr('tip_boss_goal')]]);
      else if (k === 0 && (bs.id === null || bs.id === undefined)) lines.push([['b', tr('tip_boss_entry', { n: G.BOSS_ENTRY_ROUND || 3 })]]);
      else lines.push([tr('tip_boss_route', { k, n: last })]);
    }
    const r = relay();
    if (r) {
      if (tokenNode() === id) lines.push([['b', tr('tip_relay_token')]].concat(r.live ? [] : [' ' + tr('relay_pending_tip')]));
      if (spots[1 - r.spot] === id && tokenNode() !== id) lines.push([tr('tip_relay_next')]);
      S.players.forEach(p => {
        if (p.home !== id) return;
        const name = opts.name ? opts.name(p.id) : String(p.id + 1);
        lines.push([r.carrier === p.id ? ['b', tr('tip_relay_target', { name })] : tr('tip_relay_home', { name })]);
      });
    }
    visibleMines().forEach(m => {
      if (m.node !== id) return;
      const n = m.until - S.round;
      const name = opts.name ? opts.name(m.owner) : String(m.owner + 1);
      if (m.owner === me) {
        const key = !m.hidden || S.mode === 'coop' ? 'tip_mine_own' : S.mode === 'teams' || S.mode === 'infection' ? 'tip_mine_own_hidden_team' : 'tip_mine_own_hidden';
        lines.push([['warn', tr(key, { n })]]);
      } else if (allyOf(m.owner)) lines.push([tr('tip_mine_ally', { name, n })]);
      else lines.push([['b', tr('tip_mine', { name, n })]]);
    });
    return lines;
  }

  function onNodeHover(id, e) {
    if (!S || destroyed) return;
    clear(L.path);
    const lines = nodeInfo(id);
    if (canAct()) {
      const r = walkable();
      const jumpOnly = r[id] === undefined && jumpSet()[id];
      const st = strikeSet();
      if (st[id] !== undefined) {
        const path = G.movePath(S, me, id);
        const pts = path.map(nid => { const p = nodePos(nid); return p.x + ',' + p.y; }).join(' ');
        el('polyline', { points: pts, 'class': 'hover-path strike-path' }, L.path);
        const freeUse = Math.min(st[id], S.freeMoves || 0);
        lines.push([['b', tr('tip_strike', { cost: st[id], dmg: G.SWORD_DMG || 2, left: S.actions - (st[id] - freeUse) })]]);
        strikeWarn(path, lines);
      } else if (jumpOnly) {
        const a = figPos(S.players[me].node), b = nodePos(id);
        el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, 'class': 'aim jump-aim' }, L.path);
        lines.push([tr('tip_jump', { left: S.actions - 1 })]);
      } else if (r[id] !== undefined) {
        const path = G.movePath ? G.movePath(S, me, id) : G.shortestPath(map, S.players[me].node, id);
        const pts = path.map(nid => { const p = nodePos(nid); return p.x + ',' + p.y; }).join(' ');
        el('polyline', { points: pts, 'class': 'hover-path' }, L.path);
        const freeUse = Math.min(r[id], S.freeMoves || 0);
        const free = freeUse ? tr('tip_move_free', { n: freeUse }) : '';
        lines.push([tr('tip_move', { cost: r[id], free, left: S.actions - (r[id] - freeUse) })]);
        // Warn if the path crosses a visible enemy mine (the walk will stop there).
        const vm = visibleMines();
        const hasMineOnPath = path.slice(1).some(nid => trapAt(nid, vm));
        if (hasMineOnPath) lines.push([['warn', tr('tip_move_mine')]]);
      } else if (jumpMode()) {
        if (id !== S.players[me].node) lines.push([['warn', tr('tip_jump_out')]]);
      } else if (strikeMode()) {
        if (id !== S.players[me].node) lines.push([['warn', tr('tip_strike_out')]]);
      } else if (id !== S.players[me].node) {
        const d = G.distances(map, S.players[me].node)[id];
        lines.push([['warn', G.occupied(S, id) ? tr('tip_occupied') : tr('tip_unreachable', { n: d })]]);
      }
    }
    showTip(lines, e);
  }

  // strike path warnings: a visible enemy mine or an epic on the way ends the move before the strike
  function strikeWarn(path, lines) {
    const vm = visibleMines(), way = path.slice(1, -1);
    if (way.some(nid => trapAt(nid, vm))) lines.push([['warn', tr('tip_move_mine')]]);
    if (G.epicAt && way.some(nid => G.epicAt(S, nid))) lines.push([['warn', tr('tip_strike_epic')]]);
  }

  function onNodeClick(id) {
    if (!canAct()) return;
    if (walkable()[id] !== undefined) { clearHover(); opts.onNode(id); return; }   // strike nodes too
    if (jumpSet()[id]) { clearHover(); opts.onJump(id); }
  }

  function onFigHover(pid, e) {
    if (!S || destroyed) return;
    const p = S.players[pid];
    if (!p.alive) return;
    clear(L.path);
    const lines = [[['b', opts.name(pid)], ' — ' + tr('hp_title', { n: p.hp })]];
    const bl = bonusList(S, p, tr, me);
    if (bl.length) lines.push([tr('tip_fig_bonus', { bonuses: bl.map(x => x.chip).join(' · ') })]);
    const b = G.baseAt(S, pid);
    if (b) lines.push([tr('tip_base', { bonus: tr('base_' + b + '_bonus'), eff: tr('base_' + b + '_eff') })]);
    const ally = pid !== me && (S.mode === 'coop' || allyOf(pid));
    if (infected(pid)) lines.push([tr('tip_infected')]);
    if (relay() && relay().carrier === pid) lines.push([['b', tr('tip_relay_carrier', { n: relay().held || 0, max: G.RELAY_HOLD || 5 })]]);
    if (ally) lines.push([tr('tip_ally')]);
    if (pid !== me && canAct() && !ally && meInfected()) {
      // infected actor on a human: bite (same node) or walk onto it
      const cap = G.INFECT_BITE_CAP || 2, bites = S.bites || 0, w = walkOnto(pid);
      if (biteable(pid)) lines.push([['b', tr('tip_bite', { left: S.actions - 1, n: cap - bites - 1 })]]);
      else if (p.node === S.players[me].node && bites >= cap) lines.push([['warn', tr('tip_bite_cap', { n: cap })]]);
      else if (p.node === S.players[me].node) lines.push([['warn', tr('tip_no_actions')]]);
      else if (w !== undefined) {
        lines.push([tr('tip_inf_walk', { cost: w, left: S.actions - w })]);
        const path = G.movePath ? G.movePath(S, me, p.node) : G.shortestPath(map, S.players[me].node, p.node);
        el('polyline', { points: path.map(nid => { const q = nodePos(nid); return q.x + ',' + q.y; }).join(' '), 'class': 'hover-path' }, L.path);
        if (path.slice(1).some(nid => trapAt(nid, visibleMines()))) lines.push([['warn', tr('tip_move_mine')]]);
      } else {
        const d = G.distances(map, S.players[me].node)[p.node];
        lines.push([['warn', G.occupied(S, p.node) && figuresHere(p.node) > 1 ? tr('tip_occupied') : tr('tip_unreachable', { n: d })]]);
      }
    } else if (pid !== me && canAct() && !ally) {
      const sk = strikeSet()[p.node];
      if (sk !== undefined) {
        lines.push([['b', tr('tip_strike', { cost: sk, dmg: G.SWORD_DMG || 2, left: S.actions - (sk - Math.min(sk, S.freeMoves || 0)) })]]);
        const spath = G.movePath(S, me, p.node);
        strikeWarn(spath, lines);
        const pts = spath.map(nid => { const q = nodePos(nid); return q.x + ',' + q.y; }).join(' ');
        el('polyline', { points: pts, 'class': 'hover-path strike-path' }, L.path);
      }
      else if (canStrikeHere(pid)) lines.push([['b', tr('tip_strike_here', { dmg: G.SWORD_DMG || 2, left: S.actions - 1 })]]);
      const striking = sk !== undefined || canStrikeHere(pid);
      if (striking && G.canShoot(S, me, pid)) lines.push([tr('tip_strike_shift')]);
      else if (!strikeMode() && (strikeAll()[p.node] !== undefined || canStrikeAny(pid))) lines.push([tr('tip_strike_hint')]);
      const d = G.distances(map, S.players[me].node)[p.node];
      lines.push([tr('tip_dist', { d, range: G.range(S, me) })]);
      lines.push([tr('tip_hit_chance').split('{pct}')[0], ['b', Math.round(G.hitChance(S, me, pid) * 100) + '%'], tr('tip_hit_chance').split('{pct}')[1] || '']);
      if (G.canShoot(S, me, pid)) {
        if (!strikeMode()) lines.push([tr('tip_shoot')]);
        const a = figPlace(me), tgt = figPlace(pid);
        el('line', { x1: a.x, y1: a.y, x2: tgt.x, y2: tgt.y, 'class': 'aim' }, L.path);
      } else if (S.actions < 2) {
        lines.push([['warn', tr('tip_no_actions')]]);
      } else {
        lines.push([['warn', tr('tip_out_of_range')]]);
      }
    }
    showTip(lines, e);
  }

  function figuresHere(nid) { return S.players.filter(q => q.alive && q.node === nid).length; }
  // Click on an enemy: a shot. In strike mode a sword strike (walk onto it / in place); Shift+click shoots there.
  function onFigClick(pid, e) {
    if (!canAct() || pid === me) return;
    // infection, infected actor: a co-located human is bitten, a reachable one walked onto (never a shot)
    if (meInfected()) {
      if (biteable(pid) && opts.onBite) { clearHover(); opts.onBite(pid); }
      else if (walkOnto(pid) !== undefined) { clearHover(); opts.onNode(S.players[pid].node); }
      return;
    }
    if (strikeMode() && !(e && e.shiftKey)) {
      if (strikeSet()[S.players[pid].node] !== undefined) { clearHover(); opts.onNode(S.players[pid].node); }
      else if (canStrikeHere(pid) && opts.onStrike) { clearHover(); opts.onStrike(pid); }
      return;
    }
    if (!G.canShoot(S, me, pid)) return;
    clearHover();
    opts.onFig(pid);
  }

  // Zombie tooltip: HP; on the own turn the strike / shot / walk the click would do.
  function onZombieHover(zid, e) {
    if (!S || destroyed) return;
    const z = zById(zid);
    if (!z) return;
    const tid = 'z' + z.id;
    clear(L.path);
    const lines = [[['b', tr('zombie_name', { n: z.id })], ' — ' + tr('z_hp', { n: Math.max(0, z.hp), max: G.ZOMBIE_HP || 6 })]];
    if (z.boss) {
      const seg = G.BOSS_SEG || 9, max = (S.boss && S.boss.maxHp) || z.hp;
      lines[0] = [['b', tr('boss_name')], ' — ' + tr('z_hp', { n: Math.max(0, z.hp), max })];
      lines.push([tr('tip_boss_segs', { n: Math.ceil(Math.max(0, z.hp) / seg), seg })]);
      lines.push([tr('tip_boss_moves')]);
      if (S.boss && S.boss.stall) lines.push([['warn', tr('boss_stalled_next')]]);
    }
    const zs = S.zombies.filter(q => q.node === z.node);
    if (zs.length > 1) lines.push([tr('tip_node_zombies', { n: zs.length })]);
    if (canAct()) {
      const sk = strikeSet()[z.node];
      if (sk !== undefined) {
        lines.push([['b', tr('tip_strike', { cost: sk, dmg: G.SWORD_DMG || 2, left: S.actions - (sk - Math.min(sk, S.freeMoves || 0)) })]]);
        if (zs.length > 1 && zs[0] !== z) lines.push([tr('tip_strike_oldest')]);
        const spath = G.movePath(S, me, z.node);
        strikeWarn(spath, lines);
        el('polyline', { points: spath.map(nid => { const q = nodePos(nid); return q.x + ',' + q.y; }).join(' '), 'class': 'hover-path strike-path' }, L.path);
      } else if (canStrikeHere(tid)) lines.push([['b', tr('tip_strike_here', { dmg: G.SWORD_DMG || 2, left: S.actions - 1 })]]);
      const striking = sk !== undefined || canStrikeHere(tid);
      if (striking && G.canShoot(S, me, tid)) lines.push([tr('tip_strike_shift')]);
      else if (!strikeMode() && (strikeAll()[z.node] !== undefined || canStrikeAny(tid))) lines.push([tr('tip_strike_hint')]);
      const d = G.distances(map, S.players[me].node)[z.node];
      lines.push([tr('tip_dist', { d, range: G.range(S, me) })]);
      lines.push([tr('tip_hit_chance').split('{pct}')[0], ['b', Math.round(G.hitChance(S, me, tid) * 100) + '%'], tr('tip_hit_chance').split('{pct}')[1] || '']);
      if (G.canShoot(S, me, tid)) {
        if (!strikeMode()) lines.push([tr('tip_shoot')]);
        const a = figPlace(me), b = zPlace(z);
        el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, 'class': 'aim' }, L.path);
      } else {
        const r = walkable()[z.node];
        if (r !== undefined && !strikeMode()) lines.push([tr('tip_z_walk', { cost: r })]);
        else lines.push([['warn', S.actions < 2 ? tr('tip_no_actions') : tr('tip_out_of_range')]]);
      }
    }
    showTip(lines, e);
  }
  // Click on a zombie: shoot it; strike mode: strike it; not shootable: walk onto its node if reachable.
  function onZombieClick(zid, e) {
    if (!canAct()) return;
    const z = zById(zid);
    if (!z) return;
    const tid = 'z' + z.id;
    if (strikeMode() && !(e && e.shiftKey)) {
      if (strikeSet()[z.node] !== undefined) { clearHover(); opts.onNode(z.node); }
      else if (canStrikeHere(tid) && opts.onStrike) { clearHover(); opts.onStrike(tid); }
      return;
    }
    if (G.canShoot(S, me, tid)) { clearHover(); opts.onFig(tid); return; }
    onNodeClick(z.node);
  }

  // ---------------------------------------------------------------- touch
  // Touch / pen only (mouse input is untouched): a tap acts on the nearest actionable node or figure
  // within TAP_PX CSS px (closest centre, minus the target's own radius, wins), so phone-scale atoms are
  // reachable; a tap on nothing actionable, or a long press anywhere, shows that spot's tooltip instead.
  // Hover handlers ignore the compatibility mouse events a tap fires.
  let touchPtr = false, lpTimer = 0, lpFired = false, lpX = 0, lpY = 0;
  const TAP_PX = 24, LONG_MS = 480;
  function svgUnitsPerPx() { const m = svg.getScreenCTM(); return m && m.a ? 1 / m.a : 1; }
  function toSvg(cx, cy) {
    const m = svg.getScreenCTM();
    if (!m) return null;
    const pt = svg.createSVGPoint(); pt.x = cx; pt.y = cy;
    return pt.matrixTransform(m.inverse());
  }
  // candidates: [{ x, y, r, act?, hover }]; actionable = the classes renderInteractive set
  function touchCandidates(actionable) {
    const out = [];
    Object.keys(nodeEls).forEach(id => {
      const c = nodeEls[id].classList;
      if (actionable && !(c.contains('reach') || c.contains('jump') || c.contains('strike'))) return;
      const n = nodes[id];
      out.push({ x: n.x, y: n.y, r: n.kind === 'base' ? ROOM_W / 2 + 7 : n.kind === 'p' ? 24 : 17,
        act: () => onNodeClick(id), hover: e => onNodeHover(id, e) });
    });
    S.players.forEach(p => {
      const fg = figEls[p.id];
      if (!p.alive || !fg || fg.style.display === 'none') return;
      if (actionable && (p.id === me || !['target', 'strike', 'bite', 'walkto'].some(c => fg.classList.contains(c)))) return;
      const q = figPlace(p.id);
      out.push({ x: q.x, y: q.y, r: FIG_R * q.k, tgt: true, act: e => onFigClick(p.id, e), hover: e => onFigHover(p.id, e) });
    });
    (S.zombies || []).forEach(z => {
      const zg = zEls[z.id];
      if (!zg) return;
      if (actionable && !(zg.classList.contains('target') || zg.classList.contains('strike'))) return;
      const q = zPlace(z);
      out.push({ x: q.x, y: q.y, r: (z.boss ? BOSS_R : ZOMBIE_R) * q.k, tgt: true, act: e => onZombieClick(z.id, e), hover: e => onZombieHover(z.id, e) });
    });
    return out;
  }
  function touchPick(cx, cy, actionable) {
    if (!S || destroyed) return null;
    const pt = toSvg(cx, cy);
    if (!pt) return null;
    const tol = TAP_PX * svgUnitsPerPx();
    let best = null, bestScore = Infinity;
    touchCandidates(actionable).forEach(c => {
      const d = Math.hypot(c.x - pt.x, c.y - pt.y);
      if (d > Math.max(c.r, tol)) return;
      // a tap inside a figure/zombie body picks it over the node underneath (nodes are as big or bigger)
      const score = d - c.r - (c.tgt && d <= c.r ? 1e4 : 0);
      if (score < bestScore) { bestScore = score; best = Object.assign({}, c, { d, inBody: d <= c.r }); }
    });
    return best;
  }
  // Teams: the teammate whose body the tap hits (nearest centre), or null. Checked before the actionable
  // candidates so a reachable node within tap tolerance never wins a tap on a teammate and spends a move.
  // (Co-op keeps its old behaviour: zombies stand on players' nodes there.)
  function allyTap(cx, cy) {
    if (!S || destroyed || S.mode === 'coop') return null;
    const pt = toSvg(cx, cy);
    if (!pt) return null;
    let best = null;
    S.players.forEach(p => {
      const fg = figEls[p.id];
      if (!p.alive || !fg || fg.style.display === 'none' || !allyOf(p.id)) return;
      const q = figPlace(p.id);
      const d = Math.hypot(q.x - pt.x, q.y - pt.y);
      if (d <= FIG_R * q.k && (!best || d < best.d)) best = { d, hover: ev => onFigHover(p.id, ev) };
    });
    return best;
  }
  function lpCancel() { if (lpTimer) { clearTimeout(lpTimer); lpTimer = 0; } }
  svg.addEventListener('pointerover', e => { touchPtr = e.pointerType !== 'mouse'; }, true);
  svg.addEventListener('pointerdown', e => {
    touchPtr = e.pointerType !== 'mouse';
    if (!touchPtr) return;
    clearHover(); lpFired = false; lpCancel();
    lpX = e.clientX; lpY = e.clientY;
    lpTimer = setTimeout(() => {
      lpTimer = 0; lpFired = true;
      const c = touchPick(lpX, lpY, false);
      if (c) c.hover({ clientX: lpX, clientY: lpY });
    }, LONG_MS);
  }, true);
  svg.addEventListener('pointermove', e => {
    if (touchPtr && lpTimer && Math.hypot(e.clientX - lpX, e.clientY - lpY) > 10) lpCancel();
  }, true);
  svg.addEventListener('pointerup', lpCancel, true);
  svg.addEventListener('pointercancel', lpCancel, true);
  svg.addEventListener('contextmenu', e => { if (touchPtr) e.preventDefault(); });
  svg.addEventListener('click', e => {
    if (!touchPtr) return;
    e.stopPropagation();
    if (lpFired) { lpFired = false; return; }   // a long press shows the tooltip only
    const a = touchPick(e.clientX, e.clientY, true);
    const mate = allyTap(e.clientX, e.clientY);
    if (mate && !(a && a.tgt && a.inBody && a.d < mate.d)) { mate.hover(e); return; }
    if (a) { a.act(e); return; }
    const c = touchPick(e.clientX, e.clientY, false);
    if (c) c.hover(e); else clearHover();
  }, true);
  // a touch outside the board closes a tooltip opened by a tap
  function onDocDown(e) { if (e.pointerType !== 'mouse' && !svg.contains(e.target)) { lpCancel(); clearHover(); } }
  document.addEventListener('pointerdown', onDocDown, true);

  // ---------------------------------------------------------------- animations
  function tween(pid, from, to, ms) { return tweenEl(figEls[pid], from, to, ms); }
  function tweenEl(figEl, from, to, ms) {   // bind element once at tween start; scale from.k -> to.k
    const k0 = from.k || 1, k1 = to.k || 1;
    return new Promise(resolve => {
      const w = { done: resolve };
      let t0 = null;
      function frame(t) {
        if (destroyed) return;
        if (t0 === null) t0 = t;
        const k = Math.min(1, (t - t0) / ms);
        const sc = k0 === 1 && k1 === 1 ? '' : ' scale(' + (k0 + (k1 - k0) * k).toFixed(3) + ')';
        figEl.setAttribute('transform', 'translate(' + (from.x + (to.x - from.x) * k) + ' ' + (from.y + (to.y - from.y) * k) + ')' + sc);
        if (k < 1) w.raf = requestAnimationFrame(frame);
        else { waits.delete(w); resolve(); }
      }
      w.raf = requestAnimationFrame(frame);
      waits.add(w);
    });
  }

  // Straight-line hop (jump epic): the figure rises in an arc and lands on the target.
  function hop(pid, from, to, ms) {
    const figEl = figEls[pid];
    const h = 46 + Math.hypot(to.x - from.x, to.y - from.y) * 0.15;
    return new Promise(resolve => {
      const w = { done: resolve };
      let t0 = null;
      function frame(t) {
        if (destroyed) return;
        if (t0 === null) t0 = t;
        const k = Math.min(1, (t - t0) / ms);
        const x = from.x + (to.x - from.x) * k, y = from.y + (to.y - from.y) * k - h * 4 * k * (1 - k);
        figEl.setAttribute('transform', 'translate(' + x + ' ' + y + ') scale(' + (1 + 0.25 * 4 * k * (1 - k)).toFixed(3) + ')');
        if (k < 1) w.raf = requestAnimationFrame(frame);
        else { waits.delete(w); resolve(); }
      }
      w.raf = requestAnimationFrame(frame);
      waits.add(w);
    });
  }
  async function playJump(ev) {
    if (!nodes[ev.from] || !nodes[ev.to]) return;
    const a = figPos(ev.from), b = figPos(ev.to);
    const trail = el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, 'class': 'jump-trail', stroke: figColor(ev.pid) }, L.fx);
    await hop(ev.pid, a, b, JUMP_MS);
    if (destroyed) return;
    trail.remove();
    if (itemEls[ev.to] && (ev.pickups || []).length) clear(itemEls[ev.to]);
    if (epicEls[ev.to]) { epicEls[ev.to].remove(); delete epicEls[ev.to]; }
    const p = S.players[ev.pid];
    p.node = ev.to;
    placeFigs();
    renderBadges(p);
  }

  // Sword strike: a slash across the target, "SWORD −2" / shield text; ev.kills hides the target.
  async function playSwordHit(ev) {
    const zt = isZ(ev.target) ? zById(ev.target) : null;
    const t = zt || S.players[ev.target];
    const fg = targetEl(ev.target);
    if (!t || !fg) return;
    const b = targetPlace(ev.target);
    const R = zt ? ZOMBIE_R * (b.k || 1) : FIG_R;
    const slash = el('path', { d: 'M' + (b.x - 20) + ' ' + (b.y + 20) + 'L' + (b.x + 20) + ' ' + (b.y - 20), 'class': 'sword-slash', stroke: figColor(ev.pid) }, L.fx);
    const txt = el('text', { x: b.x, y: b.y - R - 14, 'class': 'shot-text ' + (ev.shielded ? 'shield' : 'hit') }, L.fx,
      ev.shielded ? tr('shot_sword_shielded') : tr('shot_sword', { dmg: ev.damage }));
    if (!ev.shielded) { fg.classList.remove('flash'); void fg.getBoundingClientRect(); fg.classList.add('flash'); }
    await sleep(SHOT_MS);
    if (destroyed) return;
    slash.remove();
    txt.remove();
    fg.classList.remove('flash');
    if (zt) { zt.hp -= ev.damage || 0; renderZombies(); renderInteractive(); return; }
    if (ev.kills) { t.alive = false; fg.style.display = 'none'; placeFigs(); }
  }
  // Sword over on a shared node: the holder slides to the nearest free node.
  async function playSwordStep(ev) {
    const p = S.players[ev.pid];
    if (!p || !nodes[ev.to]) return;
    await tween(ev.pid, figPlace(ev.pid), figPos(ev.to), STEP_MS * 2);
    if (destroyed) return;
    p.node = ev.to;
    placeFigs();
  }

  // Mine goes off: blast ring + text at the node, the victim flashes; ev.kills hides the victim.
  async function playMineHit(ev) {
    const n = nodes[ev.node];
    if (!n) return;
    L.mines.querySelectorAll('[data-node]').forEach(m => { if (m.getAttribute('data-node') === ev.node) m.remove(); });
    const p = figPos(ev.node);
    const ring = el('circle', { cx: p.x, cy: p.y, r: 30, 'class': 'mine-blast' }, L.fx);
    const txt = el('text', { x: p.x, y: p.y - FIG_R - 14, 'class': 'shot-text ' + (ev.shielded ? 'shield' : 'hit') }, L.fx,
      ev.shielded ? tr('shot_mine_shielded') : tr('shot_mine', { dmg: ev.damage }));
    const fg = figEls[ev.pid];
    if (fg && !ev.shielded) { fg.classList.remove('flash'); void fg.getBoundingClientRect(); fg.classList.add('flash'); }
    await sleep(SHOT_MS);
    if (destroyed) return;
    ring.remove();
    txt.remove();
    if (fg) fg.classList.remove('flash');
    if (ev.kills && fg) { S.players[ev.pid].alive = false; fg.style.display = 'none'; }
  }
  // A new mine on the board right away (the next render redraws it from the state).
  function playMineSet(ev) {
    drawPlacedMine({ owner: ev.pid, node: ev.node, hidden: !!ev.hidden });
    return sleep(200);
  }
  // An epic lands: a pulse at the node.
  async function playEpicLand(ev) {
    const n = nodes[ev.node];
    if (!n) return;
    const ring = el('circle', { cx: n.x, cy: n.y, r: 26, 'class': 'epic-pulse epic-' + ev.tier }, L.fx);
    const g = el('g', { 'pointer-events': 'none' }, L.fx);
    drawEpic(g, ev.cat, ev.tier, n.x, n.y, 1);
    await sleep(500);
    if (destroyed) return;
    ring.remove();
    g.remove();
  }

  // Figure walks along the server's path; a picked-up item vanishes when the figure reaches it.
  async function playMove(ev) {
    const path = ev.path || [];
    const picked = {};
    (ev.pickups || []).forEach(pu => { picked[pu.id] = true; });
    for (let i = 1; i < path.length; i++) {
      if (!nodes[path[i - 1]] || !nodes[path[i]]) break;
      await tween(ev.pid, i === 1 ? figPlace(ev.pid) : figPos(path[i - 1]), figPos(path[i]), STEP_MS);
      if (destroyed) return;
      if (picked[path[i]] && itemEls[path[i]]) clear(itemEls[path[i]]);
      if (epicEls[path[i]]) { epicEls[path[i]].remove(); delete epicEls[path[i]]; }   // visiting takes an epic
      const r = relay();   // relay: visiting the live token picks it up on the way (the relayPick fx follows)
      if (r && r.live && tokenNode() === path[i]) { r.carrier = ev.pid; r.at = null; r.held = 0; renderRelay(); renderBadges(S.players[ev.pid]); }
    }
    const p = S.players[ev.pid];
    if (path.length && nodes[path[path.length - 1]]) p.node = path[path.length - 1];
    placeFigs();   // a strike move ends beside the target; a figure leaving a shared node grows back
    renderBadges(p);
  }

  // Shot line + roll text, held for SHOT_MS; ev.kills hides the target afterwards.
  async function playShot(ev) {
    const a = figPlace(ev.pid), b = targetPlace(ev.target);
    const fg = targetEl(ev.target);
    if (!b || !fg) return;
    const zt = isZ(ev.target) ? zById(ev.target) : null;
    const R = zt ? ZOMBIE_R * (b.k || 1) : FIG_R;
    const line = el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, 'class': 'shot', stroke: figColor(ev.pid) }, L.fx);
    const dbl = ev.burst || ev.epicBurst ? tr('shot_burst') : '';
    const txt = el('text', { x: b.x, y: b.y - R - 14, 'class': 'shot-text ' + (ev.shielded ? 'shield' : ev.hit ? 'hit' : 'miss') }, L.fx,
      ev.roll + ' · ' + (ev.shielded ? tr(ev.epicShield ? 'shot_epic_shielded' : 'shot_shielded') : ev.hit ? tr('shot_hit', { dmg: ev.damage, burst: dbl }) : tr('shot_miss')));
    if (ev.hit && !ev.shielded) {
      fg.classList.remove('flash'); void fg.getBoundingClientRect(); fg.classList.add('flash');
    }
    await sleep(SHOT_MS);
    if (destroyed) return;
    line.remove();
    txt.remove();
    fg.classList.remove('flash');
    if (zt) { if (ev.hit) { zt.hp -= ev.damage || 0; renderZombies(); renderInteractive(); } return; }
    if (ev.kills) { S.players[ev.target].alive = false; fg.style.display = 'none'; }
  }

  // ---- zombie phase / co-op animations (the next render() redraws everything from the state)
  async function playZombieMove(ev) {
    const z = zById(ev.id), g = z && zEls[z.id];
    const path = ev.path || [];   // the walked nodes (a boss's steps is the raw roll, it may stop early)
    if (ev.boss && ev.stalled && S.boss) S.boss.stall = false;   // the stall is spent on this skipped action
    if (!z || !g || path.length < 2) return;
    g.classList.add('walking');
    for (let i = 1; i < path.length; i++) {
      if (!nodes[path[i - 1]] || !nodes[path[i]]) break;
      const to = figPos(path[i]);
      await tweenEl(g, i === 1 ? zPlace(z) : Object.assign(figPos(path[i - 1]), { k: 0.85 }), { x: to.x, y: to.y, k: 0.85 }, Z_STEP_MS);
      if (destroyed) return;
    }
    g.classList.remove('walking');
    z.node = path[path.length - 1];
    placeZombies();
    if (z.boss && S.boss && S.boss.route) { const k = S.boss.route.indexOf(z.node); if (k >= 0) S.boss.pos = k; renderRoute(); }
  }
  // Boss stall: a "Stalled!" text over the boss token (the HUD bar flashes on the same fx).
  async function playBossStall(ev) {
    if (S.boss) S.boss.stall = true;
    const z = zById(ev.id);
    if (!z) return;
    const p = zPlace(z);
    const txt = el('text', { x: p.x, y: p.y - BOSS_R - 14, 'class': 'shot-text shield boss-stall' }, L.fx, tr('boss_stalled'));
    await sleep(520);
    if (destroyed) return;
    txt.remove();
  }
  async function playZombieHit(ev) {
    const p = S.players[ev.pid], fg = figEls[ev.pid];
    if (!p || !fg) return;
    const b = figPlace(ev.pid);
    const z = zById(ev.id), zg = z && zEls[z.id];
    if (zg) { zg.classList.remove('bite'); void zg.getBoundingClientRect(); zg.classList.add('bite'); }
    const txt = el('text', { x: b.x, y: b.y - FIG_R - 14, 'class': 'shot-text ' + (ev.shielded ? 'shield' : 'hit') }, L.fx,
      ev.shielded ? tr('shot_z_shielded') : tr('shot_z_hit', { dmg: ev.damage }));
    if (!ev.shielded) { fg.classList.remove('flash'); void fg.getBoundingClientRect(); fg.classList.add('flash'); }
    await sleep(Z_HIT_MS);
    if (destroyed) return;
    txt.remove();
    if (zg) zg.classList.remove('bite');
    if (ev.killed) { fg.classList.remove('flash'); p.alive = false; fg.style.display = 'none'; placeFigs(); }
  }
  async function playZombieMine(ev) {
    const n = nodes[ev.node];
    if (!n) return;
    L.mines.querySelectorAll('[data-node]').forEach(m => { if (m.getAttribute('data-node') === ev.node) m.remove(); });
    const z = zById(ev.id);
    const p = z ? zPlace(z) : figPos(ev.node);
    const ring = el('circle', { cx: p.x, cy: p.y, r: 26, 'class': 'mine-blast' }, L.fx);
    const txt = el('text', { x: p.x, y: p.y - ZOMBIE_R - 14, 'class': 'shot-text hit' }, L.fx, tr('shot_mine', { dmg: ev.damage }));
    if (z) { z.hp -= ev.damage || 0; renderZombies(); }
    await sleep(380);
    if (destroyed) return;
    ring.remove();
    txt.remove();
  }
  async function playZombieDie(ev) {
    const z = zById(ev.id), g = z && zEls[z.id];
    if (g) g.classList.add('dying');
    await sleep(360);
    if (destroyed) return;
    if (z) S.zombies.splice(S.zombies.indexOf(z), 1);
    if (ev.drop) S.drops.push({ node: ev.node, type: ev.drop, round: S.round });   // a standing player's dropPick follows
    renderZombies();
    renderDrops();
    renderInteractive();
  }
  async function playZombieSpawn(ev) {
    const n = nodes[ev.node];
    if (!n || zById(ev.id)) return;
    const p = figPos(ev.node);
    const ring = el('circle', { cx: p.x, cy: p.y, r: 22, 'class': 'z-spawn-ring' }, L.fx);
    S.zombies.push(ev.boss ? { id: ev.id, node: ev.node, hp: ev.hp, boss: true } : { id: ev.id, node: ev.node, hp: ev.hp || G.ZOMBIE_HP || 6 });
    if (ev.boss && S.boss) { Object.assign(S.boss, { id: ev.id, maxHp: ev.hp, pos: 0, enter: S.round }); renderRoute(); }
    renderZombies();
    if (zEls[ev.id]) zEls[ev.id].classList.add('spawn');
    await sleep(240);
    if (destroyed) return;
    ring.remove();
  }
  // ---- infection animations (the next render() redraws everything from the state)
  const INF_PULSE_MS = 600;
  function pulseAt(pos) { return el('circle', { cx: pos.x, cy: pos.y, r: FIG_R + 6, 'class': 'inf-pulse' }, L.fx); }
  // Bite: the human flashes, "BITE −1" / shield text; its HP drops in place (a conversion follows as 'infect').
  async function playBite(ev) {
    const t = S.players[ev.target], fg = figEls[ev.target];
    if (!t || !fg) return;
    const b = figPlace(ev.target);
    const txt = el('text', { x: b.x, y: b.y - FIG_R - 14, 'class': 'shot-text ' + (ev.shielded ? 'shield' : 'hit') }, L.fx,
      ev.shielded ? tr('shot_bite_shielded') : tr('shot_bite', { dmg: ev.damage }));
    if (!ev.shielded) { fg.classList.remove('flash'); void fg.getBoundingClientRect(); fg.classList.add('flash'); }
    await sleep(Z_HIT_MS * 2);
    if (destroyed) return;
    txt.remove();
    fg.classList.remove('flash');
    t.hp = Math.max(0, t.hp - (ev.damage || 0));
    renderFigs();   // the HP shown now (a conversion follows as 'infect')
  }
  // A human converts on its node: green pulse, re-skinned as infected.
  async function playInfect(ev) {
    const p = S.players[ev.pid];
    if (!p) return;
    Object.assign(p, { team: G.TEAM_I === undefined ? 1 : G.TEAM_I, alive: true, hp: G.INFECT_HP || 4, epic: null, shield: false, weapon: false, burst: 0, mines: 0, speed: [] });
    const ring = pulseAt(figPlace(ev.pid));
    renderFigs();
    renderInteractive();
    await sleep(INF_PULSE_MS);
    if (destroyed) return;
    ring.remove();
  }
  // A killed infected goes down (hidden until it rises).
  async function playInfectDown(ev) {
    const p = S.players[ev.pid], fg = figEls[ev.pid];
    if (!p || !fg) return;
    fg.classList.add('dying');
    await sleep(360);
    if (destroyed) return;
    fg.classList.remove('dying');
    p.alive = false;
    fg.style.display = 'none';
    placeFigs();
  }
  // A down infected rises on its respawn node: green pulse.
  async function playInfectRise(ev) {
    const p = S.players[ev.pid];
    if (!p || !nodes[ev.node]) return;
    Object.assign(p, { node: ev.node, alive: true, hp: G.INFECT_HP || 4 });
    renderFigs();
    const ring = pulseAt(figPlace(ev.pid));
    await sleep(INF_PULSE_MS);
    if (destroyed) return;
    ring.remove();
  }
  // ---- relay: the fx update the board's relay copy (the next render() redraws it from the state)
  function relayFx(ev) {
    const r = relay();
    if (!r) return Promise.resolve();
    const was = r.carrier;
    if (ev.type === 'relayPick') Object.assign(r, { carrier: ev.pid, at: null, held: 0 });
    else if (ev.type === 'relayDrop') Object.assign(r, { carrier: null, at: ev.node, held: 0 });
    else if (ev.type === 'relayReset') Object.assign(r, { carrier: null, at: null, held: 0 });
    else if (ev.type === 'relayDeliver') { r.score[ev.pid] = ev.score; Object.assign(r, { carrier: null, at: null, held: 0 }); }
    else if (ev.type === 'relaySpot') { r.spot = Math.max(0, spots.indexOf(ev.node)); r.live = false; }
    renderRelay();
    [was, r.carrier].forEach(pid => { if (pid !== null && pid !== undefined && S.players[pid]) renderBadges(S.players[pid]); });
    if (ev.type !== 'relayDeliver' && ev.type !== 'relayDrop') return Promise.resolve();
    if (!nodes[ev.node]) return Promise.resolve();
    const ring = pulseAt(nodePos(ev.node));   // a delivery / drop flashes its node
    ring.setAttribute('class', 'relay-pulse');
    return sleep(INF_PULSE_MS).then(() => { if (!destroyed) ring.remove(); });
  }
  // A knocked-out player reappears (home or the nearest free node).
  async function playRelayRespawn(ev) {
    const p = S.players[ev.pid];
    if (!p || !nodes[ev.node]) return;
    Object.assign(p, { node: ev.node, alive: true, hp: G.MAX_HP || 5 });
    renderFigs();
    const ring = pulseAt(figPlace(ev.pid));
    ring.setAttribute('class', 'relay-pulse');
    await sleep(INF_PULSE_MS);
    if (destroyed) return;
    ring.remove();
  }
  function removeDrop(node, type) {
    const i = S.drops.findIndex(d => d.node === node && d.type === type);
    if (i >= 0) { S.drops.splice(i, 1); renderDrops(); }
  }

  function play(ev) {
    if (destroyed || !S) return Promise.resolve();
    clearHover();
    if (ev.type === 'move') return playMove(ev);
    if (ev.type === 'shot') return playShot(ev);
    if (ev.type === 'jump') return playJump(ev);
    if (ev.type === 'swordHit') return playSwordHit(ev);
    if (ev.type === 'swordStep') return playSwordStep(ev);
    if (ev.type === 'mineHit') return playMineHit(ev);
    if (ev.type === 'mineSet') return playMineSet(ev);
    if (ev.type === 'epicLand') return playEpicLand(ev);
    if (ev.type === 'bite') return playBite(ev);
    if (ev.type === 'infect') return playInfect(ev);
    if (ev.type === 'infectDown') return playInfectDown(ev);
    if (ev.type === 'infectRise') return playInfectRise(ev);
    if (ev.type === 'relayRespawn') return playRelayRespawn(ev);
    if (/^relay(Pick|Drop|Reset|Deliver|Spot)$/.test(ev.type)) return relayFx(ev);
    if (ev.type === 'zombieMove') return playZombieMove(ev);
    if (ev.type === 'zombieHit') return playZombieHit(ev);
    if (ev.type === 'zombieMine') return playZombieMine(ev);
    if (ev.type === 'zombieDie') return playZombieDie(ev);
    if (ev.type === 'zombieSpawn') return playZombieSpawn(ev);
    if (ev.type === 'bossStall') return playBossStall(ev);
    if (ev.type === 'dropPick' || ev.type === 'dropGone') { removeDrop(ev.node, ev.item); return Promise.resolve(); }
    if (ev.type === 'turn') {
      // active ring moves to the new player right away
      S.turn = ev.pid;
      S.players.forEach(p => figEls[p.id].classList.toggle('active', p.id === ev.pid));
      return sleep(250);
    }
    return Promise.resolve();
  }

  function destroy() {
    destroyed = true;
    waits.forEach(w => { clearTimeout(w.t); cancelAnimationFrame(w.raf); w.done(); });
    waits.clear();
    tip.remove();
    lpCancel();
    document.removeEventListener('pointerdown', onDocDown, true);
    clear(svg);
  }

  return { render, refresh, relabel, play, clearHover, destroy };
}
