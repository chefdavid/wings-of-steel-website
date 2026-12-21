import { createClient } from '@supabase/supabase-js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { sendHaveMyBackReceipt } from '../lib/donationEmails.js';

// Have My Back admin writes (src/components/admin/HaveMyBackAdmin.tsx).
//
// POST { action: 'edit', backingId, shirtName, personId }
//        changes the printed name and/or who one shirt is for.
// POST { action: 'offline', tier, shirtName, supporterName, email, phone,
//        amount, paidBy, checkNumber, receivedOn, handedTo, enteredBy, sendEmail, sendText, personId | personIds }
//        adds a paper form (cash or check) as a paid supporter. personIds
//        backs several people with one payment (one shirt each).
//
// have_my_back_backings has no public write policy, so these go through here
// with the service-role key. The admin login lets anyone in, so every call
// must carry the admin passcode in `x-admin-passcode`: Netlify env
// ADMIN_PASSCODE, or SPONSORS_ADMIN_PASSCODE (the one the Sponsors screen
// uses). With neither set, every write is refused.

const EVENT_TAG = 'have-my-back-2026-27';
const TIERS = ['individual', 'family', 'business', 'all'];
const SHIRT_NAME_MAX = 30;
const NEEDED_MOST = 'Where needed most';
const WHOLE_TEAM = 'All players and coaches';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Passcode',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};
const json = (statusCode, body) => ({ statusCode, headers, body: JSON.stringify(body) });
const clean = (value, max) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const isUuid = (value) =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const digest = (value) => createHash('sha256').update(String(value)).digest();

function passcodeOk(event) {
  const expected = process.env.ADMIN_PASSCODE || process.env.SPONSORS_ADMIN_PASSCODE;
  if (!expected) return 'not-set';
  const given = event.headers?.['x-admin-passcode'] || event.headers?.['X-Admin-Passcode'] || '';
  if (!given) return 'missing';
  return timingSafeEqual(digest(given), digest(expected)) ? 'ok' : 'wrong';
}

// A player or a coach, looked up by id. '' means "needs someone".
async function findPerson(supabase, personId) {
  if (!personId) return { player_id: null, coach_id: null };
  if (!isUuid(personId)) return null;
  const { data: player } = await supabase.from('players').select('id').eq('id', personId).maybeSingle();
  if (player) return { player_id: player.id, coach_id: null };
  const { data: coach } = await supabase.from('coaches').select('id').eq('id', personId).maybeSingle();
  if (coach) return { player_id: null, coach_id: coach.id };
  return null;
}

// Remembers when a receipt email or text last went out.
async function logReceipt(supabase, donationId, receipt) {
  const now = new Date().toISOString();
  const update = {
    ...(receipt.email === 'sent' ? { receipt_emailed_at: now } : {}),
    ...(receipt.sms === 'sent' ? { receipt_texted_at: now } : {}),
  };
  if (Object.keys(update).length) await supabase.from('donations').update(update).eq('id', donationId);
}

