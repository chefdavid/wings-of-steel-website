import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Plus, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import {
  DECAL_EVENT_TAG,
  DECAL_PRICE,
  decalCount,
  decalSummary,
  type DecalItem,
} from '../../data/carDecals';

// Car decal admin: every order, what still has to be made, and what has been
// handed over. An order is a `donations` row tagged DECAL_EVENT_TAG. Card
// orders arrive paid through Stripe; orders paid another way (the flyer asks
// for Venmo) are typed in here so there is one complete list.
//
// Reads and writes `donations` straight from the browser, the same way the
// Donations screen does. Colours are inherited from the admin <main>.

interface Row {
  id: string;
  created_at: string;
  donor_name: string;
  donor_email: string;
  donor_phone: string | null;
  amount: number;
  payment_status: string;
  stripe_payment_intent_id: string | null;
  message: string | null;
  player_name: string | null;
  order_items: DecalItem[] | null;
  fulfilled_at: string | null;
}

const COLUMNS =
  'id, created_at, donor_name, donor_email, donor_phone, amount, payment_status, stripe_payment_intent_id, message, player_name, order_items, fulfilled_at';

const EMPTY_OFFLINE = { items: '', name: '', email: '', phone: '', playerName: '', paidBy: 'Venmo' };

const inputClass =
  'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 placeholder-gray-500 focus:border-steel-blue focus:outline-none focus:ring-2 focus:ring-steel-blue';
const labelClass = 'mb-1 block text-sm font-semibold text-gray-800';

const csvCell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
const money = (n: number) => `$${Number(n).toFixed(2).replace(/\.00$/, '')}`;
const paidBy = (r: Row) => (r.stripe_payment_intent_id ? 'Card (website)' : r.message || 'Entered by hand');

