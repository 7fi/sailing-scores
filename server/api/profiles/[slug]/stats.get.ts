import type { SailorStats } from '../../../../shared/types/api'
import { finishPlaces, sailorHighlights } from '../../../../shared/utils/sailorHighlights'
import { pickRaces, sailorStats } from '../../../../shared/utils/sailorStats'
import { sailorStatsQuery } from '../../../../shared/validation/schemas'
import { findSailor } from '../../../db/queries/profiles'
import { sailorRivals, statRaces } from '../../../db/queries/sailorStats'

/**
 * How a sailor finishes: `?racing=` for the kind of racing, and `?season=`, `?role=`, `?venue=` and so on for part
 * of it. `{ redirect }` when the slug is another address of theirs, as with a profile.
 */
export default defineEventHandler(async (event): Promise<SailorStats | { redirect: string }> => {
  const found = await findSailor(requireParam(event, 'slug'))
  if (!found) notFound('Sailor')
  if ('redirect' in found) return found
  const { id, ...sailor } = found.sailor
  const asked = sailorStatsQuery.parse(getQuery(event))
  const races = await statRaces(id)
  const { mine, picked } = pickRaces(races, asked)
  return { sailor, ...sailorStats(races, asked), highlights: sailorHighlights(mine, picked), finishes: finishPlaces(picked), rivals: await sailorRivals(id, picked) }
})
