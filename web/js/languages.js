export const LANGUAGES = ['en', 'pt-BR', 'es'];

/** The supported language for a tag such as "pt", "pt-PT" or "ES", or null. */
export function matchLanguage(tag) {
  if (!tag) return null;
  const base = tag.toLowerCase().split('-')[0];
  return LANGUAGES.find((language) => language.toLowerCase().split('-')[0] === base) ?? null;
}

/** ?lang=, then the saved choice, then the browser's list, then English. */
export function pickLanguage({ fromLink, saved, preferred = [] }) {
  for (const tag of [fromLink, saved, ...preferred]) {
    const match = matchLanguage(tag);
    if (match) return match;
  }
  return 'en';
}
