import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, Pencil, Plus, RefreshCw, X } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { getTeamPlayers } from '../../utils/teamQueries';
import type { PlayerWithTeams } from '../../types/database';
import {
  HMB_EVENT_TAG,
  HMB_SHIRT_NAME_MAX,
  HMB_TIERS,
  hmbPlayerLink,
  hmbTier,
  type SupporterTier,
} from '../../data/haveMyBack';

// Have My Back admin: the shirt list. Every supporter is a `donations` row
// tagged HMB_EVENT_TAG. Online sales arrive paid through Stripe; the paper
// form on the flyer (cash or cheque) is typed in here so the printer gets one
// complete list.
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
  player_id: string | null;
  player_name: string | null;
  supporter_tier: SupporterTier | null;
  shirt_name: string | null;
}

const COLUMNS =
  'id, created_at, donor_name, donor_email, donor_phone, amount, payment_status, stripe_payment_intent_id, message, player_id, player_name, supporter_tier, shirt_name';

const UNASSIGNED = '';
const EMPTY_OFFLINE = {
  playerId: UNASSIGNED,
  tier: 'individual' as SupporterTier,
  shirtName: '',
  supporterName: '',
  email: '',
  phone: '',
  amount: '25',
  paidBy: 'Cash',
};

const inputClass =
  'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 placeholder-gray-500 focus:border-steel-blue focus:outline-none focus:ring-2 focus:ring-steel-blue';
const labelClass = 'mb-1 block text-sm font-semibold text-gray-800';