/** "8, 8, 27" or "2 x 8, 27" -> [{number:'8',quantity:2},{number:'27',quantity:1}]; null when it cannot be read. */
const parseItems = (text: string): DecalItem[] | null => {
  const totals = new Map<string, number>();
  for (const part of text.split(',').map((p) => p.trim()).filter(Boolean)) {
    const match = part.match(/^(?:(\d{1,2})\s*x\s*)?#?(\d{1,2})$/i);
    if (!match) return null;
    totals.set(match[2], (totals.get(match[2]) || 0) + Number(match[1] || 1));
  }
  return totals.size ? [...totals].map(([number, quantity]) => ({ number, quantity })) : null;
};

const CarDecalAdmin = () => {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState<typeof EMPTY_OFFLINE | null>(null);
  const [showDone, setShowDone] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: loadError } = await supabase
      .from('donations')
      .select(COLUMNS)
      .eq('event_tag', DECAL_EVENT_TAG)
      .order('created_at', { ascending: false });
    if (loadError) setError(`The orders did not load: ${loadError.message}`);
    setRows((data as Row[] | null) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const paid = useMemo(() => rows.filter((r) => r.payment_status === 'succeeded'), [rows]);
  const unfinished = rows.filter((r) => r.payment_status === 'pending').length;
  const open = paid.filter((r) => !r.fulfilled_at);
  const raised = paid.reduce((sum, r) => sum + Number(r.amount), 0);
  const decalsSold = paid.reduce((sum, r) => sum + decalCount(r.order_items), 0);

  // What still has to be made, by jersey number.
  const toMake = useMemo(() => {
    const totals = new Map<string, number>();
    for (const r of open) {
      for (const item of r.order_items ?? []) {
        totals.set(item.number, (totals.get(item.number) || 0) + Number(item.quantity));
      }
    }
    return [...totals].sort((a, b) => Number(a[0]) - Number(b[0]));
  }, [open]);

  const setFulfilled = async (row: Row, done: boolean) => {
    setBusy(true);
    setError('');
    const { data, error: saveError } = await supabase
      .from('donations')
      .update({ fulfilled_at: done ? new Date().toISOString() : null, updated_at: new Date().toISOString() })
      .eq('id', row.id)
      .select('id');
    setBusy(false);
    // An update that matches no row is not an error to Supabase, so check.
    if (saveError || !data?.length) {
      return setError(`That did not save${saveError ? `: ${saveError.message}` : '. Sign in to the admin again and retry.'}`);
    }
    load();
  };

  const saveOffline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offline) return;
    const items = parseItems(offline.items);
    if (!items) return setError('Enter the jersey numbers separated by commas, for example: 8, 8, 27');
    if (!offline.name.trim()) return setError("Enter the buyer's name.");
    const count = decalCount(items);
    setBusy(true);
    setError('');
    const { error: insertError } = await supabase.from('donations').insert({
      donor_name: offline.name.trim(),
      donor_email: offline.email.trim().toLowerCase(),
      donor_phone: offline.phone.trim() || null,
      amount: count * DECAL_PRICE,
      donation_type: 'one-time',
      payment_status: 'succeeded',
      event_tag: DECAL_EVENT_TAG,
      message: `Paid by ${offline.paidBy.toLowerCase()}`,
      player_name: offline.playerName.trim() || null,
      ticket_count: count,
      ticket_amount: count * DECAL_PRICE,
      order_items: items,
    });
    setBusy(false);
    if (insertError) return setError(`That did not save: ${insertError.message}`);
    setOffline(null);
    load();
  };

  const exportCsv = () => {
    const lines = [
      ['Date', 'Buyer', 'Decals', 'Count', 'Paid', 'Paid by', 'Email', 'Phone', 'Player or family', 'Handed over'].map(csvCell).join(','),
      ...paid.map((r) =>
        [
          new Date(r.created_at).toLocaleDateString('en-US'),
          r.donor_name,
          decalSummary(r.order_items),
          decalCount(r.order_items),
          Number(r.amount).toFixed(2),
          paidBy(r),
          r.donor_email,
          r.donor_phone,
          r.player_name,
          r.fulfilled_at ? new Date(r.fulfilled_at).toLocaleDateString('en-US') : '',
        ]
          .map(csvCell)
          .join(',')
      ),
    ];
    const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'car-decal-orders.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const shown = showDone ? paid : open;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-gray-700">Car decals · ${DECAL_PRICE} each</p>
          <p className="mt-1 text-3xl font-bold text-gray-900">
            {loading
              ? 'Loading'
              : `${decalsSold} ${decalsSold === 1 ? 'decal' : 'decals'} · ${paid.length} ${paid.length === 1 ? 'order' : 'orders'} · ${money(raised)}`}
          </p>
          {!loading && (
            <p className="mt-1 text-sm text-gray-700">
              {open.length} still to hand over.
              {unfinished > 0 &&
                ` ${unfinished} unfinished ${unfinished === 1 ? 'checkout is' : 'checkouts are'} not shown; they appear once paid.`}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={load} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-60">
            <RefreshCw size={16} aria-hidden="true" />
            Refresh
          </button>
          <button onClick={() => { setError(''); setOffline(EMPTY_OFFLINE); }} className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 font-semibold text-gray-800 hover:bg-gray-50">
            <Plus size={16} aria-hidden="true" />
            Add an order
          </button>
          <button onClick={exportCsv} disabled={paid.length === 0} className="inline-flex items-center gap-2 rounded-lg bg-steel-blue px-4 py-2 font-semibold text-white hover:bg-dark-steel disabled:opacity-60">
            <Download size={16} aria-hidden="true" />
            Download orders
          </button>
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg bg-red-50 p-4 font-medium text-red-800">{error}</p>}

      {offline && (
        <form onSubmit={saveOffline} className="grid gap-4 rounded-xl bg-white p-5 shadow-sm md:grid-cols-2">
          <h3 className="font-bold text-gray-900 md:col-span-2">Add an order paid by Venmo, cash or check</h3>
          <div>
            <label htmlFor="cda-items" className={labelClass}>Jersey numbers, one per decal</label>
            <input id="cda-items" required placeholder="8, 8, 27" value={offline.items} onChange={(e) => setOffline({ ...offline, items: e.target.value })} aria-describedby="cda-items-help" className={inputClass} />
            <p id="cda-items-help" className="mt-1 text-sm text-gray-700">
              Separate with commas. "8, 8, 27" or "2 x 8, 27" is two #8 and one #27.
              {parseItems(offline.items) && ` Total ${money(decalCount(parseItems(offline.items)) * DECAL_PRICE)}.`}
            </p>
          </div>
          <div>
            <label htmlFor="cda-paid" className={labelClass}>Paid by</label>
            <select id="cda-paid" value={offline.paidBy} onChange={(e) => setOffline({ ...offline, paidBy: e.target.value })} className={inputClass}>
              <option>Venmo</option>
              <option>Cash</option>
              <option>Check</option>
              <option>Other</option>
            </select>
          </div>
          <div>
            <label htmlFor="cda-name" className={labelClass}>Buyer name</label>
            <input id="cda-name" required maxLength={120} value={offline.name} onChange={(e) => setOffline({ ...offline, name: e.target.value })} className={inputClass} />
          </div>
          <div>
            <label htmlFor="cda-player" className={labelClass}>Player or family</label>
            <input id="cda-player" maxLength={120} value={offline.playerName} onChange={(e) => setOffline({ ...offline, playerName: e.target.value })} className={inputClass} />
          </div>
          <div>
            <label htmlFor="cda-email" className={labelClass}>Email</label>
            <input id="cda-email" type="email" maxLength={200} value={offline.email} onChange={(e) => setOffline({ ...offline, email: e.target.value })} className={inputClass} />
          </div>
          <div>
            <label htmlFor="cda-phone" className={labelClass}>Phone</label>
            <input id="cda-phone" type="tel" maxLength={40} value={offline.phone} onChange={(e) => setOffline({ ...offline, phone: e.target.value })} className={inputClass} />
          </div>
          <div className="flex gap-2 md:col-span-2">
            <button type="submit" disabled={busy} className="rounded-lg bg-steel-blue px-5 py-2 font-semibold text-white hover:bg-dark-steel disabled:opacity-60">
              {busy ? 'Saving' : 'Save order'}
            </button>
            <button type="button" onClick={() => setOffline(null)} className="rounded-lg border border-gray-300 bg-white px-5 py-2 font-semibold text-gray-800 hover:bg-gray-50">
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="rounded-xl bg-white p-5 shadow-sm">
        <h3 className="mb-1 font-bold text-gray-900">Still to make, by number</h3>
        {toMake.length === 0 ? (
          <p className="text-gray-700">Nothing waiting.</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2">
            {toMake.map(([number, quantity]) => (
              <li key={number} className="rounded-full bg-gray-100 px-3 py-1 text-sm font-semibold text-gray-900">
                #{number} × {quantity}
              </li>
            ))}
          </ul>
        )}
      </div>

      <label className="flex items-center gap-2 text-sm font-semibold text-gray-800">
        <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} className="h-4 w-4" />
        Show orders already handed over
      </label>

      <div className="overflow-x-auto rounded-xl bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-gray-800">
            <tr>
              <th className="px-4 py-3 font-semibold">Handed over</th>
              <th className="px-4 py-3 font-semibold">Decals</th>
              <th className="px-4 py-3 font-semibold">Buyer</th>
              <th className="px-4 py-3 font-semibold">Player or family</th>
              <th className="px-4 py-3 font-semibold">Paid</th>
              <th className="px-4 py-3 font-semibold">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {shown.length === 0 && !loading && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-gray-700">
                  {paid.length === 0 ? 'No orders yet.' : 'Every order has been handed over.'}
                </td>
              </tr>
            )}
            {shown.map((r) => (
              <tr key={r.id} className={r.fulfilled_at ? 'bg-gray-50' : undefined}>
                <td className="px-4 py-3">
                  <label className="flex items-center gap-2 text-gray-800">
                    <input
                      type="checkbox"
                      checked={!!r.fulfilled_at}
                      disabled={busy}
                      onChange={(e) => setFulfilled(r, e.target.checked)}
                      aria-label={`Order for ${r.donor_name} handed over`}
                      className="h-5 w-5"
                    />
                    {r.fulfilled_at && new Date(r.fulfilled_at).toLocaleDateString('en-US')}
                  </label>
                </td>
                <td className="px-4 py-3 font-semibold text-gray-900">{decalSummary(r.order_items)}</td>
                <td className="px-4 py-3 text-gray-800">
                  {r.donor_name}
                  <span className="block text-xs text-gray-600">{[r.donor_email, r.donor_phone].filter(Boolean).join(' · ')}</span>
                </td>
                <td className="px-4 py-3 text-gray-800">{r.player_name}</td>
                <td className="px-4 py-3 text-gray-800">
                  {money(r.amount)}
                  <span className="block text-xs text-gray-600">{paidBy(r)}</span>
                </td>
                <td className="px-4 py-3 text-gray-800">{new Date(r.created_at).toLocaleDateString('en-US')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default CarDecalAdmin;
