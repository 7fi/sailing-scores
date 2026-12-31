/**
 * What stood out at a regatta: who did better or worse than their ratings said, how the lead went, and how it compares with
 * the years before. Each part says nothing (null, or an empty list) when there's too little to go by, or nothing much happened.
 *
 * Where someone was expected to finish comes from the ratings before the first race: how likely each boat is to beat each of
 * the others in every race it sailed, added up over the regatta and put in order. Over the 110 fleet racing championships and
 * ACCs from fall 2022 to 2026, that order and the one they finished in had a rank correlation of 0.76 (nationals), 0.84 (ACCs)
 * and 0.88 (conference championships), and the winner was in the expected top three at 96 of them.
 */
import { raceProgression } from '../scoring/progression'
import { DIVISIONS, type Division } from '../scoring/types'
import type { EntrySailor, FullScores, RegattaEdition, RegattaStats, RegattaStatsEntry, RegattaSummary, StandingRow, TeamRacing } from '../types/api'

/** A skipper in a race, with the rating they had before the regatta. */
export interface Helm {
  raceId: number
  entryId: number
  sailor: EntrySailor
  rating: number | null
}

export interface StatsInput {
  regatta: Pick<RegattaSummary, 'divisionCount' | 'singlehanded' | 'scoring'>
  standings: StandingRow[]
  /** Fleet racing only. */
  scores: FullScores | null
  /** Team racing only. */
  racing: TeamRacing | null
  ratings: {
    ratedOn: string | null
    helms: Helm[]
    /** By entry: what to take a skipper of theirs for who has no rating. */
    standIns: Map<number, number>
    /** By entry: how good the team is at team racing. */
    teams: Map<number, number>
    conferences: Map<number, string>
  }
  /** The same event in the years before, newest first. */
  earlier: RegattaEdition[]
}

/** How much it takes to say each thing. */
const LEAST = {
  /** Of the boats, how many need a rating before the expected places mean something. */
  rated: 2 / 3,
  /** Places above or below what was expected. */
  moved: 3,
  races: 4,
  /** Places made up. */
  comeback: 4,
  wins: 3,
  /** Years a team has been in it before a best place is news. */
  years: 3,
} as const
const MOST_BESTS = 4

/** How often the first beats the second. 400 points is 10 to 1, as in ratings/settings.py. */
export const winChance = (rating: number, other: number) => 1 / (1 + 10 ** ((other - rating) / 400))

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
const mean = (list: number[]) => sum(list) / list.length
/** The one with the highest number, the first of several. */
const most = <T>(list: T[], of: (t: T) => number) => list.reduce<T | null>((best, t) => (best && of(best) >= of(t) ? best : t), null)

type Finisher = StandingRow & { position: number }

export function regattaStats(input: StatsInput): { entries: RegattaStatsEntry[]; stats: RegattaStats } {
  const { regatta, ratings, earlier } = input
  const finishers = input.standings.filter((s): s is Finisher => s.position != null)
  const team = regatta.scoring === 'team'
  const races = team ? [] : racesOf(input)
  const expected = team ? expectedByTeam(finishers, ratings.teams) : expectedByRace(finishers, races)

  const entries = finishers.map((s): RegattaStatsEntry => ({
    id: s.entryId,
    name: s.entryName,
    team: s.team,
    ...(regatta.singlehanded ? { sailor: s.sailor ?? null } : {}),
    position: s.position,
    expected: expected?.get(s.entryId) ?? null,
  }))
  const moved = (e: RegattaStatsEntry) => e.expected! - e.position
  // Of two that moved as far, the better finish is the bigger upset, and the higher hopes the bigger letdown.
  const upset = expected && most(entries, (e) => moved(e) - e.position / 1000)
  const letdown = expected && most(entries, (e) => -moved(e) - e.expected! / 1000)
  const progress = input.scores && progressOf(input.standings, input.scores, regatta.divisionCount)
  return {
    entries,
    stats: {
      ratedOn: expected ? ratings.ratedOn : null,
      upset: upset && moved(upset) >= LEAST.moved ? upset.id : null,
      letdown: letdown && !regatta.singlehanded && moved(letdown) <= -LEAST.moved ? letdown.id : null,
      favorite: entries.find((e) => e.expected === 1)?.id ?? null,
      race: expected && !team ? raceUpset(races) : null,
      match: expected && input.racing ? matchUpset(input.racing, ratings.teams) : null,
      lead: progress && leadOf(finishers, progress),
      comeback: progress && comebackOf(finishers, progress),
      wins: winsOf(races, regatta),
      since: earlier.at(-1)?.season ?? null,
      title: titleOf(finishers, earlier, regatta.singlehanded),
      bests: regatta.singlehanded ? [] : bestsOf(finishers, earlier),
      conferences: conferencesOf(entries, ratings.conferences),
    },
  }
}

// ---------------------------------------------------------------- what was expected

