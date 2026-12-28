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

/** A place the scorer gave a team, whatever the rules say: it won the final of a bracket, say. */
export interface SetPlace {
  entryId: number
  place: number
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
  setPlaces: SetPlace[]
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

/** Teams ranked among themselves, and the places they're ranked for: usually a row, but it can have a gap. */
export interface RankingPart {
  entryIds: number[]
  slots: { place: number; group: number }[]
}

/** Parts that take up the places one after another. */
export function inARow(lists: number[][]): RankingPart[] {
  let place = 1
  return lists.map((entryIds, i) => ({ entryIds, slots: entryIds.map(() => ({ place: place++, group: i + 1 })) }))
}

/**
 * The parts of the ranking. A team is in the part its latest round for places was for, and a later round goes ahead
 * of an earlier one for the same places: a final four (from 1st), then the rest of a top eight (also from 1st). Teams
 * in no such round fill the places left, the best of them first: 1st, when four others sail for 2nd to 5th, and 6th on.
 */
function parts(entryIds: number[], rounds: RankedRound[], races: RankedRace[]): RankingPart[] {
  const roundOf = new Map(
    entryIds.map((id) => [id, rounds.findLastIndex((r, i) => r.placesFrom != null && races.some((x) => x.round === i && x.entryIds.includes(id)))]),
  )
  const byRound = Map.groupBy(entryIds, (id) => roundOf.get(id)!)
  const from = (round: number) => rounds[round]!.placesFrom!
  const placed = [...byRound.keys()].filter((round) => round >= 0).sort((a, b) => from(a) - from(b) || b - a)
  const rest = byRound.get(-1) ?? []

  const list: RankingPart[] = []
  const free: RankingPart['slots'] = []
  let place = 1
  let group = 0
  const take = (n: number) => {
    if (n) group++
    return Array.from({ length: n }, () => ({ place: place++, group }))
  }
  for (const round of placed) {
    free.push(...take(Math.max(0, Math.min(from(round) - place, rest.length - free.length))))
    const teams = byRound.get(round)!
    list.push({ entryIds: teams, slots: take(teams.length) })
  }
  free.push(...take(rest.length - free.length))
  return rest.length ? [...list, { entryIds: rest, slots: free }] : list
}

export function rankTeams(input: TeamRankingInput): TeamRanking {
  const counted = countedRounds(input.rounds, input.races)
  const ranking = input.races.some((r) => r.result) ? rankParts(parts(input.entryIds, input.rounds, input.races), input, counted) : { teams: [], ties: [] }
  return { ...placeByHand(ranking, input.setPlaces), counted, minimum: regattaMinimum(input, counted) }
}

export const PLACES_CLASH = "These places don't fit together. Two teams that share 3rd leave no 4th."

/** Whether places set by hand can all be had among this many teams. Two teams that share 3rd leave no 4th. */
export function placesFit(set: Pick<SetPlace, 'place'>[], teams: number): boolean {
  let next = 1
  return [...Map.groupBy(set, (s) => s.place)].sort(([a], [b]) => a - b).every(([place, sharing]) => {
    const fits = place >= next
    next = place + sharing.length
    return fits && next <= teams + 1
  })
}

/** Give teams the places the scorer set. The others stay in order and take the places left. */
function placeByHand({ teams, ties }: Pick<TeamRanking, 'teams' | 'ties'>, setPlaces: SetPlace[]): Pick<TeamRanking, 'teams' | 'ties'> {
  const set = new Map(setPlaces.filter((s) => teams.some((t) => t.entryId === s.entryId)).map((s) => [s.entryId, s]))
  // They fitted when they were set, but a team may have been taken out since.
  if (!set.size || !placesFit([...set.values()], teams.length)) return { teams, ties }

  const groups = teams.toSorted((a, b) => a.rank - b.rank).map((t) => t.group)
  const at = (t: TeamRank, rank: number): TeamRank => ({ ...t, rank, group: groups[rank - 1]! })
  const taken = new Set([...Map.groupBy(set.values(), (s) => s.place)].flatMap(([place, sharing]) => sharing.map((_, i) => place + i)))
  const free = teams.map((_, i) => i + 1).filter((place) => !taken.has(place))
  const out: TeamRank[] = teams.flatMap((t) => {
    const s = set.get(t.entryId)
    return s ? [{ ...at(t, s.place), tiebreakNote: `Place set by hand${s.note ? `: ${s.note}` : ''}` }] : []
  })
  for (const [rank, level] of Map.groupBy(teams.filter((t) => !set.has(t.entryId)), (t) => t.rank)) {
    const [first] = free.splice(0, level.length)
    // The last one of a tie isn't tied any more, so what its note says no longer goes.
    const alone = level.length === 1 && teams.some((t) => t.rank === rank && set.has(t.entryId))
    out.push(...level.map((t) => ({ ...at(t, first!), ...(alone ? { tiebreakNote: null } : {}) })))
  }
  const placeOf = new Map(out.map((t) => [t.entryId, t.rank]))
  return {
    teams: out.sort((a, b) => a.rank - b.rank),
    ties: ties.flatMap((tie) => {
      const left = tie.entryIds.filter((id) => !set.has(id))
      return left.length > 1 ? [{ ...tie, entryIds: left, place: Math.min(...left.map((id) => placeOf.get(id)!)) }] : []
    }),
  }
}

/**
 * The first of the places these teams would sail for in a round of their own, or null if it wouldn't be for places:
 * it has every team, or some that haven't raced yet. `ranking` is every team, best first. Nearly all later rounds are
 * for places: in 373 of 388 of techscore's, the teams ended up next to each other in the final ranking.
 */
export function placesToSailFor(teams: number[], ranking: number[], races: Pick<RankedRace, 'entryIds' | 'result'>[]): number | null {
  const raced = new Set(races.filter((r) => r.result).flatMap((r) => r.entryIds))
  if (!teams.length || teams.length >= ranking.length || !teams.every((id) => raced.has(id))) return null
  return ranking.findIndex((id) => teams.includes(id)) + 1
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
export function rankParts(partList: RankingPart[], input: TeamRankingInput, counted: boolean[]): Pick<TeamRanking, 'teams' | 'ties'> {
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
  /**
   * "All races between the tied teams". Sail-offs are among them, as at the 2025 nationals, where points from the first
   * round and the sail-off together broke a tie for the last two places in the top eight. One that only some of these
   * teams sailed isn't: it broke a tie among those.
   */
  const meetings = (ids: number[]) => {
    const sailOffs = between(input.races, ids).filter((r) => r.result && input.rounds[r.round]!.sailOff)
    return [...between(sailed, ids), ...(allMet(sailOffs, ids) ? sailOffs : [])]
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
  const headToHead = (ids: number[], races = meetings(ids)): Step => ({
    groups: order(ids, (id) => winsIn(races, id), true),
    words: (id) => `races between them (won ${winsIn(races, id)})`,
  })
  /** "Fewest points scored in all races between the tied teams": their total, penalties included. */
  const headToHeadPoints = (ids: number[]): Step => {
    const races = meetings(ids)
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
   * round any of them raced in: an earlier one broke an earlier tie, and is only among the races between them now. Otherwise
   * the races of a round cut short serve as one (PR 25(d)(ii)).
   */
  const sailOffBetween = (ids: number[]): (Step & { made: boolean; before: RankedRace[] }) | null => {
    const lastRound = Math.max(-1, ...sailed.filter((r) => r.entryIds.some((id) => ids.includes(id))).map((r) => r.round))
    const made = between(input.races, ids).filter((r) => r.result && input.rounds[r.round]!.sailOff && r.round > lastRound)
    if (allMet(made, ids)) return { made: true, before: meetings(ids).filter((r) => !made.includes(r)), groups: order(ids, (id) => winsIn(made, id), true), words: (id) => `a sail-off (won ${winsIn(made, id)})` }
    const unfinished = between(input.races, ids).filter((r) => r.result && !counted[r.round] && !input.rounds[r.round]!.sailOff)
    if (!allMet(unfinished, ids)) return null
    return { made: false, before: meetings(ids), groups: order(ids, (id) => winsIn(unfinished, id), true), words: (id) => `races of an unfinished round, as a sail-off (won ${winsIn(unfinished, id)})` }
  }
  const handOrder = (ids: number[]) => input.handOrders.find((h) => h.entryIds.length === ids.length && h.entryIds.every((id) => ids.includes(id)))
  const stillRacing = (ids: number[]) => input.races.some((r) => !r.result && !input.rounds[r.round]!.ended && !input.rounds[r.round]!.sailOff && r.entryIds.some((id) => ids.includes(id)))

  /**
   * PR 25(e) for teams tied from `slots[at]` on. When a step partly breaks a tie, the teams left start again from the first
   * one, with the places they're now tied for, but not another sail-off (`sailedOff`). `called`: a sail-off is already
   * called for among these teams, so their remainders aren't reported as ties of their own.
   */
  function breakTie(ids: number[], slots: RankingPart['slots'], at: number, why: Map<number, string[]>, state: { sailedOff: boolean; called: boolean }) {
    const { place, group } = slots[at]!
    const tied = record(records.get(ids[0]!)!)
    if (ids.length === 1) {
      const steps = why.get(ids[0]!) ?? []
      out.push({ entryId: ids[0]!, rank: place, group, record: records.get(ids[0]!)!, tiebreakNote: steps.length ? `Tied at ${tied}: broken by ${steps.join(', then ')}` : null })
      return
    }
    const sailOff = state.sailedOff ? null : sailOffBetween(ids)
    // A sail-off is only held for a place that matters, so one that was sailed says this place does.
    const qualifying = (input.qualifiers != null && place <= input.qualifiers && slots[at + ids.length - 1]!.place > input.qualifiers) || !!sailOff?.made
    const trophy = place <= TROPHY_PLACES
    const met = allMet(sailed, ids)

    /** Split them up as `step` says, or return false if it can't. */
    const apply = (step: Step, change: Partial<typeof state> = {}): boolean => {
      if (step.groups.length < 2) return false
      let next = at
      for (const g of step.groups) {
        breakTie(g, slots, next, new Map(g.map((id) => [id, [...(why.get(id) ?? []), step.words(id)]])), { ...state, ...change })
        next += g.length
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
      // If they were level before the sail-off, counting it in comes to the same as going by it, so say it was that.
      const decidedBefore = !sailOff || headToHead(ids, sailOff.before).groups.length > 1
      if (met && decidedBefore && apply(headToHead(ids), { sailedOff: state.sailedOff || !!sailOff?.made })) return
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

  for (const { entryIds: ids, slots } of partList) {
    // By wins, or by the share of races won if the teams haven't all sailed the same number (RRS D4.3(a)).
    const even = new Set(ids.map((id) => racesOf(id).length)).size === 1
    const share = (r: TeamRecord) => (r.wins + r.losses + r.ties > 0 ? r.wins / (r.wins + r.losses + r.ties) : 0)
    let at = 0
    for (const tied of order(ids, (id) => (even ? records.get(id)!.wins : share(records.get(id)!)), true)) {
      breakTie(tied, slots, at, new Map(), { sailedOff: false, called: false })
      at += tied.length
    }
  }
  return { teams: out.sort((a, b) => a.rank - b.rank), ties }
}
