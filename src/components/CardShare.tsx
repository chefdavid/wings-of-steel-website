import { useState } from 'react';
import { FaEnvelope, FaFacebook, FaLink, FaLinkedin, FaShareAlt, FaSms, FaWhatsapp } from 'react-icons/fa';
import { FaXTwitter } from 'react-icons/fa6';

/**
 * Share buttons for a player or coach card: the big social networks plus text,
 * email, the phone's own share sheet (Instagram, TikTok, Messenger and the
 * rest live there, because they take no web share link) and copy link.
 * Icons only, so a row fits under a roster card.
 */

export const SITE = 'https://wingsofsteel.org';

interface CardShareProps {
  /** Who is being shared, for the button labels: "Colin". */
  name: string;
  url: string;
  text: string;
  /** Wrapper classes (spacing, alignment). */
  className?: string;
}

const CardShare = ({ name, url, text, className = '' }: CardShareProps) => {
  const [copied, setCopied] = useState(false);
  const encodedUrl = encodeURIComponent(url);
  const encodedText = encodeURIComponent(text);
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked: the other buttons still work.
    }
  };

  const button =
    'inline-flex h-9 w-9 items-center justify-center rounded-full border border-current/40 bg-white/10 text-base transition-colors hover:bg-yellow-400 hover:text-black focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400';
  // Stop a click here from opening the card behind it.
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  const links: { label: string; href: string; icon: React.ReactElement }[] = [
    { label: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedText}`, icon: <FaFacebook aria-hidden="true" /> },
    { label: 'X', href: `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`, icon: <FaXTwitter aria-hidden="true" /> },
    { label: 'WhatsApp', href: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, icon: <FaWhatsapp aria-hidden="true" /> },
    { label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`, icon: <FaLinkedin aria-hidden="true" /> },
  ];

  return (
    <div className={`flex flex-wrap items-center justify-center gap-1.5 ${className}`} onClick={stop} role="group" aria-label={`Share ${name}`}>
      <span className="w-full text-center text-[11px] font-semibold leading-tight opacity-80">Share {name} with your network</span>
      {links.map((l) => (
        <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" className={button} aria-label={`Share ${name} on ${l.label}`} title={l.label}>
          {l.icon}
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      ))}
      <a href={`sms:?&body=${encodeURIComponent(`${text} ${url}`)}`} className={button} aria-label={`Text a link for ${name}`} title="Text">
        <FaSms aria-hidden="true" />
      </a>
      <a href={`mailto:?subject=${encodeURIComponent(`Have ${name}'s back`)}&body=${encodeURIComponent(`${text}\n\n${url}`)}`} className={button} aria-label={`Email a link for ${name}`} title="Email">
        <FaEnvelope aria-hidden="true" />
      </a>
      {canNativeShare && (
        <button type="button" className={button} aria-label={`More ways to share ${name}`} title="More (Instagram, TikTok, Messenger…)" onClick={() => navigator.share({ title: 'Wings of Steel', text, url }).catch(() => {})}>
          <FaShareAlt aria-hidden="true" />
        </button>
      )}
      <button type="button" className={button} aria-label={`Copy the link for ${name}`} title={copied ? 'Link copied' : 'Copy link'} onClick={copy}>
        <FaLink aria-hidden="true" />
      </button>
      <span className="sr-only" aria-live="polite">{copied ? 'Link copied.' : ''}</span>
    </div>
  );
};

export default CardShare;
