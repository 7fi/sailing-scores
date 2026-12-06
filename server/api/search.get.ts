import { search } from '../db/queries/search'

export default defineEventHandler((event) => {
  const q = getQuery(event).q
  return search(typeof q === 'string' ? q.slice(0, 100) : '')
})