interface Boat {
  entryId: number
  division: Division
  place: number | null
  sailors: EntrySailor[]
  /** Null for a skipper without one. */
  rating: number | null
  /** The same with something in its place. */
  strength: number
  /** Its average place, if this race were sailed again and again. */
  expected: number
}
/** Everyone on one starting line. In combined scoring that's every division's boats. */
interface Race {
  name: string
  boats: Boat[]
}

function racesOf({ regatta, scores, ratings }: StatsInput): Race[] {
  if (!scores) return []
  const helmsOf = Map.groupBy(ratings.helms, (h) => `${h.raceId} ${h.entryId}`)
  const known = ratings.helms.flatMap((h) => h.rating ?? [])
  const lowest = known.length ? Math.min(...known) : 0
  const finishesOf = Map.groupBy(scores.finishes, (f) => f.raceId)
  const combined = regatta.scoring === 'combined'
  const lines = Map.groupBy(scores.races.filter((r) => r.counted), (r) => (combined || regatta.divisionCount === 1 ? `${r.number}` : `${r.number}${r.division}`))
  return [...lines].map(([name, races]) => {
    const boats = races.flatMap((r) =>
      (finishesOf.get(r.id) ?? []).map((f): Boat => {
        const helms = helmsOf.get(`${r.id} ${f.entryId}`) ?? []
        const rating = helms.find((h) => h.rating != null)?.rating ?? null
        return { entryId: f.entryId, division: r.division, place: f.place, sailors: helms.map((h) => h.sailor), rating, strength: rating ?? ratings.standIns.get(f.entryId) ?? lowest, expected: 0 }
      }),
    )
    for (const b of boats) b.expected = 1 + sum(boats.map((o) => (o === b ? 0 : winChance(o.strength, b.strength))))
    return { name, boats }
  })
}

/** By entry, from 1. Null when too few of the boats have a rating. */
function expectedByRace(finishers: Finisher[], races: Race[]): Map<number, number> | null {
  const boats = races.flatMap((r) => r.boats)
  if (!boats.length || boats.filter((b) => b.rating != null).length < boats.length * LEAST.rated) return null
  const points = new Map<number, number>()
  for (const b of boats) points.set(b.entryId, (points.get(b.entryId) ?? 0) + b.expected)
  if (!finishers.every((f) => points.has(f.entryId))) return null
  return inOrder(finishers, (f) => points.get(f.entryId)!)
}

function expectedByTeam(finishers: Finisher[], teams: Map<number, number>): Map<number, number> | null {
  const known = finishers.flatMap((f) => teams.get(f.entryId) ?? [])
  if (!known.length || known.length < finishers.length * LEAST.rated) return null
  const lowest = Math.min(...known)
  return inOrder(finishers, (f) => -(teams.get(f.entryId) ?? lowest))
}

const inOrder = (finishers: Finisher[], by: (f: Finisher) => number) =>
  new Map([...finishers].sort((a, b) => by(a) - by(b)).map((f, i) => [f.entryId, i + 1]))

/** The least expected winner of a race: someone from the back half of it. */
function raceUpset(races: Race[]): RegattaStats['race'] {
  const winners = races.flatMap(({ name, boats }) =>
    boats
      .filter((b) => b.place === 1 && b.rating != null && b.sailors.length)
      .map((b) => ({ entryId: b.entryId, race: name, sailors: b.sailors, expected: 1 + boats.filter((o) => o.strength > b.strength).length, of: boats.length })),
  )
  const best = most(winners, (w) => w.expected / w.of)
  return best && best.expected > best.of / 2 ? best : null
}

/** The least expected winner of a team race that was sailed: one with less than a third of a chance. */
function matchUpset({ races, rounds }: TeamRacing, teams: Map<number, number>): RegattaStats['match'] {
  const won = races.flatMap((r) => {
    if (r.result !== 'team1' && r.result !== 'team2') return []
    const [winner, loser] = r.result === 'team1' ? r.entryIds : [r.entryIds[1], r.entryIds[0]]
    const [a, b] = [teams.get(winner), teams.get(loser)]
    // Nobody beat a team that didn't start.
    if (a == null || b == null || r.codes.some((c) => c?.startsWith('DNS,DNS'))) return []
    return [{ winner, loser, chance: winChance(a, b), round: rounds[r.round]?.name ?? '' }]
  })
  const best = most(won, (w) => -w.chance)
  return best && best.chance < 1 / 3 ? best : null
}

// ---------------------------------------------------------------- how it went

/** Everyone's place after each race that all divisions had sailed. */
interface Progress {
  /** Places by entry, after the race with this number. */
  steps: { number: number; places: Map<number, number> }[]
}

function progressOf(standings: StandingRow[], scores: FullScores, divisionCount: number): Progress | null {
  const divisions = DIVISIONS.slice(0, divisionCount) as Division[]
  const { steps, entries } = raceProgression({ entryIds: standings.map((s) => s.entryId), divisions, ...scores })
  const total = new Map(entries.map((e) => [e.entryId, 0]))
  const out: Progress['steps'] = []
  steps.forEach((step, i) => {
    for (const e of entries) total.set(e.entryId, total.get(e.entryId)! + (e.points[i] ?? 0))
    const sailed = steps.slice(0, i + 1)
    // Halfway through a round, the divisions can't be added up.
    if (steps[i + 1]?.number === step.number || !divisions.every((d) => sailed.some((s) => s.division === d && s.number === step.number))) return
    out.push({ number: step.number, places: new Map(entries.map((e) => [e.entryId, 1 + [...total.values()].filter((t) => t < total.get(e.entryId)!).length])) })
  })
  return out.length >= LEAST.races ? { steps: out } : null
}

