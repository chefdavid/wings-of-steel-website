import { createClient } from '@supabase/supabase-js';

// Read-only list of store (Printify) orders for the admin Store Orders screen
// and the Home screen. store_orders has row-level security on and no public
// policy (migration 008), so the browser's anon key cannot read it; this uses
// the service-role key instead.
//
// WARNING: this endpoint has no login in front of it, because the admin itself
// has none yet (AdminAuth.tsx lets any sign-in through). Anyone who knows this
// URL can read the orders, including customer emails and shipping addresses.
// Same trade-off as alumni-game-list.js. When the admin login is fixed, check
// the caller here. It only reads; it never changes an order.

// printify_response is left out on purpose: it is large and not needed to list orders.
const COLUMNS =
  'id, created_at, status, customer_email, shipping_address, line_items, subtotal_cents, shipping_cents, tax_cents, donation_amount_cents, fee_cover_cents, total_cents, printify_order_id, error_message';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error('admin-store-orders: Supabase service-role credentials are missing');
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Store orders are not available right now.' }) };
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data, error } = await supabase
    .from('store_orders')
    .select(COLUMNS)
    .order('created_at', { ascending: false })
    .limit(500);

  if (error) {
    console.error('admin-store-orders: query failed', error);
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Could not load the store orders.' }) };
  }

  return { statusCode: 200, headers, body: JSON.stringify({ orders: data || [] }) };
};
