import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { useEventVisibility } from '../hooks/useEventVisibility';
import { isDevPreview } from '../utils/devPreview';
import { DECAL_EVENT_KEY, DECAL_PATH, DECAL_PRICE, DECAL_SIZE, decalsAreClosed } from '../data/carDecals';

// Home page strip for the car decal fundraiser. Comes down when the sale is
// hidden in admin (Event Visibility) or once its closing date passes.
const CarDecalsBanner = () => {
  const { isEventVisible, loading } = useEventVisibility();

  if (loading || (!isEventVisible(DECAL_EVENT_KEY) && !isDevPreview())) return null;
  if (decalsAreClosed()) return null;

  return (
    <motion.aside
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="bg-gradient-to-r from-[#0d1a5c] via-[#14267F] to-[#0d1a5c] border-b-2 border-yellow-400"
      aria-label="Car decals fundraiser announcement"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 lg:gap-6">
          <div className="flex flex-col items-center gap-3 text-center sm:flex-row sm:gap-4 lg:text-left">
            {/* The decal itself, cut from the flyer's car window. */}
            <img
              src="/images/car-decal.webp"
              alt="The decal: a sled hockey player, the number 8 and the words Sled Hockey"
              width={360}
              height={239}
              className="h-20 w-auto flex-shrink-0 rounded-lg ring-1 ring-white/25 sm:h-24"
            />
            <div>
              <div className="text-yellow-400 text-xs sm:text-sm font-display font-bold tracking-widest uppercase">
                Show your support on the road
              </div>
              <div className="text-white font-sport text-2xl sm:text-3xl leading-tight mt-1">
                Car Decals Fundraiser
              </div>
              <div className="text-blue-50 text-xs sm:text-sm mt-1">
                ${DECAL_PRICE} each · with the jersey number you choose · about {DECAL_SIZE}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-2 sm:gap-3 lg:flex-shrink-0">
            <Link
              to={`${DECAL_PATH}#order`}
              className="inline-flex items-center gap-2 bg-yellow-400 hover:bg-yellow-300 text-dark-steel font-semibold text-sm px-5 py-2.5 rounded-md transition-colors"
            >
              Order Decals
            </Link>
            <Link
              to={DECAL_PATH}
              className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white border border-white/30 font-semibold text-sm px-4 py-2.5 rounded-md transition-colors"
            >
              Details
            </Link>
          </div>
        </div>
      </div>
    </motion.aside>
  );
};

export default CarDecalsBanner;
