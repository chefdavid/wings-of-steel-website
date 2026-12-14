// Shared by stripe-webhook (payment_intent.succeeded) and confirm-store-order
// (called by the storefront right after Stripe confirms the payment). Either
// can arrive first, or both at once, so the row is claimed before anything is
// sent to Printify.
//
// store_orders.status: pending -> processing -> fulfilled | failed
// There is no CHECK constraint on status (migration 008), so 'processing' is
// allowed without a schema change.

const PRINTIFY_API_TOKEN =
  process.env.PRINTIFY_API_KEY ||
  process.env.PRINTIFY_API_TOKEN ||
  process.env.VITE_PRINTIFY_API_TOKEN;
const PRINTIFY_SHOP_ID =
  process.env.PRINTIFY_SHOP_ID || process.env.VITE_PRINTIFY_SHOP_ID;

const ORDER_NOTIFICATION_URL =
  process.env.URL // Netlify sets this to the deploy URL
    ? `${process.env.URL}/.netlify/functions/send-order-notification`
    : null;

const printifyFetch = async (path, body) => {
  const response = await fetch(`https://api.printify.com/v1${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${PRINTIFY_API_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  return { ok: response.ok, status: response.status, data, text };
};

export async function fulfillStoreOrder(supabase, paymentIntent) {
  const piId = paymentIntent.id;

  const markFailed = async (message, extra = {}) => {
    await supabase
      .from('store_orders')
      .update({
        status: 'failed',
        error_message: message,
        updated_at: new Date().toISOString(),
        ...extra,
      })
      .eq('payment_intent_id', piId);
  };

  // Claim the row. Only one caller can flip pending -> processing; the other
  // gets zero rows back and stops, so one payment never makes two Printify orders.
  const { data: claimed, error: claimError } = await supabase
    .from('store_orders')
    .update({ status: 'processing', updated_at: new Date().toISOString() })
    .eq('payment_intent_id', piId)
    .eq('status', 'pending')
    .select('*');

  if (claimError) {
    console.error('store_orders claim failed:', claimError);
    return { result: 'error' };
  }
  if (!claimed || claimed.length === 0) {
    const { data: existing } = await supabase
      .from('store_orders')
      .select('status')
      .eq('payment_intent_id', piId)
      .maybeSingle();
    if (!existing) {
      console.error('No store_orders row for payment_intent', piId);
      return { result: 'not_found' };
    }
    console.log(`Order not pending (${existing.status}), skipping:`, piId);
    return { result: 'skipped', status: existing.status };
  }
  const order = claimed[0];

  if (!PRINTIFY_API_TOKEN || !PRINTIFY_SHOP_ID) {
    console.error('Printify credentials missing in function environment');
    await markFailed('Printify credentials not configured');
    return { result: 'failed' };
  }

  const printifyOrder = {
    external_id: piId,
    label: `WoS-${piId.slice(-8)}`,
    line_items: order.line_items.map((item) => ({
      product_id: item.product_id,
      variant_id: item.variant_id,
      quantity: item.quantity,
    })),
    shipping_method: 1,
    send_shipping_notification: true,
    address_to: order.shipping_address,
  };

  // 1. Create the Printify order. It stays a draft until step 2.
  let printifyResult;
  try {
    const res = await printifyFetch(
      `/shops/${PRINTIFY_SHOP_ID}/orders.json`,
      printifyOrder,
    );
    printifyResult = res.data;
    if (!res.ok) {
      console.error('Printify order failed:', res.status, printifyResult);
      await markFailed(
        `Printify ${res.status}: ${printifyResult?.message || res.text || 'unknown error'}`,
        { printify_response: printifyResult },
      );
      return { result: 'failed' };
    }
  } catch (err) {
    console.error('Printify fetch threw:', err);
    await markFailed(`Printify fetch error: ${err.message}`);
    return { result: 'failed' };
  }

  const printifyOrderId =
    printifyResult?.id || printifyResult?.data?.id || null;

  if (!printifyOrderId) {
    await markFailed(
      'Printify order created but response had no id; check Printify for external_id ' +
        piId,
      { printify_response: printifyResult },
    );
    return { result: 'failed' };
  }

  // 2. Send it to production so it prints and ships with no human step.
  try {
    const res = await printifyFetch(
      `/shops/${PRINTIFY_SHOP_ID}/orders/${printifyOrderId}/send_to_production.json`,
      {},
    );
    if (!res.ok) {
      console.error('Printify send_to_production failed:', res.status, res.data);
      await markFailed(
        `Printify order ${printifyOrderId} created but send_to_production failed (${res.status}: ${
          res.data?.message || res.text || 'unknown error'
        }). Send it to production by hand.`,
        { printify_order_id: printifyOrderId, printify_response: printifyResult },
      );
      return { result: 'failed', printifyOrderId };
    }
    // The response is the order itself; keep it as the latest state.
    printifyResult = res.data?.id ? res.data : printifyResult;
  } catch (err) {
    console.error('Printify send_to_production threw:', err);
    await markFailed(
      `Printify order ${printifyOrderId} created but send_to_production errored (${err.message}). Send it to production by hand.`,
      { printify_order_id: printifyOrderId, printify_response: printifyResult },
    );
    return { result: 'failed', printifyOrderId };
  }

  await supabase
    .from('store_orders')
    .update({
      status: 'fulfilled',
      printify_order_id: printifyOrderId,
      printify_response: printifyResult,
      error_message: null,
      updated_at: new Date().toISOString(),
    })
    .eq('payment_intent_id', piId);

  if (ORDER_NOTIFICATION_URL) {
    try {
      await fetch(ORDER_NOTIFICATION_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer: order.shipping_address,
          items: order.line_items.map((item) => ({
            title: item.title,
            variant: item.variant_title,
            quantity: item.quantity,
            price: item.price,
          })),
          total: order.total_cents,
          paymentId: piId,
        }),
      });
    } catch (notifyErr) {
      console.error('Admin notification failed:', notifyErr);
    }
  }

  return { result: 'fulfilled', printifyOrderId };
}
