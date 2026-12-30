/**
 * Utility functions for date and age calculations
 */

/**
 * Calculate age from birthdate
 * @param birthdate - ISO date string (YYYY-MM-DD)
 * @returns age in years
 */
export function calculateAge(birthdate: string | Date): number {
  const birth = typeof birthdate === 'string' ? new Date(birthdate) : birthdate;
  const today = new Date();
  
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  
  return Math.max(0, age); // Ensure no negative ages
}

/**
 * Format date for display
 * @param date - ISO date string or Date object
 * @param format - 'short' | 'long' | 'numeric'
 * @returns formatted date string
 */
export function formatDate(date: string | Date, format: 'short' | 'long' | 'numeric' = 'short'): string {
  const dateObj = parseLocalDate(date);
  
  if (isNaN(dateObj.getTime())) {
    return 'Invalid Date';
  }
  
  const optionsMap: Record<string, Intl.DateTimeFormatOptions> = {
    short: { month: 'short', day: 'numeric', year: 'numeric' },
    long: { month: 'long', day: 'numeric', year: 'numeric' },
    numeric: { month: '2-digit', day: '2-digit', year: 'numeric' }
  };
  
  const options = optionsMap[format];
  
  return dateObj.toLocaleDateString('en-US', options);
}

/**
 * Convert date to input format (YYYY-MM-DD)
 * @param date - Date object or ISO string
 * @returns string in YYYY-MM-DD format
 */
export function toInputDate(date: string | Date): string {
  const dateObj = typeof date === 'string' ? new Date(date) : date;
  
  if (isNaN(dateObj.getTime())) {
    return '';
  }
  
  return dateObj.toISOString().split('T')[0];
}

/**
 * Get age display string with birthdate
 * @param birthdate - ISO date string
 * @returns string like "15 years old (born Mar 15, 2008)"
 */
export function getAgeDisplay(birthdate: string): string {
  const age = calculateAge(birthdate);
  const formattedDate = formatDate(birthdate, 'short');
  return `${age} years old (born ${formattedDate})`;
}

/** Parse a date, reading YYYY-MM-DD as that calendar day rather than midnight UTC. */
function parseLocalDate(date: string | Date): Date {
  if (typeof date !== 'string') return date;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(date);
}

/** Year the season containing this date began. Seasons run Sept 1 - Aug 31. */
function seasonStartYear(date: Date): number {
  return date.getMonth() >= 8 ? date.getFullYear() : date.getFullYear() - 1;
}

/**
 * How many seasons someone has been with the team, counting the current one.
 * Joining partway through a season (say, in February) counts as that whole season.
 * An August start is sign-up for the season about to begin, not the one ending.
 * @param startDate - ISO date string (YYYY-MM-DD) when person joined team
 */
export function calculateSeasonsWithTeam(startDate: string | Date, today: Date = new Date()): number {
  const start = parseLocalDate(startDate);
  const firstSeason = start.getMonth() === 7 ? start.getFullYear() : seasonStartYear(start);
  return Math.max(1, seasonStartYear(today) - firstSeason + 1);
}

/** 1 -> "1st", 2 -> "2nd", 11 -> "11th", 21 -> "21st". */
function ordinal(n: number): string {
  const suffixes = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (suffixes[(v - 20) % 10] || suffixes[v] || suffixes[0]);
}

/**
 * Which season with the team this is, as an ordinal: "1st", "7th".
 * The season a player joins counts as their 1st.
 */
export function getTeamYearOrdinal(startDate: string): string {
  return ordinal(calculateSeasonsWithTeam(startDate));
}

/**
 * Get years with team display string
 * @param startDate - ISO date string when person joined team
 * @returns string like "1st year" or "7th year"
 */
export function getYearsWithTeamDisplay(startDate: string): string {
  return `${getTeamYearOrdinal(startDate)} year`;
}

/**
 * Get tenure display for detailed view
 * @param startDate - ISO date string when person joined team
 * @returns string like "3 seasons with team (since Sep 1, 2024)"
 */
export function getTenureDisplay(startDate: string): string {
  const seasons = calculateSeasonsWithTeam(startDate);
  const formattedDate = formatDate(startDate, 'short');

  return seasons === 1
    ? `1st season (since ${formattedDate})`
    : `${seasons} seasons with team (since ${formattedDate})`;
}
