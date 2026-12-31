import type { H3Event } from 'h3'
import type { RegattaSummary } from '../../shared/types/api'
import { allEditions } from '../db/queries/history'
import { firstRankings } from '../db/queries/rankings'
import { findRegatta, summariesByIds } from '../db/queries/regattas'
import { racingOfRegatta } from '../db/schedule/match'
import { eventsAmong, type Events } from '../history/editions'

const TEN_MINUTES = 600_000
type Known = Events & {
  /** The day of the first rankings there are. */
  rankedSince: string | null
}
let events: Promise<Known> | undefined
let readAt = 0
const read = async (): Promise<Known> => {
  const [all, rankedSince] = await Promise.all([allEditions(), firstRankings()])
  return { ...eventsAmong(all), rankedSince }
}

/**
 * Which regattas are the same event in other years. Worked out from all of them, so it's kept, and read again behind the
 * scenes once it's ten minutes old.
 */
export function useEvents(): Promise<Known> {
  const old = Date.now() - readAt > TEN_MINUTES
  if (old) readAt = Date.now()
  if (!events) {
    events = read()
    events.catch(() => (events = undefined))
  } else if (old) {
    read().then((e) => (events = Promise.resolve(e))).catch((e) => console.error('[events]', e))
  }
  return events
}

/** The regatta in the address, with which pages it has. Stops with 404 when there's none. */
export async function regattaPage(event: H3Event): Promise<RegattaSummary> {
  const [regatta, events] = await Promise.all([findRegatta(requireParam(event, 'season'), requireParam(event, 'slug')), useEvents()])
  if (!regatta) notFound('Regatta')
  return { ...regatta, pages: pagesOf(regatta, events) }
}

/** History takes results from another year, and Stats a finished championship with something to say about it. */
export const pagesOf = (r: RegattaSummary, events: Known) => ({
  history: events.others(r.id).some((e) => e.status === 'final'),
  stats: r.status === 'final' && events.isBig(r.id) && hasStats(r, events),
})
function hasStats(r: RegattaSummary, { rankedSince }: Known): boolean {
  const racing = racingOfRegatta(r.name, r.scoring === 'team', r.singlehanded)
  // Nearly all there is to say about team racing takes ratings. Match racing's races aren't here.
  return racing === 'team' ? rankedSince != null && r.startDate >= rankedSince : racing !== 'match' && r.racesCounted > 0
}

/** The same event in its other years, as far as those are over. */
export async function otherYears(regattaId: number): Promise<RegattaSummary[]> {
  const others = (await useEvents()).others(regattaId).filter((e) => e.status === 'final')
  // One can have been hidden since they were read.
  return [...(await summariesByIds(others.map((e) => e.id))).values()].filter((r) => !r.hidden)
}
