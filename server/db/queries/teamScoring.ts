/**
 * Results of team races, penalties on a team's record, ties, and places set by hand, for a regatta scored here. Each write locks the
 * regatta, refuses if it's final, and ranks the teams again in the same transaction.
 */
import { codesText, placesText, racePenalties, scoreTeamRace, type TeamRaceInput } from '../../../shared/scoring/teamRace'
import { PLACES_CLASH, placesFit, type HandOrder } from '../../../shared/scoring/teamRanking'
import { recordChange, recordChangeText } from '../../../shared/utils/teamRacing'
import type { SetPlacesInput, TeamPenaltyInput, TieOrderInput } from '../../../shared/validation/schemas'
import { validateTeamRace } from '../../../shared/validation/teamRace'
import { connExec, connQuery, withTransaction, type Conn } from '../../utils/db'
import { fail, rejectIf } from '../../utils/http'
import { notFound } from '../../utils/params'
import { recomputeRegatta } from '../recompute'
import { lockTeamRegatta } from './manageRegattas'
import { entryIdsOf, syncStatus } from './scoring'
import { renumber } from './teamRaceOrder'
import { openRace } from './teamRounds'

interface PenaltyRow {
  id: number
  race: string
  amount: string
}
const isOnRecord = (p: PenaltyRow) => {
  const { wins, losses } = recordChange(p.amount)
  return !!(wins || losses)
}
const penaltiesOf = (conn: Conn, regattaId: number) =>
  connQuery<PenaltyRow>(conn, 'SELECT p.id, p.race, p.amount FROM team_race_penalties p JOIN entries e ON e.id = p.entry_id WHERE e.regatta_id = ?', [regattaId])

/** Take away the penalties on boats in a race: they come from its result. Ones on a team's record are entered apart. */
async function clearRacePenalties(conn: Conn, regattaId: number, number: number) {
  const ids = (await penaltiesOf(conn, regattaId)).filter((p) => p.race === String(number) && !isOnRecord(p)).map((p) => p.id)
  if (ids.length) await connExec(conn, 'DELETE FROM team_race_penalties WHERE id IN (?)', [ids])
}

/** Save a race's result, replacing what was there. Who won, the places and the penalties are worked out from what was entered. */
export function saveTeamRace(regattaId: number, raceId: number, input: TeamRaceInput) {
  return withTransaction(async (conn) => {
    const { number, entry1_id, entry2_id } = await openRace(conn, regattaId, raceId)
    rejectIf(validateTeamRace(input))
    const scored = scoreTeamRace(input)
    await connExec(
      conn,
      `UPDATE team_races SET result = ?, places1 = ?, places2 = ?, codes1 = ?, codes2 = ?, entered = ?, note = ? WHERE id = ?`,
      [scored.result, ...scored.boats.map(placesText), ...scored.boats.map(codesText), JSON.stringify(input), input.note || null, raceId],
    )
    // The three boats of each team, for who sailed them. They stay if the race was scored before, with their crews.
    await connExec(
      conn,
      `INSERT INTO races (regatta_id, division, number, status) VALUES ? ON DUPLICATE KEY UPDATE status = 'sailed'`,
      [['A', 'B', 'C'].map((boat) => [regattaId, boat, number, 'sailed'])],
    )
    await clearRacePenalties(conn, regattaId, number)
    const penalties = racePenalties(scored, input)
    if (penalties.length) {
      await connExec(conn, 'INSERT INTO team_race_penalties (entry_id, race, type, amount) VALUES ?', [
        penalties.map((p) => [p.side === 0 ? entry1_id : entry2_id, String(number), p.type, p.amount]),
      ])
    }
    await recomputeRegatta(conn, regattaId)
    await syncStatus(conn, regattaId)
  })
}

/** Back to not sailed, without the crews entered for it. */
export function clearTeamRace(regattaId: number, raceId: number) {
  return withTransaction(async (conn) => {
    const { number } = await openRace(conn, regattaId, raceId)
    if ((await penaltiesOf(conn, regattaId)).some((p) => p.race === String(number) && isOnRecord(p))) {
      fail(409, `A team has a penalty on its record from race ${number}. Remove that first.`)
    }
    await connExec(
      conn,
      `UPDATE team_races SET result = NULL, places1 = NULL, places2 = NULL, codes1 = NULL, codes2 = NULL, entered = NULL, note = NULL WHERE id = ?`,
      [raceId],
    )
    await connExec(conn, 'DELETE FROM races WHERE regatta_id = ? AND number = ?', [regattaId, number])
    await clearRacePenalties(conn, regattaId, number)
    await renumber(conn, regattaId)
    await recomputeRegatta(conn, regattaId)
    await syncStatus(conn, regattaId)
  })
}

