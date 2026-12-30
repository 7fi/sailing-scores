import type { RegattaStrength } from '../../../shared/types/api'
import { STRENGTH_TOP } from '../../../shared/utils/rankings'
import { query } from '../../utils/db'

/** Of the boats at a regatta, how many need a rated skipper before their average says something about it. */
const LEAST_KNOWN = 2 / 3
/** The rankings come out weekly while there's sailing. Ones much later than a regatta aren't about how good its sailors were then. */
const WEEKS_LATE = 3

/**
 * How strong each of a season's regattas was: the average rating of the skippers in its races, each race counting
 * once for every boat, strongest first. Ratings are those of the first rankings after it, the first that have everyone
 * who sailed it, or for a regatta since the latest rankings, those. So seasons before there were rankings have none,
 * nor do keelboat regattas and match racing, which the ratings leave out too (ratings/results.py).
 *
 * Crews aren't in it: their ratings are on another scale, and mostly say who they sail with and for.
 */
export async function regattaStrengths(seasonId: number): Promise<RegattaStrength[]> {
  const rows = await averageRatings('r.season_id = ?', seasonId)
  return rows.map((r, i) => ({ regattaId: r.regatta_id, rating: Math.round(r.rating), top: r.top, position: i + 1, of: rows.length }))
}

/** The ratings alone, of regattas from any season, by id. */
export async function strengthsOf(regattaIds: number[]): Promise<Map<number, number>> {
  if (!regattaIds.length) return new Map()
  return new Map((await averageRatings('r.id IN (?)', regattaIds)).map((r) => [r.regatta_id, Math.round(r.rating)]))
}

/** `which` picks the regattas, always a literal from here. */
function averageRatings(which: 'r.season_id = ?' | 'r.id IN (?)', value: number | number[]) {
  return query<{ regatta_id: number; rating: number; top: number }>(
    `WITH about AS (
       SELECT r.id, IF(r.singlehanded, 'singlehanded', 'skipper') AS role, r.entry_count * r.division_count AS boats,
              COALESCE((SELECT n.id FROM ranking_runs n WHERE n.day > r.end_date AND n.day <= r.end_date + INTERVAL ? WEEK ORDER BY n.day LIMIT 1),
                       (SELECT n.id FROM ranking_runs n WHERE n.day = (SELECT MAX(day) FROM ranking_runs) AND n.day <= r.end_date)) AS run_id
         FROM regattas r LEFT JOIN boat_classes b ON b.id = r.boat_class_id
        WHERE ${which} AND r.hidden_at IS NULL AND r.entry_count > 0 AND r.name NOT LIKE '%match rac%' AND COALESCE(b.crew_count, 1) < 2
     ), sailed AS (
       SELECT a.id, a.boats, a.run_id, a.role, rp.sailor_id, rp.entry_id, ra.division, COUNT(*) AS races
         FROM about a
         JOIN races ra ON ra.regatta_id = a.id
         JOIN rp_entries rp ON rp.race_id = ra.id AND rp.role = 'skipper'
        WHERE a.run_id IS NOT NULL
        GROUP BY a.id, a.boats, a.run_id, a.role, rp.sailor_id, rp.entry_id, ra.division
     )
     SELECT x.id AS regatta_id, SUM(k.rating * x.races) / SUM(x.races) AS rating, COUNT(DISTINCT IF(k.position <= ?, x.sailor_id, NULL)) AS top
       FROM sailed x
       JOIN sailor_rankings k ON k.run_id = x.run_id AND k.role = x.role AND k.sailor_id = x.sailor_id
      GROUP BY x.id
     HAVING COUNT(DISTINCT x.entry_id, x.division) >= MAX(x.boats) * ?
      ORDER BY rating DESC, x.id`,
    [WEEKS_LATE, value, STRENGTH_TOP, LEAST_KNOWN],
  )
}
