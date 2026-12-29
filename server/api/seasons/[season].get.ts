import { regattasInSeason } from '../../db/queries/regattas'
import { findSeason } from '../../db/queries/seasons'

export default defineEventHandler(async (event) => {
  const season = await findSeason(requireParam(event, 'season'))
  if (!season) notFound('Season')
  const [regattas, strengths] = await Promise.all([regattasInSeason(season.id), seasonStrengths(season.id)])
  const strength = new Map(strengths.map((s) => [s.regattaId, s.rating]))
  return {
    season: { slug: season.slug, name: season.name, startDate: season.start_date, endDate: season.end_date },
    regattas: regattas.map((r) => ({ ...r, strength: strength.get(r.id) ?? null })),
  }
})
