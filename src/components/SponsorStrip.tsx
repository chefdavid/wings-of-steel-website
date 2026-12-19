import { Link, useLocation } from 'react-router-dom';
import { useVisibleSponsors } from '../hooks/useSponsors';
import { useIndividualSupporters } from '../hooks/useIndividualSupporters';
import SponsorLogo from './SponsorLogo';

// "Thank you to our sponsors" band, shown once, at the top of the footer, so
// it is on every page. Renders nothing at all until there is at least one
// sponsor switched on in the admin (or if the sponsors table is missing).
// The footer keeps its own "Sponsors" link either way.
const SponsorStrip = () => {
  const { sponsors } = useVisibleSponsors();
  const people = useIndividualSupporters();
  // /sponsors has its own list of individuals, so do not repeat it below.
  const { pathname } = useLocation();
  const showPeople = people.length > 0 && !pathname.startsWith('/sponsors');
  if (sponsors.length === 0 && !showPeople) return null;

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
      {showPeople && (
        <div className="mt-6 text-center">
          <h3 className="font-sport text-lg text-yellow-400 tracking-wide mb-2">Individual supporters</h3>
          <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm text-ice-blue">
            {people.map((name, i) => (
              <li key={`${name}-${i}`}>{name}</li>
            ))}
          </ul>
        </div>
      )}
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
