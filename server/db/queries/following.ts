import type { FollowedBoat, FollowedEntry, FollowedRecent, FollowingFeed, RegattaSummary, SailorRegatta, TeamRef } from '../../../shared/types/api'
import { followedRegattas, regattaWhen } from '../../../shared/utils/sailorRegatta'
import { addDays, homeWeeks, type Week } from '../../../shared/utils/weekend'
import { query } from '../../utils/db'
import { list } from '../statements'
import { regattaData, summariesByIds } from './regattas'
import { MAY_SAIL_FOR } from './sailorRacing'
import { parseTeamRef, teamRefJson } from './teamRef'

/*
 * What the sailors someone follows are doing: the Following page, its short form on the home page, and which
 * boats to highlight at a regatta. Sailors who share a boat, or whose team hasn't said who sails, are told
 * once, together. `sailorIds` are an account's follows, or a list kept in a browser.
 */

type Weeks = [Week, Week]

/** The sailors an account follows. */
export const followedBy = async (userId: string) =>
  (await query<{ sailor_id: number }>('SELECT sailor_id FROM follows WHERE follower_id = ? AND sailor_id IS NOT NULL', [userId])).map((r) => r.sailor_id)

/**
 * The sailors with these slugs, and the slug each has now: a merged one's is that of the sailor kept, and
 * null means nobody has it. A name can change without the slug, so slugs are what a browser keeps.
 */
export async function sailorsAt(slugs: string[]): Promise<{ ids: number[]; now: Record<string, string | null> }> {
  const rows = await query<{ asked: string; id: number; slug: string }>(
    `SELECT s.slug AS asked, s.id, s.slug FROM sailors s WHERE s.slug IN (?)
      UNION SELECT m.slug, s.id, s.slug FROM sailor_merges m JOIN sailors s ON s.id = m.into_id WHERE m.slug IN (?)`,
    [list(slugs), list(slugs)],
  )
  const found = new Map(rows.map((r) => [r.asked, r]))
  return { ids: [...new Set(rows.map((r) => r.id))], now: Object.fromEntries(slugs.map((s) => [s, found.get(s)?.slug ?? null])) }
}

/** Racing now first, then by date. */
const byDate = (a: { when: string | null; regatta: RegattaSummary }, b: typeof a) =>
  Number(b.when === 'Racing now') - Number(a.when === 'Racing now') ||
  a.regatta.startDate.localeCompare(b.regatta.startDate) ||
  a.regatta.name.localeCompare(b.regatta.name)

export async function followingFeed(sailorIds: number[], today: string): Promise<FollowingFeed> {
  const weeks = homeWeeks(today)
  const [people, current, unposted, recent] = await Promise.all([
    followedPeople(sailorIds),
    query<{ id: number }>(
      `SELECT r.id FROM regattas r
        WHERE r.start_date <= ? AND r.end_date >= ?
          AND EXISTS(SELECT 1 FROM entries e
                      WHERE e.regatta_id = r.id
                        AND (e.sailor_id IN (?) OR EXISTS(SELECT 1 FROM rp_entries rp WHERE rp.entry_id = e.id AND rp.sailor_id IN (?))))`,
      [weeks[1].end, weeks[0].start, list(sailorIds), list(sailorIds)],
    ).then((rows) => cards(sailorIds, rows.map((r) => r.id), weeks)),
    unpostedEntries(sailorIds, weeks),
    followedRecent(sailorIds, today),
  ])
  return { people, weeks: [weeks[0].label, weeks[1].label], current: current.sort(byDate), unposted, recent }
}

/** Regattas they sailed before the two weeks `followingFeed` calls current, newest first. */
export async function followedRecent(sailorIds: number[], today: string, skip = 0, size = 8): Promise<FollowedRecent> {
  const rows = await query<{ id: number }>(
    `SELECT r.id FROM regattas r
      WHERE r.end_date < ?
        AND r.id IN (SELECT e.regatta_id FROM rp_entries rp JOIN entries e ON e.id = rp.entry_id WHERE rp.sailor_id IN (?))
      ORDER BY r.start_date DESC, r.id DESC
      LIMIT ? OFFSET ?`,
    [homeWeeks(today)[0].start, list(sailorIds), size + 1, skip],
  )
  const ids = rows.slice(0, size).map((r) => r.id)
  return { regattas: await cards(sailorIds, ids, null), next: rows.length > size ? skip + size : null }
}

