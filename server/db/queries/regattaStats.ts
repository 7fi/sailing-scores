import type { EntrySailor, RegattaSummary } from '../../../shared/types/api'
import type { Helm } from '../../../shared/utils/regattaStats'
import { query, queryOne } from '../../utils/db'
import { entrySailorJson, parseEntrySailor } from './teamRef'

/** Older rankings than this aren't about the sailors as they were. */
const WEEKS_OLD = 10
/** Someone without a rating is taken for whoever steps into a team's empty seat: AVERAGE_SKIPPER and missing_skipper in ratings/settings.py. */
const STAND_IN = 1500 - 37

/**
 * How good everyone was thought to be before a regatta: the ratings of the last rankings before its first day, which
 * only know what had happened by then. The ratings leave keelboats and match racing out, so there are none for those.
 */
export async function ratingsBefore(regatta: RegattaSummary) {
  const rated = !/match rac/i.test(regatta.name) && !(await queryOne('SELECT 1 FROM regattas r JOIN boat_classes b ON b.id = r.boat_class_id WHERE r.id = ? AND b.crew_count > 1', [regatta.id]))
  const run = rated
    ? await queryOne<{ id: number; day: string }>('SELECT id, day FROM ranking_runs WHERE day <= ? AND day > ? - INTERVAL ? WEEK ORDER BY day DESC LIMIT 1', [regatta.startDate, regatta.startDate, WEEKS_OLD])
    : undefined
  const role = regatta.singlehanded ? 'singlehanded' : 'skipper'
  const [helms, standIns, teams, conferences] = await Promise.all([
    regatta.scoring === 'team'
      ? []
      : query<{ race_id: number; entry_id: number; sailor: EntrySailor | string; rating: number | null }>(
          `SELECT rp.race_id, rp.entry_id, ${entrySailorJson('s')} AS sailor, k.rating
             FROM rp_entries rp JOIN races ra ON ra.id = rp.race_id JOIN sailors s ON s.id = rp.sailor_id
             LEFT JOIN sailor_rankings k ON k.run_id = ? AND k.role = ? AND k.sailor_id = rp.sailor_id
            WHERE ra.regatta_id = ? AND rp.role = 'skipper'`,
          [run?.id ?? 0, role, regatta.id],
        ),
    query<{ entry_id: number; team_part: number }>(
      `SELECT e.id AS entry_id, AVG(k.team_part) AS team_part
         FROM entries e JOIN sailor_rankings k ON k.team_id = e.team_id AND k.run_id = ? AND k.role = ?
        WHERE e.regatta_id = ? GROUP BY e.id`,
      [run?.id ?? 0, role, regatta.id],
    ),
    query<{ entry_id: number; rating: number }>(
      `SELECT e.id AS entry_id, k.rating FROM entries e JOIN team_rankings k ON k.team_id = e.team_id AND k.run_id = ? AND k.list = ? WHERE e.regatta_id = ?`,
      [run?.id ?? 0, regatta.participant === 'women' ? 'women_team_racing' : 'open_team_racing', regatta.id],
    ),
    query<{ entry_id: number; conference: string }>(
      'SELECT e.id AS entry_id, c.abbreviation AS conference FROM entries e JOIN teams t ON t.id = e.team_id JOIN conferences c ON c.id = t.conference_id WHERE e.regatta_id = ?',
      [regatta.id],
    ),
  ])
  return {
    ratedOn: run?.day ?? null,
    helms: helms.map((h): Helm => ({ raceId: h.race_id, entryId: h.entry_id, sailor: parseEntrySailor(h.sailor)!, rating: h.rating })),
    standIns: new Map(standIns.map((s) => [s.entry_id, STAND_IN + s.team_part])),
    teams: new Map(teams.map((t) => [t.entry_id, t.rating])),
    conferences: new Map(conferences.map((c) => [c.entry_id, c.conference])),
  }
}
