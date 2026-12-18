import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';

// The picture Facebook, iMessage and WhatsApp show for a player's page.
//
// Player photos are tall or square, and those apps crop to a wide 1200x630
// box, which cut heads off. This builds that box with the whole photo inside
// it, over a blurred and darkened copy of the same photo.
//
// Takes a player id only, never a URL, so it can't be used to fetch anything
// but roster photos.

const W = 1200;
const H = 630;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function composeShareImage(source) {
  const upright = await sharp(source).rotate().toBuffer();
  const backdrop = await sharp(upright).resize(W, H, { fit: 'cover' }).blur(30).modulate({ brightness: 0.45 }).toBuffer();
  const photo = await sharp(upright).resize(W, H, { fit: 'inside' }).toBuffer();
  return sharp(backdrop).composite([{ input: photo, gravity: 'centre' }]).jpeg({ quality: 82 }).toBuffer();
}

export const handler = async (event) => {
  const id = event.queryStringParameters?.id || '';
  if (!UUID.test(id)) return { statusCode: 400, body: 'Bad player id' };
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { statusCode: 500, body: 'Not available' };

  try {
    const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data, error } = await supabase.from('players').select('image_url').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!/^https:\/\//.test(data?.image_url || '')) return { statusCode: 404, body: 'No photo' };
    const res = await fetch(data.image_url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`photo ${res.status}`);
    const image = await composeShareImage(Buffer.from(await res.arrayBuffer()));
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' },
      body: image.toString('base64'),
      isBase64Encoded: true,
    };
  } catch (err) {
    console.error('player-share-image:', err);
    return { statusCode: 500, body: 'Not available' };
  }
};
