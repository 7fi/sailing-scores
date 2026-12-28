/**
 * What's new on a live regatta since its reader last looked: the browser keeps how it was then, and this
 * compares. Nothing here touches storage (app/composables/useLiveChanges.ts does).
 */
import type { FullScores, RegattaSummary, ScoredSoFar, StandingRow, TeamRacing } from '../types/api'
import { raceRanges } from './format'

/** A regatta as someone saw it. */
export interface RegattaState {
  final: boolean
  races: ScoredSoFar['races']
  /** By entry id: its place, and its points or record. */
  teams: Record<string, [place: number | null, score: string]>
}

/** A state and when it was on screen, from the first time to the last (ms). */
export interface Seen {
  state: RegattaState
  from: number
  to: number
}

/** `last` is what was on screen last; `base` is what it's compared with. */
export interface Kept {
  base: Seen
  last: Seen
}

export interface Changes {
  /** Races added, by division. */
  races: ScoredSoFar['races']
  /** By entry id: places gained, or lost if negative. */
  moved: Record<string, number>
  /** Totals that changed without a new race: a correction, a penalty or a protest. */
  corrected: number
  /** Over now, and it wasn't then. */
  final: boolean
}

/** How long something new stays marked once it has been on screen. */
export const NEW_FOR = 10 * 60_000
/** Regattas nobody has looked at for this long are forgotten, and more than this many. */
export const FORGET_AFTER = 14 * 24 * 3600_000
export const KEEP_REGATTAS = 20

/** The races sailed so far. A race of several divisions counts in each; other regattas have the one list, under ''. */
export function racesSailed(regatta: Pick<RegattaSummary, 'divisionCount'>, scored: Pick<FullScores, 'races'> | TeamRacing): ScoredSoFar['races'] {
  if ('rounds' in scored) return { '': scored.races.filter((r) => r.result).map((r) => r.number) }
  const out: Record<string, number[]> = {}
  for (const r of scored.races) (out[regatta.divisionCount > 1 ? r.division : ''] ??= []).push(r.number)
  return out
}

export function regattaState(regatta: Pick<RegattaSummary, 'status'>, standings: StandingRow[], races: ScoredSoFar['races']): RegattaState {
  const score = (s: StandingRow) => (s.record ? `${s.record.wins}-${s.record.losses}-${s.record.ties}` : String(s.points ?? ''))
  return { final: regatta.status === 'final', races, teams: Object.fromEntries(standings.map((s) => [s.entryId, [s.position, score(s)]])) }
}

/** The regatta was looked at: what to keep, and to compare with (`base`). */
export function look(kept: Kept | undefined, state: RegattaState, now: number): Kept {
  if (!kept) {
    const seen = { state, from: now, to: now }
    return { base: seen, last: seen }
  }
  // Once something new has been there for a while it's old, whether or not more has come since.
  const base = now - kept.last.from >= NEW_FOR ? kept.last : kept.base
  const same = JSON.stringify(kept.last.state) === JSON.stringify(state)
  return { base, last: same ? { ...kept.last, to: now } : { state, from: now, to: now } }
}

export function compare(then: RegattaState, now: RegattaState): Changes {
  const races: Changes['races'] = {}
  for (const [division, numbers] of Object.entries(now.races)) {
    const added = numbers.filter((n) => !then.races[division]?.includes(n))
    if (added.length) races[division] = added
  }
  const moved: Changes['moved'] = {}
  let corrected = 0
  for (const [id, [place, score]] of Object.entries(now.teams)) {
    const before = then.teams[id]
    if (!before) continue
    if (before[0] != null && place != null && before[0] !== place) moved[id] = before[0] - place
    if (before[1] !== score) corrected++
  }
  return { races, moved, corrected: Object.keys(races).length ? 0 : corrected, final: now.final && !then.final }
}

export const anyChange = (c: Changes) => c.final || c.corrected > 0 || Object.keys(c.races).length > 0 || Object.keys(c.moved).length > 0

const and = new Intl.ListFormat('en', { type: 'conjunction' })

/** "race 6 in A and B, 7 teams moved". Empty if all that's new is that it's over. */
export function changesText(c: Changes, noun = 'team'): string {
  const count = (n: number) => `${n} ${noun}${n === 1 ? '' : 's'}`
  // Divisions with the same new races share a mention.
  const by = new Map<string, string[]>()
  for (const [division, numbers] of Object.entries(c.races)) {
    const ranges = raceRanges(numbers)
    by.set(ranges, [...(by.get(ranges) ?? []), division])
  }
  const several = Object.values(c.races).some((numbers) => numbers.length > 1) || by.size > 1
  const races = [...by].map(([ranges, divisions]) => (divisions[0] ? `${ranges} in ${and.format(divisions.sort())}` : ranges))
  const moved = Object.keys(c.moved).length
  return [
    races.length ? `${several ? 'races' : 'race'} ${races.join(', ')}` : '',
    c.corrected ? `scores changed for ${count(c.corrected)}` : '',
    moved ? `${count(moved)} moved` : '',
  ]
    .filter(Boolean)
    .join(', ')
}

/** What's worth keeping of every regatta's: the ones looked at lately. */
export function tidy(all: Record<string, Kept>, now: number): Record<string, Kept> {
  return Object.fromEntries(
    Object.entries(all)
      .filter(([, k]) => now - k.last.to < FORGET_AFTER)
      .sort(([, a], [, b]) => b.last.to - a.last.to)
      .slice(0, KEEP_REGATTAS),
  )
}