// Rewrites donations.player_name, the readable list the emails and the
// Donations screen show, from the backings.
async function refreshSummary(supabase, donationId) {
  const { data: backings, error } = await supabase
    .from('have_my_back_backings')
    .select('player_id, coach_id, created_at')
    .eq('donation_id', donationId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  const playerIds = backings.map((b) => b.player_id).filter(Boolean);
  const coachIds = backings.map((b) => b.coach_id).filter(Boolean);
  const { data: players } = playerIds.length
    ? await supabase.from('players').select('id, first_name, last_name, name, jersey_number').in('id', playerIds)
    : { data: [] };
  const { data: coaches } = coachIds.length
    ? await supabase.from('coaches').select('id, first_name, last_name, name').in('id', coachIds)
    : { data: [] };
  const nameOf = (row) => `${row.first_name || ''} ${row.last_name || ''}`.trim() || row.name || '';
  const labels = backings.map((b) => {
    const player = (players || []).find((p) => p.id === b.player_id);
    if (player) return `${player.jersey_number ? `#${player.jersey_number} ` : ''}${nameOf(player)}`;
    const coach = (coaches || []).find((c) => c.id === b.coach_id);
    if (coach) return `Coach ${nameOf(coach)}`;
    return NEEDED_MOST;
  });
  const { error: updateError } = await supabase
    .from('donations')
    .update({ player_name: labels.join('; '), updated_at: new Date().toISOString() })
    .eq('id', donationId);
  if (updateError) throw updateError;
}

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

  const check = passcodeOk(event);
  if (check === 'not-set') {
    return json(503, { code: 'passcode', error: 'Saving is switched off until an admin passcode is set in Netlify (ADMIN_PASSCODE).' });
  }
  if (check !== 'ok') {
    return json(401, { code: 'passcode', error: check === 'wrong' ? 'That passcode is not right.' : 'Enter the admin passcode to save.' });
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return json(500, { error: 'The database is not available right now.' });
  const supabase = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

  let payload;
  try {
    payload = JSON.parse(event.body || '{}');
  } catch {
    return json(400, { error: 'Invalid request.' });
  }

  try {
    // Send (or send again) a thank-you receipt for any Have My Back order.
    if (payload.action === 'resend') {
      if (!isUuid(payload.donationId)) return json(400, { error: 'That order was not found.' });
      const { data: saved } = await supabase
        .from('donations')
        .select('*')
        .eq('id', payload.donationId)
        .eq('event_tag', EVENT_TAG)
        .maybeSingle();
      if (!saved) return json(404, { error: 'That order was not found. Refresh and try again.' });
      const receipt = await sendHaveMyBackReceipt(saved, { email: payload.sendEmail === true, sms: payload.sendText === true });
      await logReceipt(supabase, saved.id, receipt);
      return json(200, { ok: true, receipt });
    }

    const shirtName = clean(payload.shirtName, 80);
    if (!shirtName) return json(400, { error: 'The name on the shirt cannot be blank.' });
    if (shirtName.length > SHIRT_NAME_MAX) {
      return json(400, { error: `The name on the shirt can be up to ${SHIRT_NAME_MAX} characters.` });
    }
    // The edit action sends one person; an offline order may send several.
    const personIds = payload.action === 'offline' && Array.isArray(payload.personIds) && payload.personIds.length
      ? [...new Set(payload.personIds.map((id) => id || ''))]
      : [payload.personId || ''];
    if (personIds.length > 40) return json(400, { error: 'Choose up to 40 people in one order.' });
    const people = [];
    for (const id of personIds) {
      const found = await findPerson(supabase, id);
      if (!found) return json(400, { error: 'That player or coach was not found. Choose again.' });
      people.push(found);
    }
    const person = people[0];

    if (payload.action === 'edit') {
      if (!isUuid(payload.backingId)) return json(400, { error: 'That shirt was not found.' });
      const { data: backing, error } = await supabase
        .from('have_my_back_backings')
        .update(person)
        .eq('id', payload.backingId)
        .select('donation_id')
        .maybeSingle();
      if (error) throw error;
      if (!backing) return json(404, { error: 'That shirt was not found. Refresh and try again.' });
      const { error: nameError } = await supabase
        .from('donations')
        .update({ shirt_name: shirtName })
        .eq('id', backing.donation_id)
        .eq('event_tag', EVENT_TAG);
      if (nameError) throw nameError;
      await refreshSummary(supabase, backing.donation_id);
      return json(200, { ok: true });
    }

    if (payload.action === 'offline') {
      const supporterName = clean(payload.supporterName, 120);
      const amount = Number(payload.amount);
      if (!supporterName) return json(400, { error: "Enter the supporter's name." });
      if (!(amount > 0) || amount > 100000) return json(400, { error: 'Enter the amount received.' });
      if (!TIERS.includes(payload.tier)) return json(400, { error: 'Choose a supporter level.' });
      const method = clean(payload.paidBy, 20).toLowerCase() || 'cash';
      const checkNumber = clean(payload.checkNumber, 30);
      const receivedOn = /^\d{4}-\d{2}-\d{2}$/.test(payload.receivedOn || '') ? payload.receivedOn : '';
      const handedTo = clean(payload.handedTo, 80);
      if (!handedTo) return json(400, { error: 'Enter who the money was handed to.' });
      const { data: donation, error } = await supabase
        .from('donations')
        .insert({
          handed_to: handedTo,
          entered_by: clean(payload.enteredBy, 120) || null,
          entered_at: new Date().toISOString(),
          entered_from: clean(event.headers?.['x-nf-client-connection-ip'] || event.headers?.['x-forwarded-for'] || '', 60) || null,
          ...(receivedOn ? { created_at: `${receivedOn}T12:00:00Z` } : {}),
          donor_name: supporterName,
          donor_email: clean(payload.email, 200).toLowerCase(),
          donor_phone: clean(payload.phone, 40) || null,
          company_name: payload.tier === 'business' ? shirtName : null,
          amount,
          donation_type: 'one-time',
          payment_status: 'succeeded',
          event_tag: EVENT_TAG,
          message: `Paper form, paid by ${method}${method === 'check' && checkNumber ? ` #${checkNumber}` : ''}`,
          supporter_tier: payload.tier,
          shirt_name: shirtName,
          show_on_site: true,
        })
        .select('id')
        .single();
      if (error) throw error;
      // The $500 level goes on every active youth player's and every coach's
      // shirt, the same list have-my-back-checkout uses.
      let rows = people.map((who) => ({ donation_id: donation.id, ...who }));
      if (payload.tier === 'all') {
        const { data: roster, error: rosterError } = await supabase
          .from('player_team_details')
          .select('id, active')
          .eq('team_type', 'youth');
        const { data: staff, error: staffError } = await supabase.from('coaches').select('id');
        const ids = [...new Set((roster || []).filter((p) => p.active !== false).map((p) => p.id))];
        rows = [
          ...ids.map((id) => ({ donation_id: donation.id, player_id: id })),
          ...(staff || []).map((c) => ({ donation_id: donation.id, coach_id: c.id })),
        ];
        if (rosterError || staffError || rows.length === 0) {
          await supabase.from('donations').delete().eq('id', donation.id);
          throw rosterError || staffError || new Error('The roster is empty');
        }
      }
      const { error: backingError } = await supabase.from('have_my_back_backings').insert(rows);
      if (backingError) {
        await supabase.from('donations').delete().eq('id', donation.id);
        throw backingError;
      }
      if (payload.tier === 'all') {
        const { error: summaryError } = await supabase
          .from('donations')
          .update({ player_name: WHOLE_TEAM })
          .eq('id', donation.id);
        if (summaryError) throw summaryError;
      } else {
        await refreshSummary(supabase, donation.id);
      }
      // Optional thank-you receipt by email and/or text.
      let receipt = { email: 'skipped', sms: 'skipped' };
      if (payload.sendEmail === true || payload.sendText === true) {
        const { data: saved } = await supabase.from('donations').select('*').eq('id', donation.id).maybeSingle();
        if (saved) {
          receipt = await sendHaveMyBackReceipt(saved, { email: payload.sendEmail === true, sms: payload.sendText === true });
          await logReceipt(supabase, saved.id, receipt);
        }
      }
      return json(200, { ok: true, receipt });
    }

    return json(400, { error: 'Unknown action.' });
  } catch (error) {
    console.error('admin-have-my-back failed', error);
    return json(500, { error: 'That did not save. Please try again.' });
  }
};
