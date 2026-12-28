/**
 * A team's season rosters, edited by its managers and admins: copying the last one, and adding people by name.
 *
 * Techscore's sailors come from the sync, which knows them by techscore's key. Someone a manager adds before they've
 * raced has none yet, so the sync gives their record its key the first time a sailor of that name races for the
 * team (adoptHandMade in ../sync/write.ts). Until then the name is all there is to go by, which is why names are always
 * looked up first, and looked up again when they're saved.
 */
import type { ManageRoster, RosterReview, TeamRef } from '../../../shared/types/api'
import { nameKey } from '../../../shared/utils/duplicates'
import { hasLeft, likeness, type KnownSailor, type TypedPerson } from '../../../shared/utils/roster'
import { nextSlug, slugify } from '../../../shared/utils/slug'
import type { RosterAddInput, RosterReviewInput } from '../../../shared/validation/schemas'
import { connExec, connQuery, query, queryOne, withTransaction, type Conn } from '../../utils/db'
import { fail, rejectIf } from '../../utils/http'
import { notFound } from '../../utils/params'
import { updateTeams } from '../mergeSailors'
import { list } from '../statements'
import type { SeasonRow } from '../types'
import { LATEST_SEASON } from './hub'
import { takenProfileSlugs } from './profiles'
import { parseTeamRef, teamRefJson } from './teamRef'

export async function findSeasonOrFail(slug: string): Promise<SeasonRow> {
  const season = await queryOne<SeasonRow>('SELECT id, slug, name, start_date, end_date FROM seasons WHERE slug = ?', [slug])
  if (!season) notFound('Season')
  return season
}

const fullName = (s: { first_name: string; last_name: string }) => `${s.first_name} ${s.last_name}`

/** The latest season sailor `s` was on a roster: its slug. */
const LAST_SEASON = `(SELECT se.slug FROM roster_entries re JOIN seasons se ON se.id = re.season_id
    WHERE re.sailor_id = s.id ORDER BY se.start_date DESC LIMIT 1)`

type CandidateRow = { id: number; slug: string; first_name: string; last_name: string; grad_year: number | null; last_season: string | null }
const toCandidate = (s: CandidateRow, season: SeasonRow) => ({
  id: s.id,
  slug: s.slug,
  name: fullName(s),
  gradYear: s.grad_year,
  lastSeason: s.last_season,
  left: hasLeft({ gradYear: s.grad_year, lastSeason: s.last_season }, season.slug),
})

/** The team's sailors who aren't on a season's roster, those who sailed most recently first. */
export async function notOnRoster(teamId: number, season: SeasonRow) {
  const rows = await query<CandidateRow>(
    `SELECT * FROM (
       SELECT s.id, s.slug, s.first_name, s.last_name, s.grad_year, ${LAST_SEASON} AS last_season
         FROM sailors s
        WHERE s.team_id = ?
          AND NOT EXISTS(SELECT 1 FROM roster_entries re WHERE re.sailor_id = s.id AND re.team_id = ? AND re.season_id = ?)) x
      ORDER BY (SELECT start_date FROM seasons se WHERE se.slug = x.last_season) DESC, last_name, first_name`,
    [teamId, teamId, season.id],
  )
  return rows.map((s) => toCandidate(s, season))
}

export async function manageRoster(teamId: number, season: SeasonRow, seasons: ManageRoster['seasons']): Promise<ManageRoster> {
  const [roster, others] = await Promise.all([
    query<{ id: number; slug: string; first_name: string; last_name: string; grad_year: number | null; claimed: 0 | 1; races: number }>(
      `SELECT s.id, s.slug, s.first_name, s.last_name, s.grad_year, s.user_id IS NOT NULL AS claimed,
              (SELECT COUNT(*) FROM rp_entries rp JOIN entries e ON e.id = rp.entry_id JOIN regattas r ON r.id = e.regatta_id
                WHERE rp.sailor_id = s.id AND e.team_id = re.team_id AND r.season_id = re.season_id) AS races
         FROM roster_entries re JOIN sailors s ON s.id = re.sailor_id
        WHERE re.team_id = ? AND re.season_id = ?
        ORDER BY s.grad_year, s.last_name, s.first_name`,
      [teamId, season.id],
    ),
    notOnRoster(teamId, season),
  ])
  return {
    season: { slug: season.slug, name: season.name },
    seasons,
    roster: roster.map((s) => ({ id: s.id, slug: s.slug, name: fullName(s), gradYear: s.grad_year, claimed: !!s.claimed, races: s.races })),
    others,
    previous: roster.length ? null : await previousRoster(teamId, season),
  }
}

