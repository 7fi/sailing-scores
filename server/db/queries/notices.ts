/** Regattas' notice boards: links to the documents on techscore. Written only by the sync. */
import type { RegattaNotices, RegattaSummary } from '../../../shared/types/api'
import { techscoreNoticeBoard } from '../../../shared/utils/techscore'
import { query, queryOne } from '../../utils/db'

export async function regattaNotices(regatta: RegattaSummary): Promise<RegattaNotices> {
  const [source, rows] = await Promise.all([
    queryOne<{ source_key: string | null }>('SELECT source_key FROM regattas WHERE id = ?', [regatta.id]),
    query<{ title: string; url: string; races: string | null; description: string | null; available: number }>(
      'SELECT title, url, races, description, available FROM regatta_notices WHERE regatta_id = ? ORDER BY position',
      [regatta.id],
    ),
  ])
  return {
    regatta,
    boardUrl: source?.source_key && rows.length ? techscoreNoticeBoard(source.source_key) : null,
    notices: rows.map((n) => ({ title: n.title, url: n.available ? n.url : null, races: n.races, description: n.description })),
  }
}
