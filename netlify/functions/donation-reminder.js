import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';
import { sendReminders } from '../lib/donationReminderCore.js';

// Scheduled hourly (see [functions."donation-reminder"] in netlify.toml).
// Sends one reminder to people who started a general donation and did not
// finish. The rules live in netlify/lib/donationReminderCore.js.

export const handler = async () => {
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('donation-reminder: RESEND_API_KEY or SUPABASE_SERVICE_ROLE_KEY is missing');
    return { statusCode: 500 };
  }
  try {
    const result = await sendReminders({
      supabase: createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      }),
      stripe: stripeKey ? new Stripe(stripeKey, { apiVersion: '2023-10-16' }) : null,
      resendApiKey,
      fromEmail: process.env.RESEND_FROM_EMAIL || 'noreply@wingsofsteel.org',
    });
    console.log('donation-reminder:', JSON.stringify(result));
    return { statusCode: 200 };
  } catch (error) {
    console.error('donation-reminder failed:', error);
    return { statusCode: 500 };
  }
};
