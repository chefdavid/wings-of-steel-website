import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { AlertTriangle, CheckCircle, CreditCard, Loader, Lock, Minus, Plus, Trash2 } from 'lucide-react'
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'
import type { Stripe } from '@stripe/stripe-js'
import { stripeService } from '../services/stripe'
import { trackEvent } from '../utils/analytics'
import {
  DECAL_CLOSES_AT,
  DECAL_EVENT_TAG,
  DECAL_MAX_LINES,
  DECAL_MAX_PER_NUMBER,
  DECAL_MAX_TOTAL,
  DECAL_PATH,
  DECAL_PRICE,
  DECAL_SIZE,
  decalCount,
  decalSummary,
  decalsAreClosed,
  type DecalItem,
} from '../data/carDecals'

// Car decal fundraiser: choose the jersey number for each decal, say how many,
// pay by card. Facts come from the flyer (public/images/car-decals-flyer.webp).
// The flyer's own "pay by Venmo" panel is cropped off the image here, because
// this page takes the payment itself.
const FLYER = '/images/car-decals-flyer.webp'
const FLYER_ALT =
  'Wings of Steel Car Decals Fundraiser. The back window of a car with a decal showing a sled hockey player, the number 8 and the words Sled Hockey. $12 each.'

// The site theme is dark-first, so every control on the white card sets its
// own colours.
const inputClass =
  'w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-base text-gray-900 placeholder-gray-500 focus:border-steel-blue focus:outline-none focus:ring-2 focus:ring-steel-blue'
const labelClass = 'mb-1 block text-sm font-semibold text-gray-800'
const legendClass = 'mb-3 text-lg font-bold text-gray-900'

