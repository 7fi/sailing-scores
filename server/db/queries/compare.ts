import type { Division, FinishCode } from '../../../shared/scoring'
import type { Comparison } from '../../../shared/types/api'
import { headToHead, racesTogether, type HeadRace } from '../../../shared/utils/headToHead'
import { sailorStats, type RacingKind, type StatRace } from '../../../shared/utils/sailorStats'
import { outcomeFor } from '../../../shared/utils/teamRacing'
import { query } from '../../utils/db'
import type { FoundSailor } from './profiles'
import { BOATS, placeOf, RACING_KIND, statRaces } from './sailorStats'

/**
 * Every race both were in, in different boats. In combined scoring that's across divisions too, since they all
 * start together and are placed in one fleet. In team racing it's the same race for either team.
 */
async function racesOfBoth(a: number, b: number): Promise<(HeadRace & { sameSide: boolean })[]> {
  const rows = await query<{
    id: number
    season: string
    slug: string
    name: string
    start_date: string
    kind: RacingKind
    fleet: number
    a_role: 'skipper' | 'crew'
    b_role: 'skipper' | 'crew'
    a_division: Division | null
    b_division: Division | null
    a_place: number | null
    b_place: number | null
    a_code: FinishCode | null
    b_code: FinishCode | null
    a_points: number | null
    b_points: number | null
    a_entry: number
    b_entry: number
    entry1_id: number | null
    entry2_id: number | null
    result: 'team1' | 'team2' | 'tie' | null
  }>(
    `SELECT r.id, se.slug AS season, r.slug, r.name, r.start_date, ${RACING_KIND} AS kind, ${BOATS} AS fleet,
            a.role AS a_role, b.role AS b_role, a.entry_id AS a_entry, b.entry_id AS b_entry,
            IF(r.scoring = 'team' OR r.division_count = 1, NULL, ar.division) AS a_division,
            IF(r.scoring = 'team' OR r.division_count = 1, NULL, br.division) AS b_division,
            ${placeOf('af')} AS a_place, af.code AS a_code, af.points AS a_points, ${placeOf('bf')} AS b_place, bf.code AS b_code, bf.points AS b_points,
            tr.entry1_id, tr.entry2_id, tr.result
       FROM rp_entries a
       JOIN races ar ON ar.id = a.race_id
       JOIN regattas r ON r.id = ar.regatta_id
       JOIN seasons se ON se.id = r.season_id
       JOIN races br ON br.regatta_id = r.id AND br.number = ar.number AND (br.id = ar.id OR r.scoring IN ('combined', 'team'))
       JOIN rp_entries b ON b.race_id = br.id AND b.sailor_id = ?
       LEFT JOIN finishes af ON af.race_id = a.race_id AND af.entry_id = a.entry_id
       LEFT JOIN finishes bf ON bf.race_id = b.race_id AND bf.entry_id = b.entry_id
       LEFT JOIN team_races tr ON tr.regatta_id = r.id AND tr.number = ar.number
       LEFT JOIN team_rounds rd ON rd.id = tr.round_id
      WHERE a.sailor_id = ? AND NOT (a.race_id = b.race_id AND a.entry_id = b.entry_id)
        AND IF(r.scoring = 'team', tr.result IS NOT NULL AND rd.counted, af.id IS NOT NULL AND bf.id IS NOT NULL)`,
    [b, a],
  )
  return rows.map((r) => ({
    regatta: { id: r.id, season: r.season, slug: r.slug, name: r.name, startDate: r.start_date },
    kind: r.kind,
    fleet: r.fleet,
    a: { role: r.a_role, division: r.a_division, place: r.a_place, code: r.a_code, points: r.a_points },
    b: { role: r.b_role, division: r.b_division, place: r.b_place, code: r.b_code, points: r.b_points },
    outcome: r.kind === 'team' ? outcomeFor({ entryIds: [r.entry1_id!, r.entry2_id!], result: r.result }, r.a_entry) : null,
    sameSide: r.kind === 'team' && r.a_entry === r.b_entry,
  }))
}

/** Their stats in each kind of racing, without the breakdowns that would be long and rarely the same. */
const statsOf = (races: StatRace[]) =>
  sailorStats(races).kinds.map(({ kind }) => {
    const { total, by } = sailorStats(races, { racing: kind })
    const { boat: _boat, venue: _venue, partner: _partner, opponent: _opponent, ...rest } = by
    return { kind, total, by: rest }
  })

export async function compareSailors(a: FoundSailor, b: FoundSailor): Promise<Comparison> {
  const [aRaces, bRaces, both] = await Promise.all([statRaces(a.id), statRaces(b.id), racesOfBoth(a.id, b.id)])
  const about = ({ id: _id, ...sailor }: FoundSailor) => sailor
  return {
    a: { sailor: about(a), stats: statsOf(aRaces) },
    b: { sailor: about(b), stats: statsOf(bRaces) },
    ...headToHead(both.filter((r) => !r.sameSide)),
    together: racesTogether(aRaces, b.slug),
    sameSide: both.filter((r) => r.sameSide).length,
  }
}
