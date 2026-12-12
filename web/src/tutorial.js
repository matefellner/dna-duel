// ponytail: copied from index.html — single player must stay one HTML + one JS
//
// Rules tutorial (modal), ported from index.html: same slides, text and SVGs, except the
// multiplayer-specific sentences (opponents, win/elimination, turn timer, disconnects).
// The board SVG's <defs> (gradients, shadow) must be in the document, as in index.html.
// Slide text is static markup (no player data), so innerHTML is safe here.
//
// openTutorial(returnFocusEl, onClose) -> close()   — one dialog at a time; Esc / × / backdrop close it.

import { el, drawRoom, drawP, drawAtom, drawFigToken, drawItem, drawCountdown, drawBadge, ROOM_W,
  drawEpic, drawEpicWarn, drawEpicItem, drawEpicBadge, drawMine, EPIC_CATS, figColor, drawZombieToken, drawBossToken } from './board.js';

function tSvg(w, h) { return el('svg', { viewBox: '0 0 ' + w + ' ' + h, 'class': 'tut-svg', 'aria-hidden': 'true', focusable: 'false' }); }
function tText(g, x, y, txt, cls) { return el('text', { x, y, 'class': 'tut-lbl ' + (cls || '') }, g, txt); }
function tBond(g, a, b, ring) { el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], 'class': 'bond' + (ring ? ' ring' : '') }, g); }
function tFig(g, pid, x, y, k, figLabel) {
  const lbl = figLabel ? figLabel[pid] : String(pid + 1);
  const f = el('g', { 'class': 'fig', transform: 'translate(' + x + ' ' + y + ')' + (k ? ' scale(' + k + ')' : '') }, g);
  drawFigToken(f, pid, lbl);
  return f;
}
const PIPS = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]]
};
function tDie(g, cx, cy, size, n, cls) {
  el('rect', { x: cx - size / 2, y: cy - size / 2, width: size, height: size, rx: size * 0.2, 'class': 'tut-die ' + (cls || '') }, g);
  PIPS[n].forEach(p => {
    el('circle', { cx: cx + p[0] * size * 0.26, cy: cy + p[1] * size * 0.26, r: size * 0.085, 'class': 'tut-pip ' + (cls || '') }, g);
  });
}
function tArrow(g, x1, x2, y) { el('path', { d: 'M' + x1 + ' ' + y + 'H' + x2 + 'M' + (x2 - 10) + ' ' + (y - 9) + 'L' + x2 + ' ' + y + 'L' + (x2 - 10) + ' ' + (y + 9), 'class': 'tut-arrow' }, g); }

