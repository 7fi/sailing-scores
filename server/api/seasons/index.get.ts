import { currentSeason, listSeasons } from '../../db/queries/seasons'

/** Every season, newest first. `current` marks the one in progress, else the latest that has started. */
export default defineEventHandler(async () => {
  const [rows, current] = await Promise.all([listSeasons(), currentSeason()])
  return rows.map((s) => ({
    slug: s.slug,
    name: s.name,
    startDate: s.start_date,
    endDate: s.end_date,
    regattaCount: s.regatta_count,
    current: s.id === current?.id,
  }))
})
