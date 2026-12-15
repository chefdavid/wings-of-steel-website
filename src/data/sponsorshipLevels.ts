// The sponsorship levels the site publishes. One source for the Donate page,
// the /sponsors page, and the "Level" choice in the Sponsors admin screen.
// The names here are also the only `tier` values the sponsors table accepts
// (supabase/migrations/20261215150000_sponsors.sql), so rename both together.

export interface SponsorshipLevel {
  name: SponsorTier;
  amount: string;
  benefits: string[];
  accent: string;
  nameColor: string;
  bg: string;
}

export type SponsorTier = 'Bronze' | 'Silver' | 'Gold' | 'Platinum';

export const sponsorshipLevels: SponsorshipLevel[] = [
  { name: 'Bronze', amount: '$500', benefits: ['Logo on team website', 'Social media recognition', 'Tax-deductible receipt'], accent: 'border-amber-700', nameColor: 'text-amber-700', bg: 'bg-amber-700/10' },
  { name: 'Silver', amount: '$1,000', benefits: ['All Bronze benefits', 'Logo on team banner at events', 'Newsletter feature'], accent: 'border-gray-400', nameColor: 'text-gray-400', bg: 'bg-gray-400/10' },
  { name: 'Gold', amount: '$2,500', benefits: ['All Silver benefits', 'Logo on team jerseys', 'VIP access to team events'], accent: 'border-yellow-400', nameColor: 'text-yellow-400', bg: 'bg-yellow-400/10' },
  { name: 'Platinum', amount: '$5,000+', benefits: ['All Gold benefits', 'Title sponsor recognition', 'Custom partnership opportunities'], accent: 'border-cyan-300', nameColor: 'text-cyan-300', bg: 'bg-cyan-300/10' },
];

/** Highest level first: the order sponsors are shown in. */
export const SPONSOR_TIER_ORDER: SponsorTier[] = ['Platinum', 'Gold', 'Silver', 'Bronze'];

export function tierRank(tier: string | null | undefined): number {
  const i = SPONSOR_TIER_ORDER.indexOf(tier as SponsorTier);
  return i === -1 ? SPONSOR_TIER_ORDER.length : i;
}
