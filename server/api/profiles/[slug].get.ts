import { publicProfile } from '../../db/queries/profiles'

/**
 * A sailor's public profile. `{ redirect }` when the slug is an account that has claimed a sailor, or a sailor merged into another;
 * any other account's is a 404 for everyone but its owner. The session only says whether it's the viewer's own.
 */
export default defineEventHandler(async (event) => {
  const viewer = await getSessionUser(event)
  const found = await publicProfile(requireParam(event, 'slug'), viewer?.id ?? null)
  if (!found) notFound('Profile')
  return found
})
