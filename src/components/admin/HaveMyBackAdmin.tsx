import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Check, Download, FileText, Mail, MessageSquare, Pencil, Plus, RefreshCw, Search, X } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { getTeamCoaches, getTeamPlayers } from '../../utils/teamQueries';
import { useDonationGoals } from '../../hooks/useDonationGoals';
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
import { OverviewBand, PersonCard, PersonDrawer, type OverviewNumbers } from './HaveMyBackPeople';
import { UNASSIGNED_ID, downloadCsv, money, statsFor, type HmbPerson, type HmbRow as Row } from './haveMyBackShared';

// Have My Back admin: the shirt list. Each payment is a `donations` row tagged
// HMB_EVENT_TAG, and each shirt its name goes on is a `have_my_back_backings`
// row (a player, a coach, or nobody yet). The page opens on a campaign band and
// a card per player and coach; clicking a card opens the drawer with that
// person's supporters (HaveMyBackPeople.tsx, deep link ?player=<id>). Below is
// one line per shirt for the printer and for edits. Online sales arrive paid
// through Stripe; the paper form on the flyer (cash or check) is typed in here
// so the printer gets one complete list.
//
// Reads straight from the browser, the way the Donations screen does. Saves
// go through the admin-have-my-back function, which asks for the admin
// passcode. Colours are inherited from the admin <main>.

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

