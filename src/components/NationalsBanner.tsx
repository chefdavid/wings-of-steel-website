import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { FaTrophy } from 'react-icons/fa';
import { useDonationGoals } from '../hooks/useDonationGoals';

// 2027 USA Hockey Sled Hockey National Championships, April 29 - May 2, 2027,
// Tech CU Arena, San Jose, CA (usahockey.com/disabledhockeyevents, read
// 2026-12-15). The banner hides at 00:00 local the day after the final day.
// Bump these for the next event.
const EVENT_END_LOCAL = new Date('2027-05-03T00:00:00');
const EVENT_DATES = 'April 29 – May 2, 2027';
const EVENT_PLACE = 'Tech CU Arena, San Jose, CA';
const EVENT_INFO_URL = 'https://www.usahockey.com/2027slednationals';

const formatDollars = (amount: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);

const NationalsBanner = () => {
  const { activeGoal } = useDonationGoals();

  if (Date.now() >= EVENT_END_LOCAL.getTime()) {
    return null;
  }

  // The dollar goal comes from the campaign goal set in the admin, so the
  // banner never quotes a number the goal bar is not tracking.
  const campaign = activeGoal?.goal_type === 'campaign' ? activeGoal : null;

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
            <FaTrophy className="hidden sm:block text-yellow-400 text-4xl flex-shrink-0" aria-hidden="true" />
            <div className="flex-1">
              <div className="text-yellow-400 text-xs sm:text-sm font-display font-bold tracking-widest uppercase">
                National Champions 2024 · 2025 · 2026
              </div>
              <div className="text-white font-sport text-2xl sm:text-3xl leading-tight mt-1">
                Help send the team to San Jose for a fourth
              </div>
              <div className="text-ice-blue text-xs sm:text-sm mt-1">
                USA Hockey Sled Nationals · {EVENT_DATES} · {EVENT_PLACE}
                {campaign && <> · Goal: {formatDollars(campaign.target_amount)}</>}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-center items-center gap-3 lg:flex-shrink-0">
            <Link
              to="/donate"
              className="inline-flex items-center gap-2 bg-yellow-400 hover:bg-yellow-300 text-dark-steel font-bold text-sm sm:text-base px-5 py-2.5 rounded-md transition-colors"
            >
              Send the team to nationals
            </Link>
            <a
              href={EVENT_INFO_URL}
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
