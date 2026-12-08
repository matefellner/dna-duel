// ponytail: copied from index.html — single player must stay one HTML + one JS
//
// SVG board for the multiplayer client. Drawing code is a port of index.html
// (el, icon paths, drawRoom/drawP/drawAtom/drawFigToken/drawItem/drawCountdown/
// drawBadge, buildBoard, renderBoard/Badges/Items/Reach, tooltips, tween, shot
// animation). Engine functions are the classic globals from /rules.js; they are
// only used for display (reach, hit chance, tooltips) — the server decides.
//
// createBoard(svg, { seq, t, onNode(id), onFig(pid), name(pid), canAct() })
//   -> { render(state, me), refresh(), play(event) -> Promise, clearHover(), destroy() }
// canAct() is the caller's input gate (own turn, not animating, no intent in flight);
// refresh() re-applies reach/target highlights after that gate changes.
// t(key, params?) is the i18n translation function; falls back to English text if omitted.

const G = globalThis;   // buildMap, reachable, canShoot, hitChance, itemAt, ... (rules.js)

const SVGNS = 'http://www.w3.org/2000/svg';
// BASES: base letter → no translated text; use t('base_A_name') etc. via callers.
// Keys A/T/G/C used for CSS class lookups; colour handled by SVG gradients.
export const BASES = { A: {}, T: {}, G: {}, C: {} };
const RING = { C4: 1, O4: 1, C1: 1, C2: 1, C3: 1 };
const RING_ORDER = ['C4', 'O4', 'C1', 'C2', 'C3'];
export const STEP_MS = 150;   // figure animation per bond
export const SHOT_MS = 750;   // shot animation hold
const FIG_VAR = ['--f0', '--f1', '--f2', '--f3'];
const FIG_R = 24;             // figure body radius (atoms are 13, P is 17)
// ITEMS: type → colour only; display text fetched via t('item_TYPE_title') etc.
export const ITEMS = {
  heal:   { color: 'var(--heal)' },
  weapon: { color: 'var(--weapon)' },
  burst:  { color: 'var(--burst)' },
  speed:  { color: 'var(--speed)' },
  shield: { color: 'var(--shield-ring)' }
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

// bonusList(s, p, t?) — t is the i18n function. Returns display list for a player's bonuses.
// [{ type, short (badge number or ''), chip (panel label), title (tooltip) }]
export function bonusList(s, p, t) {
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
  return out;
}

const SVG_DEFS = `
  <radialGradient id="pglow"><stop offset="0%" class="pglow-stop0"/><stop offset="100%" class="pglow-stop1"/></radialGradient>
  <linearGradient id="grad-A" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" class="stopA0"/><stop offset="100%" class="stopA1"/></linearGradient>
  <linearGradient id="grad-T" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" class="stopT0"/><stop offset="100%" class="stopT1"/></linearGradient>
  <linearGradient id="grad-G" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" class="stopG0"/><stop offset="100%" class="stopG1"/></linearGradient>
  <linearGradient id="grad-C" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" class="stopC0"/><stop offset="100%" class="stopC1"/></linearGradient>
  <linearGradient id="grad-shield" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" class="shield-stop0"/><stop offset="100%" class="shield-stop1"/></linearGradient>
  <filter id="fig-shadow" x="-50%" y="-50%" width="200%" height="200%">
    <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" flood-color="#000000" flood-opacity=".45"/>
  </filter>`;

// Small bonus badges around the figure, clear of its label: weapon top-left, burst top-right,
// speed bottom-right, shield bottom-left. Burst/speed are pills with a count extending outward.
// On a base room the figure stands under the room's bonus text, so the upper pair moves to the sides.
export const BADGE_POS = {   // offsets from the figure centre (body radius 24)
  node: { weapon: [-22.5, -22.5], burst: [22.5, -22.5], speed: [22.5, 22.5], shield: [-22.5, 22.5] },
  base: { weapon: [-34, -2],      burst: [34, -2],      speed: [24, 24],     shield: [-24, 24] }
};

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
  const waits = new Set(); // pending sleeps / tweens: resolved at destroy so awaiting code unblocks

  // svg skeleton (index.html has these in the markup)
  svg.setAttribute('viewBox', '-12 15 1024 870');
  clear(svg);
  const defs = el('defs', {}, svg);
  defs.innerHTML = SVG_DEFS;   // static markup, no player data
  const L = {};
  ['sugar', 'bonds', 'nodes', 'items', 'path', 'figs', 'fx'].forEach(k => { L[k] = el('g', {}, svg); });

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
  function canAct() {
    return !destroyed && !!S && me >= 0 && S.over === null && S.turn === me && S.players[me].alive && opts.canAct();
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
    g.addEventListener('mouseenter', e => onNodeHover(id, e));
    g.addEventListener('mousemove', moveTip);
    g.addEventListener('mouseleave', clearHover);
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
      drawFigToken(g, p.id, p.id === me ? tr('you') : String(p.id + 1));
      el('g', { 'class': 'badges' }, g);   // filled by renderBadges; moves with the figure
      if (p.id === me) g.style.pointerEvents = 'none';  // own figure: clicks fall through to nothing
      g.addEventListener('mouseenter', e => onFigHover(p.id, e));
      g.addEventListener('mousemove', moveTip);
      g.addEventListener('mouseleave', clearHover);
      g.addEventListener('click', () => onFigClick(p.id));
      return g;
    });
  }
  function setFig(pid, pos) { figEls[pid].setAttribute('transform', 'translate(' + pos.x + ' ' + pos.y + ')'); }

  // ---------------------------------------------------------------- render
  function renderFigs() {
    S.players.forEach(p => {
      const g = figEls[p.id];
      g.style.display = p.alive ? '' : 'none';
      setFig(p.id, figPos(p.node));
      g.classList.toggle('active', S.over === null && S.turn === p.id);
      renderBadges(p);
    });
  }
  function renderBadges(p) {
    const g = figEls[p.id].querySelector('.badges');
    clear(g);
    const pos = BADGE_POS[nodes[p.node].kind === 'base' ? 'base' : 'node'];
    bonusList(S, p, tr).forEach(b => {
      const bg = el('g', { 'class': 'badge badge-' + b.type }, g);
      el('title', {}, bg, b.title);
      drawBadge(bg, b.type, pos[b.type][0], pos[b.type][1], b.short);
    });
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
  }
  // Reach highlight + shootable targets: only on the own turn while input is open.
  function renderInteractive() {
    const act = canAct();
    const r = act ? G.reachable(S, me) : {};
    Object.keys(nodeEls).forEach(id => nodeEls[id].classList.toggle('reach', r[id] !== undefined));
    S.players.forEach(p => {
      figEls[p.id].classList.toggle('target', p.id !== me && act && G.canShoot(S, me, p.id));
    });
    if (!act) clear(L.path);
  }

  function render(state, mySeat) {
    if (destroyed) return;
    const players = state.players.map(p => Object.assign({}, p, { speed: (p.speed || []).slice() }));
    S = Object.assign({}, state, { map, players });
    if (mySeat !== me || figEls.length !== players.length) { me = mySeat; buildFigs(); }
    clear(L.fx);
    renderFigs();
    renderItems();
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
      S.players.forEach(p => { if (figEls[p.id]) renderBadges(p); });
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
    return lines;
  }

  function onNodeHover(id, e) {
    if (!S || destroyed) return;
    clear(L.path);
    const lines = nodeInfo(id);
    if (canAct()) {
      const r = G.reachable(S, me);
      if (r[id] !== undefined) {
        const path = G.shortestPath(map, S.players[me].node, id);
        const pts = path.map(nid => { const p = nodePos(nid); return p.x + ',' + p.y; }).join(' ');
        el('polyline', { points: pts, 'class': 'hover-path' }, L.path);
        const freeUse = Math.min(r[id], S.freeMoves || 0);
        const free = freeUse ? tr('tip_move_free', { n: freeUse }) : '';
        lines.push([tr('tip_move', { cost: r[id], free, left: S.actions - (r[id] - freeUse) })]);
      } else if (id !== S.players[me].node) {
        const d = G.distances(map, S.players[me].node)[id];
        lines.push([['warn', G.occupied(S, id) ? tr('tip_occupied') : tr('tip_unreachable', { n: d })]]);
      }
    }
    showTip(lines, e);
  }

  function onNodeClick(id) {
    if (!canAct()) return;
    if (G.reachable(S, me)[id] === undefined) return;
    clearHover();
    opts.onNode(id);
  }

  function onFigHover(pid, e) {
    if (!S || destroyed) return;
    const p = S.players[pid];
    if (!p.alive) return;
    clear(L.path);
    const lines = [[['b', opts.name(pid)], ' — ' + tr('hp_title', { n: p.hp })]];
    const bl = bonusList(S, p, tr);
    if (bl.length) lines.push([tr('tip_fig_bonus', { bonuses: bl.map(x => x.chip).join(' · ') })]);
    const b = G.baseAt(S, pid);
    if (b) lines.push([tr('tip_base', { bonus: tr('base_' + b + '_bonus'), eff: tr('base_' + b + '_eff') })]);
    if (pid !== me && canAct()) {
      const d = G.distances(map, S.players[me].node)[p.node];
      lines.push([tr('tip_dist', { d, range: G.range(S, me) })]);
      lines.push([tr('tip_hit_chance').split('{pct}')[0], ['b', Math.round(G.hitChance(S, me, pid) * 100) + '%'], tr('tip_hit_chance').split('{pct}')[1] || '']);
      if (G.canShoot(S, me, pid)) {
        lines.push([tr('tip_shoot')]);
        const a = figPos(S.players[me].node), tgt = figPos(p.node);
        el('line', { x1: a.x, y1: a.y, x2: tgt.x, y2: tgt.y, 'class': 'aim' }, L.path);
      } else if (S.actions < 2) {
        lines.push([['warn', tr('tip_no_actions')]]);
      } else {
        lines.push([['warn', tr('tip_out_of_range')]]);
      }
    }
    showTip(lines, e);
  }

  function onFigClick(pid) {
    if (!canAct() || !G.canShoot(S, me, pid)) return;
    clearHover();
    opts.onFig(pid);
  }

  // ---------------------------------------------------------------- animations
  function tween(pid, from, to, ms) {
    const figEl = figEls[pid]; // bind element once at tween start
    return new Promise(resolve => {
      const w = { done: resolve };
      let t0 = null;
      function frame(t) {
        if (destroyed) return;
        if (t0 === null) t0 = t;
        const k = Math.min(1, (t - t0) / ms);
        figEl.setAttribute('transform', 'translate(' + (from.x + (to.x - from.x) * k) + ' ' + (from.y + (to.y - from.y) * k) + ')');
        if (k < 1) w.raf = requestAnimationFrame(frame);
        else { waits.delete(w); resolve(); }
      }
      w.raf = requestAnimationFrame(frame);
      waits.add(w);
    });
  }

  // Figure walks along the server's path; a picked-up item vanishes when the figure reaches it.
  async function playMove(ev) {
    const path = ev.path || [];
    const picked = {};
    (ev.pickups || []).forEach(pu => { picked[pu.id] = true; });
    for (let i = 1; i < path.length; i++) {
      if (!nodes[path[i - 1]] || !nodes[path[i]]) break;
      await tween(ev.pid, figPos(path[i - 1]), figPos(path[i]), STEP_MS);
      if (destroyed) return;
      if (picked[path[i]] && itemEls[path[i]]) clear(itemEls[path[i]]);
    }
    const p = S.players[ev.pid];
    if (path.length && nodes[path[path.length - 1]]) p.node = path[path.length - 1];
    setFig(ev.pid, figPos(p.node));
    renderBadges(p);
  }

  // Shot line + roll text, held for SHOT_MS; ev.kills hides the target afterwards.
  async function playShot(ev) {
    const a = figPos(S.players[ev.pid].node), b = figPos(S.players[ev.target].node);
    const line = el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, 'class': 'shot', stroke: figColor(ev.pid) }, L.fx);
    const txt = el('text', { x: b.x, y: b.y - FIG_R - 14, 'class': 'shot-text ' + (ev.shielded ? 'shield' : ev.hit ? 'hit' : 'miss') }, L.fx,
      ev.roll + ' · ' + (ev.shielded ? tr('shot_shielded') : ev.hit ? tr('shot_hit', { dmg: ev.damage, burst: ev.burst ? tr('shot_burst') : '' }) : tr('shot_miss')));
    const fg = figEls[ev.target];
    if (ev.hit && !ev.shielded) {
      fg.classList.remove('flash'); void fg.getBoundingClientRect(); fg.classList.add('flash');
    }
    await sleep(SHOT_MS);
    if (destroyed) return;
    line.remove();
    txt.remove();
    fg.classList.remove('flash');
    if (ev.kills) { S.players[ev.target].alive = false; fg.style.display = 'none'; }
  }

  function play(ev) {
    if (destroyed || !S) return Promise.resolve();
    clearHover();
    if (ev.type === 'move') return playMove(ev);
    if (ev.type === 'shot') return playShot(ev);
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
    clear(svg);
  }

  return { render, refresh, relabel, play, clearHover, destroy };
}