/** The team's last roster before a season. */
async function previousRoster(teamId: number, season: SeasonRow): Promise<ManageRoster['previous']> {
  const last = await queryOne<{ id: number; slug: string; name: string }>(
    `SELECT se.id, se.slug, se.name FROM seasons se
      WHERE se.start_date < ? AND EXISTS(SELECT 1 FROM roster_entries re WHERE re.team_id = ? AND re.season_id = se.id)
      ORDER BY se.start_date DESC LIMIT 1`,
    [season.start_date, teamId],
  )
  if (!last) return null
  const sailors = await query<CandidateRow & { moved_to: string | null }>(
    `SELECT s.id, s.slug, s.first_name, s.last_name, s.grad_year, ${LAST_SEASON} AS last_season, IF(t.id = r.team_id, NULL, t.school_name) AS moved_to
       FROM roster_entries r JOIN sailors s ON s.id = r.sailor_id LEFT JOIN teams t ON t.id = s.team_id
      WHERE r.team_id = ? AND r.season_id = ?
      ORDER BY s.grad_year, s.last_name, s.first_name`,
    [teamId, last.id],
  )
  return { season: { slug: last.slug, name: last.name }, sailors: sailors.map((s) => ({ ...toCandidate(s, season), movedTo: s.moved_to })) }
}

// ---------------------------------------------------------------- looking people up

interface Known extends KnownSailor {
  id: number
  team: TeamRef | null
  onRoster: boolean
}

/** Every sailor these people could be: anyone on the team, and namesakes elsewhere. */
async function possibleSailors(conn: Conn | null, teamId: number, seasonId: number, people: TypedPerson[]): Promise<Known[]> {
  const sql = `SELECT s.id, s.first_name, s.last_name, s.grad_year, s.team_id = ? AS here, ${LAST_SEASON} AS last_season,
            IF(t.id IS NULL, NULL, ${teamRefJson('t')}) AS team,
            EXISTS(SELECT 1 FROM roster_entries o WHERE o.team_id = ? AND o.season_id = ? AND o.sailor_id = s.id) AS on_roster
       FROM sailors s LEFT JOIN teams t ON t.id = s.team_id
      WHERE s.team_id = ? OR REGEXP_REPLACE(CONCAT(s.first_name, s.last_name), '[^[:alnum:]]', '') IN (?)`
  const params = [teamId, teamId, seasonId, teamId, list([...new Set(people.map((p) => nameKey(`${p.firstName} ${p.lastName}`)))])]
  type Row = Omit<CandidateRow, 'slug'> & { here: 0 | 1 | null; team: TeamRef | string | null; on_roster: 0 | 1 }
  const rows = await (conn ? connQuery<Row>(conn, sql, params) : query<Row>(sql, params))
  return rows.map((s) => ({
    id: s.id, firstName: s.first_name, lastName: s.last_name, gradYear: s.grad_year, lastSeason: s.last_season,
    here: !!s.here, team: parseTeamRef(s.team), onRoster: !!s.on_roster,
  }))
}

const RANK = { same: 0, maybe: 1 }

/** The sailors one person could be, likeliest first. */
function matchesOf(person: TypedPerson, known: Known[], season: string) {
  return known
    .flatMap((sailor) => {
      const sure = likeness(person, sailor, season)
      return sure ? [{ sailor, sure }] : []
    })
    .sort((a, b) => RANK[a.sure] - RANK[b.sure] || Number(b.sailor.here) - Number(a.sailor.here) || (b.sailor.gradYear ?? 0) - (a.sailor.gradYear ?? 0) || a.sailor.id - b.sailor.id)
}

/** Look up names before they're added. Nothing is saved. */
export async function reviewRoster(teamId: number, season: SeasonRow, { people: typed, eitherOrder }: RosterReviewInput): Promise<RosterReview> {
  const swapped = typed.map((p) => ({ ...p, firstName: p.lastName, lastName: p.firstName }))
  const known = await possibleSailors(null, teamId, season.id, eitherOrder ? [...typed, ...swapped] : typed)
  const teammates = (people: TypedPerson[]) => people.filter((p) => known.some((s) => s.here && likeness(p, s, season.slug) === 'same')).length
  // The team's own sailors say which of two columns has the first names.
  const people = eitherOrder && teammates(swapped) > teammates(typed) ? swapped : typed
  return {
    people: people.map((p) => {
      const matches = matchesOf(p, known, season.slug)
      const sure = matches.filter((m) => m.sure === 'same')
      return {
        firstName: p.firstName,
        lastName: p.lastName,
        gradYear: p.gradYear,
        matches: matches.map(({ sailor: s }) => ({
          id: s.id, name: `${s.firstName} ${s.lastName}`, gradYear: s.gradYear, team: s.team, lastSeason: s.lastSeason, onRoster: s.onRoster,
        })),
        pick: sure.length === 1 ? sure[0]!.sailor.id : matches.length ? null : 'new',
      }
    }),
  }
}

