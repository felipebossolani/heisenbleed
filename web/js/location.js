import { ACTOR_COUNTS, BUGS, VERSIONS, bugBySlug } from './catalog.js';
import { matchLanguage } from './languages.js';

/** Reads a deep link. Anything missing or wrong falls back to the opening scene. */
export function readLocation(search) {
  const params = new URLSearchParams(search);
  const actors = Number(params.get('actors'));
  return {
    bug: bugBySlug(params.get('bug')) ?? BUGS[0],
    version: VERSIONS.includes(params.get('version')) ? params.get('version') : 'broken',
    actors: ACTOR_COUNTS.includes(actors) ? actors : 2,
    language: matchLanguage(params.get('lang')),
  };
}

export function writeLocation({ bug, version, actors, language }) {
  const params = new URLSearchParams({ bug: bug.slug, version, actors: String(actors) });
  if (language) params.set('lang', language);
  return `?${params}`;
}
