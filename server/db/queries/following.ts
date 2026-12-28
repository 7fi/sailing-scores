import type { FollowedEntry, FollowedRecent, FollowingFeed, RegattaSummary, SailorRegatta, TeamRef } from '../../../shared/types/api'
import { followedRegattas, regattaWhen } from '../../../shared/utils/sailorRegatta'
import { homeWeeks, type Week } from '../../../shared/utils/weekend'
import { query } from '../../utils/db'
import { regattaData, summariesByIds } from './regattas'
import { MAY_SAIL_FOR } from './sailorRacing'
import { parseTeamRef, teamRefJson } from './teamRef'

/*
 * What the sailors an account follows are doing: the Following page, and its short form on the home
 * page. Sailors who share a boat, or whose team hasn't said who sails, are told once, together.
 */

type Weeks = [Week, Week]

/** Racing now first, then by date. */
const byDate = (a: { when: string | null; regatta: RegattaSummary }, b: typeof a) =>
  Number(b.when === 'Racing now') - Number(a.when === 'Racing now') ||
  a.regatta.startDate.localeCompare(b.regatta.startDate) ||
  a.regatta.name.localeCompare(b.regatta.name)

export async function followingFeed(userId: string, today: string): Promise<FollowingFeed> {
  const weeks = homeWeeks(today)
  const [people, current, unposted, recent] = await Promise.all([
    followedPeople(userId),
    query<{ id: number }>(
      `SELECT r.id FROM regattas r
        WHERE r.start_date <= ? AND r.end_date >= ?
          AND EXISTS(SELECT 1 FROM entries e JOIN follows f ON f.follower_id = ?
                      WHERE e.regatta_id = r.id
                        AND (e.sailor_id = f.sailor_id OR EXISTS(SELECT 1 FROM rp_entries rp WHERE rp.entry_id = e.id AND rp.sailor_id = f.sailor_id)))`,
      [weeks[1].end, weeks[0].start, userId],
    ).then((rows) => cards(userId, rows.map((r) => r.id), weeks)),
    unpostedEntries(userId, weeks),
    followedRecent(userId, today),
  ])
  return { people, weeks: [weeks[0].label, weeks[1].label], current: current.sort(byDate), unposted, recent }
}

/** Regattas they sailed before the two weeks `followingFeed` calls current, newest first. */
export async function followedRecent(userId: string, today: string, skip = 0, size = 8): Promise<FollowedRecent> {
  const rows = await query<{ id: number }>(
    `SELECT r.id FROM regattas r
      WHERE r.end_date < ?
        AND r.id IN (SELECT e.regatta_id FROM follows f
                       JOIN rp_entries rp ON rp.sailor_id = f.sailor_id
                       JOIN entries e ON e.id = rp.entry_id
                      WHERE f.follower_id = ?)
      ORDER BY r.start_date DESC, r.id DESC
      LIMIT ? OFFSET ?`,
    [homeWeeks(today)[0].start, userId, size + 1, skip],
  )
  const ids = rows.slice(0, size).map((r) => r.id)
  return { regattas: await cards(userId, ids, null), next: rows.length > size ? skip + size : null }
}

/** The home page's list: whoever is racing now, then the latest regattas they've sailed. */
export async function followedHighlights(userId: string, today: string, limit = 8): Promise<FollowedEntry[]> {
  const weeks = homeWeeks(today)
  const [entries, unposted] = await Promise.all([
    query<{ id: number; regatta_id: number; team: TeamRef | string; position: number | null }>(
      `SELECT e.id, e.regatta_id, ${teamRefJson('t')} AS team, er.position
         FROM entries e
         JOIN regattas r ON r.id = e.regatta_id
         JOIN teams t ON t.id = e.team_id
         LEFT JOIN entry_results er ON er.entry_id = e.id
        WHERE e.id IN (SELECT rp.entry_id FROM follows f JOIN rp_entries rp ON rp.sailor_id = f.sailor_id WHERE f.follower_id = ?)
        ORDER BY r.status = 'in_progress' DESC, r.start_date DESC, r.name, e.id
        LIMIT ?`,
      [userId, limit],
    ),
    unpostedEntries(userId, weeks),
  ])
  const [summaries, aboard] = await Promise.all([
    summariesByIds(entries.map((e) => e.regatta_id)),
    entries.length
      ? query<{ entry_id: number; slug: string; name: string }>(
          `SELECT DISTINCT rp.entry_id, s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name
             FROM follows f
             JOIN rp_entries rp ON rp.sailor_id = f.sailor_id
             JOIN sailors s ON s.id = f.sailor_id
            WHERE f.follower_id = ? AND rp.entry_id IN (?)
            ORDER BY name`,
          [userId, entries.map((e) => e.id)],
        )
      : [],
  ])
  const sailed = entries.map((e): FollowedEntry => {
    const regatta = summaries.get(e.regatta_id)!
    return {
      regatta,
      when: regattaWhen(regatta, weeks),
      posted: true,
      team: parseTeamRef(e.team)!,
      position: e.position,
      sailors: aboard.filter((a) => a.entry_id === e.id).map(({ slug, name }) => ({ slug, name })),
    }
  })
  const live = (e: FollowedEntry) => e.when === 'Racing now'
  return [...sailed.filter(live), ...unposted.filter(live), ...sailed.filter((e) => !live(e))].slice(0, limit)
}

