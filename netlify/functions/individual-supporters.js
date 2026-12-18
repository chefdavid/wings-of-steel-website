import { createClient } from '@supabase/supabase-js';

// The individual supporters listed on /sponsors, under the businesses.
//
// Public and read-only. It returns short display names only ("Sue M."): never
// an email, an amount or a date. Owner's call, 2026-12-18: everyone who made a
// general donation as themselves, unless they ticked anonymous on any gift.
// Gifts with a company name belong to the corporate list (the sponsors table).

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Content-Type': 'application/json',
  'Cache-Control': 'public, max-age=300',
};

const norm = (value) => String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();

const capital = (word) => word.charAt(0).toUpperCase() + word.slice(1);

// "sue miller" -> "Sue M."
const displayName = (donorName) => {
  const parts = String(donorName || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return null;
  const first = capital(parts[0].slice(0, 20));
  return parts.length > 1 ? `${first} ${parts[parts.length - 1][0].toUpperCase()}.` : first;
};

export const handler = async (event) => {
  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  }
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error('individual-supporters: Supabase service-role credentials are missing');
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Not available right now.' }) };
  }
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data, error } = await supabase
    .from('donations')
    .select('donor_name, donor_email, company_name, is_anonymous, event_tag')
    .eq('payment_status', 'succeeded');
  if (error) {
    console.error('individual-supporters:', error);
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Not available right now.' }) };
  }

  const keyOf = (gift) => norm(gift.donor_email) || norm(gift.donor_name);
  const hidden = new Set(data.filter((g) => g.is_anonymous).map(keyOf));
  const people = new Map(); // full name -> display name, so one person shows once
  for (const gift of data) {
    const isGift = !gift.event_tag || gift.event_tag === 'general-donation';
    if (!isGift || norm(gift.company_name) || hidden.has(keyOf(gift))) continue;
    const shown = displayName(gift.donor_name);
    if (shown) people.set(norm(gift.donor_name), shown);
  }
  const names = [...people.values()].sort((a, b) => a.localeCompare(b));
  return { statusCode: 200, headers, body: JSON.stringify({ names }) };
};
