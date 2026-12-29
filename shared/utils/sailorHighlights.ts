/**
 * What stands out in a sailor's races: their best, and how they usually sail. Each says nothing (null) when there are too few
 * races to go by. In team racing a good race is one their team won.
 */
import type { SailorFinishes, SailorHighlights } from '../types/api'
import { leftOut, shareBeaten, tallyRaces, type StatRace } from './sailorStats'

/** How many races or regattas it takes to say each thing. */
const LEAST = { atBest: 4, wins: 2, run: 3, usual: 10, bounce: 10, thirds: { races: 6, regattas: 3 } } as const

const mean = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0) / numbers.length
/** The one with the highest number: the later one, of two as good. */
const highest = <T>(list: T[], of: (t: T) => number) => list.reduce<T | null>((best, t) => (best && of(best) > of(t) ? best : t), null)
const isGood = (r: StatRace) => shareBeaten(r) >= 0.5

/** `all`: a sailor's races of one kind, in the order they were sailed. `picked`: those of them the page is about. */
export function sailorHighlights(all: StatRace[], picked: StatRace[] = all): SailorHighlights {
  const about = new Set(picked)
  const sailed = all.filter((r) => !leftOut(r))
  const races = sailed.filter((r) => about.has(r))
  const team = races[0]?.kind === 'team'
  const regattas = [...Map.groupBy(races, (r) => r.regattaId).values()].map((same) => ({ regatta: same[0]!.regatta, tally: tallyRaces(same)!, races: same }))
  const wins = (r: (typeof regattas)[number]) => r.tally.record?.wins ?? r.tally.firsts

  // With one regatta there's no best.
  const long = regattas.filter((r) => r.races.length >= LEAST.atBest)
  const best = long.length > 1 ? highest(long, (r) => r.tally.share) : null
  const most = highest(regattas.filter((r) => wins(r) >= LEAST.wins), wins)
  return {
    best: best && { regatta: best.regatta, tally: best.tally },
    // In team racing the best one is often also the one with the most wins, and has its record.
    wins: most && !(team && most === best) ? { regatta: most.regatta, won: wins(most), races: most.races.length } : null,
    run: longestRun(sailed, (r) => about.has(r) && (team ? r.outcome === 'win' : r.place != null && r.place <= 3)),
    usual: team ? null : usualPlaces(races),
    bounce: bounceBack(sailed, about),
    // Not in team racing, where the last rounds are often against the best teams.
    thirds: team ? null : firstAndLast(regattas.map((r) => r.races)),
  }
}

/** Good races one after the other, without another in between. */
function longestRun(races: StatRace[], good: (r: StatRace) => boolean): SailorHighlights['run'] {
  let best: StatRace[] = []
  let now: StatRace[] = []
  for (const r of races) {
    now = good(r) ? [...now, r] : []
    if (now.length && now.length >= best.length) best = now
  }
  return best.length >= LEAST.run ? { races: best.length, from: best[0]!.regatta, to: best.at(-1)!.regatta } : null
}

/** The places the middle half of their races ended in. A penalty is behind everyone. */
function usualPlaces(races: StatRace[]): SailorHighlights['usual'] {
  if (races.length < LEAST.usual) return null
  const places = races.map((r) => Math.round(r.place ?? r.fleet + 1)).sort((a, b) => a - b)
  const last = places.length - 1
  return { from: places[Math.floor(last / 4)]!, to: places[Math.ceil((last * 3) / 4)]! }
}

/** How many races ended in the back half (or were lost), and how often the next one at the same regatta was in the front half (or won). */
function bounceBack(sailed: StatRace[], about: Set<StatRace>): SailorHighlights['bounce'] {
  const next = sailed.filter((r, i) => {
    const before = sailed[i - 1]
    return before?.regattaId === r.regattaId && about.has(before) && about.has(r) && !isGood(before)
  })
  const bad = sailed.filter((r) => about.has(r) && !isGood(r)).length
  return next.length >= LEAST.bounce ? { bad, next: next.length, good: next.filter(isGood).length } : null
}

/** Average places in the first and in the last third of what they sailed at each regatta. */
function firstAndLast(regattas: StatRace[][]): SailorHighlights['thirds'] {
  const long = regattas.filter((races) => races.length >= LEAST.thirds.races)
  if (long.length < LEAST.thirds.regattas) return null
  const place = (r: StatRace) => r.points ?? r.place ?? r.fleet + 1
  const third = (races: StatRace[]) => Math.floor(races.length / 3)
  return {
    regattas: long.length,
    first: mean(long.flatMap((races) => races.slice(0, third(races))).map(place)),
    last: mean(long.flatMap((races) => races.slice(-third(races))).map(place)),
  }
}

/** How many races ended in each place, and in none: penalties and races not finished. Null in team racing, which has no places. */
export function finishPlaces(races: StatRace[]): SailorFinishes | null {
  const counted = races.filter((r) => r.kind !== 'team' && !leftOut(r))
  if (!counted.length) return null
  const places = counted.flatMap((r) => (r.place == null ? [] : [Math.max(1, Math.round(r.place))]))
  // As far as the usual fleet goes, even if they were never last in it.
  const boats = Math.max(Math.round(mean(counted.map((r) => r.fleet))), ...places)
  return { places: Array.from({ length: boats }, (_, i) => places.filter((p) => p === i + 1).length), none: counted.length - places.length }
}
