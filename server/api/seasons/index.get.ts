import { listSeasons } from '../../db/queries/seasons'

export default defineEventHandler(async () => {
  const rows = await listSeasons()
  return rows.map((s) => ({ slug: s.slug, name: s.name, startDate: s.start_date, endDate: s.end_date, regattaCount: s.regatta_count }))
})
