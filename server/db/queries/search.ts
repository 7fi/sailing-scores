import type { RegattaLeader, RegattaStatus, SearchKind, SearchResults, TeamRef } from '../../../shared/types/api'
import { normalizeForMatch } from '../../../shared/utils/match'
import { matchTeams } from '../../../shared/utils/teamNames'
import { query } from '../../utils/db'
import { hostsJson, leaderJson, parseLeader, parseTeamRefs } from './teamRef'

/** How many of each kind to list, and how many when all of one kind are asked for. */
const FEW = 10
const MANY = 500

/** InnoDB's default FULLTEXT stopwords. A required (+) stopword would match nothing, so drop them. */
const STOPWORDS = new Set(
  'a about an are as at be by com de en for from how i in is it la of on or that the this to was what when where who will with und www'.split(' '),
)

/**
 * Turn user input into a FULLTEXT boolean query: every word required, prefix-matched.
 * Everything except letters and digits is stripped, so boolean operators can't be injected.
 */
export function booleanQuery(q: string): string {
  return q
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w))
    .map((w) => `+${w}*`)
    .join(' ')
}

/** SQL for a name as words to match: no apostrophes, and hyphens as spaces, so "obrien" finds O'Brien and "smith" finds Lee-Smith. */
export const asWords = (name: string) =>
  `CONCAT(' ', REPLACE(REPLACE(REPLACE(REPLACE(${name}, '''', ''), '\u2019', ''), '-', ' '), '.', ' '), ' ')`

interface RegattaHit {
  name: string
  season: string
  slug: string
  start_date: string
  status: RegattaStatus
  hosts: TeamRef[] | string | null
  leader: RegattaLeader | string | null
  total: number
}

interface SailorHit {
  id: number
  first_name: string
  last_name: string
  slug: string
  team_slug: string | null
  school_name: string | null
  grad_year: number | null
  total: number
}

/**
 * Sailors whose name has every word typed, each at the start of a word. Of two words or more, some can be
 * from the team's name instead: "anderson tufts". Whole words come first, then whoever sailed most recently.
 * `unlinked` leaves out those whose record is linked to an account.
 */
export async function searchSailors(q: string, limit: number, unlinked = false): Promise<{ rows: SailorHit[]; total: number }> {
  const typed = normalizeForMatch(q).split(' ').filter(Boolean)
  const words = typed.length > 1 ? typed.filter((w) => !['and', 'of', 'the', 'at'].includes(w)) : typed
  if (!words.some((w) => w.length > 1)) return { rows: [], total: 0 }
  const several = words.length > 1
  const each = (column: string, join: 'AND' | 'OR') => `(${words.map(() => `${column} LIKE ?`).join(` ${join} `)})`
  const starts = words.map((w) => `% ${w}%`)
  const whole = words.map((w) => `% ${w} %`)
  const rows = await query<SailorHit>(
    `SELECT s.*, COUNT(*) OVER () AS total
       FROM (SELECT sa.id, sa.first_name, sa.last_name, sa.slug, t.slug AS team_slug, t.school_name, sa.grad_year,
                    ${asWords("CONCAT(sa.first_name, ' ', sa.last_name)")} AS name, ${asWords("COALESCE(t.school_name, '')")} AS school
               FROM sailors sa LEFT JOIN teams t ON t.id = sa.team_id ${unlinked ? 'WHERE sa.user_id IS NULL' : ''}) s
      WHERE ${each('name', 'AND')} ${several ? `OR (${each('name', 'OR')} AND ${each('CONCAT(name, school)', 'AND')})` : ''}
      ORDER BY ${each('name', 'AND')} DESC, ${each('name', 'AND')} DESC,
               (SELECT MAX(se.start_date) FROM roster_entries ro JOIN seasons se ON se.id = ro.season_id WHERE ro.sailor_id = s.id) DESC,
               last_name, first_name
      LIMIT ?`,
    [...starts, ...(several ? [...starts, ...starts] : []), ...starts, ...whole, limit],
  )
  return { rows, total: rows[0]?.total ?? 0 }
}

/**
 * Regattas, teams, sailors and venues matching what someone typed: the first few of each, or nearly
 * everything of the kind in `all`.
 */
export async function search(q: string, all?: SearchKind): Promise<SearchResults> {
  const limit = (kind: SearchKind) => (kind === all ? MANY : FEW)
  const bq = booleanQuery(q)
  const [regattas, teams, sailors, venues] = await Promise.all([
    bq
      ? query<RegattaHit>(
          `SELECT r.name, s.slug AS season, r.slug, r.start_date, r.status, COUNT(*) OVER () AS total,
                  ${hostsJson('r')} AS hosts, ${leaderJson('r')} AS leader
             FROM regattas r JOIN seasons s ON s.id = r.season_id
            WHERE MATCH (r.name) AGAINST (? IN BOOLEAN MODE) AND r.hidden_at IS NULL
            -- The nearest in time, sailed or still to come.
            ORDER BY ABS(DATEDIFF(r.start_date, CURRENT_DATE())), r.start_date DESC LIMIT ?`,
          [bq, limit('regattas')],
        )
      : [],
    // Matched here rather than in SQL, by everything a team is known as. There are only a few hundred.
    query<{ schoolName: string; nickname: string; slug: string }>(
      'SELECT school_name AS schoolName, nickname, slug FROM teams ORDER BY school_name',
    ),
    searchSailors(q, limit('sailors')),
    bq
      ? query<{ name: string; slug: string; city: string | null; total: number }>(
          `SELECT name, slug, city, COUNT(*) OVER () AS total FROM venues
            WHERE MATCH (name, city) AGAINST (? IN BOOLEAN MODE)
            ORDER BY name LIMIT ?`,
          [bq, limit('venues')],
        )
      : [],
  ])
  const matching = normalizeForMatch(q).length > 1 ? matchTeams(teams, q) : []
  return {
    regattas: regattas.map((r) => ({
      name: r.name,
      season: r.season,
      slug: r.slug,
      startDate: r.start_date,
      status: r.status,
      hosts: parseTeamRefs(r.hosts),
      leader: parseLeader(r.leader),
    })),
    teams: matching.slice(0, limit('teams')),
    sailors: sailors.rows.map((s) => ({
      name: `${s.first_name} ${s.last_name}`,
      slug: s.slug,
      team: s.team_slug ? { slug: s.team_slug, schoolName: s.school_name! } : null,
      gradYear: s.grad_year,
    })),
    venues: venues.map((v) => ({ name: v.name, slug: v.slug, city: v.city })),
    totals: {
      regattas: regattas[0]?.total ?? 0,
      teams: matching.length,
      sailors: sailors.total,
      venues: venues[0]?.total ?? 0,
    },
  }
}
