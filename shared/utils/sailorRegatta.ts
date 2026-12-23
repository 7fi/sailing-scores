import type { Division } from '../scoring'
import type { FullScores, Placing, RegattaSummary, RpRow, SailorBoat, SailorRegatta, StandingRow } from '../types/api'

const round1 = (x: number) => Math.round(x * 10) / 10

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

/**
 * One regatta from a sailor's point of view, built from the regatta's public data. When the
 * sailor isn't in the RP, `teamSlugs` are the teams they sail for: if one of those is entered
 * and hasn't posted any sailors, the regatta still shows, without boats.
 */
export function sailorRegatta(input: {
  slug: string
  teamSlugs: string[]
  summary: RegattaSummary
  standings: StandingRow[]
  scores: FullScores
  rp: RpRow[]
  when: string | null
}): SailorRegatta | null {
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
