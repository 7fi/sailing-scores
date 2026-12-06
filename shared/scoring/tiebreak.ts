import { round1 } from './score'

export interface Competitor {
  entryId: number
  total: number
  /** Points by race id, for the races in scope (one division, or the whole regatta). */
  scores: Map<number, number>
}

export interface Ranked {
  entryId: number
  total: number
  rank: number
  tiebreakNote: string | null
}

type Criterion = (group: Competitor[], ctx: Ctx) => { groups: Competitor[][]; describe: (c: Competitor) => string }

interface Ctx {
  /** Race ids in scope, in sailing order. */
  raceOrder: number[]
  raceLabel: (raceId: number) => string
}

/** Split a sorted list into runs that share the same key. */
function groupBy<T>(sorted: T[], keyOf: (t: T) => string): T[][] {
  const out: T[][] = []
  for (const item of sorted) {
    const last = out[out.length - 1]
    if (last && keyOf(last[0]!) === keyOf(item)) last.push(item)
    else out.push([item])
  }
  return out
}

/** PR 22(d)(i): number of times each team scored better than another of the tied teams. */
const headToHead: Criterion = (group, ctx) => {
  const wins = new Map<number, number>()
  for (const t of group) {
    let n = 0
    for (const raceId of ctx.raceOrder) {
      const mine = t.scores.get(raceId)
      if (mine == null) continue
      for (const o of group) {
        if (o === t) continue
        const theirs = o.scores.get(raceId)
        if (theirs != null && mine < theirs) n++
      }
    }
    wins.set(t.entryId, n)
  }
  const sorted = [...group].sort((a, b) => wins.get(b.entryId)! - wins.get(a.entryId)!)
  return {
    groups: groupBy(sorted, (c) => String(wins.get(c.entryId))),
    describe: (c) => `head-to-head (${wins.get(c.entryId)} better finishes)`,
  }
}

/** PR 22(d)(ii): race scores listed best to worst; first difference wins. */
const bestScores: Criterion = (group) => {
  const lists = new Map(group.map((c) => [c.entryId, [...c.scores.values()].sort((a, b) => a - b)]))
  const cmp = (a: Competitor, b: Competitor) => {
    const la = lists.get(a.entryId)!
    const lb = lists.get(b.entryId)!
    for (let i = 0; i < Math.max(la.length, lb.length); i++) {
      const x = la[i] ?? Infinity
      const y = lb[i] ?? Infinity
      if (x !== y) return x - y
    }
    return 0
  }
  const sorted = [...group].sort(cmp)
  return {
    groups: groupBy(sorted, (c) => lists.get(c.entryId)!.join(',')),
    describe: () => 'best race scores',
  }
}

/** PR 22(d)(iii): scores in the last race where all tied teams received a score. */
const lastRace: Criterion = (group, ctx) => {
  const raceId = [...ctx.raceOrder].reverse().find((r) => group.every((c) => c.scores.has(r)))
  if (raceId == null) return { groups: [group], describe: () => '' }
  const sorted = [...group].sort((a, b) => a.scores.get(raceId)! - b.scores.get(raceId)!)
  return {
    groups: groupBy(sorted, (c) => String(c.scores.get(raceId))),
    describe: (c) => `last race ${ctx.raceLabel(raceId)} (${c.scores.get(raceId)} pts)`,
  }
}

const CRITERIA: Criterion[] = [headToHead, bestScores, lastRace]

interface Resolved {
  members: Competitor[]
  note: string | null
}

/**
 * Apply the tiebreakers in order. When a criterion only partly separates a group,
 * the teams still tied move on to the next criterion.
 */
function resolve(group: Competitor[], ctx: Ctx, level: number, tieTotal: number): Resolved[] {
  if (group.length === 1) return [{ members: group, note: null }]
  if (level >= CRITERIA.length) return [{ members: group, note: `Tied on ${tieTotal}: tie stands` }]
  const { groups, describe } = CRITERIA[level]!(group, ctx)
  const out: Resolved[] = []
  for (const g of groups) {
    if (g.length === 1) {
      out.push({ members: g, note: `Tied on ${tieTotal}: broken by ${describe(g[0]!)}` })
    } else {
      out.push(...resolve(g, ctx, level + 1, tieTotal))
    }
  }
  return out
}

/**
 * Rank competitors by total (low point), breaking ties per ICSA PR 22(d).
 * Teams whose tie stands share the higher rank (e.g. 3, 3, 5).
 */
export function rankCompetitors(competitors: Competitor[], ctx: Ctx): Ranked[] {
  const sorted = [...competitors].sort((a, b) => a.total - b.total)
  const groups = groupBy(sorted, (c) => String(round1(c.total)))
  const out: Ranked[] = []
  let position = 1
  for (const group of groups) {
    for (const resolved of resolve(group, ctx, 0, round1(group[0]!.total))) {
      for (const c of resolved.members) {
        out.push({ entryId: c.entryId, total: c.total, rank: position, tiebreakNote: resolved.note })
      }
      position += resolved.members.length
    }
  }
  return out
}
