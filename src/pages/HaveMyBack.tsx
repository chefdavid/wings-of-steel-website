import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { AlertTriangle, Car, Check, CheckCircle, CreditCard, Heart, Loader, Lock, Share2, Trophy } from 'lucide-react'
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'
import DonationProgressBar from '../components/DonationProgressBar'
import TrendingBoard, { type BoardPerson } from '../components/TrendingBoard'
import { computeGame } from '../utils/hmbGame'
import type { Stripe } from '@stripe/stripe-js'
import { stripeService } from '../services/stripe'
import { trackEvent } from '../utils/analytics'
import { getTeamCoaches, getTeamPlayers } from '../utils/teamQueries'
import PlayerCardFront from '../components/PlayerCardFront'
import CoachCardFront from '../components/CoachCardFront'
import UsaHockeyLogo from '../components/UsaHockeyLogo'
import { useHaveMyBackSupporters } from '../hooks/useHaveMyBack'
import { useSupporters, supporterAsk } from '../hooks/useSupporters'
import { useDonationGoals } from '../hooks/useDonationGoals'
import { useEventVisibility } from '../hooks/useEventVisibility'
import {
  DECAL_EVENT_KEY,
  DECAL_PATH,
  DECAL_PRICE,
  DECAL_SIZE,
  decalLinkFor,
  decalsAreClosed,
} from '../data/carDecals'
import {
  NATIONALS_DATES,
  NATIONALS_INFO_URL,
  NATIONALS_PLACE,
  NATIONALS_TITLES,
  SEASON_LINE,
  nationalsIsOver,
} from '../data/nationals'
import type { CoachWithTeams, PlayerWithTeams } from '../types/database'
import {
  HMB_ALL_TIER,
  HMB_CLOSES_AT,
  HMB_EVENT_TAG,
  HMB_EXTRA_GIFT_PRESETS,
  HMB_PATH,
  HMB_HEADLINE,
  HMB_SHIRT_NAME_MAX,
  HMB_TIERS,
  hmbIsClosed,
  hmbTier,
  type SupporterTier,
} from '../data/haveMyBack'

// Have My Back for Nationals: pick who to back, pick a level, say what to
// print, pay.
// Facts come from the flyer (public/images/have-my-back-nationals-flyer.webp).
const FLYER = '/images/have-my-back-nationals-flyer.webp'
const FLYER_ALT =
  'Wings of Steel flyer: Have My Back for Nationals, San Jose, California, 2027. Choose the player you want to support and your name is printed on the back of that player\'s shirt alongside Thanks for Having My Back. $25 individual, $50 family, $100 business, $500 all players sponsor.'

/** "Wherever it is needed most": no player chosen, a coach assigns the name. */
const ANY_PLAYER = 'any'

// The site theme is dark-first, so every control on the white card sets its
// own colours (see the vault note on unstyled admin text).
const inputClass =
  'w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-base text-gray-900 placeholder-gray-500 focus:border-steel-blue focus:outline-none focus:ring-2 focus:ring-steel-blue'
const labelClass = 'mb-1 block text-sm font-semibold text-gray-800'
const legendClass = 'mb-3 text-lg font-bold text-gray-900'

const firstNameOf = (p: PlayerWithTeams) => p.first_name || p.name || 'this player'
const coachNameOf = (c: CoachWithTeams) => `${c.first_name || ''} ${c.last_name || ''}`.trim() || c.name
const fullNameOf = (p: PlayerWithTeams) => `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.name

// Estimate of the card fee (2.9% + $0.30), for the "cover the fee" top-up. The
// server works the charge out again itself. Keep in step with DonationForm.tsx.
const totalCoveringFee = (dollars: number) => Math.round((dollars * 100 + 30) / (1 - 0.029)) / 100
const money = (n: number) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`)

function PaymentForm({
  amount,
  email,
  onSuccess,
  onBack,
}: {
  amount: number
  email: string
  onSuccess: () => void
  onBack: () => void
}) {
  const stripe = useStripe()
  const elements = useElements()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!stripe || !elements) return
    setLoading(true)
    setError('')
    try {
      const { error: stripeError, paymentIntent } = await stripe.confirmPayment({
        elements,
        confirmParams: { receipt_email: email, return_url: `${window.location.origin}${HMB_PATH}` },
        redirect: 'if_required',
      })
      if (stripeError) {
        setError(stripeError.message || 'The payment did not go through.')
        trackEvent('payment_failed', {
          currency: 'USD',
          value: amount,
          event_tag: HMB_EVENT_TAG,
          reason: stripeError.code || stripeError.type || 'unknown',
        })
        setLoading(false)
        return
      }
      if (paymentIntent && paymentIntent.status === 'succeeded') {
        // Settle the row now rather than waiting on the webhook, so the name
        // shows on the player's card straight away.
        try {
          await fetch('/.netlify/functions/confirm-payment-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ paymentIntentId: paymentIntent.id }),
          })
        } catch (confirmErr) {
          console.error('Status confirmation fallback error (non-critical):', confirmErr)
        }
        onSuccess()
        return
      }
      setError('The payment is still processing. Check your email for a receipt before trying again.')
      setLoading(false)
    } catch {
      setError('The payment did not go through. Please try again.')
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4">
      <PaymentElement />
      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm font-medium text-red-800">
          <AlertTriangle size={18} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
      <div className="flex flex-col-reverse gap-3 sm:flex-row">
        <button
          type="button"
          onClick={onBack}
          disabled={loading}
          className="rounded-full border border-gray-300 bg-white px-6 py-3 font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-60"
        >
          Back
        </button>
        <button
          type="submit"
          disabled={loading || !stripe || !elements}
          className="flex flex-1 items-center justify-center gap-2 rounded-full bg-yellow-400 px-8 py-3 font-sport text-xl tracking-wider text-dark-steel transition-colors hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? (
            <>
              <Loader className="h-5 w-5 animate-spin" aria-hidden="true" />
              Processing
            </>
          ) : (
            <>
              <CreditCard className="h-5 w-5" aria-hidden="true" />
              Pay {money(amount)}
            </>
          )}
        </button>
      </div>
      <p className="flex items-center justify-center gap-1 text-xs text-gray-600">
        <Lock className="h-3 w-3" aria-hidden="true" />
        Secure payment by Stripe
      </p>
    </form>
  )
}

