import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, FileText, Mail, MessageSquare, Pencil, Plus, RefreshCw, X } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { playerPath } from '../../utils/playerSlug';
import { computeGame, MILESTONES } from '../../utils/hmbGame';
import { getTeamCoaches, getTeamPlayers } from '../../utils/teamQueries';
import type { CoachWithTeams, PlayerWithTeams } from '../../types/database';
import {
  HMB_EVENT_TAG,
  HMB_SHIRT_NAME_MAX,
  HMB_TIERS,
  hmbCoachLink,
  hmbPlayerLink,
  hmbTier,
  type SupporterTier,
} from '../../data/haveMyBack';

// Have My Back admin: the shirt list. Each payment is a `donations` row tagged
// HMB_EVENT_TAG, and each shirt its name goes on is a `have_my_back_backings`
// row (a player, a coach, or nobody yet). The table below is one line per
// shirt. Online sales arrive paid through Stripe; the paper form on the flyer
// (cash or check) is typed in here so the printer gets one complete list.
//
// Reads straight from the browser, the way the Donations screen does. Saves
// go through the admin-have-my-back function, which asks for the admin
// passcode. Colours are inherited from the admin <main>.

interface Row {
  /** The backing (one shirt). */
  id: string;
  donation_id: string;
  coach_id: string | null;
  /** How many shirts the payment covers, and this shirt's share of it. */
  shirts: number;
  share: number;
  created_at: string;
  donor_name: string;
  donor_email: string;
  donor_phone: string | null;
  amount: number;
  payment_status: string;
  stripe_payment_intent_id: string | null;
  handed_to: string | null;
  entered_by: string | null;
  entered_at: string | null;
  entered_from: string | null;
  receipt_emailed_at: string | null;
  receipt_texted_at: string | null;
  addon_donation: number | null;
  company_name: string | null;
  show_on_site: boolean | null;
  message: string | null;
  player_id: string | null;
  player_name: string | null;
  supporter_tier: SupporterTier | null;
  shirt_name: string | null;
}

const COLUMNS =
  'id, created_at, donor_name, donor_email, donor_phone, amount, payment_status, stripe_payment_intent_id, handed_to, entered_by, entered_at, entered_from, receipt_emailed_at, receipt_texted_at, addon_donation, company_name, show_on_site, message, player_name, supporter_tier, shirt_name';
const PASSCODE_KEY = 'wos-sponsors-passcode';

const UNASSIGNED = '';
const today = () => new Date().toLocaleDateString('en-CA');
const EMPTY_OFFLINE = {
  playerIds: [UNASSIGNED] as string[],
  checkNumber: '',
  handedTo: '',
  enteredBy: '',
  sendEmail: true,
  sendText: false,
  receivedOn: today(),
  tier: 'individual' as SupporterTier,
  shirtName: '',
  supporterName: '',
  email: '',
  phone: '',
  amount: '25',
  paidBy: 'Check',
};

const inputClass =
  'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 placeholder-gray-500 focus:border-steel-blue focus:outline-none focus:ring-2 focus:ring-steel-blue';
const labelClass = 'mb-1 block text-sm font-semibold text-gray-800';

