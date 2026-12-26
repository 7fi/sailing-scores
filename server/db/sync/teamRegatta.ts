/**
 * Turn a team racing regatta's techscore pages into this site's rows: teams, rounds, races, penalties
 * and who sailed. The ranking, the records and who won each race are techscore's own: they depend on
 * umpires' decisions and tiebreaks that the pages only partly show, so nothing here is scored again.
 */
import type { TeamRaceResult } from '../../../shared/types/api'
import type { PageSailor } from '../import/sailorsPage'
import {
  parseTeamCrews,
  parseTeamRaces,
  parseTeamRanking,
  parseTeamRotation,
  parseTeamSailors,
  type IndexSailor,
  type PageBoat,
  type PagePenalty,
  type PageRace,
  type RankedTeam,
  type TeamName,
} from './teamPages'

/** The regatta's pages, null where techscore has none (yet). */
export interface TeamPages {
  main: string | null
  fullScores: string | null
  all: string | null
  sailors: string | null
  rotations: string | null
}

export interface BuiltTeamRegatta {
  /** In order of the ranking once there is one. */
  entries: (TeamName & { name: string })[]
  /** For each entry; empty before there's a ranking. */
  results: Pick<RankedTeam, 'place' | 'tiebreak' | 'wins' | 'losses' | 'ties' | 'group'>[]
  /** `counted` is false for a sail-off, which breaks a tie but isn't in the teams' records. */
  rounds: { name: string; counted: boolean }[]
  /** Rows refer to `rounds` and `entries` by index. In order of number. */
  races: {
    round: number
    number: number
    entries: [number, number]
    result: TeamRaceResult | null
    places: [string | null, string | null]
    codes: [string | null, string | null]
    flight: number | null
    boat: string | null
    boats: [PageBoat[], PageBoat[]] | null
  }[]
  penalties: { entry: number; race: string; type: string; amount: string; comment: string | null }[]
  /** Each sailor in each race, once. */
  rp: { entry: number; race: number; division: 'A' | 'B' | 'C'; sailorKey: string; role: 'skipper' | 'crew' }[]
  sailors: Map<string, PageSailor>
  /** Names on the sailors page that aren't on the main page, or whose race wasn't found. */
  rpUnmatched: number
  /** Teams whose published record isn't the races they won and lost, however the rounds are counted. */
  recordsOff: number
}

