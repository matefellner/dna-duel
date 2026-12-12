import { useState, useEffect } from 'react';
import { useLang, LangSwitch } from './i18n.js';

const THEME_KEY = 'dnaGame.theme';

function applyTheme(choice) {
  const dark =
    choice === 'dark' ||
    (choice === 'auto' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
}

export { LangSwitch };

export default function Theme() {
  const [, , t] = useLang();
  const [choice, setChoice] = useState(() => {
    try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch { return 'auto'; }
  });

  useEffect(() => {
    if (choice !== 'auto') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('auto');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [choice]);

  function pick(c) {
    setChoice(c);
    try { localStorage.setItem(THEME_KEY, c); } catch {}
    applyTheme(c);
  }

  const label = c => (c === 'auto' ? t('theme_auto') : c === 'light' ? t('theme_light') : t('theme_dark'));
  const next = CYCLE[(CYCLE.indexOf(choice) + 1) % CYCLE.length];
  // Narrow screens (CSS, <= 700 px) swap the three-button group for one button that cycles
  // Auto -> Light -> Dark; both stay in the DOM so the choice is the same either way.
  return (
    <>
      <div className="theme theme-full" role="group" aria-label={t('theme_aria')}>
        {CYCLE.map(c => (
          <button
            key={c}
            aria-pressed={choice === c}
            onClick={() => pick(c)}
          >
            {label(c)}
          </button>
        ))}
      </div>
      <button type="button" className="theme-cycle" onClick={() => pick(next)}
        aria-label={t('theme_aria') + ': ' + label(choice)} title={t('theme_aria') + ': ' + label(choice) + ' \u2192 ' + label(next)}>
        <span aria-hidden="true">{ICON[choice]}</span><span className="tc-label">{label(choice)}</span>
      </button>
    </>
  );
}

const CYCLE = ['auto', 'light', 'dark'];
const ICON = { auto: '\u25D0', light: '\u2600', dark: '\u263E' };

// Page title: the full bilingual name on wide screens, the current language's name on narrow ones.
export function Title({ sub }) {
  const [lang] = useLang();
  return (
    <h1>
      <span className="h1-full">DNS-párbaj / DNA Duel</span>
      <span className="h1-short">{lang === 'hu' ? 'DNS-párbaj' : 'DNA Duel'}</span>
      {sub ? <small>{sub}</small> : null}
    </h1>
  );
}

// Game mode (multiplayer rooms): a small badge, and the host's mode switch.
const MODE_LIST = ['versus', 'teams', 'coop', 'infection', 'relay', 'boss'];
const modeKey = m => (MODE_LIST.includes(m) ? m : 'versus');
// Mode description; infection's names the survival rounds (rules.js INFECT_ROUNDS, never hard-coded).
export function modeDesc(t, mode) { return t('mode_' + modeKey(mode) + '_desc', { n: globalThis.INFECT_ROUNDS }); }
export function ModeBadge({ mode }) {
  const [, , t] = useLang();
  const m = modeKey(mode);
  return <span className={'mode-badge ' + m} title={modeDesc(t, m)}>{t('mode_' + m)}</span>;
}
// inMenu: rendered inside a role="menu" (lobby create menu): the buttons are menuitemradio items of a group.
export function ModeSwitch({ mode, onPick, disabled, inMenu }) {
  const [, , t] = useLang();
  return (
    <div className="mode-switch" role="group" aria-label={t('mode_aria')}>
      {MODE_LIST.map(m => (
        <button key={m} type="button" disabled={disabled}
          {...(inMenu ? { role: 'menuitemradio', 'aria-checked': mode === m } : { 'aria-pressed': mode === m })}
          title={modeDesc(t, m)}
          onClick={() => { if (mode !== m) onPick(m); }}>{t('mode_' + m)}</button>
      ))}
    </div>
  );
}
