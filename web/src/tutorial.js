// ponytail: copied from index.html — single player must stay one HTML + one JS
//
// Rules tutorial (modal), ported from index.html: same slides, text and SVGs, except the
// multiplayer-specific sentences (opponents, win/elimination, turn timer, disconnects).
// The board SVG's <defs> (gradients, shadow) must be in the document, as in index.html.
// Slide text is static markup (no player data), so innerHTML is safe here.
//
// openTutorial(returnFocusEl, onClose) -> close()   — one dialog at a time; Esc / × / backdrop close it.

import { el, drawRoom, drawP, drawAtom, drawFigToken, drawItem, drawCountdown, drawBadge, ROOM_W } from './board.js';

const FIG_LABEL = ['Te', '1', '2', '3'];

function tSvg(w, h) { return el('svg', { viewBox: '0 0 ' + w + ' ' + h, 'class': 'tut-svg', 'aria-hidden': 'true', focusable: 'false' }); }
function tText(g, x, y, txt, cls) { return el('text', { x, y, 'class': 'tut-lbl ' + (cls || '') }, g, txt); }
function tBond(g, a, b, ring) { el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], 'class': 'bond' + (ring ? ' ring' : '') }, g); }
function tFig(g, pid, x, y, k) {
  const f = el('g', { 'class': 'fig', transform: 'translate(' + x + ' ' + y + ')' + (k ? ' scale(' + k + ')' : '') }, g);
  drawFigToken(f, pid, FIG_LABEL[pid]);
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

const TUT = [
  {
    title: 'A cél és a kör',
    text: [
      'Te (a <b>„Te”</b> feliratú figura) a többi játékos ellen; az üres helyeken <b>botok</b> játszanak. Mindenki mindenki ellen, az nyer, aki utolsóként áll.',
      'A köröd elején dobsz egy kockával: <b>a dobás = ennyi akciód</b> van.',
      '<b>Lépés:</b> 1 akció kötésenként. <b>Lövés:</b> 2 akció. Szabadon keverheted, pl. lép 1, lő, lép 2.',
      'A megmaradt akció elvész. A kört bármikor lezárhatod a <b>Kör vége</b> gombbal.',
      'Egy körre <b>60 másodperc</b> jut; ha lejár, a kör véget ér.'   // TURN_MS in server/hub.js
    ],
    pic() {
      const s = tSvg(470, 150);
      tDie(s, 75, 68, 92, 5);
      tText(s, 75, 133, 'dobás: 5', 'mid muted');
      tArrow(s, 140, 188, 68);
      tText(s, 330, 22, '5 akció', 'mid');
      const groups = [[1, 'lép 1'], [2, 'lő 2'], [2, 'lép 2']];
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
    title: 'Lépés',
    text: [
      'Minden kötés <b>1 lépés</b>. Kattints egy kiemelt mezőre: a legrövidebb úton odamész.',
      'Foglalt mezőn <b>átmehetsz</b>, de nem állhatsz meg rajta.',
      'A két szál között csak a bázispárokon át lehet átjutni.'
    ],
    pic() {
      const s = tSvg(580, 165);
      const xs = [50, 130, 210, 290, 370, 450, 530], y = 72;
      const lab = ['P', 'O', '', '', 'O', '', 'O'];
      for (let i = 1; i < xs.length; i++) tBond(s, [xs[i - 1], y], [xs[i], y]);
      [1, 3, 4].forEach(i => { el('circle', { cx: xs[i], cy: y, r: lab[i] ? 17 : 14, 'class': 'tut-reach' }, s); });
      xs.forEach((x, i) => { if (i === 0) drawP(s, x, y); else drawAtom(s, x, y, lab[i]); });
      el('polyline', { points: xs.slice(0, 5).map(x => x + ',' + y).join(' '), 'class': 'hover-path' }, s);
      tFig(s, 0, xs[0], y);
      tFig(s, 1, xs[2], y);
      tText(s, 14, 20, 'dobás: 4 → elérhető mezők kiemelve', '');
      ['', '1', '', '3', '4', '5', '6'].forEach((t, i) => { if (t) tText(s, xs[i], 122, t, 'mid ' + (i > 4 ? 'muted' : 'big')); });
      tText(s, xs[2], 116, 'foglalt:', 'mid muted');
      tText(s, xs[2], 134, 'csak át', 'mid muted');
      tText(s, 490, 150, 'túl messze', 'mid muted');
      return s;
    }
  },
  {
    title: 'Lövés',
    text: [
      '<b>2 akció.</b> Lőtáv: <b>3 kötés</b>, a kötések mentén mérve. Más figurák nem takarnak.',
      'Talál, ha <b>dobás + támadó bónusz &gt; távolság + védő bónusz</b>. Lőtávon belül a <b>6-os mindig talál</b>.',
      'Sebzés 1. Mindenki <b>4 élettel</b> indul, 0 életnél kiesik.'
    ],
    pic() {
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
      tFig(s, 0, pts[0][0], pts[0][1]);
      tFig(s, 2, pts[3][0], pts[3][1]);
      tText(s, 170, 22, 'távolság: 3 kötés', 'mid');
      for (let r = 1; r <= 6; r++) {
        const col = (r - 1) % 3, row = r > 3 ? 1 : 0;
        tDie(s, 400 + col * 56, 52 + row * 58, 44, r, r > 3 ? 'hit' : 'dim');
      }
      tText(s, 456, 162, '3 kötés → 4, 5, 6 talál', 'mid big hit');
      tText(s, 456, 186, '(bónuszok nélkül, 50%)', 'mid muted');
      return s;
    }
  },
  {
    title: 'Bázisok',
    text: [
      'A két szál között 4 bázispár van; minden bázis <b>egyetlen mező</b>, egy szoba.',
      'A bónusz <b>csak addig él, amíg a bázison állsz</b>.',
      'Átkelés a másik szálra: cukor → bázis → párja → cukor (3 lépés).'
    ],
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
      const eff = { A: 'védő +1', T: 'támadó +1', C: 'lőtáv +1', G: 'sebzés +1' };
      rooms.forEach(r => {
        drawRoom(s, r[0], r[1], y);
        tText(s, r[1], 146, eff[r[0]], 'mid big');
      });
      return s;
    }
  },
  {
    title: 'Tárgyak az oxigéneken',
    text: [
      'Mindenki egy <b>foszfáton (P)</b> kezd. Minden foszfát két szélső oxigénjén tárgy vár.',
      'Rálépsz, és felveszed, ingyen. Ha nem veheted fel (pl. teli élettel), ott marad.',
      'A felvett tárgy <b>4 kör múlva</b> újra megjelenik; addig visszaszámláló mutatja, hány kör van hátra.'
    ],
    pic() {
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
      tText(s, 216, 40, 'tárgy: lépj rá!', 'end');
      tText(s, 216, 60, '(+1 élet)', 'end muted');
      tText(s, 216, 144, 'felvették:', 'end');
      tText(s, 216, 164, 'még 3 kör', 'end muted');
      tText(s, P[0], 150, 'foszfát', 'mid muted');
      return s;
    }
  },
  {
    title: 'Tárgytípusok',
    text: [
      'Felvétel rálépéssel, akció nélkül. A bónuszaidat a figurádon és oldalt a panelen is látod.'
    ],
    pic() {
      const rows = [
        ['heal', '+1 élet', '+1 élet, legfeljebb 4-ig.'],
        ['weapon', 'Fegyver', '+1 lőtáv. Egyszerre egy lehet nálad.'],
        ['burst', 'Burst', '+3 töltet (legfeljebb 9). Minden lövés elhasznál egyet; amíg van, <b>dupla sebzés</b>.'],
        ['speed', 'Gyorsítás', '+1 ingyen lépés körönként, 5 saját körön át. Halmozható; csak lépésre.'],
        ['shield', 'Pajzs', 'Elnyeli a következő találatot, aztán eltörik. Amíg nálad van: <b>−1 akció</b> dobásonként (min. 1).']
      ];
      const d = document.createElement('div');
      d.className = 'tut-items';
      rows.forEach(r => {
        const svg = el('svg', { viewBox: '-16 -16 32 32', 'aria-hidden': 'true', focusable: 'false' });
        drawItem(svg, r[0], 0, 0);
        const name = document.createElement('b'); name.textContent = r[1];
        const desc = document.createElement('span'); desc.innerHTML = r[2];
        d.appendChild(svg); d.appendChild(name); d.appendChild(desc);
      });
      return d;
    }
  },
  {
    title: 'Jelvények, botok, győzelem',
    text: [
      'A bónuszok jelvényként látszanak a figurán: fegyver, burst-töltet, gyorsítás (hány aktív), pajzs.',
      'A botok, ha tudnak, a <b>legjobb esélyű célra</b> lőnek; ha nem, lőállásba vagy a legközelebbi ellenfél felé lépnek, útba ejtve bázist vagy tárgyat.',
      'Az utolsó talpon maradó nyer; ha már egy ember sem áll, <b>a botok nyernek</b>. Aki kiesett, nézőként követi a meccset.',
      'Ha valakinek megszakad a kapcsolata, a helyén egy bot játszik, amíg vissza nem tér.'
    ],
    pic() {
      const s = tSvg(580, 160);
      const f = tFig(s, 0, 150, 80, 1.6);
      const bg = el('g', { 'class': 'badges' }, f);
      drawBadge(bg, 'weapon', -22.5, -22.5);
      drawBadge(bg, 'burst', 22.5, -22.5, '6');
      drawBadge(bg, 'speed', 22.5, 22.5, '2');
      drawBadge(bg, 'shield', -22.5, 22.5);
      tText(s, 84, 44, 'fegyver', 'end');
      tText(s, 234, 44, 'burst: 6 töltet', '');
      tText(s, 234, 116, 'gyorsítás: 2 aktív', '');
      tText(s, 84, 116, 'pajzs', 'end');
      [1, 2, 3].forEach((pid, i) => { tFig(s, pid, 425 + i * 58, 70); });
      tText(s, 483, 24, 'ellenfelek', 'mid muted');
      tText(s, 483, 124, 'utolsó álló nyer', 'mid big');
      return s;
    }
  }
];

let current = null;   // the open dialog's close(), if any

// Opens the dialog at slide 0. The app root is made inert while open; focus returns to returnFocusEl.
// onClose runs after any close (button, Esc, backdrop, or the returned close()).
export function openTutorial(returnFocusEl, onClose) {
  if (current) return current;
  let i = 0;
  const root = document.getElementById('root');

  const tut = document.createElement('div');
  tut.className = 'tut show';
  tut.setAttribute('role', 'dialog');
  tut.setAttribute('aria-modal', 'true');
  tut.setAttribute('aria-labelledby', 'tut-title');
  tut.innerHTML =
    '<div class="tut-card">' +
    '<button type="button" class="tut-close" aria-label="Bezárás" title="Bezárás (Esc)">×</button>' +
    '<div class="tut-step"></div><h2 id="tut-title"></h2><div class="tut-pic"></div><div class="tut-text"></div>' +
    '<div class="tut-nav"><button type="button" class="tut-btn secondary tut-prev">← Előző</button>' +
    '<div class="tut-dots" role="group" aria-label="Diák"></div>' +
    '<button type="button" class="tut-btn tut-next">Következő →</button></div></div>';
  const q = sel => tut.querySelector(sel);
  const prev = q('.tut-prev'), next = q('.tut-next'), dots = q('.tut-dots');

  TUT.forEach((sl, k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', (k + 1) + '. dia: ' + sl.title);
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
    next.textContent = last ? 'Kezdjük!' : 'Következő →';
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

  current = close;
  document.body.appendChild(tut);
  if (root) root.setAttribute('inert', '');
  renderSlide();
  next.focus();
  return close;
}
