import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, Check, ChevronRight, Copy, Download, EyeOff, FileText, Pencil, Search, Shirt, X } from 'lucide-react';
import { getAvatarUrl, generateAvatarUrl } from '../../utils/avatar';
import { hmbTier } from '../../data/haveMyBack';
import {
  UNASSIGNED_ID,
  downloadCsv,
  money,
  payMethod,
  shortDate,
  type HmbPerson,
  type HmbRow,
  type PersonStats,
} from './haveMyBackShared';

// Have My Back admin: the header band, the player cards and the supporter
// drawer. All data comes from HaveMyBackAdmin (admin-only reads); nothing here
// is reachable from a public route.

const fieldClass =
  'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder-gray-500 focus:border-steel-blue focus:outline-none focus:ring-2 focus:ring-steel-blue';

/* ------------------------------------------------------------------ */
/* Header band                                                         */
/* ------------------------------------------------------------------ */

export interface OverviewNumbers {
  raised: number;
  goal: number | null;
  goalName: string | null;
  supporters: number;
  names: number;
  playersBacked: number;
  peopleTotal: number;
  average: number;
  last7: number;
  last7Count: number;
  card: number;
  paper: number;
  unfinished: number;
}

export function OverviewBand({ n, loading, actions }: { n: OverviewNumbers; loading: boolean; actions: ReactNode }) {
  const reduce = useReducedMotion();
  const pct = n.goal ? Math.min(100, (n.raised / n.goal) * 100) : 0;
  const tiles = [
    { label: 'Supporters', value: String(n.supporters), note: `${n.names} ${n.names === 1 ? 'shirt name' : 'shirt names'}` },
    { label: 'Players & coaches backed', value: `${n.playersBacked} of ${n.peopleTotal}`, note: `${n.peopleTotal - n.playersBacked} still waiting` },
    { label: 'Average gift', value: money(n.average), note: 'per supporter' },
    { label: 'Last 7 days', value: money(n.last7), note: `${n.last7Count} ${n.last7Count === 1 ? 'gift' : 'gifts'}` },
    { label: 'Card vs paper', value: `${n.card} / ${n.paper}`, note: 'website card / paper form' },
  ];
  return (
    <section aria-label="Campaign totals" className="overflow-hidden rounded-2xl bg-gradient-to-br from-dark-steel via-steel-blue to-dark-steel text-white shadow-lg">
      <div className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
        <div className="min-w-0">
          <p className="text-sm font-semibold uppercase tracking-wide text-ice-blue">Have My Back for Nationals</p>
          <p className="mt-1 text-4xl font-bold sm:text-5xl" aria-live="polite">
            {loading ? 'Loading' : money(n.raised)}
            {!loading && <span className="ml-2 text-lg font-medium text-ice-blue">raised in shirt names</span>}
          </p>
          {n.goal ? (
            <div className="mt-4 max-w-xl">
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(pct)}
                aria-label={`Raised toward the ${money(n.goal)} goal`}
                className="h-3 overflow-hidden rounded-full bg-white/25"
              >
                <motion.div
                  className="h-full rounded-full bg-ice-blue"
                  initial={reduce ? false : { width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: 0.7, ease: 'easeOut' }}
                />
              </div>
              <p className="mt-2 text-sm text-ice-blue">
                {Math.round(pct)}% of the {money(n.goal)} {n.goalName ?? 'Nationals goal'}. Shirt names only; other gifts count on the public bar.
              </p>
            </div>
          ) : (
            <p className="mt-2 text-sm text-ice-blue">No campaign goal is set, so there is no goal bar.</p>
          )}
          {n.unfinished > 0 && (
            <p className="mt-3 text-sm text-ice-blue">
              {n.unfinished} unfinished {n.unfinished === 1 ? 'checkout is' : 'checkouts are'} not counted. They appear once paid.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>
      <dl className="grid grid-cols-2 gap-px bg-white/15 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <div key={t.label} className="bg-dark-steel/70 p-4">
            <dt className="text-xs font-semibold uppercase tracking-wide text-ice-blue">{t.label}</dt>
            <dd className="mt-1 text-2xl font-bold">{loading ? '…' : t.value}</dd>
            <dd className="text-xs text-ice-blue">{t.note}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Cards                                                               */
/* ------------------------------------------------------------------ */

function Avatar({ person, size }: { person: HmbPerson; size: number }) {
  const fallback = generateAvatarUrl(person.firstName, person.lastName, '#4682B4', '#fff', size);
  if (person.id === UNASSIGNED_ID) {
    return (
      <span className="flex items-center justify-center rounded-xl bg-yellow-100 text-yellow-900" style={{ width: size, height: size }}>
        <AlertTriangle size={size * 0.45} aria-hidden="true" />
      </span>
    );
  }
  return (
    <img
      src={getAvatarUrl(person.imageUrl, person.firstName, person.lastName, '#4682B4', size)}
      onError={(e) => {
        if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
      }}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      className="rounded-xl bg-gray-100 object-cover"
      style={{ width: size, height: size }}
    />
  );
}

function ProgressBar({ value, max, label }: { value: number; max: number | null; label: string }) {
  const reduce = useReducedMotion();
  const pct = max ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      className="h-2.5 overflow-hidden rounded-full bg-gray-200"
    >
      <motion.div
        className={`h-full rounded-full ${pct >= 100 ? 'bg-green-600' : 'bg-steel-blue'}`}
        initial={reduce ? false : { width: 0 }}
        animate={{ width: `${pct}%` }}
        transition={{ duration: 0.6, ease: 'easeOut' }}
      />
    </div>
  );
}

export function PersonCard({ s, goal, onOpen }: { s: PersonStats; goal: number | null; onOpen: () => void }) {
  const { person } = s;
  const needs = person.id === UNASSIGNED_ID;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${person.name}: ${money(s.raised)} raised, ${s.supporters} ${s.supporters === 1 ? 'supporter' : 'supporters'}. Open supporters.`}
        className={`group flex h-full w-full flex-col gap-3 rounded-xl border bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-steel-blue motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${
          needs ? 'border-yellow-400 bg-yellow-50' : 'border-gray-200'
        }`}
      >
        <span className="flex items-center gap-3">
          <Avatar person={person} size={56} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold text-gray-900">{person.name}</span>
            <span className="block truncate text-sm text-gray-700">
              {[person.number ? `#${person.number}` : '', person.detail].filter(Boolean).join(' · ') || (needs ? 'Give each name a player' : '')}
            </span>
          </span>
          <ChevronRight size={18} aria-hidden="true" className="flex-shrink-0 text-gray-500 group-hover:text-steel-blue" />
        </span>
        <span className="block">
          <span className="mb-1 flex items-baseline justify-between text-sm">
            <span className="text-lg font-bold text-gray-900">{money(s.raised)}</span>
            {goal && !needs && <span className="text-gray-700">of {money(goal)}</span>}
          </span>
          {!needs && <ProgressBar value={s.raised} max={goal} label={`${person.name} progress`} />}
        </span>
        <span className="mt-auto flex items-center justify-between text-xs text-gray-700">
          <span className="font-semibold">
            {s.supporters} {s.supporters === 1 ? 'supporter' : 'supporters'}
          </span>
          <span>{s.last ? `Last gift ${shortDate(s.last)}` : 'No gifts yet'}</span>
        </span>
      </button>
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Drawer                                                              */
/* ------------------------------------------------------------------ */

type DrawerSort = 'newest' | 'highest' | 'name';

export function PersonDrawer({
  s,
  goal,
  copied,
  busy,
  onCopy,
  onClose,
  onEdit,
  renderOrder,
}: {
  s: PersonStats;
  goal: number | null;
  copied: boolean;
  busy: boolean;
  onCopy: () => void;
  onClose: () => void;
  onEdit: (r: HmbRow) => void;
  renderOrder: (donationId: string) => ReactNode;
}) {
  const reduce = useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<DrawerSort>('newest');
  const [open, setOpen] = useState<string | null>(null);
  const { person } = s;
  const needs = person.id === UNASSIGNED_ID;

  // Esc closes; Tab stays inside the panel; focus returns to the card on close.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])')];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
    // Mount-only: onClose is read at call time through the closure of this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = s.rows.filter(
      (r) =>
        !q ||
        [r.donor_name, r.shirt_name, r.donor_email, r.company_name, r.message].some((v) => (v ?? '').toLowerCase().includes(q))
    );
    return list.sort((a, b) =>
      sort === 'highest'
        ? b.share - a.share
        : sort === 'name'
          ? (a.donor_name || '').localeCompare(b.donor_name || '')
          : b.created_at.localeCompare(a.created_at)
    );
  }, [s.rows, query, sort]);

  const average = s.supporters ? s.raised / s.supporters : 0;

  const exportCsv = () =>
    downloadCsv(`have-my-back-${person.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`, [
      ['Name on shirt', 'Supporter', 'Email', 'Phone', 'Level', 'Amount', 'Paid by', 'Status', 'Message', 'Shown on website', 'Date'],
      ...shown.map((r) => [
        r.shirt_name ?? '',
        r.donor_name,
        r.donor_email,
        r.donor_phone ?? '',
        hmbTier(r.supporter_tier)?.label ?? '',
        r.share.toFixed(2),
        payMethod(r),
        r.payment_status === 'succeeded' ? 'Paid' : r.payment_status,
        r.message && !r.message.startsWith('Paper form') ? r.message : '',
        r.show_on_site === false ? 'No' : 'Yes',
        new Date(r.created_at).toLocaleDateString('en-US'),
      ]),
    ]);

  return (
    <div className="fixed inset-0 z-50" role="presentation">
      <motion.div
        className="absolute inset-0 bg-black/50"
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        aria-hidden="true"
      />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hmb-drawer-title"
        className="absolute inset-y-0 right-0 flex w-full flex-col bg-gray-50 shadow-2xl sm:max-w-xl"
        style={{ colorScheme: 'light' }}
        initial={reduce ? false : { x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'tween', duration: 0.25 }}
      >
        <header className="bg-gradient-to-br from-dark-steel to-steel-blue p-4 text-white sm:p-5">
          <div className="flex items-start gap-3">
            <Avatar person={person} size={72} />
            <div className="min-w-0 flex-1">
              <h2 id="hmb-drawer-title" className="text-2xl font-bold leading-tight">{person.name}</h2>
              <p className="text-sm text-ice-blue">
                {[person.number ? `#${person.number}` : '', person.detail, person.kind === 'coach' ? 'Coach' : ''].filter(Boolean).join(' · ')}
              </p>
            </div>
            <button
              type="button"
              data-autofocus
              onClick={onClose}
              aria-label="Close supporters"
              className="rounded-lg border border-white/40 p-2 text-white hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[
              { label: 'Raised', value: money(s.raised), sub: goal && !needs ? `of ${money(goal)}` : '' },
              { label: 'Supporters', value: String(s.supporters), sub: `${s.rows.length} ${s.rows.length === 1 ? 'name' : 'names'}` },
              { label: 'Average', value: money(average), sub: s.last ? `last ${shortDate(s.last)}` : 'no gifts yet' },
            ].map((t) => (
              <div key={t.label} className="rounded-lg bg-white/15 p-2">
                <dt className="text-xs font-semibold uppercase tracking-wide text-ice-blue">{t.label}</dt>
                <dd className="text-xl font-bold">{t.value}</dd>
                <dd className="text-xs text-ice-blue">{t.sub}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex flex-wrap gap-2">
            {person.path && (
              <button type="button" onClick={onCopy} className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-dark-steel hover:bg-ice-blue focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
                {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                {copied ? 'Link copied' : 'Copy share link'}
              </button>
            )}
            <button type="button" onClick={exportCsv} disabled={shown.length === 0} className="inline-flex items-center gap-2 rounded-lg border border-white/50 px-3 py-2 text-sm font-semibold text-white hover:bg-white/15 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
              <Download size={16} aria-hidden="true" />
              Download supporters
            </button>
          </div>
        </header>

        <div className="flex flex-wrap gap-2 border-b border-gray-200 bg-white p-3">
          <div className="relative min-w-[10rem] flex-1">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
            <input
              type="search"
              aria-label="Search this person's supporters"
              placeholder="Search name, email, message"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={`${fieldClass} w-full pl-9`}
            />
          </div>
          <select aria-label="Sort supporters" value={sort} onChange={(e) => setSort(e.target.value as DrawerSort)} className={fieldClass}>
            <option value="newest">Newest first</option>
            <option value="highest">Biggest gift</option>
            <option value="name">Supporter A–Z</option>
          </select>
        </div>

        <div className="flex-1 overflow-y-auto p-3 sm:p-4">
          {shown.length === 0 ? (
            <p className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-gray-700">
              {s.rows.length === 0 ? 'No supporters yet. Copy the share link and send it to the family.' : 'No supporters match that search.'}
            </p>
          ) : (
            <ul className="space-y-3">
              {shown.map((r) => (
                <li key={r.id} className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 font-bold text-gray-900">
                        <Shirt size={15} aria-hidden="true" className="flex-shrink-0 text-steel-blue" />
                        <span className="truncate">{r.shirt_name}</span>
                      </p>
                      <p className="text-sm text-gray-800">
                        {r.donor_name}
                        {r.company_name ? ` · ${r.company_name}` : ''}
                      </p>
                    </div>
                    <p className="flex-shrink-0 text-right">
                      <span className="block text-lg font-bold text-gray-900">{money(r.share)}</span>
                      {r.shirts > 1 && <span className="block text-xs text-gray-700">of {money(r.amount)}</span>}
                    </p>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="rounded-full bg-green-100 px-2 py-0.5 font-semibold text-green-900">
                      {r.payment_status === 'succeeded' ? 'Paid' : r.payment_status}
                    </span>
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 font-medium text-gray-800">{payMethod(r)}</span>
                    {hmbTier(r.supporter_tier) && (
                      <span className="rounded-full bg-ice-blue px-2 py-0.5 font-medium text-dark-steel">
                        {hmbTier(r.supporter_tier)?.label.replace(' Supporter', '')}
                      </span>
                    )}
                    {r.show_on_site === false && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-yellow-100 px-2 py-0.5 font-medium text-yellow-900">
                        <EyeOff size={12} aria-hidden="true" /> Hidden on site
                      </span>
                    )}
                    <span className="text-gray-700">{shortDate(r.created_at)}</span>
                  </div>
                  {(r.donor_email || r.donor_phone) && (
                    <p className="mt-1 break-words text-xs text-gray-700">{[r.donor_email, r.donor_phone].filter(Boolean).join(' · ')}</p>
                  )}
                  {r.message && !r.message.startsWith('Paper form') && (
                    <p className="mt-2 rounded-lg bg-gray-50 p-2 text-sm italic text-gray-800">“{r.message}”</p>
                  )}
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      aria-expanded={open === r.id}
                      onClick={() => setOpen(open === r.id ? null : r.id)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 px-2.5 py-1.5 text-xs font-semibold text-gray-800 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-steel-blue"
                    >
                      <FileText size={14} aria-hidden="true" /> {open === r.id ? 'Hide order' : 'Order & receipt'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onEdit(r)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 px-2.5 py-1.5 text-xs font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-steel-blue"
                    >
                      <Pencil size={14} aria-hidden="true" /> Edit name or player
                    </button>
                  </div>
                  {open === r.id && <div className="mt-3">{renderOrder(r.donation_id)}</div>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </motion.div>
    </div>
  );
}
