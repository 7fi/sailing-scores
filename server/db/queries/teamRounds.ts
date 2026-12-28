/** Rounds and pairings of a team racing regatta scored here. Results are in teamScoring.ts. A race that's been sailed stays where it is. */
import { alternateSides, inFlights, roundRobin, type Pairing } from '../../../shared/scoring/teamSchedule'
import type { TeamRaceBoat } from '../../../shared/types/api'
import type { TeamRoundChanges, TeamRoundInput } from '../../../shared/validation/schemas'
import { connExec, connQuery, withTransaction, type Conn } from '../../utils/db'
import { fail } from '../../utils/http'
import { notFound } from '../../utils/params'
import { recomputeRegatta } from '../recompute'
import { lockTeamRegatta } from './manageRegattas'
import { entryIdsOf } from './scoring'
import { moveRaces, placeRounds, raceSlots, renumber } from './teamRaceOrder'

interface RoundRow {
  id: number
  counted: 0 | 1
  ended: 0 | 1
}

/** Lock the regatta and find one of its rounds. */
async function openRound(conn: Conn, regattaId: number, roundId: number) {
  await lockTeamRegatta(conn, regattaId)
  const [round] = await connQuery<RoundRow>(conn, 'SELECT id, counted, ended FROM team_rounds WHERE id = ? AND regatta_id = ?', [roundId, regattaId])
  if (!round) notFound('Round')
  return round
}

async function checkEntries(conn: Conn, regattaId: number, entryIds: number[]) {
  const entered = new Set(await entryIdsOf(conn, regattaId))
  if (!entryIds.every((id) => entered.has(id))) fail(422, 'That team is not in this regatta.')
}

interface NewRace {
  pair: Pairing
  flight: number | null
  boats: [TeamRaceBoat[], TeamRaceBoat[]] | null
}

/** Add races after all the others. They get their places in the order from renumber(). */
async function insertRaces(conn: Conn, regattaId: number, roundId: number, races: NewRace[]) {
  if (!races.length) return
  const [last] = await connQuery<{ n: number | null }>(conn, 'SELECT MAX(number) AS n FROM team_races WHERE regatta_id = ?', [regattaId])
  await connExec(conn, 'INSERT INTO team_races (regatta_id, round_id, number, entry1_id, entry2_id, flight, boats) VALUES ?', [
    races.map((r, i) => [regattaId, roundId, (last?.n ?? 0) + 1 + i, ...r.pair, r.flight, r.boats && JSON.stringify(r.boats)]),
  ])
}

/** A round robin's races. With boat sets they're in flights of as many races as there are pairs of sets, and each race in a flight has its own. */
function pairings({ entryIds, boatSets }: TeamRoundInput, before: Pairing[]): NewRace[] {
  const races = roundRobin([...new Set(entryIds)]).flat()
  if (!boatSets) return alternateSides(races, before).map((pair) => ({ pair, flight: null, boats: null }))
  const boats = (set: number) => boatSets[set]!.sails.map((sail) => ({ sail: sail || null, color: boatSets[set]!.color }))
  return inFlights(races, boatSets.length / 2).flatMap((flight, f) =>
    alternateSides(flight, before).map((pair, i) => ({ pair, flight: f + 1, boats: [boats(2 * i), boats(2 * i + 1)] as NewRace['boats'] })),
  )
}

export function addRound(regattaId: number, input: TeamRoundInput) {
  return withTransaction(async (conn) => {
    await lockTeamRegatta(conn, regattaId)
    await checkEntries(conn, regattaId, input.entryIds)
    const before = await raceSlots(conn, regattaId)
    const [last] = await connQuery<{ n: number | null }>(conn, 'SELECT MAX(position) AS n FROM team_rounds WHERE regatta_id = ?', [regattaId])
    const sailOff = input.kind === 'sail_off'
    const { insertId } = await connExec(conn, 'INSERT INTO team_rounds (regatta_id, position, name, counted, places_from) VALUES ?', [
      [[regattaId, last?.n == null ? 0 : last.n + 1, input.name, !sailOff, sailOff ? null : input.placesFrom]],
    ])
    if (input.kind !== 'races') await insertRaces(conn, regattaId, insertId, pairings(input, before.map((r) => [r.entry1_id, r.entry2_id])))
    await recomputeRegatta(conn, regattaId)
  })
}

/** Rename a round, say which places it's for, or end it with races left to sail (and take that back). */
export function updateRound(regattaId: number, roundId: number, { name, placesFrom, ended }: TeamRoundChanges) {
  return withTransaction(async (conn) => {
    const round = await openRound(conn, regattaId, roundId)
    const sailOff = !round.counted && !round.ended
    if (ended && !round.ended) {
      const [sailed] = await connQuery<{ n: number }>(conn, 'SELECT COUNT(*) AS n FROM team_races WHERE round_id = ? AND result IS NOT NULL', [roundId])
      if (sailOff) fail(409, "A sail-off can't end early. Delete the races that won't be sailed.")
      if (!sailed!.n) fail(409, 'No race of this round has been sailed. Delete it instead.')
    }
    // `counted` is worked out again below for a round that has ended. Otherwise it says whether this is a sail-off.
    await connExec(conn, 'UPDATE team_rounds SET name = ?, places_from = ?, ended = ?, counted = ? WHERE id = ?', [
      name, sailOff ? null : placesFrom, ended, !sailOff, roundId,
    ])
    await recomputeRegatta(conn, regattaId)
  })
}

