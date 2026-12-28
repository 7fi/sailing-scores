/** Ranking a team racing regatta scored on this site, and writing what follows from its races. Copied ones have techscore's ranking. */
import type mysql from 'mysql2/promise'
import { scoreTeamRace, type TeamRaceInput } from '../../shared/scoring/teamRace'
import { rankTeams, type HandOrder, type SetPlace, type TeamRanking } from '../../shared/scoring/teamRanking'
import type { TeamRaceResult } from '../../shared/types/api'
import { recordChange } from '../../shared/utils/teamRacing'
import { oneByOne, type Runner, type Statement } from './statements'

interface LoadedRanking {
  entryIds: number[]
  roundIds: number[]
  races: { number: number; round: number; sailed: boolean }[]
  ranking: TeamRanking
}

export async function loadTeamRanking(run: Runner, regattaId: number): Promise<LoadedRanking> {
  const [[regatta], entries, rounds, races, penalties] = (await run([
    ['SELECT qualifying_places, tie_orders, set_places FROM regattas WHERE id = ?', [regattaId]],
    ['SELECT id FROM entries WHERE regatta_id = ? ORDER BY id', [regattaId]],
    ['SELECT id, counted, ended, places_from FROM team_rounds WHERE regatta_id = ? ORDER BY position', [regattaId]],
    ['SELECT number, round_id, entry1_id, entry2_id, result, entered FROM team_races WHERE regatta_id = ? ORDER BY number', [regattaId]],
    ['SELECT p.entry_id, p.amount FROM team_race_penalties p JOIN entries e ON e.id = p.entry_id WHERE e.regatta_id = ?', [regattaId]],
  ])) as [
    { qualifying_places: number | null; tie_orders: HandOrder[] | null; set_places: SetPlace[] | null }[],
    { id: number }[],
    { id: number; counted: 0 | 1; ended: 0 | 1; places_from: number | null }[],
    { number: number; round_id: number; entry1_id: number; entry2_id: number; result: TeamRaceResult | null; entered: TeamRaceInput | null }[],
    { entry_id: number; amount: string }[],
  ]
  const entryIds = entries.map((e) => e.id)
  const roundIds = rounds.map((r) => r.id)
  const index = new Map(roundIds.map((id, i) => [id, i]))
  const ranking = rankTeams({
    entryIds,
    rounds: rounds.map((r) => ({ sailOff: !r.counted && !r.ended, ended: !!r.ended, placesFrom: r.places_from })),
    races: races.map((r) => ({
      round: index.get(r.round_id)!,
      entryIds: [r.entry1_id, r.entry2_id],
      result: r.result,
      points: r.entered ? scoreTeamRace(r.entered).totals : [0, 0],
    })),
    changes: penalties.map((p) => ({ entryId: p.entry_id, ...recordChange(p.amount) })),
    qualifiers: regatta!.qualifying_places,
    handOrders: regatta!.tie_orders ?? [],
    setPlaces: regatta!.set_places ?? [],
  })
  return { entryIds, roundIds, races: races.map((r) => ({ number: r.number, round: index.get(r.round_id)!, sailed: !!r.result })), ranking }
}

/** Rank the teams and rewrite what's derived: which rounds and races count, entry_results, and the regatta's counts. */
export async function recomputeTeamRegatta(conn: Pick<mysql.Connection, 'query'>, regattaId: number, run: Runner = oneByOne(conn)): Promise<void> {
  const { entryIds, roundIds, races, ranking } = await loadTeamRanking(run, regattaId)
  const sailed = races.filter((r) => r.sailed)
  const countedRounds = roundIds.filter((_, i) => ranking.counted[i])
  const countedRaces = sailed.filter((r) => ranking.counted[r.round]).map((r) => r.number)

  const statements: Statement[] = [
    // Both start from nothing, so a list can be empty.
    ['UPDATE team_rounds SET counted = id IN (?) WHERE regatta_id = ?', [countedRounds.length ? countedRounds : [0], regattaId]],
    ['UPDATE races SET counted = number IN (?) WHERE regatta_id = ?', [countedRaces.length ? countedRaces : [0], regattaId]],
    // Left from when it was fleet racing: the format can change until there are races.
    ['DELETE FROM entry_division_results WHERE regatta_id = ?', [regattaId]],
    ['DELETE FROM entry_results WHERE regatta_id = ?', [regattaId]],
  ]
  if (ranking.teams.length) {
    statements.push([
      'INSERT INTO entry_results (entry_id, regatta_id, position, tiebreak_note, wins, losses, ties, rank_group) VALUES ?',
      [ranking.teams.map((t) => [t.entryId, regattaId, t.rank, t.tiebreakNote?.slice(0, 255) ?? null, t.record.wins, t.record.losses, t.record.ties, t.group])],
    ])
  }
  // Like techscore's, sail-offs and races of a round that doesn't count are among the races sailed.
  statements.push(['UPDATE regattas SET entry_count = ?, races_counted = ? WHERE id = ?', [entryIds.length, sailed.length, regattaId]])
  await run(statements)
}

/** When racing is over, so is every round with races left to sail. Sail-offs stay what they are. */
export async function finishTeamRounds(conn: Pick<mysql.Connection, 'query'>, regattaId: number): Promise<void> {
  await conn.query(
    `UPDATE team_rounds tr SET tr.ended = TRUE
      WHERE tr.regatta_id = ? AND tr.counted AND EXISTS(SELECT 1 FROM team_races x WHERE x.round_id = tr.id AND x.result IS NULL)`,
    [regattaId],
  )
  await recomputeTeamRegatta(conn, regattaId)
}
