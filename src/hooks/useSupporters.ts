import { useEffect, useState } from 'react';

/** A donor's own words to a player. */
export interface PlayerNote {
  text: string;
  /** "Sue M.", or null when the donor may not be named. */
  from: string | null;
}

/** People who have given in honor of one player or coach. */
export interface Supporters {
  /** Distinct donors. */
  count: number;
  /** Short display names ("Sue M.") of those who may be named. */
  names: string[];
  /** Notes left with a donation, newest first. Players only; absent when none. */
  notes?: PlayerNote[];
}

interface SupporterMap {
  players: Record<string, Supporters>;
  coaches: Record<string, Supporters>;
}

const EMPTY: SupporterMap = { players: {}, coaches: {} };

/**
 * Supporters for every card, in one request. If it fails (or under plain
 * `npm run dev`, where functions do not run) the cards simply show none.
 */
export function useSupporters(): SupporterMap {
  const [supporters, setSupporters] = useState<SupporterMap>(EMPTY);

  useEffect(() => {
    let live = true;
    // ?v= skips copies saved under the old address: v2 those cached by service
    // workers older than v8, v3 those from before the notes were added.
    fetch('/.netlify/functions/player-supporters?v=3')
      .then((res) => (res.ok ? res.json() : EMPTY))
      .then((data) => {
        if (live && data?.players && data?.coaches) setSupporters(data);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  return supporters;
}

export interface SupporterMatch extends Supporters {
  kind: 'players' | 'coaches';
  id: string;
  firstName: string;
}

/**
 * Supporters for one honoree known only by a typed name (the donate page).
 * Null until it resolves, and for good if the lookup fails or fits nobody, so
 * the caller just shows nothing extra.
 */
export function useSupporterByName(name?: string): SupporterMatch | null {
  const [found, setFound] = useState<SupporterMatch | null>(null);

  useEffect(() => {
    setFound(null);
    if (!name) return;
    let live = true;
    fetch(`/.netlify/functions/player-supporters?name=${encodeURIComponent(name)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const m = data?.match;
        if (live && m && typeof m.count === 'number' && m.firstName) setFound(m);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [name]);

  return found;
}

/**
 * The ask shown with a supporter count. People give more readily when they can
 * see others already have, and when the next step is concrete, so the count is
 * always paired with the donor's own place in line.
 */
export function supporterAsk(firstName: string, s?: Supporters) {
  const count = s?.count ?? 0;
  if (!count) {
    return {
      lead: `Be the first to support ${firstName}.`,
      ask: '',
      thanks: '',
      short: 'Be the first to give',
    };
  }
  const names = s?.names ?? [];
  const others = count - names.length;
  const parts = [...names];
  if (names.length && others > 0) parts.push(`${others} ${others === 1 ? 'friend' : 'friends'}`);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return {
    lead: `${count} ${count === 1 ? 'person is' : 'people are'} supporting ${firstName} so far.`,
    ask: `Will you be number ${count + 1}?`,
    thanks: list ? `Thank you ${list}.` : '',
    short: `Be supporter #${count + 1}`,
  };
}
