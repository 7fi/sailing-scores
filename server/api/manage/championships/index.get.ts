import { parseYearSlug } from '../../../../shared/championships/names'
import type { ManageChampionships } from '../../../../shared/types/api'
import { championshipCorrections, championshipYear } from '../../../db/queries/championships'

/** Site admins: a school year's championships as they are now, with what's been put right in them. */
export default defineEventHandler(async (event): Promise<ManageChampionships> => {
  await requireAdmin(event)
  const year = parseYearSlug(String(getQuery(event).year))
  const found = year ? await championshipYear(requestToday(event), year) : undefined
  if (!found) notFound('Championships')
  return { ...found, corrections: await championshipCorrections(found.year) }
})