// ---------------------------------------------------------------- saving

/**
 * Put sailors on the roster, and people without a record in it and on the site. New people are looked up again under a
 * lock on the team: someone who has turned up since they were reviewed (another manager saving the same list) stops it.
 */
export function addToRoster(teamId: number, season: SeasonRow, { sailorIds, newSailors }: RosterAddInput) {
  return withTransaction(async (conn) => {
    await connQuery(conn, 'SELECT id FROM teams WHERE id = ? FOR UPDATE', [teamId])
    const ids = [...new Set(sailorIds)]
    const found = await connQuery<{ id: number }>(conn, 'SELECT id FROM sailors WHERE id IN (?)', [list(ids)])
    if (found.length !== ids.length) fail(409, "One of these sailors isn't here any more. Reload the page and try again.")

    if (newSailors.length) {
      const twice = newSailors.filter((p, i) => newSailors.findIndex((q) => isTwin(p, q)) !== i)
      rejectIf(twice.map((p) => `${p.firstName} ${p.lastName} is on the list twice. Change one of them or leave them out.`))
      const known = await possibleSailors(conn, teamId, season.id, newSailors)
      const turnedUp = newSailors.filter((p) => matchesOf(p, known, season.slug).some((m) => !p.not.includes(m.sailor.id)))
      if (turnedUp.length) {
        fail(409, 'Check the list again.', turnedUp.map((p) => `${p.firstName} ${p.lastName} could be a sailor who is already here. Check the list again.`))
      }
      for (const p of newSailors) ids.push(await createSailor(conn, teamId, p))
    }
    await connExec(conn, 'INSERT IGNORE INTO roster_entries (team_id, season_id, sailor_id) VALUES ?', [ids.map((id) => [teamId, season.id, id])])
    await takeOver(conn, teamId, season, ids)
    return { added: ids.length, created: newSailors.length }
  })
}

const isTwin = (a: TypedPerson, b: TypedPerson) =>
  nameKey(`${a.firstName} ${a.lastName}`) === nameKey(`${b.firstName} ${b.lastName}`) && a.gradYear === b.gradYear

async function createSailor(conn: Conn, teamId: number, p: RosterAddInput['newSailors'][number]): Promise<number> {
  const base = slugify(`${p.firstName} ${p.lastName}`).slice(0, 88) || 'sailor'
  // Sailor and account profiles share one slug namespace.
  const slug = nextSlug(base, await takenProfileSlugs(conn, base))
  const { insertId } = await connExec(conn, 'INSERT INTO sailors (slug, first_name, last_name, grad_year, gender, team_id) VALUES (?, ?, ?, ?, ?, ?)', [
    slug, p.firstName, p.lastName, p.gradYear, p.gender, teamId,
  ])
  return insertId
}

/**
 * Sailors who have come from another team are this one's from now on, unless that team has them on its roster this
 * season: then only their races can say, so a wrong pick doesn't cost them their own team's hub. Rosters of past seasons
 * don't move anyone.
 */
async function takeOver(conn: Conn, teamId: number, season: SeasonRow, ids: number[]) {
  await connExec(
    conn,
    `UPDATE sailors s SET s.team_id = ?
      WHERE s.id IN (?) AND NOT (s.team_id <=> ?) AND ? >= ${LATEST_SEASON}
        AND NOT EXISTS(SELECT 1 FROM roster_entries re JOIN seasons se ON se.id = re.season_id
                        WHERE re.sailor_id = s.id AND re.team_id = s.team_id AND se.start_date >= ${LATEST_SEASON})`,
    [teamId, ids, teamId, season.start_date],
  )
}

/** Take a sailor off a season's roster, unless they already have RP for the team that season. */
export function removeFromRoster(teamId: number, seasonId: number, sailorId: number) {
  return withTransaction(async (conn) => {
    const [sailed] = await connQuery<{ n: number }>(
      conn,
      `SELECT COUNT(*) AS n FROM rp_entries rp JOIN entries e ON e.id = rp.entry_id JOIN regattas r ON r.id = e.regatta_id
        WHERE rp.sailor_id = ? AND e.team_id = ? AND r.season_id = ?`,
      [sailorId, teamId, seasonId],
    )
    if (sailed!.n) fail(409, 'This sailor is in RP for the team this season, so they stay on the roster.')
    await connExec(conn, 'DELETE FROM roster_entries WHERE team_id = ? AND season_id = ? AND sailor_id = ?', [teamId, seasonId, sailorId])
    // Someone who was only put on it by mistake goes back to the team they came from.
    const [stays] = await connQuery<{ n: number }>(conn, 'SELECT COUNT(*) AS n FROM roster_entries WHERE team_id = ? AND sailor_id = ?', [teamId, sailorId])
    if (!stays!.n) await updateTeams(conn, [sailorId])
  })
}
