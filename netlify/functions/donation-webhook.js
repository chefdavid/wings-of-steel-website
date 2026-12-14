import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';
import { markDonationPaid } from '../lib/donationEmails.js';

// Initialize Stripe
const stripeKey = process.env.STRIPE_SECRET_KEY;
const stripe = stripeKey ? new Stripe(stripeKey, {
  apiVersion: '2023-10-16',
}) : null;

// Initialize Supabase
const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(supabaseUrl, supabaseServiceKey);

// Stripe webhook secret (set this in Stripe Dashboard -> Webhooks)
const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

export const handler = async (event, context) => {
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      body: JSON.stringify({ error: 'Method not allowed' }),
    };
  }

  try {
    let stripeEvent;

    if (webhookSecret) {
      // Verify webhook signature
      const sig = event.headers['stripe-signature'];
      try {
        stripeEvent = stripe.webhooks.constructEvent(
          event.body,
          sig,
          webhookSecret
        );
      } catch (err) {
        console.error('Webhook signature verification failed:', err.message);
        return {
          statusCode: 400,
          body: JSON.stringify({ error: 'Webhook signature verification failed' }),
        };
      }
    } else {
      // In development, just parse the body
      stripeEvent = JSON.parse(event.body);
    }

    // Handle the event
    switch (stripeEvent.type) {
      case 'payment_intent.succeeded':
        await handlePaymentIntentSucceeded(stripeEvent.data.object);
        break;

      case 'payment_intent.payment_failed':
        await handlePaymentIntentFailed(stripeEvent.data.object);
        break;

      case 'customer.subscription.created':
        await handleSubscriptionCreated(stripeEvent.data.object);
        break;

      case 'invoice.payment_succeeded':
        await handleInvoicePaymentSucceeded(stripeEvent.data.object);
        break;

      case 'customer.subscription.deleted':
        await handleSubscriptionDeleted(stripeEvent.data.object);
        break;

      case 'invoice.payment_failed':
        await handleInvoicePaymentFailed(stripeEvent.data.object);
        break;

      default:
        console.log(`Unhandled event type: ${stripeEvent.type}`);
    }

    return {
      statusCode: 200,
      body: JSON.stringify({ received: true }),
    };

  } catch (error) {
    console.error('Webhook error:', error);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: 'Webhook handler failed' }),
    };
  }
};

// Handle successful one-time payment
async function handlePaymentIntentSucceeded(paymentIntent) {
  console.log('Payment succeeded:', paymentIntent.id);

  // Mirror paid status onto golf_registrations whenever a golf-outing
  // payment intent succeeds. We match by golf_registration_id metadata
  // (set at intent creation) and fall back to stripe_payment_intent_id.
  await markGolfRegistrationPaid(paymentIntent);

  // Check if this is a one-time donation payment. A subscription invoice's
  // payment is handled by invoice.payment_succeeded, so skip it here to keep
  // the thank-you emails to one per payment.
  if (paymentIntent.metadata?.donation_type && !paymentIntent.invoice) {
    try {
      // Flips the row and sends the emails only if it was not already paid.
      const updated = await markDonationPaid(supabase, { stripe_payment_intent_id: paymentIntent.id });
      console.log(updated.length ? 'Donation status updated to succeeded' : 'Donation already recorded as paid');
    } catch (dbError) {
      console.error('Database error:', dbError);
    }
  }
}

// Handle failed payment
async function handlePaymentIntentFailed(paymentIntent) {
  console.log('Payment failed:', paymentIntent.id);

  // Mark golf_registrations row as 'attempted' (checkout started, never completed).
  await markGolfRegistrationAttempted(paymentIntent);

  if (paymentIntent.metadata?.donation_type) {
    try {
      const { error } = await supabase
        .from('donations')
        .update({
          payment_status: 'failed',
          updated_at: new Date().toISOString()
        })
        .eq('stripe_payment_intent_id', paymentIntent.id);

      if (error) {
        console.error('Error updating donation status:', error);
      }
    } catch (dbError) {
      console.error('Database error:', dbError);
    }
  }
}

// --- golf_registrations status helpers ----------------------------------
// Status semantics:
//   'pending'   = newly created, not yet resolved
//   'completed' = Stripe payment succeeded
//   'attempted' = checkout started but never charged (failed / abandoned)
// We never delete rows here; we only flip payment_status. No data is lost.

async function markGolfRegistrationPaid(paymentIntent) {
  const regId = paymentIntent.metadata?.golf_registration_id;
  const piId = paymentIntent.id;

  if (!regId && !piId) return;

  try {
    // Prefer matching by stored stripe_payment_intent_id; fall back to id.
    let query = supabase
      .from('golf_registrations')
      .update({
        payment_status: 'completed',
        payment_method: 'stripe',
        payment_date: new Date().toISOString()
      });

    query = regId
      ? query.eq('id', regId)
      : query.eq('stripe_payment_intent_id', piId);

    const { error } = await query;
    if (error) {
      console.error('Error marking golf_registration paid:', error);
    } else {
      console.log(`golf_registration marked paid (regId=${regId || 'n/a'}, pi=${piId})`);
    }
  } catch (e) {
    console.error('markGolfRegistrationPaid exception:', e);
  }
}

