import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';
import { fulfillStoreOrder } from '../lib/storeFulfillment.js';

const stripeKey = process.env.STRIPE_SECRET_KEY;
const stripe = stripeKey
  ? new Stripe(stripeKey, { apiVersion: '2023-10-16' })
  : null;

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(supabaseUrl, supabaseServiceKey);

const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

export const handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      body: JSON.stringify({ error: 'Method not allowed' }),
    };
  }

  try {
    let stripeEvent;

    if (webhookSecret) {
      const sig = event.headers['stripe-signature'];
      try {
        stripeEvent = stripe.webhooks.constructEvent(
          event.body,
          sig,
          webhookSecret,
        );
      } catch (err) {
        console.error('Webhook signature verification failed:', err.message);
        return {
          statusCode: 400,
          body: JSON.stringify({ error: 'Webhook signature verification failed' }),
        };
      }
    } else {
      stripeEvent = JSON.parse(event.body);
    }

    switch (stripeEvent.type) {
      case 'payment_intent.succeeded': {
        const paymentIntent = stripeEvent.data.object;
        const metadataType = paymentIntent.metadata?.type;
        console.log(
          'Payment succeeded:',
          paymentIntent.id,
          'type:',
          metadataType || '(none)',
        );

        if (paymentIntent.metadata?.event === 'pizza-pins-pop-2024') {
          try {
            const { error } = await supabase
              .from('event_registrations')
              .update({
                payment_status: 'completed',
                updated_at: new Date().toISOString(),
              })
              .eq('payment_intent_id', paymentIntent.id);
            if (error) console.error('event_registrations update error:', error);
          } catch (dbError) {
            console.error('Database error:', dbError);
          }
        } else if (metadataType === 'printify') {
          await fulfillStoreOrder(supabase, paymentIntent);
        }
        break;
      }

      case 'payment_intent.payment_failed': {
        const failedPayment = stripeEvent.data.object;
        const metadataType = failedPayment.metadata?.type;
        console.log('Payment failed:', failedPayment.id);

        if (failedPayment.metadata?.event === 'pizza-pins-pop-2024') {
          try {
            const { error } = await supabase
              .from('event_registrations')
              .update({
                payment_status: 'failed',
                updated_at: new Date().toISOString(),
              })
              .eq('payment_intent_id', failedPayment.id);
            if (error) console.error('event_registrations update error:', error);
          } catch (dbError) {
            console.error('Database error:', dbError);
          }
        } else if (metadataType === 'printify') {
          await supabase
            .from('store_orders')
            .update({
              status: 'failed',
              error_message: 'payment_intent.payment_failed',
            })
            .eq('payment_intent_id', failedPayment.id);
        }
        break;
      }

      default:
        console.log(`Unhandled event type ${stripeEvent.type}`);
    }

    return {
      statusCode: 200,
      body: JSON.stringify({ received: true }),
    };
  } catch (error) {
    console.error('Webhook error:', error);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: 'Webhook handler error' }),
    };
  }
};