interface Line {
  key: number
  number: string
  quantity: number
}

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
        confirmParams: { receipt_email: email, return_url: `${window.location.origin}${DECAL_PATH}` },
        redirect: 'if_required',
      })
      if (stripeError) {
        setError(stripeError.message || 'The payment did not go through.')
        trackEvent('payment_failed', {
          currency: 'USD',
          value: amount,
          event_tag: DECAL_EVENT_TAG,
          reason: stripeError.code || stripeError.type || 'unknown',
        })
        setLoading(false)
        return
      }
      if (paymentIntent && paymentIntent.status === 'succeeded') {
        // Settle the row now rather than waiting on the webhook.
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

const CarDecals = () => {
  const [lines, setLines] = useState<Line[]>([{ key: 1, number: '', quantity: 1 }])
  const [nextKey, setNextKey] = useState(2)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [playerName, setPlayerName] = useState('')
  const [website, setWebsite] = useState('') // spam trap

  const [step, setStep] = useState<'info' | 'payment' | 'success'>('info')
  const [formError, setFormError] = useState('')
  const [creating, setCreating] = useState(false)
  // Pre-ticked, as on the donation form; the buyer can untick it.
  const [coverFee, setCoverFee] = useState(true)
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [stripePromise, setStripePromise] = useState<Stripe | null>(null)

  const closed = decalsAreClosed()
  const items: DecalItem[] = lines.map((l) => ({ number: l.number.trim(), quantity: l.quantity }))
  const count = decalCount(items)
  const total = count * DECAL_PRICE
  const charge = coverFee ? totalCoveringFee(total) : total
  const feeAmount = totalCoveringFee(total) - total
  const locked = step === 'payment'

  useEffect(() => {
    document.title = 'Car Decals Fundraiser | Wings of Steel Sled Hockey'
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute(
        'content',
        `Wings of Steel car decals, $${DECAL_PRICE} each. A sled hockey player, your player's number and "Sled Hockey", about ${DECAL_SIZE}. Every decal supports our athletes.`
      )
    stripeService.getStripe().then(setStripePromise)
    // The home page banner links straight to the form; the router does not
    // scroll to a hash by itself.
    // A link from a player's profile or a donation thank-you names the player.
    const params = new URLSearchParams(window.location.search)
    const forPlayer = params.get('player')?.trim().slice(0, 120)
    const forNumber = params.get('number')?.trim()
    if (forPlayer) setPlayerName(forPlayer)
    if (forNumber && /^\d{1,2}$/.test(forNumber)) {
      setLines([{ key: 1, number: forNumber, quantity: 1 }])
    }
    if (window.location.hash === '#order' || forPlayer) {
      document.getElementById('order')?.scrollIntoView()
    }
  }, [])

  const updateLine = (key: number, change: Partial<Line>) =>
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...change } : l)))

  const addLine = () => {
    setLines((prev) => [...prev, { key: nextKey, number: '', quantity: 1 }])
    setNextKey((k) => k + 1)
  }

  const continueToPayment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (items.some((i) => !/^\d{1,2}$/.test(i.number))) {
      return setFormError('Enter a jersey number of one or two digits for each decal.')
    }
    if (count > DECAL_MAX_TOTAL) return setFormError(`One order can hold up to ${DECAL_MAX_TOTAL} decals.`)
    if (!name.trim()) return setFormError('Enter your name.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setFormError('Enter a valid email address.')

    setFormError('')
    setCreating(true)
    try {
      const response = await fetch('/.netlify/functions/car-decal-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items,
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          playerName: playerName.trim(),
          coverFee,
          website,
        }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.clientSecret) {
        throw new Error(data?.error || 'We could not start your payment. Please try again.')
      }
      trackEvent('begin_checkout', { currency: 'USD', value: total, event_tag: DECAL_EVENT_TAG, decal_count: count })
      setClientSecret(data.clientSecret)
      setStep('payment')
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'We could not start your payment. Please try again.')
    } finally {
      setCreating(false)
    }
  }

  const paid = () => {
    trackEvent('purchase', { currency: 'USD', value: total, event_tag: DECAL_EVENT_TAG, decal_count: count })
    setStep('success')
  }

  const orderAgain = () => {
    setLines([{ key: nextKey, number: '', quantity: 1 }])
    setNextKey((k) => k + 1)
    setClientSecret(null)
    setStep('info')
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-dark-steel to-steel-gray">
      <section className="px-4 pb-12 pt-10">
        <div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-2">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <img
              src={FLYER}
              alt={FLYER_ALT}
              width={1000}
              height={854}
              className="mx-auto h-auto w-full max-w-xl rounded-2xl shadow-2xl"
            />
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="text-white"
          >
            <p className="mb-2 font-sport text-lg uppercase tracking-widest text-yellow-400">
              Wings of Steel fundraiser
            </p>
            <h1 className="mb-4 font-sport text-6xl leading-none tracking-wide md:text-7xl">
              Car <span className="text-yellow-400">Decals</span>
            </h1>
            <p className="mb-6 text-lg text-gray-200">
              Show your support on the road. Each decal has a sled hockey player, the jersey number you choose and
              "Sled Hockey". Sales help our athletes with team expenses such as equipment, travel and tournament fees.
            </p>

            <dl className="mb-6 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-yellow-400/40 bg-dark-steel/60 p-4">
                <dt className="font-sport text-sm uppercase tracking-wider text-ice-blue">Price</dt>
                <dd className="font-sport text-4xl leading-none text-yellow-400">${DECAL_PRICE} each</dd>
              </div>
              <div className="rounded-xl border border-yellow-400/40 bg-dark-steel/60 p-4">
                <dt className="font-sport text-sm uppercase tracking-wider text-ice-blue">Size</dt>
                <dd className="mt-1 text-xl font-bold text-white">About {DECAL_SIZE}</dd>
              </div>
            </dl>

            {DECAL_CLOSES_AT && (
              <p className="mb-6 text-gray-200">
                Orders are taken until{' '}
                {DECAL_CLOSES_AT.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}.
              </p>
            )}

            {!closed && (
              <a
                href="#order"
                className="inline-flex items-center gap-2 rounded-full bg-yellow-400 px-8 py-4 font-sport text-xl tracking-wider text-dark-steel transition-colors hover:bg-yellow-300"
              >
                Order decals
              </a>
            )}
          </motion.div>
        </div>
      </section>

      <section id="order" className="scroll-mt-24 px-4 pb-20">
        <div
          className="mx-auto max-w-2xl rounded-2xl bg-white p-6 text-gray-900 shadow-2xl md:p-8"
          style={{ colorScheme: 'light' }}
        >
          {closed && step !== 'success' ? (
            <div className="text-center">
              <Lock className="mx-auto mb-3 text-gray-500" size={40} aria-hidden="true" />
              <h2 className="mb-2 text-2xl font-bold text-gray-900">Decal orders have closed</h2>
              <p className="text-gray-700">
                You can still{' '}
                <a href="/donate" className="font-semibold text-steel-blue underline underline-offset-2">
                  make a donation
                </a>{' '}
                to the team.
              </p>
            </div>
          ) : step === 'success' ? (
            <div role="status" className="text-center">
              <CheckCircle className="mx-auto mb-3 text-green-600" size={48} aria-hidden="true" />
              <h2 className="mb-2 text-3xl font-bold text-gray-900">Order received</h2>
              <p className="text-gray-700">
                <strong>{decalSummary(items)}</strong>, {money(charge)} paid. We sent a confirmation to {email.trim()}.
              </p>
              <p className="mt-3 text-gray-700">Someone from the team will be in touch about getting your decals to you.</p>
              <button
                type="button"
                onClick={orderAgain}
                className="mt-5 rounded-full border border-gray-300 bg-white px-6 py-3 font-semibold text-gray-800 hover:bg-gray-50"
              >
                Place another order
              </button>
            </div>
          ) : (
            <>
              <form onSubmit={continueToPayment} className="grid gap-8" noValidate>
                <h2 className="text-3xl font-bold text-gray-900">Order car decals</h2>

                <fieldset disabled={locked}>
                  <legend className={legendClass}>1. Your decals</legend>
                  <p className="mb-3 text-sm text-gray-700">
                    Enter the jersey number to put on the decal and how many you want. Add a row for each different
                    number.
                  </p>
                  <ul className="grid gap-3">
                    {lines.map((line, index) => (
                      <li key={line.key} className="flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 p-3">
                        <div className="w-28">
                          <label htmlFor={`decal-number-${line.key}`} className={labelClass}>
                            Jersey number
                          </label>
                          <div className="relative">
                            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-lg font-bold text-gray-600" aria-hidden="true">
                              #
                            </span>
                            <input
                              id={`decal-number-${line.key}`}
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              maxLength={2}
                              required
                              value={line.number}
                              onChange={(e) => updateLine(line.key, { number: e.target.value.replace(/\D/g, '') })}
                              className={`${inputClass} pl-8 text-lg font-bold`}
                            />
                          </div>
                        </div>
                        <div>
                          <span id={`decal-qty-label-${line.key}`} className={labelClass}>
                            How many
                          </span>
                          <div className="flex items-center gap-2" role="group" aria-labelledby={`decal-qty-label-${line.key}`}>
                            <button
                              type="button"
                              aria-label="One fewer"
                              disabled={line.quantity <= 1}
                              onClick={() => updateLine(line.key, { quantity: line.quantity - 1 })}
                              className="flex h-11 w-11 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-800 hover:bg-gray-50 disabled:opacity-40"
                            >
                              <Minus size={18} aria-hidden="true" />
                            </button>
                            <span aria-live="polite" className="w-8 text-center text-2xl font-bold text-gray-900">
                              {line.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label="One more"
                              disabled={line.quantity >= DECAL_MAX_PER_NUMBER}
                              onClick={() => updateLine(line.key, { quantity: line.quantity + 1 })}
                              className="flex h-11 w-11 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-800 hover:bg-gray-50 disabled:opacity-40"
                            >
                              <Plus size={18} aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                        <p className="ml-auto pb-2 text-lg font-bold text-gray-900">${line.quantity * DECAL_PRICE}</p>
                        {lines.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Remove row ${index + 1}`}
                            onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                            className="mb-1 rounded-md p-2 text-gray-600 hover:bg-gray-100 hover:text-red-700"
                          >
                            <Trash2 size={18} aria-hidden="true" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                  {lines.length < DECAL_MAX_LINES && (
                    <button
                      type="button"
                      onClick={addLine}
                      className="mt-3 inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50"
                    >
                      <Plus size={16} aria-hidden="true" />
                      Add another number
                    </button>
                  )}
                </fieldset>

                <fieldset disabled={locked} className="grid gap-4">
                  <legend className={legendClass}>2. Your details</legend>
                  <div>
                    <label htmlFor="decal-name" className={labelClass}>Your name</label>
                    <input id="decal-name" type="text" autoComplete="name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="decal-email" className={labelClass}>Email</label>
                      <input id="decal-email" type="email" autoComplete="email" required maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
                    </div>
                    <div>
                      <label htmlFor="decal-phone" className={labelClass}>
                        Phone <span className="font-normal text-gray-600">(optional)</span>
                      </label>
                      <input id="decal-phone" type="tel" autoComplete="tel" maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="decal-player" className={labelClass}>
                      Player or family you know on the team <span className="font-normal text-gray-600">(optional)</span>
                    </label>
                    <input id="decal-player" type="text" maxLength={120} value={playerName} onChange={(e) => setPlayerName(e.target.value)} aria-describedby="decal-player-help" className={inputClass} />
                    <p id="decal-player-help" className="mt-1 text-sm text-gray-700">
                      Helps us get your decals to you.
                    </p>
                  </div>
                  {/* Spam trap: hidden from people, filled in by bots. */}
                  <div className="hidden" aria-hidden="true">
                    <label htmlFor="decal-website">Website</label>
                    <input id="decal-website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                  </div>
                </fieldset>

                <div className="flex items-center justify-between rounded-xl bg-gray-100 px-4 py-3">
                  <p className="text-sm text-gray-800">
                    <strong>
                      {count} {count === 1 ? 'decal' : 'decals'}
                    </strong>{' '}
                    at ${DECAL_PRICE} each
                  </p>
                  <p className="font-sport text-3xl leading-none text-dark-steel">${total}</p>
                </div>

                <label htmlFor="decal-cover-fee" className="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-300 bg-white px-4 py-3">
                  <input
                    id="decal-cover-fee"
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
                  <h3 className="mb-3 text-lg font-bold text-gray-900">3. Payment</h3>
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
            </>
          )}
        </div>
      </section>
    </div>
  )
}

export default CarDecals