async function markGolfRegistrationAttempted(paymentIntent) {
  const regId = paymentIntent.metadata?.golf_registration_id;
  const piId = paymentIntent.id;

  if (!regId && !piId) return;

  try {
    // Don't downgrade a completed payment to attempted. Match only rows
    // that aren't already marked completed.
    let query = supabase
      .from('golf_registrations')
      .update({ payment_status: 'attempted' })
      .neq('payment_status', 'completed');

    query = regId
      ? query.eq('id', regId)
      : query.eq('stripe_payment_intent_id', piId);

    const { error } = await query;
    if (error) {
      console.error('Error marking golf_registration attempted:', error);
    } else {
      console.log(`golf_registration marked attempted (regId=${regId || 'n/a'}, pi=${piId})`);
    }
  } catch (e) {
    console.error('markGolfRegistrationAttempted exception:', e);
  }
}

// Handle subscription created
async function handleSubscriptionCreated(subscription) {
  console.log('Subscription created:', subscription.id);

  if (subscription.metadata?.donation_type === 'recurring') {
    try {
      // The donation row is marked paid by invoice.payment_succeeded, not here:
      // a new subscription is 'incomplete' until its first invoice is paid.
      // Update subscription record
      const { error: subError } = await supabase
        .from('donation_subscriptions')
        .update({
          status: subscription.status,
          current_period_end: new Date(subscription.current_period_end * 1000).toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq('stripe_subscription_id', subscription.id);

      if (subError) {
        console.error('Error updating subscription record:', subError);
      }

      console.log('Subscription linked to donation');
    } catch (dbError) {
      console.error('Database error:', dbError);
    }
  }
}

// Handle successful recurring payment (invoice paid)
// Stripe does not copy subscription metadata onto invoices, so key off
// invoice.subscription and billing_reason instead.
async function handleInvoicePaymentSucceeded(invoice) {
  console.log('Invoice payment succeeded:', invoice.id);

  if (!invoice.subscription || !invoice.payment_intent) return;

  try {
    if (invoice.billing_reason === 'subscription_create') {
      await markFirstMonthlyPaymentPaid(invoice);
    } else if (invoice.billing_reason === 'subscription_cycle') {
      await recordMonthlyRenewal(invoice);
    }

    // Keep the subscription record's status and period current
    const subscription = await stripe.subscriptions.retrieve(invoice.subscription);
    await supabase
      .from('donation_subscriptions')
      .update({
        status: subscription.status,
        current_period_end: new Date(subscription.current_period_end * 1000).toISOString(),
        updated_at: new Date().toISOString()
      })
      .eq('stripe_subscription_id', invoice.subscription);
  } catch (dbError) {
    console.error('Database error:', dbError);
  }
}

// First payment of a monthly gift: the row already exists as 'pending'
// (create-donation-payment.js). Flip it once and send the same emails a
// one-time gift gets. The update only matches a row that is not yet
// 'succeeded', so a Stripe retry or a duplicate event sends nothing twice.
async function markFirstMonthlyPaymentPaid(invoice) {
  const updated = await markDonationPaid(supabase, {
    stripe_payment_intent_id: invoice.payment_intent,
    stripe_subscription_id: invoice.subscription
  });
  if (updated.length === 0) {
    console.log('First monthly payment already recorded or no matching row:', invoice.payment_intent);
  }
}

// Each paid renewal becomes its own succeeded donation row, copied from the
// subscription's original row. Skips if this payment is already recorded.
async function recordMonthlyRenewal(invoice) {
  const { data: existing, error: existingError } = await supabase
    .from('donations')
    .select('id')
    .eq('stripe_payment_intent_id', invoice.payment_intent)
    .limit(1);

  if (existingError) {
    console.error('Error checking for existing renewal row:', existingError);
    return;
  }
  if (existing && existing.length > 0) return;

  const { data: originals, error: findError } = await supabase
    .from('donations')
    .select('*')
    .eq('stripe_subscription_id', invoice.subscription)
    .order('created_at', { ascending: true })
    .limit(1);

  const original = originals?.[0];
  if (findError || !original) {
    console.error('Error finding donation for subscription:', findError);
    return;
  }

  const renewal = {
    donor_name: original.donor_name,
    donor_email: original.donor_email,
    donor_phone: original.donor_phone,
    company_name: original.company_name,
    amount: invoice.amount_paid / 100, // Convert from cents
    donation_type: 'recurring',
    player_name: original.player_name,
    is_anonymous: original.is_anonymous,
    event_tag: original.event_tag,
    campaign_id: original.campaign_id,
    stripe_payment_intent_id: invoice.payment_intent,
    stripe_subscription_id: invoice.subscription,
    payment_status: 'succeeded'
  };
  // A monthly gift stays with the team the donor chose at sign-up.
  if (original.team_type) {
    renewal.team_type = original.team_type;
  }

  const { error: insertError } = await supabase.from('donations').insert(renewal);
  if (insertError) {
    console.error('Error creating recurring donation record:', insertError);
  } else {
    console.log('Recurring donation record created');
  }
}

// Handle subscription canceled
async function handleSubscriptionDeleted(subscription) {
  console.log('Subscription deleted:', subscription.id);

  try {
    const { error } = await supabase
      .from('donation_subscriptions')
      .update({
        status: 'canceled',
        canceled_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .eq('stripe_subscription_id', subscription.id);

    if (error) {
      console.error('Error updating subscription status:', error);
    }
  } catch (dbError) {
    console.error('Database error:', dbError);
  }
}

// Handle failed invoice payment
async function handleInvoicePaymentFailed(invoice) {
  console.log('Invoice payment failed:', invoice.id);

  if (invoice.subscription) {
    try {
      const { error } = await supabase
        .from('donation_subscriptions')
        .update({
          status: 'past_due',
          updated_at: new Date().toISOString()
        })
        .eq('stripe_subscription_id', invoice.subscription);

      if (error) {
        console.error('Error updating subscription status:', error);
      }
    } catch (dbError) {
      console.error('Database error:', dbError);
    }
  }
}
