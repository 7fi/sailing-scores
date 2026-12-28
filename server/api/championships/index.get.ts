import { parseYearSlug } from '../../../shared/championships/names'
import { championshipYear } from '../../db/queries/championships'

/** The national championships of a school year (`?year=2026-27`), by default the one in progress or the latest. */
export default defineEventHandler(async (event) => {
  const asked = getQuery(event).year
  const year = asked === undefined ? undefined : parseYearSlug(String(asked))
  const found = year === null ? undefined : await championshipYear(requestToday(event), year)
  if (!found) notFound('Championships')
  return found
})
