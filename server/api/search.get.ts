import { search } from '../db/queries/search'
import type { SearchKind } from '../../shared/types/api'

const KINDS: SearchKind[] = ['regattas', 'teams', 'sailors', 'venues']

/** `?q=`, and `?all=sailors` for every match of one kind. */
export default defineEventHandler((event) => {
  const { q, all } = getQuery(event)
  return search(typeof q === 'string' ? q.slice(0, 100) : '', KINDS.find((k) => k === all))
})