const playerName = (p: PlayerWithTeams) => `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.name;
const coachName = (c: CoachWithTeams) => `Coach ${`${c.first_name || ''} ${c.last_name || ''}`.trim() || c.name}`;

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
  // The drawer: ?player=<id> in the address opens it (works for coaches too).
  const [openId, setOpenId] = useState<string | null>(() => new URLSearchParams(window.location.search).get('player'));
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'raised' | 'fewest' | 'name'>('raised');
  const [filter, setFilter] = useState<'all' | 'players' | 'coaches' | 'none'>('all');
  const { activeGoal } = useDonationGoals();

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

  // Campaign totals for the header band.
  const campaign = activeGoal?.goal_type === 'campaign' ? activeGoal : null;
  const people: HmbPerson[] = useMemo(
    () => [
      ...players.map((p) => ({
        id: p.id,
        kind: 'player' as const,
        name: playerName(p),
        firstName: p.first_name || p.name,
        lastName: p.last_name || '',
        number: p.jersey_number || undefined,
        detail: p.position || undefined,
        imageUrl: p.image_url,
        path: hmbPlayerLink(p.id),
      })),
      ...coaches.map((c) => ({
        id: c.id,
        kind: 'coach' as const,
        name: coachName(c),
        firstName: c.first_name || c.name,
        lastName: c.last_name || '',
        detail: c.role || undefined,
        imageUrl: c.image_url,
        path: hmbCoachLink(c.id),
      })),
    ],
    [players, coaches]
  );
  const stats = useMemo(
    () => people.map((person) => statsFor(person, paid.filter((r) => (person.kind === 'player' ? r.player_id : r.coach_id) === person.id))),
    [people, paid]
  );
  // Each person's share of the goal: the campaign goal split evenly.
  const shareOfGoal = campaign && people.length ? campaign.target_amount / people.length : null;
  const unassignedStats = useMemo(
    () => statsFor({ id: UNASSIGNED_ID, kind: 'player', name: 'Needs a player', firstName: '!', lastName: '' }, unassigned),
    [unassigned]
  );
  const overview: OverviewNumbers = useMemo(() => {
    const total = payments.reduce((sum, r) => sum + Number(r.amount), 0);
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const recent = payments.filter((r) => new Date(r.created_at).getTime() >= weekAgo);
    return {
      raised: paid.reduce((sum, r) => sum + r.share, 0),
      goal: campaign ? campaign.target_amount : null,
      goalName: campaign?.goal_name ?? null,
      supporters: payments.length,
      names: paid.length,
      playersBacked: stats.filter((x) => x.rows.length > 0).length,
      peopleTotal: people.length,
      average: payments.length ? total / payments.length : 0,
      last7: recent.reduce((sum, r) => sum + Number(r.amount), 0),
      last7Count: recent.length,
      card: payments.filter((r) => r.stripe_payment_intent_id).length,
      paper: payments.filter((r) => !r.stripe_payment_intent_id).length,
      unfinished,
    };
  }, [paid, payments, stats, people.length, campaign, unfinished]);
  const visibleStats = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stats
      .filter((x) => (filter === 'players' ? x.person.kind === 'player' : filter === 'coaches' ? x.person.kind === 'coach' : filter === 'none' ? x.rows.length === 0 : true))
      .filter((x) => !q || `${x.person.name} ${x.person.number ?? ''} ${x.person.detail ?? ''}`.toLowerCase().includes(q))
      .sort((a, b) =>
        sort === 'name'
          ? a.person.name.localeCompare(b.person.name, 'en', { numeric: true })
          : sort === 'fewest'
            ? a.supporters - b.supporters || a.person.name.localeCompare(b.person.name)
            : b.raised - a.raised || a.person.name.localeCompare(b.person.name)
      );
  }, [stats, search, sort, filter]);
  const openStats = openId === UNASSIGNED_ID ? unassignedStats : stats.find((x) => x.person.id === openId) ?? null;

  const openPerson = (id: string | null) => {
    setOpenId(id);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set('player', id);
    else url.searchParams.delete('player');
    window.history.replaceState(null, '', url);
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
    downloadCsv('have-my-back-shirt-list.csv', [
      ['Player or coach', 'Name on shirt', 'Level', 'Amount', 'Supporter', 'Email', 'Phone', 'Paid by', 'Handed to', 'Entered by', 'Date'],
      ...sorted.map((r) => [
        playerLabel(r),
        r.shirt_name ?? '',
        hmbTier(r.supporter_tier)?.label ?? '',
        r.share.toFixed(2),
        r.donor_name,
        r.donor_email,
        r.donor_phone ?? '',
        r.stripe_payment_intent_id ? 'Card (website)' : r.message || 'Paper form',
        r.handed_to ?? '',
        r.entered_by ?? '',
        new Date(r.created_at).toLocaleDateString('en-US'),
      ]),
    ]);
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

  const renderOrder = (donationId: string, onClose?: () => void) => {

        const shirts = rows.filter((r) => r.donation_id === donationId);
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
          <div className="rounded-xl border-2 border-steel-blue bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-3 flex items-start justify-between gap-3">
              <h3 className="flex items-center gap-2 font-bold text-gray-900">
                <FileText size={18} aria-hidden="true" /> Order details
              </h3>
              {onClose && (
                <button onClick={onClose} aria-label="Close order details" className="rounded-md border border-gray-300 p-1.5 text-gray-800 hover:bg-gray-50">
                  <X size={16} aria-hidden="true" />
                </button>
              )}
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

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <OverviewBand
        n={overview}
        loading={loading}
        actions={
          <>
            <button onClick={load} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-white/50 px-4 py-2 font-semibold text-white hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60">
              <RefreshCw size={16} aria-hidden="true" />
              Refresh
            </button>
            <button onClick={() => { setError(''); setNotice(''); setOffline({ ...EMPTY_OFFLINE, receivedOn: today(), enteredBy: sessionStorage.getItem('wos-admin-email') || '' }); }} className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 font-semibold text-dark-steel hover:bg-ice-blue focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
              <Plus size={16} aria-hidden="true" />
              Add a check or cash order
            </button>
            <button onClick={exportCsv} disabled={paid.length === 0} className="inline-flex items-center gap-2 rounded-lg border border-white/50 px-4 py-2 font-semibold text-white hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60">
              <Download size={16} aria-hidden="true" />
              Download shirt list
            </button>
          </>
        }
      />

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
        <form onSubmit={saveOffline} className="grid gap-4 rounded-xl bg-white p-5 shadow-sm md:grid-cols-2">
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

      {detailId && renderOrder(detailId, () => setDetailId(null))}

      {unassigned.length > 0 && (
        <p className="rounded-lg bg-yellow-50 p-4 font-medium text-yellow-900">
          {unassigned.length} {unassigned.length === 1 ? 'name is' : 'names are'} for "wherever it is needed most".
          Give each one a player in the table below before the shirts are printed.
        </p>
      )}

      <section aria-labelledby="hmb-people-title" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 id="hmb-people-title" className="text-xl font-bold text-gray-900">Players and coaches</h3>
            <p className="text-sm text-gray-700">
              Click a card to see who is backing them. {shareOfGoal ? `Each bar is a ${money(shareOfGoal)} share of the ${money(campaign!.target_amount)} goal.` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
              <input type="search" aria-label="Search players and coaches" placeholder="Search name or number" value={search} onChange={(e) => setSearch(e.target.value)} className={`${inputClass} !w-52 pl-9`} />
            </div>
            <select aria-label="Show" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className={`${inputClass} !w-auto`}>
              <option value="all">Everyone</option>
              <option value="players">Players</option>
              <option value="coaches">Coaches</option>
              <option value="none">No supporters yet</option>
            </select>
            <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className={`${inputClass} !w-auto`}>
              <option value="raised">Most raised</option>
              <option value="fewest">Fewest supporters</option>
              <option value="name">Name</option>
            </select>
          </div>
        </div>
        {unassigned.length > 0 && (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <PersonCard s={unassignedStats} goal={null} onOpen={() => openPerson(UNASSIGNED_ID)} />
          </ul>
        )}
        {loading ? (
          <p className="rounded-xl bg-white p-8 text-center text-gray-700 shadow-sm">Loading</p>
        ) : visibleStats.length === 0 ? (
          <p className="rounded-xl bg-white p-8 text-center text-gray-700 shadow-sm">No one matches that.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleStats.map((x) => (
              <PersonCard key={x.person.id} s={x} goal={shareOfGoal} onOpen={() => openPerson(x.person.id)} />
            ))}
          </ul>
        )}
      </section>

      {!loading && (
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-xl font-bold text-gray-900">Money by level</h3>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { label: 'Raised', value: money(raised) },
              { label: 'Paid supporters', value: String(payments.length), note: `${paperForms} by paper form` },
              { label: 'Names to print', value: String(paid.length) },
              { label: 'Players and coaches with no supporter yet', value: String(noSupporters) },
            ].map((item) => (
              <div key={item.label} className="rounded-lg bg-gray-50 p-3">
                <dt className="text-sm text-gray-700">{item.label}</dt>
                <dd className="text-2xl font-bold text-gray-900">{item.value}</dd>
                {item.note && <dd className="text-xs text-gray-600">{item.note}</dd>}
              </div>
            ))}
          </dl>
          <table className="mt-4 w-full text-left text-sm">
            <thead>
              <tr className="border-b border-gray-200 text-gray-700">
                <th className="py-2 font-semibold">Level</th>
                <th className="py-2 text-right font-semibold">Supporters</th>
                <th className="py-2 text-right font-semibold">Money</th>
              </tr>
            </thead>
            <tbody>
              {byLevel.map(({ tier, count, total }) => (
                <tr key={tier.id} className="border-b border-gray-100 text-gray-900">
                  <td className="py-2">{tier.label} (${tier.amount})</td>
                  <td className="py-2 text-right">{count}</td>
                  <td className="py-2 text-right">{money(total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {heldBy.length > 0 && (
            <p className="mt-3 text-sm text-gray-800">
              <span className="font-semibold">Cash and checks held by:</span>{' '}
              {heldBy.map(([who, total]) => `${who} ${money(total)}`).join(' · ')}
            </p>
          )}
          <p className="mt-2 text-xs text-gray-600">Money includes any extra gift added at checkout.</p>
        </div>
      )}

      <section aria-labelledby="hmb-list-title">
      <h3 id="hmb-list-title" className="mb-2 text-xl font-bold text-gray-900">Shirt list</h3>
      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-gray-800">
            <tr>
              <th className="px-4 py-3 font-semibold">Name on shirt</th>
              <th className="px-4 py-3 font-semibold">Player or coach</th>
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
                <tr key={r.id} id={`shirt-row-${r.id}`} className={!r.player_id && !r.coach_id ? 'bg-yellow-50' : undefined}>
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
                    ) : (
                      playerLabel(r)
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-800">{hmbTier(r.supporter_tier)?.label.replace(' Supporter', '') ?? ''}</td>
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
                        onClick={() => { setNotice(''); setDetailId(r.donation_id); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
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
              );
            })}
          </tbody>
        </table>
      </div>
      </section>
      <AnimatePresence>
        {openStats && (
          <PersonDrawer
            key={openStats.person.id}
            s={openStats}
            goal={openStats.person.id === UNASSIGNED_ID ? null : shareOfGoal}
            copied={copied === openStats.person.id}
            busy={busy}
            onCopy={() => openStats.person.path && copyLink(openStats.person.id, openStats.person.path)}
            onClose={() => openPerson(null)}
            onEdit={(r) => {
              openPerson(null);
              setError('');
              setEditing({ id: r.id, shirtName: r.shirt_name ?? '', playerId: r.player_id ?? r.coach_id ?? UNASSIGNED });
              setTimeout(() => document.getElementById(`shirt-row-${r.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 350);
            }}
            renderOrder={(id) => renderOrder(id)}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

export default HaveMyBackAdmin;
