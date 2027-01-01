/**
 * Row types for the tables in server/db/migrations. Keep in step with the DDL.
 * DECIMAL columns arrive as numbers and DATE columns as 'YYYY-MM-DD' strings (see config.ts).
 */
import type { Division } from '../../shared/scoring'
import type { HandOrder, SetPlace } from '../../shared/scoring/teamRanking'

export type { RegattaStatus, RegattaType } from '../../shared/types/api'
import type { RegattaStatus, RegattaType, Scoring } from '../../shared/types/api'

export interface SeasonRow {
  id: number
  slug: string
  name: string
  start_date: string
  end_date: string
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
  /** Its techscore key ("f26/oberg"); null for one created on this site. */
  source_key: string | null
  name: string
  start_date: string
  end_date: string
  venue_id: number | null
  boat_class_id: number | null
  scoring: Scoring
  division_count: number
  singlehanded: 0 | 1
  participant: 'coed' | 'women'
  type: RegattaType
  status: RegattaStatus
  entry_count: number
  races_counted: number
  created_by: string | null
  /** Made on this site, even if whoever made it has deleted their account. */
  made_here: 0 | 1
  finalized_at: string | null
  /** Team racing scored here: how many teams go on from it, and the orders and places set by hand. */
  qualifying_places: number | null
  tie_orders: HandOrder[] | null
  set_places: SetPlace[] | null
}

export interface RaceRow {
  id: number
  regatta_id: number
  division: Division
  number: number
  status: 'scheduled' | 'sailed' | 'abandoned'
  counted: 0 | 1
}
