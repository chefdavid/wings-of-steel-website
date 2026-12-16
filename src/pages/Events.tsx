import { motion } from 'framer-motion'
import { Calendar, MapPin, ArrowRight } from 'lucide-react'
import { FaCar, FaGolfBall, FaHeart, FaHockeyPuck } from 'react-icons/fa'
import { Link } from 'react-router-dom'
import { useEventVisibility } from '../hooks/useEventVisibility'

interface EventCard {
  key: string
  name: string
  tagline: string
  date: string
  location: string
  description: string
  href: string
  icon: React.ReactNode
  color: string
  image: string
}

const allEvents: EventCard[] = [
  {
    key: 'have-my-back',
    name: 'Have My Back for Nationals',
    tagline: 'Sponsor a player. Send the team to San Jose.',
    date: 'Open now',
    location: 'Online, $25 / $50 / $100 / $500',
    description:
      "This is our 25th season helping children with disabilities get on the ice. We won 1st place the last 3 years and we need your help to get to 4. Choose the player you want to support and your name, family name or business name is printed on the back of that player's shirt. $500 puts it on every player's and coach's shirt.",
    href: '/have-my-back',
    icon: <FaHeart className="text-3xl" />,
    color: 'from-yellow-400 to-yellow-600',
    image: '/images/have-my-back-nationals-flyer.webp',
  },
  {
    key: 'car-decals',
    name: 'Car Decals Fundraiser',
    tagline: 'Show your support on the road',
    date: 'On sale now',
    location: 'Order online, $12 each',
    description:
      'Wings of Steel car decals with a sled hockey player and the jersey number you choose, about 4 x 5 inches. Sales help our athletes with equipment, travel and tournament fees.',
    href: '/car-decals',
    icon: <FaCar className="text-3xl" />,
    color: 'from-blue-500 to-blue-700',
    image: '/images/car-decals-flyer.webp',
  },
  {
    key: 'alumni-game',
    name: '25th Anniversary Alumni Game',
    tagline: 'Celebrating 25 years of the Wings of Steel',
    date: 'February 20, 2027 — 2:00 PM',
    location: 'Flyers Training Center, Voorhees',
    description:
      'All players, past and present, who have ever played for the Wings of Steel are invited to lace up and take the ice. Honoring Tom Brake and all of our players who are no longer with us.',
    href: '/alumni-game',
    icon: <FaHockeyPuck className="text-3xl" />,
    color: 'from-red-600 to-red-800',
    image: '/images/alumni-game-poster.jpg',
  },
  {
    key: 'hockey-for-a-cause',
    name: 'Hockey for a Cause',
    tagline: 'Wings of Steel vs Gloucester Catholic',
    date: 'March 22, 2026 — 1:20 PM',
    location: 'Voorhees Flyers Skate Zone',
    description:
      'Watch the GC Rams hop into sleds and face off against Wings of Steel in a fun exhibition game! Entry by donation, basket auction on-site. All proceeds keep sled hockey free for every child.',
    href: '/hockey-for-a-cause',
    icon: <FaHockeyPuck className="text-3xl" />,
    color: 'from-red-600 to-red-800',
    image: '/images/hockey-for-a-cause-flyer.jpg',
  },
  {
    key: 'topgolf',
    name: 'Topgolf Fundraiser',
    tagline: 'Swing for a cause — benefiting the youth team',
    date: 'October 25, 2026 — 11 AM - 2 PM',
    location: 'Topgolf Mt. Laurel, NJ',
    description:
      '$25 to play. Food and drink available for purchase. Baskets, 50/50 and a silent auction on-site. Every ticket helps keep sled hockey free for our youth athletes.',
    href: '/topgolf',
    icon: <FaGolfBall className="text-3xl" />,
    color: 'from-emerald-600 to-emerald-800',
    image: '/images/topgolf-hero.webp',
  },
  {
    key: 'golf-outing',
    name: 'Tom Brake Memorial Golf Outing',
    tagline: 'Tee off for a great cause',
    date: 'April 2026',
    location: 'TBD',
    description:
      'Join us for a day on the green supporting Wings of Steel. Foursomes, sponsorships, contests, and dinner — all proceeds go directly to keeping sled hockey free for every child.',
    href: '/golf-outing',
    icon: <FaGolfBall className="text-3xl" />,
    color: 'from-green-600 to-green-800',
    image: '/images/golf-hero.jpg',
  },
]

