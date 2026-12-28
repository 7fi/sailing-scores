import { query, queryOne } from '../../utils/db'
import type { SeasonRow } from '../types'

export function listSeasons() {
  return query<SeasonRow & { regatta_count: number }>(
    `SELECT s.id, s.slug, s.name, s.start_date, s.end_date, COUNT(r.id) AS regatta_count
       FROM seasons s LEFT JOIN regattas r ON r.season_id = s.id AND r.hidden_at IS NULL
      GROUP BY s.id
      ORDER BY s.start_date DESC`,
  )
}

export function findSeason(slug: string) {
  return queryOne<SeasonRow>('SELECT id, slug, name, start_date, end_date FROM seasons WHERE slug = ?', [slug])
}

/** The season in progress today, else the most recent one that has started. */
export function currentSeason() {
  return queryOne<SeasonRow>(
    `SELECT id, slug, name, start_date, end_date FROM seasons
      WHERE start_date <= CURRENT_DATE()
      ORDER BY (end_date >= CURRENT_DATE()) DESC, start_date DESC
      LIMIT 1`,
  )
}
