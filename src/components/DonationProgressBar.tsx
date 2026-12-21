import { motion } from 'framer-motion';
import { useDonationGoals } from '../hooks/useDonationGoals';

interface DonationProgressBarProps {
  mode?: 'compact' | 'full' | 'floating';
  showDetails?: boolean;
  className?: string;
}

// A nearly empty bar tells visitors nobody is giving, which depresses giving.
// Below this share of the goal the bar and its raised/percent/days lines stay
// hidden and the page falls back to a plain donate call to action.
export const MIN_VISIBLE_PERCENT = 33;

const DonationProgressBar = ({ 
  mode = 'compact', 
  showDetails = true,
  className = '' 
}: DonationProgressBarProps) => {
  const { activeGoal, loading } = useDonationGoals();

  // While loading we render nothing rather than a skeleton: if the goal turns
  // out to be empty the skeleton would flash in and vanish, shifting layout.
  if (loading || !activeGoal) {
    return null;
  }

  const {
    current_amount,
    percentage_complete,
    days_remaining
  } = activeGoal;

  // A thermometer at "$0 raised · 0.0% complete" is negative social proof on
  // the page's primary conversion. Stay hidden until there is real progress.
  if (!current_amount || current_amount <= 0) {
    return null;
  }

  // The trip to nationals shows from the first dollar: it is a campaign with a
  // public goal and a date, so an early bar is the "road" starting, not a sign
  // that nobody is giving.
  const isCampaign = activeGoal.goal_type === 'campaign';
  if (!isCampaign && percentage_complete < MIN_VISIBLE_PERCENT) {
    return null;
  }

  const formattedCurrent = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(current_amount);

  // Cap the visible bar below 100% so it always invites more giving — even
  // when actual donations have crossed the goal target. We never show "full"
  // or "exceeded" states publicly, and we never disclose the raw target so
  // donors can't compare raised-vs-target and conclude the team is funded.
  const MAX_DISPLAY_PERCENT = 90;
  const percentage = Math.min(percentage_complete, isCampaign ? 100 : MAX_DISPLAY_PERCENT);
  // A campaign goal (for example the trip to nationals) shows its own name.
  const goalLabel = isCampaign ? 'Road to Nationals' : 'Monthly Goal';
  const formattedTarget = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(activeGoal.target_amount);
  const goalNote = isCampaign
    ? 'Every gift counts toward getting the team there.'
    : 'Tracked month by month to keep every player on the ice.';
  const raisedLabel = isCampaign ? `Raised toward ${formattedTarget}:` : 'Raised this month:';
  const completionLabel = `${percentage.toFixed(1)}% ${isCampaign ? 'of the way to San Jose' : 'complete'}`;

  // Compact mode (for hero section)
  if (mode === 'compact') {
    return (
      <div className={`${className}`}>
        {showDetails && (
          <div className="flex justify-between items-center mb-2 text-sm">
            <span className="text-gray-200">
              {goalLabel}
            </span>
            <span className="text-yellow-400 font-semibold">
              {formattedCurrent}{isCampaign ? ` of ${formattedTarget}` : ' raised'}
            </span>
          </div>
        )}
        <div className="w-full bg-steel-gray/50 rounded-full h-3 overflow-hidden border border-steel-blue/30">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${percentage}%` }}
            transition={{ duration: 1, ease: 'easeOut' }}
            className="h-full bg-yellow-400 rounded-full shadow-lg"
          />
        </div>
        {showDetails && (
          <div className="flex justify-between items-center mt-1 text-xs text-ice-blue">
            <span className="font-semibold">{completionLabel}</span>
            {days_remaining !== null && days_remaining > 0 && (
              <span className="text-yellow-400 font-semibold">{days_remaining} days remaining</span>
            )}
          </div>
        )}
      </div>
    );
  }

  // Full mode (for donation modal/page)
  if (mode === 'full') {
    return (
      <div className={`bg-dark-steel backdrop-blur-sm rounded-lg p-6 border-2 border-steel-blue ${className}`}>
        <div className="flex justify-between items-center mb-4">
          <div>
            <h3 className="text-xl font-sport text-white">{goalLabel}</h3>
            <p className="text-sm text-ice-blue mt-1">{goalNote}</p>
          </div>
          <div className="text-right">
            <div className="text-3xl font-sport text-yellow-400">{percentage.toFixed(1)}%</div>
            <div className="text-xs text-ice-blue">Complete</div>
          </div>
        </div>
        
        <div className="w-full bg-steel-gray/50 rounded-full h-5 overflow-hidden mb-4 border border-steel-blue/30">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${percentage}%` }}
            transition={{ duration: 1, ease: 'easeOut' }}
            className="h-full bg-yellow-400 rounded-full shadow-lg"
          />
        </div>

        <div className="flex justify-between items-center text-sm">
          <div>
            <span className="text-ice-blue">{raisedLabel}</span>
            <span className="text-white font-bold ml-2 text-yellow-400">{formattedCurrent}</span>
          </div>
          {days_remaining !== null && days_remaining > 0 && (
            <div>
              <span className="text-yellow-400 font-semibold">{days_remaining} days left</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Floating mode (mini version for floating button)
  if (mode === 'floating') {
    return (
      <div className={`${className}`}>
        <div className="text-xs text-white/90 mb-1 text-center">
          {percentage.toFixed(0)}%
        </div>
        <div className="w-full bg-white/20 rounded-full h-1.5 overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${percentage}%` }}
            transition={{ duration: 1, ease: 'easeOut' }}
            className="h-full bg-yellow-400 rounded-full"
          />
        </div>
      </div>
    );
  }

  return null;
};

export default DonationProgressBar;
