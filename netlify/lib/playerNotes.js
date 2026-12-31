// Which donation messages are shown as notes on a player's card.
//
// `donations.message` is mostly people's own words, but staff and other
// checkouts write there too ("Paper form, paid by check #12", "Golf Outing
// Sponsorship: ..."). Only a donor's own words may reach a child's card, so
// this errs on the side of leaving a message out.

const NOTE_MAX = 400;

// Says what the money is for, or how it was paid. Not a note to a player.
const BOOKKEEPING = [
  /^paper form\b/i,
  /^(added|entered) manually\b/i,
  /^golf outing sponsorship\b/i,
  /^paid (by|with|in)\b/i,
  /^(baskets?|50\s*\/\s*50|raffles?|tickets?)[.!]?$/i,
  /^this (is|donation is) for the charity game\b/i,
];

// Links, emails and phone numbers do not belong on a child's page.
const CONTACT = [
  /https?:|www\./i,
  /\S+@\S+/,
  /\b[a-z0-9-]+\.(com|net|org|io|co|us|info|biz|me|ru|xyz|shop)\b/i,
  /(\d[\s().-]*){7,}/,
];

/** The note to show for one paid gift, or null when there is none. */
export function noteFrom(gift) {
  // Only the donation form asks for a message to the players. An admin entry
  // (entered_by) is staff wording, and show_on_site = false is "hide this".
  if (gift.event_tag && gift.event_tag !== 'general-donation') return null;
  if (gift.entered_by || gift.show_on_site === false) return null;
  const text = String(gift.message || '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  if (BOOKKEEPING.some((p) => p.test(text)) || CONTACT.some((p) => p.test(text))) return null;
  const letters = [...text];
  return letters.length > NOTE_MAX ? `${letters.slice(0, NOTE_MAX).join('').trimEnd()}…` : text;
}
