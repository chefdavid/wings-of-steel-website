// Estimate of the card fee (2.9% + $0.30), for the "cover the card fee" option.
// The server works the charge out again itself. Keep in step with CARD_FEE_*
// in netlify/functions/create-donation-payment.js.

/** Total in dollars that leaves the team with the full amount after the card fee. */
export const totalCoveringFee = (dollars: number) =>
  Math.round((Math.round(dollars * 100) + 30) / (1 - 0.029)) / 100