export function deleteRound(regattaId: number, roundId: number) {
  return withTransaction(async (conn) => {
    await openRound(conn, regattaId, roundId)
    const [sailed] = await connQuery<{ n: number }>(conn, 'SELECT COUNT(*) AS n FROM team_races WHERE round_id = ? AND result IS NOT NULL', [roundId])
    if (sailed!.n) fail(409, 'Races of this round have been sailed. Clear their results first.')
    await connExec(conn, 'DELETE FROM team_rounds WHERE id = ?', [roundId])
    const left = await connQuery<{ id: number }>(conn, 'SELECT id FROM team_rounds WHERE regatta_id = ? ORDER BY position', [regattaId])
    await placeRounds(conn, regattaId, left.map((r) => r.id))
    await renumber(conn, regattaId)
    await recomputeRegatta(conn, regattaId)
  })
}

/** Move a round that hasn't started one place up or down, past another that hasn't. */
export function moveRound(regattaId: number, roundId: number, by: 1 | -1) {
  return withTransaction(async (conn) => {
    await openRound(conn, regattaId, roundId)
    const rounds = await connQuery<{ id: number; started: 0 | 1 }>(
      conn,
      `SELECT tr.id, EXISTS(SELECT 1 FROM team_races x WHERE x.round_id = tr.id AND x.result IS NOT NULL) AS started
         FROM team_rounds tr WHERE tr.regatta_id = ? ORDER BY tr.position`,
      [regattaId],
    )
    const from = rounds.findIndex((r) => r.id === roundId)
    const other = rounds[from + by]
    if (!other) return
    if (rounds[from]!.started || other.started) fail(409, "A round that has started can't change places.")
    const order = rounds.map((r) => r.id)
    ;[order[from], order[from + by]] = [other.id, roundId]
    await placeRounds(conn, regattaId, order)
    await renumber(conn, regattaId)
    await recomputeRegatta(conn, regattaId)
  })
}

/** Add one race at the end of a round. In a round with boats it's a flight of its own, in the first two sets. */
export function addRace(regattaId: number, roundId: number, entryIds: Pairing) {
  return withTransaction(async (conn) => {
    const round = await openRound(conn, regattaId, roundId)
    if (round.ended) fail(409, 'This round is over. Resume it to add a race.')
    if (entryIds[0] === entryIds[1]) fail(422, 'Choose two different teams.')
    await checkEntries(conn, regattaId, entryIds)
    const inRound = (await raceSlots(conn, regattaId)).filter((r) => r.round_id === roundId)
    const flights = inRound.flatMap((r) => r.flight ?? [])
    await insertRaces(conn, regattaId, roundId, [
      { pair: entryIds, flight: flights.length ? Math.max(...flights) + 1 : null, boats: (inRound.find((r) => r.boats)?.boats as NewRace['boats']) ?? null },
    ])
    await renumber(conn, regattaId)
    await recomputeRegatta(conn, regattaId)
  })
}

/** Lock the regatta and find one of its races. */
export async function openRace(conn: Conn, regattaId: number, raceId: number) {
  await lockTeamRegatta(conn, regattaId)
  const race = (await raceSlots(conn, regattaId)).find((r) => r.id === raceId)
  if (!race) notFound('Race')
  return race
}

export function deleteTeamRace(regattaId: number, raceId: number) {
  return withTransaction(async (conn) => {
    const race = await openRace(conn, regattaId, raceId)
    if (race.result) fail(409, 'This race has been sailed. Clear its result first.')
    await connExec(conn, 'DELETE FROM team_races WHERE id = ?', [raceId])
    await renumber(conn, regattaId)
    await recomputeRegatta(conn, regattaId)
  })
}

/** Put a round's races that haven't been sailed in this order. The numbers, flights and boats stay where they are, and the teams move. */
export function orderRaces(regattaId: number, roundId: number, raceIds: number[]) {
  return withTransaction(async (conn) => {
    await openRound(conn, regattaId, roundId)
    const slots = (await raceSlots(conn, regattaId)).filter((r) => r.round_id === roundId && !r.result)
    const byId = new Map(slots.map((r) => [r.id, r]))
    if (raceIds.length !== slots.length || new Set(raceIds).size !== slots.length || !raceIds.every((id) => byId.has(id))) {
      fail(409, "The races have changed since you opened the page. Reload it and try again.")
    }
    await moveRaces(conn, regattaId, slots.map(({ number, flight, boats }, i) => ({ ...byId.get(raceIds[i]!)!, number, flight, boats })))
    await recomputeRegatta(conn, regattaId)
  })
}
