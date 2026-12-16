import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';

// Have My Back checkout: a supporter pays to have a name printed on the back
// of a player's or coach's "Have My Back" T-shirt. One payment can back
// several people: the price is the tier amount for each shirt. The $500 "All
// Players Sponsor" level is a flat price for every player and coach.
//
// Kept apart from create-donation-payment on purpose. That function trusts the
// amount the browser sends; here the price is fixed by the tier, so the amount,
// the player and the event tag are all decided on the server. The row still
// lands in `donations`, so donation-webhook, confirm-payment-status and the
// abandoned-checkout sync settle it exactly like any other gift.

// Keep in step with src/data/haveMyBack.ts.
const EVENT_TAG = 'have-my-back-2026-27';
const EVENT_LABEL = 'Have My Back for Nationals 2026-27';
const TIERS = {
  individual: { amount: 25, label: 'Individual Supporter' },
  family: { amount: 50, label: 'Family Supporter' },
  business: { amount: 100, label: 'Business Supporter' },
  // Flat price: the name goes on every player's and coach's shirt.
  all: { amount: 500, label: 'All Players Sponsor', wholeTeam: true },
};
const SHIRT_NAME_MAX = 30;
const MAX_EXTRA_GIFT = 5000;
// Most shirts in one payment. The whole youth roster and staff fit.
const MAX_BACKINGS = 40;
const NEEDED_MOST = 'Where needed most';
const WHOLE_TEAM = 'All players and coaches';
// Set to an ISO date-time to stop taking names once the shirts go to print.
const CLOSES_AT = null;
// Only these rosters are in the promotion.
const TEAMS = ['youth'];

// Letters (any language), numbers and the punctuation a printer can set.
const PRINTABLE = /^[\p{L}\p{N} &'’.,\-!#+()/]+$/u;

// Estimate of the card fee (2.9% + $0.30), used for the "cover the fee" top-up.
// Keep in step with CARD_FEE_* in create-donation-payment.js. The fee is worked
// out here, never taken from the browser.
const CARD_FEE_RATE = 0.029;
const CARD_FEE_FIXED_CENTS = 30;
const totalCentsCoveringFee = (cents) => Math.round((cents + CARD_FEE_FIXED_CENTS) / (1 - CARD_FEE_RATE));

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};

