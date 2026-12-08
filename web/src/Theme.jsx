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

  return (
    <div className="theme" role="group" aria-label={t('theme_aria')}>
      {['auto', 'light', 'dark'].map(c => (
        <button
          key={c}
          aria-pressed={choice === c}
          onClick={() => pick(c)}
        >
          {c === 'auto' ? t('theme_auto') : c === 'light' ? t('theme_light') : t('theme_dark')}
        </button>
      ))}
    </div>
  );
}
