import { rankingPage } from '../../db/queries/rankings'
import { isRankingList } from '../../../shared/utils/rankings'

/** One ranking (shared/utils/rankings.ts), as of the latest day or `?day=yyyy-mm-dd`. */
export default defineEventHandler((event) => {
  const list = requireParam(event, 'list')
  if (!isRankingList(list)) notFound('Ranking')
  const day = getQuery(event).day
  return rankingPage(list, typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined)
})
