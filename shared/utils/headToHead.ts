import type { Division, FinishCode } from '../scoring/types'
import type { HeadToHead, Meeting, TogetherStats } from '../types/api'
import { RACING_KINDS, leftOut, tallyRaces, type RacingKind, type StatRace } from './sailorStats'
import type { Outcome } from './teamRacing'

/** How one of the two did in a race they were both in. */
export interface HeadSide {
  role: 'skipper' | 'crew'
  division: Division | null
  place: number | null
  code: FinishCode | null
  points: number | null
}

/** A race two sailors were in, in different boats. In team racing `outcome` is how it went for the first one's team. */
export interface HeadRace {
  regatta: Meeting['regatta'] & { id: number }
  kind: RacingKind
  fleet: number
  a: HeadSide
  b: HeadSide
  outcome: Outcome | null
}

type Ahead = 'a' | 'b' | 'even'

/**
 * Who was ahead, or null where it says nothing: one of them didn't start or was given redress. A boat that finished
 * beats one that was disqualified or didn't finish.
 */
export function whoWasAhead(r: Pick<HeadRace, 'kind' | 'outcome'> & Record<'a' | 'b', Pick<HeadSide, 'place' | 'code'>>): Ahead | null {
  if (r.kind === 'team') return r.outcome === 'win' ? 'a' : r.outcome === 'loss' ? 'b' : 'even'
  if (leftOut({ ...r.a, kind: r.kind }) || leftOut({ ...r.b, kind: r.kind })) return null
  const [a, b] = [r.a.place ?? Infinity, r.b.place ?? Infinity]
  return a < b ? 'a' : b < a ? 'b' : 'even'
}

/** One side of the races, in the form the stats are counted from. */
const side = (races: HeadRace[], who: 'a' | 'b') =>
  races.map((r) => ({
    regattaId: r.regatta.id,
    kind: r.kind,
    fleet: r.fleet,
    ...r[who],
    outcome: who === 'a' || !r.outcome || r.outcome === 'tie' ? r.outcome : r.outcome === 'win' ? ('loss' as const) : ('win' as const),
  }))

const unique = <T>(values: T[]) => [...new Set(values)]

/** The races two sailors were in against each other: who was ahead, in each kind of racing and regatta by regatta. */
export function headToHead(all: HeadRace[]): { records: HeadToHead[]; meetings: Meeting[] } {
  const races = all.map((r) => ({ ...r, ahead: whoWasAhead(r) }))
  const count = (of: typeof races) => {
    const times = (who: Ahead | null) => of.filter((r) => r.ahead === who).length
    return { a: times('a'), b: times('b'), even: times('even') }
  }
  const records = RACING_KINDS.flatMap((kind) => {
    const same = races.filter((r) => r.kind === kind)
    const compared = same.filter((r) => r.ahead)
    if (!same.length) return []
    return [{ kind, races: compared.length, ...count(compared), leftOut: same.length - compared.length, tallies: { a: tallyRaces(side(compared, 'a')), b: tallyRaces(side(compared, 'b')) } }]
  })
  const meetings = [...Map.groupBy(races, (r) => r.regatta.id).values()].map((same) => {
    const { id: _id, ...regatta } = same[0]!.regatta
    const boats = (who: 'a' | 'b') => ({ roles: unique(same.map((r) => r[who].role)), divisions: unique(same.flatMap((r) => r[who].division ?? [])).sort() })
    return { regatta, kind: same[0]!.kind, races: same.length, ...count(same), boats: { a: boats('a'), b: boats('b') } }
  })
  return { records, meetings: meetings.sort((x, y) => y.regatta.startDate.localeCompare(x.regatta.startDate) || x.regatta.name.localeCompare(y.regatta.name)) }
}

/** The first one's races with the other in the same boat, in each kind of racing. */
export function racesTogether(races: StatRace[], partner: string): TogetherStats[] {
  const together = races.filter((r) => r.partners.some((p) => p.slug === partner))
  return RACING_KINDS.flatMap((kind) => {
    const same = together.filter((r) => r.kind === kind)
    const tally = tallyRaces(same)
    return tally ? [{ kind, roles: unique(same.map((r) => r.role)), seasons: unique(same.map((r) => r.season)), tally }] : []
  })
}
