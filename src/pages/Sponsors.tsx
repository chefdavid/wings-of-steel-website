import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FaCheck, FaHandshake } from 'react-icons/fa';
import { supabase } from '../lib/supabaseClient';
import { useVisibleSponsors, type Sponsor } from '../hooks/useSponsors';
import { sponsorshipLevels, SPONSOR_TIER_ORDER } from '../data/sponsorshipLevels';
import SponsorLogo from '../components/SponsorLogo';

// The sponsorship levels and prices live in src/data/sponsorshipLevels.ts,
// shared with the Donate page. Change them there, not here.

const PAGE_TITLE = 'Sponsors | Wings of Steel Youth Sled Hockey';
const PAGE_DESCRIPTION =
  'Meet the businesses that sponsor Wings of Steel youth sled hockey, and find out how your business can become a sponsor. No child pays to play.';

const inputClass =
  'w-full px-4 py-3 bg-steel-gray border-2 border-steel-blue rounded-lg text-white placeholder-gray-300 focus:outline-none focus:border-yellow-400 focus:ring-2 focus:ring-yellow-400/50';

const emptyForm = { businessName: '', contactName: '', email: '', phone: '', message: '' };

function groupByTier(sponsors: Sponsor[]) {
  const groups: { title: string; sponsors: Sponsor[] }[] = [];
  for (const tier of SPONSOR_TIER_ORDER) {
    const list = sponsors.filter((s) => s.tier === tier);
    if (list.length) groups.push({ title: `${tier} sponsors`, sponsors: list });
  }
  const other = sponsors.filter((s) => !s.tier || !SPONSOR_TIER_ORDER.includes(s.tier as never));
  if (other.length) groups.push({ title: 'Corporate sponsors', sponsors: other });
  return groups;
}

