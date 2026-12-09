import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { AlertTriangle, CheckCircle, CreditCard, Heart, Loader, Lock, Share2 } from 'lucide-react'
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'
import type { Stripe } from '@stripe/stripe-js'
import { stripeService } from '../services/stripe'
import { trackEvent } from '../utils/analytics'
import { getTeamPlayers } from '../utils/teamQueries'
import { getAvatarUrl } from '../utils/avatar'
import { useHaveMyBackSupporters } from '../hooks/useHaveMyBack'
import type { PlayerWithTeams } from '../types/database'
import {
  HMB_CLOSES_AT,
  HMB_EVENT_TAG,
  HMB_EXTRA_GIFT_PRESETS,
  HMB_PATH,
  HMB_SHIRT_NAME_MAX,
  HMB_TIERS,
  hmbIsClosed,
  hmbTier,
  type SupporterTier,
} from '../data/haveMyBack'

// Have My Back: pick a player, pick a level, say what to print, pay.
// Facts come from the flyer (public/images/have-my-back-flyer.webp).
const FLYER = '/images/have-my-back-flyer.webp'
const FLYER_ALT =
  'Wings of Steel Have My Back flyer. Back a player, support a dream. Choose the player you want to support and your name is printed on the back of that player\'s Have My Back T-shirt. $25 individual, $50 family, $100 business.'

/** "Wherever it is needed most": no player chosen, a coach assigns the name. */
const ANY_PLAYER = 'any'

// The site theme is dark-first, so every control on the white card sets its
// own colours (see the vault note on unstyled admin text).
const inputClass =
  'w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-base text-gray-900 placeholder-gray-500 focus:border-steel-blue focus:outline-none focus:ring-2 focus:ring-steel-blue'
const labelClass = 'mb-1 block text-sm font-semibold text-gray-800'
const legendClass = 'mb-3 text-lg font-bold text-gray-900'

