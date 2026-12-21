import { FaInstagram } from 'react-icons/fa';
import { cleanInstagram, instagramUrl } from '../utils/instagram';

/**
 * Instagram logo link for a player's card. Renders nothing without a handle.
 * `compact` is just the logo (tight spots); otherwise logo and @handle.
 */
const InstagramLink = ({ handle, name, compact = false, className = '' }: { handle?: string | null; name: string; compact?: boolean; className?: string }) => {
  const url = instagramUrl(handle);
  if (!url) return null;
  const clean = cleanInstagram(handle);
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      aria-label={`${name} on Instagram, @${clean} (opens in a new tab)`}
      title={`@${clean} on Instagram`}
      className={`inline-flex items-center gap-1.5 rounded-full bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600 font-bold text-white shadow transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${
        compact ? 'h-9 w-9 justify-center text-lg' : 'px-3 py-1.5 text-xs'
      } ${className}`}
    >
      <FaInstagram aria-hidden="true" className={compact ? '' : 'text-base'} />
      {!compact && <span>@{clean}</span>}
    </a>
  );
};

export default InstagramLink;
