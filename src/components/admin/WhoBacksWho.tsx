import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { getTeamPlayers, getTeamCoaches } from '../../utils/teamQueries';
import { HMB_EVENT_TAG } from '../../data/haveMyBack';
import { DECAL_EVENT_TAG } from '../../data/carDecals';

// Every paid gift in one place, grouped by who it backs: donations in a
// player's or coach's name, car decals with their number, and Have My Back
// shirts. Read-only. Changes are made on the Donations and Have My Back screens.

interface Person {
  key: string;
  label: string;
  first: string;
  full: string;
  coach: boolean;
}

interface Donation {
  id: string;
  donor_name: string | null;
  donor_email: string | null;
  company_name: string | null;
  amount: number;
  event_tag: string | null;
  player_name: string | null;
  shirt_name: string | null;
  is_anonymous: boolean | null;
  created_at: string;
}

interface Gift {
  id: string;
  donor: string;
  donorKey: string;
  company: string;
  what: string;
  amount: number;
  date: string;
  anonymous: boolean;
}

interface Group {
  key: string;
  label: string;
  gifts: Gift[];
}

const TEAM = 'team';

const norm = (value: unknown) =>
  String(value || '')
    .toLowerCase()
    .replace(/#\s*\d+/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const distance = (a: string, b: string) => {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length];
};

// Same rules as netlify/functions/player-supporters.js, so this screen agrees
// with the heart counts on the cards.
const matchPerson = (raw: string, people: Person[]): Person | null => {
  let name = norm(raw);
  const coachOnly = name.startsWith('coach ');
  if (coachOnly) name = name.slice(6);
  const pools = coachOnly ? [people.filter((p) => p.coach)] : [people.filter((p) => !p.coach), people.filter((p) => p.coach)];
  for (const pool of pools) {
    let hits = pool.filter((p) => p.full === name);
    if (hits.length !== 1) {
      hits = name.includes(' ') ? pool.filter((p) => distance(p.full, name) <= 2) : pool.filter((p) => p.first === name);
    }
    if (hits.length === 1) return hits[0];
  }
  return null;
};

const money = (n: number) => `$${n.toFixed(2).replace(/\.00$/, '')}`;

const whatFor = (d: Donation) => {
  const tag = d.event_tag;
  if (!tag || tag === 'general-donation') return 'Donation';
  if (tag === DECAL_EVENT_TAG) return 'Car decal';
  if (tag === HMB_EVENT_TAG) return `Shirt name: ${d.shirt_name || '(none)'}`;
  if (tag === 'golf-outing') return 'Golf outing';
  if (tag.startsWith('topgolf')) return 'Topgolf';
  return tag.replace(/-/g, ' ');
};

const total = (gifts: Gift[]) => gifts.reduce((sum, g) => sum + g.amount, 0);
const peopleIn = (gifts: Gift[]) => new Set(gifts.map((g) => g.donorKey)).size;

