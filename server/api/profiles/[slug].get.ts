import { publicProfile } from '../../db/queries/profiles'

/**
 * A sailor's or an account's public profile. `{ redirect }` when the slug is an account that
 * has since claimed a sailor. Reads the session only to say whether the viewer follows them.
 */
export default defineEventHandler(async (event) => {
  const viewer = await getSessionUser(event)
  const found = await publicProfile(requireParam(event, 'slug'), viewer?.id ?? null)
  if (!found) notFound('Profile')
  return found
})
