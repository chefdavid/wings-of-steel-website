// Car decal fundraiser (2026-27). Facts come from the flyer
// (public/images/car-decals-flyer.webp): $12 each, about 4 x 5 inches, a
// jersey number and "SLED HOCKEY" on each.
//
// Keep the tag, price and limits in step with
// netlify/functions/car-decal-checkout.js, which is the side that decides the
// price.

/** event_visibility key: switches the page, banner and menu entry. */
export const DECAL_EVENT_KEY = 'car-decals'
/** Tag on every donations row and Stripe payment for this sale. */
export const DECAL_EVENT_TAG = 'car-decals-2026-27'
export const DECAL_PATH = '/car-decals'
export const DECAL_PRICE = 12
export const DECAL_SIZE = '4 x 5 inches'
/** Most decals of one number, most different numbers, most decals in one order. */
export const DECAL_MAX_PER_NUMBER = 20
export const DECAL_MAX_LINES = 10
export const DECAL_MAX_TOTAL = 50

export interface DecalItem {
  /** Jersey number to put on the decal, one or two digits, kept as typed ("08" stays "08"). */
  number: string
  quantity: number
}

/**
 * When orders close. Null while no date is set: the page then shows no
 * deadline and stays open. Set it here AND in car-decal-checkout.js.
 */
export const DECAL_CLOSES_AT = null as Date | null

export const decalsAreClosed = () => DECAL_CLOSES_AT !== null && Date.now() >= DECAL_CLOSES_AT.getTime()

export const decalCount = (items: DecalItem[] | null | undefined) =>
  (items ?? []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0)

/** "2 x #8, 1 x #27" */
export const decalSummary = (items: DecalItem[] | null | undefined) =>
  (items ?? []).map((item) => `${item.quantity} x #${item.number}`).join(', ')

/** Link to the order form with a player's number and name filled in. */
export const decalLinkFor = (playerName: string, jerseyNumber?: number | string | null) => {
  const params = new URLSearchParams({ player: playerName })
  const number = String(jerseyNumber ?? '').trim()
  // 0 means "to be decided" on the roster, so leave the number for the buyer.
  if (/^\d{1,2}$/.test(number) && Number(number) !== 0) params.set('number', number)
  return `${DECAL_PATH}?${params.toString()}#order`
}