/** One selectable trading card in the "who to back" grid. */
function PickCard({
  active,
  label,
  caption,
  onToggle,
  trending,
  children,
}: {
  active: boolean
  label: string
  caption: string
  onToggle: () => void
  trending?: boolean
  children: React.ReactNode
}) {
  return (
    <label className="group relative block cursor-pointer">
      <input type="checkbox" checked={active} onChange={onToggle} aria-label={label} className="peer sr-only" />
      <div
        className={`player-card relative aspect-[5/7] w-full overflow-hidden rounded-card shadow-card transition-transform duration-150 peer-focus-visible:ring-4 peer-focus-visible:ring-steel-blue ${
          active ? 'ring-4 ring-yellow-400' : 'group-hover:-translate-y-1'
        }`}
      >
        {children}
      </div>
      {trending && (
        <span className="absolute -left-1.5 -top-1.5 z-10 rounded-full bg-orange-500 px-2.5 py-1 text-xs font-extrabold text-white shadow-lg ring-2 ring-white">
          🔥 Trending
        </span>
      )}
      {active && (
        <span className="absolute -right-1.5 -top-1.5 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-green-600 text-white shadow">
          <Check size={18} strokeWidth={3} aria-hidden="true" />
        </span>
      )}
      <span
        className={`mt-1.5 block rounded-full px-2 py-1 text-center text-xs font-bold ${
          active ? 'bg-yellow-400 text-dark-steel' : 'bg-gray-100 text-gray-700'
        }`}
      >
        {active ? `Backing ${caption}` : `Back ${caption}`}
      </span>
    </label>
  )
}

function DecalPromo({ href, firstName }: { href: string; firstName: string | null }) {
  return (
    <a
      href={href}
      className="flex items-center gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4 text-left transition-colors hover:border-steel-blue hover:bg-white"
    >
      <img
        src="/images/car-decal.webp"
        alt="Wings of Steel car decal: a sled hockey player, a jersey number and the words Sled Hockey"
        width={96}
        height={96}
        loading="lazy"
        className="h-20 w-20 flex-shrink-0 rounded-lg object-contain"
      />
      <span className="flex-1">
        <span className="block text-base font-bold text-gray-900">
          {firstName ? `Put ${firstName}'s number on your car` : "Put a player's number on your car"}
        </span>
        <span className="mt-0.5 block text-sm text-gray-700">
          Car decals are ${DECAL_PRICE} each, about {DECAL_SIZE}, with the jersey number you choose. Every decal
          helps with travel and tournament fees.
        </span>
        <span className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-steel-blue">
          <Car size={16} aria-hidden="true" />
          Order a decal
        </span>
      </span>
    </a>
  )
}