const teamKey = (t: Pick<TeamName, 'teamLink' | 'boatName'>) => `${t.teamLink}|${t.boatName.toLowerCase()}`
const pairKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`)
const SAIL_OFF = /\bsail[\s-]*offs?\b/i

interface Tally {
  wins: number
  losses: number
  ties: number
}

/** What a penalty on a team's record changes: "-2 wins, +2 losses". Nothing for one in a race ("8 points"). */
export function recordChange(amount: string): Pick<Tally, 'wins' | 'losses'> {
  const of = (what: string) => Number(new RegExp(`([+-]?\\d*\\.?\\d+)\\s+${what}`, 'i').exec(amount)?.[1] ?? 0)
  return { wins: of('win'), losses: of('loss') }
}

/**
 * Which rounds count towards the records. Techscore leaves sail-offs out, but doesn't say which rounds
 * those are, and hosts don't always call them that. So: the fewest rounds that, left out, make every
 * team's races add up to its record, with rounds named as sail-offs and later ones tried first.
 */
export function countedRounds(
  rounds: string[],
  races: { round: number; entries: [number, number]; result: TeamRaceResult | null }[],
  records: Tally[],
  changes: Pick<Tally, 'wins' | 'losses'>[],
): { counted: boolean[]; recordsOff: number } {
  // How far each team's races are from its record, as (wins, losses, ties) for each team in one list.
  const none = () => new Array<number>(records.length * 3).fill(0)
  const perRound = rounds.map(none)
  for (const r of races) {
    if (!r.result) continue
    const sides = r.result === 'tie' ? [2, 2] : r.result === 'team1' ? [0, 1] : [1, 0]
    r.entries.forEach((entry, i) => entry < records.length && perRound[r.round]![entry * 3 + sides[i]!]!++)
  }
  const all = none()
  for (const round of perRound) round.forEach((n, i) => (all[i]! += n))
  records.forEach((r, i) => {
    all[i * 3]! += (changes[i]?.wins ?? 0) - r.wins
    all[i * 3 + 1]! += (changes[i]?.losses ?? 0) - r.losses
    all[i * 3 + 2]! -= r.ties
  })
  const without = (out: number[]) => all.map((n, i) => out.reduce((sum, r) => sum - perRound[r]![i]!, n))
  const adds = (out: number[]) => without(out).every((n) => Math.abs(n) < 0.01)
  const result = (out: number[]) => {
    const off = without(out)
    return {
      counted: rounds.map((_, i) => !out.includes(i)),
      recordsOff: records.filter((_, i) => off.slice(i * 3, i * 3 + 3).some((n) => Math.abs(n) >= 0.01)).length,
    }
  }

  if (adds([])) return result([])
  const named = rounds.flatMap((name, i) => (SAIL_OFF.test(name) ? [i] : []))
  if (named.length && adds(named)) return result(named)
  const order = [...named.toReversed(), ...rounds.map((_, i) => i).filter((i) => !named.includes(i)).toReversed()]
  const choose = (size: number, from: number, out: number[]): number[] | null => {
    if (out.length === size) return adds(out) ? out : null
    for (let i = from; i < order.length; i++) {
      const found = choose(size, i + 1, [...out, order[i]!])
      if (found) return found
    }
    return null
  }
  for (const size of [1, 2, 3]) {
    const found = choose(size, 0, [])
    if (found) return result(found)
  }
  // Nothing adds up (some old regattas, or a page caught halfway through an update): go by the names.
  const [every, sailed] = [result([]), result(named)]
  return sailed.recordsOff <= every.recordsOff ? sailed : every
}

/**
 * The sailors in one boat, with who steered: the role they have in the team's list, or for someone who
 * did both there, the skipper is named first. (A lone name can be a crew, and three a boat that changed one.)
 */
function boatCrew(names: string[], team: IndexSailor[]): { key: string; role: 'skipper' | 'crew' }[] {
  return names.flatMap((name, i) => {
    const listed = team.filter((s) => s.shown === name)
    if (!listed.length) return []
    const roles = new Set(listed.map((s) => s.role))
    const role = roles.size === 1 ? [...roles][0]! : i ? 'crew' : 'skipper'
    // Techscore sometimes has two records of one person; the one listed in this role is meant.
    return [{ key: (listed.find((s) => s.role === role) ?? listed[0]!).key, role }]
  })
}

export function buildTeamRegatta(pages: TeamPages): BuiltTeamRegatta {
  const ranking = pages.fullScores ? parseTeamRanking(pages.fullScores) : null
  const rotation = pages.rotations ? parseTeamRotation(pages.rotations) : []
  // The all-races page lists races still to sail too. Before it's up, the rotation does.
  const listed = pages.all ? parseTeamRaces(pages.all) : []
  const pageRaces: PageRace[] = listed.length
    ? listed
    : rotation.map((r) => ({ round: r.round, number: r.number, teams: r.teams, winner: null, places: [null, null], codes: [null, null] }))

  // ---------------------------------------------------------- teams
  const entries: BuiltTeamRegatta['entries'] = []
  const entryOf = new Map<string, number>()
  const add = (t: TeamName) => {
    const key = teamKey(t)
    if (!entryOf.has(key)) entryOf.set(key, entries.push({ teamLink: t.teamLink, school: t.school, burgee: t.burgee, boatName: t.boatName, name: t.boatName.slice(0, 96) }) - 1)
    return entryOf.get(key)!
  }
  const entryOfId = new Map((ranking?.teams ?? []).map((t) => [t.id, add(t)]))
  for (const r of pageRaces) r.teams.forEach(add)

  // ---------------------------------------------------------- rounds and races
  const roundNames: string[] = []
  const round = (name: string) => {
    const i = roundNames.indexOf(name)
    return i >= 0 ? i : roundNames.push(name) - 1
  }
  // Boats are found by who's racing, not by race number, since hosts reorder races after posting the rotation.
  // Two teams meet once in a round; a section of the rotation can cover several rounds, so the round may not match.
  const posted = Map.groupBy(rotation, (r) => pairKey(add(r.teams[0]), add(r.teams[1])))
  const takeBoats = (r: PageRace) => {
    const left = posted.get(pairKey(add(r.teams[0]), add(r.teams[1]))) ?? []
    const found = left.find((p) => p.round === r.round) ?? left.find((p) => p.number === r.number) ?? left.find((p) => !roundNames.includes(p.round))
    if (found) left.splice(left.indexOf(found), 1)
    return found
  }
  // A race's number is its own, but techscore has let one be used again in another round.
  const seen = new Set<number>()
  let free = Math.max(0, ...pageRaces.map((r) => r.number))
  for (const r of pageRaces) round(r.round)
  const races: BuiltTeamRegatta['races'] = pageRaces.map((r) => {
    const pair: [number, number] = [add(r.teams[0]), add(r.teams[1])]
    const boats = takeBoats(r)
    const number = seen.has(r.number) ? ++free : r.number
    seen.add(number)
    return {
      round: round(r.round),
      number,
      entries: pair,
      result: r.winner === 'tie' ? 'tie' : r.winner ? (`team${r.winner}` as const) : null,
      places: r.places,
      codes: r.codes,
      flight: boats?.flight ?? null,
      boat: boats?.boat ?? null,
      boats: boats ? (add(boats.teams[0]) === pair[0] ? boats.boats : [boats.boats[1], boats.boats[0]]) : null,
    }
  })
  races.sort((a, b) => a.number - b.number)

  // ---------------------------------------------------------- records
  const penalties = (ranking?.penalties ?? []).flatMap((p: PagePenalty) => {
    const entry = entryOf.get(teamKey(p))
    return entry == null ? [] : [{ entry, race: p.race, type: p.type, amount: p.amount, comment: p.comment }]
  })
  const results = (ranking?.teams ?? []).map(({ place, tiebreak, wins, losses, ties, group }) => ({ place, tiebreak, wins, losses, ties, group }))
  const changes = results.map((_, i) =>
    penalties.filter((p) => p.entry === i).map((p) => recordChange(p.amount)).reduce((a, b) => ({ wins: a.wins + b.wins, losses: a.losses + b.losses }), { wins: 0, losses: 0 }),
  )
  const { counted, recordsOff } = countedRounds(roundNames, races, results, changes)

  // ---------------------------------------------------------- who sailed
  const listedSailors = pages.main ? parseTeamSailors(pages.main) : new Map<string, IndexSailor[]>()
  const raceOf = new Map<string, number[]>()
  races.forEach((r, i) => {
    const key = `${roundNames[r.round]}|${pairKey(...r.entries)}`
    raceOf.set(key, [...(raceOf.get(key) ?? []), i])
  })
  const sailors = new Map<string, PageSailor>()
  const rp: BuiltTeamRegatta['rp'] = []
  const aboard = new Set<string>()
  let rpUnmatched = 0
  for (const crews of pages.sailors ? parseTeamCrews(pages.sailors) : []) {
    const [entry, opponent] = [entryOfId.get(crews.team), entryOfId.get(crews.opponent)]
    const sailed = entry == null || opponent == null ? undefined : raceOf.get(`${crews.round}|${pairKey(entry, opponent)}`)
    const team = listedSailors.get(crews.team) ?? []
    for (const boat of crews.boats) {
      const crew = boatCrew(boat.names, team)
      if (!sailed) {
        rpUnmatched += boat.names.length
        continue
      }
      rpUnmatched += boat.names.length - crew.length
      for (const { key, role } of crew) {
        const { link, name, gradYear } = team.find((s) => s.key === key)!
        sailors.set(key, { link, name, gradYear })
        for (const race of sailed) {
          if (aboard.has(`${race}|${key}`)) continue
          aboard.add(`${race}|${key}`)
          rp.push({ entry: entry!, race, division: boat.division, sailorKey: key, role })
        }
      }
    }
  }

  return {
    entries,
    results,
    rounds: roundNames.map((name, i) => ({ name: name.slice(0, 128), counted: counted[i]! })),
    races,
    penalties,
    rp,
    sailors,
    rpUnmatched,
    recordsOff,
  }
}
