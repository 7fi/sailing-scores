import { rankingGraph } from '../../../db/queries/rankings'
import { GRAPH_MOST, GRAPH_TOP, graphYears } from '../../../../shared/utils/rankingGraph'
import { isRankingList } from '../../../../shared/utils/rankings'

/**
 * One ranking over time, up to the latest day or `?day=yyyy-mm-dd`. `?years=` is how far back, `?top=` how many
 * from the top, `?conference=` only ranks one conference, and `?find=` is who to show the places around instead.
 */
export default defineEventHandler((event) => {
  const list = requireParam(event, 'list')
  if (!isRankingList(list)) notFound('Ranking')
  const { years, top, conference, find } = getQuery(event)
  const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined)
  return rankingGraph(list, {
    day: rankingDay(event),
    years: graphYears(list, years),
    top: Math.min(GRAPH_MOST, Math.max(GRAPH_TOP, Math.trunc(Number(top)) || 0)),
    conference: text(conference),
    find: text(find),
  })
})