function buildTUT(t, figLabel) {
  const tr = t || (k => k);
return [
  {
    title: tr('tut0_title'),
    text: tr('tut0_text').split('|'),
    pic() {
      const lbls = tr('tut0_lbl').split('|');
      const s = tSvg(470, 150);
      tDie(s, 42, 68, 58, 2);   // 2d4: two dice, the sum is the number of actions
      tDie(s, 108, 68, 58, 3);
      tText(s, 75, 133, lbls[0], 'mid muted');
      tArrow(s, 140, 188, 68);
      tText(s, 330, 22, lbls[1], 'mid');
      const groups = [[1, lbls[2]], [2, lbls[3]], [2, lbls[4]]];
      let x = 222;
      groups.forEach(gr => {
        const x0 = x;
        for (let k = 0; k < gr[0]; k++) { el('circle', { cx: x, cy: 68, r: 12, 'class': 'tut-apip' }, s); x += 32; }
        tText(s, (x0 + x - 32) / 2, 106, gr[1], 'mid');
        x += 30;
      });
      return s;
    }
  },
  {
    title: tr('tut1_title'),
    text: tr('tut1_text').split('|'),
    pic() {
      const lbls = tr('tut1_lbl').split('|');
      const s = tSvg(580, 165);
      const xs = [50, 130, 210, 290, 370, 450, 530], y = 72;
      const lab = ['P', 'O', '', '', 'O', '', 'O'];
      for (let i = 1; i < xs.length; i++) tBond(s, [xs[i - 1], y], [xs[i], y]);
      [1, 3, 4].forEach(i => { el('circle', { cx: xs[i], cy: y, r: lab[i] ? 17 : 14, 'class': 'tut-reach' }, s); });
      xs.forEach((x, i) => { if (i === 0) drawP(s, x, y); else drawAtom(s, x, y, lab[i]); });
      el('polyline', { points: xs.slice(0, 5).map(x => x + ',' + y).join(' '), 'class': 'hover-path' }, s);
      tFig(s, 0, xs[0], y, null, figLabel);
      tFig(s, 1, xs[2], y, null, null);
      tText(s, 14, 20, lbls[0], '');
      ['', '1', '', '3', '4', '5', '6'].forEach((t, i) => { if (t) tText(s, xs[i], 122, t, 'mid ' + (i > 4 ? 'muted' : 'big')); });
      tText(s, xs[2], 116, lbls[1], 'mid muted');
      tText(s, xs[2], 134, lbls[2], 'mid muted');
      tText(s, 490, 150, lbls[3], 'mid muted');
      return s;
    }
  },
  {
    title: tr('tut2_title'),
    text: tr('tut2_text').split('|'),
    pic() {
      const lbls = tr('tut2_lbl').split('|');
      const s = tSvg(560, 205);
      const pts = [[60, 62], [100, 150], [240, 150], [280, 62]];
      for (let i = 1; i < pts.length; i++) tBond(s, pts[i - 1], pts[i]);
      drawAtom(s, pts[1][0], pts[1][1], 'O');
      drawAtom(s, pts[2][0], pts[2][1], '');
      for (let j = 1; j < pts.length; j++) {
        let mx = (pts[j - 1][0] + pts[j][0]) / 2, my = (pts[j - 1][1] + pts[j][1]) / 2;
        if (j === 2) my += 22; else mx += (j === 1 ? -22 : 22);
        el('circle', { cx: mx, cy: my, r: 11, 'class': 'tut-num' }, s);
        tText(s, mx, my + 0.5, String(j), 'mid');
      }
      el('line', { x1: pts[0][0], y1: pts[0][1], x2: pts[3][0], y2: pts[3][1], 'class': 'aim' }, s);
      tFig(s, 0, pts[0][0], pts[0][1], null, figLabel);
      tFig(s, 2, pts[3][0], pts[3][1], null, null);
      tText(s, 170, 22, lbls[0], 'mid');
      for (let r = 1; r <= 6; r++) {
        const col = (r - 1) % 3, row = r > 3 ? 1 : 0;
        tDie(s, 400 + col * 56, 52 + row * 58, 44, r, r > 3 ? 'hit' : 'dim');
      }
      tText(s, 456, 162, lbls[1], 'mid big hit');
      tText(s, 456, 186, lbls[2], 'mid muted');
      return s;
    }
  },
  {
    title: tr('tut3_title'),
    text: tr('tut3_text').split('|'),
    pic() {
      const s = tSvg(580, 170);
      const rooms = [['A', 70], ['T', 205], ['C', 375], ['G', 510]], y = 66;
      [[0, 1, 2], [2, 3, 3]].forEach(pr => {
        const a = rooms[pr[0]][1] + ROOM_W / 2, b = rooms[pr[1]][1] - ROOM_W / 2;
        for (let k = 0; k < pr[2]; k++) {
          const dy = (k - (pr[2] - 1) / 2) * 14;
          el('line', { x1: a, y1: y + dy, x2: b, y2: y + dy, 'class': 'hbond' }, s);
        }
      });
      rooms.forEach(r => {
        drawRoom(s, r[0], r[1], y, tr);
        tText(s, r[1], 146, tr('base_' + r[0] + '_eff_short'), 'mid big');
      });
      return s;
    }
  },
  {
    title: tr('tut4_title'),
    text: tr('tut4_text').split('|'),
    pic() {
      const lbls = tr('tut4_lbl').split('|');
      const s = tSvg(560, 200);
      const P = [320, 100], o1 = [250, 48], o2 = [250, 152], o5 = [400, 100], c5 = [470, 100];
      tBond(s, P, o1); tBond(s, P, o2); tBond(s, P, o5); tBond(s, o5, c5);
      el('line', { x1: c5[0], y1: c5[1], x2: c5[0] + 50, y2: c5[1], 'class': 'bond', 'stroke-dasharray': '3 6' }, s);
      drawP(s, P[0], P[1]);
      drawAtom(s, o1[0], o1[1], 'O');
      drawAtom(s, o2[0], o2[1], 'O⁻');
      drawAtom(s, o5[0], o5[1], 'O');
      drawAtom(s, c5[0], c5[1], '');
      drawItem(s, 'heal', o1[0], o1[1]);
      drawCountdown(s, o2[0], o2[1], 3, 'burst');
      tText(s, 216, 40, lbls[0], 'end');
      tText(s, 216, 60, lbls[1], 'end muted');
      tText(s, 216, 144, lbls[2], 'end');
      tText(s, 216, 164, lbls[3], 'end muted');
      tText(s, P[0], 150, lbls[4], 'mid muted');
      return s;
    }
  },
  {
    title: tr('tut5_title'),
    text: tr('tut5_text').split('|'),
    pic() {
      const rowData = tr('tut5_rows').split('|');
      const types = tr('tut5_types').split('|');
      const d = document.createElement('div');
      d.className = 'tut-items';
      types.forEach((type, idx) => {
        const svg = el('svg', { viewBox: '-16 -16 32 32', 'aria-hidden': 'true', focusable: 'false' });
        drawItem(svg, type, 0, 0);
        const name = document.createElement('b'); name.textContent = rowData[idx * 2];
        const desc = document.createElement('span'); desc.innerHTML = rowData[idx * 2 + 1];
        d.appendChild(svg); d.appendChild(name); d.appendChild(desc);
      });
      return d;
    }
  },
  {
    title: tr('tut6_title'),
    text: tr('tut6_text').split('|'),
    pic() {
      const lbls = tr('tut6_lbl').split('|');
      const s = tSvg(580, 160);
      const f = tFig(s, 0, 150, 80, 1.6, figLabel);
      const bg = el('g', { 'class': 'badges' }, f);
      drawBadge(bg, 'weapon', -22.5, -22.5);
      drawBadge(bg, 'burst', 22.5, -22.5, '6');
      drawBadge(bg, 'speed', 22.5, 22.5, '2');
      drawBadge(bg, 'shield', -22.5, 22.5);
      tText(s, 84, 44, tr('bonus_weapon_chip'), 'end');
      tText(s, 234, 44, lbls[0], '');
      tText(s, 234, 116, lbls[1], '');
      tText(s, 84, 116, tr('bonus_shield_chip'), 'end');
      [1, 2, 3].forEach((pid, i) => { tFig(s, pid, 425 + i * 58, 70, null, null); });
      tText(s, 483, 24, lbls[2], 'mid muted');
      tText(s, 483, 124, lbls[3], 'mid big');
      return s;
    }
  },
  {
    title: tr('tut7_title'),
    text: tr('tut7_text').split('|'),
    pic() {
      const lbls = tr('tut7_lbl').split('|');
      const wrap = document.createElement('div');
      // timeline: warning (countdown) -> landed (vanish countdown) -> held (badge, own rounds left)
      const s = tSvg(580, 132);
      drawAtom(s, 72, 52, 'O');
      drawEpicWarn(s, 'burst', 'gold', 72, 52, 4);
      tArrow(s, 112, 158, 52);
      drawAtom(s, 202, 52, 'O');
      drawEpicItem(s, 'shield', 'silver', 202, 52, 7);
      tArrow(s, 245, 291, 52);
      const f = tFig(s, 0, 355, 44, 1.1, figLabel);
      drawEpicBadge(el('g', { 'class': 'badges' }, f), 'shield', 'silver', 0, 31, 5);
      const f2 = tFig(s, 1, 500, 44, 1.1, null);
      drawEpicBadge(el('g', { 'class': 'badges' }, f2), 'jump', 'gold', 0, 31, null);
      tText(s, 72, 118, lbls[0], 'mid muted');
      tText(s, 202, 118, lbls[1], 'mid muted');
      tText(s, 355, 118, lbls[2], 'mid muted');
      tText(s, 500, 118, lbls[3], 'mid muted');
      wrap.appendChild(s);
      // the 9 categories: silver / gold effect (the sword is gold only)
      const rows = tr('tut7_rows').split('|');
      const d = document.createElement('div');
      d.className = 'tut-items tut-epics';
      EPIC_CATS.forEach((cat, idx) => {
        const svg = el('svg', { viewBox: '-17 -17 34 34', 'aria-hidden': 'true', focusable: 'false' });
        drawEpic(svg, cat, cat === 'sword' || idx % 2 ? 'gold' : 'silver', 0, 0, 1);
        const name = document.createElement('b'); name.textContent = tr('epic_cat_' + cat);
        const desc = document.createElement('span'); desc.innerHTML = rows[idx];
        d.appendChild(svg); d.appendChild(name); d.appendChild(desc);
      });
      wrap.appendChild(d);
      return wrap;
    }
  },
  {
    title: tr('tut8_title'),
    text: tr('tut8_text').split('|'),
    pic() {
      const lbls = tr('tut8_lbl').split('|');
      const s = tSvg(620, 170);
      // jump: straight line over the bonds to a dashed-ring target
      const a = [70, 110], b = [230, 60];
      tBond(s, a, [130, 140]); tBond(s, [130, 140], [190, 120]); tBond(s, [190, 120], b);
      drawAtom(s, 130, 140, ''); drawAtom(s, 190, 120, 'O'); drawAtom(s, b[0], b[1], 'O');
      el('circle', { cx: b[0], cy: b[1], r: 17, 'class': 'tut-jump' }, s);
      el('path', { d: 'M' + a[0] + ' ' + a[1] + 'Q' + 150 + ' ' + 10 + ' ' + b[0] + ' ' + b[1], 'class': 'tut-hop' }, s);
      tFig(s, 0, a[0], a[1], null, figLabel);
      tText(s, 150, 160, lbls[0], 'mid muted');
      // mines: normal (owner colour ring) and own hidden one; spaced to avoid label overlap
      [[370, figColor(2), false], [465, figColor(0), true]].forEach(m => {
        const g = el('g', { 'class': 'mine' + (m[2] ? ' mine-hidden' : '') }, s);
        el('circle', { cx: m[0], cy: 70, r: 13, 'class': 'mine-ring', stroke: m[1] }, g);
        drawMine(g, m[0], 70, 1);
      });
      drawItem(s, 'mine', 565, 70);
      tText(s, 370, 108, lbls[1], 'mid muted');
      tText(s, 465, 108, lbls[2], 'mid muted');
      tText(s, 565, 108, lbls[3], 'mid muted');
      tText(s, 460, 150, lbls[4], 'mid big');
      return s;
    }
  },
  {
    title: tr('tut9_title'),
    text: tr('tut9_text').split('|'),
    pic() {
      const lbls = tr('tut9_lbl').split('|');
      const s = tSvg(600, 175);
      // co-op: a zombie rolls 4, walks 2 bonds to the player, the 2 steps left are hits; it stays on the player
      const xs = [60, 160, 260], y = 82;
      tBond(s, [xs[0], y], [xs[1], y]); tBond(s, [xs[1], y], [xs[2], y]);
      drawAtom(s, xs[0], y, ''); drawAtom(s, xs[1], y, '');
      el('polyline', { points: xs.map(x => x + ',' + y).join(' '), 'class': 'hover-path' }, s);
      [1, 2].forEach(j => {
        const mx = (xs[j - 1] + xs[j]) / 2;
        el('circle', { cx: mx, cy: y - 22, r: 11, 'class': 'tut-num' }, s);
        tText(s, mx, y - 21.5, String(j), 'mid');
      });
      tFig(s, 0, xs[2], y, null, figLabel);
      const z = el('g', { 'class': 'zombie', transform: 'translate(' + xs[0] + ' ' + y + ')' }, s);
      drawZombieToken(z, 6, 6);
      const zh = el('g', { 'class': 'zombie', transform: 'translate(' + (xs[2] + 36) + ' ' + (y - 22) + ') scale(0.62)' }, s);
      drawZombieToken(zh);
      tText(s, xs[0], y + 46, lbls[0], 'mid muted');
      tText(s, (xs[0] + xs[1]) / 2, y - 44, lbls[1], 'mid muted');
      tText(s, (xs[1] + xs[2]) / 2, y + 30, lbls[2], 'mid muted');
      tText(s, xs[2] + 105, y, lbls[3], 'mid big hit');
      const d = el('g', { transform: 'translate(500 ' + y + ')' }, s);
      el('circle', { r: 16, 'class': 'drop-halo' }, d);
      drawItem(d, 'heal', 0, 0);
      tText(s, 500, y + 40, lbls[4], 'mid muted');
      tText(s, 300, 160, lbls[5], 'mid');
      return s;
    }
  },
  {
    title: tr('tut10_title'),
    text: tr('tut10_text').split('|'),
    pic() {
      const lbls = tr('tut10_lbl').split('|');
      const s = tSvg(600, 170);
      // teams 2v2: one strand per team (front + back start), team rings; no shot between teammates
      const rows = [{ y: 50, team: 0, pids: [0, 2] }, { y: 125, team: 1, pids: [1, 3] }];
      const xs = [180, 355, 530];
      rows.forEach(r => {
        tBond(s, [xs[0] - 40, r.y], [xs[2] + 40, r.y]);
        [xs[0], xs[2]].forEach((x, k) => {
          const f = el('g', { 'class': 'fig', transform: 'translate(' + x + ' ' + r.y + ') scale(0.8)' }, s);
          el('circle', { r: 27.5, 'class': 'team-ring t' + r.team }, f);
          drawFigToken(f, r.pids[k], r.pids[k] === 0 && figLabel ? figLabel[0] : String(r.pids[k] + 1));   // board labels
        });
        tText(s, 60, r.y, lbls[r.team], 'mid big');
      });
      // teammates 0 and 2: an aim line, crossed out
      el('line', { x1: xs[0] + 26, y1: 50, x2: xs[2] - 26, y2: 50, 'class': 'aim' }, s);
      el('path', { d: 'M' + (xs[1] - 12) + ' 38L' + (xs[1] + 12) + ' 62M' + (xs[1] + 12) + ' 38L' + (xs[1] - 12) + ' 62', 'class': 'tut-x' }, s);
      tText(s, xs[1], 85, lbls[2], 'mid hit');
      return s;
    }
  },
  {
    title: tr('tut_infection_title'),
    text: tr('tut_infection_body', { n: globalThis.INFECT_ROUNDS }).split('|'),
    pic() {
      const lbls = tr('tut_infection_lbl').split('|');
      const s = tSvg(600, 150);
      // infection: an infected (zombie skin in its seat ring) walks onto a human's node and bites it
      const y = 70, xs = [150, 300, 450];
      tBond(s, [xs[0], y], [xs[2], y]);
      drawAtom(s, xs[0], y, ''); drawAtom(s, xs[1], y, ''); drawAtom(s, xs[2], y, '');
      el('polyline', { points: xs.map(x => x + ',' + y).join(' '), 'class': 'hover-path' }, s);
      const inf = el('g', { 'class': 'fig infected', transform: 'translate(' + xs[0] + ' ' + y + ') scale(0.8)' }, s);
      el('circle', { r: 31, 'class': 'ring', stroke: figColor(1), style: 'opacity:1' }, inf);
      const skin = el('g', { 'class': 'inf-skin zombie' }, inf);
      drawZombieToken(el('g', { transform: 'scale(1.6)' }, skin), 4, 4);
      tFig(s, 0, xs[2] + 20, y, 0.7, figLabel);
      const ghost = el('g', { 'class': 'inf-skin zombie', transform: 'translate(' + (xs[2] - 20) + ' ' + y + ') scale(1.12)', opacity: 0.85 }, s);
      drawZombieToken(ghost);
      tText(s, xs[0], y + 45, lbls[0], 'mid muted');
      tText(s, xs[2] + 20, y + 45, lbls[1], 'mid muted');
      tText(s, xs[2], y - 40, lbls[2], 'mid big hit');
      return s;
    }
  },
  {
    title: tr('tut_boss_title'),
    text: tr('tut_boss_body').split('|'),
    pic() {
      const lbls = tr('tut_boss_lbl').split('|');
      const s = tSvg(600, 150);
      // Polymerase: the boss on its dashed route, a mine ahead that stops it, the 3' end ringed as the goal
      const y = 70, xs = [70, 190, 310, 430, 540];
      el('polyline', { points: xs.map(x => x + ',' + y).join(' '), 'class': 'boss-route' }, s);
      el('polyline', { points: xs.slice(1).map(x => x + ',' + y).join(' '), 'class': 'boss-route ahead' }, s);
      xs.forEach(x => drawAtom(s, x, y, ''));
      el('circle', { cx: xs[4], cy: y, r: 30, 'class': 'boss-goal' }, s);
      drawMine(s, xs[2], y, 0.9);
      const b = el('g', { 'class': 'zombie boss', transform: 'translate(' + xs[1] + ' ' + y + ')' }, s);
      drawBossToken(b);
      tText(s, xs[1], y + 46, lbls[0], 'mid muted');
      tText(s, (xs[2] + xs[3]) / 2, y - 30, lbls[1], 'mid muted');
      tText(s, xs[4], y + 48, lbls[2], 'mid big hit');
      tText(s, xs[2], y + 46, lbls[3], 'mid muted');
      return s;
    }
  }
];}  // end buildTUT

