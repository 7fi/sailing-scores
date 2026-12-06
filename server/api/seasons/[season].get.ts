import { regattasInSeason } from '../../db/queries/regattas'
import { findSeason } from '../../db/queries/seasons'

export default defineEventHandler(async (event) => {
  const season = await findSeason(requireParam(event, 'season'))
  if (!season) notFound('Season')
  return {
    season: { slug: season.slug, name: season.name, startDate: season.start_date, endDate: season.end_date },
    regattas: await regattasInSeason(season.id),
  }
})
