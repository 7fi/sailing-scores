import { describe, expect, it } from 'vitest'
import { scoreRegatta } from './index'
import type { Division, FinishCode, ScoringFormat, ScoringInput, ScoringPenalty } from './types'

type Token = number | FinishCode | { code: FinishCode; place?: number; assigned?: number }

/**
 * Build scoring input from a compact table: results[division][raceIndex][entryIndex].
 * Entry ids are 1..n in column order; race numbers are 1..k per division.
 */
function build(opts: {
  format?: ScoringFormat
  entries: number
  results: Partial<Record<Division, Token[][]>>
  penalties?: ScoringPenalty[]
}): ScoringInput {
  const divisions = Object.keys(opts.results) as Division[]
  const entryIds = Array.from({ length: opts.entries }, (_, i) => i + 1)
  const races: ScoringInput['races'] = []
  const finishes: ScoringInput['finishes'] = []
  let raceId = 1
  for (const division of divisions) {
    opts.results[division]!.forEach((row, i) => {
      const id = raceId++
      races.push({ id, division, number: i + 1, status: 'sailed' })
      row.forEach((tok, e) => {
        const entryId = e + 1
        if (typeof tok === 'number') finishes.push({ raceId: id, entryId, place: tok, code: null, assignedPoints: null })
        else if (typeof tok === 'string') finishes.push({ raceId: id, entryId, place: null, code: tok, assignedPoints: null })
        else
          finishes.push({ raceId: id, entryId, place: tok.place ?? null, code: tok.code, assignedPoints: tok.assigned ?? null })
      })
    })
  }
  return { format: opts.format ?? 'standard', divisions, entryIds, races, finishes, penalties: opts.penalties ?? [] }
}

const pointsOf = (out: ReturnType<typeof scoreRegatta>, entryId: number) =>
  out.finishes.filter((f) => f.entryId === entryId).map((f) => f.points)
const entry = (out: ReturnType<typeof scoreRegatta>, id: number) => out.entryResults.find((r) => r.entryId === id)!
const div = (out: ReturnType<typeof scoreRegatta>, id: number, d: Division) =>
  out.divisionResults.find((r) => r.entryId === id && r.division === d)!

describe('standard two-division regatta', () => {
  // A: e1 [1,2]=3  e2 [2,1]=3  e3 [3,3]=6
  // B: e1 [3,3]=6  e2 [1,2]=3  e3 [2,1]=3
  // Total: e1 9, e2 6, e3 9
  const out = scoreRegatta(
    build({
      entries: 3,
      results: {
        A: [
          [1, 2, 3],
          [2, 1, 3],
        ],
        B: [
          [3, 1, 2],
          [3, 2, 1],
        ],
      },
    }),
  )

  it('sums division scores into the regatta total', () => {
    expect(entry(out, 1).points).toBe(9)
    expect(entry(out, 2).points).toBe(6)
    expect(entry(out, 3).points).toBe(9)
    expect(div(out, 1, 'A').points).toBe(3)
    expect(div(out, 1, 'B').points).toBe(6)
  })

  it('breaks the e1/e3 regatta tie on the last race after h2h and best scores tie', () => {
    // h2h 2-2, sorted scores both [1,2,3,3], last race is B2 (e3: 1, e1: 3).
    expect(entry(out, 2).rank).toBe(1)
    expect(entry(out, 3).rank).toBe(2)
    expect(entry(out, 1).rank).toBe(3)
    expect(entry(out, 3).tiebreakNote).toContain('last race B2')
    expect(entry(out, 2).tiebreakNote).toBeNull()
  })

  it('ranks divisions independently with the same tiebreakers', () => {
    // A: e1 and e2 tie at 3; h2h 1-1; scores [1,2] both; last race A2 -> e2.
    expect(div(out, 2, 'A').rank).toBe(1)
    expect(div(out, 1, 'A').rank).toBe(2)
    expect(div(out, 3, 'A').rank).toBe(3)
  })

  it('counts every race when divisions are even', () => {
    expect(out.racesCounted).toBe(2)
    expect(out.countedRaceIds).toHaveLength(4)
  })
})

