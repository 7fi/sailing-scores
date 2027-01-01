import { beforeDeleting } from '../../db/queries/deleteAccount'

/** What the signed-in user should know before deleting their account. */
export default defineEventHandler(async (event) => beforeDeleting((await requireUser(event)).id))
