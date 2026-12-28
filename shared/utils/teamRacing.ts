/** Counting and wording for team racing, where teams are ranked by the races they won. */
import type { TeamRace, TeamRacing, TeamRecord } from '../types/api'

export type Outcome = 'win' | 'loss' | 'tie'

/** How a race went for one of its teams; null if it hasn't been sailed. */
export function outcomeFor(race: Pick<TeamRace, 'entryIds' | 'result'>, entryId: number): Outcome | null {
  if (!race.result || race.result === 'tie') return race.result
  return (race.result === 'team1') === (race.entryIds[0] === entryId) ? 'win' : 'loss'
}

/** Which of a race's two teams an entry is (0 or 1); -1 if it isn't in the race. */
export const sideOf = (race: Pick<TeamRace, 'entryIds'>, entryId: number) => race.entryIds.indexOf(entryId)

export const opponentOf = (race: Pick<TeamRace, 'entryIds'>, entryId: number) => race.entryIds[sideOf(race, entryId) ? 0 : 1]

/** A team's wins, losses and ties in some races. Ones it isn't in are left out. */
export function tally(races: Pick<TeamRace, 'entryIds' | 'result'>[], entryId: number): TeamRecord {
  const count = (o: Outcome) => races.filter((r) => sideOf(r, entryId) >= 0 && outcomeFor(r, entryId) === o).length
  return { wins: count('win'), losses: count('loss'), ties: count('tie') }
}

export const addRecords = (records: TeamRecord[]): TeamRecord =>
  records.reduce((a, b) => ({ wins: a.wins + b.wins, losses: a.losses + b.losses, ties: a.ties + b.ties }), { wins: 0, losses: 0, ties: 0 })

/** Races that are in the teams' records: all but sail-offs. */
export const countedRaces = (t: Pick<TeamRacing, 'rounds' | 'races'>) => t.races.filter((r) => t.rounds[r.round]!.counted)

const number = (n: number) => String(Math.round(n * 100) / 100).replace('-', '−')

/** "11–1", with ties only if there are any: "11–1–1" */
export const recordText = (r: TeamRecord) => [r.wins, r.losses, ...(r.ties ? [r.ties] : [])].map(number).join('–')

/** The share of races won, as techscore counts it (a tie isn't a win), from 0 to 1; null with no races. */
export function winShare(r: TeamRecord): number | null {
  const races = r.wins + r.losses + r.ties
  return races > 0 ? r.wins / races : null
}

/** "91.7%" */
export const winPercent = (r: TeamRecord) => {
  const share = winShare(r)
  return share == null ? '' : `${(share * 100).toFixed(1).replace('-', '−')}%`
}

/** What a penalty on a team's record changes: "-2 wins, +2 losses". Nothing for one in a race ("8 points"). */
export function recordChange(amount: string): Pick<TeamRecord, 'wins' | 'losses'> {
  const of = (what: string) => Number(new RegExp(`([+-]?\\d*\\.?\\d+)\\s+${what}`, 'i').exec(amount)?.[1] ?? 0)
  return { wins: of('win'), losses: of('loss') }
}

/** The same the other way round, for wins taken off and losses added. */
export const recordChangeText = (winsOff: number, lossesAdded: number) =>
  [winsOff ? `-${winsOff} wins` : '', lossesAdded ? `+${lossesAdded} losses` : ''].filter(Boolean).join(', ')

/** Why a round isn't in the teams' records; null if it is. */
export const notCountedBecause = (round: TeamRacing['rounds'][number]) =>
  round.counted ? null : round.ended ? 'not finished, so not in the records' : 'sail-off, not in the records'
