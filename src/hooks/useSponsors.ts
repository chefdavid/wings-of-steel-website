import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { tierRank } from '../data/sponsorshipLevels';

export interface Sponsor {
  id: string;
  name: string;
  logo_url: string | null;
  website_url: string | null;
  tier: string | null;
  blurb: string | null;
  sort_order: number;
  is_visible: boolean;
}

/** Highest level first, then the admin's order, then name. */
export function sortSponsors<T extends Pick<Sponsor, 'tier' | 'sort_order' | 'name'>>(list: T[]): T[] {
  return [...list].sort(
    (a, b) =>
      tierRank(a.tier) - tierRank(b.tier) ||
      (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
      a.name.localeCompare(b.name)
  );
}

/** Only ever hand a real web link to an href or img src. */
export function safeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  return /^https?:\/\//i.test(url) ? url : null;
}

// One request per page load, shared by the footer strip and the /sponsors
// page. Any failure (including the table not existing yet) resolves to an
// empty list, so callers render nothing rather than an error.
let cache: Promise<Sponsor[]> | null = null;

function loadVisibleSponsors(): Promise<Sponsor[]> {
  if (!cache) {
    cache = (async () => {
      try {
        const { data, error } = await supabase
          .from('sponsors')
          .select('id, name, logo_url, website_url, tier, blurb, sort_order, is_visible')
          .eq('is_visible', true);
        if (error || !data) return [];
        return sortSponsors(data as Sponsor[]);
      } catch {
        return [];
      }
    })();
  }
  return cache;
}

export function useVisibleSponsors() {
  const [sponsors, setSponsors] = useState<Sponsor[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    loadVisibleSponsors().then((list) => {
      if (!alive) return;
      setSponsors(list);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  return { sponsors, loaded };
}
