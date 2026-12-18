// 2027 USA Hockey Sled Hockey National Championships, April 29 - May 2, 2027,
// Tech CU Arena, San Jose, CA (usahockey.com/disabledhockeyevents, read
// 2026-12-15). Used by the home page banner and the Have My Back page.
// Bump these for the next event.

/** 00:00 local the day after the final day: nationals content hides from here. */
export const NATIONALS_END_LOCAL = new Date('2027-05-03T00:00:00')
export const NATIONALS_DATES = 'April 29 – May 2, 2027'
export const NATIONALS_PLACE = 'Tech CU Arena, San Jose, CA'
export const NATIONALS_INFO_URL = 'https://www.usahockey.com/2027slednationals'
export const NATIONALS_TITLES = '2024 · 2025 · 2026'

// 2026-27 is the team's 25th season. Used on the banner, the Have My Back page and in emails.
export const SEASON_LINE = 'Our 25th season helping children with disabilities get on the ice'

export const nationalsIsOver = () => Date.now() >= NATIONALS_END_LOCAL.getTime()
