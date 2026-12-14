import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';
import fetch from 'node-fetch';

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
      // Update donation status
      const { error: updateError } = await supabase
        .from('donations')
        .update({
          payment_status: 'succeeded',
          updated_at: new Date().toISOString()
        })
        .eq('stripe_payment_intent_id', paymentIntent.id);

      if (updateError) {
        console.error('Error updating donation status:', updateError);
        return;
      }

      console.log('Donation status updated to succeeded');

      // Fetch donation details and send emails
      try {
        const { data: donation, error: fetchError } = await supabase
          .from('donations')
          .select('*')
          .eq('stripe_payment_intent_id', paymentIntent.id)
          .single();

        if (!fetchError && donation && donation.event_tag === CAR_DECAL_TAG) {
          // A decal order is a purchase, not a gift: it gets its own order
          // confirmation and order alert instead of the donation emails.
          await sendCarDecalEmails(donation);
        } else if (!fetchError && donation) {
          // Send thank you email to donor
          await sendThankYouEmail(donation);
          // Send notification to admins
          await sendAdminNotification(donation);
        }
      } catch (emailError) {
        console.error('Error sending emails:', emailError);
        // Don't fail the webhook if email fails
      }
      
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
  const { data: updated, error } = await supabase
    .from('donations')
    .update({
      payment_status: 'succeeded',
      updated_at: new Date().toISOString()
    })
    .eq('stripe_payment_intent_id', invoice.payment_intent)
    .eq('stripe_subscription_id', invoice.subscription)
    .neq('payment_status', 'succeeded')
    .select('*');

  if (error) {
    console.error('Error marking first monthly payment paid:', error);
    return;
  }
  if (!updated || updated.length === 0) {
    console.log('First monthly payment already recorded or no matching row:', invoice.payment_intent);
    return;
  }

  try {
    for (const donation of updated) {
      await sendThankYouEmail(donation);
      await sendAdminNotification(donation);
    }
  } catch (emailError) {
    console.error('Error sending emails:', emailError);
    // Don't fail the webhook if email fails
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

// Admin email addresses for notifications
const ADMIN_EMAILS = [
  'sjsledhockey@hotmail.com',
  'kristigonzales1977@yahoo.com'
];

// --- Car decals -----------------------------------------------------------
// Keep the tag in step with car-decal-checkout.js.
const CAR_DECAL_TAG = 'car-decals-2026-27';
const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const listFromEnv = (value) =>
  (value || '').split(',').map((item) => item.trim()).filter(Boolean);

async function sendResendEmail({ to, subject, html }) {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    console.error('RESEND_API_KEY not configured');
    return;
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.RESEND_FROM_EMAIL || 'noreply@wingsofsteel.org',
      to,
      subject,
      html,
    }),
  });
  if (!response.ok) throw new Error(`Resend API error: ${response.status} - ${await response.text()}`);
}

