import type { RpRow, SailorResult, StandingRow, TeamRace, TeamRacing } from '~~/shared/types/api'
import type { TeamTie } from '~~/shared/scoring/teamRanking'
import { ordinal } from '~~/shared/utils/format'
import { recordText, sideOf, type Outcome } from '~~/shared/utils/teamRacing'

export const outcomeLetter: Record<Outcome, string> = { win: 'W', loss: 'L', tie: 'T' }
export const outcomeVerb: Record<Outcome, string> = { win: 'beat', loss: 'lost to', tie: 'tied' }

/** Wins are tinted and losses aren't, so a team's row shows how it did at a glance. */
export const outcomeClass: Record<Outcome, string> = {
  win: 'bg-emerald-100 text-emerald-800',
  loss: 'text-slate-600',
  tie: 'bg-amber-50 text-amber-800',
}

/** Where a team's boats finished in a race, with their codes: "3-4-6 DNF". */
export function finishText(race: TeamRace, entryId: number): string {
  const side = sideOf(race, entryId)
  return [race.places[side], race.codes[side]?.replaceAll(',', ' ')].filter(Boolean).join(' ')
}

/**
 * What tells a team apart from others of its school in this regatta: the number at the end of its
 * name ("Bears 2"), or the name. Null for a school's only team.
 */
export function teamTag(standings: Pick<StandingRow, 'entryId' | 'entryName' | 'team'>[], entryId: number): string | null {
  const entry = standings.find((s) => s.entryId === entryId)
  if (!entry || standings.filter((s) => s.team.slug === entry.team.slug).length < 2) return null
  return /(\d+)$/.exec(entry.entryName)?.[1] ?? entry.entryName
}

/** "Brown", or "Brown 2" where the school has several teams. */
export function shortTeamName(standings: StandingRow[], entryId: number): string {
  const entry = standings.find((s) => s.entryId === entryId)
  return entry ? [entry.team.schoolName, teamTag(standings, entryId)].filter(Boolean).join(' ') : ''
}

/** Who sailed each of a team's boats in one race, skippers first. */
export function crewsIn(rp: RpRow[], entryId: number, race: number): RpRow[][] {
  const aboard = rp.filter((r) => r.entryId === entryId && r.races.includes(race))
  return [...Map.groupBy(aboard, (r) => r.division).entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, boat]) => boat.sort((a, b) => Number(b.role === 'skipper') - Number(a.role === 'skipper')))
}

/** The rounds that aren't in the records, with the races sailed in them: "3rd Place Sailoff (races 71–72)". */
export const uncountedRounds = (racing: Pick<TeamRacing, 'rounds' | 'races'>) =>
  racing.rounds.flatMap((round, i) =>
    round.counted ? [] : [{ ...round, races: racing.races.filter((r) => r.round === i && r.result).map((r) => r.number) }],
  )

/** "-2 wins, +2 losses" as "2 wins off, 2 losses added"; "8 points (Orig: 2)" as "scored 8 points instead of 2". */
export function penaltyText(amount: string): string {
  const points = /^([\d.]+) points? \(Orig: ([\d.]+)\)$/i.exec(amount)
  if (points) return points[1] === points[2] ? `scored ${points[1]} points` : `scored ${points[1]} points instead of ${points[2]}`
  const parts = amount.split(',').map((part) => {
    const m = /^\s*([+-]?)([\d.]+) (win|loss)(?:e?s)?\s*$/i.exec(part)
    if (!m) return null
    const plural = m[3]!.toLowerCase() === 'win' ? 'wins' : 'losses'
    const what = `${m[2]} ${m[2] === '1' ? m[3]!.toLowerCase() : plural}`
    return `${what} ${m[1] === '-' ? 'taken off' : 'added'}`
  })
  return parts.every((p) => p != null) ? parts.join(', ') : amount
}

/** Whether a penalty is on a team's record rather than on a boat in a race. */
export const onRecord = (p: { amount: string }) => /\b(win|loss)/i.test(p.amount)

/** What someone sailed at a regatta, in few words: "A skipper", "singlehanded", or "skipper, 8–1 team racing". */
export const boatText = (r: Pick<SailorResult, 'division' | 'role' | 'record' | 'regatta'>) =>
  r.record ? `${r.role}, ${recordText(r.record)} team racing` : r.regatta.singlehanded ? 'singlehanded' : [r.division, r.role].filter(Boolean).join(' ')

/** "Brown, Tufts and Yale" */
export const nameList = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? ''))

/** What the rules want done about a tie the scorer has to know of (PR 25(e)). */
export function tieText(tie: TeamTie, names: string[]): string {
  const teams = nameList(names)
  const place = ordinal(tie.place)
  if (tie.need === 'by_hand') return `${teams} were tied for ${place}. Their order is set by hand.`
  if (tie.need === 'stands') return `${teams} share ${place}. Every tiebreak leaves them level, so the tie stands.`
  if (tie.need === 'sail_off') return `${teams} are tied for ${place}, and the rules call for a sail-off (PR 25(e)). Until it's sailed, the next tiebreak decides.`
  return `${teams} are still tied for ${place} after every tiebreak. The rules leave it to a later sail-off, which the regatta chair schedules.`
}
