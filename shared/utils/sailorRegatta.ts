import type { Division } from '../scoring'
import type { FollowedBoat, FollowedRegatta, FullScores, Placing, RegattaSummary, RpRow, SailorBoat, SailorRegatta, StandingRow } from '../types/api'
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
 * One regatta from a sailor's point of view, built from the regatta's public data. When the
 * sailor isn't in the RP, `teamSlugs` are the teams they sail for: if one of those is entered
 * and hasn't posted any sailors, the regatta still shows, without boats.
 */
export function sailorRegatta(input: RegattaData & { slug: string; teamSlugs: string[] }): SailorRegatta | null {
  const { slug, standings, scores, rp } = input
  const mine = rp.filter((r) => r.sailor.slug === slug)

  if (!mine.length) {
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

  const entryId = mine[0]!.entryId
  const entry = standings.find((s) => s.entryId === entryId)
  if (!entry) return null
  const finishByRace = new Map(scores.finishes.filter((f) => f.entryId === entryId).map((f) => [f.raceId, f]))

  const divisions = [...new Set(mine.map((r) => r.division))].sort()
  const boats: SailorBoat[] = divisions.map((division: Division) => {
    const roles = mine.filter((r) => r.division === division)
    const aboard = new Set(roles.flatMap((r) => r.races))
    return {
      division,
      roles: roles
        .sort((a, b) => (a.role === b.role ? 0 : a.role === 'skipper' ? -1 : 1))
        .map((r) => ({ role: r.role, races: r.races })),
      boatmates: rp
        .filter((r) => r.entryId === entryId && r.division === division && r.sailor.slug !== slug)
        .sort((a, b) => (a.role === b.role ? 0 : a.role === 'skipper' ? -1 : 1))
        .map((r) => ({ slug: r.sailor.slug, name: r.sailor.name, gradYear: r.sailor.gradYear, role: r.role, races: r.races })),
      races: scores.races
        .filter((r) => r.division === division)
        .sort((a, b) => a.number - b.number)
        .flatMap((r) => {
          const f = finishByRace.get(r.id)
          return f ? [{ number: r.number, points: f.points, code: f.code, counted: r.counted, aboard: aboard.has(r.number) }] : []
        }),
      standing: input.summary.divisionCount > 1 ? placing(standings, entryId, (s) => s.divisions[division]) : null,
    }
  })

  return {
    regatta: input.summary,
    when: input.when,
    team: entry.team,
    entryName: entry.entryName,
    posted: true,
    teamEntries: standings.filter((s) => s.team.slug === entry.team.slug).length,
    boats,
    standing: placing(standings, entryId, (s) => s),
  }
}

/**
 * One regatta from the point of view of someone following several of its sailors: one item per entry
 * with any of `slugs` aboard, best placed first. Followed sailors in the same boat share it.
 */
export function followedRegattas(slugs: Set<string>, data: RegattaData): FollowedRegatta[] {
  const names = new Map(data.rp.filter((r) => slugs.has(r.sailor.slug)).map((r) => [r.sailor.slug, r.sailor.name]))
  const entries = new Map<string, FollowedRegatta>()
  for (const [slug, name] of names) {
    const one = sailorRegatta({ ...data, slug, teamSlugs: [] })
    if (!one) continue
    const key = `${one.team.slug}/${one.entryName}`
    const entry = entries.get(key) ?? { ...one, boats: [] }
    entries.set(key, entry)
    for (const { roles, ...boat } of one.boats) {
      const shared = entry.boats.find((b) => b.division === boat.division)
      if (shared) {
        shared.followed.push({ slug, name, roles })
        shared.races = shared.races.map((r, i) => ({ ...r, aboard: r.aboard || boat.races[i]!.aboard }))
      } else {
        entry.boats.push({ ...boat, boatmates: boat.boatmates.filter((m) => !slugs.has(m.slug)), followed: [{ slug, name, roles }] })
      }
    }
  }
  const skipperFirst = (a: FollowedBoat['followed'][number], b: typeof a) =>
    Number(b.roles[0]!.role === 'skipper') - Number(a.roles[0]!.role === 'skipper')
  for (const entry of entries.values()) {
    entry.boats.sort((a, b) => a.division.localeCompare(b.division))
    for (const b of entry.boats) b.followed.sort(skipperFirst)
  }
  return [...entries.values()].sort((a, b) => (a.standing?.position ?? Infinity) - (b.standing?.position ?? Infinity))
}
