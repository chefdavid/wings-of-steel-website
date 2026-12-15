import type { MouseEvent } from 'react';
import { FaDirections } from 'react-icons/fa';
import { useGameSchedule } from '../hooks';
import { HOME_RINK, rinkAddresses } from '../data/schedule-2026-2027';
import type { Game } from '../types/database';

// The rink has given permission to use its logo, but the file is not in the
// repo yet. To turn it on: put the logo at public/images/flyers-skate-zone-logo.png
// and flip RINK_LOGO_AVAILABLE to true. Until then the rink name shows as text.
// A constant rather than a network probe, so the strip never shows a broken image.
const RINK_LOGO_SRC = '/images/flyers-skate-zone-logo.png';
const RINK_LOGO_AVAILABLE = false;

// Same address the schedule data uses for the home rink. Only used when the
// game's location is the home rink, so a home game played somewhere else never
// sends families to Voorhees.
const HOME_RINK_ADDRESS = rinkAddresses[HOME_RINK as keyof typeof rinkAddresses];

// Today as YYYY-MM-DD in America/New_York, the rink's timezone. useGameSchedule
// and TodayGameCard anchor to the same zone.
const todayInNewYork = () => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find(p => p.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
};

const isHomeGame = (game: Game) => game.home_away === 'home' || game.home_game === true;

const isAtHomeRink = (location: string | undefined) =>
  !!location && location.trim().toLowerCase().includes(HOME_RINK.toLowerCase());

const formatDate = (iso: string) =>
  new Date(iso + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

const formatTime = (time: string | undefined) => {
  if (!time) return '';
  const [h, m] = time.split(':');
  const hour = parseInt(h, 10);
  if (Number.isNaN(hour) || !m) return '';
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const display = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
  return `${display}:${m} ${suffix}`;
};

const scrollToSchedule = (e: MouseEvent<HTMLAnchorElement>) => {
  const el = document.getElementById('schedule');
  if (el) {
    e.preventDefault();
    el.scrollIntoView({ behavior: 'smooth' });
  }
};

/**
 * Slim "come see us play" strip for the next HOME game.
 *
 * Reads the same useGameSchedule data as the Schedule section and
 * TodayGameCard, so a game added or edited in admin shows here on the next
 * page load. Renders nothing while loading, on error, or when no home game is
 * left this season.
 *
 * A home game happening today is skipped: TodayGameCard already features it,
 * so the strip moves on to the following home game instead of repeating it.
 */
const NextHomeGameStrip = () => {
  const { upcomingGames, loading, error } = useGameSchedule();

  if (loading || error) return null;

  const today = todayInNewYork();
  const game = upcomingGames.find(g => {
    const date = g.game_date || g.date;
    return (
      !!date &&
      date > today &&
      isHomeGame(g) &&
      g.status !== 'Cancelled' &&
      g.status !== 'Complete'
    );
  });

  if (!game) return null;

  const date = (game.game_date || game.date) as string;
  const time = formatTime(game.game_time);
  const rinkName = game.location?.trim() || '';
  const atHomeRink = isAtHomeRink(rinkName);
  const directionsUrl = atHomeRink && HOME_RINK_ADDRESS
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(HOME_RINK_ADDRESS)}`
    : null;

  return (
    <aside
      className="bg-dark-steel border-b border-white/15"
      aria-label="Next home game"
    >
      {/* Two short lines on a phone (when / where), one line from sm up. */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-center gap-x-2 gap-y-1 text-sm text-white leading-snug text-center">
        <a
          href="#schedule"
          onClick={scrollToSchedule}
          className="group rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400"
        >
          <span className="font-semibold text-yellow-400">Come see us play</span>
          <span aria-hidden="true" className="mx-2 text-white/60">·</span>
          <span className="font-semibold underline underline-offset-4 decoration-white/50 group-hover:decoration-white">
            {formatDate(date)}
            {time && `, ${time}`}
          </span>
          {game.opponent && <span className="hidden md:inline"> vs {game.opponent}</span>}
        </a>

        <span aria-hidden="true" className="hidden sm:inline text-white/60">·</span>

        <span className="inline-flex flex-wrap items-center justify-center gap-x-2">
          {rinkName && (
            <>
              {atHomeRink && RINK_LOGO_AVAILABLE ? (
                <img
                  src={RINK_LOGO_SRC}
                  alt={rinkName}
                  className="inline-block h-6 w-auto"
                />
              ) : (
                <span>{rinkName}</span>
              )}
              <span aria-hidden="true" className="text-white/60">·</span>
            </>
          )}
          {/* Basis: the Schedule section says "Every Game is Free to Attend". */}
          <span>Free admission</span>
          {directionsUrl && (
            <>
              {/* Hidden on phones, where the link may wrap to its own line. */}
              <span aria-hidden="true" className="hidden sm:inline text-white/60">·</span>
              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 py-1 font-semibold text-white underline underline-offset-4 decoration-white/50 hover:decoration-white rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400"
              >
                <FaDirections aria-hidden="true" />
                Get directions
                <span className="sr-only">(opens Google Maps in a new tab)</span>
              </a>
            </>
          )}
        </span>
      </div>
    </aside>
  );
};

export default NextHomeGameStrip;
