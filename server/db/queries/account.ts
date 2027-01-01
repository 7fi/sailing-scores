import { connExec, connQuery, exec, query, queryOne, withTransaction } from '../../utils/db'
import { fail } from '../../utils/http'
import { notFound } from '../../utils/params'
import { seasonSlugFor } from '../../../shared/utils/format'
import type { AccountOverview, ClaimToReview, Me, TeamRef } from '../../../shared/types/api'
import { SCORES, isSiteAdmin, managedTeams } from './access'
import { feedbackWaiting } from './feedback'
import { hubsOf } from './hub'
import { summariesByIds } from './regattas'
import { openRequests, requestsWaiting } from './teamRequests'
import { parseTeamRef, teamRefJson } from './teamRef'

/** Pending claims on sailors whose current team the user manages (every one for admins). Takes [isAdmin, userId]. */
const CLAIMS_TO_REVIEW = `
       FROM sailor_claims c JOIN sailors s ON s.id = c.sailor_id LEFT JOIN teams t ON t.id = s.team_id
      WHERE c.status = 'pending'
        AND (? OR EXISTS(SELECT 1 FROM team_managers m WHERE m.team_id = s.team_id AND m.user_id = ?))`

export async function accountSummary(user: NonNullable<Me['user']>): Promise<Omit<Me, 'canEmail' | 'pushKey'>> {
  const isAdmin = await isSiteAdmin(user.id)
  const [teams, sailor, claim, hubs, following, claimsWaiting, asked, requests, feedback] = await Promise.all([
    managedTeams(user.id),
    queryOne<{ slug: string; name: string }>(
      "SELECT slug, CONCAT(first_name, ' ', last_name) AS name FROM sailors WHERE user_id = ?",
      [user.id],
    ),
    queryOne<{ slug: string; name: string }>(
      `SELECT s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name
         FROM sailor_claims c JOIN sailors s ON s.id = c.sailor_id
        WHERE c.user_id = ? AND c.status = 'pending'
        ORDER BY c.created_at DESC LIMIT 1`,
      [user.id],
    ),
    // The hub is an extra: if it can't be read, people are still signed in to the rest of the site.
    hubsOf(user.id).catch((err) => {
      console.error('Could not read team hubs:', err)
      return []
    }),
    query<{ slug: string }>('SELECT s.slug FROM follows f JOIN sailors s ON s.id = f.sailor_id WHERE f.follower_id = ?', [user.id]),
    query<{ team: string | null; count: number }>(
      `SELECT t.slug AS team, COUNT(*) AS count ${CLAIMS_TO_REVIEW} GROUP BY t.slug`,
      [isAdmin, user.id],
    ),
    openRequests(user.id),
    requestsWaiting(user.id),
    isAdmin ? feedbackWaiting() : 0,
  ])
  return {
    user,
    isAdmin,
    teams: teams.map(({ id: _id, ...t }) => t),
    sailor: sailor ?? null,
    claim: claim ? { sailor: claim } : null,
    hubs,
    following: following.map((f) => f.slug),
    claimsWaiting,
    asked,
    requestsWaiting: requests,
    feedbackWaiting: feedback,
  }
}

/**
 * The regattas a user scores in one season, and the seasons they score in. `season` defaults to
 * the latest of those (an unknown one does too), so the list starts with what's current.
 */
export async function accountOverview(userId: string, season?: string): Promise<AccountOverview> {
  const seasons = await query<{ slug: string; name: string; regattaCount: number }>(
    `SELECT s.slug, s.name, COUNT(*) AS regattaCount
       FROM regattas r JOIN seasons s ON s.id = r.season_id
      WHERE ${SCORES}
      GROUP BY s.id, s.slug, s.name, s.start_date ORDER BY s.start_date DESC`,
    [userId, userId],
  )
  const chosen = seasons.find((s) => s.slug === season) ?? seasons[0]
  const ids = chosen
    ? await query<{ id: number }>(
        `SELECT r.id FROM regattas r JOIN seasons s ON s.id = r.season_id
          WHERE s.slug = ? AND ${SCORES}
          ORDER BY r.start_date DESC, r.name`,
        [chosen.slug, userId, userId],
      )
    : []
  const summaries = await summariesByIds(ids.map((r) => r.id))
  return { season: chosen?.slug ?? null, seasons, regattas: ids.map((r) => summaries.get(r.id)!) }
}

/** Stop every link for setting a new password that this account was sent. */
export async function dropResetLinks(userId: string) {
  await exec("DELETE FROM verification WHERE identifier LIKE 'reset-password:%' AND value = ?", [userId])
}

// ---------------------------------------------------------------- sailor claims

