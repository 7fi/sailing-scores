/**
 * Ranking a team racing regatta: which races count, the teams' records, and ties (ICSA Procedural Rule 25,
 * over RRS D4). Pure: the caller loads the races and saves the ranks and notes.
 *
 * Where the rule leaves something open, the comment on that step says what it's taken to mean; the README
 * lists them all.
 */
import type { TeamRaceResult, TeamRecord } from '../types/api'

export interface RankedRound {
  /** Only breaks ties; its races aren't in the records. */
  sailOff: boolean
  /** The scorer ended it before every race was sailed. */
  ended: boolean
  /** First of the places its teams are sailing for (1 for a final four, 5 for the next four); null if it's for everyone. */
  placesFrom: number | null
}

export interface RankedRace {
  /** Which round it's in, by index. */
  round: number
  entryIds: [number, number]
  /** Null until it's sailed. */
  result: TeamRaceResult | null
  /** Each team's points in it, with penalties. */
  points: [number, number]
}

/** An order the scorer set for teams the rules leave tied. It only applies to a tie of exactly these teams. */
export interface HandOrder {
  entryIds: number[]
  note: string | null
}

export interface TeamRankingInput {
  entryIds: number[]
  /** In sailing order. */
  rounds: RankedRound[]
  races: RankedRace[]
  /** Wins and losses added or taken off by penalties on a team's record. */
  changes: { entryId: number; wins: number; losses: number }[]
  /** How many teams go on from here, to another round or regatta (PR 25(e)'s qualifying places). */
  qualifiers: number | null
  handOrders: HandOrder[]
}

export interface TeamRank {
  entryId: number
  rank: number
  /** The part of the ranking it's in, from 1, where the teams were split up. */
  group: number
  record: TeamRecord
  tiebreakNote: string | null
}

/** Teams that are level, and what the rules want done about it. */
export interface TeamTie {
  entryIds: number[]
  /** The first place they're tied for. */
  place: number
  /**
   * sail_off: the rules call for one, and until it's sailed the next tiebreak decides.
   * future_sail_off: nothing here can break it, so the regatta chair schedules one (PR 25(e)(iii)).
   * stands: they share the place.
   * by_hand: the scorer has set the order.
   */
  need: 'sail_off' | 'future_sail_off' | 'stands' | 'by_hand'
  /** Some of them still have races to sail, so it may sort itself out. */
  racing: boolean
}

export interface TeamRanking {
  /** Best first. Empty until a race is sailed. */
  teams: TeamRank[]
  /** For each round, whether its races are in the records. */
  counted: boolean[]
  ties: TeamTie[]
  minimum: RegattaMinimum
}

/** What it takes to be a regatta: 80% of one round robin of every team, or 6 races, whichever is more (PR 25(a)). */
export interface RegattaMinimum {
  met: boolean
  races: number
  racesNeeded: number
  /** Pairs of teams that have raced each other. */
  pairs: number
  pairsNeeded: number
}

const TROPHY_PLACES = 3
const MINIMUM_RACES = 6
const MINIMUM_SHARE = 0.8

const pairKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`)
const same = (a: number, b: number) => Math.abs(a - b) < 1e-9
const number = (n: number) => String(Math.round(n * 100) / 100).replace('-', '−')
const record = (r: TeamRecord) => [r.wins, r.losses, ...(r.ties ? [r.ties] : [])].map(number).join('–')

/**
 * Which rounds' races are in the records. A round cut short doesn't count (PR 25(c)), except the first, which
 * counts from 80% (RRS D4.3(b)). A round is first if none of its teams raced in one before it, so every pool of a
 * regatta that starts in pools is. When nothing else would count, a first round below 80% does too: there has to be
 * some ranking, and `minimum` says the regatta fell short.
 */
export function countedRounds(rounds: RankedRound[], races: RankedRace[]): boolean[] {
  const inRound = rounds.map((_, i) => races.filter((r) => r.round === i))
  const teamsIn = inRound.map((rs) => new Set(rs.flatMap((r) => r.entryIds)))
  const sailed = inRound.map((rs) => rs.filter((r) => r.result).length)
  const isFirst = rounds.map((_, i) => !rounds.some((r, j) => j < i && !r.sailOff && [...teamsIn[i]!].some((t) => teamsIn[j]!.has(t))))
  const counted = rounds.map((r, i) => {
    if (r.sailOff) return false
    if (!r.ended || sailed[i] === inRound[i]!.length) return true
    return isFirst[i]! && sailed[i]! / inRound[i]!.length >= MINIMUM_SHARE - 1e-9
  })
  if (counted.some((c, i) => c && sailed[i])) return counted
  return counted.map((c, i) => c || (!rounds[i]!.sailOff && isFirst[i]!))
}

/**
 * The parts of the ranking, best first. A team is in the part its latest round for places was for, and a later round
 * goes ahead of an earlier one for the same places: a final four (from 1st), then the rest of a top eight (also from
 * 1st). Teams in no such round go where the others leave room for them all (between 1st to 4th and 9th on), or last.
 */
function parts(entryIds: number[], rounds: RankedRound[], races: RankedRace[]): number[][] {
  const roundOf = new Map(
    entryIds.map((id) => [id, rounds.findLastIndex((r, i) => r.placesFrom != null && races.some((x) => x.round === i && x.entryIds.includes(id)))]),
  )
  const byRound = Map.groupBy(entryIds, (id) => roundOf.get(id)!)
  const from = (round: number) => rounds[round]!.placesFrom!
  const placed = [...byRound.keys()].filter((round) => round >= 0).sort((a, b) => from(a) - from(b) || b - a)
  const rest = byRound.get(-1) ?? []

  const list: number[][] = []
  let place = 1
  let left = rest.length
  for (const round of placed) {
    if (left && from(round) - place >= left) {
      list.push(rest)
      place += left
      left = 0
    }
    list.push(byRound.get(round)!)
    place += byRound.get(round)!.length
  }
  return left ? [...list, rest] : list
}

export function rankTeams(input: TeamRankingInput): TeamRanking {
  const counted = countedRounds(input.rounds, input.races)
  const teams = input.races.some((r) => r.result) ? rankParts(parts(input.entryIds, input.rounds, input.races), input, counted) : { teams: [], ties: [] }
  return { ...teams, counted, minimum: regattaMinimum(input, counted) }
}

function regattaMinimum({ entryIds, races }: TeamRankingInput, counted: boolean[]): RegattaMinimum {
  const sailed = races.filter((r) => r.result && counted[r.round])
  const pairs = new Set(sailed.map((r) => pairKey(...r.entryIds))).size
  const pairsNeeded = Math.ceil((MINIMUM_SHARE * entryIds.length * (entryIds.length - 1)) / 2 - 1e-9)
  return { met: entryIds.length > 1 && sailed.length >= MINIMUM_RACES && pairs >= pairsNeeded, races: sailed.length, racesNeeded: MINIMUM_RACES, pairs, pairsNeeded }
}

interface Step {
  /** The tied teams in the order this step puts them, those it can't tell apart together. */
  groups: number[][]
  /** What it was for one team: "races between them (won 2)". */
  words: (id: number) => string
}

/** Rank the teams within each part, given the parts. Exported to check it against techscore's rankings. */
export function rankParts(partList: number[][], input: TeamRankingInput, counted: boolean[]): Pick<TeamRanking, 'teams' | 'ties'> {
  const sailed = input.races.filter((r) => r.result && counted[r.round])
  const out: TeamRank[] = []
  const ties: TeamTie[] = []

  // ---------------------------------------------------------- records
  const winsIn = (races: RankedRace[], id: number) => races.filter((r) => r.entryIds[r.result === 'team1' ? 0 : 1] === id && r.result !== 'tie').length
  const pointsIn = (races: RankedRace[], id: number) => races.reduce((sum, r) => sum + (r.entryIds[0] === id ? r.points[0] : r.entryIds[1] === id ? r.points[1] : 0), 0)
  const racesOf = (id: number) => sailed.filter((r) => r.entryIds.includes(id))
  const records = new Map(
    input.entryIds.map((id) => {
      const mine = racesOf(id)
      const wins = winsIn(mine, id)
      const ties = mine.filter((r) => r.result === 'tie').length
      const change = input.changes.filter((c) => c.entryId === id)
      const plus = (what: 'wins' | 'losses') => change.reduce((sum, c) => sum + c[what], 0)
      return [id, { wins: wins + plus('wins'), losses: mine.length - wins - ties + plus('losses'), ties }]
    }),
  )

  // ---------------------------------------------------------- tiebreaks
  const between = (races: RankedRace[], ids: number[]) => races.filter((r) => r.entryIds.every((id) => ids.includes(id)))
  const allMet = (races: RankedRace[], ids: number[]) => {
    const met = new Set(races.map((r) => pairKey(...r.entryIds)))
    return ids.every((a, i) => ids.slice(i + 1).every((b) => met.has(pairKey(a, b))))
  }
  /** Teams by a number each, lowest first or highest first. */
  const order = (ids: number[], value: (id: number) => number, high = false): number[][] => {
    const values = new Map(ids.map((id) => [id, value(id)]))
    const groups: number[][] = []
    for (const id of ids.toSorted((a, b) => (values.get(a)! - values.get(b)!) * (high ? -1 : 1))) {
      const last = groups.at(-1)
      if (last && same(values.get(last[0]!)!, values.get(id)!)) last.push(id)
      else groups.push([id])
    }
    return groups
  }

  /** "Most races won in all races between the tied teams": a count, even if some met more often. A tied race isn't won. */
  const headToHead = (ids: number[]): Step => {
    const races = between(sailed, ids)
    return { groups: order(ids, (id) => winsIn(races, id), true), words: (id) => `races between them (won ${winsIn(races, id)})` }
  }
  /** "Fewest points scored in all races between the tied teams": their total, penalties included. */
  const headToHeadPoints = (ids: number[]): Step => {
    const races = between(sailed, ids)
    return { groups: order(ids, (id) => pointsIn(races, id)), words: (id) => `points in races between them (${number(pointsIn(races, id))})` }
  }
  /** Points against teams all of them have raced. Per race, since teams that didn't all meet have rarely raced equally often. */
  const commonOpponents = (ids: number[]): Step => {
    const opponents = input.entryIds.filter((o) => !ids.includes(o) && ids.every((id) => sailed.some((r) => r.entryIds.includes(o) && r.entryIds.includes(id))))
    const average = (id: number) => {
      const races = racesOf(id).filter((r) => r.entryIds.some((o) => opponents.includes(o)))
      return races.length ? pointsIn(races, id) / races.length : 0
    }
    return { groups: order(ids, average), words: (id) => `points a race against common opponents (${number(average(id))})` }
  }

  /**
   * A sail-off is a full round robin of the tied teams. One made for the purpose comes first, if it was after the last
   * round any of them raced in: an earlier one broke an earlier tie, and no race counts for two purposes. Otherwise the
   * races of a round cut short serve as one (PR 25(d)(ii)).
   */
  const sailOffBetween = (ids: number[]): (Step & { made: boolean }) | null => {
    const lastRound = Math.max(-1, ...sailed.filter((r) => r.entryIds.some((id) => ids.includes(id))).map((r) => r.round))
    const made = between(input.races, ids).filter((r) => r.result && input.rounds[r.round]!.sailOff && r.round > lastRound)
    if (allMet(made, ids)) return { made: true, groups: order(ids, (id) => winsIn(made, id), true), words: (id) => `a sail-off (won ${winsIn(made, id)})` }
    const unfinished = between(input.races, ids).filter((r) => r.result && !counted[r.round] && !input.rounds[r.round]!.sailOff)
    if (!allMet(unfinished, ids)) return null
    return { made: false, groups: order(ids, (id) => winsIn(unfinished, id), true), words: (id) => `races of an unfinished round, as a sail-off (won ${winsIn(unfinished, id)})` }
  }
  const handOrder = (ids: number[]) => input.handOrders.find((h) => h.entryIds.length === ids.length && h.entryIds.every((id) => ids.includes(id)))
  const stillRacing = (ids: number[]) => input.races.some((r) => !r.result && !input.rounds[r.round]!.ended && !input.rounds[r.round]!.sailOff && r.entryIds.some((id) => ids.includes(id)))

  /**
   * PR 25(e) for teams tied from `place` on. When a step partly breaks a tie, the teams left start again from the first
   * one, with the places they're now tied for, but not another sail-off (`sailedOff`). `called`: a sail-off is already
   * called for among these teams, so their remainders aren't reported as ties of their own.
   */
  function breakTie(ids: number[], place: number, group: number, why: Map<number, string[]>, state: { sailedOff: boolean; called: boolean }) {
    const tied = record(records.get(ids[0]!)!)
    if (ids.length === 1) {
      const steps = why.get(ids[0]!) ?? []
      out.push({ entryId: ids[0]!, rank: place, group, record: records.get(ids[0]!)!, tiebreakNote: steps.length ? `Tied at ${tied}: broken by ${steps.join(', then ')}` : null })
      return
    }
    const sailOff = state.sailedOff ? null : sailOffBetween(ids)
    // A sail-off is only held for a place that matters, so one that was sailed says this place does.
    const qualifying = (input.qualifiers != null && place <= input.qualifiers && place + ids.length - 1 > input.qualifiers) || !!sailOff?.made
    const trophy = place <= TROPHY_PLACES
    const met = allMet(sailed, ids)

    /** Split them up as `step` says, or return false if it can't. */
    const apply = (step: Step, next: Partial<typeof state> = {}): boolean => {
      if (step.groups.length < 2) return false
      let at = place
      for (const g of step.groups) {
        breakTie(g, at, group, new Map(g.map((id) => [id, [...(why.get(id) ?? []), step.words(id)]])), { ...state, ...next })
        at += g.length
      }
      return true
    }
    const byHand = (): boolean => {
      const hand = handOrder(ids)
      if (!hand) return false
      ties.push({ entryIds: ids, place, need: 'by_hand', racing: stillRacing(ids) })
      return apply({ groups: hand.entryIds.map((id) => [id]), words: () => `an order set by hand${hand.note ? ` (${hand.note})` : ''}` })
    }

    const held = state.sailedOff || !!sailOff
    let called = state.called
    if (trophy || qualifying) {
      if (met && apply(headToHead(ids))) return
      if (sailOff && apply(sailOff, { sailedOff: true })) return
      if (!held) {
        if (byHand()) return
        if (!called) ties.push({ entryIds: ids, place, need: 'sail_off', racing: stillRacing(ids) })
        called = true
      }
      if (apply(met ? headToHeadPoints(ids) : commonOpponents(ids), { sailedOff: held, called })) return
    } else if (apply(headToHead(ids)) || apply(headToHeadPoints(ids))) return

    // Level to the end. After a sail-off, a qualifying place gets another one later; so does a trophy between teams that never met.
    if (byHand()) return
    const later = qualifying || (trophy && !met)
    const racing = stillRacing(ids)
    if (!called) ties.push({ entryIds: ids, place, need: later ? 'future_sail_off' : 'stands', racing })
    // Teams with races to come aren't tied for good, so there's nothing to say yet.
    const left = racing ? null : called ? 'the rules call for a sail-off' : later ? 'only a later sail-off can break it' : 'the tie stands'
    for (const id of ids) {
      const steps = why.get(id) ?? []
      const note = [steps.length ? `partly broken by ${steps.join(', then ')}` : null, left].filter(Boolean).join(', then ')
      out.push({ entryId: id, rank: place, group, record: records.get(id)!, tiebreakNote: note ? `Tied at ${tied}: ${note}` : null })
    }
  }

  let place = 1
  partList.forEach((ids, i) => {
    // By wins, or by the share of races won if the teams haven't all sailed the same number (RRS D4.3(a)).
    const even = new Set(ids.map((id) => racesOf(id).length)).size === 1
    const share = (r: TeamRecord) => (r.wins + r.losses + r.ties > 0 ? r.wins / (r.wins + r.losses + r.ties) : 0)
    for (const tied of order(ids, (id) => (even ? records.get(id)!.wins : share(records.get(id)!)), true)) {
      breakTie(tied, place, i + 1, new Map(), { sailedOff: false, called: false })
      place += tied.length
    }
  })
  return { teams: out, ties }
}
