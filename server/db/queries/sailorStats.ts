import type { Division, FinishCode } from '../../../shared/scoring'
import type { SailorRef } from '../../../shared/types/api'
import { regattaWind, type StatRace, type WindGroup } from '../../../shared/utils/sailorStats'
import { outcomeFor } from '../../../shared/utils/teamRacing'
import { query } from '../../utils/db'

/** SQL: how many boats sail a race of regatta `r`. In combined scoring every division races together. */
export const BOATS = "r.entry_count * IF(r.scoring = 'combined', r.division_count, 1)"

/**
 * SQL: the place a boat was scored in, given the alias of `finishes`. Null with a code, as techscore has it. The place
 * stored is the one it crossed the line in, before a penalty ahead moved it up.
 */
export const placeOf = (f: string) => `IF(${f}.code IS NULL, COALESCE(${f}.points, ${f}.place), NULL)`

/** SQL: which kind of racing regatta `r` is, as in shared/utils/sailorStats.ts. */
export const RACING_KIND = "CASE WHEN r.scoring = 'team' THEN 'team' WHEN r.singlehanded THEN 'singlehanded' ELSE 'fleet' END"

/** The wind of each regatta a sailor was at, where every one of its days is stored. */
async function windOf(sailorId: number): Promise<Map<number, WindGroup>> {
  const rows = await query<{ id: number; lightest: number; heaviest: number; average: number }>(
    `SELECT r.id, MIN(w.average) AS lightest, MAX(w.average) AS heaviest, AVG(w.average) AS average
       FROM (SELECT DISTINCT e.regatta_id FROM rp_entries rp JOIN entries e ON e.id = rp.entry_id WHERE rp.sailor_id = ?) sailed
       JOIN regattas r ON r.id = sailed.regatta_id
       JOIN venues v ON v.id = r.venue_id
       JOIN wind_days w ON w.latitude = v.latitude AND w.longitude = v.longitude AND w.day BETWEEN r.start_date AND r.end_date
      GROUP BY r.id
     HAVING COUNT(*) = DATEDIFF(MAX(r.end_date), MIN(r.start_date)) + 1`,
    [sailorId],
  )
  return new Map(rows.map((r) => [r.id, regattaWind(r)]))
}

/** Every race a sailor was in the boat for and that has a result, for the arithmetic in shared/utils/sailorStats.ts. Sail-offs aren't in a team's record, so not here either. */
export async function statRaces(sailorId: number): Promise<StatRace[]> {
  const [races, partners, wind] = await Promise.all([
    query<{
      race_id: number
      entry_id: number
      regatta_id: number
      kind: StatRace['kind']
      season: string
      role: 'skipper' | 'crew'
      division: Division | null
      venue_slug: string | null
      venue: string | null
      fleet: number
      place: number | null
      code: FinishCode | null
      points: number | null
      entry1_id: number | null
      entry2_id: number | null
      result: 'team1' | 'team2' | 'tie' | null
    }>(
      `SELECT rp.race_id, rp.entry_id, r.id AS regatta_id, ${RACING_KIND} AS kind, se.slug AS season, rp.role,
              IF(r.scoring = 'team' OR r.division_count = 1, NULL, ra.division) AS division,
              v.slug AS venue_slug, v.name AS venue, ${BOATS} AS fleet, ${placeOf('f')} AS place, f.code, f.points, tr.entry1_id, tr.entry2_id, tr.result
         FROM rp_entries rp
         JOIN races ra ON ra.id = rp.race_id
         JOIN regattas r ON r.id = ra.regatta_id
         JOIN seasons se ON se.id = r.season_id
         LEFT JOIN venues v ON v.id = r.venue_id
         LEFT JOIN finishes f ON f.race_id = rp.race_id AND f.entry_id = rp.entry_id
         LEFT JOIN team_races tr ON tr.regatta_id = r.id AND tr.number = ra.number
         LEFT JOIN team_rounds rd ON rd.id = tr.round_id
        WHERE rp.sailor_id = ? AND IF(r.scoring = 'team', tr.result IS NOT NULL AND rd.counted, f.id IS NOT NULL)`,
      [sailorId],
    ),
    query<SailorRef & { race_id: number; entry_id: number }>(
      `SELECT rp.race_id, rp.entry_id, s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name
         FROM rp_entries rp
         JOIN rp_entries other ON other.race_id = rp.race_id AND other.entry_id = rp.entry_id AND other.sailor_id <> rp.sailor_id
         JOIN sailors s ON s.id = other.sailor_id
        WHERE rp.sailor_id = ?`,
      [sailorId],
    ),
    windOf(sailorId),
  ])
  const aboard = Map.groupBy(partners, (p) => `${p.race_id} ${p.entry_id}`)
  return races.map((r) => ({
    regattaId: r.regatta_id,
    kind: r.kind,
    season: r.season,
    role: r.role,
    division: r.division,
    venue: r.venue_slug ? { slug: r.venue_slug, name: r.venue! } : null,
    wind: wind.get(r.regatta_id) ?? null,
    partners: aboard.get(`${r.race_id} ${r.entry_id}`) ?? [],
    fleet: r.fleet,
    place: r.place,
    code: r.code,
    points: r.points,
    outcome: r.kind === 'team' ? outcomeFor({ entryIds: [r.entry1_id!, r.entry2_id!], result: r.result }, r.entry_id) : null,
  }))
}
