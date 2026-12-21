import type { GameResult } from '../utils/hmbGame'

export interface BoardPerson {
  /** 'p:<id>' or 'c:<id>', the key the sign-up page picks by. */
  key: string
  id: string
  first: string
  full: string
}

/**
 * Sign-up page leaderboard: who is trending this week, who still needs a first
 * name, and how much of the team already has one. Tapping a name picks them.
 */
const TrendingBoard = ({
  people,
  game,
  onPick,
}: {
  people: BoardPerson[]
  game: GameResult
  onPick: (key: string) => void
}) => {
  const trending = game.trending
    .map((id) => people.find((p) => p.id === id))
    .filter((p): p is BoardPerson => !!p)
  const needFirst = people.filter((p) => !(game.byPerson[p.id]?.total > 0))
  const covered = people.length - needFirst.length
  const topWeek = Math.max(1, ...trending.map((p) => game.byPerson[p.id].week))

  return (
    <div className="mb-6 overflow-hidden rounded-2xl border-2 border-orange-300 bg-gradient-to-br from-orange-50 to-yellow-50 shadow-md">
      <div className="bg-gradient-to-r from-orange-500 to-yellow-400 px-4 py-2.5">
        <h3 className="font-sport text-2xl tracking-wide text-white drop-shadow">🔥 Trending this week</h3>
      </div>
      <div className="p-4">
        {trending.length === 0 ? (
          <p className="text-sm font-semibold text-gray-800">
            Nobody is trending yet. Add a name to a shirt and start the climb.
          </p>
        ) : (
          <ol className="space-y-2">
            {trending.map((p, i) => {
              const g = game.byPerson[p.id]
              return (
                <li key={p.key} className="flex items-center gap-3 rounded-xl bg-white p-3 shadow-sm ring-1 ring-orange-200">
                  <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-orange-500 font-sport text-xl text-white" aria-label={`Number ${i + 1}`}>
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold text-gray-900">
                      {p.full} {g.badge && <span title={g.badge.label}>{g.badge.emoji}</span>}
                    </p>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-orange-100" aria-hidden="true">
                      <div className="h-full rounded-full bg-gradient-to-r from-orange-500 to-yellow-400" style={{ width: `${(g.week / topWeek) * 100}%` }} />
                    </div>
                    <p className="mt-0.5 text-xs text-gray-700">
                      <strong>+{g.week}</strong> this week · {g.total} {g.total === 1 ? 'name' : 'names'} in all
                      {g.next && ` · ${g.toNext} to ${g.next.emoji} ${g.next.label}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onPick(p.key)}
                    className="flex-shrink-0 rounded-full bg-yellow-400 px-4 py-2 text-sm font-bold text-dark-steel shadow hover:bg-yellow-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-steel"
                  >
                    Back {p.first}
                  </button>
                </li>
              )
            })}
          </ol>
        )}

        <div className="mt-4">
          <div className="flex items-baseline justify-between text-sm">
            <p className="font-bold text-gray-900">Every shirt needs a name</p>
            <p className="text-gray-700">{covered} of {people.length} have one</p>
          </div>
          <div className="mt-1 h-3 overflow-hidden rounded-full bg-white ring-1 ring-orange-200" role="img" aria-label={`${covered} of ${people.length} players and coaches have a name`}>
            <div className="h-full rounded-full bg-gradient-to-r from-green-500 to-emerald-400" style={{ width: `${people.length ? (covered / people.length) * 100 : 0}%` }} />
          </div>
        </div>

        {needFirst.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 text-sm font-bold text-gray-900">🥇 Be the first name on their shirt</p>
            <div className="flex flex-wrap gap-2">
              {needFirst.slice(0, 12).map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => onPick(p.key)}
                  className="rounded-full border-2 border-orange-300 bg-white px-3 py-1.5 text-sm font-semibold text-gray-900 hover:bg-yellow-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                >
                  {p.first}
                </button>
              ))}
              {needFirst.length > 12 && <span className="self-center text-sm text-gray-700">and {needFirst.length - 12} more</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default TrendingBoard
