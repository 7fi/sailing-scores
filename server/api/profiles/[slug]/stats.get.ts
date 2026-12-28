import type { SailorStats } from '../../../../shared/types/api'
import { sailorStats } from '../../../../shared/utils/sailorStats'
import { sailorStatsQuery } from '../../../../shared/validation/schemas'
import { findSailor } from '../../../db/queries/profiles'
import { statRaces } from '../../../db/queries/sailorStats'

/**
 * How a sailor finishes: `?racing=` for the kind of racing, and `?season=`, `?role=`, `?venue=` and so on for part
 * of it. `{ redirect }` when the slug is another address of theirs, as with a profile.
 */
export default defineEventHandler(async (event): Promise<SailorStats | { redirect: string }> => {
  const found = await findSailor(requireParam(event, 'slug'))
  if (!found) notFound('Sailor')
  if ('redirect' in found) return found
  const { id, ...sailor } = found.sailor
  return { sailor, ...sailorStats(await statRaces(id), sailorStatsQuery.parse(getQuery(event))) }
})
