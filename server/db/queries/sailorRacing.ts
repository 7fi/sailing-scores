import type { SailorRacing, SailorRegatta } from '../../../shared/types/api'
import { regattaWhen, sailorRegatta } from '../../../shared/utils/sailorRegatta'
import { homeWeeks } from '../../../shared/utils/weekend'
import { query, queryOne } from '../../utils/db'
import { findRegatta, regattaData, summariesByIds } from './regattas'

/**
 * SQL: whether sailor `s` may be sailing for entry `e` at regatta `r`. That's the team whose roster
 * they're on that season, or their current team unless they had graduated by then (a new season has
 * no rosters until people have sailed).
 */
export const MAY_SAIL_FOR = `(
  (e.team_id = s.team_id AND (s.grad_year IS NULL OR s.grad_year >= YEAR(r.start_date) + (MONTH(r.start_date) >= 8)))
  OR EXISTS(SELECT 1 FROM roster_entries re WHERE re.sailor_id = s.id AND re.team_id = e.team_id AND re.season_id = r.season_id))`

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
    query<{ id: number; team_slug: string }>(
      `SELECT DISTINCT r.id, t.slug AS team_slug FROM regattas r
         JOIN entries e ON e.regatta_id = r.id JOIN teams t ON t.id = e.team_id
         JOIN sailors s ON s.id = ?
        WHERE r.start_date <= ? AND r.end_date >= ? AND ${MAY_SAIL_FOR}`,
      [sailor.id, ...window],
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
  const build = async (id: number, isCurrent: boolean) => {
    const summary = summaries.get(id)!
    return sailorRegatta({
      ...(await regattaData(summary)),
      slug,
      teamSlugs: teamSlugs(id),
      when: isCurrent ? regattaWhen(summary, [first, second]) : null,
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

/** One of a sailor's regattas as its card shows it. Undefined if there's no such regatta, or they weren't in it. */
export async function sailorAtRegatta(slug: string, season: string, regatta: string): Promise<SailorRegatta | undefined> {
  const summary = await findRegatta(season, regatta)
  if (!summary) return undefined
  return sailorRegatta({ ...(await regattaData(summary)), slug, teamSlugs: [], when: null }) ?? undefined
}
