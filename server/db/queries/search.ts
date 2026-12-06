import type { SearchResults } from '../../../shared/types/api'
import { query } from '../../utils/db'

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

export async function search(q: string, limit = 10): Promise<SearchResults> {
  const bq = booleanQuery(q)
  if (!bq) return { regattas: [], teams: [], sailors: [], venues: [] }
  const [regattas, teams, sailors, venues] = await Promise.all([
    query<{ name: string; season: string; slug: string; start_date: string }>(
      `SELECT r.name, s.slug AS season, r.slug, r.start_date
         FROM regattas r JOIN seasons s ON s.id = r.season_id
        WHERE MATCH (r.name) AGAINST (? IN BOOLEAN MODE)
        ORDER BY r.start_date DESC LIMIT ?`,
      [bq, limit],
    ),
    query<{ school_name: string; nickname: string; slug: string }>(
      `SELECT t.school_name, t.nickname, t.slug FROM teams t
        WHERE MATCH (school_name, nickname) AGAINST (? IN BOOLEAN MODE)
        ORDER BY school_name LIMIT ?`,
      [bq, limit],
    ),
    query<
      {
        first_name: string
        last_name: string
        slug: string
        team_slug: string | null
        school_name: string | null
        grad_year: number | null
      }
    >(
      `SELECT sa.first_name, sa.last_name, sa.slug, t.slug AS team_slug, t.school_name, sa.grad_year
         FROM sailors sa LEFT JOIN teams t ON t.id = sa.team_id
        WHERE MATCH (sa.first_name, sa.last_name) AGAINST (? IN BOOLEAN MODE)
        ORDER BY sa.last_name, sa.first_name LIMIT ?`,
      [bq, limit],
    ),
    query<{ name: string; slug: string; city: string | null }>(
      `SELECT name, slug, city FROM venues
        WHERE MATCH (name, city) AGAINST (? IN BOOLEAN MODE)
        ORDER BY name LIMIT ?`,
      [bq, limit],
    ),
  ])
  return {
    regattas: regattas.map((r) => ({ name: r.name, season: r.season, slug: r.slug, startDate: r.start_date })),
    teams: teams.map((t) => ({ schoolName: t.school_name, nickname: t.nickname, slug: t.slug })),
    sailors: sailors.map((s) => ({
      name: `${s.first_name} ${s.last_name}`,
      slug: s.slug,
      team: s.team_slug ? { slug: s.team_slug, schoolName: s.school_name! } : null,
      gradYear: s.grad_year,
    })),
    venues,
  }
}
