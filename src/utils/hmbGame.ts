// Have My Back "game": who is trending this week, badges for milestones, and
// how close each player or coach is to the next one. Pure functions, shared by
// the public roster/sign-up page and the admin, so both always agree.

export interface GameEntry {
  /** Player or coach id the name is on. */
  personId: string
  /** When the supporter paid (ISO). */
  created_at: string
}

export interface Milestone {
  at: number
  emoji: string
  label: string
}

/** Total names on a shirt that earn a badge. */
export const MILESTONES: Milestone[] = [
  { at: 1, emoji: '⭐', label: 'On the board' },
  { at: 5, emoji: '🎉', label: 'Crowd favorite' },
  { at: 10, emoji: '🏆', label: 'Fan favorite' },
  { at: 25, emoji: '👑', label: 'Legend' },
]

export interface PersonGame {
  total: number
  /** Names added in the last 7 days. */
  week: number
  /** Names added in the 7 days before that. */
  prevWeek: number
  /** Highest badge earned, if any. */
  badge: Milestone | null
  /** The next badge to chase, and how many more names it takes. */
  next: Milestone | null
  toNext: number
  trending: boolean
  /** 1 = most names added this week; 0 when none this week. */
  trendRank: number
}

export interface GameResult {
  byPerson: Record<string, PersonGame>
  /** People trending now, hottest first. */
  trending: string[]
}

const DAY = 86_400_000
/** At least this many new names in a week to count as trending. */
export const TREND_MIN = 2
export const TREND_MAX = 3

const blank = (): PersonGame => ({
  total: 0,
  week: 0,
  prevWeek: 0,
  badge: null,
  next: MILESTONES[0],
  toNext: MILESTONES[0].at,
  trending: false,
  trendRank: 0,
})

export function computeGame(entries: GameEntry[], now = Date.now()): GameResult {
  const byPerson: Record<string, PersonGame> = {}
  for (const e of entries) {
    const g = (byPerson[e.personId] ??= blank())
    const age = now - new Date(e.created_at).getTime()
    g.total += 1
    if (age <= 7 * DAY) g.week += 1
    else if (age <= 14 * DAY) g.prevWeek += 1
  }
  for (const g of Object.values(byPerson)) {
    g.badge = [...MILESTONES].reverse().find((m) => g.total >= m.at) ?? null
    g.next = MILESTONES.find((m) => g.total < m.at) ?? null
    g.toNext = g.next ? g.next.at - g.total : 0
  }
  const trending = Object.entries(byPerson)
    .filter(([, g]) => g.week >= TREND_MIN)
    .sort(([, a], [, b]) => b.week - a.week || b.total - a.total)
    .slice(0, TREND_MAX)
    .map(([id]) => id)
  trending.forEach((id, i) => {
    byPerson[id].trending = true
    byPerson[id].trendRank = i + 1
  })
  return { byPerson, trending }
}

/** A person nobody has backed yet. */
export const emptyGame = (): PersonGame => blank()
