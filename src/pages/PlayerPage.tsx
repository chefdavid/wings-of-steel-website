import InstagramLink from '../components/InstagramLink';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { FaArrowLeft, FaFacebook, FaHeart, FaLink, FaShareAlt, FaSms } from 'react-icons/fa';
import PlayerStatsSection from '../components/PlayerStatsSection';
import PlayerNotes from '../components/PlayerNotes';
import { useTeamRoster, useSupporters, supporterAsk } from '../hooks';
import { useTeam } from '../hooks/useTeam';
import { useHaveMyBackSupporters } from '../hooks/useHaveMyBack';
import { HMB_EVENT_KEY, hmbIsClosed, hmbPlayerLink } from '../data/haveMyBack';
import { useDonationModal } from '../contexts/DonationModalContext';
import { useEventVisibility } from '../hooks/useEventVisibility';
import { DECAL_EVENT_KEY, DECAL_PRICE, decalLinkFor, decalsAreClosed } from '../data/carDecals';
import { getAvatarUrl } from '../utils/avatar';
import { getTeamYearOrdinal } from '../utils/dateUtils';
import { findPlayerBySlug, playerPath, playerShareText } from '../utils/playerSlug';
import type { PlayerWithTeams } from '../types/database';

/**
 * A player's own page, /player/<number>-<first>-<last>, so a family can send
 * relatives one link to their kid.
 *
 * Everything here is what the roster card and its profile popup already show
 * (src/components/Team.tsx): same data source (useTeamRoster, which reads the
 * public player_team_details view), same supporter counts, same donate and
 * decal actions. Nothing new about a child is published by this page.
 *
 * Link previews (Facebook, iMessage, WhatsApp) do not run this code; they come
 * from netlify/edge-functions/player-meta.ts.
 */

const SITE = 'https://wingsofsteel.org';

const hasNumber = (p: PlayerWithTeams) => !!p.jersey_number && p.jersey_number !== 0;

/** Title, description and share tags while the page is open; put back on leave. */
function usePlayerMeta(player: PlayerWithTeams | null) {
  useEffect(() => {
    if (!player) return;
    const fullName = `${player.first_name} ${player.last_name}`.trim();
    const title = `${fullName}${hasNumber(player) ? ` #${player.jersey_number}` : ''} | Wings of Steel Sled Hockey`;
    const description = playerShareText(player);
    const url = `${SITE}${playerPath(player)}`;
    const image = /^https:\/\//.test(player.image_url || '') ? player.image_url : undefined;

    const changes: Array<[string, string, string | undefined]> = [
      ['meta[name="description"]', 'content', description],
      ['meta[property="og:title"]', 'content', title],
      ['meta[property="og:description"]', 'content', description],
      ['meta[property="og:url"]', 'content', url],
      ['meta[property="og:image"]', 'content', image],
      ['meta[property="twitter:title"]', 'content', title],
      ['meta[property="twitter:description"]', 'content', description],
      ['meta[property="twitter:url"]', 'content', url],
      ['meta[property="twitter:image"]', 'content', image],
      ['link[rel="canonical"]', 'href', url],
    ];

    const previousTitle = document.title;
    const restore: Array<() => void> = [];
    document.title = title;
    for (const [selector, attr, value] of changes) {
      const el = document.querySelector(selector);
      if (!el || !value) continue;
      const before = el.getAttribute(attr);
      el.setAttribute(attr, value);
      restore.push(() => (before === null ? el.removeAttribute(attr) : el.setAttribute(attr, before)));
    }
    return () => {
      document.title = previousTitle;
      restore.forEach((undo) => undo());
    };
  }, [player]);
}

