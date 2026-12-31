import { rankingPage } from '../../../db/queries/rankings'
import { isRankingList } from '../../../../shared/utils/rankings'

/** One ranking (shared/utils/rankings.ts), as of the latest day or `?day=yyyy-mm-dd`. */
export default defineEventHandler((event) => {
  const list = requireParam(event, 'list')
  if (!isRankingList(list)) notFound('Ranking')
  return rankingPage(list, rankingDay(event))
})