const Sponsors = () => {
  const { sponsors } = useVisibleSponsors();
  const groups = groupByTier(sponsors);
  const [people, setPeople] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    fetch('/.netlify/functions/individual-supporters')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (live && Array.isArray(data?.names)) setPeople(data.names);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const [form, setForm] = useState(emptyForm);
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    document.title = PAGE_TITLE;
    let meta = document.querySelector('meta[name="description"]');
    const previous = meta?.getAttribute('content') ?? null;
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'description');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', PAGE_DESCRIPTION);
    return () => {
      document.title = 'Wings of Steel Youth Sled Hockey';
      if (previous !== null) meta?.setAttribute('content', previous);
    };
  }, []);

  const update = (field: keyof typeof emptyForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((prev) => ({ ...prev, [field]: e.target.value }));

  // Same path as the enquiry form on the Donate page: save the enquiry to
  // donation_inquiries and send the team email through the
  // send-donation-inquiry function, tagged as a corporate sponsorship.
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!form.businessName.trim() || !form.contactName.trim() || !form.email.trim()) {
      setFormError('Please fill in your business name, your name and your email.');
      return;
    }
    setStatus('sending');

    const enquiry = {
      name: form.contactName.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      companyName: form.businessName.trim(),
      interestArea: 'corporate',
      message: form.message.trim(),
    };

    let saved = false;
    let emailed = false;
    try {
      const { error } = await supabase.from('donation_inquiries').insert({
        name: enquiry.name,
        email: enquiry.email,
        phone: enquiry.phone || null,
        company_name: enquiry.companyName,
        interest_area: enquiry.interestArea,
        message: enquiry.message || null,
      });
      saved = !error;
      if (error) console.error('Sponsor enquiry save failed:', error);
    } catch (err) {
      console.error('Sponsor enquiry save failed:', err);
    }
    try {
      const { error } = await supabase.functions.invoke('send-donation-inquiry', { body: enquiry });
      emailed = !error;
      if (error) console.error('Sponsor enquiry email failed:', error);
    } catch (err) {
      console.error('Sponsor enquiry email failed:', err);
    }

    if (saved || emailed) {
      setStatus('sent');
      setForm(emptyForm);
    } else {
      setStatus('error');
      setFormError('Sorry, your message did not go through. Please try again in a minute.');
    }
  };

  return (
    <div className="min-h-screen bg-dark-steel text-white">
      {/* Opening */}
      <section className="px-4 pt-16 pb-12 md:pt-24 bg-gradient-to-b from-steel-blue/40 to-dark-steel">
        <div className="max-w-3xl mx-auto text-center">
          <FaHandshake className="text-5xl text-yellow-400 mx-auto mb-5" aria-hidden="true" />
          <h1 className="text-4xl md:text-5xl font-sport mb-5">Our sponsors</h1>
          <p className="text-lg text-ice-blue mb-4">
            Wings of Steel is a 501(c)(3) nonprofit youth sled hockey team, and no child pays to play.
            We provide equipment, ice time, coaching and travel at no cost to families.
          </p>
          <p className="text-lg text-ice-blue mb-8">
            Our sponsors help make that possible. Businesses can become a sponsor at any time of year.
          </p>
          <a
            href="#become-a-sponsor"
            className="inline-flex items-center gap-2 bg-yellow-400 text-black px-7 py-3 rounded-lg font-sport text-xl hover:bg-yellow-300 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            Become a sponsor
          </a>
        </div>
      </section>

      {/* Current sponsors, highest level first. Hidden when there are none. */}
      {groups.length > 0 && (
        <section className="px-4 py-12 bg-steel-gray/40" aria-labelledby="current-sponsors">
          <div className="max-w-6xl mx-auto">
            <h2 id="current-sponsors" className="sr-only">Current sponsors</h2>
            <div className="space-y-10">
              {groups.map((group) => (
                <div key={group.title}>
                  <h3 className="text-2xl font-sport text-center mb-5">{group.title}</h3>
                  <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                    {group.sponsors.map((sponsor) => (
                      <li key={sponsor.id} className="flex flex-col gap-2">
                        <SponsorLogo sponsor={sponsor} heightClass="h-12 sm:h-14" />
                        {sponsor.blurb && (
                          <p className="text-sm text-ice-blue text-center">{sponsor.blurb}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* People who gave as themselves. Short names, no amounts. */}
      {people.length > 0 && (
        <section className="px-4 py-12" aria-labelledby="individual-supporters">
          <div className="max-w-4xl mx-auto text-center">
            <h2 id="individual-supporters" className="text-2xl font-sport mb-5">Individual supporters</h2>
            <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-lg text-ice-blue">
              {people.map((name, i) => (
                <li key={`${name}-${i}`}>{name}</li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* What a sponsor gets */}
      <section className="px-4 py-12" aria-labelledby="what-you-get">
        <div className="max-w-3xl mx-auto">
          <h2 id="what-you-get" className="text-3xl font-sport text-center mb-6">What a sponsor gets</h2>
          <ul className="space-y-3 text-lg text-ice-blue">
            <li className="flex items-start gap-3">
              <FaCheck className="text-yellow-400 mt-1.5 flex-shrink-0" aria-hidden="true" />
              <span>Your name and logo on our website, with a link to your site.</span>
            </li>
            <li className="flex items-start gap-3">
              <FaCheck className="text-yellow-400 mt-1.5 flex-shrink-0" aria-hidden="true" />
              <span>A place on this sponsors page.</span>
            </li>
          </ul>
        </div>
      </section>

      {/* Sponsorship levels: shared with the Donate page */}
      {sponsorshipLevels.length > 0 && (
        <section className="px-4 py-12 bg-steel-gray" aria-labelledby="levels">
          <div className="max-w-6xl mx-auto">
            <h2 id="levels" className="text-3xl font-sport text-center mb-8">Sponsorship levels</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {SPONSOR_TIER_ORDER.map((tier) => sponsorshipLevels.find((l) => l.name === tier))
                .filter((level): level is NonNullable<typeof level> => Boolean(level))
                .map((level) => (
                  <div key={level.name} className={`${level.bg} rounded-xl p-6 border-2 ${level.accent}`}>
                    <div className={`${level.nameColor} font-sport text-2xl mb-1`}>{level.name}</div>
                    <div className="text-white font-bold text-xl mb-4">{level.amount}</div>
                    <ul className="space-y-2">
                      {level.benefits.map((benefit) => (
                        <li key={benefit} className="flex items-start gap-2 text-ice-blue text-sm">
                          <FaCheck className={`${level.nameColor} mt-0.5 flex-shrink-0 text-xs`} aria-hidden="true" />
                          <span>{benefit}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
            </div>
          </div>
        </section>
      )}

      {/* Enquiry form */}
      <section id="become-a-sponsor" className="px-4 py-14 scroll-mt-24" aria-labelledby="enquiry-heading">
        <div className="max-w-2xl mx-auto">
          <h2 id="enquiry-heading" className="text-3xl font-sport text-center mb-3">Become a sponsor</h2>
          <p className="text-center text-ice-blue mb-8">
            Tell us a little about your business and we will get back to you.
          </p>

          {status === 'sent' ? (
            <div className="bg-green-600/20 border-2 border-green-500 rounded-xl p-8 text-center" role="status">
              <FaCheck className="text-green-400 text-4xl mx-auto mb-3" aria-hidden="true" />
              <p className="text-2xl font-sport mb-2">Thank you</p>
              <p className="text-ice-blue">We have your message and will be in touch soon.</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="bg-steel-gray/60 rounded-xl p-5 sm:p-8 border-2 border-steel-blue space-y-4">
              <div>
                <label htmlFor="sp-business" className="block text-sm font-medium text-ice-blue mb-2">
                  Business name <span className="text-yellow-400">*</span>
                </label>
                <input id="sp-business" type="text" required autoComplete="organization" value={form.businessName} onChange={update('businessName')} className={inputClass} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="sp-contact" className="block text-sm font-medium text-ice-blue mb-2">
                    Your name <span className="text-yellow-400">*</span>
                  </label>
                  <input id="sp-contact" type="text" required autoComplete="name" value={form.contactName} onChange={update('contactName')} className={inputClass} />
                </div>
                <div>
                  <label htmlFor="sp-email" className="block text-sm font-medium text-ice-blue mb-2">
                    Email <span className="text-yellow-400">*</span>
                  </label>
                  <input id="sp-email" type="email" required autoComplete="email" value={form.email} onChange={update('email')} className={inputClass} />
                </div>
              </div>
              <div>
                <label htmlFor="sp-phone" className="block text-sm font-medium text-ice-blue mb-2">
                  Phone (optional)
                </label>
                <input id="sp-phone" type="tel" autoComplete="tel" value={form.phone} onChange={update('phone')} className={inputClass} />
              </div>
              <div>
                <label htmlFor="sp-message" className="block text-sm font-medium text-ice-blue mb-2">
                  Message
                </label>
                <textarea id="sp-message" rows={4} value={form.message} onChange={update('message')} className={inputClass} placeholder="Anything you would like us to know" />
              </div>

              {formError && (
                <p className="bg-red-600/20 border-2 border-red-500 rounded-lg p-3 text-red-200" role="alert">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={status === 'sending'}
                className="w-full bg-yellow-400 text-black py-4 rounded-lg font-sport text-xl hover:bg-yellow-300 transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                {status === 'sending' ? 'Sending...' : 'Send'}
              </button>
            </form>
          )}

          <p className="text-center text-sm text-ice-blue mt-6">
            Prefer to give on your own? <Link to="/donate" className="underline underline-offset-2 hover:text-yellow-400">Make a donation</Link>.
          </p>
        </div>
      </section>
    </div>
  );
};

export default Sponsors;
