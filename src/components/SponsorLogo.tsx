import { safeHttpUrl, type Sponsor } from '../hooks/useSponsors';

interface SponsorLogoProps {
  sponsor: Sponsor;
  /** Tailwind height class for the logo image. */
  heightClass?: string;
}

// One sponsor tile: logo (or the name in text when there is no logo) on a
// light grey card. The faint outline on the image keeps white logos visible
// on the light card; dark logos read as normal.
const SponsorLogo = ({ sponsor, heightClass = 'h-12' }: SponsorLogoProps) => {
  const logo = safeHttpUrl(sponsor.logo_url);
  const href = safeHttpUrl(sponsor.website_url);

  const inner = logo ? (
    <img
      src={logo}
      alt={sponsor.name}
      loading="lazy"
      decoding="async"
      className={`${heightClass} w-auto max-w-[9rem] sm:max-w-[11rem] object-contain [filter:drop-shadow(0_0_1px_rgba(15,23,42,0.6))]`}
    />
  ) : (
    <span className="font-display text-base sm:text-lg font-semibold leading-tight text-gray-900 text-center">
      {sponsor.name}
    </span>
  );

  const tileClass =
    'flex items-center justify-center min-h-[4.5rem] px-4 py-3 rounded-lg bg-gray-100 border border-gray-300 transition-colors';

  if (!href) {
    return <div className={tileClass}>{inner}</div>;
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener sponsored"
      className={`${tileClass} hover:bg-white hover:border-ice-blue focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400`}
      aria-label={`${sponsor.name} (opens in a new tab)`}
    >
      {inner}
    </a>
  );
};

export default SponsorLogo;
