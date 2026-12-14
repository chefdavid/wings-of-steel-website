import { getAvatarUrl } from '../utils/avatar';
import { getTeamYearOrdinal } from '../utils/dateUtils';
import type { PlayerWithTeams } from '../types/database';

/**
 * Front face of a roster trading card ("Script, stacked" — chosen 2026-11-23).
 *
 * Every size inside is in `cqw`, so the card scales as one piece with the
 * width of `.player-card`, which is the container. Styles live in index.css
 * under "player trading card".
 */

const captainLetter = (tags?: string[]): string | null => {
  if (!tags?.length) return null;
  if (tags.some((t) => /assistant/i.test(t))) return 'A';
  if (tags.some((t) => /captain/i.test(t))) return 'C';
  return null;
};

// Alfa Slab One runs about 0.84em per capital. Shrink long surnames to fit
// the nameplate instead of clipping them ("JASTRZEMBSKI" is 12 letters).
const nameSize = (name: string, plateWidth: number) =>
  `${Math.min(11.5, plateWidth / Math.max(name.length, 1) / 0.84).toFixed(2)}cqw`;

const PlayerCardFront = ({ player, supporters = 0 }: { player: PlayerWithTeams; supporters?: number }) => {
  const hasNumber = !!player.jersey_number && player.jersey_number !== 0;
  const letter = captainLetter(player.tags);
  const bigName = player.last_name || player.first_name;
  const smallName = player.last_name ? player.first_name : '';
  const fullName = `${player.first_name} ${player.last_name}`.trim();

  return (
    <div className="pc-in">
      <div className="pc-photo">
        <img
          src={getAvatarUrl(player.image_url, player.first_name, player.last_name, '#14267F', 320)}
          alt={fullName}
          loading="lazy"
        />
      </div>
      <div className="pc-script" aria-hidden="true">
        Wings <span>of Steel</span>
      </div>
      {player.start_date && (
        <div className="pc-burst" aria-hidden="true">
          <span>
            {getTeamYearOrdinal(player.start_date)}
            <small>year</small>
          </span>
        </div>
      )}
      {!!supporters && (
        <span className="pc-fans" title={`${supporters} ${supporters === 1 ? 'supporter' : 'supporters'}`}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
          </svg>
          {supporters}
          <span className="sr-only"> {supporters === 1 ? 'supporter' : 'supporters'}</span>
        </span>
      )}
      {letter && (
        <span className="pc-tag" title={letter === 'C' ? 'Captain' : 'Assistant Captain'}>
          {letter}
        </span>
      )}
      <div className={`pc-plate ${hasNumber ? '' : 'pc-plate-wide'}`}>
        {smallName && <span className="pc-first">{smallName}</span>}
        <span className="pc-last" style={{ fontSize: nameSize(bigName, hasNumber ? 55 : 72) }}>
          {bigName}
        </span>
      </div>
      {hasNumber && <div className="pc-num">#{player.jersey_number}</div>}
    </div>
  );
};

export default PlayerCardFront;
