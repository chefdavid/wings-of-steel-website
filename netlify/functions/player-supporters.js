import { createClient } from '@supabase/supabase-js';
import { noteFrom } from '../lib/playerNotes.js';

// Who has given in honor of each player and coach, for the roster cards.
//
// Public and read-only. It returns a head count, short display names ("Sue M.")
// and, for players, the notes donors left them: never an email, a phone number
// or an amount. A supporter is one donor, so a monthly gift counts once however
// many times it renews.
//
// Notes (owner's ask, 2026-12-30): see netlify/lib/playerNotes.js for which
// messages qualify. They are signed by the same rule as the names, so an
// anonymous donor's note is shown without a name.
//
// The honoree on a donation is free text. Gifts started from a card carry the
// exact roster name; a name typed on the donate page is matched as well as it
// can be (see match()) and left out when it fits nobody.
//
// Have My Back orders are the exception: one order can back several people, so
// their player_name is a summary ("#20 Jack Ashby; #22 Logan Ashby"). Those are
// counted from have_my_back_backings, which links each person by id.

// Donors before this date were never told their name would be shown, so they
// are counted but not named. The donate form has carried the notice since.
const NAMES_FROM = '2026-12-15T00:00:00Z';
const MAX_NAMES = 12;
const MAX_NOTES = 30;

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Content-Type': 'application/json',
  'Cache-Control': 'public, max-age=300',
};

const norm = (value) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/#\s*\d+/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const distance = (a, b) => {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length];
};

// One person in `pool` or null. Exact full name first, then a lone first name
// that only one person has, then a full name within two typos of only one.
const matchIn = (name, pool) => {
  const exact = pool.filter((p) => p.full === name);
  if (exact.length === 1) return exact[0];
  if (!name.includes(' ')) {
    const byFirst = pool.filter((p) => p.first === name);
    return byFirst.length === 1 ? byFirst[0] : null;
  }
  const close = pool.filter((p) => distance(p.full, name) <= 2);
  return close.length === 1 ? close[0] : null;
};

const match = (raw, players, coaches) => {
  let name = norm(raw);
  if (!name) return null;
  if (name.startsWith('coach ')) {
    name = name.slice(6);
    return matchIn(name, coaches);
  }
  return matchIn(name, players) || matchIn(name, coaches);
};

// "Sue Miller" -> "Sue M."
const displayName = (donorName) => {
  const parts = String(donorName || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return null;
  const first = parts[0].slice(0, 20);
  return parts.length > 1 ? `${first} ${parts[parts.length - 1][0].toUpperCase()}.` : first;
};

const person = (kind) => (row) => {
  const first = row.first_name || row.name?.split(' ')[0] || '';
  const last = row.last_name || row.name?.split(' ').slice(1).join(' ') || '';
  return { kind, id: row.id, firstName: first.slice(0, 30), first: norm(first), full: norm(`${first} ${last}`) };
};

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error('player-supporters: Supabase service-role credentials are missing');
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Not available right now.' }) };
  }
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const [playersRes, coachesRes, donationsRes, backingsRes] = await Promise.all([
      supabase.from('players').select('id, first_name, last_name'),
      supabase.from('coaches').select('id, name, first_name, last_name'),
      supabase
        .from('donations')
        .select('id, donor_name, donor_email, player_name, is_anonymous, created_at, event_tag, message, show_on_site, entered_by')
        .eq('payment_status', 'succeeded')
        .not('player_name', 'is', null)
        .neq('player_name', '')
        .order('created_at', { ascending: true }),
      supabase
        .from('have_my_back_backings')
        .select('donation_id, player_id, coach_id, donations!inner(donor_name, donor_email, payment_status)')
        .eq('donations.payment_status', 'succeeded'),
    ]);
    const failed = playersRes.error || coachesRes.error || donationsRes.error || backingsRes.error;
    if (failed) throw failed;

    const players = playersRes.data.map(person('players'));
    const coaches = coachesRes.data.map(person('coaches'));

    // honoree -> donor -> display name (null = counted, not named)
    const byHonoree = new Map();
    const addDonor = (kind, id, gift, shown) => {
      const key = `${kind}:${id}`;
      if (!byHonoree.has(key)) byHonoree.set(key, new Map());
      const donors = byHonoree.get(key);
      const donor = norm(gift.donor_email) || norm(gift.donor_name) || `gift-${donors.size}`;
      if (!donors.has(donor) || (shown && !donors.get(donor))) donors.set(donor, shown);
    };

    // player id -> notes, newest first
    const notesByPlayer = new Map();
    const addNote = (id, text, from) => {
      if (!notesByPlayer.has(id)) notesByPlayer.set(id, []);
      const notes = notesByPlayer.get(id);
      if (!notes.some((n) => n.text === text && n.from === from)) notes.unshift({ text, from });
    };

    const linked = new Set(backingsRes.data.map((b) => b.donation_id));
    for (const gift of donationsRes.data) {
      if (linked.has(gift.id)) continue; // counted by id below
      const who = match(gift.player_name, players, coaches);
      if (!who) continue;
      // Buying a decal with a player's number counts as supporting that player
      // (owner's call, 2026-12-14). Only the donate form tells people their name
      // will show, so buyers from other checkouts are counted but not named.
      const isGift = !gift.event_tag || gift.event_tag === 'general-donation';
      const mayName = isGift && !gift.is_anonymous && gift.created_at >= NAMES_FROM;
      const shown = mayName ? displayName(gift.donor_name) : null;
      addDonor(who.kind, who.id, gift, shown);
      const note = who.kind === 'players' ? noteFrom(gift) : null;
      if (note) addNote(who.id, note, shown);
    }
    // A shirt for "whoever needs it most" has neither id and counts for nobody.
    for (const b of backingsRes.data) {
      if (b.player_id) addDonor('players', b.player_id, b.donations, null);
      else if (b.coach_id) addDonor('coaches', b.coach_id, b.donations, null);
    }

    const out = { players: {}, coaches: {} };
    for (const [key, donors] of byHonoree) {
      const [kind, id] = key.split(':');
      const names = [...donors.values()].filter(Boolean).slice(0, MAX_NAMES);
      out[kind][id] = { count: donors.size, names };
    }
    for (const [id, notes] of notesByPlayer) out.players[id].notes = notes.slice(0, MAX_NOTES);

    // ?name=<text>: the donate page knows only a typed name, so resolve it with
    // the same match() the donations use. Same data as above, nothing new.
    const lookup = event.queryStringParameters?.name;
    if (lookup !== undefined) {
      const who = match(String(lookup).slice(0, 80), players, coaches);
      const found = who && (out[who.kind][who.id] || { count: 0, names: [] });
      const result = who
        ? { kind: who.kind, id: who.id, firstName: who.firstName, count: found.count, names: found.names }
        : null;
      return { statusCode: 200, headers, body: JSON.stringify({ match: result }) };
    }
    return { statusCode: 200, headers, body: JSON.stringify(out) };
  } catch (error) {
    console.error('player-supporters:', error);
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Not available right now.' }) };
  }
};