const Events = () => {
  const { isEventVisible, loading } = useEventVisibility()

  const visibleEvents = loading
    ? allEvents
    : allEvents.filter((e) => isEventVisible(e.key))

  return (
    <div className="min-h-screen bg-gradient-to-b from-dark-steel to-steel-gray">
      {/* Hero */}
      <section className="relative pt-12 pb-16 px-4 text-center">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="max-w-3xl mx-auto"
        >
          <h1 className="text-5xl md:text-6xl font-sport text-white mb-4 tracking-wide">
            UPCOMING EVENTS
          </h1>
          <p className="text-lg text-ice-blue/80 max-w-2xl mx-auto">
            Every event supports our mission —{' '}
            <span className="text-yellow-400 font-semibold">
              no child pays to play
            </span>
            . Come have fun, meet the team, and help keep sled hockey free for
            all kids.
          </p>
        </motion.div>
      </section>

      {/* Events Grid */}
      <section className="pb-24 px-4">
        <div className="max-w-5xl mx-auto">
          {visibleEvents.length > 0 ? (
            <div className="grid gap-8 md:grid-cols-2">
              {visibleEvents.map((event, idx) => (
                <motion.div
                  key={event.key}
                  initial={{ opacity: 0, y: 30 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: idx * 0.15 }}
                >
                  <Link
                    to={event.href}
                    className="group block bg-dark-steel/60 border border-steel-blue/20 rounded-2xl overflow-hidden hover:border-steel-blue/50 transition-all duration-300 hover:shadow-xl hover:shadow-steel-blue/10"
                  >
                    {/* Event image */}
                    <div className="relative h-44 overflow-hidden">
                      <img
                        src={event.image}
                        alt={event.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-dark-steel/80 to-transparent" />
                      <div className={`absolute bottom-0 left-0 right-0 h-1 bg-gradient-to-r ${event.color}`} />
                    </div>

                    <div className="p-6">
                      {/* Icon + name */}
                      <div className="flex items-center gap-3 mb-3">
                        <div className="text-steel-blue">{event.icon}</div>
                        <h2 className="text-2xl font-sport text-white tracking-wide group-hover:text-ice-blue transition-colors">
                          {event.name}
                        </h2>
                      </div>

                      <p className="text-yellow-400 text-sm font-semibold uppercase tracking-wider mb-3">
                        {event.tagline}
                      </p>

                      {/* Meta */}
                      <div className="flex flex-wrap gap-4 text-sm text-gray-400 mb-4">
                        <span className="flex items-center gap-1">
                          <Calendar size={14} />
                          {event.date}
                        </span>
                        <span className="flex items-center gap-1">
                          <MapPin size={14} />
                          {event.location}
                        </span>
                      </div>

                      <p className="text-gray-300 text-sm leading-relaxed mb-4">
                        {event.description}
                      </p>

                      {/* CTA */}
                      <span className="inline-flex items-center gap-2 text-yellow-400 font-sport tracking-wider group-hover:gap-3 transition-all">
                        Learn More{' '}
                        <ArrowRight
                          size={18}
                          className="group-hover:translate-x-1 transition-transform"
                        />
                      </span>
                    </div>
                  </Link>
                </motion.div>
              ))}
            </div>
          ) : (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-center py-16"
            >
              <Calendar
                size={48}
                className="mx-auto text-steel-blue/40 mb-4"
              />
              <p className="text-gray-400 text-lg">
                More events coming soon!
              </p>
              <p className="text-gray-500 text-sm mt-2">
                Check back later or follow us on social media for updates.
              </p>
            </motion.div>
          )}

          {/* More events teaser (always shown if we have events) */}
          {visibleEvents.length > 0 && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.6 }}
              className="text-center mt-12"
            >
              <p className="text-gray-500 text-sm">
                More events coming soon — stay tuned!
              </p>
            </motion.div>
          )}
        </div>
      </section>
    </div>
  )
}

export default Events
