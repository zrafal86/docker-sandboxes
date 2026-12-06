/**
 * Minimal i18n: one active language for the whole app.
 * UI strings are written inline as L('polski', 'English'), so each translation sits next to its context.
 * Content (lessons, quiz, missions…) has parallel files in src/content/en/, see src/content/index.ts.
 */
export type Lang = 'pl' | 'en';
export const LANGS: Lang[] = ['pl', 'en'];

const KEY = 'sbx-academy-lang';
let current: Lang = 'pl';

export const getLang = (): Lang => current;

export function setLang(l: Lang): void {
  current = l;
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* no localStorage: the choice lasts until reload */
  }
  if (typeof document !== 'undefined') document.documentElement.lang = l;
}

/** Saved choice first, then the browser language: Polish for pl*, English for everything else. */
export function detectLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'pl' || saved === 'en') return saved;
  } catch {
    /* ignore */
  }
  const nav = typeof navigator !== 'undefined' ? (navigator.languages?.[0] ?? navigator.language ?? '') : '';
  return nav.toLowerCase().startsWith('pl') ? 'pl' : 'en';
}

/** Pick the string for the active language. */
export const L = (pl: string, en: string): string => (current === 'en' ? en : pl);
