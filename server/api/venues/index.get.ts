import { listVenues } from '../../db/queries/venues'

/** Every venue, for /venues. */
export default defineEventHandler(() => listVenues())
