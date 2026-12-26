/**
 * Store one team racing regatta from techscore, inside the caller's transaction. Teams, sailors and
 * venues are shared with fleet racing and written the same way (see write.ts); the ranking, rounds,
 * races and penalties are techscore's, and are replaced each time.
 */
import type mysql from 'mysql2/promise'
import { together, type Statement } from '../statements'
import type { BuiltTeamRegatta, TeamPages } from './teamRegatta'
import { lookUp, teamIds, writeCrews, writeDetails, writeEntriesAndRaces, type SyncedRegatta, type WriteResult } from './write'

export type SyncedTeamRegatta = Pick<SyncedRegatta, 'key' | 'season' | 'slug' | 'details' | 'status'> & { built: BuiltTeamRegatta }
export type { TeamPages }

const BOATS = ['A', 'B', 'C'] as const

/** `conn` needs `multipleStatements`. */
export async function writeTeamRegatta(conn: mysql.Connection, r: SyncedTeamRegatta): Promise<WriteResult> {
  const run = together(conn)
  const { built } = r
  const newTeams: WriteResult['newTeams'] = []
  const found = await lookUp(run, r, built.entries, built.rp.map((x) => x.sailorKey))
  const { regattaId, created, season, stored } = await writeDetails(run, r, found, { scoring: 'team', division_count: BOATS.length })

  const sailed = built.races.filter((race) => race.result)
  // A race is three boats of each team; `races` has a row for each, for the sailors aboard.
  const boats = sailed.flatMap((race) => BOATS.map((division) => ({ division, number: race.number })))
  await run([
    // Left from when techscore had it as fleet racing.
    ...['entry_division_results', 'posted_rotations', 'rotations'].map((table): Statement => ['DELETE FROM ?? WHERE regatta_id = ?', [table, regattaId]]),
    ['DELETE f FROM finishes f JOIN races x ON x.id = f.race_id WHERE x.regatta_id = ?', [regattaId]],
    // Rounds, races and penalties hold entries by id, so they go first.
    ['DELETE FROM team_rounds WHERE regatta_id = ?', [regattaId]],
    ['DELETE p FROM team_race_penalties p JOIN entries e ON e.id = p.entry_id WHERE e.regatta_id = ?', [regattaId]],
    ['DELETE FROM entry_results WHERE regatta_id = ?', [regattaId]],
    ['UPDATE regattas SET entry_count = ?, races_counted = ? WHERE id = ?', [built.entries.length, sailed.length, regattaId]],
  ])
  if (!built.entries.length) {
    await writeEntriesAndRaces(run, regattaId, stored, new Map(), [], null)
    return { regattaId, created, newTeams, newSailors: 0, rotation: null }
  }

  const teams = await teamIds(run, found.teams, built.entries, newTeams)
  const { entryIds, raceIds } = await writeEntriesAndRaces(run, regattaId, stored, teams, built.entries, boats)
  const roundIds: number[] = []
  if (built.rounds.length) {
    const [, rounds] = (await run([
      ['INSERT INTO team_rounds (regatta_id, position, name, counted) VALUES ?', [built.rounds.map((round, i) => [regattaId, i, round.name, round.counted])]],
      ['SELECT id FROM team_rounds WHERE regatta_id = ? ORDER BY position', [regattaId]],
    ])) as [unknown, { id: number }[]]
    roundIds.push(...rounds.map((round) => round.id))
  }

  const raceId = new Map(boats.map((b, i) => [`${b.division}${b.number}`, raceIds[i]!]))
  const crews = await writeCrews(
    run,
    regattaId,
    season,
    found,
    built.rp.flatMap((x) => {
      const id = raceId.get(`${x.division}${built.races[x.race]!.number}`)
      return id ? [{ raceId: id, entryId: entryIds[x.entry]!, teamId: teams.get(built.entries[x.entry]!.teamLink)!, sailorKey: x.sailorKey, role: x.role }] : []
    }),
    built.sailors,
  )

  const results: Statement[] = []
  if (built.results.length) {
    results.push([
      'INSERT INTO entry_results (entry_id, regatta_id, position, tiebreak_note, wins, losses, ties, rank_group) VALUES ?',
      [built.results.map((x, i) => [entryIds[i], regattaId, x.place, x.tiebreak?.slice(0, 255) ?? null, x.wins, x.losses, x.ties, x.group])],
    ])
  }
  if (built.races.length) {
    results.push([
      `INSERT INTO team_races (regatta_id, round_id, number, entry1_id, entry2_id, result, places1, places2, codes1, codes2, flight, boat, boats)
       VALUES ?`,
      [
        built.races.map((x) => [
          regattaId, roundIds[x.round], x.number, entryIds[x.entries[0]], entryIds[x.entries[1]], x.result,
          x.places[0]?.slice(0, 32) ?? null, x.places[1]?.slice(0, 32) ?? null, x.codes[0]?.slice(0, 64) ?? null, x.codes[1]?.slice(0, 64) ?? null,
          x.flight, x.boat?.slice(0, 64) ?? null, x.boats && JSON.stringify(x.boats),
        ]),
      ],
    ])
  }
  if (built.penalties.length) {
    results.push([
      'INSERT INTO team_race_penalties (entry_id, race, type, amount, comment) VALUES ?',
      [built.penalties.map((p) => [entryIds[p.entry], p.race.slice(0, 16), p.type.slice(0, 32), p.amount.slice(0, 64), p.comment?.slice(0, 500) ?? null])],
    ])
  }
  const counted = new Set(sailed.filter((race) => built.rounds[race.round]!.counted).map((race) => race.number))
  results.push(["UPDATE races SET status = 'sailed', counted = number IN (?) WHERE regatta_id = ?", [counted.size ? [...counted] : [0], regattaId]])
  await run([...results, ...crews.statements])
  return { regattaId, created, newTeams, newSailors: crews.newSailors, rotation: null }
}