function ShareRow({ player }: { player: PlayerWithTeams }) {
  const [copied, setCopied] = useState(false);
  const url = `${SITE}${playerPath(player)}`;
  const text = playerShareText(player);
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked: the other buttons still work.
    }
  };

  const button =
    'inline-flex items-center justify-center gap-2 rounded-full border-2 border-ice-blue/60 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:border-white hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white';

  return (
    <div className="mt-8 border-t border-white/15 pt-6">
      {player.instagram && (
        <p className="mb-4 flex flex-wrap items-center gap-3 text-sm text-ice-blue">
          Follow {player.first_name} <InstagramLink handle={player.instagram} name={`${player.first_name} ${player.last_name}`.trim()} />
        </p>
      )}
      <h2 className="text-base font-bold text-white">Share {player.first_name}'s page</h2>
      <p className="mt-1 text-sm text-ice-blue">Send it to family and friends. Every share helps.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {canNativeShare && (
          <button
            type="button"
            className={button}
            onClick={() => navigator.share({ title: 'Wings of Steel', text, url }).catch(() => {})}
          >
            <FaShareAlt aria-hidden="true" /> Share
          </button>
        )}
        <a
          className={button}
          href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <FaFacebook aria-hidden="true" /> Facebook
          <span className="sr-only">(opens in a new tab)</span>
        </a>
        <a className={button} href={`sms:?&body=${encodeURIComponent(`${text} ${url}`)}`}>
          <FaSms aria-hidden="true" /> Text
        </a>
        <button type="button" className={button} onClick={copy}>
          <FaLink aria-hidden="true" /> {copied ? 'Link copied' : 'Copy link'}
        </button>
      </div>
      <p className="sr-only" aria-live="polite">
        {copied ? 'Link copied.' : ''}
      </p>
    </div>
  );
}

