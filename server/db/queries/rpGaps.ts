/** Whose RP is missing someone: for a team's managers in the hub, and for the scorer before a regatta is finalized. */
import type { Division } from '../../../shared/scoring/types'
import type { EntryRpMissing, HubRp } from '../../../shared/types/lineup'
import { rpMissing, RP_DAYS, type RaceAboard } from '../../../shared/utils/rpGaps'
import { readLabel } from '../../../shared/utils/schedule'
import { addDays } from '../../../shared/utils/weekend'
import { today, type Clock } from '../../notifications/rules'
import { query } from '../../utils/db'
import { list } from '../statements'

interface AboardRow {
  regatta_id: number
  entry_id: number
  entry: string
  school_name: string
  division: Division
  number: number
  skippers: number
  crews: number
  takes_crew: 0 | 1
}

/** Every race these regattas' entries sailed, or one team's entries, with how many people are named in it. */
async function aboard(regattaIds: number[], teamId: number | null) {
  const rows = await query<AboardRow>(
    `SELECT e.regatta_id, e.id AS entry_id, e.name AS entry, t.school_name, ra.division, ra.number,
            COUNT(IF(rp.role = 'skipper', 1, NULL)) AS skippers, COUNT(IF(rp.role = 'crew', 1, NULL)) AS crews,
            NOT r.singlehanded AND COALESCE(b.crew_count, 0) > 0 AS takes_crew
       FROM entries e
       JOIN teams t ON t.id = e.team_id
       JOIN regattas r ON r.id = e.regatta_id
       LEFT JOIN boat_classes b ON b.id = r.boat_class_id
       JOIN races ra ON ra.regatta_id = r.id AND ra.status = 'sailed'
       LEFT JOIN finishes f ON f.race_id = ra.id AND f.entry_id = e.id
       LEFT JOIN rp_entries rp ON rp.race_id = ra.id AND rp.entry_id = e.id
      WHERE r.id IN (?) ${teamId ? 'AND e.team_id = ?' : ''}
        -- A boat that never came out has nobody to name.
        AND (f.code IS NULL OR f.code NOT IN ('DNC', 'DNS', 'BYE'))
        AND (r.scoring <> 'team' OR EXISTS(SELECT 1 FROM team_races x WHERE x.regatta_id = r.id AND x.number = ra.number AND e.id IN (x.entry1_id, x.entry2_id)))
      GROUP BY e.id, ra.id
      ORDER BY t.school_name, e.name, e.id`,
    [list(regattaIds), ...(teamId ? [teamId] : [])],
  )
  return Map.groupBy(rows, (r) => r.regatta_id)
}

function missingIn(rows: AboardRow[]): EntryRpMissing[] {
  return [...Map.groupBy(rows, (r) => r.entry_id).values()].flatMap((races) => {
    const missing = rpMissing(races.map((r): RaceAboard => ({ division: r.division, number: r.number, skipper: r.skippers > 0, crew: !r.takes_crew || r.crews > 0 })))
    return missing ? [{ ...missing, entryId: races[0]!.entry_id, name: races[0]!.entry, schoolName: races[0]!.school_name }] : []
  })
}

/** The entries of a regatta whose RP misses someone. */
export const regattaRpMissing = async (regattaId: number) => missingIn((await aboard([regattaId], null)).get(regattaId) ?? [])

/** A team's RP at regattas that have started, by regatta. Only while something can still be done about it, or seen here. */
export async function teamRp(teamId: number, regattaIds: number[], clock: Clock): Promise<Map<number, HubRp & { endDate: string }>> {
  const day = today(clock)
  const regattas = await query<{ id: number; end_date: string; scoring: string; division_count: number; source_key: string | null; checked_at: Date | null }>(
    `SELECT r.id, r.end_date, r.scoring, r.division_count, r.source_key, s.checked_at
       FROM regattas r LEFT JOIN techscore_sync s ON s.source_key = r.source_key
      WHERE r.id IN (?) AND r.start_date <= ? AND IF(r.source_key IS NULL, r.status = 'in_progress', r.start_date >= ?)`,
    [list(regattaIds), day, addDays(day, -RP_DAYS)],
  )
  if (!regattas.length) return new Map()
  const ids = regattas.map((r) => r.id)
  const [boats, notices] = await Promise.all([
    aboard(ids, teamId),
    query<{ regatta_id: number; title: string; url: string }>(
      "SELECT regatta_id, title, url FROM regatta_notices WHERE regatta_id IN (?) AND title REGEXP 'protest.*(time|limit)' AND title NOT LIKE '%hearing%' AND available ORDER BY position",
      [ids],
    ),
  ])
  return new Map(
    regattas.flatMap((r) => {
      const rows = boats.get(r.id)
      if (!rows) return []
      const notice = notices.filter((n) => n.regatta_id === r.id).at(-1)
      const rp = {
        missing: missingIn(rows),
        divisions: r.division_count,
        teamRacing: r.scoring === 'team',
        races: new Set(rows.map((x) => x.number)).size,
        protestTime: notice ? { title: notice.title, url: notice.url } : null,
        techscore: r.source_key ? { readAt: r.checked_at && readLabel(r.checked_at, clock.timeZone) } : null,
        endDate: r.end_date,
      }
      return [[r.id, rp] as const]
    }),
  )
}