function leadOf(finishers: Finisher[], { steps }: Progress): RegattaStats['lead'] {
  const winners = finishers.filter((f) => f.position === 1)
  const second = finishers.find((f) => f.position > 1)
  const [winner] = winners
  if (winners.length !== 1 || !winner || winner.points == null || second?.points == null) return null
  let from = steps.length
  while (from > 0 && steps[from - 1]!.places.get(winner.entryId) === 1) from--
  // A penalty after the racing decided it.
  if (from === steps.length) return null
  let changes = 0
  let leaders: number[] = []
  for (const { places } of steps) {
    const now = [...places].filter(([, p]) => p === 1).map(([id]) => id)
    const same = leaders.filter((id) => now.includes(id))
    if (leaders.length && !same.length) changes++
    leaders = same.length ? same : now
  }
  return { margin: second.points - winner.points, from: steps[from]!.number, races: steps.length, changes }
}

function comebackOf(finishers: Finisher[], { steps }: Progress): RegattaStats['comeback'] {
  // After a race or two, anyone can be last.
  const settled = steps.slice(Math.max(1, Math.ceil(steps.length / 4)) - 1, -1)
  const all = finishers.flatMap((f) => settled.map((s) => ({ entryId: f.entryId, place: s.places.get(f.entryId)!, after: s.number, up: s.places.get(f.entryId)! - f.position, position: f.position })))
  // The later they were still that far back, the better.
  const best = most(all, (c) => c.up - c.position / 100 + c.after / 10_000)
  return best && best.up >= LEAST.comeback ? { entryId: best.entryId, place: best.place, after: best.after } : null
}

function winsOf(races: Race[], regatta: StatsInput['regatta']): RegattaStats['wins'] {
  const boats = [...Map.groupBy(races.flatMap((r) => r.boats), (b) => `${b.entryId} ${b.division}`).values()].map((all) => {
    const won = all.filter((b) => b.place === 1)
    const sailors = new Map(won.flatMap((b) => b.sailors.map((s) => [s.slug, s])))
    return { entryId: all[0]!.entryId, division: regatta.divisionCount > 1 ? all[0]!.division : null, won: won.length, races: all.length, sailors: [...sailors.values()] }
  })
  const best = Math.max(0, ...boats.map((b) => b.won))
  const first = boats.filter((b) => b.won === best)
  return best >= LEAST.wins && first.length <= 2 ? first : []
}

// ---------------------------------------------------------------- the years before

function titleOf(finishers: Finisher[], earlier: RegattaEdition[], singlehanded: boolean): RegattaStats['title'] {
  const winners = finishers.filter((f) => f.position === 1)
  const [winner] = winners
  if (winners.length !== 1 || !winner || (singlehanded && !winner.sailor) || earlier.length < LEAST.years) return null
  const won = earlier.map((e) => e.results.some((r) => r.position === 1 && (singlehanded ? r.sailor?.slug === winner.sailor!.slug : r.team.slug === winner.team.slug)))
  const row = won.indexOf(false) < 0 ? won.length : won.indexOf(false)
  return { times: won.filter(Boolean).length, last: earlier[won.indexOf(true)]?.season ?? null, row: row + 1 }
}

/** Teams in the front half that had never done as well, best first. The winner has a line of its own. */
function bestsOf(finishers: Finisher[], earlier: RegattaEdition[]): RegattaStats['bests'] {
  const seen = new Set<string>()
  return finishers
    .filter((f) => !seen.has(f.team.slug) && seen.add(f.team.slug) && f.position > 1 && f.position <= finishers.length / 2)
    .flatMap((f) => {
      const before = earlier.flatMap((e) => {
        const own = e.results.filter((r) => r.team.slug === f.team.slug)
        return own.length ? [{ season: e.season, place: Math.min(...own.map((r) => r.position)) }] : []
      })
      const best = most(before, (b) => -b.place)
      return best && before.length >= LEAST.years && f.position < best.place ? [{ entryId: f.entryId, before: best.place, season: best.season }] : []
    })
    .slice(0, MOST_BESTS)
}

function conferencesOf(entries: RegattaStatsEntry[], conferences: Map<number, string>): RegattaStats['conferences'] {
  const groups = Map.groupBy(entries.filter((e) => conferences.has(e.id)), (e) => conferences.get(e.id)!)
  if (groups.size < 2) return []
  return [...groups]
    .map(([name, own]) => ({ name, teams: own.length, average: mean(own.map((e) => e.position)), expected: own.every((e) => e.expected != null) ? mean(own.map((e) => e.expected!)) : null }))
    .sort((a, b) => a.average - b.average)
}
