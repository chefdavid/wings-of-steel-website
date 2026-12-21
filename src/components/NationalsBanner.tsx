import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { FaHeart } from 'react-icons/fa';
import UsaHockeyLogo from './UsaHockeyLogo';
import DonationProgressBar from './DonationProgressBar';
import { useDonationGoals } from '../hooks/useDonationGoals';
import { useEventVisibility } from '../hooks/useEventVisibility';
import { isDevPreview } from '../utils/devPreview';
import { HMB_EVENT_KEY, HMB_PATH, HMB_TIERS, hmbIsClosed } from '../data/haveMyBack';
import {
  NATIONALS_DATES,
  NATIONALS_INFO_URL,
  NATIONALS_PLACE,
  NATIONALS_TITLES,
  SEASON_LINE,
  nationalsIsOver,
} from '../data/nationals';

// The event facts live in src/data/nationals.ts. The banner hides once the
// event is over.

const formatDollars = (amount: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);

/** Back of a team T-shirt, so the campaign reads at a glance. */
const ShirtBack = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 220 210" className={className} aria-hidden="true">
    <path
      d="M72 8 Q110 26 148 8 L212 42 L192 90 L170 80 L170 204 L50 204 L50 80 L28 90 L8 42 Z"
      fill="#131c25"
      stroke="#facc15"
      strokeWidth="4"
      strokeLinejoin="round"
    />
    <g textAnchor="middle" fontWeight="700" fontFamily="Oswald, sans-serif">
      <g fill="#facc15" fontSize="13">
        <text x="110" y="55">THANKS FOR HAVING</text>
        <text x="110" y="72">MY BACK!</text>
      </g>
      <g fill="#ffffff" fontSize="13">
        <text x="110" y="108">YOUR NAME</text>
        <text x="110" y="133">YOUR FAMILY</text>
        <text x="110" y="158">YOUR BUSINESS</text>
      </g>
    </g>
  </svg>
);

const NationalsBanner = () => {
  const { activeGoal } = useDonationGoals();
  // Have My Back raises money for the same trip, so its button sits here
  // rather than in a banner of its own (the stack above the hero is tall
  // enough). It shows while the promotion is switched on and still open.
  const { isEventVisible, loading: visibilityLoading } = useEventVisibility();
  const hmbOpen =
    !visibilityLoading && (isEventVisible(HMB_EVENT_KEY) || isDevPreview()) && !hmbIsClosed();

  if (nationalsIsOver()) {
    return null;
  }

  // The dollar goal comes from the campaign goal set in the admin, so the
  // banner never quotes a number the goal bar is not tracking.
  const campaign = activeGoal?.goal_type === 'campaign' ? activeGoal : null;

  // While Have My Back is open the banner is about the T-shirt campaign: what it
  // is, what you get and one button. Nationals is the reason, in a line below.
  if (hmbOpen) {
    return (
      <motion.aside
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="bg-gradient-to-r from-dark-steel via-steel-blue to-dark-steel border-b-4 border-yellow-400"
        aria-label="Have My Back T-shirt campaign for nationals"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-col md:flex-row items-center justify-center gap-4 md:gap-10 text-center md:text-left">
          <Link to={`${HMB_PATH}#back-a-player`} aria-label="Have my back" className="flex-shrink-0">
            <ShirtBack className="w-40 sm:w-52 h-auto drop-shadow-xl" />
          </Link>
          <div>
            <div className="inline-block bg-yellow-400 text-dark-steel font-display font-bold tracking-widest uppercase text-xs sm:text-sm px-3 py-1 rounded">
              Have My Back at Nationals

            </div>
            <h2 className="text-white font-sport text-4xl sm:text-5xl leading-none mt-2">
              Sponsor a player or coach.
              <br />
              <span className="text-yellow-400">Your name goes on their shirt.</span>
            </h2>
            <p className="text-white text-base sm:text-lg mt-2">
              ${HMB_TIERS[0].amount} puts your name on the back of their Nationals T-shirt and helps get them to San Jose.
            </p>
            <div className="flex flex-wrap justify-center md:justify-start items-center gap-3 mt-3">
              <Link
                to={`${HMB_PATH}#back-a-player`}
                className="inline-flex items-center gap-2 bg-yellow-400 hover:bg-yellow-300 text-dark-steel font-bold text-base sm:text-lg px-6 py-3 rounded-md transition-colors"
              >
                <FaHeart aria-hidden="true" />
                Have my back
              </Link>
              <Link
                to="/donate"
                className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white border border-white/30 font-semibold text-sm sm:text-base px-5 py-3 rounded-md transition-colors"
              >
                Just donate
              </Link>
            </div>
            {campaign && (
              <div className="mt-4 max-w-md mx-auto md:mx-0 text-left">
                <DonationProgressBar mode="compact" showDetails={true} />
              </div>
            )}
            <p className="text-ice-blue text-xs sm:text-sm mt-3">
              Help the {NATIONALS_TITLES} champions get to{' '}
              <a href={NATIONALS_INFO_URL} target="_blank" rel="noopener noreferrer" className="underline hover:text-yellow-400">
                Sled Nationals
              </a>{' '}
              · {NATIONALS_DATES} · {NATIONALS_PLACE}
              <br />
              {SEASON_LINE}.
            </p>
          </div>
        </div>
      </motion.aside>
    );
  }

  return (
    <motion.aside
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="bg-gradient-to-r from-dark-steel via-steel-blue to-dark-steel border-b-2 border-yellow-400"
      aria-label="Help send Wings of Steel to nationals in San Jose"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 lg:gap-6">
          <div className="flex items-center gap-4 text-center lg:text-left">
            <a
              href={NATIONALS_INFO_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="USA Hockey Sled Nationals tournament information"
              className="hidden sm:block flex-shrink-0 hover:opacity-80 transition-opacity"
            >
              <UsaHockeyLogo className="w-28 h-14" />
            </a>
            <div className="flex-1">
              <div className="text-yellow-400 text-xs sm:text-sm font-display font-bold tracking-widest uppercase">
                National Champions {NATIONALS_TITLES}
              </div>
              <div className="text-white font-sport text-2xl sm:text-3xl leading-tight mt-1">
                We won 1st place the last 3 years.{' '}
                <span className="text-yellow-400">We need your help to get to 4.</span>
              </div>
              <div className="text-ice-blue text-sm sm:text-base font-semibold mt-1">{SEASON_LINE}.</div>
              <div className="text-white text-sm sm:text-base mt-1">
                Make a donation to help send the team to San Jose.
              </div>
              <div className="text-ice-blue text-xs sm:text-sm mt-1">
                USA Hockey Sled Nationals · {NATIONALS_DATES} · {NATIONALS_PLACE}
                {campaign && <> · Goal: {formatDollars(campaign.target_amount)}</>}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-center items-center gap-3 lg:flex-shrink-0">
            <Link
              to="/donate"
              className="inline-flex items-center gap-2 bg-yellow-400 hover:bg-yellow-300 text-dark-steel font-bold text-sm sm:text-base px-5 py-2.5 rounded-md transition-colors"
            >
              Make a donation
            </Link>
            <a
              href={NATIONALS_INFO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-ice-blue text-sm underline hover:text-yellow-400"
            >
              Tournament info
            </a>
          </div>
        </div>
      </div>
    </motion.aside>
  );
};

export default NationalsBanner;