const csvCell = (value: unknown) => {
  const text = String(value ?? '');
  // A typed name starting with = + - @ would run as a formula in a spreadsheet.
  return `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};

const WhoBacksWho = () => {
  const [groups, setGroups] = useState<Group[]>([]);
  const [state, setState] = useState<'loading' | 'error' | 'ok'>('loading');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let live = true;
    const load = async () => {
      const [players, coaches, donationsRes, backingsRes] = await Promise.all([
        getTeamPlayers('youth'),
        getTeamCoaches('youth'),
        supabase
          .from('donations')
          .select('id, donor_name, donor_email, company_name, amount, event_tag, player_name, shirt_name, is_anonymous, created_at')
          .eq('payment_status', 'succeeded')
          .order('created_at', { ascending: false }),
        supabase.from('have_my_back_backings').select('id, donation_id, player_id, coach_id'),
      ]);
      if (donationsRes.error || backingsRes.error) throw donationsRes.error || backingsRes.error;

      const toPerson = (row: { id?: string; first_name?: string; last_name?: string; name?: string }, coach: boolean): Person => {
        const first = row.first_name || row.name?.split(' ')[0] || '';
        const last = row.last_name || row.name?.split(' ').slice(1).join(' ') || '';
        const label = `${first} ${last}`.trim();
        return { key: `${coach ? 'c' : 'p'}:${row.id}`, label: coach ? `Coach ${label}` : label, first: norm(first), full: norm(label), coach };
      };
      const people = [
        ...players.map((p) => toPerson(p, false)),
        ...coaches.filter((c) => !!c.id).map((c) => toPerson(c, true)),
      ];

      const byKey = new Map<string, Group>();
      const add = (key: string, label: string, gift: Gift) => {
        if (!byKey.has(key)) byKey.set(key, { key, label, gifts: [] });
        byKey.get(key)!.gifts.push(gift);
      };

      for (const d of (donationsRes.data as Donation[]) || []) {
        const gift: Gift = {
          id: d.id,
          donor: d.donor_name || 'No name',
          donorKey: norm(d.donor_email) || norm(d.donor_name) || d.id,
          company: d.company_name || '',
          what: whatFor(d),
          amount: Number(d.amount),
          date: new Date(d.created_at).toLocaleDateString(),
          anonymous: !!d.is_anonymous,
        };
        // A shirt order lists who it backs in its own table, one row per shirt.
        const shirts = d.event_tag === HMB_EVENT_TAG ? (backingsRes.data || []).filter((b) => b.donation_id === d.id) : [];
        if (shirts.length) {
          for (const b of shirts) {
            const person = people.find((p) => p.key === (b.player_id ? `p:${b.player_id}` : `c:${b.coach_id}`));
            add(person?.key ?? TEAM, person?.label ?? 'Whole team', { ...gift, id: b.id, amount: gift.amount / shirts.length });
          }
          continue;
        }
        const typed = (d.player_name || '').trim();
        if (!typed) {
          add(TEAM, 'Whole team', gift);
          continue;
        }
        const person = matchPerson(typed, people);
        if (person) add(person.key, person.label, gift);
        else add(`typed:${norm(typed) || typed}`, `"${typed}" (not matched to the roster)`, gift);
      }

      // Everyone on the roster gets a line, so who has nobody yet is visible too.
      for (const p of people) if (!byKey.has(p.key)) byKey.set(p.key, { key: p.key, label: p.label, gifts: [] });

      return [...byKey.values()].sort(
        (a, b) =>
          Number(a.key === TEAM) - Number(b.key === TEAM) ||
          peopleIn(b.gifts) - peopleIn(a.gifts) ||
          a.label.localeCompare(b.label)
      );
    };
    load()
      .then((result) => {
        if (!live) return;
        setGroups(result);
        setState('ok');
      })
      .catch((error) => {
        console.error('Who is backing who did not load:', error);
        if (live) setState('error');
      });
    return () => {
      live = false;
    };
  }, []);

  const term = search.trim().toLowerCase();
  const shown = useMemo(() => {
    if (!term) return groups;
    return groups
      .map((g) =>
        g.label.toLowerCase().includes(term)
          ? g
          : { ...g, gifts: g.gifts.filter((x) => `${x.donor} ${x.company} ${x.what}`.toLowerCase().includes(term)) }
      )
      .filter((g) => g.label.toLowerCase().includes(term) || g.gifts.length > 0);
  }, [groups, term]);

  const download = () => {
    const rows = [['Backing', 'From', 'Company', 'What', 'Amount', 'Date', 'Anonymous']];
    for (const g of shown) {
      for (const x of g.gifts) rows.push([g.label, x.donor, x.company, x.what, x.amount.toFixed(2), x.date, x.anonymous ? 'Yes' : '']);
    }
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.map(csvCell).join(',')).join('\n')], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `who-backs-who-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (state === 'loading') return <p className="text-gray-600">Loading...</p>;
  if (state === 'error') return <p className="text-red-700">Could not load. Reload the page to try again.</p>;

  const all = groups.flatMap((g) => g.gifts);
  const team = groups.find((g) => g.key === TEAM)?.gifts ?? [];

  return (
    <div className="space-y-4 text-gray-900">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          ['All paid gifts', total(all)],
          ['Backing a player or coach', total(all) - total(team)],
          ['Whole team', total(team)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg bg-white p-4 shadow">
            <p className="text-sm text-gray-600">{label}</p>
            <p className="text-2xl font-bold">{money(Number(value))}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search a player or a supporter"
          aria-label="Search a player or a supporter"
          className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
        />
        <button type="button" onClick={download} className="rounded-lg bg-steel-blue px-4 py-2 text-sm font-semibold text-white">
          Download spreadsheet
        </button>
      </div>

      <ul className="space-y-2">
        {shown.map((g) => {
          const isOpen = !!term || !!open[g.key];
          const count = peopleIn(g.gifts);
          return (
            <li key={g.key} className="rounded-lg bg-white shadow">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen({ ...open, [g.key]: !open[g.key] })}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
              >
                <span className="font-semibold">
                  <span aria-hidden="true" className="mr-2 text-gray-500">{isOpen ? '▾' : '▸'}</span>
                  {g.label}
                </span>
                <span className="whitespace-nowrap text-sm text-gray-700">
                  {count === 0 ? 'Nobody yet' : `${count} ${count === 1 ? 'person' : 'people'} · ${money(total(g.gifts))}`}
                </span>
              </button>
              {isOpen && g.gifts.length > 0 && (
                <ul className="divide-y divide-gray-100 border-t border-gray-200">
                  {g.gifts.map((x) => (
                    <li key={x.id} className="flex items-start justify-between gap-3 px-4 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="font-medium">{x.donor}</span>
                        {x.company && <span className="text-gray-600"> · {x.company}</span>}
                        {x.anonymous && <span className="ml-2 rounded bg-gray-200 px-1.5 text-xs">anonymous</span>}
                        <span className="block text-xs text-gray-600">{x.what} · {x.date}</span>
                      </span>
                      <span className="font-semibold">{money(x.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {shown.length === 0 && <p className="text-gray-600">Nothing matches that search.</p>}
    </div>
  );
};

export default WhoBacksWho;
