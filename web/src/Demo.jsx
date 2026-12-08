// Demo.jsx — landing demo: 4 bots (one per profile) playing a live game.
// Renders a small board SVG using the shared board.js; driven by demoDriver.js.
// All cleanup (timers, rAF, visibilitychange) is handled by demoDriver on unmount.
import { useEffect, useRef, useState } from 'react';
import { createBoard } from './board.js';
import { startDemo } from './demoDriver.js';
import { useLang } from './i18n.js';

const FIG_COLORS = ['var(--f0)', 'var(--f1)', 'var(--f2)', 'var(--f3)'];

export default function Demo() {
  const [, , t] = useLang();
  const svgRef = useRef(null);
  const [players, setPlayers] = useState(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const board = createBoard(svg, {
      seq: 'ACTG',
      t,
      canAct: () => false,
      onNode: () => {},
      onFig: () => {}
    });

    const cleanup = startDemo(board, {
      onPlayers: ps => setPlayers(ps.map(p => ({ id: p.id, profile: p.profile })))
    });

    return () => {
      cleanup();
      board.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // board is mounted once; caption re-renders via lang state without remounting

  return (
    <div className="demo-wrap">
      <svg
        ref={svgRef}
        className="demo-svg"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      />
      <div className="demo-meta">
        <p className="demo-caption">{t('demo_caption')}</p>
        {players && (
          <ul className="demo-legend" aria-hidden="true">
            {players.map((p, i) => (
              <li key={p.id} style={{ color: FIG_COLORS[i] }}>
                {t('profile_' + p.profile)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
