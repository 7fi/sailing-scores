import type { Division } from '../scoring/types'
import type { LastLineup } from '../types/api'

type Seat = Pick<LastLineup['lines'][number], 'division' | 'role' | 'sailorId'>

/**
 * A team's lineup from its last regatta, for another: in each seat whoever had it for the most races, each sailor in
 * one seat only. Someone who isn't on the roster any more leaves their seat empty, and is named in `leftOut`.
 */
export function sameLineup(
  lines: LastLineup['lines'],
  { divisions, crewCount, roster }: { divisions: Division[]; crewCount: number | null; roster: Set<number> },
): { seats: Seat[]; leftOut: string[] } {
  // With no boat class there's no telling how many crews there are, and one is usual.
  const room = { skipper: 1, crew: crewCount ?? 1 }
  const picked: LastLineup['lines'] = []
  for (const line of lines.toSorted((a, b) => b.races - a.races)) {
    if (!divisions.includes(line.division) || picked.some((p) => p.sailorId === line.sailorId)) continue
    const taken = picked.filter((p) => p.division === line.division && p.role === line.role).length
    if (taken < room[line.role]) picked.push(line)
  }
  const seats = divisions.flatMap((d) =>
    (['skipper', 'crew'] as const).flatMap((role) => picked.filter((p) => p.division === d && p.role === role)),
  )
  return {
    seats: seats.filter((s) => roster.has(s.sailorId)).map(({ division, role, sailorId }) => ({ division, role, sailorId })),
    leftOut: seats.filter((s) => !roster.has(s.sailorId)).map((s) => s.name),
  }
}