// ---------------------------------------------------------------- penalties on a record

export function addTeamPenalty(regattaId: number, input: TeamPenaltyInput) {
  return withTransaction(async (conn) => {
    await lockTeamRegatta(conn, regattaId)
    if (!(await entryIdsOf(conn, regattaId)).includes(input.entryId)) fail(422, 'That team is not in this regatta.')
    if (input.race != null) {
      const [race] = await connQuery(
        conn,
        'SELECT 1 FROM team_races WHERE regatta_id = ? AND number = ? AND result IS NOT NULL AND ? IN (entry1_id, entry2_id)',
        [regattaId, input.race, input.entryId],
      )
      if (!race) fail(422, `That team hasn't sailed race ${input.race}.`)
    }
    await connExec(conn, 'INSERT INTO team_race_penalties (entry_id, race, type, amount, comment) VALUES (?, ?, ?, ?, ?)', [
      input.entryId, input.race == null ? 'All' : String(input.race), input.type, recordChangeText(input.winsOff, input.lossesAdded), input.comment || null,
    ])
    await recomputeRegatta(conn, regattaId)
  })
}

export function removeTeamPenalty(regattaId: number, penaltyId: number) {
  return withTransaction(async (conn) => {
    await lockTeamRegatta(conn, regattaId)
    const penalty = (await penaltiesOf(conn, regattaId)).find((p) => p.id === penaltyId)
    if (!penalty) notFound('Penalty')
    if (!isOnRecord(penalty)) fail(409, `This penalty is part of race ${penalty.race}. Change it there.`)
    await connExec(conn, 'DELETE FROM team_race_penalties WHERE id = ?', [penaltyId])
    await recomputeRegatta(conn, regattaId)
  })
}

// ---------------------------------------------------------------- ties and places

export function setQualifyingPlaces(regattaId: number, places: number | null) {
  return withTransaction(async (conn) => {
    await lockTeamRegatta(conn, regattaId)
    await connExec(conn, 'UPDATE regattas SET qualifying_places = ? WHERE id = ?', [places, regattaId])
    await recomputeRegatta(conn, regattaId)
  })
}

async function checkEachOnce(conn: Conn, regattaId: number, entryIds: number[]) {
  const entered = await entryIdsOf(conn, regattaId)
  if (new Set(entryIds).size !== entryIds.length || !entryIds.every((id) => entered.includes(id))) fail(422, 'Choose teams of this regatta, each once.')
  return entered
}

const sameTeams = (a: number[], b: number[]) => a.length === b.length && a.every((id) => b.includes(id))

/** Set the order of tied teams by hand, or take it back. It only counts while exactly these teams are tied. */
export function setTieOrder(regattaId: number, { entryIds, note, remove }: TieOrderInput) {
  return withTransaction(async (conn) => {
    const row = await lockTeamRegatta(conn, regattaId)
    await checkEachOnce(conn, regattaId, entryIds)
    const orders: HandOrder[] = (row.tie_orders ?? []).filter((o) => !sameTeams(o.entryIds, entryIds))
    if (!remove) orders.push({ entryIds, note: note || null })
    await connExec(conn, 'UPDATE regattas SET tie_orders = ? WHERE id = ?', [orders.length ? JSON.stringify(orders) : null, regattaId])
    await recomputeRegatta(conn, regattaId)
  })
}

/** Give teams places whatever the rules say, in place of any set before. With none, it's back to the rules. */
export function setPlaces(regattaId: number, { places }: SetPlacesInput) {
  return withTransaction(async (conn) => {
    await lockTeamRegatta(conn, regattaId)
    const entered = await checkEachOnce(conn, regattaId, places.map((p) => p.entryId))
    if (!placesFit(places, entered.length)) fail(422, PLACES_CLASH)
    await connExec(conn, 'UPDATE regattas SET set_places = ? WHERE id = ?', [places.length ? JSON.stringify(places) : null, regattaId])
    await recomputeRegatta(conn, regattaId)
  })
}
