import type { TeamRace, TeamRaceResult, TeamRacing, TeamRotationRace } from '../../../shared/types/api'
import { query } from '../../utils/db'

interface RaceRow {
  number: number
  round_position: number
  entry1_id: number
  entry2_id: number
  result: TeamRaceResult | null
  places1: string | null
  places2: string | null
  codes1: string | null
  codes2: string | null
}

const RACE_SELECT = `SELECT x.number, tr.position AS round_position, x.entry1_id, x.entry2_id, x.result, x.places1, x.places2, x.codes1, x.codes2`
const RACE_FROM = `FROM team_races x JOIN team_rounds tr ON tr.id = x.round_id WHERE x.regatta_id = ? ORDER BY x.number`

/** Rounds in order. Their positions run from 0, so a race's `round_position` is an index into them. */
async function rounds(regattaId: number): Promise<TeamRacing['rounds']> {
  const rows = await query<{ name: string; counted: 0 | 1 }>('SELECT name, counted FROM team_rounds WHERE regatta_id = ? ORDER BY position', [regattaId])
  return rows.map((r) => ({ name: r.name, counted: !!r.counted }))
}

const toRace = (r: RaceRow): TeamRace => ({
  number: r.number,
  round: r.round_position,
  entryIds: [r.entry1_id, r.entry2_id],
  result: r.result,
  places: [r.places1, r.places2],
  codes: [r.codes1, r.codes2],
})

/** A team racing regatta's rounds, races and penalties. Its ranking is in standings(), and who sailed in regattaRp(). */
export async function teamRacing(regattaId: number): Promise<TeamRacing> {
  const [roundRows, races, penalties] = await Promise.all([
    rounds(regattaId),
    query<RaceRow>(`${RACE_SELECT} ${RACE_FROM}`, [regattaId]),
    query<{ entry_id: number; race: string; type: string; amount: string; comment: string | null }>(
      `SELECT p.entry_id, p.race, p.type, p.amount, p.comment
         FROM team_race_penalties p JOIN entries e ON e.id = p.entry_id
        WHERE e.regatta_id = ? ORDER BY p.id`,
      [regattaId],
    ),
  ])
  return {
    rounds: roundRows,
    races: races.map(toRace),
    penalties: penalties.map(({ entry_id, ...p }) => ({ entryId: entry_id, ...p })),
  }
}

/** The same rounds and races with the boats posted for them, for the Rotation page. */
export async function teamRotation(regattaId: number): Promise<{ rounds: TeamRacing['rounds']; races: TeamRotationRace[] }> {
  const [roundRows, races] = await Promise.all([
    rounds(regattaId),
    query<RaceRow & Pick<TeamRotationRace, 'flight' | 'boat' | 'boats'>>(`${RACE_SELECT}, x.flight, x.boat, x.boats ${RACE_FROM}`, [regattaId]),
  ])
  return { rounds: roundRows, races: races.map((r) => ({ ...toRace(r), flight: r.flight, boat: r.boat, boats: r.boats })) }
}
