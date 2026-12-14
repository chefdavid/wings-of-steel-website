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

const CoachCardFront = ({ coach }: { coach: CoachWithTeams }) => {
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
