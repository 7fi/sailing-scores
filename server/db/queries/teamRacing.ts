import type { TeamRaceInput } from '../../../shared/scoring/teamRace'
import type { ManageTeamRacing, RegattaRotation, TeamRace, TeamRaceResult, TeamRacing, TeamRotationRace } from '../../../shared/types/api'
import { query } from '../../utils/db'
import { loadTeamRanking } from '../recomputeTeam'
import type { RegattaRow } from '../types'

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
  note: string | null
}
type BoatsRow = Pick<TeamRotationRace, 'flight' | 'boat' | 'boats'>

const RACE_SELECT = `SELECT x.number, tr.position AS round_position, x.entry1_id, x.entry2_id, x.result, x.places1, x.places2, x.codes1, x.codes2, x.note`
const RACE_FROM = `FROM team_races x JOIN team_rounds tr ON tr.id = x.round_id WHERE x.regatta_id = ? ORDER BY x.number`

/** Rounds in order. Their positions run from 0, so a race's `round_position` is an index into them. */
async function rounds(regattaId: number): Promise<TeamRacing['rounds']> {
  const rows = await query<{ name: string; counted: 0 | 1; ended: 0 | 1 }>('SELECT name, counted, ended FROM team_rounds WHERE regatta_id = ? ORDER BY position', [regattaId])
  return rows.map((r) => ({ name: r.name, counted: !!r.counted, ended: !!r.ended }))
}

const toRace = (r: RaceRow): TeamRace => ({
  number: r.number,
  round: r.round_position,
  entryIds: [r.entry1_id, r.entry2_id],
  result: r.result,
  places: [r.places1, r.places2],
  codes: [r.codes1, r.codes2],
  note: r.note,
})
const toBoats = ({ flight, boat, boats }: BoatsRow) => ({ flight, boat, boats })

const penaltyRows = (regattaId: number) =>
  query<{ id: number; entry_id: number; race: string; type: string; amount: string; comment: string | null }>(
    `SELECT p.id, p.entry_id, p.race, p.type, p.amount, p.comment
       FROM team_race_penalties p JOIN entries e ON e.id = p.entry_id
      WHERE e.regatta_id = ? ORDER BY p.id`,
    [regattaId],
  )

/** A team racing regatta's rounds, races and penalties. Its ranking is in standings(), and who sailed in regattaRp(). */
export async function teamRacing(regattaId: number): Promise<TeamRacing> {
  const [roundRows, races, penalties] = await Promise.all([
    rounds(regattaId),
    query<RaceRow>(`${RACE_SELECT} ${RACE_FROM}`, [regattaId]),
    penaltyRows(regattaId),
  ])
  return {
    rounds: roundRows,
    races: races.map(toRace),
    penalties: penalties.map(({ entry_id, id: _id, ...p }) => ({ entryId: entry_id, ...p })),
  }
}

/** The same rounds and races with their boats, for the Rotation page. */
export async function teamRotation(regattaId: number): Promise<NonNullable<RegattaRotation['teamRacing']>> {
  const [roundRows, races, [regatta]] = await Promise.all([
    rounds(regattaId),
    query<RaceRow & BoatsRow>(`${RACE_SELECT}, x.flight, x.boat, x.boats ${RACE_FROM}`, [regattaId]),
    query<{ source_key: string | null }>('SELECT source_key FROM regattas WHERE id = ?', [regattaId]),
  ])
  return { rounds: roundRows, races: races.map((r) => ({ ...toRace(r), ...toBoats(r) })), fromTechscore: !!regatta?.source_key }
}

/** What the scorer needs on top of that: ids, what was entered for each race, and what the rules say about ties. */
export async function manageTeamRacing(row: RegattaRow): Promise<ManageTeamRacing> {
  const [roundRows, races, penalties, { ranking }] = await Promise.all([
    query<{ id: number; name: string; counted: 0 | 1; ended: 0 | 1; places_from: number | null }>(
      'SELECT id, name, counted, ended, places_from FROM team_rounds WHERE regatta_id = ? ORDER BY position',
      [row.id],
    ),
    query<RaceRow & BoatsRow & { id: number; entered: TeamRaceInput | null }>(
      `${RACE_SELECT}, x.flight, x.boat, x.boats, x.id, x.entered ${RACE_FROM}`,
      [row.id],
    ),
    penaltyRows(row.id),
    loadTeamRanking((statements) => Promise.all(statements.map(([sql, params]) => query(sql, params))), row.id),
  ])
  return {
    rounds: roundRows.map((r) => ({
      id: r.id, name: r.name, sailOff: !r.counted && !r.ended, counted: !!r.counted, ended: !!r.ended, placesFrom: r.places_from,
    })),
    races: races.map((r) => ({ ...toRace(r), ...toBoats(r), id: r.id, entered: r.entered })),
    penalties: penalties.map(({ entry_id, ...p }) => ({ entryId: entry_id, ...p })),
    ties: ranking.ties,
    minimum: ranking.minimum,
    qualifyingPlaces: row.qualifying_places,
    setPlaces: row.set_places ?? [],
  }
}
