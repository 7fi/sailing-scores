/** What a team's regattas on one weekend ask of its sailors: how many seats there are, who can fill them, and who is down for two. */
import type { LineupAnswer } from '../types/lineup'
import { datesOverlap, type Placed } from './lineup'
import { addDays } from './weekend'

interface Sailing {
  eventId: number
  title: string
  startDate: string
  endDate: string
  placed: Placed<{ key: string; name: string }>[]
}

/** The most seats there are to fill on one day, and which day that is when the days differ: regattas can be on Saturday or Sunday only. */
export function seatsNeeded(regattas: { startDate: string; endDate: string; seats: number }[]): { seats: number; day: string | null } {
  const byDay = new Map<string, number>()
  for (const r of regattas) for (let day = r.startDate; day <= r.endDate; day = addDays(day, 1)) byDay.set(day, (byDay.get(day) ?? 0) + r.seats)
  const seats = Math.max(0, ...byDay.values())
  const busiest = [...byDay].filter(([, n]) => n === seats).map(([day]) => day)
  return { seats, day: busiest.length && busiest.length < byDay.size ? busiest.sort()[0]! : null }
}

/** Something wrong with someone's place in a lineup. */
export type LineupProblem = { name: string } & (
  | { what: 'twice'; title: string }
  | { what: 'cant'; reason: string | null }
  /** Not one of the team's sailors any more. */
  | { what: 'left' }
)

/** What's wrong with a regatta's lineup, given the team's others and what people have said. */
export function lineupProblems(regatta: Sailing, others: Sailing[], { answers, onTeam }: { answers: Map<string, LineupAnswer>; onTeam: Set<string> }): LineupProblem[] {
  const sameDays = others.filter((o) => o.eventId !== regatta.eventId && datesOverlap(o, regatta))
  return regatta.placed.flatMap(({ person: { key, name } }): LineupProblem[] => {
    if (!onTeam.has(key)) return [{ name, what: 'left' }]
    const answer = answers.get(key)
    return [
      ...sameDays.filter((o) => o.placed.some((p) => p.person.key === key)).map((o) => ({ name, what: 'twice' as const, title: o.title })),
      ...(answer && !answer.free ? [{ name, what: 'cant' as const, reason: answer.reason }] : []),
    ]
  })
}
