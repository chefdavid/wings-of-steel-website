// Link previews for /player/<slug>.
//
// The site is a single-page app, so Facebook, iMessage and WhatsApp, which do
// not run JavaScript, would see the home page's title and picture for every
// player link. This puts the player's name, one line and photo into the
// <title>, og:* and twitter:* tags of the page Netlify was going to serve
// anyway. scripts/prerender.mjs does the same for fixed routes at build time;
// a player list changes too often for that.
//
// Only public roster data, from the same public view the roster reads
// (player_team_details, see PUBLIC_PLAYER_COLUMNS in src/utils/teamQueries.ts),
// and of that only id, name, number and photo.
//
// Fails open: on any error, or an unknown slug, the normal page goes out
// untouched.

import { findPlayerBySlug, playerPath, playerShareText } from '../../src/utils/playerSlug.ts';

declare const Netlify: { env: { get(name: string): string | undefined } };

const SITE = 'https://wingsofsteel.org';
const COLUMNS = 'id,first_name,last_name,image_url,jersey_number,team_jersey_number';

interface Row {
  id: string;
  first_name: string | null;
  last_name: string | null;
  image_url: string | null;
  jersey_number: number | null;
  team_jersey_number: number | null;
}

const escape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const setMeta = (html: string, attr: 'name' | 'property', key: string, value: string) =>
  html.replace(
    new RegExp(`<meta ${attr}="${key}" content="[^"]*"\\s*/?>`),
    `<meta ${attr}="${key}" content="${escape(value)}">`
  );

async function loadRoster(): Promise<Row[]> {
  const url = Netlify.env.get('VITE_SUPABASE_URL') || Netlify.env.get('SUPABASE_URL');
  const key = Netlify.env.get('VITE_SUPABASE_ANON_KEY') || Netlify.env.get('SUPABASE_ANON_KEY');
  if (!url || !key) throw new Error('Supabase public settings missing');
  const res = await fetch(`${url}/rest/v1/player_team_details?select=${COLUMNS}&team_type=eq.youth`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(2500),
  });
  if (!res.ok) throw new Error(`roster ${res.status}`);
  return res.json();
}

export default async (request: Request, context: { next: () => Promise<Response> }) => {
  const response = await context.next();
  // Set once the body has been read, so a late failure can still send it.
  let original: string | null = null;
  try {
    if (!(response.headers.get('content-type') || '').includes('text/html')) return response;
    const slug = new URL(request.url).pathname.replace(/^\/player\//, '').replace(/\/+$/, '');
    if (!slug || slug.includes('/')) return response;

    const roster = (await loadRoster()).map((r) => ({
      ...r,
      // Same rule as getTeamPlayers: the team number wins.
      jersey_number: r.team_jersey_number || r.jersey_number,
    }));
    const player = findPlayerBySlug(roster, slug);
    if (!player) return response;

    const fullName = `${player.first_name ?? ''} ${player.last_name ?? ''}`.trim();
    const numbered = !!player.jersey_number && player.jersey_number > 0;
    const title = `${fullName}${numbered ? ` #${player.jersey_number}` : ''} | Wings of Steel Sled Hockey`;
    const description = playerShareText(player);
    const pageUrl = `${SITE}${playerPath(player)}`;
    // A 1200x630 picture with the whole photo inside it (player-share-image), so
    // nothing gets cropped. The photo's file name is in the address so that a new
    // photo reads as a new picture to apps that cache by URL.
    const photo = /^https:\/\//.test(player.image_url || '') ? player.image_url! : null;
    const image = photo
      ? `${SITE}/.netlify/functions/player-share-image?id=${player.id}&v=${encodeURIComponent(photo.split('/').pop()!)}`
      : null;

    original = await response.text();
    let html = original;
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${escape(title)}</title>`);
    html = setMeta(html, 'name', 'description', description);
    html = setMeta(html, 'property', 'og:type', 'profile');
    html = setMeta(html, 'property', 'og:url', pageUrl);
    html = setMeta(html, 'property', 'og:title', title);
    html = setMeta(html, 'property', 'og:description', description);
    html = setMeta(html, 'property', 'twitter:url', pageUrl);
    html = setMeta(html, 'property', 'twitter:title', title);
    html = setMeta(html, 'property', 'twitter:description', description);
    if (image) {
      html = setMeta(html, 'property', 'og:image', image);
      html = setMeta(html, 'property', 'twitter:image', image);
      html = setMeta(html, 'property', 'og:image:width', '1200');
      html = setMeta(html, 'property', 'og:image:height', '630');
    }
    html = html.replace(/<link rel="canonical" href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${pageUrl}" />`);

    const headers = new Headers(response.headers);
    headers.delete('content-length');
    headers.delete('etag');
    headers.set('cache-control', 'public, max-age=0, must-revalidate');
    return new Response(html, { status: response.status, headers });
  } catch (error) {
    console.error('player-meta:', error);
    return original === null
      ? response
      : new Response(original, { status: response.status, headers: response.headers });
  }
};

export const config = { path: '/player/*' };
