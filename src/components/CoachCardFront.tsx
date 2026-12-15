import { getAvatarUrl } from '../utils/avatar';
import { getTeamYearOrdinal } from '../utils/dateUtils';
import type { CoachWithTeams } from '../types/database';

/**
 * Front face of a coach's trading card. Same card as PlayerCardFront, so the
 * staff and the roster read as one set: a coach has no jersey number, so the
 * nameplate runs the full width and the role sits on a gold strip instead.
 * Styles live in index.css under "player trading card".
 */

// Alfa Slab One runs about 0.84em per capital. Shrink long surnames to fit.
const nameSize = (name: string) =>
  `${Math.min(11.5, 72 / Math.max(name.length, 1) / 0.84).toFixed(2)}cqw`;

const CoachCardFront = ({ coach, supporters = 0 }: { coach: CoachWithTeams; supporters?: number }) => {
  const bigName = coach.last_name || coach.first_name;
  const smallName = coach.last_name ? coach.first_name : '';
  const fullName = `${coach.first_name} ${coach.last_name}`.trim();

  return (
    <div className="pc-in">
      <div className="pc-photo">
        <img
          src={getAvatarUrl(coach.image_url, coach.first_name, coach.last_name, '#14267F', 320)}
          alt={fullName}
          loading="lazy"
        />
      </div>
      <div className="pc-script" aria-hidden="true">
        Wings <span>of Steel</span>
      </div>
      {coach.start_date && (
        <div className="pc-burst" aria-hidden="true">
          <span>
            {getTeamYearOrdinal(coach.start_date)}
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
      {coach.role && <span className="pc-role">{coach.role}</span>}
      <div className="pc-plate pc-plate-wide">
        {smallName && <span className="pc-first">{smallName}</span>}
        <span className="pc-last" style={{ fontSize: nameSize(bigName) }}>
          {bigName}
        </span>
      </div>
    </div>
  );
};

export default CoachCardFront;
