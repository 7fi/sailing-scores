import { randomInt } from 'node:crypto'
import type { Conn } from '../../utils/db'
import { connExec, connQuery, exec, query, queryOne, withTransaction } from '../../utils/db'
import { fail } from '../../utils/http'
import { nextSlug, slugify } from '../../../shared/utils/slug'
import type {
  HomeFeed,
  MyProfile,
  ProfileRef,
  PublicProfile,
  TeamRef,
} from '../../../shared/types/api'
import { addDays } from '../../../shared/utils/weekend'
import type { StartInput } from '../../../shared/validation/schemas'
import type { Clock } from '../../notifications/rules'
import { SCORES, isSiteAdmin, managedTeams } from './access'
import { followedBy, followedHighlights, sailorsAt } from './following'
import { whatsNext } from './next'
import { sailorRanks } from './rankings'
import { summariesByIds } from './regattas'
import { sailorResults } from './sailors'
import { parseTeamRef, teamRefJson } from './teamRef'

/*
 * Profiles. Only sailors have a public one. A slug names a sailor record or an account
 * (`profiles.slug`); the two share one namespace. The slug of an account that has claimed a sailor
 * redirects to the sailor, and that of a sailor merged into another to the one kept; any other account's is only for its owner's /profile page.
 */

/** Slugs starting with `base` already used by a sailor (merged ones too) or an account. Pass `conn` inside a transaction. */
export async function takenProfileSlugs(conn: Conn | null, base: string): Promise<string[]> {
  const sql = `SELECT slug FROM sailors WHERE slug LIKE ? UNION SELECT slug FROM sailor_merges WHERE slug LIKE ?
         UNION SELECT slug FROM profiles WHERE slug LIKE ?`
  const params = [`${base}%`, `${base}%`, `${base}%`]
  const rows = await (conn ? connQuery<{ slug: string }>(conn, sql, params) : query<{ slug: string }>(sql, params))
  return rows.map((r) => r.slug)
}

/** The profile or its slug was just taken by another request, or MySQL picked this one to give way. */
const RACE_CODES = new Set(['ER_DUP_ENTRY', 'ER_LOCK_DEADLOCK'])
const PROFILE_TRIES = 10
/** Tries that ask for the next free number. After that, a random one, so people who share a name stop colliding. */
const NUMBERED_TRIES = 3

/**
 * The account's profile slug, creating the profile the first time. New accounts often arrive
 * together, and one account's first page makes several requests, so nothing is locked: the table's
 * unique keys decide who was first, and the others look again.
 */
export async function ensureProfile(userId: string, name: string): Promise<string> {
  const base = (slugify(name) || 'member').slice(0, 88)
  for (let tries = 1; ; tries++) {
    const row = await queryOne<{ slug: string }>('SELECT slug FROM profiles WHERE user_id = ?', [userId])
    if (row) return row.slug
    const slug = tries <= NUMBERED_TRIES
      ? nextSlug(base, await takenProfileSlugs(null, base))
      : `${base}-${randomInt(1000, 1_000_000)}`
    try {
      await exec('INSERT INTO profiles (user_id, slug) VALUES (?, ?)', [userId, slug])
      return slug
    } catch (err) {
      if (!RACE_CODES.has((err as { code?: string }).code ?? '') || tries >= PROFILE_TRIES) throw err
    }
  }
}

type Target = { kind: 'sailor'; sailorId: number; userId: string | null } | { kind: 'account'; userId: string }

/** What a slug names, or where it now lives (a merged sailor, or an account that has claimed one). */
async function resolve(slug: string): Promise<{ target: Target } | { redirect: string } | undefined> {
  const sailor = await queryOne<{ id: number; user_id: string | null }>('SELECT id, user_id FROM sailors WHERE slug = ?', [slug])
  if (sailor) return { target: { kind: 'sailor', sailorId: sailor.id, userId: sailor.user_id } }
  const merged = await queryOne<{ slug: string }>('SELECT s.slug FROM sailor_merges m JOIN sailors s ON s.id = m.into_id WHERE m.slug = ?', [slug])
  if (merged) return { redirect: merged.slug }
  const account = await queryOne<{ user_id: string; sailor_slug: string | null }>(
    `SELECT p.user_id, s.slug AS sailor_slug FROM profiles p LEFT JOIN sailors s ON s.user_id = p.user_id WHERE p.slug = ?`,
    [slug],
  )
  if (!account) return undefined
  if (account.sailor_slug) return { redirect: account.sailor_slug }
  return { target: { kind: 'account', userId: account.user_id } }
}

/** The sailors an account follows. Theirs to see, nobody else's. */
async function following(userId: string): Promise<ProfileRef[]> {
  const rows = await query<{ slug: string; name: string; team: TeamRef | string | null }>(
    `SELECT s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name, IF(t.id IS NULL, NULL, ${teamRefJson('t')}) AS team
       FROM follows f
       JOIN sailors s ON s.id = f.sailor_id
       LEFT JOIN teams t ON t.id = s.team_id
      WHERE f.follower_id = ?
      ORDER BY name`,
    [userId],
  )
  return rows.map((r) => ({ slug: r.slug, name: r.name, team: parseTeamRef(r.team) }))
}

