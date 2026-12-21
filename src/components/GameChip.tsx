import type { PersonGame } from '../utils/hmbGame'

/**
 * One line under a roster card: trending flame, earned badge, and how close
 * they are to the next one. Zero names reads as an invitation to go first.
 */
const GameChip = ({ first, game, className = '' }: { first: string; game: PersonGame; className?: string }) => {
  const { total, week, trending, badge, next, toNext } = game
  let main: React.ReactNode
  if (total === 0) {
    main = <>🥇 Be the first to have {first}'s back</>
  } else if (trending) {
    main = (
      <>
        <span aria-hidden="true">🔥</span> Trending: +{week} {week === 1 ? 'name' : 'names'} this week
      </>
    )
  } else if (badge) {
    main = (
      <>
        <span aria-hidden="true">{badge.emoji}</span> {badge.label}
      </>
    )
  } else {
    main = <>{week > 0 ? '⬆️ Gaining names' : 'Names on the shirt'}: {total}</>
  }
  return (
    <div className={`text-center ${className}`}>
      <p
        className={`mx-auto inline-block rounded-full px-3 py-1 text-[11px] font-bold leading-tight ${
          trending ? 'bg-orange-500 text-white shadow' : total === 0 ? 'bg-white/10 text-inherit ring-1 ring-current/30' : 'bg-white/15 text-inherit'
        }`}
      >
        {main}
      </p>
      {total > 0 && next && (
        <>
          <div className="mx-auto mt-1.5 h-1.5 w-24 overflow-hidden rounded-full bg-white/20" aria-hidden="true">
            <div
              className="h-full rounded-full bg-yellow-400"
              style={{ width: `${Math.min(100, (total / next.at) * 100)}%` }}
            />
          </div>
          <p className="mt-0.5 text-[10px] leading-tight opacity-80">
            {toNext === 1 ? '1 more name' : `${toNext} more names`} for {next.emoji} {next.label}
          </p>
        </>
      )}
    </div>
  )
}

export default GameChip
