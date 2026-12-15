import { createClient } from '@supabase/supabase-js';
import { createHash, timingSafeEqual } from 'node:crypto';

// Sponsors admin (src/components/admin/SponsorsAdmin.tsx).
//
// GET  -> every sponsor, hidden ones included (the public anon key can only
//         see rows with is_visible = true, migration 20261215150000).
// POST -> { action: 'save' | 'delete' | 'reorder', ... } changes sponsors.
//
// The sponsors table has no public write policy; this function writes with
// the service-role key.
//
// WHAT PROTECTS WRITES: the admin login (AdminAuth.tsx) lets anyone in, so
// this function does not trust the admin screen. Every POST must carry the
// passcode in the `x-admin-passcode` header, matching the Netlify env var
// SPONSORS_ADMIN_PASSCODE. If that env var is not set, all writes are refused
// (fail closed): a sponsor link appears in the footer of every page, so an
// open write would let anyone put any link on the whole site.
//
// WHAT IS NOT PROTECTED: GET has no check, so anyone who finds this URL can
// see the list, including hidden sponsors (names, links, levels; no contact
// details are stored here). There is no rate limit on passcode guesses.
// When the admin login is fixed, check the caller here instead.

const TIERS = ['Platinum', 'Gold', 'Silver', 'Bronze'];
const COLUMNS = 'id, name, logo_url, website_url, tier, blurb, sort_order, is_visible, created_at, updated_at';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Passcode',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};

const json = (statusCode, body) => ({ statusCode, headers, body: JSON.stringify(body) });

function getClient() {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return null;
  return createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

const digest = (value) => createHash('sha256').update(String(value)).digest();

function passcodeOk(event) {
  const expected = process.env.SPONSORS_ADMIN_PASSCODE;
  if (!expected) return { ok: false, reason: 'not-set' };
  const given = event.headers?.['x-admin-passcode'] || event.headers?.['X-Admin-Passcode'] || '';
  if (!given) return { ok: false, reason: 'missing' };
  return timingSafeEqual(digest(given), digest(expected)) ? { ok: true } : { ok: false, reason: 'wrong' };
}

// Missing table (migration not applied yet) -> a plain message, not a crash.
function isMissingTable(error) {
  return error?.code === '42P01' || error?.code === 'PGRST205' || /does not exist|schema cache/i.test(error?.message || '');
}

function cleanText(value, max) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text ? text.slice(0, max) : null;
}

// Accepts "example.com" as well as "https://example.com". Anything that is
// not an http(s) link (javascript:, data:, ...) is refused.
function cleanUrl(value) {
  const text = cleanText(value, 500);
  if (!text) return { value: null };
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return { error: true };
    return { value: url.toString() };
  } catch {
    return { error: true };
  }
}

function cleanSponsor(input) {
  const name = cleanText(input?.name, 120);
  if (!name) return { error: 'Please enter the business name.' };

  const website = cleanUrl(input?.website_url);
  if (website.error) return { error: 'The website address does not look right.' };
  const logo = cleanUrl(input?.logo_url);
  if (logo.error) return { error: 'The logo link does not look right.' };

  const tier = cleanText(input?.tier, 20);
  if (tier && !TIERS.includes(tier)) return { error: 'Please pick a level from the list.' };

  const sortOrder = Number.parseInt(input?.sort_order, 10);

  return {
    row: {
      name,
      website_url: website.value,
      logo_url: logo.value,
      tier: tier || null,
      blurb: cleanText(input?.blurb, 300),
      sort_order: Number.isFinite(sortOrder) ? sortOrder : 0,
      is_visible: input?.is_visible === true,
    },
  };
}

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };

  const supabase = getClient();
  if (!supabase) {
    console.error('admin-sponsors: Supabase service-role credentials are missing');
    return json(500, { error: 'Sponsors are not available right now.' });
  }

  if (event.httpMethod === 'GET') {
    const { data, error } = await supabase
      .from('sponsors')
      .select(COLUMNS)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });
    if (error) {
      console.error('admin-sponsors: list failed', error);
      return json(isMissingTable(error) ? 503 : 500, { error: 'Could not load the sponsors.' });
    }
    return json(200, { sponsors: data || [] });
  }

  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

  const auth = passcodeOk(event);
  if (!auth.ok) {
    if (auth.reason === 'not-set') {
      return json(403, { error: 'Saving sponsors is switched off until the admin passcode is set up.', code: 'passcode-not-set' });
    }
    return json(401, { error: 'That passcode is not right.', code: 'passcode' });
  }

  let payload;
  try {
    payload = JSON.parse(event.body || '{}');
  } catch {
    return json(400, { error: 'Bad request' });
  }

  try {
    if (payload.action === 'save') {
      const cleaned = cleanSponsor(payload.sponsor);
      if (cleaned.error) return json(400, { error: cleaned.error });

      const id = payload.sponsor?.id;
      const query = id
        ? supabase.from('sponsors').update(cleaned.row).eq('id', id).select(COLUMNS)
        : supabase.from('sponsors').insert([cleaned.row]).select(COLUMNS);
      const { data, error } = await query;
      if (error) throw error;
      if (!data?.length) return json(404, { error: 'That sponsor was not found. Reload and try again.' });
      return json(200, { sponsor: data[0] });
    }

    if (payload.action === 'delete') {
      if (!payload.id) return json(400, { error: 'Missing sponsor' });
      const { error } = await supabase.from('sponsors').delete().eq('id', payload.id);
      if (error) throw error;
      return json(200, { ok: true });
    }

    // [{ id, sort_order }, ...] -- the up/down buttons send the two rows they swap.
    if (payload.action === 'reorder') {
      const items = Array.isArray(payload.items) ? payload.items.slice(0, 200) : [];
      for (const item of items) {
        const sortOrder = Number.parseInt(item?.sort_order, 10);
        if (!item?.id || !Number.isFinite(sortOrder)) continue;
        const { error } = await supabase.from('sponsors').update({ sort_order: sortOrder }).eq('id', item.id);
        if (error) throw error;
      }
      return json(200, { ok: true });
    }

    return json(400, { error: 'Unknown action' });
  } catch (error) {
    console.error('admin-sponsors: write failed', error);
    return json(isMissingTable(error) ? 503 : 500, { error: 'Could not save. Please try again.' });
  }
};
