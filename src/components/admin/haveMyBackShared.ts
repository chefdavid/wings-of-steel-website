import type { SupporterTier } from '../../data/haveMyBack';

/** One line of the Have My Back admin: one shirt (a backing) joined to its payment. */
export interface HmbRow {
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

/** A player or coach as the cards and the drawer show them. */
export interface HmbPerson {
  id: string;
  kind: 'player' | 'coach';
  /** 'unassigned' is the pseudo-card for names that still need someone. */
  name: string;
  firstName: string;
  lastName: string;
  number?: number;
  detail?: string;
  imageUrl?: string | null;
  /** Path of the personal sign-up link, when there is one. */
  path?: string;
}

export const UNASSIGNED_ID = 'unassigned';

export const csvCell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
export const money = (n: number) => `$${Number(n).toFixed(2).replace(/\.00$/, '')}`;
export const shortDate = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'None yet';
export const payMethod = (r: HmbRow) =>
  r.stripe_payment_intent_id ? 'Card' : r.message?.replace('Paper form, paid by ', '') || 'Paper form';
export const downloadCsv = (filename: string, lines: string[][]) => {
  const url = URL.createObjectURL(
    new Blob([lines.map((l) => l.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
};

export interface PersonStats {
  person: HmbPerson;
  rows: HmbRow[];
  raised: number;
  supporters: number;
  last: string | null;
}

export const statsFor = (person: HmbPerson, rows: HmbRow[]): PersonStats => ({
  person,
  rows,
  raised: rows.reduce((sum, r) => sum + r.share, 0),
  supporters: new Set(rows.map((r) => r.donation_id)).size,
  last: rows.reduce<string | null>((latest, r) => (!latest || r.created_at > latest ? r.created_at : latest), null),
});
