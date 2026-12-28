import type { Comparison } from '../../../../shared/types/api'
import { compareSailors } from '../../../db/queries/compare'
import { findSailor } from '../../../db/queries/profiles'

/** Two sailors side by side. `{ redirect }` with both slugs when either is another address of theirs. */
export default defineEventHandler(async (event): Promise<Comparison | { redirect: [string, string] }> => {
  const slugs = [requireParam(event, 'a'), requireParam(event, 'b')] as const
  const [a, b] = await Promise.all(slugs.map(findSailor))
  if (!a || !b) notFound('Sailor')
  if ('redirect' in a || 'redirect' in b) return { redirect: ['redirect' in a ? a.redirect : slugs[0], 'redirect' in b ? b.redirect : slugs[1]] }
  if (a.sailor.id === b.sailor.id) fail(400, 'Pick two different sailors.')
  return compareSailors(a.sailor, b.sailor)
})
