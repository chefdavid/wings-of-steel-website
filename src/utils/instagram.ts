/**
 * Instagram handles are stored bare ("colin_wiederholt07"). Staff may paste
 * "@name" or a full profile link, so everything is reduced to the handle, and
 * anything that is not a valid handle is dropped rather than put in a link.
 */
export function cleanInstagram(input?: string | null): string {
  if (!input) return '';
  let v = input.trim();
  const fromUrl = v.match(/instagram\.com\/([A-Za-z0-9._]+)/i);
  if (fromUrl) v = fromUrl[1];
  v = v.replace(/^@+/, '').replace(/\/+$/, '');
  return /^[A-Za-z0-9._]{1,30}$/.test(v) ? v : '';
}

export const instagramUrl = (handle?: string | null) => {
  const h = cleanInstagram(handle);
  return h ? `https://www.instagram.com/${h}/` : '';
};
