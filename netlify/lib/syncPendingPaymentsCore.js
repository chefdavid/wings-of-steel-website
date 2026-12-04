// Shared by sync-pending-payments (the admin "Sync Payments" button) and
// sync-pending-payments-daily (the scheduled run).
//
// A donations row is written as 'pending' the moment someone reaches the card
// form, before they pay. If they walk away, Stripe leaves the payment intent
// open indefinitely and nothing ever resolved the row. This checks every
// pending row against Stripe and settles it:
//
//   Stripe says succeeded            -> 'succeeded' (the webhook was missed)
//   Stripe says canceled             -> 'failed'
//   still unpaid, older than a day   -> 'canceled'  (shown as "Abandoned")
//   still unpaid, under a day old    -> left 'pending'
//
// 'canceled' is already allowed by donations_payment_status_check, so no
// schema change is needed. The Stripe payment intent itself is left alone: if
// the donor comes back and pays on the same intent, donation-webhook matches
// on stripe_payment_intent_id and flips the row to 'succeeded' regardless.

const ABANDONED_AFTER_MS = 24 * 60 * 60 * 1000;

const UNPAID_STATUSES = [
  'requires_payment_method',
  'requires_confirmation',
  'requires_action',
];

export async function syncPendingPayments(stripe, supabase) {
  if (!stripe) {
    throw new Error('Stripe not configured');
  }

  const { data: pendingDonations, error: fetchError } = await supabase
    .from('donations')
    .select('*')
    .eq('payment_status', 'pending');

  if (fetchError) {
    throw fetchError;
  }

  console.log(`Found ${pendingDonations?.length || 0} pending payments to sync`);

  const results = {
    total: pendingDonations?.length || 0,
    updated: 0,
    stillPending: 0,
    abandoned: 0,
    failed: 0,
    errors: [],
    details: [],
  };

  const setStatus = (id, payment_status) =>
    supabase
      .from('donations')
      .update({ payment_status, updated_at: new Date().toISOString() })
      .eq('id', id);

  for (const donation of pendingDonations || []) {
    try {
      if (!donation.stripe_payment_intent_id) {
        results.errors.push(`Donation ${donation.id} has no payment intent ID`);
        continue;
      }

      const paymentIntent = await stripe.paymentIntents.retrieve(
        donation.stripe_payment_intent_id
      );

      console.log(`Donation ${donation.id} (${donation.event_tag || 'general'}): Stripe status = ${paymentIntent.status}`);

      const detail = {
        id: donation.id,
        name: donation.donor_name,
        amount: donation.amount,
        event_tag: donation.event_tag || 'general',
        stripe_status: paymentIntent.status,
      };

      if (paymentIntent.status === 'succeeded') {
        const { error } = await setStatus(donation.id, 'succeeded');
        if (error) {
          results.errors.push(`Failed to update donation ${donation.id}: ${error.message}`);
        } else {
          results.updated++;
          results.details.push({ ...detail, email: donation.donor_email, status: 'updated to succeeded' });
        }
      } else if (UNPAID_STATUSES.includes(paymentIntent.status)) {
        const ageMs = Date.now() - new Date(donation.created_at).getTime();
        if (ageMs > ABANDONED_AFTER_MS) {
          const { error } = await setStatus(donation.id, 'canceled');
          if (error) {
            results.errors.push(`Failed to update donation ${donation.id}: ${error.message}`);
          } else {
            results.abandoned++;
            results.details.push({ ...detail, status: 'marked as abandoned' });
          }
        } else {
          results.stillPending++;
          results.details.push({ ...detail, status: 'still pending - started under a day ago' });
        }
      } else if (paymentIntent.status === 'canceled') {
        const { error } = await setStatus(donation.id, 'failed');
        if (error) {
          results.errors.push(`Failed to update donation ${donation.id}: ${error.message}`);
        } else {
          results.failed++;
          results.details.push({ ...detail, status: 'marked as failed' });
        }
      } else {
        // 'processing' (bank debits in flight) and anything new: leave it.
        results.stillPending++;
        results.details.push({ ...detail, status: 'still pending' });
      }
    } catch (stripeError) {
      results.errors.push(`Error checking donation ${donation.id}: ${stripeError.message}`);
    }
  }

  return results;
}
