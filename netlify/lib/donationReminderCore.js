// One reminder email to someone who reached the card step of a general
// donation and left without paying. Used by the hourly donation-reminder
// function. See the rules in findCandidates(): the aim is one polite nudge,
// never a second one, and never to someone who has since paid.

// Rows before this were abandoned before reminders existed. Leave them alone.
export const REMINDERS_FROM = '2026-12-14T18:00:00Z';

const WAIT_MS = 60 * 60 * 1000; // give them an hour to finish on their own
const WINDOW_MS = 72 * 60 * 60 * 1000; // after three days a nudge is stale
const QUIET_MS = 30 * 24 * 60 * 60 * 1000; // one reminder per person per 30 days
const UNPAID = ['requires_payment_method', 'requires_confirmation', 'requires_action'];

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const money = (amount) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: Number(amount) % 1 ? 2 : 0 }).format(amount);

export function finishLink(donation, site = 'https://wingsofsteel.org') {
  const params = new URLSearchParams();
  if (Number(donation.amount) > 0) {
    // The stored amount may include the "cover the card fee" top-up (2.9% + 30c,
    // see create-donation-payment.js). The form adds it again, so link the gift
    // itself when the amount undoes cleanly to a whole dollar.
    const total = Number(donation.amount);
    const gift = total * (1 - 0.029) - 0.3;
    const whole = Math.round(gift);
    params.set('amount', String(whole > 0 && Math.abs(gift - whole) < 0.02 ? whole : Math.round(total)));
  }
  if (donation.player_name) params.set('honor', donation.player_name);
  if (donation.team_type) params.set('team', donation.team_type);
  const query = params.toString();
  return `${site}/donate${query ? `?${query}` : ''}#donate-form`;
}

export function reminderEmail(donation) {
  const first = esc(String(donation.donor_name || '').trim().split(/\s+/)[0] || 'there');
  const amount = money(donation.amount);
  const honor = donation.player_name ? ` in honor of ${esc(donation.player_name)}` : '';
  const link = finishLink(donation);
  return {
    subject: `Your ${amount} gift to Wings of Steel was not finished`,
    html: `<!DOCTYPE html><html><body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
  <div style="background: #1e3a5f; color: #fff; padding: 24px; border-radius: 10px 10px 0 0; text-align: center;">
    <h1 style="margin: 0; font-size: 22px;">Wings of Steel Sled Hockey</h1>
  </div>
  <div style="background: #f9fafb; padding: 28px; border-radius: 0 0 10px 10px;">
    <p>Hi ${first},</p>
    <p>You started a <strong>${amount}</strong> donation to Wings of Steel${honor}, but it was not completed. <strong>Your card was not charged.</strong></p>
    <p>If you still want to give, it takes about a minute:</p>
    <p style="text-align: center; margin: 28px 0;">
      <a href="${esc(link)}" style="background: #facc15; color: #000; font-weight: bold; text-decoration: none; padding: 14px 28px; border-radius: 999px; display: inline-block;">Finish my donation</a>
    </p>
    <p>Every gift keeps our promise that no child pays to play: sleds, ice time and travel for our athletes.</p>
    <p>If you changed your mind, there is nothing to do. This is the only reminder we will send.</p>
    <p style="margin-bottom: 0;">Thank you,<br><strong>The Wings of Steel Team</strong></p>
  </div>
  <div style="text-align: center; margin-top: 20px; color: #666; font-size: 12px;">
    <p>Wings of Steel<br>Website: <a href="https://wingsofsteel.org" style="color: #1e3a5f;">wingsofsteel.org</a></p>
  </div>
</body></html>`,
  };
}

/**
 * Rows to remind, at most one per email address:
 *  - a general donation, unpaid, started 1 to 72 hours ago and after REMINDERS_FROM
 *  - no reminder already sent for the row
 *  - the same address has not paid any donation since the row was started
 *  - the same address was not reminded in the last 30 days
 * The newest unpaid row per address is the one used.
 */
export async function findCandidates(supabase, { now = Date.now(), from = REMINDERS_FROM } = {}) {
  const earliest = new Date(Math.max(now - WINDOW_MS, Date.parse(from))).toISOString();
  const latest = new Date(now - WAIT_MS).toISOString();

  const { data: rows, error } = await supabase
    .from('donations')
    .select('id, donor_name, donor_email, amount, player_name, team_type, event_tag, payment_status, stripe_payment_intent_id, created_at')
    .in('payment_status', ['pending', 'canceled'])
    .is('reminder_sent_at', null)
    .gte('created_at', earliest)
    .lte('created_at', latest)
    .order('created_at', { ascending: false });
  if (error) throw error;

  const general = (rows || []).filter((r) => (!r.event_tag || r.event_tag === 'general-donation') && r.donor_email);
  const newest = new Map();
  for (const row of general) {
    const key = row.donor_email.trim().toLowerCase();
    if (!newest.has(key)) newest.set(key, row);
  }

  const out = [];
  for (const [email, row] of newest) {
    const { data: history, error: historyError } = await supabase
      .from('donations')
      .select('payment_status, created_at, reminder_sent_at')
      .ilike('donor_email', email.replace(/[%_\\]/g, '\\$&'));
    if (historyError) throw historyError;
    const paidSince = history.some((h) => h.payment_status === 'succeeded' && h.created_at >= row.created_at);
    const remindedLately = history.some((h) => h.reminder_sent_at && Date.parse(h.reminder_sent_at) > now - QUIET_MS);
    if (!paidSince && !remindedLately) out.push(row);
  }
  return out;
}

export async function sendReminders({ supabase, stripe, resendApiKey, fromEmail, dryRun = false, now = Date.now(), from }) {
  const candidates = await findCandidates(supabase, { now, from });
  const result = { candidates: candidates.length, sent: 0, skippedPaid: 0, errors: [] };

  for (const row of candidates) {
    try {
      // The row can lag Stripe (a missed webhook). Never nudge someone who paid.
      if (stripe && row.stripe_payment_intent_id) {
        const intent = await stripe.paymentIntents.retrieve(row.stripe_payment_intent_id);
        if (!UNPAID.includes(intent.status)) {
          result.skippedPaid += 1;
          continue;
        }
      }
      if (dryRun) continue;

      const { subject, html } = reminderEmail(row);
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: fromEmail, to: row.donor_email, subject, html }),
      });
      if (!response.ok) throw new Error(`Resend ${response.status}: ${await response.text()}`);

      // Stamp every open row for this address so none of them triggers a second email.
      const { error } = await supabase
        .from('donations')
        .update({ reminder_sent_at: new Date(now).toISOString() })
        .ilike('donor_email', row.donor_email.trim().replace(/[%_\\]/g, '\\$&'))
        .in('payment_status', ['pending', 'canceled'])
        .is('reminder_sent_at', null);
      if (error) throw error;
      result.sent += 1;
    } catch (error) {
      result.errors.push(`${row.id}: ${error.message}`);
    }
  }
  return result;
}