/** The home page's list: whoever is racing now, then the latest regattas they've sailed. */
export async function followedHighlights(sailorIds: number[], today: string, limit = 8): Promise<FollowedEntry[]> {
  const weeks = homeWeeks(today)
  const [entries, unposted] = await Promise.all([
    query<{ id: number; regatta_id: number; team: TeamRef | string; position: number | null }>(
      `SELECT e.id, e.regatta_id, ${teamRefJson('t')} AS team, er.position
         FROM entries e
         JOIN regattas r ON r.id = e.regatta_id
         JOIN teams t ON t.id = e.team_id
         LEFT JOIN entry_results er ON er.entry_id = e.id
        WHERE e.id IN (SELECT rp.entry_id FROM rp_entries rp WHERE rp.sailor_id IN (?))
        ORDER BY r.status = 'in_progress' DESC, r.start_date DESC, r.name, e.id
        LIMIT ?`,
      [list(sailorIds), limit],
    ),
    unpostedEntries(sailorIds, weeks),
  ])
  const [summaries, aboard] = await Promise.all([
    summariesByIds(entries.map((e) => e.regatta_id)),
    entries.length
      ? query<{ entry_id: number; slug: string; name: string }>(
          `SELECT DISTINCT rp.entry_id, s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name
             FROM rp_entries rp
             JOIN sailors s ON s.id = rp.sailor_id
            WHERE rp.sailor_id IN (?) AND rp.entry_id IN (?)
            ORDER BY name`,
          [list(sailorIds), entries.map((e) => e.id)],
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

async function followedPeople(sailorIds: number[]): Promise<FollowingFeed['people']> {
  const rows = await query<{ slug: string; name: string; grad_year: number | null; team: TeamRef | string | null; last_sailed: string | null }>(
    `SELECT s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name, s.grad_year,
            IF(t.id IS NULL, NULL, ${teamRefJson('t')}) AS team,
            (SELECT MAX(r.start_date) FROM rp_entries rp
               JOIN entries e ON e.id = rp.entry_id JOIN regattas r ON r.id = e.regatta_id
              WHERE rp.sailor_id = s.id AND r.status <> 'scheduled') AS last_sailed
       FROM sailors s
       LEFT JOIN teams t ON t.id = s.team_id
      WHERE s.id IN (?)
      ORDER BY name`,
    [list(sailorIds)],
  )
  return rows.map((r) => ({ slug: r.slug, name: r.name, gradYear: r.grad_year, team: parseTeamRef(r.team), lastSailed: r.last_sailed }))
}

/** A card for every entry with followed sailors aboard, in the order of `ids`. */
async function cards(sailorIds: number[], ids: number[], weeks: Weeks | null): Promise<SailorRegatta[]> {
  if (!ids.length) return []
  const [summaries, followed] = await Promise.all([
    summariesByIds(ids),
    query<{ slug: string }>('SELECT slug FROM sailors WHERE id IN (?)', [list(sailorIds)]),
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
 * SQL: whether sailor `s` may be in entry `e` at regatta `r`, whose team hasn't said who sails. Leaves out
 * women's regattas for men, and anyone known to be sailing somewhere else on those days.
 */
export const MAY_BE_ABOARD = `(e.sailor_id IS NULL AND ${MAY_SAIL_FOR}
        AND NOT (r.participant = 'women' AND s.gender <=> 'M')
        AND NOT EXISTS(SELECT 1 FROM entries o WHERE o.regatta_id = r.id AND o.sailor_id = s.id)
        AND NOT EXISTS(SELECT 1 FROM entries o JOIN rp_entries rp ON rp.entry_id = o.id
                        WHERE o.regatta_id = r.id AND o.team_id = e.team_id)
        AND NOT EXISTS(SELECT 1 FROM rp_entries rp JOIN entries o ON o.id = rp.entry_id JOIN regattas x ON x.id = o.regatta_id
                        WHERE rp.sailor_id = s.id AND x.start_date <= r.end_date AND x.end_date >= r.start_date))`

/** The boats at a regatta that the followed sailors are in or, until their team has said who sails, may be in. */
export async function followedBoats(sailorIds: number[], regattaId: number): Promise<FollowedBoat[]> {
  const rows = await query<{ entry_id: number; slug: string; name: string }>(
    `SELECT e.id AS entry_id, s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name
       FROM sailors s
       JOIN regattas r ON r.id = ?
       JOIN entries e ON e.regatta_id = r.id
      WHERE s.id IN (?)
        AND (e.sailor_id = s.id OR EXISTS(SELECT 1 FROM rp_entries rp WHERE rp.entry_id = e.id AND rp.sailor_id = s.id) OR ${MAY_BE_ABOARD})
      ORDER BY name`,
    [regattaId, list(sailorIds)],
  )
  return [...Map.groupBy(rows, (r) => r.entry_id)].map(([entryId, boat]) => ({ entryId, sailors: boat.map(({ slug, name }) => ({ slug, name })) }))
}

/**
 * Regattas in `weeks` the followed sailors' teams are entered in without having posted any sailors,
 * which is how most look until they're over.
 */
async function unpostedEntries(sailorIds: number[], weeks: Weeks): Promise<FollowedEntry[]> {
  const rows = await query<{ regatta_id: number; slug: string; name: string; team: TeamRef | string; position: number | null }>(
    `SELECT r.id AS regatta_id, ANY_VALUE(s.slug) AS slug, ANY_VALUE(CONCAT(s.first_name, ' ', s.last_name)) AS name,
            ANY_VALUE(${teamRefJson('t')}) AS team, MIN(er.position) AS position
       FROM sailors s
       JOIN regattas r ON r.start_date BETWEEN ? AND ? AND r.end_date >= ?
       JOIN entries e ON e.regatta_id = r.id AND ${MAY_BE_ABOARD}
       JOIN teams t ON t.id = e.team_id
       LEFT JOIN entry_results er ON er.entry_id = e.id
      WHERE s.id IN (?)
      GROUP BY r.id, t.id, s.id
      ORDER BY name`,
    // No regatta takes a month; with a first day to look from, the index on start_date finds them.
    [addDays(weeks[0].start, -31), weeks[1].end, weeks[0].start, list(sailorIds)],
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
