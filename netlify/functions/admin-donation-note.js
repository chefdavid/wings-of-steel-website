import { createClient } from '@supabase/supabase-js';
import { createHash, timingSafeEqual } from 'node:crypto';

// Hides or shows one donor's note on a player's card
// (Donations screen, src/components/admin/DonationManagement.tsx).
//
// POST { donationId, show: boolean }  ->  donations.show_on_site
//
// The gift itself, the supporter count and the donor's name do not change.
// The admin login lets anyone in, so the call must carry the admin passcode in
// `x-admin-passcode`, the same one the Have My Back screen uses: Netlify env
// ADMIN_PASSCODE, or SPONSORS_ADMIN_PASSCODE. With neither set it is refused.

const headers = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};
const json = (statusCode, body) => ({ statusCode, headers, body: JSON.stringify(body) });
const isUuid = (value) =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const digest = (value) => createHash('sha256').update(String(value)).digest();

export const handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

  const expected = process.env.ADMIN_PASSCODE || process.env.SPONSORS_ADMIN_PASSCODE;
  if (!expected) return json(503, { error: 'Saving is switched off until an admin passcode is set in Netlify (ADMIN_PASSCODE).' });
  const given = event.headers?.['x-admin-passcode'] || '';
  if (!given || !timingSafeEqual(digest(given), digest(expected))) {
    return json(401, { code: 'passcode', error: given ? 'That passcode is not right.' : 'Enter the admin passcode to save.' });
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return json(400, { error: 'That did not save. Please try again.' });
  }
  if (!isUuid(body.donationId) || typeof body.show !== 'boolean') {
    return json(400, { error: 'That did not save. Please try again.' });
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error('admin-donation-note: Supabase service-role credentials are missing');
    return json(500, { error: 'Not available right now.' });
  }
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Donation-form gifts only: on a Have My Back order this column controls the
  // printed name, which has its own screen.
  const { data, error } = await supabase
    .from('donations')
    .update({ show_on_site: body.show, updated_at: new Date().toISOString() })
    .eq('id', body.donationId)
    .or('event_tag.is.null,event_tag.eq.general-donation')
    .select('id, show_on_site')
    .maybeSingle();
  if (error) {
    console.error('admin-donation-note:', error);
    return json(500, { error: 'That did not save. Please try again.' });
  }
  if (!data) return json(404, { error: 'That donation was not found.' });
  return json(200, { show: data.show_on_site });
};
