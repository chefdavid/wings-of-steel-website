import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';

/**
 * Money in for a chosen period: totals, how it compares with the period
 * before, and where it came from. Reads every row itself (a few hundred), so
 * it is not affected by the table's event, type or search filters.
 */

export type AnalysisRange = '7d' | '30d' | '90d' | 'ytd' | 'all';

export const RANGES: { value: AnalysisRange; label: string }[] = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'ytd', label: 'Year to date' },
  { value: 'all', label: 'All time' },
];

const DAY = 24 * 60 * 60 * 1000;

/** Start of the range, and of the period before it to compare against (null = nothing to compare). */
export function rangeBounds(range: AnalysisRange, now = new Date()) {
  if (range === 'all') return { start: null, prevStart: null, prevEnd: null };
  if (range === 'ytd') {
    const start = new Date(now.getFullYear(), 0, 1);
    // Same stretch of last year.
    const prevStart = new Date(now.getFullYear() - 1, 0, 1);
    const prevEnd = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate(), 23, 59, 59);
    return { start, prevStart, prevEnd };
  }
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  const start = new Date(now.getTime() - days * DAY);
  return { start, prevStart: new Date(start.getTime() - days * DAY), prevEnd: start };
}

interface Row {
  amount: number;
  payment_status: string;
  event_tag: string | null;
  player_name: string | null;
  donor_email: string | null;
  donation_type: string | null;
  created_at: string;
}

const source = (r: Row): string => {
  const tag = r.event_tag;
  if (!tag || tag === 'general-donation') return r.player_name ? 'Player & coach donations' : 'General donations';
  if (tag.startsWith('topgolf')) return 'Topgolf';
  if (tag === 'golf-outing') return 'Golf outing';
  if (tag === 'hockey-for-a-cause') return 'Hockey for a Cause';
  if (tag.startsWith('car-decals')) return 'Car decals';
  if (tag.startsWith('have-my-back')) return 'Have My Back for Nationals';
  return tag.replace(/-/g, ' ');
};

const money = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

const summarize = (rows: Row[]) => {
  const paid = rows.filter((r) => r.payment_status === 'succeeded');
  const raised = paid.reduce((sum, r) => sum + Number(r.amount), 0);
  const unfinished = rows.filter((r) => r.payment_status === 'canceled' || r.payment_status === 'pending');
  return {
    raised,
    gifts: paid.length,
    donors: new Set(paid.map((r) => (r.donor_email || '').toLowerCase())).size,
    average: paid.length ? raised / paid.length : 0,
    monthly: paid.filter((r) => r.donation_type === 'recurring').length,
    unfinished: unfinished.length,
    unfinishedValue: unfinished.reduce((sum, r) => sum + Number(r.amount), 0),
    paid,
  };
};

interface Props {
  range: AnalysisRange;
  onRange: (range: AnalysisRange) => void;
}

const DonationAnalysis = ({ range, onRange }: Props) => {
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    let live = true;
    supabase
      .from('donations')
      .select('amount, payment_status, event_tag, player_name, donor_email, donation_type, created_at')
      .then(({ data }) => {
        if (live) setRows((data as Row[]) || []);
      });
    return () => {
      live = false;
    };
  }, []);

  const view = useMemo(() => {
    if (!rows) return null;
    const { start, prevStart, prevEnd } = rangeBounds(range);
    const inRange = rows.filter((r) => !start || new Date(r.created_at) >= start);
    const now = summarize(inRange);
    const before =
      prevStart && prevEnd
        ? summarize(rows.filter((r) => new Date(r.created_at) >= prevStart && new Date(r.created_at) < prevEnd))
        : null;

    const bySource = new Map<string, { raised: number; gifts: number }>();
    for (const r of now.paid) {
      const key = source(r);
      const entry = bySource.get(key) || { raised: 0, gifts: 0 };
      entry.raised += Number(r.amount);
      entry.gifts += 1;
      bySource.set(key, entry);
    }
    return { now, before, sources: [...bySource].sort((a, b) => b[1].raised - a[1].raised) };
  }, [rows, range]);

  const change = (current: number, previous?: number) => {
    if (previous === undefined) return null;
    if (!previous) return current ? 'nothing in the period before' : null;
    const pct = Math.round(((current - previous) / previous) * 100);
    return `${pct >= 0 ? '+' : ''}${pct}% vs the period before (${money(previous)})`;
  };

  const tile = (label: string, value: string, note?: string | null) => (
    <div className="rounded-lg bg-gray-50 p-4">
      <p className="text-sm text-gray-600">{label}</p>
      <p className="text-2xl font-bold text-dark-steel">{value}</p>
      {note && <p className="mt-1 text-xs text-gray-500">{note}</p>}
    </div>
  );

  return (
    <div className="bg-white rounded-lg shadow-md p-6 mb-6 text-gray-900">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-xl font-bold text-dark-steel">Money in</h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Period">
          {RANGES.map((r) => (
            <button
              key={r.value}
              type="button"
              aria-pressed={range === r.value}
              onClick={() => onRange(r.value)}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold border-2 transition-colors ${
                range === r.value
                  ? 'border-steel-blue bg-steel-blue text-white'
                  : 'border-gray-300 text-gray-700 hover:border-steel-blue'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {!view ? (
        <p className="text-gray-500">Loading...</p>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {tile('Raised', money(view.now.raised), change(view.now.raised, view.before?.raised))}
            {tile('Paid gifts and orders', String(view.now.gifts), view.before ? `${view.before.gifts} in the period before` : null)}
            {tile('People', String(view.now.donors), view.now.monthly ? `${view.now.monthly} monthly` : null)}
            {tile('Average', money(view.now.average))}
            {tile('Not finished', String(view.now.unfinished), view.now.unfinished ? `${money(view.now.unfinishedValue)} started, not paid` : null)}
          </div>

          {view.sources.length > 0 && (
            <div className="mt-5">
              <h3 className="text-sm font-semibold text-gray-600 mb-2">Where it came from</h3>
              <div className="space-y-2">
                {view.sources.map(([name, s]) => (
                  <div key={name} className="flex items-center gap-3 text-sm">
                    <span className="w-48 shrink-0 capitalize text-gray-900">{name}</span>
                    <div className="h-3 flex-1 rounded-full bg-gray-100">
                      <div
                        className="h-3 rounded-full bg-steel-blue"
                        style={{ width: `${Math.max(2, (s.raised / view.now.raised) * 100)}%` }}
                      />
                    </div>
                    <span className="w-24 shrink-0 text-right font-semibold text-gray-900">{money(s.raised)}</span>
                    <span className="w-20 shrink-0 text-right text-gray-500">
                      {s.gifts} {s.gifts === 1 ? 'gift' : 'gifts'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default DonationAnalysis;
