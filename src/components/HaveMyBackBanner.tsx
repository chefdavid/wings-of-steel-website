import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { FaHeart } from 'react-icons/fa';
import { useEventVisibility } from '../hooks/useEventVisibility';
import { isDevPreview } from '../utils/devPreview';
import { HMB_EVENT_KEY, HMB_PATH, hmbIsClosed } from '../data/haveMyBack';

// Home page strip for Have My Back. Comes down when the promotion is hidden in
// admin (Event Visibility) or once the print deadline passes.
const HaveMyBackBanner = () => {
  const { isEventVisible, loading } = useEventVisibility();

  if (loading || (!isEventVisible(HMB_EVENT_KEY) && !isDevPreview())) return null;
  if (hmbIsClosed()) return null;

  return (
    <motion.aside
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="bg-gradient-to-r from-[#0d1a5c] via-[#14267F] to-[#0d1a5c] border-b-2 border-yellow-400"
      aria-label="Have My Back announcement"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 lg:gap-6">
          <div className="flex items-center gap-4 text-center lg:text-left">
            <FaHeart className="hidden sm:block text-yellow-400 text-3xl sm:text-4xl flex-shrink-0" aria-hidden="true" />
            <div>
              <div className="text-yellow-400 text-xs sm:text-sm font-display font-bold tracking-widest uppercase">
                Back a player. Support a dream.
              </div>
              <div className="text-white font-sport text-2xl sm:text-3xl leading-tight mt-1">
                Have My Back
              </div>
              <div className="text-blue-50 text-xs sm:text-sm mt-1">
                Your name on the back of a player's shirt · $25 individual · $50 family · $100 business
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-2 sm:gap-3 lg:flex-shrink-0">
            <Link
              to={`${HMB_PATH}#back-a-player`}
              className="inline-flex items-center gap-2 bg-yellow-400 hover:bg-yellow-300 text-dark-steel font-semibold text-sm px-5 py-2.5 rounded-md transition-colors"
            >
              Back a Player
            </Link>
            <a
              href="#team-players"
              className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white border border-white/30 font-semibold text-sm px-4 py-2.5 rounded-md transition-colors"
            >
              Meet the Players
            </a>
          </div>
        </div>
      </div>
    </motion.aside>
  );
};

export default HaveMyBackBanner;