const csvCell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
const money = (n: number) => `$${Number(n).toFixed(2).replace(/\.00$/, '')}`;
const playerName = (p: PlayerWithTeams) => `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.name;

const HaveMyBackAdmin = () => {
  const [rows, setRows] = useState<Row[]>([]);
  const [players, setPlayers] = useState<PlayerWithTeams[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: string; shirtName: string; playerId: string } | null>(null);
  const [offline, setOffline] = useState<typeof EMPTY_OFFLINE | null>(null);
  const [copied, setCopied] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: loadError } = await supabase
      .from('donations')
      .select(COLUMNS)
      .eq('event_tag', HMB_EVENT_TAG)
      .order('created_at', { ascending: false });
    if (loadError) setError(`The supporters did not load: ${loadError.message}`);
    setRows((data as Row[] | null) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    getTeamPlayers('youth').then(setPlayers);
  }, [load]);

  const paid = useMemo(() => rows.filter((r) => r.payment_status === 'succeeded'), [rows]);
  const unfinished = rows.filter((r) => r.payment_status === 'pending').length;
  const raised = paid.reduce((sum, r) => sum + Number(r.amount), 0);
  const unassigned = paid.filter((r) => !r.player_id);
  const playerById = (id: string | null) => players.find((p) => p.id === id);
  const playerLabel = (r: Row) => {
    const p = playerById(r.player_id);
    if (p) return `${p.jersey_number ? `#${p.jersey_number} ` : ''}${playerName(p)}`;
    return r.player_name || 'Needs a player';
  };

  const saveEdit = async () => {
    if (!editing) return;
    const shirtName = editing.shirtName.replace(/\s+/g, ' ').trim();
    if (!shirtName) return setError('The name on the shirt cannot be blank.');
    const player = playerById(editing.playerId);
    setBusy(true);
    setError('');
    const { data, error: saveError } = await supabase
      .from('donations')
      .update({
        shirt_name: shirtName,
        player_id: player ? player.id : null,
        player_name: player ? playerName(player) : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', editing.id)
      .select('id');
    setBusy(false);
    // An update that matches no row is not an error to Supabase, so check.
    if (saveError || !data?.length) {
      return setError(`That did not save${saveError ? `: ${saveError.message}` : '. Sign in to the admin again and retry.'}`);
    }
    setEditing(null);
    load();
  };

  const saveOffline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offline) return;
    const shirtName = offline.shirtName.replace(/\s+/g, ' ').trim();
    const amount = Number(offline.amount);
    if (!shirtName) return setError('Enter the name to print on the shirt.');
    if (!offline.supporterName.trim()) return setError("Enter the supporter's name.");
    if (!(amount > 0)) return setError('Enter the amount received.');
    const player = playerById(offline.playerId);
    setBusy(true);
    setError('');
    const { error: insertError } = await supabase.from('donations').insert({
      donor_name: offline.supporterName.trim(),
      donor_email: offline.email.trim().toLowerCase(),
      donor_phone: offline.phone.trim() || null,
      company_name: offline.tier === 'business' ? shirtName : null,
      amount,
      donation_type: 'one-time',
      payment_status: 'succeeded',
      event_tag: HMB_EVENT_TAG,
      message: `Paper form, paid by ${offline.paidBy.toLowerCase()}`,
      player_id: player ? player.id : null,
      player_name: player ? playerName(player) : null,
      supporter_tier: offline.tier,
      shirt_name: shirtName,
      show_on_site: true,
    });
    setBusy(false);
    if (insertError) return setError(`That did not save: ${insertError.message}`);
    setOffline(null);
    load();
  };

  const copyLink = async (p: PlayerWithTeams) => {
    await navigator.clipboard.writeText(`https://wingsofsteel.org${hmbPlayerLink(p.id)}`);
    setCopied(p.id);
    setTimeout(() => setCopied(''), 2000);
  };

  const exportCsv = () => {
    const sorted = [...paid].sort((a, b) => playerLabel(a).localeCompare(playerLabel(b), 'en', { numeric: true }));
    const lines = [
      ['Player', 'Name on shirt', 'Level', 'Amount', 'Supporter', 'Email', 'Phone', 'Paid by', 'Date'].map(csvCell).join(','),
      ...sorted.map((r) =>
        [
          playerLabel(r),
          r.shirt_name,
          hmbTier(r.supporter_tier)?.label ?? '',
          Number(r.amount).toFixed(2),
          r.donor_name,
          r.donor_email,
          r.donor_phone,
          r.stripe_payment_intent_id ? 'Card (website)' : r.message || 'Paper form',
          new Date(r.created_at).toLocaleDateString('en-US'),
        ]
          .map(csvCell)
          .join(',')
      ),
    ];
    const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'have-my-back-shirt-list.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const playerOptions = (
    <>
      <option value={UNASSIGNED}>Needs a player (where needed most)</option>
      {players.map((p) => (
        <option key={p.id} value={p.id}>
          {p.jersey_number ? `#${p.jersey_number} ` : ''}
          {playerName(p)}
        </option>
      ))}
    </>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-gray-700">Have My Back · names for the back of each player's shirt</p>
          <p className="mt-1 text-3xl font-bold text-gray-900">
            {loading ? 'Loading' : `${paid.length} ${paid.length === 1 ? 'supporter' : 'supporters'} · ${money(raised)} raised`}
          </p>
          {unfinished > 0 && (
            <p className="mt-1 text-sm text-gray-700">
              {unfinished} unfinished {unfinished === 1 ? 'checkout is' : 'checkouts are'} not shown. They appear here once paid.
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
            Add a paper form
          </button>
          <button onClick={exportCsv} disabled={paid.length === 0} className="inline-flex items-center gap-2 rounded-lg bg-steel-blue px-4 py-2 font-semibold text-white hover:bg-dark-steel disabled:opacity-60">
            <Download size={16} aria-hidden="true" />
            Download shirt list
          </button>
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg bg-red-50 p-4 font-medium text-red-800">{error}</p>}

      {offline && (
        <form onSubmit={saveOffline} className="grid gap-4 rounded-xl bg-white p-5 shadow-sm md:grid-cols-2">
          <h3 className="font-bold text-gray-900 md:col-span-2">Add a paper form (cash or check)</h3>
          <div>
            <label htmlFor="hmba-shirt" className={labelClass}>Name to print on the shirt</label>
            <input id="hmba-shirt" required maxLength={HMB_SHIRT_NAME_MAX} value={offline.shirtName} onChange={(e) => setOffline({ ...offline, shirtName: e.target.value })} className={inputClass} />
          </div>
          <div>
            <label htmlFor="hmba-player" className={labelClass}>Player</label>
            <select id="hmba-player" value={offline.playerId} onChange={(e) => setOffline({ ...offline, playerId: e.target.value })} className={inputClass}>
              {playerOptions}
            </select>
          </div>
          <div>
            <label htmlFor="hmba-tier" className={labelClass}>Level</label>
            <select
              id="hmba-tier"
              value={offline.tier}
              onChange={(e) => {
                const tier = e.target.value as SupporterTier;
                setOffline({ ...offline, tier, amount: String(hmbTier(tier)?.amount ?? offline.amount) });
              }}
              className={inputClass}
            >
              {HMB_TIERS.map((t) => (
                <option key={t.id} value={t.id}>{t.label} (${t.amount})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="hmba-amount" className={labelClass}>Amount received</label>
              <input id="hmba-amount" type="number" min="1" step="1" required value={offline.amount} onChange={(e) => setOffline({ ...offline, amount: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label htmlFor="hmba-paid" className={labelClass}>Paid by</label>
              <select id="hmba-paid" value={offline.paidBy} onChange={(e) => setOffline({ ...offline, paidBy: e.target.value })} className={inputClass}>
                <option>Cash</option>
                <option>Check</option>
                <option>Other</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="hmba-name" className={labelClass}>Supporter name</label>
            <input id="hmba-name" required maxLength={120} value={offline.supporterName} onChange={(e) => setOffline({ ...offline, supporterName: e.target.value })} className={inputClass} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="hmba-email" className={labelClass}>Email</label>
              <input id="hmba-email" type="email" maxLength={200} value={offline.email} onChange={(e) => setOffline({ ...offline, email: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label htmlFor="hmba-phone" className={labelClass}>Phone</label>
              <input id="hmba-phone" type="tel" maxLength={40} value={offline.phone} onChange={(e) => setOffline({ ...offline, phone: e.target.value })} className={inputClass} />
            </div>
          </div>
          <div className="flex gap-2 md:col-span-2">
            <button type="submit" disabled={busy} className="rounded-lg bg-steel-blue px-5 py-2 font-semibold text-white hover:bg-dark-steel disabled:opacity-60">
              {busy ? 'Saving' : 'Save supporter'}
            </button>
            <button type="button" onClick={() => setOffline(null)} className="rounded-lg border border-gray-300 bg-white px-5 py-2 font-semibold text-gray-800 hover:bg-gray-50">
              Cancel
            </button>
          </div>
        </form>
      )}

      {unassigned.length > 0 && (
        <p className="rounded-lg bg-yellow-50 p-4 font-medium text-yellow-900">
          {unassigned.length} {unassigned.length === 1 ? 'supporter chose' : 'supporters chose'} "wherever it is needed most".
          Give each one a player in the table below before the shirts are printed.
        </p>
      )}

      <div className="rounded-xl bg-white p-5 shadow-sm">
        <h3 className="mb-1 font-bold text-gray-900">By player</h3>
        <p className="mb-4 text-sm text-gray-700">
          Each player has their own sign-up link. Copy it and send it to the family to share.
        </p>
        <ul className="grid gap-3 md:grid-cols-2">
          {players.map((p) => {
            const names = paid.filter((r) => r.player_id === p.id);
            return (
              <li key={p.id} className="rounded-lg border border-gray-200 p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-gray-900">
                    {p.jersey_number ? `#${p.jersey_number} ` : ''}
                    {playerName(p)}{' '}
                    <span className="font-normal text-gray-700">
                      · {names.length} {names.length === 1 ? 'name' : 'names'}
                    </span>
                  </p>
                  <button onClick={() => copyLink(p)} className="inline-flex flex-shrink-0 items-center gap-1 rounded-md border border-gray-300 px-2 py-1 text-xs font-semibold text-gray-800 hover:bg-gray-50">
                    {copied === p.id ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                    {copied === p.id ? 'Copied' : 'Copy link'}
                  </button>
                </div>
                {names.length > 0 && (
                  <p className="mt-1 text-sm text-gray-800">{names.map((r) => r.shirt_name).join(' · ')}</p>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="overflow-x-auto rounded-xl bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-gray-800">
            <tr>
              <th className="px-4 py-3 font-semibold">Name on shirt</th>
              <th className="px-4 py-3 font-semibold">Player</th>
              <th className="px-4 py-3 font-semibold">Level</th>
              <th className="px-4 py-3 font-semibold">Paid</th>
              <th className="px-4 py-3 font-semibold">Supporter</th>
              <th className="px-4 py-3 font-semibold">Date</th>
              <th className="px-4 py-3"><span className="sr-only">Edit</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {paid.length === 0 && !loading && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-gray-700">No supporters yet.</td>
              </tr>
            )}
            {paid.map((r) => {
              const isEditing = editing?.id === r.id;
              return (
                <tr key={r.id} className={!r.player_id ? 'bg-yellow-50' : undefined}>
                  <td className="px-4 py-3 font-semibold text-gray-900">
                    {isEditing ? (
                      <input aria-label="Name on shirt" maxLength={HMB_SHIRT_NAME_MAX} value={editing.shirtName} onChange={(e) => setEditing({ ...editing, shirtName: e.target.value })} className={inputClass} />
                    ) : (
                      r.shirt_name
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-900">
                    {isEditing ? (
                      <select aria-label="Player" value={editing.playerId} onChange={(e) => setEditing({ ...editing, playerId: e.target.value })} className={inputClass}>
                        {playerOptions}
                      </select>
                    ) : (
                      playerLabel(r)
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-800">{hmbTier(r.supporter_tier)?.label.replace(' Supporter', '') ?? ''}</td>
                  <td className="px-4 py-3 text-gray-800">
                    {money(r.amount)}
                    <span className="block text-xs text-gray-600">{r.stripe_payment_intent_id ? 'Card' : 'Paper form'}</span>
                  </td>
                  <td className="px-4 py-3 text-gray-800">
                    {r.donor_name}
                    <span className="block text-xs text-gray-600">{[r.donor_email, r.donor_phone].filter(Boolean).join(' · ')}</span>
                  </td>
                  <td className="px-4 py-3 text-gray-800">{new Date(r.created_at).toLocaleDateString('en-US')}</td>
                  <td className="px-4 py-3 text-right">
                    {isEditing ? (
                      <span className="inline-flex gap-1">
                        <button onClick={saveEdit} disabled={busy} aria-label="Save" className="rounded-md bg-steel-blue p-2 text-white hover:bg-dark-steel disabled:opacity-60">
                          <Check size={16} aria-hidden="true" />
                        </button>
                        <button onClick={() => setEditing(null)} aria-label="Cancel" className="rounded-md border border-gray-300 p-2 text-gray-800 hover:bg-gray-50">
                          <X size={16} aria-hidden="true" />
                        </button>
                      </span>
                    ) : (
                      <button
                        onClick={() => { setError(''); setEditing({ id: r.id, shirtName: r.shirt_name ?? '', playerId: r.player_id ?? UNASSIGNED }); }}
                        aria-label={`Edit ${r.shirt_name}`}
                        className="rounded-md border border-gray-300 p-2 text-gray-800 hover:bg-gray-50"
                      >
                        <Pencil size={16} aria-hidden="true" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default HaveMyBackAdmin;
