import { countedRaces, round1, scoreFinishes } from './score'
import { rankCompetitors, type Competitor } from './tiebreak'
import { DIVISIONS, type DivisionResult, type EntryResult, type ScoringInput, type ScoringOutput } from './types'

export * from './types'
export { fleetSize, roundHalfUp } from './score'

/**
 * Score a fleet-racing regatta (ICSA Procedural Rules 21–23, 33).
 * Pure function: the caller loads inputs and persists the outputs.
 */
export function scoreRegatta(input: ScoringInput): ScoringOutput {
  const finishes = scoreFinishes(input)
  const { racesCounted, races } = countedRaces(input)
  const countedIds = new Set(races.map((r) => r.id))
  // No standings until every division has at least one scored race.
  if (racesCounted === 0) {
    return { finishes, countedRaceIds: [], racesCounted, divisionResults: [], entryResults: [] }
  }
  const raceById = new Map(races.map((r) => [r.id, r]))
  const label = (raceId: number) => {
    const r = raceById.get(raceId)!
    return `${r.division}${r.number}`
  }

  const pointsByEntry = new Map<number, Map<number, number>>()
  for (const id of input.entryIds) pointsByEntry.set(id, new Map())
  for (const f of finishes) {
    if (countedIds.has(f.raceId)) pointsByEntry.get(f.entryId)?.set(f.raceId, f.points)
  }

  const penaltyFor = (entryId: number, division: string) =>
    round1(
      input.penalties
        .filter((p) => p.entryId === entryId && p.division === division)
        .reduce((s, p) => s + p.points, 0),
    )

  // Division standings: counted races in that division plus that division's penalties.
  const divisionResults: DivisionResult[] = []
  const divisionTotals = new Map<number, number>()
  for (const division of input.divisions) {
    const order = races.filter((r) => r.division === division).sort((a, b) => a.number - b.number).map((r) => r.id)
    const competitors: Competitor[] = input.entryIds.map((entryId) => {
      const scores = new Map<number, number>()
      for (const raceId of order) {
        const p = pointsByEntry.get(entryId)!.get(raceId)
        if (p != null) scores.set(raceId, p)
      }
      const racePoints = round1([...scores.values()].reduce((s, p) => s + p, 0))
      return { entryId, total: round1(racePoints + penaltyFor(entryId, division)), scores }
    })
    for (const r of rankCompetitors(competitors, { raceOrder: order, raceLabel: label })) {
      const penaltyPoints = penaltyFor(r.entryId, division)
      divisionResults.push({
        entryId: r.entryId,
        division,
        racePoints: round1(r.total - penaltyPoints),
        penaltyPoints,
        points: r.total,
        rank: r.rank,
        tiebreakNote: r.tiebreakNote,
      })
      divisionTotals.set(r.entryId, round1((divisionTotals.get(r.entryId) ?? 0) + r.total))
    }
  }

  // Regatta standings: sum of division scores, ties broken over every counted race.
  const divIndex = (d: string) => DIVISIONS.indexOf(d as (typeof DIVISIONS)[number])
  const regattaOrder = [...races]
    .sort((a, b) => a.number - b.number || divIndex(a.division) - divIndex(b.division))
    .map((r) => r.id)
  const entryResults: EntryResult[] = rankCompetitors(
    input.entryIds.map((entryId) => ({
      entryId,
      total: divisionTotals.get(entryId) ?? 0,
      scores: pointsByEntry.get(entryId)!,
    })),
    { raceOrder: regattaOrder, raceLabel: label },
  ).map((r) => ({ entryId: r.entryId, points: r.total, rank: r.rank, tiebreakNote: r.tiebreakNote }))

  return {
    finishes,
    countedRaceIds: [...countedIds],
    racesCounted,
    divisionResults,
    entryResults,
  }
}