// One decal order, three messages: a confirmation to the buyer, an order
// alert to the team, and a text.
//
// The alert goes to ADMIN_EMAILS plus anyone in Netlify env DECAL_NOTIFY_EMAILS
// (comma separated). Texts go to DECAL_NOTIFY_SMS through Telnyx and need
// TELNYX_API_KEY and TELNYX_PHONE_NUMBER on this site; until those are set the
// text is skipped and logged. Extra addresses and numbers live in env, not
// here, because this repository is public.
async function sendCarDecalEmails(donation) {
  const items = Array.isArray(donation.order_items) ? donation.order_items : [];
  const count = donation.ticket_count ?? items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const total = `$${Number(donation.amount).toFixed(2)}`;
  const summary = items.map((item) => `${item.quantity} x #${item.number}`).join(', ');
  const itemRows = items
    .map(
      (item) => `
        <tr>
          <td style="padding: 8px 10px; border-bottom: 1px solid #eee;">Car decal, number <strong>#${escapeHtml(item.number)}</strong></td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #eee; text-align: right;">${escapeHtml(item.quantity)}</td>
        </tr>`
    )
    .join('');
  const itemsTable = `
    <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
      <tr>
        <th style="padding: 8px 10px; text-align: left; border-bottom: 2px solid #1e3a5f;">Decal</th>
        <th style="padding: 8px 10px; text-align: right; border-bottom: 2px solid #1e3a5f;">Quantity</th>
      </tr>
      ${itemRows}
      <tr>
        <td style="padding: 8px 10px; font-weight: bold;">Total paid (${count} decal${count === 1 ? '' : 's'})</td>
        <td style="padding: 8px 10px; text-align: right; font-weight: bold;">${total}</td>
      </tr>
    </table>`;
  const shell = (heading, body) => `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto;">
      <h1 style="background: #1e3a5f; color: #fff; font-size: 24px; padding: 22px; margin: 0; text-align: center; border-radius: 10px 10px 0 0;">${heading}</h1>
      <div style="border: 1px solid #e0e0e0; border-top: none; padding: 24px; border-radius: 0 0 10px 10px;">${body}</div>
    </div>`;

  // 1. The buyer.
  try {
    await sendResendEmail({
      to: donation.donor_email,
      subject: `Your Wings of Steel car decal order - ${total}`,
      html: shell(
        'Thank you for your order',
        `<p style="font-size: 18px; margin-top: 0;">Dear ${escapeHtml(donation.donor_name)},</p>
         <p>We have your car decal order. Each decal is about 4 x 5 inches.</p>
         ${itemsTable}
         <p>Someone from the team will be in touch about getting your decals to you.
         Questions? Write to info@wingsofsteel.org.</p>
         <p>Every decal helps pay for equipment, travel and tournament fees for our athletes.</p>
         <p style="margin-bottom: 0;">With gratitude,<br><strong>The Wings of Steel Team</strong></p>
         <p style="color: #666; font-size: 12px;">Payment ID: ${escapeHtml(donation.stripe_payment_intent_id)}</p>`
      ),
    });
  } catch (error) {
    console.error('Car decal confirmation email failed:', error);
  }

  // 2. The team.
  const teamEmails = [...new Set([...ADMIN_EMAILS, ...listFromEnv(process.env.DECAL_NOTIFY_EMAILS)].map((e) => e.toLowerCase()))];
  try {
    await sendResendEmail({
      to: teamEmails,
      subject: `Car decal order: ${summary} - ${donation.donor_name} (${total})`,
      html: shell(
        'New car decal order',
        `${itemsTable}
         <table style="width: 100%; border-collapse: collapse;">
           <tr><td style="padding: 6px 10px; font-weight: bold;">Buyer</td><td style="padding: 6px 10px;">${escapeHtml(donation.donor_name)}</td></tr>
           <tr><td style="padding: 6px 10px; font-weight: bold;">Email</td><td style="padding: 6px 10px;">${escapeHtml(donation.donor_email)}</td></tr>
           ${donation.donor_phone ? `<tr><td style="padding: 6px 10px; font-weight: bold;">Phone</td><td style="padding: 6px 10px;">${escapeHtml(donation.donor_phone)}</td></tr>` : ''}
           ${donation.player_name ? `<tr><td style="padding: 6px 10px; font-weight: bold;">Player or family</td><td style="padding: 6px 10px;">${escapeHtml(donation.player_name)}</td></tr>` : ''}
           <tr><td style="padding: 6px 10px; font-weight: bold;">Paid</td><td style="padding: 6px 10px;">${total} by card on the website</td></tr>
         </table>
         <p style="color: #666; font-size: 12px;">Every order is in the website admin under Events, Car Decals.</p>`
      ),
    });
  } catch (error) {
    console.error('Car decal order alert email failed:', error);
  }

  // 3. The text.
  const numbers = listFromEnv(process.env.DECAL_NOTIFY_SMS);
  const telnyxKey = process.env.TELNYX_API_KEY;
  const telnyxFrom = process.env.TELNYX_PHONE_NUMBER;
  if (!numbers.length || !telnyxKey || !telnyxFrom) {
    console.log('Car decal order text skipped: DECAL_NOTIFY_SMS, TELNYX_API_KEY or TELNYX_PHONE_NUMBER is not set');
    return;
  }
  // Plain ASCII keeps it to one message segment.
  const text = `Wings of Steel decal order: ${summary} for ${donation.donor_name}. ${total} paid.`
    .replace(/[^\x20-\x7E]/g, '')
    .slice(0, 300);
  for (const to of numbers) {
    try {
      const response = await fetch('https://api.telnyx.com/v2/messages', {
        method: 'POST',
        headers: { Authorization: `Bearer ${telnyxKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: telnyxFrom, to, text }),
      });
      if (!response.ok) throw new Error(`Telnyx API error: ${response.status} - ${await response.text()}`);
    } catch (error) {
      console.error('Car decal order text failed:', error);
    }
  }
}

// Send admin notification email via Resend
async function sendAdminNotification(donation) {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    console.error('RESEND_API_KEY not configured for admin notification');
    return;
  }

  const fromEmail = process.env.RESEND_FROM_EMAIL || 'noreply@wingsofsteel.org';
  const donorName = donation.is_anonymous ? 'Anonymous' : donation.donor_name;

  const amount = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(donation.amount);

  const isRecurring = donation.donation_type === 'recurring';
  const eventTag = donation.event_tag;
  const eventSource = eventTag === 'topgolf-oct-2026' ? 'Topgolf Fundraiser — Oct 25, 2026 (Youth)'
    : eventTag === 'topgolf-youth' ? 'TopGolf Fundraiser — Mar 2026 Youth'
    : eventTag === 'topgolf-adult' ? 'TopGolf Fundraiser — Mar 2026 Adult'
    : eventTag === 'golf-outing' ? 'Tom Brake Memorial Golf Outing'
    : eventTag === 'hockey-for-a-cause' ? 'Hockey for a Cause'
    : eventTag === CAR_DECAL_TAG ? 'Car Decals'
    : eventTag ? eventTag.replace(/-/g, ' ')
    : 'General Donation';

  const adminEmailHtml = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>New Donation Received</title>
    </head>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: #1e3a5f; padding: 20px; text-align: center; border-radius: 10px 10px 0 0;">
        <h1 style="color: #ffd700; margin: 0; font-size: 24px;">💰 New Donation Received!</h1>
      </div>

      <div style="background: #fff; padding: 30px; border: 1px solid #e0e0e0; border-top: none; border-radius: 0 0 10px 10px;">
        <div style="background: #d4edda; padding: 20px; border-radius: 5px; margin-bottom: 20px; text-align: center;">
          <p style="margin: 0; font-size: 32px; font-weight: bold; color: #155724;">${amount}</p>
          <p style="margin: 5px 0 0 0; color: #155724;">${isRecurring ? 'Monthly Recurring Donation' : 'One-Time Donation'}</p>
        </div>

        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Donor:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${donorName}</td>
          </tr>
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Email:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${donation.donor_email}</td>
          </tr>
          ${donation.donor_phone ? `
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Phone:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${donation.donor_phone}</td>
          </tr>
          ` : ''}
          ${donation.company_name ? `
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Company:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${donation.company_name}</td>
          </tr>
          ` : ''}
          ${donation.player_name ? `
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">In Honor Of:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${donation.player_name}</td>
          </tr>
          ` : ''}
          ${donation.team_type ? `
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Team:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${donation.team_type === 'adult' ? 'Adult Team' : 'Youth Team'}</td>
          </tr>
          ` : ''}
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Source:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${eventSource}</td>
          </tr>
          ${donation.ticket_count != null ? `
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Tickets:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${donation.ticket_count} ($${Number(donation.ticket_amount ?? 0).toFixed(2)})</td>
          </tr>
          ` : ''}
          ${Number(donation.addon_donation ?? 0) > 0 ? `
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Add-on donation:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee; color: #b7791f; font-weight: bold;">$${Number(donation.addon_donation).toFixed(2)}</td>
          </tr>
          ` : ''}
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Date:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${new Date(donation.created_at).toLocaleString()}</td>
          </tr>
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Payment ID:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-size: 12px; font-family: monospace;">${donation.stripe_payment_intent_id}</td>
          </tr>
        </table>

        ${donation.message ? `
        <div style="background: #fff3cd; padding: 15px; border-left: 4px solid #ffc107; margin: 20px 0;">
          <p style="margin: 0; font-weight: bold;">Donor Message:</p>
          <p style="margin: 5px 0 0 0; font-style: italic;">"${donation.message}"</p>
        </div>
        ` : ''}

        <p style="text-align: center; margin-top: 20px; color: #666; font-size: 12px;">
          This is an automated notification from the Wings of Steel website.
        </p>
      </div>
    </body>
    </html>
  `;

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: ADMIN_EMAILS,
        subject: `💰 New ${eventSource}: ${amount} from ${donorName}`,
        html: adminEmailHtml,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Resend API error: ${response.status} - ${errorText}`);
    }

    const result = await response.json();
    console.log('Admin notification email sent successfully:', result);
    return result;
  } catch (error) {
    console.error('Error sending admin notification email:', error);
    // Don't throw - we don't want to fail the webhook if admin email fails
  }
}

// Send thank you email via Resend
async function sendThankYouEmail(donation) {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    console.error('RESEND_API_KEY not configured');
    return;
  }

  const fromEmail = process.env.RESEND_FROM_EMAIL || 'noreply@wingsofsteel.org';
  const toEmail = donation.donor_email;
  const donorName = donation.is_anonymous ? 'Valued Supporter' : donation.donor_name;

  const amount = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(donation.amount);

  const isRecurring = donation.donation_type === 'recurring';
  const playerHonor = donation.player_name ? ` in honor of ${donation.player_name}` : '';
  const companyName = donation.company_name ? ` on behalf of ${donation.company_name}` : '';

  const thankYouEventTag = donation.event_tag;
  const thankYouSubject = thankYouEventTag === 'golf-outing'
    ? `Thank You for Registering — Tom Brake Memorial Golf Outing - ${amount}`
    : thankYouEventTag === 'hockey-for-a-cause'
    ? `Thank You — Hockey for a Cause - ${amount}`
    : thankYouEventTag === 'topgolf-oct-2026'
    ? `You're Registered — Topgolf Fundraiser, Oct 25 - ${amount}`
    : thankYouEventTag && thankYouEventTag.startsWith('topgolf')
    ? `Thank You for Registering — TopGolf Fundraiser - ${amount}`
    : `Thank You for Your Donation to Wings of Steel - ${amount}`;

  // Topgolf Oct 2026: the payment can be tickets, a gift, or both. Spell out
  // exactly what the person paid for and what it buys -- a bare "donation of $75"
  // tells a ticket buyer nothing about what they actually signed up for.
  const isTopgolfOct = thankYouEventTag === 'topgolf-oct-2026';
  const ticketCount = donation.ticket_count ?? 0;
  const addonDonation = Number(donation.addon_donation ?? 0);
  const ticketTotal = Number(donation.ticket_amount ?? 0);
  const fmt = (n) => new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(n);

  const emailHtml = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${isTopgolfOct ? "You're Registered — Topgolf Fundraiser" : 'Thank You for Your Donation'}</title>
    </head>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #1e3a5f 0%, #2d4a6b 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
        <h1 style="color: #fff; margin: 0; font-size: 28px;">Thank You!</h1>
      </div>
      
      <div style="background: #fff; padding: 30px; border: 1px solid #e0e0e0; border-top: none; border-radius: 0 0 10px 10px;">
        <p style="font-size: 18px; margin-bottom: 20px;">Dear ${donorName},</p>
        
        ${isTopgolfOct ? `
        <p style="margin-bottom: 20px;">
          You're in! Thank you for supporting the Wings of Steel <strong>youth team</strong> at our Topgolf fundraiser${companyName}.
        </p>

        <div style="background: #e8f5e9; padding: 20px; border-radius: 5px; margin: 20px 0; border-left: 4px solid #2e7d32;">
          <h3 style="margin-top: 0; color: #1b5e20;">Your Support</h3>
          <table style="width: 100%; border-collapse: collapse;">
            ${ticketCount ? `
            <tr>
              <td style="padding: 8px 0;">${ticketCount} &times; event ticket</td>
              <td style="padding: 8px 0; text-align: right;">${fmt(ticketTotal)}</td>
            </tr>
            ` : ''}
            ${addonDonation > 0 ? `
            <tr>
              <td style="padding: 8px 0;">Additional donation to the team</td>
              <td style="padding: 8px 0; text-align: right;">${fmt(addonDonation)}</td>
            </tr>
            ` : ''}
            <tr style="border-top: 2px solid #2e7d32;">
              <td style="padding: 8px 0; font-weight: bold;">Total</td>
              <td style="padding: 8px 0; text-align: right; font-weight: bold;">${amount}</td>
            </tr>
          </table>
        </div>

        <div style="background: #f5f5f5; padding: 20px; border-radius: 5px; margin: 20px 0;">
          <h3 style="margin-top: 0; color: #1e3a5f;">Where &amp; When</h3>
          <p style="margin: 0 0 6px 0;"><strong>Sunday, October 25, 2026 &bull; 11:00 AM - 2:00 PM</strong></p>
          <p style="margin: 0 0 6px 0;">Topgolf Mount Laurel<br>104 Centerton Rd, Mount Laurel, NJ 08054</p>
          <p style="margin: 12px 0 0 0; color: #555; font-size: 14px;">
            Food and drink are available for purchase at the venue. Basket raffle,
            50/50 and silent auction on site.
          </p>
        </div>

        <p style="margin-bottom: 20px;">
          <strong>What your support pays for:</strong> ice time, sled and equipment
          maintenance, and travel for our youth athletes. Wings of Steel has never
          charged a child to play, and money raised at this event is what keeps that
          true for the 2026-2027 season.
        </p>
        ` : `
        <p style="margin-bottom: 20px;">
          On behalf of Wings of Steel, we want to express our heartfelt gratitude for your generous donation of <strong>${amount}</strong>${playerHonor}${companyName}.
        </p>
        `}

        ${isRecurring ? `
        <div style="background: #e3f2fd; padding: 15px; border-radius: 5px; margin: 20px 0;">
          <p style="margin: 0; color: #1976d2; font-weight: bold;">
            Monthly Recurring Donation
          </p>
          <p style="margin: 5px 0 0 0; color: #1976d2;">
            Your donation will be automatically processed each month. You can cancel or modify your recurring donation at any time by contacting us.
          </p>
        </div>
        ` : ''}

        ${isTopgolfOct ? '' : `
        <p style="margin-bottom: 20px;">
          Your support makes it possible for us to provide equipment, ice time, and opportunities to athletes with disabilities. <strong>100% of your donation goes directly to supporting our players</strong> - we cover all processing fees.
        </p>
        `}

        <div style="background: #f5f5f5; padding: 20px; border-radius: 5px; margin: 20px 0;">
          <h3 style="margin-top: 0; color: #1e3a5f;">${isTopgolfOct ? 'Receipt' : 'Donation Details'}</h3>
          <table style="width: 100%; border-collapse: collapse;">
            <tr>
              <td style="padding: 8px 0; font-weight: bold;">Amount:</td>
              <td style="padding: 8px 0; text-align: right;">${amount}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; font-weight: bold;">Type:</td>
              <td style="padding: 8px 0; text-align: right;">${isRecurring ? 'Monthly Recurring' : 'One-Time'}</td>
            </tr>
            ${donation.player_name ? `
            <tr>
              <td style="padding: 8px 0; font-weight: bold;">In Honor Of:</td>
              <td style="padding: 8px 0; text-align: right;">${donation.player_name}</td>
            </tr>
            ` : ''}
            ${donation.company_name ? `
            <tr>
              <td style="padding: 8px 0; font-weight: bold;">Company:</td>
              <td style="padding: 8px 0; text-align: right;">${donation.company_name}</td>
            </tr>
            ` : ''}
            <tr>
              <td style="padding: 8px 0; font-weight: bold;">Date:</td>
              <td style="padding: 8px 0; text-align: right;">${new Date(donation.created_at).toLocaleDateString()}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; font-weight: bold;">Payment ID:</td>
              <td style="padding: 8px 0; text-align: right; font-size: 12px; font-family: monospace;">${donation.stripe_payment_intent_id}</td>
            </tr>
          </table>
        </div>

        ${isTopgolfOct ? `
        <p style="margin-bottom: 20px;">
          <strong>Tax Note:</strong> Wings of Steel is a 501(c)(3) nonprofit organization.
          Event tickets cover goods and services you receive, so they are generally not
          tax-deductible.${addonDonation > 0 ? ` The ${fmt(addonDonation)} you added as a
          donation is.` : ''} Please keep this email for your records and check with your
          tax advisor.
        </p>
        ` : `
        <p style="margin-bottom: 20px;">
          <strong>Tax Deduction:</strong> Wings of Steel is a 501(c)(3) nonprofit organization. This receipt serves as documentation for your tax-deductible donation. Please keep this email for your records.
        </p>
        `}

        ${donation.message ? `
        <div style="background: #fff3cd; padding: 15px; border-left: 4px solid #ffc107; margin: 20px 0;">
          <p style="margin: 0; font-style: italic;">"${donation.message}"</p>
        </div>
        ` : ''}

        <p style="margin-bottom: 20px;">
          ${isTopgolfOct
            ? 'See you at Topgolf on October 25 &mdash; thank you for helping us break barriers and build champions!'
            : 'Thank you again for your generosity and for helping us break barriers and build champions!'}
        </p>

        <p style="margin-bottom: 0;">
          With gratitude,<br>
          <strong>The Wings of Steel Team</strong>
        </p>
      </div>

      <div style="text-align: center; margin-top: 20px; color: #666; font-size: 12px;">
        <p>Wings of Steel<br>
        Email: info@wingsofsteel.org<br>
        Website: <a href="https://wingsofsteel.org" style="color: #1e3a5f;">wingsofsteel.org</a></p>
      </div>
    </body>
    </html>
  `;

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: toEmail,
        subject: thankYouSubject,
        html: emailHtml,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Resend API error: ${response.status} - ${errorText}`);
    }

    const result = await response.json();
    console.log('Thank you email sent successfully:', result);
    return result;
  } catch (error) {
    console.error('Error sending thank you email:', error);
    throw error;
  }
}

