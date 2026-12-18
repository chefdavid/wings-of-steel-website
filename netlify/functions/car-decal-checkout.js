import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';

// Car decal checkout: $12 a decal, each with a jersey number on it.
//
// Kept apart from create-donation-payment on purpose. That function trusts the
// amount the browser sends; here the total is the number of decals times the
// price, worked out on the server. The row still lands in `donations`, so
// donation-webhook, confirm-payment-status and the abandoned-checkout sync
// settle it like any other payment.

// Keep in step with src/data/carDecals.ts.
const EVENT_TAG = 'car-decals-2026-27';
const EVENT_LABEL = 'Car Decals 2026-27';
const PRICE = 12;
const MAX_PER_NUMBER = 20;
const MAX_LINES = 10;
const MAX_TOTAL = 50;
// Set to an ISO date-time to stop taking orders.
const CLOSES_AT = null;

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

// Returns the tidied list, or a message saying what is wrong with it.
function readItems(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return 'Add at least one decal.';
  if (raw.length > MAX_LINES) return `One order can hold up to ${MAX_LINES} different numbers.`;
  const byNumber = new Map();
  for (const line of raw) {
    const number = clean(String(line?.number ?? ''), 4);
    const quantity = Number(line?.quantity);
    if (!/^\d{1,2}$/.test(number)) return 'Each decal needs a jersey number of one or two digits.';
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_PER_NUMBER) {
      return `Choose between 1 and ${MAX_PER_NUMBER} decals for each number.`;
    }
    // The same number entered twice is one line on the list.
    byNumber.set(number, (byNumber.get(number) || 0) + quantity);
  }
  const items = [...byNumber].map(([number, quantity]) => ({ number, quantity }));
  const total = items.reduce((sum, item) => sum + item.quantity, 0);
  if (total > MAX_TOTAL) return `One order can hold up to ${MAX_TOTAL} decals. For more, place a second order.`;
  return items;
}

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
    return reply(400, { error: 'Car decal orders have closed.' });
  }

  const buyerName = clean(payload.name, 120);
  const email = clean(payload.email, 200).toLowerCase();
  const phone = clean(payload.phone, 40);
  const playerName = clean(payload.playerName, 120);
  const items = readItems(payload.items);

  if (typeof items === 'string') return reply(400, { error: items });
  if (!buyerName) return reply(400, { error: 'Enter your name.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400, { error: 'Enter a valid email address.' });

  const stripeKey = process.env.STRIPE_SECRET_KEY;
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!stripeKey || !supabaseUrl || !serviceKey) {
    console.error('car-decal-checkout: Stripe or Supabase credentials are missing');
    return reply(500, { error: 'Payments are not available right now. Please try again later.' });
  }

  const stripe = new Stripe(stripeKey, { apiVersion: '2023-10-16' });
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const count = items.reduce((sum, item) => sum + item.quantity, 0);
  const amount = count * PRICE;
  // The decals, then what the card is charged when the buyer covers the fee.
  const feeCovered = payload.coverFee === true;
  const chargeCents = feeCovered ? totalCentsCoveringFee(amount * 100) : amount * 100;
  const charged = chargeCents / 100;
  const summary = items.map((item) => `${item.quantity} x #${item.number}`).join(', ');

  try {
    // The description is what shows on the Stripe dashboard and the payout
    // report, so it names the sale first.
    const paymentIntent = await stripe.paymentIntents.create({
      amount: chargeCents,
      currency: 'usd',
      automatic_payment_methods: { enabled: true },
      description: `${EVENT_LABEL} - ${count} decal${count === 1 ? '' : 's'} (${summary}) - Wings of Steel`,
      receipt_email: email,
      metadata: {
        // donation_type is what donation-webhook looks for before it touches
        // the donations table.
        donation_type: 'one-time',
        event_tag: EVENT_TAG,
        event_name: EVENT_LABEL,
        decal_count: String(count),
        decal_items: summary.slice(0, 450),
        unit_price: String(PRICE),
        gift_amount: amount.toFixed(2),
        fee_covered: feeCovered ? ((chargeCents - amount * 100) / 100).toFixed(2) : '0',
        donor_name: buyerName,
        donor_email: email,
        donor_phone: phone,
        player_name: playerName,
      },
    });

    const { data: order, error: insertError } = await supabase
      .from('donations')
      .insert({
        donor_name: buyerName,
        donor_email: email,
        donor_phone: phone || null,
        // What the buyer pays, fee included, as donations do. ticket_amount is the decals alone.
        amount: charged,
        donation_type: 'one-time',
        player_name: playerName || null,
        is_anonymous: false,
        stripe_payment_intent_id: paymentIntent.id,
        payment_status: 'pending',
        event_tag: EVENT_TAG,
        ticket_count: count,
        ticket_amount: amount,
        order_items: items,
      })
      .select('id')
      .single();

    if (insertError) {
      // Without the row nobody would know what to make, so do not let the
      // buyer pay into a payment we cannot match to an order.
      console.error('car-decal-checkout: could not save the order', insertError);
      await stripe.paymentIntents.cancel(paymentIntent.id).catch(() => {});
      return reply(500, { error: 'We could not start your payment. Please try again.' });
    }

    return reply(200, { clientSecret: paymentIntent.client_secret, orderId: order.id, amount: charged, items });
  } catch (error) {
    console.error('car-decal-checkout failed', error);
    return reply(500, { error: 'We could not start your payment. Please try again.' });
  }
};
