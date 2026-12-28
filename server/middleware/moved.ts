import { movedRegatta } from '../db/queries/schedule'

/** A regatta's page, or the data for one: "/s27/owen-mosbacher/rotation", "/api/regattas/s27/owen-mosbacher/rotation". */
const REGATTA = /^((?:\/api(?:\/manage)?\/regattas)?)\/([fs]\d\d)\/([a-z0-9-]+)(?=[/?]|$)(.*)$/

/**
 * Lead a regatta's old address to its new one: the schedule has regattas under other names than techscore gives them later.
 * Not for good (301), which browsers would remember even if another regatta got the address.
 */
export default defineEventHandler(async (event) => {
  if (event.method !== 'GET') return
  const [, api, season, slug, rest] = REGATTA.exec(event.path) ?? []
  if (!season || !slug) return
  const now = await movedRegatta(season, slug)
  if (now) return sendRedirect(event, `${api}/${now.season}/${now.slug}${rest}`, 302)
})
