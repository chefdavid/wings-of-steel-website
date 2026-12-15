/**
 * Links to a player's own page: /player/<number>-<first>-<last>, for example
 * /player/8-aj-gonzales. A player with no number yet (0 on the roster means
 * "to be decided") gets /player/<first>-<last>.
 *
 * Shared by the React page (src/pages/PlayerPage.tsx), the roster popup and
 * the link-preview edge function (netlify/edge-functions/player-meta.ts), so
 * this file must stay free of imports.
 *
 * Resolving is forgiving on purpose, because links get retyped: a player's id
 * works, then the exact slug, then an exact full name (so a link survives a
 * number change), then the leading number when exactly one player wears it
 * (so a misspelt name still lands), then a first name only one player has.
 */

export interface SluggablePlayer {
  id: string;
  first_name?: string | null;
  last_name?: string | null;
  jersey_number?: number | null;
}

const words = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const hasNumber = (n?: number | null) => typeof n === 'number' && Number.isFinite(n) && n > 0;

const namePart = (p: SluggablePlayer) => words(`${p.first_name ?? ''} ${p.last_name ?? ''}`);

export function playerSlug(p: SluggablePlayer): string {
  const name = namePart(p) || 'player';
  return hasNumber(p.jersey_number) ? `${p.jersey_number}-${name}` : name;
}

export const playerPath = (p: SluggablePlayer) => `/player/${playerSlug(p)}`;

const only = <T>(list: T[]): T | null => (list.length === 1 ? list[0] : null);

export function findPlayerBySlug<T extends SluggablePlayer>(players: T[], rawSlug: string): T | null {
  let decoded = rawSlug || '';
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // A broken %-escape: use it as typed.
  }
  const slug = words(decoded);
  if (!slug) return null;

  const byId = players.find((p) => p.id.toLowerCase() === decoded.trim().toLowerCase());
  if (byId) return byId;

  const exact = players.find((p) => playerSlug(p) === slug);
  if (exact) return exact;

  const match = slug.match(/^(\d{1,3})(?:-(.*))?$/);
  const number = match ? Number(match[1]) : null;
  const rest = match ? match[2] ?? '' : slug;

  // The full name, exactly, when only one player has it. This wins over the
  // number so an old link still finds a player whose number changed.
  const byName = rest ? only(players.filter((p) => namePart(p) === rest)) : null;
  if (byName) return byName;

  // Otherwise the number, when exactly one player wears it: the name part may
  // be misspelt or missing.
  if (number !== null && number > 0) {
    const wearing = only(players.filter((p) => p.jersey_number === number));
    if (wearing) return wearing;
  }

  // Last, a first name only one player has ("aj", "aj-gonzalez").
  if (rest) {
    const first = rest.split('-')[0];
    const byFirst = only(players.filter((p) => words(p.first_name ?? '') === first));
    if (byFirst) return byFirst;
  }

  return null;
}

/** The line used when a player's page is shared, and in its link preview. */
export function playerShareText(p: SluggablePlayer): string {
  const first = p.first_name || 'this player';
  const who = hasNumber(p.jersey_number) ? `${first}, #${p.jersey_number} on the Wings of Steel` : `${first} of the Wings of Steel`;
  return `Meet ${who}. Help keep sled hockey free for kids like ${first}.`;
}