/** Regattas an account scores, newest first. */
async function scoring(userId: string, limit = 20) {
  const ids = await query<{ id: number }>(
    `SELECT r.id FROM regatta_scorers s JOIN regattas r ON r.id = s.regatta_id
      WHERE s.user_id = ? ORDER BY r.start_date DESC LIMIT ?`,
    [userId, limit],
  )
  const summaries = await summariesByIds(ids.map((r) => r.id))
  return ids.map((r) => summaries.get(r.id)!)
}

export async function publicProfile(
  slug: string,
  viewerId: string | null,
): Promise<{ profile: PublicProfile } | { redirect: string } | undefined> {
  const found = await resolve(slug)
  if (!found || 'redirect' in found) return found
  const { target } = found
  const userId = target.userId
  const sailorId = target.kind === 'sailor' ? target.sailorId : null
  const self = !!viewerId && viewerId === userId
  // People who aren't sailors have no public page.
  if (target.kind === 'account' && !self) return undefined

  const [sailor, account, results, admin, manages, scored, ranks, left] = await Promise.all([
    sailorId
      ? queryOne<{ first_name: string; last_name: string; grad_year: number | null; team: TeamRef | string | null }>(
          `SELECT s.first_name, s.last_name, s.grad_year, IF(t.id IS NULL, NULL, ${teamRefJson('t')}) AS team
             FROM sailors s LEFT JOIN teams t ON t.id = s.team_id WHERE s.id = ?`,
          [sailorId],
        )
      : undefined,
    userId
      ? queryOne<{ name: string; grad_year: number | null }>(
          'SELECT u.name, p.grad_year FROM `user` u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?',
          [userId],
        )
      : undefined,
    sailorId ? sailorResults(sailorId) : [],
    userId ? isSiteAdmin(userId) : Promise.resolve(false),
    userId ? managedTeams(userId) : Promise.resolve([]),
    userId ? scoring(userId) : Promise.resolve([]),
    sailorId ? sailorRanks(sailorId) : Promise.resolve([]),
    sailorId ? transferredFrom(sailorId) : Promise.resolve([]),
  ])
  if (target.kind === 'sailor' && !sailor) return undefined
  if (target.kind === 'account' && !account) return undefined

  return {
    profile: {
      slug,
      kind: target.kind,
      name: sailor ? `${sailor.first_name} ${sailor.last_name}` : account!.name,
      gradYear: sailor ? sailor.grad_year : (account?.grad_year ?? null),
      team: sailor ? parseTeamRef(sailor.team) : null,
      transferredFrom: left,
      claimed: target.kind === 'sailor' && !!userId,
      admin,
      manages: manages.map(({ id: _id, ...t }) => t),
      results,
      scoring: scored,
      ranks,
      viewer: { self },
    },
  }
}

export type FoundSailor = ProfileRef & { id: number; gradYear: number | null }

/** The sailor a slug names, or where they are now. An account without a sailor is nobody. */
export async function findSailor(slug: string): Promise<{ sailor: FoundSailor } | { redirect: string } | undefined> {
  const found = await resolve(slug)
  if (!found || 'redirect' in found) return found
  if (found.target.kind !== 'sailor') return undefined
  const row = await queryOne<{ id: number; slug: string; name: string; grad_year: number | null; team: TeamRef | string | null }>(
    `SELECT s.id, s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name, s.grad_year, IF(t.id IS NULL, NULL, ${teamRefJson('t')}) AS team
       FROM sailors s LEFT JOIN teams t ON t.id = s.team_id WHERE s.id = ?`,
    [found.target.sailorId],
  )
  return row && { sailor: { id: row.id, slug: row.slug, name: row.name, gradYear: row.grad_year, team: parseTeamRef(row.team) } }
}

/**
 * The colleges a sailor raced for before the one they're at, oldest first. Techscore starts a new record when someone
 * transfers, so this is mostly about records merged at /admin/sailors. A college they also raced for later on isn't
 * one they left: a few sailed a regatta or two for another in the middle.
 */
export async function transferredFrom(sailorId: number): Promise<TeamRef[]> {
  const rows = await query<{ team: TeamRef | string; first: string; last: string; current: 0 | 1 }>(
    `SELECT ${teamRefJson('t')} AS team, raced.first, raced.last, t.id = s.team_id AS current
       FROM (SELECT e.team_id, MIN(r.start_date) AS first, MAX(r.start_date) AS last
               FROM (SELECT DISTINCT entry_id FROM rp_entries WHERE sailor_id = ?) x
               JOIN entries e ON e.id = x.entry_id
               JOIN regattas r ON r.id = e.regatta_id
              GROUP BY e.team_id) raced
       JOIN teams t ON t.id = raced.team_id
       JOIN sailors s ON s.id = ? AND s.team_id IS NOT NULL
      ORDER BY raced.first`,
    [sailorId, sailorId],
  )
  // Without a race for the new one yet, they've left every other.
  const since = rows.find((r) => r.current)?.first
  return rows.filter((r) => !r.current && (!since || r.last < since)).map((r) => parseTeamRef(r.team)!)
}

