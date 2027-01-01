import { NOT_COUNTED, VISITOR_COOKIE, asksNotToBeTracked, isVisitorId } from '../../shared/utils/visits'

/** Gives a browser the random number its visits are counted under when it opens a page for the first time. */
export default defineEventHandler((event) => {
  if (!useRuntimeConfig(event).public.posthog.key) return
  if (event.method !== 'GET' || event.path.startsWith('/api/') || !getHeader(event, 'accept')?.includes('text/html')) return
  const visitor = getCookie(event, VISITOR_COOKIE)
  // Again each time, so that it doesn't run out for someone who keeps coming.
  if (visitor === NOT_COUNTED) return setVisitor(event, false)
  if (isVisitorId(visitor) || asksNotToBeTracked([getHeader(event, 'sec-gpc'), getHeader(event, 'dnt')])) return
  setVisitor(event, true)
})