describe('penalty codes', () => {
  const out = scoreRegatta(
    build({
      entries: 4,
      results: {
        A: [
          [1, 2, 'DNF', 3],
          [1, 2, 3, 'OCS'],
        ],
      },
    }),
  )

  it('scores non-finishers as fleet size + 1', () => {
    expect(pointsOf(out, 3)).toEqual([5, 3])
    expect(pointsOf(out, 4)).toEqual([3, 5])
    expect(out.finishes.find((f) => f.entryId === 3)!.explanation).toBe('DNF: fleet + 1 (5)')
  })

  it('treats a boat with no finish in a scored race as DNC', () => {
    const input = build({ entries: 3, results: { A: [[1, 2, 3]] } })
    input.finishes = input.finishes.filter((f) => f.entryId !== 3)
    const res = scoreRegatta(input)
    expect(pointsOf(res, 3)).toEqual([4])
    expect(res.finishes.find((f) => f.entryId === 3)!.explanation).toContain('No finish recorded')
  })

  it('ignores races with no finishes entered yet', () => {
    const input = build({ entries: 2, results: { A: [[1, 2]] } })
    input.races.push({ id: 99, division: 'A', number: 2, status: 'sailed' })
    expect(scoreRegatta(input).racesCounted).toBe(1)
  })

  it('produces no standings before any race counts', () => {
    const input = build({ entries: 2, results: { A: [[1, 2]], B: [] } })
    const res = scoreRegatta(input)
    expect(res.racesCounted).toBe(0)
    expect(res.entryResults).toEqual([])
    expect(res.divisionResults).toEqual([])
    expect(res.finishes).toHaveLength(2) // A1 is still scored for display
  })

  it('ignores abandoned races', () => {
    const input = build({ entries: 2, results: { A: [[1, 2], [2, 1]] } })
    input.races[1]!.status = 'abandoned'
    const res = scoreRegatta(input)
    expect(res.racesCounted).toBe(1)
    expect(entry(res, 1).points).toBe(1)
  })
})

describe('breakdowns and redress (PR 23)', () => {
  it('awards the average of the other races in the division, never worse than the finish', () => {
    // e1: 2, 4, BKD (finished 6), 3 -> avg of 2,4,3 = 3
    const out = scoreRegatta(
      build({
        entries: 6,
        results: {
          A: [
            [2, 1, 3, 4, 5, 6],
            [4, 1, 2, 3, 5, 6],
            [{ code: 'BKD', place: 6 }, 1, 2, 3, 4, 5],
            [3, 1, 2, 4, 5, 6],
          ],
        },
      }),
    )
    expect(pointsOf(out, 1)).toEqual([2, 4, 3, 3])
    expect(out.finishes.find((f) => f.raceId === 3 && f.entryId === 1)!.explanation).toBe('BKD: average 3 → 3')
  })

  it('keeps the actual finish when it beats the average', () => {
    const out = scoreRegatta(
      build({
        entries: 4,
        results: {
          A: [
            [4, 1, 2, 3],
            [4, 1, 2, 3],
            [{ code: 'RDG', place: 1 }, 2, 3, 4],
          ],
        },
      }),
    )
    expect(pointsOf(out, 1)).toEqual([4, 4, 1])
  })

  it('rounds .5 up', () => {
    // others 2 and 3 -> 2.5 -> 3
    const out = scoreRegatta(
      build({
        entries: 3,
        results: { A: [[2, 1, 3], [3, 1, 2], [{ code: 'BYE' }, 1, 2]] },
      }),
    )
    expect(pointsOf(out, 1)).toEqual([2, 3, 3])
  })

  it('uses assigned points when given and excludes other averages from an average', () => {
    // e1: 1, RDG assigned 2, BKD avg -> avg of (1, 2) = 1.5 -> 2, BYE avg also from (1, 2) -> 2
    const out = scoreRegatta(
      build({
        entries: 3,
        results: {
          A: [
            [1, 2, 3],
            [{ code: 'RDG', assigned: 2 }, 1, 3],
            [{ code: 'BKD', place: 3 }, 1, 2],
            [{ code: 'BYE' }, 1, 2],
          ],
        },
      }),
    )
    expect(pointsOf(out, 1)).toEqual([1, 2, 2, 2])
  })

  it('uses points assigned to a penalty code instead of fleet + 1', () => {
    const out = scoreRegatta(build({ entries: 3, results: { A: [[{ code: 'DSQ', assigned: 2 }, 1, 3], [{ code: 'DNF' }, 1, 2]] } }))
    expect(pointsOf(out, 1)).toEqual([2, 4])
  })

  it('counts every race with countAllRaces, not only those every division sailed', () => {
    const input = build({ entries: 2, results: { A: [[1, 2], [1, 2], [1, 2]], B: [[2, 1], [2, 1]] } })
    expect(scoreRegatta(input).entryResults.map((r) => r.points)).toEqual([6, 6])
    const all = scoreRegatta({ ...input, countAllRaces: true })
    expect(all.racesCounted).toBe(3)
    expect(all.entryResults.map((r) => [r.entryId, r.points])).toEqual([
      [1, 7],
      [2, 8],
    ])
  })

  it('computes averages within one division only', () => {
    const out = scoreRegatta(
      build({
        entries: 3,
        results: {
          A: [[1, 2, 3], [{ code: 'BKD' }, 1, 2]],
          B: [[3, 1, 2], [3, 1, 2]],
        },
      }),
    )
    const a2 = out.finishes.find((f) => f.raceId === 2 && f.entryId === 1)!
    expect(a2.points).toBe(1)
  })
})

