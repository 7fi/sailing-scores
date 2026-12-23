import type { SailorRacing } from '../../../shared/types/api'
import { sailorRegatta } from '../../../shared/utils/sailorRegatta'
import { homeWeeks } from '../../../shared/utils/weekend'
import { query, queryOne } from '../../utils/db'
import { fullScores, regattaRp, standings, summariesByIds } from './regattas'

/**
 * A sailor's current and recent regattas for their profile. Current is the home page's two
 * weeks (last or this weekend, and the next): regattas they're in the RP for, and ones their
 * team is entered in without having posted sailors yet, which is how most regattas look
 * before racing. Undefined when the slug isn't a sailor.
 */
export async function sailorRacing(slug: string, today: string, recentCount = 4): Promise<SailorRacing | undefined> {
  const sailor = await queryOne<{ id: number }>('SELECT id FROM sailors WHERE slug = ?', [slug])
  if (!sailor) return undefined
  const [first, second] = homeWeeks(today)
  const window = [second.end, first.start]

  const [sailed, entered] = await Promise.all([
    query<{ id: number }>(
      `SELECT DISTINCT e.regatta_id AS id FROM rp_entries rp
         JOIN entries e ON e.id = rp.entry_id JOIN regattas r ON r.id = e.regatta_id
        WHERE rp.sailor_id = ? AND r.start_date <= ? AND r.end_date >= ?`,
      [sailor.id, ...window],
    ),
    // Teams they sail for: their current team, and the team whose roster they're on that season.
    query<{ id: number; team_slug: string }>(
      `SELECT DISTINCT r.id, t.slug AS team_slug FROM regattas r
         JOIN entries e ON e.regatta_id = r.id JOIN teams t ON t.id = e.team_id
        WHERE r.start_date <= ? AND r.end_date >= ?
          AND (e.team_id = (SELECT team_id FROM sailors WHERE id = ?)
               OR EXISTS(SELECT 1 FROM roster_entries re
                          WHERE re.sailor_id = ? AND re.team_id = e.team_id AND re.season_id = r.season_id))`,
      [...window, sailor.id, sailor.id],
    ),
  ])
  const current = [...new Set([...sailed, ...entered].map((r) => r.id))]
  const recent = await query<{ id: number }>(
    `SELECT e.regatta_id AS id FROM rp_entries rp
       JOIN entries e ON e.id = rp.entry_id JOIN regattas r ON r.id = e.regatta_id
      WHERE rp.sailor_id = ? AND r.start_date <= ? ${current.length ? 'AND e.regatta_id NOT IN (?)' : ''}
      GROUP BY e.regatta_id
      ORDER BY MAX(r.start_date) DESC
      LIMIT ?`,
    current.length ? [sailor.id, today, current, recentCount] : [sailor.id, today, recentCount],
  )

  const ids = [...current, ...recent.map((r) => r.id)]
  const summaries = await summariesByIds(ids)
  const teamSlugs = (id: number) => entered.filter((r) => r.id === id).map((r) => r.team_slug)
  const when = (id: number) => {
    const r = summaries.get(id)!
    if (r.status === 'in_progress') return 'Racing now'
    const week = [first, second].find((w) => r.startDate <= w.end && r.endDate >= w.start)
    return week?.label ?? null
  }
  const build = async (id: number, isCurrent: boolean) => {
    const [rows, scores, rp] = await Promise.all([standings(id), fullScores(id), regattaRp(id)])
    return sailorRegatta({
      slug,
      teamSlugs: teamSlugs(id),
      summary: summaries.get(id)!,
      standings: rows,
      scores,
      rp,
      when: isCurrent ? when(id) : null,
    })
  }
  const [cur, rec] = await Promise.all([
    Promise.all(current.map((id) => build(id, true))),
    Promise.all(recent.map((r) => build(r.id, false))),
  ])
  const order = (w: string | null) => (w === 'Racing now' ? 0 : 1)
  return {
    weeks: [first.label, second.label],
    current: cur
      .filter((r) => r != null)
      .sort((a, b) => order(a.when) - order(b.when) || a.regatta.startDate.localeCompare(b.regatta.startDate)),
    recent: rec.filter((r) => r != null),
  }
}