/** The claims a user can decide, oldest first, on one team if it's given. */
export async function claimsToReview(userId: string, isAdmin: boolean, team?: string): Promise<ClaimToReview[]> {
  const rows = await query<{
    id: number
    slug: string
    first_name: string
    last_name: string
    grad_year: number | null
    team: TeamRef | string | null
    user_name: string
    user_email: string
    created_at: Date
  }>(
    `SELECT c.id, s.slug, s.first_name, s.last_name, s.grad_year,
            IF(t.id IS NULL, NULL, ${teamRefJson('t')}) AS team,
            (SELECT u.name FROM \`user\` u WHERE u.id = c.user_id) AS user_name,
            (SELECT u.email FROM \`user\` u WHERE u.id = c.user_id) AS user_email, c.created_at
            ${CLAIMS_TO_REVIEW} ${team ? 'AND t.slug = ?' : ''}
      ORDER BY c.created_at`,
    [isAdmin, userId, ...(team ? [team] : [])],
  )
  return rows.map((r) => ({
    id: r.id,
    sailor: { slug: r.slug, name: `${r.first_name} ${r.last_name}`, gradYear: r.grad_year, team: parseTeamRef(r.team) },
    user: { name: r.user_name, email: r.user_email },
    createdAt: new Date(r.created_at).toISOString(),
  }))
}

/** Ask to be linked to a sailor record. One claimed sailor and one pending claim per user. */
export function createClaim(userId: string, sailorSlug: string) {
  return withTransaction(async (conn) => {
    const [sailor] = await connQuery<{ id: number; user_id: string | null }>(
      conn,
      'SELECT id, user_id FROM sailors WHERE slug = ? FOR UPDATE',
      [sailorSlug],
    )
    if (!sailor) notFound('Sailor')
    if (sailor.user_id === userId) fail(409, 'This sailor is already yours.')
    if (sailor.user_id) fail(409, 'Someone has already claimed this sailor.')
    const [mine] = await connQuery<{ n: number }>(
      conn,
      `SELECT (SELECT COUNT(*) FROM sailors WHERE user_id = ?)
            + (SELECT COUNT(*) FROM sailor_claims WHERE user_id = ? AND status = 'pending') AS n`,
      [userId, userId],
    )
    if (mine!.n > 0) fail(409, 'You already have a sailor profile or a claim waiting for review.')
    await connExec(conn, 'INSERT INTO sailor_claims (sailor_id, user_id) VALUES (?, ?)', [sailor.id, userId])
  })
}

export async function withdrawClaim(userId: string) {
  await query("DELETE FROM sailor_claims WHERE user_id = ? AND status = 'pending'", [userId])
}

/** Approve or reject a pending claim. The decider must manage the sailor's team, or be an admin. */
export function decideClaim(claimId: number, deciderId: string, approve: boolean) {
  return withTransaction(async (conn) => {
    const [claim] = await connQuery<{ sailor_id: number; user_id: string; status: string; team_id: number | null }>(
      conn,
      `SELECT c.sailor_id, c.user_id, c.status, s.team_id
         FROM sailor_claims c JOIN sailors s ON s.id = c.sailor_id
        WHERE c.id = ? FOR UPDATE`,
      [claimId],
    )
    if (!claim) notFound('Claim')
    const [allowed] = await connQuery<{ ok: 0 | 1 }>(
      conn,
      `SELECT EXISTS(SELECT 1 FROM site_admins WHERE user_id = ?)
           OR EXISTS(SELECT 1 FROM team_managers WHERE user_id = ? AND team_id = ?) AS ok`,
      [deciderId, deciderId, claim.team_id],
    )
    if (!allowed!.ok) fail(403, "Only the sailor's team managers can decide this claim.")
    if (claim.status !== 'pending') fail(409, 'This claim has already been decided.')

    if (approve) {
      const [taken] = await connQuery<{ n: number }>(
        conn,
        'SELECT COUNT(*) AS n FROM sailors WHERE (id = ? AND user_id IS NOT NULL) OR user_id = ?',
        [claim.sailor_id, claim.user_id],
      )
      if (taken!.n > 0) fail(409, 'The sailor or the user is already linked to someone else.')
      await connExec(conn, 'UPDATE sailors SET user_id = ? WHERE id = ?', [claim.user_id, claim.sailor_id])
      await connExec(
        conn,
        `UPDATE sailor_claims SET status = 'rejected', decided_by = ?, decided_at = NOW()
          WHERE sailor_id = ? AND status = 'pending' AND id <> ?`,
        [deciderId, claim.sailor_id, claimId],
      )
    }
    await connExec(conn, 'UPDATE sailor_claims SET status = ?, decided_by = ?, decided_at = NOW() WHERE id = ?', [
      approve ? 'approved' : 'rejected',
      deciderId,
      claimId,
    ])
  })
}

// ---------------------------------------------------------------- seasons (admins)

export function createSeason(input: { name: string; startDate: string; endDate: string }) {
  return withTransaction(async (conn) => {
    const slug = seasonSlugFor(input.startDate)
    const clash = await connQuery<{ slug: string }>(
      conn,
      'SELECT slug FROM seasons WHERE slug = ? OR (start_date <= ? AND end_date >= ?) FOR UPDATE',
      [slug, input.endDate, input.startDate],
    )
    if (clash.length) fail(409, `Season ${clash[0]!.slug} already uses that slug or overlaps those dates.`)
    await connExec(conn, 'INSERT INTO seasons (slug, name, start_date, end_date) VALUES (?, ?, ?, ?)', [
      slug,
      input.name,
      input.startDate,
      input.endDate,
    ])
    return { slug }
  })
}