describe('unequal races per division (PR 22(c))', () => {
  const out = scoreRegatta(
    build({
      entries: 2,
      results: {
        A: [[1, 2], [1, 2], [2, 1]],
        B: [[1, 2], [1, 2]],
      },
    }),
  )

  it('counts only the races every division completed', () => {
    expect(out.racesCounted).toBe(2)
    expect(out.countedRaceIds).not.toContain(3) // A3
    expect(entry(out, 1).points).toBe(4)
    expect(entry(out, 2).points).toBe(8)
  })

  it('still scores the uncounted race so it can be displayed', () => {
    expect(out.finishes.filter((f) => f.raceId === 3)).toHaveLength(2)
  })
})

describe('combined division scoring', () => {
  // 2 teams x 2 divisions = 4 boats per start. Places are in the combined fleet.
  const out = scoreRegatta(
    build({
      format: 'combined',
      entries: 2,
      results: {
        A: [[1, 3], [1, 'DNF']],
        B: [[4, 2], [3, 2]],
      },
    }),
  )

  it('uses the whole fleet for fleet size + 1', () => {
    expect(pointsOf(out, 2)).toEqual([3, 5, 2, 2])
  })

  it('totals each boat by its finishing place regardless of division', () => {
    // e1: 1 + 1 + 4 + 3 = 9 ; e2: 3 + 5 + 2 + 2 = 12
    expect(entry(out, 1).points).toBe(9)
    expect(entry(out, 2).points).toBe(12)
    expect(entry(out, 1).rank).toBe(1)
  })

  it('breaks a combined tie on best race scores', () => {
    const tie = scoreRegatta(build({ format: 'combined', entries: 2, results: { A: [[1, 3]], B: [[4, 2]] } }))
    // Both 5; h2h 1-1; sorted [1,4] vs [2,3] -> e1
    expect(entry(tie, 1).rank).toBe(1)
    expect(entry(tie, 1).tiebreakNote).toBe('Tied on 5: broken by best race scores')
  })
})

describe('team penalties (PR 33)', () => {
  it('adds penalty points to the division and regatta score', () => {
    const out = scoreRegatta(
      build({
        entries: 2,
        results: { A: [[1, 2]], B: [[1, 2]] },
        penalties: [{ entryId: 1, division: 'B', points: 20 }],
      }),
    )
    expect(div(out, 1, 'B')).toMatchObject({ racePoints: 1, penaltyPoints: 20, points: 21, rank: 2 })
    expect(entry(out, 1).points).toBe(22)
    expect(entry(out, 1).rank).toBe(2)
  })
})

