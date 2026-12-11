// i18n.js — HU/EN language store for the multiplayer client.
// Module state + subscribe, same pattern as net.js.
// Storage key: dnaGame.lang. Default from navigator.language (hu* → hu, else en).
// <html lang> follows the chosen language.

import DICT from './i18n.json';

export { DICT };   // exported for testing

const LANG_KEY = 'dnaGame.lang';

function getDefault() {
  try {
    const stored = localStorage.getItem(LANG_KEY);
    if (stored === 'hu' || stored === 'en') return stored;
  } catch {}
  try {
    return navigator.language.startsWith('hu') ? 'hu' : 'en';
  } catch {}
  return 'en';
}

let _lang = getDefault();

function applyLang(lang) {
  try { document.documentElement.lang = lang; } catch {}
}

applyLang(_lang);

const listeners = new Set();

function emit() {
  for (const fn of listeners) fn(_lang);
}

export function getLang() { return _lang; }

export function setLang(lang) {
  if (lang !== 'hu' && lang !== 'en') return;
  _lang = lang;
  try { localStorage.setItem(LANG_KEY, lang); } catch {}
  applyLang(lang);
  emit();
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// t(key, params?) — look up a key in the current language dictionary.
// Params are substituted as {name} → value. Falls back to en, then key itself.
export function t(key, params) {
  if (params && params.n === 1 && DICT[_lang] && DICT[_lang][key + '_one'] !== undefined) key += '_one';   // en: "1 round"
  const str = (DICT[_lang] && DICT[_lang][key] !== undefined)
    ? DICT[_lang][key]
    : (DICT.en[key] !== undefined ? DICT.en[key] : key);
  if (!params) return str;
  return str.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? String(params[k]) : '{' + k + '}'));
}

// useLang() — React hook; re-renders when language changes.
// Returns [lang, setLang, t] where t is bound to the current lang.
import { useSyncExternalStore } from 'react';

// One t per language: its identity changes only when the language changes, so effects
// keyed on `t` do not re-run on unrelated re-renders.
const T_BY_LANG = {};
function tFor(lang) {
  if (!T_BY_LANG[lang]) {
    T_BY_LANG[lang] = (key, params) => {
      const str = (DICT[lang] && DICT[lang][key] !== undefined)
        ? DICT[lang][key]
        : (DICT.en[key] !== undefined ? DICT.en[key] : key);
      if (!params) return str;
      return str.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? String(params[k]) : '{' + k + '}'));
    };
  }
  return T_BY_LANG[lang];
}

export function useLang() {
  const lang = useSyncExternalStore(subscribe, getLang);
  return [lang, setLang, tFor(lang)];
}

// LangSwitch — small HU | EN toggle, same style as the theme buttons.
import { createElement as h } from 'react';

export function LangSwitch() {
  const [lang, setL] = useLang();
  return h('div', { className: 'lang', role: 'group', 'aria-label': t('lang_aria') },
    h('button', { 'aria-pressed': lang === 'hu', onClick: () => setL('hu') }, 'HU'),
    h('button', { 'aria-pressed': lang === 'en', onClick: () => setL('en') }, 'EN')
  );
}
