import { regattaNotices } from '../../../../db/queries/notices'

/** The documents the host has posted: sailing instructions, course diagrams and so on. Public. */
export default defineEventHandler(async (event) => {
  const regatta = await regattaPage(event)
  return regattaNotices(regatta)
})
