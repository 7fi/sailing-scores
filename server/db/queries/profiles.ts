import { randomInt } from 'node:crypto'
import type { Conn } from '../../utils/db'
import { connExec, connQuery, exec, query, queryOne, withTransaction } from '../../utils/db'
import { fail } from '../../utils/http'
import { nextSlug, slugify } from '../../../shared/utils/slug'
import type {
  FollowedResult,
  HomeFeed,
  MyProfile,
  ProfileRef,
  PublicProfile,
  RegattaStatus,
  TeamRef,
} from '../../../shared/types/api'
import { isSiteAdmin, managedTeams } from './access'
import { summariesByIds } from './regattas'
import { sailorResults } from './sailors'
import { listSavedPlaces } from './savedPlaces'
import { parseTeamRef, teamRefJson } from './teamRef'

/*
 * Profiles. A profile slug names either a sailor record or an account (`profiles.slug`); the
 * two share one namespace. An account that has claimed a sailor shows the sailor's page, and
 * its own slug redirects there.
 */

/** Slugs starting with `base` already used by a sailor or an account. Pass `conn` inside a transaction. */
export async function takenProfileSlugs(conn: Conn | null, base: string): Promise<string[]> {
  const sql = 'SELECT slug FROM sailors WHERE slug LIKE ? UNION SELECT slug FROM profiles WHERE slug LIKE ?'
  const params = [`${base}%`, `${base}%`]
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

/** What a slug names, or where it now lives (an account that has claimed a sailor). */
async function resolve(slug: string): Promise<{ target: Target } | { redirect: string } | undefined> {
  const sailor = await queryOne<{ id: number; user_id: string | null }>('SELECT id, user_id FROM sailors WHERE slug = ?', [slug])
  if (sailor) return { target: { kind: 'sailor', sailorId: sailor.id, userId: sailor.user_id } }
  const account = await queryOne<{ user_id: string; sailor_slug: string | null }>(
    `SELECT p.user_id, s.slug AS sailor_slug FROM profiles p LEFT JOIN sailors s ON s.user_id = p.user_id WHERE p.slug = ?`,
    [slug],
  )
  if (!account) return undefined
  if (account.sailor_slug) return { redirect: account.sailor_slug }
  return { target: { kind: 'account', userId: account.user_id } }
}

interface RefRow {
  slug: string | null
  name: string
  team: TeamRef | string | null
}
const toRefs = (rows: RefRow[]): ProfileRef[] =>
  rows.filter((r) => r.slug).map((r) => ({ slug: r.slug!, name: r.name, team: parseTeamRef(r.team) }))

/** People this account follows: sailor records, and accounts (shown as their sailor if claimed). */
function following(userId: string): Promise<RefRow[]> {
  return query<RefRow>(
    `SELECT COALESCE(ts.slug, us.slug, up.slug) AS slug,
            COALESCE(CONCAT(ts.first_name, ' ', ts.last_name), CONCAT(us.first_name, ' ', us.last_name), uu.name) AS name,
            IF(t.id IS NULL, NULL, ${teamRefJson('t')}) AS team
       FROM follows f
       LEFT JOIN sailors ts ON ts.id = f.sailor_id
       LEFT JOIN \`user\` uu ON uu.id = f.user_id
       LEFT JOIN sailors us ON us.user_id = f.user_id
       LEFT JOIN profiles up ON up.user_id = f.user_id
       LEFT JOIN teams t ON t.id = COALESCE(ts.team_id, us.team_id)
      WHERE f.follower_id = ?
      ORDER BY name`,
    [userId],
  )
}

/** How many accounts follow a sailor record and/or an account. */
async function followerCount(sailorId: number | null, userId: string | null): Promise<number> {
  const row = await queryOne<{ n: number }>(
    'SELECT COUNT(DISTINCT follower_id) AS n FROM follows WHERE sailor_id = ? OR user_id = ?',
    [sailorId, userId],
  )
  return Number(row?.n ?? 0)
}

/** Accounts following a sailor record and/or an account. Only the profile's owner sees this list. */
function followers(sailorId: number | null, userId: string | null): Promise<RefRow[]> {
  return query<RefRow>(
    `SELECT ANY_VALUE(COALESCE(fs.slug, fp.slug)) AS slug,
            ANY_VALUE(COALESCE(CONCAT(fs.first_name, ' ', fs.last_name), fu.name)) AS name,
            ANY_VALUE(IF(t.id IS NULL, NULL, ${teamRefJson('t')})) AS team
       FROM follows f
       JOIN \`user\` fu ON fu.id = f.follower_id
       LEFT JOIN sailors fs ON fs.user_id = fu.id
       LEFT JOIN profiles fp ON fp.user_id = fu.id
       LEFT JOIN teams t ON t.id = fs.team_id
      WHERE f.sailor_id = ? OR f.user_id = ?
      GROUP BY fu.id
      ORDER BY name`,
    [sailorId, userId],
  )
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

  const [sailor, account, results, admin, manages, scored, followingRows, followerTotal, followerRows, viewerFollows] = await Promise.all([
    sailorId
      ? queryOne<{ first_name: string; last_name: string; grad_year: number | null; team: TeamRef | string | null }>(
          `SELECT s.first_name, s.last_name, s.grad_year, IF(t.id IS NULL, NULL, ${teamRefJson('t')}) AS team
             FROM sailors s LEFT JOIN teams t ON t.id = s.team_id WHERE s.id = ?`,
          [sailorId],
        )
      : undefined,
    userId
      ? queryOne<{ name: string; created_at: Date; grad_year: number | null }>(
          'SELECT u.name, u.createdAt AS created_at, p.grad_year FROM `user` u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?',
          [userId],
        )
      : undefined,
    sailorId ? sailorResults(sailorId) : Promise.resolve([]),
    userId ? isSiteAdmin(userId) : Promise.resolve(false),
    userId ? managedTeams(userId) : Promise.resolve([]),
    userId ? scoring(userId) : Promise.resolve([]),
    userId ? following(userId) : Promise.resolve([]),
    followerCount(sailorId, userId),
    // Who follows someone is theirs to see: everyone else gets the number only.
    self ? followers(sailorId, userId) : Promise.resolve(null),
    viewerId ? isFollowing(viewerId, sailorId, userId) : Promise.resolve(false),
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
      claimed: target.kind === 'sailor' && !!userId,
      memberSince: account ? new Date(account.created_at).toISOString() : null,
      admin,
      manages: manages.map(({ id: _id, ...t }) => t),
      results,
      scoring: scored,
      following: toRefs(followingRows),
      followerCount: followerTotal,
      followers: followerRows && toRefs(followerRows),
      viewer: { signedIn: !!viewerId, self, following: viewerFollows },
    },
  }
}

async function isFollowing(viewerId: string, sailorId: number | null, userId: string | null) {
  const row = await queryOne<{ n: number }>(
    'SELECT COUNT(*) AS n FROM follows WHERE follower_id = ? AND (sailor_id = ? OR user_id = ?)',
    [viewerId, sailorId, userId],
  )
  return row!.n > 0
}

// ---------------------------------------------------------------- following

/** Follow the person at `slug`. Following yourself is refused; following twice is a no-op. */
export async function follow(followerId: string, slug: string) {
  const found = await resolve(slug)
  if (!found) fail(404, 'Profile not found.')
  const target = 'redirect' in found ? (await resolve(found.redirect))! : found
  if ('redirect' in target) fail(404, 'Profile not found.')
  const t = target.target
  if (t.userId === followerId) fail(400, "You can't follow yourself.")
  if (t.kind === 'sailor') {
    await query('INSERT IGNORE INTO follows (follower_id, sailor_id) VALUES (?, ?)', [followerId, t.sailorId])
  } else {
    await query('INSERT IGNORE INTO follows (follower_id, user_id) VALUES (?, ?)', [followerId, t.userId])
  }
}

/** Stop following the person at `slug`, whether the follow was of their sailor or their account. */
export async function unfollow(followerId: string, slug: string) {
  const found = await resolve(slug)
  if (!found) fail(404, 'Profile not found.')
  const target = 'redirect' in found ? (await resolve(found.redirect))! : found
  if ('redirect' in target) fail(404, 'Profile not found.')
  const t = target.target
  await query('DELETE FROM follows WHERE follower_id = ? AND (sailor_id = ? OR user_id = ?)', [
    followerId,
    t.kind === 'sailor' ? t.sailorId : null,
    t.userId,
  ])
}

// ---------------------------------------------------------------- the signed-in user's own profile

export async function myProfile(userId: string, name: string): Promise<MyProfile> {
  const slug = await ensureProfile(userId, name)
  const row = await queryOne<{
    email: string
    name: string
    created_at: Date
    grad_year: number | null
    sailor_slug: string | null
    first_name: string | null
    last_name: string | null
    sailor_grad_year: number | null
  }>(
    `SELECT u.email, u.name, u.createdAt AS created_at, p.grad_year,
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
    memberSince: new Date(row.created_at).toISOString(),
    hasSailor: !!row.sailor_slug,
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

// ---------------------------------------------------------------- home page

export async function homeFeed(userId: string): Promise<HomeFeed> {
  const sailor = await queryOne<{ id: number }>('SELECT id FROM sailors WHERE user_id = ?', [userId])
  const [results, followed, followingCount, scoredIds, places] = await Promise.all([
    sailor ? sailorResults(sailor.id, 6) : Promise.resolve([]),
    followedResults(userId, 8),
    queryOne<{ n: number }>('SELECT COUNT(*) AS n FROM follows WHERE follower_id = ?', [userId]),
    // Upcoming and in-progress regattas first (soonest first), then the latest finished ones.
    query<{ id: number }>(
      `SELECT r.id FROM regattas r
        WHERE EXISTS(SELECT 1 FROM regatta_scorers s WHERE s.regatta_id = r.id AND s.user_id = ?)
           OR EXISTS(SELECT 1 FROM regatta_hosts h JOIN team_managers m ON m.team_id = h.team_id
                      WHERE h.regatta_id = r.id AND m.user_id = ?)
        ORDER BY r.status = 'final', IF(r.status = 'final', NULL, r.start_date), r.start_date DESC
        LIMIT 5`,
      [userId, userId],
    ),
    listSavedPlaces(userId, 6),
  ])
  const summaries = await summariesByIds(scoredIds.map((r) => r.id))
  return {
    results,
    following: followed,
    followingCount: followingCount!.n,
    scoring: scoredIds.map((r) => summaries.get(r.id)!),
    places,
  }
}

/** The latest regattas sailed by the sailors this user follows (directly, or through an account). */
async function followedResults(userId: string, limit: number): Promise<FollowedResult[]> {
  const rows = await query<{
    sailor_slug: string
    sailor_name: string
    sailor_team: TeamRef | string | null
    regatta_slug: string
    season: string
    regatta_name: string
    start_date: string
    end_date: string
    status: RegattaStatus
    entry_count: number
    team: TeamRef | string
    position: number | null
  }>(
    `WITH followed AS (
       SELECT sailor_id AS id FROM follows WHERE follower_id = ? AND sailor_id IS NOT NULL
       UNION
       SELECT s.id FROM follows f JOIN sailors s ON s.user_id = f.user_id WHERE f.follower_id = ?
     )
     SELECT ANY_VALUE(sa.slug) AS sailor_slug, ANY_VALUE(CONCAT(sa.first_name, ' ', sa.last_name)) AS sailor_name,
            ANY_VALUE(IF(st.id IS NULL, NULL, ${teamRefJson('st')})) AS sailor_team,
            ANY_VALUE(r.slug) AS regatta_slug, ANY_VALUE(se.slug) AS season, ANY_VALUE(r.name) AS regatta_name,
            ANY_VALUE(r.start_date) AS start_date, ANY_VALUE(r.end_date) AS end_date, ANY_VALUE(r.status) AS status,
            ANY_VALUE(r.entry_count) AS entry_count, ANY_VALUE(${teamRefJson('t')}) AS team,
            ANY_VALUE(er.position) AS position
       FROM followed fo
       JOIN sailors sa ON sa.id = fo.id
       LEFT JOIN teams st ON st.id = sa.team_id
       JOIN rp_entries rp ON rp.sailor_id = fo.id
       JOIN entries e ON e.id = rp.entry_id
       JOIN teams t ON t.id = e.team_id
       JOIN regattas r ON r.id = e.regatta_id
       JOIN seasons se ON se.id = r.season_id
       LEFT JOIN entry_results er ON er.entry_id = e.id
      GROUP BY fo.id, e.id
      ORDER BY start_date DESC, regatta_name, sailor_name
      LIMIT ?`,
    [userId, userId, limit],
  )
  return rows.map((r) => ({
    person: { slug: r.sailor_slug, name: r.sailor_name, team: parseTeamRef(r.sailor_team) },
    regatta: {
      slug: r.regatta_slug,
      season: r.season,
      name: r.regatta_name,
      startDate: r.start_date,
      endDate: r.end_date,
      status: r.status,
      entryCount: r.entry_count,
    },
    team: parseTeamRef(r.team)!,
    position: r.position,
  }))
}