describe('tiebreak procedure (PR 22(d))', () => {
  it('lets a tie stand and shares the rank when every criterion ties', () => {
    const out = scoreRegatta(build({ entries: 3, results: { A: [[1, 2, 3], [2, 1, 3]] }, penalties: [] }))
    // e1 [1,2] e2 [2,1] -> h2h 1-1, best [1,2] both, last race A2 -> e2 wins. Not a standing tie.
    expect(entry(out, 2).rank).toBe(1)

    const identical = build({ entries: 3, results: { A: [[1, 2, 3]] } })
    identical.finishes[1]!.place = 1 // two boats both scored 1
    const res = scoreRegatta(identical)
    expect(entry(res, 1).rank).toBe(1)
    expect(entry(res, 2).rank).toBe(1)
    expect(entry(res, 3).rank).toBe(3)
    expect(entry(res, 1).tiebreakNote).toBe('Tied on 1: tie stands')
  })

  it('moves teams still tied after a partial break on to the next criterion', () => {
    // e1, e2, e3 all total 12. Head-to-head: e1 6, e2 3, e3 3 -> e1 first.
    // e2 vs e3 remain tied: sorted [1,2,4,5] vs [2,3,3,4] -> e2.
    // e4..e7 are fillers (totals 9, 17, 23, 27).
    const out = scoreRegatta(
      build({
        entries: 7,
        results: {
          A: [
            [1, 2, 3, 4, 5, 6, 7],
            [2, 4, 3, 1, 5, 6, 7],
            [2, 5, 4, 1, 3, 6, 7],
            [7, 1, 2, 3, 4, 5, 6],
          ],
        },
      }),
    )
    expect([1, 2, 3].map((id) => entry(out, id).points)).toEqual([12, 12, 12])
    expect(entry(out, 4).rank).toBe(1)
    expect(entry(out, 1).rank).toBe(2)
    expect(entry(out, 2).rank).toBe(3)
    expect(entry(out, 3).rank).toBe(4)
    expect(entry(out, 1).tiebreakNote).toBe('Tied on 12: broken by head-to-head (6 better finishes)')
    expect(entry(out, 2).tiebreakNote).toBe('Tied on 12: broken by best race scores')
  })
})

describe('boats behind a penalty (RRS A6)', () => {
  const race = (row: Token[], extra: Partial<Parameters<typeof build>[0]> = {}) => {
    const out = scoreRegatta(build({ entries: row.length, results: { A: [row] }, ...extra }))
    return out.finishes.map((f) => f.points)
  }

  it('moves up everyone behind, and nobody ahead', () => {
    expect(race([1, 2, { code: 'DSQ', place: 3 }, 4, 5])).toEqual([1, 2, 6, 3, 4])
    expect(race([{ code: 'OCS', place: 1 }, 2, { code: 'RAF', place: 3 }, 4])).toEqual([5, 1, 5, 2])
  })

  it('says why, for a boat that moved up', () => {
    const out = scoreRegatta(build({ entries: 3, results: { A: [[1, { code: 'DSQ', place: 2 }, 3]] } }))
    expect(out.finishes.map((f) => f.explanation)).toEqual([null, 'DSQ: fleet + 1 (4)', 'Crossed the line 3rd, moved up for a penalty ahead'])
  })

  it('changes nothing where the penalty has no place, as in imported results', () => {
    expect(race([1, 'DSQ', 2, 'DNF', 3])).toEqual([1, 6, 2, 6, 3])
    expect(race([1, 'BKD', 3, 4])).toEqual([1, 5, 3, 4])
  })

  it('moves nobody for a breakdown, redress or a bye', () => {
    expect(race([1, { code: 'BKD', place: 2, assigned: 1 }, 3, 4])).toEqual([1, 1, 3, 4])
    expect(race([1, { code: 'RDG', place: 2 }, 3])).toEqual([1, 2, 3])
  })

  it('compares the average with the place after moving up', () => {
    const out = scoreRegatta(build({ entries: 4, results: { A: [[4, 1, 2, 3], [{ code: 'BKD', place: 3 }, { code: 'DSQ', place: 1 }, 2, 4]] } }))
    expect(pointsOf(out, 1)).toEqual([4, 2])
  })

  it('moves up only the boats that beat a penalty with points set by hand', () => {
    expect(race([{ code: 'DSQ', place: 1, assigned: 3 }, 2, 3, 4])).toEqual([3, 1, 2, 4])
    expect(race([{ code: 'DSQ', place: 1 }, { code: 'DSQ', place: 2, assigned: 4 }, 3, 4, 5, 6])).toEqual([7, 4, 1, 2, 3, 5])
  })

  it('never lets points set by hand better the finish', () => {
    expect(race([1, 2, { code: 'DSQ', place: 3, assigned: 2 }, { code: 'RDG', place: 4, assigned: 5 }])).toEqual([1, 2, 3, 4])
  })

  it('counts every division together in combined scoring, and each on its own otherwise', () => {
    const results: Partial<Record<Division, Token[][]>> = { A: [[{ code: 'OCS', place: 1 }, 3]], B: [[2, 4]] }
    const combined = scoreRegatta(build({ format: 'combined', entries: 2, results }))
    expect(combined.finishes.map((f) => f.points)).toEqual([5, 2, 1, 3])
    const standard = scoreRegatta(build({ entries: 2, results: { A: [[{ code: 'OCS', place: 1 }, 2]], B: [[1, 2]] } }))
    expect(standard.finishes.map((f) => f.points)).toEqual([3, 1, 1, 2])
  })
})