const HaveMyBack = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const [players, setPlayers] = useState<PlayerWithTeams[]>([])
  const [playersLoading, setPlayersLoading] = useState(true)
  const [coaches, setCoaches] = useState<CoachWithTeams[]>([])
  const { forPlayer, supporters: allSupporters } = useHaveMyBackSupporters()
  // The same heart counts the roster cards on the home page show.
  const hearts = useSupporters()

  // Who the name goes on: 'p:<player id>', 'c:<coach id>' and/or ANY_PLAYER.
  const [picks, setPicks] = useState<string[]>([])
  const [tierId, setTierId] = useState<SupporterTier>('individual')
  const [supporterName, setSupporterName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [shirtName, setShirtName] = useState('')
  const [shirtTouched, setShirtTouched] = useState(false)
  const [showOnSite, setShowOnSite] = useState(true)
  const [extraGift, setExtraGift] = useState(0)
  const [customGift, setCustomGift] = useState('')
  const [website, setWebsite] = useState('') // spam trap

  const [step, setStep] = useState<'info' | 'payment' | 'success'>('info')
  const [formError, setFormError] = useState('')
  const [creating, setCreating] = useState(false)
  // Pre-ticked, as on the donation form; the buyer can untick it.
  const [coverFee, setCoverFee] = useState(true)
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [stripePromise, setStripePromise] = useState<Stripe | null>(null)
  const [shareNote, setShareNote] = useState('')

  const closed = hmbIsClosed()

  // Nationals: this season's shirts raise money for the trip. The dollar goal
  // comes from the campaign goal set in the admin, as on the home page banner.
  const nationalsOn = !nationalsIsOver()
  const { activeGoal } = useDonationGoals()
  const campaign = activeGoal?.goal_type === 'campaign' ? activeGoal : null

  // The decal sale is promoted here while it is switched on and still open.
  const { isEventVisible, loading: visibilityLoading } = useEventVisibility()
  const decalsOpen = !visibilityLoading && isEventVisible(DECAL_EVENT_KEY) && !decalsAreClosed()
  const tier = hmbTier(tierId)!
  // The $500 level is a flat price for every player and coach, so the cards
  // all show as chosen and the count comes from the roster.
  const everyone = useMemo(
    () => [...players.map((p) => `p:${p.id}`), ...coaches.map((c) => `c:${c.id}`)],
    [players, coaches]
  )
  const wholeTeam = !!tier.wholeTeam
  const chosen = wholeTeam ? everyone : picks
  const shirts = chosen.length
  const total = (wholeTeam ? tier.amount : tier.amount * Math.max(shirts, 1)) + extraGift
  const charge = coverFee ? totalCoveringFee(total) : total
  const feeAmount = totalCoveringFee(total) - total
  const allTier = hmbTier(HMB_ALL_TIER)!
  // Paying per shirt would cost as much as the flat price: say so.
  const cheaperAsWholeTeam = !wholeTeam && tier.amount * shirts >= allTier.amount
  const anyPicked = !wholeTeam && picks.includes(ANY_PLAYER)
  const pickedPlayers = useMemo(() => players.filter((p) => chosen.includes(`p:${p.id}`)), [players, chosen])
  const pickedCoaches = useMemo(() => coaches.filter((c) => chosen.includes(`c:${c.id}`)), [coaches, chosen])
  // Set only when exactly one player is chosen: the page then talks about
  // that player by name (preview, share link, decal).
  const player = shirts === 1 && pickedPlayers.length === 1 ? pickedPlayers[0] : null
  const backers = player ? forPlayer(player.id) : []
  const whose = player ? `${firstNameOf(player)}'s` : 'the'
  const pickedNames = [
    ...pickedPlayers.map(fullNameOf),
    ...pickedCoaches.map((c) => `Coach ${coachNameOf(c)}`),
    ...(anyPicked ? ['where needed most'] : []),
  ]

  useEffect(() => {
    document.title = 'Have My Back for Nationals | Wings of Steel Sled Hockey'
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute(
        'content',
        "Have My Back for Nationals: back a Wings of Steel sled hockey player and help send the team to San Jose. Your name is printed on the back of that player's shirt. $25 individual, $50 family, $100 business, $500 for every player and coach."
      )
    stripeService.getStripe().then(setStripePromise)
    getTeamPlayers('youth')
      .then((roster) => setPlayers(roster.filter((p) => p.active !== false)))
      .finally(() => setPlayersLoading(false))
    getTeamCoaches('youth').then((staff) => setCoaches(staff.filter((c) => !!c.id)))
    // The home page banner links straight to the form; the router does not
    // scroll to a hash by itself.
    if (window.location.hash === '#back-a-player') {
      document.getElementById('back-a-player')?.scrollIntoView()
    }
  }, [])

  // A link from a roster card arrives as ?player=<id>: choose that player and
  // drop the visitor at the form.
  const linkedPlayer = searchParams.get('player')
  useEffect(() => {
    if (!linkedPlayer || playersLoading) return
    if (players.some((p) => p.id === linkedPlayer)) {
      setPicks((current) => (current.includes(`p:${linkedPlayer}`) ? current : [...current, `p:${linkedPlayer}`]))
      document.getElementById('back-a-player')?.scrollIntoView()
    }
  }, [linkedPlayer, playersLoading, players])

  // Same for a coach: ?coach=<id>.
  const linkedCoach = searchParams.get('coach')
  useEffect(() => {
    if (!linkedCoach || !coaches.some((c) => c.id === linkedCoach)) return
    setPicks((current) => (current.includes(`c:${linkedCoach}`) ? current : [...current, `c:${linkedCoach}`]))
    document.getElementById('back-a-player')?.scrollIntoView()
  }, [linkedCoach, coaches])

  // Individual supporters nearly always want their own name on the shirt.
  useEffect(() => {
    if (!shirtTouched && tierId === 'individual') setShirtName(supporterName.slice(0, HMB_SHIRT_NAME_MAX))
  }, [supporterName, tierId, shirtTouched])

  const togglePick = (key: string) => {
    if (wholeTeam) {
      // Taking one person off the whole-team level goes back to paying per
      // shirt, with everyone else still chosen.
      setTierId('individual')
      setPicks(everyone.filter((k) => k !== key))
    } else {
      setPicks((current) => (current.includes(key) ? current.filter((k) => k !== key) : [...current, key]))
    }
    setFormError('')
  }

  // Trending this week and badge progress, from the paid names.
  const game = useMemo(
    () => computeGame(allSupporters.flatMap((b) => (b.player_id || b.coach_id ? [{ personId: (b.player_id || b.coach_id) as string, created_at: b.created_at }] : []))),
    [allSupporters]
  )
  const boardPeople: BoardPerson[] = useMemo(
    () => [
      // Two players can share a first name: add the last initial so chips tell them apart.
      ...players.map((p) => {
        const dup = players.filter((o) => firstNameOf(o) === firstNameOf(p)).length > 1
        return { key: `p:${p.id}`, id: p.id, first: dup && p.last_name ? `${firstNameOf(p)} ${p.last_name.charAt(0)}.` : firstNameOf(p), full: fullNameOf(p) }
      }),
      ...coaches.map((c) => ({ key: `c:${c.id}`, id: c.id, first: `Coach ${c.first_name || c.name}`, full: `Coach ${coachNameOf(c)}` })),
    ],
    [players, coaches]
  )
  const pickOne = (key: string) => {
    if (wholeTeam) return
    setPicks((current) => (current.includes(key) ? current : [...current, key]))
    setFormError('')
  }

  const pickEveryone = () => {
    setTierId(HMB_ALL_TIER)
    setPicks([])
    setFormError('')
  }

  const clearPicks = () => {
    if (wholeTeam) setTierId('individual')
    setPicks([])
  }

  const continueToPayment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (shirts === 0) return setFormError('Choose at least one player or coach to back.')
    if (!supporterName.trim()) return setFormError('Enter your name.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setFormError('Enter a valid email address.')
    if (!shirtName.trim()) return setFormError('Enter the name to print on the shirt.')

    setFormError('')
    setCreating(true)
    try {
      const response = await fetch('/.netlify/functions/have-my-back-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          backing: (wholeTeam ? [] : picks).map((key) =>
            key === ANY_PLAYER ? { kind: 'any' } : { kind: key.startsWith('c:') ? 'coach' : 'player', id: key.slice(2) }
          ),
          tier: tierId,
          shirtName: shirtName.trim(),
          supporterName: supporterName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          showOnSite,
          extraGift,
          coverFee,
          website,
        }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.clientSecret) {
        throw new Error(data?.error || 'We could not start your payment. Please try again.')
      }
      trackEvent('begin_checkout', {
        currency: 'USD',
        value: total,
        event_tag: HMB_EVENT_TAG,
        supporter_tier: tierId,
        addon_donation: extraGift,
      })
      setClientSecret(data.clientSecret)
      setStep('payment')
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'We could not start your payment. Please try again.')
    } finally {
      setCreating(false)
    }
  }

  const paid = () => {
    trackEvent('purchase', {
      currency: 'USD',
      value: total,
      event_tag: HMB_EVENT_TAG,
      supporter_tier: tierId,
      addon_donation: extraGift,
    })
    setStep('success')
  }

  const share = async () => {
    const url = `${window.location.origin}${HMB_PATH}${player ? `?player=${player.id}` : ''}`
    const text = player
      ? `I've got ${firstNameOf(player)}'s back. Put your name on ${firstNameOf(player)}'s Wings of Steel shirt too:`
      : "I've got the Wings of Steel's back. Put your name on a player's shirt too:"
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Wings of Steel: Have My Back', text, url })
      } else {
        await navigator.clipboard.writeText(`${text} ${url}`)
        setShareNote('Link copied. Paste it into a text, email or post.')
      }
    } catch {
      // Sharing was dismissed: nothing to report.
    }
  }

  const backAnother = () => {
    setStep('info')
    setClientSecret(null)
    setPicks([])
    setShirtName('')
    setShirtTouched(false)
    setExtraGift(0)
    setCustomGift('')
    setShareNote('')
    setSearchParams({}, { replace: true })
    document.getElementById('back-a-player')?.scrollIntoView()
  }

  const locked = step === 'payment'

  return (
    <div className="min-h-screen bg-gradient-to-b from-dark-steel to-steel-gray">
      <section className="px-4 pb-12 pt-10">
        <div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-2">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <img
              src={FLYER}
              alt={FLYER_ALT}
              width={1000}
              height={1441}
              className="mx-auto h-auto w-full max-w-md rounded-2xl shadow-2xl"
            />
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="text-white"
          >
            <p className="mb-2 font-sport text-lg uppercase tracking-widest text-yellow-400">
              {nationalsOn ? 'San Jose, California · 2027' : 'Back a player. Support a dream.'}
            </p>
            <h1 className="mb-4 font-sport text-6xl leading-none tracking-wide md:text-7xl">
              Have My <span className="text-yellow-400">Back</span>
              {nationalsOn && <span className="mt-1 block text-4xl text-white md:text-5xl">for Nationals</span>}
            </h1>
            <p className="mb-2 text-2xl font-bold text-white">{HMB_HEADLINE}</p>
            {nationalsOn && <DonationProgressBar mode="compact" showDetails={true} className="mb-4 max-w-md" />}
            <p className="mb-6 text-lg text-gray-200">
              ${HMB_TIERS[0].amount} puts your name on the back of their Have My Back Nationals T-shirt, alongside
              their other supporters. Choose as many players and coaches as you like.
            </p>

            <ul className="mb-6 grid grid-cols-2 gap-3">
              {HMB_TIERS.map((t) => (
                <li key={t.id} className="rounded-xl border border-yellow-400/40 bg-dark-steel/60 p-4">
                  <p className="font-sport text-4xl leading-none text-yellow-400">${t.amount}</p>
                  <p className="mt-1 font-sport text-sm uppercase tracking-wider text-white">{t.label}</p>
                  <p className="mt-1 text-sm text-gray-300">{t.blurb}</p>
                </li>
              ))}
            </ul>

            {nationalsOn && (
              <div className="mb-6 rounded-xl border border-yellow-400/40 bg-dark-steel/60 p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="flex items-center gap-2 font-sport text-sm uppercase tracking-widest text-yellow-400">
                    <Trophy size={18} aria-hidden="true" />
                    National Champions {NATIONALS_TITLES}
                  </p>
                  <a
                    href={NATIONALS_INFO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="USA Hockey Sled Nationals tournament information"
                    className="flex-shrink-0 transition-opacity hover:opacity-80"
                  >
                    <UsaHockeyLogo className="h-12 w-24" />
                  </a>
                </div>
                <p className="mt-2 font-sport text-3xl leading-none text-white">
                  We won 1st place the last 3 years.{' '}
                  <span className="text-yellow-400">We need your help to get to 4.</span>
                </p>
                <p className="mt-2 text-sm font-semibold text-ice-blue">{SEASON_LINE}.</p>
                <p className="mt-1 text-sm text-gray-200">
                  The team plays for a fourth title at the USA Hockey Sled
                  Nationals, {NATIONALS_DATES}, {NATIONALS_PLACE}, and getting every player, sled and family across
                  the country is the biggest cost of the season
                  {campaign && (
                    <>
                      , and the goal is{' '}
                      <strong className="text-white">
                        {new Intl.NumberFormat('en-US', {
                          style: 'currency',
                          currency: 'USD',
                          maximumFractionDigits: 0,
                        }).format(campaign.target_amount)}
                      </strong>
                    </>
                  )}
                  .{' '}
                  <a
                    href={NATIONALS_INFO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2 hover:text-yellow-400"
                  >
                    Tournament info
                  </a>
                </p>
              </div>
            )}

            <p className="mb-6 text-gray-200">
              {nationalsOn
                ? 'Have My Back for Nationals helps pay for the trip, on top of ice time and sleds, so that'
                : 'Every dollar pays for ice time, sleds and travel, so that'}{' '}
              <strong className="text-yellow-400">no child pays to play</strong>.
              {HMB_CLOSES_AT && (
                <>
                  {' '}
                  Names are taken until{' '}
                  {HMB_CLOSES_AT.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}, when
                  the shirts go to print.
                </>
              )}
            </p>

            {!closed && (
              <a
                href="#back-a-player"
                className="inline-flex items-center gap-2 rounded-full bg-yellow-400 px-8 py-4 font-sport text-xl tracking-wider text-dark-steel transition-colors hover:bg-yellow-300"
              >
                <Heart size={20} aria-hidden="true" />
                Have my back
              </a>
            )}
          </motion.div>
        </div>
      </section>

      <section id="back-a-player" className="scroll-mt-24 px-4 pb-20">
        <div
          className="mx-auto max-w-3xl rounded-2xl bg-white p-6 text-gray-900 shadow-2xl md:p-8"
          style={{ colorScheme: 'light' }}
        >
          {closed && step !== 'success' ? (
            <div className="text-center">
              <Lock className="mx-auto mb-3 text-gray-500" size={40} aria-hidden="true" />
              <h2 className="mb-2 text-2xl font-bold text-gray-900">The shirts have gone to print</h2>
              <p className="text-gray-700">
                Have My Back is closed for this season. You can still{' '}
                <a href="/donate" className="font-semibold text-steel-blue underline underline-offset-2">
                  make a donation
                </a>{' '}
                to the team.
              </p>
            </div>
          ) : step === 'success' ? (
            <div role="status" className="text-center">
              <CheckCircle className="mx-auto mb-3 text-green-600" size={48} aria-hidden="true" />
              <h2 className="mb-2 text-3xl font-bold text-gray-900">
                {player ? `You've got ${firstNameOf(player)}'s back` : "You've got our back"}
              </h2>
              <p className="text-gray-700">
                <strong>{shirtName.trim()}</strong>{' '}
                {player
                  ? `goes on the back of ${firstNameOf(player)}'s shirt.`
                  : wholeTeam
                    ? `goes on the back of every player's and coach's shirt, all ${shirts} of them.`
                    : shirts > 1
                    ? `goes on the back of ${shirts} shirts: ${pickedNames.join(', ')}.`
                    : pickedCoaches.length === 1
                      ? `goes on the back of Coach ${coachNameOf(pickedCoaches[0])}'s shirt.`
                      : 'goes on the shirt of a player who needs supporters most.'}{' '}
                We sent a receipt to {email.trim()}.
              </p>
              <p className="mt-4 text-gray-700">
                The best thing you can do next is ask one more person. Most supporters come from a friend's link.
              </p>
              <div className="mt-5 flex flex-col justify-center gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={share}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-yellow-400 px-6 py-3 font-semibold text-dark-steel hover:bg-yellow-300"
                >
                  <Share2 size={18} aria-hidden="true" />
                  {player ? `Share ${firstNameOf(player)}'s link` : 'Share the link'}
                </button>
                <button
                  type="button"
                  onClick={backAnother}
                  className="rounded-full border border-gray-300 bg-white px-6 py-3 font-semibold text-gray-800 hover:bg-gray-50"
                >
                  Back someone else
                </button>
              </div>
              {shareNote && <p className="mt-3 text-sm font-medium text-green-700">{shareNote}</p>}
              {decalsOpen && (
                <div className="mt-8 border-t border-gray-200 pt-6">
                  <DecalPromo
                    href={player ? decalLinkFor(fullNameOf(player), player.jersey_number) : `${DECAL_PATH}#order`}
                    firstName={player ? firstNameOf(player) : null}
                  />
                </div>
              )}
            </div>
          ) : (
            <>
              <form onSubmit={continueToPayment} className="grid gap-8" noValidate>
                <h2 className="text-3xl font-bold text-gray-900">
                  {nationalsOn ? 'Have My Back for Nationals' : 'Back a player or coach'}
                </h2>

                <fieldset disabled={locked}>
                  <legend className={legendClass}>1. Choose who to back</legend>
                  <p className="-mt-2 mb-4 text-sm text-gray-700">
                    Tap one card or as many as you like. Your name goes on each shirt you choose. For $
                    {allTier.amount} your name goes on every player's and coach's shirt.
                  </p>
                  <p className="mb-4 rounded-lg border-2 border-yellow-500 bg-yellow-50 p-3 text-base font-bold text-gray-900">
                    Tap your card or cards, then scroll down to continue ↓
                  </p>
                  {!playersLoading && boardPeople.length > 0 && <TrendingBoard people={boardPeople} game={game} onPick={pickOne} />}
                  {playersLoading ? (
                    <p className="text-gray-600">Loading the roster</p>
                  ) : (
                    <>
                      <h3 className="mb-2 font-sport text-xl tracking-wide text-dark-steel">Players</h3>
                      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
                        {players.map((p) => (
                          <PickCard
                            key={p.id}
                            active={chosen.includes(`p:${p.id}`)}
                            label={`Back ${fullNameOf(p)}`}
                            caption={firstNameOf(p)}
                            onToggle={() => togglePick(`p:${p.id}`)}
                            trending={game.byPerson[p.id]?.trending}
                          >
                            <PlayerCardFront player={p} supporters={hearts.players[p.id]?.count} />
                          </PickCard>
                        ))}
                      </div>
                      {coaches.length > 0 && (
                        <>
                          <h3 className="mb-2 mt-6 font-sport text-xl tracking-wide text-dark-steel">Coaches</h3>
                          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
                            {coaches.map((c) => (
                              <PickCard
                                key={c.id}
                                active={chosen.includes(`c:${c.id}`)}
                                label={`Back Coach ${coachNameOf(c)}`}
                                caption={`Coach ${c.first_name || c.name}`}
                                onToggle={() => togglePick(`c:${c.id}`)}
                                trending={game.byPerson[c.id]?.trending}
                              >
                                <CoachCardFront coach={c} supporters={hearts.coaches[c.id]?.count} />
                              </PickCard>
                            ))}
                          </div>
                        </>
                      )}
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={pickEveryone}
                          aria-pressed={wholeTeam}
                          className={`rounded-full border-2 border-dark-steel px-4 py-2 text-sm font-bold ${
                            wholeTeam ? 'bg-dark-steel text-white' : 'bg-white text-dark-steel hover:bg-gray-50'
                          }`}
                        >
                          Sponsor every player and coach: ${allTier.amount}
                        </button>
                        {shirts > 0 && (
                          <button
                            type="button"
                            onClick={clearPicks}
                            className="rounded-full border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </>
                  )}
                  {!wholeTeam && (
                  <label
                    className={`mt-3 flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3 transition-colors focus-within:ring-2 focus-within:ring-steel-blue ${
                      anyPicked ? 'border-yellow-500 bg-yellow-50' : 'border-gray-200 bg-white hover:border-gray-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={anyPicked}
                      onChange={() => togglePick(ANY_PLAYER)}
                      className="mt-1 h-4 w-4 accent-yellow-500"
                    />
                    <span>
                      <span className="block font-bold text-gray-900">Wherever it is needed most</span>
                      <span className="block text-sm text-gray-700">
                        We put your name on the shirt of a player who has fewer supporters.
                      </span>
                    </span>
                  </label>
                  )}
                  {shirts > 0 && (
                    <div className="sticky bottom-3 z-10 mt-4 flex justify-center">
                      <button
                        type="button"
                        onClick={() => document.getElementById('hmb-level')?.scrollIntoView({ behavior: 'smooth' })}
                        className="rounded-full bg-yellow-400 px-6 py-3 text-base font-extrabold text-dark-steel shadow-xl ring-2 ring-white hover:bg-yellow-300"
                      >
                        {shirts} picked. Continue ↓
                      </button>
                    </div>
                  )}
                </fieldset>

                <fieldset id="hmb-level" className="scroll-mt-24" disabled={locked}>
                  <legend className={legendClass}>2. Choose your level</legend>
                  <div className="grid grid-cols-2 gap-3">
                    {HMB_TIERS.map((t) => {
                      const active = tierId === t.id
                      return (
                        <label
                          key={t.id}
                          className={`cursor-pointer rounded-xl border-2 p-4 transition-colors focus-within:ring-2 focus-within:ring-steel-blue ${
                            active ? 'border-yellow-500 bg-yellow-50' : 'border-gray-200 bg-white hover:border-gray-400'
                          }`}
                        >
                          <input
                            type="radio"
                            name="hmb-tier"
                            value={t.id}
                            checked={active}
                            onChange={() => setTierId(t.id)}
                            className="sr-only"
                          />
                          <span className="block font-sport text-4xl leading-none text-dark-steel">${t.amount}</span>
                          <span className="mt-1 block text-sm font-bold uppercase tracking-wide text-gray-900">
                            {t.label}
                          </span>
                          <span className="mt-1 block text-sm text-gray-700">{t.blurb}</span>
                        </label>
                      )
                    })}
                  </div>
                  {cheaperAsWholeTeam && (
                    <p className="mt-3 rounded-lg bg-yellow-50 p-3 text-sm text-gray-900">
                      For ${allTier.amount} your name goes on every player's and coach's shirt.{' '}
                      <button type="button" onClick={pickEveryone} className="font-bold text-steel-blue underline underline-offset-2">
                        Switch to {allTier.label}
                      </button>
                    </p>
                  )}
                </fieldset>

                <fieldset disabled={locked} className="grid gap-4">
                  <legend className={legendClass}>3. Your details</legend>
                  <div>
                    <label htmlFor="hmb-name" className={labelClass}>Your name</label>
                    <input id="hmb-name" type="text" autoComplete="name" required maxLength={120} value={supporterName} onChange={(e) => setSupporterName(e.target.value)} className={inputClass} />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="hmb-email" className={labelClass}>Email</label>
                      <input id="hmb-email" type="email" autoComplete="email" required maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
                    </div>
                    <div>
                      <label htmlFor="hmb-phone" className={labelClass}>
                        Phone <span className="font-normal text-gray-600">(optional)</span>
                      </label>
                      <input id="hmb-phone" type="tel" autoComplete="tel" maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
                    </div>
                  </div>
                  {/* Spam trap: hidden from people, filled in by bots. */}
                  <div className="hidden" aria-hidden="true">
                    <label htmlFor="hmb-website">Website</label>
                    <input id="hmb-website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                  </div>
                </fieldset>

                <fieldset disabled={locked} className="grid gap-4">
                  <legend className={legendClass}>4. What goes on the shirt</legend>
                  <div>
                    <label htmlFor="hmb-shirt" className={labelClass}>{tier.nameLabel}</label>
                    <input
                      id="hmb-shirt"
                      type="text"
                      required
                      maxLength={HMB_SHIRT_NAME_MAX}
                      placeholder={tier.namePlaceholder}
                      value={shirtName}
                      onChange={(e) => {
                        setShirtTouched(true)
                        setShirtName(e.target.value)
                      }}
                      aria-describedby="hmb-shirt-help"
                      className={inputClass}
                    />
                    <p id="hmb-shirt-help" className="mt-1 text-sm text-gray-700">
                      Printed exactly as typed, so check the spelling. {shirtName.length} of {HMB_SHIRT_NAME_MAX}{' '}
                      characters.
                    </p>
                  </div>

                  {/* The back of the shirt, with this player's supporters so far. */}
                  <div className="rounded-xl bg-[#14267F] p-5 text-center text-white" aria-label={`Preview of the back of ${whose} shirt`}>
                    <p className="font-sport text-2xl leading-tight tracking-wide">Thanks for having my back</p>
                    <ul className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm">
                      {backers.map((b) => (
                        <li key={b.id} className="text-white/85">{b.shirt_name}</li>
                      ))}
                      <li className="rounded bg-yellow-400 px-2 font-bold text-dark-steel">
                        {shirtName.trim() || 'Your name here'}
                      </li>
                    </ul>
                    <p className="mt-3 text-xs text-white/70">
                      {player
                        ? backers.length === 0
                          ? `Be the first to have ${firstNameOf(player)}'s back.`
                          : `${fullNameOf(player)}'s supporters so far, plus you.`
                        : 'A preview. The printed layout may differ.'}
                    </p>
                  </div>
                  {player && !!hearts.players[player.id]?.count && (
                    <p className="text-sm text-gray-800">
                      <span aria-hidden="true" className="text-red-700">♥ </span>
                      {supporterAsk(firstNameOf(player), hearts.players[player.id]).lead}{' '}
                      {supporterAsk(firstNameOf(player), hearts.players[player.id]).thanks}
                    </p>
                  )}

                  <label className="flex items-start gap-3 text-sm text-gray-800">
                    <input
                      type="checkbox"
                      checked={showOnSite}
                      onChange={(e) => setShowOnSite(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-yellow-500"
                    />
                    <span>Also list this name on wingsofsteel.org next to who you back</span>
                  </label>
                </fieldset>

                <fieldset disabled={locked}>
                  <legend className={legendClass}>
                    5. Add an extra gift <span className="text-base font-normal text-gray-600">(optional)</span>
                  </legend>
                  <div className="flex flex-wrap items-center gap-2">
                    {[0, ...HMB_EXTRA_GIFT_PRESETS].map((amt) => {
                      const active = extraGift === amt && customGift === ''
                      return (
                        <button
                          key={amt}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setExtraGift(amt)
                            setCustomGift('')
                          }}
                          className={`rounded-lg border-2 px-4 py-2 text-sm font-semibold transition-colors ${
                            active ? 'border-yellow-500 bg-yellow-50 text-gray-900' : 'border-gray-200 bg-white text-gray-800 hover:border-gray-400'
                          }`}
                        >
                          {amt === 0 ? 'No thanks' : `+$${amt}`}
                        </button>
                      )
                    })}
                    <label htmlFor="hmb-gift" className="sr-only">Other extra gift amount in dollars</label>
                    <input
                      id="hmb-gift"
                      type="number"
                      min="0"
                      max="5000"
                      step="1"
                      inputMode="numeric"
                      placeholder="Other $"
                      value={customGift}
                      onChange={(e) => {
                        setCustomGift(e.target.value)
                        setExtraGift(Math.min(5000, Math.max(0, Math.floor(Number(e.target.value) || 0))))
                      }}
                      className="w-28 rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 placeholder-gray-500 focus:border-steel-blue focus:outline-none focus:ring-2 focus:ring-steel-blue"
                    />
                  </div>
                </fieldset>

                <div className="flex items-center justify-between rounded-xl bg-gray-100 px-4 py-3">
                  <p className="text-sm text-gray-800">
                    <strong>
                      {wholeTeam ? tier.label : shirts > 1 ? `${shirts} shirts x $${tier.amount}` : tier.label}
                    </strong>
                    {wholeTeam && `, your name on all ${shirts} shirts`}
                    {!wholeTeam && shirts > 0 && shirts <= 3 && `, backing ${pickedNames.join(', ')}`}
                    {!wholeTeam && shirts > 3 && `, ${tier.label}`}
                    {extraGift > 0 && ` + $${extraGift} gift`}
                  </p>
                  <p className="font-sport text-3xl leading-none text-dark-steel">${total}</p>
                </div>

                <label htmlFor="hmb-cover-fee" className="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-300 bg-white px-4 py-3">
                  <input
                    id="hmb-cover-fee"
                    type="checkbox"
                    checked={coverFee}
                    disabled={locked}
                    onChange={(e) => setCoverFee(e.target.checked)}
                    className="mt-0.5 h-5 w-5 cursor-pointer rounded text-steel-blue focus:ring-2 focus:ring-steel-blue"
                  />
                  <span className="text-sm text-gray-800">
                    Add {money(feeAmount)} to cover the card fee, so Wings of Steel receives the full {money(total)}
                  </span>
                </label>

                {formError && (
                  <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm font-medium text-red-800">
                    <AlertTriangle size={18} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
                    {formError}
                  </p>
                )}

                {step === 'info' && (
                  <button
                    type="submit"
                    disabled={creating}
                    className="flex items-center justify-center gap-2 rounded-full bg-yellow-400 px-8 py-4 font-sport text-xl tracking-wider text-dark-steel transition-colors hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {creating ? (
                      <>
                        <Loader className="h-5 w-5 animate-spin" aria-hidden="true" />
                        Preparing payment
                      </>
                    ) : (
                      <>Continue to payment: {money(charge)}</>
                    )}
                  </button>
                )}
              </form>

              {step === 'payment' && clientSecret && stripePromise && (
                <div className="mt-6">
                  <h3 className="mb-3 text-lg font-bold text-gray-900">6. Payment</h3>
                  <Elements stripe={stripePromise} options={{ clientSecret }}>
                    <PaymentForm
                      amount={charge}
                      email={email.trim()}
                      onSuccess={paid}
                      onBack={() => {
                        setStep('info')
                        setClientSecret(null)
                      }}
                    />
                  </Elements>
                </div>
              )}

              <p className="mt-6 text-center text-xs text-gray-600">
                Wings of Steel is a 501(c)(3) nonprofit. A receipt will be emailed to you for your records.
              </p>
            </>
          )}
        </div>

        {decalsOpen && step !== 'success' && (
          <div
            className="mx-auto mt-6 max-w-3xl rounded-2xl bg-white p-4 text-gray-900 shadow-2xl md:p-5"
            style={{ colorScheme: 'light' }}
          >
            <p className="mb-3 text-sm font-semibold uppercase tracking-wider text-gray-600">
              Another way to back the team
            </p>
            <DecalPromo
              href={player ? decalLinkFor(fullNameOf(player), player.jersey_number) : `${DECAL_PATH}#order`}
              firstName={player ? firstNameOf(player) : null}
            />
          </div>
        )}
      </section>
    </div>
  )
}

export default HaveMyBack
