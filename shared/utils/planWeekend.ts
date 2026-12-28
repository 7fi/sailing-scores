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

/** What stands in the way of someone sailing, in a few words: "can't come (exam), also at Harvard Open". Null when nothing does. */
export function troubleText({ onTeam, answer, elsewhere }: { onTeam: boolean; answer: LineupAnswer | null; elsewhere: string[] }): string | null {
  if (!onTeam) return 'not on the team any more'
  const cant = answer && !answer.free ? `can't come${answer.reason ? ` (${answer.reason})` : ''}` : null
  return [cant, elsewhere.length ? `also at ${elsewhere.join(', ')}` : null].filter(Boolean).join(', ') || null
}

/** Who can't be where a regatta's lineup has them, given the team's others and what people have said. */
export function lineupProblems(regatta: Sailing, others: Sailing[], { answers, onTeam }: { answers: Map<string, LineupAnswer>; onTeam: Set<string> }): { key: string; name: string; trouble: string }[] {
  const sameDays = others.filter((o) => o.eventId !== regatta.eventId && datesOverlap(o, regatta))
  return regatta.placed.flatMap(({ person: { key, name } }) => {
    const elsewhere = sameDays.filter((o) => o.placed.some((p) => p.person.key === key)).map((o) => o.title)
    const trouble = troubleText({ onTeam: onTeam.has(key), answer: answers.get(key) ?? null, elsewhere })
    return trouble ? [{ key, name, trouble }] : []
  })
}