async function followedPeople(userId: string): Promise<FollowingFeed['people']> {
  const rows = await query<{ slug: string; name: string; grad_year: number | null; team: TeamRef | string | null; last_sailed: string | null }>(
    `SELECT s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name, s.grad_year,
            IF(t.id IS NULL, NULL, ${teamRefJson('t')}) AS team,
            (SELECT MAX(r.start_date) FROM rp_entries rp
               JOIN entries e ON e.id = rp.entry_id JOIN regattas r ON r.id = e.regatta_id
              WHERE rp.sailor_id = s.id AND r.status <> 'scheduled') AS last_sailed
       FROM follows f
       JOIN sailors s ON s.id = f.sailor_id
       LEFT JOIN teams t ON t.id = s.team_id
      WHERE f.follower_id = ?
      ORDER BY name`,
    [userId],
  )
  return rows.map((r) => ({ slug: r.slug, name: r.name, gradYear: r.grad_year, team: parseTeamRef(r.team), lastSailed: r.last_sailed }))
}

/** A card for every entry with followed sailors aboard, in the order of `ids`. */
async function cards(userId: string, ids: number[], weeks: Weeks | null): Promise<SailorRegatta[]> {
  if (!ids.length) return []
  const [summaries, followed] = await Promise.all([
    summariesByIds(ids),
    query<{ slug: string }>('SELECT s.slug FROM follows f JOIN sailors s ON s.id = f.sailor_id WHERE f.follower_id = ?', [userId]),
  ])
  const slugs = new Set(followed.map((f) => f.slug))
  const perRegatta = await Promise.all(
    ids.map(async (id) => {
      const summary = summaries.get(id)!
      return followedRegattas(slugs, { ...(await regattaData(summary)), when: weeks && regattaWhen(summary, weeks) })
    }),
  )
  return perRegatta.flat()
}

/**
 * Regattas in `weeks` the followed sailors' teams are entered in without having posted any sailors,
 * which is how most look until they're over. Leaves out women's regattas for men, and anyone known
 * to be sailing somewhere else on those days.
 */
async function unpostedEntries(userId: string, weeks: Weeks): Promise<FollowedEntry[]> {
  const rows = await query<{ regatta_id: number; slug: string; name: string; team: TeamRef | string; position: number | null }>(
    `SELECT r.id AS regatta_id, ANY_VALUE(s.slug) AS slug, ANY_VALUE(CONCAT(s.first_name, ' ', s.last_name)) AS name,
            ANY_VALUE(${teamRefJson('t')}) AS team, MIN(er.position) AS position
       FROM follows f
       JOIN sailors s ON s.id = f.sailor_id
       JOIN regattas r ON r.start_date <= ? AND r.end_date >= ?
       JOIN entries e ON e.regatta_id = r.id AND e.sailor_id IS NULL AND ${MAY_SAIL_FOR}
       JOIN teams t ON t.id = e.team_id
       LEFT JOIN entry_results er ON er.entry_id = e.id
      WHERE f.follower_id = ?
        AND NOT (r.participant = 'women' AND s.gender <=> 'M')
        AND NOT EXISTS(SELECT 1 FROM entries o WHERE o.regatta_id = r.id AND o.sailor_id = s.id)
        AND NOT EXISTS(SELECT 1 FROM entries o JOIN rp_entries rp ON rp.entry_id = o.id
                        WHERE o.regatta_id = r.id AND o.team_id = e.team_id)
        AND NOT EXISTS(SELECT 1 FROM rp_entries rp JOIN entries o ON o.id = rp.entry_id JOIN regattas x ON x.id = o.regatta_id
                        WHERE rp.sailor_id = s.id AND x.start_date <= r.end_date AND x.end_date >= r.start_date)
      GROUP BY r.id, t.id, s.id
      ORDER BY name`,
    [weeks[1].end, weeks[0].start, userId],
  )
  const summaries = await summariesByIds([...new Set(rows.map((r) => r.regatta_id))])
  const entries = new Map<string, FollowedEntry>()
  for (const r of rows) {
    const team = parseTeamRef(r.team)!
    const regatta = summaries.get(r.regatta_id)!
    const key = `${r.regatta_id}/${team.slug}`
    const entry = entries.get(key) ?? { regatta, when: regattaWhen(regatta, weeks), posted: false, team, position: r.position, sailors: [] }
    entry.sailors.push({ slug: r.slug, name: r.name })
    entries.set(key, entry)
  }
  return [...entries.values()].sort(byDate)
}