const firstNameOf = (p: PlayerWithTeams) => p.first_name || p.name || 'this player'
const fullNameOf = (p: PlayerWithTeams) => `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.name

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
              Pay ${amount}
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

const HaveMyBack = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const [players, setPlayers] = useState<PlayerWithTeams[]>([])
  const [playersLoading, setPlayersLoading] = useState(true)
  const { forPlayer } = useHaveMyBackSupporters()

  const [selected, setSelected] = useState<string>('') // player id, ANY_PLAYER or ''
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
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [stripePromise, setStripePromise] = useState<Stripe | null>(null)
  const [shareNote, setShareNote] = useState('')

  const closed = hmbIsClosed()
  const tier = hmbTier(tierId)!
  const total = tier.amount + extraGift
  const player = useMemo(() => players.find((p) => p.id === selected) ?? null, [players, selected])
  const backers = player ? forPlayer(player.id) : []
  const whose = player ? `${firstNameOf(player)}'s` : 'a player\'s'

  useEffect(() => {
    document.title = 'Have My Back: Back a Player | Wings of Steel Sled Hockey'
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute(
        'content',
        "Back a Wings of Steel sled hockey player. Your name is printed on the back of that player's Have My Back T-shirt. $25 individual, $50 family, $100 business."
      )
    stripeService.getStripe().then(setStripePromise)
    getTeamPlayers('youth')
      .then((roster) => setPlayers(roster.filter((p) => p.active !== false)))
      .finally(() => setPlayersLoading(false))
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
      setSelected(linkedPlayer)
      document.getElementById('back-a-player')?.scrollIntoView()
    }
  }, [linkedPlayer, playersLoading, players])

  // Individual supporters nearly always want their own name on the shirt.
  useEffect(() => {
    if (!shirtTouched && tierId === 'individual') setShirtName(supporterName.slice(0, HMB_SHIRT_NAME_MAX))
  }, [supporterName, tierId, shirtTouched])

  const choosePlayer = (id: string) => {
    setSelected(id)
    setFormError('')
  }

  const continueToPayment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selected) return setFormError('Choose the player you want to back.')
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
          playerId: selected === ANY_PLAYER ? null : selected,
          tier: tierId,
          shirtName: shirtName.trim(),
          supporterName: supporterName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          showOnSite,
          extraGift,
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
    setSelected('')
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
              height={1500}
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
              Back a player. Support a dream.
            </p>
            <h1 className="mb-4 font-sport text-6xl leading-none tracking-wide md:text-7xl">
              Have My <span className="text-yellow-400">Back</span>
            </h1>
            <p className="mb-6 text-lg text-gray-200">
              Choose the player you want to support. Your name is printed on the back of that player's Have My Back
              T-shirt, alongside their other supporters.
            </p>

            <ul className="mb-6 grid gap-3 sm:grid-cols-3">
              {HMB_TIERS.map((t) => (
                <li key={t.id} className="rounded-xl border border-yellow-400/40 bg-dark-steel/60 p-4">
                  <p className="font-sport text-4xl leading-none text-yellow-400">${t.amount}</p>
                  <p className="mt-1 font-sport text-sm uppercase tracking-wider text-white">{t.label}</p>
                  <p className="mt-1 text-sm text-gray-300">{t.blurb}</p>
                </li>
              ))}
            </ul>

            <p className="mb-6 text-gray-200">
              Every dollar pays for ice time, sleds and travel, so that{' '}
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
                Back a player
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
                  : 'goes on the shirt of a player who needs supporters most. A coach will choose.'}{' '}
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
                  Back another player
                </button>
              </div>
              {shareNote && <p className="mt-3 text-sm font-medium text-green-700">{shareNote}</p>}
            </div>
          ) : (
            <>
              <form onSubmit={continueToPayment} className="grid gap-8" noValidate>
                <h2 className="text-3xl font-bold text-gray-900">Back a player</h2>

                <fieldset disabled={locked}>
                  <legend className={legendClass}>1. Choose a player</legend>
                  {playersLoading ? (
                    <p className="text-gray-600">Loading the roster</p>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                      {players.map((p) => {
                        const active = selected === p.id
                        return (
                          <label
                            key={p.id}
                            className={`cursor-pointer rounded-xl border-2 p-2 text-center transition-colors focus-within:ring-2 focus-within:ring-steel-blue ${
                              active ? 'border-yellow-500 bg-yellow-50' : 'border-gray-200 bg-white hover:border-gray-400'
                            }`}
                          >
                            <input
                              type="radio"
                              name="hmb-player"
                              value={p.id}
                              checked={active}
                              onChange={() => choosePlayer(p.id)}
                              className="sr-only"
                            />
                            <img
                              src={getAvatarUrl(p.image_url, p.first_name, p.last_name, '#14267F', 96)}
                              alt=""
                              loading="lazy"
                              width={96}
                              height={96}
                              className="mx-auto mb-1 aspect-square w-full max-w-[5.5rem] rounded-lg object-cover object-top"
                            />
                            <span className="block text-sm font-bold leading-tight text-gray-900">
                              {p.first_name}
                            </span>
                            <span className="block text-xs leading-tight text-gray-700">
                              {p.last_name}
                              {p.jersey_number ? ` #${p.jersey_number}` : ''}
                            </span>
                          </label>
                        )
                      })}
                    </div>
                  )}
                  <label
                    className={`mt-3 flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3 transition-colors focus-within:ring-2 focus-within:ring-steel-blue ${
                      selected === ANY_PLAYER ? 'border-yellow-500 bg-yellow-50' : 'border-gray-200 bg-white hover:border-gray-400'
                    }`}
                  >
                    <input
                      type="radio"
                      name="hmb-player"
                      value={ANY_PLAYER}
                      checked={selected === ANY_PLAYER}
                      onChange={() => choosePlayer(ANY_PLAYER)}
                      className="mt-1 h-4 w-4 accent-yellow-500"
                    />
                    <span>
                      <span className="block font-bold text-gray-900">Wherever it is needed most</span>
                      <span className="block text-sm text-gray-700">
                        A coach puts your name on the shirt of a player who has fewer supporters.
                      </span>
                    </span>
                  </label>
                </fieldset>

                <fieldset disabled={locked}>
                  <legend className={legendClass}>2. Choose your level</legend>
                  <div className="grid gap-3 sm:grid-cols-3">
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

                  <label className="flex items-start gap-3 text-sm text-gray-800">
                    <input
                      type="checkbox"
                      checked={showOnSite}
                      onChange={(e) => setShowOnSite(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-yellow-500"
                    />
                    <span>Also list this name on the player's card on wingsofsteel.org</span>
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
                    <strong>{tier.label}</strong>
                    {player ? `, backing ${fullNameOf(player)}` : selected === ANY_PLAYER ? ', where needed most' : ''}
                    {extraGift > 0 && ` + $${extraGift} gift`}
                  </p>
                  <p className="font-sport text-3xl leading-none text-dark-steel">${total}</p>
                </div>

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
                      <>Continue to payment: ${total}</>
                    )}
                  </button>
                )}
              </form>

              {step === 'payment' && clientSecret && stripePromise && (
                <div className="mt-6">
                  <h3 className="mb-3 text-lg font-bold text-gray-900">6. Payment</h3>
                  <Elements stripe={stripePromise} options={{ clientSecret }}>
                    <PaymentForm
                      amount={total}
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
                Wings of Steel is a 501(c)(3) nonprofit. You will get an emailed receipt for your records.
              </p>
            </>
          )}
        </div>
      </section>
    </div>
  )
}

export default HaveMyBack
