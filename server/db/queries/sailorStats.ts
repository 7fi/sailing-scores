import type { Division, FinishCode } from '../../../shared/scoring'
import type { SailorRef, SailorRival, TeamRef } from '../../../shared/types/api'
import { whoWasAhead } from '../../../shared/utils/headToHead'
import { regattaWind, type StatRace, type WindGroup } from '../../../shared/utils/sailorStats'
import { outcomeFor } from '../../../shared/utils/teamRacing'
import { query } from '../../utils/db'
import { parseTeamRef, teamRefJson } from './teamRef'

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

/** Every race a sailor was in the boat for and that has a result, in the order they were sailed, for the arithmetic in shared/utils/sailorStats.ts. Sail-offs aren't in a team's record, so not here either. */
export async function statRaces(sailorId: number): Promise<StatRace[]> {
  const [races, partners, wind] = await Promise.all([
    query<{
      race_id: number
      entry_id: number
      regatta_id: number
      regatta_slug: string
      regatta: string
      start_date: string
      kind: StatRace['kind']
      season: string
      role: 'skipper' | 'crew'
      division: Division | null
      boat_slug: string | null
      boat: string | null
      venue_slug: string | null
      venue: string | null
      opponent_slug: string | null
      opponent: string | null
      fleet: number
      place: number | null
      code: FinishCode | null
      points: number | null
      entry1_id: number | null
      entry2_id: number | null
      result: 'team1' | 'team2' | 'tie' | null
    }>(
      `SELECT rp.race_id, rp.entry_id, r.id AS regatta_id, r.slug AS regatta_slug, r.name AS regatta, r.start_date, ${RACING_KIND} AS kind, se.slug AS season, rp.role,
              IF(r.scoring = 'team' OR r.division_count = 1, NULL, ra.division) AS division,
              bc.slug AS boat_slug, bc.name AS boat, v.slug AS venue_slug, v.name AS venue, ot.slug AS opponent_slug, ot.school_name AS opponent,
              ${BOATS} AS fleet, ${placeOf('f')} AS place, f.code, f.points, tr.entry1_id, tr.entry2_id, tr.result
         FROM rp_entries rp
         JOIN races ra ON ra.id = rp.race_id
         JOIN regattas r ON r.id = ra.regatta_id
         JOIN seasons se ON se.id = r.season_id
         LEFT JOIN boat_classes bc ON bc.id = r.boat_class_id
         LEFT JOIN venues v ON v.id = r.venue_id
         LEFT JOIN finishes f ON f.race_id = rp.race_id AND f.entry_id = rp.entry_id
         LEFT JOIN team_races tr ON tr.regatta_id = r.id AND tr.number = ra.number
         LEFT JOIN team_rounds rd ON rd.id = tr.round_id
         LEFT JOIN entries oe ON oe.id = IF(tr.entry1_id = rp.entry_id, tr.entry2_id, tr.entry1_id)
         LEFT JOIN teams ot ON ot.id = oe.team_id
        WHERE rp.sailor_id = ? AND IF(r.scoring = 'team', tr.result IS NOT NULL AND rd.counted, f.id IS NOT NULL)
        ORDER BY r.start_date, r.id, ra.number, ra.division`,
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
    raceId: r.race_id,
    regattaId: r.regatta_id,
    regatta: { season: r.season, slug: r.regatta_slug, name: r.regatta, startDate: r.start_date },
    kind: r.kind,
    season: r.season,
    role: r.role,
    division: r.division,
    boat: r.boat_slug ? { slug: r.boat_slug, name: r.boat! } : null,
    venue: r.venue_slug ? { slug: r.venue_slug, name: r.venue! } : null,
    wind: wind.get(r.regatta_id) ?? null,
    partners: aboard.get(`${r.race_id} ${r.entry_id}`) ?? [],
    opponent: r.opponent_slug ? { slug: r.opponent_slug, name: r.opponent! } : null,
    fleet: r.fleet,
    place: r.place,
    code: r.code,
    points: r.points,
    outcome: r.kind === 'team' ? outcomeFor({ entryIds: [r.entry1_id!, r.entry2_id!], result: r.result }, r.entry_id) : null,
  }))
}

/** SQL: from a sailor's races (`a`) to everyone who did the same job in another team's boat in them (`b`). With combined scoring or in team racing, a boat of another division is in the same race. */
const SAME_RACE = `rp_entries a
       JOIN races ar ON ar.id = a.race_id
       JOIN regattas r ON r.id = ar.regatta_id
       JOIN races br ON br.regatta_id = r.id AND br.number = ar.number AND (br.id = ar.id OR r.scoring IN ('combined', 'team'))
       JOIN rp_entries b ON b.race_id = br.id AND b.role = a.role AND b.entry_id <> a.entry_id`

const RIVALS = 8
/** Fewer races than this aren't a rivalry. */
const LEAST_MET = 3

/** The sailors someone has raced most in the races given, and how often they were ahead of each. */
export async function sailorRivals(sailorId: number, races: StatRace[]): Promise<SailorRival[]> {
  if (!races.length) return []
  const byId = new Map(races.map((r) => [r.raceId, r]))
  const met = await query<{ id: number; slug: string; name: string; team: TeamRef | string | null }>(
    `SELECT s.id, s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name, IF(t.id IS NULL, NULL, ${teamRefJson('t')}) AS team
       FROM (SELECT b.sailor_id, COUNT(*) AS races FROM ${SAME_RACE} WHERE a.sailor_id = ? AND a.race_id IN (?) GROUP BY b.sailor_id ORDER BY races DESC, b.sailor_id LIMIT ?) most
       JOIN sailors s ON s.id = most.sailor_id
       LEFT JOIN teams t ON t.id = s.team_id`,
    // Some more than are shown, since races one of the two didn't start still have to come off.
    [sailorId, [...byId.keys()], RIVALS + 5],
  )
  if (!met.length) return []
  const theirs = await query<{ race_id: number; sailor_id: number; place: number | null; code: FinishCode | null }>(
    `SELECT a.race_id, b.sailor_id, ${placeOf('f')} AS place, f.code
       FROM ${SAME_RACE}
       LEFT JOIN finishes f ON f.race_id = b.race_id AND f.entry_id = b.entry_id
      WHERE a.sailor_id = ? AND a.race_id IN (?) AND b.sailor_id IN (?)`,
    [sailorId, [...byId.keys()], met.map((m) => m.id)],
  )
  const together = Map.groupBy(theirs, (r) => r.sailor_id)
  return met
    .map(({ id, slug, name, team }) => {
      const ahead = (together.get(id) ?? []).map((b) => {
        const a = byId.get(b.race_id)!
        return whoWasAhead({ kind: a.kind, a, b, outcome: a.outcome ?? null })
      })
      const times = (who: 'a' | 'b' | 'even') => ahead.filter((x) => x === who).length
      return { sailor: { slug, name, team: parseTeamRef(team) }, races: ahead.filter(Boolean).length, ahead: times('a'), behind: times('b'), even: times('even') }
    })
    .filter((r) => r.races >= LEAST_MET)
    .sort((x, y) => y.races - x.races || x.sailor.name.localeCompare(y.sailor.name))
    .slice(0, RIVALS)
}
