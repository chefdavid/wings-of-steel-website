import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { DECAL_EVENT_TAG } from '../../data/carDecals';
import { HMB_EVENT_TAG } from '../../data/haveMyBack';
import { rangeBounds } from './DonationAnalysis';
import { STORE_ORDERS_ENDPOINT, type StoreOrder } from './StoreOrdersAdmin';

// The admin's first screen: what came in, and what needs doing. Each source
// loads on its own, so one failing shows "could not load" on its tiles only.

interface Props {
  onGo: (section: string) => void;
}

type Load<T> = { state: 'loading' } | { state: 'error' } | { state: 'ok'; data: T };

const DAY = 24 * 60 * 60 * 1000;
const money = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

interface DonationRow {
  amount: number;
  payment_status: string;
  event_tag: string | null;
  donor_name: string | null;
  created_at: string;
  fulfilled_at: string | null;
}

interface SignupRow {
  player_name: string;
  date_of_birth: string;
  status: string;
  submitted_at: string;
}

const useLoad = <T,>(fetcher: () => Promise<T>): Load<T> => {
  const [result, setResult] = useState<Load<T>>({ state: 'loading' });
  useEffect(() => {
    let live = true;
    fetcher()
      .then((data) => live && setResult({ state: 'ok', data }))
      .catch(() => live && setResult({ state: 'error' }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return result;
};

const fetchDonations = async () => {
  const { data, error } = await supabase
    .from('donations')
    .select('amount, payment_status, event_tag, donor_name, created_at, fulfilled_at');
  if (error) throw error;
  return (data as DonationRow[]) || [];
};

// Same idea as RegistrationManagement: one child can sign up several times, so
// count children, and a child is "new" only if no sign-up has moved past pending.
const fetchNewPlayers = async () => {
  const { data, error } = await supabase
    .from('team_registrations')
    .select('player_name, date_of_birth, status, submitted_at');
  if (error) throw error;
  const byChild = new Map<string, SignupRow[]>();
  for (const r of (data as SignupRow[]) || []) {
    const key = `${r.player_name.trim().replace(/\s+/g, ' ').toLowerCase()}|${r.date_of_birth}`;
    byChild.set(key, [...(byChild.get(key) || []), r]);
  }
  let count = 0;
  for (const list of byChild.values()) {
    const moved = list.some((r) => ['active', 'scheduled', 'contacted'].includes(r.status));
    const newest = [...list].sort((a, b) => b.submitted_at.localeCompare(a.submitted_at))[0];
    if (!moved && newest.status === 'pending') count += 1;
  }
  return count;
};

const fetchAlumni = async () => {
  const response = await fetch('/.netlify/functions/alumni-game-list');
  const result = await response.json();
  if (!response.ok || !result?.registrations) throw new Error('alumni');
  return result.registrations as { created_at: string }[];
};

const fetchStoreOrders = async () => {
  const response = await fetch(STORE_ORDERS_ENDPOINT);
  const result = await response.json();
  if (!response.ok || !result?.orders) throw new Error('store');
  return result.orders as StoreOrder[];
};

const AdminHome = ({ onGo }: Props) => {
  const donations = useLoad(fetchDonations);
  const players = useLoad(fetchNewPlayers);
  const alumni = useLoad(fetchAlumni);
  const store = useLoad(fetchStoreOrders);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const last30 = rangeBounds('30d', now).start as Date;
  const weekAgo = new Date(now.getTime() - 7 * DAY);

  const paidTotal = (rows: DonationRow[], since: Date) =>
    rows
      .filter((r) => r.payment_status === 'succeeded' && new Date(r.created_at) >= since)
      .reduce((sum, r) => sum + Number(r.amount), 0);

  const tile = (label: string, load: Load<string>, hint?: string) => (
    <div className="rounded-lg bg-white p-4 shadow">
      <p className="text-sm text-gray-600">{label}</p>
      <p className="text-2xl font-bold text-gray-900">
        {load.state === 'loading' ? '...' : load.state === 'error' ? 'Could not load' : load.data}
      </p>
      {hint && <p className="text-xs text-gray-500">{hint}</p>}
    </div>
  );

  const donationTotal = (since: Date): Load<string> =>
    donations.state === 'ok' ? { state: 'ok', data: money(paidTotal(donations.data, since)) } : donations.state === 'error' ? donations : { state: 'loading' };

  // One row of the "needs doing" list. A zero is shown too, so "all clear" is visible.
  const action = (label: string, section: string, load: Load<number>) => {
    const count = load.state === 'ok' ? load.data : 0;
    return (
      <button
        key={label}
        onClick={() => onGo(section)}
        className="flex w-full items-center justify-between gap-3 rounded-lg bg-white px-4 py-3 text-left shadow hover:bg-gray-50"
      >
        <span className="text-gray-900">{label}</span>
        {load.state === 'loading' && <span className="text-gray-500">...</span>}
        {load.state === 'error' && <span className="text-sm text-red-700">Could not load</span>}
        {load.state === 'ok' && (
          <span
            className={`min-w-8 rounded-full px-3 py-1 text-center text-sm font-bold ${
              count > 0 ? 'bg-yellow-100 text-yellow-900' : 'bg-green-100 text-green-800'
            }`}
          >
            {count}
          </span>
        )}
      </button>
    );
  };

  const derive = <T,>(source: Load<unknown>, fn: (data: never) => T): Load<T> =>
    source.state === 'ok' ? { state: 'ok', data: fn(source.data as never) } : source.state === 'error' ? { state: 'error' } : { state: 'loading' };

  const decalsToMake = derive(donations, (rows: DonationRow[]) =>
    rows.filter((r) => r.event_tag === DECAL_EVENT_TAG && r.payment_status === 'succeeded' && !r.fulfilled_at).length,
  );
  const hmbRecent = derive(donations, (rows: DonationRow[]) =>
    rows.filter(
      (r) => r.event_tag === HMB_EVENT_TAG && r.payment_status === 'succeeded' && new Date(r.created_at) >= weekAgo,
    ).length,
  );
  const unfinished = derive(donations, (rows: DonationRow[]) =>
    rows.filter(
      (r) => (r.payment_status === 'pending' || r.payment_status === 'canceled') && new Date(r.created_at) >= weekAgo,
    ).length,
  );
  const alumniRecent = derive(alumni, (rows: { created_at: string }[]) =>
    rows.filter((r) => new Date(r.created_at) >= weekAgo).length,
  );
  const storeProblems = derive(store, (rows: StoreOrder[]) => rows.filter((o) => o.status === 'failed').length);

  const recent =
    donations.state === 'ok'
      ? donations.data
          .filter((r) => r.payment_status === 'succeeded')
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .slice(0, 5)
      : [];

  return (
    <div className="space-y-6 text-gray-900">
      <section>
        <h3 className="mb-2 text-lg font-semibold text-gray-900">Money in</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {tile('This month', donationTotal(monthStart), 'Paid donations and event payments')}
          {tile('Last 30 days', donationTotal(last30), 'Paid donations and event payments')}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-lg font-semibold text-gray-900">Needs doing</h3>
        <div className="space-y-2">
          {action('Car decal orders to make', 'car-decals', decalsToMake)}
          {action('Have My Back supporters, last 7 days', 'have-my-back', hmbRecent)}
          {action('New player registrations', 'registrations', players)}
          {action('Alumni game sign-ups, last 7 days', 'alumni-game', alumniRecent)}
          {action('Unfinished checkouts, last 7 days', 'donations', unfinished)}
          {action('Store orders with a problem', 'store-orders', storeProblems)}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-lg font-semibold text-gray-900">Latest payments</h3>
        {donations.state === 'error' && <p className="text-red-700">Could not load the payments.</p>}
        {donations.state === 'loading' && <p className="text-gray-600">Loading...</p>}
        {donations.state === 'ok' && recent.length === 0 && <p className="text-gray-600">No payments yet.</p>}
        {recent.length > 0 && (
          <ul className="divide-y divide-gray-100 rounded-lg bg-white shadow">
            {recent.map((r, i) => (
              <li key={i} className="flex items-center justify-between px-4 py-3">
                <span className="text-gray-900">
                  {r.donor_name || 'Anonymous'}
                  <span className="ml-2 text-xs text-gray-500">{new Date(r.created_at).toLocaleDateString()}</span>
                </span>
                <span className="font-semibold text-gray-900">{money(Number(r.amount))}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

export default AdminHome;
