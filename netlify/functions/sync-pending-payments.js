import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';
import { syncPendingPayments } from '../lib/syncPendingPaymentsCore.js';

// Initialize Stripe
const stripeKey = process.env.STRIPE_SECRET_KEY;
const stripe = stripeKey ? new Stripe(stripeKey, {
  apiVersion: '2023-10-16',
}) : null;

// Initialize Supabase
const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(supabaseUrl, supabaseServiceKey);

// Called by the "Sync Payments" button in the donation admin. The same work
// runs once a day on its own from sync-pending-payments-daily.
export const handler = async (event, context) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  try {
    const results = await syncPendingPayments(stripe, supabase);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify(results, null, 2),
    };
  } catch (error) {
    console.error('Sync error:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        error: 'Sync failed',
        details: error.message
      }),
    };
  }
};
