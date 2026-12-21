import { motion, AnimatePresence } from 'framer-motion';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { FaTimes, FaHockeyPuck, FaBirthdayCake, FaHeart } from 'react-icons/fa';
import { useTeamRoster, useSupporters, supporterAsk } from '../hooks';
import { useTeam } from '../hooks/useTeam';
import { useDonationModal } from '../contexts/DonationModalContext';
import { getYearsWithTeamDisplay } from '../utils/dateUtils';
import { getTeamCoaches } from '../utils/teamQueries';
import { getAvatarUrl } from '../utils/avatar';
import type { PlayerWithTeams, CoachWithTeams } from '../types/database';
import PlayerStatsSection from './PlayerStatsSection';
import PlayerCardFront from './PlayerCardFront';
import PlayerCardBack from './PlayerCardBack';
import CoachCardFront from './CoachCardFront';
import CoachCardBack from './CoachCardBack';
import { usePlayerSeasonTotals } from '../hooks/useStats';
import { useEventVisibility } from '../hooks/useEventVisibility';
import { useHaveMyBackSupporters } from '../hooks/useHaveMyBack';
import { isDevPreview } from '../utils/devPreview';
import { HMB_EVENT_KEY, HMB_TIERS, hmbCoachLink, hmbHimHer, hmbIsClosed, hmbPlayerLink } from '../data/haveMyBack';
import { DECAL_EVENT_KEY, DECAL_PRICE, decalLinkFor, decalsAreClosed } from '../data/carDecals';
import { playerPath } from '../utils/playerSlug';
import CardShare, { SITE } from './CardShare';
import GameChip from './GameChip';
import InstagramLink from './InstagramLink';
import { computeGame, emptyGame } from '../utils/hmbGame';

// Words and link for the share buttons on a card. While Have My Back is open
// the share asks for a name on the shirt; otherwise it just introduces them.
const shareText = (first: string, hmbOpen: boolean, coach = false) =>
  hmbOpen
    ? `Have ${coach ? 'Coach ' : ''}${first}'s back! Help send ${hmbHimHer(first)} and the Wings of Steel sled hockey team to Nationals in San Jose. Your name goes on their shirt.`
    : `Meet ${coach ? 'Coach ' : ''}${first} of Wings of Steel sled hockey, where no child pays to play.`;

