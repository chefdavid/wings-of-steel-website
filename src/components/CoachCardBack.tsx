import { getTeamYearOrdinal } from '../utils/dateUtils';
import type { CoachWithTeams } from '../types/database';

/**
 * Back face of a coach's trading card. Same cream "Cardboard" back as
 * PlayerCardBack. A coach has no stat line, so the table lists achievements
 * and qualifications instead. Styles live in index.css under
 * "player trading card".
 */

/** The card has room for this many; the full list is on the profile. */
const MAX_ROWS = 3;

// Alfa Slab One runs about 0.84em per capital; size the name to its longest word.
const nameSize = (name: string) => {
  const longest = Math.max(...name.split(/\s+/).map((w) => w.length), 1);
  return `${Math.min(7.2, 78 / longest / 0.84).toFixed(2)}cqw`;
};

const CoachCardBack = ({ coach, supporters = 0 }: { coach: CoachWithTeams; supporters?: number }) => {
  const fullName = `${coach.first_name} ${coach.last_name}`.trim();
  const rows = (coach.achievements || []).filter(Boolean).slice(0, MAX_ROWS);
  const bio = coach.description?.trim();
  const bioLines = rows.length >= 3 ? 3 : 4;

  return (
    <div className="pb-in">
      <div className="pb-head">
        <div className="pb-name">
          <strong style={{ fontSize: nameSize(fullName) }}>{fullName}</strong>
          <span>{coach.role} &middot; Wings of Steel</span>
        </div>
      </div>

      <dl className="pb-facts pb-facts-2">
        <div>
          <dt>Season</dt>
          <dd>{coach.start_date ? getTeamYearOrdinal(coach.start_date) : '–'}</dd>
        </div>
        <div>
          <dt>Joined</dt>
          <dd>{coach.start_date ? coach.start_date.slice(0, 4) : '–'}</dd>
        </div>
      </dl>

      {rows.length > 0 && (
        <table className="pb-table pb-list">
          <thead>
            <tr>
              <th>Behind the bench</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                <td>{row}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* Clamped so a long bio never runs under the footer. */}
      {bio && (
        <p className="pb-bio" style={{ WebkitLineClamp: bioLines, lineClamp: bioLines }}>
          {bio}
        </p>
      )}

      <div className="pb-foot">
        <span className="pb-script">No child pays to play</span>
        <span className="pb-more">{supporters ? `Be supporter #${supporters + 1}` : 'Profile & donate'} &rsaquo;</span>
      </div>
    </div>
  );
};

export default CoachCardBack;
