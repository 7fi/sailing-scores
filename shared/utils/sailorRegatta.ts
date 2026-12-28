import type { Division } from '../scoring'
import type { FullScores, Lineup, Placing, RegattaSummary, RpRow, SailorBoat, SailorRegatta, SailorTeamRacing, StandingRow, TeamRacing } from '../types/api'
import { countedRaces, opponentOf, outcomeFor, sideOf, tally } from './teamRacing'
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
      ...(r.s.sailor ? { sailor: r.s.sailor } : {}),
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
  /** For a team racing regatta. */
  teamRacing?: TeamRacing | null
  rp: RpRow[]
  when: string | null
}

/**
 * One boat's RP rows as lineups: races sailed by the same people in the same roles go together, so
 * each lineup names only people who sailed with each other. Those with anyone in `own` come first.
 * Given all of a team's boats, as in team racing, two people who sailed together in any of them are one lineup.
 */
export function lineups(rows: RpRow[], own: Set<string>): Lineup[] {
  const out = new Map<string, Lineup>()
  for (const race of [...new Set(rows.flatMap((r) => r.races))].sort((a, b) => a - b)) {
    for (const boat of Map.groupBy(rows.filter((r) => r.races.includes(race)), (r) => r.division).values()) {
      const aboard = boat.sort((a, b) => Number(b.role === 'skipper') - Number(a.role === 'skipper'))
      const key = aboard.map((r) => `${r.role}:${r.sailor.slug}`).join('/')
      const lineup = out.get(key) ?? {
        races: [],
        sailors: aboard.map((r) => ({ ...r.sailor, role: r.role, own: own.has(r.sailor.slug) })),
      }
      lineup.races.push(race)
      out.set(key, lineup)
    }
  }
  const isOwn = (l: Lineup) => Number(l.sailors.some((s) => s.own))
  return [...out.values()].sort((a, b) => isOwn(b) - isOwn(a))
}

/** One entry's regatta, for the sailors in `own`: the divisions they sailed, who with, and how it went. */
function entryRegatta(data: RegattaData, entryId: number, own: Set<string>): SailorRegatta | null {
  const { summary, standings, scores } = data
  const entry = standings.find((s) => s.entryId === entryId)
  if (!entry) return null
  const inRp = data.rp.filter((r) => r.entryId === entryId)
  // Before a singlehanded regatta's first race there's no RP, but who each boat is may be known.
  const rp: RpRow[] = !inRp.length && entry.sailor ? [{ entryId, division: 'A', role: 'skipper', sailor: entry.sailor, races: [] }] : inRp
  const about = {
    regatta: summary,
    when: data.when,
    team: entry.team,
    entryName: entry.entryName,
    posted: true,
    teamEntries: standings.filter((s) => s.team.slug === entry.team.slug).length,
  }
  if (data.teamRacing) return { ...about, boats: [], standing: teamPlacing(standings, entry), teamRacing: sailorTeamRacing(data.teamRacing, standings, entry, rp, own) }
  const finishByRace = new Map(scores.finishes.filter((f) => f.entryId === entryId).map((f) => [f.raceId, f]))

  const divisions = [...new Set(rp.filter((r) => own.has(r.sailor.slug)).map((r) => r.division))].sort()
  const boats: SailorBoat[] = divisions.map((division: Division) => {
    const rows = rp.filter((r) => r.division === division)
    const aboard = new Set(rows.filter((r) => own.has(r.sailor.slug)).flatMap((r) => r.races))
    return {
      division,
      lineups: inRp.length ? lineups(rows, own) : [{ races: [], sailors: rows.map((r) => ({ ...r.sailor, role: r.role, own: own.has(r.sailor.slug) })) }],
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

  return { ...about, boats, standing: placing(standings, entryId, (s) => s) }
}

/** Where a team stands in team racing, which has no points to compare. */
const teamPlacing = (standings: StandingRow[], entry: StandingRow): Placing | null =>
  entry.position == null ? null : { position: entry.position, points: null, of: standings.length, ahead: null, behind: null }

/** The pairs the `own` sailors were in and the team's races, for one team in a team racing regatta. */
function sailorTeamRacing(racing: TeamRacing, standings: StandingRow[], entry: StandingRow, rp: RpRow[], own: Set<string>): SailorTeamRacing {
  const { entryId } = entry
  const aboard = new Set(rp.filter((r) => own.has(r.sailor.slug)).flatMap((r) => r.races))
  return {
    record: entry.record ?? null,
    ownRecord: tally(countedRaces(racing).filter((r) => aboard.has(r.number)), entryId),
    lineups: lineups(rp, own).filter((l) => l.sailors.some((s) => s.own)),
    races: racing.races
      .filter((r) => sideOf(r, entryId) >= 0)
      .map((r) => {
        const opponent = standings.find((s) => s.entryId === opponentOf(r, entryId))!
        return {
          number: r.number,
          round: racing.rounds[r.round]!.name,
          counted: racing.rounds[r.round]!.counted,
          opponent: { team: opponent.team, entryName: opponent.entryName },
          result: outcomeFor(r, entryId),
          places: r.places[sideOf(r, entryId)]!,
          aboard: aboard.has(r.number),
        }
      }),
  }
}

/**
 * One regatta from a sailor's point of view, built from the regatta's public data. When the
 * sailor isn't in the RP, `teamSlugs` are the teams they sail for: if one of those is entered
 * and hasn't posted any sailors (or at a singlehanded regatta, not all), the regatta still shows, without boats.
 */
export function sailorRegatta(input: RegattaData & { slug: string; teamSlugs: string[] }): SailorRegatta | null {
  const { slug, standings, rp } = input
  const entryId = rp.find((r) => r.sailor.slug === slug)?.entryId ?? standings.find((s) => s.sailor?.slug === slug)?.entryId

  if (entryId == null) {
    const teamEntries = standings.filter((s) => input.teamSlugs.includes(s.team.slug))
    const team = teamEntries[0]?.team
    const posted = input.summary.singlehanded ? teamEntries.every((s) => s.sailor) : rp.some((r) => teamEntries.some((s) => s.entryId === r.entryId))
    if (!team || posted) return null
    const best = [...teamEntries].sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity))[0]!
    return {
      regatta: input.summary,
      when: input.when,
      team,
      entryName: best.entryName,
      posted: false,
      teamEntries: teamEntries.length,
      boats: [],
      standing: input.teamRacing ? teamPlacing(standings, best) : placing(standings, best.entryId, (s) => s),
    }
  }

  return entryRegatta(input, entryId, new Set([slug]))
}

/**
 * One regatta from the point of view of someone following several of its sailors: one item per entry
 * with any of `slugs` aboard, best placed first. Followed sailors in the same boat share it.
 */
export function followedRegattas(slugs: Set<string>, data: RegattaData): SailorRegatta[] {
  const entryIds = new Set([
    ...data.rp.filter((r) => slugs.has(r.sailor.slug)).map((r) => r.entryId),
    ...data.standings.filter((s) => s.sailor && slugs.has(s.sailor.slug)).map((s) => s.entryId),
  ])
  return [...entryIds]
    .map((id) => entryRegatta(data, id, slugs))
    .filter((r) => r != null)
    .sort((a, b) => (a.standing?.position ?? Infinity) - (b.standing?.position ?? Infinity))
}