const Team = () => {
  const [selectedPlayer, setSelectedPlayer] = useState<PlayerWithTeams | null>(null);
  const [selectedCoach, setSelectedCoach] = useState<CoachWithTeams | null>(null);
  const [coaches, setCoaches] = useState<CoachWithTeams[]>([]);
  const [coachesLoading, setCoachesLoading] = useState(true);
  const { players, loading, error, refetch } = useTeamRoster();
  const { currentTeam, teamConfig } = useTeam();
  // A card can open the donation form with its player or coach already named.
  const { openModal: openDonation } = useDonationModal();
  // Who has given in honor of each player and coach: badge on the card front,
  // names in the profile.
  const supporters = useSupporters();
  const { isEventVisible, loading: decalsLoading } = useEventVisibility();
  const decalsOpen = !decalsLoading && isEventVisible(DECAL_EVENT_KEY) && !decalsAreClosed();
  // Every season's totals in one request, for the stat table on the card backs.
  const { players: seasonTotals } = usePlayerSeasonTotals(null);

  // Have My Back: while the promotion is switched on, each player's card links
  // to the sign-up with that player chosen, and the profile lists the names
  // going on their shirt. Youth roster only, like the promotion itself.
  const hmbOn =
    currentTeam === 'youth' &&
    !decalsLoading &&
    (isEventVisible(HMB_EVENT_KEY) || isDevPreview());
  const hmbOpen = hmbOn && !hmbIsClosed();
  const { forPlayer: backersFor, supporters: allBackers } = useHaveMyBackSupporters(hmbOn);
  // Who is trending this week, and badge progress, from the same paid names.
  const game = useMemo(
    () => computeGame(allBackers.flatMap((b) => (b.player_id || b.coach_id ? [{ personId: (b.player_id || b.coach_id) as string, created_at: b.created_at }] : []))),
    [allBackers]
  );

  // Player cards on a phone are about 165px wide, which puts the stat table on
  // the back at 6px type. So on touch devices a tap does not flip the small
  // card: it lifts the back out at full width (see the overlay below), and the
  // button under it opens the profile. Desktop keeps hover-to-flip.
  const [zoomedPlayer, setZoomedPlayer] = useState<PlayerWithTeams | null>(null);
  const handlePlayerClick = useCallback((player: PlayerWithTeams) => {
    if (window.matchMedia('(hover: none)').matches) {
      setZoomedPlayer(player);
    } else {
      setSelectedPlayer(player);
    }
  }, []);

  // Coach cards are the same card, so they behave the same way.
  const [zoomedCoach, setZoomedCoach] = useState<CoachWithTeams | null>(null);
  const handleCoachClick = useCallback((coach: CoachWithTeams) => {
    if (window.matchMedia('(hover: none)').matches) {
      setZoomedCoach(coach);
    } else {
      setSelectedCoach(coach);
    }
  }, []);

  useEffect(() => {
    fetchCoaches();
  }, [currentTeam]);

  const fetchCoaches = async () => {
    try {
      setCoachesLoading(true);
      
      // Fetch coaches for the current team
      const teamCoaches = await getTeamCoaches(currentTeam);
      
      // Handle first_name/last_name compatibility and add defaults
      const coachesWithDefaults = teamCoaches.map(coach => ({
        ...coach,
        first_name: coach.first_name || coach.name?.split(' ')[0] || '',
        last_name: coach.last_name || coach.name?.split(' ').slice(1).join(' ') || '',
        start_date: coach.start_date || '',
        achievements: coach.achievements || []
      }));
      
      setCoaches(coachesWithDefaults);
    } catch (error) {
      console.error('Error fetching coaches:', error);
      setCoaches([]);
    } finally {
      setCoachesLoading(false);
    }
  };

  if (loading || coachesLoading) {
    return (
      <section className="py-section-sm md:py-section bg-surface">
        <div className="max-w-7xl mx-auto px-4 text-center">
          <div className="animate-pulse text-ink-subtle">Loading team roster…</div>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="py-section-sm md:py-section bg-surface">
        <div className="max-w-7xl mx-auto px-4 text-center">
          <p className="text-rose-400">Error loading team roster</p>
        </div>
      </section>
    );
  }

  return (
    <>
      <section id="team" className="py-section-sm md:py-section bg-surface">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            viewport={{ once: true }}
            className="text-center mb-8 md:mb-16"
          >
            <p className="font-display tracking-[0.3em] text-xs uppercase text-accent mb-3">
              The Roster
            </p>
            <h2 className="font-sport text-display-md md:text-display-lg text-ink mb-4">
              Championship Pedigree. Every Kind of Player.
            </h2>
            <p className="text-base md:text-lg text-ink-muted max-w-3xl mx-auto">
              These young players, each with their own unique challenges and abilities, exemplify the
              spirit of sled hockey. Their prowess on the ice is measured by their ability to inspire,
              lead, and uplift their teammates.
            </p>
            <p className="text-base text-accent mt-4 font-semibold">
              Select a player or coach to learn more
            </p>
          </motion.div>

          <div id="team-players" className="mb-16">
            <div className="flex justify-center items-center gap-4 mb-8">
              <h3 className="font-sport text-2xl md:text-display-sm text-ink text-center tracking-wide">Players</h3>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 md:gap-6 lg:gap-8 max-w-6xl mx-auto">
            {players.map((player, index) => (
              <motion.div
                key={player.id}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: index * 0.05 }}
                viewport={{ once: true }}
                className="relative"
              >
                <div
                  role="button"
                  tabIndex={0}
                  aria-label={`View ${player.first_name} ${player.last_name}'s full profile`}
                  className={`flip-card aspect-[5/7] w-full cursor-pointer rounded-card focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-surface focus-visible:ring-accent`}
                  onClick={() => handlePlayerClick(player)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedPlayer(player);
                    }
                  }}
                >
                  <div className="flip-card-inner">

                  {/* Front — trading card. Captain letter, number and season
                      with the team are all drawn on the card itself. */}
                  <div className="flip-card-front player-card rounded-card shadow-card overflow-hidden">
                    <PlayerCardFront player={player} supporters={supporters.players[player.id]?.count} />
                  </div>

                  {/* Back — card back with the stat table. aria-hidden: the
                      front face and the card's accessible name already
                      announce this player, so exposing the back too made
                      screen readers read the roster twice. */}
                  <div aria-hidden="true" className="flip-card-back player-card rounded-card shadow-card overflow-hidden">
                    <PlayerCardBack
                      supporters={supporters.players[player.id]?.count}
                      player={player}
                      seasons={seasonTotals.filter((t) => t.player_id === player.id)}
                    />
                  </div>
                </div>
                </div>
                {/* A sibling of the card, not a child: the card is one big
                    button and a link cannot sit inside a button. */}
                {hmbOpen && (
                  <>
                  <Link
                    to={hmbPlayerLink(player.id)}
                    className="mt-2 flex min-h-[3.25rem] flex-col items-center justify-center rounded-lg bg-yellow-400 px-1.5 py-1.5 text-center leading-tight text-dark-steel shadow transition-colors hover:bg-yellow-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                  >
                    <span className="text-[13px] font-extrabold uppercase">Have {player.first_name}'s back</span>
                    <span className="text-[11px] font-semibold">help send {hmbHimHer(player.first_name)} to Nationals</span>
                  </Link>
                  <p className="mt-1 text-center text-[11px] leading-tight opacity-80">Your name on their shirt, from ${HMB_TIERS[0].amount}</p>
                  </>
                )}
                {player.instagram && <div className="mt-2 flex justify-center"><InstagramLink handle={player.instagram} name={`${player.first_name} ${player.last_name}`.trim()} /></div>}
                {hmbOpen && <GameChip first={player.first_name} game={game.byPerson[player.id] ?? emptyGame()} className="mt-2" />}
                <CardShare
                  name={player.first_name}
                  url={`${SITE}${playerPath(player)}`}
                  text={shareText(player.first_name, hmbOpen)}
                  className="mt-2"
                />
              </motion.div>
            ))}
            </div>
          </div>

          {/* Join the Team Button */}
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            whileInView={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.6 }}
            viewport={{ once: true }}
            className="text-center mb-8 md:mb-16"
          >
            <motion.a
              whileHover={{ scale: 1.05, boxShadow: "0 20px 40px rgba(0,0,0,0.3)" }}
              whileTap={{ scale: 0.95 }}
              href="/join-team"
              className="inline-flex items-center gap-2 md:gap-3 bg-gradient-to-r from-yellow-400 to-yellow-500 text-black px-6 py-3 md:px-12 md:py-6 rounded-full font-bold text-base md:text-xl shadow-2xl hover:from-yellow-300 hover:to-yellow-400 transition-all duration-300 transform"
            >
              <svg className="w-6 h-6 md:w-8 md:h-8" fill="currentColor" viewBox="0 0 20 20">
                <path d="M8 9a3 3 0 100-6 3 3 0 000 6zM8 11a6 6 0 016 6H2a6 6 0 016-6zM16 7a1 1 0 10-2 0v1h-1a1 1 0 100 2h1v1a1 1 0 102 0v-1h1a1 1 0 100-2h-1V7z" />
              </svg>
              JOIN THE {teamConfig.name.toUpperCase()}!
              <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse"></div>
            </motion.a>
            <p className="text-ink-muted mt-3 md:mt-4 text-sm md:text-lg px-4">
              Ready to be part of something amazing? Come try sled hockey with us!
            </p>
          </motion.div>

          <motion.div
            id="team-coaches"
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            viewport={{ once: true }}
            className="mb-8 md:mb-16"
          >
            {/* text-ink, not text-black: this section sits on bg-surface,
                which is dark in the default theme. */}
            <h3 className="text-2xl md:text-3xl font-bold text-center text-ink mb-4 md:mb-8">
              Our Coaching Staff
            </h3>
            {/* Same trading card as the players, at about the same size. */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 md:gap-6 lg:gap-8 max-w-4xl mx-auto">
              {coaches.map((coach, index) => (
                <motion.div
                  key={coach.id ?? index}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: index * 0.1 }}
                  viewport={{ once: true }}
                >
                <div
                  role="button"
                  tabIndex={0}
                  aria-label={`View ${coach.first_name} ${coach.last_name}'s full profile`}
                  className="flip-card aspect-[5/7] w-full cursor-pointer rounded-card focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-surface focus-visible:ring-accent"
                  onClick={() => handleCoachClick(coach)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedCoach(coach);
                    }
                  }}
                >
                  <div className="flip-card-inner">
                    <div className="flip-card-front player-card rounded-card shadow-card overflow-hidden">
                      <CoachCardFront coach={coach} supporters={coach.id ? supporters.coaches[coach.id]?.count : 0} />
                    </div>

                    {/* aria-hidden for the same reason as the player cards:
                        no double announcement. */}
                    <div aria-hidden="true" className="flip-card-back player-card rounded-card shadow-card overflow-hidden">
                      <CoachCardBack coach={coach} supporters={coach.id ? supporters.coaches[coach.id]?.count : 0} />
                    </div>
                  </div>
                </div>
                {hmbOpen && coach.id && (
                  <>
                  <Link
                    to={hmbCoachLink(coach.id)}
                    className="mt-2 flex min-h-[3.25rem] flex-col items-center justify-center rounded-lg bg-yellow-400 px-1.5 py-1.5 text-center leading-tight text-dark-steel shadow transition-colors hover:bg-yellow-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                  >
                    <span className="text-[13px] font-extrabold uppercase">Have Coach {coach.first_name}'s back</span>
                    <span className="text-[11px] font-semibold">help send {hmbHimHer(coach.first_name)} to Nationals</span>
                  </Link>
                  <p className="mt-1 text-center text-[11px] leading-tight opacity-80">Your name on their shirt, from ${HMB_TIERS[0].amount}</p>
                  </>
                )}
                {hmbOpen && coach.id && <GameChip first={coach.first_name} game={game.byPerson[coach.id] ?? emptyGame()} className="mt-2" />}
                <CardShare
                  name={`Coach ${coach.first_name}`}
                  url={coach.id ? `${SITE}${hmbCoachLink(coach.id)}` : SITE}
                  text={shareText(coach.first_name, hmbOpen, true)}
                  className="mt-2"
                />
                </motion.div>
              ))}
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            viewport={{ once: true }}
            className="text-center"
          >
            <p className="text-lg text-ink-muted mb-8">
              Team work makes the dream work! Make your dream come true today!
            </p>
            <motion.a
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              href="/join-team"
              className="inline-block bg-dark-steel text-white px-8 py-4 rounded-lg font-bold text-lg hover:bg-steel-gray transition-colors duration-300"
            >
              JOIN NOW
            </motion.a>
          </motion.div>
        </div>
      </section>

      {/* Player Modal */}
      {/* Phone: the back of the tapped card, lifted out at a readable size. */}
      <AnimatePresence>
        {zoomedPlayer && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-modal="true"
            aria-label={`${zoomedPlayer.first_name} ${zoomedPlayer.last_name}, back of card`}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black/80 p-6"
            onClick={() => setZoomedPlayer(null)}
          >
            <motion.div
              initial={{ scale: 0.8, rotateY: -90 }}
              animate={{ scale: 1, rotateY: 0 }}
              exit={{ scale: 0.8, opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="player-card relative w-full max-w-[21rem] aspect-[5/7] rounded-card shadow-card overflow-hidden"
            >
              <PlayerCardBack
                supporters={supporters.players[zoomedPlayer.id]?.count}
                player={zoomedPlayer}
                seasons={seasonTotals.filter((t) => t.player_id === zoomedPlayer.id)}
              />
            </motion.div>
            <div className="flex flex-wrap justify-center gap-3">
              {hmbOpen && (
                <p className="w-full text-center text-sm font-semibold text-white">${HMB_TIERS[0].amount} puts your name on the back of their Nationals T-shirt.</p>
              )}
              {zoomedPlayer.instagram && <InstagramLink handle={zoomedPlayer.instagram} name={`${zoomedPlayer.first_name} ${zoomedPlayer.last_name}`.trim()} className="mx-auto" />}
              <CardShare name={zoomedPlayer.first_name} url={`${SITE}${playerPath(zoomedPlayer)}`} text={shareText(zoomedPlayer.first_name, hmbOpen)} className="w-full text-white" />
              {hmbOpen ? (
                <Link
                  to={hmbPlayerLink(zoomedPlayer.id)}
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-2 rounded-full bg-yellow-400 px-5 py-2.5 text-sm font-bold text-black"
                >
                  <FaHeart aria-hidden="true" />
                  Have {zoomedPlayer.first_name}'s back and help send {hmbHimHer(zoomedPlayer.first_name)} to Nationals
                </Link>
              ) : (
                <button
                  type="button"
                  className="inline-flex items-center gap-2 rounded-full bg-yellow-400 px-5 py-2.5 text-sm font-bold text-black"
                  onClick={(e) => {
                    e.stopPropagation();
                    const honoree = { name: `${zoomedPlayer.first_name} ${zoomedPlayer.last_name}`.trim(), team: currentTeam };
                    setZoomedPlayer(null);
                    openDonation(undefined, undefined, honoree);
                  }}
                >
                  <FaHeart aria-hidden="true" />
                  {supporterAsk(zoomedPlayer.first_name, supporters.players[zoomedPlayer.id]).short}
                </button>
              )}
              <button
                type="button"
                className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink"
                onClick={(e) => {
                  e.stopPropagation();
                  const player = zoomedPlayer;
                  setZoomedPlayer(null);
                  setSelectedPlayer(player);
                }}
              >
                Full profile
              </button>
              <button
                type="button"
                className="rounded-full border border-white/40 px-5 py-2.5 text-sm font-semibold text-white"
                onClick={() => setZoomedPlayer(null)}
              >
                Close
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {zoomedCoach && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-modal="true"
            aria-label={`${zoomedCoach.first_name} ${zoomedCoach.last_name}, back of card`}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black/80 p-6"
            onClick={() => setZoomedCoach(null)}
          >
            <motion.div
              initial={{ scale: 0.8, rotateY: -90 }}
              animate={{ scale: 1, rotateY: 0 }}
              exit={{ scale: 0.8, opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="player-card relative w-full max-w-[21rem] aspect-[5/7] rounded-card shadow-card overflow-hidden"
            >
              <CoachCardBack coach={zoomedCoach} supporters={zoomedCoach.id ? supporters.coaches[zoomedCoach.id]?.count : 0} />
            </motion.div>
            <div className="flex flex-wrap justify-center gap-3">
              {hmbOpen && zoomedCoach.id && (
                <p className="w-full text-center text-sm font-semibold text-white">${HMB_TIERS[0].amount} puts your name on the back of their Nationals T-shirt.</p>
              )}
              <CardShare name={`Coach ${zoomedCoach.first_name}`} url={zoomedCoach.id ? `${SITE}${hmbCoachLink(zoomedCoach.id)}` : SITE} text={shareText(zoomedCoach.first_name, hmbOpen, true)} className="w-full text-white" />
              {hmbOpen && zoomedCoach.id ? (
                <Link
                  to={hmbCoachLink(zoomedCoach.id)}
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-2 rounded-full bg-yellow-400 px-5 py-2.5 text-sm font-bold text-black"
                >
                  <FaHeart aria-hidden="true" />
                  Have Coach {zoomedCoach.first_name}'s back and help send {hmbHimHer(zoomedCoach.first_name)} to Nationals
                </Link>
              ) : (
                <button
                  type="button"
                  className="inline-flex items-center gap-2 rounded-full bg-yellow-400 px-5 py-2.5 text-sm font-bold text-black"
                  onClick={(e) => {
                    e.stopPropagation();
                    const honoree = { name: `Coach ${zoomedCoach.first_name} ${zoomedCoach.last_name}`.trim(), team: currentTeam };
                    setZoomedCoach(null);
                    openDonation(undefined, undefined, honoree);
                  }}
                >
                  <FaHeart aria-hidden="true" />
                  {supporterAsk(zoomedCoach.first_name, zoomedCoach.id ? supporters.coaches[zoomedCoach.id] : undefined).short}
                </button>
              )}
              <button
                type="button"
                className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink"
                onClick={(e) => {
                  e.stopPropagation();
                  const coach = zoomedCoach;
                  setZoomedCoach(null);
                  setSelectedCoach(coach);
                }}
              >
                Full profile
              </button>
              <button
                type="button"
                className="rounded-full border border-white/40 px-5 py-2.5 text-sm font-semibold text-white"
                onClick={() => setZoomedCoach(null)}
              >
                Close
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {selectedPlayer && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black bg-opacity-50 z-50 p-4 overflow-y-auto"
            onClick={() => setSelectedPlayer(null)}
          >
            <div className="min-h-full flex items-center justify-center">
            <motion.div
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 40 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="bg-white text-gray-900 rounded-2xl max-w-2xl w-full my-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative">
                <div className="bg-gradient-to-br from-team-primary to-team-secondary p-8 text-white rounded-t-2xl">
                  <button
                    onClick={() => setSelectedPlayer(null)}
                    aria-label="Close player profile"
                    className="absolute top-4 right-4 text-white hover:text-gray-300 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-md"
                  >
                    <FaTimes className="text-2xl" />
                  </button>
                  <div className="flex items-center gap-6">
                    <img 
                      src={getAvatarUrl(selectedPlayer.image_url, selectedPlayer.first_name, selectedPlayer.last_name, '#4682B4', 128)}
                      alt={`${selectedPlayer.first_name} ${selectedPlayer.last_name}`}
                      className="w-32 h-32 rounded-full border-4 border-white shadow-lg object-cover"
                    />
                    <div>
                      <h2 className="text-3xl font-bold mb-2">{selectedPlayer.first_name} {selectedPlayer.last_name}</h2>
                      <div className="flex items-center gap-4 text-lg mb-3">
                        <span className="bg-white bg-opacity-20 px-4 py-2 rounded-full">
                          #{selectedPlayer.jersey_number === 0 ? 'TBD' : selectedPlayer.jersey_number}
                        </span>
                        <span>{selectedPlayer.position}</span>
                      </div>
                      {selectedPlayer.tags && selectedPlayer.tags.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {selectedPlayer.tags.map((tag, index) => (
                            <span
                              key={index}
                              className="bg-red-600 text-white text-sm px-3 py-1 rounded-full font-bold shadow-lg"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                      {hmbOpen && (
                        <p className="mt-4 text-sm font-semibold">${HMB_TIERS[0].amount} puts your name on the back of their Nationals T-shirt.</p>
                      )}
                      {selectedPlayer.instagram && <InstagramLink handle={selectedPlayer.instagram} name={`${selectedPlayer.first_name} ${selectedPlayer.last_name}`.trim()} className="mt-4" />}
                      <CardShare name={selectedPlayer.first_name} url={`${SITE}${playerPath(selectedPlayer)}`} text={shareText(selectedPlayer.first_name, hmbOpen)} className="mt-4 justify-start text-white" />
                      {hmbOpen ? (
                        <Link
                          to={hmbPlayerLink(selectedPlayer.id)}
                          className="mt-4 inline-flex items-center gap-2 rounded-full bg-yellow-400 px-5 py-2.5 text-sm font-bold text-black shadow-lg hover:bg-yellow-300 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                        >
                          <FaHeart aria-hidden="true" />
                          Have {selectedPlayer.first_name}'s back and help send {hmbHimHer(selectedPlayer.first_name)} to Nationals
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const honoree = { name: `${selectedPlayer.first_name} ${selectedPlayer.last_name}`.trim(), team: currentTeam };
                            setSelectedPlayer(null);
                            openDonation(undefined, undefined, honoree);
                          }}
                          className="mt-4 inline-flex items-center gap-2 rounded-full bg-yellow-400 px-5 py-2.5 text-sm font-bold text-black shadow-lg hover:bg-yellow-300 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                        >
                          <FaHeart aria-hidden="true" />
                          Donate in honor of {selectedPlayer.first_name}
                        </button>
                      )}
                      {decalsOpen && (
                        <a
                          href={decalLinkFor(`${selectedPlayer.first_name} ${selectedPlayer.last_name}`.trim(), selectedPlayer.jersey_number)}
                          className="mt-4 ml-0 sm:ml-3 inline-flex items-center gap-2 rounded-full border-2 border-white/80 px-5 py-2 text-sm font-bold text-white hover:bg-white hover:text-black transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                        >
                          Get {selectedPlayer.first_name}'s car decal · ${DECAL_PRICE}
                        </a>
                      )}
                      <a
                        href={playerPath(selectedPlayer)}
                        className="mt-3 block text-sm font-semibold text-white underline underline-offset-4 hover:text-yellow-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded"
                      >
                        Open and share {selectedPlayer.first_name}'s page
                      </a>
                      {(() => {
                        const ask = supporterAsk(selectedPlayer.first_name, supporters.players[selectedPlayer.id]);
                        return (
                          <div className="mt-4">
                            <p className="text-lg md:text-xl font-semibold leading-snug">
                              {ask.lead}{' '}
                              {ask.ask && <span className="text-yellow-300">{ask.ask}</span>}
                            </p>
                            {ask.thanks && <p className="mt-1 text-sm opacity-90">{ask.thanks}</p>}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>
                
                <div className="p-8">
                  <div className="grid md:grid-cols-2 gap-6 mb-6">
                    <div className="flex items-center gap-3">
                      <FaBirthdayCake className="text-steel-blue text-xl" />
                      <div>
                        <p className="font-semibold">Age</p>
                        <p className="text-gray-600">{selectedPlayer.age ? `${selectedPlayer.age} years old` : 'Unknown'}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <FaHockeyPuck className="text-steel-blue text-xl" />
                      <div>
                        <p className="font-semibold">Position</p>
                        <p className="text-gray-600">{selectedPlayer.position}</p>
                      </div>
                    </div>
                  </div>
                  
                  
                  <div className="bg-gray-50 p-4 rounded-lg mb-6">
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="font-semibold">Jersey Number</p>
                        <p className="text-gray-600">#{selectedPlayer.jersey_number === 0 ? 'TBD' : selectedPlayer.jersey_number}</p>
                      </div>
                      <div>
                        <p className="font-semibold">Years with Team</p>
                        <p className="text-gray-600">{selectedPlayer.start_date ? getYearsWithTeamDisplay(selectedPlayer.start_date) : 'Not specified'}</p>
                      </div>
                    </div>
                  </div>

                  {hmbOn && (() => {
                    const backers = backersFor(selectedPlayer.id);
                    if (!hmbOpen && backers.length === 0) return null;
                    return (
                      <div className="mb-6 rounded-lg bg-[#14267F] p-5 text-white">
                        <h3 className="font-sport text-2xl tracking-wide">
                          {backers.length > 0 ? `Has ${selectedPlayer.first_name}'s back` : `Have ${selectedPlayer.first_name}'s back`}
                        </h3>
                        {backers.length > 0 ? (
                          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/90">
                            {backers.map((b) => (
                              <li key={b.id}>{b.shirt_name}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mt-1 text-sm text-white/85">
                            Be the first name on the back of {selectedPlayer.first_name}'s Have My Back shirt.
                          </p>
                        )}
                        {hmbOpen && (
                          <Link
                            to={hmbPlayerLink(selectedPlayer.id)}
                            className="mt-4 inline-flex items-center gap-2 rounded-full bg-yellow-400 px-5 py-2.5 text-sm font-bold text-dark-steel hover:bg-yellow-300"
                          >
                            <FaHeart aria-hidden="true" />
                            Add your name from $25
                          </Link>
                        )}
                      </div>
                    );
                  })()}

                  <PlayerStatsSection playerId={selectedPlayer.id} />
                </div>
              </div>
            </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Coach Modal */}
      <AnimatePresence>
        {selectedCoach && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black bg-opacity-50 z-50 p-4 overflow-y-auto"
            onClick={() => setSelectedCoach(null)}
          >
            <div className="min-h-full flex items-center justify-center">
            <motion.div
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 40 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="bg-white text-gray-900 rounded-2xl max-w-2xl w-full my-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative">
                <div className="bg-gradient-to-br from-team-secondary to-team-background p-8 text-white rounded-t-2xl">
                  <button
                    onClick={() => setSelectedCoach(null)}
                    aria-label="Close coach profile"
                    className="absolute top-4 right-4 text-white hover:text-gray-300 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-md"
                  >
                    <FaTimes className="text-2xl" />
                  </button>
                  <div className="flex items-center gap-6">
                    <img 
                      src={getAvatarUrl(selectedCoach.image_url, selectedCoach.first_name, selectedCoach.last_name, '#2C3E50', 128)}
                      alt={`${selectedCoach.first_name} ${selectedCoach.last_name}`}
                      className="w-32 h-32 rounded-full border-4 border-white shadow-lg object-cover"
                    />
                    <div>
                      <h2 className="text-3xl font-bold mb-2">{selectedCoach.first_name} {selectedCoach.last_name}</h2>
                      <div className="text-lg">
                        <span className="bg-white bg-opacity-20 px-4 py-2 rounded-full">
                          {selectedCoach.role}
                        </span>
                      </div>
                      {hmbOpen && selectedCoach.id && (
                        <p className="mt-4 text-sm font-semibold">${HMB_TIERS[0].amount} puts your name on the back of their Nationals T-shirt.</p>
                      )}
                      <CardShare name={`Coach ${selectedCoach.first_name}`} url={selectedCoach.id ? `${SITE}${hmbCoachLink(selectedCoach.id)}` : SITE} text={shareText(selectedCoach.first_name, hmbOpen, true)} className="mt-4 justify-start text-white" />
                      {hmbOpen && selectedCoach.id ? (
                        <Link
                          to={hmbCoachLink(selectedCoach.id)}
                          className="mt-4 inline-flex items-center gap-2 rounded-full bg-yellow-400 px-5 py-2.5 text-sm font-bold text-black shadow-lg hover:bg-yellow-300 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                        >
                          <FaHeart aria-hidden="true" />
                          Have Coach {selectedCoach.first_name}'s back and help send {hmbHimHer(selectedCoach.first_name)} to Nationals
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const honoree = { name: `Coach ${selectedCoach.first_name} ${selectedCoach.last_name}`.trim(), team: currentTeam };
                            setSelectedCoach(null);
                            openDonation(undefined, undefined, honoree);
                          }}
                          className="mt-4 inline-flex items-center gap-2 rounded-full bg-yellow-400 px-5 py-2.5 text-sm font-bold text-black shadow-lg hover:bg-yellow-300 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                        >
                          <FaHeart aria-hidden="true" />
                          Donate in honor of {selectedCoach.first_name}
                        </button>
                      )}
                      {(() => {
                        const ask = supporterAsk(`Coach ${selectedCoach.first_name}`, selectedCoach.id ? supporters.coaches[selectedCoach.id] : undefined);
                        return (
                          <div className="mt-4">
                            <p className="text-lg md:text-xl font-semibold leading-snug">
                              {ask.lead}{' '}
                              {ask.ask && <span className="text-yellow-300">{ask.ask}</span>}
                            </p>
                            {ask.thanks && <p className="mt-1 text-sm opacity-90">{ask.thanks}</p>}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>
                
                <div className="p-8">
                  <div className="mb-6">
                    <h3 className="text-xl font-bold mb-3">About {selectedCoach.first_name} {selectedCoach.last_name}</h3>
                    <p className="text-gray-700 leading-relaxed mb-4">{selectedCoach.description}</p>
                    {selectedCoach.experience && (
                      <p className="text-steel-blue font-semibold">{selectedCoach.experience}</p>
                    )}
                    {selectedCoach.start_date && (
                      <p className="text-gray-600 mt-2">
                        <span className="font-semibold">Years with team:</span> {getYearsWithTeamDisplay(selectedCoach.start_date)}
                      </p>
                    )}
                  </div>
                  
                  {selectedCoach.achievements && (
                    <div className="bg-gray-50 p-6 rounded-lg">
                      <h3 className="text-lg font-bold mb-3">Achievements & Qualifications</h3>
                      <ul className="space-y-2">
                        {selectedCoach.achievements.map((achievement, index) => (
                          <li key={index} className="flex items-center gap-2">
                            <div className="w-2 h-2 bg-steel-blue rounded-full"></div>
                            <span className="text-gray-700">{achievement}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default Team;