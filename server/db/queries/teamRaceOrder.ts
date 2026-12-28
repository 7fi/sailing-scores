/** The order of a team racing regatta's rounds and races. Races are numbered through the regatta, and a number is what sailors go by. */
import { connExec, connQuery, type Conn } from '../../utils/db'

export interface RaceSlotRow {
  id: number
  round_id: number
  number: number
  entry1_id: number
  entry2_id: number
  result: string | null
  flight: number | null
  boats: unknown
}

/** Above any number in use, to move rows through while a unique key holds the numbers they're going to. */
const OUT_OF_THE_WAY = 30_000

export const raceSlots = (conn: Conn, regattaId: number) =>
  connQuery<RaceSlotRow>(
    conn,
    `SELECT x.id, x.round_id, x.number, x.entry1_id, x.entry2_id, x.result, x.flight, x.boats
       FROM team_races x JOIN team_rounds r ON r.id = x.round_id
      WHERE x.regatta_id = ? ORDER BY r.position, x.number`,
    [regattaId],
  )

/** Give races the numbers, flights and boats in `races`, which can swap theirs around. */
export async function moveRaces(conn: Conn, regattaId: number, races: RaceSlotRow[]) {
  if (!races.length) return
  await connExec(conn, 'UPDATE team_races SET number = number + ? WHERE id IN (?)', [OUT_OF_THE_WAY, races.map((r) => r.id)])
  await connExec(
    conn,
    `INSERT INTO team_races (id, regatta_id, round_id, number, entry1_id, entry2_id, flight, boats) VALUES ? AS new
     ON DUPLICATE KEY UPDATE number = new.number, flight = new.flight, boats = new.boats`,
    [races.map((r) => [r.id, regattaId, r.round_id, r.number, r.entry1_id, r.entry2_id, r.flight, r.boats && JSON.stringify(r.boats)])],
  )
}

/**
 * Number the races still to come in the order of their rounds, without gaps. Only those after the last one sailed:
 * numbers that have been on the water stay as they are.
 */
export async function renumber(conn: Conn, regattaId: number) {
  const races = await raceSlots(conn, regattaId)
  const last = Math.max(0, ...races.filter((r) => r.result).map((r) => r.number))
  const ahead = races.filter((r) => r.number > last)
  await moveRaces(conn, regattaId, ahead.map((r, i) => ({ ...r, number: last + 1 + i })).filter((r, i) => r.number !== ahead[i]!.number))
}

/** Put the rounds in this order. Their positions run from 0 without gaps. */
export async function placeRounds(conn: Conn, regattaId: number, roundIds: number[]) {
  if (!roundIds.length) return
  await connExec(conn, 'UPDATE team_rounds SET position = position + ? WHERE regatta_id = ?', [OUT_OF_THE_WAY, regattaId])
  await connExec(conn, 'UPDATE team_rounds SET position = FIELD(id, ?) - 1 WHERE regatta_id = ?', [roundIds, regattaId])
}