const reply = (statusCode, body) => ({ statusCode, headers, body: JSON.stringify(body) });
const clean = (value, max) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const isUuid = (value) =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'POST') return reply(405, { error: 'Method not allowed' });

  let payload;
  try {
    payload = JSON.parse(event.body || '{}');
  } catch {
    return reply(400, { error: 'Invalid request.' });
  }

  // Spam trap: the field is hidden from people. Answer as if it worked.
  if (clean(payload.website, 200)) return reply(200, { clientSecret: null });

  if (CLOSES_AT && Date.now() >= new Date(CLOSES_AT).getTime()) {
    return reply(400, { error: 'Have My Back has closed. The shirts have gone to print.' });
  }

  const tier = TIERS[payload.tier];
  if (!tier) return reply(400, { error: 'Choose a supporter level.' });

  const supporterName = clean(payload.supporterName, 120);
  const email = clean(payload.email, 200).toLowerCase();
  const phone = clean(payload.phone, 40);
  const shirtName = clean(payload.shirtName, 80);
  const showOnSite = payload.showOnSite !== false;
  const extraGift = Math.floor(Number(payload.extraGift) || 0);

  if (!supporterName) return reply(400, { error: 'Enter your name.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400, { error: 'Enter a valid email address.' });
  if (!shirtName) return reply(400, { error: 'Enter the name to print on the shirt.' });
  if (shirtName.length > SHIRT_NAME_MAX) {
    return reply(400, { error: `The name on the shirt can be up to ${SHIRT_NAME_MAX} characters.` });
  }
  if (!PRINTABLE.test(shirtName)) {
    return reply(400, { error: 'The name on the shirt can use letters, numbers and simple punctuation only.' });
  }
  if (extraGift < 0 || extraGift > MAX_EXTRA_GIFT) {
    return reply(400, { error: 'Enter an extra gift between $0 and $5,000.' });
  }

  const stripeKey = process.env.STRIPE_SECRET_KEY;
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!stripeKey || !supabaseUrl || !serviceKey) {
    console.error('have-my-back-checkout: Stripe or Supabase credentials are missing');
    return reply(500, { error: 'Payments are not available right now. Please try again later.' });
  }

  const stripe = new Stripe(stripeKey, { apiVersion: '2023-10-16' });
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Who to back: [{ kind: 'player' | 'coach' | 'any', id }]. The older single
  // `playerId` field still works (null meant "wherever it is needed most").
  const asked = tier.wholeTeam
    ? []
    : Array.isArray(payload.backing)
    ? payload.backing
    : [payload.playerId ? { kind: 'player', id: payload.playerId } : { kind: 'any' }];
  const playerIds = [];
  const coachIds = [];
  let anyAsked = false;
  for (const item of asked) {
    if (item?.kind === 'any') anyAsked = true;
    else if (item?.kind === 'player' && isUuid(item.id)) { if (!playerIds.includes(item.id)) playerIds.push(item.id); }
    else if (item?.kind === 'coach' && isUuid(item.id)) { if (!coachIds.includes(item.id)) coachIds.push(item.id); }
    else return reply(400, { error: 'Choose who you want to back.' });
  }
  let shirts = playerIds.length + coachIds.length + (anyAsked ? 1 : 0);
  if (!tier.wholeTeam && shirts === 0) return reply(400, { error: 'Choose who you want to back.' });
  if (shirts > MAX_BACKINGS) return reply(400, { error: `Choose up to ${MAX_BACKINGS} people in one payment.` });

  try {
    // Everyone comes from the roster and the staff list, never from the
    // browser: a made-up id or name must not reach Stripe or the shirt list.
    let players = [];
    let coaches = [];
    if (tier.wholeTeam) {
      // The same list the page shows: every active player on the roster and
      // every coach.
      const { data: roster, error: rosterError } = await supabase
        .from('player_team_details')
        .select('id, first_name, last_name, team_jersey_number, jersey_number, team_type, active')
        .in('team_type', TEAMS);
      if (rosterError) throw rosterError;
      const seen = new Set();
      players = (roster || []).filter((row) => {
        if (row.active === false || seen.has(row.id)) return false;
        seen.add(row.id);
        return true;
      });
      const { data: staff, error: staffError } = await supabase.from('coaches').select('id, first_name, last_name, name');
      if (staffError) throw staffError;
      coaches = staff || [];
      shirts = players.length + coaches.length;
      if (shirts === 0) return reply(500, { error: 'We could not load the roster. Please try again.' });
    }
    if (playerIds.length) {
      const { data, error } = await supabase
        .from('player_team_details')
        .select('id, first_name, last_name, team_jersey_number, jersey_number, team_type')
        .in('id', playerIds)
        .in('team_type', TEAMS);
      if (error) throw error;
      // The view has one row per team a player is on.
      players = playerIds.map((id) => (data || []).find((row) => row.id === id));
      if (players.some((row) => !row)) {
        return reply(400, { error: 'One of those players is not on the roster. Choose again.' });
      }
    }
    if (coachIds.length) {
      const { data, error } = await supabase.from('coaches').select('id, first_name, last_name, name').in('id', coachIds);
      if (error) throw error;
      coaches = coachIds.map((id) => (data || []).find((row) => row.id === id));
      if (coaches.some((row) => !row)) {
        return reply(400, { error: 'One of those coaches is not on the staff list. Choose again.' });
      }
    }

    const nameOf = (row) => `${row.first_name || ''} ${row.last_name || ''}`.trim() || row.name || '';
    const labels = [
      ...players.map((row) => {
        const jersey = row.team_jersey_number || row.jersey_number;
        return `${jersey ? `#${jersey} ` : ''}${nameOf(row)}`;
      }),
      ...coaches.map((row) => `Coach ${nameOf(row)}`),
      ...(anyAsked ? [NEEDED_MOST] : []),
    ];
    // What the emails and the donation admin show under "Backing". The exact
    // list is in have_my_back_backings.
    const backingSummary = tier.wholeTeam ? WHOLE_TEAM : labels.join('; ');
    const amount = (tier.wholeTeam ? tier.amount : tier.amount * shirts) + extraGift;
    // What the card is charged when the supporter covers the fee.
    const feeCovered = payload.coverFee === true;
    const chargeCents = feeCovered ? totalCentsCoveringFee(amount * 100) : amount * 100;
    const charged = chargeCents / 100;

    // The description is what shows on the Stripe dashboard and the payout
    // report, so it names the event first.
    const description = (
      (tier.wholeTeam
        ? `${EVENT_LABEL} - $${tier.amount} ${tier.label} - every player and coach (${shirts} shirts)`
        : `${EVENT_LABEL} - ${shirts} x $${tier.amount} ${tier.label} - backing ${labels.join(', ')}`) +
      `${extraGift > 0 ? ` + $${extraGift} extra gift` : ''} - Wings of Steel`
    ).slice(0, 900);

    const paymentIntent = await stripe.paymentIntents.create({
      amount: chargeCents,
      currency: 'usd',
      automatic_payment_methods: { enabled: true },
      description,
      receipt_email: email,
      metadata: {
        // donation_type is what donation-webhook looks for before it touches
        // the donations table.
        donation_type: 'one-time',
        event_tag: EVENT_TAG,
        event_name: EVENT_LABEL,
        supporter_tier: payload.tier,
        shirt_name: shirtName,
        shirts: String(shirts),
        backing: backingSummary.slice(0, 480),
        donor_name: supporterName,
        donor_email: email,
        donor_phone: phone,
        tier_amount: String(tier.amount),
        addon_donation: String(extraGift),
        gift_amount: amount.toFixed(2),
        fee_covered: feeCovered ? ((chargeCents - amount * 100) / 100).toFixed(2) : '0',
        show_on_site: showOnSite ? 'true' : 'false',
      },
    });

    const { data: donation, error: insertError } = await supabase
      .from('donations')
      .insert({
        donor_name: supporterName,
        donor_email: email,
        donor_phone: phone || null,
        company_name: payload.tier === 'business' ? shirtName : null,
        // What the supporter pays, fee included, as donations do.
        amount: charged,
        donation_type: 'one-time',
        player_name: backingSummary,
        is_anonymous: false,
        stripe_payment_intent_id: paymentIntent.id,
        payment_status: 'pending',
        event_tag: EVENT_TAG,
        addon_donation: extraGift > 0 ? extraGift : null,
        supporter_tier: payload.tier,
        shirt_name: shirtName,
        show_on_site: showOnSite,
      })
      .select('id')
      .single();

    // One row per shirt. If these do not save, undo the payment row too.
    let backingError = null;
    if (!insertError) {
      const rows = [
        ...players.map((row) => ({ donation_id: donation.id, player_id: row.id })),
        ...coaches.map((row) => ({ donation_id: donation.id, coach_id: row.id })),
        ...(anyAsked ? [{ donation_id: donation.id }] : []),
      ];
      ({ error: backingError } = await supabase.from('have_my_back_backings').insert(rows));
      if (backingError) await supabase.from('donations').delete().eq('id', donation.id);
    }

    if (insertError || backingError) {
      // Without the row nobody would know what to print, so do not let the
      // supporter pay into a payment we cannot match to a shirt.
      console.error('have-my-back-checkout: could not save the supporter', insertError || backingError);
      await stripe.paymentIntents.cancel(paymentIntent.id).catch(() => {});
      return reply(500, { error: 'We could not start your payment. Please try again.' });
    }

    return reply(200, {
      clientSecret: paymentIntent.client_secret,
      donationId: donation.id,
      amount: charged,
      shirts,
      backing: tier.wholeTeam ? [WHOLE_TEAM] : labels,
    });
  } catch (error) {
    console.error('have-my-back-checkout failed', error);
    return reply(500, { error: 'We could not start your payment. Please try again.' });
  }
};