export default function PlayerPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const { players, loading } = useTeamRoster();
  const { currentTeam } = useTeam();
  const { openModal: openDonation } = useDonationModal();
  const supporters = useSupporters();
  const { isEventVisible, loading: decalsLoading } = useEventVisibility();
  const decalsOpen = !decalsLoading && isEventVisible(DECAL_EVENT_KEY) && !decalsAreClosed();

  const player = loading ? null : findPlayerBySlug(players, slug);
  usePlayerMeta(player);
  const hmbOn = currentTeam === 'youth' && !decalsLoading && isEventVisible(HMB_EVENT_KEY);
  const { forPlayer } = useHaveMyBackSupporters(hmbOn);

  if (loading) {
    return (
      <div className="min-h-screen bg-dark-steel px-4 py-20 text-center">
        <p className="animate-pulse text-ice-blue">Loading player…</p>
      </div>
    );
  }

  if (!player) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-dark-steel to-steel-gray px-4 py-20">
        <div className="mx-auto max-w-md text-center">
          <h1 className="font-sport text-4xl tracking-wide text-white">Player not found</h1>
          <p className="mt-3 text-lg text-ice-blue">
            We could not find that player. The link may be old or have a typo.
          </p>
          <a
            href="/#team"
            className="mt-8 inline-flex items-center gap-2 rounded-full bg-steel-blue px-6 py-3 font-bold text-white hover:bg-white hover:text-dark-steel transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <FaArrowLeft aria-hidden="true" /> See the whole roster
          </a>
        </div>
      </div>
    );
  }

  const fullName = `${player.first_name} ${player.last_name}`.trim();
  const ask = supporterAsk(player.first_name, supporters.players[player.id]);
  const bio = player.bio?.trim();
  const hmbOpen = hmbOn && !hmbIsClosed();
  const backers = hmbOn ? forPlayer(player.id) : [];
  const facts: Array<[string, string]> = [];
  if (player.age) facts.push(['Age', String(player.age)]);
  if (player.position) facts.push(['Position', player.position]);
  if (player.start_date) {
    facts.push(['Season', getTeamYearOrdinal(player.start_date)]);
    facts.push(['Joined', player.start_date.slice(0, 4)]);
  }

  return (
    <div className="min-h-screen bg-dark-steel">
      <section className="bg-gradient-to-b from-dark-steel to-steel-gray px-4 pb-10 pt-6">
        <div className="mx-auto max-w-3xl">
          <a
            href="/#team"
            className="inline-flex items-center gap-2 text-sm font-semibold text-ice-blue hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded"
          >
            <FaArrowLeft aria-hidden="true" /> Roster
          </a>

          <div className="mt-6 flex flex-col items-center gap-6 text-center sm:flex-row sm:items-center sm:text-left">
            <img
              src={getAvatarUrl(player.image_url, player.first_name, player.last_name, '#4682B4', 176)}
              alt={fullName}
              className="h-40 w-40 shrink-0 rounded-full border-4 border-white object-cover shadow-lg sm:h-44 sm:w-44"
            />
            <div className="min-w-0">
              <h1 className="font-sport text-5xl leading-none tracking-wide text-white break-words sm:text-6xl">
                {fullName}
              </h1>
              <p className="mt-3 flex flex-wrap items-center justify-center gap-2 text-lg text-ice-blue sm:justify-start">
                {hasNumber(player) && (
                  <span className="rounded-full bg-white/15 px-3 py-1 font-bold text-white">#{player.jersey_number}</span>
                )}
                {player.position && <span>{player.position}</span>}
                {player.tags?.map((tag) => (
                  <span key={tag} className="rounded-full bg-red-700 px-3 py-1 text-sm font-bold text-white">
                    {tag}
                  </span>
                ))}
              </p>
            </div>
          </div>

          <div className="mt-8">
            {hmbOpen ? (
              <a
                href={hmbPlayerLink(player.id)}
                className="inline-flex w-full items-center justify-center gap-3 rounded-full bg-yellow-400 px-8 py-4 text-xl font-bold text-black shadow-lg transition-colors hover:bg-yellow-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-white sm:w-auto"
              >
                <FaHeart aria-hidden="true" />
                Have {player.first_name}'s back to get to San Jose
              </a>
            ) : (
              <button
                type="button"
                onClick={() => openDonation(undefined, undefined, { name: fullName, team: currentTeam })}
                className="inline-flex w-full items-center justify-center gap-3 rounded-full bg-yellow-400 px-8 py-4 text-xl font-bold text-black shadow-lg transition-colors hover:bg-yellow-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-white sm:w-auto"
              >
                <FaHeart aria-hidden="true" />
                Donate in honor of {player.first_name}
              </button>
            )}
            <p className="mt-4 text-lg font-semibold leading-snug text-white">
              {ask.lead} {ask.ask && <span className="text-yellow-300">{ask.ask}</span>}
            </p>
            {ask.thanks && <p className="mt-1 text-sm text-ice-blue">{ask.thanks}</p>}
            {(hmbOpen || backers.length > 0) && (
              <div className="mt-5 rounded-lg bg-[#14267F] p-5 text-white">
                <h2 className="font-sport text-2xl tracking-wide">
                  {backers.length > 0 ? `Has ${player.first_name}'s back` : `Have ${player.first_name}'s back`}
                </h2>
                {backers.length > 0 ? (
                  <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/90">
                    {backers.map((b) => (
                      <li key={b.id}>{b.shirt_name}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-sm text-white/85">
                    Be the first name on the back of {player.first_name}'s Have My Back shirt.
                  </p>
                )}
                {hmbOpen && (
                  <a
                    href={hmbPlayerLink(player.id)}
                    className="mt-4 inline-flex items-center gap-2 rounded-full bg-yellow-400 px-5 py-2.5 text-sm font-bold text-dark-steel hover:bg-yellow-300"
                  >
                    <FaHeart aria-hidden="true" />
                    Add your name from $25
                  </a>
                )}
              </div>
            )}
            {decalsOpen && (
              <a
                href={decalLinkFor(fullName, player.jersey_number)}
                className="mt-5 inline-flex items-center gap-2 rounded-full border-2 border-white/80 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-white hover:text-black focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                Get {player.first_name}'s car decal · ${DECAL_PRICE}
              </a>
            )}
          </div>

          <ShareRow player={player} />
        </div>
      </section>

      <section className="px-4 py-10">
        <div className="mx-auto max-w-3xl rounded-2xl bg-white p-5 text-gray-900 sm:p-8">
          {facts.length > 0 && (
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm font-semibold text-gray-600">{label}</dt>
                  <dd className="text-lg font-bold text-dark-steel">{value}</dd>
                </div>
              ))}
            </dl>
          )}

          {bio && (
            <div className="mt-6">
              <h2 className="text-xl font-bold text-dark-steel">About {player.first_name}</h2>
              <p className="mt-2 whitespace-pre-line leading-relaxed text-gray-700">{bio}</p>
            </div>
          )}

          <div className="mt-6">
            <PlayerStatsSection playerId={player.id} />
          </div>
          <PlayerNotes firstName={player.first_name.trim()} notes={supporters.players[player.id]?.notes} />
        </div>
      </section>
    </div>
  );
}