let current = null;   // the open dialog's close(), if any

// Opens the dialog at slide 0. The app root is made inert while open; focus returns to returnFocusEl.
// onClose runs after any close (button, Esc, backdrop, or the returned close()).
// t is the i18n translation function; figLabel[0] is the label for the player's own figure.
export function openTutorial(returnFocusEl, onClose, t, startAt = 0) {
  if (current) return current;
  const tr = t || (k => k);
  const figLabel = [tr('you'), '1', '2', '3'];
  const TUT = buildTUT(tr, figLabel);
  let i = (startAt >= 0 && startAt < TUT.length) ? startAt : 0;
  const root = document.getElementById('root');

  const tut = document.createElement('div');
  tut.className = 'tut show';
  tut.setAttribute('role', 'dialog');
  tut.setAttribute('aria-modal', 'true');
  tut.setAttribute('aria-labelledby', 'tut-title');
  tut.innerHTML =
    '<div class="tut-card">' +
    '<button type="button" class="tut-close" aria-label="' + tr('tut_close_label') + '" title="' + tr('tut_close_title') + '">×</button>' +
    '<div class="tut-step"></div><h2 id="tut-title"></h2><div class="tut-pic"></div><div class="tut-text"></div>' +
    '<div class="tut-nav"><button type="button" class="tut-btn secondary tut-prev">' + tr('tut_prev') + '</button>' +
    '<div class="tut-dots" role="group" aria-label="' + tr('tut_dots_aria') + '"></div>' +
    '<button type="button" class="tut-btn tut-next">' + tr('tut_next') + '</button></div></div>';
  const q = sel => tut.querySelector(sel);
  const prev = q('.tut-prev'), next = q('.tut-next'), dots = q('.tut-dots');

  TUT.forEach((sl, k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', tr('tut_dot_aria', { n: k + 1, title: sl.title }));
    b.title = sl.title;
    b.addEventListener('click', () => go(k));
    dots.appendChild(b);
  });

  function renderSlide() {
    const sl = TUT[i];
    q('.tut-step').textContent = (i + 1) + ' / ' + TUT.length;
    q('#tut-title').textContent = sl.title;
    const pic = q('.tut-pic');
    pic.textContent = '';
    pic.appendChild(sl.pic());
    q('.tut-text').innerHTML = '<ul><li>' + sl.text.join('</li><li>') + '</li></ul>';
    const last = i === TUT.length - 1;
    if (i === 0 && document.activeElement === prev) next.focus();
    prev.disabled = i === 0;
    next.textContent = last ? tr('tut_finish') : tr('tut_next');
    Array.prototype.forEach.call(dots.children, (b, k) => {
      if (k === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
  }
  function go(k) {
    if (k < 0 || k >= TUT.length) return;
    i = k;
    renderSlide();
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1); }
    else if (e.key === 'Tab') {
      // light focus trap: cycle through the dialog's enabled buttons
      const f = Array.prototype.filter.call(tut.querySelectorAll('button'), b => !b.disabled);
      const k = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(k + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  }
  function close() {
    if (current !== close) return;
    current = null;
    document.removeEventListener('keydown', onKey);
    tut.remove();
    if (root) root.removeAttribute('inert');
    if (returnFocusEl && returnFocusEl.isConnected) returnFocusEl.focus();
    if (onClose) onClose();
  }

  prev.addEventListener('click', () => go(i - 1));
  next.addEventListener('click', () => { if (i === TUT.length - 1) close(); else go(i + 1); });
  q('.tut-close').addEventListener('click', close);
  tut.addEventListener('click', e => { if (e.target === tut) close(); });
  document.addEventListener('keydown', onKey);

  close.getSlide = () => i;
  current = close;
  document.body.appendChild(tut);
  if (root) root.setAttribute('inert', '');
  renderSlide();
  next.focus();
  return close;
}