// ---------------------------------------------------------------- following

/** The sailor at /profile/{slug}. Only sailors can be followed. */
async function sailorAt(slug: string) {
  const sailor = await queryOne<{ id: number; user_id: string | null }>('SELECT id, user_id FROM sailors WHERE slug = ?', [slug])
  return sailor ?? fail(404, 'Sailor not found.')
}

/** Follow a sailor. Following yourself is refused; following twice is a no-op. */
export async function follow(followerId: string, slug: string) {
  const sailor = await sailorAt(slug)
  if (sailor.user_id === followerId) fail(400, "You can't follow yourself.")
  await query('INSERT IGNORE INTO follows (follower_id, sailor_id) VALUES (?, ?)', [followerId, sailor.id])
}

/** Follow the sailors someone had followed in their browser before logging in. Leaves out themselves, and slugs nobody has. */
export async function followAll(followerId: string, slugs: string[]) {
  const { ids } = await sailorsAt(slugs)
  if (!ids.length) return
  await query('INSERT IGNORE INTO follows (follower_id, sailor_id) SELECT ?, id FROM sailors WHERE id IN (?) AND NOT (user_id <=> ?)', [
    followerId,
    ids,
    followerId,
  ])
}

export async function unfollow(followerId: string, slug: string) {
  const sailor = await sailorAt(slug)
  await query('DELETE FROM follows WHERE follower_id = ? AND sailor_id = ?', [followerId, sailor.id])
}

// ---------------------------------------------------------------- the signed-in user's own profile

export async function myProfile(userId: string, name: string): Promise<MyProfile> {
  const slug = await ensureProfile(userId, name)
  const people = await following(userId)
  const row = await queryOne<{
    email: string
    name: string
    grad_year: number | null
    sailor_slug: string | null
    first_name: string | null
    last_name: string | null
    sailor_grad_year: number | null
  }>(
    `SELECT u.email, u.name, p.grad_year,
            s.slug AS sailor_slug, s.first_name, s.last_name, s.grad_year AS sailor_grad_year
       FROM \`user\` u
       LEFT JOIN profiles p ON p.user_id = u.id
       LEFT JOIN sailors s ON s.user_id = u.id
      WHERE u.id = ?`,
    [userId],
  )
  if (!row) fail(404, 'Account not found.')
  const [first, ...rest] = row.name.trim().split(/\s+/)
  return {
    slug: row.sailor_slug ?? slug,
    email: row.email,
    firstName: row.sailor_slug ? row.first_name! : (first ?? ''),
    lastName: row.sailor_slug ? row.last_name! : rest.join(' '),
    gradYear: row.sailor_slug ? row.sailor_grad_year : row.grad_year,
    hasSailor: !!row.sailor_slug,
    following: people,
  }
}

/** Rename the account (and its claimed sailor) and set the class year. */
export function updateMyProfile(userId: string, input: { firstName: string; lastName: string; gradYear: number | null }) {
  const name = `${input.firstName} ${input.lastName}`.trim()
  return withTransaction(async (conn) => {
    await connExec(conn, 'UPDATE `user` SET name = ?, updatedAt = NOW() WHERE id = ?', [name, userId])
    const sailor = await connExec(conn, 'UPDATE sailors SET first_name = ?, last_name = ?, grad_year = ? WHERE user_id = ?', [
      input.firstName,
      input.lastName,
      input.gradYear,
      userId,
    ])
    await connExec(conn, 'UPDATE profiles SET grad_year = ? WHERE user_id = ?', [sailor.affectedRows ? null : input.gradYear, userId])
  })
}

/** Remember what someone said they're here for, which decides what the home page suggests. */
export async function setStartedAs(userId: string, name: string, as: StartInput['as']) {
  await ensureProfile(userId, name)
  await exec('UPDATE profiles SET started_as = ? WHERE user_id = ?', [as, userId])
}

// ---------------------------------------------------------------- home page

/** Finished regattas someone scored leave the home page after this. All of them are on their profile. */
const SCORED_DAYS = 14

export async function homeFeed(userId: string, today: string, clock: Clock): Promise<HomeFeed> {
  const [next, following, scoredIds] = await Promise.all([
    whatsNext(userId, clock),
    followedBy(userId).then((ids) => followedHighlights(ids, today)),
    // Upcoming and in-progress regattas first (soonest first), then what finished lately and may need a correction.
    query<{ id: number }>(
      `SELECT r.id FROM regattas r
        WHERE ${SCORES} AND (r.status <> 'final' OR r.end_date >= ?)
        ORDER BY r.status = 'final', IF(r.status = 'final', NULL, r.start_date), r.start_date DESC
        LIMIT 5`,
      [userId, userId, addDays(today, -SCORED_DAYS)],
    ),
  ])
  const summaries = await summariesByIds(scoredIds.map((r) => r.id))
  return {
    next,
    following,
    scoring: scoredIds.map((r) => summaries.get(r.id)!),
  }
}
