import { Link } from 'react-router-dom';
import { useVisibleSponsors } from '../hooks/useSponsors';
import SponsorLogo from './SponsorLogo';

// "Thank you to our sponsors" band, shown once, at the top of the footer, so
// it is on every page. Renders nothing at all until there is at least one
// sponsor switched on in the admin (or if the sponsors table is missing).
// The footer keeps its own "Sponsors" link either way.
const SponsorStrip = () => {
  const { sponsors } = useVisibleSponsors();
  if (sponsors.length === 0) return null;

  return (
    <section aria-labelledby="sponsor-strip-heading" className="mb-8 pb-8 border-b border-steel-gray">
      <h2 id="sponsor-strip-heading" className="text-center font-sport text-2xl text-white mb-5 tracking-wide">
        Thank you to our sponsors
      </h2>
      <ul className="flex flex-wrap justify-center gap-3 sm:gap-4">
        {sponsors.map((sponsor) => (
          <li key={sponsor.id} className="w-[calc(50%-0.375rem)] sm:w-auto sm:min-w-[10rem]">
            <SponsorLogo sponsor={sponsor} heightClass="h-10 sm:h-12" />
          </li>
        ))}
      </ul>
      <p className="mt-5 text-center">
        <Link
          to="/sponsors"
          className="text-sm text-ice-blue underline underline-offset-2 hover:text-yellow-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 rounded-sm"
        >
          Become a sponsor
        </Link>
      </p>
    </section>
  );
};

export default SponsorStrip;
