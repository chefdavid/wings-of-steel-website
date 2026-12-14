// Called by the storefront right after Stripe confirms a store payment, so the
// order reaches Printify even when the Stripe webhook is missing or late. Same
// idea as confirm-payment-status for donations. The only thing trusted from the
// caller is the PaymentIntent id; status and ownership come from Stripe and
// the store_orders row.

import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';
import { fulfillStoreOrder } from '../lib/storeFulfillment.js';

const stripeKey = process.env.STRIPE_SECRET_KEY;
const stripe = stripeKey
  ? new Stripe(stripeKey, { apiVersion: '2023-10-16' })
  : null;

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase =
  supabaseUrl && supabaseServiceKey
    ? createClient(supabaseUrl, supabaseServiceKey)
    : null;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (statusCode, body) => ({
  statusCode,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders, body: '' };
  }
  if (event.httpMethod !== 'POST') {
    return json(405, { error: 'Method not allowed' });
  }
  if (!stripe || !supabase) {
    return json(500, { error: 'Server is not configured' });
  }

  let paymentIntentId;
  try {
    ({ paymentIntentId } = JSON.parse(event.body || '{}'));
  } catch {
    return json(400, { error: 'Invalid JSON body' });
  }
  if (typeof paymentIntentId !== 'string' || !paymentIntentId.startsWith('pi_')) {
    return json(400, { error: 'paymentIntentId is required' });
  }

  try {
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);

    if (paymentIntent.metadata?.type !== 'printify') {
      return json(400, { error: 'Not a store payment' });
    }
    if (paymentIntent.status !== 'succeeded') {
      return json(200, {
        fulfilled: false,
        stripeStatus: paymentIntent.status,
        message: 'Payment not yet completed',
      });
    }

    const outcome = await fulfillStoreOrder(supabase, paymentIntent);
    if (outcome.result === 'not_found') {
      return json(404, { error: 'No store order for this payment' });
    }
    return json(200, { fulfilled: outcome.result === 'fulfilled', ...outcome });
  } catch (error) {
    console.error('Confirm store order error:', error);
    return json(500, {
      error: 'Failed to confirm store order',
      details: error.message,
    });
  }
};
