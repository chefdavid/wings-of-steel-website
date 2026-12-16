import { FaHeart, FaUniversalAccess, FaFacebook, FaHandshake } from 'react-icons/fa';
import UsaHockeyLogo from './UsaHockeyLogo';
import { Link } from 'react-router-dom';
import SponsorStrip from './SponsorStrip';

const Footer = () => {

  return (
    <footer className="bg-dark-steel text-white py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <SponsorStrip />
        <div className="text-center">
          <p className="text-lg font-sport mb-2">WINGS OF STEEL SLED HOCKEY</p>
          <p className="text-sm text-gray-400 mb-6">
            501(c)(3) Nonprofit Organization • No Child Pays to Play
          </p>
          
          <div className="mb-6">
            <a 
              href="https://www.usahockey.com/" 
              target="_blank" 
              rel="noopener noreferrer"
              className="inline-block hover:opacity-80 transition-opacity"
              aria-label="USA Hockey"
            >
              <UsaHockeyLogo className="w-32 h-16" />
            </a>
          </div>

          <div className="mb-6 flex flex-col sm:flex-row items-center justify-center gap-4">
            <a
              href="https://www.facebook.com/wingsofsteel"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-ice-blue hover:text-blue-400 transition-colors text-sm bg-steel-blue/30 px-4 py-2 rounded-lg hover:bg-steel-blue/50"
              aria-label="Follow us on Facebook"
            >
              <FaFacebook className="text-2xl" aria-hidden="true" />
              Follow Us on Facebook
            </a>
            <Link
              to="/sponsors"
              className="inline-flex items-center gap-2 text-ice-blue hover:text-yellow-400 transition-colors text-sm"
            >
              <FaHandshake aria-hidden="true" />
              Sponsors
            </Link>
            <Link
              to="/accessibility"
              className="inline-flex items-center gap-2 text-ice-blue hover:text-yellow-400 transition-colors text-sm"
            >
              <FaUniversalAccess aria-hidden="true" />
              Accessibility Statement
            </Link>
          </div>

          {/* No Donate button here: the nav, hero, and Get Involved section
              already carry the ask — a fourth gold CTA diluted all of them. */}
          <div className="flex items-center justify-center gap-2 text-sm text-gray-400">
            <span>© {new Date().getFullYear()} Wings of Steel. Made with</span>
            <FaHeart className="text-red-500" aria-hidden="true" />
            <span>for our community</span>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;