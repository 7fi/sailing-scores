/** Finding someone's own sailing record, for them to link to their account (createClaim in account.ts). */
import type { TeamRef, UnlinkedRecord } from '../../../shared/types/api'
import { seasonSlugFor } from '../../../shared/utils/format'
import { normalizeForMatch } from '../../../shared/utils/match'
import { ownRecords } from '../../../shared/utils/ownRecord'
import { query } from '../../utils/db'
import { asWords, searchSailors } from './search'
import { parseTeamRef, teamRefJson } from './teamRef'

interface RecordRow {
  id: number
  slug: string
  first_name: string
  last_name: string
  grad_year: number | null
  team: TeamRef | string | null
  last_season: string | null
}

const RECORDS = `
  SELECT s.id, s.slug, s.first_name, s.last_name, s.grad_year, IF(t.id IS NULL, NULL, ${teamRefJson('t')}) AS team,
         (SELECT se.slug FROM roster_entries re JOIN seasons se ON se.id = re.season_id
           WHERE re.sailor_id = s.id ORDER BY se.start_date DESC LIMIT 1) AS last_season
    FROM sailors s LEFT JOIN teams t ON t.id = s.team_id
   WHERE s.user_id IS NULL`

const toRecord = (r: RecordRow): UnlinkedRecord => ({
  slug: r.slug,
  name: `${r.first_name} ${r.last_name}`,
  gradYear: r.grad_year,
  team: parseTeamRef(r.team),
  lastSeason: r.last_season,
})

/** The records that could be theirs, going by the name on their account. */
export async function suggestedRecords(name: string, today: string): Promise<UnlinkedRecord[]> {
  // Any word after the first can be (part of) the last name.
  const words = normalizeForMatch(name).split(' ').slice(1).filter((w) => w.length > 1)
  const whole = normalizeForMatch(name).replaceAll(' ', '')
  if (!words.length) return []
  // "O Hara" and "O'Hara", "Mc Donald" and "McDonald": the end of the name run together is one as well.
  const lasts = [...new Set([...words, words.join('')])]
  const rows = await query<RecordRow>(
    `${RECORDS} AND (${lasts.map(() => `${asWords('s.last_name')} LIKE ?`).join(' OR ')}
                     OR REPLACE(REPLACE(REPLACE(CONCAT(s.first_name, s.last_name), ' ', ''), '-', ''), '''', '') = ?)`,
    [...lasts.map((w) => `% ${w} %`), whole],
  )
  const records = rows.map((r) => ({ firstName: r.first_name, lastName: r.last_name, gradYear: r.grad_year, lastSeason: r.last_season, row: r }))
  return ownRecords(name, records, seasonSlugFor(today)).map((r) => toRecord(r.row))
}

/** The first few that what they typed finds, as on the search page. */
export async function searchRecords(typed: string): Promise<UnlinkedRecord[]> {
  const { rows: hits } = await searchSailors(typed, 10, true)
  if (!hits.length) return []
  const rows = await query<RecordRow>(`${RECORDS} AND s.id IN (?)`, [hits.map((h) => h.id)])
  const byId = new Map(rows.map((r) => [r.id, r]))
  return hits.flatMap((h) => (byId.has(h.id) ? [toRecord(byId.get(h.id)!)] : []))
}
