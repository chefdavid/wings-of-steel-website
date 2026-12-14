import { useEffect, useState } from 'react';

/** People who have given in honor of one player or coach. */
export interface Supporters {
  /** Distinct donors. */
  count: number;
  /** Short display names ("Sue M.") of those who may be named. */
  names: string[];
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
    fetch('/.netlify/functions/player-supporters')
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

/** "3 people are backing Colten so far: Sue M., Tom H. and 1 friend." */
export function supportersLine(firstName: string, s?: Supporters): string {
  if (!s?.count) return `Be the first to back ${firstName}.`;
  const lead = `${s.count} ${s.count === 1 ? 'person is' : 'people are'} backing ${firstName} so far`;
  if (!s.names.length) return `${lead}.`;
  const others = s.count - s.names.length;
  const parts = [...s.names];
  if (others > 0) parts.push(`${others} ${others === 1 ? 'friend' : 'friends'}`);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return `${lead}: ${list}.`;
}
