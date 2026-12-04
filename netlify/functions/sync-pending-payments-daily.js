import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';
import { syncPendingPayments } from '../lib/syncPendingPaymentsCore.js';

// Scheduled once a day (see [functions."sync-pending-payments-daily"] in
// netlify.toml) so abandoned checkouts are cleared out of "pending" without
// anyone having to press Sync Payments. Scheduled functions have no public
// URL, which is why the button keeps its own function.

const stripeKey = process.env.STRIPE_SECRET_KEY;
const stripe = stripeKey ? new Stripe(stripeKey, {
  apiVersion: '2023-10-16',
}) : null;

const supabase = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export const handler = async () => {
  try {
    const { details, ...summary } = await syncPendingPayments(stripe, supabase);
    void details;
    console.log('Daily pending-payment sync:', JSON.stringify(summary));
    return { statusCode: 200 };
  } catch (error) {
    console.error('Daily pending-payment sync failed:', error);
    return { statusCode: 500 };
  }
};
