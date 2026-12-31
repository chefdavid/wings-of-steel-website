// Have My Back for Nationals (2026-27): a supporter pays to have a name printed on the back
// of a player's or coach's "Have My Back" T-shirt. One payment can back
// several people; the price is per shirt, or a flat $500 puts one name on every
// player's and coach's shirt. Facts come from the flyer
// (public/images/have-my-back-nationals-flyer.webp).
//
// Keep the tag, tiers and limits in step with
// netlify/functions/have-my-back-checkout.js, which is the side that decides
// the price.

/** event_visibility key: switches the page, banner, menu entry and roster buttons. */
export const HMB_EVENT_KEY = 'have-my-back'
/** Tag on every donations row and Stripe payment for this promotion. */
export const HMB_EVENT_TAG = 'have-my-back-2026-27'
export const HMB_PATH = '/have-my-back'
// The player records do not hold this, so it comes from the team (2026-12-19).
// Add a new girl's first name here when the roster changes.
const HMB_GIRLS = ['Leina', 'Mikayla', 'Laurel', 'Autumn', 'Aria']
export const hmbHimHer = (firstName: string) => (HMB_GIRLS.includes(firstName.trim()) ? 'her' : 'him')

/** The campaign in one line, shown with the buttons on cards and pages. */
export const HMB_HEADLINE = 'Sponsor a player or coach. Your name goes on their shirt.'

export type SupporterTier = 'individual' | 'family' | 'business' | 'all'

/** The flat-price level: one name on every player's and coach's shirt. */
export const HMB_ALL_TIER: SupporterTier = 'all'
/** What the page and the emails call the promotion this season. */
export const HMB_NAME = 'Have My Back for Nationals'

export interface TierInfo {
  id: SupporterTier
  amount: number
  label: string
  blurb: string
  /** True when the amount is for the whole team, not for each shirt. */
  wholeTeam?: boolean
  /** Label and example for the "name on the shirt" field. */
  nameLabel: string
  namePlaceholder: string
}

export const HMB_TIERS: TierInfo[] = [
  {
    id: 'individual',
    amount: 25,
    label: 'Individual Supporter',
    blurb: 'One individual name printed on a shirt.',
    nameLabel: 'Name to print on the shirt',
    namePlaceholder: 'Pat Smith',
  },
  {
    id: 'family',
    amount: 50,
    label: 'Family Supporter',
    blurb: 'One family name printed on a shirt.',
    nameLabel: 'Family name to print on the shirt',
    namePlaceholder: 'The Smith Family',
  },
  {
    id: 'business',
    amount: 100,
    label: 'Business Supporter',
    blurb: 'Company or business name printed on a shirt.',
    nameLabel: 'Business name to print on the shirt',
    namePlaceholder: "Smith's Auto Repair",
  },
  {
    id: 'all',
    amount: 500,
    label: 'All Players Sponsor',
    blurb: "Your name or business name printed on every player's and coach's shirt.",
    wholeTeam: true,
    nameLabel: 'Name or business name to print on every shirt',
    namePlaceholder: "Smith's Auto Repair",
  },
]

export const HMB_SHIRT_NAME_MAX = 30
export const HMB_EXTRA_GIFT_PRESETS = [10, 25, 50]

/**
 * When the shirts go to print. Null while no date is set: the page then shows
 * no deadline and stays open. Set it here AND in have-my-back-checkout.js.
 */
export const HMB_CLOSES_AT = null as Date | null

export const hmbIsClosed = () => HMB_CLOSES_AT !== null && Date.now() >= HMB_CLOSES_AT.getTime()

export const hmbTier = (id: string | null | undefined) => HMB_TIERS.find((t) => t.id === id)

/** Link to the sign-up with one player already chosen. */
export const hmbPlayerLink = (playerId: string) => `${HMB_PATH}?player=${playerId}`
/** Link to the sign-up with one coach already chosen. */
export const hmbCoachLink = (coachId: string) => `${HMB_PATH}?coach=${coachId}`
