import type { EditionResult, RegattaEdition, TeamRef } from '../types/api'

/** How a team has done at an event over the years. When several of its boats were there, the best one counts. */
export interface TeamHistory {
  team: TeamRef
  /** How many times it was there. */
  sailed: number
  wins: number
  topThree: number
  best: number
  /** The season of its best place, the latest of several. */
  bestIn: string
  average: number
}

export const resultsOf = (edition: RegattaEdition, team: string): EditionResult[] => edition.results.filter((r) => r.team.slug === team)

/** Every team that was ever there: those with the most wins first, then the most places in the top three, then the best average. */
export function teamHistories(editions: RegattaEdition[]): TeamHistory[] {
  const years = new Map<string, { team: TeamRef; places: { season: string; place: number }[] }>()
  // Newest first, so a school that has changed its name goes by the one it has now.
  for (const { season, results } of [...editions].sort((a, b) => b.startDate.localeCompare(a.startDate))) {
    const here = new Set<string>()
    for (const { team, position } of [...results].sort((a, b) => a.position - b.position)) {
      if (here.has(team.slug)) continue
      here.add(team.slug)
      const own = years.get(team.slug) ?? { team, places: [] }
      own.places.push({ season, place: position })
      years.set(team.slug, own)
    }
  }
  return [...years.values()]
    .map(({ team, places }): TeamHistory => {
      const best = places.reduce((a, b) => (b.place < a.place ? b : a))
      return {
        team,
        sailed: places.length,
        wins: places.filter((p) => p.place === 1).length,
        topThree: places.filter((p) => p.place <= 3).length,
        best: best.place,
        bestIn: best.season,
        average: places.reduce((sum, p) => sum + p.place, 0) / places.length,
      }
    })
    .sort((a, b) => b.wins - a.wins || b.topThree - a.topThree || a.average - b.average || a.team.schoolName.localeCompare(b.team.schoolName))
}

/** A regatta's name with nothing left out but the year: "78th Professor Erwin Schell Trophy" is "professor erwin schell trophy". */
export const plainName = (name: string) =>
  name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/\b(?:19|20)\d\d\b|\b\d+(?:st|nd|rd|th)\b|\b(?:the|annual|regatta)\b/g, ' ')
    .replace(/[^a-z0-9#]+/g, ' ')
    .trim()

/** What else it has been called, most often first, and of those as often, newest first. */
export function otherNamesOf(name: string, editions: RegattaEdition[]): string[] {
  const others = Map.groupBy(editions.map((e) => e.name), plainName)
  others.delete(plainName(name))
  return [...others.values()].sort((a, b) => b.length - a.length).map(([first]) => first!)
}
