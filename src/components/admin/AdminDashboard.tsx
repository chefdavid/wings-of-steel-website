import { useState } from 'react';
import { motion } from 'framer-motion';
import { FaUsers, FaHockeyPuck, FaCalendarAlt, FaCog, FaSignOutAlt, FaBars, FaTimes, FaClock, FaGolfBall, FaTrophy, FaEye, FaHeart, FaChartLine, FaCar, FaChevronDown, FaChevronRight, FaClipboardList, FaNewspaper, FaHome, FaShoppingBag, FaDollarSign, FaHandshake } from 'react-icons/fa';
import { Users } from 'lucide-react';
import type { IconType } from 'react-icons';
import PlayerManagement from './PlayerManagement';
import CoachManagement from './CoachManagement';
import HeroSectionEditor from './HeroSectionEditor';
import GameScheduleManagement from './GameScheduleManagement';
import GameHighlightsManagement from './GameHighlightsManagement';
import OpponentTeamsManagement from './OpponentTeamsManagement';
import PracticeScheduleManagement from './PracticeScheduleManagement';
import GolfOutingAdmin from './GolfOutingAdmin';
import EventVisibilityManagement from './EventVisibilityManagement';
import DonationManagement from './DonationManagement';
import DonationGoalManagement from './DonationGoalManagement';
import TopgolfAdmin from './TopgolfAdmin';
import AlumniGameAdmin from './AlumniGameAdmin';
import CarDecalAdmin from './CarDecalAdmin';
import HaveMyBackAdmin from './HaveMyBackAdmin';
import RegistrationManagement from './RegistrationManagement';
import PressStoriesManagement from './PressStoriesManagement';
import StoreOrdersAdmin from './StoreOrdersAdmin';
import SponsorsAdmin from './SponsorsAdmin';
import AdminHome from './AdminHome';

type AdminSection = 'home' | 'players' | 'coaches' | 'site-sections' | 'schedule' | 'game-highlights' | 'press-stories' | 'practice' | 'opponents' | 'golf-outing' | 'topgolf' | 'alumni-game' | 'car-decals' | 'have-my-back' | 'event-visibility' | 'donations' | 'donation-goals' | 'store-orders' | 'sponsors' | 'registrations';

interface AdminDashboardProps {
  onLogout: () => void;
}

interface MenuItem {
  id: AdminSection;
  label: string;
  icon: IconType | typeof Users;
}

interface MenuGroup {
  key: string;
  label: string;
  icon: IconType;
  items: MenuItem[];
}

// Home sits on its own above these; every other screen lives in one group.
const menuGroups: MenuGroup[] = [
  {
    key: 'money',
    label: 'Money',
    icon: FaDollarSign,
    items: [
      { id: 'donations', label: 'Donations', icon: FaHeart },
      { id: 'donation-goals', label: 'Donation Goals', icon: FaChartLine },
      { id: 'store-orders', label: 'Store Orders', icon: FaShoppingBag },
      { id: 'sponsors', label: 'Sponsors', icon: FaHandshake },
    ],
  },
  {
    key: 'events',
    label: 'Events',
    icon: FaCalendarAlt,
    items: [
      { id: 'car-decals', label: 'Car Decals', icon: FaCar },
      { id: 'have-my-back', label: 'Have My Back for Nationals', icon: FaHeart },
      { id: 'alumni-game', label: 'Alumni Game Sign-Ups', icon: FaHockeyPuck },
      { id: 'golf-outing', label: 'Golf Outing', icon: FaGolfBall },
      { id: 'topgolf', label: 'Topgolf', icon: FaGolfBall },
    ],
  },
  {
    key: 'team',
    label: 'Team',
    icon: FaUsers,
    items: [
      { id: 'registrations', label: 'New Player Registration', icon: FaClipboardList },
      { id: 'players', label: 'Team Roster', icon: FaUsers },
      { id: 'coaches', label: 'Coaching Staff', icon: FaHockeyPuck },
      { id: 'opponents', label: 'Opponent Teams', icon: Users },
      { id: 'practice', label: 'Practice Schedule', icon: FaClock },
      { id: 'schedule', label: 'Game Schedule', icon: FaCalendarAlt },
      { id: 'game-highlights', label: 'Game Highlights', icon: FaTrophy },
    ],
  },
  {
    key: 'website',
    label: 'Website',
    icon: FaCog,
    items: [
      { id: 'press-stories', label: 'The Wings Press', icon: FaNewspaper },
      { id: 'site-sections', label: 'Site Content', icon: FaCog },
      { id: 'event-visibility', label: 'Event Visibility', icon: FaEye },
    ],
  },
];

