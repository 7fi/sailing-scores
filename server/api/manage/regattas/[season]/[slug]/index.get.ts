import { manageRegatta } from '../../../../../db/queries/manageRegattas'

export default defineEventHandler(async (event) => {
  const { row, access } = await regattaContext(event, 'any')
  const [managed, events] = await Promise.all([manageRegatta(row, access), useEvents()])
  return { ...managed, regatta: { ...managed.regatta, pages: pagesOf(managed.regatta, events) } }
})
