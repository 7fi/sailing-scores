import type { Division } from '../scoring'
import type { FullScores, Lineup, Placing, RegattaSummary, RpRow, SailorBoat, SailorRegatta, StandingRow } from '../types/api'
import type { Week } from './weekend'

const round1 = (x: number) => Math.round(x * 10) / 10

/** What to call a regatta's time among the current `weeks`: "Racing now", "This weekend", …; null outside them. */
export function regattaWhen(r: Pick<RegattaSummary, 'status' | 'startDate' | 'endDate'>, weeks: Week[]): string | null {
  if (r.status === 'in_progress') return 'Racing now'
  return weeks.find((w) => r.startDate <= w.end && r.endDate >= w.start)?.label ?? null
}

/**
 * Where `entryId` stands among `rows` (any order), with the entries just ahead and behind.
 * `pick` reads the position and points to compare: overall or one division's.
 */
export function placing(
  rows: StandingRow[],
  entryId: number,
  pick: (s: StandingRow) => { position: number | null; points: number | null } | undefined,
): Placing | null {
  const ranked = rows
    .map((s) => ({ s, p: pick(s) }))
    .filter((r): r is { s: StandingRow; p: { position: number | null; points: number } } => r.p?.points != null)
    .sort((a, b) => (a.p.position ?? Infinity) - (b.p.position ?? Infinity) || a.p.points - b.p.points)
  const i = ranked.findIndex((r) => r.s.entryId === entryId)
  if (i < 0) return null
  const me = ranked[i]!.p
  const neighbor = (r: (typeof ranked)[number] | undefined) =>
    r && {
      team: r.s.team,
      entryName: r.s.entryName,
      position: r.p.position,
      points: r.p.points,
      gap: round1(Math.abs(r.p.points - me.points)),
    }
  return { position: me.position, points: me.points, of: rows.length, ahead: neighbor(ranked[i - 1]) ?? null, behind: neighbor(ranked[i + 1]) ?? null }
}

interface RegattaData {
  summary: RegattaSummary
  standings: StandingRow[]
  scores: FullScores
  rp: RpRow[]
  when: string | null
}

/**
 * One boat's RP rows as lineups: races sailed by the same people in the same roles go together, so
 * each lineup names only people who sailed with each other. Those with anyone in `own` come first.
 */
export function lineups(rows: RpRow[], own: Set<string>): Lineup[] {
  const out = new Map<string, Lineup>()
  for (const race of [...new Set(rows.flatMap((r) => r.races))].sort((a, b) => a - b)) {
    const aboard = rows.filter((r) => r.races.includes(race)).sort((a, b) => Number(b.role === 'skipper') - Number(a.role === 'skipper'))
    const key = aboard.map((r) => `${r.role}:${r.sailor.slug}`).join('/')
    const lineup = out.get(key) ?? {
      races: [],
      sailors: aboard.map((r) => ({ ...r.sailor, role: r.role, own: own.has(r.sailor.slug) })),
    }
    lineup.races.push(race)
    out.set(key, lineup)
  }
  const isOwn = (l: Lineup) => Number(l.sailors.some((s) => s.own))
  return [...out.values()].sort((a, b) => isOwn(b) - isOwn(a))
}

/** One entry's regatta, for the sailors in `own`: the divisions they sailed, who with, and how it went. */
function entryRegatta(data: RegattaData, entryId: number, own: Set<string>): SailorRegatta | null {
  const { summary, standings, scores } = data
  const entry = standings.find((s) => s.entryId === entryId)
  if (!entry) return null
  const rp = data.rp.filter((r) => r.entryId === entryId)
  const finishByRace = new Map(scores.finishes.filter((f) => f.entryId === entryId).map((f) => [f.raceId, f]))

  const divisions = [...new Set(rp.filter((r) => own.has(r.sailor.slug)).map((r) => r.division))].sort()
  const boats: SailorBoat[] = divisions.map((division: Division) => {
    const rows = rp.filter((r) => r.division === division)
    const aboard = new Set(rows.filter((r) => own.has(r.sailor.slug)).flatMap((r) => r.races))
    return {
      division,
      lineups: lineups(rows, own),
      races: scores.races
        .filter((r) => r.division === division)
        .sort((a, b) => a.number - b.number)
        .flatMap((r) => {
          const f = finishByRace.get(r.id)
          return f ? [{ number: r.number, points: f.points, code: f.code, counted: r.counted, aboard: aboard.has(r.number) }] : []
        }),
      standing: summary.divisionCount > 1 ? placing(standings, entryId, (s) => s.divisions[division]) : null,
    }
  })

  return {
    regatta: summary,
    when: data.when,
    team: entry.team,
    entryName: entry.entryName,
    posted: true,
    teamEntries: standings.filter((s) => s.team.slug === entry.team.slug).length,
    boats,
    standing: placing(standings, entryId, (s) => s),
  }
}

/**
 * One regatta from a sailor's point of view, built from the regatta's public data. When the
 * sailor isn't in the RP, `teamSlugs` are the teams they sail for: if one of those is entered
 * and hasn't posted any sailors, the regatta still shows, without boats.
 */
export function sailorRegatta(input: RegattaData & { slug: string; teamSlugs: string[] }): SailorRegatta | null {
  const { slug, standings, rp } = input
  const mine = rp.find((r) => r.sailor.slug === slug)

  if (!mine) {
    const teamEntries = standings.filter((s) => input.teamSlugs.includes(s.team.slug))
    const team = teamEntries[0]?.team
    if (!team || rp.some((r) => teamEntries.some((s) => s.entryId === r.entryId))) return null
    const best = [...teamEntries].sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity))[0]!
    return {
      regatta: input.summary,
      when: input.when,
      team,
      entryName: best.entryName,
      posted: false,
      teamEntries: teamEntries.length,
      boats: [],
      standing: placing(standings, best.entryId, (s) => s),
    }
  }

  return entryRegatta(input, mine.entryId, new Set([slug]))
}

/**
 * One regatta from the point of view of someone following several of its sailors: one item per entry
 * with any of `slugs` aboard, best placed first. Followed sailors in the same boat share it.
 */
export function followedRegattas(slugs: Set<string>, data: RegattaData): SailorRegatta[] {
  const entryIds = new Set(data.rp.filter((r) => slugs.has(r.sailor.slug)).map((r) => r.entryId))
  return [...entryIds]
    .map((id) => entryRegatta(data, id, slugs))
    .filter((r) => r != null)
    .sort((a, b) => (a.standing?.position ?? Infinity) - (b.standing?.position ?? Infinity))
}
