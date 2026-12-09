import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';

// Have My Back checkout: a supporter pays to have a name printed on the back
// of one player's "Have My Back" T-shirt.
//
// Kept apart from create-donation-payment on purpose. That function trusts the
// amount the browser sends; here the price is fixed by the tier, so the amount,
// the player and the event tag are all decided on the server. The row still
// lands in `donations`, so donation-webhook, confirm-payment-status and the
// abandoned-checkout sync settle it exactly like any other gift.

// Keep in step with src/data/haveMyBack.ts.
const EVENT_TAG = 'have-my-back-2026-27';
const EVENT_LABEL = 'Have My Back 2026-27';
const TIERS = {
  individual: { amount: 25, label: 'Individual Supporter' },
  family: { amount: 50, label: 'Family Supporter' },
  business: { amount: 100, label: 'Business Supporter' },
};
const SHIRT_NAME_MAX = 30;
const MAX_EXTRA_GIFT = 5000;
// Set to an ISO date-time to stop taking names once the shirts go to print.
const CLOSES_AT = null;
// Only these rosters are in the promotion.
const TEAMS = ['youth'];

// Letters (any language), numbers and the punctuation a printer can set.
const PRINTABLE = /^[\p{L}\p{N} &'’.,\-!#+()/]+$/u;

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

  try {
    // The player comes from the roster, never from the browser: a made-up id
    // or name must not reach Stripe or the shirt list. No playerId means
    // "wherever it is needed most" and a coach assigns it later.
    let player = null;
    if (payload.playerId != null && payload.playerId !== '') {
      if (!isUuid(payload.playerId)) return reply(400, { error: 'Choose a player.' });
      const { data, error } = await supabase
        .from('player_team_details')
        .select('id, first_name, last_name, team_jersey_number, jersey_number, team_type')
        .eq('id', payload.playerId)
        .in('team_type', TEAMS)
        .limit(1);
      if (error) throw error;
      if (!data || data.length === 0) return reply(400, { error: 'That player is not on the roster. Choose another.' });
      player = data[0];
    }

    const playerName = player ? `${player.first_name || ''} ${player.last_name || ''}`.trim() : '';
    const jersey = player ? player.team_jersey_number || player.jersey_number : null;
    const playerLabel = player ? `${jersey ? `#${jersey} ` : ''}${playerName}` : 'Where needed most';
    const amount = tier.amount + extraGift;

    // The description is what shows on the Stripe dashboard and the payout
    // report, so it names the event first.
    const description =
      `${EVENT_LABEL} - $${tier.amount} ${tier.label} - backing ${playerLabel}` +
      `${extraGift > 0 ? ` + $${extraGift} extra gift` : ''} - Wings of Steel`;

    const paymentIntent = await stripe.paymentIntents.create({
      amount: amount * 100,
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
        player_id: player ? player.id : '',
        player_name: playerName || 'Where needed most',
        player_jersey: jersey ? String(jersey) : '',
        donor_name: supporterName,
        donor_email: email,
        donor_phone: phone,
        tier_amount: String(tier.amount),
        addon_donation: String(extraGift),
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
        amount,
        donation_type: 'one-time',
        player_name: playerName || null,
        is_anonymous: false,
        stripe_payment_intent_id: paymentIntent.id,
        payment_status: 'pending',
        event_tag: EVENT_TAG,
        addon_donation: extraGift > 0 ? extraGift : null,
        player_id: player ? player.id : null,
        supporter_tier: payload.tier,
        shirt_name: shirtName,
        show_on_site: showOnSite,
      })
      .select('id')
      .single();

    if (insertError) {
      // Without the row nobody would know what to print, so do not let the
      // supporter pay into a payment we cannot match to a shirt.
      console.error('have-my-back-checkout: could not save the supporter', insertError);
      await stripe.paymentIntents.cancel(paymentIntent.id).catch(() => {});
      return reply(500, { error: 'We could not start your payment. Please try again.' });
    }

    return reply(200, {
      clientSecret: paymentIntent.client_secret,
      donationId: donation.id,
      amount,
      playerName: playerName || null,
    });
  } catch (error) {
    console.error('have-my-back-checkout failed', error);
    return reply(500, { error: 'We could not start your payment. Please try again.' });
  }
};
