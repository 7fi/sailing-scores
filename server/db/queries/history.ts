import type { Division } from '../../../shared/scoring'
import type { EditionResult, EntrySailor, RegattaEdition, RegattaSummary, TeamRef } from '../../../shared/types/api'
import type { Edition } from '../../history/editions'
import { query } from '../../utils/db'
import { namesOf } from '../schedule/hosts'
import { divisionPlacements } from './regattas'
import { strengthsOf } from './strength'
import { entrySailorJson, parseEntrySailor, parseTeamRef, teamRefJson } from './teamRef'

/** Every regatta that isn't hidden, with what tells which are the same event (server/history/editions.ts). */
export async function allEditions(): Promise<Edition[]> {
  const [regattas, hosts, conferences] = await Promise.all([
    query<Omit<Edition, 'hosts' | 'conferences' | 'singlehanded' | 'keelboats' | 'startDate'> & { singlehanded: 0 | 1; crews: number | null; start_date: string }>(
      `SELECT r.id, s.slug AS season, r.slug, r.name, r.type, r.status, r.scoring, r.singlehanded, r.participant, r.start_date, b.crew_count AS crews
         FROM regattas r JOIN seasons s ON s.id = r.season_id LEFT JOIN boat_classes b ON b.id = r.boat_class_id
        WHERE r.hidden_at IS NULL`,
    ),
    query<{ regatta_id: number; id: number; slug: string; schoolName: string; nickname: string }>(
      'SELECT h.regatta_id, t.id, t.slug, t.school_name AS schoolName, t.nickname FROM regatta_hosts h JOIN teams t ON t.id = h.team_id',
    ),
    query<{ regatta_id: number; conference: string; entries: number }>(
      `SELECT e.regatta_id, c.abbreviation AS conference, COUNT(*) AS entries
         FROM entries e JOIN teams t ON t.id = e.team_id JOIN conferences c ON c.id = t.conference_id
        GROUP BY e.regatta_id, c.id`,
    ),
  ])
  const names = new Map<string, string[]>()
  const written = (t: (typeof hosts)[number]) => names.get(t.slug) ?? names.set(t.slug, namesOf({ ...t, conference: null })).get(t.slug)!
  const hostsOf = Map.groupBy(hosts, (h) => h.regatta_id)
  const conferencesOf = Map.groupBy(conferences, (c) => c.regatta_id)
  return regattas.map(({ start_date, crews, ...r }) => ({
    ...r,
    startDate: start_date,
    singlehanded: !!r.singlehanded,
    keelboats: crews == null ? null : crews > 1,
    hosts: (hostsOf.get(r.id) ?? []).map((t) => ({ slug: t.slug, names: written(t) })),
    conferences: Object.fromEntries((conferencesOf.get(r.id) ?? []).map((c) => [c.conference, c.entries])),
  }))
}

/** Everyone's results at these regattas, newest regatta first. Leaves out those without results. */
export async function editionResults(regattas: RegattaSummary[]): Promise<RegattaEdition[]> {
  const ids = regattas.map((r) => r.id)
  if (!ids.length) return []
  const [entries, strengths] = await Promise.all([
    query<{ id: number; regatta_id: number; name: string; team: TeamRef | string; sailor: EntrySailor | string | null; position: number; wins: number | null; losses: number | null; ties: number | null }>(
      `SELECT e.id, e.regatta_id, e.name, ${teamRefJson('t')} AS team, ${entrySailorJson('s')} AS sailor, er.position, er.wins, er.losses, er.ties
         FROM entry_results er JOIN entries e ON e.id = er.entry_id JOIN teams t ON t.id = e.team_id LEFT JOIN sailors s ON s.id = e.sailor_id
        WHERE er.regatta_id IN (?)
        ORDER BY er.position, t.school_name, e.name`,
      [ids],
    ),
    strengthsOf(ids),
  ])
  const divided = new Set(regattas.filter((r) => r.divisionCount > 1 && r.scoring !== 'team').map((r) => r.id))
  const divisions = await divisionPlacements(entries.filter((e) => divided.has(e.regatta_id)).map((e) => e.id))
  const single = new Set(regattas.filter((r) => r.singlehanded).map((r) => r.id))
  const resultsOf = Map.groupBy(entries, (e) => e.regatta_id)
  const result = (e: (typeof entries)[number]): EditionResult => ({
    team: parseTeamRef(e.team)!,
    name: e.name,
    position: e.position,
    ...(single.has(e.regatta_id) ? { sailor: parseEntrySailor(e.sailor) } : {}),
    ...(divisions.has(e.id) ? { divisions: Object.fromEntries(Object.entries(divisions.get(e.id)!).map(([d, p]) => [d, p.position])) as Partial<Record<Division, number>> } : {}),
    ...(e.wins != null ? { record: { wins: e.wins, losses: e.losses!, ties: e.ties! } } : {}),
  })
  return regattas
    .flatMap((r) => {
      const results = (resultsOf.get(r.id) ?? []).map(result)
      return results.length
        ? [{ season: r.season, slug: r.slug, name: r.name, startDate: r.startDate, venue: r.venue?.name ?? null, divisionCount: r.divisionCount, strength: strengths.get(r.id) ?? null, results }]
        : []
    })
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
}
