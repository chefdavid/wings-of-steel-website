export interface SiteSection {
  id: string;
  section_key: string;
  title?: string;
  content: Record<string, unknown>;
  updated_at: string;
}

export interface ContactInfo {
  type: 'parent' | 'guardian' | 'other' | 'self';
  name: string;
  phone: string;
  email: string;
  address: {
    street: string;
    city: string;
    state: string;
    zip: string;
  };
  relationship: string;
  primary: boolean;
}

export interface EmergencyContact {
  name: string;
  phone: string;
  relationship: string;
}

export interface MedicalInfo {
  allergies?: string[];
  medications?: string[];
  conditions?: string[];
  notes?: string;
}

export interface Player {
  id: string;
  name: string; // Keep for backwards compatibility
  first_name: string;
  last_name: string;
  age?: number; // Keep for backwards compatibility, calculated from birthdate
  birthdate: string; // ISO date string
  start_date: string; // ISO date string - when player joined team
  position: string;
  bio: string;
  /** Where they came from, free text: "Deptford, NJ". Admin-only, not on the public roster. */
  hometown?: string;
  /** Public Instagram handle, no @. Shown on the roster card. */
  instagram?: string | null;
  image_url?: string;
  jersey_number: number;
  tags?: string[];
  active?: boolean;
  contacts?: ContactInfo[];
  emergency_contact?: EmergencyContact;
  medical_info?: MedicalInfo;
  player_notes?: string; // Notes about player's disabilities, special needs, coaching notes, etc.
}

export interface Coach {
  id: string;
  name: string; // Keep for backwards compatibility
  first_name: string;
  last_name: string;
  role: string; // "Head Coach", "Assistant Coach", etc.
  description: string;
  experience?: string;
  achievements?: string[];
  image_url?: string;
  start_date: string; // ISO date string - when coach joined team
  contacts?: ContactInfo[];
  emergency_contact?: EmergencyContact;
  coach_notes?: string; // Notes about coach - certifications, specialties, etc.
  created_at: string;
  updated_at: string;
}

export interface PlayerTeamAssignment {
  id: string;
  player_id: string;
  team_type: 'youth' | 'adult';
  jersey_number?: number;
  position?: string;
  is_captain: boolean;
  created_at: string;
}

export interface CoachTeamAssignment {
  id: string;
  coach_id: string;
  team_type: 'youth' | 'adult';
  role?: string;
  is_head_coach: boolean;
  created_at: string;
}

export interface PlayerWithTeams extends Player {
  team_assignments: PlayerTeamAssignment[];
  // Current team context (for displaying team-specific info)
  current_team?: {
    team_type: 'youth' | 'adult';
    jersey_number?: number;
    position?: string;
    is_captain: boolean;
  };
}

export interface CoachWithTeams extends Coach {
  team_assignments: CoachTeamAssignment[];
  // Current team context
  current_team?: {
    team_type: 'youth' | 'adult';
    role?: string;
    is_head_coach: boolean;
  };
}

export interface Game {
  id: string;
  game_date: string;
  game_time: string;
  end_time?: string;
  opponent: string;
  location: string;
  home_away?: 'home' | 'away';
  game_type?: string;
  result?: string;
  /** Integer scores (migration 014). `result` is derived from these by trigger. */
  wings_score?: number | null;
  opponent_score?: number | null;
  notes?: string;
  /** Free-text season label. Prefer season_id. */
  season?: string;
  /** FK to public.seasons. Backfilled on every row. */
  season_id?: string | null;
  is_active?: boolean;
  // Legacy fields for backwards compatibility
  date?: string;
  home_game?: boolean;
  status?: "Scheduled" | "Cancelled" | "Complete";
}

export interface GamePhoto {
  url: string;
  caption?: string;
  order: number;
}

export interface KeyMoment {
  time: string;
  description: string;
}

export interface PlayerHighlight {
  player_name: string;
  achievement: string;
}

export interface GameHighlight {
  id: string;
  game_id: string | null;
  tournament_id?: string | null;
  is_featured: boolean;
  // Standalone game metadata (used when game_id is null)
  opponent?: string;
  game_date?: string;
  game_time?: string;
  game_location?: string;
  home_away?: 'home' | 'away';
  game_type?: string; // 'tournament' | 'exhibition' | 'scrimmage' | 'regular'
  // Content
  title?: string;
  summary?: string;
  final_score?: string;
  key_moments: KeyMoment[];
  player_highlights: PlayerHighlight[];
  photos: GamePhoto[];
  video_url?: string;
  featured_photo_url?: string;
  created_at: string;
  updated_at: string;
  created_by?: string;
  is_published: boolean;
}

export interface PressStory {
  id: string;
  slug: string;
  title: string;
  subtitle?: string;
  body: string;
  cover_photo_url?: string;
  photos: GamePhoto[];
  author?: string;
  published_at?: string;
  is_published: boolean;
  is_featured: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface Tournament {
  id: string;
  name: string;
  start_date?: string;
  end_date?: string;
  location?: string;
  description?: string;
  season?: string;
  created_at: string;
  updated_at: string;
}

export interface TournamentWithHighlights extends Tournament {
  highlights: GameHighlight[];
}

export interface GameWithHighlights extends Game {
  highlights?: GameHighlight;
}