/**
 * Store one team racing regatta from techscore, inside the caller's transaction. Teams, sailors and
 * venues are shared with fleet racing and written the same way (see write.ts); the ranking, rounds,
 * races and penalties are techscore's, and are replaced each time.
 */
import type { TeamPages, BuiltTeamRegatta } from './teamRegatta'
import { insert, teamIds, writeCrews, writeDetails, writeEntries, writeRaces, type Conn, type SyncedRegatta, type WriteResult } from './write'

export type SyncedTeamRegatta = Pick<SyncedRegatta, 'key' | 'season' | 'slug' | 'details' | 'status'> & { built: BuiltTeamRegatta }
export type { TeamPages }

const BOATS = ['A', 'B', 'C'] as const

export async function writeTeamRegatta(conn: Conn, r: SyncedTeamRegatta): Promise<WriteResult> {
  const { built } = r
  const newTeams: WriteResult['newTeams'] = []
  const { regattaId, created, season } = await writeDetails(conn, r, { scoring: 'team', division_count: BOATS.length })

  // Left from when techscore had it as fleet racing.
  for (const table of ['entry_division_results', 'posted_rotations', 'rotations']) await conn.query('DELETE FROM ?? WHERE regatta_id = ?', [table, regattaId])
  await conn.query('DELETE f FROM finishes f JOIN races x ON x.id = f.race_id WHERE x.regatta_id = ?', [regattaId])

  // Rounds, races and penalties hold entries by id, so they go first.
  await conn.query('DELETE FROM team_rounds WHERE regatta_id = ?', [regattaId])
  await conn.query('DELETE p FROM team_race_penalties p JOIN entries e ON e.id = p.entry_id WHERE e.regatta_id = ?', [regattaId])
  await conn.query('DELETE FROM entry_results WHERE regatta_id = ?', [regattaId])

  const sailed = built.races.filter((race) => race.result)
  // A race is three boats of each team; `races` has a row for each, for the sailors aboard.
  const boats = sailed.flatMap((race) => BOATS.map((division) => ({ division, number: race.number })))
  await conn.query('UPDATE regattas SET entry_count = ?, races_counted = ? WHERE id = ?', [built.entries.length, sailed.length, regattaId])
  if (!built.entries.length) {
    await writeEntries(conn, regattaId, new Map(), [])
    return { regattaId, created, newTeams, newSailors: 0, rotation: null }
  }

  const teams = await teamIds(conn, built.entries, newTeams)
  const entryIds = await writeEntries(conn, regattaId, teams, built.entries)
  const raceIds = await writeRaces(conn, regattaId, boats)
  if (built.results.length) {
    await conn.query('INSERT INTO entry_results (entry_id, regatta_id, position, tiebreak_note, wins, losses, ties, rank_group) VALUES ?', [
      built.results.map((x, i) => [entryIds[i], regattaId, x.place, x.tiebreak?.slice(0, 255) ?? null, x.wins, x.losses, x.ties, x.group]),
    ])
  }

  const roundIds: number[] = []
  for (const [position, round] of built.rounds.entries()) {
    roundIds.push(await insert(conn, 'INSERT INTO team_rounds (regatta_id, position, name, counted) VALUES (?, ?, ?, ?)', [regattaId, position, round.name, round.counted]))
  }
  if (built.races.length) {
    await conn.query(
      `INSERT INTO team_races (regatta_id, round_id, number, entry1_id, entry2_id, result, places1, places2, codes1, codes2, flight, boat, boats)
       VALUES ?`,
      [
        built.races.map((x) => [
          regattaId, roundIds[x.round], x.number, entryIds[x.entries[0]], entryIds[x.entries[1]], x.result,
          x.places[0]?.slice(0, 32) ?? null, x.places[1]?.slice(0, 32) ?? null, x.codes[0]?.slice(0, 64) ?? null, x.codes[1]?.slice(0, 64) ?? null,
          x.flight, x.boat?.slice(0, 64) ?? null, x.boats && JSON.stringify(x.boats),
        ]),
      ],
    )
  }
  if (built.penalties.length) {
    await conn.query('INSERT INTO team_race_penalties (entry_id, race, type, amount, comment) VALUES ?', [
      built.penalties.map((p) => [entryIds[p.entry], p.race.slice(0, 16), p.type.slice(0, 32), p.amount.slice(0, 64), p.comment?.slice(0, 500) ?? null]),
    ])
  }

  const counted = new Set(sailed.filter((race) => built.rounds[race.round]!.counted).map((race) => race.number))
  await conn.query('UPDATE races SET counted = number IN (?) WHERE regatta_id = ?', [counted.size ? [...counted] : [0], regattaId])
  const raceId = new Map(boats.map((b, i) => [`${b.division}${b.number}`, raceIds[i]!]))
  const newSailors = await writeCrews(
    conn,
    regattaId,
    season,
    built.rp.flatMap((x) => {
      const id = raceId.get(`${x.division}${built.races[x.race]!.number}`)
      return id ? [{ raceId: id, entryId: entryIds[x.entry]!, teamId: teams.get(built.entries[x.entry]!.teamLink)!, sailorKey: x.sailorKey, role: x.role }] : []
    }),
    built.sailors,
  )
  return { regattaId, created, newTeams, newSailors, rotation: null }
}
