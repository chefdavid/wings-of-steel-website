import { useState } from 'react';
import { FaFacebook, FaLink, FaShareAlt, FaSms } from 'react-icons/fa';
import { FaXTwitter } from 'react-icons/fa6';

/**
 * Shown on the thank-you screen. A donor who has just given is the person
 * most likely to bring in the next gift, so the ask is made right here, with
 * the words already written and a link that names the same player or coach.
 */

const SITE = 'https://wingsofsteel.org';

export function shareContent(honoreeName?: string, team?: 'youth' | 'adult' | null) {
  const name = honoreeName?.trim();
  const params = new URLSearchParams();
  if (name) params.set('honor', name);
  if (name && team) params.set('team', team);
  const query = params.toString();
  return {
    url: `${SITE}/donate${query ? `?${query}` : ''}`,
    text: name
      ? `I just helped fund ${name}'s season with Wings of Steel sled hockey. Will you too?`
      : 'I just helped fund Wings of Steel sled hockey, where no child pays to play. Will you too?',
  };
}

interface ShareGiftProps {
  honoreeName?: string;
  team?: 'youth' | 'adult' | null;
  embedded?: boolean;
}

const ShareGift = ({ honoreeName, team, embedded }: ShareGiftProps) => {
  const [copied, setCopied] = useState(false);
  const { url, text } = shareContent(honoreeName, team);
  const first = honoreeName?.trim().replace(/^Coach\s+/i, '').split(/\s+/)[0];
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const encodedUrl = encodeURIComponent(url);
  const encodedText = encodeURIComponent(text);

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
    'inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400';
  const plain = embedded
    ? 'border-2 border-gray-300 text-gray-900 hover:border-yellow-400'
    : 'border-2 border-steel-blue text-white hover:border-yellow-400';

  return (
    <div className={`mt-8 rounded-xl p-5 text-left ${embedded ? 'bg-gray-100' : 'bg-dark-steel/80'}`}>
      <h4 className={`text-xl font-bold ${embedded ? 'text-gray-900' : 'text-white'}`}>
        {first ? `Now help ${first} find the next supporter` : 'Now help us find the next supporter'}
      </h4>
      <p className={`mt-1 text-sm ${embedded ? 'text-gray-600' : 'text-ice-blue'}`}>
        One share from you is worth more than any ad from us. The words are ready to go:
      </p>
      <blockquote
        className={`mt-3 rounded-lg border-l-4 border-yellow-400 px-4 py-3 text-base font-semibold ${
          embedded ? 'bg-white text-gray-900' : 'bg-steel-gray/40 text-white'
        }`}
      >
        {text}
      </blockquote>
      <div className="mt-4 flex flex-wrap gap-2">
        {canNativeShare && (
          <button
            type="button"
            className={`${button} bg-yellow-400 text-black hover:bg-yellow-300`}
            onClick={() => navigator.share({ title: 'Wings of Steel', text, url }).catch(() => {})}
          >
            <FaShareAlt aria-hidden="true" /> Share
          </button>
        )}
        <a
          className={`${button} bg-[#1877F2] text-white hover:brightness-110`}
          href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedText}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <FaFacebook aria-hidden="true" /> Facebook
        </a>
        <a
          className={`${button} bg-black text-white hover:bg-gray-800`}
          href={`https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <FaXTwitter aria-hidden="true" /> X
        </a>
        <a className={`${button} ${plain}`} href={`sms:?&body=${encodeURIComponent(`${text} ${url}`)}`}>
          <FaSms aria-hidden="true" /> Text
        </a>
        <button type="button" className={`${button} ${plain}`} onClick={copy}>
          <FaLink aria-hidden="true" /> {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <p className={`mt-3 text-xs ${embedded ? 'text-gray-500' : 'text-ice-blue'}`} aria-live="polite">
        {copied ? 'Copied. Paste it anywhere.' : 'Facebook will ask you to paste or type the words yourself.'}
      </p>
    </div>
  );
};

export default ShareGift;
