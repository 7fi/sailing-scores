import { manageRegatta } from '../../../../../db/queries/manageRegattas'

export default defineEventHandler(async (event) => {
  const { row, access } = await regattaContext(event, 'any')
  return manageRegatta(row, access)
})
