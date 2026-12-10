/**
 * Row types for the tables in server/db/migrations. Keep in step with the DDL.
 * DECIMAL columns arrive as numbers and DATE columns as 'YYYY-MM-DD' strings (see config.ts).
 */
import type { Division, FinishCode } from '../../shared/scoring'

export type { RegattaStatus, RegattaType } from '../../shared/types/api'
import type { RegattaStatus, RegattaType } from '../../shared/types/api'

export interface SeasonRow {
  id: number
  slug: string
  name: string
  start_date: string
  end_date: string
}

export interface ConferenceRow {
  id: number
  slug: string
  abbreviation: string
  name: string
}

export interface VenueRow {
  id: number
  slug: string
  name: string
  address: string | null
  city: string | null
  state: string | null
  latitude: number | null
  longitude: number | null
  /** Open-Meteo geocoding (GeoNames) id of the venue's town. */
  place_id: number | null
}

export interface BoatClassRow {
  id: number
  slug: string
  name: string
  crew_count: number
}

export interface TeamRow {
  id: number
  slug: string
  school_name: string
  nickname: string
  conference_id: number | null
  city: string | null
  state: string | null
}

export interface SailorRow {
  id: number
  slug: string
  first_name: string
  last_name: string
  grad_year: number | null
  gender: 'M' | 'F' | 'X' | null
  team_id: number | null
  user_id: string | null
}

export interface RegattaRow {
  id: number
  season_id: number
  slug: string
  name: string
  start_date: string
  end_date: string
  venue_id: number | null
  boat_class_id: number | null
  scoring: 'standard' | 'combined'
  division_count: number
  participant: 'coed' | 'women'
  type: RegattaType
  status: RegattaStatus
  entry_count: number
  races_counted: number
  created_by: string | null
  finalized_at: string | null
}

export interface EntryRow {
  id: number
  regatta_id: number
  team_id: number
  name: string
}

export interface RaceRow {
  id: number
  regatta_id: number
  division: Division
  number: number
  status: 'scheduled' | 'sailed' | 'abandoned'
  counted: 0 | 1
}

export interface FinishRow {
  id: number
  race_id: number
  entry_id: number
  place: number | null
  code: FinishCode | null
  assigned_points: number | null
  points: number | null
  explanation: string | null
}

export interface TeamPenaltyRow {
  id: number
  entry_id: number
  division: Division
  type: 'MRP' | 'PFD' | 'LOP' | 'GDQ' | 'OTHER'
  points: number
  comment: string | null
}

export interface RpEntryRow {
  id: number
  race_id: number
  entry_id: number
  sailor_id: number
  role: 'skipper' | 'crew'
}