const csvCell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
const money = (n: number) => `$${Number(n).toFixed(2).replace(/\.00$/, '')}`;
const playerName = (p: PlayerWithTeams) => `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.name;
const coachName = (c: CoachWithTeams) => `Coach ${`${c.first_name || ''} ${c.last_name || ''}`.trim() || c.name}`;

type Sort = { key: string; dir: 'asc' | 'desc' };
const DEFAULT_SORT: Record<'orders' | 'shirts' | 'people', Sort> = {
  orders: { key: 'date', dir: 'desc' },
  shirts: { key: 'date', dir: 'desc' },
  people: { key: 'names', dir: 'desc' },
};
// Columns that read best biggest or newest first when first clicked.
const DESC_FIRST = ['date', 'amount', 'paid', 'money', 'week', 'names'];
const compare = (a: string | number, b: string | number) =>
  typeof a === 'number' && typeof b === 'number'
    ? a - b
    : String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' });

const TIER_PILL: Record<string, string> = {
  individual: 'bg-sky-100 text-sky-900',
  family: 'bg-emerald-100 text-emerald-900',
  business: 'bg-violet-100 text-violet-900',
  all: 'bg-yellow-200 text-yellow-900',
};
const METHOD_PILL: Record<string, string> = {
  Card: 'bg-blue-100 text-blue-900',
  Check: 'bg-amber-100 text-amber-900',
  Cash: 'bg-green-100 text-green-900',
  Other: 'bg-gray-100 text-gray-800',
};
const pill = 'inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold';

interface Slice { label: string; value: number; money: number; color: string }

/** One stacked bar with a legend: share of the count and of the money. */
const Split = ({ title, slices, note }: { title: string; slices: Slice[]; note?: string }) => {
  const total = slices.reduce((sum, x) => sum + x.value, 0);
  const cash = slices.reduce((sum, x) => sum + x.money, 0);
  const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0);
  return (
    <section className="rounded-2xl bg-white p-5 shadow-lg ring-1 ring-black/5">
      <h3 className="mb-3 font-bold text-gray-900">{title}</h3>
      <div className="flex h-5 overflow-hidden rounded-full bg-gray-100" role="img" aria-label={`${title}: ${slices.map((x) => `${x.label} ${pct(x.value, total)} percent`).join(', ')}`}>
        {slices.filter((x) => x.value > 0).map((x) => (
          <div key={x.label} style={{ width: `${(x.value / total) * 100}%`, background: x.color }} title={`${x.label}: ${x.value}`} />
        ))}
      </div>
      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-gray-600">
            <th className="pb-1 font-semibold"><span className="sr-only">Group</span></th>
            <th className="pb-1 text-right font-semibold">Count</th>
            <th className="pb-1 text-right font-semibold">% of count</th>
            <th className="pb-1 text-right font-semibold">Money</th>
            <th className="pb-1 text-right font-semibold">% of money</th>
          </tr>
        </thead>
        <tbody>
          {slices.map((x) => (
            <tr key={x.label} className="border-t border-gray-100 text-gray-900">
              <td className="py-1.5"><span className="mr-2 inline-block h-3 w-3 rounded-sm align-middle" style={{ background: x.color }} aria-hidden="true" />{x.label}</td>
              <td className="py-1.5 text-right font-semibold">{x.value}</td>
              <td className="py-1.5 text-right">{pct(x.value, total)}%</td>
              <td className="py-1.5 text-right font-semibold">{money(x.money)}</td>
              <td className="py-1.5 text-right">{pct(x.money, cash)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      {note && <p className="mt-2 text-xs text-gray-600">{note}</p>}
    </section>
  );
};

const SortTh = ({ label, k, sort, onSort }: { label: string; k: string; sort: Sort; onSort: (key: string) => void }) => (
  <th scope="col" aria-sort={sort.key === k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className="px-4 py-3">
    <button type="button" onClick={() => onSort(k)} className="inline-flex items-center gap-1 font-semibold text-white hover:text-yellow-300">
      {label}
      <span aria-hidden="true" className={sort.key === k ? 'text-yellow-300' : 'text-white/40'}>{sort.key === k ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
    </button>
  </th>
);

const HaveMyBackAdmin = () => {
  const [rows, setRows] = useState<Row[]>([]);
  const [unfinished, setUnfinished] = useState(0);
  const [players, setPlayers] = useState<PlayerWithTeams[]>([]);
  const [coaches, setCoaches] = useState<CoachWithTeams[]>([]);
  const [passcode, setPasscode] = useState('');
  const [needPasscode, setNeedPasscode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: string; shirtName: string; playerId: string } | null>(null);
  const [offline, setOffline] = useState<typeof EMPTY_OFFLINE | null>(null);
  const [copied, setCopied] = useState('');
  const [notice, setNotice] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: loadError } = await supabase
      .from('donations')
      .select(COLUMNS)
      .eq('event_tag', HMB_EVENT_TAG)
      .order('created_at', { ascending: false });
    const donations = (data as Omit<Row, 'donation_id' | 'player_id' | 'coach_id' | 'shirts' | 'share'>[] | null) ?? [];
    const { data: backings, error: backingError } = donations.length
      ? await supabase
          .from('have_my_back_backings')
          .select('id, donation_id, player_id, coach_id, created_at')
          .in('donation_id', donations.map((d) => d.id))
          .order('created_at', { ascending: true })
      : { data: [], error: null };
    const problem = loadError || backingError;
    if (problem) setError(`The supporters did not load: ${problem.message}`);
    setUnfinished(donations.filter((d) => d.payment_status === 'pending').length);
    // One line per shirt.
    setRows(
      donations.flatMap((d) => {
        const mine = (backings ?? []).filter((b) => b.donation_id === d.id);
        return mine.map((b) => ({
          ...d,
          id: b.id,
          donation_id: d.id,
          player_id: b.player_id,
          coach_id: b.coach_id,
          shirts: mine.length,
          share: Number(d.amount) / mine.length,
        }));
      })
    );
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    getTeamPlayers('youth').then(setPlayers);
    getTeamCoaches('youth').then((staff) => setCoaches(staff.filter((c) => !!c.id)));
  }, [load]);

  const paid = useMemo(() => rows.filter((r) => r.payment_status === 'succeeded'), [rows]);
  const raised = paid.reduce((sum, r) => sum + r.share, 0);
  const unassigned = paid.filter((r) => !r.player_id && !r.coach_id);
  // Tracking: one payment can cover many shirts, so count payments once.
  const payments = useMemo(() => {
    const seen = new Map<string, Row>();
    paid.forEach((r) => { if (!seen.has(r.donation_id)) seen.set(r.donation_id, r); });
    return [...seen.values()];
  }, [paid]);
  const byLevel = HMB_TIERS.map((t) => {
    const mine = payments.filter((r) => r.supporter_tier === t.id);
    return { tier: t, count: mine.length, total: mine.reduce((sum, r) => sum + Number(r.amount), 0) };
  });
  const paperForms = payments.filter((r) => !r.stripe_payment_intent_id).length;
  // Cash and checks, by who holds them.
  const heldBy = [...payments.filter((r) => !r.stripe_payment_intent_id).reduce((m, r) => {
    const who = r.handed_to || 'Not recorded';
    m.set(who, (m.get(who) || 0) + Number(r.amount));
    return m;
  }, new Map<string, number>())];
  const noSupporters =
    players.filter((p) => !paid.some((r) => r.player_id === p.id)).length +
    coaches.filter((c) => !paid.some((r) => r.coach_id === c.id)).length;
  const playerById = (id: string | null) => players.find((p) => p.id === id);
  const coachById = (id: string | null) => coaches.find((c) => c.id === id);
  const playerLabel = (r: Row) => {
    const p = playerById(r.player_id);
    if (p) return `${p.jersey_number ? `#${p.jersey_number} ` : ''}${playerName(p)}`;
    const c = coachById(r.coach_id);
    if (c) return coachName(c);
    return r.player_id || r.coach_id ? 'No longer on the roster' : 'Needs a player';
  };

  // Saves go through the function, which checks the admin passcode.
  const send = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/.netlify/functions/admin-have-my-back', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Passcode': sessionStorage.getItem(PASSCODE_KEY) || '' },
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => null);
      if (response.ok) return (result ?? {}) as { receipt?: { email: string; sms: string } };
      if (result?.code === 'passcode') {
        sessionStorage.removeItem(PASSCODE_KEY);
        setNeedPasscode(true);
      }
      setError(result?.error || 'That did not save. Please try again.');
      return false;
    } catch {
      setError('That did not save. Check the connection and try again.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    const shirtName = editing.shirtName.replace(/\s+/g, ' ').trim();
    if (!shirtName) return setError('The name on the shirt cannot be blank.');
    if (!(await send({ action: 'edit', backingId: editing.id, shirtName, personId: editing.playerId }))) return;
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
    if (!offline.handedTo.trim()) return setError('Enter who the money was handed to.');
    if (!offline.enteredBy.trim()) return setError('Enter who is entering this order.');
    const saved = await send({
      action: 'offline',
      personIds: offline.tier === 'all' ? [UNASSIGNED] : offline.playerIds,
      checkNumber: offline.checkNumber.trim(),
      handedTo: offline.handedTo.trim(),
      enteredBy: offline.enteredBy.trim(),
      receivedOn: offline.receivedOn,
      tier: offline.tier,
      shirtName,
      supporterName: offline.supporterName.trim(),
      email: offline.email.trim(),
      phone: offline.phone.trim(),
      amount,
      paidBy: offline.paidBy,
      sendEmail: offline.sendEmail && !!offline.email.trim(),
      sendText: offline.sendText && !!offline.phone.trim(),
    });
    if (!saved) return;
    const r = saved.receipt;
    const said = (kind: string, status?: string) =>
      status === 'sent' ? `${kind} sent` : status === 'failed' ? `${kind} FAILED` : `${kind} not sent`;
    setNotice(
      offline.sendEmail || offline.sendText
        ? `Saved. ${[offline.sendEmail && said('Email receipt', r?.email), offline.sendText && said('Text receipt', r?.sms)].filter(Boolean).join(' · ')}`
        : 'Saved.'
    );
    setOffline(null);
    load();
  };

  const resendReceipt = async (donationId: string, how: { email?: boolean; text?: boolean }) => {
    setNotice('');
    const result = await send({ action: 'resend', donationId, sendEmail: !!how.email, sendText: !!how.text });
    if (!result) return;
    const r = result.receipt;
    const said = (kind: string, status?: string) =>
      status === 'sent' ? `${kind} sent` : status === 'failed' ? `${kind} FAILED` : `${kind} not sent (no address, or not set up)`;
    setNotice([how.email && said('Email receipt', r?.email), how.text && said('Text receipt', r?.sms)].filter(Boolean).join(' · '));
    load();
  };

  const copyLink = async (id: string, path: string) => {
    await navigator.clipboard.writeText(`https://wingsofsteel.org${path}`);
    setCopied(id);
    setTimeout(() => setCopied(''), 2000);
  };

  const exportCsv = () => {
    const sorted = [...paid].sort((a, b) => playerLabel(a).localeCompare(playerLabel(b), 'en', { numeric: true }));
    const lines = [
      ['Player or coach', 'Name on shirt', 'Level', 'Amount', 'Supporter', 'Email', 'Phone', 'Paid by', 'Handed to', 'Entered by', 'Date'].map(csvCell).join(','),
      ...sorted.map((r) =>
        [
          playerLabel(r),
          r.shirt_name,
          hmbTier(r.supporter_tier)?.label ?? '',
          r.share.toFixed(2),
          r.donor_name,
          r.donor_email,
          r.donor_phone,
          r.stripe_payment_intent_id ? 'Card (website)' : r.message || 'Paper form',
          r.handed_to,
          r.entered_by,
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
      {coaches.map((c) => (
        <option key={c.id} value={c.id}>
          {coachName(c)}
        </option>
      ))}
    </>
  );

  const renderDetail = (detailId: string) => {
        const shirts = rows.filter((r) => r.donation_id === detailId);
        const o = shirts[0];
        if (!o) return null;
        const card = !!o.stripe_payment_intent_id;
        const when = (v: string | null) => (v ? new Date(v).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : null);
        const lines: [string, React.ReactNode][] = [
          ['Order', `${hmbTier(o.supporter_tier)?.label ?? 'Supporter'} · ${o.shirts} ${o.shirts === 1 ? 'shirt' : 'shirts'}`],
          ['Name on shirt', o.shirt_name],
          ['Backing', o.supporter_tier === 'all' ? 'Every player and coach' : shirts.map(playerLabel).join(', ')],
          ['Total', `${money(o.amount)}${Number(o.addon_donation) > 0 ? ` (includes ${money(Number(o.addon_donation))} extra gift)` : ''}`],
          ['Status', o.payment_status === 'succeeded' ? 'Paid' : o.payment_status],
          ['Paid by', card ? `Card (Stripe ${o.stripe_payment_intent_id})` : o.message?.replace('Paper form, paid by ', '') || 'Paper form'],
          ['Supporter', `${o.donor_name}${o.company_name ? ` · ${o.company_name}` : ''}`],
          ['Email', o.donor_email || 'None'],
          ['Phone', o.donor_phone || 'None'],
          ['Shown on website', o.show_on_site === false ? 'No (hidden)' : 'Yes'],
          ['Order date', when(o.created_at)],
          ...(!card
            ? ([
                ['Handed to', o.handed_to || 'Not recorded'],
                ['Entered by', o.entered_by ? `${o.entered_by}${o.entered_at ? ` on ${when(o.entered_at)}` : ''}${o.entered_from ? ` from ${o.entered_from}` : ''}` : 'Not recorded'],
              ] as [string, React.ReactNode][])
            : []),
        ];
        return (
          <div className="rounded-2xl border-l-8 border-yellow-400 bg-white p-5 shadow-xl ring-1 ring-black/5">
            <div className="mb-3 flex items-start justify-between gap-3">
              <h3 className="flex items-center gap-2 font-bold text-gray-900">
                <FileText size={18} aria-hidden="true" /> Order details
              </h3>
              <button onClick={() => setDetailId(null)} aria-label="Close order details" className="rounded-md border border-gray-300 p-1.5 text-gray-800 hover:bg-gray-50">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <dl className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-2">
              {lines.map(([label, value]) => (
                <div key={label} className="flex gap-2">
                  <dt className="w-32 flex-shrink-0 font-semibold text-gray-700">{label}</dt>
                  <dd className="min-w-0 break-words text-gray-900">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 rounded-lg bg-gray-50 p-4">
              <h4 className="mb-2 font-semibold text-gray-900">Receipt</h4>
              <p className="text-sm text-gray-800">
                Email: {o.receipt_emailed_at ? `sent ${when(o.receipt_emailed_at)}` : card ? 'sent automatically when it was paid' : 'not sent yet'}
                <br />
                Text: {o.receipt_texted_at ? `sent ${when(o.receipt_texted_at)}` : 'not sent yet'}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  disabled={busy || !o.donor_email}
                  onClick={() => resendReceipt(o.donation_id, { email: true })}
                  className="inline-flex items-center gap-2 rounded-lg bg-steel-blue px-4 py-2 text-sm font-semibold text-white hover:bg-dark-steel disabled:opacity-50"
                >
                  <Mail size={16} aria-hidden="true" /> {o.receipt_emailed_at || card ? 'Email receipt again' : 'Email receipt'}
                </button>
                <button
                  disabled={busy || !o.donor_phone}
                  onClick={() => resendReceipt(o.donation_id, { text: true })}
                  className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50"
                >
                  <MessageSquare size={16} aria-hidden="true" /> {o.receipt_texted_at ? 'Text receipt again' : 'Text receipt'}
                </button>
              </div>
              {(!o.donor_email || !o.donor_phone) && (
                <p className="mt-2 text-xs text-gray-600">
                  {!o.donor_email && 'No email on this order. '}{!o.donor_phone && 'No phone on this order.'}
                </p>
              )}
            </div>
          </div>
        );
  };

  // --- Explorer: views, filters and sorting -------------------------------
  const [view, setView] = useState<'orders' | 'shirts' | 'people'>('orders');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'paid' | 'unfinished' | 'all'>('paid');
  const [tierFilter, setTierFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [personFilter, setPersonFilter] = useState('');
  const [sort, setSort] = useState<Sort>(DEFAULT_SORT.orders);
  const onSort = (key: string) =>
    setSort((cur) => (cur.key === key ? { key, dir: cur.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: DESC_FIRST.includes(key) ? 'desc' : 'asc' }));
  const sortItems = <T,>(items: T[], get: (item: T) => string | number) =>
    [...items].sort((x, y) => (sort.dir === 'asc' ? 1 : -1) * compare(get(x), get(y)));

  const methodOf = (r: Row) =>
    r.stripe_payment_intent_id ? 'Card' : /check/i.test(r.message || '') ? 'Check' : /cash/i.test(r.message || '') ? 'Cash' : 'Other';
  const checkNo = (r: Row) => (r.message || '').match(/#(\S+)/)?.[1] ?? '';
  const needle = search.trim().toLowerCase();
  const matching = rows.filter((r) => {
    if (status === 'paid' && r.payment_status !== 'succeeded') return false;
    if (status === 'unfinished' && r.payment_status === 'succeeded') return false;
    if (tierFilter && r.supporter_tier !== tierFilter) return false;
    if (methodFilter && methodOf(r) !== methodFilter) return false;
    if (personFilter && r.player_id !== personFilter && r.coach_id !== personFilter) return false;
    if (needle) {
      const hay = [r.shirt_name, r.donor_name, r.donor_email, r.donor_phone, r.company_name, r.handed_to, r.entered_by, r.message, playerLabel(r)]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
  const shirtGet = (r: Row): string | number =>
    ({ shirt: r.shirt_name ?? '', person: playerLabel(r), level: r.supporter_tier ?? '', paid: r.share, supporter: r.donor_name, date: r.created_at } as Record<string, string | number>)[sort.key] ?? r.created_at;
  const shownShirts = sortItems(matching, shirtGet);
  const orderMap = new Map<string, Row[]>();
  matching.forEach((r) => orderMap.set(r.donation_id, [...(orderMap.get(r.donation_id) ?? []), r]));
  const orderGet = (o: Row[]): string | number => {
    const r = o[0];
    return (
      ({ date: r.created_at, supporter: r.donor_name, shirt: r.shirt_name ?? '', level: r.supporter_tier ?? '', amount: Number(r.amount), method: methodOf(r), handed: r.handed_to ?? '' } as Record<string, string | number>)[sort.key] ??
      r.created_at
    );
  };
  const orders = sortItems([...orderMap.values()], orderGet);
  const filteredMoney = orders.reduce((sum, o) => sum + (o[0].payment_status === 'succeeded' ? Number(o[0].amount) : 0), 0);
  // Trending and badges: the same rules the public page uses.
  const game = computeGame(paid.flatMap((r) => (r.player_id || r.coach_id ? [{ personId: (r.player_id || r.coach_id) as string, created_at: r.created_at }] : [])));
  const peopleList = [
    ...players.map((p) => ({ id: p.id, label: `${p.jersey_number ? `#${p.jersey_number} ` : ''}${playerName(p)}`, path: hmbPlayerLink(p.id), names: paid.filter((r) => r.player_id === p.id) })),
    ...coaches.map((c) => ({ id: c.id, label: coachName(c), path: hmbCoachLink(c.id), names: paid.filter((r) => r.coach_id === c.id) })),
  ].map((x) => ({ ...x, money: x.names.reduce((sum, r) => sum + r.share, 0) }));
  const people = sortItems(peopleList, (x) => ({ name: x.label, names: x.names.length, money: x.money, week: game.byPerson[x.id]?.week ?? 0 } as Record<string, string | number>)[sort.key] ?? x.label);
  const [personDetail, setPersonDetail] = useState<string | null>(null);
  const renderPerson = (id: string) => {
    const player = players.find((x) => x.id === id);
    const coach = coaches.find((x) => x.id === id);
    const entry = peopleList.find((x) => x.id === id);
    if (!entry || (!player && !coach)) return null;
    const title = player ? playerName(player) : coachName(coach as CoachWithTeams);
    const sub = player
      ? [player.jersey_number ? `#${player.jersey_number}` : '', player.position, player.age ? `Age ${player.age}` : ''].filter(Boolean).join(' · ')
      : (coach as CoachWithTeams).role;
    const photo = (player ?? coach)?.image_url;
    const bio = player ? player.bio : (coach as CoachWithTeams).description;
    const publicPath = player ? playerPath(player) : hmbCoachLink(id);
    const names = [...entry.names].sort((x, y) => y.created_at.localeCompare(x.created_at));
    return (
      <div className="overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-black/5">
        <div className="flex flex-wrap items-center gap-4 bg-gradient-to-r from-dark-steel to-steel-blue p-5 text-white">
          {photo ? (
            <img src={photo} alt="" className="h-20 w-20 rounded-xl object-cover object-top ring-2 ring-yellow-400" />
          ) : (
            <div className="flex h-20 w-20 items-center justify-center rounded-xl bg-white/10 font-sport text-3xl ring-2 ring-yellow-400" aria-hidden="true">
              {title.replace('Coach ', '').slice(0, 1)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="font-sport text-3xl leading-none tracking-wide">{title}</p>
            <p className="mt-1 text-sm text-ice-blue">{sub}</p>
          </div>
          <div className="flex gap-6 text-center">
            <div><p className="font-sport text-4xl leading-none text-yellow-400">{names.length}</p><p className="text-xs uppercase tracking-wide text-ice-blue">Names</p></div>
            <div><p className="font-sport text-4xl leading-none text-yellow-400">{money(entry.money)}</p><p className="text-xs uppercase tracking-wide text-ice-blue">Raised</p></div>
          </div>
          <button onClick={() => setPersonDetail(null)} aria-label="Close player details" className="self-start rounded-md border border-white/30 p-1.5 text-white hover:bg-white/10">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="p-5">
          {bio && <p className="mb-4 line-clamp-3 text-sm text-gray-700">{bio}</p>}
          <h4 className="mb-2 font-semibold text-gray-900">Names on {player ? player.first_name : (coach as CoachWithTeams).first_name}'s shirt</h4>
          {names.length === 0 ? (
            <p className="rounded-lg bg-yellow-50 p-3 text-sm text-yellow-900">No names yet. Send the sign-up link to the family.</p>
          ) : (
            <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200">
              {names.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-2.5 text-sm hover:bg-blue-50/70">
                  <span>
                    <span className="font-bold text-gray-900">{r.shirt_name}</span>
                    <span className="ml-2 text-gray-700">{r.donor_name}</span>
                  </span>
                  <span className="flex items-center gap-3 text-gray-800">
                    <span className={`${pill} ${METHOD_PILL[methodOf(r)]}`}>{methodOf(r)}</span>
                    <span className="font-bold">{money(r.share)}</span>
                    <span className="text-xs text-gray-600">{new Date(r.created_at).toLocaleDateString('en-US')}</span>
                    <button
                      onClick={() => { setPersonDetail(null); setView('orders'); setSort(DEFAULT_SORT.orders); setStatus('paid'); setPersonFilter(''); setSearch(''); setDetailId(r.donation_id); }}
                      className="rounded-md border border-gray-300 px-2 py-1 text-xs font-semibold text-gray-800 hover:bg-gray-50"
                    >
                      Open order
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={() => copyLink(id, player ? hmbPlayerLink(id) : hmbCoachLink(id))} className="inline-flex items-center gap-2 rounded-lg bg-steel-blue px-4 py-2 text-sm font-semibold text-white hover:bg-dark-steel">
              {copied === id ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              {copied === id ? 'Copied' : 'Copy sign-up link'}
            </button>
            <a href={publicPath} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50">
              Open public page
            </a>
            {names.length > 0 && (
              <button onClick={() => { setPersonFilter(id); setView('orders'); setSort(DEFAULT_SORT.orders); setPersonDetail(null); setDetailId(null); }} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50">
                Filter orders to {player ? player.first_name : (coach as CoachWithTeams).first_name}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };
  // --- Trending and badges (the same rules the public page uses) ---
  const hot = peopleList
    .map((x) => ({ ...x, g: game.byPerson[x.id] }))
    .filter((x) => x.g && x.g.week > 0)
    .sort((a, b) => b.g.week - a.g.week || b.g.total - a.g.total)
    .slice(0, 5);
  const topWeek = Math.max(1, ...hot.map((x) => x.g.week));
  const recent = [...paid].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8);
  const nearMilestone = peopleList
    .map((x) => ({ ...x, g: game.byPerson[x.id] }))
    .filter((x) => x.g && x.g.next && x.g.toNext <= 2)
    .sort((a, b) => a.g.toNext - b.g.toNext || b.g.total - a.g.total)
    .slice(0, 4);
  // --- Insights ---
  const sliceOf = (label: string, color: string, orders: Row[], shirts?: Row[]): Slice => ({
    label,
    color,
    value: shirts ? shirts.length : orders.length,
    money: shirts ? shirts.reduce((sum, r) => sum + r.share, 0) : orders.reduce((sum, r) => sum + Number(r.amount), 0),
  });
  const isBusiness = (r: Row) => r.supporter_tier === 'business' || !!r.company_name;
  const audienceSlices: Slice[] = [
    sliceOf('Personal and family', '#2563eb', payments.filter((r) => !isBusiness(r) && r.supporter_tier !== 'all')),
    sliceOf('Business', '#7c3aed', payments.filter((r) => isBusiness(r) && r.supporter_tier !== 'all')),
    sliceOf('Whole team sponsor', '#f5b800', payments.filter((r) => r.supporter_tier === 'all')),
  ];
  const levelSlices: Slice[] = HMB_TIERS.map((t, i) =>
    sliceOf(`${t.label} ($${t.amount})`, ['#38bdf8', '#34d399', '#8b5cf6', '#f5b800'][i % 4], payments.filter((r) => r.supporter_tier === t.id))
  );
  const roleSlices: Slice[] = [
    sliceOf('Players', '#2563eb', [], paid.filter((r) => r.player_id)),
    sliceOf('Coaches', '#7c3aed', [], paid.filter((r) => r.coach_id)),
    sliceOf('Not assigned yet', '#f87171', [], unassigned),
  ];
  const methodSlices: Slice[] = ['Card', 'Check', 'Cash', 'Other'].map((m, i) =>
    sliceOf(m, ['#2563eb', '#f59e0b', '#16a34a', '#9ca3af'][i], payments.filter((r) => methodOf(r) === m))
  );
  const chartPeople = peopleList
    .map((x) => ({ ...x, isCoach: coaches.some((c) => c.id === x.id) }))
    .sort((x, y) => y.names.length - x.names.length || x.label.localeCompare(y.label, 'en', { numeric: true }));
  const maxNames = Math.max(1, ...chartPeople.map((x) => x.names.length));
  const dayKey = (iso: string) => new Date(iso).toLocaleDateString('en-CA');
  const dayTotals = new Map<string, { total: number; count: number }>();
  payments.forEach((r) => {
    const k = dayKey(r.created_at);
    const cur = dayTotals.get(k) ?? { total: 0, count: 0 };
    dayTotals.set(k, { total: cur.total + Number(r.amount), count: cur.count + 1 });
  });
  // Always at least two weeks on the axis, so a few orders do not look like one giant bar.
  const twoWeeksAgo = new Date(Date.now() - 13 * 86400000);
  const firstDay = new Date(Math.min(twoWeeksAgo.getTime(), ...payments.map((r) => new Date(r.created_at).getTime())));
  const days: { day: string; total: number; count: number }[] = [];
  for (let d = new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate()); d <= new Date(); d.setDate(d.getDate() + 1)) {
    const k = d.toLocaleDateString('en-CA');
    days.push({ day: k, total: dayTotals.get(k)?.total ?? 0, count: dayTotals.get(k)?.count ?? 0 });
  }
  const maxDay = Math.max(1, ...days.map((d) => d.total));
  const avgOrder = payments.length ? payments.reduce((sum, r) => sum + Number(r.amount), 0) / payments.length : 0;
  const avgShirts = payments.length ? payments.reduce((sum, r) => sum + r.shirts, 0) / payments.length : 0;
  const personFilterLabel = peopleList.find((x) => x.id === personFilter)?.label ?? '';
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-dark-steel via-steel-blue to-dark-steel p-6 text-white shadow-xl ring-1 ring-black/10">
        <div className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-yellow-400/10" aria-hidden="true" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-sport text-sm uppercase tracking-widest text-yellow-400">San Jose · Sled Nationals 2027</p>
            <h2 className="font-sport text-4xl leading-none tracking-wide">Have My Back</h2>
            <p className="mt-2 max-w-xl text-sm text-ice-blue">Names for the back of each player's and coach's shirt, and the money behind them.</p>
            {unfinished > 0 && (
              <p className="mt-2 text-xs text-ice-blue">
                {unfinished} unfinished {unfinished === 1 ? 'checkout' : 'checkouts'}: see the Unfinished filter below.
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={load} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-white/30 bg-white/10 px-4 py-2 font-semibold text-white hover:bg-white/20 disabled:opacity-60">
              <RefreshCw size={16} aria-hidden="true" />
              Refresh
            </button>
            <button onClick={() => { setError(''); setNotice(''); setOffline({ ...EMPTY_OFFLINE, receivedOn: today(), enteredBy: sessionStorage.getItem('wos-admin-email') || '' }); }} className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 font-semibold text-white shadow-lg hover:bg-red-500">
              <Plus size={16} aria-hidden="true" />
              Add a check or cash order
            </button>
            <button onClick={exportCsv} disabled={paid.length === 0} className="inline-flex items-center gap-2 rounded-lg bg-yellow-400 px-4 py-2 font-semibold text-dark-steel shadow-lg hover:bg-yellow-300 disabled:opacity-60">
              <Download size={16} aria-hidden="true" />
              Download shirt list
            </button>
          </div>
        </div>
        <dl className="relative mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            { label: 'Raised', value: loading ? '…' : money(raised), accent: 'border-yellow-400' },
            { label: 'Paid supporters', value: loading ? '…' : String(payments.length), note: `${paperForms} by check or cash`, accent: 'border-sky-300' },
            { label: 'Names to print', value: loading ? '…' : String(paid.length), accent: 'border-emerald-300' },
            { label: 'Players and coaches with no name yet', value: loading ? '…' : String(noSupporters), accent: 'border-red-400' },
          ].map((item) => (
            <div key={item.label} className={`rounded-xl border-l-4 ${item.accent} bg-white/10 p-4 backdrop-blur-sm`}>
              <dt className="text-xs font-semibold uppercase tracking-wide text-ice-blue">{item.label}</dt>
              <dd className="mt-1 font-sport text-4xl leading-none text-white">{item.value}</dd>
              {item.note && <dd className="mt-1 text-xs text-ice-blue">{item.note}</dd>}
            </div>
          ))}
        </dl>
      </section>

      {notice && <p role="status" className="rounded-lg bg-green-50 p-4 font-medium text-green-900">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-4 font-medium text-red-800">{error}</p>}

      {needPasscode && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!passcode.trim()) return;
            sessionStorage.setItem(PASSCODE_KEY, passcode.trim());
            setPasscode('');
            setNeedPasscode(false);
            setError('');
          }}
          className="flex flex-wrap items-end gap-3 rounded-lg border border-yellow-300 bg-yellow-50 p-4"
        >
          <div>
            <label htmlFor="hmba-passcode" className={labelClass}>Admin passcode, then save again</label>
            <input id="hmba-passcode" type="password" autoComplete="off" value={passcode} onChange={(e) => setPasscode(e.target.value)} className={inputClass} />
          </div>
          <button type="submit" className="rounded-lg bg-steel-blue px-4 py-2 font-semibold text-white hover:bg-dark-steel">
            Use this passcode
          </button>
        </form>
      )}

      {offline && (
        <form onSubmit={saveOffline} className="grid gap-4 rounded-2xl border-t-8 border-red-600 bg-white p-6 shadow-xl ring-1 ring-black/5 md:grid-cols-2">
          <h3 className="font-bold text-gray-900 md:col-span-2">Add a check or cash order</h3>
          <div>
            <label htmlFor="hmba-shirt" className={labelClass}>Name to print on the shirt</label>
            <input id="hmba-shirt" required maxLength={HMB_SHIRT_NAME_MAX} value={offline.shirtName} onChange={(e) => setOffline({ ...offline, shirtName: e.target.value })} className={inputClass} />
          </div>
          <div>
            <p className={labelClass}>
              {offline.tier === 'all' ? 'Player (not needed: goes on every shirt)' : 'Player or coach'}
            </p>
            <div className="space-y-2">
              {(offline.tier === 'all' ? [UNASSIGNED] : offline.playerIds).map((id, i) => (
                <div key={i} className="flex gap-2">
                  <select
                    aria-label={`Player or coach ${i + 1}`}
                    disabled={offline.tier === 'all'}
                    value={id}
                    onChange={(e) => setOffline({ ...offline, playerIds: offline.playerIds.map((v, j) => (j === i ? e.target.value : v)) })}
                    className={inputClass}
                  >
                    {playerOptions}
                  </select>
                  {offline.playerIds.length > 1 && offline.tier !== 'all' && (
                    <button
                      type="button"
                      aria-label="Remove this player"
                      onClick={() => {
                        const playerIds = offline.playerIds.filter((_, j) => j !== i);
                        setOffline({ ...offline, playerIds, amount: String((hmbTier(offline.tier)?.amount ?? 0) * playerIds.length) });
                      }}
                      className="rounded-lg border border-gray-300 px-3 text-gray-800 hover:bg-gray-50"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {offline.tier !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  const playerIds = [...offline.playerIds, UNASSIGNED];
                  setOffline({ ...offline, playerIds, amount: String((hmbTier(offline.tier)?.amount ?? 0) * playerIds.length) });
                }}
                className="mt-2 text-sm font-semibold text-steel-blue hover:underline"
              >
                + Add another player or coach (same name, one more shirt)
              </button>
            )}
          </div>
          <div>
            <label htmlFor="hmba-tier" className={labelClass}>Level</label>
            <select
              id="hmba-tier"
              value={offline.tier}
              onChange={(e) => {
                const tier = e.target.value as SupporterTier;
                setOffline({ ...offline, tier, amount: String((hmbTier(tier)?.amount ?? Number(offline.amount)) * (tier === 'all' ? 1 : offline.playerIds.length)) });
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
                <option>Check</option>
                <option>Cash</option>
                <option>Other</option>
              </select>
            </div>
          </div>
          {offline.paidBy === 'Check' && (
            <div>
              <label htmlFor="hmba-check" className={labelClass}>Check number</label>
              <input id="hmba-check" maxLength={30} value={offline.checkNumber} onChange={(e) => setOffline({ ...offline, checkNumber: e.target.value })} className={inputClass} />
            </div>
          )}
          <div>
            <label htmlFor="hmba-handed" className={labelClass}>Handed to (who has the money now)</label>
            <input id="hmba-handed" required maxLength={80} list="hmba-handed-list" value={offline.handedTo} onChange={(e) => setOffline({ ...offline, handedTo: e.target.value })} className={inputClass} />
            <datalist id="hmba-handed-list">
              {[...new Set(rows.map((r) => r.handed_to).filter(Boolean))].map((n) => <option key={n} value={n as string} />)}
            </datalist>
          </div>
          <div>
            <label htmlFor="hmba-by" className={labelClass}>Entered by (you)</label>
            <input id="hmba-by" required maxLength={120} value={offline.enteredBy} onChange={(e) => setOffline({ ...offline, enteredBy: e.target.value })} className={inputClass} />
          </div>
          <div>
            <label htmlFor="hmba-date" className={labelClass}>Date received</label>
            <input id="hmba-date" type="date" required max={today()} value={offline.receivedOn} onChange={(e) => setOffline({ ...offline, receivedOn: e.target.value })} className={inputClass} />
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
          <div className="space-y-1 md:col-span-2">
            <p className={labelClass}>Send the supporter a thank-you receipt</p>
            <label className="flex items-center gap-2 text-sm text-gray-900">
              <input type="checkbox" checked={offline.sendEmail} disabled={!offline.email.trim()} onChange={(e) => setOffline({ ...offline, sendEmail: e.target.checked })} />
              Email it{offline.email.trim() ? '' : ' (enter an email above)'}
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-900">
              <input type="checkbox" checked={offline.sendText} disabled={!offline.phone.trim()} onChange={(e) => setOffline({ ...offline, sendText: e.target.checked })} />
              Text it{offline.phone.trim() ? '' : ' (enter a phone above)'}
            </label>
            <p className="text-xs text-gray-600">Thanks them for having the player's back and helping send the team to San Jose.</p>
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


      {!loading && (
        <div className="grid gap-6 md:grid-cols-3">
          <section className="rounded-2xl bg-white p-5 shadow-lg ring-1 ring-black/5 md:col-span-2">
            <h3 className="mb-4 flex items-center gap-2 font-bold text-gray-900">
              <span className="h-5 w-1.5 rounded bg-yellow-400" aria-hidden="true" />
              By level
            </h3>
            <ul className="space-y-3">
              {byLevel.map(({ tier, count, total }) => (
                <li key={tier.id}>
                  <div className="mb-1 flex items-baseline justify-between text-sm">
                    <span className="font-semibold text-gray-900">
                      <span className={`${pill} ${TIER_PILL[tier.id] ?? ''} mr-2`}>${tier.amount}</span>
                      {tier.label}
                    </span>
                    <span className="text-gray-700"><strong className="text-gray-900">{count}</strong> {count === 1 ? 'supporter' : 'supporters'} · <strong className="text-gray-900">{money(total)}</strong></span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-gray-100">
                    <div className="h-full rounded-full bg-gradient-to-r from-steel-blue to-yellow-400" style={{ width: `${Math.max(count ? 4 : 0, (total / (Math.max(...byLevel.map((l) => l.total), 1))) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-gray-600">Money includes any extra gift added at checkout.</p>
          </section>
          <section className="rounded-2xl bg-white p-5 shadow-lg ring-1 ring-black/5">
            <h3 className="mb-4 flex items-center gap-2 font-bold text-gray-900">
              <span className="h-5 w-1.5 rounded bg-red-500" aria-hidden="true" />
              Checks and cash held by
            </h3>
            {heldBy.length === 0 ? (
              <p className="text-sm text-gray-600">No check or cash orders yet.</p>
            ) : (
              <ul className="space-y-2">
                {heldBy.map(([who, total]) => (
                  <li key={who} className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2 text-sm">
                    <span className="font-semibold text-gray-900">{who}</span>
                    <span className="font-bold text-gray-900">{money(total)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {!loading && paid.length > 0 && (
        <div className="space-y-6">
          <h3 className="flex items-center gap-2 font-sport text-2xl tracking-wide text-gray-900">
            <span className="h-6 w-1.5 rounded bg-steel-blue" aria-hidden="true" />
            Insights
          </h3>
          <section className="overflow-hidden rounded-2xl bg-white shadow-lg ring-1 ring-black/5">
            <div className="bg-gradient-to-r from-orange-500 to-yellow-400 px-5 py-3">
              <h3 className="font-sport text-2xl tracking-wide text-white drop-shadow">🔥 Trending this week</h3>
            </div>
            <div className="grid gap-6 p-5 lg:grid-cols-3">
              <div className="lg:col-span-2">
                {hot.length === 0 ? (
                  <p className="text-sm text-gray-700">No new names in the last 7 days.</p>
                ) : (
                  <ol className="space-y-2">
                    {hot.map((x, i) => {
                      const delta = x.g.week - x.g.prevWeek;
                      return (
                        <li key={x.id}>
                          <button onClick={() => { setPersonDetail(x.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="grid w-full grid-cols-[2rem_1fr_auto] items-center gap-3 rounded-lg px-1 py-1 text-left hover:bg-orange-50">
                            <span className={`flex h-8 w-8 items-center justify-center rounded-full font-sport text-lg text-white ${x.g.trending ? 'bg-orange-500' : 'bg-gray-400'}`}>{i + 1}</span>
                            <span className="min-w-0">
                              <span className="block truncate font-semibold text-gray-900">
                                {x.label} {x.g.trending && <span title="Trending">🔥</span>} {x.g.badge && <span title={x.g.badge.label}>{x.g.badge.emoji}</span>}
                              </span>
                              <span className="mt-1 block h-2.5 overflow-hidden rounded-full bg-orange-100">
                                <span className="block h-full rounded-full bg-gradient-to-r from-orange-500 to-yellow-400" style={{ width: `${(x.g.week / topWeek) * 100}%` }} />
                              </span>
                            </span>
                            <span className="text-right text-sm">
                              <strong className="text-gray-900">+{x.g.week}</strong> <span className="text-gray-700">this week</span>
                              <span className={`block text-xs font-semibold ${delta > 0 ? 'text-green-700' : delta < 0 ? 'text-red-700' : 'text-gray-600'}`}>
                                {delta > 0 ? `▲ ${delta} vs last week` : delta < 0 ? `▼ ${-delta} vs last week` : 'same as last week'}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                )}
                {nearMilestone.length > 0 && (
                  <div className="mt-5">
                    <h4 className="mb-2 text-sm font-bold text-gray-900">So close to a badge</h4>
                    <ul className="flex flex-wrap gap-2">
                      {nearMilestone.map((x) => (
                        <li key={x.id} className="rounded-full bg-yellow-100 px-3 py-1 text-xs font-semibold text-yellow-900">
                          {x.label}: {x.g.toNext} more for {x.g.next?.emoji} {x.g.next?.label}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <p className="mt-4 text-xs text-gray-600">
                  Badges: {MILESTONES.map((m) => `${m.emoji} ${m.label} (${m.at}+)`).join(' · ')}. Trending = the top 3 with 2 or more new names in 7 days. Same rules as the public page.
                </p>
              </div>
              <div>
                <h4 className="mb-2 text-sm font-bold text-gray-900">Latest names</h4>
                <ul className="space-y-1.5">
                  {recent.map((r) => (
                    <li key={r.id} className="rounded-lg bg-gray-50 px-3 py-2 text-sm">
                      <span className="font-semibold text-gray-900">{r.shirt_name}</span>
                      <span className="text-gray-700"> → {playerLabel(r)}</span>
                      <span className="block text-xs text-gray-600">{money(r.share)} · {new Date(r.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <Split title="Personal vs business" slices={audienceSlices} note="Business = the Business level or a company name on the order. Whole team = the $500 level." />
            <Split title="Level mix" slices={levelSlices} />
            <Split title="Players vs coaches" slices={roleSlices} note="Counts are shirts (names to print). Money is each order split evenly across its shirts." />
            <Split title="How people paid" slices={methodSlices} />
          </div>

          <section className="rounded-2xl bg-white p-5 shadow-lg ring-1 ring-black/5">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-bold text-gray-900">Names per player and coach</h3>
              <p className="text-xs text-gray-600">Click a bar to dig in. Red = no name yet.</p>
            </div>
            <ul className="space-y-1.5">
              {chartPeople.map((x) => (
                <li key={x.id}>
                  <button
                    onClick={() => { setPersonDetail(x.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                    className="group grid w-full grid-cols-[10rem_1fr_3rem] items-center gap-3 rounded-md px-1 py-0.5 text-left text-sm hover:bg-blue-50"
                  >
                    <span className="truncate font-medium text-gray-900 group-hover:text-steel-blue">{x.label}</span>
                    <span className="h-4 overflow-hidden rounded-full bg-gray-100">
                      <span
                        className={`block h-full rounded-full ${x.names.length === 0 ? 'bg-red-300' : x.isCoach ? 'bg-violet-500' : 'bg-gradient-to-r from-steel-blue to-sky-400'}`}
                        style={{ width: `${x.names.length === 0 ? 2 : (x.names.length / maxNames) * 100}%` }}
                      />
                    </span>
                    <span className="text-right font-bold text-gray-900">{x.names.length}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex flex-wrap gap-4 text-xs text-gray-700">
              <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-steel-blue" aria-hidden="true" />Player</span>
              <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-violet-500" aria-hidden="true" />Coach</span>
              <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-red-300" aria-hidden="true" />No name yet</span>
            </p>
          </section>

          <section className="rounded-2xl bg-white p-5 shadow-lg ring-1 ring-black/5">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-bold text-gray-900">Money by day</h3>
              <p className="text-xs text-gray-600">
                Average order {money(avgOrder)} · {avgShirts.toFixed(1)} shirts per order
              </p>
            </div>
            <div className="flex h-40 items-end gap-1" role="img" aria-label="Money raised each day">
              {days.map((d) => (
                <div key={d.day} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${d.day}: ${money(d.total)} from ${d.count} ${d.count === 1 ? 'order' : 'orders'}`}>
                  <span className="mb-1 text-[10px] font-semibold text-gray-700">{d.total > 0 ? money(d.total) : ''}</span>
                  <div className="w-full max-w-[3rem] rounded-t bg-gradient-to-t from-steel-blue to-yellow-400" style={{ height: `${d.total > 0 ? Math.max(4, (d.total / maxDay) * 100) : 0}%` }} />
                </div>
              ))}
            </div>
            <div className="mt-1 flex gap-1 text-[10px] text-gray-600">
              {days.map((d, i) => (
                <span key={d.day} className="min-w-0 flex-1 truncate text-center">{i % Math.ceil(days.length / 8) === 0 ? d.day.slice(5) : ''}</span>
              ))}
            </div>
          </section>
        </div>
      )}

      {unassigned.length > 0 && (
        <p className="rounded-lg bg-yellow-50 p-4 font-medium text-yellow-900">
          {unassigned.length} {unassigned.length === 1 ? 'name is' : 'names are'} for "wherever it is needed most".
          Give each one a player in the table below before the shirts are printed.
        </p>
      )}

      {personDetail && renderPerson(personDetail)}

      <div className="rounded-2xl bg-white p-5 shadow-lg ring-1 ring-black/5">
        <div role="tablist" aria-label="Have My Back views" className="mb-4 inline-flex flex-wrap gap-1 rounded-xl bg-gray-100 p-1">
          {([
            ['orders', 'Orders', 'One line per payment'],
            ['shirts', 'Shirts', 'One line per name to print (edit here)'],
            ['people', 'Players and coaches', 'Who has how many names'],
          ] as const).map(([id, label, hint]) => (
            <button
              key={id}
              role="tab"
              aria-selected={view === id}
              title={hint}
              onClick={() => { setView(id); setSort(DEFAULT_SORT[id]); setDetailId(null); }}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${view === id ? 'bg-dark-steel text-white shadow' : 'text-gray-700 hover:bg-white'}`}
            >
              {label}
            </button>
          ))}
        </div>
        {view !== 'people' && (
          <div className="grid gap-3 md:grid-cols-5">
            <div className="md:col-span-2">
              <label htmlFor="hmb-search" className={labelClass}>Search</label>
              <input id="hmb-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, shirt name, email, phone, player, check number" className={inputClass} />
            </div>
            <div>
              <label htmlFor="hmb-status" className={labelClass}>Status</label>
              <select id="hmb-status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className={inputClass}>
                <option value="paid">Paid</option>
                <option value="unfinished">Unfinished checkouts</option>
                <option value="all">All</option>
              </select>
            </div>
            <div>
              <label htmlFor="hmb-level" className={labelClass}>Level</label>
              <select id="hmb-level" value={tierFilter} onChange={(e) => setTierFilter(e.target.value)} className={inputClass}>
                <option value="">All levels</option>
                {HMB_TIERS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="hmb-method" className={labelClass}>Paid by</label>
              <select id="hmb-method" value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)} className={inputClass}>
                <option value="">Any</option>
                <option>Card</option>
                <option>Check</option>
                <option>Cash</option>
              </select>
            </div>
          </div>
        )}
        {view !== 'people' && (
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-800">
            <span>
              Showing <strong>{view === 'orders' ? orders.length : shownShirts.length}</strong> {view === 'orders' ? 'orders' : 'shirts'}
              {' · '}<strong>{money(filteredMoney)}</strong> paid
            </span>
            {personFilter && (
              <span className="inline-flex items-center gap-1 rounded-full bg-yellow-100 px-3 py-1 text-yellow-900">
                Only {personFilterLabel}
                <button onClick={() => setPersonFilter('')} aria-label="Clear player filter"><X size={14} aria-hidden="true" /></button>
              </span>
            )}
            {(search || tierFilter || methodFilter || personFilter || status !== 'paid') && (
              <button onClick={() => { setSearch(''); setTierFilter(''); setMethodFilter(''); setPersonFilter(''); setStatus('paid'); }} className="font-semibold text-steel-blue hover:underline">
                Clear filters
              </button>
            )}
          </p>
        )}
      </div>

      {view === 'orders' && (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-lg ring-1 ring-black/5">
          <table className="w-full text-left text-sm">
            <thead className="bg-dark-steel text-white">
              <tr>
                <SortTh label="Date" k="date" sort={sort} onSort={onSort} />
                <SortTh label="Supporter" k="supporter" sort={sort} onSort={onSort} />
                <SortTh label="Name on shirt" k="shirt" sort={sort} onSort={onSort} />
                <th className="px-4 py-3 font-semibold">Backing</th>
                <SortTh label="Level" k="level" sort={sort} onSort={onSort} />
                <SortTh label="Amount" k="amount" sort={sort} onSort={onSort} />
                <SortTh label="Paid by" k="method" sort={sort} onSort={onSort} />
                <SortTh label="Handed to" k="handed" sort={sort} onSort={onSort} />
                <th className="px-4 py-3 font-semibold">Receipt</th>
                <th className="px-4 py-3"><span className="sr-only">Details</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 [&>tr:hover]:bg-blue-50/70">
              {orders.length === 0 && !loading && (
                <tr><td colSpan={10} className="px-4 py-8 text-center text-gray-700">No orders match.</td></tr>
              )}
              {orders.map((o) => {
                const r = o[0];
                const open = detailId === r.donation_id;
                return (
                  <Fragment key={r.donation_id}>
                    <tr className={`${open ? 'bg-blue-50' : ''} ${r.payment_status !== 'succeeded' ? 'text-gray-500' : ''}`}>
                      <td className="whitespace-nowrap px-4 py-3 text-gray-800">{new Date(r.created_at).toLocaleDateString('en-US')}</td>
                      <td className="px-4 py-3 text-gray-900">
                        {r.donor_name}
                        <span className="block text-xs text-gray-600">{[r.donor_email, r.donor_phone].filter(Boolean).join(' · ')}</span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-gray-900">{r.shirt_name}</td>
                      <td className="px-4 py-3 text-gray-800">
                        {r.supporter_tier === 'all' ? 'Every player and coach' : o.length === 1 ? (
                          (r.player_id || r.coach_id) ? (
                            <button onClick={() => { setPersonDetail((r.player_id || r.coach_id) as string); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="text-left text-steel-blue underline-offset-2 hover:underline">
                              {playerLabel(r)}
                            </button>
                          ) : playerLabel(r)
                        ) : `${o.length} shirts`}
                      </td>
                      <td className="px-4 py-3">
                        {r.supporter_tier && <span className={`${pill} ${TIER_PILL[r.supporter_tier] ?? ''}`}>{hmbTier(r.supporter_tier)?.label.replace(' Supporter', '')}</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-bold text-gray-900">
                        {money(r.amount)}
                        {r.payment_status !== 'succeeded' && <span className="block text-xs text-red-700">{r.payment_status === 'pending' ? 'Unfinished' : r.payment_status}</span>}
                      </td>
                      <td className="px-4 py-3 text-gray-800">
                        <span className={`${pill} ${METHOD_PILL[methodOf(r)]}`}>{methodOf(r)}</span>
                        {checkNo(r) && <span className="mt-0.5 block text-xs text-gray-600">#{checkNo(r)}</span>}
                      </td>
                      <td className="px-4 py-3 text-gray-800">{r.stripe_payment_intent_id ? '' : r.handed_to || <span className="text-red-700">Not recorded</span>}</td>
                      <td className="px-4 py-3 text-xs text-gray-700">
                        {r.stripe_payment_intent_id || r.receipt_emailed_at ? 'Email ✓' : 'Email –'}
                        <br />
                        {r.receipt_texted_at ? 'Text ✓' : 'Text –'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => { setNotice(''); setDetailId(open ? null : r.donation_id); }}
                          aria-label={`${open ? 'Hide' : 'Show'} details for ${r.shirt_name}`}
                          aria-expanded={open}
                          className="rounded-md border border-gray-300 p-2 text-gray-800 hover:bg-gray-50"
                        >
                          <FileText size={16} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                    {open && (
                      <tr><td colSpan={10} className="bg-gray-50 px-4 py-4">{renderDetail(r.donation_id)}</td></tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {view === 'shirts' && (
      <div className="overflow-x-auto rounded-2xl bg-white shadow-lg ring-1 ring-black/5">
        <table className="w-full text-left text-sm">
          <thead className="bg-dark-steel text-white">
            <tr>
              <SortTh label="Name on shirt" k="shirt" sort={sort} onSort={onSort} />
              <SortTh label="Player or coach" k="person" sort={sort} onSort={onSort} />
              <SortTh label="Level" k="level" sort={sort} onSort={onSort} />
              <SortTh label="Paid" k="paid" sort={sort} onSort={onSort} />
              <SortTh label="Supporter" k="supporter" sort={sort} onSort={onSort} />
              <SortTh label="Date" k="date" sort={sort} onSort={onSort} />
              <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 [&>tr:hover]:bg-blue-50/70">
            {shownShirts.length === 0 && !loading && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-gray-700">No shirts match.</td>
              </tr>
            )}
            {shownShirts.map((r) => {
              const isEditing = editing?.id === r.id;
              return (
                <Fragment key={r.id}>
                <tr className={!r.player_id && !r.coach_id ? 'bg-yellow-50' : undefined}>
                  <td className="px-4 py-3 font-semibold text-gray-900">
                    {isEditing ? (
                      <input aria-label="Name on shirt" maxLength={HMB_SHIRT_NAME_MAX} value={editing.shirtName} onChange={(e) => setEditing({ ...editing, shirtName: e.target.value })} className={inputClass} />
                    ) : (
                      r.shirt_name
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-900">
                    {isEditing ? (
                      <select aria-label="Player or coach" value={editing.playerId} onChange={(e) => setEditing({ ...editing, playerId: e.target.value })} className={inputClass}>
                        {playerOptions}
                      </select>
                    ) : (r.player_id || r.coach_id) ? (
                      <button onClick={() => { setPersonDetail((r.player_id || r.coach_id) as string); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="text-left text-steel-blue underline-offset-2 hover:underline">
                        {playerLabel(r)}
                      </button>
                    ) : (
                      playerLabel(r)
                    )}
                  </td>
                  <td className="px-4 py-3">{r.supporter_tier && <span className={`${pill} ${TIER_PILL[r.supporter_tier] ?? ''}`}>{hmbTier(r.supporter_tier)?.label.replace(' Supporter', '')}</span>}</td>
                  <td className="px-4 py-3 text-gray-800">
                    {money(r.share)}
                    {r.shirts > 1 && <span className="block text-xs text-gray-600">of {money(r.amount)} for {r.shirts} shirts</span>}
                    <span className="block text-xs text-gray-600">{r.stripe_payment_intent_id ? 'Card' : r.message?.replace('Paper form, paid by ', '') || 'Paper form'}</span>
                    {r.handed_to && <span className="block text-xs text-gray-600">Handed to {r.handed_to}</span>}
                    {r.entered_by && <span className="block text-xs text-gray-600">Entered by {r.entered_by}{r.entered_at ? ` on ${new Date(r.entered_at).toLocaleDateString('en-US')}` : ''}</span>}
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
                      <span className="inline-flex gap-1">
                      <button
                        onClick={() => { setNotice(''); setDetailId(detailId === r.donation_id ? null : r.donation_id); }}
                        aria-label={`Details for ${r.shirt_name}`}
                        className="rounded-md border border-gray-300 p-2 text-gray-800 hover:bg-gray-50"
                      >
                        <FileText size={16} aria-hidden="true" />
                      </button>
                      <button
                        onClick={() => { setError(''); setEditing({ id: r.id, shirtName: r.shirt_name ?? '', playerId: r.player_id ?? r.coach_id ?? UNASSIGNED }); }}
                        aria-label={`Edit ${r.shirt_name}`}
                        className="rounded-md border border-gray-300 p-2 text-gray-800 hover:bg-gray-50"
                      >
                        <Pencil size={16} aria-hidden="true" />
                      </button>
                      </span>
                    )}
                  </td>
                </tr>
                {detailId === r.donation_id && (
                  <tr><td colSpan={7} className="bg-gray-50 px-4 py-4">{renderDetail(r.donation_id)}</td></tr>
                )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      )}

      {view === 'people' && (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-lg ring-1 ring-black/5">
          <table className="w-full text-left text-sm">
            <thead className="bg-dark-steel text-white">
              <tr>
                <SortTh label="Player or coach" k="name" sort={sort} onSort={onSort} />
                <SortTh label="Names" k="names" sort={sort} onSort={onSort} />
                <SortTh label="Money" k="money" sort={sort} onSort={onSort} />
                <SortTh label="This week" k="week" sort={sort} onSort={onSort} />
                <th className="px-4 py-3 font-semibold">Badge</th>
                <th className="px-4 py-3 font-semibold">Names on the shirt</th>
                <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 [&>tr:hover]:bg-blue-50/70">
              {people.map((person) => (
                <tr key={person.id} className={person.names.length === 0 ? 'bg-yellow-50' : undefined}>
                  <td className="px-4 py-3 font-semibold">
                    <button onClick={() => { setPersonDetail(person.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="text-left text-steel-blue underline-offset-2 hover:underline">
                      {person.label}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-gray-900">{person.names.length}</td>
                  <td className="px-4 py-3 text-gray-900">{money(person.money)}</td>
                  <td className="px-4 py-3 text-gray-900">
                    {(game.byPerson[person.id]?.week ?? 0) > 0 ? `+${game.byPerson[person.id].week}` : '–'}
                    {game.byPerson[person.id]?.trending && <span title="Trending"> 🔥</span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-gray-800">
                    {game.byPerson[person.id]?.badge ? `${game.byPerson[person.id].badge?.emoji} ${game.byPerson[person.id].badge?.label}` : '–'}
                  </td>
                  <td className="px-4 py-3 text-gray-800">{person.names.map((r) => r.shirt_name).join(' · ') || <span className="text-gray-500">No names yet</span>}</td>
                  <td className="px-4 py-3 text-right">
                    <span className="inline-flex gap-1">
                      <button
                        disabled={person.names.length === 0}
                        onClick={() => { setPersonFilter(person.id); setView('orders'); setSort(DEFAULT_SORT.orders); setDetailId(null); }}
                        className="rounded-md border border-gray-300 px-2 py-1 text-xs font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-40"
                      >
                        View orders
                      </button>
                      <button onClick={() => copyLink(person.id, person.path)} className="inline-flex items-center gap-1 rounded-md border border-gray-300 px-2 py-1 text-xs font-semibold text-gray-800 hover:bg-gray-50">
                        {copied === person.id ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                        {copied === person.id ? 'Copied' : 'Copy sign-up link'}
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

    </div>
  );
};

export default HaveMyBackAdmin;