const AdminDashboard = ({ onLogout }: AdminDashboardProps) => {
  const [activeSection, setActiveSection] = useState<AdminSection>('home');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Groups start open, like the old Events group did.
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const isGroupActive = (group: MenuGroup) => group.items.some(item => item.id === activeSection);

  const renderContent = () => {
    switch (activeSection) {
      case 'home':
        return <AdminHome onGo={(section) => setActiveSection(section as AdminSection)} />;
      case 'store-orders':
        return <StoreOrdersAdmin />;
      case 'sponsors':
        return <SponsorsAdmin />;
      case 'golf-outing':
        return <GolfOutingAdmin />;
      case 'topgolf':
        return <TopgolfAdmin />;
      case 'car-decals':
        return <CarDecalAdmin />;
      case 'have-my-back':
        return <HaveMyBackAdmin />;
      case 'alumni-game':
        return <AlumniGameAdmin />;
      case 'event-visibility':
        return <EventVisibilityManagement />;
      case 'registrations':
        return <RegistrationManagement />;
      case 'donations':
        return <DonationManagement />;
      case 'donation-goals':
        return <DonationGoalManagement />;
      case 'players':
        return <PlayerManagement />;
      case 'coaches':
        return <CoachManagement />;
      case 'opponents':
        return <OpponentTeamsManagement />;
      case 'practice':
        return <PracticeScheduleManagement />;
      case 'site-sections':
        return <HeroSectionEditor />;
      case 'schedule':
        return <GameScheduleManagement />;
      case 'game-highlights':
        return <GameHighlightsManagement />;
      case 'press-stories':
        return <PressStoriesManagement />;
      default:
        return <AdminHome onGo={(section) => setActiveSection(section as AdminSection)} />;
    }
  };

  const getCurrentLabel = () => {
    if (activeSection === 'home') return 'Home';
    for (const group of menuGroups) {
      const item = group.items.find(i => i.id === activeSection);
      if (item) return item.label;
    }
    return 'Dashboard';
  };

  // Same menu in the desktop and mobile sidebars; `afterPick` closes the mobile one.
  const renderNav = (afterPick?: () => void) => {
    const pick = (id: AdminSection) => {
      setActiveSection(id);
      afterPick?.();
    };
    return (
      <nav className="flex-1 mt-6 overflow-y-auto">
        <button
          onClick={() => pick('home')}
          className={`w-full flex items-center gap-3 px-6 py-3 text-left transition-colors ${
            activeSection === 'home'
              ? 'bg-steel-blue text-white'
              : 'text-gray-300 hover:bg-steel-gray hover:text-white'
          }`}
        >
          <FaHome className="text-lg" />
          Home
        </button>

        {menuGroups.map((group) => {
          const open = !collapsed[group.key];
          return (
            <div key={group.key} className="mb-2">
              <button
                onClick={() => setCollapsed({ ...collapsed, [group.key]: open })}
                className={`w-full flex items-center justify-between px-6 py-3 text-left transition-colors ${
                  isGroupActive(group)
                    ? 'bg-steel-gray text-white'
                    : 'text-gray-300 hover:bg-steel-gray hover:text-white'
                }`}
              >
                <div className="flex items-center gap-3">
                  <group.icon className="text-lg" />
                  {group.label}
                </div>
                {open ? <FaChevronDown className="text-sm" /> : <FaChevronRight className="text-sm" />}
              </button>
              {open && (
                <div className="bg-dark-steel/50">
                  {group.items.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => pick(item.id)}
                      className={`w-full flex items-center gap-3 pl-12 pr-6 py-2.5 text-left transition-colors text-sm ${
                        activeSection === item.id
                          ? 'bg-steel-blue text-white'
                          : 'text-gray-400 hover:bg-steel-gray hover:text-white'
                      }`}
                    >
                      <item.icon className="text-base" />
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    );
  };

  return (
    <div className="min-h-screen bg-gray-100 flex">
      {/* Mobile sidebar backdrop */}
      {sidebarOpen && (
        <div 
          className="fixed inset-0 bg-black bg-opacity-50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div className="hidden lg:flex lg:flex-col w-64 bg-dark-steel shadow-lg h-screen">
        <div className="flex items-center justify-between p-6 border-b border-steel-gray">
          <h1 className="text-xl font-bold text-white">Wings Admin</h1>
        </div>

        {renderNav()}

        <div className="mt-auto p-6 border-t border-steel-gray">
          <button
            onClick={onLogout}
            className="w-full flex items-center gap-3 px-4 py-2 text-gray-300 hover:bg-red-600 hover:text-white rounded-lg transition-colors"
          >
            <FaSignOutAlt />
            Sign Out
          </button>
        </div>
      </div>

      {/* Mobile Sidebar */}
      <motion.div
        initial={false}
        animate={{ x: sidebarOpen ? 0 : '-100%' }}
        className="fixed lg:hidden inset-y-0 left-0 z-50 w-64 bg-dark-steel shadow-lg flex flex-col h-screen"
      >
        <div className="flex items-center justify-between p-6 border-b border-steel-gray">
          <h1 className="text-xl font-bold text-white">Wings Admin</h1>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-white hover:text-gray-300"
          >
            <FaTimes />
          </button>
        </div>

        {renderNav(() => setSidebarOpen(false))}

        <div className="p-6 border-t border-steel-gray">
          <button
            onClick={onLogout}
            className="w-full flex items-center gap-3 px-4 py-2 text-gray-300 hover:bg-red-600 hover:text-white rounded-lg transition-colors"
          >
            <FaSignOutAlt />
            Sign Out
          </button>
        </div>
      </motion.div>

      {/* Main content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Who is signed in. Orders entered here are logged with this name. */}
        <div role="status" className="bg-yellow-100 border-b border-yellow-300 px-6 py-2 text-sm text-yellow-900">
          <span className="font-semibold">Signed in as {sessionStorage.getItem('wos-admin-email') || 'unknown (sign out and back in)'}.</span>{' '}
          Orders and changes made here are logged with your name, the time and your network address.
        </div>
        {/* Header */}
        <header className="bg-white shadow-sm border-b border-gray-200 px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden text-gray-600 hover:text-gray-900"
              >
                <FaBars className="text-xl" />
              </button>
              <h2 className="text-2xl font-bold text-gray-900">
                {getCurrentLabel()}
              </h2>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-sm text-gray-600">
                Admin Dashboard
              </div>
            </div>
          </div>
        </header>

        {/* Content */}
        {/* Every admin screen renders in here. The site theme defaults text to
            white and sets `color-scheme: dark`, which made unstyled text
            white-on-white and form fields dark-on-dark on these light cards.
            Setting both here fixes all screens at once. */}
        <main className="flex-1 p-3 sm:p-6 overflow-auto text-gray-900" style={{ colorScheme: 'light' }}>
          {renderContent()}
        </main>
      </div>
    </div>
  );
}

export default AdminDashboard;