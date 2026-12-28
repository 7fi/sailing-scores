import { homeFeed } from '../../db/queries/profiles'

/** The signed-in part of the home page: what's next for you, people you follow, regattas you score. Never cached (see nuxt.config.ts). */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return homeFeed(user.id, requestToday(event), siteClock())
})
